// 布局工具：各玩法把“牌在哪里”算成绝对坐标，界面层只负责把差异过渡成动画
const clamp = (a, b, c) => Math.max(a, Math.min(b, c))
export { clamp }

export function baseLayout(W, H) {
  const portrait = W < H * 0.92
  const small = W < 640
  const cw = Math.round(clamp(46, Math.min(W / (portrait ? 6.6 : 8.6), H * (portrait ? 0.125 : 0.175)), 112))
  return { W, H, cw, ch: Math.round(cw * 1.4), portrait, small, pad: small ? 8 : 16 }
}

/** 一排（必要时多排）扇开的牌。o: {cx, y(顶边), maxW, up, z, s(缩放), hot(Set), sel(Set), step} */
export function fan(L, cards, o) {
  const s = o.s ?? 1
  const w = L.cw * s
  const h = L.ch * s
  const n = cards.length
  if (!n) return []
  const maxW = o.maxW ?? L.W - L.pad * 2
  const minStep = o.minStep ?? Math.max(15, w * 0.3)
  let perRow = Math.max(1, Math.floor((maxW - w) / minStep) + 1)
  const rows = o.rows ? Math.min(o.rows, Math.ceil(n / perRow)) : 1
  perRow = Math.ceil(n / rows)
  const out = []
  for (let k = 0; k < rows; k++) {
    const row = cards.slice(k * perRow, (k + 1) * perRow)
    const m = row.length
    const step = m > 1 ? Math.min(w * (o.step ?? 0.62), (maxW - w) / (m - 1)) : 0
    const total = step * (m - 1) + w
    let x0 = (o.cx ?? L.W / 2) - total / 2
    if (o.align === 'left') x0 = o.x
    if (o.align === 'right') x0 = o.x - total
    const y = o.y - (rows - 1 - k) * h * (o.rowGap ?? 0.52)
    row.forEach((c, i) => {
      const sel = o.sel?.has(c.id)
      const t = m > 1 && o.arc ? i / (m - 1) - 0.5 : 0
      out.push({
        c, x: x0 + i * step, y: y - (sel ? h * 0.17 : 0) + (o.arc ? t * t * o.arc * 4 : 0), up: o.up !== false, z: (o.z ?? 10) + k * 40 + i, s,
        rot: o.arc ? t * (o.tilt ?? 0) : 0, sel, hot: o.hot === true || !!o.hot?.has?.(c.id), dim: o.dim?.has?.(c.id) || o.dim === true, hl: !!o.hl?.has?.(c.id),
      })
    })
  }
  return out
}

/** 一叠牌 */
export const stack = (cards, x, y, o = {}) =>
  cards.map((c, i) => ({ c, x: x + Math.min(i, 12) * (o.dx ?? 0.25), y: y - Math.min(i, 12) * (o.dy ?? 0.35), up: !!o.up, z: (o.z ?? 1) + i, s: o.s ?? 1, rot: o.rot || 0, fade: o.fade, dim: o.dim }))

/**
 * n 人座位：返回每个座位的面板中心 (x,y)、出牌区中心 (px,py)、手牌小扇的位置 (hx,hy)
 * dir: bottom / left / right / top
 */
export function seating(n, L, { top = 0, max = 1060 } = {}) {
  const { H, small, portrait } = L
  const full = L.W, W = Math.min(full, max) // 宽屏上不把人摊得太开
  const shift = (full - W) / 2
  const out = place(n, W, H, small, portrait, top, L.ch)
  if (shift) for (const p of out) { p.x += shift; p.px += shift }
  return out
}
function place(n, W, H, small, portrait, top, ch) {
  const pw = small ? 34 : 62
  const y0 = top + (small ? 40 : 46)
  const me = { dir: 'bottom', x: W / 2, y: H, px: W / 2, py: H * (portrait ? 0.56 : 0.53) }
  const T = { dir: 'top', x: W / 2, y: y0, px: W / 2, py: y0 + (small ? 36 : 46) + ch * 0.83 }
  const Lf = { dir: 'left', x: pw + 8, y: H * (portrait ? 0.3 : 0.36), px: W * (portrait ? 0.27 : 0.3), py: portrait ? H * 0.3 + 36 + ch * 0.83 : H * 0.4 }
  const Rt = { dir: 'right', x: W - pw - 8, y: Lf.y, px: W - Lf.px, py: Lf.py }
  if (n === 1) return [me]
  if (n === 2) return [me, T]
  if (n === 3) {
    const y = portrait ? H * 0.16 : H * 0.24
    return [me, { ...Rt, y, py: portrait ? y + 36 + ch * 0.83 : y + H * 0.12 }, { ...Lf, y, py: portrait ? y + 36 + ch * 0.83 : y + H * 0.12 }]
  }
  if (n === 4) return [me, Rt, T, Lf]
  // 5 人以上：沿上半圈排布（逆时针，从右手边开始）
  const out = [me]
  for (let i = 1; i < n; i++) {
    const t = (i - 1) / (n - 2)
    const a = Math.PI * (portrait ? -0.02 + 1.04 * t : 0.02 + 0.96 * t)
    const x = W / 2 + Math.cos(a) * (W / 2 - pw - 10)
    const b = H * (portrait ? 0.42 : H < 460 ? 0.4 : 0.5), y = b - Math.sin(a) * (b - y0)
    out.push({ dir: a < 0.9 ? 'right' : a > 2.24 ? 'left' : 'top', x, y, px: x + (W / 2 - x) * 0.34, py: y + Math.max(small ? 34 : 30, (H * 0.42 - y) * 0.42 + 8) })
  }
  return out
}
