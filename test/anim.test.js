import test from 'node:test';
import assert from 'node:assert/strict';

import { createRng } from '../src/cards.js';
import { applyAction, createGame } from '../src/engine.js';
import { chooseAction, makeView } from '../src/ai.js';
import { getPresetRules } from '../src/rules.js';
import { cardSvg, getBonusInfo } from '../src/ui/art.js';
import {
  CALLOUT_STYLES,
  DEAL_MAX_MS,
  FAST_SPEED_SCALE,
  NORMAL_TURN_MAX_MS,
  SPECIAL_TURN_MAX_MS,
  buildAnimationPlan,
  buildDealPlan,
  getTurnCapMs,
} from '../src/ui/anim.js';

function phaseRank(step) {
  if (
    step.type === 'shake' ||
    step.type === 'playCard' ||
    step.type === 'playBonus' ||
    step.type === 'bomb'
  ) {
    return 1;
  }
  if (step.type === 'callout' && (step.kind === 'shake' || step.kind === 'bomb')) return 1;
  if (step.type === 'matchHold' && (step.source === 'hand' || step.source === 'bomb')) return 2;
  if (step.type === 'flipBonus' || step.type === 'flipCard') return 3;
  if (step.type === 'matchHold' && (step.source === 'flip' || step.source === 'chooseMatch')) {
    return 4;
  }
  if (step.type === 'capture') return 5;
  if (step.type === 'stealPi') return 6;
  if (
    step.type === 'callout' &&
    (step.kind === 'ppuk' ||
      step.kind === 'jjok' ||
      step.kind === 'tdadak' ||
      step.kind === 'ssaksseuri' ||
      step.kind === 'go' ||
      step.kind === 'stop' ||
      step.kind === 'pibak' ||
      step.kind === 'gwangbak' ||
      step.kind === 'chongtong')
  ) {
    return 7;
  }
  if (step.type === 'scoreUpdate') return 8;
  return 99;
}

function stepTag(s) {
  if (s.type === 'callout') return `callout:${s.kind}`;
  if (s.type === 'matchHold') return `matchHold:${s.source}`;
  return s.type;
}

test('buildAnimationPlan orders shake -> play -> hand hold -> flip -> flip hold -> capture -> stealPi -> callout -> scoreUpdate', () => {
  const events = [
    { type: 'shake', player: 0, month: 3 },
    { type: 'playCard', player: 0, cardId: '3-gwang' },
    { type: 'flipBonus', player: 0, cardId: 'bonus-ssangpi-1' },
    { type: 'flipCard', player: 0, cardId: '1-gwang' },
    { type: 'capture', player: 0, month: 3, cards: ['3-gwang', '3-tti'], bonusCards: [] },
    { type: 'capture', player: 0, month: 1, cards: ['1-gwang', '1-pi-1'], bonusCards: [] },
    { type: 'ssaksseuri', player: 0 },
    { type: 'stealPi', reason: 'bonusFlip', from: 1, to: 0, cards: ['5-pi-1'] },
    { type: 'stealPi', reason: 'ssaksseuri', from: 1, to: 0, cards: ['5-pi-2'] },
  ];

  const plan = buildAnimationPlan(events);
  assert.deepEqual(plan.steps.map(stepTag), [
    'shake',
    'playCard',
    'matchHold:hand',
    'flipBonus',
    'flipCard',
    'matchHold:flip',
    'capture',
    'stealPi',
    'stealPi',
    'callout:ssaksseuri',
    'scoreUpdate',
  ]);

  assert.equal(plan.isSpecial, true);
  assert.equal(plan.speed, 'normal');
  assert.ok(plan.totalDurationMs <= SPECIAL_TURN_MAX_MS);
  assert.equal(
    plan.totalDurationMs,
    plan.steps.reduce((sum, s) => sum + s.durationMs, 0),
  );
});

