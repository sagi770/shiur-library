import type { Head } from './types'

export function clock(t: number) {
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = Math.floor(t % 60)
  const two = (n: number) => String(n).padStart(2, '0')
  return h ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`
}

export const minutes = (seconds: number) => (seconds < 90 ? 'דקה' : `${Math.round(seconds / 60)} דקות`)

function letters(n: number) {
  const units = ['', 'א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ז', 'ח', 'ט']
  const tens = ['', 'י', 'כ', 'ל', 'מ', 'נ', 'ס', 'ע', 'פ', 'צ']
  let out = ''
  for (; n >= 400; n -= 400) out += 'ת'
  if (n >= 100) { out += ['', 'ק', 'ר', 'ש'][Math.floor(n / 100)]; n %= 100 }
  if (n === 15) return out + 'טו'
  if (n === 16) return out + 'טז'
  return out + tens[Math.floor(n / 10)] + units[n % 10]
}

export const numeral = (n: number) => {
  const text = letters(n)
  return text.length === 1 ? `${text}׳` : `${text.slice(0, -1)}״${text.slice(-1)}`
}

const hebrew = new Intl.DateTimeFormat('he-IL-u-ca-hebrew', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
const at = (iso: string) => new Date(`${iso}T12:00:00Z`)

function parts(iso: string) {
  const found = Object.fromEntries(hebrew.formatToParts(at(iso)).map((p) => [p.type, p.value]))
  return { day: numeral(Number(found.day)), month: found.month, year: numeral(Number(found.year) % 1000) }
}

/** כ״א בכסלו תשפ״ז */
export function hebrewDate(iso: string) {
  const { day, month, year } = parts(iso)
  return `${day} ב${month} ${year}`
}

export const hebrewYear = (iso: string) => parts(iso).year

/** 1.12.2026 */
export function civilDate(iso: string) {
  const [y, m, d] = iso.split('-').map(Number)
  return `${d}.${m}.${y}`
}

export const weekday = (iso: string) => new Intl.DateTimeFormat('he-IL', { weekday: 'long', timeZone: 'UTC' }).format(at(iso))

type Dated = Pick<Head, 'id' | 'date' | 'number'>
/** The short name of a lesson: its date, or its number where nobody knows the date */
export const when = (h: Dated) => (h.date ? civilDate(h.date) : `שיעור ${h.number ?? Number(h.id)}`)
export const whenHebrew = (h: Dated) => (h.date ? hebrewDate(h.date) : when(h))

export const lessonsCount = (n: number) => (n === 1 ? 'שיעור אחד' : `${n} שיעורים`)

/** The form in which texts are compared in a search: no vowel points or quotation marks, final letters as regular ones, and קניין as קנין */
export const plain = (text: string) =>
  text.replace(/[\u0591-\u05c7]/g, '').replace(/[״׳"'`]/g, '').replace(/[־–-]/g, ' ')
    .replace(/ך/g, 'כ').replace(/ם/g, 'מ').replace(/ן/g, 'נ').replace(/ף/g, 'פ').replace(/ץ/g, 'צ')
    .replace(/יי+/g, 'י').replace(/וו+/g, 'ו').toLowerCase()

/** The words that somebody typed, in that form */
export const typed = (words: string) => plain(words).split(/\s+/).filter(Boolean)
