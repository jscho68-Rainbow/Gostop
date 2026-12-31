import test from 'node:test';
import assert from 'node:assert/strict';

import {
  ALL_CARD_IDS,
  collectAllCardIdsInState,
  getCard,
  getDeckIds,
  getRemainingCards,
} from '../src/cards.js';
import {
  DEFAULT_RULES,
  PRESETS,
  RULE_OPTIONS,
  getPresetById,
  getPresetRules,
  normalizeRules,
} from '../src/rules.js';
import { calculateSettlement, evaluateCapturedScore, getBestBaseScore } from '../src/scoring.js';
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

test('rules.js: DEFAULT_RULES, normalizeRules, RULE_OPTIONS, PRESETS', () => {
  const d2 = DEFAULT_RULES(2);
  const d3 = DEFAULT_RULES(3);

  assert.equal(d2.winScore, 7);
  assert.equal(d2.pibakMax, 7);
  assert.equal(d3.winScore, 3);
  assert.equal(d3.pibakMax, 5);
  assert.equal(d2.bonusCards, 3);
  assert.equal(d2.gukjin, 'auto');
  assert.equal(d2.danScore, 3);
  assert.equal(d2.chongtongScore, 10);
  assert.equal(d2.firstPpukPoints, 0);

  // normalizeRules ignores unknown keys and falls back on invalid values
  const normalized = normalizeRules(
    {
      winScore: 99,
      bonusCards: 1,
      pibakMax: 2,
      gukjin: 'invalid',
      danScore: 5,
      teukpi: true,
      unknownKey: 'foo',
      chongtongScore: 30,
    },
    3,
  );
  assert.equal(normalized.winScore, 3); // 3p default
  assert.equal(normalized.bonusCards, 3); // default
  assert.equal(normalized.pibakMax, 5); // 3p default
  assert.equal(normalized.gukjin, 'auto'); // default
  assert.equal(normalized.chongtongScore, 10); // 30 invalid -> default 10
  assert.equal(normalized.danScore, 5); // valid override
  assert.equal(normalized.teukpi, true); // valid override
  assert.equal('unknownKey' in normalized, false);

  // RULE_OPTIONS covers every key of DEFAULT_RULES
  const optionKeys = RULE_OPTIONS.map((o) => o.key);
  assert.deepEqual(optionKeys.slice().sort(), Object.keys(d2).sort());
  for (const opt of RULE_OPTIONS) {
    assert.equal(typeof opt.key, 'string');
    assert.ok(opt.name.length > 0);
    assert.ok(opt.description.length > 0);
    assert.ok(Array.isArray(opt.choices) && opt.choices.length >= 2);
  }

  // PRESETS structure and overrides
  const expectedPresetIds = [
    'standard',
    'daegu',
    'busan',
    'gyeongsang',
    'geoje',
    'gwangju',
    'jeolla',
    'jeonju',
    'gyeonggi',
    'gangwon',
  ];
  assert.deepEqual(
    PRESETS.map((p) => p.id),
    expectedPresetIds,
  );

  for (const preset of PRESETS) {
    assert.ok(preset.name.length > 0);
    assert.ok(Array.isArray(preset.regions) && preset.regions.length > 0);
    assert.equal(typeof preset.summary, 'string');
    assert.ok(preset.overrides && typeof preset.overrides === 'object');
    assert.ok(Array.isArray(preset.sources) && preset.sources.length > 0);
    for (const src of preset.sources) {
      assert.ok(src.title.length > 0);
      assert.ok(src.url.startsWith('https://'));
    }
    assert.equal(typeof preset.notes, 'string');
    // Every override value must survive normalizeRules unchanged
    const applied = getPresetRules(preset.id, 2);
    for (const [k, v] of Object.entries(preset.overrides)) {
      assert.equal(applied[k], v, `preset ${preset.id} override ${k}`);
    }
  }

  assert.equal(getPresetById('gwangju').overrides.chongtongScore, 20);
  assert.equal(getPresetById('gwangju').overrides.firstPpukPoints, 10);
  assert.ok(getPresetById('busan').notes.includes('8월 새'));
  assert.ok(getPresetById('jeolla').notes.includes('11월'));
});

