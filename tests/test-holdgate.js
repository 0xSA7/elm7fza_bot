// ═══ v71: اختبارات بوابة رد الأمانة وربط أسبابها ═══
// حادثة ١٤/١٢/٢٠٢٦، ١:٤١ ص: «انا برضو كنت رديت امانات عبدالرحمن الي هما 3000» اتسجلت
// hold_out باسم عبدالرحمن (اللي مبيعندوش أمانة أصلاً) والأمانة الحقيقية - تيتة +٣٠٠٠
// «لعبد الرحمن» - فضلت واقفة، فبقى في الدفتر رقم وهمي -٣٠٠٠ تحت اسم مالوش أمانة.
// وتانية، ٢:٠٤ ص: «جمعية هي هي نفس جمعية معايا» اتجاوبت «تمام، فهمت» والربط مات.
// النسخة دي: بوابة على كل الأبواب (الرد بيقفل أمانة مفتوحة بس، واسم المستلم بيوصله
// لصاحب الأمانة، والشك بيسأل)، وربط الأسباب بيتحفظ وبيتجمع في سطر واحد.

let __hgSeq = 0;
function hgSandbox() {
  __hgSeq++;
  const txRepo = new TransactionRepository();
  txRepo.name = 'HoldGate SB' + __hgSeq + ' TX';
  const runway = new RunwayRepository();
  runway.name = 'HoldGate SB' + __hgSeq + ' RW';
  const budgetRepo = new BudgetRepository();
  budgetRepo.name = 'HoldGate SB' + __hgSeq + ' BUD';
  const fin = new FinanceService(txRepo, budgetRepo, AppContext.lang(), runway);
  return { txRepo: txRepo, runway: runway, fin: fin, budgetRepo: budgetRepo };
}
function hgDeps(sb) {
  const sent = [];
  let seq = 940000;
  return {
    sent: sent,
    telegram: { send: function (chat, text, extra) { sent.push({ id: ++seq, text: String(text) }); return seq; } },
    lang: AppContext.lang(), finance: sb.fin, props: AppContext.props(),
    txRepo: sb.txRepo, log: AppContext.logRepo(), backup: { markDirty: function () {} },
    brain: new IntentRouter(AppContext.lang(), sb.fin),
    ai: { processCorrection: function () { throw new Error('no AI in the hold-gate path'); } },
    runway: sb.runway, chatId: 'test', sheetUrl: 'https://sheet.test',
    notifier: { maybeNotify: function () {} }, deduper: { seen: function () { return false; }, mark: function () {} },
    buttons: new ButtonRouter()
  };
}
function hgLinksClear() {
  try { AppContext.props().deleteProperty('BOARD_LINKS'); } catch (e) {}
  try { AppContext.props().deleteProperty('HOLD_REASON_LINKS'); } catch (e) {}
  __resetBoardLinksCache();
  __resetReasonLinksCache();
}
// حركة الحادثة نفسها: تيتة ٣ أمانات (٢٧/١١: ٣٠٠٠ لعبد الرحمن + ١٠٠٠ جمعية معايا · ١٢/١٢: ١٠٠٠ جمعية)
function hgTeta(repo) {
  repo.add(new Transaction({ date: '2026-11-27', kind: 'hold_in', category: 'تيتة',
    amount: 3000, note: 'لعبد الرحمن', messageId: 94001 }));
  repo.add(new Transaction({ date: '2026-11-27', kind: 'hold_in', category: 'تيتة',
    amount: 1000, note: 'جمعية معايا', messageId: 94002 }));
  repo.add(new Transaction({ date: '2026-12-12', kind: 'hold_in', category: 'تيتة',
    amount: 1000, note: 'جمعية', messageId: 94003 }));
}

// ── البوابة الصافية: guardHoldReturns ──

