// ═══ v69: اختبارات كروت البوت كأهداف رد ═══
// قبل v69 كان الرد لازم يبقى على رسالة المستخدم نفسها: كارت «✅ اتسجلت» كان ميت.
// دلوقتي كل كارت تأكيد (تسجيل/تعديل/إلغاء) بيسجل نفسه في سجل الروابط، والرد عليه
// بيعدل نفس المجموعة · وكارت اللوحة (/debts) بيتسجل في BOARD_LINKS وبيفهم الكلام.

let __scSeq = 0;
function scSandbox() {
  __scSeq++;
  const txRepo = new TransactionRepository();
  txRepo.name = 'SaveCard SB' + __scSeq + ' TX';
  const runway = new RunwayRepository();
  runway.name = 'SaveCard SB' + __scSeq + ' RW';
  const budgetRepo = new BudgetRepository();
  budgetRepo.name = 'SaveCard SB' + __scSeq + ' BUD';
  const fin = new FinanceService(txRepo, budgetRepo, AppContext.lang(), runway);
  return { txRepo: txRepo, runway: runway, fin: fin, budgetRepo: budgetRepo };
}
function scDeps(sb) {
  const sent = [];
  let seq = 810000;
  return {
    sent: sent,
    telegram: { send: function (chat, text, extra) { sent.push({ id: ++seq, text: String(text) }); return seq; } },
    lang: AppContext.lang(), finance: sb.fin, props: AppContext.props(),
    txRepo: sb.txRepo, log: AppContext.logRepo(), backup: { markDirty: function () {} },
    brain: new IntentRouter(AppContext.lang(), sb.fin),
    ai: { processCorrection: function () { throw new Error('no AI in the save-card path'); } },
    runway: sb.runway, chatId: 'test', sheetUrl: 'https://sheet.test',
    notifier: { maybeNotify: function () {} }, deduper: { seen: function () { return false; }, mark: function () {} },
    buttons: new ButtonRouter()
  };
}
function scLinksClear() {
  try { AppContext.props().deleteProperty('AUDIT_LINKS'); } catch (e) {}
  __resetAuditLinksCache();
}

test('v69: كارت التسجيل بيتسجل هدف رد · الرسالة القديمة والكارت بيساووا بعض', function () {
  scLinksClear();
  const sb = scSandbox();
  const d = scDeps(sb);
  const msg = { chat: { id: 'test' }, message_id: 81001, text: '/lent عبدالرحمن 500' };
  recordDebt(d, msg, 'عبدالرحمن 500', 'loan_out');
  expect(d.sent.length).toBe(1);
  expect(sb.txRepo.findByMessageId(81001).length).toBe(1);
  expect(sb.txRepo.findByMessageId(81001)[0].tx.category).toBe('عبدالرحمن');
  // الكارت اتقفل في السجل وبيحل لنفس مجموعة الأصل
  const cardMid = d.sent[0].id;
  expect(resolveAuditLink(cardMid)).toBe('81001');
});

test('v69: الرد على كارت التسجيل بيقعدل نفس المجموعة', function () {
  scLinksClear();
  const sb = scSandbox();
  const d = scDeps(sb);
  const disp = new UpdateDispatcher(Object.assign({}, d));
  recordDebt(d, { chat: { id: 'test' }, message_id: 81010, text: '/lent عبدالرحمن 500' },
    'عبدالرحمن 500', 'loan_out');
  const cardMid = d.sent[0].id;

  // أمر تسجيل كرد على الكارت = استبدال مش إضافة (v49.1 من غير دوران على الرسالة الأصلية)
  // لازم يمر على dispatch عشان مسار «أمر-كرد-على-مجموعة» قبل مسار النص العادي
  const ret = disp.dispatch({ chat: { id: 'test' }, message_id: 81011,
    reply_to_message: { message_id: cardMid }, text: '/lent عبدالرحمن 700' }, 99911);
  expect(ret).toBe(true);
  const group = sb.txRepo.findByMessageId(81010);
  expect(group.length).toBe(1);
  expect(group[0].tx.amount).toBe(700);
  expect(sb.txRepo.findByMessageId(81011).length).toBe(0);   // الرسالة الجديدة نفسها مش مجموعة
});

