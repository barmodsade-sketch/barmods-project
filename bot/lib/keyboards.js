'use strict';

function kb(rows) {
  return { reply_markup: { inline_keyboard: rows } };
}

function btn(text, cb) {
  return { text, callback_data: cb };
}

function mainMenuKb(hasServer) {
  if (!hasServer) {
    return kb([
      [btn('+ Tambah VPS Pertama', 'srv:add')],
      [btn('Lisensi IP (GitHub)', 'm:lic')],
    ]);
  }
  return kb([
    [btn('SSH / OpenVPN', 'm:ssh'), btn('Xray Manager', 'm:xray')],
    [btn('Backup & Restore', 'm:backup'), btn('Monitoring & Info', 'm:mon')],
    [btn('Maintenance & SSL', 'm:maint'), btn('Settings & Config', 'm:cfg')],
    [btn('Extra Packages', 'm:extra'), btn('Multi-VPS & Update', 'm:srv')],
    [btn('Lisensi IP (GitHub)', 'm:lic'), btn('Refresh Dashboard', 'm:home')],
  ]);
}

function sshMenuKb() {
  return kb([
    [btn('+ Create SSH', 'w:ssh_create'), btn('Trial SSH', 'w:ssh_trial')],
    [btn('List & Online', 'a:ssh_list'), btn('User Online SSH', 'a:ssh_online')],
    [btn('Detail Akun', 'w:ssh_detail'), btn('Ubah Password', 'w:ssh_pass')],
    [btn('Renew Akun', 'w:ssh_renew'), btn('Edit Limit IP/GB', 'w:ssh_limit')],
    [btn('Lock Akun', 'w:ssh_lock'), btn('Unlock Akun', 'w:ssh_unlock')],
    [btn('Kick User SSH', 'w:ssh_kick'), btn('Hapus Akun SSH', 'w:ssh_del')],
    [btn('Akun Terkunci', 'a:ssh_locked'), btn('Akun Expired', 'a:ssh_expired')],
    [btn('Profil OpenVPN (.ovpn)', 'a:ovpn_list'), btn('Rebuild SSH DB', 'a:ssh_rebuild')],
    [btn('<< Menu Utama', 'm:home')],
  ]);
}

function xrayProtoKb() {
  return kb([
    [btn('VMess', 'xp:vmess'), btn('VLESS', 'xp:vless')],
    [btn('Trojan', 'xp:trojan'), btn('Shadowsocks', 'xp:shadowsocks')],
    [btn('List Semua Xray', 'a:xray_all'), btn('User Online Xray', 'a:xray_online')],
    [btn('Xray Terkunci', 'a:xray_locked'), btn('Xray Expired', 'a:xray_expired')],
    [btn('Cek Protokol User', 'w:xray_protos'), btn('Sync Xray', 'a:xray_sync')],
    [btn('<< Menu Utama', 'm:home')],
  ]);
}

function xrayActionsKb(proto) {
  return kb([
    [btn(`+ Create ${proto.toUpperCase()}`, `wx:create:${proto}`), btn(`Trial ${proto.toUpperCase()}`, `wx:trial:${proto}`)],
    [btn('List Member', `ax:list:${proto}`), btn('User Online', `ax:online:${proto}`)],
    [btn('Detail & Links', `wx:detail:${proto}`), btn('Renew Akun', `wx:renew:${proto}`)],
    [btn('Edit Limit IP/GB', `wx:limit:${proto}`), btn('Lock Akun', `wx:lock:${proto}`)],
    [btn('Unlock Akun', `wx:unlock:${proto}`), btn('Hapus Akun', `wx:del:${proto}`)],
    [btn('<< Pilih Protokol', 'm:xray'), btn('<< Utama', 'm:home')],
  ]);
}

