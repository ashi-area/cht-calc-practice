// 計概計算：IEEE 754 浮點數。十進位和單精度（32 位元）互換，步驟名稱和筆記一致：
// 轉過去：正負、轉二、移點、加偏、去頭；轉回來：拆三段、減偏、補頭、移點、轉十。
import { randInt, pick } from './rng.js';
import { toBase, fromBase, sup, placePowers, bitsValue } from './base.js';

export const FLOAT_MAX_LEVEL = 5;

const BIAS = 127;
const E_BITS = 8;
const M_BITS = 23;

/** 從左邊開始每 4 位空一格。尾數是從左邊讀的，不能像整數那樣從右邊分組。 */
export const groupLeft = (s) => (s.match(/.{1,4}/g) || []).join(' ');
const minus = (n) => (n < 0 ? `−${-n}` : String(n));

// ---------- 換算 ----------

/** 拆成單精度的各部分。bits 是二進位、m 是尾數（不含右邊補的 0）、e 是次方。 */
export function toFloat(v) {
  const size = Math.abs(v);
  if (!Number.isFinite(v) || size === 0) throw new Error('只支援 0 以外的數');
  const bits = toBase(size, 2);
  const first = placePowers(bits).find((x) => x.d === 1);
  const digits = bits.replace('.', '');
  const m = digits.slice(digits.indexOf('1') + 1).replace(/0+$/, '');
  if (m.length > M_BITS) throw new Error('尾數超過 23 位');
  const S = v < 0 ? '1' : '0';
  const E = toBase(first.e + BIAS, 2).padStart(E_BITS, '0');
  const M = m.padEnd(M_BITS, '0');
  return { S, E, M, m, e: first.e, bits, hex: toBase(parseInt(S + E + M, 2), 16).padStart(8, '0') };
}

/** 從 32 位元算回十進位（只處理一般的數，不含 0、無限大這些特殊值）。 */
export function fromFloat(S, E, M) {
  const size = fromBase(`1.${M}`, 2) * 2 ** (parseInt(E, 2) - BIAS);
  return S === '1' ? -size : size;
}

// ---------- 解說 ----------

const powers = (bits) => placePowers(bits).filter((x) => x.d === 1);
const powerSum = (bits) => powers(bits).map(({ e }) => `2${sup(e)}`).join(' + ');
const valueSum = (bits) => powers(bits).map(({ e }) => 2 ** e).join(' + ');
const sci = (f) => `1.${f.m || '0'} × 2${sup(f.e)}`;

function shiftStep(f) {
  if (f.e === 0) return `小數點已經在第一個 1 後面，不用移：${sci(f)}`;
  const where = f.bits.includes('.') ? '小數點' : '小數點原本在最右邊，';
  return f.e > 0 ? `${where}往左移 ${f.e} 格，移到第一個 1 後面：${sci(f)}`
    : `${where}往右移 ${-f.e} 格，移到第一個 1 後面：${sci(f)}`;
}

const signStep = (v) => (v < 0
  ? '正負：負數，S = 1。後面照正數算，不用算補數'
  : '正負：正數，S = 0');
const toBinStep = (v, f) => {
  const size = Math.abs(v);
  return `轉二：${size} = ${powers(f.bits).length > 1 ? `${valueSum(f.bits)} = ` : ''}${powerSum(f.bits)}，二進位是 ${f.bits}`;
};
const biasStep = (f) => `加偏：${minus(f.e)} + ${BIAS} = ${f.e + BIAS} = ${powerSum(f.E)}，E = ${groupLeft(f.E)}`;
const headStep = (f) => (f.m
  ? `去頭：拿掉前面的「1.」剩下 ${f.m}，右邊補 0 到 ${M_BITS} 位，M = ${groupLeft(f.M)}`
  : `去頭：拿掉前面的「1.」，後面沒有別的 1，M 是 ${M_BITS} 個 0`);

export function explainEncode(v) {
  const f = toFloat(v);
  return [signStep(v), toBinStep(v, f), `移點：${shiftStep(f)}`, biasStep(f), headStep(f)];
}

/** 32 位元每 4 位換成一位十六進位；後面連續的 0000 不一列一列寫。 */
function hexSteps(f) {
  const groups = (f.S + f.E + f.M).match(/.{4}/g);
  let used = groups.length;
  while (used > 0 && groups[used - 1] === '0000') used--;
  const rest = groups.length - used;
  return [
    `接起來：S、E、M 依序接成 32 位，從最左邊開始每 4 位一組：${groups.join(' ')}`,
    { table: { head: ['4 位一組', '用次方算', '寫成'], rows: groups.slice(0, used).map((g) => [g, bitsValue(g), toBase(parseInt(g, 2), 16)]) } },
    `${rest ? `後面 ${rest} 組都是 0000，寫成 ${rest} 個 0。` : ''}由上往下讀：${f.hex}`,
  ];
}

