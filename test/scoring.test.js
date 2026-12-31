import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateSettlement, evaluateCapturedScore, getBestBaseScore } from '../src/scoring.js';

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
    ...overrides,
  };
}

test('광 scoring: 3광(비광 없음 3점 / 비광 포함 2점), 4광(4점), 5광(15점)', () => {
  assert.equal(evaluateCapturedScore(['1-gwang', '3-gwang']).gwang, 0);
  assert.equal(evaluateCapturedScore(['1-gwang', '3-gwang', '8-gwang']).gwang, 3);
  assert.equal(evaluateCapturedScore(['1-gwang', '3-gwang', '12-gwang']).gwang, 2);
  assert.equal(evaluateCapturedScore(['1-gwang', '3-gwang', '8-gwang', '12-gwang']).gwang, 4);
  assert.equal(
    evaluateCapturedScore(['1-gwang', '3-gwang', '8-gwang', '11-gwang', '12-gwang']).gwang,
    15,
  );
});

test('열끗 scoring: 5장 1점 + 추가 장당 1점, 고도리 5점 추가', () => {
  assert.equal(evaluateCapturedScore(['2-yeol', '4-yeol', '5-yeol', '6-yeol']).yeol, 0);
  const fiveYeol = evaluateCapturedScore(['2-yeol', '4-yeol', '5-yeol', '6-yeol', '7-yeol']);
  assert.equal(fiveYeol.yeol, 1);
  assert.equal(fiveYeol.godori, 0);

  const godoriOnly = evaluateCapturedScore(['2-yeol', '4-yeol', '8-yeol']);
  assert.equal(godoriOnly.yeol, 0);
  assert.equal(godoriOnly.godori, 5);
  assert.equal(godoriOnly.baseScore, 5);

  const sixWithGodori = evaluateCapturedScore([
    '2-yeol',
    '4-yeol',
    '8-yeol',
    '5-yeol',
    '6-yeol',
    '7-yeol',
  ]);
  assert.equal(sixWithGodori.yeol, 2);
  assert.equal(sixWithGodori.godori, 5);
  assert.equal(sixWithGodori.baseScore, 7);
});

test('띠 scoring: 5장 1점 + 장당 1점, 홍단·초단·청단 각 3점, 비띠는 장수에만 포함', () => {
  const hong = evaluateCapturedScore(['1-tti', '2-tti', '3-tti']);
  assert.equal(hong.hongdan, 3);
  assert.equal(hong.tti, 0);
  assert.equal(hong.baseScore, 3);

  const cho = evaluateCapturedScore(['4-tti', '5-tti', '7-tti']);
  assert.equal(cho.chodan, 3);
  assert.equal(cho.baseScore, 3);

  const cheong = evaluateCapturedScore(['6-tti', '9-tti', '10-tti']);
  assert.equal(cheong.cheongdan, 3);
  assert.equal(cheong.baseScore, 3);

  // 비띠 포함 5장 (홍단 3 + 4-tti + 12-tti = 5장 -> 띠 1점 + 홍단 3점 = 4점)
  const fiveWithBi = evaluateCapturedScore(['1-tti', '2-tti', '3-tti', '4-tti', '12-tti']);
  assert.equal(fiveWithBi.tti, 1);
  assert.equal(fiveWithBi.hongdan, 3);
  assert.equal(fiveWithBi.baseScore, 4);
});

test('피 scoring: 쌍피 2, 쓰리피 3, 10부터 1점 + 1당 +1', () => {
  // 9 pi -> 0점 (2 + 2 + 3 + 1 + 1 = 9)
  const ninePi = evaluateCapturedScore([
    '11-ssangpi',
    '12-ssangpi',
    'bonus-threepi',
    '1-pi-1',
    '1-pi-2',
  ]);
  assert.equal(ninePi.counts.pi, 9);
  assert.equal(ninePi.pi, 0);

  // 10 pi -> 1점
  const tenPi = evaluateCapturedScore([
    '11-ssangpi',
    '12-ssangpi',
    'bonus-threepi',
    '1-pi-1',
    '1-pi-2',
    '2-pi-1',
  ]);
  assert.equal(tenPi.counts.pi, 10);
  assert.equal(tenPi.pi, 1);

  // 13 pi -> 4점
  const thirteenPi = evaluateCapturedScore([
    '11-ssangpi',
    '12-ssangpi',
    'bonus-ssangpi-1',
    'bonus-ssangpi-2',
    'bonus-threepi',
    '1-pi-1',
    '1-pi-2',
  ]);
  assert.equal(thirteenPi.counts.pi, 13);
  assert.equal(thirteenPi.pi, 4);
});