test('옵션 bonusCards (0, 2, 3, 4, 5) 및 bonus-4/bonus-5 카드 정의', () => {
  assert.equal(getDeckIds(0).length, 48);
  assert.equal(getDeckIds(2).length, 50);
  assert.equal(getDeckIds(3).length, 51);
  assert.equal(getDeckIds(4).length, 52);
  assert.equal(getDeckIds(5).length, 53);

  assert.deepEqual(getDeckIds(3), ALL_CARD_IDS);
  assert.equal(getCard('bonus-4').isBonus, true);
  assert.equal(getCard('bonus-4').piValue, 2);
  assert.equal(getCard('bonus-4').type, 'pi');
  assert.equal(getCard('bonus-5').isBonus, true);
  assert.equal(getCard('bonus-5').piValue, 2);

  for (const count of [0, 2, 3, 4, 5]) {
    const state = createGame({ seed: 100 + count, rules: { bonusCards: count } });
    const allIds = collectAllCardIdsInState(state);
    const expected = getDeckIds(count);
    assert.equal(allIds.length, expected.length);
    assert.deepEqual(allIds.slice().sort(), expected.slice().sort());
  }
});

test('옵션 winScore (3, 5, 7)', () => {
  // 3광(3점) 달성 시 winScore=3이면 goStop, winScore=5이면 계속 진행
  const baseSetup = {
    hands: [['8-gwang', '5-yeol'], ['6-yeol', '7-yeol']],
    table: ['8-pi-1', '10-pi-1'],
    deck: ['2-yeol', '4-yeol'],
    captured: [['1-gwang', '3-gwang'], []],
  };

  const s3 = createCustomState({ ...baseSetup, rules: { winScore: 3 } });
  const r3 = applyAction(s3, { type: 'play', cardId: '8-gwang' });
  assert.equal(r3.state.phase, 'goStop');

  const s5 = createCustomState({ ...baseSetup, rules: { winScore: 5 } });
  const r5 = applyAction(s5, { type: 'play', cardId: '8-gwang' });
  assert.equal(r5.state.phase, 'play');
  assert.equal(r5.state.currentPlayer, 1);

  // 고도리(5점) 달성 시 winScore=5이면 goStop, winScore=7이면 계속 진행
  const godoriSetup = {
    hands: [['8-yeol', '5-yeol'], ['6-yeol', '7-yeol']],
    table: ['8-pi-1', '10-pi-1'],
    deck: ['1-pi-1', '3-pi-1'],
    captured: [['2-yeol', '4-yeol'], []],
  };
  const g5 = createCustomState({ ...godoriSetup, rules: { winScore: 5 } });
  assert.equal(applyAction(g5, { type: 'play', cardId: '8-yeol' }).state.phase, 'goStop');

  const g7 = createCustomState({ ...godoriSetup, rules: { winScore: 7 } });
  assert.equal(applyAction(g7, { type: 'play', cardId: '8-yeol' }).state.phase, 'play');
});

test('옵션 pibakMax (0, 4, 5, 6, 7), gwangbak, meongbak, gobak', () => {
  const winner = makePlayer({
    captured: [
      '1-gwang', '3-gwang', '8-gwang', // 3광 (3점)
      '2-yeol', '4-yeol', '5-yeol', '6-yeol', '7-yeol', '8-yeol', '10-yeol', // 열끗 7장(3점) + 고도리(5점)
      '11-ssangpi', '12-ssangpi', 'bonus-ssangpi-1', 'bonus-ssangpi-2', 'bonus-threepi', // 피 11 (2점)
    ],
  });
  // 패자: 피 5장 (광 0장, 1고)
  const loser = makePlayer({
    captured: ['1-pi-1', '1-pi-2', '2-pi-1', '2-pi-2', '3-pi-1'],
    goCount: 1,
  });

  // pibakMax=0 -> 피박 없음
  const noPibak = calculateSettlement({
    winner: 0,
    loser: 1,
    winnerPlayer: winner,
    loserPlayer: loser,
    rules: { pibakMax: 0, gwangbak: false, meongbak: false, gobak: false },
  });
  assert.equal(noPibak.totalMultiplier, 1);
  assert.equal(noPibak.multipliers.length, 0);

  // pibakMax=4 -> 패자 피 5는 피박 아님; pibakMax=5 -> 피박 2배
  const pibak4 = calculateSettlement({
    winner: 0,
    loser: 1,
    winnerPlayer: winner,
    loserPlayer: loser,
    rules: { pibakMax: 4, gwangbak: false, meongbak: false, gobak: false },
  });
  assert.equal(pibak4.multipliers.some((m) => m.type === 'pibak'), false);

  const pibak5 = calculateSettlement({
    winner: 0,
    loser: 1,
    winnerPlayer: winner,
    loserPlayer: loser,
    rules: { pibakMax: 5, gwangbak: false, meongbak: false, gobak: false },
  });
  assert.equal(pibak5.multipliers.some((m) => m.type === 'pibak'), true);
  assert.equal(pibak5.totalMultiplier, 2);

  // gwangbak / meongbak / gobak 각각 개별 토글 확인
  const onlyGwangbak = calculateSettlement({
    winner: 0,
    loser: 1,
    winnerPlayer: winner,
    loserPlayer: loser,
    rules: { pibakMax: 0, gwangbak: true, meongbak: false, gobak: false },
  });
  assert.deepEqual(onlyGwangbak.multipliers.map((m) => m.type), ['gwangbak']);

  const onlyMeongbak = calculateSettlement({
    winner: 0,
    loser: 1,
    winnerPlayer: winner,
    loserPlayer: loser,
    rules: { pibakMax: 0, gwangbak: false, meongbak: true, gobak: false },
  });
  assert.deepEqual(onlyMeongbak.multipliers.map((m) => m.type), ['meongbak']);

  const onlyGobak = calculateSettlement({
    winner: 0,
    loser: 1,
    winnerPlayer: winner,
    loserPlayer: loser,
    rules: { pibakMax: 0, gwangbak: false, meongbak: false, gobak: true },
  });
  assert.deepEqual(onlyGobak.multipliers.map((m) => m.type), ['gobak']);
});

