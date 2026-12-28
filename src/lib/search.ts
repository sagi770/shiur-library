import { plain, typed } from './format'
import type { SearchData, SearchKind, Turn } from './types'

export type Hit = { lesson: number; kind: SearchKind | 'transcript'; t: number; title: string; text: string; score: number }

const WEIGHT: Record<SearchKind, number> = { brief: 5, flow: 4, question: 4, story: 4, source: 3, term: 3, conclusion: 3 }

export const terms = (query: string) => typed(query).filter((w) => w.length > 1)

/** Entries that have all the words, the best first. Hebrew prefixes need no care: the words are looked for inside other words too. */
export function searchSummaries(data: SearchData, ready: string[], query: string): Hit[] {
  const wanted = terms(query)
  if (!wanted.length) return []
  const whole = wanted.join(' ')
  const hits: Hit[] = []
  data.docs.forEach(([lesson, kind, t, title, text], i) => {
    if (!wanted.every((w) => ready[i].includes(w))) return
    const inTitle = plain(title)
    const score = WEIGHT[kind] + (wanted.every((w) => inTitle.includes(w)) ? 6 : 0) + (wanted.length > 1 && ready[i].includes(whole) ? 4 : 0)
    hits.push({ lesson, kind, t, title, text, score })
  })
  return hits.sort((a, b) => b.score - a.score || a.lesson - b.lesson || a.t - b.t)
}

/** A transcript with the searchable form of each turn, which is slow to make and is made once */
export type Talk = { turns: Turn[]; forms: string[] }
export const talk = (turns: Turn[]): Talk => ({ turns, forms: turns.map(([, , text]) => plain(text)) })

export const speakerName = (who: number, main: string) => (who === 0 ? main : who > 0 ? `דובר ${who}` : '')

export function searchTranscript(lesson: number, { turns, forms }: Talk, query: string, main: string): Hit[] {
  const wanted = terms(query)
  if (!wanted.length) return []
  return turns.filter(([, who], i) => who !== -1 && wanted.every((w) => forms[i].includes(w)))
    .map(([t, who, text]) => ({ lesson, kind: 'transcript', t, title: speakerName(who, main), text, score: 1 }))
}

/** A piece of the text around the first word that was found, cut into parts: [text, is it one of the words] */
export function snippet(text: string, query: string, length = 240): [string, boolean][] {
  const wanted = terms(query)
  // the plain form drops characters, so keep where each of its characters came from
  let form = ''
  const from: number[] = []
  for (let i = 0; i < text.length; i++) {
    const c = plain(text[i])
    if (!c || ((c === 'י' || c === 'ו') && form.endsWith(c))) continue
    form += c
    from.push(i)
  }
  const marks: [number, number][] = []
  for (const w of wanted) for (let at = form.indexOf(w); at !== -1; at = form.indexOf(w, at + w.length)) {
    let end = from[at + w.length - 1] + 1
    while (/[\u0591-\u05c7]/.test(text[end] ?? '')) end++ // the vowel points under the last letter
    marks.push([from[at], end])
  }
  marks.sort((a, b) => a[0] - b[0])
  const first = marks[0]?.[0] ?? 0
  let start = Math.max(0, first - length / 3)
  while (start > 0 && !/\s/.test(text[start - 1])) start--
  let end = Math.min(text.length, start + length)
  while (end < text.length && !/\s/.test(text[end])) end++
  const out: [string, boolean][] = []
  let at = start
  for (const [a, b] of marks) {
    if (a < at || b > end) continue
    if (a > at) out.push([text.slice(at, a), false])
    out.push([text.slice(a, b), true])
    at = b
  }
  if (at < end) out.push([text.slice(at, end), false])
  if (start > 0) out.unshift(['… ', false])
  if (end < text.length) out.push([' …', false])
  return out
}
