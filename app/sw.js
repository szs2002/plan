'use strict';

const CACHE = 'zsb-planner-v22';
const ASSETS = [
  './', './index.html', './helper.js', './manifest.webmanifest', './icon.svg',
  './icon-192.png', './icon-512.png', './icon-maskable-512.png', './apple-touch-icon.png'
];

// 离线兜底页：缓存与网络都不可用时返回，避免白屏
const OFFLINE_HTML = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>离线模式 · 学习自律计划</title>
<style>
  :root{color-scheme:light dark}
  body{margin:0;min-height:100vh;display:grid;place-items:center;background:#eef2fb;color:#1a2233;
    font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;padding:24px}
  .box{max-width:420px;text-align:center;background:#fff;border:1px solid #e5e9f5;border-radius:18px;
    padding:28px 22px;box-shadow:0 12px 32px rgba(33,53,120,.08)}
  .icon{font-size:34px}
  h1{font-size:18px;margin:10px 0 8px}
  p{margin:6px 0;font-size:13px;line-height:1.6;color:#6b7590}
  button{margin-top:14px;min-height:44px;padding:0 18px;border-radius:12px;border:0;color:#fff;font-size:13px;
    font-weight:600;background:linear-gradient(135deg,#4f6ef7,#7c5cff);cursor:pointer}
</style></head>
<body><div class="box">
  <div class="icon">📴</div>
  <h1>当前处于离线状态</h1>
  <p>应用资源还没有缓存完成，暂时无法打开主页面。</p>
  <p>联网后刷新一次，之后即可离线使用，数据始终保存在本机。</p>
  <button onclick="location.reload()">重试</button>
</div></body></html>`;

self.addEventListener('install', (event) => {
  // 不再自动 skipWaiting：等页面收到用户确认后发消息再接管，避免静默换版
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(ASSETS))
      .catch(() => {})
  );
});

self.addEventListener('message', (event) => {
  const data = event.data || {};
  if (data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  const isPage = req.mode === 'navigate' || /\.html?$/i.test(url.pathname) || url.pathname.endsWith('/');
  if (isPage) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((cache) => cache.put(req, copy)).catch(() => {});
          return res;
        })
        .catch(() => caches.match(req)
          .then((hit) => hit || caches.match('./index.html'))
          .then((hit) => hit || new Response(OFFLINE_HTML, {
            status: 200,
            headers: { 'Content-Type': 'text/html; charset=utf-8' }
          })))
    );
    return;
  }

  event.respondWith(
    caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      const copy = res.clone();
      caches.open(CACHE).then((cache) => cache.put(req, copy)).catch(() => {});
      return res;
    }))
  );
});
