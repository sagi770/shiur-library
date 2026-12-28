import type { Metadata } from 'next'
import Link from 'next/link'
import { getHead, getIndex } from '@/lib/content'
import { when } from '@/lib/format'

export const metadata: Metadata = { title: 'סיפורים' }

export default function Stories() {
  const { stories } = getIndex()
  return (
    <>
      <header className="head"><div className="wrap"><h1>סיפורים</h1><p>{stories.length ? 'כל הסיפורים שסופרו בשיעורים.' : 'עוד אין כאן סיפורים. הם נאספים לכאן מתוך הסיכומים.'}</p></div></header>
      <section className="wrap section">
        <ul className="rows">
          {stories.map((s) => {
            const head = getHead(s.id)!
            return (
              <li key={`${s.id}:${s.n}`}>
                <Link href={`/lessons/${s.id}/#s${s.n}`}>
                  <span className="rows-side">{s.who || when(head)}{s.who && <small><bdi>{when(head)}</bdi></small>}</span>
                  <span><b>{s.title}</b><span className="rows-text">{s.start}</span><small className="rows-meta">{head.title}</small></span>
                </Link>
              </li>
            )
          })}
        </ul>
      </section>
    </>
  )
}
