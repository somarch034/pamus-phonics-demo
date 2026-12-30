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
  sprite: { w: 56, h: 71 },

  /* ⚔️ 팀전 (2~4팀) — 입장 순서대로 빨강 → 파랑 → 초록 → 노랑 라운드로빈 배정 */
  teams: [
    { id: 0, key: 'red',    name: '빨강팀', short: '빨강', emoji: '🔴', color: '#E5484D', bg: '#FFE1DE' },
    { id: 1, key: 'blue',   name: '파랑팀', short: '파랑', emoji: '🔵', color: '#3E6BFF', bg: '#DDE6FF' },
    { id: 2, key: 'green',  name: '초록팀', short: '초록', emoji: '🟢', color: '#16A05C', bg: '#D6F5E3' },
    { id: 3, key: 'yellow', name: '노랑팀', short: '노랑', emoji: '🟡', color: '#D99A00', bg: '#FFF1BF' }
  ],
  teamOptions: [
    { v: 0, label: '👤 개인전' },
    { v: 2, label: '⚔️ 팀전 · 2팀 (빨강·파랑)' },
    { v: 3, label: '⚔️ 팀전 · 3팀 (빨강·파랑·초록)' },
    { v: 4, label: '⚔️ 팀전 · 4팀 (빨강·파랑·초록·노랑)' }
  ],
  teamShort: { 0: '👤 개인전', 2: '⚔️ 2팀전', 3: '⚔️ 3팀전', 4: '⚔️ 4팀전' },

  /* 실시간 칠판 ↔ 폰 컨트롤러 (realtime.js)
     - 지금은 키 없이 PeerJS(0.peerjs.com 시그널링 · 0원) + 같은 기기 BroadcastChannel 로 동작.
     - 학원 와이파이가 P2P 를 막으면 Supabase 프로젝트의 `anon public` 키를 아래에 붙여넣기만 하면
       UI 변경 없이 Supabase Realtime Broadcast 로 자동 전환됩니다.
     - 절대 `service_role` 비밀 키를 넣지 마세요! (anon public 키만)
  */
  realtime: {
    SUPABASE_URL: 'https://mqgeshudexkvjcezhbgt.supabase.co',
    SUPABASE_ANON_KEY: '',
    // (선택) 다른 Wi-Fi·NAT 환경까지 P2P 성공률을 높이려면 TURN/STUN 서버 목록을 넣을 수 있어요.
    // 예: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'turn:내TURN서버:3478', username: '...', credential: '...' }]
    ICE_SERVERS: null
  }
};
