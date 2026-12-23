import { reactive, watch } from 'vue'
const KEY = 'yezixi.v1'
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {} } catch { return {} } }
const d = load()
export const set = reactive({ cloth: 'teal', four: false, sound: true, speed: 1, ...d.set })
export const stats = reactive(d.stats || {}) // { 玩法id: [[局数, 胜], ×3 难度] }
export const last = reactive(d.last || {}) // { id, level, opts:{玩法id:{…}} }
let t
watch([set, stats, last], () => { clearTimeout(t); t = setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify({ set, stats, last })) } catch { /* 隐私模式下不保存 */ } }, 200) }, { deep: true })
export function record(id, level, tone) {
  const s = (stats[id] ||= [[0, 0], [0, 0], [0, 0]])
  s[level][0]++
  if (tone === 'win') s[level][1]++
}
export const played = (id) => (stats[id] || []).reduce((a, x) => [a[0] + x[0], a[1] + x[1]], [0, 0])
export const CLOTH = { teal: ['松石', '#13695d', '#0a3d36'], indigo: ['靛蓝', '#2c4f83', '#172a4c'], crimson: ['绛红', '#93312f', '#53181b'], ink: ['墨灰', '#46545a', '#232c30'] }
export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches
