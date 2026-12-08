/* Invoice and receipt templates: use one canonical line-item table, with a formal project header. */
(function () {
  if (!window.OperationsUI?.prototype) return;

  const proto = window.OperationsUI.prototype;
  proto.exportBillPdf = function (doc) {
    if (!doc || !window.ExportManager) return;
    const project = this.manager?.getActiveProject?.() || {};
    const tariff = project.tariff || {};
    const currency = doc.currency || project.profile?.currency || "ريال";
    const previousBalance = Number(doc.previousBalance ?? (Number(doc.balanceAfter || 0) - Number(doc.amount || 0)));
    const fixedEnabled = doc.fixedSubscriptionEnabled ?? Boolean(tariff.fixedSubscriptionEnabled);
    const fixedAmount = Number(doc.fixedSubscriptionAmount ?? tariff.fixedSubscriptionAmount ?? 0);
    const unitRate = Number(doc.ratePerCubicMeter ?? tariff.pricePerCubicMeter ?? 0);
    const date = doc.dateStr || new Date().toLocaleDateString("ar-YE");

    window.ExportManager.printOfficialDocument(`فاتورة مياه`, [
      { label: "المشروع", value: doc.projectTitle || project.profile?.title || project.name || "مشروع مياه الوعاريه" },
      { label: "التاريخ", value: date },
      { label: "المشترك", value: doc.subscriberName || "—" },
      { label: "رقم العداد", value: doc.meterNo || "—" }
    ], [
      { label: "التعرفة", value: `${unitRate} ${currency}/م³` },
      { label: "الاشتراك الثابت", value: fixedEnabled ? `${fixedAmount} ${currency}` : "غير مفعّل" },
      { label: "القراءة السابقة", value: `${Number(doc.prev || 0)} م³` },
      { label: "القراءة الحالية", value: `${Number(doc.curr || 0)} م³` },
      { label: "الاستهلاك", value: `${Number(doc.consumption || 0)} م³` },
      { label: "الرصيد السابق", value: `${previousBalance} ${currency}` },
      { label: "قيمة الفاتورة الحالية", value: `${Number(doc.amount || 0)} ${currency}` },
      { label: "الرصيد المستحق حالياً", value: `${Number(doc.balanceAfter || 0)} ${currency}` }
    ], { date, projectName: "مشروع مياه الوعاريه", subtitle: "فاتورة استهلاك مياه" });
  };

  proto.exportReceiptPdf = function (doc) {
    if (!doc || !window.ExportManager) return;
    const project = this.manager?.getActiveProject?.() || {};
    const date = doc.dateStr || new Date().toLocaleDateString("ar-YE");
    const currency = doc.currency || project.profile?.currency || "ريال";
    window.ExportManager.printOfficialDocument("سند قبض", [
      { label: "المشروع", value: doc.projectTitle || project.profile?.title || project.name || "مشروع مياه الوعاريه" },
      { label: "التاريخ", value: date },
      { label: "رقم السند", value: doc.receiptNo || doc.id || "—" }
    ], [
      { label: "اسم المشترك", value: doc.subscriberName || "—" },
      { label: "المبلغ المقبوض", value: `${Number(doc.amount || 0)} ${currency}` },
      { label: "الرصيد المتبقي", value: `${Number(doc.remainingBalance || 0)} ${currency}` },
      { label: "المحصل", value: doc.collectorName || "—" }
    ], { date, projectName: "مشروع مياه الوعاريه", subtitle: "إثبات استلام مبلغ نقدي", signatures: true });
  };

  // WebView fallback: make tab visibility explicit, independent of stylesheet cascade.
  // Capture runs before the app's delegated/bubble tab handler; that handler still renders tab content.
  document.addEventListener("DOMContentLoaded", () => {
    setTimeout(() => {
      const navButtons = Array.from(document.querySelectorAll(".nav-btn[data-tab]"));
      const tabViews = Array.from(document.querySelectorAll(".tab-view"));

      navButtons.forEach((button) => {
        button.addEventListener("click", () => {
          const targetId = button.getAttribute("data-tab");
          navButtons.forEach((item) => item.classList.toggle("active", item === button));
          tabViews.forEach((view) => {
            const active = view.id === targetId;
            view.classList.toggle("active", active);
            view.hidden = !active;
            view.style.setProperty("display", active ? "block" : "none", "important");
            view.setAttribute("aria-hidden", String(!active));
          });
        }, true);
      });
    }, 0);
  }, { once: true });
})();