test('normal capturing turns last ~2.0-2.4s, unmatched turns skip hold glow, and chooseMatch highlights chosen cards only', () => {
  const oneCapEvents = [
    { type: 'playCard', player: 0, cardId: '1-gwang' },
    { type: 'flipCard', player: 0, cardId: '4-pi-1' },
    { type: 'capture', player: 0, month: 1, cards: ['1-gwang', '1-pi-1'], bonusCards: [] },
    { type: 'place', player: 0, month: 4, cardId: '4-pi-1' },
  ];

  const oneCapPlan = buildAnimationPlan(oneCapEvents);
  assert.equal(oneCapPlan.isSpecial, false);
  assert.ok(
    oneCapPlan.totalDurationMs >= 2000 && oneCapPlan.totalDurationMs <= NORMAL_TURN_MAX_MS,
    `Expected 1-capture normal turn in 2000..${NORMAL_TURN_MAX_MS}ms, got ${oneCapPlan.totalDurationMs}ms`,
  );
  assert.deepEqual(oneCapPlan.steps.map(stepTag), [
    'playCard',
    'matchHold:hand',
    'flipCard',
    'capture',
    'scoreUpdate',
  ]);
  assert.equal(oneCapPlan.steps[0].matched, true);
  assert.equal(oneCapPlan.steps[2].matched, false);
  assert.deepEqual(oneCapPlan.steps[1].cards, ['1-gwang', '1-pi-1']);

  const twoCapEvents = [
    { type: 'playCard', player: 0, cardId: '1-pi-1' },
    { type: 'flipCard', player: 0, cardId: '2-pi-1' },
    { type: 'capture', player: 0, month: 1, cards: ['1-pi-1', '1-pi-2'], bonusCards: [] },
    { type: 'capture', player: 0, month: 2, cards: ['2-pi-1', '2-pi-2'], bonusCards: [] },
  ];

  const twoCapPlan = buildAnimationPlan(twoCapEvents);
  assert.equal(twoCapPlan.isSpecial, false);
  assert.ok(
    twoCapPlan.totalDurationMs >= 2000 && twoCapPlan.totalDurationMs <= NORMAL_TURN_MAX_MS,
    `Expected 2-capture normal turn in 2000..${NORMAL_TURN_MAX_MS}ms, got ${twoCapPlan.totalDurationMs}ms`,
  );

  // Unmatched turn: cards just land with no hold glow and no capture
  const missEvents = [
    { type: 'playCard', player: 0, cardId: '1-pi-1' },
    { type: 'flipCard', player: 0, cardId: '2-pi-1' },
    { type: 'place', player: 0, month: 1, cardId: '1-pi-1' },
    { type: 'place', player: 0, month: 2, cardId: '2-pi-1' },
  ];

  const missPlan = buildAnimationPlan(missEvents);
  assert.deepEqual(missPlan.steps.map(stepTag), ['playCard', 'flipCard', 'scoreUpdate']);
  assert.equal(missPlan.steps[0].matched, false);
  assert.equal(missPlan.steps[1].matched, false);

  // Resolved chooseMatch: highlights only the chosen floor card + matching card in capture event
  const chooseEvents = [
    { type: 'chooseMatch', player: 0, source: 'hand', cardId: '3-gwang', chosenCardId: '3-tti' },
    { type: 'capture', player: 0, month: 3, cards: ['3-gwang', '3-tti'], bonusCards: [] },
    { type: 'place', player: 0, month: 7, cardId: '7-pi-1' },
  ];

  const choosePlan = buildAnimationPlan(chooseEvents);
  assert.deepEqual(choosePlan.steps.map(stepTag), ['matchHold:chooseMatch', 'capture', 'scoreUpdate']);
  assert.deepEqual(choosePlan.steps[0].cards, ['3-gwang', '3-tti']);
});

