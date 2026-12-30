import assert from 'node:assert/strict'
import { test } from 'node:test'
import { bare, clock, corrector, cut, CUT, denials, heard, HIDDEN, lookAt, readTurns, seconds, UNKNOWN, writeTurns } from '../scripts/lib/transcript.mjs'
import { FULL } from './help.mjs'

test('times are read and written in the same way', () => {
  for (const [text, t] of [['0:00', 0], ['12:34', 754], ['1:02:03', 3723]]) {
    assert.equal(seconds(text), t)
    assert.equal(clock(t), text)
  }
  for (const wrong of ['12', '1:2:3:4', 'x:10', '', '-1:00']) assert.ok(Number.isNaN(seconds(wrong)), wrong)
})

test('a transcript that is read and written again stays the same', () => {
  const text = `${FULL}[5:00] ${CUT}\n[6:00] ?: מי אמר את זה?\n`
  const turns = readTurns(text)
  assert.deepEqual(turns.slice(-2).map((t) => t[1]), [HIDDEN, UNKNOWN])
  assert.equal(writeTurns(turns, 'הרב'), text)
})

test('a turn that touches a private part goes out whole, and neighbours become one gap', () => {
  const turns = readTurns(FULL)
  const kept = cut(turns, [[42, 55]], 600)
  assert.deepEqual(kept.map(([t, who]) => [t, who]), [[0, 0], [40, HIDDEN], [60, 0], [240, 3], [250, 0]])
  assert.deepEqual(cut(turns, [[590, 600]], 600).at(-1), [250, HIDDEN, '']) // the last turn lasts until the end of the recording
  assert.deepEqual(cut(turns, [], 600), turns)
})

test('a turn after the end that the file claims can be taken out too', () => {
  const turns = [[0, 0, 'א'], [400, 0, 'ב'], [410, 0, 'ג']]
  assert.deepEqual(cut(turns, [[400, 410]], 314).map(([t, who]) => [t, who]), [[0, 0], [400, HIDDEN], [410, 0]])
  assert.deepEqual(cut(turns, [[410, 410.5]], 314).map(([t, who]) => [t, who]), [[0, 0], [400, 0], [410, HIDDEN]])
})

test('a part that ends where a turn begins leaves that turn', () => {
  assert.deepEqual(cut(readTurns(FULL), [[40, 60]], 600).map((t) => t[0]), [0, 40, 60, 240, 250])
  assert.equal(cut(readTurns(FULL), [[40, 60]], 600)[2][1], 0)
})

test('corrections change whole words only', () => {
  const right = corrector([['המנה', 'אמנה']], { 'מסחת': 'מסכת', 'מסחת יומה': 'מסכת יומא' })
  assert.equal(right('המנה הוא המנהג במסחת, וגם מסחת יומה'), 'אמנה הוא המנהג במסחת, וגם מסכת יומא')
  assert.equal(right('המנהג הוא המנה, ועוד המנה'), 'המנהג הוא אמנה, ועוד אמנה')
  assert.equal(corrector([['מה? (לא)', 'למה לא'], ['', 'כלום']])('אמר: מה? (לא), וגם מה'), 'אמר: למה לא, וגם מה')
})

test('how much of a quote was said around its time', () => {
  const turns = readTurns(FULL)
  assert.equal(heard('חייבים לקרוא עד סוף האשמורה', turns, 250), 1)
  assert.equal(heard('חיבים לקרוא עד סוף האשמורה', turns, 250), 1) // another spelling of the same word
  assert.equal(heard('חייבים לקרוא עד הבוקר', turns, 250), 0.75)
  assert.ok(heard('רבן גמליאל ושני הבנים שלו', turns, 250) < 0.3)
  assert.ok(heard('היום לומדים ממתי קוראים קריאת שמע', turns, 400) < 0.3) // it was said, but far from there
})

test('spelling, vowel signs and punctuation make no difference between two texts', () => {
  for (const [text, want] of [
    ['אָמַר רַשִׁ״י: ״כך, ואין אחרת״.', 'אמר רשי ככ ואינ אחרת'],
    ['ר׳ מאיר — סוף   סוף!', 'ר מאיר סופ סופ'],
    ['ארך, דרך, שם, גם, כן, אין, אף, ארץ, עץ', 'ארכ דרכ שמ גמ כנ אינ אפ ארצ עצ'],
    ['חייב ומוציא חייל; וויתר על שווה, שוווה ושייייך', 'חיב ומוציא חיל ויתר על שוה שוה ושיכ'],
    [' WhatsApp 12 ', 'whatsapp 12'],
  ]) assert.equal(bare(text), want)
})

test('a quote is looked for from a minute and a half before its time to four minutes after it', () => {
  const turns = readTurns('[0:00] הרב: פותחים במשנה הראשונה.\n[0:10] הרב: שתיקה.\n[10:00] הרב: מסיימים בברייתא אחרונה.\n[10:20] (קטע אישי הושמט)\n')
  assert.equal(heard('פותחים במשנה הראשונה', turns, 100), 1) // that turn lasts until 0:10
  assert.equal(heard('פותחים במשנה הראשונה', turns, 101), 0)
  assert.equal(heard('מסיימים בברייתא אחרונה', turns, 360), 1)
  assert.equal(heard('מסיימים בברייתא אחרונה', turns, 359), 0)
  assert.equal(heard('…', turns, 0), 1)
})

test('a "no" that a quote lost or added is found, at the place of the quote', () => {
  const turns = readTurns(`[0:00] הרב: הגיע הבוקר, קוראים לאחר הנץ החמה.
[1:00] הרב: אם לא הגיע הזמן לא קוראים, ולא מברכים, אלא מחכים בסבלנות.
`)
  const at = (quote, t = 60) => denials(quote, turns, t)
  const fine = { wrong: [], start: false }
  for (const quote of ['אם לא הגיע הזמן לא קוראים, ולא מברכים', 'לא הגיע הזמן… ולא מברכים, אלא מחכים בסבלנות', 'מילים שאף אחד לא אמר כאן']) assert.deepEqual(at(quote), fine, quote)
  assert.deepEqual(at('אם הגיע הזמן לא קוראים, ולא מברכים'), { wrong: ['הגיע'], start: false }) // also "הגיע" of 0:00, but that is another place
  assert.deepEqual(at('אם לא הגיע הזמן לא קוראים, מברכים, אלא מחכים'), { wrong: ['מברכים,'], start: false })
  assert.deepEqual(at('אם לא הגיע הזמן לא קוראים, ולא מברכים, אלא לא מחכים'), { wrong: ['מחכים'], start: false })
  assert.deepEqual(at('הגיע הזמן לא קוראים, ולא מברכים'), { wrong: [], start: true })
  assert.deepEqual(at('הנץ החמה', 0), fine) // לאחר only begins like לא
})

test('of two lines that start in the same second, both are shown as a place to look at', () => {
  const turns = [[10, 0, 'א'], [20, 1, 'ב'], [20, 2, 'ג'], [30, 0, 'ד']]
  assert.deepEqual([...lookAt(turns, [[20, 30, 'gemma']])], [[1, 'gemma'], [2, 'gemma']])
  assert.deepEqual([...lookAt(turns, [[20, 20, 'health'], [20, 30, 'gemma'], [20, 30, 'gemma'], [99, 100, 'money']])], [[1, 'health, gemma'], [2, 'health, gemma']])
  assert.equal(lookAt(turns, []).size, 0)
})
