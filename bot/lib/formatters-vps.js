'use strict';

const { esc } = require('./telegram');

function fmtBytes(bytes) {
  const b = Number(bytes || 0);
  if (b >= 1099511627776) return `${(b / 1099511627776).toFixed(2)} TB`;
  if (b >= 1073741824) return `${(b / 1073741824).toFixed(2)} GB`;
  if (b >= 1048576) return `${(b / 1048576).toFixed(2)} MB`;
  if (b >= 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${b} B`;
}

function formatOnlineUsers(title, d) {
  const online = (d && Array.isArray(d.online_users)) ? d.online_users : [];
  const total = Number((d && d.total_count) || 0);
  const lines = [
    `<b>♥ ${esc(title)} (${online.length}/${total} ONLINE) ♥</b>`,
    '<code>──────────────────────────────────</code>',
  ];
  if (online.length === 0) {
    lines.push('Tidak ada user yang sedang online saat ini.');
    return lines.join('\n');
  }
  for (const u of online.slice(0, 45)) {
    const tag = u.proto ? `[${String(u.proto).toUpperCase()}] ` : '';
    const lim = Number(u.limit_ip || 0) === 0 ? 'Unl' : u.limit_ip;
    const qStr = `${fmtBytes(u.used_bytes)}/${Number(u.quota_gb || 0) === 0 ? 'Unl' : `${u.quota_gb}G`}`;
    lines.push(`● ${esc(tag)}<code>${esc(u.username)}</code> | ${u.online_ip || 0}/${lim} IP | ${esc(qStr)}`);
  }
  return lines.join('\n');
}

function formatMonitor(d) {
  const load = (d && d.load_avg) || {};
  const mem = (d && d.memory) || {};
  const swp = (d && d.swap) || {};
  const disk = (d && d.disk) || {};
  const procs = (d && Array.isArray(d.top_processes)) ? d.top_processes : [];
  const lines = [
    '<b>♥ LIVE MONITOR SYSTEM ♥</b>',
    '<code>──────────────────────────────────</code>',
    `<b>CPU</b>      : ${esc(d.cpu_usage || '-')}`,
    `<b>Load Avg</b> : <code>${esc(load.text || '-')}</code>`,
    `<b>Uptime</b>   : ${esc(d.uptime || '-')}`,
    `<b>RAM</b>      : ${esc(mem.human || '-')}`,
    `<b>Swap</b>     : ${esc(swp.human || '-')}`,
    `<b>Disk /</b>   : ${esc(disk.human || '-')}`,
  ];
  if (procs.length > 0) {
    lines.push('<code>──────────────────────────────────</code>');
    lines.push('<b>Top Proses (RAM):</b>');
    for (const p of procs.slice(0, 10)) {
      lines.push(`<code>${esc(String(p.pid).padStart(6))}</code> ${esc(p.comm)} — CPU ${esc(p.cpu_pct)}% | RAM ${esc(p.mem_pct)}%`);
    }
  }
  return lines.join('\n');
}

function formatSpeedtest(d) {
  const lines = [
    '<b>♥ SPEEDTEST (OOKLA) ♥</b>',
    '<code>──────────────────────────────────</code>',
    `<b>ISP</b>      : ${esc(d.isp || '-')}`,
    `<b>Server</b>   : ${esc(d.server_name || '-')} (${esc(d.server_location || '-')})`,
    `<b>Ping</b>     : <code>${esc(d.ping_ms)} ms</code> (Jitter: ${esc(d.jitter_ms)} ms)`,
    `<b>Download</b> : <b>${esc(d.download_mbps)} Mbps</b>`,
    `<b>Upload</b>   : <b>${esc(d.upload_mbps)} Mbps</b>`,
    `<b>Loss</b>     : ${esc(d.packet_loss ?? 0)}%`,
  ];
  if (d.result_url) lines.push(`<b>Hasil</b>    : ${esc(d.result_url)}`);
  return lines.join('\n');
}

function formatSslInfo(d) {
  return [
    '<b>♥ INFO SERTIFIKAT SSL ♥</b>',
    '<code>──────────────────────────────────</code>',
    `<b>Domain</b>      : <code>${esc(d.domain || '-')}</code>`,
    `<b>Status</b>      : ${d.valid ? '● VALID' : '○ INVALID / EXPIRED'}${d.self_signed ? ' (Self-Signed)' : ''}`,
    `<b>Sisa Hari</b>   : <b>${esc(d.days_left ?? 0)} hari</b>`,
    `<b>Issuer</b>      : <code>${esc(d.issuer || '-')}</code>`,
    `<b>Berlaku</b>     : <code>${esc(d.not_before || '-')}</code>`,
    `<b>Kedaluwarsa</b> : <code>${esc(d.not_after || '-')}</code>`,
    `<b>File</b>        : <code>${esc(d.cert_file || '-')}</code>`,
  ].join('\n');
}

function formatAutoReboot(d) {
  const lines = [
    '<b>♥ JADWAL AUTO-REBOOT ♥</b>',
    '<code>──────────────────────────────────</code>',
    `<b>Status</b>   : ${d.enabled ? '● ON' : '○ OFF'}`,
    `<b>Jadwal</b>   : <code>${esc(d.schedule || 'OFF')}</code>`,
    `<b>Timezone</b> : <code>${esc(d.timezone || '-')}</code>`,
    `<b>Waktu</b>    : <code>${esc(d.server_time || '-')}</code>`,
  ];
  if (d.recent_logs) {
    lines.push('<code>──────────────────────────────────</code>');
    lines.push(`<pre>${esc(d.recent_logs)}</pre>`);
  }
  return lines.join('\n');
}

function formatTelegramAlert(d) {
  return [
    '<b>♥ NOTIFIKASI TELEGRAM VPS ♥</b>',
    '<code>──────────────────────────────────</code>',
    `<b>Status</b>  : ${d.enabled ? '● AKTIF' : '○ NONAKTIF'}`,
    `<b>Token</b>   : <code>${esc(d.has_token ? (d.token_masked || 'terpasang') : 'belum diatur')}</code>`,
    `<b>Chat ID</b> : <code>${esc(d.chat_id || 'belum diatur')}</code>`,
  ].join('\n');
}

function formatApiStatus(d) {
  return [
    '<b>♥ STATUS REST API VPS ♥</b>',
    '<code>──────────────────────────────────</code>',
    `<b>Status</b>       : ${d.status === 'active' ? '● ACTIVE' : '○ INACTIVE'}`,
    `<b>Versi</b>        : <code>v${esc(d.version || '-')}</code>`,
    `<b>Scope</b>        : <code>${esc(d.scope || '-')}</code>`,
    `<b>Base URL</b>     : <code>${esc(d.base_url || '-')}</code>`,
    `<b>Local Bind</b>   : <code>${esc(d.local_bind || '-')}</code>`,
    `<b>Max Children</b> : <code>${esc(d.max_children || 32)}</code>`,
    `<b>API Key</b>      : <code>${esc(d.api_key_masked || '-')}</code>`,
    `<b>IP Allowlist</b> : <code>${esc(d.allow_ips || 'Any (semua IP)')}</code>`,
    `<b>CORS Origins</b> : <code>${esc(d.cors_origins || 'disabled')}</code>`,
  ].join('\n');
}

function formatApiEndpoints(d) {
  const eps = (d && d.endpoints) || {};
  const lines = [
    `<b>♥ DAFTAR ENDPOINT API (v${esc(d.version || '-')}, ${esc(d.scope || 'full-vps')}) ♥</b>`,
    '<code>──────────────────────────────────</code>',
  ];
  for (const [group, list] of Object.entries(eps)) {
    if (!Array.isArray(list)) continue;
    lines.push(`<b>${esc(group.toUpperCase())} (${list.length})</b>`);
    for (const item of list) {
      lines.push(`  <code>${esc(item)}</code>`);
    }
  }
  return lines.join('\n');
}

function formatApiError(err, heading = 'Terjadi Kesalahan') {
  const msg = String((err && err.message) || err || 'Unknown error');
  const isNotFound = (err && err.status === 404) || /endpoint not found/i.test(msg);
  const lines = [`<b>${esc(heading)}</b>`, `<code>${esc(msg)}</code>`];
  if (isNotFound) {
    lines.push(
      '',
      '<i>Catatan: Endpoint ini membutuhkan tunnel-api terbaru di VPS. Pastikan repo/file tun-main di VPS sudah diperbarui (termasuk api/tunnel-api-handler &amp; menu/vps-mgr), lalu jalankan <code>bash update.sh</code> dan <code>systemctl restart tunnel-api</code>.</i>'
    );
  }
  return lines.join('\n');
}

module.exports = {
  fmtBytes,
  formatOnlineUsers,
  formatMonitor,
  formatSpeedtest,
  formatSslInfo,
  formatAutoReboot,
  formatTelegramAlert,
  formatApiStatus,
  formatApiEndpoints,
  formatApiError,
};
