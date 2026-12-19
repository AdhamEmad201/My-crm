/* ==========================================================================
   Executive Arabic (RTL) Real Estate Sales CRM & Team Leader Dashboard v3
   Complete Supabase Auth, RBAC & Team Users Management (`public.profiles`)
   ========================================================================== */

(() => {
  "use strict";

  const THEME_KEY = "eg_realestate_crm_theme";
  const SB_CONFIG_KEY = "eg_realestate_crm_supabase_cfg";
  const PAGE_SIZE = 50;

  // بيانات اتصال المشروع (Publishable Public Key — محمي عبر سياسات RLS)
  const SUPABASE_URL = "https://rljlqouydpawdpqcxaax.supabase.co";
  const SUPABASE_KEY = "sb_publishable_Ns2akPjCPBq0moxr7yHgDQ_XSlAtR4J";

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

  // ==================== APP STATE ====================
  let supabaseClient = null;
  let supabaseRealtimeChannel = null;
  let currentProfile = null; // { id, full_name, email, role: 'admin'|'sales', monthly_target, is_active }

  let state = {
    profiles: [],
    leads: [],
    target: { amount: 25000000, deals: 8 },
  };

  let activeTab = "overview";
  let currentView = "table"; // "table" | "kanban"
  let chartDistMode = "area"; // "area" | "source"
  let activeNoteFilter = "all"; // "all" | "manual" | "system"
  let visibleRowsLimit = PAGE_SIZE;
  let draggedLeadId = null;

  let repChartInstance = null;
  let distChartInstance = null;
  let areaBarChartInstance = null;
  let parsedPasteLeads = [];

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

  function isAdmin() {
    return currentProfile && currentProfile.role === "admin";
  }

  function currentActorName() {
    return currentProfile?.full_name || currentProfile?.email || "مستخدم";
  }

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
      waNum = "2" + norm;
    } else if (!norm.startsWith("20") && norm.length >= 10) {
      waNum = norm.startsWith("0") ? "20" + norm.slice(1) : norm;
    }
    if (!waNum || waNum.length < 10) return "#";
    return `https://wa.me/${waNum}?text=${encodeURIComponent(template.build(lead))}`;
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

  function generateId(prefix = "id") {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function getStageMeta(stageId) {
    return STAGES.find((s) => s.id === stageId) || STAGES[0];
  }

  function getProfileById(id) {
    return state.profiles.find((p) => p.id === id) || null;
  }

  function getRepName(repId) {
    const p = getProfileById(repId);
    return p ? p.full_name || p.email || "مندوب" : "غير معيّن";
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

  // Round-Robin helper: excludes inactive profiles (is_active === false)
  function getNextRoundRobinRepId() {
    const activeSales = state.profiles.filter((p) => p.is_active !== false);
    if (activeSales.length === 0) return state.profiles[0]?.id || "";
    activeSales.sort((a, b) => (a.lastAssignedAt || 0) - (b.lastAssignedAt || 0));
    const chosen = activeSales[0];
    chosen.lastAssignedAt = Date.now();
    return chosen.id;
  }

  // ==================== THEME HANDLING ====================
  function initTheme() {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === "dark") document.documentElement.classList.add("dark");
    else if (saved === "light") document.documentElement.classList.remove("dark");
    updateThemeIcons();
  }

  function toggleTheme() {
    const isDark = document.documentElement.classList.toggle("dark");
    localStorage.setItem(THEME_KEY, isDark ? "dark" : "light");
    updateThemeIcons();
    if (activeTab === "analytics" && isAdmin()) renderCharts();
  }

  function updateThemeIcons() {
    const iconName = document.documentElement.classList.contains("dark") ? "sun" : "moon";
    const headerIcon = document.getElementById("themeIcon");
    const authIcon = document.getElementById("authThemeIcon");
    if (headerIcon) headerIcon.setAttribute("data-lucide", iconName);
    if (authIcon) authIcon.setAttribute("data-lucide", iconName);
    refreshIcons();
  }

  function refreshIcons() {
    if (window.lucide && typeof window.lucide.createIcons === "function") {
      window.lucide.createIcons();
    }
  }

  // ==================== UI HELPERS ====================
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
    }, 3400);
  }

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

  // ==================== FRIENDLY ERROR MAPPER ====================
  function friendlyError(err, fallback = "حدث خطأ، حاول مرة أخرى.") {
    console.error("CRM Error:", err);
    const msg = String(err?.message || "").toLowerCase();
    if (msg.includes("permission") || msg.includes("policy") || msg.includes("not authorized") || msg.includes("rls")) {
      return "ليس لديك صلاحية لهذا الإجراء.";
    }
    if (msg.includes("network") || msg.includes("fetch") || msg.includes("failed to fetch")) {
      return "تعذّر الاتصال بالخادم، تحقق من اتصال الإنترنت.";
    }
    if (msg.includes("duplicate") || msg.includes("unique")) {
      return "هذه البيانات مسجلة مسبقاً.";
    }
    if (msg.includes("supabase") || msg.includes("schema cache") || msg.includes("profiles") || msg.includes("lead_notes") || msg.includes("public.")) {
      return fallback;
    }
    return fallback;
  }

  // Scope leads strictly to current rep when role !== 'admin'
  function getVisibleLeads() {
    if (isAdmin()) return state.leads;
    if (!currentProfile?.id) return [];
    return state.leads.filter((l) => l.repId === currentProfile.id);
  }

  // ==================== SUPABASE CONFIG & CLIENT ====================
  function getSupabaseConfig() {
    if (SUPABASE_URL && SUPABASE_KEY) {
      return { url: SUPABASE_URL, key: SUPABASE_KEY };
    }
    try {
      const raw = localStorage.getItem(SB_CONFIG_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function saveSupabaseConfig(url, key) {
    localStorage.setItem(SB_CONFIG_KEY, JSON.stringify({ url, key }));
  }

  function ensureSupabaseClient() {
    const cfg = getSupabaseConfig();
    if (!cfg || !cfg.url || !cfg.key || !window.supabase) return null;
    if (!supabaseClient) {
      supabaseClient = window.supabase.createClient(cfg.url, cfg.key);
    }
    return supabaseClient;
  }

  function showLoginError(message) {
    const box = document.getElementById("loginErrorBox");
    const txt = document.getElementById("loginErrorText");
    txt.textContent = message;
    box.classList.remove("hidden");
    refreshIcons();
  }

  function hideLoginError() {
    document.getElementById("loginErrorBox").classList.add("hidden");
  }

  function showAuthScreen(errorMessage = "") {
    document.getElementById("appShell").classList.add("hidden");
    document.getElementById("authGate").classList.remove("hidden");
    document.getElementById("authCheckingBox").classList.add("hidden");
    document.getElementById("loginForm").classList.remove("hidden");
    if (errorMessage) showLoginError(errorMessage);
    refreshIcons();
  }

  function showDashboardShell() {
    document.getElementById("authGate").classList.add("hidden");
    document.getElementById("appShell").classList.remove("hidden");
    applyRoleBasedUI();
    switchTab(activeTab || "overview");
    refreshIcons();
  }

  function applyRoleBasedUI() {
    const admin = isAdmin();
    const displayName = currentActorName();
    document.getElementById("headerUserName").textContent = displayName;
    document.getElementById("headerUserAvatar").textContent = (displayName.trim()[0] || "م").toUpperCase();

    const badge = document.getElementById("headerUserRoleBadge");
    if (admin) {
      badge.textContent = "مدير الفريق";
      badge.className = "px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#B08D57]/20 text-[#826230] dark:text-[#e6c68f] shrink-0";
    } else {
      badge.textContent = "مندوب مبيعات";
      badge.className = "px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-500/15 text-sky-700 dark:text-sky-300 shrink-0";
    }

    // Strictly hide Admin-only UI elements from sales users without unhiding inactive tab sections
    document.querySelectorAll('[data-admin-only="true"]').forEach((el) => {
      if (el.id && el.id.startsWith("tab-")) {
        const shouldHide = !admin || el.id !== `tab-${activeTab}`;
        el.classList.toggle("hidden", shouldHide);
      } else {
        el.classList.toggle("hidden", !admin);
      }
    });

    // If a sales user somehow was on an admin tab, force back to overview
    if (!admin && (activeTab === "analytics" || activeTab === "users")) {
      switchTab("overview");
    }
  }

  // ==================== AUTHENTICATION FLOW ====================
  function translateAuthError(err) {
    console.error("Auth error:", err);
    const msg = (err?.message || "").toLowerCase();
    if (msg.includes("invalid login credentials")) {
      return "البريد الإلكتروني أو كلمة المرور غير صحيحة.";
    }
    if (msg.includes("email not confirmed")) {
      return "هذا الحساب قيد التفعيل، يرجى التواصل مع مدير الفريق.";
    }
    if (msg.includes("network") || msg.includes("fetch")) {
      return "تعذّر الاتصال بالخادم. تحقق من الإنترنت وحاول مرة أخرى.";
    }
    return "تعذّر تسجيل الدخول، حاول مرة أخرى.";
  }

  async function verifyProfileAndEnter(user) {
    const client = ensureSupabaseClient();
    if (!client || !user) {
      showAuthScreen("تعذّر الاتصال بالنظام حالياً، تواصل مع مدير الفريق.");
      return false;
    }

    const { data: profile, error } = await client
      .from("profiles")
      .select("id, full_name, email, role, monthly_target, is_active, created_at")
      .eq("id", user.id)
      .maybeSingle();

    if (error) {
      console.error("Profile fetch error:", error);
      await client.auth.signOut();
      showAuthScreen("حدث خطأ أثناء التحقق من الحساب، حاول مرة أخرى.");
      return false;
    }

    if (!profile) {
      await client.auth.signOut();
      showAuthScreen("لم يتم تفعيل هذا الحساب بعد. تواصل مع مدير الفريق.");
      return false;
    }

    // Disabled account check — sign out immediately!
    if (profile.is_active === false) {
      await client.auth.signOut();
      currentProfile = null;
      showAuthScreen("تم إيقاف هذا الحساب، تواصل مع مدير الفريق");
      return false;
    }

    currentProfile = {
      id: profile.id,
      full_name: profile.full_name || user.user_metadata?.full_name || user.email,
      email: profile.email || user.email,
      role: profile.role === "admin" ? "admin" : "sales",
      monthly_target: Number(profile.monthly_target) || 0,
      is_active: profile.is_active !== false,
    };

    showDashboardShell();
    await loadAllDataFromSupabase();
    subscribeSupabaseRealtime();
    return true;
  }

  async function handleLoginSubmit(e) {
    e.preventDefault();
    hideLoginError();

    const cfg = getSupabaseConfig();
    if (!cfg || !cfg.url || !cfg.key) {
      showLoginError("النظام غير مهيأ للاتصال حالياً، يرجى التواصل مع مدير الفريق.");
      return;
    }

    const client = ensureSupabaseClient();
    const email = document.getElementById("loginEmail").value.trim();
    const password = document.getElementById("loginPassword").value;
    const btn = document.getElementById("loginSubmitBtn");

    await withButtonLoading(btn, async () => {
      try {
        const { data, error } = await client.auth.signInWithPassword({ email, password });
        if (error) throw error;
        await verifyProfileAndEnter(data.user);
      } catch (err) {
        console.error("Login error:", err);
        showLoginError(translateAuthError(err));
      }
    }, "جاري تسجيل الدخول...");
  }

  async function handleLogout() {
    if (supabaseRealtimeChannel && supabaseClient) {
      supabaseClient.removeChannel(supabaseRealtimeChannel);
      supabaseRealtimeChannel = null;
    }
    if (supabaseClient) {
      await supabaseClient.auth.signOut();
    }
    currentProfile = null;
    state = { profiles: [], leads: [], target: { amount: 25000000, deals: 8 } };
    document.getElementById("loginPassword").value = "";
    hideLoginError();
    showAuthScreen();
    showToast("تم تسجيل الخروج بنجاح.", "info");
  }

  // ==================== DATA LOADING (SUPABASE `profiles`, `leads`, `lead_notes`) ====================
  async function loadAllDataFromSupabase(silent = false) {
    const client = ensureSupabaseClient();
    if (!client) return;

    try {
      if (!silent) setGlobalLoading(true, "جاري تحميل بيانات الفريق والعملاء...");

      const [profilesRes, leadsRes, settingsRes] = await Promise.all([
        client.from("profiles").select("id, full_name, email, role, monthly_target, is_active, created_at").order("created_at", { ascending: true }),
        client.from("leads").select("*, lead_notes(*)").order("created_at", { ascending: false }),
        client.from("app_settings").select("*").eq("id", 1).maybeSingle(),
      ]);

      if (profilesRes.error) throw profilesRes.error;
      if (leadsRes.error) throw leadsRes.error;

      state.profiles = (profilesRes.data || []).map((p) => ({
        id: p.id,
        full_name: p.full_name || p.email || "مندوب",
        email: p.email || "",
        role: p.role === "admin" ? "admin" : "sales",
        monthly_target: Number(p.monthly_target) || 0,
        is_active: p.is_active !== false,
        created_at: p.created_at || "",
        lastAssignedAt: 0,
      }));

      // Keep currentProfile in sync if Admin updated self
      const refreshedMe = state.profiles.find((p) => p.id === currentProfile?.id);
      if (refreshedMe) {
        if (refreshedMe.is_active === false) {
          await handleLogout();
          showLoginError("تم إيقاف هذا الحساب، تواصل مع مدير الفريق");
          return;
        }
        currentProfile = { ...refreshedMe };
        applyRoleBasedUI();
      }

      state.leads = (leadsRes.data || []).map((l) => ({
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
            authorName: n.author_name || "",
            timestamp: new Date(n.created_at).toLocaleString("ar-EG", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }),
          })),
      }));

      if (settingsRes.data) {
        state.target = {
          amount: Number(settingsRes.data.target_amount) || 25000000,
          deals: Number(settingsRes.data.target_deals) || 8,
        };
      }

      document.getElementById("syncStatusText").textContent = "متصل";
      document.getElementById("syncStatusDot").className = "w-1.5 h-1.5 rounded-full bg-emerald-500";
      renderAll();
    } catch (err) {
      console.error("Load error:", err);
      document.getElementById("syncStatusText").textContent = "غير متصل";
      document.getElementById("syncStatusDot").className = "w-1.5 h-1.5 rounded-full bg-red-500";
      showToast(friendlyError(err, "تعذّر تحميل البيانات، حاول مرة أخرى."), "error");
    } finally {
      if (!silent) setGlobalLoading(false);
    }
  }

  function subscribeSupabaseRealtime() {
    if (!supabaseClient) return;
    if (supabaseRealtimeChannel) supabaseClient.removeChannel(supabaseRealtimeChannel);

    supabaseRealtimeChannel = supabaseClient
      .channel("crm_realtime_v3")
      .on("postgres_changes", { event: "*", schema: "public", table: "leads" }, () => loadAllDataFromSupabase(true))
      .on("postgres_changes", { event: "*", schema: "public", table: "lead_notes" }, () => loadAllDataFromSupabase(true))
      .on("postgres_changes", { event: "*", schema: "public", table: "profiles" }, () => loadAllDataFromSupabase(true))
      .subscribe();
  }

  async function cloudInsertNote(leadId, text, noteType = "manual") {
    if (!supabaseClient) return;
    const { error } = await supabaseClient.from("lead_notes").insert({
      lead_id: leadId,
      text,
      note_type: noteType,
      author_name: currentActorName(),
    });
    if (error) console.warn("Failed to insert note:", error);
  }

  async function cloudUpdateLead(leadId, patch) {
    if (!supabaseClient) return;
    const { error } = await supabaseClient.from("leads").update(patch).eq("id", leadId);
    if (error) throw error;
  }

  function recordNoteLocalAndCloud(lead, text, noteType = "manual") {
    if (!Array.isArray(lead.notes)) lead.notes = [];
    lead.notes.push({
      id: generateId("nt"),
      noteType,
      text,
      authorName: currentActorName(),
      timestamp: nowTimestampArabic(),
    });
    cloudInsertNote(lead.id, text, noteType);
  }

  // ==================== POPULATE SELECT OPTIONS ====================
  function populateStaticSelects() {
    const filterStage = document.getElementById("filterStage");
    const leadStage = document.getElementById("leadStage");
    filterStage.innerHTML = `<option value="all">كل المراحل</option>` + STAGES.map((s) => `<option value="${s.id}">${s.label}</option>`).join("");
    leadStage.innerHTML = STAGES.map((s) => `<option value="${s.id}">${s.label}</option>`).join("");
  }

  function populateDynamicSelects() {
    const filterRep = document.getElementById("filterRep");
    const leadRep = document.getElementById("leadRep");
    const overdueRepFilter = document.getElementById("overdueRepFilter");

    const curFilterRep = filterRep.value || "all";
    const curOverdueRep = overdueRepFilter.value || "all";
    const curLeadRep = leadRep.value || "";

    const repOptions = state.profiles
      .map((p) => `<option value="${p.id}">${escapeHtml(p.full_name)}${p.is_active === false ? " (موقوف)" : ""}</option>`)
      .join("");

    filterRep.innerHTML = `<option value="all">كل المندوبين</option>` + repOptions;
    overdueRepFilter.innerHTML = `<option value="all">كل المندوبين</option>` + repOptions;
    leadRep.innerHTML = repOptions || `<option value="">لا يوجد مندوبين</option>`;

    if ([...filterRep.options].some((o) => o.value === curFilterRep)) filterRep.value = curFilterRep;
    if ([...overdueRepFilter.options].some((o) => o.value === curOverdueRep)) overdueRepFilter.value = curOverdueRep;
    if ([...leadRep.options].some((o) => o.value === curLeadRep)) leadRep.value = curLeadRep;

    const filterArea = document.getElementById("filterArea");
    const curArea = filterArea.value || "all";
    const uniqueAreas = [...new Set(state.leads.map((l) => (l.area || "").trim()).filter(Boolean))].sort();
    filterArea.innerHTML = `<option value="all">كل المناطق</option>` + uniqueAreas.map((a) => `<option value="${escapeHtml(a)}">${escapeHtml(a)}</option>`).join("");
    if ([...filterArea.options].some((o) => o.value === curArea)) filterArea.value = curArea;

    const filterSource = document.getElementById("filterSource");
    const curSource = filterSource.value || "all";
    const uniqueSources = [...new Set(state.leads.map((l) => (l.source || "").trim()).filter(Boolean))].sort();
    filterSource.innerHTML = `<option value="all">كل المصادر</option>` + uniqueSources.map((s) => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join("");
    if ([...filterSource.options].some((o) => o.value === curSource)) filterSource.value = curSource;
  }

  // ==================== RENDER KPIs ====================
  function renderKPIs() {
    const visibleLeads = getVisibleLeads();
    const total = visibleLeads.length;
    const active = visibleLeads.filter((l) => !isLeadClosed(l)).length;
    const todayCount = visibleLeads.filter(isLeadToday).length;
    const overdueCount = visibleLeads.filter(isLeadOverdue).length;
    const wonLeads = visibleLeads.filter((l) => l.stage === "won");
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

    const targetLabelEl = document.getElementById("kpiTargetLabel");
    if (targetLabelEl) targetLabelEl.textContent = isAdmin() ? "الهدف الشهري" : "الهدف الشخصي";

    const targetAmt = isAdmin()
      ? Number(state.target.amount) || 0
      : Number(currentProfile?.monthly_target) || 0;
    const targetDeals = Number(state.target.deals) || 1;
    const displayPct = targetAmt > 0 ? Math.round((closedVolume / targetAmt) * 100) : Math.round((closedCount / targetDeals) * 100);

    document.getElementById("kpiTargetPct").textContent = `${displayPct}%`;
    document.getElementById("kpiTargetDeals").textContent = isAdmin()
      ? `${closedCount} / ${targetDeals} صفقة`
      : `${closedCount} صفقة مغلقة`;
    document.getElementById("kpiTargetBar").style.width = `${Math.min(100, Math.max(0, displayPct))}%`;
    document.getElementById("kpiTargetAmount").textContent = targetAmt > 0
      ? `${formatCompactEGP(closedVolume)} / ${formatCompactEGP(targetAmt)}`
      : formatCompactEGP(closedVolume);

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

    const list = getVisibleLeads().filter((lead) => {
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

  // ==================== LEADS TABLE & KANBAN ====================
  function renderLeadsSection() {
    updateFilterChipsUI();
    const list = getFilteredLeads();
    document.getElementById("resultsCountLabel").textContent =
      `عرض ${list.length.toLocaleString("ar-EG")} من ${getVisibleLeads().length.toLocaleString("ar-EG")} عميل`;

    document.getElementById("tableViewWrapper").classList.toggle("hidden", currentView !== "table");
    document.getElementById("kanbanViewWrapper").classList.toggle("hidden", currentView !== "kanban");
    document.getElementById("viewTableBtn").classList.toggle("active", currentView === "table");
    document.getElementById("viewKanbanBtn").classList.toggle("active", currentView === "kanban");

    if (currentView === "kanban") renderKanbanBoard(list);
    else renderLeadsTable(list);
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

    const admin = isAdmin();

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

        const stageOptions = STAGES.map((s) => `<option value="${s.id}" ${s.id === lead.stage ? "selected" : ""}>${s.label}</option>`).join("");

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
            <td class="px-4 py-3 whitespace-nowrap text-xs font-semibold text-secondary">${escapeHtml(getRepName(lead.repId))}</td>
            <td class="px-4 py-3 whitespace-nowrap">
              <span class="px-2 py-0.5 rounded-full text-[11px] font-bold ${pri.classes}">${pri.label}</span>
            </td>
            <td class="px-4 py-3 whitespace-nowrap">${followUpHtml}${quickRescheduleHtml}</td>
            <td class="px-4 py-3 whitespace-nowrap">
              <div class="flex items-center justify-center gap-1.5">
                <button type="button" data-action-call="${lead.id}" class="btn-ghost w-8 h-8 rounded-lg flex items-center justify-center hover:border-[#B08D57] hover:text-[#B08D57]" title="تسجيل مكالمة">
                  <i data-lucide="phone-call" class="w-3.5 h-3.5 text-[#B08D57]"></i>
                </button>
                <button type="button" data-wa-picker="${lead.id}" class="btn-whatsapp w-8 h-8 rounded-lg flex items-center justify-center" title="قوالب واتساب">
                  <i data-lucide="message-circle" class="w-4 h-4"></i>
                </button>
                <button type="button" data-action-note="${lead.id}" class="btn-ghost relative w-8 h-8 rounded-lg flex items-center justify-center" title="سجل المتابعة والنشاط">
                  <i data-lucide="history" class="w-3.5 h-3.5 text-[#B08D57]"></i>
                  ${noteCount > 0 ? `<span class="absolute -top-1 -left-1 min-w-[16px] h-4 px-1 rounded-full bg-[#B08D57] text-white text-[10px] font-bold flex items-center justify-center tabular-nums">${noteCount}</span>` : ""}
                </button>
                <button type="button" data-action-edit="${lead.id}" class="btn-ghost w-8 h-8 rounded-lg flex items-center justify-center" title="تعديل بيانات العميل">
                  <i data-lucide="pencil" class="w-3.5 h-3.5"></i>
                </button>
                ${
                  admin
                    ? `<button type="button" data-action-delete="${lead.id}" class="btn-ghost w-8 h-8 rounded-lg flex items-center justify-center hover:border-red-500/50 hover:text-red-600 dark:hover:text-red-400" title="حذف العميل">
                         <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                       </button>`
                    : ""
                }
              </div>
            </td>
          </tr>
        `;
      })
      .join("");

    refreshIcons();
  }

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
                  <div class="kanban-card ${overdue ? "card-overdue" : ""}" draggable="true" data-kanban-card="${lead.id}">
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
                      <button type="button" data-action-call="${lead.id}" class="btn-ghost w-6 h-6 rounded flex items-center justify-center hover:border-[#B08D57]" title="تسجيل مكالمة">
                        <i data-lucide="phone-call" class="w-3 h-3 text-[#B08D57]"></i>
                      </button>
                      <button type="button" data-wa-picker="${lead.id}" class="btn-whatsapp w-6 h-6 rounded flex items-center justify-center" title="واتساب">
                        <i data-lucide="message-circle" class="w-3 h-3"></i>
                      </button>
                      <button type="button" data-action-note="${lead.id}" class="btn-ghost w-6 h-6 rounded flex items-center justify-center" title="السجل">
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
          <div class="kanban-dropzone">${cardsHtml}</div>
        </div>
      `;
    }).join("");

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
        col.classList.add("drag-over");
      });
      col.addEventListener("dragleave", (e) => {
        if (!col.contains(e.relatedTarget)) col.classList.remove("drag-over");
      });
      col.addEventListener("drop", (e) => {
        e.preventDefault();
        col.classList.remove("drag-over");
        const id = e.dataTransfer.getData("text/plain") || draggedLeadId;
        const targetStage = col.dataset.kanbanStage;
        if (id && targetStage) handleStageChange(id, targetStage);
      });
    });

    refreshIcons();
  }

  // ==================== OVERDUE TAB ====================
  function renderOverdueTab() {
    const container = document.getElementById("overdueListContainer");
    const emptyState = document.getElementById("overdueEmptyState");

    const list = getVisibleLeads()
      .filter((lead) => isLeadOverdue(lead) && (!isAdmin() || filters.overdueTabRep === "all" || lead.repId === filters.overdueTabRep))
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
        const stageOptions = STAGES.map((s) => `<option value="${s.id}" ${s.id === lead.stage ? "selected" : ""}>${s.label}</option>`).join("");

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
                  <span>•</span><span>${escapeHtml(lead.area)}</span>
                  <span>•</span><span class="font-bold text-[#B08D57]">${escapeHtml(getRepName(lead.repId))}</span>
                </div>
              </div>
              <span class="text-xs font-bold tabular-nums shrink-0">${lead.budget ? formatCompactEGP(lead.budget) : ""}</span>
            </div>

            <div class="p-3 rounded-xl surface-subtle text-xs text-secondary leading-relaxed">
              <span class="font-bold text-primary">آخر تحديث:</span> ${escapeHtml(latestNote)}
            </div>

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
              <select class="stage-select ${stage.cssClass}" data-inline-stage="${lead.id}">${stageOptions}</select>
              <div class="flex items-center gap-1.5 flex-wrap">
                <button type="button" data-action-call="${lead.id}" class="btn-ghost h-8 px-2.5 rounded-lg flex items-center gap-1.5 text-xs font-bold hover:border-[#B08D57] hover:text-[#B08D57]" title="تسجيل مكالمة">
                  <i data-lucide="phone-call" class="w-3.5 h-3.5 text-[#B08D57]"></i><span>تسجيل مكالمة</span>
                </button>
                <button type="button" data-wa-picker="${lead.id}" class="btn-whatsapp h-8 px-3 rounded-lg flex items-center gap-1.5 text-xs font-bold">
                  <i data-lucide="message-circle" class="w-3.5 h-3.5"></i><span>قوالب واتساب</span>
                </button>
                <button type="button" data-action-note="${lead.id}" class="btn-bronze h-8 px-3 rounded-lg text-xs font-bold flex items-center gap-1">
                  <i data-lucide="history" class="w-3.5 h-3.5"></i><span>السجل</span>
                </button>
              </div>
            </div>
          </div>
        `;
      })
      .join("");
    refreshIcons();
  }

  // ==================== ANALYTICS & LEADERBOARD (ADMIN ONLY) ====================
  function computeRepStats() {
    return state.profiles
      .map((profile) => {
        const repLeads = state.leads.filter((l) => l.repId === profile.id);
        const total = repLeads.length;
        const active = repLeads.filter((l) => !isLeadClosed(l)).length;
        const meetings = repLeads.filter((l) => l.stage === "meeting").length;
        const overdue = repLeads.filter(isLeadOverdue).length;
        const wonLeads = repLeads.filter((l) => l.stage === "won");
        const won = wonLeads.length;
        const volume = wonLeads.reduce((sum, l) => sum + (Number(l.budget) || 0), 0);
        const conv = total > 0 ? (won / total) * 100 : 0;
        return { profile, total, active, meetings, overdue, won, volume, conv };
      })
      .sort((a, b) => (b.won !== a.won ? b.won - a.won : b.conv !== a.conv ? b.conv - a.conv : b.total - a.total));
  }

  function renderLeaderboard() {
    const tbody = document.getElementById("leaderboardTableBody");
    const stats = computeRepStats();
    if (stats.length === 0) {
      tbody.innerHTML = `<tr><td colspan="10" class="px-4 py-8 text-center text-muted text-xs">لا يوجد مستخدمين مسجلين حالياً.</td></tr>`;
      return;
    }

    tbody.innerHTML = stats
      .map((row, idx) => {
        const isActive = row.profile.is_active !== false;
        const rankBadge =
          idx === 0
            ? `<span class="w-7 h-7 rounded-full inline-flex items-center justify-center bg-[#F39C12]/20 text-[#B45309] dark:text-[#FBBF24] font-extrabold text-xs">1</span>`
            : idx === 1
            ? `<span class="w-7 h-7 rounded-full inline-flex items-center justify-center bg-zinc-400/20 text-secondary font-extrabold text-xs">2</span>`
            : idx === 2
            ? `<span class="w-7 h-7 rounded-full inline-flex items-center justify-center bg-[#B08D57]/20 text-[#B08D57] font-extrabold text-xs">3</span>`
            : `<span class="text-xs font-bold text-muted tabular-nums">${idx + 1}</span>`;

        return `
          <tr class="${isActive ? "" : "opacity-65"}">
            <td class="px-4 py-3.5 text-center">${rankBadge}</td>
            <td class="px-4 py-3.5 font-bold whitespace-nowrap">
              ${escapeHtml(row.profile.full_name)}
              ${!isActive ? '<span class="mr-1.5 text-[10px] px-1.5 py-0.5 rounded bg-zinc-500/15 text-muted">موقوف</span>' : ""}
            </td>
            <td class="px-4 py-3.5 text-center">
              <button type="button" class="switch-track ${isActive ? "active" : ""}" data-toggle-rep-active="${row.profile.id}" title="تفعيل / إيقاف">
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
    if (!window.Chart || !isAdmin()) return;
    const isDark = document.documentElement.classList.contains("dark");
    const textColor = isDark ? "#e5e0d8" : "#27272a";
    const gridColor = isDark ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.06)";

    Chart.defaults.font.family = "Cairo, sans-serif";
    Chart.defaults.color = textColor;

    const repStats = computeRepStats();
    const barCtx = document.getElementById("repPerformanceChart");
    if (repChartInstance) repChartInstance.destroy();
    repChartInstance = new Chart(barCtx, {
      type: "bar",
      data: {
        labels: repStats.map((r) => r.profile.full_name),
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
        plugins: { legend: { position: "top", align: "start", labels: { usePointStyle: true, boxWidth: 10, padding: 16 } }, tooltip: { rtl: true, textDirection: "rtl" } },
        scales: { x: { grid: { display: false }, ticks: { color: textColor } }, y: { beginAtZero: true, grid: { color: gridColor }, ticks: { stepSize: 1, precision: 0, color: textColor } } },
      },
    });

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
        datasets: [{ data: entries.length ? entries.map((e) => e[1]) : [1], backgroundColor: entries.length ? palette.slice(0, entries.length) : ["#9ca3af"], borderWidth: 2, borderColor: isDark ? "#1a1816" : "#ffffff" }],
      },
      options: { responsive: true, maintainAspectRatio: false, cutout: "62%", plugins: { legend: { position: "bottom", labels: { usePointStyle: true, boxWidth: 10, padding: 12, color: textColor, font: { size: 11 } } }, tooltip: { rtl: true, textDirection: "rtl" } } },
    });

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
          { label: "إجمالي العملاء", data: areaEntries.map((e) => e[1].total), backgroundColor: isDark ? "rgba(245, 166, 35, 0.8)" : "rgba(243, 156, 18, 0.8)", borderRadius: 6, maxBarThickness: 40 },
          { label: "تم التعاقد", data: areaEntries.map((e) => e[1].won), backgroundColor: isDark ? "rgba(52, 211, 153, 0.85)" : "rgba(5, 150, 105, 0.85)", borderRadius: 6, maxBarThickness: 40 },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { position: "top", align: "start", labels: { usePointStyle: true, boxWidth: 10, padding: 14 } }, tooltip: { rtl: true, textDirection: "rtl" } },
        scales: { x: { grid: { display: false }, ticks: { color: textColor } }, y: { beginAtZero: true, grid: { color: gridColor }, ticks: { stepSize: 1, precision: 0, color: textColor } } },
      },
    });
  }

  // ==================== ADMIN USERS MANAGEMENT TAB (`public.profiles`) ====================
  function renderUsersTab() {
    if (!isAdmin()) return;

    const total = state.profiles.length;
    const active = state.profiles.filter((p) => p.is_active !== false).length;
    const admins = state.profiles.filter((p) => p.role === "admin").length;
    const inactive = total - active;

    document.getElementById("usersStatTotal").textContent = total.toLocaleString("ar-EG");
    document.getElementById("usersStatActive").textContent = active.toLocaleString("ar-EG");
    document.getElementById("usersStatAdmins").textContent = admins.toLocaleString("ar-EG");
    document.getElementById("usersStatInactive").textContent = inactive.toLocaleString("ar-EG");

    const tbody = document.getElementById("usersTableBody");
    if (state.profiles.length === 0) {
      tbody.innerHTML = `<tr><td colspan="7" class="px-4 py-10 text-center text-xs text-muted">لا يوجد مستخدمين في جدول profiles.</td></tr>`;
      return;
    }

    tbody.innerHTML = state.profiles
      .map((p) => {
        const isMe = p.id === currentProfile?.id;
        const isActive = p.is_active !== false;
        const leadsCount = state.leads.filter((l) => l.repId === p.id).length;

        return `
          <tr class="${isActive ? "" : "opacity-70"}">
            <td class="px-4 py-3 whitespace-nowrap">
              <div class="font-bold text-sm flex items-center gap-2">
                <span>${escapeHtml(p.full_name)}</span>
                ${isMe ? '<span class="px-1.5 py-0.5 rounded bg-[#B08D57]/15 text-[#B08D57] text-[10px] font-bold">أنت</span>' : ""}
              </div>
              <div class="text-[11px] text-muted tabular-nums">${leadsCount} عميل مسند</div>
            </td>
            <td class="px-4 py-3 whitespace-nowrap text-xs text-secondary" dir="ltr" style="text-align:right;">
              ${escapeHtml(p.email || "—")}
            </td>
            <td class="px-4 py-3 text-center whitespace-nowrap">
              <select
                class="input-field h-8 px-2.5 rounded-lg text-xs font-bold"
                data-user-role-select="${p.id}"
                ${isMe ? "disabled title='لا يمكنك تغيير صلاحيتك الحالية'" : ""}
              >
                <option value="sales" ${p.role === "sales" ? "selected" : ""}>مندوب (sales)</option>
                <option value="admin" ${p.role === "admin" ? "selected" : ""}>مدير (admin)</option>
              </select>
            </td>
            <td class="px-4 py-3 text-center whitespace-nowrap">
              <div class="inline-flex items-center gap-1.5">
                <input
                  type="number"
                  min="0"
                  step="100000"
                  value="${Number(p.monthly_target) || 0}"
                  data-user-target-input="${p.id}"
                  class="input-field w-28 h-8 px-2 rounded-lg text-xs font-bold tabular-nums text-center"
                />
                <button
                  type="button"
                  data-save-user-target="${p.id}"
                  class="btn-ghost h-8 px-2 rounded-lg text-[11px] font-bold hover:border-[#B08D57] hover:text-[#B08D57]"
                  title="حفظ الهدف الشهري"
                >
                  حفظ
                </button>
              </div>
            </td>
            <td class="px-4 py-3 text-center whitespace-nowrap">
              ${
                isActive
                  ? '<span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">نشط</span>'
                  : '<span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-red-500/15 text-red-700 dark:text-red-300">موقوف</span>'
              }
            </td>
            <td class="px-4 py-3 text-center whitespace-nowrap">
              <button
                type="button"
                class="switch-track ${isActive ? "active" : ""}"
                data-toggle-rep-active="${p.id}"
                ${isMe ? "disabled style='opacity:0.45;cursor:not-allowed;' title='لا يمكنك إيقاف حسابك الحالي'" : "title='تفعيل / إيقاف الحساب'"}
              >
                <span class="switch-thumb"></span>
              </button>
            </td>
            <td class="px-4 py-3 text-center whitespace-nowrap">
              <button
                type="button"
                data-remove-rep="${p.id}"
                ${isMe ? "disabled class='opacity-30 cursor-not-allowed w-8 h-8 rounded-lg inline-flex items-center justify-center'" : "class='btn-ghost w-8 h-8 rounded-lg inline-flex items-center justify-center hover:text-red-600 hover:border-red-500/40'"}
                title="${isMe ? "لا يمكنك حذف حسابك" : "حذف المستخدم من profiles"}"
              >
                <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
              </button>
            </td>
          </tr>
        `;
      })
      .join("");
    refreshIcons();
  }

  async function handleUpdateUserRole(profileId, newRole) {
    if (!isAdmin() || !supabaseClient) return;
    const p = getProfileById(profileId);
    if (!p || p.role === newRole) return;
    try {
      const { error } = await supabaseClient.from("profiles").update({ role: newRole }).eq("id", profileId);
      if (error) throw error;
      p.role = newRole;
      renderUsersTab();
      showToast(`تم تحديث صلاحية «${p.full_name}» إلى ${newRole === "admin" ? "مدير (admin)" : "مندوب (sales)"}.`);
    } catch (err) {
      showToast(friendlyError(err, "تعذّر تحديث الصلاحية، حاول مرة أخرى."), "error");
      renderUsersTab();
    }
  }

  async function handleUpdateUserTarget(profileId, btnEl) {
    if (!isAdmin() || !supabaseClient) return;
    const input = document.querySelector(`[data-user-target-input="${profileId}"]`);
    if (!input) return;
    const newTarget = Math.max(0, Number(input.value) || 0);
    const p = getProfileById(profileId);
    if (!p) return;

    await withButtonLoading(btnEl, async () => {
      const { error } = await supabaseClient.from("profiles").update({ monthly_target: newTarget }).eq("id", profileId);
      if (error) {
        showToast(`تعذّر حفظ الهدف: ${error.message}`, "error");
        return;
      }
      p.monthly_target = newTarget;
      showToast(`تم حفظ الهدف الشهري لـ «${p.full_name}».`);
    }, "...");
  }

  async function toggleRepActive(profileId) {
    if (!isAdmin() || !supabaseClient) return;
    if (profileId === currentProfile?.id) {
      showToast("لا يمكنك إيقاف حسابك الحالي.", "error");
      return;
    }
    const p = getProfileById(profileId);
    if (!p) return;
    const nextVal = p.is_active === false;

    try {
      const { error } = await supabaseClient.from("profiles").update({ is_active: nextVal }).eq("id", profileId);
      if (error) throw error;
      p.is_active = nextVal;
      renderAll();
      showToast(nextVal ? `تم تفعيل حساب «${p.full_name}».` : `تم إيقاف حساب «${p.full_name}» واستبعاده من Round-Robin.`, "info");
    } catch (err) {
      showToast(friendlyError(err, "تعذّر التحديث، حاول مرة أخرى."), "error");
    }
  }

  async function handleRemoveProfile(profileId) {
    if (!isAdmin() || !supabaseClient) return;
    if (profileId === currentProfile?.id) return;
    const p = getProfileById(profileId);
    if (!p) return;

    const assignedCount = state.leads.filter((l) => l.repId === profileId).length;
    if (!confirm(`هل أنت متأكد من حذف ملف «${p.full_name}» من جدول profiles؟${assignedCount > 0 ? ` (سيتم نقل ${assignedCount} عميل لأول مندوب متاح)` : ""}`)) {
      return;
    }

    try {
      const remaining = state.profiles.filter((x) => x.id !== profileId);
      const fallbackId = remaining.find((x) => x.is_active !== false)?.id || remaining[0]?.id || null;

      if (assignedCount > 0 && fallbackId) {
        await supabaseClient.from("leads").update({ rep_id: fallbackId }).eq("rep_id", profileId);
      }
      const { error } = await supabaseClient.from("profiles").delete().eq("id", profileId);
      if (error) throw error;

      await loadAllDataFromSupabase(true);
      showToast(`تم حذف ملف «${p.full_name}».`, "info");
    } catch (err) {
      showToast(friendlyError(err, "تعذّر الحذف، حاول مرة أخرى."), "error");
    }
  }

  // Create new user via SECONDARY temporary Supabase client with persistSession: false
  async function handleAddUserSubmit(e) {
    e.preventDefault();
    if (!isAdmin()) return;

    const errBox = document.getElementById("addUserErrorBox");
    errBox.classList.add("hidden");

    const cfg = getSupabaseConfig();
    if (!cfg || !cfg.url || !cfg.key) {
      errBox.textContent = "بيانات اتصال Supabase غير موجودة.";
      errBox.classList.remove("hidden");
      return;
    }

    const fullName = document.getElementById("newUserFullName").value.trim();
    const email = document.getElementById("newUserEmail").value.trim();
    const password = document.getElementById("newUserPassword").value;
    const role = document.getElementById("newUserRole").value === "admin" ? "admin" : "sales";
    const monthlyTarget = Math.max(0, Number(document.getElementById("newUserTarget").value) || 0);
    const btn = document.getElementById("addUserSubmitBtn");

    await withButtonLoading(btn, async () => {
      try {
        // Secondary temporary client so the Admin session is NEVER overwritten
        const tempClient = window.supabase.createClient(cfg.url, cfg.key, {
          auth: {
            persistSession: false,
            autoRefreshToken: false,
            detectSessionInUrl: false,
          },
        });

        const { data: signUpData, error: signUpErr } = await tempClient.auth.signUp({
          email,
          password,
          options: { data: { full_name: fullName } },
        });

        if (signUpErr) throw signUpErr;

        const newUserId = signUpData?.user?.id;
        if (!newUserId) {
          throw new Error("تم الطلب لكن لم يُرجع الخادم معرف المستخدم. تحقق من إعدادات Confirm email.");
        }

        // Upsert/update profile with role & monthly_target using Admin's authenticated client
        const { error: profileErr } = await supabaseClient.from("profiles").upsert({
          id: newUserId,
          full_name: fullName,
          email,
          role,
          monthly_target: monthlyTarget,
          is_active: true,
        });
        if (profileErr) {
          console.warn("Profile upsert warning:", profileErr);
          throw new Error(`تم إنشاء حساب Auth لكن تعذّر تحديث profiles: ${profileErr.message}`);
        }

        document.getElementById("addUserForm").reset();
        closeModal("addUserModal");
        await loadAllDataFromSupabase(true);
        showToast(`تم إنشاء حساب «${fullName}» بنجاح! تأكد من تعطيل Confirm email في Supabase Auth للدخول الفوري.`);
      } catch (err) {
        console.error("Create user error:", err);
        errBox.textContent = err.message || "تعذّر إنشاء المستخدم.";
        errBox.classList.remove("hidden");
      }
    }, "جاري الإنشاء...");
  }

  // ==================== FULL RENDER & TABS ====================
  function renderAll() {
    populateDynamicSelects();
    renderKPIs();
    renderLeadsSection();
    renderOverdueTab();
    if (activeTab === "analytics" && isAdmin()) {
      renderLeaderboard();
      renderCharts();
    }
    if (activeTab === "users" && isAdmin()) {
      renderUsersTab();
    }
  }

  function switchTab(tabName) {
    if ((tabName === "analytics" || tabName === "users") && !isAdmin()) {
      showToast("هذا القسم متاح لمدير الفريق فقط.", "error");
      tabName = "overview";
    }
    activeTab = tabName;
    document.querySelectorAll(".tab-btn").forEach((btn) => btn.classList.toggle("active", btn.dataset.tab === tabName));
    document.getElementById("tab-overview").classList.toggle("hidden", tabName !== "overview");
    document.getElementById("tab-overdue").classList.toggle("hidden", tabName !== "overdue");
    document.getElementById("tab-analytics").classList.toggle("hidden", tabName !== "analytics");
    document.getElementById("tab-users").classList.toggle("hidden", tabName !== "users");

    if (tabName === "overdue") renderOverdueTab();
    else if (tabName === "analytics") {
      renderLeaderboard();
      renderCharts();
    } else if (tabName === "users") renderUsersTab();
    else renderLeadsSection();
    refreshIcons();
  }

  // ==================== WHATSAPP TEMPLATE POPOVER ====================
  function openWaPopover(leadId, triggerBtn) {
    const lead = state.leads.find((l) => l.id === leadId);
    if (!lead) return;
    const popover = document.getElementById("waTemplatePopover");
    const list = document.getElementById("waTemplateList");

    list.innerHTML = WHATSAPP_TEMPLATES.map(
      (tpl) => `
        <a href="${buildWhatsAppUrlFromTemplate(lead, tpl)}" target="_blank" rel="noopener noreferrer"
           class="flex items-start gap-2.5 p-2 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 transition" data-wa-template-link="1">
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
    let left = rect.left;
    if (left + 260 > window.innerWidth - 12) left = window.innerWidth - 272;
    if (left < 12) left = 12;
    let top = rect.bottom + 6;
    if (top + 220 > window.innerHeight) top = Math.max(12, rect.top - 210);
    popover.style.left = `${left}px`;
    popover.style.top = `${top}px`;
  }

  function closeWaPopover() {
    document.getElementById("waTemplatePopover").classList.add("hidden");
  }

  // ==================== LEAD CRUD ====================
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
    } else hint.classList.add("hidden");

    const dup = findDuplicateLeadByPhone(phoneInput, editingId);
    if (dup) {
      warning.classList.remove("hidden");
      details.textContent = `هذا الرقم مسجل بالفعل للعميل «${dup.name}» والمسند إلى «${getRepName(dup.repId)}» (المرحلة: ${getStageMeta(dup.stage).label}).`;
    } else warning.classList.add("hidden");
    refreshIcons();
    return dup;
  }

  function openAddLeadModal() {
    document.getElementById("leadForm").reset();
    document.getElementById("leadId").value = "";
    document.getElementById("duplicatePhoneWarning").classList.add("hidden");
    document.getElementById("normalizedPhoneHint").classList.add("hidden");
    document.getElementById("leadModalTitle").innerHTML = `<i data-lucide="user-plus" class="w-5 h-5 text-[#B08D57]"></i><span>إضافة عميل جديد</span>`;
    document.getElementById("initialNoteGroup").classList.remove("hidden");
    document.getElementById("leadNextFollowUp").value = addDaysISO(1);
    document.getElementById("leadStage").value = "new";
    document.getElementById("leadPriority").value = "medium";
    const defaultRep = isAdmin() ? getNextRoundRobinRepId() : currentProfile?.id;
    if (defaultRep) document.getElementById("leadRep").value = defaultRep;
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
    document.getElementById("initialNoteGroup").classList.add("hidden");
    document.getElementById("leadModalTitle").innerHTML = `<i data-lucide="pencil" class="w-5 h-5 text-[#B08D57]"></i><span>تعديل بيانات العميل</span>`;
    updateDuplicatePhoneWarningUI();
    openModal("leadModal");
  }

  async function handleSaveLead(e) {
    e.preventDefault();
    const btn = document.getElementById("saveLeadSubmitBtn");
    const id = document.getElementById("leadId").value;
    const normalizedPhone = normalizeEgyptianPhone(document.getElementById("leadPhone").value.trim());

    if (!normalizedPhone || normalizedPhone.length < 10) {
      showToast("يرجى إدخال رقم هاتف مصري صحيح (01xxxxxxxxx).", "error");
      return;
    }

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

    await withButtonLoading(btn, async () => {
      try {
        if (id) {
          const prev = state.leads.find((l) => l.id === id);
          if (!prev) return;

          await cloudUpdateLead(id, {
            name: payload.name,
            phone: payload.phone,
            area: payload.area,
            budget: payload.budget,
            stage: payload.stage,
            rep_id: payload.repId || null,
            priority: payload.priority,
            source: payload.source,
            next_follow_up: payload.nextFollowUp || null,
          });

          if (prev.stage !== payload.stage) {
            recordNoteLocalAndCloud(prev, `تم تغيير الحالة من «${getStageMeta(prev.stage).label}» إلى «${getStageMeta(payload.stage).label}» بواسطة ${currentActorName()}`, "system");
          }
          if (prev.repId !== payload.repId) {
            recordNoteLocalAndCloud(prev, `تم تحويل العميل من «${getRepName(prev.repId)}» إلى «${getRepName(payload.repId)}» بواسطة ${currentActorName()}`, "system");
          }
          if ((prev.nextFollowUp || "") !== (payload.nextFollowUp || "")) {
            recordNoteLocalAndCloud(prev, `تم تحديث موعد المتابعة القادمة إلى ${formatDateArabic(payload.nextFollowUp)} بواسطة ${currentActorName()}`, "system");
          }

          Object.assign(prev, payload);
          showToast("تم تحديث بيانات العميل بنجاح.");
        } else {
          const initialNote = document.getElementById("leadInitialNote").value.trim();
          const { data, error } = await supabaseClient
            .from("leads")
            .insert({
              name: payload.name,
              phone: payload.phone,
              area: payload.area,
              budget: payload.budget,
              stage: payload.stage,
              rep_id: payload.repId || null,
              priority: payload.priority,
              source: payload.source,
              next_follow_up: payload.nextFollowUp || null,
            })
            .select()
            .single();
          if (error) throw error;

          await cloudInsertNote(data.id, `تم إضافة العميل وإسناده إلى «${getRepName(payload.repId)}» بواسطة ${currentActorName()}`, "system");
          if (initialNote) await cloudInsertNote(data.id, initialNote, "manual");
          await loadAllDataFromSupabase(true);
          showToast("تم إضافة العميل الجديد بنجاح.");
        }

        closeModal("leadModal");
        renderAll();
      } catch (err) {
        showToast(friendlyError(err, "فشل حفظ البيانات، حاول مرة أخرى."), "error");
      }
    });
  }

  async function handleDeleteLead(leadId) {
    if (!isAdmin()) {
      showToast("صلاحية الحذف متاحة لمدير الفريق فقط.", "error");
      return;
    }
    const lead = state.leads.find((l) => l.id === leadId);
    if (!lead || !confirm(`هل أنت متأكد من حذف العميل «${lead.name}»؟`)) return;
    try {
      const { error } = await supabaseClient.from("leads").delete().eq("id", leadId);
      if (error) throw error;
      state.leads = state.leads.filter((l) => l.id !== leadId);
      renderAll();
      showToast("تم حذف العميل.", "info");
    } catch (err) {
      showToast(friendlyError(err, "فشل الحذف، حاول مرة أخرى."), "error");
    }
  }

  async function handleStageChange(leadId, newStage) {
    const lead = state.leads.find((l) => l.id === leadId);
    if (!lead || lead.stage === newStage) return;
    const oldLabel = getStageMeta(lead.stage).label;
    const newLabel = getStageMeta(newStage).label;
    lead.stage = newStage;

    try {
      await cloudUpdateLead(lead.id, { stage: newStage });
      recordNoteLocalAndCloud(lead, `تم تغيير الحالة من «${oldLabel}» إلى «${newLabel}» بواسطة ${currentActorName()}`, "system");
      renderAll();
      showToast(`تم نقل «${lead.name}» إلى مرحلة «${newLabel}».`);
    } catch (err) {
      showToast(friendlyError(err, "تعذّر تحديث المرحلة، حاول مرة أخرى."), "error");
      loadAllDataFromSupabase(true);
    }
  }

  async function handleQuickReschedule(leadId, addDays) {
    const lead = state.leads.find((l) => l.id === leadId);
    if (!lead) return;
    const newDate = addDaysISO(Number(addDays));
    const label = addDays === 1 ? "بكرة" : addDays === 3 ? "بعد 3 أيام" : "الأسبوع الجاي";

    try {
      await cloudUpdateLead(lead.id, { next_follow_up: newDate });
      lead.nextFollowUp = newDate;
      recordNoteLocalAndCloud(lead, `تم تأجيل موعد المتابعة إلى ${formatDateArabic(newDate)} (${label}) بواسطة ${currentActorName()}`, "system");
      renderAll();
      showToast(`تمت جدولة متابعة «${lead.name}» لـ ${label}.`);
    } catch (err) {
      showToast(friendlyError(err, "تعذّر تحديث الموعد، حاول مرة أخرى."), "error");
    }
  }

  // ==================== NOTES TIMELINE MODAL ====================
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
              <span class="tabular-nums flex items-center gap-1"><i data-lucide="clock" class="w-3 h-3"></i>${escapeHtml(n.timestamp || "")}</span>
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
      recordNoteLocalAndCloud(lead, text, "manual");
      if (nextDate && nextDate !== lead.nextFollowUp) {
        await cloudUpdateLead(lead.id, { next_follow_up: nextDate });
        lead.nextFollowUp = nextDate;
        recordNoteLocalAndCloud(lead, `تم تحديث موعد المتابعة القادمة إلى ${formatDateArabic(nextDate)} بواسطة ${currentActorName()}`, "system");
      }
      document.getElementById("newNoteText").value = "";
      renderNotesTimeline(lead);
      renderAll();
      showToast("تم حفظ ملاحظة المتابعة بنجاح.");
    });
  }

  // ==================== CALL OUTCOMES MODAL (تسجيل مكالمة) ====================
  function openCallOutcomeModal(leadId) {
    const lead = state.leads.find((l) => l.id === leadId);
    if (!lead) return;

    document.getElementById("callLeadId").value = lead.id;
    document.getElementById("selectedCallOutcome").value = "";
    document.getElementById("callModalLeadName").textContent = `${lead.name} • ${lead.area}`;
    const normPhone = normalizeEgyptianPhone(lead.phone) || lead.phone;
    document.getElementById("callModalLeadPhone").textContent = normPhone;
    document.getElementById("callModalTelLink").href = `tel:${normPhone}`;

    // Reset default inputs
    const tomorrow = addDaysISO(1);
    document.getElementById("callInterestedDate").value = tomorrow;
    document.getElementById("callInterestedNote").value = "";
    document.getElementById("callVisitDate").value = tomorrow;
    document.getElementById("callVisitTime").value = "14:00";
    const defaultRetry = document.querySelector('input[name="noAnswerRetryDays"][value="1"]');
    if (defaultRetry) defaultRetry.checked = true;
    const defaultReason = document.querySelector('input[name="notInterestedReason"][value="غير مهتم"]');
    if (defaultReason) defaultReason.checked = true;

    document.getElementById("callOutcomeError").classList.add("hidden");
    document.getElementById("saveCallOutcomeBtn").disabled = true;

    // Clear active styles & hide panels
    document.querySelectorAll(".call-outcome-btn").forEach((b) => {
      b.classList.remove("ring-2", "ring-[#B08D57]", "ring-offset-2", "dark:ring-offset-[#1a1816]");
    });
    ["callPanelNoAnswer", "callPanelInterested", "callPanelSiteVisit", "callPanelNotInterested"].forEach((id) => {
      document.getElementById(id).classList.add("hidden");
    });

    openModal("callOutcomeModal");
  }

  function selectCallOutcome(outcome) {
    document.getElementById("selectedCallOutcome").value = outcome;
    document.getElementById("callOutcomeError").classList.add("hidden");
    document.getElementById("saveCallOutcomeBtn").disabled = false;

    document.querySelectorAll(".call-outcome-btn").forEach((b) => {
      const isSelected = b.dataset.callOutcome === outcome;
      b.classList.toggle("ring-2", isSelected);
      b.classList.toggle("ring-[#B08D57]", isSelected);
      b.classList.toggle("ring-offset-2", isSelected);
      b.classList.toggle("dark:ring-offset-[#1a1816]", isSelected);
    });

    document.getElementById("callPanelNoAnswer").classList.toggle("hidden", outcome !== "no_answer");
    document.getElementById("callPanelInterested").classList.toggle("hidden", outcome !== "interested");
    document.getElementById("callPanelSiteVisit").classList.toggle("hidden", outcome !== "site_visit");
    document.getElementById("callPanelNotInterested").classList.toggle("hidden", outcome !== "not_interested");
  }

  async function handleSaveCallOutcome(e) {
    e.preventDefault();
    const leadId = document.getElementById("callLeadId").value;
    const outcome = document.getElementById("selectedCallOutcome").value;
    const errBox = document.getElementById("callOutcomeError");
    const submitBtn = document.getElementById("saveCallOutcomeBtn");

    errBox.classList.add("hidden");
    const lead = state.leads.find((l) => l.id === leadId);
    if (!lead || !outcome) {
      errBox.textContent = "يرجى اختيار نتيجة المكالمة أولاً.";
      errBox.classList.remove("hidden");
      return;
    }

    const patch = {};
    let noteText = "";

    if (outcome === "no_answer") {
      const retryDays = Number(document.querySelector('input[name="noAnswerRetryDays"]:checked')?.value || 1);
      const nextDate = addDaysISO(retryDays);
      patch.next_follow_up = nextDate;
      noteText = `نتيجة المكالمة: لم يرد — تم جدولة المتابعة القادمة في ${formatDateArabic(nextDate)}`;
    } else if (outcome === "interested") {
      const nextDate = document.getElementById("callInterestedDate").value || addDaysISO(1);
      const details = document.getElementById("callInterestedNote").value.trim();
      patch.next_follow_up = nextDate;
      if (lead.stage === "new" || lead.stage === "contacted") {
        patch.stage = "followup";
      }
      noteText = `نتيجة المكالمة: مهتم وطلب تفاصيل — متابعة في ${formatDateArabic(nextDate)}${details ? `\nالتفاصيل: ${details}` : ""}`;
    } else if (outcome === "site_visit") {
      const visitDate = document.getElementById("callVisitDate").value;
      const visitTime = document.getElementById("callVisitTime").value;
      if (!visitDate || !visitTime) {
        errBox.textContent = "يرجى تحديد تاريخ ووقت المعاينة.";
        errBox.classList.remove("hidden");
        return;
      }
      patch.stage = "meeting";
      patch.next_follow_up = visitDate;
      noteText = `نتيجة المكالمة: تم تحديد معاينة يوم ${formatDateArabic(visitDate)} الساعة ${visitTime}`;
    } else if (outcome === "not_interested") {
      const reason = document.querySelector('input[name="notInterestedReason"]:checked')?.value || "غير مهتم";
      patch.stage = "lost";
      patch.next_follow_up = null;
      noteText = `نتيجة المكالمة: ${reason} — تم إغلاق العميل كـ مرفوض وإلغاء المتابعة القادمة.`;
    }

    await withButtonLoading(submitBtn, async () => {
      try {
        await cloudUpdateLead(lead.id, patch);

        if (patch.stage !== undefined) lead.stage = patch.stage;
        if ("next_follow_up" in patch) lead.nextFollowUp = patch.next_follow_up || "";

        recordNoteLocalAndCloud(lead, noteText, "system");
        closeModal("callOutcomeModal");
        renderAll();
        showToast("تم تسجيل المكالمة وتحديث حالة العميل");
      } catch (err) {
        showToast(friendlyError(err, "تعذّر حفظ نتيجة المكالمة، حاول مرة أخرى."), "error");
      }
    }, "جاري الحفظ...");
  }

  // ==================== EXPORT / IMPORT / BULK PASTE ====================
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
    const headers = ["الاسم", "الهاتف", "المنطقة", "الميزانية (ج.م)", "المرحلة", "مندوب المبيعات", "الأولوية", "المصدر", "المتابعة القادمة"];
    const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows = state.leads.map((l) =>
      [l.name, normalizeEgyptianPhone(l.phone), l.area, l.budget || 0, getStageMeta(l.stage).label, getRepName(l.repId), PRIORITY_META[l.priority]?.label || "متوسطة", l.source || "", l.nextFollowUp || ""].map(esc).join(",")
    );
    triggerDownload("\uFEFF" + [headers.map(esc).join(","), ...rows].join("\r\n"), `realestate-leads-${getTodayISO()}.csv`, "text/csv;charset=utf-8;");
    showToast("تم تصدير ملف CSV متوافق مع Excel.");
  }

  function exportJSON() {
    if (!isAdmin()) return;
    triggerDownload(JSON.stringify({ exportedAt: new Date().toISOString(), version: 3, data: state }, null, 2), `realestate-backup-${getTodayISO()}.json`, "application/json");
    showToast("تم تصدير النسخة الاحتياطية JSON.");
  }

  function parsePasteText(raw) {
    const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const seen = new Set();
    const results = [];
    for (const line of lines) {
      const delimiter = line.includes("\t") ? "\t" : line.includes(";") ? ";" : ",";
      const cols = line.split(delimiter).map((c) => c.trim().replace(/^"|"$/g, ""));
      if (cols.length < 2) continue;
      const [name, phoneRaw, area, budgetRaw, statusRaw, repRaw, followUpRaw] = cols;
      if (name === "الاسم" || name.toLowerCase() === "name") continue;

      const phone = normalizeEgyptianPhone(phoneRaw);
      const existingDup = findDuplicateLeadByPhone(phone);
      const batchDup = phone && seen.has(phone);
      if (phone) seen.add(phone);

      let repId = "";
      if (repRaw) {
        const match = state.profiles.find((p) => p.full_name.trim() === repRaw.trim());
        if (match) repId = match.id;
      }

      results.push({
        name: name || "عميل بدون اسم",
        phone,
        area: area || "الكوامل",
        budget: Number(String(budgetRaw || "").replace(/[^\d.]/g, "")) || 0,
        stage: mapStatusInputToStageId(statusRaw),
        repNameRaw: repRaw ? repRaw.trim() : "",
        repId,
        nextFollowUp: parseISODate(followUpRaw) ? followUpRaw.trim() : addDaysISO(1),
        isDuplicate: Boolean(existingDup || batchDup),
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
    document.getElementById("confirmPasteImportBtn").disabled = valid.length === 0;

    const box = document.getElementById("pastePreviewBox");
    const tbody = document.getElementById("pastePreviewBody");
    if (parsedPasteLeads.length === 0) {
      box.classList.add("hidden");
      return;
    }
    box.classList.remove("hidden");
    tbody.innerHTML = parsedPasteLeads
      .slice(0, 60)
      .map(
        (r) => `
          <tr class="${r.isDuplicate ? "row-overdue opacity-75" : ""}">
            <td class="px-3 py-2">${r.isDuplicate ? '<span class="px-1.5 py-0.5 rounded bg-red-600/15 text-red-700 dark:text-red-300 font-bold text-[10px]">مكرر</span>' : '<span class="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-bold text-[10px]">جديد</span>'}</td>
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
    if (!isAdmin()) return;
    const valid = parsedPasteLeads.filter((r) => !r.isDuplicate);
    if (valid.length === 0) return;

    const btn = document.getElementById("confirmPasteImportBtn");
    await withButtonLoading(btn, async () => {
      const inserts = valid.map((item) => ({
        name: item.name,
        phone: item.phone,
        area: item.area,
        budget: item.budget,
        stage: item.stage,
        rep_id: item.repId || getNextRoundRobinRepId() || null,
        priority: item.budget >= 3500000 ? "high" : "medium",
        source: "استيراد Excel",
        next_follow_up: item.nextFollowUp || null,
      }));
      const { error } = await supabaseClient.from("leads").insert(inserts);
      if (error) {
        showToast(`فشل الاستيراد: ${error.message}`, "error");
        return;
      }
      document.getElementById("pasteTextarea").value = "";
      parsedPasteLeads = [];
      updatePastePreview();
      closeModal("pasteModal");
      await loadAllDataFromSupabase(true);
      showToast(`تم استيراد ${valid.length} عميل بنجاح!`);
    }, "جاري الاستيراد...");
  }

  // ==================== TARGET MODAL ====================
  function openTargetModal() {
    if (!isAdmin()) return;
    document.getElementById("targetAmountInput").value = state.target.amount || 0;
    document.getElementById("targetDealsInput").value = state.target.deals || 1;
    openModal("targetModal");
  }

  async function handleSaveTarget(e) {
    e.preventDefault();
    if (!isAdmin()) return;
    const btn = document.getElementById("saveTargetSubmitBtn");
    await withButtonLoading(btn, async () => {
      const amount = Math.max(0, Number(document.getElementById("targetAmountInput").value) || 0);
      const deals = Math.max(1, Number(document.getElementById("targetDealsInput").value) || 1);
      const { error } = await supabaseClient.from("app_settings").upsert({ id: 1, target_amount: amount, target_deals: deals });
      if (error) {
        showToast(`تعذّر حفظ الهدف: ${error.message}`, "error");
        return;
      }
      state.target = { amount, deals };
      closeModal("targetModal");
      renderKPIs();
      showToast("تم تحديث الهدف الشهري بنجاح.");
    });
  }

  function clearAllFilters() {
    Object.assign(filters, { search: "", repId: "all", stage: "all", area: "all", source: "all", priority: "all", overdueOnly: false, todayOnly: false });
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
    // Theme toggles (login screen + header)
    document.getElementById("themeToggleBtn").addEventListener("click", toggleTheme);
    document.getElementById("authThemeToggleBtn").addEventListener("click", toggleTheme);

    // Login screen events
    document.getElementById("loginForm").addEventListener("submit", handleLoginSubmit);
    document.getElementById("togglePasswordBtn").addEventListener("click", () => {
      const inp = document.getElementById("loginPassword");
      const icon = document.getElementById("togglePasswordIcon");
      const isPass = inp.type === "password";
      inp.type = isPass ? "text" : "password";
      icon.setAttribute("data-lucide", isPass ? "eye-off" : "eye");
      refreshIcons();
    });
    document.getElementById("logoutBtn").addEventListener("click", handleLogout);

    // Dropdown menu
    const dataMenuBtn = document.getElementById("dataMenuBtn");
    const dataMenuDropdown = document.getElementById("dataMenuDropdown");
    dataMenuBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      dataMenuDropdown.classList.toggle("hidden");
    });
    document.addEventListener("click", (e) => {
      dataMenuDropdown.classList.add("hidden");
      if (!e.target.closest("#waTemplatePopover") && !e.target.closest("[data-wa-picker]")) closeWaPopover();
    });
    document.getElementById("closeWaPopoverBtn").addEventListener("click", closeWaPopover);

    // Delegated clicks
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
      const resched = e.target.closest("[data-reschedule-id]");
      if (resched) {
        handleQuickReschedule(resched.dataset.rescheduleId, Number(resched.dataset.rescheduleDays));
        return;
      }
      const toggleRep = e.target.closest("[data-toggle-rep-active]");
      if (toggleRep && !toggleRep.disabled) {
        toggleRepActive(toggleRep.dataset.toggleRepActive);
        return;
      }
      const saveTargetBtn = e.target.closest("[data-save-user-target]");
      if (saveTargetBtn) {
        handleUpdateUserTarget(saveTargetBtn.dataset.saveUserTarget, saveTargetBtn);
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
        if (act === "open-paste" && isAdmin()) openModal("pasteModal");
        else if (act === "open-users-tab" && isAdmin()) switchTab("users");
        else if (act === "open-target" && isAdmin()) openTargetModal();
        else if (act === "open-supabase" && isAdmin()) {
          const cfg = getSupabaseConfig();
          document.getElementById("sbUrlInput").value = cfg?.url || "";
          document.getElementById("sbKeyInput").value = cfg?.key || "";
          openModal("supabaseModal");
        } else if (act === "export-csv") exportCSV();
        else if (act === "export-json" && isAdmin()) exportJSON();
        else if (act === "import-json" && isAdmin()) document.getElementById("jsonFileInput").click();
        else if (act === "logout") handleLogout();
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
      const callBtn = e.target.closest("[data-action-call]");
      if (callBtn) openCallOutcomeModal(callBtn.dataset.actionCall);
      const outcomeBtn = e.target.closest("[data-call-outcome]");
      if (outcomeBtn) selectCallOutcome(outcomeBtn.dataset.callOutcome);
      const editBtn = e.target.closest("[data-action-edit]");
      if (editBtn) openEditLeadModal(editBtn.dataset.actionEdit);
      const noteBtn = e.target.closest("[data-action-note]");
      if (noteBtn) openNotesModal(noteBtn.dataset.actionNote);
      const delBtn = e.target.closest("[data-action-delete]");
      if (delBtn) handleDeleteLead(delBtn.dataset.actionDelete);
      const removeRepBtn = e.target.closest("[data-remove-rep]");
      if (removeRepBtn && !removeRepBtn.disabled) handleRemoveProfile(removeRepBtn.dataset.removeRep);
    });

    // Inline selects
    document.addEventListener("change", (e) => {
      const stageSel = e.target.closest("[data-inline-stage]");
      if (stageSel) handleStageChange(stageSel.dataset.inlineStage, stageSel.value);
      const roleSel = e.target.closest("[data-user-role-select]");
      if (roleSel) handleUpdateUserRole(roleSel.dataset.userRoleSelect, roleSel.value);
    });

    // Tabs
    document.querySelectorAll(".tab-btn").forEach((btn) => btn.addEventListener("click", () => switchTab(btn.dataset.tab)));

    // View toggles
    document.getElementById("viewTableBtn").addEventListener("click", () => { currentView = "table"; renderLeadsSection(); });
    document.getElementById("viewKanbanBtn").addEventListener("click", () => { currentView = "kanban"; renderLeadsSection(); });

    // Pagination
    document.getElementById("showMoreLeadsBtn").addEventListener("click", () => { visibleRowsLimit += PAGE_SIZE; renderLeadsSection(); });
    document.getElementById("showAllLeadsBtn").addEventListener("click", () => { visibleRowsLimit = Number.MAX_SAFE_INTEGER; renderLeadsSection(); });

    // Primary buttons
    document.getElementById("addLeadBtn").addEventListener("click", openAddLeadModal);
    document.getElementById("editTargetBtn").addEventListener("click", openTargetModal);
    document.getElementById("openAddUserModalBtn").addEventListener("click", () => {
      document.getElementById("addUserErrorBox").classList.add("hidden");
      openModal("addUserModal");
    });

    // Filters
    document.getElementById("quickFilterOverdueBtn").addEventListener("click", () => {
      filters.overdueOnly = true; filters.todayOnly = false; visibleRowsLimit = PAGE_SIZE; switchTab("overview");
    });
    const toggleToday = () => {
      filters.todayOnly = !filters.todayOnly; if (filters.todayOnly) filters.overdueOnly = false; visibleRowsLimit = PAGE_SIZE; switchTab("overview");
    };
    document.getElementById("kpiTodayCard").addEventListener("click", toggleToday);
    document.getElementById("todayQuickBtn").addEventListener("click", toggleToday);
    document.getElementById("goToOverdueTabBtn").addEventListener("click", () => switchTab("overdue"));

    document.getElementById("searchInput").addEventListener("input", (e) => { filters.search = e.target.value; visibleRowsLimit = PAGE_SIZE; renderLeadsSection(); });
    document.getElementById("filterRep").addEventListener("change", (e) => { filters.repId = e.target.value; visibleRowsLimit = PAGE_SIZE; renderLeadsSection(); });
    document.getElementById("filterStage").addEventListener("change", (e) => { filters.stage = e.target.value; visibleRowsLimit = PAGE_SIZE; renderLeadsSection(); });
    document.getElementById("filterArea").addEventListener("change", (e) => { filters.area = e.target.value; visibleRowsLimit = PAGE_SIZE; renderLeadsSection(); });
    document.getElementById("filterSource").addEventListener("change", (e) => { filters.source = e.target.value; visibleRowsLimit = PAGE_SIZE; renderLeadsSection(); });
    document.getElementById("filterPriority").addEventListener("change", (e) => { filters.priority = e.target.value; visibleRowsLimit = PAGE_SIZE; renderLeadsSection(); });
    document.getElementById("sortSelect").addEventListener("change", (e) => { filters.sort = e.target.value; renderLeadsSection(); });
    document.getElementById("chipOverdueOnly").addEventListener("click", () => { filters.overdueOnly = !filters.overdueOnly; if (filters.overdueOnly) filters.todayOnly = false; renderLeadsSection(); });
    document.getElementById("chipTodayOnly").addEventListener("click", () => { filters.todayOnly = !filters.todayOnly; if (filters.todayOnly) filters.overdueOnly = false; renderLeadsSection(); });
    document.getElementById("clearFiltersBtn").addEventListener("click", clearAllFilters);
    document.getElementById("emptyResetFiltersBtn").addEventListener("click", clearAllFilters);
    document.getElementById("overdueRepFilter").addEventListener("change", (e) => { filters.overdueTabRep = e.target.value; renderOverdueTab(); });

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
    document.getElementById("callOutcomeForm").addEventListener("submit", handleSaveCallOutcome);
    document.getElementById("targetForm").addEventListener("submit", handleSaveTarget);
    document.getElementById("addUserForm").addEventListener("submit", handleAddUserSubmit);

    // Supabase settings modal
    document.getElementById("supabaseForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!isAdmin()) return;
      const btn = document.getElementById("sbConnectBtn");
      const url = document.getElementById("sbUrlInput").value.trim();
      const key = document.getElementById("sbKeyInput").value.trim();
      await withButtonLoading(btn, async () => {
        saveSupabaseConfig(url, key);
        supabaseClient = null;
        ensureSupabaseClient();
        closeModal("supabaseModal");
        await loadAllDataFromSupabase();
        showToast("تم تحديث إعدادات الاتصال بنجاح.");
      });
    });

    // Quick Paste Modal
    document.getElementById("pasteTextarea").addEventListener("input", updatePastePreview);
    document.getElementById("confirmPasteImportBtn").addEventListener("click", confirmPasteImport);
    document.getElementById("fillPasteExampleBtn").addEventListener("click", () => {
      document.getElementById("pasteTextarea").value = [
        `طارق فوزي عبد المجيد\t+20 109-988-7766\tالكوامل\t2200000\tجديد\t\t${addDaysISO(2)}`,
        `دعاء سعيد حسن\t00201233445511\tمول uptown\t4100000\tمتابعة\t\t${addDaysISO(0)}`,
      ].join("\n");
      updatePastePreview();
    });

    // JSON import (Admin only)
    document.getElementById("jsonFileInput").addEventListener("change", (e) => {
      const file = e.target.files?.[0];
      if (file && isAdmin()) {
        const reader = new FileReader();
        reader.onload = async () => {
          try {
            const parsed = JSON.parse(String(reader.result));
            const candidate = parsed.data?.leads ? parsed.data.leads : parsed.leads || [];
            if (!Array.isArray(candidate) || candidate.length === 0) throw new Error("لا توجد بيانات عملاء صالحة");
            const inserts = candidate
              .filter((l) => !findDuplicateLeadByPhone(l.phone))
              .map((l) => ({
                name: l.name,
                phone: normalizeEgyptianPhone(l.phone),
                area: l.area || "غير محدد",
                budget: Number(l.budget) || 0,
                stage: l.stage || "new",
                rep_id: getNextRoundRobinRepId() || null,
                priority: l.priority || "medium",
                source: l.source || "استيراد JSON",
                next_follow_up: l.nextFollowUp || null,
              }));
            if (inserts.length > 0) {
              const { error } = await supabaseClient.from("leads").insert(inserts);
              if (error) throw error;
            }
            await loadAllDataFromSupabase(true);
            showToast(`تم استيراد ${inserts.length} عميل جديد.`);
          } catch (err) {
            showToast(friendlyError(err, "تعذّر استيراد الملف، تأكد من صلاحيته."), "error");
          }
        };
        reader.readAsText(file, "UTF-8");
      }
      e.target.value = "";
    });

    // Escape closes modals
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

    const cfg = getSupabaseConfig();
    if (!cfg || !cfg.url || !cfg.key) {
      showAuthScreen("النظام قيد الإعداد، يرجى التواصل مع مدير الفريق.");
      return;
    }

    const client = ensureSupabaseClient();
    if (!client) {
      showAuthScreen();
      return;
    }

    // Check existing session before showing login form
    document.getElementById("loginForm").classList.add("hidden");
    document.getElementById("authCheckingBox").classList.remove("hidden");

    try {
      const { data: { session } } = await client.auth.getSession();
      if (session?.user) {
        await verifyProfileAndEnter(session.user);
      } else {
        showAuthScreen();
      }
    } catch (err) {
      console.error("Session check error:", err);
      showAuthScreen();
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
