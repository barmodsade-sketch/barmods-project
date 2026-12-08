#!/usr/bin/env bash
# =========================================================================
# DOCTOR BARMODS — MULTI-PROTOCOL TUNNELING SUITE (100% PURE BASH)
# Target: Ubuntu 20.04/22.04/24.04/26.04 | Debian 11/12/13
# =========================================================================
set -euo pipefail

export GREEN='\033[0;32m'
export CYAN='\033[0;36m'
export YELLOW='\033[0;33m'
export RED='\033[0;31m'
export NC='\033[0m'

[[ $EUID -ne 0 ]] && echo -e "${RED}Wajib dijalankan sebagai root!${NC}" && exit 1

# Deteksi OS & validasi target (Ubuntu 20/22/24/26 | Debian 11/12/13)
OS_ID=""; OS_VERSION=""; OS_MAJOR=""; OS_PRETTY="Unknown"
if [[ -r /etc/os-release ]]; then
    # shellcheck disable=SC1091
    source /etc/os-release
    OS_ID="${ID:-}"
    OS_ID="${OS_ID,,}"
    OS_VERSION="${VERSION_ID:-}"
    OS_MAJOR="${OS_VERSION%%.*}"
    OS_PRETTY="${PRETTY_NAME:-${OS_ID} ${OS_VERSION}}"
fi

OS_SUPPORTED=0
case "${OS_ID}:${OS_MAJOR}" in
    ubuntu:20|ubuntu:22|ubuntu:24|ubuntu:26) OS_SUPPORTED=1 ;;
    debian:11|debian:12|debian:13)           OS_SUPPORTED=1 ;;
esac

if [[ "$OS_SUPPORTED" -ne 1 && "${FORCE_OS:-0}" != "1" ]]; then
    echo -e "${RED}[-] OS tidak didukung: ${OS_PRETTY}${NC}"
    echo -e "${YELLOW}[!] Target OS yang didukung: Ubuntu 20/22/24/26 | Debian 11/12/13${NC}"
    echo -e "    (Jika tetap ingin memaksa: FORCE_OS=1 bash $0)"
    exit 1
fi
export OS_ID OS_VERSION OS_MAJOR OS_PRETTY

export DEBIAN_FRONTEND=noninteractive
export NEEDRESTART_MODE=a

IS_TTY=0; [[ -t 1 ]] && IS_TTY=1
INSTALL_LOG="/var/log/tunnel-install.log"
: > "$INSTALL_LOG" 2>/dev/null || INSTALL_LOG="/tmp/tunnel-install.log"
exec > >(tee -a "$INSTALL_LOG") 2>&1

SCRIPT_PATH="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/$(basename "${BASH_SOURCE[0]}")"
SCRIPT_DIR="$(dirname "$SCRIPT_PATH")"
CLONED_TMP=0
CLONE_ROOT=""
on_exit() {
    local rc=$?
    [[ "$CLONED_TMP" -eq 1 && -d "${CLONE_ROOT:-}" ]] && rm -rf "$CLONE_ROOT" 2>/dev/null || true
    if [[ $rc -eq 0 && "$CLONED_TMP" -eq 1 && "$(basename "$SCRIPT_PATH")" == "handler-install.sh" && -f "$SCRIPT_PATH" ]]; then
        rm -f "$SCRIPT_PATH" 2>/dev/null || true
    fi
    if [[ $rc -ne 0 ]]; then
        echo ""
        echo -e "${RED}[!] Instalasi gagal (exit code ${rc}). Cek log: ${INSTALL_LOG}${NC}"
    fi
    if [[ -n "${STY:-}" && -t 0 ]]; then
        echo ""
        read -rp "Tekan Enter untuk menutup screen..." _ || true
    fi
}
trap on_exit EXIT

REPO_URL="${REPO_URL:-https://github.com/barmodsade-sketch/barmods-project.git}"
LICENSE_URL="${LICENSE_URL:-https://raw.githubusercontent.com/barmodsade-sketch/barmods-project/main/izin}"

