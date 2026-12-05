#!/usr/bin/env bash
set -euo pipefail
REPO_DIR="${REPO_DIR:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}"

install -m 755 "${REPO_DIR}/sshws/ssh-ws" /usr/local/bin/ssh-ws
install -m 644 "${REPO_DIR}/sshws/ssh-ws.service" /etc/systemd/system/ssh-ws.service
systemctl daemon-reload
systemctl enable ssh-ws && systemctl restart ssh-ws

if [[ ! -x /root/.acme.sh/acme.sh ]]; then
    curl -fsSL https://get.acme.sh | sh > /dev/null 2>&1 || true
fi
[[ -x /root/.acme.sh/acme.sh ]] && /root/.acme.sh/acme.sh --set-default-ca --server letsencrypt > /dev/null 2>&1 || true

build_hap_pem() {
    local cert="$1" key="$2" tmp_pem
    tmp_pem=$(mktemp /etc/haproxy/.hap.pem.XXXXXX)
    chmod 600 "$tmp_pem"
    { cat "$cert"; printf '\n'; cat "$key"; } > "$tmp_pem"
    mv -f "$tmp_pem" /etc/haproxy/hap.pem
    chmod 600 /etc/haproxy/hap.pem
}

extract_cert_domain() {
    local cert="$1" dom=""
    dom=$(openssl x509 -in "$cert" -noout -subject 2>/dev/null | sed -n 's/.*CN *= *\([^,\/]*\).*/\1/p' | tr -d '[:space:]' || true)
    if [[ -z "$dom" ]]; then
        dom=$(openssl x509 -in "$cert" -noout -ext subjectAltName 2>/dev/null \
            | grep -oE 'DNS:[^,[:space:]]+' | head -n1 | sed 's/^DNS://' || true)
    fi
    if [[ -z "$dom" ]]; then
        dom=$(openssl x509 -in "$cert" -noout -text 2>/dev/null \
            | awk '/X509v3 Subject Alternative Name/{getline; print; exit}' \
            | grep -oE 'DNS:[^,[:space:]]+' | head -n1 | sed 's/^DNS://' || true)
    fi
    printf '%s' "$dom"
}

mkdir -p /etc/nginx/ssl /etc/haproxy /var/www/html /var/www/backup
chmod 711 /var/www/backup
DOMAIN="yourdomain.com"
LE_DIR=$(find /etc/letsencrypt/live -maxdepth 1 -mindepth 1 -type d 2>/dev/null | head -n1 || true)
if [[ -f /etc/haproxy/fullchain.pem && -f /etc/haproxy/privkey.pem ]]; then
    chmod 600 /etc/haproxy/privkey.pem
    build_hap_pem /etc/haproxy/fullchain.pem /etc/haproxy/privkey.pem
    ACME_DOMAIN=$(extract_cert_domain /etc/haproxy/fullchain.pem)
    [[ -n "$ACME_DOMAIN" ]] && DOMAIN="$ACME_DOMAIN"
elif [[ -n "$LE_DIR" && -f "$LE_DIR/fullchain.pem" && -f "$LE_DIR/privkey.pem" ]]; then
    DOMAIN=$(basename "$LE_DIR")
    install -m 644 "$LE_DIR/fullchain.pem" /etc/haproxy/fullchain.pem
    install -m 600 "$LE_DIR/privkey.pem" /etc/haproxy/privkey.pem
    build_hap_pem /etc/haproxy/fullchain.pem /etc/haproxy/privkey.pem
else
    (
        umask 077
        openssl req -x509 -nodes -days 3650 -newkey rsa:2048 \
            -keyout /etc/nginx/ssl/server.key \
            -out /etc/nginx/ssl/server.crt \
            -subj "/C=ID/ST=Jakarta/L=Jakarta/O=Doctor Barmods/CN=yourdomain.com" > /dev/null 2>&1
    )
    chmod 600 /etc/nginx/ssl/server.key
    chmod 644 /etc/nginx/ssl/server.crt
    build_hap_pem /etc/nginx/ssl/server.crt /etc/nginx/ssl/server.key
fi

if [[ ! "$DOMAIN" =~ ^[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(\.[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$ ]]; then
    DOMAIN="yourdomain.com"
fi

if systemctl list-unit-files apache2.service >/dev/null 2>&1; then
    if systemctl is-active apache2 >/dev/null 2>&1 || systemctl is-enabled apache2 >/dev/null 2>&1; then
        systemctl stop apache2 >/dev/null 2>&1 || true
        systemctl disable apache2 >/dev/null 2>&1 || true
    fi
fi

sed "s|__DOMAIN__|${DOMAIN}|g" "${REPO_DIR}/config/nginx-tunneling.conf" > /etc/nginx/sites-available/tunneling
chmod 644 /etc/nginx/sites-available/tunneling
if [[ ! -f /proc/net/if_inet6 ]]; then
    sed -i '/^[[:space:]]*listen[[:space:]][[:space:]]*\[::\]:/d' /etc/nginx/sites-available/tunneling
fi
ln -sf /etc/nginx/sites-available/tunneling /etc/nginx/sites-enabled/tunneling
rm -f /etc/nginx/sites-enabled/default
# Kompatibilitas Nginx < 1.25.1 (Ubuntu 20.04/22.04, Debian 11/12): 'http2 on;' -> 'listen ... http2'
NGX_ERR=$(nginx -t 2>&1 || true)
if grep -qi 'unknown directive "http2"' <<< "$NGX_ERR"; then
    sed -i 's|listen 127\.0\.0\.1:8444 proxy_protocol;|listen 127.0.0.1:8444 http2 proxy_protocol;|; /^[[:space:]]*http2 on;/d' /etc/nginx/sites-available/tunneling
fi
nginx -t
systemctl enable nginx && systemctl restart nginx

install -m 644 "${REPO_DIR}/config/haproxy.cfg" /etc/haproxy/haproxy.cfg
if [[ ! -f /proc/net/if_inet6 ]]; then
    sed -i '/^[[:space:]]*bind[[:space:]][[:space:]]*\[::\]:/d' /etc/haproxy/haproxy.cfg
fi
haproxy -c -f /etc/haproxy/haproxy.cfg
systemctl enable haproxy && systemctl restart haproxy
