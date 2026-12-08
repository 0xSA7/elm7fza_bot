// ═══ v60: اختبارات الميزانية الهجينة ═══
// نظام المالك (جدول 5/12): Zero-Based + Pay Yourself First + مظاريف مستقلة +
// انهيار جليدي للديون · التخصيص والحسابات على شيت رملي معزول عشان الأرقام
// مضبوطة بالظبط، والأمر نفسه بيتستدعى بـ deps مخصوصة من غير لمس الشيت المشترك.

let __hybSeq = 0;
function fakeProps() {
  const store = {};
  return {
    getProperty: function (k) { return (k in store) ? store[k] : null; },
    setProperty: function (k, v) { store[k] = String(v); },
    deleteProperty: function (k) { delete store[k]; }
  };
}
function hybSandbox(props) {
  __hybSeq++;
  const txRepo = new TransactionRepository();
  txRepo.name = 'Hybrid SB' + __hybSeq + ' TX';
  const runway = new RunwayRepository();
  runway.name = 'Hybrid SB' + __hybSeq + ' RW';
  const budgetRepo = new BudgetRepository();
  budgetRepo.name = 'Hybrid SB' + __hybSeq + ' BUD';
  const fin = new FinanceService(txRepo, budgetRepo, AppContext.lang(), runway);
  const budget = new BudgetService(txRepo, runway, fin, props || fakeProps());
  return { txRepo: txRepo, runway: runway, budgetRepo: budgetRepo, fin: fin, budget: budget };
}
// deps مخصوصة للأمر: كل حاجة معزولة، والارسال بيتسجل
function hybDeps(sb) {
  const sent = [];
  return {
    sent: sent,
    telegram: { send: function (chat, text, extra) { sent.push(String(text)); } },
    lang: AppContext.lang(), budget: sb.budget, finance: sb.fin,
    budgets: sb.budgetRepo,
    log: AppContext.logRepo()
  };
}
function addTx(sb, o) {
  sb.txRepo.add(new Transaction(Object.assign({ date: DateUtils.today() }, o)));
}
function byKey(st) {
  const out = {};
  st.buckets.forEach(function (b) { out[b.key] = b; });
  return out;
}

test('v60: التوصيل · BudgetService + AppContext.budgetService + /budget في الريجستري والمنيو والفيتشر', function () {
  expect(typeof BudgetService).toBe('function');
  expect(typeof AppContext.budgetService().status).toBe('function');
  expect(typeof AppContext.dispatcher().deps.budget).toBe('object');
  expect(typeof budgetCommand).toBe('function');
  expect(typeof AppContext.commands().map.budget).toBe('function');
  expect(FeatureFlags.isEnabled('hybrid_budget')).toBe(true);
  expect(CONFIG.FEATURES.OPTIONAL.hybrid_budget.def).toBe(true);
  expect(CONFIG.VERSION).toBeGreaterThanOrEqual(60);   // v61: the version moved on, v60 stays wired
  expect(typeof CHANGELOG[60]).toBe('string');
});

test('v60: جدول المالك · التقسيم بيغطي كل تصنيفات الصرف مرة واحدة بالظبط', function () {
  const bk = CONFIG.HYBRID.BUCKETS;
  expect(bk.length).toBe(6);
  const needs = bk.filter(function (b) { return b.key === 'needs'; })[0].cats;
  const luxury = bk.filter(function (b) { return b.key === 'luxury'; })[0].cats;
  const expenseCats = CONFIG.DEFAULT_CATEGORIES.filter(function (c) {
    return ['Salary', 'Free Money', 'Own Money'].indexOf(c) === -1;
  });
  const union = needs.concat(luxury);
  expenseCats.forEach(function (c) {
    expect(union.indexOf(c)).not.toBe(-1);          // كل تصنيف له مظروف
    expect(union.filter(function (x) { return x === c; }).length).toBe(1);   // ومرة واحدة بس
  });
  // مجموع النسب الافتراضية 100 بالظبط
  expect(bk.reduce(function (s, b) { return s + b.pct; }, 0)).toBe(100);
  // الترتيب بترتيب جدول المالك (لتعديل /budget 35 5 20 20 10 10)
  expect(bk.map(function (b) { return b.pct; }).join(' ')).toBe('35 5 20 20 10 10');
});

