'use client'

import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useState } from 'react'
import { clock, plain, typed } from '@/lib/format'
import type { Index } from '@/lib/types'

const PARTS = { topics: 'נושאים', books: 'מקורות', terms: 'מושגים' } as const
type Part = keyof typeof PARTS
type Names = Record<string, { title: string; when: string }>

function Place({ id, names, t = -1 }: { id: string; names: Names; t?: number }) {
  return <Link href={`/lessons/${id}/${t < 0 ? '' : `#t=${t}`}`}>{names[id].title} <small><bdi>{names[id].when}</bdi>{t >= 0 && <>, <bdi>{clock(t)}</bdi></>}</small></Link>
}

export function KeyIndex({ index, names }: { index: Index; names: Names }) {
  const asked = useSearchParams().get('q') ?? ''
  const [words, setWords] = useState(asked)
  const [part, setPart] = useState<Part>('topics')
  const wanted = typed(words).join(' ')
  const match = (text: string) => plain(text).includes(wanted)
  const groups = index.topics.map((g) => ({ ...g, topics: g.topics.filter((x) => match(x.name)) })).filter((g) => g.topics.length)
  const books = index.books.filter((x) => match(`${x.name} ${x.about}`)), terms = index.terms.filter((x) => match(x.name))
  const found = { topics: groups.reduce((sum, g) => sum + g.topics.length, 0), books: books.length, terms: terms.length }
  const open = wanted !== '' && found[part] <= 3
  let letter = ''
  const heading = (name: string) => {
    const first = plain(name).trim().charAt(0)
    if (first === letter) return null
    letter = first
    return <h2 className="key-letter">{first}</h2>
  }

  return (
    <>
      <div className="filters">
        <input type="search" value={words} onChange={(e) => setWords(e.target.value)} placeholder="לסנן את האינדקס" aria-label="סינון האינדקס" />
        <div className="tabs" role="group" aria-label="חלק באינדקס">
          {(Object.keys(PARTS) as Part[]).map((k) => <button key={k} aria-pressed={k === part} onClick={() => setPart(k)}>{PARTS[k]}<small>{found[k]}</small></button>)}
        </div>
      </div>
      {found[part] === 0 && <p>אין כאן ערך כזה. אפשר לנסות בחלק אחר של האינדקס, או ב<Link href={`/search/?q=${encodeURIComponent(words)}`}>חיפוש בכל השיעורים</Link>.</p>}
      <div className="key" key={`${part}:${open}`}>
        {part === 'topics' && groups.map((g) => (
          <section key={g.title}>
            <h2 className="key-group">{g.title}</h2>
            {g.topics.map((x) => (
              <details key={x.name} open={open}><summary>{x.name}<small>{x.rows.length}</small></summary><ul>{x.rows.map((r, i) => <li key={i}><Place id={r.id} names={names} /></li>)}</ul></details>
            ))}
          </section>
        ))}
        {part === 'books' && books.some((x) => x.about) && <p className="hint">השורה שמתחת לשם, מי המחבר ומתי חי, נוספה כאן ולא נאמרה בשיעור.</p>}
        {part === 'books' && books.map((x) => (
          <div key={x.name}>
            {heading(x.name)}
            <details open={open}>
              <summary>{x.name}<small>{x.rows.length}</small></summary>
              {x.about && <p className="by">{x.about}</p>}
              <ul>{x.rows.map((r, i) => <li key={i}>{r.place && <b>{r.place}: </b>}{r.what} <Place id={r.id} names={names} t={r.t} /></li>)}</ul>
            </details>
          </div>
        ))}
        {part === 'terms' && terms.map((x) => (
          <div key={x.name}>
            {heading(x.name)}
            <details open={open}><summary>{x.name}<small>{x.rows.length}</small></summary><ul>{x.rows.map((r, i) => <li key={i}>{r.meaning} <Place id={r.id} names={names} /></li>)}</ul></details>
          </div>
        ))}
      </div>
    </>
  )
}
