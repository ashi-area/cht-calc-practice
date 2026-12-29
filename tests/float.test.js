import { test, eq, ok } from './runner.js';
import { mulberry32 } from '../js/rng.js';
import { isCorrect, wrongFields, defaultState, normalizeState, tagName, MODULES } from '../js/engine.js';
import {
  toFloat, fromFloat, explainEncode, explainDecode, groupLeft, FORMATS,
  makeShift, makeBias, makeUnbias, makeFormat, makeOnlyE, makeOnlyM, makeEToPower, makeMN,
  makeDecode, makeEncode, makeHexEncode, makeHexDecode, generateFloat, FLOAT_MAX_LEVEL,
} from '../js/float.js';

// 用瀏覽器內建的單精度來對答案，不靠自己寫的換算
const view = new DataView(new ArrayBuffer(4));
const realBits = (v) => { view.setFloat32(0, v); return view.getUint32(0).toString(2).padStart(32, '0'); };
const realValue = (bits) => { view.setUint32(0, parseInt(bits, 2)); return view.getFloat32(0); };
const plain = (s) => s.replace(/[\s|]/g, '');

test('浮點數：筆記的例題 −6.75、0.375、10', () => {
  const a = toFloat(-6.75);
  eq([a.S, a.E, a.m, a.e, a.hex], ['1', '10000001', '1011', 2, 'C0D80000']);
  const b = toFloat(0.375);
  eq([b.S, b.E, b.m, b.e, b.hex], ['0', '01111101', '1', -2, '3EC00000']);
  eq(fromFloat('0', '10000010', '01'.padEnd(23, '0')), 10);
});

test('浮點數：1、2 的次方（尾數全部是 0）、不能是 0', () => {
  eq([toFloat(1).e, toFloat(1).m, toFloat(1).E], [0, '', '01111111']);
  eq([toFloat(8).e, toFloat(8).m], [3, '']);
  eq([toFloat(0.0625).e, toFloat(0.0625).m], [-4, '']);
  let threw = false;
  try { toFloat(0); } catch { threw = true; }
  ok(threw);
});

test('浮點數：每個會出的數值都和瀏覽器內建的單精度一致', () => {
  for (let n = 1; n < 64 * 16; n++) {
    for (const v of [n / 16, -n / 16]) {
      const f = toFloat(v);
      eq(f.S + f.E + f.M, realBits(v), String(v));
      eq(parseInt(f.hex, 16).toString(2).padStart(32, '0'), realBits(v), `${v} 的十六進位`);
      eq(fromFloat(f.S, f.E, f.M), v);
    }
  }
});

test('浮點數解說：−6.75 換成 32 位元', () => {
  eq(explainEncode(-6.75), [
    '正負：負數，S = 1。後面照正數算，不用算補數',
    '轉二：6.75 = 4 + 2 + 0.5 + 0.25 = 2² + 2¹ + 2⁻¹ + 2⁻²，二進位是 110.11',
    '移點：小數點往左移 2 格，移到第一個 1 後面：1.1011 × 2²',
    '加偏：2 + 127 = 129 = 2⁷ + 2⁰，E = 1000 0001',
    '去頭：拿掉前面的「1.」剩下 1011，右邊補 0 到 23 位，M = 1011 0000 0000 0000 0000 000',
  ]);
});

test('浮點數解說：次方是負的、次方是 0、整數、尾數是 0', () => {
  ok(explainEncode(0.375).includes('移點：小數點往右移 2 格，移到第一個 1 後面：1.1 × 2⁻²'));
  ok(explainEncode(0.375).includes('加偏：−2 + 127 = 125 = 2⁶ + 2⁵ + 2⁴ + 2³ + 2² + 2⁰，E = 0111 1101'));
  ok(explainEncode(1.5).includes('移點：小數點已經在第一個 1 後面，不用移：1.1 × 2⁰'));
  ok(explainEncode(10).includes('移點：小數點原本在最右邊，往左移 3 格，移到第一個 1 後面：1.01 × 2³'));
  ok(explainEncode(8).includes('轉二：8 = 2³，二進位是 1000'));
  ok(explainEncode(8).includes('去頭：拿掉前面的「1.」，後面沒有別的 1，M 是 23 個 0'));
});

test('浮點數解說：32 位元換回十進位', () => {
  eq(explainDecode(10), [
    '拆三段：照 1、8、23 切開，S = 0、E = 1000 0010，剩下 23 位是 M',
    '減偏：E = 2⁷ + 2¹ = 130，130 − 127 = 3，次方是 3',
    '補頭：M 去掉右邊的 0 是 01，前面補回「1.」變成 1.01',
    '移點：次方是 3，小數點往右移 3 格，位數不夠就補 0：1010',
    '轉十：2³ + 2¹ = 8 + 2 = 10。S = 0 是正數，答案是 10',
  ]);
  ok(explainDecode(-0.375).includes('移點：次方是 −2，小數點往左移 2 格，位數不夠就補 0：0.011'));
  ok(explainDecode(-0.375)[4].endsWith('S = 1 是負數，答案是 −0.375'));
});

test('浮點數解說：十六進位的表格，每一列和答案對得起來', () => {
  const p = makeHexEncode(-6.75);
  const { rows } = p.steps.find((s) => s.table).table;
  eq(rows, [['1100', '2³+2² = 12', 'C'], ['0000', '0', '0'], ['1101', '2³+2²+2⁰ = 13', 'D'], ['1000', '2³ = 8', '8']]);
  eq(p.steps[p.steps.length - 1], '後面 4 組都是 0000，寫成 4 個 0。由上往下讀：C0D80000');
  for (let n = 1; n < 64 * 16; n++) {
    const q = makeHexEncode(n / 16);
    const t = q.steps.find((s) => s.table).table.rows;
    eq(t.map((x) => x[2]).join('').padEnd(8, '0'), q.answer, q.prompt);
  }
});

