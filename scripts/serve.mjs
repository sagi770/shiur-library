// Serves the built site (out/) on this computer only: npm start, or npm start -- 4000 for another port
import { createReadStream, existsSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join, normalize, resolve, sep } from 'node:path'

const root = resolve(import.meta.dirname, '../out')
const port = Number(process.argv[2] ?? 3418)
const TYPES = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.txt': 'text/plain',
  '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.png': 'image/png',
}

if (!existsSync(join(root, 'index.html'))) {
  console.error('The site is not built yet. Run: npm run build')
  process.exit(1)
}

createServer((request, response) => {
  const url = new URL(request.url, 'http://localhost')
  let path = '/not-found'
  try {
    path = normalize(decodeURIComponent(url.pathname))
  } catch {} // a broken address gets the "not found" page
  let file = join(root, path)
  const isFolder = file.startsWith(root + sep) && existsSync(file) && statSync(file).isDirectory()
  if (isFolder && !url.pathname.endsWith('/')) {
    response.writeHead(308, { location: `${url.pathname}/${url.search}` }).end()
    return
  }
  if (isFolder) file = join(file, 'index.html')
  const found = file.startsWith(root + sep) && existsSync(file) && statSync(file).isFile()
  if (!found) file = join(root, '404.html')
  const type = TYPES[extname(file)] ?? 'application/octet-stream'
  response.writeHead(found ? 200 : 404, { 'content-type': /text|javascript|json|svg/.test(type) ? `${type}; charset=utf-8` : type })
  createReadStream(file).pipe(response)
}).listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}`))
