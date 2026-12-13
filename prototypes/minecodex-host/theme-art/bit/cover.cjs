// Optional developer command. Take a text-free frame of the opening for
// both the wide theme heading and the small 16:9 tile. The application and
// the suite builder use the stored screenshot and do not load Playwright.
const { chromium } = require('playwright');
const { readFile } = require('node:fs/promises');
const path = require('node:path');

async function cover() {
  const width = 768, height = 432;
  const cx = 420, cy = 214, size = 244, emblem = Math.round(size * .46);
  const layers = [
    ['bit-night.png', 0, -104, width, height + 104, 'cover'],
    ['stars.webp', 0, 0, width, 324],
    ['river.webp', 0, 261, width, 171],
    ...['dial.webp', 'rotor.webp', 'bit-emblem.png'].map(name => {
      const d = name.endsWith('.png') ? emblem : size;
      return [name, cx - d / 2, cy - d / 2, d, d, 'contain'];
    }),
  ];
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  try {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
    const content = await Promise.all(layers.map(async ([name, x, y, w, h, fit = 'fill']) => {
      const bytes = await readFile(path.join(__dirname, name));
      const src = 'data:image/' + path.extname(name).slice(1) + ';base64,' + bytes.toString('base64');
      return `<img style="position:absolute;left:${x}px;top:${y}px;width:${w}px;height:${h}px;object-fit:${fit}" src="${src}">`;
    }));
    await page.setContent('<!doctype html><body style="margin:0;overflow:hidden">' + content.join(''));
    await page.evaluate(() => Promise.all([...document.images].map(image => image.decode())));
    await page.screenshot({ path: path.join(__dirname, 'cover.png') });
  } finally {
    await browser.close();
  }
}
cover().catch(error => { console.error(error); process.exitCode = 1; });
