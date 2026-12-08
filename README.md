# Doctor Barmods — Multi-Protocol Tunneling Suite (100% Pure Bash)

Autoscript tunneling server **Doctor Barmods** — **100% pure Bash (tanpa Python)** untuk Ubuntu 20.04/22.04/24.04/26.04 & Debian 11/12/13.

## Struktur Folder
```text
.
├── setup.sh                  # Installer utama (wajib lisensi IP GitHub)
├── versi                     # Versi script
├── izin                      # Registry lisensi IP GitHub (### CLIENT EXP IP)
├── update.sh                 # Update menu/manager tanpa install ulang (cek lisensi IP)
├── config/
│   ├── banner.txt            # Banner OpenSSH (/etc/issue.net)
│   ├── haproxy.cfg           # HAProxy ALPN (:443 h2/http1.1/SSH-SSL) & OpenVPN SSL (:990)
│   ├── nginx-tunneling.conf  # Nginx reverse proxy (:80, :8443, :8444)
│   └── sshd-tunnel.conf      # OpenSSH multi-port & legacy KEX
├── install/
│   ├── ui.sh                 # Pustaka tampilan step-by-step installer
│   ├── swap.sh               # Swapfile 2GB otomatis (idempotent)
│   ├── system.sh             # BBR, dependencies, vnstat, OpenSSH
│   ├── gotop.sh              # Monitor sistem ringan (TUI)
│   ├── badvpn.sh             # BadVPN UDPGW (7100, 7200, 7300)
│   ├── nginx-haproxy.sh      # ssh-ws, acme.sh, Nginx, HAProxy
│   ├── vpn.sh                # OpenVPN (UDP/TCP/SSL/WS-SSL PAM)
│   ├── ohp.sh                # OpenVPN-WS (:2083) & OHP Server (SSH :8181, OpenVPN :8383)
│   ├── udp-custom.sh         # Wrapper add-on SSH UDP Custom (:36712)
│   ├── xray.sh               # Xray-Core, managers, limit-guard, menu
│   ├── api.sh                # Installer Tunneling REST API (:10080 loopback)
│   └── bot.sh                # Installer Bot Telegram terintegrasi & unit systemd
├── api/
│   ├── tunnel-api            # Daemon listener socat loopback 127.0.0.1:10080
│   ├── tunnel-api-handler    # Pure-Bash HTTP/1.1 JSON router (full-vps)
│   └── tunnel-api.service    # Systemd unit tunnel-api
├── bot/
│   ├── index.js              # Entry point Bot Telegram terintegrasi (pure Node.js)
│   ├── package.json          # Metadata & skrip cek syntax bot (tanpa dependensi eksternal)
│   ├── lib/*.js              # Modul API, auto-sync env, keyboard, wizard, lisensi GitHub
│   ├── tunnel-bot            # Wrapper launcher bot (/usr/local/bin/tunnel-bot)
│   └── tunnel-bot.service    # Systemd unit tunnel-bot
├── plus/
│   ├── udp-custom.sh         # Add-on SSH UDP Custom (:36712)
│   └── slowdns.sh            # Add-on SlowDNS / DNSTT (:53 -> :5300)
├── sshws/
│   ├── ssh-ws                # Pure-Bash Enhanced SSH-WS proxy
│   ├── ssh-ws.service        # Systemd unit ssh-ws (:2082)
│   ├── ovpn-ws               # Pure-Bash OpenVPN WebSocket proxy
│   ├── ovpn-ws.service       # Systemd unit ovpn-ws (:2083)
│   ├── ohp-handler           # Pure-Bash Open HTTP Puncher handler
│   ├── ohp-ssh.service       # Systemd unit OHP SSH (:8181 -> OpenSSH :22)
│   └── ohp-openvpn.service   # Systemd unit OHP OpenVPN (:8383 -> OpenVPN TCP :1194)
└── menu/
    ├── tunnel-lib            # Fungsi bersama (safe_load_conf, lock, validasi, tabel)
    ├── ui-shapes             # Pustaka 6 bentuk tampilan UI (love, circle, box, triangle, diamond, hexagon)
    ├── menu                  # Panel kontrol interaktif
    ├── ssh-mgr               # Pengelola akun SSH/OVPN + Limit IP & Kuota (--json)
    ├── xray-mgr              # Pengelola akun Xray per-UUID + Limit IP & Kuota (--json)
    ├── limit-guard           # Penegak Limit IP & Kuota otomatis (cron 1m)
    ├── tunnel-clean          # Pembersih log & cache otomatis (cron)
    ├── vps-mgr               # Backend JSON kontrol penuh VPS untuk REST API & Bot
    ├── api-mgr               # Pengelola REST API (enable/disable, rotate key, allowlist, CORS)
    └── bot-mgr               # Pengelola Bot Telegram terintegrasi & notifikasi VPS
```

