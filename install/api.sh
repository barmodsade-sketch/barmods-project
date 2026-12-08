#!/usr/bin/env bash
set -euo pipefail

REPO_DIR="${REPO_DIR:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}"
CONF_DIR="${TUNNEL_CONF_DIR:-/etc/tunnel}"
API_ENV="${CONF_DIR}/api.env"
API_LOG="${TUNNEL_API_LOG:-/var/log/tunnel-api.log}"

gen_random_hex24() {
    local hex=""
    if command -v openssl >/dev/null 2>&1; then
        hex=$(openssl rand -hex 24 2>/dev/null || true)
    fi
    if [[ ! "$hex" =~ ^[0-9a-fA-F]{48}$ && -r /dev/urandom ]] && command -v od >/dev/null 2>&1; then
        hex=$(od -An -tx1 -N 24 /dev/urandom 2>/dev/null | tr -d ' \n' || true)
    fi
    if [[ ! "$hex" =~ ^[0-9a-fA-F]{48}$ ]]; then
        echo "[-] Failed to generate cryptographic API key" >&2
        return 1
    fi
    printf '%s' "${hex,,}"
}

install -m 755 "${REPO_DIR}/api/tunnel-api" /usr/local/bin/tunnel-api
install -m 755 "${REPO_DIR}/api/tunnel-api-handler" /usr/local/bin/tunnel-api-handler
install -m 644 "${REPO_DIR}/api/tunnel-api.service" /etc/systemd/system/tunnel-api.service
install -m 755 "${REPO_DIR}/menu/api-mgr" /usr/local/bin/api-mgr
if [[ -f "${REPO_DIR}/menu/vps-mgr" ]]; then
    install -m 755 "${REPO_DIR}/menu/vps-mgr" /usr/local/bin/vps-mgr
fi

install -d -m 755 "$CONF_DIR"

if [[ ! -f "$API_ENV" ]]; then
    (
        umask 077
        key_hex=$(gen_random_hex24)
        tmp_env=$(mktemp "${CONF_DIR}/.api.env.XXXXXX")
        trap 'rm -f "${tmp_env:-}"' EXIT
        cat > "$tmp_env" <<EOF
API_ENABLED="1"
API_KEY="db_${key_hex}"
API_PORT="10080"
API_ALLOW_IPS=""
API_CORS_ORIGINS="*"
API_MAX_CHILDREN="32"
EOF
        chmod 600 "$tmp_env"
        mv -f "$tmp_env" "$API_ENV"
        trap - EXIT
    )
    echo "[+] Created ${API_ENV} with generated API key (mode 600; view via 'api-mgr')."
else
    chmod 600 "$API_ENV" 2>/dev/null || true
    echo "[+] Preserved existing ${API_ENV}."
fi

mkdir -p "$(dirname "$API_LOG")"
if [[ ! -e "$API_LOG" ]]; then
    ( umask 027; : > "$API_LOG" )
fi
chmod 640 "$API_LOG"

if command -v systemctl >/dev/null 2>&1; then
    systemctl daemon-reload
    systemctl enable tunnel-api >/dev/null 2>&1 || true
    systemctl restart tunnel-api >/dev/null 2>&1 || true
fi
