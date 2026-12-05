// ═══════════════ توجيه الرسايل ═══════════════
// الطبقة: Routing · أزرار/أوامر/نص/صوت/صورة + محرك التعديل والمسح بالريبلاي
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
    // ✅ العلامة بعد نجاح المعالجة، لو المعالجة وقعت الرسالة بترجع تتسحب تاني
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
      // ♻️ v49.1: أمر تسجيل مترود بيه على مجموعة قديمة = تعديلها مش إضافة جديدة
      if (this.isCommandEditReply(msg)) return this.handleCommandEditReply(msg);
      return this.runCommand(msg);
    }

    if (msg.text) return this.routeText(msg);
    if (msg.voice) return this.handleVoice(msg);
    if (msg.photo) return this.handlePhoto(msg);
    if (msg.document) return this.handleDocument(msg);
    this.deps.telegram.send(msg.chat.id, I18n.t('unsupported', lang));
  }

  // ⌘ v48: الأمر ممكن يجي وراه أسطر (زي /import وسطوره) ·
  //    أول سطر هو الأمر والباقي args كاملة بأسطرها من غير أي كسر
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

  // 🔄 إعادة معالجة من طابور المحاولات، بدون فحص تكرار
  processRetry(msg) {
    const button = this.deps.buttons.match(msg.text);
    if (button) return this.deps.commands.run(button, this.deps, msg, '');
    if (msg.text && msg.text[0] === '/') {
      // ♻️ v49.1: أمر تسجيل مترود على مجموعة قديمة = تعديلها، حتى من الطابور
      if (this.isCommandEditReply(msg)) return this.handleCommandEditReply(msg);
      return this.runCommand(msg);
    }
    if (msg.text) return this.routeText(msg);   // ♻️ التعديل بالريبلاي شغال من الطابور كمان
    if (msg.voice) return this.handleVoice(msg);
    if (msg.photo) return this.handlePhoto(msg);
    if (msg.document) return this.handleDocument(msg);   // 📄 ملفات CSV من الطابور كمان
  }

  // ♻️ مسار النص: ريبلاي على رسالة متسجلة عندك = تعديل/مسح، مش إضافة جديدة
  routeText(msg) {
    if (msg.reply_to_message &&
        this.deps.txRepo.findByMessageId(msg.reply_to_message.message_id).length)
      return this.handleEditReply(msg);
    return this.handleText(msg);
  }

  // ♻️♻️ التعديل بالريبلاي: Reply على رسالتك القديمة واكتب التصحيح:
  //    «كشف امي كان ب 600 مش 200» → الحركات القديمة تتشال والصح يتسجل مكانها،
  //    وريبلاي بـ «امسح» → الحركة تتشال خلاص والفلوس ترجع في كل الحسابات فوراً.
  //    الرسالة الأصلية (رقمها) تفضل هي مرجع المجموعة، فتنفع تعمل ريبلاي تاني وتعدل تاني.
  handleEditReply(msg) {
    const rootMid = msg.reply_to_message.message_id;
    const originals = this.deps.txRepo.findByMessageId(rootMid);
    if (!originals.length) return false;      // الرسالة دي مش مصدر حركات → مسار عادي
    const lang = this.deps.lang.get();

    this.deps.log.info('MSG_EDIT',
      String(msg.text).slice(0, 60) + ' ⇐ ' + originals.length + ' صفوف',
      { updateId: msg.message_id, lang: lang });

    // 🗑️ v51: «امسح» بالريبلاي = إلغاء مش مسح · الأصل يفضل وصف إلغاء بيتسجل
    if (isDeleteIntent(msg.text)) return this.applyVoidReply(msg, originals);

    // 🧠 تصحيح بصيغة سريعة («600 دوا»)، صفر توكنز
    const intent = this.deps.brain ? this.deps.brain.try(msg.text) : null;
    if (intent && intent.type === 'tx' && intent.transactions.length) {
      const refDate = originals[originals.length - 1].tx.date;   // نحافظ على تاريخ الأصل
      intent.transactions.forEach(t => {
        t.date = refDate;
        t.messageId = rootMid;
        if (!t.rawText) t.rawText = this.editRawText(originals, msg);
      });
      this.deps.log.info('EDIT_LOCAL', String(msg.text).slice(0, 40), { updateId: msg.message_id });
      return this.applyEdit(msg, { transactions: intent.transactions }, originals);
    }

    // 🤖 تصحيح حر: AI بسياق الأصل كامل ببيحسب المجموعة الجديدة كاملة
    const result = this.deps.ai.processCorrection(
      msg.text,
      originals[0].tx.rawText || String(msg.reply_to_message.text || ''),
      originals.map(o => o.tx), msg.message_id);
    if (result.transactions.length) return this.applyEdit(msg, result, originals);
    // 🗑️ v51: طلب مسح بصيغة حرة طويلة الـ AI فهمها → نفس محرك الإلغاء
    if (result.delete) return this.applyVoidReply(msg, originals);

    // ⚠️ مفهوش تعديل واضح، القديم زي ما هو بالظبط (مفيش أي حاجة اتشالت)
    const note = result.reply ? String(result.reply).slice(0, 300) : I18n.t('editUnclear', lang);
    this.deps.telegram.send(msg.chat.id, '🤔 ' + TextUtils.esc(note), { parse_mode: 'HTML' });
    return true;
  }

  editRawText(originals, msg) {
    const base = (originals[0] && originals[0].tx.rawText) ||
                 String(msg.reply_to_message.text || '');
    return String(base).slice(0, 200) + ' | تصحيح: ' + String(msg.text).slice(0, 120);
  }

  // ♻️ v49.1: هل ده أمر تسجيل مترود على رسالة مجموعة مسجلة؟
  //    أوامر التقارير والقراية بتشتغل عادي حتى لو مترود بيها
  isCommandEditReply(msg) {
    if (!msg.reply_to_message) return false;
    const p = this.parseCommandText(String(msg.text || ''));
    if (TX_EDIT_CMDS.indexOf(p.cmd) === -1) return false;
    return this.deps.txRepo.findByMessageId(msg.reply_to_message.message_id).length > 0;
  }

  // ♻️ v49.1: أمر تسجيل بالريبلاي على مجموعة قديمة = استبدالها مش إضافة عليها
  //    «/spend موبايل 1000» ريبلاي على «/spend موبايل 300»: القديم كله يتشال
  //    (بما فيه صف فك التخصيص) فالمظروف يرجع رصيده، والجديد يتسجل بربط صح
  handleCommandEditReply(msg) {
    const rootMid = msg.reply_to_message.message_id;
    const originals = this.deps.txRepo.findByMessageId(rootMid);
    if (!originals.length) return false;
    const lang = this.deps.lang.get();
    const p = this.parseCommandText(String(msg.text || ''));
    const built = buildTxCommand(this.deps, msg, p.args, p.cmd);
    if (!built) return this.runCommand(msg);          // أمر مش من أوامر التسجيل → مساره العادي
    if (built.usage) return this.deps.telegram.send(msg.chat.id, built.usage, { parse_mode: 'HTML' });
    if (built.error) return this.deps.telegram.send(msg.chat.id, built.error, { parse_mode: 'HTML' });

    this.deps.log.info('MSG_EDIT',
      p.cmd + ' ⇐ ' + originals.length + ' صفوف', { updateId: msg.message_id, lang: lang });

    // 💬 من غير تاريخ صريح في التصحيح → تاريخ الأصل محفوظ (زي التعديل النصي بالظبط)
    if (!/\d{4}-\d{1,2}-\d{1,2}/.test(String(p.args || ''))) {
      const refDate = originals[originals.length - 1].tx.date;
      built.transactions.forEach(function (t) { t.date = refDate; });
    }
    return this.applyEdit(msg, { transactions: built.transactions }, originals);
  }

  // 💰 v49.1: وراثة ربط المظروف في التصحيح السريع · الأصل مصروف من مخصص
  //    (source=earmark:X) والتصحيح الجديد مصروف من غير مصدر ولسه في نفس
  //    الغرض/التصنيف → نكمل من نفس المظروف، بدل ما المصروف ينزل على العداد
  //    والمظروف يفضل محجوز (خصم مرتين، حادثة الموبايل القديمة)
  inheritEarmarkSource(originals, transactions) {
    try {
      const linked = (originals || []).filter(function (o) {
        return o.tx && o.tx.kind === 'expense' &&
               String(o.tx.source || '').indexOf('earmark:') === 0;
      });
      if (linked.length !== 1) return;                 // مفيش ربط واحد واضح في الأصل
      const purpose = String(linked[0].tx.source.slice(8));
      const fresh = (transactions || []).filter(function (t) {
        return t.kind === 'expense' && !t.source;
      });
      if (fresh.length !== 1) return;                  // التصحيح مش واضح → سيبه زي ما هو
      const t = fresh[0];
      const same = String(t.note || '').trim() === purpose ||
                   t.category === purposeCategory(purpose);
      if (same) t.source = 'earmark:' + purpose;
    } catch (e) { /* وراثة استرشادية: أي غلطة مش بتوقف التعديل */ }
  }

  applyEdit(msg, result, originals) {
    const rootMid = msg.reply_to_message.message_id;
    const lang = this.deps.lang.get();
    result.transactions.forEach(t => {
      t.messageId = rootMid;                       // 💬 الأصل يفضل مرجع المجموعة
      if (!t.rawText) t.rawText = this.editRawText(originals, msg);
    });

    // 🔁 إعادة محاولة من الطابور؟ القديم الحالي هو نتيجة التعديل السابق:
    //    بنشيله وبنحط الجديد → نفس النتيجة مهما اتكرر (idempotent)
    // 🧹 v51: صفوف الإلغاء القديمة على المجموعة دي بتتشال معاه · التعديل بيحيي
    //    المجموعة من أول وجديد، فإلغاء قديم يفضل واقف هيبطل الجديد بالغلط
    this.deps.txRepo.deleteRows(
      this.deps.txRepo.findByMessageId(rootMid)
        .concat(this.deps.txRepo.findVoidRows(rootMid)));

    // 💰 v49.1: تصحيح سريع لمجموعة مربوطة بمظروف والتصحيح من غير مصدر →
    //    وراثة ربط المظروف قبل الربط، فالخصم يفضل مرة واحدة
    this.inheritEarmarkSource(originals, result.transactions);

    // 💰 v49: إعادة ربط المخصص · مسح القديم رجّع رصيد المظروف، فالصحيح
    //    الجديد لازم يطلع من المظروف تاني (صف earmark_out جديد بقدره)
    const linked = this.deps.finance.linkEarmarks(result.transactions);
    linked.rows.concat(linked.extra).forEach(t => this.deps.txRepo.add(t));

    // 🧠 v51: التعلم من التصحيح (خطة التصميم §5.4) · كلمة اتصحح تصنيفها
    //    أو اسم اتصحف → قاعدة شخصية تتحفظ وتشتغل محلياً من دلوقتي (/hints)
    const learned = learnFromCorrection(originals, result.transactions);

    let text = '♻️ <b>' + I18n.t('editDone', lang, { n: linked.rows.length + linked.extra.length }) + '</b>:\n' +
      linked.rows.concat(linked.extra).map(t => t.displayLine(lang)).join('\n');
    // 💰 v49.1: تحذير نقص المظروف باين في رد التعديل كمان (زي التسجيل الجديد)
    if (linked.warning) text += '\n' + linked.warning;
    if (learned) text += '\n' + learned;
    const rw = this.deps.finance.runwayLine();
    if (rw) text += '\n\n' + rw;
    this.deps.telegram.send(msg.chat.id, text, { parse_mode: 'HTML' });
    this.deps.log.info('TX_EDIT',
      linked.rows.concat(linked.extra).map(t => t.category + '=' + t.amount).join(', '),
      { updateId: rootMid, lang: lang });
    this.deps.backup.markDirty();
    this.refreshRunwayAmount();
    return true;
  }

  // ❌ v51: «امسح» بقى إلغاء مش مسح · الأصل بيفضل في الشيت وصفوف إلغاء
  //    بتتسجل بقدره (الفعل + إلغاؤه للمراجعة)، والفلوس بترجع في كل الحسابات:
  //    خصم ملغي بيرجع للمتبقي، وإيداع ملغي بيتشال من القبض، ومظروف ملغي بيرجع رصيده
  applyVoidReply(msg, originals) {
    const lang = this.deps.lang.get();
    const rootMid = msg.reply_to_message.message_id;

    // 🔒 ملغاية خلاص؟ طمأنة من غير أي صفوف جديدة (امسح تاني/إعادة محاولة)
    if (this.deps.txRepo.isVoided(rootMid)) {
      this.deps.telegram.send(msg.chat.id, I18n.t('voidAlready', lang), { parse_mode: 'HTML' });
      return true;
    }

    this.deps.txRepo.voidGroup(originals, rootMid, msg.message_id);

    let text = I18n.t('voidTitle', lang) + '\n' +
      originals.map(o => o.tx.displayLine(lang)).join('\n') + '\n' +
      I18n.t('voidNote', lang);
    const rw = this.deps.finance.runwayLine();
    if (rw) text += '\n\n' + rw;
    this.deps.telegram.send(msg.chat.id, text, { parse_mode: 'HTML' });
    this.deps.log.info('TX_VOID',
      originals.length + ' صف اتلغى (الأصل + صف الإلغاء في الشيت)',
      { updateId: rootMid, lang: lang });
    this.deps.backup.markDirty();
    this.refreshRunwayAmount();
    return true;
  }

  // 💵 عمود Amount في شيت الـ Runway = القبض الفعلي بعد كل تغيير
  refreshRunwayAmount() {
    try { this.deps.runway.refreshAmount(this.deps.txRepo); } catch (e) {}
  }

  // 🛡️ هل الرسالة دي هتروح للـ AI؟ (صوت/صورة/نص العقل المحلي مش فاهمه)
  //    محرك السحب بيسأل قبل المعالجة عشان يحجز الرسالة في طابور المحاولات
  //    قبل النداء، فلو التنفيذ اتقتل عند حد الـ ٦ دقايق ماتضيعش
  needsSlowAi(update) {
    const msg = update && update.message;
    if (!msg) return false;
    if (String(msg.chat.id) !== String(this.deps.chatId)) return false;
    if (msg.voice || msg.photo) return true;              // 🎙️📸 دايماً AI
    if (msg.document) return true;                        // 📄 ملف CSV: فيه تنزيل ومعالجة
    if (!msg.text) return false;
    if (msg.text[0] === '/') {
      // 📥 v48: الاستيراد فيه نداء AI · لازم يحجز في الطابور قبل ما يبدأ
      // 📜 v52.1: /history كمان (كان مستثنى بالغلط: لو النداء وقع، اللزقة كلها كانت بتضيع)
      return /^\/(import|history)(\s|@|$)/i.test(msg.text.trim());
    }
    if (this.deps.buttons.match(msg.text)) return false;
    // 📨 v48: الفوروارد عمره ما يمشي محلي · التواريخ النسبية بتتقاس على تاريخ الأصل
    if (msg.forward_date) return true;
    // 📜 v52.1: لزقة هيستوري من غير أمر → السطور الحرة رايحة لنداء AI واحد
    if (looksLikeHistoryPaste(msg.text)) return true;
    const intent = this.deps.brain ? this.deps.brain.try(msg.text) : null;
    return !intent;                                        // مش محلولة محلياً → AI
  }

  // 💾 مزامنة الدرايف مرة واحدة في آخر الدورة
  flushBackup() {
    try { this.deps.backup.flushIfDirty(); }
    catch (e) { this.deps.log.warn('BACKUP', 'flush failed: ' + e); }
  }

  // 💬 v48: ملاحظة إضافية بعد نص الحفظ (تلميح الاستيراد مثلاً)
  persistAndReply(msg, result, extraNote) {
    const mid = msg.message_id;
    result.transactions.forEach(t => { t.messageId = mid; });   // 🔁 نفس معرف الرسالة على كل الصفوف

    // 🔒 نفس الرسالة متتسجلش مرتين أبداً، مهما حصل إعادة محاولة من الطابور
    if (this.deps.txRepo.existsByMessageId(mid)) {
      this.deps.log.info('TX_DUP_SKIP', 'message ' + mid + ' متسجلة قبل كده، اتجاهلت عشان ميتكررش', { updateId: mid });
      this.deps.telegram.send(msg.chat.id, '✅ ' + I18n.t('dupSkipped', this.deps.lang.get()));
      return;
    }

    let text = this.deps.finance.save(result.transactions);
    if (result.runwayUntil) {                    // ✈️ عداد جاي مع معاملة دخل
      const end = DateUtils.normalizeIso(result.runwayUntil);
      const start = result.transactions.length ? result.transactions[0].date : DateUtils.today();
      this.deps.runway.set(start, end,
        result.transactions.filter(t => t.kind === 'income').reduce((s, t) => s + t.amount, 0));
      text += '\n\n✈️ ' + I18n.t('runwaySet', this.deps.lang.get(), { end: DateUtils.shortDate(end) });
    }
    if (extraNote) text += '\n\n' + extraNote;
    // ✨ v51: رد الحفظ منسق HTML (المبالغ عريضة وسطر العداد واضح)
    this.deps.telegram.send(msg.chat.id, text, { parse_mode: 'HTML' });
    this.deps.log.info('TX_SAVED',
      result.transactions.map(t => t.category + '=' + t.amount).join(', '),
      { updateId: msg.message_id, lang: this.deps.lang.get() });
    this.deps.backup.markDirty();
    this.refreshRunwayAmount();   // 💵 القبض الفعلي يتكتب في شيت الـ Runway مع كل حفظ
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

    // 🧠 الطبقة المحلية: صفر توكنز (بحماية: لو التوصيلة ناقصة البوت شغال عادي)
    //    📨 v48: الفوروارد مستثنى من الطبقة المحلية · «امبارح» في رسالة معادة إرسالها
    //    لازم تتقاس على تاريخ الأصل مش النهارده، وده قرار الـ AI هو اللي بياخده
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

    // 🤖 نداء AI واحد شامل (مع تاريخ الأصل لو الرسالة فوروارد)
    const opts = msg.forward_date ? { forwardDate: forwardDateIso(msg) } : null;
    const result = this.deps.ai.processText(msg.text, msg.message_id, opts);
    if (result.isTransaction && result.transactions.length) return this.persistAndReply(msg, result);
    if (result.runwayUntil) {                    // ✈️ جملة عداد من غير معاملة
      const end = DateUtils.normalizeIso(result.runwayUntil);
      this.deps.runway.set(DateUtils.today(), end, 0);
      this.deps.telegram.send(msg.chat.id, '✈️ ' + I18n.t('runwaySet', this.deps.lang.get(), { end: DateUtils.shortDate(end) }));
      return;
    }
    this.deps.telegram.send(msg.chat.id, result.reply || I18n.t('fallbackReply', this.deps.lang.get()));
    this.deps.log.info('AI_ANSWER', '', { updateId: msg.message_id, lang: this.deps.lang.get() });
  }

  handleVoice(msg) {
    // 🎙️ نداء واحد: تفريغ + استخراج مع بعض
    const out = this.deps.ai.processVoice(msg.voice.file_id, msg.message_id);
    msg.text = out.transcript || '[voice]';
    if (out.result.isTransaction && out.result.transactions.length) return this.persistAndReply(msg, out.result);
    if (!out.transcript) throw new BotError('EMPTY_AUDIO', 'لم أستطع قراءة الصوت / Could not read the voice.');
    this.deps.telegram.send(msg.chat.id, out.result.reply || I18n.t('fallbackReply', this.deps.lang.get()));
  }

  handlePhoto(msg) {
    const fileId = msg.photo[msg.photo.length - 1].file_id;
    const result = this.deps.ai.extractReceipt(fileId, msg.caption, msg.message_id);
    if (result.transactions.length) return this.persistAndReply(msg, result);
    this.deps.telegram.send(msg.chat.id, result.reply || 'No clear amounts found 🤔');
  }

  // 📄 v48: ملف CSV (نفس مخرج /export بالظبط) بيرجع يدخل كله دفعة واحدة ·
  //    كل الصفوف بتاخد رقم رسالة الملف، فالتعديل والمسح بالريبلاي بيشتغلوا على الدفعة كلها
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

