'use strict';
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { CDP, startServer, launchChrome, openPage, findChrome } = require('../harness/cdp');

const APP_DIR = process.env.PLAN_APP_DIR || path.resolve(__dirname, '..', '..', 'app');
const SKIP = !findChrome();

test.describe('P1-08 切换视图不中断音乐播放（真实 Chromium + 真实音频）', { skip: SKIP ? '未找到 Chromium，跳过音乐播放实测' : false }, () => {
  let server;
  let chrome;
  let base;

  test.before(async () => {
    const s = await startServer(APP_DIR);
    server = s.server;
    base = `http://127.0.0.1:${s.port}/`;
    chrome = await launchChrome();
  });

  test.after(() => {
    if (chrome) chrome.close();
    if (server) server.close();
  });

  test.it('播放中依次切换五个视图：音频不暂停、进度持续推进', async () => {
    const client = await CDP.connect(chrome.wsUrl);
    const page = await openPage(client, 'about:blank');
    try {
      await page.setViewport(1440, 900, false);
      await page.goto(base);
      const seed = {
        music: {
          tracks: [{ id: 'mt1', title: '测试音轨', url: `${base}test-tone.wav` }],
          volume: 0.5
        }
      };
      await page.evaluate(`localStorage.setItem('zsb-planner-v1', ${JSON.stringify(JSON.stringify(seed))}); return true;`);
      await page.goto(base);
      await page.waitForFunction("!!document.getElementById('mwAudio')");

      // 进入工具视图并准备探针
      const ready = await page.evaluate(`
        document.querySelector('#appNav [data-view="tools"]').click();
        const audio = document.getElementById('mwAudio');
        window.__probe = { pauses: 0, plays: 0, ended: 0, errors: 0, tags: [] };
        audio.addEventListener('pause', () => window.__probe.pauses++);
        audio.addEventListener('play', () => window.__probe.plays++);
        audio.addEventListener('ended', () => window.__probe.ended++);
        audio.addEventListener('error', () => window.__probe.errors++);
        window.__audioRef = audio;
        return {
          trackCount: document.querySelectorAll('#mwList li.mw-item').length,
          trackTitle: document.querySelector('#mwList li.mw-item .mw-item-title').textContent,
          src: audio.getAttribute('src')
        };
      `);
      assert.strictEqual(ready.trackCount, 1, '歌单应加载到 1 首测试音轨');
      assert.strictEqual(ready.trackTitle, '测试音轨');

      // 点击播放
      await page.evaluate(`document.getElementById('mwPlay').click(); return true;`);
      await page.waitForFunction("(!document.getElementById('mwAudio').paused) && document.getElementById('mwAudio').currentTime > 0.2", 12000);

      const t0 = await page.evaluate(`
        const a = document.getElementById('mwAudio');
        return { time: a.currentTime, paused: a.paused, src: a.currentSrc || a.src, label: document.getElementById('mwPlay').getAttribute('aria-label') };
      `);
      assert.strictEqual(t0.paused, false, '应处于播放状态');
      assert.match(t0.label, /暂停/, '播放按钮应显示暂停图标含义');

      // 依次切换视图，每次切换后记录音频状态
      const trace = [];
      for (const view of ['plan', 'focus', 'knowledge', 'review', 'tools', 'plan']) {
        const snapshot = await page.evaluate(`
          document.querySelector('#appNav [data-view="${view}"]').click();
          const a = document.getElementById('mwAudio');
          return {
            view: '${view}',
            active: document.getElementById('workspace').dataset.activeView,
            paused: a.paused,
            time: a.currentTime,
            sameElement: a === window.__audioRef,
            pauses: window.__probe.pauses,
            plays: window.__probe.plays,
            errors: window.__probe.errors
          };
        `);
        trace.push(snapshot);
        assert.strictEqual(snapshot.active, view);
        assert.strictEqual(snapshot.paused, false, `切到 ${view} 视图后音频被暂停`);
        assert.strictEqual(snapshot.sameElement, true, `切到 ${view} 视图后音频元素被替换`);
        assert.strictEqual(snapshot.pauses, 0, `切到 ${view} 视图时触发了 pause 事件`);
        assert.strictEqual(snapshot.errors, 0, `切到 ${view} 视图时音频报错`);
        await new Promise((r) => setTimeout(r, 300));
      }

      const t1 = await page.evaluate(`
        const a = document.getElementById('mwAudio');
        return {
          time: a.currentTime,
          paused: a.paused,
          pauses: window.__probe.pauses,
          plays: window.__probe.plays,
          ended: window.__probe.ended,
          errors: window.__probe.errors,
          src: a.currentSrc || a.src
        };
      `);
      assert.strictEqual(t1.paused, false);
      assert.ok(t1.time > t0.time + 0.8, `播放进度应持续推进: ${t0.time} -> ${t1.time}`);
      assert.strictEqual(t1.pauses, 0, '整个切视图过程中不应出现 pause');
      assert.strictEqual(t1.ended, 0);
      assert.strictEqual(t1.errors, 0);
      assert.strictEqual(t1.src, t0.src, '播放源不应被切换');
      assert.strictEqual(t1.plays, 1, '不应重复触发 play');

      // 对照：手动暂停应能正常触发 pause（证明探针有效）
      await page.evaluate(`document.getElementById('mwPlay').click(); return true;`);
      await new Promise((r) => setTimeout(r, 400));
      const t2 = await page.evaluate(`
        const a = document.getElementById('mwAudio');
        return { paused: a.paused, pauses: window.__probe.pauses, label: document.getElementById('mwPlay').getAttribute('aria-label') };
      `);
      assert.strictEqual(t2.paused, true, '手动点击应能暂停');
      assert.ok(t2.pauses >= 1, '探针应记录到 pause 事件');
      assert.match(t2.label, /播放/);

      assert.deepStrictEqual(page.pageErrors, [], '页面不应有运行时报错');
      console.log(`[证据] 视图切换轨迹: ${JSON.stringify(trace)}`);
      console.log(`[证据] 播放进度: ${t0.time.toFixed(2)}s → ${t1.time.toFixed(2)}s`);
    } finally {
      await page.close();
      client.close();
    }
  });

  test.it('播放中切换视图后返回工具页：播放按钮状态与进度仍同步', async () => {
    const client = await CDP.connect(chrome.wsUrl);
    const page = await openPage(client, 'about:blank');
    try {
      await page.setViewport(390, 844, true);
      await page.goto(base);
      const seed = {
        music: {
          tracks: [{ id: 'mt1', title: '测试音轨', url: `${base}test-tone.wav` }],
          volume: 0.5
        }
      };
      await page.evaluate(`localStorage.setItem('zsb-planner-v1', ${JSON.stringify(JSON.stringify(seed))}); return true;`);
      await page.goto(base);
      await page.waitForFunction("document.querySelectorAll('#mwList li.mw-item').length === 1");
      const hasTrack = await page.evaluate(`return document.querySelectorAll('#mwList li.mw-item').length;`);
      assert.strictEqual(hasTrack, 1, '手机视口下歌单应加载到测试音轨');

      await page.evaluate(`document.querySelector('#appNav [data-view="tools"]').click(); document.getElementById('mwPlay').click(); return true;`);
      await page.waitForFunction("(!document.getElementById('mwAudio').paused) && document.getElementById('mwAudio').currentTime > 0.2", 12000);

      await page.evaluate(`document.querySelector('#appNav [data-view="review"]').click(); return true;`);
      await new Promise((r) => setTimeout(r, 400));
      const back = await page.evaluate(`
        document.querySelector('#appNav [data-view="tools"]').click();
        const a = document.getElementById('mwAudio');
        return {
          paused: a.paused,
          label: document.getElementById('mwPlay').getAttribute('aria-label'),
          cardPlaying: document.getElementById('musicCard').classList.contains('playing'),
          seek: Number(document.getElementById('mwSeek').value)
        };
      `);
      assert.strictEqual(back.paused, false, '手机视口下切视图也不应中断播放');
      assert.match(back.label, /暂停/);
      assert.strictEqual(back.cardPlaying, true, '音乐卡片应保持播放态样式');
      assert.ok(back.seek >= 0, '进度条应可用');

      await page.evaluate(`document.getElementById('mwPlay').click(); return true;`);
    } finally {
      await page.close();
      client.close();
    }
  });
});
