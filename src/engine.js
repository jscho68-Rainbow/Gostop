import {
  createRng,
  getCard,
  getCardMonth,
  getDeckIds,
  isBonusCard,
  shuffle,
} from './cards.js';
import { DEFAULT_RULES, normalizeRules } from './rules.js';
import {
  calculateSettlement,
  getBestBaseScore,
  hasTeukpiCards,
} from './scoring.js';

function getEffectiveRules(state) {
  const playerCount = Array.isArray(state?.players) ? state.players.length : 2;
  return state?.rules ? normalizeRules(state.rules, playerCount) : DEFAULT_RULES(playerCount);
}

function createEmptyPlayer(overrides = {}) {
  return {
    hand: overrides.hand ? overrides.hand.slice() : [],
    captured: overrides.captured ? overrides.captured.slice() : [],
    goCount: overrides.goCount ?? 0,
    lastGoScore: overrides.lastGoScore ?? 0,
    ppukCount: overrides.ppukCount ?? 0,
    shakeCount: overrides.shakeCount ?? 0,
    shakenMonths: overrides.shakenMonths ? overrides.shakenMonths.slice() : [],
    bombCount: overrides.bombCount ?? 0,
    freeFlipTurns: overrides.freeFlipTurns ?? 0,
    turnsTaken: overrides.turnsTaken ?? 0,
    firstPpukStreak: overrides.firstPpukStreak ?? 0,
    hasThreePairs: Boolean(overrides.hasThreePairs),
    teukpiClaimed: Boolean(overrides.teukpiClaimed),
  };
}

function clonePendingTurn(pt) {
  if (!pt) return null;
  return {
    kind: pt.kind,
    handCard: pt.handCard,
    bombCards: pt.bombCards ? pt.bombCards.slice() : [],
    bombMonth: pt.bombMonth ?? null,
    flippedCard: pt.flippedCard,
    flippedBonusCards: pt.flippedBonusCards ? pt.flippedBonusCards.slice() : [],
    choices: pt.choices.map((c) => ({
      source: c.source,
      cardId: c.cardId,
      month: c.month,
      options: c.options.slice(),
    })),
    chosen: { ...pt.chosen },
  };
}

function cloneState(state) {
  const playerCount = state.players.length;
  const rules = getEffectiveRules(state);
  const sidePayments =
    Array.isArray(state.sidePayments) && state.sidePayments.length === playerCount
      ? state.sidePayments.slice()
      : Array(playerCount).fill(0);

  return {
    seed: state.seed,
    firstPlayer: state.firstPlayer,
    currentPlayer: state.currentPlayer,
    stakeMultiplier: state.stakeMultiplier,
    pointValue: state.pointValue,
    phase: state.phase,
    turnNumber: state.turnNumber,
    rules,
    sidePayments,
    turnCaptured: Array.isArray(state.turnCaptured) ? state.turnCaptured.slice() : [],
    openingEvents: Array.isArray(state.openingEvents)
      ? state.openingEvents.map((e) => ({ ...e }))
      : [],
    deck: state.deck.slice(),
    table: state.table.map((pile) => ({
      month: pile.month,
      cards: pile.cards.slice(),
      bonusCards: pile.bonusCards.slice(),
      ppukOwner: pile.ppukOwner,
    })),
    players: state.players.map((p) => ({
      hand: p.hand.slice(),
      captured: p.captured.slice(),
      goCount: p.goCount,
      lastGoScore: p.lastGoScore,
      ppukCount: p.ppukCount,
      shakeCount: p.shakeCount,
      shakenMonths: p.shakenMonths.slice(),
      bombCount: p.bombCount,
      freeFlipTurns: p.freeFlipTurns,
      turnsTaken: p.turnsTaken ?? 0,
      firstPpukStreak: p.firstPpukStreak ?? 0,
      hasThreePairs: Boolean(p.hasThreePairs),
      teukpiClaimed: Boolean(p.teukpiClaimed),
    })),
    pendingTurn: clonePendingTurn(state.pendingTurn),
    result: state.result ? JSON.parse(JSON.stringify(state.result)) : null,
  };
}

function hasRemainingAction(player) {
  return player.hand.length > 0 || player.freeFlipTurns > 0;
}

function buildTablePilesFromCardIds(cardIds) {
  const byMonth = new Map();
  for (const id of cardIds) {
    const card = getCard(id);
    if (card.isBonus) {
      throw new Error(`Bonus card cannot be placed directly as a standalone table pile: ${id}`);
    }
    let pile = byMonth.get(card.month);
    if (!pile) {
      pile = { month: card.month, cards: [], bonusCards: [], ppukOwner: null };
      byMonth.set(card.month, pile);
    }
    pile.cards.push(id);
  }
  return Array.from(byMonth.values()).sort((a, b) => a.month - b.month);
}