// 🗑️ هل الريبلاي طلب مسح؟ شرط صارم عشان مايمسحش بالغلط:
//    من غير أي أرقام + أول كلمة من كلمات المسح + كلام قصير (الباقي سيبه للـ AI)
//    ❌ v51: «المسح» بقى إلغاء بيرجع الفلوس ويسجل الحركتين، مش تشليح فيزيائي
const DELETE_WORDS = ['امسح', 'امسحي', 'امسحها', 'احذف', 'احذفي', 'احذفها', 'الغي', 'الغها',
  'الغاء', 'إلغاء', 'اسحب', 'اسحبها', 'كان غلط', 'غلطان', 'متسجلش', 'متبصش', 'مكرر', 'متكرر',
  'delete', 'remove', 'cancel', 'void'];

// ♻️ v49.1: أوامر التسجيل · الريبلاي بيها على مجموعة قديمة = استبدالها مش إضافة.
//    أي أمر تاني (تقارير، قراية، /import و /salary) بيشتغل عادي حتى لو مترود بيه
const TX_EDIT_CMDS = ['spend', 'aside', 'unaside', 'hold', 'unhold',
  'lent', 'borrowed', 'repaid', 'collected', 'lentold', 'borrowedold'];

function isDeleteIntent(text) {
  const t = String(text || '')
    .trim().toLowerCase()
    .replace(/[!؟?\.،,:]/g, ' ')
    .replace(/\s+/g, ' ');
  if (!t || /[0-9٠-٩]/.test(t)) return false;   // فيه رقم → ده تصحيح مش مسح
  // 📏 v51: الحد اتوسع من 40 لـ 80 حرف · جملة المسح الحقيقية للمستخدم
  //    «امسح كل العملية سواء كانت ايداع ف مظروف او سحب منه او من خارجه» (58 حرف)
  //    كانت بتروح للـ AI والرد بيقول «تم مسح» من غير أي حاجة تحصل فعلاً
  if (t.length > 80) return false;              // كلام طويل جداً → يروح للـ AI يفهمه
  const first = t.split(' ')[0];
  return DELETE_WORDS.indexOf(first) !== -1 || DELETE_WORDS.indexOf(t) !== -1;
}

