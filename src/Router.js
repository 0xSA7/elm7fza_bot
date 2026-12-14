// ═══════════════ Message routing ═══════════════
// Layer: Routing · buttons/commands/text/voice/photo + the reply-to-edit-and-cancel engine
class ButtonRouter {
  constructor() {
    this.aliases = {};
    Object.keys(BUTTONS).forEach(k => { this.aliases[TextUtils.buttonKey(k)] = BUTTONS[k]; });
  }
  match(text) {
    if (!text) return null;
    const key = TextUtils.buttonKey(text);
    return Object.prototype.hasOwnProperty.call(this.aliases, key) ? this.aliases[key] : null;
  }
}

class CommandRegistry {
  constructor() { this.map = {}; }
  register(name, handler) { this.map[name] = handler; return this; }
  run(name, deps, msg, args) {
    const handler = this.map[name];
    if (!handler) {
      deps.telegram.send(msg.chat.id, I18n.t('unknownCmd', deps.lang.get()));
      deps.log.warn('COMMAND_UNKNOWN', name);
      return;
    }
    handler(deps, msg, args);
    deps.log.info('COMMAND', name + (args ? ' ' + args : ''),
      { updateId: msg.message_id, lang: deps.lang.get() });
  }
}

class UpdateDispatcher {
  constructor(deps) { this.deps = deps; }

  process(update) {
    const msg = update.message;
    if (!msg) return;
    if (String(msg.chat.id) !== String(this.deps.chatId)) return;
    if (this.deps.deduper.seen(update.update_id)) return;

    this.dispatch(msg, update.update_id);
    // ✅ mark AFTER successful processing: if processing died, the message gets re-fetched
    this.deps.deduper.mark(update.update_id);
  }

  dispatch(msg, updateId) {
    this.deps.notifier.maybeNotify();

    const button = this.deps.buttons.match(msg.text);
    const kind = (msg.text && msg.text[0] === '/') ? 'command'
                : button ? 'button' : msg.text ? 'text'
                : msg.voice ? 'voice' : msg.photo ? 'photo'
                : msg.document ? 'document' : 'other';

    if (kind === 'text' || kind === 'voice' || kind === 'photo' || kind === 'document') {
      this.deps.lang.set(this.deps.lang.detect(msg.text || msg.caption || ''));
    }
    const lang = this.deps.lang.get();

    this.deps.log.info('MSG_' + kind.toUpperCase(),
      String(msg.text || msg.caption || kind).slice(0, 80),
      { updateId: updateId, lang: lang });

    if (button) return this.deps.commands.run(button, this.deps, msg, '');

    if (msg.text && msg.text[0] === '/') {
      // ♻️ v49.1: a recording command replied onto an old group = edit it, not a new addition
      if (this.isCommandEditReply(msg)) return this.handleCommandEditReply(msg);
      return this.runCommand(msg);
    }

    if (msg.text) return this.routeText(msg);
    if (msg.voice) return this.handleVoice(msg);
    if (msg.photo) return this.handlePhoto(msg);
    if (msg.document) return this.handleDocument(msg);
    this.deps.telegram.send(msg.chat.id, I18n.t('unsupported', lang));
  }

  // ⌘ v48: a command may carry lines after it (like /import and its lines) ·
  //    the first line is the command, the rest are args with their newlines intact
  parseCommandText(raw) {
    const nl = raw.indexOf('\n');
    const head = (nl === -1 ? raw : raw.slice(0, nl)).trim();
    const rest = nl === -1 ? '' : raw.slice(nl + 1).trim();
    const headParts = head.split(' ');
    const cmd = headParts[0].split('@')[0].replace('/', '').toLowerCase();
    const inline = headParts.slice(1).join(' ');
    const args = rest ? (inline ? inline + '\n' + rest : rest) : inline;
    return { cmd: cmd, args: args };
  }

  runCommand(msg) {
    const p = this.parseCommandText(String(msg.text || ''));
    this.deps.commands.run(p.cmd, this.deps, msg, p.args);
  }

  // 🔄 reprocessing from the retry queue, without the dedup check
  processRetry(msg) {
    const button = this.deps.buttons.match(msg.text);
    if (button) return this.deps.commands.run(button, this.deps, msg, '');
    if (msg.text && msg.text[0] === '/') {
      // ♻️ v49.1: a recording command replied onto an old group = edit it, even from the queue
      if (this.isCommandEditReply(msg)) return this.handleCommandEditReply(msg);
      return this.runCommand(msg);
    }
    if (msg.text) return this.routeText(msg);   // ♻️ reply-to-edit works from the queue too
    if (msg.voice) return this.handleVoice(msg);
    if (msg.photo) return this.handlePhoto(msg);
    if (msg.document) return this.handleDocument(msg);   // 📄 CSV files from the queue too
  }

  // ♻️ text path: a reply to one of your recorded messages = edit/cancel, not a new addition
  //    🔍 v64: a reply to an /audit card is the same thing · the card is linked to the group
  //    💬 v69: a reply to a BOARD card (/debts) is the board handler - plain Egyptian becomes
  //    a real write or a precise question, never a lip-service nod
  routeText(msg) {
    if (msg.reply_to_message) {
      const board = (typeof resolveBoardLink === 'function') ?
        resolveBoardLink(msg.reply_to_message.message_id) : null;
      if (board) return this.handleBoardReply(msg, board);
      const root = this.resolveReplyRoot(msg.reply_to_message.message_id);
      if (root && this.deps.txRepo.findByMessageId(root).length)
        return this.handleEditReply(msg, root);
    }
    return this.handleText(msg);
  }

  // 🔍 v64: what a reply targets · the user's own recorded message (the classic path), or one
  //    of the /audit cards · the bot's card message linked to the group's original message id
  //    (AUDIT_LINKS in Script Properties, newest 100). Anything else is not an edit target.
  resolveReplyRoot(replyMid) {
    if (!replyMid) return null;
    if (this.deps.txRepo.findByMessageId(replyMid).length) return String(replyMid);
    const linked = (typeof resolveAuditLink === 'function') ? resolveAuditLink(replyMid) : null;
    return linked || null;
  }

  // ♻️♻️ reply-to-edit: reply to your old message and type the fix:
  //    «mom's check was 600 not 200» → the old rows are removed and the correct ones recorded in their place,
  //    and a reply saying «امسح» (delete) → the movement is cancelled and the money returns to every account immediately.
  //    the original message (its id) stays the group reference, so you can reply again and edit again.
  handleEditReply(msg, rootMidOverride) {
    const rootMid = rootMidOverride || msg.reply_to_message.message_id;
    const originals = this.deps.txRepo.findByMessageId(rootMid);
    if (!originals.length) return false;      // this message is not a transaction source → normal path
    const lang = this.deps.lang.get();

    this.deps.log.info('MSG_EDIT',
      String(msg.text).slice(0, 60) + ' ⇐ ' + originals.length + ' صفوف',
      { updateId: msg.message_id, lang: lang });

    // 🗑️ v51: «امسح» by reply = cancel, not delete · the original stays and a cancellation row is recorded
    if (isDeleteIntent(msg.text)) return this.applyVoidReply(msg, originals, rootMid);

    // 👌 v68: «عادي» by reply = the group stays exactly as it is - it retires from every
    //    future review, so a false «مكرر» card never comes back with the next /audit
    if (isAckIntent(msg.text)) return this.applyAckReply(msg, originals, rootMid);

    // 🧠 a quick-format fix («600 medicine»), zero tokens
    const intent = this.deps.brain ? this.deps.brain.try(msg.text) : null;
    if (intent && intent.type === 'tx' && intent.transactions.length) {
      const refDate = originals[originals.length - 1].tx.date;   // keep the original date
      intent.transactions.forEach(t => {
        t.date = refDate;
        t.messageId = rootMid;
        if (!t.rawText) t.rawText = this.editRawText(originals, msg);
      });
      this.deps.log.info('EDIT_LOCAL', String(msg.text).slice(0, 40), { updateId: msg.message_id });
      return this.applyEdit(msg, { transactions: intent.transactions }, originals, rootMid);
    }

    // 🤖 free-form fix: AI with the full original context computes the complete new group
    const result = this.deps.ai.processCorrection(
      msg.text,
      originals[0].tx.rawText || String(msg.reply_to_message.text || ''),
      originals.map(o => o.tx), msg.message_id);
    if (result.transactions.length) return this.applyEdit(msg, result, originals, rootMid);
    // 🗑️ v51: a delete request in long free text the AI understood → same cancellation engine
    if (result.delete) return this.applyVoidReply(msg, originals, rootMid);

    // ⚠️ no clear edit; the old rows stay exactly as they are (nothing was removed)
    const note = result.reply ? String(result.reply).slice(0, 300) : I18n.t('editUnclear', lang);
    this.deps.telegram.send(msg.chat.id, '🤔 ' + TextUtils.esc(note), { parse_mode: 'HTML' });
    return true;
  }

