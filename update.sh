#!/usr/bin/env bash
# =====================================================================
# UPDATE — perbarui menu/manager TANPA install ulang (akun & config aman)
#   bash update.sh            (VERBOSE=1 bash update.sh = output mentah)
# =====================================================================
set -euo pipefail
[[ $EUID -ne 0 ]] && echo "Wajib root!" && exit 1
D="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

export GREEN='\033[0;32m' CYAN='\033[0;36m' YELLOW='\033[0;33m' RED='\033[0;31m' NC='\033[0m'
export DEBIAN_FRONTEND=noninteractive
IS_TTY=0; [[ -t 1 ]] && IS_TTY=1
INSTALL_LOG="/var/log/tunnel-update.log"; : > "$INSTALL_LOG" 2>/dev/null || INSTALL_LOG="/tmp/tunnel-update.log"
TOTAL_STEPS=1
# shellcheck disable=SC1091
source "$D/install/ui.sh"
if [[ -f "$D/menu/tunnel-lib" ]]; then
    # shellcheck disable=SC1091
    source "$D/menu/tunnel-lib"
fi

# Verifikasi lisensi IP ke GitHub sebelum menjalankan update
_UPD_IP=""
if declare -F detect_public_ipv4 >/dev/null 2>&1; then
    _UPD_IP=$(detect_public_ipv4 || true)
else
    for _u_ep in https://api.ipify.org https://ipv4.icanhazip.com https://checkip.amazonaws.com https://ifconfig.me; do
        _u_cand=$(curl -fsS4 --connect-timeout 3 --max-time 5 "$_u_ep" 2>/dev/null | tr -d '\r\n[:space:]' || true)
        if valid_ipv4 "$_u_cand"; then _UPD_IP="$_u_cand"; break; fi
    done
    if [[ -z "$_UPD_IP" ]]; then
        _UPD_IP=$(ip -4 addr show scope global 2>/dev/null | awk '/inet /{print $2; exit}' | cut -d/ -f1 || true)
    fi
fi
if declare -F license_verify >/dev/null 2>&1 && [[ "${LICENSE_ENFORCE:-1}" != "0" ]]; then
    if ! license_verify "${_UPD_IP:-}" 1; then
        echo -e "${RED}[-] Update ditolak: lisensi IP (${_UPD_IP:-unknown}) berstatus ${LICENSE_STATUS}${LICENSE_EXP:+ (Exp: ${LICENSE_EXP})}.${NC}"
        echo -e "${CYAN}[*] Sumber lisensi: ${LICENSE_URL:-$DEFAULT_LICENSE_URL} (${LICENSE_SOURCE:-github}, ${LICENSE_ENTRY_COUNT:-0} IP terbaca)${NC}"
        echo -e "${YELLOW}[!] Daftarkan / perpanjang IP melalui Bot Telegram atau GitHub terlebih dahulu.${NC}"
        exit 1
    fi
fi

UPDATE_STATE_DIR=$(mktemp -d "${TMPDIR:-/tmp}/tun-upd-state.XXXXXX")
chmod 700 "$UPDATE_STATE_DIR"
trap 'rm -rf -- "${UPDATE_STATE_DIR:-}"' EXIT

_extract_nginx_domain() {
    local cfg="$1"
    awk '/^[[:space:]]*server_name[[:space:]]+/ {
        for (i=2; i<=NF; i++) {
            gsub(/;/, "", $i)
            if ($i != "" && $i != "_") { print $i; exit }
        }
    }' "$cfg" 2>/dev/null || true
}

_filter_ssh_algos() {
    local qtype="$1" list="$2" supported="" item out=""
    supported=$(ssh -Q "$qtype" 2>/dev/null || true)
    [[ -z "$supported" ]] && { printf '%s' "$list"; return 0; }
    local IFS=','
    for item in $list; do
        if grep -qx "$item" <<< "$supported"; then
            out+="${out:+,}${item}"
        fi
    done
    printf '%s' "$out"
}

# ---------------------------------------------------------------------
# STEP 2: Persiapan sistem & dependensi
# ---------------------------------------------------------------------
step_prepare() {
    # Self-heal darurat bila /var/log/syslog membengkak (>200MB) dan memenuhi disk
    if [[ -f /var/log/syslog ]]; then
        local _sys_sz
        _sys_sz=$(stat -c %s /var/log/syslog 2>/dev/null || echo 0)
        if [[ "$_sys_sz" =~ ^[0-9]+$ && "$_sys_sz" -gt 209715200 ]]; then
            truncate -s 0 /var/log/syslog 2>/dev/null || true
            systemctl restart rsyslog >/dev/null 2>&1 || true
            echo "[+] /var/log/syslog (>200MB) dikosongkan untuk memulihkan ruang disk."
        fi
    fi
    apt-get update -y >/dev/null 2>&1 || true
    apt-get install -y -o Dpkg::Options::=--force-confdef -o Dpkg::Options::=--force-confold \
        jq socat cron util-linux procps iproute2 iptables ethtool >/dev/null 2>&1 || true
    return 0
}

