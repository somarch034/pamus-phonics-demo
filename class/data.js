/* ════════════════════════════════════════════════════════════════════
   채움 랩 (Chaeum Lab) — data.js  (v4 · LEVELS 배열 + 검색 키워드)
   Level 1 · Chapter 01 ~ 15 · 54 UNIT (유튜브 연결 54/54)
   Level 2 · Chapter 01 ~ 15 · 63 UNIT (유튜브 연결 63/63)
   Level 3 · Chapter 01 ~ 15 · 65 UNIT (유튜브 연결 16/65 · Ch.01~04 U01~U04)
   English Holic · Basic Structure 9 UNIT (제작 완료 · 유튜브 업로드 대기 = 준비 중)
   English Holic · Bridge Writing Starter 5 UNIT (Part 1~5 · 준비 중)
   ────────────────────────────────────────────────────────────────────
   ▶ 카테고리: levels = 채움 Grammar(Level 1~3) / holic = English Holic(Basic Structure · Bridge Writing Starter)
     · holic 항목도 levels 와 같은 chapter/unit 모양이며, status: "prep" → 뱃지 「준비 중」
     · 유튜브에 영상이 올라오면 해당 유닛 yt 값에 YouTube 영상 ID만 넣으면 「시청 가능」으로 바뀝니다.
     · theme: "teal"(Basic Structure 하늘색 #3889B2·#E6F4F9) / "rose"(Bridge Writing Starter 핑크 #E05A92·#FCE4EE)
     · label: 카드 왼쪽 위 알약 문구(없으면 UNIT NN) · Speaking Practice 는 SPEAKING, Bridge 는 PART N
   ────────────────────────────────────────────────────────────────────
   ▶ 레벨 구조: levels 배열 하나가 레벨 하나입니다.
     · chapters 에 유닛이 있으면 → 레벨 드롭다운·문법 파트 드롭다운·목록이 바로 열림
     · chapters 가 비어 있으면 → 「준비 중이에요!」 안내 화면
   ▶ 유튜브에 영상이 올라오면, 해당 유닛의 yt 값에 YouTube 영상 ID만 넣어 주세요.
       (주소가 https://youtu.be/AbCdEfGhIjK 이면 → yt: "AbCdEfGhIjK")
     비어 있으면 "영상 업로드 준비 중이에요! 곧 올라와요 ☁️" 안내 화면이 열립니다.
   ▶ 챕터(문법 파트) status: "ready"  → 뱃지 「제작 완료 · 유튜브 업로드 대기」 (yt 가 있으면 「시청 가능」)
                   "making" → 뱃지 「제작 중」
   ▶ Level 1 유닛 key 는 기존 그대로(ch01-u01 …)로 유지됩니다.
   ▶ keywords: 검색 전용 색인(화면 카드에는 표시하지 않음).
     목차 페이지(work/chaeum_grammar_lv1_toc.md)의 문법 용어·소제목·괄호 설명·
     대표 단어/표현을 유닛별로 모두 담았습니다.
   ════════════════════════════════════════════════════════════════════ */
