// ═══════════════ Hybrid budget service ═══════════════
// Layer: Domain · the owner's hybrid system (v60, his 5/12 table): four methods in one
//   Zero-Based Budgeting  -> every pound of the window's income gets a job before it is spent
//   Pay Yourself First    -> the protected buckets (debt, emergency, goals, wealth) are
//                            allocated first; living spends only what is left
//   Envelope Budgeting    -> six independent envelopes, each with its allocation, its actual
//                            movement and an 80% warning line
//   Debt Avalanche        -> extra debt payments attack the costliest debt first; the cost
//                            is a monthly % per person, stored in the DEBT_RATES property
// The ratios default to the owner's table and are editable with
//   /budget 35 5 20 20 10 10 (the table's order) or /budget reset · BUDGET_RATIOS property.
// Actuals come from the sheet only: expenses by category (needs/luxury), repay_out (debt)
// and net earmarks (savings: earmark minus earmark_out, so /spend from an envelope never
// counts twice). EGP only; loan-funded purchases stay outside (the v49 rule).
class BudgetService {
  constructor(txRepo, runwayRepo, finance, props) {
    this.tx = txRepo; this.runway = runwayRepo; this.fin = finance;
    this.props = props || null;
  }

  // ── the six buckets · the owner's ratios from the BUDGET_RATIOS property when valid ──
  buckets() {
    const base = CONFIG.HYBRID.BUCKETS;
    let pcts = null;
    try {
      pcts = JSON.parse((this.props ? this.props.getProperty('BUDGET_RATIOS') : null) || 'null');
    } catch (e) { pcts = null; }
    if (Array.isArray(pcts) && pcts.length === base.length &&
        pcts.every(n => isFinite(Number(n)) && Number(n) >= 0) &&
        Math.abs(pcts.reduce((s, n) => s + Number(n), 0) - 100) < 0.01)
      return base.map((b, i) => Object.assign({}, b, { pct: Number(pcts[i]) }));
    return base.map(b => Object.assign({}, b));   // defaults, always a copy
  }

  // ✏️ six numbers in the table's order, each 0-100, summing to 100
  setRatios(nums) {
    const base = CONFIG.HYBRID.BUCKETS;
    if (!Array.isArray(nums) || nums.length !== base.length ||
        nums.some(n => !isFinite(Number(n)) || Number(n) < 0 || Number(n) > 100) ||
        Math.abs(nums.reduce((s, n) => s + Number(n), 0) - 100) > 0.01) return false;
    try {
      this.props.setProperty('BUDGET_RATIOS', JSON.stringify(nums.map(Number)));
    } catch (e) { return false; }
    return true;
  }

  resetRatios() {
    try { this.props.deleteProperty('BUDGET_RATIOS'); } catch (e) {}
  }

  // ── debt cost (the avalanche input) · a monthly % per person in the DEBT_RATES property ──
  rates() {
    let out = {};
    try {
      out = TextUtils.safeJson(String(
        (this.props ? this.props.getProperty('DEBT_RATES') : null) || '')) || {};
    } catch (e) { out = {}; }
    const clean = {};
    Object.keys(out).forEach(function (k) {
      const v = Number(out[k]);
      if (k && isFinite(v) && v > 0) clean[k] = v;   // 0 or junk = no cost
    });
    return clean;
  }

  // ⚔️ set (pct > 0) or clear (pct = 0) one person's monthly cost
  setRate(name, pct) {
    const n = canonicalPerson(String(name || '').trim());
    const v = Number(pct);
    if (!n || !isFinite(v) || v < 0) return false;
    const map = this.rates();
    if (v > 0) map[n] = v; else delete map[n];
    try { this.props.setProperty('DEBT_RATES', JSON.stringify(map)); } catch (e) { return false; }
    return true;
  }

