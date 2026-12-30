// Opening the tasks on GitHub, with a stand-in for `gh` that keeps everything in one file
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, readdirSync } from 'node:fs'
import { delimiter, join } from 'node:path'
import { test } from 'node:test'
import { together, whole } from '../scripts/tasks.mjs'
import { CONFIG, ENTRY, FULL, library, project, SUMMARY, yaml } from './help.mjs'

const GH = `#!${process.execPath}
const { readFileSync, writeFileSync, writeSync } = require('node:fs')
const file = __dirname + '/hub.json', hub = JSON.parse(readFileSync(file, 'utf8')), words = process.argv.slice(2)
const value = (name) => words[words.indexOf(name) + 1]
const end = (text, code = 0) => { hub.log.push(words.join(' ')); writeFileSync(file, JSON.stringify(hub)); for (let left = Buffer.from(text + '\\n'); text !== '' && left.length;) left = left.subarray(writeSync(code ? 2 : 1, left)); process.exit(code) }
const [what, how] = words
if (what === 'auth' || what === 'label') end('')
if (what === 'issue' && how === 'create') {
  if (hub.issues.length === hub.breaksAt) end('HTTP 502', 1)
  hub.issues.push({ title: value('--title'), body: readFileSync(value('--body-file'), 'utf8'), label: words.includes('--label'), under: [] })
  if (hub.issues.length === hub.answerLostAt) end('HTTP 504', 1)
  end('https://github.com/someone/lessons/issues/' + hub.issues.length)
}
if (what === 'issue' && how === 'list') end(JSON.stringify(hub.issues.map(({ title, body }, i) => ({ number: i + 1, title, body: body.replaceAll('\\n', '\\r\\n') }))))
if (what === 'issue' && how === 'edit') { hub.issues[words[2] - 1].body = readFileSync(value('--body-file'), 'utf8'); end('') }
if (what === 'api') {
  const path = words.find((w) => w.startsWith('repos/')), [, number, under] = /issues\\/(\\d+)(\\/sub_issues)?/.exec(path) ?? []
  if (path.startsWith('repos/sagi770/code-gemach/') && hub.gemachIsDown) end('gh: HTTP 502', 1)
  if (path.startsWith('repos/sagi770/code-gemach/')) end(hub.gemach ?? 'HTTP 404', hub.gemach ? 0 : 1)
  if (path.includes('/contents/')) end(hub.isEmpty ? 'gh: Not Found (HTTP 404)' : '', hub.isEmpty ? 1 : 0)
  const issue = hub.issues[number - 1]
  if (!issue) end('HTTP 404', 1)
  if (under && words.includes('POST')) { issue.under.push(Number(/sub_issue_id=9(\\d+)/.exec(words.join(' '))[1])); end('{}') }
  if (under) end([...issue.under.map((n) => 'https://api.github.com/repos/someone/lessons ' + n), ...(hub.foreign ?? [])].join('\\n'))
  if (words.includes('.id')) end('9' + number)
  if (words.includes('.body')) end(issue.body.replaceAll('\\n', '\\r\\n'))
}
end('not in this stand-in: ' + words.join(' '), 1)
`
const lessons = (n) => Array.from({ length: n }, (_, i) => ({ ...ENTRY, id: `2026-01-${String(i + 1).padStart(2, '0')}`, date: undefined, key: String(i).repeat(12), name: `שיעור ${i + 1}` }))

