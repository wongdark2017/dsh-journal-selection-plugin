#!/usr/bin/env python3
"""Append EI (Compendex) journals that the CAS 2025 table does not list.

Some EI journals have no CAS 2025 quartile at all. They are appended to
data/journals.json with q25/q23 = 0, no IF/WoS/category, EI = 1 and the
publisher from the Compendex source list. The 929 rows are what the
「不在2025分区」 chip shows; they are deliberately not given fake quartiles.

Usage:
    python3 tools/add-ei-unlisted.py --xlsx Compendex_Source_List.xlsx \\
        --source cas-source.json.gz [--data data/journals.json] [--dry-run]

Run tools/build-ei-flags.py first (on the 21,772-row CAS table), then this
script. Requires openpyxl.
"""
import argparse, gzip, json, re, unicodedata
import openpyxl

B36 = '0123456789abcdefghijklmnopqrstuvwxyz'

def digits(v):
    s = re.sub(r'[^0-9Xx]', '', str(v or '')).upper()
    return s if len(s) == 8 else None

def norm(s):
    s = unicodedata.normalize('NFKC', str(s or '')).lower().replace('&', ' and ').replace("'", '').replace('\u2019', '')
    s = re.sub(r'[\(\[\{][^\)\]\}]*[\)\]\}]', ' ', s)
    s = re.sub(r'[^a-z0-9]+', ' ', s)
    return re.sub(r'\s+', ' ', s).strip()

def idx3(i):
    return B36[i // 1296] + B36[(i // 36) % 36] + B36[i % 36]

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--xlsx', required=True)
    ap.add_argument('--source', required=True)
    ap.add_argument('--data', default='data/journals.json')
    ap.add_argument('--dry-run', action='store_true')
    args = ap.parse_args()

    wb = openpyxl.load_workbook(args.xlsx, read_only=True, data_only=True)
    opener = gzip.open if args.source.endswith('.gz') else open
    with opener(args.source, 'rt', encoding='utf-8') as fh:
        src = json.load(fh)
    rows_src = src['journals'] if isinstance(src, dict) and 'journals' in src else src
    cas_issns, cas_titles = set(), set()
    for j in rows_src:
        cas_titles.add(norm(j['journalName']))
        for p in (j.get('issn') or '').replace(';', '/').split('/'):
            d = digits(p)
            if d:
                cas_issns.add(d)
    discontinued = set()
    for row in wb['DISCONTINUED'].iter_rows(min_row=4, values_only=True):
        if not row or not row[0]:
            continue
        for v in (row[1], row[2]):
            d = digits(v)
            if d:
                discontinued.add(d)

    payload = json.load(open(args.data, encoding='utf-8'))
    existing = set(norm(n) for n in payload['names'].split('\n'))
    rows, seen = [], set()
    def add(title, ids, publisher):
        title = str(title or '').strip()
        if not title or '\n' in title:
            return
        key = norm(title)
        if not key or key in seen or key in existing:
            return
        if any(i in cas_issns for i in ids) or key in cas_titles:
            return
        seen.add(key)
        rows.append({'title': title, 'publisher': str(publisher or '').strip()})

    for row in wb['SERIALS'].iter_rows(min_row=3, values_only=True):
        if not row or not row[0]:
            continue
        if str(row[1] or '').strip().lower() != 'journal':
            continue
        ids = [d for d in (digits(row[2]), digits(row[3])) if d]
        if ids and all(i in discontinued for i in ids):
            continue
        add(row[0], ids, row[4])
    for row in wb['CHINESE JRS on SERIALS LIST'].iter_rows(min_row=3, values_only=True):
        if not row or not row[0]:
            continue
        ids = [d for d in (digits(row[0]), digits(row[1])) if d]
        if ids and all(i in discontinued for i in ids):
            continue
        add(row[4] or row[3] or row[0], ids, '')

    print('unlisted EI rows to add:', len(rows))
    if args.dry_run:
        return

    publishers = payload['publishers']
    pub_search = payload['pubSearch']
    pub_by_lower = {p.lower(): i for i, p in enumerate(publishers)}
    def pub_id(name):
        if not name:
            return '---'
        key = name.lower()
        i = pub_by_lower.get(key)
        if i is None:
            i = len(publishers)
            publishers.append(name)
            pub_by_lower[key] = i
            words = re.split(r'[^A-Za-z0-9]+', name)
            ini = ''.join(w[0].upper() for w in words if w and w.lower() not in
                          {'of', 'the', 'and', 'for', 'in', 'on', 'a', 'an', 'at', 'by', 'to'})
            pub_search.append((name.lower() + (' ' + ini.lower() if len(ini) >= 2 else '')).strip())
        return idx3(i)

    names = payload['names'].split('\n')
    assert len(names) == payload['count']
    for r in rows:
        names.append(r['title'])
        payload['q25'] += '0'
        payload['q23'] += '0'
        payload['flags'] += '00'
        payload['field'] += '.'
        payload['minor'] += ''
        payload['if'] += '000'
        payload['wos'] += '0'
        payload['ei'] += '1'
        payload['pub'] += pub_id(r['publisher'])
    if payload['minor']:
        payload['minor'] += '|' * len(rows)
    payload['names'] = '\n'.join(names)
    payload['count'] = len(names)
    payload['withEI'] = int(payload.get('withEI', 0)) + len(rows)
    payload['eiCount'] = int(payload.get('eiCount', 0)) + len(rows)
    payload['withPublisher'] = int(payload.get('withPublisher', 0)) + sum(1 for r in rows if r['publisher'])
    payload['unlisted'] = int(payload.get('unlisted', 0)) + len(rows)
    payload['eiSource'] = ('Compendex Source List (2024-11-01) for CAS titles plus EI journals not in the CAS '
                           '2025 table; WoS/IF/categories are unknown for those unlisted rows')
    out = json.dumps(payload, ensure_ascii=False, separators=(',', ':'))
    open(args.data, 'w', encoding='utf-8').write(out)
    print('new count %d, withEI %d, publishers %d, %d KB' % (
        payload['count'], payload['withEI'], len(publishers), round(len(out.encode()) / 1024)))

if __name__ == '__main__':
    main()