  // ⚔️ the avalanche order: costliest first · rate desc, then balance desc · EGP debts only
  avalanche() {
    const rates = this.rates();
    const owed = this.fin.debtBook().owed;
    const rows = [];
    Object.keys(owed).forEach(function (p) {
      const bal = owed[p].EGP || 0;
      if (bal >= 0.5) rows.push({ name: p, balance: bal, rate: rates[p] || 0 });
    });
    rows.sort(function (a, b) { return (b.rate - a.rate) || (b.balance - a.balance); });
    return rows;
  }

  // ── the window: the active salary cycle when there is one, otherwise the calendar month ──
  window() {
    const rw = this.runway ? this.runway.getActive() : null;
    if (rw) return { start: rw.start, end: rw.end, isCycle: true };
    return { start: DateUtils.month() + '-01', end: DateUtils.today(), isCycle: false };
  }

  // 🧮 the allocation and the actuals · null when the window has no income to allocate
  status() {
    const w = this.window();
    const base = CONFIG.BASE_CURRENCY || 'EGP';
    let income = 0, repay = 0, saved = 0;
    const byCat = {};
    this.tx.getAll().forEach(function (t) {
      if (t.date < w.start || t.date > w.end) return;
      if ((t.currency || base) !== base) return;               // EGP only, like the plan
      if (t.kind === 'income') income += t.amount;
      else if (t.kind === 'expense') {
        if (t.source === 'loan') return;                       // borrowed purchases are not salary spending
        byCat[t.category] = (byCat[t.category] || 0) + t.amount;
      }
      else if (t.kind === 'repay_out') repay += t.amount;       // 💳 debt service
      else if (t.kind === 'earmark') saved += t.amount;         // ✋ money moved out of spending reach
      else if (t.kind === 'earmark_out') saved -= t.amount;     //    and a release gives it back
    });
    if (income < 1) return null;

    const buckets = this.buckets().map(function (b) {
      const allocated = income * b.pct / 100;
      const out = { key: b.key, label: b.label, en: b.en, pct: b.pct, protect: !!b.protect,
                    live: !!b.live, allocated: allocated, actual: null, used: null, mark: '' };
      if (b.cats) {                                            // a living envelope: spending vs allocation
        out.actual = b.cats.reduce(function (s, c) { return s + (byCat[c] || 0); }, 0);
        out.used = allocated > 0 ? out.actual / allocated * 100 : (out.actual > 0 ? -1 : 0);
        out.mark = out.used < 0 ? ' 🚨' : out.used >= 100 ? ' 🚨' : out.used >= 80 ? ' ⚠️' : ' ✅';
      } else if (b.key === 'debt') {                           // paying MORE than allocated is a win, never a red
        out.actual = repay;
        out.used = allocated > 0 ? repay / allocated * 100 : (repay > 0 ? -1 : 0);
        out.mark = out.used < 0 ? ' 💪' : out.used >= 100 ? ' 💪' : out.used >= 80 ? ' ✅' : ' ⏳';
      }
      return out;                                              // savings buckets: the target only
    });

    const sum = function (list, f) {
      return list.reduce(function (s, b) { return s + f(b); }, 0);
    };
    const prot = buckets.filter(function (b) { return b.protect; });
    const live = buckets.filter(function (b) { return b.live; });
    let remaining = null;
    if (w.isCycle) {
      try { const rs = this.fin.runwayStatus(); if (rs) remaining = rs.remaining; } catch (e) {}
    }
    return { window: w, income: income, buckets: buckets,
             pyfPct: Math.round(sum(prot, b => b.pct)), pyfAmt: sum(prot, b => b.allocated),
             livePct: Math.round(sum(live, b => b.pct)), liveAmt: sum(live, b => b.allocated),
             saveTarget: sum(prot.filter(b => b.key !== 'debt'), b => b.allocated),
             saved: saved, remaining: remaining };
  }