test('국진 자동 계산: 승자에게 최종 지불액이 큰 쪽(기본점수 및 멍박 배수 고려)', () => {
  // Case 1: 승자가 피 9 + 국진 + 고도리(5) -> 국진을 피로 쓰면 피 11(2점)+고도리(5)=7점, 열끗으로 쓰면 5점
  const winner1 = makePlayer({
    captured: [
      '2-yeol',
      '4-yeol',
      '8-yeol',
      '9-yeol', // 국진
      '11-ssangpi',
      '12-ssangpi',
      'bonus-threepi',
      '1-pi-1',
      '1-pi-2',
    ],
  });
  const loser1 = makePlayer({
    captured: ['1-gwang', '3-pi-1', '3-pi-2', '4-pi-1', '4-pi-2', '5-pi-1', '5-pi-2', '6-pi-1', '6-pi-2'],
  });
  assert.equal(getBestBaseScore(winner1.captured), 7);
  const res1 = calculateSettlement({
    winner: 0,
    loser: 1,
    winnerPlayer: winner1,
    loserPlayer: loser1,
    stakeMultiplier: 1,
    pointValue: 100,
  });
  assert.equal(res1.breakdown.gukjinAs, 'pi');
  assert.equal(res1.baseScore, 7);
  assert.equal(res1.finalScore, 7);

  // Case 2: 승자가 열끗 7장(국진 포함, 고도리 포함 -> 3+5=8점, 멍박 2배 -> 16점)
  // vs 국진을 쌍피로 쓰면 열끗 6장(2+5=7점, 멍박 없음) + 피 11(2점) = 9점(멍박 없음 -> 9점)
  // 최종 지불액은 열끗(16점) > 쌍피(9점) 이므로 국진을 'yeol'로 선택해야 한다!
  const winner2 = makePlayer({
    captured: [
      '2-yeol',
      '4-yeol',
      '8-yeol',
      '5-yeol',
      '6-yeol',
      '7-yeol',
      '9-yeol', // 7번째 열끗 (국진)
      '11-ssangpi',
      '12-ssangpi',
      'bonus-threepi',
      '1-pi-1',
      '1-pi-2', // 피 9
    ],
  });
  const loser2 = makePlayer({
    captured: ['3-pi-1', '3-pi-2', '4-pi-1', '4-pi-2', '5-pi-1', '5-pi-2', '6-pi-1', '6-pi-2'], // 피 8 -> 피박 없음
  });
  const res2 = calculateSettlement({
    winner: 0,
    loser: 1,
    winnerPlayer: winner2,
    loserPlayer: loser2,
    stakeMultiplier: 1,
    pointValue: 100,
  });
  assert.equal(res2.breakdown.gukjinAs, 'yeol');
  assert.equal(res2.baseScore, 8);
  assert.equal(res2.finalScore, 16);
  assert.ok(res2.multipliers.some((m) => m.type === 'meongbak'));
});

test('국진 자동 계산: 패자에게 최종 지불액이 작은 쪽(피박 회피 및 0피 면제 유지)', () => {
  const winner = makePlayer({
    captured: [
      '1-gwang',
      '3-gwang',
      '8-gwang', // 3점
      '11-ssangpi',
      '12-ssangpi',
      'bonus-ssangpi-1',
      'bonus-ssangpi-2',
      'bonus-threepi',
      '1-pi-1',
      '1-pi-2', // 피 13 -> 4점, 총 7점
    ],
  });

  // Case 1: 패자가 피 6 + 국진 -> 국진을 쌍피로 쓰면 피 8이 되어 피박 면제!
  const loserSixPi = makePlayer({
    captured: [
      '11-gwang', // 광박 방지
      '9-yeol', // 국진
      '2-pi-1',
      '2-pi-2',
      '3-pi-1',
      '3-pi-2',
      '4-pi-1',
      '4-pi-2',
    ],
  });
  const res1 = calculateSettlement({
    winner: 0,
    loser: 1,
    winnerPlayer: winner,
    loserPlayer: loserSixPi,
  });
  assert.equal(res1.loserBreakdown.gukjinAs, 'pi');
  assert.equal(res1.loserBreakdown.counts.pi, 8);
  assert.equal(res1.multipliers.some((m) => m.type === 'pibak'), false);
  assert.equal(res1.finalScore, 7);

  // Case 2: 패자가 피 0 + 국진 -> 국진을 쌍피로 쓰면 피 2(피박 2배!), 열끗으로 두면 피 0(면제!)
  const loserZeroPi = makePlayer({
    captured: ['11-gwang', '9-yeol'],
  });
  const res2 = calculateSettlement({
    winner: 0,
    loser: 1,
    winnerPlayer: winner,
    loserPlayer: loserZeroPi,
  });
  assert.equal(res2.loserBreakdown.gukjinAs, 'yeol');
  assert.equal(res2.loserBreakdown.counts.pi, 0);
  assert.equal(res2.multipliers.some((m) => m.type === 'pibak'), false);
  assert.equal(res2.finalScore, 7);
});