test('v71: حادثة ١:٤١ نفسها · الرجوع باسم المستلم بيوصل لصاحبة الأمانة تيتة', function () {
  hgLinksClear();
  const sb = hgSandbox();
  hgTeta(sb.txRepo);
  const g = guardHoldReturns(sb.txRepo.getAll(), [
    new Transaction({ date: '2026-12-14', kind: 'hold_out', category: 'عبدالرحمن',
      amount: 3000, messageId: 94010 })
  ]);
  expect(g.ask).toBe(null);                                   // مفيش سؤال: التحويل واضح
  expect(g.rerouted.length).toBe(1);
  expect(g.rerouted[0].from).toBe('عبدالرحمن');
  expect(g.rerouted[0].to).toBe('تيتة');
  expect(g.rerouted[0].reason).toBe('لعبد الرحمن');
  expect(g.rows.length).toBe(1);
  expect(g.rows[0].category).toBe('تيتة');                    // الكتابة على صاحبة الأمانة
  expect(g.rows[0].note).toBe('رد أمانة لعبد الرحمن');        // والسبب في السطر نفسه
  hgLinksClear();
});

test('v71: الرجوع المحوّل بيقفل أمانة «لعبد الرحمن» نفسها مش أقدم جمعية', function () {
  hgLinksClear();
  const sb = hgSandbox();
  hgTeta(sb.txRepo);
  sb.fin.save([new Transaction({ date: '2026-12-14', kind: 'hold_out',
    category: 'عبدالرحمن', amount: 3000, messageId: 94011 })]);
  const led = holdsLedger(sb.txRepo.getAll(), 'تيتة');
  expect(led.net.EGP).toBe(2000);                             // الجمعية بس اللي فاضلة
  expect(led.queues.EGP.length).toBe(2);                       // جمعية معايا + جمعية
  expect(led.queues.EGP[0].note).toBe('جمعية معايا');
  expect(led.queues.EGP[1].note).toBe('جمعية');
  hgLinksClear();
});

test('v71: كارت الحفظ بيقول القصة · مين صاحبة الأمانة والفاضل قد إيه', function () {
  hgLinksClear();
  const sb = hgSandbox();
  hgTeta(sb.txRepo);
  const card = sb.fin.save([new Transaction({ date: '2026-12-14', kind: 'hold_out',
    category: 'عبدالرحمن', amount: 3000, messageId: 94012 })]);
  expect(card.indexOf('تيتة') !== -1).toBe(true);              // الاسم بيتقال
  expect(card.indexOf('2,000') !== -1).toBe(true);            // والفاضل بعد الرجوع
  expect(card.indexOf('لعبد الرحمن') !== -1).toBe(true);       // والسبب اللي خلاه يوصل ليها
  hgLinksClear();
});

test('v71: مبيعندوش أمانة ومفيش حد سببه بيه · سؤال بالأسماء وصفر كتابة', function () {
  hgLinksClear();
  const sb = hgSandbox();
  hgTeta(sb.txRepo);
  const g = guardHoldReturns(sb.txRepo.getAll(), [
    new Transaction({ date: '2026-12-14', kind: 'hold_out', category: 'محمود',
      amount: 500, messageId: 94013 })
  ]);
  expect(g.ask).not.toBe(null);
  expect(g.ask.key).toBe('holdsReturnNoOpen');
  expect(g.ask.params.list.indexOf('تيتة') !== -1).toBe(true); // القايمة بتتقال
  expect(g.rows.length).toBe(0);                              // ولا صف بيتكتب
  hgLinksClear();
});

test('v71: الاسم جوه أمانات اتنين · بيسأل مين مش يختر', function () {
  hgLinksClear();
  const sb = hgSandbox();
  sb.txRepo.add(new Transaction({ date: '2026-12-01', kind: 'hold_in', category: 'حسن',
    amount: 500, note: 'لعبد الرحمن', messageId: 94014 }));
  sb.txRepo.add(new Transaction({ date: '2026-12-02', kind: 'hold_in', category: 'سعاد',
    amount: 700, note: 'لعبد الرحمن', messageId: 94015 }));
  const g = guardHoldReturns(sb.txRepo.getAll(), [
    new Transaction({ date: '2026-12-14', kind: 'hold_out', category: 'عبدالرحمن',
      amount: 300, messageId: 94016 })
  ]);
  expect(g.ask.key).toBe('holdsReturnAskWho');
  expect(g.ask.params.list.indexOf('حسن') !== -1 &&
         g.ask.params.list.indexOf('سعاد') !== -1).toBe(true);
  expect(g.rows.length).toBe(0);
  hgLinksClear();
});

