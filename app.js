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
import { SHOP_PRESETS, getPreset } from "./presets.js";
import { getLang, setLang, t } from "./i18n.js";
import {
  parseDiscountPresets,
  buildStampedFilename,
  getDefaultInvoiceConfig,
  buildInvoiceHTML,
  downloadInvoicePDF,
  shareInvoiceWhatsApp,
  downloadDailyReportPDF,
  printInvoice
} from "./invoice.js";

// =====================================================================
// SINGLE SUPERADMIN CONFIGURATION
// Paste the ONE Superadmin User UID from Firebase Console -> Authentication -> Users
// (Must match the exact same UID in firestore.rules)
// =====================================================================
const SUPERADMIN_UID = "nDXrYVbttjTPqMhWPKLOwH5QL0n2";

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
  showToast._timer = setTimeout(() => el.classList.add("hidden"), 3400);
}

function getActiveShopName() {
  return state.invoiceConfig?.shopName || state.profile?.shopName || "SarthiPOS";
}

function getActiveDiscountPresets() {
  return parseDiscountPresets(state.invoiceConfig?.discountPresets);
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
  profile: null,
  taxonomy: { groups: {} },
  invoiceConfig: getDefaultInvoiceConfig(),
  items: [],
  sales: [],
  dailyReport: { revenue: 0, orders: 0, cash: 0, upi: 0, card: 0, unitsSold: 0, totalDiscount: 0 },
  reportDate: getLocalDateISO(),
  homeFilter: { search: "", group: "", subgroup: "", lowOnly: false },
  posFilter: { search: "", group: "", subgroup: "" },
  manageSearch: "",
  // cart[itemId] = { qty, discountType: "percent"|"amount", discountVal: number, isAutoAmount: boolean }
  cart: {},
  // Default: single discount mode ON (overrideItemDiscounts = true when bill discount > 0)
  billDiscount: { type: "percent", val: 0, overrideItemDiscounts: true },
  paymentMode: "Cash",
  activeInvoiceSale: null,
  activeInvoiceConfig: null,
  lastTappedItemId: null,
  unsubs: [],
  admin: {
    shops: [],
    search: "",
    selectedUid: null,
    subtab: "bills",
    date: getLocalDateISO(),
    profile: null,
    invoiceConfig: null,
    taxonomy: { groups: {} },
    items: [],
    sales: [],
    dailyReport: { revenue: 0, orders: 0, cash: 0, upi: 0, card: 0, unitsSold: 0 },
    invSearch: ""
  }
};

