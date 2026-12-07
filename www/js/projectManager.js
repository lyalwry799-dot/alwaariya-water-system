/**
 * مدير المشاريع والبيانات والصلاحيات والجلسات
 * يدعم تعدد المشاريع، عزل البيانات، صلاحيات الأدوار، ومصادقة المحصلين وتقييدهم بالقرى
 */

class RuralWaterManager {
  constructor() {
    this.storageKey = "rw_projects_store_v1";
    this.activeProjectKey = "rw_active_project_v1";
    this.sessionKey = "rw_current_session_v1";
    this.initStore();
  }

  getDefaultRoles() {
    return {
      admin: {
        id: "admin",
        label: "مدير",
        permissions: {
          canManageSettings: true,
          canManageUsers: true,
          canEnterReadings: true,
          canCollectPayments: true,
          canApproveDeposits: true
        }
      },
      accountant: {
        id: "accountant",
        label: "محاسب",
        permissions: {
          canManageSettings: false,
          canManageUsers: false,
          canEnterReadings: false,
          canCollectPayments: true,
          canApproveDeposits: true
        }
      },
      collector: {
        id: "collector",
        label: "محصل",
        permissions: {
          canManageSettings: false,
          canManageUsers: false,
          canEnterReadings: true,
          canCollectPayments: true,
          canApproveDeposits: false
        }
      }
    };
  }

  createDefaultProject(id = "proj_default", name = "مشروع المياه الرئيسي", isDemo = false) {
    return {
      id,
      name,
      isDemo,
      profile: {
        title: name,
        currency: "ريال",
        village: ""
      },
      tariff: {
        pricePerCubicMeter: 200,
        fixedSubscriptionEnabled: false,
        fixedSubscriptionAmount: 0
      },
      roles: this.getDefaultRoles(),
      users: [
        {
          id: "usr_admin",
          name: "مدير",
          roleId: "admin"
        }
      ],
      collectors: [],
      data: {
        subscribers: [],
        readings: [],
        collections: [],
        deposits: [],
        expenses: [],
        syncQueue: [],
        lastSyncAt: null
      }
    };
  }

  initStore() {
    try {
      const raw = localStorage.getItem(this.storageKey);
      let store = raw ? JSON.parse(raw) : null;

      if (!store || typeof store !== "object" || !Array.isArray(store.projects) || store.projects.length === 0) {
        const defaultProj = this.createDefaultProject("proj_default", "مشروع المياه الرئيسي", false);
        store = {
          projects: [defaultProj]
        };
        localStorage.setItem(this.storageKey, JSON.stringify(store));
      } else {
        const defaultRoles = this.getDefaultRoles();
        store.projects = store.projects.map((proj) => ({
          ...proj,
          roles: {
            ...defaultRoles,
            ...(proj.roles || {})
          },
          users: Array.isArray(proj.users) && proj.users.length > 0
            ? proj.users
            : [{ id: "usr_admin", name: "مدير", roleId: "admin" }],
          collectors: Array.isArray(proj.collectors) ? proj.collectors : [],
          data: {
            subscribers: Array.isArray(proj.data?.subscribers) ? proj.data.subscribers : [],
            readings: Array.isArray(proj.data?.readings) ? proj.data.readings : [],
            collections: Array.isArray(proj.data?.collections) ? proj.data.collections : [],
            deposits: Array.isArray(proj.data?.deposits) ? proj.data.deposits : [],
            expenses: Array.isArray(proj.data?.expenses) ? proj.data.expenses : [],
            syncQueue: Array.isArray(proj.data?.syncQueue) ? proj.data.syncQueue : [],
            lastSyncAt: proj.data?.lastSyncAt || null
          }
        }));
        localStorage.setItem(this.storageKey, JSON.stringify(store));
      }

      const activeId = this.getActiveProjectId();
      if (!activeId || !store.projects.some((p) => p.id === activeId)) {
        this.setActiveProjectId(store.projects[0].id);
      }

      if (!this.getSession()) {
        const currentProj = this.getActiveProject() || store.projects[0];
        const adminUser = currentProj?.users?.find((u) => u.roleId === "admin");
        this.setSession({
          userId: adminUser?.id || "usr_admin",
          userName: adminUser?.name || "مدير",
          roleId: "admin",
          collectorId: null,
          isLockedCollector: false
        });
      }
    } catch (err) {
      console.error("خطأ في تهيئة مخزن المشاريع:", err);
    }
  }

