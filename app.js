import {
  isFirebaseConfigured,
  auth,
  db,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  doc,
  collection,
  getDoc,
  getDocs,
  setDoc,
  addDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  query,
  where,
  writeBatch,
  increment,
  serverTimestamp
} from "./firebase.js";
import {
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
import { runTransaction } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";
import { SHOP_PRESETS, getPreset } from "./presets.js";
import { getLang, setLang, t } from "./i18n.js";
import {
  parseDiscountPresets,
  buildStampedFilename,
  getShopInitials,
  generateSmartInvoiceNo,
  getDefaultInvoiceConfig,
  prewarmPdfFonts,
  buildInvoiceHTML,
  downloadInvoicePDF,
  shareInvoiceWhatsApp,
  sendInvoiceWhatsAppText,
  openWhatsAppChatUrl,
  normalizeWaPhone,
  downloadDailyReportPDF,
  printInvoice
} from "./invoice.js";

// =====================================================================
// SINGLE SUPERADMIN CONFIGURATION
// Paste the ONE Superadmin User UID from Firebase Console -> Authentication -> Users
// (Must match the exact same UID in firestore.rules)
// =====================================================================
const SUPERADMIN_UID = "nDXrYVbttjTPqMhWPKLOwH5QL0n2";

// =====================================================================
// HELP? SUPPORT CONTACT DETAILS (Edit with your own support details)
// =====================================================================
const SUPPORT_CONTACT = {
  phone: "+917987942503",
  whatsapp: "917987942503",
  email: "andronooby@gmail.com",
  name: "SarthiPOS Support"
};

function isSuperAdminUser(user) {
  return Boolean(
    user &&
    SUPERADMIN_UID &&
    !SUPERADMIN_UID.startsWith("PASTE_") &&
    user.uid === SUPERADMIN_UID
  );
}

// ---------- SAFE HELPERS ----------
function safeGetStorage(key, fallback) {
  try {
    return localStorage.getItem(key) || fallback;
  } catch {
    return fallback;
  }
}

function safeSetStorage(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Ignore storage errors in private browsing
  }
}

function round2(n) {
  const v = Number(n);
  if (!Number.isFinite(v)) return 0;
  return Math.round(v * 100) / 100;
}

function safeMoney(n) {
  const v = round2(n);
  return v < 0 ? 0 : v;
}

function getLocalDateISO(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function getLocalMonthISO(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

function esc(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function showToast(msg, isError = false) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.className = `toast ${isError ? "error" : ""}`;
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => el.classList.add("hidden"), 3500);
}

function getActiveShopName() {
  const invName = state.invoiceConfigLoaded ? (state.invoiceConfig?.shopName || "").trim() : "";
  const profName = (state.profile?.shopName || "").trim();
  if (invName && invName !== "SarthiPOS Store") return invName;
  if (profName) return profName;
  return invName || "SarthiPOS";
}

function getActiveDiscountPresets() {
  return parseDiscountPresets(state.invoiceConfig?.discountPresets);
}

function getAvailableUnits(extraUnit = "") {
  const preset = getPreset(state.profile?.shopType);
  const base = Array.isArray(state.profile?.units) && state.profile.units.length
    ? state.profile.units
    : preset.units;
  const fromItems = state.items.map((it) => String(it.unit || "").trim()).filter(Boolean);
  const extra = String(extraUnit || "").trim();
  const merged = Array.from(new Set([...base, ...fromItems, ...(extra ? [extra] : []), "pcs"])).filter(Boolean);
  return merged;
}


function isOfflineTxError(err) {
  const code = String(err?.code || "").toLowerCase();
  const msg = String(err?.message || "").toLowerCase();
  return (
    !navigator.onLine ||
    code === "unavailable" ||
    code === "failed-precondition" ||
    msg.includes("offline") ||
    msg.includes("network") ||
    msg.includes("unavailable")
  );
}

function normalizePayMode(mode) {
  const allowed = ["Cash", "UPI", "Card", "Udhaar"];
  return allowed.includes(mode) ? mode : "Cash";
}

function getSaleDueAmount(s) {
  const tot = safeMoney(s?.total);
  if (normalizePayMode(s?.paymentMode) !== "Udhaar") return 0;
  const partials = Array.isArray(s?.partialPayments) ? s.partialPayments : [];
  const paidFromPartials = partials.reduce((acc, p) => acc + safeMoney(p.amount), 0);
  const paid = Math.min(tot, safeMoney(s?.paidAmount ?? paidFromPartials));
  return round2(Math.max(0, tot - paid));
}

function getSalePaidAmount(s) {
  const tot = safeMoney(s?.total);
  return round2(Math.max(0, tot - getSaleDueAmount(s)));
}

function aggregateSalesSummary(salesArr) {
  const out = {
    revenue: 0,
    orders: salesArr.length,
    cash: 0,
    upi: 0,
    card: 0,
    udhaar: 0,
    udhaarCollected: 0,
    unitsSold: 0,
    totalDiscount: 0,
    profit: 0,
    hasCostData: false
  };
  for (const s of salesArr) {
    const tot = safeMoney(s.total);
    out.revenue = round2(out.revenue + tot);

    const partials = Array.isArray(s.partialPayments) ? s.partialPayments : [];
    if (partials.length > 0) {
      let paidSum = 0;
      for (const pp of partials) {
        const amt = safeMoney(pp.amount);
        const pMode = ["cash", "upi", "card"].includes(String(pp.mode || "").toLowerCase())
          ? String(pp.mode).toLowerCase()
          : "cash";
        out[pMode] = round2((out[pMode] || 0) + amt);
        paidSum = round2(paidSum + amt);
      }
      const remDue = round2(Math.max(0, tot - paidSum));
      if (remDue > 0.005) {
        out.udhaar = round2(out.udhaar + remDue);
      }
      if (paidSum > 0.005) {
        out.udhaarCollected = round2(out.udhaarCollected + paidSum);
      }
    } else {
      const mk = normalizePayMode(s.paymentMode).toLowerCase();
      out[mk] = round2((out[mk] || 0) + tot);
      if (s.udhaarSettled) {
        out.udhaarCollected = round2(out.udhaarCollected + tot);
      }
    }

    out.totalDiscount = round2(out.totalDiscount + safeMoney(s.totalDiscount));
    const units = (s.items || []).reduce((acc, x) => acc + round2(x.qty), 0);
    out.unitsSold = round2(out.unitsSold + units);
    if (typeof s.totalProfit === "number" && safeMoney(s.totalCost) > 0) {
      out.hasCostData = true;
      out.profit = round2(out.profit + round2(s.totalProfit));
    }
  }
  return out;
}

// ---------- APP STATE ----------
const state = {
  user: null,
  activeSessionUid: null,
  pendingSignup: null,
  pendingGoogleUser: null,
  authMode: "login",
  selectedPreset: "kirana",
  googleSelectedPreset: "kirana",
  settingsSelectedPreset: "kirana",
  onlineModules: [],
  activeHelpTab: "home",
  stagedModule: null,
  profile: null,
  taxonomy: { groups: {} },
  invoiceConfigLoaded: false,
  invoiceConfig: getDefaultInvoiceConfig(""),
  pendingDeleteGroup: null,
  dangerAction: null,
  items: [],
  sales: [],
  reportMode: "day", // "day" | "month"
  reportDate: getLocalDateISO(),
  reportMonth: getLocalMonthISO(),
  periodSummary: { revenue: 0, orders: 0, cash: 0, upi: 0, card: 0, udhaar: 0, unitsSold: 0, totalDiscount: 0, profit: 0, hasCostData: false },
  homeFilter: { search: "", group: "", subgroup: "", lowOnly: false },
  posFilter: { search: "", group: "", subgroup: "" },
  manageSearch: "",
  // cart[key] = { qty, discountType, discountVal, isAutoAmount, isMisc?, miscItem?: { name, price, unit } }
  cart: {},
  billDiscount: { type: "percent", val: 0, overrideItemDiscounts: true },
  paymentMode: "Cash",
  posPartialAmount: 0,
  posPartialMode: "Cash",
  extraCollectedByDate: {},
  editingSale: null, // Holds full original sale when editing a previous bill
  editingRefreshedPrices: false,
  settleMode: "Cash",
  settleTargetSale: null,
  manualDatePicked: false,
  lastActiveDateISO: getLocalDateISO(),
  periodSalesCache: {},
  khataSales: [],
  isImportingModule: false,
  loadedNextInvoiceNo: 1001,
  scanner: { stream: null, rafId: null, targetMode: "pos", active: false },
  currentView: "home",
  navHistory: [],
  backExitArmedUntil: 0,
  allowExitOnce: false,
  waPref: safeGetStorage("sarthipos_wa_pref", "ask"),
  activeInvoiceSale: null,
  activeInvoiceConfig: null,
  activeInvoiceIsAdminView: false,
  lastTappedItemId: null,
  unsubs: [],
  admin: {
    shops: [],
    search: "",
    selectedUid: null,
    subtab: "bills",
    periodMode: "day",
    date: getLocalDateISO(),
    month: getLocalMonthISO(),
    profile: null,
    invoiceConfig: null,
    taxonomy: { groups: {} },
    items: [],
    sales: [],
    periodSummary: { revenue: 0, orders: 0, cash: 0, upi: 0, card: 0, udhaar: 0, unitsSold: 0, totalDiscount: 0, profit: 0, hasCostData: false },
    invSearch: ""
  }
};

// ---------- SMART PRICING, STOCK & DISCOUNT ENGINE ----------
function formatAutoDiscTag(it) {
  const type = it.autoDiscountType || "none";
  const val = round2(it.autoDiscountVal || 0);
  if (type === "none" || val <= 0) return "";
  if (type === "percent") return `${val}% ${t("offWord")}`;
  return `₹${val} ${t("offWord")}`;
}

function getOriginalQtyInEditingSale(itemId) {
  if (!state.editingSale) return 0;
  return round2(
    (state.editingSale.items || [])
      .filter((x) => !x.isMisc && x.id === itemId)
      .reduce((acc, x) => acc + round2(x.qty), 0)
  );
}

function getEffectiveAvailableStock(item) {
  return round2(safeMoney(item.stock) + getOriginalQtyInEditingSale(item.id));
}

function createInitialCartEntry(item, qty) {
  const type = item.autoDiscountType || "none";
  const val = round2(item.autoDiscountVal || 0);
  if (type === "percent" && val > 0) {
    return { qty, discountType: "percent", discountVal: Math.min(100, val), isAutoAmount: false };
  }
  if (type === "amount" && val > 0) {
    return { qty, discountType: "amount", discountVal: round2(val * qty), isAutoAmount: true };
  }
  return { qty, discountType: "percent", discountVal: 0, isAutoAmount: false };
}

function computeCartBreakdown() {
  const billType = state.billDiscount.type === "amount" ? "amount" : "percent";
  let billVal = Math.max(0, round2(state.billDiscount.val || 0));
  if (billType === "percent") billVal = Math.min(100, billVal);

  const hasBillDiscount = billVal > 0;
  const effectiveOverride = hasBillDiscount && Boolean(state.billDiscount.overrideItemDiscounts);

  const lines = [];
  let markedSubtotal = 0;
  let itemDiscountTotal = 0;

  for (const [cartKey, entry] of Object.entries(state.cart)) {
    if (!entry || round2(entry.qty) <= 0) continue;

    let item = null;
    const isMisc = Boolean(entry.isMisc);
    if (isMisc) {
      item = {
        id: cartKey,
        name: entry.miscItem?.name || "Custom Item",
        price: safeMoney(entry.miscItem?.price),
        costPrice: 0,
        minPrice: 0,
        unit: entry.miscItem?.unit || "pcs",
        sizeTag: "",
        isMisc: true
      };
    } else {
      const liveItem = state.items.find((x) => x.id === cartKey);
      if (state.editingSale && entry.historicalItem && !state.editingRefreshedPrices) {
        // Preserve original historical MRP/cost/minPrice when editing past bills
        item = liveItem
          ? {
              ...liveItem,
              price: entry.historicalItem.price,
              costPrice: entry.historicalItem.costPrice,
              minPrice: entry.historicalItem.minPrice
            }
          : entry.historicalItem;
      } else {
        item = liveItem || entry.historicalItem || entry.snapshotItem || null;
      }
    }
    if (!item) continue;

    const qty = round2(entry.qty);
    const mrp = safeMoney(item.price);
    const costPrice = safeMoney(item.costPrice || 0);
    const minPrice = safeMoney(item.minPrice || 0);
    const lineMrp = round2(mrp * qty);

    const discountType = entry.discountType === "amount" ? "amount" : "percent";
    let rawDiscountVal = Math.max(0, round2(entry.discountVal || 0));
    if (discountType === "percent") rawDiscountVal = Math.min(100, rawDiscountVal);

    let discountAmount = 0;
    if (!effectiveOverride && rawDiscountVal > 0) {
      if (discountType === "percent") {
        discountAmount = round2((lineMrp * rawDiscountVal) / 100);
      } else {
        discountAmount = round2(Math.min(lineMrp, rawDiscountVal));
      }
    }

    const afterItemDisc = round2(Math.max(0, lineMrp - discountAmount));
    markedSubtotal = round2(markedSubtotal + lineMrp);
    itemDiscountTotal = round2(itemDiscountTotal + discountAmount);

    lines.push({
      cartKey,
      isMisc,
      item,
      entry,
      qty,
      mrp,
      costPrice,
      minPrice,
      lineMrp,
      discountType,
      rawDiscountVal,
      discountVal: effectiveOverride ? 0 : rawDiscountVal,
      discountAmount,
      afterItemDisc,
      effectiveUnitPrice: qty > 0 ? round2(afterItemDisc / qty) : mrp,
      lineProfit: 0,
      belowMinWarning: false,
      doubleDiscountWarning: false
    });
  }

  const subtotalAfterItemDisc = round2(Math.max(0, markedSubtotal - itemDiscountTotal));
  let billDiscountAmount = 0;

  if (hasBillDiscount && subtotalAfterItemDisc > 0) {
    if (billType === "percent") {
      billDiscountAmount = round2((subtotalAfterItemDisc * billVal) / 100);
    } else {
      billDiscountAmount = round2(Math.min(subtotalAfterItemDisc, billVal));
    }
  }

  const grandTotal = round2(Math.max(0, subtotalAfterItemDisc - billDiscountAmount));
  const totalDiscount = round2(itemDiscountTotal + billDiscountAmount);

  let belowMinCount = 0;
  let doubleDiscountCount = 0;
  let totalCost = 0;
  let totalProfit = 0;

  for (const line of lines) {
    const shareOfBillDisc =
      subtotalAfterItemDisc > 0 && billDiscountAmount > 0
        ? (line.afterItemDisc / subtotalAfterItemDisc) * billDiscountAmount
        : 0;
    const effectiveLineNet = round2(Math.max(0, line.afterItemDisc - shareOfBillDisc));
    line.effectiveUnitPrice = line.qty > 0 ? round2(effectiveLineNet / line.qty) : line.mrp;
    line.belowMinWarning = line.minPrice > 0 && line.effectiveUnitPrice < line.minPrice;
    line.doubleDiscountWarning = line.discountAmount > 0.005 && billDiscountAmount > 0.005;

    const lineCost = round2(line.costPrice * line.qty);
    if (line.costPrice > 0) {
      totalCost = round2(totalCost + lineCost);
      line.lineProfit = round2(effectiveLineNet - lineCost);
      totalProfit = round2(totalProfit + line.lineProfit);
    } else {
      line.lineProfit = 0;
    }

    if (line.belowMinWarning) belowMinCount += 1;
    if (line.doubleDiscountWarning) doubleDiscountCount += 1;
  }

  return {
    lines,
    markedSubtotal,
    itemDiscountTotal,
    subtotalAfterItemDisc,
    billDiscountType: billType,
    billDiscountVal: billVal,
    billDiscountAmount,
    overrideItemDiscounts: effectiveOverride,
    totalDiscount,
    grandTotal,
    totalCost,
    totalProfit,
    belowMinCount,
    doubleDiscountCount
  };
}

// ---------- DISPLAY (THEME + FONT SIZE), WHATSAPP PREF, LANGUAGE & HELP ----------
function initDisplaySettings() {
  const savedTheme = safeGetStorage("sarthipos_theme", "light");
  const savedFont = safeGetStorage("sarthipos_font_size", "md");
  applyTheme(savedTheme);
  applyFontSize(savedFont);
  syncWaPrefUI();
}

function applyTheme(theme) {
  const clean = theme === "dark" ? "dark" : "light";
  document.documentElement.setAttribute("data-theme", clean);
  safeSetStorage("sarthipos_theme", clean);
  document.querySelectorAll("[data-theme-pick]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.themePick === clean);
  });
}

function applyFontSize(size) {
  const clean = ["sm", "md", "lg"].includes(size) ? size : "md";
  document.documentElement.setAttribute("data-font", clean);
  safeSetStorage("sarthipos_font_size", clean);
  document.querySelectorAll("[data-font-pick]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.fontPick === clean);
  });
}

function toggleDisplayPopover() {
  closeHelpPopover();
  const pop = document.getElementById("display-popover");
  const isHidden = pop.classList.contains("hidden");
  const logoutWrap = document.getElementById("menu-logout-wrap");
  if (logoutWrap) logoutWrap.classList.toggle("hidden", !state.user);
  pop.classList.toggle("hidden", !isHidden);
  document.getElementById("display-popover-backdrop").classList.toggle("hidden", !isHidden);
}

function closeDisplayPopover() {
  document.getElementById("display-popover")?.classList.add("hidden");
  document.getElementById("display-popover-backdrop")?.classList.add("hidden");
}

function setWaPref(pref) {
  state.waPref = ["ask", "whatsapp", "business"].includes(pref) ? pref : "ask";
  safeSetStorage("sarthipos_wa_pref", state.waPref);
  syncWaPrefUI();
}

function syncWaPrefUI() {
  document.querySelectorAll(".wa-pref-btn[data-wa-pref]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.waPref === state.waPref);
  });
}

function toggleLang() {
  setLang(getLang() === "en" ? "hi" : "en");
  renderShopPresetPicker();
  renderGooglePresetPicker();
  if (state.user) {
    renderAllViews();
  }
  const helpModal = document.getElementById("help-modal");
  if (helpModal && !helpModal.classList.contains("hidden")) {
    openHelpModal(state.activeHelpTab || "home");
  }
}

function initSupportContactLinks() {
  const callEl = document.getElementById("support-call-link");
  const emailEl = document.getElementById("support-email-link");
  if (callEl) callEl.href = `tel:${SUPPORT_CONTACT.phone}`;
  if (emailEl) {
    emailEl.href = `mailto:${SUPPORT_CONTACT.email}?subject=${encodeURIComponent("SarthiPOS Support Request")}`;
  }
}

function toggleHelpPopover() {
  closeDisplayPopover();
  const pop = document.getElementById("help-popover");
  const isHidden = pop.classList.contains("hidden");
  pop.classList.toggle("hidden", !isHidden);
  document.getElementById("help-popover-backdrop").classList.toggle("hidden", !isHidden);
}

function closeHelpPopover() {
  document.getElementById("help-popover")?.classList.add("hidden");
  document.getElementById("help-popover-backdrop")?.classList.add("hidden");
}

function openSupportWhatsApp() {
  closeHelpPopover();
  const shop = state.user ? getActiveShopName() : "SarthiPOS";
  const msg =
    getLang() === "hi"
      ? `नमस्ते ${SUPPORT_CONTACT.name}, मुझे अपनी दुकान (${shop}) के लिए SarthiPOS में मदद चाहिए।`
      : `Hello ${SUPPORT_CONTACT.name}, I need help with SarthiPOS for my store (${shop}).`;
  const phone = normalizeWaPhone(SUPPORT_CONTACT.whatsapp);
  const waUrl = phone
    ? `https://wa.me/${phone}?text=${encodeURIComponent(msg)}`
    : `https://wa.me/?text=${encodeURIComponent(msg)}`;
  window.open(waUrl, "_blank", "noopener");
}

function openHelpModal(tabKey = "home") {
  closeHelpPopover();
  const validTabs = ["home", "pos", "manage", "settings", "admin"];
  const key = validTabs.includes(tabKey) ? tabKey : "home";
  state.activeHelpTab = key;
  const cap = key.charAt(0).toUpperCase() + key.slice(1);
  const title = t(`helpTitle${cap}`);
  const points = t(`helpBody${cap}`);
  document.getElementById("help-modal-title").textContent = title;

  const adminPill = document.getElementById("guide-tab-admin");
  if (adminPill) adminPill.classList.toggle("hidden", !isSuperAdminUser(state.user));
  document.querySelectorAll(".guide-tab-pill").forEach((b) => {
    b.classList.toggle("active", b.dataset.guideTab === key);
  });

  const listEl = document.getElementById("help-modal-list");
  listEl.innerHTML = (Array.isArray(points) ? points : [])
    .map(
      (pt, idx) => `
      <li>
        <span class="help-step-dot">${idx + 1}</span>
        <span>${esc(pt)}</span>
      </li>`
    )
    .join("");
  document.getElementById("help-modal").classList.remove("hidden");
}


// ---------- v11: DYNAMIC HEADER HEIGHT, CLOCK SANITY & 3-DAY BACKUP BANNER ----------
function initHeaderHeightObserver() {
  const sync = () => {
    const bar = document.querySelector(".top-bar");
    if (bar && bar.offsetHeight > 0) {
      document.documentElement.style.setProperty("--header-h", `${bar.offsetHeight}px`);
    }
  };
  sync();
  window.addEventListener("resize", sync);
  const bar = document.querySelector(".top-bar");
  if (bar && typeof ResizeObserver !== "undefined") {
    new ResizeObserver(sync).observe(bar);
  }
}

function checkDeviceClockSanity() {
  const now = new Date();
  const yr = now.getFullYear();
  const latestSaleMs = state.sales.reduce((mx, s) => Math.max(mx, Number(s.createdAtMs || 0)), 0);
  // Warn if year looks wildly wrong OR device clock is > 24 hours behind the latest saved bill
  const looksWrong = yr < 2025 || yr > 2035 || (latestSaleMs > 0 && now.getTime() + 86400000 < latestSaleMs);
  document.getElementById("clock-warning")?.classList.toggle("hidden", !looksWrong);
}

const BACKUP_NUDGE_MS = 3 * 24 * 60 * 60 * 1000; // 3 Days
const BACKUP_SNOOZE_MS = 24 * 60 * 60 * 1000;   // 24h gentle snooze

function recordCsvBackupTimestamp() {
  safeSetStorage("sarthipos_last_csv_backup_ms", String(Date.now()));
  document.getElementById("backup-nudge-banner")?.classList.add("hidden");
}

function checkCsvBackupNudge() {
  const banner = document.getElementById("backup-nudge-banner");
  if (!banner || !state.user) return;
  const hasData = state.items.length > 0 || state.sales.length > 0;
  if (!hasData) {
    banner.classList.add("hidden");
    return;
  }

  const now = Date.now();
  let lastBackup = Number(safeGetStorage("sarthipos_last_csv_backup_ms", "0"));
  if (!Number.isFinite(lastBackup) || lastBackup <= 0) {
    // Initialize baseline on first active day so brand-new stores aren't nagged on Day 0
    safeSetStorage("sarthipos_last_csv_backup_ms", String(now));
    banner.classList.add("hidden");
    return;
  }

  const snoozedUntil = Number(safeGetStorage("sarthipos_backup_snooze_until", "0"));
  const overdue = now - lastBackup >= BACKUP_NUDGE_MS;
  const snoozed = Number.isFinite(snoozedUntil) && now < snoozedUntil;
  banner.classList.toggle("hidden", !overdue || snoozed);
}

function checkMidnightRollover() {
  const today = getLocalDateISO();
  if (today !== state.lastActiveDateISO) {
    state.lastActiveDateISO = today;
    if (!state.manualDatePicked) {
      state.reportDate = today;
      state.reportMonth = getLocalMonthISO();
      const dp = document.getElementById("report-date-picker");
      const mp = document.getElementById("report-month-picker");
      if (dp) dp.value = state.reportDate;
      if (mp) mp.value = state.reportMonth;
      if (state.user) loadReportData(true);
    }
  }
}

// ---------- PRESET + PRE-MADE MODULE PICKERS ----------
function getAllSelectableShopTypes() {
  const builtIns = Object.values(SHOP_PRESETS).map((p) => ({
    id: p.id,
    icon: p.icon,
    name: p.name,
    desc: p.desc,
    isModule: false,
    itemCount: 0
  }));

  const modEntries = (state.onlineModules || []).map((m) => ({
    id: `mod:${m.id}`,
    moduleId: m.id,
    file: m.file,
    icon: m.icon || "category",
    name: m.name || { en: m.id, hi: m.id },
    desc: m.desc || { en: "", hi: "" },
    isModule: true,
    itemCount: Number(m.itemCount || 0)
  }));

  return [...builtIns, ...modEntries];
}

function renderPresetGridInto(gridId, selectedId, onPick) {
  const grid = document.getElementById(gridId);
  if (!grid) return;
  const lang = getLang();
  const options = getAllSelectableShopTypes();
  grid.innerHTML = options
    .map(
      (p) => `
      <button type="button" class="preset-card ${selectedId === p.id ? "selected" : ""}" data-preset="${esc(p.id)}">
        <span class="material-symbols-rounded">${esc(p.icon)}</span>
        <span class="preset-name">${esc(p.name?.[lang] || p.name?.en || p.id)}</span>
        <span class="preset-desc">${esc(p.desc?.[lang] || p.desc?.en || "")}</span>
        ${
          p.isModule
            ? `<span class="preset-mod-pill">${esc(t("moduleBadgeTag"))}${p.itemCount ? ` • ${p.itemCount} ${esc(t("itemsWord"))}` : ""}</span>`
            : ""
        }
      </button>`
    )
    .join("");

  grid.querySelectorAll(".preset-card").forEach((btn) => {
    btn.addEventListener("click", () => onPick(btn.dataset.preset));
  });
}

function renderShopPresetPicker() {
  renderPresetGridInto("shop-preset-grid", state.selectedPreset, (id) => {
    state.selectedPreset = id;
    renderShopPresetPicker();
  });
}

function renderGooglePresetPicker() {
  renderPresetGridInto("google-preset-grid", state.googleSelectedPreset, (id) => {
    state.googleSelectedPreset = id;
    renderGooglePresetPicker();
  });
}

function renderSettingsPresetPicker() {
  const isLocked = state.items.length > 0;
  const note = document.getElementById("settings-store-type-note");
  const controlsWrap = document.getElementById("settings-store-type-controls");
  const applyBtn = document.getElementById("apply-store-type-btn");
  if (!controlsWrap) return;

  // Completely hide the preset cards and Apply button when store has items (> 0)
  note.classList.toggle("hidden", !isLocked);
  controlsWrap.classList.toggle("hidden", isLocked);

  if (!isLocked) {
    renderPresetGridInto("settings-preset-grid", state.settingsSelectedPreset, (id) => {
      if (state.items.length > 0) return;
      state.settingsSelectedPreset = id;
      renderSettingsPresetPicker();
    });
    const currentTypeKey = state.profile?.moduleId ? `mod:${state.profile.moduleId}` : (state.profile?.shopType || "custom");
    applyBtn.disabled = state.settingsSelectedPreset === currentTypeKey;
  }
}

function switchAuthMode(mode) {
  state.authMode = mode;
  document.getElementById("tab-login-btn").classList.toggle("active", mode === "login");
  document.getElementById("tab-signup-btn").classList.toggle("active", mode === "signup");
  document.getElementById("signup-extra").classList.toggle("hidden", mode === "login");
  const shopNameInput = document.getElementById("auth-shop-name");
  shopNameInput.required = mode === "signup";
  document.getElementById("auth-password").autocomplete = mode === "signup" ? "new-password" : "current-password";
  const submitBtn = document.getElementById("auth-submit-btn");
  submitBtn.setAttribute("data-i18n", mode === "login" ? "loginBtn" : "signupBtn");
  submitBtn.textContent = t(mode === "login" ? "loginBtn" : "signupBtn");
  document.getElementById("auth-error").textContent = "";
}

