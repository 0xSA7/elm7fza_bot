// ═══ v48: اختبارات الاستيراد الجماعي (ورقة قديمة / فوروارد / CSV) ═══
// الطبقة المحلية الأول (صفر توكنز)، والسطور الحرة تدفععة AI واحدة،
// وكل الدفعة مجموعة واحدة للتعديل والمسح بالريبلاي

// ── السطر المحلي: تاريخ بالسطر + صيغة بسيطة ──
test('parseImportLine: «20/11 اكل 75» → expense Food بتاريخ السنة الحالية', function () {
  const brain = AppContext.brain();
  const d = DateUtils.today(-15);   // تاريخ ماضي مضمون
  const line = d.slice(8, 10) + '/' + d.slice(5, 7) + ' اكل 75';
  const tx = parseImportLine(line, brain);
  expect(tx).not.toBeNull();
  expect(tx.kind).toBe('expense');
  expect(tx.category).toBe('Food');
  expect(tx.amount).toBe(75);
  expect(tx.date).toBe(d);
});

test('parseImportLine: بسنة كاملة «5/11/2026 مواصلات 30» → التاريخ كما هو', function () {
  const brain = AppContext.brain();
  const d = DateUtils.today(-20);
  const line = d.slice(8, 10) + '/' + d.slice(5, 7) + '/' + d.slice(0, 4) + ' مواصلات 30';
  const tx = parseImportLine(line, brain);
  expect(tx).not.toBeNull();
  expect(tx.category).toBe('Transport');
  expect(tx.date).toBe(d);
});

test('parseImportLine: أرقام عربية ٢٠/١١ اكل ٧٥ → نفس النتيجة', function () {
  const brain = AppContext.brain();
  const d = DateUtils.today(-15);
  const day = d.slice(8, 10), mon = d.slice(5, 7);
  const ar = function (s) { return String(s).replace(/[0-9]/g, function (c) {
    return '٠١٢٣٤٥٦٧٨٩'[Number(c)]; }); };
  const tx = parseImportLine(ar(day) + '/' + ar(mon) + ' اكل ٧٥', brain);
  expect(tx).not.toBeNull();
  expect(tx.amount).toBe(75);
  expect(tx.date).toBe(d);
});

test('parseImportLine: مستقبلي من غير سنة → السنة اللي فات (ورقة قديمة)', function () {
  const brain = AppContext.brain();
  let fd = DateUtils.today(+280);
  if (fd.slice(5) === '02-29') fd = DateUtils.today(+281);   // نتجنب 29 فبراير
  const line = fd.slice(8, 10) + '/' + fd.slice(5, 7) + ' اكل 50';
  const tx = parseImportLine(line, brain);
  expect(tx).not.toBeNull();
  expect(tx.date).toBe((Number(fd.slice(0, 4)) - 1) + fd.slice(4));   // نفس اليوم الشهر بس سنة أقل
});

test('parseImportLine: سطر فيه اسم شخص أو كلام حر → null (يروح للـ AI)', function () {
  const brain = AppContext.brain();
  expect(parseImportLine('استلفت من امي 500', brain)).toBeNull();            // مفيش تاريخ
  const d = DateUtils.today(-15);
  expect(parseImportLine(d.slice(8, 10) + '/' + d.slice(5, 7) + ' استلفت من امي 500', brain)).toBeNull();
  expect(parseImportLine('32/13 اكل 75', brain)).toBeNull();                 // تاريخ غلط
  expect(parseImportLine('', brain)).toBeNull();
});

test('parseImportLine: مرتب في الاستيراد «28/10 مرتب 8400» → income Salary', function () {
  const brain = AppContext.brain();
  const d = DateUtils.today(-15);
  const tx = parseImportLine(d.slice(8, 10) + '/' + d.slice(5, 7) + ' مرتب 8400', brain);
  expect(tx).not.toBeNull();
  expect(tx.kind).toBe('income');
  expect(tx.category).toBe('Salary');
});

test('splitImportLines: شيل النقط والتشيك وتجاهل التعليقات', function () {
  const lines = splitImportLines('- 20/11 اكل 75\n• مواصلات 30\n# ده تعليق مش حركة\n\n  25/11 دوا 60  ');
  expect(lines.length).toBe(3);
  expect(lines[0]).toBe('20/11 اكل 75');
  expect(lines[1]).toBe('مواصلات 30');
  expect(lines[2]).toBe('25/11 دوا 60');
});

