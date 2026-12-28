import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { CONSENT, expected, issue, project as projectFile, task } from '../scripts/tasks.mjs'
import { CONFIG, ENTRY, FULL, library, project, SUMMARY } from './help.mjs'

const files = { [`content/transcripts/${ENTRY.id}.txt`]: FULL }
const long = { ...ENTRY, seconds: 5400, name: 'שם ארוך מאוד של שיעור '.repeat(8).trim(), issue: 12 }

/** The texts of a YAML file that this project writes: "key: value", ">-" and one level of groups */
function yaml(text) {
  const out = {}
  let group = null, open = null
  for (const line of text.split('\n')) {
    const [, indent, key, value] = /^( *)([\w]+):(?: (.*))?$/.exec(line) ?? []
    if (key && !(open && indent.length > open.indent)) {
      const into = indent ? out[group] : out
      if (value === undefined) { group = key; out[key] = {}; open = null } else if (value === '>-') { into[key] = ''; open = { into, key, indent: indent.length } } else { into[key] = value; open = null }
    } else if (open && line.trim()) open.into[open.key] += (open.into[open.key] ? ' ' : '') + line.trim()
  }
  return out
}

test('the text of a task holds what a volunteer needs', () => {
  const { title, body } = issue(ENTRY, CONFIG, 1234)
  assert.equal(title, 'Write the summary of a recorded lesson: 4 January 2026, 10 minutes (2026-01-04)')
  assert.ok(body.includes(expected(ENTRY.id)))
  assert.ok(body.includes('https://github.com/someone/lessons/blob/main/content/transcripts/2026-01-04.txt'))
  assert.ok(body.includes('npm run check -- 2026-01-04'))
  assert.ok(body.includes('הרב approves the summary'))
  assert.ok(body.replace(/\s+/g, ' ').length > 600) // code-gemach doesn't list a shorter one
})

test('without an answer to "who approves" it says so, and a lesson without a date has no date', () => {
  const { title, body } = issue({ ...ENTRY, id: '007', date: null }, { ...CONFIG, approver: '' }, 10)
  assert.equal(title, 'Write the summary of a recorded lesson: 10 minutes (007)')
  assert.ok(body.includes('Somebody who knows the lesson approves the summary'))
})

test('the files for code-gemach keep to its limits', () => {
  const listed = yaml(projectFile({ ...CONFIG, title: 'שם ארוך של ספרייה '.repeat(10) }))
  assert.equal(listed.section, 'torah')
  for (const text of Object.values(listed.what)) assert.ok(text.length >= 40 && text.length <= 200, text)
  assert.ok(listed.notes.length <= 300, String(listed.notes.length))
  assert.equal(listed.consent.quote, CONSENT)
  for (const entry of [{ ...ENTRY, issue: 7 }, long]) {
    const one = yaml(task(entry, CONFIG))
    assert.equal(one.issue, `https://github.com/someone/lessons/issues/${entry.issue}`)
    for (const text of Object.values(one.title)) assert.ok(text.length <= 90, text)
    for (const text of Object.values(one.summary)) assert.ok(text.length >= 60 && text.length <= 400, `${text.length}: ${text}`)
    assert.ok(issue(entry, CONFIG, 1).body.includes(one.expected_quote)) // word for word, or the task is refused
    assert.ok(one.expected_quote.length <= 300)
    assert.deepEqual(one.lesson, { permission: CONFIG.permission, check: `npm run check -- ${entry.id}`, approver: CONFIG.approver })
  }
  assert.deepEqual(Object.values(yaml(task({ ...ENTRY, issue: 7, seconds: 70 }, CONFIG)).title).map((text) => text.split(', ').at(-1)), ['1 minute', 'דקה אחת'])
  assert.deepEqual([600, 5400, 9000].map((seconds) => yaml(task({ ...long, seconds }, CONFIG)).size), ['small', 'medium', 'large'])
})

test('the sentence that agrees to summaries by AI is in CONTRIBUTING.md, word for word', () => {
  assert.ok(readFileSync(join(project, 'CONTRIBUTING.md'), 'utf8').replace(/\s+/g, ' ').includes(CONSENT))
})

test('texts are written only for lessons that are shared and have no summary', () => {
  const second = { ...ENTRY, id: '2026-01-11', key: 'bbbbbbbbbbbb' }, third = { ...ENTRY, id: '2026-01-18', key: 'cccccccccccc' }
  const lib = library({ ...files, 'content/catalog.json': [ENTRY, second, third], [`content/transcripts/${second.id}.txt`]: FULL, [`content/lessons/${second.id}.md`]: SUMMARY })
  const { code, text } = lib.run('scripts/tasks.mjs')
  assert.equal(code, 0)
  assert.match(text, /Nothing was sent/)
  assert.deepEqual(readdirSync(join(lib.root, 'work/tasks')), ['2026-01-04.md'])
  assert.equal(lib.run('scripts/tasks.mjs', third.id).code, 1) // nobody could read the transcript
})

test('nothing is opened or listed before the library says where it is and who approves', () => {
  const without = (field) => library({ ...files, 'library.json': { ...CONFIG, [field]: '' }, 'content/catalog.json': [{ ...ENTRY, issue: 7 }], 'gemach/projects/README.md': '' })
  assert.match(without('repo').run('scripts/tasks.mjs', '--open').text, /Where is your library on GitHub/)
  const lib = without('approver')
  assert.match(lib.run('scripts/tasks.mjs', '--gemach', join(lib.root, 'gemach')).text, /Who reads a summary before it is published/)
  assert.ok(!existsSync(join(lib.root, 'gemach/projects/someone')))
})

test('the list for code-gemach has the open tasks only, and drops the ones that are done', () => {
  const lib = library({ ...files, 'content/catalog.json': [{ ...ENTRY, issue: 7 }], 'gemach/projects/someone/lessons/issue-3.yml': 'old' })
  const { code, text } = lib.run('scripts/tasks.mjs', '--gemach', join(lib.root, 'gemach'))
  assert.equal(code, 0, text)
  assert.deepEqual(readdirSync(join(lib.root, 'gemach/projects/someone/lessons')).sort(), ['issue-7.yml', 'project.yml'])
})
