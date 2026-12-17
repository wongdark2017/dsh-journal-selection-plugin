#!/usr/bin/env python3
"""Stamp the Compendex (EI) flag onto data/journals.json.

Input is the official Compendex Source List (the .xlsx Elsevier publishes: sheets
SERIALS / "CHINESE JRS on SERIALS LIST" / DISCONTINUED) plus the CAS source
table, which carries the ISSNs that data/journals.json deliberately omits.

Matching is ISSN first: a journal counts as EI when any of its print/electronic
ISSNs appears in the Compendex SERIALS list with Source type "Journal", or in
the Chinese-journals sheet. ISSNs listed under DISCONTINUED are dropped first.
A title match is the fallback for the handful of titles whose ISSNs the two
sides spell differently; both sides are reduced to a lowercase,
punctuation-free token string and compared exactly.

Title-only matching is deliberately not used more broadly: similar-looking
titles are often different journals (Polymer vs Polymers, Fuel vs Fuels,
Journal of Optics (United Kingdom) vs Journal of Optics-India, ...), so fuzzy
matching would invent EI flags rather than recover them.

Output: data/journals.json gains
  ei        one character per row, '1' when Compendex indexes the journal
  withEI    number of rows with ei == '1'
  eiCount   same value, kept for the client
  eiSource  the provenance string shown in the plugin

Usage:
    python3 tools/build-ei-flags.py --xlsx <Compendex_Source_List.xlsx> \\
        --source <cas-journals.json[.gz]> [--data data/journals.json] \\
        [--report tools/ei-matches.csv] [--dry-run]

Requires openpyxl.
"""

import argparse
import collections
import csv
import gzip
import json
import re
import unicodedata

import openpyxl

DISCLAIMER = ('Compendex Source List, Journal type, discontinued removed; '
              'matched by ISSN, title as fallback')


def digits(value):
    text = re.sub(r'[^0-9Xx]', '', str(value or '')).upper()
    return text if len(text) == 8 else None


def norm(value):
    text = unicodedata.normalize('NFKC', str(value or '')).lower().replace('&', ' and ')
    text = text.replace("'", '').replace('\u2019', '')
    text = re.sub(r'[\(\[\{][^\)\]\}]*[\)\]\}]', ' ', text)
    text = re.sub(r'[^a-z0-9]+', ' ', text)
    return re.sub(r'\s+', ' ', text).strip()


def read_source(path):
    opener = gzip.open if path.endswith('.gz') else open
    with opener(path, 'rt', encoding='utf-8') as handle:
        data = json.load(handle)
    rows = data['journals'] if isinstance(data, dict) and 'journals' in data else data
    out = {}
    for row in rows:
        out.setdefault(norm(row.get('journalName')), row)
    return out


def read_compendex(path):
    workbook = openpyxl.load_workbook(path, read_only=True, data_only=True)
    issns, titles, labels = set(), {}, {}
    serials = workbook['SERIALS']
    for row in serials.iter_rows(min_row=3, values_only=True):
        if not row or not row[0]:
            continue
        title, source_type = row[0], row[1]
        if str(source_type or '').strip().lower() != 'journal':
            continue
        title_key = norm(title)
        titles.setdefault(title_key, title)
        for value in (row[2], row[3]):
            code = digits(value)
            if code:
                issns.add(code)
                labels[code] = title
    chinese = workbook['CHINESE JRS on SERIALS LIST']
    for row in chinese.iter_rows(min_row=3, values_only=True):
        if not row or not row[0]:
            continue
        english = row[4] or row[3] or row[0]
        titles.setdefault(norm(english), str(english))
        for value in (row[0], row[1]):
            code = digits(value)
            if code:
                issns.add(code)
                labels[code] = str(english)
    discontinued = set()
    for row in workbook['DISCONTINUED'].iter_rows(min_row=4, values_only=True):
        if not row or not row[0]:
            continue
        for value in (row[1], row[2]):
            code = digits(value)
            if code:
                discontinued.add(code)
    return issns - discontinued, titles, labels


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--xlsx', required=True, help='Compendex source list .xlsx')
    parser.add_argument('--source', required=True, help='CAS source table with ISSNs (.json or .json.gz)')
    parser.add_argument('--data', default='data/journals.json')
    parser.add_argument('--report', default='tools/ei-matches.csv')
    parser.add_argument('--dry-run', action='store_true')
    args = parser.parse_args()

    ei_issns, ei_titles, ei_labels = read_compendex(args.xlsx)
    source = read_source(args.source)
    payload = json.load(open(args.data, encoding='utf-8'))
    names = payload['names'].split('\n')

    flags, report = [], []
    kinds = collections.Counter()
    old_ei = payload.get('ei') or ''
    q25 = payload.get('q25') or ''
    for index, name in enumerate(names):
        # Rows appended by add-ei-unlisted.py are not in the CAS source; keep
        # their EI flag instead of clearing it.
        if index < len(q25) and q25[index] == '0' and index < len(old_ei) and old_ei[index] == '1':
            flags.append('1')
            kinds['kept'] += 1
            continue
        record = source.get(norm(name))
        hit, kind, label = False, '', ''
        if record is not None:
            ids = [d for d in (digits(p) for p in (record.get('issn') or '').replace(';', '/').split('/')) if d]
            for code in ids:
                if code in ei_issns:
                    hit, kind, label = True, 'issn', ei_labels.get(code, '')
                    break
        if not hit and norm(name) in ei_titles:
            hit, kind, label = True, 'title', ei_titles[norm(name)]
        flags.append('1' if hit else '0')
        if hit:
            kinds[kind] += 1
            report.append((name, label, kind))

    total = sum(1 for flag in flags if flag == '1')
    print('EI journals: %d / %d (issn %d, title %d)' % (total, len(names), kinds['issn'], kinds['title']))
    if args.dry_run:
        return

    payload['ei'] = ''.join(flags)
    payload['withEI'] = total
    payload['eiCount'] = total
    payload['eiSource'] = DISCLAIMER
    with open(args.data, 'w', encoding='utf-8') as handle:
        json.dump(payload, handle, ensure_ascii=False, separators=(',', ':'))
    with open(args.report, 'w', encoding='utf-8', newline='') as handle:
        writer = csv.writer(handle)
        writer.writerow(['cas_title', 'compendex_title', 'match'])
        writer.writerows(report)
    print('wrote %s and %s' % (args.data, args.report))


if __name__ == '__main__':
    main()
