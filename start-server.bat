@echo off
chcp 65001 >nul
rem 법제비서 — 기관 공용 서버로 켜기(윈도우): 같은 망의 다른 PC에서도 열 수 있게 HOST=0.0.0.0으로 켠다
rem Node.js·부품 설치·.env 확인과 켜기는 start.bat이 그대로 한다 (여기서는 경고·확인 뒤 HOST만 바꿔 넘긴다)
cd /d "%~dp0"
echo.
echo  [주의] 기관 공용 서버로 켭니다.
echo  로그인이 없어 같은 망의 누구나 쓸 수 있습니다 — 신뢰할 수 있는 내부망에서만 켜세요.
echo  (이 PC에서만 쓰려면 N을 누르고 start.bat을 쓰세요)
echo.
set "ANSWER="
set /p "ANSWER=공용 서버로 켤까요? (Y/N) "
if /i not "%ANSWER%"=="Y" (
  echo 켜지 않았습니다.
  pause
  exit /b 1
)
set HOST=0.0.0.0
call "%~dp0start.bat"