# ---------------------------------------------------------------------
# STEP 4: Perbarui menu, manager & service
# ---------------------------------------------------------------------
step_files() {
    local entry src dst mode n=0
    mkdir -p /usr/local/lib /usr/local/lib/tunnel-plus /usr/local/lib/tunnel-bot/lib /etc/tunnel /etc/tunnel/usage /etc/tunnel/bot-data /var/log/xray /var/www/backup
    chmod 711 /var/www/backup
    chmod 700 /etc/tunnel/bot-data
    for entry in "${FILE_MAP[@]}"; do
        IFS='|' read -r src dst mode <<< "$entry"
        src="$D/${src}"
        [[ -f "$src" ]] || continue
        if ! cmp -s "$src" "$dst" 2>/dev/null; then
            mkdir -p "$(dirname "$dst")"
            install -m "$mode" "$src" "$dst"
            n=$((n + 1))
            echo "[+] diperbarui: ${dst}"
            case "$dst" in
                /usr/local/bin/ssh-ws|/etc/systemd/system/ssh-ws.service)
                    : > "${UPDATE_STATE_DIR}/restart-ssh-ws" ;;
                /usr/local/bin/ovpn-ws|/etc/systemd/system/ovpn-ws.service)
                    : > "${UPDATE_STATE_DIR}/restart-ovpn-ws" ;;
                /usr/local/bin/ohp-handler)
                    : > "${UPDATE_STATE_DIR}/restart-ohp-ssh"
                    : > "${UPDATE_STATE_DIR}/restart-ohp-openvpn" ;;
                /etc/systemd/system/ohp-ssh.service)
                    : > "${UPDATE_STATE_DIR}/restart-ohp-ssh" ;;
                /etc/systemd/system/ohp-openvpn.service)
                    : > "${UPDATE_STATE_DIR}/restart-ohp-openvpn" ;;
                /usr/local/bin/tunnel-api|/usr/local/bin/tunnel-api-handler|/etc/systemd/system/tunnel-api.service)
                    : > "${UPDATE_STATE_DIR}/restart-tunnel-api" ;;
                /usr/local/bin/tunnel-bot|/etc/systemd/system/tunnel-bot.service|/usr/local/lib/tunnel-bot/*)
                    : > "${UPDATE_STATE_DIR}/restart-tunnel-bot" ;;
            esac
        fi
    done
    # Hapus modul osint-mgr lama bila masih terpasang dari versi sebelumnya
    if [[ -e /usr/local/bin/osint-mgr ]]; then
        rm -f /usr/local/bin/osint-mgr
        n=$((n + 1))
        echo "[+] dihapus modul lama: /usr/local/bin/osint-mgr"
    fi
    # Preserve custom banner if present; install default only when missing/empty
    if [[ ! -s /etc/issue.net && -f "$D/config/banner.txt" ]]; then
        install -m 644 "$D/config/banner.txt" /etc/issue.net
        n=$((n + 1))
        echo "[+] dipasang banner default: /etc/issue.net"
    fi
    echo "[+] ${n} file diperbarui ke versi $(cat "$D/versi" 2>/dev/null || echo ?)"
    return 0
}

# ---------------------------------------------------------------------
# STEP 5: Sinkron HAProxy & Nginx
# ---------------------------------------------------------------------
step_proxy() {
    # Tambahkan frontend OpenVPN SSL (:990) ke HAProxy bila belum ada
    local HAP_CFG=/etc/haproxy/haproxy.cfg hap_tmp
    if [[ -f "$HAP_CFG" ]] && ! grep -q 'ft_ovpn_ssl' "$HAP_CFG"; then
        cp -f "$HAP_CFG" "${HAP_CFG}.bak"
        hap_tmp=$(mktemp)
        cp -f "$HAP_CFG" "$hap_tmp"
        cat <<'HAPEOF' >> "$hap_tmp"

frontend ft_ovpn_ssl
    bind 0.0.0.0:990 ssl crt /etc/haproxy/hap.pem
    bind [::]:990 v6only ssl crt /etc/haproxy/hap.pem
    mode tcp
    default_backend bk_ovpn_tcp

backend bk_ovpn_tcp
    mode tcp
    server ovpn_tcp_local 127.0.0.1:1194
HAPEOF
        if [[ ! -f /proc/net/if_inet6 ]]; then
            sed -i '/^[[:space:]]*bind[[:space:]][[:space:]]*\[::\]:/d' "$hap_tmp"
        fi
        if haproxy -c -f "$hap_tmp" >/dev/null 2>&1; then
            safe_write_file "$HAP_CFG" "$hap_tmp" 644
            rm -f "$hap_tmp" "${HAP_CFG}.bak"
            systemctl reload haproxy 2>/dev/null || systemctl restart haproxy 2>/dev/null || true
            echo "[+] HAProxy diperbarui (OpenVPN SSL :990)."
        else
            rm -f "$hap_tmp"
            mv -f "${HAP_CFG}.bak" "$HAP_CFG"
            echo "[!] Gagal validasi HAProxy; config lama dipertahankan."
        fi
    fi

    # Perbarui Nginx tunneling untuk /ovpn, /ss-ws, /ss-grpc, /backup/, /api/v1/ tanpa menimpa domain custom
    local NGX_CFG=/etc/nginx/sites-available/tunneling BAK_LOC_CNT=0 API_LOC_CNT=0 CUR_DOMAIN NGX_ERR ngx_tmp
    if [[ -f "$NGX_CFG" ]]; then
        BAK_LOC_CNT=$(grep -cF 'location ^~ /backup/' "$NGX_CFG" 2>/dev/null || true)
        API_LOC_CNT=$(grep -cF 'location ^~ /api/v1/' "$NGX_CFG" 2>/dev/null || true)
        [[ "$BAK_LOC_CNT" =~ ^[0-9]+$ ]] || BAK_LOC_CNT=0
        [[ "$API_LOC_CNT" =~ ^[0-9]+$ ]] || API_LOC_CNT=0
    fi
    if [[ -f "$NGX_CFG" ]] && { ! grep -qF 'location /ovpn' "$NGX_CFG" || ! grep -qF 'location ~ ^/ss-ws/?$' "$NGX_CFG" || ! grep -qF '/ss-grpc' "$NGX_CFG" || [[ "$BAK_LOC_CNT" -lt 3 ]] || [[ "$API_LOC_CNT" -lt 3 ]] || ! grep -qF 'proxy_read_timeout 240s;' "$NGX_CFG"; }; then
        CUR_DOMAIN=$(_extract_nginx_domain "$NGX_CFG")
        if ! valid_domain "$CUR_DOMAIN"; then
            CUR_DOMAIN="yourdomain.com"
        fi
        cp -f "$NGX_CFG" "${NGX_CFG}.bak"
        ngx_tmp=$(mktemp)
        sed "s|__DOMAIN__|${CUR_DOMAIN}|g" "$D/config/nginx-tunneling.conf" > "$ngx_tmp"
        if [[ ! -f /proc/net/if_inet6 ]]; then
            sed -i '/^[[:space:]]*listen[[:space:]][[:space:]]*\[::\]:/d' "$ngx_tmp"
        fi
        safe_write_file "$NGX_CFG" "$ngx_tmp" 644
        rm -f "$ngx_tmp"
        NGX_ERR=$(nginx -t 2>&1 || true)
        if grep -qi 'unknown directive "http2"' <<< "$NGX_ERR"; then
            sed -i 's|listen 127\.0\.0\.1:8444 proxy_protocol;|listen 127.0.0.1:8444 http2 proxy_protocol;|; /^[[:space:]]*http2 on;/d' "$NGX_CFG"
        fi
        if nginx -t >/dev/null 2>&1; then
            rm -f "${NGX_CFG}.bak"
            systemctl reload nginx 2>/dev/null || systemctl restart nginx 2>/dev/null || true
            echo "[+] Nginx diperbarui (/ovpn, /ss-ws, /ss-grpc, /backup/, /api/v1/) dengan domain: ${CUR_DOMAIN}"
        else
            mv -f "${NGX_CFG}.bak" "$NGX_CFG"
            echo "[!] Gagal validasi Nginx; config lama dipertahankan."
        fi
    fi
    return 0
}

# ---------------------------------------------------------------------
# STEP 6: Config & hardening
# ---------------------------------------------------------------------
step_config() {
    mkdir -p /etc/tunnel /etc/tunnel/accounts /etc/tunnel/usage
    chmod 700 /etc/tunnel/accounts
    if [[ ! -s /etc/tunnel/server-ip ]] && [[ -n "${_UPD_IP:-}" ]] && valid_ipv4 "$_UPD_IP" && ! is_private_ipv4 "$_UPD_IP"; then
        printf '%s\n' "$_UPD_IP" > /etc/tunnel/server-ip
        chmod 644 /etc/tunnel/server-ip 2>/dev/null || true
    fi

    # Pulihkan config.conf jika terpotong 0 byte (misal akibat disk penuh sebelumnya)
    local CONF=/etc/tunnel/config.conf _tmp_conf CUR_CLIENT
    if [[ ! -s "$CONF" ]]; then
        _tmp_conf=$(mktemp /etc/tunnel/.config.conf.XXXXXX)
        cat > "$_tmp_conf" << 'CONFEOF'
CLIENT_NAME="Doctor Barmods"
SCRIPT_NAME="Doctor Barmods"
THEME="rose"
UI_STYLE="love"
BUG_HOST="Masukan_Bug"
WS_RESPONSE="Switching Protocols"
WS_RESPONSE_COLOR=""
BACKEND_URL=""
REPO_URL="https://github.com/barmodsade-sketch/barmods-project.git"
LIMIT_IP_ENABLED=1
LIMIT_QUOTA_ENABLED=1
AUTO_KILL_LOCK=1
LOCK_HOURS=3
EXPIRED_PURGE_DAYS=5
IDLE_DISCONNECT_ENABLED=0
IDLE_KICK_MINS=5
AUTO_CLEAN_LOGS=1
AUTO_CLEAN_HOURS=6
LOW_RAM_MODE=0
API_ENABLED=1
API_PORT=10080
ISP_CACHE=""
CONFEOF
        safe_write_file "$CONF" "$_tmp_conf" 644
        rm -f "$_tmp_conf"
        echo "[+] /etc/tunnel/config.conf kosong/hilang dipulihkan ke default aman."
    fi

    # Tambahkan setting baru ke config lama secara aman (tanpa menimpa isinya)
    if [[ -f "$CONF" ]]; then
        CLIENT_NAME=""
        safe_load_conf "$CONF" '^(CLIENT_NAME)$' || true
        CUR_CLIENT="${CLIENT_NAME:-Doctor Barmods}"
        grep -q '^CLIENT_NAME=' "$CONF"             || conf_set_key "$CONF" CLIENT_NAME "$CUR_CLIENT" 644
        grep -q '^SCRIPT_NAME=' "$CONF"             || conf_set_key "$CONF" SCRIPT_NAME "$CUR_CLIENT" 644
        grep -q '^THEME=' "$CONF"                   || conf_set_key "$CONF" THEME "rose" 644
        grep -q '^UI_STYLE=' "$CONF"                || conf_set_key "$CONF" UI_STYLE "love" 644
        grep -q '^BUG_HOST=' "$CONF"                || conf_set_key "$CONF" BUG_HOST "Masukan_Bug" 644
        grep -q '^WS_RESPONSE=' "$CONF"             || conf_set_key "$CONF" WS_RESPONSE "Switching Protocols" 644
        grep -q '^WS_RESPONSE_COLOR=' "$CONF"       || conf_set_key "$CONF" WS_RESPONSE_COLOR "" 644
        grep -q '^BACKEND_URL=' "$CONF"             || conf_set_key "$CONF" BACKEND_URL "" 644
        if ! grep -q '^REPO_URL=' "$CONF" || grep -qE '^REPO_URL=(""|[[:space:]]*|"?https://github\.com/barmodsade-sketch/Nusantara-tunnel(\.git|/)?"?)$' "$CONF"; then
            conf_set_key "$CONF" REPO_URL "https://github.com/barmodsade-sketch/barmods-project.git" 644
        fi
        grep -q '^LIMIT_IP_ENABLED=' "$CONF"        || conf_set_key "$CONF" LIMIT_IP_ENABLED "1" 644
        grep -q '^LIMIT_QUOTA_ENABLED=' "$CONF"     || conf_set_key "$CONF" LIMIT_QUOTA_ENABLED "1" 644
        grep -q '^AUTO_KILL_LOCK=' "$CONF"          || conf_set_key "$CONF" AUTO_KILL_LOCK "1" 644
        grep -q '^LOCK_HOURS=' "$CONF"              || conf_set_key "$CONF" LOCK_HOURS "3" 644
        grep -q '^EXPIRED_PURGE_DAYS=' "$CONF"      || conf_set_key "$CONF" EXPIRED_PURGE_DAYS "5" 644
        grep -q '^IDLE_DISCONNECT_ENABLED=' "$CONF" || conf_set_key "$CONF" IDLE_DISCONNECT_ENABLED "0" 644
        grep -q '^IDLE_KICK_MINS=' "$CONF"          || conf_set_key "$CONF" IDLE_KICK_MINS "5" 644
        grep -q '^AUTO_CLEAN_LOGS=' "$CONF"         || conf_set_key "$CONF" AUTO_CLEAN_LOGS "1" 644
        grep -q '^AUTO_CLEAN_HOURS=' "$CONF"        || conf_set_key "$CONF" AUTO_CLEAN_HOURS "6" 644
        grep -q '^LOW_RAM_MODE=' "$CONF"            || conf_set_key "$CONF" LOW_RAM_MODE "0" 644
        grep -q '^API_ENABLED=' "$CONF"             || conf_set_key "$CONF" API_ENABLED "1" 644
        grep -q '^API_PORT=' "$CONF"                || conf_set_key "$CONF" API_PORT "10080" 644
        grep -q '^ISP_CACHE=' "$CONF"               || conf_set_key "$CONF" ISP_CACHE "" 644
        echo "[+] Auto Lock saat ini: $(grep '^AUTO_KILL_LOCK=' "$CONF" || echo 'AUTO_KILL_LOCK=0') (1 = lock akun saat lewat Limit IP)."
    fi

    # Buat /etc/tunnel/api.env (chmod 600) dengan API key acak bila belum ada
    if [[ ! -s /etc/tunnel/api.env ]]; then
        local _api_hex="" _tmp_env
        if command -v openssl >/dev/null 2>&1; then
            _api_hex=$(openssl rand -hex 24 2>/dev/null || true)
        fi
        if [[ ! "$_api_hex" =~ ^[0-9a-fA-F]{48}$ && -r /dev/urandom ]] && command -v od >/dev/null 2>&1; then
            _api_hex=$(od -An -tx1 -N 24 /dev/urandom 2>/dev/null | tr -d ' \n' || true)
        fi
        if [[ ! "$_api_hex" =~ ^[0-9a-fA-F]{48}$ && -r /dev/urandom ]]; then
            _api_hex=$(LC_ALL=C tr -dc 'a-f0-9' </dev/urandom 2>/dev/null | head -c 48 || true)
        fi
        if [[ ! "$_api_hex" =~ ^[0-9a-fA-F]{48}$ ]]; then
            echo "[-] Gagal menghasilkan API key kriptografis yang valid untuk /etc/tunnel/api.env." >&2
            unset _api_hex
            return 1
        fi
        _tmp_env=$(umask 077; mktemp /etc/tunnel/.api.env.XXXXXX)
        cat > "$_tmp_env" << APIEOF
API_ENABLED="1"
API_KEY="db_${_api_hex,,}"
API_PORT="10080"
API_ALLOW_IPS=""
API_CORS_ORIGINS="*"
API_MAX_CHILDREN="32"
APIEOF
        safe_write_file /etc/tunnel/api.env "$_tmp_env" 600
        rm -f "$_tmp_env"
        unset _api_hex
        echo "[+] /etc/tunnel/api.env dibuat (chmod 600, API key acak)."
    else
        chmod 600 /etc/tunnel/api.env 2>/dev/null || true
    fi
    if [[ ! -e /var/log/tunnel-api.log ]]; then
        ( umask 027; : > /var/log/tunnel-api.log )
    fi
    chmod 640 /var/log/tunnel-api.log 2>/dev/null || true

    # Sinkron sshd-tunnel.conf -> /etc/ssh/sshd_config.d/01-tunnel.conf (hapus 99-tunnel.conf lama)
    if [[ -f "$D/config/sshd-tunnel.conf" ]] && { [[ -f /etc/ssh/sshd_config.d/99-tunnel.conf || ! -f /etc/ssh/sshd_config.d/01-tunnel.conf ]]; }; then
        local _sshd_bak="" _old99_bak="" _kex _key _ciph _mac _dir _sshd_err
        mkdir -p /etc/ssh/sshd_config.d /run/sshd
        chmod 755 /run/sshd
        if [[ -f /etc/ssh/sshd_config.d/01-tunnel.conf ]]; then
            _sshd_bak=$(mktemp)
            cp -f /etc/ssh/sshd_config.d/01-tunnel.conf "$_sshd_bak"
        fi
        if [[ -f /etc/ssh/sshd_config.d/99-tunnel.conf ]]; then
            _old99_bak=$(mktemp)
            cp -f /etc/ssh/sshd_config.d/99-tunnel.conf "$_old99_bak"
            rm -f /etc/ssh/sshd_config.d/99-tunnel.conf
        fi
        install -m 644 "$D/config/sshd-tunnel.conf" /etc/ssh/sshd_config.d/01-tunnel.conf
        _kex=$(_filter_ssh_algos kex "diffie-hellman-group14-sha1,diffie-hellman-group-exchange-sha1,diffie-hellman-group-exchange-sha256")
        _key=$(_filter_ssh_algos key "ssh-rsa")
        _ciph=$(_filter_ssh_algos cipher "aes128-cbc,aes192-cbc,aes256-cbc")
        _mac=$(_filter_ssh_algos mac "hmac-sha1")
        sed -i '/^\(KexAlgorithms\|HostKeyAlgorithms\|PubkeyAcceptedAlgorithms\|PubkeyAcceptedKeyTypes\|Ciphers\|MACs\) /d' /etc/ssh/sshd_config.d/01-tunnel.conf
        [[ -n "$_kex" ]]  && echo "KexAlgorithms +${_kex}" >> /etc/ssh/sshd_config.d/01-tunnel.conf
        [[ -n "$_key" ]]  && echo "HostKeyAlgorithms +${_key}" >> /etc/ssh/sshd_config.d/01-tunnel.conf
        [[ -n "$_key" ]]  && echo "PubkeyAcceptedAlgorithms +${_key}" >> /etc/ssh/sshd_config.d/01-tunnel.conf
        [[ -n "$_ciph" ]] && echo "Ciphers +${_ciph}" >> /etc/ssh/sshd_config.d/01-tunnel.conf
        [[ -n "$_mac" ]]  && echo "MACs +${_mac}" >> /etc/ssh/sshd_config.d/01-tunnel.conf
        if ! sshd -t >/dev/null 2>&1; then
            sed -i 's/^PubkeyAcceptedAlgorithms /PubkeyAcceptedKeyTypes /' /etc/ssh/sshd_config.d/01-tunnel.conf
        fi
        for _dir in PubkeyAcceptedAlgorithms PubkeyAcceptedKeyTypes HostKeyAlgorithms KexAlgorithms Ciphers MACs; do
            sshd -t >/dev/null 2>&1 && break
            _sshd_err=$(sshd -t 2>&1 || true)
            if grep -qi "$_dir" <<< "$_sshd_err"; then
                sed -i "/^${_dir} /d" /etc/ssh/sshd_config.d/01-tunnel.conf
            fi
        done
        if sshd -t >/dev/null 2>&1; then
            rm -f "${_sshd_bak:-}" "${_old99_bak:-}"
            systemctl reload ssh 2>/dev/null || systemctl reload sshd 2>/dev/null || systemctl restart ssh 2>/dev/null || systemctl restart sshd 2>/dev/null || true
            echo "[+] OpenSSH config disinkronkan (/etc/ssh/sshd_config.d/01-tunnel.conf)."
        else
            if [[ -n "$_sshd_bak" ]]; then
                install -m 644 "$_sshd_bak" /etc/ssh/sshd_config.d/01-tunnel.conf
                rm -f "$_sshd_bak"
            else
                rm -f /etc/ssh/sshd_config.d/01-tunnel.conf
            fi
            if [[ -n "$_old99_bak" ]]; then
                install -m 644 "$_old99_bak" /etc/ssh/sshd_config.d/99-tunnel.conf
                rm -f "$_old99_bak"
            fi
            echo "[!] Gagal validasi sshd -t; config OpenSSH lama dipertahankan."
        fi
    fi

    # Pastikan Xray systemd drop-in ratelimit tersedia
    mkdir -p /etc/systemd/system/xray.service.d
    if [[ ! -f /etc/systemd/system/xray.service.d/20-ratelimit.conf ]]; then
        cat > /etc/systemd/system/xray.service.d/20-ratelimit.conf << 'XEOF'
[Unit]
StartLimitIntervalSec=0
XEOF
        chmod 644 /etc/systemd/system/xray.service.d/20-ratelimit.conf
        echo "[+] Drop-in /etc/systemd/system/xray.service.d/20-ratelimit.conf dibuat."
    fi

    # Hardening BadVPN (cegah EMFILE 1024 FD spam 21GB syslog) & journald guard
    local PORT _bf _bp
    for PORT in 7100 7200 7300; do
        _bf="/etc/systemd/system/badvpn-${PORT}.service"
        if [[ -f "$_bf" ]] && ! grep -q '^LimitNOFILE=' "$_bf"; then
            sed -i '/^\[Service\]/a LimitNOFILE=65536\nLogRateLimitIntervalSec=30s\nLogRateLimitBurst=100' "$_bf"
            : > "${UPDATE_STATE_DIR}/restart-badvpn-${PORT}"
        fi
    done
    for _bp in $(pgrep -x badvpn-udpgw 2>/dev/null || true); do
        prlimit --pid "$_bp" --nofile=65536:524288 >/dev/null 2>&1 || true
    done

    mkdir -p /etc/systemd/journald.conf.d
    cat > /etc/systemd/journald.conf.d/90-tunnel-guard.conf << 'JEOF'
[Journal]
SystemMaxUse=100M
RuntimeMaxUse=50M
RateLimitIntervalSec=30s
RateLimitBurst=1000
JEOF
    chmod 644 /etc/systemd/journald.conf.d/90-tunnel-guard.conf
    [[ -f /etc/systemd/journald.conf.d/99-tunnel-lowmem.conf && ! -s /etc/systemd/journald.conf.d/99-tunnel-lowmem.conf ]] && rm -f /etc/systemd/journald.conf.d/99-tunnel-lowmem.conf
    systemctl restart systemd-journald >/dev/null 2>&1 || true
    journalctl --vacuum-size=100M >/dev/null 2>&1 || true
    return 0
}

# ---------------------------------------------------------------------
# STEP 7: Aktifkan layanan
# ---------------------------------------------------------------------
step_services() {
    # Self-heal ssh-accounts.db bila hilang atau terpotong 0 byte
    [[ ! -s /etc/tunnel/ssh-accounts.db ]] && /usr/local/bin/ssh-mgr rebuild-db || true

    /usr/local/bin/xray-mgr ensure-config || true
    /usr/local/bin/ssh-mgr ensure-openvpn || true
    /usr/local/bin/ssh-mgr sync-iptables || true

    cat > /etc/cron.d/tunnel-limit-guard << 'CRON'
SHELL=/bin/bash
PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
* * * * * root flock -n /run/tunnel-guard.lock /usr/local/bin/limit-guard >/dev/null 2>&1
@reboot root /usr/local/bin/ssh-mgr sync-iptables >/dev/null 2>&1
CRON
    chmod 644 /etc/cron.d/tunnel-limit-guard

    local _ac_en=1 _ac_hrs=6 _ac_expr _api_en=0
    if [[ -f /etc/tunnel/config.conf ]]; then
        AUTO_CLEAN_LOGS=1; AUTO_CLEAN_HOURS=6; API_ENABLED=0
        safe_load_conf /etc/tunnel/config.conf '^(AUTO_CLEAN_LOGS|AUTO_CLEAN_HOURS|API_ENABLED)$' || true
        [[ "${AUTO_CLEAN_LOGS:-1}" == "0" ]] && _ac_en=0 || _ac_en=1
        if [[ "${AUTO_CLEAN_HOURS:-6}" =~ ^[0-9]+$ ]] && (( 10#${AUTO_CLEAN_HOURS} > 0 && 10#${AUTO_CLEAN_HOURS} <= 24 )); then
            _ac_hrs=$((10#$AUTO_CLEAN_HOURS))
        fi
        [[ "${API_ENABLED:-0}" == "1" ]] && _api_en=1 || _api_en=0
    fi
    if [[ -f /etc/tunnel/api.env ]]; then
        API_ENABLED="$_api_en"
        safe_load_conf /etc/tunnel/api.env '^(API_ENABLED)$' || true
        [[ "${API_ENABLED:-0}" == "1" ]] && _api_en=1 || _api_en=0
    fi

    if [[ "$_ac_en" -eq 1 ]]; then
        _ac_expr="0 */${_ac_hrs} * * *"
        [[ "$_ac_hrs" -ge 24 ]] && _ac_expr="0 4 * * *"
        cat > /etc/cron.d/tunnel-auto-clean << CRON
