'use strict';

const http = require('node:http');
const https = require('node:https');

const DEFAULT_HEADER = [
  '# Doctor Barmods — IP License Registry',
  '# Format: ### <CLIENT_NAME> <YYYY-MM-DD|LIFETIME> <IP_ADDRESS>',
  '# Kelola otomatis lewat Bot Telegram (Menu Lisensi IP) atau edit manual di GitHub.',
];

class GitHubLicenseError extends Error {
  constructor(message, { status = 0, code = 'github_error' } = {}) {
    super(message);
    this.name = 'GitHubLicenseError';
    this.status = status;
    this.code = code;
  }
}

function isValidIpv4(ip) {
  const s = String(ip || '').trim();
  if (!/^([0-9]{1,3}\.){3}[0-9]{1,3}$/.test(s)) return false;
  const parts = s.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return false;
  if (s === '0.0.0.0' || s.startsWith('127.')) return false;
  return true;
}

function sanitizeClientName(raw) {
  const cleaned = String(raw || '').trim().replace(/\s+/g, '_').replace(/[^a-zA-Z0-9._-]/g, '').slice(0, 32);
  return cleaned || 'Client';
}

function todayUtcYmd() {
  return new Date().toISOString().slice(0, 10);
}

function addDaysYmd(baseYmd, days) {
  const [y, m, d] = baseYmd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + Number(days)));
  return dt.toISOString().slice(0, 10);
}

function computeDaysLeft(expDate) {
  const upper = String(expDate || '').toUpperCase();
  if (upper === 'LIFETIME' || upper === 'PERMANENT') return -1;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(upper)) return -9999;
  const today = Date.parse(`${todayUtcYmd()}T00:00:00Z`);
  const target = Date.parse(`${upper}T00:00:00Z`);
  return Math.floor((target - today) / 86400000);
}

function parseDuration(raw) {
  const s = String(raw || '').trim().toUpperCase();
  if (s === 'LIFETIME' || s === 'PERMANENT' || s === '0') {
    return { lifetime: true, days: 0 };
  }
  const numStr = s.endsWith('D') ? s.slice(0, -1) : s;
  const n = Number(numStr);
  if (!Number.isInteger(n) || n < 1 || n > 36500) {
    throw new GitHubLicenseError('Durasi harus angka hari 1-36500 atau LIFETIME (0)', {
      status: 400,
      code: 'invalid_duration',
    });
  }
  return { lifetime: false, days: n };
}

function enrichEntry(entry) {
  const expUpper = String(entry.expDate || '').toUpperCase();
  const isLife = expUpper === 'LIFETIME' || expUpper === 'PERMANENT';
  const daysLeft = isLife ? -1 : computeDaysLeft(expUpper);
  const status = isLife ? 'LIFETIME' : (daysLeft >= 0 ? 'ACTIVE' : 'EXPIRED');
  return {
    client: sanitizeClientName(entry.client),
    expDate: isLife ? 'LIFETIME' : expUpper,
    ip: String(entry.ip).trim(),
    status,
    daysLeft,
  };
}

function parseLicenseLine(rawLine) {
  const line = String(rawLine || '').trim();
  if (!line) return null;
  if (line.startsWith('###')) {
    const parts = line.split(/\s+/);
    if (parts.length >= 4 && parts[0] === '###' && isValidIpv4(parts[3])) {
      return enrichEntry({ client: parts[1], expDate: parts[2], ip: parts[3] });
    }
    return null;
  }
  if (line.startsWith('#')) return null;
  const parts = line.includes('|') ? line.split('|').map((s) => s.trim()) : line.split(/\s+/);
  if (parts.length >= 2 && isValidIpv4(parts[0])) {
    return enrichEntry({ ip: parts[0], expDate: parts[1], client: parts[2] || 'Client' });
  }
  return null;
}

function parseLicenseFile(content) {
  const headerLines = [];
  const byIp = new Map();
  let seenEntry = false;
  for (const rawLine of String(content || '').split(/\r?\n/)) {
    const entry = parseLicenseLine(rawLine);
    if (entry) {
      seenEntry = true;
      byIp.set(entry.ip, entry);
    } else if (!seenEntry && rawLine.trim().startsWith('#')) {
      headerLines.push(rawLine.trim());
    }
  }
  return {
    headerLines: headerLines.length > 0 ? headerLines : DEFAULT_HEADER.slice(),
    entries: Array.from(byIp.values()),
  };
}

