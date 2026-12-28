import Link from 'next/link'

export default function NotFound() {
  return (
    <header className="head">
      <div className="wrap">
        <h1>העמוד לא נמצא</h1>
        <p>אפשר לחזור ל<Link href="/">עמוד הראשי</Link>, או לעבור ל<Link href="/lessons/">רשימת השיעורים</Link>.</p>
      </div>
    </header>
  )
}
