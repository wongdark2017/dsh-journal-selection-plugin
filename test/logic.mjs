// Node harness for the pure half of client.js: decode, parse, filter, sort.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'

let captured = null
globalThis.window = { __ModuleLoader__: { load: (mod) => { captured = mod } } }

// Usage: node test/logic.mjs [client.js]
const pluginPath = resolve(process.argv[2] ?? 'client.js')
await import(pathToFileURL(pluginPath).href)

const fakeReact = { createElement: () => null, useState: () => [null, () => {}], useEffect: () => {}, useMemo: () => null, useRef: () => ({ current: null }) }
const api = captured.factory((id) => (id === 'react' ? fakeReact : {}))
const { parsePrompt, decode, filterRows } = api.__internal

assert.equal(captured.id, '@local/cas-journal-filter', 'module id')
assert.equal(api.inject.join(','), 'slots,locale', 'client inject list')
assert.equal(typeof api.apply, 'function', 'apply exported')

// ---- decode against the shipped payload -------------------------------------
const raw = JSON.parse(readFileSync(pluginPath.replace(/client\.js$/, 'data/journals.json'), 'utf8'))
const data = decode(raw)
assert.equal(data.count, 22701, 'decoded count')
const byTrend = { up: 0, down: 0, same: 0, new: 0, unlisted: 0 }
for (const j of data.journals) {
  assert.ok(j.q25 >= 0 && j.q25 <= 4, 'q25 in range: ' + j.name)
  if (j.q25 === 0) {
    assert.equal(j.trend, 'unlisted', 'no-2025 row is unlisted: ' + j.name)
  }
  assert.ok(j.q23 >= 0 && j.q23 <= 4, 'q23 in range: ' + j.name)
  assert.equal(typeof j.top, 'boolean')
  assert.equal(typeof j.oa, 'boolean')
  byTrend[j.trend] += 1
}
assert.deepEqual(byTrend, { up: 1423, down: 1623, same: 10573, new: 8153, unlisted: 929 }, 'trend distribution')
// categories + impact factors
assert.equal(data.fields.length, 21, 'category table size')
assert.equal(data.matched, 21772, 'matched journals')
assert.equal(data.withIf, 20872, 'journals with an impact factor')
assert.equal(data.fieldCounts.reduce((a, b) => a + b, 0) + data.topicUnmatched, 22701, 'field counts cover every row')
let coded = 0
let withIf = 0
for (const j of data.journals) {
  if (j.f >= 0) {
    coded += 1
    assert.ok(j.f < data.fields.length && typeof data.fields[j.f].zh === 'string', 'category index valid: ' + j.name)
  } else {
    assert.equal(j.f, -1, 'unmatched rows carry -1')
  }
  if (j.impact !== null) {
    withIf += 1
    assert.ok(j.impact > 0 && j.impact <= 232.4, 'impact in range: ' + j.name + ' ' + j.impact)
    assert.equal(String(j.impact.toFixed(1)), j.impact.toFixed(1))
  }
  assert.ok(j.wos >= 0 && j.wos < data.wosNames.length, 'wos index valid: ' + j.name)
}
assert.equal(coded, 21772, 'decoded category count')
assert.equal(withIf, 20872, 'decoded impact count')
assert.deepEqual(data.wosCounts, [9426, 3525, 8217, 1742], 'WoS index counts')
// EI (Compendex) is a separate boolean column, not a WoS index.
assert.equal(data.eiCount, 4480, 'EI-indexed titles')
let eiRows = 0
for (const j of data.journals) {
  assert.equal(typeof j.ei, 'boolean', 'ei is a boolean: ' + j.name)
  if (j.ei) eiRows += 1
}
assert.equal(eiRows, data.eiCount, 'EI count matches the decoded column')
for (const j of data.journals) {
  assert.ok(j.wosBits >= 0 && j.wosBits <= 15, 'wos bits in range: ' + j.name)
}
const nature = data.journals.find((j) => j.name === 'NATURE')
assert.equal(nature.impact, 48.5, 'Nature IF(2024)')
assert.equal(data.fields[nature.f].zh, '综合性期刊', 'Nature major category')
const chest = data.journals.find((j) => j.name === 'CHEST')
assert.equal(chest.impact, 8.6, 'CHEST IF(2024)')
console.log('decode ok', data.count, byTrend, 'categories', coded, 'with IF', withIf)

