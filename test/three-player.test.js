import test from 'node:test';
import assert from 'node:assert/strict';

import { collectAllCardIdsInState, createRng, getRemainingCards } from '../src/cards.js';
import { calculateSettlement } from '../src/scoring.js';
import { applyAction, createCustomState, createGame, getLegalActions } from '../src/engine.js';
import { chooseAction, makeView } from '../src/ai.js';

function buildFullDeck(prefix, bonusCards = 3) {
  return [...prefix, ...getRemainingCards(prefix, bonusCards)];
}

function makePlayer(overrides = {}) {
  return {
    hand: [],
    captured: [],
    goCount: 0,
    lastGoScore: 0,
    ppukCount: 0,
    shakeCount: 0,
    shakenMonths: [],
    bombCount: 0,
    freeFlipTurns: 0,
    turnsTaken: 0,
    firstPpukStreak: 0,
    hasThreePairs: false,
    teukpiClaimed: false,
    ...overrides,
  };
}

function collectStringsDeep(value, out = []) {
  if (typeof value === 'string') {
    out.push(value);
  } else if (Array.isArray(value)) {
    for (const item of value) collectStringsDeep(item, out);
  } else if (value && typeof value === 'object') {
    for (const v of Object.values(value)) collectStringsDeep(v, out);
  }
  return out;
}

test('3인 시작: 손패 7장, 바닥 6장, 나머지 더미, 바닥 보너스 선 귀속, 2명 이상 총통 재분배', () => {
  const p0 = ['1-gwang', '2-yeol', '3-gwang', '4-yeol', '5-yeol', '6-yeol', '7-yeol'];
  const p1 = ['1-tti', '2-tti', '3-tti', '4-tti', '5-tti', '6-tti', '7-tti'];
  const p2 = ['8-gwang', '8-yeol', '9-yeol', '9-tti', '10-yeol', '10-tti', '11-gwang'];
  const table = ['1-pi-1', '2-pi-1', '3-pi-1', '4-pi-1', '5-pi-1', 'bonus-ssangpi-1'];
  const deckPrefix = ['6-pi-1'];
  const deck = buildFullDeck([...p0, ...p1, ...p2, ...table, ...deckPrefix]);

  const s = createGame({ seed: 1, players: 3, firstPlayer: 2, initialDeck: deck });
  assert.equal(s.phase, 'play');
  assert.equal(s.players.length, 3);
  assert.equal(s.currentPlayer, 2);
  assert.equal(s.rules.winScore, 3);
  assert.equal(s.rules.pibakMax, 5);
  assert.equal(s.players[0].hand.length, 7);
  assert.equal(s.players[1].hand.length, 7);
  assert.equal(s.players[2].hand.length, 7);
  assert.deepEqual(s.players[2].captured, ['bonus-ssangpi-1']);
  assert.equal(s.table.flatMap((p) => p.cards).length, 6);
  assert.equal(s.deck.length, 23); // 51 - 21 - 6 - 1(bonus refill)
  assert.equal(collectAllCardIdsInState(s).length, 51);

  // 2명 총통 -> 다시 나눈다
  const c0 = ['1-gwang', '1-tti', '1-pi-1', '1-pi-2', '5-yeol', '6-yeol', '7-yeol'];
  const c1 = ['2-yeol', '2-tti', '2-pi-1', '2-pi-2', '5-tti', '6-tti', '7-tti'];
  const c2 = ['3-gwang', '3-tti', '4-yeol', '4-tti', '8-gwang', '9-yeol', '10-yeol'];
  const cTable = ['3-pi-1', '4-pi-1', '8-yeol', '9-tti', '10-tti', '11-gwang'];
  const deckBoth = buildFullDeck([...c0, ...c1, ...c2, ...cTable]);

  const sRedeal = createGame({ seed: 9, players: 3, initialDeck: deckBoth });
  assert.notDeepEqual(sRedeal.players[0].hand, c0);
  assert.equal(collectAllCardIdsInState(sRedeal).length, 51);
});