// ── الأمر نفسه: الدفعة كلها بمجموعة واحدة ──
test('/import: السطور المحلية تتسجل صفر توكنز وبمعرف رسالة واحد للدفعة', function () {
  const repo = AppContext.txRepo();
  const deps = AppContext.dispatcher().deps;
  const d1 = DateUtils.today(-15), d2 = DateUtils.today(-10);
  const args = d1.slice(8, 10) + '/' + d1.slice(5, 7) + ' اكل 75\n' +
               d2.slice(8, 10) + '/' + d2.slice(5, 7) + ' مواصلات 30';
  const before = repo.getAll().length;

  AppContext.commands().run('import', deps,
    { chat: { id: 'test' }, message_id: 9800, text: '/import\n' + args }, args);

  const rows = repo.findByMessageId(9800);
  expect(rows.length).toBe(2);                          // الدفعة كلها مجموعة واحدة
  expect(rows[0].tx.category).toBe('Food');
  expect(rows[0].tx.date).toBe(d1);
  expect(rows[1].tx.category).toBe('Transport');
  expect(rows[1].tx.date).toBe(d2);
  expect(repo.getAll().length).toBe(before + 2);

  // ♻️ المجموعة قابلة للتعديل بالريبلاي زي أي رسالة عادية: «امسح» بتلغي الدفعة كلها
  //    ❌ v51: الإلغاء مش المسح · الأصل بيفضل في السجل لكنه خارج كل الحسابات
  const d = AppContext.dispatcher();
  d.handleEditReply({ chat: { id: 'test' }, message_id: 9801,
    reply_to_message: { message_id: 9800 }, text: 'امسح' });
  expect(repo.isVoided(9800)).toBe(true);
  expect(repo.getAll().length).toBe(before);
});

test('/import: السطور الحرة بتروح للـ AI في نداء واحد بوضع الاستيراد', function () {
  const deps = AppContext.dispatcher().deps;
  const before = AppContext.txRepo().getAll().length;
  __mockFetchLog.calls = [];

  // سطرين حرة (استلاف وهدية) · الطبقة المحلية مش فاهمتهم
  AppContext.commands().run('import', deps,
    { chat: { id: 'test' }, message_id: 9802, text: '/import\nاستلفت من امي 500 يوم 20 الشهر اللي فات\nهدية من اخويا 200' },
    'استلفت من امي 500 يوم 20 الشهر اللي فات\nهدية من اخويا 200');

  // الـ AI في الاختبارات بيرجع فاضي · المهم إن النداء حصل بالشكل الصح
  // (نداء تليجرام بيجي بعده فبنفتش السجل كله مش آخر نداء)
  const all = __mockFetchLog.calls.map(function (c) { return c.payload; }).join('\n=====\n');
  expect(all.indexOf('IMPORT MODE')).not.toBe(-1);           // وضع الاستيراد مفعّل
  expect(all.indexOf('1. استلفت من امي 500')).not.toBe(-1); // السطور مرقمة جوه النداء
  expect(all.indexOf('2. هدية من اخويا 200')).not.toBe(-1);
  expect(AppContext.txRepo().getAll().length).toBe(before);  // مفيش حاجة اتحفظت من AI فاضي
});

test('/import: دفعة أكبر من الحد بتترفض بمن غير أي تسجيل', function () {
  const repo = AppContext.txRepo();
  const deps = AppContext.dispatcher().deps;
  const before = repo.getAll().length;
  const many = [];
  for (let i = 0; i < CONFIG.IMPORT_MAX_LINES + 1; i++) many.push('20/11 اكل 75');
  AppContext.commands().run('import', deps,
    { chat: { id: 'test' }, message_id: 9803, text: '/import\n' + many.join('\n') }, many.join('\n'));
  expect(repo.getAll().length).toBe(before);
  expect(repo.findByMessageId(9803).length).toBe(0);
});

test('/import من غير سطور → رسالة الشرح', function () {
  const repo = AppContext.txRepo();
  const deps = AppContext.dispatcher().deps;
  const before = repo.getAll().length;
  AppContext.commands().run('import', deps,
    { chat: { id: 'test' }, message_id: 9804, text: '/import' }, '');
  expect(repo.getAll().length).toBe(before);
});

// ── الأوامر متعددة الأسطر: /import وسطوره في رسالة واحدة ──
test('runCommand: /import متعدد الأسطر بيوصل كامل من غير كسر السطور', function () {
  const repo = AppContext.txRepo();
  const d = AppContext.dispatcher();
  const d1 = DateUtils.today(-15);
  const args = d1.slice(8, 10) + '/' + d1.slice(5, 7) + ' اكل 40';
  const before = repo.getAll().length;
  // dispatch بيمشي على runCommand: أول سطر الأمر والباقي args بأسطرها
  d.dispatch({ chat: { id: 'test' }, message_id: 9805,
               text: '/import\n' + args }, 9805);
  const rows = repo.findByMessageId(9805);
  expect(rows.length).toBe(1);
  expect(rows[0].tx.category).toBe('Food');
  expect(rows[0].tx.date).toBe(d1);
  expect(repo.getAll().length).toBe(before + 1);
});

