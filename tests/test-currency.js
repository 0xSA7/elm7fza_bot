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
