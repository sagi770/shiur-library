'use client'

import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { base } from '@/lib/base'
import { clock } from '@/lib/format'
import { speakerName } from '@/lib/search'
import type { Turn } from '@/lib/types'

const onHash = (changed: () => void) => {
  window.addEventListener('hashchange', changed)
  return () => window.removeEventListener('hashchange', changed)
}

/** The transcript loads when it is asked for: with the button, or with a link to a time in it (#t=754) */
export function Transcript({ id, speaker }: { id: string; speaker: string }) {
  const hash = useSyncExternalStore(onHash, () => window.location.hash, () => '')
  const target = /^#t=(\d+)$/.exec(hash) ? Number(hash.slice(3)) : null
  const [asked, setAsked] = useState(false)
  const [turns, setTurns] = useState<Turn[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [mainOnly, setMainOnly] = useState(false)
  const place = useRef<HTMLLIElement>(null)
  const open = asked || target !== null

  useEffect(() => {
    if (!open || turns) return
    let current = true
    fetch(`${base}/data/t/${id}.json`).then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((data: Turn[]) => { if (current) setTurns(data) }, () => { if (current) setFailed(true) })
    return () => { current = false }
  }, [id, open, turns])

  useEffect(() => {
    if (turns && target !== null) place.current?.scrollIntoView({ block: 'center', behavior: 'instant' })
  }, [turns, target])

  if (!open) return <button className="button" onClick={() => setAsked(true)}>להציג את התמלול</button>
  if (failed) return <p>התמלול לא נטען. כדאי לבדוק את החיבור ולרענן את העמוד.</p>
  if (!turns) return <p>התמלול נטען…</p>

  let marked = -1
  if (target !== null) turns.forEach(([t], i) => { if (t <= target) marked = i })
  const several = turns.some(([, who]) => who === 0) && turns.some(([, who]) => who > 0)
  return (
    <div className="transcript">
      {several && <label className="check"><input type="checkbox" checked={mainOnly} onChange={(e) => setMainOnly(e.target.checked)} /> להציג רק את דברי {speaker}</label>}
      <ol>
        {turns.map(([t, who, text], i) => (who === 0 || i === marked || !mainOnly) && (
          <li key={i} ref={i === marked ? place : undefined} id={i === marked ? `t=${target}` : undefined} className={`${who === 0 ? 'says-main' : ''} ${i === marked ? 'says-here' : ''}`}>
            <a href={`#t=${t}`} className="time">{clock(t)}</a>
            {who === -1 ? <p className="says-hidden">קטע אישי שהושמט</p> : <p>{who !== -2 && <b>{speakerName(who, speaker)}: </b>}{text}</p>}
          </li>
        ))}
      </ol>
    </div>
  )
}
