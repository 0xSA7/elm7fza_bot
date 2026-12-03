// ═══ v47: اختبارات العملات المتعددة في دفتر الديون ═══
// المشكلة الحقيقية: استلاف 28.66 USD كان بيتجمع مع رصيد الجنيه رقم واحد
// → دلوقتي كل عملة خانة لوحدها في الحساب والعرض، من غير أي تحويل

test('fmt: الكسور بتظهر (28.66) والأعداد تفضل منسقة (1,500)', function () {
  expect(TextUtils.fmt(28.66)).toBe('28.66');
  expect(TextUtils.fmt(1500)).toBe('1,500');
  expect(TextUtils.fmt(2000)).toBe('2,000');
  expect(TextUtils.fmt(100)).toBe('100');
});

test('debtBook: استلاف EGP واستلاف USD لنفس الشخص = خانتين منفصلتين', function () {
  const repo = AppContext.txRepo();
  repo.add(new Transaction({ date: '2026-11-19', amount: 100, kind: 'loan_in', category: 'Zaki', messageId: 9601 }));
  repo.add(new Transaction({ date: '2026-11-20', amount: 28.66, kind: 'loan_in', category: 'Zaki',
                             currency: 'USD', messageId: 9602 }));
  const book = AppContext.finance().debtBook();
  expect(book.owed['Zaki'].EGP).toBe(100);
  expect(book.owed['Zaki'].USD).toBe(28.66);
  // مش رقم واحد مخلوط: 100 + 28.66 = 128.66 كان هيظهر بالظبط كده قبل الإصلاح
  expect(book.owed['Zaki'].EGP + book.owed['Zaki'].USD).not.toBe(book.owed['Zaki'].EGP);
});

test('سداد USD بينقص من USD بس والجنيه مايتلمسش', function () {
  const repo = AppContext.txRepo();
  repo.add(new Transaction({ date: '2026-11-21', amount: 50, kind: 'repay_out', category: 'Zaki',
                             currency: 'USD', messageId: 9603 }));
  const book = AppContext.finance().debtBook();
  expect(book.owed['Zaki'].USD).toBe(28.66 - 50);   // بالسالب: سدد أكتر من المطلوب بالدولار
  expect(book.owed['Zaki'].EGP).toBe(100);          // الجنيه زي ما هو بالظبط
});

test('debtsReport: سطر الشخص فيه العملتين منفصلين جنب بعض', function () {
  // نرجّع رصيد الدولار لهدوء العرض: سلفة تانية بالدولار
  const repo = AppContext.txRepo();
  repo.add(new Transaction({ date: '2026-11-22', amount: 200, kind: 'loan_in', category: 'Zaki',
                             currency: 'USD', messageId: 9604 }));
  const rep = String(AppContext.finance().debtsReport());
  expect(rep.indexOf('Zaki')).not.toBe(-1);
  expect(rep.indexOf('100 EGP')).not.toBe(-1);
  expect(rep.indexOf('178.66 USD')).not.toBe(-1);   // 28.66 - 50 + 200
});

test('debtsReport: صافي الفرق بيتحسب لكل عملة في سطر لوحدها', function () {
  const repo = AppContext.txRepo();
  repo.add(new Transaction({ date: '2026-11-23', amount: 40, kind: 'loan_out', category: 'Sami', messageId: 9605 }));
  const rep = String(AppContext.finance().debtsReport());
  // Zaki عليه 100 EGP + 178.66 USD، وSami عليه السلف لصاحبه: 40 EGP
  expect(rep.indexOf('60 EGP')).not.toBe(-1);        // 100 - 40 بالجنيه
  expect(rep.indexOf('178.66 USD')).not.toBe(-1);    // الدولار لوحده من غير خصم
});

test('addMonthsIso: نفس يوم الشهر الجاي + تثبيت آخر يوم في الشهر الأقصر', function () {
  expect(DateUtils.addMonthsIso('2026-12-05', 1)).toBe('2027-01-05');
  expect(DateUtils.addMonthsIso('2026-11-30', 1)).toBe('2026-12-30');
  expect(DateUtils.addMonthsIso('2027-01-31', 1)).toBe('2027-02-28');   // فبراير أقصر
  expect(DateUtils.addMonthsIso('2026-12-05', -1)).toBe('2026-11-05');
});

