import test from 'node:test';
import assert from 'node:assert/strict';
import { ALL_CARD_IDS, CARDS_BY_ID, DECK, createRng, getCard, shuffle } from '../src/cards.js';

test('deck has exactly 51 unique cards matching RULES.md composition', () => {
  assert.equal(DECK.length, 51);
  assert.equal(ALL_CARD_IDS.length, 51);
  assert.equal(new Set(ALL_CARD_IDS).size, 51);

  const regular = DECK.filter((c) => !c.isBonus);
  const bonus = DECK.filter((c) => c.isBonus);
  assert.equal(regular.length, 48);
  assert.equal(bonus.length, 3);

  // Each month 1..12 has exactly 4 cards
  for (let m = 1; m <= 12; m += 1) {
    const monthCards = regular.filter((c) => c.month === m);
    assert.equal(monthCards.length, 4, `month ${m} should have 4 cards`);
  }

  // Category totals
  const gwangs = DECK.filter((c) => c.type === 'gwang');
  const yeols = DECK.filter((c) => c.type === 'yeol');
  const ttis = DECK.filter((c) => c.type === 'tti');
  const pis = DECK.filter((c) => c.type === 'pi');

  assert.deepEqual(
    gwangs.map((c) => c.month),
    [1, 3, 8, 11, 12],
  );
  assert.equal(gwangs.filter((c) => c.isBiGwang).length, 1);
  assert.equal(getCard('12-gwang').isBiGwang, true);

  assert.deepEqual(
    yeols.map((c) => c.month),
    [2, 4, 5, 6, 7, 8, 9, 10, 12],
  );
  assert.deepEqual(
    yeols.filter((c) => c.isGodori).map((c) => c.month),
    [2, 4, 8],
  );
  assert.deepEqual(
    yeols.filter((c) => c.isGukjin).map((c) => c.month),
    [9],
  );

  assert.equal(ttis.length, 10);
  assert.deepEqual(
    ttis.filter((c) => c.ribbon === 'hong').map((c) => c.month),
    [1, 2, 3],
  );
  assert.deepEqual(
    ttis.filter((c) => c.ribbon === 'cho').map((c) => c.month),
    [4, 5, 7],
  );
  assert.deepEqual(
    ttis.filter((c) => c.ribbon === 'cheong').map((c) => c.month),
    [6, 9, 10],
  );
  assert.deepEqual(
    ttis.filter((c) => c.ribbon === 'bi').map((c) => c.month),
    [12],
  );

  // Pi counts: 22 single pi, 4 double pi (11, 12, 2 bonus), 1 triple pi (bonus)
  assert.equal(pis.filter((c) => c.piValue === 1).length, 22);
  assert.equal(pis.filter((c) => c.piValue === 2).length, 4);
  assert.equal(pis.filter((c) => c.piValue === 3).length, 1);

  assert.deepEqual(
    bonus.map((c) => c.piValue).sort((a, b) => a - b),
    [2, 2, 3],
  );

  // CARDS_BY_ID lookup and unknown card throws
  assert.equal(CARDS_BY_ID['9-yeol'].isGukjin, true);
  assert.throws(() => getCard('99-unknown'));
});

test('seeded PRNG and shuffle are reproducible', () => {
  const s1 = shuffle(ALL_CARD_IDS, createRng(12345));
  const s2 = shuffle(ALL_CARD_IDS, createRng(12345));
  const s3 = shuffle(ALL_CARD_IDS, createRng(99999));

  assert.deepEqual(s1, s2);
  assert.notDeepEqual(s1, s3);

  const str1 = shuffle(ALL_CARD_IDS, createRng('matgo-seed'));
  const str2 = shuffle(ALL_CARD_IDS, createRng('matgo-seed'));
  assert.deepEqual(str1, str2);
});
