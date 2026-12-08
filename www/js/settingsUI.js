
/**
 * واجهة التحكم بالإعدادات، تبديل المشاريع، التعرفة، الصلاحيات، وإدارة المحصلين والقرى
 */

class SettingsUI {
  constructor(manager, options = {}) {
    this.manager = manager;
    this.containerId = options.containerId || "settings-panel";
    this.onUpdate = typeof options.onUpdate === "function" ? options.onUpdate : () => {};
    this.editingCollectorId = null;
  }

  getContainer() {
    return document.getElementById(this.containerId);
  }

  render() {  
      const container = this.getContainer();
      if (!container) {
        console.error(`لم يتم العثور على حاوية الإعدادات: #${this.containerId}`);
        return;
      }

      if (
        !this.manager ||
        typeof this.manager.getActiveProject !== "function" ||
        typeof this.manager.getProjects !== "function" ||
        typeof this.manager.getSession !== "function"
      ) {
        container.innerHTML =
          '<div class="rw-settings-error" role="alert">' +
          "تعذر تحميل بيانات الإعدادات. أعد تحميل الصفحة بعد التأكد من تحميل مدير المشروع." +
          "</div>";
        return;
      }

      const project = this.manager.getActiveProject();
  
    const projects = this.manager.getProjects();
  const session = this.manager.getSession();

    const canManageSettings = this.manager.hasPermission("canManageSettings", project, session);
    const canSwitchProject = this.manager.hasPermission("canSwitchProject", project, session);
    const isLockedCollector = Boolean(session?.isLockedCollector || session?.roleId === "collector");

    if (!project) {
      container.innerHTML = `<div class="rw-card">لا يوجد مشروع نشط حالياً.</div>`;
      return;
    }

    const rolesList = Object.values(project.roles || {});
    const activeRoleObj = project.roles?.[session?.roleId] || rolesList[0];
    const villages = (project.profile?.villages || [])
      .flatMap((v) => String(v).split(/[،,/]/))
      .map((v) => v.trim())
      .filter(Boolean);
    const villagesText = villages.join("، ");
    const collectors = project.collectors || [];
    const activeCollector = this.manager.getActiveCollector(project, session);
    const editingCollector = this.editingCollectorId
      ? collectors.find((c) => c.id === this.editingCollectorId) || null
      : null;

    container.innerHTML = `
      <div class="rw-settings-wrapper" dir="rtl">
        ${
          project.isDemo
            ? `<div class="rw-demo-banner">
                <strong>الوضع التجريبي (Demo):</strong> يمكنك اختبار النظام وتعديل الإعدادات والصلاحيات بحرية، أو إعادة ضبط بيانات التجربة في أي وقت.
              </div>`
            : ""
        }

        <!-- 1. إدارة والتبديل بين المشاريع -->
        <section class="rw-card">
          <h3>المشاريع والتبديل</h3>
          <div class="rw-field">
            <label for="rw-project-select">المشروع النشط حالياً</label>
            <select id="rw-project-select" ${canSwitchProject ? "" : "disabled"}>
              ${projects
                .map(
                  (p) =>
                    `<option value="${p.id}" ${p.id === project.id ? "selected" : ""}>
                      ${this.escapeAttr(p.profile?.title || p.name)}${p.isDemo ? " (تجريبي)" : ""}
                    </option>`
                )
                .join("")}
            </select>
          </div>

          ${
            canManageSettings
              ? `<div class="rw-subbox">
                  <h4>إضافة مشروع جديد</h4>
                  <div class="rw-field">
                    <label for="rw-new-proj-name">اسم المشروع الجديد</label>
                    <input type="text" id="rw-new-proj-name" placeholder="مثال: مشروع مياه قرية ..." />
                  </div>
                  <div class="rw-field">
                    <label for="rw-new-proj-villages">القرى / المناطق (مفصولة بفاصلة)</label>
                    <input type="text" id="rw-new-proj-villages" placeholder="قرية أ، قرية ب" />
                  </div>
                  <div class="rw-row-2">
                    <div class="rw-field">
                      <label for="rw-new-proj-rate">سعر المتر المكعب</label>
                      <input type="number" id="rw-new-proj-rate" value="200" min="0" />
                    </div>
                    <div class="rw-field">
                      <label for="rw-new-proj-fixed">الاشتراك الثابت</label>
                      <input type="number" id="rw-new-proj-fixed" value="0" min="0" />
                    </div>
                  </div>
                  <label class="rw-check">
                    <input type="checkbox" id="rw-new-proj-fixed-enabled" />
                    <span>تفعيل الاشتراك الثابت</span>
                  </label>
                  <button type="button" id="rw-btn-create-project" class="rw-btn rw-btn-primary">+ إنشاء المشروع</button>
                </div>`
              : ""
          }

          ${
            project.isDemo
              ? `<div class="rw-subbox rw-demo-actions">
                  <h4>إعادة ضبط النسخة التجريبية</h4>
                  <div class="rw-row-2">
                    <button type="button" id="rw-btn-reset-demo-sample" class="rw-btn rw-btn-warning">إعادة ضبط ببيانات جاهزة</button>
                    <button type="button" id="rw-btn-reset-demo-empty" class="rw-btn rw-btn-secondary">إعادة ضبط فارغة</button>
                  </div>
                </div>`
              : ""
          }
        </section>

        <!-- 2. بيانات المشروع والتعرفة -->
        <section class="rw-card">
          <h3>بيانات المشروع والتعرفة</h3>
          <div class="rw-field">
            <label for="rw-proj-title">اسم المشروع</label>
            <input type="text" id="rw-proj-title" value="${this.escapeAttr(project.profile?.title || project.name)}" ${canManageSettings ? "" : "disabled"} />
          </div>
          <div class="rw-row-2">
            <div class="rw-field">
              <label for="rw-proj-currency">العملة</label>
              <input type="text" id="rw-proj-currency" value="${this.escapeAttr(project.profile?.currency || "ريال")}" ${canManageSettings ? "" : "disabled"} />
            </div>
            <div class="rw-field">
              <label for="rw-proj-phone">رقم التواصل / الإدارة</label>
              <input type="text" id="rw-proj-phone" value="${this.escapeAttr(project.profile?.phone || "")}" ${canManageSettings ? "" : "disabled"} />
            </div>
          </div>
          <div class="rw-field">
            <label for="rw-proj-villages">القرى المخدومة (مفصولة بفاصلة)</label>
            <input type="text"  id="rw-proj-villages" value="${this.escapeAttr(villagesText)}" ${canManageSettings ? "" : "disabled"} />
          </div>

          ${
            canManageSettings
              ? `<div class="rw-field">
                  <label for="rw-proj-admin-pass">كلمة مرور المدير للمشروع</label>
                  <input type="password" id="rw-proj-admin-pass" dir="ltr" value="${this.escapeAttr(project.profile?.adminPassword || project.adminPassword || "admin123")}" placeholder="admin123" />
                </div>`
              : ""
          }

          <hr class="rw-divider" />

          <div class="rw-row-2">
            <div class="rw-field">
              <label for="rw-tariff-rate">سعر المتر المكعب</label>
              <input type="number" id="rw-tariff-rate" value="${Number(project.tariff?.pricePerCubicMeter ?? 200)}" min="0" ${canManageSettings ? "" : "disabled"} />
            </div>
            <div class="rw-field">
              <label for="rw-tariff-fixed-amount">مبلغ الاشتراك الثابت</label>
              <input type="number" id="rw-tariff-fixed-amount" value="${Number(project.tariff?.fixedSubscriptionAmount ?? 0)}" min="0" ${canManageSettings ? "" : "disabled"} />
            </div>
          </div>
          <label class="rw-check">
            <input type="checkbox" id="rw-tariff-fixed-enabled" ${project.tariff?.fixedSubscriptionEnabled ? "checked" : ""} ${canManageSettings ? "" : "disabled"} />
            <span>تفعيل الاشتراك الثابت على الفواتير</span>
          </label>

          ${
            canManageSettings
              ? `<button type="button" id="rw-btn-save-settings" class="rw-btn rw-btn-primary">حفظ إعدادات المشروع والتعرفة</button>`
              : `<p class="rw-hint">تعديل إعدادات المشروع والتعرفة متاح لصلاحية المدير فقط.</p>`
          }
        </section>

        <!-- 3. إدارة المحصلين وتوزيع القرى -->
        <section class="rw-card" id="rw-collectors-section">
          <h3>المحصلون وتوزيع القرى</h3>

          ${
            session?.roleId === "collector" && !isLockedCollector && collectors.length > 0
              ? `<div class="rw-field">
                  <label for="rw-active-collector-select">المحصل النشط حالياً</label>
                  <select id="rw-active-collector-select">
                    ${collectors
                      .map(
                        (c) =>
                          `<option value="${this.escapeAttr(c.id)}" ${c.id === activeCollector?.id ? "selected" : ""}>
                            ${this.escapeAttr(c.name)}${c.villages?.length ? ` (${this.escapeAttr(c.villages.join("، "))})` : " (كل القرى)"}
                          </option>`
                      )
                      .join("")}
                  </select>
                </div>`
              : ""
          }

          <div id="rw-collectors-list">
            ${
              collectors.length === 0
                ? `<p class="muted">لا يوجد محصلون مضافون في هذا المشروع بعد.</p>`
                : collectors
                    .map((col) => {
                      const colVillages = (col.villages || []).length
                        ? col.villages.join("، ")
                        : "جميع قرى المشروع";
                      const colUser = col.username || col.user || "";
                      return `
                        <div class="sub-item">
                          <div>
                            <strong>${this.escapeAttr(col.name)}</strong>
                            ${col.phone ? `<span class="muted"> — <span dir="ltr">${this.escapeAttr(col.phone)}</span></span>` : ""}
                            ${canManageSettings && colUser ? `<div class="muted">اسم المستخدم: <span dir="ltr">${this.escapeAttr(colUser)}</span></div>` : ""}
                            <div class="muted">القرى المخصصة: <strong>${this.escapeAttr(colVillages)}</strong></div>
                          </div>
                          ${
                            canManageSettings
                              ? `<div style="display:flex;gap:6px;flex-wrap:wrap;">
                                  <button type="button" class="rw-btn rw-btn-secondary rw-btn-edit-collector" data-id="${this.escapeAttr(col.id)}" style="padding:4px 8px;font-size:0.76rem;margin-top:0;">تعديل</button>
                                  <button type="button" class="rw-btn rw-btn-danger rw-btn-del-collector" data-id="${this.escapeAttr(col.id)}" style="padding:4px 8px;font-size:0.76rem;margin-top:0;">حذف</button>
                                </div>`
                              : ""
                          }
                        </div>
                      `;
                    })
                    .join("")
            }
          </div>

          ${
            canManageSettings
              ? `<div class="rw-subbox" style="margin-top:12px;">
                  <h4>${editingCollector ? `تعديل بيانات المحصل: ${this.escapeAttr(editingCollector.name)}` : "إضافة محصل جديد"}</h4>
                  <div class="rw-row-2">
                    <div class="rw-field">
                      <label for="rw-col-name">اسم المحصل</label>
                      <input type="text" id="rw-col-name" value="${this.escapeAttr(editingCollector?.name || "")}" placeholder="مثال: محمد علي" />
                    </div>
                    <div class="rw-field">
                      <label for="rw-col-phone">رقم الهاتف (اختياري)</label>
                      <input type="tel" id="rw-col-phone" value="${this.escapeAttr(editingCollector?.phone || "")}" placeholder="77xxxxxxx" />
                    </div>
                  </div>
                  <div class="rw-row-2">
                    <div class="rw-field">
                      <label for="rw-col-username">اسم المستخدم للدخول</label>
                      <input type="text" id="rw-col-username" dir="ltr" value="${this.escapeAttr(editingCollector?.username || editingCollector?.user || "")}" placeholder="collector1" />
                    </div>
                    <div class="rw-field">
                      <label for="rw-col-password">كلمة المرور للدخول</label>
                      <input type="password" id="rw-col-password" dir="ltr" value="${this.escapeAttr(editingCollector?.password || editingCollector?.pass || "")}" placeholder="••••••" />
                    </div>
                  </div>
                  <div class="rw-field">
                    <label>القرى المخصصة لهذا المحصل</label>
                    ${
                      villages.length === 0
                        ? `<p class="muted">أضف قرى للمشروع أولاً في قسم «بيانات المشروع والتعرفة» لتخصيصها للمحصل.</p>`
                        : `<div class="rw-permissions-grid">
                            ${villages
                              .map((v) => {
                                const checked = (editingCollector?.villages || []).includes(v);
                                return `
                                  <label class="rw-check">
                                    <input type="checkbox" class="rw-col-village-chk" value="${this.escapeAttr(v)}" ${checked ? "checked" : ""} />
                                    <span>${this.escapeAttr(v)}</span>
                                  </label>
                                `;
                              })
                              .join("")}
                          </div>`
                    }
                  </div>
                  <div style="display:flex;gap:8px;flex-wrap:wrap;">
                    <button type="button" id="rw-btn-save-collector" class="rw-btn rw-btn-primary">
                      ${editingCollector ? "حفظ تعديلات المحصل" : "+ إضافة المحصل"}
                    </button>
                    ${
                      editingCollector
                        ? `<button type="button" id="rw-btn-cancel-collector" class="rw-btn rw-btn-secondary">إلغاء</button>`
                        : ""
                    }
                  </div>
                </div>`
              : ""
          }
        </section>

        <!-- 4. الأدوار والصلاحيات -->
        <section class="rw-card">
          <h3>الدور الحالي والصلاحيات</h3>
          <div class="rw-field">
            <label for="rw-role-switch">الدور النشط حالياً</label>
            <select id="rw-role-switch" ${isLockedCollector ? "disabled" : ""}>
              ${rolesList
                .map(
                  (r) =>
                    `<option value="${r.id}" ${r.id === session?.roleId ? "selected" : ""}>${r.label}</option>`
                )
                .join("")}
            </select>
            ${isLockedCollector ? `<p class="rw-hint">الدور مقفل على حساب المحصل الحالي؛ سجل خروجاً للدخول بحساب آخر.</p>` : ""}
          </div>

          <div class="rw-field">
            <label for="rw-role-edit-select">ضبط صلاحيات الدور</label>
            <select id="rw-role-edit-select" ${canManageSettings ? "" : "disabled"}>
              ${rolesList
                .map(
                  (r) =>
                    `<option value="${r.id}" ${r.id === activeRoleObj?.id ? "selected" : ""}>${r.label}</option>`
                )
                .join("")}
            </select>
          </div>

          <div id="rw-permissions-box" class="rw-permissions-grid">
            ${this.renderPermissionCheckboxes(project.roles?.[activeRoleObj?.id], canManageSettings)}
          </div>

          ${
            canManageSettings
              ? `<button type="button" id="rw-btn-save-permissions" class="rw-btn rw-btn-secondary">حفظ صلاحيات الدور</button>`
              : ""
          }

          <button type="button" id="rw-btn-logout-session" class="rw-btn rw-btn-danger" style="margin-top:12px;">
            تسجيل الخروج (فتح نافذة الدخول)
          </button>
        </section>
        <section class="rw-card rw-cloud-sync-card" id="rw-cloud-sync-section">
          <h3>المزامنة السحابية ودفتر الأستاذ</h3>
          <p id="rw-cloud-status" class="rw-muted">جاري التحقق من حالة المزامنة...</p>
          <div class="rw-form-row">
            <label for="rw-sb-url">Supabase URL</label>
            <input id="rw-sb-url" type="text" placeholder="https://xyzpgtorwxcqccnttvx.supabase.co" ${canManageSettings ? '' : 'disabled'}>

          </div>
          <div class="rw-form-row">
            <label for="rw-sb-key">Publishable Key</label>
            <input id="rw-sb-key" type="password" placeholder="sb_publishable_..." ${canManageSettings ? '' : 'disabled'}>

          </div>
          <div class="rw-form-row"><input id="rw-sb-autosync" type="checkbox" ${canManageSettings ? '' : 'disabled'}>

            <label>مزامنة تلقائية عند الحفظ
            </label>
          </div>
          <div class="rw-actions">
            <button type="button" id="rw-btn-save-cloud" class="rw-btn rw-btn-primary" ${canManageSettings ? '' : 'disabled'}>حفظ إعدادات السحابة</button>

            <button type="button" id="rw-btn-sync-now" class="rw-btn rw-btn-secondary" ${canManageSettings ? '' : 'disabled'}>مزامنة الآن</button>

          </div>
          <div id="rw-ledger-preview" class="rw-ledger-box"></div>
        </section>

        <div id="rw-settings-feedback" class="rw-feedback" aria-live="polite"></div>
      </div>
    `;

    this.bindEvents();

    document.getElementById("rw-btn-logout-session")?.addEventListener("click", () => {
      this.manager.logoutSession();
      this.onUpdate("loggedOut", null);
    });    const syncEngine = window.cloudSync || null;
    const activeProject = this.manager.getActiveProject ? this.manager.getActiveProject() : null;
    const urlInput = document.getElementById("rw-sb-url");
    const keyInput = document.getElementById("rw-sb-key");
    const autoSyncCheckbox = document.getElementById("rw-sb-autosync");
    const statusEl = document.getElementById("rw-cloud-status");
    const ledgerEl = document.getElementById("rw-ledger-preview");

    const refreshCloudView = (msg = "") => {
      if (syncEngine && typeof syncEngine.getConfig === "function") {
        const cfg = syncEngine.getConfig();
        if (urlInput) urlInput.value = cfg.supabaseUrl || "";
        if (keyInput) keyInput.value = cfg.supabaseAnonKey || "";
        if (autoSyncCheckbox) autoSyncCheckbox.checked = Boolean(cfg.autoSync);
      }
      const pData = activeProject && this.manager.getProjectData ? (this.manager.getProjectData(activeProject.id) || {}) : {};
      const pendingCount = Array.isArray(pData.syncQueue) ? pData.syncQueue.length : 0;
      const lastSync = pData.lastSyncAt ? new Date(pData.lastSyncAt).toLocaleString() : "لم تتم بعد";
      if (statusEl) {
        statusEl.textContent = `${msg ? msg + " | " : ""}العمليات المنتظرة: ${pendingCount} | آخر مزامنة: ${lastSync}`;
      }
      if (ledgerEl) {
        const ledger = Array.isArray(pData.ledger) ? pData.ledger.slice(-8).reverse() : [];
        ledgerEl.innerHTML = ledger.length
          ? `<h4>آخر قيود دفتر الأستاذ (${ledger.length})</h4><ul>` +
            ledger.map((item) => `<li>${item.entry_type || item.type || "قيد"} — ${item.amount ?? item.debit ?? item.credit ?? 0} (${item.created_at || item.date || ""})</li>`).join("") +
            `</ul>`
          : `<p class="rw-muted">لا توجد قيود مسجلة في دفتر الأستاذ بعد.</p>`;
      }
    };

    refreshCloudView();

    document.getElementById("rw-btn-save-cloud")?.addEventListener("click", () => {
      if (!syncEngine || typeof syncEngine.updateConfig !== "function") return;
      syncEngine.updateConfig({
        supabaseUrl: urlInput ? urlInput.value.trim() : "",
        supabaseAnonKey: keyInput ? keyInput.value.trim() : "",
        autoSync: autoSyncCheckbox ? Boolean(autoSyncCheckbox.checked) : true
      });
      refreshCloudView("تم حفظ إعدادات السحابة");
    });

    document.getElementById("rw-btn-sync-now")?.addEventListener("click", async () => {
      if (!syncEngine) return;
      refreshCloudView("جاري المزامنة...");
      if (typeof syncEngine.syncNow === "function") {
        await syncEngine.syncNow(activeProject ? activeProject.id : null);
      } else if (typeof syncEngine.flushQueue === "function") {
        await syncEngine.flushQueue();
      }
      this.onUpdate("synced", activeProject ? activeProject.id : null);
      refreshCloudView("اكتملت المزامنة");
    });

  }