test('v71: صاحب واحد بس المبلغ أكبر من اللي بسببه · سؤال بالرقم الحقيقي', function () {
  hgLinksClear();
  const sb = hgSandbox();
  sb.txRepo.add(new Transaction({ date: '2026-12-01', kind: 'hold_in', category: 'تيتة',
    amount: 500, note: 'لعبد الرحمن', messageId: 94017 }));
  const g = guardHoldReturns(sb.txRepo.getAll(), [
    new Transaction({ date: '2026-12-14', kind: 'hold_out', category: 'عبدالرحمن',
      amount: 1000, messageId: 94018 })
  ]);
  expect(g.ask.key).toBe('holdsReturnAskBig');
  expect(g.rows.length).toBe(0);
  hgLinksClear();
});

test('v71: صاحب الأمانة نفسه بس الرقم أكبر · سؤال v70 القديم بيفضل', function () {
  hgLinksClear();
  const sb = hgSandbox();
  sb.txRepo.add(new Transaction({ date: '2026-12-01', kind: 'hold_in', category: 'تيتة',
    amount: 1000, messageId: 94019 }));
  const g = guardHoldReturns(sb.txRepo.getAll(), [
    new Transaction({ date: '2026-12-14', kind: 'hold_out', category: 'تيتة',
      amount: 5000, messageId: 94020 })
  ]);
  expect(g.ask.key).toBe('holdsAskBig');
  expect(g.rows.length).toBe(0);
  hgLinksClear();
});

test('v71: الرصيد الوافي بيمشي عادي · البوابة مش بتقفل الباب الصح', function () {
  hgLinksClear();
  const sb = hgSandbox();
  hgTeta(sb.txRepo);
  const g = guardHoldReturns(sb.txRepo.getAll(), [
    new Transaction({ date: '2026-12-14', kind: 'hold_out', category: 'تيتة',
      amount: 1500, messageId: 94021 })
  ]);
  expect(g.ask).toBe(null);
  expect(g.rerouted.length).toBe(0);
  expect(g.rows[0].category).toBe('تيتة');
  hgLinksClear();
});

test('v71: البوابة ذرّية · صف غلط في رسالة فيها صف صح = ولا صف بيتكتب', function () {
  hgLinksClear();
  const sb = hgSandbox();
  hgTeta(sb.txRepo);
  const before = sb.txRepo.getAll().length;
  const card = sb.fin.save([
    new Transaction({ date: '2026-12-14', kind: 'expense', category: 'Transport',
      amount: 50, note: 'مرواح', messageId: 94022 }),
    new Transaction({ date: '2026-12-14', kind: 'hold_out', category: 'محمود',
      amount: 500, messageId: 94022 })
  ]);
  expect(sb.txRepo.getAll().length).toBe(before);             // ولا صف: المصاريف كمان
  expect(card.indexOf('محمود') !== -1).toBe(true);             // السؤال بيقول الاسم
  expect(card.indexOf('50') === -1).toBe(true);                // ومفيش حفظ للمصاريف
  hgLinksClear();
});

