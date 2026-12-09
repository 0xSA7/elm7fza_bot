// ═══════════════ Repositories ═══════════════
// Layer: Data · the sheet access layer for all nine tabs (v66: +Installments)
const TOKEN_SCRUB = /bot\d+:[A-Za-z0-9_-]{20,}/g;
class SheetRepository {
  constructor(name, headers) { this.name = name; this.headers = headers; }
  open() {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    let sh = ss.getSheetByName(this.name);
    if (!sh) {
      sh = ss.insertSheet(this.name);
      sh.appendRow(this.headers);
      sh.setFrozenRows(1);
    }
    return sh;
  }
  readAll() {
    const sh = this.open(), last = sh.getLastRow();
    return last < 2 ? [] : sh.getRange(2, 1, last - 1, this.headers.length).getValues();
  }
  append(row) { this.open().appendRow(row); }
  lastRow() { return this.open().getLastRow(); }
}

class TransactionRepository extends SheetRepository {
  constructor() { super(CONFIG.SHEETS.TX, CONFIG.TX_HEADERS); this._memo = null; }
  // 👁 v51: the live read · every report, counter and ledger excludes cancelled rows
  //    (the original stays in the sheet; the cancellation row beside it takes it out of every account)
  getAll() {
    if (this._memo) return this._memo;
    const all = this.readAll().map(r => Transaction.fromRow(r));
    const voided = {};
    all.forEach(t => {
      if (t.kind === 'void' && String(t.voidRef || '')) voided[String(t.voidRef)] = true;
    });
    this._memo = all.filter(t => t.kind !== 'void' && !voided[String(t.messageId)]);
    return this._memo;
  }
  // 📝 v51: the full read including cancelled · for backups and review (originals + cancellations together)
  getAllRaw() {
    return this.readAll().map(r => Transaction.fromRow(r));
  }
  add(tx) { this.append(tx.toRow()); this._memo = null; }

  // 🔁 is this message already recorded? (the Message ID column; the same message is never recorded twice)
  //    ❌ v51: cancellation rows do not count · a «امسح» message is not a transaction that could repeat
  existsByMessageId(mid) {
    if (!mid) return false;
    const rows = this.readAll();
    for (let i = rows.length - 1; i >= 0; i--) {
      if (String(rows[i][3]) === 'void') continue;
      if (Number(rows[i][7]) === Number(mid)) return true;
    }
    return false;
  }

  // ♻️ every row of this message + its sheet row numbers, for the reply-to-edit engine
  //    ❌ v51: cancellation rows excluded · a reply to the cancellation message itself = a normal addition
  findByMessageId(mid) {
    if (!mid) return [];
    const rows = this.readAll();
    const out = [];
    for (let i = 0; i < rows.length; i++) {
      if (String(rows[i][3]) === 'void') continue;
      if (Number(rows[i][7]) === Number(mid))
        out.push({ rowIndex: i + 2, tx: Transaction.fromRow(rows[i]) });
    }
    return out;
  }

  // ❌ v51: is this group already cancelled? (a second «امسح» = a reassurance, not new rows)
  isVoided(mid) {
    if (!mid) return false;
    const rows = this.readAll();
    for (let i = 0; i < rows.length; i++) {
      if (String(rows[i][3]) === 'void' &&
          String(rows[i][10] || '') === String(mid)) return true;
    }
    return false;
  }

  // ❌ v51: the cancellation rows tied to a group (cleaned up with an edit: the new replaces all)
  findVoidRows(refMid) {
    if (!refMid) return [];
    const rows = this.readAll();
    const out = [];
    for (let i = 0; i < rows.length; i++) {
      if (String(rows[i][3]) === 'void' &&
          String(rows[i][10] || '') === String(refMid))
        out.push({ rowIndex: i + 2, tx: Transaction.fromRow(rows[i]) });
    }
    return out;
  }

