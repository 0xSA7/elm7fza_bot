// ═══ v51: اختبارات التصنيف · قاموس أوسع + قايمة مقفولة + تعلم من التصحيح ═══
// خطة التصميم §5: قواعد أولاً ثم AI · القايمة المقفولة للـ AI ·
// والتصحيح بالريبلاي بيتحول لقاعدة شخصية (CATEGORY_HINTS / PERSON_ALIASES)

// 🧹 القواعد المتعلمة بتتمسح قبل وبعد كل اختبار عشان العزل
function resetLearnedState() {
  clearCategoryHints();
  try {
    PropertiesService.getScriptProperties().deleteProperty('PERSON_ALIASES');
  } catch (e) {}
  __resetHintsCache();
  __resetPersonCaches();
  __resetCategoryCache();
}

test('القاموس المدمج: كلمات الملحق أ بتشتغل محلياً وبصفر توكنز', function () {
  const brain = AppContext.brain();
  const cases = {
    '50 مولد': 'Gifts', '30 هدية': 'Gifts', '20 عيد': 'Gifts',
    '120 جزمة': 'Clothes', '15 مية': 'Food', '25 ماية': 'Food',
    '300 تحاليل': 'Health', '80 استشارة': 'Health', '45 امتحان': 'Education',
    '60 فرابية': 'Outings', '35 قعدة': 'Outings', '40 حلاقة': 'Personal'
  };
  Object.keys(cases).forEach(function (msg) {
    const r = brain.try(msg);
    expect(r && r.type === 'tx').toBe(true);
    expect(r.transactions[0].category).toBe(cases[msg]);
  });
});

test('الفاليديشن: الـ AI مش بيتسجل بتصنيف مخترع · «غيره» + علامة مراجعة', function () {
  resetLearnedState();
  const tx = Transaction.fromGemini(
    { amount: 90, kind: 'expense', category: 'Treats-مش-موجود', date: '2026-11-20' }, 'تجربة', 1);
  expect(tx.category).toBe('Other');
  expect(tx.needsReview).toBe(true);
  // وعرضه فيه علامة المراجعة
  expect(tx.displayLine('ar').indexOf('مراجعة')).not.toBe(-1);

  // التصنيف المعروف بيعدي زي ما هو ومن غير علامة
  const ok = Transaction.fromGemini(
    { amount: 90, kind: 'expense', category: 'Food', date: '2026-11-20' }, 'تجربة', 2);
  expect(ok.category).toBe('Food');
  expect(ok.needsReview).toBe(false);

  // الديون والأمانات مالهاش قايمة: اسم الشخص بيعدي (مكان الفئة اسم مش تصنيف)
  const loan = Transaction.fromGemini(
    { amount: 200, kind: 'loan_in', category: 'صاحبي-بتهجئة-حرة' }, 'تجربة', 3);
  expect(loan.category).toBe('صاحبي-بتهجئة-حرة');
  expect(loan.needsReview).toBe(false);
  resetLearnedState();
});

test('الفاليديشن: fromRow مابيلمس التصنيفات القديمة (الصفوف التاريخية زي ما هي)', function () {
  const restored = Transaction.fromRow(
    ['2026-10-01', 50, 'EGP', 'expense', 'تصنيف-قديم-من-قبل-القايمة', 'ملاحظة', 'raw', 7, new Date(), '', '']);
  expect(restored.category).toBe('تصنيف-قديم-من-قبل-القايمة');
  expect(restored.needsReview).toBe(false);
  expect(restored.voidRef).toBe('');
});

test('التعلم: تصحيح التصنيف بيتحفظ قاعدة شخصية بيشتغل بيها فوراً', function () {
  resetLearnedState();
  const repo = AppContext.txRepo();
  const d = AppContext.dispatcher();

  // أصل: «قهوة 50» اتصنفت Outings (من القاموس المدمج)
  d.persistAndReply({ chat: { id: 'test' }, message_id: 9601, text: 'قهوة 50' },
    { transactions: [new Transaction({ date: DateUtils.today(), amount: 50,
      kind: 'expense', category: 'Outings', note: 'قهوة',
      rawText: 'قهوة 50', messageId: 9601 })] });

  // تصحيح بالريبلاي: «50 اكل» → Food، نفس المبلغ → القاعدة تتعلم
  d.handleEditReply({ chat: { id: 'test' }, message_id: 9602,
    reply_to_message: { message_id: 9601 }, text: '50 اكل' });

  const hints = getCategoryHints();
  expect(hints['قهوة']).toBe('Food');

  // 🧠 القاعدة بتتقدم على القاموس المدمج: «قهوة» بقت Food حتى في العقل المحلي
  const r = AppContext.brain().try('30 قهوة');
  expect(r && r.type === 'tx').toBe(true);
  expect(r.transactions[0].category).toBe('Food');

  // وفي برومبت الـ AI كمان (عشان التصحيح يتطبق في اللغة الحرة)
  expect(AppContext.ai().buildPrompt('test').indexOf('قهوة→Food')).not.toBe(-1);
  resetLearnedState();
});

