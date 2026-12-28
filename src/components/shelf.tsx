import Link from 'next/link'
import { hebrewYear, lessonsCount, minutes, whenHebrew } from '@/lib/format'
import type { Head } from '@/lib/types'

const SHOWN = 72 // the latest ones: a cover with hundreds of books says nothing

/** Every lesson is a book. Its height is the length of the recording, and the gold lines on its spine are the chapters of the summary. */
export function Shelf({ heads }: { heads: Head[] }) {
  const books = heads.slice(-SHOWN)
  const longest = Math.max(...books.map((h) => h.seconds))
  const size = books.length <= 14 ? 'wide' : books.length <= 36 ? 'medium' : 'narrow'
  // a shelf for each series; without series, one for each Hebrew year
  const bySeries = books.some((h) => h.series)
  const shelves = new Map<string, Head[]>()
  for (const h of books) {
    const label = bySeries ? h.series || 'שיעורים נוספים' : h.date ? hebrewYear(h.date) : ''
    shelves.set(label, [...(shelves.get(label) ?? []), h])
  }
  return (
    <div className={`shelves shelves-${size}`}>
      {[...shelves].map(([label, list], n) => (
        <section key={label} className={`shelf leather-${n % 5}`}>
          <ol>
            {list.map((h) => (
              <li key={h.id}>
                <Link
                  className={h.kind ? 'book' : 'book book-plain'} href={`/lessons/${h.id}/`} title={h.title}
                  style={{ height: `${Math.round(48 + 52 * Math.sqrt(h.seconds / longest))}%` }}
                  aria-label={`${h.title}, ${whenHebrew(h)}, ${minutes(h.seconds)}${h.kind ? '' : ', עוד לא סוכם'}`}
                >
                  {h.chapters.filter((t) => t > h.seconds * 0.02).map((t, i) => <i key={i} style={{ top: `${(100 * t) / h.seconds}%` }} />)}
                  {size !== 'narrow' && <span>{h.title}</span>}
                </Link>
              </li>
            ))}
          </ol>
          {label && <h2>{label} <small>{lessonsCount(list.length)}</small></h2>}
        </section>
      ))}
    </div>
  )
}
