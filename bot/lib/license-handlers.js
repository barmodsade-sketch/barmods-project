'use strict';

const { createTunnelClient } = require('./vps-api');
const { esc } = require('./telegram');
const kb = require('./keyboards');
const { createGitHubLicenseClient, isValidIpv4, parseDuration, sanitizeClientName } = require('./github-license');
const lfmt = require('./license-formatters');

function makeWiz(type, title, back, steps, data = {}) {
  return { type, title, back, data, stepIdx: 0, steps };
}

function getGhClient(licenseStore) {
  return createGitHubLicenseClient(licenseStore.getGitHubConfig());
}

function buildLicenseWizard(action, extra = '') {
  const map = {
    lic_add: () => makeWiz('lic_add', 'Tambah Lisensi IP (Manual)', 'm:lic', [
      { key: 'ip', prompt: 'Masukkan <b>IP Publik VPS</b> (contoh: <code>103.123.45.67</code>):' },
      { key: 'client', prompt: 'Masukkan <b>Nama Client</b> (contoh: <code>BudiVPS</code>, ketik <code>-</code> untuk default):' },
      { key: 'duration', prompt: 'Masukkan <b>Durasi Hari</b> (contoh: <code>30</code>, <code>365</code>, atau <code>LIFETIME</code>):' },
    ]),
    lic_quick: () => makeWiz('lic_quick', `Quick Add Lisensi (${extra === 'LIFETIME' ? 'LIFETIME' : `${extra} Hari`})`, 'm:lic_quick', [
      { key: 'entry', prompt: 'Kirim <b>IP VPS</b> (atau <code>IP NamaClient</code>, contoh: <code>103.123.45.67 Budi</code>):' },
    ], { duration: extra }),
    lic_renew: () => makeWiz('lic_renew', 'Perpanjang Durasi Lisensi IP', 'm:lic', [
      { key: 'ip', prompt: 'Masukkan <b>IP VPS</b> yang ingin diperpanjang:' },
      { key: 'duration', prompt: 'Tambah <b>Durasi Hari</b> (contoh: <code>30</code>, atau <code>LIFETIME</code>):' },
    ]),
    lic_check: () => makeWiz('lic_check', 'Cek Status Lisensi IP', 'm:lic', [
      { key: 'ip', prompt: 'Masukkan <b>IP VPS</b> yang ingin dicek:' },
    ]),
    lic_del: () => makeWiz('lic_del', 'Hapus / Cabut Lisensi IP', 'm:lic', [
      { key: 'ip', prompt: 'Masukkan <b>IP VPS</b> yang ingin dihapus dari GitHub:' },
    ]),
    lic_vadd: () => makeWiz('lic_vadd', 'Buat Kode Voucher Otomatis', 'm:lic_auto', [
      { key: 'duration', prompt: 'Durasi lisensi voucher dalam <b>hari</b> (contoh: <code>30</code> atau <code>LIFETIME</code>):' },
      { key: 'maxUses', prompt: 'Maksimal jumlah pemakaian kode (contoh: <code>1</code> untuk sekali pakai):' },
    ]),
    lic_vdel: () => makeWiz('lic_vdel', 'Hapus Kode Voucher', 'm:lic_auto', [
      { key: 'code', prompt: 'Masukkan <b>Kode Voucher</b> yang ingin dihapus (contoh: <code>BM-1A2B3C4D</code>):' },
    ]),
    lic_tdays: () => makeWiz('lic_tdays', 'Atur Durasi Auto-Trial User', 'm:lic_auto', [
      { key: 'days', prompt: 'Masukkan durasi <b>Auto-Trial</b> dalam hari (1-365, contoh: <code>1</code> atau <code>3</code>):' },
    ]),
    lic_ghtok: () => makeWiz('lic_ghtok', 'Atur GitHub Token (PAT)', 'm:lic_gh', [
      { key: 'token', prompt: 'Masukkan <b>GitHub Personal Access Token</b> (izin Contents: Read &amp; Write; pesan akan dihapus otomatis):', sensitive: true },
    ]),
    lic_ghrepo: () => makeWiz('lic_ghrepo', 'Atur Repo GitHub Lisensi', 'm:lic_gh', [
      { key: 'repo', prompt: 'Masukkan <b>owner/repo</b> (contoh: <code>barmodsade-sketch/barmods-project</code>):' },
    ]),
    lic_ghbranch: () => makeWiz('lic_ghbranch', 'Atur Branch GitHub Lisensi', 'm:lic_gh', [
      { key: 'branch', prompt: 'Masukkan nama <b>Branch</b> (contoh: <code>main</code>):' },
    ]),
    lic_ghpath: () => makeWiz('lic_ghpath', 'Atur Path File Lisensi', 'm:lic_gh', [
      { key: 'filePath', prompt: 'Masukkan <b>Path File</b> di repo GitHub (contoh: <code>izin</code>):' },
    ]),
  };
  return map[action] ? map[action]() : null;
}

