import { getCard } from '../cards.js';
import { cardBackSvg, cardSvg } from './art.js';

export const FAST_SPEED_SCALE = 0.45;
export const SPEED_SCALES = Object.freeze({ slow: 1.8, normal: 1, fast: FAST_SPEED_SCALE });
export const NORMAL_TURN_MAX_MS = 2400;
export const SPECIAL_TURN_MAX_MS = 4000;
export const DEAL_MAX_MS = 1000;

export const CALLOUT_STYLES = Object.freeze({
  ppuk: { label: '뻑!', colorClass: 'callout-banner--ppuk' },
  jjok: { label: '쪽!', colorClass: 'callout-banner--jjok' },
  tdadak: { label: '따닥!', colorClass: 'callout-banner--tdadak' },
  ssaksseuri: { label: '싹쓸이!', colorClass: 'callout-banner--ssaksseuri' },
  shake: { label: '흔들기!', colorClass: 'callout-banner--shake' },
  bomb: { label: '폭탄!', colorClass: 'callout-banner--bomb' },
  go: { label: '고!', colorClass: 'callout-banner--go' },
  stop: { label: '스톱!', colorClass: 'callout-banner--stop' },
  pibak: { label: '피박!', colorClass: 'callout-banner--pibak' },
  gwangbak: { label: '광박!', colorClass: 'callout-banner--gwangbak' },
  chongtong: { label: '총통!', colorClass: 'callout-banner--stop' },
  reward: { label: '보상!', colorClass: 'callout-banner--reward' },
  teukpi: { label: '특피!', colorClass: 'callout-banner--teukpi' },
  baekhwajeom: { label: '백화점!', colorClass: 'callout-banner--baekhwajeom' },
  nagari: { label: '나가리!', colorClass: 'callout-banner--nagari' },
});

const SPECIAL_EVENT_TYPES = new Set([
  'shake',
  'bomb',
  'ppuk',
  'jjok',
  'tdadak',
  'ssaksseuri',
  'stealPi',
  'playBonus',
  'flipBonus',
  'reward',
  'teukpi',
  'baekhwajeom',
  'nagari',
  'go',
  'stop',
  'gameEnded',
]);

function getPlayerLabel(playerIdx) {
  if (playerIdx === 0) return '나';
  if (playerIdx === 1) return '달토끼';
  if (playerIdx === 2) return '별여우';
  return `상대 ${playerIdx}`;
}

function formatRewardText(ev, { pointValue = null, playerCount = 2 } = {}) {
  const kindMap = {
    firstPpuk: '첫뻑',
    doublePpuk: '연뻑',
    triplePpuk: '삼연뻑',
    openingPi: '첫 손패 피',
  };
  const kindLabel = kindMap[ev.kind] || '보상';
  const who = getPlayerLabel(ev.player);
  if (typeof pointValue === 'number' && pointValue > 0) {
    const totalNyang = ev.points * pointValue * Math.max(1, playerCount - 1);
    return `${who} ${kindLabel} +${totalNyang.toLocaleString('ko-KR')}냥`;
  }
  return `${who} ${kindLabel} +${ev.points}점`;
}

export function normalizeSpeed(speed) {
  return Object.hasOwn(SPEED_SCALES, speed) ? speed : 'normal';
}

export function getTurnCapMs(isSpecial, speed = 'normal') {
  const base = isSpecial ? SPECIAL_TURN_MAX_MS : NORMAL_TURN_MAX_MS;
  return Math.round(base * SPEED_SCALES[normalizeSpeed(speed)]);
}

function getCardCaptureGroup(cardId) {
  try {
    const card = getCard(cardId);
    if (card.type === 'gwang') return 'gwang';
    if (card.type === 'yeol') return 'yeol';
    if (card.type === 'tti') return 'tti';
    return 'pi';
  } catch {
    return 'pi';
  }
}

function getCardMonthSafe(cardId) {
  try {
    return getCard(cardId).month;
  } catch {
    return null;
  }
}

function scaleStepsToCap(steps, capMs) {
  let total = steps.reduce((sum, s) => sum + s.durationMs, 0);
  if (total <= capMs || total === 0) {
    return total;
  }

  const ratio = capMs / total;
  for (const step of steps) {
    if (step.durationMs > 0) {
      step.durationMs = Math.max(15, Math.floor(step.durationMs * ratio));
    }
  }

  total = steps.reduce((sum, s) => sum + s.durationMs, 0);
  while (total > capMs) {
    let maxIdx = 0;
    for (let i = 1; i < steps.length; i += 1) {
      if (steps[i].durationMs > steps[maxIdx].durationMs) {
        maxIdx = i;
      }
    }
    const excess = total - capMs;
    const drop = Math.min(excess, Math.max(1, steps[maxIdx].durationMs - 1));
    if (drop <= 0) break;
    steps[maxIdx].durationMs -= drop;
    total -= drop;
  }

  return total;
}

function applySpeedScaling(steps, isSpecial, speed) {
  const normalizedSpeed = normalizeSpeed(speed);
  const normalCapMs = isSpecial ? SPECIAL_TURN_MAX_MS : NORMAL_TURN_MAX_MS;
  let totalDurationMs = scaleStepsToCap(steps, normalCapMs);

  if (normalizedSpeed !== 'normal' && totalDurationMs > 0) {
    for (const step of steps) {
      if (step.durationMs > 0) {
        step.durationMs = Math.max(15, Math.round(step.durationMs * SPEED_SCALES[normalizedSpeed]));
      }
    }
    totalDurationMs = scaleStepsToCap(steps, getTurnCapMs(isSpecial, normalizedSpeed));
  }

  return totalDurationMs;
}

function collectCaptureCards(ev) {
  const cards = Array.isArray(ev?.cards) ? ev.cards : [];
  const bonus = Array.isArray(ev?.bonusCards) ? ev.bonusCards : [];
  return [...cards, ...bonus];
}

/**
 * Pure function: converts engine `events` into an ordered list of visual/audio steps.
 * Guarantees readable capture order:
 *   hand play / shake / bomb -> hand matchHold (if matched) ->
 *   deck flip(s) -> flip/chooseMatch matchHold (if matched) ->
 *   capture (all captured cards fly together) -> pi steal -> callouts -> scoreUpdate
 * Guarantees total duration within caps for both `normal` and `fast` (x0.45) speeds.
 * When `reducedMotion` is true, omits all card movement/flip/hold steps and screen shake.
 */