const unbiasStep = (f) => {
  const n = f.e + BIAS;
  return `減偏：E = ${powerSum(f.E)} = ${n}，${n} − ${BIAS} = ${minus(f.e)}，次方是 ${minus(f.e)}`;
};
const addHeadStep = (f) => (f.m
  ? `補頭：M 去掉右邊的 0 是 ${f.m}，前面補回「1.」變成 1.${f.m}`
  : '補頭：M 全部是 0，前面補回「1.」變成 1.0');
function moveBackStep(f) {
  if (f.e === 0) return `移點：次方是 0，小數點不用移，就是 ${f.bits}`;
  return `移點：次方是 ${minus(f.e)}，小數點往${f.e > 0 ? '右' : '左'}移 ${Math.abs(f.e)} 格，位數不夠就補 0：${f.bits}`;
}
const toDecSum = (v, f) => {
  const values = powers(f.bits).length > 1 ? ` = ${valueSum(f.bits)}` : '';
  return `轉十：${powerSum(f.bits)}${values} = ${Math.abs(v)}`;
};

export function explainDecode(v) {
  const f = toFloat(v);
  return [
    `拆三段：照 1、8、23 切開，S = ${f.S}、E = ${groupLeft(f.E)}，剩下 23 位是 M`,
    unbiasStep(f),
    addHeadStep(f),
    moveBackStep(f),
    `${toDecSum(v, f)}。S = ${f.S} 是${v < 0 ? '負' : '正'}數，答案是 ${minus(v)}`,
  ];
}

// ---------- 作答的格子 ----------

// len：一定要寫滿幾位；max：最多幾位。tail0：右邊的 0 可以不寫。
const FIELD = {
  S: { key: 'S', name: '符號 S', len: 1, max: 1 },
  E: { key: 'E', name: '指數 E', len: E_BITS, max: E_BITS },
  M: { key: 'M', name: '尾數 M', max: M_BITS, tail0: true },
  H: { key: 'H', name: '十六進位', len: 8, max: 8 },
};

function base(type, level, label, prompt, answer, steps, extra = {}) {
  return {
    module: 'float', level, type, label, prompt, answer: String(answer), tags: [type], steps,
    answerBase: 10, answerKind: 'signed', answerText: minus(Number(answer)), keypad: 'signed', ...extra,
  };
}

function fieldsProblem(type, level, label, prompt, keys, f, steps, keypad = 'bin') {
  const values = { S: f.S, E: f.E, M: f.M, H: f.hex };
  return base(type, level, label, prompt, keys.map((k) => values[k]).join(','), steps, {
    answerKind: 'fields', answerBase: keypad === 'hex' ? 16 : 2, keypad,
    fields: keys.map((k) => FIELD[k]),
    answerText: keys.map((k) => (k === 'H' ? values[k] : groupLeft(values[k]))).join(' | '),
  });
}

// ---------- Lv1：移點、偏移值、位數 ----------

export function makeShift(v, level = 1) {
  const f = toFloat(Math.abs(v));
  return base('fl-shift', level, '寫成 1.xxx × 2ⁿ，n 是多少？', f.bits, f.e, [
    shiftStep(f),
    f.e > 0 ? `往左移，次方是正的，所以 n = ${f.e}` : f.e < 0 ? `往右移，次方是負的，所以 n = ${minus(f.e)}` : '沒有移動，所以 n = 0',
    '口訣：大數往左是正，小數往右是負',
  ], { promptBase: 2 });
}

export function makeBias(e, level = 1) {
  return base('fl-bias', level, '單精度的指數 E 要存多少？（十進位）', `次方 = ${minus(e)}`, e + BIAS, [
    `單精度的偏移值是 ${BIAS}，存之前先加上去，E 就不會是負的`,
    `${minus(e)} + ${BIAS} = ${e + BIAS}`,
  ]);
}

export function makeUnbias(e, level = 1) {
  return base('fl-unbias', level, '單精度，真正的次方是多少？', `E = ${e + BIAS}`, e, [
    `存的時候加了 ${BIAS}，轉回來就要減掉 ${BIAS}`,
    `${e + BIAS} − ${BIAS} = ${minus(e)}`,
  ]);
}

export const FORMATS = {
  single: { name: '單精度', total: 32, exp: 8, man: 23, bias: 127 },
  double: { name: '雙精度', total: 64, exp: 11, man: 52, bias: 1023 },
};
const FORMAT_ASK = { exp: '指數有幾位？', man: '尾數有幾位？', bias: '偏移值是多少？' };

export function makeFormat(kind, ask, level = 1) {
  const f = FORMATS[kind];
  const steps = [`${f.name}的三段是符號 1 位、指數 ${f.exp} 位、尾數 ${f.man} 位，加起來 ${f.total} 位`];
  if (ask === 'bias') steps.push(`偏移值 = 2 的（指數位數 − 1）次方再減 1：2${sup(f.exp - 1)} − 1 = ${f.bias}`);
  return base('fl-format', level, `${f.name}（${f.total} 位元）`, FORMAT_ASK[ask], f[ask], steps);
}

