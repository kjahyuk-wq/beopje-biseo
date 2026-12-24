@echo off
chcp 65001 >nul
rem 법제비서(규정 제·개정 에이전트) — 윈도우에서 두 번 눌러 실행
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js가 없습니다. https://nodejs.org 에서 LTS 버전을 설치한 뒤 다시 실행하세요.
  pause
  exit /b 1
)
node -e "process.exit(+process.versions.node.split('.')[0] >= 20 ? 0 : 1)"
if errorlevel 1 (
  echo Node.js 20 이상이 필요합니다. https://nodejs.org 에서 LTS 버전으로 새로 설치하세요.
  pause
  exit /b 1
)
rem 설치가 끝까지 된 표시(@anthropic-ai/sdk)가 없으면 다시 설치한다 — 반쯤 설치된 채로 건너뛰지 않게
if not exist node_modules\@anthropic-ai\sdk\package.json (
  echo 필요한 부품을 설치합니다...
  rem 인터넷이 막혀 설치가 안 돼도 멈추지 않는다 — 부품은 Claude 키로 새 내용을 쓸 때만 쓰고, 키 없이 해 보기는 부품 없이 된다
  rem 잠금 파일 package-lock.json에 적힌 판 그대로 설치한다 — 받을 때마다 부품 판이 달라지지 않게
  call npm ci --omit=dev --no-audit --no-fund --fetch-retries=1 --fetch-timeout=60000
  rem 잠금 파일대로 못 하면 한 번 더 예전 방식으로 — 새 PC에서 설치가 막히지 않게
  if errorlevel 1 call npm install --omit=dev --no-audit --no-fund --fetch-retries=1 --fetch-timeout=60000
  if errorlevel 1 (
    echo.
    echo 부품 설치에 실패했습니다^(인터넷 확인^). 키 없이 해 보기는 그대로 됩니다.
    echo Claude 키로 새 내용을 쓰려면 인터넷이 되는 곳에서 이 파일을 다시 실행하세요.
    echo 인터넷이 되는데도 실패하면 켜 둔 법제비서 창을 모두 닫고 node_modules 폴더를 지운 뒤 다시 실행하세요.
    echo package-lock.json 파일이 없다는 글이 보이면 프로그램을 새로 내려받으세요.
    echo.
  )
)
rem 처음 설정 — 끝나면 이 창에서 바로 서버를 켜므로 setup은 “곧 켜집니다”로 안내한다
if not exist .env (
  set SETUP_FROM_START=1
  call npm run setup
  set SETUP_FROM_START=
)
set OPEN_BROWSER=1
call npm start
pause