function backupMenuKb() {
  return kb([
    [btn('+ Buat Backup (AES-256)', 'w:bak_create')],
    [btn('Restore Backup (URL / UID)', 'w:bak_restore')],
    [btn('Daftar Backup Tersimpan', 'a:bak_list')],
    [btn('Hapus 1 Backup (UID)', 'w:bak_del'), btn('Hapus Semua Backup', 'c:bak_del_all')],
    [btn('<< Menu Utama', 'm:home')],
  ]);
}

function monitoringMenuKb() {
  return kb([
    [btn('System Info', 'a:sys_info'), btn('Live Monitor (CPU/RAM)', 'a:monitor')],
    [btn('Running Services (32+)', 'a:services'), btn('Speedtest Ookla', 'a:speedtest')],
    [btn('Bandwidth / Traffic', 'a:bandwidth'), btn('Info Service Port', 'a:ports')],
    [btn('Info Sertifikat SSL', 'a:ssl_info'), btn('Check Pointing Domain', 'w:dom_point')],
    [btn('Status Lisensi VPS', 'a:vps_lic'), btn('Lihat Logs VPS (7 Log)', 'm:logs')],
    [btn('<< Menu Utama', 'm:home')],
  ]);
}

function logsMenuKb() {
  return kb([
    [btn('Log Limit Guard', 'lg:limit'), btn('Log Akses API', 'lg:api')],
    [btn('Log Bot Panel', 'lg:bot')],
    [btn('Log Auto-Reboot', 'lg:reboot'), btn('Log Xray Access', 'lg:xray')],
    [btn('Log Install', 'lg:install'), btn('Log Update', 'lg:update')],
    [btn('<< Monitoring', 'm:mon'), btn('<< Utama', 'm:home')],
  ]);
}

function maintenanceMenuKb() {
  return kb([
    [btn('Restart Semua Service', 'a:restart_all'), btn('Kontrol Per-Service', 'm:svcs')],
    [btn('Rebuild Services', 'a:rebuild'), btn('Fix HAProxy', 'a:fix_hap')],
    [btn('Clear Cache RAM', 'a:clear_cache'), btn('Clear Cache File', 'a:clear_cache_f')],
    [btn('Clear Logs', 'a:clear_logs'), btn('Hapus Semua Expired', 'c:purge_exp')],
    [btn('Run Limit Guard', 'a:run_guard'), btn('Fix Domain & SSL', 'a:dom_fix')],
    [btn('Renew SSL (Normal)', 'a:ssl_renew'), btn('Force Renew SSL', 'c:ssl_force')],
    [btn('Jadwal Auto-Reboot', 'm:autoreboot'), btn('Reboot VPS Sekarang', 'c:reboot')],
    [btn('Factory Reset VPS', 'w:factory_reset')],
    [btn('<< Menu Utama', 'm:home')],
  ]);
}

function servicePickerKb() {
  return kb([
    [btn('ssh', 'sp:ssh'), btn('ssh-ws', 'sp:ssh-ws'), btn('ovpn-ws', 'sp:ovpn-ws')],
    [btn('ohp-ssh', 'sp:ohp-ssh'), btn('ohp-openvpn', 'sp:ohp-openvpn'), btn('xray', 'sp:xray')],
    [btn('nginx', 'sp:nginx'), btn('haproxy', 'sp:haproxy'), btn('cron', 'sp:cron')],
    [btn('openvpn@server', 'sp:openvpn@server'), btn('openvpn@tcp', 'sp:openvpn@tcp')],
    [btn('badvpn-7100', 'sp:badvpn-7100'), btn('badvpn-7200', 'sp:badvpn-7200'), btn('badvpn-7300', 'sp:badvpn-7300')],
    [btn('vnstat', 'sp:vnstat'), btn('udp-custom', 'sp:udp-custom'), btn('slowdns', 'sp:slowdns')],
    [btn('tunnel-api', 'sp:tunnel-api'), btn('tunnel-bot', 'sp:tunnel-bot')],
    [btn('<< Maintenance', 'm:maint'), btn('<< Utama', 'm:home')],
  ]);
}

