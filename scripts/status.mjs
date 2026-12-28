// How far every lesson has come, and what to do next: npm run status
import { catalog, config, halfway, json, name, paths, stage } from './lib/library.mjs'
import { clock } from './lib/transcript.mjs'

const NEXT = { recorded: 'npm run transcribe', transcribed: 'npm run studio (or npm run review, and then npm run share)', shared: 'npm run summarize, or npm run tasks to ask for help', summarized: null }

const all = catalog()
if (!all.length) {
  console.log('The library is empty. Next: npm run import -- <a link to a Drive folder, a ZIP or a folder>')
  process.exit()
}
const count = {}
for (const entry of all) {
  const now = stage(entry)
  count[now] = (count[now] ?? 0) + 1
  const cuts = json(paths.marks(entry.key), { cuts: [] }).cuts?.length
  console.log(`${entry.id.padEnd(13)} ${clock(entry.seconds).padStart(8)}  ${now.padEnd(11)} ${name(entry)}${entry.date ? '' : '  (no date)'}${cuts ? `  (${cuts} private parts)` : ''}${halfway(entry) ? '  (not compared with the transcript yet)' : ''}`)
}
const hours = all.reduce((sum, e) => sum + e.seconds, 0) / 3600
console.log(`\n${all.length} lessons, ${hours.toFixed(1)} hours: ${Object.entries(count).map(([what, n]) => `${n} ${what}`).join(', ')}`)
const next = Object.keys(NEXT).find((what) => count[what] && NEXT[what])
if (next) console.log(`Next: ${NEXT[next]}`)
else if (all.some(halfway)) console.log('Next: npm run summarize, to compare the last summaries with their transcripts')
else console.log('Next: npm run dev to see the site, npm run build to make it')
const { title, about, permission } = config()
if (title === 'ספריית השיעורים' && !about?.trim()) console.log('Give the library its name, and write one sentence about it: library.json, "title" and "about".') // as pipeline/bring.py leaves them
if (count.transcribed && !permission?.trim()) console.log('Before anything is shared: who agreed to publish? Write it in library.json, under "permission".')
