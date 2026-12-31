import { getCard, getCardMonth, getDeckIds, isBonusCard } from './cards.js';
import { DEFAULT_RULES, normalizeRules } from './rules.js';
import {
  CHO_PIG_YEOL_IDS,
  TEUKPI_IDS,
  calculateSettlement,
  getBestBaseScore,
} from './scoring.js';

const GODORI_SET = new Set(['2-yeol', '4-yeol', '8-yeol']);
const HONGDAN_SET = new Set(['1-tti', '2-tti', '3-tti']);
const CHODAN_SET = new Set(['4-tti', '5-tti', '7-tti']);
const CHEONGDAN_SET = new Set(['6-tti', '9-tti', '10-tti']);
const CHO_PIG_SET = new Set(CHO_PIG_YEOL_IDS);
const TEUKPI_SET = new Set(TEUKPI_IDS);

function getViewOpponents(view) {
  if (Array.isArray(view.opponents) && view.opponents.length > 0) {
    return view.opponents;
  }
  if (view.opponent) {
    return [view.opponent];
  }
  return [];
}

function getViewPlayerCount(view) {
  if (typeof view.playerCount === 'number' && (view.playerCount === 2 || view.playerCount === 3)) {
    return view.playerCount;
  }
  const opps = getViewOpponents(view);
  return opps.length + 1;
}

function getViewRules(view) {
  const playerCount = getViewPlayerCount(view);
  return view.rules ? normalizeRules(view.rules, playerCount) : DEFAULT_RULES(playerCount);
}

function countMonthsInHand(hand) {
  const counts = new Map();
  for (const id of hand) {
    const month = getCardMonth(id);
    if (month !== null) {
      counts.set(month, (counts.get(month) || 0) + 1);
    }
  }
  return counts;
}

function findTablePile(table, month) {
  for (let i = 0; i < table.length; i += 1) {
    if (table[i].month === month) return table[i];
  }
  return null;
}

/**
 * Computes legal actions strictly from a sanitized player view (never touches hidden state).
 */
export function getLegalActionsFromView(view) {
  if (!view || view.phase === 'ended') {
    return [];
  }

  if (view.currentPlayer !== view.playerIndex) {
    return [];
  }

  const rules = getViewRules(view);

  if (view.phase === 'goStop') {
    if (rules.nagariDeclare) {
      return [{ type: 'go' }, { type: 'stop' }, { type: 'nagari' }];
    }
    return [{ type: 'go' }, { type: 'stop' }];
  }

  if (view.phase === 'chooseMatch') {
    const choice = view.pendingTurn?.choices?.[0];
    if (!choice) return [];
    return choice.options.map((cardId) => ({
      type: 'chooseMatch',
      cardId,
    }));
  }

  if (view.phase === 'play') {
    const self = view.self;
    const actions = [];
    const monthCounts = countMonthsInHand(self.hand);
    const shakableMonths = new Set();
    const bombableMonths = [];

    for (const [month, count] of monthCounts.entries()) {
      if (count === 3) {
        const pile = findTablePile(view.table, month);
        const tableCount = pile ? pile.cards.length : 0;
        if (rules.shake && tableCount === 0 && !self.shakenMonths.includes(month)) {
          shakableMonths.add(month);
        } else if (rules.bomb && tableCount === 1) {
          bombableMonths.push(month);
        }
      }
    }

    for (const cardId of self.hand) {
      actions.push({ type: 'play', cardId });
      const month = getCardMonth(cardId);
      if (month !== null && shakableMonths.has(month)) {
        actions.push({ type: 'play', cardId, shake: true });
      }
    }

    bombableMonths.sort((a, b) => a - b);
    for (const month of bombableMonths) {
      actions.push({ type: 'bomb', month });
    }

    if (self.freeFlipTurns > 0) {
      actions.push({ type: 'flip' });
    }

    return actions;
  }

  throw new Error(`Unknown phase in view: ${String(view.phase)}`);
}

/**
 * Builds an information-safe view for `playerIndex` (2 or 3 players).
 * Never includes any opponent's hand card IDs, deck card IDs, or RNG seed.
 * Exposes `opponents` (array in turn order) and keeps `opponent` pointing to the next opponent.
 */
