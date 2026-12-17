import { t, getLang } from "./i18n.js";

const FONT_STACK = "'Plus Jakarta Sans', 'Noto Sans Devanagari', system-ui, sans-serif";
const DEVA_TEST_RE = /[\u0900-\u097F\uA8E0-\uA8FF]/;
const DEVA_SPLIT_RE = /([\u0900-\u097F\uA8E0-\uA8FF]+)/g;

// TrueType (.ttf) static fonts from official Noto Fonts repo via jsDelivr (CORS-enabled, OFL-1.1).
// NotoSans provides crisp vector Latin + numerals + native ₹ (U+20B9).
// NotoSansDevanagari provides full OpenType GSUB/GPOS shaping for Hindi matras & conjuncts.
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

// In-memory cache so fonts are fetched at most once per browser session
const fontVfsCache = {};
const fontFetchPromises = {};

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
    try {
      const res = await fetch(url, { mode: "cors", cache: "force-cache" });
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
    }
  })();

  return fontFetchPromises[filename];
}

// Inline vector <svg> glyph path for ₹ (U+20B9) — used automatically if offline/CDN blocks NotoSans TTF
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

// Splits mixed English + Devanagari + ₹ strings into styled multi-font text runs
// so both scripts & ₹ render natively as crisp vector glyphs on the same line.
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

// Renders a crisp vector currency amount:
// - Primary: native embedded Unicode ₹ (U+20B9) from NotoSans TTF
// - Offline fallback: inline vector <svg> path for ₹ beside the numeric amount
function moneyCell(amount, opts = {}, fontCtx) {
  const {
    prefix = "",
    bold = false,
    fontSize = 8.5,
    color = "#111827",
    alignment = "right",
    margin = [0, 0, 0, 0]
  } = opts;

  const formattedNum = num(amount).toFixed(2);

  if (fontCtx.hasNativeRupee) {
    return {
      text: `${prefix}₹${formattedNum}`,
      font: fontCtx.latinFont,
      bold,
      fontSize,
      color,
      alignment,
      margin
    };
  }

  // Inline vector <svg> ₹ fallback (zero rasterization, sharp at any zoom)
  const svgW = Math.max(5.2, fontSize * 0.62);
  const svgH = Math.max(6.8, fontSize * 0.84);
  const cols = [];
  if (alignment === "right" || alignment === "center") cols.push({ text: "", width: "*" });
  if (prefix) {
    cols.push({ text: prefix, width: "auto", font: fontCtx.latinFont, bold, fontSize, color });
  }
  cols.push({ svg: buildRupeeSvg(color), width: svgW, height: svgH, margin: [0, fontSize * 0.12, 1.2, 0] });
  cols.push({ text: formattedNum, width: "auto", font: fontCtx.latinFont, bold, fontSize, color });
  if (alignment === "center") cols.push({ text: "", width: "*" });

  return { columns: cols, columnGap: 0, margin };
}