test('v71: باب التحرير مغطّى (١) · تصحيح بيكتب رجوع على حد مبيعندوش = سؤال والقديم زي ما هو', function () {
  hgLinksClear();
  const sb = hgSandbox();
  const d = hgDeps(sb);
  hgTeta(sb.txRepo);
  // رسالة أصلية مسجلة (مصاريف عادية)
  sb.txRepo.add(new Transaction({ date: '2026-12-14', kind: 'expense', category: 'Transport',
    amount: 50, note: 'مرواح', rawText: 'مرواح ٥٠', messageId: 94023 }));
  const before = sb.txRepo.getAll().length;
  // ريبلاي بتصحيح حر: الـ AI بيرجّع رجوع أمانة على محمود (مبيعندوش حاجة)
  d.ai = { processCorrection: function () {
    return new ExtractionResult({ is_transaction: true, transactions: [
      { kind: 'hold_out', category: 'محمود', amount: 3000, date: '2026-12-14' }
    ] }, 'امانة محمود ٣٠٠٠', 94024); } };
  const disp = new UpdateDispatcher(Object.assign({}, d));
  disp.routeText({ chat: { id: 'test' }, message_id: 94024,
    reply_to_message: { message_id: 94023 }, text: 'امانة محمود ٣٠٠٠' });
  expect(sb.txRepo.getAll().length).toBe(before);             // ولا صف اتغير ولا اتشال
  const last = d.sent[d.sent.length - 1].text;
  expect(last.indexOf('محمود') !== -1).toBe(true);             // السؤال بيقول الاسم
  expect(last.indexOf('مين صاحب الأمانة') !== -1).toBe(true);  // وبيسأل الصح
  hgLinksClear();
});

test('v71: باب التحرير مغطّى (٢) · الوهم بتاع الحادثة بيتصلح بالرد عليه: بيتحول لصاحبته', function () {
  hgLinksClear();
  const sb = hgSandbox();
  const d = hgDeps(sb);
  hgTeta(sb.txRepo);
  // الصف الوهمي نفسه اللي v70 كتبه: رجوع عبدالرحمن ٣٠٠٠ من غير أمانة
  sb.txRepo.add(new Transaction({ date: '2026-12-14', kind: 'hold_out', category: 'عبدالرحمن',
    amount: 3000, rawText: 'انا برضو كنت رديت امانات عبدالرحمن الي هما 3000', messageId: 94026 }));
  expect(sb.fin.holdsBook().holds['تيتة'].EGP).toBe(5000);     // الأمانة لسه واقفة كلها
  // الرد على الكارت الوهمي بالجملة الصح: البوابة بتحوّل الرجوع لصاحبته
  d.ai = { processCorrection: function () {
    return new ExtractionResult({ is_transaction: true, transactions: [
      { kind: 'hold_out', category: 'عبدالرحمن', amount: 3000, date: '2026-12-14',
        note: 'رد أمانة لعبد الرحمن' }
    ] }, 'رديت امانة لعبد الرحمن ٣٠٠٠', 94027); } };
  const disp = new UpdateDispatcher(Object.assign({}, d));
  disp.routeText({ chat: { id: 'test' }, message_id: 94027,
    reply_to_message: { message_id: 94026 }, text: 'رديت امانة لعبد الرحمن ٣٠٠٠' });
  const rows = sb.txRepo.findByMessageId(94026);               // المجموعة اتحولت في مكانها
  expect(rows.length).toBe(1);
  expect(rows[0].tx.kind).toBe('hold_out');
  expect(rows[0].tx.category).toBe('تيتة');                    // الوهم مات، صاحبة الأمانة عاشت
  expect(rows[0].tx.note).toBe('رد أمانة لعبد الرحمن');
  const book = sb.fin.holdsBook();
  expect(book.holds['عبدالرحمن']).toBe(undefined);             // مفيش وهم تحت اسمه خالص
  expect(book.holds['تيتة'].EGP).toBe(2000);                    // والجمعية بس اللي فاضلة
  const card = d.sent[d.sent.length - 1].text;
  expect(card.indexOf('تيتة') !== -1).toBe(true);              // الكارد بيقول القصة
  expect(card.indexOf('2,000') !== -1).toBe(true);
  hgLinksClear();
});

// ── findHoldReturnTarget: البحث عن الصاحب الحقيقي ──

