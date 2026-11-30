#!/bin/bash
# 법제비서 — 기관 공용 서버로 켜기(맥, 리눅스는 ./start-server.command): 같은 망의 다른 PC에서도 열 수 있게 HOST=0.0.0.0으로 켠다
# Node.js·부품 설치·.env 확인과 켜기는 start.command가 그대로 한다 (여기서는 경고·확인 뒤 HOST만 바꿔 넘긴다)
cd "$(dirname "$0")" || exit 1
echo
echo " [주의] 기관 공용 서버로 켭니다."
echo " 로그인이 없어 같은 망의 누구나 쓸 수 있습니다 — 신뢰할 수 있는 내부망에서만 켜세요."
echo " (이 PC에서만 쓰려면 N을 누르고 start.command를 쓰세요)"
echo
read -r -p "공용 서버로 켤까요? (Y/N) " answer
case "$answer" in
  [Yy]) ;;
  *) echo "켜지 않았습니다."; read -r -p "Enter를 누르면 닫힙니다"; exit 1 ;;
esac
HOST=0.0.0.0 exec bash ./start.command