  _readStore() {
    try {
      const raw = localStorage.getItem(this.storageKey);
      const parsed = raw ? JSON.parse(raw) : null;
      if (parsed && Array.isArray(parsed.projects)) {
        return parsed;
      }
    } catch (_) {}
    const fallback = { projects: [this.createDefaultProject()] };
    this._writeStore(fallback);
    return fallback;
  }

  _writeStore(store) {
    localStorage.setItem(this.storageKey, JSON.stringify(store));
  }

  getProjects() {
    return this._readStore().projects || [];
  }

  getActiveProjectId() {
    try {
      return localStorage.getItem(this.activeProjectKey) || "";
    } catch (_) {
      return "";
    }
  }

  setActiveProjectId(projectId) {
    try {
      localStorage.setItem(this.activeProjectKey, String(projectId || ""));
    } catch (_) {}
  }

  getActiveProject() {
    const projects = this.getProjects();
    if (!projects.length) return null;
    const activeId = this.getActiveProjectId();
    return projects.find((p) => p.id === activeId) || projects[0];
  }

  getProjectById(projectId) {
    return this.getProjects().find((p) => p.id === projectId) || null;
  }

  getProjectData(projectId) {
    const proj = this.getProjectById(projectId) || this.getActiveProject();
    if (!proj) {
      return {
        subscribers: [],
        readings: [],
        collections: [],
        deposits: [],
        expenses: [],
        syncQueue: [],
        lastSyncAt: null
      };
    }
    return {
      subscribers: Array.isArray(proj.data?.subscribers) ? proj.data.subscribers : [],
      readings: Array.isArray(proj.data?.readings) ? proj.data.readings : [],
      collections: Array.isArray(proj.data?.collections) ? proj.data.collections : [],
      deposits: Array.isArray(proj.data?.deposits) ? proj.data.deposits : [],
      expenses: Array.isArray(proj.data?.expenses) ? proj.data.expenses : [],
      syncQueue: Array.isArray(proj.data?.syncQueue) ? proj.data.syncQueue : [],
      lastSyncAt: proj.data?.lastSyncAt || null
    };
  }

    saveProjectData(projectId, nextData) {
    const store = this._readStore();
    const idx = store.projects.findIndex((p) => p.id === projectId);
    if (idx === -1) return false;

    const prevData = store.projects[idx].data || {};
    const nowIso = new Date().toISOString();
    store.projects[idx].data = {
      ...prevData,
      ...nextData,
      ledger: Array.isArray(nextData.ledger) ? nextData.ledger : (prevData.ledger || [])
    };
    store.projects[idx].updatedAt = nowIso;
    this._writeStore(store);

    if (window.cloudSync && window.cloudSync.isConfigured() && window.cloudSync.getConfig().autoSync) {
      window.cloudSync.enqueueAction({
        type: "project_push",
        projectId,
        idempotencyKey: `proj_${projectId}_${nowIso}`
      });
    }
    return true;
  }


  updateProjectSettings(projectId, updates = {}) {
    const store = this._readStore();
    const idx = store.projects.findIndex((p) => p.id === projectId);
    if (idx === -1) return false;

    const current = store.projects[idx];
    store.projects[idx] = {
      ...current,
      name: typeof updates.name === "string" && updates.name.trim() ? updates.name.trim() : current.name,
      profile: {
        ...(current.profile || {}),
        ...(updates.profile || {})
      },
      tariff: {
        ...(current.tariff || {}),
        ...(updates.tariff || {})
      },
      roles: {
        ...(current.roles || {}),
        ...(updates.roles || {})
      },
      users: Array.isArray(updates.users) ? updates.users : (current.users || []),
      collectors: Array.isArray(updates.collectors) ? updates.collectors : (current.collectors || [])
    };

    if (updates.profile?.title && !updates.name) {
      store.projects[idx].name = updates.profile.title;
    }

    this._writeStore(store);
    return true;
  }

