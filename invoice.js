import { t, getLang } from "./i18n.js";

const FONT_STACK = "'Plus Jakarta Sans', 'Noto Sans Devanagari', system-ui, sans-serif";
const DEVA_TEST_RE = /[\u0900-\u097F\uA8E0-\uA8FF]/;
const DEVA_SPLIT_RE = /([\u0900-\u097F\uA8E0-\uA8FF\u200C\u200D]+)/g;

const FONT_URLS = {
  "NotoSans-Regular.ttf":
    "https://cdn.jsdelivr.net/gh/notofonts/notofonts.github.io/fonts/NotoSans/hinted/ttf/NotoSans-Regular.ttf",
  "NotoSans-Bold.ttf":
    "https://cdn.jsdelivr.net/gh/notofonts/notofonts.github.io/fonts/NotoSans/hinted/ttf/NotoSans-Bold.ttf",
  "NotoSansDevanagari-Regular.ttf":
    "https://cdn.jsdelivr.net/gh/notofonts/notofonts.github.io/fonts/NotoSansDevanagari/hinted/ttf/NotoSansDevanagari-Regular.ttf",
  "NotoSansDevanagari-Bold.ttf":
    "https://cdn.jsdelivr.net/gh/notofonts/notofonts.github.io/fonts/NotoSansDevanagari/hinted/ttf/NotoSansDevanagari-Bold.ttf"
};

const fontVfsCache = {};
const fontFetchPromises = {};
const registeredPdfFontNames = new Set();

