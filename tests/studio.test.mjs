import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { createServer, request } from 'node:http'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { CONFIG, ENTRY, FULL, library, project, SUMMARY } from './help.mjs'

const KEY = 'a'.repeat(32)
const lib = library({ 'library.json': { ...CONFIG, permission: '' }, 'content/catalog.json': [ENTRY, { ...ENTRY, id: '001', date: null, key: 'bbbbbbbbbbbb', name: undefined }],
  [`work/transcripts/${ENTRY.key}.txt`]: FULL, [`work/recordings/${ENTRY.key}.mp3`]: '0123456789' })
let port, studio

before(async () => {
  port = await new Promise((done) => { const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => done(port)) }) })
  studio = spawn(process.execPath, [join(project, 'studio/server.mjs'), String(port)], { env: { ...process.env, SHIUR_LIBRARY: lib.root, STUDIO_KEY: KEY } })
  await new Promise((done, failed) => { studio.stdout.once('data', done); studio.once('exit', failed) })
})
after(() => studio.kill())

/** fetch() doesn't let one choose the Host header */
const ask = (path, { key = KEY, method = 'GET', headers = {}, body } = {}) => new Promise((done, failed) => {
  const call = request({ host: '127.0.0.1', port, path, method, headers: { host: `localhost:${port}`, ...(key && { 'x-key': key }), ...headers } }, (answer) => {
    let text = ''
    answer.setEncoding('utf8').on('data', (part) => { text += part }).on('end', () => done({ status: answer.statusCode, text, headers: answer.headers, data: answer.headers['content-type']?.includes('json') ? JSON.parse(text) : null }))
  })
  call.on('error', failed)
  call.end(body === undefined ? undefined : JSON.stringify(body))
})
const post = (what, body) => ask(`/${what}`, { method: 'POST', body })

test('only its own page gets an answer', async () => {
  assert.equal((await ask('/', { key: null })).status, 200)
  assert.equal((await ask('/state', { key: null })).status, 401)
  assert.equal((await ask('/state', { key: 'b'.repeat(32) })).status, 401)
  assert.equal((await ask(`/state?key=${KEY}`, { key: null })).status, 401) // in the address only for the player
  assert.equal((await ask('/state', { headers: { host: 'evil.example' } })).status, 403)
  assert.equal((await ask('/state', { headers: { origin: 'https://evil.example' } })).status, 403)
  assert.equal((await ask('/state', { headers: { origin: `http://localhost:${port}` } })).status, 200)
})

test('no request reaches a file that is not a lesson', async () => {
  for (const path of ['/lesson/..%2f..%2flibrary.json', '/sound/..%2flibrary.json', '/task/..%2f..%2fsecret', '/%2e%2e/library.json', '/desk.mjs', '/server.mjs']) {
    const { status, text } = await ask(path)
    assert.ok([400, 404].includes(status), `${path}: ${status}`)
    assert.doesNotMatch(text, /ספרייה לבדיקה/)
  }
  assert.equal((await post('constructor', {})).status, 404)
})

test('the page can show the text for the whole library, if there is one', async () => {
  assert.equal((await ask('/library')).data.text, null)
  lib.put('work/tasks/library.md', 'הטקסט')
  assert.equal((await ask('/library')).data.text, 'הטקסט')
  assert.equal((await ask('/library', { key: null })).status, 401)
})

test('the recording is sent in the parts that a player asks for', async () => {
  const part = (range) => ask(`/sound/${ENTRY.id}?key=${KEY}`, { key: null, headers: range ? { range } : {} })
  assert.deepEqual([(await part()).text, (await part('bytes=2-4')).text, (await part('bytes=7-')).text, (await part('bytes=-2')).text], ['0123456789', '234', '789', '89'])
  assert.equal((await part('bytes=2-4')).headers['content-range'], 'bytes 2-4/10')
  assert.equal((await part('bytes=20-')).status, 416)
})

test('from marking a private part to a shared transcript', async () => {
  assert.equal((await ask('/lesson/001')).status, 400) // no transcript yet
  const { turns, suggested } = (await ask(`/lesson/${ENTRY.id}`)).data
  assert.equal(turns.length, 6)
  assert.deepEqual(suggested.map((s) => s[0]), [40, 50])
  for (const cuts of ['all', [[5, 1]], [['0', 9]], [[-1, 5]]]) assert.equal((await post('mark', { id: ENTRY.id, cuts })).status, 400, JSON.stringify(cuts))
  assert.equal((await post('mark', { id: ENTRY.id, cuts: [[40, 60]] })).status, 200)
  assert.match((await post('share', { id: ENTRY.id })).data.error, /מי הסכים/)
  assert.equal((await post('settings', { permission: 'הרב הסכים' })).status, 200)
  assert.equal((await post('share', { id: ENTRY.id, cuts: [[5, 1]] })).status, 400) // what can't be saved isn't shared either
  assert.ok(!existsSync(join(lib.root, `content/transcripts/${ENTRY.id}.txt`)))
  assert.deepEqual((await post('share', { id: ENTRY.id })).data, { cuts: 1, again: false })
  assert.doesNotMatch(lib.get(`content/transcripts/${ENTRY.id}.txt`), /הרופא|רפואה/)
  assert.equal((await ask('/state')).data.lessons.find((l) => l.id === ENTRY.id).stage, 'shared')
})

test('the shared text is without the lines that the page shows as removed, also when they were not saved before', async () => {
  lib.put(`content/lessons/${ENTRY.id}.md`, SUMMARY)
  const long = [[0, 10], [40, 60], [700, 800]] // the length that a file claims can be too short
  assert.deepEqual((await post('share', { id: ENTRY.id, cuts: long })).data, { cuts: 3, again: true })
  assert.deepEqual((await ask(`/lesson/${ENTRY.id}`)).data.cuts, long)
  assert.doesNotMatch(lib.get(`content/transcripts/${ENTRY.id}.txt`), /היום לומדים|הרופא/)
  assert.ok(!existsSync(join(lib.root, `content/lessons/${ENTRY.id}.md`)))
})

test('a date can be corrected until the transcript is shared', async () => {
  assert.equal((await post('correct', { id: '001', date: '2026-02-30' })).status, 400)
  assert.equal((await post('correct', { id: '001', date: '2026-01-04' })).data.id, '2026-01-04-2')
  assert.equal((await post('correct', { id: '2026-01-04-2', name: ' שם חדש ' })).status, 200)
  assert.equal(JSON.parse(lib.get('content/catalog.json')).find((e) => e.id === '2026-01-04-2').name, 'שם חדש')
  assert.match((await post('correct', { id: ENTRY.id, date: '2026-01-05' })).data.error, /כבר משותף/)
})

test('a command never gets an option from the page', async () => {
  assert.equal((await post('import', { place: '--dry-run' })).status, 400)
  assert.equal((await post('summarize', { ids: ['--again'], agent: 'claude' })).status, 400)
  assert.equal((await post('summarize', { ids: [], agent: 'rm' })).status, 400)
  assert.ok(!existsSync(join(lib.root, 'work/uploads')))
})
