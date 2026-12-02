// Netlify Function — messagerie en direct de passeist.com (remplace Tawk).
//
// Côté client (public) :
//   POST ?action=send  {conv, text, email?, product?}  → message du visiteur
//   GET  ?action=poll&conv=ID&since=TS                → messages depuis TS
// Côté passéist (en-tête x-admin-key = CHAT_ADMIN_KEY) :
//   GET  ?action=list                                 → conversations
//   GET  ?action=get&conv=ID                          → une conversation
//   POST ?action=reply     {conv, text}               → réponse de passéist
//   POST ?action=subscribe {subscription}             → notifications du téléphone
//   POST ?action=delete    {conv}                     → supprime une conversation
//
//   POST ?action=photo     {conv, data}  (client) / {conv, data} admin → photo JPEG
//   GET  ?action=media&conv=ID&k=NOM               → la photo (client ou passéist)
//
// Stockage : Netlify Blobs, store « passeist-chat » (conv/<id>, push/<hash>,
// media/<conv>/<nom>.jpg). Client connecté (compte) : la discussion est celle
// de son compte (conv.uid), sur tous ses appareils.
// Notifications : Web Push (clés VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY).
// L'identifiant de conversation est un jeton aléatoire tiré par le navigateur
// du visiteur : seul lui (et passéist) peut lire la conversation.
const crypto = require('crypto');
const webpush = require('web-push');
const { getStore, connectLambda } = require('@netlify/blobs');
const clientPush = require('../lib/push');
const ACC = require('../lib/account');

const MAX_PHOTO = 4 * 1024 * 1024;
function photoBuf(data) {
  const b64 = String(data || '').replace(/^data:image\/[a-z]+;base64,/, '');
  if (!b64 || b64.length > MAX_PHOTO * 1.4) return null;
  const buf = Buffer.from(b64, 'base64');
  if (buf.length < 100 || buf.length > MAX_PHOTO) return null;
  return buf[0] === 0xFF && buf[1] === 0xD8 ? buf : null;                 // JPEG seulement
}

// Client connecté : sa discussion (créée au premier message), rattachée à son compte
async function accountConv(event, wanted) {
  let sess = null;
  try { sess = await ACC.sessionOf(event); } catch (e) {}
  if (!sess) return { id: wanted };
  const id = sess.user.conv || wanted;
  if (!sess.user.conv && CONV_RE.test(wanted)) {
    sess.user.conv = wanted;
    try { await ACC.store().setJSON('u/' + sess.uid, sess.user); } catch (e) {}
  }
  return { id, sess };
}

// Fiche client pour la messagerie : compte (tailles, favoris, pièce regardée) et commandes
// Fiche client : compte lu à chaque fois (pièce regardée), commandes Stripe gardées
// 2 minutes (la messagerie recharge la discussion toutes les 4 secondes)
const INFO = new Map();
async function clientInfo(conv) {
  const out = {};
  if (conv.uid) {
    try {
      const u = await ACC.store().get('u/' + conv.uid, { type: 'json' });
      if (u) {
        out.account = true; out.since = u.createdAt; out.sizes = u.sizes || {};
        out.favorites = (u.favorites || []).slice(-8).reverse();
        if (u.view && Date.now() - u.view.at < 15 * 60e3) out.viewing = u.view.id;
      }
    } catch (e) {}
  }
  if (!conv.email) return out;
  const hit = INFO.get(conv.email);
  if (hit && Date.now() - hit.at < 120e3) return Object.assign(out, hit.v);
  const v = await ordersInfo(conv.email);
  INFO.set(conv.email, { at: Date.now(), v });
  if (INFO.size > 500) INFO.clear();
  return Object.assign(out, v);
}
async function ordersInfo(email) {
  const out = {};
  if (process.env.STRIPE_SECRET_KEY) {
    try {
      const key = process.env.STRIPE_SECRET_KEY;
      const stripe = require('stripe')(key);
      const r = await stripe.checkout.sessions.list({ customer_details: { email }, limit: 50 });
      const paid = r.data.filter(s => s.payment_status === 'paid' && s.livemode === !key.startsWith('sk_test'));
      out.orders = paid.length;
      out.spent = paid.reduce((t, s) => t + (s.amount_total || 0) / 100, 0);
      if (paid[0]) out.lastOrder = paid[0].created * 1000;
    } catch (e) { console.error('fiche client :', e.message); }
  }
  return out;
}

