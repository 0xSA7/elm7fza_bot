// ═══════════════ خدمات المال ═══════════════
// الطبقة: Domain · التقارير + حسابات العداد + دفتر الديون + تحذيرات الميزانية
class FinanceService {
  constructor(txRepo, budgetRepo, langService, runwayRepo) {
    this.tx = txRepo; this.budgets = budgetRepo; this.i18n = langService; this.runway = runwayRepo || null;
  }
  t(key, params) { return I18n.t(key, this.i18n.get(), params); }

  save(transactions) {
    // 💰 v49: الربط الأول · مصروف من مخصص بيسحب من المظروف ويولد صف earmark_out
    const linked = this.linkEarmarks(transactions);
    const rows = linked.rows.concat(linked.extra);
    rows.forEach(t => this.tx.add(t));
    // 🛫 v47: دخل والعداد مقفول/خلص → عداد شهر جديد يفتح لوحده من تاريخ القبض
    const opened = this.runway ? this.runway.maybeOpenFromIncome(
      rows.filter(t => t.kind === 'income' && t.currency === 'EGP')) : null;
    const lang = this.i18n.get();
    const head = rows.length === 1
      ? this.t('savedOne') : this.t('savedMany', { n: rows.length });
    // ✨ v51: الرأس عريض والمبالغ عريضة (رسايل الحفظ بتيجي HTML من دلوقتي)
    let text = '✅ <b>' + head + '</b>:\n' + rows.map(t => t.displayLine(lang)).join('\n');
    if (linked.warning) text += '\n' + linked.warning;
    // 🗂️ v51: تصنيف «غيره» من الـ AI → تلميح تعديل بدل ما يفضل واقف محدش ياخد باله
    const review = rows.filter(t => t.needsReview).length;
    if (review) text += '\n⚠️ ' + this.t('needsReviewNote');
    if (opened) {
      let banner = this.t('runwayAuto', { start: DateUtils.shortDate(opened.start),
                                         end: DateUtils.shortDate(opened.end) });
      const plan = this.runwayPlanStatus();
      const pl = this.planShortLine(plan && plan.buckets);
      if (pl) banner += '\n📋 ' + pl;
      text = banner + '\n\n' + text;
    }
    const warn = this.budgetWarnings(rows);
    // ⏰ v49: تسجيل متأخر جوه الدورة → تحذير فوري، والعداد بيتحدث من نفسه
    const late = this.lateLogWarning(rows);
    if (late) text += '\n\n' + late;
    // ℹ️ v49: حركات بتواريخ قبل الدورة → طمأنة إن العداد مش هيتأثر بيها
    const outNote = this.outOfCycleNote(rows);
    if (outNote) text += '\n' + outNote;
    // v53.3: no trailing runway line after a save (owner request). The counter lives in
    //    /runway, /cycle and the nightly digest; replies stay short.
    if (warn) text += '\n\n' + warn;
    return text;
  }

  // 💰 v49: ربط المخصص · الصرف على غرض ليه مظروف بيفك جزء من المحجوز
  //    (earmark_out) بقدر المبلغ أو رصيد المظروف (اللي أقل)، فالخصم يحصل
  //    مرة واحدة: مرة كمحجوز ومرة كمصروف، مش الاتنين مع بعض.
  //    المصدر 'earmark:موبايل' أو اسم الغرض لوحده · لو المظروف مش موجود
  //    أو رصيده صفر → المصدر بيرجع '' (على العداد) من غير أي مفاجآت.
  linkEarmarks(transactions) {
    const marks = this.holdsBook().marks;   // {الغرض: {EGP: رصيد}}
    const extra = [];
    let warning = '';
    (transactions || []).forEach(t => {
      if (t.kind !== 'expense') return;
      let purpose = '';
      if (String(t.source).indexOf('earmark:') === 0) purpose = t.source.slice(8).trim();
      else if (t.source) purpose = this.findEnvelope(marks, t.source) || '';
      if (!purpose) { t.source = ''; return; }
      const cur = t.currency || 'EGP';
      const bal = (marks[purpose] && marks[purpose][cur]) || 0;
      if (bal < 0.5) { t.source = ''; return; }   // المظروف فضي → عداد عادي
      if (t.amount > bal && !warning)
        warning = this.t('spendOverEnvelope',
          { bal: TextUtils.fmt(bal), diff: TextUtils.fmt(t.amount - bal) });
      const rel = Math.min(bal, t.amount);
      extra.push(new Transaction({
        date: t.date, amount: rel, kind: 'earmark_out',
        category: purpose, currency: cur, note: '',
        rawText: t.rawText, messageId: t.messageId
      }));
      t.source = 'earmark:' + purpose;
      marks[purpose][cur] = bal - rel;   // الرصيد بيتحدث للي سطر بعده في نفس الدفعة
    });
    return { rows: transactions, extra: extra, warning: warning };
  }

  // 🔎 مطابقة اسم الغرض: مسافات زايدة أو حالة مختلفة مش مشكلة
  findEnvelope(marks, name) {
    const want = String(name || '').trim().toLowerCase();
    if (!want) return '';
    const hit = Object.keys(marks).filter(function (k) {
      return String(k).trim().toLowerCase() === want;
    })[0];
    return hit || '';
  }