SHELL=/bin/bash
PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
${_ac_expr} root /usr/local/bin/tunnel-clean >/dev/null 2>&1
CRON
        chmod 644 /etc/cron.d/tunnel-auto-clean
    else
        rm -f /etc/cron.d/tunnel-auto-clean
    fi

    systemctl daemon-reload

    local _svc _bp_port
    for _bp_port in 7100 7200 7300; do
        if [[ -f "${UPDATE_STATE_DIR}/restart-badvpn-${_bp_port}" ]]; then
            systemctl restart "badvpn-${_bp_port}" >/dev/null 2>&1 || true
        fi
    done

    for _svc in ssh-ws ovpn-ws ohp-ssh ohp-openvpn; do
        [[ -f "/etc/systemd/system/${_svc}.service" ]] || continue
        systemctl enable "$_svc" >/dev/null 2>&1 || true
        if [[ -f "${UPDATE_STATE_DIR}/restart-${_svc}" ]]; then
            systemctl restart "$_svc" >/dev/null 2>&1 || true
        elif ! systemctl is-active --quiet "$_svc" 2>/dev/null; then
            systemctl start "$_svc" >/dev/null 2>&1 || true
        fi
    done

    local _need_api_restart=0 _need_bot_restart=0
    if [[ "$_api_en" -eq 1 && -f /etc/systemd/system/tunnel-api.service ]]; then
        systemctl enable tunnel-api >/dev/null 2>&1 || true
        _need_api_restart=1
    fi

    if [[ -f "${UPDATE_STATE_DIR}/restart-tunnel-bot" && -f /etc/systemd/system/tunnel-bot.service ]] \
       && systemctl is-active --quiet tunnel-bot 2>/dev/null; then
        _need_bot_restart=1
    fi

    if [[ "${TUNNEL_DEFER_API_RESTART:-0}" == "1" ]]; then
        if [[ "$_need_bot_restart" -eq 1 && "$_need_api_restart" -eq 1 ]]; then
            nohup sh -c 'sleep 2; systemctl restart tunnel-bot >/dev/null 2>&1 || true; systemctl restart tunnel-api >/dev/null 2>&1 || true' </dev/null >/dev/null 2>&1 &
        elif [[ "$_need_bot_restart" -eq 1 ]]; then
            nohup sh -c 'sleep 2; systemctl restart tunnel-bot >/dev/null 2>&1 || true' </dev/null >/dev/null 2>&1 &
        elif [[ "$_need_api_restart" -eq 1 ]]; then
            nohup sh -c 'sleep 2; systemctl restart tunnel-api >/dev/null 2>&1 || true' </dev/null >/dev/null 2>&1 &
        fi
    else
        if [[ "$_need_api_restart" -eq 1 ]]; then
            systemctl restart tunnel-api >/dev/null 2>&1 || true
        fi
        if [[ "$_need_bot_restart" -eq 1 ]]; then
            systemctl restart tunnel-bot >/dev/null 2>&1 || true
        fi
    fi

    [[ -f /etc/openvpn/tcp.conf ]] && systemctl enable --now openvpn@tcp >/dev/null 2>&1 || true
    [[ -f /etc/systemd/system/udp-custom.service ]] && systemctl enable --now udp-custom >/dev/null 2>&1 || true
    [[ -f /etc/systemd/system/slowdns.service ]] && systemctl enable --now slowdns >/dev/null 2>&1 || true
    netfilter-persistent save >/dev/null 2>&1 || true
    echo "[+] Layanan tunnel diaktifkan ulang."
    return 0
}

