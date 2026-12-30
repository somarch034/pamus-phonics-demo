/* 채움 게임관 공용 설정 — 8 pixel-art Conny avatars · board presets · bonus cells */
window.CHAEUM_GAME = {
  connies: [
    { id: 1, name: '클래식 코니', color: '#E5484D', bg: '#FFE1DE', w: 56, h: 71 },
    { id: 2, name: '슈퍼 코니',   color: '#3E6BFF', bg: '#DDE6FF', w: 62, h: 71 },
    { id: 3, name: '하트 코니',   color: '#FF5C9E', bg: '#FFDFEB', w: 56, h: 76 },
    { id: 4, name: '왕관 코니',   color: '#F2A516', bg: '#FFEFC4', w: 56, h: 81 },
    { id: 5, name: '리본 코니',   color: '#16BFA2', bg: '#D4F5EE', w: 56, h: 77 },
    { id: 6, name: '마법사 코니', color: '#8A5CF6', bg: '#E8DFFF', w: 56, h: 82 },
    { id: 7, name: '스포츠 코니', color: '#FF7A1F', bg: '#FFE6CF', w: 56, h: 71 },
    { id: 8, name: '탐험가 코니', color: '#22A7E8', bg: '#D8F1FF', w: 56, h: 79 }
  ],
  baseBody: 71,           // token sprite: classic Conny body height in logical px (1x native)
  lengths: [
    { v: 12, label: '12칸', sub: '빠른 판' },
    { v: 18, label: '18칸', sub: '기본' },
    { v: 24, label: '24칸', sub: '풀코스' }
  ],
  // bonus cell positions per board length (steps from START)
  bonus: {
    12: { 4: 'star', 8: 'gift' },
    18: { 4: 'star', 9: 'gift', 13: 'star' },
    24: { 5: 'star', 10: 'gift', 15: 'star', 20: 'gift' }
  },
  sprite: { w: 56, h: 71 }
};
