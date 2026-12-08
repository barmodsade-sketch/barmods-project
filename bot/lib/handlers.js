'use strict';

const { createTunnelClient } = require('./vps-api');
const { esc } = require('./telegram');
const fmt = require('./formatters');
const kb = require('./keyboards');
const { buildWizard, finishWizard } = require('./wizards');
const { dispatchCallback } = require('./callbacks');
const { handlePublicLicenseCommand, handleAdminLicenseCommand } = require('./license-handlers');

const SESSION_TTL_MS = 10 * 60 * 1000;

function createSessionStore() {
  const sessions = new Map();
  return {
    set(chatId, data) {
      sessions.set(String(chatId), { ...data, expiresAt: Date.now() + SESSION_TTL_MS });
    },
    get(chatId) {
      const key = String(chatId);
      const s = sessions.get(key);
      if (!s) return null;
      if (Date.now() > s.expiresAt) {
        sessions.delete(key);
        return null;
      }
      return s;
    },
    clear(chatId) {
      sessions.delete(String(chatId));
    },
  };
}

async function handleSlashCommand(ctx, chatId, text) {
  const { tg, store, sessions, renderDashboard, requireServer, startWizard } = ctx;
  if (text === '/cancel' || text === '/start' || text === '/menu') {
    sessions.clear(chatId);
    await renderDashboard(chatId);
    return true;
  }
  if (text === '/status') {
    sessions.clear(chatId);
    const client = await requireServer(chatId, null);
    if (!client) return true;
    try {
      const [sys, bw] = await Promise.all([client.getSystemInfo(), client.getBandwidth()]);
      await tg.sendMessage(chatId, `${fmt.formatSystemInfo(sys)}\n\n${fmt.formatBandwidth(bw)}`, kb.backKb('m:home', '<< Utama'));
    } catch (err) {
      await tg.sendMessage(chatId, fmt.formatApiError(err, 'Gagal mengambil status'), kb.backKb('m:home'));
    }
    return true;
  }
  if (text === '/backup' || text === '/restore') {
    sessions.clear(chatId);
    await startWizard(chatId, null, buildWizard(text === '/backup' ? 'bak_create' : 'bak_restore'));
    return true;
  }
  if (text === '/servers') {
    sessions.clear(chatId);
    if (typeof store.syncLocalVps === 'function') store.syncLocalVps();
    const srv = store.getActive();
    await tg.sendMessage(chatId, `<b>♥ MULTI-VPS & UPDATE ♥</b>\nVPS aktif: <b>${esc(srv ? srv.name : 'Belum ada')}</b>`, kb.serversMenuKb(store.list(), srv && srv.id));
    return true;
  }
  return false;
}

async function handleWizardStep(ctx, msg, wiz) {
  const { tg, sessions } = ctx;
  const chatId = msg.chat.id;
  const curStep = wiz.steps[wiz.stepIdx];
  if (curStep.sensitive && msg.message_id) await tg.deleteMessage(chatId, msg.message_id);
  wiz.data[curStep.key] = String(msg.text || '').trim();
  wiz.stepIdx += 1;

  if (wiz.stepIdx < wiz.steps.length) {
    sessions.set(chatId, wiz);
    await tg.sendMessage(chatId, `<b>${esc(wiz.title)}</b>\n\n${wiz.steps[wiz.stepIdx].prompt}`, kb.cancelKb(wiz.back || 'm:home'));
    return;
  }

  sessions.clear(chatId);
  try {
    await finishWizard(ctx, chatId, wiz);
  } catch (err) {
    await tg.sendMessage(chatId, fmt.formatApiError(err, `Gagal menjalankan ${wiz.title}`), kb.backKb(wiz.back || 'm:home'));
  }
}

