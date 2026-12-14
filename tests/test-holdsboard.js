// ═══ v70: اختبارات لوحة وسجل الأمانات ═══
// حادثة ١٤/١٢/٢٠٢٦: «امتى خدت كل امانة وكل امانة كانت عمال اي؟» اتجاوبت
// «البيانات المسجلة مش موضحة» رغم إن كل صف أمانة في الشيت فيه تاريخه وسببه -
// والإجمالي المختلط في /search طلّع «٧٧٢٠» فاتقريت «تيتة عندها ٧».
// النسخة دي: سجل لكل شخص، ولوحة بتتكلم، وإجمالي بالنوع، وعين للـ AI.

let __hbSeq = 0;
function hbSandbox() {
  __hbSeq++;
  const txRepo = new TransactionRepository();
  txRepo.name = 'HoldsBoard SB' + __hbSeq + ' TX';
  const runway = new RunwayRepository();
  runway.name = 'HoldsBoard SB' + __hbSeq + ' RW';
  const budgetRepo = new BudgetRepository();
  budgetRepo.name = 'HoldsBoard SB' + __hbSeq + ' BUD';
  const fin = new FinanceService(txRepo, budgetRepo, AppContext.lang(), runway);
  return { txRepo: txRepo, runway: runway, fin: fin, budgetRepo: budgetRepo };
}
function hbDeps(sb) {
  const sent = [];
  let seq = 820000;
  return {
    sent: sent,
    telegram: { send: function (chat, text, extra) { sent.push({ id: ++seq, text: String(text) }); return seq; } },
    lang: AppContext.lang(), finance: sb.fin, props: AppContext.props(),
    txRepo: sb.txRepo, log: AppContext.logRepo(), backup: { markDirty: function () {} },
    brain: new IntentRouter(AppContext.lang(), sb.fin),
    ai: { processCorrection: function () { throw new Error('no AI in the holds-board path'); } },
    runway: sb.runway, chatId: 'test', sheetUrl: 'https://sheet.test',
    notifier: { maybeNotify: function () {} }, deduper: { seen: function () { return false; }, mark: function () {} },
    buttons: new ButtonRouter()
  };
}
function hbLinksClear() {
  try { AppContext.props().deleteProperty('BOARD_LINKS'); } catch (e) {}
  __resetBoardLinksCache();
}
// حركة الحادثة نفسها: تيتة ٣ أمانات (٢٧/١١: ٣٠٠٠ لعبد الرحمن + ١٠٠٠ جمعية · ١٢/١٢: ١٠٠٠ جمعية)
function hbTeta(repo) {
  repo.add(new Transaction({ date: '2026-11-27', kind: 'hold_in', category: 'تيتة',
    amount: 3000, note: 'لعبد الرحمن', messageId: 82001 }));
  repo.add(new Transaction({ date: '2026-11-27', kind: 'hold_in', category: 'تيتة',
    amount: 1000, note: 'جمعية معايا', messageId: 82002 }));
  repo.add(new Transaction({ date: '2026-12-12', kind: 'hold_in', category: 'تيتة',
    amount: 1000, note: 'جمعية', messageId: 82003 }));
}

test('v70: /holds تيتة · السجل بيرجع التواريخ والأسباب والرصيد مش «البيانات مش موضحة»', function () {
  hbLinksClear();
  const sb = hbSandbox();
  const d = hbDeps(sb);
  hbTeta(sb.txRepo);
  holdsBoardCommand(d, { chat: { id: 'test' }, message_id: 82010 }, 'تيتة');
  expect(d.sent.length).toBe(1);
  const card = d.sent[0].text;
  expect(card).toContain('سجل أمانات تيتة');
  expect(card).toContain('2026-11-27');
  expect(card).toContain('لعبد الرحمن');
  expect(card).toContain('جمعية');
  expect(card).toContain('5,000 EGP');
  expect(card).toContain('3 أمانات');
  expect(card).toContain('أقدمها');
  expect(card).toContain('رد على الكارت ده');                       // تلميح اللوحة
  expect(card).not.toContain('مش موضحة');
  // الكارت اتسجل كسجل تيتة: الرد عليه من غير اسم بيفتح على تيتة نفسها
  const cardMid = d.sent[0].id;
  expect(resolveBoardLink(cardMid)).toBe('holds:تيتة');
  __resetBoardLinksCache();
});