function serializeLicenseFile(headerLines, entries) {
  const head = headerLines.length > 0 ? headerLines : DEFAULT_HEADER;
  const rows = entries.map((e) => `### ${sanitizeClientName(e.client)} ${e.expDate} ${e.ip}`);
  return `${head.join('\n')}\n${rows.join('\n')}${rows.length > 0 ? '\n' : ''}`;
}

function parseJsonSafe(raw) {
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function requestGitHub(urlStr, { method = 'GET', token = '', body = undefined, timeoutMs = 20000 } = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(urlStr);
    const transport = url.protocol === 'https:' ? https : http;
    const payload = body === undefined ? null : JSON.stringify(body);
    const headers = {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'doctor-barmods-telegram-bot',
      'X-GitHub-Api-Version': '2022-11-28',
    };
    if (token) headers.Authorization = `Bearer ${token}`;
    if (payload !== null) {
      headers['Content-Type'] = 'application/json';
      headers['Content-Length'] = String(Buffer.byteLength(payload, 'utf8'));
    }
    const req = transport.request(
      {
        protocol: url.protocol,
        hostname: url.hostname,
        port: url.port || (url.protocol === 'https:' ? 443 : 80),
        path: `${url.pathname}${url.search}`,
        method,
        headers,
        timeout: timeoutMs,
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const raw = Buffer.concat(chunks).toString('utf8');
          resolve({ status: res.statusCode || 0, json: parseJsonSafe(raw), raw });
        });
      }
    );
    req.on('timeout', () => req.destroy(new GitHubLicenseError('Koneksi ke GitHub API timeout', { code: 'timeout' })));
    req.on('error', (err) => reject(new GitHubLicenseError(`Gagal menghubungi GitHub: ${err.message}`, { code: 'network_error' })));
    if (payload !== null) req.write(payload);
    req.end();
  });
}

function parseRepoSlug(repo) {
  const clean = String(repo || '').trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\.git$/i, '').replace(/^\/+|\/+$/g, '');
  if (!/^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/.test(clean)) {
    throw new GitHubLicenseError('Format GITHUB_REPO harus "owner/repo" (contoh: barmodsade-sketch/barmods-project)', {
      status: 400,
      code: 'invalid_repo',
    });
  }
  return clean;
}

function applyUpsert(entries, { cleanIp, cleanClient, rawClient, dur, extend }) {
  const idx = entries.findIndex((e) => e.ip === cleanIp);
  const existing = idx >= 0 ? entries[idx] : null;
  let nextExp = 'LIFETIME';
  if (!dur.lifetime) {
    const base = extend && existing && existing.status === 'ACTIVE' ? existing.expDate : todayUtcYmd();
    nextExp = addDaysYmd(base, dur.days);
  }
  const finalClient = existing && rawClient === 'Client' ? existing.client : cleanClient;
  const updated = enrichEntry({ ip: cleanIp, client: finalClient, expDate: nextExp });
  const nextEntries = entries.slice();
  if (idx >= 0) nextEntries[idx] = updated;
  else nextEntries.push(updated);
  const verb = existing ? 'renew' : 'add';
  return {
    entries: nextEntries,
    message: `license: ${verb} ${cleanIp} (${updated.client}) until ${updated.expDate}`,
    output: { action: verb, entry: updated },
  };
}

function buildGitHubStorage({ repo, branch, filePath, token, apiBase }) {
  const encodedPath = filePath.split('/').map(encodeURIComponent).join('/');
  const contentUrl = `${apiBase}/repos/${repo}/contents/${encodedPath}`;

  async function fetchFile() {
    const res = await requestGitHub(`${contentUrl}?ref=${encodeURIComponent(branch)}`, { method: 'GET', token });
    if (res.status === 404) return { sha: null, headerLines: DEFAULT_HEADER.slice(), entries: [] };
    if (res.status < 200 || res.status >= 300 || !res.json) {
      const msg = (res.json && res.json.message) || `GitHub API error (HTTP ${res.status})`;
      throw new GitHubLicenseError(msg, { status: res.status, code: `github_${res.status}` });
    }
    const decoded = Buffer.from(String(res.json.content || '').replace(/\s+/g, ''), 'base64').toString('utf8');
    return { sha: res.json.sha || null, ...parseLicenseFile(decoded) };
  }

  async function commitEntries(headerLines, entries, sha, message) {
    if (!token) {
      throw new GitHubLicenseError('GITHUB_TOKEN belum diatur. Atur di menu Pengaturan GitHub atau variabel .env/Pterodactyl.', {
        status: 401,
        code: 'missing_github_token',
      });
    }
    const content = Buffer.from(serializeLicenseFile(headerLines, entries), 'utf8').toString('base64');
    const body = sha ? { message, content, branch, sha } : { message, content, branch };
    const res = await requestGitHub(contentUrl, { method: 'PUT', token, body });
    if (res.status >= 200 && res.status < 300) return res.json;
    const msg = (res.json && res.json.message) || `Gagal commit ke GitHub (HTTP ${res.status})`;
    throw new GitHubLicenseError(msg, { status: res.status, code: `github_${res.status}` });
  }

  async function mutateWithRetry(fn) {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const state = await fetchFile();
      const result = fn(state);
      if (result.skipCommit) return result.output;
      try {
        await commitEntries(state.headerLines, result.entries, state.sha, result.message);
        return result.output;
      } catch (err) {
        if (err instanceof GitHubLicenseError && err.status === 409 && attempt === 0) continue;
        throw err;
      }
    }
    throw new GitHubLicenseError('Konflik update file lisensi di GitHub, silakan coba lagi', { status: 409, code: 'conflict' });
  }

  return { fetchFile, mutateWithRetry };
}

