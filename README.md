# Doctor Barmods — Multi-Protocol Tunneling Suite (100% Pure Bash)

Autoscript tunneling server **Doctor Barmods** — **100% pure Bash (tanpa Python)** untuk Ubuntu 20.04/22.04/24.04/26.04 & Debian 11/12/13.

## Struktur Folder
```text
.
├── setup.sh                  # Installer utama
├── versi                     # Versi script
├── update.sh                 # Update menu/manager tanpa install ulang (akun aman)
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
│   └── api.sh                # Installer Tunneling REST API (:10080 loopback)
├── api/
│   ├── tunnel-api            # Daemon listener socat loopback 127.0.0.1:10080
│   ├── tunnel-api-handler    # Pure-Bash HTTP/1.1 JSON router (tunneling-only)
│   └── tunnel-api.service    # Systemd unit tunnel-api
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
    ├── menu                  # Panel kontrol interaktif
    ├── ssh-mgr               # Pengelola akun SSH/OVPN + Limit IP & Kuota (--json)
    ├── xray-mgr              # Pengelola akun Xray per-UUID + Limit IP & Kuota (--json)
    ├── limit-guard           # Penegak Limit IP & Kuota otomatis (cron 1m)
    ├── tunnel-clean          # Pembersih log & cache otomatis (cron)
    ├── osint-mgr             # Passive OSINT & Network Diagnostics (CLI / Menu only)
    └── api-mgr               # Pengelola REST API (enable/disable, rotate key, allowlist, CORS)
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
- **OSINT & Network Diagnostics (`[11] OSINT & Net Tools`)**: Suite diagnostik jaringan & OSINT pasif langsung dari menu atau CLI `osint-mgr` (tidak diekspos ke REST API).
- **Tunneling-Only REST API (`[12] REST API Manager`)**: REST API JSON 100% pure Bash di belakang Nginx HTTPS (`/api/v1/`) khusus untuk integrasi Bot WhatsApp, Bot Telegram, dan Website/Panel reseller.

## OSINT & Network Diagnostics (`[11] OSINT & Net Tools`)
Modul `osint-mgr` bersifat **pasif & defensif**, hanya dapat diakses lokal melalui `menu` → `[11] OSINT & Net Tools` atau langsung lewat terminal VPS (tidak tersedia melalui REST API demi keamanan).

```bash
osint-mgr ip <ip_or_domain>                # GeoIP, ASN, ISP, Proxy/Hosting & rDNS
osint-mgr whois <domain>                   # Domain WHOIS & IANA RDAP lookup
osint-mgr dns <domain>                     # DNS records (A/AAAA/CNAME/MX/NS/TXT/SOA/CAA) + SPF/DMARC
osint-mgr sub <domain> [--all] [--resolve] # Passive CT subdomain finder (crt.sh / HackerTarget)
osint-mgr ssl <host> [port]                # SSL/TLS certificate, expiry & cipher inspector
osint-mgr http <url_or_domain>             # HTTP security headers (0-6), CDN & WebSocket probe
osint-mgr dnsbl [ip]                       # Passive IPv4 blacklist check (default: IP VPS)
osint-mgr bgp <ip_or_asn>                  # RIPEstat BGP prefix & ASN intelligence
osint-mgr net <host> [ports] [--trace]     # TCP port latency probe (maks 15 port) & trace opsional
osint-mgr report <domain_or_ip>            # Ekspor laporan TXT ke /etc/tunnel/osint-reports/ (chmod 600)
```

## Tunneling-Only REST API (`[12] REST API Manager`)

### Arsitektur & Keamanan
- **HTTPS-Only via Nginx (`/api/v1/`)**: Port `80` melakukan `301` redirect ke HTTPS (`:443`).
- **Loopback Only**: Daemon `tunnel-api` hanya listen di `127.0.0.1:10080` (tidak terbuka langsung ke internet).
- **Autentikasi**: Wajib menyertakan header `X-API-Key: <API_KEY>` atau `Authorization: Bearer <API_KEY>` (verifikasi constant-time; secret disimpan di `/etc/tunnel/api.env` `chmod 600`). Kelola key, IP allowlist, dan CORS via `menu` → `[12] REST API Manager` atau CLI `api-mgr`.
- **IP Allowlist & CORS**: Opsional batasi IP pemanggil via `API_ALLOW_IPS` dan origin browser via `API_CORS_ORIGINS`.
- **Tunneling-Only Scope**: API hanya menangani status server & manajemen akun SSH/OpenVPN/Xray. Tidak ada endpoint OSINT, eksekusi shell, atau manajemen OS.

### Daftar Endpoint (`/api/v1`)

| Method | Endpoint | Deskripsi / Body JSON |
|---|---|---|
| `GET` | `/api/v1/health` | Health check ringan (tanpa API key) |
| `GET` | `/api/v1/server/info` | Info domain, IP, port, status service, jumlah akun |
| `GET` | `/api/v1/ssh/users` | Daftar semua akun SSH/OpenVPN |
| `GET` | `/api/v1/ssh/users/locked` | Daftar akun SSH terkunci |
| `GET` | `/api/v1/ssh/users/expired` | Daftar akun SSH expired |
| `GET` | `/api/v1/ssh/users/{username}` | Detail akun SSH (`username`, `password`, `status`, `exp_date`, `limit_ip`, `quota_gb`, `used_bytes`, `host`, `ports`) |
| `POST` | `/api/v1/ssh/users` | Buat SSH: `{"username","password","days","limit_ip":0,"quota_gb":0}` |
| `POST` | `/api/v1/ssh/trial` | Trial SSH: `{"minutes":60,"limit_ip":1,"quota_gb":0}` (opsional `username`,`password`) |
| `POST` | `/api/v1/ssh/users/{username}/renew` | Renew SSH: `{"days":30,"quota_gb":50,"extend":true}` |
| `PATCH` | `/api/v1/ssh/users/{username}/limit` | Ubah limit: `{"limit_ip":2,"quota_gb":"+50"}` |
| `POST` | `/api/v1/ssh/users/{username}/lock` | Kunci akun SSH |
| `POST` | `/api/v1/ssh/users/{username}/unlock` | Buka kunci akun SSH |
| `DELETE` | `/api/v1/ssh/users/{username}` | Hapus akun SSH |
| `GET` | `/api/v1/xray/users` | Daftar semua akun Xray (opsional `?proto=vmess\|vless\|trojan\|shadowsocks`) |
| `GET` | `/api/v1/xray/users/locked` | Daftar akun Xray terkunci |
| `GET` | `/api/v1/xray/users/expired` | Daftar akun Xray expired |
| `GET` | `/api/v1/xray/{proto}/users` | Daftar akun Xray per protokol (`vmess`, `vless`, `trojan`, `shadowsocks`) |
| `GET` | `/api/v1/xray/{proto}/users/{username}` | Detail akun Xray + link WS/gRPC/HU/XHTTP |
| `POST` | `/api/v1/xray/{proto}/users` | Buat Xray: `{"username","days","limit_ip":0,"quota_gb":0,"uuid":"opsional"}` |
| `POST` | `/api/v1/xray/{proto}/trial` | Trial Xray: `{"minutes":60,"limit_ip":1,"quota_gb":0}` |
| `POST` | `/api/v1/xray/{proto}/users/{username}/renew` | Renew Xray: `{"days":30,"quota_gb":100,"extend":true}` |
| `PATCH` | `/api/v1/xray/{proto}/users/{username}/limit` | Ubah limit: `{"limit_ip":2,"quota_gb":"+50"}` |
| `POST` | `/api/v1/xray/{proto}/users/{username}/lock` | Kunci akun Xray |
| `POST` | `/api/v1/xray/{proto}/users/{username}/unlock` | Buka kunci akun Xray |
| `DELETE` | `/api/v1/xray/{proto}/users/{username}` | Hapus akun Xray |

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
Pastikan domain frontend Anda diizinkan pada `API_CORS_ORIGINS` melalui `menu` → `[12] REST API Manager` (untuk produksi, disarankan menggunakan backend proxy agar API key tidak terekspos di browser publik):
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
git clone --depth 1 https://github.com/barmodsade-sketch/Nusantara-tunnel.git /tmp/tun && bash /tmp/tun/update.sh && rm -rf /tmp/tun
```
Atau langsung lewat panel: `menu` → `[06] Update Script`.

Catatan Login IP: Xray dihitung dari IP unik di access log (3 menit terakhir); SSH-WS/SSH-SSL terlihat dari `127.0.0.1` sehingga dihitung per koneksi.

## Instalasi
Jalankan sebagai `root` (cukup install `wget` & `screen`; sisa paket akan otomatis diinstall oleh `handler-install.sh`):

**Opsi 1 — 1 Perintah Langsung dari GitHub (otomatis masuk `screen`):**
```bash
apt update -y && apt install -y wget screen && wget -O handler-install.sh https://raw.githubusercontent.com/barmodsade-sketch/Nusantara-tunnel/main/setup.sh && chmod +x handler-install.sh && screen -S install ./handler-install.sh
```

**Opsi 2 — Masuk `screen` dulu secara manual:**
```bash
apt update -y && apt install -y wget screen && screen -S install
```
Lalu di dalam `screen`, jalankan:
```bash
wget -O handler-install.sh https://raw.githubusercontent.com/barmodsade-sketch/Nusantara-tunnel/main/setup.sh && chmod +x handler-install.sh && ./handler-install.sh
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
