import type { Metadata, Viewport } from 'next'
import { Assistant, Frank_Ruhl_Libre } from 'next/font/google'
import Link from 'next/link'
import { getIndex, getLibrary, isClosed } from '@/lib/content'
import './globals.css'

const serif = Frank_Ruhl_Libre({ subsets: ['hebrew', 'latin'], variable: '--font-serif' })
const sans = Assistant({ subsets: ['hebrew', 'latin'], variable: '--font-sans' })

export function generateMetadata(): Metadata {
  const { title, about } = getLibrary()
  return { title: { default: title, template: `%s | ${title}` }, description: about || undefined }
}
export const viewport: Viewport = { themeColor: [{ media: '(prefers-color-scheme: light)', color: '#e4ebee' }, { media: '(prefers-color-scheme: dark)', color: '#111b1f' }] }

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const { title, credit, repo } = getLibrary()
  const links = [['/lessons/', 'השיעורים'], ['/key/', 'אינדקס'], ...(getIndex().stories.length ? [['/stories/', 'סיפורים']] : []), ['/search/', 'חיפוש'], ['/about/', 'על הספרייה']]
  return (
    <html lang="he" dir="rtl" className={`${serif.variable} ${sans.variable}`}>
      <body>
        <a className="skip" href="#main">לתוכן</a>
        <header className="bar">
          <div className="wrap">
            <Link className="brand" href="/">{title}</Link>
            <nav aria-label="ראשי">{links.map(([href, name]) => <Link key={href} href={href}>{name}</Link>)}</nav>
          </div>
        </header>
        <main id="main">{children}</main>
        <footer className="foot">
          <div className="wrap">
            <p>הסיכומים נכתבו בבינה מלאכותית, מתוך תמלול אוטומטי של ההקלטות, ויכולות להיות בהם טעויות. {isClosed() ? 'כל זמן שמופיע בטקסט הוא המקום בהקלטה.' : 'כל זמן שמופיע בטקסט מוביל למקום שלו בתמלול.'} הסיכום מביא את מה שנאמר בשיעור, ואינו פסק הלכה.</p>
            <p>
              האתר נבנה בכלי הפתוח <a href="https://github.com/sagi770/shiur-library"><bdi>shiur-library</bdi></a>.
              {repo && <> התוכן והקוד של הספרייה הזאת נמצאים <a href={`https://github.com/${repo}`}>ב־<bdi>GitHub</bdi></a>.</>}
            </p>
            {credit && <p className="credit"><a href={credit.url} target="_blank" rel="noopener">{credit.text}</a></p>}
          </div>
        </footer>
      </body>
    </html>
  )
}
