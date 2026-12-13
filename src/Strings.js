// ═══════════════ Bot strings ═══════════════
// Layer: Presentation · STR + MESSAGES + KEYBOARD + BUTTONS + I18n: everything the bot says
const STR = {
  income:       { ar: 'الدخل (مرتب + إضافي)', en: 'Income (salary + extra)' },
  expense:      { ar: 'صرف', en: 'Expenses' },
  net:          { ar: 'صافي', en: 'Net' },
  savingRate:   { ar: 'نسبة التوفير', en: 'Saving rate' },
  distribution: { ar: 'التوزيع', en: 'Breakdown' },
  otherCurLine: { ar: '💵 {cur} · دخل: {in} · صرف: {out} · صافي: {net}', en: '💵 {cur} · income: {in} · spent: {out} · net: {net}' },
  // 💼 v48: salary and the salary cycle
  salaryUsage:  { ar: '⚠️ الصيغة: <code>/salary المبلغ [التاريخ]</code>\nمثال: <code>/salary 8400</code> أو <code>/salary 8400 2026-11-28</code>\nالتسجيل بيقفل الدورة القديمة ويفتح واحدة جديدة من تاريخ القبض.', en: '⚠️ Usage: <code>/salary amount [date]</code>\nRecoding closes the old cycle and opens a new one from the pay date.' },
  cycleTitle:   { ar: '🔁 دورة المرتب · من {start} لحد {end}', en: '🔁 Salary cycle · {start} to {end}' },
  cycleNone:    { ar: 'مفيش دورة شغالة. سجّل المرتب: <code>/salary 8400</code>', en: 'No active cycle. Record your salary: <code>/salary 8400</code>' },
  // 📥 v48: bulk import
  importUsage:  { ar: '📥 <b>الاستيراد الجماعي</b>\nابعت الأمر وبعديه سطر لكل حركة بالتاريخ:\n<code>/import\n20/11 موبايل 3000\n25/11 استلفت من امي 500</code>\nكل سطر بيتسجل بتاريخه الحقيقي، والباقي بيفهمه الـ AI.', en: '📥 <b>Bulk import</b>\nOne movement per line with its date, right after the command.' },
  importTooMany:{ ar: '⚠️ الدفعة كبيرة ({n} سطر). قسّمها {max} سطر أو أقل لكل مرة.', en: '⚠️ Too many lines ({n}). Split into batches of {max} or fewer.' },
  importNothing:{ ar: 'مفهمتش أي حركة واضحة من الدفعة دي 🤔 جرّب صيغة أوضح (التاريخ الأول والباقي وصف الحركة).', en: 'Could not read any movement from this batch 🤔' },
  importHint:   { ar: '♻️ فيه غلط؟ Reply على الرسالة دي واكتب التصحيح، أو «امسح» لو عايز تلغي الدفعة كلها (الفلوس بترجع والأصل بيفضل في السجل)', en: '♻️ Wrong? Reply to this message with the fix, or "delete" to cancel the whole batch (money returns; the original stays in the log)' },
  // 📜 v52: WhatsApp history
  historyUsage: { ar: '📜 <b>هيستوري واتساب</b>\nلزّق المحادثة القديمة زي ما هي بعد الأمر، والبوت يفكها لوحده:\nميتا الواتساب بتتشال (مع أو من غير سنة)، هيدرات التاريخ «٣٠/١١» بتحدد اللي بعدها، و«امبارح» بيتحسب من تاريخ الرسالة:\n<code>/history\n[11:05 AM, 12/1/2026] SA7: ٣٠/١١\nمواصلات ٤٠ج\n٥٠ج اكل</code>\nأو ابعت اللزقة عادي من غير أي أمر: البوت يعرف إنها هستوري ويسجلها بنفس الطريقة.\nالحركات بتدخل الميزانية الحالية بتواريخها الحقيقية حتى لو الدورة شغالة، وأي حركة متسجلة قبل كده بتتتجاهل من غير تكرار.', en: '📜 <b>Chat history import</b>\nPaste the old conversation as-is after the command; WhatsApp metadata and date headers are understood automatically (year optional).\nOr just send the paste with no command: the bot recognises a chat log and imports it the same way.' },
  historyNothing: { ar: 'مفهمتش أي حركة من الهستوري ده 🤔 جرّب تخلي كل حركة في سطر وامامها تاريخ أو هيدر تاريخ.', en: 'Could not read any movement from this history 🤔' },
  historySaved:   { ar: 'الهستوري اتسجل: {n} حركة من {from} لحد {to}', en: 'History saved: {n} movements from {from} to {to}' },
  historyTopup:   { ar: 'باقي المرتب {v}ج اتجمع على مرتب الدورة الحالية · الدورة فاضلة مفتوحة والعداد اتحدّث لوحده', en: 'Salary remainder {v} added to the current cycle: no new cycle, the counter updated itself' },
  historySkipped: { ar: '⏭️ اتتجاهل {n} حركة متسجلة قبل كده (نفس اليوم والمبلغ والتصنيف):', en: '⏭️ Skipped {n} already-recorded movements (same day, amount and category):' },
  historyAllDup:  { ar: '👌 الدفعة دي كلها ({n} حركة) متسجلة قبل كده · مفيش أي تكرار اتكتب في الشيت', en: '👌 All {n} movements in this batch are already recorded; nothing was duplicated' },
  cycleHealthTitle: { ar: 'صحة الدورة', en: 'Cycle health' },
  cycleBurnLine: { ar: '🔥 معدلك {burn}ج/يوم · السماح {allow}ج/يوم {icon} · الباقي {left}ج', en: '🔥 Burning {burn}/day · allowance {allow}/day {icon} · {left} left' },
  cycleProjLine: { ar: '🎯 المتوقع آخر الدورة: {v}ج {icon}', en: '🎯 Projected cycle end: {v} {icon}' },
  csvSaved:     { ar: '📄 اتقرا ملف CSV: {n} صف اتسجل', en: '📄 CSV read: {n} rows saved' },
  csvSkipped:   { ar: '⚠️ {n} صف اتجاهل (بيانات ناقصة أو مبلغ غلط)', en: '⚠️ {n} rows skipped (bad data)' },
  noData:       { ar: 'مفيش حاجة مسجلة 🤷', en: 'Nothing recorded yet 🤷' },
  today:        { ar: 'النهارده', en: 'Today' },
  last7:        { ar: 'آخر ٧ أيام', en: 'Last 7 days' },
  thisMonth:    { ar: 'الشهر الحالي', en: 'Current month' },
  lastMonths:   { ar: 'آخر {n} شهور', en: 'Last {n} months' },
  topItems:     { ar: 'أعلى البنود استهلاكاً الشهر ده', en: 'Top spending this month' },
  noExpenses:   { ar: 'مفيش مصاريف مسجلة الشهر ده 🤷', en: 'No expenses this month 🤷' },
  noBudgets:    { ar: 'مفيش ميزانيات. حط صفوف في تاب Budgets: التصنيف | الحد الشهري', en: 'No budgets. Add rows in Budgets tab: Category | Monthly limit' },
  budgetFor:    { ar: 'ميزانية', en: 'Budget for' },
  of:           { ar: 'من', en: 'of' },
  overBudget:   { ar: 'عدّيت الميزانية! صرفت', en: 'Over budget! Spent' },
  nearBudget:   { ar: 'وصلت', en: 'Reached' },
  ofBudget:     { ar: 'من ميزانية', en: 'of budget' },
  searchUsage:  { ar: 'اكتب كلمة للبحث، مثال: /search موبايل', en: 'Type a word to search, e.g. /search phone' },
  searchResults:{ ar: 'نتائج البحث', en: 'Search results' },
  noResults:    { ar: 'مفيش أي نتائج بكلمة', en: 'No results for' },
  total:        { ar: 'الإجمالي', en: 'Total' },
  last5:        { ar: 'آخر ٥ حركات', en: 'Last 5 transactions' },
  noNote:       { ar: 'بدون ملاحظة', en: 'no note' },
  savedOne:     { ar: 'اتسجلت', en: 'Saved' },
  savedMany:    { ar: 'اتسجلت {n} حركات', en: '{n} transactions saved' },
  nothingToUndo:{ ar: 'مفيش حاجة ألغيها', en: 'Nothing to undo' },
  undone:       { ar: 'ألغيت آخر حركة والفلوس رجعت', en: 'Cancelled the last movement; money is back' },
  unknownCmd:   { ar: 'ميعرفنيش الأمر ده 🤔 جرّب /help', en: 'Unknown command 🤔 try /help' },
  unsupported:  { ar: 'ابعتلي كتابة أو صوت أو صورة فاتورة 🙏', en: 'Send me text, voice, or a receipt photo 🙏' },
  aiBusyQueued: { ar: '⏳ سيرفرات الذكاء الاصطناعي عليها ضغط دلوقتي، مش محتاج تعمل أي حاجة، هحاول تلقائياً وأبلغك أول ما تنجح (لحد ١٢ ساعة).', en: '⏳ AI servers are busy right now; no action needed, I\'ll keep retrying and will confirm once it goes through (up to 12 hours).' },
  retryTimeout: { ar: '⏱️ سبت المحاولة بعد ١٢ ساعة والسيرفرات لسه مشغولة، ابعت الرسالة تاني في وقت تاني.', en: '⏱️ Gave up after 12 hours; servers still busy. Please resend later.' },
  dupSkipped:   { ar: 'الرسالة دي كانت اتسجلت خلاص، مش هتتكرر في الشيت 👌', en: 'Already saved before; it will never be saved twice 👌' },
  // 💳 debts
  kIncome:      { ar: 'دخل', en: 'income' },
  kExpense:     { ar: 'صرف', en: 'expense' },
  kLoanIn:      { ar: 'استلاف (لازم يُرَد)', en: 'borrowed (must repay)' },
  kRepayOut:    { ar: 'سداد دين', en: 'debt repayment' },
  kLoanOut:     { ar: 'سلفة (ليك عنده)', en: 'lent out' },
  kRepayIn:     { ar: 'استرداد سلفة', en: 'loan repaid to you' },
  owedTitle:    { ar: '🟠 اللي عليا (لازم أرد):', en: '🟠 What I owe:' },
  dueTitle:     { ar: '🔵 اللي ليا (عندهم لي):', en: '🔵 Owed to me:' },
  noDebts:      { ar: 'مفيش ديون مسجلة 🎉', en: 'No debts recorded 🎉' },
  settledMark:  { ar: '✅ سُدّدت بالكامل', en: '✅ fully settled' },
  netOwedMore:  { ar: '⚖️ عليك ديون أكتر من اللي ليك بـ', en: '⚖️ You owe more than you\'re owed by' },
  netDueMore:   { ar: '⚖️ ليك أكتر من اللي عليك بـ', en: '⚖️ You\'re owed more than you owe by' },
  netBalanced:  { ar: '⚖️ مركزك من الديون متوازن', en: '⚖️ Debt position balanced' },
  debtsPeriod:  { ar: 'حركة الديون في الفترة:', en: 'Debt movement in period:' },
  debtsFull:    { ar: '📋 الدفتر الكامل: /debts', en: '📋 Full debt book: /debts' },
  borrowed:     { ar: 'استلفت', en: 'Borrowed' },
  repaid:       { ar: 'سددت', en: 'Repaid' },
  lent:         { ar: 'سلّفت', en: 'Lent' },
  collected:    { ar: 'استردت', en: 'Collected' },
  greetingReply: { ar: 'العفو 🙌 ابعت أي مصروف أو سؤال وأنا معاك', en: 'Anytime 🙌 Send me any expense or question' },
  fallbackReply:  { ar: 'مش متأكد قصدك 🤔 ابعت المصروف مباشرة أو جرب /help', en: 'Not sure I got that 🤔 send the expense directly or try /help' },
  // 🧪 v53: the self-test report
  selftestTitle: { ar: '🧪 <b>Self-Test</b> · عينات الانحدار (dry-run: مفيش كتابة ولا AI)', en: '🧪 <b>Self-Test</b> · regression samples (dry-run: no writes, no AI)' },
  selftestOk:    { ar: '✅ كل العينات خضرا ({n}) · فك التواريخ والعقل المحلي والقواعد زي ما المفروض', en: '✅ All samples green ({n}) · date resolving, local brain and rules behave as specified' },
  selftestFail:  { ar: '❌ {failed} عينة وقعت من {total} · اللي فوق بيقول مين وليه · صلّح قبل أي deploy', en: '❌ {failed} of {total} samples failed · the lines above say which and why · fix before deploying' },
  // 📄📊 v54: the statement, the month review, the search modes
  statementUsage: { ar: '📄 اكتب الاسم بعد الأمر: <code>/statement فلان</code>', en: '📄 Usage: <code>/statement name</code>' },
  statementNone:  { ar: 'مفيش أي حركة ديون أو أمانات مع «{name}»', en: 'No debt or hold movements with "{name}"' },
  statementTitle: { ar: 'كشف حساب: {name} (آخر 15 حركة)', en: 'Account statement: {name} (last 15)' },
  statementOwe:   { ar: 'اللي عليا: {v}', en: 'I owe: {v}' },
  statementDue:   { ar: 'اللي ليا: {v}', en: 'Owed to me: {v}' },
  statementAgeOwe:{ ar: 'أقدم جزء غير مسدد عمرو {d} يوم', en: 'the oldest unreturned portion is {d} days old' },
  statementAgeDue:{ ar: 'أقدم جزء محصلش عمرو {d} يوم', en: 'the oldest uncollected portion is {d} days old' },
  statementHint:  { ar: '♻️ أي حركة تعدّل بالريبلاي زي أي حركة تانية', en: '♻️ every movement is reply-editable like any other' },
  reportTitle:    { ar: 'مرور الشهر: {cur} مقابل {prev}', en: 'Month review: {cur} vs {prev}' },
  reportTotals:   { ar: 'صرف الشهر اللي فات: {a} · الشهر ده: {b}', en: 'Last month spent: {a} · this month: {b}' },
  reportDelta:    { ar: 'التغير: {pct}%', en: 'change: {pct}%' },
  reportBurn:     { ar: 'معدلك {v}ج/يوم (من {d} يوم)', en: 'burning {v}/day (over {d} days)' },
  reportByCat:    { ar: 'تصنيف-تصنيف (الشهر ده ← اللي فات)', en: 'by category (this month ← last)' },
  reportTop:      { ar: 'أعلى 5 بنود الشهر ده', en: 'top 5 items this month' },
  // 🎛️ v54: feature flags
  featuresTitle:  { ar: '🎛️ <b>الفيتشرات</b> · اللي شغال واللي مقفول', en: '🎛️ <b>Features</b> · what runs and what is off' },
  featuresUsage:  { ar: '🎛️ <b>التحكم في الفيتشرات</b>\nالقايمة: <code>/features</code>\nتشغيل/إيقاف: <code>/features anomaly_alert off</code> (on للتشغيل)', en: '🎛️ <b>Feature flags</b>\nList: <code>/features</code>\nToggle: <code>/features anomaly_alert off</code> (on to enable)' },
  featuresCore:   { ar: '🔒 {label} · أساس البوت، ميتقفلش', en: '🔒 {label} · core, always on' },
  featuresSoon:   { ar: '⏳ {label} · لسه ما اتبنى', en: '⏳ {label} · not built yet' },
  featuresSet:    { ar: '🎛️ {label} بقى {state}', en: '🎛️ {label} is now {state}' },
  featuresOn:     { ar: 'شغال ✅', en: 'on ✅' },
  featuresOff:    { ar: 'مقفول ⛔', en: 'off ⛔' },
  featureOff:     { ar: '⛔ الفيتشر ده مقفول · شغله من <code>/features</code>', en: '⛔ this feature is off · enable it from <code>/features</code>' },
  anomalyLine:    { ar: '🚨 صرف النهارده {v}ج أعلى بكتير من معدلك ({avg}ج/يوم في آخر أسبوعين)', en: '🚨 today\'s spending {v} is far above your average ({avg}/day over the last two weeks)' },
  // 🕯️ v61: the monthly close · the seal of the official numbers
  closeNone:       { ar: '🕯️ مفيش شهر متقفل لسه. جرّب <code>/close</code> للشهر الحالي أو <code>/close 2026-11</code>.', en: '🕯️ no month is closed yet.' },
  closeListTitle:  { ar: '🕯️ <b>الشهور المتقفلة</b> · آخر ختم لكل شهر', en: '🕯️ <b>Closed months</b> · latest seal each' },
  closeListLine:   { ar: '• {m} · {icon} {sign}{net} ج · توفير {save} · ختم #{n}', en: '• {m} · {icon} {sign}{net} · saving {save} · seal #{n}' },
  closeEmpty:      { ar: '📭 {m} مفيش فيه أي حركة مسجلة · مفيش حاجة تتقفل.', en: '📭 {m} has no recorded movement · nothing to close.' },
  closeDone:       { ar: '🕯️ <b>قفل {m}</b> · الختم #1\n\n🟢 الدخل: {income} ج\n🔴 الصرف: {spend} ج\n💳 صافي الديون: {debt} ج\n{netIcon} <b>الصافي: {sign}{net} ج</b>\n🏦 التوفير: {save}\n📋 {rows} حركة · {top}\n\n💡 أي حركة تتسجل بعد كده بتاريخ جوه الشهر ده؟ اقفل تاني وشوف الفرق بعينك.', en: '🕯️ <b>{m} closed</b> · seal #1\n\n🟢 income: {income}\n🔴 spending: {spend}\n💳 debt cash: {debt}\n{netIcon} <b>net: {sign}{net}</b>\n🏦 saving: {save}\n📋 {rows} movements · {top}' },
  closeAgain:      { ar: '🕯️ <b>إعادة قفل {m}</b> · الختم الجديد #{n} (القديم محفوظ زي ما هو)\n\n{diff}\n\n💡 كل الختوم محفوظة في تاب Snapshots · التاريخ بيتكتب، مش بيتعدل.', en: '🕯️ <b>{m} re-closed</b> · new seal #{n} (the old ones stay)\n\n{diff}' },
  closeNoChange:   { ar: '✅ الأرقام زي ما اتنشرت في الختم اللي فات · مفيش أي تغيير.', en: '✅ the numbers match the previous seal · nothing changed.' },
  closeDiffLine:   { ar: '{icon} {label}: {old} ← {new} ({delta})', en: '{icon} {label}: {old} → {new} ({delta})' },
  closeFIncome:    { ar: 'الدخل', en: 'income' },
  closeFSpend:     { ar: 'الصرف', en: 'spending' },
  closeFDebt:      { ar: 'صافي الديون', en: 'debt cash' },
  closeFNet:       { ar: 'الصافي', en: 'net' },
  closeFSave:      { ar: 'التوفير', en: 'saving' },
  closeFRows:      { ar: 'عدد الحركات', en: 'movements' },
  // 🧪 v62: the simulation (/whatif) · hypothetical numbers, nothing is written
  whatifUsage:    { ar: '🧪 <b>المحاكاة</b> · أرقام افتراضية، مفيش حاجة بتتكتب\n\n<code>/whatif +2000</code> أو <code>/whatif -500</code> · صدمة فلوس على العداد\n<code>/whatif salary 30000</code> · مرتب الدورة الجاية (الخطة والمظاريف)\n<code>/whatif day 300</code> · لو السماح اليومي بقى 300\n<code>/whatif اشتريت موبايل ب 5000</code> · اكتبها بالعادي والبوت يحاكيها', en: '🧪 <b>What-if</b> · hypothetical numbers, nothing is written\n\n<code>/whatif +2000</code> / <code>/whatif -500</code> · a cash shock\n<code>/whatif salary 30000</code> · next cycle\'s salary\n<code>/whatif day 300</code> · a chosen daily allowance\n<code>/whatif bought a phone for 5000</code> · say it in plain words' },
  whatifNoCycle:  { ar: '✈️ مفيش دورة شغالة · سجّل المرتب الأول: <code>/salary 8400</code>', en: '✈️ no active cycle · record the salary first: <code>/salary 8400</code>' },
  whatifReality:  { ar: '📍 الواقع دلوقتي: باقي <b>{left}</b> ج · سماح {allow} ج/يوم · حرق {burn} ج/يوم · فاضل {n} يوم', en: '📍 reality now: <b>{left}</b> left · allowance {allow}/day · burn {burn}/day · {n} days left' },
  whatifCash:     { ar: '💥 لو {sign}{v} ج:\nالباقي: <b>{left}</b> ج (كان {old})\nالسماح اليومي: {allow} ج (كان {oldAllow})\n{zero}\nنهاية الدورة المتوقعة: <b>{proj}</b> ج {icon}', en: '💥 if {sign}{v}:\nleft: <b>{left}</b> (was {old})\ndaily allowance: {allow} (was {oldAllow})\n{zero}\nprojected cycle end: <b>{proj}</b> {icon}' },
  whatifZero:     { ar: '⏳ بمعدل الحرق الحالي الفلوس تخلص بعد {d} يوم', en: '⏳ at the current burn the money lasts {d} more days' },
  // 🆕 v65: the free-text simulation · the heard rows + honest notes
  whatifHeard:    { ar: '🧪 فهمت من كلامك:\n{rows}\n<code>محاكاة بس · مفيش حاجة اتسجلت</code>', en: '🧪 understood from your words:\n{rows}\n<code>a simulation only · nothing is recorded</code>' },
  whatifForeign:  { ar: '💱 {n} حركة بعملة تانية برة عدّاد الجنيه', en: '💱 {n} row(s) in another currency stay outside the EGP counter' },
  whatifOutside:  { ar: 'ℹ️ الأثر الصافي على عدّاد الجنيه: صفر · دي فلوس برة العدّاد بالتصميم (زي القرض وسداد مشترياته)', en: 'ℹ️ net effect on the EGP counter: zero · outside the counter by design (loans and what they buy)' },
  whatifSalary:   { ar: '💼 لو المرتب بقى <b>{v}</b> ج في الدورة الجاية:\n\n{plan}\n\nوالمظاريف بنظامك (35/5/20/20/10/10):\n{env}\n{debt}', en: '💼 if the salary became <b>{v}</b> next cycle:\n\n{plan}\n\nand the envelopes (your system):\n{env}\n{debt}' },
  whatifDebtLine: { ar: '\n💳 الديون بتخلص بعد {m} شهر بالسداد المخطط', en: '\n💳 debts clear in {m} months at the planned payoff' },
  whatifDay:      { ar: '📅 لو السماح اليومي بقى <b>{rate}</b> ج:\nالفلوس تكفي <b>{d}</b> يوم (لحد {until}) · الدورة فاضلها {n} يوم {icon}', en: '📅 at <b>{rate}</b>/day the money lasts <b>{d}</b> days (until {until}) · the cycle has {n} days left {icon}' },
  // 📅 v66: the monthly commitments (/install) · the schedule board, the set/close replies
  installUsage:  { ar: '📅 <b>الأقساط والالتزامات</b>\n\n<code>/install لابتوب 1500 8</code> · 1,500 ج في الشهر × 8 (إجمالي 12,000)\n<code>/install انترنت 550</code> · التزام شهري من غير نهاية\n<code>/install موبايل 1000 6 5</code> · آخر رقم = يوم القسط كل شهر (1-28)\n<code>/install</code> · اللوحة: كل المتبقي وأقرب قسط\n\nنفس الاسم تاني = تعديل · <code>/uninstall لابتوب</code> لما يخلص\nالدفع يتسجل زي أي صرف عادي («دفعت قسط اللابتوب») واللوحة تعرف بنفسها', en: '📅 <b>Installments & commitments</b>\n\n<code>/install laptop 1500 8</code> · 1,500/month x 8 (total 12,000)\n<code>/install internet 550</code> · open-ended monthly commitment\n<code>/install phone 1000 6 5</code> · the last number = the monthly due day (1-28)\n<code>/install</code> · the board: everything open and the nearest due\n\nSame name again = edit · <code>/uninstall laptop</code> when it is done\nPay it like any expense ("paid the laptop installment") and the board knows' },
  installTitle:  { ar: 'الأقساط والالتزامات · المتبقي على الأبواب', en: 'Installments & commitments · what is still open' },
  installEmpty:  { ar: 'مفيش التزامات مسجلة · زوّد واحد:\n<code>/install لابتوب 1500 8</code>', en: 'No commitments yet · add one:\n<code>/install laptop 1500 8</code>' },
  installLineFinite: { ar: '• <b>{name}</b>: {m} ج/شهر · فاضل {left} من {n} (باقي {total} ج)\n    الجاي {due} · {paid}{bell}', en: '• <b>{name}</b>: {m}/month · {left} of {n} left ({total} remaining)\n    next {due} · {paid}{bell}' },
  installLineOpen: { ar: '• <b>{name}</b>: {m} ج/شهر · كل شهر من غير نهاية\n    الجاي {due} · {paid}{bell}', en: '• <b>{name}</b>: {m}/month · every month, no end\n    next {due} · {paid}{bell}' },
  installDoneLine: { ar: 'خلصت أقساطه ({m} ج/شهر كانت)', en: 'all its installments are done (was {m}/month)' },
  installDoneHint: { ar: 'قفّله عشان يطلع من المحصلة: <code>/uninstall {name}</code>', en: 'close it to drop it from the total: <code>/uninstall {name}</code>' },
  installTotal:  { ar: 'المحصلة الشهرية: <b>{m}</b> ج · المتبقي على المحدد: <b>{left}</b> ج', en: 'monthly total: <b>{m}</b> · remaining on finite ones: <b>{left}</b>' },
  installDueLine: { ar: 'الجاي {due} ({d})', en: 'next {due} ({d})' },
  installDueDays: { ar: 'باقي {d} يوم', en: '{d} days' },
  installDueToday: { ar: 'النهارده', en: 'today' },
  installPaid:   { ar: '✅ اتسدد الشهر ده', en: '✅ paid this month' },
  installDue:    { ar: '⏳ لسه', en: '⏳ not yet' },
  installSet:    { ar: '📅 <b>التزام اتسجل</b>: <b>{name}</b>\n{m} ج/شهر{months} · كل شهر يوم {day}\nأول قسط: <b>{first}</b>{replaced}', en: '📅 <b>Commitment recorded</b>: <b>{name}</b>\n{m}/month{months} · every month on day {day}\nfirst due: <b>{first}</b>{replaced}' },
  installMonthsNote: { ar: ' × {n} شهور (إجمالي {v} ج)', en: ' x {n} months (total {v})' },
  installReplacedNote: { ar: '\n♻️ فيه التزام قديم بنفس الاسم · القيمة الجديدة هي اللي شغالة، والقديم لسه في السجل', en: '\n♻️ an old commitment with the same name exists · the new values are live, the old stays in the log' },
  uninstallDone: { ar: '✅ <b>قفلنا «{name}»</b>\n{line}', en: '✅ <b>closed «{name}»</b>\n{line}' },
  uninstallClosedFinite: { ar: 'كنا بنحسبها {m} ج/شهر · المتبقي وقت القفل كان {total} ج', en: 'it was {m}/month · the remaining at close was {total}' },
  uninstallClosedOpen: { ar: 'كنا بنحسبها {m} ج كل شهر من غير نهاية', en: 'it was {m} every month, open-ended' },
  uninstallMissing: { ar: '⚠️ مفيش التزام مفتوح اسمه «{name}»\n{list}', en: '⚠️ no open commitment named «{name}»\n{list}' },
  uninstallNoList: { ar: '• (مفيش التزامات مفتوحة أصلاً)', en: '• (no open commitments at all)' },
  // 🕌 v62: the zakat calculator (/zakat) · sheet numbers + the owner's inputs
  zakatUsage:     { ar: '🕌 <b>حاسبة الزكاة</b>\n<code>/zakat سعر 4200</code> · سعر جرام الدهب\n<code>/zakat دهب 50</code> · الجرامات اللي معاك\n<code>/zakat أصول 12000</code> · أصول تانية زايدة (عروض تجارة)\n<code>/zakat كاش 8000</code> · تتجاهل حساب الشيت للنقدية\n<code>/zakat</code> · النتيجة · <code>/zakat reset</code> · تصفير المدخلات', en: '🕌 <b>Zakat calculator</b>\n<code>/zakat price 4200</code> · gram price · <code>/zakat gold 50</code> · grams\n<code>/zakat assets 12000</code> · other zakatable assets · <code>/zakat cash 8000</code> · override the sheet cash\n<code>/zakat</code> · the result · <code>/zakat reset</code>' },
  zakatNeedPrice: { ar: '🕌 محتاجين سعر جرام الدهب الأول: <code>/zakat سعر 4200</code>', en: '🕌 the gold gram price is needed first: <code>/zakat price 4200</code>' },
  zakatSet:       { ar: '✅ اتسجل · هات النتيجة بـ <code>/zakat</code>', en: '✅ saved · get the result with <code>/zakat</code>' },
  zakatReset:     { ar: '🧹 المدخلات اتصفّرت · ابدأ من أول ختم: <code>/zakat سعر 4200</code>', en: '🧹 inputs cleared · start over: <code>/zakat price 4200</code>' },
  zakatReport:    { ar: '🕌 <b>حاسبة الزكاة</b>\n\n💵 النقدية{cashSrc}: <b>{cash}</b> ج\n🥇 الدهب: {gold} جرام × {price} = <b>{goldVal}</b> ج\n📦 أصول تانية: <b>{assets}</b> ج\n🔵 ليك (سلف عند الناس): <b>{due}</b> ج\n🟠 عليك (ديون): <b>{owed}</b> ج\n\n🧮 الوعاء الزكوي: <b>{base}</b> ج\n⚖️ النصاب (85 جرام × {price}): <b>{nisab}</b> ج\n{verdict}\n\n💡 تقدير محاسبي مش فتوى · لو الوعاء وصل النصاب وحال عليه الحول، الزكاة ربع العشر.', en: '🕌 <b>Zakat calculator</b>\n\n💵 cash{cashSrc}: <b>{cash}</b>\n🥇 gold: {gold} g × {price} = <b>{goldVal}</b>\n📦 other assets: <b>{assets}</b>\n🔵 owed to you: <b>{due}</b>\n🟠 you owe: <b>{owed}</b>\n\n🧮 zakatable base: <b>{base}</b>\n⚖️ nisab (85 g × {price}): <b>{nisab}</b>\n{verdict}\n\n💡 an accounting estimate, not a fatwa.' },
  zakatDue:       { ar: '🕌 الزكاة الواجبة: <b>{v}</b> ج (2.5%)', en: '🕌 zakat due: <b>{v}</b> (2.5%)' },
  zakatUnder:     { ar: '🕊️ لسه تحت النصاب بـ {v} ج · مفيش زكاة دلوقتي', en: '🕊️ still under the nisab by {v} · no zakat due yet' },
  // 🧮 v60: the hybrid budget · Zero-Based + Pay Yourself First + Envelopes + Avalanche
  hybridTitle:       { ar: '🧮 <b>الميزانية الهجينة</b> · {window}', en: '🧮 <b>Hybrid budget</b> · {window}' },
  hybridWindowCycle: { ar: 'دورة {start} ← {end}', en: 'cycle {start} to {end}' },
  hybridWindowMonth: { ar: 'الشهر الحالي {m}', en: 'current month {m}' },
  hybridIncome:      { ar: '💵 الدخل: {v}ج · كل جنيه له وظيفة', en: '💵 Income: {v} · every pound has a job' },
  hybridPyf:         { ar: '🛡️ <b>ادفع لنفسك الأول</b> · {pct}% = {v}ج', en: '🛡️ <b>Pay yourself first</b> · {pct}% = {v}' },
  hybridLive:        { ar: '🧾 <b>للعيش</b> · {pct}% = {v}ج', en: '🧾 <b>For living</b> · {pct}% = {v}' },
  hybridTarget:      { ar: '• {label} {pct}%: {v}ج', en: '• {label} {pct}%: {v}' },
  hybridSpent:       { ar: '• {label} {pct}%: {alloc}ج → {verb} {actual}ج ({used}){mark}', en: '• {label} {pct}%: {alloc} → {verb} {actual} ({used}){mark}' },
  hybridNoAlloc:     { ar: 'بدون مخصص', en: 'no envelope' },
  hybridVerbSpent:   { ar: 'صرفت', en: 'spent' },
  hybridVerbRepaid:  { ar: 'سددت', en: 'repaid' },
  hybridSavedNote:   { ar: '✋ اتحجز فعلياً من المخصصات: {actual}ج من أصل {target}ج', en: '✋ Actually set aside: {actual} of {target}' },
  hybridAvaTitle:    { ar: '⚔️ <b>الانهيار الجليدي</b> · الأغلى تكلفة أولاً:', en: '⚔️ <b>Debt avalanche</b> · costliest first:' },
  hybridAvaLine:     { ar: '{i}. {name} · {rate}%/شهر · باقي {bal}ج{first}', en: '{i}. {name} · {rate}%/month · {bal} left{first}' },
  hybridAvaZero:     { ar: '{i}. {name} · بدون تكلفة · باقي {bal}ج', en: '{i}. {name} · no cost · {bal} left' },
  hybridAvaFirst:    { ar: 'ابدأ بيه', en: ' start here' },
  hybridAvaHint:     { ar: 'حدد تكلفة الديون (الفائدة الشهرية ٪) بـ <code>/budget rate الاسم 10</code> والسداد الزيادة يبدأ بالأغلى', en: 'Set each debt\'s cost (monthly %) with <code>/budget rate name 10</code>; extra payments attack the costliest first' },
  hybridReality:     { ar: '💰 فاضل معاك في العداد فعلاً: {v}ج', en: '💰 Actually left on the counter: {v}' },
  hybridHint:        { ar: '💡 النسب: <code>/budget 35 5 20 20 10 10</code> · الافتراضي: <code>/budget reset</code> · تكلفة دين: <code>/budget rate الاسم 10</code>', en: '💡 Ratios: <code>/budget 35 5 20 20 10 10</code> · default: <code>/budget reset</code> · debt cost: <code>/budget rate name 10</code>' },
  hybridNoIncome:    { ar: '💵 مفيش دخل يتوزع لسه في الفترة دي · سجّل المرتب <code>/salary 8400</code> أو أي دخل، وكل جنيه هياخد وظيفته', en: '💵 No income to allocate yet · record your salary <code>/salary 8400</code> and every pound gets a job' },
  hybridSet:         { ar: '✅ نسب الميزانية اتعدلت: {pcts} · شوف التوزيع: /budget', en: '✅ Ratios updated: {pcts} · see /budget' },
  hybridBad:         { ar: '⚠️ اكتب 6 نسب مجموعها 100 بالظبط (تقدر تخلي واحدة صفر)، بنفس ترتيب الجدول: احتياجات · رفاهية · ديون · طوارئ · أهداف · ثروة\nمثال: <code>/budget 35 5 20 20 10 10</code>', en: '⚠️ Give 6 percentages (zeros allowed) summing to exactly 100, in the table order: needs · luxury · debt · emergency · goals · wealth' },
  hybridReset:       { ar: '↩️ النسب رجعت للجدول الافتراضي: 35 5 20 20 10 10', en: '↩️ Ratios back to the default table: 35 5 20 20 10 10' },
  hybridRateSet:     { ar: '⚔️ تكلفة «{name}» بقت {v}% شهرياً · السداد الزيادة يبدأ بالأغلى · الترتيب الكامل: /budget', en: '⚔️ «{name}» now costs {v}% monthly · extra payments attack the costliest · full order: /budget' },
  hybridRateClear:   { ar: '⚔️ تكلفة «{name}» اتشالت من الدفتر', en: '⚔️ «{name}»\'s cost was removed' },
  hybridRateUsage:   { ar: '⚠️ الصيغة: <code>/budget rate الاسم 10</code> (الفائدة الشهرية ٪) · للمسح: <code>/budget rate الاسم off</code>', en: '⚠️ Usage: <code>/budget rate name 10</code> (monthly %) · to clear: <code>/budget rate name off</code>' },
  hybridCatsNote:    { ar: '🗂️ <b>ميزانيات التصنيفات</b> (تاب Budgets) · شغالة في ردود الحفظ زي ما هي:', en: '🗂️ <b>Per-category caps</b> (Budgets tab) · still enforced on every save:' },
  debtsAvaHint:      { ar: 'ترتيب السداد بالأغلى تكلفة: /budget', en: 'the costliest-first payoff order: /budget' },
  digestHybrid:      { ar: '🧮 الميزانية: {parts}', en: '🧮 Budget: {parts}' },
  // 📅 v66: the commitments line in the nightly digest · the monthly burden + the nearest due
  digestInstall:     { ar: '📅 التزامات شهرية: <b>{m}</b> ج في {n} التزام · أقرب قسط: {name} {due} ({d}){bell}', en: '📅 Monthly commitments: <b>{m}</b> across {n} · nearest due: {name} {due} ({d}){bell}' },
  debtCmdUsage: { ar: '⚠️ الصيغة: {cmd} <الاسم> <المبلغ> [التاريخ YYYY-MM-DD]\nمثال: <code>{cmd} صاحبي 200 2026-08-28</code>', en: '⚠️ Usage: {cmd} <name> <amount> [date YYYY-MM-DD]\nExample: <code>{cmd} John 200 2026-08-28</code>' },
  kLoanOutOff: { ar: 'سلفة قديمة (فلوس خارج التتبع)', en: 'off-book loan (old untracked cash)' },
  kLoanInOff:  { ar: 'دين قديم (من قبل التتبع)', en: 'off-book debt (pre-tracking)' },
  // ❌ v51: cancellation instead of deletion · both rows (the act and its cancellation) stay in the sheet
  kVoid:       { ar: 'إلغاء', en: 'cancellation' },
  // 🤝✋ holds and earmarks (v47)
  kHoldIn:      { ar: 'أمانة معايا (مش بتاعتي)', en: 'holding (not his money)' },
  kHoldOut:     { ar: 'سلمت أمانة', en: 'handed back' },
  kEarmark:     { ar: 'مخصص لغرض', en: 'earmarked' },
  kEarmarkOut:  { ar: 'فك تخصيص', en: 'earmark released' },
  holdsTitle:   { ar: '🤝 أمانات (فلوس معايا مش بتاعتي):', en: '🤝 Holding for others:' },
  marksTitle:   { ar: '✋ مخصصات (فلوسي محجوزة لغرض):', en: '✋ Earmarked (mine, reserved):' },
  holdsNone:    { ar: 'مفيش أمانات ولا مخصصات مسجلة 🎉', en: 'No holds or earmarks 🎉' },
  asideCmdUsage:{ ar: '⚠️ الصيغة: {cmd} <الغرض> <المبلغ>\nمثال: <code>{cmd} موبايل 1000</code>', en: '⚠️ Usage: {cmd} <purpose> <amount>\nExample: <code>{cmd} phone 1000</code>' },
  // 💰 v49: funding · the source of every expense
  spendUsage:   { ar: '⚠️ الصيغة: <code>/spend <الغرض> <المبلغ> [التاريخ]</code>\nمثال: <code>/spend موبايل 3000</code>\nالمبلغ بيطلع من مظروف المخصص مش من عداد المرتب، والغرض لازم يكون ليه مخصص (/aside).', en: '⚠️ Usage: <code>/spend <purpose> <amount> [date]</code>\nThe amount leaves the earmark envelope, not the salary counter.' },
  spendNoEnvelope: { ar: '🤔 مفيش مخصص اسمه «{purpose}».\nالمخصصات اللي عندك:\n{list}\n\nاعمل واحد: <code>/aside {purpose} المبلغ</code>\nولا عايز مخصص؟ ابعت المصروف عادي وهيتسجل على العداد', en: '🤔 No earmark named "{purpose}".\n{list}\nCreate one: <code>/aside {purpose} amount</code>' },
  spendOverEnvelope: { ar: '⚠️ المظروف فيه {bal} بس · الفرق {diff} هيتحسب على العداد', en: '⚠️ Envelope has only {bal}; the remaining {diff} goes on the counter' },
  lateLogWarn:  { ar: 'تسجيل متأخر: فيه حركة بتاريخ {date} (من {d} يوم). السماح اليومي اللي كنت شايفه طول الفترة دي كان أعلى من الحقيقة · العداد اتحدّث دلوقتي بالأرقام الصح.', en: 'Late logging: a movement dated {date} ({d} days ago). Your daily allowance was overstated this whole time; the counter is recalculated now.' },
  outOfCycle:   { ar: 'حركة بتاريخ قبل بداية الدورة ({start}) · عداد الدورة مش هيتأثر بيها', en: 'Dated before the current cycle ({start}); the counter is unaffected' },
  srcLoan:      { ar: 'من سلفة (بره العداد)', en: 'from a loan (off the counter)' },
  srcEarmark:   { ar: 'من مخصص', en: 'from an earmark' },
  srcPreauth:   { ar: 'من حجز مسبق', en: 'from a pre-authorization' },
  // 🅿️ v63: the pre-authorization family (/preauth /capture /release)
  kPreauth:     { ar: 'حجز مسبق (تاجر حاجز عليا)', en: 'pre-authorized (a merchant hold)' },
  kPreauthOut:  { ar: 'فك حجز مسبق', en: 'preauth released' },
  preauthUsage: { ar: '🅿️ <b>الحجز المسبق</b> · فلوس تاجر حاجزها على كارتك: بتنزل من المتاح فوراً ومبيتصرفش غير لما الحجز يتقبض\n\n<code>/preauth فندق 5000</code> · حجز جديد\n<code>/preauth</code> · الحجوزات المفتوحة\n<code>/capture فندق 4320</code> · الحساب طلع: المصروف الحقيقي بيتسجل والفرق يرجع\n<code>/release فندق</code> · الحجز اتلغى: كل حاجة ترجع', en: '🅿️ <b>PreAuth</b> · a merchant\'s hold: it leaves your available cash immediately, and is only spent at capture\n\n<code>/preauth hotel 5000</code> · a new hold\n<code>/preauth</code> · the open holds\n<code>/capture hotel 4320</code> · the real bill: the expense is recorded, the difference returns\n<code>/release hotel</code> · the hold is cancelled: everything returns' },
  preauthSetNote: { ar: '🅿️ الحجز نزل من المتاح دلوقتي · القبط لما الحساب ييجي: <code>/capture {purpose} المبلغ</code> · اللغاء: <code>/release {purpose}</code>', en: '🅿️ The hold left your available cash · capture when the bill lands: <code>/capture {purpose} amount</code> · cancel: <code>/release {purpose}</code>' },
  preauthTitle:  { ar: 'الحجوزات المفتوحة · فلوسك المحجوزة عند التجار', en: 'Open holds · your money held by merchants' },
  preauthSince:  { ar: 'محجوز من {d}', en: 'held since {d}' },
  preauthTotal:  { ar: '🅿️ إجمالي المحجوز على العداد: {v}ج', en: '🅿️ Total held on the counter: {v}' },
  preauthNone:   { ar: 'مفيش حجوزات مفتوحة 🎉\n\nحجز جديد: <code>/preauth فندق 5000</code>', en: 'No open holds 🎉\n\nA new one: <code>/preauth hotel 5000</code>' },
  preauthHint:   { ar: '💳 القبط: /capture فندق 4320 (الفاتورة الحقيقية) · الفك: /release فندق (الحجز اتلغى)', en: '💳 Capture: /capture hotel 4320 (the real bill) · Release: /release hotel (the hold is cancelled)' },
  preauthNoHold: { ar: '🤔 مفيش حجز مفتوح باسم «{purpose}».\nالحجوزات المفتوحة:\n{list}\n\nحجز جديد: <code>/preauth {purpose} المبلغ</code>', en: '🤔 No open hold named "{purpose}".\n{list}\nCreate one: <code>/preauth {purpose} amount</code>' },
  preauthOver:   { ar: '⚠️ الحجز كان {bal} بس · الفرق {diff} هيتحسب على العداد على طول', en: '⚠️ The hold was only {bal}; the extra {diff} goes on the counter directly' },
  preauthReleased: { ar: '↩️ حجز {purpose} اتفك كله · {v}ج رجعوا على المتاح', en: '↩️ The hold on {purpose} is fully released · {v} back on the available cash' },
  preauthReleasedPart: { ar: '↩️ اتفك {v}ج من حجز {purpose} · لسه محجوز {rest}ج', en: '↩️ {v} released from the {purpose} hold · {rest} still held' },
  // 💳 v68: the credit card family (/card /cardpay /cashback)
  kCard:        { ar: 'على الكريديت كارت (فاتورة جاية)', en: 'on the credit card (bill coming)' },
  kCardOut:     { ar: 'فاتورة الكارت اتسددت', en: 'card statement settled' },
  kCashback:    { ar: 'كاش باك (مرجع مش دخل)', en: 'cashback (a return, not income)' },
  srcCard:      { ar: 'مدفوعة بالكريديت كارت', en: 'paid via the credit card' },
  cardUsage:    { ar: '💳 <b>الكريديت والكاش باك</b> · الشري بالكارت بتحجز من المتاح على طول، والصرف الحقيقي بيتسجل يوم ما الفاتورة تتسدد\n\n<code>/card موبايل 3500</code> · شريته بالكريديت\n<code>/card</code> · اللوحة: الفاتورة المفتوحة\n<code>/cardpay</code> · سددت الفاتورة كلها (الأقدم الأول)\n<code>/cardpay 5000</code> · دفعة جزئية بالترتيب\n<code>/cashback 250</code> · الكاش باك رجع', en: '💳 <b>Credit card & cashback</b> · a card purchase reserves your available cash immediately; the real expense is recorded when the bill settles\n\n<code>/card phone 3500</code> · bought on the card\n<code>/card</code> · the open-bill board\n<code>/cardpay</code> · the bill settled (oldest first)\n<code>/cardpay 5000</code> · a partial payment\n<code>/cashback 250</code> · cashback returned' },
  cardSetNote:  { ar: '💳 نزلت من المتاح دلوقتي · المصروف الحقيقي بيتسجل يوم ما الفاتورة تتسدد: <code>/cardpay</code>', en: '💳 It left your available cash now · the real expense lands when the bill settles: <code>/cardpay</code>' },
  cardTitle:    { ar: 'الفاتورة المفتوحة · اللي البنك هيخصمه الجاي', en: 'The open bill · what the bank will debit next' },
  cardSince:     { ar: 'اتشريت {d}', en: 'bought {d}' },
  cardTotal:     { ar: '💳 الفاتورة الجاية: <b>{v}</b> {cur} في {n} عملية · محجوزين على المتاح', en: '💳 Next bill: <b>{v}</b> {cur} across {n} · reserved on the available cash' },
  cardCashback:  { ar: '💵 كاش باك الدورة: {v} ج', en: '💵 Cashback this cycle: {v}' },
  cardNone:      { ar: 'مفيش عمليات كارت مفتوحة 🎉\n\nشريت حاجة بالكريديت؟ <code>/card موبايل 3500</code>', en: 'No open card purchases 🎉\n\nBought on the card? <code>/card phone 3500</code>' },
  cardHint:      { ar: '🧾 سددت الفاتورة؟ /cardpay (أو /cardpay المبلغ للجزئي) · الكاش باك: /cashback 250', en: '🧾 Bill settled? /cardpay (or /cardpay amount for partial) · cashback: /cashback 250' },
  cardNoOpen:    { ar: 'مفيش فاتورة كارت مفتوحة أصلاً 🎉\nالعمليات الجديدة: <code>/card موبايل 3500</code>', en: 'No open card bill 🎉\nA new purchase: <code>/card phone 3500</code>' },
  cardSettled:   { ar: '🧾 الفاتورة اتقفلت · {n} عملية بمحصلة <b>{v}</b> ج اتحسبت مصروف حقيقي في تصنيفاتها', en: '🧾 The bill is closed · {n} purchases totalling <b>{v}</b> became real expenses in their categories' },
  cardSettledPart: { ar: '🧾 اتسدد {v} ج ({n} عملية) · فاضل على الفاتورة {rest} ج لسه محجوز', en: '🧾 {v} settled ({n} purchases) · {rest} still reserved on the open bill' },
  cardOver:      { ar: '⚠️ دفعت فوق الفاتورة بـ {diff} ج · راجع الرقم (ممكن عمومية أو رسوم بنتسجل بحاجة تانية)', en: '⚠️ You paid {diff} above the open bill · check the number (fees or something else may need its own entry)' },
  cardPayTooSmall: { ar: '🤔 الدفعة {v} ج أقل من أقدم عملية ({first} ج) · العملية بتتسدد كاملة مش نص عملية: زوّد الرقم أو سدد الفاتورة كلها بـ /cardpay', en: '🤔 The {v} payment is below the oldest purchase ({first}) · a purchase settles whole, never half: raise it or /cardpay for the whole bill' },
  cashbackNote:  { ar: '💵 الكاش باك رجع على المتاح · مش دخل: عمره ما يفتح دورة ولا يدخل في مرتب', en: '💵 Cashback is back on the available cash · never income: it never opens a cycle' },
  digestCard:    { ar: '💳 فاتورة كارت مفتوحة: <b>{v}</b> ج في {n} عملية محجوزين على المتاح · سدد الفاتورة بـ /cardpay', en: '💳 Open card bill: <b>{v}</b> across {n}, reserved on the available cash · settle with /cardpay' },
  // 💰 v69: the investments family (/invest /sell /value)
  kInvest:       { ar: 'استثمار (فلوس بقت أصل)', en: 'invested (money became an asset)' },
  kDivest:       { ar: 'بعت من الاستثمار (فلوس رجعت)', en: 'divested (sold, cash returned)' },
  investUsage:   { ar: '💰 <b>الاستثمار</b> · فلوسك بتتحول لأصل (دهب، شهادة، صندوق): بتنزل من المتاح على طول (مش صرف في معدل الحرق) وبترجع لما تبيع\n\n<code>/invest ذهب 5000</code> · اشتريت أصل\n<code>/sell ذهب 3000</code> · بعت منه\n<code>/value ذهب 8000</code> · قيمته السوقية دلوقتي\n<code>/invest</code> · اللوحة: كل أصل، التكلفة، القيمة، والربح', en: '💰 <b>Investments</b> · your money becomes an asset (gold, a fund): it leaves the available cash (never counted as burn) and returns when you sell\n\n<code>/invest gold 5000</code> · bought an asset\n<code>/sell gold 3000</code> · sold part of it\n<code>/value gold 8000</code> · its market value now\n<code>/invest</code> · the board: cost, value, P/L' },
  investSetNote: { ar: '💰 المبلغ نزل من المتاح ودخل في دفتر الأصول · قيمته السوقية وقت ما تعرفها: <code>/value {name} المبلغ</code>', en: '💰 The amount left the available cash into the asset book · its market value whenever you know it: <code>/value {name} amount</code>' },
  sellNote:      { ar: '💰 البيع رجع على المتاح · دفتر الأصول اتحدث في اللوحة: /invest', en: '💰 The sale is back on the available cash · the asset book updated: /invest' },
  investTitle:   { ar: 'دفتر الاستثمارات · أصولك بالتكلفة والقيمة', en: 'The investments book · your assets at cost and value' },
  investNone:    { ar: 'مفيش استثمارات مسجلة 🎉\n\n<code>/invest ذهب 5000</code> · أول أصل', en: 'No investments recorded 🎉\n\n<code>/invest gold 5000</code> · the first asset' },
  investLine:    { ar: '• <b>{name}</b>: التكلفة <b>{cost}</b> ج\n    سجّل قيمته السوقية: <code>/value {name} المبلغ</code>', en: '• <b>{name}</b>: cost <b>{cost}</b>\n    record its market value: <code>/value {name} amount</code>' },
  investLineValued: { ar: '• <b>{name}</b>: التكلفة <b>{cost}</b> · القيمة <b>{v}</b> ج ({d})\n    الربح/الخسارة: <b>{pl}</b> ج ({pct}%)', en: '• <b>{name}</b>: cost <b>{cost}</b> · value <b>{v}</b> ({d})\n    P/L: <b>{pl}</b> ({pct}%)' },
  investLineClosed: { ar: '• <b>{name}</b>: مقفول · اشتريت {bought} ج وبعت {sold} ج\n    النتيجة المحققة: <b>{pl}</b> ج', en: '• <b>{name}</b>: closed · bought {bought}, sold {sold}\n    realized: <b>{pl}</b>' },
  investTotal:   { ar: '💰 إجمالي التكلفة: <b>{cost}</b> ج · سجّل القيم بـ /value عشان تشوف الربح', en: '💰 Total cost: <b>{cost}</b> · record values with /value to see the P/L' },
  investTotalValued: { ar: '💰 إجمالي التكلفة: <b>{cost}</b> ج · القيمة دلوقتي: <b>{v}</b> ج\n    صافي الربح/الخسارة: <b>{pl}</b> ج', en: '💰 Total cost: <b>{cost}</b> · value now: <b>{v}</b>\n    net P/L: <b>{pl}</b>' },
  investHint:    { ar: '💡 الزكاة: سجّل قيمة الدهب في /zakat سعر وقيمة والأصول في /zakat أصول · متكررش القيمة في الاتنين', en: '💡 Zakat: gold goes to /zakat price and grams, other assets to /zakat assets · never record a value in both places' },
  valueSet:      { ar: '📈 قيمة <b>{name}</b> اتسجلت: <b>{v}</b> ج · آخر قيمة هي اللي بتتحسب في اللوحة', en: '📈 <b>{name}</b> recorded at <b>{v}</b> · the latest value is what the board counts' },
  valuePl:       { ar: '📊 الربح/الخسارة على التكلفة: <b>{pl}</b> ج ({pct}%)', en: '📊 P/L on cost: <b>{pl}</b> ({pct}%)' },
  // 🗄️ v67: the annual archive (/archive)
  archiveUsage:  { ar: '🗄️ <b>الأرشفة السنوية</b> · السنين المقفولة بتطلع من تاب المعاملات (القراءة بتبقى خفيفة) وبتسكن في تاب Archive بنفس الصفوف بالظبط: مفيش حاجة بيتمسح\n\n<code>/archive</code> · اقفل كل اللي قبل 1 يناير السنة دي\n<code>/archive 2026-06-01</code> · اقفل اللي قبل التاريخ ده\n<code>/archive status</code> · الأرقام بس من غير حركة', en: '🗄️ <b>The yearly archive</b> · sealed years leave the live Transactions tab (fast reads) and move verbatim to the Archive tab: nothing is ever deleted\n\n<code>/archive</code> · seal everything before January 1\n<code>/archive 2026-06-01</code> · everything before that date\n<code>/archive status</code> · the numbers only, nothing moves' },
  archiveUnavailable: { ar: '⚠️ الأرشيف مش متوصل دلوقتي · شغّل آخر نسخة من الكود وابعت /doctor', en: '⚠️ The archive is not wired · push the latest code and send /doctor' },
  archiveTooFresh: { ar: '🛡️ الأرشفة عمرها ما بتقفل أحدث من {d} (الأمان: الشهر الأخير لازم يفضل حي)', en: '🛡️ The archive never seals anything newer than {d} (the freshest month stays live by design)' },
  archiveInsideCycle: { ar: '🛡️ التاريخ ده جوه الدورة الحالية (بدأت {start}) · الدورة الحية عمرها ما بتتقسم', en: '🛡️ That date sits inside the active cycle (started {start}) · the live cycle is never split' },
  archiveStatus: { ar: '🗄️ <b>وضع الأرشفة</b> · الحد: {cutoff}\nاللي هيتنقل: <b>{n}</b> صف · اللي هيفضل: <b>{keep}</b> صف · صفوف فاضية: {ghost}\n⏱ آخر قراءة للملخص: {perf}', en: '🗄️ <b>Archive status</b> · cutoff {cutoff}\nwould move: <b>{n}</b> rows · staying: <b>{keep}</b> · ghost rows: {ghost}\n⏱ last summary read: {perf}' },
  archiveNothing: { ar: '🗂️ مفيش حاجة قبل {cutoff} تتأرشف · التاب الحي فيه كل حاجة بعد كده\n(صفوف فاضية: {ghost} · بتتشال مع أول /archive بيبقى فيه حاجة يتنقل)', en: '🗂️ Nothing before {cutoff} to archive · the live tab holds everything after\n(ghost rows: {ghost} · they trim with the first real move)' },
  archiveDone:   { ar: '🗄️ <b>الأرشفة تمت</b>\nاتنقل <b>{n}</b> صف (من {from} لحد {to}) لتاب Archive بنفس القيم\nالشيت الحي فاضل فيه <b>{keep}</b> صف · الصفوف الفاضية اللي اتشالت: {ghost}\n📸 نسخة كاملة قبل الحركة: {snap}\n⏱ القراءة بعد الأرشفة: <b>{ms}ms</b> (الـ Doctor بيقيس من نفس المكان)', en: '🗄️ <b>Archive done</b>\n<b>{n}</b> rows moved ({from} to {to}) into the Archive tab, verbatim\nThe live tab keeps <b>{keep}</b> rows · ghost rows removed: {ghost}\n📸 full copy before the move: {snap}\n⏱ read after archiving: <b>{ms}ms</b> (the doctor measures the same spot)' },
  // 🔍 v64: the review (/audit) · the board, the cards, and the reason labels
  auditTitle:   { ar: 'المراجعة · {n} حركة محتاجة نظرة (من {total} حركة) · في {g} كارت', en: 'Review · {n} entries need a look (of {total}) · grouped into {g} cards' },
  auditClean:   { ar: '👌 الدفتر نضيف · مفيش أي حاجة مشبوهة في {n} حركة', en: '👌 The ledger is clean · nothing suspicious in {n} entries' },
  auditAcked:  { ar: '👌 تمام · اعتبرتها سليمة · {n} حركة اتراحت من المراجعة ومش هتظهر تاني\nلو غيرت رأيك رد بالتصحيح على نفس الحركة والبركة بتتشال لوحدها', en: '👌 Fine, kept as is · {n} entries retired from review and they will not come back\nChange your mind? reply with the fix and the blessing clears itself' },
  ackFailed:   { ar: '🚨 البركة متسجلتش · جرب تاني أو ظبط الحركة من الشيت', en: '🚨 The blessing was not saved · try again or fix the entry in the sheet' },
  auditCounts:  { ar: '🗂️ «غيره» بمراجعة: {other} · 📈 مبلغ شاذ: {amount} · 📅 تاريخ بعيد: {date} · 🔁 مكرر: {dup}', en: '🗂️ «Other» needing review: {other} · 📈 abnormal amounts: {amount} · 📅 distant dates: {date} · 🔁 duplicates: {dup}' },
  auditHowTo:   { ar: 'كل رسالة فيها حركة مشبوهة ليها كارت واحد تحت (المشبوهة عليها ⚠️) · رد على الكارت بالتصحيح (زي: <code>اكل 50</code>) · <code>امسح</code> بتلغيها والفلوس بترجع فوراً · <code>عادي</code> تعتبرها سليمة ومش هتظهر تاني', en: 'Every message carrying a suspicious entry gets one card below (the suspicious ones carry ⚠️) · reply with the fix (like <code>food 50</code>) · <code>delete</code> cancels it · <code>fine</code> keeps it and retires the card' },
  auditMore:    { ar: '+{k} كارت كمان بعد دول · الكروت لأول {max} بس · ظبط دول وابعت /audit تاني', en: '+{k} more cards after these · cards for the first {max} only · fix these and send /audit again' },
  auditCardTitle: { ar: 'محتاجة مراجعة', en: 'Needs review' },
  auditFixHint: { ar: '💡 رد على الرسالة دي بالتصحيح · التعديل بيستبدل الحركة دي ومعاها أي حركة من نفس رسالتها الأصلية · <code>امسح</code> بتلغيها خلاص · <code>عادي</code> تعتبرها سليمة خلاص', en: '💡 Reply to this card with the fix · the edit replaces this entry (and any sibling from the same original message) · <code>delete</code> cancels it · <code>fine</code> keeps it as is' },
  auditNoRef:   { ar: '⚠️ السجل ده قديم ومفيهوش مرجع رد · ظبطه من الشيت مباشرة (تاب Transactions)', en: '⚠️ This old entry has no reply reference · fix it in the sheet directly (Transactions tab)' },
  auditFlagOther:  { ar: '🗂️ تصنيف «غيره» محتاج مراجعة', en: '🗂️ categorized «Other»' },
  auditFlagAmount: { ar: '📈 مبلغ شاذ (متوسط التصنيف {v}ج)', en: '📈 abnormal amount (category median {v})' },
  auditFlagDateFuture: { ar: '📅 تاريخ مستقبلي', en: '📅 a future date' },
  auditFlagDateBefore: { ar: '📅 قبل أول حركة في الدفتر', en: '📅 before the ledger began' },
  auditFlagDateOld:    { ar: '📅 أقدم من سنة', en: '📅 older than a year' },
  auditFlagDup:    { ar: '🔁 مكرر (الأصل يوم {d})', en: '🔁 duplicate (the original on {d})' },
  // 🗂️ v51: the closed list + learning from corrections
  reviewMark:   { ar: 'مراجعة', en: 'needs review' },
  needsReviewNote: { ar: 'فيه حركة تصنيفها مش من القايمة فاتسجلت «غيره» · لو غلط اعمل Reply عليها واكتب التصحيح والبوت يتعلم', en: 'A category outside the closed list was recorded as "Other": reply with the fix and the bot learns it' },
  learnedCat:   { ar: 'اتعلمت: «{word}» من دلوقتي بتتصنف {cat} لوحدها', en: 'Learned: "{word}" now maps to {cat} by itself' },
  learnedName:  { ar: 'اتعلمت: «{from}» = {to} في دفتر الأسماء من دلوقتي', en: 'Learned: "{from}" = {to} in the name book from now on' },
  hintsTitle:   { ar: 'القاموس الشخصي · اتعلم من تصحيحاتك', en: 'Personal dictionary · learned from your corrections' },
  hintsEmpty:   { ar: 'لسه مفيش قواعد متعلمة. صحّح أي حركة بالريبلاي (زي «دي خروجة مش اكل») والقاعدة هتتعلم لوحدها.', en: 'No learned rules yet. Correct any entry by reply (e.g. "this is outings not food") and the rule learns itself.' },
  hintsCats:    { ar: 'كلمات → تصنيفات:', en: 'words → categories:' },
  hintsNames:   { ar: 'تهجئات أسماء موحدة:', en: 'unified name spellings:' },
  hintsFoot:    { ar: 'القواعد دي بتشتغل قبل الـ AI وبصفر توكنز · تصحيحك بيتقدم على القاموس المدمج · للمسح: /hints reset', en: 'These rules run before the AI at zero tokens · your corrections override the built-ins · clear: /hints reset' },
  hintsReset:   { ar: '🧠 القاموس الشخصي اتمسح ورجع للقاموس المدمج بس', en: '🧠 Personal dictionary cleared; back to built-ins only' },
  envTitle:     { ar: 'المظاريف · أمانات ومخصصات', en: 'Envelopes · holds and earmarks' },
  envEmpty:     { ar: 'خلص', en: 'empty' },
  envDetail:    { ar: 'اتحجز {set} · اتصرف {spent}', en: 'set aside {set} · spent {spent}' },
  // 🛫 the salary-anchored runway (v47)
  runwayAuto:   { ar: '🛫 <b>العداد فتح لوحده من الدخل</b> · من {start} لحد {end}', en: '🛫 <b>Runway opened from income</b> · {start} to {end}' },
  runwayHold:   { ar: '✋ محجوز (أمانات ومخصصات وحجوزات): {v}ج', en: '✋ Reserved (holds/earmarks/preauths): {v}' },
  dRunwayWait:  { ar: '⏳ العداد القديم خلص؛ أول ما ينزل دخل أو مرتب هيتفتح لوحده', en: '⏳ Runway over; it reopens by itself when income lands' },
  // 📋 the spending plan (v47)
  planTitle:    { ar: '📋 خطة الصرف من قبض {in}ج:', en: '📋 Spending plan from {in}:' },
  planBucket:   { ar: '• {label} {pct}%: {budget}ج → صرفت {spent}ج', en: '• {label} {pct}%: {budget} → spent {spent}' },
  planOver:     { ar: '🚨 عدّيت الخطة', en: '🚨 over plan' },
  planSet:      { ar: '✅ الخطة اتعدلت: {pcts}', en: '✅ Plan updated: {pcts}' },
  planBad:      { ar: '⚠️ اكتب {n} نسب كلها أكبر من صفر ومجموعها 100، مثال: /plan 55 5 10 15 15', en: '⚠️ Give {n} positive percentages summing to 100, e.g. /plan 55 5 10 15 15' },
  planReset:    { ar: '↩️ رجعت الخطة الافتراضية', en: '↩️ Plan reset to default' },
  planNoRunway: { ar: 'مفيش عداد شغال، مفيش خطة. أول دخل بيفتح عداد لوحده ومعاه الخطة.', en: 'No active runway, no plan yet. First income opens one automatically.' },
  planHint:     { ar: 'للتعديل: /plan 55 5 10 15 15 · للافتراضي: /plan reset · التكيفية: /plan auto', en: 'Edit: /plan 55 5 10 15 15 · Default: /plan reset · Adaptive: /plan auto' },
  // 🧮 v50: the adaptive plan (design plan §7)
  planAutoTitle:    { ar: '🧮 الخطة التكيفية من مرتب {salary}ج:', en: 'Adaptive plan from salary {salary}:' },
  planAutoLine:     { ar: '• {label} {pct}%: {amount}ج', en: '• {label} {pct}%: {amount}' },
  planAutoNoSalary: { ar: 'محتاجين المرتب المتوقع الأول: سجّله بـ /salary 8400 أو اكتبه صريح: /plan auto 8400', en: 'Need an expected salary first: /salary 8400 or explicit: /plan auto 8400' },
  planAutoDebtLine: { ar: '💳 اللي عليا دلوقتي {total}ج · بالسماح ده بتتقفل في حوالي {months} شهر', en: 'You owe {total}; at this pace it clears in about {months} months' },
  planAutoForeign:  { ar: '💱 فيه ديون بعملة تانية: مش داخلة في الخطة (الخطة بالجنيه بس، وكل عملة ليها سطرها)', en: 'Some debts are in another currency: not in this plan (EGP only)' },
  planAutoWarnDebtMin:   { ar: '⚠️ المرتب مش كايفي السداد الكامل، نزّلنا السداد للحد الأدنى ({min}ج)', en: 'Salary cannot cover full payoff; payment lowered to the minimum ({min})' },
  planAutoWarnTight:     { ar: '⚠️ الخطة ضيقة: قللنا الأساسيات والصحة عشان تتساوى مع المرتب', en: 'Tight plan: basics and health trimmed to fit the salary' },
  planAutoWarnUnbalanced:{ ar: '🚨 حتى بعد التقليل الخطة مش متوازنة: الأساسيات لوحدها قريبة من المرتب، محتاجة قرار منك', en: 'Even after trimming the plan does not balance: your decision needed' },
  planAutoReserveNote:   { ar: 'ℹ️ أي فائض فاضل في الاحتياطي آخر الدورة يتحول سداد ديون إضافي', en: 'Any reserve left at cycle end becomes extra debt payoff' },
  planAutoFromHist:  { ar: '📚 الأساسيات والصحة والعزومات من متوسط آخر {n} دورة فعلية + {r}% احتياطي', en: 'Basics/health/treats from the average of the last {n} cycles + {r}% reserve' },
  planAutoNoHist:    { ar: '🌱 لسه مفيش دورات مقفولة نتعلم منها: النسب دي افتراضية، وبتتحسن لوحدها كل دورة', en: 'No closed cycles to learn from yet: these are defaults; they improve every cycle' },
  planMetricsTitle:  { ar: '🩺 مؤشرات الصحة:', en: 'Health metrics:' },
  planMetricSafe:    { ar: '• السماح اليومي الآمن: {v}ج (متبقي المعيشة ÷ الأيام الباقية)', en: '• Safe daily allowance: {v} (living left / days left)' },
  planMetricProj:    { ar: '• توقع نهاية الدورة: {v}ج {icon}', en: '• Projected cycle end: {v} {icon}' },
  planMetricDti:     { ar: '• خدمة الدين: {pct}% (المستهدف أقل من 25%)', en: '• Debt service: {pct}% (target: under 25%)' },
  planMetricSavings: { ar: '• نسبة الادخار: {pct}% (المستهدف 5% أو أكتر)', en: '• Savings rate: {pct}% (target: 5%+)' },
  debtCmdUsage: { ar: '⚠️ الصيغة: {cmd} &lt;الاسم&gt; &lt;المبلغ&gt; [التاريخ YYYY-MM-DD]\nمثال: <code>{cmd} صاحبي 200 2026-08-28</code>', en: '⚠️ Usage: {cmd} &lt;name&gt; &lt;amount&gt; [date YYYY-MM-DD]\nExample: <code>{cmd} John 200 2026-08-28</code>' },
  runwaySet:    { ar: 'العداد اشتغل · فلوسك محسوبة لحد {end}', en: 'Runway set until {end}' },
  runwayNone:   { ar: 'مفيش عداد شغال. شغّله: <code>/runway 2026-10-28 2026-11-30</code>', en: 'No active runway. Try <code>/runway 2026-10-28 2026-11-30</code>' },
  runwayCancel: { ar: '📴 العداد اتلغى', en: 'Runway cancelled' },
  runwayLine:   { ar: '✈️ باقي {left} · سماحك {daily} ج/يوم لحد {end} {icon}', en: '✈️ {left} left · {daily}/day until {end} {icon}' },
  // v53.3: the report is assembled line by line so debt movements show before «الباقي»
  runwayReport: { ar: '✈️ <b>العداد</b> · من {start} لحد {end}\n\n💵 القبض في الفترة: {in}ج\n💸 الصرف: {out}ج', en: '✈️ <b>Runway</b> · {start} to {end}\n\n💵 Income in period: {in}\n💸 Spent: {out}' },
  runwayDebt:   { ar: '💳 الديون في الفترة (سداد − / استلاف +): {v}ج', en: '💳 Debt movements in period (repaid − / borrowed +): {v}' },
  runwayLoan:   { ar: '💰 صرف من فلوس سلفة: {v}ج (داخل الكاش، بره الحرق والخطة)', en: '💰 Spent from borrowed money: {v} (cash, but outside burn and plan)' },
  runwayLeft:   { ar: '💰 الباقي: {left}ج\n🎯 سماح يومي: {daily}ج (لسه {n} يوم) {icon}', en: '💰 Left: {left}\n🎯 Daily allowance: {daily} ({n} days left) {icon}' },
  editDone:     { ar: 'اتعدلت بدل القديم: {n} حركة دلوقتي الصح', en: 'Edited in place: {n} now correct' },
  // ❌ v51: deletion became cancellation · the original stays in the sheet and a cancellation row is recorded beside it
  editDeleted:  { ar: 'اتلغت كلها والفلوس رجعت في حساباتك', en: 'Cancelled: money is back in your totals' },
  voidTitle:    { ar: '❌ <b>تم الإلغاء · الفلوس رجعت في كل الحسابات</b>', en: '❌ <b>Cancelled · money is back in every account</b>' },
  voidNote:     { ar: '📝 الحركة الأصلية بتفضل في الشيت وصف «إلغاء» اتسجل جانبها · الفعل وإلغاؤه الاتنين محفوظين للمراجعة', en: '📝 The original stays in the sheet with a cancellation row next to it: both the action and its cancellation are kept for audit' },
  voidAlready:  { ar: '👌 دي ملغاة خلاص، الفلوس رجعت من ساعتها', en: '👌 Already cancelled; the money returned back then' },
  editUnclear:  { ar: 'مش فاهم التعديل، الرسالة القديمة زي ما هي ملمستهاش.\nاكتب التصحيح واضح (زي: «كشف امي كان ب ٦٠٠ مش ٢٠٠»)\nأو ابعت «امسح» لو عايز تلغيها خلاص.', en: 'Could not understand the edit; nothing was touched.\nWrite the fix clearly, or send "delete" to cancel it.' },
  dSpent:    { ar: '· صرفت {v}ج',                              en: '· spent {v}' },
  dNoSpend:  { ar: '· من غير مصاريف 👏',                        en: '· no spending 👏' },
  dIncome:   { ar: '💵 دخل: {v}ج',                              en: '💵 Income: {v}' },
  dRemain:   { ar: '💰 فاضل معاك لحد {end}: {v}ج',              en: '💰 {v} left until {end}' },
  dAllow:    { ar: '🎯 ميزانية بكرة: {v}ج/يوم (لسه {n} يوم)',    en: '🎯 Tomorrow: {v}/day ({n} days left)' },
  dOnTrack:  { ar: '🟢 ماشي في السكة، كمل بنفس المعدل',         en: '🟢 On track; keep this pace' },
  dOverBurn: { ar: '🔴 معدلك {v}ج/يوم فوق ميزانيتك، رحّم بقية الشهر', en: '🔴 Burning {v}/day over budget; slow down' },
  dNoRunway: { ar: '💡 عايز ميزانية يومية؟ ابعت: /runway {today} 2026-11-30', en: '💡 Want a daily budget? Send: /runway {today} 2026-11-30' },
  catFood:          { ar: '🍔 أكل',     en: '🍔 Food' },
  catGroceries:     { ar: '🛒 سوق',     en: '🛒 Groceries' },
  catTransport:     { ar: '🚌 مواصلات', en: '🚌 Transport' },
  catUtilities:     { ar: '💡 فواتير',  en: '💡 Utilities' },
  catHome:          { ar: '🏠 بيت',     en: '🏠 Home' },
  catHealth:        { ar: '💊 صحة',     en: '💊 Health' },
  catEducation:     { ar: '📚 دراسة',   en: '📚 Education' },
  catOutings:       { ar: '☕ خروجات',  en: '☕ Outings' },
  catEntertainment: { ar: '🎬 ترفيه',   en: '🎬 Entertainment' },
  catClothes:       { ar: '👕 هدوم',    en: '👕 Clothes' },
  catGifts:         { ar: '🎁 هدايا',   en: '🎁 Gifts' },
  catPersonal:      { ar: '🧩 شخصي',   en: '🧩 Personal' },
  catOther:         { ar: '📦 غيره',    en: '📦 Other' },
  catSalary:        { ar: '💼 مرتب',   en: '💼 Salary' },
  catFreeMoney:     { ar: '💵 دخل حر', en: '💵 Free money' },
  catOwnMoney:      { ar: '💰 فلوسي',  en: '💰 Own money' },
};

