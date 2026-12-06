/**
 * مدير التصدير والطباعة: PDF (عبر نافذة الطباعة الرسمية أو ملف قابل للطباعة) و Excel (.xls متوافق مع العربية)
 */

(function () {
  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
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

  /**
   * تصدير جدول بيانات إلى ملف Excel (.xls) يدعم العربية بوضوح
   * @param {string} baseName اسم الملف بدون امتداد
   * @param {string} sheetTitle عنوان التقرير داخل الملف
   * @param {Array<string>} headers رؤوس الأعمدة
   * @param {Array<Array<string|number>>} rows صفوف البيانات
   */
  function exportToExcel(baseName, sheetTitle, headers, rows) {
    const safeHeaders = (headers || []).map((h) => `<th>${escapeHtml(h)}</th>`).join("");
    const safeRows = (rows || [])
      .map(
        (row) =>
          `<tr>${(row || [])
            .map((cell) => `<td>${escapeHtml(cell)}</td>`)
            .join("")}</tr>`
      )
      .join("");

    const excelHtml = `
      <html xmlns:o="urn:schemas-microsoft-com:office:office"
            xmlns:x="urn:schemas-microsoft-com:office:excel"
            xmlns="http://www.w3.org/TR/REC-html40">
      <head>
        <meta charset="UTF-8" />
        <style>
          table { border-collapse: collapse; width: 100%; font-family: Tahoma, Arial, sans-serif; direction: rtl; }
          th { background-color: #0f5c54; color: #ffffff; font-weight: bold; border: 1px solid #cbd5e1; padding: 8px; text-align: right; }
          td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: right; }
          caption { font-size: 16px; font-weight: bold; margin-bottom: 10px; text-align: right; }
        </style>
      </head>
      <body dir="rtl">
        <table>
          <caption>${escapeHtml(sheetTitle)}</caption>
          <thead><tr>${safeHeaders}</tr></thead>
          <tbody>${safeRows}</tbody>
        </table>
      </body>
      </html>
    `;

    const fileName = `${sanitizeFilename(baseName)}-${new Date().toISOString().slice(0, 10)}.xls`;
    return downloadBlobFile(fileName, excelHtml, "application/vnd.ms-excel;charset=utf-8");
  }

  /**
   * طباعة أو حفظ وثيقة رسمية (تقرير / فاتورة / سند تحصيل) بصيغة PDF
   */
  function printDocumentPdf(docTitle, subtitle, metaLines, tableHeaders, tableRows, summaryText) {
    const metaHtml = (metaLines || [])
      .map((line) => `<div class="meta-item">${escapeHtml(line)}</div>`)
      .join("");

    const hasTable = Array.isArray(tableHeaders) && tableHeaders.length > 0;
    const theadHtml = hasTable
      ? `<thead><tr>${tableHeaders.map((h) => `<th>${escapeHtml(h)}</th>`).join("")}</tr></thead>`
      : "";
    const tbodyHtml = hasTable
      ? `<tbody>${(tableRows || [])
          .map(
            (r) =>
              `<tr>${(r || []).map((c) => `<td>${escapeHtml(c)}</td>`).join("")}</tr>`
          )
          .join("")}</tbody>`
      : "";

    const summaryHtml = summaryText
      ? `<div class="summary-box">${escapeHtml(summaryText).replace(/\n/g, "<br/>")}</div>`
      : "";

    const printableHtml = `
      <!DOCTYPE html>
      <html lang="ar" dir="rtl">
      <head>
        <meta charset="UTF-8" />
        <title>${escapeHtml(docTitle)}</title>
        <style>
          * { box-sizing: border-box; }
          body {
            font-family: Tahoma, Arial, sans-serif;
            direction: rtl;
            color: #0f172a;
            margin: 20px;
            background: #ffffff;
          }
          .doc-header {
            border-bottom: 2px solid #0f5c54;
            padding-bottom: 12px;
            margin-bottom: 14px;
          }
          .doc-title { margin: 0 0 4px; font-size: 20px; color: #0f5c54; }
          .doc-sub { margin: 0; color: #475569; font-size: 13px; }
          .meta-grid {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
            gap: 8px;
            background: #f8fafc;
            border: 1px solid #e2e8f0;
            border-radius: 8px;
            padding: 10px;
            margin-bottom: 14px;
            font-size: 13px;
          }
          table {
            width: 100%;
            border-collapse: collapse;
            margin-bottom: 14px;
            font-size: 13px;
          }
          th, td {
            border: 1px solid #cbd5e1;
            padding: 8px;
            text-align: right;
          }
          th {
            background: #0f5c54;
            color: #ffffff;
          }
          .summary-box {
            background: #f0fdfa;
            border: 1px solid #99f6e4;
            border-radius: 8px;
            padding: 12px;
            font-size: 13px;
            line-height: 1.7;
          }
          .print-actions {
            margin-top: 16px;
            display: flex;
            gap: 8px;
          }
          button {
            padding: 8px 14px;
            border: none;
            border-radius: 6px;
            background: #0f5c54;
            color: #fff;
            cursor: pointer;
            font-size: 13px;
          }
          @media print {
            .print-actions { display: none; }
            body { margin: 0; }
          }
        </style>
      </head>
      <body>
        <div class="doc-header">
          <h1 class="doc-title">${escapeHtml(docTitle)}</h1>
          <p class="doc-sub">${escapeHtml(subtitle || "")}</p>
        </div>
        <div class="meta-grid">${metaHtml}</div>
        ${hasTable ? `<table>${theadHtml}${tbodyHtml}</table>` : ""}
        ${summaryHtml}
        <div class="print-actions">
          <button type="button" onclick="window.print()">طباعة / حفظ PDF</button>
        </div>
      </body>
      </html>
    `;

    try {
      const printWin = window.open("", "_blank", "width=820,height=640");
      if (printWin && printWin.document) {
        printWin.document.open();
        printWin.document.write(printableHtml);
        printWin.document.close();
        printWin.focus();
        setTimeout(() => {
          try {
            printWin.print();
          } catch (_) {}
        }, 250);
        return true;
      }
    } catch (_) {}

    // بديل آمن إذا منعت المعاينة النوافذ المنبثقة: تنزيل ملف HTML جاهز للطباعة/الحفظ كـ PDF
    const fallbackName = `${sanitizeFilename(docTitle)}-PDF-${new Date().toISOString().slice(0, 10)}.html`;
    return downloadBlobFile(fallbackName, printableHtml, "text/html;charset=utf-8");
  }

  window.ExportManager = {
    exportToExcel,
    printDocumentPdf
  };
})();
