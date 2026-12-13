# Newsletter passéist : comment la faire

Une « édition » = une newsletter composée avec Tom (sélection de pièces en parties à thème),
envoyée par Tom lui-même depuis sa messagerie. Plus d'envoi automatique (Tom, nov. 2026).
Historique des éditions : JOURNAL.md (8/11, 15/11…).

## Comment ça marche

- Abonnés : listes Brevo FR et EN (`BREVO_LIST_FR`, `BREVO_LIST_EN`). Inscription par le site
  (`newsletter.js`), le compte client (bouton S'abonner / Se désabonner) et les acheteurs.
- L'édition de la semaine = le fichier `netlify/functions/newsletter-edition.json`.
  Brouillons et anciennes éditions : `tools/newsletter-drafts/` (`edition-AAAA-MM-JJ.json`).
- Mise en page : `editionHtml()` dans `netlify/functions/newsletter-send.js` (FR et EN).
- `newsletter-send.js` passe chaque dimanche (netlify.toml) mais n'envoie rien tout seul : il garde
  la clé Brevo active et ajoute les abonnés. L'envoi se fait au bouton (ci-dessous).

## Étapes pour une nouvelle édition

1. **Choisir les pièces avec Tom** : pièces en vente seulement (une pièce vendue est retirée
   automatiquement de la vitrine). 3 ou 4 parties à thème (ex. « Pièce de défilé », « Pour
   l'hiver », « Motif pied-de-poule », un nouvel auteur). Textes courts, ton passéist, faits
   vérifiés ; FR et EN pour chaque texte.
2. **Écrire le fichier** `tools/newsletter-drafts/edition-AAAA-MM-JJ.json`, puis le copier vers
   `netlify/functions/newsletter-edition.json`. Partir de la dernière édition comme modèle.
   - `date` : date d'envoi (AAAA-MM-JJ). `subject` {fr,en} : « Nouveautés : » + les maisons.
     `preheader`, `intro`, `introList` (sommaire), `cover` (photo d'ouverture), `numbered`
     (parties numérotées comme le sommaire).
   - `sections[]` : `title`, `lead` (texte sous le titre), `text`, `items[]` (pièces : `id`,
     `name`, et au besoin `scale` pour réduire une pièce dans sa paire, `big`, `w`), `hero`,
     `photos` / `caption` (photos de défilé), `look` + `parts` (collage découpé en morceaux
     cliquables), `more` (lien « Voir les pièces … »).
3. **Contrôler avant de montrer** : rendre l'édition en FR et EN à 3 largeurs (téléphone,
   tablette, ordinateur) : pas de chevauchement, toutes les photos chargées, tous les liens
   vers de vraies fiches en vente : `python3 -m http.server 8765 &` puis
   `node tools/newsletter_check.js` (doit finir par « pas d'erreur » ; captures dans
   /tmp/newsletter-check/). Envoyer une capture à Tom.
   Photos d'ouverture (`nl-cover-<id>.webp`, 300 × 400) : photo 1 de la pièce, détourée du blanc,
   posée au centre sur fond blanc.
4. **Mettre en ligne** le fichier (« push » de Tom, procédure de CLAUDE.md).
5. **Tom envoie lui-même**, dans sa messagerie (passeist.com/messagerie) :
   « Aperçu et e-mail de test » d'abord, puis **« Envoyer maintenant »** (confirmation avec le
   nombre de contacts FR/EN). Une même édition ne part jamais deux fois.
   « Envoyer à une personne » : pour un inscrit arrivé après l'envoi.
6. **Noter dans JOURNAL.md** : date, parties, nombre de pièces.

## À ne pas faire

- Pas de promo, pas de remise, pas de compte à rebours ; jamais le mot « Vinted » ; aucun nom
  de transporteur.
- Ne jamais envoyer à la place de Tom : c'est toujours lui qui clique « Envoyer maintenant ».
- Pas de pièce vendue, pas de lien vers Vestiaire.
