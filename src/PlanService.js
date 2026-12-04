// ═══════════════ خدمة الخطة التكيفية ═══════════════
// الطبقة: Domain · خطة الصرف اللي بتتعلم من دوراتك الفعلية (خطة التصميم §7)
// المحرك بيمشي على خطوات خطة التصميم الثمانية:
//   سداد ديون → ادخار → أساسيات وصحة من متوسط آخر 3 دورات + احتياطي →
//   عزومات وخروجات بنسب تاريخية → الفائض احتياطي (وأي زيادة آخر الدورة سداد إضافي) →
//   تقريب لـ 5% والمجموع 100% → والعجز بيتقلل بالترتيب: السداد للحد الأدنى،
//   الترفيه صفر، وبعدين تناسب الأساسيات والصحة مع أرضية للأساسيات.
// كل الأرقام قابلة للتعديل من Script Properties بـ ADAPTIVE_<KEY> من غير تعديل كود.
class PlanService {
  constructor(txRepo, runwayRepo, finance, props) {
    this.tx = txRepo; this.runway = runwayRepo; this.fin = finance;
    this.props = props || null;
  }

  // 🔧 قيمة الإعداد: Script Properties (ADAPTIVE_DEBT_PCT مثلاً) ← CONFIG.ADAPTIVE ← fallback
  opt(key, fallback) {
    try {
      const v = this.props ? this.props.getProperty('ADAPTIVE_' + key) : null;
      if (v !== null && v !== '' && isFinite(Number(v))) return Number(v);
    } catch (e) {}
    const c = CONFIG.ADAPTIVE || {};
    return isFinite(c[key]) ? c[key] : fallback;
  }

  // 📊 مجموعات الخطة التكيفية · عزومات وهدايا مع بعض (دمج v48) والمواصلات جوه الأساسيات (§4.1)
  static buckets() {
    return [
      { key: 'debt',    ar: 'سداد ديون',     en: 'Debt payoff',  cats: [] },
      { key: 'savings', ar: 'ادخار',         en: 'Savings',      cats: [] },
      { key: 'basics',  ar: 'أساسيات',       en: 'Basics',       cats: ['Food', 'Groceries', 'Utilities', 'Home', 'Transport', 'Other'] },
      { key: 'health',  ar: 'صحة',           en: 'Health',       cats: ['Health'] },
      { key: 'treats',  ar: 'عزومات وهدايا', en: 'Treats & gifts', cats: ['Gifts'] },
      { key: 'outings', ar: 'خروجات وشخصي',  en: 'Outings & personal', cats: ['Outings', 'Entertainment', 'Personal', 'Clothes', 'Education'] },
      { key: 'reserve', ar: 'احتياطي',       en: 'Reserve',      cats: [] }
    ];
  }

  // 📜 آخر دورات مقفولة (الصرف فيها اكتمل) مع دخل كل دورة وصرفها بالجنيه لكل تصنيف
  cyclesHistory(limit) {
    limit = limit || this.opt('HISTORY_CYCLES', 3);
    const rows = (this.runway.readAll() || [])
      .map(function (r) {
        return { start: DateUtils.normalizeIso(DateUtils.normalizeCell(r[1])),
                 end: DateUtils.normalizeIso(DateUtils.normalizeCell(r[2])) };
      })
      .filter(function (c) { return c.start && c.end && c.end < DateUtils.today(); })
      .sort(function (a, b) { return a.start < b.start ? 1 : -1; })
      .slice(0, limit);
    const txs = this.tx.getAll();
    return rows.map(function (c) {
      const spent = {};
      let income = 0;
      txs.forEach(function (t) {
        if (t.date < c.start || t.date > c.end) return;
        if (t.kind === 'income' && t.currency === 'EGP') income += t.amount;
        else if (t.kind === 'expense' && t.currency === 'EGP' && t.source !== 'loan')
          spent[t.category] = (spent[t.category] || 0) + t.amount;
      });
      return { start: c.start, end: c.end, income: income, spent: spent };
    });
  }

