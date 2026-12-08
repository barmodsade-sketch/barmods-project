'use strict';

const { esc } = require('./telegram');

function kb(rows) {
  return { reply_markup: { inline_keyboard: rows } };
}

function btn(text, cb) {
  return { text, callback_data: cb };
}

function maskToken(tok) {
  const s = String(tok || '');
  if (!s) return 'BELUM DIATUR';
  if (s.length <= 10) return '****';
  return `${s.slice(0, 6)}...${s.slice(-4)}`;
}

function licenseMenuKb() {
  return kb([
    [btn('+ Add IP (Manual)', 'w:lic_add'), btn('+ Quick Add (Preset)', 'm:lic_quick')],
    [btn('Auto-Add IP VPS Bot', 'm:lic_autovps'), btn('Renew / Perpanjang IP', 'w:lic_renew')],
    [btn('Daftar Lisensi IP', 'a:lic_list'), btn('Cek Status IP', 'w:lic_check')],
    [btn('Hapus / Cabut IP', 'w:lic_del'), btn('Bersihkan IP Expired', 'c:lic_purge')],
    [btn('Mode Otomatis & Voucher', 'm:lic_auto'), btn('Pengaturan GitHub', 'm:lic_gh')],
    [btn('<< Menu Utama', 'm:home')],
  ]);
}

function licenseQuickKb() {
  return kb([
    [btn('7 Hari', 'lq:7'), btn('14 Hari', 'lq:14'), btn('30 Hari', 'lq:30')],
    [btn('60 Hari', 'lq:60'), btn('90 Hari', 'lq:90'), btn('365 Hari', 'lq:365')],
    [btn('LIFETIME (Permanen)', 'lq:LIFETIME')],
    [btn('<< Lisensi IP', 'm:lic'), btn('<< Utama', 'm:home')],
  ]);
}

function licenseAutoVpsKb(hasActive, totalCount) {
  const rows = [];
  if (hasActive) {
    rows.push(
      [btn('VPS Aktif (30 Hari)', 'lav:one:30'), btn('VPS Aktif (365 Hari)', 'lav:one:365')],
      [btn('VPS Aktif (LIFETIME)', 'lav:one:LIFETIME')]
    );
  }
  if (totalCount > 1) {
    rows.push(
      [btn(`Semua ${totalCount} VPS (30 Hari)`, 'lav:all:30'), btn(`Semua ${totalCount} VPS (LIFETIME)`, 'lav:all:LIFETIME')]
    );
  }
  rows.push([btn('<< Lisensi IP', 'm:lic'), btn('<< Utama', 'm:home')]);
  return kb(rows);
}

function licenseAutoModeKb(auto) {
  return kb([
    [btn('+ Buat Voucher Lisensi', 'w:lic_vadd'), btn('Daftar Voucher', 'a:lic_vlist')],
    [btn('Hapus Voucher', 'w:lic_vdel')],
    [btn(auto.autoTrialEnabled ? 'Matikan Auto-Trial User' : 'Aktifkan Auto-Trial User', 'a:lic_ttog'), btn(`Durasi Trial (${auto.autoTrialDays}h)`, 'w:lic_tdays')],
    [btn(auto.autoCleanExpired ? 'Matikan Auto-Clean Expired' : 'Aktifkan Auto-Clean Expired', 'a:lic_ctog')],
    [btn('<< Lisensi IP', 'm:lic'), btn('<< Utama', 'm:home')],
  ]);
}

function licenseGitHubKb() {
  return kb([
    [btn('Cek Koneksi & Status GitHub', 'a:lic_ghst')],
    [btn('Atur GitHub Token (PAT)', 'w:lic_ghtok'), btn('Atur Repo (owner/repo)', 'w:lic_ghrepo')],
    [btn('Atur Branch', 'w:lic_ghbranch'), btn('Atur Path File Lisensi', 'w:lic_ghpath')],
    [btn('<< Lisensi IP', 'm:lic'), btn('<< Utama', 'm:home')],
  ]);
}

function formatLicenseOverview(ghCfg, auto) {
  const tokBadge = ghCfg.token ? '● Terpasang' : '○ Belum diatur';
  return [
    '<b>♥ LISENSI IP GITHUB MANAGER ♥</b>',
    '<code>──────────────────────────────────</code>',
    `<b>Repo</b>       : <code>${esc(ghCfg.repo)}</code> (${esc(ghCfg.branch)})`,
    `<b>File</b>       : <code>${esc(ghCfg.filePath)}</code>`,
    `<b>GH Token</b>   : ${tokBadge}`,
    '<code>──────────────────────────────────</code>',
    `<b>Auto-Trial</b> : ${auto.autoTrialEnabled ? `● ON (${auto.autoTrialDays} hari, ${auto.claimedCount} klaim)` : '○ OFF'}`,
    `<b>Voucher</b>    : <b>${auto.voucherCount}</b> kode aktif`,
    `<b>Auto-Clean</b> : ${auto.autoCleanExpired ? '● ON (tiap 6 jam)' : '○ OFF'}`,
    '<code>──────────────────────────────────</code>',
    '<i>Perintah cepat admin:</i> <code>/addip IP HARI [NAMA]</code>',
    '<i>Mode otomatis user:</i> <code>/claim KODE IP [NAMA]</code> atau <code>/daftarip IP [NAMA]</code>',
  ].join('\n');
}

