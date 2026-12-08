'use strict';

const { loadConfig } = require('./lib/env');
const { ServerStore } = require('./lib/store');
const { LicenseStore } = require('./lib/license-store');
const { createGitHubLicenseClient } = require('./lib/github-license');
const { TelegramClient } = require('./lib/telegram');
const { createBotRouter } = require('./lib/handlers');

const config = loadConfig(__dirname);

if (!config.botToken || config.botToken.includes('GANTI_DENGAN_TOKEN')) {
  console.error('[FATAL] BOT_TOKEN belum diatur! Isi di Variables Pterodactyl, file .env, atau config.json.');
  process.exit(1);
}
if (config.adminIds.size === 0) {
  console.error('[FATAL] ADMIN_IDS belum diatur! Masukkan Telegram User ID admin (contoh: 123456789).');
  process.exit(1);
}

const store = new ServerStore(config.dataDir, config.defaultVps, {
  apiEnvFile: config.localApiEnvFile,
  name: config.localVpsName,
});
const licenseStore = new LicenseStore(config.dataDir, config.githubLicense);
const tg = new TelegramClient(config.botToken);
const router = createBotRouter({
  tg,
  store,
  licenseStore,
  adminIds: config.adminIds,
  insecure: config.insecure,
});

const AUTO_CLEAN_INTERVAL_MS = 6 * 60 * 60 * 1000;
const autoCleanTimer = setInterval(async () => {
  if (!licenseStore.getAutoSettings().autoCleanExpired) return;
  const ghCfg = licenseStore.getGitHubConfig();
  if (!ghCfg.token) return;
  try {
    const res = await createGitHubLicenseClient(ghCfg).purgeExpired();
    if (res.removedCount > 0) {
      console.log(`[LICENSE] Auto-clean menghapus ${res.removedCount} IP expired di GitHub.`);
    }
  } catch (err) {
    console.warn(`[LICENSE] Auto-clean gagal: ${err.message}`);
  }
}, AUTO_CLEAN_INTERVAL_MS);
autoCleanTimer.unref();

let running = true;
let offset = 0;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function start() {
  const me = await tg.getMe();
  console.log(`[BOOT] Bot aktif sebagai @${me.username} (ID: ${me.id})`);
  console.log(`[BOOT] Admin terdaftar: ${Array.from(config.adminIds).join(', ')}`);
  console.log(`[BOOT] Jumlah VPS tersimpan: ${store.list().length}`);
  if (config.localApiEnvFile) {
    console.log(`[BOOT] Integrasi VPS lokal aktif (auto-sync API key dari ${config.localApiEnvFile})`);
  }

  await tg.setMyCommands([
    { command: 'start', description: 'Buka Dashboard Panel VPS' },
    { command: 'menu', description: 'Tampilkan Menu Utama' },
    { command: 'license', description: 'Kelola Lisensi IP GitHub (Manual & Otomatis)' },
    { command: 'addip', description: 'Tambah Lisensi IP: /addip IP HARI [NAMA]' },
    { command: 'cekip', description: 'Cek Status Lisensi IP: /cekip IP' },
    { command: 'claim', description: 'Klaim Voucher Lisensi: /claim KODE IP [NAMA]' },
    { command: 'daftarip', description: 'Daftar Auto-Trial IP: /daftarip IP [NAMA]' },
    { command: 'status', description: 'Ringkasan Sistem & Bandwidth VPS' },
    { command: 'backup', description: 'Buat Backup Terenkripsi (AES-256)' },
    { command: 'restore', description: 'Restore Backup VPS (URL / UID)' },
    { command: 'servers', description: 'Kelola Multi-VPS & Update Script' },
    { command: 'cancel', description: 'Batalkan input yang sedang berjalan' },
  ]).catch((err) => console.warn(`[WARN] Gagal setMyCommands: ${err.message}`));

  let backoffMs = 1500;
  while (running) {
    try {
      const updates = await tg.getUpdates(offset, 25);
      backoffMs = 1500;
      for (const u of updates) {
        offset = u.update_id + 1;
        router.handleUpdate(u).catch((err) => {
          console.error(`[ERROR] Handler gagal pada update ${u.update_id}: ${err.message}`);
        });
      }
    } catch (err) {
      if (!running) break;
      console.error(`[POLL] ${err.message} (retry dalam ${backoffMs}ms)`);
      await sleep(backoffMs);
      backoffMs = Math.min(backoffMs * 2, 30000);
    }
  }
}

function shutdown(signal) {
  console.log(`[STOP] Menerima sinyal ${signal}, menghentikan bot...`);
  running = false;
  setTimeout(() => process.exit(0), 500).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('unhandledRejection', (err) => console.error('[UNHANDLED]', err));

start().catch((err) => {
  console.error(`[FATAL] Gagal menjalankan bot: ${err.message}`);
  process.exit(1);
});