echo ""
echo -e "${PINK}       .━━━━━━━━━━━━━━━.             .━━━━━━━━━━━━━━━.${NC}"
echo -e "${PINK}     ╱'                 '╲         ╱'                 '╲${NC}"
echo -e "${PINK}    ╱'   ${GREEN}♥ UPDATE DOCTOR BARMODS TUNNELING SERVER ♥${PINK}     '╲${NC}"
echo -e "${ROSE}     '╲__________________________________________________╱'${NC}"

# =====================================================================
# Daftar file yang disalin (sumber di repo | tujuan di server | mode)
# =====================================================================
FILE_MAP=(
    "menu/tunnel-lib|/usr/local/lib/tunnel-lib|644"
    "menu/ui-shapes|/usr/local/lib/tunnel-ui-shapes|644"
    "plus/udp-custom.sh|/usr/local/lib/tunnel-plus/udp-custom.sh|755"
    "plus/slowdns.sh|/usr/local/lib/tunnel-plus/slowdns.sh|755"
    "menu/ssh-mgr|/usr/local/bin/ssh-mgr|755"
    "menu/xray-mgr|/usr/local/bin/xray-mgr|755"
    "menu/limit-guard|/usr/local/bin/limit-guard|755"
    "menu/tunnel-clean|/usr/local/bin/tunnel-clean|755"
    "menu/api-mgr|/usr/local/bin/api-mgr|755"
    "menu/bot-mgr|/usr/local/bin/bot-mgr|755"
    "menu/vps-mgr|/usr/local/bin/vps-mgr|755"
    "api/tunnel-api|/usr/local/bin/tunnel-api|755"
    "api/tunnel-api-handler|/usr/local/bin/tunnel-api-handler|755"
    "api/tunnel-api.service|/etc/systemd/system/tunnel-api.service|644"
    "bot/tunnel-bot|/usr/local/bin/tunnel-bot|755"
    "bot/tunnel-bot.service|/etc/systemd/system/tunnel-bot.service|644"
    "bot/index.js|/usr/local/lib/tunnel-bot/index.js|644"
    "bot/package.json|/usr/local/lib/tunnel-bot/package.json|644"
    "bot/lib/callbacks.js|/usr/local/lib/tunnel-bot/lib/callbacks.js|644"
    "bot/lib/env.js|/usr/local/lib/tunnel-bot/lib/env.js|644"
    "bot/lib/formatters-vps.js|/usr/local/lib/tunnel-bot/lib/formatters-vps.js|644"
    "bot/lib/formatters.js|/usr/local/lib/tunnel-bot/lib/formatters.js|644"
    "bot/lib/github-license.js|/usr/local/lib/tunnel-bot/lib/github-license.js|644"
    "bot/lib/handlers.js|/usr/local/lib/tunnel-bot/lib/handlers.js|644"
    "bot/lib/keyboards.js|/usr/local/lib/tunnel-bot/lib/keyboards.js|644"
    "bot/lib/license-formatters.js|/usr/local/lib/tunnel-bot/lib/license-formatters.js|644"
    "bot/lib/license-handlers.js|/usr/local/lib/tunnel-bot/lib/license-handlers.js|644"
    "bot/lib/license-store.js|/usr/local/lib/tunnel-bot/lib/license-store.js|644"
    "bot/lib/store.js|/usr/local/lib/tunnel-bot/lib/store.js|644"
    "bot/lib/telegram.js|/usr/local/lib/tunnel-bot/lib/telegram.js|644"
    "bot/lib/vps-api.js|/usr/local/lib/tunnel-bot/lib/vps-api.js|644"
    "bot/lib/vps-endpoints.js|/usr/local/lib/tunnel-bot/lib/vps-endpoints.js|644"
    "bot/lib/vps-http.js|/usr/local/lib/tunnel-bot/lib/vps-http.js|644"
    "bot/lib/wizards.js|/usr/local/lib/tunnel-bot/lib/wizards.js|644"
    "sshws/ssh-ws|/usr/local/bin/ssh-ws|755"
    "sshws/ovpn-ws|/usr/local/bin/ovpn-ws|755"
    "sshws/ohp-handler|/usr/local/bin/ohp-handler|755"
    "menu/menu|/usr/bin/menu|755"
    "versi|/etc/tunnel/versi|644"
    "sshws/ssh-ws.service|/etc/systemd/system/ssh-ws.service|644"
    "sshws/ovpn-ws.service|/etc/systemd/system/ovpn-ws.service|644"
    "sshws/ohp-ssh.service|/etc/systemd/system/ohp-ssh.service|644"
    "sshws/ohp-openvpn.service|/etc/systemd/system/ohp-openvpn.service|644"
)

