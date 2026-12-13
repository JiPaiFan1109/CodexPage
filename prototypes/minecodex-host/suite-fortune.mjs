// A single date slip for the opening. The workspace keeps the native greeting and composer.
export async function fortune({ embedded, launch, HOME_CHAT }) {
  const paper = await embedded('apaper', '银杏笺', 'fortune/paper.webp');
  const cover = await embedded('acover', '今日一签开场截图', 'fortune/cover.webp');
  const duration = 3.8;
  const ink = '#433e34';
  const line = (id, name, text, y, size, spacing, color, start, extra = {}) => ({
    id, type: 'text', name, x: 27, y, w: 46, h: size > 40 ? 16 : 7, start,
    props: { text, size, font: 'serif', align: 'center', color, spacing, weight: 600, ...extra },
    motion: { enter: 'fade', ed: .3 }
  });
  return {
    meta: { name: '今日一签', desc: '银杏落在纸上。每天按本地日期换一签。', tags: ['日签', '银杏', '留白'] },
    theme: { ink: 'light', accent: '#a64430', panel: '#fffcf6', panelA: .14, sideA: .45,
      blur: 0, radius: 14, font: 'sans', input: 'card', bubble: 'soft', hideGreeting: false },
    palette: [],
    assets: [paper, cover],
    layers: [
      { id: 'sheet', name: '银杏笺', type: 'media', region: 'full', scenes: HOME_CHAT,
        props: { asset: paper.id, fit: 'cover' }, motion: { enter: 'none' } },
      { id: 'cover', name: '主题封面', type: 'media', region: 'full', scenes: HOME_CHAT,
        visible: false, props: { asset: cover.id, fit: 'cover' } }
    ],
    launch: { duration, when: 'daily', layers: launch(duration, [
      { id: 'wash', name: '纸色', type: 'gradient',
        props: { kind: 'radial', c1: '#fffef8', c2: '#e9dec9', c3: '#d9c6a7' } },
      { id: 'grain', name: '银杏笺', type: 'media', opacity: .88, props: { asset: paper.id, fit: 'cover' } },
      // Extend the slip past both edges so only the fine side rules frame the text.
      { id: 'slip', name: '签纸', type: 'shape', x: 30, y: -44, w: 40, h: 166, opacity: .59,
        props: { kind: 'paper', color: '#fffcf5', color2: '#dbcea8' }, motion: { enter: 'fade', ed: .32 } },
      // The editor gives the heading a light tint on recolor. Difference keeps it dark on the pale paper.
      { ...line('title', '签头', '今日一签', 14.7, 18, 6, '#a9b0ba', .08), blend: 'difference' },
      line('rating', '运势', '{运势}', 26.5, 81, 6, '#352e26', .17, { font: 'kai', weight: 700 }),
      line('go', '宜', '宜　{宜}', 51.7, 21, 1.3, ink, .25),
      line('rest', '忌', '忌　{忌}', 60.4, 21, 1.3, ink, .31),
      line('date', '日期', '{日期}', 77.2, 16.5, 2, '#6e604f', .36, { weight: 400 })
    ]) }
  };
}
