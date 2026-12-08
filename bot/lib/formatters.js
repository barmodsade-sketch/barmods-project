'use strict';

const { esc } = require('./telegram');
const vpsFmt = require('./formatters-vps');
const { fmtBytes } = vpsFmt;

function fmtLimit(val, unit) {
  return Number(val || 0) === 0 ? 'Unlimited' : `${val} ${unit}`;
}

function dot(ok) {
  return ok ? '●' : '○';
}

function formatDashboard(server, info, sysErr = '') {
  const lines = [
    '<b>♥ DOCTOR BARMODS TUNNEL BOT ♥</b>',
    '<code>──────────────────────────────────</code>',
  ];
  if (!server) {
    lines.push('Belum ada VPS yang terhubung.');
    lines.push('Klik <b>Multi-VPS & Update -> Tambah VPS</b> untuk menghubungkan API VPS Anda.');
    return lines.join('\n');
  }

  lines.push(`<b>VPS Aktif</b> : ${esc(server.name)}`);
  if (server.isLocal) {
    lines.push('<b>Mode</b>      : ● Terintegrasi Lokal (Auto-Sync API Key)');
  }
  if (sysErr) {
    lines.push(`<b>Status</b>    : ○ Offline / Error`);
    lines.push(`<b>Detail</b>    : <code>${esc(sysErr)}</code>`);
    lines.push('\nPeriksa layanan <code>tunnel-api</code> atau URL & API Key VPS.');
    return lines.join('\n');
  }

  const svcs = info.services || {};
  const coreOk =
    svcs.ssh === 'active' &&
    svcs['ssh-ws'] === 'active' &&
    svcs.nginx === 'active' &&
    svcs.haproxy === 'active' &&
    svcs.xray === 'active';
  const acc = info.accounts || {};

  lines.push(`<b>Domain</b>    : <code>${esc(info.domain || '-')}</code>`);
  lines.push(`<b>IP Server</b> : <code>${esc(info.ip || '-')}</code>`);
  lines.push(`<b>Versi API</b> : <code>v${esc(info.version || '-')}</code>`);
  lines.push(`<b>Status</b>    : ${coreOk ? '● ALL OK' : '○ DEGRADED'}`);
  lines.push('<code>──────────────────────────────────</code>');
  lines.push(
    `<b>Layanan</b>   : ${dot(svcs.ssh === 'active')} SSH  ${dot(svcs['ssh-ws'] === 'active')} WS  ${dot(svcs.nginx === 'active')} Nginx  ${dot(svcs.haproxy === 'active')} HAProxy  ${dot(svcs.xray === 'active')} Xray`
  );
  lines.push(
    `<b>Akun</b>      : SSH <b>${acc.ssh || 0}</b> | VMess <b>${acc.vmess || 0}</b> | VLESS <b>${acc.vless || 0}</b> | Trojan <b>${acc.trojan || 0}</b> | SS <b>${acc.shadowsocks || 0}</b>`
  );
  lines.push('<code>──────────────────────────────────</code>');
  lines.push('Pilih menu di bawah untuk mengelola VPS:');
  return lines.join('\n');
}

