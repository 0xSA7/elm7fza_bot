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
    const rw = this.runway ? this.runway.getActive() : null;
    if (rw) {
      sh.getRange(nextRow, 11).setValue('✈️ Current Cycle (live)');
      const cStart = rw.start, cEnd = rw.end;
      const dateCond = TX + '!$A:$A,">=' + cStart + '",' + TX + '!$A:$A,"<=' + cEnd + '"';
      sh.getRange(nextRow + 1, 11).setValues([
        ['Start', 'End', 'Income (' + base + ')', 'Spent (' + base + ')', 'Left'],
        [cStart, cEnd,
          '=SUMIFS(' + TX + '!$B:$B,' + TX + '!$D:$D,"income",' + TX + '!$C:$C,"' + base + '",' + dateCond + ')',
          '=SUMIFS(' + TX + '!$B:$B,' + TX + '!$D:$D,"expense",' + TX + '!$C:$C,"' + base + '",' + dateCond + ')',
          '=M' + (nextRow + 2) + '-N' + (nextRow + 2)]
      ]);
      sh.getRange(nextRow + 1, 11, 1, 5).setFontWeight('bold');
    }

    sh.setFrozenRows(2);
    return sh;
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
