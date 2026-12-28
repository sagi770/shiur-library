// Reads one summary (content/lessons/<id>.md) into data, and lists everything that is wrong with it. docs/GUIDE.md describes the format.
import { corrector, denials, heard, seconds } from './transcript.mjs'

export const SECTIONS = ['שאלה', 'עיקרון', 'בקצרה', 'מהלך', 'קושיות', 'מקורות', 'מסקנות', 'פתוח', 'מושגים', 'סיפורים', 'תיקונים']
export const MAX_LINES = 400 // more than that is too much to read in one pull request
// How much of a quote has to be in the transcript around its time, in the same order. In 230 quotes from 67 real lessons the lowest was
// 0.67. The same quotes held against other lessons: one of 230 passed.
const SAID = 0.65
const SHORT = 12 // words of summary for a minute of recording. The shortest of the 67 had 25

const paragraphs = (lines) => lines.join('\n').split(/\n\s*\n/).map((p) => p.replace(/\s*\n\s*/g, ' ').trim()).filter(Boolean)
const items = (lines) => {
  const out = []
  for (const line of lines) {
    if (/^\s*-\s+/.test(line)) out.push(line.replace(/^\s*-\s+/, '').trim())
    else if (line.trim() && out.length) out[out.length - 1] += ' ' + line.trim()
  }
  return out
}
const split = (text) => text.split('|').map((part) => part.trim())
const list = (value) => (value || '').split(/[;,]/).map((v) => v.trim()).filter(Boolean)

/** @returns {{ lesson: any, errors: string[] }} */
export function parseLesson(source, { duration = Infinity, kinds = null } = {}) {
  const errors = []
  const text = source.replace(/\r\n/g, '\n')
  const front = /^---\n([\s\S]*?)\n---\n/.exec(text)
  if (!front) return { lesson: null, errors: ['the file has to begin with its details between two lines of ---'] }
  const meta = Object.fromEntries(front[1].split('\n').filter((l) => l.includes(':')).map((l) => [l.slice(0, l.indexOf(':')).trim(), l.slice(l.indexOf(':') + 1).trim()]))

  const sections = {}
  let current = null
  for (const line of text.slice(front[0].length).split('\n')) {
    const heading = /^##\s+(.+?)\s*$/.exec(line)
    if (heading) {
      current = heading[1]
      if (!SECTIONS.includes(current)) errors.push(`no such section: ## ${current}. The sections are ${SECTIONS.join(', ')}`)
      if (sections[current]) errors.push(`## ${current} is there twice`)
      sections[current] = []
    } else if (current) sections[current].push(line)
    else if (line.trim()) errors.push(`text before the first section: ${line.slice(0, 40)}`)
  }

  const at = (clock, where) => {
    const s = seconds(clock ?? '')
    if (Number.isNaN(s)) errors.push(`"${clock}" in ${where} is not a time like 12:34 or 1:02:03`)
    else if (s > duration + 5) errors.push(`${clock} in ${where} is after the end of the recording`)
    return s
  }
  const blocks = (name) => {
    const out = []
    for (const line of sections[name] || []) {
      const heading = /^###\s+(.+?)\s*$/.exec(line)
      if (heading) out.push({ head: split(heading[1]), lines: [] })
      else if (out.length) out[out.length - 1].lines.push(line)
      else if (line.trim()) errors.push(`## ${name}: text before the first ### line: ${line.slice(0, 40)}`)
    }
    return out
  }
  // paragraphs, and quotes that begin with ">"
  const body = (lines, where) => {
    const out = []
    for (const p of paragraphs(lines)) {
      if (!p.startsWith('>')) { out.push({ p }); continue }
      const [quote, who, clock] = split(p.replace(/^>\s*/, '').replace(/\s+>\s+/g, ' '))
      if (!clock) errors.push(`a quote in ${where} needs three parts (> words | who | time): ${quote.slice(0, 40)}`)
      else out.push({ quote, who, t: at(clock, where) })
    }
    return out
  }

  const flow = blocks('מהלך').map(({ head: [clock, title], lines }) => ({ t: at(clock, 'מהלך'), title, body: body(lines, `"${title}"`) }))
  const questions = blocks('קושיות').map(({ head: [clock, title], lines }) => {
    const q = { t: at(clock, 'קושיות'), title, by: '', q: '', answers: [], open: '' }
    let field = null
    for (const line of lines) {
      const m = /^(שואל|קושיה|תירוץ|נשאר):\s*(.*)$/.exec(line.trim())
      const words = m ? m[2] : line.trim()
      if (m) field = m[1]
      if (!words || !field) continue
      if (field === 'תירוץ') {
        if (m) q.answers.push(words)
        else q.answers[q.answers.length - 1] += ' ' + words
      } else {
        const key = { שואל: 'by', קושיה: 'q', נשאר: 'open' }[field]
        q[key] = m ? words : `${q[key]} ${words}`
      }
    }
    if (!q.q) errors.push(`the question "${title}" has no line that begins with קושיה:`)
    if (!q.answers.length && !q.open) errors.push(`the question "${title}" has neither תירוץ: nor נשאר:`)
    return q
  })
  const sources = items(sections['מקורות'] || []).map((row) => {
    const [clock, name, place, what] = split(row)
    if (!what) errors.push(`a line in ## מקורות needs four parts (time | who | where | what): ${row.slice(0, 60)}`)
    return { t: at(clock, 'מקורות'), name, place, what }
  })
  const conclusions = items(sections['מסקנות'] || []).map((row) => {
    const [clock, ...words] = split(row)
    if (!words.length) errors.push(`a line in ## מסקנות needs two parts (time | conclusion): ${row.slice(0, 60)}`)
    return { t: words.length ? at(clock, 'מסקנות') : 0, text: words.join(' | ') || row }
  })
  const terms = items(sections['מושגים'] || []).map((row) => {
    const [term, meaning] = split(row)
    if (!meaning) errors.push(`a line in ## מושגים needs two parts (word | meaning): ${row.slice(0, 40)}`)
    return { term, meaning }
  })
  const stories = blocks('סיפורים').map(({ head: [clock, title, who], lines }) => ({
    t: at(clock, 'סיפורים'), title, who: (who || '').replace(/^מספר:\s*/, ''), body: body(lines, `"${title}"`),
  }))
  const fixes = items(sections['תיקונים'] || []).map((row) => {
    const [wrong, right] = row.split('=>').map((s) => s?.trim())
    if (!wrong || !right) errors.push(`a line in ## תיקונים needs => between the wrong words and the right ones: ${row.slice(0, 40)}`)
    return [wrong, right ?? '']
  })

  const inOrder = (rows) => [...rows].sort((a, b) => a.t - b.t) // one that was found in a second reading is often written at the end
  const lesson = {
    id: meta.id, kind: meta.kind, title: meta.title, note: meta.note || '', place: meta.place || '', series: meta.series || '', topics: list(meta.topics),
    question: paragraphs(sections['שאלה'] || []), principle: paragraphs(sections['עיקרון'] || []), brief: paragraphs(sections['בקצרה'] || []),
    flow, questions: inOrder(questions), sources: inOrder(sources), conclusions, open: items(sections['פתוח'] || []), terms, stories: inOrder(stories), fixes,
  }

  if (kinds && !kinds[lesson.kind]) errors.push(`kind has to be one of: ${Object.keys(kinds).join(', ')}`)
  if (!lesson.title) errors.push('title is missing')
  if (!lesson.topics.length) errors.push('topics are missing')
  if (!lesson.brief.length) errors.push('## בקצרה is missing')
  if (!flow.length) errors.push('## מהלך is missing')
  if (kinds?.[lesson.kind]?.question && !(lesson.question.length && lesson.principle.length)) errors.push(`a lesson of the kind ${lesson.kind} needs ## שאלה and ## עיקרון`)
  for (const f of flow) if (!f.title || !f.body.some((b) => b.p)) errors.push(`the chapter "${f.title ?? ''}" needs a line "### time | title", and text`)
  flow.forEach((f, i) => { if (i && f.t < flow[i - 1].t) errors.push(`the chapter "${f.title}" is not in the order of the lesson`) })
  const acronym = /\S*[א-ת]"[א-ת]\S*/.exec(text)
  if (acronym) errors.push(`${acronym[0]}: write ״ and not " (רש״י)`)
  return { lesson, errors }
}

