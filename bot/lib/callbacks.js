'use strict';

const { esc } = require('./telegram');
const { createTunnelClient } = require('./vps-api');
const fmt = require('./formatters');
const kb = require('./keyboards');
const { buildWizard } = require('./wizards');
const { handleLicenseCallback } = require('./license-handlers');

function maskApiKey(key) {
  const k = String(key || '').trim();
  if (!k) return '-';
  if (k.length <= 8) return `${k.slice(0, 2)}****`;
  return `${k.slice(0, 6)}...${k.slice(-4)}`;
}

async function handleSyncLocalVps(ctx, chatId, messageId) {
  const { store, clearSession, getClient, renderScreen } = ctx;
  clearSession(chatId);
  const synced = typeof store.syncLocalVps === 'function' ? store.syncLocalVps(true) : null;
  const srv = store.getActive();
  const menu = kb.serversMenuKb(store.list(), srv && srv.id);
  if (!synced) {
    await renderScreen(
      chatId,
      messageId,
      '<b>♥ SYNC API VPS LOKAL ♥</b>\nIntegrasi VPS lokal tidak aktif atau file <code>api.env</code> belum memiliki <code>API_KEY</code>.',
      menu
    );
    return true;
  }
  let statusLine = '○ Belum diverifikasi';
  const client = srv && srv.id === synced.id
    ? getClient()
    : createTunnelClient({ baseUrl: synced.baseUrl, apiKey: synced.apiKey, rejectUnauthorized: false });
  if (client) {
    try {
      const info = await client.getServerInfo();
      statusLine = `● Terhubung (v${esc(info.version || '-')}, ${esc(info.domain || info.ip || '127.0.0.1')})`;
    } catch (err) {
      statusLine = `○ Gagal konek: <code>${esc(err.message)}</code>`;
    }
  }
  const body = [
    '<b>♥ SYNC API VPS LOKAL ♥</b>',
    `<b>VPS</b>     : ${esc(synced.name)}`,
    `<b>URL</b>     : <code>${esc(synced.baseUrl)}</code>`,
    `<b>API Key</b> : <code>${esc(maskApiKey(synced.apiKey))}</code>`,
    `<b>Status</b>  : ${statusLine}`,
  ].join('\n');
  await renderScreen(chatId, messageId, body, menu);
  return true;
}

const STATIC_MENUS = {
  'm:ssh': ['<b>♥ SSH / OPENVPN MANAGER ♥</b>\nPilih aksi akun SSH/WS/SSL/OpenVPN:', kb.sshMenuKb],
  'm:xray': ['<b>♥ XRAY MANAGER ♥</b>\nPilih protokol Xray:', kb.xrayProtoKb],
  'm:backup': ['<b>♥ BACKUP & RESTORE (AES-256) ♥</b>\nKelola backup terenkripsi & restore antar VPS:', kb.backupMenuKb],
  'm:mon': ['<b>♥ MONITORING & INFO VPS ♥</b>\nPilih informasi sistem yang ingin dilihat:', kb.monitoringMenuKb],
  'm:logs': ['<b>♥ LOGS VPS ♥</b>\nPilih jenis log yang ingin dibaca:', kb.logsMenuKb],
  'm:maint': ['<b>♥ MAINTENANCE, SERVICE & SSL ♥</b>\nPilih tindakan pemeliharaan VPS:', kb.maintenanceMenuKb],
  'm:svcs': ['<b>♥ KONTROL PER-SERVICE VPS ♥</b>\nPilih layanan yang ingin dicek/diatur:', kb.servicePickerKb],
  'm:cfg': ['<b>♥ SETTINGS & KONFIGURASI VPS ♥</b>\nPilih pengaturan yang ingin diubah:', kb.configMenuKb],
  'm:tgvps': ['<b>♥ NOTIFIKASI TELEGRAM VPS ♥</b>\nKelola notifikasi limit-guard/alert langsung dari VPS:', kb.telegramAlertKb],
  'm:apiadm': ['<b>♥ REST API MANAGER VPS ♥</b>\nKelola keamanan, allowlist, CORS, dan key REST API VPS:', kb.apiAdminKb],
  'm:theme': ['<b>♥ PILIH TEMA WARNA PANEL VPS ♥</b>', kb.themePickerKb],
  'm:shape': ['<b>♥ PILIH BENTUK TAMPILAN PANEL VPS ♥</b>', kb.shapePickerKb],
  'm:extra': ['<b>♥ EXTRA PACKAGES (UDP CUSTOM & SLOWDNS) ♥</b>', kb.extraMenuKb],
};