test('浮點數 Lv1：移點、加偏、減偏、位數', () => {
  eq([makeShift(6.75).prompt, makeShift(6.75).answer], ['110.11', '2']);
  eq([makeShift(0.375).prompt, makeShift(0.375).answerText], ['0.011', '−2']);
  eq(makeShift(1.5).answer, '0');
  eq([makeBias(-2).prompt, makeBias(-2).answer], ['次方 = −2', '125']);
  eq([makeUnbias(3).prompt, makeUnbias(3).answer], ['E = 130', '3']);
  for (const f of Object.values(FORMATS)) {
    eq(1 + f.exp + f.man, f.total);
    eq(f.bias, 2 ** (f.exp - 1) - 1);
  }
  eq(makeFormat('double', 'bias').steps[1], '偏移值 = 2 的（指數位數 − 1）次方再減 1：2¹⁰ − 1 = 1023');
});

test('浮點數 Lv2：只寫 E、只寫 M、從 E 和 M 算回來', () => {
  eq(makeOnlyE(-6.75).answer, '10000001');
  eq(makeOnlyM(-6.75).answerText, '1011 0000 0000 0000 0000 000');
  eq([makeEToPower(-2).prompt, makeEToPower(-2).answer], ['0111 1101', '-2']);
  eq([makeMN(10).prompt, makeMN(10).answer], ['M = 0100…\n次方 = 3', '10']);
  eq(makeMN(8).prompt, 'M = 0000…\n次方 = 3');
});

test('浮點數判斷答案：尾數右邊的 0 可以省略，左邊不行；指數要寫滿 8 位', () => {
  const p = makeEncode(-6.75);
  ok(isCorrect(p, '1,10000001,1011'));
  ok(isCorrect(p, `1,10000001,${'1011'.padEnd(23, '0')}`));
  ok(isCorrect(p, '1,10000001,10110'));
  ok(!isCorrect(p, '1,10000001,01011'));
  ok(!isCorrect(p, '0,10000001,1011'));
  ok(!isCorrect(p, '1,10000001,'));
  ok(!isCorrect(p, ''));
  eq(wrongFields(p, '0,10000001,11011').map((f) => f.key), ['S', 'M']);
  ok(isCorrect(makeEncode(8), '0,10000010,0'), '尾數全部是 0，寫一個 0 就好');
  const q = makeOnlyE(0.375);
  ok(isCorrect(q, '01111101'));
  ok(!isCorrect(q, '1111101'));
  ok(isCorrect(makeHexEncode(-6.75), 'C0D80000'));
  ok(!isCorrect(makeHexEncode(-6.75), 'C0D8'));
});

test('浮點數判斷答案：十進位可以有負號和小數', () => {
  const p = makeDecode(-0.375);
  ok(isCorrect(p, '−0.375'));
  ok(isCorrect(p, '−0.3750'));
  ok(!isCorrect(p, '0.375'));
  ok(!isCorrect(p, '−0.'));
  ok(!isCorrect(p, '−'));
  ok(isCorrect(makeDecode(10), '10.0'));
});

test('浮點數：每一級隨機出題，從題目另外算的答案都一致', () => {
  const rng = mulberry32(754);
  for (let lv = 1; lv <= FLOAT_MAX_LEVEL; lv++) {
    for (let i = 0; i < 2000; i++) {
      const p = generateFloat(lv, rng);
      eq(p.level, lv);
      eq(p.module, 'float');
      ok(isCorrect(p, p.answer), `${p.type} ${p.prompt}`);
      ok(tagName(p.type) !== p.type, `${p.type} 沒有中文名稱`);
      const v = Number(p.prompt.replace('−', '-'));
      if (p.type === 'fl-encode') eq(plain(p.answerText), realBits(v), p.prompt);
      if (p.type === 'fl-e') eq(p.answer, realBits(v).slice(1, 9), p.prompt);
      if (p.type === 'fl-m') eq(p.answer, realBits(v).slice(9), p.prompt);
      if (p.type === 'fl-hex-encode') eq(parseInt(p.answer, 16), parseInt(realBits(v), 2), p.prompt);
      if (p.type === 'fl-decode') eq(Number(p.answer), realValue(plain(p.prompt)), p.prompt);
      if (p.type === 'fl-hex-decode') eq(Number(p.answer), realValue(parseInt(p.prompt, 16).toString(2)), p.prompt);
      if (p.type === 'fl-mn') {
        const [, M, n] = p.prompt.match(/^M = ([01 ]+)…\n次方 = (−?\d+)$/);
        const m = plain(M);
        eq(Number(p.answer), (1 + parseInt(m, 2) / 2 ** m.length) * 2 ** Number(n.replace('−', '-')), p.prompt);
      }
      if (p.type === 'fl-shift') {
        const x = parseInt(p.prompt.replace('.', ''), 2) / 2 ** (p.prompt.split('.')[1] || '').length;
        eq(Number(p.answer), Math.floor(Math.log2(x)), p.prompt);
      }
    }
  }
});

test('浮點數：從左邊每 4 位一組；舊的進度會自動多出這個模組', () => {
  eq(groupLeft('10110'), '1011 0');
  eq(groupLeft(''), '');
  const old = defaultState();
  delete old.modules.float;
  old.modules.base.level = 4;
  const s = normalizeState(old);
  eq(s.modules.float.level, 1);
  eq(s.modules.base.level, 4);
  eq(MODULES.float.maxLevel, 5);
});