function getPdfBlob(docDefinition, fontCtx) {
  return new Promise((resolve, reject) => {
    try {
      const pm = window.pdfMake;
      let pdfDoc;
      if (typeof pm.addVirtualFileSystem === "function" && typeof pm.addFonts === "function") {
        // pdfmake 0.2.15+ (preserves bundled Roboto VFS while merging NotoSans + NotoDeva)
        if (Object.keys(fontCtx.customVfs).length) {
          pm.addVirtualFileSystem(fontCtx.customVfs);
        }
        if (Object.keys(fontCtx.customFonts).length) {
          pm.addFonts(fontCtx.customFonts);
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
    .slice(0, 32) || "File";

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
    prefix: "INV-",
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
    hasItemDiscounts
  };
}

// =========================================================
// HTML BUILDER (For Live Preview, Modal & Browser Print)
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
    hasItemDiscounts
  } = resolveSaleMeta(sale, config);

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

      <div style="display:flex;justify-content:space-between;font-size:12px;color:#374151;margin-bottom:10px;gap:8px;flex-wrap:wrap;">
        <div><strong>${esc(t("invBillNo"))}:</strong> ${esc(sale.invoiceNo || "INV-1001")}</div>
        <div><strong>${esc(t("invDate"))}:</strong> ${esc(dateStr)}</div>
      </div>

      ${
        tg.customer && (sale.customerName || sale.customerPhone)
          ? `<div style="font-size:12px;background:#f9fafb;padding:8px 10px;border-radius:8px;margin-bottom:12px;color:#1f2937;">
              <strong>${esc(t("invCustomer"))}:</strong> ${esc(sale.customerName || "Walk-in")}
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
        showDiscountUI
          ? `<div style="margin-top:8px;padding:7px 10px;border-radius:8px;background:#ecfdf5;border:1px solid #a7f3d0;color:#065f46;font-size:12.5px;font-weight:800;text-align:center;">
              ${esc(t("invYouSaved"))}: ₹${totalDiscount.toFixed(2)}
            </div>`
          : ""
      }

      <div style="margin-top:10px;font-size:12px;color:#4b5563;display:flex;justify-content:space-between;flex-wrap:wrap;gap:6px;">
        ${tg.payment ? `<div><strong>${esc(t("invPaidVia"))}:</strong> ${esc(sale.paymentMode || "Cash")}</div>` : ""}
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
// PURE-TEXT VECTOR INVOICE PDF (pdfmake — A5 Portrait)
// Embedded NotoSans (₹ + Latin) & NotoSansDevanagari (Hindi OpenType Shaping)
// + Inline Vector SVG ₹ Fallback if offline. Zero images, zero cropping!
// =========================================================
function saleHasDevanagari(sale, cfg) {
  const langIsHi = getLang() === "hi";
  if (langIsHi) return true;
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
    hasItemDiscounts
  } = resolveSaleMeta(sale, config);

  const fontCtx = await preparePdfFontContext(saleHasDevanagari(sale, cfg));
  const useHiLabels = getLang() === "hi" && fontCtx.hasDevaFont;
  const lbl = (en, hiKey) => (useHiLabels ? t(hiKey) : en);

  const dateStr = sale.displayTime || sale.date || new Date().toLocaleDateString("en-IN");
  const invNo = sale.invoiceNo || "INV-1001";

  const content = [];

  // --- 1. Shop Header ---
  content.push(
    richText(cfg.shopName || "SarthiPOS Store", { fontSize: 15, bold: true, color: "#111827", alignment: "center", margin: [0, 0, 0, 2] }, fontCtx)
  );

  if (tg.tagline && cfg.tagline) {
    content.push(
      richText(cfg.tagline, { fontSize: 8.5, color: "#4b5563", alignment: "center", margin: [0, 0, 0, 2] }, fontCtx)
    );
  }
  if (tg.address && cfg.address) {
    content.push(
      richText(cfg.address, { fontSize: 8.5, color: "#374151", alignment: "center", margin: [0, 0, 0, 2] }, fontCtx)
    );
  }

  const contactParts = [];
  if (tg.phone && cfg.phone) contactParts.push(`Ph: ${cfg.phone}`);
  if (tg.gstin && cfg.gstin) contactParts.push(`GSTIN: ${cfg.gstin}`);
  if (contactParts.length) {
    content.push(
      richText(contactParts.join("  |  "), { fontSize: 8.2, color: "#374151", alignment: "center", margin: [0, 0, 0, 4] }, fontCtx)
    );
  }

  // Dashed vector divider
  content.push({
    canvas: [{ type: "line", x1: 0, y1: 0, x2: 363, y2: 0, lineWidth: 0.8, dash: { length: 4, space: 3 }, lineColor: "#cbd5e1" }],
    margin: [0, 4, 0, 8]
  });

  // --- 2. Bill Meta ---
  content.push({
    columns: [
      richText(`${lbl("Bill No.", "invBillNo")}: ${invNo}`, { fontSize: 8.8, bold: true, color: "#1f2937", width: "*" }, fontCtx),
      richText(`${lbl("Date", "invDate")}: ${dateStr}`, { fontSize: 8.8, bold: true, color: "#1f2937", alignment: "right", width: "auto" }, fontCtx)
    ],
    margin: [0, 0, 0, 6]
  });

  // --- 3. Customer Box ---
  if (tg.customer && (sale.customerName || sale.customerPhone)) {
    const custText = `${lbl("Customer", "invCustomer")}: ${sale.customerName || "Walk-in"}${
      sale.customerPhone ? `  •  ${sale.customerPhone}` : ""
    }`;
    content.push({
      table: {
        widths: ["*"],
        body: [[richText(custText, { fontSize: 8.4, color: "#1f2937" }, fontCtx)]]
      },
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

  // --- 4. Items Table (Repeating Header on Multi-Page, Auto-Wrap, Zero Crop) ---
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
    table: {
      headerRows: 1,
      widths: colWidths,
      body: tableBody
    },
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

  // --- 5. Discount Summary Box ---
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

  // --- 6. Grand Total Bar ---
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

  // --- 7. You Saved Highlight ---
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

  // --- 8. Payment Mode & UPI ID ---
  const showPay = Boolean(tg.payment);
  const showUpi = Boolean(tg.upiId && cfg.upiId);
  if (showPay || showUpi) {
    content.push({
      columns: [
        showPay
          ? richText(`${lbl("Paid via", "invPaidVia")}: ${sale.paymentMode || "Cash"}`, { fontSize: 8.3, color: "#4b5563", width: "*" }, fontCtx)
          : { text: "", width: "*" },
        showUpi
          ? richText(`${lbl("UPI ID", "invPayUpi")}: ${cfg.upiId}`, { fontSize: 8.3, color: "#4b5563", alignment: "right", width: "auto" }, fontCtx)
          : { text: "", width: "auto" }
      ],
      margin: [0, 2, 0, 6]
    });
  }

  // --- 9. Footer Note ---
  if (tg.footer && cfg.footerNote) {
    content.push({
      canvas: [{ type: "line", x1: 0, y1: 0, x2: 363, y2: 0, lineWidth: 0.7, dash: { length: 3, space: 3 }, lineColor: "#cbd5e1" }],
      margin: [0, 4, 0, 6]
    });
    content.push(
      richText(cfg.footerNote, { fontSize: 8.3, color: "#4b5563", alignment: "center" }, fontCtx)
    );
  }

  const docDefinition = {
    pageSize: "A5",
    pageOrientation: "portrait",
    pageMargins: [28, 26, 28, 28],
    info: {
      title: `${cfg.shopName || "SarthiPOS"} - ${invNo}`,
      author: "SarthiPOS"
    },
    defaultStyle: {
      font: fontCtx.latinFont,
      fontSize: 8.5,
      color: "#111827"
    },
    footer: (currentPage, pageCount) => ({
      columns: [
        { text: "Generated by SarthiPOS", font: fontCtx.latinFont, fontSize: 7.2, color: "#94a3b8" },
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
  const filename = buildStampedFilename(cfg.shopName || "SarthiPOS", invNo, "pdf", stampDate);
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

export async function shareInvoiceWhatsApp(sale, config, showToast, triggerBtn = null) {
  if (triggerBtn) triggerBtn.disabled = true;
  try {
    const { blob, file, filename } = await generateInvoicePDF(sale, config);
    const shop = config?.shopName || "SarthiPOS Store";
    const total = num(sale.total).toFixed(2);
    const saved = num(sale.totalDiscount);
    const inv = sale.invoiceNo || "Bill";
    const lang = getLang();

    const savedLineHi = saved > 0.005 ? `\nकुल बचत: ₹${saved.toFixed(2)}` : "";
    const savedLineEn = saved > 0.005 ? `\nYou Saved: ₹${saved.toFixed(2)}` : "";

    const textMsg =
      lang === "hi"
        ? `नमस्ते! *${shop}* से खरीदारी के लिए धन्यवाद।\nबिल नं: ${inv}\nकुल रकम: ₹${total}${savedLineHi}\nआपका PDF बिल साथ में है।`
        : `Hello! Thank you for shopping at *${shop}*.\nBill No: ${inv}\nTotal: ₹${total}${savedLineEn}\nPlease find your PDF invoice attached.`;

    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({
        title: `${shop} - ${inv}`,
        text: textMsg,
        files: [file]
      });
      return;
    }

    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);

    const rawPhone = String(sale.customerPhone || "").replace(/\D/g, "");
    const phoneWithCode = rawPhone.length === 10 ? `91${rawPhone}` : rawPhone;
    const waUrl = phoneWithCode
      ? `https://wa.me/${phoneWithCode}?text=${encodeURIComponent(textMsg)}`
      : `https://wa.me/?text=${encodeURIComponent(textMsg)}`;

    window.open(waUrl, "_blank", "noopener");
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
// PURE-TEXT VECTOR DAILY REPORT PDF (pdfmake — A4 Portrait)
// Crisp vector ₹ + Full Hindi Devanagari + Auto Multi-Page Tables
// =========================================================
export async function downloadDailyReportPDF(reportData, config, showToast, triggerBtn = null) {
  if (triggerBtn) triggerBtn.disabled = true;
  try {
    if (!window.pdfMake?.createPdf) {
      throw new Error("PDF_LIB_MISSING");
    }

    const defaults = getDefaultInvoiceConfig();
    const cfg = { ...defaults, ...config };
    const { date, dailyReport, sales = [], lowStockItems = [] } = reportData;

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
    const units = Math.max(0, num(r.unitsSold));
    const totalDisc = sales.reduce((acc, s) => acc + num(s.totalDiscount), 0);

    const genTime = new Date().toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
    const subInfo = [cfg.address, cfg.phone ? `Ph: ${cfg.phone}` : ""].filter(Boolean).join("  •  ");

    const content = [
      // Header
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
              richText(lbl("Daily Sales Report", "dailyReportTitle"), { fontSize: 12, bold: true, color: "#3b5ba9", alignment: "right" }, fontCtx),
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
      // 4 KPI Vector Cards
      {
        table: {
          widths: ["*", "*", "*", "*"],
          body: [[
            {
              fillColor: "#eff4ff",
              stack: [
                richText(lbl("Total Sales", "totalSales"), { fontSize: 7.8, bold: true, color: "#475569" }, fontCtx),
                moneyCell(rev, { bold: true, fontSize: 11.5, color: "#1e3a8a", alignment: "left", margin: [0, 3, 0, 2] }, fontCtx),
                richText(`${units} ${lbl("units", "unitsWord")}`, { fontSize: 7.5, color: "#64748b" }, fontCtx)
              ]
            },
            {
              fillColor: "#f8fafc",
              stack: [
                richText(lbl("Total Bills", "totalBills"), { fontSize: 7.8, bold: true, color: "#475569" }, fontCtx),
                { text: String(orders), font: fontCtx.latinFont, fontSize: 11.5, bold: true, color: "#111827", margin: [0, 3, 0, 2] },
                richText(`${lbl("Total Discount", "totalDiscountLabel")}: ₹${totalDisc.toFixed(2)}`, { fontSize: 7.5, color: "#64748b" }, fontCtx)
              ]
            },
            {
              fillColor: "#f8fafc",
              stack: [
                richText(lbl("Cash / UPI", "cashUpiSplit"), { fontSize: 7.8, bold: true, color: "#475569" }, fontCtx),
                richText(`₹${cash.toFixed(0)} / ₹${upi.toFixed(0)}`, { fontSize: 10.5, bold: true, color: "#111827", margin: [0, 3, 0, 2] }, fontCtx),
                richText(`${lbl("Card", "cardLabel")}: ₹${card.toFixed(2)}`, { fontSize: 7.5, color: "#64748b" }, fontCtx)
              ]
            },
            {
              fillColor: "#fff7ed",
              stack: [
                richText(lbl("Low Stock", "lowStock"), { fontSize: 7.8, bold: true, color: "#9a3412" }, fontCtx),
                { text: String(lowStockItems.length), font: fontCtx.latinFont, fontSize: 11.5, bold: true, color: "#9a3412", margin: [0, 3, 0, 2] },
                richText(lbl("Inventory", "liveInventory"), { fontSize: 7.5, color: "#9a3412" }, fontCtx)
              ]
            }
          ]]
        },
        layout: {
          hLineWidth: () => 0.6,
          vLineWidth: () => 0.6,
          hLineColor: () => "#e2e8f0",
          vLineColor: () => "#e2e8f0",
          paddingLeft: () => 7,
          paddingRight: () => 7,
          paddingTop: () => 6,
          paddingBottom: () => 6
        },
        margin: [0, 0, 0, 14]
      }
    ];

    // --- Bills Summary Table ---
    content.push(
      richText(`${lbl("Bills Summary", "reportBillsSection")} (${sales.length})`, { fontSize: 11, bold: true, color: "#111827", margin: [0, 0, 0, 6] }, fontCtx)
    );

    if (!sales.length) {
      content.push({
        table: { widths: ["*"], body: [[richText(lbl("No bills recorded for this date yet.", "noSalesYet"), { fontSize: 9, color: "#64748b", alignment: "center" }, fontCtx)]] },
        layout: { fillColor: () => "#f8fafc", hLineWidth: () => 0, vLineWidth: () => 0, paddingTop: () => 8, paddingBottom: () => 8 },
        margin: [0, 0, 0, 14]
      });
    } else {
      const billsBody = [[
        { text: "#", font: fontCtx.latinFont, fontSize: 8, bold: true, color: "#334155" },
        richText(lbl("Bill No.", "reportColBill"), { fontSize: 8, bold: true, color: "#334155" }, fontCtx),
        richText(lbl("Time", "reportColTime"), { fontSize: 8, bold: true, color: "#334155" }, fontCtx),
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
        sumMrp += sMrp;
        sumDisc += sDisc;
        sumNet += sNet;

        billsBody.push([
          { text: String(idx + 1), font: fontCtx.latinFont, fontSize: 8, color: "#475569" },
          richText(s.invoiceNo || "-", { fontSize: 8, bold: true, color: "#111827" }, fontCtx),
          richText(s.displayTime || s.date || "", { fontSize: 7.8, color: "#475569" }, fontCtx),
          richText(s.customerName || "Walk-in", { fontSize: 8, color: "#1f2937" }, fontCtx),
          richText(s.paymentMode || "Cash", { fontSize: 8, color: "#1f2937" }, fontCtx),
          moneyCell(sMrp, { fontSize: 8, color: "#374151", alignment: "right" }, fontCtx),
          sDisc > 0.005
            ? moneyCell(sDisc, { prefix: "-", fontSize: 8, color: "#047857", alignment: "right" }, fontCtx)
            : { text: "—", font: fontCtx.latinFont, fontSize: 8, color: "#94a3b8", alignment: "right" },
          moneyCell(sNet, { bold: true, fontSize: 8, color: "#111827", alignment: "right" }, fontCtx)
        ]);
      });

      // Totals Row
      billsBody.push([
        richText(lbl("Day Totals", "reportTotalsLabel"), { colSpan: 5, fontSize: 8.5, bold: true, color: "#1e3a8a" }, fontCtx),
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

    // --- Low / Out of Stock Section ---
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
        title: `${cfg.shopName || "SarthiPOS"} Daily Report ${date}`,
        author: "SarthiPOS"
      },
      defaultStyle: {
        font: fontCtx.latinFont,
        fontSize: 8.5,
        color: "#111827"
      },
      footer: (currentPage, pageCount) => ({
        columns: [
          { text: "SarthiPOS Daily Report", font: fontCtx.latinFont, fontSize: 7.5, color: "#94a3b8" },
          { text: `Page ${currentPage} / ${pageCount}`, font: fontCtx.latinFont, fontSize: 7.5, color: "#94a3b8", alignment: "right" }
        ],
        margin: [32, 8, 32, 0]
      }),
      content
    };

    const blob = await getPdfBlob(docDefinition, fontCtx);
    const fname = buildStampedFilename(cfg.shopName || "SarthiPOS", `DailyReport-${date}`, "pdf");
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
    console.error("Daily report PDF error:", err);
    showToast(err?.message === "PDF_LIB_MISSING" ? t("toastPdfLibMissing") : t("toastPdfError"), true);
  } finally {
    if (triggerBtn) triggerBtn.disabled = false;
  }
}

let afterPrintBound = false;
export function printInvoice(sale, config) {
  const printStage = document.getElementById("print-stage");
  printStage.innerHTML = buildInvoiceHTML(sale, config);

  if (!afterPrintBound) {
    afterPrintBound = true;
    window.addEventListener("afterprint", () => {
      const stage = document.getElementById("print-stage");
      if (stage) stage.innerHTML = "";
    });
  }
  window.print();
}
