/* ════════════════════════════════════════════════════════════════════
   채움 클래스 (Chaeum Class) — data.js  (v2 · LEVELS 배열)
   Level 1 · Chapter 01 ~ 15 · 54 UNIT
   ────────────────────────────────────────────────────────────────────
   ▶ 레벨 구조: levels 배열 하나가 레벨 하나입니다.
     · chapters 에 유닛이 있으면 → 레벨 드롭다운·문법 파트 드롭다운·목록이 바로 열림
     · chapters 가 비어 있으면 → 「채움 Grammar Level N 준비 중이에요!」 안내 화면
     Level 2·3 유닛을 추가할 때는 해당 레벨의 chapters 를 채워 주세요.
   ▶ 유튜브에 영상이 올라오면, 해당 유닛의 yt 값에 YouTube 영상 ID만 넣어 주세요.
       (주소가 https://youtu.be/AbCdEfGhIjK 이면 → yt: "AbCdEfGhIjK")
     비어 있으면 "영상 업로드 준비 중이에요! 곧 올라와요 ☁️" 안내 화면이 열립니다.
   ▶ 챕터(문법 파트) status: "ready"  → 뱃지 「제작 완료 · 유튜브 업로드 대기」 (yt 가 있으면 「시청 가능」)
                   "making" → 뱃지 「제작 중」
   ▶ Level 1 유닛 key 는 기존 그대로(ch01-u01 …)로 유지됩니다.
   ════════════════════════════════════════════════════════════════════ */
