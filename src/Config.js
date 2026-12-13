// ═══════════════ Configuration ═══════════════
// Layer: Config · runtime constants: tabs, categories, the local brain, transaction kinds, polling and retries
const CONFIG = {
  VERSION: 70,
  BASE_CURRENCY: 'EGP',   // 💱 the base currency of the runway, the plan and the reports · the rest are separate ledgers
  MODEL: 'gemini-3.8-flash',
  SHEETS: {
    TX: 'Transactions', CATEGORIES: 'Categories', BUDGETS: 'Budgets',
    LOG: 'Log', PROMPTS: 'Prompts', DASHBOARD: 'Dashboard',
    RETRY: 'RetryQueue', RUNWAY: 'Runway', SNAPSHOTS: 'Snapshots',
    INSTALLMENTS: 'Installments', ARCHIVE: 'Archive', INVESTVALS: 'Investments',
  },
  // 🗄️ v67: the annual archive · the sealed years leave the live Transactions tab (the
  //    daily reads stay fast) and live on in their own append-only tab, same headers
  //    plus the archival stamp, inside the same file the snapshots copy every day
  ARCHIVE_HEADERS: ['Date', 'Amount', 'Currency', 'Type', 'Category', 'Note',
                    'Original Message', 'Message ID', 'Created At', 'Source', 'Void Ref',
                    'Archived At'],
  // 🗄️ v67: the archive knobs · MIN_KEEP_DAYS = the freshest a cutoff may be, so a
  //    slip can never seal yesterday; the default cutoff is January 1 of this year
  ARCHIVE: {
    MIN_KEEP_DAYS: 30
  },
  RUNWAY_HEADERS: ['Status', 'Start', 'End', 'Amount', 'Updated At'],
  // 📅 v66: the monthly commitments · an append-only event log (add/close), the fold takes
  //    the latest add per name · payments themselves are plain expenses, the tab holds the
  //    schedule only · the tab self-creates on first use, like Snapshots (no migration)
  INSTALLMENT_HEADERS: ['Date', 'Action', 'Name', 'Monthly', 'Months', 'Due Day', 'Note', 'Message ID'],
  // 📈 v69: the investment valuations · append-only (the latest per asset wins the fold),
  //    the cash movements themselves are invest/divest rows in Transactions
  INVESTVAL_HEADERS: ['Date', 'Asset', 'Value', 'Note', 'Message ID'],
  // 📅 v66: the commitments knobs · DUE_SOON_DAYS = the bell threshold on the board and digest
  INSTALLMENTS: {
    DUE_SOON_DAYS: 5
  },
  // 🕯️ v61: the monthly seals · every /close appends a row, the audit trail stays forever
  //    (the same philosophy as the void ledger: history is written, never edited)
  SNAPSHOT_HEADERS: ['Month', 'Seal #', 'Closed At', 'Income', 'Spending',
                     'Debt Cash', 'Net', 'Saving %', 'Live Rows', 'Top Categories'],
  // 💰 v49: the funding-source column · '' = your own money (the counter) · 'earmark:<purpose>' = from an earmark · 'loan' = borrowed money
  //    spending borrowed money never enters the salary counter: that money was never income
  // ❌ v51: the cancellation-reference column · a «void» row carries the cancelled group's message id here,
  //    so the original stays in the sheet and the cancellation is recorded beside it (the act + its cancellation, for review)
  TX_HEADERS: ['Date', 'Amount', 'Currency', 'Type', 'Category', 'Note',
               'Original Message', 'Message ID', 'Created At', 'Source', 'Void Ref'],
  // ⏰ v49: a movement dated older than this many days (inside the cycle) = late logging → an immediate warning and a recompute
  LATE_LOG_DAYS: 2,
  LOG_HEADERS: ['Timestamp', 'Level', 'Event', 'Status', 'Update ID', 'Lang', 'Details', 'Raw'],
  LOG_MAX_ROWS: 2000,
  LOG_TRIM_TO: 1500,
  RETRY_HEADERS: ['Update ID', 'Message JSON', 'Attempts', 'First Try At', 'Next Try At'],

  // more detailed categories
  DEFAULT_CATEGORIES: [
    // expenses
    'Food', 'Groceries', 'Transport', 'Utilities', 'Home', 'Health',
    'Education', 'Outings', 'Entertainment', 'Clothes', 'Gifts', 'Personal', 'Other',
    // income
    'Salary', 'Free Money', 'Own Money'
  ],
  CATEGORY_AR_EN: {
    'طعام': 'Food', 'سوق': 'Groceries', 'مواصلات': 'Transport', 'فواتير': 'Utilities',
    'بيت': 'Home', 'صحة': 'Health', 'تعليم': 'Education', 'ترفيه': 'Outings',
    'ملابس': 'Clothes', 'هدايا': 'Gifts', 'شخصي': 'Personal', 'مرتب': 'Salary',
    'دخل إضافي': 'Free Money', 'غيره': 'Other'
  },
  // 🧑‍🤝‍🧑 family words: generic, not personal data.
  // friend names (private data) are never written here: they are read at runtime from
  // Script Properties (PERSON_ALIASES as {"name":"Canonical"})
  // see setPersonAliases() in Migrations.js and docs/USAGE.md.
  PERSON_MAP: {
    'امي': 'Mother', 'والدتي': 'Mother', 'ماما': 'Mother', 'اميا': 'Mother',
    'ابويا': 'Father', 'والدي': 'Father', 'بابا': 'Father', 'ابي': 'Father',
    'اخويا': 'Brother', 'اختي': 'Sister'
  },

  // 🧠 the local brain: confirmed cases that need no AI
  INTENTS: {
    GREETINGS: ['شكرا','شكرا ليكم','تسلم','متشكر','جزاك الله خيرا','تمام','اوكي','اوك','ماشي',
                'اهلا','اهلا وسهلا','ازيك','ازيكم','صباح الخير','مساء الخير','السلام عليكم','سلام',
                'hi','hello','hey','thanks','thank you','thx','ok','okay'],
    QUESTION_WORDS: ['كام', 'كم', 'قديش', 'قد ايه', 'وريني', 'عرض', 'هات', 'ملخص', 'تفاصيل',
                     'قولي', 'متي', 'امتي', 'فين', 'ليه',
                     'how much', 'show', 'summary', 'details', 'what did', 'when did'],
    TOPICS: [
      { cmd: 'today',  words: ['النهارده','اليوم','today'] },
      { cmd: 'month',  words: ['الشهر','شهري','month'] },
      { cmd: 'debts',  words: ['الديون','دين','سلف','اللي عليا','اللي ليا','debt','owe','owed'] },
      { cmd: 'top',    words: ['الاعلى','اكتر','top'] },
      { cmd: 'budget', words: ['الميزانية','budget'] },
      { cmd: 'last',   words: ['اخر','الاخير','last'] },
      { cmd: 'stats',  words: ['احصائيات','stats','statistics'] }
    ],
    QUICK_MAP: {
      'اكل':'Food','غدا':'Food','عشا':'Food','فطار':'Food','سناكس':'Food','لنش':'Food','فود':'Food',
      // 🎁 v48: treats and hospitality merged with gifts into one category (owner decision)
      'عزومة':'Gifts','عزمت':'Gifts','عزومات':'Gifts','عزومه':'Gifts','ضيافة':'Gifts','ضيافه':'Gifts','وليمة':'Gifts','وليمه':'Gifts',
      'قهوة':'Outings','شيشة':'Outings','خروجة':'Outings','خروجات':'Outings',
      'سوق':'Groceries','سوبرماركت':'Groceries','بقالة':'Groceries',
      'مواصلات':'Transport','ميكروباص':'Transport','اوبر':'Transport','كريم':'Transport',
      'تاكسي':'Transport','بنزين':'Transport','توصيل':'Transport',
      'كهربا':'Utilities','فاتورة':'Utilities','فواتير':'Utilities','نت':'Utilities','غاز':'Utilities',
      'سينما':'Entertainment','العاب':'Entertainment',
      'هدوم':'Clothes','لبس':'Clothes',
      'دوا':'Health','دكتور':'Health','عيادة':'Health',
      'دراسة':'Education','كتب':'Education','مدرسة':'Education','جامعة':'Education',
      'شخصي':'Personal','ايجار':'Home','اثاث':'Home',
      // 💰 v49: from the plan dictionary (table 15): a common earmark purpose → its correct category
      'موبايل':'Personal','موبايلي':'Personal','تليفون':'Personal','شنطة':'Personal','نظارة':'Personal',
      // 🅿️ v63: common pre-authorization purposes → their categories (a hotel hold captures into Home)
      'فندق':'Home','اوتيل':'Home','شقه':'Home',
      // 🗂️ v51: more of appendix A (design plan): common Egyptian words that used to go to the AI
      //    for no reason · now local, instant, zero tokens
      'هدية':'Gifts','هدايا':'Gifts','عيد':'Gifts','مولد':'Gifts',
      'فرابية':'Outings','قعدة':'Outings',
      'جزمة':'Clothes','مية':'Food','ميه':'Food','ماية':'Food',
      'تحاليل':'Health','استشارة':'Health','امتحان':'Education','حلاقة':'Personal',
      // 📜 v52: common WhatsApp-history words (design plan §5.1 + table 15)
      'صدقة':'Gifts','زكاة':'Gifts','خيرية':'Gifts','قسط':'Home','اشتراك':'Utilities',
      'food':'Food','coffee':'Outings','transport':'Transport','lunch':'Food'
    },
    SPEND_VERBS: ['صرفت', 'صرفت', 'دفعت', 'شريت', 'ولعت', 'وليت', 'خدت', 'اخدت',
                  'طلعت', 'نزلت',
                  'spent', 'paid', 'bought'],
    INCOME_VERBS: ['كسبت', 'حسنت', 'قبضت', 'حصلت', 'استلمت'],
    UNITS: ['ج', 'جنيه', 'جنيها', 'جنيها', 'egp', ' leverage', 'pounds'],
    PREPS: ['على', 'في', 'فل', 'عشان', 'ب', 'بال', 'وب', 'من', 'on', 'for', 'with', 'from']
  },

  KINDS: {
    income:       { sign: '+', icon: '🟢', strKey: 'kIncome',     cash: 1 },
    loan_in:      { sign: '+', icon: '🟠', strKey: 'kLoanIn',     cash: 1 },
    loan_in_off:  { sign: '',  icon: '🔶', strKey: 'kLoanInOff',  cash: 0 },
    repay_in:     { sign: '+', icon: '🔵', strKey: 'kRepayIn',    cash: 1 },
    expense:      { sign: '−', icon: '🔴', strKey: 'kExpense',    cash: -1 },
    repay_out:    { sign: '−', icon: '🟠', strKey: 'kRepayOut',   cash: -1 },
    loan_out:     { sign: '−', icon: '🔵', strKey: 'kLoanOut',    cash: -1 },
    loan_out_off: { sign: '',  icon: '🔷', strKey: 'kLoanOutOff', cash: 0 },
    // 🤝✋ v47: pocket money that is neither income, nor debt, nor spent from the counter
    hold_in:      { sign: '',  icon: '🤝', strKey: 'kHoldIn',     cash: 0 },
    hold_out:     { sign: '',  icon: '🤝', strKey: 'kHoldOut',    cash: 0 },
    earmark:      { sign: '',  icon: '✋', strKey: 'kEarmark',    cash: 0 },
    earmark_out:  { sign: '',  icon: '✋', strKey: 'kEarmarkOut', cash: 0 },
    // 🅿️ v63: the pre-authorization · a merchant's hold on my money (card deposit, hotel, gas
    //    station): available cash drops the moment the hold lands, spending happens only at capture
    preauth:      { sign: '',  icon: '🅿️', strKey: 'kPreauth',    cash: 0 },
    preauth_out:  { sign: '',  icon: '🅿️', strKey: 'kPreauthOut', cash: 0 },
    // 💳 v68: the credit card · a purchase on the card bill: the available cash drops the
    //    moment it lands (the same reserved pocket as preauths), nothing is spent until
    //    /cardpay settles the statement and the real expense lands in its category
    card:         { sign: '',  icon: '💳', strKey: 'kCard',       cash: 0 },
    card_out:     { sign: '',  icon: '💳', strKey: 'kCardOut',    cash: 0 },
    // 💵 v67: the cashback · the card program's money back: real cash in, never income
    //    (it never opens a runway and never inflates the salary received)
    cashback:     { sign: '+', icon: '💵', strKey: 'kCashback',   cash: 1 },
    // 💰 v67: investments · my own money leaving the pocket into an asset I still own
    //    (gold, a fund, a certificate): cash out like lending, never consumption (the burn
    //    rate stays honest), the sale (divest) brings the cash back the same way
    invest:       { sign: '−', icon: '💰', strKey: 'kInvest',     cash: -1 },
    divest:       { sign: '+', icon: '💰', strKey: 'kDivest',     cash: 1 },
    // ❌ v51: the cancellation row · a mirror of the original movement with its reference in the Void Ref column.
    //    never counted in any report or counter, but it keeps «امسح» reviewable:
    //    the money returns (deduction or deposit) without deleting any row from the sheet
    void:         { sign: '',  icon: '❌', strKey: 'kVoid',       cash: 0 }
  },
  DEBT_KINDS: ['loan_in', 'repay_out'],   // debt movements on me
  LOAN_KINDS: ['loan_out', 'repay_in'],   // lending movements for me
  HOLD_KINDS: ['hold_in', 'hold_out'],       // 🤝 holds: money with me that is not mine
  EARMARK_KINDS: ['earmark', 'earmark_out'], // ✋ earmarks: my money reserved for a purpose
  PREAUTH_KINDS: ['preauth', 'preauth_out'], // 🅿️ v63: a merchant's hold on my money
  CARD_KINDS: ['card', 'card_out'],           // 💳 v68: the credit-card bill pocket
  INVEST_KINDS: ['invest', 'divest'],        // 💰 v69: money moved into assets and back

  // 📋 v47 the spending plan: whenever a new runway opens from income, the receipt is split over these buckets
  //    the percentages change with /plan 55 5 10 15 15 (same order) and are saved in the RUNWAY_PLAN property
  RUNWAY_PLAN: [
    { key: 'basics',    label: 'أساسيات', pct: 55, cats: ['Food', 'Groceries', 'Utilities', 'Home', 'Other'] },
    { key: 'health',    label: 'صحة',     pct: 5,  cats: ['Health'] },
    { key: 'transport', label: 'مواصلات', pct: 10, cats: ['Transport'] },
    { key: 'personal',  label: 'شخصي',    pct: 15, cats: ['Personal', 'Clothes', 'Gifts', 'Education'] },
    { key: 'outings',   label: 'خروجات',  pct: 15, cats: ['Outings', 'Entertainment'] }
  ],

  // 🧮 v60: the hybrid budget · the owner's system (his 5/12 table): Zero-Based (every pound
  //    has a job) + Pay Yourself First (the protected 60% is allocated before living) +
  //    Envelopes (six independent budgets with an 80% line) + Debt Avalanche (costliest first).
  //    Editable with /budget 35 5 20 20 10 10 in THIS order · stored in the BUDGET_RATIOS property.
  //    cats are a total partition of the expense categories: needs are survival and obligations,
  //    luxury is lifestyle; debt reads repay_out, the three savings buckets read net earmarks.
  HYBRID: {
    BUCKETS: [
      { key: 'needs',     label: 'الاحتياجات والالتزامات', en: 'Needs & obligations', pct: 35, live: true,
        cats: ['Food', 'Groceries', 'Utilities', 'Home', 'Transport', 'Health', 'Education', 'Other'] },
      { key: 'luxury',    label: 'الرفاهية', en: 'Luxury', pct: 5, live: true,
        cats: ['Outings', 'Entertainment', 'Clothes', 'Gifts', 'Personal'] },
      { key: 'debt',      label: 'سداد الديون', en: 'Debt repayment', pct: 20, protect: true },
      { key: 'emergency', label: 'صندوق الطوارئ', en: 'Emergency fund', pct: 20, protect: true, save: true },
      { key: 'goals',     label: 'الأهداف قصيرة المدى', en: 'Short-term goals', pct: 10, protect: true, save: true },
      { key: 'wealth',    label: 'بناء الثروة', en: 'Wealth building', pct: 10, protect: true, save: true }
    ]
  },

  // 🧮 v50: the adaptive plan · every number here is editable from Script Properties
  //    via ADAPTIVE_<KEY> (ADAPTIVE_DEBT_PCT for example) with zero code changes
  //    (table 14 decisions of the design plan: payoff 25% with a floor, savings 5%)
  ADAPTIVE: {
    DEBT_PCT: 25,            // debt payoff: share of the salary (recommendation: 25%)
    DEBT_MIN_EGP: 500,       // the payoff floor per cycle
    SAVINGS_PCT: 5,          // the savings goal (default 5%)
    RESERVE_PCT: 15,         // reserve above the historical averages
    BASICS_FLOOR_PCT: 30,    // the basics floor: whatever the deficit, never below this
    HISTORY_CYCLES: 3,       // averages over the last N closed cycles
    NO_HIST_BASICS_PCT: 45,  // no history: basics 45%
    NO_HIST_HEALTH_PCT: 10,  // health 10%
    NO_HIST_TREATS_PCT: 7,   // treats and gifts 7%
    NO_HIST_OUTINGS_PCT: 8   // outings and personal 8%
  },

  // 🕌 v62: zakat al-mal · the nisab is 85 grams of gold, the due is a quarter of a
  //    tenth (2.5%) of the zakatable base once it reaches the nisab (hawl noted in the reply)
  ZAKAT: { NISAB_GRAMS: 85, RATE_PCT: 2.5 },

  // 🔍 v69: the board reply links · the /debts card registers itself as a reply target,
  //    pruned to the newest LINKS_MAX boards (an old board card stops being a target)
  BOARD: {
    LINKS_MAX: 30
  },
  // 🔍 v64: the review rules of /audit (the Sheet-correction ask) · pure statistics, zero AI:
  //    «غيره» with a review mark, an amount far above its category's median, a distant date
  //    (future / before the ledger began / a year typo) and a duplicate of another group.
  //    Every threshold here is editable from Script Properties via AUDIT_<KEY>
  //    (AUDIT_SPIKE_X for example) with zero code changes, like ADAPTIVE_*.
  AUDIT: {
    SPIKE_X: 3,             // an amount ≥ X × its category's median is abnormal
    SPIKE_MIN_DIFF: 500,    // and the gap must reach this much (EGP), so steady small categories never fire
    SPIKE_MIN_SAMPLES: 4,   // the median needs at least this many same-category rows before it
    SPIKE_WINDOW_DAYS: 120, // the median's look-back window (days)
    DUP_DAYS: 2,            // the same kind+category+amount+TEXT from another group within this many days = duplicate
    DUP_FAST_HOURS: 3,      // 🔧 v68: the same signature re-sent within this many hours is the classic double-send -
                           // it always fires, even when the expense is a settled daily habit
    DUP_ROUTINE_DAYS: 14,   // 🔧 v68: the same signature seen before the original inside this window is a routine
                           // (the daily commute), never a duplicate: only the FIRST repeat ever asks
    OLD_DAYS: 365,          // a non-off row older than this is distant (a year typo)
    BEFORE_GAP_DAYS: 30,    // the lone oldest row, isolated from the rest of the ledger by this many days, is distant
    MAX_CARDS: 8,           // the most review cards per /audit (the board still counts the rest)
    LINKS_MAX: 100,         // the reply-links registry: the newest 100 card links stay live
    ACK_MAX: 200            // 👌 v68: the «عادي» ack registry: the newest 200 acked groups stay retired
  },

  // ⏱ v52.1: output budget raised from 1500. Flash models spend part of maxOutputTokens on
  //    hidden thinking, so a long JSON reply was cut mid-object, parsed as {} and the user
  //    got «مش متأكد قصدك» for a valid message (the 12/4 incident: a hold message was lost).
  //    Flow now: salvage whole transactions from a cut reply → retry once with the wide
  //    budget → only then fall back to the next model. See GeminiClient.extract.
  GEMINI: { TEMPERATURE: 0.2, RETRIES: 1, RETRY_DELAY_MS: 3000, MAX_OUTPUT_TOKENS: 8192,
    MAX_OUTPUT_TOKENS_RETRY: 16384, FALLBACK_MODELS: [ 'gemini-flash-latest', 'gemini-3.5-flash' ] },
  // 📥 v48: bulk import · the maximum lines per batch (one AI call per batch)
  IMPORT_MAX_LINES: 40,
  IMPORT_CSV_MAX_ROWS: 500,
  // 📜 v52: WhatsApp history · the same cap as the import (date headers are removed before counting)
  HISTORY_MAX_LINES: 40,
  POLLING: { LIMIT: 50, LONG_POLL_SEC: 20, MAX_SESSION_MS: 50000 },
  PROMPT_KEY: 'EXTRACT_PROMPT',
  RETRY: { MAX_WAIT_MS: 43200000, INTERVAL_MS: 60000, MAX_PER_CYCLE: 5 },

  // 📋 Telegram menu commands; must stay inside CONFIG so setupMenuCommands and the doctor can see them
  // 📋 v53.4: ordered by real usage (the Log tab, Oct 10 - Dec 5) and trimmed by the
  //    owner's decision: /week /top /category /import /debug /lang /getprompt
  //    /setprompt are OFF the menu (8 commands). Their handlers stay registered:
  //    they still work when typed, they just stop competing for attention.
  //    /budget is BACK on the menu with the hybrid engine (v60). syncMenu() re-registers on any change.
  COMMAND_MENU: [
    { command: 'debts',        description: '💳 دفتر الديون' },
    { command: 'undo',         description: 'امسح آخر حركة' },
    { command: 'month',        description: 'الشهر ده' },
    { command: 'stats',        description: 'إحصائيات ومقارنة ٣ شهور' },
    { command: 'dashboard',    description: 'لوحة التحليلات 📊' },
    { command: 'today',        description: 'مصاريف النهارده' },
    { command: 'lent',         description: 'سلفت فلوس: /lent اسم 200' },
    { command: 'doctor',       description: '🩺 فحص شامل، بيتصلح لوحده' },
    { command: 'cycle',        description: '🔁 تقرير دورة المرتب الحالية' },
    { command: 'budget',       description: '🧮 الميزانية الهجينة: كل جنيه له وظيفة' },
    { command: 'whatif',       description: '🧪 محاكاة: /whatif -2000 أو بالكلام' },
    { command: 'zakat',        description: '🕌 حاسبة الزكاة: /zakat سعر 4200' },
    { command: 'preauth',      description: '🅿️ حجز مسبق: /preauth فندق 5000' },
    { command: 'capture',      description: '💳 القبط: /capture فندق 4320' },
    { command: 'release',      description: '↩️ فك الحجز: /release فندق' },
    { command: 'install',      description: '📅 قسط أو التزام: /install لابتوب 1500 8' },
    { command: 'uninstall',    description: '✅ قفل التزام: /uninstall لابتوب' },
    { command: 'card',         description: '💳 شريت بالكريديت: /card موبايل 3500' },
    { command: 'cardpay',      description: '🧾 سددت فاتورة الكارت: /cardpay' },
    { command: 'cashback',     description: '💵 كاش باك رجع: /cashback 250' },
    { command: 'invest',       description: '💰 استثمار: /invest ذهب 5000' },
    { command: 'sell',         description: '💰 بعت أصل: /sell ذهب 3000' },
    { command: 'value',        description: '📈 قيمة أصل دلوقتي: /value ذهب 8000' },
    { command: 'archive',       description: '🗄️ أرشيف السنين: خفّف الشيت' },
    { command: 'runway',       description: '✈️ العداد: /runway 2026-10-28 2026-11-30' },
    { command: 'salary',       description: '💼 سجّل المرتب وافتح الدورة: /salary 8400' },
    { command: 'last',         description: 'آخر ٥ حركات' },
    { command: 'search',       description: 'بحث: /search كلمة أو مبلغ أو تاريخ' },
    { command: 'audit',        description: '🔍 رصّ المشبوه: غيره ومكرر وشاذ وتاريخ بعيد' },
    { command: 'statement',    description: '📄 كشف حساب: /statement اسم' },
    { command: 'report',       description: '📊 الشهر ده مقابل اللي فات' },
    { command: 'close',        description: '🕯️ اقفل الشهر: /close أو /close 2026-11' },
    { command: 'status',       description: '📊 كل حاجة في كارت: فلوسي وديوني وأماناتي' },
    { command: 'system',       description: '⚙️ حالة النظام والأرقام' },
    { command: 'repaid',       description: 'سددت دين: /repaid اسم 200' },
    { command: 'spend',        description: '💰 صرف من مخصص: /spend موبايل 3000' },
    { command: 'backup',       description: 'مزامنة الداتابيز 💾' },
    { command: 'ping',         description: 'البوت عايش؟' },
    { command: 'start',        description: 'ابدأ وشوف كل الأوامر' },
    { command: 'help',         description: 'الشرح الكامل' },
    { command: 'lentold',      description: 'سلفة قديمة: /lentold اسم 200' },
    { command: 'borrowed',     description: 'استلفت: /borrowed اسم 500' },
    { command: 'collected',    description: 'استردت سلفة: /collected اسم 200' },
    { command: 'borrowedold',  description: 'دين قديم: /borrowedold اسم 500' },
    { command: 'aside',        description: 'خصصت لغرض: /aside غرض 1000' },
    { command: 'unaside',      description: 'فك تخصيص: /unaside غرض 1000' },
    { command: 'hold',         description: 'استلمت أمانة: /hold اسم 500' },
    { command: 'unhold',       description: 'سلمت أمانة: /unhold اسم 500' },
    { command: 'holds',        description: '🤝 الأمانات والمخصصات' },
    { command: 'envelopes',    description: '💰 المظاريف: رصيد كل مخصص وأمانة' },
    { command: 'plan',         description: '📋 الخطة: /plan auto تكيفية · /plan 55 5 10 15 15' },
    { command: 'history',      description: '📜 لزّق هيستوري واتساب قديم بالتواريخ' },
    { command: 'export',       description: 'تصدير كل الداتا CSV' },
    { command: 'hints',        description: '🧠 القاموس الشخصي المتعلم من تصحيحاتك' },
    { command: 'selftest',     description: '🧪 اختبار الانحدار: العينات الحقيقية dry-run' },
    { command: 'features',     description: '🎛️ تشغيل وإيقاف الفيتشرات' },
  ],

  // 🎛️ v54: feature flags · the owner toggles what runs; core features are welded on and
  //    can never be turned off. OPTIONAL entries: def = default state, soon = not built yet
  //    (toggling one is refused politely). Overrides persist in the FEATURES Script Property
  //    as JSON; /features is the remote control.
  FEATURES: {
    CORE: ['parsing', 'saving', 'dedup', 'edit_cancel', 'undo', 'polling', 'backups', 'doctor', 'selftest'],
    OPTIONAL: {
      hybrid_budget: { label: '🧮 الميزانية الهجينة (/budget)', def: true },
      statements:    { label: '📄 كشوف الحساب (/statement)', def: true },
      month_report:  { label: '📊 مرور الشهر (/report)', def: true },
      monthly_close: { label: '🕯️ قفل الشهر (/close)', def: true },
      search_modes:  { label: '🔢 البحث بالمبلغ والتاريخ', def: true },
      anomaly_alert: { label: '🚨 تنبيه الشذوذ في الملخص الليلي', def: true },
      audit:         { label: '🔍 مراجعة التسجيلات (/audit)', def: true },
      whatif:        { label: '🧪 المحاكاة (/whatif)', def: true },
      zakat:         { label: '🕌 حاسبة الزكاة (/zakat)', def: true },
      investments:   { label: '💰 الاستثمار (/invest)', def: true },
      status_board:  { label: '📊 كارت الحالة الكامل (/status)', def: true },
      preauth:       { label: '🅿️ الحجز المسبق (/preauth)', def: true },
      installments:  { label: '📅 الأقساط والالتزامات (/install)', def: true },
      credit_card:   { label: '💳 الكريديت والكاش باك (/card)', def: true }
    }
  },

  BACKUP: {
    FOLDER_NAME: 'WalletBot DB',
    TX_FILE: 'transactions.jsonl',
    META_FILE: 'meta.json',
    LOG_PREFIX: 'log_',
    LOG_ARCHIVE_MONTHS: 12,
    ARCHIVE_LEVELS: ['ERROR', 'WARN'],
    // 📸 v48: a full Drive copy of the whole spreadsheet file (every tab) · daily, last 30 kept
    SNAPSHOT_PREFIX: 'wallet-snapshot-',
    SNAPSHOT_KEEP: 30,
    // 🗓️ v52: the weekly deep copy (the weeklyBackup trigger) · long-range reserve, last 12 weeks
    WEEKLY_PREFIX: 'wallet-weekly-',
    WEEKLY_KEEP: 12
  }
};
