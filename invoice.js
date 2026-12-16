import { t, getLang } from "./i18n.js";

const FONT_STACK = "'Plus Jakarta Sans', 'Noto Sans Devanagari', system-ui, sans-serif";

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
// CANVAS 2D PRIMITIVES (Zero DOM / Zero Viewport Cropping / ~60-130 KB PDFs)
// =========================================================
function drawRoundedRect(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function wrapText(ctx, text, maxWidth) {
  const raw = String(text ?? "").trim();
  if (!raw) return [];
  const paragraphs = raw.split(/\r?\n/);
  const lines = [];

  for (const para of paragraphs) {
    const words = para.split(/\s+/);
    let current = "";
    for (const word of words) {
      const test = current ? `${current} ${word}` : word;
      if (ctx.measureText(test).width <= maxWidth) {
        current = test;
      } else {
        if (current) lines.push(current);
        if (ctx.measureText(word).width <= maxWidth) {
          current = word;
        } else {
          // Break very long unbroken strings (e.g. long UPI/GST/SKU)
          let chunk = "";
          for (const ch of word) {
            if (ctx.measureText(chunk + ch).width > maxWidth && chunk) {
              lines.push(chunk);
              chunk = ch;
            } else {
              chunk += ch;
            }
          }
          current = chunk;
        }
      }
    }
    if (current) lines.push(current);
  }
  return lines;
}

function fitSingleLine(ctx, text, maxWidth) {
  const s = String(text ?? "");
  if (ctx.measureText(s).width <= maxWidth) return s;
  let out = s;
  while (out.length > 1 && ctx.measureText(out + "…").width > maxWidth) {
    out = out.slice(0, -1);
  }
  return out + "…";
}

function renderInvoiceCanvas(sale, config, widthPx = 920) {
  const meta = resolveSaleMeta(sale, config);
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
  } = meta;

  const pad = 42;
  const innerW = widthPx - pad * 2;
  const left = pad;
  const right = widthPx - pad;

  const dateStr = sale.displayTime || sale.date || new Date().toLocaleDateString("en-IN");
  const showPhone = Boolean(tg.phone && cfg.phone);
  const showGstin = Boolean(tg.gstin && cfg.gstin);
  const contactLine = [
    showPhone ? `Ph: ${cfg.phone}` : "",
    showGstin ? `GSTIN: ${cfg.gstin}` : ""
  ].filter(Boolean).join("   |   ");

  const billDiscTag =
    sale.billDiscountType === "percent" && num(sale.billDiscountVal) > 0
      ? ` (${num(sale.billDiscountVal)}%)`
      : "";

  // Column x-anchors & widths
  const cols = hasItemDiscounts
    ? {
        itemX: left + 10,
        itemW: Math.floor(innerW * 0.40) - 14,
        qtyCenter: left + Math.floor(innerW * 0.48),
        mrpRight: left + Math.floor(innerW * 0.67),
        discRight: left + Math.floor(innerW * 0.83),
        amtRight: right - 10
      }
    : {
        itemX: left + 10,
        itemW: Math.floor(innerW * 0.50) - 14,
        qtyCenter: left + Math.floor(innerW * 0.59),
        mrpRight: left + Math.floor(innerW * 0.80),
        discRight: 0,
        amtRight: right - 10
      };

  // Helper runs twice: pass 1 measures exact height, pass 2 draws onto exact-sized canvas
  function runPass(ctx, draw) {
    let y = pad + 8;

    // 1. Header (Shop Name, Tagline, Address, Contact)
    ctx.font = `800 34px ${FONT_STACK}`;
    const nameLines = wrapText(ctx, cfg.shopName || "SarthiPOS Store", innerW);
    for (const ln of nameLines) {
      if (draw) {
        ctx.fillStyle = "#111827";
        ctx.textAlign = "center";
        ctx.textBaseline = "top";
        ctx.fillText(ln, widthPx / 2, y);
      }
      y += 42;
    }

    if (tg.tagline && cfg.tagline) {
      ctx.font = `600 19px ${FONT_STACK}`;
      for (const ln of wrapText(ctx, cfg.tagline, innerW)) {
        if (draw) {
          ctx.fillStyle = "#4b5563";
          ctx.textAlign = "center";
          ctx.fillText(ln, widthPx / 2, y);
        }
        y += 26;
      }
    }

    if (tg.address && cfg.address) {
      y += 4;
      ctx.font = `500 19px ${FONT_STACK}`;
      for (const ln of wrapText(ctx, cfg.address, innerW)) {
        if (draw) {
          ctx.fillStyle = "#374151";
          ctx.textAlign = "center";
          ctx.fillText(ln, widthPx / 2, y);
        }
        y += 26;
      }
    }

    if (contactLine) {
      y += 4;
      ctx.font = `600 18px ${FONT_STACK}`;
      for (const ln of wrapText(ctx, contactLine, innerW)) {
        if (draw) {
          ctx.fillStyle = "#374151";
          ctx.textAlign = "center";
          ctx.fillText(ln, widthPx / 2, y);
        }
        y += 25;
      }
    }

    // Dashed header separator
    y += 12;
    if (draw) {
      ctx.save();
      ctx.strokeStyle = "#cbd5e1";
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.moveTo(left, y);
      ctx.lineTo(right, y);
      ctx.stroke();
      ctx.restore();
    }
    y += 20;

    // 2. Bill No & Date row
    ctx.font = `700 19px ${FONT_STACK}`;
    if (draw) {
      ctx.fillStyle = "#1f2937";
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.fillText(`${t("invBillNo")}: ${sale.invoiceNo || "INV-1001"}`, left, y);
      ctx.textAlign = "right";
      ctx.fillText(`${t("invDate")}: ${dateStr}`, right, y);
    }
    y += 32;

    // 3. Customer Banner
    if (tg.customer && (sale.customerName || sale.customerPhone)) {
      const custText = `${t("invCustomer")}: ${sale.customerName || "Walk-in"}${
        sale.customerPhone ? `  •  ${sale.customerPhone}` : ""
      }`;
      ctx.font = `600 19px ${FONT_STACK}`;
      const cLines = wrapText(ctx, custText, innerW - 28);
      const boxH = cLines.length * 26 + 20;
      if (draw) {
        ctx.fillStyle = "#f3f4f6";
        drawRoundedRect(ctx, left, y, innerW, boxH, 10);
        ctx.fill();
        ctx.fillStyle = "#1f2937";
        ctx.textAlign = "left";
        let cy = y + 11;
        for (const ln of cLines) {
          ctx.fillText(ln, left + 14, cy);
          cy += 26;
        }
      }
      y += boxH + 14;
    } else {
      y += 6;
    }

    // 4. Table Header Bar
    const thH = 44;
    if (draw) {
      ctx.fillStyle = "#f1f5f9";
      drawRoundedRect(ctx, left, y, innerW, thH, 8);
      ctx.fill();
      ctx.fillStyle = "#334155";
      ctx.font = `800 18px ${FONT_STACK}`;
      ctx.textBaseline = "middle";
      ctx.textAlign = "left";
      ctx.fillText(t("invItemCol"), cols.itemX, y + thH / 2);
      ctx.textAlign = "center";
      ctx.fillText(t("invQtyCol"), cols.qtyCenter, y + thH / 2);
      ctx.textAlign = "right";
      ctx.fillText(showDiscountUI ? t("invMrpCol") : t("invRateCol"), cols.mrpRight, y + thH / 2);
      if (hasItemDiscounts) {
        ctx.fillText(t("invDiscCol"), cols.discRight, y + thH / 2);
      }
      ctx.fillText(t("invAmtCol"), cols.amtRight, y + thH / 2);
      ctx.textBaseline = "top";
    }
    y += thH + 8;

    // 5. Table Item Rows
    for (let idx = 0; idx < items.length; idx++) {
      const item = items[idx];
      const mrp = num(item.mrp ?? item.price);
      const qty = num(item.qty);
      const lineDisc = !sale.overrideItemDiscounts ? num(item.discountAmount ?? 0) : 0;
      const lineNet = num(item.lineTotal ?? Math.max(0, mrp * qty - lineDisc));
      const fullName = `${idx + 1}. ${item.name}${item.sizeTag ? ` (${item.sizeTag})` : ""}`;

      ctx.font = `600 19px ${FONT_STACK}`;
      const nameWrapped = wrapText(ctx, fullName, cols.itemW);
      const hasPctSub = hasItemDiscounts && lineDisc > 0.005 && item.discountType === "percent" && num(item.discountVal) > 0;
      const rowLines = Math.max(nameWrapped.length, hasPctSub ? 2 : 1);
      const rowH = rowLines * 25 + 16;

      if (draw) {
        ctx.textBaseline = "top";
        ctx.fillStyle = "#111827";
        ctx.font = `600 19px ${FONT_STACK}`;
        ctx.textAlign = "left";
        let ny = y + 8;
        for (const ln of nameWrapped) {
          ctx.fillText(ln, cols.itemX, ny);
          ny += 25;
        }

        ctx.font = `500 18px ${FONT_STACK}`;
        ctx.fillStyle = "#374151";
        ctx.textAlign = "center";
        ctx.fillText(`${qty} ${item.unit || "pcs"}`, cols.qtyCenter, y + 8);

        ctx.textAlign = "right";
        ctx.fillText(`₹${mrp.toFixed(2)}`, cols.mrpRight, y + 8);

        if (hasItemDiscounts) {
          if (lineDisc > 0.005) {
            ctx.fillStyle = "#047857";
            ctx.font = `700 18px ${FONT_STACK}`;
            ctx.fillText(`-₹${lineDisc.toFixed(2)}`, cols.discRight, y + 8);
            if (hasPctSub) {
              ctx.font = `600 14px ${FONT_STACK}`;
              ctx.fillText(`(${num(item.discountVal)}%)`, cols.discRight, y + 31);
            }
          } else {
            ctx.fillStyle = "#9ca3af";
            ctx.fillText("—", cols.discRight, y + 8);
          }
        }

        ctx.fillStyle = "#111827";
        ctx.font = `700 19px ${FONT_STACK}`;
        ctx.fillText(`₹${lineNet.toFixed(2)}`, cols.amtRight, y + 8);

        ctx.strokeStyle = "#e5e7eb";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(left, y + rowH);
        ctx.lineTo(right, y + rowH);
        ctx.stroke();
      }
      y += rowH;
    }

    y += 14;

    // 6. Discount Summary Box (if discounts exist & toggle enabled)
    if (showDiscountUI) {
      const summaryRows = [
        { label: t("invMarkedTotal"), val: `₹${markedSubtotal.toFixed(2)}`, color: "#374151" }
      ];
      if (itemDiscountTotal > 0.005) {
        summaryRows.push({ label: t("invItemDiscRow"), val: `−₹${itemDiscountTotal.toFixed(2)}`, color: "#047857" });
      }
      if (billDiscountAmount > 0.005) {
        summaryRows.push({
          label: `${t("invBillDiscRow")}${billDiscTag}`,
          val: `−₹${billDiscountAmount.toFixed(2)}`,
          color: "#047857"
        });
      }
      const boxH = summaryRows.length * 30 + 22;
      if (draw) {
        ctx.fillStyle = "#f8fafc";
        drawRoundedRect(ctx, left, y, innerW, boxH, 12);
        ctx.fill();
        let sy = y + 13;
        ctx.font = `700 19px ${FONT_STACK}`;
        for (const r of summaryRows) {
          ctx.fillStyle = r.color;
          ctx.textAlign = "left";
          ctx.fillText(r.label, left + 16, sy);
          ctx.textAlign = "right";
          ctx.fillText(r.val, right - 16, sy);
          sy += 30;
        }
      }
      y += boxH + 12;
    }

    // 7. Grand Total Bar
    if (draw) {
      ctx.strokeStyle = "#111827";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(left, y);
      ctx.lineTo(right, y);
      ctx.stroke();
    }
    y += 14;

    if (draw) {
      ctx.fillStyle = "#111827";
      ctx.textBaseline = "top";
      ctx.font = `800 24px ${FONT_STACK}`;
      ctx.textAlign = "left";
      ctx.fillText(t("invTotalLabel"), left, y + 4);
      ctx.font = `800 30px ${FONT_STACK}`;
      ctx.textAlign = "right";
      ctx.fillText(`₹${netTotal.toFixed(2)}`, right, y);
    }
    y += 44;

    // 8. You Saved Badge
    if (showDiscountUI) {
      const badgeH = 44;
      if (draw) {
        ctx.fillStyle = "#ecfdf5";
        ctx.strokeStyle = "#6ee7b7";
        ctx.lineWidth = 2;
        drawRoundedRect(ctx, left, y, innerW, badgeH, 10);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#065f46";
        ctx.font = `800 20px ${FONT_STACK}`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(`${t("invYouSaved")}: ₹${totalDiscount.toFixed(2)}`, widthPx / 2, y + badgeH / 2);
        ctx.textBaseline = "top";
      }
      y += badgeH + 14;
    }

    // 9. Payment Mode & UPI ID
    const showPay = Boolean(tg.payment);
    const showUpi = Boolean(tg.upiId && cfg.upiId);
    if (showPay || showUpi) {
      ctx.font = `600 18px ${FONT_STACK}`;
      if (draw) {
        ctx.fillStyle = "#4b5563";
        if (showPay) {
          ctx.textAlign = "left";
          ctx.fillText(`${t("invPaidVia")}: ${sale.paymentMode || "Cash"}`, left, y);
        }
        if (showUpi) {
          ctx.textAlign = "right";
          ctx.fillText(`${t("invPayUpi")}: ${cfg.upiId}`, right, y);
        }
      }
      y += 30;
    }

    // 10. Footer Note
    if (tg.footer && cfg.footerNote) {
      y += 8;
      if (draw) {
        ctx.save();
        ctx.strokeStyle = "#cbd5e1";
        ctx.lineWidth = 2;
        ctx.setLineDash([7, 5]);
        ctx.beginPath();
        ctx.moveTo(left, y);
        ctx.lineTo(right, y);
        ctx.stroke();
        ctx.restore();
      }
      y += 16;
      ctx.font = `600 18px ${FONT_STACK}`;
      for (const ln of wrapText(ctx, cfg.footerNote, innerW)) {
        if (draw) {
          ctx.fillStyle = "#4b5563";
          ctx.textAlign = "center";
          ctx.fillText(ln, widthPx / 2, y);
        }
        y += 26;
      }
    }

    y += pad - 6;
    return Math.ceil(y);
  }

  // Pass 1: Measure exact height
  const measureCanvas = document.createElement("canvas");
  measureCanvas.width = widthPx;
  measureCanvas.height = 100;
  const mCtx = measureCanvas.getContext("2d");
  const totalHeight = runPass(mCtx, false);

  // Pass 2: Draw on crisp white canvas
  const canvas = document.createElement("canvas");
  canvas.width = widthPx;
  canvas.height = totalHeight;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, widthPx, totalHeight);

  // Outer clean receipt border
  ctx.strokeStyle = "#e2e8f0";
  ctx.lineWidth = 2;
  drawRoundedRect(ctx, 14, 14, widthPx - 28, totalHeight - 28, 20);
  ctx.stroke();

  runPass(ctx, true);
  return canvas;
}