// ═══ 🧠 v51: التعلم من التصحيح (خطة التصميم §5.4) ═══
// بدل ما تصحح نفس الغلط كل شهر، التصحيح بيتحول لقاعدة شخصية صغيرة:
// • تصنيف: صحّح تصنيف كلمة مرة (نفس المبلغ) → الكلمة تبقى قاعدة محلية
// • أسماء: صحّح تهجئة اسم (والاسم الصح معروف في الدفتر) → alias يوحّد التهجئة
// القواعد في Script Properties مش في موديل: /hints بيرضها لك وتقدر تمسحها
function learnFromCorrection(originals, fresh) {
  try {
    const olds = (originals || []).map(function (o) { return o && o.tx ? o.tx : o; });
    const news = fresh || [];
    if (olds.length !== 1 || news.length !== 1) return '';   // قاعدة 1:1 بس، الواضح فقط
    const a = olds[0], b = news[0];

    // 🗂️ قاعدة تصنيف: نفس النوع ونفس المبلغ، التصنيف بس اللي اتغير
    if (a.kind === 'expense' && b.kind === 'expense' &&
        Math.abs(a.amount - b.amount) < 0.01 && a.category !== b.category &&
        isKnownCategory(b.category)) {
      const word = correctionTriggerWord(a, b);
      if (word) {
        saveCategoryHint(word, b.category);
        return '🧠 ' + I18n.t('learnedCat', 'ar', { word: word, cat: b.category });
      }
    }

    // 👤 قاعدة اسم: نفس نوع الدين/الأمانة ونفس المبلغ، الاسم بس اللي اتغير،
    //    والاسم الجديد معروف في الدفتر والقديم مجهول → التهجئة القديمة توحّد للجديد
    const personKind = /^(loan_in|loan_out|repay_in|repay_out|hold_in|hold_out|loan_in_off|loan_out_off)$/.test(a.kind);
    if (personKind && a.kind === b.kind &&
        Math.abs(a.amount - b.amount) < 0.01 && a.category !== b.category) {
      const book = (typeof AppContext !== 'undefined' && AppContext.finance()) ?
        AppContext.finance().debtBook() : { owed: {}, due: {} };
      const known = {};
      Object.keys(book.owed).concat(Object.keys(book.due)).forEach(function (p) { known[p] = true; });
      // القديم مجهول تماماً (مش في الدفتر ولا في قاموس الأسماء) والجديد معروف → alias
      if (known[b.category] && !known[a.category] &&
          canonicalPerson(a.category) === a.category &&
          savePersonAlias(a.category, b.category))
        return '🧠 ' + I18n.t('learnedName', 'ar', { from: a.category, to: b.category });
    }
  } catch (e) { /* التعلم استرشادي: أي غلطة مش بتوقف التعديل */ }
  return '';
}

