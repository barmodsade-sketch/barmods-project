'use strict';

const {
  TunnelApiError,
  XRAY_PROTOS,
  ALL_TYPES,
  LOG_KINDS,
  SERVICE_ACTIONS,
  normalizeBaseUrl,
  requestJson,
  formatAccountMessage,
} = require('./vps-http');
const {
  createAccountCreateMethods,
  createAccountManageMethods,
  createVpsMonitoringAndBackupMethods,
  createVpsAdminMethods,
} = require('./vps-endpoints');

function createTunnelClient(config = {}) {
  const baseUrl = normalizeBaseUrl(config.baseUrl ?? process.env.TUNNEL_API_URL);
  const apiKey = String(config.apiKey ?? process.env.TUNNEL_API_KEY ?? '').trim();
  const timeoutMs = config.timeoutMs ?? Number(process.env.TUNNEL_API_TIMEOUT_MS || 15000);
  const rejectUnauthorized = config.rejectUnauthorized ?? (process.env.TUNNEL_API_INSECURE !== '1');

  function callApi(method, endpoint, body, { auth = true, timeoutMs: reqTimeout } = {}) {
    const headers = {};
    if (auth) {
      if (!apiKey) {
        return Promise.reject(
          new TunnelApiError('TUNNEL_API_KEY / apiKey belum diatur', { status: 401, code: 'missing_api_key' })
        );
      }
      headers['X-API-Key'] = apiKey;
    }
    return requestJson(`${baseUrl}${endpoint}`, {
      method,
      headers,
      body,
      timeoutMs: reqTimeout || timeoutMs,
      rejectUnauthorized,
    });
  }

  return {
    health: () => callApi('GET', '/health', undefined, { auth: false }),
    getEndpoints: () => callApi('GET', '/endpoints'),
    getServerInfo: () => callApi('GET', '/server/info'),
    ...createAccountCreateMethods(callApi),
    ...createAccountManageMethods(callApi),
    ...createVpsMonitoringAndBackupMethods(callApi),
    ...createVpsAdminMethods(callApi),
  };
}

function getDefaultClient(server) {
  return createTunnelClient(server || {});
}

