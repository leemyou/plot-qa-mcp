# plot-qa-mcp

Plot Hub 스토리에서 만든 TC를 md 파일로 남기고, 지정한 기기들에서 Maestro로 돌린 뒤, 결과와 플로우 사진을 같은 md에 기록하는 MCP 서버.

스토리·기획 읽기(1~2단계)는 `plot-hub-mcp`의 `get_story`, `get_doc`, `get_attachment`로 하고, 이 서버는 3~7단계를 맡는다. 지금은 TC를 Obsidian 폴더의 md로 저장하고, 나중에 Plot Hub 저장으로 바꾼다(`tc_*` 도구만 교체).

| 단계 | 도구 |
| --- | --- |
| 사전지식 | `domain_concepts`(도메인 정원 개념 목록), `domain_concept`(개념 하나: 규칙·주의점·모르는 것·관계). Plot Hub `GET /work/domain-graph`를 읽기만 하고 서명 URL은 뺀다. 10분 캐시 |
| 3. TC 생성 → 4. 저장 | `tc_create` (매칭 TC_250621 열 + 유저 조건·화면, md 표) |
| 5. 기기 실행 | `qa_devices`, `run_flow`, `run_parallel` (기기별 결과 칸 android·fold·ios) |
| 6. 결과 기록 | `tc_read`, `tc_record` |
| 7. 사진 | `flow_image`(스크린샷을 화살표로 이은 한 장), `tc_attach_images`(md 맨 아래 "플로우 사진"에 base64로 넣기) |

## 설치 (맥)

```bash
cd ~/Projects/plot/plot-qa-mcp
npm install && npm run build
claude mcp add plot-qa -e PLOT_HUB_TOKEN=<plot-hub와 같은 토큰> -- node "$PWD/dist/index.js"
```

Maestro CLI(`~/.maestro/bin/maestro`), adb, Xcode(simctl)가 있어야 한다.

## 환경변수

| 이름 | 기본값 |
| --- | --- |
| `PLOT_HUB_TOKEN` | 없음 — `domain_*` 도구에 필요(plot-hub MCP와 같은 토큰). 나머지 도구는 없어도 된다 |
| `PLOT_HUB_URL` | `https://rokx0h2bkf.execute-api.ap-northeast-2.amazonaws.com` |
| `PLOT_QA_TC_DIR` | `~/obsidion/02.Work/1. DEV/TEST` |
| `PLOT_QA_OUT_DIR` | `~/Desktop/테스트` (기기별 실행 로그·스크린샷) |
| `MAESTRO_BIN` | `~/.maestro/bin/maestro` |

## TC 규칙 (도구 스키마에 들어 있음)

- 한 행에 한 동작·한 확인 항목. `→`가 들어간 행위는 거절한다
- 유저 기본 정보 확인은 케이스가 아니라 **유저 조건** 열에. 값이 바뀌면 다음 행부터 바뀐 값으로
- **화면** 열: 시트·모달은 `인증하기 > 재직 인증 신청 시트`처럼 얹힌 화면을 `>`로
- 중요도 상 = 다음 행동을 막거나 데이터 반영이 느려 이탈 가능성이 있음. 그 외 중·하
- 결과: 기대와 같으면 `PASS`, 다르면 `🟥 실제 결과`, 기대값이 없을 때만 `🟨 확인 필요`
- 결함상세엔 결함만. 담당자·조치여부·조치상세는 수정한 사람이 채운다
- TC 만들기 전에 `domain_concept`로 관련 개념을 읽는다. 그 개념의 **모르는 것(gaps)**에 걸리는 기대값은 사전지식으로 메우지 않고 묻는다
- 캡처는 TC 행의 확인 항목을 보여주는 화면만 찍는다. 로그인·로그아웃·계정 전환·이동 중 화면처럼 케이스와 상관없는 화면은 찍지 않고, 이미 찍었어도 플로우 사진·TC에 넣지 않는다
- 케이스마다 `basis`(spec·knowledge·asked + 출처). 기획서에도 사전지식에도 없으면 묻고 나서 만든다. 기획서 밖에서 채운 값은 md의 "기획서 밖에서 채운 기대값"에 모인다

## QA 스킬과 Maestro 플로우

앱 저장소(plot-app)에서 옮겨 온 QA 도구도 이 저장소에 있다.

- `maestro/` — 플로우와 실행기. `maestro/run.sh <플로우> [전화번호]`. 계정 정보는 `maestro/env.example` 을 복사해 `maestro/.env` 로 만든다
- `.claude/skills/e2e`, `e2e-run` — 이 폴더에서 Claude 를 띄우면 쓸 수 있다
- 앱 접근성 규칙은 plot-app 의 `docs/e2e-accessibility.md`
