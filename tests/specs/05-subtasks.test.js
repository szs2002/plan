'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { boot, plain } = require('../harness/app-harness');

const task = (id, title, extra = {}) => Object.assign({
  id, title, subject: '英语', priority: 'medium', estMin: 25, done: false, subtasks: []
}, extra);

test.describe('P1-05 子任务持久化', () => {
  test.it('内联添加子任务：写入状态、渲染计数、持久化，展开状态保留', () => {
    const h = boot({ seed: { tasks: { '2026-07-01': [task('s1', '父任务')] } } });
    try {
      h.app.selectDate('2026-07-01');
      const li = h.$('li[data-id="s1"]');
      const input = li.querySelector('[data-sub-input]');
      h.setValue(input, '子任务一');
      h.click(li.querySelector('[data-sub-add]'));

      const list = h.app.state.tasks['2026-07-01'][0].subtasks;
      assert.strictEqual(list.length, 1);
      assert.strictEqual(list[0].title, '子任务一');
      assert.strictEqual(list[0].done, false);
      assert.ok(list[0].id);
      assert.match(h.$('li[data-id="s1"] details.task-subtasks summary').textContent, /子任务 0\/1/);
      assert.strictEqual(h.readStorage().tasks['2026-07-01'][0].subtasks.length, 1);
      assert.match(h.$('#toastMsg').textContent, /子任务已添加/);
    } finally {
      h.close();
    }
  });

  test.it('回车添加子任务；空内容不添加', () => {
    const h = boot({ seed: { tasks: { '2026-07-02': [task('s2', '父任务')] } } });
    try {
      h.app.selectDate('2026-07-02');
      let input = h.$('li[data-id="s2"] [data-sub-input]');
      h.setValue(input, '回车子任务');
      input.dispatchEvent(new h.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      assert.strictEqual(h.app.state.tasks['2026-07-02'][0].subtasks.length, 1);

      input = h.$('li[data-id="s2"] [data-sub-input]');
      h.setValue(input, '   ');
      h.click(h.$('li[data-id="s2"] [data-sub-add]'));
      assert.strictEqual(h.app.state.tasks['2026-07-02'][0].subtasks.length, 1, '空白子任务不应写入');
    } finally {
      h.close();
    }
  });

  test.it('勾选子任务只改子任务状态，不影响父任务完成状态', () => {
    const h = boot({
      seed: {
        tasks: {
          '2026-07-03': [task('s3', '父任务', { subtasks: [{ id: 'sub-a', title: '子 A', done: false }, { id: 'sub-b', title: '子 B', done: false }] })]
        }
      }
    });
    try {
      h.app.selectDate('2026-07-03');
      h.setChecked('li[data-id="s3"] input.subtask-check[data-subtask="sub-a"]', true);

      const t = h.app.state.tasks['2026-07-03'][0];
      assert.strictEqual(t.done, false, '父任务不应被子任务勾选连带完成');
      assert.strictEqual(t.subtasks.find((s) => s.id === 'sub-a').done, true);
      assert.strictEqual(t.subtasks.find((s) => s.id === 'sub-b').done, false);
      assert.match(h.$('li[data-id="s3"] details.task-subtasks summary').textContent, /子任务 1\/2/);

      const saved = h.readStorage().tasks['2026-07-03'][0];
      assert.strictEqual(saved.subtasks.find((s) => s.id === 'sub-a').done, true);
    } finally {
      h.close();
    }
  });

  test.it('重新加载页面后子任务与勾选状态保留（真实持久化往返）', () => {
    const h1 = boot({ seed: { tasks: { '2026-07-04': [task('s4', '父任务')] } } });
    let payload;
    try {
      h1.app.selectDate('2026-07-04');
      h1.setValue('li[data-id="s4"] [data-sub-input]', '长期子任务');
      h1.click('li[data-id="s4"] [data-sub-add]');
      h1.setChecked('li[data-id="s4"] input.subtask-check', true);
      payload = h1.readStorage();
    } finally {
      h1.close();
    }

    const h2 = boot({ seed: payload });
    try {
      h2.app.selectDate('2026-07-04');
      const t = h2.app.state.tasks['2026-07-04'][0];
      assert.strictEqual(t.subtasks.length, 1);
      assert.strictEqual(t.subtasks[0].title, '长期子任务');
      assert.strictEqual(t.subtasks[0].done, true);
      assert.strictEqual(h2.$('li[data-id="s4"] input.subtask-check').checked, true);
      assert.match(h2.$('li[data-id="s4"] details.task-subtasks summary').textContent, /子任务 1\/1/);
    } finally {
      h2.close();
    }
  });

  test.it('每个任务最多 30 个子任务：第 31 个被拒绝且提示', () => {
    const many = Array.from({ length: 30 }, (_, i) => ({ id: `m${i}`, title: `子${i}`, done: false }));
    const h = boot({ seed: { tasks: { '2026-07-05': [task('s5', '父任务', { subtasks: many })] } } });
    try {
      h.app.selectDate('2026-07-05');
      h.setValue('li[data-id="s5"] [data-sub-input]', '第 31 个');
      h.click('li[data-id="s5"] [data-sub-add]');
      assert.strictEqual(h.app.state.tasks['2026-07-05'][0].subtasks.length, 30);
      assert.match(h.$('#toastMsg').textContent, /最多 30 个子任务/);
    } finally {
      h.close();
    }
  });

  test.it('编辑弹窗中新增与删除子任务后保存生效', () => {
    const h = boot({
      seed: {
        tasks: {
          '2026-07-06': [task('s6', '父任务', { subtasks: [{ id: 'keep', title: '保留我', done: false }, { id: 'drop', title: '删掉我', done: false }] })]
        }
      }
    });
    try {
      h.app.selectDate('2026-07-06');
      h.click('li[data-id="s6"] [data-edit]');
      const rows = h.$$('#editTaskSubtasks .edit-subtask-row');
      assert.strictEqual(rows.length, 2);
      // 删除第二行
      h.click(rows[1].querySelector('[data-edit-sub-del]'));
      assert.strictEqual(h.$$('#editTaskSubtasks .edit-subtask-row').length, 1);
      // 新增一行
      h.setValue('#editSubtaskInput', '新增子任务');
      h.click('#editAddSubtask');
      assert.strictEqual(h.$$('#editTaskSubtasks .edit-subtask-row').length, 2);
      h.fire(h.$('#taskEditForm'), 'submit');

      const subs = h.app.state.tasks['2026-07-06'][0].subtasks;
      assert.deepStrictEqual(plain(subs.map((s) => s.title)), ['保留我', '新增子任务']);
      assert.deepStrictEqual(plain(h.readStorage().tasks['2026-07-06'][0].subtasks.map((s) => s.title)), ['保留我', '新增子任务']);
    } finally {
      h.close();
    }
  });

  test.it('子任务标题超长截断到 120 字', () => {
    const h = boot({ seed: { tasks: { '2026-07-07': [task('s7', '父任务')] } } });
    try {
      h.app.selectDate('2026-07-07');
      h.setValue('li[data-id="s7"] [data-sub-input]', '细'.repeat(150));
      h.click('li[data-id="s7"] [data-sub-add]');
      assert.strictEqual(h.app.state.tasks['2026-07-07'][0].subtasks[0].title.length, 120);
    } finally {
      h.close();
    }
  });
});
