import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { CONFIG, ENTRY, FULL, library, SUMMARY } from './help.mjs'

const other = { ...ENTRY, id: '2026-01-11', date: '2026-01-11', key: 'bbbbbbbbbbbb', name: undefined, series: 'שיעור שבועי' }
const hidden = { ...ENTRY, id: '2026-01-18', date: '2026-01-18', key: 'cccccccccccc', name: 'לא אושר עדיין' }
const files = {
  'content/catalog.json': [ENTRY, other, hidden],
  [`content/transcripts/${ENTRY.id}.txt`]: FULL.replace(/\[0:40\][^\n]*\n\[0:50\][^\n]*/, '[0:40] (קטע אישי הושמט)'),
  [`content/transcripts/${other.id}.txt`]: '[0:00] הרב: פותחים מסחת חדשה.\n[0:05] הרב: ברכות.\n',
  [`content/lessons/${ENTRY.id}.md`]: SUMMARY,
  [`work/transcripts/${ENTRY.key}.txt`]: FULL,
  [`work/transcripts/${hidden.key}.txt`]: FULL,
  'content/terms.json': { מסחת: 'מסכת' },
}

test('the site gets what was shared, and nothing else', () => {
  const lib = library(files)
  const { code, text } = lib.run('scripts/build-content.mjs')
  assert.equal(code, 0, text)
  const heads = JSON.parse(lib.get('generated/heads.json'))
  assert.deepEqual(heads.map((h) => [h.id, h.title, h.kind]), [[ENTRY.id, 'עד מתי קוראים קריאת שמע בערב', 'gemara'], [other.id, 'שיעור שבועי, 11.1.2026', null]])
  const everything = ['generated/heads.json', 'generated/index.json', 'public/data/search.json', `generated/lessons/${ENTRY.id}.json`, `public/data/t/${ENTRY.id}.json`].map(lib.get).join('')
  assert.doesNotMatch(everything, /הרופא|רפואה|לא אושר/)
  assert.ok(!existsSync(join(lib.root, `public/data/t/${hidden.id}.json`)))
})

test('short lines of one speaker are joined, and the misheard words of the library are put right', () => {
  const lib = library(files)
  lib.run('scripts/build-content.mjs')
  assert.deepEqual(JSON.parse(lib.get(`public/data/t/${other.id}.json`)), [[0, 0, 'פותחים מסכת חדשה. ברכות.']])
})

test('a broken summary stops the build with its name', () => {
  const lib = library({ ...files, [`content/lessons/${ENTRY.id}.md`]: SUMMARY.replace('## בקצרה', '## תקציר') })
  const { code, text } = lib.run('scripts/build-content.mjs')
  assert.equal(code, 1)
  assert.match(text, /2026-01-04: no such section: ## תקציר/)
})

test('an empty library can be built too', () => {
  const lib = library({ 'content/catalog.json': [] })
  assert.equal(lib.run('scripts/build-content.mjs').code, 0)
  assert.match(lib.run('scripts/status.mjs').text, /The library is empty/)
})

test('status says how far every lesson is, and what comes next', () => {
  const { text } = library(files).run('scripts/status.mjs')
  assert.match(text, /2026-01-04 +10:00 +summarized/)
  assert.match(text, /2026-01-11 +10:00 +shared/)
  assert.match(text, /2026-01-18 +10:00 +transcribed/)
  assert.match(text, /3 lessons, 0\.5 hours/)
  assert.doesNotMatch(text, /Give the library/)
})

test('status asks for a name when the example left and nobody gave one', () => {
  const lib = library({ ...files, 'library.json': { ...CONFIG, title: 'ספריית השיעורים', about: '' } })
  assert.match(lib.run('scripts/status.mjs').text, /Give the library its name/)
})

test('check compares a summary with the transcript, and finds links that lead nowhere', () => {
  const lib = library(files)
  assert.match(lib.run('scripts/check.mjs').text, /2026-01-04: fine, .* 1 quote found/)
  lib.put(`content/lessons/${ENTRY.id}.md`, SUMMARY.replace('עד סוף האשמורה הראשונה.\n\n## בקצרה', 'כמו שאמרנו ב[2025-12-01 3:00] וב[2026-01-11 20:00].\n\n## בקצרה'))
  const { code, text } = lib.run('scripts/check.mjs', ENTRY.id)
  assert.equal(code, 1)
  assert.match(text, /\[2025-12-01 3:00\]: there is no lesson with this id/)
  assert.match(text, /\[2026-01-11 20:00\]: this time is after the end/)
  lib.put('content/lessons/2020-01-01.md', SUMMARY)
  assert.match(lib.run('scripts/check.mjs').text, /2020-01-01\.md: content\/catalog\.json has no such lesson/)
})
