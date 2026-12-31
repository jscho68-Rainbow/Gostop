import test from 'node:test';
import assert from 'node:assert/strict';
import { ALL_CARD_IDS, collectAllCardIdsInState, getRemainingCards } from '../src/cards.js';
import { applyAction, createCustomState, createGame, getLegalActions } from '../src/engine.js';

function buildFullDeck(prefix) {
  return [...prefix, ...getRemainingCards(prefix)];
}

test('API: seed 재현성, JSON 직렬화, 입력 상태 불변성, 불법 action 예외', () => {
  const g1 = createGame({ seed: 42, firstPlayer: 1, stakeMultiplier: 2, pointValue: 250 });
  const g2 = createGame({ seed: 42, firstPlayer: 1, stakeMultiplier: 2, pointValue: 250 });
  assert.deepEqual(g1, g2);
  assert.equal(g1.currentPlayer, 1);
  assert.equal(g1.stakeMultiplier, 2);
  assert.equal(g1.pointValue, 250);

  // JSON round-trip
  assert.deepEqual(JSON.parse(JSON.stringify(g1)), g1);

  // 51 cards accounted for
  const all = collectAllCardIdsInState(g1);
  assert.equal(all.length, 51);
  assert.equal(new Set(all).size, 51);

  // Guaranteed non-chongtong game for immutability & illegal-action checks
  const safeDeck = buildFullDeck([
    '1-gwang', '2-yeol', '3-gwang', '4-yeol', '5-yeol', '6-yeol', '7-yeol', '8-gwang', '9-yeol', '10-yeol',
    '1-tti', '2-tti', '3-tti', '4-tti', '5-tti', '6-tti', '7-tti', '8-yeol', '9-tti', '10-tti',
    '1-pi-1', '2-pi-1', '3-pi-1', '4-pi-1', '5-pi-1', '6-pi-1', '7-pi-1', '8-pi-1',
  ]);
  const safe = createGame({ seed: 1, initialDeck: safeDeck });
  assert.equal(safe.phase, 'play');

  const snapshot = JSON.stringify(safe);
  const legal = getLegalActions(safe);
  assert.ok(legal.length > 0);
  const { state: next } = applyAction(safe, legal[0]);
  assert.equal(JSON.stringify(safe), snapshot);
  assert.notDeepEqual(next, safe);

  // Illegal actions throw
  assert.throws(() => applyAction(safe, { type: 'go' }));
  assert.throws(() => applyAction(safe, { type: 'stop' }));
  assert.throws(() => applyAction(safe, { type: 'play', cardId: 'nonexistent' }));
  assert.throws(() => applyAction(safe, { type: 'play', cardId: '1-gwang', shake: true }));
  assert.throws(() => applyAction(safe, { type: 'flip' }));
  assert.throws(() => applyAction(safe, { type: 'bomb', month: 1 }));
});

test('시작: 바닥 보너스패(연속 포함) 선이 가져가고 더미에서 보충, 피 뺏기 없음', () => {
  const p0 = ['1-gwang', '2-yeol', '3-gwang', '4-yeol', '5-yeol', '6-yeol', '7-yeol', '8-gwang', '9-yeol', '10-yeol'];
  const p1 = ['1-tti', '2-tti', '3-tti', '4-tti', '5-tti', '6-tti', '7-tti', '8-yeol', '9-tti', '10-tti'];
  // table has bonus-ssangpi-1; first deck replacement is bonus-ssangpi-2 (consecutive!), second is 11-gwang
  const table = ['1-pi-1', '2-pi-1', '3-pi-1', '4-pi-1', '5-pi-1', '6-pi-1', '7-pi-1', 'bonus-ssangpi-1'];
  const deckPrefix = ['bonus-ssangpi-2', '11-gwang'];
  const initialDeck = buildFullDeck([...p0, ...p1, ...table, ...deckPrefix]);

  const state = createGame({ seed: 1, firstPlayer: 1, initialDeck });
  assert.equal(state.phase, 'play');
  assert.equal(state.currentPlayer, 1);
  assert.deepEqual(state.players[1].captured, ['bonus-ssangpi-1', 'bonus-ssangpi-2']);
  assert.deepEqual(state.players[0].captured, []);
  const tableCards = state.table.flatMap((p) => p.cards);
  assert.equal(tableCards.length, 8);
  assert.ok(tableCards.includes('11-gwang'));
  assert.equal(state.deck.length, 21);
});