const CONFIRM_PROMPTS = {
  'c:reboot': ['<b>Konfirmasi Reboot VPS</b>\nSemua koneksi aktif akan terputus sementara. Yakin reboot sekarang?', 'y:reboot', 'm:maint'],
  'c:bak_del_all': ['<b>Konfirmasi Hapus Semua Backup</b>\nSemua file backup di VPS akan dihapus permanen. Lanjutkan?', 'y:bak_del_all', 'm:backup'],
  'c:purge_exp': ['<b>Konfirmasi Hapus Semua Akun Expired</b>\nSemua akun SSH & Xray yang expired akan dihapus. Lanjutkan?', 'y:purge_exp', 'm:maint'],
  'c:ssl_force': ['<b>Konfirmasi Force Renew SSL</b>\nMenerbitkan ulang sertifikat Let\'s Encrypt sekarang?', 'y:ssl_force', 'm:maint'],
  'c:eu_uninst': ['<b>Konfirmasi Uninstall SSH UDP Custom</b>\nYakin hapus SSH UDP Custom dari VPS?', 'y:eu_uninst', 'm:extra'],
  'c:es_uninst': ['<b>Konfirmasi Uninstall SlowDNS</b>\nYakin hapus SlowDNS dari VPS?', 'y:es_uninst', 'm:extra'],
  'c:upd_run': ['<b>Konfirmasi Update Script VPS</b>\nJalankan <code>update.sh</code> dari repo GitHub? (Akun & config aman)', 'y:upd_run', 'm:srv'],
  'c:api_rot': ['<b>Konfirmasi Rotasi API Key VPS</b>\nAPI key lama akan diganti. Bot ini otomatis menyimpan key baru, namun bot/panel lain harus diperbarui manual. Lanjutkan?', 'y:api_rot', 'm:apiadm'],
};

async function handleNavOrPrompt(ctx, chatId, messageId, data) {
  const { store, clearSession, getClient, renderDashboard, renderScreen, startWizard } = ctx;
  if (data === 'm:home') { clearSession(chatId); await renderDashboard(chatId, messageId); return true; }
  if (STATIC_MENUS[data]) {
    clearSession(chatId);
    const [title, kbFn] = STATIC_MENUS[data];
    await renderScreen(chatId, messageId, title, kbFn());
    return true;
  }
  if (data === 'm:autoreboot') {
    const c = getClient();
    let header = '<b>♥ JADWAL AUTO-REBOOT ♥</b>\nPilih jadwal reboot otomatis harian:';
    if (c) {
      try { header = fmt.formatAutoReboot(await c.getAutoReboot()); } catch { /* fallback for older VPS */ }
    }
    await renderScreen(chatId, messageId, header, kb.autoRebootKb());
    return true;
  }
  if (data === 'm:srv') {
    clearSession(chatId);
    if (typeof store.syncLocalVps === 'function') store.syncLocalVps();
    const srv = store.getActive();
    await renderScreen(chatId, messageId, `<b>♥ MULTI-VPS & SCRIPT UPDATE ♥</b>\nVPS aktif: <b>${esc(srv ? srv.name : 'Belum ada')}</b>`, kb.serversMenuKb(store.list(), srv && srv.id));
    return true;
  }
  if (data === 'srv:sync_local') return handleSyncLocalVps(ctx, chatId, messageId);
  if (data === 'srv:add') { await startWizard(chatId, messageId, buildWizard('srv_add')); return true; }
  if (data.startsWith('srv:use:')) {
    if (store.setActive(data.slice(8))) await renderDashboard(chatId, messageId);
    return true;
  }
  if (data.startsWith('srv:del:')) {
    const removed = store.removeServer(data.slice(8));
    const srv = store.getActive();
    const msg = removed
      ? `VPS dihapus. Aktif sekarang: <b>${esc(srv ? srv.name : 'Tidak ada')}</b>`
      : `VPS lokal terintegrasi tidak dapat dihapus. Aktif: <b>${esc(srv ? srv.name : 'Tidak ada')}</b>`;
    await renderScreen(chatId, messageId, msg, kb.serversMenuKb(store.list(), srv && srv.id));
    return true;
  }
  if (data.startsWith('xp:')) {
    const proto = data.slice(3);
    await renderScreen(chatId, messageId, `<b>♥ XRAY ${esc(proto.toUpperCase())} MANAGER ♥</b>\nPilih aksi untuk ${esc(proto.toUpperCase())}:`, kb.xrayActionsKb(proto));
    return true;
  }
  if (data.startsWith('sp:')) {
    const svc = data.slice(3);
    await renderScreen(chatId, messageId, `<b>♥ KONTROL SERVICE: ${esc(svc)} ♥</b>\nPilih tindakan untuk layanan <code>${esc(svc)}</code>:`, kb.serviceActionsKb(svc));
    return true;
  }
  if (data.startsWith('w:')) {
    const wiz = buildWizard(data.slice(2));
    if (wiz) { await startWizard(chatId, messageId, wiz); return true; }
  }
  if (data.startsWith('wx:')) {
    const [, act, proto] = data.split(':');
    const wiz = buildWizard(`xray_${act}`, proto);
    if (wiz) { await startWizard(chatId, messageId, wiz); return true; }
  }
  if (data.startsWith('wc:')) {
    const wiz = buildWizard('cfg_key', data.slice(3));
    if (wiz) { await startWizard(chatId, messageId, wiz); return true; }
  }
  if (CONFIRM_PROMPTS[data]) {
    const [prompt, yesCb, backCb] = CONFIRM_PROMPTS[data];
    await renderScreen(chatId, messageId, prompt, kb.confirmKb(yesCb, backCb));
    return true;
  }
  return false;
}

