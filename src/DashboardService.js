// ═══════════════ Dashboard ═══════════════
// Layer: Reports · builds the analytics tab and its charts
class DashboardService {
  constructor(categoryRepo, txRepo, runwayRepo) {
    this.categories = categoryRepo;
    this.tx = txRepo;
    this.runway = runwayRepo || null;
  }

  ensureSheet() {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    let sh = ss.getSheetByName(CONFIG.SHEETS.DASHBOARD);
    if (!sh) sh = ss.insertSheet(CONFIG.SHEETS.DASHBOARD);
    return sh;
  }

  build() {
    const sh = this.ensureSheet();
    const TX = CONFIG.SHEETS.TX;
    const LIVE = ',' + TX + '!$L:$L,TRUE';   // 🧹 v54: only live rows count
    const base = CONFIG.BASE_CURRENCY || 'EGP';

    sh.clear();
    sh.getCharts().forEach(c => { try { sh.removeChart(c); } catch (e) {} });
    this.ensureLiveColumn();   // 🧹 v54: live-row formulas on the Transactions sheet before anything reads them

    // ── Block 1: the last 6 months (real income and real spend, base currency only) ──
    //    💱 v48: the currency condition was added · USD expenses never pile onto EGP
    sh.getRange(1, 1).setValue('📈 Monthly Summary (live, ' + base + ')');
    const rows = [['Month', 'Income', 'Expense', 'Net']];
    for (let idx = 0; idx < 6; idx++) {
      const i = 5 - idx;
      const start = DateUtils.month(-i) + '-01';
      const end = (i === 0 ? DateUtils.month(1) : DateUtils.month(-i + 1)) + '-01';
      const r = idx + 3;
      rows.push([
        DateUtils.month(-i),
        '=SUMIFS(' + TX + '!$B:$B,' + TX + '!$D:$D,"income",' +
          TX + '!$C:$C,"' + base + '",' +
          TX + '!$A:$A,">=' + start + '",' + TX + '!$A:$A,"<' + end + '"' + LIVE + ')',
        '=SUMIFS(' + TX + '!$B:$B,' + TX + '!$D:$D,"expense",' +
          TX + '!$C:$C,"' + base + '",' +
          TX + '!$A:$A,">=' + start + '",' + TX + '!$A:$A,"<' + end + '"' + LIVE + ')',
        '=B' + r + '-C' + r
      ]);
    }
    sh.getRange(2, 1, rows.length, 4).setValues(rows);
    sh.getRange(2, 1, 1, 4).setFontWeight('bold');

    // ── Block 2: the current month by category (base currency) ──
    const cats = this.categories.getAll();
    if (cats.length) {
      sh.getRange(1, 7).setValue('🏷️ This Month by Category (live, ' + base + ')');
      const mStart = DateUtils.month() + '-01';
      const catRows = [['Category', 'Spent']];
      cats.forEach(c => {
        catRows.push([c,
          '=SUMIFS(' + TX + '!$B:$B,' + TX + '!$E:$E,"' + String(c).replace(/"/g, '""') +
          '",' + TX + '!$D:$D,"expense",' + TX + '!$C:$C,"' + base + '",' +
          TX + '!$A:$A,">=' + mStart + '"' + LIVE + ')']);
      });
      sh.getRange(2, 7, catRows.length, 2).setValues(catRows);
      sh.getRange(2, 7, 1, 2).setFontWeight('bold');
      this.addChart(sh, Charts.ChartType.PIE,
        sh.getRange(2, 7, catRows.length, 2), 'Spending by Category', 13, 7);
    }

    this.addChart(sh, Charts.ChartType.COLUMN,
      sh.getRange(2, 1, 7, 3), 'Monthly Trend', 13, 1);

    // ── Block 3: 💳 the debt book, a balance per person per currency (live) ──
    //    💱 v48: every currency gets its own columns, and off-book debts count
    //    together with normal ones · the number now matches /debts exactly
    const DEBT_ALL = ['loan_in', 'loan_in_off', 'repay_out',
                      'loan_out', 'loan_out_off', 'repay_in'];
    const people = {};
    const debtCurs = {};
    this.tx.getAll().forEach(t => {
      if (DEBT_ALL.indexOf(t.kind) !== -1) {
        people[t.category] = true;
        debtCurs[t.currency || base] = true;
      }
    });
    const persons = Object.keys(people);
    let nextRow = 2;   // the first free row after the debt block (if present)
    if (persons.length) {
      const curOrder = [base].concat(
        Object.keys(debtCurs).filter(c => c !== base).sort());
      sh.getRange(1, 11).setValue('💳 Debt Book (all time, live)');
      // column K holds the person, then a pair of columns per currency: I owe / owed to me
      const head = ['Person'];
      curOrder.forEach(c => { head.push('I Owe (' + c + ')', 'Owed To Me (' + c + ')'); });
      const dRows = [head];
      persons.forEach(p => {
        const safe = String(p).replace(/"/g, '""');
        const row = [p];
        curOrder.forEach(c => {
          const cond = ',' + TX + '!$C:$C,"' + c + '",' + TX + '!$E:$E,"' + safe + '",' + LIVE;
          row.push(
            '=SUMIFS(' + TX + '!$B:$B,' + TX + '!$D:$D,"loan_in"' + cond + ')' +
            '+SUMIFS(' + TX + '!$B:$B,' + TX + '!$D:$D,"loan_in_off"' + cond + ')' +
            '-SUMIFS(' + TX + '!$B:$B,' + TX + '!$D:$D,"repay_out"' + cond + ')',
            '=SUMIFS(' + TX + '!$B:$B,' + TX + '!$D:$D,"loan_out"' + cond + ')' +
            '+SUMIFS(' + TX + '!$B:$B,' + TX + '!$D:$D,"loan_out_off"' + cond + ')' +
            '-SUMIFS(' + TX + '!$B:$B,' + TX + '!$D:$D,"repay_in"' + cond + ')'
          );
        });
        dRows.push(row);
      });
      sh.getRange(2, 11, dRows.length, head.length).setValues(dRows);
      sh.getRange(2, 11, 1, head.length).setFontWeight('bold');
      nextRow = 2 + dRows.length + 2;   // an empty row after the last debt row
    }

    // ── Block 4: ✈️ the current cycle (v48) · the cycle is the unit of measure, not the calendar month ──
    //    (below the debt block in the same column, so it never clashes with the categories block)
    //    🩺 v52: + runway health: days left, allowance, burn and projected end (§8.3)
    //    💵 v53.3: cash-honest (exactly the bot's math): Left = income + debt net
    //    (repayments/lending out −, collected back +) − spend − reserved. Loans taken and their spending stay outside the counter (v49)
    const rw = this.runway ? this.runway.getActive() : null;
    if (rw) {
      sh.getRange(nextRow, 11).setValue('✈️ Current Cycle (live)');
      const cStart = rw.start, cEnd = rw.end;
      const dateCond = TX + '!$A:$A,">=" + cStart + ",' + TX + '!$A:$A,"<=' + cEnd + '"';
      const r = nextRow + 2;   // the numbers row under the header
      const sumKind = function (kind, extra) {
        return 'SUMIFS(' + TX + '!$B:$B,' + TX + '!$D:$D,"' + kind + '",' + TX + '!$C:$C,"' + base + '",' +
          dateCond + (extra ? ',' + extra : '') + LIVE + ')';
      };
      const loanSpentCond = TX + '!$J:$J,"loan"';
      const fSpend = sumKind('expense'), fLoanSpent = sumKind('expense', loanSpentCond);
      const fDebt = sumKind('repay_in') + '-' + sumKind('repay_out') + '-' + sumKind('loan_out');
      const fHold = 'MAX(0,' + sumKind('hold_in') + '-' + sumKind('hold_out') + ')';
      const fMark = 'MAX(0,' + sumKind('earmark') + '-' + sumKind('earmark_out') + ')';
      sh.getRange(nextRow + 1, 11).setValues([
        ['Start', 'End', 'Income (' + base + ')', 'Spent (' + base + ')', 'Debt Net', 'Reserved',
         'From Loan', 'Left', 'Days Left', 'Allow/Day', 'Burn/Day', 'Projected End'],
        [cStart, cEnd,
          '=' + sumKind('income'),                 // M
          '=' + fSpend + '-' + fLoanSpent,          // N: consumption only (matches the bot's «الصرف»)
          '=' + fDebt,                              // O
          '=' + fHold + '+' + fMark,                // P
          '=' + fLoanSpent,                         // Q
          '=M' + r + '+O' + r + '-N' + r + '-P' + r,             // R: Left (cash-honest; Q is info only)
          '=MAX(1, VALUE($L$' + r + ')-TODAY()+1)',               // S
          '=R' + r + '/S' + r,                                    // T
          '=N' + r + '/MAX(1, TODAY()-VALUE($K$' + r + ')+1)',    // U
          '=R' + r + '-MAX(0, U' + r + '-T' + r + ')*S' + r]      // V
      ]);
      sh.getRange(nextRow + 1, 11, 1, 12).setFontWeight('bold');
      // 💳 debt service inside the cycle + DTI (target under 25%)
      sh.getRange(nextRow + 4, 11).setValues([
        ['Debt Service (' + base + ')', 'DTI %'],
        ['=' + sumKind('repay_out'), '=IF(M' + r + '>0, K' + (nextRow + 5) + '/M' + r + ', 0)']
      ]);
      sh.getRange(nextRow + 4, 11, 1, 2).setFontWeight('bold');
    }

    // ── Block 5: 🌍 foreign currencies (v52 · §8.3) · each currency on its own + an estimated EGP value ──
    //    the FX rate comes from Script Properties (FX_USD for example, design plan §6) · without it, no estimate
    const foreign = {};
    this.tx.getAll().forEach(t => {
      const cur = t.currency || base;
      if (cur !== base) foreign[cur] = true;
    });
    const curs = Object.keys(foreign).sort();
    if (curs.length) {
      sh.getRange(1, 21).setValue('🌍 Foreign Currencies (live, est. via FX_* property)');
      const fHead = ['Currency', 'Income', 'Expense', 'Net', 'FX Rate', 'Est. ' + base];
      const fRows = [fHead];
      curs.forEach(c => {
        const rate = this.fxRate(c);
        const row = [c,
          '=SUMIFS(' + TX + '!$B:$B,' + TX + '!$D:$D,"income",' + TX + '!$C:$C,"' + c + '"' + LIVE + ')',
          '=SUMIFS(' + TX + '!$B:$B,' + TX + '!$D:$D,"expense",' + TX + '!$C:$C,"' + c + '"' + LIVE + ')',
          '=V' + (fRows.length + 2) + '-W' + (fRows.length + 2),
          rate || '',
          rate ? '=X' + (fRows.length + 2) + '*' + rate : ''];
        fRows.push(row);
      });
      sh.getRange(2, 21, fRows.length, 6).setValues(fRows);
      sh.getRange(2, 21, 1, 6).setFontWeight('bold');
    }

    sh.setFrozenRows(2);
    return sh;
  }

  // 🧹 v54: the Live column · a formula per Transactions row: TRUE when no void row points at
  //    its message id (column K). The sheet formulas then count only live rows, exactly like
  //    the bot's getAll(). Refreshed on every build so newly appended rows are always covered.
  ensureLiveColumn() {
    const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CONFIG.SHEETS.TX);
    if (!sh) return;
    if (sh.getMaxColumns() < 12) sh.insertColumnsAfter(11, 12 - sh.getMaxColumns());
    if (String(sh.getRange(1, 12).getValue()).trim() !== 'Live') {
      sh.getRange(1, 12).setValue('Live');
      sh.getRange(1, 12).setFontWeight('bold');
    }
    const last = sh.getLastRow();
    if (last < 2) return;
    const formulas = [];
    for (let r = 2; r <= last; r++)
      formulas.push(['=COUNTIF($K$2:$K$' + last + ',H' + r + ')=0']);
    sh.getRange(2, 12, last - 1, 1).setValues(formulas);
  }

  // 💱 v52: a currency's FX rate from Script Properties (FX_USD = 48.5 for example) · missing → null
  fxRate(cur) {
    try {
      const v = Number(PropertiesService.getScriptProperties().getProperty('FX_' + cur));
      return (isFinite(v) && v > 0) ? v : null;
    } catch (e) { return null; }
  }

  addChart(sh, type, range, title, row, col) {
    try {
      const chart = sh.newChart()
        .setChartType(type)
        .addRange(range)
        .setOption('title', title)
        .setPosition(row, col, 2, 2)
        .build();
      sh.insertChart(chart);
    } catch (e) {}
  }
}
