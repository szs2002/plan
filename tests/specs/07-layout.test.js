'use strict';
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { CDP, startServer, launchChrome, openPage, findChrome } = require('../harness/cdp');

const APP_DIR = process.env.PLAN_APP_DIR || path.resolve(__dirname, '..', '..', 'app');
const SKIP = !findChrome();

const VIEWPORTS = [
  { name: '桌面 1440×900', width: 1440, height: 900, tier: 'desktop' },
  { name: 'iPad 横屏 1024×768', width: 1024, height: 768, tier: 'ipad-landscape' },
  { name: 'iPad 竖屏 768×1024', width: 768, height: 1024, tier: 'ipad-portrait' },
  { name: '手机 390×844', width: 390, height: 844, tier: 'phone' }
];

const SEED = {
  tasks: {
    '2026-12-18': [
      { id: 'lay1', title: '布局回归任务：英语阅读', subject: '英语', priority: 'medium', estMin: 30, done: false, subtasks: [{ id: 'ls1', title: '子任务示例', done: false }] },
      { id: 'lay2', title: '布局回归任务：数学刷题', subject: '数学', priority: 'high', estMin: 45, done: true }
    ]
  },
  habits: [{ id: 'lh1', title: '晨读', target: 7, records: { '2026-12-18': true } }]
};

const MEASURE = `
  const nav = document.getElementById('appNav');
  const navCS = getComputedStyle(nav);
  const navRect = nav.getBoundingClientRect();
  const items = Array.from(document.querySelectorAll('#appNav .nav-item'));
  const itemRects = items.map((el) => {
    const r = el.getBoundingClientRect();
    return { text: el.textContent.trim().slice(0, 4), left: Math.round(r.left), top: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height) };
  });
  const cards = Array.from(document.querySelectorAll('.card')).filter((el) => el.offsetParent !== null);
  const cardRects = cards.slice(0, 4).map((el) => {
    const r = el.getBoundingClientRect();
    return { cls: el.className.split(' ')[0], width: Math.round(r.width), left: Math.round(r.left), right: Math.round(r.right) };
  });
  const overflow = Array.from(document.querySelectorAll('body *')).filter((el) => {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.right > window.innerWidth + 1;
  }).slice(0, 6).map((el) => el.tagName.toLowerCase() + '.' + String(el.className).split(' ')[0]);
  const listItems = Array.from(document.querySelectorAll('#taskList li.task')).map((el) => {
    const r = el.getBoundingClientRect();
    return { right: Math.round(r.right), width: Math.round(r.width) };
  });
  return {
    vw: window.innerWidth,
    vh: window.innerHeight,
    docScrollWidth: document.documentElement.scrollWidth,
    bodyScrollWidth: document.body.scrollWidth,
    nav: {
      position: navCS.position,
      display: navCS.display,
      flexDirection: navCS.flexDirection,
      gridColumns: navCS.gridTemplateColumns,
      rect: { left: Math.round(navRect.left), top: Math.round(navRect.top), width: Math.round(navRect.width), bottom: Math.round(navRect.bottom) }
    },
    itemCount: items.length,
    itemRects,
    mainColumns: getComputedStyle(document.getElementById('workspace')).gridTemplateColumns,
    cardRects,
    overflow,
    listItems,
    activeView: document.getElementById('workspace').dataset.activeView,
    visiblePanels: Array.from(document.querySelectorAll('[data-view-panel]')).filter((el) => !el.hidden).length
  };
`;

