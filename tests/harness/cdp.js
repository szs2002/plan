'use strict';
/**
 * 浏览器（真实 Chromium）测试支撑：静态服务器 + 最小 CDP 客户端 + 视口模拟。
 * 不依赖 puppeteer/playwright，仅用 Node 22 内置的 WebSocket 与 http。
 */
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  '/opt/google/chrome/chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium'
].filter(Boolean);

function findChrome() {
  return CHROME_CANDIDATES.find((p) => {
    try { return fs.statSync(p).isFile(); } catch (err) { return false; }
  }) || null;
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json',
  '.json': 'application/json; charset=utf-8',
  '.wav': 'audio/wav',
  '.png': 'image/png'
};

/** 生成 8 秒 440Hz 单声道 WAV（用于音乐播放连续性验证，不落盘到仓库） */
function makeWav(seconds = 8, freq = 440, rate = 8000) {
  const samples = seconds * rate;
  const data = Buffer.alloc(samples * 2);
  for (let i = 0; i < samples; i++) {
    const v = Math.round(Math.sin((2 * Math.PI * freq * i) / rate) * 0.3 * 32767);
    data.writeInt16LE(v, i * 2);
  }
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(rate, 24);
  header.writeUInt32LE(rate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(data.length, 40);
  return Buffer.concat([header, data]);
}

function startServer(rootDir) {
  const wav = makeWav();
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    let pathname = decodeURIComponent(url.pathname);
    if (pathname === '/') pathname = '/index.html';
    if (pathname === '/test-tone.wav') {
      res.writeHead(200, { 'Content-Type': 'audio/wav', 'Content-Length': wav.length });
      res.end(wav);
      return;
    }
    const filePath = path.join(rootDir, pathname);
    if (!filePath.startsWith(rootDir)) {
      res.writeHead(403); res.end('forbidden'); return;
    }
    fs.readFile(filePath, (err, buf) => {
      if (err) { res.writeHead(404); res.end('not found'); return; }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream' });
      res.end(buf);
    });
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

class CDP {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    this.listeners = [];
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(`${msg.error.message} (${msg.error.code})`));
        else resolve(msg.result);
        return;
      }
      this.listeners.forEach((fn) => fn(msg));
    });
  }

  static connect(url) {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(url);
      const timer = setTimeout(() => reject(new Error('CDP WebSocket 连接超时')), 15000);
      ws.addEventListener('open', () => {
        clearTimeout(timer);
        resolve(new CDP(ws));
      });
      ws.addEventListener('error', () => {
        clearTimeout(timer);
        reject(new Error('CDP WebSocket 连接失败'));
      });
    });
  }

  send(method, params = {}, sessionId) {
    const id = ++this.id;
    const payload = { id, method, params };
    if (sessionId) payload.sessionId = sessionId;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify(payload));
      setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id);
          reject(new Error(`CDP 超时: ${method}`));
        }
      }, 20000);
    });
  }

  on(fn) { this.listeners.push(fn); }

  waitFor(method, sessionId, timeout = 20000) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`等待事件超时: ${method}`)), timeout);
      const handler = (msg) => {
        if (msg.method === method && (!sessionId || msg.sessionId === sessionId)) {
          clearTimeout(timer);
          this.listeners = this.listeners.filter((f) => f !== handler);
          resolve(msg.params);
        }
      };
      this.on(handler);
    });
  }

  close() {
    try { this.ws.close(); } catch (err) { /* ignore */ }
  }
}

async function launchChrome(extraArgs = []) {
  const bin = findChrome();
  if (!bin) throw new Error('未找到可用的 Chromium/Chrome 可执行文件');
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'p1-chrome-'));
  const args = [
    '--headless=new',
    '--no-sandbox',
    '--disable-setuid-sandbox',
    '--disable-gpu',
    '--disable-dev-shm-usage',
    '--mute-audio',
    '--autoplay-policy=no-user-gesture-required',
    '--no-first-run',
    '--disable-extensions',
    '--hide-scrollbars',
    `--user-data-dir=${userDataDir}`,
    '--remote-debugging-port=0',
    'about:blank'
  ].concat(extraArgs);

  const proc = spawn(bin, args, { stdio: ['ignore', 'pipe', 'pipe'] });
  let stderr = '';
  const wsUrl = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Chromium 启动超时: ${stderr.slice(-800)}`)), 30000);
    const onData = (buf) => {
      stderr += buf.toString();
      const m = stderr.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (m) {
        clearTimeout(timer);
        resolve(m[1]);
      }
    };
    proc.stderr.on('data', onData);
    proc.stdout.on('data', onData);
    proc.on('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`Chromium 提前退出（code=${code}）: ${stderr.slice(-800)}`));
    });
  });

  return {
    proc,
    wsUrl,
    async close() {
      try { proc.kill('SIGKILL'); } catch (err) { /* ignore */ }
      try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch (err) { /* ignore */ }
    }
  };
}

/** 打开页面会话，返回 { sessionId, targetId, goto, eval, setViewport, close } */
async function openPage(cdp, url) {
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  await cdp.send('Page.enable', {}, sessionId);
  await cdp.send('Runtime.enable', {}, sessionId);
  await cdp.send('Log.enable', {}, sessionId).catch(() => {});

  const pageErrors = [];
  cdp.on((msg) => {
    if (msg.sessionId !== sessionId) return;
    if (msg.method === 'Runtime.exceptionThrown') {
      const d = msg.params.exceptionDetails;
      pageErrors.push(d.exception ? (d.exception.description || d.text) : d.text);
    }
    if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
      pageErrors.push(msg.params.args.map((a) => a.value || a.description || '').join(' '));
    }
  });

  async function evaluate(expression) {
    const result = await cdp.send('Runtime.evaluate', {
      expression: `(function(){ ${expression} })()`,
      returnByValue: true,
      awaitPromise: true
    }, sessionId);
    if (result.exceptionDetails) {
      const d = result.exceptionDetails;
      throw new Error(`页面脚本异常: ${d.exception ? d.exception.description : d.text}`);
    }
    return result.result.value;
  }

  async function setViewport(width, height, mobile = false) {
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width, height, deviceScaleFactor: 1, mobile
    }, sessionId);
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: mobile }, sessionId).catch(() => {});
  }

  async function goto(target, timeout = 20000) {
    const loaded = cdp.waitFor('Page.loadEventFired', sessionId, timeout);
    await cdp.send('Page.navigate', { url: target }, sessionId);
    await loaded;
  }

  async function waitForFunction(expression, timeout = 15000, interval = 120) {
    const start = Date.now();
    for (;;) {
      const ok = await evaluate(`return !!(${expression});`);
      if (ok) return true;
      if (Date.now() - start > timeout) throw new Error(`等待条件超时: ${expression}`);
      await new Promise((r) => setTimeout(r, interval));
    }
  }

  return {
    sessionId,
    targetId,
    pageErrors,
    evaluate,
    setViewport,
    goto,
    waitForFunction,
    close() {
      return cdp.send('Target.closeTarget', { targetId }).catch(() => {});
    }
  };
}

module.exports = {
  CDP,
  findChrome,
  startServer,
  launchChrome,
  openPage
};
