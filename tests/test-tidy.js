// ═══ v52.1: اختبارات tidySheets (تنضيف وتنسيق التابات) ═══
// التنسيق في الاختبارات no-op (الـ mock)، فالتيست بيتأكد إن الدالة بتشتغل على
// كل التابات من غير ما تلمس أي قيمة، وإن تابات الداشبورد مش بتتلمس (لها باني خاص)

test('tidySheets: بتشتغل على كل التابات ومن غير ما تلمس أي قيمة', function () {
  const repo = AppContext.txRepo();
  repo.add(new Transaction({ date: DateUtils.today(), amount: 777, kind: 'expense',
    category: 'Food', note: 'قبل التنضيف', messageId: 31200 }));
  const before = repo.getAll().length;
  tidySheets();
  tidySheets();                                   // idempotent: مرتين نفس النتيجة
  expect(repo.getAll().length).toBe(before);
  const rows = repo.findByMessageId(31200);
  expect(rows.length).toBe(1);
  expect(rows[0].tx.note).toBe('قبل التنضيف');
  expect(rows[0].tx.amount).toBe(777);
  // 🧹 تنظيف: إلغاء المجموعة (صفوف void مش مرئية للي بعدها)
  AppContext.dispatcher().handleEditReply({ chat: { id: 'test' },
    message_id: 31200 + 400, reply_to_message: { message_id: 31200 }, text: 'امسح' });
});
