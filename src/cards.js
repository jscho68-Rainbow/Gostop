function makeCard({
  id,
  month = null,
  type,
  piValue = 0,
  isBonus = false,
  isBiGwang = false,
  isGodori = false,
  isGukjin = false,
  ribbon = null,
}) {
  return Object.freeze({
    id,
    month,
    type,
    piValue,
    isBonus,
    isBiGwang,
    isGodori,
    isGukjin,
    ribbon,
  });
}

export const DECK = Object.freeze([
  // 1월: 광, 홍단, 피, 피
  makeCard({ id: '1-gwang', month: 1, type: 'gwang' }),
  makeCard({ id: '1-tti', month: 1, type: 'tti', ribbon: 'hong' }),
  makeCard({ id: '1-pi-1', month: 1, type: 'pi', piValue: 1 }),
  makeCard({ id: '1-pi-2', month: 1, type: 'pi', piValue: 1 }),

  // 2월: 열끗(고도리), 홍단, 피, 피
  makeCard({ id: '2-yeol', month: 2, type: 'yeol', isGodori: true }),
  makeCard({ id: '2-tti', month: 2, type: 'tti', ribbon: 'hong' }),
  makeCard({ id: '2-pi-1', month: 2, type: 'pi', piValue: 1 }),
  makeCard({ id: '2-pi-2', month: 2, type: 'pi', piValue: 1 }),

  // 3월: 광, 홍단, 피, 피
  makeCard({ id: '3-gwang', month: 3, type: 'gwang' }),
  makeCard({ id: '3-tti', month: 3, type: 'tti', ribbon: 'hong' }),
  makeCard({ id: '3-pi-1', month: 3, type: 'pi', piValue: 1 }),
  makeCard({ id: '3-pi-2', month: 3, type: 'pi', piValue: 1 }),

  // 4월: 열끗(고도리), 초단, 피, 피
  makeCard({ id: '4-yeol', month: 4, type: 'yeol', isGodori: true }),
  makeCard({ id: '4-tti', month: 4, type: 'tti', ribbon: 'cho' }),
  makeCard({ id: '4-pi-1', month: 4, type: 'pi', piValue: 1 }),
  makeCard({ id: '4-pi-2', month: 4, type: 'pi', piValue: 1 }),

  // 5월: 열끗, 초단, 피, 피
  makeCard({ id: '5-yeol', month: 5, type: 'yeol' }),
  makeCard({ id: '5-tti', month: 5, type: 'tti', ribbon: 'cho' }),
  makeCard({ id: '5-pi-1', month: 5, type: 'pi', piValue: 1 }),
  makeCard({ id: '5-pi-2', month: 5, type: 'pi', piValue: 1 }),

  // 6월: 열끗, 청단, 피, 피
  makeCard({ id: '6-yeol', month: 6, type: 'yeol' }),
  makeCard({ id: '6-tti', month: 6, type: 'tti', ribbon: 'cheong' }),
  makeCard({ id: '6-pi-1', month: 6, type: 'pi', piValue: 1 }),
  makeCard({ id: '6-pi-2', month: 6, type: 'pi', piValue: 1 }),

  // 7월: 열끗, 초단, 피, 피
  makeCard({ id: '7-yeol', month: 7, type: 'yeol' }),
  makeCard({ id: '7-tti', month: 7, type: 'tti', ribbon: 'cho' }),
  makeCard({ id: '7-pi-1', month: 7, type: 'pi', piValue: 1 }),
  makeCard({ id: '7-pi-2', month: 7, type: 'pi', piValue: 1 }),

  // 8월: 광, 열끗(고도리), 피, 피
  makeCard({ id: '8-gwang', month: 8, type: 'gwang' }),
  makeCard({ id: '8-yeol', month: 8, type: 'yeol', isGodori: true }),
  makeCard({ id: '8-pi-1', month: 8, type: 'pi', piValue: 1 }),
  makeCard({ id: '8-pi-2', month: 8, type: 'pi', piValue: 1 }),

  // 9월: 열끗(국진), 청단, 피, 피
  makeCard({ id: '9-yeol', month: 9, type: 'yeol', isGukjin: true }),
  makeCard({ id: '9-tti', month: 9, type: 'tti', ribbon: 'cheong' }),
  makeCard({ id: '9-pi-1', month: 9, type: 'pi', piValue: 1 }),
  makeCard({ id: '9-pi-2', month: 9, type: 'pi', piValue: 1 }),

  // 10월: 열끗, 청단, 피, 피
  makeCard({ id: '10-yeol', month: 10, type: 'yeol' }),
  makeCard({ id: '10-tti', month: 10, type: 'tti', ribbon: 'cheong' }),
  makeCard({ id: '10-pi-1', month: 10, type: 'pi', piValue: 1 }),
  makeCard({ id: '10-pi-2', month: 10, type: 'pi', piValue: 1 }),

  // 11월: 광, 쌍피, 피, 피
  makeCard({ id: '11-gwang', month: 11, type: 'gwang' }),
  makeCard({ id: '11-ssangpi', month: 11, type: 'pi', piValue: 2 }),
  makeCard({ id: '11-pi-1', month: 11, type: 'pi', piValue: 1 }),
  makeCard({ id: '11-pi-2', month: 11, type: 'pi', piValue: 1 }),

  // 12월: 광(비광), 열끗, 띠(비띠), 쌍피
  makeCard({ id: '12-gwang', month: 12, type: 'gwang', isBiGwang: true }),
  makeCard({ id: '12-yeol', month: 12, type: 'yeol' }),
  makeCard({ id: '12-tti', month: 12, type: 'tti', ribbon: 'bi' }),
  makeCard({ id: '12-ssangpi', month: 12, type: 'pi', piValue: 2 }),

  // 보너스: 쌍피, 쌍피, 쓰리피
  makeCard({ id: 'bonus-ssangpi-1', month: null, type: 'pi', piValue: 2, isBonus: true }),
  makeCard({ id: 'bonus-ssangpi-2', month: null, type: 'pi', piValue: 2, isBonus: true }),
  makeCard({ id: 'bonus-threepi', month: null, type: 'pi', piValue: 3, isBonus: true }),
]);

