// Prints a source from Sefaria, to quote it as it is written and not as the transcript heard it. Nothing is saved.
//   npm run source -- "Yoma 4b"
//   npm run source -- "Rashi on Yoma 4b" "Pirkei Avot 6:6"
const refs = process.argv.slice(2)
if (!refs.length) {
  console.error('Which source? npm run source -- "Yoma 4b"')
  process.exit(1)
}
const lines = (text) => (Array.isArray(text) ? text.flatMap(lines) : [String(text)])
const plain = (html) => html.replace(/<i class="footnote">[\s\S]*?<\/i>|<sup[\s\S]*?<\/sup>|<[^>]+>/g, '').replace(/&[a-z]+;/g, ' ').replace(/[\u0591-\u05c7]/g, '').replace(/\s+/g, ' ').trim()

for (const ref of refs) {
  try {
    const answer = await fetch(`https://www.sefaria.org/api/v3/texts/${encodeURIComponent(ref.trim().replaceAll(' ', '_'))}?version=hebrew`, { signal: AbortSignal.timeout(20000) })
    const data = await answer.json()
    const found = data.versions?.[0]
    if (!answer.ok || !found) throw new Error(data.error ?? `Sefaria has no Hebrew text of ${ref}`)
    console.log(`\n${data.ref} (${data.heRef}), ${found.versionTitle}, licence: ${found.license || 'unknown'}`)
    lines(found.text).map(plain).filter(Boolean).forEach((text, i) => console.log(`${i + 1}. ${text}`))
  } catch (error) {
    console.error(`${ref}: ${error.name === 'TimeoutError' || error.cause ? "Sefaria can't be reached from here" : error.message}`)
    process.exitCode = 1
  }
}
