import assert from 'node:assert/strict'
import { test } from 'node:test'
import { compare, parseLesson } from '../scripts/lib/lesson.mjs'
import { readTurns } from '../scripts/lib/transcript.mjs'
import { CONFIG, FULL, SUMMARY } from './help.mjs'

const known = { duration: 600, kinds: CONFIG.kinds }
const errors = (text) => parseLesson(text, known).errors.join('\n')

test('a good summary is read whole', () => {
  const { lesson, errors } = parseLesson(SUMMARY, known)
  assert.deepEqual(errors, [])
  assert.deepEqual(lesson.topics, ['קריאת שמע', 'זמנים'])
  assert.deepEqual(lesson.flow[0].body.at(-1), { quote: 'חייבים לקרוא עד סוף האשמורה', who: 'הרב', t: 250 })
  assert.deepEqual(lesson.questions[0].answers, ['רבי אליעזר: עד סוף האשמורה הראשונה.'])
  assert.equal(lesson.sources[0].name, 'משנה')
  assert.deepEqual(lesson.conclusions, [{ t: 250, text: 'לפי רבי אליעזר קוראים עד סוף האשמורה הראשונה.' }])
})

test('every mistake in the format is named', () => {
  for (const [from, to, want] of [
    ['kind: gemara', 'kind: lecture', /kind has to be one of/],
    ['## עיקרון\n', '## רעיון\n', /no such section: ## רעיון/],
    ['### 0:00 |', '### 11:00 |', /11:00 .*after the end/],
    ['### 4:00 |', '### 4 |', /"4" .*not a time/],
    ['תירוץ: רבי אליעזר: עד סוף האשמורה הראשונה.\n', '', /neither תירוץ: nor נשאר:/],
    [' | הרב | 4:10', '', /a quote .* needs three parts/],
    ['- 4:10 | משנה | ברכות ב ע״א | עד מתי קוראים בערב', '- 4:10 | משנה | ב ע״א', /needs four parts/],
    ['- 4:10 | לפי', '- לפי', /a line in ## מסקנות needs two parts/],
    ['ב ע״א\ntopics', 'ב ע"א\ntopics', /write ״ and not "/],
    ['topics: קריאת שמע; זמנים\n', '', /topics are missing/],
  ]) {
    assert.ok(SUMMARY.includes(from), from)
    assert.match(errors(SUMMARY.replace(from, to)), want)
  }
  assert.match(errors('שלום'), /has to begin with its details/)
})

test('questions stand in the order of the lesson, also when they were written later', () => {
  const late = SUMMARY.replace('## מקורות', '### 0:10 | שאלה מוקדמת\nשואל: הרב\nקושיה: מה הנושא?\nנשאר: פתוח.\n\n## מקורות')
  assert.deepEqual(parseLesson(late, known).lesson.questions.map((q) => q.t), [10, 240])
})

test('words that nobody said are found', () => {
  const turns = readTurns(FULL)
  const read = (text) => compare(parseLesson(text, known).lesson, turns, { duration: 600 })
  assert.deepEqual(read(SUMMARY).errors, [])
  assert.equal(read(SUMMARY).quotes, 1)
  assert.match(read(SUMMARY.replace('> חייבים לקרוא עד סוף האשמורה', '> רבן גמליאל אומר שעד עמוד השחר')).errors.join(), /not in the transcript around 4:10/)
})

test('a quote that says the opposite is found, although most of its words were said', () => {
  const read = (quote) => compare(parseLesson(SUMMARY.replace('> חייבים לקרוא עד סוף האשמורה | הרב | 4:10', `> ${quote} | הרב | 1:00`), known).lesson, readTurns(FULL), { duration: 600 })
  const right = read('משעה שהכהנים נכנסים לאכול בתרומתם, ולא לפני כן')
  assert.deepEqual([right.errors, right.notes], [[], []])
  assert.match(read('משעה שהכהנים נכנסים לאכול בתרומתם, לפני כן').errors.join(), /don't have the same "לא" or "אין" before לפני/)
  assert.match(read('משעה שהכהנים לא נכנסים לאכול בתרומתם, ולא לפני כן').errors.join(), /before נכנסים/)
  // a quote that begins right after a "no" may be fine: "no, one reads until..."
  assert.deepEqual(read('לפני כן').errors, [])
  assert.match(read('לפני כן').notes.join(), /right before the quote at 1:00 the transcript has "לא"/)
})

test('a long part that nobody tells about, and a summary that is too short', () => {
  const { lesson } = parseLesson(SUMMARY, { ...known, duration: 5400 })
  const found = compare(lesson, readTurns(FULL), { duration: 5400 }).errors.join('\n')
  assert.match(found, /nothing is told about 0:00 to 1:30:00/)
  assert.match(found, /words for 90 minutes is too short/)
})
