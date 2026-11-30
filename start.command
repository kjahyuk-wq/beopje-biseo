#!/bin/bash
# 법제비서(규정 제·개정 에이전트) — 맥에서 두 번 눌러 실행 (리눅스는 ./start.command)
cd "$(dirname "$0")" || exit 1
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js가 없습니다. https://nodejs.org 에서 LTS 버전을 설치한 뒤 다시 실행하세요."
  read -r -p "Enter를 누르면 닫힙니다"
  exit 1
fi
if ! node -e "process.exit(+process.versions.node.split('.')[0] >= 20 ? 0 : 1)"; then
  echo "Node.js 20 이상이 필요합니다. https://nodejs.org 에서 LTS 버전으로 새로 설치하세요."
  read -r -p "Enter를 누르면 닫힙니다"
  exit 1
fi
# 설치가 끝까지 된 표시가 없으면 다시 설치 — 반쯤 설치된 채로 건너뛰지 않게
if [ ! -f node_modules/@anthropic-ai/sdk/package.json ]; then
  echo "필요한 부품을 설치합니다..."
  # 인터넷이 막혀 설치가 안 돼도 멈추지 않는다 — 부품은 Claude 키로 새 내용을 쓸 때만 쓰고, 키 없이 해 보기는 부품 없이 된다
  if ! npm install --no-audit --no-fund --fetch-retries=1 --fetch-timeout=60000; then
    echo
    echo "부품 설치에 실패했습니다(인터넷 확인). 키 없이 해 보기는 그대로 됩니다."
    echo "Claude 키로 새 내용을 쓰려면 인터넷이 되는 곳에서 이 파일을 다시 실행하세요."
    echo
  fi
fi
# 처음 설정 — 끝나면 바로 서버를 켜므로 setup은 “곧 켜집니다”로 안내한다
[ -f .env ] || SETUP_FROM_START=1 npm run setup
OPEN_BROWSER=1 npm start