test('옵션 shake / bomb 허용·불가', () => {
  const sNoShake = createCustomState({
    hands: [['1-gwang', '1-tti', '1-pi-1', '5-yeol'], ['6-yeol', '7-yeol']],
    table: ['3-gwang'],
    deck: ['2-yeol'],
    rules: { shake: false },
  });
  assert.equal(getLegalActions(sNoShake).some((a) => a.shake === true), false);
  assert.throws(() => applyAction(sNoShake, { type: 'play', cardId: '1-gwang', shake: true }));

  const sNoBomb = createCustomState({
    hands: [['1-gwang', '1-tti', '1-pi-1'], ['6-yeol', '7-yeol']],
    table: ['1-pi-2', '3-gwang'],
    deck: ['2-yeol'],
    rules: { bomb: false },
  });
  assert.equal(getLegalActions(sNoBomb).some((a) => a.type === 'bomb'), false);
  assert.throws(() => applyAction(sNoBomb, { type: 'bomb', month: 1 }));
});

test('옵션 jjokSteal / ttadakSteal / sweepSteal: false여도 이벤트는 발생, 피만 안 뺏음', () => {
  // jjokSteal: false
  const sJjok = createCustomState({
    hands: [['1-gwang', '5-yeol'], ['6-yeol', '7-yeol']],
    table: ['3-gwang'],
    deck: ['1-tti'],
    captured: [[], ['2-pi-1']],
    rules: { jjokSteal: false },
  });
  const rJjok = applyAction(sJjok, { type: 'play', cardId: '1-gwang' });
  assert.ok(rJjok.events.some((e) => e.type === 'jjok'));
  assert.deepEqual(rJjok.state.players[1].captured, ['2-pi-1']);

  // ttadakSteal: false
  const sTdadak = createCustomState({
    hands: [['1-gwang', '5-yeol'], ['6-yeol', '7-yeol']],
    table: ['1-tti', '1-pi-1', '3-gwang'],
    deck: ['1-pi-2'],
    captured: [[], ['4-pi-1']],
    rules: { ttadakSteal: false },
  });
  const rTdadak = applyAction(sTdadak, { type: 'play', cardId: '1-gwang' });
  assert.ok(rTdadak.events.some((e) => e.type === 'tdadak'));
  assert.deepEqual(rTdadak.state.players[1].captured, ['4-pi-1']);

  // sweepSteal: false
  const sSweep = createCustomState({
    hands: [['1-gwang', '5-yeol'], ['6-yeol', '7-yeol']],
    table: ['1-tti', '2-yeol'],
    deck: ['2-tti'],
    captured: [[], ['4-pi-1']],
    rules: { sweepSteal: false },
  });
  const rSweep = applyAction(sSweep, { type: 'play', cardId: '1-gwang' });
  assert.ok(rSweep.events.some((e) => e.type === 'ssaksseuri'));
  assert.deepEqual(rSweep.state.players[1].captured, ['4-pi-1']);
});

