/**
 * 화투 그림.
 * 기본 48장은 assets/hwatu 의 SVG (CC BY-SA 4.0, CREDITS.md 참고), 보너스패(최대 5장)와 뒷면은 직접 그린 것.
 */
import { ALL_CARD_IDS, isBonusCard } from '../cards.js';

export const BONUS_INFO = Object.freeze({
  'bonus-ssangpi-1': Object.freeze({
    value: 2,
    label: '쌍피',
    fill: '#d62d20',
    name: '보너스 쌍피 (홍)',
    description: '피 2장으로 치는 보너스패입니다.',
  }),
  'bonus-ssangpi-2': Object.freeze({
    value: 2,
    label: '쌍피',
    fill: '#1583c4',
    name: '보너스 쌍피 (청)',
    description: '피 2장으로 치는 보너스패입니다.',
  }),
  'bonus-threepi': Object.freeze({
    value: 3,
    label: '쓰리피',
    fill: '#e0a500',
    name: '보너스 쓰리피',
    description: '피 3장으로 치는 보너스패입니다.',
  }),
  'bonus-4': Object.freeze({
    value: 2,
    label: '쌍피',
    fill: '#2a9d5c',
    name: '보너스 쌍피 (녹)',
    description: '보너스패 4장 이상 규칙에서 추가되는 쌍피입니다.',
  }),
  'bonus-5': Object.freeze({
    value: 2,
    label: '쌍피',
    fill: '#8c45c6',
    name: '보너스 쌍피 (자)',
    description: '보너스패 5장 규칙에서 추가되는 쌍피입니다.',
  }),
});

const imageUrl = (cardId) => `assets/hwatu/${cardId}.svg`;

// 연출 중에 빈 패가 보이지 않도록 미리 읽어 둔다.
if (typeof Image !== 'undefined') {
  for (const id of ALL_CARD_IDS) {
    if (!isBonusCard(id)) new Image().src = imageUrl(id);
  }
}

function frame(inner) {
  return (
    `<svg class="hwatu-svg" viewBox="0 0 80 124" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">` +
    `<rect x="1" y="1" width="78" height="122" rx="7" fill="#c8161d"/>` +
    inner +
    `</svg>`
  );
}

function bonusSvg({ value, label, fill }) {
  return frame(
    `<rect x="5" y="5" width="70" height="114" rx="4" fill="#fff"/>` +
      `<path d="M5 82 Q22 66 40 80 T75 76 V115 Q75 119 71 119 H9 Q5 119 5 115 Z" fill="#111"/>` +
      `<path d="M40 14 L47 33 L67 34 L51 46 L57 66 L40 54 L23 66 L29 46 L13 34 L33 33 Z" fill="${fill}" stroke="#111" stroke-width="2"/>` +
      `<text x="40" y="49" text-anchor="middle" font-size="18" font-weight="900" fill="#fff">${value}</text>` +
      `<text x="40" y="104" text-anchor="middle" font-size="17" font-weight="900" fill="#fff">${label}</text>`,
  );
}

export function getBonusInfo(cardId) {
  return BONUS_INFO[cardId] || null;
}

export function cardSvg(cardId) {
  if (BONUS_INFO[cardId]) return bonusSvg(BONUS_INFO[cardId]);
  if (!ALL_CARD_IDS.includes(cardId)) {
    throw new Error(`Unhandled card id in art.js: ${String(cardId)}`);
  }
  return `<img class="hwatu-svg" src="${imageUrl(cardId)}" alt="" draggable="false">`;
}

export function cardBackSvg() {
  return frame(
    `<rect x="5" y="5" width="70" height="114" rx="4" fill="none" stroke="#e2555a" stroke-width="1.5"/>`,
  );
}
