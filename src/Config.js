// ═══════════════ الإعدادات ═══════════════
// الطبقة: Config · ثوابت التشغيل: تابات، تصنيفات، عقل محلي، أنواع حركات، سحب ومحاولات
const CONFIG = {
  VERSION: 53.3,
  BASE_CURRENCY: 'EGP',   // 💱 العملة الأساسية للعداد والخطة والتقارير · الباقي خانات مستقلة
  MODEL: 'gemini-3.8-flash',
  SHEETS: {
    TX: 'Transactions', CATEGORIES: 'Categories', BUDGETS: 'Budgets',
    LOG: 'Log', PROMPTS: 'Prompts', DASHBOARD: 'Dashboard',
    RETRY: 'RetryQueue', RUNWAY: 'Runway',
  },
  RUNWAY_HEADERS: ['Status', 'Start', 'End', 'Amount', 'Updated At'],
  // 💰 v49: عمود مصدر التمويل · '' = من فلوسك (العداد) · 'earmark:<الغرض>' = من مخصص · 'loan' = من فلوس سلفة
  //    الصرف من سلفة عمره ما يدخل عداد المرتب: الفلوس أصلاً ماهيتها دخل
  // ❌ v51: عمود مرجع الإلغاء · صف «void» بيحمل هنا رقم رسالة المجموعة الملغاة،
  //    فالأصل بيفضل في الشيت والإلغاء بيتسجل جنبه (الفعل + إلغاؤه للمراجعة)
  TX_HEADERS: ['Date', 'Amount', 'Currency', 'Type', 'Category', 'Note',
               'Original Message', 'Message ID', 'Created At', 'Source', 'Void Ref'],
  // ⏰ v49: حركة بتاريخ أقدم من كده يوم (وجوه الدورة) = تسجيل متأخر → تحذير فوري وإعادة حساب
  LATE_LOG_DAYS: 2,
  LOG_HEADERS: ['Timestamp', 'Level', 'Event', 'Status', 'Update ID', 'Lang', 'Details', 'Raw'],
  LOG_MAX_ROWS: 2000,
  LOG_TRIM_TO: 1500,
  RETRY_HEADERS: ['Update ID', 'Message JSON', 'Attempts', 'First Try At', 'Next Try At'],

  // تصنيفات مفصلة أكتر
  DEFAULT_CATEGORIES: [
    // مصاريف
    'Food', 'Groceries', 'Transport', 'Utilities', 'Home', 'Health',
    'Education', 'Outings', 'Entertainment', 'Clothes', 'Gifts', 'Personal', 'Other',
    // دخل
    'Salary', 'Free Money', 'Own Money'
  ],
  CATEGORY_AR_EN: {
    'طعام': 'Food', 'سوق': 'Groceries', 'مواصلات': 'Transport', 'فواتير': 'Utilities',
    'بيت': 'Home', 'صحة': 'Health', 'تعليم': 'Education', 'ترفيه': 'Outings',
    'ملابس': 'Clothes', 'هدايا': 'Gifts', 'شخصي': 'Personal', 'مرتب': 'Salary',
    'دخل إضافي': 'Free Money', 'غيره': 'Other'
  },
  // 🧑‍🤝‍🧑 كلمات العيلة: عامة ومش بيانات شخصية.
  // أسماء الأصحاب (بيانات خاصة) عمرها ما تتكتب هنا: بتتقرا وقت التشغيل من
  // Script Properties (PERSON_ALIASES بصيغة {"الاسم":"Canonical"})
  // وشوف setPersonAliases() في Migrations.js و docs/USAGE.md.
  PERSON_MAP: {
    'امي': 'Mother', 'والدتي': 'Mother', 'ماما': 'Mother', 'اميا': 'Mother',
    'ابويا': 'Father', 'والدي': 'Father', 'بابا': 'Father', 'ابي': 'Father',
    'اخويا': 'Brother', 'اختي': 'Sister'
  },

  // 🧠 العقل المحلي: الحالات المؤكدة اللي مش محتاجة AI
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
      // 🎁 v48: العزومات والضيافة اتجمعت مع الهدايا في تصنيف واحد (قرار صاحب الحساب)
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
      // 💰 v49: من قاموس الخطة (جدول 15): غرض مخصص شائع → تصنيفه الصح
      'موبايل':'Personal','موبايلي':'Personal','تليفون':'Personal','شنطة':'Personal','نظارة':'Personal',
      // 🗂️ v51: تكملة قاموس الملحق أ (خطة التصميم): كلمات مصرية شائعة كانت بتروح للـ AI
      //    من غير داعي · دلوقتي محلية فورية وبصفر توكنز
      'هدية':'Gifts','هدايا':'Gifts','عيد':'Gifts','مولد':'Gifts',
      'فرابية':'Outings','قعدة':'Outings',
      'جزمة':'Clothes','مية':'Food','ميه':'Food','ماية':'Food',
      'تحاليل':'Health','استشارة':'Health','امتحان':'Education','حلاقة':'Personal',
      // 📜 v52: كلمات هيستوري الواتساب الشائعة (خطة التصميم §5.1 + جدول 15)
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
    // 🤝✋ v47: فلوس في الجيب مش بتتحسب دخل ولا دين ولا بتتصرف من العداد
    hold_in:      { sign: '',  icon: '🤝', strKey: 'kHoldIn',     cash: 0 },
    hold_out:     { sign: '',  icon: '🤝', strKey: 'kHoldOut',    cash: 0 },
    earmark:      { sign: '',  icon: '✋', strKey: 'kEarmark',    cash: 0 },
    earmark_out:  { sign: '',  icon: '✋', strKey: 'kEarmarkOut', cash: 0 },
    // ❌ v51: صف الإلغاء · مرآة للحركة الأصلية بمرجعها في عمود Void Ref.
    //    مش بيتحسب في أي تقرير ولا عداد، بس بيخلي «امسح» قابل للمراجعة:
    //    الفلوس بترجع (خصم أو إيداع) من غير مسح أي صف من الشيت
    void:         { sign: '',  icon: '❌', strKey: 'kVoid',       cash: 0 }
  },
  DEBT_KINDS: ['loan_in', 'repay_out'],   // حركات الدين اللي عليا
  LOAN_KINDS: ['loan_out', 'repay_in'],   // حركات السلف اللي ليا
  HOLD_KINDS: ['hold_in', 'hold_out'],       // 🤝 أمانات: فلوس معايا مش بتاعتي
  EARMARK_KINDS: ['earmark', 'earmark_out'], // ✋ مخصصات: فلوسي المحجوزة لغرض

  // 📋 v47 خطة الصرف: كل ما عداد جديد يفتح من دخل، القبض بيتقسم على المجموعات دي
  //    النسب تتعدل بـ /plan 55 5 10 15 15 (بنفس الترتيب) وبتتحفظ في RUNWAY_PLAN property
  RUNWAY_PLAN: [
    { key: 'basics',    label: 'أساسيات', pct: 55, cats: ['Food', 'Groceries', 'Utilities', 'Home', 'Other'] },
    { key: 'health',    label: 'صحة',     pct: 5,  cats: ['Health'] },
    { key: 'transport', label: 'مواصلات', pct: 10, cats: ['Transport'] },
    { key: 'personal',  label: 'شخصي',    pct: 15, cats: ['Personal', 'Clothes', 'Gifts', 'Education'] },
    { key: 'outings',   label: 'خروجات',  pct: 15, cats: ['Outings', 'Entertainment'] }
  ],

  // 🧮 v50: الخطة التكيفية · كل رقم هنا قابل للتعديل من Script Properties
  //    بـ ADAPTIVE_<KEY> (مثلاً ADAPTIVE_DEBT_PCT) من غير أي تعديل كود
  //    (قرارات جدول 14 في خطة التصميم: السداد 25% مع حد أدنى، والادخار 5%)
  ADAPTIVE: {
    DEBT_PCT: 25,            // سداد الديون: نسبة المرتب (التوصية: 25%)
    DEBT_MIN_EGP: 500,       // الحد الأدنى للسداد كل دورة
    SAVINGS_PCT: 5,          // هدف الادخار (افتراضي 5%)
    RESERVE_PCT: 15,         // احتياطي فوق المتوسطات التاريخية
    BASICS_FLOOR_PCT: 30,    // أرضية الأساسيات: مهما كان العجز ما تنزلش عن كده
    HISTORY_CYCLES: 3,       // المتوسطات من آخر كام دورة مقفولة
    NO_HIST_BASICS_PCT: 45,  // من غير تاريخ: أساسيات 45%
    NO_HIST_HEALTH_PCT: 10,  // صحة 10%
    NO_HIST_TREATS_PCT: 7,   // عزومات وهدايا 7%
    NO_HIST_OUTINGS_PCT: 8   // خروجات وشخصي 8%
  },

  // ⏱ v52.1: output budget raised from 1500. Flash models spend part of maxOutputTokens on
  //    hidden thinking, so a long JSON reply was cut mid-object, parsed as {} and the user
  //    got «مش متأكد قصدك» for a valid message (the 12/4 incident: a hold message was lost).
  //    Flow now: salvage whole transactions from a cut reply → retry once with the wide
  //    budget → only then fall back to the next model. See GeminiClient.extract.
  GEMINI: { TEMPERATURE: 0.2, RETRIES: 1, RETRY_DELAY_MS: 3000, MAX_OUTPUT_TOKENS: 8192,
    MAX_OUTPUT_TOKENS_RETRY: 16384, FALLBACK_MODELS: [ 'gemini-flash-latest', 'gemini-3.5-flash' ] },
  // 📥 v48: الاستيراد الجماعي · أقصى عدد سطور للدفعة الواحدة (نداء AI واحد لكل دفعة)
  IMPORT_MAX_LINES: 40,
  IMPORT_CSV_MAX_ROWS: 500,
  // 📜 v52: هيستوري الواتساب · نفس سقف الاستيراد (هيدرات التواريخ بتتشال قبل العد)
  HISTORY_MAX_LINES: 40,
  POLLING: { LIMIT: 50, LONG_POLL_SEC: 20, MAX_SESSION_MS: 50000 },
  PROMPT_KEY: 'EXTRACT_PROMPT',
  RETRY: { MAX_WAIT_MS: 43200000, INTERVAL_MS: 60000, MAX_PER_CYCLE: 5 },

  // 📋 أوامر منيو تليجرام، لازم تفضل جوه CONFIG عشان setupMenuCommands وdoctor يشوفوها
  // 📋 v53.3: ordered by real usage (the Log tab, Oct 10 - Dec 5: typed commands + button
  //    presses). Telegram shows the menu in this order. Count: debts 32, undo 29,
  //    month 16, stats 15, dashboard 14, today 6, lent 6, doctor 5, then the rest.
  //    syncMenu() re-registers the menu whenever this list's order or size changes.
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
    { command: 'runway',       description: '✈️ العداد: /runway 2026-10-28 2026-11-30' },
    { command: 'salary',       description: '💼 سجّل المرتب وافتح الدورة: /salary 8400' },
    { command: 'last',         description: 'آخر ٥ حركات' },
    { command: 'search',       description: 'بحث: /search كلمة' },
    { command: 'status',       description: 'حالة النظام' },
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
    { command: 'budget',       description: 'الميزانية' },
    { command: 'top',          description: 'أعلى بنود الصرف' },
    { command: 'week',         description: 'آخر ٧ أيام' },
    { command: 'category',     description: 'حركات تصنيف معين' },
    { command: 'history',      description: '📜 لزّق هيستوري واتساب قديم بالتواريخ' },
    { command: 'import',       description: '📥 استيراد دفعة قديمة: سطر لكل حركة' },
    { command: 'export',       description: 'تصدير كل الداتا CSV' },
    { command: 'hints',        description: '🧠 القاموس الشخصي المتعلم من تصحيحاتك' },
    { command: 'selftest',     description: '🧪 اختبار الانحدار: العينات الحقيقية dry-run' },
    { command: 'debug',        description: 'تشخيص تفصيلي' },
    { command: 'lang',         description: 'اللغة: /lang ar أو /lang en' },
    { command: 'getprompt',    description: 'اعرض البرومبت' },
    { command: 'setprompt',    description: 'عدّل البرومبت' }
  ],

  BACKUP: {
    FOLDER_NAME: 'WalletBot DB',
    TX_FILE: 'transactions.jsonl',
    META_FILE: 'meta.json',
    LOG_PREFIX: 'log_',
    LOG_ARCHIVE_MONTHS: 12,
    ARCHIVE_LEVELS: ['ERROR', 'WARN'],
    // 📸 v48: نسخة Drive كاملة لملف الشيت كله (كل التبويبات) · نسخة يومية، والاحتفاظ بآخر 30
    SNAPSHOT_PREFIX: 'wallet-snapshot-',
    SNAPSHOT_KEEP: 30,
    // 🗓️ v52: نسخة أسبوعية عميقة (تريجر weeklyBackup) · احتياطي بعيد المدى، آخر 12 أسبوع
    WEEKLY_PREFIX: 'wallet-weekly-',
    WEEKLY_KEEP: 12
  }
};