test('v70: /holds من غير اسم · اللوحة بالعدادات والتلميح', function () {
  hbLinksClear();
  const sb = hbSandbox();
  const d = hbDeps(sb);
  hbTeta(sb.txRepo);
  sb.txRepo.add(new Transaction({ date: '2026-12-12', kind: 'hold_in', category: 'خالتو ايناس',
    amount: 200, note: 'صدقة', messageId: 82004 }));
  holdsBoardCommand(d, { chat: { id: 'test' }, message_id: 82011 }, '');
  const card = d.sent[0].text;
  expect(card).toContain('تيتة: 5,000 EGP (3 أمانات)');
  expect(card).toContain('خالتو ايناس: 200 EGP (أمانة واحدة)');
  expect(card).toContain('رد على الكارت ده');
  expect(resolveBoardLink(d.sent[0].id)).toBe('holds');
  // الصف اللي رجع كله مبيظهرش في اللوحة: خالتو ايناس بعد الرد
  sb.txRepo.add(new Transaction({ date: '2026-12-14', kind: 'hold_out', category: 'خالتو ايناس',
    amount: 200, messageId: 82005 }));
  const again = sb.fin.holdsReport();
  expect(again).toContain('تيتة: 5,000 EGP');
  expect(again).not.toContain('خالتو ايناس');
  __resetBoardLinksCache();
});

test('v70: /holds اسم غلط · كارت سؤال بالأسماء مش صمت', function () {
  hbLinksClear();
  const sb = hbSandbox();
  const d = hbDeps(sb);
  hbTeta(sb.txRepo);
  const led = sb.fin.holdsLedgerReport('محمود');
  expect(led.person).toBe(null);
  expect(led.text).toContain('محمود');
  expect(led.text).toContain('تيتة');
  expect(led.text).toContain('/hold');
  __resetBoardLinksCache();
});

test('v70: الرد على كارت السجل «سلمتها ٥٠٠» · hold_out جزئي والباقي صادق', function () {
  hbLinksClear();
  const sb = hbSandbox();
  const d = hbDeps(sb);
  const disp = new UpdateDispatcher(Object.assign({}, d));
  hbTeta(sb.txRepo);
  holdsBoardCommand(d, { chat: { id: 'test' }, message_id: 82020 }, 'تيتة');
  const cardMid = d.sent[0].id;
  disp.routeText({ chat: { id: 'test' }, message_id: 82021,
    reply_to_message: { message_id: cardMid }, text: 'سلمتها ٥٠٠ج' });
  const rows = sb.txRepo.findByMessageId(82021);
  expect(rows.length).toBe(1);
  expect(rows[0].tx.kind).toBe('hold_out');
  expect(rows[0].tx.category).toBe('تيتة');
  expect(rows[0].tx.amount).toBe(500);
  expect(d.sent[d.sent.length - 1].text).toContain('4,500');        // الباقي معاك
  const book = sb.fin.holdsBook();
  expect(book.holds['تيتة'].EGP).toBe(4500);
  __resetBoardLinksCache();
});

test('v70: «سلمتها» من غير رقم · كل عملة كاملة والحساب بيتقفل', function () {
  hbLinksClear();
  const sb = hbSandbox();
  const d = hbDeps(sb);
  const disp = new UpdateDispatcher(Object.assign({}, d));
  hbTeta(sb.txRepo);
  sb.txRepo.add(new Transaction({ date: '2026-12-12', kind: 'hold_in', category: 'شلبي',
    amount: 28.66, currency: 'USD', messageId: 82006 }));
  holdsBoardCommand(d, { chat: { id: 'test' }, message_id: 82030 }, 'تيتة');
  const cardMid = d.sent[0].id;
  disp.routeText({ chat: { id: 'test' }, message_id: 82031,
    reply_to_message: { message_id: cardMid }, text: 'سلمتها كلها' });
  const rows = sb.txRepo.findByMessageId(82031);
  expect(rows.length).toBe(1);                                      // الجنيه بس (الشلبي دولار منفصل)
  expect(rows[0].tx.kind).toBe('hold_out');
  expect(rows[0].tx.amount).toBe(5000);
  expect(d.sent[d.sent.length - 1].text).toContain('اتقفلت الأمانات');
  expect(sb.fin.holdsBook().holds['تيتة'].EGP).toBe(0);          // الرصيد صفر (الصفوف موجودة في السجل)
  __resetBoardLinksCache();
});

