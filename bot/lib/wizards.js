'use strict';

const { createTunnelClient, formatAccountMessage } = require('./vps-api');
const { esc } = require('./telegram');
const fmt = require('./formatters');
const kb = require('./keyboards');
const { buildLicenseWizard, runLicenseWizard } = require('./license-handlers');

function makeWiz(type, title, back, steps, data = {}) {
  return { type, title, back, data, stepIdx: 0, steps };
}

function userSteps(label) {
  return [{ key: 'username', prompt: `Masukkan <b>Username ${label}</b>:` }];
}

function trialSteps() {
  return [
    { key: 'minutes', prompt: 'Durasi trial dalam <b>menit</b> (1-1440, contoh: <code>60</code>):' },
    { key: 'limitIp', prompt: 'Limit IP (contoh: <code>1</code>, <code>0</code> = unlimited):' },
    { key: 'quotaGb', prompt: 'Limit Kuota GB (<code>0</code> = unlimited):' },
  ];
}

function renewSteps(label) {
  return [
    { key: 'username', prompt: `Masukkan <b>Username ${label}</b>:` },
    { key: 'days', prompt: 'Tambah masa aktif berapa <b>hari</b> (contoh: <code>30</code>):' },
    { key: 'quotaGb', prompt: 'Kuota GB baru (ketik <code>-</code> jika tidak diubah, <code>0</code> = unlimited):' },
  ];
}

function limitSteps(label) {
  return [
    { key: 'username', prompt: `Masukkan <b>Username ${label}</b>:` },
    { key: 'limitIp', prompt: 'Limit IP baru (<code>-</code> lewati, <code>0</code> = unlimited):' },
    { key: 'quotaGb', prompt: 'Limit Kuota GB baru (<code>50</code>, <code>+50</code>, atau <code>-</code> lewati):' },
  ];
}

