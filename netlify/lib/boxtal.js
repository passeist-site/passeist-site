// Boxtal API v3 : points relais, commande d'envoi, étiquettes, suivi (Tom, 2026-11-12)
//
// Variables d'environnement Netlify (aucune valeur dans le dépôt, qui est public) :
//   BOXTAL_ACCESS_KEY / BOXTAL_SECRET_KEY  clés de l'application API v3 (espace développeurs Boxtal)
//   BOXTAL_SANDBOX=1        utiliser l'environnement de test api.boxtal.build
//   BOXTAL_LIVE=1           créer de vrais envois ; sinon mode « à blanc » : Tom reçoit par e-mail
//                           ce qui aurait été commandé, rien n'est commandé chez Boxtal
//   BOXTAL_SENDER           expéditeur, JSON :
//                           {"firstName","lastName","email","phone":"+33…","street","number","city","postalCode"}
//   BOXTAL_DROPOFF_MONR     code du point relais Mondial Relay où Tom dépose ses colis
//   BOXTAL_DROPOFF_CHRP     idem pour Chronopost (si dépôt en relais)
//   BOXTAL_OFFER_MONR       offre relais Mondial Relay (défaut MONR-CpourToi)
//   BOXTAL_OFFER_CHRP       offre relais Chronopost (défaut CHRP-Chrono2ShopDirect, à vérifier)
//   BOXTAL_OFFER_HOME       offre domicile (défaut POFR-ColissimoAccess)
//   BOXTAL_WEBHOOK_SECRET   secret des notifications Boxtal (étiquette créée, suivi)
//   BOXTAL_V1_ACCESS_KEY / BOXTAL_V1_SECRET_KEY  clés d'une application « API v1 » : sert uniquement
//                           à lire les prix (GET /cotation), l'API v3 ne donne pas encore de devis
//   ORDER_NOTIFY_EMAIL      où envoyer les bordereaux (défaut info@passeist.com)

const BASE = process.env.BOXTAL_SANDBOX === '1' ? 'https://api.boxtal.build' : 'https://api.boxtal.com';

function enabled() { return !!(process.env.BOXTAL_ACCESS_KEY && process.env.BOXTAL_SECRET_KEY); }
function live() { return process.env.BOXTAL_LIVE === '1'; }