export function makeView(state, playerIndex) {
  const playerCount = state.players.length;
  if (!Number.isInteger(playerIndex) || playerIndex < 0 || playerIndex >= playerCount) {
    throw new Error(
      `playerIndex must be between 0 and ${playerCount - 1}, got ${String(playerIndex)}`,
    );
  }

  const rules = state.rules
    ? normalizeRules(state.rules, playerCount)
    : DEFAULT_RULES(playerCount);
  const sidePayments =
    Array.isArray(state.sidePayments) && state.sidePayments.length === playerCount
      ? state.sidePayments.slice()
      : Array(playerCount).fill(0);

  const selfPlayer = state.players[playerIndex];

  const opponents = [];
  for (let offset = 1; offset < playerCount; offset += 1) {
    const oppIdx = (playerIndex + offset) % playerCount;
    const oppPlayer = state.players[oppIdx];
    opponents.push({
      index: oppIdx,
      handCount: oppPlayer.hand.length,
      captured: oppPlayer.captured.slice(),
      goCount: oppPlayer.goCount,
      lastGoScore: oppPlayer.lastGoScore,
      ppukCount: oppPlayer.ppukCount,
      shakeCount: oppPlayer.shakeCount,
      shakenMonths: oppPlayer.shakenMonths.slice(),
      bombCount: oppPlayer.bombCount,
      freeFlipTurns: oppPlayer.freeFlipTurns,
      turnsTaken: oppPlayer.turnsTaken ?? 0,
      firstPpukStreak: oppPlayer.firstPpukStreak ?? 0,
      teukpiClaimed: Boolean(oppPlayer.teukpiClaimed),
    });
  }

  const nextOpp = opponents[0];

  const view = {
    playerIndex,
    playerCount,
    firstPlayer: state.firstPlayer,
    currentPlayer: state.currentPlayer,
    stakeMultiplier: state.stakeMultiplier,
    pointValue: state.pointValue,
    phase: state.phase,
    turnNumber: state.turnNumber,
    rules,
    sidePayments,
    deckCount: state.deck.length,
    table: state.table.map((pile) => ({
      month: pile.month,
      cards: pile.cards.slice(),
      bonusCards: pile.bonusCards.slice(),
      ppukOwner: pile.ppukOwner,
    })),
    self: {
      hand: selfPlayer.hand.slice(),
      captured: selfPlayer.captured.slice(),
      goCount: selfPlayer.goCount,
      lastGoScore: selfPlayer.lastGoScore,
      ppukCount: selfPlayer.ppukCount,
      shakeCount: selfPlayer.shakeCount,
      shakenMonths: selfPlayer.shakenMonths.slice(),
      bombCount: selfPlayer.bombCount,
      freeFlipTurns: selfPlayer.freeFlipTurns,
      turnsTaken: selfPlayer.turnsTaken ?? 0,
      firstPpukStreak: selfPlayer.firstPpukStreak ?? 0,
      hasThreePairs: Boolean(selfPlayer.hasThreePairs),
      teukpiClaimed: Boolean(selfPlayer.teukpiClaimed),
    },
    opponent: {
      index: nextOpp.index,
      handCount: nextOpp.handCount,
      captured: nextOpp.captured.slice(),
      goCount: nextOpp.goCount,
      lastGoScore: nextOpp.lastGoScore,
      ppukCount: nextOpp.ppukCount,
      shakeCount: nextOpp.shakeCount,
      shakenMonths: nextOpp.shakenMonths.slice(),
      bombCount: nextOpp.bombCount,
      freeFlipTurns: nextOpp.freeFlipTurns,
      turnsTaken: nextOpp.turnsTaken,
      firstPpukStreak: nextOpp.firstPpukStreak,
      teukpiClaimed: nextOpp.teukpiClaimed,
    },
    opponents,
    pendingTurn: state.pendingTurn
      ? {
          kind: state.pendingTurn.kind,
          handCard: state.pendingTurn.handCard,
          bombCards: state.pendingTurn.bombCards.slice(),
          bombMonth: state.pendingTurn.bombMonth,
          flippedCard: state.pendingTurn.flippedCard,
          flippedBonusCards: state.pendingTurn.flippedBonusCards.slice(),
          choices: state.pendingTurn.choices.map((c) => ({
            source: c.source,
            cardId: c.cardId,
            month: c.month,
            options: c.options.slice(),
          })),
          chosen: { ...state.pendingTurn.chosen },
        }
      : null,
  };

  view.legalActions = getLegalActionsFromView(view);
  return view;
}

function summarizeCaptured(capturedIds, rules) {
  let gwang = 0;
  let hasBiGwang = false;
  let yeol = 0;
  let tti = 0;
  let pi = 0;
  let hasGukjin = false;
  let has2Yeol = false;
  let has4Yeol = false;
  let has8Yeol = false;
  let has12Yeol = false;
  let godori = 0;
  let hong = 0;
  let cho = 0;
  let cheong = 0;
  let teukpiCount = 0;

  for (let i = 0; i < capturedIds.length; i += 1) {
    const id = capturedIds[i];
    const card = getCard(id);
    if (TEUKPI_SET.has(id)) {
      teukpiCount += 1;
    }
    if (card.type === 'gwang') {
      gwang += 1;
      if (card.isBiGwang) hasBiGwang = true;
    } else if (card.type === 'yeol') {
      if (card.isGukjin && rules.gukjin === 'pi') {
        pi += 2;
        hasGukjin = true;
      } else {
        yeol += 1;
        if (card.isGukjin) hasGukjin = true;
      }
      if (GODORI_SET.has(id)) godori += 1;
      if (id === '2-yeol') has2Yeol = true;
      else if (id === '4-yeol') has4Yeol = true;
      else if (id === '8-yeol') has8Yeol = true;
      else if (id === '12-yeol') has12Yeol = true;
    } else if (card.type === 'tti') {
      tti += 1;
      if (HONGDAN_SET.has(id)) hong += 1;
      else if (CHODAN_SET.has(id)) cho += 1;
      else if (CHEONGDAN_SET.has(id)) cheong += 1;
    } else if (card.type === 'pi') {
      pi += card.piValue;
    }
  }

  const hasGodoriComplete =
    godori === 3 ||
    (rules.biGodori && has8Yeol && has12Yeol && (has2Yeol || has4Yeol));

  return {
    gwang,
    hasBiGwang,
    yeol,
    tti,
    pi,
    hasGukjin,
    has2Yeol,
    has4Yeol,
    has8Yeol,
    has12Yeol,
    hasGodoriComplete,
    godori,
    hong,
    cho,
    cheong,
    teukpiCount,
    baseScore: getBestBaseScore(capturedIds, rules),
  };
}