test('v70: الرد على كارت اللوحة من غير اسم · الوحيد مفهوم والاثنين سؤال', function () {
  hbLinksClear();
  const sb = hbSandbox();
  const d = hbDeps(sb);
  const disp = new UpdateDispatcher(Object.assign({}, d));
  hbTeta(sb.txRepo);
  holdsBoardCommand(d, { chat: { id: 'test' }, message_id: 82040 }, '');
  const boardMid = d.sent[0].id;
  // الوحيد: تيتة
  disp.routeText({ chat: { id: 'test' }, message_id: 82041,
    reply_to_message: { message_id: boardMid }, text: 'سلمتها ١٠٠٠' });
  const rows = sb.txRepo.findByMessageId(82041);
  expect(rows.length).toBe(1);
  expect(rows[0].tx.category).toBe('تيتة');
  // اتنين: مين؟
  sb.txRepo.add(new Transaction({ date: '2026-12-12', kind: 'hold_in', category: 'خالد',
    amount: 300, messageId: 82007 }));
  disp.routeText({ chat: { id: 'test' }, message_id: 82042,
    reply_to_message: { message_id: boardMid }, text: 'سلمتها ١٠٠' });
  expect(sb.txRepo.findByMessageId(82042).length).toBe(0);         // مفيش كتابة
  expect(d.sent[d.sent.length - 1].text).toContain('مين صاحب الأمانة');
  expect(d.sent[d.sent.length - 1].text).toContain('تيتة');
  expect(d.sent[d.sent.length - 1].text).toContain('خالد');
  __resetBoardLinksCache();
});

test('v70: «سابت عندي كمان ٣٠٠» · أمانة جديدة بتحسب رصيد صادق', function () {
  hbLinksClear();
  const sb = hbSandbox();
  const d = hbDeps(sb);
  const disp = new UpdateDispatcher(Object.assign({}, d));
  hbTeta(sb.txRepo);
  holdsBoardCommand(d, { chat: { id: 'test' }, message_id: 82050 }, 'تيتة');
  const cardMid = d.sent[0].id;
  disp.routeText({ chat: { id: 'test' }, message_id: 82051,
    reply_to_message: { message_id: cardMid }, text: 'سابت عندي كمان ٣٠٠ج' });
  const rows = sb.txRepo.findByMessageId(82051);
  expect(rows.length).toBe(1);
  expect(rows[0].tx.kind).toBe('hold_in');
  expect(rows[0].tx.amount).toBe(300);
  expect(d.sent[d.sent.length - 1].text).toContain('5,300');        // 5000 + 300
  // من غير رقم: سؤال محدد مش تخمين («منها» قواعد مش اسم)
  disp.routeText({ chat: { id: 'test' }, message_id: 82052,
    reply_to_message: { message_id: cardMid }, text: 'خدت منها كمان' });
  expect(sb.txRepo.findByMessageId(82052).length).toBe(0);
  expect(d.sent[d.sent.length - 1].text).toContain('كام بالظبط');
  __resetBoardLinksCache();
});

test('v70: مبلغ أكبر من الأمانة · سؤال محدد بالرصيد الحقيقي', function () {
  hbLinksClear();
  const sb = hbSandbox();
  const d = hbDeps(sb);
  const disp = new UpdateDispatcher(Object.assign({}, d));
  hbTeta(sb.txRepo);
  holdsBoardCommand(d, { chat: { id: 'test' }, message_id: 82060 }, 'تيتة');
  const cardMid = d.sent[0].id;
  disp.routeText({ chat: { id: 'test' }, message_id: 82061,
    reply_to_message: { message_id: cardMid }, text: 'سلمتها ٦٠٠٠' });
  expect(sb.txRepo.findByMessageId(82061).length).toBe(0);
  expect(d.sent[d.sent.length - 1].text).toContain('5,000');
  expect(d.sent[d.sent.length - 1].text).toContain('اكتب رقم مظبوط');
  __resetBoardLinksCache();
});

test('v70: أمانة بالدولار بس والرد بالجنيه · بيقول العملة مش بيكتب غلط', function () {
  hbLinksClear();
  const sb = hbSandbox();
  const d = hbDeps(sb);
  const disp = new UpdateDispatcher(Object.assign({}, d));
  sb.txRepo.add(new Transaction({ date: '2026-11-27', kind: 'hold_in', category: 'شلبي',
    amount: 28.66, currency: 'USD', messageId: 82008 }));
  holdsBoardCommand(d, { chat: { id: 'test' }, message_id: 82070 }, 'شلبي');
  const cardMid = d.sent[0].id;
  expect(d.sent[0].text).toContain('28.66 USD');
  disp.routeText({ chat: { id: 'test' }, message_id: 82071,
    reply_to_message: { message_id: cardMid }, text: 'سلمتها ٢٠' });
  expect(sb.txRepo.findByMessageId(82071).length).toBe(0);
  expect(d.sent[d.sent.length - 1].text).toContain('USD');
  __resetBoardLinksCache();
});

