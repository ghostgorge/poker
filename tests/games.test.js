// 每种玩法都要过的通用检查：能打完、布局不越界、不丢牌不多牌、筹码守恒、电脑不偷看、教练文字不泄密
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { GAMES, play } from './util.js'
import { FAMILIES, defaults } from '../src/games/index.js'
import { baseLayout } from '../src/core/layout.js'
import { cardText } from '../src/core/cards.js'

const VIEWS = [[1280, 700], [400, 720], [720, 690], [800, 320]].map(([w, h]) => baseLayout(w, h))
const TABLE = GAMES.filter((g) => g.fam !== 'patience')
const NO_CARDS_GONE = ['doudizhu', 'guandan', 'bigtwo', 'paodekuai', 'zhengshangyou']

test('注册表完整', () => {
  assert.equal(new Set(GAMES.map((g) => g.id)).size, GAMES.length)
  for (const g of GAMES) {
    assert.ok(FAMILIES.some((f) => f.id === g.fam), g.id)
    assert.equal(g.levels.length, 3, `${g.id} 要写清三档难度的差别`)
    assert.ok(g.name && g.blurb && g.goal && g.rules.length && g.cover, g.id)
    for (const [k, v] of Object.entries(defaults(g))) assert.notEqual(v, undefined, `${g.id}.${k}`)
  }
})

for (const g of TABLE) {
  test(`${g.name}：三档难度都能打完，布局始终有效`, async () => {
    for (const level of [0, 1, 2]) {
      let n = 0
      const { results } = await play(g.id, {
        level, rounds: 2, seed: 3 + level,
        onTick: (G) => {
          assert.equal(typeof G.describe(), 'string') // 教练面板随时可能打开
          if (n++ % 5) return
          const L = VIEWS[(n / 5 | 0) % VIEWS.length]
          const sc = G.scene(L)
          const ids = new Set()
          for (const e of sc.cards) {
            assert.ok(!ids.has(e.c.id), `${e.c.id} 在画面里出现了两次`)
            ids.add(e.c.id)
            assert.ok(Number.isFinite(e.x) && Number.isFinite(e.y), `${e.c.id} 坐标无效`)
          }
          const mine = new Set((G.seats[0]?.hand || []).map((c) => c.id))
          for (const e of sc.cards) if (mine.has(e.c.id) && !e.fade) {
            assert.ok(e.x >= -2 && e.x + L.cw * (e.s ?? 1) <= L.W + 2, `我的手牌超出左右边界：${L.W}×${L.H} x=${e.x}`)
            assert.ok(e.y >= -2 && e.y + L.ch * (e.s ?? 1) <= L.H + 14, `我的手牌超出上下边界：${L.W}×${L.H} y=${e.y}`)
          }
        },
      })
      assert.equal(results.length, 2, `难度 ${level} 没有打完两局`)
      for (const r of results) assert.ok(r.title && ['win', 'lose', 'draw'].includes(r.tone), JSON.stringify(r).slice(0, 200))
    }
  })
  for (const o of g.opts || []) for (const [v, label] of o.vals) {
    if (v === o.def) continue
    test(`${g.name}：选项 ${o.name} = ${label}`, async () => {
      const { results } = await play(g.id, { level: 1, rounds: 1, seed: 9, options: { ...defaults(g), [o.id]: v } })
      assert.equal(results.length, 1)
    })
  }
}

for (const id of NO_CARDS_GONE) {
  test(`${id}：打出的牌全部进弃牌堆，不会凭空消失`, async () => {
    let checked = 0
    await play(id, {
      level: 0, rounds: 3, seed: 21,
      onTick: (G) => {
        if (!G.all || !G.seats.some((s) => s.played)) return
        const out = [...G.pile, ...G.shown.flatMap((s) => s?.cards || []), ...G.seats.flatMap((s) => s.hand)]
        if (new Set(out).size !== out.length) return // 出牌动作的中间态
        checked++
        assert.equal(out.length, G.all.length)
      },
    })
    assert.ok(checked > 20, `只检查到 ${checked} 次`)
  })
}

