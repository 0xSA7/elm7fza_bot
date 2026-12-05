// ═══════════════ Polling engine ═══════════════
// Layer: Engine · locked loop + ack before processing + error triage
class PollingEngine {
  constructor(props, telegram, dispatcher, log, chatId, retryQueue) {
    this.props = props;
    this.telegram = telegram;
    this.dispatcher = dispatcher;
    this.log = log;
    this.chatId = chatId;
    this.retryQueue = retryQueue;
  }

  poll() {
    // 🔒 global lock: only one cycle at any moment, so a message is never processed twice
    //    (a busy AI can take minutes; without the lock another cycle would re-fetch the same message)
    const lock = LockService.getScriptLock();
    if (!lock.tryLock(0)) return;   // a cycle is already running, walk away in peace
    try {
      const started = Date.now();
      let offset = Number(this.props.getProperty('POLL_OFFSET') || 0);
      let timeoutSec = 0;   // first fetch is instant; if empty we close fast

      for (;;) {
        const updates = this.telegram.getUpdates(offset, CONFIG.POLLING.LIMIT, timeoutSec);
        if (!updates.length) break;

        updates.forEach(upd => {
          // 🔁 ack the offset to Telegram BEFORE processing, so no other cycle can fetch the same message,
          //    and if processing dies the message lands in the queue (12 hours) instead of being lost
          offset = upd.update_id + 1;
          this.props.setProperty('POLL_OFFSET', String(offset));

          // 🛡️ a write-ahead reservation before any AI call: if execution is killed at the ~6 minute limit
          //    (Gemini hanging for minutes) the message stays safe in the queue sheet,
          //    and the next cycle retries it; no message dies silently ever again
          const slowAi = this.dispatcher.needsSlowAi(upd);
          if (slowAi) this.retryQueue.ensureRow(upd);
          try {
            this.dispatcher.process(upd);
            if (slowAi) this.retryQueue.removeRow(upd.update_id);   // ✅ done, clear the reservation
          } catch (err) {
            if (isTransient(err)) {
              // ⏳ Gemini overloaded / network → queue, not a final failure
              this.retryQueue.enqueue(upd, err);
            } else {
              this.reportError(err, upd);
            }
          }
        });

        if (Date.now() - started >= CONFIG.POLLING.MAX_SESSION_MS) break;
        timeoutSec = CONFIG.POLLING.LONG_POLL_SEC;   // 🌡️ hot session
      }
    } catch (e) {
      if (e && e.isConcurrentPoll) return;
      if (e && e.isWebhookConflict) {
        try { this.telegram.deleteWebhook(false); } catch (x) {}
        return;
      }
      this.log.error('POLL: ' + ((e && e.message) || e), 'خطأ في دورة السحب', '');
    } finally {
      // ⏳ the queue runs inside the same lock: never two parallel attempts on the same message
      try { this.retryQueue.processDueLocked(this.dispatcher); }
      catch (e) { this.log.error('RETRY_CYCLE: ' + e, 'خطأ في معالجة الطابور', ''); }
      this.dispatcher.flushBackup();   // 💾 one sync for the whole cycle
      lock.releaseLock();             // 🔒 release the lock in every case
    }
  }

  reportError(err, upd) {
    const userMsg = (err && err.userMsg) || 'حدث خطأ مؤقت في المعالجة.';
    const tech = (err && err.userMsg) ? '' :
      '\n🔧 ' + String((err && err.message) || err).slice(0, 120);
    this.log.error((err && (err.stack || err.message)) || String(err), userMsg,
                   JSON.stringify(upd).slice(0, 300));
    try { this.telegram.send(this.chatId, '🚨 ' + userMsg + tech); } catch (x) {}
  }

  install() {
    ScriptApp.getProjectTriggers().forEach(t => {
      if (t.getHandlerFunction() === 'pollUpdates') ScriptApp.deleteTrigger(t);
    });
    this.telegram.deleteWebhook(true);
    if (!this.props.getProperty('POLL_OFFSET')) this.props.setProperty('POLL_OFFSET', '0');
    ScriptApp.newTrigger('pollUpdates').timeBased().everyMinutes(1).create();
    this.telegram.send(this.chatId,
      '📥 <b>نظام السحب شغال ✅</b>\n+ طابور محاولات تلقائي لو الـ AI اتعطل.',
      { parse_mode: 'HTML' });
  }

  uninstall() {
    ScriptApp.getProjectTriggers().forEach(t => {
      if (t.getHandlerFunction() === 'pollUpdates') ScriptApp.deleteTrigger(t);
    });
  }
}
