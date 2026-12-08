'use strict';

const fs = require('node:fs');
const path = require('node:path');

function loadDotEnv(filePath) {
  if (!fs.existsSync(filePath)) return;
  const raw = fs.readFileSync(filePath, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;
    if (process.env[key] !== undefined && process.env[key] !== '') continue;
    let val = trimmed.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    process.env[key] = val;
  }
}

function loadJsonConfig(filePath) {
  if (!fs.existsSync(filePath)) return;
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    if (!parsed || typeof parsed !== 'object') return;
    for (const [k, v] of Object.entries(parsed)) {
      if (process.env[k] !== undefined && process.env[k] !== '') continue;
      if (Array.isArray(v)) {
        process.env[k] = v.join(',');
      } else if (v !== null && v !== undefined) {
        process.env[k] = String(v);
      }
    }
  } catch (err) {
    console.error(`[config] Gagal membaca ${filePath}: ${err.message}`);
  }
}

function parseBashValue(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (s[0] === '"') {
    let out = '';
    for (let i = 1; i < s.length; i += 1) {
      const ch = s[i];
      if (ch === '\\' && i + 1 < s.length) {
        const next = s[i + 1];
        if (next === '"' || next === '\\' || next === '$' || next === '`') {
          out += next;
          i += 1;
          continue;
        }
      }
      if (ch === '"') return out;
      out += ch;
    }
    return out;
  }
  if (s[0] === "'") {
    const end = s.indexOf("'", 1);
    return end === -1 ? s.slice(1) : s.slice(1, end);
  }
  return s.replace(/\s+#.*$/, '').trim();
}

function readTunnelApiEnv(filePath) {
  const target = String(filePath || '').trim();
  if (!target) return null;
  let raw;
  try {
    raw = fs.readFileSync(target, 'utf8');
  } catch {
    return null;
  }
  const values = {};
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const normalized = trimmed.replace(/^export\s+/, '');
    const eq = normalized.indexOf('=');
    if (eq <= 0) continue;
    const key = normalized.slice(0, eq).trim();
    if (key !== 'API_KEY' && key !== 'API_PORT' && key !== 'API_ENABLED') continue;
    values[key] = parseBashValue(normalized.slice(eq + 1));
  }
  const portStr = String(values.API_PORT || '').trim();
  const parsedPort = /^[0-9]+$/.test(portStr) ? Number(portStr) : NaN;
  const apiPort = Number.isInteger(parsedPort) && parsedPort >= 1024 && parsedPort <= 65535 ? parsedPort : 10080;
  const enabledStr = String(values.API_ENABLED ?? '1').trim().toLowerCase();
  const apiEnabled = !['0', 'false', 'off', 'no'].includes(enabledStr);
  return {
    apiKey: String(values.API_KEY || '').trim(),
    apiPort,
    apiEnabled,
  };
}

function loadConfig(rootDir) {
  loadDotEnv(path.join(rootDir, '.env'));
  loadJsonConfig(path.join(rootDir, 'config.json'));

  const botToken = String(process.env.BOT_TOKEN || '').trim();
  const adminIds = String(process.env.ADMIN_IDS || '')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => /^-?[0-9]+$/.test(s));

  const defaultVpsUrl = String(process.env.VPS_URL || process.env.TUNNEL_API_URL || '').trim();
  const defaultVpsKey = String(process.env.VPS_API_KEY || process.env.TUNNEL_API_KEY || '').trim();
  const rawVpsName = String(process.env.VPS_NAME || '').trim();
  const defaultVpsName = rawVpsName || 'VPS Utama';
  const localApiEnvFile = String(process.env.VPS_API_ENV_FILE || '').trim();
  const localVpsName = rawVpsName || 'VPS Lokal';
  const customDataDir = String(process.env.TUNNEL_BOT_DATA_DIR || '').trim();
  const insecure = process.env.TUNNEL_API_INSECURE === '1';
  const githubLicense = {
    token: String(process.env.GITHUB_TOKEN || '').trim(),
    repo: String(process.env.GITHUB_REPO || 'barmodsade-sketch/barmods-project').trim(),
    branch: String(process.env.GITHUB_BRANCH || 'main').trim(),
    filePath: String(process.env.GITHUB_LICENSE_PATH || 'izin').trim(),
  };

  return {
    botToken,
    adminIds: new Set(adminIds),
    defaultVps: defaultVpsUrl && defaultVpsKey
      ? { name: defaultVpsName, baseUrl: defaultVpsUrl, apiKey: defaultVpsKey, rejectUnauthorized: !insecure }
      : null,
    localApiEnvFile,
    localVpsName,
    githubLicense,
    dataDir: customDataDir || path.join(rootDir, 'data'),
    insecure,
  };
}

module.exports = { loadConfig, readTunnelApiEnv };