function esc(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function num(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

async function fetchFontBase64(filename) {
  if (fontVfsCache[filename]) return fontVfsCache[filename];
  if (fontFetchPromises[filename]) return fontFetchPromises[filename];

  const url = FONT_URLS[filename];
  if (!url) return null;

  fontFetchPromises[filename] = (async () => {
    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), 6000) : null;
    try {
      const res = await fetch(url, {
        mode: "cors",
        cache: "force-cache",
        signal: controller ? controller.signal : undefined
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buf = await res.arrayBuffer();
      if (!buf || buf.byteLength < 1000) throw new Error("Invalid font payload");
      const b64 = arrayBufferToBase64(buf);
      fontVfsCache[filename] = b64;
      return b64;
    } catch (err) {
      console.warn(`Could not load PDF font ${filename}:`, err?.message || err);
      delete fontFetchPromises[filename];
      return null;
    } finally {
      if (timer) clearTimeout(timer);
    }
  })();

  return fontFetchPromises[filename];
}

export function prewarmPdfFonts(includeDevanagari = false) {
  fetchFontBase64("NotoSans-Regular.ttf");
  fetchFontBase64("NotoSans-Bold.ttf");
  if (includeDevanagari || getLang() === "hi") {
    fetchFontBase64("NotoSansDevanagari-Regular.ttf");
    fetchFontBase64("NotoSansDevanagari-Bold.ttf");
  }
}


function buildRupeeSvg(color = "#111827") {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 12 16" width="12" height="16"><path fill="${color}" d="M1.2 1.8h9.6v1.45H7.65c.45.5.78 1.12.92 1.85h2.23v1.4H8.6c-.28 1.98-1.8 3.25-4.3 3.45l4.95 4.75H6.8L1.6 9.6V8.3h1.65c1.85 0 3.05-.65 3.35-1.8H1.2V5.1h5.35c-.35-.95-1.35-1.5-2.9-1.5H1.2V1.8z"/></svg>`;
}

async function preparePdfFontContext(needsDevanagari) {
  const customVfs = {};
  const customFonts = {};

  const jobs = [
    fetchFontBase64("NotoSans-Regular.ttf"),
    fetchFontBase64("NotoSans-Bold.ttf"),
    needsDevanagari ? fetchFontBase64("NotoSansDevanagari-Regular.ttf") : Promise.resolve(null),
    needsDevanagari ? fetchFontBase64("NotoSansDevanagari-Bold.ttf") : Promise.resolve(null)
  ];

  const [latinReg, latinBold, devaReg, devaBold] = await Promise.all(jobs);

  const hasNotoLatin = Boolean(latinReg);
  if (hasNotoLatin) {
    customVfs["NotoSans-Regular.ttf"] = latinReg;
    customVfs["NotoSans-Bold.ttf"] = latinBold || latinReg;
    customFonts.NotoSans = {
      normal: "NotoSans-Regular.ttf",
      bold: "NotoSans-Bold.ttf",
      italics: "NotoSans-Regular.ttf",
      bolditalics: "NotoSans-Bold.ttf"
    };
  }

  const hasNotoDeva = Boolean(devaReg);
  if (hasNotoDeva) {
    customVfs["NotoSansDevanagari-Regular.ttf"] = devaReg;
    customVfs["NotoSansDevanagari-Bold.ttf"] = devaBold || devaReg;
    customFonts.NotoDeva = {
      normal: "NotoSansDevanagari-Regular.ttf",
      bold: "NotoSansDevanagari-Bold.ttf",
      italics: "NotoSansDevanagari-Regular.ttf",
      bolditalics: "NotoSansDevanagari-Bold.ttf"
    };
  }

  return {
    customVfs,
    customFonts,
    latinFont: hasNotoLatin ? "NotoSans" : "Roboto",
    devaFont: hasNotoDeva ? "NotoDeva" : hasNotoLatin ? "NotoSans" : "Roboto",
    hasNativeRupee: hasNotoLatin || hasNotoDeva,
    hasDevaFont: hasNotoDeva
  };
}

function richText(str, styleProps = {}, fontCtx) {
  const raw = String(str ?? "");
  if (!raw) return { text: "", ...styleProps };

  const safeRaw = fontCtx.hasNativeRupee ? raw : raw.replace(/₹/g, "Rs. ");

  if (!DEVA_TEST_RE.test(safeRaw) || !fontCtx.hasDevaFont) {
    return { text: safeRaw, font: fontCtx.latinFont, ...styleProps };
  }

  const parts = safeRaw.split(DEVA_SPLIT_RE).filter(Boolean);
  if (parts.length === 1 && DEVA_TEST_RE.test(parts[0])) {
    return { text: parts[0], font: fontCtx.devaFont, ...styleProps };
  }

  const runs = parts.map((part) => ({
    text: part,
    font: DEVA_TEST_RE.test(part) ? fontCtx.devaFont : fontCtx.latinFont
  }));

  return { text: runs, ...styleProps };
}

function moneyCell(amount, opts = {}, fontCtx) {
  const {
    prefix = "",
    bold = false,
    fontSize = 8.5,
    color = "#111827",
    alignment = "right",
    margin = [0, 0, 0, 0],
    width = undefined
  } = opts;

  const val = num(amount);
  const negSign = val < 0 && !prefix ? "-" : "";
  const formattedNum = Math.abs(val).toFixed(2);
  const fullPrefix = `${prefix}${negSign}`;

  if (fontCtx.hasNativeRupee) {
    const node = {
      text: `${fullPrefix}₹${formattedNum}`,
      font: fontCtx.latinFont,
      bold,
      fontSize,
      color,
      alignment,
      margin
    };
    if (width !== undefined) node.width = width;
    return node;
  }

  const svgW = Math.max(5.2, fontSize * 0.62);
  const svgH = Math.max(6.8, fontSize * 0.84);
  const cols = [];
  if (alignment === "right" || alignment === "center") cols.push({ text: "", width: "*" });
  if (fullPrefix) {
    cols.push({ text: fullPrefix, width: "auto", font: fontCtx.latinFont, bold, fontSize, color });
  }
  cols.push({ svg: buildRupeeSvg(color), width: svgW, height: svgH, margin: [0, fontSize * 0.12, 1.2, 0] });
  cols.push({ text: formattedNum, width: "auto", font: fontCtx.latinFont, bold, fontSize, color });
  if (alignment === "center") cols.push({ text: "", width: "*" });

  const node = { columns: cols, columnGap: 0, margin };
  if (width !== undefined) node.width = width;
  return node;
}

function getPdfBlob(docDefinition, fontCtx) {
  return new Promise((resolve, reject) => {
    try {
      const pm = window.pdfMake;
      let pdfDoc;
      if (typeof pm.addVirtualFileSystem === "function" && typeof pm.addFonts === "function") {
        const freshVfs = {};
        for (const [k, v] of Object.entries(fontCtx.customVfs)) {
          if (!registeredPdfFontNames.has(`vfs:${k}`)) {
            freshVfs[k] = v;
            registeredPdfFontNames.add(`vfs:${k}`);
          }
        }
        if (Object.keys(freshVfs).length) {
          pm.addVirtualFileSystem(freshVfs);
        }
        const freshFonts = {};
        for (const [k, v] of Object.entries(fontCtx.customFonts)) {
          if (!registeredPdfFontNames.has(`font:${k}`)) {
            freshFonts[k] = v;
            registeredPdfFontNames.add(`font:${k}`);
          }
        }
        if (Object.keys(freshFonts).length) {
          pm.addFonts(freshFonts);
        }
        pdfDoc = pm.createPdf(docDefinition);
      } else {
        const mergedFonts = {
          Roboto: {
            normal: "Roboto-Regular.ttf",
            bold: "Roboto-Medium.ttf",
            italics: "Roboto-Italic.ttf",
            bolditalics: "Roboto-MediumItalic.ttf"
          },
          ...fontCtx.customFonts
        };
        const mergedVfs = { ...(pm.vfs || {}), ...fontCtx.customVfs };
        pdfDoc = pm.createPdf(docDefinition, null, mergedFonts, mergedVfs);
      }
      let settled = false;
      const done = (blob) => {
        if (!settled) {
          settled = true;
          resolve(blob);
        }
      };
      const maybePromise = pdfDoc.getBlob(done);
      if (maybePromise && typeof maybePromise.then === "function") {
        maybePromise.then(done, (err) => {
          if (!settled) {
            settled = true;
            reject(err);
          }
        });
      }
    } catch (err) {
      reject(err);
    }
  });
}

// =========================================================
// SMART INVOICE NUMBER GENERATOR (e.g. GP-18122026-193014)
// =========================================================
const DEVA_INITIAL_MAP = {
  "अ": "A", "आ": "A", "इ": "I", "ई": "I", "उ": "U", "ऊ": "U", "ए": "E", "ऐ": "A", "ओ": "O", "औ": "A",
  "क": "K", "ख": "K", "ग": "G", "घ": "G", "च": "C", "छ": "C", "ज": "J", "झ": "J",
  "ट": "T", "ठ": "T", "ड": "D", "ढ": "D", "त": "T", "थ": "T", "द": "D", "ध": "D", "न": "N",
  "प": "P", "फ": "F", "ब": "B", "भ": "B", "म": "M", "य": "Y", "र": "R", "ल": "L", "व": "V",
  "श": "S", "ष": "S", "स": "S", "ह": "H", "क्ष": "K", "त्र": "T", "ज्ञ": "G",
  "ऑ": "O", "ऋ": "R", "क़": "K", "ख़": "K", "ग़": "G", "ज़": "Z", "ड़": "D", "ढ़": "D", "फ़": "F"
};

function charToInitial(ch) {
  if (!ch) return "";
  if (/[A-Za-z0-9]/.test(ch)) return ch.toUpperCase();
  if (DEVA_INITIAL_MAP[ch]) return DEVA_INITIAL_MAP[ch];
  return "";
}

export function getShopInitials(shopName) {
  const clean = String(shopName || "").trim();
  if (!clean) return "SP";
  const words = clean
    .split(/[\s\-_./&|,]+/)
    .map((w) => w.replace(/^[^A-Za-z0-9\u0900-\u097F]+/, ""))
    .filter(Boolean);

  if (words.length >= 2) {
    const initials = words
      .map((w) => charToInitial(w[0]))
      .filter(Boolean)
      .slice(0, 4)
      .join("");
    if (initials.length >= 2) return initials;
  }

  if (words.length === 1) {
    const w = words[0];
    // Handle camelCase single words like "SarthiPOS" -> "SP"
    const caps = w.match(/[A-Z]/g);
    if (caps && caps.length >= 2 && /[a-z]/.test(w)) {
      return caps.slice(0, 3).join("");
    }
    const letters = Array.from(w).map(charToInitial).filter(Boolean).join("");
    if (letters.length >= 2) return letters.slice(0, 2);
    if (letters.length === 1) return letters;
  }

  return "SP";
}

export function generateSmartInvoiceNo(config, dateObj = new Date()) {
  const mode = config?.invoiceNoMode || "smart";
  const rawPrefix = String(config?.prefix || "").trim();
  const cleanedAlphaNum = rawPrefix.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
  const isAutoPrefix = !rawPrefix || cleanedAlphaNum === "AUTO";

  if (mode === "sequential") {
    const nextNo = Math.max(1, Math.floor(Number(config?.nextInvoiceNo || 1001)));
    let seqPrefix;
    if (isAutoPrefix) {
      seqPrefix = `${getShopInitials(config?.shopName)}-`;
    } else {
      seqPrefix = /[-/_]$/.test(rawPrefix) ? rawPrefix : `${rawPrefix}-`;
    }
    return `${seqPrefix}${nextNo}`;
  }

  // Smart mode: INITIALS-DDMMYYYY-HHMMSS (also ignores legacy default "INV-" when blank/auto)
  const initials =
    !isAutoPrefix && cleanedAlphaNum && cleanedAlphaNum !== "INV"
      ? cleanedAlphaNum.slice(0, 6)
      : getShopInitials(config?.shopName);

  const d = dateObj instanceof Date && !isNaN(dateObj.getTime()) ? dateObj : new Date();
  const pad = (x) => String(x).padStart(2, "0");
  const ddmmyyyy = `${pad(d.getDate())}${pad(d.getMonth() + 1)}${d.getFullYear()}`;
  const hhmmss = `${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
  return `${initials}-${ddmmyyyy}-${hhmmss}`;
}

// =========================================================
// SHARED CONFIG & FILENAME HELPERS
// =========================================================
export function parseDiscountPresets(raw) {
  if (Array.isArray(raw)) {
    const arr = raw
      .map((x) => Math.round(Number(x) * 100) / 100)
      .filter((x) => Number.isFinite(x) && x >= 0 && x <= 100);
    const unique = Array.from(new Set(arr)).slice(0, 8);
    return unique.length ? unique : [0, 5, 10, 15, 20];
  }
  const tokens = String(raw ?? "")
    .split(/[\s,;]+/)
    .map((s) => s.replace(/%/g, "").trim())
    .filter(Boolean)
    .map((s) => Math.round(Number(s) * 100) / 100)
    .filter((n) => Number.isFinite(n) && n >= 0 && n <= 100);
  const unique = Array.from(new Set(tokens)).slice(0, 8);
  return unique.length ? unique : [0, 5, 10, 15, 20];
}

export function buildStampedFilename(shopName, tag, ext, dateObj = new Date()) {
  const cleanShop = String(shopName || "SarthiPOS")
    .trim()
    .replace(/[\\/:*?"<>|#%&{}$!'@+`=]+/g, "")
    .replace(/\s+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_|_$/g, "")
    .slice(0, 36) || "SarthiPOS";

  const cleanTag = String(tag || "File")
    .trim()
    .replace(/[\\/:*?"<>|#%&{}$!'@+`=\s]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40) || "File";

  const d = dateObj instanceof Date && !isNaN(dateObj.getTime()) ? dateObj : new Date();
  const pad = (x) => String(x).padStart(2, "0");
  const stamp = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}-${pad(d.getMinutes())}-${pad(d.getSeconds())}`;

  return `${cleanShop}_${cleanTag}_${stamp}.${ext}`;
}

export function getDefaultInvoiceConfig(shopName = "SarthiPOS Store") {
  return {
    shopName,
    tagline: "Quality Products • Best Prices",
    address: "Main Market Road",
    phone: "",
    gstin: "",
    upiId: "",
    invoiceNoMode: "smart",
    paperSize: "a5",
    prefix: "",
    nextInvoiceNo: 1001,
    discountPresets: [0, 5, 10, 15, 20],
    footerNote: "Thank you for visiting! / धन्यवाद, फिर पधारें!",
    toggles: {
      tagline: true,
      address: true,
      phone: true,
      gstin: false,
      upiId: true,
      customer: true,
      payment: true,
      discounts: true,
      footer: true
    }
  };
}

function isUdhaarSale(sale) {
  return String(sale?.paymentMode || "").toLowerCase() === "udhaar";
}

function resolveSaleMeta(sale, config) {
  const defaults = getDefaultInvoiceConfig();
  const cfg = { ...defaults, ...config };
  const tg = { ...defaults.toggles, ...(config?.toggles || {}) };
  const items = sale.items || [];

  const computedMarkedSubtotal = items.reduce(
    (acc, it) => acc + num(it.lineMrp ?? num(it.mrp ?? it.price) * num(it.qty)),
    0
  );
  const markedSubtotal = num(sale.subtotal ?? computedMarkedSubtotal);
  const itemDiscountTotal = num(sale.itemDiscountTotal ?? 0);
  const billDiscountAmount = num(sale.billDiscountAmount ?? 0);
  const totalDiscount = num(sale.totalDiscount ?? itemDiscountTotal + billDiscountAmount);
  const netTotal = num(sale.total ?? Math.max(0, markedSubtotal - totalDiscount));

  const showDiscountUI = tg.discounts !== false && totalDiscount > 0.005;
  const hasItemDiscounts =
    showDiscountUI &&
    !sale.overrideItemDiscounts &&
    (itemDiscountTotal > 0.005 || items.some((it) => num(it.discountAmount) > 0.005));

  const isUdhaar = isUdhaarSale(sale);
  const partials = Array.isArray(sale.partialPayments) ? sale.partialPayments : [];
  const partialPaidSum = partials.reduce((acc, p) => acc + num(p.amount), 0);
  const paidAmount = isUdhaar
    ? Math.min(netTotal, num(sale.paidAmount ?? partialPaidSum))
    : netTotal;
  const dueAmount = isUdhaar ? Math.max(0, Math.round((netTotal - paidAmount) * 100) / 100) : 0;
  const paperSize = ["58mm", "80mm"].includes(cfg.paperSize) ? cfg.paperSize : "a5";

  return {
    cfg,
    tg,
    items,
    markedSubtotal,
    itemDiscountTotal,
    billDiscountAmount,
    totalDiscount,
    netTotal,
    showDiscountUI,
    hasItemDiscounts,
    isUdhaar,
    paidAmount,
    dueAmount,
    hasPartialPayments: partials.length > 0 && paidAmount > 0.005,
    paperSize
  };
}

// =========================================================
// HTML BUILDER (Live Preview, Modal & Browser Print)
// =========================================================
export function buildInvoiceHTML(sale, config) {
  const {
    cfg,
    tg,
    items,
    markedSubtotal,
    itemDiscountTotal,
    billDiscountAmount,
    totalDiscount,
    netTotal,
    showDiscountUI,
    hasItemDiscounts,
    isUdhaar,
    paidAmount,
    dueAmount,
    hasPartialPayments,
    paperSize
  } = resolveSaleMeta(sale, config);

  const isThermal = paperSize === "58mm" || paperSize === "80mm";
  if (isThermal) {
    const rollWidth = paperSize === "58mm" ? "58mm" : "80mm";
    const dateStr = sale.displayTime || sale.date || new Date().toLocaleDateString("en-IN");
    const thermalItems = items
      .map((item, idx) => {
        const mrp = num(item.mrp ?? item.price);
        const qty = num(item.qty);
        const lineDisc = !sale.overrideItemDiscounts ? num(item.discountAmount ?? 0) : 0;
        const lineNet = num(item.lineTotal ?? Math.max(0, mrp * qty - lineDisc));
        return `
        <div style="padding:4px 0;border-bottom:1px dotted #9ca3af;">
          <div style="font-weight:700;">${idx + 1}. ${esc(item.name)}${item.sizeTag ? ` (${esc(item.sizeTag)})` : ""}</div>
          <div style="display:flex;justify-content:space-between;font-size:10.5px;color:#374151;">
            <span>${qty} ${esc(item.unit || "pcs")} × ₹${mrp.toFixed(2)}${lineDisc > 0.005 ? ` (-₹${lineDisc.toFixed(2)})` : ""}</span>
            <strong style="color:#111827;">₹${lineNet.toFixed(2)}</strong>
          </div>
        </div>`;
      })
      .join("");

    return `
      <div class="invoice-paper thermal-receipt thermal-${paperSize}" style="background:#ffffff;color:#111827;font-family:${FONT_STACK};width:${rollWidth};max-width:100%;margin:0 auto;padding:10px 8px;border:1px dashed #cbd5e1;border-radius:8px;font-size:11px;line-height:1.38;box-sizing:border-box;">
        <div style="text-align:center;border-bottom:1px dashed #111827;padding-bottom:6px;margin-bottom:6px;">
          <div style="font-size:14px;font-weight:800;">${esc(cfg.shopName || "SarthiPOS Store")}</div>
          ${tg.tagline && cfg.tagline ? `<div style="font-size:10px;color:#4b5563;">${esc(cfg.tagline)}</div>` : ""}
          ${tg.address && cfg.address ? `<div style="font-size:10px;">${esc(cfg.address)}</div>` : ""}
          ${tg.phone && cfg.phone ? `<div style="font-size:10px;">Ph: ${esc(cfg.phone)}</div>` : ""}
          ${tg.gstin && cfg.gstin ? `<div style="font-size:10px;">GSTIN: ${esc(cfg.gstin)}</div>` : ""}
        </div>
        ${isUdhaar ? `<div style="text-align:center;font-weight:800;border:1px solid #9a3412;color:#9a3412;padding:3px;margin-bottom:6px;font-size:10.5px;">${esc(t("udhaarPendingTag"))}</div>` : ""}
        <div style="font-size:10.5px;margin-bottom:6px;">
          <div><strong>${esc(t("invBillNo"))}:</strong> ${esc(sale.invoiceNo || "")}</div>
          <div><strong>${esc(t("invDate"))}:</strong> ${esc(dateStr)}</div>
          ${tg.customer && (sale.customerName || sale.customerPhone) ? `<div><strong>${esc(t("invCustomer"))}:</strong> ${esc(sale.customerName || t("walkInCustomer"))}${sale.customerPhone ? ` (${esc(sale.customerPhone)})` : ""}</div>` : ""}
        </div>
        <div style="border-top:1px dashed #111827;border-bottom:1px dashed #111827;padding:3px 0;margin-bottom:6px;">
          ${thermalItems}
        </div>
        ${showDiscountUI ? `
          <div style="display:flex;justify-content:space-between;font-size:10.5px;"><span>${esc(t("invMarkedTotal"))}</span><span>₹${markedSubtotal.toFixed(2)}</span></div>
          <div style="display:flex;justify-content:space-between;font-size:10.5px;color:#047857;"><span>${esc(t("invYouSaved"))}</span><span>−₹${totalDiscount.toFixed(2)}</span></div>
        ` : ""}
        <div style="display:flex;justify-content:space-between;font-size:13px;font-weight:800;border-top:1.5px solid #111827;padding-top:5px;margin-top:4px;">
          <span>${esc(t("invTotalLabel"))}</span>
          <span>₹${netTotal.toFixed(2)}</span>
        </div>
        ${isUdhaar && hasPartialPayments ? `
          <div style="display:flex;justify-content:space-between;font-size:10.5px;margin-top:3px;"><span>${esc(t("khataPaidSoFar"))}</span><span>₹${paidAmount.toFixed(2)}</span></div>
          <div style="display:flex;justify-content:space-between;font-size:11.5px;font-weight:800;color:#9a3412;"><span>${esc(t("khataBalanceDue"))}</span><span>₹${dueAmount.toFixed(2)}</span></div>
        ` : ""}
        <div style="margin-top:6px;font-size:10px;color:#374151;">
          ${tg.payment ? `<div><strong>${esc(t("invPaidVia"))}:</strong> ${esc(isUdhaar ? t("udhaarPendingTag") : (sale.paymentMode || "Cash"))}</div>` : ""}
          ${tg.upiId && cfg.upiId ? `<div><strong>${esc(t("invPayUpi"))}:</strong> ${esc(cfg.upiId)}</div>` : ""}
        </div>
        ${tg.footer && cfg.footerNote ? `<div style="margin-top:8px;padding-top:6px;border-top:1px dashed #9ca3af;text-align:center;font-size:10px;">${esc(cfg.footerNote)}</div>` : ""}
      </div>`;
  }

  const dateStr = sale.displayTime || sale.date || new Date().toLocaleDateString("en-IN");
  const showPhone = Boolean(tg.phone && cfg.phone);
  const showGstin = Boolean(tg.gstin && cfg.gstin);

  const rowsHtml = items
    .map((item, idx) => {
      const mrp = num(item.mrp ?? item.price);
      const qty = num(item.qty);
      const lineDisc = !sale.overrideItemDiscounts ? num(item.discountAmount ?? 0) : 0;
      const lineNet = num(item.lineTotal ?? Math.max(0, mrp * qty - lineDisc));
      const discLabel =
        lineDisc > 0.005
          ? item.discountType === "percent" && num(item.discountVal) > 0
            ? `-₹${lineDisc.toFixed(2)}<div style="font-size:10px;color:#059669;">(${num(item.discountVal)}%)</div>`
            : `-₹${lineDisc.toFixed(2)}`
          : "—";

      return `
      <tr>
        <td style="padding:7px 4px;border-bottom:1px solid #e5e7eb;word-break:break-word;">${idx + 1}. ${esc(item.name)}${
        item.sizeTag ? ` <span style="color:#6b7280;font-size:11px;">(${esc(item.sizeTag)})</span>` : ""
      }</td>
        <td style="padding:7px 4px;border-bottom:1px solid #e5e7eb;text-align:center;white-space:nowrap;">${qty} ${esc(
        item.unit || "pcs"
      )}</td>
        <td style="padding:7px 4px;border-bottom:1px solid #e5e7eb;text-align:right;white-space:nowrap;">₹${mrp.toFixed(2)}</td>
        ${
          hasItemDiscounts
            ? `<td style="padding:7px 4px;border-bottom:1px solid #e5e7eb;text-align:right;white-space:nowrap;color:#047857;font-weight:600;">${discLabel}</td>`
            : ""
        }
        <td style="padding:7px 4px;border-bottom:1px solid #e5e7eb;text-align:right;font-weight:700;white-space:nowrap;">₹${lineNet.toFixed(2)}</td>
      </tr>`;
    })
    .join("");

  const billDiscTag =
    sale.billDiscountType === "percent" && num(sale.billDiscountVal) > 0
      ? ` (${num(sale.billDiscountVal)}%)`
      : "";

  return `
    <div class="invoice-paper" style="background:#ffffff;color:#111827;font-family:${FONT_STACK};padding:20px;border-radius:14px;border:1px solid #e5e7eb;line-height:1.45;word-break:break-word;box-sizing:border-box;width:100%;">
      <div style="text-align:center;border-bottom:2px dashed #d1d5db;padding-bottom:12px;margin-bottom:12px;">
        <div style="font-size:19px;font-weight:800;letter-spacing:-0.01em;color:#111827;">${esc(cfg.shopName || "SarthiPOS Store")}</div>
        ${tg.tagline && cfg.tagline ? `<div style="font-size:12px;color:#4b5563;margin-top:2px;">${esc(cfg.tagline)}</div>` : ""}
        ${tg.address && cfg.address ? `<div style="font-size:12px;color:#374151;margin-top:4px;">${esc(cfg.address)}</div>` : ""}
        ${
          showPhone || showGstin
            ? `<div style="font-size:12px;color:#374151;margin-top:3px;">
                ${showPhone ? `<span>Ph: ${esc(cfg.phone)}</span>` : ""}
                ${showPhone && showGstin ? ` &nbsp;|&nbsp; ` : ""}
                ${showGstin ? `<span>GSTIN: ${esc(cfg.gstin)}</span>` : ""}
              </div>`
            : ""
        }
      </div>

      ${
        isUdhaar
          ? `<div style="background:#fff7ed;border:1.5px solid #fdba74;color:#9a3412;text-align:center;padding:6px 10px;border-radius:8px;font-size:12px;font-weight:800;margin-bottom:10px;">
              ${esc(t("udhaarPendingTag"))}
            </div>`
          : ""
      }

      <div style="display:flex;justify-content:space-between;font-size:12px;color:#374151;margin-bottom:10px;gap:8px;flex-wrap:wrap;">
        <div><strong>${esc(t("invBillNo"))}:</strong> ${esc(sale.invoiceNo || "INV-1001")}</div>
        <div><strong>${esc(t("invDate"))}:</strong> ${esc(dateStr)}</div>
      </div>

      ${
        tg.customer && (sale.customerName || sale.customerPhone)
          ? `<div style="font-size:12px;background:#f9fafb;padding:8px 10px;border-radius:8px;margin-bottom:12px;color:#1f2937;">
              <strong>${esc(t("invCustomer"))}:</strong> ${esc(sale.customerName || t("walkInCustomer"))}
              ${sale.customerPhone ? ` &nbsp;•&nbsp; ${esc(sale.customerPhone)}` : ""}
            </div>`
          : ""
      }

      <table style="width:100%;border-collapse:collapse;font-size:12px;margin-bottom:12px;table-layout:auto;">
        <thead>
          <tr style="background:#f3f4f6;color:#374151;">
            <th style="padding:7px 4px;text-align:left;border-radius:6px 0 0 6px;">${esc(t("invItemCol"))}</th>
            <th style="padding:7px 4px;text-align:center;">${esc(t("invQtyCol"))}</th>
            <th style="padding:7px 4px;text-align:right;">${esc(showDiscountUI ? t("invMrpCol") : t("invRateCol"))}</th>
            ${hasItemDiscounts ? `<th style="padding:7px 4px;text-align:right;">${esc(t("invDiscCol"))}</th>` : ""}
            <th style="padding:7px 4px;text-align:right;border-radius:0 6px 6px 0;">${esc(t("invAmtCol"))}</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml}
        </tbody>
      </table>

      ${
        showDiscountUI
          ? `<div style="background:#f9fafb;border-radius:10px;padding:10px 12px;margin-bottom:10px;font-size:12.5px;color:#374151;">
              <div style="display:flex;justify-content:space-between;margin-bottom:4px;">
                <span>${esc(t("invMarkedTotal"))}</span>
                <span style="font-weight:700;">₹${markedSubtotal.toFixed(2)}</span>
              </div>
              ${
                itemDiscountTotal > 0.005
                  ? `<div style="display:flex;justify-content:space-between;margin-bottom:4px;color:#047857;">
                      <span>${esc(t("invItemDiscRow"))}</span>
                      <span style="font-weight:700;">−₹${itemDiscountTotal.toFixed(2)}</span>
                    </div>`
                  : ""
              }
              ${
                billDiscountAmount > 0.005
                  ? `<div style="display:flex;justify-content:space-between;margin-bottom:4px;color:#047857;">
                      <span>${esc(t("invBillDiscRow"))}${esc(billDiscTag)}</span>
                      <span style="font-weight:700;">−₹${billDiscountAmount.toFixed(2)}</span>
                    </div>`
                  : ""
              }
            </div>`
          : ""
      }

      <div style="display:flex;justify-content:space-between;align-items:center;border-top:2px solid #111827;padding-top:10px;margin-top:6px;">
        <div style="font-size:15px;font-weight:800;">${esc(t("invTotalLabel"))}</div>
        <div style="font-size:18px;font-weight:800;color:#111827;">₹${netTotal.toFixed(2)}</div>
      </div>
      ${
        isUdhaar && hasPartialPayments
          ? `<div style="margin-top:8px;padding:7px 10px;border-radius:8px;background:#fff7ed;border:1px solid #fdba74;font-size:12px;color:#9a3412;">
              <div style="display:flex;justify-content:space-between;"><span>${esc(t("khataPaidSoFar"))}</span><strong>₹${paidAmount.toFixed(2)}</strong></div>
              <div style="display:flex;justify-content:space-between;font-weight:800;margin-top:2px;"><span>${esc(t("khataBalanceDue"))}</span><strong>₹${dueAmount.toFixed(2)}</strong></div>
            </div>`
          : ""
      }

      ${
        showDiscountUI
          ? `<div style="margin-top:8px;padding:7px 10px;border-radius:8px;background:#ecfdf5;border:1px solid #a7f3d0;color:#065f46;font-size:12.5px;font-weight:800;text-align:center;">
              ${esc(t("invYouSaved"))}: ₹${totalDiscount.toFixed(2)}
            </div>`
          : ""
      }

      <div style="margin-top:10px;font-size:12px;color:#4b5563;display:flex;justify-content:space-between;flex-wrap:wrap;gap:6px;">
        ${tg.payment ? `<div><strong>${esc(t("invPaidVia"))}:</strong> ${esc(isUdhaar ? t("udhaarPendingTag") : (sale.paymentMode || "Cash"))}</div>` : ""}
        ${tg.upiId && cfg.upiId ? `<div><strong>${esc(t("invPayUpi"))}:</strong> ${esc(cfg.upiId)}</div>` : ""}
      </div>

      ${
        tg.footer && cfg.footerNote
          ? `<div style="margin-top:14px;padding-top:10px;border-top:1px dashed #d1d5db;text-align:center;font-size:12px;color:#4b5563;">${esc(
              cfg.footerNote
            )}</div>`
          : ""
      }
    </div>
  `;
}

// =========================================================
// ONE-TAP WHATSAPP ITEMIZED TEXT BILL
// =========================================================
export function buildWhatsAppTextBill(sale, config) {
  const { cfg, tg, items, markedSubtotal, totalDiscount, netTotal, showDiscountUI, isUdhaar, paidAmount, dueAmount, hasPartialPayments } = resolveSaleMeta(sale, config);
  const lang = getLang();
  const inv = sale.invoiceNo || "INV-1001";
  const dateStr = sale.displayTime || sale.date || new Date().toLocaleDateString("en-IN");

  const lines = [];
  lines.push(`*${cfg.shopName || "SarthiPOS Store"}*`);
  if (tg.address && cfg.address) lines.push(cfg.address);
  if (tg.phone && cfg.phone) lines.push(`Ph: ${cfg.phone}`);
  lines.push("--------------------");
  if (isUdhaar) {
    lines.push(lang === "hi" ? "*[उधार बिल — पेमेंट बाकी]*" : "*[UDHAAR / PAYMENT PENDING]*");
  }
  lines.push(`${lang === "hi" ? "बिल नं" : "Bill No"}: *${inv}*`);
  lines.push(`${lang === "hi" ? "तारीख" : "Date"}: ${dateStr}`);
  if (tg.customer && sale.customerName) {
    lines.push(`${lang === "hi" ? "ग्राहक" : "Customer"}: ${sale.customerName}`);
  }
  lines.push("--------------------");

  items.forEach((it, idx) => {
    const mrp = num(it.mrp ?? it.price);
    const qty = num(it.qty);
    const disc = !sale.overrideItemDiscounts ? num(it.discountAmount ?? 0) : 0;
    const net = num(it.lineTotal ?? Math.max(0, mrp * qty - disc));
    const tag = it.sizeTag ? ` (${it.sizeTag})` : "";
    const discNote = disc > 0.005 ? ` (-₹${disc.toFixed(2)})` : "";
    lines.push(`${idx + 1}. ${it.name}${tag}`);
    lines.push(`   ${qty} ${it.unit || "pcs"} × ₹${mrp.toFixed(2)}${discNote} = *₹${net.toFixed(2)}*`);
  });

  lines.push("--------------------");
  if (showDiscountUI) {
    lines.push(`${lang === "hi" ? "कुल MRP" : "Marked Total"}: ₹${markedSubtotal.toFixed(2)}`);
    lines.push(`${lang === "hi" ? "कुल छूट (बचत)" : "You Saved"}: *-₹${totalDiscount.toFixed(2)}*`);
  }
  lines.push(`*${lang === "hi" ? "कुल देय रकम" : "Total Payable"}: ₹${netTotal.toFixed(2)}*`);
  if (isUdhaar && hasPartialPayments) {
    lines.push(`${lang === "hi" ? "जमा हुआ" : "Paid"}: ₹${paidAmount.toFixed(2)}`);
    lines.push(`*${lang === "hi" ? "बाकी उधार" : "Balance Due"}: ₹${dueAmount.toFixed(2)}*`);
  }

  if (tg.payment) {
    const modeTxt = isUdhaar ? (lang === "hi" ? "उधार (बाकी)" : "Udhaar (Pending)") : (sale.paymentMode || "Cash");
    lines.push(`${lang === "hi" ? "पेमेंट" : "Mode"}: ${modeTxt}`);
  }
  if (tg.upiId && cfg.upiId) {
    lines.push(`UPI ID: ${cfg.upiId}`);
  }
  if (tg.footer && cfg.footerNote) {
    lines.push("");
    lines.push(cfg.footerNote);
  }
  return lines.join("\n");
}

export function normalizeWaPhone(rawPhone) {
  const digits = String(rawPhone || "").replace(/\D/g, "");
  if (digits.length === 10) return `91${digits}`;
  if (digits.length >= 11 && digits.length <= 15) return digits;
  return "";
}

function isAndroidDevice() {
  return /Android/i.test(navigator.userAgent || "");
}

function isAndroidWebView() {
  const ua = navigator.userAgent || "";
  return /;\s*wv\)/i.test(ua) || /FBAN|FBAV|Instagram|Telegram/i.test(ua);
}

export function openWhatsAppChatUrl(phoneWithCode, textMsg, waPref = "whatsapp") {
  const encoded = encodeURIComponent(textMsg);
  const android = isAndroidDevice();
  const inWebView = isAndroidWebView();
  const baseQuery = phoneWithCode ? `phone=${phoneWithCode}&text=${encoded}` : `text=${encoded}`;

  if (android && !inWebView && (waPref === "whatsapp" || waPref === "business")) {
    const pkg = waPref === "business" ? "com.whatsapp.w4b" : "com.whatsapp";
    const fallbackUrl = phoneWithCode
      ? `https://wa.me/${phoneWithCode}?text=${encoded}`
      : `https://wa.me/?text=${encoded}`;
    const intentUrl = `intent://send?${baseQuery}#Intent;scheme=whatsapp;package=${pkg};S.browser_fallback_url=${encodeURIComponent(fallbackUrl)};end`;
    window.location.href = intentUrl;
    return;
  }

  const waUrl = phoneWithCode
    ? `https://wa.me/${phoneWithCode}?text=${encoded}`
    : `https://wa.me/?text=${encoded}`;
  window.open(waUrl, "_blank", "noopener");
}

