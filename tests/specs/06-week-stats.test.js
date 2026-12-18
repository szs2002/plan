'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { boot, plain } = require('../harness/app-harness');

const pad = (n) => String(n).padStart(2, '0');
const key = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };

const task = (id, title, extra = {}) => Object.assign({ id, title, estMin: 25, done: false }, extra);
const poms = (date, minutes, subject = '英语') => ({ date, minutes, subject });

test.describe('P1-06 周统计（跨月 / 跨年 / 闰年 / 上周零基数）', () => {
  test.it('跨月周 2026-08-31 ~ 2026-09-06：任务与番茄按周区间聚合，边界值精确', () => {
    const h = boot({
      seed: {
        tasks: {
          '2026-08-30': [task('a0', '上周日，不应计入')],
          '2026-08-31': [task('a1', '周一完成', { done: true })],
          '2026-09-01': [task('a2', '周二未完成')],
          '2026-09-06': [task('a3', '周日完成', { done: true })],
          '2026-09-07': [task('a4', '下周一，不应计入')]
        },
        pomos: [
          poms('2026-08-30', 10),
          poms('2026-08-31', 25, '英语'),
          poms('2026-09-06', 30, '数学'),
          poms('2026-09-07', 40)
        ]
      }
    });
    try {
      const s = h.app.getWeekStats('2026-08-31');
      assert.strictEqual(s.start, '2026-08-31');
      assert.strictEqual(s.end, '2026-09-06');
      assert.strictEqual(s.taskTotal, 3, '只统计本周 7 天内的任务');
      assert.strictEqual(s.taskDone, 2);
      assert.strictEqual(s.focus, 55);
      assert.strictEqual(s.pomos, 2);
      assert.deepStrictEqual(plain(s.subjectMinutes), { 英语: 25, 数学: 30 });

      // 以周一之外的日期为锚点，也应归一到同一个周
      assert.strictEqual(h.app.getWeekStats('2026-09-03').weekKey, '2026-08-31');
      assert.strictEqual(h.app.getWeekStats('2026-09-06').weekKey, '2026-08-31', '周日属于本自然周');
      assert.strictEqual(h.app.getWeekStats('2026-09-07').weekKey, '2026-09-07', '周一开启新周');
    } finally {
      h.close();
    }
  });

  test.it('跨年周 2026-12-28 ~ 2027-01-03：跨年任务与番茄正常归入同一周', () => {
    const h = boot({
      seed: {
        tasks: {
          '2026-12-27': [task('b0', '上周日')],
          '2026-12-28': [task('b1', '年末完成', { done: true })],
          '2027-01-01': [task('b2', '元旦完成', { done: true })],
          '2027-01-03': [task('b3', '周日未完成')],
          '2027-01-04': [task('b4', '下周一')]
        },
        pomos: [poms('2027-01-01', 60, '专业课'), poms('2026-12-27', 15)]
      }
    });
    try {
      const s = h.app.getWeekStats('2026-12-28');
      assert.strictEqual(s.start, '2026-12-28');
      assert.strictEqual(s.end, '2027-01-03');
      assert.strictEqual(s.taskTotal, 3);
      assert.strictEqual(s.taskDone, 2);
      assert.strictEqual(s.focus, 60);
      assert.strictEqual(h.app.getWeekStats('2027-01-01').weekKey, '2026-12-28', '元旦仍属上一年的最后一周');
    } finally {
      h.close();
    }
  });

  test.it('闰年周 2028-02-28 ~ 2028-03-05：包含 2 月 29 日且 7 天不重不漏', () => {
    const h = boot({
      seed: {
        tasks: {
          '2028-02-28': [task('c1', '周一')],
          '2028-02-29': [task('c2', '闰日完成', { done: true })],
          '2028-03-05': [task('c3', '周日完成', { done: true })],
          '2028-03-06': [task('c4', '下周一')]
        },
        pomos: [poms('2028-02-29', 45, '数学')]
      }
    });
    try {
      const s = h.app.getWeekStats('2028-02-28');
      assert.strictEqual(s.start, '2028-02-28');
      assert.strictEqual(s.end, '2028-03-05');
      assert.strictEqual(s.taskTotal, 3, '闰日任务应计入');
      assert.strictEqual(s.taskDone, 2);
      assert.strictEqual(s.focus, 45);

      const days = Array.from({ length: 7 }, (_, i) => key(addDays(new Date(2028, 1, 28), i)));
      assert.deepStrictEqual(days, [
        '2028-02-28', '2028-02-29', '2028-03-01', '2028-03-02', '2028-03-03', '2028-03-04', '2028-03-05'
      ]);
      assert.strictEqual(new Set(days).size, 7, '一周 7 天不应出现重复日期');
      assert.strictEqual(h.app.toKey(h.app.addDays(h.app.parseKey('2028-02-28'), 1)), '2028-02-29');
    } finally {
      h.close();
    }
  });

  test.it('闰年重复任务：2028-01-31 的每月重复任务下次落在 2028-02-29', () => {
    const h = boot({
      seed: {
        tasks: {
          '2028-01-31': [task('m1', '月末月度复盘', { repeat: 'monthly', repeatId: 'r1' })]
        }
      }
    });
    try {
      h.app.selectDate('2028-01-31');
      h.setChecked('li[data-id="m1"] input.task-check', true);
      const spawned = h.app.state.tasks['2028-02-29'];
      assert.ok(spawned, '闰年 2 月应生成 2 月 29 日的下一次任务');
      assert.strictEqual(spawned[0].title, '月末月度复盘');
      assert.strictEqual(spawned[0].done, false);
      assert.strictEqual(h.app.state.tasks['2028-03-02'], undefined, '不应因月份长度差异错位');
    } finally {
      h.close();
    }
  });

  test.it('上周零基数：对比文案为「—」，不出现 Infinity/NaN', () => {
    const h = boot();
    try {
      const zero = h.app.comparisonText(5, 0);
      assert.strictEqual(zero.text, '较上周 —');
      assert.strictEqual(zero.direction, '');
      assert.strictEqual(h.app.comparisonText(0, 0).text, '较上周 —');
      assert.strictEqual(h.app.comparisonText(5, 0, '较上月').text, '较上月 —');

      // 有基数时按四舍五入百分比展示
      assert.strictEqual(h.app.comparisonText(6, 4).text, '较上周 +50%');
      assert.strictEqual(h.app.comparisonText(2, 4).text, '较上周 -50%');
      assert.strictEqual(h.app.comparisonText(4, 4).text, '较上周 0%');
    } finally {
      h.close();
    }
  });

  test.it('上周零基数时周报界面显示「—」，没有 NaN 或 Infinity', () => {
    const today = new Date();
    const h = boot({
      seed: {
        tasks: { [key(today)]: [task('r1', '今天完成', { done: true })] }
      }
    });
    try {
      const texts = ['#reportTasksCompare', '#reportFocusCompare', '#reportPomosCompare', '#reportHabitsCompare']
        .map((sel) => h.$(sel).textContent);
      texts.forEach((t) => {
        assert.strictEqual(t, '较上周 —');
        assert.ok(!/NaN|Infinity/.test(t));
      });
      assert.strictEqual(h.$('#reportTasks').textContent, '1/1');
      assert.strictEqual(h.$('#reportFocus').textContent, '0');
      assert.strictEqual(h.$('#reportHabits').textContent, '0%');
    } finally {
      h.close();
    }
  });

  test.it('上周有数据时周环比按百分比展示；习惯完成率零基数不报错', () => {
    const today = new Date();
    const weekStart = (() => {
      const d = new Date(today); d.setHours(0, 0, 0, 0);
      return addDays(d, -((d.getDay() + 6) % 7));
    })();
    const prevWeekDay = key(addDays(weekStart, -3));
    const h = boot({
      seed: {
        tasks: {
          [key(today)]: [task('w1', 'A', { done: true }), task('w2', 'B', { done: true })],
          [prevWeekDay]: [task('w3', '上周完成', { done: true })]
        },
        habits: [
          { id: 'hb1', title: '晨读', target: 7, records: { [key(weekStart)]: true, [key(addDays(weekStart, 1))]: true, [prevWeekDay]: true } },
          { id: 'hb2', title: '运动', target: 0, records: {} }
        ]
      }
    });
    try {
      // 本周 2 个完成、上周 1 个 → +100%
      assert.strictEqual(h.$('#reportTasksCompare').textContent, '较上周 +100%');
      assert.strictEqual(h.$('#reportTasksCompare').className, 'up');
      // 习惯：本周 2 次；target 0 会被归一化为 7，故目标合计 14
      const s = h.app.getWeekStats(key(weekStart));
      assert.strictEqual(s.habitDone, 2, '上周的打卡不计入本周');
      assert.strictEqual(s.habitTarget, 14);
      assert.strictEqual(s.habitRate, 14);
      assert.ok(!/NaN|Infinity/.test(h.$('#reportHabits').textContent));
    } finally {
      h.close();
    }
  });

  test.it('空周统计：全零且习惯完成率为 0（不做除零）', () => {
    const h = boot();
    try {
      const s = h.app.getWeekStats('2026-01-05');
      assert.strictEqual(s.taskTotal, 0);
      assert.strictEqual(s.taskDone, 0);
      assert.strictEqual(s.focus, 0);
      assert.strictEqual(s.pomos, 0);
      assert.strictEqual(s.habitTarget, 0);
      assert.strictEqual(s.habitRate, 0);
      assert.strictEqual(s.start, '2026-01-05');
      assert.strictEqual(s.end, '2026-01-11');
    } finally {
      h.close();
    }
  });
});
