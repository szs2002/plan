'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { boot, plain } = require('../harness/app-harness');

const pad = (n) => String(n).padStart(2, '0');
const key = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const weekStart = (d) => {
  const x = new Date(d); x.setHours(0, 0, 0, 0);
  return addDays(x, -((x.getDay() + 6) % 7));
};

test.describe('P1-02 快速输入解析（parseQuickTask / parseQuickLines）', () => {
  const h = boot();
  const parse = (text, defaultKey = '2026-12-18') => h.app.parseQuickTask(text, defaultKey);
  const parseLines = (text) => h.app.parseQuickLines(text);

  test.after(() => h.close());

  test.it('绝对日期：合法日期生效，非法日期报错', () => {
    const r1 = parse('复习阅读 2026-03-05');
    assert.strictEqual(r1.task.dateKey, '2026-03-05');
    assert.strictEqual(r1.task.title, '复习阅读');

    const r2 = parse('2026-2-3 刷题');
    assert.strictEqual(r2.task.dateKey, '2026-02-03', '一位数月日可识别');

    const bad = parse('2026-02-30 刷题');
    assert.strictEqual(bad.error, '日期无效');
    assert.strictEqual(bad.task, undefined);
  });

  test.it('月日写法：今年已过则顺延到明年', () => {
    const today = new Date();
    const past = parse('3月5日 背单词');
    assert.strictEqual(past.task.dateKey, `${today.getFullYear() + 1}-03-05`);

    const futureYear = today.getMonth() > 11 ? today.getFullYear() + 1 : today.getFullYear();
    const near = parse('12月25号 写作文');
    assert.strictEqual(near.task.dateKey, `${futureYear}-12-25`);
  });

  test.it('相对日期：今天 / 明天 / 后天 / 下周三', () => {
    const now = new Date();
    assert.strictEqual(parse('今天 背单词').task.dateKey, key(now));
    assert.strictEqual(parse('明天 背单词').task.dateKey, key(addDays(now, 1)));
    assert.strictEqual(parse('后天 背单词').task.dateKey, key(addDays(now, 2)));
    assert.strictEqual(parse('下周三 背单词').task.dateKey, key(addDays(weekStart(now), 9)));
    assert.strictEqual(parse('本周日 背单词').task.dateKey, key(addDays(weekStart(now), 6)));
  });

  test.it('重复规则：每天 / 每日 / 每周 / 每月；「每周三」应只识别日期与重复、不残留文字', () => {
    assert.strictEqual(parse('每天 背单词').task.repeat, 'daily');
    assert.strictEqual(parse('每日 背单词').task.repeat, 'daily');
    assert.strictEqual(parse('每周 复盘').task.repeat, 'weekly');
    assert.strictEqual(parse('每月 总结').task.repeat, 'monthly');

    const wed = parse('每周三 背单词');
    assert.strictEqual(wed.task.title, '背单词', '缺陷：每周三 解析后标题残留「每」');
  });

  test.it('科目：标签、行内词、未知科目报错', () => {
    const r1 = parse('背单词 #数学');
    assert.strictEqual(r1.task.subject, '数学');
    assert.strictEqual(r1.task.title, '背单词');

    const r2 = parse('英语 背单词');
    assert.strictEqual(r2.task.subject, '英语');
    assert.strictEqual(r2.task.title, '背单词');

    const bad = parse('背单词 #物理');
    assert.match(bad.error, /未知科目「物理」/);
  });

  test.it('优先级：!高 / 高优先级 / 非法值报错', () => {
    assert.strictEqual(parse('刷题 !高').task.priority, 'high');
    assert.strictEqual(parse('刷题 !低').task.priority, 'low');
    assert.strictEqual(parse('刷题 高优先级').task.priority, 'high');
    assert.match(parse('刷题 !紧急').error, /优先级只支持/);
  });

  test.it('时长：@分钟 / 中文分钟 / 边界与非法值', () => {
    assert.strictEqual(parse('刷题 @45').task.estMin, 45);
    assert.strictEqual(parse('刷题 @45分').task.estMin, 45);
    assert.strictEqual(parse('刷题 40分钟').task.estMin, 40);
    assert.strictEqual(parse('刷题 @5').task.estMin, 5);
    assert.strictEqual(parse('刷题 @240').task.estMin, 240);
    assert.match(parse('刷题 @4').error, /5–240/);
    assert.match(parse('刷题 @241').error, /5–240/);
    assert.match(parse('刷题 @abc').error, /时长格式无效/);
  });

  test.it('标题清洗：多余空格折叠、空白行报错', () => {
    assert.strictEqual(parse('   背   单词   30分钟   ').task.title, '背 单词');
    assert.strictEqual(parse('').error, '任务标题不能为空');
    assert.strictEqual(parse('每天').error, '缺少任务标题');
    assert.strictEqual(parse('2026-03-05').error, '缺少任务标题');
  });

  test.it('批量解析：空行忽略、逐行继承规则、单行出错则整批拒绝', () => {
    const ok = parseLines('背单词 #英语\n\n刷数学 @40\n明天 写作文');
    assert.strictEqual(ok.error, undefined);
    assert.strictEqual(ok.tasks.length, 3);
    assert.strictEqual(ok.tasks[0].subject, '英语');
    assert.strictEqual(ok.tasks[1].estMin, 40);
    assert.strictEqual(ok.tasks[2].dateKey, key(addDays(new Date(), 1)));

    const bad = parseLines('背单词\n背单词 #物理\n刷题');
    assert.match(bad.error, /^第 2 行：/);
    assert.deepStrictEqual(plain(bad.tasks), [], '任一行失败时整批返回空，保证原子性');

    const tooMany = parseLines(Array.from({ length: 201 }, (_, i) => `任务${i}`).join('\n'));
    assert.match(tooMany.error, /最多添加 200 条/);

    const empty = parseLines('   \n  ');
    assert.strictEqual(empty.error, '请输入任务内容');
  });

  test.it('显式日期优先：同时出现显式日期与相对日期时，以显式日期为准', () => {
    // 修复后：日期规则只清理文本，不再用后匹配到的日期覆盖已识别日期。
    const r = parse('2026-03-05 明天 复习');
    assert.strictEqual(r.task.dateKey, '2026-03-05');
    assert.strictEqual(r.task.title, '复习');

    const r2 = parse('3月5日 2026-04-01 冲突');
    assert.strictEqual(r2.task.dateKey, '2026-04-01');
  });
});
