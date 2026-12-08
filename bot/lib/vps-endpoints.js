'use strict';

const {
  TunnelApiError,
  LOG_KINDS,
  SERVICE_ACTIONS,
  UUID_RE,
  OVPN_FILE_RE,
  assertUsername,
  assertPassword,
  assertIntRange,
  assertXrayProto,
  assertAccountType,
  assertQuotaUpdate,
} = require('./vps-http');

function accountPath(type, username) {
  const t = assertAccountType(type);
  const u = assertUsername(username);
  return t === 'ssh' ? `/ssh/users/${encodeURIComponent(u)}` : `/xray/${t}/users/${encodeURIComponent(u)}`;
}

function createAccountCreateMethods(callApi) {
  const createSsh = ({ username, password, days = 30, limitIp = 0, quotaGb = 0 } = {}) =>
    callApi('POST', '/ssh/users', {
      username: assertUsername(username),
      password: assertPassword(password),
      days: assertIntRange(days, 1, 36500, 'days'),
      limit_ip: assertIntRange(limitIp, 0, 10000, 'limit_ip'),
      quota_gb: assertIntRange(quotaGb, 0, 1000000, 'quota_gb'),
    });

  const trialSsh = ({ minutes = 60, username, password, limitIp = 1, quotaGb = 0 } = {}) => {
    const body = {
      minutes: assertIntRange(minutes, 1, 1440, 'minutes'),
      limit_ip: assertIntRange(limitIp, 0, 10000, 'limit_ip'),
      quota_gb: assertIntRange(quotaGb, 0, 1000000, 'quota_gb'),
    };
    if (username !== undefined && username !== '') body.username = assertUsername(username);
    if (password !== undefined && password !== '') body.password = assertPassword(password);
    return callApi('POST', '/ssh/trial', body);
  };

  const createXray = (proto, { username, days = 30, limitIp = 0, quotaGb = 0, uuid } = {}) => {
    const p = assertXrayProto(proto);
    const body = {
      username: assertUsername(username),
      days: assertIntRange(days, 1, 36500, 'days'),
      limit_ip: assertIntRange(limitIp, 0, 10000, 'limit_ip'),
      quota_gb: assertIntRange(quotaGb, 0, 1000000, 'quota_gb'),
    };
    if (uuid !== undefined && uuid !== '') {
      const uid = String(uuid).trim();
      if (!UUID_RE.test(uid)) {
        throw new TunnelApiError('uuid hanya boleh berisi huruf, angka, _ atau - (maks 64 karakter)', { status: 400, code: 'invalid_uuid' });
      }
      body.uuid = uid;
    }
    return callApi('POST', `/xray/${p}/users`, body);
  };

  const trialXray = (proto, { minutes = 60, username, limitIp = 1, quotaGb = 0 } = {}) => {
    const p = assertXrayProto(proto);
    const body = {
      minutes: assertIntRange(minutes, 1, 1440, 'minutes'),
      limit_ip: assertIntRange(limitIp, 0, 10000, 'limit_ip'),
      quota_gb: assertIntRange(quotaGb, 0, 1000000, 'quota_gb'),
    };
    if (username !== undefined && username !== '') body.username = assertUsername(username);
    return callApi('POST', `/xray/${p}/trial`, body);
  };

  return {
    createSsh,
    trialSsh,
    createXray,
    trialXray,
    createVmess: (p) => createXray('vmess', p),
    createVless: (p) => createXray('vless', p),
    createTrojan: (p) => createXray('trojan', p),
    createShadowsocks: (p) => createXray('shadowsocks', p),
    trialVmess: (p) => trialXray('vmess', p),
    trialVless: (p) => trialXray('vless', p),
    trialTrojan: (p) => trialXray('trojan', p),
    trialShadowsocks: (p) => trialXray('shadowsocks', p),
    createAccount: (type, p = {}) => (assertAccountType(type) === 'ssh' ? createSsh(p) : createXray(type, p)),
    trialAccount: (type, p = {}) => (assertAccountType(type) === 'ssh' ? trialSsh(p) : trialXray(type, p)),
  };
}

