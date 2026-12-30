// Puts a transcript where everybody can read it, without its private parts.
//   npm run share -- <id> --cut 12:30-14:05 --cut 1:02:00-1:03:10
// The full transcript stays in work/, which git ignores. A turn that touches a part that is cut goes out whole.
// In a library with "transcripts" in library.json, the approved text stays on this computer too.
import { existsSync, mkdirSync, renameSync, rmSync } from 'node:fs'
import { args, at, chosen, closed, config, json, keepClosed, name, paths, read, stop, write } from './lib/library.mjs'
import { flags, range, show } from './lib/private.mjs'
import { clock, cut, HIDDEN, readTurns, seconds, writeTurns } from './lib/transcript.mjs'

export function share(entry, more = []) {
  const { speaker, permission } = config()
  if (!permission?.trim()) throw new Error('Nobody agreed yet. Ask the speaker for permission to publish, and write in library.json, under "permission", who agreed and when.')
  if (!existsSync(at(paths.full(entry.key)))) throw new Error(`${entry.id}: there is no transcript yet. Run: npm run transcribe -- ${entry.id}`)
  const marks = json(paths.marks(entry.key), { cuts: [] })
  const cuts = [...(marks.cuts ?? []), ...more].sort((a, b) => a[0] - b[0])
  const kept = cut(readTurns(read(paths.full(entry.key))), cuts, entry.seconds)
  if (kept.every(([, who]) => who === HIDDEN)) throw new Error(`${entry.id}: nothing is left after these cuts`)
  const before = existsSync(at(paths.shared(entry.id))) ? read(paths.shared(entry.id)) : null
  const text = writeTurns(kept, speaker), changed = before !== null && before !== text
  if (more.length) write(paths.marks(entry.key), JSON.stringify({ ...marks, cuts }))
  const again = changed && existsSync(at(paths.summary(entry.id)))
  if (again) { // it was written from the older text, and what is cut now may be in it
    mkdirSync(at(paths.earlier('')), { recursive: true })
    renameSync(at(paths.summary(entry.id)), at(paths.earlier(`${entry.id}.before.md`)))
    rmSync(at(paths.earlier(`${entry.id}.draft.md`)), { force: true })
  }
  keepClosed()
  write(paths.shared(entry.id), text)
  return { cuts, kept, changed, again }
}

if (process.argv[1] === import.meta.filename) {
  const { ids, options } = args([], ['cut'])
  const more = (options.cut ?? []).map((text) => range(text, seconds) ?? stop(`--cut ${text}: write it like 12:30-14:05`))
  if (!ids.length) stop('Which lesson? npm run share -- <id> --cut 12:30-14:05')
  if (more.length && ids.length > 1) stop('--cut belongs to one lesson: share them one at a time')
  for (const entry of chosen(ids)) {
    try {
      const { cuts, kept, changed, again } = share(entry, more)
      console.log(`${entry.id} ${name(entry)}: content/transcripts/${entry.id}.txt, ${kept.filter(([, who]) => who !== HIDDEN).length} turns, ${cuts.length ? `without ${cuts.map(show).join(', ')}` : 'nothing was cut'}${closed() ? '. It stays on this computer' : ''}`)
      for (const f of flags(kept, entry.seconds)) console.log(`    is this private? ${clock(f.t)} (${f.why}) ${f.text.slice(0, 90)}`)
      if (again) console.log(`    Its summary was written from the older text, so it left the site: ${paths.earlier(`${entry.id}.before.md`)}. Write a new one with npm run summarize, or move it back if nothing that you cut is in it.`)
      if (changed) console.log('    It replaced an older text. If that one was pushed already, it is still in the history of the repo.')
    } catch (error) {
      stop(error.message)
    }
  }
}