# =====================================================================
# Pengecekan: return 0 = perlu dijalankan, 1 = sudah beres (dilewati)
# =====================================================================
need_swap() {
    # Pernah dilewati (container/disk kurang/gagal): jangan dicoba ulang otomatis.
    # Hapus /etc/tunnel/.swap-skipped untuk mencoba lagi.
    [[ ! -f /etc/tunnel/.swap-skipped ]] || return 1
    [[ -z "$(swapon --noheadings --show=NAME 2>/dev/null)" ]] || return 1
    local virt
    virt=$(systemd-detect-virt --container 2>/dev/null || true)
    [[ -z "$virt" || "$virt" == "none" ]]
}

need_prepare() {
    local b
    for b in jq socat cron ip iptables ethtool flock prlimit pgrep; do
        command -v "$b" >/dev/null 2>&1 || return 0
    done
    if [[ -f /var/log/syslog ]]; then
        local sz
        sz=$(stat -c %s /var/log/syslog 2>/dev/null || echo 0)
        [[ "$sz" =~ ^[0-9]+$ && "$sz" -gt 209715200 ]] && return 0
    fi
    return 1
}

need_gotop() {
    ! command -v gotop >/dev/null 2>&1
}

need_files() {
    local entry src dst _mode
    for entry in "${FILE_MAP[@]}"; do
        IFS='|' read -r src dst _mode <<< "$entry"
        [[ -f "$D/${src}" ]] || continue
        cmp -s "$D/${src}" "$dst" 2>/dev/null || return 0
    done
    if [[ -e /usr/local/bin/osint-mgr ]]; then
        return 0
    fi
    if [[ ! -s /etc/issue.net && -f "$D/config/banner.txt" ]]; then
        return 0
    fi
    return 1
}