  renderPermissionCheckboxes(roleObj, enabled) {
    const labels = {
      canManageSettings: "إدارة الإعدادات والتعرفة",
      canManageUsers: "إدارة المستخدمين والأدوار",
      canEnterReadings: "إدخال قراءات العدادات",
      canCollectPayments: "تسجيل سندات التحصيل",
      canApproveDeposits: "اعتماد التوريدات والصندوق",
      canManageExpenses: "إدارة المصروفات",
      canSwitchProject: "التبديل بين المشاريع",
      canExportBackup: "تصدير النسخ الاحتياطية"
    };

    const perms = roleObj?.permissions || {};
    return Object.keys(labels)
      .map(
        (key) => `
          <label class="rw-check">
            <input type="checkbox" class="rw-perm-checkbox" data-perm="${key}" ${perms[key] ? "checked" : ""} ${enabled ? "" : "disabled"} />
            <span>${labels[key]}</span>
          </label>
        `
      )
      .join("");
  }

  bindEvents() {
    const project = this.manager.getActiveProject();
    const session = this.manager.getSession();
    const canManageSettings = this.manager.hasPermission("canManageSettings", project, session);

    // تبديل المشروع
    const projectSelect = document.getElementById("rw-project-select");
    if (projectSelect) {
      projectSelect.addEventListener("change", (e) => {
        const res = this.manager.switchProject(e.target.value);
        if (!res.ok) {
          this.showFeedback(res.error, true);
          this.render();
          return;
        }
        this.editingCollectorId = null;
        this.render();
        this.onUpdate("projectSwitched", res.project);
      });
    }

    // إنشاء مشروع جديد
    const createBtn = document.getElementById("rw-btn-create-project");
    if (createBtn) {
      createBtn.addEventListener("click", () => {
        const name = (document.getElementById("rw-new-proj-name")?.value || "").trim();
        if (!name) {
          this.showFeedback("يرجى إدخال اسم المشروع الجديد أولاً.", true);
          return;
        }
        const villages = (document.getElementById("rw-new-proj-villages")?.value || "")
          .split(/[،,]/)
          .map((v) => v.trim())
          .filter(Boolean);
        const pricePerCubicMeter = Number(document.getElementById("rw-new-proj-rate")?.value ?? 200);
        const fixedSubscriptionEnabled = Boolean(document.getElementById("rw-new-proj-fixed-enabled")?.checked);
        const fixedSubscriptionAmount = Number(document.getElementById("rw-new-proj-fixed")?.value ?? 0);

        const created = this.manager.createProject({
          name,
          villages,
          pricePerCubicMeter,
          fixedSubscriptionEnabled,
          fixedSubscriptionAmount,
          isDemo: false
        });

        this.manager.switchProject(created.id);
        this.editingCollectorId = null;
        this.render();
        this.showFeedback(`تم إنشاء المشروع "${created.name}" وتفعيله.`);
        this.onUpdate("projectCreated", created);
      });
    }

    // إعادة ضبط النسخة التجريبية
    const resetSampleBtn = document.getElementById("rw-btn-reset-demo-sample");
    if (resetSampleBtn) {
      resetSampleBtn.addEventListener("click", () => {
        const demo = this.manager.resetDemoProject(true);
        this.editingCollectorId = null;
        this.render();
        this.showFeedback("تمت إعادة ضبط النسخة التجريبية ببيانات جاهزة.");
        this.onUpdate("demoReset", demo);
      });
    }

    const resetEmptyBtn = document.getElementById("rw-btn-reset-demo-empty");
    if (resetEmptyBtn) {
      resetEmptyBtn.addEventListener("click", () => {
        const demo = this.manager.resetDemoProject(false);
        this.editingCollectorId = null;
        this.render();
        this.showFeedback("تمت إعادة ضبط النسخة التجريبية بمساحة فارغة.");
        this.onUpdate("demoReset", demo);
      });
    }

    // حفظ إعدادات المشروع والتعرفة
    const saveSettingsBtn = document.getElementById("rw-btn-save-settings");
    if (saveSettingsBtn) {
      saveSettingsBtn.addEventListener("click", () => {
        const title = (document.getElementById("rw-proj-title")?.value || "").trim();
        const currency = (document.getElementById("rw-proj-currency")?.value || "ريال").trim();
        const phone = (document.getElementById("rw-proj-phone")?.value || "").trim();
        const villages = (document.getElementById("rw-proj-villages")?.value || "")
          .split(/[،,]/)
          .map((v) => v.trim())
          .filter(Boolean);
const adminPassInput = document.getElementById("rw-proj-admin-pass");
const typedAdminPass = (adminPassInput?.value || "").trim();
const adminPassword = typedAdminPass
  ? typedAdminPass
  : (project.profile?.adminPassword || project.adminPassword || "admin123");

        const pricePerCubicMeter = Number(document.getElementById("rw-tariff-rate")?.value ?? 200);
        const fixedSubscriptionEnabled = Boolean(document.getElementById("rw-tariff-fixed-enabled")?.checked);
        const fixedSubscriptionAmount = Number(document.getElementById("rw-tariff-fixed-amount")?.value ?? 0);

        const res = this.manager.updateProjectSettings(project.id, {
          profile: {
            title: title || project.name,
            currency,
            phone,
            villages,
            adminPassword
          },
          tariff: {
            pricePerCubicMeter,
            fixedSubscriptionEnabled,
            fixedSubscriptionAmount
          }
        });

        if (!res.ok) {
          this.showFeedback(res.error, true);
          return;
        }
        this.render();
        this.showFeedback("تم حفظ إعدادات المشروع والتعرفة بنجاح.");
        this.onUpdate("settingsSaved", res.project);
      });
    }

    // اختيار المحصل النشط حالياً
    const activeCollectorSelect = document.getElementById("rw-active-collector-select");
    if (activeCollectorSelect) {
      activeCollectorSelect.addEventListener("change", (e) => {
        const res = this.manager.switchActiveCollector(e.target.value);
        if (!res.ok) {
          this.showFeedback(res.error, true);
          return;
        }
        this.render();
        this.showFeedback(`تم تفعيل المحصل: ${res.collector.name}`);
        this.onUpdate("collectorSwitched", res.collector);
      });
    }

    // حفظ (إضافة أو تعديل) محصل
    const saveCollectorBtn = document.getElementById("rw-btn-save-collector");
    if (saveCollectorBtn) {
      saveCollectorBtn.addEventListener("click", () => {
        const name = (document.getElementById("rw-col-name")?.value || "").trim();
        const phone = (document.getElementById("rw-col-phone")?.value || "").trim();
        const username = (document.getElementById("rw-col-username")?.value || "").trim();
        const password = (document.getElementById("rw-col-password")?.value || "").trim();
        const selectedVillages = Array.from(document.querySelectorAll(".rw-col-village-chk:checked")).map(
          (chk) => chk.value
        );

        const currentEditing = this.editingCollectorId
          ? (project.collectors || []).find((c) => c.id === this.editingCollectorId)
          : null;

        const res = this.editingCollectorId
          ? this.manager.updateCollector(project.id, this.editingCollectorId, {
              name,
              phone,
              username,
              password: password || currentEditing?.password || currentEditing?.pass || "",
              villages: selectedVillages,
              active: true
            })
          : this.manager.addCollector(project.id, {
              name,
              phone,
              username,
              password,
              villages: selectedVillages
            });

        if (!res.ok) {
          this.showFeedback(res.error, true);
          return;
        }

        const wasEditing = Boolean(this.editingCollectorId);
        this.editingCollectorId = null;
        this.render();
        this.showFeedback(wasEditing ? "تم تحديث بيانات المحصل والقرى المخصصة له." : "تمت إضافة المحصل وربطه بالقرى بنجاح.");
        this.onUpdate("collectorSaved", res.project);
      });
    }

    const cancelCollectorBtn = document.getElementById("rw-btn-cancel-collector");
    if (cancelCollectorBtn) {
      cancelCollectorBtn.addEventListener("click", () => {
        this.editingCollectorId = null;
        this.render();
      });
    }

    document.querySelectorAll(".rw-btn-edit-collector").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-id");
        if (!id) return;
        this.editingCollectorId = id;
        this.render();
        document.getElementById("rw-collectors-section")?.scrollIntoView({ behavior: "smooth" });
      });
    });

    document.querySelectorAll(".rw-btn-del-collector").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-id");
        if (!id) return;
        const currentProj = this.manager.getActiveProject();
        const target = (currentProj.collectors || []).find((c) => c.id === id);
        if (!confirm(`هل تريد حذف المحصل "${target?.name || "محصل"}"؟`)) return;

        const res = this.manager.deleteCollector(currentProj.id, id);
        if (!res.ok) {
          this.showFeedback(res.error, true);
          return;
        }
        if (this.editingCollectorId === id) this.editingCollectorId = null;
        this.render();
        this.showFeedback("تم حذف المحصل.");
        this.onUpdate("collectorDeleted", res.project);
      });
    });

    // تبديل الدور الحالي
    const roleSwitch = document.getElementById("rw-role-switch");
    if (roleSwitch) {
      roleSwitch.addEventListener("change", (e) => {
        const res = this.manager.switchRole(e.target.value);
        if (!res.ok) {
          this.showFeedback(res.error, true);
          this.render();
          return;
        }
        this.render();
        this.showFeedback(`تم التبديل إلى دور: ${res.session.userName}`);
        this.onUpdate("roleSwitched", res.session);
      });
    }

    // تغيير الدور المعروض لتعديل صلاحياته
    const roleEditSelect = document.getElementById("rw-role-edit-select");
    if (roleEditSelect) {
      roleEditSelect.addEventListener("change", (e) => {
        const currentProj = this.manager.getActiveProject();
        const box = document.getElementById("rw-permissions-box");
        if (box) {
          box.innerHTML = this.renderPermissionCheckboxes(currentProj.roles?.[e.target.value], canManageSettings);
        }
      });
    }

    // حفظ صلاحيات الدور
    const savePermsBtn = document.getElementById("rw-btn-save-permissions");
    if (savePermsBtn) {
      savePermsBtn.addEventListener("click", () => {
        const targetRoleId = document.getElementById("rw-role-edit-select")?.value;
        const currentProj = this.manager.getActiveProject();
        if (!targetRoleId || !currentProj.roles?.[targetRoleId]) return;

        const updatedRoles = JSON.parse(JSON.stringify(currentProj.roles));
        document.querySelectorAll(".rw-perm-checkbox").forEach((chk) => {
          const key = chk.getAttribute("data-perm");
          if (key) {
            updatedRoles[targetRoleId].permissions[key] = Boolean(chk.checked);
          }
        });

        const res = this.manager.updateProjectSettings(currentProj.id, { roles: updatedRoles });
        if (!res.ok) {
          this.showFeedback(res.error, true);
          return;
        }
        this.render();
        this.showFeedback(`تم تحديث صلاحيات دور "${updatedRoles[targetRoleId].label}".`);
        this.onUpdate("permissionsSaved", res.project);
      });
    }
  }

  showFeedback(message, isError = false) {
    const el = document.getElementById("rw-settings-feedback");
    if (!el) return;
    el.textContent = message;
    el.className = `rw-feedback ${isError ? "is-error" : "is-success"}`;
  }

  escapeAttr(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/"/g, "&quot;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }
}

window.SettingsUI = SettingsUI;