test('3인 진행: 차례 0 -> 1 -> 2 -> 0, 낼 패 없는 사람 건너뛰기, 모두 없으면 나가리', () => {
  const s = createCustomState({
    hands: [['1-gwang'], ['2-yeol'], ['3-gwang']],
    table: ['10-yeol'],
    deck: ['4-yeol', '5-yeol', '6-yeol'],
  });
  assert.equal(s.currentPlayer, 0);

  const r1 = applyAction(s, { type: 'play', cardId: '1-gwang' });
  assert.equal(r1.state.currentPlayer, 1);

  const r2 = applyAction(r1.state, { type: 'play', cardId: '2-yeol' });
  assert.equal(r2.state.currentPlayer, 2);

  const r3 = applyAction(r2.state, { type: 'play', cardId: '3-gwang' });
  assert.equal(r3.state.phase, 'ended');
  assert.equal(r3.state.result.reason, 'nagari');
  assert.deepEqual(r3.state.result.payments, [0, 0, 0]);

  // P1 손패 없음 -> 0에서 바로 2로 건너뛴다
  const sSkip = createCustomState({
    hands: [['1-gwang', '7-yeol'], [], ['3-gwang']],
    table: ['10-yeol'],
    deck: ['4-yeol', '5-yeol', '6-yeol'],
  });
  const sk1 = applyAction(sSkip, { type: 'play', cardId: '1-gwang' });
  assert.equal(sk1.state.currentPlayer, 2);
  const sk2 = applyAction(sk1.state, { type: 'play', cardId: '3-gwang' });
  assert.equal(sk2.state.currentPlayer, 0);
});

test('3인 피 뺏기: 다른 모든 사람에게서 각각 뺏는다 (쪽 및 자뻑)', () => {
  // 쪽: P0이 P1과 P2 모두에게서 피 1장씩 뺏음
  const sJjok = createCustomState({
    hands: [['1-gwang', '5-yeol'], ['6-yeol'], ['7-yeol']],
    table: ['3-gwang'],
    deck: ['1-tti'],
    captured: [[], ['2-pi-1', '11-ssangpi'], ['4-pi-1', '12-ssangpi']],
  });
  const rJjok = applyAction(sJjok, { type: 'play', cardId: '1-gwang' });
  assert.ok(rJjok.state.players[0].captured.includes('2-pi-1'));
  assert.ok(rJjok.state.players[0].captured.includes('4-pi-1'));
  assert.deepEqual(rJjok.state.players[1].captured, ['11-ssangpi']);
  assert.deepEqual(rJjok.state.players[2].captured, ['12-ssangpi']);
  const steals = rJjok.events.filter((e) => e.type === 'stealPi');
  assert.equal(steals.length, 2);

  // 자뻑 먹기: P0이 P1과 P2 모두에게서 피 2장씩 뺏음
  const sSelf = createCustomState({
    hands: [['1-gwang', '5-yeol'], ['6-yeol'], ['7-yeol']],
    table: [
      { month: 1, cards: ['1-tti', '1-pi-1', '1-pi-2'], bonusCards: [], ppukOwner: 0 },
      { month: 3, cards: ['3-gwang'], bonusCards: [], ppukOwner: null },
    ],
    deck: ['2-yeol'],
    captured: [[], ['4-pi-1', '4-pi-2', '8-pi-1'], ['9-pi-1', '9-pi-2']],
  });
  const rSelf = applyAction(sSelf, { type: 'play', cardId: '1-gwang' });
  assert.deepEqual(rSelf.state.players[1].captured, ['8-pi-1']);
  assert.deepEqual(rSelf.state.players[2].captured, []);
});

