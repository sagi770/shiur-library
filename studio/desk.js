// The page of the studio. It draws what the server knows, and asks again every second or two while something is running.
import { clock, lookAt, touched } from '/transcript.js'

const keyInAddress = () => /^#[0-9a-f]{16,}$/.test(location.hash)
if (keyInAddress()) {
  sessionStorage.setItem('key', location.hash.slice(1))
  history.replaceState(null, '', '/') // it doesn't stay in the address
}
const KEY = sessionStorage.getItem('key') ?? ''

// ---- small tools

async function call(path, options = {}) {
  const answer = await fetch(path, { ...options, headers: { 'x-key': KEY, ...options.headers } }).catch(() => { throw new Error('השולחן נסגר. מפעילים שוב: npm run studio') })
  const data = await answer.json().catch(() => ({}))
  if (!answer.ok) throw new Error(data.error ?? 'משהו לא עבד')
  return data
}
const post = (what, data = {}) => call(`/${what}`, { method: 'POST', body: JSON.stringify(data) })

function h(tag, props, ...children) {
  const el = document.createElement(tag)
  for (const [name, value] of Object.entries(props ?? {})) {
    if (name.startsWith('on')) el.addEventListener(name.slice(2), value)
    else if (name in el) el[name] = value
    else if (value !== false && value != null) el.setAttribute(name, value)
  }
  el.append(...children.flat(9).filter((c) => c !== null && c !== undefined && c !== false))
  return el
}
const p = (...children) => h('p', null, ...children)
const hint = (...children) => h('p', { className: 'hint' }, ...children)
const latin = (text) => h('bdi', { dir: 'ltr' }, text)
const code = (text) => h('pre', { dir: 'ltr' }, text)
const letter = (text) => h('pre', { className: 'letter', dir: 'auto' }, text) // each line in the direction of its first letter
const field = (label, input, more) => h('label', { className: 'field' }, h('span', null, label), input, more && h('small', null, more))

const notice = document.getElementById('notice')
let fading
function say(message, bad = false) {
  notice.textContent = message
  notice.className = bad ? 'shown bad' : 'shown'
  clearTimeout(fading)
  fading = setTimeout(() => { notice.className = '' }, bad ? 9000 : 4000)
}
/** A button that does something: it can't be pressed twice, and what went wrong is said */
function button(label, act, props = {}) {
  const el = h('button', { type: 'button', ...props }, label)
  el.addEventListener('click', async () => {
    el.disabled = true
    try { await act() } catch (error) { say(error.message, true) } finally { el.disabled = false }
  })
  return el
}

const minutes = (seconds) => (seconds < 90 ? 'דקה' : `${Math.round(seconds / 60)} דקות`)
const day = (iso) => (iso ? iso.split('-').map(Number).reverse().join('.') : 'בלי תאריך')
const many = (n, one, more) => (n === 1 ? one : `${n} ${more}`)

// ---- what is known now

let state = null
const at = (stage) => state.lessons.filter((l) => l.stage === stage && !l.sample)
const job = (kind) => state.jobs.find((j) => j.kind === kind)
const running = (kind) => !!job(kind)?.running

const STEPS = [
  ['bring', 'להביא', null, bring],
  ['listen', 'לתמלל', 'recorded', listen],
  ['review', 'לעבור ולאשר', 'transcribed', review],
  ['write', 'לסכם', 'shared', summaries],
  ['publish', 'לפרסם', null, publish],
]
const main = document.getElementById('main')

/** Which part is open: #/listen, or #/lesson/2026-12-01. Without one, the first step that has work waiting. */
function route() {
  const [, part, id] = location.hash.split('/')
  if (part === 'lesson' && id) return { part, id: decodeURIComponent(id) }
  if (STEPS.some(([key]) => key === part)) return { part }
  const next = STEPS.find(([, , stage]) => stage && at(stage).length)
  const first = next ? next[0] : at('summarized').length ? 'publish' : 'bring'
  history.replaceState(null, '', `#/${first}`) // from here on only a click moves to another part
  return { part: first }
}