module.exports = {
  TunnelApiError,
  XRAY_PROTOS,
  ALL_TYPES,
  LOG_KINDS,
  SERVICE_ACTIONS,
  createTunnelClient,
  formatAccountMessage,
  health: (server) => getDefaultClient(server).health(),
  getEndpoints: (server) => getDefaultClient(server).getEndpoints(),
  getServerInfo: (server) => getDefaultClient(server).getServerInfo(),
  createSsh: (params, server) => getDefaultClient(server).createSsh(params),
  trialSsh: (params, server) => getDefaultClient(server).trialSsh(params),
  createXray: (proto, params, server) => getDefaultClient(server).createXray(proto, params),
  trialXray: (proto, params, server) => getDefaultClient(server).trialXray(proto, params),
  createVmess: (params, server) => getDefaultClient(server).createVmess(params),
  createVless: (params, server) => getDefaultClient(server).createVless(params),
  createTrojan: (params, server) => getDefaultClient(server).createTrojan(params),
  createShadowsocks: (params, server) => getDefaultClient(server).createShadowsocks(params),
  trialVmess: (params, server) => getDefaultClient(server).trialVmess(params),
  trialVless: (params, server) => getDefaultClient(server).trialVless(params),
  trialTrojan: (params, server) => getDefaultClient(server).trialTrojan(params),
  trialShadowsocks: (params, server) => getDefaultClient(server).trialShadowsocks(params),
  createAccount: (type, params, server) => getDefaultClient(server).createAccount(type, params),
  trialAccount: (type, params, server) => getDefaultClient(server).trialAccount(type, params),
  getAccount: (type, username, server) => getDefaultClient(server).getAccount(type, username),
  listAccounts: (type, server) => getDefaultClient(server).listAccounts(type),
  listLocked: (scope, server) => getDefaultClient(server).listLocked(scope),
  listExpired: (scope, server) => getDefaultClient(server).listExpired(scope),
  renewAccount: (type, username, params, server) => getDefaultClient(server).renewAccount(type, username, params),
  updateLimit: (type, username, params, server) => getDefaultClient(server).updateLimit(type, username, params),
  lockAccount: (type, username, server) => getDefaultClient(server).lockAccount(type, username),
  unlockAccount: (type, username, server) => getDefaultClient(server).unlockAccount(type, username),
  deleteAccount: (type, username, server) => getDefaultClient(server).deleteAccount(type, username),
  setSshPassword: (username, password, server) => getDefaultClient(server).setSshPassword(username, password),
  kickSsh: (username, server) => getDefaultClient(server).kickSsh(username),
  getSshOnline: (server) => getDefaultClient(server).getSshOnline(),
  rebuildSshDb: (server) => getDefaultClient(server).rebuildSshDb(),
  listOvpnProfiles: (server) => getDefaultClient(server).listOvpnProfiles(),
  getOvpnProfile: (filename, server) => getDefaultClient(server).getOvpnProfile(filename),
  getXrayOnline: (proto, server) => getDefaultClient(server).getXrayOnline(proto),
  syncXray: (server) => getDefaultClient(server).syncXray(),
  getXrayUserProtos: (username, server) => getDefaultClient(server).getXrayUserProtos(username),
  getSystemInfo: (server) => getDefaultClient(server).getSystemInfo(),
  getMonitor: (server) => getDefaultClient(server).getMonitor(),
  runSpeedtest: (server) => getDefaultClient(server).runSpeedtest(),
  getServices: (server) => getDefaultClient(server).getServices(),
  serviceAction: (service, action, server) => getDefaultClient(server).serviceAction(service, action),
  getBandwidth: (server) => getDefaultClient(server).getBandwidth(),
  getPorts: (server) => getDefaultClient(server).getPorts(),
  getLicenseStatus: (server) => getDefaultClient(server).getLicenseStatus(),
  backupList: (server) => getDefaultClient(server).backupList(),
  backupCreate: (password, server) => getDefaultClient(server).backupCreate(password),
  backupRestore: (params, server) => getDefaultClient(server).backupRestore(params),
  backupDelete: (uid, server) => getDefaultClient(server).backupDelete(uid),
  getConfig: (server) => getDefaultClient(server).getConfig(),
  setConfig: (key, value, server) => getDefaultClient(server).setConfig(key, value),
  getBanner: (server) => getDefaultClient(server).getBanner(),
  setBanner: (text, server) => getDefaultClient(server).setBanner(text),
  getAutoReboot: (server) => getDefaultClient(server).getAutoReboot(),
  setAutoReboot: (mode, server) => getDefaultClient(server).setAutoReboot(mode),
  getTelegramAlert: (server) => getDefaultClient(server).getTelegramAlert(),
  setTelegramAlert: (params, server) => getDefaultClient(server).setTelegramAlert(params),
  testTelegramAlert: (message, server) => getDefaultClient(server).testTelegramAlert(message),
  restartAll: (server) => getDefaultClient(server).restartAll(),
  clearCache: (server) => getDefaultClient(server).clearCache(),
  clearCacheFile: (server) => getDefaultClient(server).clearCacheFile(),
  clearLogs: (server) => getDefaultClient(server).clearLogs(),
  purgeExpired: (server) => getDefaultClient(server).purgeExpired(),
  runLimitGuard: (server) => getDefaultClient(server).runLimitGuard(),
  getLogs: (kind, lines, server) => getDefaultClient(server).getLogs(kind, lines),
  getLimitLogs: (lines, server) => getDefaultClient(server).getLimitLogs(lines),
  getApiLogs: (lines, server) => getDefaultClient(server).getApiLogs(lines),
  fixHaproxy: (server) => getDefaultClient(server).fixHaproxy(),
  rebuildServices: (server) => getDefaultClient(server).rebuildServices(),
  checkDomainPointing: (domain, server) => getDefaultClient(server).checkDomainPointing(domain),
  changeDomain: (domain, server) => getDefaultClient(server).changeDomain(domain),
  fixDomain: (server) => getDefaultClient(server).fixDomain(),
  getSslInfo: (server) => getDefaultClient(server).getSslInfo(),
  renewSsl: (force, server) => getDefaultClient(server).renewSsl(force),
  rebootServer: (server) => getDefaultClient(server).rebootServer(),
  factoryReset: (confirm, server) => getDefaultClient(server).factoryReset(confirm),
  getExtraStatus: (server) => getDefaultClient(server).getExtraStatus(),
  manageUdpCustom: (action, server) => getDefaultClient(server).manageUdpCustom(action),
  manageSlowdns: (params, server) => getDefaultClient(server).manageSlowdns(params),
  checkUpdate: (server) => getDefaultClient(server).checkUpdate(),
  runUpdate: (server) => getDefaultClient(server).runUpdate(),
  getApiStatus: (server) => getDefaultClient(server).getApiStatus(),
  updateApiSettings: (params, server) => getDefaultClient(server).updateApiSettings(params),
  rotateApiKey: (server) => getDefaultClient(server).rotateApiKey(),
};