for (const id of ['holdem', 'omaha', 'stud', 'zhajinhua']) {
  test(`${id}：筹码守恒`, async () => {
    for (const level of [0, 2]) await play(id, {
      level, rounds: 40, seed: 5,
      before: (G) => {
        const f = G.finish
        G.finish = async (r) => {
          const now = G.seats.reduce((a, s) => a + s.chips, 0), start = G.seats.reduce((a, s) => a + s.start, 0)
          assert.equal(now, start, '一手牌前后总筹码应相等')
          assert.ok(G.seats.every((s) => s.chips >= 0))
          await f(r)
        }
      },
    })
  })
}

// 决策时把别人的暗牌、牌库、庄家暗牌换成一碰就报错的代理。抽王八除外：动作本身就是盲抽别人的一张
for (const g of TABLE.filter((x) => x.id !== 'oldmaid')) {
  test(`${g.name}：电脑决策时不碰看不见的牌`, async () => {
    const trap = (arr, what, okIndex) => new Proxy(arr, {
      get(t, k) {
        const safe = k === 'length' || (typeof k === 'symbol' && k !== Symbol.iterator)
        if (!safe && !(okIndex && (typeof k === 'string' && !/^0$/.test(k)))) throw new Error(`偷看了${what}`)
        return Reflect.get(t, k)
      },
    })
    for (const level of [0, 1, 2]) {
      let asked = 0
      const { results } = await play(g.id, {
        level, rounds: 2, seed: 13,
        before: (G) => {
          G.choose = async (i, spec, ai) => {
            asked++
            const undo = []
            const swap = (o, k, p) => { const v = o[k]; o[k] = p; undo.push(() => { if (o[k] === p) o[k] = v }) }
            // 桥牌庄家同时打自己和明手的两手牌
            const both = g.id === 'bridge' && G.dummy >= 0 && i % 2 === G.declarer % 2
            for (const s of G.seats) if (s.i !== i && !(both && s.i % 2 === i % 2) && s.hand?.length && !s.up && !G.open?.has(s.i)) swap(s, 'hand', trap(s.hand, `${s.name}的手牌`, g.id === 'stud'))
            for (const f of ['deck', 'shoe', ...(g.id === 'cheat' ? ['pile'] : []), ...(G.kittyUp || i === G.dealer ? [] : ['kitty'])]) if (Array.isArray(G[f]) && G[f].length) swap(G, f, trap(G[f], f))
            try { return await ai(level) } finally { undo.forEach((u) => u()) }
          }
        },
      })
      assert.equal(results.length, 2)
      if (g.id !== 'twentyfour') assert.ok(asked > 0)
    }
  })
}

// 单副牌的玩法：发给教练的局面里不能出现玩家还没见过的牌
for (const id of ['doudizhu', 'bigtwo', 'paodekuai', 'zhengshangyou', 'bridge', 'hearts', 'spades', 'holdem', 'omaha', 'stud', 'zhajinhua', 'gin', 'rummy', 'scopa', 'casino', 'blackjack']) {
  test(`${id}：给教练的文字不泄露暗牌`, async () => {
    let n = 0
    await play(id, {
      level: 1, rounds: 3, seed: 31,
      before: (G) => {
        const real = G.choose.bind(G)
        G.choose = async (i, spec, ai) => {
          if (i === 0) {
            n++
            const text = G.describe()
            const seen = new Set([...(G.kittyUp ? G.kitty : []), ...(G.passed?.[0]?.cs || []), ...G.seats.flatMap((s) => s.took || [])])
            const hidden = [...G.seats.slice(1).filter((s) => !s.up && !G.open?.has(s.i)).flatMap((s) => (id === 'stud' ? s.hand.slice(0, 1) : s.hand)), ...(id === 'blackjack' ? G.dealer.slice(1) : [...(G.deck || [])])]
            const words = new Set(text.split(/[\s，。：；|（）、=]+/))
            for (const c of hidden) if (!seen.has(c)) assert.ok(id === 'blackjack' || !words.has(cardText(c)), `泄露了 ${cardText(c)}：\n${text}`)
          }
          return real(i, spec, ai)
        }
      },
    })
    assert.ok(n > 0)
  })
}