function buildStaticWizard(action, extra) {
  const map = {
    ssh_create: () => makeWiz('ssh_create', 'Create Akun SSH / OpenVPN', 'm:ssh', [
      { key: 'username', prompt: 'Masukkan <b>Username</b> (contoh: <code>budi01</code>):' },
      { key: 'password', prompt: 'Masukkan <b>Password</b>:', sensitive: true },
      { key: 'days', prompt: 'Masukkan <b>Masa Aktif (hari)</b> (contoh: <code>30</code>):' },
      { key: 'limitIp', prompt: 'Masukkan <b>Limit IP</b> (<code>0</code> = unlimited):' },
      { key: 'quotaGb', prompt: 'Masukkan <b>Limit Kuota GB</b> (<code>0</code> = unlimited):' },
    ]),
    ssh_trial: () => makeWiz('ssh_trial', 'Trial Akun SSH / OpenVPN', 'm:ssh', trialSteps()),
    ssh_pass: () => makeWiz('ssh_pass', 'Ubah Password SSH / OpenVPN', 'm:ssh', [
      { key: 'username', prompt: 'Masukkan <b>Username SSH</b>:' },
      { key: 'password', prompt: 'Masukkan <b>Password Baru</b> (pesan akan dihapus otomatis):', sensitive: true },
    ]),
    ssh_renew: () => makeWiz('ssh_renew', 'Renew Akun SSH', 'm:ssh', renewSteps('SSH')),
    ssh_limit: () => makeWiz('ssh_limit', 'Edit Limit IP & Kuota SSH', 'm:ssh', limitSteps('SSH')),
    xray_protos: () => makeWiz('xray_protos', 'Cek Protokol Xray User', 'm:xray', userSteps('Xray')),
    bak_create: () => makeWiz('bak_create', 'Buat Backup Enkripsi AES-256', 'm:backup', [
      { key: 'password', prompt: 'Masukkan <b>Password Enkripsi Backup</b> (minimal 4 karakter; pesan akan dihapus otomatis):', sensitive: true },
    ]),
    bak_restore: () => makeWiz('bak_restore', 'Restore Backup VPS', 'm:backup', [
      { key: 'source', prompt: 'Masukkan <b>URL Backup</b> (<code>https://.../backup/...</code>) atau <b>UID Backup</b> tersimpan:' },
      { key: 'password', prompt: 'Masukkan <b>Password Backup</b> (ketik <code>-</code> jika backup format lama tanpa enkripsi):', sensitive: true },
    ]),
    bak_del: () => makeWiz('bak_del', 'Hapus File Backup', 'm:backup', [
      { key: 'uid', prompt: 'Masukkan <b>UID Backup</b> yang ingin dihapus (lihat di Daftar Backup):' },
    ]),
    dom_point: () => makeWiz('dom_point', 'Check Pointing Domain', 'm:mon', [
      { key: 'domain', prompt: 'Masukkan <b>Domain</b> yang dicek (ketik <code>-</code> untuk domain aktif VPS):' },
    ]),
    dom_change: () => makeWiz('dom_change', 'Change Domain & SSL', 'm:cfg', [
      { key: 'domain', prompt: 'Masukkan <b>Domain Baru</b> yang sudah pointing ke IP VPS:' },
    ]),
    ar_custom: () => makeWiz('ar_custom', 'Atur Jam Auto-Reboot', 'm:autoreboot', [
      { key: 'hour', prompt: 'Masukkan <b>Jam Reboot (0-23)</b> sesuai waktu server:' },
    ]),
    banner: () => makeWiz('banner', 'Ubah Banner SSH (/etc/issue.net)', 'm:cfg', [
      { key: 'text', prompt: 'Kirim teks <b>Banner SSH</b> baru (boleh beberapa baris):' },
    ]),
    cfg_key: () => makeWiz('cfg_key', `Ubah ${extra}`, 'm:cfg', [
      { key: 'value', prompt: `Masukkan nilai baru untuk <b>${esc(extra)}</b> (ketik <code>NONE</code> untuk kosongkan):` },
    ], { key: extra }),
    sdns_inst: () => makeWiz('sdns_inst', 'Install SlowDNS (DNSTT)', 'm:extra', [
      { key: 'nsDomain', prompt: 'Masukkan <b>NS Domain</b> (contoh: <code>ns.domainanda.com</code>):' },
      { key: 'dns', prompt: 'Masukkan <b>DNS Resolver</b> (ketik <code>-</code> untuk default <code>1.1.1.1</code>):' },
    ]),
    sdns_ns: () => makeWiz('sdns_ns', 'Ubah NS Domain SlowDNS', 'm:extra', [
      { key: 'nsDomain', prompt: 'Masukkan <b>NS Domain</b> baru:' },
    ]),
    sdns_dns: () => makeWiz('sdns_dns', 'Ubah DNS Resolver SlowDNS', 'm:extra', [
      { key: 'dns', prompt: 'Masukkan <b>IP DNS Resolver</b> baru (contoh: <code>1.1.1.1</code> atau <code>8.8.8.8</code>):' },
    ]),
    srv_add: () => makeWiz('srv_add', 'Tambah VPS Baru', 'm:srv', [
      { key: 'name', prompt: 'Masukkan <b>Nama Label VPS</b> (contoh: <code>SG-1</code>):' },
      { key: 'baseUrl', prompt: 'Masukkan <b>Base URL API VPS</b> (contoh: <code>https://panel.domainanda.com/api/v1</code>):' },
      { key: 'apiKey', prompt: 'Masukkan <b>API Key VPS</b> (cek via menu VPS <code>[11] REST API Manager</code>; pesan akan dihapus otomatis):', sensitive: true },
    ]),
    factory_reset: () => makeWiz('factory_reset', 'Factory Reset VPS (Hapus Semua Akun & Reset Config)', 'm:maint', [
      { key: 'confirm', prompt: 'PERINGATAN: Semua akun SSH & Xray akan dihapus dan konfigurasi dikembalikan ke default.\n\nKetik tepat <code>RESET</code> untuk melanjutkan:' },
    ]),
    tgvps_tok: () => makeWiz('tgvps_tok', 'Atur Token Notif Telegram VPS', 'm:tgvps', [
      { key: 'token', prompt: 'Masukkan <b>Bot Token</b> (format <code>123456:ABC...</code>, atau ketik <code>NONE</code> untuk hapus; pesan akan dihapus otomatis):', sensitive: true },
    ]),
    tgvps_cid: () => makeWiz('tgvps_cid', 'Atur Chat ID Notif Telegram VPS', 'm:tgvps', [
      { key: 'chatId', prompt: 'Masukkan <b>Chat ID Telegram</b> (angka / ID grup, atau ketik <code>NONE</code> untuk hapus):' },
    ]),
    api_ips: () => makeWiz('api_ips', 'Atur IP Allowlist REST API VPS', 'm:apiadm', [
      { key: 'allowIps', prompt: 'Masukkan daftar IP dipisah koma (contoh: <code>1.2.3.4,5.6.7.8</code>) atau ketik <code>ANY</code> untuk izinkan semua IP:' },
    ]),
    api_cors: () => makeWiz('api_cors', 'Atur CORS Origins REST API VPS', 'm:apiadm', [
      { key: 'corsOrigins', prompt: 'Masukkan <code>*</code>, <code>none</code>, atau daftar origin dipisah koma (contoh: <code>https://panel.domain.com</code>):' },
    ]),
    api_mc: () => makeWiz('api_mc', 'Atur Max Children REST API VPS', 'm:apiadm', [
      { key: 'maxChildren', prompt: 'Masukkan jumlah <b>Max Children</b> (1-128, default <code>32</code>):' },
    ]),
  };
  return map[action] ? map[action]() : null;
}

