// 牌面全部用 SVG 现画：数字牌、书生（J）、仕女（Q）、帝王（K）、日月双王、叶纹牌背
const P = {
  S: 'M50 6C62 26 90 42 90 64c0 14-10 23-22 23-6 0-11-2-15-6 1 7 4 12 9 15H38c5-3 8-8 9-15-4 4-9 6-15 6-12 0-22-9-22-23C10 42 38 26 50 6z',
  H: 'M50 92C20 68 8 52 8 34 8 19 19 9 32 9c8 0 14 4 18 11C54 13 60 9 68 9c13 0 24 10 24 25 0 18-12 34-42 58z',
  C: 'M50 7c12 0 21 9 21 20 0 6-2 11-6 15 2-1 5-1 7-1 12 0 21 9 21 21s-9 21-21 21c-8 0-15-4-19-11 1 9 4 16 10 20H37c6-4 9-11 10-20-4 7-11 11-19 11C16 83 7 74 7 62s9-21 21-21c2 0 5 0 7 1-4-4-6-9-6-15C29 16 38 7 50 7z',
  D: 'M50 5C60 24 72 38 87 50 72 62 60 76 50 95 40 76 28 62 13 50 28 38 40 24 50 5z',
}
const INK = { S: '#1b2230', H: '#cf2f24', C: '#1b2230', D: '#cf2f24' }
const INK4 = { S: '#1b2230', H: '#cf2f24', C: '#1d7a4c', D: '#2360b8' }
const T = { 11: 'J', 12: 'Q', 13: 'K', 14: 'A', 1: 'A' }
const suit = (s, x, y, w, c, flip) => `<path d="${P[s]}" fill="${c}" transform="translate(${x - w / 2} ${y - w / 2}) scale(${w / 100})${flip ? ' rotate(180 50 50)' : ''}"/>`

// 传统点阵
const COL = [35.5, 51, 66.5]
const PIPS = {
  2: [[1, 30], [1, 110]], 3: [[1, 30], [1, 70], [1, 110]], 4: [[0, 30], [2, 30], [0, 110], [2, 110]], 5: [[0, 30], [2, 30], [1, 70], [0, 110], [2, 110]],
  6: [[0, 30], [2, 30], [0, 70], [2, 70], [0, 110], [2, 110]], 7: [[0, 30], [2, 30], [1, 50], [0, 70], [2, 70], [0, 110], [2, 110]],
  8: [[0, 30], [2, 30], [1, 50], [0, 70], [2, 70], [1, 90], [0, 110], [2, 110]], 9: [[0, 28], [2, 28], [0, 56], [2, 56], [1, 70], [0, 84], [2, 84], [0, 112], [2, 112]],
  10: [[0, 28], [2, 28], [1, 42], [0, 56], [2, 56], [0, 84], [2, 84], [1, 98], [0, 112], [2, 112]],
}

