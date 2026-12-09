// ═══ v67: اختبارات الأرشفة السنوية (/archive) ═══
// السنين المقفولة بتتنقل من تاب المعاملات الحي لتاب Archive بنفس القيم بالظبط
// (append-only: مفيش حاجة بتتمسح)، الصفوف الشبح بتتقص، والقياس بيتسجل مكانه.
// التغطية: التوصيل، القسمة، الحركة نفسها، الملغي مع أصله، الحدود، القص،
// idempotent، والباكاب اللي بيشمل الأرشيف.

let __arSeq = 0;
function arSandbox() {
  __arSeq++;
  const txRepo = new TransactionRepository();
  txRepo.name = 'Archive SB' + __arSeq + ' TX';
  const runway = new RunwayRepository();
  runway.name = 'Archive SB' + __arSeq + ' RW';
  const budgetRepo = new BudgetRepository();
  budgetRepo.name = 'Archive SB' + __arSeq + ' BUD';
  const archRepo = new ArchiveRepository();
  archRepo.name = 'Archive SB' + __arSeq + ' ARCH';
  const fin = new FinanceService(txRepo, budgetRepo, AppContext.lang(), runway);
  return { txRepo: txRepo, runway: runway, fin: fin, arch: archRepo };
}
function arDeps(sb) {
  const sent = [];
  return {
    sent: sent,
    telegram: { send: function (chat, text, extra) { sent.push(String(text)); } },
    lang: AppContext.lang(), finance: sb.fin, props: AppContext.props(),
    txRepo: sb.txRepo, log: AppContext.logRepo(),
    runway: sb.runway, archiveRepo: sb.arch,
    backup: {
      markDirty: function () {},
      snapshotSpreadsheet: function () { return { name: 'wallet-snapshot-test' }; },
      syncTransactions: function () { return 0; }
    }
  };
}
function arAdd(sb, o) {
  sb.txRepo.add(new Transaction(Object.assign({ date: DateUtils.today() }, o)));
}
const arMsg = { chat: { id: 1 }, message_id: 980 };

test('v67: التوصيل · التاب والريبو والأمر والمنيو والإعدادات', function () {
  expect(CONFIG.SHEETS.ARCHIVE).toBe('Archive');
  expect(CONFIG.ARCHIVE_HEADERS.length).toBe(12);            // 11 + Archived At
  expect(CONFIG.ARCHIVE.MIN_KEEP_DAYS).toBe(30);
  expect(typeof ArchiveRepository).toBe('function');
  expect(typeof AppContext.archiveRepo().appendArchived).toBe('function');
  expect(typeof AppContext.txRepo().trimGhostRows).toBe('function');
  const map = AppContext.commands().map;
  expect(typeof map.archive).toBe('function');
  expect(typeof archiveCommand).toBe('function');
  expect(typeof planArchiveRows).toBe('function');
  const menu = CONFIG.COMMAND_MENU.map(function (c) { return c.command; });
  expect(menu.indexOf('archive')).not.toBe(-1);
});

test('v67: القسمة النقية · اللي قبل الحد بيتنقل والملغي مع أصله', function () {
  const rows = [
    ['2025-11-05', 200, 'EGP', 'expense', 'Food', '', '', '101', ''],
    ['', '', '', '', '', '', '', '', ''],                                  // صف شبح
    ['2026-02-10', 500, 'EGP', 'expense', 'Food', '', '', '102', ''],
    ['2026-03-01', 300, 'EGP', 'void', 'Food', '', '', '999', '', '102'],  // مرآة إلغاء
    ['2026-12-01', 75, 'EGP', 'expense', 'Food', '', '', '103', '']
  ];
  const p = planArchiveRows(rows, '2026-01-01');
  expect(p.move.length).toBe(1);
  expect(p.move[0].rowIndex).toBe(2);                          // أول صف (الشيت فيه هيدر)
  expect(p.keep.length).toBe(3);                               // الشبح مبيتنقلش ومبيفضلش
  expect(p.ghost).toBe(1);
  const full = planArchiveRows(rows, '2026-12-01');
  expect(full.move.length).toBe(3);                            // الإلغاء بيسافر مع أصله
  expect(full.oldest).toBe('2025-11-05');
  expect(full.newest).toBe('2026-03-01');
  // تاريخ مبعثر مش ISO عمره ما بيتنقل (بيفضل حي)
  const odd = planArchiveRows([['garbage', 5, 'EGP', 'expense', 'Food', '', '', '104', '']],
                              '2026-01-01');
  expect(odd.move.length).toBe(0);
  expect(odd.keep.length).toBe(1);
});