test('옵션 selfPpukPi (1 vs 2)', () => {
  const s1 = createCustomState({
    hands: [['1-gwang', '5-yeol'], ['6-yeol', '7-yeol']],
    table: [
      { month: 1, cards: ['1-tti', '1-pi-1', '1-pi-2'], bonusCards: [], ppukOwner: 0 },
      { month: 3, cards: ['3-gwang'], bonusCards: [], ppukOwner: null },
    ],
    deck: ['2-yeol'],
    captured: [[], ['4-pi-1', '4-pi-2']],
    rules: { selfPpukPi: 1 },
  });
  const r1 = applyAction(s1, { type: 'play', cardId: '1-gwang' });
  assert.deepEqual(r1.state.players[1].captured, ['4-pi-2']);
});

test('옵션 threePpukWin (true -> winScore 점수 승리, false -> 계속 진행)', () => {
  const base = {
    table: ['1-tti', '3-gwang'],
    deck: ['1-pi-1'],
    players: [
      { hand: ['1-gwang', '5-yeol'], ppukCount: 2 },
      { hand: ['6-yeol', '7-yeol'] },
    ],
  };

  // threePpukWin: true + winScore: 5 -> 즉시 5점 승리
  const sWin = createCustomState({ ...base, rules: { threePpukWin: true, winScore: 5 } });
  const rWin = applyAction(sWin, { type: 'play', cardId: '1-gwang' });
  assert.equal(rWin.state.phase, 'ended');
  assert.equal(rWin.state.result.reason, 'threePpuk');
  assert.equal(rWin.state.result.baseScore, 5);

  // threePpukWin: false -> 3뻑이어도 종료되지 않고 턴 진행
  const sNoWin = createCustomState({ ...base, rules: { threePpukWin: false } });
  const rNoWin = applyAction(sNoWin, { type: 'play', cardId: '1-gwang' });
  assert.equal(rNoWin.state.phase, 'play');
  assert.equal(rNoWin.state.players[0].ppukCount, 3);
  assert.equal(rNoWin.state.currentPlayer, 1);
});

test('옵션 chongtongScore (0 = 없음, 20 = 20점)', () => {
  const p0 = ['2-yeol', '3-gwang', '4-yeol', '5-yeol', '6-yeol', '7-yeol', '8-gwang', '9-yeol', '10-yeol', '11-gwang'];
  const p1 = ['1-gwang', '1-tti', '1-pi-1', '1-pi-2', '3-tti', '4-tti', '5-tti', '6-tti', '7-tti', '8-yeol'];
  const table = ['2-tti', '2-pi-1', '3-pi-1', '4-pi-1', '5-pi-1', '6-pi-1', '7-pi-1', '8-pi-1'];
  const deck = buildFullDeck([...p0, ...p1, ...table]);

  // chongtongScore: 0 -> 즉시 승리하지 않고 정상 play
  const s0 = createGame({ seed: 1, initialDeck: deck, rules: { chongtongScore: 0 } });
  assert.equal(s0.phase, 'play');
  assert.equal(s0.result, null);

  // chongtongScore: 20 -> 즉시 20점 승리
  const s20 = createGame({
    seed: 1,
    stakeMultiplier: 2,
    pointValue: 100,
    initialDeck: deck,
    rules: { chongtongScore: 20 },
  });
  assert.equal(s20.phase, 'ended');
  assert.equal(s20.result.reason, 'chongtong');
  assert.equal(s20.result.baseScore, 20);
  assert.equal(s20.result.finalScore, 40);
  assert.equal(s20.result.money, 4000);
  assert.deepEqual(s20.result.payments, [-4000, 4000]);
});

