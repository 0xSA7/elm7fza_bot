// ═══ v69: اختبارات الفورمات المتسامح للديون وكلام اللوحة ═══
// حادثة 12/12: «/repaid عبدالرحمن ٥٠٠ج» رجعت كارت صيغة غلط لأن البرسر القديم كان بيقبل
// رقم مجرد بعد الاسم بس. المفروض دلوقتي: المبلغ في أي مكان وبأي وحدة (ج/جنيه/EGP/LE)،
// والتاريخ في أي مكان، وكلام اللوحة (سددت/جمعت/ملهوش حاجة/أمانة/امسح) بيتفهم محلياً،
// والاسم بيتحل ضد الدفتر بقاعدة الاحتواء الوحيد (كل واحد مرة واحدة، ولا قرعة أبداً).

test('v69: التوصيل · البرسر المتسامح ومحرك اللوحة والأوامر', function () {
  expect(CONFIG.VERSION).toBe(70);
  expect(typeof CHANGELOG[69]).toBe('string');
  expect(typeof parseDebtEntry).toBe('function');
  expect(typeof parseDebtBoardReply).toBe('function');
  expect(typeof resolveBoardPerson).toBe('function');
  expect(typeof resolveNameInList).toBe('function');
  expect(typeof normBoardText).toBe('function');
  expect(typeof boardOpenRows).toBe('function');
  expect(typeof resolveDebtArgPerson).toBe('function');
  expect(typeof sendGroupCard).toBe('function');
  expect(typeof debtsBoardCommand).toBe('function');
  expect(typeof migrateToV69).toBe('function');
  expect(CONFIG.BOARD.LINKS_MAX).toBe(30);
  // العلم شغال وبيقفل فعلاً
  expect(FeatureFlags.isEnabled('status_board')).toBe(true);
  expect(FeatureFlags.resolve('status')).toBe('status_board');
  expect(FeatureFlags.resolve('الحالة')).toBe('status_board');
  const menu = CONFIG.COMMAND_MENU.map(function (c) { return c.command; });
  expect(menu.indexOf('status')).not.toBe(-1);
  expect(menu.indexOf('system')).not.toBe(-1);
  const map = AppContext.commands().map;
  expect(typeof map.status).toBe('function');
  expect(typeof map.system).toBe('function');
  // البرومبت بقى فيه قاعدة الأمانة وتغيير النوع
  expect(AppContext.ai().buildPrompt('test').indexOf('honesty')).not.toBe(-1);
});

test('الجنيهات: «عبدالرحمن ٥٠٠ج» و«500 EGP» بيتفهموا أرقام', function () {
  const a = parseDebtEntry('عبدالرحمن ٥٠٠ج');
  expect(a.name).toBe('عبدالرحمن');
  expect(a.amount).toBe(500);
  const b = parseDebtEntry('عبدالرحمن 500 EGP');
  expect(b.amount).toBe(500);
  const c = parseDebtEntry('عبدالرحمن 350egp');
  expect(c.amount).toBe(350);
});

test('الوحدة كلمة لوحدها بتتاكل والاسم بيفضل نضيف', function () {
  const a = parseDebtEntry('500 جنيه عبدالرحمن');
  expect(a.amount).toBe(500);
  expect(a.name).toBe('عبدالرحمن');
  const b = parseDebtEntry('500 LE عبدالرحمن');
  expect(b.amount).toBe(500);
  expect(b.name).toBe('عبدالرحمن');
  const c = parseDebtEntry('عبدالرحمن 750 جنيها');
  expect(c.amount).toBe(750);
  expect(c.name).toBe('عبدالرحمن');
});

test('الجنب: «ج٥٠٠» = 500 جنيه مش اسم', function () {
  const a = parseDebtEntry('عبدالرحمن ج٥٠٠');
  expect(a.amount).toBe(500);
  expect(a.name).toBe('عبدالرحمن');
});

test('المبلغ في أي مكان: اسم-الأول أو مبلغ-الأول والتاريخ في الآخر', function () {
  const a = parseDebtEntry('500 عبدالرحمن 2026-12-12');
  expect(a.amount).toBe(500);
  expect(a.name).toBe('عبدالرحمن');
  expect(a.date).toBe('2026-12-12');
  const b = parseDebtEntry('عبدالرحمن 2026-12-12 500');
  expect(b.amount).toBe(500);
  expect(b.name).toBe('عبدالرحمن');
  expect(b.date).toBe('2026-12-12');
  // الصيغة القديمة الصارمة شغالة زي ما هي
  const c = parseDebtEntry('صاحبي 200 2026-08-28');
  expect(c.name).toBe('صاحبي');
  expect(c.amount).toBe(200);
  expect(c.date).toBe('2026-08-28');
});

test('العشري والفاصل العربي: «١٬٥٠٠» و«1,500.75» أرقام مش أسماء', function () {
  const a = parseDebtEntry('عبدالرحمن ١٬٥٠٠');
  expect(a.amount).toBe(1500);
  const b = parseDebtEntry('عبدالرحمن 1,500.75');
  expect(b.amount).toBe(1500.75);
});

test('كلمة الاتجاه قبل الاسم تتاكل: «500 من عبدالرحمن»', function () {
  const a = parseDebtEntry('500 من عبدالرحمن');
  expect(a.amount).toBe(500);
  expect(a.name).toBe('عبدالرحمن');
});

