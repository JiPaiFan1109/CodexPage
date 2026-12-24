import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createAssetStore } from '../engine/minecodex/asset-store.mjs';
import { openAdapter, settle } from './fixtures/editor-adapter.mjs';

const picture = { id: 'a1', name: '照片.jpg', kind: 'image', size: 10, url: 'https://media.minecodex.test/x.jpg' };
async function choose(asset, probe) {
  const page = await openAdapter(undefined, { imported: asset, probe });
  void page.nodes['#fileIn'].click();
  await settle();
  return page;
}

test('an imported picture is recorded with the size it is shown at', async () => {
  const e = await choose(picture, async () => ({ w: 3024, h: 4032 }));
  assert.deepEqual({ ...e.added[0] }, { id: 'a1', name: '照片.jpg', kind: 'image', size: 10, w: 3024, h: 4032 });
  assert.deepEqual(e.toasts, []);
});

test('pictures beyond the wallpaper library limit are refused with the reason, others are not', async () => {
  for (const [w, h] of [[16385, 100], [100, 16385], [10000, 5001]]) {
    const e = await choose(picture, async () => ({ w, h }));
    assert.deepEqual(e.added, [], `${w}x${h}`);
    assert.match(e.toasts.at(-1), new RegExp(`${w}×${h}.*16384.*5000 万`));
  }
  for (const [w, h] of [[16384, 3000], [10000, 5000], [6000, 4000]]) {
    assert.equal((await choose(picture, async () => ({ w, h }))).added.length, 1, `${w}x${h}`);
  }
});

test('a picture that cannot be read is refused, while an unread video or a slow answer is kept', async () => {
  const broken = await choose(picture, async () => null);
  assert.deepEqual(broken.added, []);
  assert.match(broken.toasts.at(-1), /换一个文件/);
  assert.equal((await choose({ ...picture, kind: 'video' }, async () => null)).added.length, 1);
  const slow = await choose(picture, () => new Promise(() => {}));
  assert.deepEqual(slow.added, []);
  await slow.run(10000);
  assert.equal(slow.added.length, 1);
});

test('several files dropped on a full work say how many older pictures made room', async () => {
  let count = 0;
  // Like edit() in the page: the oldest entry leaves a full work.
  const page = { assetLimit: 3, feat: () => true, segSet() {}, renderLeft() {},
    edit(change) { change(); const { work } = e.S; if (work.assets.length > 3) work.assets = work.assets.slice(-3); } };
  const e = await openAdapter(undefined, { page, probe: async () => ({ w: 10, h: 10 }), imported: () => ({ ...picture, id: 'n' + ++count }) });
  await e.drop('一.png', '二.png');
  assert.equal(e.toasts.at(-1), '已导入 2 个素材，点击素材即可加到当前场景。');
  await e.drop('三.png', '四.png', '五.png');
  assert.deepEqual([...e.S.work.assets].map(asset => asset.id), ['n3', 'n4', 'n5']);
  assert.match(e.toasts.at(-1), /^已导入 3 个素材.*最多 3 项素材.*没有用到的 2 项，撤销可以找回。$/);
});

// The smallest GIF frame: an image descriptor and its data.
const frame = Buffer.from('2c000000000100010000020144 00'.replaceAll(' ', ''), 'hex');
const gif = (...parts) => Buffer.concat([Buffer.from('GIF89a'), Buffer.from('01000100800000000000ffffff', 'hex'), ...parts, Buffer.from(';')]);
const pause = Buffer.from('21f90400050000 00'.replaceAll(' ', ''), 'hex');
const webp = flags => Buffer.concat([Buffer.from('RIFF'), Buffer.from('16000000', 'hex'), Buffer.from('WEBPVP8X'), Buffer.from('0a000000', 'hex'), Buffer.from([flags, 0, 0, 0, 0, 0, 0, 0, 0, 0])]);

test('only moving GIF and WebP pictures are marked as moving', async t => {
  const root = await mkdtemp(join(tmpdir(), 'minecodex-moving-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const store = createAssetStore(root);
  const moving = async (name, bytes) => {
    const path = join(root, name);
    await writeFile(path, bytes);
    const asset = await store.importFile(path, ['image']);
    // A second import of the same file reuses the stored copy and must say the same.
    assert.deepEqual(await store.importFile(path, ['image']), asset);
    return asset.anim;
  };
  assert.equal(await moving('two.gif', gif(pause, frame, pause, frame)), true);
  assert.equal(await moving('one.gif', gif(pause, frame)), false);
  assert.equal(await moving('cut.gif', gif(pause, frame).subarray(0, 24)), false);
  assert.equal(await moving('moving.webp', webp(0x02)), true);
  assert.equal(await moving('still.webp', webp(0x10)), false);
});
