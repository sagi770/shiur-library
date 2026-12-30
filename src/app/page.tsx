import Link from 'next/link'
import { Rows } from '@/components/lesson-list'
import { Shelf } from '@/components/shelf'
import { base } from '@/lib/base'
import { getHeads, getIndex, getLibrary, isClosed } from '@/lib/content'
import { lessonsCount } from '@/lib/format'
import { kindNames, toRow } from '@/lib/rows'

const LATEST = 6

export default function Home() {
  const { title, about } = getLibrary()
  const heads = getHeads()
  const topics = getIndex().topics
  const waiting = heads.filter((h) => !h.kind).length
  const hours = Math.round(heads.reduce((sum, h) => sum + h.seconds, 0) / 3600)

  return (
    <>
      <section className="cover">
        <div className="wrap">
          <h1>{title}</h1>
          {about && <p className="cover-sub">{about}</p>}
          <form className="cover-search" action={`${base}/search/`} role="search">
            <input name="q" type="search" placeholder="מילה, מקור או נושא" aria-label="חיפוש בשיעורים" required />
            <button>חיפוש</button>
          </form>
          {heads.length > 0 ? (
            <>
              <Shelf heads={heads} />
              <p className="cover-note">
                {lessonsCount(heads.length)}{hours > 1 && `, ${hours} שעות`}. גובה הספר הוא אורך השיעור, והפסים על השדרה הם הפרקים שלו.
                {waiting > 0 && ` ${waiting === 1 ? 'ספר אחד בלי כריכה מחכה' : `${waiting} ספרים בלי כריכה מחכים`} לסיכום.`}
              </p>
            </>
          ) : <p className="cover-note">המדף עוד ריק. שיעורים יופיעו כאן אחרי ש{isClosed() ? 'הסיכום' : 'התמלול'} שלהם יאושר לפרסום.</p>}
        </div>
      </section>

      {heads.length > 0 && (
        <section className="wrap section">
          <h2>{heads.length > LATEST ? 'השיעורים האחרונים' : 'השיעורים'}</h2>
          <Rows rows={heads.slice(-LATEST).reverse().map(toRow)} kinds={kindNames()} />
          {heads.length > LATEST && <p><Link className="more" href="/lessons/">כל {heads.length} השיעורים</Link></p>}
        </section>
      )}

      {topics.length > 0 && (
        <section className="wrap section">
          <h2>לפי נושאים</h2>
          <dl className="topics">
            {topics.map((g) => (
              <div key={g.title}>
                {topics.length > 1 && <dt>{g.title}</dt>}
                <dd className="chips">{g.topics.map((t) => <Link key={t.name} href={`/key/?q=${encodeURIComponent(t.name)}`}>{t.name}{t.rows.length > 1 && <small>{t.rows.length}</small>}</Link>)}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}
    </>
  )
}
