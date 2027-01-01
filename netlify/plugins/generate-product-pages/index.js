/**
 * Netlify build plugin — generate static product pages
 *
 * Takes index.html as-is (full inline CSS + JS) and produces one page per
 * product at product/[slug]/index.html with:
 *   - Product-specific SEO tags in <head> (title, description, og:*, JSON-LD)
 *   - The detail panel pre-populated and open so Google sees the product content
 *   - <body class="detail-open"> so the layout renders correctly on first paint
 *
 * The SPA's parseInitialRoute() detects /product/[slug] and re-initialises
 * openDetail() after 50ms, so all interactive features work as normal.
 */

const fs   = require('fs');
const path = require('path');
const vm   = require('vm');

// ── Replicate slugify() + productSlug() from the SPA ─────────────────────
// Must stay in sync with the live SPA functions (grep: "productSlug = function")

// Auteurs qui ont une page /marques/<slug> (nom cliquable sur les fiches)
const BRAND_PAGE_SLUGS = ['45rpm','blue-blue-japan','comme-des-garcons','final-home','fumito-ganryu','issey-miyake','jun','junko-koshino','junya-watanabe','kansai-yamamoto','kijima-takayuki','limi-feu','maison-mihara-yasuhiro','monitaly','jipijapa','noir-kei-ninomiya','plantation','tigre-brocante','tsumori-chisato','yohji-yamamoto','yoshiki-hishinuma','zucca'];

