/**
 * محرك المزامنة السحابية (Supabase) ودفتر الأستاذ المحاسبي (Ledger)
 * يدعم العمل دون إنترنت (Offline-First)، طابور العمليات، منع التكرار، والمزامنة التزايدية
 */

class CloudSyncEngine {
  constructor(manager, options = {}) {
    this.manager = manager;
    this.configKey = "rw_supabase_config_v1";
    this.queueKey = "rw_cloud_sync_queue_v1";
    this.onSyncStatusChange = typeof options.onSyncStatusChange === "function"
      ? options.onSyncStatusChange
      : () => {};
    this.isSyncing = false;
    this.lastError = null;
    this._bindNetworkEvents();
  }

  getConfig() {
    try {
      const raw = localStorage.getItem(this.configKey);
      const parsed = raw ? JSON.parse(raw) : null;
      if (parsed && parsed.url && parsed.anonKey) {
        return {
          url: String(parsed.url).trim().replace(/\/+$/, ""),
          anonKey: String(parsed.anonKey).trim(),
          autoSync: parsed.autoSync !== false
        };
      }
    } catch (_) {}

    if (window.SUPABASE_CONFIG && window.SUPABASE_CONFIG.url && window.SUPABASE_CONFIG.anonKey) {
      return {
        url: String(window.SUPABASE_CONFIG.url).trim().replace(/\/+$/, ""),
        anonKey: String(window.SUPABASE_CONFIG.anonKey).trim(),
        autoSync: window.SUPABASE_CONFIG.autoSync !== false
      };
    }

    return { url: "", anonKey: "", autoSync: true };
  }

