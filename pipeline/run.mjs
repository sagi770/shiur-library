// Runs a Python script of the pipeline through uv, which brings Python and the packages by itself: node pipeline/run.mjs bring ...
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

export function uv(script, args = []) {
  const path = fileURLToPath(new URL(`${script}.py`, import.meta.url))
  // bring.py needs only Python itself; transcribe.py says at its top which packages it needs, and transcribe.py.lock which versions
  return script === 'bring' ? ['run', '--no-project', '--python', '3.12', 'python', path, ...args] : ['run', '--script', path, ...args]
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [script, ...args] = process.argv.slice(2)
  const done = spawnSync('uv', uv(script, args), { stdio: 'inherit' })
  if (done.error?.code === 'ENOENT') console.error('uv is missing. It runs the Python part: https://docs.astral.sh/uv/getting-started/installation/')
  process.exit(done.status ?? 1)
}
