# Infrastructure passéist : où tourne quoi

Noms seulement : **aucune valeur de clé ici** (le dépôt est public). Les valeurs sont dans
Netlify (Site configuration → Environment variables) et GitHub (Settings → Secrets and
variables → Actions).

## Hébergement

- **Netlify**, projet « passeist », domaine passeist.com. Chaque push sur `main` redéploie.
- Construction : plugin `netlify/plugins/generate-product-pages` (fiches produit,
  `sitemap.xml`, `sitemap-sold.xml`, `feed.xml`, `feed-pinterest.xml`,
  `data/product-slugs.json`, pages Auteurs intégrées au site, carrousels Auteurs).
- `_redirects` : anciennes adresses (`.shtml` Vestiaire → fonction `legacy`, `/product/*` →
  fonction `product-canon`, anciens auteurs), routes du site.
- `_headers` : sécurité, et `noindex` sur les petites photos (sm/md) pour Google Images.

## Fonctions Netlify (`netlify/functions/`)

| Fonction | Rôle |
|---|---|
| account | comptes clients (code par e-mail, Face ID, favoris, alertes, newsletter, données) |
| account-cleanup | planifiée chaque semaine : ménage des sessions, codes et vieux comptes |
| alerts / alerts-send | alertes « nouvelles pièces » ; envoi chaque heure |
| chat | messagerie du site (clients ↔ Tom) |
| chat-mail | chaque minute : un seul e-mail pour plusieurs réponses rapprochées de Tom (règles : lib/chat-mail.js) |
| orders, tracking-send, boxtal-order | messagerie de Tom : suivi des ventes, envoi d'un suivi, bordereau Boxtal |
| client-notice | messagerie de Tom, « Prévenir le client » : mail au client (livraison ratée, colis à retirer, retour) |
| boxtal-webhook, relay-points | Boxtal : notifications d'envoi, points relais du panier |
| create-checkout-session | paiement Stripe du panier (frais de port, pays) |
| stripe-webhook | après paiement : e-mail de commande, pièce passée en vendu (`GITHUB_TOKEN`) |
| sold-ids | liste des pièces vendues sur le site, lue au chargement |
| newsletter, newsletter-preview, newsletter-send | inscription ; aperçu à Tom ; passage hebdomadaire |
| push, push-weekly | notifications du site |
| promo | codes à usage unique de la messagerie (Tom : aucune promo publique) |
| legacy, product-canon | redirections 301 des anciennes adresses |
| img-proxy | proxy d'images |
| sync-vestiaire-trigger | planifiée 18h et 19h UTC : lance l'import Vestiaire à 20h Paris |

Planifications (`netlify.toml`) : newsletter-send dimanche 15h UTC ; alerts-send chaque heure ;
account-cleanup chaque semaine ; sync-vestiaire-trigger `0 18,19 * * *`.

Variables Netlify utilisées (noms) : `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`,
`GITHUB_TOKEN` (fine-grained, dépôt passeist-site, « Contents : Read and write » ; renouvelée
le 2026-12-06, expire dans un an : la renouveler avant, sinon l'import de 20h et la bascule
vendu après paiement s'arrêtent, cf. e-mail « Import Vestiaire de 20h non lancé »),
`GITHUB_REPO`, `BREVO_API_KEY`, `BREVO_LIST_FR`, `BREVO_LIST_EN`, `NEWSLETTER_FROM`,
`NEWSLETTER_PREVIEW_TO`, `NEWSLETTER_MIN`, `NEWSLETTER_AUTO`, `CHAT_ADMIN_KEY`,
`ORDER_NOTIFY_EMAIL`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VINTED_URL`, `BOXTAL_*`
(clés, webhook, offres, expéditeur, mode test/réel). Données : Netlify Blobs (comptes,
conversations `passeist-chat`, vendus `passeist-sold`, alertes).

## GitHub Actions (`.github/workflows/`)

| Workflow | Quand | Rôle |
|---|---|---|
| sync-vestiaire | 20h Paris via Netlify ; filet GitHub 19:23, 20:23, 22:47 UTC (lance sauf import réussi depuis 12 h) ; à la main | bascules vendu (vérifiées une par une, RULES.md R0), import des nouvelles pièces, traductions, liens Vinted (dimanche), `products.json`, commit sur `main` |
| import-missing-photos | 4 fois par jour | rapatrie les photos encore servies par Vestiaire |
| daily-digest | 20h UTC | récapitulatif du jour par e-mail |
| fix-prices, translate-selftest | à la main | corrections de prix ; essai de traduction |

Secrets GitHub (noms) : `APIFY_API_KEY`, `SCRAPINGBEE_API_KEY`, `GMAIL_USER`,
`GMAIL_APP_PASSWORD`, `DIGEST_RECIPIENT` (+ `GITHUB_TOKEN` fourni par GitHub).
Le cron GitHub part souvent avec plusieurs heures de retard et en saute parfois : ne jamais
compter sur lui pour une heure précise.

## Outils (`tools/`)

- `check_layout.js` : contrôle de mise en page (voir CLAUDE.md).
- `site_tests.js` : tests avant mise en ligne (fonctions qui se chargent, frais de port et pays
  identiques site / paiement, prix identiques site / paiement, panier FR/BE/US, tri par prix,
  recherche « Réf. VC », changement de photo d'une fiche, erreurs JavaScript).
- `synchro_vestiaire.py`, `import_vestiaire.py`, `brand_detector.py`, `export_products.py`,
  `vinted_match.py` : import et rapprochements.
- Session cloud neuve : `npm install` avant de charger les fonctions ; pour construire en local,
  copier le dépôt sans `img/` (lien symbolique vers `img/`) puis lancer `onPostBuild` du plugin
  avec `PUBLISH_DIR` = la copie.
