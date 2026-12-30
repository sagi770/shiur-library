// Turns the content files into the data of the site: generated/ for the pages, public/data/ for what the browser loads on demand.
// It runs before `npm run dev` and `npm run build`, and stops with a message when a content file is broken.
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { at, catalog, closed, config, json, keepClosed, name, paths, read } from './lib/library.mjs'
import { parseLesson, wordCount } from './lib/lesson.mjs'
import { corrector, HIDDEN, readTurns } from './lib/transcript.mjs'

const save = (path, data) => writeFileSync(at(path), JSON.stringify(data))
for (const folder of ['generated', 'public/data']) rmSync(at(folder), { recursive: true, force: true })
for (const folder of ['generated/lessons', 'public/data/t']) mkdirSync(at(folder), { recursive: true })

const { kinds } = config()
keepClosed()
const names = json('content/names.json', { same: {}, about: {} }) // of commentators and books: one spelling for each, and who it is
const topicNames = json('content/topics.json', { same: {}, groups: [] })
const terms = json('content/terms.json', {}) // names and terms that the speech model misspells in every lesson: none of the wrong ones is a word in Hebrew
const problems = []

/** Short lines of the same speaker become one paragraph, with the corrections in them */
function transcript(id, lesson) {
  if (closed() || !existsSync(at(paths.shared(id)))) return null
  const right = corrector(lesson?.fixes, terms)
  const out = []
  for (const [t, who, text] of readTurns(read(paths.shared(id)))) {
    const last = out.at(-1)
    if (last && last[1] === who && (who === HIDDEN || last[2].length + text.length < 700)) last[2] = `${last[2]} ${text}`.trim()
    else out.push([t, who, text])
  }
  return out.map(([t, who, text]) => [t, who, right(text)])
}

const lessons = catalog().map((entry) => {
  let lesson = null
  if (existsSync(at(paths.summary(entry.id)))) {
    const parsed = parseLesson(read(paths.summary(entry.id)), { duration: entry.seconds, kinds })
    if (parsed.errors.length) problems.push(`${entry.id}: ${[...new Set(parsed.errors)].slice(0, 3).join('; ')}`)
    lesson = parsed.lesson
  }
  return { entry, lesson, turns: transcript(entry.id, lesson) }
}).filter(({ lesson, turns }) => lesson || turns) // a recording that nothing was shared of stays out of the site
if (problems.length) {
  console.error(`These files need a correction, and npm run check says more:\n${problems.join('\n')}`)
  process.exit(1)
}

const same = (table, word) => table[word] || word
for (const { lesson } of lessons) {
  if (!lesson) continue
  lesson.topics = [...new Set(lesson.topics.map((t) => same(topicNames.same, t)))]
  for (const s of lesson.sources) s.name = same(names.same, s.name)
}
const ready = lessons.filter((l) => l.lesson)

const heads = lessons.map(({ entry, lesson, turns }) => ({
  id: entry.id,
  date: entry.date,
  number: entry.number ?? null,
  seconds: entry.seconds,
  series: lesson?.series || entry.series || '',
  kind: lesson?.kind ?? null,
  title: lesson?.title ?? name(entry),
  place: lesson?.place ?? '',
  topics: lesson?.topics ?? [],
  question: lesson?.question[0] ?? '',
  brief: lesson?.brief[0] ?? '',
  chapters: lesson?.flow.map((f) => f.t) ?? [],
  shared: !!turns,
  issue: entry.issue ?? null,
}))
save('generated/heads.json', heads)
for (const { entry, lesson, turns } of lessons) {
  if (lesson) save(`generated/lessons/${entry.id}.json`, { ...lesson, fixes: undefined })
  if (turns) save(`public/data/t/${entry.id}.json`, turns)
}

// ---- the index

const plain = (text) => text.replace(/[\u0591-\u05c7]/g, '').replace(/[״׳"'()]/g, '')
/** The beginning of a text, up to the end of a word */
const beginning = (text, most = 240) => (text.length <= most ? text : `${text.slice(0, most).replace(/[\s,.:;]+\S*$/, '')} …`)
const collect = (rows) => {
  const out = new Map()
  for (const { name: key, ...row } of rows) {
    if (!out.has(key)) out.set(key, { name: key, rows: [] })
    out.get(key).rows.push(row)
  }
  return [...out.values()].sort((a, b) => plain(a.name).localeCompare(plain(b.name), 'he'))
}
// topics by subject, in the order of topics.json; what is not there goes to the last group
const byTopic = collect(ready.flatMap(({ entry, lesson }) => lesson.topics.map((topic) => ({ name: topic, id: entry.id }))))
const known = new Set(topicNames.groups.flatMap((g) => g.topics))
const topics = [...topicNames.groups, { title: topicNames.groups.length ? 'נושאים נוספים' : 'כל הנושאים', topics: byTopic.map((t) => t.name).filter((t) => !known.has(t)) }]
  .map((g) => ({ title: g.title, topics: g.topics.map((topic) => byTopic.find((t) => t.name === topic)).filter(Boolean) })).filter((g) => g.topics.length)
save('generated/index.json', {
  topics,
  books: collect(ready.flatMap(({ entry, lesson }) => lesson.sources.map((s) => ({ name: s.name, id: entry.id, t: s.t, place: s.place, what: s.what }))))
    .map((b) => ({ ...b, about: names.about[b.name] ?? '' })),
  terms: collect(ready.flatMap(({ entry, lesson }) => lesson.terms.map((t) => ({ name: t.term, id: entry.id, meaning: t.meaning })))),
  stories: ready.flatMap(({ entry, lesson }) => lesson.stories.map((s, n) => ({ id: entry.id, n, t: s.t, title: s.title, who: s.who, start: beginning(s.body.find((b) => b.p)?.p ?? '') }))),
})

// ---- the search

const texts = (body) => body.map((b) => b.p ?? `״${b.quote}״`).join(' ')
const docs = []
lessons.forEach(({ lesson }, n) => {
  if (!lesson) return
  const add = (kind, t, title, text) => text && docs.push([n, kind, t, title, text])
  add('brief', -1, lesson.title, [...lesson.question, ...lesson.principle, ...lesson.brief].join(' '))
  for (const f of lesson.flow) add('flow', f.t, f.title, texts(f.body))
  for (const q of lesson.questions) add('question', q.t, q.title, [q.q, ...q.answers, q.open].filter(Boolean).join(' '))
  for (const s of lesson.sources) add('source', s.t, [s.name, s.place].filter(Boolean).join(', '), s.what)
  for (const s of lesson.stories) add('story', s.t, s.title, texts(s.body))
  for (const t of lesson.terms) add('term', -1, t.term, t.meaning)
  add('conclusion', -1, 'מסקנות', lesson.conclusions.map((c) => c.text).join(' '))
})
const day = (iso) => iso.split('-').map(Number).reverse().join('.')
save('public/data/search.json', { lessons: heads.map(({ id, title, date, number, shared }) => ({ id, title, when: date ? day(date) : `שיעור ${number ?? Number(id)}`, shared })), docs })

const total = ready.reduce((sum, l) => sum + wordCount(l.lesson), 0)
console.log(`${heads.length} lessons on the site, ${ready.length} with a summary, ${lessons.filter((l) => l.turns).length} with a transcript; ${total.toLocaleString('en')} words, ${docs.length} search entries`)
if (!heads.length) console.log('Nothing is shared yet. npm run status says what to do next.')