const MAX_TEXT = 1500;
const MAX_MESSAGES = 300;
const CONV_RE = /^[a-z0-9]{16,40}$/i;

const json = (statusCode, body) => ({
  statusCode,
  headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  body: JSON.stringify(body),
});

function isAdmin(event) {
  const key = process.env.CHAT_ADMIN_KEY || '';
  const given = (event.headers && event.headers['x-admin-key']) || '';
  if (!key || given.length !== key.length) return false;
  return crypto.timingSafeEqual(Buffer.from(given), Buffer.from(key));
}

// Essais de mot de passe ratés (par adresse, mémoire de l'instance) :
// au-delà de 5 en 15 minutes, l'accès est bloqué un moment.
const FAILS = new Map();
const FAIL_WINDOW_MS = 15 * 60 * 1000;
const FAIL_MAX = 5;
function clientIp(event) {
  const h = event.headers || {};
  return h['x-nf-client-connection-ip'] || (h['x-forwarded-for'] || '').split(',')[0].trim() || '?';
}
function tooManyFails(ip) {
  const now = Date.now();
  const list = (FAILS.get(ip) || []).filter(t => t > now - FAIL_WINDOW_MS);
  FAILS.set(ip, list);
  return list.length >= FAIL_MAX;
}
function recordFail(ip) {
  const list = FAILS.get(ip) || [];
  list.push(Date.now());
  FAILS.set(ip, list);
  if (FAILS.size > 1000) FAILS.clear();
}

// Messages des visiteurs : au plus 10 par minute et par adresse (anti-spam des
// notifications du téléphone).
const SENDS = new Map();
function sendOk(ip) {
  const now = Date.now();
  const list = (SENDS.get(ip) || []).filter(t => t > now - 60 * 1000);
  if (list.length >= 10) return false;
  list.push(now);
  SENDS.set(ip, list);
  if (SENDS.size > 1000) SENDS.clear();
  return true;
}

function clean(s, max) {
  return String(s || '').replace(/\r/g, '').trim().slice(0, max);
}

async function notifyPhone(store, conv, text) {
  const pub = process.env.VAPID_PUBLIC_KEY, priv = process.env.VAPID_PRIVATE_KEY;
  if (!pub || !priv) return [{ error: 'clés VAPID absentes' }];
  webpush.setVapidDetails('mailto:info@passeist.com', pub, priv);
  const payload = JSON.stringify({
    title: 'passéist · ' + (conv.name || 'nouveau message'),
    body: (conv.product ? conv.product + ' · ' : '') + text.slice(0, 140),
    url: '/messagerie/#' + conv.id,
    tag: conv.id,
  });
  const { blobs } = await store.list({ prefix: 'push/' });
  return Promise.all(blobs.map(async (b) => {
    const sub = await store.get(b.key, { type: 'json' });
    if (!sub) return { error: 'abonnement vide' };
    const host = (() => { try { return new URL(sub.endpoint).host; } catch (e) { return '?'; } })();
    try {
      const r = await webpush.sendNotification(sub, payload, { TTL: 3600, urgency: 'high' });
      return { host, status: (r && r.statusCode) || 201 };
    } catch (err) {
      // Abonnement expiré (téléphone réinitialisé, notifications coupées)
      if (err.statusCode === 404 || err.statusCode === 410) await store.delete(b.key);
      console.error('push :', err.statusCode || err.message, err.body || '');
      return { host, status: err.statusCode || 0, error: String(err.body || err.message).slice(0, 200) };
    }
  }));
}