function buildWizard(action, extra = '') {
  if (String(action || '').startsWith('lic_')) {
    return buildLicenseWizard(action, extra);
  }
  if (['ssh_detail', 'ssh_lock', 'ssh_unlock', 'ssh_kick', 'ssh_del'].includes(action)) {
    return makeWiz(action, `SSH: ${action.replace('ssh_', '').toUpperCase()}`, 'm:ssh', userSteps('SSH'));
  }
  const upper = String(extra || '').toUpperCase();
  const xBack = `xp:${extra}`;
  if (action === 'xray_create') {
    return makeWiz('xray_create', `Create Xray ${upper}`, xBack, [
      { key: 'username', prompt: 'Masukkan <b>Username</b>:' },
      { key: 'days', prompt: 'Masukkan <b>Masa Aktif (hari)</b> (contoh: <code>30</code>):' },
      { key: 'limitIp', prompt: 'Masukkan <b>Limit IP</b> (<code>0</code> = unlimited):' },
      { key: 'quotaGb', prompt: 'Masukkan <b>Limit Kuota GB</b> (<code>0</code> = unlimited):' },
      { key: 'uuid', prompt: 'Custom UUID/Password (ketik <code>-</code> untuk acak otomatis):' },
    ], { proto: extra });
  }
  if (action === 'xray_trial') return makeWiz('xray_trial', `Trial Xray ${upper}`, xBack, trialSteps(), { proto: extra });
  if (action === 'xray_renew') return makeWiz('xray_renew', `Renew Xray ${upper}`, xBack, renewSteps(upper), { proto: extra });
  if (action === 'xray_limit') return makeWiz('xray_limit', `Edit Limit Xray ${upper}`, xBack, limitSteps(upper), { proto: extra });
  if (['xray_detail', 'xray_lock', 'xray_unlock', 'xray_del'].includes(action)) {
    return makeWiz(action, `Xray ${upper}: ${action.replace('xray_', '').toUpperCase()}`, xBack, userSteps(upper), { proto: extra });
  }
  return buildStaticWizard(action, extra);
}

