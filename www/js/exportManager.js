/* Export and print helpers for Arabic-friendly XLS and clean, printable documents. */
(function () {
  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function sanitizeFilename(name) {
    return String(name || "water-report")
      .replace(/[^\w\u0600-\u06FF_-]+/g, "_")
      .replace(/_+/g, "_")
      .slice(0, 60);
  }

  function downloadBlobFile(filename, content, mimeType) {
    try {
      const blob = new Blob(["\uFEFF" + content], { type: mimeType });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      return true;
    } catch (_) {
      return false;
    }
  }

  function exportToExcel(baseName, sheetTitle, headers, rows) {
    const safeHeaders = (headers || []).map((header) => `<th>${escapeHtml(header)}</th>`).join("");
    const safeRows = (rows || []).map((row) => `<tr>${(row || []).map((cell) => `<td>${escapeHtml(cell)}</td>`).join("")}</tr>`).join("");
    const excelHtml = `
      <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
      <head><meta charset="UTF-8" /><style>
        table{border-collapse:collapse;width:100%;font-family:Tahoma,Arial,sans-serif;direction:rtl}
        th{background:#0f5c54;color:#fff;font-weight:bold;border:1px solid #cbd5e1;padding:8px;text-align:right}
        td{border:1px solid #cbd5e1;padding:6px 8px;text-align:right;white-space:nowrap}
        caption{font-size:16px;font-weight:bold;margin-bottom:10px;text-align:right}
      </style></head><body dir="rtl"><table><caption>${escapeHtml(sheetTitle)}</caption><thead><tr>${safeHeaders}</tr></thead><tbody>${safeRows}</tbody></table></body></html>`;
    const fileName = `${sanitizeFilename(baseName)}-${new Date().toISOString().slice(0, 10)}.xls`;
    return downloadBlobFile(fileName, excelHtml, "application/vnd.ms-excel;charset=utf-8");
  }

  function renderRows(headers, rows) {
    const hasHeaders = Array.isArray(headers) && headers.length > 0;
    const thead = hasHeaders ? `<thead><tr>${headers.map((header) => `<th>${escapeHtml(header)}</th>`).join("")}</tr></thead>` : "";
    const tbody = (rows || []).map((row) => {
      const cells = (row || []).map((cell) => `<td>${escapeHtml(cell)}</td>`).join("");
      return `<tr>${cells}</tr>`;
    }).join("");
    return { hasTable: hasHeaders || Boolean(tbody), html: `<table class="document-table">${thead}<tbody>${tbody}</tbody></table>` };
  }

  function buildDocumentHtml(docTitle, subtitle, metaLines, tableHeaders, tableRows, summaryText, options = {}) {
    const projectName = options.projectName || "مشروع مياه الوعاريه";
    const metaHtml = (metaLines || []).filter(Boolean).map((line) => `<div class="meta-item">${escapeHtml(line)}</div>`).join("");
    const table = renderRows(tableHeaders, tableRows);
    // Avoid showing the same amounts/details both in the table and a repeated paragraph.
    const showSummary = Boolean(summaryText) && (!table.hasTable || options.showSummary === true);
    const summaryHtml = showSummary ? `<div class="summary-box">${escapeHtml(summaryText).replace(/\n/g, "<br>")}</div>` : "";
    const issueDate = options.date ? `<div class="doc-date">التاريخ: ${escapeHtml(options.date)}</div>` : "";

    return `<!DOCTYPE html>
<html lang="ar" dir="rtl"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(docTitle)}</title>
<style>
  *{box-sizing:border-box}
  @page{size:A4;margin:14mm}
  body{margin:0;padding:24px;background:#eef2f6;color:#172033;font-family:Tahoma,Arial,sans-serif;direction:rtl;line-height:1.55}
  .document{max-width:820px;margin:0 auto;padding:30px;background:#fff;border:1px solid #dce5eb;border-radius:12px;box-shadow:0 10px 32px rgba(15,23,42,.08)}
  .official-head{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;padding-bottom:16px;border-bottom:3px solid #0f5c52}
  .brand{margin:0 0 5px;color:#0f5c52;font-size:20px;font-weight:800}
  .doc-title{margin:0;font-size:18px;color:#102a43}
  .doc-sub{margin:5px 0 0;color:#526174;font-size:12px}
  .doc-date{flex:0 0 auto;padding:7px 10px;border:1px solid #d9e7e4;border-radius:8px;background:#f2faf8;color:#164e46;font-size:12px;font-weight:700;white-space:nowrap}
  .meta-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px;margin:14px 0;padding:11px;border:1px solid #e2e8f0;border-radius:8px;background:#f8fafc;font-size:12px}
  .meta-item{min-width:0}
  .document-table{width:100%;margin:12px 0;border-collapse:collapse;font-size:12px;table-layout:auto}
  .document-table th,.document-table td{padding:9px 10px;border:1px solid #cbd5e1;text-align:right;vertical-align:top;overflow-wrap:anywhere}
  .document-table th{background:#0f5c52;color:#fff;font-weight:700}
  .document-table tr{break-inside:avoid;page-break-inside:avoid}
  .document-table td:last-child,.document-table th:last-child{white-space:nowrap;font-variant-numeric:tabular-nums}
  .document-table td:last-child{font-weight:700}
  .summary-box{margin-top:12px;padding:12px;border:1px solid #99f6e4;border-radius:8px;background:#f0fdfa;font-size:12px;line-height:1.7;overflow-wrap:anywhere}
  .print-actions{display:flex;gap:8px;margin-top:18px}
  .print-actions button{padding:9px 16px;border:0;border-radius:7px;background:#0f5c52;color:#fff;font-size:13px;font-weight:700;cursor:pointer}
  .signature-row{display:flex;justify-content:space-between;gap:20px;margin-top:28px;padding-top:12px;border-top:1px dashed #94a3b8;font-size:12px}
  .signature-row span{white-space:nowrap}
  @media(max-width:600px){body{padding:10px}.document{padding:16px;border-radius:9px}.official-head{gap:8px}.brand{font-size:17px}.doc-title{font-size:16px}.meta-grid{grid-template-columns:1fr 1fr}.document-table th,.document-table td{padding:7px 6px;font-size:11px}}
  @media print{body{padding:0;background:#fff;-webkit-print-color-adjust:exact;print-color-adjust:exact}.document{max-width:none;padding:0;border:0;border-radius:0;box-shadow:none}.print-actions{display:none}.document-table thead{display:table-header-group}.document-table tr,.meta-item,.summary-box{break-inside:avoid;page-break-inside:avoid}a{color:inherit;text-decoration:none}}
</style></head><body><main class="document">
  <header class="official-head"><div><p class="brand">${escapeHtml(projectName)}</p><h1 class="doc-title">${escapeHtml(docTitle)}</h1><p class="doc-sub">${escapeHtml(subtitle || "وثيقة رسمية")}</p></div>${issueDate}</header>
  ${metaHtml ? `<section class="meta-grid">${metaHtml}</section>` : ""}
  ${table.html}
  ${summaryHtml}
  ${options.signatures ? `<div class="signature-row"><span>توقيع المستلم: __________________</span><span>توقيع المسؤول: __________________</span></div>` : ""}
  <div class="print-actions"><button type="button" onclick="window.print()">طباعة / حفظ PDF</button></div>
</main></body></html>`;
  }

  function printDocumentPdf(docTitle, subtitle, metaLines, tableHeaders, tableRows, summaryText, options = {}) {
    const printableHtml = buildDocumentHtml(docTitle, subtitle, metaLines, tableHeaders, tableRows, summaryText, options);
    try {
      const printWin = window.open("", "_blank", "width=900,height=720");
      if (printWin?.document) {
        printWin.document.open();
        printWin.document.write(printableHtml);
        printWin.document.close();
        printWin.focus();
        setTimeout(() => { try { printWin.print(); } catch (_) {} }, 350);
        return true;
      }
    } catch (_) {}
    const fileName = `${sanitizeFilename(docTitle)}-PDF-${new Date().toISOString().slice(0, 10)}.html`;
    return downloadBlobFile(fileName, printableHtml, "text/html;charset=utf-8");
  }

  function printOfficialDocument(docTitle, metadata, rows, options = {}) {
    const metaLines = (metadata || []).map((item) => `${item.label}: ${item.value}`);
    const tableRows = (rows || []).map((item) => [item.label, item.value]);
    return printDocumentPdf(docTitle, options.subtitle || "وثيقة رسمية", metaLines, ["البيان", "التفاصيل"], tableRows, "", {
      projectName: options.projectName || "مشروع مياه الوعاريه",
      date: options.date || "",
      signatures: options.signatures !== false
    });
  }

  window.ExportManager = { exportToExcel, printDocumentPdf, printOfficialDocument };
})();
