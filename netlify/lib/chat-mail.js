// E-mails « passéist vous a répondu », regroupés (Tom, 2026-12-29).
//
// Une réponse ne part plus tout de suite par e-mail : elle est notée dans
// mail/<conv>/<heure>. chat-mail.js (chaque minute) envoie UN e-mail avec toutes les
// réponses rapprochées, 3 minutes après la dernière (15 au plus après la première).
// Au moment d'envoyer : rien si le client a tout vu, sinon seulement ce qu'il n'a pas vu.
//
// Clés à part de conv/<id>, pour ne jamais réécrire une discussion en même temps qu'un
// nouveau message : mail/<id>/<heure> (à envoyer), seen/<id> { at: dernier passage du client,
// m: dernière réponse vraiment affichée chez lui }, mailed/<id> (réponses parties par e-mail).
// Une clé par réponse : une lecture en retard de Netlify Blobs n'en fait perdre aucune.
const CALME = 3 * 60000, MAXI = 15 * 60000, ABANDON = 24 * 3600000;
const lire = (store, k) => store.get(k, { type: 'json' });
const derniere = conv => conv.messages.reduce((a, m) => m.from === 'passeist' ? Math.max(a, m.at) : a, 0);

// Client devant la discussion (à chaque lecture) : une écriture par minute, ou tout de
// suite s'il découvre une réponse
async function vu(store, conv, now = Date.now()) {
  const s = (await lire(store, 'seen/' + conv.id)) || { at: 0, m: 0 }, m = derniere(conv);
  if (m > s.m || now - s.at > 60000) await store.setJSON('seen/' + conv.id, { at: now, m: Math.max(m, s.m) });
}

// Réponse de passéist : notée pour l'e-mail. Renvoie true si le client n'est pas là.
async function noter(store, conv, at) {
  if (!conv.email) return false;
  await store.setJSON('mail/' + conv.id + '/' + at, { at });
  const s = await lire(store, 'seen/' + conv.id);
  return at - Math.max(conv.seenAt || 0, s ? s.at : 0) > 90000;
}

// Réponses parties par e-mail, pour l'affichage dans la messagerie
async function marquer(store, conv) {
  const l = (await lire(store, 'mailed/' + conv.id)) || [];
  conv.messages.forEach(m => { if (m.from === 'passeist' && l.includes(m.at)) m.mailed = true; });
}

// envoyer(conv, textes) → true si parti
async function passage(store, envoyer, now = Date.now()) {
  const n = { mails: 0, vus: 0, attente: 0, erreurs: 0 }, par = new Map();
  for (const b of (await store.list({ prefix: 'mail/' })).blobs) {
    const [, id, at] = b.key.split('/');
    if (!par.has(id)) par.set(id, []);
    par.get(id).push(+at);
  }
  for (const [id, ats] of par) {
    const effacer = () => Promise.all(ats.map(a => store.delete('mail/' + id + '/' + a)));
    const premier = Math.min(...ats), dernier = Math.max(...ats);
    try {
      if (now - dernier < CALME && now - premier < MAXI) { n.attente++; continue; }
      const conv = await lire(store, 'conv/' + id);
      if (!conv || !conv.email) { await effacer(); continue; }
      const s = await lire(store, 'seen/' + id), lu = s ? s.m : 0, deja = (await lire(store, 'mailed/' + id)) || [];
      const l = conv.messages.filter(m => m.from === 'passeist' && ats.includes(m.at) && m.at > lu && !m.mailed && !deja.includes(m.at));
      if (!l.length) n.vus++;
      else if (await envoyer(conv, l.map(m => m.text || '📷 Photo'))) {
        n.mails++;
        await effacer();   // d'abord : un même e-mail ne doit jamais partir deux fois
        await store.setJSON('mailed/' + id, [...deja, ...l.map(m => m.at)].slice(-300));
      }
      await effacer();
    } catch (err) {
      n.erreurs++;
      console.error('[chat-mail]', err.message);   // nouvel essai à la minute suivante
      if (now - dernier > ABANDON) await effacer().catch(() => {});
    }
  }
  return n;
}

async function oublier(store, id) {
  for (const b of (await store.list({ prefix: 'mail/' + id + '/' })).blobs) await store.delete(b.key);
  await store.delete('seen/' + id); await store.delete('mailed/' + id);
}

module.exports = { vu, noter, marquer, passage, oublier };