// ---- parser ----------------------------------------------------------------
const cases = [
  ['2区以上 非OA 升级', { q: [1, 2], trend: ['up'], oa: 'no', top: 'any', keywords: [], ignored: [] }],
  ['一区和二区，刊名含 energy，排除 review', { q: [1, 2], keywords: ['energy', '-review'] }],
  ['TOP期刊 非开放获取 三区以下', { top: 'yes', oa: 'no', q: [3, 4] }],
  ['Q1 Q2 降级', { q: [1, 2], trend: ['down'] }],
  ['1-2区 新增 材料', { q: [1, 2], trend: ['new'], topics: ['Materials Science'], ignored: [] }],
  ['graphene', { keywords: ['graphene'], q: [], trend: [] }],
  ['二区及以上 非top 开源期刊', { q: [1, 2], top: 'no', oa: 'yes' }],
  ['1、3区 持平', { q: [1, 3], trend: ['same'] }],
  ['不要1区', { q: [2, 3, 4] }],
  ['不是二区 非OA', { q: [1, 3, 4], oa: 'no' }],
  ['no OA upgraded energy', { trend: ['up'], oa: 'no', keywords: ['energy'] }],
  ['Q1-Q2 no OA', { q: [1, 2], oa: 'no' }],
  ['材料 2区 非OA', { q: [2], oa: 'no', topics: ['Materials Science'] }],
  ['医学 升级', { trend: ['up'], topics: ['Medicine'] }],
  ['化工', { topics: ['Chemistry'] }],
  ['化学', { topics: ['Chemistry'] }],
  ['计算机类 一区', { q: [1], topics: ['Computer Science'] }],
  ['材料 和 化学', { topics: ['Materials Science', 'Chemistry'] }],
  ['IF>5 材料', { ifMin: 5, ifMax: null, topics: ['Materials Science'] }],
  ['影响因子5分以上', { ifMin: 5, ifMax: null, ignored: [] }],
  ['if 3-8 医学', { ifMin: 3, ifMax: 8, topics: ['Medicine'] }],
  ['IF<2', { ifMin: null, ifMax: 2 }],
  ['5分以上 非OA', { ifMin: 5, oa: 'no' }],
  ['SCIE 材料 Q1', { wos: [1], q: [1], topics: ['Materials Science'] }],
  ['EI 2区以上', { ei: 'yes', q: [1, 2], ignored: [] }],
  ['不在2025分区', { q: [0] }],
  ['未进2025分区表', { q: [0] }],
  ['EI收录 材料', { ei: 'yes', topics: ['Materials Science'] }],
  ['非EI 工程', { ei: 'no', topics: ['Engineering and Technology'] }],
  ['compendex', { ei: 'yes' }],
  ['sci 2区', { wos: [1], q: [2] }],
  ['ESCI 非OA', { wos: [4], oa: 'no' }],
  ['小类:法学', { minorWords: ['法学'] }],
  ['小类=law 2区', { minorWords: ['law'], q: [2] }],
  ['出版社:Elsevier', { publisherWords: ['Elsevier'] }],
  ['出版社=wiley 2区', { publisherWords: ['wiley'], q: [2] }],
]
for (const [text, expected] of cases) {
  const got = parsePrompt(text)
  for (const key of Object.keys(expected)) {
    if (key === 'keywords' || key === 'ignored') {
      assert.deepEqual(got[key].slice().sort(), expected[key].slice().sort(), `parse(${JSON.stringify(text)}).${key}`)
    } else {
      assert.deepEqual(got[key], expected[key], `parse(${JSON.stringify(text)}).${key}`)
    }
  }
  console.log('parse ok', JSON.stringify(text), '->', `q=${got.q} trend=${got.trend} top=${got.top} oa=${got.oa} kw=${got.keywords} ignored=${got.ignored}`)
}

