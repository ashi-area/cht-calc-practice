// 計概計算：進位轉換（二、八、十、十六進位，包含小數）。出題、解題、拆步驟說明。
import { randInt, pick } from './rng.js';

export const BASE_MAX_LEVEL = 5;

const DIGITS = '0123456789ABCDEF';
const BASE_NAME = { 2: '二進位', 8: '八進位', 10: '十進位', 16: '十六進位' };
const GROUP = { 8: 3, 16: 4 }; // 一位八進位是 3 位二進位，一位十六進位是 4 位
const MAX_FRAC_DIGITS = 16;

const SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹';
/** 上標數字，負數會加上標的負號：sup(-2) → ⁻² */
export const sup = (n) => (n < 0 ? '⁻' : '') + String(Math.abs(n)).split('').map((d) => SUP[d]).join('');

/** 0 以上的數換成 b 進位，可以有小數；小數換不完（無限循環）就報錯。 */
export function toBase(n, b) {
  if (!Number.isFinite(n) || n < 0) throw new Error('只支援 0 以上的數');
  let int = Math.floor(n);
  let frac = n - int;
  let s = int === 0 ? '0' : '';
  while (int > 0) {
    s = DIGITS[int % b] + s;
    int = Math.floor(int / b);
  }
  if (frac === 0) return s;
  if (b === 10) return String(n);
  s += '.';
  for (let i = 0; frac > 0; i++) {
    if (i >= MAX_FRAC_DIGITS) throw new Error('這個小數換不完');
    frac *= b;
    const d = Math.floor(frac);
    s += DIGITS[d];
    frac -= d;
  }
  return s;
}

export function fromBase(str, b) {
  const s = String(str).toUpperCase().replace(/\s+/g, '');
  const parts = s.split('.');
  if (parts.length > 2 || parts.join('') === '') return NaN;
  let n = 0;
  for (const ch of parts.join('')) {
    const d = DIGITS.indexOf(ch);
    if (d < 0 || d >= b) return NaN;
    n = n * b + d;
  }
  if (!parts[1]) return n;
  return b === 10 ? Number(s) : n / b ** parts[1].length;
}

/** 二進位從小數點往左、往右每 4 位（或 3 位）一組，中間空一格，比較好讀。 */
export function groupBits(s, size = 4) {
  const [int, frac] = s.split('.');
  const out = [];
  for (let i = int.length; i > 0; i -= size) out.unshift(int.slice(Math.max(0, i - size), i));
  const left = out.join(' ');
  if (frac === undefined) return left;
  return `${left}.${(frac.match(new RegExp(`.{1,${size}}`, 'g')) || []).join(' ')}`;
}

const digitNote = (d) => (d >= 10 ? `${d}（${DIGITS[d]}）` : `${d}`);

// ---------- 用次方列式 ----------

/** 每一位的數字和它的次方；小數點左邊是 …2、1、0，右邊是 −1、−2…。 */
export function placePowers(str) {
  const [int, frac = ''] = String(str).toUpperCase().split('.');
  return [...int + frac].map((ch, i) => ({ ch, d: DIGITS.indexOf(ch), e: int.length - 1 - i }));
}

const nonZero = (str) => placePowers(str).filter((x) => x.d > 0);
const powerSum = (str, b) => nonZero(str).map(({ d, e }) => `${d}×${b}${sup(e)}`).join(' + ');
const valueSum = (str, b) => nonZero(str).map(({ d, e }) => d * b ** e).join(' + ');

/** 把算好的答案用次方乘回去，確認等於原本的十進位。 */
function checkLine(str, b) {
  const values = valueSum(str, b);
  const total = String(fromBase(str, b));
  return `驗算：${powerSum(str, b)} = ${values}${values === total ? '' : ` = ${total}`}`;
}

export function explainBaseToDec(str, b) {
  const s = String(str).toUpperCase();
  const places = placePowers(s);
  const used = nonZero(s);
  const hasPoint = s.includes('.');
  const intLen = s.split('.')[0].length;
  const head = places.map((x) => x.ch);
  const row = places.map((x) => `${b}${sup(x.e)}`);
  if (hasPoint) { head.splice(intLen, 0, '.'); row.splice(intLen, 0, ''); }

  const steps = [
    hasPoint
      ? '先標出每一位的次方：小數點左邊往左數是 0、1、2……，右邊往右數是 −1、−2……'
      : '先標出每一位的次方：從最右邊開始往左數，是 0、1、2……',
    { table: { compact: true, head: ['數字', ...head], rows: [['次方', ...row]] } },
  ];
  if (used.length === 0) return [...steps, '每一位都是 0，答案是 0'];

  const letters = [...new Set(used.filter((x) => x.d >= 10).map((x) => x.ch))].sort();
  if (letters.length) steps.push(`字母先換成數字：${letters.map((c) => `${c} = ${DIGITS.indexOf(c)}`).join('、')}`);
  steps.push('每一位的數字乘上自己的次方，再加起來（是 0 的不用列）：');
  steps.push(powerSum(s, b));
  const negative = used.filter((x) => x.e < 0);
  if (negative.length) {
    steps.push(`負的次方要用除的：${negative.map(({ e }) => `${b}${sup(e)} = 1 ÷ ${b ** -e} = ${b ** e}`).join('、')}`);
  }
  if (b !== 2) steps.push(`= ${used.map(({ d, e }) => `${d}×${b ** e}`).join(' + ')}`);
  if (used.length > 1) steps.push(`= ${valueSum(s, b)}`);
  steps.push(`= ${fromBase(s, b)}`);
  return steps;
}

