// ═══════════════ Finance services ═══════════════
// Layer: Domain · reports + runway math + the debt book + budget warnings
class FinanceService {
  // 📅 v66: installRepo (the commitments event log) is optional so every pre-v66 sandbox
  //    and wiring keeps working unchanged; the board just reports an empty list without it
  // 📈 v69: vals (the investment valuations) rides the same way as the 6th optional dep
  constructor(txRepo, budgetRepo, langService, runwayRepo, installRepo, vals) {
    this.tx = txRepo; this.budgets = budgetRepo; this.i18n = langService; this.runway = runwayRepo || null;
    this.inst = installRepo || null;
    this.vals = vals || null;
  }
  t(key, params) { return I18n.t(key, this.i18n.get(), params); }

  save(transactions) {
    // 🤝 v71: the hold-return gate - a hold_out only ever closes an OPEN hold, and a
    //    return naming the money's recipient finds its true owner (the 14/12 incident:
    //    «رديت امانات عبدالرحمن ٣٠٠٠» became a phantom -3,000 under «عبدالرحمن» while
    //    «تيتة»'s «لعبد الرحمن» hold sat open). The ask is returned as the card text and
    //    NOTHING is written; every door (AI, /unhold, boards, /import, /history, the
    //    edit engine) shares this one gate. Atomic: all rows or none.
    const gated = guardHoldReturns(this.tx.getAll(), transactions);
    if (gated.ask) return this.t(gated.ask.key, gated.ask.params);
    transactions = gated.rows;
    // 💰 v49: linking first · an earmarked expense draws from the envelope and generates an earmark_out row
    const linked = this.linkEarmarks(transactions);
    const rows = linked.rows.concat(linked.extra);
    rows.forEach(t => this.tx.add(t));
    // 🛫 v47: income while the runway is closed/empty → a new monthly runway opens by itself from the pay date
    const opened = this.runway ? this.runway.maybeOpenFromIncome(
      rows.filter(t => t.kind === 'income' && t.currency === 'EGP')) : null;
    const lang = this.i18n.get();
    const head = rows.length === 1
      ? this.t('savedOne') : this.t('savedMany', { n: rows.length });
    // ✨ v51: bold head and bold amounts (save replies are HTML from now on)
    let text = '✅ <b>' + head + '</b>:\n' + rows.map(t => t.displayLine(lang)).join('\n');
    if (linked.warning) text += '\n' + linked.warning;
    // 🗂️ v51: an «Other» category from the AI → an edit hint instead of it standing there unnoticed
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
    // ⏰ v49: late logging inside the cycle → an immediate warning, and the counter refreshes itself
    const late = this.lateLogWarning(rows);
    if (late) text += '\n\n' + late;
    // ℹ️ v49: movements dated before the cycle → reassurance that the counter is unaffected
    const outNote = this.outOfCycleNote(rows);
    if (outNote) text += '\n' + outNote;
    // v53.3: no trailing runway line after a save (owner request). The counter lives in
    //    /runway, /cycle and the nightly digest; replies stay short.
    if (warn) text += '\n\n' + warn;
    // 🤝 v71: the reroute story - the card NAMES the owner and the remaining balance,
    //    so a redirect can never pass silently (the owner reads it before the sheet does)
    gated.rerouted.forEach(function (r) {
      const rest = Math.max(0, (holdsLedger(this.tx.getAll(), r.to).net[r.cur] || 0));
      text += '\n' + this.t('holdsReturnRerouted', {
        name: TextUtils.esc(r.from), holder: TextUtils.esc(r.to),
        reason: TextUtils.esc(r.reason), v: TextUtils.fmt(r.v),
        rest: TextUtils.fmt(rest) + ' ' + r.cur });
    }, this);
    return text;
  }

  // 💰 v49: earmark linking · spending on a purpose that has an envelope releases part of the reservation
  //    (earmark_out) by the amount or the envelope balance (whichever is smaller), so the deduction
  //    happens once: once as reserved and once as spent, never both.
  //    the source is 'earmark:<purpose>' or the purpose name alone · if the envelope does not exist
  //    or its balance is zero → the source becomes '' (on the counter) with no surprises.
  //    🛡️ v63: 'loan' and 'preauth:<purpose>' are foreign to the earmark engine: borrowed money
  //    must stay off the counter (its badge was silently stripped here before, so a loan-funded
  //    purchase wrongly entered the salary counter) and a captured preauth is already fully
  //    explained by its preauth_out release row. Neither source is ever rewritten here.
  //    💳 v67: 'card:<purpose>' is the same foreign family (the v63 incident's twin): a settled
  //    card purchase is already fully explained by its card_out release row, so the earmark
  //    engine must never rewrite it - locked by a regression test.
  linkEarmarks(transactions) {
    const marks = this.holdsBook().marks;   // {purpose: {EGP: balance}}
    const extra = [];
    let warning = '';
    (transactions || []).forEach(t => {
      if (t.kind !== 'expense') return;
      if (t.source === 'loan' || String(t.source).indexOf('preauth:') === 0 ||
          String(t.source).indexOf('card:') === 0) return;
      let purpose = '';
      if (String(t.source).indexOf('earmark:') === 0) purpose = t.source.slice(8).trim();
      else if (t.source) purpose = this.findEnvelope(marks, t.source) || '';
      if (!purpose) { t.source = ''; return; }
      const cur = t.currency || 'EGP';
      const bal = (marks[purpose] && marks[purpose][cur]) || 0;
      if (bal < 0.5) { t.source = ''; return; }   // envelope empty → normal counter spend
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
      marks[purpose][cur] = bal - rel;   // the balance updates for the next line in the same batch
    });
    return { rows: transactions, extra: extra, warning: warning };
  }

  // 🔎 purpose-name matching: extra spaces or different casing are fine
  findEnvelope(marks, name) {
    const want = String(name || '').trim().toLowerCase();
    if (!want) return '';
    const hit = Object.keys(marks).filter(function (k) {
      return String(k).trim().toLowerCase() === want;
    })[0];
    return hit || '';
  }

  // ⏰ v49: the late-logging warning · a movement with an old date inside the cycle means the
  //    daily allowance you were seeing all that time was higher than the truth.
  //    the counter refreshes automatically (it is measured from the sheet), but you must know it happened.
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

  // ℹ️ v49: a movement dated before the cycle start → reassurance that the counter is unaffected
  outOfCycleNote(transactions) {
    const rw = this.runway ? this.runway.getActive() : null;
    if (!rw) return '';
    const old = (transactions || []).some(t => t.date && t.date < rw.start);
    return old ? 'ℹ️ ' + this.t('outOfCycle', { start: DateUtils.shortDate(rw.start) }) : '';
  }

