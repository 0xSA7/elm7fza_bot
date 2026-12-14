// ═══════════════ Self-test ═══════════════
// Layer: Diagnostics · regression samples for the deterministic brain (zero tokens).
//
// /doctor checks the WIRING (sheet, Telegram, triggers, menu). /selftest checks the
// LOGIC: every sample is a real message shape that once failed or must keep working,
// together with the result it must produce. Dry-run: nothing is written to the sheet
// and no AI call is made. Every new real-world parsing bug becomes a new sample here,
// so the list is a growing spec and the living record of what the local layers know.
//
// Sample kinds:
//   dates  -> resolveHistoryDates / extractHistoryDate / isoFromMonthDay
//   local  -> the local brain on a single history line (parseHistoryLine)
//   topup  -> matchSalaryTopup (salary remainder tops up the running cycle)
//   route  -> looksLikeHistoryPaste (a paste takes the /history path on its own)
//   model  -> Transaction rules: closed category list, exact amounts, person names
//   guard  -> the truncation salvage (a cut AI reply never dies as «مش متأكد»)
//   prompt -> the history prompt carries [date] tags and no chat metadata
//   audit  -> the v64 review rules on pure in-memory rows (other/dup/date/amount)
//   flags  -> the v68 switchboard aliases (a command name and an Arabic name resolve)
//   install-> the v66 commitment schedule and the paid-this-month join (pure)
const SELFTEST_SAMPLES = [
  // ── dates ──
  { kind: 'dates', name: 'ميتا iOS من غير سنة والهيدر بيمشي على اللي بعده',
    check: function () {
      const d = DateUtils.today(-4), send = DateUtils.today(-3);
      const items = resolveHistoryDates([
        '[' + Number(send.slice(5, 7)) + '/' + Number(send.slice(8, 10)) + ', 11:05 AM] SA7: ' +
          arabicDigits(Number(d.slice(8, 10)) + '/' + Number(d.slice(5, 7))),
        '١٣٠ج فطار وغدا', 'مواصلات ٤٠ج'
      ]);
      want(items.length === 2, 'items=' + items.length);
      want(items[0].date === d && items[1].date === d, 'dates=' + items.map(function (i) { return i.date; }).join(','));
      want(items[0].line === '١٣٠ج فطار وغدا', 'meta not stripped: ' + items[0].line);
    } },
  { kind: 'dates', name: '«امبارح» بتتحسب من تاريخ إرسال الرسالة مش من النهارده',
    check: function () {
      const send = DateUtils.today(-2), yest = DateUtils.today(-3);
      const items = resolveHistoryDates([
        '[' + Number(send.slice(5, 7)) + '/' + Number(send.slice(8, 10)) + ', 1:31 AM] SA7: امبارح',
        'اكل ب ٣٠٠ج'
      ]);
      want(items.length === 1 && items[0].date === yest, 'got ' + JSON.stringify(items));
    } },
  { kind: 'dates', name: 'تاريخ صريح جوه جملة بيحدد السطر واللي بعده',
    check: function () {
      const d = DateUtils.today(-5);
      const items = resolveHistoryDates([
        'عم حسن يوم الجمعة ' + arabicDigits(Number(d.slice(8, 10)) + '/' + Number(d.slice(5, 7))),
        'ادتني ٣٠٠٠ج لابن خالتي'
      ]);
      want(items.length === 2 && items[0].date === d && items[1].date === d,
        'got ' + JSON.stringify(items));
    } },
  { kind: 'dates', name: 'ميتا أندرويد بالتاريخ «12/1/26, 9:33 PM - SA7:»',
    check: function () {
      const d = DateUtils.today(-3);
      const items = resolveHistoryDates([Number(d.slice(5, 7)) + '/' + Number(d.slice(8, 10)) + '/' +
        d.slice(2, 4) + ', 9:33 PM - SA7: ١٤٥ج اكل']);
      want(items.length === 1 && items[0].line === '١٤٥ج اكل' && items[0].date === d,
        'got ' + JSON.stringify(items));
    } },
  { kind: 'dates', name: 'تاريخ من غير سنة طلع مستقبلي → السنة اللي فات',
    check: function () {
      let fd = DateUtils.today(+280);
      if (fd.slice(5) === '02-29') fd = DateUtils.today(+281);
      want(isoFromMonthDay(fd.slice(5, 7), fd.slice(8, 10)) === (Number(fd.slice(0, 4)) - 1) + fd.slice(4),
        'got ' + isoFromMonthDay(fd.slice(5, 7), fd.slice(8, 10)));
    } },
  { kind: 'dates', name: 'المبلغ العشري عمره ما بيتلخبط بتاريخ',
    check: function () {
      want(extractHistoryDate('استلفت 2.5 دولار') === null, '2.5 read as a date');
      want(extractHistoryDate('سددت فلان ٣٠٥٠ ج') === null, '3050 read as a date');
    } },

  // ── local ──
  { kind: 'local', name: '«٥٠ج اكل» → Food 50 محلياً بالتاريخ المحسوب',
    check: function () {
      const t = parseHistoryLine('٥٠ج اكل', DateUtils.today(-1), AppContext.brain());
      want(t && t.kind === 'expense' && t.category === 'Food' && t.amount === 50 &&
        t.date === DateUtils.today(-1), 'got ' + JSON.stringify(t && [t.kind, t.category, t.amount, t.date]));
    } },
  { kind: 'local', name: '«مواصلات ٤٠ج» → Transport 40 (أرقام عربية)',
    check: function () {
      const t = parseHistoryLine('مواصلات ٤٠ج', DateUtils.today(-1), AppContext.brain());
      want(t && t.category === 'Transport' && t.amount === 40, 'got ' + JSON.stringify(t && [t.category, t.amount]));
    } },
  { kind: 'local', name: '«قهوة 20ج» → Outings 20',
    check: function () {
      const t = parseHistoryLine('قهوة 20ج', DateUtils.today(-1), AppContext.brain());
      want(t && t.category === 'Outings' && t.amount === 20, 'got ' + JSON.stringify(t && [t.category, t.amount]));
    } },
  { kind: 'local', name: '«اكل ب ٣٠٠ج» → Food 300',
    check: function () {
      const t = parseHistoryLine('اكل ب ٣٠٠ج', DateUtils.today(-1), AppContext.brain());
      want(t && t.category === 'Food' && t.amount === 300, 'got ' + JSON.stringify(t && [t.category, t.amount]));
    } },

  // ── topup ──
  { kind: 'topup', name: '«نزلي باقي مرتبي (اجمعه على المرتب القديم ف نفس ال runway) 12750» → 12750',
    check: function () {
      want(matchSalaryTopup('نزلي باقي مرتبي (اجمعه على المرتب القديم ف نفس ال runway) 12750') === 12750,
        'got ' + matchSalaryTopup('نزلي باقي مرتبي (اجمعه على المرتب القديم ف نفس ال runway) 12750'));
    } },
  { kind: 'topup', name: 'سداد مش باقي مرتب: «سددت باقي المرتب لصاحبي 3000» → null',
    check: function () {
      want(matchSalaryTopup('سددت باقي المرتب لصاحبي 3000') === null, 'repayment read as a top-up');
    } },

  // ── route ──
  { kind: 'route', name: 'لزقة محادثة قديمة من غير أمر بياخد مسار /history',
    check: function () {
      const d = DateUtils.today(-4);
      const paste = [arabicDigits(Number(d.slice(8, 10)) + '/' + Number(d.slice(5, 7))),
        'قبضت ١٢٧٥٠ج', '١٣٠ج فطار', '', 'سددت فلان ٣٠٥٠ ج'].join('\n');
      want(looksLikeHistoryPaste(paste) === true, 'paste not recognised');
    } },
  { kind: 'route', name: 'إدخال سريع متعدد الأسطر مش هستوري (مساره العادي)',
    check: function () {
      want(looksLikeHistoryPaste('٥٠ج اكل\n٣٠ج مواصلات') === false, 'quick entry hijacked');
      want(looksLikeHistoryPaste('امبارح 3/12 صرفت 50') === false, 'single line hijacked');
    } },

  // ── model ──
  { kind: 'model', name: 'تصنيف مش في القايمة المقفولة → «غيره» + علامة مراجعة',
    check: function () {
      const t = Transaction.fromGemini({ amount: 50, kind: 'expense', category: 'Qahwa', date: DateUtils.today() }, 'x', 1);
      want(t.category === 'Other' && t.needsReview === true, 'got ' + t.category + '/' + t.needsReview);
    } },
  { kind: 'model', name: 'المبلغ بيتسجل زي ما هو: 28.66 مش 29',
    check: function () {
      const t = new Transaction({ amount: '28.66', kind: 'expense', category: 'Food', date: DateUtils.today() });
      want(t.amount === 28.66, 'got ' + t.amount);
    } },
  { kind: 'model', name: 'أمانة باسم من العيلة بتتواكد لللاسم القياسي (امي → Mother)',
    check: function () {
      const t = new Transaction({ amount: 500, kind: 'hold_in', category: 'امي', date: DateUtils.today() });
      want(t.category === 'Mother' && CONFIG.KINDS.hold_in.cash === 0,
        'got ' + t.category + ' cash=' + CONFIG.KINDS.hold_in.cash);
    } },

  // ── guard ──
  { kind: 'guard', name: 'رد AI مقطوع بينقذ الحركات الكاملة ويرمي النص المقطوع',
    check: function () {
      const r = salvageTruncatedJson('{"transactions":[{"amount":130,"category":"Food","note":"فطار"},' +
        '{"amount":6500,"category":"Vendor","note":"سدا');
      want(r && r.transactions.length === 1 && r.transactions[0].amount === 130,
        'got ' + JSON.stringify(r));
    } },

  // ── prompt ──
  { kind: 'prompt', name: 'برومبت الهستوري: كل سطر بتابعه ولا ميتا واتساب بيزيد',
    check: function () {
      const d = DateUtils.today(-4);
      const p = AppContext.ai().buildHistoryPrompt([{ line: 'سددت فلان ٥٠ج', date: d }]);
      want(p.indexOf('HISTORY MODE') !== -1, 'HISTORY MODE rule missing');
      want(p.indexOf('1. [' + d + '] سددت فلان ٥٠ج') !== -1, 'dated line missing');
      want(p.indexOf('SA7:') === -1, 'metadata leaked into the prompt');
    } },

  // ── audit (v64) · pure in-memory rows, zero sheet access ──
  { kind: 'audit', name: 'المراجعة: «غيره» والتاريخ المستقبلي والمكرر بينرصوا من غير شيت',
    check: function () {
      const today = DateUtils.today();
      const mk = function (o) {
        return new Transaction(Object.assign({ date: today, kind: 'expense',
          category: 'Food', messageId: 9001 }, o));
      };
      const scan = auditFlagRows([
        mk({ amount: 50, category: 'Other', messageId: 9002 }),          // «Other»
        mk({ amount: 80, date: DateUtils.today(+3), messageId: 9003 }),  // a future date
        mk({ amount: 75, messageId: 9004 }),
        mk({ amount: 75, messageId: 9005, date: today })                 // a resend from another message
      ], today);
      want(scan.counts.other === 1, 'other=' + scan.counts.other);
      want(scan.counts.date === 1, 'date=' + scan.counts.date);
      want(scan.counts.dup === 1, 'dup=' + scan.counts.dup);
      want(scan.counts.amount === 0, 'amount fired wrongly: ' + scan.counts.amount);
      want(scan.groups.length === 3, 'groups=' + scan.groups.length);
    } },
  { kind: 'audit', name: 'المراجعة: القسمة المقصودة جوه رسالة واحدة مش تكرار',
    check: function () {
      const today = DateUtils.today();
      const mk = function (o) {
        return new Transaction(Object.assign({ date: today, kind: 'expense',
          category: 'Food', messageId: 9101 }, o));
      };
      // two 35 coffees inside ONE message: a deliberate split, never a duplicate
      const scan = auditFlagRows([mk({ amount: 35 }), mk({ amount: 35 })], today);
      want(scan.counts.dup === 0 && scan.groups.length === 0,
        'dup=' + scan.counts.dup + ' groups=' + scan.groups.length);
    } },

  // ── audit (v68) · the honest duplicate rules, pure in-memory rows ──
  { kind: 'audit', name: 'المكرر الصادق: العادة اليومية أول تكرار بس هو اللي بيسأل',
    check: function () {
      const today = DateUtils.today();
      const rows = [4, 3, 2, 1, 0].map(function (off, i) {
        return new Transaction({ date: DateUtils.today(-off), kind: 'expense',
          category: 'Transport', amount: 30, rawText: 'مواصلات 30', messageId: 9301 + i });
      });
      // five days of the same 30 commute: the FIRST repeat asks once, the rest are routine
      const scan = auditFlagRows(rows, today);
      want(scan.counts.dup === 1, 'dup=' + scan.counts.dup);
      want(scan.rows === 1, 'rows=' + scan.rows);
      want(scan.groups[0].mid === '9302', 'the asker is the SECOND row, got ' + scan.groups[0].mid);
    } },
  { kind: 'audit', name: 'المكرر الصادق: الرسالة المعادة في دقايق بتنرفع حتى لو عادة',
    check: function () {
      const today = DateUtils.today();
      const at = function (d, hm) { return new Date(d + 'T' + hm + ':00'); };
      const rows = [
        new Transaction({ date: DateUtils.today(-2), createdAt: at(DateUtils.today(-2), '10:00'),
          kind: 'expense', category: 'Transport', amount: 30, rawText: 'مواصلات 30', messageId: 9311 }),
        new Transaction({ date: DateUtils.today(-1), createdAt: at(DateUtils.today(-1), '10:00'),
          kind: 'expense', category: 'Transport', amount: 30, rawText: 'مواصلات 30', messageId: 9312 }),
        new Transaction({ date: today, createdAt: at(today, '09:55'),
          kind: 'expense', category: 'Transport', amount: 30, rawText: 'مواصلات 30', messageId: 9313 }),
        new Transaction({ date: today, createdAt: at(today, '10:02'),
          kind: 'expense', category: 'Transport', amount: 30, rawText: 'مواصلات 30', messageId: 9314 })
      ];
      // a settled routine (daily rows) PLUS a 7-minute resend today: the fast rule wins,
      // the double-send always asks (the first repeat asks once too, so dup = 2)
      const scan = auditFlagRows(rows, today);
      want(scan.counts.dup === 2, 'dup=' + scan.counts.dup);
    } },
  { kind: 'audit', name: 'المكرر الصادق: كلام مختلف بنفس المبلغ مش توأم',
    check: function () {
      const today = DateUtils.today();
      const rows = [
        new Transaction({ date: DateUtils.today(-1), kind: 'expense', category: 'Transport',
          amount: 30, rawText: 'اوبر ملعب البادل 30', messageId: 9321 }),
        new Transaction({ date: today, kind: 'expense', category: 'Transport',
          amount: 30, rawText: 'مواصلات 30', messageId: 9322 })
      ];
      const scan = auditFlagRows(rows, today);
      want(scan.counts.dup === 0 && scan.groups.length === 0,
        'dup=' + scan.counts.dup + ' groups=' + scan.groups.length);
    } },

  // ── flags (v68) · the switchboard speaks the board's language ──
  { kind: 'flags', name: 'السويتش: invest وكريديت والاستثمار كلهم بيوصلوا للمفتاح الصح',
    check: function () {
      want(FeatureFlags.resolve('invest') === 'investments', 'invest -> ' + FeatureFlags.resolve('invest'));
      want(FeatureFlags.resolve('/INVEST') === 'investments', '/INVEST -> ' + FeatureFlags.resolve('/INVEST'));
      want(FeatureFlags.resolve('الاستثمار') === 'investments', 'الاستثمار -> ' + FeatureFlags.resolve('الاستثمار'));
      want(FeatureFlags.resolve('كريديت') === 'credit_card', 'كريديت -> ' + FeatureFlags.resolve('كريديت'));
      want(FeatureFlags.resolve('zakat') === 'zakat', 'an internal key stays itself');
      want(FeatureFlags.resolve('كلام مش موجود') === '', 'an unknown name resolves empty');
    } },

  // ── install ──
  { kind: 'install', name: 'الأقساط: الجدولة النقية · عدّ الشهور والقسط الجاي',
    check: function () {
      // 8 monthly payments started 2026-11-01, due day 5; today 2026-12-10:
      // 11-05 and 12-05 passed -> 6 left, next 2027-01-05 (26 days), 9,000 remaining
      const s = installmentSchedule({ added: '2026-11-01', monthly: 1500, months: 8, dueDay: 5 },
                                    '2026-12-10');
      want(s.passed === 2, 'passed=' + s.passed);
      want(s.monthsLeft === 6, 'monthsLeft=' + s.monthsLeft);
      want(s.nextDue === '2027-01-05', 'nextDue=' + s.nextDue);
      want(s.remaining === 9000, 'remaining=' + s.remaining);
      // a due exactly TODAY is still open, not passed
      const d = installmentSchedule({ added: '2026-12-01', monthly: 550, months: 0, dueDay: 10 },
                                    '2026-12-10');
      want(d.passed === 0 && d.daysToDue === 0 && d.monthsLeft === null,
        'passed=' + d.passed + ' days=' + d.daysToDue);
      // bought today with due day 1: the first payment is NEXT month
      const f = installmentSchedule({ added: '2026-12-10', monthly: 1000, months: 6, dueDay: 1 },
                                    '2026-12-10');
      want(f.nextDue === '2027-01-01' && f.monthsLeft === 6,
        'first=' + f.nextDue + ' monthsLeft=' + f.monthsLeft);
    } },
  { kind: 'install', name: 'الأقساط: «دفعت قسط اللابتوب» بتتعرف من نص الصرف',
    check: function () {
      const rows = [
        new Transaction({ date: DateUtils.today(), amount: 1500, kind: 'expense',
          category: 'Electronics', rawText: 'دفعت قسط اللابتوب 1500' }),
        new Transaction({ date: DateUtils.today(), amount: 300, kind: 'expense',
          category: 'Food', rawText: 'اكل 300' })
      ];
      want(installmentPaidMatch(rows, 'لابتوب') === true, 'laptop payment not matched');
      want(installmentPaidMatch(rows, 'انترنت') === false, 'internet matched wrongly');
      // the definite article and the ta-marbuta never hide a match
      want(installmentPaidMatch([rows[1]], 'ماكلة') === false, 'paid matched wrongly');
    } },

  // ── archive (v67) · pure, zero sheet access ──
  { kind: 'archive', name: 'الأرشيف: القسمة النقية · اللي قبل الحد بيتنقل والملغي مع أصله',
    check: function () {
      const rows = [
        ['2025-11-05', 200, 'EGP', 'expense', 'Food', '', '', '101', ''],
        ['', '', '', '', '', '', '', '', ''],                                   // a ghost row
        ['2026-02-10', 500, 'EGP', 'expense', 'Food', '', '', '102', ''],
        ['2026-03-01', 300, 'EGP', 'void', 'Food', '', '', '999', '', '102'],   // a void mirror of the 02-10 row
        ['2026-12-01', 75, 'EGP', 'expense', 'Food', '', '', '103', '']
      ];
      const p = planArchiveRows(rows, '2026-01-01');
      want(p.move.length === 1 && p.move[0].rowIndex === 2, 'move=' + JSON.stringify(p.move.map(function (m) { return m.rowIndex; })));
      want(p.keep.length === 3, 'keep=' + p.keep.length);                       // the ghost never moves and never stays
      want(p.ghost === 1, 'ghost=' + p.ghost);
      const full = planArchiveRows(rows, '2026-12-01');
      want(full.move.length === 3, 'full move=' + full.move.length);            // the void row travels with its original
      want(full.oldest === '2025-11-05' && full.newest === '2026-03-01', 'range=' + full.oldest + '..' + full.newest);
    } },

  // ── card (v68) · the FIFO pairing and the oldest-first settlement, pure ──
  { kind: 'card', name: 'الكريديت: الطابور · الفضة بتقفل أقدم عملية نفس الغرض',
    check: function () {
      const mk = function (o) {
        return new Transaction(Object.assign({ date: '2026-12-01', kind: 'card',
          category: 'موبايل', amount: 1000, messageId: 1 }, o));
      };
      const open = cardOpenRows([
        mk({ amount: 1000, date: '2026-12-01' }),
        mk({ amount: 2000, date: '2026-12-03', category: 'شاشة' }),
        new Transaction({ date: '2026-12-05', kind: 'card_out', category: 'موبايل', amount: 1000, messageId: 2 }),
        mk({ amount: 3500, date: '2026-12-06', category: 'موبايل' })
      ]);
      want(open.length === 2, 'open=' + open.length);
      want(open[0].category === 'شاشة', 'oldest open=' + open[0].category);      // the settled «موبايل» popped, «شاشة» remains
      want(open[1].amount === 3500, 'second open=' + open[1].amount);
    } },
  { kind: 'card', name: 'الكريديت: التسديد الأقدم الأول · عملية كاملة مش نصف عملية',
    check: function () {
      const rows = [
        new Transaction({ date: '2026-12-01', kind: 'card', category: 'موبايل', amount: 1000, messageId: 1 }),
        new Transaction({ date: '2026-12-03', kind: 'card', category: 'شاشة', amount: 2000, messageId: 2 }),
        new Transaction({ date: '2026-12-06', kind: 'card', category: 'لابتوب', amount: 3500, messageId: 3 })
      ];
      const all = settleCardRows(rows, null);
      want(all.settle.length === 3 && all.paid === 6500, 'all=' + all.settle.length + '/' + all.paid);
      const part = settleCardRows(rows, 3000);
      want(part.settle.length === 2 && part.settle[0].amount === 1000 && part.settle[1].amount === 2000,
        'part=' + part.settle.map(function (t) { return t.amount; }).join(','));
      want(part.left.length === 1 && part.left[0].amount === 3500, 'left=' + part.left.length);
      want(part.over === null, 'over fired wrongly');
      const over = settleCardRows(rows, 8000);
      want(over.settle.length === 3 && over.over === 1500, 'over=' + over.over);
      const tiny = settleCardRows(rows, 500);
      want(tiny.settle.length === 0, 'a half purchase settled wrongly');
    } },
  { kind: 'card', name: 'الكريديت: مرايا العداد · الحجز نازل والفضة والكاش باك راجعين',
    check: function () {
      const fin = AppContext.finance();
      const d = fin.rowsCashDelta([
        new Transaction({ date: DateUtils.today(), kind: 'card', category: 'موبايل', amount: 3500 }),
        new Transaction({ date: DateUtils.today(), kind: 'card_out', category: 'موبايل', amount: 3500 }),
        new Transaction({ date: DateUtils.today(), kind: 'cashback', category: 'Cashback', amount: 250 })
      ]);
      want(d.delta === 250, 'delta=' + d.delta);   // -3500 reserved + 3500 released + 250 back
    } },

  // ── invest (v69) · the asset fold, pure ──
  { kind: 'invest', name: 'الاستثمار: الطية · التكلفة والقيمة والمقفول بربح',
    check: function () {
      const fin = new FinanceService({
        getAll: function () {
          return [
            new Transaction({ date: '2026-10-01', kind: 'invest', category: 'دهب', amount: 5000 }),
            new Transaction({ date: '2026-10-02', kind: 'invest', category: 'صندوق X', amount: 2000 }),
            new Transaction({ date: '2026-11-01', kind: 'divest', category: 'دهب', amount: 3000 })
          ];
        }
      }, null, AppContext.lang());
      // the fold is LITERAL by design (like person names): «دهب» and «الدهب» are one
      // through the normalization, but a different spelling is a different asset
      const book = fin.investBook({ 'دهب': { value: 4200, date: '2026-12-01' } });
      const gold = book.assets.filter(function (a) { return a.name === 'دهب'; })[0];
      want(gold.invested === 5000 && gold.cost === 2000, 'gold cost=' + gold.cost);
      want(gold.value === 4200, 'gold value=' + gold.value);
      want(book.costTotal === 4000 && book.valueTotal === 6200, 'totals=' + book.costTotal + '/' + book.valueTotal);
      const closed = new FinanceService({
        getAll: function () {
          return [
            new Transaction({ date: '2026-10-01', kind: 'invest', category: 'شهادة', amount: 5000 }),
            new Transaction({ date: '2026-11-01', kind: 'divest', category: 'شهادة', amount: 6000 })
          ];
        }
      }, null, AppContext.lang());
      const cb = closed.investBook({});
      want(cb.assets[0].cost === -1000, 'closed cost=' + cb.assets[0].cost);    // sold above cost: +1000 realized
      const p = parseAssetEntry('مساحة ذهب 8000');
      want(p && p.name === 'مساحة ذهب' && p.amount === 8000, 'parse=' + JSON.stringify(p));
    } },

  // ── v69: the tolerant debt parser · the 12/12 log's usage errors ──
  { kind: 'debtargs', name: 'الديون: الفورمات المتسامح · جنيهات وعملات والمبلغ في أي مكان',
    check: function () {
      const a = parseDebtEntry('عبدالرحمن ٥٠٠ج');
      want(a && a.name === 'عبدالرحمن' && a.amount === 500, 'ج suffix=' + JSON.stringify(a));
      const b = parseDebtEntry('عبدالرحمن 500 EGP');
      want(b && b.amount === 500, 'EGP suffix=' + JSON.stringify(b));
      const c = parseDebtEntry('500 جنيه لعبدالرحمن');
      want(c && c.amount === 500 && c.name === 'لعبدالرحمن', 'unit word + attached ل=' + JSON.stringify(c));
      const d = parseDebtEntry('500 عبدالرحمن 2026-12-12');
      want(d && d.amount === 500 && d.name === 'عبدالرحمن' && d.date === '2026-12-12',
        'amount-first + trailing date=' + JSON.stringify(d));
      const e = parseDebtEntry('عبدالرحمن 1,500.75');
      want(e && e.amount === 1500.75, 'decimals=' + JSON.stringify(e));
      const f = parseDebtEntry('عبدالرحمن ج٥٠٠');
      want(f && f.amount === 500, 'ج prefix=' + JSON.stringify(f));
      want(parseDebtEntry('عبدالرحمن') === null, 'no amount recorded wrongly');
      want(parseDebtEntry('500') === null, 'no name recorded wrongly');
    } },
  { kind: 'debtargs', name: 'الديون: كلام اللوحة · السداد والتحصيل والتقفيل والأمانة والوعد',
    check: function () {
      let p = parseDebtBoardReply('سددت عبدالرحمن ٥٠٠ج');
      want(p.action === 'repaid' && p.person === 'عبدالرحمن' && p.amount === 500,
        'repaid=' + JSON.stringify(p));
      p = parseDebtBoardReply('جمعت منه ٣٠٠');
      want(p.action === 'collected' && p.person === '' && p.amount === 300,
        'collected no-name=' + JSON.stringify(p));
      p = parseDebtBoardReply('عبدالرحمن ملهوش حاجة عندي');
      want(p.action === 'settled' && p.person === 'عبدالرحمن' && p.amount === null,
        'settled=' + JSON.stringify(p));
      p = parseDebtBoardReply('سابها عندي أمانة لعبدالرحمن');
      want(p.action === 'tohold' && p.amount === null, 'tohold=' + JSON.stringify(p));
      want(resolveBoardPerson({ owed: {}, due: { 'عبدالرحمن': { EGP: 300 } } }, p.person).person === 'عبدالرحمن',
        'attached ل resolution failed: ' + JSON.stringify(p));
      p = parseDebtBoardReply('امسح عبدالرحمن خلاص كان غلط');
      want(p.action === 'void' && p.person === 'عبدالرحمن', 'void=' + JSON.stringify(p));
      p = parseDebtBoardReply('سددت له نص الحساب');
      want(p.action === 'repaid' && p.amount === 'half', 'half=' + JSON.stringify(p));
      p = parseDebtBoardReply('لسه ما سددتش له');
      want(p.action === 'unknown', 'a promise recorded wrongly: ' + JSON.stringify(p));
      p = parseDebtBoardReply('شكراً على المتابعة');
      want(p.action === 'unknown', 'small talk parsed wrongly');
      // the resolve step: unique containment only, never a coin toss
      const book = { owed: { 'عبدالرحمن': { EGP: 500 }, 'احمد سمير': { EGP: 100 } }, due: { 'احمد علي': { EGP: 50 } } };
      want(resolveBoardPerson(book, 'عبد الرحمن').person === 'عبدالرحمن', 'normalization match failed');
      want(resolveBoardPerson(book, 'احمد').ambiguous === true, 'ambiguity missed');
      want(resolveBoardPerson(book, 'محمود').person === null, 'unknown forced a match');
    } },
  { kind: 'board', name: 'اللوحة: أعمار الديون · أقدم فلوس لسه مفتوحة',
    check: function () {
      const open = boardOpenRows([
        new Transaction({ date: '2026-10-01', kind: 'loan_in', category: 'عبدالرحمن', amount: 500, messageId: 1 }),
        new Transaction({ date: '2026-11-10', kind: 'repay_out', category: 'عبدالرحمن', amount: 200, messageId: 2 }),
        new Transaction({ date: '2026-12-05', kind: 'loan_in', category: 'عبدالرحمن', amount: 300, messageId: 3 }),
        new Transaction({ date: '2026-12-01', kind: 'hold_in', category: 'حسن', amount: 100, messageId: 4 })
      ]);
      want(open.owed['عبدالرحمن'] && open.owed['عبدالرحمن'].bal.EGP === 600,
        'balance=' + JSON.stringify(open.owed['عبدالرحمن']));
      want(open.owed['عبدالرحمن'].since === '2026-10-01',
        'since=' + open.owed['عبدالرحمن'].since);   // FIFO: the 200 returned the oldest money
      want(open.due['حسن'] === undefined && open.owed['حسن'] === undefined,
        'a hold leaked into the debt board');
      // the settled-only person never appears
      const settled = boardOpenRows([
        new Transaction({ date: '2026-10-01', kind: 'loan_out', category: 'سالم', amount: 100, messageId: 5 }),
        new Transaction({ date: '2026-10-02', kind: 'repay_in', category: 'سالم', amount: 100, messageId: 6 })
      ]);
      want(settled.due['سالم'] === undefined, 'a settled account stayed open');
    } },
  { kind: 'board', name: 'اللوحة: سجل الروابط · الكارت بيقفل والتقليم شغال',
    check: function () {
      PropertiesService.getScriptProperties().deleteProperty('BOARD_LINKS');
      __resetBoardLinksCache();
      want(saveBoardLink(9001, 'debts') === true, 'save failed');
      want(saveBoardLink(9002, 'debts') === true, 'second save failed');
      want(resolveBoardLink(9001) === 'debts', 'resolve failed');
      want(resolveBoardLink(8888) === null, 'unknown card resolved');
      // the cap prunes the OLDEST (a stale board card stops being a reply target)
      const cap = (CONFIG.BOARD && CONFIG.BOARD.LINKS_MAX) || 30;
      for (let i = 0; i < cap; i++) saveBoardLink(10000 + i, 'debts');
      want(resolveBoardLink(9001) === null, 'the oldest link survived the cap');
      want(resolveBoardLink(10000 + cap - 1) === 'debts', 'the newest link was pruned');
      __resetBoardLinksCache();
    } },
  { kind: 'status', name: 'الكارت: مركزك كله · الدورة والمحجوز والديون',
    check: function () {
      const today = DateUtils.today();
      const fin = new FinanceService({
        getAll: function () {
          return [
            new Transaction({ date: today, kind: 'income', category: 'Salary', amount: 8000, messageId: 1 }),
            new Transaction({ date: today, kind: 'expense', category: 'Food', amount: 1000, messageId: 2 }),
            new Transaction({ date: today, kind: 'hold_in', category: 'حسن', amount: 500, messageId: 3 }),
            new Transaction({ date: today, kind: 'loan_in', category: 'عبدالرحمن', amount: 400, messageId: 4 }),
            new Transaction({ date: today, kind: 'loan_out', category: 'سالم', amount: 250, messageId: 5 })
          ];
        }
      }, null, AppContext.lang(), { getActive: function () { return { start: today, end: DateUtils.today(20) }; } });
      const card = fin.positionReport();
      want(card.indexOf('6,250') !== -1, 'available=' + card);   // 8000 - 1000 spent - 250 lent out - 500 held
      want(card.indexOf('عبدالرحمن') === -1, 'the card must show totals, not a name list');
      want(card.indexOf('اللي عليا') !== -1 && card.indexOf('اللي ليا') !== -1, 'sides missing');
      const noCycle = new FinanceService({ getAll: function () { return []; } },
        null, AppContext.lang(), null).positionReport();
      want(noCycle.indexOf('مفيش دورة') !== -1, 'no-cycle hint missing');
    } },

  // ── 🤝 v70: the holds ledger · the 14/12 incident (the 5,000 read as «7» from a
  //    mixed search total, and «امتى وليه؟» got a shrug while the rows had it all) ──
  { kind: 'holds', name: 'الأمانات: السجل بالفيفو · ٣ أمانات بتواريخها والتسليم بيقفل الأقدم',
    check: function () {
      // the incident itself: 3 holds (27/11: 3,000 + 1,000 · 12/12: 1,000)
      const led = holdsLedger([
        new Transaction({ date: '2026-11-27', kind: 'hold_in', category: 'تيتة', amount: 3000,
                         note: 'لعبد الرحمن', messageId: 1 }),
        new Transaction({ date: '2026-11-27', kind: 'hold_in', category: 'تيتة', amount: 1000,
                         note: 'جمعية معايا', messageId: 2 }),
        new Transaction({ date: '2026-12-12', kind: 'hold_in', category: 'تيتة', amount: 1000,
                         note: 'جمعية', messageId: 3 })
      ], 'تيتة');
      want(led.rows.length === 3, 'rows=' + led.rows.length);
      want(led.net.EGP === 5000, 'net=' + JSON.stringify(led.net));
      want(led.open.EGP && led.open.EGP.n === 3, 'open=' + JSON.stringify(led.open));
      want(led.open.EGP.since === '2026-11-27', 'since=' + led.open.EGP.since);
      // a 3,000 return closes the OLDEST hold first: two remain (the 1,000s)
      const led2 = holdsLedger([
        new Transaction({ date: '2026-11-27', kind: 'hold_in', category: 'تيتة', amount: 3000, messageId: 1 }),
        new Transaction({ date: '2026-11-27', kind: 'hold_in', category: 'تيتة', amount: 1000, messageId: 2 }),
        new Transaction({ date: '2026-12-12', kind: 'hold_in', category: 'تيتة', amount: 1000, messageId: 3 }),
        new Transaction({ date: '2026-12-14', kind: 'hold_out', category: 'تيتة', amount: 3000, messageId: 4 })
      ], 'تيتة');
      want(led2.net.EGP === 2000 && led2.open.EGP.n === 2, 'after return=' + JSON.stringify(led2.open));
      // a partial 500 return shrinks the oldest hold (3,000 → 2,500): still three open
      const led3 = holdsLedger([
        new Transaction({ date: '2026-11-27', kind: 'hold_in', category: 'تيتة', amount: 3000, messageId: 1 }),
        new Transaction({ date: '2026-12-14', kind: 'hold_out', category: 'تيتة', amount: 500, messageId: 2 })
      ], 'تيتة');
      want(led3.net.EGP === 2500 && led3.open.EGP.n === 1, 'partial=' + JSON.stringify(led3.open));
      // a closed hold leaves no open count (the 200 came back whole)
      const led4 = holdsLedger([
        new Transaction({ date: '2026-12-12', kind: 'hold_in', category: 'خالتو ايناس', amount: 200, messageId: 1 }),
        new Transaction({ date: '2026-12-14', kind: 'hold_out', category: 'خالتو ايناس', amount: 200, messageId: 2 })
      ], 'خالتو ايناس');
      want(led4.net.EGP === 0 && led4.open.EGP === undefined, 'closed=' + JSON.stringify(led4.open));
    } },
  { kind: 'holds', name: 'الأمانات: كلام الكارت · سلمتها وكمان وامسح والوعد مش بيتسجل',
    check: function () {
      let p = parseHoldsBoardReply('سلمتها ٥٠٠ج');
      want(p.action === 'gave' && p.amount === 500 && p.person === '', 'gave=' + JSON.stringify(p));
      p = parseHoldsBoardReply('سلمتها كلها');
      want(p.action === 'gave' && p.amount === null, 'gave full=' + JSON.stringify(p));
      p = parseHoldsBoardReply('رجعت لتيتة ١٠٠٠');
      // the raw parse keeps the attached «ل» (same as the debt board); resolution eats it
      want(p.action === 'gave' && p.amount === 1000 &&
           resolveHoldPerson({ holds: { 'تيتة': { EGP: 5000 } } }, p.person).person === 'تيتة',
        'named=' + JSON.stringify(p));
      p = parseHoldsBoardReply('تيتة سابت عندي كمان ٣٠٠');
      // the parse normalizes («ة» folds to «ه» - the board's shared rule); resolution eats it
      want(p.action === 'took' && p.amount === 300 &&
           resolveHoldPerson({ holds: { 'تيتة': { EGP: 5000 } } }, p.person).person === 'تيتة',
        'took=' + JSON.stringify(p));
      p = parseHoldsBoardReply('امسح تيتة كان غلط');
      want(p.action === 'void' && p.amount === null &&
           resolveHoldPerson({ holds: { 'تيتة': { EGP: 5000 } } }, p.person).person === 'تيتة',
        'void=' + JSON.stringify(p));
      p = parseHoldsBoardReply('سلمت نصها');
      want(p.action === 'gave' && p.amount === 'half', 'half=' + JSON.stringify(p));
      p = parseHoldsBoardReply('لسه ما سلمتها');
      want(p.action === 'unknown', 'a promise recorded wrongly: ' + JSON.stringify(p));
      p = parseHoldsBoardReply('شكراً يا بوت');
      want(p.action === 'unknown', 'small talk parsed wrongly');
      // the name resolver: unique containment only, two hits ask
      const hb = { holds: { 'تيتة': { EGP: 5000 }, 'خالتو ايناس': { EGP: 200 } } };
      want(resolveHoldPerson(hb, 'تيتة').person === 'تيتة', 'exact match failed');
      want(resolveHoldPerson(hb, 'خالتو').person === 'خالتو ايناس', 'containment failed');
      want(resolveHoldPerson({ holds: { 'احمد سمير': { EGP: 1 }, 'احمد علي': { EGP: 1 } } }, 'احمد').ambiguous === true,
        'ambiguity missed');
      want(resolveHoldPerson(hb, 'محمود').person === null, 'unknown forced a match');
    } },
  { kind: 'holds', name: 'البحث: الإجمالي بالنوع · دخل مع أمانة عمره ما بيتجمعوا في ٧٧٢٠',
    check: function () {
      const fin = new FinanceService({ getAll: function () {
        return [
          new Transaction({ date: '2026-12-12', kind: 'income', category: 'Free Money', amount: 100,
                           note: 'من تيتة', rawText: 'تيتة ادتني ١٠٠', messageId: 1 }),
          new Transaction({ date: '2026-12-12', kind: 'hold_in', category: 'تيتة', amount: 1000,
                           note: 'جمعية', rawText: 'تيتة جمعية', messageId: 2 }),
          new Transaction({ date: '2026-12-12', kind: 'expense', category: 'Transport', amount: 40,
                           note: 'مواصلات ل تيتة', rawText: 'مواصلات ل تيتة', messageId: 3 }),
          new Transaction({ date: '2026-11-27', kind: 'hold_in', category: 'تيتة', amount: 3000,
                           note: 'لعبد الرحمن', rawText: 'تيتة لعبد الرحمن', messageId: 4 }),
          new Transaction({ date: '2026-11-27', kind: 'hold_in', category: 'تيتة', amount: 1000,
                           note: 'جمعية معايا', rawText: 'تيتة جمعية معايا', messageId: 5 })
        ];
      } }, null, AppContext.lang(), null);
      const mixed = fin.search('تيتة');
      want(mixed.indexOf('الإجمالي بالنوع') !== -1, 'the by-kind header missing:\n' + mixed);
      want(mixed.indexOf('الإجمالي:</b>') === -1, 'a cross-kind total still shows:\n' + mixed);
      want(mixed.indexOf('5,000 EGP') !== -1, 'the holds line (5,000) missing:\n' + mixed);
      want(mixed.indexOf('100 EGP') !== -1, 'the income line missing:\n' + mixed);
      want(mixed.indexOf('40 EGP') !== -1, 'the transport line missing:\n' + mixed);
      const single = fin.search('جمعية');
      want(single.indexOf('الإجمالي بالنوع') === -1 && single.indexOf('2,000 EGP') !== -1,
        'a single-kind search must keep one total:\n' + single);
    } },
  { kind: 'holds', name: 'كشف الحساب والسجل: تيتة عندها ٥٠٠٠ دلوقتي مش «مفيش»',
    check: function () {
      const rows = [
        new Transaction({ date: '2026-11-27', kind: 'hold_in', category: 'تيتة', amount: 3000,
                         note: 'لعبد الرحمن', messageId: 1 }),
        new Transaction({ date: '2026-11-27', kind: 'hold_in', category: 'تيتة', amount: 1000,
                         note: 'جمعية معايا', messageId: 2 }),
        new Transaction({ date: '2026-12-12', kind: 'hold_in', category: 'تيتة', amount: 1000,
                         note: 'جمعية', messageId: 3 })
      ];
      const fin = new FinanceService({ getAll: function () { return rows; } },
        null, AppContext.lang(), null);
      const st = String(fin.statementReport('تيتة'));
      want(st.indexOf('5,000 EGP') !== -1 && st.indexOf('أمانات معاك ليها') !== -1,
        'the holds balance line missing:\n' + st);
      want(st.indexOf('2026-11-27') !== -1 && st.indexOf('لعبد الرحمن') !== -1,
        'the hold rows with dates/reasons missing:\n' + st);
      const led = fin.holdsLedgerReport('تيتة');
      want(led.person === 'تيتة', 'person not resolved');
      want(led.text.indexOf('3 أمانات') !== -1 && led.text.indexOf('أقدمها') !== -1,
        'the count/since line missing:\n' + led.text);
      want(led.text.indexOf('جمعية') !== -1 && led.text.indexOf('2026-12-12') !== -1,
        'the reason and date missing from the ledger:\n' + led.text);
      // the AI context finally SEES the rows (date + person + amount + reason)
      const ctx = fin.compactContextForAi();
      want(ctx.indexOf('Holds ledger') !== -1 && ctx.indexOf('2026-11-27 تيتة +3,000 EGP (لعبد الرحمن)') !== -1,
        'the ledger not in the AI context:\n' + ctx);
      // an unknown name asks precisely with the list, never a coin toss
      const ask = fin.holdsLedgerReport('محمود');
      want(ask.person === null && ask.text.indexOf('محمود') !== -1, 'the ask card is off:\n' + ask.text);
    } },
  // 🤝 v71: the 14/12 incident itself, dry - the phantom «عبدالرحمن» return finds «تيتة»
  { kind: 'holds', name: 'حادثة ١٤/١٢: «رديت امانات عبدالرحمن ٣٠٠٠» بتوصل لصاحبة الأمانة مش للمستلم',
    check: function () {
      const rows = [
        new Transaction({ date: '2026-11-27', kind: 'hold_in', category: 'تيتة', amount: 3000,
                         note: 'لعبد الرحمن', messageId: 1 }),
        new Transaction({ date: '2026-11-27', kind: 'hold_in', category: 'تيتة', amount: 1000,
                         note: 'جمعية معايا', messageId: 2 }),
        new Transaction({ date: '2026-12-12', kind: 'hold_in', category: 'تيتة', amount: 1000,
                         note: 'جمعية', messageId: 3 })
      ];
      const g = guardHoldReturns(rows, [
        new Transaction({ date: '2026-12-14', kind: 'hold_out', category: 'عبدالرحمن',
                         amount: 3000, messageId: 4 })
      ]);
      want(!g.ask, 'the reroute must not ask:\n' + JSON.stringify(g.ask));
      want(g.rerouted.length === 1 && g.rerouted[0].to === 'تيتة' && g.rerouted[0].from === 'عبدالرحمن',
        'the reroute story is off: ' + JSON.stringify(g.rerouted));
      want(g.rows.length === 1 && g.rows[0].category === 'تيتة', 'the write must land on تيتة');
      want(g.rows[0].note === 'رد أمانة لعبد الرحمن', 'the story note is off: ' + g.rows[0].note);
      // the same gate through the save door: the card names the owner, the queue keeps only the «جمعية» money
      const saved = [];
      const fin = new FinanceService({
        add: function (t) { saved.push(t); },
        getAll: function () { return rows.concat(saved); }
      }, { getAll: function () { return {}; } }, AppContext.lang(), null);
      const card = fin.save([new Transaction({ date: '2026-12-14', kind: 'hold_out',
        category: 'عبدالرحمن', amount: 3000, messageId: 5 })]);
      want(saved.length === 1 && saved[0].category === 'تيتة', 'the write bypassed the gate');
      want(card.indexOf('تيتة') !== -1 && card.indexOf('2,000') !== -1,
        'the card must name the owner and the remaining 2,000:\n' + card);
      const led = holdsLedger(rows.concat(saved), 'تيتة');
      want((led.net.EGP || 0) === 2000, 'net=' + led.net.EGP);
      want(led.queues.EGP.every(function (h) { return h.note !== 'لعبد الرحمن'; }),
        'the لعبد الرحمن entry survived the reasoned return: ' + JSON.stringify(led.queues.EGP));
      want(led.queues.EGP.length === 2, 'queue=' + JSON.stringify(led.queues.EGP));
    } },
  // 🤝 v71: the ask paths - no open hold, two owners, not enough matched money
  { kind: 'holds', name: 'اللي مبيعندوش أمانة: سؤال مظبوط مش رقم وهمي في الدفتر',
    check: function () {
      let g = guardHoldReturns([
        new Transaction({ date: '2026-12-01', kind: 'hold_in', category: 'تيتة', amount: 1000, messageId: 1 })
      ], [new Transaction({ date: '2026-12-14', kind: 'hold_out', category: 'محمود', amount: 500, messageId: 2 })]);
      want(g.ask && g.ask.key === 'holdsReturnNoOpen' && g.rows.length === 0,
        'a name with nothing anywhere must ask and write nothing: ' + JSON.stringify(g.ask));
      g = guardHoldReturns([
        new Transaction({ date: '2026-12-01', kind: 'hold_in', category: 'حسن', amount: 500, note: 'لعبد الرحمن', messageId: 1 }),
        new Transaction({ date: '2026-12-02', kind: 'hold_in', category: 'سعاد', amount: 700, note: 'لعبد الرحمن', messageId: 2 })
      ], [new Transaction({ date: '2026-12-14', kind: 'hold_out', category: 'عبدالرحمن', amount: 300, messageId: 3 })]);
      want(g.ask && g.ask.key === 'holdsReturnAskWho',
        'two owners must ask WHO: ' + JSON.stringify(g.ask));
      g = guardHoldReturns([
        new Transaction({ date: '2026-12-01', kind: 'hold_in', category: 'تيتة', amount: 500, note: 'لعبد الرحمن', messageId: 1 })
      ], [new Transaction({ date: '2026-12-14', kind: 'hold_out', category: 'عبدالرحمن', amount: 1000, messageId: 2 })]);
      want(g.ask && g.ask.key === 'holdsReturnAskBig' && g.rows.length === 0,
        'above the matched money must ask, never a phantom: ' + JSON.stringify(g.ask));
      g = guardHoldReturns([
        new Transaction({ date: '2026-12-01', kind: 'hold_in', category: 'تيتة', amount: 1000, messageId: 1 })
      ], [new Transaction({ date: '2026-12-14', kind: 'hold_out', category: 'تيتة', amount: 5000, messageId: 2 })]);
      want(g.ask && g.ask.key === 'holdsAskBig',
        'the holder-but-too-big path (v70 wording) must stay: ' + JSON.stringify(g.ask));
    } },
  // 🔗 v71: «جمعية هي هي نفس جمعية معايا» - the link saves, the ledger folds, the unlink undoes
  { kind: 'holds', name: '«جمعية هي هي نفس جمعية معايا»: الربط بيتحفظ والسجل بيجمعهم في سطر',
    check: function () {
      try {
        // the incident sentence verbatim - the «هي هي» cluster must fold off the left side
        // (normBoardText spellings: «ة» becomes «ه», so «جمعية» arrives as «جمعيه»)
        let p = parseHoldsBoardReply('جمعية هي هي نفس جمعية معايا');
        want(p.action === 'link' && p.reasons[0] === 'جمعيه' && p.reasons[1] === 'جمعيه معايا',
          'the incident sentence did not parse: ' + JSON.stringify(p));
        p = parseHoldsBoardReply('امسح ربط جمعية');
        want(p.action === 'unlink', 'the unlink verb did not parse: ' + JSON.stringify(p));
        p = parseHoldsBoardReply('سلمتها ٥٠٠');
        want(p.action === 'gave', 'a movement must never become a link: ' + JSON.stringify(p));
        p = parseHoldsBoardReply('سابت عندي كمان ٣٠٠');
        want(p.action === 'took', 'a new hold must never become a link: ' + JSON.stringify(p));
        want(saveHoldReasonLink('جمعية معايا', 'جمعية'), 'the link did not save');
        want(canonHoldReason('جمعية معايا') === canonHoldReason('جمعية'), 'the canon did not fold');
        want(reasonOverlap('جمعية معايا', 'جمعية') && !reasonOverlap('جمعية', 'لعبد الرحمن') &&
             reasonOverlap('رد أمانة لعبد الرحمن', 'لعبد الرحمن'), 'reasonOverlap is off');
        // the folded ledger: ONE line carrying both dates
        const rows = [
          new Transaction({ date: '2026-11-27', kind: 'hold_in', category: 'تيتة', amount: 1000,
                           note: 'جمعية معايا', messageId: 1 }),
          new Transaction({ date: '2026-12-12', kind: 'hold_in', category: 'تيتة', amount: 1000,
                           note: 'جمعية', messageId: 2 })
        ];
        const lines = holdLedgerLines(rows, 'ar');
        want(lines.length === 1 && lines[0].indexOf('2,000') !== -1 &&
             lines[0].indexOf('11-27') !== -1 && lines[0].indexOf('12-12') !== -1,
          'the folded line is off:\n' + lines.join('\n'));
        const fin = new FinanceService({ getAll: function () { return rows; } },
          null, AppContext.lang(), null);
        const ctx = fin.compactContextForAi();
        want(ctx.indexOf('Linked hold reasons') !== -1, 'the links not in the AI context:\n' + ctx);
        want(ctx.indexOf('1,000 11-27 + 1,000 12-12') !== -1,
          'the grouped context line is off:\n' + ctx);
        // a note-less hold never folds (and two of them in one message never collide)
        const two = rows.concat([
          new Transaction({ date: '2026-12-14', kind: 'hold_in', category: 'حسن', amount: 500, messageId: 3 }),
          new Transaction({ date: '2026-12-14', kind: 'hold_in', category: 'حسن', amount: 300, messageId: 3 })
        ]);
        const ctx2 = new FinanceService({ getAll: function () { return two; } },
          null, AppContext.lang(), null).compactContextForAi();
        // name-agnostic on purpose: canonicalPerson may map the name to its recorded
        // spelling on the real book («حسن» arrives as Hassan), and the sample must stay
        // green there too - the amounts are the collision story, not the spelling
        want(ctx2.indexOf('+500 EGP') !== -1 && ctx2.indexOf('+300 EGP') !== -1,
          'note-less rows must each keep their line:\n' + ctx2);
      } finally {
        removeHoldReasonLink('جمعية');   // never leak the link into the other samples
        __resetReasonLinksCache();
      }
    } }
];

