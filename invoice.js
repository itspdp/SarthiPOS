import { t, getLang } from "./i18n.js";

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

export function buildInvoiceHTML(sale, config) {
  const defaults = getDefaultInvoiceConfig();
  const cfg = { ...defaults, ...config };
  const tg = { ...defaults.toggles, ...(config?.toggles || {}) };

  const dateStr = sale.displayTime || sale.date || new Date().toLocaleDateString("en-IN");
  const showPhone = Boolean(tg.phone && cfg.phone);
  const showGstin = Boolean(tg.gstin && cfg.gstin);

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
    <div class="invoice-paper" style="background:#ffffff;color:#111827;font-family:'Plus Jakarta Sans','Noto Sans Devanagari',sans-serif;padding:20px;border-radius:14px;border:1px solid #e5e7eb;line-height:1.45;word-break:break-word;box-sizing:border-box;width:100%;">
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

export async function generateInvoicePDF(sale, config) {
  if (typeof window.html2canvas !== "function" || !window.jspdf?.jsPDF) {
    throw new Error("PDF_LIB_MISSING");
  }

  const renderWidth = 560;
  const stage = document.getElementById("pdf-render-stage");
  stage.style.width = `${renderWidth}px`;
  stage.innerHTML = buildInvoiceHTML(sale, config);

  try {
    const target = stage.firstElementChild;
    target.style.width = `${renderWidth}px`;
    target.style.maxWidth = `${renderWidth}px`;
    target.style.boxSizing = "border-box";
    target.style.margin = "0";

    if (document.fonts && document.fonts.ready) {
      await document.fonts.ready;
    }
    await new Promise((r) => setTimeout(r, 100));

    const renderHeight = Math.ceil(target.getBoundingClientRect().height || target.scrollHeight);

    // Explicitly set width, height, windowWidth, scrollX/Y, and reposition in onclone
    // so mobile viewports (360-430px) NEVER crop the right side of the 560px invoice.
    const canvas = await window.html2canvas(target, {
      scale: 2,
      backgroundColor: "#ffffff",
      useCORS: true,
      width: renderWidth,
      height: renderHeight,
      windowWidth: renderWidth + 80,
      windowHeight: renderHeight + 80,
      scrollX: 0,
      scrollY: 0,
      x: 0,
      y: 0,
      onclone: (clonedDoc) => {
        const clonedStage = clonedDoc.getElementById("pdf-render-stage");
        if (clonedStage) {
          clonedStage.style.position = "absolute";
          clonedStage.style.left = "0px";
          clonedStage.style.top = "0px";
          clonedStage.style.width = `${renderWidth}px`;
          clonedStage.style.visibility = "visible";
          clonedStage.style.opacity = "1";
          clonedStage.style.margin = "0";
          clonedStage.style.padding = "0";
        }
        const clonedTarget = clonedStage?.firstElementChild;
        if (clonedTarget) {
          clonedTarget.style.width = `${renderWidth}px`;
          clonedTarget.style.maxWidth = `${renderWidth}px`;
          clonedTarget.style.boxSizing = "border-box";
          clonedTarget.style.margin = "0";
        }
      }
    });

    const imgData = canvas.toDataURL("image/png");
    const { jsPDF } = window.jspdf;

    const pdfWidth = 148; // A5 portrait width (mm)
    const margin = 8;
    const contentWidth = pdfWidth - margin * 2;
    const contentHeight = (canvas.height * contentWidth) / canvas.width;
    const pdfHeight = Math.max(contentHeight + margin * 2, 120);

    const pdfDoc = new jsPDF({
      orientation: "portrait",
      unit: "mm",
      format: [pdfWidth, pdfHeight]
    });

    pdfDoc.addImage(imgData, "PNG", margin, margin, contentWidth, contentHeight);

    const shopName = config?.shopName || "SarthiPOS";
    const stampDate = sale.createdAtMs ? new Date(sale.createdAtMs) : new Date();
    const filename = buildStampedFilename(shopName, sale.invoiceNo || "Bill", "pdf", stampDate);
    const blob = pdfDoc.output("blob");
    const file = new File([blob], filename, { type: "application/pdf" });

    return { blob, file, filename };
  } finally {
    stage.innerHTML = "";
  }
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
