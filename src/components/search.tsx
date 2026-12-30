'use client'

import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useDeferredValue, useEffect, useMemo, useState } from 'react'
import { base } from '@/lib/base'
import { clock, plain } from '@/lib/format'
import { type Hit, type Talk, searchSummaries, searchTranscript, snippet, talk, terms } from '@/lib/search'
import type { SearchData, Turn } from '@/lib/types'

const NAMES: Record<Hit['kind'], string> = { brief: 'סיכום', flow: 'מהלך', question: 'שאלה', source: 'מקור', story: 'סיפור', term: 'מושג', conclusion: 'מסקנות', transcript: 'תמלול' }
const PAGE = 12

/** The results, lesson by lesson */
function Results({ hits, data, query }: { hits: Hit[]; data: SearchData; query: string }) {
  const [limit, setLimit] = useState(PAGE)
  const groups = new Map<number, Hit[]>()
  for (const hit of hits) groups.set(hit.lesson, [...(groups.get(hit.lesson) ?? []), hit])
  return (
    <>
      <ul className="found">
        {[...groups].slice(0, limit).map(([n, list]) => {
          const { id, title, when } = data.lessons[n]
          return (
            <li key={n}>
              <h2><Link href={`/lessons/${id}/`}>{title}</Link> <small><bdi>{when}</bdi></small></h2>
              {list.slice(0, 4).map((hit, i) => (
                <Link key={i} className="found-hit" href={`/lessons/${id}/${hit.t >= 0 ? `#t=${hit.t}` : ''}`}>
                  <span className="found-where">{NAMES[hit.kind]}{hit.t >= 0 && <bdi>{clock(hit.t)}</bdi>}</span>
                  <span><b>{hit.title}{hit.kind === 'transcript' && hit.title && ':'}</b> {snippet(hit.text, query).map(([text, mark], k) => (mark ? <mark key={k}>{text}</mark> : text))}</span>
                </Link>
              ))}
              {list.length > 4 && <p className="hint">ועוד {list.length - 4} מקומות בשיעור הזה.</p>}
            </li>
          )
        })}
      </ul>
      {groups.size > limit && <button className="button" onClick={() => setLimit(limit + PAGE)}>עוד תוצאות</button>}
    </>
  )
}

export function Search({ speaker, closed }: { speaker: string; closed: boolean }) {
  const asked = useSearchParams().get('q') ?? ''
  const [words, setWords] = useState(asked)
  const query = useDeferredValue(words)
  const [data, setData] = useState<SearchData | null>(null)
  const [failed, setFailed] = useState(false)
  const [deep, setDeep] = useState(false)
  const [talks, setTalks] = useState<Record<string, Talk>>({})

  useEffect(() => {
    let current = true
    fetch(`${base}/data/search.json`).then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d: SearchData) => { if (current) setData(d) }, () => { if (current) setFailed(true) })
    return () => { current = false }
  }, [])

  // the address follows the words, so that the way back from a result leads to the same results
  useEffect(() => {
    window.history.replaceState(null, '', `${base}/search/${query ? `?q=${encodeURIComponent(query)}` : ''}`)
  }, [query])

  const waiting = data?.lessons.filter((l) => l.shared && !talks[l.id]) ?? []
  const next = deep ? waiting.slice(0, 6).map((l) => l.id).join(',') : ''
  useEffect(() => {
    if (!next) return
    let current = true
    const load = (id: string) => fetch(`${base}/data/t/${id}.json`).then((r) => r.json() as Promise<Turn[]>).catch(() => [])
    Promise.all(next.split(',').map((id) => load(id).then((turns) => [id, talk(turns)] as const)))
      .then((loaded) => { if (current) setTalks((before) => ({ ...before, ...Object.fromEntries(loaded) })) })
    return () => { current = false }
  }, [next])

  const ready = useMemo(() => data?.docs.map(([, , , title, text]) => plain(`${title} ${text}`)) ?? [], [data])
  const hits = useMemo(() => (data ? searchSummaries(data, ready, query) : []), [data, ready, query])
  const spoken = useMemo(() => (data && deep ? data.lessons.flatMap((l, n) => (talks[l.id] ? searchTranscript(n, talks[l.id], query, speaker) : [])) : []), [data, deep, talks, query, speaker])
  const typed = terms(query).length > 0

  return (
    <>
      <form className="filters" role="search" onSubmit={(e) => e.preventDefault()}>
        <input type="search" value={words} onChange={(e) => setWords(e.target.value)} placeholder="מילה, מקור או נושא" aria-label="מה לחפש" autoFocus />
        {!closed && <label className="check"><input type="checkbox" checked={deep} onChange={(e) => setDeep(e.target.checked)} /> לחפש גם בתמלולים</label>}
      </form>
      {failed && <p>נתוני החיפוש לא נטענו. כדאי לבדוק את החיבור ולרענן את העמוד.</p>}
      {data && typed && (
        <>
          <p className="hint" role="status">{hits.length ? `${hits.length} מקומות בסיכומים` : 'המילים האלה לא מופיעות יחד בסיכומים.'}{!hits.length && !deep && !closed && ' אפשר לסמן חיפוש גם בתמלולים.'}</p>
          <Results key={query} hits={hits} data={data} query={query} />
          {deep && (
            <section className="section">
              <h2 className="found-title">בתמלולים</h2>
              <p className="hint" role="status">{waiting.length ? `נטענים התמלולים, נשארו ${waiting.length}.` : spoken.length ? `${spoken.length} מקומות בתמלולים` : 'גם בתמלולים אין מקום שיש בו את כל המילים.'}</p>
              <Results key={query} hits={spoken} data={data} query={query} />
            </section>
          )}
        </>
      )}
      {!typed && <p className="hint">כמה מילים יחד מוצאות רק מקומות שיש בהם את כולן. אין צורך בניקוד או בגרשיים: ״רשי״ מוצא גם רש״י.</p>}
    </>
  )
}
