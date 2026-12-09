// ═══ v66: اختبارات الأقساط والالتزامات (/install /uninstall) ═══
// الجدولة في تاب منفصل append-only (الأحداث: add/close، والطية بتاخد آخر add لكل اسم)
// والدفع نفسه صرف عادي والعداد بيحسبه · التغطية: الطية، الفهم، اللوحة، التعديل بنفس
// الاسم، القفل، الرفض المهذب، الفيتشر مقفول، والسطر الليلي.

let __inSeq = 0;
function inSandbox() {
  __inSeq++;
  const txRepo = new TransactionRepository();
  txRepo.name = 'Install SB' + __inSeq + ' TX';
  const runway = new RunwayRepository();
  runway.name = 'Install SB' + __inSeq + ' RW';
  const budgetRepo = new BudgetRepository();
  budgetRepo.name = 'Install SB' + __inSeq + ' BUD';
  const instRepo = new InstallmentsRepository();
  instRepo.name = 'Install SB' + __inSeq + ' INST';
  const fin = new FinanceService(txRepo, budgetRepo, AppContext.lang(), runway, instRepo);
  return { txRepo: txRepo, runway: runway, fin: fin, inst: instRepo };
}
function inDeps(sb) {
  const sent = [];
  return {
    sent: sent,
    telegram: { send: function (chat, text, extra) { sent.push(String(text)); } },
    lang: AppContext.lang(), finance: sb.fin, props: AppContext.props(),
    txRepo: sb.txRepo, log: AppContext.logRepo(), backup: { markDirty: function () {} }
  };
}
function inAdd(sb, o) {
  sb.txRepo.add(new Transaction(Object.assign({ date: DateUtils.today() }, o)));
}
const inMsg = { chat: { id: 1 }, message_id: 970 };

test('v66: التوصيل · التاب والريبو والعلم والأوامر والمنيو', function () {
  expect(CONFIG.SHEETS.INSTALLMENTS).toBe('Installments');
  expect(CONFIG.INSTALLMENT_HEADERS.length).toBe(8);
  expect(CONFIG.INSTALLMENTS.DUE_SOON_DAYS).toBe(5);
  expect(typeof InstallmentsRepository).toBe('function');
  expect(typeof AppContext.installmentsRepo().current).toBe('function');
  const map = AppContext.commands().map;
  expect(typeof map.install).toBe('function');
  expect(typeof map.uninstall).toBe('function');
  expect(typeof installCommand).toBe('function');
  expect(typeof uninstallCommand).toBe('function');
  expect(typeof parseInstallEntry).toBe('function');
  const f = AppContext.finance();
  expect(typeof f.installmentsBook).toBe('function');
  expect(typeof f.installmentsReport).toBe('function');
  expect(typeof f.addInstallment).toBe('function');
  expect(typeof f.closeInstallment).toBe('function');
  expect(typeof f.installmentsDigestLine).toBe('function');
  expect(typeof installmentSchedule).toBe('function');
  expect(typeof installmentPaidMatch).toBe('function');
  // الفيتشر بقى حقيقي على لوحة /features (كان soon من v62)
  expect(FeatureFlags.isEnabled('installments')).toBe(true);
  expect(FeatureFlags.set('installments', true)).toBe(true);
  expect(CONFIG.FEATURES.OPTIONAL.installments.soon === undefined).toBe(true);
  expect(CONFIG.FEATURES.OPTIONAL.credit_card.soon === undefined).toBe(true);   // v67: بقى فيتشر حقيقي
  expect(CONFIG.FEATURES.OPTIONAL.investments.soon === undefined).toBe(true);  // v67: بقى فيتشر حقيقي
  const menu = CONFIG.COMMAND_MENU.map(function (c) { return c.command; });
  expect(menu.indexOf('install')).not.toBe(-1);
  expect(menu.indexOf('uninstall')).not.toBe(-1);
  expect(CONFIG.VERSION).toBe(67);
  expect(typeof CHANGELOG[67]).toBe('string');
});