export async function sendInvoiceWhatsAppText(sale, config, phoneInput, showToast, waPref = "ask") {
  const msg = buildWhatsAppTextBill(sale, config);
  const phoneWithCode = normalizeWaPhone(phoneInput || sale.customerPhone);
  const shop = config?.shopName || "SarthiPOS";
  const inv = sale.invoiceNo || "Bill";

  // Option 1: "ask" on mobile -> Android/iOS native Share Sheet lets user pick WhatsApp or WhatsApp Business
  if (waPref === "ask" && typeof navigator.share === "function") {
    try {
      await navigator.share({
        title: `${shop} - ${inv}`,
        text: msg
      });
      return true;
    } catch (err) {
      if (err?.name === "AbortError") return false;
      // Fall through to direct link if share fails
    }
  }

  // Option 2 & 3 (or Desktop fallback): Direct to customer's WhatsApp number in chosen app
  if (!phoneWithCode) {
    showToast(t("askWaPhonePrompt"), true);
    return false;
  }

  openWhatsAppChatUrl(phoneWithCode, msg, waPref === "business" ? "business" : "whatsapp");
  return true;
}

// =========================================================
// PURE-TEXT VECTOR INVOICE PDF (pdfmake — A5 Portrait)
// =========================================================
function saleHasDevanagari(sale, cfg) {
  if (getLang() === "hi") return true;
  const fields = [
    cfg.shopName,
    cfg.tagline,
    cfg.address,
    cfg.footerNote,
    sale.customerName,
    sale.invoiceNo,
    ...(sale.items || []).map((i) => `${i.name || ""} ${i.sizeTag || ""} ${i.unit || ""}`)
  ];
  return fields.some((f) => DEVA_TEST_RE.test(String(f || "")));
}