// 人物：画半身，再旋转 180° 得到另一半
const ROBE = { S: ['#24406e', '#16294a', '#e8b84a'], C: ['#1f6d57', '#124437', '#e8b84a'], H: ['#c8372a', '#8d1f1a', '#f0c65a'], D: ['#d9772b', '#9c4c16', '#fbe3a4'] }
const SKIN = '#f6d9bd', HAIR = '#23202a'
function half(r, s) {
  const [a, b, g] = ROBE[s]
  const body = `<path d="M22 71V60c2-7 9-11 18-12l10 6 10-6c9 1 16 5 18 12v11z" fill="${a}"/><path d="M62 49c8 1 14 5 16 11v11H64z" fill="${b}" opacity=".55"/><path d="M40 47l10 12 10-12 4 2-14 22-14-22z" fill="#fff6e4"/><path d="M41 48l9 11 9-11" fill="none" stroke="${g}" stroke-width="2.2"/><path d="M27 71c0-6 2-10 5-13M73 71c0-6-2-10-5-13" stroke="${b}" stroke-width="1.6" fill="none"/>`
  const face = `<path d="M46 42h8v9l-4 4-4-4z" fill="#e7bd9a"/><ellipse cx="50" cy="35" rx="10" ry="11.5" fill="${SKIN}"/>`
  const eyes = `<path d="M43.5 34.2q2.2-1.6 4.2 0M52.3 34.2q2.2-1.6 4.2 0" stroke="${HAIR}" stroke-width="1.5" fill="none" stroke-linecap="round"/>`
  if (r === 11) return `${body}${face}${eyes}<path d="M43 30.8l4.4-.8M57 30.8l-4.4-.8" stroke="${HAIR}" stroke-width="1.3" stroke-linecap="round"/><path d="M47.6 41q2.4 1.6 4.8 0" stroke="#b4473a" stroke-width="1.4" fill="none" stroke-linecap="round"/>
    <path d="M39 30c-1-12 5-17 11-17s12 5 11 17c-3-4-6-5-11-5s-8 1-11 5z" fill="${HAIR}"/><path d="M39 27.5h22v3.2H39z" fill="${g}"/><circle cx="50" cy="29" r="2" fill="#fff"/><path d="M39 26c-7-3-13-3-17 0 5 3 11 4 17 2zM61 26c7-3 13-3 17 0-5 3-11 4-17 2z" fill="${HAIR}"/>
    <path d="M66 71l6-19" stroke="#7a4a24" stroke-width="2"/><path d="M62 50l19 5-3 9-19-6z" fill="#fff6e4" stroke="${b}" stroke-width="1"/><path d="M66 53.5l10 2.8M65 56.6l8 2.4" stroke="${b}" stroke-width=".9"/>`
  if (r === 12) return `<path d="M36 40c-2-14 4-22 14-22s16 8 14 22l-3 8H39z" fill="${HAIR}"/>${body}${face}${eyes}<path d="M47.8 41.2q2.2 2 4.4 0-2.2-1.2-4.4 0z" fill="#c8372a"/><circle cx="43" cy="38" r="2" fill="#ee9a83" opacity=".7"/><circle cx="57" cy="38" r="2" fill="#ee9a83" opacity=".7"/>
    <path d="M39.5 34c0-8 5-10.500 10.500-10.500S60.500 26 60.500 34c-3-4.500-6.500-6.500-10.500-6.500S42.500 29.500 39.500 34z" fill="${HAIR}"/><circle cx="50" cy="30" r="1.300" fill="#c8372a"/>
    <ellipse cx="50" cy="16" rx="8" ry="5.500" fill="${HAIR}"/><circle cx="38" cy="22" r="5.500" fill="${HAIR}"/><circle cx="62" cy="22" r="5.500" fill="${HAIR}"/><path d="M34 14l12 6M66 14l-12 6" stroke="${g}" stroke-width="1.800" stroke-linecap="round"/><circle cx="33.500" cy="13.500" r="2.300" fill="${g}"/><circle cx="66.500" cy="13.500" r="2.300" fill="${g}"/><path d="M66.500 16v7" stroke="${g}" stroke-width="1"/><circle cx="66.500" cy="24" r="1.300" fill="${a}"/>
    <g transform="translate(29 60)">${[0, 72, 144, 216, 288].map((d) => `<ellipse cx="0" cy="-4.600" rx="3" ry="4.300" fill="${s === 'H' || s === 'D' ? '#fff0e4' : '#f3a9a0'}" transform="rotate(${d})"/>`).join('')}<circle r="2.200" fill="${g}"/></g>`
  return `${body}<path d="M39 34c0 14 3 24 11 31 8-7 11-17 11-31z" fill="${HAIR}"/>${face}${eyes}<path d="M42.800 30.500l5-1M57.200 30.500l-5-1" stroke="${HAIR}" stroke-width="1.800" stroke-linecap="round"/><path d="M42 39.500c3-1.500 5-1.500 8 .5 3-2 5-2 8-.5-1 5-3 7-8 7s-7-2-8-7z" fill="${HAIR}"/><path d="M48 42.300h4" stroke="#c8372a" stroke-width="1.300" stroke-linecap="round"/>
    <path d="M40 27c0-6 4-9 10-9s10 3 10 9l-1 2H41z" fill="${b}"/><path d="M40 26h20v3.400H40z" fill="${g}"/><path d="M31 13.500h38l-2 5H33z" fill="${HAIR}"/><path d="M31 13.500h38l-.7 1.700H31.700z" fill="${g}"/>${[34, 38, 62, 66].map((x) => `<path d="M${x} 18v9" stroke="${g}" stroke-width=".9"/><circle cx="${x}" cy="21" r="1.100" fill="#fff6e4"/><circle cx="${x}" cy="24.500" r="1.100" fill="${s === 'H' || s === 'D' ? '#1f6d57' : '#c8372a'}"/><circle cx="${x}" cy="28" r="1.100" fill="#fff6e4"/>`).join('')}
    <circle cx="33" cy="61" r="4.200" fill="${g}"/><circle cx="33" cy="61" r="1.600" fill="${b}"/><circle cx="67" cy="61" r="4.200" fill="${g}"/><circle cx="67" cy="61" r="1.600" fill="${b}"/>`
}
const court = (r, s) => { const h = `<svg x="22" y="8" width="56" height="62" viewBox="22 8 56 62">${half(r, s)}</svg>`; return `<rect x="22" y="15" width="56" height="110" rx="5" fill="${s === 'H' || s === 'D' ? '#fdeedd' : '#e9f0ea'}"/>${h}<g transform="rotate(180 50 70)">${h}</g><path d="M22 70h56" stroke="${ROBE[s][2]}" stroke-width="1.600"/><rect x="22" y="15" width="56" height="110" rx="5" fill="none" stroke="${ROBE[s][1]}" stroke-width="1.200" opacity=".6"/>` }