test('v69: الرد على كارت الإلغاء = طمأنة من غير صفوف جديدة', function () {
  scLinksClear();
  const sb = scSandbox();
  const d = scDeps(sb);
  const disp = new UpdateDispatcher(Object.assign({}, d));
  sb.txRepo.add(new Transaction({ date: DateUtils.today(), kind: 'expense', category: 'Food',
    amount: 100, messageId: 81020 }));
  const originals = sb.txRepo.findByMessageId(81020);
  disp.applyVoidReply({ chat: { id: 'test' }, message_id: 81021,
    reply_to_message: { message_id: 81020 }, text: 'امسح' }, originals, '81020');
  const voidCard = d.sent[d.sent.length - 1].id;
  expect(resolveAuditLink(voidCard)).toBe('81020');

  // رد تاني على كارت الإلغاء بـ «امسح» → طمأنة، مفيش صفوف إلغاء جديدة
  const before = sb.txRepo.getAllRaw().length;
  disp.routeText({ chat: { id: 'test' }, message_id: 81022,
    reply_to_message: { message_id: voidCard }, text: 'امسح' });
  expect(sb.txRepo.getAllRaw().length).toBe(before);
  expect(d.sent[d.sent.length - 1].text).toContain('دي ملغاة خلاص');
});

test('v69: كارت التعديل نفسه هدف رد · تصحيح تاني على نفس المجموعة', function () {
  scLinksClear();
  const sb = scSandbox();
  const d = scDeps(sb);
  const disp = new UpdateDispatcher(Object.assign({}, d));
  sb.txRepo.add(new Transaction({ date: '2026-10-29', kind: 'expense', category: 'Transport',
    amount: 30, messageId: 81030, rawText: '30ج مرواح' }));
  const originals = sb.txRepo.findByMessageId(81030);
  // تعديل أول: عقل محلي «50 مواصلات»
  disp.handleEditReply({ chat: { id: 'test' }, message_id: 81031,
    reply_to_message: { message_id: 81030 }, text: '50 مواصلات' }, '81030');
  const editCard = d.sent[d.sent.length - 1].id;
  expect(sb.txRepo.findByMessageId(81030)[0].tx.amount).toBe(50);
  expect(resolveAuditLink(editCard)).toBe('81030');

  // تعديل تاني بالرد على كارت التعديل الأول
  disp.routeText({ chat: { id: 'test' }, message_id: 81032,
    reply_to_message: { message_id: editCard }, text: '70 مواصلات' });
  expect(sb.txRepo.findByMessageId(81030)[0].tx.amount).toBe(70);
});

test('v69: persistAndReply بيقفل الكارت · وكارت التكرار ميت (مش هدف)', function () {
  scLinksClear();
  const sb = scSandbox();
  const d = scDeps(sb);
  const disp = new UpdateDispatcher(Object.assign({}, d));
  disp.persistAndReply({ chat: { id: 'test' }, message_id: 81040, text: 'اكل 100' },
    { transactions: [new Transaction({ date: DateUtils.today(), kind: 'expense',
      category: 'Food', amount: 100, messageId: 81040 })] });
  const cardMid = d.sent[0].id;
  expect(resolveAuditLink(cardMid)).toBe('81040');

  // نفس الرسالة تاني (إعادة من الطابور) → كارت «متسجلة قبل كده» من غير ربط جديد
  disp.persistAndReply({ chat: { id: 'test' }, message_id: 81040, text: 'اكل 100' },
    { transactions: [new Transaction({ date: DateUtils.today(), kind: 'expense',
      category: 'Food', amount: 100, messageId: 81040 })] });
  expect(d.sent.length).toBe(2);
  expect(d.sent[1].text).toContain('اتسجلت خلاص');
  const links = auditLinksMap();
  expect(Object.keys(links).length).toBe(1);   // الكارت المتكرر عمره ما بيتسجل هدف
});

test('v69: حل اسم الأمر · «/repaid عبد 200» بتسجل عبدالرحمن لو وحيد', function () {
  const sb = scSandbox();
  const d = scDeps(sb);
  sb.txRepo.add(new Transaction({ date: '2026-11-01', kind: 'loan_in', category: 'عبدالرحمن', amount: 500 }));
  const msg = { chat: { id: 'test' }, message_id: 81050, text: '/repaid عبد 200' };
  recordDebt(d, msg, 'عبد 200', 'repay_out');
  const rows = sb.txRepo.findByMessageId(81050);
  expect(rows.length).toBe(1);
  expect(rows[0].tx.category).toBe('عبدالرحمن');
  expect(rows[0].tx.kind).toBe('repay_out');
});

test('v69: حل اسم الأمر · اللام الملتصقة («لعبدالرحمن») بتتحل', function () {
  const sb = scSandbox();
  const d = scDeps(sb);
  sb.txRepo.add(new Transaction({ date: '2026-11-01', kind: 'loan_in', category: 'عبدالرحمن', amount: 500 }));
  recordDebt(d, { chat: { id: 'test' }, message_id: 81051, text: 'x' }, '200 لعبدالرحمن', 'repay_out');
  const rows = sb.txRepo.findByMessageId(81051);
  expect(rows[0].tx.category).toBe('عبدالرحمن');
});

