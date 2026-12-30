import type { Metadata } from 'next'
import { Suspense } from 'react'
import { Search } from '@/components/search'
import { getLibrary, isClosed } from '@/lib/content'

export const metadata: Metadata = { title: 'חיפוש' }

export default function SearchPage() {
  return (
    <>
      <header className="head"><div className="wrap"><h1>חיפוש</h1><p>בסיכומים של כל השיעורים{!isClosed() && ', ואם רוצים גם בתמלולים'}.</p></div></header>
      <div className="wrap section"><Suspense><Search speaker={getLibrary().speaker} closed={isClosed()} /></Suspense></div>
    </>
  )
}
