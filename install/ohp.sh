#!/usr/bin/env bash
set -euo pipefail

REPO_DIR="${REPO_DIR:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}"

install -m 755 "${REPO_DIR}/sshws/ohp-handler" /usr/local/bin/ohp-handler
install -m 755 "${REPO_DIR}/sshws/ovpn-ws" /usr/local/bin/ovpn-ws

install -m 644 "${REPO_DIR}/sshws/ovpn-ws.service" /etc/systemd/system/ovpn-ws.service
install -m 644 "${REPO_DIR}/sshws/ohp-ssh.service" /etc/systemd/system/ohp-ssh.service
install -m 644 "${REPO_DIR}/sshws/ohp-openvpn.service" /etc/systemd/system/ohp-openvpn.service

systemctl daemon-reload
for _svc in ovpn-ws ohp-ssh ohp-openvpn; do
    (systemctl enable "$_svc" && systemctl restart "$_svc") >/dev/null 2>&1 || true
done
