# passéist (passeist.com)

## Photos : règles figées

Les règles d'affichage et d'import des photos produits (format des sources
Vestiaire, photo 1 en 3:4 contain jamais recadrée, cartes des grilles = photo 1
de la fiche, photos 2+ en cover 3:4 avec `scale: 1.01`, interdiction du rognage
canvas, grilles et espacements) sont décrites dans **[PHOTOS.md](PHOTOS.md)**.

Elles ont été validées par Tom : **ne pas les modifier sans son accord
explicite**. Les règles CSS concernées dans `index.html` portent le commentaire
`REGLE FIGEE par Tom, voir PHOTOS.md`.

## Mise en page : vérification obligatoire

Après **tout** changement visuel (site, chat, panier, fiches), et avant de le montrer à Tom ou de
le mettre en ligne : `python3 -m http.server 8765 &` puis `node tools/check_layout.js`.
Pendant le travail, `node tools/check_layout.js --only accueil` (écrans touchés seulement, ~15 s) ;
le contrôle complet (~2 min, en parallèle) reste obligatoire avant de montrer ou de mettre en ligne.
Il contrôle accueil, boutique, fiche, panier et chat, en FR et EN, à 360, 393, 430 et 1440 px :
débordements, chevauchements, textes coupés, blocs mal centrés, erreurs JavaScript. Tout
problème signalé se corrige avant de présenter le travail. Demande de Tom (2026-11-18) :
« il faut que tu vérifies la mise en page en permanence dès qu'on fait un changement ».

## Travailler avec Tom

Tom écrit en français, souvent vite. Réponses courtes, en mots simples, sans jargon.
Il veut qu'on remarque soi-même ce qui « coule de source » (alignements, espacements,
couleurs à homogénéiser sur tout le site) et qu'on propose des améliorations sans attendre.
Quand il dit « fais le meilleur truc », on décide et on fait, sans lui poser de questions.

