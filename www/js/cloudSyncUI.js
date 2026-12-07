/* Cloud sync controls for the settings screen */
(function () {
  if (!window.SettingsUI?.prototype) return;

  const originalRender = window.SettingsUI.prototype.render;
  window.SettingsUI.prototype.render = function (...args) {
    const result = originalRender.apply(this, args);
    this.renderCloudSyncControls();
    return result;
  };

  window.SettingsUI.prototype.renderCloudSyncControls = function (message = "") {
    const host = this.getContainer?.() || document.getElementById("settings-panel");
    if (!host) return;
    host.querySelector("#rw-cloud-sync-section")?.classList.add("hidden");

    const project = this.manager?.getActiveProject?.();
    const session = this.manager?.getSession?.();
    if (!project || session?.roleId === "collector") return;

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
    const projectData = this.manager.getProjectData(project.id) || {};
    const lastSynced = projectData.lastSyncAt || status.syncedAt;
    const savedEmail = typeof this.manager?.getUnifiedSyncEmail === "function"
      ? this.manager.getUnifiedSyncEmail()
      : (project?.profile?.syncEmail || "");

    const labels = {
      unconfigured: "غير مهيأ",
      ready: "جاهز للمزامنة",
      queued: "توجد تغييرات بانتظار المزامنة",
      syncing: "جارٍ رفع وتنزيل بيانات المشروع…",
      synced: "متزامن مع السحابة",
      offline: "غير متصل — محفوظ محلياً",
      partial: "اكتملت المزامنة جزئياً",
      error: "تعذرت المزامنة"
    };
    const timeLabel = (value) => value ? new Date(value).toLocaleString("ar-YE") : "لم يحدث بعد";

    card.innerHTML = `
      <h3>مزامنة بيانات المشروع بين الأجهزة</h3>
      <p class="muted">تتم مزامنة المشتركين والقراءات والتحصيل والتوريدات والمصروفات والإعدادات. تبقى كلمات المرور المحلية محمية ولا تُرسل إلى السحابة.</p>
      <div class="cloud-sync-summary" aria-live="polite">
        <div><span class="cloud-status-dot cloud-state-${status.state}"></span><strong>${this.escapeAttr(message || labels[status.state] || status.state)}</strong></div>
        <div class="muted">آخر تعديل محلي: <strong>${this.escapeAttr(timeLabel(project.updatedAt))}</strong></div>
        <div class="muted">آخر مزامنة ناجحة: <strong>${this.escapeAttr(timeLabel(lastSynced))}</strong></div>
        <div class="muted">عمليات بانتظار الرفع: <strong>${Number(status.pendingCount || engine?.getPendingCount?.(project.id) || 0)}</strong></div>
        ${status.error ? `<div class="rw-feedback is-error">${this.escapeAttr(status.error)}</div>` : ""}
      </div>
      <div class="rw-field">
        <label for="rw-cloud-url">رابط Supabase</label>
        <input id="rw-cloud-url" type="url" dir="ltr" value="${this.escapeAttr(config.url || "")}" placeholder="https://your-project.supabase.co" />
      </div>
      <div class="rw-field">
        <label for="rw-cloud-key">مفتاح Supabase العام</label>
        <input id="rw-cloud-key" type="password" dir="ltr" value="${this.escapeAttr(config.anonKey || "")}" placeholder="sb_publishable_…" />
      </div>
      <div class="rw-field">
        <label for="rw-unified-sync-email">البريد الإلكتروني الموحد للمزامنة</label>
        <input id="rw-unified-sync-email" type="email" dir="ltr" value="${this.escapeAttr(savedEmail || "")}" placeholder="name@example.com" />
      </div>
      <label class="rw-check">
        <input id="rw-cloud-auto" type="checkbox" ${config.autoSync !== false ? "checked" : ""} />
        <span>مزامنة تلقائية بعد التعديلات وعند عودة الاتصال</span>
      </label>
      <div class="rw-actions">
        <button type="button" class="rw-btn rw-btn-secondary" id="rw-cloud-save">حفظ إعدادات المزامنة</button>
        <button type="button" class="rw-btn rw-btn-secondary" id="rw-pull-by-email-btn">سحب المشاريع بالبريد</button>
        <button type="button" class="rw-btn rw-btn-primary" id="rw-cloud-sync-now">مزامنة هذا المشروع الآن</button>
      </div>
      <p class="rw-hint">يتطلب جدول <code>water_projects</code> وسياسات Supabase مناسبة.</p>
    `;

    card.querySelector("#rw-cloud-save")?.addEventListener("click", () => {
      if (!engine) return this.renderCloudSyncControls("محرك المزامنة غير متاح.");
      const url = card.querySelector("#rw-cloud-url")?.value.trim() || "";
      const key = card.querySelector("#rw-cloud-key")?.value.trim() || "";
      const unifiedEmail = String(card.querySelector("#rw-unified-sync-email")?.value || "").trim().toLowerCase();

      if (typeof this.manager?.setUnifiedSyncEmail === "function") {
        this.manager.setUnifiedSyncEmail(unifiedEmail, project.id);
      }

      if ((url && !key) || (!url && key)) {
        return this.renderCloudSyncControls("أدخل الرابط والمفتاح معاً، أو اترك الحقلين فارغين.");
      }

      engine.saveConfig(url, key, Boolean(card.querySelector("#rw-cloud-auto")?.checked));
      this.renderCloudSyncControls(url ? "تم حفظ الإعدادات." : "تم إيقاف المزامنة السحابية.");
    });

    card.querySelector("#rw-pull-by-email-btn")?.addEventListener("click", async (event) => {
      if (!engine) return this.renderCloudSyncControls("محرك المزامنة غير متاح.");
      const emailVal = String(card.querySelector("#rw-unified-sync-email")?.value || "").trim().toLowerCase();
      if (!emailVal) {
        return this.renderCloudSyncControls("يرجى إدخال البريد الإلكتروني الموحد أولاً.");
      }

      event.currentTarget.disabled = true;
      const result = typeof engine.pullProjectsByEmail === "function"
        ? await engine.pullProjectsByEmail(emailVal, project.id)
        : await engine.pullProjects(null);

      this.renderCloudSyncControls(
        result?.ok
          ? `تم سحب المشاريع بنجاح (${result.matchedCount ?? result.count ?? 0}).`
          : (result?.error || "تعذر سحب المشاريع.")
      );
      if (result?.ok) {
        this.onUpdate?.("synced", project.id);
      }
    });

    card.querySelector("#rw-cloud-sync-now")?.addEventListener("click", async (event) => {
      if (!engine) return this.renderCloudSyncControls("محرك المزامنة غير متاح.");
      event.currentTarget.disabled = true;
      const result = await engine.syncNow(project.id);
      this.renderCloudSyncControls(result.ok ? "اكتملت المزامنة بنجاح." : (result.error || "تعذرت المزامنة."));
      this.onUpdate?.("synced", project.id);
    });
  };

  window.addEventListener("rw-cloud-sync-status", () => {
    if (window.settingsUI?.renderCloudSyncControls) window.settingsUI.renderCloudSyncControls();
  });
})();
