# 도메인 정원 API (plot-hub MCP로 읽기)

확인일: 2026-12-10 · 읽기(GET)만 사용 · 개인정보·토큰·서명된 S3 URL은 적지 않음

## 업데이트 (2026-12-10 오후)

plot-qa-mcp에 `domain_concepts`·`domain_concept` 도구를 추가해 35개 전부 읽힌다(서명 URL 제거, 10분 캐시). place 값은 `signup`(1 가입·심사)·`intro`(2 소개)·`like`(3 호감 표시)·`match`(4 매칭)·`leave`(5 휴면·탈퇴)·`pay`(결제)·`ops`(운영: 팝업·푸시·스케줄러·어드민·믹스패널·리브랜딩·블로그 수집·고객센터·앱스플라이어). type에는 `screen`(화면)도 있다. 아래 '잘림' 설명은 plot-hub MCP의 `plot_api`로 읽을 때 이야기다.

## 결론

- **경로는 하나: `GET /work/domain-graph` (domainGraph)**. 개념 노드·관계·학습 로그가 한 응답에 다 들어온다.
- **plot-hub MCP로는 일부만 읽힌다.** 응답 본문이 약 203,000자인데 MCP 서버(`~/.claude-mcp/plot-hub-mcp.mjs`)가 8만 자가 넘으면 `{truncated, length, head}`로 앞 8만 자만 돌려준다. 페이지 넘기기는 없다.
  - 그 결과 35개 개념 중 **앞 10개만 완전하게** 읽힌다(회원 인증·루비는 포함). 나머지 25개는 id만 `edges`에서 알 수 있다.
  - 쿼리(`?node=ruby&fields=id,name`)를 붙여도 응답 길이가 같다 → 서버가 필터를 지원하지 않는 것으로 보임.
  - 용량 대부분은 노드마다 붙은 `shots[].url`(1시간짜리 서명 S3 URL, 개당 1.5천 자 안팎)이다.
- '씨앗~나무' 단계 값은 응답에 **필드로 없다**. 화면에서 계산하는 것으로 보인다(근거 수·결정·모르는 것 개수 등으로 추정, 확인 안 됨).

## 관련 경로 (plot_routes 결과 중)

| 메서드 | 경로 | 이름 | 비고 |
|---|---|---|---|
| GET | `/work/domain-graph` | domainGraph | 도메인 정원 본체. 이번에 호출함 |
| PATCH | `/work/domain-graph/code` | setDomainCode | 개념의 코드 근거 수정 — 쓰기라 호출 안 함 |
| GET | `/work/app-map` | appMap | 앱 화면 지도(약 131,000자, 이것도 잘림). 노드의 `screens` id가 여기 `scr_…`를 가리킴 |

참고: 라우트 목록에 `GET /work/docs/{id}  (deleteDoc)`처럼 메서드 표기가 이상한 줄이 있다(실제로는 DELETE일 가능성). 부르지 않았다.

## 응답 구조

```jsonc
{
  "graph": {
    "log": [                       // 정원이 '배운' 기록, 최신순, 30개
      { "at": "2026-12-10T04:43:24.232Z", "materials": 9,
        "nodes": ["profile", "new-connections", "likes-status", "benefits"],
        "text": "프로필 변경 진입 작업과 배너 결함 반려, 이벤트 코드 대시보드 집계 기준을 배웠어요" }
    ],
    "grownAt": "2026-12-10T04:43:24.232Z",
    "edges": [                     // 개념 사이 관계, 116개
      { "from": "ruby", "rel": "결제 수단", "src": ["Q-20", "Q-73"], "to": "impact" }
    ],
    "nodes": [                     // 개념, 35개(잘려서 10개만 완전)
      {
        "id": "member-status",
        "name": "회원 상태·심사",
        "type": "concept",         // concept | feature | metric
        "place": "leave",          // 여정 구간: signup | intro | pay | leave … (5구간 중 보인 것 4개)
        "summary": "가입 심사부터 활성화·휴면·이용 정지·탈퇴까지 회원 상태값, …",
        "rules":     ["상태값: 프로필 등록 전·심사 대기·심사 반려·활성화·…", "…"],
        "pitfalls":  ["승인 후 30일 안에 탈퇴하는 비율이 높음 (Q-9, Q-12)", "…"],
        "gaps":      ["…"],        // ← 화면의 '모르는 것'
        "decisions": [{ "date": "2026-03-25", "src": "PO_006", "text": "휴면 해제 촉진 알림 삭제, …" }],
        "code":      [{ "file": "plot-core/…/RubyUsageService.java#useFreeImpactIfAvailable", "text": "PREMIUM 회원은 하루 1회 …" }],
        "sources":   ["PO_001", "T-17", "P-42", "Q-7", "문서:PO_001 회원 상태 및 개인정보 정책"],
        "screens":   ["scr_c014799b2df607f1", "…"],   // app-map 화면 id
        "shots":     [{ "id": "scr_c014799b2df607f1", "title": "계정 상태 (로그아웃·휴면·탈퇴)", "url": "(서명 S3 URL)" }],
        "openBugs":  [],
        "recent":    6             // 숫자. 최근 변화 수로 보임
      }
    ]
  }
  // nodes 뒤에 다른 최상위 키가 있는지는 잘려서 확인 못 함
}
```