// ── الفوروارد ──
test('forwardDateIso: بيرجع تاريخ الأصل بصيغة ISO', function () {
  const e = Date.UTC(2026, 10, 20, 12) / 1000;   // 2026-11-20 بالعشية
  const expected = Utilities.formatDate(new Date(e * 1000), DateUtils.tz, 'yyyy-MM-dd');
  expect(forwardDateIso({ forward_date: e })).toBe(expected);
  expect(forwardDateIso({})).toBeNull();
  expect(forwardDateIso(null)).toBeNull();
});

test('الفوروارد بيتخطى الطبقة المحلية: «50 مواصلات» معاد إرسالها ما تتسجلش بتاريخ النهارده', function () {
  const repo = AppContext.txRepo();
  const d = AppContext.dispatcher();
  const before = repo.getAll().length;
  const fwd = Math.floor(Date.now() / 1000) - 86400 * 30;   // رسالة عمرها شهر

  d.handleText({ chat: { id: 'test' }, message_id: 9806,
    text: '50 مواصلات', forward_date: fwd });

  // مفيش تسجيل محلي: الرسالة راحت للـ AI (اللي راجع فاضي في الاختبارات)
  expect(repo.getAll().length).toBe(before);
  expect(repo.findByMessageId(9806).length).toBe(0);
  // والنداء اللي راح للـ AI فيه تعليمات الفوروارد
  const all = __mockFetchLog.calls.map(function (c) { return c.payload; }).join('\n=====\n');
  expect(all.indexOf('FORWARDED')).not.toBe(-1);
});

test('needsSlowAi: الفوروارد و /import وملفات CSV بيتحجزوا في الطابور قبل النداء', function () {
  const d = AppContext.dispatcher();
  const chatId = d.deps.chatId;
  const mk = function (msg) { return { update_id: 990001, message: msg }; };
  expect(d.needsSlowAi(mk({ chat: { id: chatId }, message_id: 1,
    text: '50 مواصلات', forward_date: 123456 }))).toBe(true);          // فوروارد → AI
  expect(d.needsSlowAi(mk({ chat: { id: chatId }, message_id: 1,
    text: '/import\n20/11 اكل 75' }))).toBe(true);                      // استيراد → AI
  expect(d.needsSlowAi(mk({ chat: { id: chatId }, message_id: 1,
    document: { file_name: 'old.csv', mime_type: 'text/csv' } }))).toBe(true);  // ملف
  expect(d.needsSlowAi(mk({ chat: { id: chatId }, message_id: 1,
    text: '/plan 55 5 10 15 15' }))).toBe(false);                       // أمر عادي
  expect(d.needsSlowAi(mk({ chat: { id: chatId }, message_id: 1,
    text: '50 مواصلات' }))).toBe(false);                                // محلي سريع
});

// ── CSV ──
test('parseCsvTransactions: صفوف صحيحة + تخطي الغلط + احترام التنصيص', function () {
  const csv = 'Date,Amount,Currency,Type,Category,Note\n' +
    '2026-11-20,3000,EGP,expense,Personal,موبايل\n' +
    '2026-11-21,28.66,USD,loan_in,Hassan,"دين, بالدولار"\n' +
    'صف عشوائي مش مفهوم\n' +
    '2026-11-22,-5,EGP,expense,Food,سالب مرفوض\n' +
    '2026-11-23,60,EGP,expense,Transport,';
  const res = parseCsvTransactions(csv);
  expect(res.rows.length).toBe(3);                       // 3 صالحين
  expect(res.skipped).toBe(2);                           // العشوائي والسالب
  expect(res.rows[0].kind).toBe('expense');
  expect(res.rows[0].category).toBe('Personal');
  expect(res.rows[0].amount).toBe(3000);
  expect(res.rows[1].currency).toBe('USD');
  expect(res.rows[1].kind).toBe('loan_in');
  expect(res.rows[1].note).toBe('دين, بالدولار');        // الفاصلة جوه التنصيص محفوظة
  expect(res.rows[2].note).toBe('');
});

test('parseCsvTransactions: من غير هيدر سليم → مفيش حاجة', function () {
  expect(parseCsvTransactions('hello world').rows.length).toBe(0);
  expect(parseCsvTransactions('').rows.length).toBe(0);
});