const RAY = Array.from({ length: 12 }, (_, i) => `<path d="M50 40l3.500-11-3.500-9-3.500 9z" transform="rotate(${i * 30} 50 66)"/>`).join('')
function joker(big) {
  const c = big ? '#cf2f24' : '#38445a'
  const ch = big ? '大' : '小'
  const art = big
    ? `<g fill="#f0a830">${RAY}</g><circle cx="50" cy="66" r="21" fill="#e2432f"/><path d="M50 45a21 21 0 0 1 0 42 26 26 0 0 0 0-42z" fill="#b52a1c"/><path d="M39 62q4-4 8 0M53 62q4-4 8 0" stroke="#fff6e4" stroke-width="2.600" fill="none" stroke-linecap="round"/><path d="M40 71q10 10 20 0" stroke="#fff6e4" stroke-width="2.600" fill="none" stroke-linecap="round"/><circle cx="37" cy="69" r="2.600" fill="#f7a48f"/><circle cx="63" cy="69" r="2.600" fill="#f7a48f"/>`
    : `<circle cx="50" cy="66" r="31" fill="#dfe5ea"/><path d="M58 41a26 26 0 1 0 14 38 21 21 0 0 1-14-38z" fill="#5d6f8c"/><path d="M41 66q3.500 3 7 0" stroke="#fff" stroke-width="2.400" fill="none" stroke-linecap="round"/><path d="M42 76q6 5 11 1" stroke="#fff" stroke-width="2.400" fill="none" stroke-linecap="round"/>${[[69, 52, 3], [77, 62, 2], [70, 66, 1.6]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#e8b84a"/>`).join('')}`
  return `<g transform="translate(13 16) scale(.8)">${art}</g><g fill="${c}" class="jk"><text x="14" y="26">${ch}</text><text x="14" y="47">王</text></g><g fill="${c}" class="jk" transform="rotate(180 50 70)"><text x="14" y="26">${ch}</text><text x="14" y="47">王</text></g>`
}

const cache = new Map()
/** rich：牌够大时画传统点阵；小屏只留大花色，保证一眼看清 */
export function faceSvg(c, rich, four) {
  const k = `${c.s}${c.r}${rich ? 1 : 0}${four ? 1 : 0}`
  if (cache.has(k)) return cache.get(k)
  let g
  if (c.s === 'J') g = joker(c.r === 17)
  else {
    const col = (four ? INK4 : INK)[c.s], t = T[c.r] || c.r
    const idx = rich ? `<text x="12.500" y="26" fill="${col}" stroke="${col}" class="ix${t === 10 ? ' ten' : ''}">${t}</text>${suit(c.s, 12.5, 37, 14, col)}` : `<text x="17" y="34" fill="${col}" stroke="${col}" class="ix big${t === 10 ? ' ten' : ''}">${t}</text>${suit(c.s, 17, 51, 21, col)}`
    let mid
    if (c.r >= 11 && c.r <= 13) mid = rich ? court(c.r, c.s) : `<g transform="translate(20 21) scale(.82)">${court(c.r, c.s)}</g>`
    else if (c.r === 14 || c.r === 1) mid = rich ? suit(c.s, 50, 70, 46, col) : suit(c.s, 60, 94, 58, col)
    else if (rich) mid = PIPS[c.r].map(([x, y]) => suit(c.s, COL[x], y, 17.5, col, y > 70)).join('')
    else mid = suit(c.s, 64, 101, 50, col)
    g = `${mid}${idx}${rich ? `<g transform="rotate(180 50 70)">${idx}</g>` : ''}`
  }
  const out = `<svg viewBox="0 0 100 140" aria-hidden="true">${g}</svg>`
  cache.set(k, out)
  return out
}

const leaf = (x, y, r, k = 1) => `<g transform="translate(${x} ${y}) rotate(${r}) scale(${k})"><path d="M0 0C7-5 8-15 0-24-8-15-7-5 0 0z"/><path d="M0-2V-20" stroke="var(--bk)" stroke-width="1.200"/></g>`
const spray = `${leaf(50, 64, 0, 1.15)}${leaf(50, 68, 58)}${leaf(50, 68, -58)}${leaf(50, 40, 40, 0.7)}${leaf(50, 40, -40, 0.7)}`
export const backSvg = `<svg viewBox="0 0 100 140" aria-hidden="true"><rect width="100" height="140" fill="var(--bk)"/><rect x="7" y="7" width="86" height="126" rx="7" fill="none" stroke="var(--bl)" stroke-width="2"/><rect x="11" y="11" width="78" height="118" rx="5" fill="none" stroke="var(--bl)" stroke-width=".8" opacity=".7"/><g fill="var(--bl)">${spray}<g transform="rotate(180 50 70)">${spray}</g>${[[20, 22, 135], [80, 22, 225], [20, 118, 45], [80, 118, -45]].map(([x, y, r]) => leaf(x, y, r, 0.55)).join('')}</g></svg>`
export const suitPath = P
