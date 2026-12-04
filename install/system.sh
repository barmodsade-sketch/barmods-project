#!/usr/bin/env bash
set -euo pipefail
REPO_DIR="${REPO_DIR:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}"

modprobe tcp_bbr 2>/dev/null || true
cat <<'EOF' > /etc/sysctl.d/99-tunnel.conf
net.ipv4.ip_forward=1
net.core.default_qdisc=fq
net.ipv4.tcp_congestion_control=bbr
EOF
sysctl -p /etc/sysctl.d/99-tunnel.conf >/dev/null 2>&1 || true

export DEBIAN_FRONTEND=noninteractive
export NEEDRESTART_MODE=a
APT_OPTS=(-y -o Dpkg::Options::=--force-confdef -o Dpkg::Options::=--force-confold)

# iptables-persistent: jawab otomatis supaya tidak muncul dialog
echo iptables-persistent iptables-persistent/autosave_v4 boolean true | debconf-set-selections 2>/dev/null || true
echo iptables-persistent iptables-persistent/autosave_v6 boolean true | debconf-set-selections 2>/dev/null || true

apt-get update -y
apt-get upgrade "${APT_OPTS[@]}"

# Semua paket yang dipakai script (installer, menu, ssh-mgr, xray-mgr, limit-guard)
apt-get install "${APT_OPTS[@]}" \
    curl wget git ca-certificates openssl unzip \
    jq socat cron util-linux procps iproute2 iptables ethtool \
    netfilter-persistent iptables-persistent \
    openvpn easy-rsa vnstat \
    nginx haproxy cmake build-essential
apt-get install "${APT_OPTS[@]}" dnsutils whois >/dev/null 2>&1 || {
    apt-get install "${APT_OPTS[@]}" bind9-dnsutils >/dev/null 2>&1 || true
    apt-get install "${APT_OPTS[@]}" whois >/dev/null 2>&1 || true
}
systemctl enable --now cron > /dev/null 2>&1 || true
systemctl enable --now vnstat > /dev/null 2>&1 || true

grep -qx '/bin/false' /etc/shells || echo '/bin/false' >> /etc/shells
cp "${REPO_DIR}/config/banner.txt" /etc/issue.net
mkdir -p /etc/ssh/sshd_config.d
rm -f /etc/ssh/sshd_config.d/99-tunnel.conf
install -m 644 "${REPO_DIR}/config/sshd-tunnel.conf" /etc/ssh/sshd_config.d/01-tunnel.conf

