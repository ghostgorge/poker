// 零依赖的正式服务器：发 dist 里的静态文件，并代理 /api/coach
import { createServer } from 'node:http'
import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { extname, join, normalize, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { coach } from './coach.mjs'

const root = fileURLToPath(new URL('../dist', import.meta.url))
const TYPE = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png' }
const server = createServer(async (req, res) => {
  let path
  try { path = decodeURIComponent(new URL(req.url, 'http://x').pathname) } catch { res.writeHead(400); return res.end() }
  if (path === '/api/coach') return coach(req, res)
  let file = normalize(join(root, path))
  if (file !== root && !file.startsWith(root + sep)) { res.writeHead(403); return res.end() }
  try { if ((await stat(file)).isDirectory()) file = join(file, 'index.html'); await stat(file) } catch { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('没有这个页面') }
  res.writeHead(200, { 'Content-Type': TYPE[extname(file)] || 'application/octet-stream', 'Cache-Control': path.includes('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache' })
  createReadStream(file).pipe(res)
})
const port = +(process.env.PORT || 4173)
server.listen(port, () => console.log(`叶子戏已启动：http://localhost:${port}　AI 教练：${process.env.DEEPSEEK_API_KEY ? '开' : '关（未设置 DEEPSEEK_API_KEY）'}`))