  // ⏰ v49: تحذير التسجيل المتأخر · حركة بتاريخ قديم جوه الدورة معناها إن
  //    السماح اليومي اللي كنت شايفه طول الفترة دي كان أعلى من الحقيقة.
  //    العداد بيتحدث تلقائياً (بيتقاس من الشيت)، بس لازم تعرف إن حصل.
  lateLogWarning(transactions) {
    const rw = this.runway ? this.runway.getActive() : null;
    const days = CONFIG.LATE_LOG_DAYS || 2;
    const late = (transactions || []).filter(t =>
      t.kind === 'expense' && t.date <= DateUtils.today(-days) &&
      (!rw || (t.date >= rw.start && t.date <= rw.end)));
    if (!late.length) return '';
    const oldest = late.reduce(function (a, b) { return a.date < b.date ? a : b; });
    const diff = Math.max(1, Math.round(
      (new Date(DateUtils.today()) - new Date(oldest.date)) / 86400000));
    return '⏰ ' + this.t('lateLogWarn', { d: diff, date: DateUtils.shortDate(oldest.date) });
  }

  // ℹ️ v49: حركة بتاريخ قبل بداية الدورة → طمأنة إن العداد مش هيتأثر
  outOfCycleNote(transactions) {
    const rw = this.runway ? this.runway.getActive() : null;
    if (!rw) return '';
    const old = (transactions || []).some(t => t.date && t.date < rw.start);
    return old ? 'ℹ️ ' + this.t('outOfCycle', { start: DateUtils.shortDate(rw.start) }) : '';
  }

  // التحذيرات للمصاريف بس، السلف عمرها ما تنقص من الميزانية
  // 💱 v48: الميزانية بالعملة الأساسية بس · مصاريف الدولار مش بتدخل في حد الجنيه
  budgetWarnings(transactions) {
    const limits = this.budgets.getAll();
    if (!Object.keys(limits).length) return '';
    const base = CONFIG.BASE_CURRENCY || 'EGP';
    const prefix = DateUtils.month(), spent = {};
    this.tx.getAll().forEach(t => {
      if (t.kind === 'expense' && t.date.startsWith(prefix) && (t.currency || base) === base)
        spent[t.category] = (spent[t.category] || 0) + t.amount;
    });
    const warns = [];
    transactions.filter(t => t.kind === 'expense').forEach(t => {
      const limit = limits[t.category];
      if (!limit) return;
      const pct = (spent[t.category] || 0) / limit * 100;
      if (pct >= 100) warns.push('🚨 ' + t.category + ': ' + this.t('overBudget') + ' ' +
        TextUtils.fmt(spent[t.category]) + ' ' + this.t('of') + ' ' + TextUtils.fmt(limit));
      else if (pct >= 80) warns.push('⚠️ ' + t.category + ': ' + this.t('nearBudget') + ' ' +
        Math.round(pct) + '% ' + this.t('ofBudget') + ' ' + TextUtils.fmt(limit));
    });
    return warns.join('\n');
  }
    // ✈️ العداد: باقي كام من الفلوس اللي لازم تكفيك لحد تاريخ معين
  runwayStatus() {
    // v53.3: the counter is CASH-HONEST. Until now it only saw salary in and expenses out,
    //    so debt repayments (12,050 in the owner's 11-30 cycle) and money lent out never
    //    left the counter, and the allowance said 838/day while 375/day was the truth.
    //    Money in the pocket = income + collected debts - expenses - debt repayments -
    //    money lent out - EGP holds/earmarks. Loans stay OUTSIDE the counter by design
    //    (v49): borrowed money is a liability, and the purchase paid with it
    //    (source=loan) is reported but never counted, so the pair nets to nothing
    //    whether or not the loan row sits inside the cycle. spentSince (burn) stays
    //    consumption-only because it describes pace, not cash.
    const rw = this.runway ? this.runway.getActive() : null;
    if (!rw) return null;
    const base = CONFIG.BASE_CURRENCY || 'EGP';
    let inSince = 0, spentSince = 0, loanFunded = 0, debtNet = 0, holdNet = 0, markNet = 0;
    this.tx.getAll().forEach(t => {
      if (t.date < rw.start || t.date > rw.end) return;
      if ((t.currency || base) !== base) return;          // العداد بالجنيه · الباقي خانات مستقلة
      if (t.kind === 'income') inSince += t.amount;
      else if (t.kind === 'expense') {
        // 💰 v49: a purchase paid with borrowed money is outside the counter and the plan
        if (t.source === 'loan') loanFunded += t.amount;
        else spentSince += t.amount;
      }
      else if (t.kind === 'repay_out') debtNet -= t.amount;   // 💳 debt service leaves the pocket
      else if (t.kind === 'loan_out') debtNet -= t.amount;    // 💸 money lent to someone
      else if (t.kind === 'repay_in') debtNet += t.amount;    // 🔵 money came back
      // loan_in, *_off: outside the counter by design
      else if (t.kind === 'hold_in') holdNet += t.amount;
      else if (t.kind === 'hold_out') holdNet -= t.amount;
      else if (t.kind === 'earmark') markNet += t.amount;
      else if (t.kind === 'earmark_out') markNet -= t.amount;
    });
    const reserved = Math.max(0, holdNet) + Math.max(0, markNet);
    const remaining = inSince + debtNet - spentSince - reserved;
    const today = DateUtils.today();
    const daysLeft = Math.max(0, Math.round((new Date(rw.end) - new Date(today)) / 86400000) + 1);
    const elapsed = Math.max(1, Math.round((new Date(today) - new Date(rw.start)) / 86400000) + 1);
    const allowed = remaining / Math.max(daysLeft, 1);
    const burn = spentSince / elapsed;
    return { remaining: remaining, daysLeft: daysLeft, allowed: allowed, burn: burn,
             icon: burn <= allowed ? '🟢' : '🔴', end: rw.end, start: rw.start,
             inSince: inSince, spentSince: spentSince, reserved: reserved,
             debtNet: debtNet, loanFunded: loanFunded };   // every figure the report shows
  }

