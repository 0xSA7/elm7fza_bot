// ═══ v62: اختبارات المحاكاة (/whatif) ═══
// ثلاث وضعيات: صدمة فلوس ±N على العداد، مرتب افتراضي (الخطة والمظاريف)،
// وسماح يومي افتراضي · كلها أرقام محسوبة، مفيش أي كتابة في الشيت.

let __wiSeq = 0;
function wiSandbox() {
  __wiSeq++;
  const txRepo = new TransactionRepository();
  txRepo.name = 'WhatIf SB' + __wiSeq + ' TX';
  const runway = new RunwayRepository();
  runway.name = 'WhatIf SB' + __wiSeq + ' RW';
  const budgetRepo = new BudgetRepository();
  budgetRepo.name = 'WhatIf SB' + __wiSeq + ' BUD';
  const fin = new FinanceService(txRepo, budgetRepo, AppContext.lang(), runway);
  const plan = new PlanService(txRepo, runway, fin, null);
  const budget = new BudgetService(txRepo, runway, fin, null);
  return { txRepo: txRepo, runway: runway, fin: fin, plan: plan, budget: budget };
}
function wiDeps(sb) {
  const sent = [];
  return {
    sent: sent, txRepoCount: function () { return sb.txRepo.readAll().length; },
    telegram: { send: function (chat, text, extra) { sent.push(String(text)); } },
    lang: AppContext.lang(), finance: sb.fin, plan: sb.plan, budget: sb.budget,
    log: AppContext.logRepo()
  };
}
function wiAdd(sb, o) {
  sb.txRepo.add(new Transaction(Object.assign({ date: DateUtils.today() }, o)));
}
// دورة صاحب الشيت: باقي 9,760 · 26 يوم متبقي (عدّاء من -5 لـ +25)
function wiOwnerCycle(sb) {
  sb.runway.set(DateUtils.today(-5), DateUtils.today(+25), 25500);
  wiAdd(sb, { amount: 25500, kind: 'income', category: 'Salary', messageId: 62001 });
  wiAdd(sb, { amount: 3690, kind: 'expense', category: 'Food', messageId: 62002 });
  wiAdd(sb, { amount: 12050, kind: 'repay_out', category: 'Vendor', messageId: 62003 });
}
const wiMsg = { chat: { id: 1 }, message_id: 800 };

test('v62: التوصيل · /whatif و/zakat في الريجستري والمنيو والفيتشرات', function () {
  expect(typeof whatifCommand).toBe('function');
  expect(typeof zakatCommand).toBe('function');
  expect(typeof AppContext.commands().map.whatif).toBe('function');
  expect(typeof AppContext.commands().map.zakat).toBe('function');
  expect(FeatureFlags.isEnabled('whatif')).toBe(true);
  expect(FeatureFlags.isEnabled('zakat')).toBe(true);
  expect(CONFIG.FEATURES.OPTIONAL.whatif.soon === undefined).toBe(true);
  expect(CONFIG.FEATURES.OPTIONAL.zakat.soon === undefined).toBe(true);
  // 🅿️ v63: الحجز المسبق اتبنى وبقى فيتشر حقيقي
  expect(FeatureFlags.isEnabled('preauth')).toBe(true);
  expect(CONFIG.FEATURES.OPTIONAL.preauth.soon === undefined).toBe(true);
  // والجاي على اللوحة قبل ما يتبنى (طلب المالك 9/12)
  expect(FeatureFlags.set('installments', true)).toBe('soon');
  expect(FeatureFlags.set('credit_card', true)).toBe('soon');
  const menu = CONFIG.COMMAND_MENU.map(function (c) { return c.command; });
  expect(menu.indexOf('whatif')).not.toBe(-1);
  expect(menu.indexOf('zakat')).not.toBe(-1);
  expect(CONFIG.VERSION).toBe(64);
  expect(typeof CHANGELOG[62]).toBe('string');
  expect(typeof CHANGELOG[63]).toBe('string');
  expect(typeof CHANGELOG[64]).toBe('string');
});