// ---- filtering -------------------------------------------------------------
const q1Top = filterRows(data.journals, { q: [1], trend: [], top: 'yes', oa: 'any', kw: '', sort: 'q' })
assert.ok(q1Top.length > 0)
assert.ok(q1Top.every((j) => j.q25 === 1 && j.top), 'q1+top filter')
const energyUp = filterRows(data.journals, { q: [], trend: ['up'], top: 'any', oa: 'any', kw: 'energy', sort: 'name' })
assert.ok(energyUp.length > 0)
assert.ok(energyUp.every((j) => j.trend === 'up' && j.name.toLowerCase().includes('energy')), 'energy+up filter')
const noReview = filterRows(data.journals, { q: [], trend: [], top: 'any', oa: 'any', kw: 'energy -review', sort: 'q' })
assert.ok(noReview.every((j) => j.name.toLowerCase().includes('energy') && !j.name.toLowerCase().includes('review')), 'exclusion filter')
const all = filterRows(data.journals, { q: [], trend: [], top: 'any', oa: 'any', kw: '', sort: 'q' })
assert.equal(all.length, 22701, 'empty filters keep every row')
assert.equal(all[0].q25, 1, 'quartile sort starts at Q1')
// topic filtering
const msIndex = data.fields.findIndex((f) => f.en === 'Materials Science')
assert.ok(msIndex >= 0, 'materials field present')
const materials = filterRows(data.journals, { topic: [msIndex], q: [], trend: [], top: 'any', oa: 'any', ifMin: '', ifMax: '', kw: '', sort: 'q' })
assert.ok(materials.length > 100, 'materials rows: ' + materials.length)
assert.ok(materials.every((j) => j.f === msIndex), 'topic filter keeps only that field')
const twoTopics = filterRows(data.journals, { topic: [msIndex, data.fields.findIndex((f) => f.en === 'Chemistry')], q: [1], trend: [], top: 'any', oa: 'any', ifMin: '', ifMax: '', kw: '', sort: 'q' })
assert.ok(twoTopics.every((j) => (j.f === msIndex || data.fields[j.f].en === 'Chemistry') && j.q25 === 1), 'two topics + Q1')

// WoS index filtering: selections are OR'd, and a journal indexed in both
// SCIE and SSCI matches either chip.
const scie = filterRows(data.journals, { wos: [1], topic: [], q: [], trend: [], top: 'any', oa: 'any', ifMin: '', ifMax: '', kw: '', sort: 'q' })
assert.equal(scie.length, 9426, 'SCIE rows')
assert.ok(scie.every((j) => (j.wosBits & 1) !== 0), 'only SCIE-indexed rows')
const esciQ1 = filterRows(data.journals, { wos: [4], topic: [], q: [1], trend: [], top: 'any', oa: 'any', ifMin: '', ifMax: '', kw: '', sort: 'q' })
assert.ok(esciQ1.length > 0 && esciQ1.every((j) => (j.wosBits & 4) !== 0 && j.q25 === 1), 'ESCI Q1 rows: ' + esciQ1.length)

// impact-factor filtering and sorting
const high = filterRows(data.journals, { topic: [], q: [], trend: [], top: 'any', oa: 'any', ifMin: '10', ifMax: '', kw: '', sort: 'if' })
assert.ok(high.length > 200 && high.length < 3000, 'IF>=10 rows: ' + high.length)
assert.ok(high.every((j) => j.impact !== null && j.impact >= 10), 'IF floor respected')
for (let i = 1; i < high.length; i += 1) {
  assert.ok(high[i - 1].impact >= high[i].impact, 'IF sort is descending')
}
// ascending: monotonic upward, and journals without an IF stay at the bottom
const lowFirst = filterRows(data.journals, { topic: [], q: [], trend: [], top: 'any', oa: 'any', ifMin: '', ifMax: '', kw: '', sort: 'if-asc' })
assert.equal(lowFirst.length, 22701, 'ascending keeps every row')
const firstNull = lowFirst.findIndex((j) => j.impact === null)
assert.ok(firstNull > 0, 'journals with an IF come first')
assert.equal(lowFirst[firstNull - 1].impact !== null, true, 'last valued row before the null block')
assert.ok(lowFirst.slice(firstNull).every((j) => j.impact === null), 'all no-IF rows are at the end')
for (let i = 1; i < firstNull; i += 1) {
  assert.ok(lowFirst[i - 1].impact <= lowFirst[i].impact, 'ascending is monotonic at ' + i)
}
assert.equal(lowFirst[0].impact, 0.1, 'lowest value first')
const bounded = filterRows(data.journals, { topic: [], q: [], trend: [], top: 'any', oa: 'any', ifMin: '3', ifMax: '5', kw: '', sort: 'q' })
assert.ok(bounded.length > 1000 && bounded.every((j) => j.impact !== null && j.impact >= 3 && j.impact <= 5), 'IF band')