  editRawText(originals, msg) {
    const base = (originals[0] && originals[0].tx.rawText) ||
                 String(msg.reply_to_message.text || '');
    return String(base).slice(0, 200) + ' | تصحيح: ' + String(msg.text).slice(0, 120);
  }

  // ♻️ v49.1: is this a recording command replied onto a recorded group?
  //    report and read commands work normally even when sent as replies
  //    🔍 v64: an /audit card is a valid target too (it is linked to the group)
  isCommandEditReply(msg) {
    if (!msg.reply_to_message) return false;
    const p = this.parseCommandText(String(msg.text || ''));
    if (TX_EDIT_CMDS.indexOf(p.cmd) === -1) return false;
    const root = this.resolveReplyRoot(msg.reply_to_message.message_id);
    return root !== null && this.deps.txRepo.findByMessageId(root).length > 0;
  }

  // ♻️ v49.1: a recording command by reply onto an old group = replace it, not add on top
  //    «/spend phone 1000» replied onto «/spend phone 300»: the old rows are removed
  //    (including the release row) so the envelope gets its balance back, and the new one is recorded with the right link
  handleCommandEditReply(msg) {
    const rootMid = this.resolveReplyRoot(msg.reply_to_message.message_id) ||
                   msg.reply_to_message.message_id;
    const originals = this.deps.txRepo.findByMessageId(rootMid);
    if (!originals.length) return false;
    const lang = this.deps.lang.get();
    const p = this.parseCommandText(String(msg.text || ''));
    const built = buildTxCommand(this.deps, msg, p.args, p.cmd);
    if (!built) return this.runCommand(msg);          // not a recording command → its normal path
    if (built.usage) return this.deps.telegram.send(msg.chat.id, built.usage, { parse_mode: 'HTML' });
    if (built.error) return this.deps.telegram.send(msg.chat.id, built.error, { parse_mode: 'HTML' });

    this.deps.log.info('MSG_EDIT',
      p.cmd + ' ⇐ ' + originals.length + ' صفوف', { updateId: msg.message_id, lang: lang });

    // 💬 without an explicit date in the fix → the original date is kept (exactly like the text edit)
    if (!/\d{4}-\d{1,2}-\d{1,2}/.test(String(p.args || ''))) {
      const refDate = originals[originals.length - 1].tx.date;
      built.transactions.forEach(function (t) { t.date = refDate; });
    }
    return this.applyEdit(msg, { transactions: built.transactions }, originals, rootMid);
  }

  // 💰 v49.1: envelope-link inheritance in a quick fix · the original was spent from an earmark
  //    (source=earmark:X) and the new spend has no source but is still in the same
  //    purpose/category → continue from the same envelope, instead of the spend landing on the counter
  //    while the envelope stays reserved (double deduction, the old phone incident)
  inheritEarmarkSource(originals, transactions) {
    try {
      const linked = (originals || []).filter(function (o) {
        return o.tx && o.tx.kind === 'expense' &&
               String(o.tx.source || '').indexOf('earmark:') === 0;
      });
      if (linked.length !== 1) return;                 // no single clear link in the original
      const purpose = String(linked[0].tx.source.slice(8));
      const fresh = (transactions || []).filter(function (t) {
        return t.kind === 'expense' && !t.source;
      });
      if (fresh.length !== 1) return;                  // the fix is ambiguous → leave it as is
      const t = fresh[0];
      const same = String(t.note || '').trim() === purpose ||
                   t.category === purposeCategory(purpose);
      if (same) t.source = 'earmark:' + purpose;
    } catch (e) { /* inheritance is best-effort: any error never blocks the edit */ }
  }

  applyEdit(msg, result, originals, rootMidOverride) {
    const rootMid = rootMidOverride || msg.reply_to_message.message_id;
    const lang = this.deps.lang.get();
    // 👌 v68: the data is being replaced - an old «عادي» blessing is stale, the corrected
    //    rows deserve a fresh review if they ever look suspicious again
    if (typeof clearAuditAck === 'function') clearAuditAck(rootMid);
    result.transactions.forEach(t => {
      t.messageId = rootMid;                       // 💬 the original stays the group reference
      if (!t.rawText) t.rawText = this.editRawText(originals, msg);
    });

    // 🔁 a retry from the queue? the current rows are the previous edit's result:
    //    remove them and add the new ones → same outcome no matter how many retries (idempotent)
    // 🧹 v51: old cancellation rows for this group are removed with them · an edit revives
    //    the group from scratch, so a stale cancellation standing there would kill the new rows by mistake
    // 🤝 v71: the hold-return gate BEFORE any deletion - a corrected group may not put a
    //    hold_out on a name with no open hold (the reroute and the ask must fire here too,
    //    or the edit door would bypass the gate every other door respects). The book is
    //    measured WITHOUT the group being replaced (it is about to leave the sheet).
    const gated = guardHoldReturns(
      this.deps.txRepo.getAll().filter(function (t) { return String(t.messageId) !== String(rootMid); }),
      result.transactions);
    if (gated.ask) {
      const ask = this.deps.finance.t(gated.ask.key, gated.ask.params);
      this.deps.telegram.send(msg.chat.id, ask, { parse_mode: 'HTML' });
      this.deps.log.info('HOLD_GATE', 'edit refused: ' + gated.ask.key, { updateId: msg.message_id });
      return true;   // the ask was answered; the old rows stay exactly as they are
    }
    result.transactions = gated.rows;
    this.deps.txRepo.deleteRows(
      this.deps.txRepo.findByMessageId(rootMid)
        .concat(this.deps.txRepo.findVoidRows(rootMid)));

    // 💰 v49.1: quick fix of an envelope-linked group where the fix has no source →
    //    inherit the envelope link before linking, so the deduction stays single
    this.inheritEarmarkSource(originals, result.transactions);

    // 💰 v49: re-link the earmark · removing the old rows returned the envelope balance, so the
    //    corrected spend must come out of the envelope again (a new earmark_out row of its amount)
    const linked = this.deps.finance.linkEarmarks(result.transactions);
    linked.rows.concat(linked.extra).forEach(t => this.deps.txRepo.add(t));

    // 🧠 v51: learning from corrections (design plan §5.4) · a word whose category was fixed
    //    or a name whose spelling was fixed → a personal rule saved and applied locally from now on (/hints)
    const learned = learnFromCorrection(originals, result.transactions);

    let text = '♻️ <b>' + I18n.t('editDone', lang, { n: linked.rows.length + linked.extra.length }) + '</b>:\n' +
      linked.rows.concat(linked.extra).map(t => t.displayLine(lang)).join('\n');
    // 💰 v49.1: the over-envelope warning shows in the edit reply too (like a fresh save)
    if (linked.warning) text += '\n' + linked.warning;
    if (learned) text += '\n' + learned;
    // 🤝 v71: the gate's reroutes tell their story here too - a corrected return that
    //    found its true owner is never silent (the owner reads it before the sheet does)
    gated.rerouted.forEach(function (r) {
      const rest = Math.max(0, holdsLedger(this.deps.txRepo.getAll(), r.to).net[r.cur] || 0);
      text += '\n' + this.deps.finance.t('holdsReturnRerouted', {
        name: TextUtils.esc(r.from), holder: TextUtils.esc(r.to),
        reason: TextUtils.esc(r.reason), v: TextUtils.fmt(r.v),
        rest: TextUtils.fmt(rest) + ' ' + r.cur });
    }, this);
    // v53.3: no trailing runway line after an edit (owner request)
    // 💬 v69: the edit card is itself a reply target (another fix by replying on it)
    const cardMid = this.deps.telegram.send(msg.chat.id, text, { parse_mode: 'HTML' });
    if (cardMid && typeof saveAuditLink === 'function') saveAuditLink(cardMid, String(rootMid));
    this.deps.log.info('TX_EDIT',
      linked.rows.concat(linked.extra).map(t => t.category + '=' + t.amount).join(', '),
      { updateId: rootMid, lang: lang });
    this.deps.backup.markDirty();
    this.refreshRunwayAmount();
    return true;
  }