test('v67: الحركة · الصفوف بتتنقل بنفسها والأرقام بتفضل صح', function () {
  const sb = arSandbox();
  const d = arDeps(sb);
  arAdd(sb, { date: '2025-08-01', amount: 200, kind: 'expense', category: 'Food', messageId: 801 });
  arAdd(sb, { date: '2025-09-01', amount: 300, kind: 'expense', category: 'Food', messageId: 802 });
  arAdd(sb, { date: '2026-11-20', amount: 75, kind: 'expense', category: 'Food', messageId: 803 });
  const liveBefore = sb.txRepo.getAll().length;
  expect(liveBefore).toBe(3);
  archiveCommand(d, arMsg, '2026-01-01');
  const out = d.sent[d.sent.length - 1];
  expect(out.indexOf('الأرشفة تمت') !== -1).toBe(true);
  expect(out.indexOf('2') !== -1).toBe(true);                   // صفين اتنقلوا
  expect(sb.txRepo.getAll().length).toBe(1);                   // 75 الشهر ده فضلت
  expect(sb.arch.count()).toBe(2);
  // الصفوف المنقولة بنفس قيمها: التاريخ والمبلغ والنوع والمرجع
  const archived = sb.arch.getAllRaw();
  expect(archived[0].date).toBe('2025-08-01');
  expect(archived[0].amount).toBe(200);
  expect(String(archived[1].messageId)).toBe('802');
  // والتاريخ الجديد بيتسجل بجنب الوحوشات في الرد
  expect(out.indexOf('ms') !== -1).toBe(true);                  // القياس مركز
});

test('v67: الإلغاء مرآة بتنقل مع أصلها · الشيت الحي يفضل متوازن', function () {
  const sb = arSandbox();
  const d = arDeps(sb);
  arAdd(sb, { date: '2025-08-01', amount: 500, kind: 'expense', category: 'Food', messageId: 810 });
  sb.txRepo.add(new Transaction({ date: '2025-08-01', amount: 500, kind: 'void',
    category: 'Food', messageId: 999, voidRef: '810' }));
  archiveCommand(d, arMsg, '2026-01-01');
  expect(sb.arch.count()).toBe(2);                             // الأصل + الإلغاء سافروا مع بعض
  expect(sb.txRepo.getAll().length).toBe(0);
  expect(sb.txRepo.getAllRaw().length).toBe(0);                 // ولا صف فضل حي
});

test('v67: idempotent · أرشفة تانية بنفس الحد مفيش فيها حاجة', function () {
  const sb = arSandbox();
  const d = arDeps(sb);
  arAdd(sb, { date: '2025-08-01', amount: 200, kind: 'expense', category: 'Food', messageId: 820 });
  archiveCommand(d, arMsg, '2026-01-01');
  archiveCommand(d, arMsg, '2026-01-01');
  const out = d.sent[d.sent.length - 1];
  expect(out.indexOf('مفيش حاجة قبل 01-01 تتأرشف') !== -1).toBe(true);
  expect(sb.arch.count()).toBe(1);                              // مفيش تكرار
});

test('v67: الحدود · مفيش أرشفة جوه الدورة ولا أحدث من ٣٠ يوم', function () {
  const sb = arSandbox();
  const d = arDeps(sb);
  // دورة قديمة عن بدايتها ٦٠ يوم (عشان الحد الأحدث من ٣٠ يوم مياكلهاش)
  sb.runway.set(DateUtils.today(-60), DateUtils.today(+5), 8000);
  // داخل الدورة وأقدم من حد الـ 30 يوم: رفض "الدورة الحية"
  archiveCommand(d, arMsg, DateUtils.today(-40));
  expect(d.sent[d.sent.length - 1].indexOf('الدورة الحية عمرها ما بتتقسم') !== -1).toBe(true);
  // أحدث من 30 يوم: رفض "أحدث من"
  archiveCommand(d, arMsg, DateUtils.today(-10));
  expect(d.sent[d.sent.length - 1].indexOf('أحدث من') !== -1).toBe(true);
  // صيغة غلط: لوحة الاستخدام
  archiveCommand(d, arMsg, 'بكره');
  expect(d.sent[d.sent.length - 1].indexOf('الأرشفة السنوية') !== -1).toBe(true);
  // ولا كتابة حصلت في أي حالة
  expect(sb.arch.count()).toBe(0);
  expect(sb.txRepo.getAllRaw().length).toBe(0);
});