export function buildAnimationPlan(
  events,
  { reducedMotion = false, speed = 'normal', pointValue = null, playerCount = 2 } = {},
) {
  const normalizedSpeed = normalizeSpeed(speed);
  const list = Array.isArray(events) ? events : [];
  if (list.length === 0) {
    return {
      steps: [],
      totalDurationMs: 0,
      isSpecial: false,
      reducedMotion: Boolean(reducedMotion),
      speed: normalizedSpeed,
    };
  }

  let isSpecial = false;
  let shakeEvent = null;
  let playCardEvent = null;
  let playBonusEvent = null;
  let bombEvent = null;
  const flipBonusEvents = [];
  let flipCardEvent = null;
  const captureEvents = [];
  let jjokEvent = null;
  let tdadakEvent = null;
  let ppukEvent = null;
  let ssaksseuriEvent = null;
  let teukpiEvent = null;
  let baekhwajeomEvent = null;
  let nagariEvent = null;
  const rewardEvents = [];
  const stealPiEvents = [];
  const endEvents = [];

  for (const ev of list) {
    if (!ev || typeof ev.type !== 'string') continue;
    if (SPECIAL_EVENT_TYPES.has(ev.type)) {
      isSpecial = true;
    }

    switch (ev.type) {
      case 'shake':
        shakeEvent = ev;
        break;
      case 'playCard':
        playCardEvent = ev;
        break;
      case 'playBonus':
        playBonusEvent = ev;
        break;
      case 'bomb':
        bombEvent = ev;
        break;
      case 'flipBonus':
        flipBonusEvents.push(ev);
        break;
      case 'flipCard':
        flipCardEvent = ev;
        break;
      case 'capture':
        captureEvents.push(ev);
        break;
      case 'jjok':
        jjokEvent = ev;
        break;
      case 'tdadak':
        tdadakEvent = ev;
        break;
      case 'ppuk':
        ppukEvent = ev;
        break;
      case 'ssaksseuri':
        ssaksseuriEvent = ev;
        break;
      case 'teukpi':
        teukpiEvent = ev;
        break;
      case 'baekhwajeom':
        baekhwajeomEvent = ev;
        break;
      case 'nagari':
        nagariEvent = ev;
        break;
      case 'reward':
        rewardEvents.push(ev);
        break;
      case 'stealPi':
        stealPiEvents.push(ev);
        break;
      case 'go':
      case 'stop':
      case 'gameEnded':
        endEvents.push(ev);
        break;
      default:
        break;
    }
  }

  const steps = [];

  // Identify which capture/special belongs to hand play, bomb, flip, or chooseMatch resolution
  const handCardId = playCardEvent?.cardId ?? null;
  const handMonth = handCardId ? getCardMonthSafe(handCardId) : null;
  const flipCardId = flipCardEvent?.cardId ?? null;

  const handCapture = handCardId
    ? captureEvents.find((ev) => Array.isArray(ev.cards) && ev.cards.includes(handCardId)) || null
    : null;
  const bombCapture = bombEvent
    ? captureEvents.find((ev) => ev.month === bombEvent.month) || null
    : null;
  const flipCapture = flipCardId
    ? captureEvents.find(
        (ev) =>
          Array.isArray(ev.cards) &&
          ev.cards.includes(flipCardId) &&
          ev !== handCapture &&
          ev !== bombCapture,
      ) || null
    : null;

  const handMatched = Boolean(
    playCardEvent &&
      (handCapture ||
        (ppukEvent && ppukEvent.month === handMonth) ||
        (tdadakEvent && tdadakEvent.month === handMonth)),
  );
  const flipMatched = Boolean(
    flipCardEvent && (flipCapture || jjokEvent || tdadakEvent || ppukEvent),
  );
  const hasTwoNormalHolds = Boolean(handCapture && flipCapture);

  // 1. Hand phase: shake / playCard / playBonus / bomb
  if (shakeEvent) {
    if (reducedMotion) {
      steps.push({
        type: 'callout',
        kind: 'shake',
        player: shakeEvent.player,
        month: shakeEvent.month,
        text: `${shakeEvent.month}월 흔들기!`,
        sound: 'shake',
        screenShake: false,
        durationMs: 220,
      });
    } else {
      steps.push({
        type: 'shake',
        kind: 'shake',
        player: shakeEvent.player,
        month: shakeEvent.month,
        cards: Array.isArray(shakeEvent.cards) ? shakeEvent.cards.slice() : [],
        text: `${shakeEvent.month}월 흔들기!`,
        sound: 'shake',
        screenShake: false,
        durationMs: 560,
      });
    }
  }

  if (playCardEvent && !reducedMotion) {
    steps.push({
      type: 'playCard',
      player: playCardEvent.player,
      cardId: handCardId,
      month: handMonth,
      matched: handMatched,
      sound: 'playCard',
      durationMs: handMatched ? 480 : flipMatched ? 440 : 420,
    });
  }

  if (playBonusEvent && !reducedMotion) {
    steps.push({
      type: 'playBonus',
      player: playBonusEvent.player,
      cardId: playBonusEvent.cardId,
      drawnCard: playBonusEvent.drawnCard ?? null,
      sound: 'playCard',
      durationMs: 360,
    });
  }

  if (bombEvent) {
    if (reducedMotion) {
      steps.push({
        type: 'callout',
        kind: 'bomb',
        player: bombEvent.player,
        month: bombEvent.month,
        text: `${bombEvent.month}월 폭탄!`,
        sound: 'bomb',
        screenShake: false,
        durationMs: 240,
      });
    } else {
      steps.push({
        type: 'bomb',
        kind: 'bomb',
        player: bombEvent.player,
        month: bombEvent.month,
        cards: Array.isArray(bombEvent.cards) ? bombEvent.cards.slice() : [],
        text: `${bombEvent.month}월 폭탄!`,
        sound: 'bomb',
        screenShake: true,
        durationMs: 620,
      });
    }
  }

  // 2. Hand match glow + hold
  if (!reducedMotion) {
    if (handCapture) {
      const allCards = collectCaptureCards(handCapture);
      steps.push({
        type: 'matchHold',
        source: 'hand',
        player: handCapture.player,
        month: handCapture.month,
        cards: allCards,
        floorCards: allCards.filter((id) => id !== handCardId),
        entries: [{ month: handCapture.month, cards: allCards }],
        specialFx: null,
        sound: null,
        durationMs: hasTwoNormalHolds ? 450 : 500,
      });
    } else if (playCardEvent && ppukEvent && ppukEvent.month === handMonth) {
      const floorCards = (Array.isArray(ppukEvent.cards) ? ppukEvent.cards : []).filter(
        (id) => id !== handCardId && id !== flipCardId,
      );
      const holdCards = [handCardId, ...floorCards];
      steps.push({
        type: 'matchHold',
        source: 'hand',
        player: playCardEvent.player,
        month: handMonth,
        cards: holdCards,
        floorCards,
        entries: [{ month: handMonth, cards: holdCards }],
        specialFx: null,
        sound: null,
        durationMs: 380,
      });
    } else if (playCardEvent && tdadakEvent && tdadakEvent.month === handMonth) {
      const floorCards = (Array.isArray(tdadakEvent.cards) ? tdadakEvent.cards : []).filter(
        (id) => id !== handCardId && id !== flipCardId,
      );
      const holdCards = [handCardId, ...floorCards];
      steps.push({
        type: 'matchHold',
        source: 'hand',
        player: playCardEvent.player,
        month: handMonth,
        cards: holdCards,
        floorCards,
        entries: [{ month: handMonth, cards: holdCards }],
        specialFx: null,
        sound: null,
        durationMs: 360,
      });
    } else if (bombCapture) {
      const allCards = collectCaptureCards(bombCapture);
      const bombSet = new Set(Array.isArray(bombEvent.cards) ? bombEvent.cards : []);
      steps.push({
        type: 'matchHold',
        source: 'bomb',
        player: bombCapture.player,
        month: bombCapture.month,
        cards: allCards,
        floorCards: allCards.filter((id) => !bombSet.has(id)),
        entries: [{ month: bombCapture.month, cards: allCards }],
        specialFx: null,
        sound: null,
        durationMs: 400,
      });
    }
  }

  // 3. Deck flip phase
  if (!reducedMotion) {
    for (const ev of flipBonusEvents) {
      steps.push({
        type: 'flipBonus',
        player: ev.player,
        cardId: ev.cardId,
        sound: 'flip',
        durationMs: 280,
      });
    }

    if (flipCardEvent) {
      steps.push({
        type: 'flipCard',
        player: flipCardEvent.player,
        cardId: flipCardId,
        month: getCardMonthSafe(flipCardId),
        matched: flipMatched,
        sound: 'flip',
        landSound: 'playCard',
        durationMs: flipMatched ? 440 : 420,
      });
    }
  }

  // 4. Flip / ChooseMatch glow + hold
  const remainingCaptures = captureEvents.filter(
    (ev) => ev !== handCapture && ev !== bombCapture && ev !== flipCapture,
  );

  if (!reducedMotion) {
    if (flipCapture) {
      const allCards = collectCaptureCards(flipCapture);
      steps.push({
        type: 'matchHold',
        source: 'flip',
        player: flipCapture.player,
        month: flipCapture.month,
        cards: allCards,
        floorCards: allCards.filter((id) => id !== flipCardId),
        entries: [{ month: flipCapture.month, cards: allCards }],
        specialFx: null,
        sound: null,
        durationMs: hasTwoNormalHolds ? 450 : 500,
      });
    } else if (jjokEvent) {
      const allCards = Array.isArray(jjokEvent.cards) ? jjokEvent.cards.slice() : [];
      steps.push({
        type: 'matchHold',
        source: 'flip',
        player: jjokEvent.player,
        month: jjokEvent.month,
        cards: allCards,
        floorCards: allCards.filter((id) => id !== flipCardId),
        entries: [{ month: jjokEvent.month, cards: allCards }],
        specialFx: 'jjok',
        sound: null,
        durationMs: 480,
      });
    } else if (tdadakEvent) {
      const allCards = Array.isArray(tdadakEvent.cards) ? tdadakEvent.cards.slice() : [];
      steps.push({
        type: 'matchHold',
        source: 'flip',
        player: tdadakEvent.player,
        month: tdadakEvent.month,
        cards: allCards,
        floorCards: allCards.filter((id) => id !== handCardId && id !== flipCardId),
        entries: [{ month: tdadakEvent.month, cards: allCards }],
        specialFx: 'tdadak',
        sound: null,
        durationMs: 460,
      });
    } else if (remainingCaptures.length > 0) {
      const entries = remainingCaptures.map((ev) => ({
        month: ev.month,
        cards: collectCaptureCards(ev),
      }));
      const allCards = entries.flatMap((e) => e.cards);
      steps.push({
        type: 'matchHold',
        source: 'chooseMatch',
        player: remainingCaptures[0].player,
        month: remainingCaptures[0].month,
        cards: allCards,
        floorCards: allCards,
        entries,
        specialFx: null,
        sound: null,
        durationMs: 480,
      });
    }
  }

  // 5. Combined capture step (all captured cards fly together to captured area)
  if (!reducedMotion) {
    const captureEntries = [];
    let capturePlayer = null;

    for (const ev of captureEvents) {
      capturePlayer = ev.player;
      captureEntries.push({ month: ev.month, cards: collectCaptureCards(ev) });
    }
    if (jjokEvent) {
      capturePlayer = jjokEvent.player;
      captureEntries.push({
        month: jjokEvent.month,
        cards: Array.isArray(jjokEvent.cards) ? jjokEvent.cards.slice() : [],
      });
    }
    if (tdadakEvent) {
      capturePlayer = tdadakEvent.player;
      captureEntries.push({
        month: tdadakEvent.month,
        cards: Array.isArray(tdadakEvent.cards) ? tdadakEvent.cards.slice() : [],
      });
    }

    if (captureEntries.length > 0) {
      const allCaptured = captureEntries.flatMap((e) => e.cards);
      const months = Array.from(new Set(captureEntries.map((e) => e.month).filter((m) => m !== null)));
      steps.push({
        type: 'capture',
        player: capturePlayer,
        month: months[0] ?? null,
        months,
        cards: allCaptured,
        entries: captureEntries,
        sound: 'capture',
        durationMs: hasTwoNormalHolds ? 460 : 480,
      });
    }
  }

  // 6. Pi steal phase
  if (!reducedMotion) {
    for (const ev of stealPiEvents) {
      steps.push({
        type: 'stealPi',
        from: ev.from,
        to: ev.to,
        reason: ev.reason,
        cards: Array.isArray(ev.cards) ? ev.cards.slice() : [],
        sound: 'stealPi',
        durationMs: 320,
      });
    }
  }

  // 7. Callouts phase (specials + go/stop/chongtong/bak)
  if (ppukEvent) {
    steps.push({
      type: 'callout',
      kind: 'ppuk',
      player: ppukEvent.player,
      month: ppukEvent.month,
      cards: Array.isArray(ppukEvent.cards) ? ppukEvent.cards.slice() : [],
      wobble: !reducedMotion,
      text: ppukEvent.ppukCount >= 3 ? '3뻑!' : '뻑!',
      sound: 'ppuk',
      screenShake: false,
      durationMs: reducedMotion ? 260 : 540,
    });
  }

  if (jjokEvent) {
    steps.push({
      type: 'callout',
      kind: 'jjok',
      player: jjokEvent.player,
      month: jjokEvent.month,
      text: '쪽!',
      sound: 'jjok',
      screenShake: false,
      durationMs: reducedMotion ? 220 : 380,
    });
  }

  if (tdadakEvent) {
    steps.push({
      type: 'callout',
      kind: 'tdadak',
      player: tdadakEvent.player,
      month: tdadakEvent.month,
      text: '따닥!',
      sound: 'tdadak',
      screenShake: false,
      durationMs: reducedMotion ? 220 : 400,
    });
  }

  if (ssaksseuriEvent) {
    steps.push({
      type: 'callout',
      kind: 'ssaksseuri',
      player: ssaksseuriEvent.player,
      text: '싹쓸이!',
      sound: 'ssaksseuri',
      screenShake: false,
      durationMs: reducedMotion ? 240 : 420,
    });
  }

  if (baekhwajeomEvent) {
    steps.push({
      type: 'callout',
      kind: 'baekhwajeom',
      player: baekhwajeomEvent.player,
      cards: Array.isArray(baekhwajeomEvent.cards) ? baekhwajeomEvent.cards.slice() : [],
      text: '백화점!',
      sound: 'baekhwajeom',
      screenShake: false,
      durationMs: reducedMotion ? 260 : 520,
    });
  }

  if (teukpiEvent) {
    steps.push({
      type: 'callout',
      kind: 'teukpi',
      player: teukpiEvent.player,
      text: '특피! +3점',
      sound: 'teukpi',
      screenShake: false,
      durationMs: reducedMotion ? 240 : 440,
    });
  }

  for (const ev of rewardEvents) {
    steps.push({
      type: 'callout',
      kind: 'reward',
      rewardKind: ev.kind,
      player: ev.player,
      points: ev.points,
      text: formatRewardText(ev, { pointValue, playerCount }),
      sound: 'reward',
      screenShake: false,
      durationMs: reducedMotion ? 260 : 520,
    });
  }

  if (nagariEvent) {
    steps.push({
      type: 'callout',
      kind: 'nagari',
      player: nagariEvent.player,
      text: '나가리!',
      sound: 'nagari',
      screenShake: false,
      durationMs: reducedMotion ? 240 : 440,
    });
  }

  for (const ev of endEvents) {
    if (ev.type === 'go') {
      steps.push({
        type: 'callout',
        kind: 'go',
        player: ev.player,
        text: `${ev.goCount}고!`,
        sound: 'go',
        screenShake: false,
        durationMs: reducedMotion ? 240 : 440,
      });
    } else if (ev.type === 'stop') {
      steps.push({
        type: 'callout',
        kind: 'stop',
        player: ev.player,
        text: '스톱!',
        sound: 'stop',
        screenShake: false,
        durationMs: reducedMotion ? 240 : 420,
      });
    } else if (ev.type === 'gameEnded') {
      const res = ev.result;
      if (res && res.reason === 'chongtong') {
        steps.push({
          type: 'callout',
          kind: 'chongtong',
          player: res.winner,
          text: '총통!',
          sound: 'stop',
          screenShake: false,
          durationMs: reducedMotion ? 240 : 420,
        });
      }
      if (res) {
        const hasPibak =
          (Array.isArray(res.multipliers) && res.multipliers.some((m) => m.type === 'pibak')) ||
          (Array.isArray(res.perLoser) &&
            res.perLoser.some(
              (l) => Array.isArray(l.multipliers) && l.multipliers.some((m) => m.type === 'pibak'),
            ));
        const hasGwangbak =
          (Array.isArray(res.multipliers) && res.multipliers.some((m) => m.type === 'gwangbak')) ||
          (Array.isArray(res.perLoser) &&
            res.perLoser.some(
              (l) =>
                Array.isArray(l.multipliers) && l.multipliers.some((m) => m.type === 'gwangbak'),
            ));
        if (hasPibak) {
          steps.push({
            type: 'callout',
            kind: 'pibak',
            player: res.winner,
            text: '피박!',
            sound: 'bak',
            screenShake: false,
            durationMs: reducedMotion ? 220 : 380,
          });
        }
        if (hasGwangbak) {
          steps.push({
            type: 'callout',
            kind: 'gwangbak',
            player: res.winner,
            text: '광박!',
            sound: 'bak',
            screenShake: false,
            durationMs: reducedMotion ? 220 : 380,
          });
        }
      }
    }
  }

  // 8. Score update step
  let reducedSound = null;
  if (reducedMotion && steps.length === 0) {
    if (stealPiEvents.length > 0) reducedSound = 'stealPi';
    else if (captureEvents.length > 0) reducedSound = 'capture';
    else if (playCardEvent || playBonusEvent) reducedSound = 'playCard';
    else if (flipCardEvent) reducedSound = 'flip';
  }

  const hasVisualSteps = steps.length > 0;
  let scoreMs = 0;
  if (!reducedMotion && hasVisualSteps) {
    if (hasTwoNormalHolds) scoreMs = 120;
    else if (handCapture || flipCapture || remainingCaptures.length > 0) scoreMs = 140;
    else scoreMs = 100;
  }

  steps.push({
    type: 'scoreUpdate',
    sound: reducedSound,
    durationMs: scoreMs,
  });

  const totalDurationMs = applySpeedScaling(steps, isSpecial, normalizedSpeed);

  return {
    steps,
    totalDurationMs,
    isSpecial,
    reducedMotion: Boolean(reducedMotion),
    speed: normalizedSpeed,
  };
}