test('시작: 바닥에 같은 달 4장이 깔리면 다시 섞어 나눈다', () => {
  const p0 = ['2-yeol', '3-gwang', '4-yeol', '5-yeol', '6-yeol', '7-yeol', '8-gwang', '9-yeol', '10-yeol', '11-gwang'];
  const p1 = ['2-tti', '3-tti', '4-tti', '5-tti', '6-tti', '7-tti', '8-yeol', '9-tti', '10-tti', '12-gwang'];
  // All 4 cards of month 1 on table -> must redeal
  const table = ['1-gwang', '1-tti', '1-pi-1', '1-pi-2', '2-pi-1', '3-pi-1', '4-pi-1', '5-pi-1'];
  const initialDeck = buildFullDeck([...p0, ...p1, ...table]);

  const state = createGame({ seed: 7, initialDeck });
  assert.equal(state.table.some((p) => p.cards.length === 4), false);
  // Hand should differ from original aborted deal
  assert.notDeepEqual(state.players[0].hand, p0);
});

test('시작: 총통(1명 즉시 승리 10점 * stakeMultiplier), 둘 다 총통이면 재분배', () => {
  // Single chongtong for player 1
  const p0 = ['2-yeol', '3-gwang', '4-yeol', '5-yeol', '6-yeol', '7-yeol', '8-gwang', '9-yeol', '10-yeol', '11-gwang'];
  const p1 = ['1-gwang', '1-tti', '1-pi-1', '1-pi-2', '3-tti', '4-tti', '5-tti', '6-tti', '7-tti', '8-yeol'];
  const table = ['2-tti', '2-pi-1', '3-pi-1', '4-pi-1', '5-pi-1', '6-pi-1', '7-pi-1', '8-pi-1'];
  const initialDeck1 = buildFullDeck([...p0, ...p1, ...table]);

  const s1 = createGame({ seed: 1, stakeMultiplier: 2, pointValue: 300, initialDeck: initialDeck1 });
  assert.equal(s1.phase, 'ended');
  assert.equal(s1.result.winner, 1);
  assert.equal(s1.result.reason, 'chongtong');
  assert.equal(s1.result.baseScore, 10);
  assert.equal(s1.result.finalScore, 20);
  assert.equal(s1.result.money, 6000);
  assert.deepEqual(getLegalActions(s1), []);

  // Both chongtong -> redeal
  const p0Both = ['1-gwang', '1-tti', '1-pi-1', '1-pi-2', '5-yeol', '6-yeol', '7-yeol', '8-gwang', '9-yeol', '10-yeol'];
  const p1Both = ['2-yeol', '2-tti', '2-pi-1', '2-pi-2', '5-tti', '6-tti', '7-tti', '8-yeol', '9-tti', '10-tti'];
  const tableBoth = ['3-gwang', '3-tti', '4-yeol', '4-tti', '11-gwang', '11-pi-1', '12-gwang', '12-yeol'];
  const initialDeck2 = buildFullDeck([...p0Both, ...p1Both, ...tableBoth]);

  const s2 = createGame({ seed: 5, initialDeck: initialDeck2 });
  assert.notDeepEqual(s2.players[0].hand, p0Both);
  assert.equal(s2.table.some((p) => p.cards.length === 4), false);
  assert.ok(s2.phase === 'play' || (s2.phase === 'ended' && s2.result.reason === 'chongtong'));
});

test('한 턴: 0장 매치(놓기) 및 쪽(둘 다 먹고 피 1장 뺏기)', () => {
  // 0장 매치: 다른 달 뒤집기 -> 바닥에 놓기
  const s0 = createCustomState({
    hands: [['1-gwang', '5-yeol'], ['6-yeol', '7-yeol']],
    table: ['3-gwang'],
    deck: ['2-yeol'],
  });
  const r0 = applyAction(s0, { type: 'play', cardId: '1-gwang' });
  assert.equal(r0.state.currentPlayer, 1);
  assert.deepEqual(r0.state.players[0].captured, []);
  assert.deepEqual(
    r0.state.table.map((p) => p.month),
    [1, 2, 3],
  );

  // 쪽: 바닥에 1월 없음, 1-gwang 내고 1-tti 뒤집음 -> 둘 다 먹고 피 1장 뺏기
  const sJjok = createCustomState({
    hands: [['1-gwang', '5-yeol'], ['6-yeol', '7-yeol']],
    table: ['3-gwang'], // 싹쓸이 방지용
    deck: ['1-tti'],
    captured: [[], ['2-pi-1', '11-ssangpi']],
  });
  const rJjok = applyAction(sJjok, { type: 'play', cardId: '1-gwang' });
  assert.deepEqual(rJjok.state.players[0].captured, ['1-gwang', '1-tti', '2-pi-1']);
  assert.deepEqual(rJjok.state.players[1].captured, ['11-ssangpi']);
  assert.ok(rJjok.events.some((e) => e.type === 'jjok'));
});