const MESSAGES = {
  HELP: {
    ar: '🤖 <b>أوامر المحفظة:</b>\n\n' +
        '/today · مصاريف النهارده\n/month · الشهر\n/stats · إحصائيات\n/top · أعلى البنود\n' +
        '/salary 8400 · 💼 سجّل المرتب وافتح دورة جديدة\n/cycle · 🔁 تقرير دورة المرتب الحالية\n' +
        '/debts · 💳 دفتر الديون (اللي عليا واللي ليا)\n/budget · الميزانية\n' +
        '/import · 📥 استيراد دفعة قديمة (سطر لكل حركة بالتاريخ، أو ملف CSV)\n' +
        '/history · 📜 لزق هيستوري واتساب قديم زي ما هو (التواريخ بتفك لوحدها)\n' +
        '/dashboard · لوحة التحليلات 📊\n/last · آخر ٥ حركات\n/undo · إلغاء آخر معاملة (الفلوس بترجع)\n' +
        '/search كلمة · بحث\n/export · CSV\n/backup · مزامنة الداتابيز 💾\n' +
        '/status و /debug · حالة النظام\n/lang ar|en · اللغة\n\n' +
        '♻️ <b>عدّل أي حركة:</b> اعمل Reply على رسالتك القديمة واكتب التصحيح\n«كشف امي كان ب ٦٠٠ مش ٢٠٠» أو «امسح» لو عايز تلغيها (الفلوس بترجع والأصل بيفضل في السجل)\n\n' +
        'ابعتلي مصاريفك بأي لغة، وسلفك وسدادك كمان:\n"استلفت ٥٠٠ من صاحبي" · "سددت ١٠٠٠ لبويا" · "سلفت عمي ٢٠٠"'+
        '💳 تسجيل يدوي دقيق (بدون AI):\n/lent صاحبي 200 [2026-08-28] · سلفت لحد\n/borrowed اسم 500 · استلفت\n/repaid اسم 200 · سددت دين\n/collected اسم 200 · استردت سلفة\n'+
        '🔷 سلفة قديمة من فلوس خارج التتبع: /lentold صاحبي 200 2026-08-28\n🔶 دين قديم عليك: /borrowedold اسم 500\n\n' +
        '🤝 أمانات ومخصصات (مش من ميزانية اليوم):\n/hold اسم 500 · حد ساب عندي فلوس\n/unhold اسم 200 · سلمت الأمانة\n/aside غرض 1000 · خصصت من فلوسي\n/unaside غرض 300 · فكيت التخصيص\n/holds · الدفتر كامل\n\n' +
        '✈️ أول دخل ينزل والعداد مقفول: عداد شهر بيتفتح لوحده ومعاه خطة صرف (/plan 55 5 10 15 15)\n\n' +
        '📥 <b>استيراد القديم:</b> /import وبعديه سطر لكل حركة بالتاريخ (20/11 اكل 75)\nأو لزق هيستوري واتساب كله زي ما هو في /history والبوت يفك التواريخ من هيدرات المحادثة\nأو اعمل forward لرسايل قديمة من أي شات والبوت يسجلها بتاريخها الأصلي\nأو ابعت ملف CSV (نفس مخرج /export)\n\n' +
        '🎁 العزومات والضيافة بتتصنف «هدايا» تلقائياً، من غير ما تتخبي في الأكل\n',
    en: '🤖 <b>Wallet commands:</b>\n\n' +
        '/today · today\n/month · this month\n/stats · statistics\n/top · top categories\n' +
        '/salary 8400 · 💼 record salary, open a new cycle\n/cycle · 🔁 current salary-cycle report\n' +
        '/debts · 💳 debt book (owed by/to me)\n/budget · budgets\n' +
        '/import · 📥 bulk import (one line per movement, or a CSV file)\n' +
        '/history · 📜 paste an old WhatsApp log as-is (dates resolve themselves)\n' +
        '/dashboard · analytics 📊\n/last · last 5\n/undo · cancel the last one (money returns)\n' +
        '/search word · search\n/export · CSV\n/backup · sync DB 💾\n' +
        '/status & /debug · system\n/lang ar|en · language\n\n' +
        '♻️ <b>Edit any entry:</b> Reply to your own old message with the fix\n"doctor was 600 not 200" or "delete" to cancel it (money returns; the original stays in the log)\n\n' +
        'Send expenses in any language, loans too:\n"borrowed 500 from a friend" · "repaid dad 1000"'+
        '💳 Manual debt entry (no AI):\n/lent John 200 [2026-08-28]\n/borrowed John 500\n/repaid John 200\n/collected John 200\n\n' +
        '🤝 Holds & earmarks (never in your daily budget):\n/hold John 500 · someone left money with you\n/unhold John 200 · handed it back\n/aside phone 1000 · reserved your own money\n/unaside phone 300 · released it\n/holds · the full book\n\n' +
        '✈️ First income with no active runway opens a fresh monthly runway + spending plan (/plan 55 5 10 15 15)\n\n' +
        '📥 <b>Import old records:</b> /import then one movement per line with its date,\nforward old messages from any chat (original dates are kept), paste a whole old\nchat log into /history (WhatsApp metadata and date headers are understood),\nor send a CSV file.\n'
  }
};

const KEYBOARD = {
  keyboard: [
    ['📅 النهارده', '📅 الشهر'],
    ['📈 إحصائيات', '💳 الديون'],
    ['🔝 الأعلى', '📊 Dashboard'],
    ['↩️ تراجع', '❓ مساعدة']
  ],
  resize_keyboard: true
};

const BUTTONS = {
  '📅 النهارده': 'today',   '📅 الشهر': 'month',
  '📈 إحصائيات': 'stats',   '💳 الديون': 'debts',
  '🔝 الأعلى': 'top',       '📊 Dashboard': 'dashboard',
  '↩️ تراجع': 'undo',       '❓ مساعدة': 'help',
  'ℹ️ الحالة': 'status',    '↩️ Undo': 'undo', '❓ Help': 'help'
};

// ── translation: key → text by language ──
const I18n = {
  t(key, lang, params) {
    const entry = STR[key];
    let s = (entry && (entry[lang] || entry.ar)) || key;
    // 🅿️ v63: every occurrence of a placeholder is replaced, not just the first
    //    (a string may mention the same purpose twice: /capture {purpose} … /release {purpose})
    if (params) Object.keys(params).forEach(k => { s = s.split('{' + k + '}').join(params[k]); });
    return s;
  }
};
