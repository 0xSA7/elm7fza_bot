// ═══════════════ خدمات المال ═══════════════
// الطبقة: Domain · التقارير + حسابات العداد + دفتر الديون + تحذيرات الميزانية
class FinanceService {
  constructor(txRepo, budgetRepo, langService, runwayRepo) {
    this.tx = txRepo; this.budgets = budgetRepo; this.i18n = langService; this.runway = runwayRepo || null;
  }
  t(key, params) { return I18n.t(key, this.i18n.get(), params); }

  save(transactions) {
    transactions.forEach(t => this.tx.add(t));
    // 🛫 v47: دخل والعداد مقفول/خلص → عداد شهر جديد يفتح لوحده من تاريخ القبض
    const opened = this.runway ? this.runway.maybeOpenFromIncome(
      transactions.filter(t => t.kind === 'income' && t.currency === 'EGP')) : null;
    const lang = this.i18n.get();
    const head = transactions.length === 1
      ? this.t('savedOne') : this.t('savedMany', { n: transactions.length });
    let text = '✅ ' + head + ':\n' + transactions.map(t => t.displayLine(lang)).join('\n');
    if (opened) {
      let banner = this.t('runwayAuto', { start: DateUtils.shortDate(opened.start),
                                         end: DateUtils.shortDate(opened.end) });
      const plan = this.runwayPlanStatus();
      const pl = this.planShortLine(plan && plan.buckets);
      if (pl) banner += '\n📋 ' + pl;
      text = banner + '\n\n' + text;
    }
    const warn = this.budgetWarnings(transactions);
    // ← الميثود الجاهزة اللي بترجع سطر العداد كامل (أو '' لو مفيش عداد)
    const rw = this.runwayLine();
    if (rw) text += '\n\n' + rw;
    if (warn) text += '\n\n' + warn;
    return text;
  }