test('옵션 firstPpukPoints: 첫뻑(1x), 연뻑(2x), 삼연뻑(4x), 상대 첫 턴 첫뻑, 나가리 시 지급', () => {
  const s = createCustomState({
    pointValue: 100,
    hands: [
      ['1-gwang', '2-yeol', '3-gwang'],
      ['4-yeol', '5-yeol', '6-yeol'],
    ],
    table: ['1-tti', '2-tti', '3-tti', '4-tti'],
    deck: ['1-pi-1', '4-pi-1', '2-pi-1', '7-yeol', '3-pi-1', '8-yeol'],
    rules: { firstPpukPoints: 10, threePpukWin: false },
  });

  // P0 Turn 1: 1월 뻑 -> 첫뻑 10점 (+1000 / -1000)
  const r1 = applyAction(s, { type: 'play', cardId: '1-gwang' });
  assert.deepEqual(r1.state.sidePayments, [1000, -1000]);
  assert.ok(
    r1.events.some((e) => e.type === 'reward' && e.kind === 'firstPpuk' && e.player === 0 && e.points === 10),
  );

  // P1 Turn 1: 4월 뻑 -> P1 자기 첫 턴 첫뻑 10점 (net [0, 0])
  const r2 = applyAction(r1.state, { type: 'play', cardId: '4-yeol' });
  assert.deepEqual(r2.state.sidePayments, [0, 0]);
  assert.ok(
    r2.events.some((e) => e.type === 'reward' && e.kind === 'firstPpuk' && e.player === 1 && e.points === 10),
  );

  // P0 Turn 2: 2월 뻑 -> 연뻑 20점 (net [+2000, -2000])
  const r3 = applyAction(r2.state, { type: 'play', cardId: '2-yeol' });
  assert.deepEqual(r3.state.sidePayments, [2000, -2000]);
  assert.ok(
    r3.events.some((e) => e.type === 'reward' && e.kind === 'doublePpuk' && e.player === 0 && e.points === 20),
  );

  // P1 Turn 2: 5-yeol (no ppuk -> streak reset)
  const r4 = applyAction(r3.state, { type: 'play', cardId: '5-yeol' });
  assert.deepEqual(r4.state.sidePayments, [2000, -2000]);
  assert.equal(r4.state.players[1].firstPpukStreak, 0);

  // P0 Turn 3: 3월 뻑 -> 삼연뻑 40점 (net [+6000, -6000])
  const r5 = applyAction(r4.state, { type: 'play', cardId: '3-gwang' });
  assert.deepEqual(r5.state.sidePayments, [6000, -6000]);
  assert.ok(
    r5.events.some((e) => e.type === 'reward' && e.kind === 'triplePpuk' && e.player === 0 && e.points === 40),
  );

  // P1 Turn 3: 6-yeol (no match -> 양쪽 손패 소진 -> 나가리, 그래도 sidePayments 지급!)
  const r6 = applyAction(r5.state, { type: 'play', cardId: '6-yeol' });
  assert.equal(r6.state.phase, 'ended');
  assert.equal(r6.state.result.reason, 'nagari');
  assert.deepEqual(r6.state.result.payments, [6000, -6000]);
});

test('옵션 nagariDouble (false면 다음 판 배수 유지)', () => {
  const s = createCustomState({
    stakeMultiplier: 2,
    hands: [['5-yeol'], ['6-yeol']],
    table: ['3-gwang'],
    deck: ['2-yeol', '4-yeol'],
    rules: { nagariDouble: false },
  });
  const r1 = applyAction(s, { type: 'play', cardId: '5-yeol' });
  const r2 = applyAction(r1.state, { type: 'play', cardId: '6-yeol' });
  assert.equal(r2.state.phase, 'ended');
  assert.equal(r2.state.result.reason, 'nagari');
  assert.equal(r2.state.result.nextStakeMultiplier, 2);
});

test('옵션 gukjin (yeol 고정 / pi 고정 / auto)', () => {
  const captured = [
    '9-yeol',
    '11-ssangpi',
    '12-ssangpi',
    'bonus-threepi',
    '1-pi-1',
    '1-pi-2', // 기본 피 9 + 국진
  ];
  assert.equal(getBestBaseScore(captured, { gukjin: 'yeol' }), 0);
  assert.equal(getBestBaseScore(captured, { gukjin: 'pi' }), 2); // 피 11 -> 2점
  assert.equal(getBestBaseScore(captured, { gukjin: 'auto' }), 2);

  // 국진 pi 고정 시 열끗 5장 못 채움
  const yeolCards = ['2-yeol', '4-yeol', '5-yeol', '6-yeol', '9-yeol'];
  assert.equal(getBestBaseScore(yeolCards, { gukjin: 'yeol' }), 1);
  assert.equal(getBestBaseScore(yeolCards, { gukjin: 'pi' }), 0);
});