/** A library with this many lessons, of which the first `shared` have a transcript that anybody may get */
function hub(count, shared, { config = {}, entries = lessons(count) } = {}) {
  const lib = library({
    'library.json': { ...CONFIG, ...config }, 'content/catalog.json': entries, 'bin/gh': GH, 'bin/hub.json': { issues: [], log: [], breaksAt: -1 },
    ...Object.fromEntries(entries.slice(0, shared).map((e) => [`content/transcripts/${e.id}.txt`, FULL])),
  })
  chmodSync(join(lib.root, 'bin/gh'), 0o755)
  return {
    ...lib,
    now: () => JSON.parse(lib.get('bin/hub.json')),
    set: (change) => lib.put('bin/hub.json', { ...JSON.parse(lib.get('bin/hub.json')), ...change }),
    numbers: () => JSON.parse(lib.get('content/catalog.json')).map((e) => e.issue),
    tasks: (...words) => {
      const { status, stdout, stderr } = spawnSync(process.execPath, [join(project, 'scripts/tasks.mjs'), ...words], {
        encoding: 'utf8', env: { ...process.env, SHIUR_LIBRARY: lib.root, PATH: join(lib.root, 'bin') + delimiter + process.env.PATH },
      })
      return { code: status, text: stdout + stderr }
    },
  }
}

test('a few lessons are opened one by one, without an issue above them', () => {
  const lib = hub(5, 5)
  const { code, text } = lib.tasks('--open')
  assert.equal(code, 0, text)
  assert.deepEqual(lib.numbers(), [1, 2, 3, 4, 5])
  assert.ok(lib.now().issues.every((issue) => issue.label && !issue.under.length))
  assert.equal(JSON.parse(lib.get('library.json')).issue, undefined)
  assert.match(lib.tasks('--open').text, /has its task already/)
  assert.equal(lib.now().issues.length, 5)
})

test('many lessons get one issue above them, and every task is under it', () => {
  const lib = hub(8, 7)
  const { code, text } = lib.tasks('--open')
  assert.equal(code, 0, text)
  assert.equal(JSON.parse(lib.get('library.json')).issue, 1)
  assert.deepEqual(lib.numbers(), [2, 3, 4, 5, 6, 7, 8, undefined])
  const [above, ...rest] = lib.now().issues
  assert.deepEqual(above.under, [2, 3, 4, 5, 6, 7, 8])
  assert.equal(above.title, 'לסכם יחד את הספרייה ״ספרייה לבדיקה״')
  assert.equal(above.label, false) // the label is for a lesson that waits
  assert.ok(rest.every((issue) => issue.label))
  assert.match(text, /library\.json/)
  assert.doesNotMatch(text, /100/)
})

test('GitHub puts 100 under one issue, and the owner hears that some are left', () => {
  const lib = hub(102, 102, { config: { issue: 1 }, entries: lessons(102).map((e, i) => ({ ...e, id: String(i + 100), ...(i < 99 ? { issue: i + 2 } : {}) })) })
  lib.set({ issues: Array.from({ length: 100 }, (_, i) => ({ title: '', body: whole({ ...CONFIG, issue: 1 }, false).body, label: true, under: i ? [] : Array.from({ length: 99 }, (_, n) => n + 2) })) })
  const { code, text } = lib.tasks('--open')
  assert.equal(code, 0, text)
  assert.equal(lib.now().issues.length, 101)
  assert.equal(lib.now().issues[0].under.length, 100)
  assert.match(text, /2 lessons have no task yet/)
})

test('a task that was opened before there were many goes under the issue too', () => {
  const [first, ...others] = lessons(8)
  const lib = hub(8, 1, { entries: [{ ...first, issue: 1 }, ...others] })
  lib.set({ issues: [{ title: 'old', body: 'old', label: true, under: [] }] })
  assert.equal(lib.tasks('--open').code, 0)
  assert.equal(JSON.parse(lib.get('library.json')).issue, 2)
  assert.deepEqual(lib.now().issues.map((issue) => issue.under), [[], [1]])
})

test('a run that broke off goes on where it stopped, and opens nothing twice', () => {
  const lib = hub(8, 4)
  lib.set({ breaksAt: 3 })
  const { code, text } = lib.tasks('--open')
  assert.equal(code, 1)
  assert.match(text, /HTTP 502/)
  lib.set({ breaksAt: -1, issues: lib.now().issues.map((issue) => ({ ...issue, under: [] })) }) // also when it opened one and didn't get to attach it
  assert.equal(lib.tasks('--open').code, 0)
  assert.deepEqual(lib.now().issues.map((issue) => issue.under), [[2, 3, 4, 5], [], [], [], []])
  lib.tasks('--open')
  assert.equal(lib.now().issues.length, 5)
  assert.deepEqual(lib.now().issues[0].under, [2, 3, 4, 5])
})