export async function generateInvoicePDF(sale, config) {
  if (!window.pdfMake?.createPdf) {
    throw new Error("PDF_LIB_MISSING");
  }

  const {
    cfg,
    tg,
    items,
    markedSubtotal,
    itemDiscountTotal,
    billDiscountAmount,
    totalDiscount,
    netTotal,
    showDiscountUI,
    hasItemDiscounts,
    isUdhaar,
    paidAmount,
    dueAmount,
    hasPartialPayments,
    paperSize
  } = resolveSaleMeta(sale, config);

  const fontCtx = await preparePdfFontContext(saleHasDevanagari(sale, cfg));
  const useHiLabels = getLang() === "hi" && fontCtx.hasDevaFont;
  const lbl = (en, hiKey) => (useHiLabels ? t(hiKey) : en);

  const dateStr = sale.displayTime || sale.date || new Date().toLocaleDateString("en-IN");
  const invNo = sale.invoiceNo || "INV-1001";

  // Thermal Receipt Roll PDF (58mm = 164pt, 80mm = 226pt)
  if (paperSize === "58mm" || paperSize === "80mm") {
    const rollW = paperSize === "58mm" ? 164 : 226;
    const padX = paperSize === "58mm" ? 8 : 10;
    const lineW = rollW - padX * 2;
    const fs = paperSize === "58mm" ? 7.2 : 8.2;
    const tContent = [];

    tContent.push(richText(cfg.shopName || "SarthiPOS Store", { fontSize: fs + 3.2, bold: true, alignment: "center", margin: [0, 0, 0, 2] }, fontCtx));
    if (tg.tagline && cfg.tagline) tContent.push(richText(cfg.tagline, { fontSize: fs - 0.6, color: "#4b5563", alignment: "center" }, fontCtx));
    if (tg.address && cfg.address) tContent.push(richText(cfg.address, { fontSize: fs - 0.4, alignment: "center" }, fontCtx));
    if (tg.phone && cfg.phone) tContent.push(richText(`Ph: ${cfg.phone}`, { fontSize: fs - 0.4, alignment: "center" }, fontCtx));
    if (tg.gstin && cfg.gstin) tContent.push(richText(`GSTIN: ${cfg.gstin}`, { fontSize: fs - 0.4, alignment: "center" }, fontCtx));

    tContent.push({ canvas: [{ type: "line", x1: 0, y1: 0, x2: lineW, y2: 0, lineWidth: 0.7, dash: { length: 3, space: 2 }, lineColor: "#334155" }], margin: [0, 4, 0, 5] });

    if (isUdhaar) {
      tContent.push(richText(lbl("UDHAAR • DUE", "udhaarPendingTag"), { fontSize: fs + 0.6, bold: true, color: "#9a3412", alignment: "center", margin: [0, 0, 0, 4] }, fontCtx));
    }

    tContent.push(richText(`${lbl("Bill No.", "invBillNo")}: ${invNo}`, { fontSize: fs, bold: true }, fontCtx));
    tContent.push(richText(`${lbl("Date", "invDate")}: ${dateStr}`, { fontSize: fs - 0.3, color: "#374151", margin: [0, 0, 0, 3] }, fontCtx));
    if (tg.customer && (sale.customerName || sale.customerPhone)) {
      tContent.push(richText(`${lbl("Customer", "invCustomer")}: ${sale.customerName || lbl("Walk-in", "walkInCustomer")}${sale.customerPhone ? ` (${sale.customerPhone})` : ""}`, { fontSize: fs - 0.2, margin: [0, 0, 0, 4] }, fontCtx));
    }

    tContent.push({ canvas: [{ type: "line", x1: 0, y1: 0, x2: lineW, y2: 0, lineWidth: 0.7, dash: { length: 3, space: 2 }, lineColor: "#334155" }], margin: [0, 2, 0, 4] });

    items.forEach((item, idx) => {
      const mrp = num(item.mrp ?? item.price);
      const qty = num(item.qty);
      const lineDisc = !sale.overrideItemDiscounts ? num(item.discountAmount ?? 0) : 0;
      const lineNet = num(item.lineTotal ?? Math.max(0, mrp * qty - lineDisc));
      tContent.push(richText(`${idx + 1}. ${item.name}${item.sizeTag ? ` (${item.sizeTag})` : ""}`, { fontSize: fs, bold: true }, fontCtx));
      tContent.push({
        columns: [
          richText(`${qty} ${item.unit || "pcs"} × ${mrp.toFixed(2)}${lineDisc > 0.005 ? ` (-${lineDisc.toFixed(2)})` : ""}`, { fontSize: fs - 0.5, color: "#374151", width: "*" }, fontCtx),
          moneyCell(lineNet, { bold: true, fontSize: fs, alignment: "right", width: "auto" }, fontCtx)
        ],
        margin: [0, 0, 0, 4]
      });
    });

    tContent.push({ canvas: [{ type: "line", x1: 0, y1: 0, x2: lineW, y2: 0, lineWidth: 0.8, lineColor: "#111827" }], margin: [0, 2, 0, 4] });

    if (showDiscountUI) {
      tContent.push({
        columns: [
          richText(lbl("Marked Total", "invMarkedTotal"), { fontSize: fs - 0.2, width: "*" }, fontCtx),
          moneyCell(markedSubtotal, { fontSize: fs - 0.2, alignment: "right", width: "auto" }, fontCtx)
        ]
      });
      tContent.push({
        columns: [
          richText(lbl("You Saved", "invYouSaved"), { fontSize: fs - 0.2, color: "#047857", width: "*" }, fontCtx),
          moneyCell(totalDiscount, { prefix: "-", fontSize: fs - 0.2, color: "#047857", alignment: "right", width: "auto" }, fontCtx)
        ],
        margin: [0, 0, 0, 3]
      });
    }

    tContent.push({
      columns: [
        richText(lbl("Total Payable", "invTotalLabel"), { fontSize: fs + 1.8, bold: true, width: "*" }, fontCtx),
        moneyCell(netTotal, { bold: true, fontSize: fs + 2, alignment: "right", width: "auto" }, fontCtx)
      ],
      margin: [0, 2, 0, 4]
    });

    if (isUdhaar && hasPartialPayments) {
      tContent.push({
        columns: [
          richText(lbl("Paid", "khataPaidSoFar"), { fontSize: fs - 0.2, width: "*" }, fontCtx),
          moneyCell(paidAmount, { fontSize: fs - 0.2, alignment: "right", width: "auto" }, fontCtx)
        ]
      });
      tContent.push({
        columns: [
          richText(lbl("Balance Due", "khataBalanceDue"), { fontSize: fs + 0.4, bold: true, color: "#9a3412", width: "*" }, fontCtx),
          moneyCell(dueAmount, { bold: true, fontSize: fs + 0.4, color: "#9a3412", alignment: "right", width: "auto" }, fontCtx)
        ],
        margin: [0, 0, 0, 4]
      });
    }

    if (tg.payment) {
      const payDisplay = isUdhaar ? lbl("UDHAAR (Pending)", "udhaarPendingTag") : (sale.paymentMode || "Cash");
      tContent.push(richText(`${lbl("Paid via", "invPaidVia")}: ${payDisplay}`, { fontSize: fs - 0.3, color: isUdhaar ? "#9a3412" : "#374151" }, fontCtx));
    }
    if (tg.upiId && cfg.upiId) {
      tContent.push(richText(`${lbl("UPI ID", "invPayUpi")}: ${cfg.upiId}`, { fontSize: fs - 0.3, color: "#374151" }, fontCtx));
    }
    if (tg.footer && cfg.footerNote) {
      tContent.push({ canvas: [{ type: "line", x1: 0, y1: 0, x2: lineW, y2: 0, lineWidth: 0.6, dash: { length: 2, space: 2 }, lineColor: "#94a3b8" }], margin: [0, 5, 0, 4] });
      tContent.push(richText(cfg.footerNote, { fontSize: fs - 0.4, color: "#4b5563", alignment: "center" }, fontCtx));
    }

    const thermalDoc = {
      pageSize: { width: rollW, height: "auto" },
      pageMargins: [padX, 10, padX, 12],
      info: { title: `${cfg.shopName || "SarthiPOS"} - ${isUdhaar ? "UDHAAR " : ""}${invNo}`, author: "SarthiPOS" },
      defaultStyle: { font: fontCtx.latinFont, fontSize: fs, color: "#111827" },
      content: tContent
    };
    const blob = await getPdfBlob(thermalDoc, fontCtx);
    const stampDate = sale.createdAtMs ? new Date(sale.createdAtMs) : new Date();
    const fileTag = isUdhaar ? `UDHAAR_${invNo}_${paperSize}` : `${invNo}_${paperSize}`;
    const filename = buildStampedFilename(cfg.shopName || "SarthiPOS", fileTag, "pdf", stampDate);
    const file = new File([blob], filename, { type: "application/pdf" });
    return { blob, file, filename };
  }

  const content = [];

  content.push(
    richText(cfg.shopName || "SarthiPOS Store", { fontSize: 15, bold: true, color: "#111827", alignment: "center", margin: [0, 0, 0, 2] }, fontCtx)
  );

  if (tg.tagline && cfg.tagline) {
    content.push(richText(cfg.tagline, { fontSize: 8.5, color: "#4b5563", alignment: "center", margin: [0, 0, 0, 2] }, fontCtx));
  }
  if (tg.address && cfg.address) {
    content.push(richText(cfg.address, { fontSize: 8.5, color: "#374151", alignment: "center", margin: [0, 0, 0, 2] }, fontCtx));
  }

  const contactParts = [];
  if (tg.phone && cfg.phone) contactParts.push(`Ph: ${cfg.phone}`);
  if (tg.gstin && cfg.gstin) contactParts.push(`GSTIN: ${cfg.gstin}`);
  if (contactParts.length) {
    content.push(richText(contactParts.join("  |  "), { fontSize: 8.2, color: "#374151", alignment: "center", margin: [0, 0, 0, 4] }, fontCtx));
  }

  content.push({
    canvas: [{ type: "line", x1: 0, y1: 0, x2: 363, y2: 0, lineWidth: 0.8, dash: { length: 4, space: 3 }, lineColor: "#cbd5e1" }],
    margin: [0, 4, 0, 8]
  });

  if (isUdhaar) {
    content.push({
      table: {
        widths: ["*"],
        body: [[richText(lbl("UDHAAR • PAYMENT PENDING", "udhaarPendingTag"), { fontSize: 9, bold: true, color: "#9a3412", alignment: "center" }, fontCtx)]]
      },
      layout: {
        fillColor: () => "#fff7ed",
        hLineWidth: () => 0.8,
        vLineWidth: () => 0.8,
        hLineColor: () => "#fdba74",
        vLineColor: () => "#fdba74",
        paddingTop: () => 4,
        paddingBottom: () => 4
      },
      margin: [0, 0, 0, 8]
    });
  }

  content.push({
    columns: [
      richText(`${lbl("Bill No.", "invBillNo")}: ${invNo}`, { fontSize: 8.8, bold: true, color: "#1f2937", width: "*" }, fontCtx),
      richText(`${lbl("Date", "invDate")}: ${dateStr}`, { fontSize: 8.8, bold: true, color: "#1f2937", alignment: "right", width: "auto" }, fontCtx)
    ],
    margin: [0, 0, 0, 6]
  });

  if (tg.customer && (sale.customerName || sale.customerPhone)) {
    const custText = `${lbl("Customer", "invCustomer")}: ${sale.customerName || lbl("Walk-in", "walkInCustomer")}${
      sale.customerPhone ? `  •  ${sale.customerPhone}` : ""
    }`;
    content.push({
      table: { widths: ["*"], body: [[richText(custText, { fontSize: 8.4, color: "#1f2937" }, fontCtx)]] },
      layout: {
        fillColor: () => "#f8fafc",
        hLineWidth: () => 0,
        vLineWidth: () => 0,
        paddingLeft: () => 7,
        paddingRight: () => 7,
        paddingTop: () => 5,
        paddingBottom: () => 5
      },
      margin: [0, 0, 0, 8]
    });
  }

  const tableHeader = [
    richText(lbl("Item", "invItemCol"), { fontSize: 8.2, bold: true, color: "#334155" }, fontCtx),
    richText(lbl("Qty", "invQtyCol"), { fontSize: 8.2, bold: true, color: "#334155", alignment: "center" }, fontCtx),
    richText(
      showDiscountUI ? lbl("MRP", "invMrpCol") : lbl("Rate", "invRateCol"),
      { fontSize: 8.2, bold: true, color: "#334155", alignment: "right" },
      fontCtx
    )
  ];
  if (hasItemDiscounts) {
    tableHeader.push(richText(lbl("Disc.", "invDiscCol"), { fontSize: 8.2, bold: true, color: "#334155", alignment: "right" }, fontCtx));
  }
  tableHeader.push(richText(lbl("Amount", "invAmtCol"), { fontSize: 8.2, bold: true, color: "#334155", alignment: "right" }, fontCtx));

  const tableBody = [tableHeader];

  items.forEach((item, idx) => {
    const mrp = num(item.mrp ?? item.price);
    const qty = num(item.qty);
    const lineDisc = !sale.overrideItemDiscounts ? num(item.discountAmount ?? 0) : 0;
    const lineNet = num(item.lineTotal ?? Math.max(0, mrp * qty - lineDisc));
    const itemNameStr = `${idx + 1}. ${item.name}${item.sizeTag ? ` (${item.sizeTag})` : ""}`;

    const row = [
      richText(itemNameStr, { fontSize: 8.4, color: "#111827" }, fontCtx),
      richText(`${qty} ${item.unit || "pcs"}`, { fontSize: 8.2, color: "#374151", alignment: "center" }, fontCtx),
      moneyCell(mrp, { fontSize: 8.2, color: "#374151", alignment: "right" }, fontCtx)
    ];

    if (hasItemDiscounts) {
      if (lineDisc > 0.005) {
        const hasPct = item.discountType === "percent" && num(item.discountVal) > 0;
        const discStack = [moneyCell(lineDisc, { prefix: "-", bold: true, fontSize: 8.1, color: "#047857", alignment: "right" }, fontCtx)];
        if (hasPct) {
          discStack.push({ text: `(${num(item.discountVal)}%)`, font: fontCtx.latinFont, fontSize: 7, color: "#059669", alignment: "right" });
        }
        row.push({ stack: discStack });
      } else {
        row.push({ text: "—", font: fontCtx.latinFont, fontSize: 8.2, color: "#9ca3af", alignment: "right" });
      }
    }

    row.push(moneyCell(lineNet, { bold: true, fontSize: 8.4, color: "#111827", alignment: "right" }, fontCtx));
    tableBody.push(row);
  });

  const colWidths = hasItemDiscounts ? ["*", "auto", "auto", "auto", "auto"] : ["*", "auto", "auto", "auto"];

  content.push({
    table: { headerRows: 1, widths: colWidths, body: tableBody },
    layout: {
      fillColor: (rowIndex) => (rowIndex === 0 ? "#f1f5f9" : null),
      hLineWidth: (i) => (i === 0 ? 0 : 0.5),
      vLineWidth: () => 0,
      hLineColor: () => "#e5e7eb",
      paddingLeft: () => 4,
      paddingRight: () => 4,
      paddingTop: () => 5,
      paddingBottom: () => 5
    },
    margin: [0, 0, 0, 8]
  });

  const billDiscTag =
    sale.billDiscountType === "percent" && num(sale.billDiscountVal) > 0
      ? ` (${num(sale.billDiscountVal)}%)`
      : "";

  if (showDiscountUI) {
    const discRows = [
      [
        richText(lbl("Marked Price Total (MRP)", "invMarkedTotal"), { fontSize: 8.5, bold: true, color: "#374151" }, fontCtx),
        moneyCell(markedSubtotal, { bold: true, fontSize: 8.5, color: "#374151", alignment: "right" }, fontCtx)
      ]
    ];
    if (itemDiscountTotal > 0.005) {
      discRows.push([
        richText(lbl("Item Discount", "invItemDiscRow"), { fontSize: 8.5, bold: true, color: "#047857" }, fontCtx),
        moneyCell(itemDiscountTotal, { prefix: "-", bold: true, fontSize: 8.5, color: "#047857", alignment: "right" }, fontCtx)
      ]);
    }
    if (billDiscountAmount > 0.005) {
      discRows.push([
        richText(`${lbl("Bill Discount", "invBillDiscRow")}${billDiscTag}`, { fontSize: 8.5, bold: true, color: "#047857" }, fontCtx),
        moneyCell(billDiscountAmount, { prefix: "-", bold: true, fontSize: 8.5, color: "#047857", alignment: "right" }, fontCtx)
      ]);
    }

    content.push({
      table: { widths: ["*", "auto"], body: discRows },
      layout: {
        fillColor: () => "#f8fafc",
        hLineWidth: () => 0,
        vLineWidth: () => 0,
        paddingLeft: () => 7,
        paddingRight: () => 7,
        paddingTop: () => 3.5,
        paddingBottom: () => 3.5
      },
      margin: [0, 0, 0, 6]
    });
  }

  content.push({
    table: {
      widths: ["*", "auto"],
      body: [[
        richText(lbl("Total Payable", "invTotalLabel"), { fontSize: 11, bold: true, color: "#111827" }, fontCtx),
        moneyCell(netTotal, { bold: true, fontSize: 12.5, color: "#111827", alignment: "right" }, fontCtx)
      ]]
    },
    layout: {
      hLineWidth: (i) => (i === 0 ? 1.4 : 0),
      vLineWidth: () => 0,
      hLineColor: () => "#111827",
      paddingLeft: () => 0,
      paddingRight: () => 0,
      paddingTop: () => 6,
      paddingBottom: () => 4
    },
    margin: [0, 2, 0, 6]
  });

  if (isUdhaar && hasPartialPayments) {
    content.push({
      table: {
        widths: ["*", "auto"],
        body: [
          [
            richText(lbl("Paid", "khataPaidSoFar"), { fontSize: 8.4, color: "#9a3412" }, fontCtx),
            moneyCell(paidAmount, { bold: true, fontSize: 8.4, color: "#9a3412", alignment: "right" }, fontCtx)
          ],
          [
            richText(lbl("Balance Due", "khataBalanceDue"), { fontSize: 9, bold: true, color: "#9a3412" }, fontCtx),
            moneyCell(dueAmount, { bold: true, fontSize: 9.2, color: "#9a3412", alignment: "right" }, fontCtx)
          ]
        ]
      },
      layout: {
        fillColor: () => "#fff7ed",
        hLineWidth: () => 0.6,
        vLineWidth: () => 0.6,
        hLineColor: () => "#fdba74",
        vLineColor: () => "#fdba74",
        paddingLeft: () => 7,
        paddingRight: () => 7,
        paddingTop: () => 4,
        paddingBottom: () => 4
      },
      margin: [0, 0, 0, 6]
    });
  }

  if (showDiscountUI) {
    const savedNode = fontCtx.hasNativeRupee
      ? richText(`${lbl("You Saved", "invYouSaved")}: ₹${totalDiscount.toFixed(2)}`, { fontSize: 9.2, bold: true, color: "#065f46", alignment: "center" }, fontCtx)
      : {
          columns: [
            { text: "", width: "*" },
            richText(`${lbl("You Saved", "invYouSaved")}: `, { fontSize: 9.2, bold: true, color: "#065f46", width: "auto" }, fontCtx),
            { svg: buildRupeeSvg("#065f46"), width: 5.8, height: 7.8, margin: [0, 1.2, 1.2, 0] },
            { text: totalDiscount.toFixed(2), font: fontCtx.latinFont, fontSize: 9.2, bold: true, color: "#065f46", width: "auto" },
            { text: "", width: "*" }
          ],
          columnGap: 0
        };

    content.push({
      table: { widths: ["*"], body: [[savedNode]] },
      layout: {
        fillColor: () => "#ecfdf5",
        hLineWidth: () => 0.7,
        vLineWidth: () => 0.7,
        hLineColor: () => "#6ee7b7",
        vLineColor: () => "#6ee7b7",
        paddingLeft: () => 6,
        paddingRight: () => 6,
        paddingTop: () => 5,
        paddingBottom: () => 5
      },
      margin: [0, 0, 0, 8]
    });
  }

  const showPay = Boolean(tg.payment);
  const showUpi = Boolean(tg.upiId && cfg.upiId);
  if (showPay || showUpi) {
    const payDisplay = isUdhaar ? lbl("UDHAAR (Pending)", "udhaarPendingTag") : (sale.paymentMode || "Cash");
    content.push({
      columns: [
        showPay
          ? richText(`${lbl("Paid via", "invPaidVia")}: ${payDisplay}`, { fontSize: 8.3, color: isUdhaar ? "#9a3412" : "#4b5563", bold: isUdhaar, width: "*" }, fontCtx)
          : { text: "", width: "*" },
        showUpi
          ? richText(`${lbl("UPI ID", "invPayUpi")}: ${cfg.upiId}`, { fontSize: 8.3, color: "#4b5563", alignment: "right", width: "auto" }, fontCtx)
          : { text: "", width: "auto" }
      ],
      margin: [0, 2, 0, 6]
    });
  }

  if (tg.footer && cfg.footerNote) {
    content.push({
      canvas: [{ type: "line", x1: 0, y1: 0, x2: 363, y2: 0, lineWidth: 0.7, dash: { length: 3, space: 3 }, lineColor: "#cbd5e1" }],
      margin: [0, 4, 0, 6]
    });
    content.push(richText(cfg.footerNote, { fontSize: 8.3, color: "#4b5563", alignment: "center" }, fontCtx));
  }

  const docDefinition = {
    pageSize: "A5",
    pageOrientation: "portrait",
    pageMargins: [28, 26, 28, 28],
    info: {
      title: `${cfg.shopName || "SarthiPOS"} - ${isUdhaar ? "UDHAAR " : ""}${invNo}`,
      author: "SarthiPOS"
    },
    defaultStyle: { font: fontCtx.latinFont, fontSize: 8.5, color: "#111827" },
    footer: (currentPage, pageCount) => ({
      columns: [
        richText(lbl("Generated by SarthiPOS", "pdfFooterBrand"), { fontSize: 7.2, color: "#94a3b8" }, fontCtx),
        pageCount > 1
          ? { text: `Page ${currentPage} / ${pageCount}`, font: fontCtx.latinFont, fontSize: 7.2, color: "#94a3b8", alignment: "right" }
          : { text: "" }
      ],
      margin: [28, 6, 28, 0]
    }),
    content
  };

  const blob = await getPdfBlob(docDefinition, fontCtx);
  const stampDate = sale.createdAtMs ? new Date(sale.createdAtMs) : new Date();
  // Explicitly mark Udhaar PDFs in the filename so shopkeeper can locate pending credits instantly
  const fileTag = isUdhaar ? `UDHAAR_${invNo}` : invNo;
  const filename = buildStampedFilename(cfg.shopName || "SarthiPOS", fileTag, "pdf", stampDate);
  const file = new File([blob], filename, { type: "application/pdf" });

  return { blob, file, filename };
}

