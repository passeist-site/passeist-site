// E-mail de confirmation passéist, envoyé par Brevo après chaque paiement
// Stripe (cf. stripe-webhook.js). Il vaut confirmation de commande et reçu
// (le reçu automatique de Stripe est coupé, un seul e-mail pour le client).
const brevo = require('./brevo');

const SITE = 'https://passeist.com';
const esc = (s) => String(s || '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const title = (s) => String(s || '').toLowerCase().replace(/(^|[\s'-])\p{L}/gu, m => m.toUpperCase());
const money = (cents, en) => (cents / 100).toLocaleString(en ? 'en-GB' : 'fr-FR', { minimumFractionDigits: 0, maximumFractionDigits: 2 }) + ' €';

async function photoFor(id) {
  const url = `${SITE}/img/${id}-0-md.webp`;
  try { const r = await fetch(url, { method: 'HEAD' }); return r.ok ? url : ''; } catch (e) { return ''; }
}

// items : [{ id, name, amount (centimes) }]
function buildHtml({ en, firstName, items, shipping, total, address, ref, date }) {
  const hello = firstName ? (en ? `Thank you, ${esc(firstName)}` : `Merci ${esc(firstName)}`) : (en ? 'Thank you' : 'Merci');
  const rows = items.map(it => `
    <tr>
      <td width="96" valign="top" style="padding:10px 14px 10px 0;">
        ${it.img ? `<img src="${it.img}" width="96" alt="" style="display:block;width:96px;height:auto;border-radius:6px;background:#ffffff;">` : ''}
      </td>
      <td valign="top" style="padding:10px 0;font-size:14px;line-height:1.5;color:#f4f1ec;">
        ${esc(it.name)}<br><span style="color:#a8a6a1;">${money(it.amount, en)}</span>
      </td>
    </tr>`).join('');
  return `<!DOCTYPE html><html lang="${en ? 'en' : 'fr'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark"></head>
<body style="margin:0;padding:0;background:#1C2230;font-family:Helvetica,Arial,sans-serif;color:#f4f1ec;">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#1C2230;"><tr><td align="center">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;padding:28px 16px;">
  <tr><td align="center" style="font-size:32px;letter-spacing:-1px;padding-bottom:22px;">
    <a href="${SITE}/" style="color:#f4f1ec;text-decoration:none;">passéist<span style="color:#5a7593;">.</span></a></td></tr>
  <tr><td style="background:#262D3C;border-radius:12px;padding:24px 22px;">
    <div style="font-size:21px;margin-bottom:8px;">${hello}</div>
    <div style="font-size:14px;line-height:1.6;color:#d6d2cc;">${en
      ? 'Your order is confirmed. We are preparing your piece with care: it will ship within 2 to 5 business days, tracked, and you will receive the tracking number by email.'
      : 'Votre commande est confirmée. Nous préparons votre pièce avec soin : elle partira sous 2 à 5 jours ouvrés, en envoi suivi, et vous recevrez le numéro de suivi par e-mail.'}</div>
    <div style="font-size:13px;line-height:1.6;color:#a8a6a1;margin-top:10px;">${en
      ? 'Our pieces are one of a kind and also offered elsewhere: should yours no longer be available, we would refund you the same day and offer you 10% off your next order.'
      : 'Nos pièces étant uniques et proposées sur plusieurs plateformes, si la vôtre venait à ne plus être disponible, nous vous rembourserions dans la journée et vous offririons 10 % sur votre prochaine commande.'}</div>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-top:18px;border-top:1px solid rgba(244,241,236,0.12);">${rows}</table>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-top:1px solid rgba(244,241,236,0.12);font-size:13px;color:#d6d2cc;">
      <tr><td style="padding:10px 0 2px;">${en ? 'Shipping' : 'Livraison'}</td><td align="right" style="padding:10px 0 2px;">${money(shipping, en)}</td></tr>
      <tr><td style="padding:4px 0;font-size:15px;color:#f4f1ec;">Total</td><td align="right" style="padding:4px 0;font-size:15px;color:#f4f1ec;">${money(total, en)}</td></tr>
      <tr><td colspan="2" style="padding:2px 0 0;font-size:11px;color:#a8a6a1;">${en ? 'Prices include VAT (20%). Paid by card.' : 'Prix TTC, TVA 20 % incluse. Payé par carte.'}</td></tr>
    </table>
    <div style="margin-top:16px;font-size:12px;line-height:1.6;color:#a8a6a1;">${en ? 'Order' : 'Commande'} <span style="color:#d6d2cc;">${esc(ref)}</span> · ${esc(date)}</div>
    ${address ? `<div style="margin-top:16px;font-size:13px;line-height:1.6;color:#a8a6a1;">${en ? 'Delivery to' : 'Livraison à'}<br><span style="color:#d6d2cc;">${address}</span></div>` : ''}
    <div style="margin-top:20px;"><a href="${SITE}/compte" style="display:inline-block;border:1px solid rgba(244,241,236,0.4);color:#f4f1ec;text-decoration:none;padding:11px 18px;border-radius:4px;font-size:12px;letter-spacing:0.12em;text-transform:uppercase;">${en ? 'Track my order' : 'Suivre ma commande'}</a></div>
    <div style="margin-top:8px;font-size:11.5px;line-height:1.5;color:#a8a6a1;">${en ? 'In your passéist account, with this email address: no password, a code is enough.' : 'Dans votre compte passéist, avec cette adresse e-mail : pas de mot de passe, un code suffit.'}</div>
  </td></tr>
  <tr><td align="center" style="padding:22px 12px 8px;font-size:13px;line-height:1.6;color:#d6d2cc;">
    ${en ? 'A question about your order? Just reply to this email, or write to' : 'Une question sur votre commande ? Répondez simplement à cet e-mail, ou écrivez à'}
    <a href="mailto:info@passeist.com" style="color:#f4f1ec;">info@passeist.com</a>.
  </td></tr>
  <tr><td align="center" style="padding:14px 12px 0;font-size:11px;line-height:1.6;color:#a8a6a1;">
    ${en
      ? 'You have 14 days from receipt to return your piece (right of withdrawal), see our <a href="' + SITE + '/cgv" style="color:#d6d2cc;">terms of sale</a>.'
      : 'Vous disposez de 14 jours à réception pour nous retourner votre pièce (droit de rétractation), voir nos <a href="' + SITE + '/cgv" style="color:#d6d2cc;">conditions générales de vente</a>.'}<br>
    ${en ? 'This email is your order confirmation and receipt.' : 'Cet e-mail vaut confirmation de commande et reçu.'}<br>
    PASSEIST EURL · Paris · SIRET 933 244 261 00014 · TVA FR67933244261
  </td></tr>
</table></td></tr></table></body></html>`;
}