// 🔎 الكلمة اللي سببت التصنيف الغلط: من نص الأصل، من غير أفعال ووحدات وحروف
//    وأسماء التصنيفات · لو كلمة واحدة واضحة بس → هي دي اللي تتحفظ قاعدة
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
  return tokens.length === 1 ? tokens[0] : '';   // مش واضحة → مايتعلمش حاجة غلط
}

// 📨 v48: تاريخ رسالة الفوروارد الأصلي (forward_date بيجي بالثواني)
function forwardDateIso(msg) {
  if (!msg || !msg.forward_date) return null;
  try {
    return Utilities.formatDate(new Date(msg.forward_date * 1000), DateUtils.tz, 'yyyy-MM-dd');
  } catch (e) { return null; }
}

// 📄 v48: قراية CSV (نفس مخرج /export): Date,Amount,Currency,Type,Category,Note
//    التنصيص محترم (الملاحظة اللي فيها فواصل متسجلة بين علامتي تنصيص)، والصفوف الناقصة بتتخطى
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
    if (c.length === 1 && !String(c[0]).trim()) continue;      // سطر فاضي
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

// 🔬 تفكيك أسطر CSV: آلة حالة صغيرة بتحترم "النص المقتبس"
function parseCsvLines(text) {
  const lines = [];
  let cur = [], field = '', inQ = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQ) {
      if (ch === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }   // "" داخل التنصيص = "
        else inQ = false;
      } else field += ch;
    } else if (ch === '"') inQ = true;
    else if (ch === ',') { cur.push(field); field = ''; }
    else if (ch === '\n') { cur.push(field); field = ''; lines.push(cur); cur = []; }
    else if (ch === '\r') { /* نهاية سطر ويندوز بتتجاهل */ }
    else field += ch;
  }
  if (field !== '' || cur.length) { cur.push(field); lines.push(cur); }
  return lines;
}

