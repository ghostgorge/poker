// AI 教练：在 Claude 里用 sample 能力，自己部署时走 /api/coach，两者都没有就不显示
let kind = '' // 'claude' | 'api' | ''（没有可用的大模型）
let sample, probing
export const ready = () => (probing ||= probe())
async function probe() {
  try {
    if (window.claude?.use) { sample = await window.claude.use('sample'); if (sample) return (kind = 'claude') }
  } catch { /* 继续试接口 */ }
  if (location.protocol.startsWith('http')) {
    try { const r = await fetch('api/coach', { signal: AbortSignal.timeout(4000) }); if (r.ok && (await r.json()).ready) kind = 'api' } catch { /* 静态托管时没有接口 */ }
  }
  return kind
}

export function promptFor(meta, game, level, ask, history = []) {
  return `你是扑克牌桌边的教练，正在陪一位玩家玩“${meta.name}”（难度：${level}）。用简体中文口语回答，先给结论再说理由，不超过 160 字，不用标题、表格和 Markdown 符号。
只依据下面给出的规则和局面，不要编造没列出的牌；不确定就直说。对手的暗牌你也看不到。

规则：
${meta.goal}
${meta.rules.join('\n')}

当前局面（玩家看得到的全部信息）：
${game.text}
${game.engine ? `\n本地 AI 引擎（搜索和模拟算出来的，牌理上通常可靠）建议：${game.engine}\n请解释这步为什么好；如果你不同意，要说清理由。` : ''}
${history.length ? `\n之前的对话：\n${history.slice(-6).map((m) => `${m.me ? '玩家' : '教练'}：${m.text}`).join('\n')}\n` : ''}
玩家问：${ask}`
}

/** onText(到目前为止的全文)；返回最终文本 */
export async function askCoach(input, { onText, signal }) {
  if (kind === 'claude') {
    try {
      const r = await sample(input, { onText: ({ text }) => onText(text === 'Thinking...' ? '' : text), signal, cache: false })
      return r.text
    } catch (e) {
      if (signal?.aborted) throw e
      throw new Error({ not_granted: '没有得到使用 Claude 的许可，教练暂时不能回答', rate_limited: '问得太快了，歇一会儿再来' }[e?.code] || '教练暂时联系不上，稍后再试')
    }
  }
  const r = await fetch('api/coach', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prompt: input }), signal })
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || `教练暂时联系不上（${r.status}）`)
  const rd = r.body.getReader(), td = new TextDecoder()
  let all = ''
  for (;;) { const { done, value } = await rd.read(); if (done) break; all += td.decode(value, { stream: true }); onText(all) }
  if (!all.trim()) throw new Error('教练没有给出回答，请再问一次')
  return all
}
