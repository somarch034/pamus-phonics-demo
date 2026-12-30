/* 채움 게임관 · 스피드 단어 만들기 공용 설정
 * - 3D 클레이 코니 8종 아바타 · 라운드 수 · 한 단어 제한 시간 · 팀전 · 실시간 전송 설정 */
window.CHAEUM_SPEED = {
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
  rounds: [
    { v: 10, label: '10문제', sub: '빠른 판' },
    { v: 15, label: '15문제', sub: '기본' },
    { v: 20, label: '20문제', sub: '풀코스' }
  ],
  times: [
    { v: 10, label: '10초', sub: '스피드' },
    { v: 15, label: '15초', sub: '기본' },
    { v: 20, label: '20초', sub: '여유' }
  ],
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
  defaults: { deckId: 'sd1_u1', rounds: 10, time: 15, teamCount: 0 },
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
window.CHAEUM_GAME = window.CHAEUM_GAME || { realtime: window.CHAEUM_SPEED.realtime };