function evaluatePiValue(piValue, owner, other, level, rules) {
  const before = owner.pi;
  const after = before + piValue;
  const ptsBefore = before >= 10 ? before - 9 : 0;
  const ptsAfter = after >= 10 ? after - 9 : 0;
  const immediatePts = ptsAfter - ptsBefore;

  let score = immediatePts * 5.2;
  const nonScoringPi = piValue - immediatePts;
  if (nonScoringPi > 0) {
    const unit = before >= 7 ? 2.8 : 2.1;
    score += nonScoringPi * unit;
  }

  // Escaping Pibak (moving from 1..pibakMax to >pibakMax) when opponent threatens Pi scoring
  if (
    level >= 3 &&
    rules.pibakMax > 0 &&
    before >= 1 &&
    before <= rules.pibakMax &&
    after > rules.pibakMax &&
    other.pi >= 7
  ) {
    score += 6.0;
  }

  return score;
}

function evaluateYeolCountBonus(owner, rules) {
  if (rules.meongbak && owner.yeol === 6) return 9.5; // Meongbak 2x!
  if (owner.yeol >= 4) return 5.2; // +1 pt
  if (owner.yeol === 3) return 3.2;
  return 2.0;
}

function evaluateTtiCountBonus(owner) {
  if (owner.tti >= 4) return 5.0; // +1 pt
  if (owner.tti === 3) return 2.8;
  return 1.6;
}

function evaluateGodoriCardBonus(cardId, owner, other, rules) {
  if (owner.hasGodoriComplete) return 0;

  if (!rules.biGodori) {
    if (GODORI_SET.has(cardId) && other.godori === 0) {
      if (owner.godori === 2) return 23.0;
      if (owner.godori === 1) return 8.8;
      return 4.6;
    }
    return 0;
  }

  // biGodori enabled: 2-4-8 OR 8-12-(2 or 4)
  if (cardId === '8-yeol') {
    const completes =
      (owner.has2Yeol && owner.has4Yeol) ||
      (owner.has12Yeol && (owner.has2Yeol || owner.has4Yeol));
    if (completes) return 23.0;
    const progress =
      (owner.has2Yeol ? 1 : 0) + (owner.has4Yeol ? 1 : 0) + (owner.has12Yeol ? 1 : 0);
    if (progress >= 1) return 10.5;
    return 6.2;
  }

  if (cardId === '12-yeol') {
    if (other.has8Yeol) return 0;
    if (owner.has8Yeol && (owner.has2Yeol || owner.has4Yeol)) return 23.0;
    if (owner.has8Yeol) return 8.5;
    if (owner.has2Yeol || owner.has4Yeol) return 4.2;
    return 2.4;
  }

  if (cardId === '2-yeol' || cardId === '4-yeol') {
    const otherBird = cardId === '2-yeol' ? owner.has4Yeol : owner.has2Yeol;
    if (owner.has8Yeol && (otherBird || owner.has12Yeol)) return 23.0;
    if (!other.has8Yeol) {
      if (owner.has8Yeol || owner.has12Yeol || otherBird) return 8.8;
      return 4.6;
    }
  }

  return 0;
}

/**
 * Estimates marginal value of acquiring `cardId` for `owner` against `other`.
 */
