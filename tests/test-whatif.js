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
  // 📅 v66: الأقساط اتبنت وبقت فيتشر حقيقي · والكريديت لسه على اللوحة
  expect(FeatureFlags.set('installments', true)).toBe(true);
  expect(FeatureFlags.set('credit_card', true)).toBe(true);       // v67: بقى فيتشر حقيقي
  const menu = CONFIG.COMMAND_MENU.map(function (c) { return c.command; });
  expect(menu.indexOf('whatif')).not.toBe(-1);
  expect(menu.indexOf('zakat')).not.toBe(-1);
  expect(CONFIG.VERSION).toBe(67);
  expect(typeof CHANGELOG[62]).toBe('string');
  expect(typeof CHANGELOG[63]).toBe('string');
  expect(typeof CHANGELOG[64]).toBe('string');
  expect(typeof CHANGELOG[65]).toBe('string');   // 🆕 v65
  expect(typeof CHANGELOG[66]).toBe('string');   // 🆕 v66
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

// ═══ v65: المحاكاة بالكلام + إصلاح السالب المكرر (لوج 9/12) ═══

// عقل محلي مزيف: بيفهم «اكل 300» كصف أكل · زي IntentRouter الحقيقي
function wiBrain() {
  return { norm: function (s) { return String(s); },
           quickEntry: function (t) {
             return { type: 'tx', transactions: [new Transaction({
               date: DateUtils.today(), amount: 300, kind: 'expense', category: 'Food' })] };
           } };
}
// AI مزيف: بيفهم الجملة الطويلة كصف واحد (زي ما الاستخراج بيرجع من Gemini)
function wiAi(list) {
  return { processText: function (t, id) {
    return new ExtractionResult({ is_transaction: true, transactions: list }, t, id);
  } };
}

test('v65: إصلاح السالب المكرر · «لو --2,000» مستحيلة في كروت الصدمة', function () {
  const sb = wiSandbox();
  wiOwnerCycle(sb);
  const d = wiDeps(sb);
  whatifCommand(d, wiMsg, '-2000');
  expect(d.sent.length).toBe(1);
  expect(d.sent[0].indexOf('--')).toBe(-1);              // 🐛 العلامة مرة واحدة بس
  expect(d.sent[0].indexOf('لو -2,000')).not.toBe(-1);   // وبالعربي بالمرة
  whatifCommand(d, wiMsg, '+5000');
  expect(d.sent[d.sent.length - 1].indexOf('--')).toBe(-1);
});

test('v65: كلام حر بالمخ المحلي · «/whatif اكل 300» → نفس كارت الصدمة من غير كتابة', function () {
  const sb = wiSandbox();
  wiOwnerCycle(sb);
  const d = wiDeps(sb);
  d.brain = wiBrain();
  let aiCalled = false;
  d.ai = { processText: function () { aiCalled = true; return null; } };
  whatifCommand(d, wiMsg, 'اكل 300');
  expect(d.sent.length).toBe(1);
  expect(aiCalled).toBe(false);                          // المحلي كفى · صفر توكنز
  expect(d.sent[0].indexOf('Food') !== -1).toBe(true);   // الصف المفهوم ظاهر
  expect(d.sent[0].indexOf('9,460') !== -1).toBe(true);  // 9,760 - 300
  expect(d.sent[0].indexOf('محاكاة بس') !== -1).toBe(true);
  expect(d.txRepoCount()).toBe(3);                       // ولا صف اتكتب
});

test('v65: جملة المالك نفسها · «اشتريت مساحة تخزين وماوس ب 5000ج» من الـ AI', function () {
  const sb = wiSandbox();
  wiOwnerCycle(sb);
  const d = wiDeps(sb);
  let heard = '';
  d.ai = { processText: function (t, id) { heard = t;
    return new ExtractionResult({ is_transaction: true,
      transactions: [{ amount: 5000, kind: 'expense', category: 'Electronics',
                      note: 'مساحة تخزين وماوس' }] }, t, id);
  } };
  const text = 'اشتريت مساحة تخزين وماوس ب 5000ج';
  whatifCommand(d, wiMsg, text);
  expect(heard).toBe(text);                              // الجملة راحت للـ AI زي ما هي
  expect(d.sent.length).toBe(1);
  const out = d.sent[0];
  expect(out.indexOf('4,760') !== -1).toBe(true);        // 9,760 - 5,000
  // البوابة المقفولة: تصنيف مش في القايمة → «غيره» بعلامة مراجعة (زي الرد بالحفظ بالظبط)
  expect(out.indexOf('Electronics')).toBe(-1);
  expect(out.indexOf('Other') !== -1).toBe(true);
  expect(out.indexOf('⚠️') !== -1).toBe(true);
  expect(out.indexOf('لو -5,000') !== -1).toBe(true);    // 🐛 سالمة السالب في المسار الجديد
  expect(out.indexOf('--')).toBe(-1);
  expect(d.txRepoCount()).toBe(3);                       // الشيت لسه زي ما هو
});

test('v65: كام حركة في جملة واحدة · المجموع الصافي في كارت واحد', function () {
  const sb = wiSandbox();
  wiOwnerCycle(sb);
  const d = wiDeps(sb);
  d.ai = wiAi([{ amount: 3000, kind: 'expense', category: 'Electronics' },
               { amount: 690, kind: 'expense', category: 'Food' }]);
  whatifCommand(d, wiMsg, 'اشتريت لابتوب 3000 واكلت 690');
  const out = d.sent[0];
  expect(out.indexOf('6,070') !== -1).toBe(true);        // 9,760 - 3,690
  expect(out.indexOf('لو -3,690') !== -1).toBe(true);    // الصافي بعلامة واحدة
  expect(out.split('•').length - 1).toBe(2);              // الصفين المفهومين ظاهرين
});

