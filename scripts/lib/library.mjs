// Where everything is, and how far each lesson has come. Without packages, so that a volunteer can run the checks right after a clone.
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'

export const root = resolve(process.env.SHIUR_LIBRARY || join(import.meta.dirname, '../..'))
export const at = (...parts) => join(root, ...parts)
export const read = (path) => readFileSync(at(path), 'utf8')
export const json = (path, otherwise) => (existsSync(at(path)) ? JSON.parse(read(path)) : otherwise)

/** The old file stays whole until the new one is. */
export function write(path, text) {
  mkdirSync(dirname(at(path)), { recursive: true })
  writeFileSync(`${at(path)}.part`, text)
  renameSync(`${at(path)}.part`, at(path))
}

export const config = () => json('library.json')
export const catalog = () => json('content/catalog.json', [])

/** JSON on one line, with the spaces that Python puts in it */
const spaced = (value) => {
  if (Array.isArray(value)) return `[${value.map(spaced).join(', ')}]`
  if (value && typeof value === 'object') return `{${Object.entries(value).filter(([, v]) => v !== undefined).map(([k, v]) => `${JSON.stringify(k)}: ${spaced(v)}`).join(', ')}}`
  return JSON.stringify(value)
}

/** One recording in a line, so that a change is easy to see. pipeline/library.py writes it in the same way. */
export function writeCatalog(entries) {
  const order = (e) => `${e.date ?? '9999'} ${e.id}`
  const lines = [...entries].sort((a, b) => (order(a) < order(b) ? -1 : 1)).map((e) => ` ${spaced(e)}`)
  write('content/catalog.json', lines.length ? `[\n${lines.join(',\n')}\n]\n` : '[]\n')
}

export const paths = {
  shared: (id) => `content/transcripts/${id}.txt`,
  summary: (id) => `content/lessons/${id}.md`,
  full: (key) => `work/transcripts/${key}.txt`,
  marks: (key) => `work/private/${key}.json`,
  earlier: (file) => `work/summaries/${file}`,
}

/** How to get a transcript, in a library that doesn't publish them. With an empty text, every approved transcript is public. */
export const closed = (settings = config()) => settings?.transcripts?.trim() || ''

/** The transcripts of such a library are where the others are too, but Git ignores them there: here, and wherever somebody puts a copy */
export function keepClosed() {
  const list = 'content/transcripts/.gitignore', ours = '*.txt\n', now = existsSync(at(list)) ? read(list) : null
  if (closed() && now === null) write(list, ours)
  if (!closed() && now === ours) rmSync(at(list)) // the library is open again
}

/** recorded, transcribed (only on the owner's computer), shared, summarized */
export function stage(entry) {
  if (existsSync(at(paths.summary(entry.id)))) return 'summarized'
  if (existsSync(at(paths.shared(entry.id)))) return 'shared'
  if (existsSync(at(paths.full(entry.key)))) return 'transcribed'
  return 'recorded'
}

/** A summary is there, but its writing or its comparison with the transcript was interrupted: the draft is still there */
export const halfway = (entry) => stage(entry) === 'summarized' && existsSync(at(paths.earlier(`${entry.id}.draft.md`)))

/** The entries with these ids, in the order of the catalog. An unknown id ends the program. */
export function chosen(ids) {
  const all = catalog()
  const unknown = ids.filter((id) => !all.some((e) => e.id === id))
  if (unknown.length) stop(`not in content/catalog.json: ${unknown.join(', ')}`)
  return ids.length ? all.filter((e) => ids.includes(e.id)) : all
}

export function stop(message) {
  console.error(message)
  process.exit(1)
}

/** Options and ids of a command line: flags are the options without a value */
export function args(flags = [], values = []) {
  const ids = [], options = {}
  const list = process.argv.slice(2)
  while (list.length) {
    const word = list.shift()
    if (!word.startsWith('--')) ids.push(word)
    else if (flags.includes(word.slice(2))) options[word.slice(2)] = true
    else if (values.includes(word.slice(2)) && list.length) (options[word.slice(2)] ??= []).push(list.shift())
    else stop(`${word}: no such option here${values.includes(word.slice(2)) ? ' without a value' : ''}`)
  }
  return { ids, options }
}

/** What to call a lesson as long as it has no title. A recording that WhatsApp or a phone named has no name in the catalog. */
export function name(entry) {
  const day = entry.date?.split('-').map(Number).reverse().join('.')
  return entry.name || (day ? (entry.series ? `${entry.series}, ${day}` : `שיעור מ־${day}`) : `${entry.series || 'שיעור'} ${entry.number ?? entry.id}`)
}
