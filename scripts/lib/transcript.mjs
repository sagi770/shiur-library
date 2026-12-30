// Transcripts: one line for each turn, "[12:34] הרב: ...". Other people are numbers, and "?" is somebody the tool couldn't tell.
// The page of the studio loads this file too, so nothing here belongs to Node.

export const CUT = '(קטע אישי הושמט)'
export const TEACHER = 0, HIDDEN = -1, UNKNOWN = -2

export const seconds = (clock) => {
  const parts = clock.trim().split(':')
  return parts.length < 2 || parts.length > 3 || !parts.every((p) => /^\d+$/.test(p)) ? NaN : parts.reduce((sum, n) => sum * 60 + Number(n), 0)
}

export function clock(t) {
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), two = (n) => String(n).padStart(2, '0')
  return h ? `${h}:${two(m)}:${two(Math.floor(t % 60))}` : `${m}:${two(Math.floor(t % 60))}`
}

/** @returns {[number, number, string][]} [seconds, speaker, text] */
export function readTurns(text) {
  const out = []
  for (const line of text.split('\n')) {
    const cut = /^\[([\d:]+)\] \(/.exec(line)
    const turn = /^\[([\d:]+)\] ([^:]{1,40}): (.*)$/.exec(line)
    if (cut) out.push([seconds(cut[1]), HIDDEN, ''])
    else if (turn) out.push([seconds(turn[1]), /^\d+$/.test(turn[2]) ? Number(turn[2]) : turn[2] === '?' ? UNKNOWN : TEACHER, turn[3]])
  }
  return out
}

export const writeTurns = (turns, teacher) => turns.map(([t, who, text]) =>
  `[${clock(t)}] ${who === HIDDEN ? CUT : `${who === TEACHER ? teacher : who === UNKNOWN ? '?' : who}: ${text}`}\n`).join('')

/** Which turns touch a private part: one that touches it goes out whole */
export const touched = (turns, ranges, end = Infinity) => turns.map(([t], i) => {
  const until = Math.max(turns[i + 1]?.[0] ?? end, t + 0.5)
  return ranges.some(([from, to]) => t < to && until > from)
})

/** Which turns to look at. Two can start in the same second, and nobody knows then which of them was meant, so it is both.
 * @param {[number, number, string][]} places [from, to, why] @returns {Map<number, string>} the number of the turn, and why */
export const lookAt = (turns, places) => new Map(turns.flatMap(([t], i) => {
  const why = [...new Set(places.filter(([from]) => from === t).map((place) => place[2]))].join(', ')
  return why ? [[i, why]] : []
}))

/** Takes private parts out */
export function cut(turns, ranges, end = Infinity) {
  const out = [], goes = touched(turns, ranges, end)
  turns.forEach(([t, who, text], i) => {
    if (!goes[i]) out.push([t, who, text])
    else if (out.at(-1)?.[1] !== HIDDEN) out.push([t, HIDDEN, ''])
  })
  return out
}

const escaped = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** Whole words only: "המנה" is wrong for אמנה, and is also the beginning of המנהג */
export const whole = (pattern) => new RegExp(`(?<![א-ת״׳"'])(?:${pattern})(?![א-ת״׳"'])`, 'g')

/** Puts words right that the speech model misheard: those of the lesson, and then those of the whole library.
 * @param {[string, string][]} own @param {Record<string, string>} shared */
export function corrector(own = [], shared = {}) {
  const longest = (pairs) => [...pairs].filter(([a]) => a).sort((a, b) => b[0].length - a[0].length)
  const words = longest(Object.entries(shared))
  const all = words.length ? whole(words.map(([wrong]) => escaped(wrong)).join('|')) : null
  const mine = longest(own).map(([wrong, right]) => [whole(escaped(wrong)), right])
  return (text) => {
    for (const [wrong, right] of mine) text = text.replace(wrong, () => right)
    if (all) for (let i = 0; i < 2; i++) text = text.replace(all, (wrong) => shared[wrong]) // twice: a phrase may hold a word that the first round puts right
    return text
  }
}

/** Letters only, in the form in which two texts can be compared */
export const bare = (text) => text.replace(/[\u0591-\u05c7]/g, '').replace(/[״׳"'`]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ')
  .replace(/ך/g, 'כ').replace(/ם/g, 'מ').replace(/ן/g, 'נ').replace(/ף/g, 'פ').replace(/ץ/g, 'צ').replace(/יי+/g, 'י').replace(/וו+/g, 'ו').trim().toLowerCase()

const words = (text) => bare(text).split(' ').filter(Boolean)
const around = (turns, t, before = 90, after = 240) => turns.filter(([at, who], i) => who !== HIDDEN && at <= t + after && (turns[i + 1]?.[0] ?? Infinity) >= t - before).flatMap(([, , text]) => words(text))
/** The length of the longest row of words that both have, in the same order */
function common(a, b) {
  let row = new Array(b.length + 1).fill(0)
  for (const word of a) {
    const next = [0]
    for (let i = 0; i < b.length; i++) next.push(b[i] === word ? row[i] + 1 : Math.max(row[i + 1], next[i]))
    row = next
  }
  return row.at(-1)
}

/** How much of a quote was really said around this time: the share of its words that are there, in their order */
export function heard(quote, turns, t) {
  const wanted = words(quote)
  return wanted.length ? common(wanted, around(turns, t)) / wanted.length : 1
}

const NO = /^(?:[ושדכה]|ו?כש|ול)?(?:לא|אינ|אינו|אינה|אינמ|לאו|בלי)$/
/** For every word: does a "no" stand right before it, in some place and in another place not */
function denied(row) {
  const out = new Map()
  row.forEach((word, i) => { if (!NO.test(word)) out.set(word, (out.get(word) ?? new Set()).add(i > 0 && NO.test(row[i - 1]))) })
  return out
}
/** A quote that lost a "no", or got one that nobody said, tells the opposite. Most of its words are right, so heard() doesn't notice.
 * @returns {{ wrong: string[], start: boolean }} the words before which it happened; start: a "no" was said right before the quote begins */
export function denials(quote, turns, t) {
  const said = around(turns, t), wrong = []
  let start = false
  for (const part of quote.split(/…|\.{3}/)) { // words may be left out there
    const wanted = words(part), size = Math.ceil(wanted.length * 1.4) + 2
    let most = 0, from = 0 // the place that is most like the quote
    said.forEach((word, i) => {
      if (!wanted.includes(word)) return
      const n = common(wanted, said.slice(i, i + size))
      if (n > most) [most, from] = [n, i]
    })
    const real = denied(said.slice(from ? from - 1 : 0, from + size))
    for (const [word, has] of denied(wanted)) {
      const was = real.get(word)
      if (!was || (!(has.has(false) && !was.has(false)) && !(has.has(true) && !was.has(true)))) continue
      if (word === wanted[0]) start = true
      else wrong.push(part.split(/\s+/).find((w) => bare(w) === word) ?? word)
    }
  }
  return { wrong, start }
}
