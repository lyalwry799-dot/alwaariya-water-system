/**
 * الشاشات التشغيلية: المشتركون، القراءات والفوترة (PDF/Excel)، التحصيل والتوريدات والمصروفات والصندوق (PDF/Excel)
 */

class OperationsUI {
  constructor(manager, options = {}) {
    this.manager = manager;
    this.onDataChange = typeof options.onDataChange === "function" ? options.onDataChange : () => {};
    this.lastShareText = "";
    this.lastBillDoc = null;
    this.lastReceiptDoc = null;
    this.editingSubscriberId = null;
    this.currentSearchQuery = "";
  }

  renderAll() {
    this.renderSubscribersTab();
    this.renderReadingsTab();
    this.renderCollectionsTab();
  }

  escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  genId(prefix) {
    return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  }

  normalizeVillages(rawVillages) {
    return (rawVillages || [])
      .flatMap((v) => String(v).split(/[،,/]/))
      .map((v) => v.trim())
      .filter(Boolean);
  }

  getActiveCollectorContext(project = this.manager.getActiveProject(), session = this.manager.getSession()) {
    const collectors = project?.collectors || [];
    const isCollectorRole = session?.roleId === "collector";
    let activeCollector = null;

    if (isCollectorRole) {
      if (session?.collectorId) {
        activeCollector = collectors.find((c) => c.id === session.collectorId) || null;
      }
      if (!activeCollector && typeof this.manager.getActiveCollector === "function") {
        activeCollector = this.manager.getActiveCollector(project, session);
      }
      if (!activeCollector && collectors.length > 0) {
        activeCollector = collectors[0];
      }
    }

    return {
      isCollectorRole,
      collectors,
      activeCollector,
      collectorId: activeCollector?.id || session?.collectorId || null,
      collectorName: activeCollector?.name || session?.userName || "محصل",
      assignedVillages: activeCollector ? this.normalizeVillages(activeCollector.villages) : []
    };
  }

  isVillageAllowedForCollector(village, collectorCtx) {
    if (!collectorCtx?.isCollectorRole) return true;
    if (!collectorCtx.assignedVillages || collectorCtx.assignedVillages.length === 0) return true;
    const cleanVillage = String(village || "").trim();
    if (!cleanVillage) return false;
    return collectorCtx.assignedVillages.includes(cleanVillage);
  }

  getVisibleSubscribers(subscribers, project = this.manager.getActiveProject(), session = this.manager.getSession()) {
    const collectorCtx = this.getActiveCollectorContext(project, session);
    let list = Array.isArray(subscribers) ? subscribers : [];

    if (typeof this.manager.filterSubscribersForSession === "function") {
      list = this.manager.filterSubscribersForSession(list, project, session);
    }

    if (collectorCtx.isCollectorRole) {
      list = list.filter((s) => this.isVillageAllowedForCollector(s.village, collectorCtx));
    }

    return list;
  }

  renderCollectorScopeBanner(ctx) {
    if (!ctx.isCollectorRole || !ctx.activeCollector) return "";
    const villagesLabel = ctx.assignedVillages.length
      ? ctx.assignedVillages.join("، ")
      : "جميع قرى المشروع";

    return `
      <div class="rw-subbox" style="margin-bottom:12px;">
        <div><strong>المحصل المعتمد:</strong> ${this.escapeHtml(ctx.activeCollector.name)} <span class="muted">(مقفل على الحساب)</span></div>
        <div class="muted" style="margin-top:4px;line-height:1.6;"><strong>القرى المخصصة:</strong> ${this.escapeHtml(villagesLabel)}</div>
      </div>
    `;
  }

  buildShareUrl(text) {
    return `https://wa.me/?text=${encodeURIComponent(text)}`;
  }

  async copyText(text) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (_) {}