async function handleConfirmedAction(ctx, client, chatId, messageId, data) {
  const { tg, store, renderScreen } = ctx;
  if (data === 'y:reboot') {
    const res = await client.rebootServer();
    await renderScreen(chatId, messageId, `<b>♥ REBOOT DIJADWALKAN ♥</b>\n${esc(res.message)}`, kb.backKb('m:maint', '<< Maintenance'));
    return true;
  }
  if (data === 'y:bak_del_all') {
    const res = await client.backupDelete('all');
    await renderScreen(chatId, messageId, `<b>♥ ${esc(res.message)} ♥</b>`, kb.backKb('m:backup', '<< Backup & Restore'));
    return true;
  }
  if (data === 'y:purge_exp') {
    const res = await client.purgeExpired();
    await renderScreen(chatId, messageId, `<b>♥ ${esc(res.message)} ♥</b>`, kb.backKb('m:maint', '<< Maintenance'));
    return true;
  }
  if (data === 'y:ssl_force') {
    await renderScreen(chatId, messageId, 'Memaksa renew SSL di VPS, mohon tunggu...');
    const res = await client.renewSsl(true);
    await tg.sendMessage(chatId, `<b>♥ SSL DIPERBARUI ♥</b>\nDomain: <code>${esc(res.domain)}</code>\nBerlaku sampai: <code>${esc(res.expires || '-')}</code>`, kb.backKb('m:maint', '<< Maintenance'));
    return true;
  }
  if (data === 'y:eu_uninst') {
    const res = await client.manageUdpCustom('uninstall');
    await renderScreen(chatId, messageId, `<b>♥ UDP Custom Di-uninstall ♥</b>\n<pre>${esc(res.output || res.message)}</pre>`, kb.backKb('m:extra', '<< Extra Packages'));
    return true;
  }
  if (data === 'y:es_uninst') {
    const res = await client.manageSlowdns({ action: 'uninstall' });
    await renderScreen(chatId, messageId, `<b>♥ SlowDNS Di-uninstall ♥</b>\n<pre>${esc(res.output || res.message)}</pre>`, kb.backKb('m:extra', '<< Extra Packages'));
    return true;
  }
  if (data === 'y:upd_run') {
    await renderScreen(chatId, messageId, 'Menjalankan update script di VPS, mohon tunggu...');
    const res = await client.runUpdate();
    await tg.sendMessage(chatId, `<b>♥ UPDATE SCRIPT SELESAI (v${esc(res.version)}) ♥</b>\n<pre>${esc(res.output || res.message)}</pre>`, kb.backKb('m:srv', '<< Multi-VPS'));
    return true;
  }
  if (data === 'y:api_rot') {
    const targetSrv = store.getActive();
    const res = await client.rotateApiKey();
    if (targetSrv && res.api_key) store.updateApiKey(targetSrv.id, res.api_key);
    if (targetSrv && targetSrv.isLocal && typeof store.syncLocalVps === 'function') {
      store.syncLocalVps(true);
    }
    await renderScreen(chatId, messageId, `<b>♥ API KEY BERHASIL DIROTASI ♥</b>\nKey Baru:\n<code>${esc(res.api_key || res.api_key_masked)}</code>\n\n<i>Key baru sudah otomatis disimpan untuk VPS aktif di bot ini.</i>`, kb.backKb('m:apiadm', '<< Kelola REST API'));
    return true;
  }
  return false;
}

