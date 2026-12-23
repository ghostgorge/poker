// 各玩法的规则细节
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { makeDeck, parseCards as P } from '../src/core/cards.js'
import { makeRng } from '../src/core/rng.js'
import * as ddz from '../src/ai/ddz-rules.js'
import * as big2 from '../src/ai/big2-rules.js'
import { makeRules as guandan } from '../src/ai/guandan-rules.js'
import { makeRules as tractor } from '../src/ai/tractor-rules.js'
import { bridgeScore, mk } from '../src/ai/bridge-bid.js'
import { best, isMeld } from '../src/ai/meld.js'
import { bestFive, jhBeats, jhName, jhScore, nameOf, omahaScore, score } from '../src/ai/poker-eval.js'
import { legalOf, winnerOf, enc } from '../src/ai/trick-ai.js'
import { captures } from '../src/games/scopa.js'
import { canCapture } from '../src/games/casino.js'
import { basic, total } from '../src/games/blackjack.js'
import { bankerDraws, points } from '../src/games/baccarat.js'
import { solve24 } from '../src/games/twentyfour.js'

test('斗地主牌型', () => {
  const t = (s, last) => ddz.classify(P(s), ddz.DDZ, last)?.type
  assert.equal(t('S3'), 'single')
  assert.equal(t('S3 H3'), 'pair')
  assert.equal(t('S3 H4'), undefined)
  assert.equal(t('S3 H4 C5 D6 S7'), 'straight')
  assert.equal(t('S10 H11 C12 D13 S14'), 'straight')
  assert.equal(t('S11 H12 C13 D14 S2'), undefined, '2 不能进顺子')
  assert.equal(t('S3 H3 C3 D3'), 'bomb')
  assert.equal(t('J16 J17'), 'rocket')
  assert.ok(t('S3 H3 C3 S4 H4 C4 S9 D11'), '飞机带单')
  assert.ok(t('S3 H3 S4 H4 S5 H5'), '三连对')
  assert.equal(t('S3 H3 S4 H4'), undefined, '两连对不成牌')
  const c = (s) => ddz.classify(P(s), ddz.DDZ)
  assert.ok(ddz.beats(c('S3 H3 C3 D3'), c('S2')))
  assert.ok(ddz.beats(c('J16 J17'), c('S14 H14 C14 D14')))
  assert.ok(!ddz.beats(c('S14 H14 C14 D14'), c('J16 J17')))
  assert.ok(ddz.beats(c('S2'), c('S14')))
  assert.ok(!ddz.beats(c('S4 H4'), c('S3')))
})

test('掼蛋：逢人配与炸弹大小', () => {
  const R = guandan(2), c = (s, prev) => R.classify(P(s), false, prev)
  assert.equal(c('S9 H2').type, 'pair', '红心 2 当 9 用')
  assert.equal(c('S9 H9 C9 H2').type, 'bomb')
  assert.equal(c('J16 H2')?.type, undefined, '逢人配不能当王')
  const b4 = c('S3 H3 C3 D3'), b5 = c('S3 H3 C3 D3 S3'), b6 = c('S3 H3 C3 D3 S3 H3'), sf = c('S5 S6 S7 S8 S9'), k = c('J16 J16 J17 J17')
  assert.equal(sf.type, 'sflush')
  assert.ok(R.beats(b5, b4) && R.beats(sf, b5) && R.beats(b6, sf) && R.beats(k, b6))
  assert.ok(R.beats(c('S2'), c('S14')) && R.beats(c('J16'), c('S2')), '级牌大过 A，小于王')
  assert.equal(c('S14 H14 S3 D3 S4 D4')?.type, undefined)
  assert.equal(guandan(5).classify(P('S14 H14 S2 D2 S3 D3')).type, 'tube')
})

test('锄大地比较', () => {
  const c = (s) => big2.classify(P(s))
  assert.ok(big2.beats(c('S3'), c('H3')), '同点比花色，黑桃最大')
  assert.ok(big2.beats(c('D2'), c('S14')))
  assert.ok(big2.beats(c('S3 S5 S7 S9 S11'), c('S9 H10 C11 D12 S13')), '同花大过顺子')
  assert.ok(big2.beats(c('S3 H3 C3 S4 H4'), c('S3 S5 S7 S9 S11')), '葫芦大过同花')
  assert.ok(!big2.beats(c('S3 H3'), c('S4')), '张数必须相同')
})