async function runCoreLicenseWizard(ctx, chatId, type, d) {
  const { tg, licenseStore } = ctx;
  const gh = getGhClient(licenseStore);
  const backLic = kb.backKb('m:lic', '<< Lisensi IP');

  if (type === 'lic_add') {
    const dur = parseDuration(d.duration);
    const clientName = d.client === '-' ? 'Client' : d.client;
    const res = await gh.upsert({ ip: d.ip, client: clientName, days: dur.days, lifetime: dur.lifetime, extend: true });
    const title = res.action === 'renew' ? 'LISENSI IP DIPERPANJANG' : 'LISENSI IP DITAMBAHKAN';
    return tg.sendMessage(chatId, lfmt.formatLicenseEntry(res.entry, gh.getInstallCommand(), title), backLic);
  }
  if (type === 'lic_quick') {
    const parts = String(d.entry || '').trim().split(/\s+/);
    const ip = parts[0] || '';
    const clientName = parts.slice(1).join('_') || 'Client';
    const dur = parseDuration(d.duration);
    const res = await gh.upsert({ ip, client: clientName, days: dur.days, lifetime: dur.lifetime, extend: true });
    return tg.sendMessage(chatId, lfmt.formatLicenseEntry(res.entry, gh.getInstallCommand(), 'QUICK ADD BERHASIL'), backLic);
  }
  if (type === 'lic_renew') {
    const dur = parseDuration(d.duration);
    const res = await gh.upsert({ ip: d.ip, client: 'Client', days: dur.days, lifetime: dur.lifetime, extend: true });
    return tg.sendMessage(chatId, lfmt.formatLicenseEntry(res.entry, gh.getInstallCommand(), 'LISENSI IP DIPERPANJANG'), backLic);
  }
  if (type === 'lic_check') {
    const entry = await gh.get(d.ip);
    return tg.sendMessage(chatId, lfmt.formatLicenseEntry(entry, entry ? gh.getInstallCommand() : '', 'STATUS LISENSI IP'), backLic);
  }
  if (type === 'lic_del') {
    const res = await gh.remove(d.ip);
    return tg.sendMessage(chatId, `<b>♥ LISENSI IP DIHAPUS ♥</b>\nIP <code>${esc(res.entry.ip)}</code> (${esc(res.entry.client)}) telah dicabut dari GitHub.`, backLic);
  }
  return null;
}

async function runLicenseWizard(ctx, chatId, wiz) {
  const core = await runCoreLicenseWizard(ctx, chatId, wiz.type, wiz.data);
  if (core !== null) return core;

  const { tg, licenseStore } = ctx;
  const d = wiz.data;
  if (wiz.type === 'lic_vadd') {
    const dur = parseDuration(d.duration);
    const v = licenseStore.createVoucher({ days: dur.days, lifetime: dur.lifetime, maxUses: Number(d.maxUses || 1) });
    const durTxt = v.lifetime ? 'LIFETIME' : `${v.days} hari`;
    return tg.sendMessage(
      chatId,
      `<b>♥ VOUCHER LISENSI DIBUAT ♥</b>\nKode   : <code>${esc(v.code)}</code>\nDurasi : <b>${esc(durTxt)}</b>\nKuota  : <b>${v.maxUses}x</b>\n\nKirim perintah ini ke pembeli:\n<code>/claim ${esc(v.code)} IP_VPS NAMA</code>`,
      kb.backKb('m:lic_auto', '<< Mode Otomatis')
    );
  }
  if (wiz.type === 'lic_vdel') {
    const ok = licenseStore.deleteVoucher(d.code);
    return tg.sendMessage(chatId, ok ? `Voucher <code>${esc(d.code.toUpperCase())}</code> dihapus.` : 'Kode voucher tidak ditemukan.', kb.backKb('m:lic_auto', '<< Mode Otomatis'));
  }
  if (wiz.type === 'lic_tdays') {
    const auto = licenseStore.setAutoTrial({ days: Number(d.days) });
    return tg.sendMessage(chatId, `<b>♥ Durasi Auto-Trial diubah ke ${auto.autoTrialDays} hari ♥</b>`, lfmt.licenseAutoModeKb(auto));
  }
  const ghKeyMap = { lic_ghtok: 'token', lic_ghrepo: 'repo', lic_ghbranch: 'branch', lic_ghpath: 'filePath' };
  const field = ghKeyMap[wiz.type];
  if (field) {
    const cfg = licenseStore.setGitHubConfig({ [field]: d[field] });
    return tg.sendMessage(chatId, lfmt.formatGitHubStatus(cfg), lfmt.licenseGitHubKb());
  }
  return null;
}

