import type { Metadata } from 'next'
import { LessonList } from '@/components/lesson-list'
import { getHeads } from '@/lib/content'
import { hebrewDate, lessonsCount } from '@/lib/format'
import { kindNames, toRow } from '@/lib/rows'

export const metadata: Metadata = { title: 'כל השיעורים' }

export default function Lessons() {
  const heads = getHeads()
  const dated = heads.filter((h) => h.date)
  const [first, last] = [dated[0]?.date, dated.at(-1)?.date]
  return (
    <>
      <header className="head">
        <div className="wrap">
          <h1>כל השיעורים</h1>
          <p>{lessonsCount(heads.length)}{first && last && first !== last ? `, מ${hebrewDate(first)} עד ${hebrewDate(last)}` : ''}.</p>
        </div>
      </header>
      <div className="wrap section"><LessonList rows={heads.map(toRow)} kinds={kindNames()} /></div>
    </>
  )
}