test('v60: مثال المالك الحقيقي · دخل 25,500 وصرف 3,690 وسداد 12,050', function () {
  const sb = hybSandbox();
  sb.runway.set(DateUtils.today(-5), DateUtils.today(+25), 25500);
  addTx(sb, { amount: 25500, kind: 'income', category: 'Salary', messageId: 26001 });
  addTx(sb, { amount: 2000, kind: 'expense', category: 'Food', messageId: 26002 });
  addTx(sb, { amount: 410, kind: 'expense', category: 'Groceries', messageId: 26003 });
  addTx(sb, { amount: 1280, kind: 'expense', category: 'Outings', messageId: 26004 });
  addTx(sb, { amount: 12050, kind: 'repay_out', category: 'Vendor', messageId: 26005 });

  const st = sb.budget.status();
  expect(st).not.toBeNull();
  expect(st.income).toBe(25500);
  const b = byKey(st);
  // التخصيص: 35% من 25,500 = 8,925 وهكذا
  expect(b.needs.allocated).toBe(8925);
  expect(b.luxury.allocated).toBe(1275);
  expect(b.debt.allocated).toBe(5100);
  expect(b.emergency.allocated).toBe(5100);
  expect(b.goals.allocated).toBe(2550);
  expect(b.wealth.allocated).toBe(2550);
  // الفعلي: الاحتياجات 2,410 والرفاهية 1,280 والديون 12,050
  expect(b.needs.actual).toBe(2410);
  expect(b.luxury.actual).toBe(1280);
  expect(b.debt.actual).toBe(12050);
  // النسب: 27% · 100% 🚨 · 236% 💪 (السداد الزيادة مكسب مش إنذار)
  expect(Math.round(b.needs.used)).toBe(27);
  expect(Math.round(b.luxury.used)).toBe(100);
  expect(Math.round(b.debt.used)).toBe(236);
  expect(b.needs.mark).toContain('✅');
  expect(b.luxury.mark).toContain('🚨');
  expect(b.debt.mark).toContain('💪');
  // المجموعات: 60% محجوزين و40% للعيش
  expect(st.pyfPct).toBe(60);
  expect(st.livePct).toBe(40);
  expect(st.pyfAmt).toBe(15300);
  expect(st.liveAmt).toBe(10200);
  // أهداف الادخار الثلاثة (طوارئ + أهداف + ثروة) = 10,200
  expect(st.saveTarget).toBe(10200);
  // الفلوس الفاضية فعلاً: 25,500 − 3,690 − 12,050 = 9,760
  expect(st.remaining).toBe(9760);
});

test('v60: سطر الحقيقة · العداد الصادق بيتحسب من نفس الدورة', function () {
  const sb = hybSandbox();
  sb.runway.set(DateUtils.today(-5), DateUtils.today(+25), 10000);
  addTx(sb, { amount: 10000, kind: 'income', category: 'Salary', messageId: 26010 });
  addTx(sb, { amount: 1500, kind: 'expense', category: 'Food', messageId: 26011 });
  const st = sb.budget.status();
  expect(st.remaining).toBe(8500);
});

test('v60: مظاريف الادخار · المخصصات الصافية هي «اتحجز فعلياً» وفك التخصيص بيخصم', function () {
  const sb = hybSandbox();
  sb.runway.set(DateUtils.today(-5), DateUtils.today(+25), 10000);
  addTx(sb, { amount: 10000, kind: 'income', category: 'Salary', messageId: 26020 });
  addTx(sb, { amount: 2000, kind: 'earmark', category: 'طوارئ', messageId: 26021 });
  addTx(sb, { amount: 500, kind: 'earmark_out', category: 'طوارئ', messageId: 26022 });
  const st = sb.budget.status();
  expect(st.saved).toBe(1500);              // 2,000 − 500
  expect(st.saveTarget).toBe(4000);         // 20% + 10% + 10% من 10,000
});

