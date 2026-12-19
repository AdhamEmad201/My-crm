/* ==========================================================================
   Executive Arabic (RTL) Real Estate Sales CRM & Team Leader Dashboard v2
   Supports:
   - Zero-config LocalStorage Mode (instant GitHub Pages deploy)
   - Optional Supabase PostgreSQL + Realtime Mode (via Settings modal)
   - Phone Normalization (01xxxxxxxxx) & Duplicate Prevention
   - Drag & Drop Kanban Pipeline + Table View Toggle
   - Activity Log / Audit Trail (manual vs system notes)
   - Quick Follow-up Rescheduling (+1 / +3 / +7 days) & WhatsApp Templates
   - Admin Rep is_active Toggle & Round-Robin Auto-Assignment
   - Pagination (50 rows/page) + Loading Skeletons + Double-click Protection
   ========================================================================== */

(() => {
  "use strict";

  const STORAGE_KEY = "eg_realestate_crm_v1";
  const THEME_KEY = "eg_realestate_crm_theme";
  const SB_CONFIG_KEY = "eg_realestate_crm_supabase_cfg";
  const PAGE_SIZE = 50;
  const CURRENT_ACTOR = "مدير الفريق";

  // Pipeline Stages Configuration
  const STAGES = [
    { id: "new", label: "جديد", cssClass: "stage-new", color: "#3b82f6" },
    { id: "contacted", label: "تم التواصل", cssClass: "stage-contacted", color: "#0ea5e9" },
    { id: "followup", label: "متابعة", cssClass: "stage-followup", color: "#f39c12" },
    { id: "meeting", label: "معاينة/ميتنج", cssClass: "stage-meeting", color: "#b08d57" },
    { id: "won", label: "تم التعاقد", cssClass: "stage-won", color: "#059669" },
    { id: "lost", label: "مرفوض", cssClass: "stage-lost", color: "#71717a" },
  ];

  const PRIORITY_META = {
    high: { label: "عالية", rank: 3, classes: "bg-red-500/12 text-red-700 dark:text-red-300 border border-red-500/25" },
    medium: { label: "متوسطة", rank: 2, classes: "bg-amber-500/14 text-amber-800 dark:text-amber-300 border border-amber-500/25" },
    low: { label: "منخفضة", rank: 1, classes: "bg-zinc-500/12 text-zinc-600 dark:text-zinc-300 border border-zinc-500/25" },
  };

  // 3 Ready Egyptian Arabic WhatsApp Message Templates
  const WHATSAPP_TEMPLATES = [
    {
      id: "first_contact",
      title: "أول تواصل",
      desc: "رسالة ترحيبية للتعريف بالوحدات المتاحة",
      icon: "sparkles",
      build: (lead) =>
        `أهلاً بحضرتك أستاذ/ة ${lead.name} 🌷\nمعاك من فريق المبيعات العقارية بخصوص استفسارك عن وحدات ${lead.area}.\nعندنا أكتر من فرصة مميزة بمساحات وأنظمة سداد مرنة، هل يناسب حضرتك مكالمة سريعة النهارده أوضح لحضرتك التفاصيل؟`,
    },
    {
      id: "followup",
      title: "متابعة (Follow-up)",
      desc: "تذكير لطيف بعد التواصل الأول",
      icon: "repeat",
      build: (lead) =>
        `مساء الخير أستاذ/ة ${lead.name}،\nحبيت أطمن على حضرتك وأتابع بخصوص الوحدات اللي اتكلمنا عنها في ${lead.area}.\nلو في أي استفسار عن الأسعار أو أنظمة التقسيط أنا تحت أمر حضرتك في أي وقت 😊`,
    },
    {
      id: "site_visit",
      title: "تأكيد معاينة",
      desc: "تنسيق وتأكيد موعد زيارة الموقع",
      icon: "map-pin",
      build: (lead) =>
        `أهلاً بحضرتك أستاذ/ة ${lead.name}،\nبنأكد مع حضرتك موعد المعاينة لمشروع/وحدة ${lead.area}.\nهيكون في استقبال حضرتك مستشار المبيعات لشرح كل التفاصيل على الطبيعة، يرجى تأكيد الوقت الأنسب لحضرتك. بنشرف بوجودك دايماً!`,
    },
  ];

  // ==================== DATE HELPERS (Local TZ safe) ====================
  function getTodayISO() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  function addDaysISO(offsetDays) {
    const d = new Date();
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() + offsetDays);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  function parseISODate(iso) {
    if (!iso || typeof iso !== "string") return null;
    const match = iso.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!match) return null;
    return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12, 0, 0);
  }

  function getDaysDiffFromToday(iso) {
    const target = parseISODate(iso);
    if (!target) return null;
    const today = parseISODate(getTodayISO());
    return Math.round((target.getTime() - today.getTime()) / 86400000);
  }

  function formatDateArabic(iso) {
    const d = parseISODate(iso);
    if (!d) return "غير محدد";
    return d.toLocaleDateString("ar-EG", { day: "numeric", month: "short", year: "numeric" });
  }

  function nowTimestampArabic() {
    return new Date().toLocaleString("ar-EG", {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  }

  function formatCurrencyEGP(val) {
    return (Number(val) || 0).toLocaleString("ar-EG") + " ج.م";
  }

  function formatCompactEGP(val) {
    const num = Number(val) || 0;
    if (num >= 1_000_000) {
      const m = (num / 1_000_000).toFixed(num % 1_000_000 === 0 ? 0 : 1);
      return `${m} مليون ج.م`;
    }
    if (num >= 1_000) return `${Math.round(num / 1_000)} ألف ج.م`;
    return `${num} ج.م`;
  }

  // ==================== PHONE NORMALIZATION (01xxxxxxxxx) ====================
  function normalizeEgyptianPhone(raw) {
    if (!raw) return "";
    // Convert Arabic-Indic digits (٠١٢...) to Western digits (012...)
    const western = String(raw).replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d));
    let digits = western.replace(/\D/g, "");
    if (digits.startsWith("0020")) digits = digits.slice(4);
    else if (digits.startsWith("20") && digits.length >= 12) digits = digits.slice(2);
    if (/^1[0125]\d{8}$/.test(digits)) {
      digits = "0" + digits;
    }
    return digits;
  }

  function buildWhatsAppUrlFromTemplate(lead, template) {
    const norm = normalizeEgyptianPhone(lead.phone);
    let waNum = norm;
    if (norm.startsWith("01") && norm.length === 11) {
      waNum = "2" + norm; // 201xxxxxxxxx
    } else if (!norm.startsWith("20") && norm.length >= 10) {
      waNum = norm.startsWith("0") ? "20" + norm.slice(1) : norm;
    }
    if (!waNum || waNum.length < 10) return "#";
    const text = template.build(lead);
    return `https://wa.me/${waNum}?text=${encodeURIComponent(text)}`;
  }

  function findDuplicateLeadByPhone(rawPhone, excludeLeadId = null) {
    const normalized = normalizeEgyptianPhone(rawPhone);
    if (!normalized || normalized.length < 8) return null;
    return (
      state.leads.find((l) => {
        if (excludeLeadId && l.id === excludeLeadId) return false;
        return normalizeEgyptianPhone(l.phone) === normalized;
      }) || null
    );
  }

  // ==================== ID & SAMPLE DATA ====================
  function generateId(prefix = "id") {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  }

  function buildSampleData() {
    const reps = [
      { id: "rep_1", name: "أحمد محمود", is_active: true, lastAssignedAt: 1 },
      { id: "rep_2", name: "سارة عبد الرحمن", is_active: true, lastAssignedAt: 2 },
      { id: "rep_3", name: "كريم السيد", is_active: true, lastAssignedAt: 3 },
      { id: "rep_4", name: "منى حسن", is_active: true, lastAssignedAt: 4 },
      { id: "rep_5", name: "عمر خالد", is_active: false, lastAssignedAt: 5 },
    ];

    const leads = [
      {
        id: generateId("ld"),
        name: "محمود عبد الفتاح الشريف",
        phone: "01012457890",
        area: "الكوامل",
        budget: 2800000,
        stage: "meeting",
        repId: "rep_1",
        priority: "high",
        source: "إعلانات فيسبوك",
        nextFollowUp: addDaysISO(-4),
        createdAt: addDaysISO(-14),
        notes: [
          { id: generateId("nt"), noteType: "manual", text: "مهتم بشقة 180م دور ثالث بحري بالقرب من الجامعة الجديدة.", timestamp: "قبل 6 أيام • 03:15 م" },
          { id: generateId("nt"), noteType: "system", text: "تم تغيير الحالة من متابعة إلى معاينة/ميتنج بواسطة مدير الفريق", timestamp: "قبل 4 أيام • 06:40 م" },
        ],
      },
      {
        id: generateId("ld"),
        name: "د. هبة الله مصطفى",
        phone: "01228765431",
        area: "ميدان البنوك",
        budget: 4500000,
        stage: "followup",
        repId: "rep_2",
        priority: "high",
        source: "توصية عميل",
        nextFollowUp: addDaysISO(-2),
        createdAt: addDaysISO(-11),
        notes: [
          { id: generateId("nt"), noteType: "manual", text: "تبحث عن مقر إداري أو عيادة طبية 120م تشطيب كامل.", timestamp: "قبل 5 أيام • 12:10 م" },
        ],
      },
      {
        id: generateId("ld"),
        name: "خالد إبراهيم الجندي",
        phone: "01145678902",
        area: "مول uptown",
        budget: 6200000,
        stage: "meeting",
        repId: "rep_1",
        priority: "high",
        source: "معرض / زيارة موقع",
        nextFollowUp: addDaysISO(0),
        createdAt: addDaysISO(-9),
        notes: [
          { id: generateId("nt"), noteType: "manual", text: "مهتم بمحل تجاري بالدور الأرضي مساحة 65م مع واجهة رئيسية.", timestamp: "قبل يومين • 04:00 م" },
        ],
      },
      {
        id: generateId("ld"),
        name: "ياسمين طارق عوض",
        phone: "01099881122",
        area: "سوهاج الجديدة",
        budget: 1950000,
        stage: "contacted",
        repId: "rep_3",
        priority: "medium",
        source: "إنستجرام",
        nextFollowUp: addDaysISO(-6),
        createdAt: addDaysISO(-12),
        notes: [
          { id: generateId("nt"), noteType: "manual", text: "طلبت تفاصيل أنظمة السداد على 6 سنوات لشقة 135م.", timestamp: "قبل 6 أيام • 01:30 م" },
        ],
      },
      {
        id: generateId("ld"),
        name: "الحاج سعيد عبد المولى",
        phone: "01554321987",
        area: "ابني بيتك",
        budget: 1400000,
        stage: "new",
        repId: "rep_4",
        priority: "medium",
        source: "مكالمة مباشرة",
        nextFollowUp: addDaysISO(0),
        createdAt: addDaysISO(-1),
        notes: [
          { id: generateId("nt"), noteType: "manual", text: "يسأل عن قطعة أرض خالصة الأوراق في الحي الرابع.", timestamp: "أمس • 07:20 م" },
        ],
      },
      {
        id: generateId("ld"),
        name: "م. عمرو نبيل فوزي",
        phone: "01066554433",
        area: "الكوامل",
        budget: 3400000,
        stage: "won",
        repId: "rep_1",
        priority: "high",
        source: "إعلانات فيسبوك",
        nextFollowUp: addDaysISO(10),
        createdAt: addDaysISO(-25),
        notes: [
          { id: generateId("nt"), noteType: "manual", text: "تم توقيع العقد ودفع مقدم الحجز 25% بنجاح.", timestamp: "قبل 3 أيام • 05:00 م" },
          { id: generateId("nt"), noteType: "system", text: "تم تغيير الحالة من معاينة/ميتنج إلى تم التعاقد بواسطة مدير الفريق", timestamp: "قبل 3 أيام • 05:02 م" },
        ],
      },
      {
        id: generateId("ld"),
        name: "رانيا سامي جرجس",
        phone: "01277889900",
        area: "مول uptown",
        budget: 3900000,
        stage: "won",
        repId: "rep_2",
        priority: "high",
        source: "توصية عميل",
        nextFollowUp: addDaysISO(14),
        createdAt: addDaysISO(-22),
        notes: [
          { id: generateId("nt"), noteType: "manual", text: "تم التعاقد على وحدة إدارية بالدور الثاني — استلام فوري.", timestamp: "قبل 4 أيام • 02:45 م" },
        ],
      },
      {
        id: generateId("ld"),
        name: "إسلام جمال الدين",
        phone: "01122334455",
        area: "سوهاج الجديدة",
        budget: 2300000,
        stage: "followup",
        repId: "rep_5",
        priority: "medium",
        source: "واتساب",
        nextFollowUp: addDaysISO(1),
        createdAt: addDaysISO(-7),
        notes: [
          { id: generateId("nt"), noteType: "manual", text: "يقارن بين عرضين في المجاورة الثالثة، المتابعة بعد استشارة الأسرة.", timestamp: "أمس • 11:05 ص" },
        ],
      },
      {
        id: generateId("ld"),
        name: "وليد حسين نصار",
        phone: "01033445566",
        area: "ميدان البنوك",
        budget: 5100000,
        stage: "meeting",
        repId: "rep_3",
        priority: "high",
        source: "إعلانات فيسبوك",
        nextFollowUp: addDaysISO(0),
        createdAt: addDaysISO(-6),
        notes: [
          { id: generateId("nt"), noteType: "manual", text: "يريد شراء دور كامل للاستثمار، لديه كاش جاهز بنسبة 60%.", timestamp: "أمس • 08:15 م" },
        ],
      },
      {
        id: generateId("ld"),
        name: "نادية محمد العسال",
        phone: "01211229988",
        area: "ابني بيتك",
        budget: 1650000,
        stage: "contacted",
        repId: "rep_4",
        priority: "low",
        source: "إنستجرام",
        nextFollowUp: addDaysISO(3),
        createdAt: addDaysISO(-5),
        notes: [
          { id: generateId("nt"), noteType: "manual", text: "لم ترد على الاتصال الأول، تم إرسال رسالة واتساب بالصور.", timestamp: "قبل يومين • 01:00 م" },
        ],
      },
      {
        id: generateId("ld"),
        name: "تامر شريف عبد الله",
        phone: "01088776655",
        area: "الكوامل",
        budget: 2600000,
        stage: "lost",
        repId: "rep_5",
        priority: "low",
        source: "إعلانات فيسبوك",
        nextFollowUp: addDaysISO(-10),
        createdAt: addDaysISO(-20),
        notes: [
          { id: generateId("nt"), noteType: "manual", text: "قام بالشراء في مشروع آخر خارج نطاقنا.", timestamp: "قبل 8 أيام • 03:30 م" },
        ],
      },
      {
        id: generateId("ld"),
        name: "أماني عبد العزيز",
        phone: "01566778899",
        area: "سوهاج الجديدة",
        budget: 2100000,
        stage: "new",
        repId: "rep_2",
        priority: "medium",
        source: "إعلانات فيسبوك",
        nextFollowUp: addDaysISO(-1),
        createdAt: addDaysISO(-3),
        notes: [],
      },
      {
        id: generateId("ld"),
        name: "د. مصطفى كامل رضوان",
        phone: "01055112233",
        area: "مول uptown",
        budget: 4800000,
        stage: "won",
        repId: "rep_3",
        priority: "high",
        source: "معرض / زيارة موقع",
        nextFollowUp: addDaysISO(20),
        createdAt: addDaysISO(-19),
        notes: [
          { id: generateId("nt"), noteType: "manual", text: "تم التعاقد على وحدة طبية مميزة — الدفعة الأولى مودعة.", timestamp: "قبل يومين • 06:00 م" },
        ],
      },
      {
        id: generateId("ld"),
        name: "هاني فتحي أبو زيد",
        phone: "01199002244",
        area: "ابني بيتك",
        budget: 1800000,
        stage: "followup",
        repId: "rep_4",
        priority: "high",
        source: "واتساب",
        nextFollowUp: addDaysISO(-3),
        createdAt: addDaysISO(-10),
        notes: [
          { id: generateId("nt"), noteType: "manual", text: "ينتظر معاينة الهندسي للمبنى القائم على الأرض.", timestamp: "قبل 3 أيام • 10:45 ص" },
        ],
      },
      {
        id: generateId("ld"),
        name: "سلمى أشرف سليمان",
        phone: "01244556677",
        area: "ميدان البنوك",
        budget: 3100000,
        stage: "new",
        repId: "rep_1",
        priority: "medium",
        source: "إنستجرام",
        nextFollowUp: addDaysISO(2),
        createdAt: addDaysISO(-1),
        notes: [],
      },
    ];

    return {
      reps,
      leads,
      target: { amount: 25000000, deals: 8 },
    };
  }

  // ==================== APP STATE & SUPABASE ADAPTER ====================
  let state = loadState();
  let activeTab = "overview";
  let currentView = "table"; // "table" | "kanban"
  let chartDistMode = "area"; // "area" | "source"
  let activeNoteFilter = "all"; // "all" | "manual" | "system"
  let visibleRowsLimit = PAGE_SIZE;
  let draggedLeadId = null;
  let currentWaLeadId = null;

  let repChartInstance = null;
  let distChartInstance = null;
  let areaBarChartInstance = null;
  let parsedPasteLeads = [];

  let supabaseClient = null;
  let supabaseRealtimeChannel = null;
  let isCloudMode = false;

  const filters = {
    search: "",
    repId: "all",
    stage: "all",
    area: "all",
    source: "all",
    priority: "all",
    sort: "followup_asc",
    overdueOnly: false,
    todayOnly: false,
    overdueTabRep: "all",
  };

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.leads) && Array.isArray(parsed.reps)) {
          // Ensure backward compatibility with is_active & noteType
          parsed.reps = parsed.reps.map((r) => ({
            ...r,
            is_active: r.is_active !== false,
            lastAssignedAt: r.lastAssignedAt || 0,
          }));
          parsed.leads = parsed.leads.map((l) => ({
            ...l,
            phone: normalizeEgyptianPhone(l.phone) || l.phone,
            notes: Array.isArray(l.notes)
              ? l.notes.map((n) => ({ ...n, noteType: n.noteType || "manual" }))
              : [],
          }));
          if (!parsed.target) parsed.target = { amount: 25000000, deals: 8 };
          return parsed;
        }
      }
    } catch (err) {
      console.warn("Could not read LocalStorage:", err);
    }
    const fresh = buildSampleData();
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(fresh));
    } catch (err) {
      console.warn("Could not save initial LocalStorage:", err);
    }
    return fresh;
  }

  function saveLocalState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (err) {
      console.error("Failed to save state:", err);
      showToast("تعذّر الحفظ في المتصفح (تحقق من المساحة المتاحة).", "error");
    }
  }

  // Round-Robin helper: selects next active sales rep only
  function getNextRoundRobinRepId() {
    const activeReps = state.reps.filter((r) => r.is_active !== false);
    if (activeReps.length === 0) return state.reps[0]?.id || "";
    activeReps.sort((a, b) => (a.lastAssignedAt || 0) - (b.lastAssignedAt || 0));
    const chosen = activeReps[0];
    chosen.lastAssignedAt = Date.now();
    return chosen.id;
  }

  // ==================== OPTIONAL SUPABASE INTEGRATION ====================
  function getSupabaseConfig() {
    try {
      const raw = localStorage.getItem(SB_CONFIG_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function updateSyncBadge(mode, text) {
    const dot = document.getElementById("syncStatusDot");
    const label = document.getElementById("syncStatusText");
    if (!dot || !label) return;
    label.textContent = text;
    dot.className = "w-1.5 h-1.5 rounded-full " + (mode === "cloud" ? "bg-emerald-500" : mode === "error" ? "bg-red-500" : "bg-[#B08D57]");
  }

  function setGlobalLoading(active, text = "جاري مزامنة البيانات...") {
    const bar = document.getElementById("globalLoadingBar");
    const label = document.getElementById("globalLoadingText");
    const skeleton = document.getElementById("tableSkeleton");
    const tableWrap = document.getElementById("tableViewWrapper");
    if (label) label.textContent = text;
    if (bar) bar.classList.toggle("hidden", !active);
    if (currentView === "table" && activeTab === "overview") {
      if (skeleton) skeleton.classList.toggle("hidden", !active);
      if (tableWrap) tableWrap.classList.toggle("hidden", active);
    }
    if (active) refreshIcons();
  }

  async function withButtonLoading(btn, asyncFn, loadingText = "جاري الحفظ...") {
    if (!btn) return asyncFn();
    const originalHtml = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = `<i data-lucide="loader-2" class="w-4 h-4 spin-icon"></i><span>${loadingText}</span>`;
    refreshIcons();
    try {
      return await asyncFn();
    } finally {
      btn.disabled = false;
      btn.innerHTML = originalHtml;
      refreshIcons();
    }
  }

  async function connectSupabase(url, key, showSuccessToast = true) {
    if (!window.supabase || !url || !key) return false;
    try {
      setGlobalLoading(true, "جاري الاتصال بـ Supabase...");
      const client = window.supabase.createClient(url, key);
      const { data: repsData, error: repsErr } = await client.from("profiles").select("*").order("created_at");
      if (repsErr) throw repsErr;

      const { data: leadsData, error: leadsErr } = await client.from("leads").select("*, lead_notes(*)").order("created_at", { ascending: false });
      if (leadsErr) throw leadsErr;

      const { data: settingsData } = await client.from("app_settings").select("*").eq("id", 1).maybeSingle();

      supabaseClient = client;
      isCloudMode = true;
      localStorage.setItem(SB_CONFIG_KEY, JSON.stringify({ url, key }));

      state.reps = (repsData || []).map((r) => ({
        id: r.id,
        name: r.full_name || r.name || r.email || "مندوب",
        email: r.email || "",
        role: r.role || "sales",
        monthly_target: Number(r.monthly_target) || 0,
        is_active: r.is_active !== false,
        lastAssignedAt: r.last_assigned_at ? new Date(r.last_assigned_at).getTime() : 0,
      }));
      state.leads = (leadsData || []).map((l) => ({
        id: l.id,
        name: l.name,
        phone: normalizeEgyptianPhone(l.phone_normalized || l.phone),
        area: l.area || "غير محدد",
        budget: Number(l.budget) || 0,
        stage: l.stage || "new",
        repId: l.rep_id || "",
        priority: l.priority || "medium",
        source: l.source || "إعلانات فيسبوك",
        nextFollowUp: l.next_follow_up || "",
        createdAt: l.created_at ? l.created_at.slice(0, 10) : getTodayISO(),
        notes: (l.lead_notes || [])
          .sort((a, b) => new Date(a.created_at) - new Date(b.created_at))
          .map((n) => ({
            id: n.id,
            noteType: n.note_type || "manual",
            text: n.text,
            timestamp: new Date(n.created_at).toLocaleString("ar-EG", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }),
          })),
      }));
      if (settingsData) {
        state.target = { amount: Number(settingsData.target_amount) || 25000000, deals: Number(settingsData.target_deals) || 8 };
      }

      subscribeSupabaseRealtime();
      updateSyncBadge("cloud", "Supabase متصل");
      renderAll();
      if (showSuccessToast) showToast("تم الاتصال بقاعدة بيانات Supabase بنجاح!");
      return true;
    } catch (err) {
      console.error("Supabase connection error:", err);
      isCloudMode = false;
      supabaseClient = null;
      updateSyncBadge("error", "خطأ اتصال");
      showToast(`تعذّر الاتصال بـ Supabase: ${err.message || "تحقق من المفاتيح وملف SQL"}`, "error");
      return false;
    } finally {
      setGlobalLoading(false);
    }
  }

  function subscribeSupabaseRealtime() {
    if (!supabaseClient) return;
    if (supabaseRealtimeChannel) {
      supabaseClient.removeChannel(supabaseRealtimeChannel);
    }
    supabaseRealtimeChannel = supabaseClient
      .channel("crm_realtime")
      .on("postgres_changes", { event: "*", schema: "public", table: "leads" }, () => {
        const cfg = getSupabaseConfig();
        if (cfg) connectSupabase(cfg.url, cfg.key, false);
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "lead_notes" }, () => {
        const cfg = getSupabaseConfig();
        if (cfg) connectSupabase(cfg.url, cfg.key, false);
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "profiles" }, () => {
        const cfg = getSupabaseConfig();
        if (cfg) connectSupabase(cfg.url, cfg.key, false);
      })
      .subscribe();
  }

  async function cloudInsertNote(leadId, text, noteType = "manual") {
    if (!isCloudMode || !supabaseClient) return;
    const { error } = await supabaseClient.from("lead_notes").insert({
      lead_id: leadId,
      text,
      note_type: noteType,
      author_name: CURRENT_ACTOR,
    });
    if (error) console.warn("Failed to sync note:", error);
  }

  async function cloudUpdateLead(leadId, patch) {
    if (!isCloudMode || !supabaseClient) return;
    const { error } = await supabaseClient.from("leads").update(patch).eq("id", leadId);
    if (error) throw error;
  }

  // ==================== AUDIT LOG HELPER ====================
  function recordNote(lead, text, noteType = "manual") {
    if (!Array.isArray(lead.notes)) lead.notes = [];
    const entry = {
      id: generateId("nt"),
      noteType, // "manual" | "system"
      text,
      timestamp: nowTimestampArabic(),
    };
    lead.notes.push(entry);
    if (isCloudMode && supabaseClient) {
      cloudInsertNote(lead.id, text, noteType);
    }
    return entry;
  }

  // ==================== LOOKUP HELPERS ====================
  function getStageMeta(stageId) {
    return STAGES.find((s) => s.id === stageId) || STAGES[0];
  }

  function getRepName(repId) {
    const rep = state.reps.find((r) => r.id === repId);
    return rep ? rep.name : "غير معيّن";
  }

  function isLeadClosed(lead) {
    return lead.stage === "won" || lead.stage === "lost";
  }

  function isLeadOverdue(lead) {
    if (isLeadClosed(lead)) return false;
    const diff = getDaysDiffFromToday(lead.nextFollowUp);
    return diff !== null && diff < 0;
  }

  function isLeadToday(lead) {
    if (isLeadClosed(lead)) return false;
    const diff = getDaysDiffFromToday(lead.nextFollowUp);
    return diff === 0;
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function mapStatusInputToStageId(raw) {
    if (!raw) return "new";
    const s = String(raw).trim().toLowerCase();
    if (s.includes("تعاقد") || s.includes("مغلق") || s.includes("won") || s.includes("closed")) return "won";
    if (s.includes("ملغي") || s.includes("مرفوض") || s.includes("lost") || s.includes("cancel")) return "lost";
    if (s.includes("معاينة") || s.includes("ميتنج") || s.includes("meeting") || s.includes("visit")) return "meeting";
    if (s.includes("متابعة") || s.includes("follow")) return "followup";
    if (s.includes("تواصل") || s.includes("contact")) return "contacted";
    return "new";
  }

  // ==================== THEME HANDLING ====================
  function initTheme() {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === "dark") document.documentElement.classList.add("dark");
    else if (saved === "light") document.documentElement.classList.remove("dark");
    updateThemeIcon();
  }

  function toggleTheme() {
    const isDark = document.documentElement.classList.toggle("dark");
    localStorage.setItem(THEME_KEY, isDark ? "dark" : "light");
    updateThemeIcon();
    if (activeTab === "analytics") renderCharts();
  }

  function updateThemeIcon() {
    const icon = document.getElementById("themeIcon");
    if (!icon) return;
    icon.setAttribute("data-lucide", document.documentElement.classList.contains("dark") ? "sun" : "moon");
    refreshIcons();
  }

  function refreshIcons() {
    if (window.lucide && typeof window.lucide.createIcons === "function") {
      window.lucide.createIcons();
    }
  }

  // ==================== TOAST ====================
  function showToast(message, type = "success") {
    const container = document.getElementById("toastContainer");
    if (!container) return;
    const iconName = type === "error" ? "alert-circle" : type === "info" ? "info" : "check-circle-2";
    const iconColor = type === "error" ? "text-red-500" : type === "info" ? "text-[#B08D57]" : "text-emerald-600 dark:text-emerald-400";
    const toast = document.createElement("div");
    toast.className = "toast-item pointer-events-auto rounded-xl px-4 py-3 flex items-center gap-2.5 text-xs font-bold";
    toast.innerHTML = `<i data-lucide="${iconName}" class="w-4 h-4 shrink-0 ${iconColor}"></i><span class="leading-snug">${escapeHtml(message)}</span>`;
    container.appendChild(toast);
    refreshIcons();
    setTimeout(() => {
      toast.style.opacity = "0";
      toast.style.transform = "translateY(8px)";
      toast.style.transition = "all 0.2s ease";
      setTimeout(() => toast.remove(), 220);
    }, 3200);
  }

  // ==================== MODALS ====================
  function openModal(id) {
    const el = document.getElementById(id);
    if (el) el.classList.remove("hidden");
    document.body.style.overflow = "hidden";
    refreshIcons();
  }

  function closeModal(id) {
    const el = document.getElementById(id);
    if (el) el.classList.add("hidden");
    if (!document.querySelector(".modal-backdrop:not(.hidden)")) {
      document.body.style.overflow = "";
    }
  }

  // ==================== POPULATE SELECT OPTIONS ====================
  function populateStaticSelects() {
    const filterStage = document.getElementById("filterStage");
    const leadStage = document.getElementById("leadStage");
    filterStage.innerHTML = `<option value="all">كل المراحل</option>` + STAGES.map((s) => `<option value="${s.id}">${s.label}</option>`).join("");
    leadStage.innerHTML = STAGES.map((s) => `<option value="${s.id}">${s.label}</option>`).join("");
    populateDynamicSelects();
  }

  function populateDynamicSelects() {
    // Reps
    const filterRep = document.getElementById("filterRep");
    const leadRep = document.getElementById("leadRep");
    const overdueRepFilter = document.getElementById("overdueRepFilter");

    const curFilterRep = filterRep.value || "all";
    const curOverdueRep = overdueRepFilter.value || "all";
    const curLeadRep = leadRep.value || "";

    const repOptions = state.reps
      .map((r) => `<option value="${r.id}">${escapeHtml(r.name)}${r.is_active === false ? " (غير نشط)" : ""}</option>`)
      .join("");

    filterRep.innerHTML = `<option value="all">كل المندوبين</option>` + repOptions;
    overdueRepFilter.innerHTML = `<option value="all">كل المندوبين</option>` + repOptions;
    leadRep.innerHTML = repOptions || `<option value="">لا يوجد مندوبين</option>`;

    if ([...filterRep.options].some((o) => o.value === curFilterRep)) filterRep.value = curFilterRep;
    if ([...overdueRepFilter.options].some((o) => o.value === curOverdueRep)) overdueRepFilter.value = curOverdueRep;
    if ([...leadRep.options].some((o) => o.value === curLeadRep)) leadRep.value = curLeadRep;

    // Areas
    const filterArea = document.getElementById("filterArea");
    const curArea = filterArea.value || "all";
    const uniqueAreas = [...new Set(state.leads.map((l) => (l.area || "").trim()).filter(Boolean))].sort();
    filterArea.innerHTML = `<option value="all">كل المناطق</option>` + uniqueAreas.map((a) => `<option value="${escapeHtml(a)}">${escapeHtml(a)}</option>`).join("");
    if ([...filterArea.options].some((o) => o.value === curArea)) filterArea.value = curArea;

    // Sources
    const filterSource = document.getElementById("filterSource");
    const curSource = filterSource.value || "all";
    const uniqueSources = [...new Set(state.leads.map((l) => (l.source || "").trim()).filter(Boolean))].sort();
    filterSource.innerHTML = `<option value="all">كل المصادر</option>` + uniqueSources.map((s) => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join("");
    if ([...filterSource.options].some((o) => o.value === curSource)) filterSource.value = curSource;
  }

  // ==================== RENDER KPIs ====================
  function renderKPIs() {
    const total = state.leads.length;
    const active = state.leads.filter((l) => !isLeadClosed(l)).length;
    const todayCount = state.leads.filter(isLeadToday).length;
    const overdueCount = state.leads.filter(isLeadOverdue).length;
    const wonLeads = state.leads.filter((l) => l.stage === "won");
    const closedCount = wonLeads.length;
    const closedVolume = wonLeads.reduce((sum, l) => sum + (Number(l.budget) || 0), 0);
    const convRate = total > 0 ? ((closedCount / total) * 100).toFixed(1) : "0";

    document.getElementById("kpiActiveLeads").textContent = active.toLocaleString("ar-EG");
    document.getElementById("kpiTotalLeadsSub").textContent = `من إجمالي ${total.toLocaleString("ar-EG")} عميل`;
    document.getElementById("kpiTodayFollowups").textContent = todayCount.toLocaleString("ar-EG");
    document.getElementById("todayQuickBadge").textContent = todayCount.toLocaleString("ar-EG");
    document.getElementById("kpiOverdueCount").textContent = overdueCount.toLocaleString("ar-EG");
    document.getElementById("kpiConversionRate").textContent = `${convRate}%`;
    document.getElementById("kpiClosedSub").textContent = `${closedCount.toLocaleString("ar-EG")} صفقة مغلقة`;

    const targetAmt = Number(state.target.amount) || 0;
    const targetDeals = Number(state.target.deals) || 1;
    const displayPct = targetAmt > 0 ? Math.round((closedVolume / targetAmt) * 100) : Math.round((closedCount / targetDeals) * 100);

    document.getElementById("kpiTargetPct").textContent = `${displayPct}%`;
    document.getElementById("kpiTargetDeals").textContent = `${closedCount} / ${targetDeals} صفقة`;
    document.getElementById("kpiTargetBar").style.width = `${Math.min(100, Math.max(0, displayPct))}%`;
    document.getElementById("kpiTargetAmount").textContent = `${formatCompactEGP(closedVolume)} / ${formatCompactEGP(targetAmt)}`;

    const badge = document.getElementById("overdueTabBadge");
    const banner = document.getElementById("overdueAlertBanner");
    if (overdueCount > 0) {
      badge.textContent = overdueCount;
      badge.classList.remove("hidden");
      banner.classList.remove("hidden");
      document.getElementById("overdueBannerText").textContent =
        overdueCount === 1
          ? "يوجد عميل واحد متأخر عن موعد المتابعة"
          : `يوجد ${overdueCount} عملاء متأخرين عن موعد المتابعة`;
    } else {
      badge.classList.add("hidden");
      banner.classList.add("hidden");
    }
  }

  // ==================== FILTERING & SORTING ====================
  function getFilteredLeads() {
    const q = filters.search.trim().toLowerCase();
    const qNormPhone = normalizeEgyptianPhone(q);

    const list = state.leads.filter((lead) => {
      if (q) {
        const hay = `${lead.name} ${lead.phone} ${lead.area} ${lead.source || ""} ${getRepName(lead.repId)}`.toLowerCase();
        const phoneHit = qNormPhone.length >= 3 && normalizeEgyptianPhone(lead.phone).includes(qNormPhone);
        if (!hay.includes(q) && !phoneHit) return false;
      }
      if (filters.repId !== "all" && lead.repId !== filters.repId) return false;
      if (filters.stage !== "all" && lead.stage !== filters.stage) return false;
      if (filters.area !== "all" && (lead.area || "").trim() !== filters.area) return false;
      if (filters.source !== "all" && (lead.source || "").trim() !== filters.source) return false;
      if (filters.priority !== "all" && lead.priority !== filters.priority) return false;
      if (filters.overdueOnly && !isLeadOverdue(lead)) return false;
      if (filters.todayOnly && !isLeadToday(lead)) return false;
      return true;
    });

    list.sort((a, b) => {
      switch (filters.sort) {
        case "budget_desc":
          return (Number(b.budget) || 0) - (Number(a.budget) || 0);
        case "newest":
          return (b.createdAt || "").localeCompare(a.createdAt || "");
        case "priority_desc":
          return (PRIORITY_META[b.priority]?.rank || 0) - (PRIORITY_META[a.priority]?.rank || 0);
        case "followup_asc":
        default: {
          const ca = isLeadClosed(a) ? 1 : 0;
          const cb = isLeadClosed(b) ? 1 : 0;
          if (ca !== cb) return ca - cb;
          return (a.nextFollowUp || "9999-12-31").localeCompare(b.nextFollowUp || "9999-12-31");
        }
      }
    });

    return list;
  }

  function updateFilterChipsUI() {
    const chipOverdue = document.getElementById("chipOverdueOnly");
    const chipToday = document.getElementById("chipTodayOnly");
    const todayQuickBtn = document.getElementById("todayQuickBtn");
    const clearBtn = document.getElementById("clearFiltersBtn");

    chipOverdue.classList.toggle("bg-red-600", filters.overdueOnly);
    chipOverdue.classList.toggle("text-white", filters.overdueOnly);
    chipOverdue.classList.toggle("border-red-600", filters.overdueOnly);

    chipToday.classList.toggle("bg-[#F39C12]", filters.todayOnly);
    chipToday.classList.toggle("text-white", filters.todayOnly);
    chipToday.classList.toggle("border-[#F39C12]", filters.todayOnly);

    todayQuickBtn.classList.toggle("border-[#F39C12]", filters.todayOnly);
    todayQuickBtn.classList.toggle("bg-amber-500/15", filters.todayOnly);

    const hasActive =
      filters.search.trim() !== "" ||
      filters.repId !== "all" ||
      filters.stage !== "all" ||
      filters.area !== "all" ||
      filters.source !== "all" ||
      filters.priority !== "all" ||
      filters.overdueOnly ||
      filters.todayOnly;

    clearBtn.classList.toggle("hidden", !hasActive);
  }

  // ==================== RENDER LEADS (TABLE OR KANBAN) ====================
  function renderLeadsSection() {
    updateFilterChipsUI();
    const list = getFilteredLeads();
    document.getElementById("resultsCountLabel").textContent =
      `عرض ${list.length.toLocaleString("ar-EG")} من ${state.leads.length.toLocaleString("ar-EG")} عميل`;

    document.getElementById("tableViewWrapper").classList.toggle("hidden", currentView !== "table");
    document.getElementById("kanbanViewWrapper").classList.toggle("hidden", currentView !== "kanban");
    document.getElementById("viewTableBtn").classList.toggle("active", currentView === "table");
    document.getElementById("viewKanbanBtn").classList.toggle("active", currentView === "kanban");

    if (currentView === "kanban") {
      renderKanbanBoard(list);
    } else {
      renderLeadsTable(list);
    }
  }

  function renderLeadsTable(fullList) {
    const tbody = document.getElementById("leadsTableBody");
    const emptyState = document.getElementById("tableEmptyState");
    const paginationBar = document.getElementById("paginationBar");
    const paginationInfo = document.getElementById("paginationInfo");

    if (fullList.length === 0) {
      tbody.innerHTML = "";
      emptyState.classList.remove("hidden");
      paginationBar.classList.add("hidden");
      return;
    }

    emptyState.classList.add("hidden");

    const list = fullList.slice(0, visibleRowsLimit);
    if (fullList.length > visibleRowsLimit) {
      paginationBar.classList.remove("hidden");
      paginationInfo.textContent = `عرض ${list.length} من أصل ${fullList.length} عميل`;
    } else {
      paginationBar.classList.add("hidden");
    }

    tbody.innerHTML = list
      .map((lead) => {
        const stage = getStageMeta(lead.stage);
        const pri = PRIORITY_META[lead.priority] || PRIORITY_META.medium;
        const overdue = isLeadOverdue(lead);
        const today = isLeadToday(lead);
        const diff = getDaysDiffFromToday(lead.nextFollowUp);
        const noteCount = Array.isArray(lead.notes) ? lead.notes.length : 0;

        let followUpHtml = `<span class="text-xs text-secondary tabular-nums">${formatDateArabic(lead.nextFollowUp)}</span>`;
        if (overdue) {
          followUpHtml = `
            <div class="flex items-center gap-1.5 flex-wrap">
              <span class="text-xs font-bold text-red-600 dark:text-red-400 tabular-nums">${formatDateArabic(lead.nextFollowUp)}</span>
              <span class="px-1.5 py-0.5 rounded text-[10px] font-bold bg-red-600/12 text-red-700 dark:text-red-300">متأخر ${Math.abs(diff)} يوم</span>
            </div>`;
        } else if (today) {
          followUpHtml = `
            <div class="flex items-center gap-1.5 flex-wrap">
              <span class="text-xs font-bold text-amber-600 dark:text-amber-400">اليوم</span>
              <span class="px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-500/15 text-amber-700 dark:text-amber-300 tabular-nums">${formatDateArabic(lead.nextFollowUp)}</span>
            </div>`;
        } else if (isLeadClosed(lead)) {
          followUpHtml = `<span class="text-xs text-muted">—</span>`;
        }

        const quickRescheduleHtml = !isLeadClosed(lead)
          ? `<div class="flex items-center gap-1 mt-1">
               <button type="button" class="reschedule-pill" data-reschedule-id="${lead.id}" data-reschedule-days="1">بكرة</button>
               <button type="button" class="reschedule-pill" data-reschedule-id="${lead.id}" data-reschedule-days="3">+3 أيام</button>
               <button type="button" class="reschedule-pill" data-reschedule-id="${lead.id}" data-reschedule-days="7">+7 أيام</button>
             </div>`
          : "";

        const stageOptions = STAGES.map(
          (s) => `<option value="${s.id}" ${s.id === lead.stage ? "selected" : ""}>${s.label}</option>`
        ).join("");

        return `
          <tr class="${overdue ? "row-overdue" : ""}">
            <td class="px-4 py-3 min-w-[175px]">
              <div class="font-bold text-sm">${escapeHtml(lead.name)}</div>
              <div class="text-xs text-muted tabular-nums mt-0.5" dir="ltr" style="text-align:right;">${escapeHtml(lead.phone)}</div>
            </td>
            <td class="px-4 py-3 whitespace-nowrap">
              <div class="font-semibold text-xs">${escapeHtml(lead.area)}</div>
              <div class="text-[11px] text-muted mt-0.5">${escapeHtml(lead.source || "غير محدد")}</div>
            </td>
            <td class="px-4 py-3 whitespace-nowrap font-bold text-xs tabular-nums">
              ${lead.budget ? formatCurrencyEGP(lead.budget) : '<span class="text-muted">غير محدد</span>'}
            </td>
            <td class="px-4 py-3 whitespace-nowrap">
              <select class="stage-select ${stage.cssClass}" data-inline-stage="${lead.id}" aria-label="تغيير مرحلة العميل">
                ${stageOptions}
              </select>
            </td>
            <td class="px-4 py-3 whitespace-nowrap text-xs font-semibold text-secondary">
              ${escapeHtml(getRepName(lead.repId))}
            </td>
            <td class="px-4 py-3 whitespace-nowrap">
              <span class="px-2 py-0.5 rounded-full text-[11px] font-bold ${pri.classes}">${pri.label}</span>
            </td>
            <td class="px-4 py-3 whitespace-nowrap">
              ${followUpHtml}
              ${quickRescheduleHtml}
            </td>
            <td class="px-4 py-3 whitespace-nowrap">
              <div class="flex items-center justify-center gap-1.5">
                <button
                  type="button"
                  data-wa-picker="${lead.id}"
                  class="btn-whatsapp w-8 h-8 rounded-lg flex items-center justify-center"
                  title="إرسال رسالة واتساب بقالب جاهز"
                >
                  <i data-lucide="message-circle" class="w-4 h-4"></i>
                </button>
                <button
                  type="button"
                  data-action-note="${lead.id}"
                  class="btn-ghost relative w-8 h-8 rounded-lg flex items-center justify-center"
                  title="سجل المتابعة والنشاط"
                >
                  <i data-lucide="history" class="w-3.5 h-3.5 text-[#B08D57]"></i>
                  ${
                    noteCount > 0
                      ? `<span class="absolute -top-1 -left-1 min-w-[16px] h-4 px-1 rounded-full bg-[#B08D57] text-white text-[10px] font-bold flex items-center justify-center tabular-nums">${noteCount}</span>`
                      : ""
                  }
                </button>
                <button
                  type="button"
                  data-action-edit="${lead.id}"
                  class="btn-ghost w-8 h-8 rounded-lg flex items-center justify-center"
                  title="تعديل بيانات العميل"
                >
                  <i data-lucide="pencil" class="w-3.5 h-3.5"></i>
                </button>
                <button
                  type="button"
                  data-action-delete="${lead.id}"
                  class="btn-ghost w-8 h-8 rounded-lg flex items-center justify-center hover:border-red-500/50 hover:text-red-600 dark:hover:text-red-400"
                  title="حذف العميل"
                >
                  <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                </button>
              </div>
            </td>
          </tr>
        `;
      })
      .join("");

    refreshIcons();
  }

  // ==================== KANBAN DRAG & DROP BOARD ====================
  function renderKanbanBoard(list) {
    const board = document.getElementById("kanbanBoard");

    board.innerHTML = STAGES.map((stage) => {
      const colLeads = list.filter((l) => l.stage === stage.id);
      const colVolume = colLeads.reduce((sum, l) => sum + (Number(l.budget) || 0), 0);

      const cardsHtml =
        colLeads.length === 0
          ? `<div class="text-[11px] text-muted text-center py-8 border border-dashed border-theme rounded-xl">اسحب عميلاً هنا</div>`
          : colLeads
              .map((lead) => {
                const pri = PRIORITY_META[lead.priority] || PRIORITY_META.medium;
                const overdue = isLeadOverdue(lead);
                const today = isLeadToday(lead);
                return `
                  <div
                    class="kanban-card ${overdue ? "card-overdue" : ""}"
                    draggable="true"
                    data-kanban-card="${lead.id}"
                  >
                    <div class="flex items-start justify-between gap-2 mb-1.5">
                      <h4 class="font-bold text-xs leading-snug">${escapeHtml(lead.name)}</h4>
                      <span class="px-1.5 py-0.5 rounded-full text-[9px] font-bold shrink-0 ${pri.classes}">${pri.label}</span>
                    </div>
                    <div class="text-[11px] text-muted flex items-center justify-between gap-2 mb-2">
                      <span class="truncate">${escapeHtml(lead.area)}</span>
                      <span class="font-bold text-primary tabular-nums shrink-0">${lead.budget ? formatCompactEGP(lead.budget) : "—"}</span>
                    </div>
                    <div class="flex items-center justify-between text-[10px] pt-2 border-t border-theme">
                      <span class="font-semibold text-[#B08D57] truncate">${escapeHtml(getRepName(lead.repId))}</span>
                      <span class="tabular-nums ${overdue ? "text-red-600 dark:text-red-400 font-bold" : today ? "text-amber-600 dark:text-amber-400 font-bold" : "text-muted"}">
                        ${isLeadClosed(lead) ? "—" : overdue ? "متأخر" : today ? "اليوم" : formatDateArabic(lead.nextFollowUp)}
                      </span>
                    </div>
                    <div class="flex items-center justify-end gap-1 mt-2">
                      <button type="button" data-wa-picker="${lead.id}" class="btn-whatsapp w-6 h-6 rounded flex items-center justify-center" title="واتساب">
                        <i data-lucide="message-circle" class="w-3 h-3"></i>
                      </button>
                      <button type="button" data-action-note="${lead.id}" class="btn-ghost w-6 h-6 rounded flex items-center justify-center" title="الملاحظات">
                        <i data-lucide="history" class="w-3 h-3 text-[#B08D57]"></i>
                      </button>
                      <button type="button" data-action-edit="${lead.id}" class="btn-ghost w-6 h-6 rounded flex items-center justify-center" title="تعديل">
                        <i data-lucide="pencil" class="w-3 h-3"></i>
                      </button>
                    </div>
                  </div>
                `;
              })
              .join("");

      return `
        <div class="kanban-column" data-kanban-stage="${stage.id}">
          <div class="px-3.5 py-3 border-b border-theme flex items-center justify-between gap-2">
            <div class="flex items-center gap-2 min-w-0">
              <span class="w-2.5 h-2.5 rounded-full shrink-0" style="background:${stage.color};"></span>
              <span class="font-extrabold text-xs truncate">${stage.label}</span>
              <span class="px-1.5 py-0.5 rounded-full text-[10px] font-bold surface-card tabular-nums">${colLeads.length}</span>
            </div>
            <span class="text-[10px] text-muted font-bold tabular-nums shrink-0">${colVolume > 0 ? formatCompactEGP(colVolume) : ""}</span>
          </div>
          <div class="kanban-dropzone">
            ${cardsHtml}
          </div>
        </div>
      `;
    }).join("");

    // Bind HTML5 Drag & Drop events
    board.querySelectorAll("[data-kanban-card]").forEach((card) => {
      card.addEventListener("dragstart", (e) => {
        draggedLeadId = card.dataset.kanbanCard;
        card.classList.add("dragging");
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", draggedLeadId);
      });
      card.addEventListener("dragend", () => {
        card.classList.remove("dragging");
        board.querySelectorAll(".kanban-column").forEach((col) => col.classList.remove("drag-over"));
        draggedLeadId = null;
      });
    });

    board.querySelectorAll(".kanban-column").forEach((col) => {
      col.addEventListener("dragover", (e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        col.classList.add("drag-over");
      });
      col.addEventListener("dragleave", (e) => {
        if (!col.contains(e.relatedTarget)) {
          col.classList.remove("drag-over");
        }
      });
      col.addEventListener("drop", (e) => {
        e.preventDefault();
        col.classList.remove("drag-over");
        const id = e.dataTransfer.getData("text/plain") || draggedLeadId;
        const targetStage = col.dataset.kanbanStage;
        if (id && targetStage) {
          handleStageChange(id, targetStage);
        }
      });
    });

    refreshIcons();
  }

  // ==================== OVERDUE ALERTS TAB ====================
  function renderOverdueTab() {
    const container = document.getElementById("overdueListContainer");
    const emptyState = document.getElementById("overdueEmptyState");

    const list = state.leads
      .filter((lead) => {
        if (!isLeadOverdue(lead)) return false;
        if (filters.overdueTabRep !== "all" && lead.repId !== filters.overdueTabRep) return false;
        return true;
      })
      .sort((a, b) => (a.nextFollowUp || "").localeCompare(b.nextFollowUp || ""));

    if (list.length === 0) {
      container.innerHTML = "";
      emptyState.classList.remove("hidden");
      return;
    }

    emptyState.classList.add("hidden");

    container.innerHTML = list
      .map((lead) => {
        const daysOverdue = Math.abs(getDaysDiffFromToday(lead.nextFollowUp) || 0);
        const stage = getStageMeta(lead.stage);
        const latestNote = lead.notes && lead.notes.length > 0 ? lead.notes[lead.notes.length - 1].text : "لا توجد ملاحظات مسجلة بعد.";

        const stageOptions = STAGES.map(
          (s) => `<option value="${s.id}" ${s.id === lead.stage ? "selected" : ""}>${s.label}</option>`
        ).join("");

        return `
          <div class="surface-card rounded-2xl p-4 sm:p-5 border-r-4 border-r-red-600 flex flex-col justify-between gap-3.5">
            <div class="flex items-start justify-between gap-3">
              <div class="min-w-0">
                <div class="flex items-center gap-2 flex-wrap">
                  <h3 class="font-extrabold text-base truncate">${escapeHtml(lead.name)}</h3>
                  <span class="px-2 py-0.5 rounded-full text-[11px] font-bold bg-red-600 text-white tabular-nums shrink-0">
                    متأخر ${daysOverdue} ${daysOverdue === 1 ? "يوم" : daysOverdue === 2 ? "يومين" : "أيام"}
                  </span>
                </div>
                <div class="text-xs text-muted mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span dir="ltr" class="tabular-nums font-semibold text-secondary">${escapeHtml(lead.phone)}</span>
                  <span>•</span>
                  <span>${escapeHtml(lead.area)}</span>
                  <span>•</span>
                  <span class="font-bold text-[#B08D57]">${escapeHtml(getRepName(lead.repId))}</span>
                </div>
              </div>
              <span class="text-xs font-bold tabular-nums shrink-0">${lead.budget ? formatCompactEGP(lead.budget) : ""}</span>
            </div>

            <div class="p-3 rounded-xl surface-subtle text-xs text-secondary leading-relaxed">
              <span class="font-bold text-primary">آخر تحديث:</span> ${escapeHtml(latestNote)}
            </div>

            <!-- Quick Reschedule Pills -->
            <div class="flex items-center justify-between gap-2 flex-wrap">
              <div class="flex items-center gap-1.5">
                <span class="text-[11px] font-bold text-muted">تأجيل سريع:</span>
                <button type="button" class="reschedule-pill" data-reschedule-id="${lead.id}" data-reschedule-days="1">بكرة</button>
                <button type="button" class="reschedule-pill" data-reschedule-id="${lead.id}" data-reschedule-days="3">+3 أيام</button>
                <button type="button" class="reschedule-pill" data-reschedule-id="${lead.id}" data-reschedule-days="7">الأسبوع الجاي</button>
              </div>
              <span class="text-[11px] text-muted tabular-nums">كان مجدول: ${formatDateArabic(lead.nextFollowUp)}</span>
            </div>

            <div class="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-theme">
              <select class="stage-select ${stage.cssClass}" data-inline-stage="${lead.id}">
                ${stageOptions}
              </select>

              <div class="flex items-center gap-1.5">
                <button
                  type="button"
                  data-wa-picker="${lead.id}"
                  class="btn-whatsapp h-8 px-3 rounded-lg flex items-center gap-1.5 text-xs font-bold"
                >
                  <i data-lucide="message-circle" class="w-3.5 h-3.5"></i>
                  <span>قوالب واتساب</span>
                </button>
                <button
                  type="button"
                  data-action-note="${lead.id}"
                  class="btn-bronze h-8 px-3 rounded-lg text-xs font-bold flex items-center gap-1"
                >
                  <i data-lucide="history" class="w-3.5 h-3.5"></i>
                  <span>السجل</span>
                </button>
              </div>
            </div>
          </div>
        `;
      })
      .join("");

    refreshIcons();
  }

  // ==================== ANALYTICS & CHARTS ====================
  function computeRepStats() {
    return state.reps
      .map((rep) => {
        const repLeads = state.leads.filter((l) => l.repId === rep.id);
        const total = repLeads.length;
        const active = repLeads.filter((l) => !isLeadClosed(l)).length;
        const meetings = repLeads.filter((l) => l.stage === "meeting").length;
        const overdue = repLeads.filter(isLeadOverdue).length;
        const wonLeads = repLeads.filter((l) => l.stage === "won");
        const won = wonLeads.length;
        const volume = wonLeads.reduce((sum, l) => sum + (Number(l.budget) || 0), 0);
        const conv = total > 0 ? (won / total) * 100 : 0;
        return { rep, total, active, meetings, overdue, won, volume, conv };
      })
      .sort((a, b) => {
        if (b.won !== a.won) return b.won - a.won;
        if (b.conv !== a.conv) return b.conv - a.conv;
        return b.total - a.total;
      });
  }

  function renderLeaderboard() {
    const tbody = document.getElementById("leaderboardTableBody");
    const stats = computeRepStats();

    if (stats.length === 0) {
      tbody.innerHTML = `<tr><td colspan="10" class="px-4 py-8 text-center text-muted text-xs">لا يوجد مندوبين مسجلين حالياً.</td></tr>`;
      return;
    }

    tbody.innerHTML = stats
      .map((row, idx) => {
        const isActive = row.rep.is_active !== false;
        const rankBadge =
          idx === 0
            ? `<span class="w-7 h-7 rounded-full inline-flex items-center justify-center bg-[#F39C12]/20 text-[#B45309] dark:text-[#FBBF24] font-extrabold text-xs">1</span>`
            : idx === 1
            ? `<span class="w-7 h-7 rounded-full inline-flex items-center justify-center bg-zinc-400/20 text-secondary font-extrabold text-xs">2</span>`
            : idx === 2
            ? `<span class="w-7 h-7 rounded-full inline-flex items-center justify-center bg-[#B08D57]/20 text-[#B08D57] font-extrabold text-xs">3</span>`
            : `<span class="text-xs font-bold text-muted tabular-nums">${idx + 1}</span>`;

        return `
          <tr class="${isActive ? "" : "opacity-70"}">
            <td class="px-4 py-3.5 text-center">${rankBadge}</td>
            <td class="px-4 py-3.5 font-bold whitespace-nowrap">
              ${escapeHtml(row.rep.name)}
              ${!isActive ? '<span class="mr-1.5 text-[10px] px-1.5 py-0.5 rounded bg-zinc-500/15 text-muted">موقوف</span>' : ""}
            </td>
            <td class="px-4 py-3.5 text-center">
              <button
                type="button"
                class="switch-track ${isActive ? "active" : ""}"
                data-toggle-rep-active="${row.rep.id}"
                title="${isActive ? "إيقاف المندوب من التوزيع التلقائي" : "تفعيل المندوب في التوزيع التلقائي"}"
                aria-label="تبديل حالة التفعيل"
              >
                <span class="switch-thumb"></span>
              </button>
            </td>
            <td class="px-4 py-3.5 text-center tabular-nums font-semibold">${row.total}</td>
            <td class="px-4 py-3.5 text-center tabular-nums text-secondary">${row.active}</td>
            <td class="px-4 py-3.5 text-center tabular-nums font-semibold text-[#B08D57]">${row.meetings}</td>
            <td class="px-4 py-3.5 text-center tabular-nums ${row.overdue > 0 ? "text-red-600 dark:text-red-400 font-bold" : "text-muted"}">${row.overdue}</td>
            <td class="px-4 py-3.5 text-center tabular-nums font-extrabold text-emerald-600 dark:text-emerald-400">${row.won}</td>
            <td class="px-4 py-3.5 text-center tabular-nums font-bold text-xs whitespace-nowrap">${formatCompactEGP(row.volume)}</td>
            <td class="px-4 py-3.5 text-center tabular-nums">
              <div class="inline-flex items-center gap-2">
                <span class="font-bold text-xs">${row.conv.toFixed(1)}%</span>
                <div class="w-14 h-1.5 rounded-full overflow-hidden hidden sm:block" style="background: var(--bg-card-subtle);">
                  <div class="h-full rounded-full bg-emerald-500" style="width:${Math.min(100, row.conv)}%;"></div>
                </div>
              </div>
            </td>
          </tr>
        `;
      })
      .join("");
  }

  function renderCharts() {
    if (!window.Chart) return;
    const isDark = document.documentElement.classList.contains("dark");
    const textColor = isDark ? "#e5e0d8" : "#27272a";
    const gridColor = isDark ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.06)";

    Chart.defaults.font.family = "Cairo, sans-serif";
    Chart.defaults.color = textColor;

    // 1. Rep Performance Bar Chart
    const repStats = computeRepStats();
    const barCtx = document.getElementById("repPerformanceChart");
    if (repChartInstance) repChartInstance.destroy();
    repChartInstance = new Chart(barCtx, {
      type: "bar",
      data: {
        labels: repStats.map((r) => r.rep.name),
        datasets: [
          {
            label: "إجمالي العملاء",
            data: repStats.map((r) => r.total),
            backgroundColor: isDark ? "rgba(198, 161, 104, 0.85)" : "rgba(176, 141, 87, 0.85)",
            borderRadius: 6,
            maxBarThickness: 36,
          },
          {
            label: "صفقات مغلقة",
            data: repStats.map((r) => r.won),
            backgroundColor: isDark ? "rgba(52, 211, 153, 0.85)" : "rgba(5, 150, 105, 0.85)",
            borderRadius: 6,
            maxBarThickness: 36,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { position: "top", align: "start", labels: { usePointStyle: true, boxWidth: 10, padding: 16 } },
          tooltip: { rtl: true, textDirection: "rtl", padding: 10 },
        },
        scales: {
          x: { grid: { display: false }, ticks: { color: textColor, font: { weight: "600" } } },
          y: { beginAtZero: true, grid: { color: gridColor }, ticks: { stepSize: 1, precision: 0, color: textColor } },
        },
      },
    });

    // 2. Doughnut Chart: Area / Source
    const counts = {};
    state.leads.forEach((l) => {
      const key = chartDistMode === "area" ? (l.area || "غير محدد").trim() : (l.source || "غير محدد").trim();
      counts[key] = (counts[key] || 0) + 1;
    });
    const entries = Object.entries(counts).sort((a, b) => b[1] - a[1]);
    const palette = ["#B08D57", "#F39C12", "#059669", "#2563EB", "#8B5CF6", "#EC4899", "#0EA5E9", "#71717A"];

    const doughCtx = document.getElementById("distributionChart");
    if (distChartInstance) distChartInstance.destroy();
    distChartInstance = new Chart(doughCtx, {
      type: "doughnut",
      data: {
        labels: entries.length ? entries.map((e) => e[0]) : ["لا توجد بيانات"],
        datasets: [
          {
            data: entries.length ? entries.map((e) => e[1]) : [1],
            backgroundColor: entries.length ? palette.slice(0, entries.length) : ["#9ca3af"],
            borderWidth: 2,
            borderColor: isDark ? "#1a1816" : "#ffffff",
            hoverOffset: 6,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: "62%",
        plugins: {
          legend: { position: "bottom", labels: { usePointStyle: true, boxWidth: 10, padding: 12, color: textColor, font: { size: 11 } } },
          tooltip: { rtl: true, textDirection: "rtl" },
        },
      },
    });

    // 3. Area Distribution Horizontal/Vertical Bar Chart
    const areaMap = {};
    state.leads.forEach((l) => {
      const a = (l.area || "غير محدد").trim();
      if (!areaMap[a]) areaMap[a] = { total: 0, won: 0 };
      areaMap[a].total += 1;
      if (l.stage === "won") areaMap[a].won += 1;
    });
    const areaEntries = Object.entries(areaMap).sort((a, b) => b[1].total - a[1].total);

    const areaCtx = document.getElementById("areaBarChart");
    if (areaBarChartInstance) areaBarChartInstance.destroy();
    areaBarChartInstance = new Chart(areaCtx, {
      type: "bar",
      data: {
        labels: areaEntries.map((e) => e[0]),
        datasets: [
          {
            label: "إجمالي العملاء",
            data: areaEntries.map((e) => e[1].total),
            backgroundColor: isDark ? "rgba(245, 166, 35, 0.8)" : "rgba(243, 156, 18, 0.8)",
            borderRadius: 6,
            maxBarThickness: 40,
          },
          {
            label: "تم التعاقد",
            data: areaEntries.map((e) => e[1].won),
            backgroundColor: isDark ? "rgba(52, 211, 153, 0.85)" : "rgba(5, 150, 105, 0.85)",
            borderRadius: 6,
            maxBarThickness: 40,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { position: "top", align: "start", labels: { usePointStyle: true, boxWidth: 10, padding: 14 } },
          tooltip: { rtl: true, textDirection: "rtl" },
        },
        scales: {
          x: { grid: { display: false }, ticks: { color: textColor, font: { weight: "600" } } },
          y: { beginAtZero: true, grid: { color: gridColor }, ticks: { stepSize: 1, precision: 0, color: textColor } },
        },
      },
    });
  }

  function renderAnalyticsTab() {
    renderLeaderboard();
    renderCharts();
  }

  // ==================== FULL RENDER ====================
  function renderAll() {
    populateDynamicSelects();
    renderKPIs();
    renderLeadsSection();
    renderOverdueTab();
    if (activeTab === "analytics") renderAnalyticsTab();
  }

  // ==================== TAB SWITCHING ====================
  function switchTab(tabName) {
    activeTab = tabName;
    document.querySelectorAll(".tab-btn").forEach((btn) => btn.classList.toggle("active", btn.dataset.tab === tabName));
    document.getElementById("tab-overview").classList.toggle("hidden", tabName !== "overview");
    document.getElementById("tab-overdue").classList.toggle("hidden", tabName !== "overdue");
    document.getElementById("tab-analytics").classList.toggle("hidden", tabName !== "analytics");

    if (tabName === "overdue") renderOverdueTab();
    else if (tabName === "analytics") renderAnalyticsTab();
    else renderLeadsSection();
    refreshIcons();
  }

  // ==================== WHATSAPP TEMPLATE POPOVER ====================
  function openWaPopover(leadId, triggerBtn) {
    const lead = state.leads.find((l) => l.id === leadId);
    if (!lead) return;
    currentWaLeadId = leadId;

    const popover = document.getElementById("waTemplatePopover");
    const list = document.getElementById("waTemplateList");

    list.innerHTML = WHATSAPP_TEMPLATES.map(
      (tpl) => `
        <a
          href="${buildWhatsAppUrlFromTemplate(lead, tpl)}"
          target="_blank"
          rel="noopener noreferrer"
          class="flex items-start gap-2.5 p-2 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 transition"
          data-wa-template-link="1"
        >
          <div class="w-7 h-7 rounded-md bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0 mt-0.5">
            <i data-lucide="${tpl.icon}" class="w-3.5 h-3.5"></i>
          </div>
          <div class="min-w-0">
            <div class="text-xs font-bold">${tpl.title}</div>
            <div class="text-[10px] text-muted leading-tight">${tpl.desc}</div>
          </div>
        </a>
      `
    ).join("");

    popover.classList.remove("hidden");
    refreshIcons();

    const rect = triggerBtn.getBoundingClientRect();
    const popWidth = 260;
    let left = rect.left;
    if (left + popWidth > window.innerWidth - 12) left = window.innerWidth - popWidth - 12;
    if (left < 12) left = 12;

    let top = rect.bottom + 6;
    if (top + 220 > window.innerHeight) top = Math.max(12, rect.top - 210);

    popover.style.left = `${left}px`;
    popover.style.top = `${top}px`;
  }

  function closeWaPopover() {
    document.getElementById("waTemplatePopover").classList.add("hidden");
    currentWaLeadId = null;
  }

  // ==================== LEAD CRUD + DUPLICATE PREVENTION ====================
  function updateDuplicatePhoneWarningUI() {
    const phoneInput = document.getElementById("leadPhone").value;
    const editingId = document.getElementById("leadId").value || null;
    const norm = normalizeEgyptianPhone(phoneInput);
    const hint = document.getElementById("normalizedPhoneHint");
    const warning = document.getElementById("duplicatePhoneWarning");
    const details = document.getElementById("duplicatePhoneDetails");

    if (norm && phoneInput.trim() !== "") {
      hint.classList.remove("hidden");
      hint.textContent = `الرقم الموحّد: ${norm}`;
    } else {
      hint.classList.add("hidden");
    }

    const dup = findDuplicateLeadByPhone(phoneInput, editingId);
    if (dup) {
      warning.classList.remove("hidden");
      details.textContent = `هذا الرقم مسجل بالفعل للعميل «${dup.name}» والمسند إلى المندوب «${getRepName(dup.repId)}» (المرحلة: ${getStageMeta(dup.stage).label}).`;
    } else {
      warning.classList.add("hidden");
    }
    refreshIcons();
    return dup;
  }

  function openAddLeadModal() {
    document.getElementById("leadForm").reset();
    document.getElementById("leadId").value = "";
    document.getElementById("duplicatePhoneWarning").classList.add("hidden");
    document.getElementById("normalizedPhoneHint").classList.add("hidden");
    document.getElementById("leadModalTitle").innerHTML =
      `<i data-lucide="user-plus" class="w-5 h-5 text-[#B08D57]"></i><span>إضافة عميل جديد</span>`;
    document.getElementById("initialNoteGroup").classList.remove("hidden");
    document.getElementById("leadNextFollowUp").value = addDaysISO(1);
    document.getElementById("leadStage").value = "new";
    document.getElementById("leadPriority").value = "medium";
    const rrRep = getNextRoundRobinRepId();
    if (rrRep) document.getElementById("leadRep").value = rrRep;
    openModal("leadModal");
  }

  function openEditLeadModal(leadId) {
    const lead = state.leads.find((l) => l.id === leadId);
    if (!lead) return;
    document.getElementById("leadId").value = lead.id;
    document.getElementById("leadName").value = lead.name || "";
    document.getElementById("leadPhone").value = normalizeEgyptianPhone(lead.phone) || lead.phone || "";
    document.getElementById("leadArea").value = lead.area || "";
    document.getElementById("leadBudget").value = lead.budget || "";
    document.getElementById("leadStage").value = lead.stage || "new";
    document.getElementById("leadRep").value = lead.repId || "";
    document.getElementById("leadPriority").value = lead.priority || "medium";
    document.getElementById("leadNextFollowUp").value = lead.nextFollowUp || "";
    document.getElementById("leadSource").value = lead.source || "إعلانات فيسبوك";
    document.getElementById("leadInitialNote").value = "";
    document.getElementById("initialNoteGroup").classList.add("hidden");
    document.getElementById("leadModalTitle").innerHTML =
      `<i data-lucide="pencil" class="w-5 h-5 text-[#B08D57]"></i><span>تعديل بيانات العميل</span>`;
    updateDuplicatePhoneWarningUI();
    openModal("leadModal");
  }

  async function handleSaveLead(e) {
    e.preventDefault();
    const submitBtn = document.getElementById("saveLeadSubmitBtn");
    const id = document.getElementById("leadId").value;
    const rawPhone = document.getElementById("leadPhone").value.trim();
    const normalizedPhone = normalizeEgyptianPhone(rawPhone);

    if (!normalizedPhone || normalizedPhone.length < 10) {
      showToast("يرجى إدخال رقم هاتف مصري صحيح (مثال: 01012345678).", "error");
      return;
    }

    // Duplicate prevention
    const dup = findDuplicateLeadByPhone(normalizedPhone, id || null);
    if (dup) {
      updateDuplicatePhoneWarningUI();
      showToast(`رقم الهاتف مكرر للعميل «${dup.name}» (${getRepName(dup.repId)}).`, "error");
      return;
    }

    const payload = {
      name: document.getElementById("leadName").value.trim(),
      phone: normalizedPhone,
      area: document.getElementById("leadArea").value.trim(),
      budget: Number(document.getElementById("leadBudget").value) || 0,
      stage: document.getElementById("leadStage").value,
      repId: document.getElementById("leadRep").value || getNextRoundRobinRepId(),
      priority: document.getElementById("leadPriority").value,
      nextFollowUp: document.getElementById("leadNextFollowUp").value || getTodayISO(),
      source: document.getElementById("leadSource").value,
    };

    if (!payload.name || !payload.area) {
      showToast("يرجى إدخال الاسم والمنطقة.", "error");
      return;
    }

    await withButtonLoading(submitBtn, async () => {
      if (id) {
        const idx = state.leads.findIndex((l) => l.id === id);
        if (idx !== -1) {
          const prev = state.leads[idx];
          const updated = { ...prev, ...payload };
          state.leads[idx] = updated;

          // Automatic Audit Trail logs
          if (prev.stage !== payload.stage) {
            recordNote(
              updated,
              `تم تغيير الحالة من «${getStageMeta(prev.stage).label}» إلى «${getStageMeta(payload.stage).label}» بواسطة ${CURRENT_ACTOR}`,
              "system"
            );
          }
          if (prev.repId !== payload.repId) {
            recordNote(
              updated,
              `تم تحويل العميل من «${getRepName(prev.repId)}» إلى «${getRepName(payload.repId)}» بواسطة ${CURRENT_ACTOR}`,
              "system"
            );
          }
          if ((prev.nextFollowUp || "") !== (payload.nextFollowUp || "")) {
            recordNote(
              updated,
              `تم تحديث موعد المتابعة القادمة إلى ${formatDateArabic(payload.nextFollowUp)} بواسطة ${CURRENT_ACTOR}`,
              "system"
            );
          }

          if (isCloudMode && supabaseClient) {
            await cloudUpdateLead(id, {
              name: updated.name,
              phone: updated.phone,
              area: updated.area,
              budget: updated.budget,
              stage: updated.stage,
              rep_id: updated.repId || null,
              priority: updated.priority,
              source: updated.source,
              next_follow_up: updated.nextFollowUp || null,
            });
          }
          showToast("تم تحديث بيانات العميل بنجاح.");
        }
      } else {
        const initialNote = document.getElementById("leadInitialNote").value.trim();
        const newLead = {
          id: generateId("ld"),
          ...payload,
          createdAt: getTodayISO(),
          notes: [],
        };

        if (isCloudMode && supabaseClient) {
          const { data, error } = await supabaseClient
            .from("leads")
            .insert({
              name: newLead.name,
              phone: newLead.phone,
              area: newLead.area,
              budget: newLead.budget,
              stage: newLead.stage,
              rep_id: newLead.repId || null,
              priority: newLead.priority,
              source: newLead.source,
              next_follow_up: newLead.nextFollowUp || null,
            })
            .select()
            .single();
          if (error) throw error;
          newLead.id = data.id;
        }

        recordNote(newLead, `تم إضافة العميل وإسناده إلى «${getRepName(newLead.repId)}» بواسطة ${CURRENT_ACTOR}`, "system");
        if (initialNote) recordNote(newLead, initialNote, "manual");
        state.leads.unshift(newLead);
        showToast("تم إضافة العميل الجديد بنجاح.");
      }

      saveLocalState();
      closeModal("leadModal");
      renderAll();
    });
  }

  async function handleDeleteLead(leadId) {
    const lead = state.leads.find((l) => l.id === leadId);
    if (!lead) return;
    if (!confirm(`هل أنت متأكد من حذف العميل «${lead.name}»؟`)) return;
    try {
      if (isCloudMode && supabaseClient) {
        const { error } = await supabaseClient.from("leads").delete().eq("id", leadId);
        if (error) throw error;
      }
      state.leads = state.leads.filter((l) => l.id !== leadId);
      saveLocalState();
      renderAll();
      showToast("تم حذف العميل.", "info");
    } catch (err) {
      showToast(`فشل الحذف: ${err.message}`, "error");
    }
  }

  async function handleStageChange(leadId, newStage) {
    const lead = state.leads.find((l) => l.id === leadId);
    if (!lead || lead.stage === newStage) return;
    const oldLabel = getStageMeta(lead.stage).label;
    const newLabel = getStageMeta(newStage).label;
    lead.stage = newStage;

    recordNote(lead, `تم تغيير الحالة من «${oldLabel}» إلى «${newLabel}» بواسطة ${CURRENT_ACTOR}`, "system");

    try {
      if (isCloudMode && supabaseClient) {
        await cloudUpdateLead(lead.id, { stage: newStage });
      }
      saveLocalState();
      renderAll();
      showToast(`تم نقل «${lead.name}» إلى مرحلة «${newLabel}».`);
    } catch (err) {
      showToast(`تعذّر تحديث المرحلة: ${err.message}`, "error");
    }
  }

  async function handleQuickReschedule(leadId, addDays) {
    const lead = state.leads.find((l) => l.id === leadId);
    if (!lead) return;
    const newDate = addDaysISO(Number(addDays));
    lead.nextFollowUp = newDate;
    const label = addDays === 1 ? "بكرة" : addDays === 3 ? "بعد 3 أيام" : "الأسبوع الجاي";

    recordNote(lead, `تم تأجيل موعد المتابعة إلى ${formatDateArabic(newDate)} (${label}) بواسطة ${CURRENT_ACTOR}`, "system");

    try {
      if (isCloudMode && supabaseClient) {
        await cloudUpdateLead(lead.id, { next_follow_up: newDate });
      }
      saveLocalState();
      renderAll();
      showToast(`تمت جدولة متابعة «${lead.name}» لـ ${label}.`);
    } catch (err) {
      showToast(`تعذّر تحديث الموعد: ${err.message}`, "error");
    }
  }

  // ==================== NOTES & ACTIVITY AUDIT LOG MODAL ====================
  function openNotesModal(leadId) {
    const lead = state.leads.find((l) => l.id === leadId);
    if (!lead) return;
    document.getElementById("notesLeadId").value = lead.id;
    document.getElementById("notesModalLeadInfo").textContent = `${lead.name} • ${lead.area} • ${getRepName(lead.repId)}`;
    document.getElementById("newNoteText").value = "";
    document.getElementById("updateFollowUpDate").value = lead.nextFollowUp || "";
    activeNoteFilter = "all";
    updateNoteFilterBtnsUI();
    renderNotesTimeline(lead);
    openModal("notesModal");
  }

  function updateNoteFilterBtnsUI() {
    document.querySelectorAll(".note-filter-btn").forEach((btn) => {
      const isActive = btn.dataset.noteFilter === activeNoteFilter;
      btn.classList.toggle("bg-[#B08D57]", isActive);
      btn.classList.toggle("text-white", isActive);
      btn.classList.toggle("text-secondary", !isActive);
    });
  }

  function renderNotesTimeline(lead) {
    const container = document.getElementById("notesTimeline");
    let notes = Array.isArray(lead.notes) ? [...lead.notes].reverse() : [];
    if (activeNoteFilter !== "all") {
      notes = notes.filter((n) => (n.noteType || "manual") === activeNoteFilter);
    }

    if (notes.length === 0) {
      container.innerHTML = `<div class="text-xs text-muted text-center py-6 surface-subtle rounded-xl">لا توجد سجلات مطابقة لهذا التصنيف بعد.</div>`;
      return;
    }

    container.innerHTML = notes
      .map((n) => {
        const isSys = n.noteType === "system";
        return `
          <div class="p-3 rounded-xl space-y-1.5 ${isSys ? "note-entry-system" : "note-entry-manual"}">
            <div class="flex items-start gap-2">
              <i data-lucide="${isSys ? "activity" : "message-square"}" class="w-3.5 h-3.5 shrink-0 mt-0.5 ${isSys ? "text-muted" : "text-[#B08D57]"}"></i>
              <p class="text-xs leading-relaxed ${isSys ? "italic" : "font-medium"}">${escapeHtml(n.text)}</p>
            </div>
            <div class="flex items-center justify-between text-[10px] text-muted">
              <span class="px-1.5 py-0.5 rounded surface-subtle font-bold">${isSys ? "سجل نظام" : "ملاحظة يدوية"}</span>
              <span class="tabular-nums flex items-center gap-1">
                <i data-lucide="clock" class="w-3 h-3"></i>
                ${escapeHtml(n.timestamp || "")}
              </span>
            </div>
          </div>
        `;
      })
      .join("");
    refreshIcons();
  }

  async function handleAddNote(e) {
    e.preventDefault();
    const btn = document.getElementById("addNoteSubmitBtn");
    const leadId = document.getElementById("notesLeadId").value;
    const text = document.getElementById("newNoteText").value.trim();
    const nextDate = document.getElementById("updateFollowUpDate").value;
    const lead = state.leads.find((l) => l.id === leadId);
    if (!lead || !text) return;

    await withButtonLoading(btn, async () => {
      recordNote(lead, text, "manual");
      if (nextDate && nextDate !== lead.nextFollowUp) {
        lead.nextFollowUp = nextDate;
        recordNote(lead, `تم تحديث موعد المتابعة القادمة إلى ${formatDateArabic(nextDate)} بواسطة ${CURRENT_ACTOR}`, "system");
        if (isCloudMode && supabaseClient) {
          await cloudUpdateLead(lead.id, { next_follow_up: nextDate });
        }
      }
      saveLocalState();
      document.getElementById("newNoteText").value = "";
      renderNotesTimeline(lead);
      renderAll();
      showToast("تم حفظ ملاحظة المتابعة بنجاح.");
    });
  }

  // ==================== EXPORT / IMPORT / RESET ====================
  function triggerDownload(content, filename, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function exportCSV() {
    const headers = [
      "الاسم", "الهاتف", "المنطقة", "الميزانية (ج.م)", "المرحلة",
      "مندوب المبيعات", "الأولوية", "مصدر العميل", "تاريخ المتابعة القادمة", "عدد السجلات", "آخر تحديث",
    ];
    const esc = (val) => `"${String(val ?? "").replace(/"/g, '""')}"`;
    const rows = state.leads.map((l) => {
      const last = l.notes && l.notes.length ? l.notes[l.notes.length - 1].text : "";
      return [
        l.name, normalizeEgyptianPhone(l.phone), l.area, l.budget || 0,
        getStageMeta(l.stage).label, getRepName(l.repId), PRIORITY_META[l.priority]?.label || "متوسطة",
        l.source || "", l.nextFollowUp || "", (l.notes || []).length, last,
      ].map(esc).join(",");
    });
    triggerDownload("\uFEFF" + [headers.map(esc).join(","), ...rows].join("\r\n"), `realestate-leads-${getTodayISO()}.csv`, "text/csv;charset=utf-8;");
    showToast("تم تصدير ملف CSV متوافق مع Excel.");
  }

  function exportJSON() {
    triggerDownload(JSON.stringify({ exportedAt: new Date().toISOString(), version: 2, data: state }, null, 2), `realestate-backup-${getTodayISO()}.json`, "application/json");
    showToast("تم تصدير النسخة الاحتياطية JSON.");
  }

  function importJSONFile(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        const candidate = parsed.data && parsed.data.leads ? parsed.data : parsed;
        if (!candidate || !Array.isArray(candidate.leads) || !Array.isArray(candidate.reps)) {
          throw new Error("Invalid backup structure");
        }
        state = {
          reps: candidate.reps.map((r) => ({ ...r, is_active: r.is_active !== false })),
          leads: candidate.leads.map((l) => ({ ...l, phone: normalizeEgyptianPhone(l.phone) || l.phone })),
          target: candidate.target || { amount: 25000000, deals: 8 },
        };
        saveLocalState();
        renderAll();
        showToast(`تم استيراد ${state.leads.length} عميل بنجاح.`);
      } catch (err) {
        console.error(err);
        showToast("ملف JSON غير صالح أو تالف.", "error");
      }
    };
    reader.readAsText(file, "UTF-8");
  }

  function resetSampleData() {
    if (!confirm("هل تريد إعادة تعيين جميع البيانات إلى البيانات التجريبية؟")) return;
    state = buildSampleData();
    saveLocalState();
    renderAll();
    showToast("تمت إعادة تعيين البيانات التجريبية.", "info");
  }

  // ==================== QUICK PASTE WITH NORMALIZATION & DEDUP ====================
  function parsePasteText(raw) {
    const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const seenInBatch = new Set();
    const results = [];

    for (const line of lines) {
      const delimiter = line.includes("\t") ? "\t" : line.includes(";") ? ";" : ",";
      const cols = line.split(delimiter).map((c) => c.trim().replace(/^"|"$/g, ""));
      if (cols.length < 2) continue;
      const [name, phoneRaw, area, budgetRaw, statusRaw, repRaw, followUpRaw] = cols;
      if (name === "الاسم" || name.toLowerCase() === "name") continue;

      const phone = normalizeEgyptianPhone(phoneRaw);
      const existingDup = findDuplicateLeadByPhone(phone);
      const batchDup = phone && seenInBatch.has(phone);
      if (phone) seenInBatch.add(phone);

      const budget = Number(String(budgetRaw || "").replace(/[^\d.]/g, "")) || 0;
      const stage = mapStatusInputToStageId(statusRaw);

      let repId = "";
      if (repRaw) {
        const match = state.reps.find((r) => r.name.trim() === repRaw.trim());
        if (match) repId = match.id;
      }

      results.push({
        name: name || "عميل بدون اسم",
        phone,
        area: area || "الكوامل",
        budget,
        stage,
        repNameRaw: repRaw ? repRaw.trim() : "",
        repId,
        nextFollowUp: parseISODate(followUpRaw) ? followUpRaw.trim() : addDaysISO(1),
        isDuplicate: Boolean(existingDup || batchDup),
        dupReason: existingDup
          ? `مسجل لـ ${existingDup.name} (${getRepName(existingDup.repId)})`
          : batchDup
          ? "مكرر داخل النص الملصق"
          : "",
      });
    }
    return results;
  }

  function updatePastePreview() {
    parsedPasteLeads = parsePasteText(document.getElementById("pasteTextarea").value);
    const valid = parsedPasteLeads.filter((r) => !r.isDuplicate);
    const dups = parsedPasteLeads.filter((r) => r.isDuplicate);

    document.getElementById("pastePreviewCount").textContent = `${valid.length} جديد جاهز`;
    const dupEl = document.getElementById("pasteDuplicateCount");
    dupEl.textContent = `${dups.length} مكرر (سيتم تجاهله)`;
    dupEl.classList.toggle("hidden", dups.length === 0);

    const confirmBtn = document.getElementById("confirmPasteImportBtn");
    confirmBtn.disabled = valid.length === 0;

    const box = document.getElementById("pastePreviewBox");
    const tbody = document.getElementById("pastePreviewBody");
    if (parsedPasteLeads.length === 0) {
      box.classList.add("hidden");
      tbody.innerHTML = "";
      return;
    }

    box.classList.remove("hidden");
    tbody.innerHTML = parsedPasteLeads
      .slice(0, 60)
      .map(
        (r) => `
          <tr class="${r.isDuplicate ? "row-overdue opacity-75" : ""}">
            <td class="px-3 py-2 whitespace-nowrap">
              ${
                r.isDuplicate
                  ? `<span class="px-1.5 py-0.5 rounded bg-red-600/15 text-red-700 dark:text-red-300 font-bold text-[10px]" title="${escapeHtml(r.dupReason)}">مكرر</span>`
                  : `<span class="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-bold text-[10px]">جديد</span>`
              }
            </td>
            <td class="px-3 py-2 font-bold">${escapeHtml(r.name)}</td>
            <td class="px-3 py-2 tabular-nums" dir="ltr">${escapeHtml(r.phone)}</td>
            <td class="px-3 py-2">${escapeHtml(r.area)}</td>
            <td class="px-3 py-2 tabular-nums">${r.budget ? formatCompactEGP(r.budget) : "—"}</td>
            <td class="px-3 py-2">${getStageMeta(r.stage).label}</td>
            <td class="px-3 py-2">${escapeHtml(r.repNameRaw || "توزيع تلقائي")}</td>
            <td class="px-3 py-2 tabular-nums">${escapeHtml(r.nextFollowUp)}</td>
          </tr>
        `
      )
      .join("");
  }

  async function confirmPasteImport() {
    const valid = parsedPasteLeads.filter((r) => !r.isDuplicate);
    if (valid.length === 0) return;

    const btn = document.getElementById("confirmPasteImportBtn");
    await withButtonLoading(btn, async () => {
      for (const item of valid) {
        let finalRepId = item.repId;
        if (item.repNameRaw && !finalRepId) {
          const newRep = { id: generateId("rep"), name: item.repNameRaw, is_active: true, lastAssignedAt: 0 };
          state.reps.push(newRep);
          finalRepId = newRep.id;
        } else if (!finalRepId) {
          finalRepId = getNextRoundRobinRepId();
        }

        const newLead = {
          id: generateId("ld"),
          name: item.name,
          phone: item.phone,
          area: item.area,
          budget: item.budget,
          stage: item.stage,
          repId: finalRepId,
          priority: item.budget >= 3500000 ? "high" : "medium",
          source: "استيراد Excel",
          nextFollowUp: item.nextFollowUp,
          createdAt: getTodayISO(),
          notes: [],
        };
        recordNote(newLead, `تم الاستيراد من Excel وإسناده إلى «${getRepName(finalRepId)}»`, "system");
        state.leads.unshift(newLead);
      }

      const skipped = parsedPasteLeads.length - valid.length;
      saveLocalState();
      document.getElementById("pasteTextarea").value = "";
      parsedPasteLeads = [];
      updatePastePreview();
      closeModal("pasteModal");
      renderAll();
      showToast(`تم استيراد ${valid.length} عميل${skipped > 0 ? ` وتجاهل ${skipped} مكرر` : ""}.`);
    }, "جاري الاستيراد...");
  }

  // ==================== TARGET & TEAM MANAGEMENT ====================
  function openTargetModal() {
    document.getElementById("targetAmountInput").value = state.target.amount || 0;
    document.getElementById("targetDealsInput").value = state.target.deals || 1;
    openModal("targetModal");
  }

  async function handleSaveTarget(e) {
    e.preventDefault();
    const btn = document.getElementById("saveTargetSubmitBtn");
    await withButtonLoading(btn, async () => {
      state.target = {
        amount: Math.max(0, Number(document.getElementById("targetAmountInput").value) || 0),
        deals: Math.max(1, Number(document.getElementById("targetDealsInput").value) || 1),
      };
      if (isCloudMode && supabaseClient) {
        await supabaseClient.from("app_settings").upsert({
          id: 1,
          target_amount: state.target.amount,
          target_deals: state.target.deals,
        });
      }
      saveLocalState();
      closeModal("targetModal");
      renderKPIs();
      showToast("تم تحديث الهدف الشهري بنجاح.");
    });
  }

  async function toggleRepActive(repId) {
    const rep = state.reps.find((r) => r.id === repId);
    if (!rep) return;
    const nextVal = rep.is_active === false;
    rep.is_active = nextVal;

    try {
      if (isCloudMode && supabaseClient) {
        await supabaseClient.from("profiles").update({ is_active: nextVal }).eq("id", repId);
      }
      saveLocalState();
      renderRepsModalList();
      renderAll();
      showToast(nextVal ? `تم تفعيل المندوب «${rep.name}» في Round-Robin.` : `تم إيقاف «${rep.name}» مؤقتاً عن التوزيع التلقائي.`, "info");
    } catch (err) {
      showToast(`تعذّر التحديث: ${err.message}`, "error");
    }
  }

  function renderRepsModalList() {
    const list = document.getElementById("repsList");
    list.innerHTML = state.reps
      .map((rep) => {
        const isActive = rep.is_active !== false;
        const count = state.leads.filter((l) => l.repId === rep.id).length;
        return `
          <div class="flex items-center justify-between p-3 rounded-xl border border-theme gap-2">
            <div class="min-w-0">
              <div class="font-bold text-sm truncate">${escapeHtml(rep.name)}</div>
              <div class="text-[11px] text-muted tabular-nums">${count} عميل • ${isActive ? "نشط في Round-Robin" : "موقوف"}</div>
            </div>
            <div class="flex items-center gap-2 shrink-0">
              <button
                type="button"
                class="switch-track ${isActive ? "active" : ""}"
                data-toggle-rep-active="${rep.id}"
                title="تفعيل / إيقاف"
              >
                <span class="switch-thumb"></span>
              </button>
              <button
                type="button"
                data-remove-rep="${rep.id}"
                class="btn-ghost w-8 h-8 rounded-lg flex items-center justify-center hover:text-red-600 hover:border-red-500/40"
                title="حذف المندوب"
              >
                <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
              </button>
            </div>
          </div>
        `;
      })
      .join("");
    refreshIcons();
  }

  async function handleAddRep(e) {
    e.preventDefault();
    const btn = document.getElementById("addRepSubmitBtn");
    const input = document.getElementById("newRepName");
    const name = input.value.trim();
    if (!name) return;
    if (state.reps.some((r) => r.name.trim() === name)) {
      showToast("هذا المندوب مضاف بالفعل.", "error");
      return;
    }

    await withButtonLoading(btn, async () => {
      const newRep = { id: generateId("rep"), name, is_active: true, lastAssignedAt: 0 };
      if (isCloudMode && supabaseClient) {
        const { data, error } = await supabaseClient
          .from("profiles")
          .insert({ full_name: name, role: "sales", is_active: true })
          .select()
          .single();
        if (error) throw error;
        newRep.id = data.id;
      }
      state.reps.push(newRep);
      input.value = "";
      saveLocalState();
      renderRepsModalList();
      renderAll();
      showToast(`تمت إضافة المندوب «${name}».`);
    });
  }

  async function handleRemoveRep(repId) {
    if (state.reps.length <= 1) {
      showToast("يجب بقاء مندوب واحد على الأقل.", "error");
      return;
    }
    const rep = state.reps.find((r) => r.id === repId);
    if (!rep) return;
    const assignedCount = state.leads.filter((l) => l.repId === repId).length;
    if (assignedCount > 0 && !confirm(`لدى «${rep.name}» عدد ${assignedCount} عميل. سيتم نقلهم إلى أول مندوب متاح. متابعة؟`)) {
      return;
    }
    state.reps = state.reps.filter((r) => r.id !== repId);
    const fallbackRepId = state.reps[0].id;
    state.leads.forEach((l) => {
      if (l.repId === repId) {
        l.repId = fallbackRepId;
        recordNote(l, `تم إعادة إسناد العميل تلقائياً إلى «${getRepName(fallbackRepId)}»`, "system");
      }
    });
    if (isCloudMode && supabaseClient) {
      await supabaseClient.from("profiles").delete().eq("id", repId);
    }
    saveLocalState();
    renderRepsModalList();
    renderAll();
    showToast("تم حذف المندوب وإعادة إسناد العملاء.");
  }

  // ==================== CLEAR FILTERS ====================
  function clearAllFilters() {
    filters.search = "";
    filters.repId = "all";
    filters.stage = "all";
    filters.area = "all";
    filters.source = "all";
    filters.priority = "all";
    filters.overdueOnly = false;
    filters.todayOnly = false;
    visibleRowsLimit = PAGE_SIZE;

    document.getElementById("searchInput").value = "";
    document.getElementById("filterRep").value = "all";
    document.getElementById("filterStage").value = "all";
    document.getElementById("filterArea").value = "all";
    document.getElementById("filterSource").value = "all";
    document.getElementById("filterPriority").value = "all";
    renderLeadsSection();
  }

  // ==================== EVENT LISTENERS ====================
  function bindEvents() {
    document.getElementById("themeToggleBtn").addEventListener("click", toggleTheme);

    // Data dropdown menu
    const dataMenuBtn = document.getElementById("dataMenuBtn");
    const dataMenuDropdown = document.getElementById("dataMenuDropdown");
    dataMenuBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      dataMenuDropdown.classList.toggle("hidden");
    });
    document.addEventListener("click", (e) => {
      dataMenuDropdown.classList.add("hidden");
      if (!e.target.closest("#waTemplatePopover") && !e.target.closest("[data-wa-picker]")) {
        closeWaPopover();
      }
    });

    document.getElementById("closeWaPopoverBtn").addEventListener("click", closeWaPopover);

    // Global delegated clicks
    document.addEventListener("click", (e) => {
      const waTrigger = e.target.closest("[data-wa-picker]");
      if (waTrigger) {
        e.stopPropagation();
        openWaPopover(waTrigger.dataset.waPicker, waTrigger);
        return;
      }

      if (e.target.closest("[data-wa-template-link]")) {
        closeWaPopover();
        return;
      }

      const rescheduleBtn = e.target.closest("[data-reschedule-id]");
      if (rescheduleBtn) {
        handleQuickReschedule(rescheduleBtn.dataset.rescheduleId, Number(rescheduleBtn.dataset.rescheduleDays));
        return;
      }

      const toggleRepBtn = e.target.closest("[data-toggle-rep-active]");
      if (toggleRepBtn) {
        toggleRepActive(toggleRepBtn.dataset.toggleRepActive);
        return;
      }

      const noteFilterBtn = e.target.closest(".note-filter-btn");
      if (noteFilterBtn) {
        activeNoteFilter = noteFilterBtn.dataset.noteFilter;
        updateNoteFilterBtnsUI();
        const lead = state.leads.find((l) => l.id === document.getElementById("notesLeadId").value);
        if (lead) renderNotesTimeline(lead);
        return;
      }

      const actionEl = e.target.closest("[data-action]");
      if (actionEl) {
        const act = actionEl.dataset.action;
        dataMenuDropdown.classList.add("hidden");
        if (act === "open-paste") openModal("pasteModal");
        else if (act === "open-team") {
          renderRepsModalList();
          openModal("teamModal");
        } else if (act === "open-target") openTargetModal();
        else if (act === "open-supabase") {
          const cfg = getSupabaseConfig();
          document.getElementById("sbUrlInput").value = cfg?.url || "";
          document.getElementById("sbKeyInput").value = cfg?.key || "";
          document.getElementById("sbDisconnectBtn").classList.toggle("hidden", !isCloudMode);
          openModal("supabaseModal");
        } else if (act === "export-csv") exportCSV();
        else if (act === "export-json") exportJSON();
        else if (act === "import-json") document.getElementById("jsonFileInput").click();
        else if (act === "reset-data") resetSampleData();
        return;
      }

      const closeBtn = e.target.closest("[data-close]");
      if (closeBtn) {
        closeModal(closeBtn.dataset.close);
        return;
      }
      if (e.target.classList.contains("modal-backdrop")) {
        closeModal(e.target.id);
        return;
      }

      const editBtn = e.target.closest("[data-action-edit]");
      if (editBtn) {
        openEditLeadModal(editBtn.dataset.actionEdit);
        return;
      }
      const noteBtn = e.target.closest("[data-action-note]");
      if (noteBtn) {
        openNotesModal(noteBtn.dataset.actionNote);
        return;
      }
      const delBtn = e.target.closest("[data-action-delete]");
      if (delBtn) {
        handleDeleteLead(delBtn.dataset.actionDelete);
        return;
      }
      const removeRepBtn = e.target.closest("[data-remove-rep]");
      if (removeRepBtn) {
        handleRemoveRep(removeRepBtn.dataset.removeRep);
      }
    });

    // Inline stage change
    document.addEventListener("change", (e) => {
      const stageSel = e.target.closest("[data-inline-stage]");
      if (stageSel) handleStageChange(stageSel.dataset.inlineStage, stageSel.value);
    });

    // JSON file import
    document.getElementById("jsonFileInput").addEventListener("change", (e) => {
      const file = e.target.files?.[0];
      if (file) importJSONFile(file);
      e.target.value = "";
    });

    // Tabs
    document.querySelectorAll(".tab-btn").forEach((btn) => btn.addEventListener("click", () => switchTab(btn.dataset.tab)));

    // View Toggle (Table vs Kanban)
    document.getElementById("viewTableBtn").addEventListener("click", () => {
      currentView = "table";
      renderLeadsSection();
    });
    document.getElementById("viewKanbanBtn").addEventListener("click", () => {
      currentView = "kanban";
      renderLeadsSection();
    });

    // Pagination buttons
    document.getElementById("showMoreLeadsBtn").addEventListener("click", () => {
      visibleRowsLimit += PAGE_SIZE;
      renderLeadsSection();
    });
    document.getElementById("showAllLeadsBtn").addEventListener("click", () => {
      visibleRowsLimit = Number.MAX_SAFE_INTEGER;
      renderLeadsSection();
    });

    // Primary buttons
    document.getElementById("addLeadBtn").addEventListener("click", openAddLeadModal);
    document.getElementById("editTargetBtn").addEventListener("click", openTargetModal);

    // KPI Quick Filters
    document.getElementById("quickFilterOverdueBtn").addEventListener("click", () => {
      filters.overdueOnly = true;
      filters.todayOnly = false;
      visibleRowsLimit = PAGE_SIZE;
      switchTab("overview");
    });
    const toggleTodayFilter = () => {
      filters.todayOnly = !filters.todayOnly;
      if (filters.todayOnly) filters.overdueOnly = false;
      visibleRowsLimit = PAGE_SIZE;
      switchTab("overview");
    };
    document.getElementById("kpiTodayCard").addEventListener("click", toggleTodayFilter);
    document.getElementById("todayQuickBtn").addEventListener("click", toggleTodayFilter);
    document.getElementById("goToOverdueTabBtn").addEventListener("click", () => switchTab("overdue"));

    // Search & Filters
    document.getElementById("searchInput").addEventListener("input", (e) => {
      filters.search = e.target.value;
      visibleRowsLimit = PAGE_SIZE;
      renderLeadsSection();
    });
    document.getElementById("filterRep").addEventListener("change", (e) => {
      filters.repId = e.target.value;
      visibleRowsLimit = PAGE_SIZE;
      renderLeadsSection();
    });
    document.getElementById("filterStage").addEventListener("change", (e) => {
      filters.stage = e.target.value;
      visibleRowsLimit = PAGE_SIZE;
      renderLeadsSection();
    });
    document.getElementById("filterArea").addEventListener("change", (e) => {
      filters.area = e.target.value;
      visibleRowsLimit = PAGE_SIZE;
      renderLeadsSection();
    });
    document.getElementById("filterSource").addEventListener("change", (e) => {
      filters.source = e.target.value;
      visibleRowsLimit = PAGE_SIZE;
      renderLeadsSection();
    });
    document.getElementById("filterPriority").addEventListener("change", (e) => {
      filters.priority = e.target.value;
      visibleRowsLimit = PAGE_SIZE;
      renderLeadsSection();
    });
    document.getElementById("sortSelect").addEventListener("change", (e) => {
      filters.sort = e.target.value;
      renderLeadsSection();
    });

    document.getElementById("chipOverdueOnly").addEventListener("click", () => {
      filters.overdueOnly = !filters.overdueOnly;
      if (filters.overdueOnly) filters.todayOnly = false;
      visibleRowsLimit = PAGE_SIZE;
      renderLeadsSection();
    });
    document.getElementById("chipTodayOnly").addEventListener("click", () => {
      filters.todayOnly = !filters.todayOnly;
      if (filters.todayOnly) filters.overdueOnly = false;
      visibleRowsLimit = PAGE_SIZE;
      renderLeadsSection();
    });
    document.getElementById("clearFiltersBtn").addEventListener("click", clearAllFilters);
    document.getElementById("emptyResetFiltersBtn").addEventListener("click", clearAllFilters);
    document.getElementById("overdueRepFilter").addEventListener("change", (e) => {
      filters.overdueTabRep = e.target.value;
      renderOverdueTab();
    });

    // Doughnut toggle
    document.getElementById("distAreaBtn").addEventListener("click", () => {
      chartDistMode = "area";
      document.getElementById("doughnutSubtitle").textContent = "حسب المنطقة / المشروع";
      document.getElementById("distAreaBtn").classList.add("bg-[#B08D57]", "text-white");
      document.getElementById("distAreaBtn").classList.remove("text-secondary");
      document.getElementById("distSourceBtn").classList.remove("bg-[#B08D57]", "text-white");
      document.getElementById("distSourceBtn").classList.add("text-secondary");
      renderCharts();
    });
    document.getElementById("distSourceBtn").addEventListener("click", () => {
      chartDistMode = "source";
      document.getElementById("doughnutSubtitle").textContent = "حسب مصدر العميل";
      document.getElementById("distSourceBtn").classList.add("bg-[#B08D57]", "text-white");
      document.getElementById("distSourceBtn").classList.remove("text-secondary");
      document.getElementById("distAreaBtn").classList.remove("bg-[#B08D57]", "text-white");
      document.getElementById("distAreaBtn").classList.add("text-secondary");
      renderCharts();
    });

    // Live phone normalization + duplicate warning
    document.getElementById("leadPhone").addEventListener("input", updateDuplicatePhoneWarningUI);
    document.getElementById("leadPhone").addEventListener("blur", (e) => {
      const norm = normalizeEgyptianPhone(e.target.value);
      if (norm) e.target.value = norm;
      updateDuplicatePhoneWarningUI();
    });

    // Forms
    document.getElementById("leadForm").addEventListener("submit", handleSaveLead);
    document.getElementById("addNoteForm").addEventListener("submit", handleAddNote);
    document.getElementById("targetForm").addEventListener("submit", handleSaveTarget);
    document.getElementById("addRepForm").addEventListener("submit", handleAddRep);

    // Supabase settings form
    document.getElementById("supabaseForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const btn = document.getElementById("sbConnectBtn");
      const url = document.getElementById("sbUrlInput").value.trim();
      const key = document.getElementById("sbKeyInput").value.trim();
      await withButtonLoading(btn, async () => {
        const ok = await connectSupabase(url, key, true);
        if (ok) closeModal("supabaseModal");
      }, "جاري الاختبار...");
    });
    document.getElementById("sbDisconnectBtn").addEventListener("click", () => {
      localStorage.removeItem(SB_CONFIG_KEY);
      isCloudMode = false;
      supabaseClient = null;
      state = loadState();
      updateSyncBadge("local", "محلي");
      closeModal("supabaseModal");
      renderAll();
      showToast("تم فصل الاتصال والعودة للوضع المحلي.", "info");
    });

    // Quick Paste Modal
    document.getElementById("pasteTextarea").addEventListener("input", updatePastePreview);
    document.getElementById("confirmPasteImportBtn").addEventListener("click", confirmPasteImport);
    document.getElementById("fillPasteExampleBtn").addEventListener("click", () => {
      document.getElementById("pasteTextarea").value = [
        `طارق فوزي عبد المجيد\t+20 109-988-7766\tالكوامل\t2200000\tجديد\tأحمد محمود\t${addDaysISO(2)}`,
        `دعاء سعيد حسن\t00201233445511\tمول uptown\t4100000\tمتابعة\t\t${addDaysISO(0)}`,
        `محمود مكرر للتجربة\t+201012457890\tالكوامل\t2000000\tجديد\tكريم السيد\t${addDaysISO(1)}`,
      ].join("\n");
      updatePastePreview();
    });

    // Escape closes modals & popovers
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        document.querySelectorAll(".modal-backdrop:not(.hidden)").forEach((m) => closeModal(m.id));
        dataMenuDropdown.classList.add("hidden");
        closeWaPopover();
      }
    });
  }

  // ==================== INIT ====================
  async function init() {
    initTheme();
    document.getElementById("todayDateLabel").textContent = new Date().toLocaleDateString("ar-EG", {
      weekday: "long", day: "numeric", month: "long", year: "numeric",
    });
    populateStaticSelects();
    bindEvents();
    renderAll();

    // Auto-reconnect Supabase if previously configured
    const cfg = getSupabaseConfig();
    if (cfg && cfg.url && cfg.key) {
      await connectSupabase(cfg.url, cfg.key, false);
    } else {
      updateSyncBadge("local", "محلي");
    }
    refreshIcons();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
