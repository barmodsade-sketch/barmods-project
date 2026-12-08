'use strict';

const https = require('node:https');
const http = require('node:http');
const crypto = require('node:crypto');

function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function splitMessage(text, maxLen = 3900) {
  const str = String(text || '');
  if (str.length <= maxLen) return [str];
  const chunks = [];
  let remaining = str;
  while (remaining.length > maxLen) {
    let idx = remaining.lastIndexOf('\n', maxLen);
    if (idx < maxLen * 0.5) idx = maxLen;
    chunks.push(remaining.slice(0, idx));
    remaining = remaining.slice(idx).replace(/^\n/, '');
  }
  if (remaining) chunks.push(remaining);
  return chunks;
}

class TelegramClient {
  constructor(token, { apiBase = 'https://api.telegram.org', timeoutMs = 40000 } = {}) {
    if (!token) throw new Error('BOT_TOKEN wajib diisi');
    this.token = token;
    this.apiBase = apiBase.replace(/\/+$/, '');
    this.timeoutMs = timeoutMs;
  }

  _request(method, bodyBuffer, contentType, timeoutMs) {
    return new Promise((resolve, reject) => {
      const url = new URL(`${this.apiBase}/bot${this.token}/${method}`);
      const transport = url.protocol === 'https:' ? https : http;
      const req = transport.request(
        {
          protocol: url.protocol,
          hostname: url.hostname,
          port: url.port || (url.protocol === 'https:' ? 443 : 80),
          path: `${url.pathname}${url.search}`,
          method: 'POST',
          headers: {
            'Content-Type': contentType,
            'Content-Length': String(bodyBuffer.length),
          },
          timeout: timeoutMs || this.timeoutMs,
        },
        (res) => {
          const chunks = [];
          res.on('data', (c) => chunks.push(c));
          res.on('end', () => {
            const raw = Buffer.concat(chunks).toString('utf8');
            let parsed;
            try {
              parsed = JSON.parse(raw);
            } catch {
              reject(new Error(`Telegram API invalid JSON (HTTP ${res.statusCode})`));
              return;
            }
            if (!parsed.ok) {
              const err = new Error(parsed.description || `Telegram API error (${parsed.error_code || res.statusCode})`);
              err.code = parsed.error_code || res.statusCode;
              reject(err);
              return;
            }
            resolve(parsed.result);
          });
        }
      );
      req.on('timeout', () => req.destroy(new Error(`Telegram request timeout: ${method}`)));
      req.on('error', reject);
      req.write(bodyBuffer);
      req.end();
    });
  }

  call(method, params = {}, timeoutMs) {
    const payload = Buffer.from(JSON.stringify(params), 'utf8');
    return this._request(method, payload, 'application/json; charset=utf-8', timeoutMs);
  }

  getMe() {
    return this.call('getMe', {}, 15000);
  }

  setMyCommands(commands) {
    return this.call('setMyCommands', { commands }, 15000);
  }

  getUpdates(offset = 0, pollSeconds = 25) {
    return this.call(
      'getUpdates',
      { offset, timeout: pollSeconds, allowed_updates: ['message', 'callback_query'] },
      (pollSeconds + 15) * 1000
    );
  }

  async sendMessage(chatId, text, extra = {}) {
    const parts = splitMessage(text);
    let lastMsg = null;
    for (let i = 0; i < parts.length; i += 1) {
      const opts = {
        chat_id: chatId,
        text: parts[i],
        parse_mode: 'HTML',
        disable_web_page_preview: true,
        ...(i === parts.length - 1 ? extra : {}),
      };
      lastMsg = await this.call('sendMessage', opts, 20000);
    }
    return lastMsg;
  }

  async editMessageText(chatId, messageId, text, extra = {}) {
    const body = String(text || '');
    if (body.length > 3950) {
      return this.sendMessage(chatId, body, extra);
    }
    try {
      return await this.call(
        'editMessageText',
        {
          chat_id: chatId,
          message_id: messageId,
          text: body,
          parse_mode: 'HTML',
          disable_web_page_preview: true,
          ...extra,
        },
        20000
      );
    } catch (err) {
      if (String(err.message || '').includes('message is not modified')) {
        return null;
      }
      return this.sendMessage(chatId, body, extra);
    }
  }

  answerCallbackQuery(callbackQueryId, text = '', showAlert = false) {
    return this.call(
      'answerCallbackQuery',
      { callback_query_id: callbackQueryId, text: String(text).slice(0, 190), show_alert: Boolean(showAlert) },
      10000
    ).catch(() => null);
  }

  deleteMessage(chatId, messageId) {
    return this.call('deleteMessage', { chat_id: chatId, message_id: messageId }, 10000).catch(() => null);
  }

  sendDocument(chatId, filename, contentBuffer, caption = '') {
    const boundary = `----TgBot${crypto.randomBytes(12).toString('hex')}`;
    const buf = Buffer.isBuffer(contentBuffer) ? contentBuffer : Buffer.from(String(contentBuffer), 'utf8');
    const parts = [
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="chat_id"\r\n\r\n${chatId}\r\n`),
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="parse_mode"\r\n\r\nHTML\r\n`),
    ];
    if (caption) {
      parts.push(
        Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="caption"\r\n\r\n${caption}\r\n`)
      );
    }
    parts.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="document"; filename="${filename}"\r\nContent-Type: text/plain\r\n\r\n`
      ),
      buf,
      Buffer.from(`\r\n--${boundary}--\r\n`)
    );
    return this._request('sendDocument', Buffer.concat(parts), `multipart/form-data; boundary=${boundary}`, 30000);
  }
}

module.exports = { TelegramClient, esc, splitMessage };
