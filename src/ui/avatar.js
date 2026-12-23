// 八位电脑对手的头像，表情随局势变化
const H = '#2a2530'
const B = [
  // 阿梅 老周 小满 石头 秋棠 大鹏 书珩 九叔
  { bg: '#f3b9a6', skin: '#f8dcc2', robe: '#c8372a', back: `<path d="M20 52c-3-24 6-36 30-36s33 12 30 36c-2 12-6 18-10 22H30c-4-4-8-10-10-22z" fill="${H}"/>`, hair: `<path d="M27 46c0-16 9-24 23-24s23 8 23 24c-6-9-12-13-23-13s-17 4-23 13z" fill="${H}"/><g transform="translate(73 30)">${[0, 72, 144, 216, 288].map((d) => `<circle cy="-5" r="4" fill="#e2432f" transform="rotate(${d})"/>`).join('')}<circle r="3" fill="#f2c14e"/></g>` },
  { bg: '#b9cdb8', skin: '#efcfae', robe: '#46604e', back: '', hair: '<path d="M27 40c1-13 10-19 23-19s22 6 23 19c-4-5-9-8-13-9-6 2-14 2-20 0-4 1-9 4-13 9z" fill="#d8d5cd"/>', brow: '#c9c5bb', extra: '<path d="M38 60c4-4 9-4 12-1 3-3 8-3 12 1-3 4-9 5-12 2-3 3-9 2-12-2z" fill="#d8d5cd"/>', noMouth: 1 },
  { bg: '#f2cf7a', skin: '#fbdcbb', robe: '#2f7f8a', back: '', hair: `<path d="M25 46c-2-18 9-28 25-28s27 10 25 28c-1-3-3-6-5-8H30c-2 2-4 5-5 8z" fill="${H}"/>`, blush: 1 },
  { bg: '#b6c3d6', skin: '#e2b48c', robe: '#54493f', back: '', hair: `<path d="M28 38c0-12 8-18 22-18s22 6 22 18c-2-4-5-6-8-6H36c-3 0-6 2-8 6z" fill="${H}"/>`, brow: H, jaw: 1 },
  { bg: '#d8b6cc', skin: '#fae0cb', robe: '#7a3a62', back: `<circle cx="50" cy="16" r="11" fill="#4a2b22"/><path d="M24 50c-2-22 8-32 26-32s28 10 26 32l-6 14H30z" fill="#4a2b22"/>`, hair: '<path d="M28 46c1-15 9-23 22-23s21 8 22 23c-4-8-9-13-15-15-9 6-20 7-29 15z" fill="#4a2b22"/><path d="M38 12l24 7" stroke="#f2c14e" stroke-width="3" stroke-linecap="round"/>', blush: 1 },
  { bg: '#f0b48a', skin: '#e9bd93', robe: '#1d5c86', back: '', hair: `<path d="M25 42c0-15 9-23 25-23s25 8 25 23l-4-6H29z" fill="${H}"/><path d="M26 36h48v6H26z" fill="#e2432f"/><path d="M73 37l10-3-2 6 4 3-12-1z" fill="#e2432f"/>`, brow: H, jaw: 1 },
  { bg: '#bcd3d6', skin: '#f6d9bd', robe: '#e9e2d2', back: '', hair: `<path d="M27 44c-1-16 8-25 24-25 14 0 23 8 22 24-3-6-7-9-11-10-9 1-19-2-25-4-4 4-8 8-10 15z" fill="${H}"/>`, extra: `<g fill="none" stroke="${H}" stroke-width="2.200"><circle cx="40" cy="49" r="7.500"/><circle cx="60" cy="49" r="7.500"/><path d="M47.500 48.500h5"/></g>` },
  { bg: '#d6c49d', skin: '#e7bf96', robe: '#3a4a3c', back: '', hair: '<path d="M26 41c1-3 2-6 4-8h40c2 2 3 5 4 8z" fill="#5a4a3e"/><path d="M24 33c0-11 11-17 26-17s26 6 26 17c5 1 9 3 10 6H14c1-3 5-5 10-6z" fill="#6b5a44"/><path d="M14 39h72v3H14z" fill="#4c3f30"/>', extra: `<path d="M41 59.500q9-5 18 0" stroke="${H}" stroke-width="3" fill="none" stroke-linecap="round"/>` },
]
const EYE = {
  '': '<circle cx="40.500" cy="49" r="2.500"/><circle cx="59.500" cy="49" r="2.500"/>',
  happy: `<path d="M36.500 50q4-5 8 0M55.500 50q4-5 8 0" stroke="${H}" stroke-width="2.600" fill="none" stroke-linecap="round"/>`,
  sad: '<circle cx="40.500" cy="51" r="2.300"/><circle cx="59.500" cy="51" r="2.300"/>',
  nervous: '<circle cx="42.500" cy="49" r="2.500"/><circle cx="61.500" cy="49" r="2.500"/><path d="M75 34c3 5 4 7 4 9a4 4 0 0 1-8 0c0-2 1-4 4-9z" fill="#7cc4e8"/>',
}
EYE.calm = EYE['']
const MOUTH = {
  '': `<path d="M44 63q6 3 12 0" stroke="#8d3a2c" stroke-width="2.400" fill="none" stroke-linecap="round"/>`,
  happy: '<path d="M41 60.500h18q-2 9-9 9t-9-9z" fill="#a8321f"/>',
  sad: `<path d="M44 66q6-5 12 0" stroke="#8d3a2c" stroke-width="2.400" fill="none" stroke-linecap="round"/>`,
  nervous: `<path d="M43 64q3-3 6 0t6 0" stroke="#8d3a2c" stroke-width="2.400" fill="none" stroke-linecap="round"/>`,
}
MOUTH.calm = `<path d="M44 63.500h12" stroke="#8d3a2c" stroke-width="2.400" stroke-linecap="round"/>`
export function avatar(k, mood = '') {
  const b = B[k] || B[0], m = EYE[mood] !== undefined ? mood : ''
  const brow = b.brow ? `<path d="${m === 'sad' ? 'M35 42l9-3M65 42l-9-3' : 'M35 41l9 1M65 41l-9 1'}" stroke="${b.brow}" stroke-width="3" stroke-linecap="round"/>` : ''
  return `<svg viewBox="0 0 100 100" aria-hidden="true"><rect width="100" height="100" fill="${b.bg}"/>${b.back}<path d="M12 104c2-18 16-25 38-25s36 7 38 25z" fill="${b.robe}"/><path d="M41 70h18v11q-9 7-18 0z" fill="${b.skin}"/><path d="M41 73q9 7 18 0v3q-9 7-18 0z" opacity=".14"/><path d="${b.jaw ? 'M28 44c0-14 9-20 22-20s22 6 22 20v14c0 10-8 17-22 17s-22-7-22-17z' : 'M28 46c0-14 9-22 22-22s22 8 22 22c0 18-10 29-22 29S28 64 28 46z'}" fill="${b.skin}"/>${b.blush ? '<circle cx="35" cy="58" r="4" fill="#f08a72" opacity=".5"/><circle cx="65" cy="58" r="4" fill="#f08a72" opacity=".5"/>' : ''}${b.hair}${brow}<g fill="${H}">${EYE[m]}</g>${b.noMouth && m === '' ? '' : MOUTH[m]}${b.extra || ''}</svg>`
}
