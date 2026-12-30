import type { Metadata } from 'next'
import { getHeads, getLibrary, isClosed } from '@/lib/content'
import { lessonsCount } from '@/lib/format'

export const metadata: Metadata = { title: 'על הספרייה' }

export default function About() {
  const { title, about, speaker, permission, rights, repo } = getLibrary()
  const heads = getHeads()
  const written = heads.filter((h) => h.kind).length
  return (
    <>
      <header className="head"><div className="wrap"><h1>על הספרייה</h1>{about && <p>{about}</p>}</div></header>
      <div className="wrap section prose">
        <h2>איך היא נעשתה</h2>
        <p>ההקלטות תומללו במחשב של בעלי הספרייה, במודלים שרצים עליו, בלי לשלוח את ההקלטה לשום מקום. מודל אחד כותב את המילים, ומודל אחר מבחין בין הקולות. ״{speaker}״ הוא מי שדיבר הכי הרבה בהקלטה, ושאר הקולות מסומנים במספרים.</p>
        <p>{isClosed()
          ? 'התמלולים עצמם לא מתפרסמים, אלא רק הסיכומים. לפני שמישהו מסכם שיעור, יוצאים מהתמלול שלו קטעים אישיים.'
          : 'לפני שתמלול מגיע לכאן, עוברים עליו ומוציאים ממנו קטעים אישיים. במקום של כל קטע כזה כתוב שהוא הושמט.'}</p>
        <p>הסיכומים נכתבו בבינה מלאכותית מתוך התמלול. בדיקה אוטומטית משווה כל ציטוט למה שנאמר סביב הדקה שלו. היא לא יכולה לדעת אם הסיכום הבין נכון, ולכן ליד כל דבר מופיע הזמן בהקלטה, ואפשר לבדוק.</p>
        <p>התמלול טועה בעיקר בארמית, בשמות של מפרשים וכשכמה אנשים מדברים יחד.</p>
        <h2>מה יש כאן</h2>
        <p>{heads.length ? `${lessonsCount(heads.length)}, ו${written === heads.length ? 'כולם מסוכמים' : `${written} מהם מסוכמים`}.` : 'עוד לא פורסמו שיעורים.'}</p>
        {permission && <><h2>רשות לפרסם</h2><p>{permission}</p></>}
        <h2>זכויות</h2>
        <p>{rights || `התוכנה פתוחה ברישיון MIT. הרישיון הזה לא חל על השיעורים עצמם: הם שייכים למי שלימד אותם.`}</p>
        <h2>מצאתם טעות?</h2>
        {repo
          ? <p>בעמוד של כל שיעור יש קישור לתיקון הסיכום. אפשר גם <a href={`https://github.com/${repo}/issues`}>לכתוב לנו</a>, גם כדי לבקש להוריד משהו שנאמר.</p>
          : <p>כדאי לכתוב למי ששלח אליכם את הקישור ל״{title}״.</p>}
      </div>
    </>
  )
}
