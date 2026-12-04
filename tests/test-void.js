// ═══ v51: اختبارات الإلغاء · «امسح» و /undo بينسقوا صفوف void والفلوس بترجع ═══
// القاعدة: الأصل بيفضل في الشيت + صف إلغاء مرآة بيتسجل جنبه (الفعل وإلغاؤه)،
// وكل الحسابات (العداد، الدفاتر، المظاريف) بتحسب من الحي بس.

function seedVoidGroup(mid, date, txs) {
  AppContext.dispatcher().persistAndReply(
    { chat: { id: 'test' }, message_id: mid, text: 'seed ' + mid },
    { transactions: txs.map(function (t) {
      return new Transaction(Object.assign({ date: date, messageId: mid }, t));
    }) });
}

test('الإلغاء: خصم ملغي بيرجع للعداد والحركة تفضل في السجل', function () {
  const repo = AppContext.txRepo();
  const rw = AppContext.runwayRepo();
  const start = DateUtils.today(-2), end = DateUtils.today(+20);
  rw.set(start, end, 0);

  seedVoidGroup(9301, DateUtils.today(-1), [
    { amount: 300, kind: 'expense', category: 'Transport', note: 'مرواح' }]);

  const st1 = AppContext.finance().runwayStatus();
  const spent1 = st1.spentSince;

  const d = AppContext.dispatcher();
  const beforeRaw = repo.getAllRaw().length;
  d.handleEditReply({ chat: { id: 'test' }, message_id: 9302,
    reply_to_message: { message_id: 9301 }, text: 'امسح' });

  // ❌ الفلوس رجعت: المصروف خرج من الصرف والمتبقي زاد بقدره
  const st2 = AppContext.finance().runwayStatus();
  expect(st2.spentSince).toBe(spent1 - 300);
  expect(st2.remaining).toBe(st1.remaining + 300);
  // 📝 السجل كامل: صف الإلغاء المرآة اتضاف جنب الأصل (اللي فضل)
  expect(repo.getAllRaw().length).toBe(beforeRaw + 1);
  expect(repo.isVoided(9301)).toBe(true);
  // 💵 عمود Amount في شيت العداد مابيتأثرش (دخل مفيش) وبيرجع نفس القبض
  const in1 = rw.refreshAmount(repo);
  expect(rw.refreshAmount(repo)).toBe(in1);
});

test('الإلغاء: إيداع (دخل) ملغي بيتشال من القبض', function () {
  const repo = AppContext.txRepo();
  const rw = AppContext.runwayRepo();
  rw.set(DateUtils.today(-2), DateUtils.today(+20), 0);

  seedVoidGroup(9310, DateUtils.today(-1), [
    { amount: 1000, kind: 'income', category: 'Free Money', note: 'شغل صغير' }]);

  const in1 = rw.refreshAmount(repo);                // الدخل محسوب
  const st1 = AppContext.finance().runwayStatus();

  const d = AppContext.dispatcher();
  d.handleEditReply({ chat: { id: 'test' }, message_id: 9311,
    reply_to_message: { message_id: 9310 }, text: 'امسح دي' });

  // 💵 القبض نقص بقدر الإيداع الملغي
  expect(rw.refreshAmount(repo)).toBe(in1 - 1000);
  const st2 = AppContext.finance().runwayStatus();
  expect(st2.inSince).toBe(st1.inSince - 1000);
  expect(repo.isVoided(9310)).toBe(true);
});

test('الإلغاء: مجموعة /spend (مصروف + فك تخصيص) بترجع المظروف كامل', function () {
  const repo = AppContext.txRepo();
  const d = AppContext.dispatcher();
  const fin = AppContext.finance();
  const purpose = 'مظروف-فريد-9321';   // اسم فريد عشان داتا التيستات التانية ما تتلخبطش

  // إيداع في المظروف
  seedVoidGroup(9320, DateUtils.today(-1), [
    { amount: 1000, kind: 'earmark', category: purpose }]);
  // صرف من المظروف: المصروف المربوط بس · صف فك التخصيص بيتولد في save لوحده
  //    (زي /spend موبايل 300 بالظبط: مجموعة من صفين برقم رسالة واحد)
  seedVoidGroup(9321, DateUtils.today(-1), [
    { amount: 300, kind: 'expense', category: 'Personal', note: purpose,
      source: 'earmark:' + purpose }]);

  const marks1 = fin.holdsBook().marks[purpose].EGP;
  expect(marks1).toBe(700);                            // 1000 محجوزة - 300 اتصرفت
  expect(repo.findByMessageId(9321).length).toBe(2);   // المصروف + صف فك التخصيص

  const live1 = repo.getAll().length, raw1 = repo.getAllRaw().length;
  d.handleEditReply({ chat: { id: 'test' }, message_id: 9322,
    reply_to_message: { message_id: 9321 }, text: 'امسح العملية كلها' });

  // المظروف رجع كامل والمصروف مش محسوب
  expect(fin.holdsBook().marks[purpose].EGP).toBe(1000);
  expect(repo.isVoided(9321)).toBe(true);
  // الفعل وإلغاؤه: الحي قل صفين (المصروف + فك التخصيص) والخام زاد صفّي الإلغاء المرآة
  expect(repo.getAll().length).toBe(live1 - 2);
  expect(repo.getAllRaw().length).toBe(raw1 + 2);
});

