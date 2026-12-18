'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { boot, plain, legacyPayload } = require('../harness/app-harness');

test.describe('P1-01 旧数据归一化（normalizeState / normalizeTask / loadState）', () => {
  test.it('旧版 localStorage 数据启动后：老字段迁移、脏任务清理、缺省字段补齐', () => {
    const h = boot({ seed: legacyPayload() });
    try {
      const s = h.app.state;

      // 计划名从旧名迁移
      assert.strictEqual(s.settings.planName, '学习自律计划');
      // 数字字符串转数字并按范围收敛
      assert.strictEqual(s.settings.focusMin, 30);
      // 旧 noiseType 单值迁移为 noiseMix
      assert.deepStrictEqual(plain(s.settings.noiseMix), { rain: true, waves: false, forest: false, brown: false });
      // 新增设置项补默认值
      assert.strictEqual(s.settings.habitRemindTime, '21:00');
      assert.strictEqual(s.settings.reviewRemindTime, '21:30');

      // 非法日期键整组丢弃
      assert.strictEqual(s.tasks['not-a-date'], undefined);
      assert.strictEqual(s.tasks['2026-13-40'], undefined);

      // 空标题任务被丢弃，只保留 1 条
      const day = s.tasks['2026-03-02'];
      assert.ok(Array.isArray(day), '2026-03-02 应保留任务数组');
      assert.strictEqual(day.length, 1);
      const t = day[0];
      assert.strictEqual(t.title, '旧任务：背单词');
      assert.strictEqual(t.priority, 'medium', '非法优先级降级为 medium');
      assert.strictEqual(t.estMin, 240, '超范围预估时长收敛到 240');
      assert.strictEqual(t.done, true);
      assert.strictEqual(t.doneAt, null, '旧数据无 doneAt 时补 null');
      assert.strictEqual(t.subtasks.length, 1, '空子任务与非对象子任务被过滤');
      assert.strictEqual(t.subtasks[0].title, 'unit 1');
      assert.ok(t.subtasks[0].id, '缺失子任务 id 时自动生成');

      // 其它集合的容错
      assert.strictEqual(s.pomos.length, 2);
      assert.strictEqual(s.knowledge.length, 1);
      assert.strictEqual(s.knowledge[0].title, '定语从句');
      assert.strictEqual(s.mistakes.length, 1);
      assert.strictEqual(s.badges.streak3, 3);
      assert.strictEqual(s.badges.broken, undefined, '非数字徽章值被丢弃');
      assert.deepStrictEqual(plain(s.weeks), {});
      assert.deepStrictEqual(plain(s.habits), []);

      // 音乐：非 http(s) 链接被过滤，音量收敛到 [0,1]
      assert.strictEqual(s.music.tracks.length, 0);
      assert.strictEqual(s.music.volume, 1);
      assert.strictEqual(s.music.netease, null);

      assert.deepStrictEqual(h.errors, [], '初始化不应抛 jsdom 错误');
    } finally {
      h.close();
    }
  });

  test.it('normalizeTask 单字段边界：时长/科目/重复/子任务上限/标题截断', () => {
    const h = boot();
    try {
      const { normalizeTask } = h.app;
      const base = normalizeTask({ id: 'x', title: '任务' });

      assert.strictEqual(normalizeTask({ title: 'A', estMin: 'abc' }).estMin, 25);
      assert.strictEqual(normalizeTask({ title: 'A', estMin: 3 }).estMin, 5);
      assert.strictEqual(normalizeTask({ title: 'A', estMin: 241 }).estMin, 240);
      assert.strictEqual(normalizeTask({ title: 'A', subject: '物理' }).subject, '其他');
      assert.strictEqual(normalizeTask({ title: 'A', repeat: 'yearly' }).repeat, 'none');
      assert.strictEqual(normalizeTask({ title: 'A', pomodoros: -3 }).pomodoros, 0);
      assert.strictEqual(normalizeTask({ title: 'A', done: false, doneAt: 1700000000000 }).doneAt, null);
      assert.strictEqual(normalizeTask({ title: 'A', notes: 'x'.repeat(2100) }).notes.length, 2000);
      assert.strictEqual(normalizeTask({ title: '标'.repeat(130) }).title.length, 120);

      const many = normalizeTask({
        title: 'A',
        subtasks: Array.from({ length: 35 }, (_, i) => ({ title: `子${i}` }))
      });
      assert.strictEqual(many.subtasks.length, 30, '子任务上限 30');
      assert.strictEqual(base.repeatId, null);
    } finally {
      h.close();
    }
  });

  test.it('localStorage 为坏 JSON 时回退默认数据且不崩溃', () => {
    const h = boot({ seed: '{ this is not json' });
    try {
      const s = h.app.state;
      assert.deepStrictEqual(plain(s.tasks), {});
      assert.deepStrictEqual(plain(s.habits), []);
      assert.strictEqual(s.settings.focusMin, 25);
      assert.deepStrictEqual(h.errors, []);
      assert.ok(
        h.consoleLogs.some((line) => line.includes('读取本地数据失败')),
        '应记录一条读取失败日志'
      );
    } finally {
      h.close();
    }
  });

  test.it('归一化写回 localStorage：脏数据不再残留，旧单值字段不写回', () => {
    const h = boot({ seed: legacyPayload() });
    try {
      h.app.saveState();
      const saved = h.readStorage();
      assert.strictEqual(saved.settings.planName, '学习自律计划');
      assert.deepStrictEqual(plain(saved.settings.noiseMix), { rain: true, waves: false, forest: false, brown: false });
      assert.strictEqual(saved.tasks['not-a-date'], undefined);
      assert.strictEqual(saved.music.tracks.length, 0);
      // noiseType 已被 noiseMix 取代：白名单剔除后不再写回，迁移结果保留在 noiseMix
      assert.strictEqual(saved.settings.noiseType, undefined, '旧 noiseType 不应再写回 localStorage');
      assert.strictEqual(saved.settings.noiseMix.rain, true, '旧 noiseType 应已迁移为 noiseMix.rain');
    } finally {
      h.close();
    }
  });

  test.it('旧数据启动后界面可用：切到 2026-03-02 能看到迁移后的任务', () => {
    const h = boot({ seed: legacyPayload() });
    try {
      h.app.selectDate('2026-03-02');
      const html = h.$('#taskList').innerHTML;
      assert.ok(html.includes('旧任务：背单词'), '任务列表应渲染旧任务');
      assert.ok(!html.includes('物理'), '空标题脏任务不应渲染');
    } finally {
      h.close();
    }
  });
});