test('v71: findHoldReturnTarget · المستلم بيلقى صاحبته، ودفتره هو مش مرشح', function () {
  hgLinksClear();
  const sb = hgSandbox();
  hgTeta(sb.txRepo);
  sb.txRepo.add(new Transaction({ date: '2026-12-13', kind: 'hold_out', category: 'عبدالرحمن',
    amount: 100, messageId: 94025 }));                          // عبدالرحمن عنده رجوع وهمي
  const hit = findHoldReturnTarget(sb.txRepo.getAll(), 'عبدالرحمن', 'EGP');
  expect(hit.holders.length).toBe(1);
  expect(hit.holders[0]).toBe('تيتة');
  expect(hit.sum).toBe(3000);                                  // المفتوح اللي سببه بيه
  expect(hit.note).toBe('لعبد الرحمن');
  hgLinksClear();
});

test('v71: findHoldReturnTarget · الاسم القصير مش بيدور («بو» مين)', function () {
  const hit = findHoldReturnTarget([new Transaction({ date: '2026-12-01',
    kind: 'hold_in', category: 'تيتة', amount: 100, note: 'لبو', messageId: 1 })], 'بو', 'EGP');
  expect(hit.holders.length).toBe(0);
});

// ── holdsLedger: الرجوع المسبّب بياكل المطابق الأول ──

test('v71: رجوع مسبّب · «لعبد الرحمن» بتموت قبل الجمعية مهما كانت أقدم', function () {
  hgLinksClear();
  const rows = [
    new Transaction({ date: '2026-11-01', kind: 'hold_in', category: 'تيتة',
      amount: 1000, note: 'جمعية', messageId: 1 }),
    new Transaction({ date: '2026-11-20', kind: 'hold_in', category: 'تيتة',
      amount: 3000, note: 'لعبد الرحمن', messageId: 2 })
  ];
  let led = holdsLedger(rows, 'تيتة');
  expect(led.queues.EGP.length).toBe(2);
  rows.push(new Transaction({ date: '2026-12-14', kind: 'hold_out', category: 'تيتة',
    amount: 3000, note: 'رد أمانة لعبد الرحمن', messageId: 3 }));
  led = holdsLedger(rows, 'تيتة');
  expect(led.queues.EGP.length).toBe(1);
  expect(led.queues.EGP[0].note).toBe('جمعية');                // الفيفو العادي للباقي
  hgLinksClear();
});

test('v71: رجوع من غير سبب · الفيفو العادي بتاريخ v70 زي ما هو', function () {
  hgLinksClear();
  const rows = [
    new Transaction({ date: '2026-11-01', kind: 'hold_in', category: 'تيتة',
      amount: 1000, note: 'جمعية', messageId: 1 }),
    new Transaction({ date: '2026-11-20', kind: 'hold_in', category: 'تيتة',
      amount: 3000, note: 'لعبد الرحمن', messageId: 2 }),
    new Transaction({ date: '2026-12-14', kind: 'hold_out', category: 'تيتة',
      amount: 1500, messageId: 3 })                            // من غير note
  ];
  const led = holdsLedger(rows, 'تيتة');
  expect(led.queues.EGP.length).toBe(1);                       // الأقدم مات كله والباقي اتقفل جزئياً
  expect(led.queues.EGP[0].note).toBe('لعبد الرحمن');
  expect(led.queues.EGP[0].v).toBe(2500);
  hgLinksClear();
});

// ── reasonOverlap ──

test('v71: reasonOverlap · الاحتواء والكلمة المشتركة، والتفريق بين الجمعية وعبد الرحمن', function () {
  hgLinksClear();
  expect(reasonOverlap('رد أمانة لعبد الرحمن', 'لعبد الرحمن')).toBe(true);   // احتواء
  expect(reasonOverlap('جمعية معايا', 'جمعية')).toBe(true);                  // كلمة مشتركة
  expect(reasonOverlap('جمعية', 'لعبد الرحمن')).toBe(false);                 // أبداً
  expect(reasonOverlap('', 'جمعية')).toBe(false);                           // الفاضي ولا حاجة
  expect(reasonOverlap('وديعة الشقة', 'وديعة')).toBe(true);                  // احتواء
  hgLinksClear();
});