function formatAccountHtml(acc) {
  if (!acc || typeof acc !== 'object') return 'Data akun kosong.';
  if (acc.type === 'ssh') {
    const p = acc.ports || {};
    const openssh = Array.isArray(p.openssh) ? p.openssh.join(', ') : '22, 109, 143, 442';
    const badvpn = Array.isArray(p.badvpn) ? p.badvpn.join(', ') : '7100, 7200, 7300';
    return [
      '<b>♥ AKUN SSH / OPENVPN ♥</b>',
      '<code>──────────────────────────────────</code>',
      `<b>Host</b>      : <code>${esc(acc.host || '-')}</code>`,
      `<b>IP</b>        : <code>${esc(acc.ip || '-')}</code>`,
      `<b>Username</b>  : <code>${esc(acc.username || '-')}</code>`,
      `<b>Password</b>  : <code>${esc(acc.password || '-')}</code>`,
      `<b>Status</b>    : ${esc(acc.status || 'ACTIVE')}`,
      `<b>Limit IP</b>  : ${esc(fmtLimit(acc.limit_ip, 'IP'))}`,
      `<b>Kuota</b>     : ${esc(fmtLimit(acc.quota_gb, 'GB'))} (Pakai: ${esc(fmtBytes(acc.used_bytes))})`,
      `<b>Expired</b>   : <code>${esc(acc.exp_date || '-')}</code>`,
      '<code>──────────────────────────────────</code>',
      `<b>OpenSSH</b>   : <code>${esc(openssh)}</code>`,
      `<b>SSH WS</b>    : <code>${p.ssh_ws_http || 80} / ${p.ssh_ws_https || 443}</code>`,
      `<b>SSH SSL</b>   : <code>${p.ssh_ssl || 443}</code>`,
      `<b>OHP</b>       : <code>SSH ${p.ohp_ssh || 8181} | OVPN ${p.ohp_ovpn || 8383}</code>`,
      `<b>OpenVPN</b>   : <code>UDP ${p.ovpn_udp || 1194} | TCP ${p.ovpn_tcp || 1194} | SSL ${p.ovpn_ssl || 990}</code>`,
      `<b>BadVPN</b>    : <code>${esc(badvpn)}</code>`,
    ].join('\n');
  }

  const proto = String(acc.proto || 'xray').toUpperCase();
  const links = acc.links || {};
  const lines = [
    `<b>♥ AKUN XRAY ${esc(proto)} ♥</b>`,
    '<code>──────────────────────────────────</code>',
    `<b>Host</b>      : <code>${esc(acc.host || '-')}</code>`,
    `<b>Username</b>  : <code>${esc(acc.username || '-')}</code>`,
    `<b>UUID/Pass</b> : <code>${esc(acc.uuid || '-')}</code>`,
    `<b>Status</b>    : ${esc(acc.status || 'ACTIVE')}`,
    `<b>Limit IP</b>  : ${esc(fmtLimit(acc.limit_ip, 'IP'))}`,
    `<b>Kuota</b>     : ${esc(fmtLimit(acc.quota_gb, 'GB'))} (Pakai: ${esc(fmtBytes(acc.used_bytes))})`,
    `<b>Expired</b>   : <code>${esc(acc.exp_date || '-')}</code>`,
  ];

  const linkMap = [
    ['ws_tls', 'WS TLS'],
    ['ws_ntls', 'WS NTLS'],
    ['grpc', 'gRPC'],
    ['hu_tls', 'HTTPUp TLS'],
    ['hu_ntls', 'HTTPUp NTLS'],
    ['xhttp_tls', 'XHTTP TLS'],
    ['xhttp_ntls', 'XHTTP NTLS'],
    ['ss_direct', 'SS Direct'],
    ['ss_ws_tls', 'SS WS TLS'],
    ['ss_ws_ntls', 'SS WS NTLS'],
    ['ss_grpc', 'SS gRPC'],
  ];
  const present = linkMap.filter(([k]) => Boolean(links[k]));
  if (present.length > 0) {
    lines.push('<code>──────────────────────────────────</code>');
    for (const [k, lbl] of present) {
      lines.push(`<b>${esc(lbl)}</b>:\n<code>${esc(links[k])}</code>`);
    }
  }
  return lines.join('\n');
}