test('v60: عملة تانية ومشتريات بسلفة بره المظاريف (قواعد v49)', function () {
  const sb = hybSandbox();
  sb.runway.set(DateUtils.today(-5), DateUtils.today(+25), 10000);
  addTx(sb, { amount: 10000, kind: 'income', category: 'Salary', messageId: 26030 });
  addTx(sb, { amount: 500, kind: 'expense', category: 'Food', currency: 'USD', messageId: 26031 });
  addTx(sb, { amount: 700, kind: 'expense', category: 'Food', source: 'loan', messageId: 26032 });
  const st = sb.budget.status();
  expect(st.income).toBe(10000);
  expect(byKey(st).needs.actual).toBe(0);   // الدولار والسلفة مش صرف من المرتب
});

test('v60: من غير عداد · الشهر الحالي هو الشباك (Zero-Based على أي دخل)', function () {
  const sb = hybSandbox();                  // مفيش runway
  addTx(sb, { amount: 6000, kind: 'income', category: 'Free Money', messageId: 26040 });
  addTx(sb, { amount: 1000, kind: 'expense', category: 'Utilities', messageId: 26041 });
  const st = sb.budget.status();
  expect(st.window.isCycle).toBe(false);
  expect(st.income).toBe(6000);
  expect(st.remaining).toBeNull();          // مفيش عداد → مفيش سطر حقيقة
  expect(byKey(st).needs.allocated).toBe(2100);
});

test('v60: مفيش دخل → رسالة توجيه مش أرقام', function () {
  const sb = hybSandbox();
  expect(sb.budget.status()).toBeNull();
  expect(sb.budget.report('ar')).toContain('/salary');
});

test('v60: تعديل النسب · 6 أرقام مجموعها 100 بالترتيب، والصفر مسموح', function () {
  const sb = hybSandbox();
  expect(sb.budget.setRatios([40, 10, 0, 25, 15, 10])).toBe(true);   // مفيش ديون → صفر للسداد
  const st1 = hybStatusWith(sb);
  expect(byKey(st1).debt.pct).toBe(0);
  expect(byKey(st1).debt.allocated).toBe(0);
  expect(byKey(st1).needs.pct).toBe(40);
  // مجموع غلط أو عدد غلط أو سالب → رفض
  expect(sb.budget.setRatios([40, 10, 0, 25, 15])).toBe(false);
  expect(sb.budget.setRatios([40, 10, 0, 25, 15, 20])).toBe(false);
  expect(sb.budget.setRatios([-40, 10, 0, 25, 65, 40])).toBe(false);
  // reset بيرجع الجدول
  sb.budget.resetRatios();
  const st2 = hybStatusWith(sb);
  expect(byKey(st2).debt.pct).toBe(20);
});
function hybStatusWith(sb) {
  sb.runway.set(DateUtils.today(-5), DateUtils.today(+25), 10000);
  addTx(sb, { amount: 10000, kind: 'income', category: 'Salary', messageId: 26050 });
  return sb.budget.status();
}

test('v60: قيمة تالفة في BUDGET_RATIOS → الجدول الافتراضي بصمت', function () {
  const props = fakeProps();
  props.setProperty('BUDGET_RATIOS', 'not json at all');
  const sb = hybSandbox(props);
  const bk = sb.budget.buckets();
  expect(bk.map(function (b) { return b.pct; }).join(' ')).toBe('35 5 20 20 10 10');
});