test('speed option scales durations by ~0.45x for fast mode and enforces speed-adjusted caps', () => {
  const normalCaptureEvents = [
    { type: 'playCard', player: 0, cardId: '1-gwang' },
    { type: 'flipCard', player: 0, cardId: '4-pi-1' },
    { type: 'capture', player: 0, month: 1, cards: ['1-gwang', '1-pi-1'], bonusCards: [] },
    { type: 'place', player: 0, month: 4, cardId: '4-pi-1' },
  ];

  const normalPlan = buildAnimationPlan(normalCaptureEvents, { speed: 'normal' });
  const fastPlan = buildAnimationPlan(normalCaptureEvents, { speed: 'fast' });

  assert.equal(normalPlan.speed, 'normal');
  assert.equal(fastPlan.speed, 'fast');
  assert.ok(fastPlan.totalDurationMs <= getTurnCapMs(false, 'fast'));

  const ratio = fastPlan.totalDurationMs / normalPlan.totalDurationMs;
  assert.ok(
    Math.abs(ratio - FAST_SPEED_SCALE) < 0.05,
    `Expected fast/normal ratio near ${FAST_SPEED_SCALE}, got ${ratio.toFixed(3)}`,
  );

  // Extreme stacked special events in a single turn
  const extremeEvents = [
    { type: 'bomb', player: 0, month: 5, cards: ['5-yeol', '5-tti', '5-pi-1'] },
    { type: 'flipBonus', player: 0, cardId: 'bonus-ssangpi-1' },
    { type: 'flipBonus', player: 0, cardId: 'bonus-ssangpi-2' },
    { type: 'flipBonus', player: 0, cardId: 'bonus-threepi' },
    { type: 'flipCard', player: 0, cardId: '8-gwang' },
    { type: 'capture', player: 0, month: 5, cards: ['5-yeol', '5-tti', '5-pi-1', '5-pi-2'], bonusCards: [] },
    { type: 'capture', player: 0, month: 8, cards: ['8-gwang', '8-yeol', '8-pi-1', '8-pi-2'], bonusCards: [] },
    { type: 'ssaksseuri', player: 0 },
    { type: 'stealPi', reason: 'bomb', from: 1, to: 0, cards: ['1-pi-1'] },
    { type: 'stealPi', reason: 'selfPpuk', from: 1, to: 0, cards: ['1-pi-2', '2-pi-1'] },
    { type: 'stealPi', reason: 'bonusFlip', from: 1, to: 0, cards: ['2-pi-2'] },
    { type: 'stealPi', reason: 'bonusFlip', from: 1, to: 0, cards: ['3-pi-1'] },
    { type: 'stealPi', reason: 'bonusFlip', from: 1, to: 0, cards: ['3-pi-2'] },
    { type: 'stealPi', reason: 'ssaksseuri', from: 1, to: 0, cards: ['4-pi-1'] },
    { type: 'stop', player: 0, auto: true },
    {
      type: 'gameEnded',
      result: {
        winner: 0,
        loser: 1,
        reason: 'stop',
        multipliers: [
          { type: 'pibak', factor: 2 },
          { type: 'gwangbak', factor: 2 },
        ],
      },
    },
  ];

  const extremeNormal = buildAnimationPlan(extremeEvents, { speed: 'normal' });
  const extremeFast = buildAnimationPlan(extremeEvents, { speed: 'fast' });

  assert.equal(extremeNormal.isSpecial, true);
  assert.ok(extremeNormal.totalDurationMs <= SPECIAL_TURN_MAX_MS);
  assert.ok(extremeFast.totalDurationMs <= getTurnCapMs(true, 'fast'));
  assert.equal(
    extremeFast.totalDurationMs,
    extremeFast.steps.reduce((sum, s) => sum + s.durationMs, 0),
  );
});

