/* Version claire (Tom, 2026-11-09 au soir) : fond gris très clair #eeeeee et
   pièces qui « flottent » (le blanc des photos prend la teinte de la page grâce à
   mix-blend-mode: multiply, sans détourage). Une seule version pour tous. Si ça
   ne va pas, on repasse au bleu nuit : retirer <script src="/assets/theme.js">.
   On inverse les couleurs des feuilles de style (bleu nuit → gris clair, crème →
   bleu nuit), puis on ajoute les réglages propres au clair. À charger dans <head>,
   APRÈS les feuilles de style. */
(function () {
  function swap(t) {
    return t
      .replace(/#f4f1ec/gi, '@@C@@').replace(/244,\s*241,\s*236/g, '@@CR@@')
      .replace(/#1c2230/gi, '#eeeeee').replace(/28,\s*34,\s*48/g, '238,238,238')
      .replace(/#131826|#262d3c|#313847/gi, '#e6e6e6')
      .replace(/#f2eee8/gi, '#3b4152').replace(/#d4d1cb/gi, '#7a7e88').replace(/#d6d2cc/gi, '#3b4152').replace(/#a8a6a1/gi, '#7a7e88')
      .replace(/@@C@@/g, '#1C2230').replace(/@@CR@@/g, '28,34,48');
  }
  var sheets = Array.prototype.slice.call(document.styleSheets);
  sheets.forEach(function (sh) {
    var node = sh.ownerNode, css = '';
    if (!node) return;
    if (node.tagName === 'STYLE') { node.textContent = swap(node.textContent); return; }
    try { css = Array.prototype.map.call(sh.cssRules, function (r) { return r.cssText; }).join('\n'); }
    catch (e) { return; }   // feuille d'un autre site (polices) : rien à inverser
    var st = document.createElement('style');
    st.textContent = swap(css);
    node.parentNode.insertBefore(st, node.nextSibling);
    sh.disabled = true;
  });
  var N = '#1C2230', C = '#f4f1ec';
  var extra = document.createElement('style');
  extra.id = 'theme-blanc';
  extra.textContent =
    ':root{--bg:#eeeeee;--bg-deep:#e6e6e6;--bg-soft:#ebebeb;--bg-highlight:#e2e2e2;--ink:' + N + ';--text:' + N + ';--text-dim:#3b4152;--text-mute:#7a7e88;--text-ghost:#b4b6bb;--line:rgba(28,34,48,.14);--line-strong:rgba(28,34,48,.35);--line-ghost:rgba(28,34,48,.06)}' +
    'html,body{background:#eeeeee!important;color:' + N + '}' +
    /* Pièces qui flottent : le fond blanc des photos prend le gris de la page */
    '.product-img,.product-img::before{background:#eeeeee!important}.product-img img{mix-blend-mode:multiply}' +
    /* Barre de filtres (mobile) : barre transparente, on voit défiler les pièces
       autour ; seuls les boutons sont opaques (Tom). */
    '@media (max-width:900px){.filter-bar{background:transparent!important;-webkit-backdrop-filter:none!important;backdrop-filter:none!important;box-shadow:none!important}' +
    '.filter-bar.searching .filter-search-inline{background:#f7f7f7!important}' +
    /* Liquid Glass (Tom) : boutons de filtres et barre panier en verre dépoli, les pièces passent floues derrière */
    '.filter-mobile-toggle,.filter-search-btn{background:rgba(250,250,250,.96)!important;-webkit-backdrop-filter:blur(20px) saturate(160%)!important;backdrop-filter:blur(20px) saturate(160%)!important;border:0!important;box-shadow:0 6px 18px -10px rgba(28,34,48,.3)!important}' +
    '.buy-bar{background:rgba(238,238,238,.55)!important;-webkit-backdrop-filter:blur(18px) saturate(160%)!important;backdrop-filter:blur(18px) saturate(160%)!important;box-shadow:inset 0 1px 0 rgba(255,255,255,.9),0 -8px 24px -12px rgba(28,34,48,.3)!important}.buy-bar::before{display:none!important}' +
    '.buy-bar-icon,.buy-bar .buy-bar-icon.fav-btn{background:rgba(255,255,255,.5)!important;box-shadow:inset 0 1px 0 #fff,0 4px 10px -4px rgba(28,34,48,.25)!important}}' +
    /* Menu mobile en bleu nuit vitré, comme l'en-tête (Tom) */
    '@media (max-width:900px){.mobile-nav{background:linear-gradient(90deg,rgba(28,34,48,.96) 0%,rgba(28,34,48,.86) 55%,rgba(28,34,48,.7) 100%)!important;border-right:0!important}' +
    '.mobile-nav,.mobile-nav a,.mobile-nav button,.mobile-nav .mobile-nav-sub,.mobile-nav span{color:' + C + '!important}' +
    '.mobile-nav svg{stroke:' + C + '!important}.mobile-nav-foot{border-top-color:rgba(244,241,236,.22)!important}' +
    '.mobile-nav .mobile-nav-lang{border-color:rgba(244,241,236,.35)!important}}' +
    /* « Parcourir la boutique » (favoris vides) : même bouton bleu nuit qu'Explorer (Tom) */
    '.empty-state .btn{background:' + N + '!important;color:' + C + '!important;border-color:' + N + '!important;box-shadow:0 10px 22px -10px rgba(28,34,48,.45)!important}' +
    /* Panneau des filtres et panier : bleu nuit vitré comme le menu, textes crème (Tom) */
    '.filter-sheet{background:linear-gradient(0deg,rgba(28,34,48,.97) 0%,rgba(28,34,48,.9) 55%,rgba(28,34,48,.8) 100%)!important}' +
    '.cart-panel{background:linear-gradient(270deg,rgba(28,34,48,.97) 0%,rgba(28,34,48,.88) 55%,rgba(28,34,48,.74) 100%)!important}' +
    '.filter-sheet,.filter-sheet *,.cart-panel,.cart-panel *{color:' + C + '!important;border-color:rgba(244,241,236,.25)!important}' +
    '.filter-sheet svg,.cart-panel svg{stroke:' + C + '!important}' +
    '.filter-sheet input::placeholder{color:rgba(244,241,236,.55)!important}.filter-sheet .filter-label{color:rgba(244,241,236,.6)!important}' +
    '.filter-sheet select,.filter-sheet input,.filter-sheet .filter-select{background:rgba(244,241,236,.07)!important}.filter-sheet option{color:' + N + '!important}' +
    '.filter-sheet .filter-sheet-apply,.cart-panel .btn-primary,.cart-panel .cart-checkout{background:' + C + '!important;color:' + N + '!important}.filter-sheet .filter-sheet-apply *,.cart-panel .btn-primary *{color:' + N + '!important}' +
    '.cart-panel .cart-close,.cart-panel [class*=close]{background:rgba(244,241,236,.1)!important}' +
    /* Fenêtre de discussion : bleu nuit vitré comme le panier et les filtres (Tom) */
    '#chat-overlay .chat-box{background:linear-gradient(160deg,rgba(40,48,66,.96) 0%,rgba(28,34,48,.92) 100%)!important}' +
    '#chat-overlay .chat-box,#chat-overlay .chat-title,#chat-overlay .chat-who,#chat-overlay .chat-start-txt,#chat-overlay .checkout-close,#chat-overlay .chat-msg.note{color:' + C + '!important}' +
    '#chat-overlay .chat-who,#chat-overlay .chat-msg.note{opacity:.65}' +
    '#chat-overlay .chat-msg.client{background:' + C + '!important;color:' + N + '!important}' +
    '#chat-overlay .chat-msg.passeist{background:#5a7593!important;color:' + C + '!important}' +
    '#chat-overlay input,#chat-overlay textarea{background:rgba(244,241,236,.08)!important;color:' + C + '!important;border-color:rgba(244,241,236,.25)!important}' +
    '#chat-overlay input::placeholder,#chat-overlay textarea::placeholder{color:rgba(244,241,236,.5)!important}' +
    '#chat-overlay button[type=submit]{background:' + C + '!important;color:' + N + '!important}#chat-overlay button[type=submit] svg{stroke:' + N + '!important;fill:' + N + '!important}' +
    '#chat-overlay .checkout-close{background:rgba(244,241,236,.1)!important}' +
    /* Boutons « Ajouter au panier » : pas de reflet blanc en haut (trop marqué sur le bleu nuit), survol bleu nuit plus clair (Tom) */
    '.detail-actions .btn-primary,.buy-bar-cta{box-shadow:inset 0 1px 0 rgba(255,255,255,.12),0 12px 24px -10px rgba(28,34,48,.45)!important}' +
    '.detail-actions .btn-primary:hover{background:#2c3446!important;border-color:#2c3446!important;color:' + C + '!important}' +
    /* Pages auteurs : rouleau « Notre sélection » comme les rouleaux des fiches
       (pièces qui flottent sur le gris, prix sans étiquette), bouton bleu nuit (Tom) */
    '.bc-img{background:#eeeeee!important;box-shadow:none!important}.bc-img img{mix-blend-mode:multiply}' +
    '.bc-brand,.bc-brand-name{color:' + N + '!important;font-weight:800!important}' +
    '.bc-price{background:none!important;clip-path:none!important;padding:0!important;color:' + N + '!important;font-size:12px!important;font-weight:800!important}' +
    '.bc-name{color:#3b4152!important}.bc-meta{color:#7a7e88!important;border-top-color:rgba(28,34,48,.14)!important}' +
    '.cta-shop a,#auteur-page .cta-shop a{background:' + N + '!important;color:' + C + '!important;box-shadow:0 10px 22px -10px rgba(28,34,48,.45)!important}' +
    '.cta-shop a *,.cta-shop a::after,#auteur-page .cta-shop a *{color:' + C + '!important}.cta-shop a:hover,#auteur-page .cta-shop a:hover{background:#2c3446!important}' +
    /* Accueil ordinateur : photos du carrousel 25 % plus grandes, moins de vide sous Explorer (Tom) */
    '@media (min-width:901px){.hero{padding-bottom:calc(var(--hero-card-h,393px)*1.25 + 110px)!important}.hero-marquee{height:calc(var(--hero-card-h,393px)*1.25 + 12px)!important;bottom:60px!important}}' +
    /* Petite fenêtre « Ajouté au panier » : bleu nuit vitré comme le panier ; bouton « Ajouté » texte crème (Tom) */
    '.cart-toast{background:linear-gradient(160deg,rgba(40,48,66,.96),rgba(28,34,48,.93))!important;box-shadow:inset 0 0 0 1px rgba(244,241,236,.08),0 18px 40px -12px rgba(28,34,48,.5)!important}' +
    '.cart-toast-txt strong{color:' + C + '!important}.cart-toast-txt span{color:rgba(244,241,236,.7)!important}' +
    '.cart-toast-btn{background:' + C + '!important;color:' + N + '!important}' +
    '.btn.is-added,.buy-bar-cta.is-added{color:' + C + '!important}' +
    /* Page Contact : encart « Discuter avec nous » en bleu nuit comme les autres panneaux (Tom) */
    /* App (fenêtre d'aide et bandeau) : panneau bleu nuit comme le panier et le chat (Tom, déc. 2026) */
    '.app-guide-card,.install-hint{background:linear-gradient(160deg,rgba(40,48,66,.97),rgba(28,34,48,.95))!important;box-shadow:inset 0 0 0 1px rgba(244,241,236,.08),0 18px 40px -12px rgba(28,34,48,.5)!important}' +
    '.app-guide-card,.app-guide-title,.app-guide-steps b,.app-guide-steps svg,.install-hint-txt strong,.install-hint-x{color:' + C + '!important}' +
    '.app-guide-lead,.app-guide-steps li,.install-hint-txt{color:rgba(244,241,236,.75)!important}' +
    '.app-guide-steps li{background:rgba(244,241,236,.06)!important}' +
    '.app-guide-n,.install-hint-go{background:' + C + '!important;color:' + N + '!important}' +
    '.install-hint-x{background:rgba(244,241,236,.1)!important}' +
    '.contact-card{background:linear-gradient(160deg,rgba(40,48,66,.97),rgba(28,34,48,.94))!important;box-shadow:0 18px 40px -16px rgba(28,34,48,.45)!important}' +
    '.contact-card,.contact-card *{color:' + C + '!important}.contact-card-lead{color:rgba(244,241,236,.8)!important}' +
    '.contact-chat-btn{background:' + C + '!important;color:' + N + '!important}.contact-chat-btn *{color:' + N + '!important;stroke:' + N + '!important}.contact-chat-btn:hover{background:#fff!important}' +
    /* Pied de page de la même hauteur que l'en-tête (64 px ordinateur, ~54 px téléphone, Tom) */
    '@media (min-width:901px){.footer{padding:0 40px!important;min-height:64px;box-sizing:border-box}}' +
    '@media (max-width:900px){.footer,body[data-page="home"] .footer{font-size:9.5px!important;gap:3px!important;padding:11px 12px calc(11px + env(safe-area-inset-bottom))!important;line-height:1.35}.footer-nav{gap:10px!important;justify-content:center;flex-wrap:nowrap!important;white-space:nowrap}}' +
    /* Bandeau « VENDU » en bleu nuit, texte crème (Tom) */
    '.sold-stamp,.sold-badge{background:' + N + '!important;color:' + C + '!important;border:0!important;box-shadow:none!important;outline:0!important;mix-blend-mode:normal!important}' +
    /* Recherche du panneau des filtres : un seul fond sur toute la bande (Tom) */
    '.filter-sheet .filter-search-box{background:rgba(244,241,236,.07)!important}.filter-sheet .filter-search-box input,.filter-sheet .filter-search-box .filter-input{background:transparent!important}' +
    /* Boutique / Vendu (téléphone) : la barre de filtres colle à l'en-tête dès l'arrivée,
       même écart qu'en défilant ; tout remonte un peu (Tom) */
    '@media (max-width:900px){.shop .main,.archive .main{padding-top:0!important;margin-top:var(--topbar-h-mobile,54px)!important}}' +
    /* Favoris vides : cœur en bleu nuit au lieu du gris délavé (Tom) */
    '.empty-state .empty-icon{color:' + N + '!important;opacity:1!important}.empty-state .empty-icon svg{stroke:' + N + '!important}' +
    /* Recherche du panneau des filtres : texte d'invite plus clair, loupe plus grande et plus épaisse (Tom) */
    '.filter-sheet .filter-search-box input::placeholder,.filter-sheet .filter-input::placeholder{color:rgba(244,241,236,.85)!important;opacity:1!important}' +
    '.filter-sheet .filter-search-box svg{width:21px!important;height:21px!important;stroke-width:2.2!important;opacity:1!important}' +
    /* « Créer votre alerte » à égale distance (à l'œil) des filtres et des pièces : les photos
       ont déjà ~20 px de blanc en haut, donc pas de marge sous le lien (Tom) */
    '@media (max-width:900px){.alert-cta{margin-bottom:0!important;position:relative;z-index:2}.shop .grid{margin-top:6px!important}}' +
    /* Page Vendu (téléphone) : cartes sans ligne taille, donc écart réduit pour garder le même rythme que la boutique (Tom) */
    '@media (max-width:900px){body[data-page="archive"] .grid{row-gap:30px!important}}' +
    /* Pastille du panier au même endroit sur les pages Auteurs que sur le reste du site */
    '@media (max-width:900px){.topbar .topbar-icon .cart-count{top:4px!important;right:1px!important}}' +
    /* Carrousels (pages auteurs, sous les fiches) : pas de barre de défilement visible (Tom) */
    '.carousel,.recent-track,.similar-section,.similar-section *{scrollbar-width:none!important}' +
    '.carousel::-webkit-scrollbar,.recent-track::-webkit-scrollbar,.similar-section ::-webkit-scrollbar{display:none!important;width:0!important;height:0!important;background:transparent!important}' +
    /* Ordinateur : logo remonté de 4 px, il paraissait trop bas dans l'en-tête (Tom) */
    '@media (min-width:901px){.topbar .logo{position:relative;top:-4px}}' +
    /* Cartes vendues : étiquette « VENDU » droite en haut à droite au lieu du bandeau en biais,
       qui n'avait plus de coin où s'accrocher depuis que les pièces flottent (Tom, choix B) */
    '.product-img .sold-stamp,#detail .detail-gallery .sold-stamp{transform:none!important;top:10px!important;right:10px!important;left:auto!important;padding:3px 6px!important;border-radius:3px!important;font-size:7.5px!important;font-weight:600!important;letter-spacing:.18em!important;line-height:1.2!important;width:auto!important}' +
    /* Accueil, « les auteurs » : grandes marques plus serrées, moins de vide avant les autres (Tom) */
    '.hbs-headliners a{padding:4px 8px!important}.hbs-headliners{margin-bottom:16px!important}.hbs-eyebrow{margin-bottom:28px!important}' +
    /* Carrousel d'accueil mobile un peu plus grand (Tom, 2026-11-10) */
    '@media (max-width:900px){.hero-content{padding-top:35px!important}.hero-marquee{height:210px!important;margin:36px 0 26px!important}}' +
    /* Ouverture d'une fiche sans fondu : le fondu laissait voir la photo de la grille sous la
       fiche, d'où l'impression que la photo bouge (Tom, 2026-11-10). Pas de surbrillance au tap. */
    '.detail.open{animation:none!important}.product-card,.product-card *{-webkit-tap-highlight-color:transparent}' +
    /* Flèches des fiches (ordinateur) : chevron fin bleu nuit, sans fond (Tom, 2026-11-10, choix 2) */
    '.detail-gallery .main-arrow{width:44px!important;height:44px!important;background:none!important;border:0!important;box-shadow:none!important;color:' + N + '!important;mix-blend-mode:normal!important;opacity:.75!important}.detail-gallery .main-arrow:hover{background:none!important;opacity:1!important}' +
    /* Toujours visibles sur ordinateur (pas seulement au survol) ; pas sur téléphone, on y glisse (Tom) */
    /* Nom de l'auteur cliquable sur la fiche : même aspect, souligné au survol */
    '.d-brand-link{color:inherit!important;text-decoration:none!important}.d-brand-link:hover{text-decoration:underline!important;text-underline-offset:4px;text-decoration-thickness:1px}' +
    /* Mes favoris : titre centré, aligné sur le bloc du dessous (Tom, 2026-11-10) */
    'body[data-page="favorites"] .shop-header{text-align:center!important;justify-content:center!important;align-items:center!important}body[data-page="favorites"] .shop-header *{margin-left:auto;margin-right:auto}' +
    /* Téléphone : la photo 2 des cartes, préchargée, apparaissait sous la photo 1 (fond assombri)
       ou débordait de la carte : Safari iOS ne rognait pas toujours la photo décalée hors du cadre.
       Elle reste masquée tant qu'on n'a pas glissé, et le cadre rogne par clip-path (Tom, 2026-11-10). */
    '@media (hover:none){.grid .product-img{clip-path:inset(0 round 6px);isolation:isolate}.product-img .pz{border-radius:6px;clip-path:inset(0 round 6px)}.product-img:not(.show-2):not(.dragging) .product-img-secondary{visibility:hidden;transition:transform .42s cubic-bezier(.22,1,.36,1),visibility 0s linear .42s}.product-img.show-2 .product-img-secondary,.product-img.dragging .product-img-secondary{visibility:visible;transition:transform .42s cubic-bezier(.22,1,.36,1),visibility 0s}}' +
    /* Barre de filtres (téléphone) : même espace au-dessus (sous le bandeau) qu'entre elle et « Créer votre alerte » (Tom) */
    '@media (max-width:900px){.filter-bar{padding-top:14px!important;padding-bottom:8px!important;margin-bottom:0!important}.alert-cta{margin-top:0!important}}' +
    /* Page affichée d'un bloc (Tom, 2026-11-10 : « je vois plein de trucs arriver au fur et à
       mesure ») : plus d'apparitions en fondu décalées (titre, logo, slogan, bouton, cartes,
       changement de page, cartes au défilement). */
    '.hero-ink{animation:none!important}.hero-eyebrow,.hero-logo,.hero-sub,.hero-tagline,.hero-cta,.product-card,.grid .product-card,.page-enter{animation:none!important;opacity:1!important}' +
    /* Cloche d'alerte dans la barre de filtres : téléphone seulement */
    '.filter-alert-btn[hidden],.filter-reset-quick[hidden]{display:none!important}@media (min-width:901px){.filter-reset-quick{display:none!important}}@media (min-width:901px){.filter-alert-btn{display:none!important}}@media (max-width:900px){.filter-bar{gap:8px!important}}' +
    /* Fenêtre « Créez votre alerte » en bleu nuit comme les autres panneaux : le haut du dégradé
       était bleu nuit avec un texte bleu nuit, illisible (2026-11-10) */
    '.alert-card{background:' + N + '!important}' +
    '.alert-card .alert-title,.alert-card .alert-x,.alert-card .alert-summary,.alert-card .alert-done,.alert-card .alert-chip,.alert-card .alert-form input[type=email]{color:' + C + '!important}' +
    '.alert-card .alert-sub{color:rgba(244,241,236,.72)!important}.alert-card .alert-group-label,.alert-card .alert-legal,.alert-card .alert-chip.more{color:rgba(244,241,236,.55)!important}' +
    '.alert-card .alert-chip{border-color:rgba(244,241,236,.25)!important;background:rgba(244,241,236,.04)!important}.alert-card .alert-chip.on{background:' + C + '!important;color:' + N + '!important;border-color:' + C + '!important}' +
    '.alert-card .alert-summary{background:rgba(244,241,236,.07)!important}.alert-card .alert-form input[type=email]{border-color:rgba(244,241,236,.25)!important;background:rgba(244,241,236,.06)!important}.alert-card .alert-form input::placeholder{color:rgba(244,241,236,.45)!important}' +
    '.alert-card .alert-form button{background:' + C + '!important;color:' + N + '!important;border-color:' + C + '!important}' +
    /* 2e vue des cartes = photo 1 zoomée ×2,2 sur le centre de la pièce (Tom, 2026-11-11) */
    '.product-img .pz{position:absolute;inset:0;display:block;overflow:hidden;background:#eeeeee}.product-img .pz img{display:block;width:100%;height:100%;object-fit:contain;scale:2.2;transform-origin:var(--zx,50%) var(--zy,48%);mix-blend-mode:multiply}' +
    /* Deux petits points SOUS la photo (téléphone), jamais sur l'image : lisibles même sur la vue zoomée (Tom, 2026-11-11) */
    '.cd2{display:none}@media (hover:none){.cd2{display:flex;justify-content:center;gap:5px;height:5px;margin:4px 0 0}.cd2 i{width:5px;height:5px;border-radius:50%;background:rgba(28,34,48,.2);transition:background .3s}.cd2 i:first-child,.product-img.show-2+.cd2 i:last-child{background:' + N + '}.product-img.show-2+.cd2 i:first-child{background:rgba(28,34,48,.2)}.grid .cd2+.product-body{padding-top:6px!important}}' +
    /* VENDU de la fiche : même taille relative que sur les cartes (facteur --vk calculé en JS) */
    '#detail .detail-gallery .sold-stamp{top:calc(10px * var(--vk,1))!important;right:calc(10px * var(--vk,1))!important;font-size:calc(7.5px * var(--vk,1))!important;padding:calc(3px * var(--vk,1)) calc(6px * var(--vk,1))!important;border-radius:calc(3px * var(--vk,1))!important}' +
    /* Panier : choix point relais / domicile (France) */
    '.cart-ship-mode{margin:4px 0 14px;font-size:13px;color:' + C + '}.cart-ship-mode[hidden],.csm-relay[hidden],.csm-chosen[hidden],.csm-search[hidden]{display:none!important}' +
    '.csm-opts{display:flex;gap:18px;margin-bottom:10px}.csm-opts label{display:flex;align-items:center;gap:7px;cursor:pointer}.csm-opts input{accent-color:' + C + '}' +
    '.csm-search{display:flex;gap:8px}.csm-search input{flex:1;min-width:0;height:38px;padding:0 10px;border-radius:6px;border:1px solid rgba(244,241,236,.25);background:rgba(244,241,236,.06);color:' + C + ';font-size:16px}.csm-search input::placeholder{color:rgba(244,241,236,.45)}' +
    '.cart-panel .csm-search button,.cart-panel .csm-chosen button{height:38px;padding:0 14px;border-radius:6px;border:0;background:' + C + '!important;color:' + N + '!important;font-size:11px;font-weight:600;letter-spacing:.1em;text-transform:uppercase;cursor:pointer}' +
    '.csm-list{max-height:220px;overflow-y:auto;margin-top:8px;display:flex;flex-direction:column;gap:6px}.csm-pt,.csm-chosen{display:flex;flex-direction:column;align-items:flex-start;gap:2px;width:100%;text-align:left;padding:9px 11px;border-radius:6px;border:1px solid rgba(244,241,236,.18);background:rgba(244,241,236,.04);color:' + C + ';font:inherit;cursor:pointer}' +
    '.csm-pt span,.csm-chosen span{font-size:12px;opacity:.75}.csm-pt em,.csm-chosen em{font-size:11px;font-style:normal;opacity:.55}.csm-chosen{cursor:default;border-color:rgba(244,241,236,.4)}.cart-panel .csm-chosen button{align-self:flex-start;margin-top:6px;height:28px;font-size:10px;background:transparent!important;color:' + C + '!important;border:1px solid rgba(244,241,236,.35)!important}.csm-msg{font-size:12px;opacity:.7;margin:6px 0}' +
    /* « Vus récemment » (téléphone) : bandeau moins haut (moins d'espaces vides ; photos à la taille de celles du carrousel du haut : 210 px de haut, 157,5 de large) et
       défilement fluide (sans aimantation ni effets lourds sur les cartes) (Tom, 2026-11-12) */
    '@media (max-width:900px){.recent-section{padding-top:16px!important;padding-bottom:4px!important}.recent-section .similar-title{margin-bottom:4px!important}.recent-track{padding-bottom:10px!important;scroll-snap-type:none!important;overscroll-behavior-x:contain}.recent-track .similar-card{flex:0 0 157.5px!important}.recent-track .product-img,.recent-track .similar-card{clip-path:none!important;isolation:auto!important;touch-action:pan-x pan-y!important}.recent-track .product-body{padding-top:6px!important}}' +
    /* Accueil harmonisé (Tom, 2026-11-12) : titres de section comme « les auteurs », rangées de pièces
       comme le carrousel (photo 157,5 × 210 + marque en petit), même fond que la page, newsletter en bas */
    '.home-arrivals{display:none}body[data-page="home"] .home-arrivals{display:block;padding:8px 0 36px;text-align:center}' +
    '.ha-title,body[data-page="home"] #recent .similar-title{font-family:Inter,"Helvetica Neue",Helvetica,Arial,sans-serif!important;font-size:32px!important;font-weight:300!important;font-style:italic!important;letter-spacing:-.02em!important;text-transform:none!important;color:' + N + '!important;text-align:center!important;margin:0 0 18px!important}' +
    '.ha-track{overflow:hidden;padding:0 0 6px;margin-bottom:24px;touch-action:pan-y}.ha-belt{display:flex;gap:10px;width:max-content;will-change:transform}' +
    '.ha-card{flex:0 0 157.5px;display:block;text-decoration:none;color:inherit}.ha-img{width:157.5px;height:210px;background:#eeeeee;border-radius:6px;overflow:hidden}.ha-img img{width:100%;height:100%;object-fit:contain;mix-blend-mode:multiply;display:block}' +
    '.ha-brand,body[data-page="home"] #recent .brand-name{display:block;margin-top:8px;font-size:9.5px!important;font-weight:600!important;letter-spacing:.08em!important;text-transform:uppercase!important;color:' + N + '!important;text-align:center!important}' +
    'body[data-page="home"] #recent{background:transparent!important;border:0!important;box-shadow:none!important;padding-top:4px!important;padding-bottom:28px!important}body[data-page="home"] #recent .recent-track{gap:10px!important}body[data-page="home"] #recent .product-img,body[data-page="home"] #recent .product-img::before{background:#eeeeee!important;box-shadow:none!important}' +
    'body[data-page="home"] #recent .product-price-wrap,body[data-page="home"] #recent .product-name-row,body[data-page="home"] #recent .product-meta{display:none!important}body[data-page="home"] #recent .product-brand{justify-content:center!important;border:0!important}body[data-page="home"] #recent .product-body{padding-top:0!important}' +
    'body[data-page="home"] .nl{display:flex!important}' +
    /* Ordinateur : grille de 4 colonnes (8 pièces), alignée sur la boutique, sans défilement */
    '@media (min-width:901px){.ha-track{margin-bottom:36px;cursor:grab}.ha-belt{gap:32px}.ha-card{flex:0 0 calc(var(--hero-card-h,393px)*0.9375)}.ha-img{width:calc(var(--hero-card-h,393px)*0.9375);height:calc(var(--hero-card-h,393px)*1.25)}}' +
    /* Retour tactile (téléphone) : la carte ou le bouton touché s'enfonce à peine (Tom, 2026-11-12) */
    '@media (hover:none){.product-card,.ha-card,.btn,.hero-cta,.hbs-cta,.cart-checkout,.filter-mobile-toggle,.filter-search-btn{transition:transform .15s ease}.product-card:active,.ha-card:active{transform:scale(.98)}.btn:active,.hero-cta:active,.hbs-cta:active,.cart-checkout:active,.filter-mobile-toggle:active,.filter-search-btn:active{transform:scale(.96)}}' +
    /* Compteur sous le slogan et étiquette « nouveau » (Tom, 2026-11-12) */
    '.hero-tagline{margin-bottom:16px!important}.hero-count{margin:0 0 34px;min-height:14px;font-family:var(--font-mono),ui-monospace,monospace;font-size:10px;letter-spacing:.18em;text-transform:uppercase;color:#7a7e88;text-align:center}' +
    '.product-img.show-2 .new-stamp,.product-img.dragging .new-stamp{opacity:0}.product-img .new-stamp{transition:opacity .2s;position:absolute;top:10px;right:10px;z-index:3;padding:3px 6px;border-radius:3px;background:#5a7593;color:#f5f2ed;font-size:7.5px;font-weight:600;letter-spacing:.18em;line-height:1.2;pointer-events:none}' +
    /* Points photo 1 / photo 2 des cartes : point actif bleu du logo, l'autre gris (Tom) */
    '.card-dots i{background:rgba(28,34,48,.22)!important}.card-dots i:first-child,.product-img.show-2 .card-dots i:last-child{background:#5a7593!important}.product-img.show-2 .card-dots i:first-child{background:rgba(28,34,48,.22)!important}' +
    /* Ordinateur : au survol, la photo 1 s'efface pendant que la photo 2 apparaît.
       Avec multiply, la photo 2 se mélangeait à la photo 1 (superposition, Tom). */
    /* Ordinateur : plus de photo 2 au survol des cartes, ça cassait la page (Tom, 2026-11-10) */
    '@media (hover:hover) and (pointer:fine){.product-card .product-img-secondary,.product-card:hover .product-img-secondary{opacity:0!important;visibility:hidden!important}.product-card:hover .product-img .product-img-primary{opacity:1!important}}' +
    '.hero-marquee-card{background:#eeeeee!important}.hero-marquee-card img{mix-blend-mode:multiply}' +
    '#detail .detail-gallery .main-photo-wrap{background:#eeeeee!important}' +
    '#detail .detail-gallery .main-photo,#detail .detail-gallery .ribbon-ghost{background:transparent!important;mix-blend-mode:multiply}' +
    '#detail .detail-gallery .thumb{background:#eeeeee!important}#detail .detail-gallery .thumb img{mix-blend-mode:multiply}' +
    '.product-brand .brand-name,.hbs-headliners a,.product-price,#detail .detail-price{color:' + N + '!important}' +
    '.product-img,.hero-marquee-card{box-shadow:none!important}' +
    '#detail .detail-gallery .thumb.is-active{border-color:' + N + '!important}' +
    /* En-tête : un trait fin au lieu de l'ombre, qui salissait le haut des photos */
    /* En-tête gardé en bleu nuit (Tom) : la page claire est tenue en haut et en bas
       par notre bleu (en-tête / newsletter + pied de page). */
    '.topbar{background:' + N + '!important;box-shadow:0 10px 24px -14px rgba(0,0,0,.45)!important;border-bottom:0!important}' +
    '.topbar::after{background:linear-gradient(90deg,transparent 10%,rgba(244,241,236,.12) 28%,rgba(244,241,236,.55) 50%,rgba(244,241,236,.12) 72%,transparent 90%)!important}' +
    '.topbar .logo,.topbar-icon,.nav-toggle{color:' + C + '!important}.topbar-icon svg{stroke:' + C + '!important}' +
    '.nav-toggle span,.nav-toggle span::before,.nav-toggle span::after{background:' + C + '!important}' +
    '.topbar-icon .cart-count{color:' + N + '!important;background:' + C + '!important;box-shadow:0 0 0 2px ' + N + '!important}' +
    /* Menu ordinateur (Accueil, Boutique, Auteurs…) : crème sur l'en-tête bleu nuit, sinon invisible */
    '.topbar .lang-toggle{border-color:rgba(244,241,236,.35)!important}' +
    '.top-nav a,.top-nav a > span,.top-nav a.active > span,.topbar .lang-switch,.topbar .lang-switch *,.topbar .lang-toggle,.topbar .lang-toggle *{color:' + C + '!important}' +
    /* Notre bleu en bas de page : newsletter et pied de page en bleu nuit (relief, Tom) */
    '.nl{background:' + N + '!important;margin:0!important;padding-top:56px!important;padding-bottom:56px!important}' +
    '.nl .nl-card{background:transparent!important;box-shadow:none!important;border:0!important}' +
    '.nl,.nl .nl-title,.nl .nl-txt,.nl .nl-legal,.nl .nl-done,.nl a{color:' + C + '!important}' +
    '.nl .nl-legal,.nl .nl-txt{opacity:.75}' +
    '.nl .nl-form input{background:rgba(244,241,236,.08)!important;border:1px solid rgba(244,241,236,.28)!important;color:' + C + '!important}' +
    '.nl .nl-form input::placeholder{color:rgba(244,241,236,.55)!important}' +
    '.nl .nl-form button{background:' + C + '!important;color:' + N + '!important;box-shadow:none!important}' +
    '.footer{background:' + N + '!important;color:rgba(244,241,236,.65)!important;border-top:1px solid rgba(244,241,236,.12)!important}' +
    '.footer a,.footer span{color:rgba(244,241,236,.8)!important}' +
    /* Bandes gris très clair pour donner du relief aux sections secondaires */
    '.similar-section,.recent-section{background:#e6e6e6!important}' +
    /* Carrousels sous les fiches : les pièces flottent aussi sur la bande grise */
    '.similar-section .product-img,.recent-section .product-img,.similar-section .product-img::before,.recent-section .product-img::before{background:#e6e6e6!important;box-shadow:none!important}.similar-section .product-img img,.recent-section .product-img img{background:transparent!important;mix-blend-mode:multiply}' +
    /* Boutons (Explorer, Tout voir) : bleu nuit d'avant, pas le bleu du point (Tom) */
    '.hero-cta,.hbs-cta{background:' + N + '!important;color:' + C + '!important;box-shadow:0 10px 22px -10px rgba(28,34,48,.45)!important}' +
    '.hero-cta *,.hbs-cta *{color:' + C + '!important}' +
    '.hero-cta:hover,.hbs-cta:hover{background:#2c3446!important}' +
    /* Accueil moins chargé (Tom, 2026-11-17, version « unifiée ») : les trois boutons pareils, bleu nuit
       plein, sans ombre, plus compacts */
    '.hero-cta,.hbs-cta{box-shadow:none!important;height:36px!important;padding:0 18px!important;min-width:140px!important;box-sizing:border-box!important;justify-content:center!important;font-size:11px!important;font-weight:500!important;letter-spacing:.2em!important;border-radius:4px!important;gap:12px!important;transform:none}' +
    /* Grille boutique mobile : sans cadre autour des photos, 10 px entre colonnes
       collait les textes (prix de gauche contre la marque de droite). 24 px (Tom, 2026-11-09) */
    '@media (max-width:900px){.grid{column-gap:24px!important;row-gap:30px!important;margin-top:0!important}.grid .product-card:nth-child(5n) .product-img{aspect-ratio:1/1!important}.grid .product-card:nth-child(5n) .product-img-primary{padding-bottom:22px!important;box-sizing:border-box!important;object-fit:contain!important}body[data-page="favorites"] .grid .product-card:nth-child(5n) .product-img,body[data-page="archive"] .grid .product-card:nth-child(5n) .product-img{aspect-ratio:3/4!important}.grid .product-body{padding-top:10px!important}}' +
    /* Sans cadre, le texte doit coller à SA photo : texte à 2 px sous la photo, 72 px
       entre deux rangées ; et moins de vide entre « Créer votre alerte » et la grille (Tom). */
    /* Barre panier en bas des fiches : ombre légère sur fond blanc */
    '.buy-bar{box-shadow:0 -6px 18px -10px rgba(28,34,48,.25)!important}' +
    /* Bandeau cookies en bleu nuit, comme le pied de page */
    '.cookie-banner-card{background:' + N + '!important;color:' + C + '!important;border:0!important;box-shadow:0 12px 30px rgba(28,34,48,.25)!important}' +
    '.cookie-banner-card *{color:' + C + '!important}' +
    '.cookie-banner-actions button{background:transparent!important;border:1px solid rgba(244,241,236,.35)!important}' +
    '.cookie-banner-actions button:last-child,.cookie-banner-actions button:last-child *{background:' + C + '!important;color:' + N + '!important;border-color:' + C + '!important}' +
    /* Panneau « Filtres & tri » : dégradé bleu nuit comme le panier, choix en pastilles ;
       seul un vrai filtre est rempli (crème), « Tous… » choisi = simple contour (Tom, 2026-11-22) */
    '.filter-sheet .filter-sheet-header{border-color:rgba(244,241,236,.18)!important}.filter-sheet .filter-sheet-handle{background:rgba(244,241,236,.3)!important}' +
    '.filter-sheet .filter-search-box{border:1px solid rgba(244,241,236,.18)!important}' +
    '.filter-sheet select.fchips-src{display:none!important}' +
    '.filter-sheet .fchips{display:flex;flex-wrap:wrap;gap:8px;margin-top:6px}' +
    '.filter-sheet .fchip{display:inline-flex;align-items:center;gap:7px;min-height:36px;padding:7px 13px;border:1px solid rgba(244,241,236,.28)!important;border-radius:999px!important;background:transparent!important;font:inherit;font-size:13px;line-height:1.2;margin:0!important;cursor:pointer;-webkit-tap-highlight-color:transparent}' +
    '.filter-sheet .fchip-n{font-size:11px;color:rgba(244,241,236,.5)!important}' +
    '.filter-sheet .fchip.cur{border-color:' + C + '!important}' +
    '.filter-sheet .fchip.on{background:' + C + '!important;border-color:' + C + '!important}.filter-sheet .fchip.on,.filter-sheet .fchip.on *{color:' + N + '!important}.filter-sheet .fchip.on .fchip-n{color:rgba(28,34,48,.55)!important}' +
    '.filter-sheet .fchip-sw{width:12px;height:12px;border-radius:50%;border:1px solid rgba(244,241,236,.35);flex:none}' +
    '.filter-sheet .fchip-more{border-style:dashed!important}.filter-sheet .fchip[hidden]{display:none!important}.filter-sheet .fchip{padding:7px 11px!important;gap:6px!important}' +
    '.filter-sheet .filter-field{margin-bottom:18px!important}' +
    /* Titres de rubrique (Genre, Auteur…) plus lisibles : plus grands, plus clairs */
    '.filter-sheet .filter-field>.filter-label{font-size:12px!important;letter-spacing:.16em!important;color:rgba(244,241,236,.88)!important;font-weight:500!important;margin-bottom:6px!important}';
  document.head.appendChild(extra);
  document.documentElement.classList.add('theme-blanc');
  var m = document.querySelector('meta[name="theme-color"]'); if (m) m.setAttribute('content', N);
})();
