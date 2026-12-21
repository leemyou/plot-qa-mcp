#!/usr/bin/env bash
# 사용법: maestro/run.sh [플로우이름(기본 relogin)] [전화번호]
# 예)    maestro/run.sh relogin 01012345678
#        PLATFORM=android maestro/run.sh adminLogin 01012345678
# 전화번호(ADMIN_PHONE)는 .env 에 저장하지 않고 실행할 때마다 두 번째 인자로 준다
# 환경변수
#   PLATFORM  ios(기본) | android   → 플랫폼별 appId 선택
#   DEVICE    시뮬레이터/에뮬레이터 UDID 고정 (예: DEVICE=<UDID>)
# 산출물: ~/Desktop/테스트/<시각>-<플로우>/ (RESULT_DIR 로 변경 가능. 저장소 밖이라 깃에 안 올라감)
set -euo pipefail

DIR="$(cd "$(dirname "$0")" && pwd)"
FLOW="${1:-relogin}"
PLATFORM="${PLATFORM:-ios}"

case "$PLATFORM" in
  ios) APP_ID="com.plot-official.plotapp.dev" ;;
  android) APP_ID="com.plot_official.plotapp.dev" ;;
  *) echo "PLATFORM 은 ios 또는 android" >&2; exit 1 ;;
esac

export PATH="$PATH:$HOME/maestro/bin"
export MAESTRO_CLI_NO_ANALYTICS=1 MAESTRO_CLI_ANALYSIS_NOTIFICATION_DISABLED=true

# 계정 정보(ADMIN_ID, ADMIN_PW)는 maestro/.env 에서만 읽는다 (gitignore)
if [ -f "$DIR/.env" ]; then
  set -a
  . "$DIR/.env"
  set +a
fi

# 전화번호는 .env 값을 쓰지 않고 실행 때 받은 값만 쓴다
ADMIN_PHONE="${2:-}"
case "$FLOW" in
  relogin|adminLogin)
    [ -n "$ADMIN_PHONE" ] || { echo "전화번호가 필요합니다: maestro/run.sh $FLOW <전화번호>" >&2; exit 1; } ;;
esac
export ADMIN_PHONE

RESULT_DIR="${RESULT_DIR:-$HOME/Desktop/테스트}"
RUN_DIR="$RESULT_DIR/$(date +%Y%m%d-%H%M%S)-$FLOW"
mkdir -p "$RUN_DIR"
# 앱 플로우 시작 시각 (어드민 증감 이력 시각 대조용)
START_AT="$(date +%Y-%m-%dT%H:%M:%S%z)"
echo "$START_AT" > "$RUN_DIR/startAt.txt"

DEVICE_ARGS=()
[ -n "${DEVICE:-}" ] && DEVICE_ARGS=(--device "$DEVICE")

ENV_ARGS=(-e "APP_ID=$APP_ID" -e "START_AT=$START_AT")
for key in ADMIN_ID ADMIN_PW ADMIN_PHONE; do
  [ -n "${!key:-}" ] && ENV_ARGS+=(-e "$key=${!key}")
done

echo "산출물: $RUN_DIR"
time maestro "${DEVICE_ARGS[@]}" test \
  "${ENV_ARGS[@]}" \
  --debug-output "$RUN_DIR/debug" \
  --test-output-dir "$RUN_DIR/output" \
  --format JUNIT --output "$RUN_DIR/report.xml" \
  "$DIR/flows/$FLOW.yaml"
