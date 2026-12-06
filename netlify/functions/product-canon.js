// /product/<ancienne-adresse>-<référence> (ou avec « / » final) : redirection permanente vers
// l'adresse canonique de la fiche. Les adresses exactes sont servies directement (fichiers
// statiques) et n'arrivent jamais ici. Référence inconnue : page « introuvable » (404), et non
// l'accueil en 200 que Google prenait pour une page en double (analyse du projet, déc. 2026).
// Si la table des adresses ne se charge pas : le site comme avant (on ne casse rien).
let canonMap = null, canonAt = 0;
async function loadCanon(base) {
  if (canonMap && Date.now() - canonAt < 3600e3) return canonMap;
  try { const r = await fetch(base + '/data/product-slugs.json'); if (r.ok) { canonMap = await r.json(); canonAt = Date.now(); } } catch (e) {}
  return canonMap;
}
exports.handler = async (event) => {
  let url; try { url = new URL(event.rawUrl); } catch (e) { url = new URL('https://passeist.com' + (event.path || '/')); }
  const base = process.env.URL || url.origin;
  const slug = decodeURIComponent(url.pathname.replace(/^\/product\//, '')).replace(/\/+$/, '');
  const m = slug.match(/(\d{6,12})$/);
  let canon = '';
  if (m) {
    canon = ((await loadCanon(base)) || {})[m[1]] || '';
  }
  if (canon && canon !== slug.split('/').pop() || (canon && /\/$/.test(url.pathname))) {
    const qs = url.search && !/^\?lang=(fr)?$/.test(url.search) ? url.search : '';
    return { statusCode: 301, headers: { Location: '/product/' + canon + qs, 'Cache-Control': 'public, max-age=3600' }, body: '' };
  }
  // Table chargée et référence inconnue (ou absente) : page introuvable
  const map = await loadCanon(base);
  if (map && !canon) {
    try { const r = await fetch(base + '/404.html'); if (r.ok) return { statusCode: 404, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=300' }, body: await r.text() }; } catch (e) {}
  }
  // Table indisponible : la page du site, comme avant
  try { const r = await fetch(base + '/index.html'); return { statusCode: 200, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=300' }, body: await r.text() }; }
  catch (e) { return { statusCode: 302, headers: { Location: '/' }, body: '' }; }
};
