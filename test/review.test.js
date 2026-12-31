import test from 'node:test';
import assert from 'node:assert/strict';
import { createCustomState, createGame, getLegalActions, applyAction } from '../src/engine.js';

const play = (s, cardId) => applyAction(s, { type: 'play', cardId }).state;

test('자뻑은 피 값이 아니라 카드 2장을 가져온다', () => {
  const s = createCustomState({
    hands: [['1-pi-1', '5-pi-1'], ['6-pi-1']],
    captured: [[], ['11-ssangpi', '12-ssangpi', 'bonus-threepi']],
    table: [{ month: 1, cards: ['1-gwang', '1-tti', '1-pi-2'], ppukOwner: 0 }, '7-pi-1'],
    deck: ['8-pi-1'],
  });
  const n = play(s, '1-pi-1');
  assert.deepEqual(n.players[1].captured, ['bonus-threepi']);
});

test('고를 한 쪽이 점수를 더 못 내고 패가 떨어지면 나가리, 다음 판 2배', () => {
  const s = createCustomState({
    hands: [['5-pi-1'], []],
    players: [{ goCount: 1, lastGoScore: 7 }, {}],
    table: ['7-pi-1'],
    deck: ['8-pi-1'],
    stakeMultiplier: 2,
  });
  const n = play(s, '5-pi-1');
  assert.equal(n.result.reason, 'nagari');
  assert.equal(n.result.nextStakeMultiplier, 4);
});

test('무작위 2만 판: 같은 달 바닥 더미는 하나, 승패 금액 일관', () => {
  const reasons = {};
  for (let seed = 1; seed <= 20000; seed += 1) {
    let s = createGame({ seed, firstPlayer: seed % 2 });
    let r = seed;
    for (let i = 0; s.phase !== 'ended'; i += 1) {
      assert.ok(i < 200, `끝나지 않음 seed=${seed}`);
      const a = getLegalActions(s);
      assert.ok(a.length, `행동 없음 seed=${seed}`);
      r = (r * 48271) % 2147483647;
      s = applyAction(s, a[r % a.length]).state;
      const months = s.table.map((p) => p.month);
      assert.equal(new Set(months).size, months.length);
      assert.ok(s.table.every((p) => p.cards.length >= 1 && p.cards.length <= 3));
    }
    const res = s.result;
    reasons[res.reason] = (reasons[res.reason] || 0) + 1;
    assert.equal(res.money, res.finalScore * 100);
    if (res.reason === 'stop') assert.ok(res.baseScore >= 7, `7점 미만 승리 seed=${seed}`);
  }
  console.log(reasons);
});
