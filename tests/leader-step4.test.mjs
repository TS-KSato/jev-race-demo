import { test } from 'node:test';
import assert from 'node:assert/strict';
import { consistencyOf } from '../src/score.js';
import { consistencyHtml, leaderStep4Text } from '../src/scoreview.js';

/* 架空の答え（形は記録の stage3・stage4） */
const ZK = ['front', 'forward', 'mid', 'rear'];
const sel = (key, front, level = 'middle') => ({ kind: 'select', selected: key, choice: key, level, confidence: 0.6,
  probabilities: ZK.map(k => ({ key: k, label: k, probability: k === 'front' ? front : k === key ? 0.9 - front : (1 - front - (key === 'front' ? 0 : 0.9 - front)) / (key === 'front' ? 3 : 2) })) });
const lead = key => ({ answers: { lead_horse: { kind: 'select', choice: key, level: 'high', confidence: 0.97,
  probabilities: ['h02', 'h07', 'unclear'].map(k => ({ key: k, label: k, probability: k === key ? 0.8 : 0.1 })) } } });
const stage4 = rs => ({ results: rs });
const NULLS = { step4_front_probability_of_leader: null, step4_leader_first_corner_level: null, step4_leader_first_corner_selected: null };
const pick = c => { const L = c.leader_vs_step4_front; return { step4_front_probability_of_leader: L.step4_front_probability_of_leader, step4_leader_first_corner_level: L.step4_leader_first_corner_level, step4_leader_first_corner_selected: L.step4_leader_first_corner_selected }; };

test('(a) 通常：ハナ予想の馬の STEP4 の先頭確率・level・選択が入る', () => {
  const c = consistencyOf(lead('h07'), stage4([
    { num: 2, status: 'ok', firstCorner: sel('front', 0.7, 'high') },
    { num: 7, status: 'ok', firstCorner: sel('front', 0.62, 'unclear') },
  ]));
  assert.deepStrictEqual(pick(c), { step4_front_probability_of_leader: 0.62, step4_leader_first_corner_level: 'unclear', step4_leader_first_corner_selected: 'front' });
  assert.equal(c.leader_vs_step4_front.conflict, false); // 既存の判定は変わらない
  assert.equal(leaderStep4Text(c.leader_vs_step4_front), 'STEP3のハナ予想 7番（確率 0.80）／STEP4での先頭確率 0.62（判別不能）／STEP4の答え 先頭');
  assert.ok(consistencyHtml(c).includes('STEP4での先頭確率 0.62（判別不能）'));
});

test('(a) 先頭以外を選んだ場合も、先頭の確率と選択をそのまま入れる', () => {
  const c = consistencyOf(lead('h02'), stage4([{ num: 2, status: 'ok', firstCorner: sel('forward', 0.3) }]));
  assert.deepStrictEqual(pick(c), { step4_front_probability_of_leader: 0.3, step4_leader_first_corner_level: 'middle', step4_leader_first_corner_selected: 'forward' });
  assert.equal(c.leader_vs_step4_front.conflict, true);
});

test('(b) ハナ予想なし（特定できない・STEP3 未実行）では3項目とも null', () => {
  const s4 = stage4([{ num: 2, status: 'ok', firstCorner: sel('front', 0.7) }]);
  assert.deepStrictEqual(pick(consistencyOf(lead('unclear'), s4)), NULLS);
  assert.deepStrictEqual(pick(consistencyOf(null, s4)), NULLS);
  assert.equal(leaderStep4Text(consistencyOf(null, s4).leader_vs_step4_front), 'STEP3のハナ予想 —／STEP4での先頭確率 —／STEP4の答え —');
});

test('(c) 対象馬の STEP4 が ok でない（失敗・未実行・結果なし）なら null', () => {
  for (const r of [{ num: 7, status: 'failed', firstCorner: null }, { num: 7, status: 'skipped', firstCorner: null }]) {
    assert.deepStrictEqual(pick(consistencyOf(lead('h07'), stage4([{ num: 2, status: 'ok', firstCorner: sel('front', 0.7) }, r]))), NULLS);
  }
  assert.deepStrictEqual(pick(consistencyOf(lead('h07'), stage4([{ num: 2, status: 'ok', firstCorner: sel('front', 0.7) }]))), NULLS);
  assert.deepStrictEqual(pick(consistencyOf(lead('h07'), null)), NULLS);
});

test('(d) 3項目のない古い記録の consistency でも表示が壊れない', () => {
  const old = { leader_vs_step4_front: { step3_leader: 7, step3_probability: 0.8, step3_level: 'high', step4_front: [2], conflict: true }, step4_front_count: 1 };
  const h = consistencyHtml(old);
  assert.ok(h.includes('STEP3 の想定（7番）と STEP4 の答えが一致しません'));
  assert.ok(h.includes('STEP3のハナ予想 7番（確率 0.80）／STEP4での先頭確率 —／STEP4の答え —'));
  assert.equal(consistencyHtml(null), '');
});