async function handleAccountCallback(ctx, client, chatId, messageId, data) {
  const { tg, renderScreen } = ctx;
  const sshBack = kb.backKb('m:ssh', '<< Menu SSH');
  const xrayBack = kb.backKb('m:xray', '<< Menu Xray');
  if (data === 'a:ssh_list') { await renderScreen(chatId, messageId, fmt.formatUsersList('DAFTAR AKUN SSH', await client.listAccounts('ssh')), sshBack); return true; }
  if (data === 'a:ssh_online') { await renderScreen(chatId, messageId, fmt.formatOnlineUsers('USER ONLINE SSH', await client.getSshOnline()), sshBack); return true; }
  if (data === 'a:ssh_locked') { await renderScreen(chatId, messageId, fmt.formatUsersList('SSH TERKUNCI', await client.listLocked('ssh')), sshBack); return true; }
  if (data === 'a:ssh_expired') { await renderScreen(chatId, messageId, fmt.formatUsersList('SSH EXPIRED', await client.listExpired('ssh')), sshBack); return true; }
  if (data === 'a:ssh_rebuild') {
    const res = await client.rebuildSshDb();
    await renderScreen(chatId, messageId, `<b>♥ REBUILD SSH DB ♥</b>\nDipulihkan: <b>${res.restored || 0}</b>\n${esc(res.message || '')}`, sshBack);
    return true;
  }
  if (data === 'a:ovpn_list') {
    const res = await client.listOvpnProfiles();
    const list = Array.isArray(res.profiles) ? res.profiles : [];
    const body = list.length > 0 ? `<b>♥ PROFIL OPENVPN (${list.length}) ♥</b>\nPilih file <code>.ovpn</code> untuk diunduh:` : '<b>♥ PROFIL OPENVPN ♥</b>\nBelum ada profil <code>.ovpn</code> di VPS.';
    await renderScreen(chatId, messageId, body, kb.ovpnProfilesKb(list));
    return true;
  }
  if (data.startsWith('ovpn:')) {
    const fname = data.slice(5);
    const res = await client.getOvpnProfile(fname);
    await tg.sendDocument(chatId, res.filename || fname, res.content || '', `Profil OpenVPN: ${esc(res.filename || fname)}`);
    return true;
  }
  if (data === 'a:xray_all') { await renderScreen(chatId, messageId, fmt.formatUsersList('SEMUA AKUN XRAY', await client.listAccounts('xray')), xrayBack); return true; }
  if (data === 'a:xray_online') { await renderScreen(chatId, messageId, fmt.formatOnlineUsers('USER ONLINE XRAY', await client.getXrayOnline()), xrayBack); return true; }
  if (data === 'a:xray_locked') { await renderScreen(chatId, messageId, fmt.formatUsersList('XRAY TERKUNCI', await client.listLocked('xray')), xrayBack); return true; }
  if (data === 'a:xray_expired') { await renderScreen(chatId, messageId, fmt.formatUsersList('XRAY EXPIRED', await client.listExpired('xray')), xrayBack); return true; }
  if (data === 'a:xray_sync') {
    const res = await client.syncXray();
    await renderScreen(chatId, messageId, `<b>♥ ${esc(res.message)} ♥</b>`, xrayBack);
    return true;
  }
  if (data.startsWith('ax:list:')) {
    const proto = data.slice(8);
    await renderScreen(chatId, messageId, fmt.formatUsersList(`AKUN XRAY ${proto.toUpperCase()}`, await client.listAccounts(proto)), kb.backKb(`xp:${proto}`, `<< ${proto.toUpperCase()}`));
    return true;
  }
  if (data.startsWith('ax:online:')) {
    const proto = data.slice(10);
    await renderScreen(chatId, messageId, fmt.formatOnlineUsers(`ONLINE ${proto.toUpperCase()}`, await client.getXrayOnline(proto)), kb.backKb(`xp:${proto}`, `<< ${proto.toUpperCase()}`));
    return true;
  }
  return false;
}