test('v62: صدمة الفلوس · /whatif -2000 على مثال صاحب الشيت (باقي 9,760)', function () {
  const sb = wiSandbox();
  wiOwnerCycle(sb);
  const st = sb.fin.runwayStatus();
  expect(st.remaining).toBe(9760);
  const sim = sb.fin.simulateCash(-2000);
  expect(sim.remaining).toBe(7760);
  expect(sim.allowed).toBe(7760 / st.daysLeft);
  expect(sim.daysToZero).not.toBe(null);
  expect(sim.projEnd < st.remaining).toBe(true);       // الصدمة بتضر التوقعات
  // الأمر نفسه: الواقع + الأرقام الجديدة
  const d = wiDeps(sb);
  whatifCommand(d, wiMsg, '-2000');
  expect(d.sent.length).toBe(1);
  expect(d.sent[0].indexOf('9,760') !== -1).toBe(true);      // الواقع
  expect(d.sent[0].indexOf('7,760') !== -1).toBe(true);      // الباقي الجديد
  expect(d.sent[0].indexOf('2,000') !== -1).toBe(true);      // قيمة الصدمة
  expect(d.txRepoCount()).toBe(3);                           // مفيش أي كتابة
});

test('v62: صدمة موجبة · /whatif +5000 ترفع الباقي والسماح', function () {
  const sb = wiSandbox();
  wiOwnerCycle(sb);
  const sim = sb.fin.simulateCash(5000);
  expect(sim.remaining).toBe(14760);
  expect(sim.projEnd > sb.fin.runwayStatus().remaining).toBe(true);
});

test('v62: المرتب الافتراضي · /whatif salary 30000 = الخطة التكيفية + المظاريف بنسب المالك', function () {
  const sb = wiSandbox();
  wiOwnerCycle(sb);
  const d = wiDeps(sb);
  whatifCommand(d, wiMsg, 'salary 30000');
  expect(d.sent.length).toBe(1);
  const out = d.sent[0];
  expect(out.indexOf('30,000') !== -1).toBe(true);
  // مظاريف النظام: 35% من 30,000 = 10,500 و 20% = 6,000 و 10% = 3,000
  expect(out.indexOf('10,500') !== -1).toBe(true);
  expect(out.indexOf('6,000') !== -1).toBe(true);
  expect(out.indexOf('3,000') !== -1).toBe(true);
  // الخطة التكيفية: 25% سداد ديون (دين 12,050) = 7,500
  expect(out.indexOf('7,500') !== -1).toBe(true);
  expect(out.indexOf('سداد') !== -1).toBe(true);
});

test('v62: السماح اليومي · /whatif day 300: 9,760 تكفي 32 يوم', function () {
  const sb = wiSandbox();
  wiOwnerCycle(sb);
  const sim = sb.fin.simulateDaily(300);
  expect(sim.days).toBe(32);                       // floor(9760/300)
  const d = wiDeps(sb);
  whatifCommand(d, wiMsg, 'day 300');
  expect(d.sent[0].indexOf('32') !== -1).toBe(true);
  expect(d.sent[0].indexOf('300') !== -1).toBe(true);
});

test('v62: من غير دورة · صدمة الفلوس بتقول سجّل المرتب، والاستخدام بيظهر', function () {
  const sb = wiSandbox();                          // مفيش runway
  const d = wiDeps(sb);
  whatifCommand(d, wiMsg, '-500');
  expect(d.sent[0].indexOf('/salary') !== -1).toBe(true);
  whatifCommand(d, wiMsg, '');
  expect(d.sent[d.sent.length - 1].indexOf('/whatif') !== -1).toBe(true);
});

test('v62: الفيتشر مقفول · الرفض المهذب من غير أي حساب', function () {
  const sb = wiSandbox();
  wiOwnerCycle(sb);
  const d = wiDeps(sb);
  FeatureFlags.set('whatif', false);
  whatifCommand(d, wiMsg, '-2000');
  FeatureFlags.set('whatif', true);
  expect(d.sent.length).toBe(1);
  expect(d.sent[0].indexOf('/features') !== -1).toBe(true);
});
