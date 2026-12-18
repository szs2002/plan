'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { boot, plain } = require('../harness/app-harness');

const task = (id, title, extra = {}) => Object.assign({
  id, title, subject: '英语', priority: 'medium', estMin: 25, done: false, subtasks: []
}, extra);

const titles = (list) => Array.from(list || [], (t) => t.title);

test.describe('P1-04 跨日增删改与撤销', () => {
  test.it('删除当天中间一条任务：撤销后按原位置、原顺序恢复，并同步 localStorage', () => {
    const h = boot({
      seed: {
        tasks: {
          '2026-04-10': [task('t1', 'A'), task('t2', 'B'), task('t3', 'C')]
        }
      }
    });
    try {
      h.app.selectDate('2026-04-10');
      h.click('li[data-id="t2"] [data-del]');

      assert.deepStrictEqual(titles(h.app.state.tasks['2026-04-10']), ['A', 'C']);
      assert.strictEqual(h.readStorage().tasks['2026-04-10'].length, 2, '删除应已持久化');
      assert.strictEqual(h.$('#toastAction').hidden, false, '删除后应提供撤销入口');
      assert.match(h.$('#toastMsg').textContent, /已删除任务/);

      h.click('#toastAction');
      assert.deepStrictEqual(titles(h.app.state.tasks['2026-04-10']), ['A', 'B', 'C']);
      assert.strictEqual(h.readStorage().tasks['2026-04-10'].length, 3, '撤销结果应持久化');
      assert.match(h.$('#toastMsg').textContent, /已恢复任务/);
      assert.strictEqual(h.$('#toastAction').hidden, true, '撤销后不应保留撤销入口');
    } finally {
      h.close();
    }
  });

  test.it('删除当天唯一任务后撤销：空日期桶被移除再还原', () => {
    const h = boot({ seed: { tasks: { '2026-04-11': [task('only', '唯一任务')] } } });
    try {
      h.app.selectDate('2026-04-11');
      h.click('li[data-id="only"] [data-del]');
      assert.strictEqual(h.app.state.tasks['2026-04-11'], undefined);
      assert.ok(!('2026-04-11' in h.readStorage().tasks));

      h.click('#toastAction');
      assert.deepStrictEqual(titles(h.app.state.tasks['2026-04-11']), ['唯一任务']);
    } finally {
      h.close();
    }
  });

  test.it('顺延跨月：2026-01-31 → 2026-02-01，撤销回到原日期原位置', () => {
    const h = boot({
      seed: {
        tasks: {
          '2026-01-31': [task('p1', '第一'), task('p2', '第二'), task('p3', '第三')]
        }
      }
    });
    try {
      h.app.selectDate('2026-01-31');
      h.click('li[data-id="p2"] [data-postpone]');

      assert.deepStrictEqual(titles(h.app.state.tasks['2026-01-31']), ['第一', '第三']);
      assert.deepStrictEqual(titles(h.app.state.tasks['2026-02-01']), ['第二']);
      assert.match(h.$('#toastMsg').textContent, /已顺延到 02-01/);
      assert.strictEqual(h.readStorage().tasks['2026-02-01'][0].title, '第二');

      h.click('#toastAction');
      assert.deepStrictEqual(titles(h.app.state.tasks['2026-01-31']), ['第一', '第二', '第三'], '撤销应恢复原位置');
      assert.strictEqual(h.app.state.tasks['2026-02-01'], undefined, '空的目标日期桶应被清理');
      assert.match(h.$('#toastMsg').textContent, /已撤销顺延/);
    } finally {
      h.close();
    }
  });

  test.it('顺延跨年：2026-12-31 → 2027-01-01，并写回存储', () => {
    const h = boot({ seed: { tasks: { '2026-12-31': [task('y1', '跨年任务')] } } });
    try {
      h.app.selectDate('2026-12-31');
      h.click('li[data-id="y1"] [data-postpone]');
      assert.deepStrictEqual(titles(h.app.state.tasks['2027-01-01']), ['跨年任务']);
      assert.strictEqual(h.app.state.tasks['2026-12-31'], undefined);
      assert.strictEqual(h.readStorage().tasks['2027-01-01'][0].id, 'y1');

      h.click('#toastAction');
      assert.deepStrictEqual(titles(h.app.state.tasks['2026-12-31']), ['跨年任务']);
      assert.strictEqual(h.app.state.tasks['2027-01-01'], undefined);
    } finally {
      h.close();
    }
  });

  test.it('编辑任务改成别的日期：跨日移动后撤销回到原日期原位置', () => {
    const h = boot({
      seed: {
        tasks: {
          '2026-05-01': [task('e1', 'A'), task('e2', 'B'), task('e3', 'C')],
          '2026-05-03': [task('e9', '目标日已有')]
        }
      }
    });
    try {
      h.app.selectDate('2026-05-01');
      h.click('li[data-id="e2"] [data-edit]');
      assert.strictEqual(h.$('#taskEditDialog').open, true, '编辑弹窗应打开');
      assert.strictEqual(h.$('#editTaskTitle').value, 'B');
      assert.strictEqual(h.$('#editTaskDate').value, '2026-05-01');

      h.setValue('#editTaskTitle', 'B 改名');
      h.setValue('#editTaskDate', '2026-05-03');
      h.fire(h.$('#taskEditForm'), 'submit');

      assert.deepStrictEqual(titles(h.app.state.tasks['2026-05-01']), ['A', 'C']);
      assert.deepStrictEqual(titles(h.app.state.tasks['2026-05-03']), ['目标日已有', 'B 改名']);
      assert.strictEqual(h.readStorage().tasks['2026-05-03'][1].title, 'B 改名');
      assert.match(h.$('#toastMsg').textContent, /任务已更新/);

      h.click('#toastAction');
      assert.deepStrictEqual(titles(h.app.state.tasks['2026-05-01']), ['A', 'B', 'C'], '撤销应回到原位置');
      assert.deepStrictEqual(titles(h.app.state.tasks['2026-05-03']), ['目标日已有']);
    } finally {
      h.close();
    }
  });

  test.it('本周范围内清除已完成任务：跨两天删除后一次撤销全部还原', () => {
    // 2026-05-04 是周一，05-05 周二，同属一周
    const h = boot({
      seed: {
        tasks: {
          '2026-05-04': [task('d1', '周一完成1', { done: true }), task('d2', '周一未完成'), task('d3', '周一完成2', { done: true })],
          '2026-05-05': [task('d4', '周二完成', { done: true })]
        }
      }
    });
    try {
      h.app.selectDate('2026-05-04');
      h.app.setScope('week');
      h.click('#clearDoneBtn');

      assert.deepStrictEqual(titles(h.app.state.tasks['2026-05-04']), ['周一未完成']);
      // 观察项：批量清除路径未删除空日期桶，内存与存储中会留下空数组（刷新后由归一化清理，P3）
      assert.deepStrictEqual(titles(h.app.state.tasks['2026-05-05']), []);
      assert.match(h.$('#toastMsg').textContent, /已清除 3 个任务/);
      assert.strictEqual(h.readStorage().tasks['2026-05-04'].length, 1);

      h.click('#toastAction');
      assert.deepStrictEqual(titles(h.app.state.tasks['2026-05-04']), ['周一完成1', '周一未完成', '周一完成2']);
      assert.deepStrictEqual(titles(h.app.state.tasks['2026-05-05']), ['周二完成']);
    } finally {
      h.close();
    }
  });

  test.it('撤销入口只保留最近一次操作，且不能重复触发', () => {
    const h = boot({ seed: { tasks: { '2026-06-01': [task('u1', 'X'), task('u2', 'Y')] } } });
    try {
      h.app.selectDate('2026-06-01');
      h.click('li[data-id="u1"] [data-del]');
      h.click('li[data-id="u2"] [data-del]');
      assert.deepStrictEqual(titles(h.app.state.tasks['2026-06-01']), []);

      h.click('#toastAction'); // 只撤销最后一次（u2）
      assert.deepStrictEqual(titles(h.app.state.tasks['2026-06-01']), ['Y']);
      assert.strictEqual(h.$('#toastAction').hidden, true, '撤销后入口应关闭');
    } finally {
      h.close();
    }
  });
});