test('v66: الطية · الأحداث append-only وآخر add هو الشغال', function () {
  const sb = inSandbox();
  sb.inst.recordAdd({ date: '2026-12-01', name: 'لابتوب', monthly: 1500, months: 8, dueDay: 1 });
  sb.inst.recordAdd({ date: '2026-12-02', name: 'انترنت', monthly: 550, months: 0, dueDay: 1 });
  let cur = sb.inst.current();
  expect(cur.length).toBe(2);
  expect(cur[0].monthly).toBe(1500);
  sb.inst.recordClose('لابتوب');
  cur = sb.inst.current();
  expect(cur.length).toBe(1);
  expect(cur[0].name).toBe('انترنت');
  // رجوع بنفس الاسم بعد القفل = التزام جديد شغال، والسجل فضّى حاجة
  sb.inst.recordAdd({ date: '2026-12-03', name: 'لابتوب', monthly: 1200, months: 10, dueDay: 5 });
  cur = sb.inst.current();
  expect(cur.length).toBe(2);
  const lap = cur.filter(function (c) { return c.name === 'لابتوب'; })[0];
  expect(lap.monthly).toBe(1200);
  expect(lap.dueDay).toBe(5);
  expect(sb.inst.events().length).toBe(4);            // ولا حدث اتمسح أبداً
  expect(sb.inst.events()[0].action).toBe('add');
  expect(sb.inst.events()[2].action).toBe('close');
});

test('v66: الفهم · «لابتوب ١٥٠٠ ٨» بالعربي والأرقام العربية والفاصلة', function () {
  let e = parseInstallEntry('لابتوب 1500 8');
  expect(e.name).toBe('لابتوب');
  expect(e.monthly).toBe(1500);
  expect(e.months).toBe(8);
  expect(e.dueDay).toBe(1);                            // افتراضي: أول الشهر
  e = parseInstallEntry('انترنت 550');                 // من غير عدد شهور = من غير نهاية
  expect(e.months).toBe(0);
  e = parseInstallEntry('موبايل 1000 6 5');            // آخر رقم = يوم القسط
  expect(e.dueDay).toBe(5);
  e = parseInstallEntry('لابتوب ١٥٠٠ ٨');               // أرقام عربية
  expect(e.monthly).toBe(1500);
  expect(e.months).toBe(8);
  e = parseInstallEntry('مساحة تخزين 3000 4');          // اسم من كلمتين
  expect(e.name).toBe('مساحة تخزين');
  e = parseInstallEntry('لابتوب 1,500 8');             // فاصلة الآلاف
  expect(e.monthly).toBe(1500);
  e = parseInstallEntry('موبايل 1000 6 35');           // يوم القسط بيتقص على 28
  expect(e.dueDay).toBe(28);
  // الغلط الواضح بيرجع null (اللوحة بترد)
  expect(parseInstallEntry('لابتوب')).toBe(null);      // مفيش مبلغ
  expect(parseInstallEntry('1500')).toBe(null);        // مفيش اسم
  expect(parseInstallEntry('لابتوب abc')).toBe(null);
  expect(parseInstallEntry('لابتوب 0 8')).toBe(null);   // مبلغ صفر
  expect(parseInstallEntry('لابتوب -500')).toBe(null); // سالب مش رقم إضافي
});

test('v66: الأمر · «/install لابتوب 1500 8» يسجل ويرد بالإجمالي وأول قسط', function () {
  const sb = inSandbox();
  const d = inDeps(sb);
  installCommand(d, inMsg, 'لابتوب 1500 8');
  expect(d.sent.length).toBe(1);
  const out = d.sent[0];
  expect(out.indexOf('التزام اتسجل') !== -1).toBe(true);
  expect(out.indexOf('لابتوب') !== -1).toBe(true);
  expect(out.indexOf('12,000') !== -1).toBe(true);    // 1,500 × 8
  expect(out.indexOf('أول قسط') !== -1).toBe(true);
  expect(out.indexOf('المحصلة الشهرية') !== -1).toBe(true);
  expect(sb.inst.events().length).toBe(1);
  expect(sb.inst.events()[0].messageId).toBe(String(inMsg.message_id));
});

test('v66: التعديل بنفس الاسم · قيمة جديدة، حدث تاني، والقديم في السجل', function () {
  const sb = inSandbox();
  const d = inDeps(sb);
  installCommand(d, inMsg, 'لابتوب 1500 8');
  installCommand(d, inMsg, 'لابتوب 1200 10');
  expect(d.sent.length).toBe(2);
  expect(d.sent[1].indexOf('القيمة الجديدة') !== -1).toBe(true);
  const cur = sb.inst.current();
  expect(cur.length).toBe(1);
  expect(cur[0].monthly).toBe(1200);
  expect(cur[0].months).toBe(10);
  expect(sb.inst.events().length).toBe(2);            // الحدثين موجودين
});