  // 💳 اللي عليا بالجنيه بس (الخطة بالجنيه) · اللي ليّا والدولار بيتذكروا في الملاحظات
  owedEgp() {
    let egp = 0, foreign = 0;
    try {
      const book = this.fin.debtBook();
      Object.keys(book.owed).forEach(function (p) {
        Object.keys(book.owed[p]).forEach(function (c) {
          const v = book.owed[p][c];
          if (c === 'EGP') egp += Math.max(0, v);
          else if (v >= 0.5) foreign++;
        });
      });
    } catch (e) {}
    return { egp: egp, foreign: foreign };
  }

  // 🧮 المحرك · يرجّع null لو مفيش مرتب نتقيس عليه، وإلا الخطة كاملة
  buildAdaptivePlan(salaryOverride) {
    const active = this.runway.getActive();
    const hist = this.cyclesHistory();
    const incomes = hist.map(function (c) { return c.income; }).filter(function (v) { return v > 0; });
    const salary = Math.max(0,
      (isFinite(Number(salaryOverride)) && Number(salaryOverride) > 0 ? Number(salaryOverride) : 0) ||
      (active ? active.amount : 0) ||
      (incomes.length ? incomes.reduce(function (a, b) { return a + b; }, 0) / incomes.length : 0));
    if (salary < 1) return null;

    const reservePct = this.opt('RESERVE_PCT', 15);
    const debts = this.owedEgp();
    const debtMin = this.opt('DEBT_MIN_EGP', 500);
    const warnings = [];

    // 1) خدمة الدين: أكبر قيمة بين الحد الأدنى و% من المرتب
    let D = debts.egp >= 0.5 ? Math.max(debtMin, salary * this.opt('DEBT_PCT', 25) / 100) : 0;
    // 2) الادخار
    const G = salary * this.opt('SAVINGS_PCT', 5) / 100;
    // 3-4) الأساسيات والصحة: متوسط الدورات الفعلية + احتياطي (من غير تاريخ: نسب افتراضية)
    const avg = {};
    const bk = PlanService.buckets();
    ['basics', 'health', 'treats', 'outings'].forEach(function (k) {
      const cats = bk.filter(function (b) { return b.key === k; })[0].cats;
      const vals = hist.map(function (c) {
        return cats.reduce(function (s, cat) { return s + (c.spent[cat] || 0); }, 0);
      }).filter(function (v) { return v > 0; });
      avg[k] = vals.length ? vals.reduce(function (a, b) { return a + b; }, 0) / vals.length : null;
    });
    let E = avg.basics !== null ? avg.basics * (1 + reservePct / 100)
                                : salary * this.opt('NO_HIST_BASICS_PCT', 45) / 100;
    let H = avg.health !== null ? avg.health * (1 + reservePct / 100)
                                : salary * this.opt('NO_HIST_HEALTH_PCT', 10) / 100;

    // 8) العجز: السداد للحد الأدنى الأول، وبعدين تناسب الأساسيات والصحة مع أرضية
    if (D + G + E + H > salary) {
      if (debts.egp >= 0.5 && D > debtMin) { D = debtMin; warnings.push('debtMin'); }
      const need = salary - D - G;
      if (need <= 0) { E = 0; H = 0; warnings.push('unbalanced'); }
      else if (E + H > need) {
        const floorE = salary * this.opt('BASICS_FLOOR_PCT', 30) / 100;
        const scale = need / (E + H);
        E = Math.max(E * scale, floorE);
        H = Math.max(0, need - E);
        warnings.push(E + H > need + 0.5 ? 'unbalanced' : 'tightened');
      }
    }

    // 5) العزومات والخروجات بنسب تاريخية، ومايتقفلوش الخطة
    const R = Math.max(0, salary - D - G - E - H);
    let T = avg.treats !== null ? avg.treats * (1 + reservePct / 100)
                                : salary * this.opt('NO_HIST_TREATS_PCT', 7) / 100;
    let O = avg.outings !== null ? avg.outings * (1 + reservePct / 100)
                                 : salary * this.opt('NO_HIST_OUTINGS_PCT', 8) / 100;
    if (T + O > R && T + O > 0) { const s = R / (T + O); T *= s; O *= s; }
    // 6) الفائض كله احتياطي · آخر الدورة اللي ما اتصرفش يتحول سداد إضافي
    const V = Math.max(0, R - T - O);

    // 7) تقريب النسب لأقرب 5% (أي مجموعة فيهامبلغ ليها 5% على الأقل)
    //    والاحتياطي بياخد الفرق عشان المجموع يفضل 100 بالظبط
    const amounts = { debt: D, savings: G, basics: E, health: H, treats: T, outings: O, reserve: V };
    const rows = bk.map(function (b) {
      const amt = amounts[b.key] || 0;
      let pct = amt < 1 ? 0 : Math.max(5, Math.round(amt / salary * 100 / 5) * 5);
      return { key: b.key, ar: b.ar, en: b.en, amount: amt, pct: pct };
    });
    let delta = 100 - rows.reduce(function (s, r) { return s + r.pct; }, 0);
    const ri = rows.filter(function (r) { return r.key === 'reserve'; })[0];
    ri.pct += delta;
    if (ri.pct < 0) {                       // الاحتياطي مش كفاية لتغطية التقريب → من أكبر مجموعة
      const biggest = rows.slice().sort(function (a, b) { return b.pct - a.pct; })[0];
      biggest.pct += ri.pct; ri.pct = 0;
    }
    rows.forEach(function (r) { r.amount = Math.round(salary * r.pct / 100); });

    const months = D >= 0.5 && debts.egp >= 0.5
      ? Math.round(debts.egp / D * 10) / 10 : null;
    return { salary: salary, rows: rows, warnings: warnings,
             debtTotal: debts.egp, foreignDebts: debts.foreign, monthsToClear: months };
  }