export async function generateInvoicePDF(sale, config) {
  if (!window.jspdf?.jsPDF) {
    throw new Error("PDF_LIB_MISSING");
  }
  if (document.fonts && document.fonts.ready) {
    await document.fonts.ready;
  }

  const canvas = renderInvoiceCanvas(sale, config, 920);
  // JPEG quality 0.78 keeps text razor-sharp while shrinking PDF from >3 MB down to ~50-110 KB!
  const imgData = canvas.toDataURL("image/jpeg", 0.78);
  const { jsPDF } = window.jspdf;

  const pdfWidth = 148; // A5 portrait width (mm)
  const margin = 6;
  const contentWidth = pdfWidth - margin * 2;
  const contentHeight = (canvas.height * contentWidth) / canvas.width;
  const pdfHeight = Math.max(contentHeight + margin * 2, 110);

  const pdfDoc = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: [pdfWidth, pdfHeight],
    compress: true
  });

  pdfDoc.addImage(imgData, "JPEG", margin, margin, contentWidth, contentHeight, undefined, "MEDIUM");

  const shopName = config?.shopName || "SarthiPOS";
  const stampDate = sale.createdAtMs ? new Date(sale.createdAtMs) : new Date();
  const filename = buildStampedFilename(shopName, sale.invoiceNo || "Bill", "pdf", stampDate);
  const blob = pdfDoc.output("blob");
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
// COMPACT MULTI-PAGE DAILY REPORT PDF (A4, ~65-140 KB/page)
// =========================================================
export async function downloadDailyReportPDF(reportData, config, showToast, triggerBtn = null) {
  if (triggerBtn) triggerBtn.disabled = true;
  try {
    if (!window.jspdf?.jsPDF) {
      throw new Error("PDF_LIB_MISSING");
    }
    if (document.fonts && document.fonts.ready) {
      await document.fonts.ready;
    }

    const defaults = getDefaultInvoiceConfig();
    const cfg = { ...defaults, ...config };
    const { date, dailyReport, sales = [], lowStockItems = [] } = reportData;

    const W = 1000;
    const H = 1414; // Exact A4 aspect ratio (210:297)
    const pad = 44;
    const innerW = W - pad * 2;
    const left = pad;
    const right = W - pad;
    const footerY = H - 36;
    const maxContentY = H - 64;

    const pages = [];
    let canvas = null;
    let ctx = null;
    let y = pad;

    function newPage() {
      canvas = document.createElement("canvas");
      canvas.width = W;
      canvas.height = H;
      ctx = canvas.getContext("2d");
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, W, H);
      pages.push(canvas);
      y = pad;
    }

    function ensureSpace(neededH, onBreak = null) {
      if (y + neededH > maxContentY) {
        newPage();
        if (onBreak) onBreak();
      }
    }

    newPage();

    // --- Header ---
    ctx.textBaseline = "top";
    ctx.fillStyle = "#111827";
    ctx.font = `800 30px ${FONT_STACK}`;
    ctx.textAlign = "left";
    ctx.fillText(fitSingleLine(ctx, cfg.shopName || "SarthiPOS Store", innerW * 0.65), left, y);

    ctx.fillStyle = "#3b5ba9";
    ctx.font = `800 22px ${FONT_STACK}`;
    ctx.textAlign = "right";
    ctx.fillText(t("dailyReportTitle"), right, y + 4);
    y += 38;

    ctx.fillStyle = "#4b5563";
    ctx.font = `600 16px ${FONT_STACK}`;
    ctx.textAlign = "left";
    const subInfo = [cfg.address, cfg.phone ? `Ph: ${cfg.phone}` : ""].filter(Boolean).join("  •  ");
    if (subInfo) ctx.fillText(fitSingleLine(ctx, subInfo, innerW * 0.65), left, y);

    ctx.textAlign = "right";
    const genStr = new Date().toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
    ctx.fillText(`${t("invDate")}: ${date}  •  ${t("reportGeneratedAt")}: ${genStr}`, right, y);
    y += 30;

    ctx.strokeStyle = "#cbd5e1";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(left, y);
    ctx.lineTo(right, y);
    ctx.stroke();
    y += 18;

    // --- 4 KPI Summary Cards ---
    const r = dailyReport || {};
    const rev = Math.max(0, num(r.revenue));
    const orders = Math.max(0, Math.round(num(r.orders)));
    const cash = Math.max(0, num(r.cash));
    const upi = Math.max(0, num(r.upi));
    const card = Math.max(0, num(r.card));
    const units = Math.max(0, num(r.unitsSold));
    const totalDisc = sales.reduce((acc, s) => acc + num(s.totalDiscount), 0);

    const kpis = [
      { label: t("totalSales"), val: `₹${rev.toFixed(2)}`, sub: `${units} ${t("unitsWord")}`, bg: "#eff4ff", fg: "#1e3a8a" },
      { label: t("totalBills"), val: String(orders), sub: `${t("totalDiscountLabel")}: ₹${totalDisc.toFixed(2)}`, bg: "#f8fafc", fg: "#111827" },
      { label: t("cashUpiSplit"), val: `₹${cash.toFixed(0)} / ₹${upi.toFixed(0)}`, sub: `${t("cardLabel")}: ₹${card.toFixed(2)}`, bg: "#f8fafc", fg: "#111827" },
      { label: t("lowStock"), val: String(lowStockItems.length), sub: t("liveInventory"), bg: "#fff7ed", fg: "#9a3412" }
    ];

    const gap = 14;
    const cardW = (innerW - gap * 3) / 4;
    const cardH = 92;
    for (let i = 0; i < 4; i++) {
      const cx = left + i * (cardW + gap);
      const k = kpis[i];
      ctx.fillStyle = k.bg;
      ctx.strokeStyle = "#e2e8f0";
      ctx.lineWidth = 1.5;
      drawRoundedRect(ctx, cx, y, cardW, cardH, 12);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#475569";
      ctx.font = `700 14px ${FONT_STACK}`;
      ctx.textAlign = "left";
      ctx.fillText(fitSingleLine(ctx, k.label, cardW - 20), cx + 12, y + 12);

      ctx.fillStyle = k.fg;
      ctx.font = `800 22px ${FONT_STACK}`;
      ctx.fillText(fitSingleLine(ctx, k.val, cardW - 20), cx + 12, y + 34);

      ctx.fillStyle = "#64748b";
      ctx.font = `600 13px ${FONT_STACK}`;
      ctx.fillText(fitSingleLine(ctx, k.sub, cardW - 20), cx + 12, y + 66);
    }
    y += cardH + 24;

    // --- Bills Table ---
    ctx.fillStyle = "#111827";
    ctx.font = `800 20px ${FONT_STACK}`;
    ctx.textAlign = "left";
    ctx.fillText(`${t("reportBillsSection")} (${sales.length})`, left, y);
    y += 30;

    const bCols = {
      idx: left + 8,
      bill: left + 46,
      time: left + 185,
      cust: left + 335,
      mode: left + 545,
      mrp: left + 695,
      disc: left + 805,
      net: right - 8
    };

    function drawBillsHeader() {
      const th = 38;
      ctx.fillStyle = "#f1f5f9";
      drawRoundedRect(ctx, left, y, innerW, th, 8);
      ctx.fill();
      ctx.fillStyle = "#334155";
      ctx.font = `800 15px ${FONT_STACK}`;
      ctx.textBaseline = "middle";
      ctx.textAlign = "left";
      ctx.fillText("#", bCols.idx, y + th / 2);
      ctx.fillText(t("reportColBill"), bCols.bill, y + th / 2);
      ctx.fillText(t("reportColTime"), bCols.time, y + th / 2);
      ctx.fillText(t("reportColCustomer"), bCols.cust, y + th / 2);
      ctx.fillText(t("reportColMode"), bCols.mode, y + th / 2);
      ctx.textAlign = "right";
      ctx.fillText(t("reportColMrp"), bCols.mrp, y + th / 2);
      ctx.fillText(t("reportColDisc"), bCols.disc, y + th / 2);
      ctx.fillText(t("reportColNet"), bCols.net, y + th / 2);
      ctx.textBaseline = "top";
      y += th + 6;
    }

    if (!sales.length) {
      ctx.fillStyle = "#f8fafc";
      drawRoundedRect(ctx, left, y, innerW, 54, 10);
      ctx.fill();
      ctx.fillStyle = "#64748b";
      ctx.font = `600 17px ${FONT_STACK}`;
      ctx.textAlign = "center";
      ctx.fillText(t("noSalesYet"), W / 2, y + 17);
      y += 72;
    } else {
      drawBillsHeader();
      let sumMrp = 0;
      let sumDisc = 0;
      let sumNet = 0;

      for (let i = 0; i < sales.length; i++) {
        const s = sales[i];
        const sMrp = num(s.subtotal ?? s.total);
        const sDisc = num(s.totalDiscount ?? 0);
        const sNet = num(s.total ?? 0);
        sumMrp += sMrp;
        sumDisc += sDisc;
        sumNet += sNet;

        const rowH = 34;
        ensureSpace(rowH + 6, () => {
          ctx.fillStyle = "#475569";
          ctx.font = `700 16px ${FONT_STACK}`;
          ctx.textAlign = "left";
          ctx.fillText(`${cfg.shopName || "SarthiPOS"} — ${t("dailyReportTitle")} (${date})`, left, y);
          y += 28;
          drawBillsHeader();
        });

        ctx.font = `600 15px ${FONT_STACK}`;
        ctx.fillStyle = "#1f2937";
        ctx.textAlign = "left";
        ctx.fillText(String(i + 1), bCols.idx, y + 8);
        ctx.font = `700 15px ${FONT_STACK}`;
        ctx.fillText(fitSingleLine(ctx, s.invoiceNo || "-", 130), bCols.bill, y + 8);
        ctx.font = `500 14px ${FONT_STACK}`;
        ctx.fillStyle = "#475569";
        ctx.fillText(fitSingleLine(ctx, s.displayTime || s.date || "", 142), bCols.time, y + 8);
        ctx.fillStyle = "#1f2937";
        ctx.fillText(fitSingleLine(ctx, s.customerName || "Walk-in", 200), bCols.cust, y + 8);
        ctx.fillText(fitSingleLine(ctx, s.paymentMode || "Cash", 80), bCols.mode, y + 8);

        ctx.textAlign = "right";
        ctx.fillText(`₹${sMrp.toFixed(2)}`, bCols.mrp, y + 8);
        ctx.fillStyle = sDisc > 0.005 ? "#047857" : "#94a3b8";
        ctx.fillText(sDisc > 0.005 ? `-₹${sDisc.toFixed(2)}` : "—", bCols.disc, y + 8);
        ctx.fillStyle = "#111827";
        ctx.font = `700 15px ${FONT_STACK}`;
        ctx.fillText(`₹${sNet.toFixed(2)}`, bCols.net, y + 8);

        ctx.strokeStyle = "#e5e7eb";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(left, y + rowH);
        ctx.lineTo(right, y + rowH);
        ctx.stroke();
        y += rowH;
      }

      // Totals Row
      ensureSpace(46);
      ctx.fillStyle = "#eff4ff";
      drawRoundedRect(ctx, left, y + 4, innerW, 38, 8);
      ctx.fill();
      ctx.fillStyle = "#1e3a8a";
      ctx.font = `800 16px ${FONT_STACK}`;
      ctx.textAlign = "left";
      ctx.fillText(t("reportTotalsLabel"), left + 12, y + 14);
      ctx.textAlign = "right";
      ctx.fillText(`₹${sumMrp.toFixed(2)}`, bCols.mrp, y + 14);
      ctx.fillText(`-₹${sumDisc.toFixed(2)}`, bCols.disc, y + 14);
      ctx.fillText(`₹${sumNet.toFixed(2)}`, bCols.net, y + 14);
      y += 58;
    }

    // --- Low / Out of Stock Section ---
    ensureSpace(88);
    ctx.fillStyle = "#9a3412";
    ctx.font = `800 19px ${FONT_STACK}`;
    ctx.textAlign = "left";
    ctx.fillText(`${t("reportLowStockSection")} (${lowStockItems.length})`, left, y);
    y += 28;

    if (!lowStockItems.length) {
      ctx.fillStyle = "#ecfdf5";
      drawRoundedRect(ctx, left, y, innerW, 42, 8);
      ctx.fill();
      ctx.fillStyle = "#065f46";
      ctx.font = `700 15px ${FONT_STACK}`;
      ctx.textAlign = "left";
      ctx.fillText(t("reportAllStockOk"), left + 14, y + 12);
      y += 54;
    } else {
      for (const it of lowStockItems) {
        const rowH = 30;
        ensureSpace(rowH + 6);
        ctx.font = `600 15px ${FONT_STACK}`;
        ctx.fillStyle = "#1f2937";
        ctx.textAlign = "left";
        const grp = [it.group, it.subgroup].filter(Boolean).join(" / ");
        ctx.fillText(fitSingleLine(ctx, it.name, 420), left + 8, y + 6);
        ctx.fillStyle = "#64748b";
        ctx.font = `500 14px ${FONT_STACK}`;
        ctx.fillText(fitSingleLine(ctx, grp, 260), left + 440, y + 6);

        const st = num(it.stock);
        ctx.textAlign = "right";
        ctx.font = `700 15px ${FONT_STACK}`;
        ctx.fillStyle = st <= 0 ? "#b91c1c" : "#b45309";
        ctx.fillText(`${st} ${it.unit || "pcs"} (Min ${num(it.minStock ?? 5)})`, right - 8, y + 6);

        ctx.strokeStyle = "#f1f5f9";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(left, y + rowH);
        ctx.lineTo(right, y + rowH);
        ctx.stroke();
        y += rowH;
      }
    }

    // Stamp page numbers on every page & build compact A4 PDF
    const { jsPDF } = window.jspdf;
    const pdfDoc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4", compress: true });

    pages.forEach((pgCanvas, idx) => {
      const pCtx = pgCanvas.getContext("2d");
      pCtx.fillStyle = "#94a3b8";
      pCtx.font = `600 14px ${FONT_STACK}`;
      pCtx.textAlign = "left";
      pCtx.textBaseline = "top";
      pCtx.fillText("SarthiPOS", left, footerY);
      pCtx.textAlign = "right";
      pCtx.fillText(`${t("reportPageLabel")} ${idx + 1} ${t("reportOfLabel")} ${pages.length}`, right, footerY);

      const img = pgCanvas.toDataURL("image/jpeg", 0.76);
      if (idx > 0) pdfDoc.addPage("a4", "portrait");
      pdfDoc.addImage(img, "JPEG", 0, 0, 210, 297, undefined, "MEDIUM");
    });

    const fname = buildStampedFilename(cfg.shopName || "SarthiPOS", `DailyReport-${date}`, "pdf");
    const blob = pdfDoc.output("blob");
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