test('v70: «امسح تيتة» على كارت الأمانات · الأمانات تتلغى والديون مش بتتلمس', function () {
  hbLinksClear();
  const sb = hbSandbox();
  const d = hbDeps(sb);
  const disp = new UpdateDispatcher(Object.assign({}, d));
  hbTeta(sb.txRepo);
  sb.txRepo.add(new Transaction({ date: '2026-12-12', kind: 'loan_in', category: 'تيتة',
    amount: 700, messageId: 82009 }));
  holdsBoardCommand(d, { chat: { id: 'test' }, message_id: 82080 }, 'تيتة');
  const cardMid = d.sent[0].id;
  disp.routeText({ chat: { id: 'test' }, message_id: 82081,
    reply_to_message: { message_id: cardMid }, text: 'امسح تيتة كان غلط كله' });
  expect(sb.fin.holdsBook().holds['تيتة']).toBe(undefined);        // الأمانات راحت
  const debts = sb.fin.debtBook();
  expect(debts.owed['تيتة'].EGP).toBe(700);                        // الدين زي ما هو
  expect(d.sent[d.sent.length - 1].text).toContain('اتلغت');
  __resetBoardLinksCache();
});

test('v70: رد مش مفهوم أو وعد · كارت الاستخدام أو رفض الوعد، صفر كتابة', function () {
  hbLinksClear();
  const sb = hbSandbox();
  const d = hbDeps(sb);
  const disp = new UpdateDispatcher(Object.assign({}, d));
  hbTeta(sb.txRepo);
  holdsBoardCommand(d, { chat: { id: 'test' }, message_id: 82090 }, 'تيتة');
  const cardMid = d.sent[0].id;
  const before = sb.txRepo.getAllRaw().length;
  disp.routeText({ chat: { id: 'test' }, message_id: 82091,
    reply_to_message: { message_id: cardMid }, text: 'شكراً على المتابعة' });
  expect(d.sent[d.sent.length - 1].text).toContain('مفتمتش');
  disp.routeText({ chat: { id: 'test' }, message_id: 82092,
    reply_to_message: { message_id: cardMid }, text: 'لسه ما سلمتها' });
  expect(d.sent[d.sent.length - 1].text).toContain('مفتمتش');       // الوعد مش حركة
  expect(sb.txRepo.getAllRaw().length).toBe(before);
  __resetBoardLinksCache();
});

test('v70: نفس رسالة الرد مرتين · الكتابة مرة واحدة (إعادة محاولة الطابور)', function () {
  hbLinksClear();
  const sb = hbSandbox();
  const d = hbDeps(sb);
  const disp = new UpdateDispatcher(Object.assign({}, d));
  hbTeta(sb.txRepo);
  holdsBoardCommand(d, { chat: { id: 'test' }, message_id: 82100 }, 'تيتة');
  const cardMid = d.sent[0].id;
  const reply = { chat: { id: 'test' }, message_id: 82101,
    reply_to_message: { message_id: cardMid }, text: 'سلمتها ٥٠٠' };
  disp.routeText(reply);
  disp.routeText(reply);
  expect(sb.txRepo.findByMessageId(82101).length).toBe(1);
  expect(sb.fin.holdsBook().holds['تيتة'].EGP).toBe(4500);
  __resetBoardLinksCache();
});