function buildRouterContext({ tg, store, licenseStore, insecure, sessions }) {
  const getClient = () => {
    if (typeof store.syncLocalVps === 'function') store.syncLocalVps();
    const srv = store.getActive();
    if (!srv) return null;
    return createTunnelClient({
      baseUrl: srv.baseUrl,
      apiKey: srv.apiKey,
      rejectUnauthorized: insecure ? false : srv.rejectUnauthorized !== false,
    });
  };

  const renderScreen = (chatId, messageId, text, markup) =>
    (messageId ? tg.editMessageText(chatId, messageId, text, markup) : tg.sendMessage(chatId, text, markup));

  const renderDashboard = async (chatId, messageId = null) => {
    if (typeof store.syncLocalVps === 'function') store.syncLocalVps();
    const srv = store.getActive();
    let text;
    if (!srv) {
      text = fmt.formatDashboard(null, null);
    } else {
      try {
        text = fmt.formatDashboard(srv, await getClient().getServerInfo());
      } catch (err) {
        text = fmt.formatDashboard(srv, null, err.message);
      }
    }
    return renderScreen(chatId, messageId, text, kb.mainMenuKb(Boolean(srv)));
  };

  const requireServer = async (chatId, messageId) => {
    const client = getClient();
    if (client) return client;
    await renderScreen(chatId, messageId, 'Belum ada VPS yang terhubung. Tambahkan VPS terlebih dahulu.', kb.mainMenuKb(false));
    return null;
  };

  const startWizard = (chatId, messageId, wizard) => {
    sessions.set(chatId, wizard);
    return renderScreen(chatId, messageId, `<b>${esc(wizard.title)}</b>\n\n${wizard.steps[0].prompt}`, kb.cancelKb(wizard.back || 'm:home'));
  };

  return {
    tg, store, licenseStore, insecure, sessions,
    clearSession: (id) => sessions.clear(id),
    getClient, renderDashboard, renderScreen, requireServer, startWizard,
  };
}

function createBotRouter({ tg, store, licenseStore = null, adminIds, insecure = false }) {
  const sessions = createSessionStore();
  const isAdmin = (userId) => Boolean(adminIds && adminIds.size > 0 && adminIds.has(String(userId)));
  const ctx = buildRouterContext({ tg, store, licenseStore, insecure, sessions });

  const handleMessage = async (msg) => {
    const chatId = msg.chat && msg.chat.id;
    const userId = msg.from && msg.from.id;
    if (!chatId || !userId) return;
    try {
      if (await handlePublicLicenseCommand(ctx, msg)) return;
    } catch (err) {
      await tg.sendMessage(chatId, fmt.formatApiError(err, 'Gagal Memproses Lisensi'));
      return;
    }
    if (!isAdmin(userId)) {
      await tg.sendMessage(
        chatId,
        `Akses ditolak. User ID Anda: <code>${esc(userId)}</code>\n<i>Untuk klaim lisensi otomatis:</i> <code>/claim KODE IP [NAMA]</code> atau <code>/daftarip IP [NAMA]</code>`
      );
      return;
    }
    const text = String(msg.text || '').trim();
    try {
      if (await handleAdminLicenseCommand(ctx, msg)) return;
    } catch (err) {
      await tg.sendMessage(chatId, fmt.formatApiError(err, 'Gagal Memproses Lisensi'), kb.backKb('m:lic', '<< Lisensi IP'));
      return;
    }
    if (await handleSlashCommand(ctx, chatId, text)) return;
    const wiz = sessions.get(chatId);
    if (!wiz) { await ctx.renderDashboard(chatId); return; }
    await handleWizardStep(ctx, msg, wiz);
  };

  const handleCallback = async (cq) => {
    const chatId = cq.message && cq.message.chat && cq.message.chat.id;
    const messageId = cq.message && cq.message.message_id;
    const userId = cq.from && cq.from.id;
    if (!chatId || !userId) return;
    if (!isAdmin(userId)) {
      await tg.answerCallbackQuery(cq.id, 'Akses ditolak (bukan admin).', true);
      return;
    }
    await tg.answerCallbackQuery(cq.id);
    try {
      await dispatchCallback(ctx, chatId, messageId, String(cq.data || ''));
    } catch (err) {
      await ctx.renderScreen(chatId, messageId, fmt.formatApiError(err), kb.backKb('m:home', '<< Menu Utama'));
    }
  };

  const handleUpdate = async (update) => {
    if (!update || typeof update !== 'object') return;
    if (update.callback_query) await handleCallback(update.callback_query);
    else if (update.message) await handleMessage(update.message);
  };

  return { handleUpdate };
}

module.exports = { createBotRouter };