test('한 턴: 1장 매치(짝 먹기) 및 뻑(3장 바닥 + 뻑 주인 기록)', () => {
  // 1장 매치 + 다른 달 뒤집기
  const s1 = createCustomState({
    hands: [['1-gwang', '5-yeol'], ['6-yeol', '7-yeol']],
    table: ['1-tti', '3-gwang'],
    deck: ['2-yeol'],
  });
  const r1 = applyAction(s1, { type: 'play', cardId: '1-gwang' });
  assert.deepEqual(r1.state.players[0].captured, ['1-gwang', '1-tti']);
  assert.deepEqual(r1.state.table.map((p) => p.month), [2, 3]);

  // 뻑: 1장 매치 + 같은 달 뒤집기
  const sPpuk = createCustomState({
    hands: [['1-gwang', '5-yeol'], ['6-yeol', '7-yeol']],
    table: ['1-tti', '3-gwang'],
    deck: ['1-pi-1'],
  });
  const rPpuk = applyAction(sPpuk, { type: 'play', cardId: '1-gwang' });
  assert.deepEqual(rPpuk.state.players[0].captured, []);
  assert.equal(rPpuk.state.players[0].ppukCount, 1);
  const m1Pile = rPpuk.state.table.find((p) => p.month === 1);
  assert.deepEqual(m1Pile.cards, ['1-tti', '1-gwang', '1-pi-1']);
  assert.equal(m1Pile.ppukOwner, 0);
  assert.ok(rPpuk.events.some((e) => e.type === 'ppuk'));
});

test('한 턴: 2장 매치 chooseMatch(낸 패, 뒤집은 패 모두) 및 따닥(선택 없이 4장 먹고 피 1장)', () => {
  // 낸 패와 뒤집은 패 모두 바닥 2장 -> chooseMatch 2회 연속
  const sDoubleChoice = createCustomState({
    hands: [['1-gwang', '5-yeol'], ['6-yeol', '7-yeol']],
    table: ['1-tti', '1-pi-1', '2-yeol', '2-pi-1'],
    deck: ['2-tti'],
  });
  const r1 = applyAction(sDoubleChoice, { type: 'play', cardId: '1-gwang' });
  assert.equal(r1.state.phase, 'chooseMatch');
  assert.deepEqual(getLegalActions(r1.state), [
    { type: 'chooseMatch', cardId: '1-tti' },
    { type: 'chooseMatch', cardId: '1-pi-1' },
  ]);
  // 잘못된 선택은 예외
  assert.throws(() => applyAction(r1.state, { type: 'chooseMatch', cardId: '2-yeol' }));

  const r2 = applyAction(r1.state, { type: 'chooseMatch', cardId: '1-tti' });
  assert.equal(r2.state.phase, 'chooseMatch');
  assert.deepEqual(getLegalActions(r2.state), [
    { type: 'chooseMatch', cardId: '2-yeol' },
    { type: 'chooseMatch', cardId: '2-pi-1' },
  ]);

  const r3 = applyAction(r2.state, { type: 'chooseMatch', cardId: '2-yeol' });
  assert.equal(r3.state.phase, 'play');
  assert.equal(r3.state.currentPlayer, 1);
  assert.deepEqual(r3.state.players[0].captured, ['1-gwang', '1-tti', '2-tti', '2-yeol']);
  assert.deepEqual(r3.state.table.flatMap((p) => p.cards), ['1-pi-1', '2-pi-1']);

  // 따닥: 2장 매치 + 같은 달 뒤집기 -> chooseMatch 없이 4장 먹고 피 1장 뺏기
  const sTdadak = createCustomState({
    hands: [['1-gwang', '5-yeol'], ['6-yeol', '7-yeol']],
    table: ['1-tti', '1-pi-1', '3-gwang'],
    deck: ['1-pi-2'],
    captured: [[], ['4-pi-1']],
  });
  const rTdadak = applyAction(sTdadak, { type: 'play', cardId: '1-gwang' });
  assert.equal(rTdadak.state.phase, 'play');
  assert.deepEqual(rTdadak.state.players[0].captured, ['1-gwang', '1-pi-2', '1-tti', '1-pi-1', '4-pi-1']);
  assert.deepEqual(rTdadak.state.players[1].captured, []);
  assert.ok(rTdadak.events.some((e) => e.type === 'tdadak'));
});

