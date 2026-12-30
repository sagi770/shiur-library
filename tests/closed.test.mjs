// A library that doesn't publish its transcripts: "transcripts" in library.json says how to get one
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { issue, project, task } from '../scripts/tasks.mjs'
import { CONFIG, ENTRY, FULL, library, SUMMARY, yaml } from './help.mjs'

const HOW = 'כדי לקבל אותו כותבים תגובה למשימה.'
const closed = { ...CONFIG, transcripts: HOW }
const shared = `content/transcripts/${ENTRY.id}.txt`, summary = `content/lessons/${ENTRY.id}.md`
const git = (root, ...words) => spawnSync('git', ['-c', 'user.name=x', '-c', 'user.email=x@example.com', ...words], { cwd: root, encoding: 'utf8' }).stdout

test('an approved transcript stays on this computer, also after "git add --all"', () => {
  const lib = library({ 'library.json': closed, [`work/transcripts/${ENTRY.key}.txt`]: FULL })
  git(lib.root, 'init')
  const { code, text } = lib.run('scripts/share.mjs', ENTRY.id, '--cut', '0:42-0:55')
  assert.equal(code, 0, text)
  assert.match(text, /stays on this computer/)
  assert.doesNotMatch(lib.get(shared), /הרופא/)
  git(lib.root, 'add', '--all', '--', 'content')
  const added = git(lib.root, 'ls-files')
  assert.match(added, /content\/catalog\.json/)
  assert.match(added, /content\/transcripts\/\.gitignore/) // so that it holds for a volunteer's copy too
  assert.doesNotMatch(added, /\.txt/)
})

test('a library that opens its transcripts again gives them back to git', () => {
  const lib = library({ 'library.json': closed, [`work/transcripts/${ENTRY.key}.txt`]: FULL })
  git(lib.root, 'init')
  lib.run('scripts/share.mjs', ENTRY.id)
  lib.put('library.json', CONFIG)
  assert.equal(lib.run('scripts/share.mjs', ENTRY.id).code, 0)
  git(lib.root, 'add', '--all', '--', 'content')
  assert.match(git(lib.root, 'ls-files'), /content\/transcripts\/2026-01-04\.txt/)
})

test('a transcript that git already has is reported, because closing the library does not take it out', () => {
  const lib = library({ 'library.json': closed, [shared]: FULL, [summary]: SUMMARY })
  git(lib.root, 'init')
  assert.equal(lib.run('scripts/check.mjs').code, 0)
  git(lib.root, 'add', '--force', '--all')
  const { code, text } = lib.run('scripts/check.mjs')
  assert.equal(code, 1)
  assert.match(text, /content\/transcripts\/2026-01-04\.txt: .*git rm --cached/)
  lib.put('library.json', CONFIG)
  assert.equal(lib.run('scripts/check.mjs').code, 0)
})

test('the site shows the summary and nothing of the transcript', () => {
  const lib = library({ 'library.json': closed, [shared]: FULL, [summary]: SUMMARY })
  const { code, text } = lib.run('scripts/build-content.mjs')
  assert.equal(code, 0, text)
  assert.deepEqual(JSON.parse(lib.get('generated/heads.json')).map((h) => [h.id, h.kind, h.shared]), [[ENTRY.id, 'gemara', false]])
  assert.ok(!existsSync(join(lib.root, `public/data/t/${ENTRY.id}.json`)))
  assert.doesNotMatch(['generated/heads.json', 'generated/index.json', 'public/data/search.json'].map(lib.get).join(''), /הרופא/)
})

test('a lesson that has only a transcript is not on the site', () => {
  const lib = library({ 'library.json': closed, [shared]: FULL })
  lib.run('scripts/build-content.mjs')
  assert.deepEqual(JSON.parse(lib.get('generated/heads.json')), [])
})

test('without the transcript, the check of one lesson fails and says how to get it. The check of all of them goes on', () => {
  const lib = library({ 'library.json': closed, [summary]: SUMMARY })
  const one = lib.run('scripts/check.mjs', ENTRY.id)
  assert.equal(one.code, 1)
  assert.ok(one.text.includes(HOW) && one.text.includes(shared), one.text)
  const all = lib.run('scripts/check.mjs')
  assert.equal(all.code, 0, all.text)
  assert.match(all.text, /not compared/)
  lib.put(shared, FULL)
  assert.equal(lib.run('scripts/check.mjs', ENTRY.id).code, 0)
  lib.put(summary, SUMMARY.replace('> חייבים לקרוא עד סוף האשמורה', '> אף אחד לא אמר את המילים האלה בשיעור'))
  assert.equal(lib.run('scripts/check.mjs', ENTRY.id).code, 1)
})

test('an agent is not asked to compare a summary with a transcript that is not here', () => {
  const lib = library({ 'library.json': closed, [summary]: SUMMARY })
  const { code, text } = lib.run('scripts/summarize.mjs', ENTRY.id, '--compare')
  assert.equal(code, 1)
  assert.ok(text.includes(HOW) && text.includes(shared), text)
})

test('the task says how to get the transcript and where to put it, and has no link to it', () => {
  const { body } = issue(ENTRY, closed, 1234)
  assert.ok(body.includes(HOW))
  assert.ok(body.includes(`\`${shared}\``))
  assert.ok(!body.includes(`blob/main/${shared}`))
  assert.ok(body.replace(/\s+/g, ' ').length > 600)
  const outside = body.replace(/<div dir="rtl">\n\n[\s\S]*?\n\n<\/div>/g, '')
  assert.ok(!/[א-ת]|div/.test(outside), outside)
})

test('the files for code-gemach say it too, within its limits', () => {
  const one = yaml(task({ ...ENTRY, issue: 7 }, closed)), { notes, what } = yaml(project({ ...closed, title: 'שם ארוך של ספרייה '.repeat(10) }))
  const [, need] = /^\[עברית \(Hebrew\), "(.+)"\]$/.exec(one.needs)
  assert.ok(need.includes('התמלול') && need.length <= 40, need)
  assert.match(notes, /content\/transcripts\//)
  for (const text of Object.values(what)) assert.ok(text.length >= 40 && text.length <= 200, `${text.length}: ${text}`)
  assert.match(what.en, /transcripts aren't public/)
  assert.match(what.he, /התמלולים עצמם לא ציבוריים/)
  assert.ok(notes.length <= 300, String(notes.length))
  for (const text of Object.values(one.summary)) assert.ok(text.length >= 60 && text.length <= 400, `${text.length}: ${text}`)
  assert.match(one.summary.en, /not public/)
  assert.match(one.summary.he, /לא ציבורי/)
  assert.ok(issue(ENTRY, closed, 1).body.includes(one.expected_quote))
  assert.equal(yaml(task({ ...ENTRY, issue: 7 }, CONFIG)).needs, '[עברית (Hebrew)]')
})