  // 👌 v68: «عادي» by reply = keep it as is, forever · the group's message id lands in the
  //    AUDIT_ACKED registry and auditFlagRows never flags its rows again, for ANY reason
  //    (the opposite of «امسح»: one blesses, the other cancels - both retire the card)
  applyAckReply(msg, originals, rootMidOverride) {
    const lang = this.deps.lang.get();
    const rootMid = rootMidOverride || msg.reply_to_message.message_id;
    const ok = (typeof saveAuditAck === 'function') && saveAuditAck(rootMid);
    if (!ok) {
      this.deps.log.warn('AUDIT_ACK_FAIL', 'البركة متسجلتش: ' + rootMid, { updateId: msg.message_id, lang: lang });
      this.deps.telegram.send(msg.chat.id, I18n.t('ackFailed', lang), { parse_mode: 'HTML' });
      return true;
    }
    this.deps.log.info('AUDIT_ACK',
      originals.length + ' صفوف اتبركت (عادي)', { updateId: Number(rootMid), lang: lang });
    // 💬 v69: the ack card is itself a reply target (a fix on it revives the group)
    const ackMid = this.deps.telegram.send(msg.chat.id,
      I18n.t('auditAcked', lang, { n: originals.length }), { parse_mode: 'HTML' });
    if (ackMid && typeof saveAuditLink === 'function') saveAuditLink(ackMid, String(rootMid));
    return true;
  }

  // ❌ v51: «امسح» is a cancellation, not a delete · the original stays in the sheet and cancellation rows
  //    of its amounts are recorded (the act + its cancellation, for review), and the money returns in every account:
  //    a cancelled deduction goes back to the remainder, a cancelled deposit is removed from received cash, a cancelled envelope gets its balance back
  //    👌 v68: a cancelled group's «عادي» blessing is stale too - it clears with the void
  applyVoidReply(msg, originals, rootMidOverride) {
    const lang = this.deps.lang.get();
    const rootMid = rootMidOverride || msg.reply_to_message.message_id;

    // 👌 v68: the data is going away, an old blessing must not outlive it
    if (typeof clearAuditAck === 'function') clearAuditAck(rootMid);

    // 🔒 already cancelled? reassurance with no new rows (a second «امسح» / a queue retry)
    if (this.deps.txRepo.isVoided(rootMid)) {
      this.deps.telegram.send(msg.chat.id, I18n.t('voidAlready', lang), { parse_mode: 'HTML' });
      return true;
    }

    this.deps.txRepo.voidGroup(originals, rootMid, msg.message_id);

    let text = I18n.t('voidTitle', lang) + '\n' +
      originals.map(o => o.tx.displayLine(lang)).join('\n') + '\n' +
      I18n.t('voidNote', lang);
    // v53.3: no trailing runway line after a cancellation (owner request)
    // 💬 v69: the void card is itself a reply target (a fix on it revives the group)
    const cardMid = this.deps.telegram.send(msg.chat.id, text, { parse_mode: 'HTML' });
    if (cardMid && typeof saveAuditLink === 'function') saveAuditLink(cardMid, String(rootMid));
    this.deps.log.info('TX_VOID',
      originals.length + ' صف اتلغى (الأصل + صف الإلغاء في الشيت)',
      { updateId: rootMid, lang: lang });
    this.deps.backup.markDirty();
    this.refreshRunwayAmount();
    return true;
  }

  // 💵 the Amount column in the Runway sheet = actual received cash after every change
  refreshRunwayAmount() {
    try { this.deps.runway.refreshAmount(this.deps.txRepo); } catch (e) {}
  }

  // ═══ 💬 v69: the board replies · plain Egyptian on a board card becomes real bookkeeping ═══
  // The dispatcher of board replies: the /debts card goes to the debt-book engine, the
  // /holds cards (v70: the board or a person ledger 'holds:<name>') go to the holds engine.
  // The contract (the 12/12 incident's lesson): every board reply either WRITES rows or
  // ASKS one precise question - a silent «تمام» is impossible.
  handleBoardReply(msg, boardType) {
    if (boardType === 'debts') return this.handleDebtBoardReply(msg);
    if (String(boardType || '').indexOf('holds') === 0)
      return this.handleHoldsBoardReply(msg, boardType);
    return this.handleText(msg);   // an unknown board type degrades to the normal path
  }