async function handleAutoVpsLicense(ctx, chatId, messageId, scope, rawDur) {
  const { store, licenseStore, insecure, renderScreen } = ctx;
  const gh = getGhClient(licenseStore);
  const dur = parseDuration(rawDur);
  const targets = scope === 'all' ? store.list() : [store.getActive()].filter(Boolean);
  if (targets.length === 0) {
    await renderScreen(chatId, messageId, 'Belum ada VPS terhubung di Multi-VPS bot.', lfmt.licenseMenuKb());
    return;
  }
  await renderScreen(chatId, messageId, `Mengambil IP dari ${targets.length} VPS & mendaftarkan ke GitHub...`);
  const results = [];
  for (const srv of targets) {
    try {
      const c = createTunnelClient({ baseUrl: srv.baseUrl, apiKey: srv.apiKey, rejectUnauthorized: insecure ? false : srv.rejectUnauthorized !== false });
      const info = await c.getServerInfo();
      const res = await gh.upsert({ ip: info.ip, client: srv.name, days: dur.days, lifetime: dur.lifetime, extend: true });
      results.push(`● <code>${esc(res.entry.ip)}</code> (${esc(res.entry.client)}) → <b>${esc(res.entry.expDate)}</b>`);
    } catch (err) {
      results.push(`○ <b>${esc(srv.name)}</b> gagal: <code>${esc(err.message)}</code>`);
    }
  }
  await ctx.tg.sendMessage(chatId, `<b>♥ AUTO-ADD IP VPS KE GITHUB ♥</b>\n${results.join('\n')}`, kb.backKb('m:lic', '<< Lisensi IP'));
}