  // التحذيرات للمصاريف بس، السلف عمرها ما تنقص من الميزانية
  budgetWarnings(transactions) {
    const limits = this.budgets.getAll();
    if (!Object.keys(limits).length) return '';
    const prefix = DateUtils.month(), spent = {};
    this.tx.getAll().forEach(t => {
      if (t.kind === 'expense' && t.date.startsWith(prefix))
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
    const rw = this.runway ? this.runway.getActive() : null;
    if (!rw) return null;
    let inSince = 0, spentSince = 0, holdNet = 0, markNet = 0;
    this.tx.getAll().forEach(t => {
      if (t.date < rw.start || t.date > rw.end) return;
      if (t.kind === 'income') inSince += t.amount;
      else if (t.kind === 'expense') spentSince += t.amount;
      // 🤝✋ v47: الأمانات والمخصصات بالجنيه بتتخصم من المتبقي (اللي مش بتاعك ماتصرفهوش)
      else if (t.kind === 'hold_in' && t.currency === 'EGP') holdNet += t.amount;
      else if (t.kind === 'hold_out' && t.currency === 'EGP') holdNet -= t.amount;
      else if (t.kind === 'earmark' && t.currency === 'EGP') markNet += t.amount;
      else if (t.kind === 'earmark_out' && t.currency === 'EGP') markNet -= t.amount;
    });
    const reserved = Math.max(0, holdNet) + Math.max(0, markNet);
    const remaining = inSince - spentSince - reserved;
    const today = DateUtils.today();
    const daysLeft = Math.max(0, Math.round((new Date(rw.end) - new Date(today)) / 86400000) + 1);
    const elapsed = Math.max(1, Math.round((new Date(today) - new Date(rw.start)) / 86400000) + 1);
    const allowed = remaining / Math.max(daysLeft, 1);
    const burn = spentSince / elapsed;
    return { remaining: remaining, daysLeft: daysLeft, allowed: allowed, burn: burn,
             icon: burn <= allowed ? '🟢' : '🔴', end: rw.end, start: rw.start,
             inSince: inSince, spentSince: spentSince, reserved: reserved };   // 💵 القبض والصرف والمحجوز مرجعين
  }

  runwayLine() {
    const st = this.runwayStatus();
    if (!st) return '';
    // ✈️ سطر هادي: باقي وسماح بس (القبض الكامل في /runway) + تاريخ من غير سنة
    return this.t('runwayLine', { left: TextUtils.fmt(st.remaining),
                                   daily: TextUtils.fmt(st.allowed),
                                   end: DateUtils.shortDate(st.end), icon: st.icon });
  }

  undo() {
    const tx = this.tx.deleteLast();
    if (!tx) return this.t('nothingToUndo');
    return '↩️ ' + this.t('undone') + ': ' + TextUtils.fmt(tx.amount) + ' ' +
           tx.currency + ' · ' + tx.category + (tx.note ? ' (' + tx.note + ')' : '');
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

  // التقرير العام: دخل حقيقي وصرف حقيقي، والديون حركة منفصلة
  report(label, matchFn) {
    const rows = this.tx.getAll().filter(t => matchFn(t.date));
    if (!rows.length) return label + '\n' + this.t('noData');
    let income = 0, expense = 0;
    let loanIn = 0, repayOut = 0, loanOut = 0, repayIn = 0;
    const byCat = {};
    rows.forEach(t => {
      if (t.kind === 'income') income += t.amount;
      else if (t.kind === 'expense') {
        expense += t.amount;
        byCat[t.category] = (byCat[t.category] || 0) + t.amount;
      }
      else if (t.kind === 'loan_in')   loanIn += t.amount;
      else if (t.kind === 'repay_out') repayOut += t.amount;
      else if (t.kind === 'loan_out')  loanOut += t.amount;
      else if (t.kind === 'repay_in')  repayIn += t.amount;
    });

    let out = '📊 ' + label + '\n\n' +
      this.t('income') + ': ' + TextUtils.fmt(income) + '\n' +
      this.t('expense') + ': ' + TextUtils.fmt(expense) + '\n' +
      (income - expense >= 0 ? '🟢 ' : '🔴 ') + this.t('net') + ': ' +
      (income - expense >= 0 ? '+' : '') + TextUtils.fmt(income - expense) + '\n';
    if (income > 0) out += '🏦 ' + this.t('savingRate') + ': ' +
                           Math.round((income - expense) / income * 100) + '%\n';

    if (loanIn + repayOut + loanOut + repayIn > 0) {
      out += '\n💳 ' + this.t('debtsPeriod') + '\n';
      if (loanIn)   out += '• ' + this.t('borrowed') + ': ' + TextUtils.fmt(loanIn) + '\n';
      if (repayOut) out += '• ' + this.t('repaid') + ': ' + TextUtils.fmt(repayOut) + '\n';
      if (loanOut)  out += '• ' + this.t('lent') + ': ' + TextUtils.fmt(loanOut) + '\n';
      if (repayIn)  out += '• ' + this.t('collected') + ': ' + TextUtils.fmt(repayIn) + '\n';
      out += this.t('debtsFull') + '\n';
    }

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

      let spent = 0, income = 0;
      const byCat = {};
      this.tx.getAll().forEach(t => {
          if (t.date !== t0) return;
          if (t.kind === 'expense') { spent += t.amount; byCat[t.category] = (byCat[t.category] || 0) + t.amount; }
          else if (t.kind === 'income') income += t.amount;
      });
      const cats = Object.keys(byCat).sort((a, b) => byCat[b] - byCat[a]);

      const L = [];
      L.push('📅 ' + WD[new Date().getDay()] + ' ' + dm + ' ' +
          (spent ? this.t('dSpent', { v: TextUtils.fmt(spent) }) : this.t('dNoSpend')));
      cats.forEach(c => L.push('• ' + this.catLabel(c) + ': ' + TextUtils.fmt(byCat[c]) + 'ج'));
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
    for (let i = n - 1; i >= 0; i--) {
      const p = DateUtils.month(-i);
      let inc = 0, exp = 0;
      data.forEach(t => {
        if (!t.date.startsWith(p)) return;
        if (t.kind === 'income') inc += t.amount;
        else if (t.kind === 'expense') exp += t.amount;
      });
      lines.push(p + ': 💰 ' + TextUtils.fmt(inc) + ' | 💸 ' + TextUtils.fmt(exp) +
                 ' | ' + this.t('net') + ' ' + TextUtils.fmt(inc - exp));
    }
    return '📈 ' + this.t('lastMonths', { n: n }) + ':\n' + lines.join('\n');
  }

  topExpenses() {
    const rows = this.tx.getAll().filter(t => t.kind === 'expense' && t.date.startsWith(DateUtils.month()));
    if (!rows.length) return this.t('noExpenses');
    const byCat = {};
    rows.forEach(t => { byCat[t.category] = (byCat[t.category] || 0) + t.amount; });
    const sorted = Object.keys(byCat).sort((a, b) => byCat[b] - byCat[a]);
    let text = '🔝 <b>' + TextUtils.esc(this.t('topItems')) + ':</b>\n\n';
    sorted.slice(0, 5).forEach((cat, i) => {
      text += (i + 1) + '. <b>' + TextUtils.esc(cat) + '</b>: ' + TextUtils.fmt(byCat[cat]) + ' EGP\n';
    });
    return text;
  }

  budgetReport() {
    const limits = this.budgets.getAll();
    const cats = Object.keys(limits);
    if (!cats.length) return this.t('noBudgets');
    const prefix = DateUtils.month(), spent = {};
    this.tx.getAll().forEach(t => {
      if (t.kind === 'expense' && t.date.startsWith(prefix))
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
    let total = 0;
    let text = '🔍 <b>' + this.t('searchResults') + ' ("' + TextUtils.esc(query) + '"):</b>\n\n';
    rows.slice(-10).reverse().forEach(t => {
      total += t.amount;
      text += '• ' + t.date + ' [' + t.kind + '] ' + TextUtils.fmt(t.amount) + ' ' + t.currency +
              ' (' + TextUtils.esc(t.category) + ' - ' + TextUtils.esc(t.note || this.t('noNote')) + ')\n';
    });
    return text + '\n💰 <b>' + this.t('total') + ':</b> ' + TextUtils.fmt(total) + ' EGP';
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