test('v66: اللوحة · التزام محدود وواحد مفتوح، والمحصلتين تحت', function () {
  const sb = inSandbox();
  const d = inDeps(sb);
  installCommand(d, inMsg, 'لابتوب 1500 8');
  installCommand(d, inMsg, 'انترنت 550');
  installCommand(d, inMsg, '');                        // اللوحة
  const board = d.sent[d.sent.length - 1];
  expect(board.indexOf('لابتوب') !== -1).toBe(true);
  expect(board.indexOf('فاضل 8 من 8') !== -1).toBe(true);     // اتسجل النهارده: مفيش قسط عدى
  expect(board.indexOf('12,000') !== -1).toBe(true);          // إجمالي المتبقي
  expect(board.indexOf('انترنت') !== -1).toBe(true);
  expect(board.indexOf('كل شهر من غير نهاية') !== -1).toBe(true);
  expect(board.indexOf('2,050') !== -1).toBe(true);           // 1,500 + 550
  expect(board.indexOf('لسه') !== -1).toBe(true);             // مفيش دفعة الشهر ده
});

test('v66: «دفعت قسط اللابتوب» · اللوحة تعرف إن الشهر ده اتسدد', function () {
  const sb = inSandbox();
  const d = inDeps(sb);
  installCommand(d, inMsg, 'لابتوب 1500 8');
  inAdd(sb, { amount: 1500, kind: 'expense', category: 'Electronics',
              rawText: 'دفعت قسط اللابتوب 1500', messageId: 971 });
  installCommand(d, inMsg, '');
  const board = d.sent[d.sent.length - 1];
  expect(board.indexOf('اتسدد الشهر ده') !== -1).toBe(true);
  // والصرف نفسه عدّى على العداد كأنه أي صرف (زي ما هو، مش للوحة دخل في الحساب)
  expect(sb.txRepo.getAll().length).toBe(1);
});

test('v66: القفل · /uninstall يشيل من المحصلة والرفض بيوريك المفتوح', function () {
  const sb = inSandbox();
  const d = inDeps(sb);
  installCommand(d, inMsg, 'لابتوب 1500 8');
  installCommand(d, inMsg, 'انترنت 550');
  // اسم مش موجود: الرفض المهذب مع قايمة المفتوح
  uninstallCommand(d, inMsg, 'تكييف');
  const refuse = d.sent[d.sent.length - 1];
  expect(refuse.indexOf('تكييف') !== -1).toBe(true);
  expect(refuse.indexOf('لابتوب') !== -1).toBe(true);
  expect(refuse.indexOf('انترنت') !== -1).toBe(true);
  // القفل الصح
  uninstallCommand(d, inMsg, 'لابتوب');
  const done = d.sent[d.sent.length - 1];
  expect(done.indexOf('قفلنا') !== -1).toBe(true);
  expect(done.indexOf('لابتوب') !== -1).toBe(true);
  const book = sb.fin.installmentsBook();
  expect(book.items.length).toBe(1);
  expect(book.monthlyTotal).toBe(550);                 // اللابتوب طلع من المحصلة
  expect(sb.inst.events().length).toBe(3);             // add, add, close
  // القفل مش مرتين
  uninstallCommand(d, inMsg, 'لابتوب');
  expect(d.sent[d.sent.length - 1].indexOf('قفلنا') !== -1).toBe(false);
});

test('v66: الأقساط خلصت · لوحة القفل على المحدد اللي عدت شهوره', function () {
  const sb = inSandbox();
  sb.inst.recordAdd({ date: DateUtils.today(-95), name: 'موبايل', monthly: 1000,
                      months: 3, dueDay: 1, messageId: '972' });
  const book = sb.fin.installmentsBook();
  expect(book.items[0].monthsLeft).toBe(0);           // 3 شهور عدوا
  const board = sb.fin.installmentsReport();
  expect(board.indexOf('خلصت أقساطه') !== -1).toBe(true);
  expect(board.indexOf('/uninstall موبايل') !== -1).toBe(true);
  // والمحدد اللي خلص مش بيحسب في المتبقي
  expect(book.remainingTotal).toBe(0);
  expect(book.monthlyTotal).toBe(1000);               // لسه في المحصلة لحد ما يتقفل
});