test('v70: /search الأنواع مش بتتلم في رقم واحد · كل نوع بسطره', function () {
  const sb = hbSandbox();
  const sb2 = hbSandbox();
  // نفس حركة الحادثة: دخل + أمانات + مواصلات في نفس البحث
  sb.txRepo.add(new Transaction({ date: '2026-12-12', kind: 'income', category: 'Free Money',
    amount: 100, note: 'من تيتة', rawText: 'تيتة ادتني ١٠٠', messageId: 82110 }));
  sb.txRepo.add(new Transaction({ date: '2026-12-12', kind: 'hold_in', category: 'تيتة',
    amount: 1000, note: 'جمعية', rawText: 'تيتة جمعية', messageId: 82111 }));
  sb.txRepo.add(new Transaction({ date: '2026-12-12', kind: 'expense', category: 'Transport',
    amount: 40, note: 'مواصلات ل تيتة', rawText: 'مواصلات ل تيتة', messageId: 82112 }));
  sb.txRepo.add(new Transaction({ date: '2026-11-27', kind: 'hold_in', category: 'تيتة',
    amount: 3000, note: 'لعبد الرحمن', rawText: 'تيتة لعبد الرحمن', messageId: 82113 }));
  const mixed = sb.fin.search('تيتة');
  expect(mixed).toContain('الإجمالي بالنوع');
  expect(mixed).toContain('أمانة معايا');                       // سطر الـ hold_in
  expect(mixed).toContain('4,000 EGP');                          // 1000 + 3000
  expect(mixed).toContain('دخل');                               // سطر الـ income
  expect(mixed.indexOf('الإجمالي:</b>')).toBe(-1);               // مفيش إجمالي مختلط
  // نوع واحد = إجمالي واحد عادي
  sb2.txRepo.add(new Transaction({ date: '2026-12-12', kind: 'expense', category: 'Transport',
    amount: 40, note: 'مواصلات ل تيتة', rawText: 'مواصلات ل تيتة', messageId: 82114 }));
  sb2.txRepo.add(new Transaction({ date: '2026-11-27', kind: 'expense', category: 'Transport',
    amount: 80, note: 'مواصلات لتيتة', rawText: 'مواصلات لتيتة', messageId: 82115 }));
  const single = sb2.fin.search('تيتة');
  expect(single).toContain('الإجمالي:');
  expect(single).toContain('120 EGP');
  expect(single).not.toContain('الإجمالي بالنوع');
});

test('v70: /statement تيتة · كشف الحساب بقى بيعرف الأمانات', function () {
  const sb = hbSandbox();
  hbTeta(sb.txRepo);
  const st = String(sb.fin.statementReport('تيتة'));
  expect(st).toContain('كشف حساب: تيتة');
  expect(st).toContain('أمانات معاك ليها');
  expect(st).toContain('5,000 EGP');
  expect(st).toContain('لعبد الرحمن');
  // خالتو ايناس رجعت أمانتها: كشف الحساب بيقول الرصيد صفر مش «مفيش حركة»
  const sb2 = hbSandbox();
  sb2.txRepo.add(new Transaction({ date: '2026-12-12', kind: 'hold_in', category: 'خالتو ايناس',
    amount: 200, messageId: 82116 }));
  sb2.txRepo.add(new Transaction({ date: '2026-12-14', kind: 'hold_out', category: 'خالتو ايناس',
    amount: 200, messageId: 82117 }));
  const st2 = String(sb2.fin.statementReport('خالتو ايناس'));
  expect(st2).toContain('سلمت أمانة');                            // الحركة موجودة في السطر
  expect(st2).not.toContain('مفيش أي حركة');
});

test('v70: عين الـ AI · سياق الكلام بقى فيه سجل الأمانات نفسه', function () {
  const sb = hbSandbox();
  hbTeta(sb.txRepo);
  const ctx = sb.fin.compactContextForAi();
  expect(ctx).toContain('Holds ledger');
  expect(ctx).toContain('2026-11-27 تيتة +3,000 EGP (لعبد الرحمن)');
  expect(ctx).toContain('2026-12-12 تيتة +1,000 EGP (جمعية)');
  expect(ctx).toContain('Holding for others');                    // الإجمالي لسه موجود
});

test('v70: كارت المركز بقى بيقول فين سجل الأمانات', function () {
  const sb = hbSandbox();
  hbTeta(sb.txRepo);
  const st = DateUtils.today();
  sb.runway.set(st, DateUtils.today(20), 0);
  sb.txRepo.add(new Transaction({ date: st, kind: 'income', category: 'Salary', amount: 8000, messageId: 82118 }));
  const card = sb.fin.positionReport();
  expect(card).toContain('أمانات معايا');
  expect(card).toContain('5,000 EGP');
  expect(card).toContain('/holds');
  sb.runway.closeAll();
});

test('v70: البرومبت بقى فيه قواعد أسئلة الأمانات وتمييز سداد الدين عن رد الأمانة', function () {
  const p = String(AppContext.ai().buildPrompt('امتى خدت امانة تيتة؟'));
  expect(p.indexOf('holdquestions')).not.toBe(-1);
  expect(p.indexOf('Holds ledger')).not.toBe(-1);
  expect(p.indexOf('رد أمانة')).not.toBe(-1);
});

test('v70: migrateToV70 موجودة والدكتور بيبص عليها', function () {
  expect(typeof migrateToV70).toBe('function');
  expect(CONFIG.VERSION).toBe(71);   // v71: البوابة والربط - رقم الإصدار بيتابع آخر نسخة
});
