// ═══ v41: اختبارات توحيد أسماء الناس في الدفتر ═══
// قصة الباص: الديون القديمة اتسجلت «حسن» بالعربي وسداد 500 اتهجّى «Hassan»
// → الدفتر حسبهم شخصين → رصيد حسن فضل 2,500 والسداد اختفى (سالب 500)

test('PERSON_MAP: حسن بتتوحد لـ Hassan بأي كتابة', function () {
  expect(canonicalPerson('حسن')).toBe('Hassan');
  expect(canonicalPerson('حسن')).toBe('Hassan');
  expect(canonicalPerson('Hassan')).toBe('Hassan');
  expect(canonicalPerson('Hassan')).toBe('Hassan');
});

test('الشيت القديم: صفوف حسن العربية بتتوحد وقت القراءة من غير أي تعديل يدوي', function () {
  const repo = AppContext.txRepo();
  // زي شيت المستخدم بالظبط: ديون قديمة بالعربي + سداد جديد بالإنجليزي
  repo.append(['2026-10-28', 2000, 'EGP', 'loan_in_off', 'حسن', 'دين قديم', 'raw', 9401, new Date()]);
  repo.append(['2026-10-28', 500, 'EGP', 'loan_in', 'حسن', 'شغل', 'raw', 9402, new Date()]);
  repo.append(['2026-11-03', 500, 'EGP', 'repay_out', 'Hassan', 'سداد لحسن', 'raw', 9403, new Date()]);
  repo._memo = null;   // الصفوف الخام اتكتبت على طول — لازم نفضّ الميمو

  const rows = repo.getAll().filter(function (t) {
    return Number(t.messageId) >= 9401 && Number(t.messageId) <= 9403;
  });
  expect(rows.length).toBe(3);
  rows.forEach(function (t) { expect(t.category).toBe('Hassan'); });
});

test('الدفتر: سداد 500 بيرجّع الرصيد الصح (2,000) ومفيش شخص منفصل', function () {
  const repo = AppContext.txRepo();
  // الشيت مشترك بين التيستات — ننضّف صفوف التيست اللي فات الأول
  [9401, 9402, 9403].forEach(function (mid) {
    const found = repo.findByMessageId(mid);
    if (found.length) repo.deleteRows(found);
  });

  repo.append(['2026-10-28', 2000, 'EGP', 'loan_in_off', 'حسن', 'دين قديم', 'raw', 9411, new Date()]);
  repo.append(['2026-10-28', 500, 'EGP', 'loan_in', 'حسن', 'ترجمة', 'raw', 9411, new Date()]);
  repo.append(['2026-11-03', 500, 'EGP', 'repay_out', 'Hassan', 'سداد', 'raw', 9412, new Date()]);
  repo._memo = null;

  const book = AppContext.finance().debtBook();
  expect(book.owed['Hassan']).toBe(2000);                    // ✅ 2500 - 500
  expect(Object.keys(book.owed).indexOf('حسن')).toBe(-1);   // مفيش «حسن» منفصل
  expect(Object.keys(book.owed).indexOf('Hassan')).not.toBe(-1);
});

test('حفظ جديد: AI رجّع «حسن» عربي → الصف بيتكتب Hassan موحّد', function () {
  const repo = AppContext.txRepo();
  const tx = Transaction.fromGemini(
    { amount: 500, kind: 'loan_in', category: 'حسن' }, 'استلفت من حسن', 9421);
  expect(tx.category).toBe('Hassan');
  repo.add(tx);
  const saved = repo.getAll().filter(function (t) { return Number(t.messageId) === 9421; });
  expect(saved.length).toBe(1);
  expect(saved[0].category).toBe('Hassan');
});

test('البرومبت: قايمة الناس بتمشي حتى لو الرسالة فيها أرقام', function () {
  // دي حالة السداد بالظبط — الرسالة فيها 500 فالسياق كله كان بيتشال قبل كده
  const line = AppContext.ai().contextLine('وريدت 500ج لحسن', false);
  expect(String(line).indexOf('People already in the debt book')).not.toBe(-1);
  expect(String(line).indexOf('Hassan')).not.toBe(-1);
});

test('البرومبت الكامل: buildPrompt فيه قايمة الناس وقاعدة إعادة الاستخدام', function () {
  const p = String(AppContext.ai().buildPrompt('وريدت 500ج لحسن'));
  expect(p.indexOf('People already in the debt book')).not.toBe(-1);
  expect(p.indexOf('reuse the exact spelling')).not.toBe(-1);
});

test('knownPeopleLine: بترجع string دايماً ومن غير ما تتكسر لو الدفتر فاضي', function () {
  expect(typeof AppContext.ai().knownPeopleLine()).toBe('string');
});

test('مسح السداد بالريبلاي بعد التوحيد: رصيد حسن بيرجع 2,500', function () {
  const repo = AppContext.txRepo();
  const d = AppContext.dispatcher();
  // الرسالة الأصلية بتاعة السداد — مجموعة واحدة تحت msg 9431
  d.persistAndReply({ chat: { id: 'test' }, message_id: 9431, text: 'وريدت 500ج لحسن' },
    { transactions: [new Transaction({ date: '2026-11-03', amount: 500, kind: 'repay_out',
                                       category: 'حسن', note: 'سداد لحسن', messageId: 9431 })] });
  expect(repo.findByMessageId(9431)[0].tx.category).toBe('Hassan');

  const before = AppContext.finance().debtBook().owed['Hassan'];

  // ريبلاي «امسح» على رسالة السداد → الفلوس ترجع
  d.handleEditReply({ chat: { id: 'test' }, message_id: 9432,
    reply_to_message: { message_id: 9431 }, text: 'امسح' });

  expect(repo.findByMessageId(9431).length).toBe(0);
  expect(AppContext.finance().debtBook().owed['Hassan']).toBe(before + 500);
});
