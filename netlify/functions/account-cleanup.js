// Netlify Function planifiée (chaque semaine) — ménage des comptes clients :
// sessions expirées, codes et défis Face ID périmés, comptes sans connexion
// depuis 3 ans (promis dans la page Confidentialité), avec leur discussion,
// ses photos et leurs alertes.
const { getStore, connectLambda } = require('@netlify/blobs');
const A = require('../lib/account');

exports.handler = async (event) => {
  try { connectLambda(event); } catch (e) {}
  const st = A.store();
  const now = Date.now();
  const n = { sessions: 0, codes: 0, accounts: 0 };
  for (const prefix of ['s/', 'w/', 'c/']) {
    const { blobs } = await st.list({ prefix });
    for (const b of blobs) {
      const v = await st.get(b.key, { type: 'json' });
      const old = !v || (prefix === 'c/' ? (!v.sent || !v.sent.some(t => t > now - 864e5)) && !(v.exp > now) : !(v.exp > now));
      if (old) { await st.delete(b.key); n[prefix === 's/' ? 'sessions' : 'codes']++; }
    }
  }
  const limit = now - 3 * 365 * 864e5;
  const { blobs: users } = await st.list({ prefix: 'u/' });
  for (const b of users) {
    const u = await st.get(b.key, { type: 'json' });
    if (!u || (u.lastSeen || u.createdAt || 0) > limit) continue;
    if (u.conv) {
      const cst = getStore('passeist-chat');
      const { blobs: media } = await cst.list({ prefix: 'media/' + u.conv + '/' });
      for (const m of media) await cst.delete(m.key);
      await cst.delete('conv/' + u.conv);
    }
    const ast = getStore('passeist-alerts');
    const { blobs: al } = await ast.list({ prefix: 'a/' });
    for (const x of al) { const a = await ast.get(x.key, { type: 'json' }); if (a && a.email === u.email) await ast.delete(x.key); }
    await st.delete(b.key);
    n.accounts++;
  }
  console.log('[account-cleanup]', JSON.stringify(n));
  return { statusCode: 200, body: JSON.stringify(n) };
};
