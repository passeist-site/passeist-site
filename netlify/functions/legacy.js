// Anciennes adresses de type Vestiaire Collective (« /vetements-femme/…/haut-45rpm-en-coton-marine-70580848.shtml »).
// Google les a trouvées dans les données des pièces et les voyait en erreur 404 (631 adresses, Search
// Console, déc. 2026). Redirection permanente : vers la fiche si la pièce est en vente, sinon vers la
// page de son auteur, sinon vers la boutique.
const PRODUCTS = require('./products.json');
const AUTHORS = new Set(['45rpm', 'blue-blue-japan', 'comme-des-garcons', 'final-home', 'fumito-ganryu', 'issey-miyake', 'jun-men', 'junko-koshino', 'junya-watanabe', 'kansai-yamamoto', 'kijima-takayuki', 'limi-feu', 'maison-mihara-yasuhiro', 'noir-kei-ninomiya', 'plantation', 'tigre-brocante', 'tsumori-chisato', 'yohji-yamamoto', 'yoshiki-hishinuma', 'zucca']);
const ALIAS = { ys: 'yohji-yamamoto', 'y-s': 'yohji-yamamoto', 'ys-for-men': 'yohji-yamamoto', 'ground-y': 'yohji-yamamoto', 'pleats-please': 'issey-miyake', 'pleats-please-issey-miyake': 'issey-miyake', hai: 'issey-miyake', 'issey-miyake-men': 'issey-miyake', 'me-issey-miyake': 'issey-miyake', jun: 'jun-men', 'junya-watanabe-man': 'junya-watanabe', 'comme-des-garcons-homme-plus': 'comme-des-garcons', 'comme-des-garcons-homme': 'comme-des-garcons', 'comme-des-garcons-shirt': 'comme-des-garcons', 'tricot-comme-des-garcons': 'comme-des-garcons', 'noir-kei-ninomiya': 'noir-kei-ninomiya', ganryu: 'fumito-ganryu', 'mihara-yasuhiro': 'maison-mihara-yasuhiro', '45r': '45rpm' };

exports.handler = async (event) => {
  let p = '';
  try { p = new URL(event.rawUrl).pathname; } catch (e) { p = event.path || ''; }
  const seg = p.split('/').filter(Boolean);
  const m = p.match(/-(\d{6,12})\.shtml$/);
  let to = '/shop';
  if (m && PRODUCTS[m[1]] && PRODUCTS[m[1]].slug) to = '/product/' + PRODUCTS[m[1]].slug;
  else {
    const b = (seg[2] || '').toLowerCase();
    const a = ALIAS[b] || b;
    if (AUTHORS.has(a)) to = '/marques/' + a;
  }
  return { statusCode: 301, headers: { Location: to, 'Cache-Control': 'public, max-age=86400' }, body: '' };
};