  saveConfig(url, anonKey, autoSync = true) {
    const clean = {
      url: String(url || "").trim().replace(/\/+$/, ""),
      anonKey: String(anonKey || "").trim(),
      autoSync: Boolean(autoSync)
    };
    localStorage.setItem(this.configKey, JSON.stringify(clean));
    this.onSyncStatusChange({ state: "configured", config: clean });
    return clean;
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
      const raw = localStorage.getItem(this.queueKey);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      return [];
    }
  }

  _writeQueue(queue) {
    localStorage.setItem(this.queueKey, JSON.stringify(queue));
  }

  getPendingCount() {
    return this._readQueue().length;
  }

  enqueueAction(action) {
    const queue = this._readQueue();
    const item = {
      id: `q_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      idempotencyKey: action.idempotencyKey || `idem_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      createdAt: new Date().toISOString(),
      ...action
    };
    const exists = queue.some((x) => x.idempotencyKey === item.idempotencyKey);
    if (!exists) {
      queue.push(item);
      this._writeQueue(queue);
    }
    this.onSyncStatusChange({ state: "queued", pendingCount: queue.length });
    if (navigator.onLine && this.isConfigured() && this.getConfig().autoSync) {
      this.flushQueue().catch(() => {});
    }
    return item;
  }

  recordLedgerEntry(projectId, entry = {}) {
    if (!projectId || !this.manager) return null;
    const currentData = this.manager.getProjectData(projectId);
    const ledger = Array.isArray(currentData.ledger) ? currentData.ledger : [];
    const idempotencyKey =
      entry.idempotencyKey ||
      `ldg_${entry.entryType || "tx"}_${entry.referenceId || Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

    if (ledger.some((row) => row.idempotencyKey === idempotencyKey)) {
      return null;
    }

    const record = {
      id: `ldg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      projectId,
      entryType: entry.entryType || "adjustment",
      referenceId: entry.referenceId || null,
      subscriberId: entry.subscriberId || null,
      subscriberName: entry.subscriberName || "",
      collectorId: entry.collectorId || null,
      collectorName: entry.collectorName || "",
      debit: Number(entry.debit || 0),
      credit: Number(entry.credit || 0),
      balanceAfter: Number(entry.balanceAfter || 0),
      notes: entry.notes || "",
      createdBy: entry.createdBy || this.manager.getSession()?.userName || "النظام",
      idempotencyKey,
      createdAt: new Date().toISOString()
    };

    this.manager.saveProjectData(projectId, {
      ...currentData,
      ledger: [...ledger, record]
    });

    this.enqueueAction({
      type: "ledger_insert",
      idempotencyKey,
      payload: {
        id: record.id,
        project_id: record.projectId,
        entry_type: record.entryType,
        reference_id: record.referenceId,
        subscriber_id: record.subscriberId,
        subscriber_name: record.subscriberName,
        collector_id: record.collectorId,
        collector_name: record.collectorName,
        debit: record.debit,
        credit: record.credit,
        balance_after: record.balanceAfter,
        notes: record.notes,
        created_by: record.createdBy,
        idempotency_key: record.idempotencyKey,
        created_at: record.createdAt
      }
    });

    return record;
  }

  async pushProject(projectId) {
    if (!this.isConfigured() || !navigator.onLine) {
      return { ok: false, offline: !navigator.onLine, error: "غير متصل أو لم يتم إعداد Supabase." };
    }
    const cfg = this.getConfig();
    const pm = this.manager?.projectManager || this.manager;
const list = Array.isArray(pm?.projects)
  ? pm.projects
  : Array.isArray(this.manager?.projects)
    ? this.manager.projects
    : [];
const proj =
  (typeof pm?.getProjectById === "function"
    ? pm.getProjectById(projectId)
    : list.find((p) => p && (p.id === projectId || p.projectId === projectId))) ||
  (typeof pm?.getActiveProject === "function"
    ? pm.getActiveProject()
    : pm?.activeProject || null);

    if (!proj) return { ok: false, error: "المشروع غير موجود." };

    const sanitizedCollectors = (proj.collectors || []).map((c) => {
      const { password, pass, ...rest } = c;
      return rest;
    });

    const sanitizedUsers = (proj.users || []).map((u) => {
      const { password, ...rest } = u;
      return rest;
    });

    const body = {
      id: proj.id,
      name: proj.name,
      is_demo: Boolean(proj.isDemo),
      profile: proj.profile || {},
      tariff: proj.tariff || {},
      roles: proj.roles || {},
      users: sanitizedUsers,
      collectors: sanitizedCollectors,
      data: proj.data || {},
      version: Number(proj.version || 1) + 1,
      updated_at: new Date().toISOString()
    };

    const res = await fetch(`${cfg.url}/rest/v1/water_projects?on_conflict=id`, {
      method: "POST",
      headers: this._headers(),
      body: JSON.stringify(body)
    });

    if (!res.ok) {
      const txt = await res.text();
      return { ok: false, error: txt || `HTTP ${res.status}` };
    }

    const nowIso = new Date().toISOString();
    const curData = this.manager.getProjectData(proj.id);
    this.manager.saveProjectData(proj.id, { ...curData, lastSyncAt: nowIso });
    return { ok: true, syncedAt: nowIso };
  }

  async pullProjects() {
    if (!this.isConfigured() || !navigator.onLine) {
      return { ok: false, offline: !navigator.onLine, error: "غير متصل أو لم يتم إعداد Supabase." };
    }
    const cfg = this.getConfig();
let res;
try {
  res = await fetch(`${cfg.url}/rest/v1/water_projects?select=*`, {
    method: "GET",
    headers: this._headers()
  });
} catch (err) {
  return { ok: false, error: err?.message || "Failed to fetch" };
}


    if (!res.ok) {
      const txt = await res.text();
      return { ok: false, error: txt || `HTTP ${res.status}` };
    }

    const remoteProjects = await res.json();
    if (!Array.isArray(remoteProjects) || remoteProjects.length === 0) {
      return { ok: true, count: 0 };
    }

    const store = this.manager._readStore();
    const localMap = new Map((store.projects || []).map((p) => [p.id, p]));

    for (const rp of remoteProjects) {
      const localProj = localMap.get(rp.id);
      const remoteTime = new Date(rp.updated_at || 0).getTime();
      const localTime = new Date(localProj?.updatedAt || localProj?.data?.lastSyncAt || 0).getTime();

      const mergedCollectors = (rp.collectors || []).map((rc) => {
        const localCol = (localProj?.collectors || []).find((lc) => lc.id === rc.id);
        return {
          ...rc,
          password: localCol?.password || rc.password || ""
        };
      });

      const mergedProj = {
        ...(localProj || {}),
        id: rp.id,
        name: rp.name || localProj?.name || "مشروع مياه",
        isDemo: Boolean(rp.is_demo),
        profile: rp.profile || localProj?.profile || {},
        tariff: rp.tariff || localProj?.tariff || {},
        roles: {
          ...this.manager.getDefaultRoles(),
          ...(localProj?.roles || {}),
          ...(rp.roles || {})
        },
        users: rp.users || localProj?.users || [],
        collectors: mergedCollectors,
        data: {
          ...(localProj?.data || {}),
          ...(rp.data || {}),
          lastSyncAt: new Date().toISOString()
        },
        version: Number(rp.version || 1),
        updatedAt: rp.updated_at || new Date().toISOString()
      };

      if (!localProj || remoteTime >= localTime) {
        localMap.set(rp.id, mergedProj);
      }
    }

    store.projects = Array.from(localMap.values());
    this.manager._writeStore(store);
    return { ok: true, count: remoteProjects.length };
  }

  async flushQueue() {
    if (this.isSyncing || !this.isConfigured() || !navigator.onLine) {
      return { ok: false };
    }
    this.isSyncing = true;
    this.lastError = null;
    this.onSyncStatusChange({ state: "syncing", pendingCount: this.getPendingCount() });

    try {
      const cfg = this.getConfig();
      const queue = this._readQueue();
      const remaining = [];

      for (const item of queue) {
        try {
          if (item.type === "ledger_insert") {
            const res = await fetch(`${cfg.url}/rest/v1/accounting_ledger?on_conflict=idempotency_key`, {
              method: "POST",
              headers: this._headers(),
              body: JSON.stringify(item.payload)
            });
            if (!res.ok) remaining.push(item);
          } else if (item.type === "project_push" && item.projectId) {
            const pushed = await this.pushProject(item.projectId);
            if (!pushed.ok) remaining.push(item);
          }
        } catch (_) {
          remaining.push(item);
        }
      }

      this._writeQueue(remaining);

     const pm = this.manager?.projectManager || this.manager;
const activeProj =
  typeof pm?.getActiveProject === "function"
    ? pm.getActiveProject()
    : (pm?.activeProject || null);

      if (activeProj) {
        await this.pushProject(activeProj.id);
      }

      this.onSyncStatusChange({
        state: remaining.length === 0 ? "synced" : "partial",
        pendingCount: remaining.length,
        syncedAt: new Date().toISOString()
      });
      return { ok: true, pendingCount: remaining.length };
    } catch (err) {
      this.lastError = err?.message || "خطأ أثناء المزامنة";
      this.onSyncStatusChange({ state: "error", error: this.lastError, pendingCount: this.getPendingCount() });
      return { ok: false, error: this.lastError };
    } finally {
      this.isSyncing = false;
    }
  }

  async syncNow() {
    if (!this.isConfigured()) {
      return { ok: false, error: "يرجى إدخال رابط ومفتاح Supabase أولاً." };
    }
    if (!navigator.onLine) {
      return { ok: false, error: "لا يوجد اتصال بالإنترنت حالياً؛ العمليات محفوظة محلياً." };
    }
    await this.flushQueue();
    const pulled = await this.pullProjects();
    const pm = this.manager?.projectManager || this.manager;
const activeProj =
  typeof pm?.getActiveProject === "function"
    ? pm.getActiveProject()
    : (pm?.activeProject || null);

    if (activeProj) {
      await this.pushProject(activeProj.id);
    }
    return pulled;
  }

  _bindNetworkEvents() {
    window.addEventListener("online", () => {
      if (this.isConfigured() && this.getConfig().autoSync) {
        this.syncNow().catch(() => {});
      }
    });
  }
}

window.CloudSyncEngine = CloudSyncEngine;
