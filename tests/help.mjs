// A small library in a folder of its own, for one test file
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { after } from 'node:test'

export const project = join(import.meta.dirname, '..')

export const CONFIG = {
  title: 'ספרייה לבדיקה', about: '', speaker: 'הרב', kinds: { gemara: { name: 'שיעור גמרא', question: true }, shiur: { name: 'שיעור' } },
  permission: 'הרב הסכים, 1.1.2026', approver: 'הרב', repo: 'someone/lessons', rights: '',
}
export const ENTRY = { id: '2026-01-04', date: '2026-01-04', key: 'aaaaaaaaaaaa', seconds: 600, name: 'שיעור ראשון' }
export const FULL = `[0:00] הרב: היום לומדים ממתי קוראים קריאת שמע בערב.
[0:40] 2: אתמול הייתי אצל הרופא עם אבא שלי.
[0:50] הרב: רפואה שלמה.
[1:00] הרב: חוזרים לעניין, קוראים משעה שהכהנים נכנסים לאכול בתרומתם, ולא לפני כן.
[4:00] 3: ועד מתי אפשר לקרוא?
[4:10] הרב: חייבים לקרוא עד סוף האשמורה הראשונה, ככה אומר רבי אליעזר.
`
export const SUMMARY = `---
id: 2026-01-04
kind: gemara
title: עד מתי קוראים קריאת שמע בערב
place: ברכות ב ע״א
topics: קריאת שמע; זמנים
---

## שאלה
עד מתי קוראים?

## עיקרון
עד סוף האשמורה הראשונה.

## בקצרה
בערב קוראים משעה שהכהנים נכנסים לאכול בתרומתם.

## מהלך

### 0:00 | הפתיחה
ממתי קוראים קריאת שמע בערב. ${'והרב חזר על הדברים שוב. '.repeat(24)}

> חייבים לקרוא עד סוף האשמורה | הרב | 4:10

## קושיות

### 4:00 | עד מתי
שואל: אחד הלומדים
קושיה: עד מתי אפשר לקרוא?
תירוץ: רבי אליעזר: עד סוף האשמורה הראשונה.

## מקורות
- 4:10 | משנה | ברכות ב ע״א | עד מתי קוראים בערב

## מסקנות
- 4:10 | לפי רבי אליעזר קוראים עד סוף האשמורה הראשונה.
`

/** @param {Record<string, string | object>} files */
export function library(files = {}) {
  const root = mkdtempSync(join(tmpdir(), 'shiur-'))
  after(() => rmSync(root, { recursive: true, force: true }))
  const put = (path, content) => {
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), typeof content === 'string' ? content : JSON.stringify(content))
  }
  for (const [path, content] of Object.entries({ 'library.json': CONFIG, 'content/catalog.json': [ENTRY], ...files })) put(path, content)
  return {
    root, put,
    get: (path) => readFileSync(join(root, path), 'utf8'),
    /** Runs a command of the project on this library */
    run: (script, ...words) => {
      const { status, stdout, stderr } = spawnSync(process.execPath, [join(project, script), ...words], { encoding: 'utf8', env: { ...process.env, SHIUR_LIBRARY: root } })
      return { code: status, text: stdout + stderr }
    },
  }
}

/** The texts of a YAML file that this project writes: "key: value", ">-" and one level of groups */
export function yaml(text) {
  const out = {}
  let group = null, open = null
  for (const line of text.split('\n')) {
    const [, indent, key, value] = /^( *)([\w]+):(?: (.*))?$/.exec(line) ?? []
    if (key && !(open && indent.length > open.indent)) {
      const into = indent ? out[group] : out
      if (value === undefined) { group = key; out[key] = {}; open = null } else if (value === '>-') { into[key] = ''; open = { into, key, indent: indent.length } } else { into[key] = value; open = null }
    } else if (open && line.trim()) open.into[open.key] += (open.into[open.key] ? ' ' : '') + line.trim()
  }
  return out
}