async function runSshWizard({ tg, client, chatId, type, d }) {
  const back = kb.backKb('m:ssh', '<< Menu SSH');
  if (type === 'ssh_create') {
    const res = await client.createSsh({
      username: d.username, password: d.password, days: Number(d.days),
      limitIp: Number(d.limitIp), quotaGb: Number(d.quotaGb),
    });
    return tg.sendMessage(chatId, fmt.formatAccountHtml(res), back);
  }
  if (type === 'ssh_trial') {
    const res = await client.trialSsh({ minutes: Number(d.minutes), limitIp: Number(d.limitIp), quotaGb: Number(d.quotaGb) });
    return tg.sendMessage(chatId, fmt.formatAccountHtml(res), back);
  }
  if (type === 'ssh_detail') return tg.sendMessage(chatId, fmt.formatAccountHtml(await client.getAccount('ssh', d.username)), back);
  if (type === 'ssh_renew') {
    const q = d.quotaGb === '-' ? undefined : Number(d.quotaGb);
    const res = await client.renewAccount('ssh', d.username, { days: Number(d.days), quotaGb: q, extend: true });
    return tg.sendMessage(chatId, `<b>♥ Renew SSH Berhasil ♥</b>\n<code>${esc(JSON.stringify(res, null, 2))}</code>`, back);
  }
  if (type === 'ssh_limit') {
    const params = {};
    if (d.limitIp !== '-') params.limitIp = Number(d.limitIp);
    if (d.quotaGb !== '-') params.quotaGb = d.quotaGb;
    const res = await client.updateLimit('ssh', d.username, params);
    return tg.sendMessage(chatId, `<b>♥ Limit SSH Diperbarui ♥</b>\n<code>${esc(JSON.stringify(res, null, 2))}</code>`, back);
  }
  if (type === 'ssh_lock') { await client.lockAccount('ssh', d.username); return tg.sendMessage(chatId, `Akun SSH <code>${esc(d.username)}</code> berhasil di-<b>LOCK</b>.`, back); }
  if (type === 'ssh_unlock') { await client.unlockAccount('ssh', d.username); return tg.sendMessage(chatId, `Akun SSH <code>${esc(d.username)}</code> berhasil di-<b>UNLOCK</b>.`, back); }
  if (type === 'ssh_pass') { await client.setSshPassword(d.username, d.password); return tg.sendMessage(chatId, `Password SSH <code>${esc(d.username)}</code> berhasil diperbarui.`, back); }
  if (type === 'ssh_kick') { await client.kickSsh(d.username); return tg.sendMessage(chatId, `Sesi aktif SSH/OpenVPN <code>${esc(d.username)}</code> telah di-<b>KICK</b>.`, back); }
  if (type === 'ssh_del') { await client.deleteAccount('ssh', d.username); return tg.sendMessage(chatId, `Akun SSH <code>${esc(d.username)}</code> berhasil <b>DIHAPUS</b>.`, back); }
  return null;
}