  handleDebtBoardReply(msg) {
    const d = this.deps, lang = d.lang.get();
    const HTML = { parse_mode: 'HTML' };
    const fmt = function (v) { return TextUtils.fmt(v); };
    const parsed = parseDebtBoardReply(msg.text);

    // 🤔 nothing understood → the precise usage card, never a nod
    if (parsed.action === 'unknown') {
      d.log.info('BOARD_REPLY', 'unparsed: ' + String(msg.text).slice(0, 40),
        { updateId: msg.message_id, lang: lang });
      return d.telegram.send(msg.chat.id, I18n.t('boardUnknown', lang), HTML);
    }

    // 🔎 the person: typed name resolved against the live book, or the only open name when
    //    the reply carries no name at all (one debtor in the book is not ambiguity)
    const book = d.finance.debtBook();
    const openNames = Object.keys(book.owed).concat(Object.keys(book.due))
      .filter(function (p, i, a) { return a.indexOf(p) === i; });
    let person = null;
    if (parsed.person) {
      const hit = resolveBoardPerson(book, parsed.person);
      person = hit.person;
      // 🧹 a person whose whole history was just voided is no longer in the live book:
      // the void action still recognizes him from the raw ledger (boardVoidNone answers,
      // not «who?» - you cannot ask «who?» about someone you cancelled a minute ago)
      if (!person && parsed.action === 'void') {
        const rawNames = [];
        d.txRepo.getAllRaw().forEach(function (t) {
          if (t.kind !== 'void' && ['loan_in', 'loan_in_off', 'repay_out', 'loan_out',
              'loan_out_off', 'repay_in'].indexOf(t.kind) !== -1 && t.category)
            rawNames.push(t.category);
        });
        person = resolveNameInList(rawNames, parsed.person);
      }
      if (!person) {
        d.log.info('BOARD_REPLY', 'name not resolved: ' + parsed.person,
          { updateId: msg.message_id, lang: lang });
        return d.telegram.send(msg.chat.id, I18n.t('boardAskWho', lang, {
          raw: TextUtils.esc(parsed.person),
          list: openNames.map(function (p) { return '• ' + TextUtils.esc(p); }).join('\n') ||
                '• (الدفتر فاضي)' }), HTML);
      }
    } else {
      // no name typed: the only OPEN person on the relevant side is the obvious one
      // (one open debtor in the book is not ambiguity - two are, and the reply asks)
      const openPool = Object.keys(parsed.action === 'collected' || parsed.action === 'tohold' ? book.due : book.owed)
        .filter(function (p) {
          const bal = (parsed.action === 'collected' || parsed.action === 'tohold' ?
            book.due : book.owed)[p] || {};
          return Object.keys(bal).some(function (c) { return bal[c] >= 0.5; });
        });
      if (openPool.length === 1) person = openPool[0];
      if (!person) {
        d.log.info('BOARD_REPLY', 'no name and no single candidate', { updateId: msg.message_id, lang: lang });
        return d.telegram.send(msg.chat.id, I18n.t('boardAskWho', lang, {
          raw: parsed.action,
          list: openNames.map(function (p) { return '• ' + TextUtils.esc(p); }).join('\n') ||
                '• (الدفتر فاضي)' }), HTML);
      }
    }

    // 💳 the open balances of that person, per side and currency
    const owed = book.owed[person] || {};
    const due = book.due[person] || {};
    const hasOwed = Object.keys(owed).some(function (c) { return owed[c] >= 0.5; });
    const hasDue = Object.keys(due).some(function (c) { return due[c] >= 0.5; });
    const base = CONFIG.BASE_CURRENCY || 'EGP';
    const curLine = function (bal) {
      return Object.keys(bal).filter(function (c) { return bal[c] >= 0.5; })
        .map(function (c) { return fmt(bal[c]) + ' ' + c; }).join(' + ');
    };

    // 🔒 a board reply is a recording message: it never records twice (a queue retry)
    if (d.txRepo.existsByMessageId(msg.message_id)) {
      d.log.info('TX_DUP_SKIP', 'board reply ' + msg.message_id + ' متسجلة قبل كده',
        { updateId: msg.message_id });
      return;
    }

    // the amount of the reply for a side: an explicit number (EGP), «half», or the full balance
    // (per currency, each currency whole). An amount above the balance or in the wrong
    // currency is a precise ask, never a wrong write.
    const amountFor = function (bal, askBigKey, askCurKey) {
      if (parsed.amount === null || parsed.amount === 'half') {
        const rows = Object.keys(bal).filter(function (c) { return bal[c] >= 0.5; })
          .map(function (c) {
            const v = parsed.amount === 'half' ? Math.round(bal[c] / 2 * 100) / 100 : bal[c];
            return { cur: c, v: v };
          });
        return { rows: rows, full: parsed.amount === null };
      }
      const num = Number(parsed.amount);
      if ((bal[base] || 0) >= 0.5) {
        if (num <= bal[base] + 0.5)
          return { rows: [{ cur: base, v: num }], full: num >= bal[base] - 0.5 };
        return { ask: I18n.t(askBigKey, lang, { name: TextUtils.esc(person), bal: fmt(bal[base]) }) };
      }
      const other = Object.keys(bal).filter(function (c) { return bal[c] >= 0.5; })[0];
      return { ask: I18n.t(askCurKey, lang,
        { name: TextUtils.esc(person), cur: other || base }) };
    };

    let rows = [], cardText = '';

    if (parsed.action === 'repaid') {
      if (!hasOwed)
        return d.telegram.send(msg.chat.id, hasDue
          ? I18n.t('boardWrongSide', lang, { name: TextUtils.esc(person), due: curLine(due), v: fmt(due[base] || 0) })
          : I18n.t('boardNoBalance', lang, { name: TextUtils.esc(person) }), HTML);
      const plan = amountFor(owed, 'boardAskBig', 'boardAskCur');
      if (plan.ask) return d.telegram.send(msg.chat.id, plan.ask, HTML);
      rows = plan.rows.map(function (r) {
        return new Transaction({ date: DateUtils.today(), amount: r.v, kind: 'repay_out',
          category: person, currency: r.cur, rawText: msg.text, messageId: msg.message_id });
      });
      cardText = I18n.t(plan.full ? 'boardRepaidFull' : 'boardRepaid', lang, {
        v: fmt(plan.rows.reduce(function (s, r) { return s + r.v; }, 0)),
        name: TextUtils.esc(person),
        rest: fmt(Math.max(0, (owed[base] || 0) - (plan.rows.filter(function (r) { return r.cur === base; })[0] || { v: 0 }).v)) });
    }

    else if (parsed.action === 'collected') {
      if (!hasDue)
        return d.telegram.send(msg.chat.id, hasOwed
          ? I18n.t('boardAskSide', lang, { name: TextUtils.esc(person), owed: curLine(owed), due: curLine(due) })
          : I18n.t('boardNoBalance', lang, { name: TextUtils.esc(person) }), HTML);
      const plan = amountFor(due, 'boardAskBigDue', 'boardAskCur');
      if (plan.ask) return d.telegram.send(msg.chat.id, plan.ask, HTML);
      rows = plan.rows.map(function (r) {
        return new Transaction({ date: DateUtils.today(), amount: r.v, kind: 'repay_in',
          category: person, currency: r.cur, rawText: msg.text, messageId: msg.message_id });
      });
      cardText = I18n.t(plan.full ? 'boardCollectedFull' : 'boardCollected', lang, {
        v: fmt(plan.rows.reduce(function (s, r) { return s + r.v; }, 0)),
        name: TextUtils.esc(person),
        rest: fmt(Math.max(0, (due[base] || 0) - (plan.rows.filter(function (r) { return r.cur === base; })[0] || { v: 0 }).v)) });
    }

    else if (parsed.action === 'settled') {
      if (hasOwed && hasDue)
        return d.telegram.send(msg.chat.id, I18n.t('boardAskSide', lang, {
          name: TextUtils.esc(person), owed: curLine(owed), due: curLine(due) }), HTML);
      if (!hasOwed && !hasDue)
        return d.telegram.send(msg.chat.id, I18n.t('boardNoBalance', lang, { name: TextUtils.esc(person) }), HTML);
      const side = hasOwed ? owed : due;
      const kind = hasOwed ? 'repay_out' : 'repay_in';
      rows = Object.keys(side).filter(function (c) { return side[c] >= 0.5; })
        .map(function (c) {
          return new Transaction({ date: DateUtils.today(), amount: side[c], kind: kind,
            category: person, currency: c, rawText: msg.text, messageId: msg.message_id });
        });
      cardText = I18n.t('boardSettled', lang, { name: TextUtils.esc(person), v: curLine(side),
        side: I18n.t(hasOwed ? 'boardSettledOwe' : 'boardSettledDue', lang) });
    }

    else if (parsed.action === 'tohold') {
      if (!hasDue)
        return d.telegram.send(msg.chat.id, hasOwed
          ? I18n.t('boardToholdAsk', lang)
          : I18n.t('boardNoBalance', lang, { name: TextUtils.esc(person) }), HTML);
      const plan = amountFor(due, 'boardAskBigDue', 'boardAskCur');
      if (plan.ask) return d.telegram.send(msg.chat.id, plan.ask, HTML);
      // the honest conversion: collected AND left with you as a hold - the counter sees the
      // money return (repay_in) and immediately reserve it (hold_in), the due book closes
      plan.rows.forEach(function (r) {
        rows.push(new Transaction({ date: DateUtils.today(), amount: r.v, kind: 'repay_in',
          category: person, currency: r.cur, rawText: msg.text, messageId: msg.message_id }));
        rows.push(new Transaction({ date: DateUtils.today(), amount: r.v, kind: 'hold_in',
          category: person, currency: r.cur, rawText: msg.text, messageId: msg.message_id }));
      });
      cardText = I18n.t('boardTohold', lang, { name: TextUtils.esc(person),
        v: fmt(plan.rows.reduce(function (s, r) { return s + r.v; }, 0)) });
    }

    else if (parsed.action === 'void') {
      // the whole live debt history of that person: every group carrying one of his debt
      // rows is cancelled through the same void engine as «امسح» on a group (the group
      // reference keeps its atomicity, the originals stay in the sheet, money returns)
      const DEBT_KINDS = ['loan_in', 'loan_in_off', 'repay_out', 'loan_out', 'loan_out_off', 'repay_in'];
      const mids = {};
      d.txRepo.getAll().forEach(function (t) {
        if (DEBT_KINDS.indexOf(t.kind) !== -1 && t.category === person && t.messageId)
          mids[String(t.messageId)] = true;
      });
      const roots = Object.keys(mids);
      if (!roots.length)
        return d.telegram.send(msg.chat.id, I18n.t('boardVoidNone', lang, { name: TextUtils.esc(person) }), HTML);
      let nRows = 0;
      roots.forEach(function (mid) {
        const originals = d.txRepo.findByMessageId(mid);
        if (!originals.length) return;
        nRows += originals.length;
        d.txRepo.voidGroup(originals, mid, msg.message_id);
      });
      if (!nRows)
        return d.telegram.send(msg.chat.id, I18n.t('boardVoidNone', lang, { name: TextUtils.esc(person) }), HTML);
      cardText = I18n.t('boardVoid', lang, { name: TextUtils.esc(person), n: nRows, g: roots.length });
      d.log.info('BOARD_VOID', person + ' · ' + nRows + ' rows across ' + roots.length + ' groups',
        { updateId: msg.message_id, lang: lang });
      d.telegram.send(msg.chat.id, cardText, HTML);
      d.backup.markDirty();
      this.refreshRunwayAmount();
      return;
    }

    if (!rows.length)   // an action with nothing to write (defensive: the asks caught it above)
      return d.telegram.send(msg.chat.id, I18n.t('boardUnknown', lang), HTML);

    // ✍️ the write: one recording message, its confirmation card is itself a reply target
    const saveText = d.finance.save(rows);
    sendGroupCard(d, msg, saveText + '\n' + cardText, msg.message_id);
    d.log.info('BOARD_REPLY', parsed.action + ' · ' + person + ' · ' +
      rows.map(function (t) { return t.kind + '=' + t.amount + t.currency; }).join(', '),
      { updateId: msg.message_id, lang: lang });
    d.backup.markDirty();
    this.refreshRunwayAmount();
  }

