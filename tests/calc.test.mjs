// 実行: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const data = JSON.parse(readFileSync(new URL('../data.json', import.meta.url), 'utf8'));
const Calc = new Function(html.match(/<script id="core">([\s\S]*?)<\/script>/)[1] + ';return Calc')();
const TAX = 0.20315;
const near = (a, b, e) => assert.ok(Math.abs(a - b) <= e, `${a} != ${b}`);
const jgb = (term, rate) => ({ kind: 'jgb', term, rate });
// 計算式の確認だけに使う値（画面の前提ではない）
const FUND = { id: 't', kind: 'fund', mean: 0.05, sd: 0.2, fee: 0.001 };

test('100万円・年0.5%・1年の税引後利息は 3,984円', () => {
  assert.equal(Calc.floorYen(Calc.grow({ kind: 'deposit', rate: 0.005 }, 1e6, 1, TAX)) - 1e6, 3984);
});
test('物価2%・10年で 100万円は約82.0万円', () => near(Calc.deflate(1e6, 0.02, 10), 820348.3, 0.1));
test('上限つき預金は、上限を超えた部分に別の金利を使う', () => {
  const p = { kind: 'tiered', rate: 0.012, cap: 1e6, overRate: 0.005 };
  near(Calc.grow(p, 5e6, 1, TAX) - 5e6, (12000 + 20000) * (1 - TAX), 1e-6);
  near(Calc.grow(p, 1e5, 1, TAX) - 1e5, 1200 * (1 - TAX), 1e-6);
});
test('国債：1年ちょうどの換金は利息なし、満期前は1年分少ない、満期は満額', () => {
  const k = 1 + 0.02 * (1 - TAX);
  assert.equal(Calc.grow(jgb(5, 0.02), 1e6, 1, TAX), 1e6);
  near(Calc.grow(jgb(5, 0.02), 1e6, 3, TAX), 1e6 * k ** 2, 1e-6);
  near(Calc.grow(jgb(5, 0.02), 1e6, 5, TAX), 1e6 * k ** 5, 1e-6);
  near(Calc.grow(jgb(5, 0.02), 1e6, 10, TAX), 1e6 * k ** 10, 1e-6);
  near(Calc.grow(jgb(3, 0.02), 1e6, 10, TAX), 1e6 * k ** 9, 1e-6);
});
test('投資信託：分位点・確率が乱数シミュレーションと合う', () => {
  let s = 42;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) + 0.5) / 2 ** 32;
  const s2 = Math.log(1 + (0.2 / 1.05) ** 2), m = Math.log(1.05) - s2 / 2;
  const N = 100000, out = [];
  let sum1 = 0;
  for (let i = 0; i < N; i++) {
    let v = 1;
    for (let y = 0; y < 5; y++) {
      const r = Math.exp(m + Math.sqrt(s2) * Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * rnd()));
      if (y === 0) sum1 += r;
      v *= r * 0.999;
    }
    out.push(v);
  }
  out.sort((a, b) => a - b);
  const f = Calc.fund(FUND, 1, 5, TAX, true);
  near(sum1 / N, 1.05, 0.004); // 1年の算術平均が前提どおり
  near(f.low / out[N * 0.1], 1, 0.015);
  near(f.mid / out[N * 0.5], 1, 0.015);
  near(f.high / out[N * 0.9], 1, 0.015);
  near(f.loss, out.filter((v) => v < 1).length / N, 0.01);
});
test('NISAなしは利益だけに課税し、損のときは変わらない', () => {
  const a = Calc.fund(FUND, 1e6, 5, TAX, true), b = Calc.fund(FUND, 1e6, 5, TAX, false);
  near(b.high - 1e6, (a.high - 1e6) * (1 - TAX), 1e-6);
  assert.ok(a.low < 1e6);
  assert.equal(b.low, a.low);
  assert.equal(b.loss, a.loss);
});
test('複利で与えた前提：真ん中が複利どおり、1年の標準偏差が sd、算術平均は約20.9%', () => {
  const p = { id: 'c', kind: 'fund', compound: 0.1, sd: 0.55, fee: 0 };
  near(Calc.fund(p, 1, 10, TAX, true).mid, 1.1 ** 10, 1e-9);
  const f = Calc.fund(p, 1, 1, TAX, true);
  const s = Math.log(f.high / f.mid) / 1.2815515655446;
  const mean = 1.1 * Math.exp(s * s / 2);
  near(mean, 1.209, 0.0005);
  near(mean * Math.sqrt(Math.exp(s * s) - 1), 0.55, 1e-9);
});
test('NISAを選んでも暗号資産には税がかかる', () => {
  const at = (nisa) => Calc.run(data, { amount: 1e6, inflation: 0.02, nisa }, 5);
  assert.deepEqual(at(true)[8].high, at(false)[8].high);
  assert.notDeepEqual(at(true)[7].high, at(false)[7].high);
});
test('主要な組み合わせで NaN・大小の逆転がない', () => {
  for (const amount of [1e5, 1e6, 5e6, 1e8]) for (const n of [1, 3, 5, 10]) for (const nisa of [true, false]) for (const { rate } of data.inflation.options) {
    const rs = Calc.run(data, { amount, inflation: rate, nisa }, n);
    assert.equal(rs.length, 9);
    for (const r of rs) {
      for (const x of [r.low, r.mid, r.high].filter(Boolean)) for (const v of Object.values(x)) assert.ok(Number.isSafeInteger(v));
      if (r.p.kind === 'fund') assert.ok(r.low.nominal < r.mid.nominal && r.mid.nominal < r.high.nominal && r.loss > 0 && r.loss < 1);
      else assert.ok(r.mid.gain >= 0);
    }
  }
});
test('data.json：前提に値と出典・取得日がそろっている', () => {
  assert.deepEqual(data.products.map((p) => p.id), ['bank', 'net', 'time', 'jgb3', 'jgb5', 'jgb10', 'balance', 'world', 'crypto']);
  for (const p of data.products) {
    for (const k of p.kind === 'fund' ? [p.id === 'crypto' ? 'compound' : 'mean', 'sd', 'fee'] : ['rate']) assert.equal(typeof p[k], 'number', `${p.id}.${k}`);
    assert.ok(p.basis, p.id);
    for (const s of p.sources) assert.ok(data.sources[s], s);
  }
  for (const [k, s] of Object.entries(data.sources)) {
    assert.match(s.url, /^https:\/\//);
    assert.match(s.retrievedAt ?? '', /^\d{4}-\d\d-\d\d$/, k);
  }
});
test('勧める言葉・順位の言葉・個別の名前が画面とデータにない', () => {
  const ng = /おすすめ|オススメ|お勧め|一番|いちばん|買うべき|最適|ベスト|ランキング|三菱|三井|みずほ|りそな|ゆうちょ|楽天|ソニー|あおぞら|東京スター|eMAXIS|オルカン|ビットコイン|イーサ|モルガン/;
  assert.doesNotMatch(html, ng);
  assert.doesNotMatch(JSON.stringify(data), ng);
});
