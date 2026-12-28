import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { CONFIG, ENTRY, FULL, library, SUMMARY } from './help.mjs'

const files = { [`work/transcripts/${ENTRY.key}.txt`]: FULL }
const shared = `content/transcripts/${ENTRY.id}.txt`

test('nothing is shared before somebody agreed', () => {
  const lib = library({ ...files, 'library.json': { ...CONFIG, permission: ' ' } })
  const { code, text } = lib.run('scripts/share.mjs', ENTRY.id)
  assert.equal(code, 1)
  assert.match(text, /Nobody agreed yet/)
  assert.ok(!existsSync(join(lib.root, shared)))
})

test('a part that was cut is in the shared text nowhere, and stays cut the next time', () => {
  const lib = library(files)
  assert.equal(lib.run('scripts/share.mjs', ENTRY.id, '--cut', '0:42-0:55').code, 0)
  const text = lib.get(shared)
  assert.doesNotMatch(text, /הרופא|רפואה/)
  assert.match(text, /\[0:40\] \(קטע אישי הושמט\)\n\[1:00\]/)
  assert.equal(lib.get(`work/transcripts/${ENTRY.key}.txt`), FULL)
  assert.equal(lib.run('scripts/share.mjs', ENTRY.id).code, 0)
  assert.equal(lib.get(shared), text)
})

test('what is still in the text and may be private is named', () => {
  const { text } = library(files).run('scripts/share.mjs', ENTRY.id)
  assert.match(text, /is this private\? 0:40 \(health, family\)|is this private\? 0:40 \(family\)/)
  assert.match(text, /is this private\? 0:50 \(health\)/)
})

test('it says when an older text was replaced, because the old one may be in the history already', () => {
  const lib = library(files)
  lib.run('scripts/share.mjs', ENTRY.id)
  assert.match(lib.run('scripts/share.mjs', ENTRY.id, '--cut', '0:40-1:00').text, /still in the history of the repo/)
})

test('a summary that was written from the older text leaves the site', () => {
  const summary = `content/lessons/${ENTRY.id}.md`, earlier = `work/summaries/${ENTRY.id}.before.md`
  const lib = library(files)
  lib.run('scripts/share.mjs', ENTRY.id)
  lib.put(summary, SUMMARY)
  assert.doesNotMatch(lib.run('scripts/share.mjs', ENTRY.id).text, /summary/) // the same text
  assert.equal(lib.get(summary), SUMMARY)
  const { code, text } = lib.run('scripts/share.mjs', ENTRY.id, '--cut', '0:40-1:00')
  assert.equal(code, 0)
  assert.match(text, /its summary .* work\/summaries\/2026-01-04\.before\.md/i)
  assert.ok(!existsSync(join(lib.root, summary)))
  assert.equal(lib.get(earlier), SUMMARY)
  assert.match(lib.run('scripts/status.mjs').text, /2026-01-04 .* shared/)
})

test('wrong commands change nothing', () => {
  const lib = library(files)
  for (const words of [[], ['2020-01-01'], [ENTRY.id, '--cut', '5:00'], [ENTRY.id, '--cut', '5:00-4:00'], [ENTRY.id, '--cut', '0:00-10:00'], [ENTRY.id, '--other']]) {
    assert.equal(lib.run('scripts/share.mjs', ...words).code, 1, words.join(' '))
  }
  assert.ok(!existsSync(join(lib.root, shared)))
})
