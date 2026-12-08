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
  // handler. This avoids relying on a later button listener to populate a panel
  // after the fallback has switched visibility.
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
              if (typeof window.settingsUI?.render !== "function") {
                throw new Error("SettingsUI.render() is unavailable.");
              }
              window.settingsUI.render();
              if (typeof window.renderBackupAndSyncSection === "function") {
                window.renderBackupAndSyncSection();
              }
            } else if (targetId === "tab-subscribers") {
              if (typeof window.operationsUI?.renderSubscribersTab !== "function") {
                throw new Error("OperationsUI.renderSubscribersTab() is unavailable.");
              }
              window.operationsUI.renderSubscribersTab();
            } else if (targetId === "tab-readings") {
              if (typeof window.operationsUI?.renderReadingsTab !== "function") {
                throw new Error("OperationsUI.renderReadingsTab() is unavailable.");
              }
              window.operationsUI.renderReadingsTab();
            } else if (targetId === "tab-collections") {
              if (typeof window.operationsUI?.renderCollectionsTab !== "function") {
                throw new Error("OperationsUI.renderCollectionsTab() is unavailable.");
              }
              window.operationsUI.renderCollectionsTab();
            } else if (targetId === "tab-home" && typeof window.refreshHeaderAndHome === "function") {
              window.refreshHeaderAndHome();
            }
          } catch (error) {
            console.error(`تعذر عرض التبويب ${targetId}:`, error);
            const panel = targetId === "tab-settings"
              ? document.getElementById("settings-panel")
              : targetView;
            if (panel) {
              panel.innerHTML = '<div class="rw-settings-error" role="alert">تعذر تحميل محتوى هذا التبويب. تحقق من تحميل ملفات الواجهة ثم أعد المحاولة.</div>';
            }
          }
        }, true);
      });
    }, 0);
  }, { once: true });
})();
