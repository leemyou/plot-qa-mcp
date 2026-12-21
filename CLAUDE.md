# CLAUDE.md

Plot QA 저장소. MCP 서버(`src/`), Maestro 플로우(`maestro/`), QA 스킬(`.claude/skills/`)을 함께 둔다.

## 구조

- `src/` — plot-qa MCP 서버 (TC 생성·기기 실행·결과 기록). 설명은 README.md
- `maestro/` — 앱 플로우(`flows/`), 재사용 조각(`subflows/`), 실행기(`run.sh`), 계정 정보(`.env`, gitignore)
- `.claude/skills/e2e` — 자연어 → Maestro 플로우 작성·수정
- `.mcp.json` — 이 폴더에서 쓰는 MCP 중 `maestro` 만 등록. `plot-qa`·`plot-hub` 는 토큰이 필요해 사용자(전역) 설정에 둔다. 토큰을 이 저장소에 쓰지 않는다
- `.claude/skills/e2e-run` — 앱·어드민 대조 테스트를 직접 실행하고 보고서 작성
- `docs/qa/README.md` — QA 지식 문서 안내 (원본은 Notion)

## 규칙

- 앱 코드는 `plot-app` 저장소에 있다. 접근성 규칙은 그쪽 `docs/e2e-accessibility.md`
- 앱 요소가 접근성 트리에 안 잡히면 여기서 좌표 탭으로 때우지 말고 plot-app 에서 라벨/`accessible` 을 고친다
- `maestro/.env` 값은 코드·스킬·대화에 쓰지 않는다
- 테스트 결과(보고서, 캡처)는 `~/Desktop/테스트/` 에 둔다. 저장소에 넣지 않는다

## 하네스 플로우 (태스크가 끝날 때마다)

QA 태스크는 처음엔 잘못 누르거나 예상 밖 화면에서 멈추는 일이 많다. 같은 실수를 반복하지 않도록 아래를 지킨다.

1. **시작 전**: `.claude/skills/e2e-run/recipes/` 에 같은 태스크가 있는지 먼저 본다
2. **끝난 뒤 (성공이든 실패든)**: 레시피를 만들거나 갱신한다. 성공한 절차는 `절차` 에, 막히거나 잘못 누른 곳은 `함정` 에 적는다
3. **보고에 포함**: 보고서 맨 아래에 "레시피 갱신: <파일명, 바뀐 점 한 줄>" 을 적는다. 갱신할 게 없으면 "레시피 변경 없음"
4. 레시피에는 절차만 둔다. 기대값·규칙은 Notion, 계정 정보는 어디에도 쓰지 않는다
5. 앱 접근성 문제(트리에 안 잡힘)는 좌표 탭으로 우회하지 말고 plot-app 수정 항목으로 보고한다

자세한 규칙과 양식: `.claude/skills/e2e-run/SKILL.md` 의 "레시피" 절, `recipes/_template.md`