test('한 턴: 3장 매치(처음 3장/남뻑 피 1장, 자뻑 피 2장) - 낸 패 & 뒤집은 패', () => {
  // 처음부터 3장 (ppukOwner: null) -> 피 1장 뺏기
  const sInit3 = createCustomState({
    hands: [['1-gwang', '5-yeol'], ['6-yeol', '7-yeol']],
    table: ['1-tti', '1-pi-1', '1-pi-2', '3-gwang'],
    deck: ['2-yeol'],
    captured: [[], ['4-pi-1', '4-pi-2']],
  });
  const rInit3 = applyAction(sInit3, { type: 'play', cardId: '1-gwang' });
  assert.equal(rInit3.state.players[0].captured.length, 5); // 4 + 1 stolen
  assert.deepEqual(rInit3.state.players[1].captured, ['4-pi-2']);

  // 자뻑 먹기(낸 패로) -> 피 2장 뺏기
  const sSelfPpuk = createCustomState({
    hands: [['1-gwang', '5-yeol'], ['6-yeol', '7-yeol']],
    table: [
      { month: 1, cards: ['1-tti', '1-pi-1', '1-pi-2'], bonusCards: [], ppukOwner: 0 },
      { month: 3, cards: ['3-gwang'], bonusCards: [], ppukOwner: null },
    ],
    deck: ['2-yeol'],
    captured: [[], ['4-pi-1', '4-pi-2', '5-pi-1']],
  });
  const rSelf = applyAction(sSelfPpuk, { type: 'play', cardId: '1-gwang' });
  assert.equal(rSelf.state.players[0].captured.length, 6); // 4 + 2 stolen
  assert.deepEqual(rSelf.state.players[1].captured, ['5-pi-1']);

  // 뒤집은 패로 자뻑 먹기 -> 피 2장 뺏기
  const sFlipSelfPpuk = createCustomState({
    hands: [['2-yeol', '5-yeol'], ['6-yeol', '7-yeol']],
    table: [
      { month: 1, cards: ['1-tti', '1-pi-1', '1-pi-2'], bonusCards: [], ppukOwner: 0 },
    ],
    deck: ['1-gwang'],
    captured: [[], ['4-pi-1', '4-pi-2']],
  });
  const rFlipSelf = applyAction(sFlipSelfPpuk, { type: 'play', cardId: '2-yeol' });
  assert.equal(rFlipSelf.state.players[0].captured.length, 6); // 4 + 2 stolen
  assert.deepEqual(rFlipSelf.state.players[1].captured, []);
});

test('싹쓸이 및 마지막 턴 피 뺏기 면제(쪽·따닥·싹쓸이·뻑더미 먹기)', () => {
  // 일반 턴 싹쓸이 -> 피 1장 뺏기
  const sSweep = createCustomState({
    hands: [['1-gwang', '5-yeol'], ['6-yeol', '7-yeol']],
    table: ['1-tti', '2-yeol'],
    deck: ['2-tti'],
    captured: [[], ['4-pi-1']],
  });
  const rSweep = applyAction(sSweep, { type: 'play', cardId: '1-gwang' });
  assert.equal(rSweep.state.table.length, 0);
  assert.ok(rSweep.state.players[0].captured.includes('4-pi-1'));
  assert.ok(rSweep.events.some((e) => e.type === 'ssaksseuri'));

  // 마지막 턴 쪽 + 싹쓸이 -> 패는 먹지만 피 뺏기 없음
  const sLastJjok = createCustomState({
    hands: [['1-gwang'], ['6-yeol']],
    table: [],
    deck: ['1-tti'],
    captured: [[], ['4-pi-1', '4-pi-2']],
  });
  const rLastJjok = applyAction(sLastJjok, { type: 'play', cardId: '1-gwang' });
  assert.deepEqual(rLastJjok.state.players[0].captured, ['1-gwang', '1-tti']);
  assert.deepEqual(rLastJjok.state.players[1].captured, ['4-pi-1', '4-pi-2']);

  // 마지막 턴 따닥 + 싹쓸이 -> 피 뺏기 없음
  const sLastTdadak = createCustomState({
    hands: [['1-gwang'], ['6-yeol']],
    table: ['1-tti', '1-pi-1'],
    deck: ['1-pi-2'],
    captured: [[], ['4-pi-1']],
  });
  const rLastTdadak = applyAction(sLastTdadak, { type: 'play', cardId: '1-gwang' });
  assert.equal(rLastTdadak.state.players[0].captured.length, 4);
  assert.deepEqual(rLastTdadak.state.players[1].captured, ['4-pi-1']);

  // 마지막 턴 자뻑 먹기 -> 피 뺏기 없음
  const sLastPpuk = createCustomState({
    hands: [['1-gwang'], ['6-yeol']],
    table: [{ month: 1, cards: ['1-tti', '1-pi-1', '1-pi-2'], bonusCards: [], ppukOwner: 0 }],
    deck: ['2-yeol'],
    captured: [[], ['4-pi-1', '4-pi-2']],
  });
  const rLastPpuk = applyAction(sLastPpuk, { type: 'play', cardId: '1-gwang' });
  assert.equal(rLastPpuk.state.players[0].captured.length, 4);
  assert.deepEqual(rLastPpuk.state.players[1].captured, ['4-pi-1', '4-pi-2']);
});

