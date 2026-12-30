// Checks the summaries: the format, the times, and that every quote is really in the transcript near its time.
//   npm run check              all of them
//   npm run check -- <id> ...  only these
// A library can keep its transcripts closed. Then the quotes are compared only where somebody has a copy.
import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'
import { args, at, catalog, chosen, closed, config, json, paths, read, root } from './lib/library.mjs'
import { compare, MAX_LINES, parseLesson, wordCount } from './lib/lesson.mjs'
import { readTurns, seconds } from './lib/transcript.mjs'

/** @returns {{ errors: string[], notes: string[], words?: number, quotes?: number }} */
export function check(entry, { kinds, terms, all, how }) {
  const source = read(paths.summary(entry.id))
  const { lesson, errors } = parseLesson(source, { duration: entry.seconds, kinds })
  const notes = []
  if (!lesson) return { errors, notes }
  if (lesson.id !== entry.id) errors.push(`id is "${lesson.id}", and the name of the file says ${entry.id}`)
  const lines = source.trimEnd().split('\n').length
  if (lines > MAX_LINES) errors.push(`${lines} lines. More than ${MAX_LINES} is too much to read in one pull request: keep what matters`)
  // links to other lessons: [2026-12-01 12:34]
  for (const [link, id, time] of source.matchAll(/\[(\d[\d-]*)(?:\s+([\d:]+))?\]/g)) {
    const other = all.find((e) => e.id === id)
    if (!other) errors.push(`${link}: there is no lesson with this id`)
    else if (time && !(seconds(time) <= other.seconds + 5)) errors.push(`${link}: this time is after the end of that recording`)
  }
  // on the owner's computer there is a full transcript also of what isn't shared
  const words = [paths.shared(entry.id), paths.full(entry.key)].find((path) => existsSync(at(path)))
  if (!words) {
    const note = how ? `not compared with the transcript, which isn't public. Whoever has it runs: npm run check -- ${entry.id}` : 'there is no transcript to compare it with'
    return { errors, notes: [...notes, note], words: wordCount(lesson) }
  }
  const found = compare(lesson, readTurns(read(words)), { duration: entry.seconds, terms })
  return { errors: [...errors, ...found.errors], notes: [...notes, ...found.notes], quotes: found.quotes, words: wordCount(lesson) }
}

/** Transcripts that Git has although the library is closed: closing it doesn't take them out */
const left = () => (closed() ? spawnSync('git', ['ls-files', '--', 'content/transcripts/*.txt'], { cwd: root, encoding: 'utf8' }).stdout ?? '' : '').split('\n').filter(Boolean)

export const context = () => ({ kinds: config().kinds, terms: json('content/terms.json', {}), all: catalog(), how: closed() })

if (process.argv[1] === import.meta.filename) {
  const { ids } = args()
  const known = context(), { how } = known
  const written = chosen(ids).filter((e) => existsSync(at(paths.summary(e.id))))
  let bad = 0
  for (const id of ids) if (!written.some((e) => e.id === id)) { bad++; console.log(`${id}: there is no content/lessons/${id}.md`) }
  for (const entry of written) {
    const { errors, notes, words, quotes } = check(entry, known)
    if (how && ids.length && words !== undefined && quotes === undefined) { // who asks for one lesson wants to know whether its quotes are right
      notes.length = 0
      errors.push(`its transcript isn't here, so nothing was compared. ${how} Put it in ${paths.shared(entry.id)}, where Git ignores it`)
    }
    bad += errors.length > 0
    console.log(`${entry.id}: ${errors.length ? 'needs work' : `fine, ${words.toLocaleString('en')} words${how && quotes === undefined ? '' : `, ${quotes ?? 0} ${quotes === 1 ? 'quote' : 'quotes'} found in the transcript`}`}`)
    for (const error of errors) console.log(`  - ${error}`)
    for (const note of notes) console.log(`  (${note})`)
  }
  if (!ids.length) for (const file of existsSync(at('content/lessons')) ? readdirSync(at('content/lessons')) : []) {
    if (file.endsWith('.md') && !known.all.some((e) => `${e.id}.md` === file)) { bad++; console.log(`${file}: content/catalog.json has no such lesson`) }
  }
  if (!ids.length) for (const file of left()) {
    bad++
    console.log(`${file}: the transcripts of this library are closed, and Git has this one. Take it out with: git rm --cached ${file}. If it was pushed, it is still in the history`)
  }
  console.log(`${written.length} checked, ${bad ? `${bad} with something to correct` : 'all fine'}. This finds quotes and times that can't be right. Whether the summary is true, only a person who knows the lesson can say.`)
  process.exit(bad ? 1 : 0)
}
