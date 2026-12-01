// État d'un colis Boxtal → étape lisible (messagerie « Suivi des ventes » et compte client)
const TRACK = {
  mondial: n => 'https://www.mondialrelay.fr/suivi-de-colis/?numeroExpedition=' + encodeURIComponent(n),
  colissimo: n => 'https://www.laposte.fr/outils/suivre-vos-envois?code=' + encodeURIComponent(n),
  poste: n => 'https://www.laposte.fr/outils/suivre-vos-envois?code=' + encodeURIComponent(n),
  chrono: n => 'https://www.chronopost.fr/tracking-no-cms/suivi-page?listeNumerosLT=' + encodeURIComponent(n),
  ups: n => 'https://www.ups.com/track?tracknum=' + encodeURIComponent(n),
  dhl: n => 'https://www.dhl.com/fr-fr/home/suivi.html?tracking-id=' + encodeURIComponent(n),
};
const trackUrl = (carrier, n) => { const k = Object.keys(TRACK).find(k => String(carrier || '').toLowerCase().includes(k)); return k && n ? TRACK[k](n) : ''; };

function step(st) {
  const s = (String(st.status || '') + ' ' + String(st.label || '')).toUpperCase();
  if (/DELIVERED|LIVR|DISTRIBU|REMIS/.test(s)) return { key: 'delivered', text: 'Livré' };
  if (/PICKUP|RELAY|RELAIS|AVAILABLE|DISPONIBLE|RETRAIT/.test(s)) return { key: 'pickup', text: 'Au point relais' };
  if (/RETURN|RETOUR|FAIL|ECHEC|ÉCHEC|INCIDENT|ANOMAL|LOST|PERDU/.test(s)) return { key: 'problem', text: 'Problème' };
  if (/OUT_FOR|EN COURS DE LIVRAISON|TOURN/.test(s)) return { key: 'out', text: 'En livraison' };
  if (/TRANSIT|SHIPPED|EXPEDI|ACHEMIN|PRIS EN CHARGE|DEPOSIT|DÉPOS/.test(s)) return { key: 'transit', text: 'En route' };
  if (/ANNOUNCED|PENDING|CREATED|ANNONC|PREPAR/.test(s)) return { key: 'label', text: 'Bordereau créé' };
  return { key: 'transit', text: st.label || st.status || 'Suivi reçu' };
}

module.exports = { step, trackUrl };
