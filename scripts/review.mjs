// Shows the places in a transcript that may be private, before it is shared. Everything stays on this computer.
//   npm run review -- <id> ...               by words: quick, and it finds only the obvious
//   npm run review -- <id> --ask gemma4:12b  by a language model in Ollama on this computer: it finds far more
// Neither finds everything. Read the text too, or listen to it in the studio.
import { existsSync } from 'node:fs'
import { args, at, chosen, json, name, paths, read, stop, write } from './lib/library.mjs'
import { askModel, flags, localModels, show } from './lib/private.mjs'
import { clock, readTurns } from './lib/transcript.mjs'

const { ids, options } = args([], ['ask'])
const model = options.ask?.[0]
const entries = chosen(ids).filter((e) => existsSync(at(paths.full(e.key))) && (ids.length || !existsSync(at(paths.shared(e.id)))))
if (!entries.length) stop('No transcript is waiting for a review. npm run status shows where every lesson stands.')

for (const entry of entries) {
  const turns = readTurns(read(paths.full(entry.key)))
  const marks = json(paths.marks(entry.key), { cuts: [] })
  let found = flags(turns, entry.seconds)
  if (model) {
    try {
      const more = await askModel(turns, entry.seconds, model, (part) => process.stderr.write(`\r${entry.id}: ${Math.round(part * 100)}% `))
      process.stderr.write('\r')
      found = [...found, ...more.filter((m) => !found.some((f) => f.t === m.t))].sort((a, b) => a.t - b.t)
    } catch (error) {
      stop(error.message)
    }
    write(paths.marks(entry.key), JSON.stringify({ ...marks, suggested: found.map(({ t, to, why }) => [t, to, why]) }))
  }
  console.log(`\n${entry.id} ${name(entry)}: ${found.length} places to look at${marks.cuts?.length ? `, already cut: ${marks.cuts.map(show).join(', ')}` : ''}`)
  for (const f of found) console.log(`  ${show([f.t, f.to])} (${f.why}) ${f.text.slice(0, 160)}`)
}
console.log(`\nTo cut a part and share the rest: npm run share -- ${entries[0].id} --cut ${clock(60)}-${clock(75)}`)
if (!model) {
  const here = await localModels()
  console.log(`By words alone most private parts are missed. ${here.length ? `A model on this computer finds more: npm run review -- --ask ${here.find((m) => m.startsWith('gemma')) ?? here[0]}` : 'With Ollama (https://ollama.com) and a model such as gemma4:12b it finds more: npm run review -- --ask gemma4:12b'}`)
}