  // ═══ 🤝 v70: the holds board replies · plain Egyptian on a /holds card ═══
  // The 14/12 incident's twin: the holds existed as ONE total («تيتة 5,000») with no door to
  // the rows. Now the card is a ledger AND a talking board: a reply hands a hold back
  // (whole/partial/half), records a fresh hold, or voids the hold rows - or asks ONE precise
  // question. Never a nod. This board touches ONLY hold rows: a debt is the /debts board's
  // business, and the wording keeps them apart («سداد دين ≠ رد أمانة»).
  handleHoldsBoardReply(msg, boardType) {
    const d = this.deps, lang = d.lang.get();
    const HTML = { parse_mode: 'HTML' };
    const fmt = function (v) { return TextUtils.fmt(v); };
    const base = CONFIG.BASE_CURRENCY || 'EGP';
    const parsed = parseHoldsBoardReply(msg.text);

    // 🔗 v71: the reason-link verbs take their own door before anything else
    //    (a hint is about reasons, never about people)
    if (parsed.action === 'link' || parsed.action === 'unlink')
      return this.handleHoldLinkReply(msg, boardType, parsed);

    // 🤔 nothing understood → the precise usage card, never a nod
    if (parsed.action === 'unknown') {
      d.log.info('HOLDS_REPLY', 'unparsed: ' + String(msg.text).slice(0, 40),
        { updateId: msg.message_id, lang: lang });
      return d.telegram.send(msg.chat.id, I18n.t('holdsUnknown', lang), HTML);
    }

    // 🔎 the person: a typed name against the live holds book, else the ledger card's own
    //    person ('holds:<name>'), else the only open holder (one holder is not ambiguity)
    const hb = d.finance.holdsBook();
    const openNames = Object.keys(hb.holds)
      .filter(function (p) { return Object.keys(hb.holds[p]).some(function (c) { return hb.holds[p][c] >= 0.5; }); });
    const listCard = function (key, raw) {
      return d.telegram.send(msg.chat.id, I18n.t(key, lang, {
        raw: TextUtils.esc(raw || ''), name: TextUtils.esc(raw || ''),
        list: openNames.map(function (p) { return '• ' + TextUtils.esc(p); }).join('\n') ||
              '• (' + I18n.t('noData', lang) + ')' }), HTML);
    };
    let person = null;
    let rerouted = null;   // 🤝 v71: the typed name was the money's RECIPIENT («لعبد الرحمن»)
    if (parsed.person) {
      const hit = resolveHoldPerson(hb, parsed.person);
      person = hit.person;
      // 🤝 v71: a typed name that holds NOTHING but rides inside someone's hold reason
      //    («سلمت لعبد الرحمن» on the board = «تيتة»'s hold for «عبد الرحمن»): the unique
      //    owner resolves BEFORE the who-ask - the same truth as the save-gate
      if (!person && parsed.action === 'gave') {
        const tgt = findHoldReturnTarget(d.txRepo.getAll(), parsed.person, base);
        if (tgt.holders.length === 1) {
          person = tgt.holders[0];
          rerouted = { from: parsed.person, to: tgt.holders[0], reason: tgt.note, matched: tgt.sum };
        }
      }
      // 🧹 a person whose holds were just voided is no longer in the live book: the void
      //    action still recognizes him from the raw ledger (you cannot ask «who?» about
      //    someone you cancelled a minute ago)
      if (!person && parsed.action === 'void') {
        const rawNames = [];
        d.txRepo.getAllRaw().forEach(function (t) {
          if (t.kind !== 'void' && (t.kind === 'hold_in' || t.kind === 'hold_out') && t.category)
            rawNames.push(t.category);
        });
        person = resolveNameInList(rawNames, parsed.person);
      }
      if (!person) {
        d.log.info('HOLDS_REPLY', 'name not resolved: ' + parsed.person,
          { updateId: msg.message_id, lang: lang });
        return listCard('holdsAskWho', parsed.person);
      }
    } else {
      const fromCard = String(boardType || '').indexOf('holds:') === 0 ?
        String(boardType).slice('holds:'.length) : null;
      if (fromCard) person = fromCard;
      else if (openNames.length === 1) person = openNames[0];
      if (!person) {
        d.log.info('HOLDS_REPLY', 'no name and no single candidate', { updateId: msg.message_id, lang: lang });
        return listCard('holdsAskName', parsed.action);
      }
    }

    // 💳 the open balances of that person, per currency
    const bal = hb.holds[person] || {};
    const hasHold = Object.keys(bal).some(function (c) { return bal[c] >= 0.5; });

    // 🔒 a board reply is a recording message: it never records twice (a queue retry)
    if (d.txRepo.existsByMessageId(msg.message_id)) {
      d.log.info('TX_DUP_SKIP', 'holds reply ' + msg.message_id + ' متسجلة قبل كده',
        { updateId: msg.message_id });
      return;
    }

    // the amount: an explicit EGP number, «half», or the full balance (each currency whole).
    // Above the balance or in the wrong currency → a precise ask, never a wrong write.
    const amountPlan = function () {
      if (parsed.amount === null || parsed.amount === 'half') {
        const rr = Object.keys(bal).filter(function (c) { return bal[c] >= 0.5; })
          .map(function (c) {
            return { cur: c, v: parsed.amount === 'half' ? Math.round(bal[c] / 2 * 100) / 100 : bal[c] };
          });
        return { rows: rr, full: parsed.amount === null };
      }
      const num = Number(parsed.amount);
      if ((bal[base] || 0) >= 0.5) {
        if (num <= bal[base] + 0.5)
          return { rows: [{ cur: base, v: num }], full: num >= bal[base] - 0.5 };
        return { ask: I18n.t('holdsAskBig', lang, { name: TextUtils.esc(person), bal: fmt(bal[base]) }) };
      }
      const other = Object.keys(bal).filter(function (c) { return bal[c] >= 0.5; })[0];
      return { ask: I18n.t('holdsAskCur', lang, { name: TextUtils.esc(person), cur: other || base }) };
    };

    let rows = [], cardText = '';

    if (parsed.action === 'gave') {
      if (!hasHold)
        return d.telegram.send(msg.chat.id, I18n.t('holdsLedgerClosed', lang), HTML);
      let plan = amountPlan();
      // 🤝 v71: the recipient's name rerouted to the owner - a bare «سلمت لعبد الرحمن»
      //    closes the holds FOR «عبد الرحمن» whole (the matched money), never the owner's
      //    whole ledger, and the row keeps the story in its note
      if (rerouted && parsed.amount === null) {
        plan = { rows: [{ cur: base, v: rerouted.matched }], full: true };
      }
      if (plan.ask) return d.telegram.send(msg.chat.id, plan.ask, HTML);
      rows = plan.rows.map(function (r) {
        return new Transaction({ date: DateUtils.today(), amount: r.v, kind: 'hold_out',
          category: person, currency: r.cur,
          note: rerouted ? ('رد أمانة ' + rerouted.reason) : undefined,
          rawText: msg.text, messageId: msg.message_id });
      });
      const sum = plan.rows.reduce(function (s, r) { return s + r.v; }, 0);
      // 🤝 v71: a rerouted full return closes the MATCHED money (the holds FOR «عبد الرحمن»),
      //    not the owner's whole ledger - the «closed» wording would contradict the
      //    remaining balance printed right under it
      cardText = I18n.t(plan.full && !rerouted ? 'holdsGaveFull' : 'holdsGave', lang, {
        v: fmt(sum), name: TextUtils.esc(person),
        rest: fmt(Math.max(0, (bal[base] || 0) - (plan.rows.filter(function (r) { return r.cur === base; })[0] || { v: 0 }).v)) });
      if (rerouted) cardText += '\n' + I18n.t('holdsReturnRerouted', lang, {
        name: TextUtils.esc(rerouted.from), holder: TextUtils.esc(rerouted.to),
        reason: TextUtils.esc(rerouted.reason), v: fmt(sum),
        rest: fmt(Math.max(0, (bal[base] || 0) - sum)) + ' ' + base });
    }

    else if (parsed.action === 'took') {
      if (parsed.amount === null || parsed.amount === 'half')   // a new hold without an amount is a precise ask
        return d.telegram.send(msg.chat.id,
          I18n.t('holdsAskAmount', lang, { name: TextUtils.esc(person) }), HTML);
      const num = Number(parsed.amount);
      rows = [new Transaction({ date: DateUtils.today(), amount: num, kind: 'hold_in',
        category: person, currency: base, rawText: msg.text, messageId: msg.message_id })];
      cardText = I18n.t('holdsTook', lang, {
        v: fmt(num), name: TextUtils.esc(person),
        rest: fmt((bal[base] || 0) + num) + ' ' + base });
    }

    else if (parsed.action === 'void') {
      // only the HOLD rows of that person (his debts are the /debts board's business):
      // every group carrying one of his hold rows cancels through the same void engine
      // (the originals stay in the sheet, the money returns to every account)
      const mids = {};
      d.txRepo.getAll().forEach(function (t) {
        if ((t.kind === 'hold_in' || t.kind === 'hold_out') && t.category === person && t.messageId)
          mids[String(t.messageId)] = true;
      });
      const roots = Object.keys(mids);
      if (!roots.length)
        return d.telegram.send(msg.chat.id, I18n.t('holdsVoidNone', lang, { name: TextUtils.esc(person) }), HTML);
      let nRows = 0;
      roots.forEach(function (mid) {
        const originals = d.txRepo.findByMessageId(mid);
        if (!originals.length) return;
        nRows += originals.length;
        d.txRepo.voidGroup(originals, mid, msg.message_id);
      });
      if (!nRows)
        return d.telegram.send(msg.chat.id, I18n.t('holdsVoidNone', lang, { name: TextUtils.esc(person) }), HTML);
      cardText = I18n.t('holdsVoid', lang, { name: TextUtils.esc(person), n: nRows, g: roots.length });
      d.log.info('HOLDS_VOID', person + ' · ' + nRows + ' rows across ' + roots.length + ' groups',
        { updateId: msg.message_id, lang: lang });
      d.telegram.send(msg.chat.id, cardText, HTML);
      d.backup.markDirty();
      this.refreshRunwayAmount();
      return;
    }

    if (!rows.length)   // an action with nothing to write (defensive: the asks caught it above)
      return d.telegram.send(msg.chat.id, I18n.t('holdsUnknown', lang), HTML);

    // ✍️ the write: one recording message, its confirmation card is itself a reply target
    const saveText = d.finance.save(rows);
    sendGroupCard(d, msg, saveText + '\n' + cardText, msg.message_id);
    d.log.info('HOLDS_REPLY', parsed.action + ' · ' + person + ' · ' +
      rows.map(function (t) { return t.kind + '=' + t.amount + t.currency; }).join(', '),
      { updateId: msg.message_id, lang: lang });
    d.backup.markDirty();
    this.refreshRunwayAmount();
  }

