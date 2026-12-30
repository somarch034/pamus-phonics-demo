/* 채움 플레이그라운드 · 시한폭탄 돌리기 (Hot Potato Pronunciation Bomb!) 공용 설정
 * - 3D 클레이 코니 8종 아바타 · 폭탄 개수(5/7/10) · 도화선 길이(랜덤·짧게·길게) · 팀전 · 실시간 전송 */
window.CHAEUM_BOMB = {
  connies: [
    { id: 1, name: '아침 코니',   color: '#E5484D', bg: '#FFE1DE', img: 'img/av/av1.webp' },
    { id: 2, name: '스위치 코니', color: '#F2A516', bg: '#FFEFC4', img: 'img/av/av2.webp' },
    { id: 3, name: '음악 코니',   color: '#16BFA2', bg: '#D4F5EE', img: 'img/av/av3.webp' },
    { id: 4, name: '정류장 코니', color: '#22A7E8', bg: '#D8F1FF', img: 'img/av/av4.webp' },
    { id: 5, name: '청소 코니',   color: '#8A5CF6', bg: '#E8DFFF', img: 'img/av/av5.webp' },
    { id: 6, name: '장난감 코니', color: '#FF7A1F', bg: '#FFE6CF', img: 'img/av/av6.webp' },
    { id: 7, name: '파티 코니',   color: '#FF5C9E', bg: '#FFDFEB', img: 'img/av/av7.webp' },
    { id: 8, name: '고양이 코니', color: '#3E6BFF', bg: '#DDE6FF', img: 'img/av/av8.webp' }
  ],
  maxPlayers: 16,
  /* 폭탄 개수 (= 라운드 수). 폭탄 하나가 펑! 하고 터질 때까지가 한 라운드예요. */
  rounds: [
    { v: 5,  label: '5폭탄',  sub: '빠른 판' },
    { v: 7,  label: '7폭탄',  sub: '기본' },
    { v: 10, label: '10폭탄', sub: '풀코스' }
  ],
  /* 도화선 길이 — 정확한 남은 초는 학생 폰에 숨겨요! (두근두근) */
  fuses: [
    { v: 'rand',  label: '랜덤 12~25초', sub: '두근두근' },
    { v: 'short', label: '짧게 8~15초',  sub: '아슬아슬' },
    { v: 'long',  label: '길게 18~35초', sub: '여유롭게' }
  ],
  fuseRange: { rand: [12, 25], short: [8, 15], long: [18, 35] },
  fuseLabel: {
    rand: '랜덤 12~25초', short: '짧게 8~15초', long: '길게 18~35초'
  },
  /* ⚔️ 팀전 (2~4팀 · 개인전은 teamCount 0) — 입장 순서대로 빨강 → 파랑 → 초록 → 노랑 */
  teams: [
    { i: 0, id: 'red',    name: '빨강팀', emoji: '🔴', color: '#E5484D', bg: '#FFE1DE' },
    { i: 1, id: 'blue',   name: '파랑팀', emoji: '🔵', color: '#3E6BFF', bg: '#DDE6FF' },
    { i: 2, id: 'green',  name: '초록팀', emoji: '🟢', color: '#1E9E57', bg: '#D9F5E4' },
    { i: 3, id: 'yellow', name: '노랑팀', emoji: '🟡', color: '#D99500', bg: '#FFF3C4' }
  ],
  teamModes: [
    { v: 0, label: '👤 개인전' },
    { v: 2, label: '⚔️ 팀전 · 2팀' },
    { v: 3, label: '⚔️ 팀전 · 3팀' },
    { v: 4, label: '⚔️ 팀전 · 4팀' }
  ],
  defaults: { deckId: 'sd1_u1', rounds: 7, fuse: 'rand', teamCount: 0 },
  /* 실시간 칠판 ↔ 폰 컨트롤러 (realtime.js)
     - 기본: 키 없이 PeerJS(0.peerjs.com 시그널링 · 0원) + 같은 기기 BroadcastChannel
     - 학원 와이파이가 P2P 를 막으면 Supabase `anon public` 키만 넣으면 자동 전환 (service_role 금지!) */
  realtime: {
    SUPABASE_URL: 'https://mqgeshudexkvjcezhbgt.supabase.co',
    SUPABASE_ANON_KEY: '',
    ICE_SERVERS: null
  }
};
/* realtime.js 가 읽는 공용 자리 (다른 게임관 앱과 같은 규칙) */
window.CHAEUM_GAME = window.CHAEUM_GAME || { realtime: window.CHAEUM_BOMB.realtime };
