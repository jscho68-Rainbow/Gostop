# 업그레이드 규칙 명세: 2~3인과 규칙 설정

`RULES.md`(2인 맞고)를 바탕으로 한다. 여기서 말하지 않은 것은 `RULES.md` 그대로다.
상대는 모두 컴퓨터, 최대 3명, 광팔기 없음.

## 호환 조건 (가장 중요)
- `createGame({ seed })`처럼 `players`/`rules` 없이 부르면 지금의 2인 맞고와 **똑같이** 동작한다(같은 seed → 같은 배패, 같은 점수). 기존 테스트는 고치지 않고 통과해야 한다(상태 모양이 늘어나는 것은 괜찮다).
- 저장된 옛 판(규칙 정보 없음)은 표준 2인 규칙으로 이어서 할 수 있어야 한다.

## API
- `src/rules.js`(새 파일): `DEFAULT_RULES(playerCount)`, `normalizeRules(raw, playerCount)`(모르는 값·잘못된 값은 기본값), `PRESETS`, `RULE_OPTIONS`(설정 화면용 목록: key, 한글 이름, 설명, 선택지).
- `createGame({ seed, players = 2, firstPlayer = 0, stakeMultiplier = 1, pointValue = 100, rules })`. `state.rules`, `state.players`(길이 2 또는 3). 차례는 0 → 1 → 2 → 0.

## 3인 진행
- 손패 7장, 바닥 6장, 나머지 더미. (2인은 10장/8장 그대로)
- 총통·바닥 4장·바닥 보너스 처리는 2인과 같다. 총통자가 둘 이상이면 다시 나눈다.
- 피 뺏기는 **다른 모든 사람에게서** 각각(2인과 같은 우선순위).
- 났다: 3점 이상. 고/스톱 규칙은 같다(직전 고 점수보다 높아야).
- 마지막 차례 예외, 폭탄의 뒤집기 턴, 낼 것 없는 사람 건너뛰기 규칙은 2인과 같다.
- 모두 낼 것이 없는데 스톱이 없으면 나가리.

## 정산 (N인)
- 승자 최종 점수는 **패자마다 따로** 계산한다: (기본 점수 + 고 점수) × 공통 배수(고 3회 이상, 흔들기·폭탄, 멍박, 판 배수, 세 쌍 배수) × 그 패자의 피박·광박.
- 3인 피박 기준은 5장 이하(0장 면제), 2인은 7장 이하.
- 고박: 2인은 지금처럼 2배. 3인은 고를 했던 패자가 **다른 패자의 몫까지** 낸다(그 사람 혼자 합계를 지불). 고를 한 패자가 둘이면 고박 없이 각자 낸다.
- 결과: `result.payments`(길이 N, 받는 사람은 +, 내는 사람은 −, 합 0), `result.breakdown`(패자별 점수·배수), 기존 2인 필드(`winner`, `finalScore`, `money` 등)는 2인일 때 그대로 둔다.
- 즉시 보상(첫뻑 등)은 판 중에 `state.sidePayments`(길이 N, 합 0)에 쌓고 `result.payments`에 더한다. 나가리여도 지급한다. 화면 표시용 이벤트를 낸다: `{type:'reward', kind, player, points}`.

