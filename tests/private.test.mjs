import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { askModel } from '../scripts/lib/private.mjs'

const real = globalThis.fetch
afterEach(() => { globalThis.fetch = real })

/** An Ollama whose model takes `more` bytes for every question that it was asked, until it is let go */
function ollama(model, { more = 0, answer = () => '{"lines":[2]}', ps = true } = {}) {
  const said = { questions: 0, letGo: 0, most: 0 }
  let kept = 0
  globalThis.fetch = async (address, { body } = {}) => {
    const { pathname } = new URL(address), asked = body ? JSON.parse(body) : {}
    if (pathname === '/api/tags') return Response.json({ models: [{ name: model }] })
    if (pathname === '/api/ps') {
      if (!ps) throw new Error('no answer')
      return Response.json({ models: kept ? [{ name: model, size: 8e9 + kept * more, size_vram: 8e9 + kept * more }] : [] })
    }
    if (pathname === '/api/generate') { assert.equal(asked.keep_alive, 0); said.letGo++; kept = 0; return Response.json({ done: true }) }
    said.questions++; kept++; said.most = Math.max(said.most, 8e9 + kept * more)
    return Response.json({ message: { content: answer(said.questions) } })
  }
  return said
}
const lesson = (lines) => Array.from({ length: lines }, (_, i) => [i * 10, 'הרב', `שורה ${i + 1}`])

test('a model on this computer says which lines to look at', async () => {
  const said = ollama('one')
  const found = await askModel(lesson(30), 300, 'one')
  assert.equal(said.questions, 2)
  assert.deepEqual(found.map(({ t, to, why }) => [t, to, why]), [[10, 20, 'one'], [260, 270, 'one']])
})

test('an answer that makes no sense means that somebody looks at all of it', async () => {
  ollama('two', { answer: () => 'שלום' })
  assert.equal((await askModel(lesson(5), 50, 'two')).length, 5)
})

test('a model that keeps every question in memory is let go in time, also from lesson to lesson', async () => {
  const said = ollama('three', { more: 0.7e9 })
  for (let i = 0; i < 10; i++) await askModel(lesson(75), 750, 'three') // 3 questions each
  assert.equal(said.questions, 30)
  assert.ok(said.most < 13e9, `${said.most / 1e9} GB`)
  assert.ok(said.letGo >= 4 && said.letGo <= 8, String(said.letGo)) // loading it again takes 3 seconds
})

test('a model that stays as it is stays loaded, and a missing answer about memory stops nothing', async () => {
  const steady = ollama('four')
  for (let i = 0; i < 10; i++) await askModel(lesson(75), 750, 'four')
  assert.equal(steady.letGo, 0)
  ollama('five', { ps: false })
  assert.equal((await askModel(lesson(5), 50, 'five')).length, 1)
})