test('옵션 choPigSsangpi (5월·7월 열끗 쌍피 자동 계산)', () => {
  // 피 8 + 5-yeol + 7-yeol -> choPigSsangpi=true면 피 12(3점), false면 0점
  const captured = ['5-yeol', '7-yeol', '11-ssangpi', '12-ssangpi', 'bonus-threepi', '1-pi-1'];
  assert.equal(getBestBaseScore(captured, { choPigSsangpi: false }), 0);
  assert.equal(getBestBaseScore(captured, { choPigSsangpi: true }), 3);

  // 패자 피박 회피: 패자 피 4 + 5-yeol + 7-yeol -> 피 8이 되어 피박 면제!
  const winner = makePlayer({
    captured: [
      '1-gwang', '3-gwang', '8-gwang',
      '11-ssangpi', '12-ssangpi', 'bonus-ssangpi-1', 'bonus-ssangpi-2', 'bonus-threepi', '2-pi-1', '2-pi-2',
    ],
  });
  const loser = makePlayer({
    captured: ['11-gwang', '5-yeol', '7-yeol', '3-pi-1', '3-pi-2', '4-pi-1', '4-pi-2'],
  });
  const resOff = calculateSettlement({
    winner: 0,
    loser: 1,
    winnerPlayer: winner,
    loserPlayer: loser,
    rules: { choPigSsangpi: false },
  });
  assert.equal(resOff.multipliers.some((m) => m.type === 'pibak'), true);

  const resOn = calculateSettlement({
    winner: 0,
    loser: 1,
    winnerPlayer: winner,
    loserPlayer: loser,
    rules: { choPigSsangpi: true },
  });
  assert.equal(resOn.multipliers.some((m) => m.type === 'pibak'), false);
  assert.equal(resOn.loserBreakdown.counts.pi, 8);
});

test('옵션 biGodori (8월 새 필수 + 2/4월 중 1장 + 12월 열끗 = 5점)', () => {
  // 8-yeol + 2-yeol + 12-yeol
  assert.equal(evaluateCapturedScore(['8-yeol', '2-yeol', '12-yeol'], 'yeol', { biGodori: false }).godori, 0);
  assert.equal(evaluateCapturedScore(['8-yeol', '2-yeol', '12-yeol'], 'yeol', { biGodori: true }).godori, 5);
  // 8-yeol + 4-yeol + 12-yeol
  assert.equal(evaluateCapturedScore(['8-yeol', '4-yeol', '12-yeol'], 'yeol', { biGodori: true }).godori, 5);
  // 2-yeol + 4-yeol + 12-yeol (8월 새 없음 -> 비고도리 아님!)
  assert.equal(evaluateCapturedScore(['2-yeol', '4-yeol', '12-yeol'], 'yeol', { biGodori: true }).godori, 0);
});

test('옵션 danScore (3점 vs 5점)', () => {
  assert.equal(evaluateCapturedScore(['1-tti', '2-tti', '3-tti'], 'yeol', { danScore: 3 }).hongdan, 3);
  assert.equal(evaluateCapturedScore(['1-tti', '2-tti', '3-tti'], 'yeol', { danScore: 5 }).hongdan, 5);
  assert.equal(evaluateCapturedScore(['4-tti', '5-tti', '7-tti'], 'yeol', { danScore: 5 }).chodan, 5);
  assert.equal(evaluateCapturedScore(['6-tti', '9-tti', '10-tti'], 'yeol', { danScore: 5 }).cheongdan, 5);
});

test('옵션 teukpi (9월 열끗·11월 쌍피·12월 쌍피: +3점 및 최초 완성 시 피 1장 뺏기)', () => {
  assert.equal(
    evaluateCapturedScore(['9-yeol', '11-ssangpi', '12-ssangpi'], 'yeol', { teukpi: false }).teukpi,
    0,
  );
  assert.equal(
    evaluateCapturedScore(['9-yeol', '11-ssangpi', '12-ssangpi'], 'yeol', { teukpi: true }).teukpi,
    3,
  );

  // 플레이 중 최초 완성 시 피 1장 뺏기 + teukpi 이벤트, 이후 다시는 발동 안 함
  const s = createCustomState({
    hands: [['12-ssangpi', '5-yeol'], ['6-yeol', '7-yeol']],
    table: ['12-gwang', '3-gwang'],
    deck: ['2-yeol', '4-yeol'],
    captured: [
      ['9-yeol', '11-ssangpi'],
      ['1-pi-1', '1-pi-2'],
    ],
    rules: { teukpi: true },
  });
  const r1 = applyAction(s, { type: 'play', cardId: '12-ssangpi' });
  assert.ok(r1.events.some((e) => e.type === 'teukpi' && e.player === 0));
  assert.equal(r1.state.players[0].teukpiClaimed, true);
  assert.ok(r1.state.players[0].captured.includes('1-pi-1'));
  assert.deepEqual(r1.state.players[1].captured, ['1-pi-2']);
});

