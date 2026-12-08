#!/usr/bin/env bash
set -euo pipefail

REPO_DIR="${REPO_DIR:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}"
CONF_DIR="${TUNNEL_CONF_DIR:-/etc/tunnel}"
BOT_DIR="${TUNNEL_BOT_DIR:-/usr/local/lib/tunnel-bot}"
BOT_DATA_DIR="${TUNNEL_BOT_DATA_DIR:-${CONF_DIR}/bot-data}"
BOT_LOG="${TUNNEL_BOT_LOG:-/var/log/tunnel-bot.log}"

WITH_RUNTIME=0
for arg in "$@"; do
    case "$arg" in
        --with-runtime) WITH_RUNTIME=1 ;;
    esac
done

install -d -m 755 "$BOT_DIR" "${BOT_DIR}/lib"

if [[ -f "${REPO_DIR}/bot/index.js" ]]; then
    install -m 644 "${REPO_DIR}/bot/index.js" "${BOT_DIR}/index.js"
fi
if [[ -f "${REPO_DIR}/bot/package.json" ]]; then
    install -m 644 "${REPO_DIR}/bot/package.json" "${BOT_DIR}/package.json"
fi
if [[ -d "${REPO_DIR}/bot/lib" ]]; then
    for js_file in "${REPO_DIR}/bot/lib/"*.js; do
        [[ -f "$js_file" ]] || continue
        install -m 644 "$js_file" "${BOT_DIR}/lib/$(basename "$js_file")"
    done
fi

install -m 755 "${REPO_DIR}/bot/tunnel-bot" /usr/local/bin/tunnel-bot
install -m 644 "${REPO_DIR}/bot/tunnel-bot.service" /etc/systemd/system/tunnel-bot.service
install -m 755 "${REPO_DIR}/menu/bot-mgr" /usr/local/bin/bot-mgr

install -d -m 755 "$CONF_DIR"
install -d -m 700 "$BOT_DATA_DIR"
chmod 700 "$BOT_DATA_DIR"

mkdir -p "$(dirname "$BOT_LOG")"
if [[ ! -e "$BOT_LOG" ]]; then
    ( umask 027; : > "$BOT_LOG" )
fi
chmod 640 "$BOT_LOG"

if [[ "$WITH_RUNTIME" -eq 1 ]]; then
    /usr/local/bin/bot-mgr install-runtime
fi

if command -v systemctl >/dev/null 2>&1; then
    systemctl daemon-reload
    if systemctl is-active --quiet tunnel-bot 2>/dev/null; then
        systemctl restart tunnel-bot >/dev/null 2>&1 || true
    fi
fi

echo "[+] Bot Telegram Manager terpasang (kelola via menu -> [05] Bot Telegram atau 'bot-mgr')."
