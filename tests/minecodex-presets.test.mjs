import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createAssetStore } from '../engine/minecodex/asset-store.mjs';
import { createWorkStore } from '../engine/minecodex/work-store.mjs';
import { createCloudClient, uploadWork } from '../engine/minecodex/cloud-share.mjs';
import { validateWork } from '../engine/minecodex/schema.mjs';
import { readCatalog } from '../engine/minecodex/theme-catalog.mjs';
import { libraryRows, installPreset, loadPreset, presetAssetNames, presetId, removePresetIndex } from '../engine/minecodex/preset-library.mjs';
import { startCloudServer, uploadKey } from './support/cloud-share-server.mjs';

const hash = x => createHash('sha256').update(x).digest('hex');

test('empty works list still shows all 13 starter downloads in the manager order', async () => {
  const entries = await readCatalog();
  const cards = libraryRows([], entries);
  assert.equal(cards.length, 13);
  assert.deepEqual(cards.slice(0, 4).map(c => c.name), ['北理工', 'F1 赛道维修区', '每日一签', '嘉豪黑客']);
  assert.ok(cards.every(c => c.remote && c.bytes > 0 && !c.code));
  assert.equal(new Set(cards.map(c => c.id)).size, 13);
  const original = {id:presetId('bit'), revision:2, name:'我的校园'};
  const personal = {id:'a'.repeat(32),revision:1, name:'个人作品'};
  const merged = libraryRows([original,personal],entries);
  assert.equal(merged.length,14);
  assert.equal(merged[0].id,personal.id);
  assert.equal(merged[1].name,original.name);
  assert.equal(merged[1].remote,undefined);
  assert.deepEqual(merged.slice(2), cards.slice(1));
});

test('offline failure, retry, integrity check, local editing, and restoration of a cloud slot', async t => {
  const root = await mkdtemp(join(tmpdir(), 'minecodex-presets-'));
  t.after(() => rm(root, { recursive:true, force:true }));
  const assets = createAssetStore(root);
  const store = createWorkStore(root);
  const server = await startCloudServer();
  t.after(() => server.close());
  const client = createCloudClient({urls:[server.url],key:uploadKey().key});
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64');
  const assetId = 'a' + hash(png).slice(0,16);
  // As published: with the particles that are left out since. The hash covers them.
  const {work} = validateWork({v:1, meta:{name:'北理工'},theme:{look:'bit'},launch:{style:'bit'},palette:[{id:'gold',v:'#f5d995'}],
    assets:[{id:assetId, name:'图', kind:'image', data:'data:image/png;base64,'+png.toString('base64'), size:png.length}],
    layers:[{id:'wall',type:'media',region:'launch',scenes:['launch'],name:'星盘归位',props:{asset:assetId}},
      {id:'ember',type:'particles',name:'星火',scenes:['home','chat'],y:8,h:65,opacity:.75,react:{thinking:'speed',done:'glow',error:'hide'},props:{kind:'firefly',count:16,speed:.31,size:.53,wind:.1,color:'@gold'}}]});
  const {code,bytes} = await uploadWork({client,work,store:assets,publicNames:{has:()=>true}});
  const expected = structuredClone(work);
  delete expected.assets[0].data;
  expected.assets[0].size=png.length;
  const download = {code,bytes,sourceHash:hash('fixture'),posterHash:hash(png),workHash:hash(JSON.stringify(validateWork(expected).work))};
  const row = {key:'bit',name:'北理工',distribution:'download',download};
  const setup = {root,store,assets,entries:[row],key:'bit',client};
  const offline = {request:async()=>{throw new Error('offline')}};
  await assert.rejects(installPreset({...setup,client:offline}), /offline/);
  assert.deepEqual(await store.list(),[]);
  await assert.rejects(installPreset({...setup, key:'other'}),/不在当前版本/);
  const wrong = {...row, download:{...download,workHash:'0'.repeat(64)}};
  await assert.rejects(installPreset({...setup,entries:[wrong]}),/不一致/);
  assert.deepEqual(await store.list(),[]);
  const track=[];
  const saved=await installPreset({...setup,onProgress:p=>track.push(p.done)});
  assert.equal(track.at(-1),bytes);
  assert.equal(saved.id,presetId('bit'));
  // The names of the theme's own pictures are public, so a shared copy keeps them.
  assert.deepEqual([...await presetAssetNames(root,[row,{key:'other'}],assets)],[assetId+' 图','layer 星盘归位']);
  const template = await loadPreset(root,row,assets);
  for (const copy of [saved.work, template, (await store.load(saved.id)).work]) assert.deepEqual(copy.layers.map(l=>l.id),['wall']);
  await store.renameWork(saved.id,1,'本机编辑');
  const cached=await installPreset({...setup,client:offline});
  assert.equal(cached.work.meta.name,'北理工');
  assert.equal((await store.load(saved.id)).work.meta.name,'本机编辑');
  assert.equal((await store.list()).length,1);
  await store.deleteWork(saved.id,2);
  // All files are still here, so the theme is only saved again. The manager has to hear first that nothing can be stopped any more.
  const steps=[];
  const watched={...store,create:(...given)=>{steps.push('create');return store.create(...given)}};
  await installPreset({...setup,client:offline,store:watched,onProgress:p=>steps.push(p.done>=p.total)});
  assert.deepEqual(steps,[true,'create']);
  await store.deleteWork(saved.id,(await store.load(saved.id)).revision);
  await removePresetIndex(root,saved.id,[row]);
  assert.equal(await loadPreset(root,row,assets),null);
  assert.equal((await presetAssetNames(root,[row],assets)).size,0);
  assert.equal(libraryRows(await store.list(),[row])[0].remote,true);
});