// ---------- Lv2：一次只做一段 ----------

export function makeOnlyE(v, level = 2) {
  const f = toFloat(v);
  return fieldsProblem('fl-e', level, '單精度的指數 E 是哪 8 位？', minus(v), ['E'], f,
    ['E 只看次方，正負號不影響', toBinStep(v, f), `移點：${shiftStep(f)}`, biasStep(f)]);
}

export function makeOnlyM(v, level = 2) {
  const f = toFloat(v);
  return fieldsProblem('fl-m', level, '單精度的尾數 M 是什麼？', minus(v), ['M'], f,
    ['M 只看數字，正負號不影響', toBinStep(v, f), `移點：${shiftStep(f)}`, headStep(f)]);
}

export function makeEToPower(e, level = 2) {
  const f = toFloat(2 ** e);
  return base('fl-e2n', level, '指數 E 是這 8 位，真正的次方是多少？', groupLeft(f.E), e, [unbiasStep(f)], { promptBase: 2 });
}

export function makeMN(v, level = 2) {
  const f = toFloat(v);
  const M = groupLeft(f.m.padEnd(Math.max(4, Math.ceil(f.m.length / 4) * 4), '0'));
  return base('fl-mn', level, '正數，M 後面都是 0，十進位是多少？', `M = ${M}…\n次方 = ${minus(f.e)}`, v,
    [addHeadStep(f), moveBackStep(f), toDecSum(v, f)], { promptBase: 2, point: true });
}

// ---------- Lv3–5：整個換過去、換回來 ----------

export function makeDecode(v, level = 3) {
  const f = toFloat(v);
  return base('fl-decode', level, '這個單精度浮點數，十進位是多少？',
    `${f.S} | ${groupLeft(f.E)} | ${groupLeft(f.M)}`, v, explainDecode(v),
    { parts: [['符號 S', f.S], ['指數 E', groupLeft(f.E)], ['尾數 M', groupLeft(f.M)]], promptBase: 2, point: true });
}

export function makeEncode(v, level = 4) {
  return fieldsProblem('fl-encode', level, '寫成 IEEE 754 單精度', minus(v), ['S', 'E', 'M'], toFloat(v), explainEncode(v));
}

export function makeHexEncode(v, level = 5) {
  const f = toFloat(v);
  return fieldsProblem('fl-hex-encode', level, '寫成單精度，用 8 位十六進位作答', minus(v), ['H'], f,
    [...explainEncode(v), ...hexSteps(f)], 'hex');
}

export function makeHexDecode(v, level = 5) {
  const f = toFloat(v);
  const all = f.S + f.E + f.M;
  return base('fl-hex-decode', level, '單精度的十六進位，十進位是多少？', f.hex, v, [
    `每一位十六進位換成 4 位二進位：${all.match(/.{4}/g).join(' ')}`,
    ...explainDecode(v),
  ], { promptBase: 16, point: true });
}

// ---------- 出題 ----------

/** 小於 1 的數約占三成，才練得到負的次方。分母是 2 的次方，所以一定換得完。 */
function randomValue(rng, maxInt, den) {
  if (rng() < 0.3) return randInt(rng, 1, den - 1) / den;
  return randInt(rng, 1, maxInt) + randInt(rng, 0, den - 1) / den;
}
const randomSign = (rng, v) => (rng() < 0.5 ? -v : v);

export function generateFloat(level, rng) {
  const r = rng();
  if (level === 1) {
    if (r < 0.4) return makeShift(randomValue(rng, 31, 8));
    if (r < 0.6) return makeBias(randInt(rng, -10, 10));
    if (r < 0.8) return makeUnbias(randInt(rng, -10, 10));
    return makeFormat(pick(rng, Object.keys(FORMATS)), pick(rng, Object.keys(FORMAT_ASK)));
  }
  if (level === 2) {
    if (r < 0.3) return makeOnlyE(randomSign(rng, randomValue(rng, 31, 8)));
    if (r < 0.6) return makeOnlyM(randomSign(rng, randomValue(rng, 31, 8)));
    if (r < 0.75) return makeEToPower(randInt(rng, -6, 8));
    return makeMN(randomValue(rng, 31, 8));
  }
  if (level === 3) return makeDecode(randomSign(rng, randomValue(rng, 31, 8)));
  if (level === 4) return makeEncode(randomSign(rng, randomValue(rng, 63, 16)));
  if (level === 5) {
    const v = randomSign(rng, randomValue(rng, 63, 16));
    return r < 0.5 ? makeHexEncode(v) : makeHexDecode(v);
  }
  throw new Error(`浮點數沒有第 ${level} 級`);
}

export const FLOAT_LEVEL_NAMES = {
  1: '移小數點、加減 127、三段各幾位',
  2: '只寫指數 E 或只寫尾數 M',
  3: '32 位元 → 十進位',
  4: '十進位 → 32 位元（S、E、M 三格）',
  5: '用十六進位表示的浮點數',
};
