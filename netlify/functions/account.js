// Netlify Function — comptes clients passéist (Tom, déc. 2026).
//
// Connexion sans mot de passe : code à 6 chiffres par e-mail (ou lien dans
// l'e-mail), puis Face ID / empreinte (clé d'accès WebAuthn) si le client le veut.
// Le jeton de session reste dans le navigateur (en-tête Authorization: Bearer).
//
//   POST ?action=code        {email, lang}                       → envoie le code
//   POST ?action=verify      {email|uid, code, favorites, conv}  → {token, me}
//   GET  ?action=whoami | me                                     → profil (me : + commandes, alertes)
//   POST ?action=save        {favorites?, cart?, sizes?, name?, lang?}
//   POST ?action=view        {id}                                → pièce regardée (pour la messagerie)
//   POST ?action=alert       {on, brands} | {off: jeton}         → alertes « nouvelles pièces »
//   POST ?action=newsletter  {on}                               → nouvelles pièces chaque semaine
//   POST ?action=logout | delete | export
//   POST ?action=pk-options  {mode: 'register'|'login'}          → défi Face ID
//   POST ?action=pk-register {...}  /  ?action=pk-login {...}
//
// Stockage : voir netlify/lib/account.js. Aucune donnée personnelle dans le dépôt.
const crypto = require('crypto');
const { getStore, connectLambda } = require('@netlify/blobs');
const A = require('../lib/account');

const MAX_FAVS = 300;
const json = (statusCode, body) => ({
  statusCode,
  headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  body: JSON.stringify(body),
});
const b64u = buf => Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = s => Buffer.from(String(s || '').replace(/-/g, '+').replace(/_/g, '/'), 'base64');
const clean = (s, n) => String(s || '').replace(/[\r\n\t]/g, ' ').trim().slice(0, n);

function clientIp(event) {
  const h = event.headers || {};
  return h['x-nf-client-connection-ip'] || (h['x-forwarded-for'] || '').split(',')[0].trim() || '?';
}
// Limites par adresse IP (mémoire de l'instance)
const HITS = new Map();
function rateOk(key, max, ms) {
  const now = Date.now();
  const list = (HITS.get(key) || []).filter(t => t > now - ms);
  if (list.length >= max) return false;
  list.push(now); HITS.set(key, list);
  if (HITS.size > 5000) HITS.clear();
  return true;
}

// ── Origine du site : passeist.com (et localhost / aperçus Netlify pour les essais) ──
function siteOrigin(event) {
  const h = event.headers || {};
  const o = String(h.origin || h.Origin || '');
  try {
    const u = new URL(o);
    if (u.hostname === 'passeist.com' || u.hostname === 'www.passeist.com') return { origin: o, rpId: 'passeist.com' };
    if (u.hostname === 'localhost' || /\.netlify\.app$/.test(u.hostname)) return { origin: o, rpId: u.hostname };
  } catch (e) {}
  return null;
}

// ── Profil renvoyé au navigateur ──
function publicMe(user) {
  return {
    email: user.email, name: user.name || '', lang: user.lang || 'fr', since: user.createdAt,
    favorites: user.favorites || [], cart: user.cart || [], sizes: user.sizes || {}, conv: user.conv || '', nlAsked: !!user.nlAsked,
    passkeys: (user.passkeys || []).map(p => ({ id: p.id.slice(0, 10), added: p.added, name: p.name || '' })),
  };
}