export async function downloadInvoicePDF(sale, config, showToast, triggerBtn = null) {
  if (triggerBtn) triggerBtn.disabled = true;
  try {
    const { blob, filename } = await generateInvoicePDF(sale, config);
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  } catch (err) {
    console.error("PDF download error:", err);
    showToast(err?.message === "PDF_LIB_MISSING" ? t("toastPdfLibMissing") : t("toastPdfError"), true);
  } finally {
    if (triggerBtn) triggerBtn.disabled = false;
  }
}

let cachedSharePdf = { key: "", blob: null, file: null, filename: "" };

export async function shareInvoiceWhatsApp(sale, config, showToast, triggerBtn = null, phoneOverride = "", waPref = "ask") {
  if (triggerBtn) triggerBtn.disabled = true;
  try {
    const itemsSig = (sale.items || []).map((x) => `${x.name}:${x.qty}:${x.lineTotal ?? x.mrp}`).join(",");
    const cacheKey = `${sale.id || sale.invoiceNo}|${sale.total}|${sale.paymentMode}|${sale.paidAmount || 0}|${sale.dueAmount || 0}|${sale.customerName || ""}|${sale.customerPhone || ""}|${sale.isEdited ? 1 : 0}|${itemsSig}|${config?.shopName || ""}|${config?.address || ""}|${config?.phone || ""}|${config?.paperSize || "a5"}|${getLang()}`;
    let blob, file, filename;
    if (cachedSharePdf.key === cacheKey && cachedSharePdf.file) {
      ({ blob, file, filename } = cachedSharePdf);
    } else {
      ({ blob, file, filename } = await generateInvoicePDF(sale, config));
      cachedSharePdf = { key: cacheKey, blob, file, filename };
    }
    const shop = config?.shopName || "SarthiPOS Store";
    const total = num(sale.total).toFixed(2);
    const saved = num(sale.totalDiscount);
    const inv = sale.invoiceNo || "Bill";
    const isUdhaar = isUdhaarSale(sale);
    const lang = getLang();

    const savedLineHi = saved > 0.005 ? `\nकुल बचत: ₹${saved.toFixed(2)}` : "";
    const savedLineEn = saved > 0.005 ? `\nYou Saved: ₹${saved.toFixed(2)}` : "";
    const udhaarLineHi = isUdhaar ? "\nस्टेटस: *उधार (पेमेंट बाकी)*" : "";
    const udhaarLineEn = isUdhaar ? "\nStatus: *UDHAAR (Payment Pending)*" : "";

    const textMsg =
      lang === "hi"
        ? `नमस्ते! *${shop}* से खरीदारी के लिए धन्यवाद।\nबिल नं: ${inv}\nकुल रकम: ₹${total}${savedLineHi}${udhaarLineHi}\nआपका PDF बिल साथ में है।`
        : `Hello! Thank you for shopping at *${shop}*.\nBill No: ${inv}\nTotal: ₹${total}${savedLineEn}${udhaarLineEn}\nPlease find your PDF invoice attached.`;

    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({
          title: `${shop} - ${inv}`,
          text: textMsg,
          files: [file]
        });
        return;
      } catch (shareErr) {
        if (shareErr?.name === "AbortError") return;
        if (shareErr?.name === "NotAllowedError") {
          showToast(t("toastShareGestureRetry"));
          return;
        }
        throw shareErr;
      }
    }

    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);

    const phoneWithCode = normalizeWaPhone(phoneOverride || sale.customerPhone);
    openWhatsAppChatUrl(phoneWithCode, textMsg, waPref);
    showToast(t("toastPdfDesktopFallback"));
  } catch (err) {
    if (err?.name === "AbortError") return;
    console.error("WhatsApp share error:", err);
    showToast(err?.message === "PDF_LIB_MISSING" ? t("toastPdfLibMissing") : t("toastPdfError"), true);
  } finally {
    if (triggerBtn) triggerBtn.disabled = false;
  }
}