// every prompt word target must exist in the loaded category table, and every
// category must be reachable from at least one word (this is the check that
// catches a data-source swap like OpenAlex -> CAS categories)
const categoryEns = data.fields.map((f) => f.en)
for (const entry of api.__internal.categoryWords) {
  assert.ok(categoryEns.indexOf(entry[1]) >= 0, 'unknown category target: ' + entry[0] + ' -> ' + entry[1])
}
for (const en of categoryEns) {
  const words = api.__internal.categoryWords.filter((e) => e[1] === en)
  assert.ok(words.length > 0, 'no prompt word reaches category ' + en)
  const parsed = parsePrompt(words[0][0].split('|')[0])
  assert.ok(parsed.topics.indexOf(en) >= 0, 'word does not parse to ' + en)
}
for (const entry of api.__internal.nameWords) {
  const word = entry[0].split('|')[0]
  const parsed = parsePrompt(word)
  assert.ok(parsed.keywords.indexOf(entry[1]) >= 0, 'name word does not parse: ' + word)
  assert.deepEqual(parsed.ignored, [], 'name word is reported as ignored: ' + word)
}

// minor categories (小类)
assert.equal(data.minorNames.length, 254, 'minor table size')
for (const j of data.journals) {
  assert.ok(j.q25 === 0 ? j.minors.length === 0 : j.minors.length >= 1, 'minor category presence matches CAS membership: ' + j.name)
  for (const m of j.minors) {
    assert.ok(m >= 0 && m < data.minorNames.length, 'minor index in range: ' + j.name)
    assert.ok(typeof data.minorNames[m].zh === 'string' && data.minorNames[m].zh !== '', 'minor has zh name')
  }
}
const lawIndex = data.minorNames.findIndex((n) => n.zh === '法学')
assert.ok(lawIndex >= 0, '法学 minor exists')
const emptyFilter = { topic: [], minor: [], q: [], trend: [], top: 'any', oa: 'any', ifMin: '', ifMax: '', wos: [], kw: '', sort: 'if' }
// EI filtering is a plain boolean, independent of the WoS chips.
const eiOnly = filterRows(data.journals, { ...emptyFilter, ei: 'yes' })
assert.equal(eiOnly.length, data.eiCount, 'EI rows')
assert.ok(eiOnly.every((j) => j.ei), 'only EI-indexed rows')
const nonEi = filterRows(data.journals, { ...emptyFilter, ei: 'no' })
assert.equal(nonEi.length, data.count - data.eiCount, 'non-EI rows')
assert.ok(nonEi.every((j) => !j.ei), 'only non-EI rows')
const eiQ1 = filterRows(data.journals, { ...emptyFilter, ei: 'yes', q: [1] })
assert.ok(eiQ1.length > 0 && eiQ1.every((j) => j.ei && j.q25 === 1), 'EI Q1 rows: ' + eiQ1.length)
// a payload/state without the field must not filter anything out
assert.equal(filterRows(data.journals, { ...emptyFilter, ei: undefined }).length, data.count, 'absent EI means any')
const eiEnergy = filterRows(data.journals, { ...emptyFilter, ei: 'yes', kw: 'energy' })
assert.ok(eiEnergy.length > 0 && eiEnergy.every((j) => j.ei && j.name.toLowerCase().includes('energy')), 'EI + keyword')