test.describe('P1-07 多端布局回归（真实 Chromium 渲染）', { skip: SKIP ? '未找到 Chromium，跳过浏览器布局测试' : false }, () => {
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

  for (const vp of VIEWPORTS) {
    test.it(`${vp.name}：导航形态正确、无横向溢出、任务区可见且视图可切换`, async () => {
      const client = await CDP.connect(chrome.wsUrl);
      const page = await openPage(client, 'about:blank');
      try {
        await page.setViewport(vp.width, vp.height, vp.width < 600);
        await page.goto(base);
        await page.evaluate(`localStorage.setItem('zsb-planner-v1', ${JSON.stringify(JSON.stringify(SEED))}); return true;`);
        await page.goto(base);
        await page.waitForFunction("document.querySelectorAll('#taskList li.task').length === 2");

        const m = await page.evaluate(MEASURE);

        // 无横向滚动
        assert.ok(m.docScrollWidth <= m.vw + 1, `document 宽度 ${m.docScrollWidth} 超出视口 ${m.vw}`);
        assert.ok(m.bodyScrollWidth <= m.vw + 1, `body 宽度 ${m.bodyScrollWidth} 超出视口 ${m.vw}`);
        assert.deepStrictEqual(m.overflow, [], `存在超出视口右边界的元素: ${m.overflow.join(', ')}`);

        // 五区导航齐全
        assert.strictEqual(m.itemCount, 5, '应有五个导航项');

        // 各断点形态
        if (vp.tier === 'desktop') {
          assert.strictEqual(m.nav.position, 'sticky');
          assert.strictEqual(m.nav.flexDirection, 'column');
          assert.ok(m.nav.rect.width >= 170 && m.nav.rect.width <= 200, `侧栏宽度异常: ${m.nav.rect.width}`);
          assert.strictEqual(m.mainColumns.split(' ').length, 2, '桌面主区应为两栏');
        }
        if (vp.tier === 'ipad-landscape') {
          assert.strictEqual(m.nav.position, 'sticky');
          assert.strictEqual(m.nav.flexDirection, 'column');
          assert.ok(m.nav.rect.width >= 150 && m.nav.rect.width <= 180, `iPad 横屏侧栏宽度异常: ${m.nav.rect.width}`);
          assert.strictEqual(m.mainColumns.split(' ').length, 1, 'iPad 横屏主区应收为一栏');
        }
        if (vp.tier === 'ipad-portrait') {
          assert.strictEqual(m.nav.position, 'static', 'iPad 竖屏导航应回到文档流顶部');
          assert.strictEqual(m.nav.flexDirection, 'row');
          assert.ok(m.nav.rect.width > vp.width * 0.8, `顶部导航宽度应接近视口: ${m.nav.rect.width}`);
          assert.ok(m.itemRects.every((r) => r.top === m.itemRects[0].top), '导航项应在同一行');
        }
        if (vp.tier === 'phone') {
          assert.strictEqual(m.nav.position, 'fixed', '手机导航应为底部固定');
          assert.ok(m.nav.rect.bottom >= vp.height - 2, `底部导航未贴底: ${m.nav.rect.bottom} / ${vp.height}`);
          assert.strictEqual(m.nav.display, 'grid');
          assert.strictEqual(m.nav.gridColumns.split(' ').length, 5, '手机导航应为五等分');
          assert.ok(m.itemRects.every((r) => r.height >= 44), '手机导航点击区应不小于 44px');
        }

        // 内容区可见
        assert.ok(m.cardRects.length >= 1, '应渲染出可见卡片');
        assert.ok(m.cardRects.every((c) => c.width > 200 && c.right <= m.vw + 1), '卡片应完整落在视口内');
        assert.strictEqual(m.listItems.length, 2, '任务列表应渲染两条任务');
        assert.ok(m.listItems.every((r) => r.width > 120 && r.right <= m.vw + 1), '任务项宽度应正常且不溢出');

        // 五区视图切换
        for (const view of ['focus', 'knowledge', 'review', 'tools', 'plan']) {
          const state = await page.evaluate(`
            document.querySelector('#appNav [data-view="${view}"]').click();
            return {
              active: document.getElementById('workspace').dataset.activeView,
              visible: Array.from(document.querySelectorAll('[data-view-panel]')).filter((el) => !el.hidden && el.offsetParent !== null).length,
              width: Math.round((document.querySelector('[data-view-panel="${view}"]') || {getBoundingClientRect: () => ({width: 0})}).getBoundingClientRect().width)
            };
          `);
          assert.strictEqual(state.active, view, `切换到 ${view} 失败`);
          assert.ok(state.visible > 0, `${view} 视图没有可见面板`);
          assert.ok(state.width > 200, `${view} 视图宽度异常: ${state.width}`);
        }

        assert.deepStrictEqual(page.pageErrors, [], '页面不应有运行时报错');
        console.log(`[证据] ${vp.name} 导航=${m.nav.position}/${m.nav.flexDirection} 侧栏宽=${m.nav.rect.width} 主区列=${m.mainColumns.split(' ').length} 文档宽=${m.docScrollWidth}/${m.vw} 卡片宽=${m.cardRects.map((c) => c.width).join(',')}`);
      } finally {
        await page.close();
        client.close();
      }
    });
  }
});