function normalizeTableInput(tableInput) {
  if (!tableInput || tableInput.length === 0) return [];
  const looseCards = [];
  const pilesByMonth = new Map();

  for (const entry of tableInput) {
    if (typeof entry === 'string') {
      looseCards.push(entry);
    } else if (entry && typeof entry === 'object') {
      const month = entry.month ?? getCardMonth(entry.cards[0]);
      if (pilesByMonth.has(month)) {
        throw new Error(`Duplicate table pile for month ${month}`);
      }
      for (const id of entry.cards) getCard(id);
      const bonusCards = entry.bonusCards ? entry.bonusCards.slice() : [];
      for (const id of bonusCards) {
        if (!isBonusCard(id)) {
          throw new Error(`Non-bonus card in bonusCards: ${id}`);
        }
      }
      pilesByMonth.set(month, {
        month,
        cards: entry.cards.slice(),
        bonusCards,
        ppukOwner: entry.ppukOwner ?? null,
      });
    } else {
      throw new Error('Invalid table entry');
    }
  }

  for (const id of looseCards) {
    const card = getCard(id);
    if (card.isBonus) {
      throw new Error(`Bonus card cannot be placed directly on table: ${id}`);
    }
    let pile = pilesByMonth.get(card.month);
    if (!pile) {
      pile = { month: card.month, cards: [], bonusCards: [], ppukOwner: null };
      pilesByMonth.set(card.month, pile);
    }
    pile.cards.push(id);
  }

  return Array.from(pilesByMonth.values()).sort((a, b) => a.month - b.month);
}

function findPileIndex(table, month) {
  return table.findIndex((p) => p.month === month);
}