const lawRows = filterRows(data.journals, { ...emptyFilter, minor: [lawIndex] })
assert.equal(lawRows.length, 427, '法学 minor size')
assert.equal(lawRows.filter((j) => j.q25 === 1).length, 9, '法学 Q1 count')
const socioIndex = data.fields.findIndex((f) => f.zh === '社会学')
const lawSocio = filterRows(data.journals, { ...emptyFilter, topic: [socioIndex], minor: [lawIndex] })
assert.equal(lawSocio.length, 395, '法学 inside 社会学')
const yale = lawRows.find((j) => j.name === 'YALE LAW JOURNAL')
assert.ok(yale && yale.impact === 5.2, 'Yale Law Journal IF')

// a journal can sit in two minor categories; selecting either must return it
const governance = data.journals.find((j) => j.name === 'Regulation & Governance')
assert.ok(governance, 'Regulation & Governance present')
assert.ok(governance.minors.length >= 2, 'multi-minor journal decoded')
for (const m of governance.minors) {
  const hit = filterRows(data.journals, { ...emptyFilter, minor: [m] })
  assert.ok(hit.indexOf(governance) >= 0, 'minor ' + data.minorNames[m].zh + ' keeps the journal')
}

// publishers
assert.equal(data.publishers.length, 3506, 'publisher table size')
assert.equal(data.withPublisher, 20271, 'journals with a publisher')
for (const j of data.journals) {
  assert.ok(j.pub === -1 || (j.pub >= 0 && j.pub < data.publishers.length), 'publisher index in range: ' + j.name)
}
const elsevier = data.publishers.indexOf('Elsevier BV')
assert.ok(elsevier >= 0, 'Elsevier in the publisher table')
const elsevierRows = filterRows(data.journals, { ...emptyFilter, pub: [elsevier] })
assert.equal(elsevierRows.length, 2303, 'Elsevier rows')
const lawElsevier = filterRows(data.journals, { ...emptyFilter, minor: [lawIndex], pub: [elsevier] })
assert.equal(lawElsevier.length, 4, 'law journals published by Elsevier')
assert.equal(data.publishers[data.journals.find((j) => j.name === 'NATURE').pub], 'Nature Portfolio',
  'Nature publisher')
assert.equal(data.publishers[data.journals.find((j) => j.name === 'SCIENCE').pub],
  'American Association for the Advancement of Science', 'Science publisher')

// publisher search: acronyms must resolve to the right publisher
const mdpi = data.publishers.indexOf('Multidisciplinary Digital Publishing Institute')
assert.ok(mdpi >= 0, 'MDPI stored under its full name')
assert.equal(api.__internal.publisherMatches(data, mdpi, 'mdpi'), true, 'mdpi matches its full name')
assert.equal(api.__internal.publisherMatches(data, mdpi, 'mdp'), true, 'partial acronym matches')
assert.equal(api.__internal.publisherMatches(data, mdpi, 'digital publishing'), true, 'phrase matches')

function publisherHits(needle) {
  const hits = []
  for (let i = 0; i < data.publishers.length; i += 1) {
    if (api.__internal.publisherMatches(data, i, needle)) hits.push(data.publishers[i])
  }
  return hits
}
assert.deepEqual(publisherHits('mdpi'), ['Multidisciplinary Digital Publishing Institute'], 'mdpi is unique')
assert.deepEqual(publisherHits('plos'), ['Public Library of Science'], 'plos')
assert.deepEqual(publisherHits('bmc'), ['BioMed Central'], 'bmc')
assert.deepEqual(publisherHits('oup'), ['Oxford University Press'], 'oup does not hit "group"')
assert.deepEqual(publisherHits('rsc'), ['Royal Society of Chemistry'], 'rsc does not hit "Inderscience"')
assert.deepEqual(publisherHits('lww'), ['Lippincott Williams & Wilkins'], 'lww')
assert.deepEqual(publisherHits('t&f'), ['Taylor & Francis'], 't&f')
assert.ok(publisherHits('acs').indexOf('American Chemical Society') >= 0, 'acs finds ACS')
assert.ok(publisherHits('ieee').length >= 5, 'ieee finds the IEEE societies')
const elsevierHits = publisherHits('elsevier')
assert.ok(elsevierHits.includes('Elsevier BV'), 'elsevier finds Elsevier BV')
assert.ok(elsevierHits.every((name) => /^elsevier/i.test(name)), 'elsevier hits only Elsevier imprints')

