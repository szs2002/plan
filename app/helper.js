#!/usr/bin/env node
'use strict';

/**
 * 音乐遥控助手（网易云音乐 / 汽水音乐等 PC 版）
 * 在电脑上运行：node helper.js
 * 网页通过 http://127.0.0.1:8765 发送播放/暂停等系统媒体键。
 * 仅监听本机回环地址，不对外网开放。
 */

const http = require('http');
const { execFile } = require('child_process');

const HOST = '127.0.0.1';
const PORT = Number(process.env.HELPER_PORT) || 8765;
const DRY_RUN = process.env.HELPER_DRY_RUN === '1';
const ACTIONS = ['playpause', 'next', 'prev', 'volup', 'voldown'];

// 允许的网页来源：线上地址、本地调试地址，可用 ALLOW_ORIGIN 追加（逗号分隔）
const ALLOWED_ORIGINS = new Set([
  'https://37mib0voaeo9z70bo1g.traesite.cn',
  'http://localhost:8000',
  'http://127.0.0.1:8000',
  'http://localhost:5500',
  'http://127.0.0.1:5500'
]);
if (process.env.ALLOW_ORIGIN) {
  process.env.ALLOW_ORIGIN.split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .forEach((o) => ALLOWED_ORIGINS.add(o));
}

function originAllowed(origin) {
  if (!origin) return true;
  if (ALLOWED_ORIGINS.has(origin)) return true;
  try {
    const u = new URL(origin);
    return (u.hostname === 'localhost' || u.hostname === '127.0.0.1') &&
      (u.protocol === 'http:' || u.protocol === 'https:');
  } catch (err) {
    return false;
  }
}

function setCors(req, res) {
  const origin = req.headers.origin;
  if (origin && originAllowed(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Allow-Private-Network', 'true');
}

function json(res, status, payload) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(payload));
}

function run(cmd, args) {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { timeout: 6000, windowsHide: true }, (err, stdout, stderr) => {
      if (err) {
        reject(new Error(String(stderr || err.message).trim()));
        return;
      }
      resolve(stdout);
    });
  });
}

const VK = {
  playpause: 0xB3,
  next: 0xB0,
  prev: 0xB1,
  volup: 0xAF,
  voldown: 0xAE
};

function pressWindows(action) {
  const ps = [
    "$sig='[DllImport(\"user32.dll\")] public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);';",
    "$k=Add-Type -MemberDefinition $sig -Name 'MediaKey' -Namespace 'Win32' -PassThru;",
    `$k::keybd_event(${VK[action]},0,0,[UIntPtr]::Zero); Start-Sleep -Milliseconds 40; $k::keybd_event(${VK[action]},0,2,[UIntPtr]::Zero);`
  ].join(' ');
  return run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps]);
}

function pressLinux(action) {
  const xmap = {
    playpause: 'XF86AudioPlay',
    next: 'XF86AudioNext',
    prev: 'XF86AudioPrev',
    volup: 'XF86AudioRaiseVolume',
    voldown: 'XF86AudioLowerVolume'
  };
  return run('xdotool', ['key', xmap[action]]).catch(() => {
    const pmap = { playpause: 'play-pause', next: 'next', prev: 'previous' };
    if (!pmap[action]) throw new Error('调节音量需要安装 xdotool');
    return run('playerctl', [pmap[action]]);
  });
}

function pressMac() {
  return Promise.reject(new Error('macOS 暂不支持媒体键注入，请使用蓝牙耳机按键或 Windows 版'));
}

async function press(action) {
  if (!ACTIONS.includes(action)) throw new Error('不支持的操作');
  if (DRY_RUN) {
    console.log('[dry-run] 收到指令：' + action);
    return;
  }
  if (process.platform === 'win32') return pressWindows(action);
  if (process.platform === 'linux') return pressLinux(action);
  if (process.platform === 'darwin') return pressMac(action);
  throw new Error('不支持的操作系统：' + process.platform);
}

const server = http.createServer((req, res) => {
  setCors(req, res);
  const origin = req.headers.origin;
  if (origin && !originAllowed(origin)) {
    json(res, 403, { ok: false, error: 'origin not allowed' });
    return;
  }
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  const url = new URL(req.url || '/', `http://${HOST}`);
  if (req.method === 'GET' && url.pathname === '/status') {
    json(res, 200, { ok: true, platform: process.platform, dryRun: DRY_RUN });
    return;
  }

  if (req.method === 'POST' && url.pathname === '/cmd') {
    let body = '';
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > 4096) {
        req.destroy();
        return;
      }
      body += chunk;
    });
    req.on('end', async () => {
      let action = '';
      try {
        action = String(JSON.parse(body || '{}').action || '').trim();
      } catch (err) { /* 交给下面校验 */ }
      if (!ACTIONS.includes(action)) {
        json(res, 400, { ok: false, error: 'unknown action' });
        return;
      }
      try {
        await press(action);
        console.log(new Date().toLocaleTimeString(), '已执行：' + action);
        json(res, 200, { ok: true, action });
      } catch (err) {
        console.error('执行失败：' + (err.message || err));
        json(res, 500, { ok: false, error: String(err.message || err) });
      }
    });
    return;
  }

  if (req.method === 'GET' && url.pathname === '/') {
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('音乐遥控助手运行中。网页端点击“检测连接”即可。');
    return;
  }

  json(res, 404, { ok: false, error: 'not found' });
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`端口 ${PORT} 已被占用，可能助手已经在运行。`);
  } else {
    console.error('启动失败：' + err.message);
  }
  process.exit(1);
});

server.listen(PORT, HOST, () => {
  console.log('');
  console.log('  音乐遥控助手已启动');
  console.log(`  地址：http://${HOST}:${PORT}`);
  console.log('  平台：' + process.platform + (DRY_RUN ? '（测试模式，不发送按键）' : ''));
  console.log('');
  console.log('  保持此窗口开启，回到网页点“检测连接”。');
  console.log('  按 Ctrl+C 退出。');
  console.log('');
});
