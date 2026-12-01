#!/usr/bin/env python3
"""Descriptions corrigées sur Vestiaire → fiches du site (Tom, déc. 2026).

La synchro lit chaque nuit la description de toutes les annonces en vente
(tools/synchro_vestiaire.py → $SYNC_REPORT_DIR/descriptions.json, même appel
que la liste des annonces). Quand Tom corrige un texte sur Vestiaire, la fiche du
site est mise à jour ; la version anglaise est vidée pour être retraduite par
tools/translate.py --fill.

Ne touche ni la marque, ni le type, ni le prix : uniquement le texte.
Garde-fou : au-delà de MAX changements d'un coup (format inattendu, bug de
lecture), rien n'est appliqué et la liste est affichée.

    python tools/refresh_descriptions.py [--dry-run] [chemin/descriptions.json]
Sortie GitHub : count=<nombre de fiches mises à jour>
"""
import json, os, re, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from brand_detector import clean_desc_after_brand_extraction

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
INDEX = os.path.join(ROOT, 'index.html')
MAX = 30


def norm(t):
    return re.sub(r'\s+', ' ', str(t or '')).strip().lower()


def body(t):
    """Texte sans la première ligne si elle ne fait qu'annoncer la marque (comparaison)."""
    lines = [l for l in str(t or '').strip().split('\n')]
    if len(lines) > 1 and len(lines[0].strip()) <= 40 and not re.search(r'[.:!?]', lines[0]):
        return norm('\n'.join(lines[1:]))
    return norm(t)


def output(count):
    gh = os.environ.get('GITHUB_OUTPUT')
    if gh:
        with open(gh, 'a') as f:
            f.write(f'count={count}\n')


def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    dry = '--dry-run' in sys.argv
    src = args[0] if args else os.path.join(os.environ.get('SYNC_REPORT_DIR', '/tmp/sync_reports'), 'descriptions.json')
    try:
        vc = json.load(open(src))
    except Exception as e:
        print(f'Pas de descriptions à comparer ({e})'); output(0); return
    if len(vc) < 50:
        print(f'Seulement {len(vc)} descriptions lues : lecture incomplète, rien n\'est modifié'); output(0); return

    lines = open(INDEX, encoding='utf-8').read().split('\n')
    changes = []
    for i, raw in enumerate(lines):
        if not raw.lstrip().startswith('{"id": "'):
            continue
        try:
            p = json.loads(raw.strip().rstrip(','))
        except Exception:
            continue
        new = (vc.get(str(p.get('id'))) or '').strip()
        if not new:
            continue
        old = p.get('desc') or ''
        # Identique (aux espaces près, avec ou sans la ligne de la marque) : rien à faire
        if norm(old) in (norm(new), body(new)) or body(old) == body(new):
            continue
        # Annonce rédigée en anglais sur Vestiaire, traduite en français sur le site
        if norm(p.get('desc_en')) in (norm(new), body(new)):
            continue
        clean = clean_desc_after_brand_extraction(new, p.get('brand', '')).strip() or new
        changes.append((i, raw, p, clean))

    print(f'{len(vc)} descriptions Vestiaire lues · {len(changes)} fiche(s) à mettre à jour')
    for _, _, p, clean in changes[:40]:
        print(f'  {p["id"]}  {p.get("brand", "")} · {p.get("type", "")}')
        print(f'     avant : {norm(p.get("desc"))[:110]}')
        print(f'     après : {norm(clean)[:110]}')
    if len(changes) > MAX:
        print(f'!! {len(changes)} changements d\'un coup (> {MAX}) : rien n\'est appliqué, à vérifier')
        output(0); return
    if dry or not changes:
        output(0); return

    for i, raw, p, clean in changes:
        p['desc'] = clean
        p['desc_en'] = ''          # retraduit par translate.py --fill
        indent = raw[:len(raw) - len(raw.lstrip())]
        lines[i] = indent + json.dumps(p, ensure_ascii=False) + (',' if raw.rstrip().endswith(',') else '')
    open(INDEX, 'w', encoding='utf-8').write('\n'.join(lines))
    print(f'{len(changes)} fiche(s) mise(s) à jour')
    output(len(changes))


if __name__ == '__main__':
    main()
