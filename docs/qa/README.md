# QA 자동화 (e2e-run)

앱과 어드민을 대조하는 테스트는 Claude 가 직접 실행한다. 실행 방법과 지식 문서는 **Notion 이 원본**이다.

- Notion QA 페이지: https://app.notion.com/p/43112f75f0268091ad13ebd92ca22cb9
  - 플레이북, 루비 규칙, 앱 행동↔어드민 대응표, 교훈 기록, 계정·데이터 세팅
  - 실행 후 새로 알게 된 사실은 Claude 가 Notion 하위 페이지에 반영한다
- 동작 규칙(금지 목록, 어드민 쓰기 허용 범위, 루비 1회 100개 한도, dev 한정): [`.claude/skills/e2e-run/SKILL.md`](../../.claude/skills/e2e-run/SKILL.md). 바뀔 일이 거의 없는 규칙만 저장소에 둔다
- 앱 접근성 규칙: plot-app 저장소의 `docs/e2e-accessibility.md`
- 테스트 결과(보고서, 캡처): 로컬 `~/Desktop/테스트/` (저장소 밖, 깃 제외)

Notion 에 접근할 수 없는 팀원은 페이지 공유를 요청한다.