- `src`·`sources` 접두어: `PO_` 정책 문서, `T-` 티켓, `P-` 이슈, `Q-` 질문/분석, `S-` 스토리, `문서:` 기획서 제목.
- 응답 안에서 일부 값이 `[식별값 가림 …]`, `[전화번호 가림 …]`으로 이미 가려져 있다. 화면 id(`scr_…`) 일부가 전화번호로 오인돼 가려지는 경우도 있다.

## 35개 개념 id (edges·log에서 모음)

admin, appsflyer, attractiveness, auto-reject, benefits, blog-collection, boosting, certification, customer-center, impact, intro, like, likes-status, marriage-info, matching, matching-metrics, matching-ticket, member-status, mixpanel, my-algorithm, new-connections, past-connections, payment-refund, popup-toast, postpaid-matching, profile, push-notification, rebranding, revenue-metrics, ruby, s-grade, scheduler, store, trial, usage-metrics

## 개념 목록 (응답에 다 들어온 10개)

| id | 이름 | type | place(여정 구간) | 모르는 것(gaps) | 근거(sources) | recent |
|---|---|---|---|---|---|---|
| `member-status` | 회원 상태·심사 | concept | leave | 4 | 32 | 6 |
| `trial` | 체험하기 | concept | signup | 3 | 15 | 0 |
| `certification` | 회원 인증 | feature | signup | 4 | 65 | 6 |
| `profile` | 프로필·사진 관리 | feature | signup | 3 | 21 | 2 |
| `attractiveness` | 회원 매력도·관리자 등급 | metric | intro | 4 | 18 | 0 |
| `s-grade` | S등급 프로그램 | feature | intro | 1 | 13 | 0 |
| `benefits` | 혜택·프로모션 | feature | pay | 4 | 49 | 6 |
| `matching-ticket` | 매칭권 | feature | pay | 3 | 14 | 0 |
| `ruby` | 루비 | feature | pay | 2 | 20 | 2 |
| `boosting` | 부스팅 | feature | pay | 3 | 30 | 1 |

### 회원 인증 (`certification`) — '모르는 것' 원문

요약: 재직·직업·연소득 등 10개 항목을 매니저가 서류로 심사하고, 승인되면 태그와 루비 보상을 주는 제도

- 탈퇴 회원 인증 이력을 5년 뒤 지우는 처리가 서버에 없어 정책(탈퇴 후 5년 보관)과 달리 기간 제한 없이 보관 중이고, 장기 미이용 회원 처리도 찾지 못함. 정책에 맞출지, 탈퇴 시 승인 건에 탈퇴 표시를 남길지 결정 필요 (Q-178)
- 간편인증(하이픈)은 1명당 300~600원 + 멤버십 월 11만 원(요금제에 따라 면제 가능)인데, 실제 결제액이 기록 건수로 계산한 금액의 약 2.2배다. 기록 기준 월 약 48만 원(806건×600원), 실제 청구는 약 100만 원 안팎으로 추정. 차이 원인과 멤버십 적용 여부 미확인 (Q-23, Q-132)
- 새 인증 방법(월 50만~100만 원) 유지 여부 미결정 (Q-127)
- 여성 인증 비율이 남성보다 훨씬 낮은데(승인 활성 47.6%), 여성에게 인증을 권할지는 정해진 바 없음 (Q-153)

### 루비 (`ruby`) — '모르는 것' 원문

요약: 임팩트, 맞춤 소개, 좋아요 대기 시간 초기화, 지나간 인연 열람 등에 쓰는 인앱 재화

- 통합 루비 정책 문서가 없음
- 12/4 미지급 건에서 기존 재시도가 어떻게 동작했는지 확인되지 않음 (P-192)

## 막힌 점 / 다음에 할 일

