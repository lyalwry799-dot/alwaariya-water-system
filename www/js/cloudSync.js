/* ================= Cloud sync (Supabase) ================= */
class CloudSyncEngine {
  constructor(managerOrOptions = {}, options = {}) {
    // Supports both new CloudSyncEngine(manager, options) and the legacy app bootstrap signature.
    const legacyOptions = managerOrOptions && typeof managerOrOptions.getActiveProject !== "function"
      ? managerOrOptions
      : options;
    this.manager = managerOrOptions && typeof managerOrOptions.getActiveProject === "function"
      ? managerOrOptions
      : (legacyOptions.projectManager || window.waterManager || null);
    this.configKey = "rw_supabase_config_v1";
    this.queueKey = "rw_cloud_sync_queue_v1";
    this.statusKey = "rw_cloud_sync_status_v1";
    this.onSyncStatusChange = typeof legacyOptions.onSyncStatusChange === "function"
      ? legacyOptions.onSyncStatusChange
      : () => {};
    this.isSyncing = false;
    this.lastError = null;
    this._suppressQueue = false;
    this._bound = false;
    this._activeProjectId = null;
    this._lastRemoteProjects = new Map();
    this._bindNetworkEvents();

    const configured = this._readStoredConfig();
    if (!configured && legacyOptions.supabaseUrl && legacyOptions.supabaseAnonKey) {
      this.saveConfig(legacyOptions.supabaseUrl, legacyOptions.supabaseAnonKey, legacyOptions.autoSync !== false);
    }
  }

  _readStoredConfig() {
    try {
      const raw = localStorage.getItem(this.configKey);
      const parsed = raw ? JSON.parse(raw) : null;
      return Boolean(parsed?.url && parsed?.anonKey);
    } catch (_) {
      return false;
    }
  }

  getConfig() {
    try {
      const raw = localStorage.getItem(this.configKey);
      const parsed = raw ? JSON.parse(raw) : null;
      if (parsed && parsed.url && parsed.anonKey) {
        const url = String(parsed.url).trim().replace(/\/+$/, "");
        const anonKey = String(parsed.anonKey).trim();
        return { url, anonKey, supabaseUrl: url, supabaseAnonKey: anonKey, autoSync: parsed.autoSync !== false };
      }
    } catch (_) {}

    const fallback = window.SUPABASE_CONFIG || {};
    const url = String(fallback.url || "").trim().replace(/\/+$/, "");
    const anonKey = String(fallback.anonKey || "").trim();
    return { url, anonKey, supabaseUrl: url, supabaseAnonKey: anonKey, autoSync: fallback.autoSync !== false };
  }

  saveConfig(url, anonKey, autoSync = true) {
    const clean = {
      url: String(url || "").trim().replace(/\/+$/, ""),
      anonKey: String(anonKey || "").trim(),
      autoSync: Boolean(autoSync)
    };
    localStorage.setItem(this.configKey, JSON.stringify(clean));
    this._emitStatus({ state: clean.url && clean.anonKey ? "ready" : "unconfigured" });
    return this.getConfig();
  }

  // Backward-compatible API used by earlier SettingsUI versions.
  updateConfig(config = {}) {
    return this.saveConfig(
      config.url ?? config.supabaseUrl ?? "",
      config.anonKey ?? config.supabaseAnonKey ?? "",
      config.autoSync !== false
    );
  }

  isConfigured() {
    const cfg = this.getConfig();
    return Boolean(cfg.url && cfg.anonKey);
  }

  _headers() {
    const cfg = this.getConfig();
    return {
      "Content-Type": "application/json",
      apikey: cfg.anonKey,
      Authorization: `Bearer ${cfg.anonKey}`,
      Prefer: "resolution=merge-duplicates,return=representation"
    };
  }

  _readQueue() {
    try {
      const parsed = JSON.parse(localStorage.getItem(this.queueKey) || "[]");
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      return [];
    }
  }

  _writeQueue(queue) {
    try { localStorage.setItem(this.queueKey, JSON.stringify(queue)); } catch (_) {}
  }

  getPendingCount(projectId = null) {
    const queue = this._readQueue();
    return projectId ? queue.filter((item) => item.projectId === projectId).length : queue.length;
  }

