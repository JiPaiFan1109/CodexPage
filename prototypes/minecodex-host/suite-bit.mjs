// The same chart, instrument and river are composed for two different stages.
// The logo and emblem are kept at their original aspect ratio. See the asset
// notes in theme-art/bit/ and the BIT entry in THIRD_PARTY_NOTICES.md.
export async function bit({ embedded, launch, track, todo, send, HOME_CHAT }) {
  const inputs = [
    ['anight', '延河夜色（项目生成图）', 'bit-night.png'],
    ['aemblem', '北京理工大学校徽（官方 VI）', 'bit-emblem.png'],
    ['amarkd', '北京理工大学标志（官方 VI）', 'bit-mark-dark.png'],
    ['abitatlas', '星图', 'stars.webp'],
    ['abitriver', '桥灯与河影', 'river.webp'],
    ['abitdial', '星盘刻度', 'dial.webp'],
    ['abitrotor', '星轨', 'rotor.webp'],
    ['abitcover', '北理工开场截图', 'cover.png'],
  ];
  const assets = await Promise.all(inputs.map(([id, name, file]) => embedded(id, name, 'bit/' + file)));
  const media = (id, name, asset, options = {}, fit = 'contain') =>
    ({ id, type: 'media', name, props: { asset, fit }, ...options });
  const night = { x: 0, y: -24, w: 100, h: 124 };
  const atlas = { y: 0, h: 75 };
  const river = { y: 60.5, h: 39.5 };
  const home = { region: 'main', scenes: ['home'] };
  const center = (x, y, w, h) => ({ x: x - w / 2, y: y - h / 2, w, h });
  const inscription = (id, name, text, size, spacing, color, options, font = 'serif') => ({
    id, name, type: 'text', props: { text, font, size, spacing, color, align: 'center', weight: 600 }, ...options,
  });
  // These boxes scale together in both wide and tall windows. The emblem is
  // independent of the rotating outer limb, and never spins or changes colour.
  const seat = center(34, 22.2, 28.5, 36);
  const emblem = center(34, 22.2, seat.w * .46, seat.h * .46);
  const layers = [
    media('bg', '延河夜色', 'anight', { scenes: HOME_CHAT, ...night, react: { error: 'dim' } }, 'cover'),
    media('atlas', '星野', 'abitatlas', { scenes: HOME_CHAT, ...atlas, opacity: .84 }, 'fill'),
    media('river', '灯下拱桥', 'abitriver', { scenes: HOME_CHAT, ...river, react: { error: 'dim' } }, 'fill'),
    { id: 'glint', name: '桥上灯火', type: 'shape', scenes: HOME_CHAT, x: 57, y: 64, w: 39, h: 12, opacity: .42,
      props: { kind: 'blob', color: '@gold', blur: 26 }, blend: 'screen', react: { done: 'only' },
      motion: { enter: 'fade', ed: .35, loop: 'breathe', speed: .8 } },
    { id: 'ember', name: '星火', type: 'particles', scenes: HOME_CHAT, y: 8, h: 65, opacity: .75,
      props: { kind: 'firefly', count: 16, speed: .31, size: .53, wind: .1, color: '@gold' },
      react: { thinking: 'speed', done: 'glow', error: 'hide' } },
    media('signature', '校标水印', 'amarkd', { region: 'side', scenes: HOME_CHAT, x: 19, y: 66, w: 62, h: 27, opacity: .11 }),
    { id: 'shade', name: '对话衬底', type: 'gradient', scenes: ['chat'], region: 'main', opacity: .62,
      props: { kind: 'linear', c1: '#061d18', c2: '#061d18', c3: '#07281e', angle: 93 } },
    media('dial', '黄铜星盘', 'abitdial', { ...home, ...seat }),
    media('orbit', '星轨', 'abitrotor', { ...home, ...seat,
      motion: { enter: 'fade', ed: .6, loop: 'spin', speed: .055 },
      react: { thinking: 'speed', done: 'glow', error: 'dim' } }),
    media('hemblem', '校徽', 'aemblem', { ...home, ...emblem }),
    inscription('hname', '校名', '北京理工大学', 29, 5, '#fff4d5', { ...home, x: 1, y: 43.5, w: 67, h: 7 }),
    inscription('hmotto', '校训', '德以明理　学以精工', 17, 2.8, '@gold', { ...home, x: 1, y: 50.7, w: 66.5, h: 5 }, 'kai'),
    // Anchor the list to the whole window. A wide sidebar must not squeeze
    // the date or the list controls into a column of individual characters.
    { id: 'hclock', type: 'clock', name: '研习时钟', scenes: ['home'], region: 'full', x: 71, y: 5.5, w: 25.8, h: 7.8,
      props: { style: 'digital', color: '#ffe8ae', size: 18, font: 'mono', date: true } },
    { ...todo('研习单', '#f7f1db', '@accent', { glass: .78, size: 12 }), region: 'full', x: 71, y: 14.5, w: 27, h: 28.4 },
    media('cover', '主题封面', 'abitcover', { scenes: ['home'], visible: false }, 'cover'),
    send('spark', '#09251e', '@accent', 'sparks'),
  ];

  const duration = 3.6;
  const mount = center(50, 32, 30, 48);
  const seal = center(50, 32, mount.w * .46, mount.h * .46);
  // Resolve the launch composition into the home composition as a group.
  // The target centre accounts for the editor's sidebar and title strip.
  const settle = (box, ...keys) => ({
    y: track([2.56, box.y], [3.36, box.y - 8]),
    scale: track(...keys, [2.56, 1], [3.36, .72]),
  });
  const opening = launch(duration, [
    media('lscape', '远山', 'anight', { ...night, kf: { scale: track([0, 1.13], [3.25, 1]) } }, 'cover'),
    media('lsky', '星图', 'abitatlas', { ...atlas, kf: {
      opacity: track([0, .28], [1.05, .95]), scale: track([0, 1.25], [2.9, 1]) } }, 'fill'),
    media('lriver', '河灯', 'abitriver', { ...river, kf: {
      opacity: track([.15, 0], [1.36, 1]), y: track([.15, river.y + 5], [1.36, river.y]) } }, 'fill'),
    media('ldial', '星盘归位', 'abitdial', { ...mount, kf: {
      ...settle(mount, [0, 1.45], [1.18, 1]), opacity: track([0, 0], [.45, 1]), rotate: track([0, -37], [1.18, 0]) } }),
    media('lrotor', '轨道校准', 'abitrotor', { ...mount, kf: {
      ...settle(mount, [0, .55], [1.18, 1]), rotate: track([0, -149], [1.4, -16], [3.36, 0]) } }),
    media('lemblem', '校徽', 'aemblem', { ...seal, kf: {
      ...settle(seal, [.26, .89], [.96, 1]), opacity: track([.26, 0], [.87, 1]), kblur: track([.26, 5], [.89, 0]) } }),
    inscription('lname', '校名', '北京理工大学', 38, 10, '#fff4d5', {
      x: 10.5, w: 80, y: 55.5, h: 8, kf: { opacity: track([.65, 0], [1.24, 1]),
        y: track([.65, 58.5], [1.24, 55.5], [2.56, 55.5], [3.36, 44.8]), scale: track([2.56, 1], [3.36, .71]) } }),
    inscription('lmotto', '校训', '德以明理　学以精工', 20, 4, '#ffe4a4', {
      x: 10.25, w: 80, y: 64.5, h: 5, kf: { opacity: track([1.02, 0], [1.62, 1]),
        y: track([1.02, 67.5], [1.62, 64.5], [2.56, 64.5], [3.36, 52]), scale: track([2.56, 1], [3.36, .83]) } }, 'kai'),
  ]);
  return { raw: {
    v: 1, meta: { name: '北理工', author: '北理学子', nick: '北理人', license: 'remix', tags: ['北理工', '延河', '星轨'],
      desc: '群山上方，星盘缓缓对准校徽。思考时星火加速，完成时桥灯照亮河面。' },
    theme: { look: 'bit', ink: 'dark', accent: '#f2ce80', panel: '#05251f', panelA: .13, sideA: .71,
      blur: 0, radius: 13, font: 'sans', bubble: 'glass', input: 'card', hideGreeting: true },
    palette: [{ id: 'gold', name: '星火金', v: '#f5d995' }],
    assets, layers: [...layers, ...opening], launch: { duration, skip: true, when: 'always', style: 'bit' },
    params: [{ key: 'theme.accent', label: '主题色' }, { key: 'palette.#gold.v', label: '星火颜色' },
      { key: 'layers.#ember.props.count', label: '星火数量' }],
  } };
}