test('3인 정산: 패자별 피박(5장 이하, 0장 면제) 및 광박 개별 계산', () => {
  // 승자(P0): 3광(3점) + 피 11(2점) = 5점, 흔들기 1회(×2)
  const winner = makePlayer({
    captured: [
      '1-gwang', '3-gwang', '8-gwang',
      '11-ssangpi', '12-ssangpi', 'bonus-ssangpi-1', 'bonus-ssangpi-2', 'bonus-threepi',
    ],
    shakeCount: 1,
  });
  // 패자 P1: 피 5장(피박 ×2), 광 0장(광박 ×2) -> 5 * 2(shake) * 2(pibak) * 2(gwangbak) = 40점
  const loser1 = makePlayer({
    captured: ['1-pi-1', '1-pi-2', '2-pi-1', '2-pi-2', '3-pi-1'],
  });
  // 패자 P2: 피 6장(피박 아님!), 광 1장(광박 아님!) -> 5 * 2(shake) = 10점
  const loser2 = makePlayer({
    captured: ['11-gwang', '4-pi-1', '4-pi-2', '5-pi-1', '5-pi-2', '6-pi-1', '6-pi-2'],
  });

  const res = calculateSettlement({
    winner: 0,
    players: [winner, loser1, loser2],
    pointValue: 100,
  });

  assert.equal(res.winner, 0);
  assert.equal(res.baseScore, 5);
  assert.equal(res.gobakPayer, null);
  assert.equal(res.breakdown.length, 2);

  const b1 = res.breakdown.find((b) => b.player === 1);
  const b2 = res.breakdown.find((b) => b.player === 2);
  assert.equal(b1.finalScore, 40);
  assert.equal(b1.money, 4000);
  assert.equal(b1.multipliers.some((m) => m.type === 'pibak'), true);
  assert.equal(b1.multipliers.some((m) => m.type === 'gwangbak'), true);

  assert.equal(b2.finalScore, 10);
  assert.equal(b2.money, 1000);
  assert.equal(b2.multipliers.some((m) => m.type === 'pibak'), false);
  assert.equal(b2.multipliers.some((m) => m.type === 'gwangbak'), false);

  assert.deepEqual(res.payments, [5000, -4000, -1000]);
  assert.equal(res.payments.reduce((a, b) => a + b, 0), 0);

  // 패자 피 0장 면제 확인
  const loserZeroPi = makePlayer({ captured: ['12-gwang'] });
  const resZero = calculateSettlement({
    winner: 0,
    players: [winner, loser1, loserZeroPi],
    pointValue: 100,
  });
  const bZero = resZero.breakdown.find((b) => b.player === 2);
  assert.equal(bZero.multipliers.some((m) => m.type === 'pibak'), false);
  assert.equal(bZero.finalScore, 10);
});

test('3인 고박: 1명만 고 했으면 대납(합계 혼자 지불), 2명 모두 고 했으면 고박 없이 각자 지불', () => {
  const winner = makePlayer({
    captured: ['1-gwang', '3-gwang', '8-gwang'], // 3광(3점)
  });
  // P1: 광 0(광박 ×2 -> 6점), 1고
  const loser1 = makePlayer({ captured: ['1-pi-1'], goCount: 1 });
  // P2: 광 1(광박 없음 -> 3점), 0고
  const loser2 = makePlayer({ captured: ['11-gwang'], goCount: 0 });

  // Case 1: P1만 고 -> P1이 P2 몫까지 대납 (600 + 300 = 900), P2는 0
  const resGobak = calculateSettlement({
    winner: 0,
    players: [winner, loser1, loser2],
    pointValue: 100,
  });
  assert.equal(resGobak.gobakPayer, 1);
  assert.deepEqual(resGobak.payments, [900, -900, 0]);
  assert.equal(resGobak.payments.reduce((a, b) => a + b, 0), 0);

  // Case 2: P1과 P2 둘 다 고 -> 고박 없이 각자 지불 (-600, -300)
  const loser2AlsoGo = makePlayer({ captured: ['11-gwang'], goCount: 1 });
  const resBothGo = calculateSettlement({
    winner: 0,
    players: [winner, loser1, loser2AlsoGo],
    pointValue: 100,
  });
  assert.equal(resBothGo.gobakPayer, null);
  assert.deepEqual(resBothGo.payments, [900, -600, -300]);

  // Case 3: gobak: false -> P1만 고여도 대납 없음
  const resNoGobak = calculateSettlement({
    winner: 0,
    players: [winner, loser1, loser2],
    pointValue: 100,
    rules: { gobak: false },
  });
  assert.equal(resNoGobak.gobakPayer, null);
  assert.deepEqual(resNoGobak.payments, [900, -600, -300]);
});