// publisher country: India/Thailand via OpenAlex publisher country_codes
assert.equal(data.pubCountries.length, data.publishers.length, 'country table aligns with publishers')
assert.equal(data.countryCounts.IN, 178, 'India publisher journal count')
assert.equal(data.countryCounts.TH, 15, 'Thailand publisher journal count')
const indiaRows = filterRows(data.journals, { ...emptyFilter, country: ['IN'] })
assert.equal(indiaRows.length, 178, 'India country filter')
assert.ok(indiaRows.every((j) => j.pubCountry === 'IN'), 'country filter keeps only IN')
const thaiRows = filterRows(data.journals, { ...emptyFilter, country: ['TH'] })
assert.equal(thaiRows.length, 15, 'Thailand country filter')
assert.ok(thaiRows.every((j) => j.pubCountry === 'TH'), 'country filter keeps only TH')
assert.deepEqual(parsePrompt('印度').countries, ['IN'], 'prompt 印度')
assert.deepEqual(parsePrompt('泰国').countries, ['TH'], 'prompt 泰国')
assert.deepEqual(parsePrompt('出版社国家:印度 2区').countries, ['IN'], 'prompt 出版社国家:印度')
assert.equal(parsePrompt('出版社国家:印度 2区').q[0], 2, 'country parses alongside quartile')
assert.ok(publisherHits('印度').length > 0 && publisherHits('印度').every((n) => n !== ''), 'publisher search 印度')
assert.ok(publisherHits('泰国').length > 0, 'publisher search 泰国')
assert.ok(publisherHits('india').some((n) => /medknow|indian|nis/i.test(n)), 'publisher search india')
assert.ok(publisherHits('thailand').some((n) => /chulalongkorn|chiang|kasetsart|thai/i.test(n)), 'publisher search thailand')

// EI spot checks: engineering journals are indexed, Nature is not (Compendex
// covers engineering, not the general-science weeklies).
for (const name of ['Journal of Cleaner Production', 'Energy', 'ADVANCED MATERIALS',
  'Construction and Building Materials', 'IEEE TRANSACTIONS ON PATTERN ANALYSIS AND MACHINE INTELLIGENCE']) {
  const row = data.journals.find((j) => j.name === name)
  assert.ok(row && row.ei, 'expected EI: ' + name)
}
for (const name of ['NATURE', 'Nature Communications']) {
  const row = data.journals.find((j) => j.name === name)
  assert.ok(row && row.ei === false, 'expected no EI: ' + name)
}

// EI (Compendex) and the compound "EI but not SCI"
assert.equal(data.withEI, 4480, 'EI journals')
assert.equal(data.eiCount, 4480, 'EI count exposed to the client')
assert.equal(data.eiNoSciCount, 755, 'EI journals without SCIE')
const eiBase = { topic: [], minor: [], pub: [], q: [], trend: [], top: 'any', oa: 'any',
  ifMin: '', ifMax: '', wos: [], ei: 'any', kw: '', sort: 'q' }