  // one envelope line (the savings targets and the spending lines have different shapes)
  lineFor(b, lang) {
    if (b.actual === null)
      return I18n.t('hybridTarget', lang, { label: b.label, pct: b.pct, v: TextUtils.fmt(b.allocated) });
    const verb = b.key === 'debt' ? I18n.t('hybridVerbRepaid', lang) : I18n.t('hybridVerbSpent', lang);
    const used = b.used === null ? '' :
      b.used < 0 ? I18n.t('hybridNoAlloc', lang) : Math.round(b.used) + '%';
    return I18n.t('hybridSpent', lang, { label: b.label, pct: b.pct, alloc: TextUtils.fmt(b.allocated),
      verb: verb, actual: TextUtils.fmt(b.actual), used: used, mark: b.mark });
  }

  // 🖨️ the full /budget reply
  report(lang) {
    const st = this.status();
    if (!st) return I18n.t('hybridNoIncome', lang);
    const w = st.window;
    const win = w.isCycle
      ? I18n.t('hybridWindowCycle', lang, { start: DateUtils.shortDate(w.start), end: DateUtils.shortDate(w.end) })
      : I18n.t('hybridWindowMonth', lang, { m: DateUtils.month() });
    let out = I18n.t('hybridTitle', lang, { window: win }) + '\n' +
      I18n.t('hybridIncome', lang, { v: TextUtils.fmt(st.income) });

    const prot = st.buckets.filter(function (b) { return b.protect; })
      .filter(function (b) { return b.allocated >= 0.5 || (b.actual || 0) >= 0.5; });
    const live = st.buckets.filter(function (b) { return b.live; })
      .filter(function (b) { return b.allocated >= 0.5 || (b.actual || 0) >= 0.5; });

    // 🛡️ Pay Yourself First: the protected block leads (that IS the method)
    if (prot.length) {
      out += '\n\n' + I18n.t('hybridPyf', lang, { pct: st.pyfPct, v: TextUtils.fmt(st.pyfAmt) });
      prot.forEach(b => { out += '\n' + this.lineFor(b, lang); });
      if (st.saveTarget >= 0.5)
        out += '\n' + I18n.t('hybridSavedNote', lang, {
          actual: TextUtils.fmt(Math.max(0, st.saved)), target: TextUtils.fmt(st.saveTarget) });
    }
    if (live.length) {
      out += '\n\n' + I18n.t('hybridLive', lang, { pct: st.livePct, v: TextUtils.fmt(st.liveAmt) });
      live.forEach(b => { out += '\n' + this.lineFor(b, lang); });
    }

    // ⚔️ the avalanche: only when there are debts; the order needs at least one cost
    const ava = this.avalanche();
    if (ava.length) {
      out += '\n\n' + I18n.t('hybridAvaTitle', lang);
      if (Object.keys(this.rates()).length) {
        ava.slice(0, 5).forEach((d, i) => {
          out += '\n' + (d.rate > 0
            ? I18n.t('hybridAvaLine', lang, { i: i + 1, name: TextUtils.esc(d.name), rate: d.rate,
                bal: TextUtils.fmt(d.balance), first: i === 0 ? ' ← ' + I18n.t('hybridAvaFirst', lang) : '' })
            : I18n.t('hybridAvaZero', lang, { i: i + 1, name: TextUtils.esc(d.name), bal: TextUtils.fmt(d.balance) }));
        });
      } else out += '\n' + I18n.t('hybridAvaHint', lang);
    }

    if (st.remaining !== null)
      out += '\n\n' + I18n.t('hybridReality', lang, { v: TextUtils.fmt(st.remaining) });
    return out + '\n\n' + I18n.t('hybridHint', lang);
  }

  // 🌙 one compact line for the nightly digest: the spending envelopes only, with their marks
  digestLine(lang) {
    const st = this.status();
    if (!st) return '';
    const parts = [];
    st.buckets.forEach(function (b) {
      if (b.used === null) return;
      const mark = b.mark || '';
      parts.push(b.label + ' ' + (b.used < 0 ? '∞' : Math.round(b.used) + '%') + mark);
    });
    return parts.length ? I18n.t('digestHybrid', lang, { parts: parts.join(' · ') }) : '';
  }
}