let drawn = ''
function draw(force = false) {
  const { part, id } = route()
  document.getElementById('library').textContent = state.config.title
  document.getElementById('steps').replaceChildren(...STEPS.map(([key, name, stage], i) => {
    const waiting = stage ? at(stage).length : 0
    return h('li', null, h('a', { href: `#/${key}`, 'aria-current': key === part || (part === 'lesson' && key === 'review') ? 'step' : null },
      h('b', null, i + 1), name, waiting > 0 && h('small', { title: 'מחכים כאן' }, waiting)))
  }))
  const now = JSON.stringify([part, id, state.config, state.lessons, state.tools, part === 'lesson' ? '' : state.jobs.map(({ kind, running, code }) => [kind, running, code])])
  if (part === 'lesson') { if (force || drawn !== `lesson ${id}`) { drawn = `lesson ${id}`; lesson(id) } }
  else if (force || (now !== drawn && !(main.contains(document.activeElement) && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)))) {
    drawn = now
    main.replaceChildren(...STEPS.find(([key]) => key === part)[3]().filter(Boolean))
  }
  for (const box of document.querySelectorAll('[data-job]')) fill(box)
}

let timer
async function look(force = false) {
  clearTimeout(timer)
  try {
    state = await call('/state')
    draw(force)
  } catch (error) {
    if (!state) main.replaceChildren(p(error.message))
    else say(error.message, true)
  }
  timer = setTimeout(look, state?.jobs.some((j) => j.running && j.kind !== 'site') ? 1500 : 8000)
}
const act = (what, data) => async () => { await post(what, data?.()); await look(true) }

// ---- a job that runs, or that has just ended

const TELL = {
  import: ['מביא את ההקלטות ובודק את התאריכים. תיקייה גדולה יכולה לקחת כמה דקות.', 'ההקלטות כאן.', 'ההבאה לא הושלמה.'],
  transcribe: ['מתמלל. אפשר להמשיך לעבוד בינתיים, ואפשר גם לעצור: מה שמוכן נשמר.', 'התמלול הסתיים.', 'התמלול נעצר, או שהקלטה אחת לא תומללה.'],
  suggest: ['המודל קורא את התמלול ומסמן מקומות שצריך לבדוק.', 'המודל סיים. המקומות מסומנים.', 'המודל לא סיים.'],
  summarize: ['סוכן אחד כותב, וסוכן אחר משווה לתמלול ומתקן. שיעור ארוך לוקח כמה דקות.', 'הסיכומים מוכנים. כדאי לקרוא אותם לפני שמפרסמים.', 'הסיכום לא הושלם. מה שכבר נכתב נשמר, ואפשר להפעיל שוב.'],
  tasks: ['עובד…', 'הטקסטים מוכנים.', 'לא הושלם.'],
  site: ['האתר פתוח לתצוגה במחשב הזה.', 'התצוגה נסגרה.', 'האתר לא עלה.'],
}
const box = (kind) => h('div', { className: 'job', 'data-job': kind })
function fill(el) {
  const kind = el.dataset.job, j = job(kind)
  el.hidden = !j
  if (!j) return
  const text = j.log.join('\n')
  const mark = `${j.running}${j.code}${text.length}${text.slice(-80)}`
  if (el.dataset.mark === mark) return
  el.dataset.mark = mark
  const open = el.querySelector('details')?.open || (!j.running && (j.code > 0 || kind === 'import' || kind === 'summarize')) // where each date is from, and what the agent wasn't sure of
  el.className = `job ${j.running ? 'busy' : j.code ? 'failed' : 'done'}`
  el.replaceChildren(h('p', null, h('b', null, TELL[kind][j.running ? 0 : j.code ? 2 : 1]), ' ', j.running && button('לעצור', act('stop', () => ({ kind })), { className: 'plain' })))
  if (j.log.length) el.append(h('details', { open }, h('summary', null, 'מה קורה מאחורי הקלעים'), code(j.log.slice(-25).join('\n'))))
}