// ---------- 十進位換成別的進位 ----------

/** 連除法（整數）：每一列是 [被除數, 商, 餘數]。 */
export function divisionRows(n, b) {
  const rows = [];
  if (n === 0) return [[0, 0, 0]];
  while (n > 0) {
    rows.push([n, Math.floor(n / b), n % b]);
    n = Math.floor(n / b);
  }
  return rows;
}

/** 連乘法（小數）：每一列是 [小數, 乘完的結果, 取出的整數]。 */
export function multiplyRows(frac, b) {
  const rows = [];
  while (frac > 0) {
    if (rows.length >= MAX_FRAC_DIGITS) throw new Error('這個小數換不完');
    const x = frac * b;
    rows.push([frac, x, Math.floor(x)]);
    frac = x - Math.floor(x);
  }
  return rows;
}

export function explainDecToBase(n, b) {
  const int = Math.floor(n);
  const frac = n - int;
  const answer = toBase(n, b);
  const show = (s) => (b === 2 ? groupBits(s) : s);
  const steps = [];
  if (frac) steps.push(`整數和小數分開算：${int} 用除的，${frac} 用乘的`);
  if (int === 0) {
    steps.push('整數部分是 0，直接寫 0');
  } else {
    steps.push(`${frac ? `整數 ${int} ` : ''}用連除法：一直除以 ${b}，記下每次的餘數，直到商是 0`);
    steps.push({
      table: {
        head: ['算式', '商', '餘數'],
        rows: divisionRows(int, b).map(([x, q, r]) => [`${x} ÷ ${b}`, String(q), digitNote(r)]),
      },
    });
    steps.push(`把餘數由下往上讀：${show(toBase(int, b))}`);
  }
  if (frac) {
    steps.push(`小數 ${frac} 用連乘法：一直乘以 ${b}，每次把整數拿走，直到小數變成 0`);
    steps.push({
      table: {
        head: ['算式', '結果', '拿走的整數'],
        rows: multiplyRows(frac, b).map(([x, y, d]) => [`${x} × ${b}`, String(y), digitNote(d)]),
      },
    });
    steps.push(`把拿走的整數由上往下讀：${show(toBase(frac, b))}`);
    steps.push(`整數和小數接起來：${show(answer)}`);
  }
  if (n > 0) steps.push(checkLine(answer, b));
  return steps;
}

// ---------- 二進位和八、十六進位：分組 ----------

const bitsSum = (bits) => powerSum(bits, 2).replace(/1×| /g, ''); // 表格欄位窄，不留空格
/** 一組二進位怎麼算出數字，例如 1010 → 2³+2¹ = 10 */
export const bitsValue = (bits) => {
  const v = parseInt(bits, 2);
  return v === 0 ? '0' : `${bitsSum(bits)} = ${v}`;
};

/** 從小數點往兩邊分組：整數不夠補左邊的 0，小數不夠補右邊的 0。 */
export function splitGroups(bin, size) {
  const [int, frac = ''] = String(bin).split('.');
  const up = (len) => Math.ceil(len / size) * size;
  const cut = (s) => s.match(new RegExp(`.{${size}}`, 'g')) || [];
  return { int: cut(int.padStart(up(int.length), '0')), frac: cut(frac.padEnd(up(frac.length), '0')) };
}

const POINT_ROW = ['.', '小數點', '.'];

export function explainBinTo(bin, b) {
  const s = String(bin);
  const size = GROUP[b];
  const { int, frac } = splitGroups(s, size);
  const row = (g) => [g, bitsValue(g), DIGITS[parseInt(g, 2)]];
  const rows = int.map(row);
  if (frac.length) rows.push(POINT_ROW, ...frac.map(row));
  return [
    frac.length
      ? `從小數點往左、往右，每 ${size} 位分成一組。不夠 ${size} 位就補 0：整數補在最左邊，小數補在最右邊`
      : `從最右邊開始，每 ${size} 位分成一組，左邊不夠就補 0`,
    `每一組自己算，次方都從 0 開始：${size === 3 ? '2²、2¹、2⁰' : '2³、2²、2¹、2⁰'}`,
    { table: { head: [`${size} 位一組`, '用次方算', '寫成'], rows } },
    `由上往下接起來：${toBase(fromBase(s, 2), b)}`,
  ];
}

