import type { Metadata } from 'next'
import { Suspense } from 'react'
import { KeyIndex } from '@/components/key-index'
import { getHeads, getIndex } from '@/lib/content'
import { when } from '@/lib/format'

export const metadata: Metadata = { title: 'אינדקס' }

export default function Key() {
  const index = getIndex()
  const names = Object.fromEntries(getHeads().map((h) => [h.id, { title: h.title, when: when(h) }]))
  return (
    <>
      <header className="head"><div className="wrap"><h1>אינדקס</h1><p>הנושאים, המקורות והמושגים של כל השיעורים, וכל המקומות שדיברו בהם.</p></div></header>
      <div className="wrap section"><Suspense><KeyIndex index={index} names={names} /></Suspense></div>
    </>
  )
}