  createProject(name, isDemo = false) {
    const store = this._readStore();
    const cleanName = String(name || "").trim() || "مشروع جديد";
    const id = `proj_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const newProj = this.createDefaultProject(id, cleanName, Boolean(isDemo));
    store.projects.push(newProj);
    this._writeStore(store);
    this.setActiveProjectId(id);
    return newProj;
  }

  getSession() {
    try {
      const raw = localStorage.getItem(this.sessionKey);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object" || !parsed.roleId) return null;
      return parsed;
    } catch (_) {
      return null;
    }
  }

  setSession(sessionObj) {
    try {
      if (!sessionObj) {
        localStorage.removeItem(this.sessionKey);
        return;
      }
      localStorage.setItem(this.sessionKey, JSON.stringify(sessionObj));
    } catch (_) {}
  }

  logoutSession() {
    try {
      localStorage.removeItem(this.sessionKey);
    } catch (_) {}
  }
getUnifiedSyncEmail() {
  try {
    const stored = String(localStorage.getItem("rw_unified_sync_email_v1") || "").trim().toLowerCase();
    if (stored) return stored;

    const activeProj = this.getActiveProject();
    const fromProfile = String(activeProj?.profile?.syncEmail || "").trim().toLowerCase();
    return fromProfile;
  } catch (_) {
    return "";
  }
}
setUnifiedSyncEmail(email, projectId = null) {
  const cleanEmail = String(email || "").trim().toLowerCase();
  try {
    if (cleanEmail) {
      localStorage.setItem("rw_unified_sync_email_v1", cleanEmail);
    } else {
      localStorage.removeItem("rw_unified_sync_email_v1");
    }
  } catch (_) {}

  const targetProj = projectId ? this.getProjectById(projectId) : this.getActiveProject();
  if (targetProj && typeof this.updateProjectSettings === "function") {
    this.updateProjectSettings(targetProj.id, {
      profile: {
        ...(targetProj.profile || {}),
        syncEmail: cleanEmail
      }
    });
  }
  return cleanEmail;
}

  authenticateCollector(username, password, projectId = null) {
    const cleanUser = String(username || "").trim();
    const cleanPass = String(password || "").trim();

    if (!cleanUser || !cleanPass) {
      return {
        ok: false,
        error: "يرجى إدخال اسم المستخدم وكلمة المرور."
      };
    }

    const targetProject = projectId ? this.getProjectById(projectId) : this.getActiveProject();
    if (!targetProject) {
      return {
        ok: false,
        error: "المشروع المحدد غير موجود."
      };
    }

    const collectors = Array.isArray(targetProject.collectors) ? targetProject.collectors : [];
    const matchedCollector = collectors.find((c) => {
      const cUser = String(c.username || c.user || "").trim();
      const cPass = String(c.password || c.pass || "").trim();
      const isActive = c.active !== false;
      return isActive && cUser.toLowerCase() === cleanUser.toLowerCase() && cPass === cleanPass;
    });

    if (!matchedCollector) {
      return {
        ok: false,
        error: "بيانات الدخول غير صحيحة أو الحساب غير مفعل في هذا المشروع."
      };
    }

    this.setActiveProjectId(targetProject.id);
    this.setSession({
      userId: matchedCollector.id || `col_${Date.now()}`,
      userName: matchedCollector.name || matchedCollector.username || cleanUser,
      roleId: "collector",
      collectorId: matchedCollector.id || null,
      isLockedCollector: true
    });

    return {
      ok: true,
      collector: matchedCollector
    };
  }

  getActiveCollector(project = null, session = null) {
    const proj = project || this.getActiveProject();
    const sess = session || this.getSession();
    if (!proj || !sess || sess.roleId !== "collector") return null;

    const collectors = Array.isArray(proj.collectors) ? proj.collectors : [];
    return (
      collectors.find(
        (c) =>
          (sess.collectorId && c.id === sess.collectorId) ||
          (sess.userId && c.id === sess.userId) ||
          (sess.userName && String(c.name || "").trim() === String(sess.userName).trim())
      ) || null
    );
  }

  filterSubscribersForSession(subscribers = [], project = null, session = null) {
    const list = Array.isArray(subscribers) ? subscribers : [];
    const proj = project || this.getActiveProject();
    const sess = session || this.getSession();

    if (!proj || !sess || sess.roleId !== "collector") {
      return list;
    }

    const collector = this.getActiveCollector(proj, sess);
    const villages = Array.isArray(collector?.villages)
      ? collector.villages.map((v) => String(v || "").trim()).filter(Boolean)
      : [];

    if (!villages.length) {
      return list;
    }

    return list.filter((sub) => {
      const subVillage = String(sub.village || "").trim();
      return villages.includes(subVillage);
    });
  }

  hasPermission(permissionKey, project = this.getActiveProject(), session = this.getSession()) {
    if (!project || !session) return false;
    const role = project.roles?.[session.roleId];
    return Boolean(role?.permissions?.[permissionKey]);
  }    addCollector(projectId, collectorInput = {}) {
    const name = String(collectorInput.name || "").trim();
    if (!name) {
      return { ok: false, error: "يرجى إدخال اسم المحصل." };
    }

    const store = this._readStore();
    const idx = store.projects.findIndex((p) => p.id === projectId);
    if (idx === -1) {
      return { ok: false, error: "المشروع غير موجود." };
    }

    const project = store.projects[idx];
    const collectors = Array.isArray(project.collectors) ? project.collectors : [];
    const newCollector = {
      id: `col_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name,
      phone: String(collectorInput.phone || "").trim(),
      username: String(collectorInput.username || "").trim(),
      password: String(collectorInput.password || "").trim(),
      villages: Array.isArray(collectorInput.villages) ? collectorInput.villages : [],
      active: collectorInput.active !== false
    };