function formatUsersList(title, res) {
  const users = (res && Array.isArray(res.users)) ? res.users : [];
  const lines = [
    `<b>♥ ${esc(title)} (${users.length}) ♥</b>`,
    '<code>──────────────────────────────────</code>',
  ];
  if (users.length === 0) {
    lines.push('Tidak ada akun ditemukan.');
    return lines.join('\n');
  }
  const shown = users.slice(0, 45);
  for (const u of shown) {
    const tag = u.proto ? `[${String(u.proto).toUpperCase()}] ` : '';
    const qStr = `${fmtBytes(u.used_bytes)}/${Number(u.quota_gb || 0) === 0 ? 'Unl' : `${u.quota_gb}G`}`;
    const ipStr = `${u.online_ip || 0}/${Number(u.limit_ip || 0) === 0 ? 'Unl' : u.limit_ip} IP`;
    lines.push(
      `${dot(u.status === 'ACTIVE')} ${esc(tag)}<code>${esc(u.username)}</code> | ${esc(u.status)} | ${esc(qStr)} | ${esc(ipStr)} | Exp: ${esc(u.exp_date || '-')}`
    );
  }
  if (users.length > shown.length) {
    lines.push(`\n...dan ${users.length - shown.length} akun lainnya.`);
  }
  return lines.join('\n');
}

function formatSystemInfo(d) {
  return [
    '<b>♥ INFORMATION SYSTEM ♥</b>',
    '<code>──────────────────────────────────</code>',
    `<b>Client</b>   : ${esc(d.client_name)}`,
    `<b>Script</b>   : ${esc(d.script_name)} (v${esc(d.version)})`,
    `<b>OS</b>       : ${esc(d.os)}`,
    `<b>Kernel</b>   : <code>${esc(d.kernel)} (${esc(d.arch)})</code>`,
    `<b>CPU</b>      : ${esc(d.cpu_model)}`,
    `<b>CPU Load</b> : ${esc(d.cpu_usage)}`,
    `<b>RAM</b>      : ${esc(d.ram)}`,
    `<b>Disk</b>     : ${esc(d.disk)}`,
    `<b>Virt</b>     : ${esc(d.virt)}`,
    `<b>Uptime</b>   : ${esc(d.uptime)}`,
    `<b>IP</b>       : <code>${esc(d.ip)}</code>`,
    `<b>ISP</b>      : ${esc(d.isp)}`,
    `<b>Domain</b>   : <code>${esc(d.domain)}</code>`,
    `<b>Waktu</b>    : ${esc(d.server_time)}`,
  ].join('\n');
}

function formatServices(d) {
  const s = d.summary || {};
  const c = d.core || {};
  const o = d.openvpn || {};
  const x = d.xray || {};
  const e = d.extra || {};
  const xRow = (name, obj = {}) =>
    `  ${name}: ${dot(obj.ws_tls)}WS-TLS ${dot(obj.ws_ntls)}WS ${dot(obj.grpc)}gRPC ${dot(obj.hu)}HU ${dot(obj.xhttp)}XHTTP`;
  const ss = x.shadowsocks || {};

  const lines = [
    `<b>♥ RUNNING SERVICE MONITOR (${s.active || 0}/${s.total || 0} ON) ♥</b>`,
    '<code>──────────────────────────────────</code>',
    `<b>Core (${s.core_active || 0}/${s.core_total || 11})</b>`,
    `  ${dot(c.openssh)} OpenSSH  ${dot(c.ssh_ws)} SSH-WS  ${dot(c.ohp_ssh)} OHP-SSH  ${dot(c.ohp_ovpn)} OHP-OVPN`,
    `  ${dot(c.haproxy)} HAProxy  ${dot(c.nginx)} Nginx  ${dot(c.cron)} Cron  ${dot(c.tunnel_api)} REST-API`,
    `  BadVPN: ${dot(c.badvpn_7100)}7100  ${dot(c.badvpn_7200)}7200  ${dot(c.badvpn_7300)}7300`,
    `<b>OpenVPN (${s.ovpn_active || 0}/${s.ovpn_total || 4})</b>`,
    `  ${dot(o.udp)} UDP  ${dot(o.tcp)} TCP  ${dot(o.ssl)} SSL  ${dot(o.ws_ssl)} WS-SSL`,
    `<b>Xray Core (${s.xray_active || 0}/${s.xray_total || 18})</b>`,
    xRow('VMess', x.vmess),
    xRow('VLESS', x.vless),
    xRow('Trojan', x.trojan),
    `  Shadowsocks: ${dot(ss.ws)}WS ${dot(ss.non_ws)}Non-WS ${dot(ss.grpc)}gRPC`,
    '<b>Extra Packages</b>',
    `  UDP Custom: ${e.udp_custom && e.udp_custom.installed ? (e.udp_custom.active ? '● ON' : '○ OFF') : '─ Belum terpasang'}`,
    `  SlowDNS   : ${e.slowdns && e.slowdns.installed ? (e.slowdns.active ? '● ON' : '○ OFF') : '─ Belum terpasang'}`,
  ];
  if (e.tunnel_bot) {
    lines.push(`  Bot Panel : ${e.tunnel_bot.installed ? (e.tunnel_bot.active ? '● ON' : '○ OFF') : '─ Belum terpasang'}`);
  }
  return lines.join('\n');
}