  // warnings for expenses only; a loan never eats the budget
  // 💱 v48: the budget is in the base currency only · USD expenses never enter the EGP limit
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
    // ✈️ the runway: how much is left of the money that must last until a given date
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
    let inSince = 0, spentSince = 0, loanFunded = 0, debtNet = 0, holdNet = 0, markNet = 0, preauthNet = 0,
        cardNet = 0, cashbackNet = 0, investNet = 0;
    this.tx.getAll().forEach(t => {
      if (t.date < rw.start || t.date > rw.end) return;
      if ((t.currency || base) !== base) return;          // the runway is EGP · other currencies are separate ledgers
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
      // 🅿️ v63: a merchant's hold reserves my money (available drops now), capture/release
      //    gives it back; the captured expense itself lands in spentSince like any real spend
      else if (t.kind === 'preauth') preauthNet += t.amount;
      else if (t.kind === 'preauth_out') preauthNet -= t.amount;
      // 💳 v68: a card purchase reserves the same way (the bill is coming), /cardpay settles
      //    and the real expense lands in spentSince; the cashback is money in that is never income
      else if (t.kind === 'card') cardNet += t.amount;
      else if (t.kind === 'card_out') cardNet -= t.amount;
      else if (t.kind === 'cashback') cashbackNet += t.amount;
      // 💰 v69: investing moves my money into an asset (out of the pocket, never consumption,
      //    so the burn rate stays honest), selling brings it back
      else if (t.kind === 'invest') investNet -= t.amount;
      else if (t.kind === 'divest') investNet += t.amount;
    });
    const reserved = Math.max(0, holdNet) + Math.max(0, markNet) + Math.max(0, preauthNet) +
                     Math.max(0, cardNet);
    const remaining = inSince + debtNet + investNet + cashbackNet - spentSince - reserved;
    const today = DateUtils.today();
    const daysLeft = Math.max(0, Math.round((new Date(rw.end) - new Date(today)) / 86400000) + 1);
    const elapsed = Math.max(1, Math.round((new Date(today) - new Date(rw.start)) / 86400000) + 1);
    const allowed = remaining / Math.max(daysLeft, 1);
    const burn = spentSince / elapsed;
    return { remaining: remaining, daysLeft: daysLeft, allowed: allowed, burn: burn,
             icon: burn <= allowed ? '🟢' : '🔴', end: rw.end, start: rw.start,
             inSince: inSince, spentSince: spentSince, reserved: reserved,
             debtNet: debtNet, loanFunded: loanFunded,
             holdNet: holdNet, markNet: markNet, preauthNet: preauthNet,
             cardNet: cardNet, cashbackNet: cashbackNet, investNet: investNet };   // v62: raw parts (zakat cash math · v63: preauth · v68: card · v69: invest)
  }

  runwayLine() {
    const st = this.runwayStatus();
    if (!st) return '';
    // ✈️ a calm line: left and allowance only (the full receipt is in /runway) + yearless date
    // ✨ v51: bold numbers · every reply message is HTML
    return this.t('runwayLine', { left: '<b>' + TextUtils.fmt(st.remaining) + '</b>',
                                   daily: '<b>' + TextUtils.fmt(st.allowed) + '</b>',
                                   end: DateUtils.shortDate(st.end), icon: st.icon });
  }

  // 🧪 v62: /whatif ±N · the same counter with a hypothetical shock (pure math, nothing is written)
  simulateCash(delta) {
    const st = this.runwayStatus();
    if (!st) return null;
    const d = Number(delta);
    if (!isFinite(d)) return null;
    const remaining = st.remaining + d;
    const allowed = remaining / Math.max(st.daysLeft, 1);
    const daysToZero = st.burn > 0 ? Math.max(0, Math.floor(remaining / st.burn)) : null;
    const projEnd = remaining - Math.max(0, st.burn - allowed) * st.daysLeft;
    return { remaining: remaining, allowed: allowed, daysToZero: daysToZero,
             projEnd: projEnd, base: st, delta: d };
  }

  // 🧪 v62: /whatif day N · how long the money lasts at a chosen daily rate
  simulateDaily(rate) {
    const st = this.runwayStatus();
    if (!st) return null;
    const r = Number(rate);
    if (!isFinite(r) || r <= 0) return null;
    return { days: Math.max(0, Math.floor(st.remaining / r)), rate: r,
             until: DateUtils.today(Math.max(0, Math.floor(st.remaining / r))), base: st };
  }

  // 🧪 v65: the net EGP-counter movement a batch of HYPOTHETICAL rows would cause:
  //    the /whatif free-text mode's calculator. It mirrors runwayStatus() per kind exactly
  //    (the counter's own bookkeeping, NOT the KINDS.cash pocket map: a hold_in enters
  //    the reserved bucket there and drops the available here), so simulating a batch
  //    here can never disagree with what recording it would really do to the counter:
  //    consumption and debt service out, income and returns in, reserves out and their
  //    releases in, borrowed money (loan_in) and loan-funded purchases outside by design
  //    (v49), other currencies their own separate ledgers. Pure: zero sheet access.
  rowsCashDelta(rows) {
    const base = CONFIG.BASE_CURRENCY || 'EGP';
    let delta = 0, foreign = 0;
    (rows || []).forEach(t => {
      if ((t.currency || base) !== base) { foreign++; return; }
      if (t.kind === 'income') delta += t.amount;
      else if (t.kind === 'expense') { if (t.source !== 'loan') delta -= t.amount; }
      else if (t.kind === 'repay_out' || t.kind === 'loan_out' ||
               t.kind === 'hold_in' || t.kind === 'earmark' || t.kind === 'preauth' ||
               t.kind === 'card' || t.kind === 'invest') delta -= t.amount;
      else if (t.kind === 'repay_in' || t.kind === 'hold_out' ||
               t.kind === 'earmark_out' || t.kind === 'preauth_out' ||
               t.kind === 'card_out' || t.kind === 'cashback' || t.kind === 'divest') delta += t.amount;
      // loan_in and *_off: outside the counter by design · void rows never carry cash
    });
    return { delta: delta, foreign: foreign };
  }

  // 🕌 v62: the zakat position from the sheet · cash on hand is the cash-honest counter
  //    with the earmarks back in (they are your money, only reserved); what people owe
  //    you counts, what you owe people is deducted; holds (others' money) never count
  //    🅿️ v63: an open preauth is your money too (the merchant owes you the service or the
  //    cash back), so it returns inside the zakat cash like an earmark
  //    💳 v68: an open card purchase is the reverse of a preauth: money you owe the bank.
  //    The reserved pocket already took it out of `remaining`, so the zakat cash needs no
  //    second subtraction - cardDue only rides along for a transparency line in the report
  //    💰 v69 DELIBERATE SCOPE: investments stay OUT of the automatic base (gold already has
  //    its own ZAKAT_GOLD × price input and the rest its ZAKAT_ASSETS) - recording an asset
  //    value in both places would count it twice, so the board reminds instead
  zakatPosition() {
    const base = CONFIG.BASE_CURRENCY || 'EGP';
    const out = { cash: 0, earmarked: 0, preauth: 0, dueEgp: 0, owedEgp: 0,
                  cardDue: 0, hasCycle: false };
    const st = this.runwayStatus();
    if (st) {
      out.hasCycle = true;
      out.earmarked = Math.max(0, st.markNet || 0);
      out.preauth = Math.max(0, st.preauthNet || 0);
      out.cardDue = Math.max(0, st.cardNet || 0);
      // reserved earmarks and merchant holds are yours too · an open card purchase already
      // left the payable out of `remaining` (the reserved pocket subtracts it once), so the
      // base needs no second deduction - cardDue rides along for the report line only
      out.cash = st.remaining + out.earmarked + out.preauth;
    }
    try {
      const book = this.debtBook();
      if (book.due) Object.keys(book.due).forEach(p => { out.dueEgp += Math.max(0, book.due[p][base] || 0); });
      if (book.owed) Object.keys(book.owed).forEach(p => { out.owedEgp += Math.max(0, book.owed[p][base] || 0); });
    } catch (e) {}
    return out;
  }

  // ⏳ v48: no active runway = no cycle; the message points to /salary, not the manual /runway
  cycleReport() {
    const rw = this.runway ? this.runway.getActive() : null;
    if (!rw) return this.t('cycleNone');
    const label = this.t('cycleTitle', { start: DateUtils.shortDate(rw.start),
                                         end: DateUtils.shortDate(rw.end) });
    let out = this.report(label, d => d >= rw.start && d <= rw.end);
    // ✈️ the spending plan + runway health under the report (v53.3: the «الباقي» figure rides in the health line)
    const plan = this.runwayPlanStatus();
    if (plan) {
      out += '\n📋 ' + this.planShortLine(plan.buckets);
      const overs = plan.buckets.filter(b => b.over);
      if (overs.length) out += '\n' + this.t('planOver') + ': ' +
        overs.map(b => b.label + ' +' + TextUtils.fmt(b.spent - b.budget) + 'ج').join(' · ');
    }
    // 🩺 v52: the cycle health metrics (table 9 of the design plan) under the plan
    out += this.cycleHealth();
    return out;
  }

  // 🩺 v52: cycle health · burn rate vs allowance + projected end + debt service
  //    (the same numbers as /plan auto but close to reality: from the cycle's actual movements, not projections)
  cycleHealth() {
    const st = this.runwayStatus();
    if (!st) return '';
    let out = '\n\n🩺 <b>' + this.t('cycleHealthTitle') + '</b>';
    out += '\n' + this.t('cycleBurnLine', {
      burn: '<b>' + TextUtils.fmt(st.burn) + '</b>',
      allow: TextUtils.fmt(st.allowed), icon: st.icon,
      left: '<b>' + TextUtils.fmt(st.remaining) + '</b>' });
    // projection: if you keep your current pace, how much is left at the end of the cycle
    const proj = st.remaining - Math.max(0, st.burn - st.allowed) * st.daysLeft;
    out += '\n' + this.t('cycleProjLine', {
      v: '<b>' + TextUtils.fmt(proj) + '</b>', icon: proj >= 0 ? '🟢' : '🔴' });
    // 💳 DTI: debt repayments inside the cycle ÷ cycle income (target under 25%)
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

  // ↩️ v51: /undo is a cancellation, not a delete · the last live group is cancelled with void rows,
  //    the original stays in the sheet and the money returns in every account (the same engine as the «امسح» reply)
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

  // 💱 v47: a person's balance in more than one currency: «2,150 EGP + 28.66 USD» · each currency on its own, no conversion
  curLine(bal) {
    return Object.keys(bal)
      .filter(c => Math.abs(bal[c]) >= 0.5)
      .map(c => TextUtils.fmt(bal[c]) + ' ' + c)
      .join(' + ');
  }

  // 💳 the debt book: a balance per person, each currency computed on its own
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

    // ⚖️ the difference is computed per currency (never mixing EGP with USD)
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
    // ⚔️ v60: the avalanche pointer when any debt cost is set (the full order lives in /budget)
    let avaRates = {};
    try {
      avaRates = TextUtils.safeJson(String(
        PropertiesService.getScriptProperties().getProperty('DEBT_RATES') || '')) || {};
    } catch (e) {}
    if (Object.keys(avaRates).length) text += '\n\n⚔️ ' + this.t('debtsAvaHint');
    // 💬 v69: the board talks back · a REPLY on this card is a real write or a precise ask
    text += '\n\n' + this.t('boardHint');
    return text;
  }

  // 🤝✋ v47: holds (other people's money with me) and earmarks (my money reserved for a purpose)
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
        .map(x => '• ' + TextUtils.esc(x.p) + ': ' + this.curLine(x.bal) +
                  this.openCountNote(x.p))
        .join('\n');
      return lines ? title + '\n' + lines : '';
    };
    const h = side(book.holds, this.t('holdsTitle'));
    const mk = side(book.marks, this.t('marksTitle'));
    if (!h && !mk) return this.t('holdsNone');
    // 🤝 v70: the holds board is a talking card too · the 14/12 incident
    //    (the «امتى وليه؟» question answered from totals alone) - the board points at the
    //    per-person ledger and registers itself as a reply target in holdsBoardCommand
    return (h ? h + '\n\n' : '') + mk + (h ? '\n\n' + this.t('holdsBoardHint') : '');
  }

  // 🤝 v70: one line per open hold person: how many open holds (FIFO - a return closes
  //    the oldest hold first) so the line finally says «(3 أمانات)» and the
  //    owner sees these are THREE movements with dates, not one number
  // 🤝 v70: the honest Egyptian plural: «أمانة واحدة» · «أمانتين» · «3 أمانات» (a count the
  //    owner reads as movements, so 5,000 finally begs the question - WHEN?)
  holdsCountLabel(n) {
    if (n === 1) return this.t('holdsCount1');
    if (n === 2) return this.t('holdsCount2');
    return this.t('holdsCountN', { n: n });
  }

  openCountNote(person) {
    const led = holdsLedger(this.tx.getAll(), person);
    const n = Object.keys(led.open).reduce((s, c) => s + led.open[c].n, 0);
    if (!n) return '';
    return ' (' + this.holdsCountLabel(n) + ')';
  }

  // 🤝 v70: /holds <name> · ONE person's hold ledger · the 14/12 incident: the user asked
  //    «امتى خدت كل امانة وكل امانة كانت عمال اي؟» and the answer was
  //    «البيانات المسجلة مش موضحة تاريخ استلامها أو سببها» while EVERY hold row in the sheet carries its
  //    date and its reason («لعبد الرحمن» · «جمعية»). The truth was always in the sheet -
  //    it just had no door. Returns { text, person } so the command knows whether the name
  //    resolved (the card registers itself as that person's talking board either way).
  //    🤝 v71: linked reasons («جمعية» = «جمعية معايا») share ONE line with every date.
  holdsLedgerReport(name) {
    const hb = this.holdsBook();
    const raw = String(name || '').trim();
    const hit = resolveHoldPerson(hb, raw);
    if (!hit.person) {
      const names = Object.keys(hb.holds)
        .filter(p => Object.keys(hb.holds[p]).some(c => hb.holds[p][c] >= 0.5));
      return {
        person: null,
        text: this.t('holdsAskWho', {
          raw: TextUtils.esc(raw),
          list: names.map(p => '• ' + TextUtils.esc(p)).join('\n') || '• (' + this.t('noData') + ')' })
      };
    }
    const person = hit.person;
    const led = holdsLedger(this.tx.getAll(), person);
    let text = '🤝 <b>' + this.t('holdsLedgerTitle', { name: TextUtils.esc(person) }) + '</b>\n\n';
    // 🤝 v71: the rows fold into lines - linked reasons become ONE line carrying every
    //    date («الجمعية: 1,000 من 27/11 + 1,000 من 12/12»), single rows keep their v70 line
    const lines = holdLedgerLines(led.rows, this.i18n.get());
    text += lines.slice(-15).reverse().join('\n') +
      (lines.length > 15 ? '\n… +' + (lines.length - 15) : '') + '\n\n';
    // the live balance: each currency on its own, then the open count per currency
    const bal = Object.keys(led.net)
      .filter(c => led.net[c] >= 0.5)
      .map(c => TextUtils.fmt(led.net[c]) + ' ' + c).join(' + ');
    if (bal) {
      // the count and the oldest open date, per currency (FIFO: the oldest hold still
      // holding money - «من 27/11» is the answer to «امتى خدتها؟» without opening the rows)
      const parts = Object.keys(led.open)
        .filter(c => led.open[c].n > 0)
        .map(c => this.holdsCountLabel(led.open[c].n) + ' · ' + this.t('holdsSince', {
          d: DateUtils.shortDate(led.open[c].since) }));
      text += this.t('holdsLedgerOpen', { v: bal }) + (parts.length ? ' (' + parts.join(' · ') + ')' : '');
    } else text += this.t('holdsLedgerClosed');
    return { person: person, text: text + '\n\n' + this.t('holdsBoardHint') };
  }

  // 💰 v49: envelopes · per earmark: set aside how much · spent how much · how much is left,
  //    and for holds the balance only (they return to their owner as-is). An emptied one shows
  //    struck-through so you can see the envelope's history without having to remember it.
  envelopesReport() {
    const book = this.holdsBook();
    const setBy = {}, spentBy = {};   // set aside / spent per purpose and per currency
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
      return has ? line : '▪️ ' + line.slice(2);   // the empty envelope is lighter
    }).join('\n');

    if (!holdsLines && !markLines) return this.t('holdsNone');
    let text = '💰 <b>' + this.t('envTitle') + '</b>\n\n';
    if (holdsLines) text += this.t('holdsTitle') + '\n' + holdsLines + '\n\n';
    if (markLines) text += this.t('marksTitle') + '\n' + markLines;
    return text;
  }

  // ═══ 📊 v69: the position card (/status) · every pocket on one card ═══
  // The old /status was the system report; the owner asked for a POSITION: what do I have,
  // what is reserved, who owes me, whom do I owe, what is coming. One card, honest numbers
  // from the same engines every report already uses (the runway counter, the debt book, the
  // holds book, the card bill, the asset fold, the commitments fold). Boards that are empty
  // or flag-off simply leave no line (a card with everything is noise, a card with what
  // matters is the point).
  positionReport() {
    const base = CONFIG.BASE_CURRENCY || 'EGP';
    const fmt = function (v) { return TextUtils.fmt(v); };
    let text = this.t('statusTitle') + '\n\n';

    // ✈️ the cycle: available, allowance, days left
    const st = this.runwayStatus();
    if (!st) text += this.t('statusNoCycle') + '\n';
    else text += this.t('statusCycle', {
      v: fmt(st.remaining), daily: fmt(st.allowed), n: st.daysLeft, icon: st.icon }) + '\n';

    // ✋ reserved: the pockets the counter already excluded (holds, earmarks, preauths, card)
    if (st) {
      const holds = Math.max(0, st.holdNet || 0), marks = Math.max(0, st.markNet || 0),
            pre = Math.max(0, st.preauthNet || 0), card = Math.max(0, st.cardNet || 0);
      const reserved = holds + marks + pre + card;
      if (reserved >= 0.5) text += this.t('statusReserved', {
        v: fmt(reserved), holds: fmt(holds), marks: fmt(marks), pre: fmt(pre), card: fmt(card) }) + '\n';
    }

    // 💳 the debts book (per side, every currency on its own line)
    const book = this.debtBook();
    const sideLine = function (obj, key) {
      const per = {};
      Object.keys(obj).forEach(function (p) {
        Object.keys(obj[p]).forEach(function (c) {
          if (obj[p][c] >= 0.5) per[c] = (per[c] || 0) + obj[p][c];
        });
      });
      const s = Object.keys(per).map(function (c) { return fmt(per[c]) + ' ' + c; }).join(' + ');
      return s ? this.t(key, { v: s }) : null;
    }.bind(this);
    const owedLine = sideLine(book.owed, 'statusOwed');
    const dueLine = sideLine(book.due, 'statusDue');
    if (owedLine || dueLine) text += (owedLine || '') + (owedLine && dueLine ? '\n' : '') +
      (dueLine || '') + '\n' + this.t('statusBoardHint') + '\n';

    // 🤝 holds with me (earmarks already showed inside reserved)
    const hb = this.holdsBook();
    let holdTotal = 0;
    Object.keys(hb.holds).forEach(function (p) {
      Object.keys(hb.holds[p]).forEach(function (c) {
        if (hb.holds[p][c] >= 0.5 && c === base) holdTotal += hb.holds[p][c];
      });
    });
    // 🤝 v70: the /status holds line points at the ledger · the 14/12 incident: the owner
    //    replied on THIS card asking about the holds - the card itself must say where the
    //    dates and the reasons live
    if (holdTotal >= 0.5) text += this.t('statusHolds', { v: fmt(holdTotal) + ' ' + base }) + '\n' +
      this.t('statusHoldsHint') + '\n';

    // 💳 the open card bill (flag: credit_card)
    try {
      if (FeatureFlags.isEnabled('credit_card')) {
        const cb = this.cardBook();
        if (cb.openEgp >= 0.5) text += this.t('statusCard', { v: fmt(cb.openEgp) }) + '\n';
      }
    } catch (e) {}

    // 💰 the investments at cost and value (flag: investments)
    try {
      if (FeatureFlags.isEnabled('investments')) {
        const ib = this.investBook(this.vals ? this.vals.latest() : {});
        if (ib.assets.length) text += this.t('statusInvest', {
          cost: fmt(ib.costTotal), v: fmt(ib.valueTotal),
          pl: fmt(ib.valueTotal - ib.costTotal) }) + '\n';
      }
    } catch (e) {}

    // 📅 the monthly commitments (flag: installments)
    try {
      if (FeatureFlags.isEnabled('installments')) {
        const inst = this.installmentsBook();
        if (inst.items.length && inst.monthlyTotal >= 0.5)
          text += this.t('statusInstall', { m: fmt(inst.monthlyTotal) }) + '\n';
      }
    } catch (e) {}

    return text;
  }

  // 🅿️ v63: the pre-authorization book · a merchant's hold on my money, per purpose and currency:
  //    { purpose: { since: 'YYYY-MM-DD', bal: { EGP: net } } } · since = the day the hold relationship
  //    started (the oldest preauth row), so the list can say «محجوز من 12-01»
  preauthBook() {
    const book = {};
    this.tx.getAll().forEach(t => {
      if (CONFIG.PREAUTH_KINDS.indexOf(t.kind) === -1) return;
      const cur = t.currency || 'EGP';
      const b = book[t.category] = book[t.category] || { since: t.date, bal: {} };
      b.bal[cur] = (b.bal[cur] || 0) + (t.kind === 'preauth' ? t.amount : -t.amount);
      if (t.kind === 'preauth' && t.date < b.since) b.since = t.date;
    });
    return book;
  }

  // 🅿️ v63: the preauth board (/preauth with no args) · every open hold with its balance and
  //    its age, and the total reserved on the counter · an empty board says so with the usage
  preauthReport() {
    const book = this.preauthBook();
    const lines = Object.keys(book)
      .filter(function (p) { return Object.keys(book[p].bal).some(function (c) { return book[p].bal[c] >= 0.5; }); })
      .map(p => '• ' + TextUtils.esc(p) + ': ' + this.curLine(book[p].bal) +
        '\n    ' + this.t('preauthSince', { d: DateUtils.shortDate(book[p].since) }))
      .join('\n');
    if (!lines) return this.t('preauthNone');
    let total = 0;
    Object.keys(book).forEach(p => { total += Math.max(0, book[p].bal[CONFIG.BASE_CURRENCY || 'EGP'] || 0); });
    return '🅿️ <b>' + this.t('preauthTitle') + '</b>\n\n' + lines +
      (total >= 0.5 ? '\n\n' + this.t('preauthTotal', { v: TextUtils.fmt(total) }) : '') +
      '\n\n' + this.t('preauthHint');
  }

  // ═══ 📅 v66: the monthly commitments (flag: installments) ═══
  // The schedule lives in its own append-only tab (InstallmentsRepository); the payments
  // themselves are plain expenses the counter already burns; this layer only reads the
  // fold and joins it with this month's expenses at display time.

  // 💾 the writers · a re-add with the same name replaces (a new event row, the old stays)
  addInstallment(name, monthly, months, dueDay, messageId) {
    const was = this.installmentsBook().items.some(function (c) { return c.name === name; });
    this.inst.recordAdd({ date: DateUtils.today(), name: name, monthly: monthly,
                          months: months, dueDay: dueDay, messageId: messageId });
    return was;
  }

  // 💾 the close · returns the closed commitment (with its remaining at close time), or null
  closeInstallment(name, messageId) {
    const key = normInstallName(name);
    const hit = this.installmentsBook().items
      .filter(function (c) { return normInstallName(c.name) === key; })[0] || null;
    if (!hit) return null;
    this.inst.recordClose(hit.name, messageId);
    return hit;
  }

  // 🧮 the board data (the reply text and the digest line both build on it) · every open
  //    commitment with its schedule, sorted by the nearest due, plus the totals · the
  //    paid-this-month join reads this month's EGP expenses only
  installmentsBook() {
    const list = this.inst ? this.inst.current() : [];
    const today = DateUtils.today();
    const base = CONFIG.BASE_CURRENCY || 'EGP';
    const monthExpenses = this.tx.getAll().filter(function (t) {
      return t.kind === 'expense' && (t.currency || base) === base &&
             t.date >= today.slice(0, 7) + '-01' && t.date <= today;
    });
    const items = list.map(function (c) {
      const sched = installmentSchedule(c, today);
      return Object.assign({}, c, sched, {
        paidThisMonth: installmentPaidMatch(monthExpenses, c.name),
        dueSoon: sched.daysToDue <= ((CONFIG.INSTALLMENTS && CONFIG.INSTALLMENTS.DUE_SOON_DAYS) || 5)
      });
    }).sort(function (a, b) { return a.daysToDue - b.daysToDue; });
    let monthlyTotal = 0, remainingTotal = 0;
    items.forEach(function (c) {
      monthlyTotal += c.monthly;
      if (c.remaining !== null) remainingTotal += c.remaining;
    });
    return { items: items, monthlyTotal: monthlyTotal, remainingTotal: remainingTotal,
             monthStart: today.slice(0, 7) + '-01' };
  }

  // 🖨️ the /install board · every open commitment: the monthly amount, the months left,
  //    the next due with its countdown, the paid-this-month mark, then the two totals
  installmentsReport() {
    const book = this.installmentsBook();
    if (!book.items.length) return this.t('installEmpty');
    const lines = book.items.map(c => {
      const paid = c.paidThisMonth ? this.t('installPaid') : this.t('installDue');
      const bell = c.dueSoon ? ' 🔔' : '';
      const due = this.t('installDueLine', {
        due: DateUtils.shortDate(c.nextDue),
        d: c.daysToDue === 0 ? this.t('installDueToday') : this.t('installDueDays', { d: c.daysToDue }) });
      if (c.monthsLeft === 0)                              // finite and all passed: only the close is left
        return '• <b>' + TextUtils.esc(c.name) + '</b>: ' +
          this.t('installDoneLine', { m: TextUtils.fmt(c.monthly) }) +
          '\n    ' + this.t('installDoneHint', { name: TextUtils.esc(c.name) });
      if (c.monthsLeft === null)                           // open-ended: every month until closed
        return this.t('installLineOpen', { name: TextUtils.esc(c.name), m: TextUtils.fmt(c.monthly),
                                           due: due, paid: paid, bell: bell });
      return this.t('installLineFinite', {
        name: TextUtils.esc(c.name), m: TextUtils.fmt(c.monthly),
        left: c.monthsLeft, n: c.months, total: TextUtils.fmt(c.remaining),
        due: due, paid: paid, bell: bell });
    }).join('\n');
    return '📅 <b>' + this.t('installTitle') + '</b>\n\n' + lines + '\n\n' +
      this.t('installTotal', { m: TextUtils.fmt(book.monthlyTotal), left: TextUtils.fmt(book.remainingTotal) });
  }

  // 🌙 one compact line for the nightly digest · the monthly burden plus the nearest due
  installmentsDigestLine() {
    const book = this.installmentsBook();
    if (!book.items.length) return '';
    const first = book.items[0];
    return this.t('digestInstall', {
      m: TextUtils.fmt(book.monthlyTotal), n: book.items.length,
      name: TextUtils.esc(first.name), due: DateUtils.shortDate(first.nextDue),
      d: first.daysToDue, bell: first.dueSoon ? ' 🔔' : '' });
  }

  // ═══ 💳 v68: the credit card family (flag: credit_card) ═══
  // A purchase on the card bill is NOT spending yet: it reserves the same pocket as a
  // preauth (the available cash drops, the burn stays untouched) until /cardpay settles
  // the statement - then every settled purchase releases its reservation in full and the
  // real expense lands in its category (source=card:<purpose>), exactly like a capture.
  // The cashback is money in that is never income (never opens a runway).

  // 🧮 the open card board · every purchase not yet settled, oldest first, per currency
  cardBook() {
    const base = CONFIG.BASE_CURRENCY || 'EGP';
    const open = cardOpenRows(this.tx.getAll());
    let openEgp = 0;
    open.forEach(function (t) { if ((t.currency || base) === base) openEgp += t.amount; });
    // the cashback earned inside the current cycle (money back is not income, but it counts)
    const rw = this.runway ? this.runway.getActive() : null;
    let cashbackCycle = 0;
    if (rw) {
      this.tx.getAll().forEach(function (t) {
        if (t.kind === 'cashback' && (t.currency || base) === base &&
            t.date >= rw.start && t.date <= rw.end) cashbackCycle += t.amount;
      });
    }
    return { open: open, openEgp: openEgp, cashbackCycle: cashbackCycle };
  }

  // 🖨️ the /card board · the open bill (what the next statement will debit), the ages,
  //    the cashback inside the cycle, and the hints
  cardReport() {
    const book = this.cardBook();
    const base = CONFIG.BASE_CURRENCY || 'EGP';
    if (!book.open.length)
      return this.t('cardNone');
    const lines = book.open.map(t =>
      '• ' + TextUtils.esc(t.category) + ': <b>' + TextUtils.fmt(t.amount) + '</b> ' + t.currency +
      '\n    ' + this.t('cardSince', { d: DateUtils.shortDate(t.date) })).join('\n');
    return '💳 <b>' + this.t('cardTitle') + '</b>\n\n' + lines + '\n\n' +
      this.t('cardTotal', { v: TextUtils.fmt(book.openEgp), n: book.open.length, cur: base }) +
      (book.cashbackCycle >= 0.5
        ? '\n' + this.t('cardCashback', { v: TextUtils.fmt(book.cashbackCycle) }) : '') +
      '\n\n' + this.t('cardHint');
  }

  // 🌙 one compact line for the nightly digest · only when a bill is actually open
  cardDigestLine() {
    const book = this.cardBook();
    if (!book.open.length) return '';
    return this.t('digestCard', { v: TextUtils.fmt(book.openEgp), n: book.open.length });
  }

  // ═══ 💰 v69: the investments board (flag: investments) ═══
  // invest/divest rows are real cash movements (the counter already sees them: out and
  // in, never consumption); the market VALUES live in their own append-only tab (the
  // /value events) and join at display time, like the installments board joins payments.

  // 🧮 the asset book · per asset: bought, sold, the net position at cost, the latest
  //    recorded market value and the honest P/L · vals (the valuations fold) is optional
  //    so pre-v69 callers and tests keep working
  investBook(vals) {
    const latest = vals || {};
    const by = {};
    this.tx.getAll().forEach(function (t) {
      if (CONFIG.INVEST_KINDS.indexOf(t.kind) === -1 || !t.category) return;
      const key = normAssetName(t.category);
      const a = by[key] = by[key] || { name: t.category, invested: 0, sold: 0 };
      if (t.kind === 'invest') a.invested += t.amount;
      else a.sold += t.amount;
      if (t.date > (a.lastDate || '')) a.lastDate = t.date;
    });
    const assets = Object.keys(by).map(function (k) {
      const a = by[k];
      a.cost = a.invested - a.sold;                    // the net position at cost
      const v = latest[k];
      if (v) { a.value = v.value; a.valueDate = v.date; }
      return a;
    }).sort(function (a, b) { return (b.cost + (b.value || 0)) - (a.cost + (a.value || 0)); });
    let costTotal = 0, valueTotal = 0;
    assets.forEach(function (a) {
      costTotal += a.cost;
      valueTotal += (a.value !== undefined) ? a.value : a.cost;
    });
    return { assets: assets, costTotal: costTotal, valueTotal: valueTotal };
  }

  // 🖨️ the /invest board · every asset: the net position, the latest value if recorded,
  //    the P/L the value implies, closed positions with their realized result, the totals
  investReport() {
    let latest = {};
    try { latest = (this.vals && this.vals.latest) ? this.vals.latest() : {}; } catch (e) {}
    const book = this.investBook(latest);
    if (!book.assets.length) return this.t('investNone');
    const lines = book.assets.map(a => {
      const name = TextUtils.esc(a.name);
      if (a.cost < 0)                                       // sold more than bought: closed with a realized result
        return this.t('investLineClosed', { name: name, sold: TextUtils.fmt(a.sold),
                                            bought: TextUtils.fmt(a.invested),
                                            pl: TextUtils.fmt(a.sold - a.invested) });
      if (a.value !== undefined)                            // a valuation was recorded: the honest P/L
        return this.t('investLineValued', {
          name: name, cost: TextUtils.fmt(a.cost), v: TextUtils.fmt(a.value),
          pl: TextUtils.fmt(a.value - a.cost),
          pct: a.cost > 0 ? Math.round((a.value - a.cost) / a.cost * 100) : 0,
          d: DateUtils.shortDate(a.valueDate) });
      return this.t('investLine', { name: name, cost: TextUtils.fmt(a.cost) });
    }).join('\n');
    const valued = book.assets.some(function (a) { return a.value !== undefined; });
    return '💰 <b>' + this.t('investTitle') + '</b>\n\n' + lines + '\n\n' +
      (valued
        ? this.t('investTotalValued', { cost: TextUtils.fmt(book.costTotal),
                                        v: TextUtils.fmt(book.valueTotal),
                                        pl: TextUtils.fmt(book.valueTotal - book.costTotal) })
        : this.t('investTotal', { cost: TextUtils.fmt(book.costTotal) })) +
      '\n' + this.t('investHint');
  }

  // 🔍 v64: the audit scan · the pure engine (auditFlagRows below the class) over the LIVE
  //    ledger · read-only: nothing is ever changed by the scan, the cards are fixed by reply
  //    👌 v68: the config is now a copy carrying the «عادي» acked groups, plus the
  //    AUDIT_<KEY> Script Property overrides - the documented contract, honored at last
  auditScan() {
    const cfg = Object.assign({}, CONFIG.AUDIT, { ACKED: auditAckedMids() });
    try {
      ['SPIKE_X', 'SPIKE_MIN_DIFF', 'SPIKE_MIN_SAMPLES', 'SPIKE_WINDOW_DAYS',
       'DUP_DAYS', 'DUP_FAST_HOURS', 'DUP_ROUTINE_DAYS',
       'OLD_DAYS', 'BEFORE_GAP_DAYS', 'MAX_CARDS'].forEach(function (k) {
        const raw = PropertiesService.getScriptProperties().getProperty('AUDIT_' + k);
        const v = (raw === null || raw === '') ? null : Number(raw);
        if (v !== null && isFinite(v) && v >= 0) cfg[k] = v;   // 0 = off (DUP_FAST_HOURS for example)
      });
    } catch (e) {}
    return auditFlagRows(this.tx.getAll(), DateUtils.today(), cfg);
  }

  // 🔍 v64: the audit board (/audit's first message) · the counts by reason, then how the
  //    cards work · a clean ledger gets the clean verdict, not an empty message
  //    🔢 v68 (the 12/9 board): the title now counts FLAGGED ROWS and names the CARDS count
  //    separately - the old title said «{groups} حركة» while the cards were message groups,
  //    and «+{groups-max} كمان» read like transactions while it meant cards. Honest units.
  auditReport(scan) {
    scan = scan || this.auditScan();
    if (!scan.groups.length) return this.t('auditClean', { n: scan.total });
    const max = (CONFIG.AUDIT && CONFIG.AUDIT.MAX_CARDS) || 8;
    return '🔍 <b>' + this.t('auditTitle', { n: scan.rows, total: scan.total, g: scan.groups.length }) + '</b>\n\n' +
      this.t('auditCounts', { other: scan.counts.other, amount: scan.counts.amount,
                              date: scan.counts.date, dup: scan.counts.dup }) +
      '\n\n' + this.t('auditHowTo') +
      (scan.groups.length > max
        ? '\n\n' + this.t('auditMore', { k: scan.groups.length - max, max: max })
        : '');
  }

  // 🔍 v64: one review card · the reasons, then the WHOLE group's rows (flagged rows carry ⚠️)
  //    because a reply replaces the whole group, then the fix hint · a group without a message
  //    reference (older than reply-editing) says to fix it in the sheet directly
  auditCard(g) {
    const lang = this.i18n.get();
    const first = function (pred) {
      for (var i = 0; i < g.rows.length; i++) if (pred(g.rows[i].flags)) return g.rows[i].flags;
      return null;
    };
    const reasons = [];
    if (g.flags.other) reasons.push(this.t('auditFlagOther'));
    const am = first(function (f) { return f.reasons.indexOf('amount') !== -1; });
    if (am) reasons.push(this.t('auditFlagAmount', { v: TextUtils.fmt(Math.round(am.median || 0)) }));
    const dt = first(function (f) { return f.reasons.indexOf('date') !== -1; });
    if (dt) reasons.push(this.t('auditFlagDate' + (dt.dateWhy ? dt.dateWhy.charAt(0).toUpperCase() + dt.dateWhy.slice(1) : 'Old')));
    const dp = first(function (f) { return f.reasons.indexOf('dup') !== -1; });
    if (dp) reasons.push(this.t('auditFlagDup', { d: DateUtils.shortDate(dp.dupOf ? dp.dupOf.date : '') }));
    let text = '⚠️ <b>' + this.t('auditCardTitle') + '</b> · ' + reasons.join(' · ') + '\n\n' +
      g.rows.map(function (r) {
        return (r.flags && r.flags.reasons && r.flags.reasons.length ? '⚠️ ' : '') + r.tx.displayLine(lang);
      }).join('\n');
    text += '\n\n' + (g.mid ? this.t('auditFixHint') : this.t('auditNoRef'));
    return text;
  }

  // 📋 v47: plan percentages from the RUNWAY_PLAN property when saved correctly, otherwise the CONFIG defaults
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

  // 📋 the spending plan for the active runway: each bucket's budget + actual spending on it
  runwayPlanStatus() {
    const rw = this.runway ? this.runway.getActive() : null;
    if (!rw) return null;
    const st = this.runwayStatus();
    if (!st || st.inSince <= 0) return null;
    const spentByCat = {};
    this.tx.getAll().forEach(t => {
      if (t.kind !== 'expense' || t.date < rw.start || t.date > rw.end) return;
      if (t.currency !== 'EGP') return;          // the plan is EGP
      if (t.source === 'loan') return;           // 💰 v49: loan purchases stay off the salary plan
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

  // 📋 the short plan line shown when a runway opens: «basics 8,250 · health 750 · ...»
  planShortLine(buckets) {
    if (!buckets || !buckets.length) return '';
    return buckets.map(b => b.label + ' ' + TextUtils.fmt(b.budget)).join(' · ');
  }

  // 💱 v48: every period report is two-currency: the base in the main figures, the rest on separate lines
  //    no conversion, no merging: 100 EGP + 28.66 USD never become 128.66
  report(label, matchFn) {
    const rows = this.tx.getAll().filter(t => matchFn(t.date));
    if (!rows.length) return label + '\n' + this.t('noData');
    const base = CONFIG.BASE_CURRENCY || 'EGP';
    let income = 0, expense = 0;
    let loanIn = 0, repayOut = 0, loanOut = 0, repayIn = 0;
    const byCat = {};
    let debtCash = 0, loanFunded = 0;   // v53.4: net must match the cash-honest runway (income - expense alone lied: +21,810 while 9,760 was true). Loans taken stay OUT (v49, like the runway); loan-funded purchases are cash out against them, so both are excluded and the pair can never phantom.
    const others = {};   // other currencies: income/spend/debt movements on their own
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
        if (t.source === 'loan') { loanFunded += t.amount; return; }   // outside the net and the spend
        expense += t.amount;
        byCat[t.category] = (byCat[t.category] || 0) + t.amount;
      }
      else if (t.kind === 'loan_in')   loanIn += t.amount;    // shown in the debts section only
      else if (t.kind === 'repay_out') { repayOut += t.amount; debtCash -= t.amount; }
      else if (t.kind === 'loan_out')  { loanOut += t.amount;  debtCash -= t.amount; }
      else if (t.kind === 'repay_in')  { repayIn += t.amount;  debtCash += t.amount; }
    });

    let out = '📊 ' + label + '\n\n' +
      this.t('income') + ': ' + TextUtils.fmt(income) + ' ' + base + '\n' +
      this.t('expense') + ': ' + TextUtils.fmt(expense) + ' ' + base + '\n' +
      // v53.4: the net is cash (the runway's exact formula): income − spend + net debt (loans taken and their spending stay out)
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

    // 💵 other currencies: a separate line per currency, no merging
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

  // 🕯️ v61: the month's official figures (the /close seal) · the exact math of report()
  //    (v53.4): income, spending, net debt cash · loans taken and loan-funded purchases stay
  //    outside the net by design (v49), void rows are already excluded by getAll()
  monthFigures(ym) {
    const base = CONFIG.BASE_CURRENCY || 'EGP';
    let income = 0, expense = 0, repayOut = 0, debtCash = 0, loanFunded = 0, rows = 0;
    const byCat = {};
    this.tx.getAll().forEach(t => {
      if (String(t.date).slice(0, 7) !== ym) return;
      rows++;                                            // every live row dated inside the month
      if ((t.currency || base) !== base) return;         // EGP only, like the runway
      if (t.kind === 'income') income += t.amount;
      else if (t.kind === 'expense') {
        if (t.source === 'loan') { loanFunded += t.amount; return; }
        expense += t.amount;
        byCat[t.category] = (byCat[t.category] || 0) + t.amount;
      }
      else if (t.kind === 'repay_out') { repayOut += t.amount; debtCash -= t.amount; }
      else if (t.kind === 'loan_out')  debtCash -= t.amount;
      else if (t.kind === 'repay_in')  debtCash += t.amount;
    });
    const net = income + debtCash - expense;
    const top = Object.keys(byCat).sort((a, b) => byCat[b] - byCat[a]).slice(0, 3)
      .map(c => this.catLabel(c) + ' ' + TextUtils.fmt(byCat[c])).join(' · ');
    return { income: income, expense: expense, debtCash: debtCash, loanFunded: loanFunded,
             net: net, rows: rows, byCat: byCat, top: top,
             savingPct: income > 0 ? Math.round((income - expense - repayOut) / income * 100) : null };
  }

// 🌙 the daily message: runway + tomorrow's budget (all texts live in STR)
  today() {
      const t0 = DateUtils.today();
      const WD = ['الأحد', 'الاتنين', 'التلات', 'الأربع', 'الخميس', 'الجمعة', 'السبت'];
      const dm = t0.slice(8, 10) + '/' + t0.slice(5, 7);
      const base = CONFIG.BASE_CURRENCY || 'EGP';

      let spent = 0, income = 0;
      const byCat = {};
      const otherSpent = {};   // 💱 v48: today's spending in other currencies, its own line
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

      const rw = this.runwayStatus();          // ✈️ exactly /runway's math
      if (rw) {
          const e = String(rw.end);
          L.push('');
          L.push(this.t('dRemain', { end: e.slice(8, 10) + '/' + e.slice(5, 7), v: TextUtils.fmt(rw.remaining) }));
          L.push(this.t('dAllow', { v: TextUtils.fmt(rw.allowed), n: rw.daysLeft }));
          L.push(rw.burn <= rw.allowed ? this.t('dOnTrack') : this.t('dOverBurn', { v: TextUtils.fmt(rw.burn) }));
      } else {
          L.push('');
          // ⏳ v47: an expired runway ≠ never had one: the former waits for the salary, the latter flags the command
          L.push(this.runway && this.runway.hasAny && this.runway.hasAny()
            ? this.t('dRunwayWait')
            : this.t('dNoRunway', { today: t0 }));
      }
      // 📋 v47: a single line only when a bucket passed its plan share
      const plan = this.runwayPlanStatus();
      if (plan) {
        const overs = plan.buckets.filter(b => b.over);
        if (overs.length) L.push(this.t('planOver') + ': ' +
          overs.map(b => b.label + ' +' + TextUtils.fmt(b.spent - b.budget) + 'ج').join(' · '));
      }
      return L.join('\n');
  }

  // category names in Arabic: from the cat* keys in STR, with a fallback to the original name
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
      const others = {};   // 💱 v48: every non-base currency shows beside the month on its own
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

  // 🔝 v48: top items in the base currency; other currencies get a summary line if this month had spending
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

  // 🚨 v54: the anomaly line for the nightly digest (flag: anomaly_alert) · pure statistics,
  //    zero AI: today's EGP spend versus the average of the spending days of the last two
  //    weeks. Fires only at 3x or more, with at least 3 history days, so it stays rare.
  anomalyLine() {
    const base = CONFIG.BASE_CURRENCY || 'EGP';
    const today = DateUtils.today();
    let todaySpend = 0;
    const daily = {};
    this.tx.getAll().forEach(t => {
      if (t.kind !== 'expense' || (t.currency || base) !== base) return;
      if (t.date === today) { todaySpend += t.amount; return; }
      if (t.date >= DateUtils.today(-14)) daily[t.date] = (daily[t.date] || 0) + t.amount;
    });
    const days = Object.keys(daily).filter(d => daily[d] >= 0.5);
    if (days.length < 3 || todaySpend < 0.5) return '';
    const avg = days.reduce((s, d) => s + daily[d], 0) / days.length;
    if (todaySpend < 3 * avg) return '';
    return '🚨 ' + this.t('anomalyLine', { v: TextUtils.fmt(todaySpend),
                                           avg: TextUtils.fmt(Math.round(avg)) });
  }

  // 📄 v54: /statement <name> · one person's full account: every debt/hold movement with
  //    them (last 15), the current balance per currency, and the age of the oldest
  //    unreturned portion: the earliest movement from which the current balance still
  //    nets out, i.e. the money that has been outstanding the longest.
  //    🤝 v70: hold movements finally ride too - the empty-state string always said
  //    «مفيش أي حركة ديون أو أمانات» but the filter only knew debts, so «/statement <name>»
  //    (the 14/12 incident) said «مفيش» while she had 5,000 EGP of open holds. The debt
  //    sides and the hold balance each get their own line (a hold is not a debt).
  statementReport(name) {
    const person = canonicalPerson(String(name || '').trim());
    if (!person) return this.t('statementUsage');
    const DEBT = ['loan_in', 'loan_in_off', 'repay_out', 'loan_out', 'loan_out_off', 'repay_in'];
    const HOLD = ['hold_in', 'hold_out'];
    const rows = this.tx.getAll()
      .filter(t => (DEBT.indexOf(t.kind) !== -1 || HOLD.indexOf(t.kind) !== -1) &&
                   t.category === person)
      .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    if (!rows.length) return '📄 ' + this.t('statementNone', { name: TextUtils.esc(person) });
    const base = CONFIG.BASE_CURRENCY || 'EGP';
    const owed = {}, due = {}, held = {};
    let text = '📄 <b>' + this.t('statementTitle', { name: TextUtils.esc(person) }) + '</b>\n\n';
    rows.forEach(t => {
      const cur = t.currency || base;
      if (t.kind === 'loan_in' || t.kind === 'loan_in_off') owed[cur] = (owed[cur] || 0) + t.amount;
      else if (t.kind === 'repay_out') owed[cur] = (owed[cur] || 0) - t.amount;
      else if (t.kind === 'loan_out' || t.kind === 'loan_out_off') due[cur] = (due[cur] || 0) + t.amount;
      else if (t.kind === 'repay_in') due[cur] = (due[cur] || 0) - t.amount;
      // 🤝 v70: the hold balance nets on its own side (never inside owed/due)
      else if (t.kind === 'hold_in') held[cur] = (held[cur] || 0) + t.amount;
      else if (t.kind === 'hold_out') held[cur] = (held[cur] || 0) - t.amount;
    });
    text += rows.slice(-15).reverse().map(t => t.displayLine(this.i18n.get())).join('\n') +
      (rows.length > 15 ? '\n… +' + (rows.length - 15) : '') + '\n\n';
    const ow = Object.keys(owed).filter(c => owed[c] >= 0.5).map(c => TextUtils.fmt(owed[c]) + ' ' + c).join(' + ');
    const du = Object.keys(due).filter(c => due[c] >= 0.5).map(c => TextUtils.fmt(due[c]) + ' ' + c).join(' + ');
    const hd = Object.keys(held).filter(c => held[c] >= 0.5).map(c => TextUtils.fmt(held[c]) + ' ' + c).join(' + ');
    if (ow) text += '🟠 ' + this.t('statementOwe', { v: ow }) + '\n';
    if (du) text += '🔵 ' + this.t('statementDue', { v: du }) + '\n';
    if (hd) text += '🤝 ' + this.t('statementHolds', { v: hd }) + '\n';
    // aging per side (base currency): the earliest movement from which the current
    // balance still nets out = the oldest unreturned money
    const age = function (plusKinds, minusKinds, bal) {
      if (bal < 0.5) return null;
      const rel = rows.map(t => plusKinds.indexOf(t.kind) !== -1 ? t.amount :
        minusKinds.indexOf(t.kind) !== -1 ? -t.amount : 0);
      const total = rel.reduce((s, v) => s + v, 0);
      let prefix = 0;
      for (let i = 0; i < rows.length; i++) {
        if (rel[i] > 0 && Math.abs(total - prefix - bal) < 0.01)
          return Math.max(1, Math.round((new Date(DateUtils.today()) - new Date(rows[i].date)) / 86400000));
        prefix += rel[i];
      }
      return null;
    };
    const a1 = age(['loan_in', 'loan_in_off'], ['repay_out'], owed[base] || 0);
    const a2 = age(['loan_out', 'loan_out_off'], ['repay_in'], due[base] || 0);
    if (a1) text += '⏳ ' + this.t('statementAgeOwe', { d: a1 }) + '\n';
    if (a2) text += '⏳ ' + this.t('statementAgeDue', { d: a2 }) + '\n';
    return text + '\n' + this.t('statementHint');
  }

  // 📊 v54: /report · this month vs last month, category by category, top items, burn rate
  monthlyReport() {
    const base = CONFIG.BASE_CURRENCY || 'EGP';
    const cur = DateUtils.month(), prev = DateUtils.month(-1);
    const sum = function (prefix) {
      const byCat = {}; let total = 0;
      this.tx.getAll().forEach(t => {
        if (t.kind !== 'expense' || (t.currency || base) !== base) return;
        if (!t.date.startsWith(prefix)) return;
        byCat[t.category] = (byCat[t.category] || 0) + t.amount;
        total += t.amount;
      });
      return { byCat: byCat, total: total };
    };
    const A = sum.call(this, prev), B = sum.call(this, cur);
    const days = Number(DateUtils.today().slice(8, 10));
    let text = '📊 <b>' + this.t('reportTitle', { cur: cur, prev: prev }) + '</b>\n\n';
    text += this.t('reportTotals', { a: TextUtils.fmt(A.total), b: TextUtils.fmt(B.total) }) + '\n';
    if (A.total > 0)
      text += (B.total <= A.total ? '🟢 ' : '🔴 ') + this.t('reportDelta',
        { pct: Math.round((B.total - A.total) / A.total * 100) }) + '\n';
    if (B.total > 0) text += '🔥 ' + this.t('reportBurn', { v: TextUtils.fmt(B.total / days), d: days }) + '\n';
    const cats = Object.keys(B.byCat).sort((x, y) => B.byCat[y] - B.byCat[x]);
    if (cats.length) {
      text += '\n' + this.t('reportByCat') + ':\n';
      cats.slice(0, 8).forEach(c => {
        const a = A.byCat[c] || 0, b = B.byCat[c];
        const diff = a > 0 ? ' (' + (b > a ? '+' : '') + Math.round((b - a) / a * 100) + '%)' : '';
        text += '• ' + this.catLabel(c) + ': ' + TextUtils.fmt(b) + (a ? ' ← ' + TextUtils.fmt(a) : '') + diff + '\n';
      });
    }
    const top = this.tx.getAll()
      .filter(t => t.kind === 'expense' && (t.currency || base) === base && t.date.startsWith(cur))
      .sort((x, y) => y.amount - x.amount).slice(0, 5);
    if (top.length) {
      text += '\n🔝 ' + this.t('reportTop') + ':\n';
      top.forEach((t, i) => { text += (i + 1) + '. ' + TextUtils.fmt(t.amount) + ' · ' +
        this.catLabel(t.category) + (t.note ? ' (' + TextUtils.esc(t.note) + ')' : '') + ' · ' + t.date + '\n'; });
    }
    return text;
  }

  search(query) {
    if (!query || !query.trim()) return this.t('searchUsage');
    // 🔢 v54: a number searches by amount, d/m (or d/m/yyyy) searches by date
    const q0 = String(query).trim();
    const dm = q0.match(/^(\d{1,2})\s*[/\-]\s*(\d{1,2})(?:\s*[/\-]\s*(\d{2,4}))?$/);
    const isNum = /^\d+([.,]\d+)?$/.test(q0);
    let rows = this.tx.getAll(), label = q0;
    if (dm) {
      const iso = isoFromDayMonth(dm[1], dm[2], dm[3]);
      if (!iso) return '🔍 ' + this.t('noResults') + ': "' + TextUtils.esc(q0) + '"';
      rows = rows.filter(t => t.date === iso);
      label = iso;
    } else if (isNum) {
      const v = Number(q0.replace(',', '.'));
      rows = rows.filter(t => Math.abs(t.amount - v) < 0.01);
    } else {
      const q = q0.toLowerCase();
      rows = rows.filter(t =>
        t.category.toLowerCase().indexOf(q) !== -1 ||
        t.note.toLowerCase().indexOf(q) !== -1 ||
        t.rawText.toLowerCase().indexOf(q) !== -1);
    }
    if (!rows.length) return '🔍 ' + this.t('noResults') + ': "' + TextUtils.esc(q0) + '"';
    // 💰 v70: honest totals by KIND · the 14/12 incident: «/search تيتة» printed ONE total
    //    (7,720 = three holds + a settled debt + income + transport + a returned loan +
    //    a borrowed 100) and the owner read «تيتة عندها 7» - an income can never be summed
    //    with a hold. One kind → one total. Several kinds → one line per kind, and NEVER
    //    a cross-kind sum.
    const byKind = {};   // 🤝 v70: { kind: { cur: sum } } - only comparable things get summed
    let text = '🔍 <b>' + this.t('searchResults') + ' ("' + TextUtils.esc(label) + '"):</b>\n\n';
    rows.slice(-10).reverse().forEach(t => {
      byKind[t.kind] = byKind[t.kind] || {};
      byKind[t.kind][t.currency] = (byKind[t.kind][t.currency] || 0) + t.amount;
      text += '• ' + t.date + ' [' + t.kind + '] ' + TextUtils.fmt(t.amount) + ' ' + t.currency +
              ' (' + TextUtils.esc(t.category) + ' - ' + TextUtils.esc(t.note || this.t('noNote')) + ')\n';
    });
    if (rows.length > 10) text += '… +' + (rows.length - 10) + ' ' + this.t('searchMore') + '\n';
    const curSum = function (o) {
      return Object.keys(o).map(function (c) { return TextUtils.fmt(o[c]) + ' ' + c; }).join(' + ');
    };
    const kinds = Object.keys(byKind);
    if (kinds.length === 1) {
      text += '\n💰 <b>' + this.t('total') + ':</b> ' + curSum(byKind[kinds[0]]);
    } else {
      text += '\n💰 <b>' + this.t('searchByKind') + '</b>\n';
      kinds.forEach(k => {
        const meta = CONFIG.KINDS[k] || {};
        text += (meta.icon || '•') + ' <b>' + this.t(meta.strKey || 'kExpense') + '</b>: ' +
                curSum(byKind[k]) + '\n';
      });
    }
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

    // widened context for the AI: a summary + the latest transactions with details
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

    // categories
    const catKeys = Object.keys(byCat).sort((a, b) => byCat[b] - byCat[a]);
    if (catKeys.length) {
      s += '\nBy category: ' + catKeys.map(c => c + ' ' + TextUtils.fmt(byCat[c])).join(', ');
    }

    // 🔥 the last 15 transactions with details; this is what lets the AI answer specific questions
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

    // debts (each currency on its own) + holds and earmarks
    const book = this.debtBook();
    const owed = Object.keys(book.owed)
      .filter(p => Object.keys(book.owed[p]).some(c => book.owed[p][c] >= 0.5))
      .map(p => p + ' ' + this.curLine(book.owed[p])).join(', ');
    const due = Object.keys(book.due)
      .filter(p => Object.keys(book.due[p]).some(c => book.due[p][c] >= 0.5))
      .map(p => p + ' ' + this.curLine(book.due[p])).join(', ');
    if (owed) s += '\nHe owes: ' + owed;
    if (due) s += '\nOwed to him: ' + due;

  // 🤝✋ v47: so the AI knows the difference between «I borrowed from him» and «he left money with me»
    const hb = this.holdsBook();
    const hl = Object.keys(hb.holds)
      .filter(p => Object.keys(hb.holds[p]).some(c => hb.holds[p][c] >= 0.5))
      .map(p => p + ' ' + this.curLine(hb.holds[p])).join(', ');
    const ml = Object.keys(hb.marks)
      .filter(p => Object.keys(hb.marks[p]).some(c => hb.marks[p][c] >= 0.5))
      .map(p => p + ' ' + this.curLine(hb.marks[p])).join(', ');
    if (hl) s += '\nHolding for others (not his money): ' + hl;
    if (ml) s += '\nEarmarked (his money, reserved): ' + ml;

    // 🤝 v70: the holds LEDGER rides too · the 14/12 incident: the question
    //    «امتى خدت كل امانة وكل امانة كانت عمال اي؟» got answered
    //    «البيانات المسجلة مش موضحة» because the AI saw the TOTAL («تيتة 5,000») but never
    //    the rows. Every hold movement now carries its own
    //    line - date, person, signed amount, the reason as written. Oldest first, capped at
    //    12 rows (a context is a budget, /holds <name> is the full ledger).
    //    🤝 v71: linked reasons fold into ONE line («تيتة +2,000 · «جمعية معايا»: 1,000
    //    «من» 11-27 + 1,000 «من» 12-12» is how the owner counts it) and the learned
    //    links ride along, so the answer to «اي هي امانات تيتة؟» finally reads like
    //    one gam'eya, two payments.
    const holdRows = all
      .filter(t => t.kind === 'hold_in' || t.kind === 'hold_out')
      .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
      .slice(-12);
    if (holdRows.length) {
      s += '\nHolds ledger (oldest first, +received/-returned, each with its date and reason):';
      const done = {};
      holdRows.forEach(function (t) {
        const cur = t.currency || 'EGP';
        // a note-less row keeps its own v70 line ALWAYS - two holds in one message
        // («ساب ٥٠٠ و ٣٠٠ امانة») must never collide on a dedupe key and vanish
        if (!t.note) {
          s += '\n' + t.date + ' ' + t.category + ' ' + (t.kind === 'hold_in' ? '+' : '-') +
               TextUtils.fmt(t.amount) + ' ' + cur;
          return;
        }
        const key = t.category + '|' + canonHoldReason(t.note) + '|' + cur;
        if (done[key]) return;
        done[key] = true;
        const g = holdRows.filter(function (x) {
          return x.category === t.category && (x.currency || 'EGP') === cur && x.note &&
            canonHoldReason(x.note) === canonHoldReason(t.note);
        });
        const net = g.reduce(function (sm, x) {
          return sm + (x.kind === 'hold_in' ? x.amount : -x.amount); }, 0);
        const parts = g.map(function (x) {
          return (x.kind === 'hold_out' ? '-' : '') + TextUtils.fmt(x.amount) + ' ' + DateUtils.shortDate(x.date);
        }).join(' + ');
        s += '\n' + t.date + ' ' + t.category + ' ' + (net >= 0 ? '+' : '') + TextUtils.fmt(net) +
             ' ' + cur + ' (' + t.note + (g.length > 1 ? ': ' + parts : '') + ')';
      });
    }
    // 🤝 v71: the learned reason links ride along - the AI must know «جمعية» IS «جمعية معايا»
    //    (the 02:04 hint died as «تمام، فهمت»; now it lives in the book)
    try {
      const lk = getHoldReasonLinks();
      const lkList = Object.keys(lk).slice(0, 10)
        .map(function (k) { return k + ' = ' + lk[k]; }).join(', ');
      if (lkList) s += '\nLinked hold reasons (the same thing, use them as one): ' + lkList;
    } catch (e) { /* the links are a bonus, never a blocker */ }

    return s + '.';
  }
}