function formatLicenseList(res) {
  const list = (res && Array.isArray(res.entries)) ? res.entries : [];
  const activeCnt = list.filter((e) => e.status === 'ACTIVE' || e.status === 'LIFETIME').length;
  const expCnt = list.length - activeCnt;
  const lines = [
    `<b>♥ DAFTAR LISENSI IP (${list.length} | Aktif: ${activeCnt} | Exp: ${expCnt}) ♥</b>`,
    `<code>${esc(res.repo)}/${esc(res.filePath)}</code>`,
    '<code>──────────────────────────────────</code>',
  ];
  if (list.length === 0) {
    lines.push('Belum ada IP terdaftar di file lisensi GitHub.');
    return lines.join('\n');
  }
  for (const e of list.slice(0, 50)) {
    const dot = e.status === 'EXPIRED' ? '○' : '●';
    const rem = e.status === 'LIFETIME' ? 'LIFETIME' : (e.status === 'EXPIRED' ? `EXPIRED ${e.expDate}` : `${e.expDate} (${e.daysLeft}h)`);
    lines.push(`${dot} <code>${esc(e.ip)}</code> | <b>${esc(e.client)}</b> | ${esc(rem)}`);
  }
  if (list.length > 50) lines.push(`\n...dan ${list.length - 50} IP lainnya.`);
  return lines.join('\n');
}

function formatLicenseEntry(entry, installCmd = '', title = 'LISENSI IP AKTIF') {
  if (!entry) return '<b>IP Tidak Terdaftar</b>\nIP tersebut belum ada di file lisensi GitHub.';
  const dur = entry.status === 'LIFETIME'
    ? 'LIFETIME (Permanen)'
    : (entry.status === 'EXPIRED' ? `${entry.expDate} (EXPIRED)` : `${entry.expDate} (sisa ${entry.daysLeft} hari)`);
  const lines = [
    `<b>♥ ${esc(title)} ♥</b>`,
    '<code>──────────────────────────────────</code>',
    `<b>IP VPS</b>  : <code>${esc(entry.ip)}</code>`,
    `<b>Client</b>  : <b>${esc(entry.client)}</b>`,
    `<b>Status</b>  : ${entry.status === 'EXPIRED' ? '○ EXPIRED' : '● AKTIF'}`,
    `<b>Durasi</b>  : <code>${esc(dur)}</code>`,
  ];
  if (installCmd && entry.status !== 'EXPIRED') {
    lines.push('<code>──────────────────────────────────</code>');
    lines.push(`<b>Perintah Install VPS:</b>\n<code>${esc(installCmd)}</code>`);
  }
  return lines.join('\n');
}

function formatVoucherList(vouchers) {
  const lines = [
    `<b>♥ DAFTAR VOUCHER LISENSI (${vouchers.length}) ♥</b>`,
    '<code>──────────────────────────────────</code>',
  ];
  if (vouchers.length === 0) {
    lines.push('Belum ada kode voucher. Klik <b>+ Buat Voucher Lisensi</b>.');
    return lines.join('\n');
  }
  for (const v of vouchers.slice(-30).reverse()) {
    const dur = v.lifetime ? 'LIFETIME' : `${v.days} hari`;
    const active = v.usedCount < v.maxUses;
    lines.push(`${active ? '●' : '○'} <code>${esc(v.code)}</code> | ${esc(dur)} | Pakai: ${v.usedCount}/${v.maxUses}`);
  }
  lines.push('\n<i>Cara pakai user:</i> <code>/claim KODE IP_VPS [NAMA]</code>');
  return lines.join('\n');
}

function formatGitHubStatus(ghCfg, listRes = null) {
  const lines = [
    '<b>♥ PENGATURAN LISENSI GITHUB ♥</b>',
    '<code>──────────────────────────────────</code>',
    `<b>Repo</b>     : <code>${esc(ghCfg.repo)}</code>`,
    `<b>Branch</b>   : <code>${esc(ghCfg.branch)}</code>`,
    `<b>File</b>     : <code>${esc(ghCfg.filePath)}</code>`,
    `<b>GH Token</b> : <code>${esc(maskToken(ghCfg.token))}</code>`,
  ];
  if (listRes) {
    lines.push(`<b>Koneksi</b>  : ● TERHUBUNG (${listRes.count} IP terdaftar)`);
  }
  return lines.join('\n');
}

module.exports = {
  licenseMenuKb,
  licenseQuickKb,
  licenseAutoVpsKb,
  licenseAutoModeKb,
  licenseGitHubKb,
  formatLicenseOverview,
  formatLicenseList,
  formatLicenseEntry,
  formatVoucherList,
  formatGitHubStatus,
};