async function syncStoreDirectoryDoc(uid, fields) {
  try {
    await setDoc(doc(db, `stores/${uid}`), { ...fields, updatedAt: serverTimestamp() }, { merge: true });
  } catch (err) {
    console.warn("Store index sync skipped:", err?.message || err);
  }
}

async function fetchOnlineModuleByTypeId(typeId) {
  if (!String(typeId || "").startsWith("mod:")) return null;
  const modId = typeId.slice(4);
  if (!state.onlineModules.length) {
    await loadOnlineModulesCatalog();
  }
  const meta = state.onlineModules.find((m) => m.id === modId);
  if (!meta?.file) return null;
  try {
    const res = await fetch(`./modules/${meta.file}`, { cache: "no-cache" });
    if (!res.ok) return null;
    return validateShopModule(await res.json());
  } catch {
    return null;
  }
}

async function seedNewStore(uid, shopName, shopType, userObj = null) {
  const ownerEmail = userObj?.email || state.user?.email || "";
  const ownerName = userObj?.displayName || state.user?.displayName || "";
  const mod = await fetchOnlineModuleByTypeId(shopType);

  if (mod) {
    const cleanName = (shopName || "").trim() || mod.name.en || "SarthiPOS Store";
    const metaBatch = writeBatch(db);
    metaBatch.set(
      doc(db, `stores/${uid}`),
      {
        shopName: cleanName,
        shopType: "custom",
        moduleId: mod.id,
        customShopTypeName: mod.name,
        customIcon: mod.icon,
        ownerEmail,
        ownerName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      },
      { merge: true }
    );
    metaBatch.set(doc(db, `stores/${uid}/meta/profile`), {
      shopName: cleanName,
      shopType: "custom",
      moduleId: mod.id,
      customShopTypeName: mod.name,
      customIcon: mod.icon,
      ownerEmail,
      units: mod.units,
      hasSizeTag: mod.hasSizeTag,
      sizeOptions: mod.sizeOptions,
      createdAt: serverTimestamp()
    });
    metaBatch.set(doc(db, `stores/${uid}/meta/taxonomy`), { groups: mod.groups });
    metaBatch.set(doc(db, `stores/${uid}/meta/invoiceConfig`), getDefaultInvoiceConfig(cleanName));
    await metaBatch.commit();

    // Install starter items from the chosen module (chunked by 450)
    const itemsCol = collection(db, `stores/${uid}/items`);
    for (let i = 0; i < mod.items.length; i += 450) {
      const chunk = mod.items.slice(i, i + 450);
      const itemBatch = writeBatch(db);
      for (const it of chunk) {
        itemBatch.set(doc(itemsCol), { ...it, updatedAt: serverTimestamp() });
      }
      await itemBatch.commit();
    }
    return;
  }

  const preset = getPreset(shopType);
  const cleanName = (shopName || "").trim() || preset.name.en;
  const batch = writeBatch(db);

  batch.set(
    doc(db, `stores/${uid}`),
    { shopName: cleanName, shopType: preset.id, ownerEmail, ownerName, createdAt: serverTimestamp(), updatedAt: serverTimestamp() },
    { merge: true }
  );

  batch.set(doc(db, `stores/${uid}/meta/profile`), {
    shopName: cleanName,
    shopType: preset.id,
    ownerEmail,
    units: preset.units,
    hasSizeTag: preset.hasSizeTag,
    sizeOptions: preset.sizeOptions,
    createdAt: serverTimestamp()
  });

  batch.set(doc(db, `stores/${uid}/meta/taxonomy`), { groups: preset.groups });
  batch.set(doc(db, `stores/${uid}/meta/invoiceConfig`), getDefaultInvoiceConfig(cleanName));

  await batch.commit();
}

// ---------- FIRESTORE SYNC ----------
function clearListeners() {
  state.unsubs.forEach((fn) => {
    try {
      if (fn) fn();
    } catch {
      // Ignore cleanup errors
    }
  });
  state.unsubs = [];
}

function updateTopBarBranding() {
  const displayName = getActiveShopName();
  const preset = getPreset(state.profile?.shopType);
  const iconName = state.profile?.customIcon || preset.icon;
  document.getElementById("top-shop-name").textContent = displayName;
  document.getElementById("top-shop-icon").textContent = iconName;
}

function reconcileCartWithStock() {
  for (const [id, entry] of Object.entries(state.cart)) {
    if (entry.isMisc) continue;
    const it = state.items.find((x) => x.id === id);
    if (!it) {
      if (!entry.historicalItem && !entry.snapshotItem) delete state.cart[id];
      continue;
    }
    const avail = getEffectiveAvailableStock(it);
    if (avail <= 0) {
      delete state.cart[id];
    } else if (round2(entry.qty) > avail) {
      entry.qty = avail;
      if (entry.isAutoAmount && it.autoDiscountType === "amount") {
        entry.discountVal = round2(round2(it.autoDiscountVal || 0) * entry.qty);
      }
    }
  }
}

async function attachStoreListenersAndEnter(user) {
  const uid = user.uid;
  const profileRef = doc(db, `stores/${uid}/meta/profile`);

  let directorySyncedFromProfile = false;
  let directorySyncedFromInv = false;
  state.invoiceConfigLoaded = false;

  state.unsubs.push(
    onSnapshot(profileRef, (snap) => {
      if (!snap.exists()) return;
      state.profile = snap.data();
      state.settingsSelectedPreset = state.profile.moduleId ? `mod:${state.profile.moduleId}` : (state.profile.shopType || "custom");
      updateTopBarBranding();
      renderSettingsPresetPicker();
      if (!directorySyncedFromProfile) {
        directorySyncedFromProfile = true;
        const realName =
          (state.invoiceConfigLoaded && state.invoiceConfig?.shopName && state.invoiceConfig.shopName !== "SarthiPOS Store"
            ? state.invoiceConfig.shopName
            : state.profile.shopName) || "";
        const payload = {
          shopType: state.profile.shopType || "custom",
          ownerEmail: user.email || state.profile.ownerEmail || "",
          ownerName: user.displayName || ""
        };
        if (realName && realName !== "SarthiPOS Store") {
          payload.shopName = realName;
        }
        syncStoreDirectoryDoc(uid, payload);
      }
    })
  );

  state.unsubs.push(
    onSnapshot(doc(db, `stores/${uid}/meta/taxonomy`), (snap) => {
      state.taxonomy = snap.exists() ? snap.data() : { groups: { General: ["Regular Items"] } };
      renderHomeFilters();
      renderPosFilters();
      renderGroupsManager();
    })
  );

  state.unsubs.push(
    onSnapshot(doc(db, `stores/${uid}/meta/invoiceConfig`), (snap) => {
      state.invoiceConfigLoaded = true;
      const defaults = getDefaultInvoiceConfig(state.profile?.shopName || "");
      if (snap.exists()) {
        const d = snap.data();
        state.loadedNextInvoiceNo = Math.max(1, Math.floor(Number(d.nextInvoiceNo || 1001)));
        state.invoiceConfig = {
          ...defaults,
          ...d,
          invoiceNoMode: d.invoiceNoMode || "smart",
          paperSize: ["58mm", "80mm"].includes(d.paperSize) ? d.paperSize : "a5",
          discountPresets: parseDiscountPresets(d.discountPresets),
          toggles: { ...defaults.toggles, ...(d.toggles || {}) }
        };
        if (!directorySyncedFromInv && d.shopName && d.shopName.trim() && d.shopName.trim() !== "SarthiPOS Store") {
          directorySyncedFromInv = true;
          syncStoreDirectoryDoc(uid, { shopName: d.shopName.trim() });
        }
      } else {
        state.invoiceConfig = defaults;
      }
      updateTopBarBranding();
      const invFormEl = document.getElementById("invoice-config-form");
      if (!invFormEl || !invFormEl.contains(document.activeElement)) {
        populateInvoiceForm();
        renderLiveInvoicePreview();
      }
      renderCart();
    })
  );

  state.unsubs.push(
    onSnapshot(collection(db, `stores/${uid}/items`), (snap) => {
      state.items = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .sort((a, b) => (a.name || "").localeCompare(b.name || ""));
      reconcileCartWithStock();
      renderKPIs();
      renderHomeInventory();
      renderPosCatalog();
      renderManageItems();
      renderGroupsManager();
      renderSettingsPresetPicker();
      renderCart();
      checkCsvBackupNudge();
    })
  );

  document.getElementById("report-date-picker").value = state.reportDate;
  document.getElementById("report-month-picker").value = state.reportMonth;
  await loadReportData(true);
  loadOnlineModulesCatalog();
  checkDeviceClockSanity();
  checkCsvBackupNudge();
  setTimeout(() => prewarmPdfFonts(getLang() === "hi"), 1200);

  document.getElementById("google-setup-modal").classList.add("hidden");
  document.getElementById("auth-screen").classList.add("hidden");
  document.getElementById("app-shell").classList.remove("hidden");
}

async function startStoreSession(user) {
  if (state.activeSessionUid === user.uid) return;
  state.activeSessionUid = user.uid;
  state.user = user;
  clearListeners();
  const uid = user.uid;
  const isAdmin = isSuperAdminUser(user);
  document.getElementById("nav-admin-btn").classList.toggle("hidden", !isAdmin);

  try {
    const profileRef = doc(db, `stores/${uid}/meta/profile`);
    const profileSnap = await getDoc(profileRef);
    if (!profileSnap.exists()) {
      if (state.pendingSignup) {
        const pending = state.pendingSignup;
        state.pendingSignup = null;
        await seedNewStore(uid, pending.shopName, pending.shopType, user);
        await attachStoreListenersAndEnter(user);
      } else if (isAdmin) {
        document.getElementById("top-shop-name").textContent = t("adminPortalTitle");
        document.getElementById("top-shop-icon").textContent = "admin_panel_settings";
        document.getElementById("google-setup-modal").classList.add("hidden");
        document.getElementById("auth-screen").classList.add("hidden");
        document.getElementById("app-shell").classList.remove("hidden");
        switchView("admin");
        return;
      } else {
        state.pendingGoogleUser = user;
        const suggested = user.displayName ? `${user.displayName.split(" ")[0]}'s Store` : "";
        document.getElementById("google-shop-name").value = suggested;
        state.googleSelectedPreset = "kirana";
        renderGooglePresetPicker();
        document.getElementById("google-setup-modal").classList.remove("hidden");
      }
      return;
    }

    state.pendingSignup = null;
    await attachStoreListenersAndEnter(user);
    if (isAdmin) {
      loadAdminShopsDirectory();
    }
  } catch (err) {
    console.error("Session start error:", err);
    state.activeSessionUid = null;
    showToast(err.message || t("toastActionError"), true);
  }
}

// ---------- DAY / MONTH REPORT LOADER (SINGLE-FIELD INDEX ONLY) ----------
async function fetchSalesForPeriod(uid, periodMode, dateStr, monthStr) {
  const salesCol = collection(db, `stores/${uid}/sales`);
  let q;
  if (periodMode === "month") {
    const start = `${monthStr}-01`;
    const end = `${monthStr}-31`;
    q = query(salesCol, where("date", ">=", start), where("date", "<=", end));
  } else {
    q = query(salesCol, where("date", "==", dateStr));
  }
  const snap = await getDocs(q);
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
}

function getCurrentPeriodCacheKey() {
  return `${state.reportMode}:${state.reportMode === "month" ? state.reportMonth : state.reportDate}`;
}

function saleBelongsToCurrentPeriod(saleDate) {
  if (!saleDate) return false;
  if (state.reportMode === "month") return String(saleDate).startsWith(`${state.reportMonth}-`);
  return saleDate === state.reportDate;
}

const PERIOD_CACHE_TTL_MS = 90 * 1000;

function applySaleUpsertInMemory(saleObj) {
  if (!saleObj?.id) return;
  // Update cached periods that match this sale's date
  for (const [k, entry] of Object.entries(state.periodSalesCache)) {
    const list = Array.isArray(entry?.sales) ? entry.sales : null;
    if (!list) continue;
    const [mode, val] = k.split(":");
    const belongs = mode === "month" ? String(saleObj.date || "").startsWith(`${val}-`) : saleObj.date === val;
    if (!belongs) continue;
    const idx = list.findIndex((x) => x.id === saleObj.id);
    if (idx >= 0) list[idx] = saleObj;
    else list.unshift(saleObj);
    list.sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
  }
  if (saleBelongsToCurrentPeriod(saleObj.date)) {
    const idx = state.sales.findIndex((x) => x.id === saleObj.id);
    if (idx >= 0) state.sales[idx] = saleObj;
    else state.sales.unshift(saleObj);
    state.sales.sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
    state.periodSummary = aggregateSalesSummary(state.sales);
    renderKPIs();
    renderSalesLog();
  }
}

function applySaleRemoveInMemory(saleId) {
  for (const entry of Object.values(state.periodSalesCache)) {
    const list = Array.isArray(entry?.sales) ? entry.sales : null;
    if (!list) continue;
    const idx = list.findIndex((x) => x.id === saleId);
    if (idx >= 0) list.splice(idx, 1);
  }
  const idx = state.sales.findIndex((x) => x.id === saleId);
  if (idx >= 0) {
    state.sales.splice(idx, 1);
    state.periodSummary = aggregateSalesSummary(state.sales);
    renderKPIs();
    renderSalesLog();
  }
}

async function loadReportData(forceNetwork = false) {
  if (!state.user) return;
  const cacheKey = getCurrentPeriodCacheKey();
  const cached = state.periodSalesCache[cacheKey];
  if (!forceNetwork && cached && Array.isArray(cached.sales) && Date.now() - cached.ts < PERIOD_CACHE_TTL_MS) {
    state.sales = [...cached.sales];
    state.periodSummary = aggregateSalesSummary(state.sales);
    renderKPIs();
    renderSalesLog();
    return;
  }
  try {
    const sales = await fetchSalesForPeriod(
      state.user.uid,
      state.reportMode,
      state.reportDate,
      state.reportMonth
    );
    state.periodSalesCache[cacheKey] = { ts: Date.now(), sales: [...sales] };
    state.sales = sales;
    state.periodSummary = aggregateSalesSummary(sales);
    renderKPIs();
    renderSalesLog();
    checkDeviceClockSanity();
    checkCsvBackupNudge();
  } catch (err) {
    console.error("Report load error:", err);
    showToast(t("toastActionError"), true);
  }
}

function setReportMode(mode) {
  state.reportMode = mode === "month" ? "month" : "day";
  document.getElementById("period-day-btn").classList.toggle("active", state.reportMode === "day");
  document.getElementById("period-month-btn").classList.toggle("active", state.reportMode === "month");
  document.getElementById("report-date-picker").classList.toggle("hidden", state.reportMode === "month");
  document.getElementById("report-month-picker").classList.toggle("hidden", state.reportMode === "day");
  const heading = document.getElementById("home-report-heading");
  const key = state.reportMode === "month" ? "monthReportTitle" : "dayReportTitle";
  heading.setAttribute("data-i18n", key);
  heading.textContent = t(key);
  loadReportData();
}

// ---------- RENDER: HOME (SMART 4 KPI CARDS + INVENTORY + BILLS LOG) ----------
function fmtInr(v) {
  return `₹${safeMoney(v).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
}

function renderKPIs() {
  const s = state.periodSummary || {};
  const rev = safeMoney(s.revenue);
  const orders = Math.max(0, Math.round(Number(s.orders || 0)));
  const avg = orders > 0 ? round2(rev / orders) : 0;

  document.getElementById("kpi-revenue").textContent = fmtInr(rev);
  document.getElementById("kpi-sales-meta").textContent = `${t("reportColDisc")}: ${fmtInr(s.totalDiscount)}`;

  const profEl = document.getElementById("kpi-profit");
  if (s.hasCostData) {
    profEl.classList.remove("hidden");
    const sign = s.profit < 0 ? "-" : "";
    profEl.textContent = `${t("estProfitLabel")}: ${sign}₹${Math.abs(round2(s.profit)).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
  } else {
    profEl.classList.add("hidden");
  }

  document.getElementById("kpi-orders").textContent = `${orders} ${t("billsWord")}`;
  document.getElementById("kpi-units").textContent = `${round2(s.unitsSold)} ${t("unitsWord")}`;
  document.getElementById("kpi-avg-bill").textContent = `${t("avgBillLabel")}: ${fmtInr(avg)}`;

  document.getElementById("kpi-pay-cash").textContent = fmtInr(s.cash);
  document.getElementById("kpi-pay-upi").textContent = fmtInr(s.upi);
  document.getElementById("kpi-pay-card").textContent = fmtInr(s.card);
  document.getElementById("kpi-pay-udhaar").textContent = fmtInr(s.udhaar);
  const colRow = document.getElementById("kpi-khata-collected-row");
  if (colRow) {
    const extraCol =
      state.reportMode === "day"
        ? safeMoney(state.extraCollectedByDate[state.reportDate] || 0)
        : Object.entries(state.extraCollectedByDate)
            .filter(([d]) => d.startsWith(`${state.reportMonth}-`))
            .reduce((acc, [, v]) => round2(acc + safeMoney(v)), 0);
    const colAmt = round2(safeMoney(s.udhaarCollected) + extraCol);
    colRow.classList.toggle("hidden", colAmt <= 0.005);
    document.getElementById("kpi-khata-collected").textContent = fmtInr(colAmt);
  }

  const outCount = state.items.filter((it) => round2(it.stock) <= 0).length;
  const lowOnlyCount = state.items.filter((it) => {
    const st = round2(it.stock);
    return st > 0 && st <= round2(it.minStock ?? 5);
  }).length;
  const totalAlerts = outCount + lowOnlyCount;
  document.getElementById("kpi-low-stock").textContent = totalAlerts;
  document.getElementById("kpi-low-stock-card")?.classList.toggle("accent-warn", totalAlerts > 0);
  document.getElementById("kpi-stock-breakdown").textContent = `${outCount} ${t("outShort")} • ${lowOnlyCount} ${t("lowShort")}`;

  const stockCostVal = round2(
    state.items.reduce((acc, it) => acc + safeMoney(it.costPrice) * safeMoney(it.stock), 0)
  );
  const valEl = document.getElementById("kpi-stock-value");
  if (stockCostVal > 0) {
    valEl.classList.remove("hidden");
    valEl.textContent = `${t("stockValueLabel")}: ${fmtInr(stockCostVal)}`;
  } else {
    valEl.classList.add("hidden");
  }
}

function updateChipScrollControls(stripEl) {
  if (!stripEl) return;
  const wrap = stripEl.closest(".chip-bar-wrap");
  if (!wrap) return;
  const isWrapped = wrap.classList.contains("is-wrapped");
  const leftBtn = wrap.querySelector('.chip-scroll-btn[data-scroll-dir="-1"]');
  const rightBtn = wrap.querySelector('.chip-scroll-btn[data-scroll-dir="1"]');
  const wrapBtn = wrap.querySelector(".chip-wrap-btn");

  const overflows = !isWrapped && stripEl.scrollWidth > stripEl.clientWidth + 4;
  if (wrapBtn) {
    // Show wrap toggle whenever strip overflows OR is currently expanded
    wrapBtn.classList.toggle("hidden", !overflows && !isWrapped);
    wrapBtn.classList.toggle("active", isWrapped);
    const ico = wrapBtn.querySelector(".material-symbols-rounded");
    if (ico) ico.textContent = isWrapped ? "unfold_less" : "unfold_more";
  }

  if (leftBtn) {
    leftBtn.classList.toggle("hidden", !overflows || stripEl.scrollLeft <= 2);
  }
  if (rightBtn) {
    const atEnd = stripEl.scrollLeft + stripEl.clientWidth >= stripEl.scrollWidth - 3;
    rightBtn.classList.toggle("hidden", !overflows || atEnd);
  }
}

function refreshAllChipScrollControls() {
  ["home-group-chips", "home-subgroup-chips", "pos-group-chips", "pos-subgroup-chips"].forEach((id) => {
    const el = document.getElementById(id);
    if (el) updateChipScrollControls(el);
  });
}

function initChipBarInteractions() {
  ["home-group-chips", "home-subgroup-chips", "pos-group-chips", "pos-subgroup-chips"].forEach((id) => {
    const strip = document.getElementById(id);
    if (!strip) return;
    strip.addEventListener("scroll", () => updateChipScrollControls(strip), { passive: true });
    strip.addEventListener(
      "wheel",
      (e) => {
        const wrap = strip.closest(".chip-bar-wrap");
        if (wrap?.classList.contains("is-wrapped")) return;
        if (strip.scrollWidth > strip.clientWidth + 4 && Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
          e.preventDefault();
          strip.scrollLeft += e.deltaY;
        }
      },
      { passive: false }
    );
  });

  document.querySelectorAll(".chip-scroll-btn[data-scroll-target]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const strip = document.getElementById(btn.dataset.scrollTarget);
      if (!strip) return;
      const dir = Number(btn.dataset.scrollDir || 1);
      strip.scrollBy({ left: dir * 180, behavior: "smooth" });
    });
  });

  document.querySelectorAll(".chip-wrap-btn[data-wrap-target]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const wrap = document.getElementById(btn.dataset.wrapTarget);
      if (!wrap) return;
      wrap.classList.toggle("is-wrapped");
      const strip = wrap.querySelector(".chip-strip");
      if (strip) requestAnimationFrame(() => updateChipScrollControls(strip));
    });
  });

  window.addEventListener("resize", () => requestAnimationFrame(refreshAllChipScrollControls));
}

function renderChipBar(groupElId, subElId, filterObj, onChange) {
  const groups = Object.keys(state.taxonomy.groups || {});
  if (filterObj.group && !groups.includes(filterObj.group)) {
    filterObj.group = "";
    filterObj.subgroup = "";
  }

  const gEl = document.getElementById(groupElId);
  const sEl = document.getElementById(subElId);
  const sWrap = sEl?.closest(".chip-bar-wrap");
  const prevGScroll = gEl.scrollLeft;
  const prevSScroll = sEl.scrollLeft;

  gEl.innerHTML =
    `<button type="button" class="chip ${filterObj.group === "" ? "active" : ""}" data-g="">${esc(t("allGroups"))}</button>` +
    groups
      .map(
        (g) => `<button type="button" class="chip ${filterObj.group === g ? "active" : ""}" data-g="${esc(g)}">${esc(g)}</button>`
      )
      .join("");

  gEl.scrollLeft = prevGScroll;

  gEl.querySelectorAll(".chip").forEach((btn) => {
    btn.addEventListener("click", () => {
      filterObj.group = btn.dataset.g;
      filterObj.subgroup = "";
      renderChipBar(groupElId, subElId, filterObj, onChange);
      const activeBtn = gEl.querySelector(".chip.active");
      if (activeBtn && !gEl.closest(".chip-bar-wrap")?.classList.contains("is-wrapped")) {
        activeBtn.scrollIntoView({ behavior: "smooth", inline: "nearest", block: "nearest" });
      }
      onChange();
    });
  });

  const subs = filterObj.group ? state.taxonomy.groups[filterObj.group] || [] : [];
  if (filterObj.subgroup && !subs.includes(filterObj.subgroup)) {
    filterObj.subgroup = "";
  }

  if (subs.length > 0) {
    if (sWrap) sWrap.classList.remove("hidden");
    sEl.classList.remove("hidden");
    sEl.innerHTML =
      `<button type="button" class="chip ${filterObj.subgroup === "" ? "active" : ""}" data-s="">${esc(t("allSubgroups"))}</button>` +
      subs
        .map(
          (s) => `<button type="button" class="chip ${filterObj.subgroup === s ? "active" : ""}" data-s="${esc(s)}">${esc(s)}</button>`
        )
        .join("");

    sEl.scrollLeft = prevSScroll;

    sEl.querySelectorAll(".chip").forEach((btn) => {
      btn.addEventListener("click", () => {
        filterObj.subgroup = btn.dataset.s;
        renderChipBar(groupElId, subElId, filterObj, onChange);
        const activeSub = sEl.querySelector(".chip.active");
        if (activeSub && !sWrap?.classList.contains("is-wrapped")) {
          activeSub.scrollIntoView({ behavior: "smooth", inline: "nearest", block: "nearest" });
        }
        onChange();
      });
    });
  } else {
    if (sWrap) sWrap.classList.add("hidden");
    sEl.classList.add("hidden");
    sEl.innerHTML = "";
  }

  requestAnimationFrame(() => {
    updateChipScrollControls(gEl);
    if (subs.length > 0) updateChipScrollControls(sEl);
  });
}

