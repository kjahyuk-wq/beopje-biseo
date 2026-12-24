#!/usr/bin/env bash
# 법제비서 원격 MCP — Ubuntu(22.04·24.04) 새 서버에서 한 번 실행한다.
#   curl -fsSL https://raw.githubusercontent.com/kjahyuk-wq/beopje-biseo/main/scripts/deploy/ncp/setup.sh | sudo bash
# 하는 일: Node 22 설치 → 저장소 받기 → npm ci --omit=dev → 서비스 사용자(regagent) → systemd 서비스 → 방화벽(22·80·443) → Caddy(HTTPS 자동 인증서)
# 바꿀 수 있는 값(앞에 붙여 실행): DOMAIN=law.example.kr  PUBLIC_IP=203.0.113.10  REPO=…  BRANCH=main
# 다시 실행해도 된다(이미 있는 것은 건너뛰거나 새로 맞춘다). .env(법제처 키)는 덮어쓰지 않는다.
set -euo pipefail

REPO="${REPO:-https://github.com/kjahyuk-wq/beopje-biseo.git}"
BRANCH="${BRANCH:-main}"
BASE=/opt/regulation-agent
APP="$BASE/app"
SVC_USER=regagent
SERVICE=regulation-agent-mcp

say() { printf '\n== %s\n' "$*"; }
die() { printf '\n[중단] %s\n' "$*" >&2; exit 1; }

[ "$(id -u)" -eq 0 ] || die "관리자 권한으로 실행해 주세요: sudo bash setup.sh"
. /etc/os-release
[ "${ID:-}" = "ubuntu" ] || die "Ubuntu에서만 시험했습니다(지금: ${PRETTY_NAME:-알 수 없음})."

export DEBIAN_FRONTEND=noninteractive

say "1/8 기본 꾸러미"
apt-get update -y
apt-get install -y ca-certificates curl gnupg git ufw debian-keyring debian-archive-keyring apt-transport-https

# 메모리 1GB 서버(NCP Micro)에서도 버티게 스왑 2GB — 이미 있으면 건너뜀
if ! swapon --show | grep -q '/swapfile'; then
  say "스왑 2GB 만들기"
  fallocate -l 2G /swapfile || dd if=/dev/zero of=/swapfile bs=1M count=2048
  chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
  grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

say "2/8 Node.js 22"
if ! command -v node >/dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 22 ]; then
  install -d -m 0755 /etc/apt/keyrings
  curl -fsSL https://deb.nodesource.com/gpgkey/nodesource-repo.gpg.key | gpg --dearmor --yes -o /etc/apt/keyrings/nodesource.gpg
  echo "deb [signed-by=/etc/apt/keyrings/nodesource.gpg] https://deb.nodesource.com/node_22.x nodistro main" > /etc/apt/sources.list.d/nodesource.list
  apt-get update -y
  apt-get install -y nodejs
fi
node -v

say "3/8 서비스 사용자($SVC_USER)"
if ! id "$SVC_USER" >/dev/null 2>&1; then
  useradd --system --home-dir "$BASE" --shell /usr/sbin/nologin "$SVC_USER"
fi
install -d -o "$SVC_USER" -g "$SVC_USER" -m 0755 "$BASE"

say "4/8 저장소 받기($BRANCH)"
if [ -d "$APP/.git" ]; then
  sudo -u "$SVC_USER" git -C "$APP" fetch --depth 1 origin "$BRANCH"
  sudo -u "$SVC_USER" git -C "$APP" reset --hard FETCH_HEAD
else
  sudo -u "$SVC_USER" git clone --depth 1 --branch "$BRANCH" "$REPO" "$APP"
fi
install -d -o "$SVC_USER" -g "$SVC_USER" -m 0750 "$APP/out"

say "5/8 꾸러미 설치(npm ci --omit=dev)"
sudo -u "$SVC_USER" -H bash -c "cd '$APP' && npm ci --omit=dev --no-audit --no-fund"

# 법제처 저장본을 out/.snapshot에 한 번 풀어 둔다(약 420MB) — 서비스가 메모리에 올리지 않고 필요한 자리만 읽는다
sudo -u "$SVC_USER" -H bash -c "cd '$APP' && SNAPSHOT_DISK=1 node --input-type=module -e \"(await import('./src/law/api.js')).openOnDisk()\"" || echo "저장본을 미리 풀지 못했습니다(서비스가 처음 쓸 때 풉니다)."

say "6/8 주소 정하기"
# 전에 도메인을 연결했으면 그대로 쓴다(DOMAIN 없이 다시 실행해도 IP 이름으로 돌아가지 않게)
if [ -z "${DOMAIN:-}" ] && [ -z "${PUBLIC_IP:-}" ] && [ -f "$APP/.env" ]; then
  before="$(sed -n 's#^MCP_PUBLIC_URL=https://\([A-Za-z0-9.-]*\).*#\1#p' "$APP/.env" | head -n 1)"
  case "$before" in ''|*.sslip.io) ;; *) DOMAIN="$before"; echo "지난번에 정한 도메인을 그대로 씁니다: $DOMAIN" ;; esac