## 규칙 옵션 (괄호는 2인 / 3인 기본값)
| key | 내용 | 값 |
|---|---|---|
| `winScore` | 나는 점수 | 3,5,7 (7 / 3) |
| `bonusCards` | 보너스패 수 | 0,2,3,4,5 (3). 2장=쌍피 2, 3장=쌍피 2+쓰리피 1, 4장·5장은 쌍피를 더한다. 새 id `bonus-4`, `bonus-5` |
| `pibakMax` | 피박 기준(이하) | 0(피박 없음),4,5,6,7 (7 / 5) |
| `gwangbak`, `meongbak`, `gobak` | 박 적용 | true |
| `shake`, `bomb` | 흔들기·폭탄 허용 | true |
| `jjokSteal`, `ttadakSteal`, `sweepSteal` | 해당 상황 피 뺏기 | true |
| `selfPpukPi` | 자뻑 먹을 때 뺏는 피 | 1,2 (2) |
| `threePpukWin` | 3뻑 즉시 승리(점수는 winScore... 2인 7점/3인 3점) | true |
| `chongtongScore` | 총통 점수 (0이면 총통 없음) | 0,10,20 (10) |
| `firstPpukPoints` | 그 판 첫 차례(선의 첫 턴)에 뻑: 즉시 다른 사람마다 이 점수×점당 금액. 바로 다음 그 사람 차례에도 뻑(연뻑)이면 2배, 세 번째(삼연뻑)면 4배. 다른 사람은 자기 첫 턴 뻑이 첫뻑이다. | 0,5,10 (0) |
| `nagariDouble` | 나가리 다음 판 2배 | true |
| `gukjin` | 9월 열끗 | 'auto'(유리한 쪽),'yeol','pi' ('auto') |
| `choPigSsangpi` | 5월·7월 열끗을 쌍피로도 칠 수 있음(국진처럼 유리한 쪽 자동) | false |
| `biGodori` | 8월 새를 포함해 고도리 새 2장 + 12월 열끗도 고도리(5점) | false |
| `danScore` | 홍단·청단·초단 점수 | 3,5 (3) |
| `teukpi` | 9월 열끗·11월 쌍피·12월 쌍피를 모두 먹으면 +3점, 처음 완성할 때 다른 사람에게서 피 1장씩 | false |
| `baekhwajeom` | 한 차례에 광·열끗·띠·피를 모두 가져오면 다른 사람에게서 피 1장씩 | false |
| `threePairs` | 처음 손패에 같은 달 2장씩 3묶음 이상이면, 이길 때 3배(자동 적용) | false |
| `openingPiReward` | 처음 손패의 피(장수, 보너스 포함)가 7장 이상이면 시작할 때 다른 사람마다 10점어치 지급. 2인 10장 손패에서는 8장 이상 | false |
| `nagariDeclare` | 고/스톱 때 '나가리'도 선택 가능(승자 없음, 다음 판 2배) | false |

`jjok`·`ttadak`·`ssaksseuri` 이벤트 자체는 옵션과 상관없이 낸다(피만 안 뺏는다).

## 지역별 규칙 묶음 (`PRESETS`)
각 항목: `{ id, name, regions: [검색어], summary, overrides, sources: [{title,url}], notes }`.
`notes`에는 아래 "해석" 내용을 그대로 적는다. 화면에서 "신문 기사에 소개된 사례이며 지역 전체의 공식 규칙이 아님"을 보여 준다.

| id | 이름 | overrides | 출처 | 해석 |
|---|---|---|---|---|
| standard | 표준 | 없음 | wiki | |
| daegu | 대구·경북식 | choPigSsangpi, baekhwajeom | H | |
| busan | 부산·경남식 | biGodori | H, N | 8월 새를 반드시 포함 |
| gyeongsang | 경상식 | choPigSsangpi, biGodori | N | |
| geoje | 거제·통영식 | danScore 5 | B | |
| gwangju | 광주·전남식 | firstPpukPoints 10, chongtongScore 30 ... | H | 기사의 "점수의 10배"를 첫뻑 10점, "4장 10배"를 총통 점수 ×10 대신 총통 점수 20점으로 적용 |
| jeolla | 전라식 | teukpi | N | 기사의 "국화·똥·비 열끗"은 11월에 열끗이 없어 9월 열끗·11월 쌍피·12월 쌍피로 해석 |
| jeonju | 전주식 | nagariDeclare | H | |
| gyeonggi | 수원·경기식 | threePairs | H | |
| gangwon | 강원식 | bonusCards 5, openingPiReward | H, N | |

`gwangju`의 `chongtongScore`는 20으로 한다(30은 선택지에 없다).

출처:
- wiki: "위키백과 고스톱" https://ko.wikipedia.org/wiki/%EA%B3%A0%EC%8A%A4%ED%86%B1
- H: "한국일보 2003-09-05, 八道 고스톱 룰" https://www.hankookilbo.com/News/Read/200309050087208606
- B: "부산일보 2005-09-15" https://www.busan.com/view/busan/view.php?code=20050915000152
- N: "농민신문 2013-09-09" https://www.nongmin.com/52968

## 컴퓨터 상대
- `makeView(state, i)`는 자기 손패만 보여 주고, 다른 사람은 `opponents: [{ index, handCount, captured, goCount, ... }]`. 기존 `opponent` 필드는 다음 차례 상대를 가리키게 남긴다. 다른 사람 손패·더미 순서·seed는 절대 넣지 않는다.
- 레벨 1~3 모두 3인과 규칙 옵션에서 합법 수만 고른다. 상대 평가는 가장 위협적인 상대를 기준으로 한다.

## 완료 기준
- 기존 테스트 통과 + 옵션마다 테스트 1개 이상, 3인 정산(피박·광박·고박 대납·첫뻑) 테스트.
- 무작위 진행: 2인·3인 × 모든 PRESETS 각 500판 이상 예외 없이 `ended`, 매 수마다 모든 카드가 정확히 한 곳, `payments` 합 0.
