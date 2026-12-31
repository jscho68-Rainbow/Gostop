/**
 * 화투 그림.
 * 기본 48장은 assets/hwatu 의 SVG (CC BY-SA 4.0, CREDITS.md 참고), 보너스패 3장과 뒷면은 직접 그린 것.
 */
import { ALL_CARD_IDS, isBonusCard } from '../cards.js';

const BONUS = {
  'bonus-ssangpi-1': { value: 2, label: '쌍피', fill: '#d62d20' },
  'bonus-ssangpi-2': { value: 2, label: '쌍피', fill: '#1583c4' },
  'bonus-threepi': { value: 3, label: '쓰리피', fill: '#e0a500' },
};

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

export function cardSvg(cardId) {
  if (BONUS[cardId]) return bonusSvg(BONUS[cardId]);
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
