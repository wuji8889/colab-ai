#!/usr/bin/env node
// 趋势工作台 → 企业微信智能机器人：方向变化轮询推送
//
// 原理（和工作台自选监测同一套算法，不是我自己编的方向）：
//   1. 每轮从工作台本机服务 http://127.0.0.1:端口/api/candles 拉 K 线
//      （工作台开着的时候这个服务才在，关了就拉不到，轮询就空等）
//   2. 用工作台官方源码里的 analyze() + buildForecast() 算方向
//      （vendor/ 里那 15 个 .ts 文件，安装时从官方仓库 v2.0.0 直接下载，
//       和电脑上装的工作台是同一个版本；Node 24 自带 TypeScript 类型擦除，
//       不用装 npm、不用编译）
//   3. 方向 forecast.direction 只有 long（偏多）/ short（偏空）/ neutral（中性）
//      三种：多方占比 >=60% 为偏多，空方占比 >=60% 为偏空，其余为中性。
//      和上一轮比，变了才调 wecom_aibot_send.py 推一次；没变不推。
//   4. 只推方向变化，不下单、不交易。工作台公开版没有自动交易，这里也不做。
//
// 运行方式：用工作台自带的 Node（不要装系统 Node）：
//   .\trend-watch-push.ps1
// 只测一轮、不推送、不写状态：
//   .\trend-watch-push.ps1 -TestRound
//
// 配置文件：同目录 trend-watch-push.json（标的、周期、轮询间隔、端口都在里面改）
// 状态文件：同目录 trend-watch-push-state.json（上次推过的方向，删掉就重新记基线）
// 日志文件：同目录 trend-watch-push.log
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync, appendFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { analyze } from './vendor/chan.ts';
import { availableForecastCandles, buildForecast, marketSnapshotCutoff } from './vendor/forecast.ts';
import { deriveHigherFromPrimary } from './vendor/higher-from-primary.ts';
import { higherInterval } from './vendor/timeframe-context.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const CONFIG_PATH = join(HERE, 'trend-watch-push.json');
const STATE_PATH = join(HERE, 'trend-watch-push-state.json');
const LOG_PATH = join(HERE, 'trend-watch-push.log');

const DIR_LABEL = { long: '偏多', short: '偏空', neutral: '中性' };
const INTERVAL_LABEL = { '1m': '1分钟', '5m': '5分钟', '15m': '15分钟', '30m': '30分钟', '1h': '1小时', '4h': '4小时', '1d': '日线', '1w': '周线', '1M': '月线' };

function expand(p) {
  return p.replace(/%USERPROFILE%/gi, process.env.USERPROFILE || process.env.HOME || '');
}
function loadJson(path, fallback) {
  try { return JSON.parse(readFileSync(path, 'utf-8')); } catch { return fallback; }
}
function log(msg) {
  const line = `[${new Date().toLocaleString('zh-CN', { hour12: false })}] ${msg}`;
  console.log(line);
  try {
    if (existsSync(LOG_PATH) && statSync(LOG_PATH).size > 512 * 1024) {
      const tail = readFileSync(LOG_PATH, 'utf-8').slice(-128 * 1024);
      writeFileSync(LOG_PATH, tail, 'utf-8');
    }
    appendFileSync(LOG_PATH, line + '\n', 'utf-8');
  } catch { /* 日志写失败不影响推送 */ }
}
function displaySymbol(market, symbol) {
  if (market === 'crypto' && symbol.endsWith('USDT')) return symbol.slice(0, -4) + '/USDT';
  return symbol;
}
function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

