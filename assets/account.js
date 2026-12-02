/* Comptes clients passéist (Tom, déc. 2026).
   Connexion sans mot de passe (code par e-mail, puis Face ID / empreinte),
   favoris sur tous les appareils, discussion rattachée au compte, commandes et
   suivi, alertes « nouvelles pièces » de ses auteurs, tailles.
   Serveur : netlify/functions/account.js. Le compte reste facultatif. */
(function () {
  'use strict';
  var API = '/.netlify/functions/account';
  var LS_T = 'passeist_acct', LS_ME = 'passeist_acct_me';
  function en() { return window.__lang === 'en'; }
  function T(fr, e) { return en() ? e : fr; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function lsGet(k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } }
  function lsSet(k, v) { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch (e) {} }

  var token = lsGet(LS_T);
  var me = null; try { me = JSON.parse(lsGet(LS_ME) || 'null'); } catch (e) {}
  var orders = null, alerts = null, newsletter = null, nlOpt = false;

  function auth() { return token ? { Authorization: 'Bearer ' + token } : {}; }
  window.acctAuth = auth;
  window.acctEmail = function () { return token && me ? me.email : ''; };
  window.acctName = function () { return token && me ? (me.name || '') : ''; };
  window.acctLogged = function () { return !!token; };

  function api(action, body) {
    var o = { method: body ? 'POST' : 'GET', headers: Object.assign({ 'Content-Type': 'application/json' }, auth()) };
    if (body) o.body = JSON.stringify(body);
    return fetch(API + '?action=' + action, o).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) {
        if (r.status === 401 && token && action !== 'pk-login') { forget(); }
        d._status = r.status; return d;
      });
    });
  }
  function keepMe(m) { if (!m) return; me = m; lsSet(LS_ME, JSON.stringify(m)); paintEntry(); }
  function forget() { token = ''; me = null; orders = null; alerts = null; lsSet(LS_T, ''); lsSet(LS_ME, ''); paintEntry(); paintFavBar(); }

  // ───────────── Styles ─────────────
  var css = [
    '.acct-ov{position:fixed;inset:0;z-index:10050;background:rgba(19,24,38,.5);display:none;align-items:flex-end;justify-content:center}',
    '.acct-ov.open{display:flex}',
    '@media(min-width:701px){.acct-ov{align-items:center}}',
    '.acct-sheet{position:relative;width:100%;max-width:460px;max-height:92vh;overflow:auto;background:linear-gradient(180deg,#262D3C 0%,#1C2230 45%,#131826 100%);color:#f4f1ec;border-radius:18px 18px 0 0;padding:14px 22px calc(28px + env(safe-area-inset-bottom));font-family:var(--font-sans,Inter,sans-serif);font-weight:300;-webkit-font-smoothing:antialiased}',
    '@media(min-width:701px){.acct-sheet{border-radius:14px;padding:30px 32px 32px}}',
    '.acct-grab{width:38px;height:4px;border-radius:2px;background:rgba(244,241,236,.3);margin:0 auto 20px}',
    '@media(min-width:701px){.acct-grab{display:none}}',
    '.acct-x{position:absolute;right:12px;top:10px;width:40px;height:40px;border:0;background:none;color:#a8a6a1;font-size:18px;cursor:pointer}',
    '.acct-eb{font-family:var(--font-mono,monospace);font-size:10px;letter-spacing:.18em;text-transform:uppercase;color:#a8a6a1}',
    '.acct-sheet h2{font-style:italic;font-weight:300;font-size:30px;line-height:1.15;letter-spacing:-.02em;margin:6px 0 12px;color:#f4f1ec}',
    '.acct-sheet h2 i{font-weight:300}',
    '.acct-perks{display:grid;gap:9px;margin:0 0 20px}',
    '.acct-perks div{display:flex;gap:12px;align-items:flex-start;font-size:13.5px;color:#d6d2cc;line-height:1.45}',
    '.acct-perks svg{flex:none;width:18px;height:18px;stroke:#5a7593;fill:none;stroke-width:1.6;margin-top:1px}',
    '.acct-in{display:block;width:100%;height:50px;border:1px solid rgba(244,241,236,.28);border-radius:4px;background:rgba(244,241,236,.06);padding:0 14px;font:inherit;font-size:16px;color:#f4f1ec;margin:0 0 12px;outline:none}',
    '.acct-in:focus{border-color:#f4f1ec}',
    '.acct-in::placeholder{color:rgba(244,241,236,.45)}',
    '.acct-code{text-align:center;font-size:28px;letter-spacing:.5em;padding-left:.5em;height:62px;font-weight:300}',
    '.acct-btn{display:flex;width:100%;align-items:center;justify-content:center;gap:10px;height:48px;border-radius:4px;border:0;font:inherit;font-size:11px;font-weight:600;letter-spacing:.2em;text-transform:uppercase;cursor:pointer}',
    '.acct-btn.cream{background:#f4f1ec;color:#1C2230}',
    '.acct-btn.ghost{background:transparent;border:1px solid rgba(244,241,236,.35);color:#f4f1ec}',
    '.acct-btn[disabled]{opacity:.55;cursor:default}',
    '.acct-btn svg{width:18px;height:18px;stroke:currentColor;fill:none;stroke-width:1.6}',
    '.acct-small{font-size:12px;line-height:1.55;color:#a8a6a1;text-align:center;margin-top:12px}',
    '.acct-small button,.acct-link{background:none;border:0;padding:0;font:inherit;color:#d6d2cc;text-decoration:underline;text-underline-offset:3px;cursor:pointer}',
    '.acct-err{font-size:13px;color:#f0b4a8;text-align:center;margin:-4px 0 12px;min-height:0}',
    '.acct-or{display:flex;align-items:center;gap:12px;margin:16px 0 12px;color:#a8a6a1;font-size:12px}',
    '.acct-or:before,.acct-or:after{content:"";flex:1;height:1px;background:rgba(244,241,236,.15)}',
    '.acct-lead{font-size:14px;line-height:1.6;color:#d6d2cc;margin:0 0 16px}',
    '.acct-hp{position:absolute;left:-9999px;width:1px;height:1px;opacity:0}',
    '.acct-opt{display:flex;gap:10px;align-items:flex-start;margin:2px 0 14px;font-size:13px;line-height:1.45;color:#d6d2cc;cursor:pointer;text-align:left}',
    '.acct-opt input{flex:none;width:18px;height:18px;margin:1px 0 0;accent-color:#5a7593}',
    '.acct-opt small{display:block;color:#a8a6a1;font-size:11.5px}',
    /* page Mon compte */
    '@media(max-width:900px){.acct-page{margin-top:var(--topbar-h-mobile,54px)!important}}',
    '.acct-page{display:none;margin-top:var(--topbar-h,64px);min-height:calc(100dvh - var(--topbar-h,64px));position:relative;z-index:2;color:#1C2230;font-family:var(--font-sans,Inter,sans-serif);font-weight:300}',
    '.acct-page.open{display:block}',
    'body.acct-open{overflow:hidden}',
    '.acct-wrap{max-width:560px;margin:0 auto;padding:30px 20px 64px;position:relative}',
    '.acct-page .acct-eb{color:#8a8e97}',
    '.acct-close{position:absolute;right:8px;top:12px;width:44px;height:44px;border:0;background:none;color:#5c6270;font-size:20px;cursor:pointer}',
    '.acct-hello{font-style:italic;font-weight:300;font-size:36px;letter-spacing:-.02em;line-height:1.1;margin:10px 0 6px;color:#1C2230}',
    '.acct-hello b{color:#5a7593;font-weight:400}',
    '.acct-mail{font-size:13px;color:#5c6270;margin-bottom:22px}',
    '.acct-tiles{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:20px 0 14px}',
    '.acct-tile{background:#fff;border:1px solid rgba(28,34,48,.12);border-radius:8px;padding:14px 12px;position:relative;text-align:left;font:inherit;color:#1C2230;cursor:pointer}',
    '.acct-tile b{display:block;font-size:24px;font-weight:300}',
    '.acct-tile span{font-size:12px;color:#5c6270}',
    '.acct-card{background:#fff;border:1px solid rgba(28,34,48,.12);border-radius:8px;padding:14px;margin-bottom:14px}',
    '.acct-order{display:flex;gap:12px;align-items:center}',
    '.acct-order img{width:58px;height:76px;object-fit:contain;background:#eeeeee;border-radius:4px;flex:none}',
    '.acct-order .t{font-size:14px;font-weight:500}',
    '.acct-order .d{font-size:12.5px;color:#5c6270;margin-top:2px;line-height:1.45}',
    '.acct-steps{display:flex;align-items:center;margin-top:14px}',
    '.acct-steps i{flex:1;height:3px;background:rgba(28,34,48,.12)}',
    '.acct-steps i.on{background:#1C2230}',
    '.acct-steps em{width:9px;height:9px;border-radius:50%;background:rgba(28,34,48,.15);flex:none}',
    '.acct-steps em.on{background:#1C2230}',
    '.acct-stepl{display:flex;justify-content:space-between;margin-top:7px;font-size:10.5px;color:#8a8e97}',
    '.acct-stepl b{color:#1C2230;font-weight:500}',
    '.acct-acts{display:flex;gap:16px;flex-wrap:wrap;margin-top:12px;font-size:12.5px}',
    '.acct-acts a,.acct-acts button{color:#5a7593;font-weight:500;text-decoration:none;background:none;border:0;padding:0;font:inherit;font-size:12.5px;cursor:pointer}',
    '.acct-acts .acct-btn2{background:#1C2230;color:#f4f1ec;height:38px;padding:0 20px;font-size:11px;font-weight:600;letter-spacing:.16em}',
    '.acct-acts{align-items:center}',
    '.acct-list{background:#fff;border:1px solid rgba(28,34,48,.12);border-radius:8px;margin-bottom:14px}',
    '.acct-list details{border-bottom:1px solid rgba(28,34,48,.12)}',
    '.acct-list details:last-child{border-bottom:0}',
    '.acct-list summary{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:14px;font-size:14px;cursor:pointer;list-style:none}',
    '.acct-list summary::-webkit-details-marker{display:none}',
    '.acct-list summary:after{content:"›";color:#8a8e97;font-size:20px;font-weight:300;transition:transform .2s}',
    '.acct-list details[open] summary:after{transform:rotate(90deg)}',
    '.acct-list summary small{display:block;font-size:12px;color:#5c6270;margin-top:2px}',
    '.acct-body{padding:0 14px 16px;font-size:13.5px;line-height:1.55}',
    '.acct-row{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:8px 0}',
    '.acct-row+.acct-row{border-top:1px solid rgba(28,34,48,.08)}',
    '.acct-row small{display:block;color:#5c6270;font-size:12px}',
    '.acct-sel{height:40px;border:1px solid rgba(28,34,48,.2);border-radius:4px;background:#fff;padding:0 10px;font:inherit;font-size:14px;color:#1C2230;min-width:96px}',
    '.acct-inl{height:40px;border:1px solid rgba(28,34,48,.2);border-radius:4px;background:#fff;padding:0 12px;font:inherit;font-size:14px;color:#1C2230;flex:1;min-width:0}',
    '.acct-btn2{height:40px;padding:0 16px;border-radius:4px;border:0;background:#1C2230;color:#f4f1ec;font:inherit;font-size:11px;font-weight:600;letter-spacing:.16em;text-transform:uppercase;cursor:pointer;flex:none}',
    '.acct-btn2.lite{background:transparent;color:#1C2230;border:1px solid rgba(28,34,48,.25)}',
    '.acct-sw{position:relative;flex:none;width:46px;height:28px;border-radius:14px;border:0;background:rgba(28,34,48,.18);cursor:pointer;padding:0;transition:background .2s}',
    '.acct-sw:after{content:"";position:absolute;left:3px;top:3px;width:22px;height:22px;border-radius:50%;background:#fff;box-shadow:0 1px 2px rgba(0,0,0,.2);transition:transform .2s}',
    '.acct-sw[aria-checked="true"]{background:#5a7593}',
    '.acct-sw[aria-checked="true"]:after{transform:translateX(18px)}',
    '.acct-chip{display:inline-flex;align-items:center;gap:6px;border:1px solid rgba(28,34,48,.18);border-radius:999px;padding:5px 6px 5px 12px;font-size:12.5px;margin:3px 4px 3px 0}',
    '.acct-chip button{border:0;background:none;color:#8a8e97;font-size:15px;cursor:pointer;width:22px;height:22px;line-height:1}',
    '.acct-foot{display:flex;justify-content:space-between;gap:12px;margin-top:16px;font-size:12.5px}',
    '.acct-foot button{background:none;border:0;padding:0;font:inherit;font-size:12.5px;color:#5c6270;text-decoration:underline;text-underline-offset:3px;cursor:pointer}',
    '.acct-face{display:flex;align-items:center;gap:14px}',
    '.acct-face svg{width:30px;height:30px;stroke:#1C2230;fill:none;stroke-width:1.3;flex:none}',
    '.acct-face div{flex:1;font-size:13.5px;line-height:1.45}',
    '.acct-face small{display:block;color:#5c6270;font-size:12px}',
    '.acct-muted{color:#5c6270;font-size:13px}',
    '.acct-saved{color:#5a7593;font-size:12px;margin-left:8px}',
    /* bandeau des favoris */
    /* ligne des favoris : même style que « Créer votre alerte personnalisée » (Tom : le cadre était « cata ») */
    '.acct-favbar{display:none;margin:-4px 0 14px}',
    '@media(max-width:900px){.acct-favbar{margin:0 0 8px;padding-top:22px}}',
    'body[data-page="favorites"] .acct-favbar{display:block}',
    '.acct-favbar:empty{display:none!important}',
    // Retour discret, comme « Tous les auteurs » sur les pages auteurs (Tom : le gros bouton faisait tache)
    '.acct-all{display:inline-block;margin:0 0 6px;padding:4px 0;border:0;background:none;color:var(--ink);font-family:var(--font-sans);font-size:14px;font-weight:300;text-decoration:underline;text-underline-offset:4px;text-decoration-color:var(--text-dim);cursor:pointer}',

    '.acct-fl{display:inline-flex;align-items:center;gap:8px;background:none;border:0;padding:6px 0;cursor:pointer;color:var(--text-dim);font-family:var(--font-sans);font-size:12.5px;text-align:left;line-height:1.45}',
    '.acct-fl svg{flex:none;width:15px;height:15px;fill:none;stroke:currentColor;stroke-width:1.5}',
    '.acct-fl u{text-decoration-color:rgba(127,127,127,.45);text-underline-offset:4px}',
    '.acct-fl:hover{color:var(--ink)}',
    '.acct-fl.on svg{fill:currentColor}',
    /* menu et icône */
    '.topbar-icon-acct{position:relative}',
    '.topbar-icon-acct i{position:absolute;right:6.9px;top:7.9px;width:5.25px;height:5.25px;border-radius:50%;background:#5a7593;display:none}',
    '.topbar-icon-acct.on i{display:block}',
    /* iPhone : icône compte dans la barre du haut (Tom, déc. 2026), 3 colonnes de
       chaque côté pour garder le logo au centre : [menu][bulle][ ] logo [compte][panier][favoris] */
    '@media(max-width:900px){.topbar{grid-template-columns:36px 36px 36px 1fr 36px 36px 36px!important;padding:0 4px!important}' +
      '.topbar .logo{grid-column:4!important}.topbar .topbar-icon-acct{display:flex!important;grid-column:5!important;width:36px!important}' +
      '.topbar .cart-btn{grid-column:6!important;width:36px!important}.topbar .topbar-icon-fav{grid-column:7!important;width:36px!important}' +
      '.topbar .nav-toggle,.topbar .topbar-icon-chat{width:36px!important}.topbar .topbar-icon-acct svg{width:22px!important;height:22px!important}' +
      '.topbar-icon-acct i{right:4.6px;top:8.6px;width:5.75px;height:5.75px}}',
    '.mobile-nav a.mnav-acct{display:flex;align-items:center;gap:10px}',
    /* Page compte : page du site, fond clair et boutons bleu nuit comme l'accueil (Tom, déc. 2026) */
    '.acct-page{background:var(--bg,#eeeeee)}',
    '.acct-page .acct-btn2,.acct-page .acct-btn3{display:inline-flex;align-items:center;justify-content:center;min-width:140px;height:36px;padding:0 18px;border:0;border-radius:4px;background:#1C2230;color:#f4f1ec;font-family:var(--font-sans);font-size:11px;font-weight:500;letter-spacing:.2em;text-transform:uppercase;cursor:pointer;flex:none;white-space:nowrap}',
    '.acct-page .acct-btn2.lite,.acct-page .acct-btn3.lite{background:transparent;color:#1C2230;box-shadow:inset 0 0 0 1px rgba(28,34,48,.35)}',
    '.acct-page .acct-inl{height:36px}',
    '.acct-more{background:none;border:0;padding:10px 0 0;font:inherit;font-size:13px;color:#1C2230;text-decoration:underline;text-underline-offset:4px;text-decoration-color:rgba(28,34,48,.35);cursor:pointer}',
    /* bandeau Compte de l'accueil (Tom, déc. 2026), entre le carrousel et les auteurs */
    /* Bandeau simplifié (Tom : « ça fait trop IA ») : la voix de l'accueil, un titre en italique
       comme « les auteurs », une phrase, un bouton */
    '.acct-band{display:none;position:relative;z-index:2;background:#1C2230;color:#f4f1ec;text-align:center;padding:0 24px 11px;min-height:var(--band-h,330px);flex-direction:column;align-items:center;justify-content:center;font-family:var(--font-sans,Inter,sans-serif);font-weight:300}',
    'body[data-page="home"] .acct-band{display:flex}',
    '.acct-band .ttl{font-style:italic;font-weight:300;font-size:clamp(28px,2.9vw,44px);letter-spacing:-.02em;line-height:1.1;margin:0 0 10px}',
    '.acct-band .sub{font-size:15px;line-height:1.6;color:#d6d2cc;max-width:400px;margin:0 auto 16px;text-wrap:balance;opacity:.75}',
    '.acct-band .cta{display:inline-flex;align-items:center;justify-content:center;min-height:36px;margin-top:4px;padding:0 22px;border:0;border-radius:4px;background:#f4f1ec;color:#1C2230;font:inherit;font-size:11px;font-weight:500;letter-spacing:.2em;text-transform:uppercase;cursor:pointer}',
    '.acct-sec{margin-top:40px}',
    '.acct-page .acct-name{flex:0 0 170px;width:170px}',
    '.acct-sec h3+.acct-card{margin-top:12px}',
    '.acct-aus{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}',
    '.acct-au{border:1px solid rgba(28,34,48,.25);background:transparent;color:#1C2230;border-radius:999px;padding:7px 13px;font:inherit;font-size:13px;font-weight:300;cursor:pointer}',
    '.acct-au.on{background:#1C2230;color:#f4f1ec;border-color:#1C2230;font-weight:400}',
    '.acct-sec h3{font-size:18px;font-style:italic;font-weight:300;letter-spacing:-.01em;margin:0 0 6px;color:#1C2230}',
    '.acct-sec .acct-row{padding:14px 0;border-top:1px solid rgba(28,34,48,.12);font-size:14.5px}',
    '.acct-sec .acct-row small{color:#5c6270;margin-top:2px}',
    '.acct-sec .acct-card{margin:8px 0 0}',
    '.acct-sec .acct-muted{margin:6px 0 0;font-size:14px}',
    '.acct-page .acct-inl{flex:1;min-width:0}',
    '.acct-foot{flex-wrap:wrap;justify-content:flex-start;gap:10px 22px;margin-top:40px;padding-top:18px;border-top:1px solid rgba(28,34,48,.12)}',
    '.acct-page .acct-foot a{color:#5c6270;font-size:12.5px;text-decoration:underline;text-underline-offset:3px}',
    '.mobile-nav a.mnav-acct svg{width:20px;height:20px;stroke:currentColor;fill:none;stroke-width:1.5;flex:none}'
  ].join('\n');
  var st = document.createElement('style'); st.id = 'acct-css'; st.textContent = css; document.head.appendChild(st);

  var I_USER = '<svg viewBox="0 0 24 24"><circle cx="12" cy="8.5" r="3.8"/><path d="M4.5 20c1.2-3.6 4-5.5 7.5-5.5s6.3 1.9 7.5 5.5"/></svg>';
  var I_HEART = '<svg viewBox="0 0 24 24"><path d="M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.5-7 10-7 10z"/></svg>';
  var I_CHAT = '<svg viewBox="0 0 24 24"><path d="M4 12a8 7 0 1 1 3 5.5L4 20l1-4"/></svg>';
  var I_BOX = '<svg viewBox="0 0 24 24"><path d="M3 7h13v10H3zM16 10h3l2 3v4h-5"/><circle cx="7" cy="18" r="1.6"/><circle cx="18" cy="18" r="1.6"/></svg>';
  var I_FACE = '<svg viewBox="0 0 24 24"><path d="M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8M20 16v2.5a1.5 1.5 0 0 1-1.5 1.5H16M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16"/><path d="M9 9.5v1M15 9.5v1M12 9.5v3.5h-1M9.5 15.5c1.5 1.2 3.5 1.2 5 0"/></svg>';

  // ───────────── Clés d'accès (Face ID / empreinte) ─────────────
  var pkOK = !!(window.PublicKeyCredential && navigator.credentials && navigator.credentials.get);
  var pkPlatform = false;
  if (pkOK && PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable) {
    PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable().then(function (v) { pkPlatform = !!v; }).catch(function () {});
  }
  function b64u(buf) { var s = '', b = new Uint8Array(buf); for (var i = 0; i < b.length; i++) s += String.fromCharCode(b[i]); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
  function unb64u(s) { s = String(s).replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; var bin = atob(s), u = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u.buffer; }
  function deviceName() {
    var ua = navigator.userAgent || '';
    if (/iPhone/.test(ua)) return 'iPhone'; if (/iPad/.test(ua)) return 'iPad'; if (/Android/.test(ua)) return 'Android';
    if (/Macintosh/.test(ua)) return 'Mac'; if (/Windows/.test(ua)) return 'Windows'; return T('Appareil', 'Device');
  }
  // Défi de connexion préparé à l'ouverture (le clic lance Face ID sans attente : Safari l'exige)
  var pkLoginOpts = null, pkLoginAt = 0, condAbort = null;
  function prepPkLogin() {
    if (!pkOK) return Promise.resolve(null);
    return api('pk-options', { mode: 'login' }).then(function (d) {
      if (d && d.publicKey) { pkLoginOpts = d; pkLoginAt = Date.now(); }
      return pkLoginOpts;
    }).catch(function () { return null; });
  }
  function pkPublic(o) {
    var p = Object.assign({}, o.publicKey);
    p.challenge = unb64u(p.challenge);
    if (p.user) p.user = Object.assign({}, p.user, { id: unb64u(p.user.id) });
    if (p.excludeCredentials) p.excludeCredentials = p.excludeCredentials.map(function (c) { return { type: c.type, id: unb64u(c.id) }; });
    return p;
  }
  function pkLogin(conditional) {
    if (!pkLoginOpts || Date.now() - pkLoginAt > 100000) { return prepPkLogin().then(function (o) { if (o && !conditional) return pkLogin(false); }); }
    var o = pkLoginOpts; pkLoginOpts = null;
    if (condAbort) { try { condAbort.abort(); } catch (e) {} condAbort = null; }
    var req = { publicKey: pkPublic(o) };
    if (conditional) { condAbort = new AbortController(); req.mediation = 'conditional'; req.signal = condAbort.signal; }
    return navigator.credentials.get(req).then(function (cred) {
      if (!cred) return;
      var r = cred.response;
      return api('pk-login', {
        wid: o.wid, id: cred.id, clientDataJSON: b64u(r.clientDataJSON), authenticatorData: b64u(r.authenticatorData),
        signature: b64u(r.signature), userHandle: r.userHandle ? b64u(r.userHandle) : '',
        favorites: localFavs(), cart: localCart(), conv: lsGet('passeist_chat_conv')
      }).then(function (d) {
        if (d.token) { lsSet('passeist_pk', '1'); loggedIn(d); }
        else { showErr(T('Face ID n’a pas fonctionné. Recevez plutôt un code par e-mail.', 'Face ID did not work. Get a code by email instead.')); prepPkLogin(); }
      });
    }).catch(function (e) {
      if (e && e.name === 'AbortError') return;
      if (!conditional) showErr(T('Connexion par Face ID annulée.', 'Face ID sign-in cancelled.'));
      prepPkLogin();
    });
  }
  function pkHere() { return lsGet('passeist_pk') === '1'; }
  var pkRegOpts = null;
  function prepPkRegister() {
    pkRegOpts = null;
    if (!pkOK || !token) return Promise.resolve(null);
    return api('pk-options', { mode: 'register' }).then(function (d) { if (d && d.publicKey) pkRegOpts = d; return pkRegOpts; }).catch(function () { return null; });
  }
  function pkRegister(btn) {
    var o = pkRegOpts; if (!o) { prepPkRegister(); return; }
    pkRegOpts = null;
    if (btn) btn.disabled = true;
    navigator.credentials.create({ publicKey: pkPublic(o) }).then(function (cred) {
      return api('pk-register', { wid: o.wid, clientDataJSON: b64u(cred.response.clientDataJSON), attestationObject: b64u(cred.response.attestationObject), device: deviceName() });
    }).then(function (d) {
      if (d && d.ok) { lsSet('passeist_pk', '1'); return api('whoami').then(function (w) { keepMe(w.me); renderPage(); }); }
      throw new Error('pk');
    }).catch(function (e) {
      // Clé déjà créée pour ce compte (synchronisée par iCloud / Google) : rien à refaire
      if (e && e.name === 'InvalidStateError') { lsSet('passeist_pk', '1'); renderPage(); return; }
      if (btn) { btn.disabled = false; }
      var n = document.getElementById('acct-face-msg'); if (n) n.textContent = T('Pas activé. Vous pourrez réessayer à tout moment.', 'Not enabled. You can try again any time.');
      prepPkRegister();
    });
  }

  // ───────────── Feuille de connexion ─────────────
  var ov = null, step = 'email', pendingEmail = '', after = null;
  function localFavs() { try { return (typeof favorites !== 'undefined' && Array.isArray(favorites)) ? favorites.slice() : []; } catch (e) { return []; } }
  function buildSheet() {
    if (ov) return;
    ov = document.createElement('div');
    ov.className = 'acct-ov'; ov.id = 'acct-ov';
    ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true');
    ov.innerHTML = '<div class="acct-sheet" id="acct-sheet"></div>';
    ov.addEventListener('click', function (e) { if (e.target === ov) closeSheet(); });
    document.body.appendChild(ov);
  }
  function showErr(t) { var e = document.getElementById('acct-err'); if (e) { e.textContent = t || ''; e.hidden = !t; } }
  function renderSheet() {
    var sh = document.getElementById('acct-sheet');
    var head = '<div class="acct-grab"></div><button class="acct-x" type="button" aria-label="' + T('Fermer', 'Close') + '" data-a="close">✕</button>';
    if (step === 'email') {
      sh.innerHTML = head +
        '<h2>' + T('votre compte', 'your account') + '</h2>' +
        '<p class="acct-lead">' + T('Retrouvez vos favoris, votre panier et vos commandes sur tous vos appareils.', 'Find your favourites, your bag and your orders on all your devices.') + '</p>' +
        '<form id="acct-f-mail" novalidate>' +
          '<input class="acct-in" id="acct-mail" type="email" inputmode="email" autocomplete="email" placeholder="' + T('Votre e-mail', 'Your email') + '" maxlength="200" required value="' + esc(pendingEmail || lsGet('passeist_chat_email') || lsGet('passeist_alert_email')) + '">' +
          '<input class="acct-hp" id="acct-hp" tabindex="-1" autocomplete="off" aria-hidden="true">' +
          '<label class="acct-opt"><input type="checkbox" id="acct-nl"' + (nlOpt ? ' checked' : '') + '><span>' + T('Recevoir chaque semaine la sélection des nouvelles pièces', 'Get the weekly selection of new pieces') + '</span></label>' +
          '<p class="acct-err" id="acct-err" hidden></p>' +
          '<button class="acct-btn cream" type="submit" id="acct-send">' + T('Recevoir mon code', 'Get my code') + '</button>' +
        '</form>' +
        '<p class="acct-small">' + T('Pas de mot de passe : nous vous envoyons un code à six chiffres par e-mail.', 'No password: we email you a six-digit code.') + '</p>' +
        (pkOK && pkHere() ? '<div class="acct-or">' + T('ou', 'or') + '</div><button class="acct-btn ghost" type="button" data-a="pk">' + I_FACE + T('Face ID / empreinte', 'Face ID / fingerprint') + '</button>' : '') +
        '<p class="acct-small"><button type="button" data-a="close">' + T('Continuer sans compte', 'Continue without an account') + '</button></p>';
      var f = document.getElementById('acct-f-mail');
      f.addEventListener('submit', function (e) { e.preventDefault(); sendCode(); });
      // Bouton Face ID seulement sur un appareil où Face ID a déjà été activé : sinon
      // iPhone ouvre « Aucune clé d'accès… » (Tom, 2026-12-01). Plus de remplissage
      // automatique du champ e-mail : il ouvrait une 2e fenêtre Face ID par-dessus.
      if (pkOK && pkHere()) prepPkLogin();
    } else if (step === 'code') {
      sh.innerHTML = head +
        '<h2>' + T('le code reçu par e-mail', 'the code we emailed you') + '</h2>' +
        '<p class="acct-lead">' + T('Envoyé à ', 'Sent to ') + '<b style="font-weight:500">' + esc(pendingEmail) + '</b>. ' + T('S’il n’arrive pas, regardez dans les courriers indésirables.', 'If it does not arrive, check your spam folder.') + '</p>' +
        '<form id="acct-f-code" novalidate>' +
          '<input class="acct-in acct-code" id="acct-code" type="text" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]*" maxlength="6" placeholder="······" aria-label="' + T('Code à 6 chiffres', '6-digit code') + '">' +
          '<p class="acct-err" id="acct-err" hidden></p>' +
          '<button class="acct-btn cream" type="submit" id="acct-ok">' + T('Valider', 'Confirm') + '</button>' +
        '</form>' +
        '<p class="acct-small">' + (localFavs().length ? T('Vos favoris de ce téléphone seront ajoutés à votre compte.', 'Your favourites from this device will be added to your account.') + '<br>' : '') +
          '<button type="button" data-a="resend" id="acct-resend">' + T('Renvoyer le code', 'Resend the code') + '</button> · <button type="button" data-a="back">' + T('Changer d’adresse', 'Change email') + '</button></p>';
      var c = document.getElementById('acct-code');
      c.addEventListener('input', function () { c.value = c.value.replace(/\D/g, '').slice(0, 6); showErr(''); if (c.value.length === 6) verify(); });
      document.getElementById('acct-f-code').addEventListener('submit', function (e) { e.preventDefault(); verify(); });
      setTimeout(function () { try { c.focus(); } catch (e) {} }, 60);
      resendTick();
    }
    sh.querySelectorAll('[data-a]').forEach(function (b) {
      b.addEventListener('click', function () {
        var a = b.getAttribute('data-a');
        if (a === 'close') closeSheet();
        else if (a === 'pk') { showErr(''); pkLogin(false); }
        else if (a === 'resend') sendCode(true);
        else if (a === 'back') { step = 'email'; renderSheet(); }
      });
    });
  }
  // Un seul code toutes les 60 s : le lien « Renvoyer » attend (Tom : « on reçoit plein de mails »)
  var codeAt = 0, tickT = 0;
  function resendTick() {
    clearTimeout(tickT);
    var r = document.getElementById('acct-resend'); if (!r) return;
    var left = Math.ceil((codeAt + 60e3 - Date.now()) / 1000);
    if (left > 0) { r.disabled = true; r.textContent = T('Renvoyer le code dans ', 'Resend the code in ') + left + ' s'; tickT = setTimeout(resendTick, 1000); }
    else { r.disabled = false; r.textContent = T('Renvoyer le code', 'Resend the code'); }
  }
  function sendCode(resend) {
    var inp = document.getElementById('acct-mail');
    var nlBox = document.getElementById('acct-nl'); if (nlBox) nlOpt = !!nlBox.checked;
    var email = resend ? pendingEmail : (inp ? inp.value.trim() : '');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { showErr(T('Adresse e-mail incorrecte.', 'Invalid email address.')); if (inp) inp.focus(); return; }
    var btn = document.getElementById('acct-send'); if (btn) { btn.disabled = true; btn.textContent = T('Envoi…', 'Sending…'); }
    api('code', { email: email, lang: en() ? 'en' : 'fr', website: (document.getElementById('acct-hp') || {}).value || '' }).then(function (d) {
      if (d.ok) {
        codeAt = d.wait ? Date.now() - (60 - d.wait) * 1000 : Date.now();
        pendingEmail = email; step = 'code'; renderSheet();
        if (resend && !d.wait) showErr(T('Code renvoyé. Le précédent reste valable.', 'Code sent again. The previous one still works.'));
      } else {
        if (btn) { btn.disabled = false; btn.textContent = T('Recevoir mon code', 'Get my code'); }
        showErr(d._status === 429 ? T('Trop de demandes. Réessayez dans un moment.', 'Too many requests. Please try again shortly.') : T('L’e-mail n’a pas pu partir. Réessayez.', 'The email could not be sent. Please try again.'));
      }
    }).catch(function () {
      if (btn) { btn.disabled = false; btn.textContent = T('Recevoir mon code', 'Get my code'); }
      showErr(T('Pas de connexion. Réessayez.', 'No connection. Please try again.'));
    });
  }
  var verifying = false;
  function verify(uid, code) {
    if (verifying) return;
    var c = document.getElementById('acct-code');
    code = code || (c ? c.value.replace(/\D/g, '') : '');
    if (code.length !== 6) { showErr(T('Le code a 6 chiffres.', 'The code has 6 digits.')); return; }
    verifying = true;
    var btn = document.getElementById('acct-ok'); if (btn) btn.disabled = true;
    var body = { code: code, newsletter: nlOpt === true, favorites: localFavs(), cart: localCart(), conv: lsGet('passeist_chat_conv'), name: lsGet('passeist_chat_name') };
    if (uid) body.uid = uid; else body.email = pendingEmail;
    return api('verify', body).then(function (d) {
      verifying = false;
      if (d.token) { loggedIn(d); return true; }
      if (btn) btn.disabled = false;
      if (c) { c.value = ''; c.focus(); }
      showErr(d.error === 'wrong' ? T('Code incorrect.', 'Wrong code.') + (d.left ? ' ' + T('Encore ', '') + d.left + T(' essai(s).', ' attempt(s) left.') : '')
        : d.error === 'expired' ? T('Code expiré ou déjà utilisé : demandez-en un nouveau.', 'Code expired or already used: ask for a new one.')
        : T('Ça n’a pas marché. Réessayez.', 'That did not work. Please try again.'));
      return false;
    }).catch(function () { verifying = false; if (btn) btn.disabled = false; showErr(T('Pas de connexion. Réessayez.', 'No connection. Please try again.')); return false; });
  }
  function loggedIn(d) {
    token = d.token; lsSet(LS_T, token);
    keepMe(d.me);
    applyServerFavs(d.me.favorites);
    applyServerCart(d.me.cart);
    if (d.me.conv) lsSet('passeist_chat_conv', d.me.conv);
    if (d.me.name) lsSet('passeist_chat_name', d.me.name);
    lsSet('passeist_chat_email', d.me.email);
    closeSheet(true);
    api('whoami').then(function (w) { if (w.me) { keepMe(w.me); paintFavBar(); } }).catch(function () {});
    var cb = after; after = null;
    if (cb) cb(); else openPage();
    paintFavBar();
  }
  function openSheet(cb) {
    buildSheet(); after = cb || null;
    step = 'email'; renderSheet();
    ov.classList.add('open'); document.body.classList.add('acct-open');
    if (window.innerWidth > 700) setTimeout(function () { var i = document.getElementById('acct-mail'); if (i) i.focus(); }, 60);
  }
  function closeSheet(keepScroll) {
    if (!ov) return;
    if (condAbort) { try { condAbort.abort(); } catch (e) {} condAbort = null; }
    ov.classList.remove('open');
    document.body.classList.remove('acct-open');
  }

  // ───────────── Favoris synchronisés ─────────────
  var applying = false, favTimer = null;
  function applyServerFavs(list) {
    if (!Array.isArray(list) || typeof favorites === 'undefined') return;
    applying = true;
    try {
      favorites = list.map(String);
      if (typeof saveFavorites === 'function') saveFavorites();
      if (typeof pruneFavorites === 'function') pruneFavorites();
      document.querySelectorAll('.fav-btn[data-id]').forEach(function (b) { b.classList.toggle('is-fav', favorites.indexOf(String(b.dataset.id)) !== -1); });
      if (typeof activeView !== 'undefined' && activeView === 'favorites' && typeof renderGrid === 'function') renderGrid();
    } catch (e) {}
    applying = false;
    pushFavs();
  }
  function pushFavs() {
    if (!token) return;
    clearTimeout(favTimer);
    favTimer = setTimeout(function () {
      var list = localFavs();
      if (me && JSON.stringify(me.favorites || []) === JSON.stringify(list)) return;
      api('save', { favorites: list }).then(function (d) { if (d.me) keepMe(Object.assign({}, me, { favorites: d.me.favorites })); });
    }, 700);
  }
  window.acctFavChanged = function () { if (!applying) pushFavs(); paintFavBar(); if (band && token) paintHomeBand(); };

  // ───────────── Panier synchronisé (pièces vendues retirées) ─────────────
  function localCart() { try { return (typeof cart !== 'undefined' && Array.isArray(cart)) ? cart.map(function (c) { return String(c.id); }) : []; } catch (e) { return []; } }
  var applyingCart = false, cartTimer = null;
  function applyServerCart(list) {
    if (!Array.isArray(list) || typeof cart === 'undefined' || typeof PRODUCTS === 'undefined') return;
    applyingCart = true;
    try {
      cart = list.map(function (id) { return PRODUCTS.find(function (p) { return String(p.id) === String(id); }); })
        .filter(function (p) { return p && !(typeof isSold === 'function' && isSold(p)); });
      if (typeof renderCart === 'function') renderCart();
    } catch (e) {}
    applyingCart = false;
    pushCart();
  }
  function pushCart() {
    if (!token) return;
    clearTimeout(cartTimer);
    cartTimer = setTimeout(function () {
      var list = localCart();
      if (me && JSON.stringify(me.cart || []) === JSON.stringify(list)) return;
      api('save', { cart: list }).then(function (d) { if (d.me) keepMe(Object.assign({}, me, { cart: d.me.cart })); });
    }, 700);
  }
  window.acctCartChanged = function () { if (!applyingCart) pushCart(); if (band && token) paintHomeBand(); };

  // Pièce regardée (pour la messagerie de passéist) : client connecté seulement
  var lastView = '', lastViewAt = 0;
  window.acctView = function (id) {
    if (!token || !id) return;
    id = String(id);
    if (id === lastView && Date.now() - lastViewAt < 60000) return;
    lastView = id; lastViewAt = Date.now();
    api('view', { id: id }).catch(function () {});
  };

  // ───────────── Page « Mon compte » ─────────────
  var page = null, moreAuthors = false, chat = null;
  function byId(id) { try { return (typeof PRODUCTS !== 'undefined' ? PRODUCTS : []).find(function (p) { return String(p.id) === String(id); }); } catch (e) { return null; } }
  function fmtDate(t) { try { return new Date(t).toLocaleDateString(en() ? 'en-GB' : 'fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }); } catch (e) { return ''; } }
  function money(n) { return (Math.round(n * 100) / 100).toLocaleString(en() ? 'en-GB' : 'fr-FR', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 }) + ' €'; }
  var STAGES = ['paid', 'ready', 'shipped', 'delivered'];
  function stageLabel(k) {
    return ({ paid: T('Payée', 'Paid'), ready: T('Préparée', 'Packed'), shipped: T('Expédiée', 'Shipped'), pickup: T('Au point relais', 'At pickup point'), delivered: T('Livrée', 'Delivered'), problem: T('Incident', 'Issue') })[k] || k;
  }
  function orderCard(o, full) {
    var first = o.items[0] || {};
    var p = byId(first.id);
    var title = o.items.length > 1 ? o.items.length + T(' pièces', ' pieces') : (p ? (titleCase(p.brand) + ' · ' + (en() && p.type_en ? p.type_en : p.type)) : (first.label || o.what || T('Commande', 'Order')));
    var stage = o.stage === 'pickup' ? 'shipped' : o.stage === 'problem' ? 'shipped' : o.stage;
    var idx = STAGES.indexOf(stage);
    var steps = '';
    for (var i = 0; i < STAGES.length; i++) {
      steps += '<em class="' + (i <= idx ? 'on' : '') + '"></em>';
      if (i < STAGES.length - 1) steps += '<i class="' + (i < idx ? 'on' : '') + '"></i>';
    }
    var labels = STAGES.map(function (s, i) { var l = (s === 'shipped' && (o.stage === 'pickup' || o.stage === 'problem')) ? stageLabel(o.stage) : stageLabel(s); return i === idx ? '<b>' + l + '</b>' : '<span>' + l + '</span>'; }).join('');
    var img = first.id ? '<img src="/img/' + esc(first.id) + '-0-md.webp" alt="" loading="lazy" onerror="this.style.visibility=\'hidden\'">' : '';
    return '<div class="acct-card"><div class="acct-order">' + img + '<div><div class="t">' + esc(title) + ' · ' + money(o.amount) + '</div>' +
      '<div class="d">' + T('Commande du ', 'Ordered on ') + fmtDate(o.at) + (o.relay ? '<br>' + T('Retrait : ', 'Pickup: ') + esc(o.relay) : '') + '</div></div></div>' +
      (full ? '<div class="acct-steps">' + steps + '</div><div class="acct-stepl">' + labels + '</div>' : '') +
      '<div class="acct-acts">' +
        (o.track ? '<a href="' + esc(o.track) + '" target="_blank" rel="noopener">' + T('Suivre le colis', 'Track the parcel') + '</a>' : '') +
        (o.receipt ? '<a href="' + esc(o.receipt) + '" target="_blank" rel="noopener">' + T('Reçu', 'Receipt') + '</a>' : '') +
        '<button type="button" data-ask="' + esc(fmtDate(o.at)) + '">' + T('Une question ?', 'A question?') + '</button>' +
      '</div></div>';
  }
  var TOPS = ['XS', 'S', 'M', 'L', 'XL', 'XXL'];
  var BOTTOMS = ['XS', 'S', 'M', 'L', 'XL', '24', '25', '26', '27', '28', '29', '30', '31', '32', '33', '34', '36', '38', '40'];
  var SHOES = ['35', '36', '37', '38', '39', '40', '41', '42', '43', '44', '45', '46', '47'];
  function sel(id, list, v) { return '<select class="acct-sel" id="' + id + '"><option value="">—</option>' + list.map(function (x) { return '<option' + (x === v ? ' selected' : '') + '>' + x + '</option>'; }).join('') + '</select>'; }
  // Tous les auteurs qui ont des pièces en vente, du plus fourni au moins fourni
  function allBrands() {
    var n = {};
    try { PRODUCTS.forEach(function (p) { if (p.brand && !(typeof isSold === 'function' && isSold(p))) { var k = String(p.brand).toUpperCase(); n[k] = (n[k] || 0) + 1; } }); } catch (e) {}
    return Object.keys(n).filter(function (k) { return !/^(DIVERS|TODO|AUTRE|OTHER)$/.test(k); }).sort(function (a, b) { return n[b] - n[a]; });
  }
  function favBrands() {
    var set = {};
    localFavs().forEach(function (id) { var p = byId(id); if (p && p.brand) set[String(p.brand).toUpperCase()] = 1; });
    return Object.keys(set).sort();
  }
  // Nom d'auteur tel qu'écrit sur le site (« Comme des Garçons », « 45RPM »), sinon capitales initiales
  var BRAND_NAMES = null;
  function titleCase(b) {
    var k = String(b).toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Z0-9]/g, '');
    if (!BRAND_NAMES) { BRAND_NAMES = {}; document.querySelectorAll('.hbs-n').forEach(function (e) { var t = e.textContent.trim(); BRAND_NAMES[t.toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Z0-9]/g, '')] = t; }); }
    return BRAND_NAMES[k] || String(b).toLowerCase().replace(/(^|[\s-])\S/g, function (m) { return m.toUpperCase(); }).replace(/ By /g, ' by ');
  }
  function alertLabel(a) {
    var parts = [];
    if (a.brands && a.brands.length) parts.push(a.brands.map(titleCase).join(', '));
    if (a.cats && a.cats.length) parts.push(a.cats.join(', '));
    if (a.gender) parts.push(a.gender);
    return parts.join(' · ') || T('Toutes les nouvelles pièces', 'All new pieces');
  }
  function renderPage() {
    if (!page) return;
    var w = page.querySelector('.acct-wrap');
    if (!me) { w.innerHTML = ''; return; }
    var nm = me.name ? esc(me.name) : '';
    var favN = localFavs().length;
    var current = (orders || []).filter(function (o) { return o.stage !== 'delivered' && Date.now() - o.at < 45 * 864e5; });
    var sizes = me.sizes || {};
    var authorAlert = (alerts || []).find(function (a) { return a.auto; });
    var otherAlerts = (alerts || []).filter(function (a) { return !a.auto; });
    var brands = favBrands();
    var canFace = pkOK && !pkHere();
    var unread = 0;
    // Page simplifiée (Tom, déc. 2026) : plus de cartes ni de rubriques repliées, tout se lit d'un coup
    var sw = function (on, p, label, dis) { return '<button class="acct-sw" type="button" role="switch" aria-checked="' + (on ? 'true' : 'false') + '" data-p="' + p + '"' + (dis ? ' disabled' : '') + ' aria-label="' + label + '"></button>'; };
    var picked = authorAlert && authorAlert.brands ? authorAlert.brands.map(function (b) { return String(b).toUpperCase(); }) : [];
    var hasFace = me.passkeys && me.passkeys.length;
    w.innerHTML =
      '<div class="acct-hello">' + (nm ? T('bonjour ', 'hello ') + nm : T('bonjour', 'hello')) + '</div>' +
      '<div class="acct-mail">' + esc(me.email) + '</div>' +
      '<div class="acct-sec"><h3>' + T('Mes commandes', 'My orders') + '</h3>' +
        (orders === null ? '<p class="acct-muted">…</p>' : current.map(function (o) { return orderCard(o, true); }).join('') + (orders.filter(function (o) { return current.indexOf(o) === -1; }).map(function (o) { return orderCard(o, false); }).join('') || (current.length ? '' : '<div class="acct-row"><div>' + T('Aucune commande pour l’instant', 'No orders yet') + '<small>' + T('Leur suivi apparaîtra ici', 'Their tracking will appear here') + '</small></div></div>'))) +
      '</div>' +
      // Messagerie avec passéist (Tom, déc. 2026) : juste après les commandes
      '<div class="acct-sec"><h3>' + T('Messagerie', 'Messages') + '</h3>' +
        '<div class="acct-row"><div>' + (chat ? (chat.from === 'passeist' ? 'passéist : ' : T('Vous : ', 'You: ')) + esc(chat.photo && !chat.text ? T('une photo', 'a photo') : chat.text.length > 70 ? chat.text.slice(0, 70) + '…' : chat.text) + '<small>' + fmtDate(chat.at) + '</small>' : T('Une question sur une pièce, une taille ?', 'A question about a piece, a size?') + '<small>' + T('passéist vous répond ici', 'passéist answers you here') + '</small>') + '</div><button class="acct-btn3" type="button" data-p="chat">' + (chat ? T('Ouvrir', 'Open') : T('Écrire', 'Write')) + '</button></div>' +
      '</div>' +
      '<div class="acct-sec"><h3>' + T('Mes favoris', 'My favourites') + '</h3>' +
        '<div class="acct-row"><div>' + (favN ? favN + (favN > 1 ? T(' pièces', ' pieces') : T(' pièce', ' piece')) : T('Aucun favori pour l’instant', 'No favourites yet')) + '<small>' + T('Sur tous vos appareils', 'On all your devices') + '</small></div><button class="acct-btn3" type="button" data-p="' + (favN ? 'favs' : 'shop') + '">' + (favN ? T('Voir', 'View') : T('Boutique', 'Shop')) + '</button></div>' +
      '</div>' +
      // Alertes : un e-mail dès qu'arrive une pièce d'un auteur choisi (toutes les alertes au même endroit)
      '<div class="acct-sec"><h3>' + T('Mes alertes', 'My alerts') + '</h3>' +
        '<div class="acct-row" style="display:block"><div>' + T('Un e-mail dès qu’arrive une pièce de ces auteurs', 'An email as soon as a piece arrives from these authors') + '<small>' + (picked.length ? T('Touchez un auteur pour l’ajouter ou le retirer', 'Tap an author to add or remove it') : T('Touchez les auteurs qui vous intéressent', 'Tap the authors you care about')) + '</small></div><div class="acct-aus">' +
          (function () {
            var all = allBrands(), shown = all.slice();
            picked.forEach(function (b) { if (shown.indexOf(b) === -1) shown.push(b); });
            return shown.map(function (b) { var on = picked.indexOf(b) !== -1; return '<button type="button" class="acct-au' + (on ? ' on' : '') + '" aria-pressed="' + on + '" data-au="' + esc(b) + '">' + esc(titleCase(b)) + '</button>'; }).join('') +
              (moreAuthors ? '' : '</div><button type="button" class="acct-more" data-p="more-authors" hidden>' + T('Voir plus', 'See more') + '</button><div>');
          })() +
        '</div></div>' +
        (otherAlerts.length ? '<div class="acct-row" style="display:block"><div>' + T('Alertes créées depuis la boutique', 'Alerts set from the shop') + '<small>' + T('Auteur, type de pièce, genre', 'Author, type of piece, gender') + '</small></div><div class="acct-aus">' + otherAlerts.map(function (a) { return '<span class="acct-chip">' + esc(alertLabel(a)) + '<button type="button" data-off="' + esc(a.t) + '" aria-label="' + T('Supprimer', 'Remove') + '">×</button></span>'; }).join('') + '</div></div>' : '') +
      '</div>' +
      // Newsletter : un bouton S'abonner / Se désabonner (plus d'interrupteur, Tom, déc. 2026)
      '<div class="acct-sec"><h3>' + T('Newsletter', 'Newsletter') + '</h3>' +
        '<div class="acct-row"><div>' + T('Les nouvelles pièces de la semaine, par e-mail', 'The new pieces of the week, by email') + (newsletter ? '<small>' + T('Vous êtes abonné', 'You are subscribed') + '</small>' : '') + '</div>' +
          (newsletter === null ? '' : newsletter ? '<button class="acct-btn3 lite" type="button" data-p="nl-off">' + T('Se désabonner', 'Unsubscribe') + '</button>' : '<button class="acct-btn3" type="button" data-p="nl-on">' + T('S’abonner', 'Subscribe') + '</button>') + '</div>' +
      '</div>' +
      '<div class="acct-sec"><h3>' + T('Mon compte', 'My account') + '</h3>' +
        '<div class="acct-row"><div>' + T('Prénom', 'First name') + '<small id="acct-name-ok">' + T('Pour vous appeler par votre prénom', 'So we can call you by name') + '</small></div><input class="acct-inl acct-name" id="acct-name" maxlength="60" autocomplete="given-name" enterkeyhint="done" value="' + nm + '" placeholder="' + T('Votre prénom', 'Your first name') + '"></div>' +
        (canFace ? '<div class="acct-row"><div>' + T('Se connecter avec Face ID', 'Sign in with Face ID') + '<small id="acct-face-msg">' + T('Sans code, sur cet appareil', 'No code, on this device') + '</small></div><button class="acct-btn2" type="button" data-p="face">' + T('Activer', 'Enable') + '</button></div>'
          : hasFace ? '<div class="acct-row"><div>Face ID<small>' + me.passkeys.map(function (p) { return esc(p.name || T('Appareil', 'Device')); }).join(', ') + '</small></div><button class="acct-btn2 lite" type="button" data-p="face-off">' + T('Retirer', 'Remove') + '</button></div>' : '') +
      '</div>' +
      '<div class="acct-foot"><button type="button" data-p="logout">' + T('Se déconnecter', 'Sign out') + '</button><button type="button" data-p="export">' + T('Télécharger mes données', 'Download my data') + '</button><a href="/privacy">' + T('Confidentialité', 'Privacy') + '</a><button type="button" data-p="delete">' + T('Supprimer le compte', 'Delete account') + '</button></div>';
    void unread;
    if (canFace) prepPkRegister();
    w.querySelectorAll('[data-p]').forEach(function (b) { b.addEventListener('click', function () { pageAction(b.getAttribute('data-p'), b); }); });
    // Deux lignes d'auteurs, puis « Voir plus » (Tom, déc. 2026)
    if (!moreAuthors) {
      var chips = w.querySelectorAll('.acct-au'), tops = [];
      chips.forEach(function (c) { if (tops.indexOf(c.offsetTop) === -1) tops.push(c.offsetTop); });
      tops.sort(function (a, b) { return a - b; });
      if (tops.length > 2) {
        chips.forEach(function (c) { if (c.offsetTop > tops[1] && !c.classList.contains('on')) c.hidden = true; });
        var mb = w.querySelector('.acct-more'); if (mb) mb.hidden = false;
      }
    }
    var ni = w.querySelector('#acct-name');
    if (ni) {
      var saveName = function () {
        var n = ni.value.trim(); if (n === (me.name || '')) return;
        api('save', { name: n }).then(function (d) { if (d.me) { keepMe(Object.assign({}, me, { name: d.me.name })); lsSet('passeist_chat_name', d.me.name || ''); var h = w.querySelector('.acct-hello'); if (h) h.textContent = d.me.name ? T('bonjour ', 'hello ') + d.me.name : T('bonjour', 'hello'); var ok = w.querySelector('#acct-name-ok'); if (ok) ok.textContent = T('Enregistré', 'Saved'); } });
      };
      ni.addEventListener('change', saveName);
      ni.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); ni.blur(); } });
    }
    w.querySelectorAll('[data-au]').forEach(function (b) {
      b.addEventListener('click', function () {
        var k = b.getAttribute('data-au'), on = b.getAttribute('aria-pressed') !== 'true';
        var list = picked.filter(function (x) { return x !== k; }); if (on) list.push(k);
        b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); picked = list;
        api('alert', { on: list.length > 0, brands: list }).then(function (d) {
          if (d.alerts) { alerts = d.alerts; var au = alerts.find(function (x) { return x.auto; }); me.authorsAlert = au ? au.brands : null; paintFavBar(); }
        });
      });
    });
    w.querySelectorAll('[data-off]').forEach(function (b) {
      b.addEventListener('click', function () { b.disabled = true; api('alert', { off: b.getAttribute('data-off') }).then(function (d) { if (d.alerts) alerts = d.alerts; renderPage(); keepOpen('acct-d-alerts'); }); });
    });
    w.querySelectorAll('[data-ask]').forEach(function (b) {
      b.addEventListener('click', function () { askAbout(T('Bonjour, une question sur ma commande du ', 'Hello, a question about my order of ') + b.getAttribute('data-ask') + ' : '); });
    });
    ['top', 'bottom', 'shoes'].forEach(function (k) {
      var s = document.getElementById('acct-s-' + k);
      if (s) s.addEventListener('change', saveSizes);
    });
  }
  function keepOpen(id) { var d = document.getElementById(id); if (d) d.open = true; }
  function saveSizes() {
    var sz = { top: val('acct-s-top'), bottom: val('acct-s-bottom'), shoes: val('acct-s-shoes') };
    api('save', { sizes: sz }).then(function (d) { if (d.me) { keepMe(Object.assign({}, me, { sizes: d.me.sizes })); var ok = document.getElementById('acct-s-ok'); if (ok) ok.textContent = T('Enregistré', 'Saved'); } });
  }
  function val(id) { var e = document.getElementById(id); return e ? e.value : ''; }
  function askAbout(text) {
    
    if (typeof openChat === 'function') {
      openChat();
      setTimeout(function () { var ta = document.getElementById('chat-text'); if (ta && !ta.value) { ta.value = text; try { ta.focus(); ta.setSelectionRange(text.length, text.length); } catch (e) {} } }, 120);
    }
  }
  function pageAction(a, b) {
    if (a === 'close') closePage();
    else if (a === 'favs') { if (typeof openFavorites === 'function') openFavorites(); }
    else if (a === 'shop') { if (typeof goPage === 'function') goPage('shop'); try { history.pushState({ t: 'page', p: 'shop' }, '', '/shop'); } catch (e) {} }
    else if (a === 'chat') { if (typeof openChat === 'function') openChat(); }
    else if (a === 'orders') { keepOpen('acct-d-orders'); var d = document.getElementById('acct-d-orders'); if (d) d.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
    else if (a === 'face') pkRegister(b);
    else if (a === 'face-off') { if (confirm(T('Retirer Face ID ? Vous vous reconnecterez avec un code par e-mail.', 'Remove Face ID? You will sign in with an email code.'))) api('pk-remove', {}).then(function (d) { lsSet('passeist_pk', ''); if (d.me) keepMe(d.me); renderPage(); }); }
    else if (a === 'authors') {
      var on = b.getAttribute('aria-checked') !== 'true';
      b.setAttribute('aria-checked', on ? 'true' : 'false'); b.disabled = true;
      setAuthorsAlert(on).then(function () { renderPage(); keepOpen('acct-d-alerts'); });
    }
    else if (a === 'more-authors') { moreAuthors = true; renderPage(); }
    else if (a === 'nl-on' || a === 'nl-off') {
      if (a === 'nl-off' && !confirm(T('Êtes-vous sûr de vouloir vous désabonner ?', 'Are you sure you want to unsubscribe?'))) return;
      b.disabled = true;
      api('newsletter', { on: a === 'nl-on' }).then(function (d) { if (d.ok) newsletter = d.newsletter; renderPage(); }).catch(function () { b.disabled = false; });
    }
    else if (a === 'newsletter') {
      var on2 = b.getAttribute('aria-checked') !== 'true';
      b.setAttribute('aria-checked', on2 ? 'true' : 'false'); b.disabled = true;
      api('newsletter', { on: on2 }).then(function (d) { if (d.ok) newsletter = d.newsletter; renderPage(); keepOpen('acct-d-alerts'); });
    }
    else if (a === 'nl-yes' || a === 'nl-no') {
      b.disabled = true;
      keepMe(Object.assign({}, me, { nlAsked: true }));
      (a === 'nl-yes' ? api('newsletter', { on: true }).then(function (d) { if (d.ok) newsletter = d.newsletter; })
        : api('save', { nlAsked: true })).finally(function () { renderPage(); });
    }
    else if (a === 'name') {
      var n = val('acct-name').trim();
      api('save', { name: n }).then(function (d) { if (d.me) { keepMe(Object.assign({}, me, { name: d.me.name })); lsSet('passeist_chat_name', d.me.name); renderPage(); } });
    }
    else if (a === 'export') {
      api('export').then(function (d) {
        delete d._status;
        var blob = new Blob([JSON.stringify(d, null, 2)], { type: 'application/json' });
        var u = URL.createObjectURL(blob), l = document.createElement('a');
        l.href = u; l.download = 'passeist-mes-donnees.json'; document.body.appendChild(l); l.click(); l.remove();
        setTimeout(function () { URL.revokeObjectURL(u); }, 2000);
      });
    }
    else if (a === 'logout') { api('logout', {}).finally(function () { forget(); closePage(); }); }
    else if (a === 'delete') {
      if (!confirm(T('Supprimer votre compte ? Vos favoris, vos conversations avec passéist et vos alertes seront effacés. Vos commandes restent enregistrées pour la comptabilité. La newsletter, si vous la recevez, se coupe en un clic depuis ses e-mails.', 'Delete your account? Your favourites, your conversations with passéist and your alerts will be erased. Your orders stay recorded for accounting. The newsletter, if you get it, stops in one click from its emails.'))) return;
      api('delete', {}).then(function (d) {
        if (d.ok) { lsSet('passeist_chat_conv', ''); lsSet('passeist_pk', ''); forget(); closePage(); alert(T('Votre compte a été supprimé.', 'Your account has been deleted.')); }
      });
    }
  }
  function setAuthorsAlert(on) {
    return api('alert', { on: on, brands: favBrands() }).then(function (d) {
      if (d.alerts) alerts = d.alerts;
      var auto = (alerts || []).find(function (x) { return x.auto; });
      keepMe(Object.assign({}, me, { authorsAlert: auto ? auto.brands : null }));
      paintFavBar();
    });
  }
  // Vraie page du site, comme la boutique ou les favoris (Tom, déc. 2026) : défilement,
  // pied de page, retour arrière et logo se comportent comme partout ailleurs
  function ensurePage() {
    if (page) return page;
    page = document.createElement('section');
    page.className = 'acct-page'; page.id = 'compte-page';
    page.setAttribute('aria-label', T('Mon compte', 'My account'));
    page.innerHTML = '<div class="acct-wrap"></div>';
    var foot = document.querySelector('footer.footer');
    if (foot) foot.parentNode.insertBefore(page, foot); else document.body.appendChild(page);
    return page;
  }
  function loadMe() {
    api('me').then(function (d) {
      if (d._status !== 200) { if (d._status === 401) { forget(); closePage(); openSheet(); } return; }
      keepMe(Object.assign({}, d.me, { authorsAlert: me && me.authorsAlert }));
      orders = d.orders || []; chat = d.chat || null; alerts = d.alerts || []; newsletter = d.newsletter === undefined ? null : d.newsletter;
      var auto = alerts.find(function (x) { return x.auto; });
      me.authorsAlert = auto ? auto.brands : null;
      if (document.body.dataset.page === 'compte') renderPage();
    }).catch(function () {});
  }
  // Affichée dès que le site passe sur la page « compte » (clic, retour arrière, adresse /compte)
  function syncPage() {
    var on = document.body.dataset.page === 'compte';
    if (on && !token) { if (typeof goPage === 'function') goPage('home'); try { history.replaceState({ t: 'page', p: 'home' }, '', '/'); } catch (e) {} openSheet(); return; }
    if (on) { ensurePage(); if (!page.classList.contains('open')) { page.classList.add('open'); renderPage(); loadMe(); } }
    else if (page) page.classList.remove('open');
  }
  new MutationObserver(syncPage).observe(document.body, { attributes: true, attributeFilter: ['data-page'] });
  function openPage() {
    if (!token) { openSheet(); return; }
    var nav = document.getElementById('mobile-nav'); if (nav && nav.classList.contains('open')) { var c = document.getElementById('mobile-nav-close'); if (c) c.click(); }
    ensurePage();
    if (document.body.dataset.page === 'compte') { page.classList.add('open'); renderPage(); loadMe(); return; }
    if (typeof goPage === 'function') goPage('compte'); else document.body.dataset.page = 'compte';
    if (location.pathname !== '/compte') { try { history.pushState({ t: 'page', p: 'compte' }, '', '/compte'); } catch (e) {} }
    try { document.title = T('Mon compte', 'My account') + ' · passéist'; } catch (e) {}
  }
  // Quitter le compte (déconnexion, suppression) : retour à l'accueil
  function closePage() {
    if (document.body.dataset.page !== 'compte') return;
    if (typeof goPage === 'function') goPage('home');
    try { history.pushState({ t: 'page', p: 'home' }, '', '/'); } catch (e) {}
  }
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && ov && ov.classList.contains('open')) closeSheet(); });
  window.openAccount = function () { if (token) openPage(); else openSheet(); };
  window.acctLogin = function (cb) { if (token) { if (cb) cb(); return; } openSheet(cb); };

  // ───────────── Entrées : menu, icône, bandeau des favoris ─────────────
  function paintEntry() {
    var m = document.getElementById('mnav-acct');
    if (m) { var s = m.querySelector('.t'); if (s) s.textContent = token ? T('Mon compte', 'My account') : T('Se connecter', 'Sign in'); }
    var ic = document.getElementById('topbar-acct');
    paintHomeBand();
    if (ic) { ic.classList.toggle('on', !!token); ic.setAttribute('aria-label', token ? T('Mon compte', 'My account') : T('Se connecter', 'Sign in')); ic.title = ic.getAttribute('aria-label'); }
  }
  var favbar = null;
  function paintFavBar() {
    var head = document.querySelector('#shop-page .shop-header') || document.querySelector('.shop-header');
    if (!head) return;
    if (!favbar) {
      favbar = document.createElement('div'); favbar.className = 'acct-favbar'; favbar.id = 'acct-favbar';
      head.parentNode.insertBefore(favbar, head.nextSibling);
      favbar.addEventListener('click', function (e) {
        var t = e.target.closest('[data-f]'); if (!t) return;
        var a = t.getAttribute('data-f');
        if (a === 'all') { if (typeof goPage === 'function') goPage('shop'); try { history.pushState({ t: 'page', p: 'shop' }, '', '/shop'); } catch (e2) {} return; }
        if (a === 'login') openSheet(function () { if (typeof openFavorites === 'function') openFavorites(); });
        else if (a === 'account') openPage();
        else if (a === 'alert') {
          var on = t.getAttribute('aria-pressed') !== 'true';
          t.disabled = true;
          setAuthorsAlert(on).finally(function () { paintFavBar(); });
        }
      });
    }
    var BELL = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/></svg>';
    var ALL = '<button class="acct-all" type="button" data-f="all">' + T('Tous les articles', 'All pieces') + '</button><br>';
    if (!token) {
      favbar.innerHTML = ALL + '<button class="acct-fl" type="button" data-f="login">' + I_USER + '<u>' + T('Retrouver vos favoris sur tous vos appareils', 'Find your favourites on all your devices') + '</u></button>';
      return;
    }
    var brands = favBrands();
    var on = !!(me && me.authorsAlert);
    if (!brands.length && !on) { favbar.innerHTML = ALL; return; }
    var names = esc((on ? me.authorsAlert : brands).map(titleCase).join(', '));
    favbar.innerHTML = ALL + (on
      ? '<button class="acct-fl on" type="button" data-f="alert" aria-pressed="true">' + BELL + '<span>' + T('Alerte active : ', 'Alert on: ') + names + ' · <u>' + T('désactiver', 'turn off') + '</u></span></button>'
      : '<button class="acct-fl" type="button" data-f="alert" aria-pressed="false">' + BELL + '<u>' + T('Me prévenir des nouvelles pièces ' + (/^[aeiouéèêàâîôû]/i.test(names) ? 'd’' : 'de '), 'Tell me about new pieces from ') + names + '</u></button>');
  }
  window.acctPaintFavBar = paintFavBar;

  var band = null;
  function paintHomeBand() {
    // Entre Explorer et « les auteurs » : l'accueil alterne clair / bleu nuit (Tom, déc. 2026)
    var hb = document.querySelector('.home-brands-strip');
    if (!hb) return;
    if (!band) {
      band = document.createElement('section'); band.className = 'acct-band'; band.id = 'acct-band';
      band.setAttribute('aria-label', T('Compte client', 'Customer account'));
      hb.parentNode.insertBefore(band, hb);
      band.addEventListener('click', function (e) {
        var t = e.target.closest('[data-b]'); if (!t) return;
        if (t.getAttribute('data-b') === 'open') window.openAccount();
      });
    }
    if (token && me) {
      var nf = localFavs().length, nc = localCart().length, act = me.orders ? me.orders.active : 0, parts = [];
      if (nf) parts.push(nf + ' ' + (nf > 1 ? T('favoris', 'favourites') : T('favori', 'favourite')));
      if (nc) parts.push(nc + ' ' + (nc > 1 ? T('pièces au panier', 'pieces in your bag') : T('pièce au panier', 'piece in your bag')));
      if (act) parts.push(act + ' ' + (act > 1 ? T('commandes en route', 'orders on the way') : T('commande en route', 'order on the way')));
      band.innerHTML = '<div class="ttl">' + (me.name ? T('bonjour ', 'hello ') + esc(me.name) : T('votre compte', 'your account')) + '</div>' +
        '<p class="sub">' + (parts.length ? parts.map(function (p, i) { return '<span style="white-space:nowrap">' + p + (i < parts.length - 1 ? ' ·' : '') + '</span>'; }).join(' ') : T('Vos favoris et votre panier vous suivent sur tous vos appareils.', 'Your favourites and bag follow you on all your devices.')) + '</p>' +
        '<button class="cta" type="button" data-b="open">' + T('Mon compte', 'My account') + '</button>';
    } else {
      band.innerHTML = '<div class="ttl">' + T('votre compte', 'your account') + '</div>' +
        '<p class="sub">' + T('Retrouvez vos favoris, votre panier et vos commandes sur tous vos appareils.', 'Find your favourites, your bag and your orders on all your devices.') + '</p>' +
        '<button class="cta" type="button" data-b="open">' + T('Créer', 'Create') + '</button>';
    }
  }

  function addEntries() {
    // Menu mobile : « Se connecter » / « Mon compte »
    var nav = document.getElementById('mobile-nav');
    if (nav && !document.getElementById('mnav-acct')) {
      var a = document.createElement('a');
      a.id = 'mnav-acct'; a.className = 'mnav-acct'; a.href = '/compte';
      a.innerHTML = I_USER + '<span class="t"></span>';
      a.addEventListener('click', function (e) { e.preventDefault(); var c = document.getElementById('mobile-nav-close'); if (c) c.click(); setTimeout(window.openAccount, 60); });
      var foot = nav.querySelector('.mobile-nav-foot');
      nav.insertBefore(a, foot || null);
    }
    // Ordinateur : icône dans la barre du haut, avant les favoris
    var fav = document.querySelector('.topbar .topbar-icon-fav');
    if (fav && !document.getElementById('topbar-acct')) {
      var b = document.createElement('button');
      b.className = 'topbar-icon topbar-icon-acct'; b.id = 'topbar-acct'; b.type = 'button';
      b.innerHTML = I_USER.replace('<svg', '<svg fill="none"') + '<i></i>';
      b.addEventListener('click', window.openAccount);
      fav.parentNode.insertBefore(b, fav);
    }
    paintEntry(); paintFavBar();
  }

  // ───────────── Démarrage ─────────────
  function start() {
    addEntries();
    var u; try { u = new URL(location.href); } catch (e) {}
    // Lien de l'e-mail : /?login=<uid>-<code>
    var lg = u && (u.searchParams.get('login') || new URLSearchParams(window.__qs0 || '').get('login'));
    if (lg && /^[a-f0-9]{24}-\d{6}$/.test(lg)) {
      u.searchParams.delete('login');
      try { history.replaceState(history.state, '', u.pathname + u.search + u.hash); } catch (e) {}
      buildSheet(); step = 'code'; pendingEmail = ''; renderSheet();
      ov.classList.add('open');
      var c = document.getElementById('acct-code'); if (c) c.value = lg.slice(25);
      verify(lg.slice(0, 24), lg.slice(25));
      return;
    }
    if (token) {
      api('whoami').then(function (d) {
        if (d.me) { keepMe(d.me); applyServerFavs(d.me.favorites); applyServerCart(d.me.cart); paintFavBar(); }
      }).catch(function () {});
    }
    if (location.pathname === '/compte') { try { history.replaceState({ t: 'page', p: 'compte' }, '', '/compte'); } catch (e) {} setTimeout(window.openAccount, 0); }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
