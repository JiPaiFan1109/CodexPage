(() => {
  const api = window.chrome.webview;
  // The page never stores a dropped File itself. Oversized data and transient blob
  // URLs must stay out of saved work, including drops on layer rows. WebView2 gives
  // the host the path of a file the user dropped, so it is copied like a chosen one.
  window.mcNativeImport = true;
  const acceptsFiles = window.mcFileDrop = typeof api.postMessageWithAdditionalObjects === 'function';
  let dropHint, dropTimer;
  for (const type of ['dragover','drop']) addEventListener(type, event => {
    const transfer = event.dataTransfer;
    if (!transfer?.types.includes('Files') && !transfer?.files.length) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (acceptsFiles && window.minecodexHostReady) {
      if (type === 'dragover') transfer.dropEffect = showDropHint(transfer) ? 'copy' : 'none';
      else {
        hideDropHint();
        void importDropped([...transfer.files]);
      }
      return;
    }
    if (type === 'drop' && typeof toast === 'function') {
      toast('请点击「导入素材」选择文件。');
      if (window.minecodexHostReady && persisted === change) setEditorStatus('文件未导入，请使用「导入素材」。');
    }
  }, true);
  const pending = new Map();
  let id = 0;
  let revision;
  let thumbnailRevision;
  let workId;
  let change = 0;
  let persisted = 0;
  let timer;
  // Editing without a pause must not postpone the save forever, and a failed save repeats by itself.
  const longestUnsaved = 5000, longestRetry = 60000;
  const passing = new Set(['io-failed', 'busy', 'unavailable']);
  let unsavedSince = 0;
  let retryMs = 0;
  let retryButton;
  let closing = false;
  // From the moment the host wants to close the window until it says that editing goes on.
  let windowClosing = false;
  let motionReduced = false;
  let previousLoopPlay = false;
  let saving = Promise.resolve(true);
  const thumbnailKey = 'work-thumbnail';

  function request(type, payload = {}, onProgress, files) {
    const key = `editor-${++id}`;
    return new Promise(resolve => {
      // Copying a large video or downloading can take longer than any fixed limit.
      const indefinite = ['asset.import', 'library.use', 'work.save', 'work.saveAsCopy', 'theme.install'].includes(type)
        || (type === 'editor.close' && !payload.prepare);
      // Initial load also validates the bundled theme media on a cold start.
      const waitMs = type === 'editor.ready' ? 60000 : 10000;
      const timeout = setTimeout(() => {
        if (indefinite) {
          if (type === 'work.save' || type === 'work.saveAsCopy') setEditorStatus('保存仍在进行…', 50);
          return;
        }
        pending.delete(key);
        resolve({ ok: false, error: { code: 'timeout', message: '编辑器通信超时，请重试。' } });
      }, waitMs);
      pending.set(key, { onProgress, finish(response) { clearTimeout(timeout); resolve(response); } });
      try {
        const message = { v: 1, id: key, type, payload };
        if (files) api.postMessageWithAdditionalObjects(message, files);
        else api.postMessage(message);
      } catch {
        pending.delete(key);
        clearTimeout(timeout);
        // WebView2 refuses a picture that only exists in another program, such as one dragged out of a web page.
        resolve({ ok: false, error: files ? { code: 'invalid', message: '读不到原文件。请先把它保存到电脑上，再拖进来或点「导入素材」。' }
          : { code: 'unavailable', message: '编辑器通信失败，请重试。' } });
      }
    });
  }

  api.addEventListener('message', ({ data }) => {
    if (data?.v !== 1) return;
    if (data.type === 'host.progress') {
      const { id, percent } = data.payload ?? {};
      if (Number.isInteger(percent) && percent >= 0 && percent < 100) pending.get(id)?.onProgress?.(percent);
      return;
    }
    if (pending.has(data.re)) {
      const request = pending.get(data.re);
      pending.delete(data.re);
      request.finish(data);
    }
    if (data.type === 'host.theme') applyAppearance(data.payload);
    if (data.type === 'host.reducedMotion') applyMotion(data.payload.reducedMotion);
    if (data.type === 'host.visibility') setUnseen(!data.payload.visible);
    if (data.type === 'host.requestClose') void saveForWindowClose(data.payload.token);
    if (data.type === 'host.closeCancelled') {
      windowClosing = false;
      resumeSaving();
    }
    if (data.type === 'host.failed') {
      for (const request of pending.values()) request.finish({ ok: false, error: { message: '编辑器服务已退出。' } });
      pending.clear();
      setEditorStatus('编辑器服务已退出，请关闭窗口后重新打开。');
    }
  });

  async function saveForWindowClose(token) {
    const started = performance.now();
    let saved = false, importing = false;
    windowClosing = true;
    clearTimeout(timer);
    try {
      await commitInlineEditor();
      saved = await flush() && persisted === change;
      // The work is safe, but a file that is still being copied would be lost without a word.
      if (saved && importPending()) {
        importing = true;
        saved = false;
      }
      // The host waits for this reply, so the library thumbnail gets a short time budget.
      const budget = 1400 - (performance.now() - started);
      if (saved && budget > 0 && !closing && change > 0) {
        // A busy WebView can pause JS timers during capture. Let the host
        // distinguish a saved work from an unfinished optional thumbnail.
        api.postMessage({ v: 1, id: token, type: 'editor.closeResult', payload: { saved: true, pendingThumbnail: true } });
        await Promise.race([refreshThumbnail(), new Promise(resolve => setTimeout(resolve, budget))]);
        await commitInlineEditor();
        saved = persisted === change || (await flush() && persisted === change);
      }
    }
    finally {
      api.postMessage({ v: 1, id: token, type: 'editor.closeResult', payload: importing ? { saved, importing } : { saved } });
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
      const pendingCapture = request('work.thumbnail', { workId: savedId, revision: savedRevision, top });
      if (persisted === change && revision === savedRevision) setEditorStatus('已保存，正在生成封面…', 50);
      return (await pendingCapture).ok;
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
    if (!savedTexts.length) {
      setEditorStatus('已自动保存', 100);
      return;
    }
    // Keep the original in the editor so the user can still copy or revise it.
    const layer = W().layers.find(l => l.id === savedTexts[0].id);
    setEditorStatus(`保存时调整了 ${savedTexts.length} 处文字`, 100);
    const preview = savedTexts[0].text;
    toast(`网址或不支持的内容无法保存。「${layer?.name ?? '文字'}」实际保存为“${preview.slice(0, 50)}${preview.length > 50 ? '…' : ''}”。`, 6500);
  }

  // Nothing is written behind the back of a user who is asked whether to give the changes up.
  function saveIn(ms) {
    clearTimeout(timer);
    if (!windowClosing) timer = setTimeout(flush, ms);
  }

  // Staying in the editor resumes the save that waited for the answer.
  function resumeSaving() {
    if (persisted !== change && !closing && !document.body.inert) saveIn(retryMs || 1000);
  }

  function flush() {
    clearTimeout(timer);
    saving = saving.then(async () => {
      if (persisted === change) return true;
      const generation = change;
      unsavedSince = 0;
      const work = structuredClone(W());
      const savingWork = request('work.save', { workId, revision, work });
      setEditorStatus('正在保存…', 50);
      const reply = await savingWork;
      if (!reply.ok) {
        setEditorStatus(`未保存：${reply.error.message}`);
        retryMs = passing.has(reply.error.code) ? Math.min(longestRetry, retryMs * 2 || 5000) : 0;
        retryButton.hidden = !retryMs;
        // Later changes already have their own save waiting.
        if (retryMs && generation === change) saveIn(retryMs);
        return false;
      }
      retryMs = 0;
      retryButton.hidden = true;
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
    setEditorStatus(hint, 0);
    try {
      const work = structuredClone(W());
      for (const { id, text } of savedTexts) {
        const layer = work.layers.find(l => l.id === id && l.type === 'text');
        if (layer) layer.props.text = text;
      }
      if (await updateThumbnail(work, workId, savedRevision)) thumbnailRevision = savedRevision;
    } catch { /* The work is safe. A missing or stale image is retried on the next visit. */ }
    finally {
      if (status.textContent === hint) setEditorStatus(previousStatus, thumbnailRevision === savedRevision ? 100 : undefined);
    }
  }

  async function close(apply = false) {
    if (closing) return;
    // The window's own close button still offers to give the import up.
    if (importPending()) { toast('素材仍在导入，请等它完成后再离开编辑器。', 4200); return; }
    closing = true;
    try {
      await commitInlineEditor();
      let discard = false;
      if (await flush() && persisted === change) await refreshThumbnail();
      if (persisted !== change) {
        clearTimeout(timer);
        const choice = await recoverClose();
        if (choice === 'keep') return;
        if (choice === 'copy') {
          const generation = change;
          const savingCopy = request('work.saveAsCopy', { work: W() });
          setEditorStatus('正在保存副本…', 50);
          const copy = await savingCopy;
          if (!copy.ok) {
            setEditorStatus(copy.error.message);
            return;
          }
          workId = copy.payload.workId;
          revision = copy.payload.revision;
          persisted = generation;
          retryMs = 0;
          retryButton.hidden = true;
          if (generation !== change) {
            void request('editor.dirty', { dirty: true });
            setEditorStatus('已保存副本，当前仍有更新的更改。', 100);
            return;
          }
          reportSave(copy.payload);
          thumbnailRevision = null;
          await refreshThumbnail();
        } else discard = true;
      }
      const generation = change;
      const payload = { reason: 'return', discard, apply: apply === true && !discard };
      const ready = await request('editor.close', { ...payload, prepare: true });
      if (!ready.ok) { setEditorStatus(ready.error.message); return; }
      await commitInlineEditor();
      if (!ready.payload.prepared || generation !== change) return;
      // Only a live preparation may commit. Don't abandon an irreversible
      // close in the queue or accept fresh edits while it is being committed.
      document.body.inert = true;
      const reply = await request('editor.close', payload);
      if (!reply.ok) {
        document.body.inert = false;
        setEditorStatus(reply.error.message);
      }
    } finally {
      closing = false;
      resumeSaving();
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

  // edit() says when a full work let its oldest unused pictures go. A message that replaces that one has to say it too.
  function roomNote(assets) {
    const left = [...new Set(assets.map(asset => asset.id))].filter(id => !W().assets.some(asset => asset.id === id)).length;
    return left ? `作品最多 ${assetLimit} 项素材，已移除最早导入且没有用到的 ${left} 项，撤销可以找回。` : '';
  }

  // Same limits as the wallpaper library. The page measures the picture as it is shown, so an upright photo counts as upright.
  async function measured(result) {
    const { asset } = result.payload ?? {};
    if (!result.ok || !asset) return result;
    const kind = asset.kind === 'video' ? '视频' : '图片';
    const refuse = message => ({ ok: false, error: { code: 'invalid', message } });
    let timeout;
    const size = await Promise.race([probe(asset.url, asset.kind === 'video'),
      new Promise(resolve => { timeout = setTimeout(resolve, 5000); })]);
    clearTimeout(timeout);
    if (size === null && asset.kind !== 'video') return refuse('这张图片读不出来，请换一个文件。');
    if (!size) return result;
    const { w, h } = size;
    if (Math.max(w, h) > 16384 || w * h > 50000000) {
      return refuse(`${kind}太大（${w}×${h}）。单边不能超过 16384 像素，总像素不能超过 5000 万，请缩小后再导入。`);
    }
    return { ...result, payload: { ...result.payload, asset: { ...asset, w, h } } };
  }

  // Shows one import next to the save state until the host has answered.
  async function importAsset(label, payload, files) {
    const meter = createCodexPageProgress('导入素材');
    const text = h('span', {}, label);
    const notice = h('span', { class: 'pending-asset', role: 'status' }, meter, text);
    $('#saved').before(notice);
    // Nothing is copied while the file dialog is open. The host reports the choice.
    const result = await measured(await request('asset.import', payload, percent => {
      if (!files) text.textContent = '正在导入素材…';
      meter.setProgress(percent);
    }, files));
    if (result.ok) meter.setProgress(100);
    notice.remove();
    return result;
  }

  // Dropped files follow the page being edited: the workspace collects them, and
  // elsewhere one picture or video becomes the opening or the background.
  function dropUse() {
    if (feat('layers')) return { text: '松开鼠标，放进素材库' };
    if (S.qopen === 'launch' || S.scene === 'launch') return { text: '松开鼠标，设为启动画面', place: launchChoice() };
    return { text: '松开鼠标，换成背景', place: backgroundChoice() };
  }
  const dropBlocked = () => closing || windowClosing || S.preview || document.querySelector('dialog[open]');
  const usableType = /^(?:image\/(?:png|jpeg|gif|webp)|video\/(?:mp4|webm))$/;
  const usableName = /\.(?:png|jpe?g|gif|webp|mp4|webm)$/i;
  const usableNote = '可以拖入 PNG、JPG、WebP、GIF 图片，或 MP4、WebM 视频。';

  function hideDropHint() {
    clearTimeout(dropTimer);
    dropHint?.remove();
    dropHint = null;
  }
  // Returns whether these files can be used. The browser repeats dragover while
  // files are over the page, so the hint disappears on its own when they leave.
  function showDropHint(transfer) {
    clearTimeout(dropTimer);
    dropTimer = setTimeout(hideDropHint, 400);
    if (dropBlocked()) { dropHint?.remove(); dropHint = null; return false; }
    const types = [...transfer.items].filter(item => item.kind === 'file').map(item => item.type);
    const usable = !types.length || types.some(type => !type || usableType.test(type));
    const waiting = importPending();
    if (!dropHint) document.body.append(dropHint = h('div', { class: 'filedrop' }, h('b', {}), h('span', {})));
    dropHint.firstChild.textContent = waiting ? '正在导入上一个素材' : usable ? dropUse().text : '暂不支持这种文件';
    dropHint.lastChild.textContent = waiting ? '请等它完成后再拖进来。' : usable ? '文件会复制一份到作品里，原文件不变。' : usableNote;
    return usable && !waiting;
  }

  async function importDropped(files) {
    if (dropBlocked()) return;
    if (importPending()) { toast('正在导入上一个素材，请稍候再试。'); return; }
    const usable = files.filter(file => usableName.test(file.name));
    if (!usable.length) { toast('暂不支持这种文件。' + usableNote, 4200); return; }
    const { place } = dropUse();
    const batch = place ? usable.slice(0, 1) : usable;
    const added = [], failed = [], earlier = [...W().assets];
    S.assetCb = null;
    for (const [index, file] of batch.entries()) {
      const count = batch.length > 1 ? `（${index + 1}/${batch.length}）` : '';
      const result = await importAsset('正在导入素材…' + count, { kinds: ['image', 'video'], dropped: true }, [file]);
      if (!result.ok) { failed.push(`「${file.name}」${result.error.message}`); continue; }
      // The work holds a limited number of items. edit() has already explained that.
      if (!addAsset(result.payload.asset)) return;
      added.push(result.payload.asset);
    }
    const room = roomNote([...earlier, ...added]);
    if (added.length && place) {
      if (place(added[0]) !== false && usable.length > 1) toast(`已使用「${added[0].name}」。这里一次只能放一个，其余 ${usable.length - 1} 个没有导入。`, 4800);
    } else if (added.length) {
      S.left = 'assets';
      segSet('#leftTabs', 'assets');
      renderLeft();
      toast(`已导入 ${added.length} 个素材，点击素材即可加到当前场景。${room}`, room ? 6000 : undefined);
    }
    if (failed.length) toast((added.length ? `已导入 ${added.length} 个。${room}` : '') + failed[0] + (failed.length > 1 ? `另有 ${failed.length - 1} 个未能导入。` : ''), 6000);
  }

  const fileSize = bytes => bytes < 1048576 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1048576).toFixed(bytes < 10485760 ? 1 : 0)} MB`;

  // The wallpaper library picker: same dialog look as the rest of the editor, filtered by kind.
  function openLibrary() {
    const target = S.assetCb;
    const forget = () => { if (S.assetCb === target) S.assetCb = null; };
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
      forget();
    }, { once: true });
    document.body.append(dialog);
    dialog.showModal();
    let kind, listVersion = 0;
    async function libraryRequest(type, payload, label) {
      const progress = createCodexPageProgress(label);
      status.hidden = false;
      status.replaceChildren(progress, h('span', {}, label));
      const pending = request(type, payload);
      progress.setProgress(50);
      const response = await measured(await pending);
      if (response.ok) progress.setProgress(100);
      return response;
    }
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
      const version = ++listVersion;
      const result = await libraryRequest('library.list', kind ? { page, kind } : { page }, '正在读取壁纸库…');
      if (!dialog.open || version !== listVersion) return;
      if (!result.ok || !result.payload.items.length) {
        status.textContent = result.ok ? '壁纸库里还没有这类素材。' : result.error.message;
        foot.hidden = true;
        return;
      }
      status.hidden = true;
      status.replaceChildren();
      for (const item of result.payload.items) {
        const label = item.kind === 'video' ? '视频' : '图片';
        const button = h('button', { type: 'button', class: 'libcard', title: item.name },
          h('span', { class: 'libic' + (item.kind === 'video' ? ' v' : '') }, icon(item.kind === 'video' ? 'film' : 'image')),
          h('span', { class: 'libname' }, item.name),
          h('span', { class: 'libmeta' }, label + (item.size ? ` · ${fileSize(item.size)}` : '')));
        button.onclick = async () => {
          for (const card of list.children) card.disabled = true;
          for (const option of filter.children) option.disabled = true;
          previous.disabled = next.disabled = true;
          const release = holdImport();
          let picked;
          try { picked = await libraryRequest('library.use', { libraryId: item.id }, `正在复制“${item.name}”…`); }
          finally { release(); }
          // Closing the dialog gives up the card this copy was meant for. Its close event may still be on the way.
          if (!dialog.open) forget();
          const waiting = !!S.assetCb;
          if (picked.ok) {
            const earlier = [...W().assets], added = addAsset(picked.payload.asset), room = roomNote(earlier);
            if (dialog.open) dialog.close();
            if (added && !waiting) toast('已复制到作品素材库。' + room, room ? 4800 : undefined);
          } else {
            status.textContent = picked.error.message;
            for (const card of list.children) card.disabled = false;
            for (const option of filter.children) option.disabled = false;
            previous.disabled = page === 0;
            next.disabled = !result.payload.hasMore;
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
    window.minecodexHostLoading = true;
    const opening = request('editor.ready');
    setEditorStatus('正在加载作品和主题…', 50);
    const reply = await opening;
    if (!reply.ok) {
      save = () => {};
      setEditorStatus(reply.error.message);
      window.minecodexHostLoadError = true;
      window.minecodexHostReadyTimeout = reply.error.code === 'timeout';
      return;
    }
    window.minecodexHostLoading = false;
    setEditorStatus('已自动保存', 100);
    ({ workId, revision } = reply.payload);
    thumbnailRevision = reply.payload.needsThumbnail ? null : revision;
    S.work = reply.payload.work;
    for (const [assetId, url] of Object.entries(reply.payload.assetUrls ?? {})) ASSET_URL.set(assetId, url);
    buddyLibrary.setOwned(reply.payload.companions ?? []);
    window.mcImportCompanion = () => request('asset.import', { kinds: ['image'], purpose: 'companion' });
    setLocalThemes(reply.payload.themes,reply.payload.limits?.assets,reply.payload.openingTimings);
    setDownloadThemes(reply.payload.downloads, async (key, onProgress) => {
      const generation = change;
      const reply = await request('theme.install', { key }, onProgress);
      if (!reply.ok) return { error: reply.error.message };
      for (const [id,url] of Object.entries(reply.payload.assetUrls ?? {})) ASSET_URL.set(id,url);
      return { ...reply.payload.theme, libraryOnly: closing || windowClosing || generation !== change };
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
    retryButton = h('button', { type: 'button', class: 'link' }, '重试保存');
    retryButton.hidden = true;
    retryButton.onclick = () => void flush();
    $('#saved').after(retryButton);
    save = () => {
      const wasClean = persisted === change;
      change++;
      if (wasClean) void request('editor.dirty', { dirty: true });
      setEditorStatus('正在保存…', 0);
      unsavedSince ||= Date.now();
      saveIn(Math.max(0, Math.min(1000, unsavedSince + longestUnsaved - Date.now())));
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
      if (importPending()) return;
      const result = await importAsset('请选择图片或视频…', { kinds: ['image', 'video'] });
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
