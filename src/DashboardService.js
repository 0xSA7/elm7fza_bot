// ═══════════════ الداشبورد ═══════════════
// الطبقة: Reports · بناء تاب التحليلات والرسومات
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
    const base = CONFIG.BASE_CURRENCY || 'EGP';

    sh.clear();
    sh.getCharts().forEach(c => { try { sh.removeChart(c); } catch (e) {} });

    // ── Block 1: آخر ٦ شهور (دخل حقيقي وصرف حقيقي، بالعملة الأساسية بس) ──
    //    💱 v48: شرط العملة اتضاف · مصاريف الدولار عمرها ما تتلم مع الجنيه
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
          TX + '!$A:$A,">=' + start + '",' + TX + '!$A:$A,"<' + end + '")',
        '=SUMIFS(' + TX + '!$B:$B,' + TX + '!$D:$D,"expense",' +
          TX + '!$C:$C,"' + base + '",' +
          TX + '!$A:$A,">=' + start + '",' + TX + '!$A:$A,"<' + end + '")',
        '=B' + r + '-C' + r
      ]);
    }
    sh.getRange(2, 1, rows.length, 4).setValues(rows);
    sh.getRange(2, 1, 1, 4).setFontWeight('bold');

    // ── Block 2: الشهر الحالي حسب التصنيف (بالعملة الأساسية) ──
    const cats = this.categories.getAll();
    if (cats.length) {
      sh.getRange(1, 7).setValue('🏷️ This Month by Category (live, ' + base + ')');
      const mStart = DateUtils.month() + '-01';
      const catRows = [['Category', 'Spent']];
      cats.forEach(c => {
        catRows.push([c,
          '=SUMIFS(' + TX + '!$B:$B,' + TX + '!$E:$E,"' + String(c).replace(/"/g, '""') +
          '",' + TX + '!$D:$D,"expense",' + TX + '!$C:$C,"' + base + '",' +
          TX + '!$A:$A,">=' + mStart + '")']);
      });
      sh.getRange(2, 7, catRows.length, 2).setValues(catRows);
      sh.getRange(2, 7, 1, 2).setFontWeight('bold');
      this.addChart(sh, Charts.ChartType.PIE,
        sh.getRange(2, 7, catRows.length, 2), 'Spending by Category', 13, 7);
    }

    this.addChart(sh, Charts.ChartType.COLUMN,
      sh.getRange(2, 1, 7, 3), 'Monthly Trend', 13, 1);

    // ── Block 3: 💳 دفتر الديون، رصيد لكل شخص لكل عملة (live) ──
    //    💱 v48: كل عملة أعمدة لوحدها، والديون القديمة (off-book) بتتحسب
    //    مع الديون العادية · الرقم بقى مطابق لـ /debts بالظبط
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
    let nextRow = 2;   // أول صف فاضي بعد بلوك الديون (لو موجود)
    if (persons.length) {
      const curOrder = [base].concat(
        Object.keys(debtCurs).filter(c => c !== base).sort());
      sh.getRange(1, 11).setValue('💳 Debt Book (all time, live)');
      // العمود K اسم الشخص، وبعده زوج أعمدة لكل عملة: عليّا / ليا
      const head = ['Person'];
      curOrder.forEach(c => { head.push('I Owe (' + c + ')', 'Owed To Me (' + c + ')'); });
      const dRows = [head];
      persons.forEach(p => {
        const safe = String(p).replace(/"/g, '""');
        const row = [p];
        curOrder.forEach(c => {
          const cond = ',' + TX + '!$C:$C,"' + c + '",' + TX + '!$E:$E,"' + safe + '"';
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
      nextRow = 2 + dRows.length + 2;   // صف فاضي بعد آخر صف ديون
    }

    // ── Block 4: ✈️ الدورة الحالية (v48) · الدورة هي وحدة القياس، مش الشهر الميلادي ──
    //    (تحت بلوك الديبات في نفس العمود، عشان مفيش أي تعارض مع بلوك التصنيفات)
    //    🩺 v52: + صحة العداد: الأيام الباقية والسماح والحرق والتوقع آخر الدورة (§8.3)
    //    💵 v53.3: الكاش الصادق (نفس حسابات البوت بالظبط): الباقي = الدخل + صافي الديون
    //    (سداد/سلف خارجة −، رجعت لي +) − الصرف − المحجوز. السلف الداخلة وصرفها بره العداد (v49)
    const rw = this.runway ? this.runway.getActive() : null;
    if (rw) {
      sh.getRange(nextRow, 11).setValue('✈️ Current Cycle (live)');
      const cStart = rw.start, cEnd = rw.end;
      const dateCond = TX + '!$A:$A,">=" + cStart + ",' + TX + '!$A:$A,"<=' + cEnd + '"';
      const r = nextRow + 2;   // صف الأرقام تحت الهيدر
      const sumKind = function (kind, extra) {
        return 'SUMIFS(' + TX + '!$B:$B,' + TX + '!$D:$D,"' + kind + '",' + TX + '!$C:$C,"' + base + '",' +
          dateCond + (extra ? ',' + extra : '') + ')';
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
      // 💳 خدمة الدين جوه الدورة + DTI (المستهدف أقل من 25%)
      sh.getRange(nextRow + 4, 11).setValues([
        ['Debt Service (' + base + ')', 'DTI %'],
        ['=' + sumKind('repay_out'), '=IF(M' + r + '>0, K' + (nextRow + 5) + '/M' + r + ', 0)']
      ]);
      sh.getRange(nextRow + 4, 11, 1, 2).setFontWeight('bold');
    }

    // ── Block 5: 🌍 العملات الأجنبية (v52 · §8.3) · كل عملة لوحدها + قيمة تقديرية بالجنيه ──
    //    سعر الصرف من Script Properties (FX_USD مثلاً، خطة التصميم §6) · من غيره = من غير تقدير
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
          '=SUMIFS(' + TX + '!$B:$B,' + TX + '!$D:$D,"income",' + TX + '!$C:$C,"' + c + '")',
          '=SUMIFS(' + TX + '!$B:$B,' + TX + '!$D:$D,"expense",' + TX + '!$C:$C,"' + c + '")',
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

  // 💱 v52: سعر صرف عملة من Script Properties (FX_USD = 48.5 مثلاً) · مفيش → null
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