- **Mise en ligne** : jamais de push sur `main` sans un « push » explicite de Tom pour ce
  lot de changements. Commit et push sur la branche de travail : toujours permis.
  Avant chaque mise en ligne : fusionner `origin/main`, charger chaque fonction
  (`node -e "require('./netlify/functions/X.js')"`, `npm install` si la machine est neuve),
  construire, `node tools/site_tests.js` (port, prix, panier, tri, recherche, photos ; doit finir
  par « pas d'erreur »), contrôle de mise en page complet (voir plus haut) pour tout changement visuel,
  puis vérifier que `origin/main` = `HEAD`.
- **Aperçu avant tout** : montrer une capture (téléphone 393 px, et ordinateur si utile)
  avant de proposer de mettre en ligne.
- **Secrets** : ne jamais écrire ni répéter une clé (Stripe, Brevo, GitHub, Boxtal,
  ScrapingBee, CHAT_ADMIN_KEY, secrets de webhook). Ne jamais demander à Tom de coller une
  clé dans la discussion. Jamais l'IBAN de Tom, nulle part. Aucune donnée personnelle dans le
  dépôt (il est public). Retirer les données EXIF des photos ajoutées.

## Règles du site (validées par Tom)

- **Style** : pas de look « IA / modèle » : pas d'étiquettes en capitales espacées en police
  mono, pas de flèches décoratives (→ ←), pas de ✓, pas de slogans. Pas d'animation
  d'apparition ni de fondu.
- **Couleurs** : un seul bleu clair, celui du point du logo `#5a7593` (pastilles, liens
  d'accent, compte, messagerie) ; survol des boutons `#738ba8`. Un seul bleu nuit `#1C2230`
  (dégradés de panneaux vers `rgba(40,48,66,…)`). Les panneaux (panier, chat, contact,
  fenêtre de l'app) sont bleu nuit, texte crème `#f4f1ec`. Thème clair : `assets/theme.js`
  convertit `#f4f1ec` en bleu nuit ; écrire `#f5f2ed` pour garder un crème.
- **Boutons** : même taille partout (140 × 36 px, 34 px pour les boutons clairs) ; titres
  de section de l'accueil à la même taille ; espacements de l'accueil à 40 px.
- **Textes** : jamais de nom de transporteur ; jamais le mot « Vinted » sur une fiche ;
  pas de « vintage » dans les compteurs de pièces ; pas de tailles sur la page compte.
- **Commerce** : aucune remise, aucune promo. Ne jamais aider à masquer de la TVA européenne
  non facturée.
- **Photos** : voir PHOTOS.md (règles figées). Les adresses des images xl d'une pièce ne
  doivent jamais changer.
- **Vinted ↔ site** : rapprochement par les descriptions uniquement.
- **Auteurs** : noms en casse normale (« Yohji Yamamoto », « 45RPM / 45R »). Jun et Jun Men
  ne font qu'un auteur, « Jun », page `/marques/jun`. Vérifier chaque fait des biographies
  avec une source ; en cas de doute, retirer plutôt qu'inventer.

## Fonctionnement à connaître

- **Import Vestiaire** (`.github/workflows/sync-vestiaire.yml`) : lancé à 20h Paris par la
  fonction Netlify `sync-vestiaire-trigger` (clé `GITHUB_TOKEN` de Netlify, droit
  « Contents : Read and write »). Le cron GitHub (plusieurs créneaux le soir, souvent en
  retard de plusieurs heures) n'est qu'un filet : il lance l'import sauf si un import a
  réussi dans les 12 dernières heures. Si le lancement de 20h échoue, Tom reçoit un e-mail.
  Lancement à la main : `gh api -X POST repos/passeist-site/passeist-site/actions/workflows/sync-vestiaire.yml/dispatches -f ref=main`.
- **Références (vocabulaire de Tom)** : sur chaque fiche, en petit, deux références
  cliquables (clic = copie) pour son usage interne :
  « Réf. VC 73092053 » = numéro de la pièce, le même que l'annonce Vestiaire Collective ;
  « Réf. V 1234567890 » = la **ref Vinted**, numéro de l'annonce Vinted de la même pièce.
  La ref Vinted vient du registre `data/vinted-links.json` (numéro du site → numéro Vinted),
  rempli chaque soir par l'import en rapprochant les descriptions (`tools/vinted_match.py`,
  `tools/export_products.py`) ; une fois trouvée, elle n'est plus recalculée, sauf si la
  description ne correspond plus. Coller un lien ou un numéro Vinted ou Vestiaire dans la
  recherche du site ouvre directement la pièce. Le mot « Vinted » n'apparaît jamais aux clients.
  « Réf. modèle » = référence lue sur l'étiquette (Yohji, Issey), `data/style-refs.json`.
- **Pièce payée sur le site** : `stripe-webhook.js` la passe en vendu (même `GITHUB_TOKEN`).
- **SEO** : suivi chiffré Search Console dans JOURNAL.md (ajouter une ligne à chaque export,
  même si rien n'a bougé ; comparer honnêtement au lieu d'inventer une nouvelle théorie).
  Pièces vendues (décision de Tom, 2026-12-09) : pages indexables, nom unique, **sans fiche produit
  JSON-LD** (pas de carte « Non disponible »), photos gardées dans Google Images ; listées avec leurs
  photos dans `sitemap-sold.xml`. Le nom unique de chaque pièce (champ `sn` du catalogue) sert aussi
  au code du navigateur (`updateSEO` dans index.html) : ne jamais y remettre un nom générique
  « Marque, Type », c'était la cause des photos mélangées dans Google Images.
- **Newsletter** : comment composer et envoyer une édition : NEWSLETTER.md.
- **Où tourne quoi** (fonctions Netlify, workflows GitHub, noms des clés et secrets) : INFRA.md.
- **Autres règles techniques** issues d'incidents : RULES.md. Historique des décisions :
  JOURNAL.md (tenir à jour à chaque changement : la prochaine session ne connaît que le dépôt).