test('v65: برة العداد بالتصميم · القرض ومشترياته → الصافي صفر من غير كارت صدمة', function () {
  const sb = wiSandbox();
  wiOwnerCycle(sb);
  const d = wiDeps(sb);
  d.ai = wiAi([{ amount: 5000, kind: 'loan_in', category: 'Mom' }]);
  whatifCommand(d, wiMsg, 'استلفت من امي 5000');
  const out = d.sent[0];
  expect(out.indexOf('صفر') !== -1).toBe(true);
  expect(out.indexOf('لو +') !== -1).toBe(false);      // مفيش كارت صدمة خالص
  expect(d.txRepoCount()).toBe(3);
});

test('v65: العملة التانية · برة عدّاد الجنيه بس بملاحظة صريحة', function () {
  const sb = wiSandbox();
  wiOwnerCycle(sb);
  const d = wiDeps(sb);
  d.ai = wiAi([{ amount: 500, kind: 'expense', category: 'Electronics' },
               { amount: 30, kind: 'expense', category: 'Food', currency: 'USD' }]);
  whatifCommand(d, wiMsg, 'اشتريت موبايل 500 وساندوتش 30 دولار');
  const out = d.sent[0];
  expect(out.indexOf('9,260') !== -1).toBe(true);        // 9,760 - 500 بس
  expect(out.indexOf('1 حركة بعملة تانية') !== -1).toBe(true);
});

test('v65: كلام من غير رقم · مفيش نداء AI أصلاً ولوحة الاستخدام زي ما هي', function () {
  const sb = wiSandbox();
  wiOwnerCycle(sb);
  const d = wiDeps(sb);
  let aiCalled = false;
  d.ai = { processText: function () { aiCalled = true; return null; } };
  whatifCommand(d, wiMsg, 'ازيك يابوت');
  expect(aiCalled).toBe(false);
  expect(d.sent[0].indexOf('/whatif +2000') !== -1).toBe(true);   // اللوحة
});

test('v65: كلام حر من غير دورة · طلب المرتب، ومفيش كتابة برضه', function () {
  const sb = wiSandbox();                                // مفيش runway
  const d = wiDeps(sb);
  d.ai = wiAi([{ amount: 5000, kind: 'expense', category: 'Electronics' }]);
  whatifCommand(d, wiMsg, 'اشتريت موبايل 5000');
  expect(d.sent[0].indexOf('/salary') !== -1).toBe(true);
  expect(d.txRepoCount()).toBe(0);
});

test('v65: rowsCashDelta · مرآة العداد الصادق لكل نوع حركة', function () {
  const sb = wiSandbox();                                // أي sandbox · الدالة نقية
  const rows = [
    new Transaction({ date: DateUtils.today(), amount: 1000, kind: 'income', category: 'Salary' }),
    new Transaction({ date: DateUtils.today(), amount: 300, kind: 'expense', category: 'Food' }),
    new Transaction({ date: DateUtils.today(), amount: 200, kind: 'repay_out', category: 'Mom' }),
    new Transaction({ date: DateUtils.today(), amount: 150, kind: 'loan_out', category: 'Mom' }),
    new Transaction({ date: DateUtils.today(), amount: 80, kind: 'repay_in', category: 'Mom' }),
    new Transaction({ date: DateUtils.today(), amount: 500, kind: 'loan_in', category: 'Mom' }),
    new Transaction({ date: DateUtils.today(), amount: 700, kind: 'expense', category: 'Electronics', source: 'loan' }),
    new Transaction({ date: DateUtils.today(), amount: 900, kind: 'hold_in', category: 'Hassan' }),
    new Transaction({ date: DateUtils.today(), amount: 400, kind: 'hold_out', category: 'Hassan' }),
    new Transaction({ date: DateUtils.today(), amount: 2000, kind: 'earmark', category: 'موبايل' }),
    new Transaction({ date: DateUtils.today(), amount: 600, kind: 'earmark_out', category: 'موبايل' }),
    new Transaction({ date: DateUtils.today(), amount: 250, kind: 'preauth', category: 'فندق' }),
    new Transaction({ date: DateUtils.today(), amount: 50, kind: 'preauth_out', category: 'فندق' }),
    new Transaction({ date: DateUtils.today(), amount: 20, kind: 'expense', category: 'Coffee', currency: 'USD' })
  ];
  const net = sb.fin.rowsCashDelta(rows);
  // 1000 - 300 - 200 - 150 + 80 + 0 + 0 - 900 + 400 - 2000 + 600 - 250 + 50 = -1,670
  expect(net.delta).toBe(-1670);
  expect(net.foreign).toBe(1);
  // صف واحد من كل نوع بيتحرك بالظبط زي ما runwayStatus بيحسبه
  expect(sb.fin.rowsCashDelta([rows[0]]).delta).toBe(1000);
  expect(sb.fin.rowsCashDelta([rows[1]]).delta).toBe(-300);
  expect(sb.fin.rowsCashDelta([rows[4]]).delta).toBe(80);
  expect(sb.fin.rowsCashDelta([rows[5]]).delta).toBe(0);      // القرض بره العداد
  expect(sb.fin.rowsCashDelta([rows[6]]).delta).toBe(0);      // ومشترياته كمان
  expect(sb.fin.rowsCashDelta([rows[7]]).delta).toBe(-900);   // الأمانة بتقفل من المتاح
  expect(sb.fin.rowsCashDelta([rows[8]]).delta).toBe(400);    // ورجوعها بيفتح
  expect(sb.fin.rowsCashDelta([rows[13]]).delta).toBe(0);     // الدولار عدّاده لوحده
  expect(sb.fin.rowsCashDelta([rows[13]]).foreign).toBe(1);
});