  // 🔗 v71: the reason-link verbs have their own door on the card - a hint becomes a
  //    saved truth BEFORE any person resolution (the link is about REASONS, not people).
  //    «جمعية هي نفس جمعية معايا» → saved; «امسح ربط جمعية» → removed. The card's own
  //    person and the hold-context words are cleaned off the sides first.
  handleHoldLinkReply(msg, boardType, parsed) {
    const d = this.deps, lang = d.lang.get();
    const HTML = { parse_mode: 'HTML' };
    const fromCard = String(boardType || '').indexOf('holds:') === 0 ?
      String(boardType).slice('holds:'.length) : null;
    const stripSide = function (side) {
      return String(side || '').split(' ')
        .filter(function (w) {
          if (!w) return false;
          if (['في', 'امانات', 'امانه', 'امانتها', 'وديعه', 'الوديعه'].indexOf(w) !== -1) return false;
          if (fromCard && normBoardText(w).replace(/\s/g, '') ===
              normBoardText(fromCard).replace(/\s/g, '')) return false;
          return true;
        }).join(' ').trim();
    };
    if (parsed.action === 'unlink') {
      const word = parsed.reasons.join(' ').trim();
      const n = removeHoldReasonLink(word);
      d.log.info('HOLD_LINK', (n ? 'removed ' + n : 'nothing matched') + ' · ' + word,
        { updateId: msg.message_id, lang: lang });
      return d.telegram.send(msg.chat.id, n
        ? I18n.t('holdsLinkRemoved', lang, { a: TextUtils.esc(word) })
        : I18n.t('holdsLinkNone', lang, { a: TextUtils.esc(word) }), HTML);
    }
    const a = stripSide(parsed.reasons[0]), b = stripSide(parsed.reasons[1]);
    if (!a || !b || a === b)
      return d.telegram.send(msg.chat.id, I18n.t('holdsLinkAsk', lang), HTML);
    if (!saveHoldReasonLink(a, b))
      return d.telegram.send(msg.chat.id, I18n.t('holdsLinkAsk', lang), HTML);
    d.log.info('HOLD_LINK', 'linked: ' + a + ' = ' + b, { updateId: msg.message_id, lang: lang });
    let text = '🔗 ' + I18n.t('holdsLinkSaved', lang, { a: TextUtils.esc(a), b: TextUtils.esc(b) });
    // the card's own person: show the merged line right away (the proof, not a promise)
    if (fromCard) {
      const lines = holdLedgerLines(holdsLedger(d.txRepo.getAll(), fromCard).rows, lang);
      if (lines.length) text += '\n\n' + lines.slice(-4).join('\n');
    }
    return d.telegram.send(msg.chat.id, text, HTML);
  }

  // 🛡️ will this message go to the AI? (voice/photo/text the local brain does not understand)
  //    the polling engine asks before processing so it can reserve the message in the retry queue
  //    before the call; if execution is killed at the ~6 minute limit it cannot be lost
  needsSlowAi(update) {
    const msg = update && update.message;
    if (!msg) return false;
    if (String(msg.chat.id) !== String(this.deps.chatId)) return false;
    if (msg.voice || msg.photo) return true;              // 🎙️📸 always AI
    if (msg.document) return true;                        // 📄 CSV file: download + processing
    if (!msg.text) return false;
    if (msg.text[0] === '/') {
      // 📥 v48: the import makes an AI call · it must reserve in the queue before starting
      // 📜 v52.1: /history too (it was excluded by mistake: if the call died, the whole paste was lost)
      return /^\/(import|history)(\s|@|$)/i.test(msg.text.trim());
    }
    if (this.deps.buttons.match(msg.text)) return false;
    // 📨 v48: forwards never go local · relative dates are measured against the original's date
    if (msg.forward_date) return true;
    // 📜 v52.1: a history paste with no command → its free lines go to one AI call
    if (looksLikeHistoryPaste(msg.text)) return true;
    const intent = this.deps.brain ? this.deps.brain.try(msg.text) : null;
    return !intent;                                        // not solved locally → AI
  }

  // 💾 one Drive sync at the end of the cycle
  flushBackup() {
    try { this.deps.backup.flushIfDirty(); }
    catch (e) { this.deps.log.warn('BACKUP', 'flush failed: ' + e); }
  }

  // 🔗 v71: the AI may return hold_links (the reason-link hint «جمعية هي نفس جمعية معايا»)
  //    with or without rows - absorb them into HOLD_REASON_LINKS and return the
  //    confirmation line. Idempotent: saving the same pair twice is one link.
  absorbHoldLinks(msg, result) {
    if (!result || !result.holdLinks || !result.holdLinks.length) return '';
    const lang = this.deps.lang.get();
    const lines = [];
    result.holdLinks.forEach(function (pair) {
      if (saveHoldReasonLink(pair[0], pair[1]))
        lines.push('🔗 ' + I18n.t('holdsLinkSaved', lang, {
          a: TextUtils.esc(pair[0]), b: TextUtils.esc(pair[1]) }));
    });
    if (lines.length)
      this.deps.log.info('HOLD_LINK', 'from AI: ' + result.holdLinks
        .map(function (p) { return p[0] + '=' + p[1]; }).join(' · '),
        { updateId: msg.message_id, lang: lang });
    return lines.join('\n');
  }

  // 💬 v48: an extra note after the save text (the import hint for example)
  persistAndReply(msg, result, extraNote) {
    const mid = msg.message_id;
    result.transactions.forEach(t => { t.messageId = mid; });   // 🔁 the same message id on every row

    // 🔒 the same message is never recorded twice, whatever retry the queue produces
    if (this.deps.txRepo.existsByMessageId(mid)) {
      this.deps.log.info('TX_DUP_SKIP', 'message ' + mid + ' متسجلة قبل كده، اتجاهلت عشان ميتكررش', { updateId: mid });
      this.deps.telegram.send(msg.chat.id, '✅ ' + I18n.t('dupSkipped', this.deps.lang.get()));
      return;
    }

    let text = this.deps.finance.save(result.transactions);
    // 🔗 v71: a hint may ride along the rows («جمعيتها هي نفس جمعية معايا وسلمتها ٣٠٠»)
    const linkNote = this.absorbHoldLinks(msg, result);
    if (linkNote) text += '\n\n' + linkNote;
    if (result.runwayUntil) {                    // ✈️ a runway arrived with an income transaction
      const end = DateUtils.normalizeIso(result.runwayUntil);
      const start = result.transactions.length ? result.transactions[0].date : DateUtils.today();
      this.deps.runway.set(start, end,
        result.transactions.filter(t => t.kind === 'income').reduce((s, t) => s + t.amount, 0));
      text += '\n\n✈️ ' + I18n.t('runwaySet', this.deps.lang.get(), { end: DateUtils.shortDate(end) });
    }
    if (extraNote) text += '\n\n' + extraNote;
    // ✨ v51: the save reply is HTML-formatted (bold amounts and a clear runway line)
    // 💬 v69: the save card is itself a reply target (fix or «امسح» right on the card)
    const cardMid = this.deps.telegram.send(msg.chat.id, text, { parse_mode: 'HTML' });
    if (cardMid && typeof saveAuditLink === 'function') saveAuditLink(cardMid, String(mid));
    this.deps.log.info('TX_SAVED',
      result.transactions.map(t => t.category + '=' + t.amount).join(', '),
      { updateId: msg.message_id, lang: this.deps.lang.get() });
    this.deps.backup.markDirty();
    this.refreshRunwayAmount();   // 💵 actual received cash is written to the Runway sheet on every save
  }