// ---------- SMART PRICING & DISCOUNT ENGINE ----------
function formatAutoDiscTag(it) {
  const type = it.autoDiscountType || "none";
  const val = round2(it.autoDiscountVal || 0);
  if (type === "none" || val <= 0) return "";
  if (type === "percent") return `${val}% ${t("offWord")}`;
  return `₹${val} ${t("offWord")}`;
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
  // IMPORTANT: Single-discount override ONLY suspends item discounts when an overall bill discount (>0) is actually entered!
  const effectiveOverride = hasBillDiscount && Boolean(state.billDiscount.overrideItemDiscounts);

  const lines = [];
  let markedSubtotal = 0;
  let itemDiscountTotal = 0;

  for (const [itemId, entry] of Object.entries(state.cart)) {
    const item = state.items.find((x) => x.id === itemId);
    if (!item || !entry || round2(entry.qty) <= 0) continue;

    const qty = round2(entry.qty);
    const mrp = safeMoney(item.price);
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
      item,
      entry,
      qty,
      mrp,
      minPrice,
      lineMrp,
      discountType,
      rawDiscountVal,
      discountVal: effectiveOverride ? 0 : rawDiscountVal,
      discountAmount,
      afterItemDisc,
      effectiveUnitPrice: qty > 0 ? round2(afterItemDisc / qty) : mrp,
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

  for (const line of lines) {
    const shareOfBillDisc =
      subtotalAfterItemDisc > 0 && billDiscountAmount > 0
        ? (line.afterItemDisc / subtotalAfterItemDisc) * billDiscountAmount
        : 0;
    const effectiveLineNet = Math.max(0, line.afterItemDisc - shareOfBillDisc);
    line.effectiveUnitPrice = line.qty > 0 ? round2(effectiveLineNet / line.qty) : line.mrp;
    line.belowMinWarning = line.minPrice > 0 && line.effectiveUnitPrice < line.minPrice;
    line.doubleDiscountWarning = line.discountAmount > 0.005 && billDiscountAmount > 0.005;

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
    belowMinCount,
    doubleDiscountCount
  };
}

// ---------- THEME & LANGUAGE ----------
function initTheme() {
  const saved = safeGetStorage("sarthipos_theme", "light");
  applyTheme(saved);
}

function applyTheme(theme) {
  document.documentElement.setAttribute("data-theme", theme);
  safeSetStorage("sarthipos_theme", theme);
  const iconName = theme === "dark" ? "light_mode" : "dark_mode";
  const topIcon = document.getElementById("theme-icon");
  const authIcon = document.querySelector("#auth-theme-btn .material-symbols-rounded");
  if (topIcon) topIcon.textContent = iconName;
  if (authIcon) authIcon.textContent = iconName;
}

function toggleTheme() {
  const current = document.documentElement.getAttribute("data-theme");
  applyTheme(current === "dark" ? "light" : "dark");
}

function toggleLang() {
  setLang(getLang() === "en" ? "hi" : "en");
  renderShopPresetPicker();
  renderGooglePresetPicker();
  if (state.user) {
    renderAllViews();
  }
}

// ---------- AUTH & PRESET PICKERS ----------
function renderPresetGridInto(gridId, selectedId, onPick) {
  const grid = document.getElementById(gridId);
  if (!grid) return;
  const lang = getLang();
  grid.innerHTML = Object.values(SHOP_PRESETS)
    .map(
      (p) => `
      <button type="button" class="preset-card ${selectedId === p.id ? "selected" : ""}" data-preset="${p.id}">
        <span class="material-symbols-rounded">${p.icon}</span>
        <span class="preset-name">${esc(p.name[lang])}</span>
        <span class="preset-desc">${esc(p.desc[lang])}</span>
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
    await setDoc(
      doc(db, `stores/${uid}`),
      {
        ...fields,
        updatedAt: serverTimestamp()
      },
      { merge: true }
    );
  } catch (err) {
    console.warn("Store index sync skipped:", err?.message || err);
  }
}

async function seedNewStore(uid, shopName, shopType, userObj = null) {
  const preset = getPreset(shopType);
  const cleanName = (shopName || "").trim() || preset.name.en;
  const ownerEmail = userObj?.email || state.user?.email || "";
  const ownerName = userObj?.displayName || state.user?.displayName || "";
  const batch = writeBatch(db);

  batch.set(
    doc(db, `stores/${uid}`),
    {
      shopName: cleanName,
      shopType: preset.id,
      ownerEmail,
      ownerName,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    },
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

  batch.set(doc(db, `stores/${uid}/meta/taxonomy`), {
    groups: preset.groups
  });

  batch.set(
    doc(db, `stores/${uid}/meta/invoiceConfig`),
    getDefaultInvoiceConfig(cleanName)
  );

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

function reconcileCartWithStock() {
  for (const [id, entry] of Object.entries(state.cart)) {
    const it = state.items.find((x) => x.id === id);
    if (!it || round2(it.stock) <= 0) {
      delete state.cart[id];
    } else if (round2(entry.qty) > round2(it.stock)) {
      entry.qty = round2(it.stock);
      if (entry.isAutoAmount && it.autoDiscountType === "amount") {
        entry.discountVal = round2(round2(it.autoDiscountVal || 0) * entry.qty);
      }
    }
  }
}

async function attachStoreListenersAndEnter(user) {
  const uid = user.uid;
  const profileRef = doc(db, `stores/${uid}/meta/profile`);

  let directorySynced = false;
  state.unsubs.push(
    onSnapshot(profileRef, (snap) => {
      if (!snap.exists()) return;
      state.profile = snap.data();
      const preset = getPreset(state.profile.shopType);
      document.getElementById("top-shop-name").textContent = state.profile.shopName || "SarthiPOS";
      document.getElementById("top-shop-icon").textContent = preset.icon;
      if (!directorySynced) {
        directorySynced = true;
        syncStoreDirectoryDoc(uid, {
          shopName: state.profile.shopName || "SarthiPOS Store",
          shopType: state.profile.shopType || "custom",
          ownerEmail: user.email || state.profile.ownerEmail || "",
          ownerName: user.displayName || ""
        });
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
      const defaults = getDefaultInvoiceConfig(state.profile?.shopName);
      if (snap.exists()) {
        const d = snap.data();
        state.invoiceConfig = {
          ...defaults,
          ...d,
          discountPresets: parseDiscountPresets(d.discountPresets),
          toggles: { ...defaults.toggles, ...(d.toggles || {}) }
        };
      } else {
        state.invoiceConfig = defaults;
      }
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
      renderCart();
    })
  );

  document.getElementById("report-date-picker").value = state.reportDate;
  await loadDailyData(state.reportDate);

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
        // Superadmin signing in directly without a personal store -> open straight into Admin Portal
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

async function loadDailyData(dateStr) {
  if (!state.user) return;
  state.reportDate = dateStr;
  const uid = state.user.uid;

  try {
    const repSnap = await getDoc(doc(db, `stores/${uid}/dailyReports/${dateStr}`));
    state.dailyReport = repSnap.exists()
      ? repSnap.data()
      : { revenue: 0, orders: 0, cash: 0, upi: 0, card: 0, unitsSold: 0, totalDiscount: 0 };

    const q = query(collection(db, `stores/${uid}/sales`), where("date", "==", dateStr));
    const salesSnap = await getDocs(q);
    state.sales = salesSnap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));

    renderKPIs();
    renderSalesLog();
  } catch (err) {
    console.error("Daily data load error:", err);
    showToast(t("toastActionError"), true);
  }
}

// ---------- RENDER: HOME ----------
function renderKPIs() {
  const r = state.dailyReport || {};
  const rev = safeMoney(r.revenue);
  const cash = safeMoney(r.cash);
  const upi = safeMoney(r.upi);
  const card = safeMoney(r.card);
  const orders = Math.max(0, Math.round(Number(r.orders || 0)));
  const units = Math.max(0, round2(r.unitsSold || 0));

  document.getElementById("kpi-revenue").textContent = `₹${rev.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
  document.getElementById("kpi-units").textContent = `${units} ${t("unitsWord")}`;
  document.getElementById("kpi-orders").textContent = orders;
  document.getElementById("kpi-card-pay").textContent = `${t("cardLabel")}: ₹${card.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
  document.getElementById("kpi-cash-upi").textContent = `₹${cash.toLocaleString("en-IN", { maximumFractionDigits: 2 })} / ₹${upi.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

  const lowCount = state.items.filter((it) => Number(it.stock) <= Number(it.minStock ?? 5)).length;
  document.getElementById("kpi-low-stock").textContent = lowCount;
}

function renderChipBar(groupElId, subElId, filterObj, onChange) {
  const groups = Object.keys(state.taxonomy.groups || {});
  if (filterObj.group && !groups.includes(filterObj.group)) {
    filterObj.group = "";
    filterObj.subgroup = "";
  }

  const gEl = document.getElementById(groupElId);
  const sEl = document.getElementById(subElId);

  gEl.innerHTML =
    `<button type="button" class="chip ${filterObj.group === "" ? "active" : ""}" data-g="">${esc(t("allGroups"))}</button>` +
    groups
      .map(
        (g) => `<button type="button" class="chip ${filterObj.group === g ? "active" : ""}" data-g="${esc(g)}">${esc(g)}</button>`
      )
      .join("");

  gEl.querySelectorAll(".chip").forEach((btn) => {
    btn.addEventListener("click", () => {
      filterObj.group = btn.dataset.g;
      filterObj.subgroup = "";
      renderChipBar(groupElId, subElId, filterObj, onChange);
      onChange();
    });
  });

  const subs = filterObj.group ? state.taxonomy.groups[filterObj.group] || [] : [];
  if (filterObj.subgroup && !subs.includes(filterObj.subgroup)) {
    filterObj.subgroup = "";
  }

  if (subs.length > 0) {
    sEl.classList.remove("hidden");
    sEl.innerHTML =
      `<button type="button" class="chip ${filterObj.subgroup === "" ? "active" : ""}" data-s="">${esc(t("allSubgroups"))}</button>` +
      subs
        .map(
          (s) => `<button type="button" class="chip ${filterObj.subgroup === s ? "active" : ""}" data-s="${esc(s)}">${esc(s)}</button>`
        )
        .join("");

    sEl.querySelectorAll(".chip").forEach((btn) => {
      btn.addEventListener("click", () => {
        filterObj.subgroup = btn.dataset.s;
        renderChipBar(groupElId, subElId, filterObj, onChange);
        onChange();
      });
    });
  } else {
    sEl.classList.add("hidden");
    sEl.innerHTML = "";
  }
}

function filterItems(filterObj) {
  const q = filterObj.search.trim().toLowerCase();
  return state.items.filter((it) => {
    if (filterObj.group && it.group !== filterObj.group) return false;
    if (filterObj.subgroup && it.subgroup !== filterObj.subgroup) return false;
    if (filterObj.lowOnly && Number(it.stock) > Number(it.minStock ?? 5)) return false;
    if (q) {
      const hay = `${it.name} ${it.group} ${it.subgroup} ${it.sizeTag || ""}`.toLowerCase();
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
          <div class="item-price">₹${Number(it.price).toFixed(2)}<span style="font-size:0.75rem;font-weight:600;color:var(--md-on-surface-variant);">/${esc(it.unit || "pcs")}</span></div>
          <div style="display:flex;align-items:center;gap:6px;">
            ${stockBadgeHTML(it)}
            <button type="button" class="btn btn-tonal btn-sm restock-trigger" data-id="${it.id}">${esc(t("restockBtn"))}</button>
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
      return `
      <div class="sale-row">
        <div>
          <div style="font-weight:800;">${esc(s.invoiceNo)} • ₹${Number(s.total).toFixed(2)}${
            saved > 0 ? ` <span class="mini-tag disc-tag">−₹${saved.toFixed(2)}</span>` : ""
          }</div>
          <div style="font-size:0.8rem;color:var(--md-on-surface-variant);">
            ${esc(s.displayTime || s.date)} • ${esc(s.paymentMode)} • ${(s.items || []).length} ${esc(t("itemsWord"))}
            ${s.customerName ? ` • ${esc(s.customerName)}` : ""}
          </div>
        </div>
        <div style="display:flex;gap:8px;">
          <button type="button" class="btn btn-tonal btn-sm open-sale-inv" data-id="${s.id}">${esc(t("viewBill"))}</button>
          <button type="button" class="btn btn-danger btn-sm void-sale-btn" data-id="${s.id}">${esc(t("voidSale"))}</button>
        </div>
      </div>`;
    })
    .join("");

  container.querySelectorAll(".open-sale-inv").forEach((btn) => {
    btn.addEventListener("click", () => {
      const sale = state.sales.find((x) => x.id === btn.dataset.id);
      if (sale) openInvoiceModal(sale);
    });
  });

  container.querySelectorAll(".void-sale-btn").forEach((btn) => {
    btn.addEventListener("click", () => voidSale(btn.dataset.id, btn));
  });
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
      const oos = Number(it.stock) <= 0;
      const discTag = formatAutoDiscTag(it);
      return `
      <div class="item-card pos-tile ${inCartQty ? "in-cart" : ""} ${oos ? "oos" : ""}" data-id="${it.id}">
        ${inCartQty ? `<div class="cart-qty-badge ${state.lastTappedItemId === it.id ? "badge-bounce" : ""}">${inCartQty}</div>` : ""}
        <div>
          <div class="item-name">${esc(it.name)}</div>
          <div class="item-tags">
            ${it.subgroup ? `<span class="mini-tag">${esc(it.subgroup)}</span>` : ""}
            ${it.sizeTag ? `<span class="mini-tag">${esc(it.sizeTag)}</span>` : ""}
            ${discTag ? `<span class="mini-tag disc-tag">${esc(discTag)}</span>` : ""}
          </div>
        </div>
        <div class="item-foot">
          <div class="item-price">₹${Number(it.price).toFixed(2)}</div>
          ${stockBadgeHTML(it)}
        </div>
      </div>`;
    })
    .join("");

  grid.querySelectorAll(".pos-tile").forEach((tile) => {
    tile.addEventListener("click", () => addToCart(tile.dataset.id, 1));
  });
}

function addToCart(itemId, delta) {
  const item = state.items.find((x) => x.id === itemId);
  if (!item) return;
  const existing = state.cart[itemId];
  const current = existing ? round2(existing.qty) : 0;
  const avail = round2(item.stock);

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

  state.lastTappedItemId = itemId;
  if (next <= 0) {
    delete state.cart[itemId];
  } else if (!existing) {
    state.cart[itemId] = createInitialCartEntry(item, next);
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

function setCartQty(itemId, rawVal) {
  const item = state.items.find((x) => x.id === itemId);
  if (!item) return;
  const parsed = round2(rawVal);
  const avail = round2(item.stock);

  if (isNaN(parsed) || parsed <= 0) {
    delete state.cart[itemId];
  } else {
    const clamped = parsed > avail ? avail : parsed;
    if (parsed > avail) showToast(t("qtyExceedsStock"), true);
    if (!state.cart[itemId]) {
      state.cart[itemId] = createInitialCartEntry(item, clamped);
    } else {
      state.cart[itemId].qty = clamped;
      if (state.cart[itemId].isAutoAmount && item.autoDiscountType === "amount") {
        state.cart[itemId].discountVal = round2(round2(item.autoDiscountVal || 0) * clamped);
      }
    }
  }

  renderPosCatalog();
  renderCart();
}

function setItemDiscount(itemId, type, val) {
  const entry = state.cart[itemId];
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
              `<button type="button" class="preset-pct-btn item-disc-preset ${activePct === pct ? "active" : ""}" data-id="${
                item.id
              }" data-pct="${pct}">${pct === 0 ? "0" : `${pct}%`}</button>`
          )
          .join("");

        return `
        <div class="cart-line">
          <div class="cart-line-top">
            <div style="min-width:0;flex:1;">
              <div style="font-weight:700;font-size:0.9rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(item.name)}</div>
              <div style="font-size:0.78rem;color:var(--md-on-surface-variant);">
                ₹${mrp.toFixed(2)} × ${qty} =
                ${
                  discountAmount > 0.005
                    ? `<s style="opacity:0.65;">₹${lineMrp.toFixed(2)}</s> <strong style="color:var(--md-success);">₹${afterItemDisc.toFixed(2)}</strong>`
                    : `<strong>₹${lineMrp.toFixed(2)}</strong>`
                }
              </div>
            </div>
            <div class="stepper">
              <button type="button" class="step-btn cart-dec" data-id="${item.id}">−</button>
              <input type="number" class="cart-qty-input" data-id="${item.id}" value="${qty}" min="0" step="any" aria-label="Quantity" />
              <button type="button" class="step-btn cart-inc" data-id="${item.id}">+</button>
            </div>
          </div>

          <div class="cart-disc-row ${overridden ? "overridden" : ""}">
            <div class="cart-disc-controls">
              <span style="font-size:0.72rem;font-weight:700;color:var(--md-on-surface-variant);">${esc(t("itemDiscLabel"))}:</span>
              <div class="disc-mode-group">
                <button type="button" class="disc-mode-btn item-disc-mode ${entry.discountType === "percent" ? "active" : ""}" data-id="${item.id}" data-mode="percent">%</button>
                <button type="button" class="disc-mode-btn item-disc-mode ${entry.discountType === "amount" ? "active" : ""}" data-id="${item.id}" data-mode="amount">₹</button>
              </div>
              <input type="number" class="mini-disc-input item-disc-input" data-id="${item.id}" value="${round2(entry.discountVal)}" min="0" step="any" aria-label="Item Discount" />
              ${itemPresetBtns}
            </div>
          </div>

          ${
            overridden && round2(entry.discountVal) > 0
              ? `<div style="font-size:0.71rem;color:var(--md-on-surface-variant);margin-top:4px;font-style:italic;">${esc(t("overriddenByBillDisc"))}</div>`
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

  // Summary totals
  const hasAnyDisc = calc.totalDiscount > 0.005;
  document.getElementById("cart-mrp-row").classList.toggle("hidden", !hasAnyDisc);
  document.getElementById("cart-disc-row").classList.toggle("hidden", !hasAnyDisc);
  document.getElementById("pos-marked-total").textContent = `₹${calc.markedSubtotal.toFixed(2)}`;
  document.getElementById("pos-total-discount").textContent = `−₹${calc.totalDiscount.toFixed(2)}`;
  document.getElementById("pos-grand-total").textContent = `₹${calc.grandTotal.toFixed(2)}`;
  document.getElementById("complete-sale-btn").disabled = calc.lines.length === 0;

  // Double-discount banner
  const dblBanner = document.getElementById("pos-double-disc-banner");
  if (calc.doubleDiscountCount > 0) {
    dblBanner.classList.remove("hidden");
    document.getElementById("pos-double-disc-text").textContent = `${t("doubleDiscBannerTitle")} ${calc.doubleDiscountCount} ${t("doubleDiscBannerSuffix")}`;
  } else {
    dblBanner.classList.add("hidden");
  }

  // Below-min-price banner
  const minBanner = document.getElementById("pos-below-min-banner");
  if (calc.belowMinCount > 0) {
    minBanner.classList.remove("hidden");
    document.getElementById("pos-below-min-text").textContent = `${t("belowMinBannerTitle")} ${calc.belowMinCount} ${t("belowMinBannerSuffix")}`;
  } else {
    minBanner.classList.add("hidden");
  }

  // Mobile floating cart pill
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
  const calc = computeCartBreakdown();
  if (!calc.lines.length || !state.user) return;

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
    const prefix = state.invoiceConfig.prefix || "INV-";
    const nextNo = Math.max(1, Math.floor(Number(state.invoiceConfig.nextInvoiceNo || 1001)));
    const invoiceNo = `${prefix}${nextNo}`;

    const saleItems = calc.lines.map((line) => ({
      id: line.item.id,
      name: line.item.name,
      unit: line.item.unit || "pcs",
      sizeTag: line.item.sizeTag || "",
      qty: line.qty,
      mrp: line.mrp,
      price: line.mrp,
      minPrice: line.minPrice,
      lineMrp: line.lineMrp,
      discountType: line.discountType,
      discountVal: line.discountVal,
      discountAmount: line.discountAmount,
      lineTotal: line.afterItemDisc,
      netUnitPrice: line.effectiveUnitPrice,
      belowMinWarning: line.belowMinWarning,
      doubleDiscountWarning: line.doubleDiscountWarning
    }));

    const unitsCount = round2(saleItems.reduce((acc, x) => acc + x.qty, 0));
    const mode = ["Cash", "UPI", "Card"].includes(state.paymentMode) ? state.paymentMode : "Cash";
    const modeKey = mode.toLowerCase();

    const salePayload = {
      invoiceNo,
      date: today,
      displayTime: now.toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }),
      createdAtMs: now.getTime(),
      timestamp: serverTimestamp(),
      customerName: document.getElementById("pos-cust-name").value.trim(),
      customerPhone: document.getElementById("pos-cust-phone").value.trim(),
      items: saleItems,
      subtotal: calc.markedSubtotal,
      itemDiscountTotal: calc.itemDiscountTotal,
      billDiscountType: calc.billDiscountType,
      billDiscountVal: calc.billDiscountVal,
      billDiscountAmount: calc.billDiscountAmount,
      overrideItemDiscounts: calc.overrideItemDiscounts,
      totalDiscount: calc.totalDiscount,
      total: calc.grandTotal,
      paymentMode: mode
    };

    const batch = writeBatch(db);
    const saleRef = doc(collection(db, `stores/${uid}/sales`));
    batch.set(saleRef, salePayload);

    for (const line of saleItems) {
      batch.update(doc(db, `stores/${uid}/items/${line.id}`), {
        stock: increment(-line.qty),
        updatedAt: serverTimestamp()
      });
    }

    batch.set(
      doc(db, `stores/${uid}/dailyReports/${today}`),
      {
        revenue: increment(calc.grandTotal),
        orders: increment(1),
        [modeKey]: increment(calc.grandTotal),
        unitsSold: increment(unitsCount),
        totalDiscount: increment(calc.totalDiscount)
      },
      { merge: true }
    );

    batch.set(
      doc(db, `stores/${uid}/meta/invoiceConfig`),
      { nextInvoiceNo: increment(1) },
      { merge: true }
    );

    await batch.commit();

    // Reset cart & bill discount back to default single-discount mode
    state.cart = {};
    state.billDiscount = { type: "percent", val: 0, overrideItemDiscounts: true };
    document.getElementById("pos-cust-name").value = "";
    document.getElementById("pos-cust-phone").value = "";
    closeMobileCart();
    renderCart();
    renderPosCatalog();
    showToast(t("toastSaleDone"));

    if (state.reportDate === today) {
      await loadDailyData(today);
    }

    openInvoiceModal({ id: saleRef.id, ...salePayload });
  } catch (err) {
    console.error("Checkout failed:", err);
    showToast(err.message || t("toastActionError"), true);
    btn.disabled = Object.keys(state.cart).length === 0;
  }
}

async function voidSale(saleId, btnEl) {
  if (!confirm(t("confirmVoid"))) return;
  const sale = state.sales.find((x) => x.id === saleId);
  if (!sale || !state.user) return;

  if (btnEl) btnEl.disabled = true;

  try {
    const uid = state.user.uid;
    const batch = writeBatch(db);
    batch.delete(doc(db, `stores/${uid}/sales/${saleId}`));

    let unitsCount = 0;
    for (const line of sale.items || []) {
      const q = round2(line.qty || 0);
      unitsCount = round2(unitsCount + q);
      const exists = state.items.some((it) => it.id === line.id);
      if (exists && q > 0) {
        batch.update(doc(db, `stores/${uid}/items/${line.id}`), {
          stock: increment(q)
        });
      }
    }

    const rawMode = String(sale.paymentMode || "Cash").toLowerCase();
    const modeKey = ["cash", "upi", "card"].includes(rawMode) ? rawMode : "cash";
    const totalVal = round2(sale.total || 0);
    const discVal = round2(sale.totalDiscount || 0);

    batch.set(
      doc(db, `stores/${uid}/dailyReports/${sale.date}`),
      {
        revenue: increment(-totalVal),
        orders: increment(-1),
        [modeKey]: increment(-totalVal),
        unitsSold: increment(-unitsCount),
        totalDiscount: increment(-discVal)
      },
      { merge: true }
    );

    await batch.commit();
    showToast(t("toastSaleVoided"));
    await loadDailyData(state.reportDate);
  } catch (err) {
    console.error("Void sale failed:", err);
    showToast(err.message || t("toastActionError"), true);
    if (btnEl) btnEl.disabled = false;
  }
}

// ---------- RENDER: MANAGE (ITEMS & GROUPS) ----------
function renderManageItems() {
  const grid = document.getElementById("manage-items-grid");
  const q = state.manageSearch.trim().toLowerCase();
  const list = q
    ? state.items.filter((it) =>
        `${it.name} ${it.group} ${it.subgroup} ${it.sizeTag || ""}`.toLowerCase().includes(q)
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
      return `
      <div class="item-card">
        <div>
          <div class="item-name">${esc(it.name)}</div>
          <div class="item-tags">
            ${it.group ? `<span class="mini-tag">${esc(it.group)}</span>` : ""}
            ${it.subgroup ? `<span class="mini-tag">${esc(it.subgroup)}</span>` : ""}
            ${it.sizeTag ? `<span class="mini-tag">${esc(it.sizeTag)}</span>` : ""}
            ${minPrice > 0 ? `<span class="mini-tag min-tag">${esc(t("minPriceBadge"))} ₹${minPrice}</span>` : ""}
            ${discTag ? `<span class="mini-tag disc-tag">${esc(discTag)}</span>` : ""}
          </div>
        </div>
        <div class="item-foot">
          <div class="item-price">₹${Number(it.price).toFixed(2)}</div>
          <div style="display:flex;align-items:center;gap:6px;">
            ${stockBadgeHTML(it)}
            <button type="button" class="icon-btn edit-item-trigger" data-id="${it.id}" style="width:34px;height:34px;">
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

function renderGroupsManager() {
  const container = document.getElementById("groups-accordion");
  const groups = state.taxonomy.groups || {};
  const keys = Object.keys(groups);

  container.innerHTML = keys
    .map(
      (g) => `
      <div class="group-block">
        <div class="group-header">
          <span>${esc(g)}</span>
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
          <input type="text" class="sub-input" placeholder="${esc(t("newSubgroupPlaceholder"))}" style="padding:8px 12px;font-size:0.84rem;" />
          <button type="button" class="btn btn-tonal btn-sm add-sub-btn" data-g="${esc(g)}">+</button>
        </div>
      </div>`
    )
    .join("");

  container.querySelectorAll(".del-group-btn").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const currentKeys = Object.keys(state.taxonomy.groups || {});
      if (currentKeys.length <= 1) {
        showToast(t("toastKeepOneGroup"), true);
        return;
      }
      if (!confirm(t("confirmDeleteGroup"))) return;
      try {
        const updated = { ...state.taxonomy.groups };
        delete updated[btn.dataset.g];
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

async function saveTaxonomy(groupsObj) {
  await setDoc(doc(db, `stores/${state.user.uid}/meta/taxonomy`), { groups: groupsObj });
}

// ---------- MODALS: ITEM & RESTOCK ----------
function updateItemModalPricingHint() {
  const mrp = safeMoney(document.getElementById("item-price").value);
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

  const showHint = mrp > 0 && ((dType !== "none" && dVal > 0) || (minP > 0 && minP > mrp));
  if (!showHint) {
    hintBox.classList.add("hidden");
    return;
  }

  const belowMin = minP > 0 && net < minP;
  hintBox.className = `inline-hint-box ${belowMin ? "warn" : ""}`;
  hintBox.innerHTML = `<span>${esc(t("autoNetPreview"))}: <strong>₹${net.toFixed(2)}</strong></span>${
    belowMin ? `<span>⚠️ ${esc(t("minPriceWarnInline"))} (Min ₹${minP.toFixed(2)})</span>` : ""
  }`;
}

function populateItemDropdowns(selectedGroup = "", selectedSub = "") {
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
  const units = state.profile?.units?.length ? state.profile.units : preset.units;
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

  populateItemDropdowns(existing?.group || "", existing?.subgroup || "");

  document.getElementById("item-edit-id").value = existing ? existing.id : "";
  document.getElementById("item-name").value = existing ? existing.name : "";
  document.getElementById("item-price").value = existing ? existing.price : "";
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

// ---------- CUSTOMIZE INVOICE & PREVIEW ----------
function populateInvoiceForm() {
  const c = state.invoiceConfig;
  const tg = c.toggles || {};
  document.getElementById("inv-shop-name").value = c.shopName || "";
  document.getElementById("inv-tagline").value = c.tagline || "";
  document.getElementById("inv-address").value = c.address || "";
  document.getElementById("inv-phone").value = c.phone || "";
  document.getElementById("inv-gstin").value = c.gstin || "";
  document.getElementById("inv-upi").value = c.upiId || "";
  document.getElementById("inv-prefix").value = c.prefix || "INV-";
  document.getElementById("inv-next-no").value = c.nextInvoiceNo || 1001;
  document.getElementById("inv-disc-presets").value = parseDiscountPresets(c.discountPresets).join(", ");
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
  return {
    shopName: document.getElementById("inv-shop-name").value.trim(),
    tagline: document.getElementById("inv-tagline").value.trim(),
    address: document.getElementById("inv-address").value.trim(),
    phone: document.getElementById("inv-phone").value.trim(),
    gstin: document.getElementById("inv-gstin").value.trim(),
    upiId: document.getElementById("inv-upi").value.trim(),
    prefix: document.getElementById("inv-prefix").value.trim() || "INV-",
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
    invoiceNo: `${cfg.prefix || "INV-"}${cfg.nextInvoiceNo || 1001}`,
    displayTime: new Date().toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }),
    createdAtMs: Date.now(),
    customerName: "Rahul Verma",
    customerPhone: "9876543210",
    paymentMode: "UPI",
    items: [
      { name: "Sample Item A", qty: 2, unit: "pcs", mrp: 150, price: 150, lineMrp: 300, discountType: "percent", discountVal: 10, discountAmount: 30, lineTotal: 270 },
      { name: "Sample Item B", qty: 1, unit: "pkt", mrp: 100, price: 100, lineMrp: 100, discountType: "percent", discountVal: 0, discountAmount: 0, lineTotal: 100 }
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
  document.getElementById("invoice-live-preview").innerHTML = buildInvoiceHTML(getSampleSale(cfg), cfg);
}

function openInvoiceModal(sale, customConfig = null) {
  state.activeInvoiceSale = sale;
  state.activeInvoiceConfig = customConfig || state.invoiceConfig;
  document.getElementById("invoice-modal-preview").innerHTML = buildInvoiceHTML(sale, state.activeInvoiceConfig);
  document.getElementById("invoice-modal").classList.remove("hidden");
}

// ---------- CSV BACKUP (WITH SHOP NAME + DATE + TIME IN FILENAME) ----------
function downloadCSV(filename, rows) {
  const csv = rows
    .map((r) => r.map((cell) => `"${String(cell ?? "").replace(/"/g, '""')}"`).join(","))
    .join("\n");
  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}

// ---------- NAVIGATION & MOBILE CART ----------
function switchView(viewName) {
  if (viewName === "admin" && !isSuperAdminUser(state.user)) return;
  closeMobileCart();
  document.querySelectorAll(".view-section").forEach((s) => s.classList.add("hidden"));
  document.getElementById(`view-${viewName}`).classList.remove("hidden");
  document.querySelectorAll(".nav-item").forEach((b) => b.classList.toggle("active", b.dataset.view === viewName));
  if (viewName === "invoice") renderLiveInvoicePreview();
  if (viewName === "admin" && !state.admin.selectedUid) loadAdminShopsDirectory();
}

function openMobileCart() {
  const panel = document.getElementById("pos-cart-panel");
  panel.classList.remove("mobile-sheet-hidden");
  panel.classList.add("mobile-sheet-open");
  document.getElementById("mobile-cart-backdrop").classList.remove("hidden");
}

function closeMobileCart() {
  const panel = document.getElementById("pos-cart-panel");
  panel.classList.add("mobile-sheet-hidden");
  panel.classList.remove("mobile-sheet-open");
  document.getElementById("mobile-cart-backdrop").classList.add("hidden");
}

function renderAllViews() {
  renderKPIs();
  renderHomeFilters();
  renderHomeInventory();
  renderSalesLog();
  renderPosFilters();
  renderPosCatalog();
  renderCart();
  renderManageItems();
  renderGroupsManager();
  renderLiveInvoicePreview();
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
    state.admin.shops = snap.docs
      .map((d) => ({ uid: d.id, ...d.data() }))
      .sort((a, b) => (a.shopName || "").localeCompare(b.shopName || ""));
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
            <div class="shop-pill-icon"><span class="material-symbols-rounded">${preset.icon}</span></div>
            <div style="min-width:0;">
              <div style="font-weight:800;font-size:1rem;word-break:break-word;">${esc(s.shopName || "Unnamed Store")}</div>
              <div style="font-size:0.78rem;color:var(--md-on-surface-variant);word-break:break-all;">${esc(s.ownerEmail || s.uid)}</div>
            </div>
          </div>
          <div class="item-tags">
            <span class="mini-tag">${esc(preset.name[lang])}</span>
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
    state.admin.date = getLocalDateISO();
    state.admin.invSearch = "";
    document.getElementById("admin-inv-search").value = "";
    document.getElementById("admin-date-picker").value = state.admin.date;
    document.getElementById("admin-insp-shop-name").textContent = prof.shopName || "Store";
    document.getElementById("admin-insp-owner").textContent = `${prof.ownerEmail || dirMatch?.ownerEmail || ""} • UID: ${cleanUid}`;

    document.getElementById("admin-shops-list-wrap").classList.add("hidden");
    document.getElementById("admin-store-inspector").classList.remove("hidden");

    switchAdminSubtab("bills");
    await loadAdminStoreDay(state.admin.date);
    renderAdminStoreInventory();
    renderAdminStoreDetails();
  } catch (err) {
    console.error("Inspect store error:", err);
    const isPerm = err?.code === "permission-denied";
    showToast(isPerm ? t("adminPermissionDenied") : err.message || t("toastActionError"), true);
  }
}

async function loadAdminStoreDay(dateStr) {
  const uid = state.admin.selectedUid;
  if (!uid || !isSuperAdminUser(state.user)) return;
  state.admin.date = dateStr;

  try {
    const [repSnap, salesSnap] = await Promise.all([
      getDoc(doc(db, `stores/${uid}/dailyReports/${dateStr}`)),
      getDocs(query(collection(db, `stores/${uid}/sales`), where("date", "==", dateStr)))
    ]);

    state.admin.dailyReport = repSnap.exists()
      ? repSnap.data()
      : { revenue: 0, orders: 0, cash: 0, upi: 0, card: 0, unitsSold: 0 };

    state.admin.sales = salesSnap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));

    renderAdminInspectorKPIs();
    renderAdminSalesList();
  } catch (err) {
    console.error("Admin day load error:", err);
    showToast(err.message || t("toastActionError"), true);
  }
}

function renderAdminInspectorKPIs() {
  const r = state.admin.dailyReport || {};
  const rev = safeMoney(r.revenue);
  const cash = safeMoney(r.cash);
  const upi = safeMoney(r.upi);
  const card = safeMoney(r.card);
  const orders = Math.max(0, Math.round(Number(r.orders || 0)));
  const units = Math.max(0, round2(r.unitsSold || 0));
  const lowCount = state.admin.items.filter((it) => Number(it.stock) <= Number(it.minStock ?? 5)).length;

  document.getElementById("admin-kpi-revenue").textContent = `₹${rev.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
  document.getElementById("admin-kpi-units").textContent = `${units} ${t("unitsWord")}`;
  document.getElementById("admin-kpi-orders").textContent = orders;
  document.getElementById("admin-kpi-card").textContent = `${t("cardLabel")}: ₹${card.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
  document.getElementById("admin-kpi-cash-upi").textContent = `₹${cash.toLocaleString("en-IN", { maximumFractionDigits: 2 })} / ₹${upi.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
  document.getElementById("admin-kpi-low-stock").textContent = lowCount;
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
      return `
      <div class="sale-row">
        <div>
          <div style="font-weight:800;">${esc(s.invoiceNo)} • ₹${Number(s.total).toFixed(2)}${
            saved > 0 ? ` <span class="mini-tag disc-tag">−₹${saved.toFixed(2)}</span>` : ""
          }</div>
          <div style="font-size:0.8rem;color:var(--md-on-surface-variant);">
            ${esc(s.displayTime || s.date)} • ${esc(s.paymentMode)} • ${(s.items || []).length} ${esc(t("itemsWord"))}
            ${s.customerName ? ` • ${esc(s.customerName)}` : ""}
          </div>
        </div>
        <button type="button" class="btn btn-tonal btn-sm admin-open-bill" data-id="${s.id}">${esc(t("viewBill"))}</button>
      </div>`;
    })
    .join("");

  container.querySelectorAll(".admin-open-bill").forEach((btn) => {
    btn.addEventListener("click", () => {
      const sale = state.admin.sales.find((x) => x.id === btn.dataset.id);
      if (sale) openInvoiceModal(sale, state.admin.invoiceConfig);
    });
  });
}

function renderAdminStoreInventory() {
  const grid = document.getElementById("admin-inventory-grid");
  const q = state.admin.invSearch.trim().toLowerCase();
  const list = q
    ? state.admin.items.filter((it) =>
        `${it.name} ${it.group} ${it.subgroup} ${it.sizeTag || ""}`.toLowerCase().includes(q)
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
      return `
      <div class="item-card">
        <div>
          <div class="item-name">${esc(it.name)}</div>
          <div class="item-tags">
            ${it.group ? `<span class="mini-tag">${esc(it.group)}</span>` : ""}
            ${it.subgroup ? `<span class="mini-tag">${esc(it.subgroup)}</span>` : ""}
            ${it.sizeTag ? `<span class="mini-tag">${esc(it.sizeTag)}</span>` : ""}
            ${minPrice > 0 ? `<span class="mini-tag min-tag">${esc(t("minPriceBadge"))} ₹${minPrice}</span>` : ""}
            ${discTag ? `<span class="mini-tag disc-tag">${esc(discTag)}</span>` : ""}
          </div>
        </div>
        <div class="item-foot">
          <div class="item-price">₹${Number(it.price).toFixed(2)}<span style="font-size:0.75rem;font-weight:600;color:var(--md-on-surface-variant);">/${esc(it.unit || "pcs")}</span></div>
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
      <div class="admin-detail-tile"><div class="label">${esc(t("selectShopType"))}</div><div class="val">${esc(preset.name[lang])}</div></div>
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
  document.getElementById("theme-toggle-btn").addEventListener("click", toggleTheme);
  document.getElementById("auth-theme-btn").addEventListener("click", toggleTheme);
  document.getElementById("lang-toggle-btn").addEventListener("click", toggleLang);
  document.getElementById("auth-lang-btn").addEventListener("click", toggleLang);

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
        if (shopName) {
          state.pendingSignup = { shopName, shopType: state.selectedPreset };
        }
      } else {
        state.pendingSignup = null;
      }
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: "select_account" });
      await signInWithPopup(auth, provider);
    } catch (err) {
      state.pendingSignup = null;
      if (err?.code === "auth/popup-closed-by-user" || err?.code === "auth/cancelled-popup-request") {
        return;
      }
      if (err?.code === "auth/popup-blocked") {
        try {
          const provider = new GoogleAuthProvider();
          await signInWithRedirect(auth, provider);
          return;
        } catch (redirErr) {
          errEl.textContent = redirErr.message.replace("Firebase:", "").trim();
          return;
        }
      }
      if (err?.code === "auth/operation-not-allowed") {
        errEl.textContent = t("toastGoogleNotEnabled");
      } else {
        errEl.textContent = err.message.replace("Firebase:", "").trim();
      }
    } finally {
      btn.disabled = false;
    }
  });

  // First-time Google Store Setup submission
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
      console.error("Google store setup error:", err);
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
    state.invoiceConfig = getDefaultInvoiceConfig();
    state.items = [];
    state.sales = [];
    state.dailyReport = { revenue: 0, orders: 0, cash: 0, upi: 0, card: 0, unitsSold: 0, totalDiscount: 0 };
    state.reportDate = getLocalDateISO();
    state.homeFilter = { search: "", group: "", subgroup: "", lowOnly: false };
    state.posFilter = { search: "", group: "", subgroup: "" };
    state.manageSearch = "";
    state.cart = {};
    state.billDiscount = { type: "percent", val: 0, overrideItemDiscounts: true };
    state.activeInvoiceSale = null;

    ["home-search", "pos-search", "manage-search", "pos-cust-name", "pos-cust-phone", "auth-password"].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.value = "";
    });
    document.getElementById("home-low-stock-chip")?.classList.remove("active");
    ["item-modal", "restock-modal", "invoice-modal", "google-setup-modal"].forEach((id) => {
      document.getElementById(id)?.classList.add("hidden");
    });
    state.admin.shops = [];
    state.admin.selectedUid = null;
    state.admin.items = [];
    state.admin.sales = [];
    closeAdminStoreInspector();
    document.getElementById("nav-admin-btn").classList.add("hidden");
    switchView("home");
  }

  document.getElementById("logout-btn").addEventListener("click", async () => {
    resetAppState();
    await signOut(auth);
  });

  ["item-modal", "restock-modal", "invoice-modal"].forEach((id) => {
    const backdrop = document.getElementById(id);
    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) backdrop.classList.add("hidden");
    });
  });

  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    ["item-modal", "restock-modal", "invoice-modal"].forEach((id) => {
      document.getElementById(id)?.classList.add("hidden");
    });
    closeMobileCart();
  });

  document.querySelectorAll(".nav-item").forEach((btn) => {
    btn.addEventListener("click", () => switchView(btn.dataset.view));
  });

  // Home filters & Daily Report PDF Download
  document.getElementById("report-date-picker").addEventListener("change", (e) => {
    if (e.target.value) loadDailyData(e.target.value);
  });
  document.getElementById("download-daily-report-pdf-btn").addEventListener("click", (e) => {
    const lowStockItems = state.items.filter((it) => Number(it.stock) <= Number(it.minStock ?? 5));
    downloadDailyReportPDF(
      {
        date: state.reportDate,
        dailyReport: state.dailyReport,
        sales: state.sales,
        lowStockItems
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

  // POS filters & controls
  document.getElementById("pos-search").addEventListener("input", (e) => {
    state.posFilter.search = e.target.value;
    renderPosCatalog();
  });

  // Overall Bill Discount controls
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

  document.querySelectorAll(".pay-pill").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.paymentMode = btn.dataset.pay;
      document.querySelectorAll(".pay-pill").forEach((x) => x.classList.toggle("active", x === btn));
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

  ["item-price", "item-min-price", "item-auto-disc-type", "item-auto-disc-val"].forEach((id) => {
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
        group: document.getElementById("item-group").value,
        subgroup: document.getElementById("item-subgroup").value,
        price: safeMoney(document.getElementById("item-price").value),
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
      showToast(t("toastItemSaved"));
    } catch (err) {
      console.error("Save item error:", err);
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

  // CSV Exports (with Shop Name + Date + Time in Filename)
  document.getElementById("export-inv-csv-btn").addEventListener("click", () => {
    const rows = [
      ["Name", "Group", "Subgroup", "Size/Tag", "ListingPrice_MRP", "MinSellingPrice", "AutoDiscountType", "AutoDiscountVal", "Unit", "Stock", "MinStock"],
      ...state.items.map((i) => [
        i.name,
        i.group,
        i.subgroup,
        i.sizeTag || "",
        i.price,
        i.minPrice || 0,
        i.autoDiscountType || "none",
        i.autoDiscountVal || 0,
        i.unit,
        i.stock,
        i.minStock
      ])
    ];
    const fname = buildStampedFilename(getActiveShopName(), "Inventory", "csv");
    downloadCSV(fname, rows);
  });

  document.getElementById("export-sales-csv-btn").addEventListener("click", () => {
    const rows = [
      ["InvoiceNo", "Date", "Time", "Customer", "Phone", "PaymentMode", "MarkedTotal_MRP", "TotalDiscount", "NetTotal", "Items"],
      ...state.sales.map((s) => [
        s.invoiceNo,
        s.date,
        s.displayTime,
        s.customerName || "",
        s.customerPhone || "",
        s.paymentMode,
        s.subtotal ?? s.total,
        s.totalDiscount ?? 0,
        s.total,
        (s.items || []).map((x) => `${x.name} x${x.qty} (MRP:${x.mrp ?? x.price})`).join(" | ")
      ])
    ];
    const fname = buildStampedFilename(getActiveShopName(), `Sales-${state.reportDate}`, "csv");
    downloadCSV(fname, rows);
  });

  // Customize Invoice & Preset Discounts form
  const invForm = document.getElementById("invoice-config-form");
  invForm.addEventListener("input", renderLiveInvoicePreview);
  invForm.addEventListener("change", renderLiveInvoicePreview);
  invForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const saveBtn = document.getElementById("save-invoice-btn");
    saveBtn.disabled = true;
    try {
      const cfg = readInvoiceForm();
      await setDoc(doc(db, `stores/${state.user.uid}/meta/invoiceConfig`), cfg, { merge: true });
      if (cfg.shopName) {
        syncStoreDirectoryDoc(state.user.uid, { shopName: cfg.shopName });
      }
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

  // Invoice Modal Actions
  document.getElementById("close-invoice-modal").addEventListener("click", () => {
    document.getElementById("invoice-modal").classList.add("hidden");
  });
  document.getElementById("modal-whatsapp-btn").addEventListener("click", (e) => {
    if (state.activeInvoiceSale) {
      shareInvoiceWhatsApp(state.activeInvoiceSale, state.activeInvoiceConfig || state.invoiceConfig, showToast, e.currentTarget);
    }
  });
  document.getElementById("modal-download-pdf-btn").addEventListener("click", (e) => {
    if (state.activeInvoiceSale) {
      downloadInvoicePDF(state.activeInvoiceSale, state.activeInvoiceConfig || state.invoiceConfig, showToast, e.currentTarget);
    }
  });
  document.getElementById("modal-print-btn").addEventListener("click", () => {
    if (state.activeInvoiceSale) printInvoice(state.activeInvoiceSale, state.activeInvoiceConfig || state.invoiceConfig);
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
  document.getElementById("admin-date-picker").addEventListener("change", (e) => {
    if (e.target.value) loadAdminStoreDay(e.target.value);
  });
  document.getElementById("admin-download-report-btn").addEventListener("click", (e) => {
    if (!state.admin.selectedUid) return;
    const lowStockItems = state.admin.items.filter((it) => Number(it.stock) <= Number(it.minStock ?? 5));
    downloadDailyReportPDF(
      {
        date: state.admin.date,
        dailyReport: state.admin.dailyReport,
        sales: state.admin.sales,
        lowStockItems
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
      ["Name", "Group", "Subgroup", "Size/Tag", "ListingPrice_MRP", "MinSellingPrice", "AutoDiscountType", "AutoDiscountVal", "Unit", "Stock", "MinStock"],
      ...state.admin.items.map((i) => [
        i.name, i.group, i.subgroup, i.sizeTag || "", i.price, i.minPrice || 0,
        i.autoDiscountType || "none", i.autoDiscountVal || 0, i.unit, i.stock, i.minStock
      ])
    ];
    downloadCSV(buildStampedFilename(shopName, "Inventory", "csv"), rows);
  });
  document.getElementById("admin-export-sales-csv-btn").addEventListener("click", () => {
    if (!state.admin.selectedUid) return;
    const shopName = state.admin.invoiceConfig?.shopName || state.admin.profile?.shopName || "Store";
    const rows = [
      ["InvoiceNo", "Date", "Time", "Customer", "Phone", "PaymentMode", "MarkedTotal_MRP", "TotalDiscount", "NetTotal", "Items"],
      ...state.admin.sales.map((s) => [
        s.invoiceNo, s.date, s.displayTime, s.customerName || "", s.customerPhone || "",
        s.paymentMode, s.subtotal ?? s.total, s.totalDiscount ?? 0, s.total,
        (s.items || []).map((x) => `${x.name} x${x.qty} (MRP:${x.mrp ?? x.price})`).join(" | ")
      ])
    ];
    downloadCSV(buildStampedFilename(shopName, `Sales-${state.admin.date}`, "csv"), rows);
  });
}

// ---------- INIT ----------
initTheme();
setLang(getLang());
renderShopPresetPicker();
renderGooglePresetPicker();
wireEvents();

if (!isFirebaseConfigured()) {
  document.getElementById("config-warning").classList.remove("hidden");
} else {
  // Handle redirect-based Google sign-in fallback silently if triggered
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
      state.billDiscount = { type: "percent", val: 0, overrideItemDiscounts: true };
      document.getElementById("google-setup-modal").classList.add("hidden");
      document.getElementById("app-shell").classList.add("hidden");
      document.getElementById("auth-screen").classList.remove("hidden");
    }
  });
}