  runwayLine() {
    const st = this.runwayStatus();
    if (!st) return '';
    // ✈️ سطر هادي: باقي وسماح بس (القبض الكامل في /runway) + تاريخ من غير سنة
    // ✨ v51: الأرقام عريضة · كل رسايل الرد بتيجي HTML
    return this.t('runwayLine', { left: '<b>' + TextUtils.fmt(st.remaining) + '</b>',
                                   daily: '<b>' + TextUtils.fmt(st.allowed) + '</b>',
                                   end: DateUtils.shortDate(st.end), icon: st.icon });
  }

  // ⏳ v48: مفيش عداد شغال = مفيش دورة، والرسالة بترشد لـ /salary مش /runway اليدوي
  cycleReport() {
    const rw = this.runway ? this.runway.getActive() : null;
    if (!rw) return this.t('cycleNone');
    const label = this.t('cycleTitle', { start: DateUtils.shortDate(rw.start),
                                         end: DateUtils.shortDate(rw.end) });
    let out = this.report(label, d => d >= rw.start && d <= rw.end);
    // ✈️ خطة الصرف + صحة العداد تحت التقرير (v53.3: the «الباقي» figure rides in the health line)
    const plan = this.runwayPlanStatus();
    if (plan) {
      out += '\n📋 ' + this.planShortLine(plan.buckets);
      const overs = plan.buckets.filter(b => b.over);
      if (overs.length) out += '\n' + this.t('planOver') + ': ' +
        overs.map(b => b.label + ' +' + TextUtils.fmt(b.spent - b.budget) + 'ج').join(' · ');
    }
    // 🩺 v52: مؤشرات صحة الدورة (جدول 9 في خطة التصميم) تحت الخطة
    out += this.cycleHealth();
    return out;
  }

  // 🩺 v52: صحة الدورة · معدل الحرق مقابل السماح + توقع آخر الدورة + خدمة الدين
  //    (نفس أرقام /plan auto بس لصيقة بالواقع: من حركة الدورة الفعلية مش من التوقع)
  cycleHealth() {
    const st = this.runwayStatus();
    if (!st) return '';
    let out = '\n\n🩺 <b>' + this.t('cycleHealthTitle') + '</b>';
    out += '\n' + this.t('cycleBurnLine', {
      burn: '<b>' + TextUtils.fmt(st.burn) + '</b>',
      allow: TextUtils.fmt(st.allowed), icon: st.icon,
      left: '<b>' + TextUtils.fmt(st.remaining) + '</b>' });
    // التوقع: لو مشيت بنفس معدلك الحالي، فاضل كام آخر الدورة
    const proj = st.remaining - Math.max(0, st.burn - st.allowed) * st.daysLeft;
    out += '\n' + this.t('cycleProjLine', {
      v: '<b>' + TextUtils.fmt(proj) + '</b>', icon: proj >= 0 ? '🟢' : '🔴' });
    // 💳 DTI: سداد الديون جوه الدورة ÷ دخل الدورة (المستهدف أقل من 25%)
    const rw = this.runway.getActive();
    let repay = 0;
    this.tx.getAll().forEach(t => {
      if (t.kind === 'repay_out' && t.currency === (CONFIG.BASE_CURRENCY || 'EGP') &&
          t.date >= rw.start && t.date <= rw.end) repay += t.amount;
    });
    if (st.inSince > 0)
      out += '\n' + this.t('planMetricDti', { pct: Math.round(repay / st.inSince * 100) });
    return out;
  }

  // ↩️ v51: /undo بقى إلغاء مش مسح · آخر مجموعة حية تتلغى بصفوف إلغاء،
  //    الأصل بيفضل في الشيت والفلوس بترجع في كل الحسابات (نفس محرك «امسح» بالريبلاي)
  undo() {
    const group = this.tx.lastLiveGroup();
    if (!group) return this.t('nothingToUndo');
    this.tx.voidGroup(group.rows, group.mid, '');
    const lang = this.i18n.get();
    let text = '↩️ <b>' + this.t('undone') + '</b>:\n' +
      group.rows.map(o => (o.tx || o).displayLine(lang)).join('\n') + '\n' +
      this.t('voidNote');
    return text;   // v53.3: no trailing runway line
  }

  // 💱 v47: رصيد شخص بأكثر من عملة: «2,150 EGP + 28.66 USD» · كل عملة لوحدها ومفيش تحويل
  curLine(bal) {
    return Object.keys(bal)
      .filter(c => Math.abs(bal[c]) >= 0.5)
      .map(c => TextUtils.fmt(bal[c]) + ' ' + c)
      .join(' + ');
  }