// session : Checkout Session Stripe ; lineItems : résultat de listLineItems (price.product développé)
async function sendOrderEmail(session, lineItems) {
  const cd = session.customer_details || {};
  const to = cd.email;
  if (!to || !brevo.enabled()) return false;
  const en = String(session.locale || '').startsWith('en');
  const firstName = String(cd.name || '').trim().split(/\s+/)[0] || '';
  const items = await Promise.all((lineItems || []).map(async li => {
    const prod = (li.price && li.price.product) || {};
    const id = (prod.metadata && prod.metadata.passeist_id) || '';
    const name = String(prod.name || li.description || '').replace(/^([^—]+)—/, (m, b) => title(b.trim()) + ' ·');
    return { id, name, amount: li.amount_total, img: id ? await photoFor(id) : '' };
  }));
  const ship = session.shipping_details || (session.collected_information && session.collected_information.shipping_details) || {};
  const a = ship.address || {};
  const address = [ship.name, a.line1, a.line2, [a.postal_code, a.city].filter(Boolean).join(' '), a.country].filter(Boolean).map(esc).join('<br>');
  const shipping = (session.shipping_cost && session.shipping_cost.amount_total) || 0;
  const ref = 'P-' + String(session.id || '').slice(-8).toUpperCase();
  const date = new Date((session.created || Date.now() / 1000) * 1000).toLocaleDateString(en ? 'en-GB' : 'fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Paris' });
  const html = buildHtml({ en, firstName, items, shipping, total: session.amount_total || 0, address, ref, date });
  await brevo.sendOne({ to, subject: en ? 'Your passéist order is confirmed' : 'Votre commande passéist est confirmée', html });
  return true;
}

module.exports = { sendOrderEmail, buildHtml };
