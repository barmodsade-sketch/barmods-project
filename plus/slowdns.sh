#!/usr/bin/env bash
# =====================================================================
# PLUS ADDON: SLOWDNS / DNSTT (HTTP Custom & 1ftTunnel)
#   slowdns.sh <install [ns] [dns]|uninstall|status|restart|change-ns <ns>|change-dns <dns>|regen-key|info>
# =====================================================================
set -euo pipefail

if [[ -r "${TUNNEL_LIB:-/usr/local/lib/tunnel-lib}" ]]; then
    # shellcheck disable=SC1090
    source "${TUNNEL_LIB:-/usr/local/lib/tunnel-lib}"
fi

BIN_PATH="${SLOWDNS_BIN:-/usr/local/bin/dnstt-server}"
CONF_DIR="${SLOWDNS_CONF_DIR:-/etc/slowdns}"
CONF_FILE="${CONF_DIR}/slowdns.conf"
PRIV_KEY="${CONF_DIR}/server.key"
PUB_KEY="${CONF_DIR}/server.pub"
UNIT_FILE="/etc/systemd/system/slowdns.service"
SLOWDNS_CONF_ALLOWED_KEYS='^(SLOWDNS_NS|SLOWDNS_DNS|SLOWDNS_PORT|SLOWDNS_MTU|SLOWDNS_TARGET)$'

SLOWDNS_NS=""
SLOWDNS_DNS="1.1.1.1"
SLOWDNS_PORT="5300"
SLOWDNS_MTU="512"
SLOWDNS_TARGET="127.0.0.1:22"