need_proxy() {
    local HAP_CFG=/etc/haproxy/haproxy.cfg NGX_CFG=/etc/nginx/sites-available/tunneling cnt=0 api_cnt=0
    if [[ -f "$HAP_CFG" ]] && ! grep -q 'ft_ovpn_ssl' "$HAP_CFG"; then return 0; fi
    if [[ -f "$NGX_CFG" ]]; then
        cnt=$(grep -cF 'location ^~ /backup/' "$NGX_CFG" 2>/dev/null || true)
        api_cnt=$(grep -cF 'location ^~ /api/v1/' "$NGX_CFG" 2>/dev/null || true)
        [[ "$cnt" =~ ^[0-9]+$ ]] || cnt=0
        [[ "$api_cnt" =~ ^[0-9]+$ ]] || api_cnt=0
        if ! grep -qF 'location /ovpn' "$NGX_CFG" || ! grep -qF 'location ~ ^/ss-ws/?$' "$NGX_CFG" \
           || ! grep -qF '/ss-grpc' "$NGX_CFG" || [[ "$cnt" -lt 3 ]] || [[ "$api_cnt" -lt 3 ]] \
           || ! grep -qF 'proxy_read_timeout 240s;' "$NGX_CFG"; then
            return 0
        fi
    fi
    return 1
}