  // 🩺 مؤشرات الصحة (خطة التصميم §7.4): السماح الآمن، توقع نهاية الدورة،
  //    خدمة الدين، ونسبة الادخار · تغطية المخصصات بتيجي مع تبويب Plan
  healthMetrics(plan) {
    const out = { safeDaily: null, projected: null, daysLeft: null,
                  dtiPct: null, savingsPct: null };
    if (plan) {
      const by = {};
      plan.rows.forEach(function (r) { by[r.key] = r; });
      out.dtiPct = by.debt && by.debt.amount >= 0.5
        ? Math.round(by.debt.amount / plan.salary * 1000) / 10 : 0;
      out.savingsPct = by.savings ? Math.round(by.savings.amount / plan.salary * 1000) / 10 : 0;
    }
    try {
      const st = this.fin.runwayStatus();
      if (!st || !plan) return out;
      out.daysLeft = st.daysLeft;
      const livingCats = [];
      PlanService.buckets().forEach(function (b) {
        if (['basics', 'health', 'treats', 'outings'].indexOf(b.key) !== -1)
          livingCats.push.apply(livingCats, b.cats);
      });
      const by = {};
      plan.rows.forEach(function (r) { by[r.key] = r; });
      const livingBudget = ['basics', 'health', 'treats', 'outings']
        .reduce(function (s, k) { return s + (by[k] ? by[k].amount : 0); }, 0);
      let livingSpent = 0;
      this.tx.getAll().forEach(function (t) {
        if (t.kind !== 'expense' || t.currency !== 'EGP' || t.source === 'loan') return;
        if (t.date < st.start || t.date > st.end) return;
        if (livingCats.indexOf(t.category) !== -1) livingSpent += t.amount;
      });
      out.safeDaily = Math.max(0, livingBudget - livingSpent) / Math.max(1, st.daysLeft);
      // لو مشيت بالسماح الآمن بالظبط، العداد يقفل بكام (توقع استرشادي:
      // الحركات لمرة واحدة اللي حصلت خلاص محسوبة جوه remaining)
      out.projected = st.remaining - out.safeDaily * st.daysLeft;
    } catch (e) {}
    return out;
  }
}