// ── Commandes Stripe du client (par son e-mail) ──
async function ordersOf(email) {
  const key = process.env.STRIPE_SECRET_KEY || '';
  if (!key) return [];
  const stripe = require('stripe')(key);
  const live = !key.startsWith('sk_test');
  const { step, trackUrl } = require('../lib/order-status');
  let REFS = {}; try { REFS = require('./refs.json'); } catch (e) {}
  const r = await stripe.checkout.sessions.list({ customer_details: { email }, limit: 20, expand: ['data.payment_intent.latest_charge'] });
  const paid = r.data.filter(s => s.payment_status === 'paid' && s.livemode === live);
  let ost = null; try { ost = getStore('passeist-orders'); } catch (e) {}
  return Promise.all(paid.map(async s => {
    const pi = s.payment_intent && typeof s.payment_intent === 'object' ? s.payment_intent : {};
    const md = s.metadata || {};
    const ids = String(md.passeist_ids || '').split(',').filter(Boolean);
    let st = null, bx = null;
    if (ost) {
      try { bx = await ost.get('boxtal/' + s.id, { type: 'json' }); } catch (e) {}
      if (bx && bx.id) { try { st = await ost.get('boxtal-status/' + bx.id, { type: 'json' }); } catch (e) {} }
    }
    const ship = pi.shipping || {};
    // Étapes affichées au client : paid → ready → shipped (→ pickup) → delivered
    let stage = 'paid';
    if (st) { const k = step(st).key; stage = k === 'delivered' ? 'delivered' : k === 'pickup' ? 'pickup' : k === 'label' ? 'ready' : k === 'problem' ? 'problem' : 'shipped'; }
    else if (ship.tracking_number) stage = 'shipped';
    else if (bx && bx.id) stage = 'ready';
    const number = (st && st.number) || ship.tracking_number || '';
    const carrier = (st && st.carrier) || ship.carrier || '';
    const ch = pi.latest_charge && typeof pi.latest_charge === 'object' ? pi.latest_charge : {};
    return {
      id: s.id.slice(-10), at: s.created * 1000, amount: (s.amount_total || 0) / 100,
      items: ids.map(id => ({ id, label: [(REFS[id] || {}).b, (REFS[id] || {}).t].filter(Boolean).join(' · ') })),
      what: String(pi.description || '').split(' · ')[0],
      stage, track: (st && st.url) || trackUrl(carrier, number), receipt: ch.receipt_url || '',
      relay: md.ship_mode === 'relay' ? (md.relay_name || '') : '',
    };
  }));
}

// ── Alertes « nouvelles pièces » liées à l'adresse (store de alerts.js) ──
async function alertsOf(email) {
  const ast = getStore('passeist-alerts');
  const eh = crypto.createHash('sha256').update(email).digest('hex').slice(0, 16);
  const { blobs } = await ast.list({ prefix: 'a/' });
  const out = [];
  for (const b of blobs) {
    const a = await ast.get(b.key, { type: 'json' });
    if (a && a.eh === eh) out.push({ t: b.key.slice(2), brands: a.brands || (a.brand ? [a.brand] : []), cats: a.cats || (a.cat ? [a.cat] : []), gender: a.gender || '', auto: !!a.acct });
  }
  return out;
}

// ── E-mail du code ──
async function mailCode(email, uid, code, lang) {
  const brevo = require('../lib/brevo');
  const en = lang === 'en';
  const url = (process.env.URL || 'https://passeist.com') + '/?login=' + uid + '-' + code;
  const html = `<div style="background:#f4f1ec;padding:28px 12px;font-family:Helvetica,Arial,sans-serif;color:#1C2230">
  <div style="max-width:480px;margin:0 auto;background:#fff;border-radius:14px;padding:30px 26px;text-align:center">
    <div style="font-size:28px;letter-spacing:-1px;margin-bottom:22px">passéist<span style="color:#5a7593">.</span></div>
    <p style="font-size:15px;line-height:1.6;margin:0 0 18px">${en ? 'Your sign-in code' : 'Votre code de connexion'}</p>
    <div style="font-size:34px;letter-spacing:10px;font-weight:300;margin:0 0 22px">${code}</div>
    <a href="${url}" style="display:inline-block;background:#1C2230;color:#fff;text-decoration:none;padding:13px 24px;border-radius:6px;font-size:13px;letter-spacing:.08em">${en ? 'Sign in directly' : 'Me connecter directement'}</a>
    <p style="font-size:12.5px;line-height:1.6;color:#8a8780;margin:22px 0 0">${en ? 'Valid for 15 minutes. If you did not ask for it, simply ignore this email.' : 'Valable 15 minutes. Si vous ne l’avez pas demandé, ignorez simplement cet e-mail.'}</p>
  </div></div>`;
  return brevo.sendOne({ to: email, subject: en ? 'Your passéist code: ' + code : 'Votre code passéist : ' + code, html });
}