async function runXrayWizard({ tg, client, chatId, type, d }) {
  if (type === 'xray_protos') {
    const res = await client.getXrayUserProtos(d.username);
    const list = Array.isArray(res.protos) && res.protos.length > 0 ? res.protos.map((p) => p.toUpperCase()).join(', ') : 'Tidak terdaftar di protokol mana pun';
    return tg.sendMessage(chatId, `<b>♥ PROTOKOL XRAY: ${esc(res.username)} ♥</b>\nAktif pada: <code>${esc(list)}</code>`, kb.backKb('m:xray', '<< Menu Xray'));
  }
  const upper = String(d.proto || '').toUpperCase();
  const back = kb.backKb(`xp:${d.proto}`, `<< ${upper}`);
  if (type === 'xray_create') {
    const res = await client.createXray(d.proto, {
      username: d.username, days: Number(d.days), limitIp: Number(d.limitIp),
      quotaGb: Number(d.quotaGb), uuid: d.uuid === '-' ? undefined : d.uuid,
    });
    await tg.sendMessage(chatId, fmt.formatAccountHtml(res), back);
    return tg.sendDocument(chatId, `${d.proto}-${res.username}.txt`, formatAccountMessage(res), `Konfigurasi lengkap ${upper} (${res.username})`);
  }
  if (type === 'xray_trial') {
    const res = await client.trialXray(d.proto, { minutes: Number(d.minutes), limitIp: Number(d.limitIp), quotaGb: Number(d.quotaGb) });
    return tg.sendMessage(chatId, fmt.formatAccountHtml(res), back);
  }
  if (type === 'xray_detail') return tg.sendMessage(chatId, fmt.formatAccountHtml(await client.getAccount(d.proto, d.username)), back);
  if (type === 'xray_renew') {
    const q = d.quotaGb === '-' ? undefined : Number(d.quotaGb);
    const res = await client.renewAccount(d.proto, d.username, { days: Number(d.days), quotaGb: q, extend: true });
    return tg.sendMessage(chatId, `<b>♥ Renew ${esc(upper)} Berhasil ♥</b>\n<code>${esc(JSON.stringify(res, null, 2))}</code>`, back);
  }
  if (type === 'xray_limit') {
    const params = {};
    if (d.limitIp !== '-') params.limitIp = Number(d.limitIp);
    if (d.quotaGb !== '-') params.quotaGb = d.quotaGb;
    const res = await client.updateLimit(d.proto, d.username, params);
    return tg.sendMessage(chatId, `<b>♥ Limit ${esc(upper)} Diperbarui ♥</b>\n<code>${esc(JSON.stringify(res, null, 2))}</code>`, back);
  }
  if (type === 'xray_lock') { await client.lockAccount(d.proto, d.username); return tg.sendMessage(chatId, `Akun ${esc(upper)} <code>${esc(d.username)}</code> berhasil di-<b>LOCK</b>.`, back); }
  if (type === 'xray_unlock') { await client.unlockAccount(d.proto, d.username); return tg.sendMessage(chatId, `Akun ${esc(upper)} <code>${esc(d.username)}</code> berhasil di-<b>UNLOCK</b>.`, back); }
  if (type === 'xray_del') { await client.deleteAccount(d.proto, d.username); return tg.sendMessage(chatId, `Akun ${esc(upper)} <code>${esc(d.username)}</code> berhasil <b>DIHAPUS</b>.`, back); }
  return null;
}