test('buildAnimationPlan handles bomb, ppuk, jjok, and tdadak special motions and ordering', () => {
  // Bomb: screenShake on bomb, holds before combined capture, captures precede stealPi
  const bombEvents = [
    { type: 'bomb', player: 0, month: 6, cards: ['6-yeol', '6-tti', '6-pi-1'] },
    { type: 'flipCard', player: 0, cardId: '2-yeol' },
    {
      type: 'capture',
      player: 0,
      month: 6,
      cards: ['6-yeol', '6-tti', '6-pi-1', '6-pi-2'],
      bonusCards: [],
    },
    { type: 'stealPi', reason: 'bomb', from: 1, to: 0, cards: ['4-pi-1'] },
    { type: 'capture', player: 0, month: 2, cards: ['2-yeol', '2-tti'], bonusCards: [] },
    { type: 'ssaksseuri', player: 0 },
    { type: 'stealPi', reason: 'ssaksseuri', from: 1, to: 0, cards: ['4-pi-2'] },
  ];

  const bombPlan = buildAnimationPlan(bombEvents);
  const bombStep = bombPlan.steps.find((s) => s.type === 'bomb');
  assert.ok(bombStep, 'Expected bomb step');
  assert.equal(bombStep.screenShake, true);
  assert.deepEqual(bombPlan.steps.map(stepTag), [
    'bomb',
    'matchHold:bomb',
    'flipCard',
    'matchHold:flip',
    'capture',
    'stealPi',
    'stealPi',
    'callout:ssaksseuri',
    'scoreUpdate',
  ]);

  // Ppuk: hand glows, then flip lands -> wobble callout, no capture
  const ppukEvents = [
    { type: 'playCard', player: 0, cardId: '3-gwang' },
    { type: 'flipCard', player: 0, cardId: '3-pi-1' },
    { type: 'ppuk', player: 0, month: 3, cards: ['3-tti', '3-gwang', '3-pi-1'], bonusCards: [], ppukCount: 1 },
  ];
  const ppukPlan = buildAnimationPlan(ppukEvents);
  assert.deepEqual(ppukPlan.steps.map(stepTag), [
    'playCard',
    'matchHold:hand',
    'flipCard',
    'callout:ppuk',
    'scoreUpdate',
  ]);
  const ppukCallout = ppukPlan.steps.find((s) => s.type === 'callout' && s.kind === 'ppuk');
  assert.equal(ppukCallout.wobble, true);

  // Jjok: hand lands unmatched, flip matches hand -> sparkle hold -> capture -> stealPi -> callout
  const jjokEvents = [
    { type: 'playCard', player: 0, cardId: '7-yeol' },
    { type: 'flipCard', player: 0, cardId: '7-tti' },
    { type: 'jjok', player: 0, month: 7, cards: ['7-yeol', '7-tti'] },
    { type: 'stealPi', reason: 'jjok', from: 1, to: 0, cards: ['1-pi-1'] },
  ];
  const jjokPlan = buildAnimationPlan(jjokEvents);
  assert.deepEqual(jjokPlan.steps.map(stepTag), [
    'playCard',
    'flipCard',
    'matchHold:flip',
    'capture',
    'stealPi',
    'callout:jjok',
    'scoreUpdate',
  ]);
  assert.equal(jjokPlan.steps[0].matched, false);
  assert.equal(jjokPlan.steps[2].specialFx, 'jjok');

  // Tdadak: hand matches 2-card pile, flip matches same month -> sparkle hold -> capture -> stealPi -> callout
  const tdadakEvents = [
    { type: 'playCard', player: 0, cardId: '8-gwang' },
    { type: 'flipCard', player: 0, cardId: '8-yeol' },
    { type: 'tdadak', player: 0, month: 8, cards: ['8-gwang', '8-yeol', '8-pi-1', '8-pi-2'] },
    { type: 'stealPi', reason: 'tdadak', from: 1, to: 0, cards: ['2-pi-1'] },
  ];
  const tdadakPlan = buildAnimationPlan(tdadakEvents);
  assert.deepEqual(tdadakPlan.steps.map(stepTag), [
    'playCard',
    'matchHold:hand',
    'flipCard',
    'matchHold:flip',
    'capture',
    'stealPi',
    'callout:tdadak',
    'scoreUpdate',
  ]);
  assert.equal(tdadakPlan.steps[3].specialFx, 'tdadak');
});

test('buildAnimationPlan emits distinct colored callouts for stop, pibak, and gwangbak', () => {
  const events = [
    { type: 'stop', player: 0, auto: false },
    {
      type: 'gameEnded',
      result: {
        winner: 0,
        loser: 1,
        reason: 'stop',
        multipliers: [
          { type: 'pibak', factor: 2 },
          { type: 'gwangbak', factor: 2 },
        ],
      },
    },
  ];

  const plan = buildAnimationPlan(events);
  const calloutKinds = plan.steps.filter((s) => s.type === 'callout').map((s) => s.kind);
  assert.deepEqual(calloutKinds, ['stop', 'pibak', 'gwangbak']);

  for (const kind of ['ppuk', 'jjok', 'tdadak', 'ssaksseuri', 'shake', 'bomb', 'go', 'stop', 'pibak', 'gwangbak']) {
    assert.ok(CALLOUT_STYLES[kind], `Missing CALLOUT_STYLES entry for ${kind}`);
  }
  assert.notEqual(CALLOUT_STYLES.pibak.colorClass, CALLOUT_STYLES.gwangbak.colorClass);
  assert.ok(plan.totalDurationMs <= SPECIAL_TURN_MAX_MS);
});

