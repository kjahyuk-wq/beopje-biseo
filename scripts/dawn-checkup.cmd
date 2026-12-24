@echo off
chcp 65001 >nul
rem 새벽 예약 건강검진 — 법제처·ELIS 자료를 미리 받아 두어 낮의 검진이 30초 안팎으로 끝나게 (작업 스케줄러 “법제비서 새벽 검진”)
cd /d "%~dp0.."
rem 별표ㆍ서식 저장본 — 전국 재판정과 같은 것을 써야 날마다 숫자가 흔들리지 않는다(없으면 기본 폴더)
if not defined BYEOLPYO_DIR if exist "D:\법제비서_보관\별표_전국_2026-12" set "BYEOLPYO_DIR=D:\법제비서_보관\별표_전국_2026-12"
echo [%date% %time%] 시작 >> out\dawn-checkup.log
node src\checkup-batch.js 대전광역시 "대전광역시 중구" --elis >> out\dawn-checkup.log 2>&1
rem 법령 개정 감시 — 바뀐 법령과 영향만 계산해 둔다(정비안은 만들지 않음, 알림판 ‘법이 바뀌었습니다’)
node scripts\law-watch.js 대전광역시 >> out\dawn-checkup.log 2>&1
rem 예고 중인 상위법 — 국회 본회의를 통과했지만 아직 공포되지 않은 법률 가운데 우리가 인용한 것(알림판 ‘예고 중인 상위법’)
node scripts\prewatch.js 대전광역시 >> out\dawn-checkup.log 2>&1
echo [%date% %time%] 끝 >> out\dawn-checkup.log