test('피 뺏기 우선순위: 홑피 -> 쌍피 -> 쓰리피 -> 없음 (거스름 없음)', () => {
  // 1) 홑피 우선
  const s1 = createCustomState({
    hands: [['1-gwang', '5-yeol'], ['6-yeol', '7-yeol']],
    table: ['3-gwang'],
    deck: ['1-tti'],
    captured: [[], ['bonus-threepi', '11-ssangpi', '2-pi-1']],
  });
  const r1 = applyAction(s1, { type: 'play', cardId: '1-gwang' });
  assert.ok(r1.state.players[0].captured.includes('2-pi-1'));
  assert.deepEqual(r1.state.players[1].captured, ['bonus-threepi', '11-ssangpi']);

  // 2) 홑피 없으면 쌍피 (거스름 없음)
  const s2 = createCustomState({
    hands: [['1-gwang', '5-yeol'], ['6-yeol', '7-yeol']],
    table: ['3-gwang'],
    deck: ['1-tti'],
    captured: [[], ['bonus-threepi', '11-ssangpi']],
  });
  const r2 = applyAction(s2, { type: 'play', cardId: '1-gwang' });
  assert.ok(r2.state.players[0].captured.includes('11-ssangpi'));
  assert.deepEqual(r2.state.players[1].captured, ['bonus-threepi']);

  // 3) 쌍피도 없으면 쓰리피 (거스름 없음)
  const s3 = createCustomState({
    hands: [['1-gwang', '5-yeol'], ['6-yeol', '7-yeol']],
    table: ['3-gwang'],
    deck: ['1-tti'],
    captured: [[], ['bonus-threepi', '9-yeol']], // 국진은 열끗이므로 뺏지 않음
  });
  const r3 = applyAction(s3, { type: 'play', cardId: '1-gwang' });
  assert.ok(r3.state.players[0].captured.includes('bonus-threepi'));
  assert.deepEqual(r3.state.players[1].captured, ['9-yeol']);

  // 4) 피가 없으면 뺏지 않음
  const s4 = createCustomState({
    hands: [['1-gwang', '5-yeol'], ['6-yeol', '7-yeol']],
    table: ['3-gwang'],
    deck: ['1-tti'],
    captured: [[], ['12-gwang', '9-yeol']],
  });
  const r4 = applyAction(s4, { type: 'play', cardId: '1-gwang' });
  assert.deepEqual(r4.state.players[1].captured, ['12-gwang', '9-yeol']);

  // 5) 자뻑은 카드 2장: 상대에게 쌍피 2장이 있으면 둘 다 뺏음
  const s5 = createCustomState({
    hands: [['1-gwang', '5-yeol'], ['6-yeol', '7-yeol']],
    table: [
      { month: 1, cards: ['1-tti', '1-pi-1', '1-pi-2'], bonusCards: [], ppukOwner: 0 },
      { month: 3, cards: ['3-gwang'], bonusCards: [], ppukOwner: null },
    ],
    deck: ['2-yeol'],
    captured: [[], ['11-ssangpi', '12-ssangpi']],
  });
  const r5 = applyAction(s5, { type: 'play', cardId: '1-gwang' });
  assert.deepEqual(r5.state.players[1].captured, []);
});