test('정산: 고 보너스/배수, 피박(0 면제, 1~7 2배), 광박, 멍박, 고박, 흔들기·폭탄, stakeMultiplier, 돈', () => {
  const baseWinnerCaptured = [
    '1-gwang',
    '3-gwang',
    '8-gwang', // 광 3점
    '2-yeol',
    '4-yeol',
    '5-yeol',
    '6-yeol',
    '7-yeol',
    '8-yeol',
    '10-yeol', // 열끗 7장(3점) + 고도리(5점) -> 멍박!
    '11-ssangpi',
    '12-ssangpi',
    'bonus-ssangpi-1',
    'bonus-ssangpi-2',
    'bonus-threepi', // 피 11 -> 2점
  ]; // 기본점수 = 3 + 3 + 5 + 2 = 13점

  const winner = makePlayer({
    captured: baseWinnerCaptured,
    goCount: 4, // +4점, 배수 2^(4-2) = 4배
    shakeCount: 1, // 2배
    bombCount: 2, // 4배
  });
  const loser = makePlayer({
    captured: ['1-pi-1', '1-pi-2'], // 피 2 -> 피박 2배, 광 0 -> 광박 2배
    goCount: 1, // 고박 2배
  });

  const result = calculateSettlement({
    winner: 0,
    loser: 1,
    winnerPlayer: winner,
    loserPlayer: loser,
    stakeMultiplier: 2,
    pointValue: 500,
  });

  // scoreBeforeMultipliers = 13 + 4 = 17
  // multipliers: go(4) * pibak(2) * gwangbak(2) * meongbak(2) * gobak(2) * shake(2) * bomb(4) * stake(2) = 1024
  assert.equal(result.baseScore, 13);
  assert.equal(result.goCount, 4);
  assert.equal(result.scoreBeforeMultipliers, 17);
  assert.equal(result.totalMultiplier, 1024);
  assert.equal(result.finalScore, 17 * 1024);
  assert.equal(result.money, 17 * 1024 * 500);

  const types = result.multipliers.map((m) => m.type);
  assert.deepEqual(types, ['go', 'pibak', 'gwangbak', 'meongbak', 'gobak', 'shake', 'bomb', 'stake']);

  // 1고, 2고는 고 배수 없음 (+1, +2만 적용)
  const w2Go = makePlayer({ captured: ['1-gwang', '3-gwang', '8-gwang', '1-tti', '2-tti', '3-tti', '4-tti', '5-tti'], goCount: 2 });
  const lSafe = makePlayer({ captured: ['11-gwang'] });
  const res2Go = calculateSettlement({ winner: 0, loser: 1, winnerPlayer: w2Go, loserPlayer: lSafe });
  assert.equal(res2Go.baseScore, 7);
  assert.equal(res2Go.scoreBeforeMultipliers, 9);
  assert.equal(res2Go.totalMultiplier, 1);
  assert.equal(res2Go.finalScore, 9);

  // 3고는 +3, x2
  const w3Go = makePlayer({ captured: w2Go.captured, goCount: 3 });
  const res3Go = calculateSettlement({ winner: 0, loser: 1, winnerPlayer: w3Go, loserPlayer: lSafe });
  assert.equal(res3Go.scoreBeforeMultipliers, 10);
  assert.equal(res3Go.totalMultiplier, 2);
  assert.equal(res3Go.finalScore, 20);
});

test('특수 승리 정산: 총통(10점), 3뻑(7점)은 고 보너스·박 배수 없이 stakeMultiplier만 적용', () => {
  const winner = makePlayer({ goCount: 3, shakeCount: 2, bombCount: 1 });
  const loser = makePlayer({ goCount: 2 });

  const chong = calculateSettlement({
    winner: 0,
    loser: 1,
    winnerPlayer: winner,
    loserPlayer: loser,
    stakeMultiplier: 2,
    pointValue: 100,
    reason: 'chongtong',
  });
  assert.equal(chong.baseScore, 10);
  assert.equal(chong.totalMultiplier, 2);
  assert.equal(chong.finalScore, 20);
  assert.equal(chong.money, 2000);
  assert.deepEqual(chong.multipliers, [{ type: 'stake', factor: 2 }]);

  const threePpuk = calculateSettlement({
    winner: 1,
    loser: 0,
    winnerPlayer: winner,
    loserPlayer: loser,
    stakeMultiplier: 4,
    pointValue: 200,
    reason: 'threePpuk',
  });
  assert.equal(threePpuk.baseScore, 7);
  assert.equal(threePpuk.totalMultiplier, 4);
  assert.equal(threePpuk.finalScore, 28);
  assert.equal(threePpuk.money, 5600);
  assert.deepEqual(threePpuk.multipliers, [{ type: 'stake', factor: 4 }]);
});