async function handleMonitorAndMaintCallback(ctx, client, chatId, messageId, data) {
  const { tg, renderScreen } = ctx;
  const monBack = kb.backKb('m:mon', '<< Monitoring');
  const maintBack = kb.backKb('m:maint', '<< Maintenance');
  if (data === 'a:bak_list') { await renderScreen(chatId, messageId, fmt.formatBackupList(await client.backupList()), kb.backKb('m:backup', '<< Backup & Restore')); return true; }
  if (data === 'a:sys_info') { await renderScreen(chatId, messageId, fmt.formatSystemInfo(await client.getSystemInfo()), monBack); return true; }
  if (data === 'a:monitor') { await renderScreen(chatId, messageId, fmt.formatMonitor(await client.getMonitor()), monBack); return true; }
  if (data === 'a:speedtest') {
    await renderScreen(chatId, messageId, 'Menjalankan Speedtest Ookla di VPS, mohon tunggu 20-60 detik...');
    await tg.sendMessage(chatId, fmt.formatSpeedtest(await client.runSpeedtest()), monBack);
    return true;
  }
  if (data === 'a:services') { await renderScreen(chatId, messageId, fmt.formatServices(await client.getServices()), monBack); return true; }
  if (data === 'a:bandwidth') { await renderScreen(chatId, messageId, fmt.formatBandwidth(await client.getBandwidth()), monBack); return true; }
  if (data === 'a:ports') { await renderScreen(chatId, messageId, fmt.formatPorts(await client.getPorts()), monBack); return true; }
  if (data === 'a:ssl_info') { await renderScreen(chatId, messageId, fmt.formatSslInfo(await client.getSslInfo()), monBack); return true; }
  if (data === 'a:vps_lic') {
    const res = await client.getLicenseStatus();
    const dur = res.exp_date === 'LIFETIME' ? 'LIFETIME' : `${res.exp_date || '-'} (${res.days_left ?? 0} hari)`;
    const msg = [
      '<b>♥ STATUS LISENSI VPS AKTIF ♥</b>',
      '<code>──────────────────────────────────</code>',
      `<b>IP VPS</b>  : <code>${esc(res.ip || '-')}</code>`,
      `<b>Status</b>  : ${res.active ? '● AKTIF' : `○ ${esc(res.status || 'TIDAK AKTIF')}`}`,
      `<b>Client</b>  : <b>${esc(res.client || '-')}</b>`,
      `<b>Durasi</b>  : <code>${esc(dur)}</code>`,
      `<b>Sumber</b>  : <code>${esc(res.source || '-')}</code>`,
    ].join('\n');
    await renderScreen(chatId, messageId, msg, monBack);
    return true;
  }
  if (data === 'a:log_limit' || data === 'a:log_api' || data.startsWith('lg:')) {
    const kind = data === 'a:log_limit' ? 'limit' : (data === 'a:log_api' ? 'api' : data.slice(3));
    const res = await client.getLogs(kind, 40);
    await renderScreen(chatId, messageId, `<b>♥ LOG ${esc(kind.toUpperCase())} (${esc(res.file || '')}) ♥</b>\n<pre>${esc(res.content || 'Belum ada log.')}</pre>`, kb.backKb('m:logs', '<< Logs VPS'));
    return true;
  }
  if (data.startsWith('sa:')) {
    const [, svc, act] = data.split(':');
    const res = await client.serviceAction(svc, act);
    await renderScreen(chatId, messageId, `<b>♥ SERVICE: ${esc(res.service || svc)} ♥</b>\nAction : <code>${esc(res.action || act)}</code>\nStatus : <b>${res.active ? '● ' : '○ '}${esc(res.status || '-')}</b>\n${esc(res.message || '')}`, kb.serviceActionsKb(svc));
    return true;
  }
  if (data === 'a:restart_all') {
    await renderScreen(chatId, messageId, 'Merestart semua layanan tunnel...');
    const res = await client.restartAll();
    await tg.sendMessage(chatId, `<b>♥ ${esc(res.message)} ♥</b>`, maintBack);
    return true;
  }
  if (data === 'a:rebuild') {
    await renderScreen(chatId, messageId, 'Menjalankan rebuild & sinkronisasi service...');
    const res = await client.rebuildServices();
    await tg.sendMessage(chatId, `<b>♥ ${esc(res.message)} ♥</b>`, maintBack);
    return true;
  }
  if (data === 'a:clear_cache') {
    const res = await client.clearCache();
    await renderScreen(chatId, messageId, `<b>♥ CACHE RAM DIBERSIHKAN ♥</b>\nSebelum : ${esc(res.ram_before)}\nSesudah : ${esc(res.ram_after)}`, maintBack);
    return true;
  }
  if (data === 'a:clear_cache_f') { await renderScreen(chatId, messageId, `<b>♥ ${esc((await client.clearCacheFile()).message)} ♥</b>`, maintBack); return true; }
  if (data === 'a:clear_logs') { await renderScreen(chatId, messageId, `<b>♥ ${esc((await client.clearLogs()).message)} ♥</b>`, maintBack); return true; }
  if (data === 'a:run_guard') { await renderScreen(chatId, messageId, `<b>♥ ${esc((await client.runLimitGuard()).message)} ♥</b>`, maintBack); return true; }
  if (data === 'a:fix_hap') { await renderScreen(chatId, messageId, `<b>♥ ${esc((await client.fixHaproxy()).message)} ♥</b>`, maintBack); return true; }
  if (data === 'a:dom_fix') {
    await renderScreen(chatId, messageId, 'Menjalankan Fix Domain & terbitkan ulang SSL...');
    const res = await client.fixDomain();
    await tg.sendMessage(chatId, `<b>♥ FIX DOMAIN & SSL SELESAI ♥</b>\nDomain: <code>${esc(res.domain)}</code>\nBerlaku sampai: <code>${esc(res.expires || '-')}</code>`, maintBack);
    return true;
  }
  if (data === 'a:ssl_renew') {
    await renderScreen(chatId, messageId, 'Menjalankan renew SSL...');
    const res = await client.renewSsl(false);
    await tg.sendMessage(chatId, `<b>♥ SSL DIPERBARUI ♥</b>\nDomain: <code>${esc(res.domain)}</code>\nBerlaku sampai: <code>${esc(res.expires || '-')}</code>`, maintBack);
    return true;
  }
  return false;
}