  getStatus(projectId = null) {
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem(this.statusKey) || "{}"); } catch (_) {}
    const state = projectId ? saved[projectId] : saved.global;
    return {
      state: state?.state || (this.isConfigured() ? "ready" : "unconfigured"),
      syncedAt: state?.syncedAt || null,
      error: state?.error || null,
      pendingCount: this.getPendingCount(projectId)
    };
  }

  _emitStatus(status = {}) {
    const projectId = status.projectId || this._activeProjectId || this.manager?.getActiveProject?.()?.id || null;
    const payload = { ...status, projectId, pendingCount: status.pendingCount ?? this.getPendingCount(projectId) };
    try {
      const all = JSON.parse(localStorage.getItem(this.statusKey) || "{}");
      const saved = { state: payload.state || "ready", syncedAt: payload.syncedAt || null, error: payload.error || null };
      if (projectId) all[projectId] = saved;
      all.global = saved;
      localStorage.setItem(this.statusKey, JSON.stringify(all));
    } catch (_) {}
    try {
      this.onSyncStatusChange(payload);
      window.dispatchEvent(new CustomEvent("rw-cloud-sync-status", { detail: payload }));
    } catch (_) {}

    // Keep the legacy status line useful if the original settings panel is still rendered.
    const statusEl = document.getElementById("rw-cloud-status");
    if (statusEl && payload.state) {
      const labels = {
        unconfigured: "غير مهيأ", ready: "جاهز للمزامنة", queued: "توجد تغييرات بانتظار المزامنة",
        syncing: "جارٍ رفع/تنزيل بيانات المشروع…", synced: "متزامن مع السحابة", offline: "غير متصل — محفوظ محلياً",
        partial: "اكتملت المزامنة جزئياً", error: "تعذرت المزامنة"
      };
      const when = payload.syncedAt ? ` — آخر مزامنة ناجحة: ${new Date(payload.syncedAt).toLocaleString("ar-YE")}` : "";
      const pending = payload.pendingCount ? ` — معلق: ${payload.pendingCount}` : "";
      statusEl.textContent = `${labels[payload.state] || payload.state}${pending}${when}${payload.error ? ` — ${payload.error}` : ""}`;
    }
  }

  enqueueAction(action = {}) {
    if (this._suppressQueue) return null;
    const queue = this._readQueue();
    const item = {
      id: `q_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      createdAt: new Date().toISOString(),
      ...action,
      idempotencyKey: action.idempotencyKey || `idem_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
    };
    if (item.type === "project_push" && item.projectId) {
      // A project_push represents the complete latest snapshot, so older queued snapshots are redundant.
      const withoutOldSnapshots = queue.filter((entry) => !(entry.type === "project_push" && entry.projectId === item.projectId));
      withoutOldSnapshots.push(item);
      this._writeQueue(withoutOldSnapshots);
    } else if (!queue.some((entry) => entry.idempotencyKey === item.idempotencyKey)) {
      queue.push(item);
      this._writeQueue(queue);
    }
    this._emitStatus({ state: navigator.onLine ? "queued" : "offline", projectId: item.projectId });
    if (navigator.onLine && this.isConfigured() && this.getConfig().autoSync) {
      this.flushQueue().catch(() => {});
    }
    return item;
  }

  recordLedgerEntry(projectId, entry = {}) {
    if (!projectId || !this.manager) return null;
    const currentData = this.manager.getProjectData(projectId);
    const ledger = Array.isArray(currentData.ledger) ? currentData.ledger : [];
    const idempotencyKey = entry.idempotencyKey || `ldg_${entry.entryType || "tx"}_${entry.referenceId || Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    if (ledger.some((row) => row.idempotencyKey === idempotencyKey)) return null;

    const record = {
      id: `ldg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      projectId,
      entryType: entry.entryType || "adjustment",
      referenceId: entry.referenceId || null,
      subscriberId: entry.subscriberId || null,
      subscriberName: entry.subscriberName || "",
      collectorId: entry.collectorId || null,
      collectorName: entry.collectorName || "",
      debit: Number(entry.debit || 0), credit: Number(entry.credit || 0),
      balanceAfter: Number(entry.balanceAfter || 0), notes: entry.notes || "",
      createdBy: entry.createdBy || this.manager.getSession()?.userName || "النظام",
      idempotencyKey, createdAt: new Date().toISOString()
    };
    this.manager.saveProjectData(projectId, { ...currentData, ledger: [...ledger, record] });
    this.enqueueAction({
      type: "ledger_insert", projectId, idempotencyKey,
      payload: {
        id: record.id, project_id: record.projectId, entry_type: record.entryType,
        reference_id: record.referenceId, subscriber_id: record.subscriberId,
        subscriber_name: record.subscriberName, collector_id: record.collectorId,
        collector_name: record.collectorName, debit: record.debit, credit: record.credit,
        balance_after: record.balanceAfter, notes: record.notes, created_by: record.createdBy,
        idempotency_key: record.idempotencyKey, created_at: record.createdAt
      }
    });
    return record;
  }

  _cleanProject(project) {
    const collectors = (project.collectors || []).map(({ password, pass, ...collector }) => collector);
    const users = (project.users || []).map(({ password, ...user }) => user);
    const profile = { ...(project.profile || {}) };
    delete profile.adminPassword;
    const { adminPassword, ...safeProject } = project;
    return { ...safeProject, profile, users, collectors };
  }

  async _request(url, init) {
    let response;
    try {
      response = await fetch(url, init);
    } catch (error) {
      throw new Error(error?.message || "تعذر الاتصال بخدمة Supabase.");
    }
    if (!response.ok) {
      const message = await response.text().catch(() => "");
      throw new Error(message || `Supabase HTTP ${response.status}`);
    }
    return response;
  }

  _writeLocalSyncMetadata(projectId, syncedAt) {
    if (!this.manager?._readStore || !this.manager?._writeStore) return;
    try {
      const store = this.manager._readStore();
      const project = store.projects.find((item) => item.id === projectId);
      if (!project) return;
      project.data = { ...(project.data || {}), lastSyncAt: syncedAt };
      project.updatedAt = syncedAt;
      this.manager._writeStore(store);
    } catch (error) {
      console.warn("تعذر حفظ وقت المزامنة محلياً:", error);
    }
  }

  async pushProject(projectId) {
    if (!this.isConfigured()) return { ok: false, error: "يرجى إعداد Supabase أولاً." };
    if (!navigator.onLine) return { ok: false, offline: true, error: "غير متصل بالإنترنت؛ ستبقى البيانات محفوظة محلياً." };
    const project = this.manager?.getProjectById?.(projectId);
    if (!project) return { ok: false, error: "المشروع غير موجود." };

    const cfg = this.getConfig();
    const now = new Date().toISOString();
    const safe = this._cleanProject(project);
    const body = {
      id: safe.id,
      name: safe.name,
      is_demo: Boolean(safe.isDemo),
      profile: safe.profile || {},
      tariff: safe.tariff || {},
      roles: safe.roles || {},
      users: safe.users || [],
      collectors: safe.collectors || [],
      data: safe.data || {},
      version: Number(safe.version || 0) + 1,
      updated_at: now
    };

    try {
      await this._request(`${cfg.url}/rest/v1/water_projects?on_conflict=id`, {
        method: "POST", headers: this._headers(), body: JSON.stringify(body)
      });
      this._writeLocalSyncMetadata(projectId, now);
      this.lastError = null;
      this._emitStatus({ state: "synced", projectId, syncedAt: now });
      return { ok: true, syncedAt: now };
    } catch (error) {
      this.lastError = error.message;
      this._emitStatus({ state: "error", projectId, error: this.lastError });
      return { ok: false, error: this.lastError };
    }
  }

  async pullProjects(projectId = null) {
    if (!this.isConfigured()) return { ok: false, error: "يرجى إعداد Supabase أولاً." };
    if (!navigator.onLine) return { ok: false, offline: true, error: "غير متصل بالإنترنت." };
    const cfg = this.getConfig();
    const filter = projectId ? `&id=eq.${encodeURIComponent(projectId)}` : "";
    try {
      const response = await this._request(`${cfg.url}/rest/v1/water_projects?select=*${filter}`, {
        method: "GET", headers: this._headers()
      });
      const remoteProjects = await response.json();
      if (!Array.isArray(remoteProjects)) throw new Error("استجابة غير صالحة من Supabase.");
      this._lastRemoteProjects = new Map(remoteProjects.map((project) => [project.id, project]));
      if (!this.manager?._readStore || !this.manager?._writeStore) throw new Error("مدير تخزين المشاريع غير متاح.");

      const store = this.manager._readStore();
      const localMap = new Map((store.projects || []).map((project) => [project.id, project]));
      for (const remote of remoteProjects) {
        const local = localMap.get(remote.id);
        const remoteTime = Date.parse(remote.updated_at || 0) || 0;
        const localTime = Date.parse(local?.updatedAt || local?.data?.lastSyncAt || 0) || 0;
        if (local && remoteTime <= localTime) continue;

        const localCollectors = local?.collectors || [];
        const remoteCollectors = (remote.collectors || []).map((collector) => {
          const localCollector = localCollectors.find((item) => item.id === collector.id);
          return { ...collector, password: localCollector?.password || localCollector?.pass || "" };
        });
        const localUsers = local?.users || [];
        const remoteUsers = (remote.users || []).map((user) => {
          const localUser = localUsers.find((item) => item.id === user.id);
          return { ...user, ...(localUser?.password ? { password: localUser.password } : {}) };
        });
        const profile = { ...(remote.profile || local?.profile || {}) };
        if (local?.profile?.adminPassword) profile.adminPassword = local.profile.adminPassword;
        const { adminPassword: localAdminPassword, ...safeLocal } = local || {};
        const merged = {
          ...safeLocal,
          id: remote.id,
          name: remote.name || local?.name || "مشروع مياه",
          isDemo: Boolean(remote.is_demo),
          profile,
          tariff: remote.tariff || local?.tariff || {},
          roles: { ...this.manager.getDefaultRoles(), ...(local?.roles || {}), ...(remote.roles || {}) },
          users: remoteUsers,
          collectors: remoteCollectors,
          data: { ...(remote.data || {}), lastSyncAt: new Date().toISOString() },
          version: Number(remote.version || 1),
          updatedAt: remote.updated_at || new Date().toISOString()
        };
        if (localAdminPassword && !merged.adminPassword) merged.adminPassword = localAdminPassword;
        localMap.set(remote.id, merged);
      }
      store.projects = Array.from(localMap.values());
      this.manager._writeStore(store);
      const syncedAt = new Date().toISOString();
      for (const remote of remoteProjects) this._writeLocalSyncMetadata(remote.id, syncedAt);
      return { ok: true, count: remoteProjects.length, syncedAt };
    } catch (error) {
      this.lastError = error.message;
      this._emitStatus({ state: "error", projectId, error: this.lastError });
      return { ok: false, error: this.lastError };
    }
  }

  async flushQueue() {
    if (this.isSyncing) return { ok: false, error: "المزامنة قيد التنفيذ." };
    if (!this.isConfigured()) return { ok: false, error: "يرجى إعداد Supabase أولاً." };
    if (!navigator.onLine) {
      this._emitStatus({ state: "offline" });
      return { ok: false, offline: true, error: "غير متصل بالإنترنت." };
    }

    this.isSyncing = true;
    this._emitStatus({ state: "syncing" });
    try {
      const queue = this._readQueue();
      const remaining = [];
      for (const item of queue) {
        let result = { ok: true };
        if (item.type === "ledger_insert") {
          try {
            await this._request(`${this.getConfig().url}/rest/v1/accounting_ledger?on_conflict=idempotency_key`, {
              method: "POST", headers: this._headers(), body: JSON.stringify(item.payload)
            });
          } catch (error) { result = { ok: false, error: error.message }; }
        } else if (item.type === "project_push" && item.projectId) {
          result = await this.pushProject(item.projectId);
        }
        if (!result.ok) remaining.push(item);
      }
      this._writeQueue(remaining);
      const activeProject = this.manager?.getActiveProject?.();
      const state = remaining.length ? "partial" : "synced";
      const syncedAt = remaining.length ? null : new Date().toISOString();
      this._emitStatus({ state, projectId: activeProject?.id, pendingCount: remaining.length, syncedAt });
      return { ok: remaining.length === 0, pendingCount: remaining.length, error: remaining.length ? "بعض العمليات لا تزال معلقة." : null };
    } catch (error) {
      this.lastError = error.message;
      this._emitStatus({ state: "error", error: this.lastError });
      return { ok: false, error: this.lastError };
    } finally {
      this.isSyncing = false;
    }
  }

  async syncNow(projectId = null) {
    if (!this.isConfigured()) {
      const result = { ok: false, error: "يرجى إدخال رابط ومفتاح Supabase أولاً." };
      this._emitStatus({ state: "unconfigured", error: result.error, projectId });
      return result;
    }
    if (!navigator.onLine) {
      const result = { ok: false, offline: true, error: "لا يوجد اتصال بالإنترنت؛ العمليات محفوظة محلياً." };
      this._emitStatus({ state: "offline", error: result.error, projectId });
      return result;
    }
    if (this.isSyncing) return { ok: false, error: "المزامنة قيد التنفيذ." };

    this.isSyncing = true;
    this._activeProjectId = projectId || this.manager?.getActiveProject?.()?.id || null;
    this._emitStatus({ state: "syncing", projectId: this._activeProjectId });
    try {
      // Pull first so a newer change from another device is merged before a local snapshot is uploaded.
      const pulled = await this.pullProjects(this._activeProjectId);
      if (!pulled.ok) throw new Error(pulled.error || "تعذر تنزيل بيانات المشروع.");
      const queued = await this._flushQueueWhileLocked();
      if (!queued.ok) throw new Error(queued.error || "تعذر رفع التغييرات المعلقة.");
      const project = this._activeProjectId ? this.manager?.getProjectById?.(this._activeProjectId) : null;
      if (project) {
        const pushed = await this.pushProject(project.id);
        if (!pushed.ok) throw new Error(pushed.error || "تعذر رفع بيانات المشروع.");
      }
      const syncedAt = new Date().toISOString();
      this.lastError = null;
      this._emitStatus({ state: "synced", projectId: this._activeProjectId, syncedAt, pendingCount: this.getPendingCount(this._activeProjectId) });
      return { ok: true, count: pulled.count, syncedAt };
    } catch (error) {
      this.lastError = error.message;
      this._emitStatus({ state: "error", projectId: this._activeProjectId, error: this.lastError });
      return { ok: false, error: this.lastError };
    } finally {
      this.isSyncing = false;
    }
  }

  // Internal queue drain for syncNow, which already owns the isSyncing lock.
  async _flushQueueWhileLocked() {
    const queue = this._readQueue();
    const remaining = [];
    for (const item of queue) {
      let result = { ok: true };
      if (item.type === "ledger_insert") {
        try {
          await this._request(`${this.getConfig().url}/rest/v1/accounting_ledger?on_conflict=idempotency_key`, {
            method: "POST", headers: this._headers(), body: JSON.stringify(item.payload)
          });
        } catch (error) { result = { ok: false, error: error.message }; }
      } else if (item.type === "project_push" && item.projectId) {
        result = await this.pushProject(item.projectId);
      }
      if (!result.ok) remaining.push(item);
    }
    this._writeQueue(remaining);
    return { ok: remaining.length === 0, pendingCount: remaining.length, error: remaining.length ? "بعض العمليات لا تزال معلقة." : null };
  }

  _bindNetworkEvents() {
    if (this._bound || typeof window === "undefined") return;
    this._bound = true;
    window.addEventListener("online", () => {
      if (this.isConfigured() && this.getConfig().autoSync) this.syncNow().catch(() => {});
    });
    window.addEventListener("offline", () => this._emitStatus({ state: "offline" }));
    window.addEventListener("storage", (event) => {
      if (event.key === "rw_projects_store_v1" && this.isConfigured() && this.getConfig().autoSync && navigator.onLine) {
        clearTimeout(this._storageSyncTimer);
        this._storageSyncTimer = setTimeout(() => this.syncNow().catch(() => {}), 800);
      }
    });
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible" && this.isConfigured() && this.getConfig().autoSync && navigator.onLine) {
        this.syncNow().catch(() => {});
      }
    });
    this._pollTimer = setInterval(() => {
      if (document.visibilityState === "visible" && this.isConfigured() && this.getConfig().autoSync && navigator.onLine && !this.isSyncing) {
        this.syncNow().catch(() => {});
      }
    }, 60000);
  }
}

window.CloudSyncEngine = CloudSyncEngine;
