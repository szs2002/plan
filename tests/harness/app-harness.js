'use strict';
/**
 * P1 回归测试公共引导层（jsdom）
 *
 * 真实源码是单文件 index.html，内联 JS 全部包在 IIFE 中，外部无法直接调用内部函数。
 * 这里在「内存中的副本」末尾注入一个只读测试钩子 window.__APP__，源码文件本身不做任何改动。
 * 依赖 jsdom 安装在仓库外的临时目录（见 tests/run-all.sh）。
 */
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM, VirtualConsole } = require('jsdom');

const REPO_ROOT = path.resolve(__dirname, '..', '..');
const APP_DIR = process.env.PLAN_APP_DIR || path.join(REPO_ROOT, 'app');
const HTML_PATH = path.join(APP_DIR, 'index.html');
const STORAGE_KEY = 'zsb-planner-v1';

const ANCHOR = '\n})();\n</script>';

const HOOK = `
  window.__APP__ = {
    normalizeState, normalizeTask, defaultState, defaultSettings,
    parseQuickTask, parseQuickLines, addQuickTasks,
    getWeekStats, getWeekConfig, comparisonText, toKey, parseKey, addDays, weekStart, weekRange,
    selectDate, renderAll, renderTasks, renderQuickPreview, saveState,
    get state() { return state; },
    set state(v) { state = v; },
    setState(v) { state = normalizeState(v); },
    get selectedKey() { return selectedKey; },
    setSelectedKey(v) { selectedKey = v; },
    get activeView() { return activeView; },
    switchView,
    get taskScope() { return taskScope; },
    setScope(v) { taskScope = v; renderTasks(); },
    get music() { return music; },
    saveAndRead() { saveState(); return localStorage.getItem('${STORAGE_KEY}'); }
  };
`;

let cachedHtml = null;

function instrumentedHtml() {
  if (cachedHtml) return cachedHtml;
  const source = fs.readFileSync(HTML_PATH, 'utf8');
  const hits = source.split(ANCHOR).length - 1;
  if (hits !== 1) {
    throw new Error(`index.html 结尾锚点出现 ${hits} 次，测试钩子注入失败（源码结构已变化）`);
  }
  cachedHtml = source.replace(ANCHOR, `\n${HOOK}${ANCHOR}`);
  return cachedHtml;
}

function makeMediaQueryList(query) {
  return {
    media: query,
    matches: false,
    onchange: null,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
    dispatchEvent() { return false; }
  };
}

/**
 * 启动一个隔离的 jsdom 实例并返回测试句柄。
 * @param {{seed?: object|string|null, url?: string, viewportWidth?: number}} options
 *   seed 为写入 localStorage 的旧数据（对象会自动 JSON.stringify；字符串原样写入，用于测试坏数据）。
 */