test('التعلم: القاعدة ما بتتعلمش لو التصحيح مش واضح (كلمتين أو أكتر)', function () {
  resetLearnedState();
  const repo = AppContext.txRepo();
  const d = AppContext.dispatcher();

  d.persistAndReply({ chat: { id: 'test' }, message_id: 9605, text: 'غدا وسلطة 50' },
    { transactions: [new Transaction({ date: DateUtils.today(), amount: 50,
      kind: 'expense', category: 'Food', note: '',
      rawText: 'غدا وسلطة 50', messageId: 9605 })] });
  d.handleEditReply({ chat: { id: 'test' }, message_id: 9606,
    reply_to_message: { message_id: 9605 }, text: '50 اكل' });

  // كلمتين محتملين (غدا + سلطة) → مش واضحة → مفيش تعلم
  expect(Object.keys(getCategoryHints()).length).toBe(0);
  resetLearnedState();
});

test('التعلم: تصحيح اسم شخص → alias يوحّد التهجئة من التنفيذ اللي بعده', function () {
  resetLearnedState();
  const repo = AppContext.txRepo();
  const d = AppContext.dispatcher();
  const KNOWN = 'سميع-تيست', TYPO = 'سميعو-تيست';   // أسماء فريدة ما تتلخبطش مع باقي التيستات

  // الاسم الصح معروف في الدفتر (سلفة ليه)، والتهجئة الغلط مجهولة
  repo.add(new Transaction({ date: DateUtils.today(), amount: 100,
    kind: 'loan_out', category: KNOWN, messageId: 9610 }));

  d.persistAndReply({ chat: { id: 'test' }, message_id: 9611, text: 'استلفت 200 من ' + TYPO },
    { transactions: [new Transaction({ date: DateUtils.today(), amount: 200,
      kind: 'loan_in', category: TYPO, note: '',
      rawText: 'استلفت 200 من ' + TYPO, messageId: 9611 })] });

  // تصحيح بالريبلاي: الاسم الصح (معروف) → alias التهجئة الغلط → الصح يتعلم
  d.handleCommandEditReply({ chat: { id: 'test' }, message_id: 9612,
    reply_to_message: { message_id: 9611 }, text: '/borrowed ' + KNOWN + ' 200' });

  // الدفتر اتوحد: التهجئة الغلط بقت الاسم الصح
  const book = AppContext.finance().debtBook();
  expect(typeof book.owed[TYPO]).toBe('undefined');
  expect(book.owed[KNOWN].EGP).toBe(200);
  // والقاعدة نفسها بتشتغل من غير تصحيح تاني
  expect(canonicalPerson(TYPO)).toBe(KNOWN);
  resetLearnedState();
});

test('/hints: بيعرض القواعد المتعلمة و reset بيمسحها', function () {
  resetLearnedState();
  const deps = AppContext.dispatcher().deps;
  saveCategoryHint('كشري', 'Food');
  __mockFetchLog.calls = [];

  AppContext.commands().run('hints', deps, { chat: { id: 'test' }, message_id: 9620 }, '');

  const last = __mockFetchLog.calls[__mockFetchLog.calls.length - 1].payload;
  expect(String(last).indexOf('كشري')).not.toBe(-1);
  expect(String(last).indexOf('Food')).not.toBe(-1);
  expect(String(last).indexOf('hints')).not.toBe(-1);

  AppContext.commands().run('hints', deps,
    { chat: { id: 'test' }, message_id: 9621 }, 'reset');
  expect(Object.keys(getCategoryHints()).length).toBe(0);
  resetLearnedState();
});

test('البرومبت: فيه قاعدة القايمة المقفولة وقاموس أوسع', function () {
  const p = AppContext.ai().buildPrompt('تجربة');
  expect(p.indexOf('closedlist')).not.toBe(-1);            // قاعدة القايمة المقفولة
  expect(p.indexOf('NEVER invent a category')).not.toBe(-1);
  expect(p.indexOf('جزمة')).not.toBe(-1);                  // قاموس الملحق أ
  expect(p.indexOf('امتحان')).not.toBe(-1);
  // ومن غير قواعد شخصية: سطر القاموس الشخصي مش بيظهر
  resetLearnedState();
  expect(AppContext.ai().buildPrompt('تجربة').indexOf('userhints')).toBe(-1);
});
