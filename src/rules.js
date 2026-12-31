export const PRESET_DISCLAIMER =
  '신문 기사에 소개된 사례이며 지역 전체의 공식 규칙이 아님';

const SOURCE_WIKI = Object.freeze({
  title: '위키백과 고스톱',
  url: 'https://ko.wikipedia.org/wiki/%EA%B3%A0%EC%8A%A4%ED%86%B1',
});

const SOURCE_H = Object.freeze({
  title: '한국일보 2003-09-05, 八道 고스톱 룰',
  url: 'https://www.hankookilbo.com/News/Read/200309050087208606',
});

const SOURCE_B = Object.freeze({
  title: '부산일보 2005-09-15',
  url: 'https://www.busan.com/view/busan/view.php?code=20050915000152',
});

const SOURCE_N = Object.freeze({
  title: '농민신문 2013-09-09',
  url: 'https://www.nongmin.com/52968',
});

const BOOL_APPLY_CHOICES = Object.freeze([
  Object.freeze({ value: true, label: '적용' }),
  Object.freeze({ value: false, label: '미적용' }),
]);

const BOOL_ALLOW_CHOICES = Object.freeze([
  Object.freeze({ value: true, label: '허용' }),
  Object.freeze({ value: false, label: '불가' }),
]);

export const RULE_OPTIONS = Object.freeze([
  Object.freeze({
    key: 'winScore',
    name: '나는 점수',
    description: '고 또는 스톱을 선언할 수 있는 최소 기본 점수입니다.',
    category: '기본',
    choices: Object.freeze([
      Object.freeze({ value: 3, label: '3점' }),
      Object.freeze({ value: 5, label: '5점' }),
      Object.freeze({ value: 7, label: '7점' }),
    ]),
  }),
  Object.freeze({
    key: 'bonusCards',
    name: '보너스패 수',
    description:
      '덱에 넣는 보너스패 장수입니다. 2장=쌍피 2, 3장=쌍피 2+쓰리피 1, 4~5장은 쌍피를 추가합니다.',
    category: '기본',
    choices: Object.freeze([
      Object.freeze({ value: 0, label: '0장' }),
      Object.freeze({ value: 2, label: '2장' }),
      Object.freeze({ value: 3, label: '3장' }),
      Object.freeze({ value: 4, label: '4장' }),
      Object.freeze({ value: 5, label: '5장' }),
    ]),
  }),
  Object.freeze({
    key: 'pibakMax',
    name: '피박 기준',
    description: '승자가 피로 점수를 냈을 때 패자의 피가 이 장수 이하(0장 면제)이면 피박 2배입니다.',
    category: '박',
    choices: Object.freeze([
      Object.freeze({ value: 0, label: '피박 없음' }),
      Object.freeze({ value: 4, label: '4장 이하' }),
      Object.freeze({ value: 5, label: '5장 이하' }),
      Object.freeze({ value: 6, label: '6장 이하' }),
      Object.freeze({ value: 7, label: '7장 이하' }),
    ]),
  }),
  Object.freeze({
    key: 'gwangbak',
    name: '광박',
    description: '승자가 광으로 점수를 냈고 패자의 광이 0장이면 2배입니다.',
    category: '박',
    choices: BOOL_APPLY_CHOICES,
  }),
  Object.freeze({
    key: 'meongbak',
    name: '멍박',
    description: '승자의 열끗이 7장 이상이면 2배입니다.',
    category: '박',
    choices: BOOL_APPLY_CHOICES,
  }),
  Object.freeze({
    key: 'gobak',
    name: '고박',
    description:
      '고를 했던 패자가 지면 2인은 2배, 3인은 고를 했던 1명이 다른 패자 몫까지 함께 지불합니다.',
    category: '박',
    choices: BOOL_APPLY_CHOICES,
  }),
  Object.freeze({
    key: 'shake',
    name: '흔들기',
    description: '손에 같은 달 3장(바닥 0장)일 때 흔들기 선언(×2)을 허용합니다.',
    category: '진행',
    choices: BOOL_ALLOW_CHOICES,
  }),
  Object.freeze({
    key: 'bomb',
    name: '폭탄',
    description: '손에 같은 달 3장(바닥 1장)일 때 폭탄(×2, 피 1장, 뒤집기 턴 2회)을 허용합니다.',
    category: '진행',
    choices: BOOL_ALLOW_CHOICES,
  }),
  Object.freeze({
    key: 'jjokSteal',
    name: '쪽 피 뺏기',
    description: '쪽이 났을 때 다른 사람에게서 피 1장씩 뺏습니다.',
    category: '피 뺏기',
    choices: BOOL_APPLY_CHOICES,
  }),
  Object.freeze({
    key: 'ttadakSteal',
    name: '따닥 피 뺏기',
    description: '따닥이 났을 때 다른 사람에게서 피 1장씩 뺏습니다.',
    category: '피 뺏기',
    choices: BOOL_APPLY_CHOICES,
  }),
  Object.freeze({
    key: 'sweepSteal',
    name: '싹쓸이 피 뺏기',
    description: '바닥을 싹쓸이했을 때 다른 사람에게서 피 1장씩 뺏습니다.',
    category: '피 뺏기',
    choices: BOOL_APPLY_CHOICES,
  }),
  Object.freeze({
    key: 'selfPpukPi',
    name: '자뻑 피 뺏기',
    description: '자기가 만든 뻑 더미를 먹을 때 다른 사람에게서 뺏는 피 장수입니다.',
    category: '피 뺏기',
    choices: Object.freeze([
      Object.freeze({ value: 1, label: '1장' }),
      Object.freeze({ value: 2, label: '2장' }),
    ]),
  }),
  Object.freeze({
    key: 'threePpukWin',
    name: '3뻑 즉시 승리',
    description: '한 판에 뻑을 3번 만들면 나는 점수로 즉시 승리합니다.',
    category: '특수',
    choices: BOOL_APPLY_CHOICES,
  }),
  Object.freeze({
    key: 'chongtongScore',
    name: '총통 점수',
    description: '처음 손패에 같은 달 4장이 있을 때 즉시 승리 점수입니다. 0이면 총통이 없습니다.',
    category: '특수',
    choices: Object.freeze([
      Object.freeze({ value: 0, label: '총통 없음' }),
      Object.freeze({ value: 10, label: '10점' }),
      Object.freeze({ value: 20, label: '20점' }),
    ]),
  }),
  Object.freeze({
    key: 'firstPpukPoints',
    name: '첫뻑 보상',
    description:
      '자기 첫 차례에 뻑이면 다른 사람마다 즉시 이 점수×점당 금액을 받습니다. 연뻑 2배, 삼연뻑 4배.',
    category: '특수',
    choices: Object.freeze([
      Object.freeze({ value: 0, label: '없음' }),
      Object.freeze({ value: 5, label: '5점' }),
      Object.freeze({ value: 10, label: '10점' }),
    ]),
  }),
  Object.freeze({
    key: 'nagariDouble',
    name: '나가리 다음 판 2배',
    description: '나가리가 나면 다음 판 배수를 2배로 올립니다.',
    category: '기본',
    choices: BOOL_APPLY_CHOICES,
  }),
  Object.freeze({
    key: 'gukjin',
    name: '9월 국진',
    description: '9월 열끗(국진)을 열끗으로 셀지 쌍피로 셀지 정합니다.',
    category: '점수',
    choices: Object.freeze([
      Object.freeze({ value: 'auto', label: '유리한 쪽 자동' }),
      Object.freeze({ value: 'yeol', label: '열끗 고정' }),
      Object.freeze({ value: 'pi', label: '쌍피 고정' }),
    ]),
  }),
  Object.freeze({
    key: 'choPigSsangpi',
    name: '5·7월 열끗 쌍피',
    description: '5월·7월 열끗도 국진처럼 열끗 또는 쌍피 중 유리한 쪽으로 자동 계산합니다.',
    category: '점수',
    choices: BOOL_APPLY_CHOICES,
  }),
  Object.freeze({
    key: 'biGodori',
    name: '비고도리',
    description: '8월 새를 포함한 고도리 새 2장과 12월 열끗을 모아도 고도리(5점)로 인정합니다.',
    category: '점수',
    choices: BOOL_APPLY_CHOICES,
  }),
  Object.freeze({
    key: 'danScore',
    name: '단 점수',
    description: '홍단·청단·초단 완성 시 점수입니다.',
    category: '점수',
    choices: Object.freeze([
      Object.freeze({ value: 3, label: '3점' }),
      Object.freeze({ value: 5, label: '5점' }),
    ]),
  }),
  Object.freeze({
    key: 'teukpi',
    name: '특피',
    description:
      '9월 열끗·11월 쌍피·12월 쌍피를 모두 먹으면 +3점, 처음 완성할 때 다른 사람에게서 피 1장씩 뺏습니다.',
    category: '지역 규칙',
    choices: BOOL_APPLY_CHOICES,
  }),
  Object.freeze({
    key: 'baekhwajeom',
    name: '백화점',
    description: '한 차례에 광·열끗·띠·피를 모두 가져오면 다른 사람에게서 피 1장씩 뺏습니다.',
    category: '지역 규칙',
    choices: BOOL_APPLY_CHOICES,
  }),
  Object.freeze({
    key: 'threePairs',
    name: '세 쌍 (×3)',
    description: '처음 손패에 같은 달 2장씩 3묶음 이상이면 이길 때 점수가 3배가 됩니다.',
    category: '지역 규칙',
    choices: BOOL_APPLY_CHOICES,
  }),
  Object.freeze({
    key: 'openingPiReward',
    name: '첫 손패 피 보상',
    description:
      '처음 손패의 피(장수, 보너스 포함)가 3인 7장·2인 8장 이상이면 시작 시 다른 사람마다 10점어치를 받습니다.',
    category: '지역 규칙',
    choices: BOOL_APPLY_CHOICES,
  }),
  Object.freeze({
    key: 'nagariDeclare',
    name: '나가리 선언',
    description: '고/스톱 선택 시 승자 없이 다음 판 2배로 넘기는 나가리를 고를 수 있습니다.',
    category: '지역 규칙',
    choices: BOOL_APPLY_CHOICES,
  }),
]);