test('옵션 baekhwajeom (한 차례에 광·열끗·띠·피 모두 획득 시 피 1장 뺏기)', () => {
  // 1-gwang으로 1-tti 먹고, 2-yeol 뒤집어 2-pi-1 먹기 -> 한 턴에 광·띠·열끗·피 모두 획득!
  const base = {
    hands: [['1-gwang', '5-yeol'], ['6-yeol', '7-yeol']],
    table: ['1-tti', '2-pi-1', '3-gwang'],
    deck: ['2-yeol'],
    captured: [[], ['4-pi-1']],
  };

  const rOff = applyAction(createCustomState({ ...base, rules: { baekhwajeom: false } }), {
    type: 'play',
    cardId: '1-gwang',
  });
  assert.equal(rOff.events.some((e) => e.type === 'baekhwajeom'), false);
  assert.deepEqual(rOff.state.players[1].captured, ['4-pi-1']);

  const rOn = applyAction(createCustomState({ ...base, rules: { baekhwajeom: true } }), {
    type: 'play',
    cardId: '1-gwang',
  });
  assert.ok(rOn.events.some((e) => e.type === 'baekhwajeom' && e.player === 0));
  assert.deepEqual(rOn.state.players[1].captured, []);
  assert.ok(rOn.state.players[0].captured.includes('4-pi-1'));
});

test('옵션 threePairs (처음 손패 2장×3묶음 이상 -> 승리 시 3배)', () => {
  const p0 = ['1-gwang', '1-tti', '2-yeol', '2-tti', '3-gwang', '3-tti', '4-yeol', '5-yeol', '6-yeol', '7-yeol'];
  const p1 = ['4-tti', '5-tti', '6-tti', '7-tti', '8-gwang', '9-yeol', '10-yeol', '11-gwang', '12-gwang', '12-yeol'];
  const table = ['1-pi-1', '2-pi-1', '3-pi-1', '4-pi-1', '5-pi-1', '6-pi-1', '7-pi-1', '8-pi-1'];
  const deck = buildFullDeck([...p0, ...p1, ...table]);

  const gOn = createGame({ seed: 1, initialDeck: deck, rules: { threePairs: true } });
  assert.equal(gOn.players[0].hasThreePairs, true);
  assert.equal(gOn.players[1].hasThreePairs, false);

  const gOff = createGame({ seed: 1, initialDeck: deck, rules: { threePairs: false } });
  assert.equal(gOff.players[0].hasThreePairs, false);

  // 정산 시 3배 적용 확인
  const w = makePlayer({
    captured: ['1-gwang', '3-gwang', '8-gwang', '1-tti', '2-tti', '3-tti', '4-tti', '5-tti'], // 7점
    hasThreePairs: true,
  });
  const l = makePlayer({ captured: ['11-gwang'] }); // 광박 없음
  const res = calculateSettlement({
    winner: 0,
    loser: 1,
    winnerPlayer: w,
    loserPlayer: l,
    rules: { threePairs: true },
  });
  assert.equal(res.totalMultiplier, 3);
  assert.equal(res.finalScore, 21);
  assert.ok(res.multipliers.some((m) => m.type === 'threePairs' && m.factor === 3));
});