// ═══ 🔍 v64: the audit engine (pure) ═══
// auditFlagRows(all, today): flags the suspicious rows of a LIVE ledger. Pure statistics,
// zero AI and zero sheet access (the caller passes the rows), so /selftest can exercise
// it dry-run. The four rules (the Sheet-correction ask):
//   other : an expense/income categorized «Other» · the extraction was not sure about it
//   amount: an expense ≥ SPIKE_X × its category's median (peers inside the window), with a
//           gap of at least SPIKE_MIN_DIFF, so steady small categories never fire
//   date  : a future date (always wrong), or (for non-off kinds) the LONE oldest row
//           isolated from the rest of the ledger by more than BEFORE_GAP_DAYS (a stray
//           date before the ledger's real beginning), or older than OLD_DAYS (a year typo)
//   dup   : the same kind+category+currency+amount+TEXT as ANOTHER group within DUP_DAYS
//           (a resend) · v68: a settled routine never fires, only the first repeat ever asks,
//           and a fast resend (inside DUP_FAST_HOURS) always fires; identical rows inside ONE
//           message are a deliberate split, never a dup
// Returns { total, rows, counts, groups }: rows = the flagged rows themselves (⚠️ on the
//           cards), groups are the reply-edit units (one card each), newest first, and
// each carries the WHOLE group's rows (a reply replaces the whole group) with the flagged
// rows marked: { mid, flags: {other:n,...}, rows: [{ tx, flags: { reasons, median, dupOf, dateWhy } }] }
// 🔧 v68: the duplicate text key · the user's own words, normalized until only the letters
// that identify the purchase remain: diacritics, hamza forms, digits (Arabic and Latin),
// punctuation and currency words all fold away, so «مواصلات ٣٠ج» and «مواصلات 30 ج» are
// ONE key while «مواصلات من الشغل للبيت» honestly stays its own purchase.
function normDupText(s) {
  const t = String(s || '')
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
    .replace(/[0-9\u0660-\u0669\u06F0-\u06F9]/g, ' ')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const DROP = { 'ج': 1, 'جنيه': 1, 'جنيها': 1, 'جنيات': 1, 'egp': 1, 'le': 1,
                 'pound': 1, 'pounds': 1, 'ب': 1, 'بال': 1 };
  return t.split(' ').filter(function (w) { return w && !DROP[w]; }).join(' ');
}

