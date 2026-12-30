import type { Metadata } from 'next'
import Link from 'next/link'
import { Body, Question, Rich, Time } from '@/components/bits'
import { Transcript } from '@/components/transcript'
import { getHead, getHeads, getLesson, getLibrary, isClosed, kindName } from '@/lib/content'
import { civilDate, hebrewDate, minutes, weekday, when } from '@/lib/format'

type Props = { params: Promise<{ id: string }> }

export const dynamicParams = false
export function generateStaticParams() {
  const heads = getHeads()
  return heads.length ? heads.map(({ id }) => ({ id })) : [{ id: 'none' }] // an export has to have one page at least
}
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const h = getHead((await params).id)
  return h ? { title: `${h.title}, ${when(h)}`, description: h.question || h.brief } : { title: 'עוד אין שיעורים' }
}

export default async function LessonPage({ params }: Props) {
  const { id } = await params
  const heads = getHeads()
  const at = heads.findIndex((h) => h.id === id)
  if (at < 0) return <header className="head"><div className="wrap"><h1>עוד אין שיעורים</h1></div></header>
  const head = heads[at]
  const lesson = getLesson(id)
  const { speaker, repo } = getLibrary()
  const sections: [string, string, number][] = lesson ? [
    ['course', 'מהלך השיעור', lesson.flow.length], ['questions', 'שאלות ותשובות', lesson.questions.length], ['sources', 'מקורות', lesson.sources.length],
    ['conclusions', 'מסקנות', lesson.conclusions.length], ['open', 'נשאר פתוח', lesson.open.length], ['stories', 'סיפורים', lesson.stories.length], ['terms', 'מושגים', lesson.terms.length],
  ] : []

  return (
    <>
      <header className="head">
        <div className="wrap">
          <p className="head-where">{head.date ? <>{weekday(head.date)}, {hebrewDate(head.date)}, <bdi>{civilDate(head.date)}</bdi></> : when(head)}</p>
          <h1>{head.title}</h1>
          <p>{[kindName(head.kind), head.series, head.place, minutes(head.seconds)].filter(Boolean).join(', ')}</p>
        </div>
      </header>
      <nav className="jump" aria-label="בעמוד הזה">
        <div className="wrap">
          {sections.filter(([, , n]) => n).map(([key, name]) => <a key={key} href={`#${key}`}>{name}</a>)}
          {head.shared && <a href="#transcript">התמלול</a>}
        </div>
      </nav>

      {lesson ? (
        <>
          {lesson.note && <p className="wrap hint note">{lesson.note}</p>}
          {(lesson.question.length > 0 || lesson.principle.length > 0) && (
            <section className="wrap lead">
              {lesson.question.length > 0 && <div><h2>השאלה</h2>{lesson.question.map((p, i) => <p key={i}><Rich text={p} /></p>)}</div>}
              {lesson.principle.length > 0 && <div><h2>העיקרון</h2>{lesson.principle.map((p, i) => <p key={i}><Rich text={p} /></p>)}</div>}
            </section>
          )}
          <div className="wrap split">
            <div className="column">
              <section className="section"><h2>בקצרה</h2>{lesson.brief.map((p, i) => <p key={i} className="brief"><Rich text={p} /></p>)}</section>
              <section className="section" id="course">
                <h2>מהלך השיעור</h2>
                {lesson.flow.map((f, i) => <article key={i} className="chapter" id={`c${i + 1}`}><h3>{f.title} <Time t={f.t} /></h3><Body body={f.body} /></article>)}
              </section>
              {lesson.questions.length > 0 && <section className="section" id="questions"><h2>שאלות ותשובות</h2>{lesson.questions.map((q, i) => <Question key={i} q={q} />)}</section>}
              {lesson.sources.length > 0 && (
                <section className="section" id="sources">
                  <h2>מקורות</h2>
                  <dl className="views">{lesson.sources.map((s, i) => <div key={i}><dt>{s.name}<small>{s.place}</small></dt><dd>{s.what} <Time t={s.t} /></dd></div>)}</dl>
                </section>
              )}
              {lesson.conclusions.length > 0 && <section className="section" id="conclusions"><h2>מסקנות</h2><p className="hint">כך נאמר בשיעור.</p><ul className="list">{lesson.conclusions.map((c, i) => <li key={i}><Rich text={c.text} /> <Time t={c.t} /></li>)}</ul></section>}
              {lesson.open.length > 0 && <section className="section" id="open"><h2>נשאר פתוח</h2><ul className="list">{lesson.open.map((x, i) => <li key={i}><Rich text={x} /></li>)}</ul></section>}
              {lesson.stories.length > 0 && (
                <section className="section" id="stories">
                  <h2>סיפורים</h2>
                  {lesson.stories.map((s, i) => <article key={i} className="chapter" id={`s${i}`}><h3>{s.title} <Time t={s.t} /></h3>{s.who && <p className="by">מספר: {s.who}</p>}<Body body={s.body} /></article>)}
                </section>
              )}
              {lesson.terms.length > 0 && <section className="section" id="terms"><h2>מושגים</h2><dl className="terms">{lesson.terms.map((t, i) => <div key={i}><dt>{t.term}</dt><dd>{t.meaning}</dd></div>)}</dl></section>}
            </div>
            <aside className="toc" aria-label="פרקי השיעור">
              <h2>פרקי השיעור</h2>
              <ol>{lesson.flow.map((f, i) => <li key={i}><a href={`#c${i + 1}`}>{f.title}</a></li>)}</ol>
              {lesson.topics.length > 0 && <><h2>נושאים</h2><p className="toc-topics">{lesson.topics.map((t) => <Link key={t} href={`/key/?q=${encodeURIComponent(t)}`}>{t}</Link>)}</p></>}
            </aside>
          </div>
        </>
      ) : (
        <div className="wrap section prose">
          <h2>השיעור הזה מחכה לסיכום</h2>
          <p>התמלול שלו כבר כאן.{repo && <> אפשר לעזור: <a href={`https://github.com/${repo}/issues${head.issue ? `/${head.issue}` : ''}`}>{head.issue ? 'המשימה של השיעור הזה' : 'המשימות הפתוחות של הספרייה'}</a>.</>}</p>
        </div>
      )}

      <section className="wrap section" id="transcript">
        <h2>התמלול</h2>
        {head.shared
          ? <><p className="hint">תמלול אוטומטי, עם שגיאות שמיעה, בעיקר בארמית ובשמות. גם החלוקה לדוברים אוטומטית.</p><Transcript id={id} speaker={speaker} /></>
          : <p>{isClosed() ? 'התמלולים של הספרייה הזאת לא מתפרסמים. הזמנים שבסיכום הם המקומות בהקלטה.' : 'התמלול של השיעור הזה לא פורסם.'}</p>}
        {repo && lesson && <p className="hint fix"><a href={`https://github.com/${repo}/edit/main/content/lessons/${id}.md`}>מצאתם טעות? הצעת תיקון לסיכום</a></p>}
      </section>

      <nav className="wrap turn" aria-label="שיעורים סמוכים">
        {at > 0 && <Link href={`/lessons/${heads[at - 1].id}/`}><small>השיעור הקודם, <bdi>{when(heads[at - 1])}</bdi></small>{heads[at - 1].title}</Link>}
        {at < heads.length - 1 && <Link className="turn-next" href={`/lessons/${heads[at + 1].id}/`}><small>השיעור הבא, <bdi>{when(heads[at + 1])}</bdi></small>{heads[at + 1].title}</Link>}
      </nav>
    </>
  )
}