function filterItems(filterObj) {
  const q = filterObj.search.trim().toLowerCase();
  return state.items.filter((it) => {
    if (filterObj.group && it.group !== filterObj.group) return false;
    if (filterObj.subgroup && it.subgroup !== filterObj.subgroup) return false;
    if (filterObj.lowOnly && Number(it.stock) > Number(it.minStock ?? 5)) return false;
    if (q) {
      const hay = `${it.name} ${it.sku || ""} ${it.group} ${it.subgroup} ${it.sizeTag || ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

function stockBadgeHTML(it) {
  const s = round2(it.stock || 0);
  const min = round2(it.minStock ?? 5);
  if (s <= 0) return `<span class="stock-pill stock-out">${esc(t("outOfStock"))}</span>`;
  if (s <= min) return `<span class="stock-pill stock-low">${s} ${esc(it.unit || "pcs")}</span>`;
  return `<span class="stock-pill stock-ok">${s} ${esc(it.unit || "pcs")}</span>`;
}

function renderHomeFilters() {
  renderChipBar("home-group-chips", "home-subgroup-chips", state.homeFilter, renderHomeInventory);
}

function renderHomeInventory() {
  const grid = document.getElementById("home-inventory-grid");
  const list = filterItems(state.homeFilter);
  if (!list.length) {
    grid.innerHTML = `<div class="panel-card" style="grid-column:1/-1;text-align:center;color:var(--md-on-surface-variant);">${esc(t("noItemsYet"))}</div>`;
    return;
  }

  grid.innerHTML = list
    .map((it) => {
      const discTag = formatAutoDiscTag(it);
      return `
      <div class="item-card">
        <div>
          <div class="item-name">${esc(it.name)}</div>
          <div class="item-tags">
            ${it.group ? `<span class="mini-tag">${esc(it.group)}</span>` : ""}
            ${it.subgroup ? `<span class="mini-tag">${esc(it.subgroup)}</span>` : ""}
            ${it.sizeTag ? `<span class="mini-tag">${esc(it.sizeTag)}</span>` : ""}
            ${discTag ? `<span class="mini-tag disc-tag">${esc(discTag)}</span>` : ""}
          </div>
        </div>
        <div class="item-foot">
          <div class="item-price">₹${safeMoney(it.price).toFixed(2)}<span style="font-size:0.75rem;font-weight:600;color:var(--md-on-surface-variant);">/${esc(it.unit || "pcs")}</span></div>
          <div style="display:flex;align-items:center;gap:6px;">
            ${stockBadgeHTML(it)}
            <button type="button" class="btn btn-tonal btn-sm restock-trigger" data-id="${esc(it.id)}">${esc(t("restockBtn"))}</button>
          </div>
        </div>
      </div>`;
    })
    .join("");

  grid.querySelectorAll(".restock-trigger").forEach((btn) => {
    btn.addEventListener("click", () => openRestockModal(btn.dataset.id));
  });
}

function renderSalesLog() {
  const container = document.getElementById("sales-log-list");
  if (!state.sales.length) {
    container.innerHTML = `<p style="color:var(--md-on-surface-variant);font-size:0.9rem;">${esc(t("noSalesYet"))}</p>`;
    return;
  }

  container.innerHTML = state.sales
    .map((s) => {
      const saved = round2(s.totalDiscount || 0);
      const isUdhaar = normalizePayMode(s.paymentMode) === "Udhaar";
      return `
      <div class="sale-row">
        <div>
          <div style="font-weight:800;display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
            <span>${esc(s.invoiceNo)} • ₹${safeMoney(s.total).toFixed(2)}</span>
            ${isUdhaar ? `<span class="mini-tag udhaar-tag">${esc(t("udhaarPendingTag"))}${getSalePaidAmount(s) > 0.005 ? ` (${esc(t("khataBalanceDue"))}: ₹${getSaleDueAmount(s).toFixed(2)})` : ""}</span>` : ""}
            ${saved > 0 ? `<span class="mini-tag disc-tag">−₹${saved.toFixed(2)}</span>` : ""}
            ${s.isEdited ? `<span class="mini-tag edited-tag">${esc(t("editedTag"))}</span>` : ""}
          </div>
          <div style="font-size:0.8rem;color:var(--md-on-surface-variant);">
            ${esc(s.displayTime || s.date)} • ${esc(s.paymentMode)} • ${(s.items || []).length} ${esc(t("itemsWord"))}
            ${s.customerName ? ` • ${esc(s.customerName)}` : ""}
          </div>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          ${isUdhaar ? `<button type="button" class="btn btn-primary btn-sm settle-udhaar-btn" data-id="${esc(s.id)}">${esc(t("markPaidBtn"))}</button>` : ""}
          <button type="button" class="btn btn-tonal btn-sm open-sale-inv" data-id="${esc(s.id)}">${esc(t("viewBill"))}</button>
          <button type="button" class="btn btn-outline btn-sm edit-sale-btn" data-id="${esc(s.id)}">${esc(t("editBillBtn"))}</button>
          <button type="button" class="btn btn-danger btn-sm void-sale-btn" data-id="${esc(s.id)}">${esc(t("voidSale"))}</button>
        </div>
      </div>`;
    })
    .join("");

  container.querySelectorAll(".open-sale-inv").forEach((btn) => {
    btn.addEventListener("click", () => {
      const sale = state.sales.find((x) => x.id === btn.dataset.id);
      if (sale) openInvoiceModal(sale, { ...state.invoiceConfig, shopName: getActiveShopName() }, false);
    });
  });

  container.querySelectorAll(".edit-sale-btn").forEach((btn) => {
    btn.addEventListener("click", () => startEditingSale(btn.dataset.id));
  });

  container.querySelectorAll(".settle-udhaar-btn").forEach((btn) => {
    btn.addEventListener("click", () => openSettleModal(btn.dataset.id));
  });

  container.querySelectorAll(".void-sale-btn").forEach((btn) => {
    btn.addEventListener("click", () => voidSale(btn.dataset.id, btn));
  });
}

// ---------- UDHAAR KHATA (CUSTOMER LEDGER) & ATOMIC PARTIAL/FULL SETTLEMENT ----------
function findSaleByIdAnywhere(saleId) {
  return (
    state.sales.find((x) => x.id === saleId) ||
    state.khataSales.find((x) => x.id === saleId) ||
    null
  );
}

function openSettleModal(saleId) {
  const sale = findSaleByIdAnywhere(saleId);
  if (!sale) return;
  const due = getSaleDueAmount(sale);
  const paid = getSalePaidAmount(sale);
  if (due <= 0.005) {
    showToast(t("toastAlreadySettled"));
    return;
  }

  state.settleTargetSale = sale;
  state.settleMode = "Cash";
  document.getElementById("settle-sale-id").value = sale.id;
  document.getElementById("settle-bill-info").textContent = `${sale.invoiceNo} • ₹${safeMoney(sale.total).toFixed(2)}${sale.customerName ? ` (${sale.customerName})` : ""}`;
  document.getElementById("settle-due-breakdown").textContent =
    paid > 0.005
      ? `${t("khataPaidSoFar")}: ₹${paid.toFixed(2)}  •  ${t("khataBalanceDue")}: ₹${due.toFixed(2)}`
      : `${t("khataBalanceDue")}: ₹${due.toFixed(2)}`;

  const amtInp = document.getElementById("settle-amount-input");
  amtInp.max = due;
  amtInp.value = due.toFixed(2);

  document.querySelectorAll(".settle-mode-pill").forEach((b) => {
    b.classList.toggle("active", b.dataset.mode === "Cash");
  });
  document.getElementById("settle-modal").classList.remove("hidden");
}

async function confirmSettleUdhaar() {
  const saleId = document.getElementById("settle-sale-id").value;
  const localSale = findSaleByIdAnywhere(saleId);
  if (!localSale || !state.user) return;

  const payAmt = round2(document.getElementById("settle-amount-input").value);
  const maxDue = getSaleDueAmount(localSale);
  if (payAmt <= 0 || payAmt > round2(maxDue + 0.01)) {
    showToast(t("toastInvalidPayAmount"), true);
    return;
  }

  const btn = document.getElementById("confirm-settle-btn");
  btn.disabled = true;

  try {
    const uid = state.user.uid;
    const newMode = ["Cash", "UPI", "Card"].includes(state.settleMode) ? state.settleMode : "Cash";
    const todayISO = getLocalDateISO();
    const saleRef = doc(db, `stores/${uid}/sales/${saleId}`);

    let updatedSaleObj = null;
    let isFullClose = false;

    await runTransaction(db, async (tx) => {
      const snap = await tx.get(saleRef);
      if (!snap.exists()) throw new Error("ALREADY_VOIDED");
      const fresh = snap.data();
      if (normalizePayMode(fresh.paymentMode) !== "Udhaar") {
        throw new Error("ALREADY_SETTLED");
      }

      const tot = safeMoney(fresh.total);
      const prevPartials = Array.isArray(fresh.partialPayments) ? [...fresh.partialPayments] : [];
      const prevPaid = Math.min(tot, safeMoney(fresh.paidAmount ?? prevPartials.reduce((a, p) => a + safeMoney(p.amount), 0)));
      const currentDue = round2(Math.max(0, tot - prevPaid));
      if (currentDue <= 0.005) throw new Error("ALREADY_SETTLED");

      const appliedAmt = round2(Math.min(currentDue, payAmt));
      const newPaid = round2(prevPaid + appliedAmt);
      const newDue = round2(Math.max(0, tot - newPaid));
      isFullClose = newDue <= 0.005;

      const nextPartials = [
        ...prevPartials,
        { amount: appliedAmt, mode: newMode, date: todayISO, atMs: Date.now() }
      ];

      const saleUpdate = {
        paidAmount: newPaid,
        dueAmount: isFullClose ? 0 : newDue,
        partialPayments: nextPartials,
        paymentMode: isFullClose ? newMode : "Udhaar",
        udhaarSettled: isFullClose,
        settledVia: isFullClose ? newMode : "",
        settledDate: isFullClose ? todayISO : ""
      };
      if (isFullClose) {
        saleUpdate.settledAt = serverTimestamp();
      }

      tx.update(saleRef, saleUpdate);

      const repRef = doc(db, `stores/${uid}/dailyReports/${fresh.date}`);
      tx.set(
        repRef,
        {
          date: fresh.date,
          udhaar: increment(-appliedAmt),
          [newMode.toLowerCase()]: increment(appliedAmt)
        },
        { merge: true }
      );

      updatedSaleObj = { id: saleId, ...fresh, ...saleUpdate };
    });

    document.getElementById("settle-modal").classList.add("hidden");
    showToast(isFullClose ? t("toastUdhaarSettled") : t("toastPartialPaymentSaved"));

    if (state.editingSale && state.editingSale.id === saleId) {
      cancelEditingSale();
    }
    if (updatedSaleObj) {
      const todayISO = getLocalDateISO();
      if (updatedSaleObj.date !== todayISO) {
        const appliedNow = safeMoney(
          (updatedSaleObj.partialPayments || []).slice(-1)[0]?.amount || payAmt
        );
        state.extraCollectedByDate[todayISO] = round2((state.extraCollectedByDate[todayISO] || 0) + appliedNow);
        renderKPIs();
      }
      applySaleUpsertInMemory(updatedSaleObj);
      if (isFullClose) {
        state.khataSales = state.khataSales.filter((x) => x.id !== saleId);
      } else {
        const kIdx = state.khataSales.findIndex((x) => x.id === saleId);
        if (kIdx >= 0) state.khataSales[kIdx] = updatedSaleObj;
      }
      if (!document.getElementById("khata-modal").classList.contains("hidden")) {
        renderKhataModalList();
      }
    }
  } catch (err) {
    console.error("Settle Udhaar failed:", err);
    if (err?.message === "ALREADY_SETTLED") {
      showToast(t("toastAlreadySettled"));
      document.getElementById("settle-modal").classList.add("hidden");
      await loadReportData(true);
    } else if (err?.message === "ALREADY_VOIDED") {
      showToast(t("toastAlreadyVoided"), true);
      document.getElementById("settle-modal").classList.add("hidden");
      applySaleRemoveInMemory(saleId);
    } else if (isOfflineTxError(err)) {
      showToast(t("toastOfflineTxError"), true);
    } else {
      showToast(err.message || t("toastActionError"), true);
    }
  } finally {
    btn.disabled = false;
  }
}

async function openKhataModal() {
  if (!state.user) return;
  const listEl = document.getElementById("khata-list");
  listEl.innerHTML = `<p style="color:var(--md-on-surface-variant);text-align:center;padding:16px 0;">${esc(t("pleaseWait"))}</p>`;
  document.getElementById("khata-modal").classList.remove("hidden");

  try {
    const q = query(
      collection(db, `stores/${state.user.uid}/sales`),
      where("paymentMode", "==", "Udhaar")
    );
    const snap = await getDocs(q);
    state.khataSales = snap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .filter((s) => getSaleDueAmount(s) > 0.005)
      .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
    renderKhataModalList();
  } catch (err) {
    console.error("Khata load error:", err);
    listEl.innerHTML = `<p style="color:var(--md-error);text-align:center;">${esc(err.message || t("toastActionError"))}</p>`;
  }
}

function renderKhataModalList() {
  const listEl = document.getElementById("khata-list");
  const totalDue = round2(state.khataSales.reduce((acc, s) => acc + getSaleDueAmount(s), 0));
  document.getElementById("khata-total-due").textContent = fmtInr(totalDue);

  if (!state.khataSales.length) {
    listEl.innerHTML = `<p style="color:var(--md-on-surface-variant);text-align:center;padding:16px 0;">${esc(t("khataEmpty"))}</p>`;
    return;
  }

  // Group pending Udhaar bills by phone (preferred) or customer name
  const groups = {};
  for (const s of state.khataSales) {
    const cleanPhone = String(s.customerPhone || "").replace(/\D/g, "");
    const cleanName = String(s.customerName || "").trim();
    const key = cleanPhone ? `ph:${cleanPhone}` : (cleanName ? `nm:${cleanName.toLowerCase()}` : "walkin");
    if (!groups[key]) {
      groups[key] = {
        key,
        name: cleanName || t("walkInCustomer"),
        phone: s.customerPhone || "",
        totalDue: 0,
        bills: []
      };
    }
    if (!groups[key].name || groups[key].name === t("walkInCustomer")) {
      if (cleanName) groups[key].name = cleanName;
    }
    if (!groups[key].phone && s.customerPhone) groups[key].phone = s.customerPhone;
    const due = getSaleDueAmount(s);
    groups[key].totalDue = round2(groups[key].totalDue + due);
    groups[key].bills.push(s);
  }

  const sortedCustomers = Object.values(groups).sort((a, b) => b.totalDue - a.totalDue);

  listEl.innerHTML = sortedCustomers
    .map((cust) => {
      const billsHtml = cust.bills
        .map((b) => {
          const paid = getSalePaidAmount(b);
          const due = getSaleDueAmount(b);
          return `
          <div class="khata-bill-row">
            <div style="min-width:0;">
              <div style="font-weight:800;font-size:0.86rem;">${esc(b.invoiceNo)} • ${esc(b.date)}</div>
              <div style="font-size:0.78rem;color:var(--md-on-surface-variant);">
                ${esc(t("invTotalLabel"))}: ₹${safeMoney(b.total).toFixed(2)}
                ${paid > 0.005 ? ` • ${esc(t("khataPaidSoFar"))}: ₹${paid.toFixed(2)}` : ""}
                • <strong style="color:var(--md-warn);">${esc(t("khataBalanceDue"))}: ₹${due.toFixed(2)}</strong>
              </div>
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              <button type="button" class="btn btn-primary btn-sm khata-pay-btn" data-id="${esc(b.id)}">${esc(t("khataPayBtn"))}</button>
              <button type="button" class="btn btn-outline btn-sm khata-view-btn" data-id="${esc(b.id)}">${esc(t("viewBill"))}</button>
            </div>
          </div>`;
        })
        .join("");

      return `
      <div class="khata-card">
        <div class="khata-card-head">
          <div>
            <div style="font-weight:800;font-size:0.98rem;">${esc(cust.name)}</div>
            <div style="font-size:0.8rem;color:var(--md-on-surface-variant);">
              ${cust.phone ? `${esc(cust.phone)} • ` : ""}${cust.bills.length} ${esc(t("khataBillsPending"))}
            </div>
          </div>
          <div style="text-align:right;">
            <div style="font-weight:800;font-size:1.05rem;color:var(--md-warn);">₹${cust.totalDue.toFixed(2)}</div>
            <button type="button" class="btn btn-wa-text btn-sm khata-remind-btn" data-key="${esc(cust.key)}" style="margin-top:4px;">
              <span class="material-symbols-rounded" style="font-size:15px;">chat</span>
              <span>${esc(t("khataSendReminderBtn"))}</span>
            </button>
          </div>
        </div>
        ${billsHtml}
      </div>`;
    })
    .join("");

  listEl.querySelectorAll(".khata-pay-btn").forEach((b) => {
    b.addEventListener("click", () => openSettleModal(b.dataset.id));
  });
  listEl.querySelectorAll(".khata-view-btn").forEach((b) => {
    b.addEventListener("click", () => {
      const s = findSaleByIdAnywhere(b.dataset.id);
      if (s) openInvoiceModal(s, { ...state.invoiceConfig, shopName: getActiveShopName() }, false);
    });
  });
  listEl.querySelectorAll(".khata-remind-btn").forEach((b) => {
    b.addEventListener("click", () => {
      const cust = sortedCustomers.find((c) => c.key === b.dataset.key);
      if (!cust) return;
      const shop = getActiveShopName();
      const upi = state.invoiceConfig?.upiId ? `\nUPI ID: ${state.invoiceConfig.upiId}` : "";
      const billLines = cust.bills
        .map((x) => `• ${x.invoiceNo} (${x.date}): ₹${getSaleDueAmount(x).toFixed(2)}`)
        .join("\n");
      const msg =
        getLang() === "hi"
          ? `नमस्ते ${cust.name} जी,\n*${shop}* पर आपका कुल बकाया उधार *₹${cust.totalDue.toFixed(2)}* है:\n${billLines}${upi}\nकृपया सुविधा अनुसार भुगतान करें। धन्यवाद!`
          : `Hello ${cust.name},\nGentle reminder from *${shop}*: Your total pending balance is *₹${cust.totalDue.toFixed(2)}*:\n${billLines}${upi}\nThank you!`;
      const phone = normalizeWaPhone(cust.phone);
      if (state.waPref === "ask" && typeof navigator.share === "function") {
        navigator.share({ title: `${shop} - ${t("udhaar")}`, text: msg }).catch(() => {
          openWhatsAppChatUrl(phone, msg, "whatsapp");
        });
      } else {
        openWhatsAppChatUrl(phone, msg, state.waPref === "business" ? "business" : "whatsapp");
      }
    });
  });
}

// ---------- EDIT PREVIOUS BILL ----------
function startEditingSale(saleId) {
  const sale = findSaleByIdAnywhere(saleId);
  if (!sale) return;

  state.editingSale = structuredClone(sale);
  state.editingRefreshedPrices = false;
  state.cart = {};

  for (const line of sale.items || []) {
    if (line.isMisc || String(line.id || "").startsWith("misc_")) {
      const key = line.id || `misc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      state.cart[key] = {
        qty: round2(line.qty),
        discountType: line.discountType === "amount" ? "amount" : "percent",
        discountVal: round2(line.discountVal || 0),
        isAutoAmount: false,
        isMisc: true,
        miscItem: {
          name: line.name,
          price: safeMoney(line.mrp ?? line.price),
          unit: line.unit || "pcs"
        }
      };
    } else {
      const histSnap = {
        id: line.id,
        name: line.name,
        price: safeMoney(line.mrp ?? line.price),
        costPrice: safeMoney(line.costPrice || 0),
        minPrice: safeMoney(line.minPrice || 0),
        unit: line.unit || "pcs",
        sizeTag: line.sizeTag || ""
      };
      state.cart[line.id] = {
        qty: round2(line.qty),
        maxOriginalQty: round2(line.qty),
        discountType: line.discountType === "amount" ? "amount" : "percent",
        discountVal: round2(line.discountVal || 0),
        isAutoAmount: false,
        historicalItem: histSnap,
        snapshotItem: histSnap
      };
    }
  }

  state.billDiscount = {
    type: sale.billDiscountType === "amount" ? "amount" : "percent",
    val: round2(sale.billDiscountVal || 0),
    overrideItemDiscounts:
      sale.billDiscountAmount > 0 ? Boolean(sale.overrideItemDiscounts) : true
  };
  state.paymentMode = normalizePayMode(sale.paymentMode);
  state.posPartialAmount = 0;
  state.posPartialMode = "Cash";
  const partInp = document.getElementById("pos-partial-amt");
  if (partInp) partInp.value = "";

  document.getElementById("pos-cust-name").value = sale.customerName || "";
  document.getElementById("pos-cust-phone").value = sale.customerPhone || "";
  syncPosPaymentPills();
  updateEditingBannerUI();
  switchView("pos");
  renderPosCatalog();
  renderCart();
}

function cancelEditingSale() {
  state.editingSale = null;
  state.editingRefreshedPrices = false;
  state.cart = {};
  state.billDiscount = { type: "percent", val: 0, overrideItemDiscounts: true };
  state.paymentMode = "Cash";
  state.posPartialAmount = 0;
  state.posPartialMode = "Cash";
  const partInp = document.getElementById("pos-partial-amt");
  if (partInp) partInp.value = "";
  document.getElementById("pos-cust-name").value = "";
  document.getElementById("pos-cust-phone").value = "";
  syncPosPaymentPills();
  updateEditingBannerUI();
  renderPosCatalog();
  renderCart();
}

function updateEditingBannerUI() {
  const banner = document.getElementById("pos-edit-banner");
  const label = document.getElementById("complete-sale-label");
  if (state.editingSale) {
    banner.classList.remove("hidden");
    document.getElementById("pos-edit-banner-text").textContent = `${t("editingBillBanner")}: ${state.editingSale.invoiceNo} (${state.editingSale.date})`;
    label.setAttribute("data-i18n", "updateBillBtn");
    label.textContent = t("updateBillBtn");
  } else {
    banner.classList.add("hidden");
    label.setAttribute("data-i18n", "completeSaleBtn");
    label.textContent = t("completeSaleBtn");
  }
}

function updatePosPartialUI(grandTotalVal = null) {
  const box = document.getElementById("pos-partial-box");
  if (!box) return;
  const isUdhaar = state.paymentMode === "Udhaar";
  box.classList.toggle("hidden", !isUdhaar);
  if (!isUdhaar) return;

  const hasPriorPartials = Boolean(
    state.editingSale && Array.isArray(state.editingSale.partialPayments) && state.editingSale.partialPayments.length > 0
  );
  document.getElementById("pos-partial-edit-note").classList.toggle("hidden", !hasPriorPartials);
  document.getElementById("pos-partial-fields").classList.toggle("hidden", hasPriorPartials);
  if (hasPriorPartials) return;

  const total = grandTotalVal !== null ? safeMoney(grandTotalVal) : computeCartBreakdown().grandTotal;
  const adv = safeMoney(state.posPartialAmount);
  const modeWrap = document.getElementById("pos-partial-mode-wrap");
  modeWrap.classList.toggle("hidden", adv <= 0.005);

  document.querySelectorAll(".partial-mode-pill").forEach((b) => {
    b.classList.toggle("active", b.dataset.partialMode === state.posPartialMode);
  });

  const dueLine = document.getElementById("pos-partial-due-line");
  const dueLbl = document.getElementById("pos-partial-due-label");
  const dueVal = document.getElementById("pos-partial-due-val");
  const remDue = round2(Math.max(0, total - adv));

  if (total > 0 && adv >= total - 0.005) {
    dueLine.classList.add("is-paid");
    dueLbl.textContent = t("posPartialFullNotice");
    dueVal.textContent = "₹0.00";
  } else {
    dueLine.classList.remove("is-paid");
    dueLbl.textContent = t("posBalanceDueLabel");
    dueVal.textContent = `₹${remDue.toFixed(2)}`;
  }
}

function syncPosPaymentPills() {
  document.querySelectorAll(".pay-pill[data-pay]").forEach((x) => {
    x.classList.toggle("active", x.dataset.pay === state.paymentMode);
  });
  document.getElementById("pos-udhaar-note").classList.toggle("hidden", state.paymentMode !== "Udhaar");
  updatePosPartialUI();
}

// ---------- RENDER: POS & SMART CART ----------
function renderPosFilters() {
  renderChipBar("pos-group-chips", "pos-subgroup-chips", state.posFilter, renderPosCatalog);
}

function renderPosCatalog() {
  const grid = document.getElementById("pos-catalog-grid");
  const list = filterItems(state.posFilter);
  if (!list.length) {
    grid.innerHTML = `<div class="panel-card" style="grid-column:1/-1;text-align:center;color:var(--md-on-surface-variant);">${esc(t("noItemsYet"))}</div>`;
    return;
  }

  grid.innerHTML = list
    .map((it) => {
      const inCartQty = state.cart[it.id]?.qty || 0;
      const avail = getEffectiveAvailableStock(it);
      const oos = avail <= 0;
      const discTag = formatAutoDiscTag(it);
      return `
      <div class="item-card pos-tile ${inCartQty ? "in-cart" : ""} ${oos ? "oos" : ""}" data-id="${esc(it.id)}">
        ${inCartQty ? `<div class="cart-qty-badge ${state.lastTappedItemId === it.id ? "badge-bounce" : ""}">${inCartQty}</div>` : ""}
        <div class="pos-tile-main">
          <div class="item-name">${esc(it.name)}</div>
          <div class="item-tags">
            ${it.subgroup ? `<span class="mini-tag">${esc(it.subgroup)}</span>` : ""}
            ${it.sizeTag ? `<span class="mini-tag">${esc(it.sizeTag)}</span>` : ""}
            ${discTag ? `<span class="mini-tag disc-tag">${esc(discTag)}</span>` : ""}
          </div>
        </div>
        <div class="pos-tile-side">
          <div class="item-price">₹${safeMoney(it.price).toFixed(2)}</div>
          ${stockBadgeHTML(it)}
        </div>
      </div>`;
    })
    .join("");

  grid.querySelectorAll(".pos-tile").forEach((tile) => {
    tile.addEventListener("click", () => addToCart(tile.dataset.id, 1));
  });
}

function addToCart(cartKey, delta) {
  const existing = state.cart[cartKey];
  if (existing?.isMisc) {
    const next = round2(existing.qty + delta);
    if (next <= 0) delete state.cart[cartKey];
    else existing.qty = next;
    renderCart();
    return;
  }

  const item = state.items.find((x) => x.id === cartKey);
  if (!item) {
    if (existing) {
      const maxLegacy = round2(existing.maxOriginalQty || existing.qty);
      const next = round2(existing.qty + delta);
      if (next <= 0) delete state.cart[cartKey];
      else if (next > maxLegacy) {
        showToast(t("qtyExceedsStock"), true);
        return;
      } else {
        existing.qty = next;
      }
      renderCart();
    }
    return;
  }

  const current = existing ? round2(existing.qty) : 0;
  const avail = getEffectiveAvailableStock(item);

  if (delta > 0 && avail <= 0) {
    showToast(t("outOfStockAlert"), true);
    return;
  }

  let next = round2(current + delta);
  if (delta > 0 && next > avail && current < avail) {
    next = avail;
  } else if (next > avail) {
    showToast(t("qtyExceedsStock"), true);
    return;
  }

  state.lastTappedItemId = cartKey;
  if (next <= 0) {
    delete state.cart[cartKey];
  } else if (!existing) {
    state.cart[cartKey] = createInitialCartEntry(item, next);
  } else {
    existing.qty = next;
    if (existing.isAutoAmount && item.autoDiscountType === "amount") {
      existing.discountVal = round2(round2(item.autoDiscountVal || 0) * next);
    }
  }

  renderPosCatalog();
  renderCart();
  state.lastTappedItemId = null;
}

function setCartQty(cartKey, rawVal) {
  const existing = state.cart[cartKey];
  const parsed = round2(rawVal);

  if (existing?.isMisc) {
    if (isNaN(parsed) || parsed <= 0) delete state.cart[cartKey];
    else existing.qty = parsed;
    renderCart();
    return;
  }

  const item = state.items.find((x) => x.id === cartKey);
  if (!item) {
    if (existing) {
      const maxLegacy = round2(existing.maxOriginalQty || existing.qty);
      if (isNaN(parsed) || parsed <= 0) delete state.cart[cartKey];
      else {
        if (parsed > maxLegacy) showToast(t("qtyExceedsStock"), true);
        existing.qty = Math.min(parsed, maxLegacy);
      }
      renderCart();
    }
    return;
  }

  const avail = getEffectiveAvailableStock(item);
  if (isNaN(parsed) || parsed <= 0) {
    delete state.cart[cartKey];
  } else {
    const clamped = parsed > avail ? avail : parsed;
    if (parsed > avail) showToast(t("qtyExceedsStock"), true);
    if (!state.cart[cartKey]) {
      state.cart[cartKey] = createInitialCartEntry(item, clamped);
    } else {
      state.cart[cartKey].qty = clamped;
      if (state.cart[cartKey].isAutoAmount && item.autoDiscountType === "amount") {
        state.cart[cartKey].discountVal = round2(round2(item.autoDiscountVal || 0) * clamped);
      }
    }
  }

  renderPosCatalog();
  renderCart();
}

function setItemDiscount(cartKey, type, val) {
  const entry = state.cart[cartKey];
  if (!entry) return;
  const cleanType = type === "amount" ? "amount" : "percent";
  let cleanVal = Math.max(0, round2(val));
  if (cleanType === "percent") cleanVal = Math.min(100, cleanVal);
  entry.discountType = cleanType;
  entry.discountVal = cleanVal;
  entry.isAutoAmount = false;
  renderCart();
}

function syncBillDiscountUI() {
  const bd = state.billDiscount;
  const presets = getActiveDiscountPresets();

  document.getElementById("bill-disc-mode-pct").classList.toggle("active", bd.type === "percent");
  document.getElementById("bill-disc-mode-amt").classList.toggle("active", bd.type === "amount");
  const input = document.getElementById("bill-disc-input");
  if (document.activeElement !== input) {
    input.value = bd.val;
  }
  document.getElementById("bill-disc-override").checked = Boolean(bd.overrideItemDiscounts);

  const listEl = document.getElementById("bill-disc-preset-list");
  listEl.innerHTML = presets
    .map(
      (pct) =>
        `<button type="button" class="preset-pct-btn bill-preset-btn ${
          bd.type === "percent" && round2(bd.val) === pct ? "active" : ""
        }" data-pct="${pct}">${pct}%</button>`
    )
    .join("");

  listEl.querySelectorAll(".bill-preset-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.billDiscount.type = "percent";
      state.billDiscount.val = Number(btn.dataset.pct);
      document.getElementById("bill-disc-input").value = state.billDiscount.val;
      renderCart();
    });
  });
}

