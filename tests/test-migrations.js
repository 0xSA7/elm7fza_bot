// ═══ v48.1: اختبارات الميجرايشن + فاليديشن الشيت القديم ═══
// حادثة الإنتاج: قايمة فاليديشن يدوية مقفولة على عمود الفئة (E)
// رفضت كتابة الميجرايشن كلها ورمت Exception على خلية E195.
// الميجرايشن بقى بيمسح القواعد دي قبل ما يكتب · والموك بيمثّل سلوك جوجل

const SB = 'Validation Sandbox';   // شيت رملي للقواعد، بعيد عن داتا باقي التيستات

function sbSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  return ss.getSheetByName(SB) || ss.insertSheet(SB);
}

function txSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  return ss.getSheetByName('Transactions') || ss.insertSheet('Transactions');
}

function cleanV48State() {
  // صفوف التيست تتشال والقواعد تتمسح، عشان التيستات اللي بعدنا تشتغل صح
  const repo = AppContext.txRepo();
  [9501, 9502].forEach(function (mid) {
    const found = repo.findByMessageId(mid);
    if (found.length) repo.deleteRows(found);
  });
  repo._memo = null;
  txSheet().getRange(1, 1, txSheet().getMaxRows(), 9).clearDataValidations();
}

test('المحاكاة: القايمة المقفولة بترفض القيمة الغريبة زي حادثة E195 بالظبط', function () {
  const sh = sbSheet();
  sh.getRange(2, 5, 50, 1).setDataValidation({ values: ['Food', 'Transport'], reject: true });

  let err = null;
  try { sh.getRange(3, 5, 1, 1).setValues([['Gifts']]); } catch (e) { err = String(e); }
  expect(err).toContain('violates the data validation rules');

  // القيمة المسموحة بتعدي عادي والقايمة مش بتوقف الكتابة الصح
  sh.getRange(3, 5, 1, 1).setValues([['Food']]);

  sh.getRange(1, 1, sh.getMaxRows(), sh.getMaxColumns()).clearDataValidations();
});

test('الميجرايشن: بيمسح الفاليديشن القديمة قبل الكتابة فبيخلص من غير Exception', function () {
  cleanV48State();
  const repo = AppContext.txRepo();
  repo.append(['2026-11-20', 75, 'EGP', 'expense', 'Food', 'عزومة صحاب', 'raw', 9501, new Date()]);
  repo._memo = null;

  // نفس شكل القايمة القديمة: مفيش فيها Gifts ولا أسماء الناس ولا الأغراض
  const sh = txSheet();
  sh.getRange(2, 5, sh.getMaxRows() - 1, 1).setDataValidation(
    { values: ['Food', 'Transport', 'Salary', 'Category'], reject: true });

  // قبل v48.1 كان السطر اللي بعد ده بيرمي Exception ويوقف الميجرايشن كله
  migrateToV48();
  repo._memo = null;

  const rows = repo.getAll().filter(function (t) { return Number(t.messageId) === 9501; });
  expect(rows.length).toBe(1);
  expect(rows[0].category).toBe('Gifts');          // العزومة اتنقلت رغم القاعدة
  expect(txValidationCount()).toBe(0);             // والقاعدة اتشالت خلاص

  cleanV48State();
});

test('clearLegacyValidations: بيمسح قواعد Transactions من الشيت كله', function () {
  cleanV48State();
  const sh = txSheet();
  sh.getRange(2, 5, 100, 1).setDataValidation({ values: ['Food'], reject: true });
  expect(txValidationCount()).toBeGreaterThanOrEqual(1);

  clearLegacyValidations();

  expect(txValidationCount()).toBe(0);
  cleanV48State();
});