test('reducedMotion omits all card movement/flip/hold steps, wobble, and screen shake while preserving callouts', () => {
  const events = [
    { type: 'shake', player: 0, month: 6 },
    { type: 'bomb', player: 0, month: 6, cards: ['6-yeol', '6-tti', '6-pi-1'] },
    { type: 'flipCard', player: 0, cardId: '2-yeol' },
    { type: 'capture', player: 0, month: 6, cards: ['6-yeol', '6-tti', '6-pi-1', '6-pi-2'], bonusCards: [] },
    { type: 'ppuk', player: 0, month: 2, cards: ['2-tti', '2-yeol', '2-pi-1'], bonusCards: [], ppukCount: 1 },
    { type: 'stealPi', reason: 'bomb', from: 1, to: 0, cards: ['4-pi-1'] },
  ];

  const plan = buildAnimationPlan(events, { reducedMotion: true });
  const motionTypes = new Set([
    'shake',
    'playCard',
    'playBonus',
    'bomb',
    'flipCard',
    'flipBonus',
    'matchHold',
    'capture',
    'stealPi',
  ]);

  for (const step of plan.steps) {
    assert.equal(motionTypes.has(step.type), false, `Motion step ${step.type} must be omitted under reducedMotion`);
    assert.notEqual(step.screenShake, true, 'screenShake must be disabled under reducedMotion');
    assert.notEqual(step.wobble, true, 'wobble must be disabled under reducedMotion');
  }

  assert.ok(plan.steps.some((s) => s.type === 'callout' && s.kind === 'shake'));
  assert.ok(plan.steps.some((s) => s.type === 'callout' && s.kind === 'bomb'));
  assert.ok(plan.steps.some((s) => s.type === 'callout' && s.kind === 'ppuk'));
  assert.equal(plan.steps[plan.steps.length - 1].type, 'scoreUpdate');
});

test('buildDealPlan stays within caps for normal/fast speeds and returns empty plan under reducedMotion', () => {
  const normalDeal = buildDealPlan({ reducedMotion: false, speed: 'normal' });
  assert.ok(normalDeal.steps.length > 0);
  assert.ok(normalDeal.totalDurationMs > 0 && normalDeal.totalDurationMs <= DEAL_MAX_MS);

  const fastDeal = buildDealPlan({ reducedMotion: false, speed: 'fast' });
  assert.ok(fastDeal.steps.length > 0);
  assert.ok(fastDeal.totalDurationMs > 0 && fastDeal.totalDurationMs < normalDeal.totalDurationMs);
  assert.ok(fastDeal.totalDurationMs <= Math.round(DEAL_MAX_MS * FAST_SPEED_SCALE));

  const reducedDeal = buildDealPlan({ reducedMotion: true });
  assert.equal(reducedDeal.steps.length, 0);
  assert.equal(reducedDeal.totalDurationMs, 0);
});

test('all turns across 200 simulated real games respect step ordering and duration caps at normal and fast speeds', () => {
  let turnsChecked = 0;

  for (let seed = 1; seed <= 200; seed += 1) {
    let state = createGame({ seed, firstPlayer: seed % 2, stakeMultiplier: 1, pointValue: 100 });
    const rng = createRng(seed * 571 + 19);

    while (state.phase !== 'ended') {
      const p = state.currentPlayer;
      const action = chooseAction(makeView(state, p), 2, rng);
      const res = applyAction(state, action);
      state = res.state;

      const normalPlan = buildAnimationPlan(res.events, { speed: 'normal' });
      const fastPlan = buildAnimationPlan(res.events, { speed: 'fast' });
      turnsChecked += 1;

      for (const plan of [normalPlan, fastPlan]) {
        const cap = getTurnCapMs(plan.isSpecial, plan.speed);
        assert.ok(
          plan.totalDurationMs <= cap,
          `Seed ${seed} (${plan.speed}) exceeded cap ${cap}ms with ${plan.totalDurationMs}ms`,
        );
        assert.equal(
          plan.totalDurationMs,
          plan.steps.reduce((sum, s) => sum + s.durationMs, 0),
        );

        let lastRank = 0;
        for (const step of plan.steps) {
          const rank = phaseRank(step);
          assert.ok(
            rank >= lastRank,
            `Step ordering regressed in seed ${seed} (${plan.speed}): ${JSON.stringify(plan.steps)}`,
          );
          lastRank = rank;
        }
      }

      assert.ok(
        fastPlan.totalDurationMs <= normalPlan.totalDurationMs,
        `Fast plan (${fastPlan.totalDurationMs}ms) exceeded normal plan (${normalPlan.totalDurationMs}ms)`,
      );
    }
  }

  assert.ok(turnsChecked > 1000, `Expected >1000 turns checked, got ${turnsChecked}`);
});

