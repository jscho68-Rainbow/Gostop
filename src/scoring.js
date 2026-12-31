import { getCard } from './cards.js';
import { DEFAULT_RULES, normalizeRules } from './rules.js';

const GODORI_IDS = ['2-yeol', '4-yeol', '8-yeol'];
const HONGDAN_IDS = ['1-tti', '2-tti', '3-tti'];
const CHODAN_IDS = ['4-tti', '5-tti', '7-tti'];
const CHEONGDAN_IDS = ['6-tti', '9-tti', '10-tti'];
const GUKJIN_ID = '9-yeol';
export const CHO_PIG_YEOL_IDS = Object.freeze(['5-yeol', '7-yeol']);
export const TEUKPI_IDS = Object.freeze(['9-yeol', '11-ssangpi', '12-ssangpi']);

export function hasTeukpiCards(capturedIdsOrSet) {
  const idSet = capturedIdsOrSet instanceof Set ? capturedIdsOrSet : new Set(capturedIdsOrSet);
  return TEUKPI_IDS.every((id) => idSet.has(id));
}

function resolveScoringRules(rules, playerCount = 2) {
  return rules ? normalizeRules(rules, playerCount) : DEFAULT_RULES(playerCount);
}

/**
 * Evaluates a single player's captured cards under a specific Gukjin / dual-yeol mode.
 *
 * Compatible with:
 * - evaluateCapturedScore(capturedIds)
 * - evaluateCapturedScore(capturedIds, 'yeol' | 'pi')
 * - evaluateCapturedScore(capturedIds, 'yeol' | 'pi', rules)
 * - evaluateCapturedScore(capturedIds, { gukjinAs, ssangpiYeolIds, rules })
 */
export function evaluateCapturedScore(capturedIds, gukjinAsOrOpts = 'yeol', rulesArg = null) {
  let requestedGukjinAs = 'yeol';
  let ssangpiYeolList = [];
  let rules;

  if (typeof gukjinAsOrOpts === 'string') {
    requestedGukjinAs = gukjinAsOrOpts;
    rules = resolveScoringRules(rulesArg, 2);
  } else if (gukjinAsOrOpts && typeof gukjinAsOrOpts === 'object') {
    rules = resolveScoringRules(gukjinAsOrOpts.rules ?? rulesArg, 2);
    requestedGukjinAs =
      gukjinAsOrOpts.gukjinAs ?? (rules.gukjin === 'pi' ? 'pi' : 'yeol');
    if (Array.isArray(gukjinAsOrOpts.ssangpiYeolIds)) {
      ssangpiYeolList = gukjinAsOrOpts.ssangpiYeolIds;
    }
  } else {
    rules = resolveScoringRules(rulesArg, 2);
  }

  const idSet = new Set(capturedIds);
  const hasGukjin = idSet.has(GUKJIN_ID);
  let effectiveGukjinAs = null;
  if (hasGukjin) {
    if (rules.gukjin === 'yeol') {
      effectiveGukjinAs = 'yeol';
    } else if (rules.gukjin === 'pi') {
      effectiveGukjinAs = 'pi';
    } else {
      effectiveGukjinAs = requestedGukjinAs === 'pi' ? 'pi' : 'yeol';
    }
  }

  const ssangpiYeolSet = new Set();
  if (rules.choPigSsangpi) {
    for (const id of ssangpiYeolList) {
      if (CHO_PIG_YEOL_IDS.includes(id) && idSet.has(id)) {
        ssangpiYeolSet.add(id);
      }
    }
  }

  let gwangCount = 0;
  let hasBiGwang = false;
  let yeolCount = 0;
  let ttiCount = 0;
  let piCount = 0;

  for (const id of capturedIds) {
    const card = getCard(id);
    if (card.type === 'gwang') {
      gwangCount += 1;
      if (card.isBiGwang) hasBiGwang = true;
    } else if (card.type === 'yeol') {
      if (card.isGukjin && effectiveGukjinAs === 'pi') {
        piCount += 2;
      } else if (ssangpiYeolSet.has(id)) {
        piCount += 2;
      } else {
        yeolCount += 1;
      }
    } else if (card.type === 'tti') {
      ttiCount += 1;
    } else if (card.type === 'pi') {
      piCount += card.piValue;
    }
  }

  let gwang = 0;
  if (gwangCount === 5) {
    gwang = 15;
  } else if (gwangCount === 4) {
    gwang = 4;
  } else if (gwangCount === 3) {
    gwang = hasBiGwang ? 2 : 3;
  }

  const yeol = yeolCount >= 5 ? yeolCount - 4 : 0;

  const hasStandardGodori = GODORI_IDS.every((id) => idSet.has(id));
  const hasBiGodori =
    rules.biGodori &&
    idSet.has('8-yeol') &&
    idSet.has('12-yeol') &&
    (idSet.has('2-yeol') || idSet.has('4-yeol'));
  const godori = hasStandardGodori || hasBiGodori ? 5 : 0;

  const tti = ttiCount >= 5 ? ttiCount - 4 : 0;
  const danPts = rules.danScore;
  const hongdan = HONGDAN_IDS.every((id) => idSet.has(id)) ? danPts : 0;
  const chodan = CHODAN_IDS.every((id) => idSet.has(id)) ? danPts : 0;
  const cheongdan = CHEONGDAN_IDS.every((id) => idSet.has(id)) ? danPts : 0;

  const pi = piCount >= 10 ? piCount - 9 : 0;
  const teukpi = rules.teukpi && hasTeukpiCards(idSet) ? 3 : 0;

  const baseScore =
    gwang + yeol + godori + tti + hongdan + chodan + cheongdan + pi + teukpi;

  return {
    baseScore,
    gwang,
    yeol,
    godori,
    tti,
    hongdan,
    chodan,
    cheongdan,
    pi,
    teukpi,
    counts: {
      gwang: gwangCount,
      yeol: yeolCount,
      tti: ttiCount,
      pi: piCount,
    },
    gukjinAs: effectiveGukjinAs,
    ssangpiYeolIds: Array.from(ssangpiYeolSet),
  };
}

