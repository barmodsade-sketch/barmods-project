'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { readTunnelApiEnv } = require('./env');

class ServerStore {
  constructor(dataDir, defaultVps = null, localApiOpts = null) {
    this.dataDir = dataDir;
    this.filePath = path.join(dataDir, 'servers.json');
    this.localApiEnvFile = String((localApiOpts && localApiOpts.apiEnvFile) || '').trim();
    const cleanLocalName = String((localApiOpts && localApiOpts.name) || '').trim().slice(0, 40);
    this.localVpsName = cleanLocalName || 'VPS Lokal';
    this._localEnvStat = null;
    this.state = { activeId: null, servers: [] };
    this._load(defaultVps);
  }

  _load(defaultVps) {
    fs.mkdirSync(this.dataDir, { recursive: true, mode: 0o700 });
    if (fs.existsSync(this.filePath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf8'));
        if (parsed && Array.isArray(parsed.servers)) {
          this.state = {
            activeId: parsed.activeId || (parsed.servers[0] && parsed.servers[0].id) || null,
            servers: parsed.servers,
          };
        }
      } catch (err) {
        console.error(`[store] File servers.json rusak, reset kosong: ${err.message}`);
      }
    }
    this.syncLocalVps(true);
    if (this.state.servers.length === 0 && defaultVps && defaultVps.baseUrl && defaultVps.apiKey) {
      this.addServer(defaultVps);
    }
  }

  syncLocalVps(force = false) {
    if (!this.localApiEnvFile) return null;
    const existing = this.state.servers.find((s) => s.isLocal === true || s.id === 'local-vps') || null;
    let stat;
    try {
      stat = fs.statSync(this.localApiEnvFile);
    } catch {
      return existing;
    }
    if (
      !force &&
      existing &&
      this._localEnvStat &&
      this._localEnvStat.mtimeMs === stat.mtimeMs &&
      this._localEnvStat.size === stat.size &&
      this._localEnvStat.ino === stat.ino
    ) {
      return existing;
    }
    this._localEnvStat = { mtimeMs: stat.mtimeMs, size: stat.size, ino: stat.ino };
    const parsed = readTunnelApiEnv(this.localApiEnvFile);
    if (!parsed || !parsed.apiKey) return existing;

    const rawPort = Number(parsed.apiPort);
    const port = Number.isInteger(rawPort) && rawPort >= 1024 && rawPort <= 65535 ? rawPort : 10080;
    const baseUrl = `http://127.0.0.1:${port}/api/v1`;
    const apiKey = parsed.apiKey;

    if (!existing) {
      const record = {
        id: 'local-vps',
        name: this.localVpsName,
        baseUrl,
        apiKey,
        rejectUnauthorized: false,
        isLocal: true,
        createdAt: new Date().toISOString(),
      };
      this.state.servers.unshift(record);
      if (!this.state.activeId) {
        this.state.activeId = 'local-vps';
      }
      this._save();
      return record;
    }

    let changed = false;
    if (existing.baseUrl !== baseUrl) { existing.baseUrl = baseUrl; changed = true; }
    if (existing.apiKey !== apiKey) { existing.apiKey = apiKey; changed = true; }
    if (existing.rejectUnauthorized !== false) { existing.rejectUnauthorized = false; changed = true; }
    if (existing.isLocal !== true) { existing.isLocal = true; changed = true; }
    if (this.localVpsName && existing.name !== this.localVpsName) { existing.name = this.localVpsName; changed = true; }
    if (!this.state.activeId) { this.state.activeId = existing.id; changed = true; }
    if (changed) this._save();
    return existing;
  }

  _save() {
    fs.mkdirSync(this.dataDir, { recursive: true, mode: 0o700 });
    const tmp = `${this.filePath}.tmp.${process.pid}`;
    fs.writeFileSync(tmp, JSON.stringify(this.state, null, 2), { mode: 0o600 });
    fs.renameSync(tmp, this.filePath);
    try {
      fs.chmodSync(this.filePath, 0o600);
    } catch {
      // Non-POSIX filesystems ignore chmod
    }
  }

  list() {
    return this.state.servers.slice();
  }

  getActive() {
    if (!this.state.servers.length) return null;
    const found = this.state.servers.find((s) => s.id === this.state.activeId);
    return found || this.state.servers[0];
  }

  setActive(id) {
    const target = this.state.servers.find((s) => s.id === id);
    if (!target) return null;
    this.state.activeId = target.id;
    this._save();
    return target;
  }

  addServer({ name, baseUrl, apiKey, rejectUnauthorized = true }) {
    const id = crypto.randomBytes(4).toString('hex');
    const cleanName = String(name || 'VPS').trim().slice(0, 40) || 'VPS';
    const cleanUrl = String(baseUrl || '').trim().replace(/\/+$/, '');
    const cleanKey = String(apiKey || '').trim();
    const record = {
      id,
      name: cleanName,
      baseUrl: cleanUrl,
      apiKey: cleanKey,
      rejectUnauthorized: Boolean(rejectUnauthorized),
      createdAt: new Date().toISOString(),
    };
    this.state.servers.push(record);
    this.state.activeId = id;
    this._save();
    return record;
  }

  updateApiKey(id, newKey) {
    const target = this.state.servers.find((s) => s.id === id);
    if (!target) return null;
    target.apiKey = String(newKey || '').trim();
    this._save();
    return target;
  }

  removeServer(id) {
    const idx = this.state.servers.findIndex((s) => s.id === id);
    if (idx === -1) return false;
    if (this.state.servers[idx].isLocal === true) return false;
    this.state.servers.splice(idx, 1);
    if (this.state.activeId === id) {
      this.state.activeId = (this.state.servers[0] && this.state.servers[0].id) || null;
    }
    this._save();
    return true;
  }
}

module.exports = { ServerStore };
