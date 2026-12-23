// 牌的统一表示：{ id, s: 花色, r: 点数 2–14（14 = A，16 = 小王，17 = 大王）, d: 第几副 }
export const SUITS = ['S', 'H', 'C', 'D']
export const SUIT_CH = { S: '♠', H: '♥', C: '♣', D: '♦', J: '' }
export const SUIT_NAME = { S: '黑桃', H: '红心', C: '梅花', D: '方块' }
export const isRed = (s) => s === 'H' || s === 'D'

export const rankText = (r) =>
  ({ 1: 'A', 11: 'J', 12: 'Q', 13: 'K', 14: 'A', 16: '小王', 17: '大王' })[r] || String(r)
export const cardText = (c) => (c.s === 'J' ? rankText(c.r) : SUIT_CH[c.s] + rankText(c.r))
export const cardsText = (cs) => cs.map(cardText).join(' ')
/** A 记 1 点的点数（接龙、拉米、斯科帕等） */
export const low = (c) => (c.r === 14 ? 1 : c.r)

export function makeDeck({ decks = 1, jokers = false, keep = null } = {}) {
  const out = []
  for (let d = 0; d < decks; d++) {
    for (const s of SUITS) for (let r = 2; r <= 14; r++) out.push({ id: `${s}${r}.${d}`, s, r, d })
    if (jokers) out.push({ id: `J16.${d}`, s: 'J', r: 16, d }, { id: `J17.${d}`, s: 'J', r: 17, d })
  }
  return keep ? out.filter(keep) : out
}

/** 用 "S14 H13 J17" 这样的文本构造牌，供测试与封面使用 */
export const parseCards = (txt) =>
  txt.trim().split(/\s+/).filter(Boolean).map((t, i) => ({ id: `${t}.p${i}`, s: t[0], r: +t.slice(1), d: 0 }))

const SO = { S: 3, H: 2, C: 1, D: 0, J: 4 }
export const bySuit = (a, b) => SO[b.s] - SO[a.s] || b.r - a.r || a.d - b.d
export const without = (hand, cards) => {
  const ids = new Set(cards.map((c) => c.id))
  return hand.filter((c) => !ids.has(c.id))
}
export function* combinations(arr, k, from = 0) {
  if (k === 0) { yield []; return }
  for (let i = from; i <= arr.length - k; i++)
    for (const rest of combinations(arr, k - 1, i + 1)) yield [arr[i], ...rest]
}