// ---- 1. bring

function bring() {
  const place = h('input', { type: 'text', dir: 'ltr', placeholder: 'https://drive.google.com/drive/folders/…', autocomplete: 'off', spellcheck: false })
  const file = h('input', { type: 'file', accept: '.zip,.m4a,.mp3,.ogg,.opus,.wav,.aac,.mp4,.flac' })
  const least = h('input', { type: 'number', min: 0, max: 600, value: 5, className: 'tiny' })
  const series = h('input', { type: 'text', maxLength: 200, placeholder: 'למשל: מסכת ברכות' })
  const options = () => ({ minutes: least.value, series: series.value })
  const real = state.lessons.filter((l) => !l.sample), hours = real.reduce((sum, l) => sum + l.seconds, 0) / 3600
  return [
    h('h2', null, 'מאיפה להביא את השיעורים?'),
    !state.tools.uv || !state.tools.sound ? missing() : null,
    h('section', { className: 'card' },
      field('קישור לתיקייה ב־Google Drive, או נתיב של תיקייה או קובץ במחשב', place, 'התיקייה ב־Drive צריכה להיות פתוחה לכל מי שיש לו את הקישור.'),
      button('להביא', async () => { await post('import', { place: place.value, ...options() }); await look(true) }, { className: 'main' })),
    h('section', { className: 'card' },
      field('או קובץ: ZIP של קבוצת WhatsApp, או ZIP שהורדתם מ־Drive', file, 'בטלפון, בתפריט של הקבוצה: ״ייצוא הצ׳אט״, ואז ״צירוף מדיה״. מתוך הצ׳אט נלקחים התאריכים, וגם סיכומים שנשלחו ליד הקלטה. הוא נשאר במחשב הזה.'),
      button('להביא את הקובץ', async () => {
        if (!file.files[0]) throw new Error('עוד לא נבחר קובץ')
        say('הקובץ מועתק לתיקיית העבודה…')
        await call(`/upload?${new URLSearchParams({ name: file.files[0].name, ...options() })}`, { method: 'POST', body: file.files[0] })
        await look(true)
      }, { className: 'main' })),
    h('div', { className: 'inline' }, field('רק הקלטות של יותר מ־(דקות)', least), field('שם הסדרה, אם כולן מסדרה אחת', series)),
    box('import'),
    real.length > 0 && p(`בספרייה יש ${many(real.length, 'הקלטה אחת', 'הקלטות')}${hours >= 1 ? `, ${Math.round(hours)} שעות` : ''}. `, h('a', { href: '#/listen' }, 'הלאה: לתמלל')),
    settings(),
  ]
}

const missing = () => h('section', { className: 'card warn' }, h('b', null, 'חסרה תוכנה במחשב:'), h('ul', null,
  !state.tools.uv && h('li', null, latin('uv'), ', שמריץ את התמלול. ', h('a', { href: 'https://docs.astral.sh/uv/getting-started/installation/', target: '_blank', rel: 'noopener' }, 'איך מתקינים')),
  !state.tools.sound && h('li', null, latin('ffmpeg'), ', שפותח את קובצי הקול. ', h('a', { href: 'https://ffmpeg.org/download.html', target: '_blank', rel: 'noopener' }, 'איך מתקינים'))))