function createAccountManageMethods(callApi) {
  return {
    getAccount: (type, username) => callApi('GET', accountPath(type, username)),
    listAccounts: (type = 'ssh') => {
      if (String(type).toLowerCase() === 'xray') return callApi('GET', '/xray/users');
      const t = assertAccountType(type);
      return callApi('GET', t === 'ssh' ? '/ssh/users' : `/xray/${t}/users`);
    },
    listLocked: (scope = 'ssh') => {
      const s = String(scope).toLowerCase();
      if (s === 'ssh' || s === 'xray') return callApi('GET', `/${s}/users/locked`);
      throw new TunnelApiError('scope harus "ssh" atau "xray"', { status: 400, code: 'invalid_scope' });
    },
    listExpired: (scope = 'ssh') => {
      const s = String(scope).toLowerCase();
      if (s === 'ssh' || s === 'xray') return callApi('GET', `/${s}/users/expired`);
      throw new TunnelApiError('scope harus "ssh" atau "xray"', { status: 400, code: 'invalid_scope' });
    },
    renewAccount: (type, username, { days = 30, quotaGb, extend = true } = {}) => {
      const body = { days: assertIntRange(days, 1, 36500, 'days'), extend: Boolean(extend) };
      if (quotaGb !== undefined && quotaGb !== null && quotaGb !== '') {
        body.quota_gb = assertIntRange(quotaGb, 0, 1000000, 'quota_gb');
      }
      return callApi('POST', `${accountPath(type, username)}/renew`, body);
    },
    updateLimit: (type, username, { limitIp, quotaGb } = {}) => {
      const body = {};
      if (limitIp !== undefined && limitIp !== null && limitIp !== '') body.limit_ip = assertIntRange(limitIp, 0, 10000, 'limit_ip');
      if (quotaGb !== undefined && quotaGb !== null && quotaGb !== '') body.quota_gb = assertQuotaUpdate(quotaGb);
      if (Object.keys(body).length === 0) {
        throw new TunnelApiError('Minimal salah satu dari limitIp atau quotaGb wajib diisi', { status: 400, code: 'validation_error' });
      }
      return callApi('PATCH', `${accountPath(type, username)}/limit`, body);
    },
    lockAccount: (type, username) => callApi('POST', `${accountPath(type, username)}/lock`, {}),
    unlockAccount: (type, username) => callApi('POST', `${accountPath(type, username)}/unlock`, {}),
    deleteAccount: (type, username) => callApi('DELETE', accountPath(type, username)),
    setSshPassword: (username, password) =>
      callApi('PATCH', `/ssh/users/${encodeURIComponent(assertUsername(username))}/password`, { password: assertPassword(password) }),
    kickSsh: (username) => callApi('POST', `/ssh/users/${encodeURIComponent(assertUsername(username))}/kick`, {}),
    getSshOnline: () => callApi('GET', '/ssh/online'),
    rebuildSshDb: () => callApi('POST', '/ssh/rebuild-db', {}),
    listOvpnProfiles: () => callApi('GET', '/ovpn/profiles'),
    getOvpnProfile: (filename) => {
      const f = String(filename || '').trim();
      if (!OVPN_FILE_RE.test(f) || f.includes('..')) {
        throw new TunnelApiError('Nama file .ovpn tidak valid', { status: 400, code: 'invalid_filename' });
      }
      return callApi('GET', `/ovpn/profiles/${encodeURIComponent(f)}`);
    },
    getXrayOnline: (proto = '') => callApi('GET', proto ? `/xray/${assertXrayProto(proto)}/online` : '/xray/online'),
    syncXray: () => callApi('POST', '/xray/sync', {}, { timeoutMs: 60000 }),
    getXrayUserProtos: (username) => callApi('GET', `/xray/users/${encodeURIComponent(assertUsername(username))}/protos`),
  };
}