async function handleLicenseCallback(ctx, chatId, messageId, data) {
  const { store, licenseStore, clearSession, renderScreen, startWizard } = ctx;
  if (!licenseStore) return false;

  if (data === 'm:lic') {
    clearSession(chatId);
    await renderScreen(chatId, messageId, lfmt.formatLicenseOverview(licenseStore.getGitHubConfig(), licenseStore.getAutoSettings()), lfmt.licenseMenuKb());
    return true;
  }
  if (data === 'm:lic_quick') {
    clearSession(chatId);
    await renderScreen(chatId, messageId, '<b>♥ QUICK ADD LISENSI IP ♥</b>\nPilih preset durasi lalu kirim IP VPS:', lfmt.licenseQuickKb());
    return true;
  }
  if (data === 'm:lic_autovps') {
    clearSession(chatId);
    const list = store.list();
    const act = store.getActive();
    await renderScreen(chatId, messageId, `<b>♥ AUTO-ADD IP DARI MULTI-VPS ♥</b>\nVPS aktif: <b>${esc(act ? act.name : 'Belum ada')}</b> (Total: ${list.length})\nPilih target & durasi:`, lfmt.licenseAutoVpsKb(Boolean(act), list.length));
    return true;
  }
  if (data === 'm:lic_auto') {
    clearSession(chatId);
    const auto = licenseStore.getAutoSettings();
    await renderScreen(chatId, messageId, lfmt.formatLicenseOverview(licenseStore.getGitHubConfig(), auto), lfmt.licenseAutoModeKb(auto));
    return true;
  }
  if (data === 'm:lic_gh') {
    clearSession(chatId);
    await renderScreen(chatId, messageId, lfmt.formatGitHubStatus(licenseStore.getGitHubConfig()), lfmt.licenseGitHubKb());
    return true;
  }
  if (data.startsWith('lq:')) {
    await startWizard(chatId, messageId, buildLicenseWizard('lic_quick', data.slice(3)));
    return true;
  }
  if (data.startsWith('lav:')) {
    const [, scope, dur] = data.split(':');
    await handleAutoVpsLicense(ctx, chatId, messageId, scope, dur);
    return true;
  }
  if (data === 'c:lic_purge') {
    await renderScreen(chatId, messageId, '<b>Konfirmasi Bersihkan IP Expired</b>\nSemua IP yang sudah expired akan dihapus dari file lisensi GitHub. Lanjutkan?', kb.confirmKb('y:lic_purge', 'm:lic'));
    return true;
  }
  if (data === 'y:lic_purge') {
    const res = await getGhClient(licenseStore).purgeExpired();
    await renderScreen(chatId, messageId, `<b>♥ BERSIHKAN IP EXPIRED ♥</b>\nBerhasil menghapus <b>${res.removedCount}</b> IP expired dari GitHub.`, kb.backKb('m:lic', '<< Lisensi IP'));
    return true;
  }
  if (data === 'a:lic_list') {
    await renderScreen(chatId, messageId, lfmt.formatLicenseList(await getGhClient(licenseStore).list()), kb.backKb('m:lic', '<< Lisensi IP'));
    return true;
  }
  if (data === 'a:lic_vlist') {
    await renderScreen(chatId, messageId, lfmt.formatVoucherList(licenseStore.listVouchers()), kb.backKb('m:lic_auto', '<< Mode Otomatis'));
    return true;
  }
  if (data === 'a:lic_ttog') {
    const cur = licenseStore.getAutoSettings();
    const next = licenseStore.setAutoTrial({ enabled: !cur.autoTrialEnabled });
    await renderScreen(chatId, messageId, lfmt.formatLicenseOverview(licenseStore.getGitHubConfig(), next), lfmt.licenseAutoModeKb(next));
    return true;
  }
  if (data === 'a:lic_ctog') {
    const cur = licenseStore.getAutoSettings();
    const next = licenseStore.setAutoClean(!cur.autoCleanExpired);
    await renderScreen(chatId, messageId, lfmt.formatLicenseOverview(licenseStore.getGitHubConfig(), next), lfmt.licenseAutoModeKb(next));
    return true;
  }
  if (data === 'a:lic_ghst') {
    const cfg = licenseStore.getGitHubConfig();
    const listRes = await getGhClient(licenseStore).list();
    await renderScreen(chatId, messageId, lfmt.formatGitHubStatus(cfg, listRes), lfmt.licenseGitHubKb());
    return true;
  }
  return false;
}