/**
 * Pure function: builds the short dealing animation plan (<= 1000ms).
 * Omitted when reducedMotion is true. Supports `speed: 'slow' | 'normal' | 'fast'`.
 */
export function buildDealPlan({ reducedMotion = false, speed = 'normal', playerCount = 2 } = {}) {
  const normalizedSpeed = normalizeSpeed(speed);
  if (reducedMotion) {
    return {
      steps: [],
      totalDurationMs: 0,
      reducedMotion: true,
      speed: normalizedSpeed,
    };
  }

  const steps =
    playerCount === 3
      ? [
          { type: 'dealBurst', target: 'myHand', count: 4, sound: 'deal', durationMs: 90 },
          { type: 'dealBurst', target: 'oppHand1', count: 4, sound: 'deal', durationMs: 90 },
          { type: 'dealBurst', target: 'oppHand2', count: 4, sound: 'deal', durationMs: 90 },
          { type: 'dealBurst', target: 'table', count: 3, sound: 'deal', durationMs: 90 },
          { type: 'dealBurst', target: 'myHand', count: 3, sound: 'deal', durationMs: 90 },
          { type: 'dealBurst', target: 'oppHand1', count: 3, sound: 'deal', durationMs: 90 },
          { type: 'dealBurst', target: 'oppHand2', count: 3, sound: 'deal', durationMs: 90 },
          { type: 'dealBurst', target: 'table', count: 3, sound: 'deal', durationMs: 90 },
        ]
      : [
          { type: 'dealBurst', target: 'myHand', count: 5, sound: 'deal', durationMs: 110 },
          { type: 'dealBurst', target: 'oppHand', count: 5, sound: 'deal', durationMs: 110 },
          { type: 'dealBurst', target: 'table', count: 4, sound: 'deal', durationMs: 110 },
          { type: 'dealBurst', target: 'myHand', count: 5, sound: 'deal', durationMs: 110 },
          { type: 'dealBurst', target: 'oppHand', count: 5, sound: 'deal', durationMs: 110 },
          { type: 'dealBurst', target: 'table', count: 4, sound: 'deal', durationMs: 110 },
        ];

  if (normalizedSpeed !== 'normal') {
    for (const step of steps) {
      step.durationMs = Math.max(20, Math.round(step.durationMs * SPEED_SCALES[normalizedSpeed]));
    }
  }

  const capMs = Math.round(DEAL_MAX_MS * SPEED_SCALES[normalizedSpeed]);
  const totalDurationMs = scaleStepsToCap(steps, capMs);
  return {
    steps,
    totalDurationMs,
    reducedMotion: false,
    speed: normalizedSpeed,
  };
}

/**
 * DOM Animation Runner.
 * - Uses setTimeout + watchdog so hidden tabs or missing Web Animations never hang gameplay.
 * - cancel() immediately removes all floating cards, callouts, glow/wobble/shake classes, and timers.
 */
