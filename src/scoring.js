import { getCard } from './cards.js';

const GODORI_IDS = ['2-yeol', '4-yeol', '8-yeol'];
const HONGDAN_IDS = ['1-tti', '2-tti', '3-tti'];
const CHODAN_IDS = ['4-tti', '5-tti', '7-tti'];
const CHEONGDAN_IDS = ['6-tti', '9-tti', '10-tti'];
const GUKJIN_ID = '9-yeol';

/**
 * Evaluates a single player's captured cards under a specific Gukjin mode ('yeol' | 'pi').
 */
export function evaluateCapturedScore(capturedIds, gukjinAs = 'yeol') {
  const idSet = new Set(capturedIds);
  const hasGukjin = idSet.has(GUKJIN_ID);
  const effectiveGukjinAs = hasGukjin ? gukjinAs : null;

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
  const godori = GODORI_IDS.every((id) => idSet.has(id)) ? 5 : 0;

  const tti = ttiCount >= 5 ? ttiCount - 4 : 0;
  const hongdan = HONGDAN_IDS.every((id) => idSet.has(id)) ? 3 : 0;
  const chodan = CHODAN_IDS.every((id) => idSet.has(id)) ? 3 : 0;
  const cheongdan = CHEONGDAN_IDS.every((id) => idSet.has(id)) ? 3 : 0;

  const pi = piCount >= 10 ? piCount - 9 : 0;

  const baseScore = gwang + yeol + godori + tti + hongdan + chodan + cheongdan + pi;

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
    counts: {
      gwang: gwangCount,
      yeol: yeolCount,
      tti: ttiCount,
      pi: piCount,
    },
    gukjinAs: effectiveGukjinAs,
  };
}

/**
 * Returns the maximum achievable base score (excluding Go bonus & multipliers)
 * for Go/Stop eligibility checks.
 */
export function getBestBaseScore(capturedIds) {
  const hasGukjin = capturedIds.includes(GUKJIN_ID);
  if (!hasGukjin) {
    return evaluateCapturedScore(capturedIds, 'yeol').baseScore;
  }
  const asYeol = evaluateCapturedScore(capturedIds, 'yeol').baseScore;
  const asPi = evaluateCapturedScore(capturedIds, 'pi').baseScore;
  return Math.max(asYeol, asPi);
}

function evaluateSettlementPair({
  winner,
  loser,
  winnerPlayer,
  loserPlayer,
  winnerBreakdown,
  loserBreakdown,
  stakeMultiplier,
  pointValue,
  autoStop,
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

  // 피박: 승자가 피로 점수를 냈고(피 10 이상), 패자의 피가 1~7이면 2배. 0이면 면제.
  if (
    winnerBreakdown.pi > 0 &&
    loserBreakdown.counts.pi >= 1 &&
    loserBreakdown.counts.pi <= 7
  ) {
    multipliers.push({ type: 'pibak', factor: 2 });
    totalMultiplier *= 2;
  }

  // 광박: 승자가 광으로 점수를 냈고, 패자의 광이 0장이면 2배.
  if (winnerBreakdown.gwang > 0 && loserBreakdown.counts.gwang === 0) {
    multipliers.push({ type: 'gwangbak', factor: 2 });
    totalMultiplier *= 2;
  }

  // 멍박: 승자의 열끗이 7장 이상이면 2배.
  if (winnerBreakdown.counts.yeol >= 7) {
    multipliers.push({ type: 'meongbak', factor: 2 });
    totalMultiplier *= 2;
  }

  // 고박: 패자가 그 판에서 고를 한 적이 있으면 2배.
  if (loserPlayer.goCount > 0) {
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

  if (stakeMultiplier !== 1) {
    multipliers.push({ type: 'stake', factor: stakeMultiplier });
    totalMultiplier *= stakeMultiplier;
  }

  const finalScore = scoreBeforeMultipliers * totalMultiplier;
  const money = finalScore * pointValue;

  return {
    winner,
    loser,
    reason: 'stop',
    autoStop,
    baseScore: winnerBreakdown.baseScore,
    goCount,
    scoreBeforeMultipliers,
    breakdown: winnerBreakdown,
    loserBreakdown,
    multipliers,
    totalMultiplier,
    finalScore,
    pointValue,
    money,
    nextStakeMultiplier: 1,
  };
}

/**
 * Calculates final settlement for normal wins ('stop') and special wins ('chongtong', 'threePpuk').
 * Automatically optimizes Gukjin (9-yeol) to maximize payout for the winner or minimize payout for the loser.
 */
export function calculateSettlement({
  winner,
  loser = 1 - winner,
  winnerPlayer,
  loserPlayer,
  stakeMultiplier = 1,
  pointValue = 100,
  reason = 'stop',
  autoStop = false,
}) {
  if (reason === 'chongtong' || reason === 'threePpuk') {
    const baseScore = reason === 'chongtong' ? 10 : 7;
    const multipliers =
      stakeMultiplier !== 1 ? [{ type: 'stake', factor: stakeMultiplier }] : [];
    const finalScore = baseScore * stakeMultiplier;
    return {
      winner,
      loser,
      reason,
      autoStop: false,
      baseScore,
      goCount: 0,
      scoreBeforeMultipliers: baseScore,
      breakdown: { [reason]: baseScore },
      loserBreakdown: null,
      multipliers,
      totalMultiplier: stakeMultiplier,
      finalScore,
      pointValue,
      money: finalScore * pointValue,
      nextStakeMultiplier: 1,
    };
  }

  const winnerHasGukjin = winnerPlayer.captured.includes(GUKJIN_ID);
  const loserHasGukjin = loserPlayer.captured.includes(GUKJIN_ID);

  const winnerModes = winnerHasGukjin ? ['yeol', 'pi'] : ['yeol'];
  const loserModes = loserHasGukjin ? ['yeol', 'pi'] : ['yeol'];

  let winnerBreakdowns = winnerModes.map((mode) =>
    evaluateCapturedScore(winnerPlayer.captured, mode),
  );

  // If winner holds Gukjin, only allow modes that satisfy the win threshold when at least one does.
  if (winnerHasGukjin) {
    const validForWin = winnerBreakdowns.filter(
      (b) => b.baseScore >= 7 && (winnerPlayer.goCount === 0 || b.baseScore > winnerPlayer.lastGoScore),
    );
    if (validForWin.length > 0) {
      winnerBreakdowns = validForWin;
    }
  }

  const loserBreakdowns = loserModes.map((mode) =>
    evaluateCapturedScore(loserPlayer.captured, mode),
  );

  // Winner maximizes final payment; loser minimizes final payment.
  // In real play at most one player holds Gukjin.
  let bestResult = null;
  for (const wb of winnerBreakdowns) {
    let worstForWinner = null;
    for (const lb of loserBreakdowns) {
      const candidate = evaluateSettlementPair({
        winner,
        loser,
        winnerPlayer,
        loserPlayer,
        winnerBreakdown: wb,
        loserBreakdown: lb,
        stakeMultiplier,
        pointValue,
        autoStop,
      });
      if (!worstForWinner || candidate.money < worstForWinner.money) {
        worstForWinner = candidate;
      }
    }
    if (!bestResult || worstForWinner.money > bestResult.money) {
      bestResult = worstForWinner;
    }
  }

  return bestResult;
}