test('옵션 openingPiReward (2인 8장 이상, 3인 7장 이상 -> 시작 시 10점어치 지급)', () => {
  // 2인: P0 손패에 피 8장(보너스 포함) -> 시작 시 +1000 / -1000
  const p0 = [
    '1-pi-1', '1-pi-2', '2-pi-1', '2-pi-2', '3-pi-1', '3-pi-2', '11-ssangpi', 'bonus-ssangpi-1',
    '4-yeol', '5-yeol',
  ];
  const p1 = [
    '1-gwang', '2-yeol', '3-gwang', '4-tti', '5-tti', '6-yeol', '6-tti', '7-yeol', '7-tti', '8-gwang',
  ];
  const table = ['8-yeol', '9-yeol', '9-tti', '10-yeol', '10-tti', '11-gwang', '12-gwang', '12-yeol'];
  const deck2p = buildFullDeck([...p0, ...p1, ...table]);

  const g2 = createGame({ seed: 1, pointValue: 100, initialDeck: deck2p, rules: { openingPiReward: true } });
  assert.deepEqual(g2.sidePayments, [1000, -1000]);
  assert.ok(
    g2.openingEvents.some((e) => e.type === 'reward' && e.kind === 'openingPi' && e.player === 0 && e.points === 10),
  );

  // 3인: P0 손패 7장 모두 피(보너스 포함) -> 다른 2명에게서 10점어치씩 (+2000, -1000, -1000)
  const q0 = ['1-pi-1', '1-pi-2', '2-pi-1', '2-pi-2', '3-pi-1', '11-ssangpi', 'bonus-ssangpi-1'];
  const q1 = ['1-gwang', '2-yeol', '3-gwang', '4-yeol', '5-yeol', '6-yeol', '7-yeol'];
  const q2 = ['1-tti', '2-tti', '3-tti', '4-tti', '5-tti', '6-tti', '7-tti'];
  const table3 = ['8-gwang', '8-yeol', '9-yeol', '10-yeol', '11-gwang', '12-gwang'];
  const deck3p = buildFullDeck([...q0, ...q1, ...q2, ...table3]);

  const g3 = createGame({
    seed: 1,
    players: 3,
    pointValue: 100,
    initialDeck: deck3p,
    rules: { openingPiReward: true },
  });
  assert.deepEqual(g3.sidePayments, [2000, -1000, -1000]);
});

test('옵션 nagariDeclare (고/스톱 때 나가리 선언 가능)', () => {
  const sOff = createCustomState({
    phase: 'goStop',
    hands: [['5-yeol'], ['6-yeol']],
    captured: [
      ['1-gwang', '3-gwang', '8-gwang', '1-tti', '2-tti', '3-tti', '4-tti', '5-tti'],
      [],
    ],
    rules: { nagariDeclare: false },
  });
  assert.deepEqual(getLegalActions(sOff), [{ type: 'go' }, { type: 'stop' }]);
  assert.throws(() => applyAction(sOff, { type: 'nagari' }));

  const sOn = createCustomState({
    phase: 'goStop',
    stakeMultiplier: 2,
    hands: [['5-yeol'], ['6-yeol']],
    captured: [
      ['1-gwang', '3-gwang', '8-gwang', '1-tti', '2-tti', '3-tti', '4-tti', '5-tti'],
      [],
    ],
    sidePayments: [500, -500],
    rules: { nagariDeclare: true },
  });
  assert.deepEqual(getLegalActions(sOn), [{ type: 'go' }, { type: 'stop' }, { type: 'nagari' }]);

  const res = applyAction(sOn, { type: 'nagari' });
  assert.equal(res.state.phase, 'ended');
  assert.equal(res.state.result.reason, 'nagari');
  assert.equal(res.state.result.winner, null);
  assert.equal(res.state.result.declaredBy, 0);
  assert.equal(res.state.result.nextStakeMultiplier, 4);
  assert.deepEqual(res.state.result.payments, [500, -500]);
  assert.ok(res.events.some((e) => e.type === 'nagari' && e.player === 0));
});

test('하위 호환: 규칙 정보 없는 옛 저장 상태도 표준 2인 규칙으로 이어서 진행 가능', () => {
  let modern = null;
  for (let s = 25; s < 500; s += 1) {
    const candidate = createGame({ seed: s, firstPlayer: 0 });
    if (candidate.phase === 'play') {
      modern = candidate;
      break;
    }
  }
  assert.ok(modern);
  // 옛 저장 형식처럼 새 필드 제거
  const legacy = JSON.parse(JSON.stringify(modern));
  delete legacy.rules;
  delete legacy.sidePayments;
  delete legacy.turnCaptured;
  delete legacy.openingEvents;
  for (const p of legacy.players) {
    delete p.turnsTaken;
    delete p.firstPpukStreak;
    delete p.hasThreePairs;
    delete p.teukpiClaimed;
  }

  let state = legacy;
  let steps = 0;
  while (state.phase !== 'ended') {
    steps += 1;
    assert.ok(steps < 200);
    const legal = getLegalActions(state);
    assert.ok(legal.length > 0);
    const view = makeView(state, state.currentPlayer);
    const action = chooseAction(view, 2);
    ({ state } = applyAction(state, action));
  }
  assert.ok(steps > 0);
  assert.equal(state.phase, 'ended');
  assert.equal(state.rules.winScore, 7);
  assert.equal(state.result.payments.length, 2);
  assert.equal(state.result.payments[0] + state.result.payments[1], 0);
});
