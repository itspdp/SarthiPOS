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
import { SHOP_PRESETS, getPreset } from "./presets.js";
import { getLang, setLang, t, applyTranslations } from "./i18n.js";
import {
  getDefaultInvoiceConfig,
  buildInvoiceHTML,
  downloadInvoicePDF,
  shareInvoiceWhatsApp,
  printInvoice
} from "./invoice.js";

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
    // Ignore storage quota / privacy mode errors
  }
}

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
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

// ---------- APP STATE ----------
const state = {
  user: null,
  activeSessionUid: null,
  pendingSignup: null, // Holds { shopName, shopType } to avoid signup/onAuthStateChanged race condition
  authMode: "login",
  selectedPreset: "kirana",
  profile: null,
  taxonomy: { groups: {} },
  invoiceConfig: getDefaultInvoiceConfig(),
  items: [],
  sales: [],
  dailyReport: { revenue: 0, orders: 0, cash: 0, upi: 0, card: 0, unitsSold: 0 },
  reportDate: getLocalDateISO(),
  homeFilter: { search: "", group: "", subgroup: "", lowOnly: false },
  posFilter: { search: "", group: "", subgroup: "" },
  manageSearch: "",
  cart: {}, // { itemId: qty }
  paymentMode: "Cash",
  activeInvoiceSale: null,
  lastTappedItemId: null,
  unsubs: []
};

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
  if (state.user) {
    renderAllViews();
  }
}

// ---------- AUTH & PRESET PICKER ----------
function renderShopPresetPicker() {
  const grid = document.getElementById("shop-preset-grid");
  if (!grid) return;
  const lang = getLang();
  grid.innerHTML = Object.values(SHOP_PRESETS)
    .map(
      (p) => `
      <button type="button" class="preset-card ${state.selectedPreset === p.id ? "selected" : ""}" data-preset="${p.id}">
        <span class="material-symbols-rounded">${p.icon}</span>
        <span class="preset-name">${esc(p.name[lang])}</span>
        <span class="preset-desc">${esc(p.desc[lang])}</span>
      </button>`
    )
    .join("");

  grid.querySelectorAll(".preset-card").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.selectedPreset = btn.dataset.preset;
      renderShopPresetPicker();
    });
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

