// ═══ v47: اختبارات عداد المرتب (بيفتح لوحده من الدخل) وخطة الصرف ═══
// القاعدة: أول دخل EGP ينزل والعداد مقفول أو خلص → عداد شهر جديد
// من تاريخ القبض لنفس يوم الشهر الجاي، ومعاه خطة صرف بالنسب

test('getActive: العداد اللي يومه عدّى مش شغال حتى لو الصف لسه «active»', function () {
  const rw = AppContext.runwayRepo();
  rw.set(DateUtils.today(-10), DateUtils.today(-1), 0);   // خلص امبارح
  expect(rw.getActive()).toBeNull();
  expect(rw.hasAny()).toBe(true);                          // في صفوف، بس منتهية
  expect(rw.refreshAmount(AppContext.txRepo())).toBeNull(); // المنتهي مش بيتحدث
});

test('maybeOpenFromIncome: من غير عداد → يفتح شهر كامل من أقدم دخل', function () {
  const rw = AppContext.runwayRepo();
  rw.closeAll();
  const incomes = [
    new Transaction({ date: DateUtils.today(-2), amount: 15000, kind: 'income', category: 'Salary' }),
    new Transaction({ date: DateUtils.today(-1), amount: 500, kind: 'income', category: 'Free Money' })
  ];
  const opened = rw.maybeOpenFromIncome(incomes);
  expect(opened).not.toBeNull();
  expect(opened.start).toBe(DateUtils.today(-2));                 // أقدم دخل هو البداية
  expect(opened.end).toBe(DateUtils.addMonthsIso(DateUtils.today(-2), 1));
  expect(opened.amount).toBe(15500);                              // مجموع الدخل
  expect(rw.getActive().start).toBe(DateUtils.today(-2));
  expect(rw.maybeOpenFromIncome([])).toBeNull();                  // مفيش دخل → مفيش فتح
});

test('maybeOpenFromIncome: عداد شغال → مش بيفتح جديد والدخل بيتحسب جواه', function () {
  const rw = AppContext.runwayRepo();
  const repo = AppContext.txRepo();
  rw.set(DateUtils.today(-2), DateUtils.today(+27), 0);
  const tx = new Transaction({ date: DateUtils.today(), amount: 2000, kind: 'income',
                               category: 'Salary', messageId: 9621 });
  repo.add(tx);
  expect(rw.maybeOpenFromIncome([tx])).toBeNull();                // عداد شغال = مفيش فتح
  expect(AppContext.finance().runwayStatus().inSince).toBe(2000); // بيتحسب جواه عادي
  // نظافة: شيل دخل التيست ده عشان مايلوثش حسابات اللي بعده
  repo.deleteRows(repo.findByMessageId(9621));
  rw.closeAll();
});

test('save: دخل مع عداد مقفول → بانر الفتح والخطة فوق رسالة الحفظ', function () {
  const fin = AppContext.finance();
  const rw = AppContext.runwayRepo();
  rw.closeAll();
  const text = String(fin.save([new Transaction({
    date: DateUtils.today(), amount: 10000, kind: 'income',
    category: 'Salary', messageId: 9630 })]));
  expect(text.indexOf('اتسجلت')).not.toBe(-1);          // الحفظ نفسه موجود
  expect(text.indexOf('العداد فتح لوحده')).not.toBe(-1); // 🛫 البانر فوق
  expect(text.indexOf('أساسيات 5,500')).not.toBe(-1);    // 📋 55% من 10,000
  expect(rw.getActive()).not.toBeNull();                 // فعلاً فيه عداد شغال دلوقتي
});

test('planStatus: القبض بيتقسم بالنسب والمصاريف تتوزع على المجموعات', function () {
  const repo = AppContext.txRepo();
  const fin = AppContext.finance();
  repo.add(new Transaction({ date: DateUtils.today(), amount: 1000, kind: 'expense',
                             category: 'Food', messageId: 9631 }));
  repo.add(new Transaction({ date: DateUtils.today(), amount: 300, kind: 'expense',
                             category: 'Transport', messageId: 9632 }));
  const plan = fin.runwayPlanStatus();
  expect(plan.income).toBe(10000);
  const byKey = {};
  plan.buckets.forEach(function (b) { byKey[b.key] = b; });
  expect(byKey.basics.pct).toBe(55);
  expect(byKey.basics.budget).toBe(5500);
  expect(byKey.basics.spent >= 1000).toBe(true);         // أكل اليوم كله جوه أساسيات
  expect(byKey.transport.budget).toBe(1000);
  expect(byKey.transport.spent >= 300).toBe(true);
  expect(byKey.basics.over).toBe(false);
  expect(plan.buckets.length).toBe(5);
});

test('planStatus: مجموعة عدّت نصيبها → over + تحذير في الديجست اليومي', function () {
  const repo = AppContext.txRepo();
  repo.add(new Transaction({ date: DateUtils.today(), amount: 6000, kind: 'expense',
                             category: 'Food', messageId: 9633 }));
  const plan = AppContext.finance().runwayPlanStatus();
  const basics = plan.buckets.filter(function (b) { return b.key === 'basics'; })[0];
  expect(basics.spent >= 7000).toBe(true);
  expect(basics.over).toBe(true);
  expect(String(AppContext.finance().today()).indexOf('عدّيت الخطة')).not.toBe(-1);
});

test('/plan: تعديل النسب بيتحفظ، والأرقام الغلط بتترفض، وreset بيرجع الافتراضي', function () {
  const deps = AppContext.dispatcher().deps;
  const fin = AppContext.finance();
  const msg = { chat: { id: 'test' }, message_id: 9634, text: '/plan 50 10 10 15 15' };
  AppContext.commands().run('plan', deps, msg, '50 10 10 15 15');
  let pcts = fin.runwayPlan().map(function (b) { return b.pct; });
  expect(pcts).toEqual([50, 10, 10, 15, 15]);
  const basics = fin.runwayPlanStatus().buckets.filter(function (b) { return b.key === 'basics'; })[0];
  expect(basics.budget).toBe(5000);                       // 50% من 10,000

  // مجموع 60 مش 100 → رفض والقيمة القديمة تفضل
  AppContext.commands().run('plan', deps, msg, '30 5 10 15 15');
  pcts = fin.runwayPlan().map(function (b) { return b.pct; });
  expect(pcts).toEqual([50, 10, 10, 15, 15]);

  AppContext.commands().run('plan', deps, msg, 'reset');
  pcts = fin.runwayPlan().map(function (b) { return b.pct; });
  expect(pcts).toEqual([55, 5, 10, 15, 15]);
});

test('الديجست بعد ما العداد خلص: بينتظر المرتب بدل أرقام الشهر الميت', function () {
  const rw = AppContext.runwayRepo();
  rw.closeAll();                                          // كله done، مفيش شغال
  const digest = String(AppContext.finance().today());
  expect(digest.indexOf('هيتفتح لوحده')).not.toBe(-1);    // ⏳ رسالة الانتظار
  expect(digest.indexOf('ميزانية بكرة')).toBe(-1);        // مفيش قسمة على صفر
});

test('addMonthsIso: تكملة تغطية الحدود (سنة كاملة)', function () {
  expect(DateUtils.addMonthsIso('2026-06-15', 6)).toBe('2026-12-15');
  expect(DateUtils.addMonthsIso('2026-12-31', 1)).toBe('2027-01-31');
  expect(DateUtils.addMonthsIso('2027-02-28', 1)).toBe('2027-03-28');
});