function formatBandwidth(d) {
  return [
    '<b>♥ BANDWIDTH & TRAFFIC ♥</b>',
    '<code>──────────────────────────────────</code>',
    `<b>Interface</b> : <code>${esc(d.interface)} (${esc(d.speed)})</code>`,
    `<b>Hari Ini</b>  : <b>${esc(d.today_human)}</b>`,
    `<b>Kemarin</b>   : ${esc(d.yesterday_human)}`,
    `<b>Bulan Ini</b> : <b>${esc(d.month_human)}</b>`,
    `<b>Total RX</b>  : ${esc(d.rx_human)}`,
    `<b>Total TX</b>  : ${esc(d.tx_human)}`,
  ].join('\n');
}

function formatPorts(d) {
  const x = d.xray || {};
  const lines = [
    '<b>♥ INFO SERVICE PORT ♥</b>',
    '<code>──────────────────────────────────</code>',
    `<b>OpenSSH</b>      : <code>${esc((d.openssh || []).join(', '))}</code>`,
    `<b>SSH WS</b>       : <code>80 (HTTP), 443 (TLS), 2082 (internal)</code>`,
    `<b>SSH SSL</b>      : <code>${esc(d.ssh_ssl || 443)}</code>`,
    `<b>OHP</b>          : <code>SSH 8181 | OpenVPN 8383</code>`,
    `<b>BadVPN UDP</b>   : <code>${esc((d.badvpn_udpgw || []).join(', '))}</code>`,
    `<b>OpenVPN</b>      : <code>1194 UDP/TCP | 990 SSL | 443 /ovpn</code>`,
    `<b>Xray WS</b>      : <code>${esc(x.ws)}</code>`,
    `<b>Xray gRPC</b>    : <code>${esc(x.grpc)}</code>`,
    `<b>Xray HTTPUp</b>  : <code>${esc(x.httpupgrade)}</code>`,
    `<b>Xray XHTTP</b>   : <code>${esc(x.xhttp)}</code>`,
    `<b>Shadowsocks</b>  : <code>${esc(x.shadowsocks_direct || 8388)} Non-WS, /ss-ws, ss-grpc</code>`,
  ];
  if (d.extra && d.extra.udp_custom) lines.push(`<b>UDP Custom</b>   : <code>${esc(d.extra.udp_custom)}</code>`);
  if (d.extra && d.extra.slowdns) lines.push(`<b>SlowDNS</b>      : <code>${esc(d.extra.slowdns)}</code>`);
  return lines.join('\n');
}