const ALLOWED_VALUES_BY_KEY = Object.create(null);
for (const opt of RULE_OPTIONS) {
  ALLOWED_VALUES_BY_KEY[opt.key] = new Set(opt.choices.map((c) => c.value));
}

export function DEFAULT_RULES(playerCount = 2) {
  const isThree = playerCount === 3;
  return {
    winScore: isThree ? 3 : 7,
    bonusCards: 3,
    pibakMax: isThree ? 5 : 7,
    gwangbak: true,
    meongbak: true,
    gobak: true,
    shake: true,
    bomb: true,
    jjokSteal: true,
    ttadakSteal: true,
    sweepSteal: true,
    selfPpukPi: 2,
    threePpukWin: true,
    chongtongScore: 10,
    firstPpukPoints: 0,
    nagariDouble: true,
    gukjin: 'auto',
    choPigSsangpi: false,
    biGodori: false,
    danScore: 3,
    teukpi: false,
    baekhwajeom: false,
    threePairs: false,
    openingPiReward: false,
    nagariDeclare: false,
  };
}

export function normalizeRules(raw, playerCount = 2) {
  const defaults = DEFAULT_RULES(playerCount);
  if (!raw || typeof raw !== 'object') {
    return defaults;
  }

  const out = { ...defaults };
  for (const opt of RULE_OPTIONS) {
    const key = opt.key;
    if (Object.hasOwn(raw, key) && ALLOWED_VALUES_BY_KEY[key].has(raw[key])) {
      out[key] = raw[key];
    }
  }
  return out;
}