test('出牌生成器给出的每一手都合法且压得过', () => {
  const rng = makeRng(4)
  for (const [name, R, deck, n] of [['斗地主', ddz.makeRules(ddz.DDZ), makeDeck({ jokers: true }), 17], ['掼蛋', guandan(7), makeDeck({ decks: 2, jokers: true }), 27], ['锄大地', big2.RULES, makeDeck(), 13]]) {
    for (let k = 0; k < 12; k++) {
      const d = rng.shuffle(deck.slice()), a = d.slice(0, n), b = d.slice(n, 2 * n)
      const leads = R.gen(a, null)
      assert.ok(leads.length)
      for (const p of leads) assert.ok(R.classify(p, false, null), `${name} 领出不合法`)
      const prev = R.classify(rng.pick(leads), false, null)
      for (const p of R.gen(b, prev)) assert.ok(R.beats(R.classify(p, false, prev), prev), `${name} 压不过`)
    }
  }
})

test('升级：主牌分组、拖拉机与跟牌', () => {
  const R = tractor(5, 'H')
  const two = (s) => { const [a, b] = [P(s), P(s)]; b.forEach((c) => (c.id += 'b')); return [...a, ...b] }
  assert.ok(R.readLead(two('S4 S6')).tract === 2, '打 5 时 4、6 相邻')
  assert.equal(R.readLead(P('S9 D9')), null, '不同花色不能一起领出')
  assert.equal(R.readLead(P('S5 J16 H3')).g, 'T', '级牌和王都算主')
  const lead = R.readLead(two('S9'))
  assert.ok(R.canFollow(P('S3 S7'), [...two('S6'), ...P('S3 S7')], lead), '有对子必须跟对子')
  assert.equal(R.canFollow(P('D3 D7'), P('D3 D7 C8'), lead), '')
  assert.ok(R.strength(two('H3'), lead) > R.strength(two('S14'), lead), '主牌对子毙副牌对子')
  assert.equal(R.strength(P('H3 H4'), lead), -1, '两张单主毙不了对子')
})

test('桥牌计分', () => {
  const s = (o) => bridgeScore({ dbl: 0, vul: false, ...o })
  assert.equal(s({ level: 3, strain: 4, tricks: 9 }), 400)
  assert.equal(s({ level: 4, strain: 3, tricks: 10 }), 420)
  assert.equal(s({ level: 4, strain: 2, tricks: 11, vul: true }), 650)
  assert.equal(s({ level: 6, strain: 4, tricks: 12, vul: true }), 1440)
  assert.equal(s({ level: 7, strain: 4, tricks: 13 }), 1520)
  assert.equal(s({ level: 2, strain: 3, tricks: 8, dbl: 1 }), 470)
  assert.equal(s({ level: 3, strain: 4, tricks: 7 }), -100)
  assert.equal(s({ level: 4, strain: 3, tricks: 7, dbl: 1, vul: true }), -800)
  assert.equal(s({ level: 1, strain: 0, tricks: 7 }), 70)
  assert.equal(mk(7, 4), 35)
})

test('吃墩：必须跟花色，将牌毙副牌', () => {
  const st = { kind: 'spades', H: { 0: P('H3 H9 S2').map(enc) }, trick: [{ p: 3, x: enc(P('H13')[0]) }], trump: 3, gone: [] }
  assert.deepEqual([...legalOf(st, 0)].sort((a, b) => a - b), P('H3 H9').map(enc).sort((a, b) => a - b))
  const w = winnerOf([{ p: 0, x: enc(P('H14')[0]) }, { p: 1, x: enc(P('S2')[0]) }, { p: 2, x: enc(P('D14')[0]) }], 3)
  assert.equal(w.p, 1)
})