test('보너스패: 손에서 내기, 더미 연속 뒤집기, 뻑 시 보너스 귀속, 빈 더미 처리', () => {
  // 1) 손에서 내기: 먹고 더미 1장 손으로, 피 1장 뺏기, 턴 유지
  const sHand = createCustomState({
    hands: [['bonus-ssangpi-1', '1-gwang'], ['6-yeol', '7-yeol']],
    table: ['3-gwang'],
    deck: ['2-yeol', '4-yeol'],
    captured: [[], ['5-pi-1']],
  });
  const rHand = applyAction(sHand, { type: 'play', cardId: 'bonus-ssangpi-1' });
  assert.equal(rHand.state.currentPlayer, 0);
  assert.equal(rHand.state.phase, 'play');
  assert.deepEqual(rHand.state.players[0].hand, ['1-gwang', '2-yeol']);
  assert.deepEqual(rHand.state.players[0].captured, ['bonus-ssangpi-1', '5-pi-1']);
  assert.deepEqual(rHand.state.deck, ['4-yeol']);

  // 2) 더미에서 연속 보너스 2장 뒤집기 (뻑 아님) -> 보너스 2장 먹고 피 2장 뺏기
  const sFlipBonus = createCustomState({
    hands: [['1-gwang', '5-yeol'], ['6-yeol', '7-yeol']],
    table: ['1-tti', '3-gwang'],
    deck: ['bonus-ssangpi-1', 'bonus-threepi', '2-yeol'],
    captured: [[], ['4-pi-1', '4-pi-2', '5-pi-1']],
  });
  const rFlipBonus = applyAction(sFlipBonus, { type: 'play', cardId: '1-gwang' });
  assert.ok(rFlipBonus.state.players[0].captured.includes('bonus-ssangpi-1'));
  assert.ok(rFlipBonus.state.players[0].captured.includes('bonus-threepi'));
  assert.deepEqual(rFlipBonus.state.players[1].captured, ['5-pi-1']);

  // 3) 더미에서 보너스 뒤집은 뒤 뻑 -> 보너스는 뻑 더미에 남고 피 뺏기 없음, 나중에 먹는 사람이 획득
  const sBonusPpuk = createCustomState({
    hands: [['1-gwang', '5-yeol'], ['1-pi-2', '7-yeol']],
    table: ['1-tti', '3-gwang'],
    deck: ['bonus-threepi', '1-pi-1', '2-yeol'],
    captured: [[], ['4-pi-1']],
  });
  const rPpuk = applyAction(sBonusPpuk, { type: 'play', cardId: '1-gwang' });
  assert.deepEqual(rPpuk.state.players[0].captured, []);
  assert.deepEqual(rPpuk.state.players[1].captured, ['4-pi-1']);
  const pile1 = rPpuk.state.table.find((p) => p.month === 1);
  assert.deepEqual(pile1.bonusCards, ['bonus-threepi']);

  // 상대(플레이어 1)가 1-pi-2로 뻑 더미 먹으면 bonus-threepi도 함께 획득
  const rEat = applyAction(rPpuk.state, { type: 'play', cardId: '1-pi-2' });
  assert.ok(rEat.state.players[1].captured.includes('bonus-threepi'));
  assert.ok(rEat.state.players[1].captured.includes('1-gwang'));
  assert.equal(rEat.state.table.find((p) => p.month === 1), undefined);

  // 4) 더미가 비었을 때 추가로 뒤집지 않음 (보너스 뒤집은 뒤 더미가 빈 경우)
  const sEmptyAfterBonus = createCustomState({
    hands: [['1-gwang', '5-yeol'], ['6-yeol', '7-yeol']],
    table: ['1-tti', '3-gwang'],
    deck: ['bonus-ssangpi-1'],
    captured: [[], ['4-pi-1']],
  });
  const rEmpty = applyAction(sEmptyAfterBonus, { type: 'play', cardId: '1-gwang' });
  assert.deepEqual(rEmpty.state.deck, []);
  assert.deepEqual(rEmpty.state.players[0].captured, ['1-gwang', '1-tti', 'bonus-ssangpi-1', '4-pi-1']);

  // 5) 더미가 비어있고 마지막 1장이 보너스패일 때 손에서 내면 턴이 정상 종료됨
  const sLastHandBonus = createCustomState({
    hands: [['bonus-ssangpi-1'], ['6-yeol']],
    table: ['3-gwang'],
    deck: [],
    captured: [[], ['4-pi-1']],
  });
  const rLastHandBonus = applyAction(sLastHandBonus, { type: 'play', cardId: 'bonus-ssangpi-1' });
  assert.equal(rLastHandBonus.state.currentPlayer, 1);
  assert.deepEqual(rLastHandBonus.state.players[0].captured, ['bonus-ssangpi-1', '4-pi-1']);
});