test('الإلغاء: امسح مرتين = طمأنة من غير صفوف جديدة', function () {
  const repo = AppContext.txRepo();
  const d = AppContext.dispatcher();
  seedVoidGroup(9325, DateUtils.today(-1), [
    { amount: 50, kind: 'expense', category: 'Food', note: 'سناكس' }]);

  d.handleEditReply({ chat: { id: 'test' }, message_id: 9326,
    reply_to_message: { message_id: 9325 }, text: 'امسح' });
  const raw1 = repo.getAllRaw().length;

  // تاني (إعادة محاولة أو امسح مكرر) = مفيش أي صف جديد
  d.handleEditReply({ chat: { id: 'test' }, message_id: 9327,
    reply_to_message: { message_id: 9325 }, text: 'امسح' });
  expect(repo.getAllRaw().length).toBe(raw1);

  const sent = __mockFetchLog.calls.length;
  d.handleEditReply({ chat: { id: 'test' }, message_id: 9328,
    reply_to_message: { message_id: 9325 }, text: 'الغي' });
  expect(repo.getAllRaw().length).toBe(raw1);
  expect(__mockFetchLog.calls.length).toBe(sent + 1);   // رسالة الطمأنة بعتت
});

test('الإلغاء: تعديل مجموعة ملغاة بيحييها وينضف صفوف الإلغاء القديمة', function () {
  const repo = AppContext.txRepo();
  const d = AppContext.dispatcher();
  seedVoidGroup(9330, '2026-10-29', [
    { amount: 100, kind: 'expense', category: 'Outings', note: 'قهوة' }]);

  d.handleEditReply({ chat: { id: 'test' }, message_id: 9331,
    reply_to_message: { message_id: 9330 }, text: 'امسح' });
  expect(repo.isVoided(9330)).toBe(true);

  // تصحيح على المجموعة الملغاة = إحياء: القديم يتشال وإلغاؤه القديم معاه
  d.handleEditReply({ chat: { id: 'test' }, message_id: 9332,
    reply_to_message: { message_id: 9330 }, text: '600 دوا' });

  const group = repo.findByMessageId(9330);
  expect(group.length).toBe(1);
  expect(group[0].tx.category).toBe('Health');
  expect(repo.isVoided(9330)).toBe(false);              // إلغاء قديم اتشال
  expect(repo.findVoidRows(9330).length).toBe(0);
});

test('undo: بيلغي آخر مجموعة حية (مش آخر صف خام)', function () {
  const repo = AppContext.txRepo();
  const d = AppContext.dispatcher();
  const fin = AppContext.finance();

  seedVoidGroup(9340, DateUtils.today(-1), [
    { amount: 120, kind: 'expense', category: 'Food', note: 'غدا' }]);
  seedVoidGroup(9341, DateUtils.today(-1), [
    { amount: 80, kind: 'expense', category: 'Transport', note: 'ميكروباص' }]);
  // إلغاء يدوي للأولى (تبقى آخر خام)، والحي الأخير هو التانية
  repo.voidGroup(repo.findByMessageId(9340), 9340, '');

  const live1 = repo.getAll().length;
  const raw1 = repo.getAllRaw().length;
  const reply = fin.undo();

  // رد الإلغاء واضح وفيه الحركة
  expect(String(reply).indexOf('ألغيت')).not.toBe(-1);
  expect(repo.isVoided(9341)).toBe(true);              // الحية الأخيرة هي اللي اتلغت
  expect(repo.isVoided(9340)).toBe(true);
  expect(repo.getAll().length).toBe(live1 - 1);        // حركة حية واحدة اتشالت
  expect(repo.getAllRaw().length).toBe(raw1 + 1);     // خام: صف إلغاء جديد بس

  // undo تاني مش بيتكسر (بيرجع رسالة أو يلغي اللي بعدها)
  expect(typeof fin.undo()).toBe('string');
});

test('undo: من غير أي حركة حية = رسالة اللطف مش Exception', function () {
  const fin = AppContext.finance();
  const r = fin.undo();
  expect(typeof r).toBe('string');
});

test('الباكاب: syncTransactions بيشمل صفوف الإلغاء (مرجع المراجعة كامل)', function () {
  const repo = AppContext.txRepo();
  const d = AppContext.dispatcher();
  seedVoidGroup(9345, DateUtils.today(-1), [
    { amount: 25, kind: 'expense', category: 'Food', note: 'أيس كريم' }]);
  d.handleEditReply({ chat: { id: 'test' }, message_id: 9346,
    reply_to_message: { message_id: 9345 }, text: 'امسح' });

  const n = AppContext.backup().syncTransactions();
  expect(n).toBe(repo.getAllRaw().length);             // الخام كامل بالملغي
  expect(n > repo.getAll().length).toBe(true);         // وفيه ملغي فعلاً
});

