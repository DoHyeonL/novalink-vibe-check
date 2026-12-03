#!/usr/bin/env bash
# 화면(site/)만 자사 서버(novalink-server)의 Apache 에 올려요. 진단 서버(Node)는 켜지 않아요 → 서버 메모리를 거의 안 씀.
# 해커톤(one.novalink.co.kr)과 같은 방식: 사이트별 Apache 설정 파일 + Let's Encrypt 인증서.
#
#   bash deploy/deploy-site.sh <도메인>            # 실제로 올림 (처음이면 Apache 설정·인증서까지)
#   bash deploy/deploy-site.sh <도메인> --dry-run  # 빌드·설정 파일만 만들어 보여 주고 서버는 안 건드림
#
# 하는 일
#  1) 이 PC에서 빌드 (SITE_URL=https://도메인 → canonical·og·sitemap 켜짐). 서버에서는 빌드하지 않음(메모리 작음)
#  2) /var/www/vibe-check/releases/<시각>/ 에 풀고 current 링크를 바꿈 → 문제 있으면 이전 폴더로 링크만 되돌리면 끝
#  3) Apache 설정(deploy/apache-site.conf)을 도메인·CSP 해시로 채워 넣고, 설정 검사(configtest) 통과할 때만 graceful 재적용
#     (graceful = 지금 연결을 끊지 않고 새 설정을 읽음 → 같은 서버의 다른 사이트에 영향 없음)
#  4) 인증서가 없으면 certbot 으로 발급(HTTP→HTTPS 자동 이동)
#  5) 예전 버전 폴더는 최근 3개만 남김
# 전제: 가비아에 <도메인> A 레코드 → 1.234.23.6 이 먼저 연결돼 있어야 인증서가 나와요.
set -euo pipefail

DOMAIN="${1:-}"; MODE="${2:-}"
[[ "$DOMAIN" =~ ^[a-z0-9-]+(\.[a-z0-9-]+)+$ ]] || { echo "사용법: bash deploy/deploy-site.sh <도메인> [--dry-run]"; exit 1; }
HOST=novalink-server
ROOT=/var/www/vibe-check
CONF=/etc/apache2/sites-available/$DOMAIN.conf
HERE="$(cd "$(dirname "$0")" && pwd)"
STAMP=$(date +%Y%m%d-%H%M%S)
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT

echo "▶ 1. 빌드 (SITE_URL=https://$DOMAIN)"
( cd "$HERE/../site" && SITE_URL="https://$DOMAIN" npm run build --silent )
DIST="$HERE/../site/dist"

# index.html 머리의 인라인 스크립트만 해시로 허용 (서버 app.ts 의 CSP 와 같은 규칙)
HASHES=$(node -e '
const h=require("fs").readFileSync(process.argv[1],"utf8"),c=require("crypto");
console.log([...h.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>"\x27sha256-"+c.createHash("sha256").update(m[1]).digest("base64")+"\x27").join(" "))' "$DIST/index.html")
sed -e "s#__DOMAIN__#$DOMAIN#g" -e "s#__ROOT__#$ROOT#g" -e "s#__SCRIPT_HASHES__#$HASHES#g" "$HERE/apache-site.conf" > "$TMP/site.conf"
tar -C "$DIST" -czf "$TMP/dist.tgz" .
echo "  화면 $(du -sh "$DIST" | cut -f1), 압축 $(du -h "$TMP/dist.tgz" | cut -f1)"

if [[ "$MODE" == "--dry-run" ]]; then
  echo "▶ (dry-run) 서버에 넣을 Apache 설정:"; cat "$TMP/site.conf"; exit 0
fi

echo "▶ 2. 서버로 복사"
scp -q "$TMP/dist.tgz" "$HOST:/tmp/vibe-check-$STAMP.tgz"
scp -q "$TMP/site.conf" "$HOST:/tmp/vibe-check-$STAMP.conf"

echo "▶ 3~5. 서버에서 풀기·설정·인증서"
ssh "$HOST" bash -s -- "$DOMAIN" "$ROOT" "$CONF" "$STAMP" <<'REMOTE'
set -euo pipefail
DOMAIN=$1; ROOT=$2; CONF=$3; STAMP=$4
REL=$ROOT/releases/$STAMP
mkdir -p "$REL"
tar -xzf "/tmp/vibe-check-$STAMP.tgz" -C "$REL"
chmod -R a+rX "$REL"
ln -sfn "$REL" "$ROOT/current.new" && mv -Tf "$ROOT/current.new" "$ROOT/current"
rm -f "/tmp/vibe-check-$STAMP.tgz"

# 설정: 처음이면 새로 넣고 켬. 이미 있으면 CSP 해시가 바뀐 경우에만 바꿈(인증서 줄은 certbot 이 따로 관리하는 -le-ssl.conf 에 있음)
NEWCONF=/tmp/vibe-check-$STAMP.conf
changed=0
if [[ ! -f "$CONF" ]] || ! cmp -s "$NEWCONF" "$CONF"; then
  [[ -f "$CONF" ]] && cp "$CONF" "$CONF.bak-$STAMP"
  cp "$NEWCONF" "$CONF"; changed=1
fi
SSLCONF=${CONF%.conf}-le-ssl.conf
if [[ -f "$SSLCONF" && $changed == 1 ]]; then
  # HTTPS 쪽 설정에도 같은 CSP 줄을 맞춤
  CSP=$(grep -m1 'Content-Security-Policy' "$CONF")
  cp "$SSLCONF" "$SSLCONF.bak-$STAMP"
  grep -v 'Content-Security-Policy' "$SSLCONF.bak-$STAMP" | awk -v l="$CSP" '{print} /DocumentRoot/{print l}' > "$SSLCONF"
fi
rm -f "$NEWCONF"
a2ensite -q "$(basename "$CONF")" >/dev/null
if ! apache2ctl configtest 2>/dev/null; then
  echo "✗ Apache 설정 검사 실패 → 되돌림 (다른 사이트 영향 없음)"
  [[ -f "$CONF.bak-$STAMP" ]] && mv "$CONF.bak-$STAMP" "$CONF" || { a2dissite -q "$(basename "$CONF")"; rm -f "$CONF"; }
  [[ -f "$SSLCONF.bak-$STAMP" ]] && mv "$SSLCONF.bak-$STAMP" "$SSLCONF"
  apache2ctl configtest; exit 1
fi
systemctl reload apache2   # graceful: 연결을 끊지 않음

if [[ ! -d "/etc/letsencrypt/live/$DOMAIN" ]]; then
  echo "  인증서 발급 (certbot)"
  certbot --apache -d "$DOMAIN" --non-interactive --redirect
fi

# 예전 버전은 최근 3개만
ls -1dt "$ROOT"/releases/* | tail -n +4 | xargs -r rm -rf
echo "✓ 올림: $REL"
REMOTE

echo "▶ 확인"
curl -sS -o /dev/null -w "  https://$DOMAIN/ → %{http_code}\n" "https://$DOMAIN/" || true
echo "되돌리기: ssh $HOST 'ls -1dt $ROOT/releases/*' 로 이전 폴더 확인 → ln -sfn <이전 폴더> $ROOT/current"