function findPile(table, month) {
  return table.find((p) => p.month === month) || null;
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

function findChongtongMonth(hand) {
  const counts = countMonthsInHand(hand);
  for (const [month, count] of counts.entries()) {
    if (count === 4) return month;
  }
  return null;
}

function countPairGroups(hand) {
  const counts = countMonthsInHand(hand);
  let pairs = 0;
  for (const count of counts.values()) {
    pairs += Math.floor(count / 2);
  }
  return pairs;
}

function countPiCardsInHand(hand) {
  let count = 0;
  for (const id of hand) {
    if (getCard(id).type === 'pi') {
      count += 1;
    }
  }
  return count;
}

function applyImmediateReward(sidePayments, pointValue, playerIdx, points, kind, events) {
  if (points <= 0) return;
  const amountPerOther = points * pointValue;
  const n = sidePayments.length;
  for (let i = 0; i < n; i += 1) {
    if (i === playerIdx) {
      sidePayments[i] += amountPerOther * (n - 1);
    } else {
      sidePayments[i] -= amountPerOther;
    }
  }
  events.push({
    type: 'reward',
    kind,
    player: playerIdx,
    points,
  });
}

function stealPi(victimCaptured, thiefCaptured, cardCount) {
  let remaining = cardCount;
  const stolen = [];
  while (remaining > 0) {
    let idx = victimCaptured.findIndex((id) => getCard(id).piValue === 1);
    if (idx === -1) idx = victimCaptured.findIndex((id) => getCard(id).piValue === 2);
    if (idx === -1) idx = victimCaptured.findIndex((id) => getCard(id).piValue === 3);
    if (idx === -1) break;
    const [cardId] = victimCaptured.splice(idx, 1);
    thiefCaptured.push(cardId);
    stolen.push(cardId);
    remaining -= 1;
  }
  return stolen;
}

function performPiSteal(state, toPlayer, amount, reason, events) {
  if (amount <= 0) return [];
  const n = state.players.length;
  const allStolen = [];
  for (let offset = 1; offset < n; offset += 1) {
    const fromPlayer = (toPlayer + offset) % n;
    const stolen = stealPi(
      state.players[fromPlayer].captured,
      state.players[toPlayer].captured,
      amount,
    );
    if (stolen.length > 0) {
      events.push({
        type: 'stealPi',
        reason,
        from: fromPlayer,
        to: toPlayer,
        cards: stolen,
      });
      allStolen.push(...stolen);
    }
  }
  return allStolen;
}

function checkAndTriggerTeukpi(state, playerIdx, rules, events) {
  if (!rules.teukpi) return;
  const player = state.players[playerIdx];
  if (player.teukpiClaimed) return;
  if (hasTeukpiCards(player.captured)) {
    player.teukpiClaimed = true;
    events.push({ type: 'teukpi', player: playerIdx });
    performPiSteal(state, playerIdx, 1, 'teukpi', events);
  }
}

function hasAllFourCardTypes(cardIds) {
  let hasGwang = false;
  let hasYeol = false;
  let hasTti = false;
  let hasPi = false;
  for (const id of cardIds) {
    const type = getCard(id).type;
    if (type === 'gwang') hasGwang = true;
    else if (type === 'yeol') hasYeol = true;
    else if (type === 'tti') hasTti = true;
    else if (type === 'pi') hasPi = true;
  }
  return hasGwang && hasYeol && hasTti && hasPi;
}

function drawFlipFromDeck(deck, player, events) {
  const flippedBonusCards = [];
  let flippedCard = null;
  while (deck.length > 0) {
    const drawn = deck.shift();
    if (isBonusCard(drawn)) {
      flippedBonusCards.push(drawn);
      events.push({ type: 'flipBonus', player, cardId: drawn });
    } else {
      flippedCard = drawn;
      events.push({ type: 'flipCard', player, cardId: drawn });
      break;
    }
  }
  return { flippedCard, flippedBonusCards };
}

function validateDeckList(deckIds, expectedDeckIds) {
  if (!Array.isArray(deckIds) || deckIds.length !== expectedDeckIds.length) {
    throw new Error(`initialDeck must contain exactly ${expectedDeckIds.length} cards`);
  }
  const expectedSet = new Set(expectedDeckIds);
  const seen = new Set();
  for (const id of deckIds) {
    getCard(id);
    if (!expectedSet.has(id)) {
      throw new Error(`Card not in deck for current bonusCards setting: ${id}`);
    }
    if (seen.has(id)) {
      throw new Error(`Duplicate card in initialDeck: ${id}`);
    }
    seen.add(id);
  }
}

function createNagariResult(state, rules, declaredBy = null) {
  const n = state.players.length;
  const side = state.sidePayments.slice();
  return {
    winner: null,
    loser: null,
    losers: [],
    reason: 'nagari',
    declaredBy,
    autoStop: false,
    baseScore: 0,
    goCount: 0,
    scoreBeforeMultipliers: 0,
    winnerBreakdown: null,
    breakdown: null,
    perLoser: [],
    loserBreakdown: null,
    multipliers: [],
    totalMultiplier: 1,
    finalScore: 0,
    pointValue: state.pointValue,
    money: 0,
    winPayments: Array(n).fill(0),
    sidePayments: side,
    payments: side.slice(),
    gobakPayer: null,
    nextStakeMultiplier: rules.nagariDouble
      ? state.stakeMultiplier * 2
      : state.stakeMultiplier,
  };
}

/**
 * Creates a new 2-player or 3-player Matgo/Go-Stop game state.
 * Calling `createGame({ seed })` without `players`/`rules` matches standard 2-player Matgo identically.
 */
export function createGame({
  seed = 1,
  players = 2,
  firstPlayer = 0,
  stakeMultiplier = 1,
  pointValue = 100,
  rules = null,
  initialDeck = null,
} = {}) {
  if (players !== 2 && players !== 3) {
    throw new Error(`players must be 2 or 3, got ${players}`);
  }
  if (!Number.isInteger(firstPlayer) || firstPlayer < 0 || firstPlayer >= players) {
    throw new Error(`firstPlayer must be between 0 and ${players - 1}, got ${firstPlayer}`);
  }
  if (typeof stakeMultiplier !== 'number' || stakeMultiplier <= 0) {
    throw new Error(`stakeMultiplier must be positive, got ${stakeMultiplier}`);
  }
  if (typeof pointValue !== 'number' || pointValue <= 0) {
    throw new Error(`pointValue must be positive, got ${pointValue}`);
  }

  const normalizedRules = normalizeRules(rules, players);
  const deckIds = getDeckIds(normalizedRules.bonusCards);

  if (initialDeck !== null) {
    validateDeckList(initialDeck, deckIds);
  }

  const handSize = players === 3 ? 7 : 10;
  const tableSize = players === 3 ? 6 : 8;

  const rng = createRng(seed);
  let attempt = 0;

  while (attempt < 1000) {
    const orderedDeck =
      attempt === 0 && initialDeck !== null
        ? initialDeck.slice()
        : shuffle(deckIds, rng);
    attempt += 1;

    const playerObjs = [];
    let cursor = 0;
    for (let i = 0; i < players; i += 1) {
      playerObjs.push(
        createEmptyPlayer({ hand: orderedDeck.slice(cursor, cursor + handSize) }),
      );
      cursor += handSize;
    }
    const tableQueue = orderedDeck.slice(cursor, cursor + tableSize);
    cursor += tableSize;
    const deck = orderedDeck.slice(cursor);

    // 바닥에 보너스패가 있으면 선이 가져가고 더미에서 바닥을 채운다(연속 가능, 피 뺏기 없음).
    const resolvedTableCards = [];
    while (tableQueue.length > 0) {
      const cardId = tableQueue.shift();
      if (isBonusCard(cardId)) {
        playerObjs[firstPlayer].captured.push(cardId);
        if (deck.length > 0) {
          tableQueue.push(deck.shift());
        }
      } else {
        resolvedTableCards.push(cardId);
      }
    }

    const table = buildTablePilesFromCardIds(resolvedTableCards);

    // 바닥에 같은 달 4장이 깔리면 다시 섞어 나눈다.
    if (table.some((pile) => pile.cards.length === 4)) {
      continue;
    }

    // 총통 확인: chongtongScore > 0일 때만 검사. 총통자가 둘 이상이면 다시 나눈다.
    let chongtongWinner = null;
    if (normalizedRules.chongtongScore > 0) {
      const chongtongPlayers = [];
      for (let i = 0; i < players; i += 1) {
        if (findChongtongMonth(playerObjs[i].hand) !== null) {
          chongtongPlayers.push(i);
        }
      }
      if (chongtongPlayers.length >= 2) {
        continue;
      }
      if (chongtongPlayers.length === 1) {
        chongtongWinner = chongtongPlayers[0];
      }
    }

    // 세 쌍 (threePairs): 처음 손패에 같은 달 2장씩 3묶음 이상
    if (normalizedRules.threePairs) {
      for (let i = 0; i < players; i += 1) {
        playerObjs[i].hasThreePairs = countPairGroups(playerObjs[i].hand) >= 3;
      }
    }

    // 첫 손패 피 보상 (openingPiReward): 2인 8장 이상, 3인 7장 이상
    const sidePayments = Array(players).fill(0);
    const openingEvents = [];
    if (normalizedRules.openingPiReward) {
      const piThreshold = players === 2 ? 8 : 7;
      for (let i = 0; i < players; i += 1) {
        if (countPiCardsInHand(playerObjs[i].hand) >= piThreshold) {
          applyImmediateReward(sidePayments, pointValue, i, 10, 'openingPi', openingEvents);
        }
      }
    }

    const state = {
      seed,
      firstPlayer,
      currentPlayer: firstPlayer,
      stakeMultiplier,
      pointValue,
      phase: 'play',
      turnNumber: 1,
      rules: normalizedRules,
      sidePayments,
      turnCaptured: [],
      openingEvents,
      deck,
      table,
      players: playerObjs,
      pendingTurn: null,
      result: null,
    };

    if (chongtongWinner !== null) {
      state.phase = 'ended';
      state.result = calculateSettlement({
        winner: chongtongWinner,
        players: state.players,
        stakeMultiplier,
        pointValue,
        reason: 'chongtong',
        rules: normalizedRules,
        sidePayments: state.sidePayments,
      });
    }

    return state;
  }

  throw new Error('Failed to deal a valid starting hand after 1000 attempts');
}

/**
 * Creates a custom game state directly for deterministic tests (supports 2 or 3 players & rules).
 */
export function createCustomState({
  seed = 1,
  firstPlayer = 0,
  currentPlayer = firstPlayer,
  stakeMultiplier = 1,
  pointValue = 100,
  phase = 'play',
  turnNumber = 1,
  playerCount = null,
  hands = null,
  captured = null,
  table = [],
  deck = [],
  players = null,
  rules = null,
  sidePayments = null,
  turnCaptured = [],
  openingEvents = [],
  pendingTurn = null,
  result = null,
} = {}) {
  let n = playerCount;
  if (n === null) {
    if (Array.isArray(players)) n = players.length;
    else if (Array.isArray(hands)) n = hands.length;
    else if (Array.isArray(captured)) n = captured.length;
    else n = 2;
  }
  if (n !== 2 && n !== 3) {
    throw new Error(`playerCount must be 2 or 3, got ${n}`);
  }

  const normalizedRules = normalizeRules(rules, n);

  const playerObjs = [];
  for (let idx = 0; idx < n; idx += 1) {
    const extra = players && players[idx] ? players[idx] : {};
    playerObjs.push(
      createEmptyPlayer({
        ...extra,
        hand: extra.hand ?? (hands && hands[idx] ? hands[idx] : []),
        captured: extra.captured ?? (captured && captured[idx] ? captured[idx] : []),
      }),
    );
  }

  // Validate all card IDs and ensure no duplicates
  const seen = new Set();
  const checkCard = (id) => {
    getCard(id);
    if (seen.has(id)) {
      throw new Error(`Duplicate card in custom state: ${id}`);
    }
    seen.add(id);
  };

  for (const p of playerObjs) {
    for (const id of p.hand) checkCard(id);
    for (const id of p.captured) checkCard(id);
  }
  const normalizedTable = normalizeTableInput(table);
  for (const pile of normalizedTable) {
    for (const id of pile.cards) checkCard(id);
    for (const id of pile.bonusCards) checkCard(id);
  }
  for (const id of deck) checkCard(id);

  const normalizedSide =
    Array.isArray(sidePayments) && sidePayments.length === n
      ? sidePayments.slice()
      : Array(n).fill(0);

  return {
    seed,
    firstPlayer,
    currentPlayer,
    stakeMultiplier,
    pointValue,
    phase,
    turnNumber,
    rules: normalizedRules,
    sidePayments: normalizedSide,
    turnCaptured: Array.isArray(turnCaptured) ? turnCaptured.slice() : [],
    openingEvents: Array.isArray(openingEvents)
      ? openingEvents.map((e) => ({ ...e }))
      : [],
    deck: deck.slice(),
    table: normalizedTable,
    players: playerObjs,
    pendingTurn: clonePendingTurn(pendingTurn),
    result: result ? JSON.parse(JSON.stringify(result)) : null,
  };
}

/**
 * Returns all legal actions for the given state.
 */
export function getLegalActions(state) {
  if (state.phase === 'ended') {
    return [];
  }

  const rules = getEffectiveRules(state);

  if (state.phase === 'goStop') {
    if (rules.nagariDeclare) {
      return [{ type: 'go' }, { type: 'stop' }, { type: 'nagari' }];
    }
    return [{ type: 'go' }, { type: 'stop' }];
  }

  if (state.phase === 'chooseMatch') {
    const choice = state.pendingTurn?.choices?.[0];
    if (!choice) return [];
    return choice.options.map((cardId) => ({
      type: 'chooseMatch',
      cardId,
    }));
  }

  if (state.phase === 'play') {
    const player = state.players[state.currentPlayer];
    const actions = [];

    const monthCounts = countMonthsInHand(player.hand);
    const shakableMonths = new Set();
    const bombableMonths = [];

    for (const [month, count] of monthCounts.entries()) {
      if (count === 3) {
        const pile = findPile(state.table, month);
        const tableCount = pile ? pile.cards.length : 0;
        if (rules.shake && tableCount === 0 && !player.shakenMonths.includes(month)) {
          shakableMonths.add(month);
        } else if (rules.bomb && tableCount === 1) {
          bombableMonths.push(month);
        }
      }
    }

    for (const cardId of player.hand) {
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

    if (player.freeFlipTurns > 0) {
      actions.push({ type: 'flip' });
    }

    return actions;
  }

  throw new Error(`Unknown phase: ${String(state.phase)}`);
}

function isActionLegal(state, action) {
  if (!action || typeof action !== 'object') return false;
  const legal = getLegalActions(state);
  return legal.some((candidate) => {
    if (candidate.type !== action.type) return false;
    if (action.type === 'play') {
      return (
        candidate.cardId === action.cardId &&
        Boolean(candidate.shake) === Boolean(action.shake)
      );
    }
    if (action.type === 'bomb') {
      return candidate.month === action.month;
    }
    if (action.type === 'chooseMatch') {
      return candidate.cardId === action.cardId;
    }
    return true;
  });
}

function resolveSingleCardAgainstTable(
  state,
  playerIndex,
  cardId,
  chosenTargetId,
  isLastTurn,
  rules,
  events,
) {
  const month = getCardMonth(cardId);
  const pileIdx = findPileIndex(state.table, month);
  const player = state.players[playerIndex];

  if (pileIdx === -1) {
    state.table.push({
      month,
      cards: [cardId],
      bonusCards: [],
      ppukOwner: null,
    });
    state.table.sort((a, b) => a.month - b.month);
    events.push({ type: 'place', player: playerIndex, month, cardId });
    return { capturedAny: false, capturedIds: [] };
  }

  const pile = state.table[pileIdx];
  const tableCount = pile.cards.length;

  if (tableCount === 1) {
    state.table.splice(pileIdx, 1);
    const capturedCards = [cardId, ...pile.cards];
    const bonusCards = pile.bonusCards.slice();
    const allAcquired = [...capturedCards, ...bonusCards];
    player.captured.push(...allAcquired);
    events.push({
      type: 'capture',
      player: playerIndex,
      month,
      cards: capturedCards,
      bonusCards,
    });
    return { capturedAny: true, capturedIds: allAcquired };
  }

  if (tableCount === 2) {
    const targetIdx = pile.cards.indexOf(chosenTargetId);
    if (targetIdx === -1) {
      throw new Error(`Invalid match choice ${chosenTargetId} for month ${month}`);
    }
    pile.cards.splice(targetIdx, 1);
    const capturedCards = [cardId, chosenTargetId];
    player.captured.push(...capturedCards);
    events.push({
      type: 'capture',
      player: playerIndex,
      month,
      cards: capturedCards,
      bonusCards: [],
    });
    return { capturedAny: true, capturedIds: capturedCards };
  }

  if (tableCount === 3) {
    state.table.splice(pileIdx, 1);
    const capturedCards = [cardId, ...pile.cards];
    const bonusCards = pile.bonusCards.slice();
    const allAcquired = [...capturedCards, ...bonusCards];
    player.captured.push(...allAcquired);
    events.push({
      type: 'capture',
      player: playerIndex,
      month,
      cards: capturedCards,
      bonusCards,
    });
    if (!isLastTurn) {
      const isSelfPpuk = pile.ppukOwner === playerIndex;
      const amount = isSelfPpuk ? rules.selfPpukPi : 1;
      const reason = isSelfPpuk ? 'selfPpuk' : 'ppukPile';
      performPiSteal(state, playerIndex, amount, reason, events);
    }
    return { capturedAny: true, capturedIds: allAcquired };
  }

  throw new Error(`Invalid table pile size ${tableCount} for month ${month}`);
}

function advanceTurn(state, rules, events) {
  const n = state.players.length;
  const current = state.currentPlayer;

  for (let offset = 1; offset <= n; offset += 1) {
    const candidate = (current + offset) % n;
    if (hasRemainingAction(state.players[candidate])) {
      state.currentPlayer = candidate;
      state.phase = 'play';
      state.turnNumber += 1;
      return;
    }
  }

  // 모두 더 낼 패가 없는데 스톱한 사람이 없으면 나가리
  state.phase = 'ended';
  state.result = createNagariResult(state, rules, null);
  events.push({ type: 'gameEnded', result: state.result });
}

function finishTurnCheckGoStop(state, rules, events) {
  const playerIdx = state.currentPlayer;
  const player = state.players[playerIdx];
  const currentScore = getBestBaseScore(player.captured, rules);

  if (currentScore >= rules.winScore && currentScore > player.lastGoScore) {
    if (!hasRemainingAction(player)) {
      // 고를 한 뒤에도 남은 턴(손패나 뒤집기 턴)이 없으면 선택 없이 스톱 처리
      state.phase = 'ended';
      state.result = calculateSettlement({
        winner: playerIdx,
        players: state.players,
        stakeMultiplier: state.stakeMultiplier,
        pointValue: state.pointValue,
        reason: 'stop',
        autoStop: true,
        rules,
        sidePayments: state.sidePayments,
      });
      events.push({ type: 'stop', player: playerIdx, auto: true });
      events.push({ type: 'gameEnded', result: state.result });
      return;
    }

    state.phase = 'goStop';
    return;
  }

  advanceTurn(state, rules, events);
}

function finalizePendingTurn(state, rules, events) {
  const pt = state.pendingTurn;
  const playerIdx = state.currentPlayer;
  const player = state.players[playerIdx];
  const isLastTurn = !hasRemainingAction(player);

  let capturedAny = false;
  const turnAcquiredCards = state.turnCaptured.slice();

  if (pt.kind === 'bomb') {
    const pileIdx = findPileIndex(state.table, pt.bombMonth);
    if (pileIdx === -1) {
      throw new Error(`Expected table pile for bomb month ${pt.bombMonth}`);
    }
    const pile = state.table[pileIdx];
    state.table.splice(pileIdx, 1);
    const capturedCards = [...pt.bombCards, ...pile.cards];
    const bonusCards = pile.bonusCards.slice();
    const allAcquired = [...capturedCards, ...bonusCards];
    player.captured.push(...allAcquired);
    turnAcquiredCards.push(...allAcquired);
    events.push({
      type: 'capture',
      player: playerIdx,
      month: pt.bombMonth,
      cards: capturedCards,
      bonusCards,
    });
    capturedAny = true;

    // 폭탄 피 1장 뺏기 (폭탄 후 뒤집기 턴 2번이 생기므로 마지막 턴이 아님)
    if (!isLastTurn) {
      performPiSteal(state, playerIdx, 1, 'bomb', events);
    }

    if (pt.flippedCard !== null) {
      const res = resolveSingleCardAgainstTable(
        state,
        playerIdx,
        pt.flippedCard,
        pt.chosen.flip,
        isLastTurn,
        rules,
        events,
      );
      if (res.capturedAny) {
        capturedAny = true;
        turnAcquiredCards.push(...res.capturedIds);
      }
    }

    for (const bonusId of pt.flippedBonusCards) {
      player.captured.push(bonusId);
      turnAcquiredCards.push(bonusId);
      performPiSteal(state, playerIdx, 1, 'bonusFlip', events);
    }
  } else if (pt.kind === 'flip') {
    if (pt.flippedCard !== null) {
      const res = resolveSingleCardAgainstTable(
        state,
        playerIdx,
        pt.flippedCard,
        pt.chosen.flip,
        isLastTurn,
        rules,
        events,
      );
      if (res.capturedAny) {
        capturedAny = true;
        turnAcquiredCards.push(...res.capturedIds);
      }
    }

    for (const bonusId of pt.flippedBonusCards) {
      player.captured.push(bonusId);
      turnAcquiredCards.push(bonusId);
      performPiSteal(state, playerIdx, 1, 'bonusFlip', events);
    }
  } else if (pt.kind === 'play') {
    const handCard = pt.handCard;
    const flippedCard = pt.flippedCard;
    const handMonth = getCardMonth(handCard);
    const flipMonth = flippedCard !== null ? getCardMonth(flippedCard) : null;

    if (flippedCard !== null && handMonth === flipMonth) {
      const pileIdx = findPileIndex(state.table, handMonth);
      const pile = pileIdx === -1 ? null : state.table[pileIdx];
      const tableCount = pile ? pile.cards.length : 0;

      if (tableCount === 0) {
        // 쪽: 둘 다 먹고(옵션 허용 시) 피 1장 뺏기
        const capturedCards = [handCard, flippedCard];
        player.captured.push(...capturedCards);
        turnAcquiredCards.push(...capturedCards);
        events.push({ type: 'jjok', player: playerIdx, month: handMonth, cards: capturedCards });
        capturedAny = true;
        if (!isLastTurn && rules.jjokSteal) {
          performPiSteal(state, playerIdx, 1, 'jjok', events);
        }
        for (const bonusId of pt.flippedBonusCards) {
          player.captured.push(bonusId);
          turnAcquiredCards.push(bonusId);
          performPiSteal(state, playerIdx, 1, 'bonusFlip', events);
        }
      } else if (tableCount === 1) {
        // 뻑: 3장 모두 + 뒤집은 보너스패가 바닥에 남고 뻑 주인 기록
        pile.cards.push(handCard, flippedCard);
        if (pt.flippedBonusCards.length > 0) {
          pile.bonusCards.push(...pt.flippedBonusCards);
        }
        pile.ppukOwner = playerIdx;
        player.ppukCount += 1;
        events.push({
          type: 'ppuk',
          player: playerIdx,
          month: handMonth,
          cards: pile.cards.slice(),
          bonusCards: pt.flippedBonusCards.slice(),
          ppukCount: player.ppukCount,
        });

        // 첫뻑 / 연뻑 / 삼연뻑 즉시 보상
        let rewardStreak = 0;
        if (player.turnsTaken === 0) {
          rewardStreak = 1;
        } else if (player.turnsTaken === 1 && player.firstPpukStreak === 1) {
          rewardStreak = 2;
        } else if (player.turnsTaken === 2 && player.firstPpukStreak === 2) {
          rewardStreak = 3;
        }
        player.firstPpukStreak = rewardStreak;
        player.turnsTaken += 1;

        if (rules.firstPpukPoints > 0 && rewardStreak > 0) {
          const factor = rewardStreak === 1 ? 1 : rewardStreak === 2 ? 2 : 4;
          const kind =
            rewardStreak === 1
              ? 'firstPpuk'
              : rewardStreak === 2
                ? 'doublePpuk'
                : 'triplePpuk';
          applyImmediateReward(
            state.sidePayments,
            state.pointValue,
            playerIdx,
            rules.firstPpukPoints * factor,
            kind,
            events,
          );
        }

        state.pendingTurn = null;
        state.turnCaptured = [];

        // 3뻑 즉시 승리 (옵션 허용 시, 점수는 winScore)
        if (rules.threePpukWin && player.ppukCount >= 3) {
          state.phase = 'ended';
          state.result = calculateSettlement({
            winner: playerIdx,
            players: state.players,
            stakeMultiplier: state.stakeMultiplier,
            pointValue: state.pointValue,
            reason: 'threePpuk',
            rules,
            sidePayments: state.sidePayments,
          });
          events.push({ type: 'gameEnded', result: state.result });
          return;
        }

        finishTurnCheckGoStop(state, rules, events);
        return;
      } else if (tableCount === 2) {
        // 따닥: 4장 모두 먹고(옵션 허용 시) 피 1장 뺏기
        state.table.splice(pileIdx, 1);
        const capturedCards = [handCard, flippedCard, ...pile.cards];
        const bonusCards = pile.bonusCards.slice();
        const allAcquired = [...capturedCards, ...bonusCards];
        player.captured.push(...allAcquired);
        turnAcquiredCards.push(...allAcquired);
        events.push({ type: 'tdadak', player: playerIdx, month: handMonth, cards: capturedCards });
        capturedAny = true;
        if (!isLastTurn && rules.ttadakSteal) {
          performPiSteal(state, playerIdx, 1, 'tdadak', events);
        }
        for (const bonusId of pt.flippedBonusCards) {
          player.captured.push(bonusId);
          turnAcquiredCards.push(bonusId);
          performPiSteal(state, playerIdx, 1, 'bonusFlip', events);
        }
      } else {
        throw new Error(`Impossible same-month tableCount ${tableCount} for month ${handMonth}`);
      }
    } else {
      // 낸 패와 뒤집은 패가 다른 달 (또는 더미가 비어 뒤집은 패 없음)
      const resH = resolveSingleCardAgainstTable(
        state,
        playerIdx,
        handCard,
        pt.chosen.hand,
        isLastTurn,
        rules,
        events,
      );
      if (resH.capturedAny) {
        capturedAny = true;
        turnAcquiredCards.push(...resH.capturedIds);
      }

      if (flippedCard !== null) {
        const resF = resolveSingleCardAgainstTable(
          state,
          playerIdx,
          flippedCard,
          pt.chosen.flip,
          isLastTurn,
          rules,
          events,
        );
        if (resF.capturedAny) {
          capturedAny = true;
          turnAcquiredCards.push(...resF.capturedIds);
        }
      }

      for (const bonusId of pt.flippedBonusCards) {
        player.captured.push(bonusId);
        turnAcquiredCards.push(bonusId);
        performPiSteal(state, playerIdx, 1, 'bonusFlip', events);
      }
    }
  }

  player.firstPpukStreak = 0;
  player.turnsTaken += 1;
  state.pendingTurn = null;
  state.turnCaptured = [];

  // 싹쓸이: 턴이 끝났을 때 바닥이 비면 이벤트 발생, 옵션 허용 + 마지막 턴 제외 시 피 1장 뺏기
  if (capturedAny && state.table.length === 0) {
    events.push({ type: 'ssaksseuri', player: playerIdx });
    if (!isLastTurn && rules.sweepSteal) {
      performPiSteal(state, playerIdx, 1, 'ssaksseuri', events);
    }
  }

  // 백화점: 한 차례에 광·열끗·띠·피를 모두 가져오면 다른 사람에게서 피 1장씩
  if (rules.baekhwajeom && turnAcquiredCards.length >= 4 && hasAllFourCardTypes(turnAcquiredCards)) {
    events.push({
      type: 'baekhwajeom',
      player: playerIdx,
      cards: turnAcquiredCards.slice(),
    });
    performPiSteal(state, playerIdx, 1, 'baekhwajeom', events);
  }

  // 특피: 9월 열끗·11월 쌍피·12월 쌍피를 처음 완성할 때 다른 사람에게서 피 1장씩
  checkAndTriggerTeukpi(state, playerIdx, rules, events);

  finishTurnCheckGoStop(state, rules, events);
}

/**
 * Pure state transition. Never mutates input `state`.
 * Throws if `action` is illegal for the current state.
 */
export function applyAction(state, action) {
  if (!isActionLegal(state, action)) {
    throw new Error(
      `Illegal action in phase "${state.phase}": ${JSON.stringify(action)}`,
    );
  }

  const next = cloneState(state);
  const rules = next.rules;
  const events = [];
  const playerIdx = next.currentPlayer;
  const player = next.players[playerIdx];

  if (action.type === 'play') {
    const cardIdx = player.hand.indexOf(action.cardId);
    player.hand.splice(cardIdx, 1);

    // 손에서 보너스패를 낸 경우
    if (isBonusCard(action.cardId)) {
      player.captured.push(action.cardId);
      next.turnCaptured.push(action.cardId);
      const drawnCard = next.deck.length > 0 ? next.deck.shift() : null;
      if (drawnCard !== null) {
        player.hand.push(drawnCard);
      }
      events.push({
        type: 'playBonus',
        player: playerIdx,
        cardId: action.cardId,
        drawnCard,
      });
      performPiSteal(next, playerIdx, 1, 'bonusHand', events);
      checkAndTriggerTeukpi(next, playerIdx, rules, events);

      // 턴은 끝나지 않고 다시 낸다. 단, 더미가 비어 낼 패도 뒤집기 턴도 남지 않았다면 턴을 마친다.
      if (!hasRemainingAction(player)) {
        player.firstPpukStreak = 0;
        player.turnsTaken += 1;
        next.turnCaptured = [];
        finishTurnCheckGoStop(next, rules, events);
      }
      return { state: next, events };
    }

    // 흔들기 선언
    const handMonth = getCardMonth(action.cardId);
    if (action.shake) {
      player.shakeCount += 1;
      player.shakenMonths.push(handMonth);
      events.push({ type: 'shake', player: playerIdx, month: handMonth });
    }

    events.push({ type: 'playCard', player: playerIdx, cardId: action.cardId });

    // 더미에서 1장 뒤집기 (보너스패면 따로 두고 계속 뒤집기)
    const { flippedCard, flippedBonusCards } = drawFlipFromDeck(
      next.deck,
      playerIdx,
      events,
    );

    const flipMonth = flippedCard !== null ? getCardMonth(flippedCard) : null;
    const choices = [];

    // 낸 패와 뒤집은 패가 같은 달이면 쪽/뻑/따닥이므로 선택이 필요 없다.
    if (flippedCard === null || handMonth !== flipMonth) {
      const handPile = findPile(next.table, handMonth);
      if (handPile && handPile.cards.length === 2) {
        choices.push({
          source: 'hand',
          cardId: action.cardId,
          month: handMonth,
          options: handPile.cards.slice(),
        });
      }
      if (flippedCard !== null) {
        const flipPile = findPile(next.table, flipMonth);
        if (flipPile && flipPile.cards.length === 2) {
          choices.push({
            source: 'flip',
            cardId: flippedCard,
            month: flipMonth,
            options: flipPile.cards.slice(),
          });
        }
      }
    }

    next.pendingTurn = {
      kind: 'play',
      handCard: action.cardId,
      bombCards: [],
      bombMonth: null,
      flippedCard,
      flippedBonusCards,
      choices,
      chosen: {},
    };

    if (choices.length > 0) {
      next.phase = 'chooseMatch';
      return { state: next, events };
    }

    finalizePendingTurn(next, rules, events);
    return { state: next, events };
  }

  if (action.type === 'bomb') {
    const bombCards = [];
    const remainingHand = [];
    for (const id of player.hand) {
      if (getCardMonth(id) === action.month) {
        bombCards.push(id);
      } else {
        remainingHand.push(id);
      }
    }
    player.hand = remainingHand;
    player.bombCount += 1;
    player.freeFlipTurns += 2;
    events.push({
      type: 'bomb',
      player: playerIdx,
      month: action.month,
      cards: bombCards.slice(),
    });

    const { flippedCard, flippedBonusCards } = drawFlipFromDeck(
      next.deck,
      playerIdx,
      events,
    );

    const choices = [];
    if (flippedCard !== null) {
      const flipMonth = getCardMonth(flippedCard);
      const flipPile = findPile(next.table, flipMonth);
      if (flipPile && flipPile.cards.length === 2) {
        choices.push({
          source: 'flip',
          cardId: flippedCard,
          month: flipMonth,
          options: flipPile.cards.slice(),
        });
      }
    }

    next.pendingTurn = {
      kind: 'bomb',
      handCard: null,
      bombCards,
      bombMonth: action.month,
      flippedCard,
      flippedBonusCards,
      choices,
      chosen: {},
    };

    if (choices.length > 0) {
      next.phase = 'chooseMatch';
      return { state: next, events };
    }

    finalizePendingTurn(next, rules, events);
    return { state: next, events };
  }

  if (action.type === 'flip') {
    player.freeFlipTurns -= 1;
    events.push({ type: 'freeFlip', player: playerIdx });

    const { flippedCard, flippedBonusCards } = drawFlipFromDeck(
      next.deck,
      playerIdx,
      events,
    );

    const choices = [];
    if (flippedCard !== null) {
      const flipMonth = getCardMonth(flippedCard);
      const flipPile = findPile(next.table, flipMonth);
      if (flipPile && flipPile.cards.length === 2) {
        choices.push({
          source: 'flip',
          cardId: flippedCard,
          month: flipMonth,
          options: flipPile.cards.slice(),
        });
      }
    }

    next.pendingTurn = {
      kind: 'flip',
      handCard: null,
      bombCards: [],
      bombMonth: null,
      flippedCard,
      flippedBonusCards,
      choices,
      chosen: {},
    };

    if (choices.length > 0) {
      next.phase = 'chooseMatch';
      return { state: next, events };
    }

    finalizePendingTurn(next, rules, events);
    return { state: next, events };
  }

  if (action.type === 'chooseMatch') {
    const pt = next.pendingTurn;
    const choice = pt.choices.shift();
    pt.chosen[choice.source] = action.cardId;
    events.push({
      type: 'chooseMatch',
      player: playerIdx,
      source: choice.source,
      cardId: choice.cardId,
      chosenCardId: action.cardId,
    });

    if (pt.choices.length > 0) {
      next.phase = 'chooseMatch';
      return { state: next, events };
    }

    finalizePendingTurn(next, rules, events);
    return { state: next, events };
  }

  if (action.type === 'go') {
    const score = getBestBaseScore(player.captured, rules);
    player.goCount += 1;
    player.lastGoScore = score;
    events.push({
      type: 'go',
      player: playerIdx,
      goCount: player.goCount,
      score,
    });
    advanceTurn(next, rules, events);
    return { state: next, events };
  }

  if (action.type === 'stop') {
    next.phase = 'ended';
    next.result = calculateSettlement({
      winner: playerIdx,
      players: next.players,
      stakeMultiplier: next.stakeMultiplier,
      pointValue: next.pointValue,
      reason: 'stop',
      autoStop: false,
      rules,
      sidePayments: next.sidePayments,
    });
    events.push({ type: 'stop', player: playerIdx, auto: false });
    events.push({ type: 'gameEnded', result: next.result });
    return { state: next, events };
  }

  if (action.type === 'nagari') {
    next.phase = 'ended';
    next.result = createNagariResult(next, rules, playerIdx);
    events.push({ type: 'nagari', player: playerIdx });
    events.push({ type: 'gameEnded', result: next.result });
    return { state: next, events };
  }

  throw new Error(`Unhandled action type: ${String(action.type)}`);
}
