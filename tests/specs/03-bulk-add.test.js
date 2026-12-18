'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { boot, plain, STORAGE_KEY } = require('../harness/app-harness');

const pad = (n) => String(n).padStart(2, '0');
const key = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };

test.describe('P1-03 批量快速添加（addQuickTasks 原子性）', () => {
  test.it('多行合法输入：全部落库、按日期分桶、输入框清空、写入 localStorage', () => {
    const h = boot();
    try {
      const today = new Date();
      const tomorrow = key(addDays(today, 1));
      const input = h.$('#taskTitle');
      h.setValue(input, '背单词 #英语 @30\n明天 刷数学 40分钟 !高\n2026-03-05 写作文');

      h.click('#addTaskForm button[type="submit"]');

      const s = h.app.state;
      const todayKey = key(today);
      assert.strictEqual(s.tasks[todayKey].length, 1);
      assert.strictEqual(s.tasks[todayKey][0].title, '背单词');
      assert.strictEqual(s.tasks[todayKey][0].subject, '英语');
      assert.strictEqual(s.tasks[todayKey][0].estMin, 30);
      assert.strictEqual(s.tasks[tomorrow].length, 1);
      assert.strictEqual(s.tasks[tomorrow][0].priority, 'high');
      assert.strictEqual(s.tasks['2026-03-05'].length, 1);
      assert.strictEqual(s.tasks[todayKey][0].done, false);
      assert.strictEqual(s.tasks[todayKey][0].subtasks.length, 0);

      assert.strictEqual(input.value, '', '添加后输入框应清空');
      assert.match(h.$('#toastMsg').textContent, /已添加 3 条任务/);

      const saved = h.readStorage();
      assert.ok(saved && saved.tasks[todayKey], '应已写入 localStorage');
      assert.strictEqual(saved.tasks['2026-03-05'][0].title, '写作文');
    } finally {
      h.close();
    }
  });

  test.it('中间一行出错：整批不写入，原有数据和存储完全不变', () => {
    const h = boot({ seed: { tasks: { '2026-03-02': [{ id: 'a', title: '既有任务' }] } } });
    try {
      const before = h.rawStorage();
      const beforeCount = Object.keys(h.app.state.tasks).length;

      h.setValue('#taskTitle', '背单词\n刷数学 #物理\n写作文');
      h.click('#addTaskForm button[type="submit"]');

      assert.strictEqual(Object.keys(h.app.state.tasks).length, beforeCount, '任务桶数量不应变化');
      assert.strictEqual(h.app.state.tasks['2026-03-02'].length, 1);
      assert.strictEqual(h.app.state.tasks[key(new Date())], undefined, '不应写入今天的任务');
      assert.strictEqual(h.rawStorage(), before, 'localStorage 不应被改动');
      assert.match(h.$('#toastMsg').textContent, /第 2 行：未知科目「物理」/);
      assert.match(h.$('#taskTitle').value, /背单词/, '出错时保留用户输入便于修改');
      assert.ok(h.$('#quickPreview').classList.contains('error'), '预览条应提示错误');
    } finally {
      h.close();
    }
  });

  test.it('超出 200 条上限：整批拒绝', () => {
    const h = boot();
    try {
      const lines = Array.from({ length: 201 }, (_, i) => `任务${i}`);
      h.setValue('#taskTitle', lines.join('\n'));
      h.click('#addTaskForm button[type="submit"]');
      assert.deepStrictEqual(plain(h.app.state.tasks), {});
      assert.match(h.$('#toastMsg').textContent, /最多添加 200 条/);
    } finally {
      h.close();
    }
  });

  test.it('重复任务生成 repeatId，普通任务为 null；同一批 id 互不重复', () => {
    const h = boot();
    try {
      h.setValue('#taskTitle', '每天 晨读\n每周 复盘\n单次任务');
      h.click('#addTaskForm button[type="submit"]');

      const list = h.app.state.tasks[key(new Date())];
      assert.strictEqual(list.length, 3);
      const daily = list.find((t) => t.title === '晨读');
      const weekly = list.find((t) => t.title === '复盘');
      const once = list.find((t) => t.title === '单次任务');
      assert.strictEqual(daily.repeat, 'daily');
      assert.ok(daily.repeatId && typeof daily.repeatId === 'string');
      assert.ok(weekly.repeatId);
      assert.strictEqual(once.repeatId, null);
      assert.strictEqual(new Set(list.map((t) => t.id)).size, 3);
      assert.strictEqual(new Set(list.map((t) => t.createdAt)).size, 3, 'createdAt 递增，避免同批时间戳相同');
    } finally {
      h.close();
    }
  });

  test.it('回车提交路径与按钮提交等价', () => {
    const h = boot();
    try {
      const input = h.setValue('#taskTitle', '回车添加任务');
      const ev = new h.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
      input.dispatchEvent(ev);
      assert.strictEqual(h.app.state.tasks[key(new Date())].length, 1);
      assert.strictEqual(h.app.state.tasks[key(new Date())][0].title, '回车添加任务');
    } finally {
      h.close();
    }
  });
});
