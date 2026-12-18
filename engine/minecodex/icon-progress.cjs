// Keep the factory self-contained. The editor loads it as a local script and
// explicit apply/remove operations use the same function in their shadow root.
function createCodexPageProgress(label, iconUrl = 'skin-manager.ico') {
  function span(css) {
    const node = document.createElement('span');
    node.style.cssText = css;
    return node;
  }
  const meter = span('display:inline-flex;flex:none;flex-direction:column;align-items:center;justify-content:center;gap:var(--cp-gap,7px);vertical-align:middle;pointer-events:none');
  meter.className = 'cp-icon-progress';
  meter.setAttribute('role', 'progressbar');
  meter.setAttribute('aria-label', label || '加载进度');
  meter.setAttribute('aria-valuemin', '0');
  meter.setAttribute('aria-valuemax', '100');
  const mark = span('display:block;position:relative;width:var(--cp-icon,92px);aspect-ratio:1;isolation:isolate');
  mark.setAttribute('aria-hidden', 'true');
  for (const grey of [true, false]) {
    const layer = document.createElement('img');
    layer.alt = '';
    layer.src = iconUrl;
    layer.draggable = false;
    const mask = grey ? 'transparent 0 var(--sweep), #000 var(--sweep) 100%'
                      : '#000 0 var(--sweep), transparent var(--sweep) 100%';
    layer.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;object-fit:contain;' +
      (grey ? 'filter:grayscale(1);' : '') +
      '-webkit-mask-image:conic-gradient(' + mask + ');mask-image:conic-gradient(' + mask + ')';
    mark.append(layer);
  }
  const number = span('white-space:nowrap;font-size:var(--cp-number,23px);line-height:1.16;font-weight:600;font-variant-numeric:tabular-nums;letter-spacing:-.025em');
  meter.append(mark, number);
  let frame, displayed = -1;
  function draw(value) {
    if (value === displayed) return;
    displayed = value;
    mark.style.setProperty('--sweep', value + '%');
    number.textContent = value + '%';
    meter.setAttribute('aria-valuenow', value);
  }
  meter.setProgress = value => {
    const target = Number.isFinite(value) ? Math.max(0, Math.min(100, Math.round(value))) : 0;
    if (frame) cancelAnimationFrame(frame);
    if (target - displayed < 3 || target === 100 || !meter.isConnected ||
        document.documentElement.hasAttribute('data-host-reduced-motion') ||
        matchMedia('(prefers-reduced-motion: reduce)').matches) return draw(target);
    // Smooth only the distance already confirmed by the underlying operation.
    const from = displayed, start = performance.now();
    const tick = now => {
      const t = Math.max(0, Math.min(1, (now - start) / 160));
      draw(Math.round(target - (target - from) * (1 - t) ** 3));
      if (t < 1 && meter.isConnected) frame = requestAnimationFrame(tick);
      else draw(target);
    };
    frame = requestAnimationFrame(tick);
  };
  draw(0);
  return meter;
}

if (typeof module !== 'undefined' && module.exports) module.exports = createCodexPageProgress;