function auditFlagRows(all, today, cfg) {
  const A = cfg || (CONFIG.AUDIT || {});
  const base = CONFIG.BASE_CURRENCY || 'EGP';
  all = all || [];
  const days = function (fromIso, toIso) {
    return Math.round((new Date(toIso) - new Date(fromIso)) / 86400000);
  };

  // the ledger's own beginning · the oldest day can never flag itself (it IS the
  // beginning), so the rule hunts the LONE oldest row: a single row at the earliest
  // date, isolated from the second-earliest date by more than BEFORE_GAP_DAYS · a stray
  // entry older than everything else. A cluster (an imported batch, a real first week)
  // anchors the ledger and never fires.
  const dateCount = {};
  all.forEach(function (t) {
    if (String(t.kind).indexOf('_off') !== -1) return;   // old money is old by design
    dateCount[t.date] = (dateCount[t.date] || 0) + 1;
  });
  const sortedDays = Object.keys(dateCount).sort();     // ISO strings sort chronologically
  const d1 = sortedDays[0] || null, d2 = sortedDays[1] || null;
  const strayFirstDay = (d1 && d2 && dateCount[d1] === 1 &&
                         days(d1, d2) > (A.BEFORE_GAP_DAYS || 30)) ? d1 : null;

  const byTx = new Map();
  const acked = (A.ACKED && typeof A.ACKED.indexOf === 'function') ? A.ACKED : null;
  const flag = function (t, reason, extra) {
    // 👌 v68: a group the owner blessed with «عادي» never asks again, for any reason
    if (acked && acked.indexOf(String(t.messageId || '')) !== -1) return null;
    const f = byTx.get(t) || { reasons: [], median: null, dupOf: null, dateWhy: '' };
    if (f.reasons.indexOf(reason) === -1) f.reasons.push(reason);
    if (extra) Object.keys(extra).forEach(function (k) { f[k] = extra[k]; });
    if (!byTx.has(t)) byTx.set(t, f);
    return f;
  };

  // 1) «Other» needing review · 2) distant dates
  all.forEach(function (t) {
    if ((t.kind === 'expense' || t.kind === 'income') && t.category === 'Other')
      flag(t, 'other');
    if (t.date > today)
      flag(t, 'date', { dateWhy: 'future' });
    else if (String(t.kind).indexOf('_off') === -1) {
      if (strayFirstDay && t.date === strayFirstDay)
        flag(t, 'date', { dateWhy: 'before' });
      else if (days(t.date, today) > (A.OLD_DAYS || 365))
        flag(t, 'date', { dateWhy: 'old' });
    }
  });

  // 3) abnormal amounts vs the category's own median (base currency, expenses only)
  const byCat = {};
  all.forEach(function (t) {
    if (t.kind !== 'expense' || (t.currency || base) !== base) return;
    (byCat[t.category] = byCat[t.category] || []).push(t);
  });
  Object.keys(byCat).forEach(function (cat) {
    const rows = byCat[cat].slice()
      .sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
    rows.forEach(function (t) {
      const peers = rows.filter(function (p) {
        return p !== t && p.date <= t.date && days(p.date, t.date) <= (A.SPIKE_WINDOW_DAYS || 120);
      });
      if (peers.length < (A.SPIKE_MIN_SAMPLES || 4)) return;
      const v = peers.map(function (p) { return p.amount; }).sort(function (a, b) { return a - b; });
      const med = v.length % 2 ? v[(v.length - 1) / 2] : (v[v.length / 2 - 1] + v[v.length / 2]) / 2;
      if (t.amount >= (A.SPIKE_X || 3) * med && t.amount - med >= (A.SPIKE_MIN_DIFF || 500))
        flag(t, 'amount', { median: med });
    });
  });

  // 4) duplicates: the same kind+category+currency+amount+TEXT from another group within DUP_DAYS
  //    🔧 v68 (the 12/9 log: 52 false «مكرر» cards on a 253-row ledger - the daily commute,
  //    «فطار ٥٠», «اكل ١٥» - every honest repeat was crying wolf). Three rules now:
  //    · the key carries the normalized original text: «اوبر ملعب البادل ٣٠» no longer pairs
  //      with «مواصلات ٣٠» just for sharing the category and the amount
  //    · routine: a signature already seen before the original within DUP_ROUTINE_DAYS is a
  //      habit, never a duplicate - only the FIRST repeat of a brand-new pattern ever asks
  //    · fast resend: the same signature re-sent within DUP_FAST_HOURS (createdAt to createdAt)
  //      is the classic double-send: it always fires, habit or not
  const byKey = {};
  all.forEach(function (t) {
    const key = t.kind + '|' + t.category + '|' + (t.currency || base) + '|' +
                Number(t.amount).toFixed(2) + '|' + normDupText(t.rawText || t.note);
    (byKey[key] = byKey[key] || []).push(t);
  });
  const fastMs = (A.DUP_FAST_HOURS === undefined ? 3 : Number(A.DUP_FAST_HOURS)) * 3600000;
  const tsOf = function (t) {
    const d = t.createdAt ? new Date(t.createdAt) : null;
    return (d && !isNaN(d.getTime())) ? d.getTime() : null;
  };
  Object.keys(byKey).forEach(function (key) {
    const rows = byKey[key].slice().sort(function (a, b) {
      if (a.date !== b.date) return a.date < b.date ? -1 : 1;
      const ca = String(a.createdAt || ''), cb = String(b.createdAt || '');
      if (ca !== cb) return ca < cb ? -1 : 1;
      return String(a.messageId || '') < String(b.messageId || '') ? -1 : 1;
    });
    for (var i = 1; i < rows.length; i++) {
      // identical rows inside one message = a deliberate split (2× coffee), never a duplicate
      if (String(rows[i].messageId || '') === String(rows[i - 1].messageId || '')) continue;
      if (days(rows[i - 1].date, rows[i].date) > (A.DUP_DAYS || 2)) continue;
      // the fast resend: minutes apart, the classic double-send - always fires
      // the fast resend: minutes apart on the SAME day, the classic double-send - always fires
      // (the same-day gate keeps a history import batch - minutes apart in createdAt, but on
      // different real dates - from ever reading as a double-send)
      const ta = tsOf(rows[i]), tb = tsOf(rows[i - 1]);
      const fast = fastMs > 0 && ta !== null && tb !== null &&
rows[i].date === rows[i - 1].date && (ta - tb) <= fastMs;
      // the routine: the same signature existed before the original inside the window → a habit
      const routine = i >= 2 &&
        days(rows[i - 2].date, rows[i - 1].date) <= (A.DUP_ROUTINE_DAYS || 14);
      if (fast || !routine) flag(rows[i], 'dup', { dupOf: rows[i - 1] });
    }
  });

  // group the flags by their message group (the reply-edit unit) · a row with no group
  // stands alone as its own card (it cannot be reply-fixed, the card says so)
  const groups = {}, order = [];
  byTx.forEach(function (f, t) {
    const mid = String(t.messageId || '');
    const key = mid || 'row:' + all.indexOf(t);
    if (!groups[key]) { groups[key] = { mid: mid || null, flags: {}, rows: [] }; order.push(key); }
    f.reasons.forEach(function (r) { groups[key].flags[r] = (groups[key].flags[r] || 0) + 1; });
    groups[key].rows.push({ tx: t, flags: f });
  });

  // each card carries the WHOLE group (a reply replaces it all): the flagged rows keep
  // their marks, the clean siblings ride along unmarked for context
  order.forEach(function (k) {
    const g = groups[k];
    if (!g.mid) return;
    const marks = {};
    g.rows.forEach(function (r) {
      marks[r.tx.kind + '|' + r.tx.category + '|' + Number(r.tx.amount).toFixed(2) + '|' + r.tx.date] = r.flags;
    });
    g.rows = all.filter(function (t) { return String(t.messageId || '') === g.mid; })
      .map(function (t) {
        return {
          tx: t,
          flags: marks[t.kind + '|' + t.category + '|' + Number(t.amount).toFixed(2) + '|' + t.date] ||
                 { reasons: [], median: null, dupOf: null, dateWhy: '' }
        };
      });
  });

  const list = order.map(function (k) { return groups[k]; })
    .sort(function (a, b) {
      const da = a.rows[a.rows.length - 1].tx.date, db = b.rows[b.rows.length - 1].tx.date;
      return da < db ? 1 : da > db ? -1 : 0;    // newest first: recent mistakes matter first
    });

  const counts = { other: 0, amount: 0, date: 0, dup: 0 };
  byTx.forEach(function (f) { f.reasons.forEach(function (r) { counts[r] = (counts[r] || 0) + 1; }); });
  return { total: all.length, rows: byTx.size, counts: counts, groups: list };
}