need_config() {
    local CONF=/etc/tunnel/config.conf k PORT _bf
    [[ -d /etc/tunnel/accounts ]] || return 0
    [[ -s "$CONF" ]] || return 0
    [[ -s /etc/tunnel/api.env ]] || return 0
    for k in CLIENT_NAME SCRIPT_NAME THEME UI_STYLE BUG_HOST WS_RESPONSE WS_RESPONSE_COLOR BACKEND_URL REPO_URL \
             LIMIT_IP_ENABLED LIMIT_QUOTA_ENABLED AUTO_KILL_LOCK LOCK_HOURS EXPIRED_PURGE_DAYS \
             IDLE_DISCONNECT_ENABLED IDLE_KICK_MINS AUTO_CLEAN_LOGS AUTO_CLEAN_HOURS LOW_RAM_MODE \
             API_ENABLED API_PORT ISP_CACHE; do
        grep -q "^${k}=" "$CONF" || return 0
    done
    grep -qE '^REPO_URL=(""|[[:space:]]*|"?https://github\.com/barmodsade-sketch/Nusantara-tunnel(\.git|/)?"?)$' "$CONF" && return 0
    if [[ -f "$D/config/sshd-tunnel.conf" ]]; then
        [[ -f /etc/ssh/sshd_config.d/99-tunnel.conf || ! -f /etc/ssh/sshd_config.d/01-tunnel.conf ]] && return 0
    fi
    [[ -f /etc/systemd/system/xray.service.d/20-ratelimit.conf ]] || return 0
    for PORT in 7100 7200 7300; do
        _bf="/etc/systemd/system/badvpn-${PORT}.service"
        if [[ -f "$_bf" ]] && ! grep -q '^LimitNOFILE=' "$_bf"; then return 0; fi
    done
    [[ -f /etc/systemd/journald.conf.d/90-tunnel-guard.conf ]] || return 0
    [[ -f /etc/systemd/journald.conf.d/99-tunnel-lowmem.conf && ! -s /etc/systemd/journald.conf.d/99-tunnel-lowmem.conf ]] && return 0
    return 1
}