test('v67: وضع الأرقام · /archive status من غير أي حركة', function () {
  const sb = arSandbox();
  const d = arDeps(sb);
  arAdd(sb, { date: '2025-08-01', amount: 200, kind: 'expense', category: 'Food', messageId: 830 });
  archiveCommand(d, arMsg, 'status');
  const out = d.sent[d.sent.length - 1];
  expect(out.indexOf('وضع الأرشفة') !== -1).toBe(true);
  expect(out.indexOf('1') !== -1).toBe(true);
  expect(sb.arch.count()).toBe(0);                              // ولا صف اتلمس
  expect(sb.txRepo.getAll().length).toBe(1);
});

test('v67: القص · الصفوف الشبح الفاضية بتتشال من الشيت الحي', function () {
  const sb = arSandbox();
  const d = arDeps(sb);
  arAdd(sb, { date: '2025-08-01', amount: 200, kind: 'expense', category: 'Food', messageId: 840 });
  // صفين شبح تحت البيانات (زي الفورماتينج البعيد اللي بيكذب على getLastRow)
  sb.txRepo.open().appendRow(new Array(11).fill(''));
  sb.txRepo.open().appendRow(new Array(11).fill(''));
  archiveCommand(d, arMsg, '2026-01-01');
  const out = d.sent[d.sent.length - 1];
  expect(out.indexOf('الصفوف الفاضية اللي اتشالت: 2') !== -1).toBe(true);
  // والشيت الحي انضف: مفيش صفوف فاضية
  expect(sb.txRepo.readAll().length).toBe(0);                   // كل الصف بنتقل (كان الوحيد)
  expect(sb.txRepo.open().getLastRow()).toBe(1);                // الهيدر بس
});

test('v67: القص لوحده من غير حركة · trimGhostRows مباشرة', function () {
  const sb = arSandbox();
  arAdd(sb, { date: '2026-11-20', amount: 75, kind: 'expense', category: 'Food', messageId: 850 });
  sb.txRepo.open().appendRow(new Array(11).fill(''));
  const removed = sb.txRepo.trimGhostRows();
  expect(removed).toBe(1);
  expect(sb.txRepo.getAll().length).toBe(1);                    // الصف الحي مفيش اتلمس
  expect(sb.txRepo.open().getLastRow()).toBe(2);                // هيدر + صف واحد
  // idempotent: تاني مديش حاجة
  expect(sb.txRepo.trimGhostRows()).toBe(0);
});

test('v67: الباكاب بيشمل الأرشيف · مفيش صف بيخرج من المرجع', function () {
  const sb = arSandbox();
  const d = arDeps(sb);
  arAdd(sb, { date: '2025-08-01', amount: 200, kind: 'expense', category: 'Food', messageId: 860 });
  archiveCommand(d, arMsg, '2026-01-01');
  const backup = new BackupService(sb.txRepo, AppContext.props(), sb.arch);
  const n = backup.syncTransactions();
  expect(n).toBe(1);                                            // الصف الأرشيفي موجود في الملف
  // ومن غير الريبو (ساندبوكس قبل v67): نفس العدد الحي بس، مش error
  const old = new BackupService(sb.txRepo, AppContext.props());
  expect(old.syncTransactions()).toBe(0);                       // الحي فاضي: الأرشيف شايل الصف
});

test('v67: العداد مش بيتأثر · الصف الحي بعد الأرشفة زي ما هو', function () {
  const sb = arSandbox();
  const d = arDeps(sb);
  sb.runway.set(DateUtils.today(-5), DateUtils.today(+25), 8000);
  arAdd(sb, { date: '2025-08-01', amount: 200, kind: 'expense', category: 'Food', messageId: 870 });
  arAdd(sb, { amount: 500, kind: 'expense', category: 'Food', messageId: 871 });   // النهارده
  const stBefore = sb.fin.runwayStatus().remaining;
  archiveCommand(d, arMsg, '2026-01-01');
  const stAfter = sb.fin.runwayStatus();
  expect(stAfter.remaining).toBe(stBefore);                    // 8000 - 500 زي ما هي
  expect(stAfter.spentSince).toBe(500);                        // الصرف الحي مكانه
});
