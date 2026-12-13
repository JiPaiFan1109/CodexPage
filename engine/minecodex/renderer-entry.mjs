import { openRendererWork } from './renderer-work.mjs';
import { loadRuntimeMedia } from './runtime-media.mjs';

export function createRendererEntry(document, contract) {
  let active;
  let pending;

  return Object.freeze({
    async apply(work, options = {}) {
      pending?.abort();
      const controller = new AbortController();
      pending = controller;
      const root = document.createElement('div');
      try {
        const { openAsset, ...sceneOptions } = options;
        if (openAsset) sceneOptions.loadAsset = async (id, signal) =>
          loadRuntimeMedia(document.defaultView, await openAsset(id), signal);
        const live = await openRendererWork(work, root, contract, { ...sceneOptions, signal: controller.signal });
        if (!live) return false;
        if (pending !== controller || controller.signal.aborted) {
          live.dispose();
          return false;
        }
        active?.dispose();
        active = live;
        return true;
      } catch (error) {
        if (!controller.signal.aborted) throw error;
        return false;
      } finally {
        if (pending === controller) pending = undefined;
      }
    },
    refresh() { active?.refresh(); },
    dispose() {
      pending?.abort();
      pending = undefined;
      active?.dispose();
      active = undefined;
    },
  });
}