test('round-trip: CSV بتاع /export يرجع يدخل كله', function () {
  const out = parseCsvTransactions(AppContext.finance().toCsv());
  expect(out.rows.length).toBeGreaterThanOrEqual(5);     // بيانات التيستات كلها راجعت
  expect(out.skipped).toBe(0);
});

test('handleDocument: ملف CSV بيتسجل كله دفعة بمجموعة واحدة + مانع التكرار', function () {
  const repo = AppContext.txRepo();
  const d = AppContext.dispatcher();
  const before = repo.getAll().length;
  __mockDownload.text = 'Date,Amount,Currency,Type,Category,Note\n' +
    '2026-11-25,100,EGP,expense,Food,اكل مستورد\n' +
    '2026-11-26,28.66,USD,expense,Personal,حاجة بالدولار\n';

  d.handleDocument({ chat: { id: 'test' }, message_id: 9807,
    document: { file_id: 'csv1', file_name: 'old.csv', mime_type: 'text/csv' } });

  const rows = repo.findByMessageId(9807);
  expect(rows.length).toBe(2);
  expect(rows[0].tx.category).toBe('Food');
  expect(rows[1].tx.currency).toBe('USD');
  expect(repo.getAll().length).toBe(before + 2);

  // 🔒 إعادة نفس الملف (إعادة محاولة) مش بتكرر
  d.handleDocument({ chat: { id: 'test' }, message_id: 9807,
    document: { file_id: 'csv1', file_name: 'old.csv', mime_type: 'text/csv' } });
  expect(repo.findByMessageId(9807).length).toBe(2);
});

test('handleDocument: ملف مش CSV → رسالة غير مدعوم ومفيش تسجيل', function () {
  const repo = AppContext.txRepo();
  const d = AppContext.dispatcher();
  const before = repo.getAll().length;
  d.handleDocument({ chat: { id: 'test' }, message_id: 9808,
    document: { file_id: 'pdf1', file_name: 'report.pdf', mime_type: 'application/pdf' } });
  expect(repo.getAll().length).toBe(before);
});

// ── العزومات → هدايا (قرار الدمج) ──
test('العقل المحلي: «عزومة 200» → Gifts مش Food', function () {
  const intent = AppContext.brain().try('عزومة 200');
  expect(intent).not.toBeNull();
  expect(intent.type).toBe('tx');
  expect(intent.transactions[0].category).toBe('Gifts');
});

test('reclassifyTreats: عزومة داخل Food بتنتقل لـ Gifts، والأكل العادي ملمسوش', function () {
  const rows = [
    ['2026-11-29', 150, 'EGP', 'expense', 'Food', 'عزومة الجيران', 'x', 1, ''],
    ['2026-11-28', 75, 'EGP', 'expense', 'Food', 'اكل', 'x', 2, ''],
    ['2026-11-01', 120, 'EGP', 'expense', 'Food', 'عزومة اصحاب الشغل', 'x', 3, ''],
    ['2026-11-20', 250, 'EGP', 'expense', 'Gifts', 'هدية', 'x', 4, ''],
    ['2026-11-05', 60, 'EGP', 'expense', 'Transport', 'عزومة؟ لأ مواصلات', 'x', 5, '']
  ];
  const res = reclassifyTreats(rows.map(function (r) { return r.slice(); }));
  expect(res.changed).toBe(2);                    // عزومتين بس
  expect(res.rows[0][4]).toBe('Gifts');           // ات نقلت
  expect(res.rows[1][4]).toBe('Food');            // الاكل زي ما هو
  expect(res.rows[2][4]).toBe('Gifts');
  expect(res.rows[3][4]).toBe('Gifts');           // هدية أصلها مش متلمة
  expect(res.rows[4][4]).toBe('Transport');       // التصنيف التاني ملمسوش
  // idempotent: تشغيل تاني مفيش فيه حاجة جديدة
  const res2 = reclassifyTreats(res.rows);
  expect(res2.changed).toBe(0);
});

test('reclassifyTreats: الضيافة والوليمة كمان بيتنقلوا', function () {
  const rows = [
    ['2026-11-02', 300, 'EGP', 'expense', 'Food', 'ضيافة العزوز', 'x', 1, ''],
    ['2026-11-03', 400, 'EGP', 'expense', 'Food', 'وليمة العيد', 'x', 2, ''],
    ['2026-11-04', 50, 'EGP', 'income', 'Free Money', 'عزومة مش تصنيف دخل', 'x', 3, '']
  ];
  const res = reclassifyTreats(rows);
  expect(res.changed).toBe(2);                    // الدخل مش داخل في الحكاية
  expect(rows[2][4]).toBe('Free Money');
});