// ── ربط الأسباب: الحفظ والكانون والفولد واللغد ──

test('v71: «جمعية هي هي نفس جمعية معايا» · جملة الحادثة نفسها بتتقطع صح', function () {
  hgLinksClear();
  // الجملة الحرفية بتوقيت ٢:٠٤ ص - الـ«هي هي» بتطير من الشمال
  let p = parseHoldsBoardReply('جمعية هي هي نفس جمعية معايا');
  expect(p.action).toBe('link');
  expect(p.reasons[0]).toBe('جمعيه');
  expect(p.reasons[1]).toBe('جمعيه معايا');
  p = parseHoldsBoardReply('جمعية هي نفس جمعية معايا');
  expect(p.action).toBe('link');
  p = parseHoldsBoardReply('امسح ربط جمعية');
  expect(p.action).toBe('unlink');
  expect(p.reasons[0]).toBe('جمعيه');
  // الحركات عمرها ما تبقى ربط
  expect(parseHoldsBoardReply('سلمتها ٥٠٠').action).toBe('gave');
  expect(parseHoldsBoardReply('سلمتها كلها').action).toBe('gave');
  expect(parseHoldsBoardReply('سابت عندي كمان ٣٠٠').action).toBe('took');
  expect(parseHoldsBoardReply('امسح تيتة').action).toBe('void');
  // رقم = حركة عمرها ما ربط
  expect(parseHoldsBoardReply('جمعية هي نفس جمعية ٣٠٠').action).not.toBe('link');
  hgLinksClear();
});

test('v71: الربط بيتحفظ والكانون بيجمع · والالغاء بيرجع كل سبب لاسمه', function () {
  hgLinksClear();
  expect(saveHoldReasonLink('جمعية', 'جمعية معايا')).toBe(true);
  expect(canonHoldReason('جمعية معايا')).toBe('جمعيه');        // الأقصر هو الاسم الكانوني
  expect(canonHoldReason('جمعية')).toBe('جمعيه');
  expect(getHoldReasonLinks()['جمعيهمعايا']).toBe('جمعيه');
  expect(removeHoldReasonLink('جمعية')).toBe(1);               // الكلمة بتمسح الربط
  expect(Object.keys(getHoldReasonLinks()).length).toBe(0);
  expect(removeHoldReasonLink('جمعية')).toBe(0);               // مفيش حاجة تتشال تاني
  hgLinksClear();
});

test('v71: الربط من الـ AI · absorbHoldLinks بيحفظ وبيقول، مع صفوف أو من غيرها', function () {
  hgLinksClear();
  const sb = hgSandbox();
  const d = hgDeps(sb);
  const disp = new UpdateDispatcher(Object.assign({}, d));
  const note = disp.absorbHoldLinks({ chat: { id: 'test' }, message_id: 94030 },
    { holdLinks: [['جمعية', 'جمعية معايا']], transactions: [] });
  expect(note.indexOf('جمعية') !== -1).toBe(true);             // سطر التأكيد
  expect(getHoldReasonLinks()['جمعيهمعايا']).toBe('جمعيه');    // والربط في الكتاب
  // تكرار نفس الربط = ربط واحد (idempotent)
  disp.absorbHoldLinks({ chat: { id: 'test' }, message_id: 94031 },
    { holdLinks: [['جمعية معايا', 'جمعية']], transactions: [] });
  expect(Object.keys(getHoldReasonLinks()).length).toBe(1);
  hgLinksClear();
});