  handleText(msg) {
    // 📜 v52.1: a pasted chat log sent as plain text takes the /history path.
    //    The 12/4 incident: the whole log went to the free-text AI call and came back
    //    «مش متأكد قصدك» four times. The history engine keeps the real dates,
    //    the sheet-wide dedup and the salary top-up; the user just pastes.
    if (looksLikeHistoryPaste(msg.text)) {
      this.deps.log.info('HISTORY_AUTOROUTED',
        String(msg.text).split('\n').filter(Boolean).length + ' lines', { updateId: msg.message_id });
      return this.deps.commands.run('history', this.deps, msg, msg.text);
    }

    // 🧠 the local layer: zero tokens (guarded: if the wiring is missing the bot still works)
    //    📨 v48: forwards are excluded from the local layer · «امبارح» (yesterday) in a re-sent message
    //    must be measured against the original's date, not today, and that decision belongs to the AI
    if (!msg.forward_date) {
      const intent = this.deps.brain ? this.deps.brain.try(msg.text) : null;
      if (intent) {
        if (intent.type === 'greeting') {
          this.deps.telegram.send(msg.chat.id, I18n.t('greetingReply', this.deps.lang.get()));
          this.deps.log.info('LOCAL_GREETING', String(msg.text).slice(0, 40), { updateId: msg.message_id });
          return;
        }
        if (intent.type === 'command') {
          this.deps.log.info('LOCAL_REPORT', '→ /' + intent.cmd, { updateId: msg.message_id });
          return this.deps.commands.run(intent.cmd, this.deps, msg, '');
        }
        if (intent.type === 'tx') {
          intent.transactions.forEach(t => {
            if (!t.rawText) t.rawText = msg.text;
            t.messageId = msg.message_id;
          });
          this.deps.log.info('LOCAL_QUICK', String(msg.text).slice(0, 40), { updateId: msg.message_id });
          return this.persistAndReply(msg, { transactions: intent.transactions });
        }
      }
    }

    // 🤖 one comprehensive AI call (with the original date if the message is a forward)
    const opts = msg.forward_date ? { forwardDate: forwardDateIso(msg) } : null;
    const result = this.deps.ai.processText(msg.text, msg.message_id, opts);
    if (result.isTransaction && result.transactions.length) return this.persistAndReply(msg, result);
    if (result.runwayUntil) {                    // ✈️ a runway sentence without a transaction
      const end = DateUtils.normalizeIso(result.runwayUntil);
      this.deps.runway.set(DateUtils.today(), end, 0);
      this.deps.telegram.send(msg.chat.id, '✈️ ' + I18n.t('runwaySet', this.deps.lang.get(), { end: DateUtils.shortDate(end) }));
      return;
    }
    // 🔗 v71: a pure hint message (no rows) may still carry hold_links - the link must
    //    be saved BEFORE the nod is sent, or it dies as «تمام، فهمت» (the 02:04 hint)
    const linkNote = this.absorbHoldLinks(msg, result);
    this.deps.telegram.send(msg.chat.id,
      (result.reply || I18n.t('fallbackReply', this.deps.lang.get())) +
      (linkNote ? '\n\n' + linkNote : ''), { parse_mode: 'HTML' });
    this.deps.log.info('AI_ANSWER', '', { updateId: msg.message_id, lang: this.deps.lang.get() });
  }

  handleVoice(msg) {
    // 🎙️ one call: transcription + extraction together
    const out = this.deps.ai.processVoice(msg.voice.file_id, msg.message_id);
    msg.text = out.transcript || '[voice]';
    if (out.result.isTransaction && out.result.transactions.length) return this.persistAndReply(msg, out.result);
    if (!out.transcript) throw new BotError('EMPTY_AUDIO', 'لم أستطع قراءة الصوت / Could not read the voice.');
    // 🔗 v71: a spoken hint may carry hold_links too
    const linkNote = this.absorbHoldLinks(msg, out.result);
    this.deps.telegram.send(msg.chat.id,
      (out.result.reply || I18n.t('fallbackReply', this.deps.lang.get())) +
      (linkNote ? '\n\n' + linkNote : ''));
  }

  handlePhoto(msg) {
    const fileId = msg.photo[msg.photo.length - 1].file_id;
    const result = this.deps.ai.extractReceipt(fileId, msg.caption, msg.message_id);
    if (result.transactions.length) return this.persistAndReply(msg, result);
    this.deps.telegram.send(msg.chat.id, result.reply || 'No clear amounts found 🤔');
  }

  // 📄 v48: a CSV file (exactly /export's output) goes back in as one batch ·
  //    every row takes the file's message id, so reply-to-edit and cancel work on the whole batch
  handleDocument(msg) {
    const doc = msg.document;
    const name = String(doc.file_name || '');
    const mime = String(doc.mime_type || '');
    if (!/\.csv$/i.test(name) && mime.indexOf('csv') === -1) {
      this.deps.log.info('DOC_SKIPPED', name + ' (' + mime + ')', { updateId: msg.message_id });
      return this.deps.telegram.send(msg.chat.id, I18n.t('unsupported', this.deps.lang.get()));
    }
    if (this.deps.txRepo.existsByMessageId(msg.message_id)) {
      this.deps.log.info('TX_DUP_SKIP', 'document ' + msg.message_id + ' متسجل قبل كده', { updateId: msg.message_id });
      return;
    }
    const blob = this.deps.telegram.downloadFile(doc.file_id);
    const text = String(blob.getDataAsString('UTF-8')).replace(/^\uFEFF/, '');
    const parsed = parseCsvTransactions(text);
    if (parsed.rows.length > CONFIG.IMPORT_CSV_MAX_ROWS)
      parsed.rows = parsed.rows.slice(0, CONFIG.IMPORT_CSV_MAX_ROWS);
    if (!parsed.rows.length)
      return this.deps.telegram.send(msg.chat.id, I18n.t('importNothing', this.deps.lang.get()));
    let note = I18n.t('csvSaved', this.deps.lang.get(), { n: parsed.rows.length }) +
               '\n' + I18n.t('importHint', this.deps.lang.get());
    if (parsed.skipped > 0) note = I18n.t('csvSkipped', this.deps.lang.get(), { n: parsed.skipped }) + '\n' + note;
    this.deps.log.info('CSV_IMPORT', parsed.rows.length + ' صف (' + parsed.skipped + ' متجاهل)',
      { updateId: msg.message_id, lang: this.deps.lang.get() });
    return this.persistAndReply(msg, { transactions: parsed.rows }, note);
  }
}

// 🗑️ is the reply a delete request? a strict condition so it never deletes by accident:
//    no digits + the first word is a delete word + short text (the rest is left to the AI)
//    ❌ v51: «deletion» is now a cancellation that returns the money and records both rows, not a physical removal
const DELETE_WORDS = ['امسح', 'امسحي', 'امسحها', 'احذف', 'احذفي', 'احذفها', 'الغي', 'الغها',
  'الغاء', 'إلغاء', 'اسحب', 'اسحبها', 'كان غلط', 'غلطان', 'متسجلش', 'متبصش', 'مكرر', 'متكرر',
  'delete', 'remove', 'cancel', 'void'];

