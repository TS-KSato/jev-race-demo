import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { scoreRace } from '../src/score.js';
import { parseResult } from '../src/parse/result.js';
import { scoreHtml, strataHtml } from '../src/scoreview.js';

/* 架空の結果（result_a.txt、7頭の出馬表 → 最頻区分は中団）に、架空の STEP4 の答えを当てる */
const result = parseResult(readFileSync(new URL('./fixtures/result_a.txt', import.meta.url), 'utf8'));
const ZK = ['front', 'forward', 'mid', 'rear'];
const sel = key => ({ kind: 'select', choice: key, level: 'high', confidence: 0.9, probabilities: ZK.map(k => ({ key: k, label: k, probability: k === key ? 0.7 : 0.1 })) });
// 実際（first/last）：1 中団/中団 2 先頭/先頭 4 好位/後方 5 中団/好位 6 後方/後方 7 後方/中団
const PRED = { 1: ['mid', 'rear'], 2: ['front', 'front'], 4: ['forward', 'rear'], 5: ['forward', 'forward'], 6: ['rear', 'mid'], 7: ['mid', 'mid'] };
const stage4 = pred => ({ contract: 'horse-position@3', results: Object.entries(pred).map(([n, [f, l]]) => ({ num: +n, name: `馬${n}`, status: 'ok', firstCorner: sel(f), lastCorner: sel(l) })) });
const entry = () => ({ race: { date: '2031-11-02', venue: '東京', raceNo: 11, distance: 1600, surface: '芝' }, horses: [1, 2, 3, 4, 5, 6, 7].map(n => ({ num: n, name: `馬${n}`, past: [] })) });
const go = (pred = PRED) => scoreRace({ entry: entry(), stage3: null, stage4: stage4(pred), result });
const Z = (items, jev, largest) => ({ items, jev_correct: jev, always_largest_correct: largest });

test('(a) 4区分すべてに項目がある：手計算と一致する', () => {
  const r = go();
  assert.equal(r.schema, 'scoring@4');
  assert.equal(r.baselines.always_largest.zone, 'mid');
  // 先頭：2f○ 2l○（実際 先頭・先頭）／好位：4f○ 5f× 5l○（好位・中団・好位）／中団：1f○ 6l× 7f× 7l○（中団・後方・後方・中団）／後方：1l× 4l○ 6f○（中団・後方・後方）
  assert.deepStrictEqual(r.strata.by_predicted_zone, { front: Z(2, 2, 0), forward: Z(3, 2, 1), mid: Z(4, 2, 2), rear: Z(3, 2, 1) });
  const tot = Object.values(r.strata.by_predicted_zone).reduce((a, g) => a + g.items, 0);
  assert.equal(tot, r.summary.total.scored);
  assert.ok(r.strata.definitions.predicted_zone.startsWith('Jev が答えた区分'));
});

test('(b) 項目が0の区分もキーを残し、すべて0', () => {
  const r = go({ ...PRED, 2: ['forward', 'forward'] });
  assert.deepStrictEqual(Object.keys(r.strata.by_predicted_zone), ZK);
  assert.deepStrictEqual(r.strata.by_predicted_zone.front, Z(0, 0, 0));
  assert.ok(scoreHtml(r, { result }).includes('<td>先頭 <span class="muted">参考値</span></td><td>0</td><td>—（採点なし）</td>'));
});

test('(c) first_corner と last_corner を合算する', () => {
  const r = go(), B = r.strata.by_predicted_zone;
  for (const k of ZK) {
    const items = ['first_corner', 'last_corner'].flatMap(c => r.horses.map(h => h[c])).filter(it => it.status === 'scored' && it.predicted === k);
    assert.equal(B[k].items, items.length, k);
    assert.equal(B[k].jev_correct, items.filter(it => it.correct).length, k);
    assert.equal(B[k].always_largest_correct, items.filter(it => it.actual === r.baselines.always_largest.zone).length, k);
  }
  // 中団は first 2件（1番・7番）＋ last 2件（6番・7番）
  assert.equal(B.mid.items, 4);
});

test('(d) scoring@2・@3 相当の入力（by_predicted_zone なし）でも表示が壊れず、「—」になる', () => {
  const r = go();
  const v3 = { ...structuredClone(r), schema: 'scoring@3' }; delete v3.strata.by_predicted_zone;
  const v2 = { ...structuredClone(v3), schema: 'scoring@2' }; delete v2.strata.by_last_run_corner_count;
  for (const v of [v3, v2]) {
    const h = scoreHtml(v, { result });
    assert.ok(h.includes('Jev が答えた区分別'));
    assert.ok(h.includes('<tr><td>先頭</td><td>—</td><td>—</td><td>—</td></tr>'));
    const part = h.slice(h.indexOf('Jev が答えた区分別'), h.indexOf('</table>', h.indexOf('Jev が答えた区分別')));
    assert.ok(!part.includes('参考値'));
  }
  assert.equal(strataHtml({ strata: null }), '');
});

test('項目数が10以上の行には「参考値」を付けない', () => {
  const r = go();
  r.strata.by_predicted_zone.mid = Z(12, 6, 6);
  const h = strataHtml(r);
  assert.ok(h.includes('<td>中団</td><td>12</td>'));
  assert.ok(h.includes('<td>好位 <span class="muted">参考値</span></td><td>3</td>'));
});