function settings() {
  const { config } = state
  const inputs = {
    title: h('input', { type: 'text', value: config.title ?? '', maxLength: 100 }),
    about: h('input', { type: 'text', value: config.about ?? '', maxLength: 300 }),
    speaker: h('input', { type: 'text', value: config.speaker ?? '', maxLength: 30 }),
    permission: h('input', { type: 'text', value: config.permission ?? '', maxLength: 500, placeholder: 'למשל: הרב כהן הסכים בכתב, 28.12.2026' }),
    approver: h('input', { type: 'text', value: config.approver ?? '', maxLength: 200, placeholder: 'למשל: הרב כהן, או מי שהיה בשיעור' }),
    transcripts: h('input', { type: 'text', value: config.transcripts ?? '', maxLength: 500, placeholder: 'למשל: כדי לקבל תמלול כותבים תגובה למשימה.' }),
    repo: h('input', { type: 'text', value: config.repo ?? '', maxLength: 140, dir: 'ltr', placeholder: 'owner/name' }),
  }
  return h('details', { className: 'card', open: state.lessons.every((l) => l.sample) || !config.permission?.trim() },
    h('summary', null, 'פרטי הספרייה'),
    field('השם שלה', inputs.title), field('משפט אחד עליה', inputs.about),
    field('איך לקרוא בתמלול למי שמלמד', inputs.speaker, 'הרב, הרבנית, המרצה.'),
    field('מי הסכים לפרסם את השיעורים, ומתי', inputs.permission, 'בלי זה שום תמלול לא משותף. המשפט הזה מופיע באתר.'),
    field('מי קורא כל סיכום לפני שהוא מתפרסם', inputs.approver, 'צריך את זה כדי לבקש עזרה מהגמ״ח.'),
    field('התמלולים לא ציבוריים? כאן כותבים איך מקבלים תמלול', inputs.transcripts, 'שדה ריק: כל תמלול שאושר מופיע במאגר ובאתר. כשכתוב כאן משפט, התמלולים נשארים במחשב, ורק המשפט מופיע במשימות.'),
    field('הכתובת של הספרייה ב־GitHub, אם יש', inputs.repo),
    button('לשמור', async () => {
      await post('settings', Object.fromEntries(Object.entries(inputs).map(([name, input]) => [name, input.value])))
      say('נשמר')
      await look(true)
    }, { className: 'main' }))
}

// ---- 2. transcribe

function listen() {
  const waiting = at('recorded'), two = h('input', { type: 'checkbox' })
  return [
    h('h2', null, waiting.length ? `${many(waiting.length, 'הקלטה אחת מחכה', 'הקלטות מחכות')} לתמלול` : 'אין הקלטות שמחכות לתמלול'),
    p('התמלול רץ על המחשב הזה, וההקלטות לא נשלחות לשום מקום. בפעם הראשונה יורדים המודלים, פחות משני ', latin('GB'), '.'),
    !state.tools.uv || !state.tools.sound ? missing() : null,
    waiting.length > 0 && h('div', { className: 'actions' },
      button(waiting.length === 1 ? 'לתמלל' : 'לתמלל את כולן', act('transcribe', () => ({ two: two.checked })), { className: 'main', disabled: running('transcribe') }),
      state.tools.apple && waiting.length > 1 && h('label', { className: 'check' }, two, h('span', null, 'שתיים במקביל, במחשב עם זיכרון של 32 ', latin('GB'), ' ומעלה'))),
    box('transcribe'),
    waiting.length > 0 && [hint('זה הזמן לתקן תאריך או שם. השמות מתפרסמים עם הספרייה, אז לא משאירים בהם שם של אדם פרטי. אחרי שמשתפים תמלול, התאריך הוא חלק מהכתובת של השיעור.'), h('ul', { className: 'rows' }, waiting.map(editable))],
    !waiting.length && at('transcribed').length > 0 && p(h('a', { href: '#/review' }, 'הלאה: לעבור על התמלולים ולאשר')),
  ].flat()
}
function editable(l) {
  const save = (name, input) => async () => {
    try { await post('correct', { id: l.id, [name]: input.value }); say('תוקן') } catch (error) { say(error.message, true); input.value = (name === 'name' ? l.given : l.date) ?? '' }
    input.blur()
    await look(true)
  }
  const date = h('input', { type: 'date', value: l.date ?? '', 'aria-label': 'תאריך' }), title = h('input', { type: 'text', value: l.given, placeholder: l.name, maxLength: 200, 'aria-label': 'שם' })
  date.addEventListener('change', save('date', date))
  title.addEventListener('change', save('name', title))
  return h('li', { className: 'row' }, date, title, h('span', { className: 'side' }, minutes(l.seconds)), h('span', { className: 'side' }, l.listening ? 'מתומלל עכשיו' : l.here ? 'מחכה' : 'ההקלטה לא במחשב הזה'), l.hint && chat(l))
}
/** What the group wrote near the recording: it helps to give a name. It never leaves this computer. */
const chat = (l) => h('details', { className: 'chat', ontoggle: async (event) => {
  const el = event.target
  if (el.open && el.childElementCount === 1) el.append(h('pre', { dir: 'auto' }, (await call(`/hint/${encodeURIComponent(l.id)}`)).text))
} }, h('summary', null, 'מה כתבו בקבוצה ליד ההקלטה'))

