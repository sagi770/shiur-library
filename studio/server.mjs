// The desk of the library: a page on this computer that does by clicks what the commands do.
//   npm run studio           opens it in the browser
//   npm run studio -- 4000   on another port
// It listens on this computer only, and answers only a page that has the key it made when it started.
import { spawn, spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { createReadStream, createWriteStream, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { basename, extname, join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { at, catalog, config, halfway, json, keepClosed, name, paths, read, stage, write, writeCatalog } from '../scripts/lib/library.mjs'
import { flags, localModels } from '../scripts/lib/private.mjs'
import { HIDDEN, readTurns } from '../scripts/lib/transcript.mjs'
import { share } from '../scripts/share.mjs'

const port = Number(process.argv[2] ?? 3419)
const key = process.env.STUDIO_KEY || randomBytes(16).toString('hex') // a fixed key is only for tests
const HOSTS = [`localhost:${port}`, `127.0.0.1:${port}`]
const PAGE = { '/': ['page.html', 'text/html'], '/desk.js': ['desk.js', 'text/javascript'], '/desk.css': ['desk.css', 'text/css'], '/transcript.js': ['../scripts/lib/transcript.mjs', 'text/javascript'] }
const SOUND = { '.m4a': 'audio/mp4', '.mp4': 'audio/mp4', '.aac': 'audio/aac', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.opus': 'audio/ogg', '.wav': 'audio/wav', '.flac': 'audio/flac', '.webm': 'audio/webm', '.amr': 'audio/amr' }
const UPLOADS = 'work/uploads'

class Refused extends Error {}
const refuse = (message) => { throw new Refused(message) }

// ---- long work: one of each kind at a time

const jobs = {}
function start(kind, command, words, after = () => {}) {
  if (jobs[kind]?.running) refuse('זה כבר רץ')
  const job = jobs[kind] = { kind, running: true, code: null, started: Date.now(), log: [] }
  const child = spawn(command, words, { cwd: at(), env: { ...process.env, PYTHONUNBUFFERED: '1', NO_COLOR: '1', FORCE_COLOR: undefined }, detached: process.platform !== 'win32', stdio: ['ignore', 'pipe', 'pipe'] })
  job.pid = child.pid
  const hear = (chunk) => { job.log = [...job.log, ...String(chunk).split(/[\r\n]+/).filter((line) => line.trim())].slice(-300) }
  child.stdout.on('data', hear)
  child.stderr.on('data', hear)
  const end = (code) => { if (job.running) { job.running = false; job.code = code; after(code) } }
  job.ended = new Promise((done) => {
    child.on('error', (error) => { hear(error.code === 'ENOENT' ? `${command} is missing` : error.message); end(1); done() })
    child.on('close', (code) => { end(job.stopped && kind === 'site' ? 0 : code ?? 1); done() }) // closing the look at the site is no failure
  })
}
/** The site that is open for a look shows what was shared or written just now */
const refresh = () => { if (jobs.site?.running) spawn(process.execPath, [join(import.meta.dirname, '../scripts/build-content.mjs')], { cwd: at(), stdio: 'ignore' }) }
const command = (kind, script, words, after) => start(kind, process.execPath, [join(import.meta.dirname, '..', script), ...words], after)
function halt(kind) {
  const job = jobs[kind]
  if (!job?.running) return
  job.stopped = true
  try {
    if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(job.pid), '/t', '/f'])
    else process.kill(-job.pid) // the whole family: uv starts Python, and Python starts more
  } catch {} // it ended by itself
  return job.ended
}
const stopAll = () => { for (const kind of Object.keys(jobs)) halt(kind) }
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => { stopAll(); process.exit(0) })

// ---- what the page shows

const has = (program, flag = '--version') => !spawnSync(program, [flag], { stdio: 'ignore', shell: process.platform === 'win32' }).error
let tools
const lookForTools = async () => (tools ??= {
  uv: has('uv'), sound: has('ffmpeg', '-version') && has('ffprobe', '-version'), gh: has('gh'),
  agents: ['claude', 'codex'].filter((agent) => has(agent)), models: await localModels(), apple: process.platform === 'darwin' && process.arch === 'arm64',
})
const recording = (entry) => (existsSync(at('work/recordings')) ? readdirSync(at('work/recordings')).find((file) => file.startsWith(`${entry.key}.`) && !file.endsWith('.part')) : undefined)
const hint = (entry) => `work/hints/${entry.key}.md` // what the group wrote near the recording
const marks = (entry) => json(paths.marks(entry.key), { cuts: [] })

const state = async () => ({
  config: config(),
  tools: await lookForTools(),
  lessons: catalog().map((e) => ({
    id: e.id, date: e.date, name: name(e), given: e.name ?? '', hint: existsSync(at(hint(e))), series: e.series ?? '', seconds: e.seconds, sample: !!e.sample, issue: e.issue ?? null,
    stage: halfway(e) ? 'shared' : stage(e), halfway: halfway(e), // a summary that nobody compared still waits in the fourth step
    here: !!recording(e), listening: existsSync(at(`work/transcripts/${e.key}.lock`)), cuts: marks(e).cuts?.length ?? 0, reviewed: Array.isArray(marks(e).suggested),
  })),
  jobs: Object.values(jobs).map(({ kind, running, code, started, log }) => ({ kind, running, code, started, log: log.slice(-60) })),
})

const find = (id) => catalog().find((e) => e.id === id) ?? refuse('אין שיעור כזה')
const wanted = (ids) => (Array.isArray(ids) ? ids.map((id) => find(id).id) : [])
const text = (value, most = 2000) => (typeof value === 'string' && value.length <= most ? value.trim() : refuse('הטקסט ארוך מדי'))

/** A date belongs to the id, so a new date gives a new id. Only before anything is shared: afterwards there are links to it. */
function correct({ id, date, name: called, series }) {
  const all = catalog(), entry = all.find((e) => e.id === id) ?? refuse('אין שיעור כזה')
  if (called !== undefined) { if (text(called, 200)) entry.name = text(called, 200); else delete entry.name }
  if (series !== undefined) { if (text(series, 200)) entry.series = text(series, 200); else delete entry.series }
  if (date !== undefined && date !== entry.date) {
    if (['shared', 'summarized'].includes(stage(entry))) refuse('השיעור כבר משותף, והתאריך הוא חלק מהכתובת שלו')
    if (!/^\d{4}-\d\d-\d\d$/.test(date) || Number.isNaN(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date) refuse('התאריך לא תקין') // 30 February is 2 March for Date
    let next = date
    for (let n = 2; all.some((e) => e !== entry && e.id === next); n++) next = `${date}-${n}`
    entry.date = date
    entry.id = next
  }
  writeCatalog(all)
  return { id: entry.id }
}

const cutsOf = (cuts) => (Array.isArray(cuts) && cuts.length < 2000 && cuts.every((c) => Array.isArray(c) && c.length === 2 && c.every(Number.isFinite) && c[0] >= 0 && c[1] > c[0])
  ? cuts.map(([from, to]) => [Math.round(from * 10) / 10, Math.round(to * 10) / 10]) : refuse('הסימון לא תקין'))

const actions = {
  async settings(body) {
    const now = config()
    for (const field of ['title', 'about', 'speaker', 'permission', 'approver', 'transcripts', 'rights', 'repo']) if (body[field] !== undefined) now[field] = text(body[field])
    if (!now.title || !now.speaker) refuse('צריך שם לספרייה, וכינוי למי שמלמד')
    write('library.json', `${JSON.stringify(now, null, 2)}\n`)
    keepClosed()
  },
  async import({ place, minutes, series }) {
    const where = text(place)
    if (!where) refuse('מאיפה להביא? קישור לתיקייה, או קובץ')
    if (where.startsWith('-')) refuse('זה לא קישור ולא תיקייה')
    command('import', 'pipeline/run.mjs', ['bring', where, '--min-minutes', String(Number(minutes) || 0), ...(text(series ?? '', 200) ? ['--series', text(series, 200)] : [])])
  },
  async transcribe({ ids, two }) {
    command('transcribe', 'pipeline/run.mjs', ['transcribe', ...wanted(ids), ...(two ? ['--jobs', '2'] : [])])
  },
  async suggest({ id, model }) {
    if (!(await localModels()).includes(model)) refuse('המודל הזה לא נמצא במחשב')
    command('suggest', 'scripts/review.mjs', [find(id).id, '--ask', model])
  },
  async mark({ id, cuts }) {
    const entry = find(id)
    write(paths.marks(entry.key), JSON.stringify({ ...marks(entry), cuts: cutsOf(cuts) }))
  },
  async share({ id, cuts: shown }) {
    if (!config().permission?.trim()) refuse('לפני שמשתפים צריך לכתוב מי הסכים לפרסם')
    if (shown !== undefined) await actions.mark({ id, cuts: shown }) // what the page shows as removed, also if it wasn't saved before
    const { cuts, again } = share(find(id))
    refresh()
    return { cuts: cuts.length, again }
  },
  async summarize({ ids, agent, model }) {
    if (!(await lookForTools()).agents.includes(agent)) refuse('הסוכן הזה לא מותקן במחשב')
    command('summarize', 'scripts/summarize.mjs', [...wanted(ids), '--with', agent, ...(/^[\w.:-]{1,60}$/.test(model ?? '') ? ['--model', model] : [])], refresh)
  },
  async tasks({ ids, open }) {
    command('tasks', 'scripts/tasks.mjs', [...wanted(ids), ...(open ? ['--open'] : [])])
  },
  async site() {
    start('site', process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'dev', '--', '-p', '3420'])
  },
  async stop({ kind }) { await halt(String(kind)) },
  async correct(body) { return correct(body) },
}

// ---- the server

const send = (response, status, data) => {
  response.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
  response.end(JSON.stringify(data))
}
async function body(request) {
  let all = ''
  for await (const chunk of request) if ((all += chunk).length > 1e6) refuse('יותר מדי')
  return all ? JSON.parse(all) : {}
}

/** A recording, or the part of it that the player asks for */
function sound(request, response, entry) {
  const file = recording(entry)
  if (!file) return send(response, 404, { error: 'ההקלטה לא נמצאת במחשב הזה' })
  const path = at('work/recordings', file), size = statSync(path).size
  const asked = /^bytes=(\d*)-(\d*)$/.exec(request.headers.range ?? '')
  const from = asked ? (asked[1] ? Number(asked[1]) : Math.max(0, size - Number(asked[2]))) : 0
  const to = asked?.[1] && asked[2] ? Math.min(Number(asked[2]), size - 1) : size - 1
  if (from > to) return response.writeHead(416, { 'content-range': `bytes */${size}` }).end()
  response.writeHead(asked ? 206 : 200, { 'content-type': SOUND[extname(file)] ?? 'application/octet-stream', 'accept-ranges': 'bytes', 'content-length': to - from + 1, ...(asked && { 'content-range': `bytes ${from}-${to}/${size}` }) })
  createReadStream(path, { start: from, end: to }).on('error', () => response.destroy()).pipe(response)
}

/** A file that was chosen on the page: it is copied into work/, imported, and the copy is deleted */
async function upload(request, response, url) {
  const file = basename(url.searchParams.get('name') ?? '').replace(/[^\p{L}\p{N} ._()-]/gu, '_')
  if (!file || file.startsWith('.')) refuse('לקובץ אין שם')
  if (jobs.import?.running) refuse('ייבוא אחד כבר רץ')
  mkdirSync(at(UPLOADS), { recursive: true })
  const path = at(UPLOADS, file)
  try {
    await pipeline(request, createWriteStream(path))
  } catch (error) {
    rmSync(path, { force: true })
    throw error
  }
  const words = ['bring', path, '--min-minutes', String(Number(url.searchParams.get('minutes')) || 0)]
  if (url.searchParams.get('series')) words.push('--series', text(url.searchParams.get('series'), 200))
  command('import', 'pipeline/run.mjs', words, () => rmSync(path, { force: true }))
  send(response, 200, {})
}

createServer(async (request, response) => {
  try {
    const url = new URL(request.url, `http://localhost:${port}`)
    // another site that is open in the same browser can send requests here too
    const own = HOSTS.includes(request.headers.host) && (!request.headers.origin || HOSTS.includes(request.headers.origin.replace(/^http:\/\//, '')))
    if (!own) return send(response, 403, { error: 'not from here' })
    if (request.method === 'GET' && PAGE[url.pathname]) {
      const [file, type] = PAGE[url.pathname]
      response.writeHead(200, { 'content-type': `${type}; charset=utf-8`, 'cache-control': 'no-store', 'content-security-policy': "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'", 'referrer-policy': 'no-referrer' })
      return response.end(readFileSync(join(import.meta.dirname, file)))
    }
    const shown = request.headers['x-key'] ?? (url.pathname.startsWith('/sound/') ? url.searchParams.get('key') : '')
    if (shown !== key) return send(response, 401, { error: 'הקישור הזה כבר לא תקף. מפעילים שוב: npm run studio' })
    const [, what, id] = url.pathname.split('/').map(decodeURIComponent)
    if (request.method === 'GET') {
      if (what === 'state') return send(response, 200, await state())
      if (what === 'sound') return sound(request, response, find(id))
      if (what === 'lesson') {
        const entry = find(id)
        if (!existsSync(at(paths.full(entry.key)))) refuse('עוד אין תמלול לשיעור הזה')
        const { cuts = [], suggested } = marks(entry), turns = readTurns(read(paths.full(entry.key))).filter(([, who]) => who !== HIDDEN)
        return send(response, 200, { turns, cuts, seconds: entry.seconds, asked: !!suggested, suggested: suggested ?? flags(turns, entry.seconds).map((f) => [f.t, f.to, f.why]) })
      }
      if (what === 'hint') return send(response, 200, { text: read(hint(find(id))) })
      if (what === 'task') return send(response, 200, { text: read(`work/tasks/${find(id).id}.md`) })
      if (what === 'library') return send(response, 200, { text: existsSync(at('work/tasks/library.md')) ? read('work/tasks/library.md') : null }) // the issue above all the tasks
    }
    if (request.method === 'POST' && what === 'upload') return await upload(request, response, url)
    if (request.method === 'POST' && Object.hasOwn(actions, what)) return send(response, 200, (await actions[what](await body(request))) ?? {})
    send(response, 404, { error: 'not found' })
  } catch (error) {
    if (!(error instanceof Refused)) console.error(error)
    if (!response.headersSent) send(response, error instanceof Refused ? 400 : 500, { error: error.message })
    else response.destroy()
  }
}).on('error', (error) => {
  console.error(error.code === 'EADDRINUSE' ? `Port ${port} is taken. Is the studio open already? Another port: npm run studio -- ${port + 1}` : error.message)
  process.exit(1)
}).listen(port, '127.0.0.1', () => {
  const address = `http://localhost:${port}/#${key}`
  console.log(`The studio is open only on this computer:\n${address}\nTo close it: Ctrl+C`)
  if (process.env.STUDIO_KEY) return
  const [opener, words] = process.platform === 'darwin' ? ['open', [address]] : process.platform === 'win32' ? ['cmd', ['/c', 'start', '', address]] : ['xdg-open', [address]]
  spawn(opener, words, { stdio: 'ignore', detached: true }).on('error', () => {}).unref()
})