    project.collectors = [...collectors, newCollector];
    this._writeStore(store);

    return {
      ok: true,
      collector: newCollector,
      project: store.projects[idx]
    };
  }

  updateCollector(projectId, collectorId, updates = {}) {
    const store = this._readStore();
    const idx = store.projects.findIndex((p) => p.id === projectId);
    if (idx === -1) {
      return { ok: false, error: "المشروع غير موجود." };
    }

    const project = store.projects[idx];
    const collectors = Array.isArray(project.collectors) ? project.collectors : [];
    const colIdx = collectors.findIndex((c) => c.id === collectorId);
    if (colIdx === -1) {
      return { ok: false, error: "المحصل غير موجود." };
    }

    const nextName = updates.name !== undefined ? String(updates.name).trim() : collectors[colIdx].name;
    if (!nextName) {
      return { ok: false, error: "يرجى إدخال اسم المحصل." };
    }

    collectors[colIdx] = {
      ...collectors[colIdx],
      ...updates,
      name: nextName,
      villages: Array.isArray(updates.villages) ? updates.villages : (collectors[colIdx].villages || [])
    };

    project.collectors = collectors;
    this._writeStore(store);

    return {
      ok: true,
      collector: collectors[colIdx],
      project: store.projects[idx]
    };
  }

  deleteCollector(projectId, collectorId) {
    const store = this._readStore();
    const idx = store.projects.findIndex((p) => p.id === projectId);
    if (idx === -1) {
      return { ok: false, error: "المشروع غير موجود." };
    }

    const project = store.projects[idx];
    const collectors = Array.isArray(project.collectors) ? project.collectors : [];
    project.collectors = collectors.filter((c) => c.id !== collectorId);
    this._writeStore(store);

    return {
      ok: true,
      project: store.projects[idx]
    };
  }

  calculateBill(prevReading, currReading, project = null) {
    const proj = project || this.getActiveProject();
    const prev = Math.max(0, Number(prevReading ?? 0));
    const curr = Math.max(0, Number(currReading ?? 0));
    const consumption = Math.max(0, curr - prev);
    const rate = Number(proj?.tariff?.pricePerCubicMeter ?? 200);
    const fixedEnabled = Boolean(proj?.tariff?.fixedSubscriptionEnabled);
    const fixedAmount = fixedEnabled ? Number(proj?.tariff?.fixedSubscriptionAmount ?? 0) : 0;
    const meterAmount = consumption * rate;
    const totalAmount = meterAmount + fixedAmount;

    return {
      consumption,
      meterAmount,
      fixedAmount,
      totalAmount
    };
  }
}

window.RuralWaterManager = RuralWaterManager;

  
