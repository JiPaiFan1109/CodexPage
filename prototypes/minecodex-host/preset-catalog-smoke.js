// Run by the isolated WebView2 host after its real worker and editor adapter are ready.
(() => {
  const pillarIds = ['gallery-giyu', 'gallery-shinobu', 'gallery-rengoku', 'gallery-mitsuri', 'gallery-muichiro',
    'gallery-obanai', 'gallery-sanemi', 'gallery-tengen', 'gallery-gyomei'];
  const splitPillars = PILLAR_LOOKS.length > 0;
  const themeIds = ['bit', 'gallery-paddock', 'fortune', 'term', ...(splitPillars ? pillarIds : [])];
  const anchorTheme=splitPillars?'gallery-giyu':'fortune';
  const findings = { themes: [], launches: [], handoff: null, rapidSwitch: null };
  const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
  const assert = (condition, message) => { if (!condition) throw new Error(message); };

  async function until(condition, description, timeout = 3500) {
    const end = performance.now() + timeout;
    do {
      if (condition()) return;
      await delay(20);
    } while (performance.now() < end);
    throw new Error('Timed out waiting for ' + description);
  }

  function openSection(name) {
    const header = document.querySelector(`.right button[data-v="${name}"]`);
    assert(header?.getClientRects().length, 'Missing section ' + name);
    if (header.getAttribute('aria-expanded') !== 'true') header.click();
    assert(header.getAttribute('aria-expanded') === 'true', 'Section did not expand ' + name);
  }

  function openCard(name) {
    if (name === 'send') {
      const slider = document.querySelector('#depthSlider');
      assert(slider?.getAttribute('aria-valuenow') === '4', 'The water pillar should open at the send and state editing level');
      openSection('more');
      const tool = document.querySelector(`#feat [data-tool="${name}"]`);
      assert(tool?.getClientRects().length, 'Missing editor tool ' + name);
      tool.click();
    } else openSection(name);
    const cards = document.querySelectorAll('#quick section.qcard');
    assert(cards.length === 1 && cards[0].dataset.card === name && cards[0].getClientRects().length,
      'Expected a single open panel for ' + name);
  }

  function verifyDoll(giyu) {
    const choices = () => [...document.querySelectorAll('#quick [data-companion]')];
    const selected = () => choices().filter(b => b.getAttribute('aria-pressed') === 'true').map(b => b.dataset.companion);
    assert(choices().length === 0, 'Doll choices must not appear in the theme catalog');
    openCard('mods');
    const modules = () => [...document.querySelectorAll('#quick [data-module]')];
    const ids = modules().map(b => b.dataset.module);
    assert(ids.includes(giyu.id), 'Missing doll in the module list');
    for (const id of ids) {
      modules().find(b => b.dataset.module === id).click();
      const panel = document.querySelector('#quick [data-card="mods"]');
      const back = panel?.querySelector('[data-module-back]');
      assert(back?.getClientRects().length, 'Missing return control for module ' + id);
      assert(!panel.querySelector('[aria-label="快速位置"], [aria-label^="放到"]') &&
        ![...panel.querySelectorAll('.qlab')].some(label => label.textContent === '位置'),
        'Use the canvas for module positioning instead of duplicate controls');
      back.click();
    }
    const doll = modules().find(b => b.dataset.module === giyu.id);
    assert(doll.querySelector('.mic img'), 'Missing selected doll thumbnail');
    doll.click();
    const before = giyu.props.asset;
    const options = choices();
    assert(options.length === 15 && new Set(options.map(b => b.dataset.companion)).size === 15 &&
      options.every(b => b.getClientRects().length) && selected().join() === before, 'Expected all nine downloaded dolls and six built-ins in one list with one selection');
    assert(!document.querySelector('#quick [role="tablist"]') &&
      document.querySelectorAll('#quick #pu-import').length === 1 && document.querySelector('#quick #pu-copy'),
      'Expected one flat roster, a copy button and one sprite-sheet import');
    const actions = [...document.querySelectorAll('#quick [data-buddy-action]')];
    assert(['pat','hop','sleep'].every(action => actions.some(b => b.dataset.buddyAction === action && b.getClientRects().length)),
      'Missing companion action previews');
    const beforeDemo = JSON.stringify(W()), edits = S.undo.length;
    for (const action of actions) action.click();
    assert(beforeDemo === JSON.stringify(W()) && S.undo.length === edits, 'Preview actions must not change the work or its history');
    const another = options.find(b => b.dataset.companion !== before);
    const unchangedParts = () => JSON.stringify([W().theme, W().launch, W().layers.filter(l => l.id !== giyu.id)]);
    const original = unchangedParts();
    const currentAsset = () => W().layers.find(l => l.id === giyu.id)?.props.asset;
    another.click();
    assert(currentAsset() === another.dataset.companion && selected().join() === currentAsset(), 'Doll change did not reach the selected layer');
    assert(unchangedParts() === original, 'Changing the doll reset other theme content');
    document.querySelector('#bUndo').click();
    assert(currentAsset() === before && selected().join() === before, 'Undo did not restore the doll selection');
    document.querySelector('#quick [data-module-back]').click();
    assert(!choices().length && document.querySelector('#quick [data-module]'), 'Cannot return from the doll to the module list');
    openCard('theme');
    return { choices: options.length, actions: actions.length, switched: true, undone: true, moduleDetails: ids.length };
  }

  function verifyComplexity() {
    const work = baseWork('Complexity');
    work.theme.look = 'local-0123456789ab';
    const levels = [workComplexity(work).level];
    work.layers.push(L('media', { part: 'bg' }));
    levels.push(workComplexity(work).level);
    work.layers.push(L('todo', { part: 'mine' }));
    levels.push(workComplexity(work).level);
    work.layers[0].react.error = 'dim';
    levels.push(workComplexity(work).level);
    work.layers[1].kf = { x: [{ t: 0, v: 0 }, { t: 1, v: 12 }] };
    levels.push(workComplexity(work).level);
    assert(levels.join() === '1,2,3,4,5', 'Wrong work depth for ' + levels);
    const preset = freshLook(anchorTheme);
    assert(workComplexity(preset).level === 4, 'Unmodified opening counted as custom');
    const opening = preset.layers.find(layer => isLaunchL(layer) && hasKf(layer));
    Object.values(opening.kf).find(track => track.length)[0].v += 0.2;
    assert(workComplexity(preset).level === 5, 'Custom opening keyframe missed');
    return levels;
  }

  function catalogTile(attribute, id) {
    const selector = `#quick [${attribute}="${id}"]`;
    let tile = document.querySelector(selector);
    assert(tile, 'Missing catalog tile ' + id);
    const group = tile.closest('details:not([open])');
    if (group) group.querySelector('summary').click();
    if (!tile.getClientRects().length) {
      const toggle = [...document.querySelectorAll('#quick button[aria-controls][aria-expanded="false"]')]
        .find(b => document.getElementById(b.getAttribute('aria-controls'))?.contains(tile));
      toggle?.click();
      tile = document.querySelector(selector);
    }
    assert(tile?.getClientRects().length && !tile.disabled, 'Inaccessible catalog tile ' + id);
    return tile;
  }

  function chooseTheme(key) {
    const tile = catalogTile('data-look', key);
    const title = tile.textContent.trim();
    tile.click();
    assert(W().theme.look === key, 'Theme selection did not apply ' + key);
    const depth = Number(document.querySelector('#depthSlider')?.getAttribute('aria-valuenow'));
    const expected = key === 'fortune' || pillarIds.includes(key) ? 4 : 5;
    assert(depth === expected, 'Unexpected editing depth for ' + key + ' at level ' + depth);
    assert(document.querySelector(`#quick [data-look="${key}"]`)?.getAttribute('aria-pressed') === 'true',
      'Theme selection is not exposed for ' + key);
    return title;
  }

  function chooseLaunch(id) {
    const tile = catalogTile('data-launch-preset', id);
    const title = tile.textContent.trim();
    tile.click();
    assert(W().launch.style === id, 'Opening selection did not apply ' + id);
    assert(document.querySelector(`#quick [data-launch-preset="${id}"]`)?.getAttribute('aria-pressed') === 'true',
      'Opening selection is not exposed for ' + id);
    assert(S.playing && document.querySelector('#stage.is-launch.playing'), 'Opening did not begin ' + id);
    return title;
  }

  // Exercise an old four-state work without adding the retired preset or depending on its artwork.
  async function verifyLegacyCompanion() {
    const saved = W();
    const legacy = baseWork('Legacy football');
    legacy.theme.look = 'gallery-messi';
    const sheet = document.createElement('canvas');
    sheet.width = 24;
    sheet.height = 96;
    const ctx = sheet.getContext('2d');
    for (const [i, color] of ['blue', 'green', 'gold', 'red'].entries()) {
      ctx.fillStyle = color;
      ctx.fillRect(2, i * 24 + 2, 20, 20);
    }
    const asset = { id: 'afixture', name: 'Four states', kind: 'image', data: sheet.toDataURL() };
    legacy.assets.push(asset);
    legacy.layers.push(L('sprite', { name: '梅西', region: 'main', x: 80, y: 56, w: 17, h: 30,
      props: { asset: asset.id, live: true, cols: 1, rows: 4, frames: 1, rowIdle: 0, rowThinking: 1, rowDone: 2, rowError: 3 } }),
      L('sendButton', { region: 'front', props: { icon: 'ball', feedback: 'kick' } }));
    S.work = legacy;
    try {
      return await verifyFootballStates();
    } finally {
      clearTimeout(S._sim);
      S._sendReturn = null;
      S.state = 'idle';
      S.work = saved;
      ASSET_URL.delete(asset.id);
      setScene('home');
    }
  }

  async function verifyFootballStates() {
    setScene('chat');
    const companion = W().layers.find(layer => layer.type === 'sprite' && layer.name === '梅西');
    assert(companion?.props.rows === 4, 'Messi companion should have four state rows');
    // 2026-11-18: companions are 灵动伙伴 drawn on a canvas; the buddy follows the preview state.
    const positions = [];
    for (const state of ['idle', 'thinking', 'done', 'error']) {
      S.state = state;
      draw({list:false});
      await until(() => document.querySelector('#stage [data-id="' + companion.id + '"] canvas.buddy'), 'Messi buddy ' + state);
      // The buddy takes the state on its next animation frame, which an offscreen window may delay.
      const buddy = () => [...BUDDIES.values()].find(b => b.c.isConnected && b.c.closest('#stage'));
      await until(() => buddy()?.state === state, 'Messi buddy acting out ' + state);
      positions.push({state});
    }
    assert(document.querySelector('#stage .st-err')?.textContent.includes('使用额度已耗尽'),
      'The Messi error preview should represent quota exhaustion');
    S.state = 'idle';
    draw({list:false});
    const ball = document.querySelector('#stage [data-preview-football-send]');
    assert(ball instanceof HTMLButtonElement && !ball.disabled, 'Messi should have a usable football send button');
    ball.click();
    await until(() => S.state === 'thinking', 'football send to thinking');
    assert(document.querySelector('#stage [data-preview-football-flight]'), 'Football flight should start');
    return positions;
  }

  function verifyCompanions(positions) {
    chooseTheme(anchorTheme);
    setScene('chat');
    const giyu = W().layers.find(layer => layer.type === 'sprite' && layer.name === '九柱伙伴');
    if(splitPillars)assert(giyu && document.querySelector(`#stage [data-id="${giyu.id}"] canvas.buddy`), 'Missing Giyu companion');
    assert(!document.querySelector('#stage [data-preview-football-send]'), 'Football button leaked into Giyu');
    const doll = splitPillars?verifyDoll(giyu):null;

    // Open the send editor from More without enabling any persistent workspace tools.
    openCard('send');
    document.querySelector('#quick [data-kind="detail"]').click();
    const plane = document.querySelector('#quick [data-send-module-icon="plane"]');
    assert(plane, 'Missing send icon editor');
    plane.click();
    assert(W().layers.some(layer => layer.type === 'sendButton' && layer.props.icon === 'plane'),
      'Custom send icon was not applied to the work');
    assert(document.querySelector('#stage [data-preview-send-button][data-send-icon="plane"]'),
      'Edited icon did not reach the preview send button');
    openCard('theme');
    chooseTheme('gallery-paddock');
    assert(W().layers.some(layer => layer.type === 'sendButton' && layer.props.icon === 'plane'),
      'Edited send module should survive switching themes');
    undo();
    undo();
    assert(W().theme.look===anchorTheme, 'Undo did not restore the original theme');
    setScene('home');
    return {positions, giyu: !!giyu, doll, sent: true, customized: true};
  }

  function verifyFortune() {
    const color = document.querySelector('[data-fortune-color]');
    const sample = document.querySelector('.fortune-sample')?.textContent;
    const gradient = W().layers.find(layer => isLaunchL(layer) && layer.type === 'gradient');
    const card = W().layers.find(layer => isLaunchL(layer) && layer.props.kind === 'paper');
    const oldGradient = gradient.props.c2;
    const oldAccent = card.props.color2;
    assert(color && sample, 'Missing overall fortune control or sample');
    color.value = '#247073';
    color.dispatchEvent(new Event('input',{bubbles:true}));
    assert(gradient.props.c2 !== oldGradient && card.props.color2 !== oldAccent, 'Fortune overall color should recolor both layers');
    const dates = [new Date(2026,11,31,1), new Date(2026,11,31,22), new Date(2027,0,1,1)];
    const picks = dates.map(date => JSON.stringify(window.minecodexFortune.fortuneLabels(date)));
    assert(picks[0] === picks[1] && picks[1] !== picks[2], 'Fortune should be stable today and change at rollover');
    return {count:window.minecodexFortune.cards.length, recolored:true, rollover:true};
  }

  async function run() {
    await until(() => !document.documentElement.hasAttribute('data-host-reduced-motion'), 'normal motion');
    findings.complexity = verifyComplexity();
    openCard('theme');
    const positions = await verifyLegacyCompanion();
    const themes = Array.from(document.querySelectorAll('#quick [data-look]'), tile => tile.dataset.look);
    assert(JSON.stringify(themes) === JSON.stringify(themeIds), 'Unexpected theme catalog ' + themes.join(', '));
    const dolls = new Set();
    const checkedArt = new Set();
    for (const key of themes) {
      const title = chooseTheme(key);
      const work = W();
      const attached = new Set(work.layers.map(l=>l.props.asset).filter(Boolean));
      assert(work.assets.every(a=>attached.has(a.id)),'Unused preset reference after '+key);
      const assets = new Set(work.layers.filter(layer => !isLaunchL(layer) && layer.props.asset).map(layer => layer.props.asset));
      assert(work.launch.style === key && work.layers.some(isLaunchL), 'Missing matching opening ' + key);
      assert(assets.size > 0, 'Theme has no artwork asset ' + key);
      if (pillarIds.includes(key)) {
        const doll = work.layers.find(l => l.visible && !isLaunchL(l) && l.type === 'sprite' && l.name === '九柱伙伴');
        assert(doll?.props.live && assets.has(doll.props.asset), 'Missing default doll for ' + key);
        dolls.add(doll.props.asset);
      }
      for (const asset of assets) {
        const url = assetUrl(work, asset);
        assert(url, 'Cannot resolve theme artwork ' + key);
        if (checkedArt.has(url)) continue;
        const artwork = new Image();
        artwork.src = url;
        await until(() => artwork.complete && artwork.naturalWidth > 0, 'theme artwork ' + key, 3500);
        checkedArt.add(url);
      }
      findings.themes.push({ key, title, depth: S.depth, artwork: assets.size, layers: work.layers.length });
    }
    assert(dolls.size === (splitPillars ? pillarIds.length : 0), 'Each pillar should have a distinct default doll');

    findings.companions = verifyCompanions(positions);
    openCard('launch');
    const openingTiles = Array.from(document.querySelectorAll('#quick [data-launch-preset]'), tile => tile.dataset.launchPreset)
      .filter(id => id !== 'none' && id !== 'video');
    const openings=themeIds.filter(k=>!pillarIds.includes(k)||k===anchorTheme);
    assert(JSON.stringify(openingTiles) === JSON.stringify(openings), 'Unexpected opening catalog ' + openingTiles.join(', '));
    const video = document.querySelector('#quick [data-launch-preset="video"]');
    const none = document.querySelector('#quick [data-launch-preset="none"]');
    assert(video?.getClientRects().length && !video.disabled && none?.getClientRects().length, 'Missing custom video or no-opening control');
    none.click();
    assert(W().launch.when === 'never' && document.querySelector('#quick [data-launch-play]')?.disabled, 'Cannot disable the opening');
    const signatures = new Set();
    for (const id of openings) {
      const title = chooseLaunch(id);
      const seconds = W().launch.duration;
      const layers = W().layers.filter(isLaunchL);
      assert(seconds >= 1 && seconds <= 5.4, 'Unexpected length ' + id + ' ' + seconds);
      const hasVideo = layers.some(layer => layer.type === 'media' && layer.visible &&
        W().assets.some(asset => asset.id === layer.props.asset && asset.kind === 'video'));
      if (pillarIds.includes(id) || id==='gallery-paddock') assert(hasVideo, 'Missing video in opening ' + id);
      assert(layers.length > 1 || hasVideo, 'Opening has no sequence ' + id);
      signatures.add(JSON.stringify(layers.map(layer => [layer.type, layer.name, layer.props])));
      await until(() => S.t > 0.08, 'advancing frames for ' + id, hasVideo ? 6000 : 3500);
      if (hasVideo) await until(() => [...document.querySelectorAll('#stage .launch video')]
        .some(clip => clip.readyState >= 2 && clip.currentTime > 0), 'video playback for ' + id);
      // Decode the artwork used by every opening, including inactive media layers.
      for (const asset of new Set(layers.map(layer => layer.props.asset).filter(id => id && W().assets.find(x => x.id === id)?.kind !== 'video'))) {
        const image = new Image();
        image.src = assetUrl(W(), asset);
        await until(() => image.complete && image.naturalWidth > 0, 'opening artwork ' + id);
      }
      if (id === 'term') {
        const started = performance.now();
        await until(() => S.scene === 'home' && !S.playing, 'opening handoff', seconds * 1000 + 1000);
        findings.handoff = { returnedTo: S.scene, elapsedMsAfterFirstFrames: Math.round(performance.now() - started) };
      } else {
        const skip = document.querySelector('#stage .skip');
        assert(skip && W().launch.skip, 'Missing skip control ' + id);
        skip.click();
        await until(() => S.scene === 'home' && !S.playing, 'skip ' + id);
      }
      if(id==='fortune')findings.fortune=verifyFortune();
      findings.launches.push({ id, title, seconds, layers: layers.length, videoPlayed: hasVideo });
    }
    assert(signatures.size === openings.length, 'Opening presets contain duplicate sequences');

    setScene('chat');
    chooseLaunch('bit');
    chooseLaunch('fortune');
    document.querySelector('#stage .skip').click();
    await until(() => S.scene === 'chat' && !S.playing, 'return to chat after interruption');
    findings.rapidSwitch = { selected: W().launch.style, returnedTo: S.scene };
    setScene('home');
    return { passed: true, ...findings };
  }

  window.minecodexPresetCatalogFixture = null;
  run().then(result => { window.minecodexPresetCatalogFixture = result; }, error => {
    window.minecodexPresetCatalogFixture = { passed: false, error: error.message, ...findings };
  });
  return true;
})()
