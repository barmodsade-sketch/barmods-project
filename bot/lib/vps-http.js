'use strict';

const http = require('node:http');
const https = require('node:https');

const XRAY_PROTOS = Object.freeze(['vmess', 'vless', 'trojan', 'shadowsocks']);
const ALL_TYPES = Object.freeze(['ssh', ...XRAY_PROTOS]);
const LOG_KINDS = Object.freeze(['limit', 'api', 'bot', 'reboot', 'install', 'update', 'xray']);
const SERVICE_ACTIONS = Object.freeze(['status', 'start', 'stop', 'restart', 'reload']);
const USERNAME_RE = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,31}$/;
const UUID_RE = /^[a-zA-Z0-9_-]{1,64}$/;
const OVPN_FILE_RE = /^[a-zA-Z0-9._-]+\.ovpn$/;
const QUOTA_DELTA_RE = /^\+?[0-9]+$/;

class TunnelApiError extends Error {
  constructor(message, { status = 0, code = 'api_error', payload = null } = {}) {
    super(message);
    this.name = 'TunnelApiError';
    this.status = status;
    this.code = code;
    this.payload = payload;
  }
}

function normalizeBaseUrl(rawUrl) {
  const value = String(rawUrl || '').trim().replace(/\/+$/, '');
  if (!value) {
    throw new TunnelApiError(
      'TUNNEL_API_URL / baseUrl belum diatur (contoh: https://panel.domainanda.com/api/v1)',
      { code: 'missing_base_url' }
    );
  }
  const withPrefix = /\/api\/v1$/i.test(value) ? value : `${value}/api/v1`;
  let parsed;
  try {
    parsed = new URL(withPrefix);
  } catch {
    throw new TunnelApiError(`URL API tidak valid: ${value}`, { code: 'invalid_base_url' });
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new TunnelApiError('URL API harus menggunakan http:// atau https://', {
      code: 'invalid_base_url',
    });
  }
  return parsed.toString().replace(/\/+$/, '');
}

function assertUsername(username) {
  const u = String(username || '').trim();
  if (!USERNAME_RE.test(u)) {
    throw new TunnelApiError(
      'Username harus 1-32 karakter (huruf/angka di awal, boleh _ atau -)',
      { status: 400, code: 'invalid_username' }
    );
  }
  return u;
}

function assertPassword(password) {
  const p = String(password || '');
  if (p.length < 1 || p.length > 64 || /[|\r\n]/.test(p)) {
    throw new TunnelApiError(
      'Password harus 1-64 karakter dan tidak boleh mengandung | atau newline',
      { status: 400, code: 'invalid_password' }
    );
  }
  return p;
}

function assertIntRange(value, min, max, field) {
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max) {
    throw new TunnelApiError(`${field} harus bilangan bulat antara ${min} dan ${max}`, {
      status: 400,
      code: `invalid_${field}`,
    });
  }
  return n;
}

function assertXrayProto(proto) {
  const p = String(proto || '').trim().toLowerCase();
  if (!XRAY_PROTOS.includes(p)) {
    throw new TunnelApiError(
      `Protokol Xray harus salah satu dari: ${XRAY_PROTOS.join(', ')}`,
      { status: 400, code: 'invalid_proto' }
    );
  }
  return p;
}

function assertAccountType(type) {
  const t = String(type || '').trim().toLowerCase();
  if (!ALL_TYPES.includes(t)) {
    throw new TunnelApiError(
      `Tipe akun harus salah satu dari: ${ALL_TYPES.join(', ')}`,
      { status: 400, code: 'invalid_type' }
    );
  }
  return t;
}

function assertQuotaUpdate(value) {
  const raw = String(value ?? '').trim();
  if (!QUOTA_DELTA_RE.test(raw)) {
    throw new TunnelApiError('quotaGb harus angka >= 0 atau string "+N" (contoh: "+50")', {
      status: 400,
      code: 'invalid_quota_gb',
    });
  }
  const digits = raw.startsWith('+') ? raw.slice(1) : raw;
  assertIntRange(Number(digits), 0, 1000000, 'quota_gb');
  return raw.startsWith('+') ? `+${Number(digits)}` : Number(digits);
}

function parseJsonResponse(raw, status) {
  let data = null;
  if (raw) {
    try {
      data = JSON.parse(raw);
    } catch {
      throw new TunnelApiError(`Respons server bukan JSON valid (HTTP ${status})`, {
        status,
        code: 'invalid_response',
        payload: raw,
      });
    }
  }
  if (status < 200 || status >= 300 || (data && data.ok === false)) {
    const msg = (data && (data.message || data.error)) || `Request gagal dengan status HTTP ${status}`;
    const code = (data && data.error) || `http_${status}`;
    throw new TunnelApiError(msg, { status, code, payload: data });
  }
  return data;
}