// ♻️ v49.1: recording commands · a reply with one onto an old group = replace it, not add.
//    any other command (reports, reads, /import and /salary) works normally even as a reply
//    🅿️ v63: /preauth joined · editing an old hold by reply replaces it (capture/release stay
//    settlement commands and always work normally)
//    💳 v67 / 💰 v67: /card /invest /sell joined the same way (the purchase or the movement
//    itself is the recorder; /cardpay and /value are settlements and valuations, never recorders)
const TX_EDIT_CMDS = ['spend', 'aside', 'unaside', 'hold', 'unhold',
  'lent', 'borrowed', 'repaid', 'collected', 'lentold', 'borrowedold', 'preauth',
  'card', 'invest', 'sell'];

function isDeleteIntent(text) {
  const t = String(text || '')
    .trim().toLowerCase()
    .replace(/[!؟?\.،,:]/g, ' ')
    .replace(/\s+/g, ' ');
  if (!t || /[0-9٠-٩]/.test(t)) return false;   // contains a digit → this is a fix, not a delete
  // 📏 v51: the limit grew from 40 to 80 chars · the user's real delete sentence
  //    «امسح كل العملية سواء كانت ايداع ف مظروف او سحب منه او من خارجه» (58 chars)
  //    used to go to the AI, and the reply said «deleted» while nothing actually happened
  if (t.length > 80) return false;              // very long text → the AI interprets it
  const first = t.split(' ')[0];
  return DELETE_WORDS.indexOf(first) !== -1 || DELETE_WORDS.indexOf(t) !== -1;
}

// 👌 v68: is the reply an «it's fine» blessing? (the 12/9 log: a false «مكرر» card could
//    never be dismissed, it just came back with every /audit). STRICTER than the delete
//    check on purpose: the WHOLE text must BE the ack word - «عادي ده كان اكل» is a
//    correction, not a blessing, so the first-word match is never allowed here
const ACK_WORDS = ['عادي', 'عاديه', 'تمام', 'مظبوط', 'سليم', 'سليمه', 'كويس', 'صح',
  'مش مكرر', 'مش متكرر', 'متكررش', 'سيبها', 'سيبهالها', 'خليها', 'استمر',
  'ok', 'fine', 'normal', 'keep'];

function isAckIntent(text) {
  const t = String(text || '')
    .trim().toLowerCase()
    .replace(/[!؟?\.،,:]/g, ' ')
    .replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ');
  if (!t || /[0-9٠-٩]/.test(t)) return false;   // a digit → this is a fix, not a blessing
  if (t.length > 40) return false;              // long text → a correction, never a blessing
  return ACK_WORDS.indexOf(t) !== -1;           // the whole text must be the word itself
}

// ═══ 🧠 v51: learning from corrections (design plan §5.4) ═══
// instead of correcting the same mistake every month, the correction becomes a small personal rule:
// • category: fix a word's category once (same amount) → the word becomes a local rule
// • names: fix a name's spelling (with the correct name known in the book) → an alias unifies the spelling
// rules live in Script Properties, not in a model: /hints shows them and you can clear them
function learnFromCorrection(originals, fresh) {
  try {
    const olds = (originals || []).map(function (o) { return o && o.tx ? o.tx : o; });
    const news = fresh || [];
    if (olds.length !== 1 || news.length !== 1) return '';   // 1:1 rules only, the unambiguous ones
    const a = olds[0], b = news[0];

    // 🗂️ category rule: same kind and same amount, only the category changed
    if (a.kind === 'expense' && b.kind === 'expense' &&
        Math.abs(a.amount - b.amount) < 0.01 && a.category !== b.category &&
        isKnownCategory(b.category)) {
      const word = correctionTriggerWord(a, b);
      if (word) {
        saveCategoryHint(word, b.category);
        return '🧠 ' + I18n.t('learnedCat', 'ar', { word: word, cat: b.category });
      }
    }

    // 👤 name rule: same debt/hold kind and same amount, only the name changed,
    //    the new name is known in the book and the old one is unknown → the old spelling unifies to the new
    const personKind = /^(loan_in|loan_out|repay_in|repay_out|hold_in|hold_out|loan_in_off|loan_out_off)$/.test(a.kind);
    if (personKind && a.kind === b.kind &&
        Math.abs(a.amount - b.amount) < 0.01 && a.category !== b.category) {
      const book = (typeof AppContext !== 'undefined' && AppContext.finance()) ?
        AppContext.finance().debtBook() : { owed: {}, due: {} };
      const known = {};
      Object.keys(book.owed).concat(Object.keys(book.due)).forEach(function (p) { known[p] = true; });
      // the old is fully unknown (not in the book nor the name dictionary) and the new is known → alias
      if (known[b.category] && !known[a.category] &&
          canonicalPerson(a.category) === a.category &&
          savePersonAlias(a.category, b.category))
        return '🧠 ' + I18n.t('learnedName', 'ar', { from: a.category, to: b.category });
    }
  } catch (e) { /* learning is best-effort: any error never blocks the edit */ }
  return '';
}

// 🔎 the word that caused the wrong category: from the original text, without verbs, units and prepositions
//    and category names · a single clear word only → that is what becomes a saved rule
function correctionTriggerWord(oldTx, newTx) {
  const skip = {};
  (CONFIG.INTENTS.SPEND_VERBS || []).concat(CONFIG.INTENTS.INCOME_VERBS || [],
    CONFIG.INTENTS.UNITS || [], CONFIG.INTENTS.PREPS || [])
    .forEach(function (w) { skip[String(w).trim().toLowerCase()] = true; });
  const notName = {};
  [oldTx.category, newTx.category, 'Other'].forEach(function (c) {
    notName[String(c).toLowerCase()] = true;
  });
  const tokens = String(oldTx.rawText || '')
    .split(/[^\p{L}\p{N}]+/u)
    .map(function (w) { return w.trim(); })
    .filter(function (w) {
      return w.length >= 3 && !/^\d+$/.test(w) &&
             !skip[w.toLowerCase()] && !notName[w.toLowerCase()];
    });
  return tokens.length === 1 ? tokens[0] : '';   // ambiguous → learn nothing wrong
}

// 📨 v48: the original date of a forwarded message (forward_date arrives in seconds)
function forwardDateIso(msg) {
  if (!msg || !msg.forward_date) return null;
  try {
    return Utilities.formatDate(new Date(msg.forward_date * 1000), DateUtils.tz, 'yyyy-MM-dd');
  } catch (e) { return null; }
}

// 📄 v48: CSV reading (exactly /export's output): Date,Amount,Currency,Type,Category,Note
//    quoting is respected (a note containing commas is stored between quotes), and broken rows are skipped
function parseCsvTransactions(text) {
  const lines = parseCsvLines(String(text || ''));
  if (!lines.length) return { rows: [], skipped: 0 };
  const header = lines[0].map(function (h) { return String(h).trim().toLowerCase(); });
  const iDate = header.indexOf('date'), iAmount = header.indexOf('amount');
  if (iDate === -1 || iAmount === -1) return { rows: [], skipped: Math.max(0, lines.length - 1) };
  const iCur = header.indexOf('currency'), iType = header.indexOf('type'),
        iCat = header.indexOf('category'), iNote = header.indexOf('note');
  const rows = [];
  let skipped = 0;
  for (let li = 1; li < lines.length; li++) {
    const c = lines[li];
    if (c.length === 1 && !String(c[0]).trim()) continue;      // empty line
    const date = DateUtils.normalizeIso(String(c[iDate] || ''));
    const amount = Number(String(c[iAmount] || '').replace(',', '.'));
    if (!isFinite(amount) || amount <= 0) { skipped++; continue; }
    rows.push(new Transaction({
      date: date, amount: amount,
      currency: (iCur !== -1 && String(c[iCur] || '').trim()) || 'EGP',
      kind: (iType !== -1 && String(c[iType] || '').trim()) || 'expense',
      category: (iCat !== -1 && String(c[iCat] || '').trim()) || 'Other',
      note: iNote !== -1 ? String(c[iNote] || '') : '',
      rawText: 'csv import'
    }));
  }
  return { rows: rows, skipped: skipped };
}

// 🔬 CSV line splitting: a small state machine that respects "quoted text"
function parseCsvLines(text) {
  const lines = [];
  let cur = [], field = '', inQ = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQ) {
      if (ch === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }   // "" inside quotes = "
        else inQ = false;
      } else field += ch;
    } else if (ch === '"') inQ = true;
    else if (ch === ',') { cur.push(field); field = ''; }
    else if (ch === '\n') { cur.push(field); field = ''; lines.push(cur); cur = []; }
    else if (ch === '\r') { /* windows line ending, ignored */ }
    else field += ch;
  }
  if (field !== '' || cur.length) { cur.push(field); lines.push(cur); }
  return lines;
}