  // ❌ v51: the cancellation engine · for every original row a mirror «void» row is recorded with the same data
  //    and the group reference in Void Ref, so the money returns in every account (deduction or deposit)
  //    and the original stays in the sheet · the act and its cancellation are both recorded for review
  voidGroup(rows, refMid, requestMid) {
    (rows || []).forEach(r => {
      const t = r && r.tx ? r.tx : r;
      this.add(new Transaction({
        date: t.date, amount: t.amount, currency: t.currency, kind: 'void',
        category: t.category, note: t.note, rawText: t.rawText,
        messageId: requestMid || '', voidRef: String(refMid || '')
      }));
    });
  }

  // ↩️ v51: the last live group (for /undo) · the last live row and every row of its message
  lastLiveGroup() {
    const live = this.getAll();
    if (!live.length) return null;
    const last = live[live.length - 1];
    const mid = String(last.messageId || '');
    if (!mid) return { mid: null, rows: [{ tx: last }] };   // an old row without an id
    return { mid: mid, rows: this.findByMessageId(mid) };
  }

  // 🗑️ delete specific rows, bottom-up so the numbers never shift under us
  deleteRows(rows) {
    const sh = this.open();
    rows.slice().sort((a, b) => b.rowIndex - a.rowIndex)
      .forEach(r => sh.deleteRow(r.rowIndex));
    this._memo = null;
  }

  // 🗄️ v67: the ghost-row trim · getLastRow() believes formatting, not data: stray paint or
  //    a far-away space inflates the range every read pulls (a slow sheet for no reason).
  //    The true last row is the deepest row with any real value in the 11 columns; every
  //    row below it is deleted. Values are never touched, and the memo resets.
  trimGhostRows() {
    const sh = this.open();
    const last = sh.getLastRow();
    if (last < 2) return 0;
    const vals = sh.getRange(1, 1, last, this.headers.length).getValues();
    let trueLast = 1;                       // the header row always counts
    for (let i = 1; i < vals.length; i++) {
      for (let j = 0; j < this.headers.length; j++) {
        const v = vals[i][j];
        if (v !== '' && v !== null && v !== undefined) { trueLast = i + 1; break; }
      }
    }
    const ghost = last - trueLast;
    if (ghost > 0) sh.deleteRows(trueLast + 1, ghost);
    this._memo = null;
    return Math.max(0, ghost);
  }

  deleteLast() {
    const sh = this.open();
    if (sh.getLastRow() < 2) return null;
    const tx = Transaction.fromRow(sh.getRange(sh.getLastRow(), 1, 1, this.headers.length).getValues()[0]);
    sh.deleteRow(sh.getLastRow());
    this._memo = null;
    return tx;
  }
}

class CategoryRepository extends SheetRepository {
  constructor() { super(CONFIG.SHEETS.CATEGORIES, ['Category']); this._memo = null; }
  getAll() {
    if (this._memo) return this._memo;
    this._memo = this.readAll().map(r => String(r[0]).trim()).filter(String);
    return this._memo;
  }
}

class BudgetRepository extends SheetRepository {
  constructor() { super(CONFIG.SHEETS.BUDGETS, ['Category', 'Monthly Limit']); }
  getAll() {
    const limits = {};
    this.readAll().forEach(r => { if (r[0] && Number(r[1]) > 0) limits[String(r[0]).trim()] = Number(r[1]); });
    return limits;
  }
}

class PromptRepository extends SheetRepository {
  constructor() { super(CONFIG.SHEETS.PROMPTS, ['Key', 'Prompt']); }
  get(key, fallback) {
    const rows = this.readAll();
    for (let i = 0; i < rows.length; i++) {
      if (String(rows[i][0]).trim() === key) return String(rows[i][1]);
    }
    this.append([key, fallback]);
    return fallback;
  }
  set(key, value) {
    const sh = this.open(), last = sh.getLastRow();
    if (last >= 2) {
      const data = sh.getRange(2, 1, last - 1, 2).getValues();
      for (let i = 0; i < data.length; i++) {
        if (String(data[i][0]).trim() === key) {
          sh.getRange(i + 2, 2).setValue(value);
          return true;
        }
      }
    }
    this.append([key, value]);
    return true;
  }
}
class RunwayRepository extends SheetRepository {
  constructor() { super(CONFIG.SHEETS.RUNWAY, CONFIG.RUNWAY_HEADERS); }

