/* Hook cloud engine to project timestamps and settings changes */
(function () {
  const originalSaveProjectData = window.RuralWaterManager?.prototype?.saveProjectData;
  if (!originalSaveProjectData) return;

  window.RuralWaterManager.prototype.saveProjectData = function (projectId, nextData) {
    const result = originalSaveProjectData.call(this, projectId, nextData);
    if (result && window.cloudSync?.isConfigured?.() && window.cloudSync?.getConfig?.().autoSync) {
      window.cloudSync.enqueueAction({ type: "project_push", projectId, idempotencyKey: `proj_${projectId}_${new Date().toISOString()}` });
    }
    return result;
  };

  window.RuralWaterManager.prototype.updateProjectSettings = function (projectId, updates = {}) {
    const store = this._readStore();
    const index = store.projects.findIndex((project) => project.id === projectId);
    if (index === -1) return { ok: false, error: "المشروع غير موجود." };
    const current = store.projects[index];
    store.projects[index] = {
      ...current,
      name: typeof updates.name === "string" && updates.name.trim() ? updates.name.trim() : (updates.profile?.title || current.name),
      profile: { ...(current.profile || {}), ...(updates.profile || {}) },
      tariff: { ...(current.tariff || {}), ...(updates.tariff || {}) },
      roles: { ...(current.roles || {}), ...(updates.roles || {}) },
      users: Array.isArray(updates.users) ? updates.users : (current.users || []),
      collectors: Array.isArray(updates.collectors) ? updates.collectors : (current.collectors || []),
      updatedAt: new Date().toISOString()
    };
    this._writeStore(store);
    if (window.cloudSync?.isConfigured?.() && window.cloudSync?.getConfig?.().autoSync) {
      window.cloudSync.enqueueAction({ type: "project_push", projectId, idempotencyKey: `settings_${projectId}_${Date.now()}` });
    }
    return { ok: true, project: store.projects[index] };
  };
})();