function enumeratePlayerBreakdowns(capturedIds, rules) {
  const idSet = new Set(capturedIds);
  const hasGukjin = idSet.has(GUKJIN_ID);

  let gukjinModes;
  if (!hasGukjin) {
    gukjinModes = ['yeol'];
  } else if (rules.gukjin === 'yeol') {
    gukjinModes = ['yeol'];
  } else if (rules.gukjin === 'pi') {
    gukjinModes = ['pi'];
  } else {
    gukjinModes = ['yeol', 'pi'];
  }

  const flexYeolIds = [];
  if (rules.choPigSsangpi) {
    for (const id of CHO_PIG_YEOL_IDS) {
      if (idSet.has(id)) flexYeolIds.push(id);
    }
  }

  const subsets = [[]];
  for (const id of flexYeolIds) {
    const len = subsets.length;
    for (let i = 0; i < len; i += 1) {
      subsets.push([...subsets[i], id]);
    }
  }

  const results = [];
  for (const gukjinAs of gukjinModes) {
    for (const ssangpiYeolIds of subsets) {
      results.push(
        evaluateCapturedScore(capturedIds, {
          gukjinAs,
          ssangpiYeolIds,
          rules,
        }),
      );
    }
  }
  return results;
}

/**
 * Returns the breakdown achieving the highest base score for the given captured cards and rules.
 */
export function getBestBreakdown(capturedIds, rules = null) {
  const resolved = resolveScoringRules(rules, 2);
  const candidates = enumeratePlayerBreakdowns(capturedIds, resolved);
  let best = candidates[0];
  for (let i = 1; i < candidates.length; i += 1) {
    if (candidates[i].baseScore > best.baseScore) {
      best = candidates[i];
    }
  }
  return best;
}

/**
 * Returns the maximum achievable base score (excluding Go bonus & multipliers)
 * for Go/Stop eligibility checks.
 */
export function getBestBaseScore(capturedIds, rules = null) {
  return getBestBreakdown(capturedIds, rules).baseScore;
}