function createVpsMonitoringAndBackupMethods(callApi) {
  const getLogs = (kind = 'limit', lines = 30) => {
    const k = String(kind || 'limit').trim().toLowerCase();
    if (!LOG_KINDS.includes(k)) {
      throw new TunnelApiError(`Jenis log harus salah satu dari: ${LOG_KINDS.join(', ')}`, { status: 400, code: 'invalid_log_kind' });
    }
    return callApi('GET', `/vps/logs/${k}?lines=${assertIntRange(lines, 1, 200, 'lines')}`);
  };

  return {
    getSystemInfo: () => callApi('GET', '/vps/system'),
    getMonitor: () => callApi('GET', '/vps/monitor'),
    runSpeedtest: () => callApi('POST', '/vps/speedtest', {}, { timeoutMs: 180000 }),
    getServices: () => callApi('GET', '/vps/services'),
    serviceAction: (service, action = 'status') => {
      const svc = String(service || '').trim();
      if (!svc || !/^[a-zA-Z0-9@_.-]{1,64}$/.test(svc)) {
        throw new TunnelApiError('Nama layanan tidak valid', { status: 400, code: 'invalid_service' });
      }
      const act = String(action || 'status').trim().toLowerCase();
      if (!SERVICE_ACTIONS.includes(act)) {
        throw new TunnelApiError(`Action harus salah satu dari: ${SERVICE_ACTIONS.join(', ')}`, { status: 400, code: 'invalid_action' });
      }
      return callApi('POST', `/vps/services/${encodeURIComponent(svc)}/${encodeURIComponent(act)}`, {}, { timeoutMs: 60000 });
    },
    getBandwidth: () => callApi('GET', '/vps/bandwidth'),
    getPorts: () => callApi('GET', '/vps/ports'),
    getLicenseStatus: () => callApi('GET', '/vps/license'),
    getLogs,
    getLimitLogs: (lines = 30) => getLogs('limit', lines),
    getApiLogs: (lines = 30) => getLogs('api', lines),
    backupList: () => callApi('GET', '/vps/backups'),
    backupCreate: (password) => {
      const pw = String(password || '');
      if (pw.length < 4 || pw.length > 128 || /[\r\n]/.test(pw)) {
        throw new TunnelApiError('Password backup minimal 4 karakter (maks 128, satu baris)', { status: 400, code: 'invalid_password' });
      }
      return callApi('POST', '/vps/backups', { password: pw }, { timeoutMs: 90000 });
    },
    backupRestore: ({ source, password = '', insecure = false } = {}) => {
      const src = String(source || '').trim();
      if (!src) throw new TunnelApiError('URL backup atau UID backup wajib diisi', { status: 400, code: 'invalid_source' });
      return callApi('POST', '/vps/backups/restore', { source: src, password: String(password || ''), insecure: Boolean(insecure) }, { timeoutMs: 180000 });
    },
    backupDelete: (uid) => {
      const target = String(uid || '').trim();
      if (!target) throw new TunnelApiError('UID backup atau "all" wajib diisi', { status: 400, code: 'invalid_uid' });
      return callApi('DELETE', `/vps/backups/${encodeURIComponent(target)}`);
    },
  };
}