function slugify(s) {
  return String(s || '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

function productSlug(p) {
  return [slugify(p.brand), slugify(p.type), p.id].filter(Boolean).join('-');
}

// ── Replicate _vestiaireUrl() from the SPA ─────────────────────────────────

function vestiaireUrl(product, photoNum, w, suffix) {
  return 'https://images.vestiairecollective.com/images/resized/w=' + w +
         ',q=90,f=auto,/produit/' + product.slug + '-' + photoNum + suffix + '.jpg';
}

// Même version que IMG_V dans index.html (à augmenter ensemble quand des photos sont retouchées)
const IMG_V = '4';
function productImgUrl(product, i, w, imgReorder, imgSuffix, validatedLocal, publishDir) {
  if (!product.n || product.n === 0) return '';
  const reorder  = imgReorder[product.id];
  const photoNum = reorder ? reorder[i] : (i + 1);
  const suffix   = imgSuffix[product.id] || '_2';
  if (validatedLocal.has(product.id)) {
    const size     = w >= 1200 ? 'xl' : 'md';
    const localRel = 'img/' + product.id + '-' + i + '-' + size + '.webp';
    // xl = photos indexées par Google Images (fiche, og:image, JSON-LD, plan du
    // site, flux) : adresse FIXE, sans ?v=. Chaque changement de ?v= faisait
    // voir à Google 4 800 photos « nouvelles » et perdre leur classement
    // (IMG_V 2, 3, 4 le 10 nov. 2026). sm/md gardent ?v= (non indexées).
    if (fs.existsSync(path.join(publishDir, localRel))) return '/' + localRel + (size === 'xl' ? '' : '?v=' + IMG_V);
  }
  return vestiaireUrl(product, photoNum, w, suffix);
}

// ── getGender() ────────────────────────────────────────────────────────────

function getGender(p) {
  const g = (p.gender || '').toLowerCase();
  if (g === 'h') return 'Homme';
  if (g === 'f') return 'Femme';
  return p.gender || 'Accessoire';
}

// ── HTML attribute escaping ────────────────────────────────────────────────

function esc(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

// ── Build gallery HTML (mirrors openDetail in the SPA) ────────────────────

function buildGalleryHtml(p, sold, imgReorder, imgSuffix, validatedLocal, publishDir) {
  const numPhotos = sold ? 1 : (p.n || 1);
  const photos = [];
  for (let i = 0; i < numPhotos; i++) {
    photos.push(productImgUrl(p, i, 1600, imgReorder, imgSuffix, validatedLocal, publishDir));
  }

  // Texte des photos (Google Images) = nom UNIQUE de la pièce (même que <title> et JSON-LD).
  // Avant : « 45RPM Short vintage, passéist », commun à toutes les pièces du même type :
  // Google Images légendait une veste « 45RPM Short vintage » (capture de Tom, 16/12/2026).
  const altBase = esc(uniqueName(p) + ' · passéist');
  // fetchpriority : la grande photo passe avant tout le reste (fichier du site, vignettes)
  const mainHtml = `<img class="main-photo" src="${photos[0]}" data-idx="0" loading="eager" fetchpriority="high" decoding="async" alt="${altBase} — photo 1" onerror="this.style.display='none'">`;

  // Même galerie que celle que le site reconstruit au chargement (openDetail
  // dans index.html) : toutes les vignettes, photo 1 comprise, et aucune
  // pour une pièce vendue. Avant, la page « sautait » quand le site
  // finissait de charger (rangée de vignettes différente).
  // Vignettes : versions 400 / 800 px (le navigateur choisit selon l'écran),
  // au lieu de la 1600 px de la grande photo : 3 Mo -> 0,3 Mo sur une fiche
  // de 15 photos (Tom, nov. 2026). La grande photo, le zoom et la visionneuse
  // restent en 1600 px.
  const thumbsHtml = photos.length < 2 ? '' : photos.map((src, i) => {
    const sm = productImgUrl(p, i, 400, imgReorder, imgSuffix, validatedLocal, publishDir);
    const md = productImgUrl(p, i, 800, imgReorder, imgSuffix, validatedLocal, publishDir);
    const local = /-xl\.webp(\?v=\w+)?$/.test(src);
    const small = local ? src.replace(/-xl\.webp(\?v=\w+)?$/, '-sm.webp?v=' + IMG_V) : sm;
    const medium = local ? src.replace(/-xl\.webp(\?v=\w+)?$/, '-md.webp?v=' + IMG_V) : md;
    return `<div class="thumb${i === 0 ? ' is-active' : ''}" data-idx="${i}"><img src="${small}" srcset="${small} 400w, ${medium} 800w" sizes="(max-width: 920px) 110px, 360px" loading="lazy" decoding="async" alt="${altBase} — photo ${i + 1}" onerror="this.parentElement.remove()"></div>`;
  }).join('');
  const badges = sold ? '<span class="sold-stamp">VENDU</span><span class="sold-badge">VENDU</span>' : '';

  return `<div class="main-photo-wrap">${mainHtml}${badges}</div><div class="thumbs-row">${thumbsHtml}</div>`;
}

// ── Build pre-populated <div class="detail"> ──────────────────────────────

function buildDetailHtml(p, sold, imgReorder, imgSuffix, validatedLocal, publishDir) {
  const galleryHtml    = buildGalleryHtml(p, sold, imgReorder, imgSuffix, validatedLocal, publishDir);
  const hideIfSold     = sold ? ' style="display:none"' : '';
  const sizeText       = p.size && p.size !== '' ? esc(p.size) : 'Taille unique';
  const priceText      = sold ? '' : (p.price + ' €');
  const classes        = 'detail open' + (sold ? ' detail-sold' : '');
  const simHtml        = buildSimilarHtml(p, imgReorder, imgSuffix, validatedLocal, publishDir);

  return `<div class="${classes}" id="detail" data-pid="${esc(p.id)}">
  <div class="detail-header">
    <button class="detail-back" id="detail-back-btn" onclick="closeDetail()">← Retour à la boutique</button>
  </div>
  <div class="detail-main">
    <div class="detail-gallery" id="detail-gallery">${galleryHtml}</div>
    <div class="detail-info">
      <h1 class="detail-title"><span class="detail-brand" id="d-brand">${BRAND_PAGE_SLUGS.includes(slugify(p.brand)) ? '<a class="d-brand-link" href="/marques/' + slugify(p.brand) + '">' + esc(p.brand) + '</a>' : esc(p.brand)}</span> <span class="detail-name" id="d-name">${esc(p.type)}${[p.line, p.edition].filter(Boolean).length ? '<span class="d-season"> · ' + esc([p.line, p.edition].filter(Boolean).join(' · ')) + '</span>' : ''}</span></h1>
      <div class="detail-price-row" id="d-price-row">
        <div class="detail-price-wrap" id="d-price-wrap"${sold ? ' style="display:none"' : ''}>
          <svg class="nav-ink nav-ink--price-detail" viewBox="0 0 200 80" preserveAspectRatio="none" aria-hidden="true"><rect x="6" y="6" width="188" height="68" filter="url(#ink-rough-h)"/></svg>
          <span class="detail-price" id="d-price">${priceText}</span>
        </div>
        <div class="detail-price-actions">
          <button class="detail-price-icon" id="d-price-add" type="button" onclick="if(currentProduct) addToCart(currentProduct.id)" aria-label="Ajouter au panier" title="Ajouter au panier">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 8h14l-1.5 12H6.5z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/></svg>
          </button>
          <button class="detail-price-icon fav-btn" id="d-price-fav" data-id="${esc(p.id)}" type="button" onclick="toggleFavoriteWithFly(document.getElementById('d-price-fav').dataset.id, event)" aria-label="Ajouter aux favoris" title="Ajouter aux favoris">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21s-7-4.5-9.5-9A5.5 5.5 0 0 1 12 5.5 5.5 5.5 0 0 1 21.5 12C19 16.5 12 21 12 21z"/></svg>
          </button>
        </div>
      </div>
      <div class="detail-attrs">
        <div><div class="attr-label">Taille</div><div class="attr-value" id="d-size">${sizeText}</div></div>
        <div><div class="attr-label">Genre</div><div class="attr-value" id="d-gender">${esc(getGender(p))}</div></div>
        <div><div class="attr-label">État</div><div class="attr-value">Très bon état</div></div>
      </div>
      <p class="detail-intro" id="d-intro" style="display:none"></p>
      <div class="detail-desc" id="d-desc" data-pid="${esc(p.id)}">${esc(p.desc || '')}</div>
      <div class="detail-actions" id="d-actions"${hideIfSold}>
        <button class="btn btn-primary" id="d-cart">Ajouter au panier</button>
        <button class="btn btn-secondary" id="d-contact">Demander un renseignement</button>
      </div>
      <div class="detail-availability" id="d-availability"${hideIfSold}>
        Chaque pièce étant unique et référencée sur plusieurs plateformes, votre commande sera validée après une courte vérification de disponibilité.
      </div>
      <button class="detail-alert" id="d-alert" type="button" hidden><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/></svg><span id="d-alert-txt"></span></button>
      <div class="detail-refs"><div class="detail-ref" id="d-ref" title="Cliquer pour copier la référence" onclick="copyProductRef(this)" data-id="${esc(p.id)}">Réf. VC ${esc(p.id)}</div>${p.vinted ? `<div class="detail-ref" id="d-vref" title="Cliquer pour copier la référence" onclick="copyProductRef(this)" data-id="${esc(p.vinted)}">Réf. V ${esc(p.vinted)}</div>` : '<div class="detail-ref" id="d-vref" title="Cliquer pour copier la référence" onclick="copyProductRef(this)" hidden></div>'}${p.styleRef ? `<div class="detail-ref" id="d-sref" title="Cliquer pour copier la référence" onclick="copyProductRef(this)" data-id="${esc(p.styleRef)}">Réf. modèle ${esc(p.styleRef)}</div>` : '<div class="detail-ref" id="d-sref" title="Cliquer pour copier la référence" onclick="copyProductRef(this)" hidden></div>'}</div>
    </div>
  </div>
  <section class="similar-section" id="d-similar"${simHtml ? '' : ' hidden'}>
    <div class="similar-title">dans le même esprit</div>
    <div class="similar-marquee" id="d-similar-marquee">
      <div class="similar-track" id="d-similar-track">${simHtml}</div>
    </div>
  </section>
</div>`;
}

// ── Articles similaires, écrits dans la page ──────────────────────────────
// Avant, le bloc était vide dans le HTML et rempli en JavaScript avec des
// <div> cliquables : Google ne voyait aucun lien d'une fiche à l'autre, et ne
// trouvait les 750 fiches que par le sitemap (919 pages « explorées, non
// indexées » en novembre 2026). Ici : 8 vrais liens <a href> vers des pièces
// disponibles, même score que la fiche (marque +5, catégorie +3, couleur +2,
// genre +1, cf index.html « Articles similaires »). Le JavaScript de la fiche
// remplace ensuite le bloc par son carrousel habituel.
let SIM_CTX = { products: [], soldIds: new Set() };

function categoryOf(type) {
  const t = String(type || '').toLowerCase();
  const R = [
    ['Écharpes', /étole|etole|foulard|écharpe|echarpe|chèche|cheche|tour de cou/],
    ['Accessoires', /porte-clé|breloque|ceinture|cravate|gants?\b|moufle|bracelet|boucles|bague|collier|broche|pendentif|bijou|chaussette/],
    ['Sacs', /porte-carte|\bsacs?\b|banane|satchel|cabas|pochette|portefeuille|cartable|sacoche|maroquinerie/],
    ['Chapeaux', /cagoule|\bbob\b|chapeau|bonnet|panama|casquette|\bcap\b|béret|beret/],
    ['Chaussures', /botte|boots|basket|trainer|ballerine|escarpin|mocassin|derbies|derby|sandale|chaussure|sneaker|espadrille|\btongs?\b|\bmules?\b|lace.?ups?/],
    ['Costumes', /costume|tailleur/],
    ['Combinaisons', /combinaison|jumpsuit|salopette/],
    ['Robes', /robe|tunique|tunic/],
    ['Jupes', /jupe/],
    ['Pantalons', /pantalon|\bjeans?\b|short|bermuda|legging|sarouel|harem/],
    ['Manteaux', /manteau|parka|caban|duffle|trench|puffer|doudoune/],
    ['Vestes', /veste|blouson|blazer/],
    ['Chemises', /chemis|blouse/],
    ['Pulls & gilets', /pull|gilet|cardigan|jumper|maille/],
    ['Sweats', /sweat/],
    ['T-shirts & tops', /t-shirt|\btee\b|débardeur|debardeur|polo|\bhaut\b|\btop\b|camisole/],
  ];
  for (const [c, re] of R) if (re.test(t)) return c;
  return 'Autres';
}

function buildSimilarHtml(p, imgReorder, imgSuffix, validatedLocal, publishDir) {
  const cat = categoryOf(p.type);
  const top = SIM_CTX.products
    .filter(x => x.id && x.id !== p.id && String(x.id).length < 10 && x.n)
    .filter(x => !SIM_CTX.soldIds.has(x.id) && x.sold !== true)
    .map(x => {
      let sc = 0;
      if (x.brand === p.brand) sc += 5;
      if (categoryOf(x.type) === cat) sc += 3;
      if (p.color && x.color === p.color) sc += 2;
      if (p.gender && x.gender === p.gender) sc += 1;
      return { x, sc };
    })
    .filter(o => o.sc > 0)
    .sort((a, b) => b.sc - a.sc)
    .slice(0, 8)
    .map(o => o.x);
  return top.map(x => {
    const img = brandCardImg(x, imgReorder, imgSuffix, validatedLocal, publishDir);
    const g = x.gender === 'h' ? 'Homme' : x.gender === 'f' ? 'Femme' : '';
    return `<a class="similar-card" href="/product/${esc(productSlug(x))}" data-id="${esc(x.id)}" draggable="false">
            <div class="product-img"><img class="product-img-primary loaded" src="${esc(img.src)}" srcset="${esc(img.srcset)}" sizes="(max-width: 900px) 45vw, 300px" alt="${esc(x.brand + ' ' + x.type)}" loading="lazy" decoding="async" draggable="false"></div>
            <div class="product-body">
              <div class="product-brand"><span class="brand-name">${esc(x.brand)}</span><div class="product-price-wrap"><span class="product-price">${esc(x.price)} €</span></div></div>
              <div class="product-name-row"><div class="product-name">${esc(x.type)}</div></div>
              <div class="product-meta"><div class="product-size">${esc(sizeFR(x.size))}${g ? ' · ' + g : ''}</div></div>
            </div>
          </a>`;
  }).join('');
}

// ── Season + year in French and English ───────────────────────────────────
// Returns { fr: "Automne-Hiver 2003", en: "Fall-Winter 2003" } or null

function seasonYear(desc) {
  if (!desc) return null;
  const text = desc.normalize('NFC').replace(/\s+/g, ' ');

  const seasons = [
    { re: /\b(?:automne[\s\-]*hiver|fall[\s\-]*winter)\b/i,           fr: 'Automne-Hiver', en: 'Fall-Winter' },
    { re: /(?:printemps[\s\-]*[eé]t[eé]|spring[\s\-]*summer)(?![a-zà-ÿ])/i,  fr: 'Printemps-Été', en: 'Spring-Summer' },
    { re: /\bautomne\b/i,    fr: 'Automne',  en: 'Fall'   },
    { re: /\bhiver\b/i,      fr: 'Hiver',    en: 'Winter' },
    { re: /\bprintemps\b/i,  fr: 'Printemps',en: 'Spring' },
    { re: /(?<![a-zà-ÿ])[eé]t[eé](?![a-zà-ÿ])/i, fr: 'Été', en: 'Summer' },
  ];

  // Première année qui date la pièce : on ignore l'historique de la marque
  // (« créée en 1981 », « appelée en 1983 », « depuis 1972 »…). « Années 2000 »
  // ou « années 90 » donnent une décennie.
  const HIST = /(cr[ée]{2}e?|fond[ée]e?|appel[ée]e?|lanc[ée]e?|\bn[ée]e?\b|depuis|devenu|rebaptis|marque|sponsor|tour d)/i;
  let yearMatch = null;
  for (const m of text.matchAll(/\b(19[6-9]\d|20[0-2]\d)\b/g)) {
    const before = text.slice(Math.max(0, m.index - 45), m.index);
    if (/ann[ée]es\s+$/i.test(before)) {
      const dec = m[1].startsWith('19') ? m[1].slice(2) : m[1];
      return { fr: 'Années ' + dec, en: (m[1].startsWith('19') ? m[1].slice(2) : m[1]) + 's' };
    }
    if (HIST.test(before)) continue;
    yearMatch = m; break;
  }
  if (!yearMatch) {
    const d = text.match(/ann[ée]es\s+(\d0)\b/i);
    return d ? { fr: 'Années ' + d[1], en: d[1] + 's' } : null;
  }
  const year = yearMatch[1];

  const pos = yearMatch.index;
  const win = text.slice(Math.max(0, pos - 40), pos + 44);
  for (const s of seasons) {
    if (s.re.test(win)) return { fr: s.fr + ' ' + year, en: s.en + ' ' + year };
  }
  return { fr: year, en: year };
}


// ── Ligne de la maison (Homme Plus, Y's, Pleats Please…) lue dans la
//    description, et « édition » courte ligne + saison pour les cartes, la
//    fiche et les titres Google (comme les boutiques d'archive, Tom) ───────
const LINES = {
  'COMME DES GARÇONS': [
    [/homme plus/, 'Homme Plus'], [/homme deux/, 'Homme Deux'], [/robe de chambre/, 'Robe de Chambre'],
    [/\btricot\b/, 'Tricot'], [/comme comme/, 'Comme Comme'], [/(?:cdg|comme des gar[çc]ons|collection) shirt\b/, 'Shirt'],
    [/(?:comme des gar[çc]ons|collection) noir\b/, 'Noir'], [/black comme/, 'Black'],
    [/(?:comme des gar[çc]ons|collection) homme\b(?! plus| deux)/, 'Homme'],
  ],
  'YOHJI YAMAMOTO': [
    [/y['’]s for men/, "Y's for men"], [/ground y\b/, 'Ground Y'], [/pour homme/, 'Pour Homme'],
    [/\by['’]s\b/, "Y's"], [/\bregulation\b/, 'Regulation'], [/\by-3\b/, 'Y-3'],
  ],
  'ISSEY MIYAKE': [
    [/pleats please/, 'Pleats Please'], [/homme pliss[ée]/, 'Homme Plissé'], [/\bhaat\b/, 'HaaT'],
    [/a-?poc/, 'A-POC'], [/bao ?bao/, 'Bao Bao'], [/\bf[êe]te\b/, 'Fête'],
    [/(?:issey miyake|collection) men\b/, 'Men'], [/(?:\bme issey miyake|collection me\b)/, 'me'],
  ],
  'JUNYA WATANABE': [[/junya watanabe man|collection man\b/, 'Man'], [/\beye\b/, 'eYe']],
};
function lineOf(p) {
  const rules = LINES[String(p.brand || '').toUpperCase()];
  if (!rules) return '';
  const d = String(p.desc || '').toLowerCase();
  for (const [re, label] of rules) if (re.test(d)) return label;
  return '';
}
function shortSeason(sy, en) {
  if (!sy) return '';
  // En toutes lettres (Tom, nov. 2026 : plus de « AH » / « PE »)
  const t = en ? sy.en : sy.fr;
  return t.replace(/^Automne-Hiver /, 'Automne-hiver ').replace(/^Printemps-Été /, 'Printemps-été ');
}
function editionOf(p, en) {
  return [lineOf(p), shortSeason(seasonYear(p.desc || ''), en)].filter(Boolean).join(' · ');
}
// Sous les photos des cartes : la date seule (Tom, nov. 2026). La ligne
// (Pleats Please, Homme Plus, Y's…) n'apparaît que sur la fiche, sauf les
// noms qui se lisent comme un genre (« Men », « Pour Homme »…), source de
// confusion et pas traduits.
const GENDER_LINES = new Set(['Men', 'Man', 'Homme', 'Pour Homme']);
function visibleLineOf(p) { const l = lineOf(p); return GENDER_LINES.has(l) ? '' : l; }

// ── French → English translation tables ───────────────────────────────────

const TYPE_FR_TO_EN = {
  'pantalon': 'Trousers',   'veste': 'Jacket',        'manteau': 'Coat',
  'robe': 'Dress',          'chemise': 'Shirt',        'chemisier': 'Blouse',
  'pull': 'Sweater',        'pullover': 'Sweater',     'cardigan': 'Cardigan',
  'jupe': 'Skirt',          'écharpe': 'Scarf',        'echarpe': 'Scarf',
  'foulard': 'Scarf',       'cravate': 'Tie',          'costume': 'Suit',
  'blazer': 'Blazer',       'short': 'Shorts',         'salopette': 'Overalls',
  'combinaison': 'Jumpsuit','gilet': 'Vest',           'top': 'Top',
  't-shirt': 'T-Shirt',     'tshirt': 'T-Shirt',       'polo': 'Polo',
  'jean': 'Jeans',          'trench': 'Trench coat',   'doudoune': 'Down jacket',
  'parka': 'Parka',         'kimono': 'Kimono',        'tunique': 'Tunic',
  'legging': 'Leggings',    'leggings': 'Leggings',    'collant': 'Tights',
  'chapeau': 'Hat',         'bonnet': 'Beanie',        'casquette': 'Cap',
  'gants': 'Gloves',        'ceinture': 'Belt',        'sac': 'Bag',
  'pochette': 'Clutch',     'blouson': 'Bomber jacket','sweat': 'Sweatshirt',
  'sweatshirt': 'Sweatshirt','débardeur': 'Tank top',  'debardeur': 'Tank top',
  'ensemble': 'Set',        'tailleur': 'Suit',        'imperméable': 'Raincoat',
  'impermeable': 'Raincoat','veston': 'Jacket',        'cape': 'Cape',
  'poncho': 'Poncho',       'châle': 'Shawl',          'chale': 'Shawl',
  'bandeau': 'Headband',    'chapeau cloche': 'Cloche hat',
};

const MATERIAL_FR_TO_EN = {
  'laine': 'Wool',       'coton': 'Cotton',     'lin': 'Linen',
  'soie': 'Silk',        'polyester': 'Polyester','nylon': 'Nylon',
  'cachemire': 'Cashmere','velours': 'Velvet',   'denim': 'Denim',
  'cuir': 'Leather',     'satin': 'Satin',       'viscose': 'Viscose',
  'acrylique': 'Acrylic','mohair': 'Mohair',     'alpaga': 'Alpaca',
  'alpaca': 'Alpaca',    'angora': 'Angora',     'lycra': 'Lycra',
  'organza': 'Organza',  'tweed': 'Tweed',       'jacquard': 'Jacquard',
  'jersey': 'Jersey',    'dentelle': 'Lace',     'fourrure': 'Fur',
  'mesh': 'Mesh',        'tulle': 'Tulle',       'flanelle': 'Flannel',
  'gabardine': 'Gabardine','taffetas': 'Taffeta', 'mousseline': 'Chiffon',
  'élasthanne': 'Elastane','elasthanne': 'Elastane','synthétique': 'Synthetic',
};

function translateType(fr) {
  return TYPE_FR_TO_EN[fr.toLowerCase()] || fr;
}

function translateMaterial(fr) {
  return MATERIAL_FR_TO_EN[fr.toLowerCase()] || fr;
}

// Scan description for a known material (fallback when p.type has no "en X")
function extractMaterialFromDesc(desc) {
  if (!desc) return null;
  const mats = Object.keys(MATERIAL_FR_TO_EN).sort((a, b) => b.length - a.length);
  for (const mat of mats) {
    if (new RegExp('\\b' + mat + '\\b', 'i').test(desc)) {
      return mat.charAt(0).toUpperCase() + mat.slice(1);
    }
  }
  return null;
}

// ── sitemap.xml (static routes + one <url> per in-stock product) ──────────
// FIX 2026-09-27 : sitemap.xml était un fichier statique commité une seule
// fois (avril 2026, cf DEPLOY.md), jamais régénéré. productSlug() a changé
// depuis (p.type reclassé par les imports), donc les 755 URLs du sitemap ne
// correspondaient plus à AUCUNE page réellement générée (0/755 match exact,
// vérifié). Résultat : Google recevait 755 URLs qui retombaient toutes sur
// le fallback SPA (_redirects "/product/* -> /index.html 200"), donc sur du
// contenu dupliqué de la homepage, pendant que les vraies fiches produit
// (avec leur propre <title>/canonical/JSON-LD, cf applyProductSEO ci-dessus)
// n'étaient listées nulle part. En générant le sitemap ici, à chaque build,
// à partir des mêmes `products` et du même productSlug() que les pages
// elles-mêmes, il ne peut plus jamais diverger de ce qui est réellement en ligne.

const STATIC_ROUTES = [
  { loc: 'https://passeist.com/',        changefreq: 'daily',   priority: '1.0' },
  { loc: 'https://passeist.com/shop',    changefreq: 'daily',   priority: '0.95' },
  { loc: 'https://passeist.com/archive', changefreq: 'weekly',  priority: '0.7' },
  { loc: 'https://passeist.com/about',   changefreq: 'monthly', priority: '0.5' },
  { loc: 'https://passeist.com/marques', changefreq: 'weekly',  priority: '0.85' },
  // Une entrée par page marque statique servie via _redirects ("/marques/* -> /marques/:splat.html").
  // Si une marque est ajoutée/retirée dans marques/*.html, mettre à jour cette liste.
  ...[
    'issey-miyake', 'yohji-yamamoto', 'comme-des-garcons', '45rpm', 'junko-koshino',
    'kansai-yamamoto', 'blue-blue-japan', 'zucca', 'kijima-takayuki', 'tsumori-chisato',
    'yoshiki-hishinuma', 'limi-feu', 'junya-watanabe', 'maison-mihara-yasuhiro',
    'fumito-ganryu', 'noir-kei-ninomiya', 'tigre-brocante', 'jun', 'final-home', 'plantation', 'monitaly', 'jipijapa',
  ].map(slug => ({ loc: 'https://passeist.com/marques/' + slug, changefreq: 'weekly', priority: '0.7' })),
];

// À changer seulement quand le nom Google de toutes les fiches change.
// 2026-12-16 : texte des photos et og:title passés au nom unique sur toutes les fiches.
const SEO_NAMES_DATE = '2026-12-16';

function buildSitemap(products, soldIds, imgReorder, imgSuffix, validatedLocal, publishDir) {
  // Pas de <lastmod> : la date du build n'est pas une vraie date de
  // modification (Google finit par ignorer des dates toujours "aujourd'hui").
  const staticUrls = STATIC_ROUTES.map(r => `  <url>
    <loc>${r.loc}</loc>
    <changefreq>${r.changefreq}</changefreq>
    <priority>${r.priority}</priority>
  </url>`);

  // Uniquement les pièces disponibles : les fiches vendues ont leur propre
  // sitemap (sitemap-sold.xml, avec leurs photos).
  const productUrls = products
    .filter(p => p.id && !soldIds.has(p.id) && p.sold !== true)
    .map(p => {
      // Plan de site images : jusqu'à 6 photos par pièce, pour que Google
      // Images découvre vite les nouvelles pièces.
      const imgs = [];
      for (let i = 0; i < Math.min(p.n || 0, 6); i++) {
        const u = productImgUrl(p, i, 1600, imgReorder, imgSuffix, validatedLocal, publishDir);
        if (u) imgs.push(u.startsWith('/') ? 'https://passeist.com' + u : u);
      }
      const imgXml = imgs.map(u => `\n    <image:image><image:loc>${xmlesc(u)}</image:loc></image:image>`).join('');
      // Vraie date de modification : mise en ligne de la pièce, ou dernier
      // changement du nom Google de toutes les fiches (SEO_NAMES_DATE).
      // Google repasse ainsi sur les fiches modifiées sans rien demander.
      const added = /^\d{4}-\d{2}-\d{2}$/.test(String(p.added || '')) ? String(p.added) : '';
      const lastmod = added > SEO_NAMES_DATE ? added : SEO_NAMES_DATE;
      return `  <url>
    <loc>https://passeist.com/product/${productSlug(p)}</loc>
    <lastmod>${lastmod}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>0.7</priority>${imgXml}
  </url>`;
    });

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
${staticUrls.join('\n')}
${productUrls.join('\n')}
</urlset>
`;
}

// ── sitemap-sold.xml : les fiches vendues, sans photo ─────────────────────
// Hors du sitemap principal, Google n'y repassait presque jamais : il gardait dans
// Google Images leurs anciens noms (« 45RPM — Sweat » pour 14 pièces) et mélangeait
// photos et pages (Tom, déc. 2026). Ce sitemap le fait repasser.
function buildSoldSitemap(products, soldIds, imgReorder, imgSuffix, validatedLocal, publishDir) {
  // Photos listées aussi : Google revient sur chaque page vendue et relie ses photos à
  // elle, et non plus à une autre fiche (déc. 2026)
  // 2026-12-16 : texte des photos au nom unique (vraie date de changement des pages)
  const SOLD_DATE = '2026-12-16';
  const urls = products
    .filter(p => p.id && p.type && (soldIds.has(p.id) || p.sold === true))
    .map(p => {
      const imgs = [];
      for (let i = 0; i < Math.min(p.n || 0, 6); i++) {
        const u = productImgUrl(p, i, 1600, imgReorder, imgSuffix, validatedLocal, publishDir);
        if (u && u.startsWith('/')) imgs.push('https://passeist.com' + u);
      }
      const imgXml = imgs.map(u => `\n    <image:image><image:loc>${xmlesc(u)}</image:loc></image:image>`).join('');
      return `  <url>
    <loc>https://passeist.com/product/${productSlug(p)}</loc>
    <lastmod>${SOLD_DATE}</lastmod>${imgXml}
  </url>`;
    });
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
${urls.join('\n')}
</urlset>
`;
}

// ── sitemap-vignettes.xml : faire relire à Google les vignettes des carrousels ──
// Les mauvais noms de Google Images venaient des vignettes md/sm (grilles, carrousels,
// pièces similaires), indexées avant le 23/11 sous le titre de la page qui les montrait.
// Elles sont en « noindex » depuis (_headers), mais Google ne relit presque jamais une
// image déjà connue. Ce plan les lui fait relire : il voit le noindex et les oublie.
// Chacune est rattachée à SA fiche (jamais à une autre). Aucune fiche ni vraie photo (xl)
// n'est touchée. À retirer quand Google Images ne montre plus de vignettes (Tom, 26/12/2026).
function buildThumbSitemap(products, publishDir) {
  const THUMBS_DATE = '2026-12-26';
  const urls = [];
  for (const p of products) {
    if (!p.id || !p.type) continue;
    const imgs = [];
    for (let i = 0; i < Math.min(p.n || 0, 2); i++) for (const s of ['md', 'sm']) {
      const f = `img/${p.id}-${i}-${s}.webp`;
      if (fs.existsSync(path.join(publishDir, f))) imgs.push('https://passeist.com/' + f);
    }
    if (!imgs.length) continue;
    urls.push(`  <url>
    <loc>https://passeist.com/product/${productSlug(p)}</loc>
    <lastmod>${THUMBS_DATE}</lastmod>${imgs.map(u => `\n    <image:image><image:loc>${xmlesc(u)}</image:loc></image:image>`).join('')}
  </url>`);
  }
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
${urls.join('\n')}
</urlset>
`;
}

// ── Google Merchant Center feed (RSS 2.0 + g: namespace) ──────────────────

// Zones et délais d'expédition : source de vérité = CGV (§6) et
// netlify/functions/create-checkout-session.js (SHIPPING_RATES / EU_COUNTRIES /
// allowed_countries). À garder synchronisé avec ces deux endroits.
const SHIP_HANDLING = { min: 2, max: 5 };               // préparation, jours ouvrés
const SHIP_ZONES = [
  { price: '15.00 EUR', min: 2, max: 3,  countries: ['FR'] },
  { price: '25.00 EUR', min: 5, max: 7,  countries: [
    'AT','BE','BG','HR','CY','CZ','DK','EE','FI','DE','GR','HU','IE','IT','LV','LT',
    'LU','MT','NL','PL','PT','RO','SK','SI','ES','SE','GB','CH','NO'] },
  { price: '55.00 EUR', min: 7, max: 10, countries: ['US','CA','JP','AU','NZ','SG','HK'] },
];
// Retours acceptés (CGV §7) : France métropolitaine + Union européenne, 14 jours,
// frais de renvoi à la charge de l'acheteur.
const RETURN_COUNTRIES = ['FR','AT','BE','BG','HR','CY','CZ','DK','EE','FI','DE','GR',
  'HU','IE','IT','LV','LT','LU','MT','NL','PL','PT','RO','SK','SI','ES','SE'];

// Catégorie produit à partir du type (FR), même logique que getCategory() du SPA.
function productKind(type) {
  const t = String(type || '').toLowerCase();
  // Ordre important : "Echarpe & pochette" est une écharpe, pas un sac.
  if (/étole|etole|foulard|écharpe|echarpe|chèche|cheche|tour de cou/.test(t)) return 'scarf';
  if (/\bsacs?\b|banane|satchel|cabas|pochette|portefeuille|cartable|sacoche|maroquinerie/.test(t)) return 'bag';
  if (/chapeau|bonnet|panama|casquette|\bcap\b|béret|beret/.test(t)) return 'hat';
  if (/ceinture/.test(t)) return 'belt';
  if (/cravate/.test(t)) return 'tie';
  if (/gants?\b|moufles?/.test(t)) return 'gloves';
  if (/bracelet|boucles? d'oreilles|bague|collier|breloque|broche|pendentif|bijou/.test(t)) return 'jewelry';
  if (/botte|boots|basket|ballerine|escarpin|mocassin|derbies|derby|sandale|chaussure|bottine|sneaker|espadrille|tongs?\b/.test(t)) return 'shoes';
  return 'clothing';
}
const GOOGLE_CATEGORY = {
  clothing: 'Apparel & Accessories > Clothing',
  shoes:    'Apparel & Accessories > Shoes',
  bag:      'Apparel & Accessories > Handbags, Wallets & Cases',
  hat:      'Apparel & Accessories > Clothing Accessories > Hats',
  scarf:    'Apparel & Accessories > Clothing Accessories > Scarves & Shawls',
  belt:     'Apparel & Accessories > Clothing Accessories > Belts',
  tie:      'Apparel & Accessories > Clothing Accessories > Neckties',
  gloves:   'Apparel & Accessories > Clothing Accessories > Gloves & Mittens',
  jewelry:  'Apparel & Accessories > Jewelry',
};
// Catégorie Google détaillée (Pinterest et Google Shopping la veulent sur 3
// niveaux ou plus : « Clothing » seul limitait la visibilité, alerte
// Pinterest nov. 2026). Taxonomie Google officielle, en anglais.
function googleCategory(type, kind) {
  const t = String(type || '').toLowerCase();
  const C = 'Apparel & Accessories > Clothing';
  if (kind === 'bag') {
    if (/portefeuille|maroquinerie/.test(t)) return 'Apparel & Accessories > Handbags, Wallets & Cases > Wallets & Money Clips';
    return 'Apparel & Accessories > Handbags, Wallets & Cases > Handbags';
  }
  if (kind !== 'clothing') return GOOGLE_CATEGORY[kind];
  if (/costume|tailleur/.test(t)) return C + ' > Suits';
  if (/combinaison|salopette|jumpsuit/.test(t)) return C + ' > One-Pieces > Jumpsuits & Rompers';
  if (/veste|blouson|manteau|parka|caban|puffer|doudoune|trench|imperm|blazer|jacket|coat/.test(t)) return C + ' > Outerwear > Coats & Jackets';
  if (/robe|tunique|tunic|dress/.test(t)) return C + ' > Dresses';
  if (/jupe|skirt/.test(t)) return C + ' > Skirts';
  if (/short|bermuda/.test(t)) return C + ' > Shorts';
  if (/pantalon|jean|harem|legging|chino|trouser|pants/.test(t)) return C + ' > Pants';
  return C + ' > Shirts & Tops';
}
const KIND_FR = { clothing: 'Vêtements', shoes: 'Chaussures', bag: 'Sacs', hat: 'Chapeaux',
  scarf: 'Foulards et écharpes', belt: 'Ceintures', tie: 'Cravates', gloves: 'Gants',
  jewelry: 'Bijoux' };

// Taille affichée (FR), alignée sur formatSize() du SPA pour la taille unique.
function sizeFR(size) {
  let s = String(size || '').replace(/\s*International(e|s)?\b\s*/gi, '').trim();
  if (!s || /^(taille\s*unique|one\s*size|tu|os)(\s*fr)?$/i.test(s)) return 'Taille unique';
  return s;
}

// Couleurs harmonisées en français (flux ciblant la France).
const COLOR_FR = {
  black: 'Noir', navy: 'Marine', grey: 'Gris', gray: 'Gris', white: 'Blanc', brown: 'Marron',
  khaki: 'Kaki', blue: 'Bleu', green: 'Vert', yellow: 'Jaune', purple: 'Violet', burgundy: 'Bordeaux',
  red: 'Rouge', pink: 'Rose', silver: 'Argent', gold: 'Or', ecru: 'Écru', multicolour: 'Multicolore',
  multicolor: 'Multicolore', other: 'Autre', beige: 'Beige', camel: 'Camel', orange: 'Orange',
};
function colorFR(c) {
  const k = String(c || '').trim();
  return COLOR_FR[k.toLowerCase()] || k;
}

function xmlesc(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

// opts.extraImages = false → flux Pinterest (feed-pinterest.xml) : photo 1
// seule. Avec les photos de détail, Pinterest créait une épingle par photo
// (5 141 épingles de zooms, nov. 2026). Google garde ses 8 photos (feed.xml).
function buildFeed(products, soldIds, imgReorder, imgSuffix, validatedLocal, publishDir, opts = {}) {
  const withExtra = opts.extraImages !== false;
  const items = products
    .filter(p => !soldIds.has(p.id) && p.sold !== true) // exclude sold
    .map(p => {
    const link  = 'https://passeist.com/product/' + productSlug(p);
    // Version xl, la même que dans la fiche (Google rattache la photo à la fiche)
    const imgRel = productImgUrl(p, 0, 1600, imgReorder, imgSuffix, validatedLocal, publishDir);
    // 7 photos de plus que la principale = 8 par pièce, haut de la fourchette
    // « Exceptionnel » de Merchant Center (« Images par offre : 1, Faible »,
    // nov. 2026 ; validé par Tom). Google et Pinterest téléchargent chaque
    // photo une fois (bande passante Netlify), puis la gardent en cache.
    const extraImgs = [];
    for (let i = 1; withExtra && i < Math.min(p.n || 1, 8); i++) {
      const u = productImgUrl(p, i, 1600, imgReorder, imgSuffix, validatedLocal, publishDir);
      if (u) extraImgs.push(u.startsWith('/') ? 'https://passeist.com' + u : u);
    }
    const img    = imgRel ? (imgRel.startsWith('/') ? 'https://passeist.com' + imgRel : imgRel) : '';

    // Title: same formula as <title> tag minus "— passéist"
    const baseType = p.type.replace(/\s+en\s+.*$/i, '').trim();
    const matInType = p.type.match(/\ben\s+([a-zéèêëàâùûüïîôœæç]+)/i);
    const mat  = matInType
      ? matInType[1].charAt(0).toUpperCase() + matInType[1].slice(1).toLowerCase()
      : extractMaterialFromDesc(p.desc || '');
    const sy       = seasonYear(p.desc || '');
    const gender   = p.gender === 'h' ? 'Homme' : p.gender === 'f' ? 'Femme' : null;
    const parts    = [baseType];
    if (mat)    parts.push(mat);
    if (gender) parts.push(gender);
    if (sy)     parts.push(sy.fr);
    const lineF = lineOf(p);
    const title = xmlesc(uniqueName(p));

    const desc        = xmlesc((p.desc || '').replace(/[\n\r]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 5000) || title);
    const price       = (parseFloat(p.price) || 0).toFixed(2) + ' EUR';
    const genderFeed  = p.gender === 'h' ? 'male' : p.gender === 'f' ? 'female' : 'unisex';
    const color       = xmlesc(colorFR(p.color));
    const kind        = productKind(p.type);
    // Taille obligatoire pour les vêtements et chaussures en France
    const sizeTag     = (kind === 'clothing' || kind === 'shoes')
      ? '\n      <g:size>' + xmlesc(sizeFR(p.size)) + '</g:size>' : '';
    const productType = xmlesc(KIND_FR[kind] + ' > ' + (gender || 'Unisexe') + ' > ' + p.brand);

    // Pas de <g:shipping> dans le flux : la livraison (pays, tarifs, délais) est
    // réglée dans Merchant Center, qui sinon serait écrasé par le flux.

    return `    <item>
      <g:id>${xmlesc(p.id)}</g:id>
      <title>${title}</title>
      <description>${desc}</description>
      <link>${xmlesc(link)}</link>${img ? '\n      <g:image_link>' + xmlesc(img) + '</g:image_link>' : ''}${extraImgs.map(u => '\n      <g:additional_image_link>' + xmlesc(u) + '</g:additional_image_link>').join('')}
      <g:price>${price}</g:price>
      <g:availability>in stock</g:availability>
      <g:condition>used</g:condition>
      <g:brand>${xmlesc(p.brand)}</g:brand>
${p.styleRef ? '      <g:mpn>' + xmlesc(p.styleRef) + '</g:mpn>' : '      <g:identifier_exists>no</g:identifier_exists>'}
      <g:google_product_category>${xmlesc(googleCategory(p.type, kind))}</g:google_product_category>
      <g:product_type>${productType}</g:product_type>
      <g:gender>${genderFeed}</g:gender>
      <g:age_group>adult</g:age_group>${color ? '\n      <g:color>' + color + '</g:color>' : ''}${sizeTag}
    </item>`;
  }).join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">
  <channel>
    <title>passéist — Mode vintage japonaise</title>
    <link>https://passeist.com</link>
    <description>Vêtements vintage japonais archive : Yohji Yamamoto, Comme des Garçons, Issey Miyake</description>
${items}
  </channel>
</rss>`;
}

// ── Pages Auteurs : carrousel "Notre sélection" au format des cartes Boutique ─
// REGLE FIGEE par Tom, voir PHOTOS.md : chaque carte montre la photo 1 de la
// fiche (même fichier, seule la largeur change via srcset), cadre 3:4 blanc,
// contain, coins 6px (styles dans assets/marques.css). Seules les pièces en
// vente sont listées ; le lien ouvre directement la fiche produit.

function normBrand(b) {
  return String(b || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().trim();
}

function brandCardImg(p, imgReorder, imgSuffix, validatedLocal, publishDir) {
  if (!p.n) return { src: '', srcset: '' };
  if (validatedLocal.has(p.id) && fs.existsSync(path.join(publishDir, 'img', p.id + '-0-md.webp'))) {
    const base = '/img/' + p.id + '-0-';
    // sm/md seulement : la version xl est réservée à la fiche (Google Images, PHOTOS.md § 7)
    return { src: base + 'md.webp?v=' + IMG_V, srcset: base + 'sm.webp?v=' + IMG_V + ' 400w, ' + base + 'md.webp?v=' + IMG_V + ' 800w' };
  }
  const reorder = imgReorder[p.id];
  const photoNum = reorder ? reorder[0] : 1;
  const suffix = imgSuffix[p.id] || '_2';
  return {
    src: vestiaireUrl(p, photoNum, 800, suffix),
    srcset: [400, 800, 1600].map(w => vestiaireUrl(p, photoNum, w, suffix) + ' ' + w + 'w').join(', ')
  };
}

function buildBrandCard(p, imgReorder, imgSuffix, validatedLocal, publishDir) {
  const img = brandCardImg(p, imgReorder, imgSuffix, validatedLocal, publishDir);
  const size = sizeFR(p.size);
  const sizeEN = size === 'Taille unique' ? 'One size' : size;
  const gFR = p.gender === 'h' ? 'Homme' : p.gender === 'f' ? 'Femme' : '';
  const gEN = p.gender === 'h' ? 'Men' : p.gender === 'f' ? 'Women' : '';
  const typeEN = p.type_en || p.type;
  return `
        <a class="carousel-card bc-card" href="/product/${esc(productSlug(p))}">
          <div class="bc-img"><img src="${esc(img.src)}" srcset="${esc(img.srcset)}" sizes="200px" alt="${esc(p.brand + ' ' + p.type)}" loading="lazy" decoding="async"></div>
          <div class="bc-body">
            <div class="bc-brand"><span class="bc-brand-name">${esc(p.brand)}</span><span class="bc-price">${esc(p.price)} €</span></div>
            <div class="bc-name"><span class="lang-fr">${esc(p.type)}</span><span class="lang-en">${esc(typeEN)}</span></div>
            <div class="bc-meta"><span class="lang-fr">${esc(size)}${gFR ? ' · ' + gFR : ''}</span><span class="lang-en">${esc(sizeEN)}${gEN ? ' · ' + gEN : ''}</span></div>
          </div>
        </a>`;
}

function buildBrandCarousels(products, soldIds, imgReorder, imgSuffix, validatedLocal, publishDir) {
  const dir = path.join(publishDir, 'marques');
  if (!fs.existsSync(dir)) return 0;
  let updated = 0;
  fs.readdirSync(dir).filter(f => f.endsWith('.html')).forEach(f => {
    const file = path.join(dir, f);
    const html = fs.readFileSync(file, 'utf8');
    const re = /(<div class="carousel"[^>]*>)([\s\S]*?<\/a>\s*)(<\/div>)/;
    const m = html.match(re);
    const brandParam = html.match(/href="\/shop\?brand=([^"&]+)"/);
    if (!m || !brandParam) return;
    const brand = normBrand(decodeURIComponent(brandParam[1]));
    const all = products
      .filter(p => normBrand(p.brand) === brand && !soldIds.has(p.id) && p.sold !== true);
    // 24 pièces dans le carrousel, sans grille « Les autres pièces disponibles » en
    // dessous (Tom, 2026-11-10) ; le bouton « Voir toutes les pièces » mène au reste.
    const items = all.slice(0, 24);
    const cards = items.map(p => buildBrandCard(p, imgReorder, imgSuffix, validatedLocal, publishDir)).join('');
    const open = items.length ? '<div class="carousel">' : '<div class="carousel" style="display:none">';
    // Remplacement par fonction : aucun motif "$" des textes produits n'est interprété
    let out = html.replace(re, () => open + cards + '\n      </div>');
    // Au-delà des 24 du carrousel : toutes les autres pièces disponibles en
    // grille, chacune avec son lien (Google atteint ainsi chaque fiche depuis
    // la page de sa marque ; avant, 183 pièces Yohji n'y avaient aucun lien).
    const rest = [];
    if (rest.length) {
      const grid = '<h3 class="brand-all-title"><span class="lang-fr">Les autres pièces disponibles</span><span class="lang-en">More available pieces</span></h3>\n'
        + '      <div class="brand-all">' + rest.map(p => buildBrandCard(p, imgReorder, imgSuffix, validatedLocal, publishDir)).join('') + '\n      </div>\n      ';
      out = out.replace('<div class="cta-shop">', () => grid + '<div class="cta-shop">');
    }
    fs.writeFileSync(file, out, 'utf8');
    updated++;
  });
  return updated;
}

// ── SEO : marque lisible, phrase unique par pièce, page Auteur ─────────────

// "COMME DES GARÇONS" -> "Comme des Garçons", "PORTER BY YOSHIDA KABAN" ->
// "Porter by Yoshida Kaban" ; les sigles avec chiffres restent en majuscules.
const SMALL_WORDS = new Set(['des', 'de', 'du', 'by', 'la', 'le', 'les', 'et', 'of', 'the', 'pour']);

// ── Pages Auteurs : titre et description Google (Tom, 2026-11-27) ──────────
// Search Console : « kansai yamamoto » 4 200 apparitions en 1re page, 0 clic ;
// « junko koshino » position 3,5, 0 clic. L'ancien titre « KANSAI YAMAMOTO,
// passéist » et une description coupée au milieu d'une phrase ne donnaient pas
// envie de cliquer. Nouveau titre : ce que cherchent les gens (vintage, pièces
// en vente) ; description : une phrase de la biographie + l'offre réelle.
function enrichBrandSeo(products, soldIds, publishDir) {
  const dir = path.join(publishDir, 'marques');
  if (!fs.existsSync(dir)) return 0;
  let n = 0;
  const attr = s => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  for (const f of fs.readdirSync(dir).filter(x => x.endsWith('.html'))) {
    const file = path.join(dir, f), slug = f.replace(/\.html$/, '');
    let html = fs.readFileSync(file, 'utf8');
    const tm = html.match(/<title>([^<]*?),\s*passéist<\/title>/);
    if (!tm) continue;
    const raw = tm[1].trim();
    const name = /[a-z]/.test(raw) ? raw : raw.split('/').map(x => titleCaseBrand(x.trim())).join(' / ');
    const avail = products.filter(p => slugify(p.brand) === slug && !soldIds.has(p.id) && p.sold !== true);
    const prices = avail.map(p => +p.price).filter(x => x > 0).sort((a, b) => a - b);
    const dm = html.match(/<meta name="description" content="([^"]*)"/);
    const bio = dm ? dm[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&') : '';
    // Première phrase complète de la biographie (jamais coupée au milieu d'un mot)
    let first = (bio.match(/^.*?[.!?](\s|$)/) || [bio])[0].trim();
    if (first.length > 110 || !/[.!?]$/.test(first)) first = '';
    const many = avail.length > 1;
    const range = !prices.length ? '' : prices[0] === prices[prices.length - 1] ? `, ${prices[0]} €` : `, de ${prices[0]} à ${prices[prices.length - 1]} €`;
    const offer = avail.length
      ? `${avail.length} pièce${many ? 's' : ''} d'archive ${name} en vente${range}, choisie${many ? 's' : ''} et vérifiée${many ? 's' : ''} à Paris par passéist.`
      : `Pièces d'archive ${name} choisies et vérifiées à Paris par passéist.`;
    const title = `${name} vintage : pièces d'archive en vente · passéist`;
    // L'offre passe toujours en entier ; la phrase de biographie seulement si elle tient
    const desc = (first && (first + ' ' + offer).length <= 160) ? first + ' ' + offer : clip(offer, 160);
    html = html.replace(/<title>[^<]*<\/title>/, `<title>${attr(title)}</title>`)
      .replace(/<meta name="description" content="[^"]*">/, `<meta name="description" content="${attr(desc)}">`)
      .replace(/<meta property="og:title" content="[^"]*">/, `<meta property="og:title" content="${attr(title)}">`)
      .replace(/<meta property="og:description" content="[^"]*">/, `<meta property="og:description" content="${attr(desc)}">`)
      .replace(/<meta name="twitter:title" content="[^"]*">/, `<meta name="twitter:title" content="${attr(title)}">`)
      .replace(/<meta name="twitter:description" content="[^"]*">/, `<meta name="twitter:description" content="${attr(desc)}">`)
      .replace(/("@type": "Brand", "name": "[^"]*", "description": ")[^"]*(")/, (m, a, b) => a + desc.replace(/"/g, '\\"') + b);
    // Portrait : texte de l'image lisible par Google Images (« Junko Koshino, portrait · passéist ») ;
    // portrait hébergé sur passeist.com = image de partage (og:image) au lieu du visuel générique
    html = html.replace(/(<img src="[^"]*" alt=")Portrait, [^"]*(")/, (m, a, b) => a + attr(name) + ', portrait · passéist' + b);
    // Ligne visible sous le nom : ce que cherchent les gens (« X vintage »), avec le nombre réel de pièces
    if (avail.length) html = html.replace(/(<h1 class="brand-name">[^<]*<\/h1>)/, (m) => m + `\n  <p class="brand-avail"><a href="/shop?brand=${encodeURIComponent(avail[0].brand)}"><span class="lang-fr">${avail.length} pièce${many ? 's' : ''} en vente</span><span class="lang-en">${avail.length} piece${many ? 's' : ''} for sale</span></a></p>`);
    // Liste des pièces en vente pour Google (ItemList), en plus de la fiche de chaque pièce
    if (avail.length) {
      const il = { '@context': 'https://schema.org', '@type': 'ItemList', name: name + ' vintage en vente', numberOfItems: avail.length,
        itemListElement: avail.slice(0, 30).map((p, k) => ({ '@type': 'ListItem', position: k + 1, url: 'https://passeist.com/product/' + productSlug(p), name: name + ' ' + p.type })) };
      html = html.replace('</head>', () => '<script type="application/ld+json">' + JSON.stringify(il).replace(/</g, '\\u003c') + '</script>\n</head>');
    }
    const pm = html.match(/<img src="(\/img\/portrait-[^"]+)" alt=/);
    if (pm) html = html.replace(/<meta property="og:image" content="[^"]*">/, `<meta property="og:image" content="https://passeist.com${pm[1]}">`);
    fs.writeFileSync(file, html, 'utf8');
    n++;
  }
  return n;
}
// ── Pages Auteurs intégrées au site (Tom, 2026-11-10) ─────────────────────
// Avant : marques.html et marques/*.html étaient des pages à part (leur propre
// copie de l'en-tête, panier qui renvoyait vers l'accueil…). Maintenant chaque
// page Auteur publiée = le site complet (index allégé) + le contenu de la page
// Auteur dans #auteur-page. Panier, discussion, favoris, menu : ceux du site.
// Les fichiers sources du dépôt ne changent pas (ils restent la source du contenu).
const BRAND_DROP_RE = /(^|[\s>+~(])(\.topbar|\.top-nav|\.mobile-nav|\.nav-toggle|\.lang-toggle|\.footer|\.logo|\.cart-btn|\.topbar-icon|\.hero|\.shop\b|\.about\b|\.detail-overlay|\.checkout-overlay|\.cart-panel|\.nl\b|\.no-scroll)/;
function scopeBrandCss(css, scope) {
  css = css.replace(/\/\*[\s\S]*?\*\//g, '');
  let out = '', i = 0;
  while (i < css.length) {
    const open = css.indexOf('{', i);
    if (open === -1) break;
    const sel = css.slice(i, open).trim();
    // fin du bloc (accolades imbriquées)
    let depth = 1, j = open + 1;
    while (j < css.length && depth) { if (css[j] === '{') depth++; else if (css[j] === '}') depth--; j++; }
    const body = css.slice(open + 1, j - 1);
    i = j;
    if (!sel) continue;
    if (/^@(media|supports)/i.test(sel)) { const inner = scopeBrandCss(body, scope); if (inner.trim()) out += sel + '{' + inner + '}\n'; continue; }
    if (sel.startsWith('@')) { out += sel + '{' + body + '}\n'; continue; }
    const parts = sel.split(',').map(x => x.trim()).filter(Boolean).map(x => {
      if (BRAND_DROP_RE.test(x)) return null;
      if (/^body\.marques-page/.test(x)) return scope + x.slice('body.marques-page'.length);
      if (/^(html|body|:root|\*)\b/.test(x) && !/^html\[lang/.test(x)) return null;
      const m = x.match(/^(html\[lang="?[a-z]+"?\])\s*(.*)$/);
      if (m) return m[1] + ' ' + scope + (m[2] ? ' ' + m[2] : '');
      return scope + ' ' + x;
    }).filter(Boolean);
    if (parts.length) out += parts.join(',') + '{' + body + '}\n';
  }
  return out;
}
function buildBrandSpaPages(slimHtml, publishDir) {
  const files = [];
  if (fs.existsSync(path.join(publishDir, 'marques.html'))) files.push(path.join(publishDir, 'marques.html'));
  const dir = path.join(publishDir, 'marques');
  if (fs.existsSync(dir)) fs.readdirSync(dir).filter(f => f.endsWith('.html')).forEach(f => files.push(path.join(dir, f)));
  const sharedCssPath = path.join(publishDir, 'assets', 'marques.css');
  const sharedCss = fs.existsSync(sharedCssPath) ? fs.readFileSync(sharedCssPath, 'utf8') : '';
  const SCOPE = '#auteur-page';
  let n = 0;
  for (const file of files) {
    const src = fs.readFileSync(file, 'utf8');
    if (src.includes('id="auteur-page"')) continue;           // déjà intégrée
    const cStart = src.indexOf('<div class="container">');
    const cEnd = src.indexOf('<footer class="footer">');
    if (cStart === -1 || cEnd === -1 || cEnd < cStart) { console.warn('[brand-spa] structure inattendue, page laissée telle quelle : ' + file); continue; }
    const content = src.slice(cStart, cEnd);
    // CSS propre aux pages Auteurs : bloc de fin du <style> + marques.css, limités à #auteur-page
    const styleM = src.match(/<style>([\s\S]*?)<\/style>/);
    const inline = styleM ? styleM[1] : '';
    const k = inline.indexOf('=== Surcharges spécifiques pages marques ===');
    const own = k === -1 ? '' : inline.slice(inline.lastIndexOf('/*', k));
    const css = scopeBrandCss(own + '\n' + sharedCss, SCOPE) +
      'html[lang="en"] ' + SCOPE + ' .lang-fr{display:none!important}html[lang="fr"] ' + SCOPE + ' .lang-en{display:none!important}\n' +
      SCOPE + '{display:block!important;width:100%;padding-top:calc(var(--topbar-h) + 30px)}' + SCOPE + '[style*="none"]{display:none!important}' + SCOPE + ' .container{width:100%;box-sizing:border-box}@media (max-width:880px){' + SCOPE + '{padding-top:calc(var(--topbar-h-mobile) + 16px)!important}}\n';
    // Balises de la page Auteur (titre, description, canonique, partage, JSON-LD)
    const pick = (re) => { const m = src.match(re); return m ? m[0] : null; };
    let html = slimHtml;
    const swap = (re, val) => { if (val) html = html.replace(re, () => val); };
    swap(/<title>[\s\S]*?<\/title>/, pick(/<title>[\s\S]*?<\/title>/));
    swap(/<meta\s+name="description"[^>]*>/, pick(/<meta\s+name="description"[^>]*>/));
    swap(/<link\s+rel="canonical"[^>]*>/, pick(/<link\s+rel="canonical"[^>]*>/));
    ['og:type', 'og:title', 'og:description', 'og:url', 'og:image'].forEach(pr => {
      const re = new RegExp('<meta\\s+property="' + pr + '"[^>]*>');
      swap(re, pick(re));
    });
    html = html.replace(/<meta\s+name="robots"[^>]*>/, '<meta name="robots" content="index,follow">');
    const lds = src.match(/<script type="application\/ld\+json">[\s\S]*?<\/script>/g) || [];
    if (lds.length) html = html.replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/, () => lds.join('\n'));
    // Pas de h1 « passéist » en double : seul le nom de la marque est le titre
    html = html.replace(/<h1 class="hero-logo">([\s\S]*?)<\/h1>/, (m, inner) => '<div class="hero-logo">' + inner + '</div>');
    // Contenu + style ; l'accueil reste caché jusqu'au démarrage du site (pas d'éclair)
    const seoBoot = '<script>window.__marquesSEO={title:document.title,desc:(document.querySelector(\'meta[name="description"]\')||{}).content||"",canon:(document.querySelector(\'link[rel="canonical"]\')||{}).href||location.href,ogt:(document.querySelector(\'meta[property="og:title"]\')||{}).content||document.title};</script>';
    // Style placé AVANT theme.js : la version claire l'adapte comme le reste du site
    const styles = '<style id="marques-boot">#home-page,#shop-page{display:none!important}</style>\n<style id="marques-style">' + css + '</style>\n';
    const tj = '<script src="/assets/theme.js"></script>';
    html = html.includes(tj) ? html.replace(tj, () => styles + tj) : html.replace('</head>', () => styles + '</head>');
    html = html.replace('</head>', () => seoBoot + '\n</head>');
    html = html.replace('<section id="auteur-page" class="marques-spa" style="display:none"></section>',
      () => '<section id="auteur-page" class="marques-spa">' + content + '</section>');
    fs.writeFileSync(file, html, 'utf8');
    n++;
  }
  return n;
}

function titleCaseBrand(b) {
  return String(b || '').toLowerCase().split(/(\s+)/).map((w, i) => {
    if (/^\s+$/.test(w) || !w) return w;
    if (/\d/.test(w)) return w.toUpperCase();
    if (i > 0 && SMALL_WORDS.has(w)) return w;
    return w.charAt(0).toUpperCase() + w.slice(1);
  }).join('');
}

const COLOR_EN = { noir: 'black', marine: 'navy', gris: 'grey', blanc: 'white', marron: 'brown',
  kaki: 'khaki', bleu: 'blue', vert: 'green', jaune: 'yellow', violet: 'purple', bordeaux: 'burgundy',
  rouge: 'red', rose: 'pink', argent: 'silver', or: 'gold', 'écru': 'ecru', multicolore: 'multicolour',
  beige: 'beige', camel: 'camel', orange: 'orange', anthracite: 'charcoal', ivoire: 'ivory', 'métal': 'metal' };

// Phrase d'introduction unique par pièce (FR/EN), générée à partir des données
// (marque, type, saison, matière, couleur, taille, genre). Affichée sur la
// fiche et reprise dans la description Google : du contenu propre à passéist,
// distinct du texte de l'annonce Vestiaire.
function buildIntro(p) {
  const brand = titleCaseBrand(p.brand);
  // "Pull / gilet / sweat" -> "Pull" (types Vestiaire à choix multiples)
  const type = String(p.type || '').split(/\s*\/\s*/)[0].trim();
  const typeLc = type.charAt(0).toLowerCase() + type.slice(1);
  const sy = seasonYear(p.desc || '');
  const matInType = /\ben\s+[a-zéèêëàâùûüïîôœæç]+/i.test(type);
  const mat = matInType ? null : extractMaterialFromDesc(p.desc || '');
  const colFR = p.color ? colorFR(p.color) : '';
  const colOk = colFR && !/^(autre|other)$/i.test(colFR);
  const size = sizeFR(p.size);
  const kind = productKind(p.type);
  const sizeWord = (kind === 'clothing' || kind === 'shoes');
  const gFR = p.gender === 'h' ? 'homme' : p.gender === 'f' ? 'femme' : '';
  const gEN = p.gender === 'h' ? "men's" : p.gender === 'f' ? "women's" : '';

  let fr = `${brand} : ${typeLc} vintage`;
  if (sy) fr += ` de la collection ${sy.fr}`;
  if (mat) fr += `, en ${mat.toLowerCase()}`;
  if (colOk) fr += `, coloris ${colFR.toLowerCase()}`;
  fr += '.';
  if (sizeWord) fr += ` Taille ${size === 'Taille unique' ? 'unique' : size}${gFR ? ', ' + gFR : ''}.`;
  else if (gFR) fr += ` Pour ${gFR}.`;
  fr += ` Pièce d'archive de mode japonaise, sélectionnée et authentifiée par passéist à Paris.`;

  const typeEN = (p.type_en || translateType(type.replace(/\s+en\s+.*$/i, '').trim()) || type);
  const colEN = colOk ? (COLOR_EN[colFR.toLowerCase()] || colFR.toLowerCase()) : '';
  let en = `${brand}: vintage ${gEN ? gEN + ' ' : ''}${String(typeEN).toLowerCase()}`;
  if (sy) en += ` from the ${sy.en} collection`;
  if (mat) en += `, in ${String(translateMaterial(mat) || mat).toLowerCase()}`;
  if (colEN) en += `, ${colEN}`;
  en += '.';
  if (sizeWord) en += size === 'Taille unique' ? ' One size.' : ` Size ${size}.`;
  en += ' Japanese designer archive piece, selected and authenticated by passéist in Paris.';
  return { fr, en };
}

// Page Auteur existante pour la marque ? (marques/<slug>.html)
function brandPageUrl(p, publishDir) {
  const slug = slugify(p.brand);
  return fs.existsSync(path.join(publishDir, 'marques', slug + '.html'))
    ? 'https://passeist.com/marques/' + slug : null;
}

// Coupe proprement un texte à ~max caractères (sur un espace)
function clip(text, max) {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  return cut.slice(0, Math.max(cut.lastIndexOf(' '), max - 20)).replace(/[,;:\s]+$/, '') + '…';
}

// ── Titre Google de la fiche (balise <title>, jamais affiché sur le site) ──
// Les mots que les gens tapent : marque, pièce, matière, couleur, homme /
// femme, saison. Ex. « Yohji Yamamoto Pull en laine noir, vintage homme ·
// passéist ». Matière : même règle que tools/designation.py (« en laine »
// dans la description, sinon la matière la plus citée).
const MATIERES_T = ['cachemire', 'mohair', 'mérinos', 'alpaga', 'angora', 'laine', 'soie', 'coton', 'lin', 'velours',
  'cuir', 'daim', 'denim', 'nylon', 'polyester', 'viscose', 'rayonne', 'satin', 'tweed', 'flanelle', 'jersey',
  'crêpe', 'organza', 'gabardine', 'toile', 'feutre', 'chanvre', 'ramie', 'cupro', 'tulle', 'dentelle',
  'mousseline', 'seersucker', 'shetland'];
function matiereOf(p) {
  const t = String(p.type || '').toLowerCase();
  if (/\ben\s/.test(t)) return '';
  const d = String(p.desc || '').toLowerCase().replace(/’/g, "'");
  const re = /\ben\s+(?:\d+\s*%\s*(?:de\s+)?)?([a-zéèêàçûô'-]+)/g;
  let m;
  while ((m = re.exec(d))) if (MATIERES_T.includes(m[1])) return m[1];
  let best = null;
  for (const w of MATIERES_T) {
    const n = (d.match(new RegExp('(^|[^a-zéèêàçûô])' + w + '(?![a-zéèêàçûô])', 'g')) || []).length;
    if (n && (!best || n > best[1])) best = [w, n];
  }
  return best ? best[0] : '';
}
// Couleur accordée à la pièce : « veste noire », « bottes noires »
const COUL_INVAR = new Set(['marine', 'marron', 'kaki', 'bordeaux', 'argent', 'or', 'camel', 'orange']);
const COUL_FEM = { noir: 'noire', gris: 'grise', blanc: 'blanche', bleu: 'bleue', vert: 'verte', violet: 'violette', 'écru': 'écrue' };
const NOMS_FEM = new Set(['blouse', 'jupe', 'robe', 'veste', 'chemise', 'parka', 'salopette', 'combinaison', 'cape',
  'tunique', 'marinière', 'doudoune', 'écharpe', 'echarpe', 'étole', 'ceinture', 'casquette', 'pochette', 'besace',
  'ballerines', 'espadrilles', 'bottes', 'sandales', 'baskets', 'chaussures', 'petite']);
const NOMS_PLUR = new Set(['ballerines', 'espadrilles', 'bottes', 'sandales', 'baskets', 'chaussures', 'derbies',
  'mocassins', 'escarpins', 'boots']);
function couleurOf(p) {
  const c = colorFR(p.color).toLowerCase();
  if (!c || c === 'autre' || !/^[a-zéèêàçûô]+$/.test(c)) return '';
  const head = String(p.type || '').toLowerCase().split(/[\s/]+/).filter(w => w !== 'mini')[0] || '';
  if (COUL_INVAR.has(c)) return c;
  let out = NOMS_FEM.has(head) ? (COUL_FEM[c] || c) : c;
  if (NOMS_PLUR.has(head) && !/s$/.test(out)) out += 's';
  return out;
}
function seoTitle(p, brandTC, line, sy) {
  const mat = matiereOf(p);
  const col = couleurOf(p);
  const g = p.gender === 'h' ? 'homme' : p.gender === 'f' ? 'femme' : '';
  const lineHasG = /homme|femme/i.test(line || '');
  return brandTC + (line ? ' ' + line : '') + ' ' + p.type + (mat ? ' en ' + mat : '') + (col ? ' ' + col : '')
    + ', vintage' + (g && !lineHasG ? ' ' + g : '') + (sy ? ' ' + sy.fr : '') + (p.styleRef ? ' ' + p.styleRef : '') + ' · passéist';
}

// Nom unique par pièce. Avant, 471 fiches partageaient leur nom produit
// (14 « 45RPM — Sweat ») : Google les fusionnait en un seul produit et
// mélangeait photos et pages dans Google Images (Tom, nov. 2026). Même nom
// pour <title>, JSON-LD et feed.xml ; si deux pièces restent identiques,
// on ajoute la taille, puis la référence.
let UNIQUE_NAMES = new Map();
function baseNameOf(p) {
  return seoTitle(p, titleCaseBrand(p.brand), lineOf(p), seasonYear(p.desc || '')).replace(/ · passéist$/, '');
}
function buildUniqueNames(products) {
  const groups = new Map();
  for (const p of products) {
    if (!p.id || !p.type) continue;
    const b = baseNameOf(p);
    if (!groups.has(b)) groups.set(b, []);
    groups.get(b).push(p);
  }
  const out = new Map();
  for (const [b, list] of groups) {
    if (list.length === 1) { out.set(list[0].id, b); continue; }
    const bySize = new Map();
    for (const p of list) {
      const sz = p.size ? sizeFR(p.size) : '';
      const n = b + (sz ? (sz === 'Taille unique' ? ', taille unique' : ', taille ' + sz) : '');
      if (!bySize.has(n)) bySize.set(n, []);
      bySize.get(n).push(p);
    }
    for (const [n, l2] of bySize) for (const p of l2) out.set(p.id, l2.length === 1 ? n : n + ', réf. ' + p.id);
  }
  return out;
}
function uniqueName(p) { return UNIQUE_NAMES.get(p.id) || baseNameOf(p); }

// ── Apply product-specific SEO to the full HTML string ────────────────────

function applyProductSEO(html, p, sold, imgReorder, imgSuffix, validatedLocal, publishDir) {
  const url  = 'https://passeist.com/product/' + productSlug(p);
  // Version xl : la photo telle qu'affichée dans la fiche (og:image, JSON-LD)
  const img  = productImgUrl(p, 0, 1600, imgReorder, imgSuffix, validatedLocal, publishDir);

  // Extract components
  const baseTypeFR = p.type.replace(/\s+en\s+.*$/i, '').trim();
  const matInType  = p.type.match(/\ben\s+([a-zéèêëàâùûüïîôœæç]+)/i);
  const matFR      = matInType
    ? matInType[1].charAt(0).toUpperCase() + matInType[1].slice(1).toLowerCase()
    : extractMaterialFromDesc(p.desc || '');
  const sy         = seasonYear(p.desc || '');

  // French <title>: BRAND — Type Matière Genre Automne-Hiver 2003 — passéist
  const genderFR = p.gender === 'h' ? 'Homme' : p.gender === 'f' ? 'Femme' : null;
  const partsFR  = [baseTypeFR];
  if (matFR)    partsFR.push(matFR);
  if (genderFR) partsFR.push(genderFR);
  if (sy)       partsFR.push(sy.fr);
  // Titre : les mots que les gens tapent (marque lisible + type + vintage)
  const brandTC = titleCaseBrand(p.brand);
  const line  = lineOf(p);
  const title = uniqueName(p) + ' · passéist';

  // English og:title: BRAND — Material Type Gender Fall-Winter 2003 — passéist
  // Use p.type_en if available (already translated), else fall back to dictionary
  const baseTypeEN = (p.type_en || translateType(baseTypeFR));
  const matEN      = matFR ? translateMaterial(matFR) : null;
  const genderEN   = p.gender === 'h' ? 'Men' : p.gender === 'f' ? 'Women' : null;
  const partsEN    = matEN ? [matEN, baseTypeEN] : [baseTypeEN];
  if (genderEN) partsEN.push(genderEN);
  if (sy)       partsEN.push(sy.en);
  const titleEN = brandTC + (line ? ' ' + line : '') + ' vintage ' + baseTypeEN + (matEN ? ' in ' + matEN.toLowerCase() : '') + (sy ? ' ' + sy.en : '') + (p.styleRef ? ' ' + p.styleRef : '') + ' · passéist';

  // Meta description: brand at top, then raw description text
  const descRaw  = (p.desc || '').replace(/[\n\r]+/g, ' ').replace(/\s+/g, ' ').trim();
  // Description : la phrase unique passéist d'abord (contenu propre au site)
  const intro    = p.intro || buildIntro(p).fr;
  const desc     = clip(intro, 158);
  // Description Google (résultats de recherche seulement, jamais affichée sur
  // le site) : « passéiste » pour que la recherche de ce mot mène à passéist (Tom)
  const DESC_SUF = ' · passéist, boutique passéiste';
  const metaDesc = clip(intro, 158 - DESC_SUF.length) + DESC_SUF;
  const descLong = (intro + (descRaw ? ' ' + descRaw : '')).slice(0, 4900);
  // Pièce vendue : hors de Google, mais ses liens (articles similaires,
  // disponibles) sont suivis, au lieu d'un cul-de-sac (« nofollow » avant)
  // Pièce vendue indexable (Tom, 2026-12-09 : garder ses photos dans Google Images, reliées à
  // SA page). En « noindex », Google gardait la photo sans pouvoir la relier à sa page et
  // l'accrochait à une autre fiche (photos mélangées). Sans fiche produit (cf. JSON-LD) :
  // pas de carte « Non disponible » à prix.
  const robots = 'index,follow';

  // Ensure image URL is absolute for og:image, twitter:image and JSON-LD
  const imgAbs = img ? (img.startsWith('/') ? 'https://passeist.com' + img : img) : '';

  const jsonld = JSON.stringify({
    '@context': 'https://schema.org',
    '@type':    'Product',
    name:       uniqueName(p),
    brand:      { '@type': 'Brand', name: p.brand },
    image:      imgAbs ? [imgAbs] : undefined,
    description: descLong,
    sku:        p.id,
    mpn:        p.styleRef || undefined,
    color:      p.color ? colorFR(p.color) : undefined,
    size:       sizeFR(p.size),
    offers: {
      '@type':        'Offer',
      priceCurrency:  'EUR',
      price:          p.price,
      availability:   sold ? 'https://schema.org/SoldOut' : 'https://schema.org/InStock',
      url:            url,
      itemCondition:  'https://schema.org/UsedCondition',
      seller:         { '@type': 'Organization', name: 'Passeist' },
      // Mêmes zones, prix et délais que feed.xml (CGV §6)
      shippingDetails: SHIP_ZONES.map(z => ({
        '@type': 'OfferShippingDetails',
        shippingRate: { '@type': 'MonetaryAmount', value: z.price.split(' ')[0], currency: 'EUR' },
        shippingDestination: z.countries.map(c => ({ '@type': 'DefinedRegion', addressCountry: c })),
        deliveryTime: {
          '@type': 'ShippingDeliveryTime',
          handlingTime: { '@type': 'QuantitativeValue', minValue: SHIP_HANDLING.min, maxValue: SHIP_HANDLING.max, unitCode: 'DAY' },
          transitTime:  { '@type': 'QuantitativeValue', minValue: z.min, maxValue: z.max, unitCode: 'DAY' }
        }
      })),
      // Politique de retour (CGV §7)
      hasMerchantReturnPolicy: {
        '@type': 'MerchantReturnPolicy',
        applicableCountry: RETURN_COUNTRIES,
        returnPolicyCategory: 'https://schema.org/MerchantReturnFiniteReturnWindow',
        merchantReturnDays: 14,
        returnMethod: 'https://schema.org/ReturnByMail',
        returnFees: 'https://schema.org/ReturnFeesCustomerResponsibility'
      }
    }
  });

  // ── Replace SEO tags (all in <head>) ───────────────────────────────
  html = html.replace(/<title>[\s\S]*?<\/title>/,
    `<title>${esc(title)}</title>`);
  html = html.replace(/<meta\s+name="description"[^>]*>/,
    `<meta name="description" content="${esc(metaDesc)}">`);
  html = html.replace(/<meta\s+name="robots"[^>]*>/,
    `<meta name="robots" content="${robots}">`);
  html = html.replace(/<link\s+rel="canonical"[^>]*>/,
    `<link rel="canonical" href="${url}">`);
  html = html.replace(/<meta\s+property="og:type"[^>]*>/,
    `<meta property="og:type" content="product">`);
  html = html.replace(/<meta\s+property="og:title"[^>]*>/,
    `<meta property="og:title" content="${esc(title)}">`);
  html = html.replace(/<meta\s+property="og:description"[^>]*>/,
    `<meta property="og:description" content="${esc(desc)}">`);
  html = html.replace(/<meta\s+property="og:url"[^>]*>/,
    `<meta property="og:url" content="${url}">`);
  if (imgAbs) html = html.replace(/<meta\s+property="og:image"[^>]*>/,
    `<meta property="og:image" content="${imgAbs}">`);
  html = html.replace(/<meta\s+name="twitter:title"[^>]*>/,
    `<meta name="twitter:title" content="${esc(title)}">`);
  html = html.replace(/<meta\s+name="twitter:description"[^>]*>/,
    `<meta name="twitter:description" content="${esc(desc)}">`);
  if (imgAbs) html = html.replace(/<meta\s+name="twitter:image"[^>]*>/,
    `<meta name="twitter:image" content="${imgAbs}">`);

  // Fil d'Ariane : Accueil > Auteurs > Marque (page Auteur si elle existe,
  // sinon Boutique filtrée) > Pièce
  const brandUrl = brandPageUrl(p, publishDir) || ('https://passeist.com/shop?brand=' + encodeURIComponent(p.brand));
  const crumbs = [{ name: 'passéist', item: 'https://passeist.com/' }];
  if (brandUrl.includes('/marques/')) crumbs.push({ name: 'Auteurs', item: 'https://passeist.com/marques' });
  else crumbs.push({ name: 'Boutique', item: 'https://passeist.com/shop' });
  crumbs.push({ name: brandTC, item: brandUrl });
  crumbs.push({ name: brandTC + ' ' + p.type, item: url });
  const breadcrumb = JSON.stringify({
    '@context': 'https://schema.org', '@type': 'BreadcrumbList',
    itemListElement: crumbs.map((c, i) => ({ '@type': 'ListItem', position: i + 1, name: c.name, item: c.item }))
  });

  // Replace Store JSON-LD with Product JSON-LD (+ fil d'Ariane). data-pid :
  // le SPA ne réécrit pas ces balises à l'arrivée sur la fiche (cf updateSEO).
  html = html.replace(
    /<script type="application\/ld\+json">[\s\S]*?<\/script>/,
    // Pièce vendue : plus de fiche produit pour Google (elle entretenait les cartes
    // « Non disponible » mélangées de Google Images), seulement le fil d'Ariane
    () => (sold ? '' : `<script type="application/ld+json" data-seo="product" data-pid="${esc(p.id)}">${jsonld}</script>\n`) + `<script type="application/ld+json" data-seo="product" data-pid="${esc(p.id)}">${breadcrumb}</script>`
  );

  // Version anglaise déclarée à Google (même page, ?lang=en)
  html = html.replace(/<link\s+rel="canonical"[^>]*>/, (m) => m +
    `\n<link rel="alternate" hreflang="fr" href="${url}">` +
    `\n<link rel="alternate" hreflang="en" href="${url}?lang=en">` +
    `\n<link rel="alternate" hreflang="x-default" href="${url}">`);

  // ── Pre-populate and open the detail div ───────────────────────────
  const detailStart = html.indexOf('<div class="detail" id="detail">');
  const detailEnd   = html.indexOf('<!-- LIGHTBOX -->');
  if (detailStart !== -1 && detailEnd !== -1) {
    const detailHtml = buildDetailHtml(p, sold, imgReorder, imgSuffix, validatedLocal, publishDir);
    html = html.slice(0, detailStart) + detailHtml + '\n' + html.slice(detailEnd);
  }

  // ── Un seul <h1> par fiche : marque + pièce. Le logo « passéist » de
  //    l'accueil (caché sur la fiche) passe en <div>, même classe. ──────
  html = html.replace(/<h1 class="hero-logo">([\s\S]*?)<\/h1>/, (m, inner) => '<div class="hero-logo">' + inner + '</div>');

  // ── Set body class so layout renders correctly on first paint ──────
  html = html.replace('<body>', '<body class="detail-open">');

  return html;
}

// ── Plugin entry point ─────────────────────────────────────────────────────

module.exports = {
  onPostBuild: async ({ constants, utils }) => {
    const publishDir = constants.PUBLISH_DIR;
    const indexPath  = path.join(publishDir, 'index.html');

    if (!fs.existsSync(indexPath)) {
      return utils.build.failBuild('index.html not found in ' + publishDir);
    }

    const baseHtml = fs.readFileSync(indexPath, 'utf8');

    // Portraits des auteurs dans le bandeau « Auteurs » (accueil, fiches, pages) : copie à part
    // en /img/a/ (noindex, _headers). Google rattachait le portrait de Kansai Yamamoto, Mihara…
    // à l'accueil, sous le titre « … Comme des Garçons » (Tom, 31/12/2026). Le portrait d'origine
    // (/img/portrait-*) ne reste que sur la page de SON auteur, seule page où Google le voit.
    try {
      const aDir = path.join(publishDir, 'img', 'a');
      fs.mkdirSync(aDir, { recursive: true });
      for (const f of fs.readdirSync(path.join(publishDir, 'img')).filter(f => /^portrait-.+\.(jpg|jpeg|png|webp)$/.test(f)))
        fs.copyFileSync(path.join(publishDir, 'img', f), path.join(aDir, f));
    } catch (e) { console.log('[generate-product-pages] copie des portraits /img/a/ impossible : ' + e.message); }

    // ── Extract PRODUCTS ──────────────────────────────────────────────
    const prodMatch = baseHtml.match(/const PRODUCTS = \[([\s\S]*?)\];\s*\n/);
    if (!prodMatch) return utils.build.failBuild('PRODUCTS array not found in index.html');
    let products;
    try { products = JSON.parse('[' + prodMatch[1] + ']'); }
    catch (e) { return utils.build.failBuild('PRODUCTS parse error: ' + e.message); }
    // Numéro de l'annonce Vinted (data/vinted-links.json) → p.vinted, affiché à côté de la réf.
    try {
      const vl = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', '..', 'data', 'vinted-links.json'), 'utf8'));
      for (const x of products) if (vl[x.id]) x.vinted = String(vl[x.id]);
    } catch (e) { console.log('[generate-product-pages] vinted-links.json absent'); }
    // Référence modèle lue sur l'étiquette (data/style-refs.json, Yohji et Issey, Tom 2026-11-26) → p.styleRef
    try {
      const sr = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', '..', 'data', 'style-refs.json'), 'utf8'));
      for (const x of products) if (sr[x.id]) x.styleRef = String(sr[x.id]);
    } catch (e) { console.log('[generate-product-pages] style-refs.json absent'); }
    // Date de mise en ligne (data/first-seen.json) → p.added, pour l'étiquette « nouveau » (7 jours)
    try {
      const seen = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', '..', 'data', 'first-seen.json'), 'utf8'));
      products.forEach(p => { if (seen[p.id]) p.added = seen[p.id]; });
    } catch (e) { console.log('[generate-product-pages] first-seen.json absent : pas d\'étiquette « nouveau »'); }

    // ── Extract SOLD_IDS ──────────────────────────────────────────────
    const soldMatch = baseHtml.match(/const SOLD_IDS = new Set\(\[([\s\S]*?)\]\)/);
    const soldIds   = new Set();
    if (soldMatch) {
      soldMatch[1].split('\n').forEach(l => {
        const m = l.match(/"([^"]+)"/); if (m) soldIds.add(m[1]);
      });
    }

    // ── Extract IMG_REORDER + IMG_SUFFIX via vm (single quotes + comments) ──
    const imgReorder = {};
    const imgSuffix  = {};
    try {
      const reorderMatch = baseHtml.match(/const IMG_REORDER = (\{[\s\S]*?\});/);
      const suffixMatch  = baseHtml.match(/const IMG_SUFFIX = (\{[\s\S]*?\});/);
      const snippet =
        (reorderMatch ? 'const IMG_REORDER = ' + reorderMatch[1] + ';\n' : 'const IMG_REORDER = {};\n') +
        (suffixMatch  ? 'const IMG_SUFFIX  = ' + suffixMatch[1]  + ';\n' : 'const IMG_SUFFIX  = {};\n');
      const ctx = vm.createContext({});
      vm.runInContext(snippet, ctx);
      Object.assign(imgReorder, ctx.IMG_REORDER || {});
      Object.assign(imgSuffix,  ctx.IMG_SUFFIX  || {});
    } catch (e) {
      console.warn('[generate-product-pages] IMG_REORDER/SUFFIX warning:', e.message);
    }

    // ── Extract VALIDATED_LOCAL ───────────────────────────────────────
    const vlMatch       = baseHtml.match(/const VALIDATED_LOCAL = new Set\(\[([\s\S]*?)\]\)/);
    const validatedLocal = new Set();
    if (vlMatch) {
      vlMatch[1].split('\n').forEach(l => {
        const m = l.match(/"([^"]+)"/); if (m) validatedLocal.add(m[1]);
      });
    }

    // ── Apply IMG_REORDER to product.n (mirrors line 4491 in index.html) ─
    Object.keys(imgReorder).forEach(id => {
      const p = products.find(x => x.id === id);
      if (p) p.n = imgReorder[id].length;
    });

    // ── Photos hébergées sur passeist.com : n = photos réellement présentes ─
    // Une annonce Vestiaire peut annoncer 15 photos alors que les dernières
    // n'existent pas (l'import garde la pièce). Sans ce comptage, la galerie
    // demandait des images introuvables (requêtes inutiles, vignettes vides).
    let trimmed = 0;
    products.forEach(p => {
      if (!p.id || !p.n || !validatedLocal.has(String(p.id)) || imgReorder[p.id]) return;
      let k = 0;
      while (k < p.n && fs.existsSync(path.join(publishDir, 'img', p.id + '-' + k + '-xl.webp'))) k++;
      if (k > 0 && k < p.n) { p.n = k; trimmed++; }
    });
    if (trimmed) console.log('[generate-product-pages] Photos : n ajusté pour ' + trimmed + ' pièces (photos absentes en fin de galerie)');

    // ── Phrase unique par pièce (FR/EN), ajoutée au catalogue ─────────
    products.forEach(p => { const it = buildIntro(p); p.intro = it.fr; p.intro_en = it.en; });
    // Nom Google unique de chaque pièce, aussi dans le catalogue (champ « sn ») : le code du site
    // l'utilise quand il décrit une fiche à Google, au lieu de « 45RPM, Sweat » commun à
    // toutes les pièces du même type, qui les faisait fusionner (Google Images, déc. 2026)
    UNIQUE_NAMES = buildUniqueNames(products);
    products.forEach(p => { if (p.id && p.type) p.sn = uniqueName(p); });
    products.forEach(p => {
      const sy = seasonYear(p.desc || '');
      const fr = shortSeason(sy, false), en = shortSeason(sy, true), line = visibleLineOf(p);
      if (fr) { p.edition = fr; p.edition_en = en; }
      if (line) p.line = line;
    });

    // ── Catalogue externalisé : les 1 300 produits (1,6 Mo) sortent des
    //    pages HTML dans un fichier JS versionné, téléchargé une seule fois
    //    et mis en cache pour tout le site (pages 7x plus légères).
    //    index.html du dépôt reste la source (imports, sync, webhook). ──
    // Le champ « path » (adresse de la fiche chez Vestiaire) ne sert pas au
    // site : Google le lisait comme un lien et tombait sur 723 pages 404.
    // Allègement (nov. 2026, -490 Ko) : la phrase passéist (intro, intro_en)
    // ne sert plus au site, seulement aux pages générées ici.
    const catalogueJs = 'window.__PRODUCTS__=' + JSON.stringify(products.map(({ path: _vc, intro: _i, intro_en: _ie, ...rest }) => rest)) + ';';
    const catHash = require('crypto').createHash('md5').update(catalogueJs).digest('hex').slice(0, 10);
    const catRel = 'data/catalogue.' + catHash + '.js';
    fs.mkdirSync(path.join(publishDir, 'data'), { recursive: true });
    fs.writeFileSync(path.join(publishDir, catRel), catalogueJs, 'utf8');
    const scriptOpen = baseHtml.lastIndexOf('<script>', prodMatch.index);
    let slimHtml = baseHtml;
    if (scriptOpen !== -1) {
      slimHtml = baseHtml.slice(0, scriptOpen) + '<script src="/' + catRel + '"></script>\n' + baseHtml.slice(scriptOpen);
      slimHtml = slimHtml.replace(prodMatch[0], () => 'const PRODUCTS = window.__PRODUCTS__ || [];\n');
      // Téléchargement du catalogue lancé dès l'en-tête, sans attendre que le navigateur
      // arrive au script en bas de page : les photos de l'accueil arrivent plus tôt (Tom)
      slimHtml = slimHtml.replace('</head>', () => '<link rel="preload" href="/' + catRel + '" as="script">\n</head>');
    }
    // Accueil : versions FR/EN déclarées (uniquement sur l'accueil ; les
    // fiches produits ont les leurs, cf applyProductSEO)
    // Bandeau de photos de l'accueil (Tom, 2026-11-24 : « très long l'arrivée des photos ») :
    // le tirage au hasard se fait dès l'en-tête, sur une petite liste des pièces en vente
    // hébergées sur passeist.com, et les 6 premières photos partent en priorité haute,
    // en même temps que le catalogue (400 Ko) au lieu d'attendre qu'il soit chargé.
    // Dernières pièces arrivées d'abord (Tom, déc. 2026 : le carrousel « nouveautés » est supprimé),
    // en alternant pièce foncée / pièce claire parmi les 60 plus récentes, pour le rythme
    const HERO_DARK = new Set(['Black', 'Navy', 'Anthracite', 'Brown', 'Burgundy', 'Purple', 'Khaki', 'Green']);
    const heroNewest = products.filter(p => p.id && p.n > 0 && !soldIds.has(p.id) && p.sold !== true
      && validatedLocal.has(p.id) && fs.existsSync(path.join(publishDir, 'img', p.id + '-0-md.webp')))
      .sort((a, b) => Number(b.id) - Number(a.id)).slice(0, 60);
    const heroDark = heroNewest.filter(p => HERO_DARK.has(p.color)), heroLight = heroNewest.filter(p => !HERO_DARK.has(p.color));
    const heroIds = [];
    while (heroDark.length || heroLight.length) {
      if (heroDark.length) heroIds.push(String(heroDark.shift().id));
      if (heroLight.length) heroIds.push(String(heroLight.shift().id));
    }
    const heroScript = heroIds.length < 12 ? '' : '<script>(function(){try{var a=' + JSON.stringify(heroIds) + ';' +
      'var pick=a.slice(0,40);window.__heroPick=pick;' +
      'pick.slice(0,6).forEach(function(id){var b="/img/"+id+"-0-",l=document.createElement("link");l.rel="preload";l.as="image";' +
      'l.setAttribute("imagesrcset",b+"sm.webp?v=' + IMG_V + ' 400w, "+b+"md.webp?v=' + IMG_V + ' 800w");l.setAttribute("imagesizes","200px");' +
      'l.setAttribute("fetchpriority","high");l.href=b+"md.webp?v=' + IMG_V + '";document.head.appendChild(l)})}catch(e){}})();</script>\n';
    const homeHtml = slimHtml.replace('</head>', () => heroScript + '</head>').replace(/<link\s+rel="canonical"[^>]*>/, (m) => m +
      '\n<link rel="alternate" hreflang="fr" href="https://passeist.com/">' +
      '\n<link rel="alternate" hreflang="en" href="https://passeist.com/?lang=en">' +
      '\n<link rel="alternate" hreflang="x-default" href="https://passeist.com/">');
    fs.writeFileSync(indexPath, homeHtml, 'utf8');

    // ── Pages Boutique, Vendu, À propos… : leur propre HTML (titre, description,
    //    canonique), au lieu de celui de l'accueil que Google prenait pour un
    //    doublon (« explorée, non indexée »). Le site reste la même appli. ──
    const ROUTES = {
      shop:    ['Boutique · mode japonaise vintage · passéist',
                'Toutes les pièces disponibles : vêtements vintage et archive de créateurs japonais, authentifiés à Paris.'],
      archive: ['Pièces vendues · archive de mode japonaise · passéist',
                'Les pièces déjà vendues par passéist : Yohji Yamamoto, Comme des Garçons, Issey Miyake et autres créateurs japonais.'],
      about:   ['À propos · passéist, mode d\'auteur japonaise à Paris',
                'passéist : curation de vêtements vintage de créateurs japonais, sélectionnés et authentifiés à Paris.'],
      contact: ['Contact · passéist', 'Une question sur une pièce, une taille, une commande ? Contactez passéist.'],
      cgv:     ['Conditions générales de vente · passéist', 'Conditions générales de vente de passeist.com.'],
      privacy: ['Confidentialité · passéist', 'Politique de confidentialité et cookies de passeist.com.'],
    };
    const escA = (t) => String(t).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
    for (const [route, [title, desc]] of Object.entries(ROUTES)) {
      const url = 'https://passeist.com/' + route;
      const html = slimHtml
        .replace(/<title>[\s\S]*?<\/title>/, '<title>' + escA(title) + '</title>')
        .replace(/<meta name="description" content="[^"]*">/, '<meta name="description" content="' + escA(desc) + '">')
        .replace(/<link rel="canonical" href="[^"]*">/, '<link rel="canonical" href="' + url + '">')
        .replace(/<meta property="og:url" content="[^"]*">/, '<meta property="og:url" content="' + url + '">')
        .replace(/<meta property="og:title" content="[^"]*">/, '<meta property="og:title" content="' + escA(title) + '">')
        .replace(/<meta property="og:description" content="[^"]*">/, '<meta property="og:description" content="' + escA(desc) + '">');
      fs.writeFileSync(path.join(publishDir, route + '.html'), html, 'utf8');
    }

    // ── _redirects : pages ci-dessus + anciennes adresses Vestiaire (301 vers
    //    la fiche passéist), avant la règle 404 finale. ──
    const redirPath = path.join(publishDir, '_redirects');
    if (fs.existsSync(redirPath)) {
      let redir = fs.readFileSync(redirPath, 'utf8');
      for (const route of Object.keys(ROUTES)) {
        redir = redir.replace(new RegExp('^/' + route + '(\\s+)/index\\.html(\\s+)200$', 'm'), '/' + route + '$1/' + route + '.html$2200');
      }
      const seen = new Set();
      const vc = products
        .filter(p => p.id && typeof p.path === 'string' && /^\/[^\s]+\.shtml$/.test(p.path))
        .map(p => p.path + '  /product/' + productSlug(p) + '  301')
        .filter(l => { const k = l.split(' ')[0]; if (seen.has(k)) return false; seen.add(k); return true; });
      const block = '# Anciennes adresses Vestiaire lues par Google dans le catalogue → fiche passéist\n' + vc.join('\n') + '\n';
      redir = redir.replace(/^\/\*\s+\/404\.html\s+404\s*$/m, (m) => block + m);
      fs.writeFileSync(redirPath, redir, 'utf8');
      console.log('[generate-product-pages] _redirects : ' + Object.keys(ROUTES).length + ' pages, ' + vc.length + ' adresses Vestiaire redirigées');
    }
    console.log('[generate-product-pages] Catalogue externalisé : /' + catRel + ' (' + Math.round(catalogueJs.length / 1024) + ' Ko), index.html ' + Math.round(baseHtml.length / 1024) + ' -> ' + Math.round(slimHtml.length / 1024) + ' Ko');

    // ── Generate one page per product ─────────────────────────────────
    const productDir = path.join(publishDir, 'product');
    fs.mkdirSync(productDir, { recursive: true });

    SIM_CTX = { products, soldIds };
    { // Contrôle : jamais deux pièces en vente avec le même nom pour Google
      const seenN = new Map();
      for (const p of products) {
        if (!p.id || soldIds.has(p.id) || p.sold === true) continue;
        const n = uniqueName(p);
        if (seenN.has(n)) console.warn('[generate-product-pages] NOM EN DOUBLE pour Google : ' + n + ' (' + seenN.get(n) + ', ' + p.id + ')');
        seenN.set(n, p.id);
      }
      console.log('[generate-product-pages] Noms Google : ' + seenN.size + ' pièces en vente, tous uniques ou signalés ci-dessus');
    }
    let count = 0;
    for (const p of products) {
      if (!p.id) continue;
      const slug = productSlug(p);
      const sold = soldIds.has(p.id) || p.sold === true;
      const page = applyProductSEO(slimHtml, p, sold, imgReorder, imgSuffix, validatedLocal, publishDir);

      // product/<slug>.html (et non product/<slug>/index.html) : Netlify sert
      // /product/<slug> tel quel, sans rediriger vers la version avec « / »
      // final, qui contredisait la canonique (Google tournait en rond).
      fs.writeFileSync(path.join(productDir, slug + '.html'), page, 'utf8');
      count++;
    }

    console.log('[generate-product-pages] Generated ' + count + ' product pages');

    // ── Generate Google Merchant Center feed ──────────────────────────
    const feed = buildFeed(products, soldIds, imgReorder, imgSuffix, validatedLocal, publishDir);
    fs.writeFileSync(path.join(publishDir, 'feed.xml'), feed, 'utf8');
    console.log('[generate-product-pages] Generated feed.xml (' + products.length + ' products)');
    const feedPin = buildFeed(products, soldIds, imgReorder, imgSuffix, validatedLocal, publishDir, { extraImages: false });
    fs.writeFileSync(path.join(publishDir, 'feed-pinterest.xml'), feedPin, 'utf8');
    console.log('[generate-product-pages] Generated feed-pinterest.xml (photo 1 seule)');

    // ── Generate sitemap.xml (replaces the old static, never-updated file) ─
    const sitemap = buildSitemap(products, soldIds, imgReorder, imgSuffix, validatedLocal, publishDir);
    fs.writeFileSync(path.join(publishDir, 'sitemap.xml'), sitemap, 'utf8');
    const soldMap = buildSoldSitemap(products, soldIds, imgReorder, imgSuffix, validatedLocal, publishDir);
    fs.writeFileSync(path.join(publishDir, 'sitemap-sold.xml'), soldMap, 'utf8');
    console.log('[generate-product-pages] sitemap-sold.xml : ' + (soldMap.match(/<loc>/g) || []).length + ' fiches vendues');
    const thumbMap = buildThumbSitemap(products, publishDir);
    fs.writeFileSync(path.join(publishDir, 'sitemap-vignettes.xml'), thumbMap, 'utf8');
    console.log('[generate-product-pages] sitemap-vignettes.xml : ' + (thumbMap.match(/<image:loc>/g) || []).length + ' vignettes à faire oublier');
    // Adresse canonique de chaque fiche (référence → nom de la page) : la fonction product-canon
    // redirige en 301 les anciennes adresses (autre nom, « / » final) au lieu de servir une copie
    // (Search Console, déc. 2026 : ~300 fiches en vente « explorées, non indexées » via d'anciennes adresses)
    try {
      const canon = {};
      for (const fn of fs.readdirSync(productDir)) { const m = fn.match(/^(.*-(\d{6,12}))\.html$/); if (m) canon[m[2]] = m[1]; }
      fs.mkdirSync(path.join(publishDir, 'data'), { recursive: true });
      fs.writeFileSync(path.join(publishDir, 'data', 'product-slugs.json'), JSON.stringify(canon), 'utf8');
      console.log('[generate-product-pages] product-slugs.json : ' + Object.keys(canon).length + ' fiches');
    } catch (e) { console.warn('[generate-product-pages] product-slugs.json : ' + e.message); }
    const sitemapCount = (sitemap.match(/<loc>/g) || []).length;
    console.log('[generate-product-pages] Generated sitemap.xml (' + sitemapCount + ' urls)');

    // ── Pages Auteurs : carrousel "Notre sélection" régénéré à chaque build ─
    const brandPages = buildBrandCarousels(products, soldIds, imgReorder, imgSuffix, validatedLocal, publishDir);
    console.log('[generate-product-pages] Updated brand carousels (' + brandPages + ' pages)');
    const spaPages = buildBrandSpaPages(slimHtml, publishDir);
    console.log('[generate-product-pages] Pages Auteurs intégrées au site : ' + spaPages);
    const seoBrands = enrichBrandSeo(products, soldIds, publishDir);
    console.log('[generate-product-pages] Pages Auteurs, titre et description Google : ' + seoBrands);

    utils.status.show({ summary: 'Generated ' + count + ' product pages + feed.xml + sitemap.xml' });
  }
};