function evaluateLoserPair({
  loserIndex,
  winnerPlayer,
  loserPlayer,
  winnerBreakdown,
  loserBreakdown,
  playerCount,
  stakeMultiplier,
  pointValue,
  rules,
}) {
  const goCount = winnerPlayer.goCount;
  const scoreBeforeMultipliers = winnerBreakdown.baseScore + goCount;

  const multipliers = [];
  let totalMultiplier = 1;

  if (goCount >= 3) {
    const factor = 2 ** (goCount - 2);
    multipliers.push({ type: 'go', count: goCount, factor });
    totalMultiplier *= factor;
  }

  // 피박: 승자가 피로 점수를 냈고(피 10 이상), 패자의 피가 1..pibakMax이면 2배. 0이면 면제.
  if (
    rules.pibakMax > 0 &&
    winnerBreakdown.pi > 0 &&
    loserBreakdown.counts.pi >= 1 &&
    loserBreakdown.counts.pi <= rules.pibakMax
  ) {
    multipliers.push({ type: 'pibak', factor: 2 });
    totalMultiplier *= 2;
  }

  // 광박: 승자가 광으로 점수를 냈고, 패자의 광이 0장이면 2배.
  if (rules.gwangbak && winnerBreakdown.gwang > 0 && loserBreakdown.counts.gwang === 0) {
    multipliers.push({ type: 'gwangbak', factor: 2 });
    totalMultiplier *= 2;
  }

  // 멍박: 승자의 열끗이 7장 이상이면 2배.
  if (rules.meongbak && winnerBreakdown.counts.yeol >= 7) {
    multipliers.push({ type: 'meongbak', factor: 2 });
    totalMultiplier *= 2;
  }

  // 2인 고박: 패자가 그 판에서 고를 한 적이 있으면 2배. (3인 고박은 대납으로 별도 처리)
  if (playerCount === 2 && rules.gobak && loserPlayer.goCount > 0) {
    multipliers.push({ type: 'gobak', factor: 2 });
    totalMultiplier *= 2;
  }

  // 흔들기·폭탄: 승자가 한 횟수만큼 2배씩.
  if (winnerPlayer.shakeCount > 0) {
    const factor = 2 ** winnerPlayer.shakeCount;
    multipliers.push({ type: 'shake', count: winnerPlayer.shakeCount, factor });
    totalMultiplier *= factor;
  }
  if (winnerPlayer.bombCount > 0) {
    const factor = 2 ** winnerPlayer.bombCount;
    multipliers.push({ type: 'bomb', count: winnerPlayer.bombCount, factor });
    totalMultiplier *= factor;
  }

  // 세 쌍: 처음 손패에 같은 달 2장씩 3묶음 이상이면 이길 때 3배.
  if (rules.threePairs && winnerPlayer.hasThreePairs) {
    multipliers.push({ type: 'threePairs', factor: 3 });
    totalMultiplier *= 3;
  }

  if (stakeMultiplier !== 1) {
    multipliers.push({ type: 'stake', factor: stakeMultiplier });
    totalMultiplier *= stakeMultiplier;
  }

  const finalScore = scoreBeforeMultipliers * totalMultiplier;
  const money = finalScore * pointValue;

  return {
    player: loserIndex,
    baseScore: winnerBreakdown.baseScore,
    goCount,
    scoreBeforeMultipliers,
    multipliers,
    totalMultiplier,
    finalScore,
    money,
    loserBreakdown,
  };
}

function buildCommonMultipliers(winnerPlayer, winnerBreakdown, stakeMultiplier, rules) {
  const multipliers = [];
  let totalMultiplier = 1;

  if (winnerPlayer.goCount >= 3) {
    const factor = 2 ** (winnerPlayer.goCount - 2);
    multipliers.push({ type: 'go', count: winnerPlayer.goCount, factor });
    totalMultiplier *= factor;
  }
  if (rules.meongbak && winnerBreakdown.counts.yeol >= 7) {
    multipliers.push({ type: 'meongbak', factor: 2 });
    totalMultiplier *= 2;
  }
  if (winnerPlayer.shakeCount > 0) {
    const factor = 2 ** winnerPlayer.shakeCount;
    multipliers.push({ type: 'shake', count: winnerPlayer.shakeCount, factor });
    totalMultiplier *= factor;
  }
  if (winnerPlayer.bombCount > 0) {
    const factor = 2 ** winnerPlayer.bombCount;
    multipliers.push({ type: 'bomb', count: winnerPlayer.bombCount, factor });
    totalMultiplier *= factor;
  }
  if (rules.threePairs && winnerPlayer.hasThreePairs) {
    multipliers.push({ type: 'threePairs', factor: 3 });
    totalMultiplier *= 3;
  }
  if (stakeMultiplier !== 1) {
    multipliers.push({ type: 'stake', factor: stakeMultiplier });
    totalMultiplier *= stakeMultiplier;
  }

  return { multipliers, totalMultiplier };
}

/**
 * Calculates final settlement for 2 or 3 players for normal wins ('stop') and
 * special wins ('chongtong', 'threePpuk').
 * Automatically optimizes Gukjin (9-yeol) and choPigSsangpi (5-yeol, 7-yeol)
 * to maximize total payout for the winner and minimize payout for each loser.
 *
 * Accepts either:
 * - { winner, players, stakeMultiplier, pointValue, reason, autoStop, rules, sidePayments }
 * - Legacy 2-player: { winner, loser, winnerPlayer, loserPlayer, ... }
 */