is_valid_ipv4() {
    local ip="${1:-}" o
    [[ "$ip" =~ ^([0-9]{1,3}\.){3}[0-9]{1,3}$ ]] || return 1
    local IFS=.
    local -a octs=()
    read -r -a octs <<< "$ip"
    [[ ${#octs[@]} -eq 4 ]] || return 1
    for o in "${octs[@]}"; do
        [[ "$o" =~ ^(0|[1-9][0-9]{0,2})$ ]] || return 1
        [[ "$o" -le 255 ]] || return 1
    done
    return 0
}

is_private_ipv4() {
    local ip="${1:-}"
    is_valid_ipv4 "$ip" || return 0
    local IFS=.
    local -a octs=()
    read -r -a octs <<< "$ip"
    local o1="${octs[0]}" o2="${octs[1]}"
    (( o1 == 0 || o1 == 10 || o1 == 127 )) && return 0
    (( o1 == 169 && o2 == 254 )) && return 0
    (( o1 == 172 && o2 >= 16 && o2 <= 31 )) && return 0
    (( o1 == 192 && o2 == 168 )) && return 0
    (( o1 == 100 && o2 >= 64 && o2 <= 127 )) && return 0
    return 1
}

detect_public_ipv4() {
    local ip="" ep=""
    if [[ -n "${TUNNEL_PUBLIC_IP:-}" ]] && is_valid_ipv4 "$TUNNEL_PUBLIC_IP" && ! is_private_ipv4 "$TUNNEL_PUBLIC_IP"; then
        printf '%s' "$TUNNEL_PUBLIC_IP"
        return 0
    fi
    for ep in https://api.ipify.org https://ipv4.icanhazip.com https://checkip.amazonaws.com https://ifconfig.me https://ipinfo.io/ip; do
        ip=""
        if command -v curl >/dev/null 2>&1; then
            ip=$(curl -fsS4 --connect-timeout 3 --max-time 5 "$ep" 2>/dev/null | tr -d '\r\n[:space:]' || true)
        elif command -v wget >/dev/null 2>&1; then
            ip=$(wget -4 -qO- --timeout=5 --tries=1 "$ep" 2>/dev/null | tr -d '\r\n[:space:]' || true)
        fi
        if is_valid_ipv4 "$ip" && ! is_private_ipv4 "$ip"; then
            printf '%s' "$ip"
            return 0
        fi
    done
    if command -v ip >/dev/null 2>&1; then
        while IFS= read -r ip; do
            if is_valid_ipv4 "$ip" && ! is_private_ipv4 "$ip"; then
                printf '%s' "$ip"
                return 0
            fi
        done < <(ip -4 addr show scope global 2>/dev/null | awk '/inet /{split($2,a,"/"); print a[1]}')
        ip=$(ip -4 addr show scope global 2>/dev/null | awk '/inet /{split($2,a,"/"); print a[1]; exit}' || true)
        if is_valid_ipv4 "$ip"; then
            printf '%s' "$ip"
            return 0
        fi
    fi
    printf '%s' "127.0.0.1"
    return 1
}

_setup_github_api_url() {
    local url="${1:-}" owner="" repo="" branch="" path=""
    url="${url%%\?*}"
    if [[ "$url" =~ ^https://raw\.githubusercontent\.com/([^/]+)/([^/]+)/refs/heads/([^/]+)/(.+)$ ]]; then
        owner="${BASH_REMATCH[1]}"; repo="${BASH_REMATCH[2]}"; branch="${BASH_REMATCH[3]}"; path="${BASH_REMATCH[4]}"
    elif [[ "$url" =~ ^https://raw\.githubusercontent\.com/([^/]+)/([^/]+)/([^/]+)/(.+)$ ]]; then
        owner="${BASH_REMATCH[1]}"; repo="${BASH_REMATCH[2]}"; branch="${BASH_REMATCH[3]}"; path="${BASH_REMATCH[4]}"
    else
        return 1
    fi
    printf 'https://api.github.com/repos/%s/%s/contents/%s?ref=%s' "$owner" "$repo" "$path" "$branch"
    return 0
}

if ! command -v curl >/dev/null 2>&1; then
    apt-get update -y >/dev/null 2>&1 || true
    apt-get install -y -o Dpkg::Options::=--force-confdef -o Dpkg::Options::=--force-confold curl ca-certificates >/dev/null 2>&1 || true
fi

export MY_IP
MY_IP=$(detect_public_ipv4 || true)
[[ -z "$MY_IP" ]] && MY_IP="127.0.0.1"
export DEFAULT_IFACE
DEFAULT_IFACE=$(ip route show default 2>/dev/null | awk '{print $5}' | head -n1 || true)
[[ -z "$DEFAULT_IFACE" ]] && DEFAULT_IFACE="eth0"

LICENSE_CLIENT=""
LICENSE_EXP=""
LICENSE_DAYS_LEFT=0

verify_install_license() {
    if [[ "${LICENSE_ENFORCE:-1}" == "0" ]]; then
        LICENSE_CLIENT="Doctor Barmods"
        LICENSE_EXP="LIFETIME"
        LICENSE_DAYS_LEFT=-1
        return 0
    fi
    if ! command -v curl >/dev/null 2>&1; then
        apt-get update -y >/dev/null 2>&1 || true
        apt-get install -y -o Dpkg::Options::=--force-confdef -o Dpkg::Options::=--force-confold curl ca-certificates >/dev/null 2>&1 || true
    fi
    if ! is_valid_ipv4 "$MY_IP" || is_private_ipv4 "$MY_IP"; then
        MY_IP=$(detect_public_ipv4 || true)
        [[ -z "$MY_IP" ]] && MY_IP="127.0.0.1"
    fi
    if ! is_valid_ipv4 "$MY_IP" || [[ "$MY_IP" == "127.0.0.1" ]]; then
        echo -e "${RED}[-] Gagal mendeteksi IP publik VPS (${MY_IP}). Instalasi dibatalkan.${NC}"
        echo -e "${YELLOW}[!] Jika VPS berada di belakang NAT, jalankan: TUNNEL_PUBLIC_IP=<IP_PUBLIK> ./handler-install.sh${NC}"
        exit 1
    fi
    local fetch_url="${LICENSE_URL}" api_url="" body="" line raw c1 c2 c3 matched=0 m_client="" m_exp="" fetched=0 fetch_via="github-raw" total_entries=0 n=0 ci=0 c_joined=""
    local -a toks=()
    local -a base_args=( -fsSL --connect-timeout 8 --max-time 15 -H "Cache-Control: no-cache" -H "Pragma: no-cache" -H "User-Agent: doctor-barmods-installer" )
    [[ -n "${LICENSE_GITHUB_TOKEN:-}" ]] && base_args+=( -H "Authorization: Bearer ${LICENSE_GITHUB_TOKEN}" )

    if api_url=$(_setup_github_api_url "$LICENSE_URL"); then
        if body=$(curl "${base_args[@]}" -H "Accept: application/vnd.github.raw" "$api_url" 2>/dev/null); then
            fetched=1
            fetch_via="github-api"
        fi
    fi

    if (( fetched == 0 )); then
        if [[ "$fetch_url" == *"?"* ]]; then
            fetch_url="${fetch_url}&t=$(date +%s)"
        else
            fetch_url="${fetch_url}?t=$(date +%s)"
        fi
        if body=$(curl "${base_args[@]}" "$fetch_url" 2>/dev/null); then
            fetched=1
            fetch_via="github-raw"
        fi
    fi

    if (( fetched == 0 )); then
        echo -e "${RED}[-] Gagal menghubungi server lisensi GitHub (${LICENSE_URL}).${NC}"
        echo -e "${YELLOW}[!] Pastikan koneksi internet VPS lancar dan file lisensi GitHub dapat diakses.${NC}"
        exit 1
    fi

    while IFS= read -r line || [[ -n "$line" ]]; do
        raw="${line%$'\r'}"
        raw="${raw#$'\xef\xbb\xbf'}"
        raw="${raw//$'\xc2\xa0'/ }"
        raw="${raw//$'\xe2\x80\x8b'/}"
        raw="${raw#"${raw%%[![:space:]]*}"}"
        raw="${raw%"${raw##*[![:space:]]}"}"
        [[ -z "$raw" ]] && continue
        c1=""; c2=""; c3=""
        if [[ "$raw" == "###"* ]]; then
            toks=()
            read -r -a toks <<< "$raw"
            n=${#toks[@]}
            if (( n >= 4 )) && [[ "${toks[0]}" == "###" ]]; then
                if is_valid_ipv4 "${toks[3]}"; then
                    total_entries=$((total_entries + 1))
                    if [[ "${toks[3]}" == "$MY_IP" && -n "${toks[1]}" && -n "${toks[2]}" ]]; then
                        matched=1; m_client="${toks[1]}"; m_exp="${toks[2]^^}"
                    fi
                elif is_valid_ipv4 "${toks[n-1]}"; then
                    total_entries=$((total_entries + 1))
                    if [[ "${toks[n-1]}" == "$MY_IP" ]]; then
                        c_joined=""
                        for (( ci=1; ci<n-2; ci++ )); do
                            c_joined+="${c_joined:+_}${toks[ci]}"
                        done
                        matched=1; m_client="${c_joined:-Client}"; m_exp="${toks[n-2]^^}"
                    fi
                fi
            fi
        elif [[ "${raw:0:1}" != "#" ]]; then
            if [[ "$raw" == *"|"* ]]; then
                IFS='|' read -r c1 c2 c3 _ <<< "$raw"
                c1="${c1#"${c1%%[![:space:]]*}"}"; c1="${c1%"${c1##*[![:space:]]}"}"
                c2="${c2#"${c2%%[![:space:]]*}"}"; c2="${c2%"${c2##*[![:space:]]}"}"
                c3="${c3#"${c3%%[![:space:]]*}"}"; c3="${c3%"${c3##*[![:space:]]}"}"
            else
                read -r c1 c2 c3 _ <<< "$raw"
            fi
            if is_valid_ipv4 "$c1" && [[ -n "$c2" ]]; then
                total_entries=$((total_entries + 1))
                if [[ "$c1" == "$MY_IP" ]]; then
                    matched=1; m_client="${c3:-Client}"; m_exp="${c2^^}"
                fi
            fi
        fi
    done <<< "$body"

    if (( matched == 0 )); then
        echo ""
        echo -e "${RED}============================================================${NC}"
        echo -e "${RED}  [!] AKSES DITOLAK — IP BELUM TERDAFTAR DI LISENSI GITHUB  ${NC}"
        echo -e "${RED}============================================================${NC}"
        echo -e "  IP VPS Anda : ${YELLOW}${MY_IP}${NC}"
        echo -e "  Sumber      : ${CYAN}${LICENSE_URL}${NC} (${fetch_via}, ${total_entries} IP terbaca)"
        if is_private_ipv4 "$MY_IP"; then
            echo -e "  ${YELLOW}[!] Terdeteksi IP privat/NAT lokal, bukan IP publik VPS.${NC}"
            echo -e "  ${YELLOW}    Coba jalankan: TUNNEL_PUBLIC_IP=<IP_PUBLIK> ./handler-install.sh${NC}"
        fi
        echo -e "  Silakan daftarkan IP ini terlebih dahulu melalui Bot Telegram"
        echo -e "  atau tambahkan ke file lisensi GitHub, lalu ulangi instalasi."
        echo -e "${RED}============================================================${NC}"
        exit 1
    fi

    LICENSE_CLIENT="$m_client"
    LICENSE_EXP="$m_exp"
    if [[ "$m_exp" == "LIFETIME" || "$m_exp" == "PERMANENT" ]]; then
        LICENSE_DAYS_LEFT=-1
        return 0
    fi
    if [[ ! "$m_exp" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}$ ]]; then
        echo -e "${RED}[-] Format tanggal lisensi tidak valid untuk IP ${MY_IP}: ${m_exp}${NC}"
        exit 1
    fi
    local today_ymd exp_ymd today_ep exp_ep
    today_ymd=$(date -u +%Y%m%d)
    exp_ymd="${m_exp//-/}"
    today_ep=$(date -u -d "$(date -u +%Y-%m-%d)" +%s 2>/dev/null || date +%s)
    exp_ep=$(date -u -d "$m_exp" +%s 2>/dev/null || echo 0)
    [[ "$exp_ep" =~ ^[0-9]+$ && "$exp_ep" -gt 0 ]] && LICENSE_DAYS_LEFT=$(( (exp_ep - today_ep) / 86400 ))
    if (( 10#$exp_ymd < 10#$today_ymd )); then
        echo ""
        echo -e "${RED}============================================================${NC}"
        echo -e "${RED}  [!] AKSES DITOLAK — LISENSI IP SUDAH EXPIRED              ${NC}"
        echo -e "${RED}============================================================${NC}"
        echo -e "  Client      : ${YELLOW}${m_client}${NC}"
        echo -e "  IP VPS      : ${YELLOW}${MY_IP}${NC}"
        echo -e "  Expired     : ${RED}${m_exp}${NC}"
        echo -e "  Perpanjang durasi IP melalui Bot Telegram / GitHub terlebih dahulu."
        echo -e "${RED}============================================================${NC}"
        exit 1
    fi
    return 0
}

echo -e "${CYAN}[*] Memverifikasi lisensi IP (${MY_IP}) ke GitHub...${NC}"
verify_install_license
if (( LICENSE_DAYS_LEFT < 0 )); then
    echo -e "${GREEN}[+] Lisensi Valid! Client: ${LICENSE_CLIENT} | Durasi: LIFETIME${NC}"
else
    echo -e "${GREEN}[+] Lisensi Valid! Client: ${LICENSE_CLIENT} | Exp: ${LICENSE_EXP} (sisa ${LICENSE_DAYS_LEFT} hari)${NC}"
fi

if [[ -f "${SCRIPT_DIR}/install/system.sh" ]]; then
    export REPO_DIR="$SCRIPT_DIR"
else
    CLONE_ROOT=$(mktemp -d /tmp/tun-install.XXXXXX)
    export REPO_DIR="$CLONE_ROOT"
    CLONED_TMP=1
    echo -e "${YELLOW}[0/9] Menyiapkan paket awal & mengunduh installer...${NC}"
    apt-get update -y >/dev/null 2>&1 || true
    apt-get install -y -o Dpkg::Options::=--force-confdef -o Dpkg::Options::=--force-confold \
        git curl ca-certificates iproute2 >/dev/null 2>&1
    git clone --depth 1 "$REPO_URL" "$CLONE_ROOT"
    if [[ ! -f "${REPO_DIR}/install/system.sh" && -f "${CLONE_ROOT}/tun-main/install/system.sh" ]]; then
        export REPO_DIR="${CLONE_ROOT}/tun-main"
    fi
fi

[[ "$IS_TTY" -eq 1 && -n "${TERM:-}" && "${TERM:-}" != "dumb" ]] && clear || true
echo -e "\033[1;95m       .━━━━━━━━━━━━━━━.             .━━━━━━━━━━━━━━━.\033[0m"
echo -e "\033[1;95m     ╱'                 '╲         ╱'                 '╲\033[0m"
echo -e "\033[1;95m    ╱'   ${GREEN}DOCTOR BARMODS\033[1;95m   '╲  \033[1;91m♥\033[1;95m  ╱'   ${GREEN}TUNNEL INSTALLER\033[1;95m  '╲\033[0m"
echo -e "\033[0;35m     '╲__________________________________________________╱'\033[0m"
echo -e "  OS        : ${YELLOW}${OS_PRETTY}${NC}"
echo -e "  IP Server : ${YELLOW}${MY_IP}${NC}"
echo -e "  Versi     : ${YELLOW}$(cat "${REPO_DIR}/versi" 2>/dev/null || echo 2.1.0)${NC}"
echo ""

TOTAL_STEPS=10
# shellcheck disable=SC1091
source "${REPO_DIR}/install/ui.sh"

run_step "Swapfile 2GB"                         "${REPO_DIR}/install/swap.sh"          0
run_step "Sistem, BBR, Dependencies & OpenSSH"  "${REPO_DIR}/install/system.sh"
run_step "gotop (monitor sistem ringan)"        "${REPO_DIR}/install/gotop.sh"         0
run_step "BadVPN UDPGW (7100/7200/7300)"        "${REPO_DIR}/install/badvpn.sh"
run_step "SSH-WS, acme.sh, Nginx & HAProxy"     "${REPO_DIR}/install/nginx-haproxy.sh"
run_step "OpenVPN (UDP/TCP/SSL/WS-SSL)"         "${REPO_DIR}/install/vpn.sh"
run_step "OpenVPN-WS & OHP Server"              "${REPO_DIR}/install/ohp.sh"
run_step "Xray-Core, Managers & Menu"           "${REPO_DIR}/install/xray.sh"
run_step "Tunneling REST API"                   "${REPO_DIR}/install/api.sh"
run_step "Bot Telegram Manager (Auto-API)"      "${REPO_DIR}/install/bot.sh"          0

# Simpan metadata lisensi IP & sinkronkan CLIENT_NAME ke config VPS
mkdir -p /etc/tunnel
if is_valid_ipv4 "$MY_IP" && ! is_private_ipv4 "$MY_IP"; then
    printf '%s\n' "$MY_IP" > /etc/tunnel/server-ip
    chmod 644 /etc/tunnel/server-ip 2>/dev/null || true
fi
if [[ -r /usr/local/lib/tunnel-lib ]]; then
    # shellcheck disable=SC1091
    source /usr/local/lib/tunnel-lib
    license_save_cache "$MY_IP" "${LICENSE_CLIENT:-Doctor Barmods}" "${LICENSE_EXP:-LIFETIME}" "ACTIVE"
    if [[ -f /etc/tunnel/config.conf ]]; then
        [[ -n "${LICENSE_CLIENT:-}" ]] && conf_set_key /etc/tunnel/config.conf CLIENT_NAME "$LICENSE_CLIENT" 644 || true
        [[ -n "${LICENSE_URL:-}" ]] && conf_set_key /etc/tunnel/config.conf LICENSE_URL "$LICENSE_URL" 644 || true
    fi
fi

netfilter-persistent save > /dev/null 2>&1 || true

DOMAIN=$(awk '/^[[:space:]]*server_name[[:space:]]+/ {
    for (i=2; i<=NF; i++) {
        gsub(/;/, "", $i)
        if ($i != "" && $i != "_") { print $i; exit }
    }
}' /etc/nginx/sites-available/tunneling 2>/dev/null || true)
[[ -z "$DOMAIN" || "$DOMAIN" == "yourdomain.com" ]] && DOMAIN="$MY_IP"
DEFAULT_UUID=$(jq -r '.inbounds[0].settings.clients[0].id // "-"' /usr/local/etc/xray/config.json 2>/dev/null || echo "-")

[[ "$IS_TTY" -eq 1 && -n "${TERM:-}" && "${TERM:-}" != "dumb" ]] && clear || true
echo -e "\033[1;95m       .━━━━━━━━━━━━━━━.             .━━━━━━━━━━━━━━━.\033[0m"
echo -e "\033[1;95m     ╱'                 '╲         ╱'                 '╲\033[0m"
echo -e "\033[1;95m    ╱'   ${GREEN}♥ INSTALASI BERHASIL! SEMUA SERVICE AKTIF! ♥\033[1;95m   '╲\033[0m"
echo -e "\033[0;35m     '╲__________________________________________________╱'\033[0m"
echo -e "  IP Server    : ${YELLOW}${MY_IP}${NC}"
echo -e "  Domain       : ${YELLOW}${DOMAIN}${NC} (ganti via menu -> Features -> Change Domain)"
echo ""
echo -e "  OpenSSH      : ${CYAN}22 | 109 | 143 | 442${NC}"
echo -e "  SSH SSL      : ${CYAN}443 (Direct SSL/TLS -> OpenSSH)${NC}"
echo -e "  SSH-WS       : ${CYAN}80 / 443 (/, /ssh-ws, /trace, split CDN)${NC}"
echo -e "  OHP SSH      : ${CYAN}8181 (Open HTTP Puncher -> OpenSSH)${NC}"
echo -e "  OHP OpenVPN  : ${CYAN}8383 (Open HTTP Puncher -> OpenVPN TCP)${NC}"
echo -e "  BadVPN UDP   : ${CYAN}7100 | 7200 | 7300${NC}"
echo -e "  OpenVPN      : ${CYAN}1194 UDP/TCP | 990 SSL | 443 /ovpn WS-SSL${NC}"
echo -e "  Extra Addon  : ${CYAN}UDP Custom & SlowDNS (via menu -> [09] Extra Packages)${NC}"
echo ""
echo -e "  Xray WS      : ${CYAN}80/443 (/vless, /vmess, /trojan, /ss-ws)${NC}"
echo -e "  Xray gRPC    : ${CYAN}443 H2 (vless-grpc, vmess-grpc, trojan-grpc, ss-grpc)${NC}"
echo -e "  Xray HU      : ${CYAN}80/443 (/vless-hu, /vmess-hu, /trojan-hu)${NC}"
echo -e "  Xray XHTTP   : ${CYAN}80/443 (/vless-xhttp, /vmess-xhttp, /trojan-xhttp)${NC}"
echo -e "  Shadowsocks  : ${CYAN}8388 (Non-WS) | 80/443 (/ss-ws) | 443 H2 (ss-grpc)${NC}"
echo ""
echo -e "  REST API     : ${CYAN}https://${DOMAIN}/api/v1/${NC} (kelola via menu -> [11] REST API Manager)"
echo -e "  Bot Telegram : ${CYAN}kelola & aktifkan via menu -> [05] Bot Telegram (Auto-Sync API Key)${NC}"
echo ""
echo -e "  UUID Default : ${YELLOW}${DEFAULT_UUID}${NC}"
echo -e "  Ketik ${GREEN}'menu'${NC} di terminal untuk panel kontrol!"
echo -e "\033[1;95m           '╲_______________ \033[1;91m♥\033[1;95m _______________╱'\033[0m"
