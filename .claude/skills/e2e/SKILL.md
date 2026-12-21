---
name: e2e
description: 자연어 요청("로그아웃하고 ○○ 계정으로 접속해 …확인해줘")을 Maestro 플로우(maestro/flows)로 만들거나 고친다. 플로우 작성·수정·디버깅 요청에 사용. 앱과 어드민을 대조해 직접 실행하는 일은 e2e-run 스킬.
---

# e2e: Maestro 플로우 작성

앱(React Native/Expo) 화면을 Maestro 로 조작하는 플로우를 만든다. 접근성 규칙은 앱 저장소의 `/Users/imhyohyeon/Projects/plot/plot-app/docs/e2e-accessibility.md`.

> 이 스킬은 전역으로 쓰므로 어느 폴더에서 실행해도 된다. 파일 경로는 모두 절대경로다. QA 저장소: `/Users/imhyohyeon/Projects/plot/plot-qa-mcp`

## 파일 구조

| 위치 | 용도 |
| --- | --- |
| `/Users/imhyohyeon/Projects/plot/plot-qa-mcp/maestro/flows/*.yaml` | 실행 단위. 헤더는 `appId: ${APP_ID}` 만 쓴다 (플랫폼별 값은 run.sh 가 넣는다) |
| `/Users/imhyohyeon/Projects/plot/plot-qa-mcp/maestro/subflows/*.yaml` | 재사용 조각 `logout` · `login` · `goTab`. `flows/` 에서 `runFlow: ../subflows/…` 로 부른다 |
| `/Users/imhyohyeon/Projects/plot/plot-qa-mcp/maestro/run.sh` | 실행기. `PLATFORM=ios\|android`, `DEVICE=<UDID>`, 산출물은 `~/Desktop/테스트/<시각>-<플로우>/` |
| `/Users/imhyohyeon/Projects/plot/plot-qa-mcp/maestro/.env` | 계정 정보(gitignore). **코드·스킬·대화에 값을 쓰지 않는다** |

## 작업 순서

1. `list_devices` 로 기기를 고른다. 같은 기기를 시뮬레이터 MCP 가 동시에 조작하지 않게 한다
2. 시작 화면을 `inspect_screen` 으로 본다. 텍스트는 `a11y` 값을 그대로 복사해 쓴다 (스크린샷 보고 적지 않는다)
3. 한 번에 한 구간씩 `run` (inline yaml) 으로 확인하며 쌓는다. 화면이 바뀔 때마다 `inspect_screen` 을 다시 본다
4. 완성되면 `/Users/imhyohyeon/Projects/plot/plot-qa-mcp/maestro/flows/<camelCase>.yaml` 로 저장한다. 계정 정보는 `${ADMIN_ID}` 같은 변수로만 받는다
5. 요소가 트리에 안 잡히면 좌표 탭 전에 앱 코드를 본다 (`accessible={false}`, `accessibilityLabel`). 고치는 건 사용자 확인 후
6. 계정 정보를 명령줄 `-e` 로 넘겨 실행하는 명령은 자동 모드 분류기에 막힐 수 있다. 그런 실행은 사용자가 `/Users/imhyohyeon/Projects/plot/plot-qa-mcp/maestro/run.sh <플로우>` 로 직접 하게 안내한다

## 자주 쓰는 구성

- 탭 이동: `runFlow: { file: ../subflows/goTab.yaml, env: { TAB: "나의 프로필" } }` (탭: 인연찾기 · 이상형 소개 · 좋아요 현황 · 나의 프로필)
- 값 읽기: `inspect_screen` 의 `a11y`/`txt` 로 확인하고 `assertVisible` 에는 전체 문자열 또는 `".*부분.*"` 정규식 (Maestro `text:` 는 전체 일치)
- 완료 시트 "확인" 등 트리에 안 잡히는 버튼은 좌표 탭 (`point: "50%,91%"`). 원인 수정 전까지의 임시 방편

## 데이터가 바뀌는 단계

소개받기 · 루비 차감 · 좋아요 · 결제 · 탈퇴 · 삭제 등은 **사용자가 요청에서 명시한 것만** 실행한다. 그 밖의 변경은 멈추고 확인받는다. 결제·탈퇴·삭제는 어떤 경우에도 실행하지 않는다.
