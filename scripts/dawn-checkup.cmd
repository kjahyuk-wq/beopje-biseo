@echo off
chcp 65001 >nul
rem 새벽 예약 건강검진 — 법제처·ELIS 자료를 미리 받아 두어 낮의 검진이 30초 안팎으로 끝나게 (작업 스케줄러 “법제비서 새벽 검진”)
cd /d "%~dp0.."
echo [%date% %time%] 시작 >> out\dawn-checkup.log
node src\checkup-batch.js 대전광역시 --elis >> out\dawn-checkup.log 2>&1
echo [%date% %time%] 끝 >> out\dawn-checkup.log
