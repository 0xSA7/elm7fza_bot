// ═══ v48: اختبارات المرتب ودورة المرتب ═══
// اليوم والمبلغ متغيرين: /salary بيقفل الدورة القديمة ويفتح واحدة جديدة من تاريخ القبض،
// و /cycle بيحسب الفترة من مرتب لمرتب بدل إطار الشهر الميلادي المضلل

test('الأوامر: salary و cycle و import مسجلين في الرجستري', function () {
  const map = AppContext.commands().map;
  ['salary', 'cycle', 'import'].forEach(function (c) {
    expect(typeof map[c]).toBe('function');
  });
});

test('/salary 8400: دخل مرتب + الدورة القديمة بتتقفل والجديدة بتفتح من النهارده', function () {
  const repo = AppContext.txRepo();
  const rw = AppContext.runwayRepo();
  const deps = AppContext.dispatcher().deps;

  // عداد قديم شغال (مفروض يتقفل)
  rw.set(DateUtils.today(-40), DateUtils.today(-10), 0);
  const before = repo.getAll().length;

  AppContext.commands().run('salary', deps,
    { chat: { id: 'test' }, message_id: 9700, text: '/salary 8400' }, '8400');

  const rows = repo.findByMessageId(9700);
  expect(rows.length).toBe(1);
  expect(rows[0].tx.kind).toBe('income');
  expect(rows[0].tx.category).toBe('Salary');
  expect(rows[0].tx.amount).toBe(8400);
  expect(rows[0].tx.currency).toBe('EGP');
  expect(rows[0].tx.date).toBe(DateUtils.today());

  // الدورة الجديدة من النهارده لحد نفس اليوم الشهر الجاي
  const active = rw.getActive();
  expect(active).not.toBeNull();
  expect(active.start).toBe(DateUtils.today());
  expect(active.end).toBe(DateUtils.addMonthsIso(DateUtils.today(), 1));

  // القديم بقى done
  let dones = 0;
  rw.readAll().forEach(function (r) { if (String(r[0]) === 'done') dones++; });
  expect(dones).toBeGreaterThanOrEqual(1);
  expect(repo.getAll().length).toBe(before + 1);
});

test('/salary 7000 بتاريخ صريح: الدورة تبدأ من تاريخ القبض مش من النهارده', function () {
  const repo = AppContext.txRepo();
  const rw = AppContext.runwayRepo();
  const deps = AppContext.dispatcher().deps;
  const payDay = DateUtils.today(-3);   // مرتب نزل من ٣ أيام

  AppContext.commands().run('salary', deps,
    { chat: { id: 'test' }, message_id: 9701, text: '/salary 7000 ' + payDay },
    '7000 ' + payDay);

  const rows = repo.findByMessageId(9701);
  expect(rows.length).toBe(1);
  expect(rows[0].tx.date).toBe(payDay);

  const active = rw.getActive();
  expect(active).not.toBeNull();
  expect(active.start).toBe(payDay);                          // الدورة من تاريخ القبض
  expect(active.end).toBe(DateUtils.addMonthsIso(payDay, 1)); // لحد نفس اليوم الشهر الجاي
});

test('/salary بمبلغ غلط أو ناقص: مفيش حاجة تتسجل', function () {
  const repo = AppContext.txRepo();
  const deps = AppContext.dispatcher().deps;
  const before = repo.getAll().length;

  AppContext.commands().run('salary', deps,
    { chat: { id: 'test' }, message_id: 9702, text: '/salary' }, '');
  AppContext.commands().run('salary', deps,
    { chat: { id: 'test' }, message_id: 9703, text: '/salary abc' }, 'abc');

  expect(repo.getAll().length).toBe(before);            // ولا صف
  expect(repo.findByMessageId(9702).length).toBe(0);
  expect(repo.findByMessageId(9703).length).toBe(0);
});

test('🔒 إعادة نفس رسالة /salary (إعادة محاولة من الطابور) مش بتكرر', function () {
  const repo = AppContext.txRepo();
  const deps = AppContext.dispatcher().deps;
  const msg = { chat: { id: 'test' }, message_id: 9704, text: '/salary 9000' };

  AppContext.commands().run('salary', deps, msg, '9000');
  const after1 = repo.getAll().length;
  AppContext.commands().run('salary', deps, msg, '9000');
  expect(repo.getAll().length).toBe(after1);
  expect(repo.findByMessageId(9704).length).toBe(1);
});

test('💰 عمود Amount في شيت العداد = القبض الفعلي بعد /salary', function () {
  const rw = AppContext.runwayRepo();
  const v = rw.refreshAmount(AppContext.txRepo());
  expect(v).not.toBeNull();
  expect(v).toBeGreaterThanOrEqual(9000);   // مرتبات التيست داخلين في الحساب
});

test('/cycle: تقرير الدورة بيغطي فترة العداد وبعنوان الدورة', function () {
  // نافذة معزولة بعيدة عن بيانات باقي التيستات
  const repo = AppContext.txRepo();
  const rw = AppContext.runwayRepo();
  const s = DateUtils.today(50), e = DateUtils.today(80);
  rw.set(s, e, 0);
  repo.add(new Transaction({ date: s, amount: 1000, kind: 'income',
                             category: 'Salary', messageId: 9710 }));
  repo.add(new Transaction({ date: DateUtils.today(52), amount: 200, kind: 'expense',
                             category: 'Food', messageId: 9711 }));
  repo.add(new Transaction({ date: s, amount: 28.66, kind: 'loan_in', category: 'Zaki',
                             currency: 'USD', messageId: 9712 }));

  const rep = String(AppContext.finance().cycleReport());
  expect(rep.indexOf('دورة المرتب')).not.toBe(-1);     // العنوان بإطار الدورة
  expect(rep.indexOf('1,000')).not.toBe(-1);           // دخل الدورة
  expect(rep.indexOf('200')).not.toBe(-1);             // صرف الدورة
  expect(rep.indexOf('28.66 USD')).not.toBe(-1);       // 💱 الاستلاف بالدولار سطر مستقل
  expect(rep.indexOf('استلاف: 28.66 USD')).not.toBe(-1);

  // رجّع عداد شغال للي بعدين
  rw.set(DateUtils.today(-5), DateUtils.today(25), 0);
});

test('/cycle من غير عداد: رسالة توجيه لـ /salary مش /runway', function () {
  const rw = AppContext.runwayRepo();
  rw.closeAll();
  const rep = String(AppContext.finance().cycleReport());
  expect(rep.indexOf('/salary')).not.toBe(-1);
  // رجّع عداد شغال تاني (نظافة للي جاي)
  rw.set(DateUtils.today(-5), DateUtils.today(25), 0);
});

test('البرومبت: فيه تلميحات العزومات وهدايا ومنع التقريب (28.66)', function () {
  const p = String(AppContext.ai().buildPrompt('عزومة امبارح'));
  expect(p.indexOf('عزومة/عزمت/ضيافة/وليمة→Gifts')).not.toBe(-1);
  expect(p.indexOf('NEVER round')).not.toBe(-1);
  expect(p.indexOf('28.66 stays 28.66')).not.toBe(-1);
});