// =========================================================
// PURE-TEXT VECTOR DAILY / MONTHLY REPORT PDF (pdfmake — A4)
// =========================================================
export async function downloadDailyReportPDF(reportData, config, showToast, triggerBtn = null) {
  if (triggerBtn) triggerBtn.disabled = true;
  try {
    if (!window.pdfMake?.createPdf) {
      throw new Error("PDF_LIB_MISSING");
    }

    const defaults = getDefaultInvoiceConfig();
    const cfg = { ...defaults, ...config };
    const {
      date,
      periodMode = "day",
      dailyReport,
      sales = [],
      lowStockItems = [],
      outCount = 0,
      lowOnlyCount = 0
    } = reportData;

    const isMonth = periodMode === "month";

    const needsDeva =
      getLang() === "hi" ||
      DEVA_TEST_RE.test(cfg.shopName || "") ||
      DEVA_TEST_RE.test(cfg.address || "") ||
      sales.some((s) => DEVA_TEST_RE.test(s.customerName || "")) ||
      lowStockItems.some((i) => DEVA_TEST_RE.test(`${i.name || ""} ${i.group || ""} ${i.subgroup || ""}`));

    const fontCtx = await preparePdfFontContext(needsDeva);
    const useHiLabels = getLang() === "hi" && fontCtx.hasDevaFont;
    const lbl = (en, hiKey) => (useHiLabels ? t(hiKey) : en);

    const r = dailyReport || {};
    const rev = Math.max(0, num(r.revenue));
    const orders = Math.max(0, Math.round(num(r.orders)));
    const cash = Math.max(0, num(r.cash));
    const upi = Math.max(0, num(r.upi));
    const card = Math.max(0, num(r.card));
    const udhaar = Math.max(0, num(r.udhaar));
    const units = Math.max(0, num(r.unitsSold));
    const profit = num(r.profit);
    const hasProfitData = sales.some((s) => num(s.totalCost) > 0) || profit !== 0;
    const totalDisc = sales.reduce((acc, s) => acc + num(s.totalDiscount), 0);

    const genTime = new Date().toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
    const subInfo = [cfg.address, cfg.phone ? `Ph: ${cfg.phone}` : ""].filter(Boolean).join("  •  ");
    const reportTitleTxt = isMonth
      ? lbl("Monthly Sales Report", "monthlyReportTitle")
      : lbl("Daily Sales Report", "dailyReportTitle");

    const payLines = [
      {
        columns: [
          richText(`${lbl("Cash", "cash")}:`, { fontSize: 7.4, color: "#475569", width: "*" }, fontCtx),
          moneyCell(cash, { bold: true, fontSize: 7.6, color: "#111827", alignment: "right", width: "auto" }, fontCtx)
        ]
      },
      {
        columns: [
          richText(`${lbl("UPI", "upi")}:`, { fontSize: 7.4, color: "#475569", width: "*" }, fontCtx),
          moneyCell(upi, { bold: true, fontSize: 7.6, color: "#111827", alignment: "right", width: "auto" }, fontCtx)
        ]
      },
      {
        columns: [
          richText(`${lbl("Card", "card")}:`, { fontSize: 7.4, color: "#475569", width: "*" }, fontCtx),
          moneyCell(card, { bold: true, fontSize: 7.6, color: "#111827", alignment: "right", width: "auto" }, fontCtx)
        ]
      },
      {
        columns: [
          richText(`${lbl("Udhaar", "udhaar")}:`, { fontSize: 7.4, bold: udhaar > 0, color: udhaar > 0 ? "#9a3412" : "#475569", width: "*" }, fontCtx),
          moneyCell(udhaar, { bold: true, fontSize: 7.6, color: udhaar > 0 ? "#9a3412" : "#111827", alignment: "right", width: "auto" }, fontCtx)
        ]
      }
    ];

    const content = [
      {
        columns: [
          {
            stack: [
              richText(cfg.shopName || "SarthiPOS Store", { fontSize: 15, bold: true, color: "#111827" }, fontCtx),
              subInfo ? richText(subInfo, { fontSize: 8.4, color: "#4b5563", margin: [0, 2, 0, 0] }, fontCtx) : { text: "" }
            ],
            width: "*"
          },
          {
            stack: [
              richText(reportTitleTxt, { fontSize: 12, bold: true, color: "#3b5ba9", alignment: "right" }, fontCtx),
              richText(`${lbl("Date", "invDate")}: ${date}  |  ${lbl("Generated", "reportGeneratedAt")}: ${genTime}`, { fontSize: 8.2, color: "#4b5563", alignment: "right", margin: [0, 3, 0, 0] }, fontCtx)
            ],
            width: "auto"
          }
        ],
        margin: [0, 0, 0, 6]
      },
      {
        canvas: [{ type: "line", x1: 0, y1: 0, x2: 531, y2: 0, lineWidth: 1, lineColor: "#cbd5e1" }],
        margin: [0, 0, 0, 10]
      },
      // Redesigned Smart 4 KPI Cards
      {
        table: {
          widths: ["25%", "20%", "35%", "20%"],
          body: [[
            {
              fillColor: "#eff4ff",
              stack: [
                richText(lbl("Total Sales", "totalSales"), { fontSize: 7.6, bold: true, color: "#475569" }, fontCtx),
                moneyCell(rev, { bold: true, fontSize: 11.2, color: "#1e3a8a", alignment: "left", margin: [0, 3, 0, 2] }, fontCtx),
                {
                  columns: [
                    richText(`${lbl("Disc", "reportColDisc")}:`, { fontSize: 7.3, color: "#475569", width: "auto" }, fontCtx),
                    moneyCell(totalDisc, { fontSize: 7.3, color: "#475569", alignment: "left", width: "auto", margin: [2, 0, 0, 0] }, fontCtx)
                  ],
                  columnGap: 0
                },
                hasProfitData
                  ? {
                      columns: [
                        richText(`${lbl("Est. Profit", "estProfitLabel")}:`, { fontSize: 7.4, bold: true, color: profit < 0 ? "#b91c1c" : "#047857", width: "auto" }, fontCtx),
                        moneyCell(profit, { bold: true, fontSize: 7.4, color: profit < 0 ? "#b91c1c" : "#047857", alignment: "left", width: "auto", margin: [2, 0, 0, 0] }, fontCtx)
                      ],
                      columnGap: 0,
                      margin: [0, 1, 0, 0]
                    }
                  : { text: "" }
              ]
            },
            {
              fillColor: "#f8fafc",
              stack: [
                richText(lbl("Bills & Units", "billsAndUnits"), { fontSize: 7.6, bold: true, color: "#475569" }, fontCtx),
                richText(`${orders} ${lbl("Bills", "billsWord")}`, { fontSize: 11, bold: true, color: "#111827", margin: [0, 3, 0, 2] }, fontCtx),
                richText(`${units} ${lbl("units", "unitsWord")}`, { fontSize: 7.5, color: "#64748b" }, fontCtx)
              ]
            },
            {
              fillColor: "#f8fafc",
              stack: [
                richText(lbl("Payment Split", "paymentSplitTitle"), { fontSize: 7.6, bold: true, color: "#475569", margin: [0, 0, 0, 3] }, fontCtx),
                ...payLines
              ]
            },
            {
              fillColor: "#fff7ed",
              stack: [
                richText(lbl("Stock Alerts", "stockAlertsTitle"), { fontSize: 7.6, bold: true, color: "#9a3412" }, fontCtx),
                { text: String(lowStockItems.length), font: fontCtx.latinFont, fontSize: 11.5, bold: true, color: "#9a3412", margin: [0, 3, 0, 2] },
                richText(`${outCount} ${lbl("Out", "outShort")} • ${lowOnlyCount} ${lbl("Low", "lowShort")}`, { fontSize: 7.4, color: "#9a3412" }, fontCtx)
              ]
            }
          ]]
        },
        layout: {
          hLineWidth: () => 0.6,
          vLineWidth: () => 0.6,
          hLineColor: () => "#e2e8f0",
          vLineColor: () => "#e2e8f0",
          paddingLeft: () => 6,
          paddingRight: () => 6,
          paddingTop: () => 5,
          paddingBottom: () => 5
        },
        margin: [0, 0, 0, 14]
      }
    ];

    content.push(
      richText(`${lbl("Bills Summary", "reportBillsSection")} (${sales.length})`, { fontSize: 11, bold: true, color: "#111827", margin: [0, 0, 0, 6] }, fontCtx)
    );

    if (!sales.length) {
      content.push({
        table: { widths: ["*"], body: [[richText(lbl("No bills recorded for this period yet.", "noSalesYet"), { fontSize: 9, color: "#64748b", alignment: "center" }, fontCtx)]] },
        layout: { fillColor: () => "#f8fafc", hLineWidth: () => 0, vLineWidth: () => 0, paddingTop: () => 8, paddingBottom: () => 8 },
        margin: [0, 0, 0, 14]
      });
    } else {
      const billsBody = [[
        { text: "#", font: fontCtx.latinFont, fontSize: 8, bold: true, color: "#334155" },
        richText(lbl("Bill No.", "reportColBill"), { fontSize: 8, bold: true, color: "#334155" }, fontCtx),
        richText(lbl("Date / Time", "reportColTime"), { fontSize: 8, bold: true, color: "#334155" }, fontCtx),
        richText(lbl("Customer", "reportColCustomer"), { fontSize: 8, bold: true, color: "#334155" }, fontCtx),
        richText(lbl("Mode", "reportColMode"), { fontSize: 8, bold: true, color: "#334155" }, fontCtx),
        richText(lbl("MRP", "reportColMrp"), { fontSize: 8, bold: true, color: "#334155", alignment: "right" }, fontCtx),
        richText(lbl("Disc", "reportColDisc"), { fontSize: 8, bold: true, color: "#334155", alignment: "right" }, fontCtx),
        richText(lbl("Net", "reportColNet"), { fontSize: 8, bold: true, color: "#334155", alignment: "right" }, fontCtx)
      ]];

      let sumMrp = 0;
      let sumDisc = 0;
      let sumNet = 0;

      sales.forEach((s, idx) => {
        const sMrp = num(s.subtotal ?? s.total);
        const sDisc = num(s.totalDiscount ?? 0);
        const sNet = num(s.total ?? 0);
        const isUd = isUdhaarSale(s);
        sumMrp += sMrp;
        sumDisc += sDisc;
        sumNet += sNet;

        billsBody.push([
          { text: String(idx + 1), font: fontCtx.latinFont, fontSize: 8, color: "#475569" },
          richText(s.invoiceNo || "-", { fontSize: 8, bold: true, color: "#111827" }, fontCtx),
          richText(s.displayTime || s.date || "", { fontSize: 7.6, color: "#475569" }, fontCtx),
          richText(s.customerName || lbl("Walk-in", "walkInCustomer"), { fontSize: 8, color: "#1f2937" }, fontCtx),
          richText(
            isUd
              ? (() => {
                  const pArr = Array.isArray(s.partialPayments) ? s.partialPayments : [];
                  const paidAmt = Math.min(sNet, num(s.paidAmount ?? pArr.reduce((a, p) => a + num(p.amount), 0)));
                  const remDue = Math.max(0, Math.round((sNet - paidAmt) * 100) / 100);
                  return paidAmt > 0.005
                    ? `${lbl("Udhaar", "udhaar")} (${lbl("Due", "dueShortWord")} ₹${remDue.toFixed(0)})`
                    : lbl("Udhaar", "udhaar");
                })()
              : (s.paymentMode || "Cash"),
            { fontSize: 8, bold: isUd, color: isUd ? "#9a3412" : "#1f2937" },
            fontCtx
          ),
          moneyCell(sMrp, { fontSize: 8, color: "#374151", alignment: "right" }, fontCtx),
          sDisc > 0.005
            ? moneyCell(sDisc, { prefix: "-", fontSize: 8, color: "#047857", alignment: "right" }, fontCtx)
            : { text: "—", font: fontCtx.latinFont, fontSize: 8, color: "#94a3b8", alignment: "right" },
          moneyCell(sNet, { bold: true, fontSize: 8, color: "#111827", alignment: "right" }, fontCtx)
        ]);
      });

      billsBody.push([
        richText(lbl("Period Totals", "reportTotalsLabel"), { colSpan: 5, fontSize: 8.5, bold: true, color: "#1e3a8a" }, fontCtx),
        {}, {}, {}, {},
        moneyCell(sumMrp, { bold: true, fontSize: 8.5, color: "#1e3a8a", alignment: "right" }, fontCtx),
        moneyCell(sumDisc, { prefix: "-", bold: true, fontSize: 8.5, color: "#1e3a8a", alignment: "right" }, fontCtx),
        moneyCell(sumNet, { bold: true, fontSize: 8.8, color: "#1e3a8a", alignment: "right" }, fontCtx)
      ]);

      const lastIdx = billsBody.length - 1;
      content.push({
        table: {
          headerRows: 1,
          widths: [18, "auto", "auto", "*", "auto", "auto", "auto", "auto"],
          body: billsBody
        },
        layout: {
          fillColor: (rowIndex) => (rowIndex === 0 ? "#f1f5f9" : rowIndex === lastIdx ? "#eff4ff" : null),
          hLineWidth: (i) => (i === 0 ? 0 : 0.5),
          vLineWidth: () => 0,
          hLineColor: () => "#e5e7eb",
          paddingLeft: () => 4,
          paddingRight: () => 4,
          paddingTop: () => 4.5,
          paddingBottom: () => 4.5
        },
        margin: [0, 0, 0, 14]
      });
    }

    content.push(
      richText(`${lbl("Low / Out of Stock Items", "reportLowStockSection")} (${lowStockItems.length})`, { fontSize: 10.5, bold: true, color: "#9a3412", margin: [0, 2, 0, 6] }, fontCtx)
    );

    if (!lowStockItems.length) {
      content.push({
        table: { widths: ["*"], body: [[richText(lbl("All inventory items are adequately stocked.", "reportAllStockOk"), { fontSize: 8.5, bold: true, color: "#065f46" }, fontCtx)]] },
        layout: { fillColor: () => "#ecfdf5", hLineWidth: () => 0, vLineWidth: () => 0, paddingLeft: () => 8, paddingTop: () => 6, paddingBottom: () => 6 }
      });
    } else {
      const lowBody = lowStockItems.map((it) => {
        const st = num(it.stock);
        const grp = [it.group, it.subgroup].filter(Boolean).join(" / ");
        return [
          richText(it.name, { fontSize: 8.3, color: "#1f2937" }, fontCtx),
          richText(grp || "—", { fontSize: 8, color: "#64748b" }, fontCtx),
          richText(`${st} ${it.unit || "pcs"} (Min ${num(it.minStock ?? 5)})`, { fontSize: 8.2, bold: true, color: st <= 0 ? "#b91c1c" : "#b45309", alignment: "right" }, fontCtx)
        ];
      });
      content.push({
        table: { widths: ["*", "auto", "auto"], body: lowBody },
        layout: {
          hLineWidth: (i) => (i === 0 ? 0 : 0.4),
          vLineWidth: () => 0,
          hLineColor: () => "#f1f5f9",
          paddingLeft: () => 4,
          paddingRight: () => 4,
          paddingTop: () => 4,
          paddingBottom: () => 4
        }
      });
    }

    const docDefinition = {
      pageSize: "A4",
      pageOrientation: "portrait",
      pageMargins: [32, 30, 32, 32],
      info: {
        title: `${cfg.shopName || "SarthiPOS"} ${isMonth ? "Monthly" : "Daily"} Report ${date}`,
        author: "SarthiPOS"
      },
      defaultStyle: { font: fontCtx.latinFont, fontSize: 8.5, color: "#111827" },
      footer: (currentPage, pageCount) => ({
        columns: [
          richText(lbl("SarthiPOS Report", "pdfReportFooter"), { fontSize: 7.5, color: "#94a3b8" }, fontCtx),
          { text: `Page ${currentPage} / ${pageCount}`, font: fontCtx.latinFont, fontSize: 7.5, color: "#94a3b8", alignment: "right" }
        ],
        margin: [32, 8, 32, 0]
      }),
      content
    };

    const blob = await getPdfBlob(docDefinition, fontCtx);
    const reportTag = `${isMonth ? "MonthlyReport" : "DailyReport"}-${date}${udhaar > 0 ? "_WithUDHAAR" : ""}`;
    const fname = buildStampedFilename(cfg.shopName || "SarthiPOS", reportTag, "pdf");
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = fname;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    showToast(t("toastReportDownloaded"));
  } catch (err) {
    console.error("Report PDF error:", err);
    showToast(err?.message === "PDF_LIB_MISSING" ? t("toastPdfLibMissing") : t("toastPdfError"), true);
  } finally {
    if (triggerBtn) triggerBtn.disabled = false;
  }
}

let afterPrintBound = false;
export function printInvoice(sale, config) {
  const printStage = document.getElementById("print-stage");
  const isThermal = config?.paperSize === "58mm" || config?.paperSize === "80mm";
  document.body.classList.toggle("print-thermal", isThermal);
  printStage.innerHTML = buildInvoiceHTML(sale, config);

  if (!afterPrintBound) {
    afterPrintBound = true;
    window.addEventListener("afterprint", () => {
      const stage = document.getElementById("print-stage");
      if (stage) stage.innerHTML = "";
      document.body.classList.remove("print-thermal");
    });
  }
  window.print();
}