test('v69: الاسم الجديد بيفضل زي ما هو · الأمانات كذلك', function () {
  const sb = scSandbox();
  const d = scDeps(sb);
  recordDebt(d, { chat: { id: 'test' }, message_id: 81052, text: 'x' }, 'محمود 200', 'loan_out');
  expect(sb.txRepo.findByMessageId(81052)[0].tx.category).toBe('محمود');
  // الأمانة اسم شخص كذلك → بتتحل ضد دفتر الأمانات (البادئة ٣ حروف على الأقل)
  // (اسم بعيد عن قواميس test-holds عشان مفيش تدخل في الاختبارات المتتالية)
  sb.txRepo.add(new Transaction({ date: '2026-11-01', kind: 'hold_in', category: 'محمد عبدالله', amount: 300 }));
  recordDebt(d, { chat: { id: 'test' }, message_id: 81053, text: 'x' }, 'محمد 100', 'hold_out');
  expect(sb.txRepo.findByMessageId(81053)[0].tx.category).toBe('محمد عبدالله');
});

test('v69: الاسم الملتبس بيفضل زي ما اتكتب (ولا قرعة)', function () {
  const sb = scSandbox();
  const d = scDeps(sb);
  sb.txRepo.add(new Transaction({ date: '2026-11-01', kind: 'loan_in', category: 'احمد سمير', amount: 500 }));
  sb.txRepo.add(new Transaction({ date: '2026-11-02', kind: 'loan_in', category: 'احمد علي', amount: 700 }));
  recordDebt(d, { chat: { id: 'test' }, message_id: 81054, text: 'x' }, 'احمد 200', 'repay_out');
  expect(sb.txRepo.findByMessageId(81054)[0].tx.category).toBe('احمد');
});

test('v69: عيلة الحجز والكارت والاستثمار · كروتهم أهداف رد كذلك', function () {
  scLinksClear();
  const sb = scSandbox();
  const d = scDeps(sb);
  preauthCommand(d, { chat: { id: 'test' }, message_id: 81060, text: 'x' }, 'فندق 5000');
  expect(resolveAuditLink(d.sent[0].id)).toBe('81060');
  cardCommand(d, { chat: { id: 'test' }, message_id: 81061, text: 'x' }, 'موبايل 3500');
  expect(resolveAuditLink(d.sent[1].id)).toBe('81061');
  investCommand(d, { chat: { id: 'test' }, message_id: 81062, text: 'x' }, 'ذهب 5000');
  expect(resolveAuditLink(d.sent[2].id)).toBe('81062');
});

test('v69: التقليم · أقدم رابط بيموت أول لما العدد يعدي ١٠٠', function () {
  scLinksClear();
  try { AppContext.props().deleteProperty('AUDIT_LINKS'); } catch (e) {}
  saveAuditLink(70001, '700001');
  expect(resolveAuditLink(70001)).toBe('700001');
  for (let i = 0; i < 105; i++) saveAuditLink(70100 + i, String(701000 + i));
  expect(resolveAuditLink(70001)).toBe(null);                    // القديم مات
  expect(resolveAuditLink(70100 + 104)).toBe(String(701104));    // الجديد عايش
  __resetAuditLinksCache();
});

test('v69: كارت اللوحة نفسه بيتسجل في BOARD_LINKS مش في روابط المجموعات', function () {
  scLinksClear();
  try { AppContext.props().deleteProperty('BOARD_LINKS'); } catch (e) {}
  __resetBoardLinksCache();
  const sb = scSandbox();
  const d = scDeps(sb);
  sb.txRepo.add(new Transaction({ date: '2026-11-01', kind: 'loan_in', category: 'عبدالرحمن', amount: 500 }));
  debtsBoardCommand(d, { chat: { id: 'test' }, message_id: 81070 });
  expect(d.sent.length).toBe(1);
  const boardMid = d.sent[0].id;
  expect(d.sent[0].text).toContain('عبدالرحمن');
  expect(d.sent[0].text).toContain('رد على الكارت ده');            // التلميح شغال
  expect(resolveBoardLink(boardMid)).toBe('debts');
  expect(resolveAuditLink(boardMid)).toBe(null);                   // اللوحة مش مجموعة
  expect(resolveBoardLink(888999)).toBe(null);
  __resetBoardLinksCache();
});