// ── Lecture minimale du CBOR (clé publique d'une clé d'accès) ──
function cbor(buf) {
  let p = 0;
  function len(ai) {
    if (ai < 24) return ai;
    if (ai === 24) return buf[p++];
    if (ai === 25) { const v = buf.readUInt16BE(p); p += 2; return v; }
    if (ai === 26) { const v = buf.readUInt32BE(p); p += 4; return v; }
    if (ai === 27) { const v = Number(buf.readBigUInt64BE(p)); p += 8; return v; }
    throw new Error('cbor len');
  }
  function item() {
    const b = buf[p++]; const mt = b >> 5, ai = b & 31;
    if (mt === 0) return len(ai);
    if (mt === 1) return -1 - len(ai);
    if (mt === 2) { const n = len(ai); const v = buf.slice(p, p + n); p += n; return v; }
    if (mt === 3) { const n = len(ai); const v = buf.slice(p, p + n).toString('utf8'); p += n; return v; }
    if (mt === 4) { const n = len(ai); const a = []; for (let i = 0; i < n; i++) a.push(item()); return a; }
    if (mt === 5) { const n = len(ai); const m = new Map(); for (let i = 0; i < n; i++) { const k = item(); m.set(k, item()); } return m; }
    if (mt === 7) { if (ai === 20) return false; if (ai === 21) return true; if (ai === 22) return null; }
    throw new Error('cbor type');
  }
  const v = item();
  return { value: v, end: p };
}
// Clé publique COSE → JWK (ES256 ou RS256)
function coseToJwk(m) {
  const kty = m.get(1), alg = m.get(3);
  if (kty === 2 && alg === -7) return { alg, jwk: { kty: 'EC', crv: 'P-256', x: b64u(m.get(-2)), y: b64u(m.get(-3)) } };
  if (kty === 3 && alg === -257) return { alg, jwk: { kty: 'RSA', n: b64u(m.get(-1)), e: b64u(m.get(-2)) } };
  throw new Error('algorithme non pris en charge');
}
function parseAuthData(ad) {
  const out = { rpIdHash: ad.slice(0, 32), flags: ad[32], counter: ad.readUInt32BE(33) };
  if (out.flags & 0x40) {
    const credLen = ad.readUInt16BE(53);
    out.credId = ad.slice(55, 55 + credLen);
    out.cose = cbor(ad.slice(55 + credLen)).value;
  }
  return out;
}
function checkClientData(raw, type, challenge, origin) {
  const c = JSON.parse(raw.toString('utf8'));
  if (c.type !== type) throw new Error('type');
  if (c.challenge !== challenge) throw new Error('défi');
  if (c.origin !== origin) throw new Error('origine');
}