  // 💳 دفتر الديون: رصيد لكل شخص، وكل عملة بتتحسب لوحدها
  debtBook() {
    const owed = {}, due = {};
    this.tx.getAll().forEach(t => {
      const cur = t.currency || 'EGP';
      const put = (obj, delta) => {
        obj[t.category] = obj[t.category] || {};
        obj[t.category][cur] = (obj[t.category][cur] || 0) + delta;
      };
      if (t.kind === 'loan_in' || t.kind === 'loan_in_off') put(owed, t.amount);
      if (t.kind === 'repay_out') put(owed, -t.amount);
      if (t.kind === 'loan_out' || t.kind === 'loan_out_off') put(due, t.amount);
      if (t.kind === 'repay_in') put(due, -t.amount);
    });
    return { owed: owed, due: due };
  }

  debtsReport() {
    const book = this.debtBook();
    const fmtSide = (obj) => Object.keys(obj)
      .map(p => ({ p: p, bal: obj[p] }))
      .filter(x => Object.keys(x.bal).some(c => Math.abs(x.bal[c]) >= 0.5))
      .map(x => Object.keys(x.bal).every(c => x.bal[c] <= 0.5)
        ? '• ' + TextUtils.esc(x.p) + ': ' + this.t('settledMark')
        : '• ' + TextUtils.esc(x.p) + ': ' + this.curLine(x.bal))
      .join('\n');
    const owedLines = fmtSide(book.owed);
    const dueLines = fmtSide(book.due);
    if (!owedLines && !dueLines) return this.t('noDebts');

    // ⚖️ الفرق بيتحسب لكل عملة لوحدها (من غير خلط جنيه بدولار)
    const nets = {};
    const collect = (obj, side) => Object.keys(obj).forEach(p => Object.keys(obj[p]).forEach(c => {
      const v = obj[p][c];
      if (!(v >= 0.5)) return;
      nets[c] = nets[c] || { owed: 0, due: 0 };
      nets[c][side] += v;
    }));
    collect(book.owed, 'owed');
    collect(book.due, 'due');
    const netLines = Object.keys(nets).map(c => {
      if (nets[c].owed > nets[c].due)
        return this.t('netOwedMore') + ' ' + TextUtils.fmt(nets[c].owed - nets[c].due) + ' ' + c;
      if (nets[c].due > nets[c].owed)
        return this.t('netDueMore') + ' ' + TextUtils.fmt(nets[c].due - nets[c].owed) + ' ' + c;
      return null;
    }).filter(Boolean);

    let text = '💳 <b>Debt Book · ' +
      (this.i18n.get() === 'ar' ? 'دفتر الديون' : 'All time') + '</b>\n\n';
    text += this.t('owedTitle') + '\n' + (owedLines || '-') + '\n\n';
    text += this.t('dueTitle') + '\n' + (dueLines || '-') + '\n\n';
    if (netLines.length) text += netLines.join('\n');
    else text += this.t('netBalanced');
    return text;
  }

  // 🤝✋ v47: الأمانات (فلوس الناس معايا) والمخصصات (فلوسي المحجوزة لغرض)
  holdsBook() {
    const holds = {}, marks = {};
    this.tx.getAll().forEach(t => {
      const cur = t.currency || 'EGP';
      if (t.kind === 'hold_in' || t.kind === 'hold_out') {
        holds[t.category] = holds[t.category] || {};
        holds[t.category][cur] = (holds[t.category][cur] || 0) + (t.kind === 'hold_in' ? t.amount : -t.amount);
      } else if (t.kind === 'earmark' || t.kind === 'earmark_out') {
        marks[t.category] = marks[t.category] || {};
        marks[t.category][cur] = (marks[t.category][cur] || 0) + (t.kind === 'earmark' ? t.amount : -t.amount);
      }
    });
    return { holds: holds, marks: marks };
  }

  holdsReport() {
    const book = this.holdsBook();
    const side = (obj, title) => {
      const lines = Object.keys(obj)
        .map(p => ({ p: p, bal: obj[p] }))
        .filter(x => Object.keys(x.bal).some(c => x.bal[c] >= 0.5))
        .map(x => '• ' + TextUtils.esc(x.p) + ': ' + this.curLine(x.bal))
        .join('\n');
      return lines ? title + '\n' + lines : '';
    };
    const h = side(book.holds, this.t('holdsTitle'));
    const mk = side(book.marks, this.t('marksTitle'));
    if (!h && !mk) return this.t('holdsNone');
    return (h ? h + '\n\n' : '') + mk;
  }

  // 💰 v49: المظاريف · لكل مخصص: اتحجز كام · اتصرف منه كام · باقي كام،
  //    وللأمانات الرصيد بس (بتترجع لصاحبها زي ما هي). اللي خلص بيتعرض
  //    مشطوب عشان تشوف تاريخ المظروف لا تحتاج تفكركتش.
  envelopesReport() {
    const book = this.holdsBook();
    const setBy = {}, spentBy = {};   // اتحجز / اتصرف لكل غرض وكل عملة
    this.tx.getAll().forEach(t => {
      if (t.kind !== 'earmark' && t.kind !== 'earmark_out') return;
      const cur = t.currency || 'EGP';
      const box = (t.kind === 'earmark' ? setBy : spentBy);
      box[t.category] = box[t.category] || {};
      box[t.category][cur] = (box[t.category][cur] || 0) + t.amount;
    });

    const holdsLines = Object.keys(book.holds)
      .filter(p => Object.keys(book.holds[p]).some(c => book.holds[p][c] >= 0.5))
      .map(p => '• ' + TextUtils.esc(p) + ': ' + this.curLine(book.holds[p]))
      .join('\n');

    const markLines = Object.keys(setBy).map(p => {
      const bal = book.marks[p] || {};
      const has = Object.keys(bal).some(c => Math.abs(bal[c]) >= 0.5);
      const line = '• ' + TextUtils.esc(p) + ': ' +
        (has ? this.curLine(bal) : this.t('envEmpty')) + '\n    ' +
        this.t('envDetail', {
          set: this.curLine(setBy[p] || {}),
          spent: this.curLine(spentBy[p] || {}) || '0' });
      return has ? line : '▪️ ' + line.slice(2);   // المظروف الفاضي أخف
    }).join('\n');

    if (!holdsLines && !markLines) return this.t('holdsNone');
    let text = '💰 <b>' + this.t('envTitle') + '</b>\n\n';
    if (holdsLines) text += this.t('holdsTitle') + '\n' + holdsLines + '\n\n';
    if (markLines) text += this.t('marksTitle') + '\n' + markLines;
    return text;
  }

