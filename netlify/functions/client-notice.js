// Messagerie, « Prévenir le client » (Tom, 2026-12-28) : mail au client quand son colis a un
// souci ou l'attend. Trois messages : livraison ratée, colis à retirer, retour à l'expéditeur.
// 1er appel : renvoie l'adresse et le texte, que Tom relit et corrige ; rien ne part.
// Avec confirm : envoie ce texte et garde la trace de l'envoi. Accès réservé (x-admin-key).
const crypto = require('crypto');
const stripe = require('stripe')(process.env.STRIPE_SECRET_KEY);
const { getStore, connectLambda } = require('@netlify/blobs');
const brevo = require('../lib/brevo');
const { trackUrl } = require('../lib/order-status');
const { buildShipHtml, itemsFor } = require('../lib/ship-email');

const json = (code, body) => ({ statusCode: code, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: JSON.stringify(body) });
function isAdmin(event) {
  const key = process.env.CHAT_ADMIN_KEY || '';
  const given = (event.headers && event.headers['x-admin-key']) || '';
  if (!key || given.length !== key.length) return false;
  return crypto.timingSafeEqual(Buffer.from(given), Buffer.from(key));
}

// Jamais de nom de transporteur. Le numéro de suivi, le bouton et la signature sont ajoutés autour.
const TEXTS = {
  missed: {
    fr: { subject: 'Votre colis passéist n’a pas pu être livré', text: 'La livraison de votre colis a été tentée, mais il n’a pas pu vous être remis.\n\nLa page de suivi ci-dessous indique la suite prévue : nouvelle livraison ou retrait. Pouvez-vous la consulter dès que possible, pour éviter que le colis ne nous soit retourné ?\n\nSi l’adresse est incomplète ou si vous avez besoin d’aide, répondez simplement à cet e-mail.' },
    en: { subject: 'Your passéist parcel could not be delivered', text: 'A delivery of your parcel was attempted, but it could not be handed to you.\n\nThe tracking page below shows what happens next: a new delivery or a collection. Could you check it as soon as possible, so that the parcel is not returned to us?\n\nIf the address is incomplete or if you need any help, simply reply to this email.' },
  },
  pickup: {
    fr: { subject: 'Votre colis passéist vous attend', text: 'Votre colis est arrivé et vous attend au point de retrait.\n\nLa page de suivi ci-dessous indique où le retirer et jusqu’à quand. Passé ce délai, il nous serait retourné.' },
    en: { subject: 'Your passéist parcel is ready for collection', text: 'Your parcel has arrived and is waiting for you at the collection point.\n\nThe tracking page below shows where to collect it and until when. After that date, it would be returned to us.' },
  },
  return: {
    fr: { subject: 'Votre colis passéist revient vers nous', text: 'Votre colis n’a pas pu vous être remis et revient vers nous.\n\nPouvez-vous répondre à cet e-mail en nous confirmant votre adresse complète et votre numéro de téléphone ? Nous verrons ensemble la suite dès son retour.' },
    en: { subject: 'Your passéist parcel is on its way back to us', text: 'Your parcel could not be handed to you and is on its way back to us.\n\nCould you reply to this email with your full address and phone number? We will arrange the next step with you as soon as it is back.' },
  },
};

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') return json(405, { error: 'method' });
  if (!isAdmin(event)) return json(401, { error: 'unauthorized' });
  let b = {}; try { b = JSON.parse(event.body || '{}'); } catch (e) {}
  if (!/^cs_(live|test)_[A-Za-z0-9]+$/.test(String(b.session || ''))) return json(400, { error: 'commande inconnue' });
  if (!Object.hasOwn(TEXTS, String(b.kind))) return json(400, { error: 'message inconnu' });
  try { connectLambda(event); } catch (e) {}
  const store = getStore('passeist-orders');

  let ses;
  try { ses = await stripe.checkout.sessions.retrieve(b.session, { expand: ['payment_intent'] }); }
  catch (e) { return json(400, { error: 'Stripe : ' + String(e.message).slice(0, 120) }); }
  const cd = ses.customer_details || {};
  if (ses.payment_status !== 'paid') return json(400, { error: 'commande non payée' });
  if (!cd.email) return json(400, { error: 'pas d’e-mail client sur cette commande' });
  const en = String(ses.locale || '').startsWith('en');
  const { subject, text } = TEXTS[b.kind][en ? 'en' : 'fr'];
  if (!b.confirm) return json(200, { preview: true, email: cd.email, subject, text });

  const body = String(b.text || '').trim().slice(0, 4000);
  if (!body) return json(400, { error: 'le texte est vide' });
  const key = 'notice/' + ses.id;
  const sent = (await store.get(key, { type: 'json' })) || [];
  // Double appui ou page rechargée pendant l'envoi : le même message ne part pas deux fois de suite
  if (sent.some(n => n.kind === b.kind && Date.now() - Date.parse(n.at) < 10 * 60e3)) return json(409, { error: 'ce mail vient déjà de partir' });

  // Numéro et lien de suivi : dernier état reçu, sinon ceux du paiement Stripe
  let st = null;
  try {
    const bx = await store.get('boxtal/' + ses.id, { type: 'json' });
    if (bx && bx.id) st = await store.get('boxtal-status/' + bx.id, { type: 'json' });
  } catch (e) {}
  const ship = (ses.payment_intent && ses.payment_intent.shipping) || {};
  const number = (st && st.number) || ship.tracking_number || '';
  const url = (st && st.url) || trackUrl((st && st.carrier) || ship.carrier, number);
  if (!number || !url) return json(400, { error: 'pas de lien de suivi sur cette commande' });

  try {
    const ok = await brevo.sendOne({ to: cd.email, subject, html: buildShipHtml({ en, text: body, number, url,
      firstName: String(cd.name || '').trim().split(/\s+/)[0] || '', ref: 'P-' + ses.id.slice(-8).toUpperCase(), items: await itemsFor(stripe, ses.id) }) });
    if (!ok) return json(503, { error: 'envoi des e-mails non configuré' });
  } catch (e) { console.error('client-notice :', e.message); return json(502, { error: 'le mail n’est pas parti, réessayez' }); }
  // Le mail est parti : une trace non enregistrée ne doit pas faire croire à un échec
  try { await store.setJSON(key, [...sent, { kind: b.kind, at: new Date().toISOString() }]); } catch (e) { console.error('trace du mail :', e.message); }
  return json(200, { ok: true, email: cd.email });
};

exports.TEXTS = TEXTS;