exports.handler = async (event) => {
  try { connectLambda(event); } catch (e) {}
  let st;
  try { st = A.store(); } catch (e) { return json(503, { error: 'unavailable' }); }
  const q = event.queryStringParameters || {};
  const action = q.action || '';
  let body = {};
  if (event.httpMethod === 'POST') {
    try { body = JSON.parse(event.body || '{}'); } catch (e) { return json(400, { error: 'json' }); }
  }
  const ip = clientIp(event);
  const lang = body.lang === 'en' ? 'en' : 'fr';

  try {
    // ── 1. Envoi du code ──
    if (action === 'code' && event.httpMethod === 'POST') {
      const email = A.normEmail(body.email);
      if (!A.EMAIL_RE.test(email)) return json(400, { error: 'email' });
      if (body.website) return json(200, { ok: true });               // champ piège des robots
      if (!rateOk('code:' + ip, 8, 10 * 60e3)) return json(429, { error: 'too many' });
      const uid = A.uidOf(email);
      const prev = (await st.get('c/' + uid, { type: 'json' })) || {};
      const sent = (prev.sent || []).filter(t => t > Date.now() - 3600e3);
      // Un code toutes les 60 s au plus : sinon on ne renvoie rien, le dernier code reste bon
      const last = sent.length ? Math.max(...sent) : 0;
      if (Date.now() - last < 60e3) return json(200, { ok: true, wait: Math.ceil((last + 60e3 - Date.now()) / 1000) });
      if (sent.length >= 5) return json(429, { error: 'too many' });
      const code = String(crypto.randomInt(0, 1e6)).padStart(6, '0');
      // Les codes encore valables restent bons : peu importe lequel des e-mails le client ouvre
      const codes = [...(prev.codes || (prev.h ? [{ h: prev.h, exp: prev.exp }] : [])).filter(c => c.exp > Date.now()), { h: A.sha(uid + ':' + code), exp: Date.now() + 15 * 60e3 }].slice(-3);
      await st.setJSON('c/' + uid, { codes, tries: prev.codes ? (prev.tries || 0) : 0, sent: [...sent, Date.now()], email, lang });
      let mailed = false;
      try { mailed = await mailCode(email, uid, code, lang); } catch (e) { console.error('code e-mail :', e.message); }
      if (!mailed) return json(502, { error: 'mail' });
      return json(200, { ok: true });
    }

    // ── 2. Vérification du code (champ ou lien de l'e-mail) ──
    if (action === 'verify' && event.httpMethod === 'POST') {
      if (!rateOk('verify:' + ip, 20, 10 * 60e3)) return json(429, { error: 'too many' });
      const email = A.normEmail(body.email);
      const uid = /^[a-f0-9]{24}$/.test(String(body.uid || '')) ? body.uid : (A.EMAIL_RE.test(email) ? A.uidOf(email) : '');
      const code = String(body.code || '').replace(/\D/g, '');
      if (!uid || code.length !== 6) return json(400, { error: 'code' });
      const c = await st.get('c/' + uid, { type: 'json' });
      const valid = c ? (c.codes || (c.h ? [{ h: c.h, exp: c.exp }] : [])).filter(x => x.exp > Date.now()) : [];
      if (!valid.length || c.tries >= 5) return json(400, { error: 'expired' });
      const hh = Buffer.from(A.sha(uid + ':' + code));
      const ok = valid.some(x => crypto.timingSafeEqual(Buffer.from(x.h), hh));
      if (!ok) { c.tries = (c.tries || 0) + 1; await st.setJSON('c/' + uid, c); return json(400, { error: 'wrong', left: Math.max(0, 5 - c.tries) }); }
      await st.setJSON('c/' + uid, { sent: c.sent || [] });            // code utilisé
      let user = await st.get('u/' + uid, { type: 'json' });
      const isNew = !user;
      if (!user) user = { email: c.email, createdAt: Date.now(), favorites: [], sizes: {}, lang: c.lang || lang, passkeys: [] };
      // Favoris déjà mis sur ce téléphone : ajoutés au compte
      const local = Array.isArray(body.favorites) ? body.favorites.map(String).filter(x => /^\d{4,12}$/.test(x)) : [];
      user.favorites = [...new Set([...(user.favorites || []), ...local])].slice(-MAX_FAVS);
      user.cart = mergeCart(user.cart, body.cart);
      const nm = clean(body.name, 60);
      if (nm && !user.name && !/[?!.,:]/.test(nm)) user.name = nm;
      // Discussion de ce téléphone : rattachée au compte (ou fusionnée avec la sienne)
      await linkConv(user, uid, String(body.conv || ''));
      user.lastSeen = Date.now();
      await st.setJSON('u/' + uid, user);
      if (body.newsletter === true) { try { await setNewsletter(user.email, user.lang || lang, true); } catch (e) { console.error('newsletter :', e.message); } }
      const token = await A.newSession(st, uid, (event.headers || {})['user-agent']);
      return json(200, { ok: true, token, isNew, me: publicMe(user) });
    }

    // ── Clés d'accès (Face ID) : défi ──
    if (action === 'pk-options' && event.httpMethod === 'POST') {
      const site = siteOrigin(event);
      if (!site) return json(400, { error: 'origin' });
      if (!rateOk('pk:' + ip, 30, 10 * 60e3)) return json(429, { error: 'too many' });
      const challenge = b64u(crypto.randomBytes(32));
      const wid = crypto.randomBytes(12).toString('hex');
      if (body.mode === 'register') {
        const sess = await A.sessionOf(event, st);
        if (!sess) return json(401, { error: 'auth' });
        await st.setJSON('w/' + wid, { challenge, uid: sess.uid, exp: Date.now() + 120e3 });
        return json(200, { wid, publicKey: {
          challenge, rp: { name: 'passéist', id: site.rpId },
          user: { id: b64u(Buffer.from(sess.uid)), name: sess.user.email, displayName: sess.user.name || sess.user.email },
          pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
          authenticatorSelection: { residentKey: 'required', requireResidentKey: true, userVerification: 'preferred' },
          excludeCredentials: (sess.user.passkeys || []).map(p => ({ type: 'public-key', id: p.id })),
          timeout: 60000, attestation: 'none',
        } });
      }
      await st.setJSON('w/' + wid, { challenge, exp: Date.now() + 120e3 });
      return json(200, { wid, publicKey: { challenge, rpId: site.rpId, userVerification: 'preferred', timeout: 60000, allowCredentials: [] } });
    }

    if (action === 'pk-register' && event.httpMethod === 'POST') {
      const site = siteOrigin(event);
      const sess = await A.sessionOf(event, st);
      if (!site || !sess) return json(401, { error: 'auth' });
      const w = await st.get('w/' + String(body.wid || '').replace(/[^a-f0-9]/g, ''), { type: 'json' });
      if (!w || w.exp < Date.now() || w.uid !== sess.uid) return json(400, { error: 'expired' });
      await st.delete('w/' + body.wid);
      checkClientData(unb64u(body.clientDataJSON), 'webauthn.create', w.challenge, site.origin);
      const att = cbor(unb64u(body.attestationObject)).value;
      const ad = parseAuthData(att.get('authData'));
      if (!ad.rpIdHash.equals(crypto.createHash('sha256').update(site.rpId).digest())) throw new Error('rpId');
      if (!(ad.flags & 1) || !ad.credId) throw new Error('flags');
      const { alg, jwk } = coseToJwk(ad.cose);
      crypto.createPublicKey({ key: jwk, format: 'jwk' });            // clé lisible
      const user = sess.user;
      user.passkeys = (user.passkeys || []).filter(p => p.id !== b64u(ad.credId)).slice(-9);
      user.passkeys.push({ id: b64u(ad.credId), alg, jwk, counter: ad.counter, rpId: site.rpId, added: Date.now(), name: clean(body.device, 60) });
      await st.setJSON('u/' + sess.uid, user);
      return json(200, { ok: true });
    }

    if (action === 'pk-login' && event.httpMethod === 'POST') {
      const site = siteOrigin(event);
      if (!site) return json(400, { error: 'origin' });
      if (!rateOk('pkl:' + ip, 20, 10 * 60e3)) return json(429, { error: 'too many' });
      const w = await st.get('w/' + String(body.wid || '').replace(/[^a-f0-9]/g, ''), { type: 'json' });
      if (!w || w.exp < Date.now() || w.uid) return json(400, { error: 'expired' });
      await st.delete('w/' + body.wid);
      const uid = unb64u(body.userHandle).toString('utf8');
      if (!/^[a-f0-9]{24}$/.test(uid)) return json(401, { error: 'unknown' });
      const user = await st.get('u/' + uid, { type: 'json' });
      const pk = user && (user.passkeys || []).find(p => p.id === String(body.id || ''));
      if (!pk) return json(401, { error: 'unknown' });
      const cdj = unb64u(body.clientDataJSON);
      checkClientData(cdj, 'webauthn.get', w.challenge, site.origin);
      const authData = unb64u(body.authenticatorData);
      const ad = parseAuthData(authData);
      if (!ad.rpIdHash.equals(crypto.createHash('sha256').update(site.rpId).digest()) || !(ad.flags & 1)) return json(401, { error: 'auth' });
      const data = Buffer.concat([authData, crypto.createHash('sha256').update(cdj).digest()]);
      const key = crypto.createPublicKey({ key: pk.jwk, format: 'jwk' });
      const good = crypto.verify('sha256', data, pk.alg === -7 ? { key, dsaEncoding: 'der' } : key, unb64u(body.signature));
      if (!good) return json(401, { error: 'auth' });
      if (ad.counter && pk.counter && ad.counter <= pk.counter) return json(401, { error: 'counter' });
      pk.counter = ad.counter;
      user.lastSeen = Date.now();
      const local = Array.isArray(body.favorites) ? body.favorites.map(String).filter(x => /^\d{4,12}$/.test(x)) : [];
      user.favorites = [...new Set([...(user.favorites || []), ...local])].slice(-MAX_FAVS);
      user.cart = mergeCart(user.cart, body.cart);
      await linkConv(user, uid, String(body.conv || ''));
      await st.setJSON('u/' + uid, user);
      const token = await A.newSession(st, uid, (event.headers || {})['user-agent']);
      return json(200, { ok: true, token, me: publicMe(user) });
    }

    // ── À partir d'ici : client connecté ──
    const sess = await A.sessionOf(event, st);
    if (!sess) return json(401, { error: 'auth' });
    const { uid, user } = sess;

    // Au chargement du site : profil seul (sans les commandes, plus rapide)
    if (action === 'whoami') {
      const auto = (await alertsOf(user.email).catch(() => [])).find(a => a.auto);
      // Résumé des commandes pour le bandeau de l'accueil, recalculé au plus toutes les 10 minutes
      let dirty = false;
      if (!user.osum || Date.now() - user.osum.at > 10 * 60e3) {
        const list = await ordersOf(user.email).catch(() => null);
        if (list) { user.osum = { at: Date.now(), total: list.length, active: list.filter(o => o.stage !== 'delivered' && Date.now() - o.at < 45 * 864e5).length }; dirty = true; }
      }
      if (Date.now() - (user.lastSeen || 0) > 864e5) { user.lastSeen = Date.now(); dirty = true; }
      if (dirty) await st.setJSON('u/' + uid, user);
      return json(200, { me: { ...publicMe(user), authorsAlert: auto ? auto.brands : null, orders: user.osum ? { total: user.osum.total, active: user.osum.active } : null } });
    }

    if (action === 'me') {
      const out = { me: publicMe(user) };
      const [orders, alerts, nl] = await Promise.all([
        ordersOf(user.email).catch(e => { console.error('commandes :', e.message); return null; }),
        alertsOf(user.email).catch(() => []),
        newsletterOf(user.email).catch(() => null),
      ]);
      out.orders = orders; out.alerts = alerts; out.newsletter = nl;
      // Dernier message de la discussion avec passéist, pour la page compte
      try {
        const conv = user.conv ? await getStore('passeist-chat').get('conv/' + user.conv, { type: 'json' }) : null;
        const ms = conv && Array.isArray(conv.messages) ? conv.messages : [];
        const last = ms[ms.length - 1];
        out.chat = last ? { n: ms.length, from: last.from, text: String(last.text || '').slice(0, 120), photo: !!last.img, at: last.at } : null;
      } catch (e) { out.chat = null; }
      if (Date.now() - (user.lastSeen || 0) > 3600e3) { user.lastSeen = Date.now(); await st.setJSON('u/' + uid, user); }
      return json(200, out);
    }

    if (action === 'save' && event.httpMethod === 'POST') {
      if (Array.isArray(body.cart)) user.cart = mergeCart([], body.cart);
      if (Array.isArray(body.favorites)) user.favorites = [...new Set(body.favorites.map(String).filter(x => /^\d{4,12}$/.test(x)))].slice(-MAX_FAVS);
      if (body.sizes && typeof body.sizes === 'object') {
        user.sizes = {};
        for (const k of ['top', 'bottom', 'shoes']) { const v = clean(body.sizes[k], 12); if (v) user.sizes[k] = v; }
      }
      if (typeof body.name === 'string') { const n = clean(body.name, 60); if (!/[?!.,:]/.test(n)) user.name = n; }
      if (body.lang === 'en' || body.lang === 'fr') user.lang = body.lang;
      if (body.nlAsked === true) user.nlAsked = true;     // proposition de la newsletter déjà faite une fois
      await st.setJSON('u/' + uid, user);
      return json(200, { ok: true, me: publicMe(user) });
    }

    if (action === 'view' && event.httpMethod === 'POST') {
      const id = String(body.id || '').replace(/\D/g, '').slice(0, 12);
      user.view = id ? { id, at: Date.now() } : null;
      await st.setJSON('u/' + uid, user);
      return json(200, { ok: true });
    }

    if (action === 'alert' && event.httpMethod === 'POST') {
      const ast = getStore('passeist-alerts');
      if (body.off) {
        const t = String(body.off).replace(/[^a-f0-9]/g, '').slice(0, 40);
        const a = t && await ast.get('a/' + t, { type: 'json' });
        if (a && a.email === user.email) await ast.delete('a/' + t);
        return json(200, { ok: true, alerts: await alertsOf(user.email) });
      }
      // Alerte « mes auteurs » (une seule par compte, remplacée à chaque réglage)
      for (const a of await alertsOf(user.email)) if (a.auto) await ast.delete('a/' + a.t);
      const brands = [...new Set((Array.isArray(body.brands) ? body.brands : []).map(b => clean(b, 80).toUpperCase()).filter(Boolean))].slice(0, 20).sort();
      if (body.on && brands.length) {
        const eh = crypto.createHash('sha256').update(user.email).digest('hex').slice(0, 16);
        await ast.setJSON('a/' + crypto.randomBytes(16).toString('hex'), { email: user.email, eh, lang: user.lang || 'fr', brands, cats: [], gender: '', acct: uid, created: new Date().toISOString() });
      }
      return json(200, { ok: true, alerts: await alertsOf(user.email) });
    }

    if (action === 'newsletter' && event.httpMethod === 'POST') {
      const on = await setNewsletter(user.email, user.lang || 'fr', body.on === true);
      if (!user.nlAsked) { user.nlAsked = true; await st.setJSON('u/' + uid, user); }
      return json(200, { ok: true, newsletter: on });
    }

    if (action === 'pk-remove' && event.httpMethod === 'POST') {
      user.passkeys = [];
      await st.setJSON('u/' + uid, user);
      return json(200, { ok: true, me: publicMe(user) });
    }

    if (action === 'logout' && event.httpMethod === 'POST') {
      await st.delete(sess.key);
      return json(200, { ok: true });
    }

    if (action === 'export') {
      const cst = getStore('passeist-chat');
      const conv = user.conv ? await cst.get('conv/' + user.conv, { type: 'json' }) : null;
      const { passkeys, ...rest } = user;
      return json(200, { compte: { ...rest, passkeys: (passkeys || []).map(p => ({ added: p.added, name: p.name })) },
        discussion: conv ? conv.messages.map(m => ({ de: m.from, texte: m.text, photo: !!m.img, date: new Date(m.at).toISOString() })) : [],
        alertes: await alertsOf(user.email), commandes: await ordersOf(user.email).catch(() => []) });
    }

    // Suppression du compte : profil, sessions, discussion (et ses photos), alertes.
    // Les commandes restent chez Stripe (obligation comptable).
    if (action === 'delete' && event.httpMethod === 'POST') {
      const { blobs } = await st.list({ prefix: 's/' });
      for (const b of blobs) { const s = await st.get(b.key, { type: 'json' }); if (s && s.uid === uid) await st.delete(b.key); }
      if (user.conv) {
        const cst = getStore('passeist-chat');
        const { blobs: media } = await cst.list({ prefix: 'media/' + user.conv + '/' });
        for (const m of media) await cst.delete(m.key);
        await cst.delete('conv/' + user.conv);
      }
      const ast = getStore('passeist-alerts');
      for (const a of await alertsOf(user.email)) await ast.delete('a/' + a.t);
      await st.delete('u/' + uid);
      await st.delete('c/' + uid);
      return json(200, { ok: true });
    }

    return json(400, { error: 'unknown action' });
  } catch (err) {
    console.error('account :', err.message);
    return json(500, { error: 'server' });
  }
};

