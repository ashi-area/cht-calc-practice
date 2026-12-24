import { test, eq, ok } from './runner.js';
import { mulberry32 } from '../js/rng.js';
import {
  toBase, fromBase, groupBits, divisionRows, multiplyRows, explainDecToBase, explainBaseToDec,
  explainBinTo, explainToBin, explainViaBin, splitGroups, sup, generateBase, makeBase, rangeFor,
  BASE_TYPES, BASE_RANGES, FRAC_RANGES, BASE_MAX_LEVEL,
} from '../js/base.js';

/** 不靠 toBase，用 JavaScript 內建的 toString 另外算一次。 */
const native = (v, b) => v.toString(b).toUpperCase();

test('toBase / fromBase：0、1、最大值和互相還原', () => {
  eq(toBase(0, 2), '0');
  eq(toBase(0, 16), '0');
  eq(toBase(1, 2), '1');
  eq(toBase(255, 2), '11111111');
  eq(toBase(255, 16), 'FF');
  eq(toBase(4095, 16), 'FFF');
  eq(toBase(65535, 16), 'FFFF');
  for (const b of [2, 8, 10, 16]) {
    for (let n = 0; n <= 5000; n++) eq(fromBase(toBase(n, b), b), n, `base ${b} n=${n}`);
  }
});

test('toBase / fromBase：和 JavaScript 內建結果一致', () => {
  for (let n = 0; n <= 70000; n += 7) {
    eq(toBase(n, 2), n.toString(2));
    eq(toBase(n, 16), n.toString(16).toUpperCase());
  }
});

test('fromBase：前導 0、小寫、空白都接受；非法字元回傳 NaN', () => {
  eq(fromBase('0101', 2), 5);
  eq(fromBase('0f', 16), 15);
  eq(fromBase('1010 1111', 2), 175);
  ok(Number.isNaN(fromBase('102', 2)));
  ok(Number.isNaN(fromBase('G', 16)));
  ok(Number.isNaN(fromBase('', 10)));
});

test('toBase：負數、換不完的小數會報錯', () => {
  let threw = 0;
  for (const n of [-1, NaN, 0.1]) { try { toBase(n, 2); } catch { threw++; } }
  eq(threw, 3);
});

test('小數：各進位互換，和 JavaScript 內建結果一致，也能還原', () => {
  eq(toBase(5.625, 2), '101.101');
  eq(toBase(0.5, 8), '0.4');
  eq(toBase(10.6875, 16), 'A.B');
  eq(fromBase('101.101', 2), 5.625);
  eq(fromBase('17.4', 8), 15.5);
  eq(fromBase('A.B', 16), 10.6875);
  eq(fromBase('5.0625', 10), 5.0625);
  for (let k = 0; k < 64 * 40; k++) {
    for (const b of [2, 8, 10, 16]) {
      eq(toBase(k / 64, b), native(k / 64, b));
      eq(fromBase(toBase(k / 64, b), b), k / 64);
    }
  }
});

test('fromBase：小數多寫 0、少寫整數 0 都接受；兩個小數點或只有小數點不行', () => {
  eq(fromBase('5.50', 10), 5.5);
  eq(fromBase('0101.10', 2), 5.5);
  eq(fromBase('.1', 2), 0.5);
  for (const s of ['1.1.1', '.', '1.2']) ok(Number.isNaN(fromBase(s, 2)), s);
});

test('上標：正次方和負次方', () => {
  eq(sup(10), '¹⁰');
  eq(sup(0), '⁰');
  eq(sup(-12), '⁻¹²');
});

test('groupBits：從右邊每 4 位一組', () => {
  eq(groupBits('1'), '1');
  eq(groupBits('1111'), '1111');
  eq(groupBits('10101'), '1 0101');
  eq(groupBits('11111111'), '1111 1111');
  eq(groupBits('10101.10101'), '1 0101.1010 1', '小數從小數點往右分');
  eq(groupBits('10101.1', 3), '10 101.1');
  eq(groupBits('101.'), '101.', '打到一半');
});

test('連除法表格：13 → 1101', () => {
  eq(divisionRows(13, 2), [[13, 6, 1], [6, 3, 0], [3, 1, 1], [1, 0, 1]]);
  const steps = explainDecToBase(13, 2);
  eq(steps[1].table.rows, [
    ['13 ÷ 2', '6', '1'], ['6 ÷ 2', '3', '0'], ['3 ÷ 2', '1', '1'], ['1 ÷ 2', '0', '1'],
  ]);
  eq(steps[2], '把餘數由下往上讀：1101');
  eq(steps[3], '驗算：1×2³ + 1×2² + 1×2⁰ = 8 + 4 + 1 = 13');
  eq(explainDecToBase(8, 2)[3], '驗算：1×2³ = 8');
});