test('흔들기와 폭탄, 뒤집기만 하는 턴', () => {
  // 흔들기: 손에 1월 3장, 바닥에 1월 0장 -> shake:true 와 일반 play 모두 합법
  const sShake = createCustomState({
    hands: [['1-gwang', '1-tti', '1-pi-1', '5-yeol'], ['6-yeol', '7-yeol']],
    table: ['3-gwang'],
    deck: ['2-yeol'],
  });
  const legalShake = getLegalActions(sShake);
  assert.ok(legalShake.some((a) => a.type === 'play' && a.cardId === '1-gwang' && a.shake === true));
  assert.ok(legalShake.some((a) => a.type === 'play' && a.cardId === '1-gwang' && !a.shake));

  const rShake = applyAction(sShake, { type: 'play', cardId: '1-gwang', shake: true });
  assert.equal(rShake.state.players[0].shakeCount, 1);
  assert.deepEqual(rShake.state.players[0].shakenMonths, [1]);

  // 바닥에 1월이 있으면 흔들기 불가, 대신 폭탄 가능
  const sBomb = createCustomState({
    hands: [['1-gwang', '1-tti', '1-pi-1'], ['6-yeol', '7-yeol', '8-yeol']],
    table: ['1-pi-2', '3-gwang'],
    deck: ['2-yeol', '4-yeol', '5-yeol'],
    captured: [[], ['9-pi-1']],
  });
  const legalBomb = getLegalActions(sBomb);
  assert.equal(legalBomb.some((a) => a.shake === true), false);
  assert.ok(legalBomb.some((a) => a.type === 'bomb' && a.month === 1));

  const rBomb = applyAction(sBomb, { type: 'bomb', month: 1 });
  assert.equal(rBomb.state.players[0].bombCount, 1);
  assert.equal(rBomb.state.players[0].freeFlipTurns, 2);
  assert.deepEqual(rBomb.state.players[0].hand, []);
  assert.deepEqual(rBomb.state.players[0].captured, ['1-gwang', '1-tti', '1-pi-1', '1-pi-2', '9-pi-1']);

  // 플레이어 1 한 턴 진행 후 다시 플레이어 0 차례 -> 손패가 없으므로 뒤집기 턴을 반드시 사용
  const rP1 = applyAction(rBomb.state, { type: 'play', cardId: '6-yeol' });
  assert.equal(rP1.state.currentPlayer, 0);
  assert.deepEqual(getLegalActions(rP1.state), [{ type: 'flip' }]);

  const rFlip = applyAction(rP1.state, { type: 'flip' });
  assert.equal(rFlip.state.players[0].freeFlipTurns, 1);
  assert.equal(rFlip.state.currentPlayer, 1);

  // 손패가 남아있을 때도 원할 때 뒤집기 턴을 선택할 수 있음
  const sOptionalFlip = createCustomState({
    table: ['3-gwang'],
    deck: ['4-yeol'],
    players: [
      { hand: ['5-yeol'], freeFlipTurns: 1 },
      { hand: ['6-yeol'] },
    ],
  });
  const optLegal = getLegalActions(sOptionalFlip);
  assert.ok(optLegal.some((a) => a.type === 'play' && a.cardId === '5-yeol'));
  assert.ok(optLegal.some((a) => a.type === 'flip'));
  const rOptFlip = applyAction(sOptionalFlip, { type: 'flip' });
  assert.equal(rOptFlip.state.players[0].freeFlipTurns, 0);
  assert.deepEqual(rOptFlip.state.players[0].hand, ['5-yeol']);
});

