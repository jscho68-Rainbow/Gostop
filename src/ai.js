import { ALL_CARD_IDS, getCard, getCardMonth, isBonusCard } from './cards.js';
import { calculateSettlement, getBestBaseScore } from './scoring.js';

const GODORI_SET = new Set(['2-yeol', '4-yeol', '8-yeol']);
const HONGDAN_SET = new Set(['1-tti', '2-tti', '3-tti']);
const CHODAN_SET = new Set(['4-tti', '5-tti', '7-tti']);
const CHEONGDAN_SET = new Set(['6-tti', '9-tti', '10-tti']);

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

  if (view.phase === 'goStop') {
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
        if (tableCount === 0 && !self.shakenMonths.includes(month)) {
          shakableMonths.add(month);
        } else if (tableCount === 1) {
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
 * Builds an information-safe view for `playerIndex`.
 * Never includes opponent hand card IDs, deck card IDs, or RNG seed.
 */
export function makeView(state, playerIndex) {
  if (playerIndex !== 0 && playerIndex !== 1) {
    throw new Error(`playerIndex must be 0 or 1, got ${String(playerIndex)}`);
  }

  const selfPlayer = state.players[playerIndex];
  const oppPlayer = state.players[1 - playerIndex];

  const view = {
    playerIndex,
    firstPlayer: state.firstPlayer,
    currentPlayer: state.currentPlayer,
    stakeMultiplier: state.stakeMultiplier,
    pointValue: state.pointValue,
    phase: state.phase,
    turnNumber: state.turnNumber,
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
    },
    opponent: {
      handCount: oppPlayer.hand.length,
      captured: oppPlayer.captured.slice(),
      goCount: oppPlayer.goCount,
      lastGoScore: oppPlayer.lastGoScore,
      ppukCount: oppPlayer.ppukCount,
      shakeCount: oppPlayer.shakeCount,
      shakenMonths: oppPlayer.shakenMonths.slice(),
      bombCount: oppPlayer.bombCount,
      freeFlipTurns: oppPlayer.freeFlipTurns,
    },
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

function summarizeCaptured(capturedIds) {
  let gwang = 0;
  let hasBiGwang = false;
  let yeol = 0;
  let tti = 0;
  let pi = 0;
  let hasGukjin = false;
  let godori = 0;
  let hong = 0;
  let cho = 0;
  let cheong = 0;

  for (let i = 0; i < capturedIds.length; i += 1) {
    const id = capturedIds[i];
    const card = getCard(id);
    if (card.type === 'gwang') {
      gwang += 1;
      if (card.isBiGwang) hasBiGwang = true;
    } else if (card.type === 'yeol') {
      yeol += 1;
      if (card.isGukjin) hasGukjin = true;
      if (GODORI_SET.has(id)) godori += 1;
    } else if (card.type === 'tti') {
      tti += 1;
      if (HONGDAN_SET.has(id)) hong += 1;
      else if (CHODAN_SET.has(id)) cho += 1;
      else if (CHEONGDAN_SET.has(id)) cheong += 1;
    } else if (card.type === 'pi') {
      pi += card.piValue;
    }
  }

  return {
    gwang,
    hasBiGwang,
    yeol,
    tti,
    pi,
    hasGukjin,
    godori,
    hong,
    cho,
    cheong,
    baseScore: getBestBaseScore(capturedIds),
  };
}

function evaluatePiValue(piValue, owner, other, level) {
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

  // Escaping Pibak (moving from 1..7 to >=8) when opponent threatens Pi scoring
  if (level >= 3 && before >= 1 && before <= 7 && after >= 8 && other.pi >= 7) {
    score += 6.0;
  }

  return score;
}

function evaluateYeolCountBonus(owner) {
  if (owner.yeol === 6) return 9.5; // Meongbak 2x!
  if (owner.yeol >= 4) return 5.2; // +1 pt
  if (owner.yeol === 3) return 3.2;
  return 2.0;
}

function evaluateTtiCountBonus(owner) {
  if (owner.tti >= 4) return 5.0; // +1 pt
  if (owner.tti === 3) return 2.8;
  return 1.6;
}

/**
 * Estimates marginal value of acquiring `cardId` for `owner` against `other`.
 */
function evaluateCardFor(cardId, owner, other, level) {
  const card = getCard(cardId);

  if (card.type === 'gwang') {
    const biPenalty = card.isBiGwang ? 1.3 : 0;
    let val = 6.8 - biPenalty;
    if (owner.gwang === 1) val = 8.2 - biPenalty;
    else if (owner.gwang === 2) val = (card.isBiGwang || owner.hasBiGwang ? 12.5 : 15.5);
    else if (owner.gwang === 3) val = 11.5;
    else if (owner.gwang >= 4) val = 36.0;

    // Anti-Gwangbak defense: taking first gwang when opponent has 2+ gwang
    if (level >= 3 && owner.gwang === 0 && other.gwang >= 2) {
      val += 5.5;
    }
    return val;
  }

  if (card.type === 'yeol') {
    let val = evaluateYeolCountBonus(owner);
    if (card.isGodori && other.godori === 0) {
      if (owner.godori === 2) val += 23.0;
      else if (owner.godori === 1) val += 8.8;
      else val += 4.6;
    }
    if (card.isGukjin) {
      const piModeVal = evaluatePiValue(2, owner, other, level);
      val = Math.max(val, piModeVal) + 2.6;
    }
    return val;
  }

  if (card.type === 'tti') {
    let val = evaluateTtiCountBonus(owner);
    if (card.ribbon === 'hong' && other.hong === 0) {
      if (owner.hong === 2) val += 14.5;
      else if (owner.hong === 1) val += 5.8;
      else val += 3.0;
    } else if (card.ribbon === 'cho' && other.cho === 0) {
      if (owner.cho === 2) val += 14.5;
      else if (owner.cho === 1) val += 5.8;
      else val += 3.0;
    } else if (card.ribbon === 'cheong' && other.cheong === 0) {
      if (owner.cheong === 2) val += 14.5;
      else if (owner.cheong === 1) val += 5.8;
      else val += 3.0;
    }
    return val;
  }

  // Pi (including ssangpi, threepi, bonus)
  return evaluatePiValue(card.piValue, owner, other, level);
}

/**
 * Combined gain of capturing a card (own benefit + blocking opponent in Level 3).
 */
function evaluateCaptureCard(cardId, selfInfo, oppInfo, level) {
  const selfVal = evaluateCardFor(cardId, selfInfo, oppInfo, level);
  if (level < 3) {
    return selfVal;
  }
  const oppVal = evaluateCardFor(cardId, oppInfo, selfInfo, 3);
  return selfVal + oppVal * 0.65;
}

function buildUnseenInfo(view) {
  const seen = new Set();
  for (const id of view.self.hand) seen.add(id);
  for (const id of view.self.captured) seen.add(id);
  for (const id of view.opponent.captured) seen.add(id);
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

  const unseenByMonth = new Map();
  let unseenTotal = 0;
  for (let i = 0; i < ALL_CARD_IDS.length; i += 1) {
    const id = ALL_CARD_IDS[i];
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

function estimatePiStealValue(selfInfo, oppInfo, level) {
  if (oppInfo.pi === 0) return 0;
  // Stealing 1 pi is both +1 for self and -1 for opponent
  let val = 4.8;
  if (selfInfo.pi >= 9) val += 2.8;
  if (level >= 3) {
    // Keeping opponent in Pibak (<=7) or delaying opponent's 10-pi threshold
    if (oppInfo.pi >= 8 && oppInfo.pi <= 11) val += 2.2;
    if (selfInfo.pi === 7 && oppInfo.pi >= 7) val += 2.5;
  }
  return val;
}

function evaluateBestPairOption(options, selfInfo, oppInfo, level) {
  let bestVal = -Infinity;
  let bestId = options[0];
  for (let i = 0; i < options.length; i += 1) {
    const v = evaluateCaptureCard(options[i], selfInfo, oppInfo, level);
    if (v > bestVal) {
      bestVal = v;
      bestId = options[i];
    }
  }
  return { bestId, bestVal };
}

function scorePlayAction(action, view, selfInfo, oppInfo, handMonthCounts, unseenInfo, level) {
  const selfTurnsAfter = view.self.hand.length + view.self.freeFlipTurns - 1;
  const isLastTurn = selfTurnsAfter <= 0;
  const stealUnit = estimatePiStealValue(selfInfo, oppInfo, level);

  if (action.type === 'bomb') {
    const pile = findTablePile(view.table, action.month);
    let score = 16.0; // 2x multiplier + 2 free flip turns
    for (const id of view.self.hand) {
      if (getCardMonth(id) === action.month) {
        score += evaluateCaptureCard(id, selfInfo, oppInfo, level);
      }
    }
    if (pile) {
      for (const id of pile.cards) {
        score += evaluateCaptureCard(id, selfInfo, oppInfo, level);
      }
      for (const id of pile.bonusCards) {
        score += evaluateCaptureCard(id, selfInfo, oppInfo, level);
      }
    }
    score += stealUnit;
    return score;
  }

  if (action.type === 'flip') {
    // Preserves hand cards and avoids feeding the table; good when no capture is available.
    return level >= 3 ? 2.4 : 1.5;
  }

  // action.type === 'play'
  const cardId = action.cardId;

  if (isBonusCard(cardId)) {
    let score = 26.0 + evaluateCaptureCard(cardId, selfInfo, oppInfo, level) + stealUnit;
    // Level 3: if opponent currently has 0 pi and it's early, waiting 1 turn can gain a free pi steal
    if (
      level >= 3 &&
      oppInfo.pi === 0 &&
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
  const cardSelfVal = evaluateCardFor(cardId, selfInfo, oppInfo, level);

  if (tableCount === 3) {
    // Guaranteed capture of all 4 cards + bonus cards + 1 or 2 pi steal
    let score = evaluateCaptureCard(cardId, selfInfo, oppInfo, level);
    for (const id of pile.cards) {
      score += evaluateCaptureCard(id, selfInfo, oppInfo, level);
    }
    for (const id of pile.bonusCards) {
      score += evaluateCaptureCard(id, selfInfo, oppInfo, level);
    }
    if (!isLastTurn) {
      const stealCount = pile.ppukOwner === view.playerIndex ? 2 : 1;
      score += stealUnit * stealCount;
    }
    if (view.table.length === 1 && !isLastTurn) {
      score += stealUnit * 0.65;
    }
    return score + 5.0;
  }

  if (tableCount === 2) {
    // Guaranteed capture of hand card + best of 2 table cards, zero ppuk risk, tdadak upside
    const { bestVal, bestId } = evaluateBestPairOption(pile.cards, selfInfo, oppInfo, level);
    let score = evaluateCaptureCard(cardId, selfInfo, oppInfo, level) + bestVal + 2.8;

    if (level >= 3 && view.deckCount > 0 && unseenInfo) {
      const unseenList = unseenInfo.unseenByMonth.get(month) || [];
      const tdadakProb = unseenList.length / Math.max(1, unseenInfo.unseenTotal);
      const otherTableId = pile.cards[0] === bestId ? pile.cards[1] : pile.cards[0];
      const otherVal = evaluateCaptureCard(otherTableId, selfInfo, oppInfo, 3);
      score += tdadakProb * (otherVal + (isLastTurn ? 0 : stealUnit) + 3.0);
    }
    return score;
  }

  if (tableCount === 1) {
    // Captures handCard + table card (unless flipped card is same month -> ppuk)
    const tableCardId = pile.cards[0];
    let captureVal =
      evaluateCaptureCard(cardId, selfInfo, oppInfo, level) +
      evaluateCaptureCard(tableCardId, selfInfo, oppInfo, level);
    for (const id of pile.bonusCards) {
      captureVal += evaluateCaptureCard(id, selfInfo, oppInfo, level);
    }

    if (view.table.length === 1 && !isLastTurn) {
      captureVal += stealUnit * 0.55;
    }

    if (level >= 3 && view.deckCount > 0 && unseenInfo) {
      const unseenList = unseenInfo.unseenByMonth.get(month) || [];
      const ppukProb = unseenList.length / Math.max(1, unseenInfo.unseenTotal);

      if (view.self.ppukCount === 2) {
        // 3rd ppuk is an instant 7-point win!
        captureVal += ppukProb * 32.0;
      } else {
        // Ppuk risks losing this capture and giving opponent a 4-card pile + pi steal
        const ppukCost = captureVal * 0.9 + 7.5 + stealUnit * 0.7;
        captureVal -= ppukProb * ppukCost;
      }
    }

    // If holding 2 of this month and 1 is on table, slight extra bonus for locking it in safely
    if (level >= 3 && (handMonthCounts.get(month) || 0) === 2) {
      captureVal += 1.2;
    }

    return captureVal;
  }

  // tableCount === 0: Discard (cannot capture directly unless jjok)
  const handCountInMonth = handMonthCounts.get(month) || 1;
  let score = -cardSelfVal * 0.95;

  // Shaking doubles win multiplier with no downside on loss
  if (action.shake) {
    score += 9.5;
  } else if (handCountInMonth === 3 && !view.self.shakenMonths.includes(month)) {
    // Strictly avoid non-shake when shake is legal for this exact card
    score -= 10.0;
  }

  // Holding 2 of a month lets us potentially recapture next turn
  if (handCountInMonth === 2) {
    score += 2.2;
  }

  if (level >= 3 && unseenInfo) {
    const unseenList = unseenInfo.unseenByMonth.get(month) || [];
    const oppHandCount = view.opponent.handCount;
    const unseenTotal = Math.max(1, unseenInfo.unseenTotal);

    if (unseenList.length === 0) {
      // Dead month: opponent has ZERO cards of this month, 100% safe discard!
      score += 7.5;
      if (handCountInMonth === 2) {
        // Guaranteed self-capture next turn!
        score += 4.0;
      }
    } else {
      // Estimate probability opponent holds at least one unseen card of this month
      const pNotInOpp = Math.max(0, 1 - oppHandCount / unseenTotal);
      const oppHoldProb = 1 - pNotInOpp ** unseenList.length;

      let maxUnseenOppVal = 0;
      let sumUnseenSelfVal = 0;
      for (let i = 0; i < unseenList.length; i += 1) {
        const uid = unseenList[i];
        const ov = evaluateCardFor(uid, oppInfo, selfInfo, 3);
        if (ov > maxUnseenOppVal) maxUnseenOppVal = ov;
        sumUnseenSelfVal += evaluateCardFor(uid, selfInfo, oppInfo, 3);
      }

      const oppGainOnHandCard = evaluateCardFor(cardId, oppInfo, selfInfo, 3);
      const feedDanger = oppHoldProb * (oppGainOnHandCard * 1.1 + maxUnseenOppVal * 0.8);
      score -= feedDanger;

      // Small upside for Jjok if deck flips the same month
      if (view.deckCount > 0) {
        const jjokProb = unseenList.length / unseenTotal;
        const avgUnseenSelf = sumUnseenSelfVal / unseenList.length;
        score += jjokProb * (cardSelfVal + avgUnseenSelf + (isLastTurn ? 0 : stealUnit));
      }
    }
  } else {
    // Level 2 basic discard caution: avoid throwing opponent's needed combos
    const oppVal = evaluateCardFor(cardId, oppInfo, selfInfo, 2);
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
        if (
          (card.type === 'pi' || tableCard.type === 'pi') &&
          selfInfo.pi >= 9
        ) {
          guaranteedPoints += 1;
        }
        if (
          (card.type === 'yeol' || tableCard.type === 'yeol') &&
          selfInfo.yeol >= 4
        ) {
          guaranteedPoints += 1;
        }
        if (
          (card.type === 'tti' || tableCard.type === 'tti') &&
          selfInfo.tti >= 4
        ) {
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

function estimateOpponentNearThreat(selfInfo, oppInfo) {
  let threat = 0;
  if (oppInfo.godori === 2 && selfInfo.godori === 0) threat += 5;
  if (oppInfo.hong === 2 && selfInfo.hong === 0) threat += 3;
  if (oppInfo.cho === 2 && selfInfo.cho === 0) threat += 3;
  if (oppInfo.cheong === 2 && selfInfo.cheong === 0) threat += 3;
  if (oppInfo.gwang >= 2) threat += 3;
  if (oppInfo.pi >= 8) threat += 2;
  if (oppInfo.yeol >= 4) threat += 2;
  if (oppInfo.tti >= 4) threat += 2;
  return threat;
}

function chooseGoStop(view, selfInfo, oppInfo, level) {
  // Already have Gobak 2x on opponent: always lock in the win!
  if (view.opponent.goCount > 0) {
    return { type: 'stop' };
  }

  const selfTurns = view.self.hand.length + view.self.freeFlipTurns;
  const oppTurns = view.opponent.handCount + view.opponent.freeFlipTurns;
  const selfScore = selfInfo.baseScore;
  const oppScore = oppInfo.baseScore;
  const potential = countSelfScoringPotential(view, selfInfo);

  if (level === 2) {
    if (
      selfTurns >= 3 &&
      view.self.goCount < 2 &&
      selfScore <= 9 &&
      oppScore <= 3 &&
      oppInfo.godori < 2 &&
      oppInfo.gwang < 2 &&
      oppInfo.pi < 8 &&
      potential.easySignals >= 2
    ) {
      return { type: 'go' };
    }
    return { type: 'stop' };
  }

  // Level 3: evaluate exact current payout and opponent's scoring potential
  if (view.opponent.ppukCount >= 2) {
    return { type: 'stop' };
  }

  const settlement = calculateSettlement({
    winner: view.playerIndex,
    loser: 1 - view.playerIndex,
    winnerPlayer: view.self,
    loserPlayer: view.opponent,
    stakeMultiplier: view.stakeMultiplier,
    pointValue: view.pointValue,
    reason: 'stop',
  });

  // Opponent has no turns left: zero gobak risk, only watch out for nagari
  if (oppTurns === 0) {
    if (selfTurns >= 2 && potential.easySignals >= 2) {
      return { type: 'go' };
    }
    if (selfTurns >= 1 && (potential.hasBonusInHand && selfInfo.pi >= 8)) {
      return { type: 'go' };
    }
    return { type: 'stop' };
  }

  const oppDanger = oppScore + estimateOpponentNearThreat(selfInfo, oppInfo);

  // Already huge score at 3+ Go: lock it in
  if (view.self.goCount >= 3 && settlement.finalScore >= 24) {
    return { type: 'stop' };
  }

  // Push for 3-Go (2x multiplier!) if dominating and safe
  if (view.self.goCount === 2) {
    if (
      selfTurns >= 3 &&
      oppScore <= 2 &&
      oppDanger <= 4 &&
      potential.easySignals >= 3
    ) {
      return { type: 'go' };
    }
    return { type: 'stop' };
  }

  // 0-Go or 1-Go
  if (
    selfTurns >= 3 &&
    oppScore <= 3 &&
    oppDanger <= 5 &&
    potential.easySignals >= 2 &&
    settlement.finalScore <= 18
  ) {
    return { type: 'go' };
  }

  if (
    view.self.goCount === 0 &&
    selfTurns >= 4 &&
    selfScore <= 8 &&
    oppScore <= 2 &&
    oppDanger <= 6 &&
    potential.easySignals >= 3 &&
    settlement.finalScore <= 22
  ) {
    return { type: 'go' };
  }

  return { type: 'stop' };
}

/**
 * Selects a legal action from `view` using the requested AI difficulty level (1, 2, or 3).
 * Operates strictly on `view` without DOM or hidden state access.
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

  const selfInfo = summarizeCaptured(view.self.captured);
  const oppInfo = summarizeCaptured(view.opponent.captured);

  if (view.phase === 'goStop') {
    return chooseGoStop(view, selfInfo, oppInfo, normalizedLevel);
  }

  if (view.phase === 'chooseMatch') {
    const options = legalActions.map((a) => a.cardId);
    const { bestId } = evaluateBestPairOption(options, selfInfo, oppInfo, normalizedLevel);
    return { type: 'chooseMatch', cardId: bestId };
  }

  // play phase (Level 2 & 3)
  const handMonthCounts = countMonthsInHand(view.self.hand);
  const unseenInfo = normalizedLevel >= 3 ? buildUnseenInfo(view) : null;

  let bestScore = -Infinity;
  let bestActions = [];

  for (let i = 0; i < legalActions.length; i += 1) {
    const action = legalActions[i];
    const score = scorePlayAction(
      action,
      view,
      selfInfo,
      oppInfo,
      handMonthCounts,
      unseenInfo,
      normalizedLevel,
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
