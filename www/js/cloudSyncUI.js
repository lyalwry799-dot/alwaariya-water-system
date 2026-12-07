/* Cloud sync controls are kept separate from business settings for clearer status and safe wiring. */
(function () {
  if (!window.SettingsUI || !window.SettingsUI.prototype) return;

  const originalRender = window.SettingsUI.prototype.render;
  window.SettingsUI.prototype.render = function (...args) {
    const result = originalRender.apply(this, args);
    this.renderCloudSyncControls();
    return result;
  };

  window.SettingsUI.prototype.renderCloudSyncControls = function (message = "") {
    const host = this.getContainer?.() || document.getElementById("settings-panel");
    if (!host) return;
    const legacy = host.querySelector("#rw-cloud-sync-section");
    if (legacy) legacy.classList.add("hidden");

    const project = this.manager?.getActiveProject?.();
    const session = this.manager?.getSession?.();
    const lockedCollector = Boolean(session?.roleId === "collector" || session?.isLockedCollector);
    if (!project || lockedCollector) return;

    let card = host.querySelector("#rw-cloud-sync-controls");
    if (!card) {
      card = document.createElement("section");
      card.id = "rw-cloud-sync-controls";
      card.className = "rw-card rw-cloud-sync-card";
      host.appendChild(card);
    }

    const engine = window.cloudSync;
    const config = engine?.getConfig?.() || {};
    const status = engine?.getStatus?.(project.id) || { state: "unconfigured", pendingCount: 0 };
    const projectUpdatedAt = project.updatedAt || null;
    const projectData = this.manager.getProjectData(project.id) || {};
    const lastSynced = projectData.lastSyncAt || status.syncedAt;
    const labels = {
      unconfigured: "غير مهيأ", ready: "جاهز للمزامنة", queued: "توجد تغييرات بانتظار المزامنة",
      syncing: "جارٍ رفع وتنزيل بيانات المشروع…", synced: "متزامن مع السحابة", offline: "غير متصل — محفوظ محلياً",
      partial: "اكتملت المزامنة جزئياً", error: "تعذرت المزامنة"
    };
    const statusText = message || labels[status.state] || status.state;
    const timeLabel = (value) => value ? new Date(value).toLocaleString("ar-YE") : "لم يحدث بعد";

    card.innerHTML = `
      <h3>مزامنة بيانات المشروع بين الأجهزة</h3>
      <p class="muted">تتم مزامنة المشتركين والقراءات والتحصيل والتوريدات والمصروفات وإعدادات المشروع. تبقى كلمات المرور محلية ولا تُرفع إلى السحابة.</p>
      <div class="cloud-sync-summary" aria-live="polite">
        <div><span class="cloud-status-dot cloud-state-${status.state}"></span><strong>${this.escapeAttr(statusText)}</strong></div>
        <div class="muted">آخر تعديل محلي: <strong>${this.escapeAttr(timeLabel(projectUpdatedAt))}</strong></div>
        <div class="muted">آخر مزامنة ناجحة: <strong>${this.escapeAttr(timeLabel(lastSynced))}</strong></div>
        <div class="muted">عمليات بانتظار الرفع: <strong>${Number(status.pendingCount || engine?.getPendingCount?.(project.id) || 0)}</strong></div>
        ${status.error ? `<div class="rw-feedback is-error">${this.escapeAttr(status.error)}</div>` : ""}
      </div>
      <div class="rw-field">
        <label for="rw-cloud-url">رابط Supabase</label>
        <input id="rw-cloud-url" type="url" dir="ltr" autocomplete="url" value="${this.escapeAttr(config.url || "")}" placeholder="https://your-project.supabase.co" />
      </div>
      <div class="rw-field">
        <label for="rw-cloud-key">مفتاح Supabase العام (Publishable / anon)</label>
        <input id="rw-cloud-key" type="password" dir="ltr" autocomplete="off" value="${this.escapeAttr(config.anonKey || "")}" placeholder="sb_publishable_…" />
      </div>
      <label class="rw-check"><input id="rw-cloud-auto" type="checkbox" ${config.autoSync !== false ? "checked" : ""} /><span>مزامنة تلقائية بعد التعديلات وعند عودة الاتصال</span></label>
      <div class="rw-actions">
        <button type="button" class="rw-btn rw-btn-secondary" id="rw-cloud-save">حفظ إعدادات المزامنة</button>
        <button type="button" class="rw-btn rw-btn-primary" id="rw-cloud-sync-now">مزامنة هذا المشروع الآن</button>
      </div>
      <p class="rw-hint">يتطلب إعداد Supabase جدول <code>water_projects</code> وسياسات وصول مناسبة لمشروعك.</p>
    `;

    card.querySelector("#rw-cloud-save")?.addEventListener("click", () => {
      if (!engine) return this.renderCloudSyncControls("محرك المزامنة غير متاح.");
      const url = card.querySelector("#rw-cloud-url")?.value || "";
      const key = card.querySelector("#rw-cloud-key")?.value || "";
      if ((url && !key) || (!url && key)) return this.renderCloudSyncControls("أدخل الرابط والمفتاح معاً، أو اترك الحقلين فارغين لإيقاف المزامنة.");
      try {
        engine.saveConfig(url, key, Boolean(card.querySelector("#rw-cloud-auto")?.checked));
        this.renderCloudSyncControls(url ? "تم حفظ الإعدادات." : "تم إيقاف المزامنة السحابية.");
      } catch (error) {
        this.renderCloudSyncControls(error?.message || "تعذر حفظ الإعدادات.");
      }
    });

    card.querySelector("#rw-cloud-sync-now")?.addEventListener("click", async (event) => {
      const button = event.currentTarget;
      if (!engine) return this.renderCloudSyncControls("محرك المزامنة غير متاح.");
      button.disabled = true;
      button.textContent = "جارٍ المزامنة…";
      const result = await engine.syncNow(project.id);
      this.renderCloudSyncControls(result.ok ? "اكتملت المزامنة بنجاح." : (result.error || "تعذرت المزامنة."));
    });
  };

  window.addEventListener("rw-cloud-sync-status", (event) => {
    const panel = document.getElementById("settings-panel");
    const ui = window.settingsUI;
    if (panel && ui?.renderCloudSyncControls) {
      const state = event.detail?.state;
      const messages = { syncing: "جارٍ المزامنة…", synced: "تمت المزامنة بنجاح.", partial: "بعض العمليات لا تزال معلقة.", error: event.detail?.error || "تعذرت المزامنة.", offline: "لا يوجد اتصال؛ البيانات محفوظة محلياً.", queued: "تم حفظ التغيير محلياً وسيُرفع تلقائياً." };
      ui.renderCloudSyncControls(messages[state] || "");
    }
  });
})();
