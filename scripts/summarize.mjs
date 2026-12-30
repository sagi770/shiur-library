// Writes the summaries with an AI agent that you already use, one lesson after the other. What is ready is skipped.
// One agent writes, and a second one that starts fresh compares the summary with the transcript and corrects it.
//   npm run summarize                 every shared lesson that has no summary yet
//   npm run summarize -- <id> ...     only these
//     --with claude | codex           the agent (the default is the first that is installed)
//     --model sonnet                  another model (the default for Claude is opus: it found twice as many of the questions that were asked)
//     --again                         also lessons that have a summary: it is written anew
//     --compare                       only the second part, for summaries that are there already, such as one from a volunteer
//     --once                          only the first part. It costs less, and more conclusions will lack a condition
import { copyFileSync, existsSync, mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { check, context } from './check.mjs'
import { compare, pick, run, write } from './lib/agent.mjs'
import { args, at, chosen, closed, halfway, name, paths, stage, stop } from './lib/library.mjs'
import { clock } from './lib/transcript.mjs'

const { ids, options } = args(['again', 'compare', 'once'], ['with', 'model'])
if (options.compare && (options.once || options.again)) stop('--compare goes without --once and --again')
const entries = chosen(ids)
const waiting = entries.filter((e) => ['recorded', 'transcribed'].includes(stage(e)))
if (ids.length && waiting.length) stop(`${waiting.map((e) => e.id).join(', ')}: share the transcript first (npm run review, npm run share)`)
const written = (e) => stage(e) === 'summarized'
const todo = entries.filter((e) => (options.compare ? written(e) : stage(e) === 'shared' || (options.again && written(e)) || (!options.once && halfway(e))))
if (!todo.length) stop(options.compare ? 'There is no summary to compare.' : `Nothing to write. ${waiting.length ? `${waiting.length} lessons have no shared transcript yet: npm run status` : 'Every shared lesson has a summary.'}`)
const blind = todo.filter((e) => !existsSync(at(paths.shared(e.id))))
if (blind.length) stop(`There is nothing to read without the transcript: ${blind.map((e) => paths.shared(e.id)).join(', ')}.${closed() ? ` ${closed()}` : ''}`)

const agent = pick(options.with?.[0]), model = options.model?.[0]
const known = context()
const list = (errors) => errors.map((e) => `  - ${e}`).join('\n')

/** Runs the agent, and once more if the check still finds something. @returns {{ good: boolean, errors: string[] }} */
function ask(entry, prompt) {
  const file = at(paths.summary(entry.id)), wrong = () => (existsSync(file) ? check(entry, known).errors : ['no file was written'])
  let ended = run(agent, model, entry, prompt), errors = wrong()
  if (ended && errors.length) {
    console.log(`Not good enough yet:\n${list(errors)}\nOnce more:`)
    ended = run(agent, model, entry, `${prompt}\nThis was already done once, and the check says:\n${list(errors)}\nCorrect it.`)
    errors = wrong()
  }
  return { good: ended && !errors.length, errors }
}

let good = 0
const left = []
mkdirSync(at(paths.earlier('')), { recursive: true })
for (const [n, entry] of todo.entries()) {
  const file = at(paths.summary(entry.id)), earlier = (what) => at(paths.earlier(`${entry.id}.${what}.md`)), started = Date.now(), had = existsSync(file)
  console.log(`\n${n + 1} of ${todo.length}: ${entry.id} ${name(entry)}, with ${agent}`)
  if (!had || options.again) {
    if (had) renameSync(file, earlier('before')) // or the agent would only polish what is there
    writeFileSync(earlier('draft'), '') // as long as it is there, the lesson isn't finished: see halfway()
    const { good: fine, errors } = ask(entry, write(entry))
    if (!fine) {
      const wrote = existsSync(file)
      if (wrote) renameSync(file, earlier('failed'))
      if (had) renameSync(earlier('before'), file)
      rmSync(earlier('draft'))
      stop(`${entry.id} is not ready. ${good} summaries were written in this run. Run it again to go on: what is ready is skipped.${wrote ? `\nWhat it wrote is in ${paths.earlier(`${entry.id}.failed.md`)}` : ''}${errors.length ? `\n${list(errors)}` : ''}`)
    }
  }
  if (options.once) rmSync(earlier('draft'))
  else {
    console.log('Another agent compares the summary with the transcript:')
    copyFileSync(file, earlier('draft'))
    if (!ask(entry, compare(entry)).good) {
      copyFileSync(earlier('draft'), file)
      left.push(entry.id)
      console.log(`${entry.id}: the comparison didn't end well, so the summary is as it was before it`)
      continue
    }
    renameSync(earlier('draft'), earlier('first'))
    console.log(`Before the comparison it was like this: ${paths.earlier(`${entry.id}.first.md`)}`)
  }
  good++
  console.log(`${entry.id}: ${paths.summary(entry.id)}, ready in ${clock((Date.now() - started) / 1000)}`)
}
console.log(`\n${good === 1 ? 'One summary is' : `${good} summaries are`} ready. Read before you publish: npm run dev`)
if (left.length) stop(`Not compared with the transcript yet: ${left.join(', ')}. Run it again to do only that.`)