export function createAnimator({ appEl, fxLayerEl, calloutLayerEl, sound }) {
  let runSeq = 0;
  let activeTimers = new Set();
  let activeAnimations = new Set();
  let activeResolve = null;

  // 휴대폰의 '동작 줄이기'(절전 모드 포함)가 켜져 있어도 패 이동은 보여 준다. 속도는 게임 안에서 고른다.
  function isReducedMotion() {
    return false;
  }

  function isTabHidden() {
    try {
      return typeof document !== 'undefined' && document.hidden === true;
    } catch {
      return false;
    }
  }

  function addTimer(fn, ms) {
    const id = setTimeout(() => {
      activeTimers.delete(id);
      fn();
    }, Math.max(0, ms));
    activeTimers.add(id);
    return id;
  }

  function clearDomEffects() {
    if (fxLayerEl) fxLayerEl.innerHTML = '';
    if (calloutLayerEl) calloutLayerEl.innerHTML = '';
    if (appEl) {
      appEl.classList.remove('is-shaking');
      for (const el of appEl.querySelectorAll('.is-anim-hidden')) {
        el.classList.remove('is-anim-hidden');
      }
      for (const el of appEl.querySelectorAll('.is-match-glow')) {
        el.classList.remove('is-match-glow');
      }
      for (const el of appEl.querySelectorAll('.is-ppuk-wobble')) {
        el.classList.remove('is-ppuk-wobble');
      }
    }
  }

  function cancel() {
    runSeq += 1;
    for (const id of activeTimers) {
      clearTimeout(id);
    }
    activeTimers.clear();

    for (const anim of activeAnimations) {
      try {
        anim.cancel();
      } catch {
        // Ignore cancel errors
      }
    }
    activeAnimations.clear();
    clearDomEffects();

    if (activeResolve) {
      const resolve = activeResolve;
      activeResolve = null;
      resolve({ cancelled: true });
    }
  }

  function relRect(el, rootRect) {
    if (!el || !rootRect) return null;
    try {
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) return null;
      return {
        x: r.left - rootRect.left,
        y: r.top - rootRect.top,
        w: r.width,
        h: r.height,
        cx: r.left - rootRect.left + r.width / 2,
        cy: r.top - rootRect.top + r.height / 2,
      };
    } catch {
      return null;
    }
  }

  function readPileOffsetPx() {
    try {
      if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function' && appEl) {
        const raw = window.getComputedStyle(appEl).getPropertyValue('--pile-offset').trim();
        const parsed = Number.parseFloat(raw);
        if (Number.isFinite(parsed) && parsed > 0) return parsed;
      }
    } catch {
      // Fallback below
    }
    return 16;
  }

  function capturePositions() {
    if (!appEl) return null;
    let rootRect;
    try {
      rootRect = appEl.getBoundingClientRect();
    } catch {
      return null;
    }

    const deckRect =
      relRect(appEl.querySelector('#table-deck .deck-stack'), rootRect) ||
      relRect(appEl.querySelector('#table-deck'), rootRect);
    const firstTableCard = relRect(appEl.querySelector('#table-zone .table-pile-card'), rootRect);
    const tableCardSize = firstTableCard
      ? { w: firstTableCard.w, h: firstTableCard.h }
      : deckRect && deckRect.w >= 28 && deckRect.w <= 64
        ? { w: deckRect.w, h: deckRect.h }
        : { w: 40, h: 62 };

    const myHandCenter = relRect(appEl.querySelector('#my-hand'), rootRect);
    const oppHand1 =
      relRect(appEl.querySelector('[data-player-hand="1"]'), rootRect) ||
      relRect(appEl.querySelector('#opp-info .opp-hand-pill'), rootRect) ||
      relRect(appEl.querySelector('#opp-info'), rootRect);
    const oppHand2 =
      relRect(appEl.querySelector('[data-player-hand="2"]'), rootRect) ||
      relRect(appEl.querySelector('#opp2-info .opp-hand-pill'), rootRect) ||
      relRect(appEl.querySelector('#opp2-info'), rootRect);

    const pos = {
      root: { w: rootRect.width, h: rootRect.height },
      myHandCards: new Map(),
      myHandCenter,
      oppHand: oppHand1,
      playerHands: {
        0: myHandCenter,
        1: oppHand1,
        2: oppHand2,
      },
      deck: deckRect,
      tableCenter: relRect(appEl.querySelector('.table-mat'), rootRect),
      tableCardSize,
      pileOffsetX: readPileOffsetPx(),
      tablePiles: new Map(),
      tablePileCards: new Map(),
      tablePileCardIds: new Map(),
      tablePileFirstCard: new Map(),
      captured: {
        0: {},
        1: {},
        2: {},
      },
      capturedCards: new Map(),
    };

    for (const btn of appEl.querySelectorAll('#my-hand [data-card-id]')) {
      const r = relRect(btn, rootRect);
      if (r) pos.myHandCards.set(btn.dataset.cardId, r);
    }

    for (const pileEl of appEl.querySelectorAll('#table-zone [data-pile-month]')) {
      const m = Number(pileEl.dataset.pileMonth);
      const r = relRect(pileEl, rootRect);
      if (r && Number.isInteger(m)) {
        pos.tablePiles.set(m, r);
        const cardIds = [];
        for (const cardEl of pileEl.querySelectorAll('.table-pile-card[data-card-id]')) {
          const cid = cardEl.dataset.cardId;
          const cr = relRect(cardEl, rootRect);
          if (cid && cr) {
            cardIds.push(cid);
            pos.tablePileCards.set(cid, cr);
            if (!pos.tablePileFirstCard.has(m)) {
              pos.tablePileFirstCard.set(m, cr);
            }
          }
        }
        pos.tablePileCardIds.set(m, cardIds);
      }
    }

    for (const playerIdx of [0, 1, 2]) {
      const zoneEl =
        appEl.querySelector(`[data-captured-player="${playerIdx}"]`) ||
        (playerIdx === 0
          ? appEl.querySelector('#my-captured')
          : playerIdx === 1
            ? appEl.querySelector('#opp-captured')
            : appEl.querySelector('#opp2-captured'));
      if (!zoneEl) continue;
      const zoneRect = relRect(zoneEl, rootRect);
      for (const group of ['gwang', 'yeol', 'tti', 'pi']) {
        pos.captured[playerIdx][group] =
          relRect(zoneEl.querySelector(`[data-cap-group="${group}"]`), rootRect) || zoneRect;
      }
    }

    for (const capEl of appEl.querySelectorAll(
      '[data-captured-player] .cap-card[data-card-id], #my-captured .cap-card[data-card-id], #opp-captured .cap-card[data-card-id]',
    )) {
      const cid = capEl.dataset.cardId;
      const cr = relRect(capEl, rootRect);
      if (cid && cr) pos.capturedCards.set(cid, cr);
    }

    return pos;
  }

  function safeAnimate(el, keyframes, options) {
    if (!el || typeof el.animate !== 'function') return null;
    try {
      const anim = el.animate(keyframes, options);
      activeAnimations.add(anim);
      const cleanup = () => activeAnimations.delete(anim);
      if (anim.finished && typeof anim.finished.then === 'function') {
        anim.finished.then(cleanup, cleanup);
      }
      return anim;
    } catch {
      return null;
    }
  }

  function getFallbackRect(positions) {
    const w = positions?.root?.w || 360;
    const h = positions?.root?.h || 640;
    return { x: w / 2 - 20, y: h / 2 - 31, w: 40, h: 62, cx: w / 2, cy: h / 2 };
  }

  function rectsOverlap(a, b, pad = 4) {
    if (!a || !b) return false;
    return !(
      a.cx + a.w / 2 + pad < b.cx - b.w / 2 ||
      a.cx - a.w / 2 - pad > b.cx + b.w / 2 ||
      a.cy + a.h / 2 + pad < b.cy - b.h / 2 ||
      a.cy - a.h / 2 - pad > b.cy + b.h / 2
    );
  }

  function getTableLandingRect(positions, month, runtimeState) {
    const cardW = positions?.tableCardSize?.w || 40;
    const cardH = positions?.tableCardSize?.h || 62;
    const offsetX = positions?.pileOffsetX || 16;
    const mat = positions?.tableCenter || getFallbackRect(positions);
    const minCx = mat.x + cardW / 2 + 4;
    const maxCx = mat.x + mat.w - cardW / 2 - 4;
    const minCy = mat.y + cardH / 2 + 4;
    const maxCy = mat.y + mat.h - cardH / 2 - 4;
    const clampCx = (cx) => Math.min(maxCx, Math.max(minCx, cx));
    const clampCy = (cy) => Math.min(maxCy, Math.max(minCy, cy));

    const landedList = month !== null ? runtimeState.landedByMonth.get(month) || [] : [];

    // 1. Existing floor pile in DOM for this month
    const firstCard = month !== null ? positions?.tablePileFirstCard?.get(month) : null;
    if (firstCard) {
      const existingCount = (positions?.tablePileCardIds?.get(month) || []).length || 1;
      const slotIdx = existingCount + landedList.length;
      let cx = firstCard.cx + slotIdx * offsetX;
      let cy = firstCard.cy;
      if (cx > maxCx) {
        cx = Math.max(minCx, firstCard.cx - Math.min(slotIdx, 2) * offsetX);
        cy = clampCy(firstCard.cy + 4);
      }
      return { cx, cy, w: firstCard.w, h: firstCard.h };
    }

    // 2. Virtual pile started earlier in this same turn (e.g. jjok)
    const virtualBase = month !== null ? runtimeState.virtualBaseByMonth.get(month) : null;
    if (virtualBase) {
      const slotIdx = landedList.length;
      let cx = virtualBase.cx + slotIdx * offsetX;
      let cy = virtualBase.cy;
      if (cx > maxCx) {
        cx = Math.max(minCx, virtualBase.cx - Math.min(slotIdx, 2) * offsetX);
        cy = clampCy(virtualBase.cy + 4);
      }
      return { cx, cy, w: virtualBase.w, h: virtualBase.h };
    }

    // 3. New open spot on the green mat (avoids deck & existing piles where possible)
    const obstacles = [];
    if (positions?.deck) obstacles.push(positions.deck);
    if (positions?.tablePiles) {
      for (const r of positions.tablePiles.values()) obstacles.push(r);
    }
    for (const r of runtimeState.virtualBaseByMonth.values()) obstacles.push(r);

    const rx = Math.max(36, (mat.w - cardW) * 0.34);
    const ry = Math.max(28, (mat.h - cardH) * 0.32);
    const baseAngle = ((month || 1) * 53) * (Math.PI / 180);

    let chosen = null;
    for (let attempt = 0; attempt < 12; attempt += 1) {
      const angle = baseAngle + attempt * (Math.PI / 6);
      const cand = {
        cx: clampCx(mat.cx + Math.cos(angle) * rx),
        cy: clampCy(mat.cy + Math.sin(angle) * ry),
        w: cardW,
        h: cardH,
      };
      if (!obstacles.some((obs) => rectsOverlap(cand, obs, 4))) {
        chosen = cand;
        break;
      }
    }

    if (!chosen) {
      chosen = {
        cx: clampCx(mat.cx + Math.cos(baseAngle) * rx),
        cy: clampCy(mat.cy + Math.sin(baseAngle) * ry),
        w: cardW,
        h: cardH,
      };
    }

    if (month !== null) {
      runtimeState.virtualBaseByMonth.set(month, chosen);
    }
    return chosen;
  }

  function spawnImpactRing(at, { strong = false, speed = 'normal' } = {}) {
    if (!fxLayerEl || !at) return;
    const scale = SPEED_SCALES[normalizeSpeed(speed)];
    const size = strong ? 54 : 40;
    const dur = Math.max(100, Math.round((strong ? 280 : 210) * scale));
    const el = document.createElement('div');
    el.className = strong ? 'fx-impact-ring fx-impact-ring--match' : 'fx-impact-ring';
    el.style.width = `${size}px`;
    el.style.height = `${size}px`;
    el.style.left = `${at.cx - size / 2}px`;
    el.style.top = `${at.cy - size / 2}px`;
    fxLayerEl.appendChild(el);

    safeAnimate(
      el,
      [
        { transform: 'scale(0.35)', opacity: strong ? 0.95 : 0.78 },
        { transform: `scale(${strong ? 1.85 : 1.45})`, opacity: 0 },
      ],
      { duration: dur, easing: 'cubic-bezier(0.16, 0.85, 0.35, 1)', fill: 'forwards' },
    );

    addTimer(() => {
      if (el.parentNode) el.parentNode.removeChild(el);
    }, dur + 30);
  }

  function spawnMatchFlash(at, { speed = 'normal' } = {}) {
    if (!fxLayerEl || !at) return;
    const scale = SPEED_SCALES[normalizeSpeed(speed)];
    const size = 76;
    const dur = Math.max(110, Math.round(270 * scale));
    const el = document.createElement('div');
    el.className = 'fx-match-flash';
    el.style.width = `${size}px`;
    el.style.height = `${size}px`;
    el.style.left = `${at.cx - size / 2}px`;
    el.style.top = `${at.cy - size / 2}px`;
    fxLayerEl.appendChild(el);

    safeAnimate(
      el,
      [
        { transform: 'scale(0.3)', opacity: 0.98 },
        { transform: 'scale(1.15)', opacity: 0.75, offset: 0.35 },
        { transform: 'scale(1.65)', opacity: 0 },
      ],
      { duration: dur, easing: 'ease-out', fill: 'forwards' },
    );

    addTimer(() => {
      if (el.parentNode) el.parentNode.removeChild(el);
    }, dur + 30);
  }

  function spawnBombBurst(at, { speed = 'normal' } = {}) {
    if (!fxLayerEl || !at) return;
    const scale = SPEED_SCALES[normalizeSpeed(speed)];
    const dur = Math.max(160, Math.round(420 * scale));

    const flash = document.createElement('div');
    flash.className = 'fx-bomb-flash';
    flash.style.width = '110px';
    flash.style.height = '110px';
    flash.style.left = `${at.cx - 55}px`;
    flash.style.top = `${at.cy - 55}px`;
    fxLayerEl.appendChild(flash);

    safeAnimate(
      flash,
      [
        { transform: 'scale(0.25)', opacity: 1 },
        { transform: 'scale(1.35)', opacity: 0.7, offset: 0.35 },
        { transform: 'scale(2.1)', opacity: 0 },
      ],
      { duration: dur, easing: 'cubic-bezier(0.16, 0.85, 0.3, 1)', fill: 'forwards' },
    );

    for (let i = 0; i < 2; i += 1) {
      const ring = document.createElement('div');
      ring.className = i === 0 ? 'fx-bomb-ring' : 'fx-bomb-ring fx-bomb-ring--outer';
      const size = i === 0 ? 72 : 96;
      ring.style.width = `${size}px`;
      ring.style.height = `${size}px`;
      ring.style.left = `${at.cx - size / 2}px`;
      ring.style.top = `${at.cy - size / 2}px`;
      fxLayerEl.appendChild(ring);

      const delay = i * Math.round(55 * scale);
      safeAnimate(
        ring,
        [
          { transform: 'scale(0.28)', opacity: 0.98 },
          { transform: `scale(${i === 0 ? 2.2 : 2.55})`, opacity: 0 },
        ],
        {
          duration: dur,
          delay,
          easing: 'cubic-bezier(0.15, 0.82, 0.25, 1)',
          fill: 'forwards',
        },
      );

      addTimer(() => {
        if (ring.parentNode) ring.parentNode.removeChild(ring);
      }, dur + delay + 40);
    }

    addTimer(() => {
      if (flash.parentNode) flash.parentNode.removeChild(flash);
    }, dur + 40);
  }

  function spawnSparkles(at, { kind = 'jjok', durationMs = 460 } = {}) {
    if (!fxLayerEl || !at) return;
    const count = kind === 'tdadak' ? 10 : 8;
    const variantClass = kind === 'tdadak' ? 'fx-sparkle--tdadak' : 'fx-sparkle--jjok';

    for (let i = 0; i < count; i += 1) {
      const angle = (i / count) * Math.PI * 2 + (i % 2) * 0.22;
      const radius = (i % 2 === 0 ? 34 : 46) + (kind === 'tdadak' ? 6 : 0);
      const tx = Math.cos(angle) * radius;
      const ty = Math.sin(angle) * radius;
      const size = i % 2 === 0 ? 14 : 11;
      const delay = (i % 4) * Math.min(35, Math.floor(durationMs * 0.08));
      const dur = Math.max(140, durationMs - delay);

      const sp = document.createElement('div');
      sp.className = `fx-sparkle ${variantClass}`;
      sp.style.width = `${size}px`;
      sp.style.height = `${size}px`;
      sp.style.left = `${at.cx - size / 2}px`;
      sp.style.top = `${at.cy - size / 2}px`;
      fxLayerEl.appendChild(sp);

      safeAnimate(
        sp,
        [
          { transform: 'translate3d(0px, 0px, 0) scale(0.2) rotate(0deg)', opacity: 0 },
          {
            transform: `translate3d(${tx * 0.65}px, ${ty * 0.65}px, 0) scale(1.25) rotate(95deg)`,
            opacity: 1,
            offset: 0.38,
          },
          {
            transform: `translate3d(${tx}px, ${ty}px, 0) scale(0.4) rotate(190deg)`,
            opacity: 0,
          },
        ],
        {
          duration: dur,
          delay,
          easing: 'cubic-bezier(0.2, 0.85, 0.3, 1)',
          fill: 'forwards',
        },
      );

      addTimer(() => {
        if (sp.parentNode) sp.parentNode.removeChild(sp);
      }, dur + delay + 35);
    }
  }

  function spawnArcCard({
    svgHtml,
    from,
    to,
    durationMs,
    delayMs = 0,
    cardW = 40,
    cardH = 62,
    stay = false,
    slap = false,
    matched = false,
    highArc = false,
    shrinkEnd = false,
    zIndex = 2,
  }) {
    if (!fxLayerEl || !from || !to) return null;
    const el = document.createElement('div');
    el.className = 'fx-card';
    el.style.width = `${cardW}px`;
    el.style.height = `${cardH}px`;
    el.style.left = `${from.cx - cardW / 2}px`;
    el.style.top = `${from.cy - cardH / 2}px`;
    el.style.zIndex = String(zIndex);

    const inner = document.createElement('div');
    inner.className = 'fx-card-inner';
    inner.innerHTML = svgHtml;
    el.appendChild(inner);
    fxLayerEl.appendChild(el);

    const dx = to.cx - from.cx;
    const dy = to.cy - from.cy;
    const arcLift = highArc ? 62 : matched ? 28 : 20;
    const peakScale = highArc ? 1.34 : matched ? 1.22 : 1.13;
    const tiltDeg = highArc ? (dx >= 0 ? -12 : 12) : dx >= 0 ? -5 : 5;
    const endScale = shrinkEnd ? 0.72 : 1;

    if (slap) {
      safeAnimate(
        el,
        [
          { transform: 'translate3d(0px, 0px, 0) scale(0.94) rotate(0deg)', opacity: 0.96 },
          {
            transform: `translate3d(${dx * 0.48}px, ${dy * 0.48 - arcLift}px, 0) scale(${peakScale}) rotate(${tiltDeg}deg)`,
            opacity: 1,
            offset: 0.46,
          },
          {
            transform: `translate3d(${dx}px, ${dy}px, 0) scale(1.02) rotate(0deg)`,
            opacity: 1,
            offset: 0.73,
          },
          { transform: `translate3d(${dx}px, ${dy}px, 0) scale(${endScale}) rotate(0deg)`, opacity: 1 },
        ],
        {
          duration: Math.max(50, durationMs),
          delay: delayMs,
          easing: 'cubic-bezier(0.24, 0.78, 0.28, 1)',
          fill: 'forwards',
        },
      );

      const slapKeyframes = matched || highArc
        ? [
            { transform: 'scale(1, 1) translateY(0px)' },
            { transform: 'scale(1, 1) translateY(0px)', offset: 0.70 },
            { transform: 'scale(1.16, 0.84) translateY(1px)', offset: 0.74 },
            { transform: 'scale(0.94, 1.08) translateY(-5px)', offset: 0.85 },
            { transform: 'scale(1.03, 0.98) translateY(0px)', offset: 0.94 },
            { transform: 'scale(1, 1) translateY(0px)' },
          ]
        : [
            { transform: 'scale(1, 1) translateY(0px)' },
            { transform: 'scale(1, 1) translateY(0px)', offset: 0.71 },
            { transform: 'scale(1.09, 0.90) translateY(1px)', offset: 0.75 },
            { transform: 'scale(0.97, 1.04) translateY(-3px)', offset: 0.86 },
            { transform: 'scale(1.01, 0.99) translateY(0px)', offset: 0.94 },
            { transform: 'scale(1, 1) translateY(0px)' },
          ];

      safeAnimate(inner, slapKeyframes, {
        duration: Math.max(50, durationMs),
        delay: delayMs,
        easing: 'ease-out',
        fill: 'forwards',
      });
    } else {
      safeAnimate(
        el,
        [
          { transform: 'translate3d(0px, 0px, 0) scale(0.96)', opacity: 0.98 },
          {
            transform: `translate3d(${dx * 0.5}px, ${dy * 0.5 - 16}px, 0) scale(1.08)`,
            opacity: 1,
            offset: 0.5,
          },
          { transform: `translate3d(${dx}px, ${dy}px, 0) scale(${endScale})`, opacity: 1 },
        ],
        {
          duration: Math.max(45, durationMs),
          delay: delayMs,
          easing: 'cubic-bezier(0.22, 0.85, 0.3, 1)',
          fill: 'forwards',
        },
      );
    }

    if (!stay) {
      addTimer(() => {
        if (el.parentNode) el.parentNode.removeChild(el);
      }, durationMs + delayMs + 40);
    }

    return { el, innerEl: inner };
  }

  function spawnStaticLandedCard({ svgHtml, at, cardW = 40, cardH = 62, zIndex = 4 }) {
    if (!fxLayerEl || !at) return null;
    const el = document.createElement('div');
    el.className = 'fx-card';
    el.style.width = `${cardW}px`;
    el.style.height = `${cardH}px`;
    el.style.left = `${at.cx - cardW / 2}px`;
    el.style.top = `${at.cy - cardH / 2}px`;
    el.style.zIndex = String(zIndex);

    const inner = document.createElement('div');
    inner.className = 'fx-card-inner';
    inner.innerHTML = svgHtml;
    el.appendChild(inner);
    fxLayerEl.appendChild(el);

    return { el, innerEl: inner };
  }

  function spawnFlipCard({
    cardId,
    from,
    to,
    durationMs,
    cardW = 40,
    cardH = 62,
    stay = false,
    matched = false,
    slap = true,
    zIndex = 3,
  }) {
    if (!fxLayerEl || !from || !to) return null;

    const wrap = document.createElement('div');
    wrap.className = 'fx-flip-wrap';
    wrap.style.width = `${cardW}px`;
    wrap.style.height = `${cardH}px`;
    wrap.style.left = `${from.cx - cardW / 2}px`;
    wrap.style.top = `${from.cy - cardH / 2}px`;
    wrap.style.zIndex = String(zIndex);

    const motion = document.createElement('div');
    motion.className = 'fx-flip-motion';

    const inner = document.createElement('div');
    inner.className = 'fx-flip-inner';
    inner.innerHTML =
      `<div class="fx-flip-face fx-flip-face--back">${cardBackSvg()}</div>` +
      `<div class="fx-flip-face fx-flip-face--front">${cardSvg(cardId)}</div>`;

    motion.appendChild(inner);
    wrap.appendChild(motion);
    fxLayerEl.appendChild(wrap);

    const dx = to.cx - from.cx;
    const dy = to.cy - from.cy;
    const arcLift = matched ? 26 : 18;
    const peakScale = matched ? 1.24 : 1.16;

    safeAnimate(
      wrap,
      slap
        ? [
            { transform: 'translate3d(0px, 0px, 0) scale(1)' },
            {
              transform: `translate3d(${dx * 0.45}px, ${dy * 0.45 - arcLift}px, 0) scale(${peakScale})`,
              offset: 0.46,
            },
            { transform: `translate3d(${dx}px, ${dy}px, 0) scale(1.02)`, offset: 0.74 },
            { transform: `translate3d(${dx}px, ${dy}px, 0) scale(1)` },
          ]
        : [
            { transform: 'translate3d(0px, 0px, 0) scale(1)' },
            {
              transform: `translate3d(${dx * 0.48}px, ${dy * 0.48 - 16}px, 0) scale(1.14)`,
              offset: 0.5,
            },
            { transform: `translate3d(${dx}px, ${dy}px, 0) scale(0.8)` },
          ],
      {
        duration: Math.max(55, durationMs),
        easing: 'cubic-bezier(0.24, 0.78, 0.3, 1)',
        fill: 'forwards',
      },
    );

    if (slap) {
      const slapKeyframes = matched
        ? [
            { transform: 'scale(1, 1) translateY(0px)' },
            { transform: 'scale(1, 1) translateY(0px)', offset: 0.71 },
            { transform: 'scale(1.15, 0.85) translateY(1px)', offset: 0.75 },
            { transform: 'scale(0.95, 1.07) translateY(-4px)', offset: 0.86 },
            { transform: 'scale(1.02, 0.98) translateY(0px)', offset: 0.94 },
            { transform: 'scale(1, 1) translateY(0px)' },
          ]
        : [
            { transform: 'scale(1, 1) translateY(0px)' },
            { transform: 'scale(1, 1) translateY(0px)', offset: 0.72 },
            { transform: 'scale(1.08, 0.91) translateY(1px)', offset: 0.76 },
            { transform: 'scale(0.98, 1.03) translateY(-3px)', offset: 0.87 },
            { transform: 'scale(1, 1) translateY(0px)' },
          ];
      safeAnimate(motion, slapKeyframes, {
        duration: Math.max(55, durationMs),
        easing: 'ease-out',
        fill: 'forwards',
      });
    }

    safeAnimate(
      inner,
      [
        { transform: 'rotateY(0deg)' },
        { transform: 'rotateY(180deg)' },
      ],
      {
        duration: Math.max(50, Math.floor(durationMs * 0.68)),
        easing: 'ease-in-out',
        fill: 'forwards',
      },
    );

    if (!stay) {
      addTimer(() => {
        if (wrap.parentNode) wrap.parentNode.removeChild(wrap);
      }, durationMs + 45);
    }

    return { el: wrap, innerEl: motion };
  }

  function showCallout(kind, text, durationMs) {
    if (!calloutLayerEl) return;
    const style = CALLOUT_STYLES[kind] || CALLOUT_STYLES.stop;
    const banner = document.createElement('div');
    banner.className = `callout-banner ${style.colorClass}`;
    banner.textContent = text || style.label;
    calloutLayerEl.innerHTML = '';
    calloutLayerEl.appendChild(banner);

    const visibleMs = Math.max(durationMs, 340);
    addTimer(() => {
      if (banner.parentNode) banner.parentNode.removeChild(banner);
    }, visibleMs + 100);
  }

  function triggerScreenShake(durationMs) {
    if (!appEl) return;
    appEl.classList.remove('is-shaking');
    void appEl.offsetWidth;
    appEl.classList.add('is-shaking');
    addTimer(() => {
      appEl.classList.remove('is-shaking');
    }, Math.min(360, Math.max(180, durationMs)));
  }

  function hideHandCardInDom(cardId) {
    if (!appEl || !cardId) return;
    const el = appEl.querySelector(`#my-hand [data-card-id="${cardId}"]`);
    if (el) el.classList.add('is-anim-hidden');
  }

  function showHandCardInDom(cardId) {
    if (!appEl || !cardId) return;
    const el = appEl.querySelector(`#my-hand [data-card-id="${cardId}"]`);
    if (el) el.classList.remove('is-anim-hidden');
  }

  function findTableCardEl(cardId) {
    if (!appEl || !cardId) return null;
    return appEl.querySelector(`#table-zone .table-pile-card[data-card-id="${cardId}"]`);
  }

  function hideTableCardInDom(cardId) {
    const cardEl = findTableCardEl(cardId);
    if (!cardEl) return;
    cardEl.classList.remove('is-match-glow');
    cardEl.classList.add('is-anim-hidden');

    const pileEl = cardEl.closest('.table-pile');
    if (pileEl) {
      const remainingVisible = pileEl.querySelector('.table-pile-card:not(.is-anim-hidden)');
      if (!remainingVisible) {
        const badge = pileEl.querySelector('.table-pile-badge');
        if (badge) badge.classList.add('is-anim-hidden');
      }
    }
  }

  function hideCapturedCardInDom(playerIdx, cardId) {
    if (!appEl || !cardId) return;
    const zoneEl =
      appEl.querySelector(`[data-captured-player="${playerIdx}"]`) ||
      (playerIdx === 0
        ? appEl.querySelector('#my-captured')
        : playerIdx === 1
          ? appEl.querySelector('#opp-captured')
          : appEl.querySelector('#opp2-captured'));
    const el = zoneEl?.querySelector(`.cap-card[data-card-id="${cardId}"]`);
    if (el) el.classList.add('is-anim-hidden');
  }

  function getHandOrigin(positions, playerIdx, cardId, fallback) {
    if (playerIdx === 0) {
      return (cardId ? positions?.myHandCards?.get(cardId) : null) || positions?.myHandCenter || fallback;
    }
    return positions?.playerHands?.[playerIdx] || positions?.oppHand || fallback;
  }

  function registerLandedCard(runtimeState, cardId, month, handle, rect) {
    if (!handle) return;
    const record = { cardId, month, el: handle.el, innerEl: handle.innerEl, rect };
    if (cardId) {
      runtimeState.landedElByCardId.set(cardId, record);
    }
    if (month !== null && month !== undefined) {
      const list = runtimeState.landedByMonth.get(month) || [];
      list.push(record);
      runtimeState.landedByMonth.set(month, list);
    }
  }

  function playSoundNow(name) {
    if (name && sound) {
      sound.play(name);
    }
  }

  function executeStepVisual(step, positions, runtimeState, { prevState = null, speed = 'normal' } = {}) {
    const hidden = isTabHidden();

    if (hidden) {
      playSoundNow(step.sound);
      return;
    }

    const fallback = getFallbackRect(positions);
    const cardW = positions?.tableCardSize?.w || 40;
    const cardH = positions?.tableCardSize?.h || 62;

    switch (step.type) {
      case 'shake': {
        playSoundNow(step.sound);
        showCallout('shake', step.text, step.durationMs);

        let cards = Array.isArray(step.cards) && step.cards.length > 0 ? step.cards : [];
        if (cards.length === 0 && prevState?.players?.[step.player]?.hand) {
          cards = prevState.players[step.player].hand.filter(
            (id) => getCardMonthSafe(id) === step.month,
          );
        }

        if (cards.length > 0 && fxLayerEl) {
          const rootW = positions?.root?.w || 360;
          const baseOrigin = getHandOrigin(positions, step.player, null, fallback);
          const targetY =
            step.player === 0
              ? Math.max(90, baseOrigin.y - 74)
              : Math.min((positions?.root?.h || 640) - 120, baseOrigin.cy + 78);
          const showW = Math.min(54, Math.max(44, cardW + 8));
          const showH = Math.round(showW * 1.55);
          const spacing = showW + 8;

          cards.forEach((cardId, idx) => {
            const from = getHandOrigin(positions, step.player, cardId, baseOrigin);
            if (step.player === 0) hideHandCardInDom(cardId);

            const targetCx = rootW / 2 + (idx - (cards.length - 1) / 2) * spacing;
            const dx = targetCx - from.cx;
            const dy = targetY - from.cy;
            const fanDeg = (idx - (cards.length - 1) / 2) * 6;

            const wrap = document.createElement('div');
            wrap.className = 'fx-card';
            wrap.style.width = `${showW}px`;
            wrap.style.height = `${showH}px`;
            wrap.style.left = `${from.cx - showW / 2}px`;
            wrap.style.top = `${from.cy - showH / 2}px`;
            wrap.style.zIndex = String(10 + idx);

            const inner = document.createElement('div');
            inner.className = 'fx-card-inner fx-card--shake-glow';
            inner.innerHTML = cardSvg(cardId);
            wrap.appendChild(inner);
            fxLayerEl.appendChild(wrap);

            safeAnimate(
              wrap,
              [
                { transform: 'translate3d(0px, 0px, 0) scale(0.85)', opacity: 0.7 },
                {
                  transform: `translate3d(${dx}px, ${dy}px, 0) scale(1.06) rotate(${fanDeg}deg)`,
                  opacity: 1,
                  offset: 0.24,
                },
                {
                  transform: `translate3d(${dx}px, ${dy}px, 0) scale(1.06) rotate(${fanDeg}deg)`,
                  opacity: 1,
                  offset: 0.80,
                },
                { transform: 'translate3d(0px, 0px, 0) scale(0.9)', opacity: 0 },
              ],
              {
                duration: Math.max(120, step.durationMs),
                easing: 'cubic-bezier(0.22, 0.8, 0.3, 1)',
                fill: 'forwards',
              },
            );

            safeAnimate(
              inner,
              [
                { transform: 'rotate(0deg)' },
                { transform: 'rotate(-12deg)', offset: 0.26 },
                { transform: 'rotate(12deg)', offset: 0.40 },
                { transform: 'rotate(-11deg)', offset: 0.54 },
                { transform: 'rotate(10deg)', offset: 0.68 },
                { transform: 'rotate(-5deg)', offset: 0.80 },
                { transform: 'rotate(0deg)' },
              ],
              {
                duration: Math.max(120, step.durationMs),
                easing: 'ease-in-out',
                fill: 'forwards',
              },
            );

            addTimer(() => {
              if (wrap.parentNode) wrap.parentNode.removeChild(wrap);
            }, step.durationMs + 25);
          });

          if (step.player === 0) {
            addTimer(() => {
              for (const cardId of cards) {
                showHandCardInDom(cardId);
              }
            }, Math.max(40, step.durationMs - 20));
          }
        }
        break;
      }

      case 'playCard': {
        const from = getHandOrigin(positions, step.player, step.cardId, fallback);
        const to = getTableLandingRect(positions, step.month, runtimeState);
        if (step.player === 0) hideHandCardInDom(step.cardId);

        const handle = spawnArcCard({
          svgHtml: cardSvg(step.cardId),
          from,
          to,
          durationMs: step.durationMs,
          cardW: to.w || cardW,
          cardH: to.h || cardH,
          stay: true,
          slap: true,
          matched: Boolean(step.matched),
          zIndex: 4,
        });
        registerLandedCard(runtimeState, step.cardId, step.month, handle, to);

        const impactMs = Math.round(step.durationMs * 0.72);
        addTimer(() => {
          playSoundNow(step.sound);
          spawnImpactRing(to, { strong: Boolean(step.matched), speed });
          if (step.matched) {
            spawnMatchFlash(to, { speed });
          }
        }, impactMs);
        break;
      }

      case 'playBonus': {
        const from = getHandOrigin(positions, step.player, step.cardId, fallback);
        const capTo = positions?.captured?.[step.player]?.pi || fallback;
        if (step.player === 0) hideHandCardInDom(step.cardId);

        playSoundNow(step.sound);
        spawnArcCard({
          svgHtml: cardSvg(step.cardId),
          from,
          to: capTo,
          durationMs: step.durationMs,
          cardW: Math.max(34, cardW - 4),
          cardH: Math.max(52, cardH - 6),
          shrinkEnd: true,
          zIndex: 5,
        });

        if (step.drawnCard) {
          const deckFrom = positions?.deck || fallback;
          const handTo = getHandOrigin(positions, step.player, null, fallback);
          spawnArcCard({
            svgHtml: step.player === 0 ? cardSvg(step.drawnCard) : cardBackSvg(),
            from: deckFrom,
            to: handTo,
            durationMs: Math.max(90, step.durationMs - 40),
            delayMs: 40,
            cardW: Math.max(34, cardW - 4),
            cardH: Math.max(52, cardH - 6),
            zIndex: 5,
          });
        }
        break;
      }

      case 'bomb': {
        const cards = Array.isArray(step.cards) ? step.cards : [];
        const stagger = Math.round(step.durationMs * 0.14);
        const flightMs = Math.max(120, step.durationMs - stagger * Math.max(0, cards.length - 1));
        let lastTarget = null;

        cards.forEach((cardId, idx) => {
          const from = getHandOrigin(positions, step.player, cardId, fallback);
          if (step.player === 0) hideHandCardInDom(cardId);

          const to = getTableLandingRect(positions, step.month, runtimeState);
          lastTarget = to;
          const delayMs = idx * stagger;

          const handle = spawnArcCard({
            svgHtml: cardSvg(cardId),
            from,
            to,
            durationMs: flightMs,
            delayMs,
            cardW: to.w || cardW,
            cardH: to.h || cardH,
            stay: true,
            slap: true,
            matched: true,
            highArc: true,
            zIndex: 5 + idx,
          });
          registerLandedCard(runtimeState, cardId, step.month, handle, to);

          const slamMs = delayMs + Math.round(flightMs * 0.74);
          const isFinal = idx === cards.length - 1;
          addTimer(() => {
            if (isFinal) {
              playSoundNow(step.sound);
              showCallout('bomb', step.text, step.durationMs);
              if (step.screenShake) {
                triggerScreenShake(step.durationMs);
              }
              spawnBombBurst(to, { speed });
            } else {
              playSoundNow('playCard');
              spawnImpactRing(to, { strong: true, speed });
            }
          }, slamMs);
        });

        if (cards.length === 0) {
          playSoundNow(step.sound);
          showCallout('bomb', step.text, step.durationMs);
          if (step.screenShake) triggerScreenShake(step.durationMs);
          if (lastTarget) spawnBombBurst(lastTarget, { speed });
        }
        break;
      }

      case 'flipBonus': {
        playSoundNow(step.sound);
        const from = positions?.deck || fallback;
        const to = positions?.captured?.[step.player]?.pi || fallback;
        spawnFlipCard({
          cardId: step.cardId,
          from,
          to,
          durationMs: step.durationMs,
          cardW: Math.max(34, cardW - 2),
          cardH: Math.max(52, cardH - 4),
          stay: false,
          slap: false,
          zIndex: 6,
        });
        break;
      }

      case 'flipCard': {
        const from = positions?.deck || fallback;
        const to = getTableLandingRect(positions, step.month, runtimeState);

        addTimer(() => {
          playSoundNow(step.sound);
        }, Math.round(step.durationMs * 0.08));

        const handle = spawnFlipCard({
          cardId: step.cardId,
          from,
          to,
          durationMs: step.durationMs,
          cardW: to.w || cardW,
          cardH: to.h || cardH,
          stay: true,
          matched: Boolean(step.matched),
          slap: true,
          zIndex: 6,
        });
        registerLandedCard(runtimeState, step.cardId, step.month, handle, to);

        const impactMs = Math.round(step.durationMs * 0.74);
        addTimer(() => {
          if (step.landSound) playSoundNow(step.landSound);
          spawnImpactRing(to, { strong: Boolean(step.matched), speed });
          if (step.matched) {
            spawnMatchFlash(to, { speed });
          }
        }, impactMs);
        break;
      }

      case 'matchHold': {
        const entries =
          Array.isArray(step.entries) && step.entries.length > 0
            ? step.entries
            : [{ month: step.month, cards: Array.isArray(step.cards) ? step.cards : [] }];

        for (const entry of entries) {
          let sumX = 0;
          let sumY = 0;
          let count = 0;

          for (const cardId of entry.cards) {
            const landed = runtimeState.landedElByCardId.get(cardId);
            if (landed) {
              if (landed.innerEl) landed.innerEl.classList.add('fx-card--match-glow');
              if (landed.rect) {
                sumX += landed.rect.cx;
                sumY += landed.rect.cy;
                count += 1;
              }
              continue;
            }

            const domCard = findTableCardEl(cardId);
            if (domCard) {
              domCard.classList.add('is-match-glow');
              const r = positions?.tablePileCards?.get(cardId);
              if (r) {
                sumX += r.cx;
                sumY += r.cy;
                count += 1;
              }
              continue;
            }

            // Card came from pendingTurn (e.g. chooseMatch resolution): spawn landed card overlapping matched floor pile
            const to = getTableLandingRect(positions, entry.month, runtimeState);
            const handle = spawnStaticLandedCard({
              svgHtml: cardSvg(cardId),
              at: to,
              cardW: to.w || cardW,
              cardH: to.h || cardH,
              zIndex: 7,
            });
            if (handle) {
              handle.innerEl.classList.add('fx-card--match-glow');
              registerLandedCard(runtimeState, cardId, entry.month, handle, to);
              sumX += to.cx;
              sumY += to.cy;
              count += 1;
            }
          }

          if ((step.specialFx === 'jjok' || step.specialFx === 'tdadak') && count > 0) {
            spawnSparkles(
              { cx: sumX / count, cy: sumY / count },
              { kind: step.specialFx, durationMs: step.durationMs },
            );
          }
        }
        break;
      }

      case 'capture': {
        playSoundNow(step.sound);
        const cards = Array.isArray(step.cards) ? step.cards : [];
        const stagger = Math.min(34, Math.floor((step.durationMs * 0.24) / Math.max(1, cards.length)));
        const fallbackFrom =
          (step.month !== null ? positions?.tablePiles?.get(step.month) : null) ||
          positions?.tableCenter ||
          fallback;

        cards.forEach((cardId, idx) => {
          let from = null;
          const landed = runtimeState.landedElByCardId.get(cardId);
          if (landed) {
            from = landed.rect;
            if (landed.el && landed.el.parentNode) {
              landed.el.parentNode.removeChild(landed.el);
            }
            runtimeState.landedElByCardId.delete(cardId);
          } else {
            from = positions?.tablePileCards?.get(cardId) || null;
            hideTableCardInDom(cardId);
          }

          if (!from) {
            const m = getCardMonthSafe(cardId);
            from = (m !== null ? positions?.tablePiles?.get(m) : null) || fallbackFrom;
          }

          const group = getCardCaptureGroup(cardId);
          const to = positions?.captured?.[step.player]?.[group] || fallback;
          const delayMs = idx * stagger;

          spawnArcCard({
            svgHtml: cardSvg(cardId),
            from,
            to,
            durationMs: Math.max(110, step.durationMs - delayMs),
            delayMs,
            cardW: from.w || cardW,
            cardH: from.h || cardH,
            stay: false,
            slap: false,
            shrinkEnd: true,
            zIndex: 8 + idx,
          });
        });

        if (Array.isArray(step.months)) {
          for (const m of step.months) {
            const remaining = (runtimeState.landedByMonth.get(m) || []).filter((rec) =>
              runtimeState.landedElByCardId.has(rec.cardId),
            );
            if (remaining.length === 0) runtimeState.landedByMonth.delete(m);
            else runtimeState.landedByMonth.set(m, remaining);
          }
        }
        break;
      }

      case 'stealPi': {
        playSoundNow(step.sound);
        const fallbackFrom = positions?.captured?.[step.from]?.pi || fallback;
        const to = positions?.captured?.[step.to]?.pi || fallback;
        const cards = Array.isArray(step.cards) ? step.cards : [];
        const stagger = Math.min(35, Math.floor((step.durationMs * 0.2) / Math.max(1, cards.length)));

        cards.forEach((cardId, idx) => {
          const from = positions?.capturedCards?.get(cardId) || {
            ...fallbackFrom,
            cx: fallbackFrom.cx + idx * 8,
          };
          hideCapturedCardInDom(step.from, cardId);

          spawnArcCard({
            svgHtml: cardSvg(cardId),
            from,
            to,
            durationMs: Math.max(100, step.durationMs - idx * stagger),
            delayMs: idx * stagger,
            cardW: 34,
            cardH: 52,
            stay: false,
            slap: false,
            zIndex: 12 + idx,
          });
        });
        break;
      }

      case 'callout': {
        playSoundNow(step.sound);
        showCallout(step.kind, step.text, step.durationMs);
        if (step.screenShake) {
          triggerScreenShake(step.durationMs);
        }

        if (step.kind === 'ppuk' && step.wobble && step.month !== null && step.month !== undefined) {
          const wobbleKeyframes = [
            { transform: 'translate3d(0px, 0px, 0) rotate(0deg)' },
            { transform: 'translate3d(-7px, 0px, 0) rotate(-6deg)', offset: 0.16 },
            { transform: 'translate3d(7px, 0px, 0) rotate(6deg)', offset: 0.34 },
            { transform: 'translate3d(-5px, 0px, 0) rotate(-4.5deg)', offset: 0.52 },
            { transform: 'translate3d(4px, 0px, 0) rotate(3.5deg)', offset: 0.70 },
            { transform: 'translate3d(-2px, 0px, 0) rotate(-1.5deg)', offset: 0.86 },
            { transform: 'translate3d(0px, 0px, 0) rotate(0deg)' },
          ];
          const wobbleOpts = {
            duration: Math.max(180, Math.min(520, step.durationMs)),
            easing: 'ease-in-out',
          };

          const pileEl = appEl?.querySelector(`#table-zone [data-pile-month="${step.month}"]`);
          if (pileEl) {
            for (const c of pileEl.querySelectorAll('.is-match-glow')) {
              c.classList.remove('is-match-glow');
            }
            pileEl.classList.add('is-ppuk-wobble');
            safeAnimate(pileEl, wobbleKeyframes, wobbleOpts);
          }

          const landedList = runtimeState.landedByMonth.get(step.month) || [];
          for (const rec of landedList) {
            if (rec.innerEl) {
              rec.innerEl.classList.remove('fx-card--match-glow');
              safeAnimate(rec.innerEl, wobbleKeyframes, wobbleOpts);
            }
          }
        }
        break;
      }

      case 'dealBurst': {
        playSoundNow(step.sound);
        const from = positions?.deck || positions?.tableCenter || fallback;
        let to = positions?.tableCenter || fallback;
        if (step.target === 'myHand') to = positions?.myHandCenter || fallback;
        else if (step.target === 'oppHand' || step.target === 'oppHand1') {
          to = positions?.playerHands?.[1] || positions?.oppHand || fallback;
        } else if (step.target === 'oppHand2') {
          to = positions?.playerHands?.[2] || positions?.oppHand || fallback;
        }

        const spread =
          step.target === 'oppHand' || step.target === 'oppHand1' || step.target === 'oppHand2'
            ? 4
            : 24;
        const count = Math.min(3, step.count || 2);
        for (let i = 0; i < count; i += 1) {
          const offset = (i - (count - 1) / 2) * spread;
          spawnArcCard({
            svgHtml: cardBackSvg(),
            from,
            to: { ...to, cx: to.cx + offset },
            durationMs: Math.max(55, step.durationMs - i * 10),
            delayMs: i * 10,
            cardW: 34,
            cardH: 52,
            stay: false,
            slap: false,
            zIndex: 4,
          });
        }
        break;
      }

      default:
        break;
    }
  }

  function runSteps(steps, totalDurationMs, positions, onScoreUpdate, { prevState = null, speed = 'normal' } = {}) {
    cancel();
    const myRunId = runSeq;

    if (!steps || steps.length === 0) {
      if (typeof onScoreUpdate === 'function') onScoreUpdate();
      return Promise.resolve({ cancelled: false });
    }

    return new Promise((resolve) => {
      activeResolve = resolve;
      let finished = false;
      const runtimeState = {
        landedByMonth: new Map(),
        landedElByCardId: new Map(),
        virtualBaseByMonth: new Map(),
      };

      const finish = (cancelled) => {
        if (finished) return;
        finished = true;
        if (activeResolve === resolve) {
          activeResolve = null;
        }
        for (const id of activeTimers) {
          clearTimeout(id);
        }
        activeTimers.clear();
        activeAnimations.clear();
        clearDomEffects();
        resolve({ cancelled });
      };

      // Hard watchdog guarantees animation ALWAYS finishes even under unexpected errors
      addTimer(() => {
        if (runSeq !== myRunId) return;
        if (typeof onScoreUpdate === 'function') {
          try {
            onScoreUpdate();
          } catch {
            // Ignore
          }
        }
        finish(false);
      }, Math.max(250, totalDurationMs + 600));

      let idx = 0;
      const next = () => {
        if (finished || runSeq !== myRunId) return;
        if (idx >= steps.length) {
          finish(false);
          return;
        }

        const step = steps[idx];
        idx += 1;

        try {
          if (step.type === 'scoreUpdate') {
            clearDomEffects();
            if (step.sound && sound) sound.play(step.sound);
            if (typeof onScoreUpdate === 'function') {
              onScoreUpdate();
            }
          } else {
            executeStepVisual(step, positions, runtimeState, { prevState, speed });
          }
        } catch {
          // Never stall on visual error
        }

        const delay = isTabHidden() ? Math.min(20, step.durationMs) : step.durationMs;
        if (delay <= 0) {
          next();
        } else {
          addTimer(next, delay);
        }
      };

      next();
    });
  }

  return {
    isReducedMotion,
    capturePositions,
    cancel,

    runPlan(plan, { positions, prevState = null, onScoreUpdate } = {}) {
      if (!plan || !Array.isArray(plan.steps)) {
        if (typeof onScoreUpdate === 'function') onScoreUpdate();
        return Promise.resolve({ cancelled: false });
      }
      return runSteps(plan.steps, plan.totalDurationMs, positions, onScoreUpdate, {
        prevState,
        speed: plan.speed || 'normal',
      });
    },

    runDeal({ positions, speed = 'normal', playerCount = 2 } = {}) {
      const plan = buildDealPlan({ reducedMotion: isReducedMotion(), speed, playerCount });
      if (plan.steps.length === 0) {
        return Promise.resolve({ cancelled: false });
      }
      return runSteps(plan.steps, plan.totalDurationMs, positions, null, { speed: plan.speed });
    },
  };
}