// Newsletter « nouvelles pièces » : uniquement si le client l'a choisi (case décochée par
// défaut, interrupteur dans « Mon compte »). Même liste que l'inscription du site (newsletter.js).
async function setNewsletter(email, lang, on) {
  const brevo = require('../lib/brevo');
  const nst = getStore('passeist-newsletter');
  const key = 'sub/' + crypto.createHash('sha256').update(email).digest('hex').slice(0, 32);
  if (on) {
    const already = await nst.get(key, { type: 'json' });
    const sub = { email, lang, at: new Date().toISOString(), synced: false, from: 'compte' };
    try { sub.synced = await brevo.addToBrevo(email, lang); } catch (e) { console.error('brevo :', e.message); }
    await nst.setJSON(key, sub);
    if (!already) {
      try { await require('../lib/admin-push').notifyAdmin({ title: 'passéist · nouvel abonné', body: email + ' (compte)', url: '/messagerie/#newsletter', tag: 'newsletter-sub-' + key.slice(4, 12) }); } catch (e) {}
    }
  } else {
    await nst.delete(key);
    try { await brevo.removeFromBrevo(email); } catch (e) { console.error('brevo retrait :', e.message); }
  }
  return on;
}
async function newsletterOf(email) {
  try { const v = await require('../lib/brevo').inBrevo(email); if (v !== null) return v; } catch (e) { console.error('brevo :', e.message); }
  const key = 'sub/' + crypto.createHash('sha256').update(email).digest('hex').slice(0, 32);
  return !!(await getStore('passeist-newsletter').get(key, { type: 'json' }));
}