export const EXTRA_BONUS_CARDS = Object.freeze([
  makeCard({ id: 'bonus-4', month: null, type: 'pi', piValue: 2, isBonus: true }),
  makeCard({ id: 'bonus-5', month: null, type: 'pi', piValue: 2, isBonus: true }),
]);

export const BASE_CARD_IDS = Object.freeze(DECK.slice(0, 48).map((c) => c.id));
export const ALL_CARD_IDS = Object.freeze(DECK.map((c) => c.id));
export const ALL_BONUS_CARD_IDS = Object.freeze([
  'bonus-ssangpi-1',
  'bonus-ssangpi-2',
  'bonus-threepi',
  'bonus-4',
  'bonus-5',
]);

const DECK_IDS_BY_BONUS_COUNT = Object.freeze({
  0: BASE_CARD_IDS,
  2: Object.freeze([...BASE_CARD_IDS, 'bonus-ssangpi-1', 'bonus-ssangpi-2']),
  3: ALL_CARD_IDS,
  4: Object.freeze([...ALL_CARD_IDS, 'bonus-4']),
  5: Object.freeze([...ALL_CARD_IDS, 'bonus-4', 'bonus-5']),
});

export function getDeckIds(bonusCards = 3) {
  const ids = DECK_IDS_BY_BONUS_COUNT[bonusCards];
  if (!ids) {
    throw new Error(`Unsupported bonusCards count: ${String(bonusCards)}`);
  }
  return ids;
}

const cardsMap = Object.create(null);
for (const card of DECK) {
  cardsMap[card.id] = card;
}
for (const card of EXTRA_BONUS_CARDS) {
  cardsMap[card.id] = card;
}
export const CARDS_BY_ID = Object.freeze(cardsMap);

export function getCard(id) {
  const card = CARDS_BY_ID[id];
  if (!card) {
    throw new Error(`Unknown card id: ${String(id)}`);
  }
  return card;
}

export function isBonusCard(id) {
  return getCard(id).isBonus;
}

export function getCardMonth(id) {
  return getCard(id).month;
}

export function getRemainingCards(usedCardIds, bonusCards = 3) {
  const used = new Set(usedCardIds);
  return getDeckIds(bonusCards).filter((id) => !used.has(id));
}

function hashSeed(seed) {
  if (typeof seed === 'number' && Number.isFinite(seed)) {
    return (seed >>> 0) || 0x9e3779b9;
  }
  const str = String(seed);
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) || 0x9e3779b9;
}

/**
 * Deterministic PRNG (Mulberry32).
 * Accepts numeric or string seed.
 */
export function createRng(seed) {
  let a = hashSeed(seed);
  const next = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  next.nextInt = (max) => Math.floor(next() * max);
  return next;
}

export function shuffle(items, rng) {
  const copy = items.slice();
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

/**
 * Collects every card ID currently located anywhere in a game state.
 */
export function collectAllCardIdsInState(state) {
  const ids = [];
  for (const player of state.players) {
    for (const id of player.hand) ids.push(id);
    for (const id of player.captured) ids.push(id);
  }
  for (const pile of state.table) {
    for (const id of pile.cards) ids.push(id);
    for (const id of pile.bonusCards) ids.push(id);
  }
  for (const id of state.deck) {
    ids.push(id);
  }
  if (state.pendingTurn) {
    if (state.pendingTurn.handCard) ids.push(state.pendingTurn.handCard);
    if (state.pendingTurn.bombCards) {
      for (const id of state.pendingTurn.bombCards) ids.push(id);
    }
    if (state.pendingTurn.flippedCard) ids.push(state.pendingTurn.flippedCard);
    if (state.pendingTurn.flippedBonusCards) {
      for (const id of state.pendingTurn.flippedBonusCards) ids.push(id);
    }
  }
  return ids;
}