function evaluateCardFor(cardId, owner, other, level, rules) {
  const card = getCard(cardId);

  if (card.type === 'gwang') {
    const biPenalty = card.isBiGwang ? 1.3 : 0;
    let val = 6.8 - biPenalty;
    if (owner.gwang === 1) val = 8.2 - biPenalty;
    else if (owner.gwang === 2) val = card.isBiGwang || owner.hasBiGwang ? 12.5 : 15.5;
    else if (owner.gwang === 3) val = 11.5;
    else if (owner.gwang >= 4) val = 36.0;

    // Anti-Gwangbak defense: taking first gwang when opponent has 2+ gwang
    if (level >= 3 && rules.gwangbak && owner.gwang === 0 && other.gwang >= 2) {
      val += 5.5;
    }
    return val;
  }

  if (card.type === 'yeol') {
    let val = evaluateYeolCountBonus(owner, rules);
    val += evaluateGodoriCardBonus(cardId, owner, other, rules);

    if (card.isGukjin) {
      const piModeVal = evaluatePiValue(2, owner, other, level, rules);
      if (rules.gukjin === 'pi') {
        val = piModeVal;
      } else if (rules.gukjin === 'auto') {
        val = Math.max(val, piModeVal) + 2.6;
      }
    } else if (rules.choPigSsangpi && CHO_PIG_SET.has(cardId)) {
      const piModeVal = evaluatePiValue(2, owner, other, level, rules);
      val = Math.max(val, piModeVal) + 1.6;
    }

    if (rules.teukpi && TEUKPI_SET.has(cardId) && other.teukpiCount === 0) {
      if (owner.teukpiCount === 2) val += 16.0;
      else if (owner.teukpiCount === 1) val += 5.5;
      else val += 2.5;
    }

    return val;
  }

  if (card.type === 'tti') {
    let val = evaluateTtiCountBonus(owner);
    const danScale = rules.danScore / 3;
    if (card.ribbon === 'hong' && other.hong === 0) {
      if (owner.hong === 2) val += 14.5 * danScale;
      else if (owner.hong === 1) val += 5.8 * danScale;
      else val += 3.0 * danScale;
    } else if (card.ribbon === 'cho' && other.cho === 0) {
      if (owner.cho === 2) val += 14.5 * danScale;
      else if (owner.cho === 1) val += 5.8 * danScale;
      else val += 3.0 * danScale;
    } else if (card.ribbon === 'cheong' && other.cheong === 0) {
      if (owner.cheong === 2) val += 14.5 * danScale;
      else if (owner.cheong === 1) val += 5.8 * danScale;
      else val += 3.0 * danScale;
    }
    return val;
  }

  // Pi (including ssangpi, threepi, bonus)
  let val = evaluatePiValue(card.piValue, owner, other, level, rules);
  if (rules.teukpi && TEUKPI_SET.has(cardId) && other.teukpiCount === 0) {
    if (owner.teukpiCount === 2) val += 16.0;
    else if (owner.teukpiCount === 1) val += 5.5;
    else val += 2.5;
  }
  return val;
}

/**
 * Combined gain of capturing a card (own benefit + blocking most threatening opponent in Level 3).
 */
function evaluateCaptureCard(cardId, selfInfo, threatOppInfo, level, rules) {
  const selfVal = evaluateCardFor(cardId, selfInfo, threatOppInfo, level, rules);
  if (level < 3) {
    return selfVal;
  }
  const oppVal = evaluateCardFor(cardId, threatOppInfo, selfInfo, 3, rules);
  return selfVal + oppVal * 0.65;
}

function buildUnseenInfo(view, opponents, rules) {
  const seen = new Set();
  for (const id of view.self.hand) seen.add(id);
  for (const id of view.self.captured) seen.add(id);
  for (const opp of opponents) {
    for (const id of opp.captured) seen.add(id);
  }
  for (const pile of view.table) {
    for (const id of pile.cards) seen.add(id);
    for (const id of pile.bonusCards) seen.add(id);
  }
  if (view.pendingTurn) {
    if (view.pendingTurn.handCard) seen.add(view.pendingTurn.handCard);
    for (const id of view.pendingTurn.bombCards) seen.add(id);
    if (view.pendingTurn.flippedCard) seen.add(view.pendingTurn.flippedCard);
    for (const id of view.pendingTurn.flippedBonusCards) seen.add(id);
  }

  const deckIds = getDeckIds(rules.bonusCards);
  const unseenByMonth = new Map();
  let unseenTotal = 0;
  for (let i = 0; i < deckIds.length; i += 1) {
    const id = deckIds[i];
    if (!seen.has(id)) {
      unseenTotal += 1;
      const month = getCardMonth(id);
      if (month !== null) {
        let list = unseenByMonth.get(month);
        if (!list) {
          list = [];
          unseenByMonth.set(month, list);
        }
        list.push(id);
      }
    }
  }

  return { unseenByMonth, unseenTotal };
}

function pickRandom(items, rng) {
  const idx = Math.floor(rng() * items.length);
  return items[Math.min(idx, items.length - 1)];
}

function chooseLevel1(view, legalActions, rng) {
  if (view.phase === 'goStop') {
    return { type: 'stop' };
  }

  if (view.phase === 'chooseMatch') {
    return pickRandom(legalActions, rng);
  }

  // play phase: 30% completely random
  if (rng() < 0.3) {
    return pickRandom(legalActions, rng);
  }

  const tableMonths = new Set(view.table.map((p) => p.month));
  const capturingActions = legalActions.filter((action) => {
    if (action.type === 'bomb') return true;
    if (action.type === 'play') {
      if (isBonusCard(action.cardId)) return true;
      const month = getCardMonth(action.cardId);
      return month !== null && tableMonths.has(month);
    }
    return false;
  });

  if (capturingActions.length > 0) {
    return pickRandom(capturingActions, rng);
  }

  return pickRandom(legalActions, rng);
}