// ---- 3. review

function review() {
  const waiting = at('transcribed'), done = state.lessons.filter((l) => ['shared', 'summarized'].includes(l.stage) && l.here)
  const permission = h('input', { type: 'text', maxLength: 500, placeholder: 'למשל: הרב כהן הסכים בכתב, 28.12.2026' })
  const row = (l) => h('li', { className: 'row' }, h('span', { className: 'side' }, day(l.date)), h('a', { href: `#/lesson/${encodeURIComponent(l.id)}` }, l.name),
    h('span', { className: 'side' }, minutes(l.seconds)), h('span', { className: 'side' }, l.cuts ? many(l.cuts, 'קטע אחד יוצא', 'קטעים יוצאים') : l.reviewed ? 'נבדק במודל' : ''))
  return [
    h('h2', null, waiting.length ? `${many(waiting.length, 'תמלול אחד מחכה', 'תמלולים מחכים')} לאישור` : 'אין תמלולים שמחכים לאישור'),
    p('לפני שתמלול יוצא מהמחשב הזה עוברים עליו ומוציאים ממנו דברים פרטיים: בריאות, כסף, משפחה, שמות. מה שעלה פעם אחת לרשת כבר לא בידיים שלכם.'),
    !state.config.permission?.trim() && h('section', { className: 'card warn' },
      field('מי הסכים לפרסם את השיעורים, ומתי?', permission, 'שואלים את מי שמלמד, ומחכים לתשובה ברורה.'),
      button('לשמור', act('settings', () => ({ permission: permission.value })), { className: 'main' })),
    waiting.length > 0 && h('ul', { className: 'rows' }, waiting.map(row)),
    !waiting.length && (at('shared').length > 0 ? p(h('a', { href: '#/write' }, 'הלאה: לסכם')) : at('recorded').length > 0 && p(h('a', { href: '#/listen' }, 'קודם לתמלל'))),
    done.length > 0 && h('details', { className: 'card' }, h('summary', null, `כבר אושרו: ${done.length}`), h('ul', { className: 'rows' }, done.map(row))),
  ]
}

const WHY = {
  'a phone or an identity number': 'טלפון או מספר זהות', 'an address': 'כתובת', 'somebody asked not to record or not to tell': 'ביקשו לא להקליט או לא לספר',
  health: 'בריאות', money: 'כסף', family: 'משפחה',
}
const why = (text) => text.split(', ').map((w) => WHY[w] ?? 'סימון של המודל').join(', ')