# Layanan diaktifkan ulang hanya bila ada step lain yang berjalan, atau
# DB/cron/API hilang. PLAN_COUNT = jumlah step yang sudah masuk rencana.
need_services() {
    [[ "$PLAN_COUNT" -gt 0 ]] && return 0
    [[ -f /etc/tunnel/ssh-accounts.db ]] || return 0
    [[ -f /etc/cron.d/tunnel-limit-guard ]] || return 0
    local _ac_en=1 _api_en=0
    if [[ -f /etc/tunnel/config.conf ]]; then
        AUTO_CLEAN_LOGS=1; API_ENABLED=0
        safe_load_conf /etc/tunnel/config.conf '^(AUTO_CLEAN_LOGS|API_ENABLED)$' || true
        [[ "${AUTO_CLEAN_LOGS:-1}" == "0" ]] && _ac_en=0 || _ac_en=1
        [[ "${API_ENABLED:-0}" == "1" ]] && _api_en=1 || _api_en=0
    fi
    if [[ -f /etc/tunnel/api.env ]]; then
        API_ENABLED="$_api_en"
        safe_load_conf /etc/tunnel/api.env '^(API_ENABLED)$' || true
        [[ "${API_ENABLED:-0}" == "1" ]] && _api_en=1 || _api_en=0
    fi
    if [[ "$_ac_en" -eq 1 && ! -f /etc/cron.d/tunnel-auto-clean ]]; then
        return 0
    fi
    if [[ "$_api_en" -eq 1 && -f /etc/systemd/system/tunnel-api.service ]] && ! systemctl is-active --quiet tunnel-api 2>/dev/null; then
        return 0
    fi
    return 1
}

# =====================================================================
# Susun rencana: hanya step yang benar-benar dibutuhkan
# =====================================================================
PLAN=()          # "judul|runner|fatal"
PLAN_COUNT=0
add_plan() {     # add_plan <needfn> <judul> <runner> [fatal]
    if "$1"; then
        PLAN+=("$2|$3|${4:-1}")
        PLAN_COUNT=${#PLAN[@]}
    else
        echo -e "  ${DIM}• sudah beres, dilewati: $2${NC}"
    fi
}

echo ""
echo -e "${DIM}Memeriksa apa yang perlu diperbarui...${NC}"
add_plan need_swap      "Swapfile 2GB"                      "$D/install/swap.sh"  0
add_plan need_prepare   "Persiapan sistem & dependensi"     step_prepare
add_plan need_gotop     "gotop (monitor sistem ringan)"     "$D/install/gotop.sh" 0
add_plan need_files     "Perbarui menu, manager & service"  step_files
add_plan need_proxy     "Sinkron HAProxy & Nginx"           step_proxy
add_plan need_config    "Config & hardening"                step_config
add_plan need_services  "Aktifkan layanan"                  step_services

if [[ ${#PLAN[@]} -eq 0 ]]; then
    echo ""
    echo -e "${GREEN}${BAR_HEAVY}${NC}"
    echo -e "  ${GREEN}${BOLD}♥ SUDAH TERBARU${NC}  versi $(cat "$D/versi" 2>/dev/null || echo ?)  ${DIM}: tidak ada yang perlu diperbarui${NC}"
    echo -e "${GREEN}${BAR_HEAVY}${NC}"
    exit 0
fi

TOTAL_STEPS=${#PLAN[@]}
for entry in "${PLAN[@]}"; do
    IFS='|' read -r _title _runner _fatal <<< "$entry"
    run_step "$_title" "$_runner" "$_fatal"
done

echo ""
echo -e "${GREEN}${BAR_HEAVY}${NC}"
echo -e "  ${GREEN}${BOLD}♥ UPDATE SELESAI${NC}  versi $(cat "$D/versi" 2>/dev/null || echo ?)  ${DIM}: ketik: menu${NC}"
echo -e "${GREEN}${BAR_HEAVY}${NC}"