test('buildAnimationPlan handles empty events gracefully', () => {
  const emptyNormal = buildAnimationPlan([]);
  assert.deepEqual(emptyNormal.steps, []);
  assert.equal(emptyNormal.totalDurationMs, 0);
  assert.equal(emptyNormal.isSpecial, false);
  assert.equal(emptyNormal.speed, 'normal');

  const emptyFast = buildAnimationPlan([], { speed: 'fast' });
  assert.deepEqual(emptyFast.steps, []);
  assert.equal(emptyFast.totalDurationMs, 0);
  assert.equal(emptyFast.speed, 'fast');
});

test('slow speed stretches turns beyond normal', () => {
  const events = [{ type: 'playCard', player: 0, cardId: '1-tti' }];
  const slow = buildAnimationPlan(events, { speed: 'slow' });
  const normal = buildAnimationPlan(events, { speed: 'normal' });
  assert.ok(slow.totalDurationMs > normal.totalDurationMs * 1.5);
});

test('buildAnimationPlan handles new events (reward, teukpi, baekhwajeom, nagari) and 3p multi-opponent stealPi', () => {
  for (const kind of ['reward', 'teukpi', 'baekhwajeom', 'nagari']) {
    assert.ok(CALLOUT_STYLES[kind], `Missing CALLOUT_STYLES entry for ${kind}`);
  }

  const events = [
    { type: 'playCard', player: 0, cardId: '12-gwang' },
    { type: 'flipCard', player: 0, cardId: '9-yeol' },
    { type: 'capture', player: 0, month: 12, cards: ['12-gwang', '12-yeol', '12-tti', '12-ssangpi'], bonusCards: [] },
    { type: 'capture', player: 0, month: 9, cards: ['9-yeol', '9-pi-1'], bonusCards: [] },
    { type: 'baekhwajeom', player: 0, cards: ['12-gwang', '12-yeol', '12-tti', '12-ssangpi'] },
    { type: 'stealPi', reason: 'baekhwajeom', from: 1, to: 0, cards: ['1-pi-1'] },
    { type: 'stealPi', reason: 'baekhwajeom', from: 2, to: 0, cards: ['2-pi-1'] },
    { type: 'teukpi', player: 0 },
    { type: 'stealPi', reason: 'teukpi', from: 1, to: 0, cards: ['3-pi-1'] },
    { type: 'stealPi', reason: 'teukpi', from: 2, to: 0, cards: ['4-pi-1'] },
    { type: 'reward', kind: 'firstPpuk', player: 0, points: 10 },
  ];

  const plan = buildAnimationPlan(events, { speed: 'normal', pointValue: 100, playerCount: 3 });
  assert.equal(plan.isSpecial, true);
  assert.ok(plan.totalDurationMs <= SPECIAL_TURN_MAX_MS);
  assert.equal(
    plan.totalDurationMs,
    plan.steps.reduce((sum, s) => sum + s.durationMs, 0),
  );

  const stealSteps = plan.steps.filter((s) => s.type === 'stealPi');
  assert.equal(stealSteps.length, 4);
  assert.deepEqual(
    stealSteps.map((s) => s.from),
    [1, 2, 1, 2],
  );

  const callouts = plan.steps.filter((s) => s.type === 'callout');
  assert.deepEqual(
    callouts.map((c) => c.kind),
    ['baekhwajeom', 'teukpi', 'reward'],
  );
  const rewardStep = callouts.find((c) => c.kind === 'reward');
  assert.ok(rewardStep.text.includes('2,000냥'), `Expected reward text with 2,000냥, got: ${rewardStep.text}`);

  // Nagari event callout
  const nagariPlan = buildAnimationPlan([{ type: 'nagari', player: 2 }], { speed: 'normal' });
  assert.equal(nagariPlan.isSpecial, true);
  assert.ok(nagariPlan.steps.some((s) => s.type === 'callout' && s.kind === 'nagari'));

  // 3p perLoser pibak/gwangbak callouts on gameEnded
  const end3pPlan = buildAnimationPlan([
    { type: 'stop', player: 0, auto: false },
    {
      type: 'gameEnded',
      result: {
        winner: 0,
        loser: null,
        reason: 'stop',
        multipliers: [],
        perLoser: [
          { player: 1, multipliers: [{ type: 'pibak', factor: 2 }] },
          { player: 2, multipliers: [{ type: 'gwangbak', factor: 2 }] },
        ],
      },
    },
  ]);
  assert.deepEqual(
    end3pPlan.steps.filter((s) => s.type === 'callout').map((s) => s.kind),
    ['stop', 'pibak', 'gwangbak'],
  );
});

