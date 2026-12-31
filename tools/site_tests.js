// Tests du site avant chaque mise en ligne (recréés le 2026-12-06 : les anciens vivaient
// hors du dépôt et ont été perdus). Complète tools/check_layout.js (mise en page).
//
//   python3 -m http.server 8765 &      (à la racine du dépôt)
//   node tools/site_tests.js           (ou : node tools/site_tests.js http://localhost:8767)
//
// Dernière ligne : « Tests : pas d'erreur » ou la liste des échecs (code de sortie 1).
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const BASE = process.argv.find(a => /^https?:/.test(a)) || 'http://localhost:8765';
const fails = [];
const ok = (cond, msg) => { if (!cond) fails.push(msg); };

// 1. Fonctions Netlify : toutes se chargent
function testFunctions() {
  process.env.STRIPE_SECRET_KEY = process.env.STRIPE_SECRET_KEY || 'sk_test_x';
  for (const f of fs.readdirSync(path.join(ROOT, 'netlify/functions')).filter(f => f.endsWith('.js'))) {
    try { require(path.join(ROOT, 'netlify/functions', f)); }
    catch (e) { fails.push('fonction ' + f + ' ne se charge pas : ' + e.message.split('\n')[0]); }
  }
}

// Mails « Prévenir le client » : FR et EN complets, jamais de nom de transporteur, bon message selon l'état du colis
function testNotices() {
  const { TEXTS } = require(path.join(ROOT, 'netlify/functions/client-notice.js'));
  for (const [k, t] of Object.entries(TEXTS)) for (const l of ['fr', 'en']) {
    ok(t[l] && t[l].subject && t[l].text, `mail client ${k} : texte ${l} manquant`);
    ok(!/colissimo|chronopost|mondial relay|la poste|bpost|\bups\b|\bdhl\b/i.test(JSON.stringify(t[l] || '')), `mail client ${k} (${l}) : nom de transporteur`);
  }
  const { noticeKind } = require(path.join(ROOT, 'netlify/lib/order-status.js'));
  for (const [status, kind] of [['FAILED_ATTEMPT', 'missed'], ['RETURNED', 'return'], ['REACHED_DELIVERY_PICKUP_POINT', 'pickup'], ['LOST', ''], ['EXCEPTION', ''], ['DELIVERED', '']])
    ok(noticeKind({ status }) === kind, `mail client : mauvais message proposé pour ${status}`);
}

// 2. Frais de port : mêmes zones et mêmes montants côté site (panier) et côté paiement (Stripe)
function serverShipping() {
  const src = fs.readFileSync(path.join(ROOT, 'netlify/functions/create-checkout-session.js'), 'utf8');
  const amt = k => Number((src.match(new RegExp(k + ':\\s*\\{\\s*amount:\\s*(\\d+)')) || [])[1]) / 100;
  const eu = (src.match(/EU_COUNTRIES = new Set\(\[([\s\S]*?)\]\)/) || [])[1] || '';
  return { FR: amt('FR'), EU: amt('EU'), WORLD: amt('WORLD'), eu: (eu.match(/'([A-Z]{2})'/g) || []).map(s => s.slice(1, 3)).sort() };
}

