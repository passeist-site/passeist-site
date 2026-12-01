// Netlify Function — crée une Stripe Checkout Session pour les items du panier.
// Appelée par le frontend au clic sur "Procéder au paiement".
//
// ENV VARS NÉCESSAIRES (à définir dans Netlify Site Settings → Environment Variables) :
//   STRIPE_SECRET_KEY  = sk_test_... (mode test) ou sk_live_... (production)
//
// Body POST attendu (JSON) :
//   {
//     items: [{ id, brand, type, price, slug, image }, ...],
//     locale: 'fr' | 'en',
//     country: 'FR' | 'BE' | ... (code pays ISO pour calcul frais port)
//   }
//
// Réponse :
//   { url: 'https://checkout.stripe.com/c/pay/cs_test_...' }
//
// → le frontend redirige vers cette URL, Stripe gère le paiement,
//   au succès l'utilisateur revient sur /success?session_id=...

const stripe = require('stripe')(process.env.STRIPE_SECRET_KEY);
const { getStore, connectLambda } = require('@netlify/blobs');

// Pièces déjà vendues sur le site (enregistrées par stripe-webhook dans Netlify
// Blobs). En cas d'erreur de lecture, on ne bloque pas le paiement.
async function findSoldIds(event, ids) {
  try {
    connectLambda(event);
    const store = getStore('passeist-sold');
    const found = await Promise.all(ids.map(async id => ((await store.get(String(id))) ? String(id) : null)));
    return found.filter(Boolean);
  } catch (err) {
    console.error('Lecture vendus (Blobs) impossible :', err.message);
    return [];
  }
}

// Source de vérité des prix côté serveur (généré depuis index.html via tools/export_products.py)
// IMPORTANT : on N'UTILISE JAMAIS le prix envoyé par le client — il est trivialement
// modifiable via les devtools. Le prix Stripe est toujours celui du JSON serveur.
const PRODUCTS = require('./products.json');

// Frais de port par zone (en centimes, devise EUR) — cohérents avec CGV
const SHIPPING_RATES = {
  FR: { amount: 1500, label: 'Livraison France' },         // 15€
  EU: { amount: 2500, label: 'Livraison Europe' },         // 25€
  WORLD: { amount: 5500, label: 'Livraison internationale' }, // 55€
};

const EU_COUNTRIES = new Set([
  'AT','BE','BG','HR','CY','CZ','DK','EE','FI','FR','DE','GR','HU','IE','IT',
  'LV','LT','LU','MT','NL','PL','PT','RO','SK','SI','ES','SE',
  // UK + Suisse + Norvège : on les met en zone EU pour la simplicité (frais ≈ 15€)
  'GB','CH','NO',
]);

function shippingForCountry(country) {
  if (!country) return SHIPPING_RATES.FR;
  if (country === 'FR') return SHIPPING_RATES.FR;
  if (EU_COUNTRIES.has(country)) return SHIPPING_RATES.EU;
  return SHIPPING_RATES.WORLD;
}


// Photo de la pièce pour Stripe (commande, reçu, tableau de bord). Stripe n'affiche pas
// le WebP (« ? » à la place de la photo, Tom 2026-11-15) : les photos du site passent par
// le service d'images de Netlify qui les convertit en JPEG. Hôtes autorisés seulement.
function stripeImage(u) {
  u = String(u || '');
  if (!/^https:\/\/(passeist\.com|images\.vestiairecollective\.com)/i.test(u)) return [];
  const m = u.match(/^https:\/\/passeist\.com(\/img\/[\w.-]+\.webp)$/i);
  if (m) return ['https://passeist.com/.netlify/images?url=' + encodeURIComponent(m[1]) + '&fm=jpg&w=800&q=85'];
  return [u];
}