async function handlePublicLicenseCommand(ctx, msg) {
  const { tg, licenseStore } = ctx;
  if (!licenseStore) return false;
  const chatId = msg.chat.id;
  const userId = msg.from.id;
  const parts = String(msg.text || '').trim().split(/\s+/);
  const cmd = (parts[0] || '').toLowerCase().split('@')[0];

  if (cmd === '/cekip') {
    const ip = parts[1];
    if (!isValidIpv4(ip)) {
      await tg.sendMessage(chatId, 'Format: <code>/cekip 103.123.45.67</code>');
      return true;
    }
    const gh = getGhClient(licenseStore);
    const entry = await gh.get(ip);
    await tg.sendMessage(chatId, lfmt.formatLicenseEntry(entry, '', 'STATUS LISENSI IP'));
    return true;
  }
  if (cmd === '/claim') {
    const code = parts[1];
    const ip = parts[2];
    const clientName = parts.slice(3).join('_') || sanitizeClientName(msg.from.username || `User${userId}`);
    if (!code || !isValidIpv4(ip)) {
      await tg.sendMessage(chatId, 'Format: <code>/claim KODE_VOUCHER IP_VPS [NAMA]</code>');
      return true;
    }
    const voucher = licenseStore.findValidVoucher(code);
    if (!voucher) {
      await tg.sendMessage(chatId, 'Kode voucher tidak valid atau kuota pemakaian sudah habis.');
      return true;
    }
    const gh = getGhClient(licenseStore);
    const res = await gh.upsert({ ip, client: clientName, days: voucher.days, lifetime: voucher.lifetime, extend: true });
    licenseStore.consumeVoucher(voucher.code, { userId, ip: res.entry.ip, client: res.entry.client });
    await tg.sendMessage(chatId, lfmt.formatLicenseEntry(res.entry, gh.getInstallCommand(), 'VOUCHER BERHASIL DIKLAIM'));
    return true;
  }
  if (cmd === '/daftarip') {
    const auto = licenseStore.getAutoSettings();
    if (!auto.autoTrialEnabled) {
      await tg.sendMessage(chatId, 'Pendaftaran IP otomatis (Auto-Trial) sedang nonaktif. Gunakan <code>/claim KODE IP_VPS</code> atau hubungi admin.');
      return true;
    }
    const prev = licenseStore.getTrialClaim(userId);
    if (prev) {
      await tg.sendMessage(chatId, `Anda sudah pernah klaim Auto-Trial untuk IP <code>${esc(prev.ip)}</code> (Exp: <code>${esc(prev.expDate)}</code>).`);
      return true;
    }
    const ip = parts[1];
    const clientName = parts.slice(2).join('_') || sanitizeClientName(msg.from.username || `Trial${userId}`);
    if (!isValidIpv4(ip)) {
      await tg.sendMessage(chatId, 'Format: <code>/daftarip IP_VPS [NAMA]</code>');
      return true;
    }
    const gh = getGhClient(licenseStore);
    const res = await gh.upsert({ ip, client: clientName, days: auto.autoTrialDays, lifetime: false, extend: true });
    licenseStore.recordTrialClaim(userId, res.entry.ip, res.entry.expDate);
    await tg.sendMessage(chatId, lfmt.formatLicenseEntry(res.entry, gh.getInstallCommand(), `AUTO-TRIAL ${auto.autoTrialDays} HARI AKTIF`));
    return true;
  }
  return false;
}

async function handleAdminLicenseCommand(ctx, msg) {
  const { tg, licenseStore, sessions } = ctx;
  if (!licenseStore) return false;
  const chatId = msg.chat.id;
  const parts = String(msg.text || '').trim().split(/\s+/);
  const cmd = (parts[0] || '').toLowerCase().split('@')[0];

  if (cmd === '/license' || cmd === '/lisensi') {
    sessions.clear(chatId);
    await tg.sendMessage(chatId, lfmt.formatLicenseOverview(licenseStore.getGitHubConfig(), licenseStore.getAutoSettings()), lfmt.licenseMenuKb());
    return true;
  }
  if (cmd === '/addip' || cmd === '/renewip') {
    const ip = parts[1];
    const rawDur = parts[2];
    const clientName = parts.slice(3).join('_') || 'Client';
    if (!ip || !rawDur) {
      await tg.sendMessage(chatId, `Format: <code>${cmd} 103.123.45.67 30 [NamaClient]</code> atau <code>LIFETIME</code>`);
      return true;
    }
    const dur = parseDuration(rawDur);
    const gh = getGhClient(licenseStore);
    const res = await gh.upsert({ ip, client: clientName, days: dur.days, lifetime: dur.lifetime, extend: true });
    await tg.sendMessage(chatId, lfmt.formatLicenseEntry(res.entry, gh.getInstallCommand(), res.action === 'renew' ? 'LISENSI IP DIPERPANJANG' : 'LISENSI IP DITAMBAHKAN'), kb.backKb('m:lic', '<< Lisensi IP'));
    return true;
  }
  if (cmd === '/delip') {
    const ip = parts[1];
    if (!ip) {
      await tg.sendMessage(chatId, 'Format: <code>/delip 103.123.45.67</code>');
      return true;
    }
    const res = await getGhClient(licenseStore).remove(ip);
    await tg.sendMessage(chatId, `<b>♥ LISENSI IP DIHAPUS ♥</b>\nIP <code>${esc(res.entry.ip)}</code> (${esc(res.entry.client)}) dicabut dari GitHub.`, kb.backKb('m:lic', '<< Lisensi IP'));
    return true;
  }
  return false;
}

module.exports = {
  buildLicenseWizard,
  runLicenseWizard,
  handleLicenseCallback,
  handlePublicLicenseCommand,
  handleAdminLicenseCommand,
};