export function calculateSettlement({
  winner,
  loser = 1 - winner,
  winnerPlayer,
  loserPlayer,
  players = null,
  stakeMultiplier = 1,
  pointValue = 100,
  reason = 'stop',
  autoStop = false,
  rules = null,
  sidePayments = null,
}) {
  let allPlayers;
  if (Array.isArray(players)) {
    allPlayers = players;
  } else {
    allPlayers = [];
    allPlayers[winner] = winnerPlayer;
    allPlayers[loser] = loserPlayer;
  }

  const playerCount = allPlayers.length;
  const resolvedRules = resolveScoringRules(rules, playerCount);
  const normalizedSide =
    Array.isArray(sidePayments) && sidePayments.length === playerCount
      ? sidePayments.slice()
      : Array(playerCount).fill(0);

  const loserIndices = [];
  for (let i = 0; i < playerCount; i += 1) {
    if (i !== winner) loserIndices.push(i);
  }

  if (reason === 'chongtong' || reason === 'threePpuk') {
    const baseScore =
      reason === 'chongtong'
        ? resolvedRules.chongtongScore || 10
        : resolvedRules.winScore;
    const multipliers =
      stakeMultiplier !== 1 ? [{ type: 'stake', factor: stakeMultiplier }] : [];
    const perLoserFinalScore = baseScore * stakeMultiplier;
    const perLoserMoney = perLoserFinalScore * pointValue;

    const winPayments = Array(playerCount).fill(0);
    const perLoser = [];
    for (const lIdx of loserIndices) {
      winPayments[lIdx] = -perLoserMoney;
      winPayments[winner] += perLoserMoney;
      perLoser.push({
        player: lIdx,
        baseScore,
        goCount: 0,
        scoreBeforeMultipliers: baseScore,
        multipliers: multipliers.map((m) => ({ ...m })),
        totalMultiplier: stakeMultiplier,
        finalScore: perLoserFinalScore,
        money: perLoserMoney,
        gobak: false,
        paidBy: lIdx,
        paidAmount: perLoserMoney,
        paidFor: [lIdx],
        loserBreakdown: null,
      });
    }

    const payments = winPayments.map((w, i) => w + normalizedSide[i]);
    const totalFinalScore = perLoserFinalScore * loserIndices.length;
    const totalMoney = totalFinalScore * pointValue;
    const winnerBreakdown = { [reason]: baseScore };

    return {
      winner,
      loser: playerCount === 2 ? loserIndices[0] : null,
      losers: loserIndices,
      reason,
      autoStop: false,
      baseScore,
      goCount: 0,
      scoreBeforeMultipliers: baseScore,
      winnerBreakdown,
      breakdown: playerCount === 2 ? winnerBreakdown : perLoser,
      perLoser,
      loserBreakdown: null,
      multipliers,
      totalMultiplier: stakeMultiplier,
      finalScore: totalFinalScore,
      pointValue,
      money: totalMoney,
      winPayments,
      sidePayments: normalizedSide,
      payments,
      gobakPayer: null,
      nextStakeMultiplier: 1,
    };
  }

  const winnerObj = allPlayers[winner];
  let winnerBreakdowns = enumeratePlayerBreakdowns(winnerObj.captured, resolvedRules);

  // Only allow modes satisfying the win threshold when at least one does.
  if (winnerBreakdowns.length > 1) {
    const validForWin = winnerBreakdowns.filter(
      (b) =>
        b.baseScore >= resolvedRules.winScore &&
        (winnerObj.goCount === 0 || b.baseScore > winnerObj.lastGoScore),
    );
    if (validForWin.length > 0) {
      winnerBreakdowns = validForWin;
    }
  }

  const loserBreakdownLists = loserIndices.map((lIdx) =>
    enumeratePlayerBreakdowns(allPlayers[lIdx].captured, resolvedRules),
  );

  // Winner maximizes total payout; each loser independently minimizes their own payout.
  let bestWinnerBreakdown = null;
  let bestPerLoser = null;
  let bestTotalMoney = -Infinity;

  for (const wb of winnerBreakdowns) {
    const chosenForLosers = [];
    let totalMoneyForWb = 0;

    for (let k = 0; k < loserIndices.length; k += 1) {
      const lIdx = loserIndices[k];
      const loserObj = allPlayers[lIdx];
      const lbList = loserBreakdownLists[k];

      let bestForLoser = null;
      for (const lb of lbList) {
        const candidate = evaluateLoserPair({
          loserIndex: lIdx,
          winnerPlayer: winnerObj,
          loserPlayer: loserObj,
          winnerBreakdown: wb,
          loserBreakdown: lb,
          playerCount,
          stakeMultiplier,
          pointValue,
          rules: resolvedRules,
        });
        if (!bestForLoser || candidate.money < bestForLoser.money) {
          bestForLoser = candidate;
        }
      }

      chosenForLosers.push(bestForLoser);
      totalMoneyForWb += bestForLoser.money;
    }

    if (bestWinnerBreakdown === null || totalMoneyForWb > bestTotalMoney) {
      bestTotalMoney = totalMoneyForWb;
      bestWinnerBreakdown = wb;
      bestPerLoser = chosenForLosers;
    }
  }

  // Apply payments and 3-player Gobak (single loser with goCount > 0 pays all losers' shares)
  const winPayments = Array(playerCount).fill(0);
  let gobakPayer = null;

  if (playerCount === 3 && resolvedRules.gobak) {
    const goLosers = loserIndices.filter((lIdx) => allPlayers[lIdx].goCount > 0);
    if (goLosers.length === 1) {
      gobakPayer = goLosers[0];
    }
  }

  if (gobakPayer !== null) {
    const combinedMoney = bestPerLoser.reduce((sum, entry) => sum + entry.money, 0);
    winPayments[gobakPayer] = -combinedMoney;
    winPayments[winner] = combinedMoney;
    for (const entry of bestPerLoser) {
      if (entry.player === gobakPayer) {
        entry.gobak = true;
        entry.paidBy = gobakPayer;
        entry.paidAmount = combinedMoney;
        entry.paidFor = loserIndices.slice();
      } else {
        entry.gobak = false;
        entry.paidBy = gobakPayer;
        entry.paidAmount = 0;
        entry.paidFor = [];
      }
    }
  } else {
    for (const entry of bestPerLoser) {
      winPayments[entry.player] = -entry.money;
      winPayments[winner] += entry.money;
      entry.gobak =
        playerCount === 2 && entry.multipliers.some((m) => m.type === 'gobak');
      entry.paidBy = entry.player;
      entry.paidAmount = entry.money;
      entry.paidFor = [entry.player];
    }
  }

  const payments = winPayments.map((w, i) => w + normalizedSide[i]);

  if (playerCount === 2) {
    const single = bestPerLoser[0];
    return {
      winner,
      loser: single.player,
      losers: loserIndices,
      reason: 'stop',
      autoStop,
      baseScore: bestWinnerBreakdown.baseScore,
      goCount: winnerObj.goCount,
      scoreBeforeMultipliers: single.scoreBeforeMultipliers,
      winnerBreakdown: bestWinnerBreakdown,
      breakdown: bestWinnerBreakdown,
      perLoser: bestPerLoser,
      loserBreakdown: single.loserBreakdown,
      multipliers: single.multipliers,
      totalMultiplier: single.totalMultiplier,
      finalScore: single.finalScore,
      pointValue,
      money: single.money,
      winPayments,
      sidePayments: normalizedSide,
      payments,
      gobakPayer: null,
      nextStakeMultiplier: 1,
    };
  }

  const common = buildCommonMultipliers(
    winnerObj,
    bestWinnerBreakdown,
    stakeMultiplier,
    resolvedRules,
  );
  const totalFinalScore = bestPerLoser.reduce((sum, entry) => sum + entry.finalScore, 0);
  const totalMoney = bestPerLoser.reduce((sum, entry) => sum + entry.money, 0);

  return {
    winner,
    loser: null,
    losers: loserIndices,
    reason: 'stop',
    autoStop,
    baseScore: bestWinnerBreakdown.baseScore,
    goCount: winnerObj.goCount,
    scoreBeforeMultipliers: bestWinnerBreakdown.baseScore + winnerObj.goCount,
    winnerBreakdown: bestWinnerBreakdown,
    breakdown: bestPerLoser,
    perLoser: bestPerLoser,
    loserBreakdown: null,
    multipliers: common.multipliers,
    totalMultiplier: common.totalMultiplier,
    finalScore: totalFinalScore,
    pointValue,
    money: totalMoney,
    winPayments,
    sidePayments: normalizedSide,
    payments,
    gobakPayer,
    nextStakeMultiplier: 1,
  };
}