async function lesson(id) {
  const l = state.lessons.find((x) => x.id === id)
  main.replaceChildren(p('רגע אחד…'))
  let data
  try { data = await call(`/lesson/${encodeURIComponent(id)}`) } catch (error) { return main.replaceChildren(p(error.message)) }
  const { turns, seconds } = data
  const until = (i) => Math.max(turns[i + 1]?.[0] ?? seconds, turns[i][0] + 0.5)
  let goes = touched(turns, data.cuts, seconds)
  const places = lookAt(turns, data.suggested)
  const ranges = () => {
    const out = []
    goes.forEach((gone, i) => { if (gone) { if (i && goes[i - 1]) out.at(-1)[1] = until(i); else out.push([turns[i][0], until(i)]) } })
    return out
  }

  const player = h('audio', { controls: true, preload: 'none', src: l.here ? `/sound/${encodeURIComponent(id)}?key=${KEY}` : '' })
  const play = (i) => { player.currentTime = turns[i][0]; player.play().catch(() => say('ההקלטה לא נוגנה', true)) }
  const count = h('b'), go = button('', async () => {
    const shown = ranges() // what is struck out now is what stays here, whatever happened to the earlier clicks
    await saving
    const { cuts, again } = await post('share', { id, cuts: shown })
    say(`${cuts ? `התמלול אושר, בלי ${many(cuts, 'קטע אחד', 'קטעים')}` : 'התמלול אושר'}${again ? '. הסיכום נכתב לפי הנוסח הקודם, ולכן הוא ירד מהאתר ומחכה לסיכום חדש' : ''}`)
    location.hash = '#/review'
    await look(true)
  }, { className: 'main' })
  const paint = () => {
    rows.forEach((row, i) => { row.classList.toggle('gone', goes[i]); row.lastChild.textContent = goes[i] ? 'להשאיר' : 'להוציא'; row.lastChild.setAttribute('aria-pressed', goes[i]) })
    const n = ranges().length
    count.textContent = n ? many(n, 'קטע אחד יוצא', 'קטעים יוצאים') : 'שום קטע לא יוצא'
    go.textContent = n ? 'לאשר בלי הקטעים האלה' : 'לאשר את כל התמלול'
  }
  let last = null, saving = Promise.resolve(), saved = data.cuts, clicks = 0
  const toggle = (i, event) => {
    const to = !goes[i]
    const [a, b] = event.shiftKey && last !== null ? [Math.min(last, i), Math.max(last, i)] : [i, i]
    goes = goes.map((gone, n) => (n >= a && n <= b ? to : gone))
    last = i
    const cuts = ranges()
    goes = touched(turns, cuts, seconds) // two lines of the same second go together
    paint()
    const click = ++clicks
    saving = saving.then(() => post('mark', { id, cuts })).then(() => { saved = cuts }, (error) => say(error.message, true)).then(() => {
      if (click !== clicks) return
      goes = touched(turns, saved, seconds) // a line that couldn't be saved doesn't look removed
      paint()
    })
  }
  const rows = turns.map(([t, who, words], i) => h('li', { className: places.has(i) ? 'look' : '' },
    h('button', { type: 'button', className: 'time', title: 'לשמוע מכאן', onclick: () => play(i) }, clock(t)),
    h('p', null, places.has(i) && h('mark', null, why(places.get(i))), h('b', null, who === 0 ? state.config.speaker : who === -2 ? '?' : who, ': '), words),
    h('button', { type: 'button', className: 'cut', onclick: (event) => toggle(i, event) })))
  player.addEventListener('timeupdate', () => {
    const now = turns.findLastIndex(([t]) => t <= player.currentTime + 0.05)
    rows.forEach((row, i) => row.classList.toggle('now', i === now))
  })
  const marked = [...places.keys()].sort((a, b) => a - b)
  let shown = -1
  const next = () => {
    shown = (shown + 1) % marked.length
    rows[marked[shown]].scrollIntoView({ block: 'center' })
    rows[marked[shown]].querySelector('.time').focus({ preventScroll: true })
  }
  const model = h('select', { 'aria-label': 'מודל' }, state.tools.models.map((m) => h('option', { selected: m.startsWith('gemma') }, m)))
  paint()
  main.replaceChildren(
    h('p', null, h('a', { href: '#/review' }, 'לכל התמלולים')),
    h('h2', null, l.name), hint(day(l.date), ', ', minutes(l.seconds)),
    h('section', { className: 'card' },
      p('עוברים על השורות, מאזינים היכן שצריך, ומוציאים את מה שפרטי. לחיצה על שעה מנגנת משם. לחיצה עם ', latin('Shift'), ' מסמנת את כל השורות עד לשם.'),
      marked.length > 0 && p(`${many(marked.length, 'מקום אחד מסומן', 'מקומות מסומנים')} לבדיקה. `, button('למקום הבא', next, { className: 'plain' })),
      hint(data.asked ? 'גם המודל מפספס, ולכן צריך לקרוא הכול.' : `${marked.length ? 'הסימונים האלה הם לפי מילים בלבד, והם מפספסים' : 'חיפוש לפי מילים לא מצא כאן דבר, אבל הוא מפספס'} את רוב הדברים הפרטיים. צריך לקרוא הכול.`),
      state.tools.models.length > 0 && h('div', { className: 'actions' }, button(data.asked ? 'לשאול שוב מודל מקומי' : 'לשאול מודל מקומי', async () => {
        await post('suggest', { id, model: model.value })
        const wait = setInterval(async () => { if (!running('suggest')) { clearInterval(wait); if (route().id === id) { drawn = ''; await look() } } }, 1500)
        await look()
      }), model, hint('הוא רץ במחשב הזה, בתוכנה ', latin('Ollama'), '.')),
      box('suggest')),
    h('div', { className: 'bar' }, l.here ? player : hint('ההקלטה לא במחשב הזה'), count, go),
    h('ol', { className: 'lines' }, rows),
  )
  for (const el of main.querySelectorAll('[data-job]')) fill(el)
}

