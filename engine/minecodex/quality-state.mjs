import path from 'node:path';
import { lstat } from 'node:fs/promises';
import { readStateFile, updateStateFile } from './state-file.mjs';

const modes = ['auto', 'fine', 'balanced', 'eco'];
const reasons = ['sampling', 'stable', 'testing', 'recovering', 'relief', 'retained', 'static', 'reduced'];
const legacy = { mode: 'fine', revision: 'initial' };

// Preferences belong to this installation. Never put them in an exported work.
export function createQualityChannel(stateRoot, now = Date.now) {
  const settings = path.join(stateRoot, 'animation-quality.json');
  const status = path.join(stateRoot, 'animation-quality-status.json');
  let previous = legacy, published, stamp;
  return {
    async read() {
      try {
        const info = await lstat(settings, { bigint: true });
        const next = `${info.ino}/${info.mtimeNs}/${info.size}`;
        if (stamp === next) return previous;
        const value = await readStateFile(settings, 4096);
        if (value?.schema === 1 && modes.includes(value.mode) && typeof value.revision === 'string' &&
            /^(initial|[a-f0-9]{32})$/.test(value.revision)) {
          previous = { mode: value.mode, revision: value.revision };
        } else previous = legacy;
        stamp = next;
      } catch (error) {
        // A missing preference denotes an older install. Keep the working choice on sharing violations.
        if (error.code === 'ENOENT') { previous = legacy; stamp = undefined; }
      }
      return previous;
    },
    async report(result) {
      if (previous.mode !== 'auto' || result?.mode !== 'auto' || result.revision !== previous.revision ||
          !modes.slice(1).includes(result.level) || !reasons.includes(result.reason)) return;
      const at = now();
      const key = [result.revision, result.level, result.reason].join('/');
      if (key === published) return;
      await updateStateFile(status, () => ({
        schema: 1, revision: result.revision, level: result.level, reason: result.reason, at,
      }));
      published = key;
    },
  };
}