function estimatePiStealValue(selfInfo, oppInfos, level, rules) {
  let total = 0;
  for (let i = 0; i < oppInfos.length; i += 1) {
    const oppInfo = oppInfos[i];
    if (oppInfo.pi === 0) continue;
    let val = 4.8;
    if (selfInfo.pi >= 9) val += 2.8;
    if (level >= 3 && rules.pibakMax > 0) {
      if (oppInfo.pi >= rules.pibakMax + 1 && oppInfo.pi <= rules.pibakMax + 4) {
        val += 2.2;
      }
      if (selfInfo.pi === rules.pibakMax && oppInfo.pi >= 7) {
        val += 2.5;
      }
    }
    total += val;
  }
  return total;
}

function evaluateBestPairOption(options, selfInfo, threatOppInfo, level, rules) {
  let bestVal = -Infinity;
  let bestId = options[0];
  for (let i = 0; i < options.length; i += 1) {
    const v = evaluateCaptureCard(options[i], selfInfo, threatOppInfo, level, rules);
    if (v > bestVal) {
      bestVal = v;
      bestId = options[i];
    }
  }
  return { bestId, bestVal };
}

function scorePlayAction(
  action,
  view,
  selfInfo,
  opponents,
  oppInfos,
  threatOppInfo,
  handMonthCounts,
  unseenInfo,
  level,
  rules,
) {
  const selfTurnsAfter = view.self.hand.length + view.self.freeFlipTurns - 1;
  const isLastTurn = selfTurnsAfter <= 0;
  const stealUnit = estimatePiStealValue(selfInfo, oppInfos, level, rules);
  const totalOppHandCount = opponents.reduce((sum, o) => sum + o.handCount, 0);

  if (action.type === 'bomb') {
    const pile = findTablePile(view.table, action.month);
    let score = 16.0; // 2x multiplier + 2 free flip turns
    const bombCards = [];
    for (const id of view.self.hand) {
      if (getCardMonth(id) === action.month) {
        bombCards.push(id);
        score += evaluateCaptureCard(id, selfInfo, threatOppInfo, level, rules);
      }
    }
    if (pile) {
      for (const id of pile.cards) {
        bombCards.push(id);
        score += evaluateCaptureCard(id, selfInfo, threatOppInfo, level, rules);
      }
      for (const id of pile.bonusCards) {
        bombCards.push(id);
        score += evaluateCaptureCard(id, selfInfo, threatOppInfo, level, rules);
      }
    }
    score += stealUnit;
    // Month 12 bomb captures gwang + yeol + tti + pi -> baekhwajeom!
    if (rules.baekhwajeom && action.month === 12) {
      score += stealUnit;
    }
    return score;
  }

  if (action.type === 'flip') {
    return level >= 3 ? 2.4 : 1.5;
  }

  // action.type === 'play'
  const cardId = action.cardId;

  if (isBonusCard(cardId)) {
    let score =
      26.0 + evaluateCaptureCard(cardId, selfInfo, threatOppInfo, level, rules) + stealUnit;
    const allOppsZeroPi = oppInfos.every((o) => o.pi === 0);
    if (
      level >= 3 &&
      allOppsZeroPi &&
      view.self.hand.length >= 3 &&
      view.deckCount >= 4
    ) {
      score -= 14.0;
    }
    return score;
  }

  const month = getCardMonth(cardId);
  const pile = findTablePile(view.table, month);
  const tableCount = pile ? pile.cards.length : 0;
  const cardSelfVal = evaluateCardFor(cardId, selfInfo, threatOppInfo, level, rules);

  if (tableCount === 3) {
    let score = evaluateCaptureCard(cardId, selfInfo, threatOppInfo, level, rules);
    for (const id of pile.cards) {
      score += evaluateCaptureCard(id, selfInfo, threatOppInfo, level, rules);
    }
    for (const id of pile.bonusCards) {
      score += evaluateCaptureCard(id, selfInfo, threatOppInfo, level, rules);
    }
    if (!isLastTurn) {
      const stealCount = pile.ppukOwner === view.playerIndex ? rules.selfPpukPi : 1;
      score += stealUnit * stealCount;
    }
    if (view.table.length === 1 && !isLastTurn && rules.sweepSteal) {
      score += stealUnit * 0.65;
    }
    if (rules.baekhwajeom && month === 12) {
      score += stealUnit;
    }
    return score + 5.0;
  }

  if (tableCount === 2) {
    const { bestVal, bestId } = evaluateBestPairOption(
      pile.cards,
      selfInfo,
      threatOppInfo,
      level,
      rules,
    );
    let score = evaluateCaptureCard(cardId, selfInfo, threatOppInfo, level, rules) + bestVal + 2.8;

    if (level >= 3 && view.deckCount > 0 && unseenInfo) {
      const unseenList = unseenInfo.unseenByMonth.get(month) || [];
      const tdadakProb = unseenList.length / Math.max(1, unseenInfo.unseenTotal);
      const otherTableId = pile.cards[0] === bestId ? pile.cards[1] : pile.cards[0];
      const otherVal = evaluateCaptureCard(otherTableId, selfInfo, threatOppInfo, 3, rules);
      const tdadakStealBonus = !isLastTurn && rules.ttadakSteal ? stealUnit : 0;
      score += tdadakProb * (otherVal + tdadakStealBonus + 3.0);
    }
    return score;
  }

  if (tableCount === 1) {
    const tableCardId = pile.cards[0];
    let captureVal =
      evaluateCaptureCard(cardId, selfInfo, threatOppInfo, level, rules) +
      evaluateCaptureCard(tableCardId, selfInfo, threatOppInfo, level, rules);
    for (const id of pile.bonusCards) {
      captureVal += evaluateCaptureCard(id, selfInfo, threatOppInfo, level, rules);
    }

    if (view.table.length === 1 && !isLastTurn && rules.sweepSteal) {
      captureVal += stealUnit * 0.55;
    }

    if (level >= 3 && view.deckCount > 0 && unseenInfo) {
      const unseenList = unseenInfo.unseenByMonth.get(month) || [];
      const ppukProb = unseenList.length / Math.max(1, unseenInfo.unseenTotal);

      if (rules.threePpukWin && view.self.ppukCount === 2) {
        captureVal += ppukProb * 32.0;
      } else {
        const ppukCost = captureVal * 0.9 + 7.5 + stealUnit * 0.7;
        let firstPpukUpside = 0;
        if (rules.firstPpukPoints > 0) {
          const turns = view.self.turnsTaken ?? 0;
          const streak = view.self.firstPpukStreak ?? 0;
          if (turns === 0) {
            firstPpukUpside = rules.firstPpukPoints * oppInfos.length * 1.4;
          } else if (turns === 1 && streak === 1) {
            firstPpukUpside = rules.firstPpukPoints * 2 * oppInfos.length * 1.4;
          } else if (turns === 2 && streak === 2) {
            firstPpukUpside = rules.firstPpukPoints * 4 * oppInfos.length * 1.4;
          }
        }
        captureVal += ppukProb * (firstPpukUpside - ppukCost);
      }
    }

    if (level >= 3 && (handMonthCounts.get(month) || 0) === 2) {
      captureVal += 1.2;
    }

    return captureVal;
  }

  // tableCount === 0: Discard
  const handCountInMonth = handMonthCounts.get(month) || 1;
  let score = -cardSelfVal * 0.95;

  if (action.shake) {
    score += 9.5;
  } else if (rules.shake && handCountInMonth === 3 && !view.self.shakenMonths.includes(month)) {
    score -= 10.0;
  }

  if (handCountInMonth === 2) {
    score += 2.2;
  }

  if (level >= 3 && unseenInfo) {
    const unseenList = unseenInfo.unseenByMonth.get(month) || [];
    const unseenTotal = Math.max(1, unseenInfo.unseenTotal);

    if (unseenList.length === 0) {
      score += 7.5;
      if (handCountInMonth === 2) {
        score += 4.0;
      }
    } else {
      const pNotInOpp = Math.max(0, 1 - totalOppHandCount / unseenTotal);
      const oppHoldProb = 1 - pNotInOpp ** unseenList.length;

      let maxUnseenOppVal = 0;
      let sumUnseenSelfVal = 0;
      for (let i = 0; i < unseenList.length; i += 1) {
        const uid = unseenList[i];
        const ov = evaluateCardFor(uid, threatOppInfo, selfInfo, 3, rules);
        if (ov > maxUnseenOppVal) maxUnseenOppVal = ov;
        sumUnseenSelfVal += evaluateCardFor(uid, selfInfo, threatOppInfo, 3, rules);
      }

      const oppGainOnHandCard = evaluateCardFor(cardId, threatOppInfo, selfInfo, 3, rules);
      const feedDanger = oppHoldProb * (oppGainOnHandCard * 1.1 + maxUnseenOppVal * 0.8);
      score -= feedDanger;

      if (view.deckCount > 0) {
        const jjokProb = unseenList.length / unseenTotal;
        const avgUnseenSelf = sumUnseenSelfVal / unseenList.length;
        const jjokStealBonus = !isLastTurn && rules.jjokSteal ? stealUnit : 0;
        score += jjokProb * (cardSelfVal + avgUnseenSelf + jjokStealBonus);
      }
    }
  } else {
    const oppVal = evaluateCardFor(cardId, threatOppInfo, selfInfo, 2, rules);
    score -= oppVal * 0.35;
  }

  return score;
}