## Fitur Utama
- **OpenSSH Multi-Port (`22`, `109`, `143`, `442`)**: Banner + algoritma legacy (`diffie-hellman-group14-sha1`, `ssh-rsa`, `aes128-cbc`) untuk client Android.
- **Universal `ssh-ws` (`80` & `443`)**: Mendukung semua variasi payload (`/`, `/ssh-ws`, `/trace`, `/cdn-cgi/trace`, double/split payload CDN, `Upgrade: ws` maupun `websocket`).
- **SSH UDP Custom (`36712/UDP`)**: Autentikasi password sistem + iptables redirect aman mengecualikan port UDP aktif (`53`, `68`, `1194`, `5300`, `5301`, `7100-7300`, `8388`, `36712`).
- **OHP Server (Open HTTP Puncher)**: OHP OpenSSH (`8181`) & OHP OpenVPN (`8383`), pure Bash + `socat`.
- **HAProxy (`:443`, `:990`) ALPN `h2,http/1.1` + Nginx (`:80`, `:8443`, `:8444` proxy_protocol)**: Real-IP forwarding untuk SSH-SSL Direct, OpenVPN SSL (`:990`), OpenVPN WS-SSL (`/ovpn`), HTTP/1.1, dan HTTP/2.
- **Xray Core (`WS`, `gRPC`, `HTTPUpgrade`, `XHTTP`, `Shadowsocks`)**:
  - WS (`80`/`443`): `/vless`, `/vmess`, `/trojan`, `/ss-ws`
  - gRPC (`443` H2): `vless-grpc`, `vmess-grpc`, `trojan-grpc`, `ss-grpc`
  - HTTPUpgrade (`80`/`443`): `/vless-hu`, `/vmess-hu`, `/trojan-hu`
  - XHTTP (`80`/`443`): `/vless-xhttp`, `/vmess-xhttp`, `/trojan-xhttp`
  - Shadowsocks Non-WS (`8388` `chacha20-ietf-poly1305`) + WS (`/ss-ws`) + gRPC (`ss-grpc`)
- **OpenVPN Lengkap (PAM Auth)** terpadu dengan akun SSH:
  - UDP `1194` (`10.9.0.0/24`)
  - TCP `1194` (`10.9.1.0/24`)
  - SSL `990` (via HAProxy)
  - WS-SSL `443 /ovpn` (via `ovpn-ws` `:2083`)