(async () => {
  testFunctions();
  testNotices();
  const srv = serverShipping();
  const serverProducts = JSON.parse(fs.readFileSync(path.join(ROOT, 'netlify/functions/products.json'), 'utf8'));

  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 393, height: 850 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('passeist_cookie_consent', 'rejected'); localStorage.setItem('passeist_lang', 'fr'); } catch (e) {} });
  await ctx.route('**/.netlify/functions/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"ids":[],"messages":[]}' }));
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(BASE + '/', { waitUntil: 'networkidle' });
  await p.waitForTimeout(500);

  // 2bis. Zones et montants identiques site / paiement
  const site = await p.evaluate(() => ({ FR: PASSEIST_SHIPPING.FR.amount, EU: PASSEIST_SHIPPING.EU.amount, WORLD: PASSEIST_SHIPPING.WORLD.amount, eu: [...PASSEIST_EU].sort() }));
  for (const k of ['FR', 'EU', 'WORLD']) ok(site[k] === srv[k], `port ${k} : ${site[k]} € sur le site, ${srv[k]} € au paiement`);
  ok(JSON.stringify(site.eu) === JSON.stringify(srv.eu), 'pays de la zone Europe différents entre le site et le paiement');

  // 3. Prix : chaque pièce en vente a le même prix sur le site et côté paiement
  const prices = await p.evaluate(() => PRODUCTS.filter(x => !isSold(x)).map(x => [String(x.id), String(x.price)]));
  let bad = 0;
  for (const [id, pr] of prices) { const s = serverProducts[id]; if (!s || String(s.price) !== pr) { bad++; if (bad <= 5) fails.push(`prix ${id} : ${pr} € sur le site, ${s ? s.price + ' €' : 'absent'} au paiement`); } }
  ok(prices.length > 50, 'moins de 50 pièces en vente : données produits suspectes (' + prices.length + ')');

  // 4. Panier : sous-total, port et total pour France, Belgique, États-Unis
  for (const [cc, zone] of [['FR', 'FR'], ['BE', 'EU'], ['US', 'WORLD']]) {
    const r = await p.evaluate(cc => {
      cart.length = 0; const x = PRODUCTS.find(q => !isSold(q)); addToCart(x.id);
      const s = document.getElementById('cart-country'); if (s) { populateCartCountry(); s.value = cc; }
      localStorage.setItem('passeist_country', cc); updateCartTotals();
      const n = id => parseInt(document.getElementById(id).textContent, 10);
      const out = { price: parseInt(x.price, 10), sub: n('cart-subtotal'), ship: n('cart-shipping'), tot: n('cart-total') };
      cart.length = 0; updateCartTotals(); return out;
    }, cc);
    ok(r.sub === r.price, `panier ${cc} : sous-total ${r.sub} € au lieu de ${r.price} €`);
    ok(r.ship === srv[zone], `panier ${cc} : port ${r.ship} € au lieu de ${srv[zone]} €`);
    ok(r.tot === r.price + srv[zone], `panier ${cc} : total ${r.tot} € au lieu de ${r.price + srv[zone]} €`);
  }

  // 5. Tri de la boutique par prix
  await p.evaluate(() => goPage('shop')); await p.waitForTimeout(600);
  for (const v of ['price-asc', 'price-desc']) {
    const seq = await p.evaluate(v => {
      const s = document.getElementById('sort-select'); s.value = v; s.dispatchEvent(new Event('change'));
      const by = Object.fromEntries(PRODUCTS.map(x => [String(x.id), parseInt(x.price, 10)]));
      return [...document.querySelectorAll('#grid .product-card')].slice(0, 40).map(a => by[a.dataset.id]).filter(n => !isNaN(n));
    }, v);
    const sorted = [...seq].sort((a, c) => v === 'price-asc' ? a - c : c - a);
    ok(seq.length > 5 && JSON.stringify(seq) === JSON.stringify(sorted), `tri ${v} incorrect : ${seq.slice(0, 8).join(', ')}`);
  }
  await p.evaluate(() => { const s = document.getElementById('sort-select'); s.value = 'newest'; s.dispatchEvent(new Event('change')); });

  // 6. Recherche par référence : « Réf. VC <numéro> » trouve la pièce
  const rid = await p.evaluate(() => String(PRODUCTS.find(x => !isSold(x)).id));
  await p.evaluate(id => { const i = document.getElementById('search-input'); i.value = 'Réf. VC ' + id; i.dispatchEvent(new Event('input', { bubbles: true })); }, rid);
  await p.waitForTimeout(500);
  const first = await p.evaluate(() => { const a = document.querySelector('#grid .product-card'); return a ? a.dataset.id : ''; });
  ok(first === rid, `recherche « Réf. VC ${rid} » : première pièce ${first || 'aucune'}`);
  // Recherche par auteur (Tom, 31/12/2026) : « passeist comme des » et « cdg » = Comme des Garçons seulement
  for (const q of ['passeist comme des', 'cdg']) {
    await p.evaluate(q => { const i = document.getElementById('search-input'); i.value = q; i.dispatchEvent(new Event('input', { bubbles: true })); }, q);
    await p.waitForTimeout(500);
    const br = await p.evaluate(() => [...document.querySelectorAll('#grid .product-card')].map(a => (PRODUCTS.find(x => String(x.id) === a.dataset.id) || {}).brand || ''));
    ok(br.length && br.every(b => /^COMME DES GAR/i.test(b)), `recherche « ${q} » : ${br.length} pièces, dont ${br.filter(b => !/^COMME DES GAR/i.test(b)).length} d'un autre auteur`);
  }
  await p.evaluate(() => { const i = document.getElementById('search-input'); i.value = ''; i.dispatchEvent(new Event('input', { bubbles: true })); });

  // 7. Fiche : la photo suivante s'affiche (sans erreur)
  const pid = await p.evaluate(() => String(PRODUCTS.find(x => !isSold(x) && (x.n || 0) >= 2).id));
  await p.evaluate(id => openDetail(id), pid); await p.waitForTimeout(1200);
  const before = await p.evaluate(() => { const m = document.querySelector('#detail .main-photo, .main-photo'); return m ? m.getAttribute('src') : ''; });
  await p.evaluate(() => { const n = document.querySelector('.main-arrow.next'); if (n) n.click(); });
  await p.waitForTimeout(2500);
  const after = await p.evaluate(() => { const m = document.querySelector('#detail .main-photo, .main-photo'); return m ? m.getAttribute('src') : ''; });
  ok(before && after && before !== after, `fiche ${pid} : la photo ne change pas (flèche suivante)`);

  // 8. Noms uniques pour Google (Tom, 16/12/2026) : chaque pièce, nouvelles comprises, a son
  // nom unique (sn) ; le texte de la photo de la fiche le reprend (Google Images s'en sert
  // pour ses légendes). Jamais un « Marque Type vintage » commun à plusieurs pièces.
  const sn = await p.evaluate(() => PRODUCTS.map(x => [String(x.id), x.sn || '']));
  const noSn = sn.filter(([, n]) => !n).map(([i]) => i);
  ok(!noSn.length, `${noSn.length} pièces sans nom unique (sn) : ${noSn.slice(0, 5).join(', ')}`);
  const seen = new Map(); const dupSn = [];
  for (const [i, n] of sn) { if (n && seen.has(n)) dupSn.push(n); seen.set(n, i); }
  ok(!dupSn.length, `noms uniques en double : ${dupSn.slice(0, 3).join(' | ')}`);
  const newest = await p.evaluate(() => PRODUCTS.slice(0, 3).map(x => String(x.id)));
  for (const id of newest.concat(pid)) {
    await p.evaluate(i => openDetail(i), id); await p.waitForTimeout(800);
    const r = await p.evaluate(i => ({ alt: (document.querySelector('.main-photo') || {}).alt || '', sn: (PRODUCTS.find(x => String(x.id) === i) || {}).sn || '' }), id);
    ok(r.sn && r.alt.startsWith(r.sn), `fiche ${id} : texte de la photo « ${r.alt} » au lieu du nom unique`);
  }
  // Pages construites (si présentes) : titre, og:title et texte de la photo tous différents
  const pdir = path.join(ROOT, 'product');
  if (fs.existsSync(pdir)) {
    const cnt = { title: new Map(), og: new Map(), alt: new Map() };
    for (const fn of fs.readdirSync(pdir).filter(x => x.endsWith('.html'))) {
      const h = fs.readFileSync(path.join(pdir, fn), 'utf8');
      const v = { title: (h.match(/<title>([^<]*)/) || [])[1], og: (h.match(/property="og:title" content="([^"]*)"/) || [])[1], alt: (h.match(/class="main-photo"[^>]*alt="([^"]*)"/) || [])[1] };
      for (const k in v) if (v[k]) cnt[k].set(v[k], (cnt[k].get(v[k]) || 0) + 1);
    }
    for (const k in cnt) { const d = [...cnt[k]].filter(([, c]) => c > 1); ok(!d.length, `pages construites : ${d.length} ${k} en double (ex. « ${d[0] && d[0][0]} »)`); }
  }

  // 9. Carrousels et vignettes (Tom, 26/12/2026) : les mauvais noms dans Google Images venaient
  // des vignettes md/sm des carrousels, indexées avant le 23/11 sous le titre de la page qui
  // les montrait. Garde-fous : vignettes en noindex, jamais bloquées par robots.txt (Google
  // doit pouvoir lire le noindex), et une fiche ne montre en grand (xl) que SA pièce.
  const hdr = fs.readFileSync(path.join(ROOT, '_headers'), 'utf8');
  for (const s of ['sm', 'md']) ok(new RegExp('/img/\\*-' + s + '\\.webp\\s*\\n\\s*X-Robots-Tag: noindex').test(hdr), `_headers : vignettes ${s} sans noindex`);
  const rob = fs.readFileSync(path.join(ROOT, 'robots.txt'), 'utf8');
  ok(!/^Disallow:\s*\/img/im.test(rob), 'robots.txt bloque /img : Google ne lirait plus le noindex des vignettes');
  if (fs.existsSync(pdir)) {
    const foreign = [];
    for (const fn of fs.readdirSync(pdir).filter(x => x.endsWith('.html'))) {
      const own = (fn.match(/-(\d{6,})\.html$/) || [])[1]; if (!own) continue;
      const h = fs.readFileSync(path.join(pdir, fn), 'utf8');
      for (const m of h.matchAll(/\/img\/(\d+)-\d+-xl\.webp/g)) if (m[1] !== own) { foreign.push(fn + ' : ' + m[0]); break; }
    }
    ok(!foreign.length, `${foreign.length} fiches montrent en grand la photo d'une autre pièce (ex. ${foreign[0]})`);
  }
  // Plan des vignettes (si construit) : chaque vignette rattachée à SA fiche, jamais de xl
  const tm = path.join(ROOT, 'sitemap-vignettes.xml');
  if (fs.existsSync(tm)) {
    const x = fs.readFileSync(tm, 'utf8'); const wrong = [];
    for (const u of x.split('<url>').slice(1)) {
      const pg = (u.match(/<loc>[^<]*-(\d{6,})<\/loc>/) || [])[1];
      for (const m of u.matchAll(/<image:loc>[^<]*\/img\/(\d+)-\d+-(\w+)\.webp<\/image:loc>/g)) if (m[1] !== pg || !/^(md|sm)$/.test(m[2])) wrong.push(m[0]);
    }
    ok(!wrong.length && /<image:loc>/.test(x), `sitemap-vignettes.xml : ${wrong.length} vignettes mal rattachées (ex. ${wrong[0]})`);
  }
  // Portraits des auteurs (Tom, 31/12/2026) : le portrait d'origine /img/portrait-* n'apparaît que
  // sur la page de SON auteur ; partout ailleurs (bandeau, page Auteurs) la copie /img/a/ (noindex).
  ok(/\/img\/a\/\*\s*\n\s*X-Robots-Tag: noindex/.test(hdr), '_headers : portraits /img/a/ sans noindex');
  {
    const stray = [];
    const files = ['index.html', 'marques.html'].concat(fs.existsSync(pdir) ? fs.readdirSync(pdir).map(f => 'product/' + f) : []);
    for (const f of files) { const fp = path.join(ROOT, f); if (fs.existsSync(fp) && /\/img\/portrait-/.test(fs.readFileSync(fp, 'utf8'))) stray.push(f); }
    const mdir = path.join(ROOT, 'marques');
    if (fs.existsSync(mdir)) for (const f of fs.readdirSync(mdir).filter(x => x.endsWith('.html'))) {
      const h = fs.readFileSync(path.join(mdir, f), 'utf8');
      const own = (h.match(/class="brand-portrait[^"]*"><img src="\/img\/(portrait-[^"]+)"/) || [])[1];
      if ([...h.matchAll(/\/img\/(portrait-[\w.-]+)/g)].some(m => m[1] !== own)) stray.push('marques/' + f);
    }
    ok(!stray.length, `portrait d'auteur indexable hors de sa page : ${stray.slice(0, 3).join(', ')}`);
  }
  // Fiche rendue (comme Googlebot) : aucune grande photo d'une autre pièce, carrousels compris
  await p.evaluate(i => openDetail(i), pid); await p.waitForTimeout(1500);
  const xlOther = await p.evaluate(i => [...document.querySelectorAll('img')].map(x => x.currentSrc || x.src || '').filter(s => /-xl\.webp/.test(s) && !s.includes('/' + i + '-')), pid);
  ok(!xlOther.length, `fiche ${pid} : grande photo d'une autre pièce affichée (${xlOther[0]})`);

  ok(!errs.length, 'erreurs JavaScript : ' + errs.slice(0, 3).join(' | '));
  await b.close();

  if (fails.length) { console.log('ÉCHECS :\n - ' + fails.join('\n - ')); process.exit(1); }
  console.log('Tests : pas d\'erreur (fonctions, port, prix de ' + prices.length + ' pièces, panier, tri, recherche, photos, noms uniques Google, vignettes hors Google)');
})().catch(e => { console.log('ÉCHEC du test : ' + e.message); process.exit(1); });