function countSelfScoringPotential(view, selfInfo) {
  const tableMonths = new Set(view.table.map((p) => p.month));
  let matchingInHand = 0;
  let hasBonusInHand = false;
  let guaranteedPoints = 0;

  for (const id of view.self.hand) {
    if (isBonusCard(id)) {
      hasBonusInHand = true;
      if (selfInfo.pi + getCard(id).piValue >= 10) {
        guaranteedPoints += 1;
      }
      continue;
    }
    const month = getCardMonth(id);
    if (month !== null && tableMonths.has(month)) {
      matchingInHand += 1;
      const pile = findTablePile(view.table, month);
      if (pile && (pile.cards.length >= 2 || pile.cards.length === 1)) {
        const card = getCard(id);
        const tableCard = getCard(pile.cards[0]);
        if ((card.type === 'pi' || tableCard.type === 'pi') && selfInfo.pi >= 9) {
          guaranteedPoints += 1;
        }
        if ((card.type === 'yeol' || tableCard.type === 'yeol') && selfInfo.yeol >= 4) {
          guaranteedPoints += 1;
        }
        if ((card.type === 'tti' || tableCard.type === 'tti') && selfInfo.tti >= 4) {
          guaranteedPoints += 1;
        }
      }
    }
  }

  let easySignals = 0;
  if (hasBonusInHand) easySignals += 2;
  if (matchingInHand >= 2) easySignals += 2;
  else if (matchingInHand === 1) easySignals += 1;
  if (guaranteedPoints >= 1) easySignals += 1;
  if (selfInfo.pi >= 9) easySignals += 1;
  if (selfInfo.tti >= 4) easySignals += 1;
  if (selfInfo.yeol >= 4) easySignals += 1;

  return { matchingInHand, hasBonusInHand, guaranteedPoints, easySignals };
}

