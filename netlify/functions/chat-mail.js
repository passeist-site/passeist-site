// Netlify Function planifiée (chaque minute) : e-mails des réponses de la messagerie,
// regroupés. Toutes les règles sont dans lib/chat-mail.js.
const { getStore, connectLambda } = require('@netlify/blobs');
const MAIL = require('../lib/chat-mail');

// E-mail « passéist vous a répondu » : la question du client, la réponse, et un lien qui rouvre
// la même discussion sur le site (sur n'importe quel appareil). Répondre à l'e-mail arrive à info@.
async function mailReply(conv, textes) {
  const brevo = require('../lib/brevo');
  const en = conv.lang === 'en';
  const e = t => String(t || '').replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
  const br = t => e(t).replace(/\n/g, '<br>');
  const q = [...conv.messages].reverse().find(m => m.from === 'client');
  const url = (process.env.URL || 'https://passeist.com') + '/?chat=' + encodeURIComponent(conv.id);
  const site = process.env.URL || 'https://passeist.com';
  // Pièce dont parle la discussion : petite image dans l'e-mail
  const pm = [...conv.messages].reverse().find(m => m.pid);
  const piece = pm ? `<a href="${site}/product/${e(pm.pid)}" style="display:block;margin:0 0 18px;text-decoration:none"><img src="${site}/img/${e(pm.pid)}-0-sm.webp" alt="" width="64" style="width:64px;height:auto;border-radius:6px;background:#eee;display:block"></a>` : '';
  const hello = conv.name ? (en ? 'Hello ' : 'Bonjour ') + e(conv.name) + ',' : (en ? 'Hello,' : 'Bonjour,');
  const html = `<div style="background:#f4f1ec;padding:28px 12px;font-family:Helvetica,Arial,sans-serif;color:#1C2230">
  <div style="max-width:520px;margin:0 auto;background:#fff;border-radius:14px;padding:28px 26px">
    <div style="font-size:26px;letter-spacing:-1px;margin-bottom:22px">passéist<span style="color:#5a7593">.</span></div>
    <p style="font-size:15px;line-height:1.6;margin:0 0 14px">${hello}</p>
    ${piece}${q ? `<p style="font-size:13px;line-height:1.6;color:#8a8780;margin:0 0 6px">${en ? 'Your message' : 'Votre message'}</p>
    <div style="font-size:14px;line-height:1.6;color:#55534f;border-left:2px solid #e3e0da;padding:2px 0 2px 12px;margin:0 0 18px">${br(String(q.text || '').replace(/https?:\/\/(?:www\.)?passeist\.com\/\S*/gi, '').trim() || (en ? 'A question about this piece' : 'Une question sur cette pièce'))}</div>` : ''}
    <p style="font-size:13px;line-height:1.6;color:#8a8780;margin:0 0 6px">${en ? (textes.length > 1 ? 'Our replies' : 'Our reply') : (textes.length > 1 ? 'Nos réponses' : 'Notre réponse')}</p>
    ${textes.map((t, i) => `<div style="font-size:15px;line-height:1.65;margin:0 0 ${i < textes.length - 1 ? 12 : 24}px">${br(t)}</div>`).join('\n    ')}
    <a href="${e(url)}" style="display:inline-block;background:#1C2230;color:#fff;text-decoration:none;padding:13px 22px;border-radius:6px;font-size:13px;letter-spacing:.08em">${en ? 'Continue the conversation' : 'Continuer la discussion'}</a>
    <p style="font-size:13px;line-height:1.6;color:#8a8780;margin:20px 0 0">${conv.uid
      ? (en ? `Reply directly to this email, or find all your messages in <a href="${site}/compte" style="color:#1C2230">your passéist account</a>.` : `Répondez directement à cet e-mail, ou retrouvez tous vos messages dans <a href="${site}/compte" style="color:#1C2230">votre compte passéist</a>.`)
      : (en ? 'Reply directly to this email: your answer reaches us.' : 'Répondez directement à cet e-mail : votre réponse nous parvient.')}</p>
  </div></div>`;
  return brevo.sendOne({ to: conv.email, subject: en ? 'passéist replied to your message' : 'passéist a répondu à votre message', html });
}

exports.mailReply = mailReply;
exports.handler = async (event) => {
  connectLambda(event);
  const n = await MAIL.passage(getStore('passeist-chat'), mailReply);
  if (n.mails || n.vus || n.erreurs) console.log('[chat-mail]', JSON.stringify(n));
  return { statusCode: 200, body: JSON.stringify(n) };
};