// Réseaux relais proposés au client et offre Boxtal correspondante
const NETWORKS = {
  MONR: { label: 'Mondial Relay', offer: () => process.env.BOXTAL_OFFER_MONR || 'MONR-CpourToi', dropoff: () => process.env.BOXTAL_DROPOFF_MONR || '' },
  CHRP: { label: 'Chronopost', offer: () => process.env.BOXTAL_OFFER_CHRP || 'CHRP-Chrono2ShopDirect', dropoff: () => process.env.BOXTAL_DROPOFF_CHRP || '' },
};
const homeOffer = () => process.env.BOXTAL_OFFER_HOME || 'POFR-ColissimoAccess';
// Hors de France (Tom, 2026-11-16 : Boxtal pour toutes les commandes) : livraison à domicile
// Colissimo International ; hors Union européenne, déclaration de douane jointe.
const intlOffer = () => process.env.BOXTAL_OFFER_INTL || 'POFR-ColissimoExpertInternational';
const EU27 = new Set(['AT','BE','BG','HR','CY','CZ','DK','EE','FI','FR','DE','GR','HU','IE','IT','LV','LT','LU','MT','NL','PL','PT','RO','SK','SI','ES','SE','MC']);
// Code douanier (SH, 6 chiffres) d'après le type de pièce
function hsCode(type) {
  const t = String(type || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const R = [[/chaussette/, '611595'], [/pull|cardigan|gilet|sweat|maille/, '611030'], [/t-?shirt|tee|top|debardeur|polo/, '610910'],
    [/chemise|blouse|chemisier|tunique/, '620630'], [/jupe/, '620452'], [/robe/, '620442'], [/pantalon|jean|short|bermuda|salopette/, '620462'],
    [/veste|blouson|manteau|parka|blazer|costume|caban|doudoune|duffle|trench|kimono/, '620293'], [/echarpe|etole|foulard|cheche/, '611710'],
    [/bonnet|casquette|chapeau|bob|beret|panama/, '650500'], [/sac|cartable|sacoche|pochette|portefeuille|porte-cartes|banane|besace/, '420292'],
    [/chaussure|derbies|bottes|boots|baskets|sneakers|ballerines|mocassins|sandales|rangers/, '640399']];
  for (const [re, code] of R) if (re.test(t)) return code;
  return '621790';
}
// Transporteurs proposés à Tom sur la page « Créer le bordereau » (Tom, 2026-11-16 : Colissimo,
// Chrono, Mondial Relay, UPS, DHL). Codes d'offre Boxtal : ceux sans code confirmé ne s'affichent
// que si leur variable Netlify est renseignée (jamais de code deviné sur une vraie commande).
function carriers(session) {
  const dest = destCountry(session);
  const env = k => process.env[k] || '';
  const list = dest === 'FR' ? [
    { key: 'colissimo', label: 'Colissimo', code: homeOffer() },
    // CHRP-Chrono18 : code relevé dans une intégration Boxtal publiée (pas dans la doc officielle) ;
    // s'il est refusé, Boxtal l'affiche sur la page et rien n'est payé
    { key: 'chrono', label: 'Chronopost', code: process.env.BOXTAL_OFFER_CHRP_HOME || 'CHRP-Chrono18' },
    { key: 'ups', label: 'UPS', code: env('BOXTAL_OFFER_UPS_FR') },
    { key: 'dhl', label: 'DHL', code: env('BOXTAL_OFFER_DHL_FR') },
    { key: 'mondialrelay', label: 'Mondial Relay (domicile)', code: env('BOXTAL_OFFER_MONR_HOME') },
  ] : [
    { key: 'colissimo', label: 'Colissimo International', code: intlOffer() },
    { key: 'dhl', label: 'DHL Express', code: process.env.BOXTAL_OFFER_DHL_INTL || 'DHLE-EconomySelect' },
    { key: 'ups', label: 'UPS', code: process.env.BOXTAL_OFFER_UPS_INTL || 'UPSE-Standard' },
    { key: 'chrono', label: 'Chronopost International', code: process.env.BOXTAL_OFFER_CHRP_INTL || 'CHRP-ChronoInternationalClassic' },
    { key: 'mondialrelay', label: 'Mondial Relay', code: env('BOXTAL_OFFER_MONR_INTL') },
  ];
  return list.filter(c => c.code);
}

// Livrable par Boxtal : relais / domicile France, ou toute commande avec une adresse de livraison
function shippable(session) {
  const md = session.metadata || {};
  if (md.ship_mode === 'relay' || md.ship_mode === 'home') return true;
  const ship = session.shipping_details || (session.collected_information || {}).shipping_details || {};
  return !!((ship.address || {}).country);
}
function destCountry(session) {
  const ship = session.shipping_details || (session.collected_information || {}).shipping_details || {};
  return ((ship.address || (session.customer_details || {}).address || {}).country || 'FR').toUpperCase();
}

let token = null; // { value, exp } gardé entre deux appels d'une même fonction
async function auth() {
  if (token && token.exp > Date.now() + 60000) return token.value;
  const basic = Buffer.from(process.env.BOXTAL_ACCESS_KEY + ':' + process.env.BOXTAL_SECRET_KEY).toString('base64');
  const r = await fetch(BASE + '/iam/account-app/token', { method: 'POST', headers: { Authorization: 'Basic ' + basic, Accept: 'application/json' } });
  if (!r.ok) throw new Error('Boxtal token ' + r.status + ' ' + (await r.text()).slice(0, 300));
  const j = await r.json();
  token = { value: j.accessToken, exp: Date.now() + (j.expiresIn || 600) * 1000 };
  return token.value;
}

async function call(path, method = 'GET', body, query) {
  const url = new URL(BASE + path);
  if (query) Object.entries(query).forEach(([k, v]) => {
    if (v === undefined || v === '') return;
    (Array.isArray(v) ? v : [v]).forEach(x => url.searchParams.append(k, x));
  });
  const r = await fetch(url, {
    method,
    headers: { Authorization: 'Bearer ' + (await auth()), Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const txt = await r.text();
  let j; try { j = txt ? JSON.parse(txt) : {}; } catch (e) { j = { raw: txt }; }
  if (!r.ok) { const err = new Error('Boxtal ' + method + ' ' + path + ' ' + r.status + ' ' + txt.slice(0, 500)); err.status = r.status; err.body = j; throw err; }
  return j;
}

// Points relais proches d'un code postal (France), Mondial Relay et Chronopost
// Points relais : France (Mondial Relay + Chronopost) ; Europe : Mondial Relay (Tom, 2026-11-16)
const RELAY_COUNTRIES = new Set(['FR', 'BE', 'LU', 'NL', 'ES', 'PT', 'DE', 'AT', 'IT', 'PL']);
async function searchRelays({ country = 'FR', postalCode, city, street, number, networks }) {
  const nets = country === 'FR' ? (networks && networks.length ? networks : Object.keys(NETWORKS)).filter(n => NETWORKS[n]) : ['MONR'];
  const j = await call('/shipping/v3.1/parcel-point', 'GET', null, { countryIsoCode: country, postalCode, city, street, number, searchNetworks: nets });
  return (j.content || []).map(x => {
    const p = x.parcelPoint || x.parcelpoint || {}; const l = p.location || {};
    return {
      code: p.code, name: p.name, network: p.network, networkLabel: (NETWORKS[p.network] || {}).label || p.network,
      street: [l.number, l.street].filter(Boolean).join(' '), postalCode: l.postalCode, city: l.city,
      distance: x.distanceFromSearchLocation, openingDays: p.openingDays || null,
    };
  }).filter(p => p.code && (p.status === undefined || p.status !== 'UNAVAILABLE')).slice(0, 12);
}

// Vérification des codes d'offre (Tom, 2026-11-16) : Boxtal ne publie pas la liste. On interroge la
// recherche de points relais par offre, en lecture seule : un code inexistant est refusé comme tel.
// Aucun envoi n'est créé, rien n'est payé.
const OFFER_CANDIDATES = [
  'MONR-CpourToi', 'MONR-CpourToiEurope', 'MONR-DomicileFrance', 'MONR-DomicileEurope', 'MONR-HomeDelivery', 'MONR-PointRelaisL',
  'CHRP-Chrono2ShopDirect', 'CHRP-ChronoShoptoShop', 'CHRP-ChronoRelais', 'CHRP-Chrono13', 'CHRP-Chrono18', 'CHRP-Chrono10',
  'CHRP-ChronoClassic', 'CHRP-ChronoExpress', 'CHRP-ChronoInternationalClassic', 'CHRP-ChronoRelaisEurope', 'CHRP-Chrono2ShopEurope',
  'POFR-ColissimoAccess', 'POFR-ColissimoExpert', 'POFR-ColissimoRelais', 'POFR-ColissimoAccessInternational', 'POFR-ColissimoExpertInternational',
  'UPSE-Standard', 'UPSE-StandardAccessPoint', 'UPSE-AccessPoint', 'UPSE-ExpressSaver', 'UPSE-Express', 'UPSE-StandardInternational',
  'DHLE-EconomySelect', 'DHLE-ExpressWorldwide', 'DHLE-DomesticExpress', 'DHLE-Express1200', 'DHLE-ServicePoint',
];
async function probeOffer(code, place) {
  try {
    const j = await call('/shipping/v3.2/parcel-point-by-shipping-offer', 'GET', null, { shippingOfferCode: code, ...place });
    return { code, ok: true, points: (j.content || []).length };
  } catch (e) {
    const t = String(e.message || '');
    const unknown = /ValidShippingOfferCode|shipping ?offer.*(not found|unknown|invalid|inconnu)|unknown.*offer/i.test(t);
    return { code, ok: unknown ? false : null, status: e.status, detail: t.replace(/^Boxtal GET \S+ /, '').slice(0, 220) };
  }
}
async function probeOffers(codes = OFFER_CANDIDATES) {
  const places = { FR: { countryIsoCode: 'FR', postalCode: '75011', city: 'Paris' }, BE: { countryIsoCode: 'BE', postalCode: '1000', city: 'Bruxelles' } };
  const out = [];
  for (let i = 0; i < codes.length; i += 8) {
    const part = codes.slice(i, i + 8);
    const res = await Promise.all(part.map(async c => ({ code: c, FR: await probeOffer(c, places.FR), BE: await probeOffer(c, places.BE) })));
    out.push(...res);
  }
  return out;
}

// Poids déclaré (Tom) : petite pièce 499 g, grosse pièce 999 g (manteaux, vestes épaisses, chaussures, sacs)
const HEAVY = /manteau|parka|trench|caban|doudoune|blouson|veste|chaussure|botte|bottine|sneaker|basket|mocassin|derby|sandale|escarpin|sac|cabas|valise/i;
function weightKg(types) { return Math.round(types.reduce((g, t) => g + (HEAVY.test(t || '') ? 999 : 499), 0)) / 1000; }

function splitName(full) {
  const parts = String(full || '').trim().split(/\s+/);
  return { firstName: parts.slice(0, -1).join(' ') || parts[0] || 'Client', lastName: parts.length > 1 ? parts[parts.length - 1] : (parts[0] || 'Client') };
}

// Corps de la commande Boxtal à partir d'une session Stripe payée
// Code postal au format attendu par les transporteurs. Royaume-Uni : espace
// avant les 3 derniers caractères (« W105QZ » -> « W10 5QZ »), sinon refus possible.
function fmtPostal(pc, country) {
  const v = String(pc || '').trim().toUpperCase();
  if ((country || '').toUpperCase() === 'GB') {
    const c = v.replace(/\s+/g, '');
    if (/^[A-Z]{1,2}\d[A-Z\d]?\d[A-Z]{2}$/.test(c)) return c.slice(0, -3) + ' ' + c.slice(-3);
  }
  return String(pc || '').trim();
}

function buildOrder({ session, types, valueEur, pieces, carrier, insured = false }) {
  const md = session.metadata || {};
  const sender = JSON.parse(process.env.BOXTAL_SENDER || '{}');
  const ship = session.shipping_details || session.collected_information?.shipping_details || {};
  const cust = session.customer_details || {};
  const addr = ship.address || cust.address || {};
  const nm = splitName(ship.name || cust.name);
  const mode = md.ship_mode;
  const net = NETWORKS[md.relay_network] || NETWORKS.MONR;
  const shipment = {
    externalId: session.id,
    packages: [{ type: 'PARCEL', externalId: session.id, value: { value: Math.max(1, Math.round(valueEur)), currency: 'EUR' },
      weight: weightKg(types), length: 35, width: 25, height: 8, content: { id: 'content:v1:40110', description: 'Vêtements' } }],
    fromAddress: { type: 'BUSINESS', contact: { firstName: sender.firstName, lastName: sender.lastName, email: sender.email, phone: sender.phone, company: 'passéist' },
      location: { number: sender.number, street: sender.street, city: sender.city, postalCode: sender.postalCode, countryIsoCode: 'FR' } },
    toAddress: { type: 'RESIDENTIAL', contact: { firstName: nm.firstName, lastName: nm.lastName, email: cust.email || '', phone: cust.phone || sender.phone },
      location: { street: [addr.line1, addr.line2].filter(Boolean).join(', '), city: addr.city, postalCode: fmtPostal(addr.postal_code, addr.country), countryIsoCode: addr.country || 'FR' } },
  };
  const dest = (addr.country || 'FR').toUpperCase();
  let offer = dest === 'FR' ? homeOffer() : intlOffer();
  const chosen = carrier && carriers(session).find(c => c.key === carrier);
  if (chosen) offer = chosen.code;
  if (dest !== 'FR' && !EU27.has(dest)) {
    // Hors UE : déclaration de douane (vente de vêtements, pays d'origine Japon par défaut)
    // Pièce déjà retirée du catalogue (vendue) : type et valeur repris de la commande, jamais 0 €
    const share = valueEur / Math.max(1, (pieces && pieces.length) || types.length);
    const list = (pieces && pieces.length ? pieces : types.map(t => ({ type: t })))
      .map((p, i) => ({ ...p, type: p.type || types[i] || '', price: Number(p.price) > 0 ? p.price : share }));
    // Schéma Boxtal API v3 (spécification officielle, 2026-11-23) : { reason, articles: [{ description,
    // quantity, unitValue {value, currency}, unitWeight (kg), tariffNumber, originCountry }] }
    shipment.customsDeclaration = { reason: 'SALE', articles: list.map(p => ({
      description: ('Second-hand ' + String(p.type_en || p.type || 'clothing')).slice(0, 60), quantity: 1,
      unitValue: { value: Math.max(1, Math.round(Number(p.price) || 0)), currency: 'EUR' },
      unitWeight: weightKg([p.type]), tariffNumber: hsCode(p.type), originCountry: process.env.BOXTAL_ORIGIN || 'JP' })) };
  }
  if (mode === 'relay') {
    // Relais hors de France : offre Mondial Relay Europe (à confirmer avec « Offres Boxtal » de la messagerie)
    offer = dest === 'FR' ? net.offer() : (process.env.BOXTAL_OFFER_MONR_EU || 'MONR-CpourToi');
    shipment.pickupPointCode = md.relay_code;
    if (net.dropoff()) shipment.dropOffPointCode = net.dropoff();
  }
  return { shippingOfferCode: offer, labelType: 'PDF_A4', insured: insured === true, shipment };
}

// Prix réels avant de payer (Tom, 2027-01-02) : devis API v1, lecture seule, rien n'est commandé.
// Renvoie { 'POFR-ColissimoExpertInternational': { ht, insurance, delivery } } ; {} si clés absentes.
const quotesEnabled = () => !!(process.env.BOXTAL_V1_ACCESS_KEY && process.env.BOXTAL_V1_SECRET_KEY);
const V1 = process.env.BOXTAL_SANDBOX === '1' ? 'https://test.envoimoinscher.com/api/v1' : 'https://www.envoimoinscher.com/api/v1';
const EEA = new Set([...EU27, 'NO', 'IS', 'LI']);
// Grille publique de l'assurance Boxtal, marchandises ordinaires, € HT par colis (relevée le 2027-01-02)
function insuranceHt(valueEur, country) {
  const grid = country === 'FR' ? [0.85, 2.75, 6.35, 12.95] : EEA.has(country) ? [1.95, 3.85, 9.65, 20.65] : [2.75, 6.35, 12.65, 25.85];
  const v = Math.max(1, Math.round(valueEur));
  return v <= 150 ? grid[0] : v <= 300 ? grid[1] : v <= 600 ? grid[2] : v <= 1000 ? grid[3] : null;
}
function parseQuotes(xml) {
  const out = {};
  const tag = (s, t) => (s.match(new RegExp('<' + t + '(?:\\s[^>]*)?>([\\s\\S]*?)</' + t + '>')) || [])[1] || '';
  for (const m of String(xml).matchAll(/<offer(?:\s[^>]*)?>([\s\S]*?)<\/offer>/g)) {
    const o = m[1];
    const op = tag(tag(o, 'operator'), 'code').trim(), sv = tag(tag(o, 'service'), 'code').trim();
    const ht = parseFloat(tag(tag(o, 'price'), 'tax-exclusive'));
    const ins = parseFloat(tag(tag(o, 'insurance'), 'tax-exclusive'));
    if (op && sv && ht > 0) out[op + '-' + sv] = { ht, insurance: ins > 0 ? ins : null, delivery: (tag(tag(o, 'delivery'), 'date').match(/\d{4}-\d{2}-\d{2}/) || [''])[0] };
  }
  return out;
}
async function quotes(order, codes) {
  if (!quotesEnabled()) return {};
  const p = order.shipment.packages[0], a = order.shipment.fromAddress.location, b = order.shipment.toAddress.location;
  const url = new URL(V1 + '/cotation');
  Object.entries({ 'colis_1.poids': p.weight, 'colis_1.longueur': p.length, 'colis_1.largeur': p.width, 'colis_1.hauteur': p.height,
    code_contenu: p.content.id.split(':').pop(), 'colis.valeur': p.value.value, assurance: 'true',
    'expediteur.pays': a.countryIsoCode, 'expediteur.code_postal': a.postalCode, 'expediteur.ville': a.city, 'expediteur.type': 'entreprise',
    'destinataire.pays': b.countryIsoCode, 'destinataire.code_postal': b.postalCode, 'destinataire.ville': b.city, 'destinataire.type': 'particulier',
  }).forEach(([k, v]) => url.searchParams.set(k, v === undefined || v === null ? '' : v));
  codes.forEach((c, i) => url.searchParams.set('offers[' + i + ']', c.replace('-', '')));
  const basic = Buffer.from(process.env.BOXTAL_V1_ACCESS_KEY + ':' + process.env.BOXTAL_V1_SECRET_KEY).toString('base64');
  const r = await fetch(url, { headers: { Authorization: 'Basic ' + basic, Accept: 'application/xml' }, signal: AbortSignal.timeout(6000) });
  if (!r.ok) throw new Error('Boxtal devis ' + r.status);
  return parseQuotes(await r.text());
}

async function createOrder(body) { return call('/shipping/v3.1/shipping-order', 'POST', body); }
async function documents(id) { return call(`/shipping/v3.1/shipping-order/${encodeURIComponent(id)}/shipping-document`); }
async function subscriptions() { return call('/shipping/v3.1/subscription'); }
async function subscribe(eventType, callbackUrl, webhookSecret) { return call('/shipping/v3.1/subscription', 'POST', { eventType, callbackUrl, webhookSecret }); }

// Signature des notifications Boxtal : HMAC-SHA256 du corps brut, en hexadécimal (en-tête x-bxt-signature)
function verify(rawBody, signature) {
  const crypto = require('crypto');
  const secret = process.env.BOXTAL_WEBHOOK_SECRET || '';
  if (!secret || !signature) return false;
  const exp = crypto.createHmac('sha256', secret).update(rawBody).digest();
  let got; try { got = Buffer.from(String(signature).trim(), 'hex'); } catch (e) { return false; }
  return got.length === exp.length && crypto.timingSafeEqual(got, exp);
}

module.exports = { quotes, quotesEnabled, parseQuotes, insuranceHt, enabled, live, RELAY_COUNTRIES, probeOffers, OFFER_CANDIDATES, carriers, shippable, destCountry, hsCode, EU27, NETWORKS, searchRelays, weightKg, buildOrder, createOrder, documents, subscriptions, subscribe, verify, BASE };
