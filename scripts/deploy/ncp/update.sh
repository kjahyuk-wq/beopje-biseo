#!/usr/bin/env bash
# 법제비서 원격 MCP — 새 버전 받기 → 도구가 읽히는지 확인 → 서비스 파일 맞추기 → 재시작. 실패하면 이전 버전으로 되돌린다.
#   sudo bash /opt/regulation-agent/app/scripts/deploy/ncp/update.sh
set -euo pipefail

BRANCH="${BRANCH:-main}"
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

# 서비스 파일ㆍ건강 확인ㆍCaddy 설정을 지금 버전 것으로 맞춘다
sync_files() {
  local f host tmp
  for f in "$SERVICE.service" "$SERVICE-health.service" "$SERVICE-health.timer"; do
    install -m 0644 "$APP/scripts/deploy/ncp/$f" "/etc/systemd/system/$f"
  done
  systemctl daemon-reload
  systemctl enable --now "$SERVICE-health.timer"
  host="$(sed -n 's#^MCP_PUBLIC_URL=https://\([A-Za-z0-9.-]*\).*#\1#p' "$APP/.env" | head -n 1)"
  [ -n "$host" ] || return 0
  tmp="$(mktemp)"
  sed "s#__HOST__#$host#g" "$APP/scripts/deploy/ncp/Caddyfile" > "$tmp"
  if ! cmp -s "$tmp" /etc/caddy/Caddyfile && caddy validate --config "$tmp" --adapter caddyfile >/dev/null 2>&1; then
    install -m 0644 "$tmp" /etc/caddy/Caddyfile
    systemctl reload caddy
  fi
  rm -f "$tmp"
}

rollback() {
  echo "[되돌림] ${old:0:7}(으)로 돌아갑니다." >&2
  as_svc "(git fetch --depth 1 origin '$old' || true) && git reset --hard '$old' && npm ci --omit=dev --no-audit --no-fund" || true
  sync_files || true
  systemctl restart "$SERVICE"
  exit 1
}

as_svc "npm ci --omit=dev --no-audit --no-fund" || rollback
# 시험은 올리기 전에 개발 쪽에서 돌린다(메모리 2.4GB를 써서 도는 서비스를 흔든다). 여기서는 도구 목록이 읽히는지만 본다
as_svc "node --input-type=module -e \"const { handle } = await import('./src/mcp/server.js'); const r = await handle({ jsonrpc: '2.0', id: 1, method: 'tools/list' }); if (!(r.result.tools.length > 0)) process.exit(1); process.exit(0)\"" || rollback
as_svc "SNAPSHOT_DISK=1 node --input-type=module -e \"(await import('./src/law/api.js')).openOnDisk()\"" || echo "저장본을 미리 풀지 못했습니다(서비스가 처음 쓸 때 풉니다)."
sync_files || rollback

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