function boot(options = {}) {
  const { seed = null, url = 'http://localhost:8000/', viewportWidth = 1440 } = options;
  const errors = [];
  const consoleLogs = [];

  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', (err) => errors.push(`jsdomError: ${err.message}`));
  virtualConsole.on('error', (...args) => consoleLogs.push(`[error] ${args.join(' ')}`));
  virtualConsole.on('warn', (...args) => consoleLogs.push(`[warn] ${args.join(' ')}`));

  const dom = new JSDOM(instrumentedHtml(), {
    url,
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    virtualConsole,
    beforeParse(window) {
      window.matchMedia = (q) => makeMediaQueryList(q);
      Object.defineProperty(window, 'innerWidth', { value: viewportWidth, configurable: true });
      Object.defineProperty(window, 'innerHeight', { value: 900, configurable: true });
      window.confirm = () => true;
      window.alert = () => {};
      window.prompt = () => null;
      window.scrollTo = () => {};
      window.print = () => {};
      if (window.crypto && !window.crypto.randomUUID) {
        let n = 0;
        window.crypto.randomUUID = () => `test-uuid-${Date.now()}-${n++}`;
      }
      window.Notification = class {
        static permission = 'denied';
        static requestPermission() { return Promise.resolve('denied'); }
        constructor() {}
      };
      // jsdom 不实现媒体播放，补齐最小桩，避免 not-implemented 噪音
      window.HTMLMediaElement.prototype.play = function play() {
        this.__paused = false;
        return Promise.resolve();
      };
      window.HTMLMediaElement.prototype.pause = function pause() { this.__paused = true; };
      window.HTMLMediaElement.prototype.load = function load() {};
      // jsdom（24.x）未实现 <dialog> 方法，补最小实现以覆盖编辑弹窗流程
      const dialogProto = window.HTMLDialogElement && window.HTMLDialogElement.prototype;
      if (dialogProto) {
        if (!dialogProto.showModal) {
          dialogProto.showModal = function showModal() { this.open = true; };
        }
        if (!dialogProto.close) {
          dialogProto.close = function close() { this.open = false; };
        }
      }
      if (seed !== null && seed !== undefined) {
        window.localStorage.setItem(
          STORAGE_KEY,
          typeof seed === 'string' ? seed : JSON.stringify(seed)
        );
      }
    }
  });

  const window = dom.window;
  const document = window.document;
  const app = window.__APP__;
  if (!app) {
    dom.window.close();
    throw new Error('测试钩子未注入，页面初始化可能失败：' + errors.concat(consoleLogs).join(' | '));
  }

  function readStorage(key = STORAGE_KEY) {
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  }

  function rawStorage(key = STORAGE_KEY) {
    return window.localStorage.getItem(key);
  }

  function fire(el, type) {
    const Ctor = type.startsWith('key')
      ? window.KeyboardEvent
      : type.startsWith('mouse') || type === 'click'
        ? window.MouseEvent
        : window.Event;
    el.dispatchEvent(new Ctor(type, { bubbles: true, cancelable: true }));
  }

  return {
    dom,
    window,
    document,
    app,
    errors,
    consoleLogs,
    readStorage,
    rawStorage,
    fire,
    $: (sel) => document.querySelector(sel),
    $$: (sel) => Array.from(document.querySelectorAll(sel)),
    click(selOrEl) {
      const el = typeof selOrEl === 'string' ? document.querySelector(selOrEl) : selOrEl;
      if (!el) throw new Error(`点击目标不存在: ${selOrEl}`);
      el.click();
      return el;
    },
    clickAll(sel) {
      Array.from(document.querySelectorAll(sel)).forEach((el) => el.click());
    },
    setValue(selOrEl, value) {
      const el = typeof selOrEl === 'string' ? document.querySelector(selOrEl) : selOrEl;
      if (!el) throw new Error(`输入目标不存在: ${selOrEl}`);
      el.value = value;
      fire(el, 'input');
      return el;
    },
    setChecked(selOrEl, checked) {
      const el = typeof selOrEl === 'string' ? document.querySelector(selOrEl) : selOrEl;
      if (!el) throw new Error(`勾选目标不存在: ${selOrEl}`);
      el.checked = checked;
      fire(el, 'change');
      return el;
    },
    close() {
      try { window.close(); } catch (err) { /* ignore */ }
    }
  };
}

/** 构造一份「旧版本」localStorage 数据：缺少新字段、含老字段、含脏值 */
function legacyPayload() {
  return {
    settings: { planName: '专升本自律计划', focusMin: '30', noiseType: 'rain', theme: 'light' },
    tasks: {
      '2026-03-02': [
        {
          id: 'old-1',
          title: '  旧任务：背单词  ',
          subject: '英语',
          priority: 'urgent',
          estMin: 999,
          done: true,
          subtasks: [{ title: '  unit 1  ' }, { title: '' }, 'bad-item'],
          createdAt: 1700000000000
        },
        { id: 'old-2', title: '   ', subject: '物理' }
      ],
      'not-a-date': [{ id: 'old-3', title: '脏日期任务' }],
      '2026-13-40': [{ id: 'old-4', title: '非法日期任务' }]
    },
    pomos: [
      { date: '2026-03-02', minutes: 25, subject: '英语' },
      { date: '2026-03-03', minutes: '30', subject: '不存在科目' }
    ],
    knowledge: [{ title: '定语从句' }, { title: '' }],
    mistakes: [{ question: '错题 A', answer: '答案', subject: '数学' }, { question: '' }],
    badges: { streak3: 3, broken: 'x' },
    music: { tracks: [{ title: '坏链接', url: 'ftp://x' }], volume: 5 }
  };
}

/** 跨 jsdom realm 的对象原型不同，深比较前统一转成普通 JSON 对象 */
function plain(value) {
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
}

module.exports = {
  boot,
  plain,
  legacyPayload,
  instrumentedHtml,
  STORAGE_KEY,
  APP_DIR,
  HTML_PATH
};