// ═══ v48: فصل العملات في كل تقارير الفترة ═══
// الجنيه في الأرقام الرئيسية، والدولار سطر مستقل · مفيش أي دمج ولا تحويل

// خدمة معزولة بمستودع وهمي عشان الحسابات تفضل مضمونة مهما اتراكم من باقي التيستات
function isolatedFinance(rows) {
  const fakeTx = { getAll: function () { return rows; }, add: function () {} };
  const fakeBudgets = { getAll: function () { return {}; } };
  return new FinanceService(fakeTx, fakeBudgets, AppContext.lang(), null);
}

test('report: الجنيه رئيسي والدولار سطر مستقل · الصافي مش مخلوط', function () {
  const fin = isolatedFinance([
    new Transaction({ date: '2026-11-20', amount: 100, kind: 'expense', category: 'Food', messageId: 9850 }),
    new Transaction({ date: '2026-11-20', amount: 28.66, kind: 'expense', category: 'Personal', currency: 'USD', messageId: 9851 }),
    new Transaction({ date: '2026-11-20', amount: 2000, kind: 'income', category: 'Salary', messageId: 9852 }),
    new Transaction({ date: '2026-11-20', amount: 28.66, kind: 'loan_in', category: 'Hassan', currency: 'USD', messageId: 9853 })
  ]);
  const rep = fin.report('تقرير اختبار', function () { return true; });
  // الأرقام الرئيسية بالجنيه خالص
  expect(rep.indexOf('2,000 EGP')).not.toBe(-1);      // الدخل
  expect(rep.indexOf('100 EGP')).not.toBe(-1);        // الصرف
  expect(rep.indexOf('+1,900 EGP')).not.toBe(-1);     // الصافي بالجنيه
  expect(rep.indexOf('1,928.66')).toBe(-1);           // الدمج ممنوع نهائياً
  // سطر الدولار المستقل + حركة الدين بالدولار
  expect(rep.indexOf('USD')).not.toBe(-1);
  expect(rep.indexOf('28.66')).not.toBe(-1);
  expect(rep.indexOf('استلاف: 28.66 USD')).not.toBe(-1);
  // توزيع التصنيفات بالجنيه بس: مفيش Personal جوه التوزيع (هو بالدولار)
  const distAt = rep.indexOf('التوزيع');
  expect(rep.indexOf('Personal', distAt)).toBe(-1);
});

test('today(): صرف الدولار النهارده سطر لوحده جنب تصنيفات الجنيه', function () {
  const fin = isolatedFinance([
    new Transaction({ date: DateUtils.today(), amount: 50, kind: 'expense', category: 'Food', messageId: 9854 }),
    new Transaction({ date: DateUtils.today(), amount: 28.66, kind: 'expense', category: 'Personal', currency: 'USD', messageId: 9855 })
  ]);
  const t = String(fin.today());
  expect(t.indexOf('50')).not.toBe(-1);          // أكل الجنيه
  expect(t.indexOf('💵 USD: 28.66')).not.toBe(-1);   // الدولار سطر مستقل
});

test('monthlyTrend: كل شهر بيوري USD جنبه لو فيه حركة دولار', function () {
  const fin = isolatedFinance([
    new Transaction({ date: DateUtils.month() + '-05', amount: 300, kind: 'expense', category: 'Food', messageId: 9856 }),
    new Transaction({ date: DateUtils.month() + '-06', amount: 28.66, kind: 'expense', category: 'Personal', currency: 'USD', messageId: 9857 })
  ]);
  const tr = String(fin.monthlyTrend(1));
  expect(tr.indexOf('300')).not.toBe(-1);        // الجنيه في الرئيسي
  expect(tr.indexOf('USD')).not.toBe(-1);        // الدولار جنب الشهر
});