  // ⏳ v47: a runway whose day has passed is not active, even if the row still says «active»
  _rowActive(row) {
    if (String(row[0]) !== 'active') return false;
    const end = DateUtils.normalizeIso(DateUtils.normalizeCell(row[2]));
    return end >= DateUtils.today();
  }

  getActive() {
    const rows = this.readAll();
    for (let i = rows.length - 1; i >= 0; i--) {
      if (this._rowActive(rows[i])) {
        return {
          start: DateUtils.normalizeIso(DateUtils.normalizeCell(rows[i][1])),
          end:   DateUtils.normalizeIso(DateUtils.normalizeCell(rows[i][2])),
          amount: Number(rows[i][3]) || 0
        };
      }
    }
    return null;
  }

  // are there any runway rows at all? (to tell «the old one expired» from «never used»)
  hasAny() { return this.readAll().length > 0; }

  set(start, end, amount) {
    this.closeAll();
    this.append(['active', start, end, amount, new Date()]);
  }

  // 🛫 v47: a fresh monthly runway from the pay date to the same day next month
  openFromIncome(date, amount) {
    const end = DateUtils.addMonthsIso(date, 1);
    this.set(date, end, amount);
    return { start: date, end: end, amount: amount };
  }

  // 🛫 called from FinanceService.save with every income:
  //    no active runway → open a new one from this income. An active runway → the income counts inside it
  maybeOpenFromIncome(incomes) {
    if (!incomes || !incomes.length) return null;
    if (this.getActive()) return null;
    let first = incomes[0].date || DateUtils.today();
    incomes.forEach(function (t) { if (t.date && t.date < first) first = t.date; });
    const total = incomes.reduce(function (s, t) { return s + (Number(t.amount) || 0); }, 0);
    return this.openFromIncome(first, total);
  }

  // 💵 the honest receipt: the Amount column is computed from the transactions sheet itself, not a frozen number.
  //    called on every save/edit/cancel and by /runway and the doctor, so the sheet is always truthful
  refreshAmount(txRepo) {
    try {
      const rows = this.readAll();
      for (let i = rows.length - 1; i >= 0; i--) {
        if (!this._rowActive(rows[i])) continue;   // ⏳ an expired one is never updated
        const start = DateUtils.normalizeIso(DateUtils.normalizeCell(rows[i][1]));
        const end   = DateUtils.normalizeIso(DateUtils.normalizeCell(rows[i][2]));
        let inSince = 0;
        txRepo.getAll().forEach(t => {
          if (t.date < start || t.date > end) return;
          if (t.kind === 'income') inSince += t.amount;
        });
        const sh = this.open();
        sh.getRange(i + 2, 4).setValue(inSince);   // Amount = actual received cash
        sh.getRange(i + 2, 5).setValue(new Date()); // Updated At
        return inSince;
      }
      return null;   // no active runway
    } catch (e) { return null; }
  }

  closeAll() {
    const sh = this.open(), last = sh.getLastRow();
    if (last < 2) return;
    const data = sh.getRange(2, 1, last - 1, 1).getValues();
    for (let i = 0; i < data.length; i++)
      if (String(data[i][0]) === 'active') sh.getRange(i + 2, 1).setValue('done');
  }
}

// 🕯️ v61: the monthly seals · /close appends a row per seal; nothing is ever edited or
//    deleted, so every re-close keeps the full audit trail of what the official numbers said
class SnapshotRepository extends SheetRepository {
  constructor() { super(CONFIG.SHEETS.SNAPSHOTS, CONFIG.SNAPSHOT_HEADERS); }