function formatBackupList(d) {
  const list = (d && Array.isArray(d.backups)) ? d.backups : [];
  const lines = [
    `<b>♥ DAFTAR BACKUP TERSIMPAN (${list.length}) ♥</b>`,
    '<code>──────────────────────────────────</code>',
  ];
  if (list.length === 0) {
    lines.push('Belum ada file backup tersimpan di VPS.');
    return lines.join('\n');
  }
  for (let i = 0; i < list.length && i < 15; i += 1) {
    const b = list[i];
    lines.push(
      `<b>${i + 1}. ${esc(b.filename)}</b> (${esc(b.size_human)})\n   UID: <code>${esc(b.uid)}</code>\n   URL: <code>${esc(b.url)}</code>`
    );
  }
  return lines.join('\n');
}

function formatConfig(d) {
  const c = (d && d.config) || {};
  const onOff = (b) => (b ? '● ON' : '○ OFF');
  return [
    '<b>♥ KONFIGURASI VPS ♥</b>',
    '<code>──────────────────────────────────</code>',
    `<b>Script Name</b>  : <code>${esc(c.SCRIPT_NAME)}</code>`,
    `<b>Theme Panel</b>  : <code>${esc(c.THEME)}</code>`,
    `<b>Bentuk UI</b>    : <code>${esc(c.UI_STYLE || 'love')}</code>`,
    `<b>Bug Host</b>     : <code>${esc(c.BUG_HOST)}</code>`,
    `<b>WS Response</b>  : <code>${esc(c.WS_RESPONSE)}</code> (${esc(c.WS_RESPONSE_COLOR || 'polos')})`,
    `<b>Backend URL</b>  : <code>${esc(c.BACKEND_URL || 'belum diatur')}</code>`,
    '<code>──────────────────────────────────</code>',
    `<b>Limit IP</b>     : ${onOff(c.LIMIT_IP_ENABLED)}`,
    `<b>Limit Kuota</b>  : ${onOff(c.LIMIT_QUOTA_ENABLED)}`,
    `<b>Auto Lock</b>    : ${onOff(c.AUTO_KILL_LOCK)} (${c.LOCK_HOURS || 3} jam)`,
    `<b>Purge Exp</b>    : ${c.EXPIRED_PURGE_DAYS ?? 5} hari`,
    `<b>Idle Timeout</b> : ${onOff(c.IDLE_DISCONNECT_ENABLED)} (${c.IDLE_KICK_MINS || 5} menit)`,
    `<b>Auto Clean</b>   : ${onOff(c.AUTO_CLEAN_LOGS)} (${c.AUTO_CLEAN_HOURS || 6} jam)`,
    `<b>Low-RAM Mode</b> : ${onOff(c.LOW_RAM_MODE)}`,
    `<b>Auto-Reboot</b>  : ${esc(c.AUTO_REBOOT || 'OFF')}`,
  ].join('\n');
}

function formatExtraStatus(d) {
  const udp = d.udp_custom || {};
  const sd = d.slowdns || {};
  const lines = [
    '<b>♥ EXTRA PACKAGES (ADD-ONS) ♥</b>',
    '<code>──────────────────────────────────</code>',
    `<b>SSH UDP Custom</b> : ${esc(udp.status || 'NOT_INSTALLED')} (${esc(udp.ports || '1-65535/UDP')})`,
    `<b>SlowDNS DNSTT</b>  : ${esc(sd.status || 'NOT_INSTALLED')} (${esc(sd.ports || '53, 5300/UDP')})`,
  ];
  if (sd.ns_domain) lines.push(`<b>NS Domain</b>      : <code>${esc(sd.ns_domain)}</code>`);
  if (sd.dns_resolver) lines.push(`<b>DNS Resolver</b>   : <code>${esc(sd.dns_resolver)}</code>`);
  if (sd.public_key) lines.push(`<b>SlowDNS PubKey</b> :\n<code>${esc(sd.public_key)}</code>`);
  return lines.join('\n');
}

module.exports = {
  ...vpsFmt,
  formatDashboard,
  formatAccountHtml,
  formatUsersList,
  formatSystemInfo,
  formatServices,
  formatBandwidth,
  formatPorts,
  formatBackupList,
  formatConfig,
  formatExtraStatus,
};