function estimateOpponentNearThreat(selfInfo, oppInfo, rules) {
  let threat = 0;
  if (!oppInfo.hasGodoriComplete) {
    if (oppInfo.godori === 2 && selfInfo.godori === 0) threat += 5;
    else if (
      rules.biGodori &&
      oppInfo.has8Yeol &&
      (oppInfo.has12Yeol || oppInfo.has2Yeol || oppInfo.has4Yeol)
    ) {
      threat += 4;
    }
  }
  const danThreat = rules.danScore >= 5 ? 5 : 3;
  if (oppInfo.hong === 2 && selfInfo.hong === 0) threat += danThreat;
  if (oppInfo.cho === 2 && selfInfo.cho === 0) threat += danThreat;
  if (oppInfo.cheong === 2 && selfInfo.cheong === 0) threat += danThreat;
  if (oppInfo.gwang >= 2) threat += 3;
  if (oppInfo.pi >= 8) threat += 2;
  if (oppInfo.yeol >= 4) threat += 2;
  if (oppInfo.tti >= 4) threat += 2;
  if (rules.teukpi && oppInfo.teukpiCount === 2 && selfInfo.teukpiCount === 0) threat += 3;
  return threat;
}

function selectMostThreateningOpponent(opponents, oppInfos, selfInfo, rules) {
  let bestIdx = 0;
  let bestThreat = -Infinity;

  for (let i = 0; i < opponents.length; i += 1) {
    const opp = opponents[i];
    const info = oppInfos[i];
    const turns = opp.handCount + opp.freeFlipTurns;

    let threat = info.baseScore * 2.0 + estimateOpponentNearThreat(selfInfo, info, rules);
    if (opp.goCount > 0) threat += 10 + opp.goCount * 4;
    if (rules.threePpukWin && opp.ppukCount >= 2) threat += 12;
    if (turns === 0 && opp.goCount === 0) threat *= 0.2;

    if (threat > bestThreat) {
      bestThreat = threat;
      bestIdx = i;
    }
  }

  return { opp: opponents[bestIdx], info: oppInfos[bestIdx] };
}

function buildSettlementPlayersFromView(view, opponents) {
  const playerCount = getViewPlayerCount(view);
  const players = Array(playerCount);
  players[view.playerIndex] = view.self;
  for (let i = 0; i < opponents.length; i += 1) {
    const opp = opponents[i];
    const idx = typeof opp.index === 'number' ? opp.index : (view.playerIndex + i + 1) % playerCount;
    players[idx] = opp;
  }
  return players;
}