async function runVpsWizard({ tg, client, chatId, type, d }) {
  if (type === 'bak_create') {
    await tg.sendMessage(chatId, 'Membuat arsip backup terenkripsi AES-256 di VPS...');
    const res = await client.backupCreate(d.password);
    const infoTxt = [`URL      : ${res.url}`, `UID      : ${res.uid}`, `Filename : ${res.filename}`, `Ukuran   : ${res.size_human}`, `Waktu    : ${res.created_at}`, `Enkripsi : ${res.encryption}`].join('\n');
    await tg.sendMessage(chatId, `<b>♥ BACKUP BERHASIL DIBUAT ♥</b>\n<code>──────────────────────────────────</code>\n<b>URL</b>      : <code>${esc(res.url)}</code>\n<b>UID</b>      : <code>${esc(res.uid)}</code>\n<b>Ukuran</b>   : ${esc(res.size_human)}\n<b>Enkripsi</b> : ${esc(res.encryption)}\n\n<i>Password tidak ditampilkan ulang demi keamanan.</i>`, kb.backKb('m:backup', '<< Backup & Restore'));
    return tg.sendDocument(chatId, `backup-info-${res.uid}.txt`, infoTxt, 'Info Backup VPS (tanpa password)');
  }
  if (type === 'bak_restore') {
    await tg.sendMessage(chatId, 'Menjalankan restore backup di VPS, mohon tunggu...');
    const res = await client.backupRestore({ source: d.source, password: d.password === '-' ? '' : d.password, insecure: false });
    return tg.sendMessage(chatId, `<b>♥ RESTORE BACKUP SELESAI ♥</b>\nSSH dipulihkan: <b>${res.ssh_synced}/${res.ssh_total}</b>\nXray dipulihkan: <b>${res.xray_total}</b>\nSemua layanan tunneling telah direstart.`, kb.backKb('m:backup', '<< Backup & Restore'));
  }
  if (type === 'bak_del') {
    await client.backupDelete(d.uid);
    return tg.sendMessage(chatId, `Backup UID <code>${esc(d.uid)}</code> berhasil dihapus.`, kb.backKb('m:backup', '<< Backup & Restore'));
  }
  if (type === 'dom_point') {
    const res = await client.checkDomainPointing(d.domain === '-' ? '' : d.domain);
    return tg.sendMessage(chatId, `<b>♥ CHECK POINTING DOMAIN ♥</b>\nDomain    : <code>${esc(res.domain)}</code>\nIP Server : <code>${esc(res.server_ip)}</code>\nDNS A     : <code>${esc(res.resolved_ip || 'tidak ditemukan')}</code>\nStatus    : <b>${esc(res.status)}</b>`, kb.backKb('m:mon', '<< Monitoring'));
  }
  if (type === 'dom_change') {
    await tg.sendMessage(chatId, `Mengubah domain VPS ke ${esc(d.domain)} & menerbitkan SSL...`);
    const res = await client.changeDomain(d.domain);
    return tg.sendMessage(chatId, `<b>♥ DOMAIN DIPERBARUI ♥</b>\nDomain : <code>${esc(res.domain)}</code>\nSSL    : ${res.ssl_issued ? '● Terpasang' : '○ Gagal / cek pointing'}`, kb.backKb('m:cfg', '<< Settings'));
  }
  if (type === 'ar_custom') {
    const res = await client.setAutoReboot(d.hour);
    return tg.sendMessage(chatId, `<b>♥ AUTO-REBOOT DIATUR ♥</b>\nJadwal: <b>${esc(res.schedule || res.message)}</b>`, kb.backKb('m:autoreboot', '<< Auto-Reboot'));
  }
  if (type === 'banner') {
    await client.setBanner(d.text);
    return tg.sendMessage(chatId, '<b>♥ Banner SSH (/etc/issue.net) berhasil diperbarui ♥</b>', kb.backKb('m:cfg', '<< Settings'));
  }
  if (type === 'cfg_key') {
    const res = await client.setConfig(d.key, d.value.toUpperCase() === 'NONE' ? '' : d.value);
    return tg.sendMessage(chatId, `<b>♥ Config Diperbarui ♥</b>\n<code>${esc(res.key)} = ${esc(res.value || '(kosong)')}</code>`, kb.backKb('m:cfg', '<< Settings'));
  }
  return null;
}

