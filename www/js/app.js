function initTabs() {
  const navButtons = Array.from(document.querySelectorAll(".nav-btn[data-tab]"));
  const tabViews = Array.from(document.querySelectorAll(".tab-view"));

  function openTab(targetTabId, activeButton = null) {
    const targetView = document.getElementById(targetTabId);
    if (!targetView || !targetView.classList.contains("tab-view")) return;

    navButtons.forEach((button) => {
      const isActive =
        button === activeButton ||
        (!activeButton && button.getAttribute("data-tab") === targetTabId);

      button.classList.toggle("active", isActive);
      button.setAttribute("aria-selected", String(isActive));
    });

    tabViews.forEach((view) => {
      const isActive = view.id === targetTabId;
      view.classList.toggle("active", isActive);
      view.setAttribute("aria-hidden", String(!isActive));
    });

    try {
      if (targetTabId === "tab-settings") {
        const settingsRenderer =
          (window.settingsUI && typeof window.settingsUI.render === "function" && window.settingsUI) ||
          (typeof settingsUI !== "undefined" && settingsUI && typeof settingsUI.render === "function" && settingsUI);

        if (!settingsRenderer) {
          throw new Error("واجهة الإعدادات غير متاحة.");
        }

        settingsRenderer.render();

        if (typeof renderBackupAndSyncSection === "function") {
          renderBackupAndSyncSection();
        }
      } else if (targetTabId === "tab-subscribers" && typeof operationsUI !== "undefined") {
        operationsUI.renderSubscribersTab();
      } else if (targetTabId === "tab-readings" && typeof operationsUI !== "undefined") {
        operationsUI.renderReadingsTab();
      } else if (targetTabId === "tab-collections" && typeof operationsUI !== "undefined") {
        operationsUI.renderCollectionsTab();
      } else if (targetTabId === "tab-home" && typeof refreshHeaderAndHome === "function") {
        refreshHeaderAndHome();
      }
    } catch (error) {
      console.error(`تعذر عرض التبويب ${targetTabId}:`, error);

      if (targetTabId === "tab-settings") {
        const panel =
          document.getElementById("settings-panel") ||
          document.getElementById("tab-settings");
        if (panel) {
          panel.innerHTML =
            '<div class="rw-settings-error" role="alert">' +
            "تعذر تحميل الإعدادات. تحقق من تحميل ملفات الواجهة ثم أعد المحاولة." +
            "</div>";
        }
      }
    }

    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  navButtons.forEach((button) => {
    button.addEventListener("click", () => {
      const targetTabId = button.getAttribute("data-tab");
      if (targetTabId) openTab(targetTabId, button);
    });
  });
}
/**
 * نقطة تشغيل النظام وربط الشاشات والبيانات بالمشروع النشط
 * يشمل: ملخص التقرير + PDF/Excel + النسخ الاحتياطي/الاستيراد JSON + قائمة انتظار المزامنة + مصادقة المحصلين والقرى
 */

(function () {
  if (typeof window.RuralWaterManager !== "function") {
    console.error("فشل تحميل RuralWaterManager — تحقق من مسار وسلامة ملف js/projectManager.js");
    return;
  }

  const waterManager = new window.RuralWaterManager();
  window.waterManager = waterManager;
  let cloudSync = null;
  if (typeof window.CloudSyncEngine === "function") {
    cloudSync = new window.CloudSyncEngine({
      projectManager: waterManager,
      supabaseUrl: "https://kiypgptornxcqccwttvx.supabase.co",
      supabaseAnonKey: "sb_publishable_pskUWgJUtNfVpH5kJBz4Xg_aizco0R3",
      autoSync: true
    });
    window.cloudSync = cloudSync;
  }
if (cloudSync && typeof cloudSync.autoPullOnStartup === "function") {
  cloudSync.autoPullOnStartup().then((res) => {
    if (res && res.ok) {
      if (typeof refreshHeaderAndHome === "function") refreshHeaderAndHome();
      if (typeof renderBackupAndSyncSection === "function") renderBackupAndSyncSection();
    }
  }).catch(() => {});
}

  function ensureProjectSyncData(projectId) {
    const data = waterManager.getProjectData(projectId) || {};
    const syncQueue = Array.isArray(data.syncQueue) ? data.syncQueue : [];
    const lastSyncAt = data.lastSyncAt || null;
    if (!Array.isArray(data.syncQueue)) {
      waterManager.saveProjectData(projectId, {
        ...data,
        syncQueue
      });
    }
    return {
      ...data,
      syncQueue,
      lastSyncAt
    };
  }

  function enqueueSyncAction(projectId, actionType, payloadSummary = "") {
    const currentData = ensureProjectSyncData(projectId);
    const session = waterManager.getSession();
    const entry = {
      id: `sync_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      actionType,
      summary: payloadSummary,
      by: session?.userName || "",
      status: "pending",
      createdAt: new Date().toISOString(),
      syncedAt: null
    };

    const nextQueue = [...(currentData.syncQueue || []), entry];
    waterManager.saveProjectData(projectId, {
      ...currentData,
      syncQueue: nextQueue
    });
  }

  const operationsUI = new window.OperationsUI(waterManager, {
    onDataChange: (eventName) => {
      const activeProj = waterManager.getActiveProject();
      if (activeProj && eventName) {
        enqueueSyncAction(activeProj.id, eventName, `تحديث: ${eventName}`);
      }
      refreshHeaderAndHome();
      renderBackupAndSyncSection();
    }
  });
  window.operationsUI = operationsUI;

  const settingsUI = new window.SettingsUI(waterManager, {
    containerId: "settings-panel",
    onUpdate: (eventName) => {
      if (eventName === "loggedOut") {
        refreshAllViews();
        return;
      }
      const activeProj = waterManager.getActiveProject();
      if (activeProj) {
        enqueueSyncAction(activeProj.id, "settingsUpdated", "تحديث إعدادات المشروع أو المحصلين أو الدور");
      }
      refreshAllViews();
    }
  });
  window.settingsUI = settingsUI;

  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function buildShareUrl(text) {
    return `https://wa.me/?text=${encodeURIComponent(text)}`;
  }

  async function copyText(text) {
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

  async function shareTextSmart(text) {
    if (!text) return false;
    if (navigator.share) {
      try {
        await navigator.share({ text });
        return true;
      } catch (_) {}
    }

    const copied = await copyText(text);
    try {
      const url = buildShareUrl(text);
      window.open(url, "_blank", "noopener,noreferrer");
    } catch (_) {}
    return copied;
  }

  function buildProjectBackupPayload(project, projectData) {
    return {
      schema: "rural-water-project-backup-v1",
      exportedAt: new Date().toISOString(),
      projectId: project.id,
      projectSnapshot: {
        name: project.name,
        isDemo: Boolean(project.isDemo),
        profile: project.profile || {},
        tariff: project.tariff || {},
        roles: project.roles || {},
        collectors: project.collectors || []
      },
      data: {
        subscribers: projectData.subscribers || [],
        readings: projectData.readings || [],
        collections: projectData.collections || [],
        deposits: projectData.deposits || [],
        expenses: projectData.expenses || [],
        syncQueue: projectData.syncQueue || [],
        lastSyncAt: projectData.lastSyncAt || null
      }
    };
  }

  function downloadJsonFile(filename, jsonString) {
    try {
      const blob = new Blob([jsonString], { type: "application/json;charset=utf-8" });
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

  function applyImportedJson(rawJsonText, project, currentData) {
    const parsed = JSON.parse(rawJsonText);
    if (!parsed || typeof parsed !== "object") {
      throw new Error("Invalid JSON file.");



    }

    const incomingData = parsed.data && typeof parsed.data === "object" ? parsed.data : parsed;
    const incomingSnapshot = parsed.projectSnapshot && typeof parsed.projectSnapshot === "object"
      ? parsed.projectSnapshot
      : null;

    const nextProjectData = {
      ...currentData,
      subscribers: Array.isArray(incomingData.subscribers) ? incomingData.subscribers : (currentData.subscribers || []),
      readings: Array.isArray(incomingData.readings) ? incomingData.readings : (currentData.readings || []),
      collections: Array.isArray(incomingData.collections) ? incomingData.collections : (currentData.collections || []),
      deposits: Array.isArray(incomingData.deposits) ? incomingData.deposits : (currentData.deposits || []),
      expenses: Array.isArray(incomingData.expenses) ? incomingData.expenses : (currentData.expenses || []),
      syncQueue: Array.isArray(incomingData.syncQueue) ? incomingData.syncQueue : (currentData.syncQueue || []),
      lastSyncAt: incomingData.lastSyncAt || currentData.lastSyncAt || null
    };

    if (incomingSnapshot && typeof waterManager.updateProjectSettings === "function") {
      try {
        waterManager.updateProjectSettings(project.id, {
          name: incomingSnapshot.name || project.name,
          profile: {
            ...(project.profile || {}),
            ...(incomingSnapshot.profile || {})
          },
          tariff: {
            ...(project.tariff || {}),
            ...(incomingSnapshot.tariff || {})
          },
          roles: {
            ...(project.roles || {}),
            ...(incomingSnapshot.roles || {})
          },
          collectors: Array.isArray(incomingSnapshot.collectors)
            ? incomingSnapshot.collectors
            : (project.collectors || [])
        });
      } catch (_) {}
    }

    waterManager.saveProjectData(project.id, nextProjectData);
    enqueueSyncAction(project.id, "backupRestored", "استعادة نسخة احتياطية JSON للمشروع");
  }

  function renderBackupAndSyncSection() {
    const settingsPanel = document.getElementById("settings-panel");
    if (!settingsPanel) return;

    const project = waterManager.getActiveProject();
    const session = waterManager.getSession();
    const isLockedCollector = Boolean(session?.isLockedCollector || session?.roleId === "collector");
    if (isLockedCollector || !project || !session) return;

    const projectData = ensureProjectSyncData(project.id);
    const canManage = waterManager.hasPermission("canManageSettings", project, session);

    const syncQueue = projectData.syncQueue || [];
    const pendingCount = syncQueue.filter((item) => item.status !== "synced").length;
    const syncedCount = syncQueue.filter((item) => item.status === "synced").length;
    const projectTitle = project?.profile?.title || project?.name || "المشروع";
    const backupPayload = buildProjectBackupPayload(project, projectData);
    const backupJsonStr = JSON.stringify(backupPayload, null, 2);

    let box = document.getElementById("rw-backup-sync-box");
    if (!box) {
      box = document.createElement("div");
      box.id = "rw-backup-sync-box";
      settingsPanel.appendChild(box);
    }

    box.innerHTML = `
      <div class="card" style="margin-top:14px;">
        <h3>النسخ الاحتياطي والاستيراد (JSON)</h3>
        <p class="muted">نسخة معزولة لمشروع: <strong>${escapeHtml(projectTitle)}</strong></p>

        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px;">
          <button type="button" id="btn-export-json" class="rw-btn rw-btn-primary">تصدير ملف JSON</button>
          <button type="button" id="btn-copy-json" class="rw-btn rw-btn-secondary">نسخ JSON</button>
          <button type="button" id="btn-share-json" class="rw-btn rw-btn-secondary">مشاركة JSON</button>
        </div>

        ${
          canManage
            ? `<div style="margin-top:14px;padding-top:12px;border-top:1px solid #eef2f6;">
                <div class="rw-field">
                  <label for="import-json-file">استيراد من ملف JSON</label>
                  <input type="file" id="import-json-file" accept=".json,application/json" />
                </div>
                <div class="rw-field">
                  <label for="import-json-text">أو الصق نص النسخة الاحتياطية (JSON) هنا</label>
                  <textarea id="import-json-text" rows="4" placeholder='{"schema":"rural-water-project-backup-v1",...}' style="width:100%;padding:8px;border:1px solid #cbd5e1;border-radius:8px;font-family:monospace;font-size:0.8rem;"></textarea>
                </div>
                <button type="button" id="btn-restore-json" class="rw-btn rw-btn-secondary">استعادة النسخة للمشروع</button>
                <div id="backup-feedback" class="rw-feedback hidden"></div>
              </div>`
            : `<p class="rw-hint" style="margin-top:10px;">استيراد النسخ الاحتياطية متاح لصلاحية المدير فقط.</p>`
        }
      </div>

      <div class="card" style="margin-top:14px;">
        <h3>قائمة انتظار المزامنة (Sync Queue)</h3>
        <p class="muted">
          حالة الاتصال الحالية: <strong>${navigator.onLine ? "متصل بالشبكة" : "غير متصل (وضع أوفلاين)"}</strong>
          ${projectData.lastSyncAt ? ` — آخر مزامنة: ${escapeHtml(new Date(projectData.lastSyncAt).toLocaleString("ar-YE"))}` : ""}
        </p>

        <div class="quick-stats" style="margin-top:10px;">
          <div class="stat-box">
            <span>بانتظار المزامنة</span>
            <strong>${pendingCount}</strong>
          </div>
          <div class="stat-box">
            <span>تمت مزامنتها</span>
            <strong>${syncedCount}</strong>
          </div>
          <div class="stat-box">
            <span>إجمالي السجل</span>
            <strong>${syncQueue.length}</strong>
          </div>
        </div>

        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px;">
          <button type="button" id="btn-sync-now" class="rw-btn rw-btn-primary">اعتماد ومزامنة المعلق</button>
          <button type="button" id="btn-clear-synced" class="rw-btn rw-btn-secondary">حذف المتزامن</button>
        </div>

        <div style="margin-top:12px;">
          ${
            syncQueue.length === 0
              ? `<p class="muted">لا توجد عمليات مسجلة في قائمة المزامنة لهذا المشروع.</p>`
              : syncQueue
                  .slice()
                  .reverse()
                  .slice(0, 8)
                  .map(
                    (item) => `
                      <div class="sub-item">
                        <div>
                          <strong>${escapeHtml(item.summary || item.actionType)}</strong>
                          <div class="muted">${escapeHtml(item.by || "")} — ${escapeHtml(new Date(item.createdAt).toLocaleString("ar-YE"))}</div>
                        </div>
                        <div style="text-align:left;">
                          <strong>${item.status === "synced" ? "متزامن" : "معلق"}</strong>
                        </div>
                      </div>
                    `
                  )
                  .join("")
          }
        </div>
      </div>
    `;

    document.getElementById("btn-export-json")?.addEventListener("click", async () => {
      const safeSlug = String(project.id || "project").replace(/[^a-zA-Z0-9_-]/g, "_");
      const fileName = `water-backup-${safeSlug}-${new Date().toISOString().slice(0, 10)}.json`;
      const downloaded = downloadJsonFile(fileName, backupJsonStr);
      if (!downloaded) {
        const copied = await copyText(backupJsonStr);
        alert(copied ? "تم نسخ نسخة JSON إلى الحافظة." : "تعذر تنزيل الملف؛ استخدم زر نسخ JSON.");
      }
    });

    document.getElementById("btn-copy-json")?.addEventListener("click", async () => {
      const copied = await copyText(backupJsonStr);
      if (copied) alert("تم نسخ بيانات المشروع بصيغة JSON.");
    });

    document.getElementById("btn-share-json")?.addEventListener("click", async () => {
      await shareTextSmart(backupJsonStr);
    });

    const fileInput = document.getElementById("import-json-file");
    if (fileInput) {
      fileInput.addEventListener("change", (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
          const textArea = document.getElementById("import-json-text");
          if (textArea && typeof reader.result === "string") {
            textArea.value = reader.result;
          }
        };
        reader.readAsText(file, "utf-8");
      });
    }

    document.getElementById("btn-restore-json")?.addEventListener("click", () => {
      const fb = document.getElementById("backup-feedback");
      const rawText = (document.getElementById("import-json-text")?.value || "").trim();
      if (!rawText) {
        if (fb) {
          fb.textContent = "يرجى اختيار ملف JSON أو لصق نص النسخة الاحتياطية أولاً.";
          fb.className = "rw-feedback is-error";
        }
        return;
      }

      if (!confirm(`هل أنت متأكد من استعادة بيانات JSON فوق بيانات المشروع "${projectTitle}"؟`)) {
        return;
      }

      try {
        applyImportedJson(rawText, project, projectData);
        refreshAllViews();
        const updatedFb = document.getElementById("backup-feedback");
        if (updatedFb) {
          updatedFb.textContent = "تمت استعادة النسخة الاحتياطية وتحديث بيانات المشروع بنجاح.";
          updatedFb.className = "rw-feedback is-success";
        }
      } catch (err) {
        if (fb) {
          fb.textContent = `تعذر الاستيراد: ${err.message || "صيغة JSON غير صحيحة"}`;
          fb.className = "rw-feedback is-error";
        }
      }
    });

    document.getElementById("btn-sync-now")?.addEventListener("click", () => {
      const freshData = ensureProjectSyncData(project.id);
      const nowIso = new Date().toISOString();
      const updatedQueue = (freshData.syncQueue || []).map((item) =>
        item.status !== "synced" ? { ...item, status: "synced", syncedAt: nowIso } : item
      );

      waterManager.saveProjectData(project.id, {
        ...freshData,
        syncQueue: updatedQueue,
        lastSyncAt: nowIso
      });

      renderBackupAndSyncSection();
    });

    document.getElementById("btn-clear-synced")?.addEventListener("click", () => {
      const freshData = ensureProjectSyncData(project.id);
      const remainingQueue = (freshData.syncQueue || []).filter((item) => item.status !== "synced");

      waterManager.saveProjectData(project.id, {
        ...freshData,
        syncQueue: remainingQueue
      });

      renderBackupAndSyncSection();
    });
  }

  function initTabs() {
    const navButtons = document.querySelectorAll(".nav-btn");
    const tabViews = document.querySelectorAll(".tab-view");

    navButtons.forEach((btn) => {
      btn.addEventListener("click", () => {
        const targetTabId = btn.getAttribute("data-tab");
        if (!targetTabId) return;

        navButtons.forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");

        tabViews.forEach((view) => {
          view.classList.toggle("active", view.id === targetTabId);
        });

        try {
          if (targetTabId === "tab-settings") {
            settingsUI.render();
            renderBackupAndSyncSection();
          } else if (targetTabId === "tab-subscribers") {
            operationsUI.renderSubscribersTab();
          } else if (targetTabId === "tab-readings") {
            operationsUI.renderReadingsTab();
          } else if (targetTabId === "tab-collections") {
            operationsUI.renderCollectionsTab();
          } else if (targetTabId === "tab-home") {
            refreshHeaderAndHome();
          }
        } catch (err) {
          console.error(`خطأ عند فتح التبويب ${targetTabId}:`, err);
        }
      });
    });
  }

  function renderHomeReport(project, session, projectData) {
    const reportContainer = document.getElementById("home-project-report");
    if (!reportContainer) return;

    const currency = project?.profile?.currency || "ريال";
    const rate = Number(project?.tariff?.pricePerCubicMeter ?? 200);
    const fixedEnabled = Boolean(project?.tariff?.fixedSubscriptionEnabled);
    const fixedAmount = Number(project?.tariff?.fixedSubscriptionAmount ?? 0);

    const subscribers = projectData?.subscribers || [];
    const readings = projectData?.readings || [];
    const collections = projectData?.collections || [];
    const deposits = projectData?.deposits || [];
    const expenses = projectData?.expenses || [];

    const totalSubscribers = subscribers.length;
    const totalReceivables = subscribers.reduce((sum, s) => sum + Number(s.balance || 0), 0);
    const totalConsumption = readings.reduce((sum, r) => sum + Number(r.consumption || 0), 0);
    const totalCollected = collections.reduce((sum, c) => sum + Number(c.amount || 0), 0);
    const totalApprovedDeposits = deposits
      .filter((d) => d.status === "approved")
      .reduce((sum, d) => sum + Number(d.amount || 0), 0);
    const totalPendingDeposits = deposits
      .filter((d) => d.status !== "approved")
      .reduce((sum, d) => sum + Number(d.amount || 0), 0);
    const totalExpenses = expenses.reduce((sum, e) => sum + Number(e.amount || 0), 0);
    const cashBoxNet = totalApprovedDeposits - totalExpenses;

    const projectTitle = project?.profile?.title || project?.name || "نظام المياه";
    const formattedDate = new Date().toLocaleDateString("ar-YE");

    const activeCollector = session?.roleId === "collector" && typeof waterManager.getActiveCollector === "function"
      ? waterManager.getActiveCollector(project, session)
      : null;
    const assignedVillages = activeCollector?.villages || [];
    const visibleSubsCount = typeof waterManager.filterSubscribersForSession === "function"
      ? waterManager.filterSubscribersForSession(subscribers, project, session).length
      : totalSubscribers;

    const collectorScopeNote = activeCollector
      ? `<div class="rw-subbox" style="margin-bottom:10px;">
          <div><strong>المحصل النشط:</strong> ${escapeHtml(activeCollector.name)} — <strong>القرى المخصصة:</strong> ${
            assignedVillages.length ? escapeHtml(assignedVillages.join("، ")) : "جميع قرى المشروع"
          }</div>
          <div class="muted">المشتركون ضمن نطاقك: <strong>${visibleSubsCount}</strong> من أصل ${totalSubscribers}</div>
        </div>`
      : "";

    const plainReport = [
      `تقرير ملخص المشروع: ${projectTitle}`,
      `التاريخ: ${formattedDate}`,
      `المستخدم الحالي: ${session?.userName || ""}`,
      ...(activeCollector
        ? [`القرى المخصصة للمحصل: ${assignedVillages.length ? assignedVillages.join("، ") : "جميع قرى المشروع"}`]
        : []),
      `التعرفة: ${rate} ${currency}/م³${fixedEnabled ? ` + اشتراك ثابت ${fixedAmount} ${currency}` : ""}`,
      `---------------------------`,
      `عدد المشتركين: ${totalSubscribers}`,
      `إجمالي الأرصدة المستحقة: ${totalReceivables} ${currency}`,
      `إجمالي الاستهلاك المسجل: ${totalConsumption} م³ (${readings.length} قراءة)`,
      `إجمالي التحصيل: ${totalCollected} ${currency}`,
      `التوريدات المعتمدة: ${totalApprovedDeposits} ${currency} (معلقة: ${totalPendingDeposits} ${currency})`,
      `إجمالي المصروفات: ${totalExpenses} ${currency}`,
      `صافي الصندوق: ${cashBoxNet} ${currency}`
    ].join("\n");

    reportContainer.innerHTML = `
      <div class="card">
        <h3>ملخص تقرير المشروع</h3>
        <p class="muted">تحديث مباشر لبيانات: <strong>${escapeHtml(projectTitle)}</strong></p>
        ${collectorScopeNote}

        <div class="quick-stats" style="margin-top:10px;">
          <div class="stat-box">
            <span>إجمالي التحصيل</span>
            <strong>${totalCollected} ${escapeHtml(currency)}</strong>
          </div>
          <div class="stat-box">
            <span>المصروفات</span>
            <strong>${totalExpenses} ${escapeHtml(currency)}</strong>
          </div>
          <div class="stat-box">
            <span>صافي الصندوق</span>
            <strong>${cashBoxNet} ${escapeHtml(currency)}</strong>
          </div>
        </div>

        <div class="sub-item" style="margin-top:12px;">
          <div>
            <strong>الأرصدة المستحقة لدى المشتركين</strong>
            <div class="muted">إجمالي الاستهلاك المسجل: ${totalConsumption} م³ (${readings.length} قراءة)</div>
          </div>
          <div style="text-align:left;">
            <strong>${totalReceivables} ${escapeHtml(currency)}</strong>
          </div>
        </div>

        <div class="sub-item">
          <div>
            <strong>التوريدات المعتمدة</strong>
            <div class="muted">توريدات بانتظار الاعتماد: ${totalPendingDeposits} ${escapeHtml(currency)}</div>
          </div>
          <div style="text-align:left;">
            <strong>${totalApprovedDeposits} ${escapeHtml(currency)}</strong>
          </div>
        </div>

        <div style="margin-top:12px;display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" id="btn-pdf-home-report" class="rw-btn rw-btn-primary">طباعة / PDF</button>
          <button type="button" id="btn-xl-home-report" class="rw-btn rw-btn-secondary">تصدير Excel</button>
          <button type="button" id="btn-share-home-report" class="rw-btn rw-btn-secondary">مشاركة التقرير</button>
          <button type="button" id="btn-copy-home-report" class="rw-btn rw-btn-secondary">نسخ التقرير</button>
          <button type="button" id="btn-refresh-home-report" class="rw-btn rw-btn-secondary">تحديث</button>
        </div>
      </div>
    `;

    document.getElementById("btn-pdf-home-report")?.addEventListener("click", () => {
      if (!window.ExportManager) return;
      window.ExportManager.printDocumentPdf(
        `تقرير المشروع: ${projectTitle}`,
        `التاريخ: ${formattedDate} — المستخدم: ${session?.userName || ""}`,
        [
          `التعرفة: ${rate} ${currency}/م³${fixedEnabled ? ` + اشتراك ثابت ${fixedAmount} ${currency}` : ""}`,
          `عدد المشتركين: ${totalSubscribers}`,
          `إجمالي الأرصدة المستحقة: ${totalReceivables} ${currency}`,
          `صافي الصندوق: ${cashBoxNet} ${currency}`
        ],
        ["البند", "القيمة"],
        [
          ["عدد المشتركين", totalSubscribers],
          ["إجمالي الأرصدة المستحقة", `${totalReceivables} ${currency}`],
          ["إجمالي الاستهلاك المسجل", `${totalConsumption} م³ (${readings.length} قراءة)`],
          ["إجمالي التحصيل", `${totalCollected} ${currency}`],
          ["التوريدات المعتمدة", `${totalApprovedDeposits} ${currency}`],
          ["التوريدات المعلقة", `${totalPendingDeposits} ${currency}`],
          ["إجمالي المصروفات", `${totalExpenses} ${currency}`],
          ["صافي الصندوق", `${cashBoxNet} ${currency}`]
        ],
        plainReport
      );
    });

    document.getElementById("btn-xl-home-report")?.addEventListener("click", () => {
      if (!window.ExportManager) return;
      window.ExportManager.exportToExcel(
        `report-${project?.id || "project"}`,
        `تقرير ملخص المشروع - ${projectTitle} (${formattedDate})`,
        ["البند", "القيمة"],
        [
          ["المشروع", projectTitle],
          ["التاريخ", formattedDate],
          ["التعرفة", `${rate} ${currency}/م³`],
          ["عدد المشتركين", totalSubscribers],
          ["إجمالي الأرصدة المستحقة", totalReceivables],
          ["إجمالي الاستهلاك (م³)", totalConsumption],
          ["إجمالي التحصيل", totalCollected],
          ["التوريدات المعتمدة", totalApprovedDeposits],
          ["التوريدات المعلقة", totalPendingDeposits],
          ["إجمالي المصروفات", totalExpenses],
          ["صافي الصندوق", cashBoxNet]
        ]
      );
    });

    document.getElementById("btn-share-home-report")?.addEventListener("click", async () => {
      const ok = await shareTextSmart(plainReport);
      if (ok && !navigator.share) {
        alert("تم نسخ التقرير ومحاولة فتح واتساب.");
      }
    });

    document.getElementById("btn-copy-home-report")?.addEventListener("click", async () => {
      const copied = await copyText(plainReport);
      if (copied) alert("تم نسخ ملخص تقرير المشروع.");
    });

    document.getElementById("btn-refresh-home-report")?.addEventListener("click", () => {
      refreshHeaderAndHome();
    });
  }

  function ensureHeaderAuthButton() {
    const headerLeft = document.querySelector(".header-left");
    const session = waterManager.getSession();
    if (!headerLeft) return;

    let btn = document.getElementById("rw-header-auth-btn");
    if (!btn) {
      btn = document.createElement("button");
      btn.id = "rw-header-auth-btn";
      btn.type = "button";
      btn.style.cssText =
        "margin-top:6px;padding:4px 11px;border-radius:999px;border:1px solid rgba(255,255,255,0.35);background:rgba(255,255,255,0.18);color:#fff;font-size:0.74rem;font-weight:700;cursor:pointer;display:block;margin-right:auto;";
      headerLeft.appendChild(btn);

      btn.addEventListener("click", () => {
        waterManager.logoutSession();
        refreshAllViews();
      });
    }

    btn.textContent = session ? "تسجيل الخروج" : "تسجيل الدخول";
  }

  function refreshHeaderAndHome() {
    const project = waterManager.getActiveProject();
    const session = waterManager.getSession();
    if (!project || !session) return;

    const projectData = ensureProjectSyncData(project.id);

    const titleEl = document.getElementById("header-project-title");
    const badgeEl = document.getElementById("header-demo-badge");
    const metaEl = document.getElementById("header-project-meta");
    const roleEl = document.getElementById("header-role-pill");

    const rate = Number(project?.tariff?.pricePerCubicMeter ?? 200);
    const currency = project?.profile?.currency || "ريال";
    const fixedEnabled = Boolean(project?.tariff?.fixedSubscriptionEnabled);
    const fixedAmount = Number(project?.tariff?.fixedSubscriptionAmount ?? 0);

    if (titleEl) {
      titleEl.textContent = project?.profile?.title || project?.name || "نظام المياه";
    }
    if (badgeEl) {
      badgeEl.classList.toggle("hidden", !project?.isDemo);
    }
    if (metaEl) {
      metaEl.textContent = `التعرفة: ${rate} ${currency}/م³`;
    }
    if (roleEl && session) {
      roleEl.textContent = session.userName;
    }

    const greetingEl = document.getElementById("home-greeting");
    const subtitleEl = document.getElementById("home-subtitle");
    const statRateEl = document.getElementById("stat-rate");
    const statFixedEl = document.getElementById("stat-fixed");
    const statSubsEl = document.getElementById("stat-subscribers");

    if (greetingEl && session) {
      greetingEl.textContent = `مرحباً، ${session.userName}`;
    }
    if (subtitleEl) {
      subtitleEl.textContent = project?.isDemo
        ? "أنت الآن في النسخة التجريبية (Demo) — جرّب الإعدادات والصلاحيات بحرية."
        : `إدارة المشروع النشط: ${project?.profile?.title || project?.name}`;
    }
    if (statRateEl) {
      statRateEl.textContent = `${rate} ${currency}`;
    }
    if (statFixedEl) {
      statFixedEl.textContent = fixedEnabled ? `${fixedAmount} ${currency}` : "معطّل";
    }
    if (statSubsEl) {
      statSubsEl.textContent = String((projectData.subscribers || []).length);
    }

    ensureHeaderAuthButton();
    renderHomeReport(project, session, projectData);
  }

  function renderAuthGateIfNeeded() {
    const session = waterManager.getSession();
    const appShell = document.querySelector(".app-shell");
    let gateEl = document.getElementById("rw-auth-gate");

    if (session && session.authenticated === true) {

      if (gateEl) gateEl.remove();
      if (appShell) appShell.classList.remove("hidden");
      return false;
    }

    if (appShell) appShell.classList.add("hidden");
    const projects = waterManager.getProjects() || [];
    const activeProj = waterManager.getActiveProject();

    if (!gateEl) {
      gateEl = document.createElement("div");
      gateEl.id = "rw-auth-gate";
      gateEl.setAttribute("dir", "rtl");
      document.body.appendChild(gateEl);
    }

    gateEl.style.cssText =
      "position:fixed;inset:0;z-index:9999;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(15,23,42,0.65);backdrop-filter:blur(6px);";

    gateEl.innerHTML = `
      <div class="card" style="width:100%;max-width:420px;margin:0;">
        <h2>تسجيل الدخول — نظام المياه</h2>
        <p class="muted">أدخل اسم المستخدم وكلمة المرور المخصصة لحساب المحصل (أو دخول الإدارة).</p>
        <div class="rw-field">
          <label for="rw-login-project">المشروع</label>
          <select id="rw-login-project">
            ${projects
              .map(
                (p) =>
                  `<option value="${escapeHtml(p.id)}" ${p.id === activeProj?.id ? "selected" : ""}>${escapeHtml(
                    p.profile?.title || p.name
                  )}</option>`
              )
              .join("")}
          </select>
        </div>
        <div class="rw-field">
          <label for="rw-login-user">اسم المستخدم</label>
          <input type="text" id="rw-login-user" dir="ltr" placeholder="اسم المستخدم" autocomplete="username" />
        </div>
        <div class="rw-field">
          <label for="rw-login-pass">كلمة المرور</label>
          <input type="password" id="rw-login-pass" dir="ltr" placeholder="كلمة المرور" autocomplete="current-password" />
        </div>
        <button type="button" id="rw-btn-do-login" class="rw-btn rw-btn-primary">دخول المحصل</button>
        <button type="button" id="rw-btn-admin-session" class="rw-btn rw-btn-secondary">دخول المدير / الإدارة</button>
        <div id="rw-login-error" class="rw-feedback hidden"></div>
      </div>
    `;

    document.getElementById("rw-btn-do-login")?.addEventListener("click", () => {
      const projId = document.getElementById("rw-login-project")?.value || waterManager.getActiveProjectId();
      const username = document.getElementById("rw-login-user")?.value || "";
      const password = document.getElementById("rw-login-pass")?.value || "";
      const errEl = document.getElementById("rw-login-error");

      const res = waterManager.authenticateCollector(username, password, projId);
      if (!res.ok) {
        if (errEl) {
          errEl.textContent = res.error;
          errEl.className = "rw-feedback is-error";
        }
        return;
      }
      refreshAllViews();
    });

    document.getElementById("rw-btn-admin-session")?.addEventListener("click", () => {
            const projId = document.getElementById("rw-login-project")?.value || waterManager.getActiveProjectId();
      const username = (document.getElementById("rw-login-user")?.value || "").trim();
      const password = (document.getElementById("rw-login-pass")?.value || "").trim();
      const errEl = document.getElementById("rw-login-error");

      if (!password) {
        if (errEl) {
          errEl.textContent = "يرجى إدخال كلمة مرور المدير في حقل كلمة المرور.";
          errEl.className = "rw-feedback is-error";
        }
        return;
      }

      if (projId && typeof waterManager.setActiveProjectId === "function") {
        waterManager.setActiveProjectId(projId);
      }

      const proj = waterManager.getActiveProject();
      const expectedPass = String(
        proj?.profile?.adminPassword ||
          proj?.adminPassword ||
          proj?.users?.find((u) => u.roleId === "admin")?.password ||
          "admin123"
      ).trim();

      const adminUser = proj?.users?.find((u) => u.roleId === "admin");
      const validUsers = ["admin", "مدير", adminUser?.username, adminUser?.name]
        .filter(Boolean)
        .map((v) => String(v).trim().toLowerCase());

      const isUserValid = !username || validUsers.includes(username.toLowerCase());

      if (!isUserValid || password !== expectedPass) {
        if (errEl) {
          errEl.textContent = "اسم المستخدم أو كلمة مرور الإدارة غير صحيحة.";
          errEl.className = "rw-feedback is-error";
        }
        console.error("خطأ أثناء تهيئة الواجهة:", err);

        return;
      }

      waterManager.setSession({
  userId: adminUser?.id || "usr_admin",
  userName: adminUser?.name || "مدير",
  roleId: "admin",
  collectorId: null,
  isLockedCollector: false,
  authenticated: true
});


      refreshAllViews();

    });

    return true;
  }

  function refreshAllViews() {
    if (renderAuthGateIfNeeded()) return;
    refreshHeaderAndHome();
    operationsUI.renderAll();
    settingsUI.render();
    renderBackupAndSyncSection();
  }
document.addEventListener("DOMContentLoaded", () => {
  initTabs();
  try {
    refreshAllViews();
  } catch (err) {
    console.error("خطأ أثناء تهيئة الواجهة:", err);
  }
});

  