function serviceActionsKb(svc) {
  const rows = [
    [btn('Cek Status', `sa:${svc}:status`), btn('Restart', `sa:${svc}:restart`)],
  ];
  if (svc !== 'tunnel-api' && svc !== 'tunnel-bot') {
    rows.push([btn('Reload', `sa:${svc}:reload`), btn('Start', `sa:${svc}:start`), btn('Stop', `sa:${svc}:stop`)]);
  }
  rows.push([btn('<< Pilih Service', 'm:svcs'), btn('<< Maintenance', 'm:maint')]);
  return kb(rows);
}

function autoRebootKb() {
  return kb([
    [btn('Setiap Hari 00:00', 'ar:0'), btn('Setiap Hari 03:00', 'ar:3')],
    [btn('Atur Jam Custom (0-23)', 'w:ar_custom'), btn('Nonaktifkan Auto-Reboot', 'ar:off')],
    [btn('Set Timezone WIB', 'ar:wib')],
    [btn('<< Maintenance', 'm:maint')],
  ]);
}

function configMenuKb() {
  return kb([
    [btn('Lihat Semua Config', 'a:cfg_view'), btn('Lihat Banner SSH', 'a:banner_view')],
    [btn('Ubah Bug Host', 'wc:BUG_HOST'), btn('Ubah Script Name', 'wc:SCRIPT_NAME')],
    [btn('Ubah WS Response', 'wc:WS_RESPONSE'), btn('Ubah WS Color', 'wc:WS_RESPONSE_COLOR')],
    [btn('Ubah Banner SSH', 'w:banner'), btn('Ubah Backend URL', 'wc:BACKEND_URL')],
    [btn('Ubah Theme Panel', 'm:theme'), btn('Ubah Bentuk UI', 'm:shape')],
    [btn('Change Domain + SSL', 'w:dom_change')],
    [btn('Toggle Limit IP', 'tc:LIMIT_IP_ENABLED'), btn('Toggle Limit Kuota', 'tc:LIMIT_QUOTA_ENABLED')],
    [btn('Toggle Auto Lock', 'tc:AUTO_KILL_LOCK'), btn('Jam Auto Lock', 'wc:LOCK_HOURS')],
    [btn('Toggle Idle Timeout', 'tc:IDLE_DISCONNECT_ENABLED'), btn('Menit Idle Timeout', 'wc:IDLE_KICK_MINS')],
    [btn('Toggle Low-RAM Mode', 'tc:LOW_RAM_MODE'), btn('Tenggang Hapus Exp', 'wc:EXPIRED_PURGE_DAYS')],
    [btn('Toggle Auto Clean Log', 'tc:AUTO_CLEAN_LOGS'), btn('Interval Clean (Jam)', 'wc:AUTO_CLEAN_HOURS')],
    [btn('Notif Telegram VPS', 'm:tgvps'), btn('Kelola REST API VPS', 'm:apiadm')],
    [btn('<< Menu Utama', 'm:home')],
  ]);
}

function telegramAlertKb() {
  return kb([
    [btn('Lihat Status Notif', 'a:tgvps_get'), btn('Kirim Test Pesan', 'a:tgvps_test')],
    [btn('Atur Bot Token', 'w:tgvps_tok'), btn('Atur Chat ID', 'w:tgvps_cid')],
    [btn('Aktifkan Notif', 'tgv:1'), btn('Nonaktifkan Notif', 'tgv:0')],
    [btn('<< Settings', 'm:cfg'), btn('<< Utama', 'm:home')],
  ]);
}

function apiAdminKb() {
  return kb([
    [btn('Status REST API', 'a:api_st'), btn('Daftar Endpoint API', 'a:api_eps')],
    [btn('Atur IP Allowlist', 'w:api_ips'), btn('Atur CORS Origins', 'w:api_cors')],
    [btn('Atur Max Children', 'w:api_mc'), btn('Rotasi API Key VPS', 'c:api_rot')],
    [btn('<< Settings', 'm:cfg'), btn('<< Utama', 'm:home')],
  ]);
}