exports.handler = async (event) => {
  // CORS preflight
  if (event.httpMethod === 'OPTIONS') {
    return {
      statusCode: 200,
      headers: {
        'Access-Control-Allow-Origin': 'https://passeist.com',
        'Access-Control-Allow-Headers': 'Content-Type',
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
      },
      body: '',
    };
  }

  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, body: JSON.stringify({ error: 'Method not allowed' }) };
  }

  try {
    const { items, locale, country, cancelUrl, shipMode, relay, email } = JSON.parse(event.body || '{}');
    if (!Array.isArray(items) || items.length === 0) {
      return { statusCode: 400, body: JSON.stringify({ error: 'Items required' }) };
    }

    const baseUrl = process.env.URL || 'https://passeist.com';
    const lang = locale === 'en' ? 'en' : 'fr';

    // Anti double vente : refuse une pièce déjà vendue sur le site
    const soldIds = await findSoldIds(event, items.map(i => String(i.id || '')).filter(Boolean));
    if (soldIds.length > 0) {
      return {
        statusCode: 409,
        headers: { 'Access-Control-Allow-Origin': 'https://passeist.com', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          error: 'sold',
          sold: soldIds,
          message: lang === 'en'
            ? 'Sorry, this piece has just been sold.'
            : 'Désolé, cette pièce vient d\'être vendue.',
        }),
      };
    }
    const ship = { ...shippingForCountry(country) };

    // Validation cancelUrl : doit être une URL passeist.com (sécu : pas de redirection ouverte)
    let safeCancelUrl = `${baseUrl}/cancel.html`;
    if (cancelUrl && typeof cancelUrl === 'string') {
      try {
        const u = new URL(cancelUrl);
        // Accepte uniquement passeist.com (et sous-domaines Netlify pour deploy previews)
        if (u.hostname === 'passeist.com' ||
            u.hostname === 'www.passeist.com' ||
            u.hostname.endsWith('.netlify.app')) {
          safeCancelUrl = cancelUrl;
        }
      } catch (e) {
        // URL invalide → on garde le fallback
      }
    }

    // Construit les line items Stripe en validant chaque article contre PRODUCTS
    // (source de vérité serveur). Refuse la session si :
    //   - id inconnu (article non vendu sur passeist.com)
    //   - prix manquant ou invalide dans la donnée serveur
    // Les champs visuels (brand/type/size) viennent aussi du serveur — pas du client.
    const validationErrors = [];
    const lineItems = items.map(item => {
      const id = String(item.id || '');
      const ref = PRODUCTS[id];
      if (!ref) {
        validationErrors.push(`unknown_id:${id}`);
        return null;
      }
      const priceCents = Math.round(parseFloat(ref.price) * 100);
      if (!isFinite(priceCents) || priceCents <= 0) {
        validationErrors.push(`invalid_price:${id}`);
        return null;
      }
      return {
        price_data: {
          currency: 'eur',
          product_data: {
            name: `${ref.brand} — ${(lang === 'en' && ref.type_en) || ref.type}`,   // nom anglais pour un client anglophone (reçu, e-mails)
            description: ref.size ? `Taille ${ref.size}` : undefined,
            // image envoyée par le client : on la filtre par host (anti SSRF / abus)
            images: stripeImage(item.image),
            metadata: { passeist_id: id, slug: ref.slug || '' },
          },
          unit_amount: priceCents, // prix serveur, pas client
        },
        quantity: 1,
      };
    }).filter(Boolean);

    if (validationErrors.length > 0) {
      return {
        statusCode: 400,
        headers: { 'Access-Control-Allow-Origin': 'https://passeist.com', 'Content-Type': 'application/json' },
        body: JSON.stringify({ error: 'Items invalides : ' + validationErrors.join(', ') }),
      };
    }
    if (lineItems.length === 0) {
      return {
        statusCode: 400,
        headers: { 'Access-Control-Allow-Origin': 'https://passeist.com', 'Content-Type': 'application/json' },
        body: JSON.stringify({ error: 'Aucun article valide' }),
      };
    }

    // France : point relais (Mondial Relay / Chronopost) ou domicile, même prix (Tom, 2026-11-12).
    // Le mode et le relais choisi voyagent dans les métadonnées → bordereau Boxtal après paiement.
    const clip = (v, n) => String(v || '').replace(/[\r\n]/g, ' ').slice(0, n);
    // Europe aussi (Tom, 2026-11-16) : point relais Mondial Relay ou domicile, au tarif de la zone
    const dest = String(country || 'FR').toUpperCase();
    const isFR = dest === 'FR';
    const relayOk = require('../lib/boxtal').RELAY_COUNTRIES.has(dest);
    let mode = relayOk && (shipMode === 'relay' || shipMode === 'home') ? shipMode : '';
    if (mode === 'relay' && !(relay && /^[A-Za-z0-9_-]{2,40}$/.test(String(relay.code || '')) && (isFR ? /^(MONR|CHRP)$/ : /^MONR$/).test(String(relay.network || '')))) {
      return { statusCode: 400, headers: { 'Access-Control-Allow-Origin': 'https://passeist.com', 'Content-Type': 'application/json' }, body: JSON.stringify({ error: 'relay' }) };
    }
    // Relais et domicile au même prix que le tarif France, 15 € (Tom, 2026-11-12)
    if (mode === 'relay') { ship.label = (lang === 'en' ? 'Pickup point — ' : 'Point relais — ') + clip(relay.name, 60); }
    else if (mode === 'home') { ship.label = lang === 'en' ? 'Home delivery' : 'Livraison à domicile'; }

    // Construction des shipping_options (Stripe demande un format spécifique)
    const shippingOptions = [{
      shipping_rate_data: {
        type: 'fixed_amount',
        fixed_amount: { amount: ship.amount, currency: 'eur' },
        display_name: ship.label,
        delivery_estimate: {
          minimum: { unit: 'business_day', value: 2 },
          maximum: { unit: 'business_day', value: 7 },
        },
      },
    }];

    // Moyens de paiement (Tom, nov. 2026) : uniquement des paiements
    // immédiats. La pièce est marquée vendue dès « commande passée » (cf
    // stripe-webhook) : un prélèvement SEPA, un virement ou un paiement en
    // espèces, confirmés des jours plus tard, la bloqueraient sans être payée.
    // card = carte + Apple Pay + Google Pay ; link = Link (Stripe) ;
    // klarna = paiement en 3 ou 4 fois. Stripe n'affiche que ceux qui
    // conviennent au pays et à la devise du client. (PayPal écarté par Tom, 2026-11-16.)
    const PAYMENT_METHODS = ['card', 'link', 'klarna', 'bancontact', 'ideal', 'revolut_pay'];
    const sessionParams = {
      mode: 'payment',
      // Client connecté à son compte : e-mail déjà rempli (et commande retrouvée dans son compte)
      ...(typeof email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim()) && email.length <= 200 ? { customer_email: email.trim().toLowerCase() } : {}),
      payment_method_types: PAYMENT_METHODS,
      line_items: lineItems,
      shipping_address_collection: mode ? { allowed_countries: [dest] } : {
        allowed_countries: [
          'FR','BE','LU','DE','IT','ES','NL','GB','CH','AT','PT','IE','GR',
          'SE','DK','NO','FI','PL','CZ','HU','HR','SI','SK','EE','LV','LT',
          'BG','RO','CY','MT','US','CA','JP','KR','AU','NZ','SG','HK',
        ],
      },
      shipping_options: shippingOptions,
      billing_address_collection: 'required',
      // Champ « Code promo » (ex. les 10 % offerts si une pièce n'était plus disponible)
      allow_promotion_codes: true,
      // Acheteurs ajoutés à la newsletter (Tom, 2026-11-16) : information obligatoire au
      // moment de l'achat, désinscription en un clic (lien dans chaque e-mail)
      custom_text: { submit: { message: lang === 'en'
        ? 'You will also receive our new pieces by email. Unsubscribe in one click at any time.'
        : 'Vous recevrez aussi nos nouveautés par e-mail. Désinscription en un clic à tout moment.' } },
      phone_number_collection: { enabled: true },
      // Pas de relance de panier abandonné : un client qui avait ouvert le
      // paiement deux fois recevait un « lien de paiement » après avoir payé.
      locale: lang,
      success_url: `${baseUrl}/success.html?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: safeCancelUrl,
      // Ce qui a été acheté, lisible directement sur le paiement (appli Stripe : la
      // description s'affiche en tête de la commande) + liens vers les fiches (Tom, 2026-11-15)
      payment_intent_data: {
        description: clip(lineItems.map(li => li.price_data.product_data.name).join(' + ')
          + (mode === 'relay' ? ' · Point relais ' + (relay.name || '') : mode === 'home' ? ' · Domicile' : ''), 900),
        metadata: Object.fromEntries(items.slice(0, 20).map((it, k) => [
          'piece_' + (k + 1), clip(`${(PRODUCTS[String(it.id)] || {}).brand || ''} ${(PRODUCTS[String(it.id)] || {}).type || ''} · https://passeist.com/product/${(PRODUCTS[String(it.id)] || {}).slug || it.id}`, 480)])),
      },
      metadata: {
        passeist_ids: items.map(i => i.id).join(','),
        ...(mode ? { ship_mode: mode } : {}),
        ...(mode === 'relay' ? {
          relay_code: clip(relay.code, 40), relay_network: clip(relay.network, 4), relay_name: clip(relay.name, 120),
          relay_address: clip([relay.street, relay.postalCode, relay.city].filter(Boolean).join(', '), 200),
        } : {}),
      },
    };
    // Un moyen refusé par Stripe (pas activé dans le tableau de bord…) ne doit
    // jamais empêcher de payer. Avant : au moindre refus on repassait à la carte
    // seule, et tous les autres moyens disparaissaient (Tom, 2026-11-10). Maintenant
    // on retire seulement le moyen refusé et on réessaie ; carte seule en dernier.
    let session;
    let methods = PAYMENT_METHODS.slice();
    for (let attempt = 0; ; attempt++) {
      try {
        session = await stripe.checkout.sessions.create({ ...sessionParams, payment_method_types: methods });
        break;
      } catch (e) {
        const txt = String(e && e.param || '') + ' ' + String(e && e.message || '');
        if (!(e && e.type === 'StripeInvalidRequestError' && /payment_method/i.test(txt))) throw e;
        const bad = methods.filter(m => m !== 'card' && txt.includes(m));
        console.warn('Moyen de paiement refusé par Stripe :', bad.join(',') || '?', '-', e.message);
        if (!bad.length || attempt >= 5) { methods = ['card']; }
        else { methods = methods.filter(m => !bad.includes(m)); }
        if (attempt >= 6) throw e;
      }
    }

    return {
      statusCode: 200,
      headers: {
        'Access-Control-Allow-Origin': 'https://passeist.com',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ url: session.url, id: session.id }),
    };
  } catch (err) {
    console.error('Stripe checkout error:', err);
    return {
      statusCode: 500,
      headers: { 'Access-Control-Allow-Origin': 'https://passeist.com' },
      body: JSON.stringify({ error: 'server' }),
    };
  }
};