function chooseGoStop(view, selfInfo, opponents, oppInfos, threatOpp, threatOppInfo, level, rules) {
  // If any opponent already went Go, lock in the win (and Gobak if enabled)!
  if (opponents.some((o) => o.goCount > 0)) {
    return { type: 'stop' };
  }

  const selfTurns = view.self.hand.length + view.self.freeFlipTurns;
  const maxOppTurns = Math.max(0, ...opponents.map((o) => o.handCount + o.freeFlipTurns));
  const selfScore = selfInfo.baseScore;
  const oppScore = threatOppInfo.baseScore;
  const potential = countSelfScoringPotential(view, selfInfo);

  // Scale thresholds when winScore < 7 (e.g., 3-player 3-point or 5-point game)
  const winScore = rules.winScore;
  const oppSafeScoreLv2 = winScore >= 7 ? 3 : Math.max(1, winScore - 2);
  const selfMaxForGoLv2 = winScore + 2;

  if (level === 2) {
    if (
      selfTurns >= 3 &&
      view.self.goCount < 2 &&
      selfScore <= selfMaxForGoLv2 &&
      oppScore <= oppSafeScoreLv2 &&
      threatOppInfo.godori < 2 &&
      threatOppInfo.gwang < 2 &&
      threatOppInfo.pi < 8 &&
      potential.easySignals >= 2
    ) {
      return { type: 'go' };
    }
    return { type: 'stop' };
  }

  // Level 3: evaluate exact current payout and most threatening opponent's scoring potential
  if (rules.threePpukWin && opponents.some((o) => o.ppukCount >= 2)) {
    return { type: 'stop' };
  }

  const allPlayers = buildSettlementPlayersFromView(view, opponents);
  const settlement = calculateSettlement({
    winner: view.playerIndex,
    players: allPlayers,
    stakeMultiplier: view.stakeMultiplier,
    pointValue: view.pointValue,
    reason: 'stop',
    rules,
    sidePayments: view.sidePayments,
  });

  // No opponent has turns left: zero gobak risk, only watch out for nagari
  if (maxOppTurns === 0) {
    if (selfTurns >= 2 && potential.easySignals >= 2) {
      return { type: 'go' };
    }
    if (selfTurns >= 1 && potential.hasBonusInHand && selfInfo.pi >= 8) {
      return { type: 'go' };
    }
    return { type: 'stop' };
  }

  const oppDanger = oppScore + estimateOpponentNearThreat(selfInfo, threatOppInfo, rules);
  const playerFactor = getViewPlayerCount(view) === 3 ? 2 : 1;

  // Already huge score at 3+ Go: lock it in
  if (view.self.goCount >= 3 && settlement.finalScore >= 24 * playerFactor) {
    return { type: 'stop' };
  }

  const maxOppFor3Go = winScore >= 7 ? 2 : Math.max(0, winScore - 2);
  const maxDangerFor3Go = winScore >= 7 ? 4 : Math.max(2, winScore);

  // Push for 3-Go (2x multiplier!) if dominating and safe
  if (view.self.goCount === 2) {
    if (
      selfTurns >= 3 &&
      oppScore <= maxOppFor3Go &&
      oppDanger <= maxDangerFor3Go &&
      potential.easySignals >= 3
    ) {
      return { type: 'go' };
    }
    return { type: 'stop' };
  }

  const maxOppForGo = winScore >= 7 ? 3 : Math.max(1, winScore - 2);
  const maxDangerForGo = winScore >= 7 ? 5 : Math.max(2, winScore);

  // 0-Go or 1-Go
  if (
    selfTurns >= 3 &&
    oppScore <= maxOppForGo &&
    oppDanger <= maxDangerForGo &&
    potential.easySignals >= 2 &&
    settlement.finalScore <= 18 * playerFactor
  ) {
    return { type: 'go' };
  }

  if (
    view.self.goCount === 0 &&
    selfTurns >= 4 &&
    selfScore <= winScore + 1 &&
    oppScore <= maxOppFor3Go &&
    oppDanger <= maxDangerForGo + 1 &&
    potential.easySignals >= 3 &&
    settlement.finalScore <= 22 * playerFactor
  ) {
    return { type: 'go' };
  }

  return { type: 'stop' };
}

/**
 * Selects a legal action from `view` using the requested AI difficulty level (1, 2, or 3).
 * Operates strictly on `view` without DOM or hidden state access.
 * Works for 2 and 3 players and every rule option.
 */
export function chooseAction(view, level = 2, rng = Math.random) {
  const legalActions = getLegalActionsFromView(view);
  if (legalActions.length === 0) {
    throw new Error(`No legal actions available in phase "${String(view?.phase)}"`);
  }
  if (legalActions.length === 1) {
    return legalActions[0];
  }

  const normalizedLevel = level === 1 || level === 2 || level === 3 ? level : 2;
  const randomFn = typeof rng === 'function' ? rng : Math.random;

  if (normalizedLevel === 1) {
    return chooseLevel1(view, legalActions, randomFn);
  }

  const rules = getViewRules(view);
  const opponents = getViewOpponents(view);
  const selfInfo = summarizeCaptured(view.self.captured, rules);
  const oppInfos = opponents.map((o) => summarizeCaptured(o.captured, rules));
  const { opp: threatOpp, info: threatOppInfo } = selectMostThreateningOpponent(
    opponents,
    oppInfos,
    selfInfo,
    rules,
  );

  if (view.phase === 'goStop') {
    return chooseGoStop(
      view,
      selfInfo,
      opponents,
      oppInfos,
      threatOpp,
      threatOppInfo,
      normalizedLevel,
      rules,
    );
  }

  if (view.phase === 'chooseMatch') {
    const options = legalActions.map((a) => a.cardId);
    const { bestId } = evaluateBestPairOption(
      options,
      selfInfo,
      threatOppInfo,
      normalizedLevel,
      rules,
    );
    return { type: 'chooseMatch', cardId: bestId };
  }

  // play phase (Level 2 & 3)
  const handMonthCounts = countMonthsInHand(view.self.hand);
  const unseenInfo = normalizedLevel >= 3 ? buildUnseenInfo(view, opponents, rules) : null;

  let bestScore = -Infinity;
  let bestActions = [];

  for (let i = 0; i < legalActions.length; i += 1) {
    const action = legalActions[i];
    const score = scorePlayAction(
      action,
      view,
      selfInfo,
      opponents,
      oppInfos,
      threatOppInfo,
      handMonthCounts,
      unseenInfo,
      normalizedLevel,
      rules,
    );

    if (score > bestScore + 1e-9) {
      bestScore = score;
      bestActions = [action];
    } else if (Math.abs(score - bestScore) <= 1e-9) {
      bestActions.push(action);
    }
  }

  if (bestActions.length === 1) {
    return bestActions[0];
  }
  return pickRandom(bestActions, randomFn);
}