test('德州与奥马哈牌力', () => {
  const n = (s) => nameOf(score(P(s)))
  assert.equal(n('S14 S13 S12 S11 S10'), '皇家同花顺')
  assert.equal(n('S14 S2 S3 S4 S5'), '同花顺')
  assert.equal(n('S9 H9 C9 D9 S3 S4 S5'), '四条')
  assert.equal(n('S9 H9 C9 D4 S4 H4 S2'), '葫芦')
  assert.equal(n('S14 H2 C3 D4 S5 H13 D13'), '顺子')
  assert.ok(score(P('S2 H3 C4 D5 S6')) > score(P('S14 H2 C3 D4 S5')), 'A2345 是最小的顺子')
  assert.ok(score(P('S14 H14 C13 D13 S3')) > score(P('S14 H14 C12 D12 S13')))
  // 奥马哈必须正好用两张底牌：手里只有一张黑桃，公共牌四张黑桃也不成同花
  assert.ok(!/同花/.test(nameOf(omahaScore(P('S14 H2 C7 D9'), P('S3 S5 S8 S13 D4')))))
  assert.equal(nameOf(omahaScore(P('S14 S2 C7 D9'), P('S3 H5 S8 S13 D13'))), '同花')
  assert.equal(bestFive(P('S14 H14'), P('C14 D9 S9 H3 C2')).length, 5)
})

test('炸金花', () => {
  assert.equal(jhName(jhScore(P('S14 H2 C3'))), '顺子')
  assert.ok(jhBeats(P('S8 H8 C8'), P('S14 S13 S12')))
  assert.ok(jhBeats(P('S14 S13 S12'), P('H2 H9 H11')))
  assert.ok(jhBeats(P('S2 H3 C5'), P('S14 H14 C14')), '杂色 235 吃豹子')
  assert.ok(!jhBeats(P('S2 H3 C5'), P('S3 H3 C8')))
  assert.ok(!jhBeats(P('S2 S3 S5'), P('S14 H14 C14')), '同花 235 不算')
})

test('拉米组合与最优拆分', () => {
  assert.equal(isMeld(P('S14 S2 S3')), 'run')
  assert.equal(isMeld(P('S12 S13 S14')), null, 'A 只作 1')
  assert.equal(isMeld(P('S9 H9 C9')), 'set')
  assert.equal(best(P('S3 S4 S5 S6 H6 C6 D13 H13 C13 S14')).sum, 4 - 3, '6 应并入三条或顺子，只剩 A')
})

test('斯科帕：有同点单张时只能吃单张', () => {
  const o = captures(P('S7')[0], P('H7 C3 D4'))
  assert.deepEqual(o.map((x) => x.map((c) => c.r)), [[7]])
  assert.equal(captures(P('S13')[0], P('H7 C3 D4 S6')).length, 2, 'K=10：7+3、6+4')
})

test('卡西诺吃牌', () => {
  const it = (s) => P(s).map((c) => ({ id: c.id, cards: [c] }))
  assert.ok(canCapture(P('S9')[0], it('H9 C4 D5')), '同时吃 9 和 4+5')
  assert.ok(!canCapture(P('S9')[0], it('H9 C4')))
  assert.ok(canCapture(P('S12')[0], it('H12 C12')))
  assert.ok(!canCapture(P('S12')[0], it('H5 C7')), '人头牌只能同名吃')
})

test('二十一点', () => {
  assert.deepEqual(total(P('S14 H6')), { t: 17, soft: true })
  assert.deepEqual(total(P('S14 H6 C9')), { t: 16, soft: false })
  const all = { canDouble: true, canSplit: false, canSurrender: true }
  assert.equal(basic(P('S10 H6'), P('S10')[0], all), 'R')
  assert.equal(basic(P('S6 H5'), P('S6')[0], all), 'D')
  assert.equal(basic(P('S8 H8'), P('S10')[0], { ...all, canSplit: true }), 'P')
  assert.equal(basic(P('S10 H2'), P('S4')[0], all), 'S')
})

test('百家乐补牌', () => {
  assert.equal(points(P('S13 H7 C5')), 2)
  assert.ok(bankerDraws(5, null) && !bankerDraws(6, null))
  assert.ok(bankerDraws(3, 7) && !bankerDraws(3, 8))
  assert.ok(bankerDraws(6, 6) && !bankerDraws(6, 5))
})

test('24 点求解器', () => {
  for (const n of [[3, 3, 8, 8], [1, 5, 5, 5], [4, 4, 10, 10], [3, 3, 7, 7]]) assert.ok(solve24(n).length, `${n} 应有解`)
  for (const n of [[1, 1, 1, 1], [13, 13, 13, 13]]) assert.equal(solve24(n).length, 0)
})
