/* 채움 게임관 2호 · 단어·그림 짝 맞추기 공용 설정
 * - 3D 클레이 코니 8종 아바타 · 최대 10명(9·10번째는 코니 겹쳐 쓰기) · 쌍 수 · 난이도(힌트) · 실시간 전송 설정 */
window.CHAEUM_MATCH = {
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
  pairs: [
    { v: 6,  label: '6쌍',  sub: '12장' },
    { v: 8,  label: '8쌍',  sub: '16장' },
    { v: 10, label: '10쌍', sub: '20장' }
  ],
  /* 난이도 = 그림 카드 뜻 힌트(hint) + 안 맞으면 되돌아가는 시간(flipBack)
     · ⏱️ 시작 전 5초 외우기 미리보기 + 카운트다운은 모든 난이도 공통(peek = 5000) */
  previewSecs: 5,
  difficulties: [
    { id: 'easy',   short: '🐣 쉬움', label: '🐣 쉬움 · 그림 카드에 뜻 힌트 + 천천히 되돌림', peek: 5000, flipBack: 1450, hint: true },
    { id: 'normal', short: '🦊 보통', label: '🦊 보통 · 기본 되돌림',                          peek: 5000, flipBack: 1150, hint: false },
    { id: 'hard',   short: '🦁 도전', label: '🦁 도전 · 힌트 없음 + 빠른 되돌림',              peek: 5000, flipBack: 850,  hint: false }
  ],
  maxPlayers: 10,
  /* ⚔️ 팀전 색깔 팀 (2~4팀 · 개인전은 teamCount 0) */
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
  /* 실시간 칠판 ↔ 폰 컨트롤러 (realtime.js)
     - 기본: 키 없이 PeerJS(0.peerjs.com 시그널링 · 0원) + 같은 기기 BroadcastChannel
     - 학원 와이파이가 P2P 를 막으면 Supabase `anon public` 키만 넣으면 자동 전환 (service_role 금지!) */
  realtime: {
    SUPABASE_URL: 'https://mqgeshudexkvjcezhbgt.supabase.co',
    SUPABASE_ANON_KEY: '',
    ICE_SERVERS: null
  }
};