function ovpnProfilesKb(profiles = []) {
  const rows = [];
  for (const p of profiles.slice(0, 20)) {
    rows.push([btn(`Unduh ${p.filename} (${p.size_human})`, `ovpn:${p.filename}`)]);
  }
  rows.push([btn('<< Menu SSH', 'm:ssh'), btn('<< Utama', 'm:home')]);
  return kb(rows);
}

function themePickerKb() {
  return kb([
    [btn('Rose Love', 'th:rose'), btn('Blue', 'th:blue'), btn('Cyan', 'th:cyan')],
    [btn('Purple', 'th:purple'), btn('Green', 'th:green'), btn('Red', 'th:red')],
    [btn('Yellow', 'th:yellow')],
    [btn('<< Settings', 'm:cfg')],
  ]);
}

function shapePickerKb() {
  return kb([
    [btn('Love / Heart (♥)', 'sh:love'), btn('Bulet / Oval (◉)', 'sh:circle')],
    [btn('Kotak / Box (■)', 'sh:box'), btn('Segitiga / Pyramid (▲)', 'sh:triangle')],
    [btn('Diamond / Ketupat (◆)', 'sh:diamond'), btn('Hexagon / Cyber (⬢)', 'sh:hexagon')],
    [btn('<< Settings', 'm:cfg')],
  ]);
}

function extraMenuKb() {
  return kb([
    [btn('Status & SlowDNS PubKey', 'a:extra_st')],
    [btn('Install UDP Custom', 'eu:install'), btn('Restart UDP Custom', 'eu:restart')],
    [btn('Uninstall UDP Custom', 'c:eu_uninst')],
    [btn('Install SlowDNS', 'w:sdns_inst'), btn('Restart SlowDNS', 'es:restart')],
    [btn('Ubah NS SlowDNS', 'w:sdns_ns'), btn('Ubah DNS SlowDNS', 'w:sdns_dns')],
    [btn('Regen PubKey SlowDNS', 'es:regen-key'), btn('Uninstall SlowDNS', 'c:es_uninst')],
    [btn('<< Menu Utama', 'm:home')],
  ]);
}

function serversMenuKb(servers, activeId) {
  const rows = [];
  for (const s of servers) {
    const mark = s.id === activeId ? '● ' : '○ ';
    if (s.isLocal) {
      rows.push([btn(`${mark}${s.name} [Lokal]`, `srv:use:${s.id}`), btn('Sync API', 'srv:sync_local')]);
    } else {
      rows.push([btn(`${mark}${s.name}`, `srv:use:${s.id}`), btn('Hapus', `srv:del:${s.id}`)]);
    }
  }
  rows.push([btn('+ Tambah VPS Baru', 'srv:add'), btn('Cek Health VPS', 'a:health')]);
  rows.push([btn('Cek Update Script', 'a:upd_chk'), btn('Jalankan Update VPS', 'c:upd_run')]);
  rows.push([btn('<< Menu Utama', 'm:home')]);
  return kb(rows);
}

function confirmKb(yesCb, backCb) {
  return kb([
    [btn('Ya, Lanjutkan', yesCb), btn('Batal', backCb)],
  ]);
}

function cancelKb(backCb = 'm:home') {
  return kb([[btn('Batal', backCb)]]);
}

function backKb(backCb = 'm:home', label = '<< Kembali') {
  return kb([[btn(label, backCb)], [btn('<< Menu Utama', 'm:home')]]);
}

module.exports = {
  mainMenuKb,
  sshMenuKb,
  xrayProtoKb,
  xrayActionsKb,
  backupMenuKb,
  monitoringMenuKb,
  logsMenuKb,
  maintenanceMenuKb,
  servicePickerKb,
  serviceActionsKb,
  autoRebootKb,
  configMenuKb,
  telegramAlertKb,
  apiAdminKb,
  ovpnProfilesKb,
  themePickerKb,
  shapePickerKb,
  extraMenuKb,
  serversMenuKb,
  confirmKb,
  cancelKb,
  backKb,
};