  // 📋 v47: نسب الخطة من RUNWAY_PLAN property لو محفوظة صح، وإلا افتراض CONFIG
  runwayPlan() {
    let pcts = null;
    try {
      pcts = JSON.parse(PropertiesService.getScriptProperties().getProperty('RUNWAY_PLAN') || 'null');
    } catch (e) { pcts = null; }
    const base = CONFIG.RUNWAY_PLAN || [];
    if (Array.isArray(pcts) && pcts.length === base.length &&
        pcts.every(n => Number(n) > 0) &&
        Math.abs(pcts.reduce((s, n) => s + Number(n), 0) - 100) < 0.01) {
      return base.map((b, i) => Object.assign({}, b, { pct: Number(pcts[i]) }));
    }
    return base;
  }

  // 📋 خطة الصرف للعداد الشغال: ميزانية كل مجموعة + المصروف الفعلي عليها
  runwayPlanStatus() {
    const rw = this.runway ? this.runway.getActive() : null;
    if (!rw) return null;
    const st = this.runwayStatus();
    if (!st || st.inSince <= 0) return null;
    const spentByCat = {};
    this.tx.getAll().forEach(t => {
      if (t.kind !== 'expense' || t.date < rw.start || t.date > rw.end) return;
      if (t.currency !== 'EGP') return;          // الخطة بالجنيه
      if (t.source === 'loan') return;           // 💰 v49: مشتريات السلفة بره خطة المرتب
      spentByCat[t.category] = (spentByCat[t.category] || 0) + t.amount;
    });
    const buckets = this.runwayPlan().map(b => {
      const budget = st.inSince * b.pct / 100;
      const spent = b.cats.reduce((s, c) => s + (spentByCat[c] || 0), 0);
      return { key: b.key, label: b.label, pct: b.pct, budget: budget, spent: spent,
               over: budget > 0 && spent > budget };
    });
    return { income: st.inSince, buckets: buckets };
  }

  // 📋 سطر الخطة المختصر اللي بيظهر مع فتح العداد: «أساسيات 8,250 · صحة 750 · ...»
  planShortLine(buckets) {
    if (!buckets || !buckets.length) return '';
    return buckets.map(b => b.label + ' ' + TextUtils.fmt(b.budget)).join(' · ');
  }