test('buildDealPlan supports 3-player mode within caps and bonus-4/bonus-5 render cleanly in art.js', () => {
  const deal3Normal = buildDealPlan({ playerCount: 3, speed: 'normal' });
  const deal3Fast = buildDealPlan({ playerCount: 3, speed: 'fast' });

  assert.ok(deal3Normal.steps.some((s) => s.target === 'oppHand1'));
  assert.ok(deal3Normal.steps.some((s) => s.target === 'oppHand2'));
  assert.ok(deal3Normal.totalDurationMs > 0 && deal3Normal.totalDurationMs <= DEAL_MAX_MS);
  assert.ok(deal3Fast.totalDurationMs > 0 && deal3Fast.totalDurationMs <= Math.round(DEAL_MAX_MS * FAST_SPEED_SCALE));

  for (const id of ['bonus-4', 'bonus-5']) {
    const svg = cardSvg(id);
    assert.ok(svg.includes('<svg') && svg.includes('쌍피'));
    const info = getBonusInfo(id);
    assert.ok(info && info.value === 2 && info.name);
  }
});

test('3-player games across regional presets respect animation caps at normal and fast speeds', () => {
  const presetIds = ['standard', 'daegu', 'jeolla', 'gwangju', 'jeonju', 'gangwon'];
  let turnsChecked = 0;

  for (let i = 0; i < presetIds.length; i += 1) {
    const presetId = presetIds[i];
    const rules = getPresetRules(presetId, 3);
    for (let s = 1; s <= 5; s += 1) {
      const seed = i * 100 + s;
      let state = createGame({ seed, players: 3, firstPlayer: seed % 3, pointValue: 100, rules });
      const rng = createRng(seed * 733 + 11);

      if (state.openingEvents.length > 0) {
        const openPlan = buildAnimationPlan(state.openingEvents, {
          speed: 'normal',
          pointValue: 100,
          playerCount: 3,
        });
        assert.ok(openPlan.totalDurationMs <= getTurnCapMs(openPlan.isSpecial, 'normal'));
      }

      while (state.phase !== 'ended') {
        const p = state.currentPlayer;
        const action = chooseAction(makeView(state, p), 2, rng);
        const res = applyAction(state, action);
        state = res.state;
        turnsChecked += 1;

        for (const speed of ['normal', 'fast']) {
          const plan = buildAnimationPlan(res.events, {
            speed,
            pointValue: 100,
            playerCount: 3,
          });
          const cap = getTurnCapMs(plan.isSpecial, speed);
          assert.ok(
            plan.totalDurationMs <= cap,
            `3p ${presetId} seed ${seed} (${speed}) exceeded cap ${cap}ms with ${plan.totalDurationMs}ms`,
          );
          assert.equal(
            plan.totalDurationMs,
            plan.steps.reduce((sum, step) => sum + step.durationMs, 0),
          );
        }
      }
    }
  }

  assert.ok(turnsChecked > 200, `Expected >200 3p turns checked, got ${turnsChecked}`);
});
