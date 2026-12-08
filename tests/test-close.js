// ═══ v61: اختبارات قفل الشهر ═══
// /close بيختم أرقام الشهر الرسمية في تاب Snapshots · الشهر بيتقفل تاني بختم جديد
// (التحذير مش منع) والرد بيوريك القديم ← الجديد · الختوم القديمة محفوظة زي ما هي.

let __clSeq = 0;
function clSandbox() {
  __clSeq++;
  const txRepo = new TransactionRepository();
  txRepo.name = 'Close SB' + __clSeq + ' TX';
  const runway = new RunwayRepository();
  runway.name = 'Close SB' + __clSeq + ' RW';
  const budgetRepo = new BudgetRepository();
  budgetRepo.name = 'Close SB' + __clSeq + ' BUD';
  const snaps = new SnapshotRepository();
  snaps.name = 'Close SB' + __clSeq + ' SNAP';
  const fin = new FinanceService(txRepo, budgetRepo, AppContext.lang(), runway);
  return { txRepo: txRepo, runway: runway, snaps: snaps, fin: fin };
}
function clDeps(sb) {
  const sent = [];
  return {
    sent: sent,
    telegram: { send: function (chat, text, extra) { sent.push(String(text)); } },
    lang: AppContext.lang(), finance: sb.fin, snapshots: sb.snaps,
    log: AppContext.logRepo()
  };
}
function clAdd(sb, o) {
  sb.txRepo.add(new Transaction(Object.assign({ date: DateUtils.today() }, o)));
}
// نموذج واقعي: شهر فيه دخل 25,500 وصرف 3,690 وسداد 12,050 (أرقام صاحب الشيت 5/12)
function clOwnerMonth(sb) {
  sb.runway.set(DateUtils.today(-5), DateUtils.today(+25), 25500);
  clAdd(sb, { amount: 25500, kind: 'income', category: 'Salary', messageId: 61001 });
  clAdd(sb, { amount: 2000, kind: 'expense', category: 'Food', messageId: 61002 });
  clAdd(sb, { amount: 410, kind: 'expense', category: 'Groceries', messageId: 61003 });
  clAdd(sb, { amount: 1280, kind: 'expense', category: 'Outings', messageId: 61004 });
  clAdd(sb, { amount: 12050, kind: 'repay_out', category: 'Vendor', messageId: 61005 });
}
const clMsg = { chat: { id: 1 }, message_id: 700 };

test('v61: التوصيل · SnapshotRepository + AppContext.snapshotRepo + /close في الريجستري والمنيو والفيتشر', function () {
  expect(typeof SnapshotRepository).toBe('function');
  expect(typeof AppContext.snapshotRepo().latest).toBe('function');
  expect(typeof AppContext.dispatcher().deps.snapshots).toBe('object');
  expect(typeof closeCommand).toBe('function');
  expect(typeof AppContext.commands().map.close).toBe('function');
  expect(FeatureFlags.isEnabled('monthly_close')).toBe(true);
  expect(CONFIG.FEATURES.OPTIONAL.monthly_close.def).toBe(true);
  expect(CONFIG.COMMAND_MENU.filter(function (c) { return c.command === 'close'; }).length).toBe(1);
  expect(CONFIG.SHEETS.SNAPSHOTS).toBe('Snapshots');
  expect(CONFIG.VERSION).toBeGreaterThanOrEqual(61);   // v62: the version moved on, /close stays wired
  expect(typeof CHANGELOG[61]).toBe('string');
});

test('v61: أرقام الشهر بنفس معادلة العداد · مثال صاحب الشيت: صافي 9,760 وتوفير 38%', function () {
  const sb = clSandbox();
  clOwnerMonth(sb);
  const fig = sb.fin.monthFigures(DateUtils.month());
  expect(fig.income).toBe(25500);
  expect(fig.expense).toBe(3690);
  expect(fig.debtCash).toBe(-12050);
  expect(fig.net).toBe(9760);            // 25,500 − 3,690 − 12,050
  expect(fig.savingPct).toBe(38);        // (25,500 − 3,690 − 12,050) / 25,500
  expect(fig.rows).toBe(5);
  expect(fig.top.indexOf('أكل') !== -1 || fig.top.indexOf('Food') !== -1).toBe(true);
});

test('v61: الاستلاف وشراء السلفة بره الأرقام الرسمية · الصفوف الملغية مش بتتحسب', function () {
  const sb = clSandbox();
  clOwnerMonth(sb);
  // استلاف (loan_in): ميدخلش الصافي
  clAdd(sb, { amount: 3000, kind: 'loan_in', category: 'Friend', messageId: 61006 });
  // شراء بفلوس السلفة (source=loan): بره الصرف والصافي
  clAdd(sb, { amount: 2500, kind: 'expense', category: 'Home', messageId: 61007, source: 'loan' });
  let fig = sb.fin.monthFigures(DateUtils.month());
  expect(fig.net).toBe(9760);
  expect(fig.expense).toBe(3690);
  expect(fig.loanFunded).toBe(2500);
  // إلغاء حركة (void): الصف الأصلي بيتشال من كل الأرقام
  sb.txRepo.voidGroup(sb.txRepo.findByMessageId(61002), 61002, 61099);
  fig = sb.fin.monthFigures(DateUtils.month());
  expect(fig.expense).toBe(1690);
  expect(fig.net).toBe(11760);
});

