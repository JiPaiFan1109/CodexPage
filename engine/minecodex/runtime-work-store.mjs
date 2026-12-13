import { createAssetStore } from './asset-store.mjs';
import { createWorkStore } from './work-store.mjs';
import { openRuntimeMedia } from './runtime-media.mjs';
import { readTodo, writeTodo } from './todo-store.mjs';

export async function prepareRuntimeWork(stateRoot, id) {
  const store = createWorkStore(stateRoot);
  const { work, revision } = await store.load(id);
  const lastDay = await store.lastLaunchDay(id);
  const referenced = new Set(work.layers.filter(layer => layer.visible).map(layer => layer.props.asset));
  const loadAsset = await createAssetStore(stateRoot).prepareRuntimeAssets(work.assets.filter(asset => referenced.has(asset.id)));
  // The resolver is tied to this work snapshot, even if another editor saves later.
  return {
    id,
    work,
    revision,
    lastDay,
    loadAsset,
    openAsset: id => openRuntimeMedia(loadAsset, id),
    markPlayed: day => store.markLaunchDay(id, day),
    // Tasks of the 待办清单 layer, kept on this computer apart from the work.
    todo: work.layers.some(layer => layer.type === 'todo') ? await readTodo(stateRoot) : null,
    loadTodo: () => readTodo(stateRoot),
    saveTodo: state => writeTodo(stateRoot, state),
  };
}