  // 💱 v48: كل تقرير فترة بقى بعملتين: الأساس في الأرقام الرئيسية، والباقي أسطر مستقلة
  //    مفيش أي تحويل ولا دمج: 100 EGP + 28.66 USD عمرهم ما يبقوا 128.66
  report(label, matchFn) {
    const rows = this.tx.getAll().filter(t => matchFn(t.date));
    if (!rows.length) return label + '\n' + this.t('noData');
    const base = CONFIG.BASE_CURRENCY || 'EGP';
    let income = 0, expense = 0;
    let loanIn = 0, repayOut = 0, loanOut = 0, repayIn = 0;
    const byCat = {};
    let debtCash = 0, loanFunded = 0;   // v53.4: net must match the cash-honest runway (income - expense alone lied: +21,810 while 9,760 was true). Loans taken stay OUT (v49, like the runway); loan-funded purchases are cash out against them, so both are excluded and the pair can never phantom.
    const others = {};   // العملات التانية: دخل/صرف/حركة ديون لوحدها
    rows.forEach(t => {
      const cur = t.currency || base;
      if (cur !== base) {
        const o = others[cur] = others[cur] || { income: 0, expense: 0, debt: 0 };
        if (t.kind === 'income') o.income += t.amount;
        else if (t.kind === 'expense') o.expense += t.amount;
        else if (t.kind === 'loan_in' || t.kind === 'loan_in_off') o.debt += t.amount;
        else if (t.kind === 'repay_out') o.debt -= t.amount;
        else if (t.kind === 'loan_out' || t.kind === 'loan_out_off') o.debt -= t.amount;
        else if (t.kind === 'repay_in') o.debt += t.amount;
        return;
      }
      if (t.kind === 'income') income += t.amount;
      else if (t.kind === 'expense') {
        if (t.source === 'loan') { loanFunded += t.amount; return; }   // خارج الصافي والصرف
        expense += t.amount;
        byCat[t.category] = (byCat[t.category] || 0) + t.amount;
      }
      else if (t.kind === 'loan_in')   loanIn += t.amount;    // معروض في قسم الديون بس
      else if (t.kind === 'repay_out') { repayOut += t.amount; debtCash -= t.amount; }
      else if (t.kind === 'loan_out')  { loanOut += t.amount;  debtCash -= t.amount; }
      else if (t.kind === 'repay_in')  { repayIn += t.amount;  debtCash += t.amount; }
    });

    let out = '📊 ' + label + '\n\n' +
      this.t('income') + ': ' + TextUtils.fmt(income) + ' ' + base + '\n' +
      this.t('expense') + ': ' + TextUtils.fmt(expense) + ' ' + base + '\n' +
      // v53.4: الصافي كاش (نفس معادلة العداد): الدخل − الصرف + صافي الديون (الاستلالف وصرفه بره)
      (income + debtCash - expense >= 0 ? '🟢 ' : '🔴 ') + this.t('net') + ': ' +
      (income + debtCash - expense >= 0 ? '+' : '') + TextUtils.fmt(income + debtCash - expense) + ' ' + base + '\n';
    // v53.3: savings = income minus consumption minus debt service (loans are not savings,
    //    and a 86% "saving rate" in a cycle where 12,050 went to debts was a lie)
    if (income > 0) out += '🏦 ' + this.t('savingRate') + ': ' +
                           Math.round((income - expense - repayOut) / income * 100) + '%\n';

    if (loanFunded >= 0.5)
      out += '\n💰 ' + this.t('runwayLoan', { v: TextUtils.fmt(loanFunded) }) + '\n';
    if (loanIn + repayOut + loanOut + repayIn > 0) {
      out += '\n💳 ' + this.t('debtsPeriod') + '\n';
      if (loanIn)   out += '• ' + this.t('borrowed') + ': ' + TextUtils.fmt(loanIn) + '\n';
      if (repayOut) out += '• ' + this.t('repaid') + ': ' + TextUtils.fmt(repayOut) + '\n';
      if (loanOut)  out += '• ' + this.t('lent') + ': ' + TextUtils.fmt(loanOut) + '\n';
      if (repayIn)  out += '• ' + this.t('collected') + ': ' + TextUtils.fmt(repayIn) + '\n';
      out += this.t('debtsFull') + '\n';
    }

    // 💵 العملات التانية: سطر مستقل لكل عملة، من غير أي دمج
    Object.keys(others).sort().forEach(cur => {
      const o = others[cur];
      out += '\n' + this.t('otherCurLine', { cur: cur,
        in: TextUtils.fmt(o.income), out: TextUtils.fmt(o.expense),
        net: (o.income - o.expense >= 0 ? '+' : '') + TextUtils.fmt(o.income - o.expense) });
      if (o.debt) out += ' · استلاف: ' + TextUtils.fmt(o.debt) + ' ' + cur;
      out += '\n';
    });

    const cats = Object.keys(byCat).sort((a, b) => byCat[b] - byCat[a]);
    if (cats.length) {
      out += '\n' + this.t('distribution') + ':\n';
      cats.forEach(c => out += '• ' + c + ': ' + TextUtils.fmt(byCat[c]) +
        (expense ? ' (' + Math.round(byCat[c] / expense * 100) + '%)' : '') + '\n');
    }
    return out;
  }

// 🌙 الرسالة اليومية: عداد + ميزانية بكرة (النصوص كلها في STR)
  today() {
      const t0 = DateUtils.today();
      const WD = ['الأحد', 'الاتنين', 'التلات', 'الأربع', 'الخميس', 'الجمعة', 'السبت'];
      const dm = t0.slice(8, 10) + '/' + t0.slice(5, 7);
      const base = CONFIG.BASE_CURRENCY || 'EGP';

      let spent = 0, income = 0;
      const byCat = {};
      const otherSpent = {};   // 💱 v48: صرف العملات التانية النهارده، سطر لوحده
      this.tx.getAll().forEach(t => {
          if (t.date !== t0) return;
          if (t.kind === 'expense') {
            if ((t.currency || base) === base) {
              spent += t.amount; byCat[t.category] = (byCat[t.category] || 0) + t.amount;
            } else {
              const c = t.currency;
              otherSpent[c] = (otherSpent[c] || 0) + t.amount;
            }
          }
          else if (t.kind === 'income') income += t.amount;
      });
      const cats = Object.keys(byCat).sort((a, b) => byCat[b] - byCat[a]);

      const L = [];
      L.push('📅 ' + WD[new Date().getDay()] + ' ' + dm + ' ' +
          (spent ? this.t('dSpent', { v: TextUtils.fmt(spent) }) : this.t('dNoSpend')));
      cats.forEach(c => L.push('• ' + this.catLabel(c) + ': ' + TextUtils.fmt(byCat[c]) + 'ج'));
      Object.keys(otherSpent).sort().forEach(c =>
        L.push('💵 ' + c + ': ' + TextUtils.fmt(otherSpent[c])));
      if (income) L.push(this.t('dIncome', { v: TextUtils.fmt(income) }));

      const rw = this.runwayStatus();          // ✈️ نفس حسابات /runway بالظبط
      if (rw) {
          const e = String(rw.end);
          L.push('');
          L.push(this.t('dRemain', { end: e.slice(8, 10) + '/' + e.slice(5, 7), v: TextUtils.fmt(rw.remaining) }));
          L.push(this.t('dAllow', { v: TextUtils.fmt(rw.allowed), n: rw.daysLeft }));
          L.push(rw.burn <= rw.allowed ? this.t('dOnTrack') : this.t('dOverBurn', { v: TextUtils.fmt(rw.burn) }));
      } else {
          L.push('');
          // ⏳ v47: القديم خلص ≠ عمره ما اشتغل: الأول بينتظر المرتب، التاني بيعلّم على الأمر
          L.push(this.runway && this.runway.hasAny && this.runway.hasAny()
            ? this.t('dRunwayWait')
            : this.t('dNoRunway', { today: t0 }));
      }
      // 📋 v47: سطر واحد بس لو مجموعة عدّت نصيبها من الخطة
      const plan = this.runwayPlanStatus();
      if (plan) {
        const overs = plan.buckets.filter(b => b.over);
        if (overs.length) L.push(this.t('planOver') + ': ' +
          overs.map(b => b.label + ' +' + TextUtils.fmt(b.spent - b.budget) + 'ج').join(' · '));
      }
      return L.join('\n');
  }