async function runExtraAndAdminWizard({ tg, client, chatId, type, d }) {
  if (type === 'sdns_inst') {
    await tg.sendMessage(chatId, 'Menginstall SlowDNS di VPS, mohon tunggu...');
    const res = await client.manageSlowdns({ action: 'install', nsDomain: d.nsDomain, dns: d.dns === '-' ? '1.1.1.1' : d.dns });
    const pub = res.public_key ? `\n<b>PubKey</b>:\n<code>${esc(res.public_key)}</code>` : '';
    return tg.sendMessage(chatId, `<b>♥ SlowDNS Install Selesai ♥</b>${pub}\n<pre>${esc(res.output || res.message)}</pre>`, kb.backKb('m:extra', '<< Extra Packages'));
  }
  if (type === 'sdns_ns') {
    const res = await client.manageSlowdns({ action: 'change-ns', nsDomain: d.nsDomain });
    return tg.sendMessage(chatId, `<b>♥ NS SlowDNS Diperbarui ♥</b>\n<pre>${esc(res.output || res.message)}</pre>`, kb.backKb('m:extra', '<< Extra Packages'));
  }
  if (type === 'sdns_dns') {
    const res = await client.manageSlowdns({ action: 'change-dns', dns: d.dns });
    return tg.sendMessage(chatId, `<b>♥ DNS SlowDNS Diperbarui ♥</b>\n<pre>${esc(res.output || res.message)}</pre>`, kb.backKb('m:extra', '<< Extra Packages'));
  }
  if (type === 'factory_reset') {
    await tg.sendMessage(chatId, 'Menjalankan Factory Reset di VPS, mohon tunggu...');
    const res = await client.factoryReset(d.confirm);
    return tg.sendMessage(chatId, `<b>♥ FACTORY RESET SELESAI ♥</b>\nSSH dihapus: <b>${res.ssh_deleted || 0}</b>\nXray dihapus: <b>${res.xray_deleted || 0}</b>\n${esc(res.message || '')}`, kb.backKb('m:maint', '<< Maintenance'));
  }
  if (type === 'tgvps_tok') {
    const res = await client.setTelegramAlert({ token: d.token.toUpperCase() === 'NONE' ? '' : d.token });
    return tg.sendMessage(chatId, fmt.formatTelegramAlert(res), kb.telegramAlertKb());
  }
  if (type === 'tgvps_cid') {
    const res = await client.setTelegramAlert({ chatId: d.chatId.toUpperCase() === 'NONE' ? '' : d.chatId });
    return tg.sendMessage(chatId, fmt.formatTelegramAlert(res), kb.telegramAlertKb());
  }
  if (type === 'api_ips') {
    const res = await client.updateApiSettings({ allowIps: d.allowIps.toUpperCase() === 'ANY' ? '' : d.allowIps });
    return tg.sendMessage(chatId, `<b>♥ IP Allowlist Diperbarui ♥</b>\nAllowlist: <code>${esc(res.allow_ips || 'Any (semua IP)')}</code>`, kb.backKb('m:apiadm', '<< Kelola REST API'));
  }
  if (type === 'api_cors') {
    const res = await client.updateApiSettings({ corsOrigins: d.corsOrigins });
    return tg.sendMessage(chatId, `<b>♥ CORS Origins Diperbarui ♥</b>\nCORS: <code>${esc(res.cors_origins || 'disabled')}</code>`, kb.backKb('m:apiadm', '<< Kelola REST API'));
  }
  if (type === 'api_mc') {
    const res = await client.updateApiSettings({ maxChildren: Number(d.maxChildren) });
    return tg.sendMessage(chatId, `<b>♥ Max Children Diperbarui ♥</b>\nMax Children: <code>${esc(res.max_children)}</code>`, kb.backKb('m:apiadm', '<< Kelola REST API'));
  }
  return null;
}

async function finishWizard(ctx, chatId, wiz) {
  if (wiz.type.startsWith('lic_')) {
    return runLicenseWizard(ctx, chatId, wiz);
  }
  const { tg, store, insecure, requireServer } = ctx;
  const d = wiz.data;
  if (wiz.type === 'srv_add') {
    const testClient = createTunnelClient({ baseUrl: d.baseUrl, apiKey: d.apiKey, rejectUnauthorized: !insecure });
    await tg.sendMessage(chatId, 'Menguji koneksi ke API VPS...');
    const info = await testClient.getServerInfo();
    const rec = store.addServer({ name: d.name, baseUrl: d.baseUrl, apiKey: d.apiKey, rejectUnauthorized: !insecure });
    return tg.sendMessage(chatId, `<b>♥ VPS Berhasil Ditambahkan ♥</b>\nNama: <b>${esc(rec.name)}</b>\nDomain: <code>${esc(info.domain)}</code>\nIP: <code>${esc(info.ip)}</code>`, kb.serversMenuKb(store.list(), rec.id));
  }
  const client = await requireServer(chatId, null);
  if (!client) return null;

  const args = { tg, client, chatId, type: wiz.type, d };
  if (wiz.type.startsWith('ssh_')) return runSshWizard(args);
  if (wiz.type.startsWith('xray_')) return runXrayWizard(args);
  const vpsRes = await runVpsWizard(args);
  if (vpsRes !== null) return vpsRes;
  const admRes = await runExtraAndAdminWizard(args);
  if (admRes !== null) return admRes;
  return tg.sendMessage(chatId, 'Aksi tidak dikenali.', kb.mainMenuKb(Boolean(store.getActive())));
}

module.exports = { buildWizard, finishWizard };