test('الفلترة: getAll بيفلتر الملغي وصفوف void نفسها في كل الحالات', function () {
  const repo = AppContext.txRepo();
  const d = AppContext.dispatcher();
  const before = repo.getAll().length;
  seedVoidGroup(9350, DateUtils.today(-1), [
    { amount: 40, kind: 'expense', category: 'Food', note: 'عيش' },
    { amount: 60, kind: 'expense', category: 'Food', note: 'جبنة' }]);
  expect(repo.getAll().length).toBe(before + 2);

  d.handleEditReply({ chat: { id: 'test' }, message_id: 9351,
    reply_to_message: { message_id: 9350 }, text: 'امسح' });
  expect(repo.getAll().length).toBe(before);           // رجع زي ما كان

  // existsByMessageId: رسالة «امسح» نفسها مش معاملة (ريبلاي عليها = إضافة عادية)
  expect(repo.existsByMessageId(9351)).toBe(false);
  // والأصل مفضل «متسجل» فإعادة إرسال نفس رسالته مش هتكرره
  expect(repo.existsByMessageId(9350)).toBe(true);
});

test('صف الإلغاء: بيتسجل بنوع void وبمرجع المجموعة في Void Ref', function () {
  const repo = AppContext.txRepo();
  const d = AppContext.dispatcher();
  seedVoidGroup(9355, '2026-10-28', [
    { amount: 200, kind: 'loan_in', category: 'صاحبي' }]);
  d.handleEditReply({ chat: { id: 'test' }, message_id: 9356,
    reply_to_message: { message_id: 9355 }, text: 'امسح' });

  const voids = repo.getAllRaw().filter(function (t) {
    return t.kind === 'void' && String(t.voidRef) === '9355';
  });
  expect(voids.length).toBe(1);
  expect(voids[0].amount).toBe(200);
  expect(voids[0].category).toBe('صاحبي');            // مرآة كاملة للأصل
  // وعرضه كإلغاء واضح
  expect(voids[0].displayLine('ar').indexOf('❌')).not.toBe(-1);
});

test('الإلغاء: جملة المسح الطويلة الحقيقية بتشتغل (حادثة 4:45 ص)', function () {
  // الرسالة الفعلية من جلسة 4:45: 58 حرف · كانت بتعدّي حد الـ 40 وبتروح
  // للـ AI اللي بيرد «تم مسح» من غير أي حاجة تحصل. دلوقتي إلغاء حقيقي.
  const repo = AppContext.txRepo();
  const d = AppContext.dispatcher();
  const LONG_DELETE = 'امسح كل العملية سواء كانت ايداع ف مظروف او سحب منه او من خارجه';

  expect(isDeleteIntent(LONG_DELETE)).toBe(true);      // 📏 الحد الجديد 80

  seedVoidGroup(9360, DateUtils.today(-1), [
    { amount: 1000, kind: 'expense', category: 'Personal', note: 'موبايل' }]);
  const live1 = repo.getAll().length;
  d.handleEditReply({ chat: { id: 'test' }, message_id: 9361,
    reply_to_message: { message_id: 9360 }, text: LONG_DELETE });

  expect(repo.isVoided(9360)).toBe(true);              // إلغاء حقيقي مش كلام
  expect(repo.getAll().length).toBe(live1 - 1);

  // والكلام الطويل جداً (> 80) لسه بيروح للـ AI يفهمه
  expect(isDeleteIntent('امسح ' + 'كلام كتير جداً '.repeat(10))).toBe(false);
});

test('الإلغاء: طلب مسح بصيغة حرة من الـ AI (delete flag) بينفذ نفس المحرك', function () {
  const repo = AppContext.txRepo();
  const d = AppContext.dispatcher();
  seedVoidGroup(9365, DateUtils.today(-1), [
    { amount: 150, kind: 'expense', category: 'Food', note: 'عشا' }]);

  // 🤖 الـ AI فهم إنها عملية مسح ورجّع delete=true (زي قاعدة البرومبت الجديدة)
  //    (بنstub النداء نفسه: قاعدة التوجيه هي المطلوب اختبارها مش الشبكة)
  const real = d.deps.ai.processCorrection;
  d.deps.ai.processCorrection = function () {
    return new ExtractionResult({ is_transaction: true, delete: true,
      transactions: [], reply: 'تمام' }, '', 9366);
  };
  const ret = d.handleEditReply({ chat: { id: 'test' }, message_id: 9366,
    reply_to_message: { message_id: 9365 },
    text: 'ارجع شيل الحركة دي نهائياً خلاص كانت غلط من الأول' });
  d.deps.ai.processCorrection = real;                 // 🧹 رجّعنا الحقيقي

  expect(ret).toBe(true);
  expect(repo.isVoided(9365)).toBe(true);
});
