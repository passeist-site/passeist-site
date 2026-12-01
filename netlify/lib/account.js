// Comptes clients (Tom, déc. 2026) : outils partagés entre account.js et chat.js.
//
// Netlify Blobs, store « passeist-accounts » :
//   u/<uid>        profil (e-mail, prénom, favoris, tailles, discussion, clés Face ID…)
//   s/<sha256>     session (jeton gardé dans le navigateur, seule son empreinte est stockée)
//   c/<uid>        code de connexion à 6 chiffres en attente (empreinte, expiration, essais)
//   w/<id>         défi Face ID / clé d'accès en attente (2 minutes)
// uid = début de l'empreinte SHA-256 de l'adresse e-mail en minuscules.
const crypto = require('crypto');
const { getStore } = require('@netlify/blobs');

const STORE = 'passeist-accounts';
const SESSION_DAYS = 365;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const sha = s => crypto.createHash('sha256').update(String(s)).digest('hex');
const normEmail = e => String(e || '').trim().toLowerCase().slice(0, 200);
const uidOf = email => sha('passeist:' + normEmail(email)).slice(0, 24);
const store = () => getStore(STORE);

function bearer(event) {
  const h = event.headers || {};
  const a = h.authorization || h.Authorization || '';
  const m = /^Bearer\s+([a-f0-9]{64})$/i.exec(a);
  return m ? m[1].toLowerCase() : '';
}

async function newSession(st, uid, ua) {
  const token = crypto.randomBytes(32).toString('hex');
  await st.setJSON('s/' + sha(token), { uid, created: Date.now(), exp: Date.now() + SESSION_DAYS * 864e5, ua: String(ua || '').slice(0, 120) });
  return token;
}

// Session valide → { uid, user, key } (la session est prolongée au plus une fois par jour)
async function sessionOf(event, st) {
  const token = bearer(event);
  if (!token) return null;
  st = st || store();
  const key = 's/' + sha(token);
  const s = await st.get(key, { type: 'json' });
  if (!s || !s.uid || s.exp < Date.now()) return null;
  const user = await st.get('u/' + s.uid, { type: 'json' });
  if (!user) return null;
  if (s.exp - Date.now() < (SESSION_DAYS - 1) * 864e5) {
    s.exp = Date.now() + SESSION_DAYS * 864e5;
    try { await st.setJSON(key, s); } catch (e) {}
  }
  return { uid: s.uid, user, key };
}

module.exports = { STORE, EMAIL_RE, sha, normEmail, uidOf, store, bearer, newSession, sessionOf };
