/** library.json: the only file with settings */
export type Library = {
  title: string
  about: string
  speaker: string // the name that the main speaker has in the transcripts
  kinds: Record<string, { name: string; question?: boolean }>
  permission: string // who agreed to publish the lessons
  transcripts?: string // how to get one, in a library that doesn't publish them
  rights: string // what others may do with the lessons themselves
  repo?: string // owner/name on GitHub: turns on the links for corrections
  issue?: number // the issue above all the tasks for volunteers. `npm run tasks -- --open` writes it
  credit?: { text: string; url: string }
}

/** A paragraph, or a quote with its speaker and time */
export type Block = { p: string; quote?: undefined } | { p?: undefined; quote: string; who: string; t: number }

/** What the lists need to know about a lesson */
export type Head = {
  id: string
  date: string | null
  number: number | null
  seconds: number
  series: string
  kind: string | null // null while there is no summary
  title: string
  place: string
  topics: string[]
  question: string
  brief: string
  chapters: number[] // where each one begins, in seconds
  shared: boolean // the transcript is here
  issue: number | null // the open task on GitHub that asks for its summary
}

export type Lesson = {
  id: string
  kind: string
  title: string
  note: string // what is missing in the recording
  place: string
  topics: string[]
  question: string[]
  principle: string[]
  brief: string[]
  flow: { t: number; title: string; body: Block[] }[]
  questions: { t: number; title: string; by: string; q: string; answers: string[]; open: string }[]
  sources: { t: number; name: string; place: string; what: string }[]
  conclusions: { t: number; text: string }[]
  open: string[]
  terms: { term: string; meaning: string }[]
  stories: { t: number; title: string; who: string; body: Block[] }[]
}

export type Index = {
  topics: { title: string; topics: { name: string; rows: { id: string }[] }[] }[]
  books: { name: string; about: string; rows: { id: string; t: number; place: string; what: string }[] }[]
  terms: { name: string; rows: { id: string; meaning: string }[] }[]
  stories: { id: string; n: number; t: number; title: string; who: string; start: string }[]
}

/** [seconds, speaker, text]. 0 is the main speaker, -1 a part that was left out, -2 somebody unknown */
export type Turn = [number, number, string]

export type SearchKind = 'brief' | 'flow' | 'question' | 'source' | 'story' | 'term' | 'conclusion'
export type SearchData = {
  lessons: { id: string; title: string; when: string; shared: boolean }[]
  docs: [number, SearchKind, number, string, string][] // the lesson, the kind, the time (-1: none), title, text
}