// ═══ 📅 v66: the commitments schedule (pure) ═══
// installmentSchedule(c, todayIso): the calendar of ONE commitment, computed, never stored:
//   due dates are monthly at dueDay, starting from the add month when its dueDay was still
//   ahead, otherwise next month (a fresh installment starts NEXT month: the honest Egyptian
//   reading of «شريته النهارده» is that the first payment is the month after). A due exactly
//   TODAY is still open (daysToDue 0). months = 0 means an open-ended commitment (no end
//   until /uninstall): monthsLeft and remaining are null, the calendar still tracks the dues.
//   installmentPaidMatch(monthExpenses, name): the read-time join over this month's EGP expenses
//   whose text mentions the commitment name. Zero sheet access, so /selftest exercises it dry.
function normInstallName(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0640]/g, '')     // diacritics + tatweel
    .replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
    .replace(/(\d+(?:[.,]\d+)?)(ج|جنيه|egp)/g, '$1 $2')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function installmentSchedule(c, todayIso) {
  const today = String(todayIso || DateUtils.today());
  const dueDay = Math.min(Math.max(1, Number(c.dueDay) || 1), 28);
  const added = String(c.added || today);
  // the first due: the add month when the dueDay was still ahead, else the next month
  let firstDue = added.slice(0, 7) + '-' + ('0' + dueDay).slice(-2);
  if (added > firstDue) firstDue = DateUtils.addMonthsIso(firstDue, 1);
  // the dues that already passed (a due TODAY is open, not passed)
  let passed = 0, due = firstDue;
  while (due < today) { passed++; due = DateUtils.addMonthsIso(due, 1); }
  const months = Number(c.months) || 0;
  const monthsLeft = months > 0 ? Math.max(0, months - passed) : null;
  return {
    dueDay: dueDay, firstDue: firstDue, passed: passed, monthsLeft: monthsLeft,
    nextDue: due,
    daysToDue: Math.round((new Date(due) - new Date(today)) / 86400000),
    remaining: monthsLeft === null ? null : monthsLeft * (Number(c.monthly) || 0)
  };
}

