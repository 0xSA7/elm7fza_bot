// ═══════════════ Retry queue ═══════════════
// Layer: Reliability · write-ahead reservation and retries for up to 12 hours
// if Gemini is under load (429/503): the message is kept here instead of failing for good,
// retried with gradual spacing for up to 12 hours, and the notification arrives on its own.
class RetryQueue extends SheetRepository {
  constructor(telegram, chatId, log, lang) {
    super(CONFIG.SHEETS.RETRY, CONFIG.RETRY_HEADERS);
    this.telegram = telegram;
    this.chatId = chatId;
    this.log = log;
    this.lang = lang;
  }

  // 🛡️ write-ahead reservation before the AI call: the message lands here first, and if
  //    execution is killed at the ~6 minute limit (Gemini hanging) the next cycle
  //    finds it here and retries it; no message can die silently, whatever happens
  ensureRow(update) {
    try {
      if (this.findRow(update.update_id) !== -1) return;   // already reserved
      this.append([
        update.update_id,
        JSON.stringify(update.message),
        0,
        new Date(),
        new Date()          // due right now: the first cycle after any sudden death picks it up
      ]);
      this.log.info('AI_PENDING', 'حجز مسبق، الرسالة في أمان لو التنفيذ وقع', { updateId: update.update_id });
    } catch (e) {
      this.log.error('AI_PENDING: ' + e, 'فشل الحجز المسبق', '');
    }
  }

  // ✅ processing succeeded: clear the reservation (if any) so the queue does not pile up
  removeRow(updateId) {
    try {
      const row = this.findRow(updateId);
      if (row !== -1) this.open().deleteRow(row);
    } catch (e) {}
  }

  // add a failed message, with one clear notification only
  enqueue(update, err) {
    try {
      const existing = this.findRow(update.update_id);
      if (existing === -1) {
        this.append([
          update.update_id,
          JSON.stringify(update.message),
          0,
          new Date(),
          new Date(Date.now() + CONFIG.RETRY.INTERVAL_MS)
        ]);
      } else {
        // 🛡️ a write-ahead reservation exists and this attempt failed fast (429/network):
        //    push its due time by the base interval and send the notification once
        this.open().getRange(existing, 5).setValue(new Date(Date.now() + CONFIG.RETRY.INTERVAL_MS));
      }
      const why = String((err && err.message) || err || 'unknown').slice(0, 120);
      this.log.warn('RETRY_QUEUED', 'اتأجّل: ' + why, { updateId: update.update_id });
      this.telegram.send(this.chatId, I18n.t('aiBusyQueued', this.lang.get()));
    } catch (e) {
      this.log.error('RETRY_ENQUEUE: ' + e, 'فشل الإضافة للطابور', '');
    }
  }

  findRow(updateId) {
    const rows = this.readAll();
    for (let i = 0; i < rows.length; i++) {
      if (Number(rows[i][0]) === Number(updateId)) return i + 2;
    }
    return -1;
  }

  // process what is due, under a lock so two parallel executions never do the same message twice
  processDue(dispatcher) {
    const lock = LockService.getScriptLock();
    if (!lock.tryLock(2000)) return;   // another execution is on it, fine
    try {
      this.processDueLocked(dispatcher);
    } finally {
      lock.releaseLock();
    }
  }

  processDueLocked(dispatcher) {
    const sh = this.open();
    const last = sh.getLastRow();
    if (last < 2) return;
    const data = sh.getRange(2, 1, last - 1, this.headers.length).getValues();
    const now = Date.now();
    let handled = 0;

    // bottom-up so the deletes do not shift the indices
    for (let i = data.length - 1; i >= 0 && handled < CONFIG.RETRY.MAX_PER_CYCLE; i--) {
      const rowIdx = i + 2;
      const updateId = Number(data[i][0]);
      const nextTry = new Date(data[i][4]).getTime();
      if (isNaN(nextTry) || nextTry > now) continue;       // not due yet

      const firstTry = new Date(data[i][3]).getTime();
      const attempts = Number(data[i][2]) || 0;
      handled++;

      // past the 12 hours? give up and notify
      if (now - firstTry > CONFIG.RETRY.MAX_WAIT_MS) {
        this.finishRow(rowIdx, 'RETRY_TIMEOUT', attempts);
        this.telegram.send(this.chatId, I18n.t('retryTimeout', this.lang.get()));
        continue;
      }

      try {
        dispatcher.processRetry(JSON.parse(String(data[i][1])));
        // ✅ succeeded: the "saved" message was sent by the save path itself
        this.finishRow(rowIdx, 'RETRY_DONE', attempts);
      } catch (err) {
        if (isTransient(err)) {
          if (now - firstTry > CONFIG.RETRY.MAX_WAIT_MS) {
            this.finishRow(rowIdx, 'RETRY_TIMEOUT', attempts);
            this.telegram.send(this.chatId, I18n.t('retryTimeout', this.lang.get()));
          } else {
            sh.getRange(rowIdx, 3).setValue(attempts + 1);
            // ⏱️ exponential backoff: 1, 2, 3, 4 minutes, then capped at 30
            const backoffMs = Math.min(CONFIG.RETRY.INTERVAL_MS * (attempts + 1), 1800000);
            sh.getRange(rowIdx, 5).setValue(new Date(now + backoffMs));
          }
        } else {
          // a different real error, no retry
          this.finishRow(rowIdx, 'RETRY_FAILED', attempts);
          const userMsg = (err && err.userMsg) || 'حدث خطأ في المعالجة.';
          this.log.error((err && (err.stack || err.message)) || String(err),
                         'retry failed permanently', String(data[i][1]).slice(0, 200));
          this.telegram.send(this.chatId, '🚨 ' + userMsg);
        }
      }
    }
  }

  finishRow(rowIdx, event, attempts) {
    try { this.open().deleteRow(rowIdx); } catch (e) {}
    this.log.info(event, attempts + ' attempts');
  }
}