window.CHAEUM_CLASS_DATA = {
  updated: "2027.01.01",
  levels: [
    {
      level: 1,
      name: "Level 1",
      series: "채움 Grammar Level 1",
      chapters: [
        {
          no: 1, title: "be동사", status: "ready",
          units: [
            { no: 1, title: "be동사의 현재형", hint: "am · are · is", yt: "NvxXTgI0aHQ",
              keywords: ["be동사", "be 동사", "be", "현재형", "현재", "am", "are", "is", "I am", "you are", "he is", "she is", "it is", "we are", "they are", "축약형", "be동사 현재형"] },
            { no: 2, title: "be동사의 과거형", hint: "was · were", yt: "4Czy7RS9U_E",
              keywords: ["be동사", "be 동사", "be", "과거형", "과거", "was", "were", "I was", "you were", "he was", "she was", "it was", "we were", "they were", "be동사 과거형"] },
            { no: 3, title: "be동사의 부정문과 의문문", hint: "be동사 부정문 · 의문문", yt: "5KArhsyPSw0",
              keywords: ["be동사", "be 동사", "be", "부정문", "의문문", "부정", "의문", "be동사 부정문", "be동사 의문문", "isn't", "aren't", "wasn't", "weren't", "am not", "not", "대답"] }
          ]
        },
        {
          no: 2, title: "일반동사", status: "ready",
          units: [
            { no: 1, title: "일반동사의 현재형", hint: "-s · -es", yt: "7rzdN3ueows",
              keywords: ["일반동사", "현재형", "현재", "-s", "-es", "3인칭 단수", "삼인칭 단수", "3인칭단수", "일반동사 현재형", "동사원형"] },
            { no: 2, title: "일반동사의 과거형: 규칙 변화", hint: "규칙 변화 · -ed", yt: "cJ_eH_ahUn8",
              keywords: ["일반동사", "과거형", "과거", "규칙 변화", "규칙변화", "규칙", "-ed", "일반동사 과거형", "과거형 규칙 변화", "규칙 동사"] },
            { no: 3, title: "일반동사의 과거형: 불규칙 변화", hint: "불규칙 변화", yt: "FyJUnAYr2Go",
              keywords: ["일반동사", "과거형", "과거", "불규칙 변화", "불규칙변화", "불규칙", "불규칙 동사", "불규칙동사", "일반동사 과거형", "과거형 불규칙 변화"] },
            { no: 4, title: "일반동사의 부정문", hint: "don't · doesn't", yt: "ba1n0G8ByBM",
              keywords: ["일반동사", "부정문", "부정", "don't", "do not", "doesn't", "does not", "일반동사 부정문"] },
            { no: 5, title: "일반동사의 의문문", hint: "Do · Does", yt: "UmpzMgGFN_c",
              keywords: ["일반동사", "의문문", "의문", "do", "does", "일반동사 의문문", "대답"] }
          ]
        },
        {
          no: 3, title: "시제", status: "ready",
          units: [
            { no: 1, title: "현재시제와 과거시제", hint: "현재 vs 과거", yt: "fV1edo-Kfx8",
              keywords: ["시제", "현재시제", "과거시제", "현재 시제", "과거 시제", "현재", "과거"] },
            { no: 2, title: "미래시제", hint: "will · be going to", yt: "NqfPFO1ECeY",
              keywords: ["시제", "미래시제", "미래 시제", "미래", "will", "be going to", "going to", "won't", "will not", "부정문", "의문문", "부정문과 의문문", "미래시제 부정문", "미래시제 의문문"] },
            { no: 3, title: "현재진행형과 과거진행형", hint: "동사의 -ing형", yt: "FqzXIdXKMmU",
              keywords: ["시제", "진행형", "현재진행형", "과거진행형", "현재 진행형", "과거 진행형", "진행", "-ing", "동사의 -ing형", "-ing형", "be + -ing"] },
            { no: 4, title: "진행형의 부정문과 의문문", hint: "be + -ing", yt: "erQ0JV5oYo8",
              keywords: ["시제", "진행형", "현재진행형", "과거진행형", "부정문", "의문문", "진행형 부정문", "진행형 의문문", "be + -ing", "-ing"] }
          ]
        },
        {
          no: 4, title: "조동사", status: "ready",
          units: [
            { no: 1, title: "조동사의 기본 형태", hint: "쓰임 · 부정문과 의문문", yt: "NvzxdCVXYx4",
              keywords: ["조동사", "기본 형태", "기본형", "쓰임", "부정문", "의문문", "조동사 부정문", "조동사 의문문", "조동사 기본 형태", "동사원형"] },
            { no: 2, title: "can", hint: "능력·가능 · 허가·금지·요청", yt: "BsiFLhDzlv8",
              keywords: ["조동사", "can", "can't", "cannot", "능력", "가능", "허가", "금지", "요청", "can 능력", "can 가능", "can 허가", "can 금지", "can 요청"] },
            { no: 3, title: "may, will", hint: "허가·추측 · 미래·요청", yt: "eTg0EeoaNt4",
              keywords: ["조동사", "may", "will", "may not", "won't", "will not", "허가", "추측", "미래", "요청", "may 허가", "may 추측", "will 미래", "will 요청"] },
            { no: 4, title: "must, have to, should", hint: "의무 · 조언", yt: "lUWEkFfRUjU",
              keywords: ["조동사", "must", "have to", "should", "mustn't", "don't have to", "의무", "조언", "must 의무", "have to 의무", "should 조언"] }
          ]
        },
        {
          no: 5, title: "명사와 관사", status: "ready",
          units: [
            { no: 1, title: "셀 수 있는 명사", hint: "규칙·불규칙 복수형", yt: "D21uO8B5pjw",
              keywords: ["명사", "관사", "셀 수 있는 명사", "셀수있는명사", "가산명사", "가산 명사", "복수형", "복수", "단수", "규칙 복수형", "불규칙 복수형", "규칙", "불규칙"] },
            { no: 2, title: "셀 수 없는 명사", hint: "종류 · 수량 표현", yt: "K597UjnJzeU",
              keywords: ["명사", "관사", "셀 수 없는 명사", "셀수없는명사", "불가산명사", "불가산 명사", "종류", "수량 표현", "수량", "표현"] },
            { no: 3, title: "There + be동사", hint: "부정문과 의문문", yt: "IexK768Lcik",
              keywords: ["There + be동사", "there + be동사", "there is", "there are", "there be", "there", "be동사", "부정문", "의문문"] },
            { no: 4, title: "a/an, the", hint: "쓰지 않는 경우", yt: "hc6ZOza3b4c",
              keywords: ["관사", "a/an", "a/an, the", "a an the", "a", "an", "the", "부정관사", "정관사", "쓰지 않는 경우", "관사 쓰지 않는 경우"] }
          ]
        },
        {
          no: 6, title: "대명사", status: "ready",
          units: [
            { no: 1, title: "인칭대명사", hint: "I · my · me · mine", yt: "-NfXwihtdrk",
              keywords: ["대명사", "인칭대명사", "인칭 대명사", "I", "my", "me", "mine", "주격", "소유격", "목적격", "소유대명사", "인칭"] },
            { no: 2, title: "지시대명사와 비인칭 주어 it", hint: "this · that · it", yt: "IH0QWksm6Dc",
              keywords: ["대명사", "지시대명사", "지시 대명사", "비인칭 주어", "비인칭 주어 it", "비인칭", "it", "this", "that", "지시"] },
            { no: 3, title: "재귀대명사", hint: "-self / -selves", yt: "_RLpJFiDhOM",
              keywords: ["대명사", "재귀대명사", "재귀 대명사", "-self", "-selves", "self", "selves", "재귀"] },
            { no: 4, title: "some, any", hint: "-one · -body · -thing", yt: "7hffq38QaSM",
              keywords: ["대명사", "some", "any", "-one", "-body", "-thing", "some, any", "someone", "anyone", "something", "anything", "somebody", "anybody"] },
            { no: 5, title: "each, every, all", hint: "each · every · all", yt: "i8L5ZfcX1qA",
              keywords: ["대명사", "each", "every", "all", "each, every, all"] }
          ]
        },
        {
          no: 7, title: "문장의 종류", status: "ready",
          units: [
            { no: 1, title: "명령문, 제안문, 감탄문", hint: "명령문 · 제안문 · 감탄문", yt: "-lBB5068ZQg",
              keywords: ["문장의 종류", "명령문", "제안문", "감탄문", "명령", "제안", "감탄"] },
            { no: 2, title: "의문사 의문문 I", hint: "who · whose · what · which", yt: "vvoegQgyYlY",
              keywords: ["문장의 종류", "의문사 의문문", "의문사", "의문사 의문문 I", "who", "whose", "what", "which"] },
            { no: 3, title: "의문사 의문문 II", hint: "when · where · why · how", yt: "ZwDDEQZ6ur0",
              keywords: ["문장의 종류", "의문사 의문문", "의문사", "의문사 의문문 II", "when", "where", "why", "how"] },
            { no: 4, title: "부가의문문, 부정의문문", hint: "부가의문문 · 부정의문문", yt: "HTXe95_Srlo",
              keywords: ["문장의 종류", "부가의문문", "부정의문문", "부가 의문문", "부정 의문문", "부가", "부정", "의문문"] }
          ]
        },
        {
          no: 8, title: "문장의 형식", status: "ready",
          units: [
            { no: 1, title: "SV / SVC", hint: "1형식 · 2형식", yt: "p-cbtYnI9qA",
              keywords: ["문장의 형식", "SV", "SVC", "SV / SVC", "1형식", "2형식", "감각동사", "be동사", "주어", "동사", "보어"] },
            { no: 2, title: "SVO / SVOO", hint: "3형식 · 4형식", yt: "68DRvqyr350",
              keywords: ["문장의 형식", "SVO", "SVOO", "SVO / SVOO", "3형식", "4형식", "수여동사", "수여 동사", "간접목적어", "직접목적어", "목적어"] },
            { no: 3, title: "SVOO → SVO / SVOC", hint: "4형식 → 3형식 · 5형식", yt: "22pLAB8a2wU",
              keywords: ["문장의 형식", "SVOO", "SVO", "SVOC", "SVOO → SVO / SVOC", "4형식", "3형식", "5형식", "수여동사", "수여 동사", "목적격보어", "목적격 보어", "보어", "형식 전환", "4형식 → 3형식"] }
          ]
        },
        {
          no: 9, title: "to부정사", status: "ready",
          units: [
            { no: 1, title: "to부정사의 명사적 쓰임 I", hint: "주어 · 보어", yt: "_m5MtPy9kpU",
              keywords: ["to부정사", "to 부정사", "명사적 쓰임", "명사적", "명사적 용법", "주어", "보어", "to부정사의 명사적 쓰임"] },
            { no: 2, title: "to부정사의 명사적 쓰임 II", hint: "목적어 · 의문사+to부정사", yt: "NZ_qYC6GGIw",
              keywords: ["to부정사", "to 부정사", "명사적 쓰임", "명사적", "명사적 용법", "목적어", "의문사+to부정사", "의문사 to부정사", "의문사 to 부정사", "의문사", "to부정사의 명사적 쓰임"] },
            { no: 3, title: "to부정사의 형용사적, 부사적 쓰임", hint: "형용사적 · 부사적 쓰임", yt: "Fj1UmLy046k",
              keywords: ["to부정사", "to 부정사", "형용사적 쓰임", "형용사적", "형용사적 용법", "부사적 쓰임", "부사적", "부사적 용법", "to부정사의 형용사적 쓰임", "to부정사의 부사적 쓰임"] }
          ]
        },
        {
          no: 10, title: "동명사", status: "ready",
          units: [
            { no: 1, title: "동명사의 형태와 역할", hint: "주어 · 보어 · 목적어", yt: "nqPFO3s4EYU",
              keywords: ["동명사", "형태", "역할", "주어", "보어", "목적어", "동명사의 형태와 역할", "동명사의 형태", "동명사의 역할"] },
            { no: 2, title: "동명사를 목적으로 쓰는 동사", hint: "둘 다 쓰는 동사 포함", yt: "B6qpyD3VgR4",
              keywords: ["동명사", "목적으로 쓰는 동사", "목적어로 쓰는 동사", "동명사를 목적으로 쓰는 동사", "둘 다 쓰는 동사", "둘 다", "동명사 목적어"] },
            { no: 3, title: "주의해야 할 동명사", hint: "자주 쓰는 표현 · 동명사 vs 진행형", yt: "P5G5xS7ISW0",
              keywords: ["동명사", "주의해야 할 동명사", "자주 쓰는 표현", "동명사 vs 진행형", "동명사와 진행형", "진행형", "표현"] }
          ]
        },
        {
          no: 11, title: "형용사", status: "ready",
          units: [
            { no: 1, title: "형용사의 역할", hint: "명사 수식 · 보충 설명", yt: "Y9XsYnXGlsw",
              keywords: ["형용사", "역할", "명사 수식", "명사수식", "수식", "보충 설명", "보충설명", "형용사의 역할"] },
            { no: 2, title: "수와 순서를 나타내는 형용사", hint: "기수/서수 · 시각/연도/날짜", yt: "5NXINliPKzM",
              keywords: ["형용사", "수와 순서", "순서", "수사", "기수", "서수", "시각", "연도", "날짜", "수와 순서를 나타내는 형용사"] },
            { no: 3, title: "감정을 나타내는 형용사", hint: "-ing vs -ed", yt: "IX3pYdW46c4",
              keywords: ["형용사", "감정", "감정을 나타내는 형용사", "-ing", "-ed", "-ing vs -ed"] },
            { no: 4, title: "수량을 나타내는 형용사", hint: "many · much · a lot of · (a) few · (a) little", yt: "X6VINELKcnA",
              keywords: ["형용사", "수량", "수량을 나타내는 형용사", "many", "much", "a lot of", "(a) few", "(a) little", "few", "little", "a few", "a little"] }
          ]
        },
        {
          no: 12, title: "부사", status: "ready",
          units: [
            { no: 1, title: "부사", hint: "쓰임 · 역할 · 형태", yt: "1CFSEpiqV5g",
              keywords: ["부사", "쓰임", "역할", "형태", "부사의 쓰임", "부사의 역할", "부사의 형태"] },
            { no: 2, title: "형용사 vs 부사", hint: "형태가 같은 부사", yt: "bVvBwJZC7Xk",
              keywords: ["부사", "형용사", "형용사 vs 부사", "형태가 같은 부사", "같은 형태", "부사와 형용사"] },
            { no: 3, title: "빈도부사", hint: "종류 · 위치", yt: "mR-Hf0spakw",
              keywords: ["부사", "빈도부사", "빈도 부사", "빈도", "종류", "위치", "빈도부사의 종류", "빈도부사의 위치"] }
          ]
        },
        {
          no: 13, title: "비교 구문", status: "ready",
          units: [
            { no: 1, title: "비교급과 최상급의 형태", hint: "규칙·불규칙 변화", yt: "sqAibBrXIBo",
              keywords: ["비교 구문", "비교", "비교급", "최상급", "비교급과 최상급", "비교급과 최상급의 형태", "규칙 변화", "불규칙 변화", "규칙", "불규칙", "형태"] },
            { no: 2, title: "원급, 비교급, 최상급의 쓰임", hint: "as+원급+as · 비교급+than · the+최상급", yt: "JdTTXcvC0-k",
              keywords: ["비교 구문", "원급", "비교급", "최상급", "원급, 비교급, 최상급", "as+원급+as", "비교급+than", "the+최상급+in/of", "as ~ as", "than", "비교급 than", "원급 비교", "최상급 표현"] }
          ]
        },
        {
          no: 14, title: "전치사", status: "ready",
          units: [
            { no: 1, title: "장소를 나타내는 전치사", hint: "at · on · in", yt: "JaOJlfK_gzA",
              keywords: ["전치사", "장소", "장소를 나타내는 전치사", "at", "on", "in", "at, on, in"] },
            { no: 2, title: "위치나 방향을 나타내는 전치사", hint: "위치 · 방향", yt: "DC5udDs6gyA",
              keywords: ["전치사", "위치", "방향", "위치나 방향", "위치를 나타내는 전치사", "방향을 나타내는 전치사", "위치나 방향을 나타내는 전치사"] },
            { no: 3, title: "시간을 나타내는 전치사", hint: "at · on · in · 기타", yt: "OMObIhfqIGk",
              keywords: ["전치사", "시간", "시간을 나타내는 전치사", "at", "on", "in", "기타", "at, on, in"] },
            { no: 4, title: "여러 가지 전치사", hint: "다양한 뜻 · 표현", yt: "esnACO0-gn0",
              keywords: ["전치사", "여러 가지 전치사", "여러가지 전치사", "다양한 뜻", "뜻", "표현", "다양한 표현"] }
          ]
        },
        {
          no: 15, title: "접속사", status: "ready",
          units: [
            { no: 1, title: "and, but, or", hint: "명령문 + and/or", yt: "umCpI7i2CVc",
              keywords: ["접속사", "등위접속사", "등위 접속사", "and", "but", "or", "and, but, or", "명령문+and/or", "명령문 and or", "명령문"] },
            { no: 2, title: "when, before, after, while", hint: "when · before · after · while", yt: "V0d_ekT8Hmc",
              keywords: ["접속사", "종속접속사", "종속 접속사", "when", "before", "after", "while", "시간", "시간 접속사", "종속접속사 I"] },
            { no: 3, title: "because, if, that", hint: "이유 · 조건 · 명사절", yt: "1vbCmTdV9I4",
              keywords: ["접속사", "종속접속사", "종속 접속사", "because", "if", "that", "although", "because of", "이유", "조건", "명사절", "명사절 접속사", "if 접속사", "조건 접속사", "이유 접속사", "종속접속사 II"] }
          ]
        }
      ]
    },
    {
      level: 2,
      name: "Level 2",
      series: "채움 Grammar Level 2",
      chapters: [
        {
          no: 1, title: "문장의 형식", status: "ready",
          units: [
            { no: 1, title: "SV, SVC", hint: "1형식 · 2형식 · 감각동사", yt: "UAyNVtgymok",
              keywords: ["문장의 형식", "SV", "SVC", "1형식", "2형식", "감각동사", "인식 동사", "생각 동사", "seem", "appear", "보어"] },
            { no: 2, title: "SVO, SVOO", hint: "3형식 · 4형식 · 수여동사", yt: "DUkEdlzQ6rs",
              keywords: ["문장의 형식", "SVO", "SVOO", "3형식", "4형식", "수여동사", "간접목적어", "직접목적어", "to", "for", "of"] },
            { no: 3, title: "SVOC(명사, 형용사, to부정사 보어)", hint: "5형식 · 명사·형용사·to부정사 보어", yt: "OUUGp7Qg6wg",
              keywords: ["문장의 형식", "SVOC", "5형식", "목적격보어", "목적격 보어", "명사 보어", "형용사 보어", "to부정사 보어"] },
            { no: 4, title: "SVOC(동사원형 보어)", hint: "5형식 · 동사원형 보어", yt: "wM8SlA5Wqbo",
              keywords: ["문장의 형식", "SVOC", "5형식", "동사원형", "원형부정사", "사역동사", "지각동사", "make", "let", "have"] }
          ]
        },
        {
          no: 2, title: "문장의 종류", status: "ready",
          units: [
            { no: 1, title: "명령문, 제안문, 감탄문", hint: "명령문 · 제안문 · 감탄문", yt: "yKpf6PlT600",
              keywords: ["문장의 종류", "명령문", "제안문", "감탄문", "명령", "제안", "감탄"] },
            { no: 2, title: "의문사 의문문", hint: "who · what · when · where · why · how", yt: "YfC6YiLGHO4",
              keywords: ["문장의 종류", "의문사 의문문", "의문사", "who", "what", "when", "where", "why", "how"] },
            { no: 3, title: "부가의문문", hint: "~지, 그렇지?", yt: "WRCSyrkpVgY",
              keywords: ["문장의 종류", "부가의문문", "부가 의문문", "확인", "대답"] }
          ]
        },
        {
          no: 3, title: "시제", status: "ready",
          units: [
            { no: 1, title: "현재시제와 과거시제", hint: "현재 vs 과거", yt: "Y-2O-XmV1Mk",
              keywords: ["시제", "현재시제", "과거시제", "현재 시제", "과거 시제", "현재", "과거"] },
            { no: 2, title: "미래시제와 진행형", hint: "will · be going to · 진행형", yt: "lhS4ODGW3Go",
              keywords: ["시제", "미래시제", "진행형", "현재진행형", "과거진행형", "will", "be going to", "미래"] },
            { no: 3, title: "현재완료의 형태", hint: "have/has + p.p.", yt: "pQgXYEYE5Mc",
              keywords: ["시제", "현재완료", "현재 완료", "형태", "have", "has", "과거분사", "p.p."] },
            { no: 4, title: "현재완료의 부정문과 의문문", hint: "부정문과 의문문", yt: "CBB3E_B7Ecs",
              keywords: ["시제", "현재완료", "현재 완료", "부정문", "의문문", "haven't", "hasn't", "ever", "yet"] },
            { no: 5, title: "현재완료의 의미", hint: "완료 · 경험 · 계속 · 결과", yt: "9SG4vq7__44",
              keywords: ["시제", "현재완료", "현재 완료", "현재완료의 의미", "완료", "경험", "계속", "결과"] }
          ]
        },
        {
          no: 4, title: "조동사", status: "ready",
          units: [
            { no: 1, title: "can/could", hint: "능력 · 가능 · 요청", yt: "wvHjns0M5iQ",
              keywords: ["조동사", "can", "could", "능력", "가능", "요청"] },
            { no: 2, title: "may/might, will/would", hint: "추측 · 허가 · 미래", yt: "Zcnr5gsEJas",
              keywords: ["조동사", "may", "might", "will", "would", "추측", "허가", "미래"] },
            { no: 3, title: "must, have to, should", hint: "의무 · 조언", yt: "deT4fBhTZ2M",
              keywords: ["조동사", "must", "have to", "should", "의무", "조언"] },
            { no: 4, title: "had better, used to, would like to", hint: "충고 · 과거 습관 · 희망", yt: "Mya4gNFQcp0",
              keywords: ["조동사", "had better", "used to", "would like to", "충고", "과거 습관"] }
          ]
        },
        {
          no: 5, title: "수동태", status: "ready",
          units: [
            { no: 1, title: "수동태의 형태와 쓰임", hint: "be + p.p.", yt: "aR2zUS5TLuo",
              keywords: ["수동태", "형태", "쓰임", "be + p.p.", "과거분사", "by"] },
            { no: 2, title: "수동태의 여러 가지 형태", hint: "부정문 · 의문문 · 진행 · 완료", yt: "Y42m7IxUNrE",
              keywords: ["수동태", "수동태의 여러 가지 형태", "부정문", "의문문", "진행형", "완료"] },
            { no: 3, title: "주의해야 할 수동태", hint: "주의할 수동태 표현", yt: "hiXZ0L_oFAk",
              keywords: ["수동태", "주의해야 할 수동태", "주의 수동태", "수동태 표현"] }
          ]
        },
        {
          no: 6, title: "to부정사", status: "ready",
          units: [
            { no: 1, title: "명사적 I", hint: "주어 · 보어", yt: "AM7fbDVPP8Q",
              keywords: ["to부정사", "to 부정사", "명사적", "명사적 I", "주어", "보어"] },
            { no: 2, title: "명사적 II", hint: "목적어 · 의문사+to부정사", yt: "zCWwSqqFG5E",
              keywords: ["to부정사", "to 부정사", "명사적", "명사적 II", "목적어", "의문사+to부정사"] },
            { no: 3, title: "형용사적", hint: "명사 수식", yt: "r-H07m6Xkbk",
              keywords: ["to부정사", "to 부정사", "형용사적", "형용사적 쓰임", "명사 수식"] },
            { no: 4, title: "부사적", hint: "목적 · 감정 · 판단", yt: "oVymQ7YuALI",
              keywords: ["to부정사", "to 부정사", "부사적", "부사적 쓰임", "목적", "감정", "판단"] },
            { no: 5, title: "주요 구문", hint: "too ~ to · enough to", yt: "6oXVmVbSeZg",
              keywords: ["to부정사", "to 부정사", "주요 구문", "too ~ to", "enough to", "seem to"] }
          ]
        },
        {
          no: 7, title: "동명사", status: "ready",
          units: [
            { no: 1, title: "형태와 역할", hint: "주어 · 보어 · 목적어", yt: "10R7oDMStd0",
              keywords: ["동명사", "형태와 역할", "형태", "역할", "주어", "보어", "목적어"] },
            { no: 2, title: "동명사 vs. to부정사 I", hint: "목적어로 쓰는 동사", yt: "3UooL8LhLBg",
              keywords: ["동명사", "to부정사", "동명사 vs. to부정사", "목적어", "동명사 목적어"] },
            { no: 3, title: "동명사 vs. to부정사 II", hint: "뜻이 다른 동명사·to부정사", yt: "m8E3WGlydw4",
              keywords: ["동명사", "to부정사", "동명사 vs. to부정사", "뜻이 다른", "remember", "forget", "stop", "try"] },
            { no: 4, title: "주요 표현", hint: "자주 쓰는 표현", yt: "Rcfs_Fiev8E",
              keywords: ["동명사", "주요 표현", "동명사 표현"] }
          ]
        },
        {
          no: 8, title: "분사", status: "ready",
          units: [
            { no: 1, title: "명사 수식", hint: "현재분사 · 과거분사", yt: "zyqA2xNwQmk",
              keywords: ["분사", "명사 수식", "수식", "현재분사", "과거분사"] },
            { no: 2, title: "보어 역할과 주의 쓰임", hint: "보어 · 주의할 쓰임", yt: "vZ6nNcFl7W0",
              keywords: ["분사", "보어", "보어 역할", "주의 쓰임", "현재분사", "과거분사"] },
            { no: 3, title: "감정 분사", hint: "-ing vs -ed", yt: "sd_A0tpSwNs",
              keywords: ["분사", "감정 분사", "감정", "-ing", "-ed"] },
            { no: 4, title: "분사구문", hint: "분사구문의 형태와 의미", yt: "2FeRDKDPKHo",
              keywords: ["분사", "분사구문", "분사 구문"] }
          ]
        },
        {
          no: 9, title: "명사와 관사", status: "ready",
          units: [
            { no: 1, title: "셀 수 있는/없는 명사", hint: "가산 · 불가산 명사", yt: "NM56ffSCFWk",
              keywords: ["명사", "관사", "셀 수 있는 명사", "셀 수 없는 명사", "가산명사", "불가산명사"] },
            { no: 2, title: "수량 표현", hint: "many · much · few · little", yt: "lFBnsmbA0w8",
              keywords: ["명사", "수량 표현", "수량", "many", "much", "a lot of", "few", "little"] },
            { no: 3, title: "주의 명사 표현", hint: "복수·단수로 쓰는 명사", yt: "7MvLlCtBFhE",
              keywords: ["명사", "주의 명사", "주의 명사 표현", "복수", "단수"] },
            { no: 4, title: "관사 a/an, the", hint: "a · an · the", yt: "7f4mjmGeQOI",
              keywords: ["관사", "a/an", "the", "a an the", "a", "an", "부정관사", "정관사"] }
          ]
        },
        {
          no: 10, title: "대명사", status: "ready",
          units: [
            { no: 1, title: "인칭대명사와 it", hint: "I · my · me · mine · it", yt: "nE0NkpxW-l0",
              keywords: ["대명사", "인칭대명사", "인칭 대명사", "it", "비인칭 주어", "주격", "소유격", "목적격", "소유대명사"] },
            { no: 2, title: "재귀대명사", hint: "-self / -selves", yt: "AGkQZrolmuY",
              keywords: ["대명사", "재귀대명사", "재귀 대명사", "-self", "-selves"] },
            { no: 3, title: "one, some, any", hint: "one · some · any", yt: "k2ptz7pXCr0",
              keywords: ["대명사", "one", "some", "any"] },
            { no: 4, title: "one, another, other(s)", hint: "another · other(s)", yt: "VKrvLJ8Fq3k",
              keywords: ["대명사", "one", "another", "other", "others", "one another"] },
            { no: 5, title: "all, both, each, every", hint: "all · both · each · every", yt: "u0Lu6fJ9EfM",
              keywords: ["대명사", "all", "both", "each", "every"] }
          ]
        },
        {
          no: 11, title: "형용사와 부사", status: "ready",
          units: [
            { no: 1, title: "형용사 역할과 쓰임", hint: "명사 수식 · 보어", yt: "DopwxSEotSo",
              keywords: ["형용사", "형용사 역할", "형용사 쓰임", "명사 수식", "보어"] },
            { no: 2, title: "수사", hint: "기수 · 서수", yt: "YZnj0rSFVqU",
              keywords: ["형용사", "수사", "기수", "서수"] },
            { no: 3, title: "수량 형용사", hint: "many · much · a lot of", yt: "cP7ibCRHxko",
              keywords: ["형용사", "수량 형용사", "수량", "many", "much", "a lot of"] },
            { no: 4, title: "부사", hint: "쓰임 · 역할 · 형태", yt: "eb7b0QG7bQI",
              keywords: ["부사", "쓰임", "역할", "형태"] },
            { no: 5, title: "형용사 vs. 부사", hint: "형용사와 부사 구별", yt: "XDwNpf-xNSs",
              keywords: ["부사", "형용사", "형용사 vs. 부사", "형용사와 부사"] }
          ]
        },
        {
          no: 12, title: "비교 표현", status: "ready",
          units: [
            { no: 1, title: "비교·최상급 형태", hint: "규칙 · 불규칙 변화", yt: "-xC3XtwpPRI",
              keywords: ["비교", "비교 표현", "비교급", "최상급", "형태", "규칙 변화", "불규칙 변화"] },
            { no: 2, title: "원급·비교·최상급 쓰임", hint: "as+원급+as · 비교급+than · the+최상급", yt: "wdDYnLsJlco",
              keywords: ["비교", "비교 표현", "원급", "비교급", "최상급", "쓰임", "as ~ as", "than"] },
            { no: 3, title: "원급·비교·최상급 표현", hint: "배수 · 비교 구문", yt: "TDvKJ3Nx9LU",
              keywords: ["비교", "비교 표현", "원급", "비교급", "최상급", "표현", "배수"] }
          ]
        },
        {
          no: 13, title: "접속사", status: "ready",
          units: [
            { no: 1, title: "등위접속사 and, but, or", hint: "and · but · or", yt: "VPf3BOTuHJY",
              keywords: ["접속사", "등위접속사", "등위 접속사", "and", "but", "or"] },
            { no: 2, title: "상관접속사", hint: "both A and B · either A or B", yt: "0D3p_mvNLkg",
              keywords: ["접속사", "상관접속사", "상관 접속사", "both", "either", "neither", "not only"] },
            { no: 3, title: "시간·이유·결과 접속사", hint: "when · because · so", yt: "CWXYmWA9dNA",
              keywords: ["접속사", "종속접속사", "종속 접속사", "시간", "이유", "결과", "when", "because", "so"] },
            { no: 4, title: "조건·양보와 그 외", hint: "if · although", yt: "ICy5hLBvLbs",
              keywords: ["접속사", "종속접속사", "종속 접속사", "조건", "양보", "if", "although"] },
            { no: 5, title: "접속사 that", hint: "명사절 접속사 that", yt: "chfNeD1nKeE",
              keywords: ["접속사", "that", "접속사 that", "명사절"] },
            { no: 6, title: "간접의문문", hint: "의문사 + 주어 + 동사", yt: "sY2THuX60w0",
              keywords: ["접속사", "간접의문문", "간접 의문문", "의문사", "어순"] }
          ]
        },
        {
          no: 14, title: "관계사", status: "ready",
          units: [
            { no: 1, title: "who, which, that", hint: "주격 관계대명사", yt: "9dP3d6dM2Ag",
              keywords: ["관계사", "관계대명사", "who", "which", "that", "주격"] },
            { no: 2, title: "who(m), which, that, whose", hint: "목적격 · 소유격 관계대명사", yt: "WqxDeYDMne8",
              keywords: ["관계사", "관계대명사", "who(m)", "whom", "which", "that", "whose", "목적격", "소유격"] },
            { no: 3, title: "what과 that의 다양한 쓰임", hint: "what · that", yt: "gbZT16mnEf4",
              keywords: ["관계사", "관계대명사", "what", "that"] },
            { no: 4, title: "전치사+관계대명사, 관계부사", hint: "전치사 + which · 관계부사", yt: "pAEKl3X-pBA",
              keywords: ["관계사", "전치사+관계대명사", "관계부사", "where", "when", "why", "how"] }
          ]
        },
        {
          no: 15, title: "가정법/일치·화법/특수구문", status: "ready",
          units: [
            { no: 1, title: "가정법 과거", hint: "If + 과거 · would + 동사원형", yt: "rM0QWKDz6nQ",
              keywords: ["가정법", "가정법 과거", "if", "would"] },
            { no: 2, title: "시제 일치", hint: "시제 일치", yt: "Hm2FeFM268k",
              keywords: ["시제 일치", "일치", "시제"] },
            { no: 3, title: "화법 전환", hint: "직접화법 → 간접화법", yt: "pe4ZoKjJsJw",
              keywords: ["화법", "화법 전환", "간접화법", "직접화법"] },
            { no: 4, title: "강조, 도치", hint: "강조 · 도치", yt: "yVjnUUjBxYE",
              keywords: ["강조", "도치", "특수구문"] }
          ]
        }
      ]
    },
    /* Level 3 — Ch.01~04 U01~U04 (16편) = 스텦 검수시트 헤더의 공식 유닛 제목 + 유튜브 연결 완료.
       Ch.04 U05 ~ Ch.15 (49유닛) = 제작 완료(65/65) · YouTube 업로드 대기를 위해 빈 yt 로 넣었고,
       유닛 제목은 스텦 납품 파일명(slug)에서 뽑은 잠정 표기입니다 (영상 링크 도착 시 확정 제목으로 교체). */
    {
      level: 3,
      name: "Level 3",
      series: "채움 Grammar Level 3",
      chapters: [
        {
          no: 1, title: "문장의 형식", status: "ready",
          units: [
            { no: 1, title: "SV, SVC", hint: "1형식 · 2형식 · 감각동사", yt: "eRdpVKYfRPk",
              keywords: ["문장의 형식", "SV", "SVC", "1형식", "2형식", "주어+동사", "주격보어", "보어", "감각동사", "smell", "look", "sound", "taste", "feel", "seem", "appear", "become", "get", "grow", "turn", "remain", "keep", "there is", "구동사"] },
            { no: 2, title: "SVO, SVOO", hint: "3형식 · 4형식 · 수여동사", yt: "OWEA4GFHG40",
              keywords: ["문장의 형식", "SVO", "SVOO", "3형식", "4형식", "목적어", "수여동사", "간접목적어", "직접목적어", "give", "send", "show", "teach", "tell", "buy", "make", "to", "for", "of"] },
            { no: 3, title: "SVOC(명사, 형용사, to부정사 보어)", hint: "5형식 · 목적격보어", yt: "zA7Rw8CmKhg",
              keywords: ["문장의 형식", "SVOC", "5형식", "목적격보어", "목적격 보어", "명사 보어", "형용사 보어", "to부정사 보어", "make", "keep", "find", "leave", "consider", "call", "name", "ask", "tell", "want", "allow", "advise", "expect", "encourage", "force"] },
            { no: 4, title: "SVOC(동사원형, 분사 보어)", hint: "5형식 · 사역동사·지각동사", yt: "fK07KQwRUUU",
              keywords: ["문장의 형식", "SVOC", "5형식", "동사원형", "원형부정사", "사역동사", "지각동사", "make", "let", "have", "help", "see", "hear", "watch", "feel", "분사", "목적격보어", "목적격 보어"] }
          ]
        },
        {
          no: 2, title: "시제", status: "ready",
          units: [
            { no: 1, title: "현재·과거·미래시제", hint: "현재 · 과거 · 미래", yt: "SA700H2XutQ",
              keywords: ["시제", "현재시제", "과거시제", "미래시제", "현재 시제", "과거 시제", "미래 시제", "현재", "과거", "미래", "will", "be going to", "반복", "습관", "과거형", "불규칙"] },
            { no: 2, title: "현재완료", hint: "완료 · 경험 · 계속", yt: "6bDiyFKTctA",
              keywords: ["시제", "현재완료", "현재 완료", "have p.p.", "has p.p.", "경험", "계속", "완료", "for", "since", "ever", "never", "twice"] },
            { no: 3, title: "현재완료진행", hint: "have been -ing", yt: "d6ymhqv0dY8",
              keywords: ["시제", "현재완료진행", "현재완료 진행", "현재완료 진행형", "have been", "has been", "have been -ing", "계속", "동작", "상태", "for", "since"] },
            { no: 4, title: "과거완료", hint: "had + p.p. · 과거보다 더 이전 일", yt: "3lETDEaA36s",
              keywords: ["시제", "과거완료", "과거 완료", "had p.p.", "had + p.p.", "대과거", "said", "told", "thought", "that", "before", "after", "by the time"] }
          ]
        },
        {
          no: 3, title: "조동사", status: "ready",
          units: [
            { no: 1, title: "can, may, will", hint: "능력 · 허가 · 의지", yt: "jGYT0-yNT9M",
              keywords: ["조동사", "can", "could", "may", "might", "will", "would", "허가", "금지", "추측", "능력", "가능", "동사원형"] },
            { no: 2, title: "must, have to, should", hint: "의무 · 조언 · 제안", yt: "FglS1Ja_d4U",
              keywords: ["조동사", "must", "have to", "should", "must not", "don't have to", "의무", "금지", "충고", "조언", "suggest", "recommend", "제안", "should 생략"] },
            { no: 3, title: "had better, used to, would", hint: "충고 · 과거의 상태", yt: "jxhV2m1o3b0",
              keywords: ["조동사", "had better", "used to", "would", "충고", "권고", "과거의 상태", "과거 습관", "과거"] },
            { no: 4, title: "조동사+have p.p.", hint: "과거에 대한 추측 · 후회", yt: "rIiwl8_Z1h4",
              keywords: ["조동사", "조동사+have p.p.", "must have p.p.", "may have p.p.", "could have p.p.", "should have p.p.", "shouldn't have p.p.", "추측", "후회", "유감", "과거"] }
          ]
        },
        {
          no: 4, title: "수동태", status: "ready",
          units: [
            { no: 1, title: "수동태의 쓰임 I", hint: "수동태의 기본 구조 · 수동태로 쓸 수 없는 동사", yt: "ka2SoajzDaU",
              keywords: ["수동태", "능동태", "수동태의 쓰임", "be p.p.", "be동사 + p.p.", "p.p.", "과거분사", "수동태로 쓸 수 없는 동사", "happen", "occur", "arrive", "appear", "disappear", "remain", "belong to", "resemble", "lack", "fit", "cost"] },
            { no: 2, title: "수동태의 쓰임 II", hint: "조동사·완료형의 수동태", yt: "Xr5hhOT96PI",
              keywords: ["수동태", "수동태의 쓰임", "조동사 수동태", "완료형 수동태", "완료형의 수동태", "have been p.p.", "has been p.p.", "had been p.p.", "조동사 + be + p.p.", "being p.p.", "진행형 수동태"] },
            { no: 3, title: "구동사·SVOO 문형의 수동태", hint: "전치사구를 동반하는 동사 · SVOO", yt: "Ld029L3bfJQ",
              keywords: ["수동태", "구동사 수동태", "SVOO 문형의 수동태", "4형식 수동태", "전치사구", "전치사구를 동반하는 동사의 수동태", "see A as B", "be seen as", "간접목적어", "직접목적어"] },
            { no: 4, title: "SVOC 문형의 수동태", hint: "사역동사 make → be made + to부정사", yt: "aNCbB5P5fiI",
              keywords: ["수동태", "SVOC 문형의 수동태", "5형식 수동태", "사역동사", "make", "be made to", "to부정사", "지각동사", "목적격보어", "목적격 보어"] },
            { no: 5, title: "주의해야 할 수동태", hint: "주의해야 할 수동태", yt: "",
              keywords: ["수동태", "주의해야 할 수동태"] }
          ]
        },
        {
          no: 5, title: "to부정사", status: "ready",
          units: [
            { no: 1, title: "to부정사의 명사적 쓰임 I", hint: "주어 · 보어 · 목적어", yt: "",
              keywords: ["to부정사", "명사적 쓰임", "명사적 용법"] },
            { no: 2, title: "to부정사의 명사적 쓰임 II", hint: "목적어로 쓰는 동사 · 의문사+to부정사", yt: "",
              keywords: ["to부정사", "명사적 쓰임", "의문사+to부정사"] },
            { no: 3, title: "to부정사의 명사적 쓰임 III", hint: "명사적 쓰임", yt: "",
              keywords: ["to부정사", "명사적 쓰임"] },
            { no: 4, title: "to부정사의 형용사적 쓰임", hint: "명사 뒤 수식", yt: "",
              keywords: ["to부정사", "형용사적 쓰임", "형용사적 용법"] },
            { no: 5, title: "to부정사의 부사적 쓰임", hint: "목적 · 원인 · 판단", yt: "",
              keywords: ["to부정사", "부사적 쓰임", "부사적 용법"] },
            { no: 6, title: "to부정사의 주요 구문", hint: "주요 구문", yt: "",
              keywords: ["to부정사", "주요 구문"] }
          ]
        },
        {
          no: 6, title: "동명사", status: "ready",
          units: [
            { no: 1, title: "동명사의 쓰임", hint: "주어 · 보어 · 목적어", yt: "",
              keywords: ["동명사", "동명사의 쓰임", "-ing"] },
            { no: 2, title: "동명사와 to부정사", hint: "동명사 vs. to부정사", yt: "",
              keywords: ["동명사", "to부정사", "동명사와 to부정사"] },
            { no: 3, title: "동명사의 주요 표현", hint: "주요 표현", yt: "",
              keywords: ["동명사", "동명사 주요 표현"] }
          ]
        },
        {
          no: 7, title: "분사", status: "ready",
          units: [
            { no: 1, title: "현재분사와 과거분사", hint: "-ing · p.p.", yt: "",
              keywords: ["분사", "현재분사", "과거분사"] },
            { no: 2, title: "분사의 명사 수식", hint: "명사 앞·뒤 수식", yt: "",
              keywords: ["분사", "명사 수식"] },
            { no: 3, title: "분사의 보어 역할", hint: "주격보어 · 목적격보어", yt: "",
              keywords: ["분사", "보어"] },
            { no: 4, title: "감정 분사", hint: "-ing · -ed 감정 분사", yt: "",
              keywords: ["분사", "감정 분사"] },
            { no: 5, title: "분사구문", hint: "분사구문", yt: "",
              keywords: ["분사", "분사구문"] }
          ]
        },
        {
          no: 8, title: "대명사", status: "ready",
          units: [
            { no: 1, title: "재귀대명사", hint: "-self · -selves", yt: "",
              keywords: ["대명사", "재귀대명사"] },
            { no: 2, title: "지시대명사와 비인칭 it", hint: "this · that · 비인칭 it", yt: "",
              keywords: ["대명사", "지시대명사", "비인칭 it", "it"] },
            { no: 3, title: "부정대명사 I (one, some, any)", hint: "one · some · any", yt: "",
              keywords: ["대명사", "부정대명사", "one", "some", "any"] },
            { no: 4, title: "부정대명사 II (another, other)", hint: "another · other", yt: "",
              keywords: ["대명사", "부정대명사", "another", "other"] }
          ]
        },
        {
          no: 9, title: "형용사와 부사", status: "ready",
          units: [
            { no: 1, title: "형용사의 쓰임 I", hint: "명사 수식 · 보어", yt: "",
              keywords: ["형용사", "형용사의 쓰임"] },
            { no: 2, title: "형용사의 쓰임 II", hint: "형용사의 여러 쓰임", yt: "",
              keywords: ["형용사", "형용사의 쓰임"] },
            { no: 3, title: "부사 vs. 형용사", hint: "형용사와 부사의 구별", yt: "",
              keywords: ["형용사", "부사", "부사 vs. 형용사"] },
            { no: 4, title: "부사의 다양한 쓰임", hint: "부사의 여러 쓰임", yt: "",
              keywords: ["부사", "부사의 쓰임", "빈도부사", "정도부사"] }
          ]
        },
        {
          no: 10, title: "비교 표현", status: "ready",
          units: [
            { no: 1, title: "원급을 이용한 비교 표현", hint: "as ~ as · 원급", yt: "",
              keywords: ["비교", "원급", "as as"] },
            { no: 2, title: "비교급을 이용한 비교 표현", hint: "비교급", yt: "",
              keywords: ["비교", "비교급"] },
            { no: 3, title: "최상급을 이용한 비교 표현", hint: "최상급", yt: "",
              keywords: ["비교", "최상급"] }
          ]
        },
        {
          no: 11, title: "접속사", status: "ready",
          units: [
            { no: 1, title: "등위접속사, 상관접속사", hint: "and · but · or · so", yt: "",
              keywords: ["접속사", "등위접속사", "상관접속사"] },
            { no: 2, title: "명사절 접속사", hint: "that · whether · if", yt: "",
              keywords: ["접속사", "명사절 접속사"] },
            { no: 3, title: "부사절 접속사 I", hint: "시간 · 이유 · 결과", yt: "",
              keywords: ["접속사", "부사절 접속사"] },
            { no: 4, title: "부사절 접속사 II", hint: "조건 · 양보 · 목적", yt: "",
              keywords: ["접속사", "부사절 접속사"] },
            { no: 5, title: "부사절 접속사 III", hint: "기타 부사절 접속사", yt: "",
              keywords: ["접속사", "부사절 접속사"] },
            { no: 6, title: "접속사 주요 구문", hint: "주요 구문", yt: "",
              keywords: ["접속사", "접속사 구문"] }
          ]
        },
        {
          no: 12, title: "관계사", status: "ready",
          units: [
            { no: 1, title: "주격 관계대명사 who, which, that", hint: "주격 관계대명사", yt: "",
              keywords: ["관계사", "관계대명사", "who", "which", "that"] },
            { no: 2, title: "목적격·소유격 관계대명사", hint: "who(m) · which · that · whose", yt: "",
              keywords: ["관계사", "관계대명사", "목적격", "소유격", "whose"] },
            { no: 3, title: "what과 that의 쓰임", hint: "what · that", yt: "",
              keywords: ["관계사", "what", "that"] },
            { no: 4, title: "전치사+관계대명사", hint: "전치사 + which · whom", yt: "",
              keywords: ["관계사", "전치사+관계대명사"] },
            { no: 5, title: "주의해야 할 관계사", hint: "주의해야 할 관계대명사", yt: "",
              keywords: ["관계사", "관계대명사"] },
            { no: 6, title: "관계부사", hint: "where · when · why · how", yt: "",
              keywords: ["관계사", "관계부사"] },
            { no: 7, title: "복합관계사", hint: "복합관계대명사 · 복합관계부사", yt: "",
              keywords: ["관계사", "복합관계사"] }
          ]
        },
        {
          no: 13, title: "가정법", status: "ready",
          units: [
            { no: 1, title: "가정법 과거", hint: "If + 과거 · would + 동사원형", yt: "",
              keywords: ["가정법", "가정법 과거", "if", "would"] },
            { no: 2, title: "가정법 과거완료", hint: "If + had p.p. · would have p.p.", yt: "",
              keywords: ["가정법", "가정법 과거완료"] },
            { no: 3, title: "I wish 가정법·as if 가정법", hint: "I wish · as if", yt: "",
              keywords: ["가정법", "I wish", "as if"] }
          ]
        },
        {
          no: 14, title: "일치와 화법", status: "ready",
          units: [
            { no: 1, title: "수일치 I", hint: "주어와 동사의 수 일치", yt: "",
              keywords: ["일치", "수일치"] },
            { no: 2, title: "수일치 II", hint: "수일치", yt: "",
              keywords: ["일치", "수일치"] },
            { no: 3, title: "시제 일치", hint: "시제 일치", yt: "",
              keywords: ["일치", "시제 일치"] },
            { no: 4, title: "화법 전환", hint: "직접화법 → 간접화법", yt: "",
              keywords: ["화법", "화법 전환", "간접화법"] }
          ]
        },
        {
          no: 15, title: "특수구문", status: "ready",
          units: [
            { no: 1, title: "강조", hint: "강조 구문", yt: "",
              keywords: ["특수구문", "강조"] },
            { no: 2, title: "도치", hint: "도치 구문", yt: "",
              keywords: ["특수구문", "도치"] },
            { no: 3, title: "동격과 생략", hint: "동격 · 생략", yt: "",
              keywords: ["특수구문", "동격", "생략"] }
          ]
        }
      ]
    }
  ],
  holic: [
    {
      id: "basic-structure",
      key: "holic-bs",
      name: "Basic Structure",
      series: "English Holic · Basic Structure",
      theme: "teal",
      accent: "#3889B2",
      accentSoft: "#E6F4F9",
      chapters: [
        {
          no: 1, title: "English Holic · Basic Structure", status: "prep",
          keywords: ["english holic", "영어홀릭", "eholic", "basic structure", "기초 문장", "문장 구조", "기초 영문법"],
          units: [
            { no: 1, label: "UNIT 01", title: "명사", hint: "이름이 있는 모든 것 · a/an/the · 단수·복수", yt: "",
              keywords: ["명사", "noun", "이름", "관사", "a", "an", "the", "단수", "복수", "a book", "the book", "books", "book", "house", "boy", "girl", "nose", "eye", "an eye", "an apple", "모음"] },
            { no: 2, label: "UNIT 02", title: "대명사", hint: "명사 대신에 쓰는 말 · I · You · We · He · She · It · They", yt: "",
              keywords: ["대명사", "pronoun", "명사 대신", "인칭대명사", "I", "you", "we", "he", "she", "it", "they", "내 이름", "상대방", "a girl", "the girls"] },
            { no: 3, label: "UNIT 03", title: "형용사", hint: "명사의 모습이나 상태를 설명하는 말 · happy · big · long", yt: "",
              keywords: ["형용사", "adjective", "모습", "상태", "설명", "angry", "happy", "tired", "big", "small", "long", "화난", "행복한", "피곤한", "큰", "작은", "긴"] },
            { no: 4, label: "UNIT 04", title: "동작", hint: "사람이나 물건의 움직임을 나타내는 말 · sleep · go · read", yt: "",
              keywords: ["동작", "동사", "verb", "움직임", "행동", "sleep", "go", "read", "like", "write", "draw", "자다", "가다", "읽다", "좋아하다", "쓰다", "그리다"] },
            { no: 5, label: "UNIT 05", title: "기본문장 (I)", hint: "주인공 · 동작 · 대상 찾기 (주어 · 동사 · 목적어)", yt: "",
              keywords: ["기본문장", "기본 문장", "주인공", "주어", "동작", "동사", "대상", "목적어", "SVO", "문장 만들기", "주어 동사 목적어", "문장의 형식"] },
            { no: 6, label: "UNIT 06", title: "전치사", hint: "명사나 대명사 앞에 쓰는 말 · in · on", yt: "",
              keywords: ["전치사", "preposition", "in the house", "on the house", "in", "on", "under", "with", "for", "앞에", "위치", "안에", "위에"] },
            { no: 7, label: "UNIT 07", title: "기본문장 + 전치사 + 명사", hint: "기본문장 뒤에 전치사 + 명사로 이어 쓰기 · I sleep in the house", yt: "",
              keywords: ["기본문장", "전치사", "명사", "이어쓰기", "연결", "in the house", "I sleep in the house", "I like the book", "문장 확장"] },
            { no: 8, label: "UNIT 08", title: "기본문장 (II)", hint: "동작이 없는 문장도 있어요 · be동사 (He is a teacher)", yt: "",
              keywords: ["기본문장", "동작이 없는", "be동사", "am", "are", "is", "보어", "상태", "I am", "He is", "They are", "그는 선생님이다"] },
            { no: 9, label: "SPEAKING", title: "Speaking Practice", hint: "배운 문장으로 실전 말하기 연습", yt: "",
              keywords: ["speaking", "practice", "speaking practice", "말하기", "스피킹", "연습", "회화", "스피킹 연습"] }
          ]
        }
      ]
    },
    {
      id: "bridge-writing",
      key: "holic-bw",
      name: "Bridge Writing Starter",
      series: "English Holic · Bridge Writing Starter",
      theme: "rose",
      accent: "#E05A92",
      accentSoft: "#FCE4EE",
      chapters: [
        {
          no: 1, title: "English Holic · Bridge Writing Starter", status: "prep",
          keywords: ["english holic", "영어홀릭", "bridge writing starter", "bridge writing", "영작", "영작문", "문장 쓰기", "writing"],
          units: [
            { no: 1, label: "PART 1", title: "명사의 복수", hint: "복수형 규칙 -s · -es · -ies · a/an", yt: "",
              keywords: ["bridge writing", "영작", "명사의 복수", "복수", "복수형", "단수", "a", "an", "-s", "-es", "-ies", "books", "girls", "houses", "turtles", "lions", "ears"] },
            { no: 2, label: "PART 2", title: "대명사의 소유격", hint: "my · your · his · her · our · their", yt: "",
              keywords: ["bridge writing", "영작", "대명사", "소유격", "my", "your", "his", "her", "its", "our", "their", "나의", "너의", "그의", "그녀의", "우리의"] },
            { no: 3, label: "PART 3", title: "진행형", hint: "be + 동사 -ing · go → going · write → writing · run → running", yt: "",
              keywords: ["bridge writing", "영작", "진행형", "현재진행형", "be ing", "-ing", "going", "writing", "running", "reading", "drawing", "하고 있다"] },
            { no: 4, label: "PART 4", title: "but", hint: "그러나 · 하지만 — but 뒤에는 주어 + 동사", yt: "",
              keywords: ["bridge writing", "영작", "but", "그러나", "하지만", "연결어", "접속사", "I am happy but he is unhappy"] },
            { no: 5, label: "PART 5", title: "명령문", hint: "~해라 · 동작으로 시작 · Be happy", yt: "",
              keywords: ["bridge writing", "영작", "명령문", "명령", "해라", "동작으로 시작", "be", "go", "run", "sleep", "read", "walk", "주어 없이"] }
          ]
        }
      ]
    }
  ]
};