test('고/스톱: 7점 도달 선택(고/스톱), 고 이후 점수 미상승 시 생략, 마지막 턴 자동 스톱, 나가리, 차례 건너뛰기', () => {
  // 1) 7점 도달 -> goStop -> 스톱 선택 시 즉시 정산 종료 / 고 선택 시 점수 상승 때만 재진입
  const sGoFlow = createCustomState({
    hands: [
      ['8-gwang', '5-yeol', '11-gwang'],
      ['6-yeol', '7-yeol', '12-yeol'],
    ],
    table: ['8-pi-1', '11-pi-1'],
    deck: ['2-yeol', '4-yeol', '10-yeol', '9-pi-1', '12-tti'],
    captured: [
      ['1-gwang', '3-gwang', '1-tti', '2-tti', '3-tti', '4-tti', '5-tti'], // 4점
      ['10-pi-1', '10-pi-2'],
    ],
  });

  // Turn 1 (P0): plays 8-gwang matching 8-pi-1 -> 3광(+3) => 7점 -> goStop!
  const t1 = applyAction(sGoFlow, { type: 'play', cardId: '8-gwang' });
  assert.equal(t1.state.phase, 'goStop');
  assert.deepEqual(getLegalActions(t1.state), [{ type: 'go' }, { type: 'stop' }]);

  // 분기 A: 여기서 스톱을 선택하면 즉시 승리 및 정산(광박 2배 포함)
  const t1Stop = applyAction(t1.state, { type: 'stop' });
  assert.equal(t1Stop.state.phase, 'ended');
  assert.equal(t1Stop.state.result.winner, 0);
  assert.equal(t1Stop.state.result.autoStop, false);
  assert.equal(t1Stop.state.result.baseScore, 7);
  assert.equal(t1Stop.state.result.finalScore, 14); // 광박 2배
  assert.throws(() => applyAction(t1Stop.state, { type: 'go' }));

  // 분기 B: 고를 선택해 계속 진행
  const t1Go = applyAction(t1.state, { type: 'go' });
  assert.equal(t1Go.state.phase, 'play');
  assert.equal(t1Go.state.currentPlayer, 1);
  assert.equal(t1Go.state.players[0].goCount, 1);
  assert.equal(t1Go.state.players[0].lastGoScore, 7);

  // Turn 2 (P1): plays 6-yeol
  const t2 = applyAction(t1Go.state, { type: 'play', cardId: '6-yeol' });
  assert.equal(t2.state.currentPlayer, 0);

  // Turn 3 (P0): plays 5-yeol (no match, flips 10-yeol no match) -> still 7점 (NOT > 7) -> no goStop!
  const t3 = applyAction(t2.state, { type: 'play', cardId: '5-yeol' });
  assert.equal(t3.state.phase, 'play');
  assert.equal(t3.state.currentPlayer, 1);

  // Turn 4 (P1): plays 7-yeol
  const t4 = applyAction(t3.state, { type: 'play', cardId: '7-yeol' });
  assert.equal(t4.state.currentPlayer, 0);

  // Turn 5 (P0, last turn!): plays 11-gwang matching 11-pi-1 -> 4광(4점, total 8 > 7)!
  // Since P0 has no remaining turns after this, must auto-stop without entering goStop!
  const t5 = applyAction(t4.state, { type: 'play', cardId: '11-gwang' });
  assert.equal(t5.state.phase, 'ended');
  assert.equal(t5.state.result.winner, 0);
  assert.equal(t5.state.result.autoStop, true);
  assert.equal(t5.state.result.baseScore, 8);
  assert.equal(t5.state.result.goCount, 1);

  // 2) 나가리: 고를 한 사람이 있어도 양쪽 모두 낼 패 없으면 나가리, nextStakeMultiplier = stakeMultiplier * 2
  const sNagari = createCustomState({
    stakeMultiplier: 2,
    hands: [['5-yeol'], ['6-yeol']],
    table: ['3-gwang'],
    deck: ['2-yeol', '4-yeol'],
    players: [
      { hand: ['5-yeol'], captured: ['1-gwang', '3-tti', '1-tti', '2-tti', '4-tti', '5-tti'], goCount: 1, lastGoScore: 7 },
      { hand: ['6-yeol'], captured: [] },
    ],
  });
  const n1 = applyAction(sNagari, { type: 'play', cardId: '5-yeol' });
  assert.equal(n1.state.phase, 'play');
  const n2 = applyAction(n1.state, { type: 'play', cardId: '6-yeol' });
  assert.equal(n2.state.phase, 'ended');
  assert.equal(n2.state.result.reason, 'nagari');
  assert.equal(n2.state.result.winner, null);
  assert.equal(n2.state.result.nextStakeMultiplier, 4);

  // 3) 한쪽만 낼 것이 없으면 그 사람 차례 건너뛰기
  const sSkip = createCustomState({
    hands: [['1-gwang', '2-yeol'], []],
    table: ['3-gwang'],
    deck: ['4-yeol', '5-yeol'],
  });
  const sk1 = applyAction(sSkip, { type: 'play', cardId: '1-gwang' });
  assert.equal(sk1.state.phase, 'play');
  assert.equal(sk1.state.currentPlayer, 0); // P1 skipped because empty hand & 0 freeFlipTurns
});

test('특수 승리: 3뻑 즉시 승리 (7점 * stakeMultiplier, 고·박·흔들기 배수 없음)', () => {
  const s3Ppuk = createCustomState({
    stakeMultiplier: 2,
    pointValue: 100,
    table: ['1-tti', '3-gwang'],
    deck: ['1-pi-1'],
    players: [
      {
        hand: ['1-gwang', '5-yeol'],
        captured: ['11-gwang'],
        ppukCount: 2,
        goCount: 2,
        shakeCount: 1,
      },
      {
        hand: ['6-yeol', '7-yeol'],
        captured: [],
        goCount: 1,
      },
    ],
  });
  const r = applyAction(s3Ppuk, { type: 'play', cardId: '1-gwang' });
  assert.equal(r.state.phase, 'ended');
  assert.equal(r.state.result.winner, 0);
  assert.equal(r.state.result.reason, 'threePpuk');
  assert.equal(r.state.result.baseScore, 7);
  assert.equal(r.state.result.totalMultiplier, 2);
  assert.equal(r.state.result.finalScore, 14);
  assert.equal(r.state.result.money, 1400);
});
