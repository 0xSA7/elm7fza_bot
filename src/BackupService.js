// ═══════════════ Backups ═══════════════
// Layer: Data · the compressed daily Drive sync
class BackupService {
  // 🗄️ v67: archiveRepo is optional so every pre-v67 sandbox and test keeps working;
  //    when present, the jsonl keeps the FULL audit reference (live + archived rows)
  constructor(txRepo, props, archiveRepo) { this.tx = txRepo; this.props = props; this.arch = archiveRepo || null; }

  folder() {
    const id = this.props.getProperty('DB_FOLDER_ID');
    if (id) { try { return DriveApp.getFolderById(id); } catch (e) {} }
    const it = DriveApp.getFoldersByName(CONFIG.BACKUP.FOLDER_NAME);
    const folder = it.hasNext() ? it.next() : DriveApp.createFolder(CONFIG.BACKUP.FOLDER_NAME);
    this.props.setProperty('DB_FOLDER_ID', folder.getId());
    return folder;
  }

  // compressed write: throws the old file away and writes a new .gz
  // (the sheet is the real source of the data, so replacing is 100% safe)
  writeCompressed(baseName, content) {
    const folder = this.folder();
    const gzName = baseName + '.gz';
    const it = folder.getFilesByName(gzName);
    while (it.hasNext()) it.next().setTrashed(true);
    const blob = Utilities.gzip(
      Utilities.newBlob(content, 'application/json', baseName), gzName);
    folder.createFile(blob);
  }

  writeFilePlain(name, content) {
    const folder = this.folder();
    const it = folder.getFilesByName(name);
    const file = it.hasNext() ? it.next() : folder.createFile(name, '', 'application/json');
    file.setContent(content);
  }

  // ── transactions: the full data, compressed, refreshed on every change ──
  // 📝 v51: the RAW read including cancelled rows (getAllRaw), not just live ones · the backup is the audit reference:
  //    every original row and its cancellation row are both there, nothing ever leaves the ledger
  //    🗄️ v67: archived rows are in the file too (the rows only changed address, the audit never loses them)
  syncTransactions() {
    const rows = this.tx.getAllRaw()
      .concat(this.arch ? this.arch.getAllRaw() : []);
    const lines = rows.map(t => JSON.stringify(this.toRecord(t)));
    this.writeCompressed(CONFIG.BACKUP.TX_FILE, lines.join('\n'));
    this.writeFilePlain(CONFIG.BACKUP.META_FILE, JSON.stringify({
      last_sync: DateUtils.now(), transactions: rows.length, version: CONFIG.VERSION
    }, null, 2));
    return rows.length;
  }

  // 📸 v48: a full copy of the whole spreadsheet file · every tab (even ones reserved later)
  //    the maximum rollback if anything goes wrong, not just the transactions
  snapshotSpreadsheet() {
    return this.snapshotAs(CONFIG.BACKUP.SNAPSHOT_PREFIX);
  }

  // 💾 the shared engine: a full copy under a given prefix (daily or weekly)
  snapshotAs(prefix) {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const folder = this.folder();
    const name = prefix + DateUtils.today();
    // today's copy already exists (a second /backup the same day)? remove it and make a fresh one
    const old = folder.getFilesByName(name);
    while (old.hasNext()) old.next().setTrashed(true);
    DriveApp.getFileById(ss.getId()).makeCopy(name, folder);
    const pruned = this.pruneByPrefix(prefix,
      prefix === CONFIG.BACKUP.SNAPSHOT_PREFIX ? CONFIG.BACKUP.SNAPSHOT_KEEP : CONFIG.BACKUP.WEEKLY_KEEP);
    return { name: name, removed: pruned.removed };
  }

  // 🗓️ v52: the weekly deep copy · the weeklyBackup trigger calls it
  //    same whole spreadsheet file, but a longer archive (last 12 weeks) independent of the daily one
  weeklySnapshot() {
    return this.snapshotAs(CONFIG.BACKUP.WEEKLY_PREFIX);
  }

  // 🧹 keep the last N copies with a given prefix (newest by name · the date is inside the name)
  pruneByPrefix(prefix, keep) {
    try {
      const names = [];
      const files = this.folder().getFiles();
      while (files.hasNext()) {
        const n = String(files.next().getName());
        if (n.indexOf(prefix) === 0) names.push(n);
      }
      names.sort().reverse();   // newest first (text comparison works for ISO dates)
      let removed = 0;
      names.slice(keep).forEach(n => {
        const it = this.folder().getFilesByName(n);
        while (it.hasNext()) { it.next().setTrashed(true); removed++; }
      });
      return { removed: removed };
    } catch (e) { return { removed: 0, error: String(e) }; }
  }