const spoken = (body) => body.map((b) => b.p ?? b.quote)
export const wordCount = (l) => [...l.question, ...l.principle, ...l.brief, ...l.conclusions.map((c) => c.text), ...l.open, ...l.flow.flatMap((f) => spoken(f.body)), ...l.stories.flatMap((s) => spoken(s.body)),
  ...l.questions.flatMap((q) => [q.q, ...q.answers, q.open]), ...l.sources.map((s) => s.what || '')].join(' ').split(/\s+/).filter(Boolean).length

/** Compares a summary with the transcript. It can't tell whether the summary is right, only where it can't be.
 * @returns {{ errors: string[], notes: string[], quotes: number }} */
export function compare(lesson, turns, { duration, terms = {} }) {
  const errors = [], notes = []
  const right = corrector(lesson.fixes, terms)
  const said = turns.map(([t, who, text]) => [t, who, right(text)])
  const quotes = [...lesson.flow, ...lesson.stories].flatMap((f) => f.body).filter((b) => b.quote)
  for (const { quote, t } of quotes) {
    const share = heard(quote, said, t)
    if (share < SAID) { errors.push(`these words are not in the transcript around ${clockOf(t)}: "${quote.slice(0, 70)}" (${Math.round(share * 100)}% of them are)`); continue }
    const { wrong, start } = denials(quote, said, t)
    if (wrong.length) errors.push(`the quote at ${clockOf(t)} and the transcript don't have the same "לא" or "אין" before ${wrong.join(', ')}: "${quote.slice(0, 70)}". If the transcript is wrong there, correct it under ## תיקונים`)
    else if (start) notes.push(`right before the quote at ${clockOf(t)} the transcript has "לא" or "אין". Does it belong to the quote? "${quote.slice(0, 40)}"`)
  }
  const whole = turns.map(([, , text]) => text).join('\n')
  const useless = lesson.fixes.filter(([wrong]) => wrong && !whole.includes(wrong)).map(([wrong]) => wrong)
  if (useless.length) notes.push(`not in the transcript, so there is nothing to correct: ${useless.join(', ')}`)
  const words = wordCount(lesson)
  if (duration > 600 && words < (duration / 60) * SHORT) errors.push(`${words} words for ${Math.round(duration / 60)} minutes is too short: most of the lesson is missing`)
  const starts = [0, ...lesson.flow.map((f) => f.t), duration]
  starts.slice(1).forEach((t, i) => {
    if (t - starts[i] > Math.max(1500, duration / 3)) errors.push(`nothing is told about ${clockOf(starts[i])} to ${clockOf(t)}. If there was nothing to tell, say so in a chapter`)
  })
  return { errors, notes, quotes: quotes.length }
}
const clockOf = (t) => (t >= 3600 ? `${Math.floor(t / 3600)}:${String(Math.floor((t % 3600) / 60)).padStart(2, '0')}` : `${Math.floor(t / 60)}`) + `:${String(Math.floor(t % 60)).padStart(2, '0')}`