export const PRESETS = Object.freeze([
  Object.freeze({
    id: 'standard',
    name: '표준',
    regions: Object.freeze(['표준', '전국', '기본', '서울']),
    summary: '기본 맞고·고스톱 규칙',
    overrides: Object.freeze({}),
    sources: Object.freeze([SOURCE_WIKI]),
    notes: '',
  }),
  Object.freeze({
    id: 'daegu',
    name: '대구·경북식',
    regions: Object.freeze(['대구', '경북', '경상북도', '포항', '구미', '경주', '안동']),
    summary: '5·7월 열끗 쌍피 허용, 백화점(광·열끗·띠·피 동시 획득 시 피 1장)',
    overrides: Object.freeze({
      choPigSsangpi: true,
      baekhwajeom: true,
    }),
    sources: Object.freeze([SOURCE_H]),
    notes: '',
  }),
  Object.freeze({
    id: 'busan',
    name: '부산·경남식',
    regions: Object.freeze(['부산', '경남', '경상남도', '울산', '창원', '김해', '진주']),
    summary: '비고도리(8월 새 포함 고도리 새 2장 + 12월 열끗도 고도리 5점)',
    overrides: Object.freeze({
      biGodori: true,
    }),
    sources: Object.freeze([SOURCE_H, SOURCE_N]),
    notes: '8월 새를 반드시 포함',
  }),
  Object.freeze({
    id: 'gyeongsang',
    name: '경상식',
    regions: Object.freeze(['경상', '영남', '경상도', '대구', '부산', '경북', '경남']),
    summary: '5·7월 열끗 쌍피 허용, 비고도리 적용',
    overrides: Object.freeze({
      choPigSsangpi: true,
      biGodori: true,
    }),
    sources: Object.freeze([SOURCE_N]),
    notes: '',
  }),
  Object.freeze({
    id: 'geoje',
    name: '거제·통영식',
    regions: Object.freeze(['거제', '통영', '경남', '남해']),
    summary: '홍단·청단·초단 각 5점',
    overrides: Object.freeze({
      danScore: 5,
    }),
    sources: Object.freeze([SOURCE_B]),
    notes: '',
  }),
  Object.freeze({
    id: 'gwangju',
    name: '광주·전남식',
    regions: Object.freeze(['광주', '전남', '전라남도', '목포', '여수', '순천', '나주']),
    summary: '첫뻑 10점(연뻑 2배·삼연뻑 4배), 총통 20점',
    overrides: Object.freeze({
      firstPpukPoints: 10,
      chongtongScore: 20,
    }),
    sources: Object.freeze([SOURCE_H]),
    notes:
      '기사의 "점수의 10배"를 첫뻑 10점, "4장 10배"를 총통 점수 ×10 대신 총통 점수 20점으로 적용',
  }),
  Object.freeze({
    id: 'jeolla',
    name: '전라식',
    regions: Object.freeze(['전라', '호남', '전라도', '광주', '전남', '전북']),
    summary: '특피(9월 열끗·11월 쌍피·12월 쌍피 모두 먹으면 +3점 및 피 1장)',
    overrides: Object.freeze({
      teukpi: true,
    }),
    sources: Object.freeze([SOURCE_N]),
    notes:
      '기사의 "국화·똥·비 열끗"은 11월에 열끗이 없어 9월 열끗·11월 쌍피·12월 쌍피로 해석',
  }),
  Object.freeze({
    id: 'jeonju',
    name: '전주식',
    regions: Object.freeze(['전주', '전북', '전라북도', '익산', '군산']),
    summary: '고/스톱 선택 시 나가리 선언 가능',
    overrides: Object.freeze({
      nagariDeclare: true,
    }),
    sources: Object.freeze([SOURCE_H]),
    notes: '',
  }),
  Object.freeze({
    id: 'gyeonggi',
    name: '수원·경기식',
    regions: Object.freeze(['수원', '경기', '경기도', '인천', '용인', '성남', '고양']),
    summary: '처음 손패에 같은 달 2장씩 3묶음 이상이면 이길 때 3배',
    overrides: Object.freeze({
      threePairs: true,
    }),
    sources: Object.freeze([SOURCE_H]),
    notes: '',
  }),
  Object.freeze({
    id: 'gangwon',
    name: '강원식',
    regions: Object.freeze(['강원', '강원도', '강원특별자치도', '춘천', '원주', '강릉', '속초']),
    summary: '보너스패 5장, 처음 손패 피가 많으면 시작 보상 10점',
    overrides: Object.freeze({
      bonusCards: 5,
      openingPiReward: true,
    }),
    sources: Object.freeze([SOURCE_H, SOURCE_N]),
    notes: '',
  }),
]);

export function getPresetById(id) {
  return PRESETS.find((p) => p.id === id) || null;
}

export function getPresetRules(id, playerCount = 2) {
  const preset = getPresetById(id);
  return normalizeRules(preset ? preset.overrides : null, playerCount);
}
