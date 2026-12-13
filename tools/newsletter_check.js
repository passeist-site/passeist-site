// Contrôle d'une édition de newsletter avant de la montrer à Tom (voir NEWSLETTER.md).
// Rend netlify/functions/newsletter-edition.json en FR et EN, avec les images du dépôt
// (serveur local), à 3 largeurs (téléphone 393, tablette 768, ordinateur 1280), puis vérifie :
// pièces vendues ou inconnues, images manquantes ou non chargées, liens vers des fiches
// absentes, blocs qui débordent ou se chevauchent. Captures dans /tmp/newsletter-check/.
//   python3 -m http.server 8765 &   puis   node tools/newsletter_check.js
// Doit finir par « pas d'erreur ».
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const ROOT = path.join(__dirname, '..');
const LOCAL = process.env.SITE_LOCAL || 'http://localhost:8765';
const OUT = '/tmp/newsletter-check';
const ed = require(path.join(ROOT, 'netlify/functions/newsletter-edition.json'));
const PRODUCTS = require(path.join(ROOT, 'netlify/functions/products.json'));
const send = require(path.join(ROOT, 'netlify/functions/newsletter-send.js'));
const errors = [];

// 1. Le fichier : chaque pièce en vente, chaque image présente dans img/
const ids = new Set();
(ed.sections || []).forEach(s => (s.items || []).forEach(it => ids.add(it.id)));
(ed.cover && ed.cover.photos || []).forEach(p => p.link && ids.add(p.link));
for (const id of ids) {
  if (!PRODUCTS[id]) errors.push(`pièce ${id} absente du catalogue (vendue ?)`);
  else if (!fs.existsSync(path.join(ROOT, 'img', `${id}-0-md.webp`))) errors.push(`photo manquante : ${id}-0-md.webp`);
}
const imgs = JSON.stringify(ed).match(/nl-[\w.-]+\.(webp|png|jpg)/g) || [];
for (const f of new Set(imgs)) if (!fs.existsSync(path.join(ROOT, 'img', f))) errors.push(`image manquante : img/${f}`);
if (!ed.date || !/^\d{4}-\d\d-\d\d$/.test(ed.date)) errors.push('date absente ou mal écrite');
for (const k of ['subject', 'preheader', 'intro']) for (const l of ['fr', 'en']) if (!(ed[k] && ed[k][l])) errors.push(`${k}.${l} vide`);
const banned = /vinted|promo|remise|réduction|discount|colissimo|mondial relay|chronopost|boxtal/i;
for (const l of ['fr', 'en']) {
  const txt = JSON.stringify(ed, (k, v) => (k === 'en' && l === 'fr') || (k === 'fr' && l === 'en') ? undefined : v);
  const m = txt.match(banned); if (m) errors.push(`mot interdit (${l}) : ${m[0]}`);
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  for (const lang of ['fr', 'en']) {
    const html = send._editionHtml(lang, ed, 0).split('https://passeist.com/img/').join(LOCAL + '/img/');
    // Liens : chaque fiche citée doit être en vente
    for (const m of html.matchAll(/https:\/\/passeist\.com\/product\/[^"?]*?(\d{8,})/g)) if (!PRODUCTS[m[1]]) errors.push(`${lang} : lien vers une pièce absente ${m[1]}`);
    const file = path.join(OUT, `edition-${lang}.html`); fs.writeFileSync(file, html);
    for (const [name, w] of [['telephone', 393], ['tablette', 768], ['ordinateur', 1280]]) {
      const page = await browser.newPage({ viewport: { width: w, height: 900 }, deviceScaleFactor: w === 393 ? 2 : 1 });
      await page.goto('file://' + file, { waitUntil: 'networkidle' });
      const r = await page.evaluate(() => {
        const out = [];
        const doc = document.documentElement;
        if (doc.scrollWidth > window.innerWidth + 1) out.push(`déborde en largeur (${doc.scrollWidth} px)`);
        for (const im of document.images) if (!im.complete || !im.naturalWidth) out.push(`image non chargée : ${im.getAttribute('src').split('/').pop()}`);
        // Textes coupés ou qui se chevauchent dans une même rangée de pièces
        for (const tr of document.querySelectorAll('tr')) {
          const cells = [...tr.children].filter(c => c.tagName === 'TD');
          if (cells.length < 2) continue;
          for (const c of cells) for (const el of c.querySelectorAll('div,a')) {
            if (el.children.length) continue;
            const a = el.getBoundingClientRect(), b = c.getBoundingClientRect();
            if (a.width && (a.right > b.right + 1 || a.left < b.left - 1) && el.textContent.trim()) out.push(`texte qui sort de sa colonne : « ${el.textContent.trim().slice(0, 40)} »`);
          }
        }
        return [...new Set(out)];
      });
      r.forEach(e => errors.push(`${lang} ${w} px : ${e}`));
      await page.screenshot({ path: path.join(OUT, `${lang}-${name}.png`), fullPage: true });
      await page.close();
    }
  }
  await browser.close();
  if (errors.length) { console.log(errors.map(e => '- ' + e).join('\n')); process.exit(1); }
  console.log(`Captures dans ${OUT}. pas d'erreur`);
})();
