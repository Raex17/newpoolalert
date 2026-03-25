#!/usr/bin/env node
require("dotenv").config();
const { Client, GatewayIntentBits, EmbedBuilder } = require("discord.js");
const fetch = require("node-fetch");

const CONFIG = {
  DISCORD_BOT_TOKEN: process.env.DISCORD_BOT_TOKEN || "YOUR_BOT_TOKEN_HERE",
  DISCORD_CHANNEL_ID: process.env.DISCORD_CHANNEL_ID || "YOUR_CHANNEL_ID_HERE",
  SCAN_INTERVAL_MS: parseInt(process.env.SCAN_INTERVAL_MS, 10) || 15000,
  MIN_LIQUIDITY_USD: parseFloat(process.env.MIN_LIQUIDITY_USD) || 0,
  FILTER_TOKENS: process.env.FILTER_TOKENS ? process.env.FILTER_TOKENS.split(",").map((t) => t.trim()).filter(Boolean) : [],
};

const METEORA_API = "https://dlmm.datapi.meteora.ag";
const JUPITER_TOKEN_API = "https://tokens.jup.ag/token";

class MeteoraPoolScanner {
  constructor() {
    this.client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages] });
    this.knownPools = new Set();
    this.scanCount = 0;
    this.poolsFound = 0;
    this.startTime = null;
    this.channel = null;
    this.tokenCache = new Map();
  }

  async init() {
    console.log("Starting Meteora DLMM Pool Scanner Bot...");
    await this.client.login(CONFIG.DISCORD_BOT_TOKEN);
    this.client.on("clientReady", async () => {
      console.log(`Bot logged in as: ${this.client.user.tag}`);
      this.channel = await this.client.channels.fetch(CONFIG.DISCORD_CHANNEL_ID).catch(() => null);
      if (!this.channel) {
        console.error("Channel not found.");
        process.exit(1);
      }

      console.log(`Watching channel: #${this.channel.name}`);
      await this.sendStartupMessage();
      await this.loadExistingPools();
      this.startScanning();
    });
  }

  async getTokenInfo(mintAddress) {
    if (!mintAddress) return null;
    if (this.tokenCache.has(mintAddress)) return this.tokenCache.get(mintAddress);

    try {
      const res = await fetch(`${JUPITER_TOKEN_API}/${mintAddress}`, { headers: { Accept: "application/json" } });
      if (!res.ok) return null;
      const data = await res.json();
      this.tokenCache.set(mintAddress, data);
      return data;
    } catch {
      return null;
    }
  }

  normalizePool(pool) {
    if (!pool || typeof pool !== "object") return null;

    const tokenX = pool.token_x && typeof pool.token_x === "object" ? pool.token_x : null;
    const tokenY = pool.token_y && typeof pool.token_y === "object" ? pool.token_y : null;
    const poolConfig = pool.pool_config && typeof pool.pool_config === "object" ? pool.pool_config : null;

    return {
      ...pool,
      address: pool.address || pool.pool_address || pool.pubkey || "",
      name: pool.name || "",
      mint_x: tokenX?.address || pool.mint_x || pool.token_x_mint || "",
      mint_y: tokenY?.address || pool.mint_y || pool.token_y_mint || "",
      mint_x_symbol: tokenX?.symbol || pool.mint_x_symbol || pool.token_x_symbol || "",
      mint_y_symbol: tokenY?.symbol || pool.mint_y_symbol || pool.token_y_symbol || "",
      liquidity: Number(pool.liquidity ?? pool.tvl ?? 0),
      tvl: Number(pool.tvl ?? pool.liquidity ?? 0),
      bin_step: poolConfig?.bin_step ?? pool.bin_step ?? pool.binStep ?? null,
      base_fee_pct: Number(poolConfig?.base_fee_pct ?? pool.base_fee_pct ?? 0),
      trade_volume_24h: Number(pool.trade_volume_24h ?? pool.volume?.["24h"] ?? pool.volume24h ?? 0),
      fees_24h: Number(pool.fees_24h ?? pool.fees?.["24h"] ?? pool.fee24h ?? 0),
      apr: Number(pool.apr ?? 0),
      apy: Number(pool.apy ?? 0),
      created_at: Number(pool.created_at || pool.pool_created_at || 0),
    };
  }

  async loadExistingPools() {
    console.log("Loading current pools...");
    try {
      const pools = await this.fetchAllPools();
      pools.forEach((pool) => {
        if (pool.address) this.knownPools.add(pool.address);
      });
      console.log(`${this.knownPools.size} pools loaded as baseline`);
    } catch (err) {
      console.error("Failed to load initial pool baseline:", err.message);
    }
  }

  async fetchAllPools() {
    try {
      const res = await fetch(
        `${METEORA_API}/pools?page=1&page_size=100&sort_by=pool_created_at:desc`,
        { headers: { Accept: "application/json" } }
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);

      const data = await res.json();
      const pools = Array.isArray(data?.data) ? data.data : Array.isArray(data) ? data : [];
      return pools.map((pool) => this.normalizePool(pool)).filter(Boolean);
    } catch (err) {
      console.error("Fetch failed:", err.message);
      return [];
    }
  }

  startScanning() {
    this.startTime = Date.now();
    console.log(`Scanner active. Interval: ${CONFIG.SCAN_INTERVAL_MS / 1000}s`);
    this.scan();
    setInterval(() => this.scan(), CONFIG.SCAN_INTERVAL_MS);
  }

  async scan() {
    this.scanCount++;
    try {
      const pools = await this.fetchAllPools();
      const newPools = pools.filter((pool) => pool.address && !this.knownPools.has(pool.address));

      for (const pool of newPools) {
        this.knownPools.add(pool.address);
        await this.processNewPool(pool);
      }

      if (this.scanCount % 20 === 0) {
        const uptime = Math.floor((Date.now() - this.startTime) / 60000);
        console.log(`[Scan #${this.scanCount}] Total: ${this.knownPools.size} pools | New: ${this.poolsFound} | Uptime: ${uptime}m`);
      }
    } catch (err) {
      console.error(`[Scan #${this.scanCount}] Error:`, err.message);
    }
  }

  async processNewPool(pool) {
    try {
      if (CONFIG.FILTER_TOKENS.length > 0) {
        const sx = pool.mint_x_symbol || pool.token_x_symbol || "";
        const sy = pool.mint_y_symbol || pool.token_y_symbol || "";
        const match = CONFIG.FILTER_TOKENS.some((token) =>
          sx.toUpperCase().includes(token.toUpperCase()) || sy.toUpperCase().includes(token.toUpperCase())
        );
        if (!match) return;
      }

      const liquidity = parseFloat(pool.liquidity || pool.tvl || 0);
      if (liquidity < CONFIG.MIN_LIQUIDITY_USD) return;

      this.poolsFound++;
      console.log(`New pool #${this.poolsFound}: ${pool.name || pool.address}`);
      await this.sendDiscordAlert(pool);
    } catch (err) {
      console.error("Error processing pool:", err.message);
    }
  }

  formatNumber(num) {
    if (!num || num === 0) return "$0.00";
    const n = parseFloat(num);
    if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(2)}M`;
    if (n >= 1_000) return `$${(n / 1_000).toFixed(2)}K`;
    return `$${n.toFixed(2)}`;
  }

  getBinStepEmoji(binStep) {
    const bs = parseInt(binStep, 10);
    if (bs <= 10) return "🎯";
    if (bs <= 50) return "⚡";
    return "🌊";
  }

  formatPoolCreatedAt(createdAt) {
    if (!createdAt) return new Date().toLocaleString("id-ID", { timeZone: "Asia/Jakarta" });
    const ts = Number(createdAt);
    const ms = ts > 1e12 ? ts : ts * 1000;
    return new Date(ms).toLocaleString("id-ID", { timeZone: "Asia/Jakarta" });
  }

  async sendDiscordAlert(pool) {
    try {
      const mintX = pool.mint_x || "";
      const mintY = pool.mint_y || "";

      const [tokenXInfo, tokenYInfo] = await Promise.all([
        this.getTokenInfo(mintX),
        this.getTokenInfo(mintY),
      ]);

      const tokenXName = tokenXInfo?.symbol || pool.mint_x_symbol || pool.token_x_symbol || `${mintX.slice(0, 6)}...`;
      const tokenYName = tokenYInfo?.symbol || pool.mint_y_symbol || pool.token_y_symbol || `${mintY.slice(0, 6)}...`;
      const tokenXLogo = tokenXInfo?.logoURI || null;
      const tokenYLogo = tokenYInfo?.logoURI || null;

      const poolName = pool.name || `${tokenXName}/${tokenYName}`;
      const binStep = pool.bin_step || pool.binStep || "N/A";
      const feeRate = Number.isFinite(Number(pool.base_fee_pct))
        ? `${Number(pool.base_fee_pct).toFixed(4)}%`
        : pool.base_fee_percentage
          ? `${pool.base_fee_percentage}%`
          : pool.fee_rate
            ? `${(pool.fee_rate / 10000).toFixed(4)}%`
            : "N/A";
      const liquidity = this.formatNumber(pool.liquidity || pool.tvl);
      const volume24h = this.formatNumber(pool.trade_volume_24h || pool.volume24h);
      const fees24h = this.formatNumber(pool.fees_24h || pool.fee24h);
      const apr = pool.apr ? `${parseFloat(pool.apr).toFixed(2)}%` : pool.apy ? `${parseFloat(pool.apy).toFixed(2)}%` : "N/A";
      const poolAddress = pool.address || pool.pubkey || "";
      const createdAt = this.formatPoolCreatedAt(pool.created_at);
      const thumbnail = tokenXLogo || tokenYLogo;

      const embed = new EmbedBuilder()
        .setTitle(`🆕 ${poolName}`)
        .setColor(0x00ff88)
        .setDescription(
          [
            `**Token X:** ${tokenXName}${tokenXInfo?.name ? ` - ${tokenXInfo.name}` : ""}`,
            `**Token Y:** ${tokenYName}${tokenYInfo?.name ? ` - ${tokenYInfo.name}` : ""}`,
            `\`${poolAddress}\``,
          ].join("\n")
        )
        .addFields(
          { name: "💧 Liquidity", value: liquidity, inline: true },
          { name: `${this.getBinStepEmoji(binStep)} Bin Step`, value: `${binStep}`, inline: true },
          { name: "💸 Fee Rate", value: feeRate, inline: true },
          { name: "📊 Volume 24h", value: volume24h, inline: true },
          { name: "💰 Fees 24h", value: fees24h, inline: true },
          { name: "📈 APR", value: apr, inline: true },
          { name: "🕐 Dibuat", value: `${createdAt} WIB`, inline: true },
          {
            name: "🔗 Links",
            value: [
              `[Meteora](https://app.meteora.ag/dlmm/${poolAddress})`,
              `[Solscan](https://solscan.io/account/${poolAddress})`,
              `[DexScreener](https://dexscreener.com/solana/${poolAddress})`,
            ].join(" • "),
            inline: false,
          }
        )
        .setFooter({ text: `Meteora DLMM Scanner • Pool #${this.poolsFound} • ${poolAddress.slice(0, 8)}...` })
        .setTimestamp();

      if (thumbnail) embed.setThumbnail(thumbnail);

      await this.channel.send({ content: "🚨 **POOL BARU TERDETEKSI!**", embeds: [embed] });
    } catch (err) {
      console.error("Failed to send Discord alert:", err.message);
    }
  }

  async sendStartupMessage() {
    const embed = new EmbedBuilder()
      .setTitle("🤖 Meteora DLMM Scanner Aktif!")
      .setColor(0x00d4ff)
      .setDescription("Bot siap memantau pool baru di **Meteora DLMM**")
      .addFields(
        { name: "⏱️ Scan Interval", value: `${CONFIG.SCAN_INTERVAL_MS / 1000} detik`, inline: true },
        { name: "💵 Min Liquidity", value: CONFIG.MIN_LIQUIDITY_USD > 0 ? this.formatNumber(CONFIG.MIN_LIQUIDITY_USD) : "Semua", inline: true },
        { name: "🎯 Filter Token", value: CONFIG.FILTER_TOKENS.length > 0 ? CONFIG.FILTER_TOKENS.join(", ") : "Semua token", inline: true }
      )
      .setFooter({ text: "Menunggu pool baru..." })
      .setTimestamp();

    await this.channel.send({ embeds: [embed] });
  }
}

const scanner = new MeteoraPoolScanner();
scanner.init().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});

process.on("SIGINT", () => {
  console.log("\nBot dihentikan.");
  process.exit(0);
});