- **Extra Packages (`plus/`)**: Add-on opsional install/uninstall langsung dari menu `[09] Extra Packages` (SSH UDP Custom `:36712` & SlowDNS/DNSTT untuk HTTP Custom & 1ftTunnel).
- **BadVPN (`7100/7200/7300`)** + panel status live `[ RUNNING SERVICE MONITOR ]` (32+ layanan).
- **SSL Otomatis via `acme.sh`** (Let's Encrypt, pure shell) + verifikasi DNS 1–30x.
- **Limit IP & Limit Kuota GB (`0 = unlimited`)** + **Trial per Menit** untuk SSH/WS/OVPN dan Xray (VMess, VLESS, Trojan, Shadowsocks per-user).
- **Check Users**: tabel `Username | Kuota (pakai/limit) | Limit IP | Login IP` di menu SSH & Xray.
- **Limit IP**: melebihi batas => akun di-**lock `LOCK_HOURS` jam** (atur di menu *Auto Lock*), lalu dibuka otomatis.
- **Kuota habis**: akun **tidak di-lock**; koneksi tetap hidup tetapi internetnya diblokir (timeout).
  SSH = iptables per-UID (sesi SSH dibiarkan), OpenVPN = iptables per IP virtual, Xray = routing user -> blackhole.
- **Change Limit IP / Change Limit Kuota** (`50` = set 50GB, `+50` = tambah 50GB tanpa reset pemakaian), **Lock / Unlock**, **Renew** (kuota baru + reset 0 + masa aktif hari).
- **Sistem Lisensi IP GitHub (`izin`)**: Wajib mendaftarkan IP publik VPS + durasi (`YYYY-MM-DD` atau `LIFETIME`) di file `izin` GitHub sebelum install (`setup.sh`), update (`update.sh`), maupun membuka panel (`menu`). Format kanonik: `### <CLIENT_NAME> <YYYY-MM-DD|LIFETIME> <IPv4>` (mendukung edit manual di GitHub maupun otomatis lewat Bot Telegram).
- **Full-VPS REST API (`[11] REST API Manager`)**: REST API JSON 100% pure Bash di belakang Nginx HTTPS (`/api/v1/`) untuk kontrol penuh VPS & tunneling via Bot WhatsApp, Bot Telegram, dan Website/Panel reseller.
- **Bot Telegram Terintegrasi (`[05] Bot Telegram` / `bot-mgr`)**:
  - Menggabungkan Bot Panel Interaktif (`tunnel-bot.service`) dan Notifikasi Backup & Alert VPS (`/etc/tunnel/tg-bot.conf`) dalam satu menu `[05] Bot Telegram`.
  - Auto-Sync REST API Key otomatis: membaca `API_KEY` dan `API_PORT` langsung dari `/etc/tunnel/api.env` di loopback `127.0.0.1` tanpa salin API key/URL manual, serta otomatis sinkron saat API key dirotasi lewat `[11] REST API Manager` atau dari dalam bot.
  - Fitur penuh setara Bot Panel Pterodactyl: SSH/OpenVPN, Xray (VMess/VLESS/Trojan/Shadowsocks), Backup/Restore AES-256, Monitoring, Logs (`limit`, `api`, `bot`, `reboot`, `install`, `update`, `xray`), Maintenance & SSL, Settings, Extra Packages, Multi-VPS, serta Lisensi IP GitHub (`izin`, Voucher, Auto-Trial, Auto-Clean).
  - On-Demand Node.js 20 LTS: binary resmi terverifikasi SHA-256 dipasang otomatis ke `/usr/local/lib/tunnel-node` saat Bot Panel diaktifkan sehingga `setup.sh` tetap ringan.
  - CLI: `bot-mgr [status|setup|start|stop|restart|sync|install-runtime|logs|alerts|uninstall]`.
- **6 Bentuk Tampilan UI (`[04] Theme & Bentuk`: `love`, `circle`, `box`, `triangle`, `diamond`, `hexagon`)**: Kustomisasi bentuk tampilan panel dan 7 warna tema melalui menu VPS (`menu` -> `[04] Theme & Bentuk`) atau Telegram Bot Settings (tersimpan di `UI_STYLE` & `THEME` pada `/etc/tunnel/config.conf`).

## Full-VPS REST API (`[11] REST API Manager`)

### Arsitektur & Keamanan
- **HTTPS-Only via Nginx (`/api/v1/`)**: Port `80` melakukan `301` redirect ke HTTPS (`:443`), dengan timeout `240s` untuk operasi panjang (backup, restore, speedtest, SSL, update).
- **Loopback Only**: Daemon `tunnel-api` hanya listen di `127.0.0.1:10080` (tidak terbuka langsung ke internet).
- **Autentikasi**: Wajib menyertakan header `X-API-Key: <API_KEY>` atau `Authorization: Bearer <API_KEY>` (verifikasi constant-time; secret disimpan di `/etc/tunnel/api.env` `chmod 600`). Kelola key, IP allowlist, dan CORS via `menu` → `[11] REST API Manager`, CLI `api-mgr`, atau endpoint `/api/v1/api/*`.
- **IP Allowlist & CORS**: Opsional batasi IP pemanggil via `API_ALLOW_IPS` dan origin browser via `API_CORS_ORIGINS`.
- **Full-VPS Terparameterisasi (`scope: "full-vps"`)**: Mencakup seluruh manajemen akun SSH/OpenVPN/Xray, unduh profil `.ovpn`, monitoring sistem/live/speedtest/bandwidth/port/32+ service, kontrol per-service, backup & restore AES-256, konfigurasi, banner, auto-reboot, notifikasi Telegram VPS, domain & SSL, maintenance, extra packages (UDP Custom & SlowDNS), script update, dan administrasi REST API tanpa eksekusi shell bebas.

### Daftar Endpoint (`/api/v1`)

| Method | Endpoint | Deskripsi / Body JSON |
|---|---|---|
| `GET` | `/api/v1/health` | Health check ringan (tanpa API key) |
| `GET` | `/api/v1/endpoints` | Katalog lengkap seluruh endpoint API & scope |
| `GET` | `/api/v1/server/info` | Info domain, IP, port, status service, jumlah akun |
| `GET` | `/api/v1/ssh/users` | Daftar semua akun SSH/OpenVPN |
| `GET` | `/api/v1/ssh/users/locked` | Daftar akun SSH terkunci |
| `GET` | `/api/v1/ssh/users/expired` | Daftar akun SSH expired |
| `GET` | `/api/v1/ssh/online` | Daftar user SSH/OpenVPN yang sedang online |
| `GET` | `/api/v1/ssh/users/{username}` | Detail akun SSH (`username`, `password`, `status`, `exp_date`, `limit_ip`, `quota_gb`, `used_bytes`, `host`, `ports`) |
| `POST` | `/api/v1/ssh/users` | Buat SSH: `{"username","password","days","limit_ip":0,"quota_gb":0}` |
| `POST` | `/api/v1/ssh/trial` | Trial SSH: `{"minutes":60,"limit_ip":1,"quota_gb":0}` (opsional `username`,`password`) |
| `POST` | `/api/v1/ssh/rebuild-db` | Pulihkan `ssh-accounts.db` bila kosong/terpotong |
| `POST` | `/api/v1/ssh/users/{username}/renew` | Renew SSH: `{"days":30,"quota_gb":50,"extend":true}` |
| `PATCH` | `/api/v1/ssh/users/{username}/limit` | Ubah limit: `{"limit_ip":2,"quota_gb":"+50"}` |
| `PATCH` | `/api/v1/ssh/users/{username}/password` | Ubah password SSH: `{"password":"newpass"}` (juga terima `POST`) |
| `POST` | `/api/v1/ssh/users/{username}/lock` | Kunci akun SSH |
| `POST` | `/api/v1/ssh/users/{username}/unlock` | Buka kunci akun SSH |
| `POST` | `/api/v1/ssh/users/{username}/kick` | Putuskan sesi aktif SSH/OpenVPN user |
| `DELETE` | `/api/v1/ssh/users/{username}` | Hapus akun SSH |
| `GET` | `/api/v1/ovpn/profiles` | Daftar file profil client OpenVPN (`.ovpn`) |
| `GET` | `/api/v1/ovpn/profiles/{filename}` | Ambil isi file `.ovpn` tertentu |
| `GET` | `/api/v1/xray/users` | Daftar semua akun Xray (opsional `?proto=vmess\|vless\|trojan\|shadowsocks`) |
| `GET` | `/api/v1/xray/users/locked` | Daftar akun Xray terkunci |
| `GET` | `/api/v1/xray/users/expired` | Daftar akun Xray expired |
| `GET` | `/api/v1/xray/online` | Daftar user Xray online (opsional `?proto=...`) |
| `POST` | `/api/v1/xray/sync` | Sinkronisasi accounting, config, block-rule, dan log Xray |
| `GET` | `/api/v1/xray/users/{username}/protos` | Daftar protokol Xray aktif milik `username` |
| `GET` | `/api/v1/xray/{proto}/users` | Daftar akun Xray per protokol (`vmess`, `vless`, `trojan`, `shadowsocks`) |
| `GET` | `/api/v1/xray/{proto}/online` | Daftar user Xray online per protokol |
| `GET` | `/api/v1/xray/{proto}/users/{username}` | Detail akun Xray + link WS/gRPC/HU/XHTTP |
| `POST` | `/api/v1/xray/{proto}/users` | Buat Xray: `{"username","days","limit_ip":0,"quota_gb":0,"uuid":"opsional"}` |
| `POST` | `/api/v1/xray/{proto}/trial` | Trial Xray: `{"minutes":60,"limit_ip":1,"quota_gb":0}` |
| `POST` | `/api/v1/xray/{proto}/users/{username}/renew` | Renew Xray: `{"days":30,"quota_gb":100,"extend":true}` |
| `PATCH` | `/api/v1/xray/{proto}/users/{username}/limit` | Ubah limit: `{"limit_ip":2,"quota_gb":"+50"}` |
| `POST` | `/api/v1/xray/{proto}/users/{username}/lock` | Kunci akun Xray |
| `POST` | `/api/v1/xray/{proto}/users/{username}/unlock` | Buka kunci akun Xray |
| `DELETE` | `/api/v1/xray/{proto}/users/{username}` | Hapus akun Xray |
| `GET` | `/api/v1/vps/system` | Informasi sistem VPS (OS, kernel, CPU, RAM, disk, IP, ISP, domain, uptime) |
| `GET` | `/api/v1/vps/monitor` | Live monitor CPU, load average, RAM, swap, disk, top 10 proses |
| `POST` | `/api/v1/vps/speedtest` | Jalankan Ookla Speedtest CLI dan kembalikan hasil JSON |
| `GET` | `/api/v1/vps/services` | Status 32+ layanan tunneling (Core, OpenVPN, Xray, Extra) |
| `GET` | `/api/v1/vps/services/{service}` | Cek status satu layanan (`ssh`, `nginx`, `xray`, `openvpn@server`, `tunnel-api`, `tunnel-bot`, dll.) |
| `POST` | `/api/v1/vps/services/{service}/{action}` | Kontrol per-service (`status`, `start`, `stop`, `restart`, `reload`; juga `POST /vps/services/{service}` dengan `{"action"}`) |
| `GET` | `/api/v1/vps/bandwidth` | Traffic harian/bulanan (vnStat) dan RX/TX interface |
| `GET` | `/api/v1/vps/ports` | Daftar lengkap service port aktif |
| `GET` | `/api/v1/vps/license` | Status lisensi IP VPS aktif (`status`, `client`, `exp_date`, `days_left`, `source`) |
| `GET` | `/api/v1/vps/backups` | Daftar arsip backup tersimpan di VPS |
| `POST` | `/api/v1/vps/backups` | Buat backup terenkripsi AES-256: `{"password":"min4chars"}` |
| `POST` | `/api/v1/vps/backups/restore` | Restore backup dari URL/UID: `{"source","password":"","insecure":false}` |
| `DELETE` | `/api/v1/vps/backups/{uid}` | Hapus 1 backup berdasarkan `uid` atau `all` untuk hapus semua |
| `GET` | `/api/v1/vps/config` | Baca seluruh konfigurasi `/etc/tunnel/config.conf`, auto-reboot, dan banner |
| `PATCH` | `/api/v1/vps/config` | Ubah satu key config: `{"key":"BUG_HOST","value":"..."}` (termasuk `THEME`, `UI_STYLE`, dll.) |
| `GET` | `/api/v1/vps/banner` | Baca isi banner SSH (`/etc/issue.net`) |
| `POST` | `/api/v1/vps/banner` | Ubah banner SSH: `{"text":"..."}` |
| `GET` | `/api/v1/vps/auto-reboot` | Status jadwal auto-reboot & riwayat log reboot |
| `POST` | `/api/v1/vps/auto-reboot` | Atur auto-reboot: `{"mode":"off"\|"wib"\|0..23}` |
| `GET` | `/api/v1/vps/telegram` | Status konfigurasi notifikasi Telegram VPS |
| `PATCH` | `/api/v1/vps/telegram` | Ubah notifikasi Telegram VPS: `{"token","chat_id","enabled"}` |
| `POST` | `/api/v1/vps/telegram/test` | Kirim pesan uji notifikasi Telegram VPS: `{"message":"opsional"}` |
| `POST` | `/api/v1/vps/restart-all` | Restart seluruh layanan tunneling |
| `POST` | `/api/v1/vps/clear-cache` | Bersihkan cache RAM (`drop_caches`), APT cache, dan file temp |
| `POST` | `/api/v1/vps/clear-cache-file` | Bersihkan cache file APT & file temp (>60 menit) |
| `POST` | `/api/v1/vps/clear-logs` | Jalankan pembersihan log (`tunnel-clean`) |
| `POST` | `/api/v1/vps/purge-expired` | Hapus permanen semua akun SSH & Xray yang expired |
| `POST` | `/api/v1/vps/limit-guard` | Jalankan pemeriksaan limit IP & kuota (`limit-guard`) sekarang |
| `GET` | `/api/v1/vps/logs/{kind}` | Baca log (`limit`, `api`, `bot`, `reboot`, `install`, `update`, `xray`; opsional `?lines=1..200`) |
| `POST` | `/api/v1/vps/fix-haproxy` | Perbaiki sertifikat PEM & restart HAProxy |
| `POST` | `/api/v1/vps/rebuild` | Rebuild & sinkronisasi semua service (Xray, OpenVPN, iptables, Nginx, HAProxy) |
| `POST` | `/api/v1/vps/domain/pointing` | Cek DNS A record domain terhadap IP VPS: `{"domain":"opsional"}` |
| `POST` | `/api/v1/vps/domain/change` | Ganti domain Nginx/OVPN & terbitkan SSL: `{"domain":"baru.example.com"}` |
| `POST` | `/api/v1/vps/domain/fix` | Perbaiki Nginx & terbitkan ulang sertifikat SSL domain aktif |
| `GET` | `/api/v1/vps/ssl/info` | Info sertifikat SSL aktif (issuer, masa berlaku, sisa hari) |
| `POST` | `/api/v1/vps/ssl/renew` | Perpanjang sertifikat SSL: `{"force":false}` |
| `POST` | `/api/v1/vps/reboot` | Jadwalkan reboot VPS (delay 2 detik) |
| `POST` | `/api/v1/vps/factory-reset` | Hapus semua akun & reset config default: `{"confirm":"RESET"}` |
| `GET` | `/api/v1/vps/extra` | Status Extra Packages (UDP Custom & SlowDNS + PubKey) |
| `POST` | `/api/v1/vps/extra/udp-custom` | Kelola UDP Custom: `{"action":"install"\|"restart"\|"uninstall"}` |
| `POST` | `/api/v1/vps/extra/slowdns` | Kelola SlowDNS: `{"action":"install"\|"change-ns"\|"change-dns"\|"restart"\|"regen-key"\|"uninstall","ns_domain","dns"}` |
| `GET` | `/api/v1/vps/update/check` | Cek versi terbaru dari repo GitHub |
| `POST` | `/api/v1/vps/update/run` | Jalankan `update.sh` dari repo (restart `tunnel-api` ditunda aman 2 detik) |
| `GET` | `/api/v1/api/status` | Status, versi, scope, allowlist, CORS, max_children REST API |
| `PATCH` | `/api/v1/api/settings` | Ubah konfigurasi REST API: `{"allow_ips","cors_origins","max_children"}` |
| `POST` | `/api/v1/api/rotate-key` | Rotasi & terbitkan API key baru (mengembalikan key baru lalu restart API) |

### Contoh Integrasi

#### 1. cURL
```bash
API="https://panel.domainanda.com/api/v1"
KEY="db_ganti_dengan_api_key_anda"

# Buat akun SSH 30 hari, limit 2 IP, kuota 100GB
curl -sS -X POST "${API}/ssh/users" \
  -H "X-API-Key: ${KEY}" \
  -H "Content-Type: application/json" \
  -d '{"username":"budi01","password":"secret123","days":30,"limit_ip":2,"quota_gb":100}'

# Buat trial VLESS 60 menit
curl -sS -X POST "${API}/xray/vless/trial" \
  -H "Authorization: Bearer ${KEY}" \
  -H "Content-Type: application/json" \
  -d '{"minutes":60,"limit_ip":1,"quota_gb":1}'
```

#### 2. Bot WhatsApp (Node.js / Baileys)
```js
const API_BASE = "https://panel.domainanda.com/api/v1";
const API_KEY = process.env.TUNNEL_API_KEY;

async function createVmess(username, days = 30, limitIp = 2, quotaGb = 100) {
  const res = await fetch(`${API_BASE}/xray/vmess/users`, {
    method: "POST",
    headers: {
      "X-API-Key": API_KEY,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ username, days, limit_ip: limitIp, quota_gb: quotaGb }),
  });
  const data = await res.json();
  if (!res.ok || !data.ok) throw new Error(data.message || "API error");
  return data;
}

// Di dalam handler pesan Baileys:
// const acc = await createVmess("user01", 30, 2, 100);
// await sock.sendMessage(jid, { text: `VMess dibuat!\nUser: ${acc.username}\nUUID: ${acc.uuid}\nExp: ${acc.exp_date}` });
```

#### 3. Bot Telegram (Python `requests`)
```python
import os
import requests

API_BASE = "https://panel.domainanda.com/api/v1"
HEADERS = {
    "X-API-Key": os.environ["TUNNEL_API_KEY"],
    "Content-Type": "application/json",
}

def create_ssh(username: str, password: str, days: int = 30, limit_ip: int = 2, quota_gb: int = 100):
    r = requests.post(
        f"{API_BASE}/ssh/users",
        headers=HEADERS,
        json={"username": username, "password": password, "days": days, "limit_ip": limit_ip, "quota_gb": quota_gb},
        timeout=15,
    )
    r.raise_for_status()
    return r.json()

def renew_vless(username: str, days: int = 30, extend: bool = True):
    r = requests.post(
        f"{API_BASE}/xray/vless/users/{username}/renew",
        headers=HEADERS,
        json={"days": days, "extend": extend},
        timeout=15,
    )
    r.raise_for_status()
    return r.json()
```

#### 4. Website / Panel Frontend (`fetch` dengan CORS)
Pastikan domain frontend Anda diizinkan pada `API_CORS_ORIGINS` melalui `menu` → `[11] REST API Manager` (untuk produksi, disarankan menggunakan backend proxy agar API key tidak terekspos di browser publik):
```js
async function fetchServerInfo(apiBase, apiKey) {
  const res = await fetch(`${apiBase}/server/info`, {
    method: "GET",
    mode: "cors",
    headers: { Authorization: `Bearer ${apiKey}` },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}
```

## Update dari versi lama
```bash
git clone --depth 1 https://github.com/barmodsade-sketch/barmods-project.git /tmp/tun && bash /tmp/tun/update.sh && rm -rf /tmp/tun
```
Atau langsung lewat panel: `menu` → `[06] Update Script`.

Catatan Login IP: Xray dihitung dari IP unik di access log (3 menit terakhir); SSH-WS/SSH-SSL terlihat dari `127.0.0.1` sehingga dihitung per koneksi.

## Instalasi
Jalankan sebagai `root` (cukup install `wget` & `screen`; sisa paket akan otomatis diinstall oleh `handler-install.sh`):

**Opsi 1 — 1 Perintah Langsung dari GitHub (otomatis masuk `screen`):**
```bash
apt update -y && apt install -y wget screen && wget -O handler-install.sh https://raw.githubusercontent.com/barmodsade-sketch/barmods-project/main/setup.sh && chmod +x handler-install.sh && screen -S install ./handler-install.sh
```

**Opsi 2 — Masuk `screen` dulu secara manual:**
```bash
apt update -y && apt install -y wget screen && screen -S install
```
Lalu di dalam `screen`, jalankan:
```bash
wget -O handler-install.sh https://raw.githubusercontent.com/barmodsade-sketch/barmods-project/main/setup.sh && chmod +x handler-install.sh && ./handler-install.sh
```

**Opsi 3 — Instalasi lokal dari paket `tunnel.zip`:**
```bash
apt update -y && apt install -y unzip screen && unzip -o tunnel.zip && cd tun-main && chmod +x setup.sh && screen -S install ./setup.sh
```

Jika SSH terputus di tengah jalan, login ulang lalu sambung lagi ke proses instalasi dengan:
```bash
screen -r install
```
Setelah selesai, ketik `menu` untuk membuka panel kontrol **Doctor Barmods**.