function buildRequestOptions(url, { method, headers, payload, timeoutMs, rejectUnauthorized }) {
  const reqHeaders = { Accept: 'application/json', ...headers };
  if (payload !== null) {
    const byteLen = Buffer.byteLength(payload, 'utf8');
    if (byteLen > 65536) {
      throw new TunnelApiError('Payload melebihi batas 65536 byte', { status: 413, code: 'payload_too_large' });
    }
    reqHeaders['Content-Type'] = 'application/json';
    reqHeaders['Content-Length'] = String(byteLen);
  }
  const opts = {
    protocol: url.protocol,
    hostname: url.hostname,
    port: url.port || (url.protocol === 'https:' ? 443 : 80),
    path: `${url.pathname}${url.search}`,
    method,
    headers: reqHeaders,
    timeout: timeoutMs,
  };
  if (url.protocol === 'https:') opts.rejectUnauthorized = rejectUnauthorized;
  return opts;
}

function requestJson(urlStr, { method = 'GET', headers = {}, body = undefined, timeoutMs = 15000, rejectUnauthorized = true } = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(urlStr);
    const transport = url.protocol === 'https:' ? https : http;
    const payload = body === undefined ? null : JSON.stringify(body);
    let reqOptions;
    try {
      reqOptions = buildRequestOptions(url, { method, headers, payload, timeoutMs, rejectUnauthorized });
    } catch (err) {
      reject(err);
      return;
    }

    const req = transport.request(reqOptions, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => {
        try {
          resolve(parseJsonResponse(Buffer.concat(chunks).toString('utf8'), res.statusCode || 0));
        } catch (err) {
          reject(err);
        }
      });
    });

    req.on('timeout', () => {
      req.destroy(new TunnelApiError(`Request timeout setelah ${timeoutMs}ms`, { code: 'timeout' }));
    });
    req.on('error', (err) => {
      if (err instanceof TunnelApiError) {
        reject(err);
        return;
      }
      reject(new TunnelApiError(`Koneksi ke API VPS gagal: ${err.message}`, { code: 'network_error' }));
    });
    if (payload !== null) req.write(payload);
    req.end();
  });
}

function formatLimit(value, unit) {
  return Number(value || 0) === 0 ? 'Unlimited' : `${value} ${unit}`;
}

function formatAccountMessage(account) {
  if (!account || typeof account !== 'object') return 'Data akun tidak tersedia.';
  if (account.type === 'ssh') {
    const p = account.ports || {};
    const openssh = Array.isArray(p.openssh) ? p.openssh.join(', ') : '22, 109, 143, 442';
    const badvpn = Array.isArray(p.badvpn) ? p.badvpn.join(', ') : '7100, 7200, 7300';
    return [
      '=== AKUN SSH / OPENVPN ===',
      `Host       : ${account.host || '-'}`,
      `IP         : ${account.ip || '-'}`,
      `Username   : ${account.username || '-'}`,
      `Password   : ${account.password || '-'}`,
      `Status     : ${account.status || 'ACTIVE'}`,
      `Limit IP   : ${formatLimit(account.limit_ip, 'IP')}`,
      `Kuota      : ${formatLimit(account.quota_gb, 'GB')}`,
      `Expired    : ${account.exp_date || '-'}`,
      `OpenSSH    : ${openssh}`,
      `SSH WS     : ${p.ssh_ws_http || 80} / ${p.ssh_ws_https || 443}`,
      `SSH SSL    : ${p.ssh_ssl || 443}`,
      `OHP SSH    : ${p.ohp_ssh || 8181}`,
      `OHP OVPN   : ${p.ohp_ovpn || 8383}`,
      `OpenVPN    : UDP ${p.ovpn_udp || 1194} | TCP ${p.ovpn_tcp || 1194} | SSL ${p.ovpn_ssl || 990}`,
      `BadVPN UDP : ${badvpn}`,
    ].join('\n');
  }

  const proto = String(account.proto || 'xray').toUpperCase();
  const links = account.links || {};
  const lines = [
    `=== AKUN XRAY ${proto} ===`,
    `Host       : ${account.host || '-'}`,
    `Username   : ${account.username || '-'}`,
    `UUID/Pass  : ${account.uuid || '-'}`,
    `Status     : ${account.status || 'ACTIVE'}`,
    `Limit IP   : ${formatLimit(account.limit_ip, 'IP')}`,
    `Kuota      : ${formatLimit(account.quota_gb, 'GB')}`,
    `Expired    : ${account.exp_date || '-'}`,
  ];
  const entries = [
    ['ws_tls', 'WS TLS'], ['ws_ntls', 'WS NTLS'], ['grpc', 'gRPC'],
    ['hu_tls', 'HTTPUp TLS'], ['hu_ntls', 'HTTPUp NTLS'],
    ['xhttp_tls', 'XHTTP TLS'], ['xhttp_ntls', 'XHTTP NTLS'],
    ['ss_direct', 'SS Direct'], ['ss_ws_tls', 'SS WS TLS'],
    ['ss_ws_ntls', 'SS WS NTLS'], ['ss_grpc', 'SS gRPC'],
  ];
  for (const [key, label] of entries) {
    if (links[key]) lines.push(`${label} : ${links[key]}`);
  }
  return lines.join('\n');
}

module.exports = {
  TunnelApiError,
  XRAY_PROTOS,
  ALL_TYPES,
  LOG_KINDS,
  SERVICE_ACTIONS,
  UUID_RE,
  OVPN_FILE_RE,
  normalizeBaseUrl,
  assertUsername,
  assertPassword,
  assertIntRange,
  assertXrayProto,
  assertAccountType,
  assertQuotaUpdate,
  requestJson,
  formatAccountMessage,
};