test('budgetWarnings: مصروف USD مش بيعدّي على حد الجنيه', function () {
  const txs = [
    new Transaction({ date: DateUtils.today(), amount: 400, kind: 'expense', category: 'Food', messageId: 9858 }),
    new Transaction({ date: DateUtils.today(), amount: 300, kind: 'expense', category: 'Food', currency: 'USD', messageId: 9859 })
  ];
  const fakeBudgets = { getAll: function () { return { Food: 500 }; } };
  const fin = new FinanceService({ getAll: function () { return txs; }, add: function () {} },
    fakeBudgets, AppContext.lang(), null);
  const w = fin.budgetWarnings(txs);
  // 400/500 = 80% (تحذير أصفر) · لو الدولار اتلم كان هيبقى 140% أحمر
  expect(w.indexOf('80%')).not.toBe(-1);
  expect(w.indexOf('🚨')).toBe(-1);
});

test('search: الإجمالي بيظهر لكل عملة لوحدها', function () {
  const fin = isolatedFinance([
    new Transaction({ date: '2026-11-20', amount: 100, kind: 'expense', category: 'Food', note: 'موبايل', messageId: 9860 }),
    new Transaction({ date: '2026-11-21', amount: 28.66, kind: 'expense', category: 'Personal', currency: 'USD', note: 'موبايل', messageId: 9861 })
  ]);
  const rep = String(fin.search('موبايل'));
  expect(rep.indexOf('100 EGP')).not.toBe(-1);
  expect(rep.indexOf('28.66 USD')).not.toBe(-1);
  expect(rep.indexOf(' + ')).not.toBe(-1);       // العملتين جنب بعض من غير جمع
  expect(rep.indexOf('128.66')).toBe(-1);
});

test('الداشبورد: معادلات دفتر الديون فيها شرط العملة والديون القديمة', function () {
  // بيانات ديون ثابتة في مستودع وهمي عشان نفحص المعادلات المكتوبة في الشيت
  const fakeRepo = { getAll: function () { return [
    new Transaction({ date: '2026-10-01', amount: 2000, kind: 'loan_in', category: 'Hassan', messageId: 9870 }),
    new Transaction({ date: '2026-10-02', amount: 1000, kind: 'loan_in_off', category: 'Hassan', messageId: 9871 }),
    new Transaction({ date: '2026-10-03', amount: 28.66, kind: 'loan_in', category: 'Hassan', currency: 'USD', messageId: 9872 }),
    new Transaction({ date: '2026-10-04', amount: 500, kind: 'repay_out', category: 'Hassan', messageId: 9873 })
  ]; } };
  const dash = new DashboardService({ getAll: function () { return []; }, open: function () {} },
    fakeRepo, AppContext.runwayRepo());
  dash.build();

  // اقرأ اللي اتكتب في تاب الداشبورد
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Dashboard');
  const cells = sh.getRange(1, 11, 6, 6).getValues();
  let formulas = '';
  cells.forEach(function (row) { row.forEach(function (c) { formulas += String(c) + '\n'; }); });

  // 💱 شرط العملة موجود في معادلات الدين
  expect(formulas.indexOf('"EGP"')).not.toBe(-1);
  expect(formulas.indexOf('"USD"')).not.toBe(-1);
  expect(formulas.indexOf('I Owe (EGP)')).not.toBe(-1);
  // 🔶 الديون القديمة (off-book) محسوبة مع العادية · الرقم بقى زي /debts
  expect(formulas.indexOf('loan_in_off')).not.toBe(-1);
});

test('الداشبورد: الملخص الشهري بيجمع بالعملة الأساسية بس', function () {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Dashboard');
  const head = sh.getRange(2, 1, 3, 4).getValues();
  let incomeFormula = String(head[1][1]);
  expect(incomeFormula.indexOf('"income"')).not.toBe(-1);
  expect(incomeFormula.indexOf('"EGP"')).not.toBe(-1);   // شرط العملة اتضاف
});

test('تسمية الدخل اتصلحت: «مرتب + إضافي» بدل «دخل حر»', function () {
  const label = I18n.t('income', 'ar');
  expect(label.indexOf('مرتب')).not.toBe(-1);
  expect(label.indexOf('دخل حر (بدون السلف)')).toBe(-1);
});