test('v71: سطر واحد لسببين مربوطين · التاريخين في السطر والعملة منفصلة', function () {
  hgLinksClear();
  saveHoldReasonLink('جمعية', 'جمعية معايا');
  const sb = hgSandbox();
  hgTeta(sb.txRepo);
  const lines = holdLedgerLines(holdsLedger(sb.txRepo.getAll(), 'تيتة').rows, 'ar');
  expect(lines.length).toBe(2);                                // لعبد الرحمن + سطر الجمعية المجمّع
  const groupLine = lines.filter(function (l) { return l.indexOf('2,000') !== -1; })[0];
  expect(groupLine !== undefined).toBe(true);
  expect(groupLine.indexOf('11-27') !== -1 && groupLine.indexOf('12-12') !== -1).toBe(true);
  // والتقرير نفسه بيجمعهم
  const rep = sb.fin.holdsLedgerReport('تيتة');
  expect(rep.text.split('2,000').length - 1).toBe(1);          // مرة واحدة بس
  expect(rep.text.indexOf('لعبد الرحمن') !== -1).toBe(true);
  hgLinksClear();
});

test('v71: سياق الـ AI · الربط بيركب معاه وسطر السبب المجمّع', function () {
  hgLinksClear();
  saveHoldReasonLink('جمعية', 'جمعية معايا');
  const sb = hgSandbox();
  hgTeta(sb.txRepo);
  const ctx = sb.fin.compactContextForAi();
  expect(ctx.indexOf('Linked hold reasons') !== -1).toBe(true);
  expect(ctx.indexOf('جمعيهمعايا = جمعيه') !== -1).toBe(true);
  expect(ctx.indexOf('1,000 11-27 + 1,000 12-12') !== -1).toBe(true);   // السطر المجمّع
  hgLinksClear();
});

test('v71: صفين من غير سبب في رسالة واحدة · ولا واحد بيختفي من السياق', function () {
  hgLinksClear();
  const sb = hgSandbox();
  sb.txRepo.add(new Transaction({ date: '2026-12-14', kind: 'hold_in', category: 'حسن',
    amount: 500, messageId: 94040 }));
  sb.txRepo.add(new Transaction({ date: '2026-12-14', kind: 'hold_in', category: 'حسن',
    amount: 300, messageId: 94040 }));
  const ctx = sb.fin.compactContextForAi();
  // name-agnostic: canonicalPerson may map «حسن» to its recorded spelling on a live book
  expect(ctx.indexOf('+500 EGP') !== -1).toBe(true);
  expect(ctx.indexOf('+300 EGP') !== -1).toBe(true);
  hgLinksClear();
});

test('v71: كارت الأمانات بيفهم ربط الأسباب · و«سلمت لعبد الرحمن» بيقفل المطابق', function () {
  hgLinksClear();
  const sb = hgSandbox();
  const d = hgDeps(sb);
  const disp = new UpdateDispatcher(Object.assign({}, d));
  hgTeta(sb.txRepo);
  holdsBoardCommand(d, { chat: { id: 'test' }, message_id: 94050 }, 'تيتة');
  const cardMid = d.sent[0].id;
  // الربط: نفس الجمعية بتبقى سبب واحد
  disp.routeText({ chat: { id: 'test' }, message_id: 94051,
    reply_to_message: { message_id: cardMid }, text: 'جمعية هي هي نفس جمعية معايا' });
  const linkCard = d.sent[d.sent.length - 1].text;
  expect(linkCard.indexOf('اتربط') !== -1 || linkCard.indexOf('جمعية') !== -1).toBe(true);
  expect(getHoldReasonLinks()['جمعيهمعايا']).toBe('جمعيه');
  // والتسليم باسم المستلم بيقفل أمانة «لعبد الرحمن» تحت تيتة
  holdsBoardCommand(d, { chat: { id: 'test' }, message_id: 94052 }, 'تيتة');
  const card2Mid = d.sent[d.sent.length - 1].id;
  disp.routeText({ chat: { id: 'test' }, message_id: 94053,
    reply_to_message: { message_id: card2Mid }, text: 'سلمت لعبد الرحمن' });
  const rows = sb.txRepo.findByMessageId(94053);
  expect(rows.length).toBe(1);
  expect(rows[0].tx.kind).toBe('hold_out');
  expect(rows[0].tx.category).toBe('تيتة');                    // صاحبة الأمانة مش المستلم
  expect(rows[0].tx.amount).toBe(3000);                        // المفتوح اللي بسببه كله
  expect(sb.fin.holdsBook().holds['تيتة'].EGP).toBe(2000);     // والجمعية فاضلة
  // الكارد مش بيقول «اتقفلت كلها» لما في جمعية فاضلة - التوبيخ الحقيقي للكلمة الغلط
  const giveCard = d.sent[d.sent.length - 1].text;
  expect(giveCard.indexOf('اتقفلت الأمانات')).toBe(-1);
  expect(giveCard.indexOf('2,000') !== -1).toBe(true);
  hgLinksClear();
});

