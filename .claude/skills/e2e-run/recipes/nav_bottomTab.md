---
task: 하단 탭 이동 (인연찾기 / 이상형 소개 / 좋아요 현황 / 나의 프로필)
verified: 플로우(maestro/subflows/goTab.yaml) 기준으로 옮김. 기기 재실행 미확인
runs: 0
---

# 하단 탭 이동

다른 레시피가 링크해서 쓰는 이동 조각.

## 시작 상태

로그인된 상태

## 절차

1. `tapOn "<탭 이름>"` → `waitForAnimationToEnd`
- 탭 이름: `인연찾기` · `이상형 소개` · `좋아요 현황` · `나의 프로필`

## 값을 읽는 곳

해당 없음

## 함정

- 탭은 `TabFooter` 에서 `tab` 역할 + 선택 상태(`selected`)로 바뀌었다 (plot-app 접근성 정비). 텍스트 탭은 그대로 되지만, 새 빌드에서 `tapOn` 이 되는지 처음 한 번은 확인한다
- 뱃지(빨간 점)가 있는 탭은 접근성 텍스트에 뱃지가 섞일 수 있다. 안 눌리면 `inspect_screen` 의 `a11y` 를 그대로 복사한다

## 연결

- 플로우: `maestro/subflows/goTab.yaml`