test('من غير مبلغ أو من غير اسم → كارت الصيغة، مش تخمين', function () {
  expect(parseDebtEntry('عبدالرحمن')).toBe(null);
  expect(parseDebtEntry('500')).toBe(null);
  expect(parseDebtEntry('')).toBe(null);
  expect(parseDebtEntry('عبدالرحمن موبايل')).toBe(null);
});

test('كلام اللوحة: سددت وجمعت وملهوش حاجة وأمانة وامسح', function () {
  let p = parseDebtBoardReply('سددت عبدالرحمن ٥٠٠ج');
  expect(p.action).toBe('repaid');
  expect(p.person).toBe('عبدالرحمن');
  expect(p.amount).toBe(500);
  p = parseDebtBoardReply('جمعت منه ٣٠٠');
  expect(p.action).toBe('collected');
  expect(p.person).toBe('');
  expect(p.amount).toBe(300);
  p = parseDebtBoardReply('استردت من عبدالرحمن ٢٥٠');
  expect(p.action).toBe('collected');
  expect(p.person).toBe('عبدالرحمن');
  p = parseDebtBoardReply('عبدالرحمن ملهوش حاجة عندي');
  expect(p.action).toBe('settled');
  expect(p.person).toBe('عبدالرحمن');
  expect(p.amount).toBe(null);
  p = parseDebtBoardReply('سابها عندي أمانة لعبدالرحمن');
  expect(p.action).toBe('tohold');
  expect(p.amount).toBe(null);
  p = parseDebtBoardReply('امسح عبدالرحمن كان غلط');
  expect(p.action).toBe('void');
  expect(p.person).toBe('عبدالرحمن');
});

test('كلام اللوحة: الوعد عمره ما بيتسجل و«نص الحساب» نص بالظبط', function () {
  expect(parseDebtBoardReply('لسه ما سددتش له').action).toBe('unknown');
  expect(parseDebtBoardReply('شكراً على المتابعة').action).toBe('unknown');
  expect(parseDebtBoardReply('صباح الخير').action).toBe('unknown');
  const p = parseDebtBoardReply('سددت له نص الحساب');
  expect(p.action).toBe('repaid');
  expect(p.amount).toBe('half');
});

test('كلام اللوحة: الفعل بصيغة المتصل بيها («امسحها») عمره ما بيتحسب اسم', function () {
  const p = parseDebtBoardReply('امسحها خلاص لعبدالرحمن');
  expect(p.action).toBe('void');
  expect(p.person).toBe('لعبدالرحمن');   // اللام بتحل بالاحتواء في المقبض مش في البرسر
  const book = { owed: {}, due: { 'عبدالرحمن': { EGP: 300 } } };
  expect(resolveBoardPerson(book, p.person).person).toBe('عبدالرحمن');
});

test('حل الاسم: المطابقة بالمسافات والاحتواء الوحيد، ولا قرعة أبداً', function () {
  const book = { owed: { 'عبدالرحمن': { EGP: 500 }, 'احمد سمير': { EGP: 100 } },
                 due: { 'احمد علي': { EGP: 50 } } };
  expect(resolveBoardPerson(book, 'عبدالرحمن').person).toBe('عبدالرحمن');
  expect(resolveBoardPerson(book, 'عبد الرحمن').person).toBe('عبدالرحمن');   // مسافة زيادة
  expect(resolveBoardPerson(book, 'عبد').person).toBe('عبدالرحمن');          // احتواء وحيد
  expect(resolveBoardPerson(book, 'احمد').ambiguous).toBe(true);             // اتنين → سؤال
  expect(resolveBoardPerson(book, 'محمود').person).toBe(null);               // مجهول → سؤال
  expect(resolveBoardPerson(book, '').person).toBe(null);
});

test('حل الاسم: القاموس الشخصي بيتقدم على الاحتواء', function () {
  // نفس تجهيز test-holds: القاموس متسجل قبل الاختبار عشان الأولوية للقاموس مش للاحتواء
  PropertiesService.getScriptProperties().setProperty(
    'PERSON_ALIASES', JSON.stringify({ 'حسن': 'Hassan', 'حسني': 'Hassan' }));
  __resetPersonCaches();
  const names = ['Hassan', 'حسني'];
  expect(resolveNameInList(names, 'حسن')).toBe('Hassan');
  expect(resolveNameInList(names, 'حسني')).toBe('Hassan');
  // تنظيف: القاموس العام مكان الاختبار اللي بعده (كل ملف بجهز حاله هو)
  PropertiesService.getScriptProperties().deleteProperty('PERSON_ALIASES');
  __resetPersonCaches();
});

test('المنيو والكارت: /status كارت مركز و/system حالة النظام', function () {
  const s = CONFIG.COMMAND_MENU.filter(function (c) { return c.command === 'status'; })[0];
  expect(s.description.indexOf('كارت')).not.toBe(-1);
  const sys = CONFIG.COMMAND_MENU.filter(function (c) { return c.command === 'system'; })[0];
  expect(sys.description.indexOf('النظام')).not.toBe(-1);
});

test('نفس أسماء السلفتيست: عينات الديون واللوحة موجودة (32 → 41)', function () {
  const kinds = SELFTEST_SAMPLES.map(function (s) { return s.kind; });
  expect(kinds.filter(function (k) { return k === 'debtargs'; }).length).toBe(2);
  expect(kinds.filter(function (k) { return k === 'board'; }).length).toBe(2);
  expect(kinds.filter(function (k) { return k === 'status'; }).length).toBe(1);
  expect(kinds.filter(function (k) { return k === 'holds'; }).length).toBe(4);
  expect(SELFTEST_SAMPLES.length).toBe(41);
});