test('v66: سطر الملخص الليلي · المحصلة الشهرية وأقرب قسط', function () {
  const sb = inSandbox();
  const d = inDeps(sb);
  expect(sb.fin.installmentsDigestLine()).toBe('');   // فاضي = مفيش سطر
  installCommand(d, inMsg, 'لابتوب 1500 8');
  installCommand(d, inMsg, 'انترنت 550');
  const line = sb.fin.installmentsDigestLine();
  expect(line.indexOf('التزامات شهرية') !== -1).toBe(true);
  expect(line.indexOf('2,050') !== -1).toBe(true);
  expect(line.indexOf('لابتوب') !== -1 || line.indexOf('انترنت') !== -1).toBe(true);
  expect(line.indexOf('أقرب قسط') !== -1).toBe(true);
});

test('v66: ساندبوكس من غير الريبو (قبل v66) · لوحة فاضية وصفر كتابة', function () {
  // القديم شغال زي ما هو: أي FinanceService اتبلد من غير الريبو = مفيش التزامات، مش error
  const txRepo = new TransactionRepository();
  txRepo.name = 'Install NoRepo TX';
  const fin = new FinanceService(txRepo, new BudgetRepository(), AppContext.lang(),
                                 new RunwayRepository());
  expect(fin.installmentsBook().items.length).toBe(0);
  expect(fin.installmentsReport().indexOf('مفيش التزامات') !== -1).toBe(true);
  expect(fin.installmentsDigestLine()).toBe('');
});

test('v66: الفيتشر مقفول · الرفض المهذب من غير أي حدث', function () {
  const sb = inSandbox();
  const d = inDeps(sb);
  FeatureFlags.set('installments', false);
  installCommand(d, inMsg, 'لابتوب 1500 8');
  uninstallCommand(d, inMsg, 'لابتوب');
  FeatureFlags.set('installments', true);
  expect(d.sent.length).toBe(2);
  expect(d.sent[0].indexOf('/features') !== -1).toBe(true);
  expect(d.sent[1].indexOf('/features') !== -1).toBe(true);
  expect(sb.inst.events().length).toBe(0);             // ولا حدث اتكتب
});

test('v66: الصيغة الغلط · لوحة الاستخدام، ولوحة فارغة بتقول زوّد واحد', function () {
  const sb = inSandbox();
  const d = inDeps(sb);
  installCommand(d, inMsg, 'لابتوب');
  expect(d.sent[0].indexOf('/install لابتوب 1500 8') !== -1).toBe(true);
  uninstallCommand(d, inMsg, '');
  expect(d.sent[d.sent.length - 1].indexOf('/install') !== -1).toBe(true);
  installCommand(d, inMsg, '');
  expect(d.sent[d.sent.length - 1].indexOf('مفيش التزامات') !== -1).toBe(true);
});

test('v66: الجدولة النقية · القسط الجاي والعدد الفاضل من التواريخ', function () {
  // 8 شهور بدأت 2026-11-01 يوم 5، النهارده 2026-12-10:
  // 11-05 و 12-05 عدوا → فاضل 6، الجاي 2027-01-05 (26 يوم)، المتبقي 9,000
  const s = installmentSchedule({ added: '2026-11-01', monthly: 1500, months: 8, dueDay: 5 },
                                '2026-12-10');
  expect(s.passed).toBe(2);
  expect(s.monthsLeft).toBe(6);
  expect(s.nextDue).toBe('2027-01-05');
  expect(s.daysToDue).toBe(26);
  expect(s.remaining).toBe(9000);
  // قسط النهارده لسه مفتوح (مش عدى)
  const d0 = installmentSchedule({ added: '2026-12-01', monthly: 550, months: 0, dueDay: 10 },
                                 '2026-12-10');
  expect(d0.passed).toBe(0);
  expect(d0.daysToDue).toBe(0);
  expect(d0.monthsLeft).toBe(null);                    // من غير نهاية
  expect(d0.remaining).toBe(null);
  // شريته النهارده واليوم 1 → أول قسط الشهر الجاي
  const f = installmentSchedule({ added: '2026-12-10', monthly: 1000, months: 6, dueDay: 1 },
                                 '2026-12-10');
  expect(f.nextDue).toBe('2027-01-01');
  expect(f.monthsLeft).toBe(6);
  // اليوم اللي فوق 28 بيتقص (كل شهر فيه 28)
  const c = installmentSchedule({ added: '2026-12-10', monthly: 500, months: 2, dueDay: 31 },
                                '2026-12-10');
  expect(c.dueDay).toBe(28);
});