test('v60: الانهيار الجليدي · الأغلى تكلفة أول، والتساوي بالرصيد الأكبر', function () {
  const sb = hybSandbox();
  addTx(sb, { amount: 5000, kind: 'loan_in', category: 'Vendor', messageId: 26060 });
  addTx(sb, { amount: 3000, kind: 'loan_in', category: 'عم حسن', messageId: 26061 });
  addTx(sb, { amount: 7000, kind: 'loan_in', category: 'صاحبي', messageId: 26062 });
  sb.budget.setRate('Vendor', 10);
  sb.budget.setRate('صاحبي', 5);
  const ava = sb.budget.avalanche();
  expect(ava.length).toBe(3);
  expect(ava[0].name).toBe('Vendor');       // 10%/شهر
  expect(ava[1].name).toBe('صاحبي');        // 5%/شهر
  expect(ava[2].name).toBe('عم حسن');       // بدون تكلفة · آخر القايمة
  expect(ava[0].rate).toBe(10);
  expect(ava[2].rate).toBe(0);
  // مسح التكلفة بيرجعه لآخر القايمة
  sb.budget.setRate('Vendor', 0);
  const ava2 = sb.budget.avalanche();
  expect(ava2[0].name).toBe('صاحبي');
  expect(Object.keys(sb.budget.rates()).length).toBe(1);   // Vendor اتشال
});

test('v60: دين بالدولار بره الانهيار (الترتيب بالجنيه بس) والتكلفة بالاسم القياسي', function () {
  const sb = hybSandbox();
  addTx(sb, { amount: 28.66, kind: 'loan_in', category: 'شليب', currency: 'USD', messageId: 26070 });
  addTx(sb, { amount: 1000, kind: 'loan_in', category: 'المتجر', messageId: 26071 });
  sb.budget.setRate('المتجر', 7);
  const ava = sb.budget.avalanche();
  expect(ava.length).toBe(1);               // الدولار مش معاه
  expect(ava[0].name).toBe('المتجر');
});

test('v60: /budget بيرندر التقرير الكامل · عناوين المظاريف والأرقام والعلامات', function () {
  const sb = hybSandbox();
  sb.runway.set(DateUtils.today(-5), DateUtils.today(+25), 25500);
  addTx(sb, { amount: 25500, kind: 'income', category: 'Salary', messageId: 26080 });
  addTx(sb, { amount: 2410, kind: 'expense', category: 'Food', messageId: 26081 });
  addTx(sb, { amount: 1280, kind: 'expense', category: 'Outings', messageId: 26082 });
  addTx(sb, { amount: 12050, kind: 'repay_out', category: 'Vendor', messageId: 26083 });
  // دين قديم قبل الدورة: الرصيد الحالي 20,000 − 12,050 = 7,950 (دفتر الديون كله العمر)
  addTx(sb, { amount: 20000, kind: 'loan_in', category: 'Vendor',
    date: DateUtils.today(-40), messageId: 26086 });
  sb.budget.setRate('Vendor', 10);

  const d = hybDeps(sb);
  budgetCommand(d, { chat: { id: 't' }, message_id: 26085, text: '/budget' }, '');
  const out = d.sent.join('\n');
  expect(out).toContain('الميزانية الهجينة');
  expect(out).toContain('ادفع لنفسك الأول');
  expect(out).toContain('60% = 15,300');
  expect(out).toContain('صندوق الطوارئ 20%: 5,100');
  expect(out).toContain('سداد الديون 20%: 5,100');
  expect(out).toContain('سددت 12,050');
  expect(out).toContain('الاحتياجات والالتزامات 35%: 8,925');
  expect(out).toContain('الرفاهية 5%: 1,275');
  expect(out).toContain('الانهيار الجليدي');
  expect(out).toContain('ابدأ بيه');
  expect(out).toContain('فاضل معاك في العداد فعلاً: 9,760');
  expect(out).toContain('/budget 35 5 20 20 10 10');
});

test('v60: /budget بدون تكلفة → إرشاد الانهيار بدل الترتيب', function () {
  const sb = hybSandbox();
  sb.runway.set(DateUtils.today(-5), DateUtils.today(+25), 10000);
  addTx(sb, { amount: 10000, kind: 'income', category: 'Salary', messageId: 26090 });
  addTx(sb, { amount: 3000, kind: 'loan_in', category: 'Vendor', messageId: 26091 });
  const d = hybDeps(sb);
  budgetCommand(d, { chat: { id: 't' }, message_id: 26092, text: '/budget' }, '');
  const out = d.sent.join('\n');
  expect(out).toContain('/budget rate');
});

