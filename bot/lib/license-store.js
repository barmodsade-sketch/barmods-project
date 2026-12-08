'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

function defaultState() {
  return {
    github: { token: '', repo: '', branch: '', filePath: '' },
    autoTrial: { enabled: false, days: 1, claimedUsers: {} },
    autoCleanExpired: false,
    vouchers: [],
  };
}

class LicenseStore {
  constructor(dataDir, envDefaults = {}) {
    this.dataDir = dataDir;
    this.filePath = path.join(dataDir, 'license-settings.json');
    this.envDefaults = {
      token: String(envDefaults.token || '').trim(),
      repo: String(envDefaults.repo || 'barmodsade-sketch/barmods-project').trim(),
      branch: String(envDefaults.branch || 'main').trim(),
      filePath: String(envDefaults.filePath || 'izin').trim(),
      apiBase: String(envDefaults.apiBase || 'https://api.github.com').trim(),
    };
    this.state = defaultState();
    this._load();
  }

  _load() {
    fs.mkdirSync(this.dataDir, { recursive: true });
    if (!fs.existsSync(this.filePath)) return;
    try {
      const parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf8'));
      if (parsed && typeof parsed === 'object') {
        const base = defaultState();
        this.state = {
          github: { ...base.github, ...parsed.github },
          autoTrial: { ...base.autoTrial, ...parsed.autoTrial, claimedUsers: { ...(parsed.autoTrial && parsed.autoTrial.claimedUsers) } },
          autoCleanExpired: Boolean(parsed.autoCleanExpired),
          vouchers: Array.isArray(parsed.vouchers) ? parsed.vouchers : [],
        };
      }
    } catch (err) {
      console.error(`[license-store] Gagal membaca license-settings.json: ${err.message}`);
    }
  }

  _save() {
    fs.mkdirSync(this.dataDir, { recursive: true });
    const tmp = `${this.filePath}.tmp.${process.pid}`;
    fs.writeFileSync(tmp, JSON.stringify(this.state, null, 2), { mode: 0o600 });
    fs.renameSync(tmp, this.filePath);
    try {
      fs.chmodSync(this.filePath, 0o600);
    } catch {
      // Non-POSIX filesystems ignore chmod
    }
  }

  getGitHubConfig() {
    const g = this.state.github || {};
    return {
      token: g.token || this.envDefaults.token,
      repo: g.repo || this.envDefaults.repo,
      branch: g.branch || this.envDefaults.branch,
      filePath: g.filePath || this.envDefaults.filePath,
      apiBase: this.envDefaults.apiBase,
    };
  }

  setGitHubConfig(partial = {}) {
    for (const k of ['token', 'repo', 'branch', 'filePath']) {
      if (partial[k] !== undefined) this.state.github[k] = String(partial[k] || '').trim();
    }
    this._save();
    return this.getGitHubConfig();
  }

  getAutoSettings() {
    const t = this.state.autoTrial || { enabled: false, days: 1, claimedUsers: {} };
    return {
      autoTrialEnabled: Boolean(t.enabled),
      autoTrialDays: Number(t.days || 1),
      claimedCount: Object.keys(t.claimedUsers || {}).length,
      autoCleanExpired: Boolean(this.state.autoCleanExpired),
      voucherCount: this.state.vouchers.filter((v) => v.usedCount < v.maxUses).length,
    };
  }

  setAutoTrial({ enabled, days } = {}) {
    if (enabled !== undefined) this.state.autoTrial.enabled = Boolean(enabled);
    if (days !== undefined) {
      const n = Number(days);
      if (!Number.isInteger(n) || n < 1 || n > 365) throw new Error('Durasi Auto-Trial harus 1-365 hari');
      this.state.autoTrial.days = n;
    }
    this._save();
    return this.getAutoSettings();
  }

  setAutoClean(enabled) {
    this.state.autoCleanExpired = Boolean(enabled);
    this._save();
    return this.getAutoSettings();
  }

  getTrialClaim(userId) {
    return (this.state.autoTrial.claimedUsers || {})[String(userId)] || null;
  }

  recordTrialClaim(userId, ip, expDate) {
    this.state.autoTrial.claimedUsers[String(userId)] = {
      ip,
      expDate,
      claimedAt: new Date().toISOString(),
    };
    this._save();
  }

  createVoucher({ days = 30, lifetime = false, maxUses = 1 } = {}) {
    const uses = Number(maxUses || 1);
    if (!Number.isInteger(uses) || uses < 1 || uses > 100) throw new Error('Kuota pakai voucher harus 1-100');
    const code = `BM-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const voucher = {
      code,
      days: lifetime ? 0 : Number(days),
      lifetime: Boolean(lifetime),
      maxUses: uses,
      usedCount: 0,
      uses: [],
      createdAt: new Date().toISOString(),
    };
    this.state.vouchers.push(voucher);
    this._save();
    return voucher;
  }

  listVouchers() {
    return this.state.vouchers.slice();
  }

  findValidVoucher(rawCode) {
    const code = String(rawCode || '').trim().toUpperCase();
    const v = this.state.vouchers.find((item) => item.code === code);
    if (!v || v.usedCount >= v.maxUses) return null;
    return v;
  }

  consumeVoucher(rawCode, { userId, ip, client }) {
    const v = this.findValidVoucher(rawCode);
    if (!v) return null;
    v.usedCount += 1;
    v.uses.push({ userId: String(userId), ip, client, at: new Date().toISOString() });
    this._save();
    return v;
  }

  deleteVoucher(rawCode) {
    const code = String(rawCode || '').trim().toUpperCase();
    const idx = this.state.vouchers.findIndex((item) => item.code === code);
    if (idx === -1) return false;
    this.state.vouchers.splice(idx, 1);
    this._save();
    return true;
  }
}

module.exports = { LicenseStore };