function renderCart() {
  const listEl = document.getElementById("pos-cart-items");
  const billDiscSection = document.getElementById("bill-disc-section");
  const calc = computeCartBreakdown();
  const presets = getActiveDiscountPresets();

  if (!calc.lines.length) {
    listEl.innerHTML = `<p style="color:var(--md-on-surface-variant);font-size:0.86rem;padding:12px 0;">${esc(t("cartEmpty"))}</p>`;
    billDiscSection.classList.add("hidden");
  } else {
    billDiscSection.classList.remove("hidden");
    syncBillDiscountUI();

    listEl.innerHTML = calc.lines
      .map((line) => {
        const {
          cartKey,
          isMisc,
          item,
          entry,
          qty,
          mrp,
          lineMrp,
          discountAmount,
          afterItemDisc,
          belowMinWarning,
          doubleDiscountWarning,
          minPrice,
          effectiveUnitPrice
        } = line;
        const overridden = calc.overrideItemDiscounts;
        const activePct = entry.discountType === "percent" ? round2(entry.discountVal) : -1;

        const itemPresetBtns = presets
          .map(
            (pct) =>
              `<button type="button" class="preset-pct-btn item-disc-preset ${activePct === pct ? "active" : ""}" data-id="${esc(
                cartKey
              )}" data-pct="${pct}">${pct === 0 ? "0" : `${pct}%`}</button>`
          )
          .join("");

        return `
        <div class="cart-line">
          <div class="cart-line-top">
            <div style="min-width:0;flex:1;">
              <div style="font-weight:800;font-size:0.98rem;display:flex;align-items:center;gap:6px;">
                <span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(item.name)}</span>
                ${isMisc ? `<span class="mini-tag misc-tag">${esc(t("miscBadge"))}</span>` : ""}
              </div>
              <div style="font-size:0.86rem;color:var(--md-on-surface-variant);">
                ₹${mrp.toFixed(2)} × ${qty} =
                ${
                  discountAmount > 0.005
                    ? `<s style="opacity:0.65;">₹${lineMrp.toFixed(2)}</s> <strong style="color:var(--md-success);">₹${afterItemDisc.toFixed(2)}</strong>`
                    : `<strong>₹${lineMrp.toFixed(2)}</strong>`
                }
              </div>
            </div>
            <div class="stepper">
              <button type="button" class="step-btn cart-dec" data-id="${esc(cartKey)}">−</button>
              <input type="number" class="cart-qty-input" data-id="${esc(cartKey)}" value="${qty}" min="0" step="any" aria-label="Quantity" />
              <button type="button" class="step-btn cart-inc" data-id="${esc(cartKey)}">+</button>
            </div>
          </div>

          <div class="cart-disc-row ${overridden ? "overridden" : ""}">
            <div class="cart-disc-controls">
              <span style="font-size:0.82rem;font-weight:700;color:var(--md-on-surface-variant);">${esc(t("itemDiscLabel"))}:</span>
              <div class="disc-mode-group">
                <button type="button" class="disc-mode-btn item-disc-mode ${entry.discountType === "percent" ? "active" : ""}" data-id="${esc(cartKey)}" data-mode="percent">%</button>
                <button type="button" class="disc-mode-btn item-disc-mode ${entry.discountType === "amount" ? "active" : ""}" data-id="${esc(cartKey)}" data-mode="amount">₹</button>
              </div>
              <input type="number" class="mini-disc-input item-disc-input" data-id="${esc(cartKey)}" value="${round2(entry.discountVal)}" min="0" step="any" aria-label="Item Discount" />
              ${itemPresetBtns}
            </div>
          </div>

          ${
            overridden && round2(entry.discountVal) > 0
              ? `<div style="font-size:0.8rem;color:var(--md-on-surface-variant);margin-top:4px;font-style:italic;">${esc(t("overriddenByBillDisc"))}</div>`
              : ""
          }

          ${
            doubleDiscountWarning
              ? `<div class="double-disc-chip">
                  <span class="material-symbols-rounded">warning</span>
                  <span>${esc(t("doubleDiscCartWarn"))}</span>
                </div>`
              : ""
          }

          ${
            belowMinWarning
              ? `<div class="min-warn-chip">
                  <span class="material-symbols-rounded">warning</span>
                  <span>${esc(t("belowMinCartWarn"))} ₹${minPrice.toFixed(2)} (${esc(t("belowMinNet"))}: ₹${effectiveUnitPrice.toFixed(2)}/${esc(item.unit || "pcs")})</span>
                </div>`
              : ""
          }
        </div>`;
      })
      .join("");

    listEl.querySelectorAll(".cart-dec").forEach((b) => b.addEventListener("click", () => addToCart(b.dataset.id, -1)));
    listEl.querySelectorAll(".cart-inc").forEach((b) => b.addEventListener("click", () => addToCart(b.dataset.id, 1)));
    listEl.querySelectorAll(".cart-qty-input").forEach((inp) =>
      inp.addEventListener("change", () => setCartQty(inp.dataset.id, inp.value))
    );
    listEl.querySelectorAll(".item-disc-mode").forEach((b) =>
      b.addEventListener("click", () => {
        const entry = state.cart[b.dataset.id];
        if (!entry) return;
        setItemDiscount(b.dataset.id, b.dataset.mode, entry.discountVal);
      })
    );
    listEl.querySelectorAll(".item-disc-input").forEach((inp) =>
      inp.addEventListener("change", () => {
        const entry = state.cart[inp.dataset.id];
        if (!entry) return;
        setItemDiscount(inp.dataset.id, entry.discountType, inp.value);
      })
    );
    listEl.querySelectorAll(".item-disc-preset").forEach((b) =>
      b.addEventListener("click", () => setItemDiscount(b.dataset.id, "percent", Number(b.dataset.pct)))
    );
  }

  const hasAnyDisc = calc.totalDiscount > 0.005;
  document.getElementById("cart-mrp-row").classList.toggle("hidden", !hasAnyDisc);
  document.getElementById("cart-disc-row").classList.toggle("hidden", !hasAnyDisc);
  document.getElementById("pos-marked-total").textContent = `₹${calc.markedSubtotal.toFixed(2)}`;
  document.getElementById("pos-total-discount").textContent = `−₹${calc.totalDiscount.toFixed(2)}`;
  document.getElementById("pos-grand-total").textContent = `₹${calc.grandTotal.toFixed(2)}`;
  updatePosPartialUI(calc.grandTotal);
  document.getElementById("complete-sale-btn").disabled = calc.lines.length === 0;

  const dblBanner = document.getElementById("pos-double-disc-banner");
  if (calc.doubleDiscountCount > 0) {
    dblBanner.classList.remove("hidden");
    document.getElementById("pos-double-disc-text").textContent = `${t("doubleDiscBannerTitle")} ${calc.doubleDiscountCount} ${t("doubleDiscBannerSuffix")}`;
  } else {
    dblBanner.classList.add("hidden");
  }

  const minBanner = document.getElementById("pos-below-min-banner");
  if (calc.belowMinCount > 0) {
    minBanner.classList.remove("hidden");
    document.getElementById("pos-below-min-text").textContent = `${t("belowMinBannerTitle")} ${calc.belowMinCount} ${t("belowMinBannerSuffix")}`;
  } else {
    minBanner.classList.add("hidden");
  }

  const totalQty = round2(calc.lines.reduce((acc, x) => acc + x.qty, 0));
  const fab = document.getElementById("mobile-cart-fab");
  if (calc.lines.length > 0) {
    fab.classList.remove("hidden");
    const warnIcon = calc.belowMinCount > 0 || calc.doubleDiscountCount > 0 ? "⚠️ " : "";
    document.getElementById("mobile-cart-summary").textContent = `${warnIcon}${totalQty} ${t("itemsWord")} • ₹${calc.grandTotal.toFixed(2)}`;
  } else {
    fab.classList.add("hidden");
    closeMobileCart();
  }
}

async function completeSale() {
  checkMidnightRollover();
  const calc = computeCartBreakdown();
  if (!calc.lines.length || !state.user) return;

  let mode = normalizePayMode(state.paymentMode);
  const editingHasPriorPartials = Boolean(
    state.editingSale && Array.isArray(state.editingSale.partialPayments) && state.editingSale.partialPayments.length > 0
  );
  const rawAdvance = mode === "Udhaar" && !editingHasPriorPartials ? safeMoney(state.posPartialAmount) : 0;
  const advanceMode = ["Cash", "UPI", "Card"].includes(state.posPartialMode) ? state.posPartialMode : "Cash";

  if (rawAdvance > round2(calc.grandTotal + 0.005)) {
    showToast(t("toastPartialExceedsTotal"), true);
    document.getElementById("pos-partial-amt")?.focus();
    return;
  }

  const warnings = [];
  if (calc.doubleDiscountCount > 0) warnings.push(t("confirmDoubleDiscSale"));
  if (calc.belowMinCount > 0) warnings.push(t("confirmBelowMinSale"));
  if (warnings.length > 0) {
    if (!confirm(`${warnings.join("\n\n")}\n\n${t("confirmProceedAnyway")}`)) return;
  }

  const btn = document.getElementById("complete-sale-btn");
  btn.disabled = true;

  try {
    const uid = state.user.uid;
    const today = getLocalDateISO();
    const now = new Date();

    // If customer paid full total inside Udhaar advance box, record cleanly as full paid in advanceMode
    let effectiveAdvance = rawAdvance;
    if (mode === "Udhaar" && effectiveAdvance >= calc.grandTotal - 0.005 && calc.grandTotal > 0) {
      mode = advanceMode;
      effectiveAdvance = 0;
    }
    const modeKey = mode.toLowerCase();

    const cappedBillDiscountVal =
      calc.billDiscountType === "amount"
        ? round2(Math.min(calc.subtotalAfterItemDisc, calc.billDiscountVal))
        : calc.billDiscountVal;

    const saleItems = calc.lines.map((line) => ({
      id: line.cartKey,
      isMisc: line.isMisc,
      name: line.item.name,
      unit: line.item.unit || "pcs",
      sizeTag: line.item.sizeTag || "",
      qty: line.qty,
      mrp: line.mrp,
      price: line.mrp,
      costPrice: line.costPrice,
      minPrice: line.minPrice,
      lineMrp: line.lineMrp,
      discountType: line.discountType,
      discountVal: line.discountVal,
      discountAmount: line.discountAmount,
      lineTotal: line.afterItemDisc,
      netUnitPrice: line.effectiveUnitPrice,
      lineProfit: line.lineProfit,
      belowMinWarning: line.belowMinWarning,
      doubleDiscountWarning: line.doubleDiscountWarning
    }));

    const unitsCount = round2(saleItems.reduce((acc, x) => acc + x.qty, 0));
    const custName = document.getElementById("pos-cust-name").value.trim();
    const custPhone = document.getElementById("pos-cust-phone").value.trim();
    const cfgWithRealName = { ...state.invoiceConfig, shopName: getActiveShopName() };
    let finalSaleObj = null;

    if (state.editingSale) {
      // --- UPDATE EXISTING BILL (PRESERVES PARTIAL PAYMENTS EVEN IF TOTAL DROPS OR MULTI-MODE SETTLED!) ---
      const oldSale = state.editingSale;
      const oldMode = normalizePayMode(oldSale.paymentMode);
      const oldTotal = safeMoney(oldSale.total);
      const oldDisc = safeMoney(oldSale.totalDiscount);
      const oldUnits = round2((oldSale.items || []).reduce((acc, x) => acc + round2(x.qty), 0));
      const oldProfit = round2(oldSale.totalProfit || 0);

      const oldSplit = { cash: 0, upi: 0, card: 0, udhaar: 0 };
      const oldPartials = Array.isArray(oldSale.partialPayments) ? oldSale.partialPayments : [];
      if (oldPartials.length > 0) {
        let pSum = 0;
        for (const pp of oldPartials) {
          const mk = ["cash", "upi", "card"].includes(String(pp.mode || "").toLowerCase()) ? String(pp.mode).toLowerCase() : "cash";
          oldSplit[mk] = round2(oldSplit[mk] + safeMoney(pp.amount));
          pSum = round2(pSum + safeMoney(pp.amount));
        }
        oldSplit.udhaar = round2(Math.max(0, oldTotal - pSum));
      } else {
        oldSplit[oldMode.toLowerCase()] = oldTotal;
      }

      const newSplit = { cash: 0, upi: 0, card: 0, udhaar: 0 };
      let finalMode = mode;
      let nextPartials = [];
      let nextPaid = mode === "Udhaar" ? 0 : calc.grandTotal;
      let nextDue = mode === "Udhaar" ? calc.grandTotal : 0;
      let nextUdhaarSettled = Boolean(oldSale.udhaarSettled);
      let nextSettledVia = oldSale.settledVia || "";
      let nextSettledDate = oldSale.settledDate || "";

      if (mode === "Udhaar") {
        const keptPaid = round2(oldPartials.reduce((a, p) => a + safeMoney(p.amount), 0));
        if (keptPaid > 0.005) {
          if (calc.grandTotal <= keptPaid + 0.005) {
            // New total <= already-paid installments -> trim partials to grandTotal and auto-close cleanly!
            let remainingToAllocate = calc.grandTotal;
            for (const pp of oldPartials) {
              if (remainingToAllocate <= 0.005) break;
              const take = round2(Math.min(remainingToAllocate, safeMoney(pp.amount)));
              if (take > 0.005) {
                nextPartials.push({ ...pp, amount: take });
                const mk = ["cash", "upi", "card"].includes(String(pp.mode || "").toLowerCase()) ? String(pp.mode).toLowerCase() : "cash";
                newSplit[mk] = round2(newSplit[mk] + take);
                remainingToAllocate = round2(remainingToAllocate - take);
              }
            }
            const lastMode = nextPartials.length ? nextPartials[nextPartials.length - 1].mode : "Cash";
            finalMode = ["Cash", "UPI", "Card"].includes(lastMode) ? lastMode : "Cash";
            nextPaid = calc.grandTotal;
            nextDue = 0;
            nextUdhaarSettled = true;
            nextSettledVia = finalMode;
            nextSettledDate = today;
          } else {
            nextPartials = oldPartials;
            nextPaid = keptPaid;
            nextDue = round2(calc.grandTotal - keptPaid);
            for (const pp of nextPartials) {
              const mk = ["cash", "upi", "card"].includes(String(pp.mode || "").toLowerCase()) ? String(pp.mode).toLowerCase() : "cash";
              newSplit[mk] = round2(newSplit[mk] + safeMoney(pp.amount));
            }
            newSplit.udhaar = nextDue;
            nextUdhaarSettled = false;
            nextSettledVia = "";
            nextSettledDate = "";
          }
        } else if (effectiveAdvance > 0.005) {
          nextPartials = [{ amount: effectiveAdvance, mode: advanceMode, date: oldSale.date || today, atMs: now.getTime() }];
          nextPaid = effectiveAdvance;
          nextDue = round2(calc.grandTotal - effectiveAdvance);
          newSplit[advanceMode.toLowerCase()] = effectiveAdvance;
          newSplit.udhaar = nextDue;
          nextUdhaarSettled = false;
          nextSettledVia = "";
          nextSettledDate = "";
        } else {
          newSplit.udhaar = calc.grandTotal;
          nextUdhaarSettled = false;
          nextSettledVia = "";
          nextSettledDate = "";
        }
      } else if (oldSale.udhaarSettled && oldPartials.length > 1 && round2(calc.grandTotal) === round2(oldTotal) && mode === oldMode) {
        // Preserve multi-mode settlement split when editing non-financial fields (e.g. customer name/phone)
        nextPartials = oldPartials;
        nextPaid = calc.grandTotal;
        nextDue = 0;
        for (const pp of nextPartials) {
          const mk = ["cash", "upi", "card"].includes(String(pp.mode || "").toLowerCase()) ? String(pp.mode).toLowerCase() : "cash";
          newSplit[mk] = round2(newSplit[mk] + safeMoney(pp.amount));
        }
      } else {
        newSplit[modeKey] = calc.grandTotal;
        if (oldSale.udhaarSettled) {
          nextSettledVia = mode;
        }
      }

      const updatedPayload = {
        invoiceNo: oldSale.invoiceNo,
        date: oldSale.date,
        displayTime: oldSale.displayTime || oldSale.date,
        createdAtMs: oldSale.createdAtMs || Date.now(),
        customerName: custName,
        customerPhone: custPhone,
        items: saleItems,
        subtotal: calc.markedSubtotal,
        itemDiscountTotal: calc.itemDiscountTotal,
        billDiscountType: calc.billDiscountType,
        billDiscountVal: cappedBillDiscountVal,
        billDiscountAmount: calc.billDiscountAmount,
        overrideItemDiscounts: calc.overrideItemDiscounts,
        totalDiscount: calc.totalDiscount,
        total: calc.grandTotal,
        totalCost: calc.totalCost,
        totalProfit: calc.totalProfit,
        paymentMode: finalMode,
        paidAmount: nextPaid,
        dueAmount: nextDue,
        partialPayments: nextPartials,
        udhaarSettled: nextUdhaarSettled,
        settledVia: nextSettledVia,
        settledDate: nextSettledDate,
        isEdited: true,
        editedAt: serverTimestamp()
      };

      const batch = writeBatch(db);
      batch.set(doc(db, `stores/${uid}/sales/${oldSale.id}`), updatedPayload, { merge: true });

      const oldQtyMap = {};
      for (const l of oldSale.items || []) {
        if (l.isMisc || String(l.id || "").startsWith("misc_")) continue;
        oldQtyMap[l.id] = round2((oldQtyMap[l.id] || 0) + round2(l.qty));
      }
      const newQtyMap = {};
      for (const l of saleItems) {
        if (l.isMisc) continue;
        newQtyMap[l.id] = round2((newQtyMap[l.id] || 0) + round2(l.qty));
      }
      const allIds = new Set([...Object.keys(oldQtyMap), ...Object.keys(newQtyMap)]);
      for (const id of allIds) {
        const delta = round2((oldQtyMap[id] || 0) - (newQtyMap[id] || 0));
        if (delta !== 0 && state.items.some((it) => it.id === id)) {
          batch.update(doc(db, `stores/${uid}/items/${id}`), {
            stock: increment(delta),
            updatedAt: serverTimestamp()
          });
        }
      }

      const reportUpdate = {
        date: oldSale.date,
        revenue: increment(round2(calc.grandTotal - oldTotal)),
        unitsSold: increment(round2(unitsCount - oldUnits)),
        totalDiscount: increment(round2(calc.totalDiscount - oldDisc)),
        profit: increment(round2(calc.totalProfit - oldProfit)),
        cash: increment(round2(newSplit.cash - oldSplit.cash)),
        upi: increment(round2(newSplit.upi - oldSplit.upi)),
        card: increment(round2(newSplit.card - oldSplit.card)),
        udhaar: increment(round2(newSplit.udhaar - oldSplit.udhaar))
      };
      batch.set(doc(db, `stores/${uid}/dailyReports/${oldSale.date}`), reportUpdate, { merge: true });

      await batch.commit();
      finalSaleObj = { id: oldSale.id, ...updatedPayload };
      state.editingSale = null;
      state.editingRefreshedPrices = false;
      updateEditingBannerUI();
      showToast(t("toastBillUpdated"));
    } else {
      // --- NEW BILL (SUPPORTS PARTIAL ADVANCE PAYMENT ON UDHAAR!) ---
      const saleRef = doc(collection(db, `stores/${uid}/sales`));
      const isSeq = state.invoiceConfig.invoiceNoMode === "sequential";

      const isPartialNew = mode === "Udhaar" && effectiveAdvance > 0.005;
      const initPaid = isPartialNew ? effectiveAdvance : (mode === "Udhaar" ? 0 : calc.grandTotal);
      const initDue = isPartialNew ? round2(calc.grandTotal - effectiveAdvance) : (mode === "Udhaar" ? calc.grandTotal : 0);
      const initPartials = isPartialNew
        ? [{ amount: effectiveAdvance, mode: advanceMode, date: today, atMs: now.getTime() }]
        : [];

      const basePayload = {
        date: today,
        displayTime: now.toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }),
        createdAtMs: now.getTime(),
        timestamp: serverTimestamp(),
        customerName: custName,
        customerPhone: custPhone,
        items: saleItems,
        subtotal: calc.markedSubtotal,
        itemDiscountTotal: calc.itemDiscountTotal,
        billDiscountType: calc.billDiscountType,
        billDiscountVal: cappedBillDiscountVal,
        billDiscountAmount: calc.billDiscountAmount,
        overrideItemDiscounts: calc.overrideItemDiscounts,
        totalDiscount: calc.totalDiscount,
        total: calc.grandTotal,
        totalCost: calc.totalCost,
        totalProfit: calc.totalProfit,
        paymentMode: mode,
        paidAmount: initPaid,
        dueAmount: initDue,
        partialPayments: initPartials
      };

      const dailyReportInc = {
        date: today,
        revenue: increment(calc.grandTotal),
        orders: increment(1),
        unitsSold: increment(unitsCount),
        totalDiscount: increment(calc.totalDiscount),
        profit: increment(calc.totalProfit)
      };
      if (isPartialNew) {
        dailyReportInc[advanceMode.toLowerCase()] = increment(effectiveAdvance);
        dailyReportInc.udhaar = increment(initDue);
      } else {
        dailyReportInc[modeKey] = increment(calc.grandTotal);
      }

      if (isSeq) {
        const invCfgRef = doc(db, `stores/${uid}/meta/invoiceConfig`);
        let allocatedNo = "";
        try {
          await runTransaction(db, async (tx) => {
            const cfgSnap = await tx.get(invCfgRef);
            const serverCfg = cfgSnap.exists() ? { ...cfgWithRealName, ...cfgSnap.data(), shopName: cfgWithRealName.shopName } : cfgWithRealName;
            const serverNext = Math.max(1, Math.floor(Number(serverCfg.nextInvoiceNo || 1001)));
            allocatedNo = generateSmartInvoiceNo({ ...serverCfg, nextInvoiceNo: serverNext }, now);

            tx.set(saleRef, { invoiceNo: allocatedNo, ...basePayload });
            for (const line of saleItems) {
              if (line.isMisc) continue;
              tx.update(doc(db, `stores/${uid}/items/${line.id}`), {
                stock: increment(-line.qty),
                updatedAt: serverTimestamp()
              });
            }
            tx.set(doc(db, `stores/${uid}/dailyReports/${today}`), dailyReportInc, { merge: true });
            tx.set(invCfgRef, { nextInvoiceNo: serverNext + 1 }, { merge: true });
          });
        } catch (txErr) {
          if (isOfflineTxError(txErr)) {
            showToast(t("toastSeqOfflineError"), true);
            btn.disabled = Object.keys(state.cart).length === 0;
            return;
          }
          throw txErr;
        }
        finalSaleObj = { id: saleRef.id, invoiceNo: allocatedNo, ...basePayload };
      } else {
        const invoiceNo = generateSmartInvoiceNo(cfgWithRealName, now);
        const salePayload = { invoiceNo, ...basePayload };
        const batch = writeBatch(db);
        batch.set(saleRef, salePayload);

        for (const line of saleItems) {
          if (line.isMisc) continue;
          batch.update(doc(db, `stores/${uid}/items/${line.id}`), {
            stock: increment(-line.qty),
            updatedAt: serverTimestamp()
          });
        }
        batch.set(doc(db, `stores/${uid}/dailyReports/${today}`), dailyReportInc, { merge: true });
        await batch.commit();
        finalSaleObj = { id: saleRef.id, ...salePayload };
      }
      showToast(t("toastSaleDone"));
    }

    // Reset cart & inputs
    state.cart = {};
    state.billDiscount = { type: "percent", val: 0, overrideItemDiscounts: true };
    state.paymentMode = "Cash";
    state.posPartialAmount = 0;
    state.posPartialMode = "Cash";
    const partInp = document.getElementById("pos-partial-amt");
    if (partInp) partInp.value = "";
    document.getElementById("pos-cust-name").value = "";
    document.getElementById("pos-cust-phone").value = "";
    syncPosPaymentPills();
    closeMobileCart();
    renderCart();
    renderPosCatalog();

    // Update Home KPIs & Bills Log in memory (0 extra Firestore reads!)
    applySaleUpsertInMemory(finalSaleObj);
    checkCsvBackupNudge();
    openInvoiceModal(finalSaleObj, cfgWithRealName, false);
  } catch (err) {
    console.error("Checkout/Update failed:", err);
    showToast(err.message || t("toastActionError"), true);
    btn.disabled = Object.keys(state.cart).length === 0;
  }
}

async function voidSale(saleId, btnEl) {
  if (!confirm(t("confirmVoid"))) return;
  const localSale = findSaleByIdAnywhere(saleId);
  if (!localSale || !state.user) return;

  if (btnEl) btnEl.disabled = true;

  try {
    const uid = state.user.uid;
    const saleRef = doc(db, `stores/${uid}/sales/${saleId}`);

    await runTransaction(db, async (tx) => {
      const snap = await tx.get(saleRef);
      if (!snap.exists()) throw new Error("ALREADY_VOIDED");
      const sale = snap.data();

      const stockToRestore = {};
      let unitsCount = 0;
      for (const line of sale.items || []) {
        const q = round2(line.qty || 0);
        unitsCount = round2(unitsCount + q);
        if (line.isMisc || String(line.id || "").startsWith("misc_") || q <= 0) continue;
        stockToRestore[line.id] = round2((stockToRestore[line.id] || 0) + q);
      }

      const existingItemRefs = [];
      for (const [id, qty] of Object.entries(stockToRestore)) {
        const iRef = doc(db, `stores/${uid}/items/${id}`);
        const iSnap = await tx.get(iRef);
        if (iSnap.exists()) existingItemRefs.push({ ref: iRef, qty });
      }

      tx.delete(saleRef);
      for (const { ref, qty } of existingItemRefs) {
        tx.update(ref, { stock: increment(qty), updatedAt: serverTimestamp() });
      }

      const totalVal = safeMoney(sale.total);
      const discVal = safeMoney(sale.totalDiscount);
      const profVal = round2(sale.totalProfit || 0);
      const reportDelta = {
        date: sale.date,
        revenue: increment(-totalVal),
        orders: increment(-1),
        unitsSold: increment(-unitsCount),
        totalDiscount: increment(-discVal),
        profit: increment(-profVal)
      };

      const partials = Array.isArray(sale.partialPayments) ? sale.partialPayments : [];
      if (partials.length > 0) {
        const split = { cash: 0, upi: 0, card: 0 };
        let paidSum = 0;
        for (const pp of partials) {
          const mk = ["cash", "upi", "card"].includes(String(pp.mode || "").toLowerCase()) ? String(pp.mode).toLowerCase() : "cash";
          split[mk] = round2(split[mk] + safeMoney(pp.amount));
          paidSum = round2(paidSum + safeMoney(pp.amount));
        }
        const remDue = round2(Math.max(0, totalVal - paidSum));
        if (split.cash > 0) reportDelta.cash = increment(-split.cash);
        if (split.upi > 0) reportDelta.upi = increment(-split.upi);
        if (split.card > 0) reportDelta.card = increment(-split.card);
        if (remDue > 0) reportDelta.udhaar = increment(-remDue);
      } else {
        const modeKey = normalizePayMode(sale.paymentMode).toLowerCase();
        reportDelta[modeKey] = increment(-totalVal);
      }

      tx.set(doc(db, `stores/${uid}/dailyReports/${sale.date}`), reportDelta, { merge: true });
    });

    if (state.editingSale && state.editingSale.id === saleId) {
      cancelEditingSale();
    }
    showToast(t("toastSaleVoided"));
    applySaleRemoveInMemory(saleId);
    state.khataSales = state.khataSales.filter((x) => x.id !== saleId);
  } catch (err) {
    console.error("Void sale failed:", err);
    if (err?.message === "ALREADY_VOIDED") {
      if (state.editingSale && state.editingSale.id === saleId) cancelEditingSale();
      showToast(t("toastAlreadyVoided"));
      applySaleRemoveInMemory(saleId);
    } else if (isOfflineTxError(err)) {
      showToast(t("toastOfflineTxError"), true);
      if (btnEl) btnEl.disabled = false;
    } else {
      showToast(err.message || t("toastActionError"), true);
      if (btnEl) btnEl.disabled = false;
    }
  }
}