  // أسماء التصنيفات بالعربي: من مفاتيح cat* في STR، مع fallback للاسم الأصلي
  catLabel(c) {
      try {
          const s = this.t('cat' + String(c).replace(/[^A-Za-z]/g, ''));
          return (s && String(s).indexOf('cat') !== 0) ? s : c;
      } catch (e) { return c; }
  }
  week()  { return this.report(this.t('last7'), d => d >= DateUtils.today(-6)); }
  month() { return this.report(this.t('thisMonth') + ' (' + DateUtils.month() + ')', d => d.startsWith(DateUtils.month())); }
  stats() { return this.monthlyTrend(3) + '\n\n' + this.report(this.t('thisMonth'), d => d.startsWith(DateUtils.month())); }

  monthlyTrend(n) {
    const data = this.tx.getAll(), lines = [];
    const base = CONFIG.BASE_CURRENCY || 'EGP';
    for (let i = n - 1; i >= 0; i--) {
      const p = DateUtils.month(-i);
      let inc = 0, exp = 0;
      const others = {};   // 💱 v48: كل عملة غير الأساسية بتظهر لوحدها جنب الشهر
      data.forEach(t => {
        if (!t.date.startsWith(p)) return;
        const cur = t.currency || base;
        if (cur !== base) {
          const o = others[cur] = others[cur] || { inc: 0, exp: 0 };
          if (t.kind === 'income') o.inc += t.amount;
          else if (t.kind === 'expense') o.exp += t.amount;
          return;
        }
        if (t.kind === 'income') inc += t.amount;
        else if (t.kind === 'expense') exp += t.amount;
      });
      let line = p + ': 💰 ' + TextUtils.fmt(inc) + ' | 💸 ' + TextUtils.fmt(exp) +
                 ' | ' + this.t('net') + ' ' + TextUtils.fmt(inc - exp);
      Object.keys(others).sort().forEach(cur => {
        const o = others[cur];
        line += ' | ' + cur + ' ' + TextUtils.fmt(o.inc) + '/' + TextUtils.fmt(o.exp);
      });
      lines.push(line);
    }
    return '📈 ' + this.t('lastMonths', { n: n }) + ':\n' + lines.join('\n');
  }

  // 🔝 v48: أعلى البنود بالعملة الأساسية، والعملات التانية سطر إجمالي لو ليها صرف الشهر ده
  topExpenses() {
    const base = CONFIG.BASE_CURRENCY || 'EGP';
    const rows = this.tx.getAll().filter(t => t.kind === 'expense' &&
      t.date.startsWith(DateUtils.month()) && (t.currency || base) === base);
    const otherRows = this.tx.getAll().filter(t => t.kind === 'expense' &&
      t.date.startsWith(DateUtils.month()) && (t.currency || base) !== base);
    if (!rows.length && !otherRows.length) return this.t('noExpenses');
    const byCat = {};
    rows.forEach(t => { byCat[t.category] = (byCat[t.category] || 0) + t.amount; });
    const sorted = Object.keys(byCat).sort((a, b) => byCat[b] - byCat[a]);
    let text = '🔝 <b>' + TextUtils.esc(this.t('topItems')) + ':</b>\n\n';
    sorted.slice(0, 5).forEach((cat, i) => {
      text += (i + 1) + '. <b>' + TextUtils.esc(cat) + '</b>: ' + TextUtils.fmt(byCat[cat]) + ' ' + base + '\n';
    });
    if (otherRows.length) {
      const byCur = {};
      otherRows.forEach(t => { byCur[t.currency] = (byCur[t.currency] || 0) + t.amount; });
      Object.keys(byCur).sort().forEach(c =>
        text += '💵 ' + c + ': ' + TextUtils.fmt(byCur[c]) + '\n');
    }
    return text;
  }

  budgetReport() {
    const base = CONFIG.BASE_CURRENCY || 'EGP';
    const limits = this.budgets.getAll();
    const cats = Object.keys(limits);
    if (!cats.length) return this.t('noBudgets');
    const prefix = DateUtils.month(), spent = {};
    this.tx.getAll().forEach(t => {
      if (t.kind === 'expense' && t.date.startsWith(prefix) && (t.currency || base) === base)
        spent[t.category] = (spent[t.category] || 0) + t.amount;
    });
    let text = '💼 ' + this.t('budgetFor') + ' ' + prefix + ':\n\n';
    cats.forEach(cat => {
      const limit = limits[cat], s = spent[cat] || 0;
      const pct = Math.min(Math.round(s / limit * 100), 100);
      const bars = '█'.repeat(Math.round(pct / 10)) + '░'.repeat(10 - Math.round(pct / 10));
      const icon = pct >= 100 ? '🚨' : pct >= 80 ? '⚠️' : '✅';
      text += icon + ' ' + cat + '\n' + bars + ' ' + pct + '%\n' +
              TextUtils.fmt(s) + ' / ' + TextUtils.fmt(limit) + '\n\n';
    });
    return text;
  }