async function fetchJson(url, timeoutMs = 20000) {
  const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

async function checkOne(cfg, symbol, state, testRound) {
  const key = `${symbol.market}:${symbol.symbol}:${cfg.interval}`;
  const base = `http://127.0.0.1:${cfg.workbenchPort}`;
  const url = `${base}/api/candles?market=${symbol.market}&symbol=${encodeURIComponent(symbol.symbol)}&interval=${cfg.interval}&limit=800`;
  let data;
  try {
    data = await fetchJson(url);
  } catch (e) {
    log(`${displaySymbol(symbol.market, symbol.symbol)} 拉 K 线失败：${e.message}，本轮跳过`);
    return;
  }
  if (!data || !Array.isArray(data.candles) || !data.candles.length || !data.instrument || !data.source || !data.asOf) {
    log(`${displaySymbol(symbol.market, symbol.symbol)} K 线数据格式不对（缺 candles/source/asOf），本轮跳过`);
    return;
  }
  const at = Date.now();
  const asOf = marketSnapshotCutoff(data.asOf, at);
  const context = { market: data.instrument.market, symbol: data.instrument.symbol, interval: cfg.interval, source: data.source, adjustment: data.adjustment || '' };
  const snapshot = { ...data, candles: availableForecastCandles(data.candles, context, asOf) };
  if (!snapshot.candles.length) {
    log(`${displaySymbol(symbol.market, symbol.symbol)} 没有可用 K 线，本轮跳过`);
    return;
  }
  let analysis, forecast;
  try {
    const higher = higherInterval(context.market, cfg.interval);
    const derived = deriveHigherFromPrimary(snapshot);
    analysis = analyze(snapshot.candles, {
      penMode: 'new', skipCalibration: true, skipTradePlans: true,
      context: { ...context, higher: derived ? { interval: higher, status: 'ready', data: derived } : { interval: higher, status: higher ? 'error' : 'none' } },
    });
    forecast = buildForecast(snapshot.candles, analysis, { ...context, asOf });
  } catch (e) {
    log(`${displaySymbol(symbol.market, symbol.symbol)} 算方向失败：${e.message}，本轮跳过`);
    return;
  }
  if (forecast.status !== 'ready') {
    log(`${displaySymbol(symbol.market, symbol.symbol)} 方向未就绪（${forecast.reasonCodes?.join(',') || '历史/结构不足'}），跳过`);
    return;
  }
  const direction = forecast.direction; // long | short | neutral
  const price = forecast.lastClosedPrice ?? snapshot.candles.at(-1)?.close;
  const biasLong = Math.round(analysis.bias?.long ?? 50);
  const prev = state[key];
  const label = `${INTERVAL_LABEL[cfg.interval] || cfg.interval}方向变化 · 多方 ${biasLong}%`;
  if (testRound) {
    log(`[试跑] ${displaySymbol(symbol.market, symbol.symbol)} 方向=${DIR_LABEL[direction]} 现价=${price}（不推送、不记状态）`);
    return;
  }
  if (!prev) {
    state[key] = { direction, price, biasLong, at: new Date().toISOString() };
    log(`${displaySymbol(symbol.market, symbol.symbol)} 首次记录基线：${DIR_LABEL[direction]} 现价=${price}，只记基线不推`);
    return;
  }
  if (prev.direction === direction) return; // 没变，不推
  const oldLabel = DIR_LABEL[prev.direction] || prev.direction;
  const newLabel = DIR_LABEL[direction];
  const sendDir = dirname(expand(cfg.sendScript));
  const result = spawnSync(expand(cfg.python), [
    expand(cfg.sendScript), '--symbol', displaySymbol(symbol.market, symbol.symbol),
    '--old', oldLabel, '--new', newLabel, '--price', String(price ?? ''), '--note', label,
  ], { cwd: sendDir, encoding: 'utf-8', timeout: 60000 });
  const out = ((result.stdout || '') + (result.stderr || '')).trim();
  if (result.status === 0) {
    state[key] = { direction, price, biasLong, at: new Date().toISOString() };
    log(`${displaySymbol(symbol.market, symbol.symbol)} 方向变了：${oldLabel} → ${newLabel} 现价=${price}，已推。${out ? '（' + out.split('\n').at(-1) + '）' : ''}`);
  } else {
    log(`${displaySymbol(symbol.market, symbol.symbol)} 方向变了：${oldLabel} → ${newLabel}，但推送失败（下轮再试，不改状态）。${out ? '原因：' + out.split('\n').at(-1) : ''}`);
  }
}

async function main() {
  const testRound = process.argv.includes('--test-round') || process.argv.includes('-TestRound');
  const cfg = loadJson(CONFIG_PATH, null);
  if (!cfg || !Array.isArray(cfg.symbols) || !cfg.symbols.length) {
    console.log('配置文件不对：同目录 trend-watch-push.json 里 symbols 为空。先按 README 配好再跑。');
    process.exit(2);
  }
  cfg.workbenchPort = cfg.workbenchPort || 43127;
  cfg.pollSeconds = Math.max(60, cfg.pollSeconds || 90);
  const base = `http://127.0.0.1:${cfg.workbenchPort}`;
  const state = testRound ? {} : loadJson(STATE_PATH, {});
  log(`启动：盯 ${cfg.symbols.length} 个标的，周期 ${cfg.interval}，每轮至少 ${cfg.pollSeconds} 秒，工作台服务 ${base}。只推方向变化，不交易。`);
  let lastHealthLog = 0;
  for (;;) {
    let healthy = false;
    try {
      const h = await fetchJson(`${base}/health`, 5000);
      healthy = h && h.app === 'trend-workbench';
    } catch { healthy = false; }
    if (!healthy) {
      const now = Date.now();
      if (now - lastHealthLog > 10 * 60 * 1000) {
        log('工作台本机服务没响应（可能工作台关了）。等它开着再推，轮询继续等。');
        lastHealthLog = now;
      }
      await sleep(30000);
      continue;
    }
    for (const symbol of cfg.symbols) await checkOne(cfg, symbol, state, testRound);
    if (!testRound) {
      try { writeFileSync(STATE_PATH, JSON.stringify(state, null, 2), 'utf-8'); } catch {}
    }
    if (testRound) { log('试跑结束（没推送、没记状态）。要正式跑就去掉 --test-round 再启动。'); return; }
    await sleep(cfg.pollSeconds * 1000);
  }
}

main().catch((e) => { console.log('轮询出错退出了：' + (e?.message || e)); process.exit(1); });