if ! declare -F safe_load_conf >/dev/null 2>&1; then
    safe_load_conf() {
        local file="${1:-}" allowed="${2:-}" line key val len i ch next out closed
        [[ -f "$file" && -r "$file" ]] || return 1
        while IFS= read -r line || [[ -n "$line" ]]; do
            line="${line%$'\r'}"
            line="${line#"${line%%[![:space:]]*}"}"
            [[ -z "$line" || "${line:0:1}" == "#" ]] && continue
            if [[ "$line" == export[[:space:]]* ]]; then
                line="${line#export}"
                line="${line#"${line%%[![:space:]]*}"}"
            fi
            [[ "$line" == *=* ]] || continue
            key="${line%%=*}"
            val="${line#*=}"
            key="${key%"${key##*[![:space:]]}"}"
            [[ "$key" =~ ^[A-Za-z_][A-Za-z0-9_]*$ ]] || continue
            if [[ -n "$allowed" ]] && [[ ! "$key" =~ $allowed ]]; then
                continue
            fi
            val="${val#"${val%%[![:space:]]*}"}"
            val="${val%"${val##*[![:space:]]}"}"
            len=${#val}
            if (( len >= 2 )) && [[ "${val:0:1}" == '"' ]]; then
                out=""
                closed=0
                for (( i=1; i<len; i++ )); do
                    ch="${val:i:1}"
                    if [[ "$ch" == '\' && $((i + 1)) -lt $len ]]; then
                        next="${val:i+1:1}"
                        case "$next" in
                            '"'|'\'|'$'|'`') out+="$next"; i=$((i + 1)) ;;
                            *) out+="$ch" ;;
                        esac
                    elif [[ "$ch" == '"' ]]; then
                        closed=1
                        break
                    else
                        out+="$ch"
                    fi
                done
                [[ "$closed" -eq 1 ]] || continue
                val="$out"
            elif (( len >= 2 )) && [[ "${val:0:1}" == "'" ]]; then
                out=""
                closed=0
                for (( i=1; i<len; i++ )); do
                    ch="${val:i:1}"
                    if [[ "$ch" == "'" ]]; then
                        closed=1
                        break
                    fi
                    out+="$ch"
                done
                [[ "$closed" -eq 1 ]] || continue
                val="$out"
            else
                if [[ "$val" =~ ^(.*[^[:space:]])[[:space:]]+#.*$ ]]; then
                    val="${BASH_REMATCH[1]}"
                elif [[ "${val:0:1}" == "#" ]]; then
                    val=""
                fi
            fi
            printf -v "$key" '%s' "$val"
        done < "$file"
        return 0
    }
fi

if ! declare -F conf_escape >/dev/null 2>&1; then
    conf_escape() {
        local s="${1:-}"
        s="${s//$'\r'/}"
        s="${s//$'\n'/}"
        s="${s//\\/\\\\}"
        s="${s//\"/\\\"}"
        s="${s//\$/\\\$}"
        s="${s//\`/\\\`}"
        printf '%s' "$s"
    }
fi

load_conf() {
    SLOWDNS_NS=""
    SLOWDNS_DNS="1.1.1.1"
    SLOWDNS_PORT="5300"
    SLOWDNS_MTU="512"
    SLOWDNS_TARGET="127.0.0.1:22"
    if [[ -f "$CONF_FILE" ]]; then
        safe_load_conf "$CONF_FILE" "$SLOWDNS_CONF_ALLOWED_KEYS" || true
    fi
    SLOWDNS_DNS="${SLOWDNS_DNS:-1.1.1.1}"
    SLOWDNS_PORT="${SLOWDNS_PORT:-5300}"
    SLOWDNS_MTU="${SLOWDNS_MTU:-512}"
    SLOWDNS_TARGET="${SLOWDNS_TARGET:-127.0.0.1:22}"
}

save_conf() {
    mkdir -p "$CONF_DIR"
    local tmp
    tmp=$(mktemp "${CONF_DIR}/.slowdns.conf.XXXXXX") || return 1
    cat <<EOF > "$tmp"
SLOWDNS_NS="$(conf_escape "${SLOWDNS_NS:-}")"
SLOWDNS_DNS="$(conf_escape "${SLOWDNS_DNS:-1.1.1.1}")"
SLOWDNS_PORT="$(conf_escape "${SLOWDNS_PORT:-5300}")"
SLOWDNS_MTU="$(conf_escape "${SLOWDNS_MTU:-512}")"
SLOWDNS_TARGET="$(conf_escape "${SLOWDNS_TARGET:-127.0.0.1:22}")"
EOF
    chmod 644 "$tmp"
    if ! mv -f "$tmp" "$CONF_FILE"; then
        rm -f "$tmp"
        return 1
    fi
}

is_installed() {
    [[ -x "$BIN_PATH" && -f "$UNIT_FILE" && -f "$CONF_FILE" && -f "$PUB_KEY" ]]
}

get_iface() {
    local iface
    iface="${DEFAULT_IFACE:-$(ip route show default 2>/dev/null | awk '{print $5}' | head -n1 || true)}"
    [[ -z "$iface" ]] && iface="eth0"
    printf '%s' "$iface"
}

is_valid_fqdn() {
    local h="$1"
    [[ -n "$h" && ${#h} -le 253 && "$h" != -* && "$h" =~ ^[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(\.[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$ ]]
}

cleanup_iptables() {
    command -v iptables >/dev/null 2>&1 || return 0
    local iface port
    iface=$(get_iface)
    port="${SLOWDNS_PORT:-5300}"
    while iptables -t nat -C PREROUTING -i "$iface" -p udp --dport 53 -j TUNNEL_SLOWDNS 2>/dev/null; do
        iptables -t nat -D PREROUTING -i "$iface" -p udp --dport 53 -j TUNNEL_SLOWDNS 2>/dev/null || break
    done
    while iptables -t nat -C PREROUTING -p udp --dport 53 -j TUNNEL_SLOWDNS 2>/dev/null; do
        iptables -t nat -D PREROUTING -p udp --dport 53 -j TUNNEL_SLOWDNS 2>/dev/null || break
    done
    if iptables -t nat -L TUNNEL_SLOWDNS -n >/dev/null 2>&1; then
        iptables -t nat -F TUNNEL_SLOWDNS 2>/dev/null || true
        iptables -t nat -X TUNNEL_SLOWDNS 2>/dev/null || true
    fi
    while iptables -C INPUT -p udp --dport 53 -j ACCEPT 2>/dev/null; do
        iptables -D INPUT -p udp --dport 53 -j ACCEPT 2>/dev/null || break
    done
    while iptables -C INPUT -p udp --dport "$port" -j ACCEPT 2>/dev/null; do
        iptables -D INPUT -p udp --dport "$port" -j ACCEPT 2>/dev/null || break
    done
    netfilter-persistent save >/dev/null 2>&1 || true
}

apply_iptables() {
    command -v iptables >/dev/null 2>&1 || return 0
    local iface port
    iface=$(get_iface)
    port="${SLOWDNS_PORT:-5300}"
    iptables -t nat -N TUNNEL_SLOWDNS 2>/dev/null || true
    iptables -t nat -F TUNNEL_SLOWDNS
    iptables -t nat -A TUNNEL_SLOWDNS -p udp --dport 53 -j REDIRECT --to-ports "$port"
    if ! iptables -t nat -C PREROUTING -i "$iface" -p udp --dport 53 -j TUNNEL_SLOWDNS 2>/dev/null; then
        iptables -t nat -I PREROUTING 1 -i "$iface" -p udp --dport 53 -j TUNNEL_SLOWDNS
    fi
    iptables -C INPUT -p udp --dport 53 -j ACCEPT 2>/dev/null || iptables -I INPUT -p udp --dport 53 -j ACCEPT 2>/dev/null || true
    iptables -C INPUT -p udp --dport "$port" -j ACCEPT 2>/dev/null || iptables -I INPUT -p udp --dport "$port" -j ACCEPT 2>/dev/null || true
    netfilter-persistent save >/dev/null 2>&1 || true
}

write_unit() {
    cat <<EOF > "$UNIT_FILE"
[Unit]
Description=SlowDNS DNSTT Server (HTTP Custom & 1ftTunnel)
After=network.target ssh.service

[Service]
User=nobody
Group=nogroup
Type=simple
ExecStart=${BIN_PATH} -udp :${SLOWDNS_PORT} -mtu ${SLOWDNS_MTU} -privkey-file ${PRIV_KEY} ${SLOWDNS_NS} ${SLOWDNS_TARGET}
WorkingDirectory=${CONF_DIR}
Restart=always
RestartSec=2s
LimitNOFILE=65535

[Install]
WantedBy=multi-user.target
EOF
    chmod 644 "$UNIT_FILE"
}

download_binary() {
    [[ -x "$BIN_PATH" ]] && return 0
    local arch="" tmp_bin downloaded=0 url
    local -a urls=()
    case "$(uname -m)" in
        x86_64|amd64)  arch="amd64" ;;
        aarch64|arm64) arch="arm64" ;;
        *)
            echo "[-] Arsitektur $(uname -m) tidak didukung untuk SlowDNS (dnstt-server)."
            return 1
            ;;
    esac

    tmp_bin=$(mktemp "${TMPDIR:-/tmp}/dnstt-server.XXXXXX")
    if [[ "$arch" == "amd64" ]]; then
        urls=(
            "https://dnstt.network/dnstt-server-linux-amd64"
            "https://raw.githubusercontent.com/bugfloyd/dnstt-deploy/main/bin/dnstt-server-linux-amd64"
        )
    else
        urls=(
            "https://dnstt.network/dnstt-server-linux-arm64"
            "https://raw.githubusercontent.com/bugfloyd/dnstt-deploy/main/bin/dnstt-server-linux-arm64"
        )
    fi

    for url in "${urls[@]}"; do
        if curl -fsSL --max-time 30 "$url" -o "$tmp_bin" 2>/dev/null; then
            if [[ -s "$tmp_bin" && "$(od -An -tx1 -N4 "$tmp_bin" 2>/dev/null | tr -d ' \n')" == "7f454c46" ]]; then
                mv "$tmp_bin" "$BIN_PATH"
                chmod 755 "$BIN_PATH"
                downloaded=1
                break
            fi
        fi
    done
    rm -f "$tmp_bin"

    if [[ "$downloaded" -ne 1 ]]; then
        echo "[-] Gagal mengunduh binary dnstt-server (${arch}). Cek koneksi internet."
        return 1
    fi
}

gen_keys() {
    mkdir -p "$CONF_DIR"
    chmod 755 "$CONF_DIR"
    local tmpd tmp_priv tmp_pub
    tmpd=$(mktemp -d "${CONF_DIR}/.keygen.XXXXXX")
    chmod 700 "$tmpd"
    tmp_priv="${tmpd}/server.key"
    tmp_pub="${tmpd}/server.pub"
    if ! ( umask 077; "$BIN_PATH" -gen-key -privkey-file "$tmp_priv" -pubkey-file "$tmp_pub" >/dev/null ); then
        rm -rf -- "$tmpd"
        echo "[-] Gagal generate pasangan kunci SlowDNS (dnstt-server -gen-key)."
        return 1
    fi
    if [[ ! -s "$tmp_priv" || ! -s "$tmp_pub" ]]; then
        rm -rf -- "$tmpd"
        echo "[-] File kunci SlowDNS kosong setelah generate."
        return 1
    fi
    chown nobody:nogroup "$tmp_priv" 2>/dev/null || true
    chmod 600 "$tmp_priv"
    chmod 644 "$tmp_pub"
    mv -f "$tmp_priv" "$PRIV_KEY"
    mv -f "$tmp_pub" "$PUB_KEY"
    rm -rf -- "$tmpd"
}

cmd_ensure_key() {
    load_conf
    [[ -x "$BIN_PATH" && -f "$CONF_FILE" ]] || return 1
    if [[ ! -s "$PRIV_KEY" || ! -s "$PUB_KEY" ]]; then
        gen_keys
        systemctl restart slowdns >/dev/null 2>&1 || true
    fi
}

cmd_install() {
    load_conf
    local ns="${1:-$SLOWDNS_NS}" dns="${2:-$SLOWDNS_DNS}"
    ns="${ns#"${ns%%[![:space:]]*}"}"
    ns="${ns%"${ns##*[![:space:]]}"}"
    dns="${dns#"${dns%%[![:space:]]*}"}"
    dns="${dns%"${dns##*[![:space:]]}"}"
    if ! is_valid_fqdn "$ns"; then
        echo "[-] NS Domain tidak valid (contoh: ns.domainanda.com)."
        return 1
    fi
    [[ -z "$dns" ]] && dns="1.1.1.1"
    if [[ "$dns" == -* || ! "$dns" =~ ^[a-zA-Z0-9.:-]+$ ]]; then
        echo "[-] DNS Resolver tidak valid (contoh: 1.1.1.1)."
        return 1
    fi

    echo "[*] Menginstall SlowDNS / DNSTT (HTTP Custom & 1ftTunnel)..."
    download_binary

    SLOWDNS_NS="$ns"
    SLOWDNS_DNS="$dns"
    mkdir -p "$CONF_DIR"
    chmod 755 "$CONF_DIR"
    if [[ ! -s "$PRIV_KEY" || ! -s "$PUB_KEY" ]]; then
        echo "[*] Membuat pasangan kunci Curve25519 (PubKey & PrivKey)..."
        gen_keys
    else
        chown nobody:nogroup "$PRIV_KEY" 2>/dev/null || true
        chmod 600 "$PRIV_KEY"
    fi
    save_conf
    write_unit
    apply_iptables

    systemctl daemon-reload
    (systemctl enable slowdns && systemctl restart slowdns) >/dev/null 2>&1 || true

    if systemctl is-active slowdns >/dev/null 2>&1; then
        echo "[+] SlowDNS (DNSTT) berhasil diinstall & aktif!"
        echo "    NS Domain : ${SLOWDNS_NS}"
        echo "    PubKey    : $(cat "$PUB_KEY" 2>/dev/null || echo '-')"
        echo "    DNS       : ${SLOWDNS_DNS}"
        echo "    Port      : 53/UDP -> ${SLOWDNS_PORT}/UDP (SSH :22)"
    else
        echo "[!] SlowDNS terpasang namun service belum aktif. Cek: systemctl status slowdns"
    fi
}

cmd_uninstall() {
    echo "[*] Menghapus SlowDNS / DNSTT..."
    load_conf
    systemctl stop slowdns >/dev/null 2>&1 || true
    systemctl disable slowdns >/dev/null 2>&1 || true
    rm -f "$UNIT_FILE" "$BIN_PATH"
    rm -rf "$CONF_DIR"
    cleanup_iptables
    systemctl daemon-reload 2>/dev/null || true
    systemctl reset-failed slowdns >/dev/null 2>&1 || true
    echo "[+] SlowDNS (DNSTT) berhasil di-uninstall."
}

cmd_change_ns() {
    load_conf
    local ns="${1:-}"
    ns="${ns#"${ns%%[![:space:]]*}"}"
    ns="${ns%"${ns##*[![:space:]]}"}"
    if ! is_valid_fqdn "$ns"; then
        echo "[-] NS Domain tidak valid."
        return 1
    fi
    if ! is_installed; then
        echo "[-] SlowDNS belum terinstall."
        return 1
    fi
    SLOWDNS_NS="$ns"
    save_conf
    write_unit
    systemctl daemon-reload
    systemctl restart slowdns
    echo "[+] NS Domain diubah ke: ${SLOWDNS_NS}"
}

cmd_change_dns() {
    load_conf
    local dns="${1:-}"
    dns="${dns#"${dns%%[![:space:]]*}"}"
    dns="${dns%"${dns##*[![:space:]]}"}"
    if [[ -z "$dns" || "$dns" == -* || ! "$dns" =~ ^[a-zA-Z0-9.:-]+$ ]]; then
        echo "[-] DNS tidak valid."
        return 1
    fi
    if ! is_installed; then
        echo "[-] SlowDNS belum terinstall."
        return 1
    fi
    SLOWDNS_DNS="$dns"
    save_conf
    echo "[+] DNS Resolver info diubah ke: ${SLOWDNS_DNS}"
}

cmd_regen_key() {
    load_conf
    if ! is_installed; then
        echo "[-] SlowDNS belum terinstall."
        return 1
    fi
    gen_keys
    systemctl restart slowdns
    echo "[+] PubKey baru berhasil dibuat:"
    echo "    PubKey : $(cat "$PUB_KEY" 2>/dev/null || echo '-')"
}

cmd_restart() {
    load_conf
    if ! is_installed; then
        echo "[-] SlowDNS belum terinstall."
        return 1
    fi
    apply_iptables
    systemctl restart slowdns
    echo "[+] SlowDNS direstart."
}

cmd_status() {
    if ! is_installed; then
        echo "NOT_INSTALLED"
        return 1
    fi
    if systemctl is-active slowdns >/dev/null 2>&1; then
        echo "ACTIVE"
        return 0
    fi
    echo "INACTIVE"
    return 2
}

cmd_info() {
    load_conf
    local st pub="-"
    st=$(cmd_status || true)
    [[ -f "$PUB_KEY" ]] && pub=$(tr -d '\r\n' < "$PUB_KEY" 2>/dev/null || echo "-")
    echo "Service   : SlowDNS / DNSTT (HTTP Custom & 1ftTunnel)"
    echo "Status    : ${st}"
    echo "NS Domain : ${SLOWDNS_NS:-belum diatur}"
    echo "PubKey    : ${pub}"
    echo "DNS       : ${SLOWDNS_DNS}"
    echo "Port      : 53/UDP -> ${SLOWDNS_PORT}/UDP"
}

case "${1:-status}" in
    install)    cmd_install "${2:-}" "${3:-}" ;;
    uninstall)  cmd_uninstall ;;
    change-ns)  cmd_change_ns "${2:-}" ;;
    change-dns) cmd_change_dns "${2:-}" ;;
    regen-key)  cmd_regen_key ;;
    ensure-key) cmd_ensure_key ;;
    restart)    cmd_restart ;;
    status)     cmd_status ;;
    info)       cmd_info ;;
    *)
        echo "Usage: $(basename "$0") <install [ns] [dns]|uninstall|change-ns <ns>|change-dns <dns>|regen-key|ensure-key|restart|status|info>"
        exit 1
        ;;
esac