async function seedNewStore(uid, shopName, shopType) {
  const preset = getPreset(shopType);
  const cleanName = (shopName || "").trim() || preset.name.en;
  const batch = writeBatch(db);

  batch.set(doc(db, `stores/${uid}/meta/profile`), {
    shopName: cleanName,
    shopType: preset.id,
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

async function startStoreSession(user) {
  if (state.activeSessionUid === user.uid) return;
  state.activeSessionUid = user.uid;
  state.user = user;
  clearListeners();
  const uid = user.uid;

  try {
    const profileRef = doc(db, `stores/${uid}/meta/profile`);
    const profileSnap = await getDoc(profileRef);
    if (!profileSnap.exists()) {
      const pending = state.pendingSignup;
      state.pendingSignup = null;
      await seedNewStore(
        uid,
        pending?.shopName || "SarthiPOS Store",
        pending?.shopType || "custom"
      );
    } else {
      state.pendingSignup = null;
    }

    // Profile listener
    state.unsubs.push(
      onSnapshot(profileRef, (snap) => {
        if (!snap.exists()) return;
        state.profile = snap.data();
        const preset = getPreset(state.profile.shopType);
        document.getElementById("top-shop-name").textContent = state.profile.shopName || "SarthiPOS";
        document.getElementById("top-shop-icon").textContent = preset.icon;
      })
    );

    // Taxonomy listener (1 doc)
    state.unsubs.push(
      onSnapshot(doc(db, `stores/${uid}/meta/taxonomy`), (snap) => {
        state.taxonomy = snap.exists() ? snap.data() : { groups: { General: ["Regular Items"] } };
        renderHomeFilters();
        renderPosFilters();
        renderGroupsManager();
      })
    );

    // Invoice config listener (1 doc)
    state.unsubs.push(
      onSnapshot(doc(db, `stores/${uid}/meta/invoiceConfig`), (snap) => {
        state.invoiceConfig = snap.exists()
          ? { ...getDefaultInvoiceConfig(), ...snap.data() }
          : getDefaultInvoiceConfig(state.profile?.shopName);
        const invFormEl = document.getElementById("invoice-config-form");
        if (!invFormEl || !invFormEl.contains(document.activeElement)) {
          populateInvoiceForm();
          renderLiveInvoicePreview();
        }
      })
    );

    // Inventory items listener
    state.unsubs.push(
      onSnapshot(collection(db, `stores/${uid}/items`), (snap) => {
        state.items = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .sort((a, b) => (a.name || "").localeCompare(b.name || ""));
        renderKPIs();
        renderHomeInventory();
        renderPosCatalog();
        renderManageItems();
        renderCart();
      })
    );

    document.getElementById("report-date-picker").value = state.reportDate;
    await loadDailyData(state.reportDate);

    document.getElementById("auth-screen").classList.add("hidden");
    document.getElementById("app-shell").classList.remove("hidden");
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
      : { revenue: 0, orders: 0, cash: 0, upi: 0, card: 0, unitsSold: 0 };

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
    .map(
      (it) => `
      <div class="item-card">
        <div>
          <div class="item-name">${esc(it.name)}</div>
          <div class="item-tags">
            ${it.group ? `<span class="mini-tag">${esc(it.group)}</span>` : ""}
            ${it.subgroup ? `<span class="mini-tag">${esc(it.subgroup)}</span>` : ""}
            ${it.sizeTag ? `<span class="mini-tag">${esc(it.sizeTag)}</span>` : ""}
          </div>
        </div>
        <div class="item-foot">
          <div class="item-price">₹${Number(it.price).toFixed(2)}<span style="font-size:0.75rem;font-weight:600;color:var(--md-on-surface-variant);">/${esc(it.unit || "pcs")}</span></div>
          <div style="display:flex;align-items:center;gap:6px;">
            ${stockBadgeHTML(it)}
            <button type="button" class="btn btn-tonal btn-sm restock-trigger" data-id="${it.id}">${esc(t("restockBtn"))}</button>
          </div>
        </div>
      </div>`
    )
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
    .map(
      (s) => `
      <div class="sale-row">
        <div>
          <div style="font-weight:800;">${esc(s.invoiceNo)} • ₹${Number(s.total).toFixed(2)}</div>
          <div style="font-size:0.8rem;color:var(--md-on-surface-variant);">
            ${esc(s.displayTime || s.date)} • ${esc(s.paymentMode)} • ${(s.items || []).length} ${esc(t("itemsWord"))}
            ${s.customerName ? ` • ${esc(s.customerName)}` : ""}
          </div>
        </div>
        <div style="display:flex;gap:8px;">
          <button type="button" class="btn btn-tonal btn-sm open-sale-inv" data-id="${s.id}">${esc(t("viewBill"))}</button>
          <button type="button" class="btn btn-danger btn-sm void-sale-btn" data-id="${s.id}">${esc(t("voidSale"))}</button>
        </div>
      </div>`
    )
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

// ---------- RENDER: POS & CART ----------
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
      const inCartQty = state.cart[it.id] || 0;
      const oos = Number(it.stock) <= 0;
      return `
      <div class="item-card pos-tile ${inCartQty ? "in-cart" : ""} ${oos ? "oos" : ""}" data-id="${it.id}">
        ${inCartQty ? `<div class="cart-qty-badge ${state.lastTappedItemId === it.id ? "badge-bounce" : ""}">${inCartQty}</div>` : ""}
        <div>
          <div class="item-name">${esc(it.name)}</div>
          <div class="item-tags">
            ${it.subgroup ? `<span class="mini-tag">${esc(it.subgroup)}</span>` : ""}
            ${it.sizeTag ? `<span class="mini-tag">${esc(it.sizeTag)}</span>` : ""}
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
  const current = state.cart[itemId] || 0;
  const avail = round2(item.stock);

  if (delta > 0 && avail <= 0) {
    showToast(t("outOfStockAlert"), true);
    return;
  }

  let next = round2(current + delta);
  // If fractional stock remains (e.g. 0.5 kg), allow adding the exact remainder on tap
  if (delta > 0 && next > avail && current < avail) {
    next = avail;
  } else if (next > avail) {
    showToast(t("qtyExceedsStock"), true);
    return;
  }

  state.lastTappedItemId = itemId;
  if (next <= 0) {
    delete state.cart[itemId];
  } else {
    state.cart[itemId] = next;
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
  } else if (parsed > avail) {
    showToast(t("qtyExceedsStock"), true);
    state.cart[itemId] = avail;
  } else {
    state.cart[itemId] = parsed;
  }

  renderPosCatalog();
  renderCart();
}

function renderCart() {
  const listEl = document.getElementById("pos-cart-items");
  const entries = Object.entries(state.cart)
    .map(([id, qty]) => ({ item: state.items.find((x) => x.id === id), qty }))
    .filter((e) => e.item);

  let total = 0;
  let totalQty = 0;

  if (!entries.length) {
    listEl.innerHTML = `<p style="color:var(--md-on-surface-variant);font-size:0.86rem;padding:12px 0;">${esc(t("cartEmpty"))}</p>`;
  } else {
    listEl.innerHTML = entries
      .map(({ item, qty }) => {
        const line = round2(Number(item.price) * qty);
        total = round2(total + line);
        totalQty = round2(totalQty + qty);
        return `
        <div class="cart-line">
          <div style="min-width:0;flex:1;">
            <div style="font-weight:700;font-size:0.9rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(item.name)}</div>
            <div style="font-size:0.78rem;color:var(--md-on-surface-variant);">₹${Number(item.price).toFixed(2)} × ${qty} = <strong>₹${line.toFixed(2)}</strong></div>
          </div>
          <div class="stepper">
            <button type="button" class="step-btn cart-dec" data-id="${item.id}">−</button>
            <input type="number" class="cart-qty-input" data-id="${item.id}" value="${qty}" min="0" step="any" aria-label="Quantity" />
            <button type="button" class="step-btn cart-inc" data-id="${item.id}">+</button>
          </div>
        </div>`;
      })
      .join("");

    listEl.querySelectorAll(".cart-dec").forEach((b) => b.addEventListener("click", () => addToCart(b.dataset.id, -1)));
    listEl.querySelectorAll(".cart-inc").forEach((b) => b.addEventListener("click", () => addToCart(b.dataset.id, 1)));
    listEl.querySelectorAll(".cart-qty-input").forEach((inp) =>
      inp.addEventListener("change", () => setCartQty(inp.dataset.id, inp.value))
    );
  }

  document.getElementById("pos-grand-total").textContent = `₹${total.toFixed(2)}`;
  document.getElementById("complete-sale-btn").disabled = entries.length === 0;

  const fab = document.getElementById("mobile-cart-fab");
  if (entries.length > 0) {
    fab.classList.remove("hidden");
    document.getElementById("mobile-cart-summary").textContent = `${totalQty} ${t("itemsWord")} • ₹${total.toFixed(2)}`;
  } else {
    fab.classList.add("hidden");
    closeMobileCart();
  }
}

async function completeSale() {
  const entries = Object.entries(state.cart)
    .map(([id, qty]) => ({ item: state.items.find((x) => x.id === id), qty }))
    .filter((e) => e.item);
  if (!entries.length || !state.user) return;

  const btn = document.getElementById("complete-sale-btn");
  btn.disabled = true;

  try {
    const uid = state.user.uid;
    const today = getLocalDateISO();
    const now = new Date();
    const prefix = state.invoiceConfig.prefix || "INV-";
    const nextNo = Math.max(1, Math.floor(Number(state.invoiceConfig.nextInvoiceNo || 1001)));
    const invoiceNo = `${prefix}${nextNo}`;

    const saleItems = entries.map(({ item, qty }) => ({
      id: item.id,
      name: item.name,
      unit: item.unit || "pcs",
      sizeTag: item.sizeTag || "",
      qty: round2(qty),
      price: round2(item.price),
      lineTotal: round2(Number(item.price) * qty)
    }));

    const total = round2(saleItems.reduce((acc, x) => acc + x.lineTotal, 0));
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
      total,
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
        revenue: increment(total),
        orders: increment(1),
        [modeKey]: increment(total),
        unitsSold: increment(unitsCount)
      },
      { merge: true }
    );

    batch.set(
      doc(db, `stores/${uid}/meta/invoiceConfig`),
      { nextInvoiceNo: increment(1) },
      { merge: true }
    );

    await batch.commit();

    state.cart = {};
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

    batch.set(
      doc(db, `stores/${uid}/dailyReports/${sale.date}`),
      {
        revenue: increment(-totalVal),
        orders: increment(-1),
        [modeKey]: increment(-totalVal),
        unitsSold: increment(-unitsCount)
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
    .map(
      (it) => `
      <div class="item-card">
        <div>
          <div class="item-name">${esc(it.name)}</div>
          <div class="item-tags">
            ${it.group ? `<span class="mini-tag">${esc(it.group)}</span>` : ""}
            ${it.subgroup ? `<span class="mini-tag">${esc(it.subgroup)}</span>` : ""}
            ${it.sizeTag ? `<span class="mini-tag">${esc(it.sizeTag)}</span>` : ""}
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
      </div>`
    )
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
function populateItemDropdowns(selectedGroup = "", selectedSub = "") {
  let groups = Object.keys(state.taxonomy.groups || {});
  if (!groups.length) {
    groups = ["General"];
  }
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
  document.getElementById("item-stock").value = existing ? existing.stock : "";
  document.getElementById("item-min-stock").value = existing ? existing.minStock ?? 5 : 5;
  document.getElementById("item-size-tag").value = existing ? existing.sizeTag || "" : "";
  if (existing?.unit) document.getElementById("item-unit").value = existing.unit;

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
  document.getElementById("inv-footer").value = c.footerNote || "";

  document.getElementById("tg-tagline").checked = tg.tagline !== false;
  document.getElementById("tg-address").checked = tg.address !== false;
  document.getElementById("tg-phone").checked = tg.phone !== false;
  document.getElementById("tg-gstin").checked = Boolean(tg.gstin);
  document.getElementById("tg-upi").checked = tg.upiId !== false;
  document.getElementById("tg-customer").checked = tg.customer !== false;
  document.getElementById("tg-payment").checked = tg.payment !== false;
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
    footerNote: document.getElementById("inv-footer").value.trim(),
    toggles: {
      tagline: document.getElementById("tg-tagline").checked,
      address: document.getElementById("tg-address").checked,
      phone: document.getElementById("tg-phone").checked,
      gstin: document.getElementById("tg-gstin").checked,
      upiId: document.getElementById("tg-upi").checked,
      customer: document.getElementById("tg-customer").checked,
      payment: document.getElementById("tg-payment").checked,
      footer: document.getElementById("tg-footer").checked
    }
  };
}

function getSampleSale(cfg) {
  return {
    invoiceNo: `${cfg.prefix || "INV-"}${cfg.nextInvoiceNo || 1001}`,
    displayTime: new Date().toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }),
    customerName: "Rahul Verma",
    customerPhone: "9876543210",
    paymentMode: "UPI",
    items: [
      { name: "Sample Item A", qty: 2, unit: "pcs", price: 120, lineTotal: 240 },
      { name: "Sample Item B", qty: 1, unit: "pkt", price: 85, lineTotal: 85 }
    ],
    total: 325
  };
}

function renderLiveInvoicePreview() {
  const cfg = readInvoiceForm();
  document.getElementById("invoice-live-preview").innerHTML = buildInvoiceHTML(getSampleSale(cfg), cfg);
}

function openInvoiceModal(sale) {
  state.activeInvoiceSale = sale;
  document.getElementById("invoice-modal-preview").innerHTML = buildInvoiceHTML(sale, state.invoiceConfig);
  document.getElementById("invoice-modal").classList.remove("hidden");
}

// ---------- CSV BACKUP ----------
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
  closeMobileCart();
  document.querySelectorAll(".view-section").forEach((s) => s.classList.add("hidden"));
  document.getElementById(`view-${viewName}`).classList.remove("hidden");
  document.querySelectorAll(".nav-item").forEach((b) => b.classList.toggle("active", b.dataset.view === viewName));
  if (viewName === "invoice") renderLiveInvoicePreview();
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
}

// ---------- EVENT LISTENERS & BOOTSTRAP ----------
function wireEvents() {
  document.getElementById("theme-toggle-btn").addEventListener("click", toggleTheme);
  document.getElementById("auth-theme-btn").addEventListener("click", toggleTheme);
  document.getElementById("lang-toggle-btn").addEventListener("click", toggleLang);
  document.getElementById("auth-lang-btn").addEventListener("click", toggleLang);

  document.getElementById("tab-login-btn").addEventListener("click", () => switchAuthMode("login"));
  document.getElementById("tab-signup-btn").addEventListener("click", () => switchAuthMode("signup"));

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

  function resetAppState() {
    clearListeners();
    state.user = null;
    state.activeSessionUid = null;
    state.pendingSignup = null;
    state.profile = null;
    state.taxonomy = { groups: {} };
    state.invoiceConfig = getDefaultInvoiceConfig();
    state.items = [];
    state.sales = [];
    state.dailyReport = { revenue: 0, orders: 0, cash: 0, upi: 0, card: 0, unitsSold: 0 };
    state.reportDate = getLocalDateISO();
    state.homeFilter = { search: "", group: "", subgroup: "", lowOnly: false };
    state.posFilter = { search: "", group: "", subgroup: "" };
    state.manageSearch = "";
    state.cart = {};
    state.activeInvoiceSale = null;

    ["home-search", "pos-search", "manage-search", "pos-cust-name", "pos-cust-phone", "auth-password"].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.value = "";
    });
    document.getElementById("home-low-stock-chip")?.classList.remove("active");
    ["item-modal", "restock-modal", "invoice-modal"].forEach((id) => {
      document.getElementById(id)?.classList.add("hidden");
    });
    switchView("home");
  }

  document.getElementById("logout-btn").addEventListener("click", async () => {
    resetAppState();
    await signOut(auth);
  });

  // Close any open modal on backdrop click or Escape key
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

  // Home filters
  document.getElementById("report-date-picker").addEventListener("change", (e) => {
    if (e.target.value) loadDailyData(e.target.value);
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

  document.getElementById("item-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const saveBtn = document.getElementById("save-item-btn");
    saveBtn.disabled = true;
    try {
      const editId = document.getElementById("item-edit-id").value;
      const payload = {
        name: document.getElementById("item-name").value.trim(),
        group: document.getElementById("item-group").value,
        subgroup: document.getElementById("item-subgroup").value,
        price: round2(document.getElementById("item-price").value),
        unit: document.getElementById("item-unit").value,
        sizeTag: document.getElementById("item-size-tag").value.trim(),
        stock: round2(document.getElementById("item-stock").value),
        minStock: round2(document.getElementById("item-min-stock").value || 5),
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

  // CSV Exports
  document.getElementById("export-inv-csv-btn").addEventListener("click", () => {
    const rows = [
      ["Name", "Group", "Subgroup", "Size/Tag", "Price", "Unit", "Stock", "MinStock"],
      ...state.items.map((i) => [i.name, i.group, i.subgroup, i.sizeTag || "", i.price, i.unit, i.stock, i.minStock])
    ];
    downloadCSV(`SarthiPOS-inventory-${getLocalDateISO()}.csv`, rows);
  });

  document.getElementById("export-sales-csv-btn").addEventListener("click", () => {
    const rows = [
      ["InvoiceNo", "Date", "Time", "Customer", "Phone", "PaymentMode", "Total", "Items"],
      ...state.sales.map((s) => [
        s.invoiceNo,
        s.date,
        s.displayTime,
        s.customerName || "",
        s.customerPhone || "",
        s.paymentMode,
        s.total,
        (s.items || []).map((x) => `${x.name} x${x.qty}`).join(" | ")
      ])
    ];
    downloadCSV(`SarthiPOS-sales-${state.reportDate}.csv`, rows);
  });

  // Customize Invoice form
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
      shareInvoiceWhatsApp(state.activeInvoiceSale, state.invoiceConfig, showToast, e.currentTarget);
    }
  });
  document.getElementById("modal-download-pdf-btn").addEventListener("click", (e) => {
    if (state.activeInvoiceSale) {
      downloadInvoicePDF(state.activeInvoiceSale, state.invoiceConfig, showToast, e.currentTarget);
    }
  });
  document.getElementById("modal-print-btn").addEventListener("click", () => {
    if (state.activeInvoiceSale) printInvoice(state.activeInvoiceSale, state.invoiceConfig);
  });
}

// ---------- INIT ----------
initTheme();
setLang(getLang());
renderShopPresetPicker();
wireEvents();

if (!isFirebaseConfigured()) {
  document.getElementById("config-warning").classList.remove("hidden");
} else {
  onAuthStateChanged(auth, (user) => {
    if (user) {
      startStoreSession(user);
    } else {
      clearListeners();
      state.user = null;
      state.activeSessionUid = null;
      state.items = [];
      state.sales = [];
      state.cart = {};
      document.getElementById("app-shell").classList.add("hidden");
      document.getElementById("auth-screen").classList.remove("hidden");
    }
  });
}