// tiny assertion helper: throws with the detail, so the runner prints what went wrong
function want(cond, detail) {
  if (!cond) throw new Error(detail || 'expectation failed');
}
function arabicDigits(s) {
  return String(s).replace(/[0-9]/g, function (c) { return '٠١٢٣٤٥٦٧٨٩'[Number(c)]; });
}

// Runs every sample in dry-run and returns the tallies (used by /selftest and /doctor)
function runSelfTest() {
  const results = SELFTEST_SAMPLES.map(function (s) {
    try {
      s.check();
      return { name: s.name, ok: true, detail: '' };
    } catch (e) {
      return { name: s.name, ok: false, detail: String((e && e.message) || e).slice(0, 160) };
    }
  });
  const failed = results.filter(function (r) { return !r.ok; }).length;
  return { results: results, passed: results.length - failed, failed: failed, total: results.length };
}

function selfTestReport(r, lang) {
  let out = I18n.t('selftestTitle', lang) + '\n\n';
  r.results.forEach(function (x) {
    out += (x.ok ? '✅ ' : '❌ ') + TextUtils.esc(x.name) + '\n';
    if (!x.ok) out += '   ↳ ' + TextUtils.esc(x.detail) + '\n';
  });
  out += '\n' + (r.failed
    ? I18n.t('selftestFail', lang, { failed: r.failed, total: r.total })
    : I18n.t('selftestOk', lang, { n: r.total }));
  return out;
}

// /selftest · the report goes to the chat; the log keeps the names of the failures
function selfTestCommand(d, m) {
  const r = runSelfTest();
  d.telegram.send(m.chat.id, selfTestReport(r, d.lang.get()), { parse_mode: 'HTML' });
  const bad = r.results.filter(function (x) { return !x.ok; }).map(function (x) { return x.name; });
  d.log.info('SELFTEST', r.passed + '/' + r.total + ' green' + (bad.length ? ' | FAILED: ' + bad.join(' · ') : ''),
    { updateId: m.message_id, lang: d.lang.get() });
}
