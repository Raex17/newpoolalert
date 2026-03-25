# 🤖 Meteora DLMM New Pool Scanner Bot

Bot Discord untuk memantau dan mendeteksi pool baru di **Meteora DLMM** secara real-time.

---

## ✨ Fitur

- 🔍 **Auto-scan** pool baru setiap X detik (default: 15 detik)
- 📊 **Info lengkap**: Liquidity, Bin Step, Fee Rate, Volume 24h, APR
- 🔗 **Direct links**: Meteora App, Solscan, DexScreener
- 🎯 **Filter token**: pantau hanya pasangan token tertentu
- 💵 **Filter liquidity**: abaikan pool dengan liquiditas terlalu kecil
- 🔔 **Role ping**: tag role Discord saat ada pool baru
- 🕐 **Timestamp WIB**: waktu dalam zona waktu Indonesia

---

## 📋 Persyaratan

- Node.js v18 atau lebih baru
- Akun Discord + Bot Token
- (Opsional) Solana RPC premium untuk performa lebih baik

---

## 🚀 Cara Setup

### 1. Install dependencies

```bash
npm install
```

### 2. Buat Discord Bot

1. Buka [Discord Developer Portal](https://discord.com/developers/applications)
2. Klik **New Application** → beri nama
3. Masuk ke tab **Bot** → klik **Add Bot**
4. Copy **Token** → simpan untuk `.env`
5. Di tab **OAuth2 → URL Generator**:
   - Centang `bot`
   - Centang permissions: `Send Messages`, `Embed Links`, `Read Message History`
6. Copy URL yang dihasilkan → buka di browser → invite bot ke server Discord kamu

### 3. Konfigurasi .env

```bash
cp .env.example .env
```

Edit file `.env`:

```env
DISCORD_BOT_TOKEN=token_bot_kamu_disini
DISCORD_CHANNEL_ID=id_channel_discord_kamu
```

**Cara dapat Channel ID:**
- Aktifkan Developer Mode di Discord (Settings → Advanced → Developer Mode)
- Klik kanan channel yang diinginkan → **Copy Channel ID**

### 4. Jalankan Bot

```bash
npm start
```

---

## ⚙️ Konfigurasi Lanjutan

Edit file `.env`:

| Variable | Default | Keterangan |
|----------|---------|------------|
| `SCAN_INTERVAL_MS` | `15000` | Interval scan (ms). Min: 10000 |
| `MIN_LIQUIDITY_USD` | `0` | Min liquidity untuk alert |
| `FILTER_TOKENS` | (kosong) | Filter token, contoh: `SOL,USDC` |
| `ALERT_ROLE_ID` | (kosong) | Role ID untuk di-ping |
| `SOLANA_RPC_URL` | mainnet publik | RPC Solana |

---

## 🔔 Contoh Notifikasi Discord

```
🆕 New DLMM Pool: SOL/USDC
> SOL ↔ USDC
> Pool baru terdeteksi di Meteora DLMM!

💧 Liquidity     ⚡ Bin Step    💸 Fee Rate
$125.50K         25             0.2500%

📊 Volume 24h    💰 Fees 24h   📈 APR
$45.20K          $113.00        89.50%

🔗 [Meteora App] • [Solscan] • [DexScreener]
```

---

## 🌐 Deploy ke Server (VPS)

### Menggunakan PM2 (Recommended)

```bash
npm install -g pm2
pm2 start index.js --name "meteora-scanner"
pm2 save
pm2 startup
```

### Menggunakan screen

```bash
screen -S meteora-bot
npm start
# Ctrl+A lalu D untuk detach
```

---

## 🔧 Troubleshooting

**Bot tidak merespons:**
- Pastikan token bot benar di `.env`
- Pastikan bot sudah diinvite ke server dengan permissions yang benar

**Tidak ada notifikasi:**
- Cek Channel ID sudah benar
- Pastikan bot punya permission `Send Messages` dan `Embed Links` di channel tersebut

**Rate limit error:**
- Perbesar `SCAN_INTERVAL_MS` (misal: `30000`)
- Gunakan RPC premium (Helius, Alchemy, QuickNode)

---

## 📄 License

MIT