function createVpsAdminMethods(callApi) {
  return {
    getConfig: () => callApi('GET', '/vps/config'),
    setConfig: (key, value) => {
      const k = String(key || '').trim();
      if (!k) throw new TunnelApiError('Nama key config wajib diisi', { status: 400, code: 'invalid_key' });
      return callApi('PATCH', '/vps/config', { key: k, value });
    },
    getBanner: () => callApi('GET', '/vps/banner'),
    setBanner: (text) => {
      const t = String(text || '');
      if (t.length < 1 || t.length > 4096) {
        throw new TunnelApiError('Teks banner harus 1-4096 karakter', { status: 400, code: 'invalid_banner' });
      }
      return callApi('POST', '/vps/banner', { text: t });
    },
    getAutoReboot: () => callApi('GET', '/vps/auto-reboot'),
    setAutoReboot: (mode) => callApi('POST', '/vps/auto-reboot', { mode: String(mode ?? '').trim() }),
    getTelegramAlert: () => callApi('GET', '/vps/telegram'),
    setTelegramAlert: ({ token, chatId, enabled } = {}) => {
      const body = {};
      if (token !== undefined) body.token = String(token);
      if (chatId !== undefined) body.chat_id = String(chatId);
      if (enabled !== undefined) body.enabled = Boolean(enabled);
      if (Object.keys(body).length === 0) {
        throw new TunnelApiError('Minimal salah satu dari token, chatId, atau enabled wajib diisi', { status: 400, code: 'validation_error' });
      }
      return callApi('PATCH', '/vps/telegram', body);
    },
    testTelegramAlert: (message = '') => {
      const msg = String(message || '').trim();
      return callApi('POST', '/vps/telegram/test', msg ? { message: msg } : {});
    },
    restartAll: () => callApi('POST', '/vps/restart-all', {}, { timeoutMs: 60000 }),
    clearCache: () => callApi('POST', '/vps/clear-cache', {}),
    clearCacheFile: () => callApi('POST', '/vps/clear-cache-file', {}),
    clearLogs: () => callApi('POST', '/vps/clear-logs', {}),
    purgeExpired: () => callApi('POST', '/vps/purge-expired', {}),
    runLimitGuard: () => callApi('POST', '/vps/limit-guard', {}),
    fixHaproxy: () => callApi('POST', '/vps/fix-haproxy', {}),
    rebuildServices: () => callApi('POST', '/vps/rebuild', {}, { timeoutMs: 90000 }),
    checkDomainPointing: (domain = '') => callApi('POST', '/vps/domain/pointing', domain ? { domain: String(domain).trim() } : {}),
    changeDomain: (domain) => {
      const dom = String(domain || '').trim();
      if (!dom) throw new TunnelApiError('Domain baru wajib diisi', { status: 400, code: 'invalid_domain' });
      return callApi('POST', '/vps/domain/change', { domain: dom }, { timeoutMs: 120000 });
    },
    fixDomain: () => callApi('POST', '/vps/domain/fix', {}, { timeoutMs: 120000 }),
    getSslInfo: () => callApi('GET', '/vps/ssl/info'),
    renewSsl: (force = false) => callApi('POST', '/vps/ssl/renew', { force: Boolean(force) }, { timeoutMs: 120000 }),
    rebootServer: () => callApi('POST', '/vps/reboot', {}),
    factoryReset: (confirm) => {
      const c = String(confirm || '').trim();
      if (c !== 'RESET') throw new TunnelApiError('Konfirmasi factory reset wajib tepat "RESET"', { status: 400, code: 'confirm_required' });
      return callApi('POST', '/vps/factory-reset', { confirm: c }, { timeoutMs: 120000 });
    },
    getExtraStatus: () => callApi('GET', '/vps/extra'),
    manageUdpCustom: (action) => callApi('POST', '/vps/extra/udp-custom', { action: String(action || '').trim() }, { timeoutMs: 120000 }),
    manageSlowdns: ({ action, nsDomain = '', dns = '' } = {}) =>
      callApi('POST', '/vps/extra/slowdns', { action: String(action || '').trim(), ns_domain: String(nsDomain || '').trim(), dns: String(dns || '').trim() }, { timeoutMs: 120000 }),
    checkUpdate: () => callApi('GET', '/vps/update/check', undefined, { timeoutMs: 45000 }),
    runUpdate: () => callApi('POST', '/vps/update/run', {}, { timeoutMs: 180000 }),
    getApiStatus: () => callApi('GET', '/api/status'),
    updateApiSettings: ({ allowIps, corsOrigins, maxChildren } = {}) => {
      const body = {};
      if (allowIps !== undefined) body.allow_ips = String(allowIps);
      if (corsOrigins !== undefined) body.cors_origins = String(corsOrigins);
      if (maxChildren !== undefined && maxChildren !== '') body.max_children = assertIntRange(maxChildren, 1, 128, 'max_children');
      if (Object.keys(body).length === 0) {
        throw new TunnelApiError('Minimal salah satu dari allowIps, corsOrigins, atau maxChildren wajib diisi', { status: 400, code: 'validation_error' });
      }
      return callApi('PATCH', '/api/settings', body);
    },
    rotateApiKey: () => callApi('POST', '/api/rotate-key', {}),
  };
}

module.exports = {
  createAccountCreateMethods,
  createAccountManageMethods,
  createVpsMonitoringAndBackupMethods,
  createVpsAdminMethods,
};