test('連除法：0 和 255 的邊界', () => {
  eq(divisionRows(0, 2), [[0, 0, 0]]);
  eq(explainDecToBase(255, 2)[2], '把餘數由下往上讀：1111 1111');
  eq(explainDecToBase(255, 16)[1].table.rows, [['255 ÷ 16', '15', '15（F）'], ['15 ÷ 16', '0', '15（F）']]);
});

test('連除法表格的餘數由下往上讀，等於答案', () => {
  for (const b of [2, 8, 16]) {
    for (let n = 1; n <= 4095; n++) {
      const read = divisionRows(n, b).map((r) => '0123456789ABCDEF'[r[2]]).reverse().join('');
      eq(read, toBase(n, b));
    }
  }
});

test('十進位小數換二進位：整數連除、小數連乘', () => {
  eq(multiplyRows(0.625, 2), [[0.625, 1.25, 1], [0.25, 0.5, 0], [0.5, 1, 1]]);
  const s = explainDecToBase(5.625, 2);
  eq(s[0], '整數和小數分開算：5 用除的，0.625 用乘的');
  eq(s[5].table.rows, [['0.625 × 2', '1.25', '1'], ['0.25 × 2', '0.5', '0'], ['0.5 × 2', '1', '1']]);
  eq(s.slice(6), [
    '把拿走的整數由上往下讀：0.101',
    '整數和小數接起來：101.101',
    '驗算：1×2² + 1×2⁰ + 1×2⁻¹ + 1×2⁻³ = 4 + 1 + 0.5 + 0.125 = 5.625',
  ]);
  eq(explainDecToBase(0.5, 2)[1], '整數部分是 0，直接寫 0');
});

test('連乘法：取出的整數由上往下讀，等於答案的小數部分', () => {
  for (const b of [2, 8, 16]) {
    for (let k = 1; k < 64; k++) {
      eq(`0.${multiplyRows(k / 64, b).map((r) => '0123456789ABCDEF'[r[2]]).join('')}`, native(k / 64, b));
    }
  }
});

test('二進位轉十進位：先標次方，再用次方列式', () => {
  eq(explainBaseToDec('11010', 2), [
    '先標出每一位的次方：從最右邊開始往左數，是 0、1、2……',
    { table: { compact: true, head: ['數字', '1', '1', '0', '1', '0'], rows: [['次方', '2⁴', '2³', '2²', '2¹', '2⁰']] } },
    '每一位的數字乘上自己的次方，再加起來（是 0 的不用列）：',
    '1×2⁴ + 1×2³ + 1×2¹',
    '= 16 + 8 + 2',
    '= 26',
  ]);
  eq(explainBaseToDec('1000', 2).slice(-2), ['1×2³', '= 8'], '只有一個 1 時不重複列加法');
  eq(explainBaseToDec('0', 2)[2], '每一位都是 0，答案是 0');
});

test('二進位小數轉十進位：小數點右邊是負次方', () => {
  const s = explainBaseToDec('11.101', 2);
  eq(s[1].table.head, ['數字', '1', '1', '.', '1', '0', '1']);
  eq(s[1].table.rows, [['次方', '2¹', '2⁰', '', '2⁻¹', '2⁻²', '2⁻³']]);
  eq(s.slice(3), [
    '1×2¹ + 1×2⁰ + 1×2⁻¹ + 1×2⁻³',
    '負的次方要用除的：2⁻¹ = 1 ÷ 2 = 0.5、2⁻³ = 1 ÷ 8 = 0.125',
    '= 2 + 1 + 0.5 + 0.125',
    '= 3.625',
  ]);
});

test('八、十六進位轉十進位：用 8、16 的次方，字母註明代表的數字', () => {
  eq(explainBaseToDec('17.4', 8).slice(3), [
    '1×8¹ + 7×8⁰ + 4×8⁻¹', '負的次方要用除的：8⁻¹ = 1 ÷ 8 = 0.125',
    '= 1×8 + 7×1 + 4×0.125', '= 8 + 7 + 0.5', '= 15.5',
  ]);
  eq(explainBaseToDec('2F', 16).slice(2), [
    '字母先換成數字：F = 15', '每一位的數字乘上自己的次方，再加起來（是 0 的不用列）：',
    '2×16¹ + 15×16⁰', '= 2×16 + 15×1', '= 32 + 15', '= 47',
  ]);
});