// ---- 4. summaries

let texts = null // of the tasks, after they were written
let whole = null // the text of the issue above them, in a library with many
function summaries() {
  const waiting = at('shared'), { agents, gh } = state.tools, { repo } = state.config
  const boxes = waiting.map((l) => h('input', { type: 'checkbox', checked: true, value: l.id }))
  const ids = () => { const some = boxes.filter((b) => b.checked).map((b) => b.value); if (!some.length) throw new Error('עוד לא נבחר שיעור'); return some }
  const agent = h('select', { 'aria-label': 'סוכן' }, agents.map((a) => h('option', { value: a }, { claude: 'Claude Code', codex: 'Codex' }[a])))
  if (!waiting.length) return [h('h2', null, 'אין שיעורים שמחכים לסיכום'), box('summarize'), at('summarized').length > 0 && p(h('a', { href: '#/publish' }, 'הלאה: לפרסם'))]
  return [
    h('h2', null, `${many(waiting.length, 'שיעור אחד מחכה', 'שיעורים מחכים')} לסיכום`),
    h('ul', { className: 'rows' }, waiting.map((l, i) => h('li', { className: 'row' }, h('label', { className: 'check' }, boxes[i], l.name), h('span', { className: 'side' }, day(l.date)), h('span', { className: 'side' }, minutes(l.seconds)),
      h('span', { className: 'side' }, l.halfway ? 'הסיכום נכתב, ועוד לא הושווה לתמלול' : l.issue ? h('a', { href: `https://github.com/${repo}/issues/${l.issue}`, target: '_blank', rel: 'noopener' }, `משימה ${l.issue}`) : '')))),
    h('div', { className: 'two' },
      h('section', { className: 'card' }, h('h3', null, 'לסכם כאן'),
        p('סוכן שכבר מותקן במחשב כותב את הסיכומים, בחשבון שלכם. סוכן נוסף משווה כל סיכום לתמלול, ומתקן. אליהם נשלח רק התמלול שאישרתם.'),
        agents.length ? h('div', { className: 'actions' }, agent, button('לסכם את מה שסימנתי', act('summarize', () => ({ ids: ids(), agent: agent.value })), { className: 'main', disabled: running('summarize') }))
          : p('לא נמצא כאן ', latin('Claude Code'), ' או ', latin('Codex'), '. אפשר לפתוח את התיקייה הזאת בסוכן אחר ולבקש ממנו לסכם לפי ', latin('docs/GUIDE.md'), '.'),
        box('summarize')),
      h('section', { className: 'card' }, h('h3', null, 'לבקש עזרה'),
        p('כל שיעור הופך למשימה פתוחה ב־', latin('GitHub'), '. מתנדבים מ', h('a', { href: 'https://github.com/sagi770/code-gemach', target: '_blank', rel: 'noopener' }, 'גמ״ח קוד'), ' מסכמים אותו עם הסוכן שלהם, ומי שמכיר את השיעור מאשר.'),
        h('div', { className: 'actions' }, button('להכין את הטקסטים', async () => {
          const some = ids().filter((id) => !waiting.find((l) => l.id === id)?.halfway)
          if (!some.length) throw new Error('הסיכום כבר נכתב. נשאר רק להשוות אותו לתמלול, ואת זה עושים כאן.')
          await post('tasks', { ids: some })
          await look()
          while (running('tasks')) { await new Promise((done) => setTimeout(done, 400)); await look() }
          texts = await Promise.all(some.map(async (id) => [id, (await call(`/task/${encodeURIComponent(id)}`)).text]))
          whole = (await call('/library')).text
          await look(true)
        }, { className: 'main', disabled: running('tasks') })),
        texts && [whole && h('details', null, h('summary', null, 'המשימה שמעל כולן: אליה באים, ובה רואים מה כבר נעשה'), letter(whole)), texts.map(([id, text]) => h('details', null, h('summary', null, state.lessons.find((l) => l.id === id)?.name ?? id), letter(text))),
          repo && gh ? button(`לפתוח אותן ב־${repo}`, async () => {
            if (!confirm(`לפתוח את המשימות האלה ב־${repo}, בשם שלכם ב־GitHub? הן ציבוריות, וכל אחד יוכל לקרוא אותן.`)) return
            await post('tasks', { ids: texts.map(([id]) => id), open: true })
            await look(true)
          }) : hint(repo ? 'כדי לפתוח אותן מכאן צריך את התוכנה gh.' : 'כדי לפתוח אותן צריך לכתוב בפרטי הספרייה את הכתובת שלה ב־GitHub.')],
        box('tasks'))),
  ]
}