// ── عين الـ AI والبرومبت ──

test('v71: الكلام عن أمانة فيه أرقام بيفضل شايف السجل · mentionsHolds', function () {
  expect(mentionsHolds('رديت امانات عبدالرحمن الي هما 3000')).toBe(true);
  expect(mentionsHolds('سلمت أمانة تيتة ٥٠٠')).toBe(true);      // ٥ بالعربي كمان
  expect(mentionsHolds('دفعت ٣٠٠ مواصلات')).toBe(false);       // مصاريف عادية: السياق بيتشال
  const fakeFin = {
    compactContextForAi: function () { return 'THE-FULL-LEDGER'; },
    debtBook: function () { return { owed: {}, due: {} }; }
  };
  const ai = new IntelligenceService(null, null, null, null, fakeFin, AppContext.lang());
  expect(ai.contextLine('رديت امانة عبدالرحمن ٣٠٠٠', false).indexOf('THE-FULL-LEDGER')).not.toBe(-1);
  expect(ai.contextLine('دفعت ٣٠٠ مواصلات', false).indexOf('THE-FULL-LEDGER')).toBe(-1);  // زي ما كان
});

test('v71: البرومبت بقى فيه قاعدة صاحب الأمانة وقاعدة ربط الأسباب', function () {
  const p = String(AppContext.ai().buildPrompt('رديت امانات عبدالرحمن'));
  expect(p.indexOf('holdreturn')).not.toBe(-1);
  expect(p.indexOf('holdreasonlink')).not.toBe(-1);
  expect(p.indexOf('مين صاحب الأمانة')).not.toBe(-1);
});

test('v71: ExtractionResult بيستقبل hold_links من الـ AI', function () {
  const r = new ExtractionResult({ is_transaction: true, hold_links: [['جمعية', 'جمعية معايا']],
    transactions: [{ kind: 'hold_out', category: 'عبدالرحمن', amount: 3000, date: '2026-12-14' }] },
    'رديت امانات عبدالرحمن ٣٠٠٠', 94060);
  expect(r.holdLinks.length).toBe(1);
  expect(r.holdLinks[0][0]).toBe('جمعية');
  expect(r.holdLinks[0][1]).toBe('جمعية معايا');
  const bad = new ExtractionResult({ hold_links: [['', 'x'], ['y'], 'oops', 5] }, 'x', 94061);
  expect(bad.holdLinks.length).toBe(0);                        // القمامة بتتشال
});

test('v71: migrateToV71 موجودة والدكتور بيبص عليها · والإصدار ٧١', function () {
  expect(typeof migrateToV71).toBe('function');
  expect(typeof guardHoldReturns).toBe('function');
  expect(typeof findHoldReturnTarget).toBe('function');
  expect(typeof reasonOverlap).toBe('function');
  expect(typeof canonHoldReason).toBe('function');
  expect(typeof holdLedgerLines).toBe('function');
  expect(typeof saveHoldReasonLink).toBe('function');
  expect(typeof removeHoldReasonLink).toBe('function');
  expect(typeof getHoldReasonLinks).toBe('function');
  expect(typeof parseHoldReasonLink).toBe('function');
  expect(typeof mentionsHolds).toBe('function');
  expect(CONFIG.VERSION).toBe(71);
});
