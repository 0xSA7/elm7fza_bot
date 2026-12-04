// ═══ v50: اختبارات الخطة التكيفية ═══
// المحرك بخطوات خطة التصميم §7: سداد → ادخار → أساسيات وصحة من متوسط آخر
// 3 دورات + احتياطي → عزومات وخروجات بنسب تاريخية → الفائض احتياطي →
// تقريب 5% والمجموع 100 · والعجز: السداد للحد الأدنى وبعدين تناسب مع أرضية.
// الحسابات على شيت رملي معزول عشان أرقامها مضبوطة بالظبط.

let __planSbSeq = 0;
function planSandbox(props) {
  __planSbSeq++;
  const txRepo = new TransactionRepository();
  txRepo.name = 'Plan SB' + __planSbSeq + ' TX';
  const runway = new RunwayRepository();
  runway.name = 'Plan SB' + __planSbSeq + ' RW';
  const fin = new FinanceService(txRepo, AppContext.budgetRepo(), AppContext.lang(), runway);
  const plan = new PlanService(txRepo, runway, fin, props || null);
  return { txRepo: txRepo, runway: runway, fin: fin, plan: plan };
}

function byKey(plan) {
  const out = {};
  plan.rows.forEach(function (r) { out[r.key] = r; });
  return out;
}

test('v50: التوصيل · PlanService + AppContext.plan + /plan auto + إعدادات ADAPTIVE', function () {
  expect(typeof PlanService).toBe('function');
  expect(typeof AppContext.plan().buildAdaptivePlan).toBe('function');
  expect(typeof AppContext.plan().healthMetrics).toBe('function');
  expect(typeof adaptivePlanCommand).toBe('function');
  expect(typeof AppContext.dispatcher().deps.plan).toBe('object');
  expect(CONFIG.ADAPTIVE.DEBT_PCT).toBe(25);
  expect(CONFIG.ADAPTIVE.DEBT_MIN_EGP).toBe(500);
  expect(CONFIG.ADAPTIVE.SAVINGS_PCT).toBe(5);
  expect(CONFIG.ADAPTIVE.RESERVE_PCT).toBe(15);
});

test('v50: مثال خطة التصميم · مرتب 15,920 وديون 24,450 ونوفمبر الفعلي', function () {
  const sb = planSandbox();
  const s = DateUtils.today(-35), e = DateUtils.today(-6);
  sb.runway.set(s, e, 15920);
  sb.txRepo.add(new Transaction({ date: s, amount: 15920, kind: 'income',
    category: 'Salary', messageId: 25001 }));
  // صرف نوفمبر الفعلي بالتصنيفات (basics 4,960 · health 1,500 · treats 775 · outings 345)
  const seed = [
    ['Food', 2000], ['Groceries', 1000], ['Utilities', 500], ['Transport', 400],
    ['Home', 300], ['Other', 760], ['Health', 1500], ['Gifts', 775], ['Outings', 345]
  ];
  seed.forEach(function (x, i) {
    sb.txRepo.add(new Transaction({ date: DateUtils.today(-30 + i), amount: x[1],
      kind: 'expense', category: x[0], messageId: 25002 + i }));
  });
  // دين 24,450 جنيه (اللي عليا)
  sb.txRepo.add(new Transaction({ date: s, amount: 24450, kind: 'loan_in',
    category: 'الأم', messageId: 25020 }));

  const plan = sb.plan.buildAdaptivePlan(15920);
  expect(plan).not.toBeNull();
  expect(plan.salary).toBe(15920);
  const b = byKey(plan);
  expect(b.debt.amount).toBe(3980);        // max(500, 25%) = 3,980
  expect(b.debt.pct).toBe(25);
  expect(b.savings.amount).toBe(796);      // 5%
  expect(b.savings.pct).toBe(5);
  expect(b.basics.amount).toBe(5572);      // 4,960 × 1.15 → 35% مقربة
  expect(b.basics.pct).toBe(35);
  expect(b.health.amount).toBe(1592);      // 1,500 × 1.15 → 10%
  expect(b.health.pct).toBe(10);
  expect(b.treats.amount).toBe(796);       // 775 × 1.15 → 5% (حد أدنى للتقريب)
  expect(b.treats.pct).toBe(5);
  expect(b.outings.amount).toBe(796);      // 345 × 1.15 → 5% (حد أدنى للتقريب)
  expect(b.outings.pct).toBe(5);
  expect(b.reserve.amount).toBe(2388);     // الفائض كله
  expect(b.reserve.pct).toBe(15);
  // مجموع النسب 100 بالظبط ومفيش تحذيرات
  const sum = plan.rows.reduce(function (t, r) { return t + r.pct; }, 0);
  expect(sum).toBe(100);
  expect(plan.warnings.length).toBe(0);
  // الديون بتتقفل في ≈ 6.1 شهر (24,450 ÷ 3,980)
  expect(plan.monthsToClear).toBe(6.1);
  expect(plan.debtTotal).toBe(24450);
});