  search(query) {
    if (!query || !query.trim()) return this.t('searchUsage');
    const q = query.toLowerCase();
    const rows = this.tx.getAll().filter(t =>
      t.category.toLowerCase().indexOf(q) !== -1 ||
      t.note.toLowerCase().indexOf(q) !== -1 ||
      t.rawText.toLowerCase().indexOf(q) !== -1);
    if (!rows.length) return '🔍 ' + this.t('noResults') + ': "' + query + '"';
    const totals = {};   // 💱 v48: الإجمالي لكل عملة لوحدها
    let text = '🔍 <b>' + this.t('searchResults') + ' ("' + TextUtils.esc(query) + '"):</b>\n\n';
    rows.slice(-10).reverse().forEach(t => {
      totals[t.currency] = (totals[t.currency] || 0) + t.amount;
      text += '• ' + t.date + ' [' + t.kind + '] ' + TextUtils.fmt(t.amount) + ' ' + t.currency +
              ' (' + TextUtils.esc(t.category) + ' - ' + TextUtils.esc(t.note || this.t('noNote')) + ')\n';
    });
    text += '\n💰 <b>' + this.t('total') + ':</b> ' +
      Object.keys(totals).map(c => TextUtils.fmt(totals[c]) + ' ' + c).join(' + ');
    return text;
  }

  lastFive() {
    const rows = this.tx.getAll();
    if (!rows.length) return this.t('noData');
    const lang = this.i18n.get();
    return this.t('last5') + ':\n' + rows.slice(-5).reverse().map(t => t.displayLine(lang)).join('\n');
  }

  toCsv() {
    const csv = this.tx.getAll().map(t =>
      [t.date, t.amount, t.currency, t.kind, t.category,
       '"' + String(t.note || '').replace(/"/g, '""') + '"'].join(','));
    return 'Date,Amount,Currency,Type,Category,Note\n' + csv.join('\n');
  }

    // سياق موسّع للـ AI: ملخص + آخر المعاملات بالتفاصيل
  compactContextForAi() {
    const all = this.tx.getAll();
    const rows = all.filter(t => t.date.startsWith(DateUtils.month()));
    let inc = 0, exp = 0;
    const byCat = {};
    rows.forEach(t => {
      if (t.kind === 'income') inc += t.amount;
      else if (t.kind === 'expense') {
        exp += t.amount;
        byCat[t.category] = (byCat[t.category] || 0) + t.amount;
      }
    });

    let s = 'This month: real income ' + TextUtils.fmt(inc) + ', expenses ' + TextUtils.fmt(exp);

    // التصنيفات
    const catKeys = Object.keys(byCat).sort((a, b) => byCat[b] - byCat[a]);
    if (catKeys.length) {
      s += '\nBy category: ' + catKeys.map(c => c + ' ' + TextUtils.fmt(byCat[c])).join(', ');
    }

    // 🔥 آخر 15 معاملة بالتفاصيل، ده اللي بيسمح للـ AI يجاوب أسئلة محددة
    const recent = all
      .filter(t => t.date.startsWith(DateUtils.month()) &&
                   t.kind !== 'loan_in_off' && t.kind !== 'loan_out_off')
      .slice(-15);
    if (recent.length) {
      s += '\n\nThis month transactions (oldest first):';
      recent.forEach(t => {
        s += '\n' + t.date + ' [' + t.kind + '] ' + TextUtils.fmt(t.amount) +
            ' ' + t.category + (t.note ? ' (' + t.note + ')' : '');
      });
    }

    // الديون (كل عملة لوحدها) + الأمانات والمخصصات
    const book = this.debtBook();
    const owed = Object.keys(book.owed)
      .filter(p => Object.keys(book.owed[p]).some(c => book.owed[p][c] >= 0.5))
      .map(p => p + ' ' + this.curLine(book.owed[p])).join(', ');
    const due = Object.keys(book.due)
      .filter(p => Object.keys(book.due[p]).some(c => book.due[p][c] >= 0.5))
      .map(p => p + ' ' + this.curLine(book.due[p])).join(', ');
    if (owed) s += '\nHe owes: ' + owed;
    if (due) s += '\nOwed to him: ' + due;

    // 🤝✋ v47: عشان الـ AI يعرف الفرق بين «استلفت منه» و«ساب عندي امانة»
    const hb = this.holdsBook();
    const hl = Object.keys(hb.holds)
      .filter(p => Object.keys(hb.holds[p]).some(c => hb.holds[p][c] >= 0.5))
      .map(p => p + ' ' + this.curLine(hb.holds[p])).join(', ');
    const ml = Object.keys(hb.marks)
      .filter(p => Object.keys(hb.marks[p]).some(c => hb.marks[p][c] >= 0.5))
      .map(p => p + ' ' + this.curLine(hb.marks[p])).join(', ');
    if (hl) s += '\nHolding for others (not his money): ' + hl;
    if (ml) s += '\nEarmarked (his money, reserved): ' + ml;

    return s + '.';
  }
}