test('3인 첫뻑 보상 + 최종 정산 payments 합산 (합 0)', () => {
  // P0 첫 턴 뻑 -> P1, P2 각각에게 10점(1000냥)씩 받음 (+2000, -1000, -1000)
  // 이어서 P1이 초단(3점) 완성 후 스톱 -> winPayments [-300, +600, -300]
  // 최종 payments = [1700, -400, -1300] (합 0)
  const sExact = createCustomState({
    pointValue: 100,
    hands: [
      ['1-gwang', '5-yeol'],
      ['7-tti', '6-yeol'],
      ['8-yeol', '9-yeol'],
    ],
    table: ['1-tti', '7-pi-1', '10-pi-1'],
    deck: ['1-pi-1', '2-yeol', '3-pi-1'],
    captured: [
      [],
      ['4-tti', '5-tti'],
      [],
    ],
    rules: { firstPpukPoints: 10 },
  });

  // P0 Turn 1: 1월 뻑 -> 첫뻑 10점씩! sidePayments = [+2000, -1000, -1000]
  const r1 = applyAction(sExact, { type: 'play', cardId: '1-gwang' });
  assert.deepEqual(r1.state.sidePayments, [2000, -1000, -1000]);
  assert.ok(
    r1.events.some((e) => e.type === 'reward' && e.kind === 'firstPpuk' && e.player === 0 && e.points === 10),
  );

  // P1 Turn 1: plays 7-tti matching 7-pi-1 -> 초단 3점 -> goStop!
  const r2 = applyAction(r1.state, { type: 'play', cardId: '7-tti' });
  assert.equal(r2.state.phase, 'goStop');
  assert.equal(r2.state.currentPlayer, 1);

  // P1 stops: P0 pays 300, P2 pays 300, P1 gets 600 -> winPayments = [-300, +600, -300]
  // total payments = sidePayments [2000, -1000, -1000] + winPayments [-300, 600, -300] = [1700, -400, -1300]
  const r3 = applyAction(r2.state, { type: 'stop' });
  assert.equal(r3.state.phase, 'ended');
  assert.deepEqual(r3.state.result.winPayments, [-300, 600, -300]);
  assert.deepEqual(r3.state.result.sidePayments, [2000, -1000, -1000]);
  assert.deepEqual(r3.state.result.payments, [1700, -400, -1300]);
  assert.equal(r3.state.result.payments.reduce((a, b) => a + b, 0), 0);
});

test('3인 makeView: opponents 순서, opponent=다음 차례, 다른 사람 손패/더미/seed 비노출', () => {
  let state = null;
  for (let s = 100; s < 500; s += 1) {
    const candidate = createGame({ seed: s, players: 3, firstPlayer: 0 });
    if (candidate.phase === 'play') {
      state = candidate;
      break;
    }
  }
  assert.ok(state);
  for (let i = 0; i < 3; i += 1) {
    const view = makeView(state, i);
    const next1 = (i + 1) % 3;
    const next2 = (i + 2) % 3;

    assert.equal(view.playerIndex, i);
    assert.equal(view.playerCount, 3);
    assert.equal(view.opponents.length, 2);
    assert.equal(view.opponents[0].index, next1);
    assert.equal(view.opponents[1].index, next2);
    assert.equal(view.opponent.index, next1);
    assert.equal('hand' in view.opponent, false);
    assert.equal('deck' in view, false);
    assert.equal('seed' in view, false);

    const strings = new Set(collectStringsDeep(view));
    for (const oppIdx of [next1, next2]) {
      for (const hiddenId of state.players[oppIdx].hand) {
        assert.equal(strings.has(hiddenId), false, `Opponent ${oppIdx} card ${hiddenId} leaked`);
      }
    }
    for (const deckId of state.deck) {
      assert.equal(strings.has(deckId), false, `Deck card ${deckId} leaked`);
    }
  }
});

test('3인 AI 레벨 1~3 합법 수 선택 및 정상 종료', () => {
  for (const level of [1, 2, 3]) {
    for (let i = 0; i < 30; i += 1) {
      let state = createGame({ seed: level * 1000 + i + 1, players: 3, firstPlayer: i % 3 });
      const rng = createRng(level * 5000 + i + 1);
      let steps = 0;
      while (state.phase !== 'ended') {
        steps += 1;
        assert.ok(steps < 200);
        const view = makeView(state, state.currentPlayer);
        const action = chooseAction(view, level, rng);
        ({ state } = applyAction(state, action));
      }
      assert.equal(state.result.payments.length, 3);
      assert.equal(state.result.payments.reduce((a, b) => a + b, 0), 0);
    }
  }
});
