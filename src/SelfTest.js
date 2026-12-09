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
