// 难度擂台：让不同难度的电脑互相打，确认“越难越强”。用法：node scripts/arena.mjs [玩法id] [局数]
import { GAMES } from '../src/games/index.js'
import { makeRng } from '../src/core/rng.js'

const first = (g, k, r) => (k ? -r.score : r.score)
const FMT = {
  // seats 座位数；team 搭档制；metric 每局得分（默认取累计分的增量）
  doudizhu: { seats: 3 }, paodekuai: { seats: 3 }, zhengshangyou: { seats: 4 }, bigtwo: { seats: 4 }, guandan: { seats: 4, team: true },
  hearts: { seats: 4, unit: '罚分（6.5 为持平，越低越强）', metric: (g, k, r) => +String(r.rows[k][1]) }, spades: { seats: 4, team: true, metric: (g, k, r) => r.rows[k][2] - r.rows[1 - k][2] },
  bridge: { seats: 4, team: true, metric: first }, tractor: { seats: 4, team: true, metric: first },
  holdem: { seats: 6, chips: true }, omaha: { seats: 6, chips: true }, stud: { seats: 5, chips: true }, zhajinhua: { seats: 5, chips: true },
  gin: { seats: 2, metric: first }, rummy: { seats: 3, metric: (g, k, r) => { const e = String(r.rows[k][2]); return e[0] === '+' ? +e : -r.rows[k][1] } },
  scopa: { seats: 2, metric: first }, casino: { seats: 2, metric: first }, cheat: { seats: 4, unit: '胜率（0.25 为持平）', metric: (g, k, r) => +(r.rows[k][3] === 0) },
}
const [, , only, N = 200] = process.argv
const LV = ['简单', '普通', '困难']
for (const g of GAMES.filter((x) => FMT[x.id] && (!only || x.id === only))) {
  const F = FMT[g.id]
  for (const [a, b] of [[1, 0], [2, 1]]) {
    let sum = 0, sq = 0, n = 0
    for (let k = 0; k < (F.team ? 2 : F.seats); k++) {
      const levels = Array.from({ length: F.seats }, (_, i) => ((F.team ? i % 2 === k : i === k) ? a : b))
      const G = new g.cls({ headless: true, levels, rng: makeRng(7 + k * 991), maxRounds: +N })
      let prev = 0
      const fin = G.finish.bind(G)
      G.finish = async (r) => {
        const s = G.seats[k]
        const v = F.metric ? F.metric(G, k, r) : F.chips ? s.chips - s.start : s.score - prev
        prev = s.score
        sum += v; sq += v * v; n++
        await fin(r)
      }
      await G.run()
    }
    const m = sum / n
    console.log(`${g.name}  ${LV[a]} 对 ${LV[b]}：平均 ${m.toFixed(2)} ± ${Math.sqrt((sq / n - m * m) / n).toFixed(2)}，${n} 局  ${F.unit || ''}`)
  }
}