test('二進位轉八、十六進位：整數補左邊的 0，小數補右邊的 0', () => {
  eq(splitGroups('1011.1', 3), { int: ['001', '011'], frac: ['100'] });
  eq(splitGroups('1011.1', 4), { int: ['1011'], frac: ['1000'] });
  const h = explainBinTo('101111', 16);
  eq(h[2].table.rows, [['0010', '2¹ = 2', '2'], ['1111', '2³+2²+2¹+2⁰ = 15', 'F']]);
  eq(h[3], '由上往下接起來：2F');
  const o = explainBinTo('1011.1', 8);
  eq(o[2].table.rows, [['001', '2⁰ = 1', '1'], ['011', '2¹+2⁰ = 3', '3'], ['.', '小數點', '.'], ['100', '2² = 4', '4']]);
  eq(o[3], '由上往下接起來：13.4');
});

test('八、十六進位轉二進位：每位換 3 或 4 位，去掉多餘的 0', () => {
  const h = explainToBin('2F', 16);
  eq(h[1].table.rows, [['2', '2 = 2¹', '0010'], ['F', '15 = 2³+2²+2¹+2⁰', '1111']]);
  eq(h[2], '由上往下接起來，再去掉最左邊多餘的 0：10 1111');
  const o = explainToBin('10.4', 8);
  eq(o[1].table.rows, [['1', '1 = 2⁰', '001'], ['0', '0', '000'], ['.', '小數點', '.'], ['4', '4 = 2²', '100']]);
  eq(o[2], '由上往下接起來，再去掉最左邊和最右邊多餘的 0：1 000.1');
});

test('八和十六進位互換：中間經過二進位', () => {
  const s = explainViaBin('57', 8, 16);
  eq(s[0], '先換成二進位，再換成十六進位');
  eq(s[s.length - 1], '由上往下接起來：2F');
});

test('進位轉換：每一級、每一種題型隨機出題，答案正確且在範圍內', () => {
  const rng = mulberry32(3);
  for (let level = 1; level <= BASE_MAX_LEVEL; level++) {
    const seen = new Set();
    for (let i = 0; i < 3000; i++) {
      const p = generateBase(level, rng);
      seen.add(p.type);
      const [from, to] = BASE_TYPES[p.type];
      const value = fromBase(p.prompt, from);
      if (level <= 3) {
        const [min, max] = rangeFor(p.type, level);
        ok(Number.isInteger(value) && value >= min && value <= max, `Lv${level} ${p.type} 超出範圍：${p.prompt}`);
      } else {
        const [min, max] = FRAC_RANGES[level][p.type];
        ok(!Number.isInteger(value) && value > min && value < max + 1, `Lv${level} ${p.type} 超出範圍：${p.prompt}`);
      }
      eq(p.point, level > 3, '小數題才有小數點鍵');
      eq(p.answer, native(value, to), `${p.type} ${p.prompt}`);
      eq(p.answerBase, to);
      eq(p.keypad, { 2: 'bin', 8: 'oct', 10: 'dec', 16: 'hex' }[to]);
      const last = p.steps[p.steps.length - 1].replace(/ /g, '');
      ok(last.endsWith(from === 10 ? String(value) : p.answer), `最後一步不是答案：${last}`);
    }
    eq(seen.size, { 1: 10, 2: 12, 3: 12, 4: 2, 5: 8 }[level], `Lv${level} 每種題型都會出`);
  }
});

test('進位轉換：整數每一級的範圍互相銜接、不重疊', () => {
  const top = Object.keys(BASE_RANGES).length;
  for (const type of Object.keys(BASE_TYPES)) {
    for (let lv = 1; lv < top; lv++) {
      eq(rangeFor(type, lv)[1] + 1, rangeFor(type, lv + 1)[0], `${type} Lv${lv}`);
    }
  }
});

test('進位轉換：各題型的最大值題目', () => {
  eq(makeBase('d2b', 3, 255).answer, '11111111');
  eq(makeBase('b2d', 3, 255).prompt, '1111 1111');
  eq(makeBase('h2d', 3, 4095).answer, '4095');
  eq(makeBase('b2h', 3, 4095).answer, 'FFF');
  eq(makeBase('h2b', 3, 4095).answer, '111111111111');
  eq(makeBase('o2d', 3, 511).prompt, '777');
  eq(makeBase('b2o', 3, 511).prompt, '111111111', '換八進位的題目不先分組');
  eq(makeBase('b2o', 5, 63 + 63 / 64).answer, '77.77');
  eq(makeBase('h2b', 5, 255.9375).answer, '11111111.1111');
});