// ---- 5. publish

function publish() {
  const ready = state.lessons.filter((l) => ['shared', 'summarized'].includes(l.stage))
  return [
    h('h2', null, ready.length ? `${many(ready.length, 'שיעור אחד מוכן', 'שיעורים מוכנים')} לאתר` : 'עוד אין מה לפרסם'),
    p('קודם מסתכלים. הבדיקה האוטומטית מוצאת ציטוטים שלא נאמרו ושעות שלא יכולות להיות נכונות. אם הסיכום אמת, יודע רק מי שמכיר את השיעור.'),
    h('div', { className: 'actions' }, button('לראות את האתר', act('site'), { className: 'main', disabled: running('site') || !ready.length }),
      running('site') && h('a', { href: 'http://localhost:3420/', target: '_blank', rel: 'noopener' }, 'לפתוח את האתר')),
    box('site'),
    h('section', { className: 'card' }, h('h3', null, 'ואז מפרסמים'),
      p('רק התיקייה ', latin('content'), ' יוצאת מהמחשב. ההקלטות והתמלולים המלאים נשארים ב־', latin('work'), ', ו־', latin('git'), ' מתעלם מהם.'),
      code('git add content library.json\ngit commit -m "New lessons"\ngit push'),
      p('האתר הוא קבצים רגילים, וכל שרת יכול להגיש אותם. שתי דרכים בחינם מתוארות ב־', latin('README'), ': ', latin('GitHub Pages'), ' ו־', latin('Vercel'), '.')),
  ]
}

window.addEventListener('hashchange', () => {
  if (keyInAddress()) location.reload() // the studio was started anew, and its address was opened in this tab
  else if (state) { draw(true); scrollTo(0, 0) }
})
look()