test('an issue whose number got lost on the way is found again, and not opened twice', () => {
  for (const at of [1, 3]) { // the one above the tasks, and a task
    const lib = hub(8, 4)
    lib.set({ answerLostAt: at })
    assert.equal(lib.tasks('--open').code, 1)
    lib.set({ answerLostAt: -1 })
    const { code, text } = lib.tasks('--open')
    assert.equal(code, 0, text)
    assert.match(text, new RegExp(`issues/${at} was open already`))
    assert.equal(lib.now().issues.length, 5)
    assert.deepEqual(lib.now().issues[0].under, [2, 3, 4, 5])
    assert.deepEqual(lib.numbers().slice(0, 4), [2, 3, 4, 5])
  }
})

test('nothing is opened before the files that the tasks lead to are on GitHub', () => {
  const lib = hub(8, 4)
  lib.set({ isEmpty: true })
  assert.match(lib.tasks('--open').text, /Commit it and push/)
  assert.deepEqual(lib.now().issues, [])
})

test('a sub-issue of another repository is not mistaken for a task with the same number', () => {
  const lib = hub(8, 2)
  lib.set({ foreign: ['https://api.github.com/repos/someone/else 2'] })
  assert.equal(lib.tasks('--open').code, 0)
  assert.deepEqual(lib.now().issues[0].under, [2, 3])
})

test('the owner hears which open tasks have another text than the one of today', () => {
  const lib = hub(8, 2)
  assert.doesNotMatch(lib.tasks('--open').text, /another text/)
  lib.put('library.json', { ...JSON.parse(lib.get('library.json')), approver: 'מישהו אחר' })
  const { code, text } = lib.tasks('--open')
  assert.equal(code, 0, text)
  for (const [n, id] of [[2, '2026-01-01'], [3, '2026-01-02']]) assert.match(text, new RegExp(`gh issue edit ${n} --repo someone/lessons --body-file work/tasks/${id}\\.md`))
  assert.ok(!lib.now().log.some((line) => /issue edit [23]/.test(line)))
})

test('when code-gemach does not answer, the issue keeps the sentence that it has', () => {
  const lib = hub(8, 1)
  lib.set({ gemach: 'parent_issue: x\n' })
  lib.tasks('--open')
  lib.tasks('--open')
  const { body } = lib.now().issues[0]
  assert.match(body, /SKILL\.md/)
  lib.set({ gemachIsDown: true })
  const { code, text } = lib.tasks('--open')
  assert.equal(code, 0, text)
  assert.equal(lib.now().issues[0].body, body)
  assert.match(text, /code-gemach did not answer/)
})

test('the sentence for code-gemach is in the issue only when the library is listed there', () => {
  const lib = hub(8, 1), sentence = 'code-gemach לתיקייה זמנית'
  lib.tasks('--open')
  assert.ok(!lib.now().issues[0].body.includes(sentence))
  lib.set({ gemach: 'repo: someone/lessons\n' }) // listed as it was before there was one issue for all
  lib.tasks('--open')
  assert.ok(!lib.now().issues[0].body.includes(sentence))
  lib.set({ gemach: 'repo: someone/lessons\nparent_issue: https://github.com/someone/lessons/issues/1\n' })
  assert.equal(lib.tasks('--open').code, 0)
  const { body } = lib.now().issues[0]
  assert.ok(body.includes(`${sentence}, לקרוא ממנה את skills/code-gemach/SKILL.md במלואו, ולעבוד לפיו על https://github.com/someone/lessons/issues/1\n`))
  const before = lib.now().log.length
  lib.tasks('--open')
  assert.ok(!lib.now().log.slice(before).some((line) => line.startsWith('issue edit')), 'nothing changed, so nothing is sent')
})

