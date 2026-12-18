(() => {
  const api = window.chrome.webview;
  const pending = new Map();
  let id = 0;
  let revision;
  let thumbnailRevision;
  let workId;
  let change = 0;
  let persisted = 0;
  let timer;
  let closing = false;
  let motionReduced = false;
  let previousLoopPlay = false;
  let saving = Promise.resolve(true);
  const thumbnailKey = 'work-thumbnail';

  function request(type, payload = {}) {
    const key = `editor-${++id}`;
    return new Promise(resolve => {
      const indefinite = ['asset.import', 'work.save', 'work.saveAsCopy', 'theme.install'].includes(type);
      // Initial load also validates the bundled theme media on a cold start.
      const waitMs = type === 'editor.ready' ? 60000 : 10000;
      const timeout = setTimeout(() => {
        if (indefinite) {
          if (type === 'theme.install' || payload.purpose === 'companion') return;
          $('#saved').textContent = type === 'asset.import' ? '正在等待素材导入…' : '保存仍在进行…';
          return;
        }
        pending.delete(key);
        resolve({ ok: false, error: { code: 'timeout', message: '编辑器通信超时，请重试。' } });
      }, waitMs);
      pending.set(key, response => { clearTimeout(timeout); resolve(response); });
      api.postMessage({ v: 1, id: key, type, payload });
    });
  }

  api.addEventListener('message', ({ data }) => {
    if (data?.v !== 1) return;
    if (pending.has(data.re)) {
      const resolve = pending.get(data.re);
      pending.delete(data.re);
      resolve(data);
    }
    if (data.type === 'host.theme') applyAppearance(data.payload);
    if (data.type === 'host.reducedMotion') applyMotion(data.payload.reducedMotion);
    if (data.type === 'host.requestClose') void saveForWindowClose(data.payload.token);
    if (data.type === 'host.failed') {
      for (const resolve of pending.values()) resolve({ ok: false, error: { message: '编辑器服务已退出。' } });
      pending.clear();
      $('#saved').textContent = '编辑器服务已退出，请关闭窗口后重新打开。';
    }
  });

  async function saveForWindowClose(token) {
    const started = performance.now();
    let saved = false;
    try {
      saved = await flush() && persisted === change;
      // The host waits for this reply, so the library thumbnail gets a short time budget.
      const budget = 1400 - (performance.now() - started);
      if (saved && budget > 0 && !closing && change > 0) {
        // A busy WebView can pause JS timers during capture. Let the host
        // distinguish a saved work from an unfinished optional thumbnail.
        api.postMessage({ v: 1, id: token, type: 'editor.closeResult', payload: { saved: true, pendingThumbnail: true } });
        await Promise.race([refreshThumbnail(), new Promise(resolve => setTimeout(resolve, budget))]);
        saved = persisted === change;
      }
    }
    finally {
      api.postMessage({ v: 1, id: token, type: 'editor.closeResult', payload: { saved } });
    }
  }

  function applyMotion(reduced) {
    document.documentElement.toggleAttribute('data-host-reduced-motion', reduced);
    if (reduced && !motionReduced) {
      previousLoopPlay = S.loopPlay;
      S.loopPlay = false;
      stopPlay();
      document.documentElement.removeAttribute('data-host-motion-preview');
    } else if (!reduced && motionReduced) {
      S.loopPlay = previousLoopPlay;
      document.documentElement.removeAttribute('data-host-motion-preview');
    }
    motionReduced = reduced;
    syncReducedMotion();
    if (workId && W()) renderTL();
  }

  function applyAppearance({ theme, palette }) {
    const root = document.documentElement;
    root.style.colorScheme = theme === 'night' ? 'dark' : 'light';
    root.toggleAttribute('data-host-night', theme === 'night');
    for (const key of ['bg', 'card', 'line', 'line2', 'ink', 'mute', 'blue', 'blue-soft']) {
      if (/^#[a-f0-9]{6}$/i.test(palette?.[key])) root.style.setProperty(`--${key}`, palette[key]);
    }
  }

  async function updateThumbnail(work, savedId, savedRevision) {
    const preview = document.createElement('div');
    const top = Math.ceil(window.innerHeight) + 16;
    preview.setAttribute('aria-hidden', 'true');
    preview.dataset.workThumbnail = '';
    preview.style.cssText = `position:absolute;left:0;top:${top}px;width:384px;height:240px;border-radius:0;box-shadow:none;pointer-events:none`;
    document.body.append(preview);
    document.documentElement.setAttribute('data-work-capture', '');
    try {
      renderStage(preview, work, { key: thumbnailKey, scene: 'home', state: 'idle', tod: 'day', timeFn: () => 0 });
      const decoded = [...preview.querySelectorAll('img')].map(img => img.decode().catch(() => {}));
      for (const video of preview.querySelectorAll('video')) {
        video.pause();
        if (video.readyState < 2) decoded.push(new Promise(resolve => video.addEventListener('loadeddata', resolve, { once: true })));
      }
      let deadline;
      await Promise.race([Promise.all(decoded), new Promise(resolve => { deadline = setTimeout(resolve, 750); })]);
      clearTimeout(deadline);
      for (const node of preview._dyn) applyDyn(node, node._l, 0, preview);
      return (await request('work.thumbnail', { workId: savedId, revision: savedRevision, top })).ok;
    } finally {
      document.documentElement.removeAttribute('data-work-capture');
      STAGES.delete(preview);
      for (const key of VIDS.keys()) {
        if (!key.startsWith(`${thumbnailKey}:`)) continue;
        const video = VIDS.get(key);
        video.pause();
        video.removeAttribute('src');
        video.load();
        VIDS.delete(key);
      }
      for (const key of PSYS.keys()) if (key.startsWith(`${thumbnailKey}:`)) PSYS.delete(key);
      for (const key of IMGS.keys()) if (key.startsWith(`${thumbnailKey}:`)) IMGS.delete(key);
      preview.remove();
    }
  }

  let savedTexts = [];
  function reportSave(payload) {
    savedTexts = payload.textChanges ?? [];
    const status = $('#saved');
    if (!savedTexts.length) {
      status.textContent = '已自动保存';
      return;
    }
    // Keep the original in the editor so the user can still copy or revise it.
    const layer = W().layers.find(l => l.id === savedTexts[0].id);
    status.textContent = `保存时调整了 ${savedTexts.length} 处文字`;
    const preview = savedTexts[0].text;
    toast(`网址或不支持的内容无法保存。「${layer?.name ?? '文字'}」实际保存为“${preview.slice(0, 50)}${preview.length > 50 ? '…' : ''}”。`, 6500);
  }

  function flush() {
    clearTimeout(timer);
    saving = saving.then(async () => {
      if (persisted === change) return true;
      const generation = change;
      const work = structuredClone(W());
      const reply = await request('work.save', { workId, revision, work });
      if (!reply.ok) {
        $('#saved').textContent = `未保存：${reply.error.message}`;
        return false;
      }
      revision = reply.payload.revision;
      persisted = generation;
      if (persisted === change) reportSave(reply.payload);
      else void request('editor.dirty', { dirty: true });
      // The library thumbnail is captured when leaving the editor: capturing beyond the viewport
      // resizes the page for a moment, which made the whole editor flash after every edit.
      return true;
    });
    return saving;
  }

  async function refreshThumbnail() {
    if (!workId || thumbnailRevision === revision) return;
    const savedRevision = revision;
    const status = $('#saved');
    const previousStatus = status.textContent;
    const hint = '已保存，正在生成封面…';
    const slow = setTimeout(() => {
      if (persisted === change && revision === savedRevision) status.textContent = hint;
    }, 600);
    try {
      const work = structuredClone(W());
      for (const { id, text } of savedTexts) {
        const layer = work.layers.find(l => l.id === id && l.type === 'text');
        if (layer) layer.props.text = text;
      }
      if (await updateThumbnail(work, workId, savedRevision)) thumbnailRevision = savedRevision;
    } catch { /* The work is safe. A missing or stale image is retried on the next visit. */ }
    finally {
      clearTimeout(slow);
      if (status.textContent === hint) status.textContent = previousStatus;
    }
  }

  async function close(apply = false) {
    if (closing) return;
    closing = true;
    try {
      let discard = false;
      if (await flush() && persisted === change) await refreshThumbnail();
      if (persisted !== change) {
        const choice = await recoverClose();
        if (choice === 'keep') return;
        if (choice === 'copy') {
          const generation = change;
          const copy = await request('work.saveAsCopy', { work: W() });
          if (!copy.ok) {
            $('#saved').textContent = copy.error.message;
            return;
          }
          workId = copy.payload.workId;
          revision = copy.payload.revision;
          persisted = generation;
          if (generation !== change) {
            void request('editor.dirty', { dirty: true });
            $('#saved').textContent = '已保存副本，当前仍有更新的更改。';
            return;
          }
          reportSave(copy.payload);
          thumbnailRevision = null;
          await refreshThumbnail();
        } else discard = true;
      }
      const reply = await request('editor.close', { reason: 'return', discard, apply: apply === true && !discard });
      if (!reply.ok) $('#saved').textContent = reply.error.message;
    } finally {
      closing = false;
    }
  }

  function recoverClose() {
    const dialog = h('dialog', { class: 'mcdlg', 'aria-label': '作品尚未保存' });
    const message = h('p', { class: 'mcsub' }, $('#saved').textContent);
    const actions = h('div', { class: 'df' });
    for (const [value, label] of [['copy', '另存为副本'], ['discard', '放弃并返回'], ['keep', '继续编辑']]) {
      const button = h('button', { type: 'button', class: value === 'keep' ? 'btn pri' : 'btn' }, label);
      button.autofocus = value === 'keep';
      button.onclick = () => dialog.close(value);
      actions.append(button);
    }
    dialog.append(h('div', { class: 'dh' }, h('div', {}, h('h3', {}, '作品还没有保存'), message)), actions);
    document.body.append(dialog);
    return new Promise(resolve => {
      dialog.addEventListener('close', () => {
        resolve(dialog.returnValue || 'keep');
        dialog.remove();
      }, { once: true });
      dialog.showModal();
    });
  }

  function addAsset({ url, ...asset }) {
    ASSET_URL.set(asset.id, url);
    if (!W().assets.some(item => item.id === asset.id) &&
        edit(() => W().assets.push(asset), null, { insp: true }) === false) {
      S.assetCb = null;
      return false;
    }
    // A quick-settings card (background, launch video, sticker) may be waiting for this item.
    assetAdded(asset);
    return true;
  }

  const fileSize = bytes => bytes < 1048576 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1048576).toFixed(bytes < 10485760 ? 1 : 0)} MB`;

  // The wallpaper library picker: same dialog look as the rest of the editor, filtered by kind.
  function openLibrary() {
    const dialog = h('dialog', { class: 'mcdlg libdlg', 'aria-label': '从壁纸库选用素材' });
    const filter = h('div', { class: 'seg sm', 'aria-label': '素材类型' });
    for (const [value, label] of [['', '全部'], ['image', '图片'], ['video', '视频']]) {
      filter.append(h('button', { type: 'button', 'data-v': value, class: value ? '' : 'on' }, label));
    }
    const list = h('div', { class: 'libgrid' });
    const status = h('p', { class: 'libnote', role: 'status' });
    const pageText = h('span', { class: 'libpage' });
    const previous = h('button', { type: 'button', class: 'btn sm' }, '上一页');
    const next = h('button', { type: 'button', class: 'btn sm' }, '下一页');
    const foot = h('div', { class: 'df' }, pageText, h('span', { style: { flex: '1' } }), previous, next);
    dialog.append(
      h('div', { class: 'dh' },
        h('div', {}, h('h3', {}, '从壁纸库选择'), h('p', { class: 'mcsub' }, '选中的图片或视频会复制一份到作品里，壁纸库不受影响。')),
        h('button', { type: 'button', class: 'ib', title: '关闭', 'aria-label': '关闭', onclick: () => dialog.close() }, icon('x'))),
      h('div', { class: 'db' }, filter, list, status), foot);
    dialog.addEventListener('close', () => {
      dialog.remove();
      S.assetCb = null;
    }, { once: true });
    document.body.append(dialog);
    dialog.showModal();
    let kind;
    filter.addEventListener('click', event => {
      const button = event.target.closest('button');
      if (!button) return;
      kind = button.dataset.v || undefined;
      for (const option of filter.children) option.classList.toggle('on', option === button);
      void show(0);
    });
    async function show(page) {
      previous.disabled = next.disabled = true;
      list.textContent = '';
      status.hidden = false;
      status.textContent = '正在读取壁纸库…';
      const result = await request('library.list', kind ? { page, kind } : { page });
      if (!dialog.open) return;
      if (!result.ok || !result.payload.items.length) {
        status.textContent = result.ok ? '壁纸库里还没有这类素材。' : result.error.message;
        foot.hidden = true;
        return;
      }
      status.hidden = true;
      for (const item of result.payload.items) {
        const label = item.kind === 'video' ? '视频' : '图片';
        const button = h('button', { type: 'button', class: 'libcard', title: item.name },
          h('span', { class: 'libic' + (item.kind === 'video' ? ' v' : '') }, icon(item.kind === 'video' ? 'film' : 'image')),
          h('span', { class: 'libname' }, item.name),
          h('span', { class: 'libmeta' }, label + (item.size ? ` · ${fileSize(item.size)}` : '')));
        button.onclick = async () => {
          for (const card of list.children) card.disabled = true;
          status.hidden = false;
          status.textContent = `正在复制“${item.name}”…`;
          const waiting = !!S.assetCb;
          const picked = await request('library.use', { libraryId: item.id });
          if (picked.ok) {
            const added = addAsset(picked.payload.asset);
            if (dialog.open) dialog.close();
            if (added && !waiting) toast('已复制到作品素材库。');
          } else {
            status.textContent = picked.error.message;
            for (const card of list.children) card.disabled = false;
          }
        };
        list.append(button);
      }
      foot.hidden = page === 0 && !result.payload.hasMore;
      pageText.textContent = `第 ${page + 1} 页`;
      previous.disabled = page === 0;
      next.disabled = !result.payload.hasMore;
      previous.onclick = () => void show(page - 1);
      next.onclick = () => void show(page + 1);
    }
    void show(0);
  }

  addEventListener('DOMContentLoaded', async () => {
    $('#saved').textContent = '正在加载作品和主题…';
    window.minecodexHostLoading = true;
    const reply = await request('editor.ready');
    if (!reply.ok) {
      save = () => {};
      $('#saved').textContent = reply.error.message;
      window.minecodexHostLoadError = true;
      window.minecodexHostReadyTimeout = reply.error.code === 'timeout';
      return;
    }
    window.minecodexHostLoading = false;
    $('#saved').textContent = '已自动保存';
    ({ workId, revision } = reply.payload);
    thumbnailRevision = reply.payload.needsThumbnail ? null : revision;
    S.work = reply.payload.work;
    for (const [assetId, url] of Object.entries(reply.payload.assetUrls ?? {})) ASSET_URL.set(assetId, url);
    buddyLibrary.setOwned(reply.payload.companions ?? []);
    window.mcImportCompanion = () => request('asset.import', { kinds: ['image'], purpose: 'companion' });
    setLocalThemes(reply.payload.themes,reply.payload.limits?.assets,reply.payload.openingTimings);
    setDownloadThemes(reply.payload.downloads, async key => {
      const reply = await request('theme.install', { key });
      if (!reply.ok) throw new Error(reply.error.message);
      for (const [id,url] of Object.entries(reply.payload.assetUrls ?? {})) ASSET_URL.set(id,url);
      return reply.payload.theme;
    });
    S.sel = null;
    S.undo.length = S.redo.length = 0;
    const style = document.createElement('style');
    style.textContent = `
      [data-work-capture] .stage * { animation-play-state: paused !important; transition: none !important; }
    `;
    document.head.append(style);
    applyAppearance(reply.payload);
    applyMotion(reply.payload.reducedMotion);
    $('#saved').setAttribute('role', 'status');
    save = () => {
      const wasClean = persisted === change;
      change++;
      if (wasClean) void request('editor.dirty', { dirty: true });
      $('#saved').textContent = '正在保存…';
      clearTimeout(timer);
      timer = setTimeout(flush, 1000);
    };
    const back = $('#bBack');
    back.title = '返回作品库';
    back.setAttribute('aria-label', '返回作品库');
    back.onclick = () => close(false);
    // “完成” saves and returns to the works library, where the work is applied to Codex.
    const done = $('#bDone');
    done.title = '保存这个作品并应用到 Codex，然后回到作品库';
    done.onclick = () => close(true);
    $('#fileIn').click = async () => {
      const result = await request('asset.import', { kinds: ['image', 'video'] });
      if (!result.ok) {
        S.assetCb = null;
        if (result.error.code !== 'cancelled') toast(result.error.message);
        return;
      }
      addAsset(result.payload.asset);
    };
    // Quick-settings cards and the assets tab open the wallpaper library through this hook.
    window.mcOpenLibrary = openLibrary;
    followWorkDepth();
    window.minecodexHostPaintGate = await new Promise(resolve => {
      const timeout = setTimeout(() => resolve('timeout'), 500);
      requestAnimationFrame(() => requestAnimationFrame(() => {
        clearTimeout(timeout);
        resolve('two-frames');
      }));
    });
    window.minecodexHostReady = true;
  }, { once: true });
})();
