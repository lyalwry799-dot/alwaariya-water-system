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

  // Keep the WebView visibility fallback and tab rendering in the same capture
  // handler. The app creates lowercase UI instances; the uppercase names are
  // constructors and must not be used to render a tab.
  document.addEventListener("DOMContentLoaded", () => {
    setTimeout(() => {
      const navButtons = Array.from(document.querySelectorAll(".nav-btn[data-tab]"));
      const tabViews = Array.from(document.querySelectorAll(".tab-view"));

      navButtons.forEach((button) => {
        button.addEventListener("click", () => {
          const targetId = button.getAttribute("data-tab");
          const targetView = document.getElementById(targetId);
          if (!targetView) return;

          navButtons.forEach((item) => {
            const active = item === button;
            item.classList.toggle("active", active);
            item.setAttribute("aria-selected", String(active));
          });
          tabViews.forEach((view) => {
            const active = view.id === targetId;
            view.classList.toggle("active", active);
            view.hidden = !active;
            view.style.setProperty("display", active ? "block" : "none", "important");
            view.setAttribute("aria-hidden", String(!active));
          });

          try {
            if (targetId === "tab-settings") {
              const settingsUI = window.settingsUI;
              if (typeof settingsUI?.render !== "function") {
                throw new Error("window.settingsUI.render() is unavailable.");
              }
              settingsUI.render();
              // renderBackupAndSyncSection is app.js-local; app.js's tab handler
              // invokes it after rendering settings.
            } else if (targetId === "tab-subscribers") {
              const operationsUI = window.operationsUI;
              if (typeof operationsUI?.renderSubscribersTab !== "function") {
                throw new Error("window.operationsUI.renderSubscribersTab() is unavailable.");
              }
              operationsUI.renderSubscribersTab();
            } else if (targetId === "tab-readings") {
              const operationsUI = window.operationsUI;
              if (typeof operationsUI?.renderReadingsTab !== "function") {
                throw new Error("window.operationsUI.renderReadingsTab() is unavailable.");
              }
              operationsUI.renderReadingsTab();
            } else if (targetId === "tab-collections") {
              const operationsUI = window.operationsUI;
              if (typeof operationsUI?.renderCollectionsTab !== "function") {
                throw new Error("window.operationsUI.renderCollectionsTab() is unavailable.");
              }
              operationsUI.renderCollectionsTab();
            }
            // Home refresh and backup rendering are app.js-local functions; its
            // own navigation handler calls them for the home/settings tabs.
          } catch (error) {
            console.error(`تعذر عرض التبويب ${targetId}:`, error);
            const panel = targetId === "tab-settings"
              ? document.getElementById("settings-panel")
              : targetView;
            if (panel) {
              panel.replaceChildren();
              const alert = document.createElement("div");
              alert.className = "rw-settings-error";
              alert.setAttribute("role", "alert");
              alert.textContent = "تعذر تحميل محتوى هذا التبويب. تحقق من تحميل ملفات الواجهة ثم أعد المحاولة.";
              const detail = error instanceof Error ? error.message : String(error || "");
              if (detail) {
                const errorMessage = document.createElement("div");
                errorMessage.className = "rw-settings-error-detail";
                errorMessage.textContent = detail;
                alert.appendChild(errorMessage);
              }
              panel.appendChild(alert);
            }
          }
        }, true);
      });
    }, 0);
  }, { once: true });
})();