test('v61: أول قفل · الختم #1 بيتكتب والرد فيه الأرقام الرسمية كاملة', function () {
  const sb = clSandbox();
  clOwnerMonth(sb);
  const d = clDeps(sb);
  closeCommand(d, clMsg, '');
  expect(d.sent.length).toBe(1);
  expect(d.sent[0].indexOf('9,760') !== -1).toBe(true);       // الصافي
  expect(d.sent[0].indexOf('38%') !== -1).toBe(true);         // التوفير
  expect(d.sent[0].indexOf('#1') !== -1).toBe(true);          // الختم الأول
  const seals = sb.snaps.forMonth(DateUtils.month());
  expect(seals.length).toBe(1);
  expect(seals[0].net).toBe(9760);
  expect(seals[0].seal).toBe(1);
  expect(seals[0].rows).toBe(5);
});

test('v61: إعادة القفل بعد تسجيل متأخر · ختم #2 + فرق قديم ← جديد والقديم محفوظ', function () {
  const sb = clSandbox();
  clOwnerMonth(sb);
  const d = clDeps(sb);
  closeCommand(d, clMsg, '');                                  // الختم الأول
  clAdd(sb, { amount: 500, kind: 'expense', category: 'Food', messageId: 61010 });
  closeCommand(d, clMsg, '');                                  // إعادة القفل
  expect(d.sent.length).toBe(2);
  const again = d.sent[1];
  expect(again.indexOf('#2') !== -1).toBe(true);
  expect(again.indexOf('3,690') !== -1).toBe(true);            // القديم
  expect(again.indexOf('4,190') !== -1).toBe(true);            // الجديد
  expect(again.indexOf('9,260') !== -1).toBe(true);            // الصافي الجديد
  expect(again.indexOf('📉') !== -1).toBe(true);               // الصافي نزل
  // الختم الأول زي ما هو · التاريخ بيتكتب مش بيتعدل
  const seals = sb.snaps.forMonth(DateUtils.month());
  expect(seals.length).toBe(2);
  expect(seals[0].net).toBe(9760);
  expect(seals[1].net).toBe(9260);
  expect(seals[0].seal).toBe(1);
  expect(seals[1].seal).toBe(2);
});

test('v61: إعادة القفل من غير تغيير · رسالة «مفيش أي تغيير» وختم جديد برقم مطابق', function () {
  const sb = clSandbox();
  clOwnerMonth(sb);
  const d = clDeps(sb);
  closeCommand(d, clMsg, '');
  closeCommand(d, clMsg, '');
  expect(d.sent.length).toBe(2);
  expect(d.sent[1].indexOf('مفيش أي تغيير') !== -1).toBe(true);
  expect(sb.snaps.forMonth(DateUtils.month()).length).toBe(2);
});

test('v61: /close لشهر محدد بالاسم · والشهر الفاضي بيرفض ومبيكتبش ختم', function () {
  const sb = clSandbox();
  clOwnerMonth(sb);
  const d = clDeps(sb);
  closeCommand(d, clMsg, DateUtils.month());        // الشهر الحالي باسمه الصريح
  expect(sb.snaps.forMonth(DateUtils.month()).length).toBe(1);
  // شهر فاضي تماماً
  closeCommand(d, clMsg, '2025-01');
  expect(d.sent[d.sent.length - 1].indexOf('2025-01') !== -1).toBe(true);
  expect(sb.snaps.forMonth('2025-01').length).toBe(0);
});

test('v61: /close list · كل الشهور المتقفلة بآخر ختم لكل شهر', function () {
  const sb = clSandbox();
  clOwnerMonth(sb);
  // شهر تاني بيانات بسيطة (شهر فات)
  const prev = DateUtils.month(-1);
  sb.txRepo.add(new Transaction({ date: prev + '-15', amount: 8000, kind: 'income', category: 'Salary', messageId: 61020 }));
  sb.txRepo.add(new Transaction({ date: prev + '-20', amount: 3000, kind: 'expense', category: 'Food', messageId: 61021 }));
  const d = clDeps(sb);
  closeCommand(d, clMsg, '');
  closeCommand(d, clMsg, prev);
  closeCommand(d, clMsg, 'list');
  const listMsg = d.sent[d.sent.length - 1];
  expect(listMsg.indexOf(DateUtils.month()) !== -1).toBe(true);
  expect(listMsg.indexOf(prev) !== -1).toBe(true);
  expect(listMsg.indexOf('+9,760') !== -1).toBe(true);         // الشهر الحالي
  expect(listMsg.indexOf('+5,000') !== -1).toBe(true);         // الشهر اللي فات: 8,000 − 3,000
  expect(sb.snaps.months().length).toBe(2);
});

test('v61: الفيتشر مقفول · /close بيرد بأنه مقفول ومفيش ختم بيتكتب', function () {
  const sb = clSandbox();
  clOwnerMonth(sb);
  const d = clDeps(sb);
  FeatureFlags.set('monthly_close', false);
  closeCommand(d, clMsg, '');
  FeatureFlags.set('monthly_close', true);                     // نرجّع الوضع
  expect(d.sent.length).toBe(1);
  expect(d.sent[0].indexOf('/features') !== -1).toBe(true);
  expect(sb.snaps.months().length).toBe(0);
});