  _parse(r) {
    return { month: String(r[0] || ''), seal: Number(r[1]) || 0, closedAt: r[2],
             income: Number(r[3]) || 0, spending: Number(r[4]) || 0,
             debtCash: Number(r[5]) || 0, net: Number(r[6]) || 0,
             savingPct: (r[7] === '' || r[7] === null) ? null : Number(r[7]),
             rows: Number(r[8]) || 0, top: String(r[9] || '') };
  }
  all() { return this.readAll().map(r => this._parse(r)); }
  forMonth(ym) { return this.all().filter(s => s.month === ym); }
  latest(ym) { const l = this.forMonth(ym); return l.length ? l[l.length - 1] : null; }
  months() {                       // distinct months, oldest first
    const seen = {}, out = [];
    this.all().forEach(s => { if (s.month && !seen[s.month]) { seen[s.month] = true; out.push(s.month); } });
    return out.sort();
  }
  seal(ym, fig) {
    const n = this.forMonth(ym).length + 1;
    this.append([ym, n, new Date(), fig.income, fig.expense, fig.debtCash, fig.net,
                 fig.savingPct === null ? '' : fig.savingPct, fig.rows, fig.top || '']);
    return { month: ym, seal: n };
  }
}

// 📅 v66: the monthly commitments · /install and /uninstall append events to this tab, the
//    sheet is never edited (the same philosophy as Snapshots and the void ledger): a close
//    is a row, a replace is a new add row on top of the old one, and the fold below takes
//    the latest add per name. Payments themselves are plain expenses in the Transactions
//    tab (the counter already burns them); this tab holds the schedule only.
class InstallmentsRepository extends SheetRepository {
  constructor() { super(CONFIG.SHEETS.INSTALLMENTS, CONFIG.INSTALLMENT_HEADERS); }

  _parse(r) {
    return { date: DateUtils.normalizeIso(DateUtils.normalizeCell(r[0])),
             action: String(r[1] || '').trim(),
             name: String(r[2] || '').trim(),
             monthly: Number(r[3]) || 0,
             months: Number(r[4]) || 0,
             dueDay: Number(r[5]) || 1,
             note: String(r[6] || ''), messageId: String(r[7] || '') };
  }

  events() { return this.readAll().map(r => this._parse(r)); }

  // the fold: latest add per name wins (a re-add replaces), a close takes the name out
  current() {
    const by = {};
    this.events().forEach(e => {
      if (!e.name) return;
      if (e.action === 'add')
        by[e.name] = { name: e.name, monthly: e.monthly, months: e.months,
                       dueDay: e.dueDay, added: e.date, note: e.note,
                       messageId: e.messageId };
      else if (e.action === 'close' && by[e.name]) by[e.name].closed = true;
    });
    return Object.keys(by).map(k => by[k]).filter(c => !c.closed);
  }

  // 💾 the append-only writers · a replace is just a new add row (the old one stays for review)
  recordAdd(c) {
    this.append([c.date, 'add', c.name, c.monthly, c.months, c.dueDay, c.note || '', c.messageId || '']);
  }
  recordClose(name, messageId) {
    this.append([DateUtils.today(), 'close', String(name || '').trim(), 0, 0, 1, '', messageId || '']);
  }
}

// 🗄️ v67: the annual archive · the sealed years move here (whole rows, verbatim, with
//    the archival stamp in the extra column), so the live Transactions tab stays small and
//    the daily reads stay fast. Append-only like everything else: nothing is deleted, the
//    rows only change address; the daily/weekly snapshot copies the whole file anyway.
class ArchiveRepository extends SheetRepository {
  constructor() { super(CONFIG.SHEETS.ARCHIVE, CONFIG.ARCHIVE_HEADERS); }

  // the rows as Transaction objects · the 12th cell (the stamp) is extra cargo fromRow ignores
  getAllRaw() {
    return this.readAll().map(r => Transaction.fromRow(r));
  }
  count() { return Math.max(0, this.lastRow() - 1); }

