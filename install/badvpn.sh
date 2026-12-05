#!/usr/bin/env bash
set -euo pipefail

BADVPN_BIN="/usr/local/bin/badvpn-udpgw"
if [[ ! -x "$BADVPN_BIN" && -x /usr/bin/badvpn-udpgw ]]; then
    BADVPN_BIN="/usr/bin/badvpn-udpgw"
fi
if [[ ! -x "$BADVPN_BIN" ]]; then
    tmpd=$(mktemp -d)
    trap '[[ -n "${tmpd:-}" ]] && rm -rf -- "$tmpd"' EXIT
    git clone --depth 1 https://github.com/ambrop72/badvpn.git "${tmpd}/badvpn"
    mkdir -p "${tmpd}/badvpn/build"
    (
        cd "${tmpd}/badvpn/build"
        cmake .. -DCMAKE_POLICY_VERSION_MINIMUM=3.5 -DBUILD_NOTHING_BY_DEFAULT=1 -DBUILD_UDPGW=1 > /dev/null
        make install > /dev/null
    )
    BADVPN_BIN="/usr/local/bin/badvpn-udpgw"
fi

for PORT in 7100 7200 7300; do
cat <<EOF > "/etc/systemd/system/badvpn-${PORT}.service"
[Unit]
Description=BadVPN UDP Gateway Port ${PORT}
After=network.target

[Service]
User=nobody
Group=nogroup
LimitNOFILE=131072
LogRateLimitIntervalSec=30s
LogRateLimitBurst=100
ExecStart=${BADVPN_BIN} --listen-addr 127.0.0.1:${PORT} --max-clients 1000 --max-connections-for-client 64
Restart=always
RestartSec=2s

[Install]
WantedBy=multi-user.target
EOF
chmod 644 "/etc/systemd/system/badvpn-${PORT}.service"
done
systemctl daemon-reload
for PORT in 7100 7200 7300; do
    systemctl enable "badvpn-${PORT}" > /dev/null 2>&1 && systemctl restart "badvpn-${PORT}" > /dev/null 2>&1
done
