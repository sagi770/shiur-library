import Link from 'next/link'
import { Fragment } from 'react'
import { getHead, getHeads, isClosed } from '@/lib/content'
import { clock, when } from '@/lib/format'
import type { Block, Lesson } from '@/lib/types'

/** A time in the recording; it opens the transcript of the same page there. When the transcripts are closed, links from the search and the index lead to the time itself */
export const Time = ({ t }: { t: number }) => (isClosed()
  ? <span className="time" id={`t=${t}`} title="הזמן בהקלטה">{clock(t)}</span>
  : <a className="time" href={`#t=${t}`} title="למקום הזה בתמלול">{clock(t)}</a>)

/** A time in a recording that has its own page */
function Ref({ id, t }: { id: string; t?: number }) {
  const head = getHead(id)
  if (!head) return null
  return (
    <Link className="ref" href={`/lessons/${id}/${t === undefined ? '' : `#t=${t}`}`} title={head.title}>
      <bdi>{when(head)}</bdi>{t !== undefined && <bdi>{clock(t)}</bdi>}
    </Link>
  )
}

const toSeconds = (text: string) => text.split(':').reduce((sum, n) => sum * 60 + Number(n), 0)

/** A date such as 1.12.2026 is a link, if a lesson was held on it */
const dated = (text: string) => text.split(/(?<![\d.])(\d{1,2}\.\d{1,2}\.20\d\d)(?![\d.]*\d)/).map((part, i) => {
  if (i % 2 === 0) return part
  const [day, month, year] = part.split('.')
  const head = getHeads().find((h) => h.date === `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`)
  return head ? <Link key={i} className="day" href={`/lessons/${head.id}/`} title={head.title}><bdi>{part}</bdi></Link> : part
})

const REF = String.raw`\[\d[\d-]*(?:\s+[\d:]+)?\]`
/** "word [ref] [ref]." is drawn as "word. [ref] [ref]": a full stop after a link stands alone, sometimes at the start of a line */
const stopFirst = (text: string) => text.replace(new RegExp(`\\s*(${REF}(?:\\s*${REF})*)([.,;:?!]+)`, 'g'), '$2 $1')

/** Text in which [2026-12-01 1:15] is a link to that place, and a date to the lesson of that day */
export function Rich({ text }: { text: string }) {
  const parts = stopFirst(text).split(/\[(\d[\d-]*)(?:\s+([\d:]+))?\]/)
  return parts.map((part, i) => {
    if (i % 3 === 0) return <Fragment key={i}>{dated(part)}</Fragment>
    if (i % 3 === 1) return <Ref key={i} id={part} t={parts[i + 1] ? toSeconds(parts[i + 1]) : undefined} />
    return null
  })
}

export const Body = ({ body }: { body: Block[] }) => body.map((b, i) =>
  b.quote === undefined ? <p key={i}><Rich text={b.p ?? ''} /></p> : (
    <figure key={i} className="quote">
      <blockquote>{b.quote}</blockquote>
      <figcaption>{b.who} <Time t={b.t} /></figcaption>
    </figure>
  ))

/** A question with its answers */
export const Question = ({ q }: { q: Lesson['questions'][number] }) => (
  <article className="ask">
    <h3>{q.title} <Time t={q.t} /></h3>
    <p><b>{q.by || 'שאלה'}:</b> <Rich text={q.q} /></p>
    {q.answers.map((a, i) => <p key={i} className="answer"><b>תשובה:</b> <Rich text={a} /></p>)}
    {q.open && <p className="still"><b>נשאר פתוח:</b> <Rich text={q.open} /></p>}
  </article>
)