test('v50: الدورات المقفولة بس بتدخل المتوسطات، والشغالة لأ', function () {
  const sb = planSandbox();
  sb.runway.set(DateUtils.today(-70), DateUtils.today(-40), 8000);   // مقفولة (خلصت)
  sb.txRepo.add(new Transaction({ date: DateUtils.today(-65), amount: 8000, kind: 'income',
    category: 'Salary', messageId: 25030 }));
  sb.txRepo.add(new Transaction({ date: DateUtils.today(-60), amount: 1000, kind: 'expense',
    category: 'Food', messageId: 25031 }));
  sb.runway.set(DateUtils.today(-39), DateUtils.today(-9), 9000);    // مقفولة
  sb.txRepo.add(new Transaction({ date: DateUtils.today(-35), amount: 9000, kind: 'income',
    category: 'Salary', messageId: 25032 }));
  sb.txRepo.add(new Transaction({ date: DateUtils.today(-30), amount: 500, kind: 'expense',
    category: 'Food', messageId: 25033 }));
  sb.txRepo.add(new Transaction({ date: DateUtils.today(-10), amount: 300, kind: 'expense',
    category: 'Health', messageId: 25034 }));   // برة الشباك المقفول التاني (بعد نهايته؟ -10 داخل -39..-9)
  sb.runway.set(DateUtils.today(-5), DateUtils.today(+25), 7000);   // شغالة: مش في المتوسطات
  sb.txRepo.add(new Transaction({ date: DateUtils.today(-2), amount: 400, kind: 'expense',
    category: 'Food', messageId: 25035 }));

  const hist = sb.plan.cyclesHistory();
  expect(hist.length).toBe(2);
  expect(hist[0].income).toBe(9000);       // الأحدث الأول
  expect(hist[1].income).toBe(8000);
  // مصاريف السماح جوه الشباك بس
  expect(hist[0].spent.Food).toBe(500);
  expect(hist[0].spent.Health).toBe(300);
  expect(hist[1].spent.Food).toBe(1000);
});

test('v50: العجز · السداد للحد الأدنى الأول وبعدين تناسب الأساسيات مع أرضية', function () {
  const sb = planSandbox();
  sb.runway.set(DateUtils.today(-35), DateUtils.today(-6), 5000);
  sb.txRepo.add(new Transaction({ date: DateUtils.today(-34), amount: 5000, kind: 'income',
    category: 'Salary', messageId: 25040 }));
  sb.txRepo.add(new Transaction({ date: DateUtils.today(-30), amount: 4000, kind: 'expense',
    category: 'Food', messageId: 25041 }));     // أساسيات 4,000
  sb.txRepo.add(new Transaction({ date: DateUtils.today(-30), amount: 200, kind: 'expense',
    category: 'Health', messageId: 25042 }));   // صحة 200
  sb.txRepo.add(new Transaction({ date: DateUtils.today(-30), amount: 10000, kind: 'loan_in',
    category: 'المتجر', messageId: 25043 }));   // ديون 10,000

  const plan = sb.plan.buildAdaptivePlan(5000);
  const b = byKey(plan);
  expect(plan.warnings).toEqual(['debtMin', 'tightened']);
  expect(b.debt.amount).toBe(500);              // اتنزل للحد الأدنى
  expect(b.basics.amount).toBe(4000);           // 4,047 مقربة 80%
  expect(b.basics.pct).toBe(80);
  expect(b.health.amount).toBe(250);
  expect(b.treats.amount).toBe(0);              // الترفيه صفر في العجز
  expect(b.outings.amount).toBe(0);
  expect(b.reserve.amount).toBe(0);
  const sum = plan.rows.reduce(function (t, r) { return t + r.pct; }, 0);
  expect(sum).toBe(100);
});

test('v50: من غير تاريخ ومن غير ديون · النسب الافتراضية 45/10/7/8 والفائض احتياطي', function () {
  const sb = planSandbox();
  const plan = sb.plan.buildAdaptivePlan(10000);
  const b = byKey(plan);
  expect(b.debt.amount).toBe(0);                // مفيش ديون
  expect(b.savings.amount).toBe(500);
  expect(b.basics.amount).toBe(4500);
  expect(b.health.amount).toBe(1000);
  expect(b.treats.amount).toBe(500);            // 7% بتتقرب لأقرب 5% = 5%
  expect(b.outings.amount).toBe(1000);          // 8% بتتقرب لأقرب 5% = 10%
  expect(b.reserve.amount).toBe(2500);
  expect(plan.monthsToClear).toBeNull();
  expect(plan.warnings.length).toBe(0);
  const sum = plan.rows.reduce(function (t, r) { return t + r.pct; }, 0);
  expect(sum).toBe(100);
});

test('v50: مفيش مرتب ولا تاريخ → null (محتاجين /salary الأول)', function () {
  const sb = planSandbox();
  expect(sb.plan.buildAdaptivePlan()).toBeNull();
  expect(sb.plan.buildAdaptivePlan(0)).toBeNull();
});