window.CHAEUM_CLASS_DATA = {
  updated: "2026.12.29",
  levels: [
    {
      level: 1,
      name: "Level 1",
      series: "채움 Grammar Level 1",
      chapters: [
        {
          no: 1, title: "be동사", status: "ready",
          units: [
            { no: 1, title: "be동사의 현재형", hint: "am · are · is", yt: "" },
            { no: 2, title: "be동사의 과거형", hint: "was · were", yt: "" },
            { no: 3, title: "be동사의 부정문과 의문문", hint: "be동사 부정문 · 의문문", yt: "" }
          ]
        },
        {
          no: 2, title: "일반동사", status: "ready",
          units: [
            { no: 1, title: "일반동사의 현재형", hint: "-s · -es", yt: "" },
            { no: 2, title: "일반동사의 과거형: 규칙 변화", hint: "규칙 변화 · -ed", yt: "" },
            { no: 3, title: "일반동사의 과거형: 불규칙 변화", hint: "불규칙 변화", yt: "" },
            { no: 4, title: "일반동사의 부정문", hint: "don't · doesn't", yt: "" },
            { no: 5, title: "일반동사의 의문문", hint: "Do · Does", yt: "" }
          ]
        },
        {
          no: 3, title: "시제", status: "ready",
          units: [
            { no: 1, title: "현재시제와 과거시제", hint: "현재 vs 과거", yt: "" },
            { no: 2, title: "미래시제", hint: "will · be going to", yt: "" },
            { no: 3, title: "현재진행형과 과거진행형", hint: "동사의 -ing형", yt: "" },
            { no: 4, title: "진행형의 부정문과 의문문", hint: "be + -ing", yt: "" }
          ]
        },
        {
          no: 4, title: "조동사", status: "ready",
          units: [
            { no: 1, title: "조동사의 기본 형태", hint: "쓰임 · 부정문과 의문문", yt: "" },
            { no: 2, title: "can", hint: "능력·가능 · 허가·금지·요청", yt: "" },
            { no: 3, title: "may, will", hint: "허가·추측 · 미래·요청", yt: "" },
            { no: 4, title: "must, have to, should", hint: "의무 · 조언", yt: "" }
          ]
        },
        {
          no: 5, title: "명사와 관사", status: "ready",
          units: [
            { no: 1, title: "셀 수 있는 명사", hint: "규칙·불규칙 복수형", yt: "" },
            { no: 2, title: "셀 수 없는 명사", hint: "종류 · 수량 표현", yt: "" },
            { no: 3, title: "There + be동사", hint: "부정문과 의문문", yt: "" },
            { no: 4, title: "a/an, the", hint: "쓰지 않는 경우", yt: "" }
          ]
        },
        {
          no: 6, title: "대명사", status: "making",
          units: [
            { no: 1, title: "인칭대명사", hint: "I · my · me · mine", yt: "" },
            { no: 2, title: "지시대명사와 비인칭 주어 it", hint: "this · that · it", yt: "" },
            { no: 3, title: "재귀대명사", hint: "-self / -selves", yt: "" },
            { no: 4, title: "some, any", hint: "-one · -body · -thing", yt: "" },
            { no: 5, title: "each, every, all", hint: "each · every · all", yt: "" }
          ]
        },
        {
          no: 7, title: "문장의 종류", status: "making",
          units: [
            { no: 1, title: "명령문, 제안문, 감탄문", hint: "명령문 · 제안문 · 감탄문", yt: "" },
            { no: 2, title: "의문사 의문문 I", hint: "who · whose · what · which", yt: "" },
            { no: 3, title: "의문사 의문문 II", hint: "when · where · why · how", yt: "" },
            { no: 4, title: "부가의문문, 부정의문문", hint: "부가의문문 · 부정의문문", yt: "" }
          ]
        },
        {
          no: 8, title: "문장의 형식", status: "making",
          units: [
            { no: 1, title: "SV / SVC", hint: "1형식 · 2형식", yt: "" },
            { no: 2, title: "SVO / SVOO", hint: "3형식 · 4형식", yt: "" },
            { no: 3, title: "SVOO → SVO / SVOC", hint: "4형식 → 3형식 · 5형식", yt: "" }
          ]
        },
        {
          no: 9, title: "to부정사", status: "making",
          units: [
            { no: 1, title: "to부정사의 명사적 쓰임 I", hint: "주어 · 보어", yt: "" },
            { no: 2, title: "to부정사의 명사적 쓰임 II", hint: "목적어 · 의문사+to부정사", yt: "" },
            { no: 3, title: "to부정사의 형용사적, 부사적 쓰임", hint: "형용사적 · 부사적 쓰임", yt: "" }
          ]
        },
        {
          no: 10, title: "동명사", status: "making",
          units: [
            { no: 1, title: "동명사의 형태와 역할", hint: "주어 · 보어 · 목적어", yt: "" },
            { no: 2, title: "동명사를 목적으로 쓰는 동사", hint: "둘 다 쓰는 동사 포함", yt: "" },
            { no: 3, title: "주의해야 할 동명사", hint: "자주 쓰는 표현 · 동명사 vs 진행형", yt: "" }
          ]
        },
        {
          no: 11, title: "형용사", status: "making",
          units: [
            { no: 1, title: "형용사의 역할", hint: "명사 수식 · 보충 설명", yt: "" },
            { no: 2, title: "수와 순서를 나타내는 형용사", hint: "기수/서수 · 시각/연도/날짜", yt: "" },
            { no: 3, title: "감정을 나타내는 형용사", hint: "-ing vs -ed", yt: "" },
            { no: 4, title: "수량을 나타내는 형용사", hint: "many · much · a lot of · (a) few · (a) little", yt: "" }
          ]
        },
        {
          no: 12, title: "부사", status: "making",
          units: [
            { no: 1, title: "부사", hint: "쓰임 · 역할 · 형태", yt: "" },
            { no: 2, title: "형용사 vs 부사", hint: "형태가 같은 부사", yt: "" },
            { no: 3, title: "빈도부사", hint: "종류 · 위치", yt: "" }
          ]
        },
        {
          no: 13, title: "비교 구문", status: "making",
          units: [
            { no: 1, title: "비교급과 최상급의 형태", hint: "규칙·불규칙 변화", yt: "" },
            { no: 2, title: "원급, 비교급, 최상급의 쓰임", hint: "as+원급+as · 비교급+than · the+최상급", yt: "" }
          ]
        },
        {
          no: 14, title: "전치사", status: "making",
          units: [
            { no: 1, title: "장소를 나타내는 전치사", hint: "at · on · in", yt: "" },
            { no: 2, title: "위치나 방향을 나타내는 전치사", hint: "위치 · 방향", yt: "" },
            { no: 3, title: "시간을 나타내는 전치사", hint: "at · on · in · 기타", yt: "" },
            { no: 4, title: "여러 가지 전치사", hint: "다양한 뜻 · 표현", yt: "" }
          ]
        },
        {
          no: 15, title: "접속사", status: "making",
          units: [
            { no: 1, title: "and, but, or", hint: "명령문 + and/or", yt: "" },
            { no: 2, title: "when, before, after, while", hint: "when · before · after · while", yt: "" },
            { no: 3, title: "because, if, that", hint: "이유 · 조건 · 명사절", yt: "" }
          ]
        }
      ]
    },
    {
      level: 2,
      name: "Level 2",
      series: "채움 Grammar Level 2",
      chapters: []
    },
    {
      level: 3,
      name: "Level 3",
      series: "채움 Grammar Level 3",
      chapters: []
    }
  ]
};