test('v60: أوامر التعديل · النسب وreset وrate (بالعربي والإنجليزي)', function () {
  const sb = hybSandbox();
  const d = hybDeps(sb);
  budgetCommand(d, { chat: { id: 't' }, message_id: 26100, text: '/budget 40 10 0 25 15 10' }, '40 10 0 25 15 10');
  expect(d.sent.pop()).toContain('اتعدلت');
  budgetCommand(d, { chat: { id: 't' }, message_id: 26101, text: '/budget 40 10' }, '40 10');
  expect(d.sent.pop()).toContain('6 نسب');
  budgetCommand(d, { chat: { id: 't' }, message_id: 26102, text: '/budget reset' }, 'reset');
  expect(d.sent.pop()).toContain('افتراضي');
  budgetCommand(d, { chat: { id: 't' }, message_id: 26103, text: '/budget rate عم حسن 2.5' }, 'rate عم حسن 2.5');
  expect(d.sent.pop()).toContain('2.5%');
  expect(sb.budget.rates()['عم حسن']).toBe(2.5);
  budgetCommand(d, { chat: { id: 't' }, message_id: 26104, text: '/budget rate عم حسن off' }, 'rate عم حسن off');
  expect(d.sent.pop()).toContain('اتشالت');
  expect(Object.keys(sb.budget.rates()).length).toBe(0);
  budgetCommand(d, { chat: { id: 't' }, message_id: 26105, text: '/budget rate' }, 'rate');
  expect(d.sent.pop()).toContain('/budget rate');
});

test('v60: الفيتشر مقفول → رسالة featureOff، والملخص الليلي بياخد سطر الميزانية', function () {
  const sb = hybSandbox();
  sb.runway.set(DateUtils.today(-5), DateUtils.today(+25), 10000);
  addTx(sb, { amount: 10000, kind: 'income', category: 'Salary', messageId: 26110 });
  addTx(sb, { amount: 2800, kind: 'expense', category: 'Food', messageId: 26111 });     // 2,800/3,500 = 80% ⚠️
  addTx(sb, { amount: 750, kind: 'expense', category: 'Outings', messageId: 26112 });   // 750/500 = 150% 🚨

  // سطر الملخص: المظاريف اللي بتتصرف بس + الديون
  const line = sb.budget.digestLine('ar');
  expect(line).toContain('الميزانية');
  expect(line).toContain('الاحتياجات والالتزامات 80% ⚠️');
  expect(line).toContain('الرفاهية 150% 🚨');
  expect(line).toContain('سداد الديون 0% ⏳');

  // القفل: /features hybrid_budget off → الأمر بيرد featureOff
  FeatureFlags.set('hybrid_budget', false);
  const d = hybDeps(sb);
  budgetCommand(d, { chat: { id: 't' }, message_id: 26113, text: '/budget' }, '');
  expect(d.sent.pop()).toContain('مقفول');
  FeatureFlags.set('hybrid_budget', true);    // نظافة للفايلات اللي بعدينا
});

test('v60: تاب Budgets القديم · لو فيه حدود بتظهر تحت التقرير مش تلغيها', function () {
  const sb = hybSandbox();
  sb.runway.set(DateUtils.today(-5), DateUtils.today(+25), 10000);
  addTx(sb, { amount: 10000, kind: 'income', category: 'Salary', messageId: 26120 });
  sb.budgetRepo.append(['Food', 2000]);           // حد قديم في تاب Budgets
  const d = hybDeps(sb);
  budgetCommand(d, { chat: { id: 't' }, message_id: 26121, text: '/budget' }, '');
  const out = d.sent.join('\n');
  expect(out).toContain('الميزانية الهجينة');   // التقرير الأساسي شغال
  // القسم القديم ظهر لأن فيه حدود: العنوان + محتوى التقرير القديم نفسه
  expect(out).toContain('ميزانيات التصنيفات');
  expect(out).toContain('Food');
  expect(out).toContain('2,000');
});