test('v50: الديون بالدولار بره الخطة (الخطة بالجنيه) بس بتتلم كعلم', function () {
  const sb = planSandbox();
  sb.txRepo.add(new Transaction({ date: DateUtils.today(-10), amount: 28.66, kind: 'loan_in',
    category: 'شليب', currency: 'USD', messageId: 25050 }));
  const plan = sb.plan.buildAdaptivePlan(8000);
  expect(byKey(plan).debt.amount).toBe(0);      // الدولار مش داخل في السداد
  expect(plan.foreignDebts).toBe(1);
  expect(plan.debtTotal).toBe(0);
});

test('v50: الإعدادات من Script Properties بتغلب CONFIG', function () {
  const fakeProps = {
    getProperty: function (k) {
      return k === 'ADAPTIVE_DEBT_PCT' ? '30' : (k === 'ADAPTIVE_DEBT_MIN_EGP' ? '1000' : null);
    }
  };
  const sb = planSandbox(fakeProps);
  sb.txRepo.add(new Transaction({ date: DateUtils.today(-10), amount: 5000, kind: 'loan_in',
    category: 'الوالد', messageId: 25060 }));
  const plan = sb.plan.buildAdaptivePlan(10000);
  expect(byKey(plan).debt.amount).toBe(3000);   // 30% بدل 25%
  // والحد الأدنى من البروبيرتي كمان
  expect(sb.plan.opt('DEBT_MIN_EGP', 500)).toBe(1000);
});

test('v50: المؤشرات · السماح الآمن وتوقع النهاية وDTI والادخار', function () {
  const sb = planSandbox();
  sb.runway.set(DateUtils.today(-5), DateUtils.today(+25), 10000);
  sb.txRepo.add(new Transaction({ date: DateUtils.today(-5), amount: 10000, kind: 'income',
    category: 'Salary', messageId: 25070 }));
  sb.txRepo.add(new Transaction({ date: DateUtils.today(-2), amount: 1000, kind: 'expense',
    category: 'Food', messageId: 25071 }));     // معيشة اتصرفت
  sb.txRepo.add(new Transaction({ date: DateUtils.today(-1), amount: 200, kind: 'expense',
    category: 'Gifts', messageId: 25072 }));    // معيشة كمان

  const plan = sb.plan.buildAdaptivePlan(10000);   // من غير تاريخ: معيشة 7,000
  const met = sb.plan.healthMetrics(plan);
  expect(met.daysLeft).toBe(26);
  // متبقي المعيشة 7,000 - 1,200 = 5,800 ÷ 26 يوم = 223.08
  expect(Math.round(met.safeDaily)).toBe(223);
  // remaining 8,800 - (223.08 × 26 = 5,800) = 3,000
  expect(Math.round(met.projected)).toBe(3000);
  expect(met.dtiPct).toBe(0);
  expect(met.savingsPct).toBe(5);
});

test('v50: المؤشرات مع ديون · DTI = نسبة السداد من المرتب', function () {
  const sb = planSandbox();
  sb.txRepo.add(new Transaction({ date: DateUtils.today(-10), amount: 20000, kind: 'loan_in',
    category: 'الأم', messageId: 25080 }));
  const plan = sb.plan.buildAdaptivePlan(10000);
  const met = sb.plan.healthMetrics(plan);
  expect(met.dtiPct).toBe(25);
  expect(met.savingsPct).toBe(5);
  expect(met.safeDaily).toBeNull();             // مفيش عداد شغال → مفيش سماح يومي
});

test('v50: /plan auto بيrenders الخطة كاملة بالمؤشرات', function () {
  const deps = AppContext.dispatcher().deps;
  __mockFetchLog.calls = [];
  AppContext.commands().run('plan', deps,
    { chat: { id: 'test' }, message_id: 25090, text: '/plan auto 15920' }, 'auto 15920');
  const sent = __mockFetchLog.calls.map(function (c) { return c.payload; }).join('\n');
  expect(sent).toContain('الخطة التكيفية');
  expect(sent).toContain('سداد ديون');
  expect(sent).toContain('أساسيات');
  expect(sent).toContain('مؤشرات الصحة');
  expect(sent).toContain('نسبة الادخار');
  expect(sent).toContain('/plan auto');
});

test('v50: /plan auto من غير أي مرتب متاح → رسالة توجيه مش أرقام', function () {
  // الشيت المشترك فيه عداد شغال من الاختبارات اللي فاتت → نستخدم sandbox نظيف
  const sb = planSandbox();
  expect(sb.plan.buildAdaptivePlan()).toBeNull();
  // والأمر نفسه: /plan بـ auto في ريجستري الأوامر شغال (اتغطى فوق) ·
  // الرسالة التوجيهية بترجع من الخدمة لما مفيش مرتب
  const lang = AppContext.lang().get();
  expect(I18n.t('planAutoNoSalary', lang)).toContain('/salary');
});
