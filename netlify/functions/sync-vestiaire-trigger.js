// Netlify Function planifiée — lance l'import Vestiaire (GitHub Actions) à 20h, heure de Paris.
//
// Pourquoi ici et pas dans le cron GitHub : GitHub retarde ses tâches programmées
// de plusieurs heures (programmé 21h, l'import finissait entre 0h et 5h, nov. 2026).
// Les fonctions planifiées Netlify partent à l'heure.
//
// Netlify ne connaît que l'UTC : la fonction passe à 18h et 19h UTC et ne déclenche
// que si c'est 20h à Paris (18h UTC l'été, 19h UTC l'hiver).
// Déclenchement : événement repository_dispatch « sync-vestiaire » (permission
// Contents:write du GITHUB_TOKEN, la même que pour stripe-webhook.js).
// Filet de sécurité : sync-vestiaire.yml garde un créneau GitHub plus tardif qui
// ne lance l'import que si celui de 20h n'a pas eu lieu.

const GITHUB_REPO = process.env.GITHUB_REPO || 'passeist-site/passeist-site';

function parisHour(d) {
  const p = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', hour: 'numeric', hourCycle: 'h23' }).formatToParts(d);
  return Number(p.find(x => x.type === 'hour').value);
}

exports.handler = async () => {
  const h = parisHour(new Date());
  if (h !== 20) {
    console.log(`sync-vestiaire-trigger : ${h}h à Paris, pas le bon créneau`);
    return { statusCode: 200, body: 'skip' };
  }
  if (!process.env.GITHUB_TOKEN) {
    console.error('sync-vestiaire-trigger : GITHUB_TOKEN absent');
    return { statusCode: 500, body: 'no token' };
  }
  const r = await fetch(`https://api.github.com/repos/${GITHUB_REPO}/dispatches`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
      Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json',
      'User-Agent': 'passeist-sync-trigger',
    },
    body: JSON.stringify({ event_type: 'sync-vestiaire' }),
  });
  if (r.status !== 204) {
    console.error('sync-vestiaire-trigger : GitHub a répondu', r.status, (await r.text()).slice(0, 300));
    return { statusCode: 502, body: 'github ' + r.status };
  }
  console.log('sync-vestiaire-trigger : import lancé');
  return { statusCode: 200, body: 'ok' };
};

exports.parisHour = parisHour;
