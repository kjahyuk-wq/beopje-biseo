#!/usr/bin/env bash
# 법제비서 원격 MCP — 새 버전 받기 → 시험 → 재시작. 시험이 실패하면 이전 버전으로 되돌린다.
#   sudo bash /opt/regulation-agent/app/scripts/deploy/ncp/update.sh
set -euo pipefail

BRANCH="${BRANCH:-master}"
APP=/opt/regulation-agent/app
SVC_USER=regagent
SERVICE=regulation-agent-mcp

[ "$(id -u)" -eq 0 ] || { echo "관리자 권한으로 실행해 주세요: sudo bash update.sh" >&2; exit 1; }
as_svc() { sudo -u "$SVC_USER" -H bash -c "cd '$APP' && $1"; }

old="$(as_svc "git rev-parse HEAD")"
echo "== 지금 버전: ${old:0:7}"

as_svc "git fetch --depth 1 origin '$BRANCH' && git reset --hard FETCH_HEAD"
new="$(as_svc "git rev-parse HEAD")"
echo "== 새 버전: ${new:0:7}"

rollback() {
  echo "[되돌림] ${old:0:7}(으)로 돌아갑니다." >&2
  as_svc "(git fetch --depth 1 origin '$old' || true) && git reset --hard '$old' && npm ci --omit=dev --no-audit --no-fund" || true
  systemctl restart "$SERVICE"
  exit 1
}

as_svc "npm ci --omit=dev --no-audit --no-fund" || rollback
# MCP 시험만(인터넷·AI 호출 없음). 시험이 쓰는 임시 파일은 /tmp에만
as_svc "node --test test/mcp.test.js test/mcp-http.test.js test/mcp-http-key.test.js" || rollback

systemctl restart "$SERVICE"
for _ in $(seq 1 20); do
  if curl -fsS --max-time 3 http://127.0.0.1:8787/health >/dev/null 2>&1; then
    echo "== 다시 켰습니다: $(curl -fsS http://127.0.0.1:8787/health)"
    exit 0
  fi
  sleep 1
done
echo "[확인 필요] 서비스가 응답하지 않습니다: journalctl -u $SERVICE -n 50" >&2
rollback
