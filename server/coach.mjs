// /api/coach 的处理逻辑，开发服务器和正式服务器共用。密钥只从环境变量读取，不会发给浏览器。
const BASE = process.env.COACH_BASE_URL || 'https://api.deepseek.com'
const MODEL = process.env.COACH_MODEL || 'deepseek-flash'
const KEY = () => process.env.DEEPSEEK_API_KEY || ''
const PER_MIN = +(process.env.COACH_RATE || 12)
const hits = new Map()

const json = (res, code, o) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(o)) }

export async function coach(req, res) {
  if (req.method === 'GET') return json(res, 200, { ready: !!KEY() })
  if (req.method !== 'POST') return json(res, 405, { error: '只支持 POST' })
  if (!KEY()) return json(res, 503, { error: '服务器没有配置 DEEPSEEK_API_KEY' })
  const ip = req.socket.remoteAddress || '', now = Date.now()
  const h = (hits.get(ip) || []).filter((t) => now - t < 60000)
  if (h.length >= PER_MIN) return json(res, 429, { error: '问得太快了，歇一分钟再来' })
  h.push(now)
  hits.set(ip, h)
  if (hits.size > 5000) hits.clear()
  let body = ''
  for await (const c of req) { body += c; if (body.length > 24000) return json(res, 413, { error: '内容太长' }) }
  let prompt
  try { prompt = JSON.parse(body).prompt } catch { /* 下面统一处理 */ }
  if (typeof prompt !== 'string' || !prompt.trim()) return json(res, 400, { error: '缺少 prompt' })
  const stop = new AbortController()
  res.on('close', () => stop.abort())
  try {
    const up = await fetch(`${BASE}/chat/completions`, {
      method: 'POST', signal: AbortSignal.any([stop.signal, AbortSignal.timeout(60000)]),
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${KEY()}` },
      body: JSON.stringify({ model: MODEL, stream: true, max_tokens: 1500, reasoning_effort: 'low', messages: [{ role: 'user', content: prompt }] }),
    })
    if (!up.ok) { console.error('coach upstream', up.status, (await up.text()).slice(0, 300)); return json(res, 502, { error: `模型服务返回 ${up.status}` }) }
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' })
    let buf = ''
    const td = new TextDecoder()
    for await (const chunk of up.body) {
      buf += td.decode(chunk, { stream: true })
      const lines = buf.split('\n')
      buf = lines.pop()
      for (const l of lines) {
        if (!l.startsWith('data:') || l.includes('[DONE]')) continue
        try { const t = JSON.parse(l.slice(5)).choices?.[0]?.delta?.content; if (t) res.write(t) } catch { /* 忽略心跳 */ }
      }
    }
    res.end()
  } catch (e) {
    if (stop.signal.aborted) return
    console.error('coach', e.message)
    if (res.headersSent) res.end()
    else json(res, 502, { error: '连接模型服务失败' })
  }
}
