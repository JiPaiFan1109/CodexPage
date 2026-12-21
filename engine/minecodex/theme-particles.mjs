import { isDeepStrictEqual } from 'node:util';
import { validateWork } from './schema.mjs';

// Eleven official themes came with a thin layer of drifting particles. It changed about one
// percent of the picture and made Codex repaint its whole window up to 30 times a second, a
// fifth of an integrated GPU. The published packages are pinned by their hashes and libraries
// already hold copies, so that layer is left out whenever a work is read. Particles somebody
// added, copied or changed in any way are their own and stay.
const pillar = (name, kind, count, speed, wind, color) =>
  ({ name, opacity: .49, props: { kind, count, speed, size: .6, wind, color }, react: { thinking: 'speed', done: 'glow' } });
const published = {
  bit: { name: '星火', y: 8, h: 65, opacity: .75, react: { thinking: 'speed', done: 'glow', error: 'hide' },
    props: { kind: 'firefly', count: 16, speed: .31, size: .53, wind: .1, color: '@gold' } },
  term: { name: '数据流', h: 66, opacity: .74, react: { thinking: 'speed', done: 'glow' },
    props: { kind: 'star', count: 32, speed: .49, size: .64, wind: .03, color: '@mint' } },
  'gallery-giyu': pillar('落雪', 'snow', 19, .28 * .45, .06, '#78dbff'),
  'gallery-gyomei': pillar('星尘', 'star', 11, .21 * .45, .04, '#f5ce83'),
  'gallery-mitsuri': pillar('落瓣', 'petal', 12, .55 * .45, -.21, '#ffacc8'),
  'gallery-muichiro': pillar('薄雾', 'steam', 10, .58 * .45, .17, '#9ff0da'),
  'gallery-obanai': pillar('流萤', 'firefly', 12, .59 * .45, -.23, '#e5efd7'),
  'gallery-rengoku': pillar('余烬', 'ember', 35, 1.38 * .45, .16, '#ffca62'),
  'gallery-sanemi': pillar('落瓣', 'petal', 14, 1.2 * .45, .94, '#b3f5ba'),
  'gallery-shinobu': pillar('流萤', 'firefly', 19, .49 * .45, .2, '#e3bbff'),
  'gallery-tengen': pillar('花火', 'confetti', 24, 1.3 * .45, .16, '#ffb5ce'),
};
// The same rules as for a work, so both sides always have the same fields.
const { layers } = validateWork({ v: 1, meta: {}, theme: {}, palette: [{ id: 'gold' }, { id: 'mint' }],
  layers: Object.values(published).map((layer, i) => ({ id: 'p' + i, type: 'particles', scenes: ['home', 'chat'], ...layer })) }).work;
const shipped = new Map(Object.keys(published).map((look, i) => [look, layers[i]]));

// Expects a validated work and changes it in place.
export function withoutThemeParticles(work) {
  const original = shipped.get(work.theme.look);
  // The editor gives the layers of a theme new ids. Hidden or locked, it is still the same one.
  const index = !original ? -1 : work.layers.findIndex(layer => layer.type === 'particles' &&
    isDeepStrictEqual({ ...layer, id: original.id, visible: true, locked: false }, original));
  if (index < 0) return work;
  const [{ id }] = work.layers.splice(index, 1);
  work.params = work.params.filter(({ key }) => !key.startsWith(`layers.#${id}.`));
  // The colour stays in use for the lights on the bridge.
  for (const row of work.params) if (row.label === '星火颜色') row.label = '灯火颜色';
  work.meta.desc = work.meta.desc.replace('思考时星火加速，', '');
  return work;
}