1. 25개 개념(이름·구간·모르는 것)은 MCP 잘림 때문에 못 읽었다. 방법은 둘:
   - MCP 서버에 응답 축약 옵션 추가(예: `shots[].url` 제거, 또는 8만 자 넘으면 다음 조각을 주는 offset) — 코드 수정이라 요청 시에만.
   - Hub API에 노드 단위 조회(`?id=`)나 필드 선택 지원 요청.
2. 단계(씨앗~나무) 계산 규칙은 Hub 웹 코드에서 확인 필요.
3. 여정 5구간 중 응답에서 본 place 값은 signup·intro·pay·leave 4개다. 나머지 하나(매칭 쪽으로 추정)는 잘린 부분에 있다.

## 화면 스크린샷과 대조 (2026-12-10, 사용자 제공 캡처)

화면 상단 요약: 개념 35 · 이번 주 자란 곳 19 · 아직 모르는 것 102 · 자란 기록 30. API의 `log` 30개, 노드 35개와 맞는다.

필드 ↔ 화면 표시

| API 필드 | 화면 |
|---|---|
| `place` | 회원 여정 칸: `signup`=1 가입·심사, `intro`=2 소개, 3 호감 표시, 4 매칭, `leave`=5 휴면·탈퇴, `pay`=아래 '결제' 줄 (3·4의 값 이름은 잘려서 미확인) |
| `type` | 카드 왼쪽 아래 꼬리표: `concept`=개념, `feature`=기능·상품, `metric`=지표, (화면 개념은 '화면') |
| `recent` | 파란 `+N` (최근 7일 새 재료). 회원 인증 +6, 회원 상태 +6, 프로필 +2 일치 |
| `openBugs` | `●N` 열린 결함 |
| `gaps` 개수 | `모르는 것 N` (일치) |
| 단계(씨앗→새싹→떡잎→잎→무성→나무) | API에 없음. 화면 계산. `gaps` 개수만으로는 설명 안 됨 |

화면에서 읽은 35개 중 31개 개념의 구간·단계·모르는 것 (결제 줄은 캡처 아래가 잘려 단계·개수 미확인)

| 구간 | 개념(화면 이름 → 추정 id) | 단계 | 꼬리표 | 모르는 것 |
|---|---|---|---|---|
| 1 가입·심사 | 회원 인증 (certification) | 잎 | 기능·상품 +6 | 4 |
| 1 | 프로필·사진 관리 (profile) | 무성 | 기능·상품 +2 | 3 |
| 1 | 결혼 정보(결혼관 프로필) (marriage-info) | 나무 | 개념 | 2 |
| 1 | 체험하기 (trial) | 무성 | 개념 | 3 |
| 2 소개 | 소개 방식 (intro) | 잎 | 기능·상품 +1 | 4 |
| 2 | 나만의 알고리즘·지인 차단 (my-algorithm) | 잎 | 기능·상품 +2 | 4 |
| 2 | 회원 매력도·관리자 등급 (attractiveness) | 잎 | 지표 | 4 |
| 2 | S등급 프로그램 (s-grade) | 무성 | 기능·상품 | 1 |
| 2 | 새로운 인연 (new-connections) | 무성 | 화면 +1 | 3 |
| 3 호감 표시 | 좋아요·호감 표시 (like) | 잎 | 기능·상품 +1 | 4 |
| 3 | 임팩트·임팩트 환급 (impact) | 무성 | 기능·상품 | 3 |
| 3 | 받은 관심 자동 거절(기획 중) (auto-reject) | 잎 | 기능·상품 +7 | 4 |
| 3 | 좋아요 현황 (likes-status) | 잎 | 화면 ●1 +5 | 4 |
| 4 매칭 | 매칭 성사 (matching) | 무성 | 개념 | 1 |
| 4 | 지나간 인연 (past-connections) | 나무 | 화면 | 0 |
| 4 | 매칭 지표(매칭률·성사) (matching-metrics) | 떡잎 | 지표 | 2 |
| 5 휴면·탈퇴 | 회원 상태·심사 (member-status) | 잎 | 개념 +6 | 4 |
| 5 | 이용 지표(리텐션·MAU·성비·나알 설정률) (usage-metrics) | 무성 | 지표 | 3 |
| 결제 | 루비, 부스팅, 혜택·프로모션, 매칭권, 후불 매칭·카드 관리 (postpaid-matching), 결제·스토어 환불 (payment-refund) | 캡처 잘림 | | 루비 2·부스팅 3·혜택 4·매칭권 3 (API) |

화면 여정·결제 줄에 없는 나머지(admin, appsflyer, blog-collection, customer-center, mixpanel, popup-toast, push-notification, rebranding, revenue-metrics, scheduler, store)는 캡처 아래쪽 다른 묶음에 있을 것으로 보인다.