function installmentPaidMatch(monthExpenses, name) {
  const key = normInstallName(name);
  if (!key) return false;
  return (monthExpenses || []).some(function (t) {
    return normInstallName([t.rawText, t.note, t.category].join(' ')).indexOf(key) !== -1;
  });
}

// ═══ 💳 v68: the card settlement engines (pure) ═══
// cardOpenRows(all): the open purchases, oldest first. A purchase settles FULLY (never a
//   half purchase), so the pairing is a FIFO queue per purpose+currency: every card_out
//   (a settlement release) pops the oldest open purchase of the same purpose. Zero sheet
//   access, so /selftest and the tests exercise it dry.
function cardOpenRows(all) {
  const queues = {};
  (all || []).forEach(function (t) {
    if (t.kind !== 'card' && t.kind !== 'card_out') return;
    const key = String(t.category || '') + '|' + (t.currency || 'EGP');
    const q = queues[key] = queues[key] || [];
    if (t.kind === 'card') q.push(t);
    else q.shift();                       // a release pops the oldest purchase of the pair
  });
  const open = [];
  Object.keys(queues).forEach(function (k) {
    queues[k].forEach(function (t) { open.push(t); });
  });
  open.sort(function (a, b) {             // oldest first: the statement settles the oldest
    if (a.date !== b.date) return a.date < b.date ? -1 : 1;
    return String(a.messageId || '') < String(b.messageId || '') ? -1 : 1;
  });
  return open;
}

// settleCardRows(open, amount): which purchases the payment covers, oldest first, each one
//   WHOLE (a purchase is never half-settled; the rest waits for the next bill). amount null
//   = the whole statement. Returns the settle list + leftovers + the overpayment note.
function settleCardRows(open, amount) {
  const rows = (open || []).slice();
  const total = rows.reduce(function (s, t) { return s + t.amount; }, 0);
  let budget = (amount === null || amount === undefined) ? total : Number(amount);
  const settle = [];
  while (rows.length && budget >= rows[0].amount - 0.005) {
    settle.push(rows.shift());
    budget -= settle[settle.length - 1].amount;
  }
  const paid = settle.reduce(function (s, t) { return s + t.amount; }, 0);
  return { settle: settle, left: rows, paid: paid,
           over: (amount !== null && amount !== undefined && Number(amount) > total + 0.005)
                  ? Number(amount) - total : null };
}

// ═══ 🗄️ v67: the annual archive plan (pure) ═══
// planArchiveRows(rawRows, cutoffIso): which of the sheet's raw rows move to the archive
//   tab (a valid ISO date strictly before the cutoff - the void mirrors travel with their
//   originals because a cancellation row carries the original's date). Ghost rows (all
//   eleven cells blank, the formatting-only rows that inflate getLastRow) are counted so
//   the reply can say what the trim removed. Pure: zero sheet access, /selftest exercises it.
function planArchiveRows(rawRows, cutoffIso) {
  const cutoff = String(cutoffIso || '');
  const move = [], keep = [];
  let ghost = 0, oldest = null, newest = null;
  (rawRows || []).forEach(function (r, i) {
    const row = (r && r.rowIndex !== undefined) ? r.row : r;   // accepts {row,rowIndex} or plain rows
    const cells = (row || []).slice(0, 11);
    const date = DateUtils.normalizeCell(cells[0]);
    const isDate = /^\d{4}-\d{2}-\d{2}$/.test(String(date));
    const blank = cells.every(function (c) { return c === '' || c === null || c === undefined; });
    if (blank) { ghost++; return; }
    if (isDate && cutoff && date < cutoff) {
      move.push({ rowIndex: i + 2, row: row, date: date });   // +2: sheet row (header row is 1)
      if (!oldest || date < oldest) oldest = date;
      if (!newest || date > newest) newest = date;
    } else keep.push({ rowIndex: i + 2, row: row });
  });
  return { move: move, keep: keep, ghost: ghost, oldest: oldest, newest: newest };
}

// ═══ 💬 v69: the debt board engines (pure) ═══
// A REPLY on the /debts card is plain Egyptian: «سددت عبدالرحمن ٥٠٠», «جمعت منه ٣٠٠»,
// «عبدالرحمن ملهوش حاجة عندي», «سابها عندي أمانة», «امسح عبدالرحمن». The 12/12 incident
// (the same sentence answered with a lip-service «تمام» while nothing was written) is the
// reason these engines exist: every board reply becomes a REAL write or a precise question,
// never a silent nod. All three are pure (zero sheet access), so /selftest and the tests
// exercise them dry.