# Filter algoritma legacy sesuai versi OpenSSH pada OS (Ubuntu 20/22/24/26, Debian 11/12/13)
filter_ssh_algos() {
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

_kex=$(filter_ssh_algos kex "diffie-hellman-group14-sha1,diffie-hellman-group-exchange-sha1,diffie-hellman-group-exchange-sha256")
_key=$(filter_ssh_algos key "ssh-rsa")
_ciph=$(filter_ssh_algos cipher "aes128-cbc,aes192-cbc,aes256-cbc")
_mac=$(filter_ssh_algos mac "hmac-sha1")

sed -i '/^\(KexAlgorithms\|HostKeyAlgorithms\|PubkeyAcceptedAlgorithms\|PubkeyAcceptedKeyTypes\|Ciphers\|MACs\) /d' /etc/ssh/sshd_config.d/01-tunnel.conf
if [[ -n "$_kex" ]];  then echo "KexAlgorithms +${_kex}" >> /etc/ssh/sshd_config.d/01-tunnel.conf; fi
if [[ -n "$_key" ]];  then echo "HostKeyAlgorithms +${_key}" >> /etc/ssh/sshd_config.d/01-tunnel.conf; fi
if [[ -n "$_key" ]];  then echo "PubkeyAcceptedAlgorithms +${_key}" >> /etc/ssh/sshd_config.d/01-tunnel.conf; fi
if [[ -n "$_ciph" ]]; then echo "Ciphers +${_ciph}" >> /etc/ssh/sshd_config.d/01-tunnel.conf; fi
if [[ -n "$_mac" ]];  then echo "MACs +${_mac}" >> /etc/ssh/sshd_config.d/01-tunnel.conf; fi

mkdir -p /run/sshd && chmod 755 /run/sshd

# Kompatibilitas OpenSSH < 8.5 (Ubuntu 20.04 / Debian 11): PubkeyAcceptedAlgorithms -> PubkeyAcceptedKeyTypes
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
# Pastikan sshd_config menyertakan sshd_config.d di bagian atas sebelum blok Match
if [[ -f /etc/ssh/sshd_config ]]; then
    _inc_ok=$(awk '
        /^[[:space:]]*#/ || /^[[:space:]]*$/ { next }
        tolower($1) == "match" { exit 1 }
        tolower($1) == "include" && $0 ~ /(^|[[:space:]])\/etc\/ssh\/sshd_config\.d\/\*\.conf([[:space:]]|$)/ { print "yes"; exit 0 }
    ' /etc/ssh/sshd_config 2>/dev/null || true)
    if [[ "$_inc_ok" != "yes" ]]; then
        _sshd_tmp=$(mktemp)
        { printf 'Include /etc/ssh/sshd_config.d/*.conf\n\n'; cat /etc/ssh/sshd_config; } > "$_sshd_tmp"
        chmod --reference=/etc/ssh/sshd_config "$_sshd_tmp" 2>/dev/null || chmod 644 "$_sshd_tmp"
        mv -f "$_sshd_tmp" /etc/ssh/sshd_config
    fi
fi

# Ubuntu 24.04 / 26.04: matikan ssh.socket agar multi-port (22, 109, 143, 442) langsung aktif
if systemctl list-unit-files ssh.socket >/dev/null 2>&1; then
    if systemctl is-enabled ssh.socket >/dev/null 2>&1 || systemctl is-active ssh.socket >/dev/null 2>&1; then
        systemctl disable --now ssh.socket >/dev/null 2>&1 || true
        systemctl enable ssh.service >/dev/null 2>&1 || true
    fi
fi

sshd -t && (systemctl restart ssh 2>/dev/null || systemctl restart sshd)

# Batasi ukuran & rate-limit systemd-journald agar spam log tidak pernah memenuhi disk / CPU 100%
mkdir -p /etc/systemd/journald.conf.d
cat <<'EOF' > /etc/systemd/journald.conf.d/90-tunnel-guard.conf
[Journal]
SystemMaxUse=100M
RuntimeMaxUse=50M
RateLimitIntervalSec=30s
RateLimitBurst=1000
EOF
systemctl restart systemd-journald >/dev/null 2>&1 || true

# Blokir akses UID non-root ke port kontrol internal localhost melalui chain TUNNEL_LO_GUARD
_resolve_api_port() {
    local api_env="${TUNNEL_API_ENV:-/etc/tunnel/api.env}" line val port="10080"
    if [[ -f "$api_env" && -r "$api_env" ]]; then
        while IFS= read -r line || [[ -n "$line" ]]; do
            line="${line%$'\r'}"
            if [[ "$line" =~ ^[[:space:]]*(export[[:space:]]+)?API_PORT[[:space:]]*=[[:space:]]*[\"\']?([0-9]+)[\"\']?[[:space:]]*(#.*)?$ ]]; then
                val="${BASH_REMATCH[2]}"
                port=$((10#$val))
            fi
        done < "$api_env"
    fi
    (( port >= 1024 && port <= 65535 )) || port=10080
    printf '%s' "$port"
}

_apply_lo_guard() {
    local ipt="$1" api_port="${2:-10080}" hap_uid="" web_u web_uid=""
    local seen_web_uids="," seen_dports="|" ldp dports _iter
    local -a web_uids=() legacy_dports=()
    command -v "$ipt" >/dev/null 2>&1 || return 0
    if [[ "$api_port" =~ ^[0-9]+$ ]]; then
        api_port=$((10#$api_port))
    else
        api_port=10080
    fi
    (( api_port >= 1024 && api_port <= 65535 )) || api_port=10080

    case "$api_port" in
        10085|8443|8444) dports="10085,8443,8444" ;;
        *) dports="10085,8443,8444,${api_port}" ;;
    esac

    hap_uid=$(id -u -- haproxy 2>/dev/null || true)
    for web_u in www-data nginx; do
        web_uid=$(id -u -- "$web_u" 2>/dev/null || true)
        if [[ "$web_uid" =~ ^[0-9]+$ && "$seen_web_uids" != *",${web_uid},"* ]]; then
            seen_web_uids+="${web_uid},"
            web_uids+=( "$web_uid" )
        fi
    done

    legacy_dports=(
        "10085,8443,8444"
        "10085,8443,8444,10080"
        "10085,8443,8444,${api_port}"
        "10085,8443,8444,10080,${api_port}"
    )
    for ldp in "${legacy_dports[@]}"; do
        [[ "$seen_dports" == *"|${ldp}|"* ]] && continue
        seen_dports+="${ldp}|"
        _iter=0
        while (( _iter < 20 )) && "$ipt" -C OUTPUT -o lo -m owner ! --uid-owner 0 -p tcp -m multiport --dports "$ldp" -j REJECT 2>/dev/null; do
            _iter=$((_iter + 1))
            "$ipt" -D OUTPUT -o lo -m owner ! --uid-owner 0 -p tcp -m multiport --dports "$ldp" -j REJECT 2>/dev/null || break
        done
    done
    if [[ "$hap_uid" =~ ^[0-9]+$ ]]; then
        _iter=0
        while (( _iter < 20 )) && "$ipt" -C OUTPUT -o lo -m owner --uid-owner "$hap_uid" -p tcp -m multiport --dports 8443,8444 -j ACCEPT 2>/dev/null; do
            _iter=$((_iter + 1))
            "$ipt" -D OUTPUT -o lo -m owner --uid-owner "$hap_uid" -p tcp -m multiport --dports 8443,8444 -j ACCEPT 2>/dev/null || break
        done
    fi
    for web_uid in "${web_uids[@]}"; do
        _iter=0
        while (( _iter < 20 )) && "$ipt" -C OUTPUT -o lo -m owner --uid-owner "$web_uid" -p tcp --dport 10080 -j ACCEPT 2>/dev/null; do
            _iter=$((_iter + 1))
            "$ipt" -D OUTPUT -o lo -m owner --uid-owner "$web_uid" -p tcp --dport 10080 -j ACCEPT 2>/dev/null || break
        done
        if [[ "$api_port" -ne 10080 ]]; then
            _iter=0
            while (( _iter < 20 )) && "$ipt" -C OUTPUT -o lo -m owner --uid-owner "$web_uid" -p tcp --dport "$api_port" -j ACCEPT 2>/dev/null; do
                _iter=$((_iter + 1))
                "$ipt" -D OUTPUT -o lo -m owner --uid-owner "$web_uid" -p tcp --dport "$api_port" -j ACCEPT 2>/dev/null || break
            done
        fi
    done

    "$ipt" -N TUNNEL_LO_GUARD 2>/dev/null || true
    "$ipt" -F TUNNEL_LO_GUARD 2>/dev/null || true
    if [[ "$hap_uid" =~ ^[0-9]+$ ]]; then
        "$ipt" -A TUNNEL_LO_GUARD -o lo -m owner --uid-owner "$hap_uid" -p tcp -m multiport --dports 8443,8444 -j ACCEPT 2>/dev/null || true
    fi
    for web_uid in "${web_uids[@]}"; do
        "$ipt" -A TUNNEL_LO_GUARD -o lo -m owner --uid-owner "$web_uid" -p tcp --dport "$api_port" -j ACCEPT 2>/dev/null || true
    done
    "$ipt" -A TUNNEL_LO_GUARD -o lo -m owner ! --uid-owner 0 -p tcp -m multiport --dports "$dports" -j REJECT 2>/dev/null || true
    "$ipt" -C OUTPUT -o lo -j TUNNEL_LO_GUARD 2>/dev/null || \
        "$ipt" -I OUTPUT 1 -o lo -j TUNNEL_LO_GUARD 2>/dev/null || true
}
_api_port=$(_resolve_api_port)
_apply_lo_guard iptables "$_api_port"
_apply_lo_guard ip6tables "$_api_port"
netfilter-persistent save >/dev/null 2>&1 || true