function createGitHubLicenseClient(cfg = {}) {
  const repo = parseRepoSlug(cfg.repo || 'barmodsade-sketch/barmods-project');
  const branch = String(cfg.branch || 'main').trim() || 'main';
  const filePath = String(cfg.filePath || 'izin').trim().replace(/^\/+/, '') || 'izin';
  const token = String(cfg.token || '').trim();
  const apiBase = String(cfg.apiBase || 'https://api.github.com').replace(/\/+$/, '');
  const { fetchFile, mutateWithRetry } = buildGitHubStorage({ repo, branch, filePath, token, apiBase });

  return {
    getInstallCommand: () =>
      `apt update -y && apt install -y wget screen && wget -O handler-install.sh https://raw.githubusercontent.com/${repo}/${branch}/setup.sh && chmod +x handler-install.sh && screen -S install ./handler-install.sh`,
    list: async () => {
      const state = await fetchFile();
      return { repo, branch, filePath, count: state.entries.length, entries: state.entries };
    },
    get: async (ip) => {
      const cleanIp = String(ip || '').trim();
      if (!isValidIpv4(cleanIp)) throw new GitHubLicenseError('Format IPv4 tidak valid', { status: 400, code: 'invalid_ip' });
      const state = await fetchFile();
      return state.entries.find((e) => e.ip === cleanIp) || null;
    },
    upsert: ({ ip, client = 'Client', days = 30, lifetime = false, extend = true } = {}) => {
      const cleanIp = String(ip || '').trim();
      if (!isValidIpv4(cleanIp)) throw new GitHubLicenseError('Format IPv4 tidak valid (bukan 127.x / 0.0.0.0)', { status: 400, code: 'invalid_ip' });
      const dur = lifetime ? { lifetime: true, days: 0 } : parseDuration(days);
      return mutateWithRetry(({ entries }) =>
        applyUpsert(entries, { cleanIp, cleanClient: sanitizeClientName(client), rawClient: client, dur, extend })
      );
    },
    remove: (ip) => {
      const cleanIp = String(ip || '').trim();
      if (!isValidIpv4(cleanIp)) throw new GitHubLicenseError('Format IPv4 tidak valid', { status: 400, code: 'invalid_ip' });
      return mutateWithRetry(({ entries }) => {
        const target = entries.find((e) => e.ip === cleanIp);
        if (!target) throw new GitHubLicenseError(`IP ${cleanIp} tidak ditemukan di daftar lisensi GitHub`, { status: 404, code: 'not_found' });
        return {
          entries: entries.filter((e) => e.ip !== cleanIp),
          message: `license: remove ${cleanIp} (${target.client})`,
          output: { action: 'remove', entry: target },
        };
      });
    },
    purgeExpired: () =>
      mutateWithRetry(({ entries }) => {
        const removed = entries.filter((e) => e.status === 'EXPIRED');
        if (removed.length === 0) return { skipCommit: true, output: { removedCount: 0, removed: [] } };
        return {
          entries: entries.filter((e) => e.status !== 'EXPIRED'),
          message: `license: purge ${removed.length} expired IP(s)`,
          output: { removedCount: removed.length, removed },
        };
      }),
  };
}

module.exports = {
  GitHubLicenseError,
  isValidIpv4,
  sanitizeClientName,
  parseDuration,
  parseLicenseFile,
  serializeLicenseFile,
  createGitHubLicenseClient,
};