// normalization for board talk: Arabic digits to Latin, diacritics/tatweel out, alef/ya/
// ta-marbuta unified, punctuation to spaces, whitespace collapsed
function normBoardText(s) {
  return String(s || '')
    .replace(/[٠-٩]/g, function (c) { return String('٠١٢٣٤٥٦٧٨٩'.indexOf(c)); })
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// the action verbs of the board, checked in priority order (a void word wins over a repay
// word: «امسح» is never a settlement, and «سابها أمانة» is never a plain collection)
const BOARD_ACTIONS = [
  { action: 'void',      words: ['امسح', 'امسحي', 'احذف', 'احذفي', 'الغي', 'اسحب', 'كان غلط', 'غلطان',
                                 'cancel', 'delete'] },
  { action: 'tohold',    words: ['امانه', 'سابها', 'سيبها', 'خليها امانه', 'hold'] },
  { action: 'collected', words: ['جمعت', 'استردت', 'قبضت', 'جاني', 'جالي', 'وصلني', 'ردالي', 'رد لي',
                                 'رجعالي', 'رجع لي', 'اخدت من', 'خدت من', 'collected', 'got back'] },
  { action: 'repaid',    words: ['سددت', 'سدد', 'دفعت', 'عوضت', 'اديت', 'رجعت ل', 'رجعتل',
                                 'repaid', 'paid', 'sent to'] },
  { action: 'settled',   words: ['مالوش حاجه', 'ملهوش حاجه', 'مالوش اي حاجه', 'ملهوش اي حاجه',
                                 'مالوش نصيب', 'مفيش بيننا', 'مفيش حاجه بيننا', 'خلاص بيننا',
                                 'تقفل', 'تسويه', 'بري', 'سامحني', 'تنينا', 'سويناها',
                                 'settled', 'square', 'we are even'] }
];

// «لسه»/«بعدين» say it has NOT happened yet: the board refuses to record a future promise
// (the honest answer is the precise ask, never a lip-service «تمام» and never a phantom write)
const BOARD_NEGATION = ['لسه', 'لسسه', 'بعدين', 'not yet', 'later'];

// filler words that carry direction/grammar but never identity or amount («علي» is a NAME,
// so it never goes here - the pronoun forms «عليه/عليا» do). v70: «منها» joins «منه»
// («جمعت منها ٣٠٠» / «خدت منها كمان» are grammar, never a person)
const BOARD_FILLER = ['عندي', 'عليا', 'عليه', 'عنده', 'له', 'لي', 'ليه', 'ل', 'من', 'منه', 'منها', 'على', 'في',
  'حاجه', 'اي', 'كل', 'كله', 'كلها', 'خلاص', 'بيننا', 'دلوقتي', 'النهارده', 'بالكامل', 'بالظبط',
  'يا', 'بقي', 'سابها', 'سيبها', 'دي', 'ده', 'فلوس', 'فلوسي', 'حساب', 'الحساب'];

// is this token an amount? «500» · «500ج» · «500egp» · «ج500» · «1,500» · «1.5» (all pure)
function boardAmount(token) {
  const m = String(token || '').match(/^(\d+(?:[.,]\d+)?)(?:ج|جنيه|جنيها|جنيهات|egp|le|pounds)?$/i) ||
            String(token || '').match(/^(?:ج|egp|le|pounds)(\d+(?:[.,]\d+)?)$/i);
  if (!m) return null;
  const v = Number(String(m[1]).replace(',', '.'));
  return (isFinite(v) && v > 0) ? v : null;
}

function isBoardUnit(token) {
  return /^(ج|جنيه|جنيها|جنيهات|egp|le|pounds)$/i.test(String(token || ''));
}

// parseDebtBoardReply(text): the pure Egyptian parser of a board reply.
//   { action: 'repaid'|'collected'|'settled'|'tohold'|'void'|'unknown',
//     person: the raw name string typed ('' when absent), amount: number | null (full) | 'half' }
// «نص/نصف» is an explicit half marker: the handler computes half the open balance.
function parseDebtBoardReply(text) {
  const t = normBoardText(text);
  if (!t) return { action: 'unknown', person: '', amount: null };
  // a promise is not a movement: «لسه»/«بعدين» never record anything (Arabic matches inside
  // the word, the English ones must be whole tokens - «related» is not «later»)
  const toks = t.split(' ');
  if (BOARD_NEGATION.some(function (w) {
        const n = normBoardText(w);
        return /[\u0600-\u06FF]/.test(n) ? t.indexOf(n) !== -1 : toks.indexOf(n) !== -1;
      }))
    return { action: 'unknown', person: '', amount: null };
  let action = 'unknown';
  for (let i = 0; i < BOARD_ACTIONS.length; i++) {
    if (BOARD_ACTIONS[i].words.some(function (w) { return t.indexOf(normBoardText(w)) !== -1; })) {
      action = BOARD_ACTIONS[i].action;
      break;
    }
  }
  if (action === 'unknown') return { action: 'unknown', person: '', amount: null };

  // tokens minus the matched action words, units, fillers, amounts and dates = the person
  // a token carrying an action word inside («امسحها», «سددها», «جمعتها») is grammar, not a name
  let tokens = t.split(' ').filter(Boolean);
  const drop = {}, stems = [];
  BOARD_ACTIONS.forEach(function (a) {
    a.words.forEach(function (w) {
      normBoardText(w).split(' ').forEach(function (x) {
        drop[x] = true;
        if (x.length >= 4) stems.push(x);
      });
    });
  });
  const name = [];
  let amount = null;
  for (let i = 0; i < tokens.length; i++) {
    const tk = tokens[i];
    if (drop[tk]) continue;
    if (stems.some(function (s) { return tk.indexOf(s) !== -1; })) continue;
    const a = boardAmount(tk);
    if (a !== null) { if (amount === null) amount = a; continue; }
    if (isBoardUnit(tk)) continue;
    // v70: the attached forms «نصها/نصفها» are half markers too (the debt board's
    // «سددت له نصها» used to leak them into the name) - a half, never a person
    if (tk === 'نص' || tk === 'نصف' || tk === 'نصها' || tk === 'نصفها') { if (amount === null) amount = 'half'; continue; }
    if (/^\d{4}-\d{1,2}-\d{1,2}$/.test(tk)) continue;   // a date rides along silently
    if (BOARD_FILLER.indexOf(tk) !== -1) continue;
    name.push(tk);
  }
  return { action: action, person: name.join(' ').trim(), amount: amount };
}

// resolveNameInList(names, raw): one name, one truth - exact/canonical first, then a unique
//   containment both ways (space-insensitive: «عبد الرحمن» = «عبدالرحمن»). Zero hits or two
//   hits return null: the board never flips a coin.
function resolveNameInList(names, raw) {
  const want = normBoardText(raw);
  if (!want || !names || !names.length) return null;
  const uniq = names.filter(function (p, i, a) { return a.indexOf(p) === i; });
  const canon = canonicalPerson(String(raw || '').trim());
  if (uniq.indexOf(canon) !== -1) return canon;
  const ws = want.replace(/\s/g, '');
  const hits = uniq.filter(function (n) {
    const nn = normBoardText(n);
    const ns = nn.replace(/\s/g, '');
    return nn === want || ns === ws ||
           (want.length >= 3 && ns.indexOf(ws) !== -1) ||
           (nn.length >= 3 && ws.indexOf(ns) !== -1);
  });
  return hits.length === 1 ? hits[0] : null;
}

// resolveBoardPerson(book, raw): match a typed name against the debt book honestly.
//   exact/canonical first, then a containment both ways (unique only: two hits are ambiguous,
//   never a coin toss). Returns { person, ambiguous } - person null with ambiguous=false
//   means «unknown name», null with ambiguous=true means «the reply must say which one».
function resolveBoardPerson(book, raw) {
  const want = normBoardText(raw);
  if (!want) return { person: null, ambiguous: false };
  const names = Object.keys((book && book.owed) || {}).concat(Object.keys((book && book.due) || {}))
    .filter(function (p, i, arr) { return arr.indexOf(p) === i; });
  const hit = resolveNameInList(names, raw);
  if (hit) return { person: hit, ambiguous: false };
  const ws = want.replace(/\s/g, '');
  const hits = names.filter(function (n) {
    const nn = normBoardText(n);
    const ns = nn.replace(/\s/g, '');
    return nn === want || ns === ws ||
           (want.length >= 3 && ns.indexOf(ws) !== -1) ||
           (nn.length >= 3 && ws.indexOf(ns) !== -1);
  });
  if (hits.length > 1) return { person: null, ambiguous: true };
  return { person: null, ambiguous: false };
}

// boardOpenRows(all): the open debt book with ages - per person per side the live net balance
//   per currency plus «since»: the oldest date whose money is still inside the open balance
//   (the same FIFO walk the statement uses: the newest rows net out first, the open money
//   belongs to the oldest surviving row). Pure, so /selftest exercises it dry.
function boardOpenRows(all) {
  const sides = {
    owed: { plus: ['loan_in', 'loan_in_off'], minus: ['repay_out'] },
    due:  { plus: ['loan_out', 'loan_out_off'], minus: ['repay_in'] }
  };
  const byPerson = { owed: {}, due: {} };
  (all || []).forEach(function (t) {
    Object.keys(sides).forEach(function (side) {
      const kinds = sides[side];
      if (kinds.plus.indexOf(t.kind) === -1 && kinds.minus.indexOf(t.kind) === -1) return;
      const per = byPerson[side][t.category] = byPerson[side][t.category] || [];
      per.push({
        date: t.date,
        cur: t.currency || 'EGP',
        rel: kinds.plus.indexOf(t.kind) !== -1 ? t.amount : -t.amount
      });
    });
  });
  const out = { owed: {}, due: {} };
  Object.keys(byPerson).forEach(function (side) {
    Object.keys(byPerson[side]).forEach(function (person) {
      const rows = byPerson[side][person].sort(function (a, b) { return a.date < b.date ? -1 : 1; });
      const bal = {};
      rows.forEach(function (r) { bal[r.cur] = (bal[r.cur] || 0) + r.rel; });
      const open = Object.keys(bal).some(function (c) { return bal[c] >= 0.5; });
      if (!open) return;
      let since = null;
      // per base-currency net: the oldest row still carrying the open balance (the FIFO walk
      // the statement uses: repayments return the oldest money first, so the open money
      // belongs to the oldest surviving row - walk from the newest until the tail nets to bal)
      const cur = Object.keys(bal).filter(function (c) { return bal[c] >= 0.5; })[0];
      const relRows = rows.filter(function (r) { return r.cur === cur; });
      let acc = 0;
      for (let i = relRows.length - 1; i >= 0; i--) {
        acc += relRows[i].rel;
        if (relRows[i].rel > 0 && Math.abs(acc - bal[cur]) < 0.01) { since = relRows[i].date; break; }
      }
      if (!since) since = relRows[0].date;
      out[side][person] = { bal: bal, since: since };
    });
  });
  return out;
}

// ═══ 🤝 v70: the holds ledger engine (pure) ═══
// The 14/12 incident: «امتى خدت كل امانة وكل امانة كانت عمال اي؟» got answered
// «البيانات المسجلة مش موضحة تاريخ استلامها أو سببها» while every hold row in the sheet
// HAS its date and its reason. The data was never missing - it had no door.

// holdsLedger(all, person): one person's hold ledger. rows = every hold_in/hold_out
// movement oldest first (each carries its own date + note = the reason as written).
// net = the live balance per currency. open = per currency { n, since }: FIFO - a return
// closes the OLDEST hold first (a partial return shrinks it), so «3 أمانات» means three
// movements with dates still open, and «since» is the oldest of them. Pure: rows in,
// numbers out, so /selftest exercises it dry.
// 🤝 v71: the queue entries carry their NOTE, and a return whose note names the reason
//    consumes THOSE holds first (the 14/12 incident: «رد أمانة لعبد الرحمن» must close
//    the hold FOR Abdelrahman, not the oldest gam'eya that happens to sit before it) -
//    plain note-less returns (the board's «سلمتها ٥٠٠») keep the pure FIFO of v70.
function holdsLedger(all, person) {
  const rows = (all || [])
    .filter(t => (t.kind === 'hold_in' || t.kind === 'hold_out') && t.category === person)
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const net = {}, queues = {};   // queues: per currency, the FIFO of open holds {v, d, note}
  rows.forEach(function (t) {
    const cur = t.currency || 'EGP';
    net[cur] = (net[cur] || 0) + (t.kind === 'hold_in' ? t.amount : -t.amount);
    const q = queues[cur] = queues[cur] || [];
    if (t.kind === 'hold_in') q.push({ v: t.amount, d: t.date, note: t.note || '' });
    else {
      let back = t.amount;
      // a reasoned return: the entries sharing its reason die first, then the rest FIFO
      if (t.note) {
        for (let i = 0; i < q.length && back > 0.005; i++) {
          if (!q[i].note || !reasonOverlap(q[i].note, t.note)) continue;
          if (q[i].v <= back) { back = Math.round((back - q[i].v) * 100) / 100; q.splice(i, 1); i--; }
          else { q[i].v = Math.round((q[i].v - back) * 100) / 100; back = 0; }
        }
      }
      for (let i = 0; i < q.length && back > 0.005; i++) {
        if (q[i].v <= back) { back = Math.round((back - q[i].v) * 100) / 100; q.splice(i, 1); i--; }
        else { q[i].v = Math.round((q[i].v - back) * 100) / 100; back = 0; }
      }
    }
  });
  const open = {};
  Object.keys(queues).forEach(function (cur) {
    const q = queues[cur].filter(function (h) { return h.v >= 0.005; });
    if (!q.length) return;
    open[cur] = { n: q.length, since: q[0].d };
  });
  // 🤝 v71: the live queues ride along (the return-target search reads them): each entry
  //    is the STILL-OPEN remainder of one hold, with its date and its reason
  return { rows: rows, net: net, open: open, queues: queues };
}

// reasonOverlap(a, b): do two hold reasons tell the same story? True when the linked
// reasons match (a learned link), or one text contains the other, or they share a word
// of 4+ letters - «رد أمانة لعبد الرحمن» overlaps «لعبد الرحمن» (containment) and
// «جمعية معايا» overlaps «جمعية» (the shared word), while «جمعية» never touches
// «لعبد الرحمن». Empty reasons never overlap.
function reasonOverlap(a, b) {
  const na = normBoardText(a), nb = normBoardText(b);
  if (!na || !nb) return false;
  if (canonHoldReason(na) && canonHoldReason(na) === canonHoldReason(nb)) return true;
  const as = na.replace(/\s/g, ''), bs = nb.replace(/\s/g, '');
  if (as.length >= 4 && bs.indexOf(as) !== -1) return true;
  if (bs.length >= 4 && as.indexOf(bs) !== -1) return true;
  const aw = na.split(' '), bw = nb.split(' ');
  for (let i = 0; i < aw.length; i++)
    if (aw[i].length >= 4 && bw.indexOf(aw[i]) !== -1) return true;
  return false;
}

// 🤝 v71: the 14/12 incident's second half - «جمعية هي هي نفس جمعية معايا» was answered
// «تمام، فهمت» and the ledger kept listing the same gam'eya as two reasons.
// holdLedgerLines(rows, lang): the display lines of one person's hold ledger. A row
// WITHOUT a reason keeps its own line (the v70 displayLine); rows whose reasons are
// LINKED («جمعية» = «جمعية معايا») fold into ONE line - the reason as first written, the
// net total, and every date with its amount («2,000 EGP · جمعية معايا: 1,000 من 11-27 + 1,000 من 12-12»), so
// «الجمعية اللي معايا» finally reads as one story. The order follows
function holdLedgerLines(rows, lang) {
  const groups = {}, seen = {}, lines = [];
  (rows || []).forEach(function (t) {
    if (!t.note) return;
    const key = canonHoldReason(t.note) + '|' + (t.currency || 'EGP');
    groups[key] = groups[key] || { reason: t.note, cur: t.currency || 'EGP', txs: [] };
    groups[key].txs.push(t);
  });
  (rows || []).forEach(function (t) {
    if (!t.note) { lines.push(t.displayLine(lang)); return; }
    const key = canonHoldReason(t.note) + '|' + (t.currency || 'EGP');
    if (seen[key]) return;   // a group is emitted once, at its first member's position
    seen[key] = true;
    const g = groups[key];
    if (g.txs.length === 1) { lines.push(t.displayLine(lang)); return; }
    const net = g.txs.reduce(function (s, x) {
      return s + (x.kind === 'hold_in' ? x.amount : -x.amount); }, 0);
    const parts = g.txs.map(function (x) {
      return (x.kind === 'hold_out' ? '-' : '') + TextUtils.fmt(x.amount) +
             ' من ' + DateUtils.shortDate(x.date);
    }).join(' + ');
    lines.push(I18n.t('holdsReasonGroup', lang, {
      v: TextUtils.fmt(net), cur: TextUtils.esc(g.cur),
      reason: TextUtils.esc(g.reason), parts: parts }));
  });
  return lines;
}

// findHoldReturnTarget(all, name, currency): the 14/12 incident's core question - the
// user says «رديت امانات عبدالرحمن» while «عبدالرحمن» holds NOTHING; the money he named
// rides inside someone ELSE'S open hold, named in its reason («تيتة - لعبد الرحمن»).
// Walks every OTHER holder's open queue in that currency and collects the entries whose
// reason mentions the name (a link counts too: «جمعية» = «جمعية معايا»). Returns
// { holders: [person...], sum, note } - the unique holders found, the FIRST holder's
// matched open total and its reason as written. Pure: the save-gate and the board ask
// the same question of the same book, so the answer can never fork.
function findHoldReturnTarget(all, name, currency) {
  const want = normBoardText(name).replace(/\s/g, '');
  if (!want || want.length < 3) return { holders: [], sum: 0, note: '' };
  const perHolder = {};   // person -> { sum, note }
  const persons = [];
  (all || []).forEach(function (t) {
    if ((t.kind === 'hold_in' || t.kind === 'hold_out') &&
        (t.currency || 'EGP') === currency && persons.indexOf(t.category) === -1)
      persons.push(t.category);
  });
  persons.forEach(function (p) {
    if (normBoardText(p).replace(/\s/g, '') === want) return;   // his own ledger is never a candidate
    const led = holdsLedger(all, p);
    const q = led.queues[currency] || [];
    const hits = q.filter(function (h) {
      return h.note && reasonOverlap(h.note, name);
    });
    if (!hits.length) return;
    perHolder[p] = {
      sum: hits.reduce(function (s, h) { return s + h.v; }, 0),
      note: hits[0].note
    };
  });
  const holders = Object.keys(perHolder);
  return {
    holders: holders,
    sum: holders.length ? perHolder[holders[0]].sum : 0,
    note: holders.length ? perHolder[holders[0]].note : ''
  };
}

// guardHoldReturns(all, rows): the save-gate EVERY door shares - persistAndReply (the AI
// text/voice/photo/CSV), /unhold, the boards, /import and /history all write through
// finance.save, and the edit engine calls this gate directly - so a hold_out can never
// lie again (the 14/12 incident: «رديت امانات عبدالرحمن ٣٠٠٠» wrote a phantom -3,000
// under «عبدالرحمن» while «تيتة»'s «لعبد الرحمن» hold sat open, and the board kept saying
// 5,000). The rules, in order, per hold_out row:
//   1. the named person's OPEN balance covers the amount → the write passes as-is
//   2. a holder, but not enough → the precise ask (holdsAskBig), never a phantom negative
//   3. no open hold under the name → findHoldReturnTarget: a UNIQUE other holder whose
//      open holds mention the name in their reason, with enough matched money → the row
//      is REROUTED to that owner (category = the owner, note = «رد أمانة <reason>») and
//      the caller tells the story in the card
//   4. more than one candidate, or not enough matched money, or nothing anywhere → ONE
//      precise ask, and NOTHING of the batch is written (atomic: all rows or none)
// Pure: rows in, rows (or an ask) out - /selftest runs the incident itself dry.
function guardHoldReturns(all, rows) {
  const out = { rows: [], rerouted: [], ask: null };
  const book = (all || []).slice();   // the virtual book: accepted rows join it as we go
  const openHoldersList = function () {
    const per = {};
    book.forEach(function (t) {
      if (t.kind !== 'hold_in' && t.kind !== 'hold_out') return;
      const cur = t.currency || 'EGP';
      per[t.category] = per[t.category] || {};
      per[t.category][cur] = (per[t.category][cur] || 0) +
        (t.kind === 'hold_in' ? t.amount : -t.amount);
    });
    return Object.keys(per)
      .filter(function (p) { return Object.keys(per[p]).some(function (c) { return per[p][c] >= 0.5; }); })
      .map(function (p) { return '• ' + TextUtils.esc(p) + ': ' +
        Object.keys(per[p]).filter(function (c) { return per[p][c] >= 0.5; })
          .map(function (c) { return TextUtils.fmt(per[p][c]) + ' ' + c; }).join(' + '); })
      .join('\n') || '• -';
  };
  for (let i = 0; i < (rows || []).length; i++) {
    const t = rows[i];
    if (t.kind !== 'hold_out') { out.rows.push(t); book.push(t); continue; }
    const cur = t.currency || 'EGP';
    const led = holdsLedger(book, t.category);
    const bal = led.net[cur] || 0;
    if (bal >= t.amount - 0.005) { out.rows.push(t); book.push(t); continue; }
    if (bal >= 0.5) {   // rule 2: a holder, but the amount is above the open balance
      out.ask = { key: 'holdsAskBig',
        params: { name: TextUtils.esc(t.category), bal: TextUtils.fmt(bal) } };
      return out;
    }
    const hit = findHoldReturnTarget(book, t.category, cur);
    if (hit.holders.length === 1 && hit.sum >= t.amount - 0.005) {   // rule 3: the reroute
      const from = t.category;
      t.category = hit.holders[0];
      t.note = 'رد أمانة ' + hit.note;   // the ledger line tells the story by itself
      out.rows.push(t); book.push(t);
      out.rerouted.push({ from: from, to: t.category,
        v: t.amount, cur: cur, reason: hit.note });
      continue;
    }
    if (hit.holders.length === 1) {   // unique owner, not enough matched money
      out.ask = { key: 'holdsReturnAskBig',
        params: { name: TextUtils.esc(hit.holders[0]), reason: TextUtils.esc(hit.note),
                  bal: TextUtils.fmt(hit.sum) } };
      return out;
    }
    if (hit.holders.length > 1) {   // the name rides inside more than one person's holds
      out.ask = { key: 'holdsReturnAskWho', params: { name: TextUtils.esc(t.category),
        list: hit.holders.map(function (p) {
          return '• ' + TextUtils.esc(p) + ' (' + TextUtils.esc(hit.note) + ')';
        }).join('\n') } };
      return out;
    }
    out.ask = { key: 'holdsReturnNoOpen', params: { name: TextUtils.esc(t.category),
      list: openHoldersList() } };   // rule 4: nothing anywhere - the honest ask
    return out;
  }
  return out;
}

// resolveHoldPerson(hb, raw): the holds book's name resolver · the same honest matching
// as the debt board (exact/canonical first, then a containment both ways - a UNIQUE hit
// only). Zero or two hits ask, never a coin toss. Returns { person, ambiguous }.
function resolveHoldPerson(hb, raw) {
  const want = normBoardText(raw);
  if (!want) return { person: null, ambiguous: false };
  const names = Object.keys((hb && hb.holds) || {})
    .filter(p => Object.keys(hb.holds[p]).some(c => hb.holds[p][c] >= 0.5));
  const hit = resolveNameInList(names, raw);
  if (hit) return { person: hit, ambiguous: false };
  const ws = want.replace(/\s/g, '');
  const hits = names.filter(function (n) {
    const nn = normBoardText(n);
    const ns = nn.replace(/\s/g, '');
    return nn === want || ns === ws ||
           (want.length >= 3 && ns.indexOf(ws) !== -1) ||
           (nn.length >= 3 && ws.indexOf(ns) !== -1);
  });
  if (hits.length > 1) return { person: null, ambiguous: true };
  return { person: null, ambiguous: false };
}

// the action verbs of the HOLDS board (a reply on a holds card), checked in priority
// order: void wins over everything, and «سلمتها» (handing a hold back) never means a
// debt repayment - this board only touches hold rows
const HOLDS_BOARD_ACTIONS = [
  { action: 'void', words: ['امسح', 'امسحي', 'احذف', 'احذفي', 'الغي', 'اسحب', 'كان غلط', 'غلطان',
                            'cancel', 'delete'] },
  { action: 'gave', words: ['سلمت', 'سلمتها', 'رجعت ل', 'رجعتل', 'ردت', 'رددت', 'رجعت الامانه',
                             'سلمت الامانه', 'handed back', 'returned the hold'] },
  { action: 'took', words: ['ساب', 'سيب', 'سابت', 'سابت عندي', 'خدت من', 'زيادة', 'كمان امانه',
                            'امانه جديده', 'left more', 'new hold'] }
];

// holds-specific filler words (names never live here): «كمان» is «more», grammar not identity
const HOLDS_BOARD_FILLER = ['كمان', 'عندي', 'امانتها', 'حاجتها', 'معايا', 'معاي'];

// 🔗 v71: the reason-link verb of the holds board - «جمعية هي نفس جمعية معايا» is a
//    LEARNED truth, not small talk (the 02:04 hint got a bare «تمام، فهمت» and died).
//    Returns { action: 'link'|'unlink', person: '', amount: null, reasons: [a, b] } or
//    null when the reply is not a link sentence.
//    link: two letter-only sides (1-6 tokens) split by the first connector «نفس/زي/هي»,
//    the trailing «هي هي» cluster folds away; a digit or a movement verb («سلمت/سابت/امسح»)
//    disqualifies the sentence - a real movement always wins over a reading of it.
//    unlink: a delete word + «ربط» → the reason after «ربط» dies (parsed.reasons[0]).
function parseHoldReasonLink(t, toks) {
  const del = ['امسح', 'امسحي', 'احذف', 'احذفي', 'الغي', 'اسحب', 'كان غلط', 'غلطان', 'cancel', 'delete'];
  const at = toks.indexOf('ربط');
  if (at !== -1 && del.some(function (w) { return t.indexOf(normBoardText(w)) !== -1; })) {
    const rest = toks.slice(at + 1).filter(Boolean).join(' ').trim();
    return { action: 'unlink', person: '', amount: null, reasons: [rest, ''] };
  }
  const MOVE_WORDS = ['سلمت', 'سلمتها', 'ساب', 'سيب', 'سابت', 'خدت', 'ردت', 'رددت',
    'رجعت', 'امسح', 'احذف', 'الغي', 'handed', 'returned', 'left'];
  if (MOVE_WORDS.some(function (w) { return t.indexOf(w) !== -1; })) return null;
  const conns = ['نفس', 'زي', 'هي'];
  let at2 = -1;
  // the LAST connector wins: the incident's own sentence «جمعية هي هي نفس جمعية معايا»
  // splits at «نفس» - splitting at the first «هي» would leave the right side carrying
  // «هي نفس», while the last connector leaves a clean pair and the «هي هي» cluster
  // folds off the left side below
  for (let i = 0; i < toks.length; i++) {
    if (conns.indexOf(toks[i]) !== -1) at2 = i;
  }
  if (at2 < 1 || at2 >= toks.length - 1) return null;
  let left = toks.slice(0, at2);
  while (left.length && left[left.length - 1] === 'هي') left.pop();   // «هي هي نفس»
  const right = toks.slice(at2 + 1);
  if (!left.length || !right.length || left.length > 6 || right.length > 6) return null;
  if (/[0-9]/.test(t)) return null;   // a digit → a movement, never a link
  return { action: 'link', person: '', amount: null,
    reasons: [left.join(' '), right.join(' ')] };
}

// parseHoldsBoardReply(text): the pure parser of a reply on a HOLDS card.
//   { action: 'gave'|'took'|'void'|'link'|'unlink'|'unknown', person: the raw name typed
//     ('' when absent), amount: number | null (the full open balance) | 'half',
//     reasons: [a, b] (the link verbs only) }
// «سلمتها ٥٠٠» → gave 500 · «سلمتها كلها» → gave full · «سابت عندي كمان ٣٠٠» → took 300.
// 🔗 v71: «جمعية هي نفس جمعية معايا» → link · «امسح ربط جمعية» → unlink.
function parseHoldsBoardReply(text) {
  const t = normBoardText(text);
  if (!t) return { action: 'unknown', person: '', amount: null };
  const toks = t.split(' ');
  if (BOARD_NEGATION.some(function (w) {
        const n = normBoardText(w);
        return /[\u0600-\u06FF]/.test(n) ? t.indexOf(n) !== -1 : toks.indexOf(n) !== -1;
      }))
    return { action: 'unknown', person: '', amount: null };
  // 🔗 v71: the reason-link verbs are checked before the movement actions
  const link = parseHoldReasonLink(t, toks);
  if (link) return link;
  let action = 'unknown';
  for (let i = 0; i < HOLDS_BOARD_ACTIONS.length; i++) {
    if (HOLDS_BOARD_ACTIONS[i].words.some(function (w) { return t.indexOf(normBoardText(w)) !== -1; })) {
      action = HOLDS_BOARD_ACTIONS[i].action;
      break;
    }
  }
  if (action === 'unknown') return { action: 'unknown', person: '', amount: null };

  let tokens = t.split(' ').filter(Boolean);
  const drop = {}, stems = [];
  HOLDS_BOARD_ACTIONS.forEach(function (a) {
    a.words.forEach(function (w) {
      normBoardText(w).split(' ').forEach(function (x) {
        drop[x] = true;
        if (x.length >= 4) stems.push(x);
      });
    });
  });
  const name = [];
  let amount = null;
  for (let i = 0; i < tokens.length; i++) {
    const tk = tokens[i];
    if (drop[tk] || HOLDS_BOARD_FILLER.indexOf(tk) !== -1) continue;
    if (stems.some(function (s) { return tk.indexOf(s) !== -1; })) continue;
    const a = boardAmount(tk);
    if (a !== null) { if (amount === null) amount = a; continue; }
    if (isBoardUnit(tk)) continue;
    // v70: the attached forms «نصها/نصفها» are half markers too (the debt board's
    // «سددت له نصها» used to leak them into the name) - a half, never a person
    if (tk === 'نص' || tk === 'نصف' || tk === 'نصها' || tk === 'نصفها') { if (amount === null) amount = 'half'; continue; }
    if (/^\d{4}-\d{1,2}-\d{1,2}$/.test(tk)) continue;
    if (BOARD_FILLER.indexOf(tk) !== -1) continue;
    name.push(tk);
  }
  return { action: action, person: name.join(' ').trim(), amount: amount };
}
