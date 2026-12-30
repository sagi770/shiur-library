// Finds places in a transcript that may be private. None of the ways finds all of them, so somebody still has to read the text.
// Measured on 67 real lessons, against the parts that AI agents had marked while they read everything:
//   words    18% of the private parts
//   a model  30 of 36 blocks that held one (gemma4:12b on a Mac), and 6 of 24 blocks that didn't
import { clock, HIDDEN } from './transcript.mjs'

const L = '(?<![א-ת])', R = '(?![א-ת])'
const FAMILY = 'אשתי|בעלי|אשתו|בעלה|אבא שלי|אמא שלי|אימא שלי|אבא שלך|אמא שלך|אימא שלך|הבן שלי|הבת שלי|הבן שלך|הבת שלך|אחי הקטן|אחותי|אחי הגדול|חמי|חמותי|גיסי|הגיס שלי|הילדים שלי|הילד שלי|הילדה שלי|הנכד שלי|הנכדה שלי|סבא שלי|סבתא שלי'
const RULES = [
  ['a phone or an identity number', /(?<!\d)0\d{1,2}[- ]?\d{3}[- ]?\d{4}(?!\d)|(?<![\d,.])\d{7,9}(?![\d,.])/],
  ['an address', new RegExp(`${L}(?:ברחוב|רחוב) [א-ת]+(?: [א-ת]+)? \\d+|[\\w.]+@[\\w.]+\\.\\w+`)],
  ['somebody asked not to record or not to tell', new RegExp(`${L}(?:אל תקליט\\S*|לא להקליט|תכבה את ההקלטה|תעצור את ההקלטה|לעצור את ההקלטה|לכבות את ההקלטה|שיישאר בינינו|שישאר בינינו|בינינו לבין עצמנו|לא לפרסום|אל תפרסמ\\S*|אל תספר\\S*|לא לספר ל\\S+|תמחקו? את זה|תמחק את זה)${R}`)],
  ['health', new RegExp(`${L}(?:רפואה שלמה|לרפואת|הרופא אמר|בבית החולים|בבית חולים|אושפז\\S*|אשפוז|הניתוח|ניתוח|כימותרפיה|גידול ממאיר|ההתקף לב|התקף לב|אירוע מוחי|בהיריון|בהריון|הפלה|פסיכולוג\\S*|פסיכיאטר\\S*|דיכאון)${R}`)],
  ['money', new RegExp(`${L}(?:המשכורת שלי|משכורת שלי|המשכנתא שלי|אני מרוויח|הוא מרוויח|חייב לי כסף|חייבים לי|המינוס שלי|פשט רגל|פשיטת רגל|פיטרו אותי|פוטרתי|פיטרו אותו)${R}`)],
  ['family', new RegExp(`${L}(?:${FAMILY}|התגרש\\S*|מתגרש\\S*|השידוך|שלום בית)${R}`)],
]

/** By words alone: quick, and it finds only the obvious.
 * @returns {{ t: number, to: number, why: string, text: string }[]} */
export function flags(turns, end) {
  const out = []
  turns.forEach(([t, who, text], i) => {
    if (who === HIDDEN) return
    const why = RULES.filter(([, rule]) => rule.test(text)).map(([name]) => name)
    if (why.length) out.push({ t, to: turns[i + 1]?.[0] ?? end, why: why.join(', '), text })
  })
  return out
}

const QUESTION = `זה קטע מתמלול של שיעור שמלמדים לקבוצה. מחפשים דברים אישיים שלא צריך לפרסם: מצב רפואי, כסף וחובות, משפחה או בעיה אישית של מישהו מהנוכחים או ממכריהם, שם של אדם פרטי שמספרים עליו, טלפון או כתובת, רכילות, ובקשה לא להקליט או לא לספר.
דוגמאות שהמציאו כדי להסביר את הנלמד, סיפורים על גדולי ישראל ושמות של מפרשים אינם אישיים.
החזר את מספרי השורות שיש בהן דבר אישי. אין כאלה? החזר רשימה ריקה.
JSON: {"lines":[...]}`
const BLOCK = 25 // lines in one question
const OLLAMA = 'http://127.0.0.1:11434'
const MORE = 3e9 // bytes that a model may take on top of what it took at first

/** The models that Ollama has on this computer. The transcript isn't shared yet, so the ones that run in Ollama's cloud are left out. */
export async function localModels() {
  try {
    const answer = await fetch(`${OLLAMA}/api/tags`, { signal: AbortSignal.timeout(3000) })
    return (await answer.json()).models.filter((m) => !m.remote_host && !/cloud$/.test(m.name)).map((m) => m.name)
  } catch {
    return []
  }
}

/** For Apple's chips there are models (their names end with "-mlx") that keep every question in memory: 0.7 GB for each of these, so after 13
 * lessons one of them took 52 GB. A model that grows like that is let go, and Ollama loads it again for the next question. */
const smallest = new Map()
async function letGo(model) {
  try {
    const { size, size_vram } = (await (await fetch(`${OLLAMA}/api/ps`)).json()).models.find((m) => m.name === model)
    const now = Math.max(size ?? 0, size_vram ?? 0)
    smallest.set(model, Math.min(now, smallest.get(model) ?? now))
    if (now - smallest.get(model) > MORE) await fetch(`${OLLAMA}/api/generate`, { method: 'POST', body: JSON.stringify({ model, keep_alive: 0 }) })
  } catch {} // nobody knows how much it takes, and the answers are still good
}

/** By a language model on this computer.
 * @returns {Promise<{ t: number, to: number, why: string, text: string }[]>} */
export async function askModel(turns, end, model, progress = () => {}) {
  if (!(await localModels()).includes(model)) throw new Error(`Ollama has no model with the name ${model} on this computer`)
  const lines = turns.map((turn, i) => ({ t: turn[0], to: turns[i + 1]?.[0] ?? end, who: turn[1], text: turn[2] })).filter((l) => l.who !== HIDDEN)
  const out = []
  for (let i = 0; i < lines.length; i += BLOCK) {
    const block = lines.slice(i, i + BLOCK)
    const answer = await fetch(`${OLLAMA}/api/chat`, {
      method: 'POST',
      body: JSON.stringify({
        model, stream: false, think: false, keep_alive: '5m', options: { temperature: 0, seed: 1, num_ctx: 16384, num_predict: 400 },
        format: { type: 'object', properties: { lines: { type: 'array', items: { type: 'integer' } } }, required: ['lines'] },
        messages: [{ role: 'user', content: `${QUESTION}\n\n${block.map((l, n) => `${n + 1}. ${l.who || 'המרצה'}: ${l.text}`).join('\n')}` }],
      }),
    })
    if (!answer.ok) throw new Error(`Ollama: ${(await answer.text()).slice(0, 200)}`)
    let found
    try {
      found = JSON.parse((await answer.json()).message.content).lines.map((n) => block[n - 1]).filter(Boolean)
    } catch {
      found = block // no clear answer: look at all of it
    }
    out.push(...[...new Set(found)].map(({ t, to, text }) => ({ t, to, why: model, text })))
    await letGo(model)
    progress(Math.min(1, (i + BLOCK) / lines.length))
  }
  return out
}

/** "12:30-14:05" as [750, 845] */
export function range(text, toSeconds) {
  const parts = text.split(/[-–]/).map((p) => toSeconds(p))
  return parts.length === 2 && parts.every(Number.isFinite) && parts[1] > parts[0] ? parts : null
}
export const show = ([from, to]) => `${clock(from)}-${clock(to)}`
