'use client'

import Link from 'next/link'
import { useState } from 'react'
import { civilDate, hebrewDate, minutes, plain, typed, when } from '@/lib/format'
import type { Head } from '@/lib/types'

export type Row = Pick<Head, 'id' | 'date' | 'number' | 'seconds' | 'kind' | 'title' | 'place' | 'series'> & { text: string }

export const Rows = ({ rows, kinds }: { rows: Row[]; kinds: Record<string, string> }) => (
  <ul className="rows">
    {rows.map((r) => (
      <li key={r.id}>
        <Link href={`/lessons/${r.id}/`}>
          <span className="rows-side">{r.date ? hebrewDate(r.date) : when(r)}<small>{r.date && <><bdi>{civilDate(r.date)}</bdi>, </>}{minutes(r.seconds)}</small></span>
          <span>
            <b>{r.title}</b>
            {r.text && <span className="rows-text">{r.text}</span>}
            <small className="rows-meta">{[r.kind ? kinds[r.kind] : 'עוד לא סוכם', r.series, r.place].filter(Boolean).join(', ')}</small>
          </span>
        </Link>
      </li>
    ))}
  </ul>
)

/** All the lessons, with filters for the words, the series and the kind. A filter with one choice isn't shown. */
export function LessonList({ rows, kinds }: { rows: Row[]; kinds: Record<string, string> }) {
  const [kind, setKind] = useState('')
  const [series, setSeries] = useState('')
  const [words, setWords] = useState('')
  const wanted = typed(words)
  const allSeries = [...new Set(rows.map((r) => r.series).filter(Boolean))]
  const allKinds = [...new Set(rows.map((r) => r.kind ?? ''))]
  const shown = rows.filter((r) => (!kind || (r.kind ?? 'none') === kind) && (!series || r.series === series)
    && wanted.every((w) => plain(`${r.title} ${r.text} ${r.place} ${r.series} ${when(r)} ${r.date ? hebrewDate(r.date) : ''}`).includes(w)))

  return (
    <>
      <div className="filters">
        <input type="search" value={words} onChange={(e) => setWords(e.target.value)} placeholder="כותרת, תאריך או שם ההקלטה" aria-label="סינון לפי מילים" />
        {allSeries.length > 1 && (
          <select value={series} onChange={(e) => setSeries(e.target.value)} aria-label="סינון לפי סדרה">
            <option value="">כל הסדרות</option>
            {allSeries.map((s) => <option key={s}>{s}</option>)}
          </select>
        )}
        {allKinds.length > 1 && (
          <select value={kind} onChange={(e) => setKind(e.target.value)} aria-label="סינון לפי סוג">
            <option value="">כל הסוגים</option>
            {allKinds.map((k) => <option key={k} value={k || 'none'}>{k ? kinds[k] : 'עוד לא סוכמו'}</option>)}
          </select>
        )}
      </div>
      {shown.length === 0 && <p>אין שיעור שמתאים לסינון. אפשר למחוק את המילים או לבחור הכול.</p>}
      <Rows rows={shown} kinds={kinds} />
    </>
  )
}
