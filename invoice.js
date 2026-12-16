import { t, getLang } from "./i18n.js";

function esc(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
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

  const rowsHtml = (sale.items || [])
    .map(
      (item, idx) => `
      <tr>
        <td style="padding:7px 4px;border-bottom:1px solid #e5e7eb;word-break:break-word;">${idx + 1}. ${esc(item.name)}${
        item.sizeTag ? ` <span style="color:#6b7280;font-size:11px;">(${esc(item.sizeTag)})</span>` : ""
      }</td>
        <td style="padding:7px 4px;border-bottom:1px solid #e5e7eb;text-align:center;white-space:nowrap;">${Number(item.qty)} ${esc(
        item.unit || "pcs"
      )}</td>
        <td style="padding:7px 4px;border-bottom:1px solid #e5e7eb;text-align:right;white-space:nowrap;">₹${Number(item.price).toFixed(2)}</td>
        <td style="padding:7px 4px;border-bottom:1px solid #e5e7eb;text-align:right;font-weight:600;white-space:nowrap;">₹${Number(
          item.lineTotal
        ).toFixed(2)}</td>
      </tr>`
    )
    .join("");

  return `
    <div class="invoice-paper" style="background:#ffffff;color:#111827;font-family:'Plus Jakarta Sans','Noto Sans Devanagari',sans-serif;padding:18px;border-radius:14px;border:1px solid #e5e7eb;line-height:1.45;word-break:break-word;">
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

      <table style="width:100%;border-collapse:collapse;font-size:12px;margin-bottom:12px;">
        <thead>
          <tr style="background:#f3f4f6;color:#374151;">
            <th style="padding:7px 4px;text-align:left;border-radius:6px 0 0 6px;">${esc(t("invItemCol"))}</th>
            <th style="padding:7px 4px;text-align:center;">${esc(t("invQtyCol"))}</th>
            <th style="padding:7px 4px;text-align:right;">${esc(t("invRateCol"))}</th>
            <th style="padding:7px 4px;text-align:right;border-radius:0 6px 6px 0;">${esc(t("invAmtCol"))}</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml}
        </tbody>
      </table>

      <div style="display:flex;justify-content:space-between;align-items:center;border-top:2px solid #111827;padding-top:10px;margin-top:6px;">
        <div style="font-size:15px;font-weight:800;">${esc(t("invTotalLabel"))}</div>
        <div style="font-size:18px;font-weight:800;color:#111827;">₹${Number(sale.total || 0).toFixed(2)}</div>
      </div>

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

  const stage = document.getElementById("pdf-render-stage");
  stage.innerHTML = buildInvoiceHTML(sale, config);

  try {
    if (document.fonts && document.fonts.ready) {
      await document.fonts.ready;
    }
    await new Promise((r) => setTimeout(r, 90));

    const target = stage.firstElementChild;
    const canvas = await window.html2canvas(target, {
      scale: 2,
      backgroundColor: "#ffffff",
      useCORS: true
    });

    const imgData = canvas.toDataURL("image/png");
    const { jsPDF } = window.jspdf;

    const pdfWidth = 148;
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

    const safeInv = String(sale.invoiceNo || "Bill").replace(/[^a-zA-Z0-9_-]/g, "");
    const filename = `${safeInv || "SarthiPOS-Bill"}.pdf`;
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
    const total = Number(sale.total || 0).toFixed(2);
    const inv = sale.invoiceNo || "Bill";
    const lang = getLang();

    const textMsg =
      lang === "hi"
        ? `नमस्ते! *${shop}* से खरीदारी के लिए धन्यवाद।
बिल नं: ${inv}
कुल रकम: ₹${total}
आपका PDF बिल साथ में है।`
        : `Hello! Thank you for shopping at *${shop}*.
Bill No: ${inv}
Total: ₹${total}
Please find your PDF invoice attached.`;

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