// ---------- RENDER: MANAGE (ITEMS & GROUPS) ----------
function renderManageItems() {
  const clearInvBtn = document.getElementById("clear-all-inventory-btn");
  if (clearInvBtn) clearInvBtn.disabled = state.items.length === 0;
  const grid = document.getElementById("manage-items-grid");
  const q = state.manageSearch.trim().toLowerCase();
  const list = q
    ? state.items.filter((it) =>
        `${it.name} ${it.sku || ""} ${it.group} ${it.subgroup} ${it.sizeTag || ""}`.toLowerCase().includes(q)
      )
    : state.items;

  if (!list.length) {
    grid.innerHTML = `<div class="panel-card" style="grid-column:1/-1;text-align:center;color:var(--md-on-surface-variant);">${esc(t("noItemsYet"))}</div>`;
    return;
  }

  grid.innerHTML = list
    .map((it) => {
      const discTag = formatAutoDiscTag(it);
      const minPrice = round2(it.minPrice || 0);
      const costPrice = round2(it.costPrice || 0);
      return `
      <div class="item-card">
        <div>
          <div class="item-name">${esc(it.name)}</div>
          <div class="item-tags">
            ${it.group ? `<span class="mini-tag">${esc(it.group)}</span>` : ""}
            ${it.subgroup ? `<span class="mini-tag">${esc(it.subgroup)}</span>` : ""}
            ${it.sizeTag ? `<span class="mini-tag">${esc(it.sizeTag)}</span>` : ""}
            ${it.sku ? `<span class="mini-tag sku-tag">#${esc(it.sku)}</span>` : ""}
            ${costPrice > 0 ? `<span class="mini-tag">${esc(t("costPriceBadge"))} ₹${costPrice}</span>` : ""}
            ${minPrice > 0 ? `<span class="mini-tag min-tag">${esc(t("minPriceBadge"))} ₹${minPrice}</span>` : ""}
            ${discTag ? `<span class="mini-tag disc-tag">${esc(discTag)}</span>` : ""}
          </div>
        </div>
        <div class="item-foot">
          <div class="item-price">₹${safeMoney(it.price).toFixed(2)}</div>
          <div style="display:flex;align-items:center;gap:6px;">
            ${stockBadgeHTML(it)}
            <button type="button" class="icon-btn edit-item-trigger" data-id="${esc(it.id)}" style="width:34px;height:34px;">
              <span class="material-symbols-rounded" style="font-size:18px;">edit</span>
            </button>
          </div>
        </div>
      </div>`;
    })
    .join("");

  grid.querySelectorAll(".edit-item-trigger").forEach((btn) => {
    btn.addEventListener("click", () => openItemModal(btn.dataset.id));
  });
}

function getOrphanedItems() {
  const validGroups = new Set(Object.keys(state.taxonomy.groups || {}));
  return state.items.filter((it) => it.group && !validGroups.has(it.group));
}

function renderGroupsManager() {
  const container = document.getElementById("groups-accordion");
  const groups = state.taxonomy.groups || {};
  const keys = Object.keys(groups);

  // Detect any leftover orphaned items from previously deleted groups
  const orphans = getOrphanedItems();
  const orphanBanner = document.getElementById("orphan-items-banner");
  if (orphanBanner) {
    if (orphans.length > 0) {
      const orphanGroupNames = Array.from(new Set(orphans.map((o) => o.group)));
      document.getElementById("orphan-items-text").textContent =
        `${t("orphanItemsBanner")}: ${orphans.length} ${t("itemsWord")} (${orphanGroupNames.join(", ")})`;
      orphanBanner.classList.remove("hidden");
    } else {
      orphanBanner.classList.add("hidden");
    }
  }

  container.innerHTML = keys
    .map((g) => {
      const itemCount = state.items.filter((it) => it.group === g).length;
      return `
      <div class="group-block">
        <div class="group-header">
          <span>${esc(g)} <span class="mini-tag" style="margin-left:4px;">${itemCount} ${esc(t("itemsWord"))}</span></span>
          <button type="button" class="btn btn-danger btn-sm del-group-btn" data-g="${esc(g)}">
            <span class="material-symbols-rounded" style="font-size:16px;">delete</span>
          </button>
        </div>
        <div class="sub-chips">
          ${(groups[g] || [])
            .map(
              (s) => `
              <span class="sub-chip">${esc(s)}
                <button type="button" class="del-sub-btn" data-g="${esc(g)}" data-s="${esc(s)}">×</button>
              </span>`
            )
            .join("")}
        </div>
        <div style="display:flex;gap:8px;">
          <input type="text" class="sub-input" placeholder="${esc(t("newSubgroupPlaceholder"))}" style="padding:8px 12px;font-size:0.86rem;" />
          <button type="button" class="btn btn-tonal btn-sm add-sub-btn" data-g="${esc(g)}">+</button>
        </div>
      </div>`;
    })
    .join("");

  container.querySelectorAll(".del-group-btn").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const targetGroup = btn.dataset.g;
      const currentKeys = Object.keys(state.taxonomy.groups || {});
      if (currentKeys.length <= 1) {
        showToast(t("toastKeepOneGroup"), true);
        return;
      }
      const linkedItems = state.items.filter((it) => it.group === targetGroup);
      if (linkedItems.length > 0) {
        openDeleteGroupModal(targetGroup, linkedItems.length);
        return;
      }
      if (!confirm(t("confirmDeleteGroup"))) return;
      try {
        const updated = { ...state.taxonomy.groups };
        delete updated[targetGroup];
        await saveTaxonomy(updated);
      } catch (err) {
        showToast(err.message || t("toastActionError"), true);
      }
    });
  });

  container.querySelectorAll(".del-sub-btn").forEach((btn) => {
    btn.addEventListener("click", async () => {
      try {
        const updated = structuredClone(state.taxonomy.groups);
        updated[btn.dataset.g] = (updated[btn.dataset.g] || []).filter((x) => x !== btn.dataset.s);
        await saveTaxonomy(updated);
      } catch (err) {
        showToast(err.message || t("toastActionError"), true);
      }
    });
  });

  container.querySelectorAll(".add-sub-btn").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const g = btn.dataset.g;
      const input = btn.previousElementSibling;
      const val = input ? input.value.trim() : "";
      if (!val) return;
      try {
        const updated = structuredClone(state.taxonomy.groups);
        updated[g] = Array.from(new Set([...(updated[g] || []), val]));
        input.value = "";
        await saveTaxonomy(updated);
        showToast(t("toastSubgroupAdded"));
      } catch (err) {
        showToast(err.message || t("toastActionError"), true);
      }
    });
  });
}

function openDeleteGroupModal(groupName, itemCount) {
  state.pendingDeleteGroup = groupName;
  const remaining = Object.keys(state.taxonomy.groups || {}).filter((k) => k !== groupName);
  document.getElementById("del-group-summary").textContent = `"${groupName}" — ${itemCount} ${t("itemsWord")}`;
  const sel = document.getElementById("del-group-target-select");
  sel.innerHTML = remaining.map((g) => `<option value="${esc(g)}">${esc(g)}</option>`).join("");
  document.getElementById("del-group-target-wrap").classList.toggle("hidden", remaining.length === 0);
  document.getElementById("del-group-move-items-btn").classList.toggle("hidden", remaining.length === 0);
  document.getElementById("delete-group-modal").classList.remove("hidden");
}

async function deleteCollectionDocsChunked(docRefs) {
  const CHUNK = 450;
  for (let i = 0; i < docRefs.length; i += CHUNK) {
    const batch = writeBatch(db);
    for (const ref of docRefs.slice(i, i + CHUNK)) {
      batch.delete(ref);
    }
    await batch.commit();
  }
}

async function executeDeleteGroup(mode) {
  const groupName = state.pendingDeleteGroup;
  if (!groupName || !state.user) return;
  const uid = state.user.uid;
  const btnDel = document.getElementById("del-group-and-items-btn");
  const btnMove = document.getElementById("del-group-move-items-btn");
  btnDel.disabled = true;
  btnMove.disabled = true;

  try {
    const linked = state.items.filter((it) => it.group === groupName);
    if (mode === "delete_items") {
      const refs = linked.map((it) => doc(db, `stores/${uid}/items/${it.id}`));
      await deleteCollectionDocsChunked(refs);
      linked.forEach((it) => delete state.cart[it.id]);
    } else if (mode === "move_items") {
      const targetGroup = document.getElementById("del-group-target-select").value;
      if (!targetGroup) return;
      const CHUNK = 450;
      for (let i = 0; i < linked.length; i += CHUNK) {
        const batch = writeBatch(db);
        for (const it of linked.slice(i, i + CHUNK)) {
          batch.update(doc(db, `stores/${uid}/items/${it.id}`), {
            group: targetGroup,
            subgroup: "",
            updatedAt: serverTimestamp()
          });
        }
        await batch.commit();
      }
    }

    const updatedGroups = { ...state.taxonomy.groups };
    delete updatedGroups[groupName];
    await saveTaxonomy(updatedGroups);

    state.pendingDeleteGroup = null;
    document.getElementById("delete-group-modal").classList.add("hidden");
    showToast(mode === "delete_items" ? t("toastGroupAndItemsDeleted") : t("toastGroupMovedDeleted"));
  } catch (err) {
    console.error("Delete group error:", err);
    showToast(err.message || t("toastActionError"), true);
  } finally {
    btnDel.disabled = false;
    btnMove.disabled = false;
  }
}

async function deleteAllOrphanedItems() {
  if (!state.user) return;
  const orphans = getOrphanedItems();
  if (!orphans.length) return;
  try {
    const uid = state.user.uid;
    await deleteCollectionDocsChunked(orphans.map((it) => doc(db, `stores/${uid}/items/${it.id}`)));
    orphans.forEach((it) => delete state.cart[it.id]);
    showToast(t("toastOrphanCleaned"));
  } catch (err) {
    showToast(err.message || t("toastActionError"), true);
  }
}

async function restoreOrphanedGroups() {
  if (!state.user) return;
  const orphans = getOrphanedItems();
  if (!orphans.length) return;
  try {
    const updated = structuredClone(state.taxonomy.groups || {});
    for (const it of orphans) {
      if (!updated[it.group]) updated[it.group] = [];
      if (it.subgroup && !updated[it.group].includes(it.subgroup)) {
        updated[it.group].push(it.subgroup);
      }
    }
    await saveTaxonomy(updated);
    showToast(t("toastOrphanRestored"));
  } catch (err) {
    showToast(err.message || t("toastActionError"), true);
  }
}

// ---------- DANGER ZONE: CLEAR ALL INVENTORY & FULL STORE RESET ----------
function openDangerConfirmModal(actionType) {
  state.dangerAction = actionType;
  const isReset = actionType === "reset_store";
  const phrase = isReset ? "RESET STORE" : "DELETE INVENTORY";

  document.getElementById("danger-modal-title").textContent = isReset ? t("resetStoreWarnTitle") : t("clearInvWarnTitle");
  document.getElementById("danger-modal-body").textContent = isReset ? t("resetStoreWarnBody") : t("clearInvWarnBody");
  document.getElementById("danger-modal-stats").textContent = isReset
    ? `${state.items.length} ${t("itemsWord")} + ${t("allBillsReportsWord")}`
    : `${state.items.length} ${t("itemsWord")}`;
  document.getElementById("danger-phrase-display").textContent = phrase;

  const inp = document.getElementById("danger-confirm-input");
  inp.value = "";
  inp.placeholder = phrase;
  document.getElementById("danger-execute-btn").disabled = true;
  document.getElementById("danger-confirm-modal").classList.remove("hidden");
  setTimeout(() => inp.focus(), 60);
}

async function executeDangerAction() {
  if (!state.user || !state.dangerAction) return;
  const isReset = state.dangerAction === "reset_store";
  const expected = isReset ? "RESET STORE" : "DELETE INVENTORY";
  const typed = document.getElementById("danger-confirm-input").value.trim().toUpperCase();
  if (typed !== expected) return;

  const btn = document.getElementById("danger-execute-btn");
  btn.disabled = true;
  btn.textContent = t("pleaseWait");

  try {
    const uid = state.user.uid;
    if (isReset) {
      const [itemsSnap, salesSnap, reportsSnap] = await Promise.all([
        getDocs(collection(db, `stores/${uid}/items`)),
        getDocs(collection(db, `stores/${uid}/sales`)),
        getDocs(collection(db, `stores/${uid}/dailyReports`))
      ]);
      const allRefs = [
        ...itemsSnap.docs.map((d) => d.ref),
        ...salesSnap.docs.map((d) => d.ref),
        ...reportsSnap.docs.map((d) => d.ref)
      ];
      await deleteCollectionDocsChunked(allRefs);

      let resetGroups = getPreset(state.profile?.shopType).groups;
      if (state.profile?.moduleId) {
        const modRestore = await fetchOnlineModuleByTypeId(`mod:${state.profile.moduleId}`);
        if (modRestore?.groups && Object.keys(modRestore.groups).length) {
          resetGroups = modRestore.groups;
        }
      }
      const resetBatch = writeBatch(db);
      resetBatch.set(doc(db, `stores/${uid}/meta/taxonomy`), { groups: resetGroups });
      resetBatch.set(doc(db, `stores/${uid}/meta/invoiceConfig`), { nextInvoiceNo: 1001 }, { merge: true });
      await resetBatch.commit();

      state.cart = {};
      state.editingSale = null;
      state.editingRefreshedPrices = false;
      state.periodSalesCache = {};
      state.khataSales = [];
      state.billDiscount = { type: "percent", val: 0, overrideItemDiscounts: true };
      updateEditingBannerUI();
      await loadReportData(true);
      showToast(t("toastStoreResetDone"));
    } else {
      const itemsSnap = await getDocs(collection(db, `stores/${uid}/items`));
      await deleteCollectionDocsChunked(itemsSnap.docs.map((d) => d.ref));
      state.cart = {};
      state.editingSale = null;
      updateEditingBannerUI();
      showToast(t("toastInventoryCleared"));
    }

    state.dangerAction = null;
    document.getElementById("danger-confirm-modal").classList.add("hidden");
  } catch (err) {
    console.error("Danger action failed:", err);
    showToast(err.message || t("toastActionError"), true);
  } finally {
    btn.textContent = t("confirmDangerBtn");
    btn.disabled = true;
  }
}

async function saveTaxonomy(groupsObj) {
  await setDoc(doc(db, `stores/${state.user.uid}/meta/taxonomy`), { groups: groupsObj });
}

// ---------- SHOP-TYPE MODULES (.JSON IMPORT / EXPORT / ONLINE CATALOG) ----------
function validateShopModule(obj) {
  if (!obj || typeof obj !== "object") return null;
  if (!obj.groups || typeof obj.groups !== "object" || !Object.keys(obj.groups).length) return null;

  const cleanGroups = {};
  for (const [g, subs] of Object.entries(obj.groups)) {
    const gName = String(g || "").trim();
    if (!gName) continue;
    cleanGroups[gName] = Array.isArray(subs)
      ? Array.from(new Set(subs.map((x) => String(x || "").trim()).filter(Boolean)))
      : [];
  }
  if (!Object.keys(cleanGroups).length) return null;

  const defaultGroup = Object.keys(cleanGroups)[0];
  const cleanItems = Array.isArray(obj.items)
    ? obj.items
        .filter((it) => it && String(it.name || "").trim())
        .map((it) => {
          const grp = String(it.group || defaultGroup).trim() || defaultGroup;
          const sub = String(it.subgroup || "").trim();
          // Auto-register any item group/subgroup not listed in mod.groups
          if (!cleanGroups[grp]) cleanGroups[grp] = [];
          if (sub && !cleanGroups[grp].includes(sub)) cleanGroups[grp].push(sub);
          return {
            name: String(it.name).trim(),
            sku: String(it.sku || "").trim(),
            group: grp,
            subgroup: sub,
            price: safeMoney(it.price),
            costPrice: safeMoney(it.costPrice || 0),
            minPrice: safeMoney(it.minPrice || 0),
            autoDiscountType: ["percent", "amount"].includes(it.autoDiscountType) ? it.autoDiscountType : "none",
            autoDiscountVal:
              it.autoDiscountType === "percent"
                ? Math.min(100, safeMoney(it.autoDiscountVal || 0))
                : safeMoney(it.autoDiscountVal || 0),
            unit: String(it.unit || "pcs").trim() || "pcs",
            sizeTag: String(it.sizeTag || "").trim(),
            stock: 0,
            minStock: safeMoney(it.minStock ?? 5)
          };
        })
    : [];

  return {
    format: "sarthipos-module-v1",
    id: String(obj.id || "custom-module"),
    icon: String(obj.icon || "category"),
    name: typeof obj.name === "object" ? obj.name : { en: String(obj.name || "Shop Module"), hi: String(obj.name || "शॉप मॉड्यूल") },
    units: Array.isArray(obj.units) && obj.units.length ? obj.units.map((u) => String(u).trim()).filter(Boolean) : ["pcs", "pkt", "box"],
    hasSizeTag: Boolean(obj.hasSizeTag),
    sizeOptions: Array.isArray(obj.sizeOptions) ? obj.sizeOptions : [],
    groups: cleanGroups,
    items: cleanItems
  };
}

function renderStagedModulePreview() {
  const mod = state.stagedModule;
  const box = document.getElementById("module-preview-box");
  if (!mod) {
    box?.classList.add("hidden");
    return;
  }
  const lang = getLang();
  const groupCount = Object.keys(mod.groups).length;
  const subCount = Object.values(mod.groups).reduce((a, b) => a + b.length, 0);
  document.getElementById("module-preview-name").textContent = `${t("modulePreviewTitle")}: ${mod.name[lang] || mod.name.en}`;
  document.getElementById("module-preview-stats").textContent = `${groupCount} ${t("groupsWord")} • ${subCount} ${t("subgroupsWord")} • ${mod.items.length} ${t("itemsWord")}`;
  document.getElementById("module-import-replace-btn").classList.toggle("hidden", state.items.length > 0);
  box.classList.remove("hidden");
}

function stageModuleForPreview(rawObj) {
  const mod = validateShopModule(rawObj);
  if (!mod) {
    showToast(t("toastModuleInvalid"), true);
    return;
  }
  state.stagedModule = mod;
  renderStagedModulePreview();
}

async function applyStagedModule(mode) {
  const mod = state.stagedModule;
  if (!mod || !state.user || state.isImportingModule) return;
  state.isImportingModule = true;
  const uid = state.user.uid;
  const mergeBtn = document.getElementById("module-import-merge-btn");
  const replaceBtn = document.getElementById("module-import-replace-btn");
  mergeBtn.disabled = true;
  replaceBtn.disabled = true;

  try {
    const isReplace = mode === "replace" && state.items.length === 0;
    const nextGroups = isReplace ? {} : structuredClone(state.taxonomy.groups || {});
    for (const [g, subs] of Object.entries(mod.groups)) {
      nextGroups[g] = Array.from(new Set([...(nextGroups[g] || []), ...subs]));
    }

    const mergedUnits = Array.from(new Set([...(state.profile?.units || []), ...mod.units]));
    const metaBatch = writeBatch(db);
    metaBatch.set(doc(db, `stores/${uid}/meta/taxonomy`), { groups: nextGroups });
    metaBatch.set(
      doc(db, `stores/${uid}/meta/profile`),
      {
        units: mergedUnits,
        hasSizeTag: Boolean(state.profile?.hasSizeTag || mod.hasSizeTag),
        sizeOptions: mod.sizeOptions.length ? mod.sizeOptions : (state.profile?.sizeOptions || []),
        customIcon: isReplace ? mod.icon : (state.profile?.customIcon || "")
      },
      { merge: true }
    );
    if (isReplace) {
      metaBatch.set(doc(db, `stores/${uid}`), { customIcon: mod.icon, updatedAt: serverTimestamp() }, { merge: true });
    }
    await metaBatch.commit();

    // Deduplicate by name + sizeTag so readymade clothes size variants are preserved
    const makeKey = (name, sizeTag) => `${String(name || "").trim().toLowerCase()}|${String(sizeTag || "").trim().toLowerCase()}`;
    const freshItemsSnap = await getDocs(collection(db, `stores/${uid}/items`));
    const existingKeys = new Set(freshItemsSnap.docs.map((d) => makeKey(d.data().name, d.data().sizeTag)));
    const newItems = mod.items.filter((it) => {
      const k = makeKey(it.name, it.sizeTag);
      if (existingKeys.has(k)) return false;
      existingKeys.add(k);
      return true;
    });

    // Chunk item writes into sequential batches of 450 (no 420-item cutoff!)
    const itemsCol = collection(db, `stores/${uid}/items`);
    const CHUNK_SIZE = 450;
    for (let i = 0; i < newItems.length; i += CHUNK_SIZE) {
      const chunk = newItems.slice(i, i + CHUNK_SIZE);
      const itemBatch = writeBatch(db);
      for (const it of chunk) {
        itemBatch.set(doc(itemsCol), { ...it, updatedAt: serverTimestamp() });
      }
      await itemBatch.commit();
    }

    state.stagedModule = null;
    document.getElementById("module-preview-box").classList.add("hidden");
    showToast(t("toastModuleImported"));
  } catch (err) {
    console.error("Module import error:", err);
    showToast(err.message || t("toastActionError"), true);
  } finally {
    state.isImportingModule = false;
    mergeBtn.disabled = false;
    replaceBtn.disabled = false;
  }
}

function exportStoreModuleJSON(shopName, profile, taxonomy, items) {
  const cleanName = shopName || profile?.shopName || "SarthiPOS Store";
  const preset = getPreset(profile?.shopType);
  const mod = {
    format: "sarthipos-module-v1",
    id: cleanName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "custom-shop",
    icon: profile?.customIcon || preset.icon || "storefront",
    name: { en: cleanName, hi: cleanName },
    desc: { en: `Exported from ${cleanName}`, hi: `${cleanName} से एक्सपोर्ट किया गया मॉड्यूल` },
    units: profile?.units?.length ? profile.units : preset.units,
    hasSizeTag: Boolean(profile?.hasSizeTag || preset.hasSizeTag),
    sizeOptions: profile?.sizeOptions?.length ? profile.sizeOptions : preset.sizeOptions,
    groups: taxonomy?.groups && Object.keys(taxonomy.groups).length ? taxonomy.groups : { General: ["Regular Items"] },
    items: (items || []).map((it) => ({
      name: it.name,
      sku: String(it.sku || "").trim(),
      group: it.group,
      subgroup: it.subgroup || "",
      price: safeMoney(it.price),
      costPrice: safeMoney(it.costPrice || 0),
      minPrice: safeMoney(it.minPrice || 0),
      autoDiscountType: it.autoDiscountType || "none",
      autoDiscountVal: safeMoney(it.autoDiscountVal || 0),
      unit: it.unit || "pcs",
      sizeTag: it.sizeTag || "",
      stock: 0,
      minStock: safeMoney(it.minStock ?? 5)
    }))
  };

  const blob = new Blob([JSON.stringify(mod, null, 2)], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = buildStampedFilename(cleanName, "ShopModule", "json");
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
  showToast(t("toastModuleExported"));
}

function exportCurrentStoreAsModule() {
  exportStoreModuleJSON(getActiveShopName(), state.profile, state.taxonomy, state.items);
}

async function loadOnlineModulesCatalog() {
  const wrap = document.getElementById("online-modules-wrap");
  const listEl = document.getElementById("online-modules-list");
  if (!wrap || !listEl) return;

  try {
    const res = await fetch("./modules/index.json", { cache: "no-cache" });
    if (!res.ok) return;
    const data = await res.json();
    const mods = Array.isArray(data?.modules) ? data.modules : [];
    state.onlineModules = mods;
    renderShopPresetPicker();
    renderGooglePresetPicker();
    if (state.user) renderSettingsPresetPicker();
    if (!mods.length) return;

    const lang = getLang();
    wrap.classList.remove("hidden");
    listEl.innerHTML = mods
      .map(
        (m) => `
        <div class="online-module-row">
          <div style="display:flex;align-items:center;gap:10px;min-width:0;">
            <span class="material-symbols-rounded" style="color:var(--md-primary);">${esc(m.icon || "category")}</span>
            <div style="min-width:0;">
              <div style="font-weight:800;font-size:0.9rem;">${esc(m.name?.[lang] || m.name?.en || m.id)}</div>
              <div style="font-size:0.8rem;color:var(--md-on-surface-variant);">${esc(m.desc?.[lang] || m.desc?.en || "")}</div>
            </div>
          </div>
          <button type="button" class="btn btn-tonal btn-sm fetch-online-mod-btn" data-file="${esc(m.file)}">${esc(t("installModuleBtn"))}</button>
        </div>`
      )
      .join("");

    listEl.querySelectorAll(".fetch-online-mod-btn").forEach((btn) => {
      btn.addEventListener("click", async () => {
        btn.disabled = true;
        try {
          const r = await fetch(`./modules/${btn.dataset.file}`, { cache: "no-cache" });
          if (!r.ok) throw new Error("Module fetch failed");
          const jsonObj = await r.json();
          stageModuleForPreview(jsonObj);
        } catch {
          showToast(t("toastModuleInvalid"), true);
        } finally {
          btn.disabled = false;
        }
      });
    });
  } catch {
    // /modules/ folder optional; stay silently hidden if absent
  }
}

// ---------- CAMERA BARCODE SCANNER (Native BarcodeDetector + USB/HID Fallback) ----------
function stopBarcodeScanner() {
  state.scanner.active = false;
  if (state.scanner.rafId) {
    cancelAnimationFrame(state.scanner.rafId);
    state.scanner.rafId = null;
  }
  if (state.scanner.stream) {
    state.scanner.stream.getTracks().forEach((tr) => tr.stop());
    state.scanner.stream = null;
  }
  const vid = document.getElementById("scanner-video");
  if (vid) vid.srcObject = null;
  document.getElementById("scanner-modal")?.classList.add("hidden");
}

function handleScannedBarcode(code, targetMode) {
  const clean = String(code || "").trim();
  if (!clean) return;
  stopBarcodeScanner();

  if (targetMode === "item_sku") {
    const skuInp = document.getElementById("item-sku");
    if (skuInp) {
      skuInp.value = clean;
      skuInp.focus();
    }
    return;
  }

  // POS mode: look up item by exact SKU/barcode
  const match = state.items.find((it) => String(it.sku || "").trim().toLowerCase() === clean.toLowerCase());
  if (match) {
    addToCart(match.id, 1);
    showToast(`${t("toastBarcodeAdded")} ${match.name}`);
  } else {
    showToast(`${t("toastBarcodeNotFound")} ${clean}`, true);
  }
}

async function openBarcodeScanner(targetMode = "pos") {
  if (!("BarcodeDetector" in window) || !navigator.mediaDevices?.getUserMedia) {
    showToast(t("scannerUnsupported"), true);
    return;
  }

  state.scanner.targetMode = targetMode;
  const modal = document.getElementById("scanner-modal");
  const vid = document.getElementById("scanner-video");
  modal.classList.remove("hidden");

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: "environment" } },
      audio: false
    });
    state.scanner.stream = stream;
    state.scanner.active = true;
    vid.srcObject = stream;
    await vid.play();

    const detector = new window.BarcodeDetector({
      formats: ["ean_13", "ean_8", "upc_a", "upc_e", "code_128", "code_39", "qr_code"]
    });

    const scanLoop = async () => {
      if (!state.scanner.active) return;
      try {
        if (vid.readyState >= 2) {
          const codes = await detector.detect(vid);
          if (codes && codes.length > 0 && codes[0].rawValue) {
            handleScannedBarcode(codes[0].rawValue, targetMode);
            return;
          }
        }
      } catch {
        // Ignore transient decode frame errors
      }
      state.scanner.rafId = requestAnimationFrame(scanLoop);
    };
    state.scanner.rafId = requestAnimationFrame(scanLoop);
  } catch (err) {
    console.warn("Camera scanner error:", err);
    stopBarcodeScanner();
    showToast(t("scannerCamDenied"), true);
  }
}

// ---------- MODALS: ITEM & RESTOCK ----------
function updateItemModalPricingHint() {
  const mrp = safeMoney(document.getElementById("item-price").value);
  const costP = safeMoney(document.getElementById("item-cost-price").value);
  const minP = safeMoney(document.getElementById("item-min-price").value);
  const dType = document.getElementById("item-auto-disc-type").value;
  const dValWrap = document.getElementById("item-auto-disc-val-wrap");
  const dValInput = document.getElementById("item-auto-disc-val");
  const hintBox = document.getElementById("item-net-hint");

  dValWrap.style.opacity = dType === "none" ? "0.45" : "1";
  dValInput.disabled = dType === "none";

  let dVal = Math.max(0, round2(dValInput.value));
  if (dType === "percent") dVal = Math.min(100, dVal);

  let net = mrp;
  if (dType === "percent" && dVal > 0) net = round2(mrp - (mrp * dVal) / 100);
  else if (dType === "amount" && dVal > 0) net = round2(Math.max(0, mrp - dVal));

  const belowMin = minP > 0 && net < minP;
  const belowCost = costP > 0 && (net < costP || (minP > 0 && minP < costP));
  const showHint = mrp > 0 && ((dType !== "none" && dVal > 0) || belowMin || belowCost);

  if (!showHint) {
    hintBox.classList.add("hidden");
    return;
  }

  const warnParts = [];
  if (belowMin) warnParts.push(`⚠️ ${esc(t("minPriceWarnInline"))} (Min ₹${minP.toFixed(2)})`);
  if (belowCost) warnParts.push(`⚠️ ${esc(t("costPriceWarnInline"))} (Cost ₹${costP.toFixed(2)})`);

  hintBox.className = `inline-hint-box ${warnParts.length ? "warn" : ""}`;
  hintBox.innerHTML = `<span>${esc(t("autoNetPreview"))}: <strong>₹${net.toFixed(2)}</strong></span>${
    warnParts.length ? `<span>${warnParts.join(" • ")}</span>` : ""
  }`;
}

function populateItemDropdowns(selectedGroup = "", selectedSub = "", selectedUnit = "") {
  let groups = Object.keys(state.taxonomy.groups || {});
  if (!groups.length) groups = ["General"];
  if (selectedGroup && !groups.includes(selectedGroup)) {
    groups = [selectedGroup, ...groups];
  }
  const gSelect = document.getElementById("item-group");
  gSelect.innerHTML = groups.map((g) => `<option value="${esc(g)}">${esc(g)}</option>`).join("");
  if (selectedGroup) gSelect.value = selectedGroup;

  const updateSubs = () => {
    let subs = [...((state.taxonomy.groups && state.taxonomy.groups[gSelect.value]) || [])];
    if (selectedSub && gSelect.value === selectedGroup && !subs.includes(selectedSub)) {
      subs = [selectedSub, ...subs];
    }
    const sSelect = document.getElementById("item-subgroup");
    sSelect.innerHTML = subs.length
      ? subs.map((s) => `<option value="${esc(s)}">${esc(s)}</option>`).join("")
      : `<option value="">—</option>`;
    if (selectedSub && subs.includes(selectedSub)) sSelect.value = selectedSub;
  };
  gSelect.onchange = updateSubs;
  updateSubs();

  const preset = getPreset(state.profile?.shopType);
  const units = getAvailableUnits(selectedUnit);
  document.getElementById("item-unit").innerHTML = units
    .map((u) => `<option value="${esc(u)}">${esc(u)}</option>`)
    .join("");

  const sizeWrap = document.getElementById("item-size-wrap");
  if (state.profile?.hasSizeTag || preset.hasSizeTag) {
    sizeWrap.classList.remove("hidden");
    const opts = state.profile?.sizeOptions || preset.sizeOptions;
    document.getElementById("size-datalist").innerHTML = opts.map((o) => `<option value="${esc(o)}">`).join("");
  } else {
    sizeWrap.classList.add("hidden");
  }
}

function openItemModal(itemId = null) {
  const modal = document.getElementById("item-modal");
  const delBtn = document.getElementById("delete-item-btn");
  const titleEl = document.getElementById("item-modal-title");
  const existing = itemId ? state.items.find((x) => x.id === itemId) : null;

  populateItemDropdowns(existing?.group || "", existing?.subgroup || "", existing?.unit || "");
  document.getElementById("custom-unit-inline")?.classList.add("hidden");
  const newUnitInp = document.getElementById("new-unit-input");
  if (newUnitInp) newUnitInp.value = "";

  document.getElementById("item-edit-id").value = existing ? existing.id : "";
  document.getElementById("item-name").value = existing ? existing.name : "";
  document.getElementById("item-sku").value = existing ? (existing.sku || "") : "";
  document.getElementById("item-price").value = existing ? existing.price : "";
  document.getElementById("item-cost-price").value = existing && existing.costPrice ? existing.costPrice : "";
  document.getElementById("item-min-price").value = existing && existing.minPrice ? existing.minPrice : "";
  document.getElementById("item-auto-disc-type").value = existing?.autoDiscountType || "none";
  document.getElementById("item-auto-disc-val").value = existing?.autoDiscountVal ?? 0;
  document.getElementById("item-stock").value = existing ? existing.stock : "";
  document.getElementById("item-min-stock").value = existing ? existing.minStock ?? 5 : 5;
  document.getElementById("item-size-tag").value = existing ? existing.sizeTag || "" : "";
  if (existing?.unit) document.getElementById("item-unit").value = existing.unit;

  updateItemModalPricingHint();
  titleEl.textContent = existing ? t("editItemTitle") : t("addItemTitle");
  delBtn.classList.toggle("hidden", !existing);
  modal.classList.remove("hidden");
}

function openRestockModal(itemId) {
  const it = state.items.find((x) => x.id === itemId);
  if (!it) return;
  document.getElementById("restock-item-id").value = it.id;
  document.getElementById("restock-item-label").textContent = `${it.name} (${round2(it.stock)} ${it.unit || "pcs"})`;
  document.getElementById("restock-qty").value = 10;
  document.getElementById("restock-modal").classList.remove("hidden");
}

// ---------- SETTINGS: INVOICE FORM & LIVE PREVIEW ----------
function populateInvoiceForm() {
  const c = state.invoiceConfig;
  const tg = c.toggles || {};
  document.getElementById("inv-shop-name").value = getActiveShopName();
  document.getElementById("inv-tagline").value = c.tagline || "";
  document.getElementById("inv-address").value = c.address || "";
  document.getElementById("inv-phone").value = c.phone || "";
  document.getElementById("inv-gstin").value = c.gstin || "";
  document.getElementById("inv-upi").value = c.upiId || "";
  const invMode = c.invoiceNoMode || "smart";
  document.getElementById("inv-no-mode").value = invMode;
  document.getElementById("inv-prefix").value = (!c.prefix || (invMode === "smart" && c.prefix === "INV-")) ? "" : c.prefix;
  document.getElementById("inv-next-no").value = c.nextInvoiceNo || 1001;
  document.getElementById("inv-disc-presets").value = parseDiscountPresets(c.discountPresets).join(", ");
  document.getElementById("inv-paper-size").value = ["58mm", "80mm"].includes(c.paperSize) ? c.paperSize : "a5";
  document.getElementById("inv-footer").value = c.footerNote || "";

  document.getElementById("tg-tagline").checked = tg.tagline !== false;
  document.getElementById("tg-address").checked = tg.address !== false;
  document.getElementById("tg-phone").checked = tg.phone !== false;
  document.getElementById("tg-gstin").checked = Boolean(tg.gstin);
  document.getElementById("tg-upi").checked = tg.upiId !== false;
  document.getElementById("tg-customer").checked = tg.customer !== false;
  document.getElementById("tg-payment").checked = tg.payment !== false;
  document.getElementById("tg-discounts").checked = tg.discounts !== false;
  document.getElementById("tg-footer").checked = tg.footer !== false;
}

function readInvoiceForm() {
  const invNoMode = document.getElementById("inv-no-mode").value === "sequential" ? "sequential" : "smart";
  const rawPrefix = document.getElementById("inv-prefix").value.trim();
  return {
    shopName: document.getElementById("inv-shop-name").value.trim(),
    tagline: document.getElementById("inv-tagline").value.trim(),
    address: document.getElementById("inv-address").value.trim(),
    phone: document.getElementById("inv-phone").value.trim(),
    gstin: document.getElementById("inv-gstin").value.trim(),
    upiId: document.getElementById("inv-upi").value.trim(),
    invoiceNoMode: invNoMode,
    paperSize: ["58mm", "80mm"].includes(document.getElementById("inv-paper-size").value) ? document.getElementById("inv-paper-size").value : "a5",
    prefix: rawPrefix,
    nextInvoiceNo: Math.max(1, Math.floor(Number(document.getElementById("inv-next-no").value || 1001))),
    discountPresets: parseDiscountPresets(document.getElementById("inv-disc-presets").value),
    footerNote: document.getElementById("inv-footer").value.trim(),
    toggles: {
      tagline: document.getElementById("tg-tagline").checked,
      address: document.getElementById("tg-address").checked,
      phone: document.getElementById("tg-phone").checked,
      gstin: document.getElementById("tg-gstin").checked,
      upiId: document.getElementById("tg-upi").checked,
      customer: document.getElementById("tg-customer").checked,
      payment: document.getElementById("tg-payment").checked,
      discounts: document.getElementById("tg-discounts").checked,
      footer: document.getElementById("tg-footer").checked
    }
  };
}

function getSampleSale(cfg) {
  return {
    invoiceNo: generateSmartInvoiceNo(cfg, new Date()),
    displayTime: new Date().toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }),
    createdAtMs: Date.now(),
    customerName: t("sampleCustomer"),
    customerPhone: "9876543210",
    paymentMode: "UPI",
    items: [
      { name: t("sampleItemA"), qty: 2, unit: "pcs", mrp: 150, price: 150, lineMrp: 300, discountType: "percent", discountVal: 10, discountAmount: 30, lineTotal: 270 },
      { name: t("sampleItemB"), qty: 1, unit: "pkt", mrp: 100, price: 100, lineMrp: 100, discountType: "percent", discountVal: 0, discountAmount: 0, lineTotal: 100 }
    ],
    subtotal: 400,
    itemDiscountTotal: 30,
    billDiscountType: "percent",
    billDiscountVal: 0,
    billDiscountAmount: 0,
    overrideItemDiscounts: false,
    totalDiscount: 30,
    total: 370
  };
}

function renderLiveInvoicePreview() {
  const cfg = readInvoiceForm();
  const isSeq = cfg.invoiceNoMode === "sequential";
  const nextWrap = document.getElementById("inv-next-no-wrap");
  if (nextWrap) nextWrap.style.opacity = isSeq ? "1" : "0.45";
  const nextInp = document.getElementById("inv-next-no");
  if (nextInp) nextInp.disabled = !isSeq;
  const pill = document.getElementById("smart-inv-preview-pill");
  if (pill) pill.textContent = generateSmartInvoiceNo(cfg, new Date());
  document.getElementById("invoice-live-preview").innerHTML = buildInvoiceHTML(getSampleSale(cfg), cfg);
}

function setSettingsCardOpen(cardNum, isOpen) {
  const card = document.getElementById(`settings-card-${cardNum}`);
  if (!card) return;
  card.classList.toggle("is-open", isOpen);
  const header = card.querySelector(".collapsible-header");
  if (header) header.setAttribute("aria-expanded", String(isOpen));
}

function syncSettingsPairGridLayout() {
  const c1 = document.getElementById("settings-card-1")?.classList.contains("is-open");
  const c2 = document.getElementById("settings-card-2")?.classList.contains("is-open");
  document.getElementById("settings-pair-grid")?.classList.toggle("both-open", Boolean(c1 && c2));
}

function toggleSettingsCard(cardNum) {
  const numId = Number(cardNum);
  const target = document.getElementById(`settings-card-${numId}`);
  if (!target) return;
  const willOpen = !target.classList.contains("is-open");

  if (numId === 1 || numId === 2) {
    // 1 & 2 can stay open simultaneously; opening either closes 3, 4, 5
    setSettingsCardOpen(numId, willOpen);
    if (willOpen) {
      [3, 4, 5].forEach((n) => setSettingsCardOpen(n, false));
    }
  } else {
    // 3, 4, 5 are mutually exclusive with all other cards (including 1 & 2)
    [1, 2, 3, 4, 5].forEach((n) => setSettingsCardOpen(n, n === numId ? willOpen : false));
  }
  syncSettingsPairGridLayout();
  if (numId === 2 && willOpen) renderLiveInvoicePreview();
}

function openInvoiceModal(sale, customConfig = null, isAdminView = false) {
  state.activeInvoiceSale = sale;
  state.activeInvoiceConfig = customConfig || state.invoiceConfig;
  state.activeInvoiceIsAdminView = isAdminView;
  const isUdhaar = normalizePayMode(sale.paymentMode) === "Udhaar";
  document.getElementById("modal-udhaar-warn").classList.toggle("hidden", !isUdhaar);
  document.getElementById("modal-wa-phone").value = sale.customerPhone || "";
  document.getElementById("invoice-modal-preview").innerHTML = buildInvoiceHTML(sale, state.activeInvoiceConfig);
  document.getElementById("invoice-modal").classList.remove("hidden");
}

async function maybePersistModalWaPhone(rawPhone) {
  const clean = String(rawPhone || "").trim();
  const sale = state.activeInvoiceSale;
  if (!clean || !sale?.id || state.activeInvoiceIsAdminView || !state.user) return;
  if (clean === (sale.customerPhone || "").trim()) return;
  sale.customerPhone = clean;
  try {
    await updateDoc(doc(db, `stores/${state.user.uid}/sales/${sale.id}`), { customerPhone: clean });
  } catch {
    // Non-blocking convenience save
  }
}

// ---------- RICH EXCEL-READY CSV BACKUPS ----------
function csvSafeCell(cell) {
  let str = String(cell ?? "");
  // Prevent Excel/Sheets formula injection while preserving legitimate negative numbers like -120.50
  if (/^[=+\-@\t\r]/.test(str) && !/^-\d+(\.\d+)?$/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

function downloadCSV(filename, rows, isStoreBackup = true) {
  const csv = rows.map((r) => r.map(csvSafeCell).join(",")).join("\n");
  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
  if (isStoreBackup) recordCsvBackupTimestamp();
}

function exportRichSalesCSV(shopName, periodMode, periodLabel, summary, salesArr, isOwnerBackup = true) {
  const s = summary || aggregateSalesSummary(salesArr);
  const totalMrp = round2(salesArr.reduce((acc, x) => acc + safeMoney(x.subtotal ?? x.total), 0));
  const hasUdhaar = salesArr.some((x) => normalizePayMode(x.paymentMode) === "Udhaar");
  const exportedAt = new Date().toLocaleString("en-IN");

  // Aggregate Item-wise Sales across the selected Day or Month (with exact bill-discount apportionment!)
  const itemAgg = {};
  for (const bill of salesArr) {
    const billLines = bill.items || [];
    const billDiscAmt = safeMoney(bill.billDiscountAmount || 0);
    const billAfterItemDiscSum = round2(
      billLines.reduce((acc, it) => {
        const q = round2(it.qty || 0);
        const mrpL = safeMoney(it.lineMrp ?? safeMoney(it.mrp ?? it.price) * q);
        const dL = !bill.overrideItemDiscounts ? safeMoney(it.discountAmount || 0) : 0;
        return acc + safeMoney(it.lineTotal ?? Math.max(0, mrpL - dL));
      }, 0)
    );

    for (const it of billLines) {
      const key = `${it.name || "Item"}__${it.unit || "pcs"}`;
      if (!itemAgg[key]) {
        itemAgg[key] = {
          name: it.name || "Item",
          unit: it.unit || "pcs",
          qty: 0,
          grossMrp: 0,
          disc: 0,
          net: 0,
          profit: 0
        };
      }
      const q = round2(it.qty || 0);
      const mrpLine = safeMoney(it.lineMrp ?? safeMoney(it.mrp ?? it.price) * q);
      const itemDiscLine = !bill.overrideItemDiscounts ? safeMoney(it.discountAmount || 0) : 0;
      const afterItemLine = safeMoney(it.lineTotal ?? Math.max(0, mrpLine - itemDiscLine));
      const billDiscShare =
        billAfterItemDiscSum > 0 && billDiscAmt > 0
          ? round2((afterItemLine / billAfterItemDiscSum) * billDiscAmt)
          : 0;
      const totalLineDisc = round2(itemDiscLine + billDiscShare);
      const effectiveNetLine = round2(Math.max(0, afterItemLine - billDiscShare));

      itemAgg[key].qty = round2(itemAgg[key].qty + q);
      itemAgg[key].grossMrp = round2(itemAgg[key].grossMrp + mrpLine);
      itemAgg[key].disc = round2(itemAgg[key].disc + totalLineDisc);
      itemAgg[key].net = round2(itemAgg[key].net + effectiveNetLine);
      itemAgg[key].profit = round2(itemAgg[key].profit + round2(it.lineProfit || 0));
    }
  }
  const topItems = Object.values(itemAgg).sort((a, b) => b.net - a.net);

  const rows = [
    ["SARTHIPOS SALES REPORT SUMMARY"],
    ["Store Name", shopName, "Period Type", periodMode === "month" ? "Monthly" : "Daily"],
    ["Selected Period", periodLabel, "Exported At", exportedAt],
    ["Total Bills", s.orders, "Total Units Sold", s.unitsSold],
    ["Gross MRP Total (Rs)", totalMrp, "Total Discount (Rs)", s.totalDiscount],
    ["Net Sales Total (Rs)", s.revenue, "Est. Profit (Rs)", s.hasCostData ? s.profit : "N/A"],
    ["Cash (Rs)", s.cash, "UPI (Rs)", s.upi],
    ["Card (Rs)", s.card, "Pending Udhaar (Rs)", s.udhaar],
    [],
    ["SECTION 1: BILL-BY-BILL LEDGER"],
    [
      "S.No", "Invoice No", "Date", "Date & Time", "Customer Name", "WhatsApp No",
      "Payment Mode", "Payment Status", "Item Lines", "Total Units",
      "Gross MRP (Rs)", "Item Discount (Rs)", "Bill Discount (Rs)", "Total Discount (Rs)",
      "Net Payable (Rs)", "Paid Amount (Rs)", "Balance Due (Rs)", "Est. Profit (Rs)", "Edited", "Items Detail"
    ],
    ...salesArr.map((bill, idx) => {
      const mode = normalizePayMode(bill.paymentMode);
      const paidAmt = getSalePaidAmount(bill);
      const dueAmt = getSaleDueAmount(bill);
      const status =
        mode === "Udhaar"
          ? (paidAmt > 0.005 ? t("partialUdhaarStatus") : "UDHAAR DUE")
          : (bill.udhaarSettled ? `Paid (Settled via ${bill.settledVia || mode})` : "Paid");
      const units = round2((bill.items || []).reduce((acc, x) => acc + round2(x.qty), 0));
      return [
        idx + 1,
        bill.invoiceNo || "",
        bill.date || "",
        bill.displayTime || bill.date || "",
        bill.customerName || t("walkInCustomer"),
        bill.customerPhone ? ` ${bill.customerPhone}` : "",
        mode,
        status,
        (bill.items || []).length,
        units,
        safeMoney(bill.subtotal ?? bill.total),
        safeMoney(bill.itemDiscountTotal || 0),
        safeMoney(bill.billDiscountAmount || 0),
        safeMoney(bill.totalDiscount || 0),
        safeMoney(bill.total),
        paidAmt,
        dueAmt,
        safeMoney(bill.totalCost) > 0 ? round2(bill.totalProfit || 0) : "",
        bill.isEdited ? "Yes" : "No",
        (bill.items || []).map((x) => `${x.name} (${x.qty} ${x.unit || "pcs"} @ Rs.${x.mrp ?? x.price})`).join(" | ")
      ];
    }),
    [],
    ["SECTION 2: ITEM-WISE SALES BREAKDOWN (TOP SELLING FIRST)"],
    ["S.No", "Item Name", "Unit", "Total Qty Sold", "Gross MRP (Rs)", "Item Discount (Rs)", "Net Item Sales (Rs)", "Est. Profit (Rs)"],
    ...topItems.map((it, idx) => [
      idx + 1, it.name, it.unit, it.qty, it.grossMrp, it.disc, it.net, it.profit || ""
    ])
  ];

  const tag = `${periodMode === "month" ? "MonthlySales" : "DailySales"}-${periodLabel}${hasUdhaar ? "_WithUDHAAR" : ""}`;
  downloadCSV(buildStampedFilename(shopName, tag, "csv"), rows, isOwnerBackup);
  showToast(t("toastSalesCsvDownloaded"));
}

// ---------- NAVIGATION, FULL BACK BUTTON & DOUBLE-BACK-TO-EXIT ----------
const BACK_MODAL_IDS = ["scanner-modal", "settle-modal", "invoice-modal", "danger-confirm-modal", "delete-group-modal", "khata-modal", "help-modal", "restock-modal", "misc-modal", "item-modal"];

function switchView(viewName, fromBack = false) {
  if (viewName === "admin" && !isSuperAdminUser(state.user)) return;
  if (!fromBack && state.currentView && state.currentView !== viewName) {
    state.navHistory.push(state.currentView);
    if (state.navHistory.length > 15) state.navHistory.shift();
  }
  state.currentView = viewName;
  state.backExitArmedUntil = 0;
  closeMobileCart();
  closeDisplayPopover();
  closeHelpPopover();
  document.querySelectorAll(".view-section").forEach((s) => s.classList.add("hidden"));
  document.getElementById(`view-${viewName}`).classList.remove("hidden");
  document.querySelectorAll(".nav-item").forEach((b) => b.classList.toggle("active", b.dataset.view === viewName));
  if (viewName === "home" || viewName === "pos") {
    requestAnimationFrame(refreshAllChipScrollControls);
  }
  if (viewName === "settings") {
    renderSettingsPresetPicker();
    renderLiveInvoicePreview();
  }
  if (viewName === "admin" && !state.admin.selectedUid) loadAdminShopsDirectory();
}

function armHistorySentinel() {
  try {
    if (window.history && window.history.pushState) {
      window.history.pushState({ sarthiGuard: true }, "");
    }
  } catch {
    // Ignore history restrictions in sandboxed frames
  }
}

function initBackButtonSupport() {
  let gestureArmed = false;
  const ensureArmed = () => {
    try {
      if (window.history && window.history.replaceState) {
        if (!window.history.state?.sarthiGuard) {
          window.history.replaceState({ sarthiRoot: true }, "");
          window.history.pushState({ sarthiGuard: true }, "");
        }
      }
    } catch {
      // Ignore
    }
  };
  ensureArmed();
  window.addEventListener(
    "pointerdown",
    () => {
      if (!gestureArmed) {
        gestureArmed = true;
        ensureArmed();
      }
    },
    { once: true, passive: true }
  );

  window.addEventListener("popstate", () => {
    if (state.allowExitOnce) return;
    const consumed = handleBackNavigation(false);
    if (consumed) {
      armHistorySentinel();
      return;
    }
    // On root (Home / Auth): double-back within 2.2s exits cleanly
    const now = Date.now();
    if (now < state.backExitArmedUntil) {
      state.allowExitOnce = true;
      window.history.back();
    } else {
      state.backExitArmedUntil = now + 2200;
      showToast(t("pressBackAgainExit"));
      armHistorySentinel();
    }
  });
}

function handleBackNavigation(isInAppButton = false) {
  // 1. Display or Help? Popovers
  const helpPop = document.getElementById("help-popover");
  if (helpPop && !helpPop.classList.contains("hidden")) {
    closeHelpPopover();
    return true;
  }
  const dispPop = document.getElementById("display-popover");
  if (dispPop && !dispPop.classList.contains("hidden")) {
    closeDisplayPopover();
    return true;
  }

  // 2. Open Modals (highest priority first)
  for (const id of BACK_MODAL_IDS) {
    const el = document.getElementById(id);
    if (el && !el.classList.contains("hidden")) {
      if (id === "scanner-modal") stopBarcodeScanner();
      else el.classList.add("hidden");
      return true;
    }
  }

  // 3. Mobile POS Cart Drawer
  const cartPanel = document.getElementById("pos-cart-panel");
  if (cartPanel && cartPanel.classList.contains("mobile-sheet-open")) {
    closeMobileCart();
    return true;
  }

  // If on Auth screen, nothing left inside app to step back to
  if (!state.user) return false;

  // 4. Superadmin Store Inspector -> All Shops
  if (state.currentView === "admin" && state.admin.selectedUid) {
    closeAdminStoreInspector();
    return true;
  }

  // 5. Previous Tab -> Home
  if (state.currentView !== "home") {
    const prev = state.navHistory.pop() || "home";
    switchView(prev === state.currentView ? "home" : prev, true);
    return true;
  }

  return isInAppButton;
}

function openMobileCart() {
  const panel = document.getElementById("pos-cart-panel");
  panel.classList.remove("mobile-sheet-hidden");
  panel.classList.add("mobile-sheet-open");
  panel.scrollTop = 0;
  document.getElementById("mobile-cart-backdrop").classList.remove("hidden");
  document.body.classList.add("sheet-open");
}

function closeMobileCart() {
  const panel = document.getElementById("pos-cart-panel");
  panel.classList.add("mobile-sheet-hidden");
  panel.classList.remove("mobile-sheet-open");
  document.getElementById("mobile-cart-backdrop").classList.add("hidden");
  document.body.classList.remove("sheet-open");
}

function renderAllViews() {
  renderKPIs();
  renderHomeFilters();
  renderHomeInventory();
  renderSalesLog();
  renderPosFilters();
  renderPosCatalog();
  renderCart();
  updateEditingBannerUI();
  renderManageItems();
  renderGroupsManager();
  renderSettingsPresetPicker();
  renderLiveInvoicePreview();
  renderStagedModulePreview();
  loadOnlineModulesCatalog();
  if (state.activeInvoiceSale && !document.getElementById("invoice-modal").classList.contains("hidden")) {
    document.getElementById("invoice-modal-preview").innerHTML = buildInvoiceHTML(
      state.activeInvoiceSale,
      state.activeInvoiceConfig || state.invoiceConfig
    );
  }
  if (isSuperAdminUser(state.user)) {
    if (state.admin.selectedUid) {
      renderAdminInspectorKPIs();
      renderAdminSalesList();
      renderAdminStoreInventory();
      renderAdminStoreDetails();
    } else if (state.admin.shops.length) {
      renderAdminShopsGrid();
    }
  }
}

// ---------- SUPERADMIN PORTAL ----------
async function loadAdminShopsDirectory() {
  if (!isSuperAdminUser(state.user)) return;
  const statusEl = document.getElementById("admin-status-msg");
  const grid = document.getElementById("admin-shops-grid");
  statusEl.textContent = t("pleaseWait");

  try {
    const snap = await getDocs(collection(db, "stores"));
    const rawShops = snap.docs.map((d) => ({ uid: d.id, ...d.data() }));

    // Resolve authentic shopName from meta/invoiceConfig or meta/profile for any shop
    // whose directory doc was previously stamped with placeholder "SarthiPOS Store"
    const resolvedShops = await Promise.all(
      rawShops.map(async (s) => {
        const curName = String(s.shopName || "").trim();
        if (curName && curName !== "SarthiPOS Store") return s;
        try {
          const [invSnap, profSnap] = await Promise.all([
            getDoc(doc(db, `stores/${s.uid}/meta/invoiceConfig`)),
            getDoc(doc(db, `stores/${s.uid}/meta/profile`))
          ]);
          const invName = invSnap.exists() ? String(invSnap.data().shopName || "").trim() : "";
          const profName = profSnap.exists() ? String(profSnap.data().shopName || "").trim() : "";
          const bestName =
            (invName && invName !== "SarthiPOS Store" ? invName : "") ||
            (profName && profName !== "SarthiPOS Store" ? profName : "") ||
            curName ||
            "Unnamed Store";
          return { ...s, shopName: bestName };
        } catch {
          return s;
        }
      })
    );

    state.admin.shops = resolvedShops.sort((a, b) => (a.shopName || "").localeCompare(b.shopName || ""));
    renderAdminShopsGrid();
  } catch (err) {
    console.error("Superadmin list error:", err);
    const isPerm = err?.code === "permission-denied" || String(err?.message || "").includes("permission");
    statusEl.textContent = isPerm ? t("adminPermissionDenied") : err.message || t("toastActionError");
    grid.innerHTML = "";
  }
}

function renderAdminShopsGrid() {
  const statusEl = document.getElementById("admin-status-msg");
  const grid = document.getElementById("admin-shops-grid");
  const q = state.admin.search.trim().toLowerCase();
  const lang = getLang();

  const filtered = state.admin.shops.filter((s) => {
    if (!q) return true;
    const preset = getPreset(s.shopType);
    const hay = `${s.shopName || ""} ${s.ownerEmail || ""} ${s.uid} ${preset.name.en} ${preset.name.hi}`.toLowerCase();
    return hay.includes(q);
  });

  statusEl.textContent = `${t("adminTotalShops")}: ${state.admin.shops.length}`;

  if (!filtered.length) {
    grid.innerHTML = `<div class="panel-card" style="grid-column:1/-1;text-align:center;color:var(--md-on-surface-variant);">${esc(t("adminNoShopsFound"))}</div>`;
    return;
  }

  grid.innerHTML = filtered
    .map((s) => {
      const preset = getPreset(s.shopType);
      return `
      <div class="shop-card">
        <div>
          <div style="display:flex;align-items:center;gap:10px;margin-bottom:8px;">
            <div class="shop-pill-icon"><span class="material-symbols-rounded">${esc(s.customIcon || preset.icon)}</span></div>
            <div style="min-width:0;">
              <div style="font-weight:800;font-size:1rem;word-break:break-word;">${esc(s.shopName || "Unnamed Store")}</div>
              <div style="font-size:0.86rem;color:var(--md-on-surface-variant);word-break:break-all;">${esc(s.ownerEmail || s.uid)}</div>
            </div>
          </div>
          <div class="item-tags">
            <span class="mini-tag">${esc(s.customShopTypeName?.[lang] || s.customShopTypeName?.en || preset.name[lang])}</span>
            <span class="mini-tag" style="font-family:monospace;font-size:0.68rem;">${esc(s.uid.slice(0, 10))}…</span>
          </div>
        </div>
        <button type="button" class="btn btn-primary btn-sm btn-full admin-inspect-btn" data-uid="${esc(s.uid)}">
          <span class="material-symbols-rounded" style="font-size:18px;">visibility</span>
          <span>${esc(t("adminViewStoreBtn"))}</span>
        </button>
      </div>`;
    })
    .join("");

  grid.querySelectorAll(".admin-inspect-btn").forEach((btn) => {
    btn.addEventListener("click", () => openAdminStoreInspector(btn.dataset.uid));
  });
}

async function openAdminStoreInspector(targetUid) {
  if (!isSuperAdminUser(state.user) || !targetUid) return;
  const cleanUid = targetUid.trim();
  if (!cleanUid) return;

  showToast(t("adminLoadingStore"));
  try {
    const [profSnap, invCfgSnap, taxSnap, itemsSnap] = await Promise.all([
      getDoc(doc(db, `stores/${cleanUid}/meta/profile`)),
      getDoc(doc(db, `stores/${cleanUid}/meta/invoiceConfig`)),
      getDoc(doc(db, `stores/${cleanUid}/meta/taxonomy`)),
      getDocs(collection(db, `stores/${cleanUid}/items`))
    ]);

    if (!profSnap.exists() && itemsSnap.empty) {
      showToast(t("adminStoreNotFound"), true);
      return;
    }

    const dirMatch = state.admin.shops.find((x) => x.uid === cleanUid);
    const prof = profSnap.exists()
      ? profSnap.data()
      : { shopName: dirMatch?.shopName || "Store", shopType: dirMatch?.shopType || "custom", ownerEmail: dirMatch?.ownerEmail || "" };

    const defaults = getDefaultInvoiceConfig(prof.shopName);
    const invCfg = invCfgSnap.exists()
      ? { ...defaults, ...invCfgSnap.data(), toggles: { ...defaults.toggles, ...(invCfgSnap.data().toggles || {}) } }
      : defaults;

    state.admin.selectedUid = cleanUid;
    state.admin.profile = prof;
    state.admin.invoiceConfig = invCfg;
    state.admin.taxonomy = taxSnap.exists() ? taxSnap.data() : { groups: {} };
    state.admin.items = itemsSnap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (a.name || "").localeCompare(b.name || ""));
    state.admin.periodMode = "day";
    state.admin.date = getLocalDateISO();
    state.admin.month = getLocalMonthISO();
    state.admin.invSearch = "";

    document.getElementById("admin-inv-search").value = "";
    document.getElementById("admin-date-picker").value = state.admin.date;
    document.getElementById("admin-month-picker").value = state.admin.month;
    document.getElementById("admin-period-day-btn").classList.add("active");
    document.getElementById("admin-period-month-btn").classList.remove("active");
    document.getElementById("admin-date-picker").classList.remove("hidden");
    document.getElementById("admin-month-picker").classList.add("hidden");
    const resolvedInspName =
      (invCfg.shopName && invCfg.shopName !== "SarthiPOS Store" ? invCfg.shopName : "") ||
      (prof.shopName && prof.shopName !== "SarthiPOS Store" ? prof.shopName : "") ||
      dirMatch?.shopName ||
      "Store";
    document.getElementById("admin-insp-shop-name").textContent = resolvedInspName;
    document.getElementById("admin-insp-owner").textContent = `${prof.ownerEmail || dirMatch?.ownerEmail || ""} • UID: ${cleanUid}`;

    document.getElementById("admin-shops-list-wrap").classList.add("hidden");
    document.getElementById("admin-store-inspector").classList.remove("hidden");
  
    switchAdminSubtab("bills");
    await loadAdminStorePeriod();
    renderAdminStoreInventory();
    renderAdminStoreDetails();
  } catch (err) {
    console.error("Inspect store error:", err);
    const isPerm = err?.code === "permission-denied";
    showToast(isPerm ? t("adminPermissionDenied") : err.message || t("toastActionError"), true);
  }
}

async function loadAdminStorePeriod() {
  const uid = state.admin.selectedUid;
  if (!uid || !isSuperAdminUser(state.user)) return;

  try {
    const sales = await fetchSalesForPeriod(
      uid,
      state.admin.periodMode,
      state.admin.date,
      state.admin.month
    );
    state.admin.sales = sales;
    state.admin.periodSummary = aggregateSalesSummary(sales);
    renderAdminInspectorKPIs();
    renderAdminSalesList();
  } catch (err) {
    console.error("Admin period load error:", err);
    showToast(err.message || t("toastActionError"), true);
  }
}

function renderAdminInspectorKPIs() {
  const s = state.admin.periodSummary || {};
  document.getElementById("admin-kpi-revenue").textContent = fmtInr(s.revenue);
  document.getElementById("admin-kpi-sales-meta").textContent = `${t("reportColDisc")}: ${fmtInr(s.totalDiscount)}`;

  const profEl = document.getElementById("admin-kpi-profit");
  if (s.hasCostData) {
    profEl.classList.remove("hidden");
    const sign = s.profit < 0 ? "-" : "";
    profEl.textContent = `${t("estProfitLabel")}: ${sign}₹${Math.abs(round2(s.profit)).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
  } else {
    profEl.classList.add("hidden");
  }

  document.getElementById("admin-kpi-orders").textContent = `${s.orders || 0} ${t("billsWord")}`;
  document.getElementById("admin-kpi-units").textContent = `${round2(s.unitsSold)} ${t("unitsWord")}`;
  document.getElementById("admin-kpi-cash").textContent = fmtInr(s.cash);
  document.getElementById("admin-kpi-upi").textContent = fmtInr(s.upi);
  document.getElementById("admin-kpi-card").textContent = fmtInr(s.card);
  document.getElementById("admin-kpi-udhaar").textContent = fmtInr(s.udhaar);

  const outCount = state.admin.items.filter((it) => round2(it.stock) <= 0).length;
  const lowOnlyCount = state.admin.items.filter((it) => {
    const st = round2(it.stock);
    return st > 0 && st <= round2(it.minStock ?? 5);
  }).length;
  const totalAdminAlerts = outCount + lowOnlyCount;
  document.getElementById("admin-kpi-low-stock").textContent = totalAdminAlerts;
  document.getElementById("admin-kpi-low-stock-card")?.classList.toggle("accent-warn", totalAdminAlerts > 0);
  document.getElementById("admin-kpi-stock-breakdown").textContent = `${outCount} ${t("outShort")} • ${lowOnlyCount} ${t("lowShort")}`;
}

function renderAdminSalesList() {
  const container = document.getElementById("admin-sales-list");
  if (!state.admin.sales.length) {
    container.innerHTML = `<p style="color:var(--md-on-surface-variant);font-size:0.9rem;">${esc(t("noSalesYet"))}</p>`;
    return;
  }

  container.innerHTML = state.admin.sales
    .map((s) => {
      const saved = round2(s.totalDiscount || 0);
      const isUdhaar = normalizePayMode(s.paymentMode) === "Udhaar";
      return `
      <div class="sale-row">
        <div>
          <div style="font-weight:800;display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
            <span>${esc(s.invoiceNo)} • ₹${safeMoney(s.total).toFixed(2)}</span>
            ${isUdhaar ? `<span class="mini-tag udhaar-tag">${esc(t("udhaarPendingTag"))}${getSalePaidAmount(s) > 0.005 ? ` (${esc(t("khataBalanceDue"))}: ₹${getSaleDueAmount(s).toFixed(2)})` : ""}</span>` : ""}
            ${saved > 0 ? `<span class="mini-tag disc-tag">−₹${saved.toFixed(2)}</span>` : ""}
          </div>
          <div style="font-size:0.8rem;color:var(--md-on-surface-variant);">
            ${esc(s.displayTime || s.date)} • ${esc(s.paymentMode)} • ${(s.items || []).length} ${esc(t("itemsWord"))}
            ${s.customerName ? ` • ${esc(s.customerName)}` : ""}
          </div>
        </div>
        <button type="button" class="btn btn-tonal btn-sm admin-open-bill" data-id="${esc(s.id)}">${esc(t("viewBill"))}</button>
      </div>`;
    })
    .join("");

  container.querySelectorAll(".admin-open-bill").forEach((btn) => {
    btn.addEventListener("click", () => {
      const sale = state.admin.sales.find((x) => x.id === btn.dataset.id);
      if (sale) openInvoiceModal(sale, state.admin.invoiceConfig, true);
    });
  });
}

function renderAdminStoreInventory() {
  const grid = document.getElementById("admin-inventory-grid");
  const q = state.admin.invSearch.trim().toLowerCase();
  const list = q
    ? state.admin.items.filter((it) =>
        `${it.name} ${it.sku || ""} ${it.group} ${it.subgroup} ${it.sizeTag || ""}`.toLowerCase().includes(q)
      )
    : state.admin.items;

  if (!list.length) {
    grid.innerHTML = `<div class="panel-card" style="grid-column:1/-1;text-align:center;color:var(--md-on-surface-variant);">${esc(t("noItemsYet"))}</div>`;
    return;
  }

  grid.innerHTML = list
    .map((it) => {
      const discTag = formatAutoDiscTag(it);
      const minPrice = round2(it.minPrice || 0);
      const costPrice = round2(it.costPrice || 0);
      return `
      <div class="item-card">
        <div>
          <div class="item-name">${esc(it.name)}</div>
          <div class="item-tags">
            ${it.group ? `<span class="mini-tag">${esc(it.group)}</span>` : ""}
            ${it.subgroup ? `<span class="mini-tag">${esc(it.subgroup)}</span>` : ""}
            ${it.sizeTag ? `<span class="mini-tag">${esc(it.sizeTag)}</span>` : ""}
            ${costPrice > 0 ? `<span class="mini-tag">${esc(t("costPriceBadge"))} ₹${costPrice}</span>` : ""}
            ${minPrice > 0 ? `<span class="mini-tag min-tag">${esc(t("minPriceBadge"))} ₹${minPrice}</span>` : ""}
            ${discTag ? `<span class="mini-tag disc-tag">${esc(discTag)}</span>` : ""}
          </div>
        </div>
        <div class="item-foot">
          <div class="item-price">₹${safeMoney(it.price).toFixed(2)}<span style="font-size:0.75rem;font-weight:600;color:var(--md-on-surface-variant);">/${esc(it.unit || "pcs")}</span></div>
          ${stockBadgeHTML(it)}
        </div>
      </div>`;
    })
    .join("");
}

function renderAdminStoreDetails() {
  const box = document.getElementById("admin-store-details-box");
  const p = state.admin.profile || {};
  const c = state.admin.invoiceConfig || {};
  const preset = getPreset(p.shopType);
  const groups = state.admin.taxonomy?.groups || {};
  const lang = getLang();

  box.innerHTML = `
    <div class="admin-detail-grid" style="margin-bottom:16px;">
      <div class="admin-detail-tile"><div class="label">${esc(t("invShopName"))}</div><div class="val">${esc(c.shopName || p.shopName || "-")}</div></div>
      <div class="admin-detail-tile"><div class="label">${esc(t("selectShopType"))}</div><div class="val">${esc(p.customShopTypeName?.[lang] || p.customShopTypeName?.en || preset.name[lang])}</div></div>
      <div class="admin-detail-tile"><div class="label">${esc(t("invPhone"))}</div><div class="val">${esc(c.phone || "—")}</div></div>
      <div class="admin-detail-tile"><div class="label">${esc(t("invUpi"))}</div><div class="val">${esc(c.upiId || "—")}</div></div>
      <div class="admin-detail-tile"><div class="label">${esc(t("invGstin"))}</div><div class="val">${esc(c.gstin || "—")}</div></div>
      <div class="admin-detail-tile"><div class="label">${esc(t("invAddress"))}</div><div class="val">${esc(c.address || "—")}</div></div>
    </div>
    <h4 style="font-size:0.95rem;font-weight:800;margin-bottom:8px;">${esc(t("groupsManagerTitle"))}</h4>
    <div class="item-tags">
      ${Object.entries(groups)
        .map(([g, subs]) => `<span class="mini-tag"><strong>${esc(g)}</strong>: ${esc((subs || []).join(", ") || "—")}</span>`)
        .join("")}
    </div>
  `;
}

function switchAdminSubtab(tab) {
  state.admin.subtab = tab;
  document.querySelectorAll(".admin-subtab-btn").forEach((b) => b.classList.toggle("active", b.dataset.subtab === tab));
  document.getElementById("admin-sub-bills").classList.toggle("hidden", tab !== "bills");
  document.getElementById("admin-sub-inventory").classList.toggle("hidden", tab !== "inventory");
  document.getElementById("admin-sub-details").classList.toggle("hidden", tab !== "details");
}

function closeAdminStoreInspector() {
  state.admin.selectedUid = null;
  document.getElementById("admin-store-inspector").classList.add("hidden");
  document.getElementById("admin-shops-list-wrap").classList.remove("hidden");
}

// ---------- EVENT LISTENERS & BOOTSTRAP ----------
function wireEvents() {
  document.getElementById("display-toggle-btn").addEventListener("click", toggleDisplayPopover);
  document.getElementById("auth-display-btn").addEventListener("click", toggleDisplayPopover);
  document.getElementById("close-display-popover").addEventListener("click", closeDisplayPopover);
  document.getElementById("display-popover-backdrop").addEventListener("click", closeDisplayPopover);
  document.querySelectorAll("[data-theme-pick]").forEach((btn) => {
    btn.addEventListener("click", () => applyTheme(btn.dataset.themePick));
  });
  document.querySelectorAll("[data-font-pick]").forEach((btn) => {
    btn.addEventListener("click", () => applyFontSize(btn.dataset.fontPick));
  });
  document.querySelectorAll(".wa-pref-btn[data-wa-pref]").forEach((btn) => {
    btn.addEventListener("click", () => setWaPref(btn.dataset.waPref));
  });
  document.getElementById("lang-toggle-btn").addEventListener("click", toggleLang);
  document.getElementById("auth-lang-btn").addEventListener("click", toggleLang);
  document.getElementById("guide-lang-btn").addEventListener("click", toggleLang);
  document.querySelectorAll(".collapsible-header[data-toggle-card]").forEach((btn) => {
    btn.addEventListener("click", () => toggleSettingsCard(btn.dataset.toggleCard));
  });

  // Top-Right Help? Support Popover + Contextual Guide Tabs
  document.getElementById("help-menu-btn").addEventListener("click", toggleHelpPopover);
  document.getElementById("auth-help-menu-btn").addEventListener("click", toggleHelpPopover);
  document.getElementById("close-help-popover").addEventListener("click", closeHelpPopover);
  document.getElementById("help-popover-backdrop").addEventListener("click", closeHelpPopover);
  document.getElementById("support-whatsapp-btn").addEventListener("click", openSupportWhatsApp);
  document.getElementById("support-guide-btn").addEventListener("click", () => {
    openHelpModal(state.user ? state.currentView : "home");
  });
  document.querySelectorAll(".guide-tab-pill").forEach((btn) => {
    btn.addEventListener("click", () => openHelpModal(btn.dataset.guideTab));
  });

  // Inline (?) buttons on all tabs
  document.querySelectorAll(".help-btn").forEach((btn) => {
    btn.addEventListener("click", () => openHelpModal(btn.dataset.help));
  });
  document.getElementById("close-help-modal").addEventListener("click", () => document.getElementById("help-modal").classList.add("hidden"));
  document.getElementById("ok-help-modal").addEventListener("click", () => document.getElementById("help-modal").classList.add("hidden"));

  document.getElementById("tab-login-btn").addEventListener("click", () => switchAuthMode("login"));
  document.getElementById("tab-signup-btn").addEventListener("click", () => switchAuthMode("signup"));

  // Email/Password Auth
  document.getElementById("auth-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!isFirebaseConfigured()) {
      document.getElementById("auth-error").textContent = t("configWarningBody");
      return;
    }
    const email = document.getElementById("auth-email").value.trim();
    const pass = document.getElementById("auth-password").value;
    const errEl = document.getElementById("auth-error");
    const submitBtn = document.getElementById("auth-submit-btn");
    errEl.textContent = "";
    submitBtn.disabled = true;
    submitBtn.textContent = t("pleaseWait");

    try {
      if (state.authMode === "signup") {
        const shopName = document.getElementById("auth-shop-name").value.trim();
        state.pendingSignup = { shopName, shopType: state.selectedPreset };
        await createUserWithEmailAndPassword(auth, email, pass);
      } else {
        state.pendingSignup = null;
        await signInWithEmailAndPassword(auth, email, pass);
      }
    } catch (err) {
      state.pendingSignup = null;
      errEl.textContent = err.message.replace("Firebase:", "").trim();
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = t(state.authMode === "login" ? "loginBtn" : "signupBtn");
    }
  });

  // Google Sign-In
  document.getElementById("google-signin-btn").addEventListener("click", async (e) => {
    const errEl = document.getElementById("auth-error");
    errEl.textContent = "";
    if (!isFirebaseConfigured()) {
      errEl.textContent = t("configWarningBody");
      return;
    }
    const btn = e.currentTarget;
    btn.disabled = true;
    try {
      if (state.authMode === "signup") {
        const shopName = document.getElementById("auth-shop-name").value.trim();
        if (shopName) state.pendingSignup = { shopName, shopType: state.selectedPreset };
      } else {
        state.pendingSignup = null;
      }
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: "select_account" });
      await signInWithPopup(auth, provider);
    } catch (err) {
      state.pendingSignup = null;
      if (err?.code === "auth/popup-closed-by-user" || err?.code === "auth/cancelled-popup-request") return;
      if (err?.code === "auth/popup-blocked") {
        try {
          await signInWithRedirect(auth, new GoogleAuthProvider());
          return;
        } catch (redirErr) {
          errEl.textContent = redirErr.message.replace("Firebase:", "").trim();
          return;
        }
      }
      errEl.textContent = err?.code === "auth/operation-not-allowed"
        ? t("toastGoogleNotEnabled")
        : err.message.replace("Firebase:", "").trim();
    } finally {
      btn.disabled = false;
    }
  });

  document.getElementById("google-setup-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const user = state.pendingGoogleUser || state.user;
    if (!user) return;
    const btn = document.getElementById("google-setup-submit");
    btn.disabled = true;
    try {
      const shopName = document.getElementById("google-shop-name").value.trim();
      await seedNewStore(user.uid, shopName, state.googleSelectedPreset, user);
      state.pendingGoogleUser = null;
      await attachStoreListenersAndEnter(user);
    } catch (err) {
      showToast(err.message || t("toastActionError"), true);
    } finally {
      btn.disabled = false;
    }
  });

  function resetAppState() {
    clearListeners();
    state.user = null;
    state.activeSessionUid = null;
    state.pendingSignup = null;
    state.pendingGoogleUser = null;
    state.profile = null;
    state.taxonomy = { groups: {} };
    state.invoiceConfig = getDefaultInvoiceConfig("");
    state.items = [];
    state.sales = [];
    stopBarcodeScanner();
    state.stagedModule = null;
    state.editingSale = null;
    state.editingRefreshedPrices = false;
    state.periodSalesCache = {};
    state.khataSales = [];
    state.extraCollectedByDate = {};
    state.posPartialAmount = 0;
    state.posPartialMode = "Cash";
    const pInp = document.getElementById("pos-partial-amt");
    if (pInp) pInp.value = "";
    state.manualDatePicked = false;
    document.getElementById("backup-nudge-banner")?.classList.add("hidden");
    state.reportMode = "day";
    state.reportDate = getLocalDateISO();
    state.reportMonth = getLocalMonthISO();
    state.homeFilter = { search: "", group: "", subgroup: "", lowOnly: false };
    state.posFilter = { search: "", group: "", subgroup: "" };
    state.manageSearch = "";
    state.cart = {};
    state.billDiscount = { type: "percent", val: 0, overrideItemDiscounts: true };
    state.paymentMode = "Cash";
    state.activeInvoiceSale = null;

    ["home-search", "pos-search", "manage-search", "pos-cust-name", "pos-cust-phone", "auth-password"].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.value = "";
    });
    document.getElementById("home-low-stock-chip")?.classList.remove("active");
    ["item-modal", "misc-modal", "restock-modal", "settle-modal", "invoice-modal", "help-modal", "delete-group-modal", "danger-confirm-modal", "khata-modal", "scanner-modal", "google-setup-modal"].forEach((id) => {
      document.getElementById(id)?.classList.add("hidden");
    });
    state.admin.shops = [];
    state.admin.selectedUid = null;
    state.admin.items = [];
    state.admin.sales = [];
    state.navHistory = [];
    state.currentView = "home";
    document.getElementById("period-day-btn")?.classList.add("active");
    document.getElementById("period-month-btn")?.classList.remove("active");
    document.getElementById("report-date-picker")?.classList.remove("hidden");
    document.getElementById("report-month-picker")?.classList.add("hidden");
    const hdg = document.getElementById("home-report-heading");
    if (hdg) {
      hdg.setAttribute("data-i18n", "dayReportTitle");
      hdg.textContent = t("dayReportTitle");
    }
    document.getElementById("module-preview-box")?.classList.add("hidden");
    closeDisplayPopover();
    closeHelpPopover();
    state.invoiceConfigLoaded = false;
    closeAdminStoreInspector();
    updateEditingBannerUI();
    syncPosPaymentPills();
    document.getElementById("nav-admin-btn").classList.add("hidden");
    switchView("home", true);
  }

  document.getElementById("logout-btn").addEventListener("click", async () => {
    resetAppState();
    await signOut(auth);
  });

  ["item-modal", "misc-modal", "restock-modal", "settle-modal", "invoice-modal", "help-modal", "delete-group-modal", "danger-confirm-modal", "khata-modal"].forEach((id) => {
    const backdrop = document.getElementById(id);
    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) backdrop.classList.add("hidden");
    });
  });

  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    // Close ONLY the topmost open popover, modal, or mobile cart sheet
    const helpPop = document.getElementById("help-popover");
    if (helpPop && !helpPop.classList.contains("hidden")) { closeHelpPopover(); return; }
    const dispPop = document.getElementById("display-popover");
    if (dispPop && !dispPop.classList.contains("hidden")) { closeDisplayPopover(); return; }
    for (const id of BACK_MODAL_IDS) {
      const el = document.getElementById(id);
      if (el && !el.classList.contains("hidden")) {
        if (id === "scanner-modal") stopBarcodeScanner();
        else el.classList.add("hidden");
        return;
      }
    }
    const cartPanel = document.getElementById("pos-cart-panel");
    if (cartPanel && cartPanel.classList.contains("mobile-sheet-open")) {
      closeMobileCart();
    }
  });

  document.querySelectorAll(".nav-item").forEach((btn) => {
    btn.addEventListener("click", () => switchView(btn.dataset.view));
  });

  // Home: Day / Month toggle + pickers + Report PDF
  document.getElementById("period-day-btn").addEventListener("click", () => setReportMode("day"));
  document.getElementById("period-month-btn").addEventListener("click", () => setReportMode("month"));
  document.getElementById("report-date-picker").addEventListener("change", (e) => {
    if (e.target.value) {
      state.reportDate = e.target.value;
      state.manualDatePicked = e.target.value !== getLocalDateISO();
      loadReportData();
    }
  });
  document.getElementById("report-month-picker").addEventListener("change", (e) => {
    if (e.target.value) {
      state.reportMonth = e.target.value;
      state.manualDatePicked = e.target.value !== getLocalMonthISO();
      loadReportData();
    }
  });
  document.getElementById("refresh-report-btn").addEventListener("click", () => loadReportData(true));
  document.getElementById("open-khata-btn").addEventListener("click", openKhataModal);
  document.getElementById("kpi-udhaar-row-trigger").addEventListener("click", openKhataModal);
  document.getElementById("close-khata-modal").addEventListener("click", () => document.getElementById("khata-modal").classList.add("hidden"));

  // Gentle 3-Day CSV Backup Nudge Buttons
  document.getElementById("nudge-sales-csv-btn").addEventListener("click", () => {
    const periodLabel = state.reportMode === "month" ? state.reportMonth : state.reportDate;
    exportRichSalesCSV(getActiveShopName(), state.reportMode, periodLabel, state.periodSummary, state.sales, true);
  });
  document.getElementById("nudge-inv-csv-btn").addEventListener("click", () => {
    document.getElementById("export-inv-csv-btn").click();
  });
  document.getElementById("dismiss-backup-nudge-btn").addEventListener("click", () => {
    safeSetStorage("sarthipos_backup_snooze_until", String(Date.now() + BACKUP_SNOOZE_MS));
    document.getElementById("backup-nudge-banner").classList.add("hidden");
  });

  // Settle Modal: Full Due button
  document.getElementById("settle-full-amt-btn").addEventListener("click", () => {
    if (!state.settleTargetSale) return;
    const due = getSaleDueAmount(state.settleTargetSale);
    document.getElementById("settle-amount-input").value = due.toFixed(2);
  });
  document.getElementById("download-daily-report-pdf-btn").addEventListener("click", (e) => {
    const outCount = state.items.filter((it) => round2(it.stock) <= 0).length;
    const lowOnlyCount = state.items.filter((it) => {
      const st = round2(it.stock);
      return st > 0 && st <= round2(it.minStock ?? 5);
    }).length;
    const lowStockItems = state.items.filter((it) => round2(it.stock) <= round2(it.minStock ?? 5));
    downloadDailyReportPDF(
      {
        date: state.reportMode === "month" ? state.reportMonth : state.reportDate,
        periodMode: state.reportMode,
        dailyReport: state.periodSummary,
        sales: state.sales,
        lowStockItems,
        outCount,
        lowOnlyCount
      },
      state.invoiceConfig,
      showToast,
      e.currentTarget
    );
  });

  document.getElementById("home-search").addEventListener("input", (e) => {
    state.homeFilter.search = e.target.value;
    renderHomeInventory();
  });
  const toggleLowOnly = () => {
    state.homeFilter.lowOnly = !state.homeFilter.lowOnly;
    document.getElementById("home-low-stock-chip").classList.toggle("active", state.homeFilter.lowOnly);
    renderHomeInventory();
  };
  document.getElementById("home-low-stock-chip").addEventListener("click", toggleLowOnly);
  document.getElementById("kpi-low-stock-card").addEventListener("click", toggleLowOnly);

  // Udhaar Settle Modal
  document.querySelectorAll(".settle-mode-pill").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.settleMode = btn.dataset.mode;
      document.querySelectorAll(".settle-mode-pill").forEach((x) => x.classList.toggle("active", x === btn));
    });
  });
  document.getElementById("confirm-settle-btn").addEventListener("click", confirmSettleUdhaar);
  document.getElementById("close-settle-modal").addEventListener("click", () => document.getElementById("settle-modal").classList.add("hidden"));
  document.getElementById("cancel-settle-modal").addEventListener("click", () => document.getElementById("settle-modal").classList.add("hidden"));

  // POS filters, Barcode Scanner (Camera + USB HID Enter), Misc Item, Edit Bill & Payment Controls
  document.getElementById("pos-search").addEventListener("input", (e) => {
    state.posFilter.search = e.target.value;
    renderPosCatalog();
  });
  document.getElementById("pos-search").addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    const val = e.target.value.trim();
    if (!val) return;
    const exact = state.items.find((it) => String(it.sku || "").trim().toLowerCase() === val.toLowerCase());
    if (exact) {
      e.preventDefault();
      addToCart(exact.id, 1);
      e.target.value = "";
      state.posFilter.search = "";
      renderPosCatalog();
      showToast(`${t("toastBarcodeAdded")} ${exact.name}`);
    }
  });
  document.getElementById("pos-scan-barcode-btn").addEventListener("click", () => openBarcodeScanner("pos"));
  document.getElementById("item-scan-sku-btn").addEventListener("click", () => openBarcodeScanner("item_sku"));
  document.getElementById("close-scanner-modal").addEventListener("click", stopBarcodeScanner);
  document.getElementById("cancel-scanner-modal").addEventListener("click", stopBarcodeScanner);
  document.getElementById("scanner-modal").addEventListener("click", (e) => { if (e.target === e.currentTarget) stopBarcodeScanner(); });

  document.getElementById("refresh-edit-prices-btn").addEventListener("click", () => {
    if (!state.editingSale) return;
    state.editingRefreshedPrices = true;
    renderCart();
    showToast(t("toastPricesRefreshed"));
  });
  document.getElementById("cancel-edit-bill-btn").addEventListener("click", cancelEditingSale);

  const openMiscModal = () => {
    document.getElementById("misc-name").value = "";
    document.getElementById("misc-price").value = "";
    document.getElementById("misc-qty").value = 1;
    const units = getAvailableUnits();
    const miscUnitSel = document.getElementById("misc-unit");
    miscUnitSel.innerHTML = units.map((u) => `<option value="${esc(u)}">${esc(u)}</option>`).join("");
    miscUnitSel.value = units.includes("pcs") ? "pcs" : units[0];
    document.getElementById("misc-modal").classList.remove("hidden");
    setTimeout(() => document.getElementById("misc-name").focus(), 60);
  };
  document.getElementById("open-misc-modal-btn").addEventListener("click", openMiscModal);
  document.getElementById("close-misc-modal").addEventListener("click", () => document.getElementById("misc-modal").classList.add("hidden"));
  document.getElementById("cancel-misc-modal").addEventListener("click", () => document.getElementById("misc-modal").classList.add("hidden"));
  document.getElementById("misc-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const name = document.getElementById("misc-name").value.trim();
    const price = safeMoney(document.getElementById("misc-price").value);
    const qty = round2(document.getElementById("misc-qty").value || 1);
    const unit = document.getElementById("misc-unit").value.trim() || "pcs";
    if (!name || qty <= 0) return;

    const miscKey = `misc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    state.cart[miscKey] = {
      qty,
      discountType: "percent",
      discountVal: 0,
      isAutoAmount: false,
      isMisc: true,
      miscItem: { name, price, unit }
    };
    document.getElementById("misc-modal").classList.add("hidden");
    renderCart();
  });

  document.getElementById("bill-disc-mode-pct").addEventListener("click", () => {
    state.billDiscount.type = "percent";
    state.billDiscount.val = Math.min(100, Math.max(0, round2(state.billDiscount.val)));
    renderCart();
  });
  document.getElementById("bill-disc-mode-amt").addEventListener("click", () => {
    state.billDiscount.type = "amount";
    state.billDiscount.val = Math.max(0, round2(state.billDiscount.val));
    renderCart();
  });
  document.getElementById("bill-disc-input").addEventListener("input", (e) => {
    let val = Math.max(0, round2(e.target.value));
    if (state.billDiscount.type === "percent") val = Math.min(100, val);
    state.billDiscount.val = val;
    renderCart();
  });
  document.getElementById("bill-disc-override").addEventListener("change", (e) => {
    state.billDiscount.overrideItemDiscounts = e.target.checked;
    renderCart();
  });

  document.querySelectorAll(".pay-pill[data-pay]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.paymentMode = normalizePayMode(btn.dataset.pay);
      syncPosPaymentPills();
    });
  });
  document.getElementById("pos-partial-amt").addEventListener("input", (e) => {
    state.posPartialAmount = safeMoney(e.target.value);
    updatePosPartialUI();
  });
  document.querySelectorAll(".partial-mode-pill[data-partial-mode]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.posPartialMode = ["Cash", "UPI", "Card"].includes(btn.dataset.partialMode) ? btn.dataset.partialMode : "Cash";
      updatePosPartialUI();
    });
  });
  document.getElementById("complete-sale-btn").addEventListener("click", completeSale);
  document.getElementById("mobile-cart-fab").addEventListener("click", openMobileCart);
  document.getElementById("close-mobile-cart-btn").addEventListener("click", closeMobileCart);
  document.getElementById("mobile-cart-backdrop").addEventListener("click", closeMobileCart);

  // Manage search & items modal
  document.getElementById("manage-search").addEventListener("input", (e) => {
    state.manageSearch = e.target.value;
    renderManageItems();
  });
  document.getElementById("open-add-item-btn").addEventListener("click", () => openItemModal(null));
  document.getElementById("close-item-modal").addEventListener("click", () => document.getElementById("item-modal").classList.add("hidden"));
  document.getElementById("cancel-item-modal").addEventListener("click", () => document.getElementById("item-modal").classList.add("hidden"));

  // Custom Unit creation inside Add/Edit Item Modal
  document.getElementById("toggle-add-unit-btn").addEventListener("click", () => {
    const box = document.getElementById("custom-unit-inline");
    box.classList.toggle("hidden");
    if (!box.classList.contains("hidden")) {
      document.getElementById("new-unit-input").focus();
    }
  });

  const handleAddCustomUnit = async () => {
    const inp = document.getElementById("new-unit-input");
    const newUnit = inp.value.trim();
    if (!newUnit || !state.user) return;
    const currentUnits = getAvailableUnits();
    const existingMatch = currentUnits.find((u) => u.toLowerCase() === newUnit.toLowerCase());
    const sel = document.getElementById("item-unit");
    if (existingMatch) {
      sel.value = existingMatch;
      document.getElementById("custom-unit-inline").classList.add("hidden");
      inp.value = "";
      showToast(t("toastUnitExists"), true);
      return;
    }
    const saveBtn = document.getElementById("save-new-unit-btn");
    saveBtn.disabled = true;
    try {
      const updatedUnits = Array.from(new Set([...currentUnits, newUnit]));
      await setDoc(doc(db, `stores/${state.user.uid}/meta/profile`), { units: updatedUnits }, { merge: true });
      if (state.profile) state.profile.units = updatedUnits;
      sel.innerHTML = updatedUnits.map((u) => `<option value="${esc(u)}">${esc(u)}</option>`).join("");
      sel.value = newUnit;
      inp.value = "";
      document.getElementById("custom-unit-inline").classList.add("hidden");
      showToast(t("toastUnitAdded"));
    } catch (err) {
      showToast(err.message || t("toastActionError"), true);
    } finally {
      saveBtn.disabled = false;
    }
  };
  document.getElementById("save-new-unit-btn").addEventListener("click", handleAddCustomUnit);
  document.getElementById("new-unit-input").addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      handleAddCustomUnit();
    }
  });

  ["item-price", "item-cost-price", "item-min-price", "item-auto-disc-type", "item-auto-disc-val"].forEach((id) => {
    document.getElementById(id).addEventListener("input", updateItemModalPricingHint);
    document.getElementById(id).addEventListener("change", updateItemModalPricingHint);
  });

  document.getElementById("item-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const saveBtn = document.getElementById("save-item-btn");
    saveBtn.disabled = true;
    try {
      const editId = document.getElementById("item-edit-id").value;
      const autoDiscType = document.getElementById("item-auto-disc-type").value;
      let autoDiscVal = autoDiscType === "none" ? 0 : Math.max(0, round2(document.getElementById("item-auto-disc-val").value));
      if (autoDiscType === "percent") autoDiscVal = Math.min(100, autoDiscVal);

      const payload = {
        name: document.getElementById("item-name").value.trim(),
        sku: document.getElementById("item-sku").value.trim(),
        group: document.getElementById("item-group").value,
        subgroup: document.getElementById("item-subgroup").value,
        price: safeMoney(document.getElementById("item-price").value),
        costPrice: safeMoney(document.getElementById("item-cost-price").value),
        minPrice: safeMoney(document.getElementById("item-min-price").value),
        autoDiscountType: autoDiscVal > 0 ? autoDiscType : "none",
        autoDiscountVal: autoDiscVal,
        unit: document.getElementById("item-unit").value,
        sizeTag: document.getElementById("item-size-tag").value.trim(),
        stock: safeMoney(document.getElementById("item-stock").value),
        minStock: safeMoney(document.getElementById("item-min-stock").value || 5),
        updatedAt: serverTimestamp()
      };

      const col = collection(db, `stores/${state.user.uid}/items`);
      if (editId) {
        await updateDoc(doc(col, editId), payload);
      } else {
        await addDoc(col, payload);
      }
      document.getElementById("item-modal").classList.add("hidden");
      const dupSku = payload.sku && state.items.some((x) => x.id !== editId && String(x.sku || "").trim().toLowerCase() === payload.sku.toLowerCase());
      showToast(dupSku ? `${t("toastItemSaved")} ${t("toastDuplicateSkuWarn")}` : t("toastItemSaved"));
    } catch (err) {
      showToast(err.message || t("toastActionError"), true);
    } finally {
      saveBtn.disabled = false;
    }
  });

  document.getElementById("delete-item-btn").addEventListener("click", async () => {
    const editId = document.getElementById("item-edit-id").value;
    if (!editId || !confirm(t("confirmDeleteItem"))) return;
    try {
      await deleteDoc(doc(db, `stores/${state.user.uid}/items/${editId}`));
      delete state.cart[editId];
      document.getElementById("item-modal").classList.add("hidden");
      showToast(t("toastItemDeleted"));
    } catch (err) {
      showToast(err.message || t("toastActionError"), true);
    }
  });

  // Restock modal
  document.getElementById("close-restock-modal").addEventListener("click", () => document.getElementById("restock-modal").classList.add("hidden"));
  document.getElementById("cancel-restock-modal").addEventListener("click", () => document.getElementById("restock-modal").classList.add("hidden"));
  document.getElementById("restock-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const saveBtn = document.getElementById("save-restock-btn");
    saveBtn.disabled = true;
    try {
      const id = document.getElementById("restock-item-id").value;
      const qty = round2(document.getElementById("restock-qty").value || 0);
      if (qty > 0) {
        await updateDoc(doc(db, `stores/${state.user.uid}/items/${id}`), {
          stock: increment(qty),
          updatedAt: serverTimestamp()
        });
        showToast(t("toastStockUpdated"));
      }
      document.getElementById("restock-modal").classList.add("hidden");
    } catch (err) {
      showToast(err.message || t("toastActionError"), true);
    } finally {
      saveBtn.disabled = false;
    }
  });

  // Add Group
  document.getElementById("add-group-btn").addEventListener("click", async () => {
    const input = document.getElementById("new-group-input");
    const name = input.value.trim();
    if (!name) return;
    const existingKeys = Object.keys(state.taxonomy.groups || {});
    if (existingKeys.some((k) => k.toLowerCase() === name.toLowerCase())) {
      showToast(t("toastGroupExists"), true);
      return;
    }
    try {
      const updated = { ...state.taxonomy.groups, [name]: [] };
      input.value = "";
      await saveTaxonomy(updated);
      showToast(t("toastGroupAdded"));
    } catch (err) {
      showToast(err.message || t("toastActionError"), true);
    }
  });

  // CSV Exports
  document.getElementById("export-inv-csv-btn").addEventListener("click", () => {
    const rows = [
      ["Name", "Barcode_SKU", "Group", "Subgroup", "Size/Tag", "ListingPrice_MRP", "CostPrice", "MinSellingPrice", "AutoDiscountType", "AutoDiscountVal", "Unit", "Stock", "MinStock"],
      ...state.items.map((i) => [
        i.name, i.sku ? ` ${i.sku}` : "", i.group, i.subgroup, i.sizeTag || "", i.price, i.costPrice || 0, i.minPrice || 0,
        i.autoDiscountType || "none", i.autoDiscountVal || 0, i.unit, i.stock, i.minStock
      ])
    ];
    downloadCSV(buildStampedFilename(getActiveShopName(), "Inventory", "csv"), rows);
  });

  const triggerStoreSalesCsv = () => {
    const periodLabel = state.reportMode === "month" ? state.reportMonth : state.reportDate;
    exportRichSalesCSV(getActiveShopName(), state.reportMode, periodLabel, state.periodSummary, state.sales);
  };
  document.getElementById("export-sales-csv-btn").addEventListener("click", triggerStoreSalesCsv);
  document.getElementById("home-export-sales-csv-btn").addEventListener("click", triggerStoreSalesCsv);

  // Manage: Clear All Inventory + Delete Group Options + Orphan Cleanup
  document.getElementById("clear-all-inventory-btn").addEventListener("click", () => {
    if (state.items.length > 0) openDangerConfirmModal("clear_inventory");
  });
  document.getElementById("reset-all-data-btn").addEventListener("click", () => openDangerConfirmModal("reset_store"));

  document.getElementById("close-del-group-modal").addEventListener("click", () => document.getElementById("delete-group-modal").classList.add("hidden"));
  document.getElementById("cancel-del-group-modal").addEventListener("click", () => document.getElementById("delete-group-modal").classList.add("hidden"));
  document.getElementById("del-group-and-items-btn").addEventListener("click", () => executeDeleteGroup("delete_items"));
  document.getElementById("del-group-move-items-btn").addEventListener("click", () => executeDeleteGroup("move_items"));
  document.getElementById("delete-orphan-items-btn").addEventListener("click", deleteAllOrphanedItems);
  document.getElementById("restore-orphan-groups-btn").addEventListener("click", restoreOrphanedGroups);

  // Danger Written Confirmation Modal
  document.getElementById("close-danger-modal").addEventListener("click", () => document.getElementById("danger-confirm-modal").classList.add("hidden"));
  document.getElementById("cancel-danger-modal").addEventListener("click", () => document.getElementById("danger-confirm-modal").classList.add("hidden"));
  document.getElementById("danger-confirm-input").addEventListener("input", (e) => {
    const expected = state.dangerAction === "reset_store" ? "RESET STORE" : "DELETE INVENTORY";
    document.getElementById("danger-execute-btn").disabled = e.target.value.trim().toUpperCase() !== expected;
  });
  document.getElementById("danger-execute-btn").addEventListener("click", executeDangerAction);

  // Settings: Store Type Switch (for empty stores — supports built-in presets AND pre-made modules!)
  document.getElementById("apply-store-type-btn").addEventListener("click", async (e) => {
    if (state.items.length > 0 || !state.user) return;
    const btn = e.currentTarget;
    btn.disabled = true;
    try {
      const uid = state.user.uid;
      const chosen = state.settingsSelectedPreset;
      const mod = await fetchOnlineModuleByTypeId(chosen);

      if (mod) {
        if (mod.items.length > 0 && !confirm(t("confirmApplyModuleType"))) {
          btn.disabled = false;
          return;
        }
        const metaBatch = writeBatch(db);
        metaBatch.set(
          doc(db, `stores/${uid}/meta/profile`),
          {
            shopType: "custom",
            moduleId: mod.id,
            customShopTypeName: mod.name,
            customIcon: mod.icon,
            units: mod.units,
            hasSizeTag: mod.hasSizeTag,
            sizeOptions: mod.sizeOptions
          },
          { merge: true }
        );
        metaBatch.set(doc(db, `stores/${uid}/meta/taxonomy`), { groups: mod.groups });
        metaBatch.set(
          doc(db, `stores/${uid}`),
          { shopType: "custom", moduleId: mod.id, customShopTypeName: mod.name, customIcon: mod.icon, updatedAt: serverTimestamp() },
          { merge: true }
        );
        await metaBatch.commit();

        const itemsCol = collection(db, `stores/${uid}/items`);
        for (let i = 0; i < mod.items.length; i += 450) {
          const chunk = mod.items.slice(i, i + 450);
          const itemBatch = writeBatch(db);
          for (const it of chunk) {
            itemBatch.set(doc(itemsCol), { ...it, updatedAt: serverTimestamp() });
          }
          await itemBatch.commit();
        }
        showToast(t("toastModuleImported"));
      } else {
        const preset = getPreset(chosen);
        const batch = writeBatch(db);
        batch.set(
          doc(db, `stores/${uid}/meta/profile`),
          {
            shopType: preset.id,
            moduleId: "",
            customShopTypeName: null,
            units: preset.units,
            hasSizeTag: preset.hasSizeTag,
            sizeOptions: preset.sizeOptions,
            customIcon: ""
          },
          { merge: true }
        );
        batch.set(doc(db, `stores/${uid}/meta/taxonomy`), { groups: preset.groups });
        batch.set(
          doc(db, `stores/${uid}`),
          { shopType: preset.id, moduleId: "", customShopTypeName: null, customIcon: "", updatedAt: serverTimestamp() },
          { merge: true }
        );
        await batch.commit();
        showToast(t("toastStoreTypeChanged"));
      }
    } catch (err) {
      showToast(err.message || t("toastActionError"), true);
    } finally {
      btn.disabled = false;
    }
  });

  // Settings: Shop Modules Upload / Export / Import
  document.getElementById("upload-module-btn").addEventListener("click", () => {
    document.getElementById("module-file-input").value = "";
    document.getElementById("module-file-input").click();
  });
  document.getElementById("module-file-input").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      stageModuleForPreview(JSON.parse(text));
    } catch {
      showToast(t("toastModuleInvalid"), true);
    }
  });
  document.getElementById("module-import-merge-btn").addEventListener("click", () => applyStagedModule("merge"));
  document.getElementById("module-import-replace-btn").addEventListener("click", () => applyStagedModule("replace"));
  document.getElementById("module-import-cancel-btn").addEventListener("click", () => {
    state.stagedModule = null;
    document.getElementById("module-preview-box").classList.add("hidden");
  });
  document.getElementById("export-module-btn").addEventListener("click", exportCurrentStoreAsModule);

  // Settings: Unified Store Name + Invoice & POS Config Form
  const invForm = document.getElementById("invoice-config-form");
  invForm.addEventListener("input", renderLiveInvoicePreview);
  invForm.addEventListener("change", renderLiveInvoicePreview);
  invForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const cfg = readInvoiceForm();
    if (!cfg.shopName) {
      showToast(t("toastShopNameRequired"), true);
      document.getElementById("inv-shop-name").focus();
      return;
    }
    const saveBtn = document.getElementById("save-invoice-btn");
    saveBtn.disabled = true;
    try {
      const uid = state.user.uid;
      const payload = { ...cfg };
      // Prevent regressing server nextInvoiceNo unless user intentionally edited it in Sequential mode
      if (payload.invoiceNoMode !== "sequential" || payload.nextInvoiceNo === state.loadedNextInvoiceNo) {
        delete payload.nextInvoiceNo;
      }
      const batch = writeBatch(db);
      batch.set(doc(db, `stores/${uid}/meta/invoiceConfig`), payload, { merge: true });
      batch.set(doc(db, `stores/${uid}/meta/profile`), { shopName: cfg.shopName }, { merge: true });
      batch.set(doc(db, `stores/${uid}`), { shopName: cfg.shopName, updatedAt: serverTimestamp() }, { merge: true });
      await batch.commit();
      document.getElementById("inv-disc-presets").value = cfg.discountPresets.join(", ");
      showToast(t("toastInvoiceSaved"));
    } catch (err) {
      showToast(err.message || t("toastActionError"), true);
    } finally {
      saveBtn.disabled = false;
    }
  });
  document.getElementById("test-invoice-pdf-btn").addEventListener("click", (e) => {
    const cfg = readInvoiceForm();
    downloadInvoicePDF(getSampleSale(cfg), cfg, showToast, e.currentTarget);
  });

  // Bill Ready Modal Actions (PDF Share, WhatsApp Text Bill, Download PDF, Print)
  document.getElementById("close-invoice-modal").addEventListener("click", () => {
    document.getElementById("invoice-modal").classList.add("hidden");
  });
  document.getElementById("modal-whatsapp-btn").addEventListener("click", async (e) => {
    if (!state.activeInvoiceSale) return;
    const phone = document.getElementById("modal-wa-phone").value.trim();
    await maybePersistModalWaPhone(phone);
    shareInvoiceWhatsApp(
      state.activeInvoiceSale,
      state.activeInvoiceConfig || state.invoiceConfig,
      showToast,
      e.currentTarget,
      phone,
      state.waPref
    );
  });
  document.getElementById("modal-wa-text-btn").addEventListener("click", async () => {
    if (!state.activeInvoiceSale) return;
    const phoneInput = document.getElementById("modal-wa-phone");
    const phone = phoneInput.value.trim();
    const canNativeShare = state.waPref === "ask" && typeof navigator.share === "function";
    if (!canNativeShare && !normalizeWaPhone(phone)) {
      showToast(t("askWaPhonePrompt"), true);
      phoneInput.focus();
      return;
    }
    if (phone) await maybePersistModalWaPhone(phone);
    await sendInvoiceWhatsAppText(
      state.activeInvoiceSale,
      state.activeInvoiceConfig || state.invoiceConfig,
      phone,
      showToast,
      state.waPref
    );
  });
  document.getElementById("modal-download-pdf-btn").addEventListener("click", async (e) => {
    if (!state.activeInvoiceSale) return;
    const btn = e.currentTarget;
    const phone = document.getElementById("modal-wa-phone").value.trim();
    if (phone) {
      await maybePersistModalWaPhone(phone);
      document.getElementById("invoice-modal-preview").innerHTML = buildInvoiceHTML(
        state.activeInvoiceSale,
        state.activeInvoiceConfig || state.invoiceConfig
      );
    }
    downloadInvoicePDF(state.activeInvoiceSale, state.activeInvoiceConfig || state.invoiceConfig, showToast, btn);
  });
  document.getElementById("modal-print-btn").addEventListener("click", async () => {
    if (!state.activeInvoiceSale) return;
    const phone = document.getElementById("modal-wa-phone").value.trim();
    if (phone) {
      await maybePersistModalWaPhone(phone);
      document.getElementById("invoice-modal-preview").innerHTML = buildInvoiceHTML(
        state.activeInvoiceSale,
        state.activeInvoiceConfig || state.invoiceConfig
      );
    }
    printInvoice(state.activeInvoiceSale, state.activeInvoiceConfig || state.invoiceConfig);
  });

  // Superadmin Portal Events
  document.getElementById("admin-refresh-btn").addEventListener("click", loadAdminShopsDirectory);
  document.getElementById("admin-shop-search").addEventListener("input", (e) => {
    state.admin.search = e.target.value;
    renderAdminShopsGrid();
  });
  document.getElementById("admin-open-uid-btn").addEventListener("click", () => {
    const uidVal = document.getElementById("admin-manual-uid").value.trim();
    if (uidVal) openAdminStoreInspector(uidVal);
  });
  document.getElementById("admin-back-btn").addEventListener("click", closeAdminStoreInspector);

  document.getElementById("admin-period-day-btn").addEventListener("click", () => {
    state.admin.periodMode = "day";
    document.getElementById("admin-period-day-btn").classList.add("active");
    document.getElementById("admin-period-month-btn").classList.remove("active");
    document.getElementById("admin-date-picker").classList.remove("hidden");
    document.getElementById("admin-month-picker").classList.add("hidden");
    loadAdminStorePeriod();
  });
  document.getElementById("admin-period-month-btn").addEventListener("click", () => {
    state.admin.periodMode = "month";
    document.getElementById("admin-period-day-btn").classList.remove("active");
    document.getElementById("admin-period-month-btn").classList.add("active");
    document.getElementById("admin-date-picker").classList.add("hidden");
    document.getElementById("admin-month-picker").classList.remove("hidden");
    loadAdminStorePeriod();
  });
  document.getElementById("admin-date-picker").addEventListener("change", (e) => {
    if (e.target.value) {
      state.admin.date = e.target.value;
      loadAdminStorePeriod();
    }
  });
  document.getElementById("admin-month-picker").addEventListener("change", (e) => {
    if (e.target.value) {
      state.admin.month = e.target.value;
      loadAdminStorePeriod();
    }
  });
  document.getElementById("admin-download-report-btn").addEventListener("click", (e) => {
    if (!state.admin.selectedUid) return;
    const outCount = state.admin.items.filter((it) => round2(it.stock) <= 0).length;
    const lowOnlyCount = state.admin.items.filter((it) => {
      const st = round2(it.stock);
      return st > 0 && st <= round2(it.minStock ?? 5);
    }).length;
    const lowStockItems = state.admin.items.filter((it) => round2(it.stock) <= round2(it.minStock ?? 5));
    downloadDailyReportPDF(
      {
        date: state.admin.periodMode === "month" ? state.admin.month : state.admin.date,
        periodMode: state.admin.periodMode,
        dailyReport: state.admin.periodSummary,
        sales: state.admin.sales,
        lowStockItems,
        outCount,
        lowOnlyCount
      },
      state.admin.invoiceConfig,
      showToast,
      e.currentTarget
    );
  });
  document.querySelectorAll(".admin-subtab-btn").forEach((btn) => {
    btn.addEventListener("click", () => switchAdminSubtab(btn.dataset.subtab));
  });
  document.getElementById("admin-inv-search").addEventListener("input", (e) => {
    state.admin.invSearch = e.target.value;
    renderAdminStoreInventory();
  });
  document.getElementById("admin-export-inv-csv-btn").addEventListener("click", () => {
    if (!state.admin.selectedUid) return;
    const shopName = state.admin.invoiceConfig?.shopName || state.admin.profile?.shopName || "Store";
    const rows = [
      ["Name", "Barcode_SKU", "Group", "Subgroup", "Size/Tag", "ListingPrice_MRP", "CostPrice", "MinSellingPrice", "AutoDiscountType", "AutoDiscountVal", "Unit", "Stock", "MinStock"],
      ...state.admin.items.map((i) => [
        i.name, i.sku ? ` ${i.sku}` : "", i.group, i.subgroup, i.sizeTag || "", i.price, i.costPrice || 0, i.minPrice || 0,
        i.autoDiscountType || "none", i.autoDiscountVal || 0, i.unit, i.stock, i.minStock
      ])
    ];
    downloadCSV(buildStampedFilename(shopName, "Inventory", "csv"), rows, false);
  });
  document.getElementById("admin-export-sales-csv-btn").addEventListener("click", () => {
    if (!state.admin.selectedUid) return;
    const shopName = state.admin.invoiceConfig?.shopName || state.admin.profile?.shopName || "Store";
    const periodLabel = state.admin.periodMode === "month" ? state.admin.month : state.admin.date;
    exportRichSalesCSV(shopName, state.admin.periodMode, periodLabel, state.admin.periodSummary, state.admin.sales, false);
  });

  const handleAdminExportModule = () => {
    if (!state.admin.selectedUid) return;
    const shopName = state.admin.invoiceConfig?.shopName || state.admin.profile?.shopName || "Store";
    exportStoreModuleJSON(shopName, state.admin.profile, state.admin.taxonomy, state.admin.items);
  };
  document.getElementById("admin-export-module-btn").addEventListener("click", handleAdminExportModule);
  document.getElementById("admin-details-export-module-btn").addEventListener("click", handleAdminExportModule);
}

// ---------- INIT ----------
initDisplaySettings();
initHeaderHeightObserver();
initSupportContactLinks();
setLang(getLang());
renderShopPresetPicker();
renderGooglePresetPicker();
loadOnlineModulesCatalog();
wireEvents();
initChipBarInteractions();
initBackButtonSupport();
checkDeviceClockSanity();

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") {
    checkMidnightRollover();
  }
});

// Register PWA Service Worker (gracefully skipped on file:// or unsupported environments)
if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  });
}

if (!isFirebaseConfigured()) {
  document.getElementById("config-warning").classList.remove("hidden");
} else {
  getRedirectResult(auth).catch((err) => {
    if (err && err.code !== "auth/popup-closed-by-user") {
      const errEl = document.getElementById("auth-error");
      if (errEl) errEl.textContent = err.message.replace("Firebase:", "").trim();
    }
  });

  onAuthStateChanged(auth, (user) => {
    if (user) {
      startStoreSession(user);
    } else {
      clearListeners();
      state.user = null;
      state.activeSessionUid = null;
      state.pendingGoogleUser = null;
      state.items = [];
      state.sales = [];
      state.cart = {};
      state.editingSale = null;
      state.billDiscount = { type: "percent", val: 0, overrideItemDiscounts: true };
      document.getElementById("google-setup-modal").classList.add("hidden");
      document.getElementById("app-shell").classList.add("hidden");
      document.getElementById("auth-screen").classList.remove("hidden");
    }
  });
}
