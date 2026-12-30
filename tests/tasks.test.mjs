import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { CONSENT, expected, issue, project as projectFile, task } from '../scripts/tasks.mjs'
import { CONFIG, ENTRY, FULL, library, project, SUMMARY, yaml } from './help.mjs'

const files = { [`content/transcripts/${ENTRY.id}.txt`]: FULL }
const long = { ...ENTRY, seconds: 5400, name: 'שם ארוך מאוד של שיעור '.repeat(8).trim(), issue: 12 }

test('the text of a task holds what a volunteer needs, in Hebrew', () => {
  const { title, body } = issue(ENTRY, CONFIG, 1234)
  assert.equal(title, 'לסכם שיעור מוקלט: שיעור ראשון, 10 דקות (2026-01-04)')
  assert.ok(body.includes('השיעור מ־4 בינואר 2026 נמשך 10 דקות'))
  assert.ok(body.includes(expected(ENTRY.id)))
  assert.ok(body.includes('https://github.com/someone/lessons/blob/main/content/transcripts/2026-01-04.txt'))
  assert.ok(body.includes('npm run check -- 2026-01-04'))
  assert.ok(body.includes('האישור האחרון, לפני שהסיכום נכנס לספרייה: הרב.'))
  assert.ok(body.replace(/\s+/g, ' ').length > 600) // code-gemach doesn't list a shorter one
  // GitHub shows a Hebrew line in its right order only inside such a part, and a command only outside of it
  const outside = body.replace(/<div dir="rtl">\n\n[\s\S]*?\n\n<\/div>/g, '')
  assert.ok(!/[א-ת]|div/.test(outside), outside)
  assert.ok(outside.includes('npm run check -- 2026-01-04'))
})

test('without an answer to "who approves" it says so, and a lesson without a date has no date', () => {
  const { title, body } = issue({ ...ENTRY, id: '007', date: null, seconds: 70 }, { ...CONFIG, approver: '' }, 10)
  assert.equal(title, 'לסכם שיעור מוקלט: שיעור ראשון, דקה אחת (007)')
  assert.ok(body.includes('השיעור נמשך דקה אחת'))
  assert.ok(body.includes('האישור האחרון, לפני שהסיכום נכנס לספרייה: מי שמכיר את השיעור.'))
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

test('the number of words in a task is of what was said, without times, names and what was cut', () => {
  const lib = library({ [`content/transcripts/${ENTRY.id}.txt`]: '[0:00] הרב: אחת שתיים שלוש.\n[0:05] (קטע אישי הושמט)\n[0:09] 2: ארבע.\n' })
  assert.equal(lib.run('scripts/tasks.mjs', ENTRY.id).code, 0)
  assert.match(lib.get(`work/tasks/${ENTRY.id}.md`), /לקרוא 4 מילים/)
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
