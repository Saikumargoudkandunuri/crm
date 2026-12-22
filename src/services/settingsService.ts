import { CRMSettings, SavedView } from '../types/domain';
import { makeId } from '../utils/format';
import { loadDb, mutateDb } from './storage';

export const settingsService = {
  getSettings(): CRMSettings {
    return loadDb().settings;
  },

  updateSettings(patch: Partial<CRMSettings>): CRMSettings {
    let next!: CRMSettings;
    mutateDb((d) => {
      d.settings = { ...d.settings, ...patch };
      next = d.settings;
    });
    return next;
  },

  addSavedView(view: Omit<SavedView, 'id'>): SavedView {
    const created: SavedView = { ...view, id: makeId('view') };
    mutateDb((d) => {
      d.savedViews.push(created);
    });
    return created;
  },

  deleteSavedView(id: string): void {
    mutateDb((d) => {
      d.savedViews = d.savedViews.filter((v) => v.id !== id);
    });
  },
};
