// Anciennes adresses de type Vestiaire Collective (« /vetements-femme/…/haut-45rpm-en-coton-marine-70580848.shtml »).
// Google les a trouvées dans les données des pièces et les voyait en erreur 404 (631 adresses, Search
// Console, déc. 2026). Redirection permanente : vers la fiche si elle existe sur le site, sinon vers la
// page de son auteur, sinon vers la boutique.
let canonMap = null;
async function loadCanon(base) {
  if (canonMap) return canonMap;
  try { const r = await fetch(base + '/data/product-slugs.json'); if (r.ok) canonMap = await r.json(); } catch (e) {}
  return canonMap || {};
}
const AUTHORS = new Set(['45rpm', 'blue-blue-japan', 'comme-des-garcons', 'final-home', 'fumito-ganryu', 'issey-miyake', 'jun', 'junko-koshino', 'junya-watanabe', 'kansai-yamamoto', 'kijima-takayuki', 'limi-feu', 'maison-mihara-yasuhiro', 'monitaly', 'jipijapa', 'noir-kei-ninomiya', 'plantation', 'tigre-brocante', 'tsumori-chisato', 'yohji-yamamoto', 'yoshiki-hishinuma', 'zucca']);
const ALIAS = { ys: 'yohji-yamamoto', 'y-s': 'yohji-yamamoto', 'ys-for-men': 'yohji-yamamoto', 'ground-y': 'yohji-yamamoto', 'pleats-please': 'issey-miyake', 'pleats-please-issey-miyake': 'issey-miyake', hai: 'issey-miyake', 'issey-miyake-men': 'issey-miyake', 'me-issey-miyake': 'issey-miyake', 'jun-men': 'jun', 'junya-watanabe-man': 'junya-watanabe', 'comme-des-garcons-homme-plus': 'comme-des-garcons', 'comme-des-garcons-homme': 'comme-des-garcons', 'comme-des-garcons-shirt': 'comme-des-garcons', 'tricot-comme-des-garcons': 'comme-des-garcons', 'noir-kei-ninomiya': 'noir-kei-ninomiya', ganryu: 'fumito-ganryu', 'mihara-yasuhiro': 'maison-mihara-yasuhiro', '45r': '45rpm' };

exports.handler = async (event) => {
  let p = '', origin = 'https://passeist.com';
  try { const u = new URL(event.rawUrl); p = u.pathname; origin = u.origin; } catch (e) { p = event.path || ''; }
  const base = process.env.URL || origin;
  const seg = p.split('/').filter(Boolean);
  const m = p.match(/-(\d{6,12})\.shtml$/);
  let to = '/shop';
  const canon = m ? (await loadCanon(base))[m[1]] : '';
  if (canon) to = '/product/' + canon;
  else {
    const b = (seg[2] || '').toLowerCase();
    const a = ALIAS[b] || b;
    if (AUTHORS.has(a)) to = '/marques/' + a;
  }
  return { statusCode: 301, headers: { Location: to, 'Cache-Control': 'public, max-age=86400' }, body: '' };
};