    const tempArea = document.createElement("textarea");
    tempArea.value = text;
    tempArea.setAttribute("readonly", "");
    tempArea.style.position = "fixed";
    tempArea.style.opacity = "0";
    document.body.appendChild(tempArea);
    tempArea.select();
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch (_) {
      ok = false;
    }
    document.body.removeChild(tempArea);
    return ok;
  }

  async shareTextSmart(text) {
    if (!text) return false;
    if (navigator.share) {
      try {
        await navigator.share({ text });
        return true;
      } catch (_) {}
    }

    const copied = await this.copyText(text);
    try {
      const url = this.buildShareUrl(text);
      window.open(url, "_blank", "noopener,noreferrer");
    } catch (_) {}
    return copied;
  }

  exportBillPdf(doc) {
    if (!doc || !window.ExportManager) return;
    window.ExportManager.printDocumentPdf(
      `فاتورة مياه - ${doc.projectTitle}`,
      `التاريخ: ${doc.dateStr} — المشترك: ${doc.subscriberName}`,
      [
        `رقم العداد: ${doc.meterNo || "-"}`,
        `القراءة: من ${doc.prev} إلى ${doc.curr}`,
        `الاستهلاك: ${doc.consumption} م³`,
        `الرصيد المستحق الإجمالي: ${doc.balanceAfter} ${doc.currency}`
      ],
      ["البيان", "القيمة"],
      [
        ["اسم المشترك", doc.subscriberName],
        ["رقم العداد", doc.meterNo || "-"],
        ["القراءة السابقة", `${doc.prev} م³`],
        ["القراءة الحالية", `${doc.curr} م³`],
        ["الاستهلاك", `${doc.consumption} م³`],
        ["قيمة الفاتورة الحالية", `${doc.amount} ${doc.currency}`],
        ["إجمالي الرصيد المستحق", `${doc.balanceAfter} ${doc.currency}`]
      ],
      doc.shareText
    );
  }

  exportBillExcel(doc) {
    if (!doc || !window.ExportManager) return;
    window.ExportManager.exportToExcel(
      `bill-${doc.meterNo || "sub"}`,
      `فاتورة مياه - ${doc.subscriberName} (${doc.dateStr})`,
      ["المشروع", "المشترك", "العداد", "السابقة", "الحالية", "الاستهلاك (م³)", "قيمة الفاتورة", "الرصيد المستحق"],
      [[doc.projectTitle, doc.subscriberName, doc.meterNo || "-", doc.prev, doc.curr, doc.consumption, doc.amount, doc.balanceAfter]]
    );
  }

  exportReceiptPdf(doc) {
    if (!doc || !window.ExportManager) return;
    window.ExportManager.printDocumentPdf(
      `سند تحصيل - ${doc.projectTitle}`,
      `التاريخ: ${doc.dateStr} — المشترك: ${doc.subscriberName}`,
      [
        `المبلغ المحصّل: ${doc.amount} ${doc.currency}`,
        `الرصيد المتبقي: ${doc.remainingBalance} ${doc.currency}`,
        `المحصل: ${doc.collectorName}`
      ],
      ["البيان", "القيمة"],
      [
        ["اسم المشترك", doc.subscriberName],
        ["المبلغ المحصّل", `${doc.amount} ${doc.currency}`],
        ["الرصيد المتبقي", `${doc.remainingBalance} ${doc.currency}`],
        ["بواسطة", doc.collectorName]
      ],
      doc.shareText
    );
  }

  exportReceiptExcel(doc) {
    if (!doc || !window.ExportManager) return;
    window.ExportManager.exportToExcel(
      `receipt-${doc.subscriberName || "sub"}`,
      `سند تحصيل - ${doc.subscriberName} (${doc.dateStr})`,
      ["المشروع", "المشترك", "المبلغ المحصّل", "الرصيد المتبقي", "المحصل", "التاريخ"],
      [[doc.projectTitle, doc.subscriberName, doc.amount, doc.remainingBalance, doc.collectorName, doc.dateStr]]
    );
  }

  /* ================= 1. شاشة المشتركين ================= */
  renderSubscribersTab() {
    const container = document.getElementById("tab-subscribers");
    if (!container) return;

    const project = this.manager.getActiveProject();
    const session = this.manager.getSession();
    const data = this.manager.getProjectData(project.id);
    const allSubscribers = data.subscribers || [];
    const subscribers = this.getVisibleSubscribers(allSubscribers, project, session);
    const collectorCtx = this.getActiveCollectorContext(project, session);
    const villages = this.normalizeVillages(project.profile?.villages);
    const currency = project.profile?.currency || "ريال";
    const canManage = this.manager.hasPermission("canManageSettings", project, session);

    const editingSub = this.editingSubscriberId
      ? subscribers.find((s) => s.id === this.editingSubscriberId) || null
      : null;

    if (this.editingSubscriberId && !editingSub) {
      this.editingSubscriberId = null;
    }

    const selectedVillage = editingSub?.village || (villages[0] || "");
    const villageOptionsHtml = villages.length
      ? `<select id="sub-village">
          ${villages
            .map(
              (v) =>
                `<option value="${this.escapeHtml(v)}" ${v === selectedVillage ? "selected" : ""}>${this.escapeHtml(v)}</option>`
            )
            .join("")}
        </select>`
      : `<input type="text" id="sub-village" value="${this.escapeHtml(selectedVillage)}" placeholder="اسم القرية" />`;

    container.innerHTML = `
      <div class="card">
        <h2>المشتركون والعدادات</h2>
        <p class="muted">البيانات معزولة بالكامل لمشروع: <strong>${this.escapeHtml(project.profile?.title || project.name)}</strong></p>
        ${this.renderCollectorScopeBanner(collectorCtx)}

        <div class="rw-field">
          <label for="sub-search">بحث بالاسم أو الهاتف أو رقم العداد أو القرية</label>
          <input type="text" id="sub-search" value="${this.escapeHtml(this.currentSearchQuery)}" placeholder="ابحث هنا..." />
        </div>

        <div id="subscribers-list">
          ${this.renderSubscribersItems(subscribers, currency, this.currentSearchQuery, canManage)}
        </div>
      </div>

      ${
        canManage
          ? `<div class="card" id="subscriber-form-card">
              <h3>${editingSub ? `تعديل بيانات المشترك: ${this.escapeHtml(editingSub.name)}` : "إضافة مشترك جديد"}</h3>
              <div class="rw-field">
                <label for="sub-name">اسم المشترك</label>
                <input type="text" id="sub-name" value="${this.escapeHtml(editingSub?.name || "")}" placeholder="الاسم الرباعي" />
              </div>
              <div class="rw-row-2">
                <div class="rw-field">
                  <label for="sub-phone">رقم الهاتف</label>
                  <input type="tel" id="sub-phone" value="${this.escapeHtml(editingSub?.phone || "")}" placeholder="مثال: 77xxxxxxx" />
                </div>
                <div class="rw-field">
                  <label for="sub-village">القرية</label>
                  ${villageOptionsHtml}
                </div>
              </div>
              <div class="rw-field">
                <label for="sub-meter">رقم العداد</label>
                <input type="text" id="sub-meter" value="${this.escapeHtml(editingSub?.meterNo || "")}" placeholder="مثال: M-205" />
              </div>
              <div class="rw-row-2">
                <div class="rw-field">
                  <label for="sub-prev-reading">قراءة العداد الحالية (م³)</label>
                  <input type="number" id="sub-prev-reading" value="${editingSub ? Number(editingSub.prevReading || 0) : 0}" min="0" />
                </div>
                <div class="rw-field">
                  <label for="sub-init-balance">الرصيد المستحق (${this.escapeHtml(currency)})</label>
                  <input type="number" id="sub-init-balance" value="${editingSub ? Number(editingSub.balance || 0) : 0}" min="0" />
                </div>
              </div>
              <div style="display:flex;gap:8px;flex-wrap:wrap;">
                <button type="button" id="btn-add-subscriber" class="rw-btn rw-btn-primary">
                  ${editingSub ? "حفظ التعديلات" : "+ حفظ المشترك"}
                </button>
                ${
                  editingSub
                    ? `<button type="button" id="btn-cancel-edit-sub" class="rw-btn rw-btn-secondary">إلغاء التعديل</button>`
                    : ""
                }
              </div>
              <div id="sub-feedback" class="rw-feedback hidden"></div>
            </div>`
          : `<div class="card"><p class="rw-hint">إضافة وتعديل وحذف المشتركين متاحة لصلاحية المدير فقط.</p></div>`
      }
    `;

    this.bindSubscribersEvents();
  }

  renderSubscribersItems(subscribers, currency, query, canManage = false) {
    const q = (query || "").trim().toLowerCase();
    const filtered = subscribers.filter((s) => {
      if (!q) return true;
      return (
        String(s.name || "").toLowerCase().includes(q) ||
        String(s.phone || "").toLowerCase().includes(q) ||
        String(s.meterNo || "").toLowerCase().includes(q) ||
        String(s.village || "").toLowerCase().includes(q)
      );
    });

    if (filtered.length === 0) {
      return `<p class="muted">لا يوجد مشتركون مطابقون للعرض في هذا النطاق.</p>`;
    }

    return filtered
      .map(
        (sub) => `
          <div class="sub-item">
            <div>
              <strong>${this.escapeHtml(sub.name)}</strong>
              <div class="muted">
                ${this.escapeHtml(sub.village || "غير محدد")} — عداد: ${this.escapeHtml(sub.meterNo || "-")} — قراءة: ${Number(sub.prevReading || 0)} م³
              </div>
              ${
                sub.phone
                  ? `<div class="muted">هاتف: <span dir="ltr">${this.escapeHtml(sub.phone)}</span></div>`
                  : ""
              }
            </div>
            <div style="text-align:left;">
              <strong>${Number(sub.balance || 0)}</strong>
              <span class="muted">${this.escapeHtml(currency)}</span>
              ${
                canManage
                  ? `<div style="margin-top:6px;display:flex;gap:6px;justify-content:flex-end;flex-wrap:wrap;">
                      <button type="button" class="rw-btn rw-btn-secondary btn-edit-sub" data-id="${this.escapeHtml(sub.id)}" style="padding:4px 8px;font-size:0.76rem;margin-top:0;">تعديل</button>
                      <button type="button" class="rw-btn rw-btn-danger btn-del-sub" data-id="${this.escapeHtml(sub.id)}" style="padding:4px 8px;font-size:0.76rem;margin-top:0;">حذف</button>
                    </div>`
                  : ""
              }
            </div>
          </div>
        `
      )
      .join("");
  }

  bindSubscribersEvents() {
    const project = this.manager.getActiveProject();
    const session = this.manager.getSession();
    const currency = project.profile?.currency || "ريال";
    const canManage = this.manager.hasPermission("canManageSettings", project, session);

    const searchInput = document.getElementById("sub-search");
    if (searchInput) {
      searchInput.addEventListener("input", (e) => {
        this.currentSearchQuery = e.target.value;
        const latestData = this.manager.getProjectData(project.id);
        const visibleSubs = this.getVisibleSubscribers(latestData.subscribers || [], project, session);
        const listEl = document.getElementById("subscribers-list");
        if (listEl) {
          listEl.innerHTML = this.renderSubscribersItems(
            visibleSubs,
            currency,
            this.currentSearchQuery,
            canManage
          );
          this.bindSubscriberRowActions();
        }
      });
    }

    this.bindSubscriberRowActions();

    const cancelEditBtn = document.getElementById("btn-cancel-edit-sub");
    if (cancelEditBtn) {
      cancelEditBtn.addEventListener("click", () => {
        this.editingSubscriberId = null;
        this.renderSubscribersTab();
      });
    }

    const addBtn = document.getElementById("btn-add-subscriber");
    if (addBtn) {
      addBtn.addEventListener("click", () => {
        const name = (document.getElementById("sub-name")?.value || "").trim();
        const phone = (document.getElementById("sub-phone")?.value || "").trim();
        const village = (document.getElementById("sub-village")?.value || "").trim();
        const meterNo = (document.getElementById("sub-meter")?.value || "").trim();
        const prevReading = Math.max(0, Number(document.getElementById("sub-prev-reading")?.value ?? 0));
        const balance = Math.max(0, Number(document.getElementById("sub-init-balance")?.value ?? 0));
        const fb = document.getElementById("sub-feedback");

        if (!name) {
          if (fb) {
            fb.textContent = "يرجى إدخال اسم المشترك.";
            fb.className = "rw-feedback is-error";
          }
          return;
        }

        const currentData = this.manager.getProjectData(project.id);
        const currentSubs = [...(currentData.subscribers || [])];

        if (this.editingSubscriberId) {
          const idx = currentSubs.findIndex((s) => s.id === this.editingSubscriberId);
          if (idx !== -1) {
            currentSubs[idx] = {
              ...currentSubs[idx],
              name,
              phone,
              village,
              meterNo,
              prevReading,
              balance,
              updatedAt: new Date().toISOString()
            };
          }
          const editedName = name;
          this.editingSubscriberId = null;

          this.manager.saveProjectData(project.id, {
            ...currentData,
            subscribers: currentSubs
          });

          this.renderAll();
          this.onDataChange("subscriberUpdated");

          const newFb = document.getElementById("sub-feedback");
          if (newFb) {
            newFb.textContent = `تم تحديث بيانات المشترك "${editedName}" بنجاح.`;
            newFb.className = "rw-feedback is-success";
          }
          return;
        }

        const nextSubscribers = [
          ...currentSubs,
          {
            id: this.genId("sub"),
            name,
            phone,
            village,
            meterNo,
            prevReading,
            balance,
            createdAt: new Date().toISOString()
          }
        ];

        this.manager.saveProjectData(project.id, {
          ...currentData,
          subscribers: nextSubscribers
        });

        this.renderAll();
        this.onDataChange("subscriberAdded");

        const newFb = document.getElementById("sub-feedback");
        if (newFb) {
          newFb.textContent = `تمت إضافة المشترك "${name}" بنجاح.`;
          newFb.className = "rw-feedback is-success";
        }
      });
    }
  }

  bindSubscriberRowActions() {
    const project = this.manager.getActiveProject();

    document.querySelectorAll(".btn-edit-sub").forEach((btn) => {
      btn.addEventListener("click", () => {
        const subId = btn.getAttribute("data-id");
        if (!subId) return;
        this.editingSubscriberId = subId;
        this.renderSubscribersTab();
        document.getElementById("subscriber-form-card")?.scrollIntoView({ behavior: "smooth" });
      });
    });

    document.querySelectorAll(".btn-del-sub").forEach((btn) => {
      btn.addEventListener("click", () => {
        const subId = btn.getAttribute("data-id");
        if (!subId) return;

        const currentData = this.manager.getProjectData(project.id);
        const targetSub = (currentData.subscribers || []).find((s) => s.id === subId);
        const subLabel = targetSub?.name || "هذا المشترك";

        if (!confirm(`هل أنت متأكد من حذف المشترك "${subLabel}" من هذا المشروع؟`)) {
          return;
        }

        const nextSubscribers = (currentData.subscribers || []).filter((s) => s.id !== subId);
        if (this.editingSubscriberId === subId) {
          this.editingSubscriberId = null;
        }

        this.manager.saveProjectData(project.id, {
          ...currentData,
          subscribers: nextSubscribers
        });

        this.renderAll();
        this.onDataChange("subscriberDeleted");
      });
    });
  }

  /* ================= 2. شاشة القراءات والفوترة ================= */
  renderReadingsTab() {
    const container = document.getElementById("tab-readings");
    if (!container) return;

    const activeProject = this.manager?.getActiveProject?.();
    if (!activeProject) {
      container.innerHTML = `<div class="card"><p class="rw-hint">لا يوجد مشروع نشط حالياً.</p></div>`;
      return;
    }

    const project = activeProject;
    const session = this.manager.getSession();
    const data = this.manager.getProjectData(project.id);
    const allSubscribers = data.subscribers || [];
    const subscribers = this.getVisibleSubscribers(allSubscribers, project, session);
    const visibleSubIds = new Set(subscribers.map((s) => s.id));
    const collectorCtx = this.getActiveCollectorContext(project, session);

    const allReadings = data.readings || [];
    const readings = collectorCtx.isCollectorRole
      ? allReadings.filter(
          (r) =>
            (r.subscriberId && visibleSubIds.has(r.subscriberId)) ||
            this.isVillageAllowedForCollector(r.village, collectorCtx)
        )
      : allReadings;

    const currency = project.profile?.currency || "ريال";
    const canEnter = this.manager.hasPermission("canEnterReadings", project, session);

    const firstSub = subscribers[0];
    const defaultPrev = firstSub ? Number(firstSub.prevReading || 0) : 100;
    const defaultCurr = defaultPrev + 15;

    container.innerHTML = `
      <div class="card">
        <h2>تسجيل قراءة عداد وفوترة</h2>
        <p class="muted">التعرفة الحالية: <strong>${Number(project.tariff?.pricePerCubicMeter ?? 200)} ${this.escapeHtml(currency)}/م³</strong>${
          project.tariff?.fixedSubscriptionEnabled
            ? ` + اشتراك ثابت <strong>${Number(project.tariff?.fixedSubscriptionAmount ?? 0)} ${this.escapeHtml(currency)}</strong>`
            : ""
        }</p>
        ${this.renderCollectorScopeBanner(collectorCtx)}

        ${
          subscribers.length > 0
            ? `<div class="rw-field">
                <label for="rd-subscriber">اختر المشترك</label>
                <select id="rd-subscriber">
                  ${subscribers
                    .map(
                      (s) =>
                        `<option value="${this.escapeHtml(s.id)}" data-prev="${Number(s.prevReading || 0)}">
                          ${this.escapeHtml(s.name)} — ${this.escapeHtml(s.meterNo || "بدون عداد")}${s.village ? ` (${this.escapeHtml(s.village)})` : ""}
                        </option>`
                    )
                    .join("")}
                </select>
              </div>`
            : `<p class="rw-hint">${
                collectorCtx.isCollectorRole
                  ? "لا يوجد مشتركون ضمن القرى المخصصة لهذا المحصل حالياً."
                  : "لا يوجد مشتركون مسجلون بعد؛ يمكنك تجربة الحاسبة السريعة أدناه أو إضافة مشترك من تبويب «المشتركون»."
              }</p>`
        }

        <div class="calc-grid">
          <div class="rw-field">
            <label for="calc-prev">القراءة السابقة</label>
            <input type="number" id="calc-prev" value="${defaultPrev}" min="0" />
          </div>
          <div class="rw-field">
            <label for="calc-curr">القراءة الحالية</label>
            <input type="number" id="calc-curr" value="${defaultCurr}" min="0" />
          </div>
        </div>

        <button type="button" id="btn-calc-test" class="rw-btn rw-btn-secondary">احسب الفاتورة</button>
        ${
          subscribers.length > 0 && canEnter
            ? `<button type="button" id="btn-save-reading" class="rw-btn rw-btn-primary">اعتماد وحفظ القراءة للمشترك</button>`
            : ""
        }

        <div id="calc-result" class="calc-result"></div>
        <div id="rd-feedback" class="rw-feedback hidden"></div>

        ${
          this.lastBillDoc
            ? `<div style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap;">
                <button type="button" id="btn-last-bill-pdf" class="rw-btn rw-btn-secondary">آخر فاتورة PDF</button>
                <button type="button" id="btn-last-bill-xl" class="rw-btn rw-btn-secondary">آخر فاتورة Excel</button>
              </div>`
            : ""
        }
      </div>

      <div class="card">
        <h3>${collectorCtx.isCollectorRole ? `آخر القراءات في نطاقك (${readings.length})` : `آخر القراءات المسجلة (${readings.length})`}</h3>
        ${
          readings.length === 0
            ? `<p class="muted">لا توجد قراءات مسجلة في هذا النطاق حالياً.</p>`
            : readings
                .slice()
                .reverse()
                .slice(0, 10)
                .map(
                  (r) => `
                    <div class="sub-item">
                      <div>
                        <strong>${this.escapeHtml(r.subscriberName || "مشترك")}</strong>
                        <div class="muted">${r.village ? `${this.escapeHtml(r.village)} — ` : ""}من ${r.prev} إلى ${r.curr} (الاستهلاك: ${r.consumption} م³)</div>
                      </div>
                      <div>
                        <strong>${Number(r.amount || 0)}</strong>
                        <span class="muted">${this.escapeHtml(currency)}</span>
                      </div>
                    </div>
                  `
                )
                .join("")
        }
      </div>
    `;

    this.bindReadingsEvents();
  }

  bindReadingsEvents() {
    const project = this.manager.getActiveProject();
    const session = this.manager.getSession();
    const collectorCtx = this.getActiveCollectorContext(project, session);
    const currency = project.profile?.currency || "ريال";
    const projectTitle = project.profile?.title || project.name || "نظام المياه";

    const subSelect = document.getElementById("rd-subscriber");
    const prevInput = document.getElementById("calc-prev");
    const currInput = document.getElementById("calc-curr");
    const calcBtn = document.getElementById("btn-calc-test");
    const saveBtn = document.getElementById("btn-save-reading");
    const resultEl = document.getElementById("calc-result");

    document.getElementById("btn-last-bill-pdf")?.addEventListener("click", () => {
      this.exportBillPdf(this.lastBillDoc);
    });

    document.getElementById("btn-last-bill-xl")?.addEventListener("click", () => {
      this.exportBillExcel(this.lastBillDoc);
    });

    const runCalc = () => {
      if (!prevInput || !currInput || !resultEl) return null;
      const prev = Number(prevInput.value ?? 0);
      const curr = Number(currInput.value ?? 0);
      const currentProj = this.manager.getActiveProject();
      const currCurrency = currentProj.profile?.currency || "ريال";

      if (curr < prev) {
        resultEl.innerHTML = `<span style="color:#991b1b;">القراءة الحالية أقل من القراءة السابقة.</span>`;
        return null;
      }

      const bill = this.manager.calculateBill(prev, curr, currentProj);
      resultEl.innerHTML = `
        <div><strong>الاستهلاك:</strong> ${bill.consumption} م³</div>
        <div><strong>قيمة الاستهلاك:</strong> ${bill.meterAmount} ${this.escapeHtml(currCurrency)}</div>
        <div><strong>الاشتراك الثابت:</strong> ${bill.fixedAmount} ${this.escapeHtml(currCurrency)}</div>
        <div><strong>الإجمالي المستحق:</strong> <strong>${bill.totalAmount} ${this.escapeHtml(currCurrency)}</strong></div>
      `;
      return { prev, curr, bill };
    };

    if (subSelect && prevInput && currInput) {
      subSelect.addEventListener("change", () => {
        const selectedOpt = subSelect.options[subSelect.selectedIndex];
        const pVal = Number(selectedOpt?.getAttribute("data-prev") || 0);
        prevInput.value = pVal;
        currInput.value = pVal + 10;
        runCalc();
      });
    }

    if (calcBtn) {
      calcBtn.addEventListener("click", runCalc);
    }

    if (saveBtn) {
      saveBtn.addEventListener("click", () => {
        const calcRes = runCalc();
        if (!calcRes || !subSelect) return;

        const subId = subSelect.value;
        const currentData = this.manager.getProjectData(project.id);
        const subs = [...(currentData.subscribers || [])];
        const subIdx = subs.findIndex((s) => s.id === subId);
        if (subIdx === -1) return;

        const subObj = subs[subIdx];
        if (collectorCtx.isCollectorRole && !this.isVillageAllowedForCollector(subObj.village, collectorCtx)) {
          alert("هذا المشترك خارج نطاق القرى المخصصة لك.");
          return;
        }

        const addedAmount = Number(calcRes.bill.totalAmount || 0);
        const nextBalance = Number(subObj.balance || 0) + addedAmount;

        subs[subIdx] = {
          ...subObj,
          prevReading: calcRes.curr,
          balance: nextBalance
        };

        const nextReadings = [
          ...(currentData.readings || []),
          {
            id: this.genId("rd"),
            subscriberId: subObj.id,
            subscriberName: subObj.name,
            village: subObj.village || "",
            prev: calcRes.prev,
            curr: calcRes.curr,
            consumption: calcRes.bill.consumption,
            amount: addedAmount,
            collectorId: collectorCtx.collectorId,
            createdBy: collectorCtx.isCollectorRole ? collectorCtx.collectorName : (session?.userName || ""),
            createdAt: new Date().toISOString()
          }
        ];

        this.manager.saveProjectData(project.id, {
          ...currentData,
          subscribers: subs,
          readings: nextReadings
        });

        const dateStr = new Date().toLocaleDateString("ar-YE");
        const shareText = [
          `إشعار فاتورة مياه - ${projectTitle}`,
          `المشترك: ${subObj.name}`,
          `العداد: ${subObj.meterNo || "-"}`,
          `القراءة: من ${calcRes.prev} إلى ${calcRes.curr} (${calcRes.bill.consumption} م³)`,
          `قيمة الفاتورة: ${addedAmount} ${currency}`,
          `إجمالي الرصيد المستحق: ${nextBalance} ${currency}`
        ].join("\n");

        this.lastShareText = shareText;
        this.lastBillDoc = {
          projectTitle,
          dateStr,
          subscriberName: subObj.name,
          meterNo: subObj.meterNo || "-",
          prev: calcRes.prev,
          curr: calcRes.curr,
          consumption: calcRes.bill.consumption,
          amount: addedAmount,
          balanceAfter: nextBalance,
          currency,
          shareText
        };

        this.renderAll();
        this.onDataChange("readingSaved");

        const newFb = document.getElementById("rd-feedback");
        if (newFb) {
          newFb.innerHTML = `
            <div>تم حفظ قراءة "${this.escapeHtml(subObj.name)}" وإضافة ${addedAmount} ${this.escapeHtml(currency)} إلى رصيده.</div>
            <div style="margin-top:8px;display:flex;gap:8px;flex-wrap:wrap;">
              <button type="button" id="btn-pdf-bill-now" class="rw-btn rw-btn-primary">فاتورة PDF</button>
              <button type="button" id="btn-xl-bill-now" class="rw-btn rw-btn-secondary">فاتورة Excel</button>
              <button type="button" id="btn-share-bill-now" class="rw-btn rw-btn-secondary">مشاركة الفاتورة</button>
              <button type="button" id="btn-copy-share" class="rw-btn rw-btn-secondary">نسخ النص</button>
            </div>
          `;
          newFb.className = "rw-feedback is-success";
          document.getElementById("btn-pdf-bill-now")?.addEventListener("click", () => {
            this.exportBillPdf(this.lastBillDoc);
          });
          document.getElementById("btn-xl-bill-now")?.addEventListener("click", () => {
            this.exportBillExcel(this.lastBillDoc);
          });
          document.getElementById("btn-share-bill-now")?.addEventListener("click", async () => {
            await this.shareTextSmart(this.lastShareText);
          });
          document.getElementById("btn-copy-share")?.addEventListener("click", async () => {
            const copied = await this.copyText(this.lastShareText);
            if (copied) alert("تم نسخ نص الفاتورة.");
          });
        }
      });
    }

    runCalc();
  }
  /* ================= 3. شاشة التحصيل والتوريدات والمصروفات والصندوق ================= */
  renderCollectionsTab() {
    const container = document.getElementById("tab-collections");
    if (!container) return;

    const project = this.manager.getActiveProject();
    const session = this.manager.getSession();
    const data = this.manager.getProjectData(project.id);
    const subscribers = this.getVisibleSubscribers(data.subscribers || [], project, session);
    const collectorCtx = this.getActiveCollectorContext(project, session);
    const collections = data.collections || [];
    const deposits = data.deposits || [];
    const expenses = data.expenses || [];
    const currency = project.profile?.currency || "ريال";

    const canCollect = this.manager.hasPermission("canCollectPayments", project, session);
    const canApprove = this.manager.hasPermission("canApproveDeposits", project, session);
    const canExpense = !collectorCtx.isCollectorRole && this.manager.hasPermission("canManageExpenses", project, session);

    const matchesCollector = (item) =>
      (collectorCtx.collectorId && item.collectorId === collectorCtx.collectorId) ||
      (collectorCtx.collectorName && item.collectorName === collectorCtx.collectorName);

    const visibleDeposits = collectorCtx.isCollectorRole
      ? deposits.filter(matchesCollector)
      : deposits;

    const totalCollected = collectorCtx.isCollectorRole
      ? collections.filter(matchesCollector).reduce((sum, c) => sum + Number(c.amount || 0), 0)
      : collections.reduce((sum, c) => sum + Number(c.amount || 0), 0);

    const totalApprovedDeposits = visibleDeposits
      .filter((d) => d.status === "approved")
      .reduce((sum, d) => sum + Number(d.amount || 0), 0);

    const totalExpenses = expenses.reduce((sum, e) => sum + Number(e.amount || 0), 0);
    const cashBoxNet = totalApprovedDeposits - totalExpenses;

    const myRemaining = Math.max(0, totalCollected - totalApprovedDeposits);

    const collectorReportHtml = collectorCtx.isCollectorRole
      ? `<div class="rw-subbox" style="margin-top:10px;">
          <div><strong>تقرير المحصل الخاص (${this.escapeHtml(collectorCtx.collectorName)}):</strong></div>
          <div class="muted" style="margin-top:4px;line-height:1.7;">
            إجمالي تحصيلك: <strong>${totalCollected} ${this.escapeHtml(currency)}</strong> —
            توريداتك المعتمدة: <strong>${totalApprovedDeposits} ${this.escapeHtml(currency)}</strong> —
            متبقي في عهدتك: <strong>${myRemaining} ${this.escapeHtml(currency)}</strong>
          </div>
        </div>`
      : "";

    const summaryCardsHtml = collectorCtx.isCollectorRole
      ? `<div class="quick-stats">
          <div class="stat-box">
            <span>تحصيل المحصل</span>
            <strong>${totalCollected} ${this.escapeHtml(currency)}</strong>
          </div>
          <div class="stat-box">
            <span>التوريدات المعتمدة</span>
            <strong>${totalApprovedDeposits} ${this.escapeHtml(currency)}</strong>
          </div>
          <div class="stat-box">
            <span>متبقي العهدة</span>
            <strong>${myRemaining} ${this.escapeHtml(currency)}</strong>
          </div>
        </div>`
      : `<div class="quick-stats">
          <div class="stat-box">
            <span>إجمالي التحصيل</span>
            <strong>${totalCollected} ${this.escapeHtml(currency)}</strong>
          </div>
          <div class="stat-box">
            <span>التوريدات المعتمدة</span>
            <strong>${totalApprovedDeposits} ${this.escapeHtml(currency)}</strong>
          </div>
          <div class="stat-box">
            <span>صافي الصندوق</span>
            <strong>${cashBoxNet} ${this.escapeHtml(currency)}</strong>
          </div>
        </div>
        <p class="muted" style="margin-top:8px;">
          إجمالي المصروفات المخصومة من الصندوق: <strong>${totalExpenses} ${this.escapeHtml(currency)}</strong>
        </p>`;

    const expensesSectionHtml = collectorCtx.isCollectorRole
      ? ""
      : `<div class="card">
          <h3>المصروفات (${expenses.length})</h3>
          ${
            canExpense
              ? `<div class="rw-row-2">
                  <div class="rw-field">
                    <label for="exp-title">بيان المصروف</label>
                    <input type="text" id="exp-title" placeholder="مثال: ديزل / صيانة" />
                  </div>
                  <div class="rw-field">
                    <label for="exp-amount">المبلغ (${this.escapeHtml(currency)})</label>
                    <input type="number" id="exp-amount" min="1" placeholder="0" />
                  </div>
                </div>
                <button type="button" id="btn-add-expense" class="rw-btn rw-btn-secondary">+ تسجيل مصروف</button>
                <div id="exp-feedback" class="rw-feedback hidden"></div>`
              : `<p class="rw-hint">إدارة المصروفات متاحة للصلاحيات المخوّلة فقط.</p>`
          }
          ${
            expenses.length === 0
              ? `<p class="muted" style="margin-top:10px;">لا توجد مصروفات مسجلة في هذا المشروع.</p>`
              : expenses
                  .slice()
                  .reverse()
                  .map(
                    (e) => `
                      <div class="sub-item">
                        <div>
                          <strong>${this.escapeHtml(e.title || "مصروف")}</strong>
                          <div class="muted">${this.escapeHtml(e.createdBy || "")}</div>
                        </div>
                        <div style="text-align:left;">
                          <strong>${Number(e.amount || 0)} ${this.escapeHtml(currency)}</strong>
                          ${
                            canExpense
                              ? `<div><button type="button" class="rw-btn rw-btn-danger btn-del-exp" data-id="${this.escapeHtml(e.id)}" style="padding:4px 8px;font-size:0.75rem;">حذف</button></div>`
                              : ""
                          }
                        </div>
                      </div>
                    `
                  )
                  .join("")
          }
        </div>`;

    container.innerHTML = `
      <div class="card">
        <h2>${collectorCtx.isCollectorRole ? "تقرير التحصيل والعهدة" : "ملخص الصندوق والتحصيل"}</h2>
        ${summaryCardsHtml}
        ${collectorReportHtml}
        ${
          this.lastShareText || this.lastReceiptDoc
            ? `<div style="margin-top:8px;display:flex;gap:8px;flex-wrap:wrap;">
                ${
                  this.lastReceiptDoc
                    ? `<button type="button" id="btn-last-rec-pdf" class="rw-btn rw-btn-secondary">آخر سند PDF</button>
                       <button type="button" id="btn-last-rec-xl" class="rw-btn rw-btn-secondary">آخر سند Excel</button>`
                    : ""
                }
                ${
                  this.lastShareText
                    ? `<button type="button" id="btn-share-last-col" class="rw-btn rw-btn-secondary">مشاركة آخر إيصال/فاتورة</button>
                       <button type="button" id="btn-copy-last" class="rw-btn rw-btn-secondary">نسخ آخر نص</button>`
                    : ""
                }
              </div>`
            : ""
        }
      </div>

      ${
        canCollect && subscribers.length > 0
          ? `<div class="card">
              <h3>تسجيل سند تحصيل</h3>
              ${this.renderCollectorScopeBanner(collectorCtx)}
              <div class="rw-field">
                <label for="col-sub">المشترك</label>
                <select id="col-sub">
                  ${subscribers
                    .map(
                      (s) =>
                        `<option value="${this.escapeHtml(s.id)}">
                          ${this.escapeHtml(s.name)}${s.village ? ` (${this.escapeHtml(s.village)})` : ""} — رصيده: ${Number(s.balance || 0)} ${this.escapeHtml(currency)}
                        </option>`
                    )
                    .join("")}
                </select>
              </div>
              <div class="rw-field">
                <label for="col-amount">المبلغ المحصّل (${this.escapeHtml(currency)})</label>
                <input type="number" id="col-amount" min="1" placeholder="أدخل المبلغ" />
              </div>
              <button type="button" id="btn-save-collection" class="rw-btn rw-btn-primary">إصدار سند التحصيل</button>
              <div id="col-feedback" class="rw-feedback hidden"></div>
            </div>`
          : `<div class="card"><p class="rw-hint">${
              subscribers.length === 0
                ? (collectorCtx.isCollectorRole
                    ? "لا يوجد مشتركون ضمن قرى المحصل المعتمد حالياً."
                    : "أضف مشتركاً أولاً لتسجيل سندات التحصيل.")
                : "تسجيل سندات التحصيل غير متاح للدور الحالي."
            }</p></div>`
      }

      <div class="card">
        <h3>${collectorCtx.isCollectorRole ? `توريداتي (${visibleDeposits.length})` : `توريدات المحصلين (${visibleDeposits.length})`}</h3>
        ${
          canCollect
            ? `<div class="rw-row-2" style="margin-bottom:10px;">
                <input type="number" id="dep-amount" min="1" placeholder="مبلغ التوريد" />
                <button type="button" id="btn-add-deposit" class="rw-btn rw-btn-secondary" style="margin-top:0;">رفع توريد</button>
              </div>`
            : ""
        }
        ${
          visibleDeposits.length === 0
            ? `<p class="muted">لا توجد توريدات مسجلة بعد.</p>`
            : visibleDeposits
                .slice()
                .reverse()
                .map(
                  (d) => `
                    <div class="sub-item">
                      <div>
                        <strong>${this.escapeHtml(d.collectorName || "محصل")}</strong>
                        <div class="muted">الحالة: ${d.status === "approved" ? "معتمد" : "بانتظار الاعتماد"}</div>
                      </div>
                      <div style="text-align:left;">
                        <strong>${Number(d.amount || 0)} ${this.escapeHtml(currency)}</strong>
                        ${
                          d.status !== "approved" && canApprove
                            ? `<div><button type="button" class="rw-btn rw-btn-primary btn-approve-dep" data-id="${this.escapeHtml(d.id)}" style="padding:5px 10px;font-size:0.78rem;">اعتماد</button></div>`
                            : ""
                        }
                      </div>
                    </div>
                  `
                )
                .join("")
        }
      </div>

      ${expensesSectionHtml}
    `;

    this.bindCollectionsEvents();
  }

  bindCollectionsEvents() {
    const project = this.manager.getActiveProject();
    const session = this.manager.getSession();
    const collectorCtx = this.getActiveCollectorContext(project, session);
    const currency = project.profile?.currency || "ريال";
    const projectTitle = project.profile?.title || project.name || "نظام المياه";

    document.getElementById("btn-last-rec-pdf")?.addEventListener("click", () => {
      this.exportReceiptPdf(this.lastReceiptDoc);
    });

    document.getElementById("btn-last-rec-xl")?.addEventListener("click", () => {
      this.exportReceiptExcel(this.lastReceiptDoc);
    });

    const shareLastBtn = document.getElementById("btn-share-last-col");
    if (shareLastBtn && this.lastShareText) {
      shareLastBtn.addEventListener("click", async () => {
        await this.shareTextSmart(this.lastShareText);
      });
    }

    const copyLastBtn = document.getElementById("btn-copy-last");
    if (copyLastBtn && this.lastShareText) {
      copyLastBtn.addEventListener("click", async () => {
        const copied = await this.copyText(this.lastShareText);
        if (copied) alert("تم نسخ النص.");
      });
    }

    const saveColBtn = document.getElementById("btn-save-collection");
    if (saveColBtn) {
      saveColBtn.addEventListener("click", () => {
        const subId = document.getElementById("col-sub")?.value;
        const amount = Number(document.getElementById("col-amount")?.value ?? 0);
        const fb = document.getElementById("col-feedback");

        if (!subId || amount <= 0) {
          if (fb) {
            fb.textContent = "يرجى اختيار المشترك وإدخال مبلغ صحيح.";
            fb.className = "rw-feedback is-error";
          }
          return;
        }

        const currentData = this.manager.getProjectData(project.id);
        const subs = [...(currentData.subscribers || [])];
        const idx = subs.findIndex((s) => s.id === subId);
        if (idx === -1) return;

        const subObj = subs[idx];
        if (collectorCtx.isCollectorRole && !this.isVillageAllowedForCollector(subObj.village, collectorCtx)) {
          alert("هذا المشترك خارج نطاق القرى المخصصة لك.");
          return;
        }

        const remainingBalance = Math.max(0, Number(subObj.balance || 0) - amount);
        subs[idx] = {
          ...subObj,
          balance: remainingBalance
        };

        const collectorName = collectorCtx.isCollectorRole
          ? collectorCtx.collectorName
          : (session?.userName || "محصل");

        const nextCollections = [
          ...(currentData.collections || []),
          {
            id: this.genId("col"),
            subscriberId: subObj.id,
            subscriberName: subObj.name,
            village: subObj.village || "",
            collectorId: collectorCtx.collectorId,
            collectorName,
            amount,
            createdAt: new Date().toISOString()
          }
        ];

        this.manager.saveProjectData(project.id, {
          ...currentData,
          subscribers: subs,
          collections: nextCollections
        });

        const dateStr = new Date().toLocaleDateString("ar-YE");
        const shareText = [
          `سند تحصيل مياه - ${projectTitle}`,
          `المشترك: ${subObj.name}`,
          `المبلغ المحصّل: ${amount} ${currency}`,
          `الرصيد المتبقي: ${remainingBalance} ${currency}`,
          `بواسطة: ${collectorName}`
        ].join("\n");

        this.lastShareText = shareText;
        this.lastReceiptDoc = {
          projectTitle,
          dateStr,
          subscriberName: subObj.name,
          amount,
          remainingBalance,
          collectorName,
          currency,
          shareText
        };

        this.renderAll();
        this.onDataChange("collectionSaved");

        const newFb = document.getElementById("col-feedback");
        if (newFb) {
          newFb.innerHTML = `
            <div>تم تسجيل سند تحصيل بمبلغ ${amount} ${this.escapeHtml(currency)} للمشترك "${this.escapeHtml(subObj.name)}".</div>
            <div style="margin-top:8px;display:flex;gap:8px;flex-wrap:wrap;">
              <button type="button" id="btn-pdf-receipt-now" class="rw-btn rw-btn-primary">سند PDF</button>
              <button type="button" id="btn-xl-receipt-now" class="rw-btn rw-btn-secondary">سند Excel</button>
              <button type="button" id="btn-share-receipt-now" class="rw-btn rw-btn-secondary">مشاركة السند</button>
              <button type="button" id="btn-copy-receipt" class="rw-btn rw-btn-secondary">نسخ السند</button>
            </div>
          `;
          newFb.className = "rw-feedback is-success";
          document.getElementById("btn-pdf-receipt-now")?.addEventListener("click", () => {
            this.exportReceiptPdf(this.lastReceiptDoc);
          });
          document.getElementById("btn-xl-receipt-now")?.addEventListener("click", () => {
            this.exportReceiptExcel(this.lastReceiptDoc);
          });
          document.getElementById("btn-share-receipt-now")?.addEventListener("click", async () => {
            await this.shareTextSmart(this.lastShareText);
          });
          document.getElementById("btn-copy-receipt")?.addEventListener("click", async () => {
            const copied = await this.copyText(this.lastShareText);
            if (copied) alert("تم نسخ سند التحصيل.");
          });
        }
      });
    }

    const addDepBtn = document.getElementById("btn-add-deposit");
    if (addDepBtn) {
      addDepBtn.addEventListener("click", () => {
        const amount = Number(document.getElementById("dep-amount")?.value ?? 0);
        if (amount <= 0) return;

        const currentData = this.manager.getProjectData(project.id);
        const nextDeposits = [
          ...(currentData.deposits || []),
          {
            id: this.genId("dep"),
            collectorId: collectorCtx.collectorId,
            collectorName: collectorCtx.isCollectorRole
              ? collectorCtx.collectorName
              : (session?.userName || "محصل"),
            amount,
            status: "pending",
            createdAt: new Date().toISOString()
          }
        ];

        this.manager.saveProjectData(project.id, {
          ...currentData,
          deposits: nextDeposits
        });

        this.renderAll();
        this.onDataChange("depositAdded");
      });
    }

    document.querySelectorAll(".btn-approve-dep").forEach((btn) => {
      btn.addEventListener("click", () => {
        const depId = btn.getAttribute("data-id");
        const currentData = this.manager.getProjectData(project.id);
        const nextDeposits = (currentData.deposits || []).map((d) =>
          d.id === depId ? { ...d, status: "approved", approvedAt: new Date().toISOString() } : d
        );

        this.manager.saveProjectData(project.id, {
          ...currentData,
          deposits: nextDeposits
        });

        this.renderAll();
        this.onDataChange("depositApproved");
      });
    });

    const addExpBtn = document.getElementById("btn-add-expense");
    if (addExpBtn) {
      addExpBtn.addEventListener("click", () => {
        if (collectorCtx.isCollectorRole) return;
        const title = (document.getElementById("exp-title")?.value || "").trim();
        const amount = Number(document.getElementById("exp-amount")?.value ?? 0);
        const fb = document.getElementById("exp-feedback");

        if (!title || amount <= 0) {
          if (fb) {
            fb.textContent = "يرجى إدخال بيان المصروف ومبلغ صحيح.";
            fb.className = "rw-feedback is-error";
          }
          return;
        }

        const currentData = this.manager.getProjectData(project.id);
        const nextExpenses = [
          ...(currentData.expenses || []),
          {
            id: this.genId("exp"),
            title,
            amount,
            createdBy: session?.userName || "",
            createdAt: new Date().toISOString()
          }
        ];

        this.manager.saveProjectData(project.id, {
          ...currentData,
          expenses: nextExpenses
        });

        this.renderAll();
        this.onDataChange("expenseAdded");

        const newFb = document.getElementById("exp-feedback");
        if (newFb) {
          newFb.textContent = `تم تسجيل المصروف "${title}" بمبلغ ${amount} ${currency}.`;
          newFb.className = "rw-feedback is-success";
        }
      });
    }

    document.querySelectorAll(".btn-del-exp").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (collectorCtx.isCollectorRole) return;
        const expId = btn.getAttribute("data-id");
        const currentData = this.manager.getProjectData(project.id);
        const nextExpenses = (currentData.expenses || []).filter((e) => e.id !== expId);

        this.manager.saveProjectData(project.id, {
          ...currentData,
          expenses: nextExpenses
        });

        this.renderAll();
        this.onDataChange("expenseDeleted");
      });
    });
  }
}

window.OperationsUI = OperationsUI;