  // 🧹 keep the last N copies (newest by name · the date is inside the name)
  pruneSnapshots() {
    return this.pruneByPrefix(CONFIG.BACKUP.SNAPSHOT_PREFIX, CONFIG.BACKUP.SNAPSHOT_KEEP);
  }

  // ⏰ exactly one copy per day (the daily sync calls it) ·
  //    if /backup was run by hand today, the morning trigger does not add a second copy
  maybeDailySnapshot() {
    try {
      const today = DateUtils.today();
      if (this.props.getProperty('LAST_SNAPSHOT_DAY') === today) return null;
      const out = this.snapshotSpreadsheet();
      this.props.setProperty('LAST_SNAPSHOT_DAY', today);
      return out;
    } catch (e) { return null; }
  }

  toRecord(t) {
    return {
      date: t.date, amount: t.amount, currency: t.currency, type: t.kind,
      category: t.category, note: t.note, original: t.rawText,
      message_id: t.messageId,
      created_at: t.createdAt instanceof Date
        ? Utilities.formatDate(t.createdAt, DateUtils.tz, "yyyy-MM-dd'T'HH:mm:ss")
        : String(t.createdAt),
      source: t.source || '',
      void_ref: t.voidRef || ''   // ❌ v51: void rows link back to their original group
    };
  }

  // ── log archive: the important part only (ERROR/WARN), one compressed monthly file ──
  // if the whole batch is INFO → no write at all
  archiveLog(rows) {
    try {
      const important = rows.filter(r => CONFIG.BACKUP.ARCHIVE_LEVELS.indexOf(r[1]) !== -1);
      if (!important.length) return;

      const baseName = CONFIG.BACKUP.LOG_PREFIX + DateUtils.month() + '.jsonl';
      let content = '';
      const it = this.folder().getFilesByName(baseName + '.gz');
      if (it.hasNext()) {
        content = Utilities.ungzip(it.next().getBlob()).getDataAsString();
        if (content) content += '\n';
      }

      const newLines = important.map(r => JSON.stringify({
        timestamp: r[0] instanceof Date
          ? Utilities.formatDate(r[0], DateUtils.tz, "yyyy-MM-dd'T'HH:mm:ss") : r[0],
        level: r[1], event: r[2], status: r[3],
        update_id: r[4], lang: r[5], details: r[6], raw: r[7]
      }));
      this.writeCompressed(baseName, content + newLines.join('\n'));
    } catch (e) { /* the archive never breaks a run */ }
  }

  // ── periodic cleanup: archives older than a year + old uncompressed backup files ──
  cleanup() {
    try {
      const folder = this.folder();
      const cutoff = DateUtils.month(-CONFIG.BACKUP.LOG_ARCHIVE_MONTHS);
      let removed = 0, bytes = 0;
      const files = folder.getFiles();
      while (files.hasNext()) {
        const f = files.next();
        const name = f.getName();
        // 📸 full daily copies prune themselves in pruneSnapshots, not here
        if (name.indexOf(CONFIG.BACKUP.SNAPSHOT_PREFIX) === 0) continue;
        // 1) old log archive (text comparison works for yyyy-MM)
        if (name.indexOf(CONFIG.BACKUP.LOG_PREFIX) === 0 && name.indexOf('.gz') !== -1) {
          const month = name.replace(CONFIG.BACKUP.LOG_PREFIX, '').replace('.jsonl.gz', '');
          if (month && month < cutoff) { bytes += f.getSize(); f.setTrashed(true); removed++; continue; }
        }
        // 2) old-format files (uncompressed transactions.jsonl + log_batch_*)
        if (name === CONFIG.BACKUP.TX_FILE ||
            (name.indexOf('log_batch_') === 0 && name.indexOf('.jsonl') !== -1)) {
          bytes += f.getSize(); f.setTrashed(true); removed++;
        }
      }
      return { removed: removed, freedKB: Math.round(bytes / 1024) };
    } catch (e) {
      return { removed: 0, freedKB: 0, error: String(e) };
    }
  }

  stats() {
    const files = this.folder().getFiles();
    let count = 0, bytes = 0;
    while (files.hasNext()) { const f = files.next(); count++; bytes += f.getSize(); }
    return { files: count, sizeKB: Math.round(bytes / 1024 * 10) / 10 };
  }
    // 💾 debounce: a "something new" flag, and the real sync once at the end of the cycle
  markDirty() { this._dirty = true; }
  flushIfDirty() {
    if (!this._dirty) return;
    this._dirty = false;
    this.syncTransactions();
  }
}
