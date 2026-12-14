// The editor preview and applied desktop card use the same DOM and artwork.
// Only the desktop controller has access to stored tasks.
(function (root) {
  const css = `
[data-minecodex-todo] {
  all:initial; box-sizing:border-box; display:flex; flex-direction:column; width:100%; max-height:100%;
  position:relative; isolation:isolate; container-type:inline-size;
  font:400 var(--mct-size)/1.48 "Segoe UI Variable Text","Microsoft YaHei UI",system-ui,sans-serif;
  color:var(--mct-fg); background:
    linear-gradient(119deg,color-mix(in srgb,var(--mct-accent) 9%,transparent),transparent 61%),
    var(--mct-panel);
  -webkit-backdrop-filter:blur(var(--mct-blur)) saturate(1.2); backdrop-filter:blur(var(--mct-blur)) saturate(1.2);
  border:1px solid color-mix(in srgb,var(--mct-accent) 23%,transparent); border-radius:var(--mct-radius);
  box-shadow:inset 0 1px 0 #ffffff11,0 .45em 1.6em #07092124,0 .08em .3em #07092117;
  padding:.79em .94em .91em; pointer-events:auto; -webkit-app-region:no-drag;
  user-select:none; overflow:hidden; cursor:default;
}
[data-minecodex-todo] * { box-sizing:border-box; font:inherit; color:inherit; margin:0; padding:0; letter-spacing:normal; }
[data-minecodex-todo] [hidden] { display:none!important; }
[data-minecodex-todo] button {
  appearance:none; background:none; border:0; cursor:pointer; display:grid; place-items:center;
  flex:none; border-radius:.48em; transition:background .15s,color .15s,opacity .15s;
}
[data-minecodex-todo] :focus-visible { outline:2px solid var(--mct-accent); outline-offset:1px; }
[data-minecodex-todo] svg { width:1.15em; height:1.15em; flex:none; fill:none; stroke:currentColor; stroke-width:1.9; stroke-linecap:round; stroke-linejoin:round; }
[data-minecodex-todo] .mct-head { display:flex; flex:none; align-items:center; gap:.28em; min-height:1.85em; }
[data-minecodex-todo] .mct-head>.mct-mark { width:1.43em; height:1.43em; color:var(--mct-accent); margin-right:.17em; }
[data-minecodex-todo] .mct-title { flex:1; min-width:0; font-family:var(--mct-font); font-weight:650; font-size:1.1em; letter-spacing:.025em; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
[data-minecodex-todo] .mct-count {
  display:flex; align-items:center; gap:.44em; color:color-mix(in srgb,var(--mct-fg) 84%,transparent);
  font-size:.86em; font-weight:520; font-variant-numeric:tabular-nums; white-space:nowrap; margin-inline:.1em .25em;
}
[data-minecodex-todo] .mct-count::before {
  content:""; width:1em; height:1em; border-radius:50%; background:conic-gradient(var(--mct-accent) var(--mct-done),color-mix(in srgb,var(--mct-fg) 19%,transparent) 0);
  mask:radial-gradient(closest-side,transparent 61%,#000 67%);
}
[data-minecodex-todo] :is(.mct-more,.mct-fold) { width:1.78em; height:1.78em; opacity:.8; }
[data-minecodex-todo] .mct-more svg { stroke-width:3; }
[data-minecodex-todo] :is(.mct-more,.mct-fold):hover,[data-minecodex-todo] .mct-more[aria-expanded=true] { opacity:1; background:color-mix(in srgb,var(--mct-fg) 10%,transparent); }
[data-minecodex-todo] .mct-fold svg { transition:transform .18s; }
[data-minecodex-todo][data-collapsed] { padding-block:.6em; }
[data-minecodex-todo][data-collapsed] .mct-fold svg { transform:rotate(-90deg); }
[data-minecodex-todo][data-collapsed] :is(.mct-body,.mct-more) { display:none; }
[data-minecodex-todo] .mct-body { display:flex; flex-direction:column; min-height:0; flex:1 1 auto; gap:.55em; margin-top:.61em; overflow:auto; scrollbar-width:thin; overscroll-behavior:contain; }
[data-minecodex-todo] .mct-list {
  list-style:none; overflow:auto; min-height:0; flex:0 1 auto; overscroll-behavior:contain;
  padding:.22em 0 0 .54em; scrollbar-width:thin; scrollbar-color:color-mix(in srgb,var(--mct-fg) 22%,transparent) transparent;
  border-top:1px solid color-mix(in srgb,var(--mct-fg) 11%,transparent);
}
[data-minecodex-todo] .mct-item { display:flex; align-items:flex-start; gap:.56em; padding:.48em .17em .48em .28em; position:relative; border-radius:.52em; }
[data-minecodex-todo] .mct-item:hover { background:color-mix(in srgb,var(--mct-fg) 7%,transparent); }
[data-minecodex-todo] .mct-item.mct-drag { background:color-mix(in srgb,var(--mct-accent) 18%,transparent); }
[data-minecodex-todo] .mct-grip { position:absolute; left:-.58em; top:.32em; bottom:.32em; width:.78em; cursor:grab; touch-action:none; opacity:0; }
[data-minecodex-todo] .mct-grip::before { content:""; position:absolute; left:.15em; width:.36em; height:1.1em; top:.36em; background:radial-gradient(circle,currentColor 1px,transparent 1.4px) 0 0/.36em .36em; }
[data-minecodex-todo] .mct-item:hover .mct-grip { opacity:.65; }
[data-minecodex-todo] .mct-check {
  width:1.22em; height:1.22em; margin-top:.12em; border-radius:.45em;
  border:1.5px solid color-mix(in srgb,var(--mct-fg) 57%,transparent); background:color-mix(in srgb,var(--mct-fg) 3%,transparent);
}
[data-minecodex-todo] .mct-check:hover { border-color:var(--mct-accent); }
[data-minecodex-todo] .mct-check svg { width:.9em; height:.9em; stroke:var(--mct-on); stroke-width:3; opacity:0; transition:opacity .15s; }
[data-minecodex-todo] .mct-item[data-done] .mct-check { background:var(--mct-accent); border-color:var(--mct-accent); }
[data-minecodex-todo] .mct-item[data-done] .mct-check svg { opacity:1; }
[data-minecodex-todo] .mct-text { flex:1; min-width:0; overflow-wrap:anywhere; word-break:normal; cursor:text; user-select:text; }
[data-minecodex-todo] .mct-item[data-done] .mct-text { opacity:.62; text-decoration:line-through; text-decoration-color:var(--mct-accent); }
[data-minecodex-todo] input { flex:1; min-width:0; width:0; border:0; outline:none; background:transparent; user-select:text; cursor:text; caret-color:var(--mct-accent); }
[data-minecodex-todo] input::placeholder { color:inherit; opacity:.72; }
[data-minecodex-todo] .mct-edit { border-bottom:1.5px solid var(--mct-accent); }
[data-minecodex-todo] .mct-del { width:1.45em; height:1.45em; opacity:0; }
[data-minecodex-todo] .mct-item:hover .mct-del,[data-minecodex-todo] .mct-del:focus-visible { opacity:.72; }
[data-minecodex-todo] .mct-del:hover { opacity:1; background:color-mix(in srgb,var(--mct-fg) 12%,transparent); }
[data-minecodex-todo] .mct-add {
  display:flex; align-items:center; flex:none; gap:.55em; padding:.42em .48em .42em .69em; border-radius:.72em;
  border:1px solid color-mix(in srgb,var(--mct-fg) 12%,transparent); background:color-mix(in srgb,var(--mct-fg) 7%,transparent);
  cursor:text; transition:border-color .15s,background .15s;
}
[data-minecodex-todo] .mct-add:focus-within { border-color:var(--mct-accent); background:color-mix(in srgb,var(--mct-fg) 10%,transparent); }
[data-minecodex-todo] .mct-add>svg { color:var(--mct-accent); }
[data-minecodex-todo] .mct-input { font-size:.96em; }
[data-minecodex-todo] .mct-submit { width:1.86em; height:1.77em; color:var(--mct-on); background:var(--mct-accent); }
[data-minecodex-todo] .mct-submit:disabled { color:inherit; background:transparent; opacity:.48; cursor:default; }
[data-minecodex-todo] .mct-submit:not(:disabled):hover { filter:brightness(1.09); }
[data-minecodex-todo] .mct-foot { display:flex; flex-wrap:wrap; justify-content:flex-end; align-items:center; gap:.26em; }
[data-minecodex-todo] .mct-clear { font-size:.84em; color:color-mix(in srgb,var(--mct-fg) 84%,transparent); padding:.25em .5em; }
[data-minecodex-todo] .mct-clear:hover { background:color-mix(in srgb,var(--mct-fg) 10%,transparent); }
[data-minecodex-todo] .mct-clear[data-armed] { color:var(--mct-accent); font-weight:650; }
[data-minecodex-todo] .mct-undo { display:flex; align-items:center; justify-content:space-between; width:100%; font-size:.86em; }
[data-minecodex-todo] :is(.mct-undo button,.mct-retry) { font-weight:600; color:var(--mct-accent); padding:.24em .4em; }
[data-compact-widgets] [data-minecodex-todo] { font-size:min(var(--mct-size),13px); padding:.46em .72em .6em; }
[data-compact-widgets] [data-minecodex-todo] .mct-body { gap:.28em; margin-top:.33em; }
[data-compact-widgets] [data-minecodex-todo] .mct-item { padding-block:.35em; }
[data-compact-widgets] [data-minecodex-todo] .mct-add { padding-block:.28em; }
@container (max-width: 16em) {
  [data-minecodex-todo] .mct-head { gap:.08em; }
  [data-minecodex-todo] .mct-count::before { display:none; }
  [data-minecodex-todo] .mct-count { margin-inline:.1em; }
  [data-minecodex-todo] .mct-title { font-size:1.03em; }
}
@media (hover:none) {
  [data-minecodex-todo] .mct-del { opacity:.62; }
  [data-minecodex-todo] .mct-grip { opacity:.5; }
}
@media (prefers-reduced-motion:reduce) { [data-minecodex-todo] * { transition:none!important; } }
`;
  const paths = {
    check: 'M5 12.5l4.5 4.5L19 7', plus: 'M12 5v14M5 12h14', x: 'M6 6l12 12M18 6L6 18', fold: 'M6 9l6 6 6-6',
    more: 'M5 12h.01M12 12h.01M19 12h.01', enter: 'M19 5v9H5m5-5-5 5 5 5',
    list: 'M3 7l2 2 4-5M3 16l2 2 4-5M13 7h8M13 16h8',
  };
  const svgNamespace = 'http://www.w3.org/2000/svg';

  function create(doc, props, { fonts = {}, marks = [], preview = false, maxText = 200 } = {}) {
    const el = (tag, attributes = {}, ...children) => {
      const node = doc.createElement(tag);
      for (const [key, value] of Object.entries(attributes)) {
        if (value === false || value == null) continue;
        node.setAttribute(key, value === true ? '' : value);
      }
      node.append(...children);
      return node;
    };
    const svg = (name, mark) => {
      const icon = doc.createElementNS(svgNamespace, 'svg');
      icon.setAttribute('viewBox', '0 0 24 24');
      icon.setAttribute('aria-hidden', 'true');
      const path = doc.createElementNS(svgNamespace, 'path');
      path.setAttribute('d', mark?.d ?? paths[name]);
      if (mark) {
        path.setAttribute('fill', 'currentColor');
        path.setAttribute('fill-rule', 'evenodd');
        path.setAttribute('stroke', 'none');
      }
      icon.append(path);
      return icon;
    };
    const card = el('section', { 'data-minecodex-todo': '', role: 'region', 'aria-label': props.title });
    const unit = n => preview ? 'calc(' + n + ' * .1cqw)' : n + 'px';
    const rgb = value => {
      const str = String(value || '').replace('#','');
      const hex = str.length <= 4 ? [...str.slice(0, 3)].map(c => c + c).join('') : str.slice(0,6);
      const n = parseInt(hex, 16);
      return [n >> 16 & 255, n >> 8 & 255, n & 255];
    };
    const [r,g,b] = rgb(props.color2);
    const theme = {
      '--mct-font': fonts[props.font] ?? fonts.sans ?? 'system-ui, sans-serif',
      '--mct-size': unit(props.size), '--mct-fg': props.color, '--mct-accent': props.color2,
      '--mct-on': (r * 299 + g * 587 + b * 114) > 156000 ? '#161323' : '#fff',
      '--mct-panel': 'rgba(' + rgb(props.panel).join(',') + ',' + props.glass + ')',
      '--mct-blur': unit(Math.max(10, props.blur ?? 16)), '--mct-radius': unit(props.radius ?? 14),
    };
    for (const [key, value] of Object.entries(theme)) card.style.setProperty(key, value);
    const sheet = el('style');
    sheet.textContent = css;
    const mark = svg('list', marks.find(m => m.theme === props.look));
    mark.setAttribute('class', 'mct-mark');
    const title = el('span', { class:'mct-title', title:props.title }, props.title);
    const count = el('span', { class:'mct-count', 'aria-live':'polite' });
    const more = el('button', { class:'mct-more', type:'button', 'aria-label':'整理待办', title:'整理待办' }, svg('more'));
    const fold = el('button', { class:'mct-fold', type:'button' }, svg('fold'));
    const list = el('ul', { class:'mct-list' });
    const input = el('input', { class:'mct-input', type:'text', maxlength:String(maxText), placeholder:'添加一项待办', 'aria-label':'添加任务', autocomplete:'off' });
    const submit = el('button', { class:'mct-submit', 'aria-label':'确认添加', type:'submit', title:'添加（Enter）', disabled:true }, svg('enter'));
    const add = el('form', { class:'mct-add' }, svg('plus'), input, submit);
    const clear = el('button', { class:'mct-clear', type:'button' }, '清除已完成');
    const clearAll = el('button', { class:'mct-clear', type:'button', 'data-clear-all':'' }, '清空全部');
    const undo = el('button', { type:'button' }, '撤销');
    const removed = el('span');
    const feedback = el('div', { class:'mct-undo', role:'status', hidden:true }, removed, undo);
    const foot = el('div', { class:'mct-foot', hidden:true }, clear, clearAll);
    const body = el('div', { class:'mct-body' }, list, add, foot, feedback);
    card.append(sheet, el('header', { class:'mct-head' }, mark, title, count, more, fold), body);
    function sync({items,collapsed}, menu, armed) {
      const n = items.length, done = items.filter(item => item.done).length;
      count.textContent = n ? done + ' / ' + n : '';
      count.style.setProperty('--mct-done', (n ? done / n * 100 : 0) + '%');
      count.title = done === n ? '全部完成' : '还剩 ' + (n-done) + ' 项';
      count.setAttribute('aria-label', '已完成 ' + done + ' 项，共 ' + n + ' 项');
      count.hidden = !n;
      more.hidden = !n;
      more.setAttribute('aria-expanded', String(Boolean(menu && n)));
      list.hidden = !n;
      foot.hidden = !menu || !n;
      clear.hidden = !done || Boolean(armed);
      clear.textContent = '清除已完成（' + done + '）';
      clearAll.toggleAttribute('data-armed', !!armed);
      clearAll.textContent = armed ? '确认清空全部 ' + n + ' 项？' : '清空全部';
      card.toggleAttribute('data-collapsed', !!collapsed);
      fold.setAttribute('aria-expanded', String(!collapsed));
      fold.setAttribute('aria-label', collapsed ? '展开待办' : '收起待办');
    }
    function row(item) {
      const check = el('button', { class:'mct-check', type:'button', role:'checkbox', 'aria-checked':String(item.done), 'aria-label':'完成 ' + item.text }, svg('check'));
      const label = el('div', { class:'mct-text', title:'点一下修改', role:'button', tabindex:'0' }, item.text);
      const del = el('button', { class:'mct-del', type:'button', 'aria-label':'删除 ' + item.text, title:'删除' }, svg('x'));
      const grip = el('span', { class:'mct-grip', title:'拖动排序，或在勾选框上按 Alt 和方向键', 'aria-hidden':'true' });
      const node = el('li', { class:'mct-item', 'data-id':item.id, 'data-done':item.done }, grip, check, label, del);
      return { node, check, label, del, grip };
    }
    return { card, body, fold, more, list, input, submit, add, clear, clearAll, undo, removed, feedback, el, sync, row };
  }
  if (typeof module !== 'undefined') module.exports = {create};
  else root.MineCodexTodoView = {create};
})(globalThis);