async function handleConfigAndAdminCallback(ctx, client, chatId, messageId, data) {
  const { tg, renderScreen } = ctx;
  const cfgBack = kb.backKb('m:cfg', '<< Settings');
  if (data === 'a:cfg_view') { await renderScreen(chatId, messageId, fmt.formatConfig(await client.getConfig()), cfgBack); return true; }
  if (data === 'a:banner_view') {
    const res = await client.getBanner();
    await renderScreen(chatId, messageId, `<b>♥ BANNER SSH (${esc(res.file || '/etc/issue.net')}) ♥</b>\n<pre>${esc(res.text || '(kosong)')}</pre>`, cfgBack);
    return true;
  }
  if (data === 'a:tgvps_get') { await renderScreen(chatId, messageId, fmt.formatTelegramAlert(await client.getTelegramAlert()), kb.telegramAlertKb()); return true; }
  if (data === 'a:tgvps_test') {
    const res = await client.testTelegramAlert();
    await renderScreen(chatId, messageId, `<b>♥ ${esc(res.message)} ♥</b>\nChat ID: <code>${esc(res.chat_id || '-')}</code>`, kb.telegramAlertKb());
    return true;
  }
  if (data.startsWith('tgv:')) {
    const res = await client.setTelegramAlert({ enabled: data.slice(4) === '1' });
    await renderScreen(chatId, messageId, fmt.formatTelegramAlert(res), kb.telegramAlertKb());
    return true;
  }
  if (data === 'a:api_st') { await renderScreen(chatId, messageId, fmt.formatApiStatus(await client.getApiStatus()), kb.apiAdminKb()); return true; }
  if (data === 'a:api_eps') { await renderScreen(chatId, messageId, fmt.formatApiEndpoints(await client.getEndpoints()), kb.backKb('m:apiadm', '<< Kelola REST API')); return true; }
  if (data === 'a:extra_st') { await renderScreen(chatId, messageId, fmt.formatExtraStatus(await client.getExtraStatus()), kb.backKb('m:extra', '<< Extra Packages')); return true; }
  if (data === 'a:health') {
    const res = await client.health();
    await renderScreen(chatId, messageId, `<b>♥ API HEALTH OK ♥</b>\nService: <code>${esc(res.service)}</code>\nVersi  : <code>v${esc(res.version)}</code>\nScope  : <code>${esc(res.scope || '-')}</code>`, kb.backKb('m:srv', '<< Multi-VPS'));
    return true;
  }
  if (data === 'a:upd_chk') {
    await renderScreen(chatId, messageId, 'Memeriksa versi terbaru dari GitHub...');
    const res = await client.checkUpdate();
    await tg.sendMessage(chatId, `<b>♥ CEK UPDATE SCRIPT ♥</b>\nTerpasang : <code>v${esc(res.local_version)}</code>\nGitHub    : <code>v${esc(res.remote_version)}</code>\nStatus    : ${res.update_available ? 'Tersedia versi baru' : 'Sudah terbaru'}`, kb.backKb('m:srv', '<< Multi-VPS'));
    return true;
  }
  if (data.startsWith('tc:')) {
    const key = data.slice(3);
    const cur = await client.getConfig();
    await client.setConfig(key, cur.config && cur.config[key] ? '0' : '1');
    await renderScreen(chatId, messageId, fmt.formatConfig(await client.getConfig()), kb.configMenuKb());
    return true;
  }
  if (data.startsWith('th:')) {
    const theme = data.slice(3);
    await client.setConfig('THEME', theme);
    await renderScreen(chatId, messageId, `<b>♥ Tema VPS diubah ke ${esc(theme.toUpperCase())} ♥</b>`, cfgBack);
    return true;
  }
  if (data.startsWith('sh:')) {
    const shape = data.slice(3);
    await client.setConfig('UI_STYLE', shape);
    await renderScreen(chatId, messageId, `<b>♥ Bentuk UI VPS diubah ke ${esc(shape.toUpperCase())} ♥</b>`, cfgBack);
    return true;
  }
  if (data.startsWith('ar:')) {
    const res = await client.setAutoReboot(data.slice(3));
    await renderScreen(chatId, messageId, `<b>♥ AUTO-REBOOT ♥</b>\n${esc(res.message)}\n${esc(res.schedule || res.server_time || '')}`, kb.backKb('m:autoreboot', '<< Auto-Reboot'));
    return true;
  }
  if (data.startsWith('eu:')) {
    const act = data.slice(3);
    await renderScreen(chatId, messageId, `Menjalankan UDP Custom (${esc(act)})...`);
    const res = await client.manageUdpCustom(act);
    await tg.sendMessage(chatId, `<b>♥ UDP Custom (${esc(act)}) ♥</b>\n<pre>${esc(res.output || res.message)}</pre>`, kb.backKb('m:extra', '<< Extra Packages'));
    return true;
  }
  if (data.startsWith('es:')) {
    const act = data.slice(3);
    await renderScreen(chatId, messageId, `Menjalankan SlowDNS (${esc(act)})...`);
    const res = await client.manageSlowdns({ action: act });
    const pub = res.public_key ? `\n<b>PubKey</b>:\n<code>${esc(res.public_key)}</code>` : '';
    await tg.sendMessage(chatId, `<b>♥ SlowDNS (${esc(act)}) ♥</b>${pub}\n<pre>${esc(res.output || res.message)}</pre>`, kb.backKb('m:extra', '<< Extra Packages'));
    return true;
  }
  return false;
}

async function dispatchCallback(ctx, chatId, messageId, data) {
  if (await handleLicenseCallback(ctx, chatId, messageId, data)) return;
  if (await handleNavOrPrompt(ctx, chatId, messageId, data)) return;
  const client = await ctx.requireServer(chatId, messageId);
  if (!client) return;
  if (await handleConfirmedAction(ctx, client, chatId, messageId, data)) return;
  if (await handleAccountCallback(ctx, client, chatId, messageId, data)) return;
  if (await handleMonitorAndMaintCallback(ctx, client, chatId, messageId, data)) return;
  await handleConfigAndAdminCallback(ctx, client, chatId, messageId, data);
}

module.exports = { dispatchCallback };