// Panier du compte : identifiants de pièces, sans doublon, 20 au plus
function mergeCart(a, b) {
  const ok = x => /^\d{4,12}$/.test(x);
  return [...new Set([...(Array.isArray(a) ? a : []), ...(Array.isArray(b) ? b : [])].map(String).filter(ok))].slice(-20);
}

// Rattache la discussion du navigateur au compte. Si le compte en a déjà une,
// les messages du navigateur y sont ajoutés (une seule discussion par client).
async function linkConv(user, uid, local) {
  const CONV_RE = /^[a-z0-9]{16,40}$/i;
  const cst = getStore('passeist-chat');
  const valid = CONV_RE.test(local) ? await cst.get('conv/' + local, { type: 'json' }) : null;
  if (!user.conv) {
    if (!valid) return;
    user.conv = local;
  } else if (valid && local !== user.conv) {
    const main = await cst.get('conv/' + user.conv, { type: 'json' });
    if (!main) { user.conv = local; }
    else {
      main.messages = [...main.messages, ...valid.messages].sort((a, b) => a.at - b.at).slice(-300);
      main.updatedAt = Math.max(main.updatedAt || 0, valid.updatedAt || 0);
      main.unread = (main.unread || 0) + (valid.unread || 0);
      await cst.setJSON('conv/' + user.conv, main);
      // Les photos de l'ancienne discussion restent lisibles sous leur nouvelle discussion
      const { blobs } = await cst.list({ prefix: 'media/' + local + '/' });
      for (const b of blobs) {
        const d = await cst.get(b.key, { type: 'arrayBuffer' });
        if (d) await cst.set('media/' + user.conv + '/' + b.key.split('/').pop(), d);
        await cst.delete(b.key);
      }
      await cst.delete('conv/' + local);
    }
  }
  const conv = await cst.get('conv/' + user.conv, { type: 'json' });
  if (conv) {
    conv.uid = uid; conv.email = user.email;
    if (user.name && !conv.name) conv.name = user.name;
    await cst.setJSON('conv/' + user.conv, conv);
  }
}
