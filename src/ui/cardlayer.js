// 牌层：直接操作 DOM，不经过 Vue 的虚拟 DOM。
// 玩法给出“每张牌在哪”，这里只比较差异并用 transform 过渡，一百多张牌也保持顺滑。
import { backSvg, faceSvg } from './cardface.js'
import { calm } from './store.js'

const at = (e, cw, ch) => `translate3d(${(e.x + (cw * e.s) / 2).toFixed(1)}px,${(e.y + (ch * e.s) / 2).toFixed(1)}px,0) rotate(${(e.rot || 0).toFixed(1)}deg) scale(${e.s}) translate(-50%,-50%)`

export class CardLayer {
  constructor(root) { this.root = root; this.map = new Map(); this.list = []; this.key = '' }
  paint(n) { n.in.innerHTML = n.want ? faceSvg(n.c, this.rich, this.four) : backSvg }
  render(sc, L, { four, snap } = {}) {
    const cw = sc.cw || L.cw, ch = cw * 1.4
    const rich = cw >= 74
    if (this.rich !== rich || this.four !== four) { this.rich = rich; this.four = four; for (const n of this.map.values()) this.paint(n) }
    if (this.cw !== cw) { this.cw = cw; this.ch = ch; this.root.style.setProperty('--cw', `${cw}px`); snap = true }
    this.root.classList.toggle('snap', !!snap)
    const seen = new Set(), moved = []
    this.list = []
    for (const e of sc.cards) {
      const id = e.c.id
      if (seen.has(id)) continue
      seen.add(id)
      this.list.push(e)
      let n = this.map.get(id)
      if (!n) {
        const el = document.createElement('div'), inn = document.createElement('div')
        el.className = 'card'
        inn.className = 'in'
        el.append(inn)
        n = { el, in: inn, c: e.c, want: e.up, tf: '', cls: '', z: -1 }
        this.paint(n)
        el.style.transform = snap ? at(e, cw, ch) : at({ x: L.W / 2 - cw / 2, y: -ch * 1.3, s: 0.7, rot: 0 }, cw, ch)
        this.root.append(el)
        this.map.set(id, n)
        n.fresh = true
      }
      n.e = e
      if (n.want !== e.up) this.flip(n, e.up)
      if (n.z !== e.z) { n.z = e.z; n.el.style.zIndex = e.z }
      const cls = `card${e.hot ? ' hot' : ''}${e.sel ? ' sel' : ''}${e.dim ? ' dim' : ''}${e.hl ? ' hl' : ''}${e.fade ? ' fade' : ''}`
      if (n.cls !== cls) { n.cls = cls; n.el.className = cls }
      const tf = at(e, cw, ch)
      if (n.tf !== tf && !n.drag) { n.tf = tf; moved.push(n) }
    }
    for (const [id, n] of this.map) if (!seen.has(id)) { n.el.className = 'card fade'; this.map.delete(id); setTimeout(() => n.el.remove(), 300) }
    if (moved.some((n) => n.fresh)) void this.root.offsetWidth // 让新牌从起点开始过渡
    const many = !snap && moved.length > 7 && !calm()
    const gap = many ? Math.min(16, 520 / moved.length) : 0
    moved.forEach((n, i) => { n.fresh = false; n.el.style.transitionDelay = many ? `${(i * gap).toFixed(0)}ms` : '0ms'; n.el.style.transform = n.tf })
  }
  flip(n, up) {
    n.want = up
    if (calm() || !n.in.animate) return this.paint(n)
    if (n.busy) return
    n.busy = true
    n.in.animate([{ transform: 'scaleX(1)' }, { transform: 'scaleX(0)' }], { duration: 110, easing: 'ease-in' }).onfinish = () => { n.busy = false; this.paint(n); n.in.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: 130, easing: 'ease-out' }) }
  }
  /** 最上层被点中的牌 */
  hit(x, y, ok) {
    let best = null
    for (const e of this.list) {
      if (e.fade || (best && e.z < best.z) || (ok && !ok(e))) continue
      const w = this.cw * e.s, h = this.ch * e.s
      const dx = x - e.x - w / 2, dy = y - e.y - h / 2
      const a = (-(e.rot || 0) * Math.PI) / 180, lx = dx * Math.cos(a) - dy * Math.sin(a), ly = dx * Math.sin(a) + dy * Math.cos(a)
      if (Math.abs(lx) <= w / 2 && ly >= -h / 2 && ly <= h / 2 + (e.sel ? h * 0.17 : 0)) best = e
    }
    return best
  }
  drag(ids, dx, dy) {
    ids.forEach((id, i) => {
      const n = this.map.get(id)
      if (!n) return
      n.drag = true
      n.el.classList.add('drag')
      n.el.style.zIndex = 900 + i
      n.el.style.transform = at({ ...n.e, x: n.e.x + dx, y: n.e.y + dy }, this.cw, this.ch)
    })
  }
  release(ids) { for (const id of ids) { const n = this.map.get(id); if (n) { n.drag = false; n.tf = ''; n.z = -1; n.cls = '' } } }
  nudge(id) { const n = this.map.get(id); n?.in.animate?.([{ transform: 'translateX(0)' }, { transform: 'translateX(-5px)' }, { transform: 'translateX(5px)' }, { transform: 'translateX(0)' }], { duration: 180 }) }
}