  // a row moves in: the 11 original cells plus the stamp of the move
  appendArchived(row) {
    this.append(row.concat([new Date()]));
  }
}

// 📈 v69: the investment valuations · append-only events (the latest per asset wins the
//    fold), self-creating on first use like Snapshots and Installments. The cash movements
//    themselves are invest/divest rows in Transactions; this tab holds the market values
//    the owner records with /value, so the board can show the honest P/L.
class InvestmentValuesRepository extends SheetRepository {
  constructor() { super(CONFIG.SHEETS.INVESTVALS, CONFIG.INVESTVAL_HEADERS); }

  _parse(r) {
    return { date: DateUtils.normalizeIso(DateUtils.normalizeCell(r[0])),
             asset: String(r[1] || '').trim(), value: Number(r[2]) || 0,
             note: String(r[3] || ''), messageId: String(r[4] || '') };
  }

  events() { return this.readAll().map(r => this._parse(r)); }

  // the fold: the latest value per asset name (normalized) wins
  latest() {
    const by = {};
    this.events().forEach(function (e) {
      if (!e.asset) return;
      by[normAssetName(e.asset)] = { asset: e.asset, value: e.value, date: e.date };
    });
    return by;
  }

  recordValue(asset, value, note, messageId) {
    this.append([DateUtils.today(), String(asset || '').trim(), value, note || '', messageId || '']);
  }
}

// 🗺️ v69: asset-name matching with the same normalization discipline as people and
//    commitments (diacritics, alef forms, ta-marbuta): «الدهب» and «دهب» are one asset
function normAssetName(s) {
  return String(s || '')
    .replace(/[\u064B-\u0652\u0640]/g, '')
    .replace(/[\u0622\u0623\u0625]/g, '\u0627')
    .replace(/\u0629/g, '\u0647')
    .replace(/^ال/, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

// 📝 the new log: structured + records everything + rotation with a Drive archive
class LogRepository extends SheetRepository {
  constructor() {
    super(CONFIG.SHEETS.LOG, CONFIG.LOG_HEADERS);
    this.backup = null;              // attached late (no definition cycle)
  }
  attachBackup(backup) { this.backup = backup; }

  info(event, details, opts) { this.write('INFO',  event, 'OK',   details, opts); }
  warn(event, details, opts) { this.write('WARN',  event, 'WARN', details, opts); }
  // the old version's signature, so old clients keep working as-is
  error(eng, userMsg, orig) {
    this.write('ERROR', 'ERROR', 'FAIL', String(eng) + ' | ' + String(userMsg), { raw: orig });
  }

  write(level, event, status, details, opts) {
    opts = opts || {};
    try {
      this.append([
        new Date(), level, event, status,
        opts.updateId || '', opts.lang || '',
        String(details || '').replace(TOKEN_SCRUB, '[SCRUBBED]'),
        String(opts.raw || '').replace(TOKEN_SCRUB, '[SCRUBBED]')
      ]);
    } catch (x) {}
    this.trim();
  }

  // ♻️ rotation: the sheet stays light, and the oldest is archived to Drive before deletion
  trim() {
    try {
      const sh = this.open(), last = sh.getLastRow();
      if (last <= CONFIG.LOG_MAX_ROWS) return;
      const removeCount = last - CONFIG.LOG_TRIM_TO;
      const old = sh.getRange(2, 1, removeCount, this.headers.length).getValues();
      if (this.backup) this.backup.archiveLog(old);
      sh.deleteRows(2, removeCount);
    } catch (x) {}
  }

  clear() {
    const sh = this.open();
    if (sh.getLastRow() > 1) sh.deleteRows(2, sh.getLastRow() - 1);
  }
  count() { return Math.max(0, this.lastRow() - 1); }
  recent(n) {
    const sh = this.open(), last = sh.getLastRow();
    if (last < 2) return [];
    const size = Math.min(n, last - 1);
    return sh.getRange(last - size + 1, 1, size, 3).getValues().reverse();
  }
}
