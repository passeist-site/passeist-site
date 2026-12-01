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
import json, os, re, sys, unicodedata

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from brand_detector import clean_desc_after_brand_extraction

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
INDEX = os.path.join(ROOT, 'index.html')
MAX = 15          # fiches relues en entier par nuit (le reste suit les nuits suivantes)


def norm(t):
    return re.sub(r'\s+', ' ', str(t or '')).strip().lower()


def key(t, brand=''):
    """Empreinte de comparaison : sans accents, ponctuation, espaces ni marque en tête.
    La liste rapide de Vestiaire perd des accents (« tres », « debut ») : elle sert
    seulement à repérer une vraie correction, jamais de texte publié."""
    t = unicodedata.normalize('NFKD', str(t or '').lower())
    t = re.sub(r'[^a-z0-9]', '', ''.join(c for c in t if not unicodedata.combining(c)))
    for b in {brand, brand.split(' BY ')[0], brand.split(' ')[0] if len(brand.split(' ')[0]) > 4 else ''}:
        bk = re.sub(r'[^a-z0-9]', '', unicodedata.normalize('NFKD', b.lower()).encode('ascii', 'ignore').decode())
        if bk and t.startswith(bk):
            t = t[len(bk):]
            break
    return t


def full_text(path):
    """Texte complet, avec ses accents, lu sur la page de l'annonce (même outil que l'import)."""
    from import_vestiaire import fetch_meta
    m = fetch_meta('https://fr.vestiairecollective.com' + path) or {}
    return (m.get('originalDescription') or '').strip()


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
        brand = p.get('brand', '')
        if key(p.get('desc'), brand) == key(new, brand):
            continue
        # Annonce rédigée en anglais sur Vestiaire, traduite en français sur le site
        if key(p.get('desc_en'), brand) == key(new, brand):
            continue
        changes.append((i, raw, p, new))

    print(f'{len(vc)} descriptions Vestiaire lues · {len(changes)} fiche(s) corrigée(s) sur Vestiaire')
    for _, _, p, new in changes[:40]:
        a, b = key(p.get('desc'), p.get('brand', '')), key(new, p.get('brand', ''))
        k = next((j for j in range(min(len(a), len(b))) if a[j] != b[j]), min(len(a), len(b)))
        print(f'  {p["id"]}  {p.get("brand", "")} · {p.get("type", "")}   site « …{a[max(0,k-25):k+35]}… »  /  Vestiaire « …{b[max(0,k-25):k+35]}… »')
    if dry or not changes:
        output(0); return

    done = []
    for i, raw, p, new in changes[:MAX]:
        try:
            text = full_text(p.get('path') or '')
        except Exception as e:
            print(f'  {p["id"]} : page illisible ({e})'); continue
        # Le texte complet doit bien être celui repéré (sinon : rien)
        if not text or key(text, p.get('brand', '')) != key(new, p.get('brand', '')):
            print(f'  {p["id"]} : texte complet différent de la liste, ignoré'); continue
        clean = clean_desc_after_brand_extraction(text, p.get('brand', '')).strip() or text
        done.append((i, raw, p, clean))
    changes = done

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