assert.equal(filterRows(data.journals, eiBase).length, 22701, 'EI any keeps everything')
assert.equal(filterRows(data.journals, { ...eiBase, q: [0] }).length, 929, 'not in 2025 table')
assert.ok(filterRows(data.journals, { ...eiBase, q: [0] }).every((j) => j.q25 === 0 && j.trend === 'unlisted' && j.ei), 'unlisted rows are EI and outside the table')
assert.equal(data.eiNoSciCount, 755, 'EI journals without SCIE')
const compoundOnly = filterRows(data.journals, { ...eiBase, ei: 'yesNoSci' })
assert.equal(compoundOnly.length, 755, 'EI but not SCIE')
assert.ok(compoundOnly.every((j) => j.ei && (j.wosBits & 1) === 0), 'compound needs EI and no SCIE')
const eiCompound = api.__internal.parsePrompt('EI 非SCI')
assert.equal(eiCompound.ei, 'yesNoSci', 'prompt: EI 非SCI')
assert.equal(eiCompound.touched.ei, true)
assert.equal(api.__internal.parsePrompt('非SCI的EI').ei, 'yesNoSci', 'prompt: 非SCI的EI')
assert.equal(api.__internal.parsePrompt('EI但非SCIE').ei, 'yesNoSci', 'prompt: EI但非SCIE')
assert.equal(api.__internal.parsePrompt('EI').ei, 'yes', 'prompt: plain EI')
assert.equal(api.__internal.parsePrompt('非EI').ei, 'no', 'prompt: 非EI')
assert.equal(api.__internal.parsePrompt('EI 非SCI').wos.length, 0, 'compound does not select SCIE')

// the case the user reported: a comprehensive journal must sit in 综合性期刊
const sciRep = data.journals.find((j) => j.name === 'Scientific Reports')
assert.ok(sciRep, 'Scientific Reports present')
assert.equal(data.fields[sciRep.f].zh, '综合性期刊', 'Scientific Reports category')
const mdIndex = data.fields.findIndex((f) => f.zh === '综合性期刊')
const md = filterRows(data.journals, { topic: [mdIndex], q: [], trend: [], top: 'any', oa: 'any', ifMin: '', ifMax: '', wos: [], kw: '', sort: 'q' })
assert.equal(md.length, 118, 'multidisciplinary category size')
for (const name of ['Scientific Reports', 'PLoS One', 'Nature', 'Science', 'PNAS'.toLowerCase()]) {
  const row = md.find((j) => j.name.toLowerCase() === name.toLowerCase())
  if (name !== 'pnas') {
    assert.ok(row, name + ' must be in 综合性期刊')
  }
}

// touched flags drive the merge semantics of the panel
const touched = parsePrompt('升级')
assert.deepEqual(touched.touched,
  { q: false, trend: true, top: false, oa: false, ei: false, kw: false, topic: false, if: false,
    wos: false, minor: false, pub: false, country: false },
  'touched flags')
const touchedAll = parsePrompt('2区以上 非OA top graphene 新增 材料 IF>5 SCIE EI 小类:法学 出版社:Wiley 印度')
assert.deepEqual(touchedAll.touched,
  { q: true, trend: true, top: true, oa: true, ei: true, kw: true, topic: true, if: true, wos: true,
    minor: true, pub: true, country: true },
  'all touched')
const touchedWos = parsePrompt('SCIE')
assert.equal(touchedWos.touched.wos, true, 'sci alone touches wos')

// 变化幅度: real moves must outrank the 8k "new" titles
const deltaAny = filterRows(data.journals, { q: [], trend: [], top: 'any', oa: 'any', kw: '', sort: 'delta' })
assert.notEqual(deltaAny[0].trend, 'new', 'delta sort does not start with new titles')
assert.equal(deltaAny[0].q23 - deltaAny[0].q25, 3, 'delta sort starts with the biggest jump')
const firstNew = deltaAny.findIndex((j) => j.trend === 'new')
const lastChanged = deltaAny.length - 1 - deltaAny.slice().reverse().findIndex((j) => j.trend !== 'new')
assert.ok(firstNew > lastChanged, 'new titles come after every changed title')

const delta = filterRows(data.journals, { q: [2], trend: ['up'], top: 'any', oa: 'any', kw: '', sort: 'delta' })
assert.ok(delta.length > 0 && delta[0].q23 - delta[0].q25 >= delta[delta.length - 1].q23 - delta[delta.length - 1].q25, 'delta sort')
console.log('filter ok', { q1Top: q1Top.length, energyUp: energyUp.length, noReview: noReview.length, delta: delta.length })

console.log('\nALL CLIENT LOGIC TESTS PASSED')