test('a text that somebody edited on GitHub stays, and the owner is told', () => {
  const lib = hub(8, 1)
  lib.tasks('--open')
  const [above, ...rest] = lib.now().issues
  lib.set({ issues: [{ ...above, body: 'טקסט אחר' }, ...rest], gemach: 'parent_issue: x\n' })
  const { code, text } = lib.tasks('--open')
  assert.equal(code, 0, text)
  assert.equal(lib.now().issues[0].body, 'טקסט אחר')
  assert.match(text, /gh issue edit 1 --repo someone\/lessons --body-file work\/tasks\/library\.md/)
})

test('without --open nothing is sent, and the text for the whole library is there to read', () => {
  const lib = hub(8, 1)
  const { text } = lib.tasks()
  assert.match(text, /work\/tasks\/library\.md/)
  assert.match(text, /Nothing was sent/)
  assert.equal(lib.get('work/tasks/library.md'), whole(CONFIG, false).body)
  assert.deepEqual(lib.now().issues, [])
  assert.ok(!lib.now().log.some((line) => /create|edit|POST/.test(line)))
  const small = hub(3, 1)
  small.put('work/tasks/library.md', 'old')
  small.tasks()
  assert.ok(!existsSync(join(small.root, 'work/tasks/library.md')))
})

test('the text for the whole library: how to join, how to get a transcript, and what happens then', () => {
  const how = 'כדי לקבל אותו כותבים תגובה למשימה.'
  for (const listed of [true, false]) {
    const { title, body } = whole({ ...CONFIG, issue: 9, transcripts: how }, listed)
    assert.ok(title.length <= 100)
    assert.ok(body.includes(how))
    assert.ok(body.includes('האישור האחרון, לפני שהסיכום נכנס לספרייה: הרב.'))
    assert.ok(!/\d+ (שיעורים|מילים)/.test(body), 'a number would be wrong tomorrow')
    // GitHub shows a Hebrew line in its right order only inside such a part. The sentence to paste is a block of its own
    const outside = body.replace(/<div dir="rtl">\n\n[\s\S]*?\n\n<\/div>/g, '').replace(/```text\n[\s\S]*?\n```/, '')
    assert.ok(!/[א-ת]|div/.test(outside), outside)
  }
  assert.ok(!whole(CONFIG, true).body.includes('התמלולים'))
})

test('for code-gemach, a library with one issue is one item with all its open lessons', () => {
  const lib = hub(8, 7)
  lib.put('gemach/projects/README.md', '')
  const place = join(lib.root, 'gemach/projects/someone/lessons')
  assert.match(lib.tasks('--gemach', join(lib.root, 'gemach')).text, /First: npm run tasks -- --open/)
  lib.tasks('--open')
  lib.put(`content/lessons/2026-01-02.md`, SUMMARY) // done in the meantime
  const { code, text } = lib.tasks('--gemach', join(lib.root, 'gemach'))
  assert.equal(code, 0, text)
  assert.deepEqual(readdirSync(place).sort(), ['issue-2.yml', 'issue-4.yml', 'issue-5.yml', 'issue-6.yml', 'issue-7.yml', 'issue-8.yml', 'project.yml'])
  const file = yaml(lib.get('gemach/projects/someone/lessons/project.yml'))
  assert.equal(file.parent_issue, 'https://github.com/someone/lessons/issues/1')
  assert.equal(file.max_active, '5')
  lib.put('gemach/projects/someone/lessons/project.yml', lib.get('gemach/projects/someone/lessons/project.yml').replace('max_active: 5', 'max_active: 2'))
  lib.tasks('--gemach', join(lib.root, 'gemach'))
  assert.equal(yaml(lib.get('gemach/projects/someone/lessons/project.yml')).max_active, '2', 'the owner chose another number')
})

test('it stays one item also when only a few lessons are left', () => {
  assert.equal(together({ issue: 1 }, 2), true)
  assert.equal(together({}, 5), false)
  assert.equal(together({}, 6), true)
})