// E-mail « passéist vous a répondu » : la question du client, la réponse, et un lien qui rouvre
// la même discussion sur le site (sur n'importe quel appareil). Répondre à l'e-mail arrive à info@.
async function mailReply(conv, text) {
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
    <p style="font-size:13px;line-height:1.6;color:#8a8780;margin:0 0 6px">${en ? 'Our reply' : 'Notre réponse'}</p>
    <div style="font-size:15px;line-height:1.65;margin:0 0 24px">${br(text)}</div>
    <a href="${e(url)}" style="display:inline-block;background:#1C2230;color:#fff;text-decoration:none;padding:13px 22px;border-radius:6px;font-size:13px;letter-spacing:.08em">${en ? 'Continue the conversation' : 'Continuer la discussion'}</a>
    <p style="font-size:13px;line-height:1.6;color:#8a8780;margin:20px 0 0">${conv.uid
      ? (en ? `Reply directly to this email, or find all your messages in <a href="${site}/compte" style="color:#1C2230">your passéist account</a>.` : `Répondez directement à cet e-mail, ou retrouvez tous vos messages dans <a href="${site}/compte" style="color:#1C2230">votre compte passéist</a>.`)
      : (en ? 'Reply directly to this email: your answer reaches us.' : 'Répondez directement à cet e-mail : votre réponse nous parvient.')}</p>
  </div></div>`;
  return brevo.sendOne({ to: conv.email, subject: en ? 'passéist replied to your message' : 'passéist a répondu à votre message', html });
}

exports.handler = async (event) => {
  let store;
  try {
    connectLambda(event);
    store = getStore('passeist-chat');
  } catch (err) {
    console.error('chat store :', err.message);
    return json(503, { error: 'unavailable' });
  }
  const q = event.queryStringParameters || {};
  const action = q.action || '';
  let body = {};
  if (event.httpMethod === 'POST') {
    try { body = JSON.parse(event.body || '{}'); } catch (e) { return json(400, { error: 'bad json' }); }
  }

  try {
    // ---------- Visiteur ----------
    if (action === 'send' && event.httpMethod === 'POST') {
      const ac = await accountConv(event, String(body.conv || ''));
      const id = ac.id;
      const text = clean(body.text, MAX_TEXT);
      // Une pièce seule (lien collé transformé en carte) est un message valable
      const bodyPid = String(body.pid || '').replace(/\D/g, '').slice(0, 12);
      if (!CONV_RE.test(id) || (!text && !bodyPid)) return json(400, { error: 'invalid' });
      if (!sendOk(clientIp(event))) return json(429, { error: 'too many messages' });
      const now = Date.now();
      const conv = (await store.get('conv/' + id, { type: 'json' })) || {
        id, createdAt: now, messages: [], name: '', email: '', product: '',
      };
      if (conv.messages.length >= MAX_MESSAGES) return json(429, { error: 'too many messages' });
      // Prénom : jamais une phrase (visiteur qui a tapé sa question dans le
      // champ prénom, par ex. depuis une ancienne version de la page restée ouverte)
      const name = clean(body.name, 60);
      const looksLikeMessage = /[?!.,:]/.test(name) || name.split(/\s+/).length > 3 || name.length > 30;
      if (name && !looksLikeMessage) conv.name = name;
      const email = clean(body.email, 200);
      if (email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) conv.email = email;
      const product = clean(body.product, 200);
      if (product) conv.product = product;
      if (body.lang === 'en' || body.lang === 'fr') conv.lang = body.lang;
      if (ac.sess) { conv.uid = ac.sess.uid; conv.email = ac.sess.user.email; if (ac.sess.user.name) conv.name = ac.sess.user.name; }
      const msg = { from: 'client', text, at: now };
      // Pièce citée : envoyée par la fiche, ou lien d'une pièce collé dans le message
      const pid = String(body.pid || '').replace(/\D/g, '').slice(0, 12) || linkedPid(text);
      if (pid) msg.pid = pid;
      conv.messages.push(msg);
      conv.updatedAt = now;
      conv.unread = (conv.unread || 0) + 1;
      await store.setJSON('conv/' + id, conv);
      try { await notifyPhone(store, conv, text); } catch (err) { console.error('notify :', err.message); }
      return json(200, { ok: true, at: now, conv: id });
    }

    // Photo envoyée par le client
    if (action === 'photo' && event.httpMethod === 'POST' && !(event.headers || {})['x-admin-key']) {
      const ac = await accountConv(event, String(body.conv || ''));
      const id = ac.id;
      const buf = photoBuf(body.data);
      if (!CONV_RE.test(id) || !buf) return json(400, { error: 'invalid' });
      if (!sendOk(clientIp(event))) return json(429, { error: 'too many messages' });
      const now = Date.now();
      const conv = (await store.get('conv/' + id, { type: 'json' })) || { id, createdAt: now, messages: [], name: '', email: '', product: '' };
      if (conv.messages.length >= MAX_MESSAGES) return json(429, { error: 'too many messages' });
      if (ac.sess) { conv.uid = ac.sess.uid; conv.email = ac.sess.user.email; if (ac.sess.user.name) conv.name = ac.sess.user.name; }
      const name = crypto.randomBytes(8).toString('hex') + '.jpg';
      await store.set('media/' + id + '/' + name, buf);
      conv.messages.push({ from: 'client', text: '', img: name, at: now });
      conv.updatedAt = now; conv.unread = (conv.unread || 0) + 1;
      await store.setJSON('conv/' + id, conv);
      try { await notifyPhone(store, conv, '📷 Photo'); } catch (err) { console.error('notify :', err.message); }
      return json(200, { ok: true, at: now, img: name, conv: id });
    }

    // Photo d'une discussion : qui connaît la discussion (client ou passéist) peut la voir
    if (action === 'media') {
      const id = String(q.conv || ''), k = String(q.k || '');
      if (!CONV_RE.test(id) || !/^[a-f0-9]{16}\.jpg$/.test(k)) return json(400, { error: 'invalid' });
      const d = await store.get('media/' + id + '/' + k, { type: 'arrayBuffer' });
      if (!d) return json(404, { error: 'not found' });
      return { statusCode: 200, isBase64Encoded: true, body: Buffer.from(d).toString('base64'),
        headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=31536000, immutable', 'X-Robots-Tag': 'noindex' } };
    }

    if (action === 'poll') {
      const id = (await accountConv(event, String(q.conv || ''))).id;
      if (!CONV_RE.test(id)) return json(400, { error: 'invalid' });
      const conv = await store.get('conv/' + id, { type: 'json' });
      // Client présent sur le site (au plus une écriture par minute) : pas besoin d'e-mail
      if (conv && Date.now() - (conv.seenAt || 0) > 60000) { conv.seenAt = Date.now(); try { await store.setJSON('conv/' + id, conv); } catch (e) {} }
      const since = Number(q.since) || 0;
      const messages = conv ? conv.messages.filter(m => m.at > since) : [];
      return json(200, { messages, conv: id });
    }

    // ---------- passéist ----------
    const ip = clientIp(event);
    if (tooManyFails(ip)) return json(429, { error: 'too many attempts' });
    if (!isAdmin(event)) { recordFail(ip); return json(401, { error: 'unauthorized' }); }

    if (action === 'list') {
      const { blobs } = await store.list({ prefix: 'conv/' });
      const convs = (await Promise.all(blobs.map(b => store.get(b.key, { type: 'json' })))).filter(Boolean);
      convs.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
      return json(200, {
        convs: convs.slice(0, 100).map(c => {
          const last = c.messages[c.messages.length - 1] || {};
          return { id: c.id, updatedAt: c.updatedAt, name: c.name || '', email: c.email, product: c.product, account: !!c.uid,
                   pid: convPid(c), unread: c.unread || 0, last: last.img && !last.text ? '📷 Photo' : String(last.text || '').slice(0, 120), lastFrom: last.from };
        }),
      });
    }

    if (action === 'get') {
      const id = String(q.conv || '');
      if (!CONV_RE.test(id)) return json(400, { error: 'invalid' });
      const conv = await store.get('conv/' + id, { type: 'json' });
      if (!conv) return json(404, { error: 'not found' });
      if (conv.unread) { conv.unread = 0; await store.setJSON('conv/' + id, conv); }
      let client = {};
      try { client = await clientInfo(conv); } catch (e) {}
      return json(200, { conv, client });
    }

    if ((action === 'reply' || action === 'photo') && event.httpMethod === 'POST') {
      const id = String(body.conv || '');
      const buf = action === 'photo' ? photoBuf(body.data) : null;
      const text = action === 'photo' ? (buf ? '📷 Photo' : '') : clean(body.text, MAX_TEXT);
      if (!CONV_RE.test(id) || !text) return json(400, { error: 'invalid' });
      const conv = await store.get('conv/' + id, { type: 'json' });
      if (!conv) return json(404, { error: 'not found' });
      const now = Date.now();
      const msg = { from: 'passeist', text: buf ? '' : text, at: now };
      { const lp = buf ? '' : linkedPid(text); if (lp) msg.pid = lp; }
      if (buf) {
        msg.img = crypto.randomBytes(8).toString('hex') + '.jpg';
        await store.set('media/' + id + '/' + msg.img, buf);
      }
      conv.messages.push(msg);
      conv.updatedAt = now;
      conv.unread = 0;
      // Client parti du site (Tom, 2026-11-18) : la réponse part aussi par e-mail, s'il en a laissé un
      let mailed = false;
      if (conv.email && now - (conv.seenAt || 0) > 90000) {
        try { mailed = await mailReply(conv, text); } catch (err) { console.error('e-mail réponse :', err.message); }
      }
      if (mailed) msg.mailed = true;
      await store.setJSON('conv/' + id, conv);
      // Le client a demandé à être prévenu de la réponse : notification
      try {
        if (clientPush.ready()) {
          const ps = getStore(clientPush.STORE);
          const hashes = (await ps.get('byconv/' + id, { type: 'json' })) || [];
          await Promise.all(hashes.map(h => clientPush.send(ps, h, (rec) => ({
            title: rec.lang === 'en' ? 'passéist replied' : 'passéist vous a répondu',
            body: text.slice(0, 140), url: '/?chat=1', tag: 'chat-' + id,
          }))));
        }
      } catch (err) { console.error('push client :', err.message); }
      return json(200, { ok: true, at: now, mailed, img: msg.img || '' });
    }

    if (action === 'delete' && event.httpMethod === 'POST') {
      const id = String(body.conv || '');
      if (!CONV_RE.test(id)) return json(400, { error: 'invalid' });
      const { blobs: media } = await store.list({ prefix: 'media/' + id + '/' });
      for (const m of media) await store.delete(m.key);
      await store.delete('conv/' + id);
      return json(200, { ok: true });
    }

    if (action === 'testpush' && event.httpMethod === 'POST') {
      const results = await notifyPhone(store, { id: 'test' }, 'Test : les notifications fonctionnent.');
      return json(200, { devices: results.length, results });
    }

    if (action === 'subscribe' && event.httpMethod === 'POST') {
      const sub = body.subscription;
      if (!sub || typeof sub.endpoint !== 'string' || !sub.keys) return json(400, { error: 'invalid' });
      const key = 'push/' + crypto.createHash('sha256').update(sub.endpoint).digest('hex').slice(0, 32);
      await store.setJSON(key, sub);
      return json(200, { ok: true });
    }

    return json(400, { error: 'unknown action' });
  } catch (err) {
    console.error('chat :', err.message);
    return json(500, { error: 'server' });
  }
};

// Lien d'une pièce du site collé dans un message (passeist.com/product/…-12345678) → sa référence
function linkedPid(text) {
  const m = String(text || '').match(/passeist\.com\/(?:en\/)?product\/[^\s?#]*?(\d{6,12})\b/i);
  return m ? m[1] : '';
}
// Pièce dont parle la discussion (la plus récente citée), pour la vignette de la liste
function convPid(c) {
  for (let i = (c.messages || []).length - 1; i >= 0; i--) if (c.messages[i].pid) return c.messages[i].pid;
  return (String(c.product || '').match(/réf\.\s*(\d{6,})/) || [])[1] || '';
}