export function explainToBin(str, b) {
  const s = String(str).toUpperCase();
  const size = GROUP[b];
  const rows = [...s].map((ch) => {
    if (ch === '.') return POINT_ROW;
    const v = DIGITS.indexOf(ch);
    const bits = toBase(v, 2).padStart(size, '0');
    return [ch, v === 0 ? '0' : `${v} = ${bitsSum(bits)}`, bits];
  });
  const extra = s.includes('.') ? '最左邊和最右邊' : '最左邊';
  return [
    `每一位${BASE_NAME[b]}換成 ${size} 位二進位，看它是由哪些 2 的次方加起來的（${size === 3 ? '2²、2¹、2⁰' : '2³、2²、2¹、2⁰'}）`,
    { table: { head: ['原本', '拆成次方', `${size} 位`], rows } },
    `由上往下接起來，再去掉${extra}多餘的 0：${groupBits(toBase(fromBase(s, b), 2), size)}`,
  ];
}

/** 八進位和十六進位互換：中間先換成二進位。 */
export function explainViaBin(str, from, to) {
  const bin = toBase(fromBase(str, from), 2);
  return [
    `先換成二進位，再換成${BASE_NAME[to]}`,
    ...explainToBin(str, from),
    ...explainBinTo(bin, to),
  ];
}

// ---------- 出題 ----------

const KEYPAD = { 2: 'bin', 8: 'oct', 10: 'dec', 16: 'hex' };

export const BASE_TYPES = {
  b2d: [2, 10],
  d2b: [10, 2],
  o2d: [8, 10],
  d2o: [10, 8],
  h2d: [16, 10],
  d2h: [10, 16],
  b2o: [2, 8],
  o2b: [8, 2],
  b2h: [2, 16],
  h2b: [16, 2],
  o2h: [8, 16],
  h2o: [16, 8],
};

function explain(shown, value, from, to) {
  if (from === 10) return explainDecToBase(value, to);
  if (to === 10) return explainBaseToDec(shown, from);
  if (from === 2) return explainBinTo(shown, to);
  if (to === 2) return explainToBin(shown, from);
  return explainViaBin(shown, from, to);
}

export function makeBase(type, level, value) {
  const [from, to] = BASE_TYPES[type];
  const shown = toBase(value, from);
  const point = !Number.isInteger(value);
  // 換成八進位時題目不分組：每 4 位空一格會害人分錯組
  const prompt = from === 2 && to !== 8 ? groupBits(shown) : shown;
  return {
    module: 'base', level, type,
    label: `${BASE_NAME[from]} → ${BASE_NAME[to]}`,
    prompt,
    promptBase: from,
    answer: toBase(value, to),
    answerBase: to,
    bitGroup: from === 8 ? 3 : 4, // 答案是二進位時，幾位空一格
    keypad: KEYPAD[to],
    point, // 鍵盤要不要有小數點
    tags: [point ? `${type}-frac` : type],
    steps: explain(shown, value, from, to),
  };
}

/** 整數題（Lv1–3）每一級的數值範圍，依位數分級。 */
export const BASE_RANGES = {
  1: { bin: [1, 15], oct: [8, 15], hex: [1, 15] },
  2: { bin: [16, 63], oct: [16, 63], hex: [16, 255] },
  3: { bin: [64, 255], oct: [64, 511], hex: [256, 4095] },
};

export function rangeFor(type, level) {
  const r = BASE_RANGES[level];
  if (type.includes('o')) return r.oct;
  if (type.includes('h')) return r.hex;
  return r.bin;
}

/** 小數題（Lv4–5）：[整數最小, 整數最大, 小數的分母]。分母是 2 的次方，所以一定換得完。 */
export const FRAC_RANGES = {
  4: { b2d: [0, 15, 8], d2b: [0, 15, 8] },
  5: {
    o2d: [1, 63, 8], d2o: [1, 63, 8], h2d: [1, 255, 16], d2h: [1, 255, 16],
    b2o: [1, 63, 64], o2b: [1, 63, 64], b2h: [1, 255, 16], h2b: [1, 255, 16],
  },
};

export function generateBase(level, rng) {
  if (FRAC_RANGES[level]) {
    const type = pick(rng, Object.keys(FRAC_RANGES[level]));
    const [min, max, den] = FRAC_RANGES[level][type];
    return makeBase(type, level, randInt(rng, min, max) + randInt(rng, 1, den - 1) / den);
  }
  if (!BASE_RANGES[level]) throw new Error(`進位轉換沒有第 ${level} 級`);
  // 八、十六進位互換要換兩次，第 2 級才開始出
  const types = Object.keys(BASE_TYPES).filter((t) => level > 1 || (t !== 'o2h' && t !== 'h2o'));
  const type = pick(rng, types);
  const [min, max] = rangeFor(type, level);
  return makeBase(type, level, randInt(rng, min, max));
}

export const BASE_LEVEL_NAMES = {
  1: '15 以內的整數（二、八、十、十六進位）',
  2: '6 位二進位、2 位八或十六進位',
  3: '8 位二進位、3 位八或十六進位',
  4: '小數：二進位和十進位',
  5: '小數：八進位、十六進位',
};