fi
if [ -z "${DOMAIN:-}" ]; then
  IP="${PUBLIC_IP:-}"
  [ -n "$IP" ] || IP="$(curl -fsS --max-time 10 https://api.ipify.org || true)"
  [ -n "$IP" ] || IP="$(curl -fsS --max-time 10 https://ifconfig.me || true)"
  echo "$IP" | grep -Eq '^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$' || die "공인 IP를 알아내지 못했습니다. PUBLIC_IP=공인IP 를 앞에 붙여 다시 실행해 주세요."
  HOST="${IP//./-}.sslip.io"
else
  HOST="$DOMAIN"
fi
echo "서버 주소: https://$HOST/mcp"

# .env — 없을 때만 만든다(법제처 키는 사용자가 직접 넣는다, docs/원격서버_네이버클라우드.md 6단계)
ENV_FILE="$APP/.env"
if [ ! -f "$ENV_FILE" ]; then
  cat > "$ENV_FILE" <<EOF
# 법제처 OPEN API 인증키(OC). open.law.go.kr에 이 서버 IP를 등록한 뒤 넣는다
LAW_OC=
# 내려받기 주소 앞부분
MCP_PUBLIC_URL=https://$HOST
# 요청 제한(IP마다): 분당, 하루 — 커넥터 요청은 Claude·ChatGPT 회사 서버 주소에서 오므로 넉넉히
MCP_RATE_MINUTE=600
MCP_RATE_DAY=30000
# 법제처 조회 하루 상한(키마다)
LAW_DAILY_MAX=3000
EOF
else
  # 주소가 바뀌었으면(도메인 연결) 내려받기 주소만 맞춘다
  if grep -q '^MCP_PUBLIC_URL=' "$ENV_FILE"; then
    sed -i "s#^MCP_PUBLIC_URL=.*#MCP_PUBLIC_URL=https://$HOST#" "$ENV_FILE"
  else
    echo "MCP_PUBLIC_URL=https://$HOST" >> "$ENV_FILE"
  fi
  # 예전 기본값(분당 60, 하루 2000)이면 넉넉한 값으로 올린다 — 여러 사람이 AI 회사 주소 하나를 나눠 쓰기 때문
  sed -i -e 's/^MCP_RATE_MINUTE=60$/MCP_RATE_MINUTE=600/' -e 's/^MCP_RATE_DAY=2000$/MCP_RATE_DAY=30000/' "$ENV_FILE"
fi
chown "$SVC_USER:$SVC_USER" "$ENV_FILE"
chmod 0600 "$ENV_FILE"

say "7/8 서비스 등록과 HTTPS(Caddy)"
install -m 0644 "$APP/scripts/deploy/ncp/$SERVICE.service" "/etc/systemd/system/$SERVICE.service"
systemctl daemon-reload
systemctl enable "$SERVICE"
systemctl restart "$SERVICE"
# 1분마다 살아 있는지 확인하고, 먹통이면 다시 켠다
install -m 0644 "$APP/scripts/deploy/ncp/$SERVICE-health.service" "/etc/systemd/system/$SERVICE-health.service"
install -m 0644 "$APP/scripts/deploy/ncp/$SERVICE-health.timer" "/etc/systemd/system/$SERVICE-health.timer"
systemctl daemon-reload
systemctl enable --now "$SERVICE-health.timer"

if ! command -v caddy >/dev/null; then
  curl -fsSL https://dl.cloudsmith.io/public/caddy/stable/gpg.key | gpg --dearmor --yes -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -fsSL https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt > /etc/apt/sources.list.d/caddy-stable.list
  apt-get update -y
  apt-get install -y caddy
fi
sed "s#__HOST__#$HOST#g" "$APP/scripts/deploy/ncp/Caddyfile" > /etc/caddy/Caddyfile
caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
systemctl enable caddy
systemctl restart caddy

say "8/8 방화벽(22·80·443만)"
ufw default deny incoming
ufw default allow outgoing
ufw allow 22/tcp
ufw allow 80/tcp
ufw allow 443/tcp
ufw --force enable
ufw status

say "확인"
ok=""
for _ in $(seq 1 20); do
  if curl -fsS --max-time 3 http://127.0.0.1:8787/health >/dev/null 2>&1; then ok=1; break; fi
  sleep 1
done
[ -n "$ok" ] || die "서비스가 뜨지 않았습니다. journalctl -u $SERVICE -n 50 으로 까닭을 보세요."
curl -fsS http://127.0.0.1:8787/health; echo

cat <<EOF

다 됐습니다.
  커넥터 주소: https://$HOST/mcp
  (인증서는 처음 접속 때 받습니다. 1~2분 뒤에 연결해 보세요.)
다음 할 일:
  1) open.law.go.kr에 이 서버의 공인 IP 등록
  2) sudo nano $ENV_FILE 에서 LAW_OC= 뒤에 법제처 키를 넣고 저장
  3) sudo systemctl restart $SERVICE
EOF
