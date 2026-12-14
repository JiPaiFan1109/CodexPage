var MineCodexRenderer = (() => {
  var __create = Object.create;
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __getProtoOf = Object.getPrototypeOf;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __commonJS = (cb, mod) => function __require() {
    return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
  };
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
    // If the importer is in node compatibility mode or this is not an ESM
    // file that has been converted to a CommonJS file using a Babel-
    // compatible transform (i.e. "__esModule" has not been set), then set
    // "default" to the CommonJS "module.exports" for node compatibility.
    isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
    mod
  ));
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

  // engine/minecodex/todo-view.cjs
  var require_todo_view = __commonJS({
    "engine/minecodex/todo-view.cjs"(exports, module) {
      (function(root) {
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
          check: "M5 12.5l4.5 4.5L19 7",
          plus: "M12 5v14M5 12h14",
          x: "M6 6l12 12M18 6L6 18",
          fold: "M6 9l6 6 6-6",
          more: "M5 12h.01M12 12h.01M19 12h.01",
          enter: "M19 5v9H5m5-5-5 5 5 5",
          list: "M3 7l2 2 4-5M3 16l2 2 4-5M13 7h8M13 16h8"
        };
        const svgNamespace2 = "http://www.w3.org/2000/svg";
        function create(doc, props, { fonts: fonts3 = {}, marks = [], preview = false, maxText = 200 } = {}) {
          const el = (tag, attributes = {}, ...children) => {
            const node = doc.createElement(tag);
            for (const [key, value] of Object.entries(attributes)) {
              if (value === false || value == null) continue;
              node.setAttribute(key, value === true ? "" : value);
            }
            node.append(...children);
            return node;
          };
          const svg = (name, mark2) => {
            const icon = doc.createElementNS(svgNamespace2, "svg");
            icon.setAttribute("viewBox", "0 0 24 24");
            icon.setAttribute("aria-hidden", "true");
            const path = doc.createElementNS(svgNamespace2, "path");
            path.setAttribute("d", mark2?.d ?? paths[name]);
            if (mark2) {
              path.setAttribute("fill", "currentColor");
              path.setAttribute("fill-rule", "evenodd");
              path.setAttribute("stroke", "none");
            }
            icon.append(path);
            return icon;
          };
          const card = el("section", { "data-minecodex-todo": "", role: "region", "aria-label": props.title });
          const unit = (n) => preview ? "calc(" + n + " * .1cqw)" : n + "px";
          const rgb = (value) => {
            const str = String(value || "").replace("#", "");
            const hex2 = str.length <= 4 ? [...str.slice(0, 3)].map((c) => c + c).join("") : str.slice(0, 6);
            const n = parseInt(hex2, 16);
            return [n >> 16 & 255, n >> 8 & 255, n & 255];
          };
          const [r, g, b] = rgb(props.color2);
          const theme = {
            "--mct-font": fonts3[props.font] ?? fonts3.sans ?? "system-ui, sans-serif",
            "--mct-size": unit(props.size),
            "--mct-fg": props.color,
            "--mct-accent": props.color2,
            "--mct-on": r * 299 + g * 587 + b * 114 > 156e3 ? "#161323" : "#fff",
            "--mct-panel": "rgba(" + rgb(props.panel).join(",") + "," + props.glass + ")",
            "--mct-blur": unit(Math.max(10, props.blur ?? 16)),
            "--mct-radius": unit(props.radius ?? 14)
          };
          for (const [key, value] of Object.entries(theme)) card.style.setProperty(key, value);
          const sheet = el("style");
          sheet.textContent = css;
          const mark = svg("list", marks.find((m) => m.theme === props.look));
          mark.setAttribute("class", "mct-mark");
          const title = el("span", { class: "mct-title", title: props.title }, props.title);
          const count = el("span", { class: "mct-count", "aria-live": "polite" });
          const more = el("button", { class: "mct-more", type: "button", "aria-label": "\u6574\u7406\u5F85\u529E", title: "\u6574\u7406\u5F85\u529E" }, svg("more"));
          const fold = el("button", { class: "mct-fold", type: "button" }, svg("fold"));
          const list = el("ul", { class: "mct-list" });
          const input = el("input", { class: "mct-input", type: "text", maxlength: String(maxText), placeholder: "\u6DFB\u52A0\u4E00\u9879\u5F85\u529E", "aria-label": "\u6DFB\u52A0\u4EFB\u52A1", autocomplete: "off" });
          const submit = el("button", { class: "mct-submit", "aria-label": "\u786E\u8BA4\u6DFB\u52A0", type: "submit", title: "\u6DFB\u52A0\uFF08Enter\uFF09", disabled: true }, svg("enter"));
          const add = el("form", { class: "mct-add" }, svg("plus"), input, submit);
          const clear = el("button", { class: "mct-clear", type: "button" }, "\u6E05\u9664\u5DF2\u5B8C\u6210");
          const clearAll = el("button", { class: "mct-clear", type: "button", "data-clear-all": "" }, "\u6E05\u7A7A\u5168\u90E8");
          const undo = el("button", { type: "button" }, "\u64A4\u9500");
          const removed = el("span");
          const feedback = el("div", { class: "mct-undo", role: "status", hidden: true }, removed, undo);
          const foot = el("div", { class: "mct-foot", hidden: true }, clear, clearAll);
          const body = el("div", { class: "mct-body" }, list, add, foot, feedback);
          card.append(sheet, el("header", { class: "mct-head" }, mark, title, count, more, fold), body);
          function sync({ items, collapsed }, menu, armed) {
            const n = items.length, done = items.filter((item) => item.done).length;
            count.textContent = n ? done + " / " + n : "";
            count.style.setProperty("--mct-done", (n ? done / n * 100 : 0) + "%");
            count.title = done === n ? "\u5168\u90E8\u5B8C\u6210" : "\u8FD8\u5269 " + (n - done) + " \u9879";
            count.setAttribute("aria-label", "\u5DF2\u5B8C\u6210 " + done + " \u9879\uFF0C\u5171 " + n + " \u9879");
            count.hidden = !n;
            more.hidden = !n;
            more.setAttribute("aria-expanded", String(Boolean(menu && n)));
            list.hidden = !n;
            foot.hidden = !menu || !n;
            clear.hidden = !done || Boolean(armed);
            clear.textContent = "\u6E05\u9664\u5DF2\u5B8C\u6210\uFF08" + done + "\uFF09";
            clearAll.toggleAttribute("data-armed", !!armed);
            clearAll.textContent = armed ? "\u786E\u8BA4\u6E05\u7A7A\u5168\u90E8 " + n + " \u9879\uFF1F" : "\u6E05\u7A7A\u5168\u90E8";
            card.toggleAttribute("data-collapsed", !!collapsed);
            fold.setAttribute("aria-expanded", String(!collapsed));
            fold.setAttribute("aria-label", collapsed ? "\u5C55\u5F00\u5F85\u529E" : "\u6536\u8D77\u5F85\u529E");
          }
          function row(item) {
            const check = el("button", { class: "mct-check", type: "button", role: "checkbox", "aria-checked": String(item.done), "aria-label": "\u5B8C\u6210 " + item.text }, svg("check"));
            const label = el("div", { class: "mct-text", title: "\u70B9\u4E00\u4E0B\u4FEE\u6539", role: "button", tabindex: "0" }, item.text);
            const del = el("button", { class: "mct-del", type: "button", "aria-label": "\u5220\u9664 " + item.text, title: "\u5220\u9664" }, svg("x"));
            const grip = el("span", { class: "mct-grip", title: "\u62D6\u52A8\u6392\u5E8F\uFF0C\u6216\u5728\u52FE\u9009\u6846\u4E0A\u6309 Alt \u548C\u65B9\u5411\u952E", "aria-hidden": "true" });
            const node = el("li", { class: "mct-item", "data-id": item.id, "data-done": item.done }, grip, check, label, del);
            return { node, check, label, del, grip };
          }
          return { card, body, fold, more, list, input, submit, add, clear, clearAll, undo, removed, feedback, el, sync, row };
        }
        if (typeof module !== "undefined") module.exports = { create };
        else root.MineCodexTodoView = { create };
      })(globalThis);
    }
  });

  // engine/minecodex/send-marks.cjs
  var require_send_marks = __commonJS({
    "engine/minecodex/send-marks.cjs"(exports, module) {
      (function(root) {
        const list = [
          ["gallery-giyu", "tide", "\u6F6E\u6C50", "#06426c", "#93e8ff", "ripple", 50, "M1.5 14.6C5 14.2 6.4 8 10.2 5.6c3.7-2.4 9.4-1.6 11.9 3.3-2.7-1.7-6.8-1-7.1 2.3-.2 2.4 3.8 3.6 5.1.8.5 4.9-5.2 7-9.2 4C8 14 6 15.6 1.5 14.6ZM2 17c5.7 1.1 5.3-1.4 10 1.4 3.2 1.6 6.3.6 8.8-.8C16.3 24 7.8 21 2 17Z"],
          ["gallery-paddock", "apex", "\u51B2\u7EBF", "#ffffff", "#ed263e", "flight", 30, "M1.7 18.5 10 5.4h4.9L6.6 18.5Zm7.4 0L17.4 5.4l4.9 0L14 18.5ZM18 16h2.5v2.5H18zm2.5-2.5H23V16h-2.5z"],
          ["gallery-shinobu", "moth", "\u8776\u7FBD", "#492673", "#e1caff", "pulse", 50, "M11.2 13C5.1 13.2 2 10.5 1.4 3c5.8 1 9.1 3.8 9.8 10Zm1.6 0C13.5 6.8 16.8 4 22.6 3c-.6 7.5-3.7 10.2-9.8 10Zm-1.6 1.6c-1.3 6.8-5.6 8.2-7.1 4.3-1-3.7 2.1-5.3 7.1-4.3Zm1.6 0c5-1 8.1.6 7.1 4.3-1.5 3.9-5.8 2.5-7.1-4.3Z"],
          ["bit", "orbit", "\u661F\u8F68", "#ffebac", "#056449", "sparks", 50, "M12 1.5 14 9l6 2-6 2-2 7.5L10 13l-6-2 6-2zM6.7 7.6C-5 19.2 6.9 23.6 19.9 10.3c6.6-7.1-.1-8-5.1-4.6 9.6-3.3 2.3 6.8-6.2 10.1C.6 19.1 3.6 11.6 6.7 7.6ZM19 15l.8 2.1L22 18l-2.2.9L19 21l-.8-2.1L16 18l2.2-.9z"],
          ["gallery-rengoku", "blaze", "\u7130\u5FC3", "#8d2613", "#ffca53", "sparks", 50, "M10 22c-7.4-1.8-9.2-8.2-5-14.5.3 2.1 1 3.6 2.6 4.4C7 7.1 11.4 4.4 10.3.8c5.3 2 7 6.5 6.2 10.7 1.8-1 2.4-2.2 2.9-4.2C23 15 19 20.6 14 22c2.3-3.3 1.5-6.2-2.1-9.7C12.8 16 7.4 18.3 10 22Z"],
          ["fortune", "seal", "\u4E00\u7B7E", "#fff4dc", "#b34532", "none", 24, "M11 2h2v2h7v2h-7v2.4h5.6v2H5.4v-2H11V6H4V4h7ZM5 12.5h14V22H5ZM7.5 15v4.5h9V15Z"],
          ["gallery-mitsuri", "knot", "\u5FC3\u7ED3", "#8d2243", "#ffbdd6", "pulse", 50, "M12 21C5.8 16.8 1.2 12.3 1.8 7.8c.5-4.5 6.1-6.1 9.1-2.7L12 6.4l1-1.3c3.1-3.4 8.7-1.8 9.2 2.7.6 4.5-4 9-10.2 13.2Zm0-13c.2 3.7-1.1 4.8-4.5 5.3 3.1.4 4.1 1.2 4.5 4.4.4-3.2 1.4-4 4.5-4.4C13.1 12.8 12 11.7 12 8Z"],
          ["term", "prompt", "\u56DE\u8F66", "#002923", "#5bf5bd", "glitch", 28, "M2.5 5.5 5 3 13.8 12 5 21l-2.5-2.5L9 12Zm10.2 11.4h9.2v3.2h-9.2z"],
          ["gallery-muichiro", "mist", "\u6D41\u4E91", "#0c525b", "#b1f6eb", "flight", 50, "M1 9.8h6.3C7.5 2 18.2 1 20 8.2c5.6 1 4.2 8.1-1.3 8.1h-6.5l3.2-3h3.2c2.1 0 2.1-2.5-.3-2.5h-1.2c.7-6.4-8-5.3-6.4 1.7H3.2ZM.8 15h10.6l-3 2.8H3.1zm5.3 4.5h12l-2 2H8.2z"],
          ["gallery-obanai", "coil", "\u94F6\u73AF", "#152a32", "#dbe6f0", "ripple", 50, "M19 2.1c-3 .4-5.6 2-5.9 4.1-.4 2.8 2.9 3.5 4.3 5.6 3.6 5.6-6.1 10.8-10.4 5.2-3-4.2.2-9.1 4.1-9.7L11 4c-8.2.6-12 11.3-5.6 16.3 7.1 5.6 17.8-.2 16.2-8.6-.5-2.3-2.3-3.8-3.9-4.7 1.5-.1 3.7-1.7 4.7-3.4L19 2.1Zm-.9 2a.8.8 0 1 1 0 1.6.8.8 0 1 1 0-1.6ZM10 11c5-2 7.4 4.9 2.2 6.1 2-2.7.7-4.9-2.2-6.1Z"],
          ["gallery-sanemi", "gust", "\u75BE\u98CE", "#103f36", "#aceda8", "flight", 50, "M3 15.8C5.5 6 11.5 4 22 4c-6.3 3-11.4 8-14 15L3 15.8ZM8 22c3.9-4.3 6.5-11 14.5-13-1 4.4-6.8 11-14.5 13ZM1.2 12C1.4 6.7 6.5 2 13 2 7.1 3.4 5.2 8.5 1.2 12Z"],
          ["gallery-tengen", "beat", "\u97F3\u5F8B", "#612044", "#ffb3d8", "sparks", 34, "M1 10h3v4H1zm4.7-5h3v14h-3zm4.8-3h3v20h-3zm4.8 4h3v12h-3zm4.7 4h3v4h-3z"],
          ["gallery-gyomei", "summit", "\u5C71\u5CB3", "#412916", "#ecd19e", "pulse", 33, "M.8 19 9 6l4.1 6.6 2.4-3.3L23 19ZM6 16.5h6L9 11ZM15 6a2.8 2.8 0 1 1 5.6 0A2.8 2.8 0 0 1 15 6Z"]
        ];
        const marks = list.map(([theme, icon, name, color2, color22, feedback, radius, d]) => ({ theme, icon, name, color: color2, color2: color22, feedback, radius, d }));
        const get = (key) => marks.find((m) => m.icon === key);
        const svg = (key, ink) => '<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path fill-rule="evenodd" fill="' + ink + '" d="' + get(key).d + '"/></svg>';
        const api = { marks, get, svg };
        if (typeof module !== "undefined") module.exports = api;
        else root.sendMarks = api;
      })(globalThis);
    }
  });

  // engine/minecodex/fortune-cards.cjs
  var require_fortune_cards = __commonJS({
    "engine/minecodex/fortune-cards.cjs"(exports, module) {
      (function exposeFortuneCards(scope) {
        "use strict";
        const cards = [
          ["\u4E2D\u5409", "\u7ED9\u82B1\u74F6\u6DFB\u679D\u82B1", "\u597D\u74F6\u5B50\u53EA\u88C5\u7070"],
          ["\u5C0F\u5409", "\u7ED9\u6C34\u676F\u7EED\u6EE1\u6C34", "\u8BA9\u7A7A\u676F\u7B49\u5230\u5929\u9ED1"],
          ["\u5409", "\u7559\u5FC3\u8DEF\u8FB9\u5C0F\u82B1", "\u4E00\u8DEF\u53EA\u8BA4\u8DEF\u724C"],
          ["\u5927\u5409", "\u5348\u540E\u6563\u6563\u6B65", "\u548C\u6C99\u53D1\u957F\u5728\u4E00\u8D77"],
          ["\u4E2D\u5409", "\u5B66\u505A\u4E00\u9053\u5BB6\u5E38\u83DC", "\u83DC\u8C31\u8D8A\u6512\u8D8A\u539A"],
          ["\u5C0F\u5409", "\u5C1D\u4E00\u53E3\u65F6\u4EE4\u6C34\u679C", "\u751C\u679C\u7559\u5230\u6253\u852B\u513F"],
          ["\u5409", "\u7ED9\u4E91\u6735\u8D77\u4E2A\u540D", "\u53EA\u8BA4\u5F97\u68C9\u82B1\u7CD6"],
          ["\u672B\u5409", "\u7761\u524D\u7FFB\u4E24\u9875\u4E66", "\u8DDF\u6708\u4EAE\u6BD4\u665A\u7761"],
          ["\u5927\u5409", "\u7ED9\u9633\u53F0\u6DFB\u70B9\u7EFF", "\u7A7A\u82B1\u76C6\u91CC\u79CD\u7A7A\u6C14"],
          ["\u4E2D\u5409", "\u64E6\u4EAE\u4E00\u9762\u5C0F\u955C\u5B50", "\u53EA\u987E\u7167\u4E0D\u987E\u7B11"],
          ["\u5C0F\u5409", "\u542C\u5B8C\u4E00\u9996\u8001\u6B4C", "\u524D\u594F\u4E00\u54CD\u5C31\u5207\u6B4C"],
          ["\u5409", "\u8212\u8212\u670D\u670D\u4F38\u61D2\u8170", "\u521A\u4F38\u4E00\u534A\u5C31\u6536\u5DE5"],
          ["\u5927\u5409", "\u914D\u597D\u6210\u53CC\u7684\u889C\u5B50", "\u8BA9\u889C\u5B50\u5404\u5954\u4E1C\u897F"],
          ["\u4E2D\u5409", "\u8BA4\u771F\u5403\u987F\u65E9\u996D", "\u628A\u65E9\u996D\u62D6\u6210\u5348\u996D"],
          ["\u5409", "\u5938\u5938\u638C\u52FA\u7684\u4EBA", "\u53EA\u987E\u57CB\u5934\u6DFB\u996D"],
          ["\u5C0F\u5409", "\u8D77\u8EAB\u671B\u671B\u8FDC\u5904", "\u8FDE\u5237\u51E0\u5C4F\u6D88\u606F"],
          ["\u4E2D\u5409", "\u968F\u624B\u753B\u53EA\u5C0F\u732B", "\u6570\u5B83\u6709\u51E0\u6839\u80E1\u987B"],
          ["\u5409", "\u628A\u7A97\u5E18\u62C9\u5F00", "\u8BA9\u9633\u5149\u5403\u95ED\u95E8\u7FB9"],
          ["\u5927\u5409", "\u7ED9\u597D\u5403\u7684\u62CD\u5F20\u7167", "\u62CD\u5230\u9762\u6761\u90FD\u5768\u4E86"],
          ["\u5C0F\u5409", "\u7ED9\u5348\u996D\u7559\u65F6\u95F4", "\u4E00\u53E3\u996D\u914D\u4E09\u4EF6\u4E8B"],
          ["\u5409", "\u9012\u5F20\u5C0F\u7EB8\u6761", "\u5B57\u5C0F\u5F97\u50CF\u829D\u9EBB"],
          ["\u672B\u5409", "\u7ED9\u4ECA\u5929\u7559\u70B9\u4F59\u91CF", "\u628A\u65E5\u7A0B\u6392\u6EE1"],
          ["\u5C0F\u5409", "\u62CD\u4E00\u5F20\u5168\u5BB6\u798F", "\u62CD\u7167\u7684\u4EBA\u603B\u7F3A\u5E2D"],
          ["\u4E2D\u5409", "\u7ED9\u8033\u6735\u653E\u4E2A\u5047", "\u54EA\u513F\u70ED\u95F9\u5F80\u54EA\u94BB"],
          ["\u5927\u5409", "\u7EA6\u670B\u53CB\u901B\u5C0F\u5DF7", "\u8FD8\u6CA1\u901B\u5C31\u95EE\u591A\u8FDC"],
          ["\u5409", "\u6362\u4E2A\u4F4D\u7F6E\u5750\u5750", "\u56DE\u56DE\u90FD\u5B88\u8001\u5730\u65B9"],
          ["\u5C0F\u5409", "\u7FFB\u7FFB\u65E7\u76F8\u518C", "\u53EA\u6311\u53D1\u578B\u770B"],
          ["\u4E2D\u5409", "\u51FA\u95E8\u6652\u4F1A\u513F\u592A\u9633", "\u53EA\u6652\u88AB\u5B50\u4E0D\u6652\u4EBA"],
          ["\u5409", "\u8BB0\u4E0B\u4E00\u53E5\u8DA3\u8BDD", "\u7B11\u5B8C\u5C31\u5FD8\u4E86"],
          ["\u5927\u5409", "\u5E26\u4E00\u74F6\u6C34\u51FA\u95E8", "\u51FA\u95E8\u5FD8\u4E86\u62E7\u74F6\u76D6"],
          ["\u4E2D\u5409", "\u7ED9\u96E8\u4F1E\u667E\u667E\u7FC5\u8180", "\u6E7F\u4F1E\u7A9D\u5728\u89D2\u843D"],
          ["\u5C0F\u5409", "\u6536\u62FE\u624B\u8FB9\u684C\u9762", "\u4E0D\u505C\u632A\u540C\u4E00\u5806\u7EB8"],
          ["\u672B\u5409", "\u54FC\u9996\u8DD1\u8C03\u7684\u5C0F\u66F2", "\u5F00\u53E3\u5148\u627E\u51C6\u8C03"],
          ["\u5409", "\u628A\u5348\u4F11\u7559\u7ED9\u81EA\u5DF1", "\u8FDE\u53D1\u5446\u90FD\u770B\u8868"],
          ["\u5927\u5409", "\u548C\u670B\u53CB\u4E0B\u76D8\u68CB", "\u6094\u68CB\u8FD8\u88C5\u7CCA\u6D82"],
          ["\u4E2D\u5409", "\u627E\u8001\u540C\u5B66\u804A\u51E0\u53E5", "\u53EA\u5728\u5408\u7167\u91CC\u78B0\u9762"],
          ["\u5C0F\u5409", "\u628A\u7EAA\u5FF5\u65E5\u5708\u8D77\u6765", "\u8FC7\u5B8C\u624D\u60F3\u8D77"],
          ["\u5409", "\u634F\u4E2A\u5C0F\u6CE5\u4EBA", "\u4E00\u4E0A\u6765\u5C31\u96D5\u7709\u6BDB"],
          ["\u5927\u5409", "\u7ED9\u94A5\u5319\u5B89\u4E2A\u5BB6", "\u6BCF\u5929\u90FD\u73A9\u6349\u8FF7\u85CF"],
          ["\u4E2D\u5409", "\u5C1D\u5C1D\u5F53\u5B63\u852C\u83DC", "\u53EA\u8DDF\u571F\u8C46\u6253\u4EA4\u9053"],
          ["\u5409", "\u8FDB\u95E8\u5148\u6253\u4E2A\u62DB\u547C", "\u8FDB\u95E8\u5C31\u627E\u9065\u63A7\u5668"],
          ["\u5C0F\u5409", "\u559D\u6C34\u518D\u4F38\u4E2A\u61D2\u8170", "\u5FD9\u5230\u5FD8\u8BB0\u4F11\u606F"],
          ["\u4E2D\u5409", "\u8BD5\u4E00\u6761\u65B0\u8DEF\u7EBF", "\u51FA\u95E8\u5C31\u8D70\u8001\u8DEF"],
          ["\u5409", "\u628A\u4E66\u644A\u5728\u7A97\u8FB9", "\u534A\u5929\u8FD8\u5728\u770B\u76EE\u5F55"],
          ["\u5927\u5409", "\u542C\u542C\u98CE\u5439\u6811\u53F6", "\u5F00\u7740\u97F3\u4E50\u627E\u9E1F\u9E23"],
          ["\u672B\u5409", "\u5141\u8BB8\u81EA\u5DF1\u6162\u534A\u62CD", "\u548C\u79D2\u9488\u8F83\u52B2"],
          ["\u5C0F\u5409", "\u753B\u5F20\u6563\u6B65\u5730\u56FE", "\u6F0F\u4E86\u6700\u7231\u7684\u90A3\u5BB6\u5E97"],
          ["\u4E2D\u5409", "\u968F\u8EAB\u5E26\u5757\u5C0F\u997C\u5E72", "\u997C\u5E72\u57AB\u5728\u4E66\u5305\u5E95"],
          ["\u5409", "\u7ED9\u62BD\u5C49\u817E\u70B9\u7A7A", "\u628A\u6742\u7269\u642C\u4E2A\u5BB6"],
          ["\u5927\u5409", "\u7ED9\u670B\u53CB\u53D1\u4E2A\u95EE\u5019", "\u7B49\u5230\u6709\u4E8B\u624D\u8054\u7CFB"],
          ["\u4E2D\u5409", "\u53BB\u8857\u89D2\u95FB\u9762\u5305\u9999", "\u8DEF\u8FC7\u53EA\u770B\u62DB\u724C"],
          ["\u5C0F\u5409", "\u7ED9\u665A\u996D\u817E\u51FA\u4F4D\u7F6E", "\u8BA9\u70B9\u5FC3\u62A2\u4E86\u5EA7"],
          ["\u5409", "\u7ED9\u4E66\u5939\u5F20\u4E66\u7B7E", "\u6BCF\u56DE\u90FD\u4ECE\u5934\u7FFB"],
          ["\u4E2D\u5409", "\u62C9\u628A\u6905\u5B50\u770B\u65E5\u843D", "\u5750\u4E0B\u8FD8\u80CC\u5BF9\u897F\u8FB9"],
          ["\u5927\u5409", "\u7A7F\u4E0A\u559C\u6B22\u7684\u8863\u88F3", "\u4E00\u76F4\u7B49\u597D\u65E5\u5B50"],
          ["\u5C0F\u5409", "\u542C\u542C\u7A97\u5916\u7684\u96E8", "\u5FD9\u7740\u6570\u96E8\u70B9"],
          ["\u5409", "\u7ED9\u9762\u6761\u5367\u4E2A\u86CB", "\u5149\u987E\u714E\u86CB\u5FD8\u4E86\u9762"],
          ["\u672B\u5409", "\u8BA9\u665A\u98CE\u9001\u4E00\u7A0B", "\u628A\u811A\u6B65\u50AC\u5F97\u592A\u6025"],
          ["\u4E2D\u5409", "\u70B9\u83DC\u524D\u95EE\u95EE\u670B\u53CB", "\u66FF\u5168\u684C\u90FD\u52A0\u8FA3"],
          ["\u5927\u5409", "\u548C\u5BB6\u4EBA\u804A\u804A\u8FD1\u51B5", "\u9694\u7740\u624B\u673A\u70B9\u5934"],
          ["\u5409", "\u5148\u62FC\u4E00\u5C0F\u5757\u62FC\u56FE", "\u8DDF\u6700\u540E\u4E00\u5757\u8F83\u52B2"],
          ["\u5C0F\u5409", "\u559D\u676F\u6E29\u6C34\u518D\u51FA\u95E8", "\u4E00\u676F\u6C34\u70ED\u4E09\u56DE"],
          ["\u5927\u5409", "\u7ED9\u978B\u5B50\u63B8\u63B8\u7070", "\u53EA\u64E6\u5DE6\u811A\u90A3\u53EA"],
          ["\u4E2D\u5409", "\u5B89\u5B89\u7A33\u7A33\u6B47\u4F1A\u513F", "\u628A\u7A7A\u6863\u90FD\u5207\u788E"],
          ["\u5409", "\u6362\u5957\u5E72\u51C0\u5E8A\u5355", "\u6A2A\u7AD6\u94FA\u53CD\u4E09\u56DE"],
          ["\u5C0F\u5409", "\u722C\u51E0\u7EA7\u53F0\u9636\u770B\u666F", "\u5149\u987E\u7740\u6570\u53F0\u9636"],
          ["\u4E2D\u5409", "\u7ED9\u7167\u7247\u5199\u884C\u5C0F\u5B57", "\u5730\u540D\u5168\u9760\u731C"],
          ["\u5409", "\u6491\u628A\u4F1E\u8D70\u8D70", "\u4E00\u51FA\u95E8\u5C31\u8E29\u6C34\u5751"],
          ["\u5927\u5409", "\u627E\u627E\u5929\u4E0A\u7684\u6708\u4EAE", "\u53EA\u5BF9\u7740\u7167\u7247\u770B"],
          ["\u672B\u5409", "\u7B49\u4E00\u6735\u82B1\u6162\u6162\u5F00", "\u4E00\u5929\u91CF\u4E09\u56DE\u4E2A\u5934"],
          ["\u5C0F\u5409", "\u968F\u610F\u6D82\u4E0A\u51E0\u7B14", "\u8D77\u7B14\u5C31\u642C\u51FA\u5C3A\u5B50"],
          ["\u4E2D\u5409", "\u8FB9\u6563\u6B65\u8FB9\u804A\u5BB6\u5E38", "\u8D70\u7740\u8D70\u7740\u53D8\u7ADE\u8D70"],
          ["\u5409", "\u5439\u4E00\u4E32\u80A5\u7682\u6CE1", "\u89C1\u4E00\u4E2A\u6233\u4E00\u4E2A"],
          ["\u5927\u5409", "\u6D17\u51C0\u624B\u8FB9\u7684\u676F\u5B50", "\u7559\u7740\u8336\u5708\u753B\u5E74\u8F6E"],
          ["\u4E2D\u5409", "\u628A\u4E00\u5C01\u4FE1\u5199\u5B8C", "\u53CD\u590D\u7422\u78E8\u79F0\u547C"],
          ["\u5C0F\u5409", "\u770B\u770B\u8FDC\u5904\u7684\u5C4B\u9876", "\u62AC\u5934\u53EA\u987E\u770B\u949F"],
          ["\u5409", "\u5148\u53E0\u597D\u4E00\u4EF6\u8863\u670D", "\u7B49\u8863\u670D\u5806\u6210\u5C71"],
          ["\u4E2D\u5409", "\u53BB\u83DC\u573A\u8F6C\u4E00\u5708", "\u62CE\u56DE\u4E00\u888B\u5FD8\u4E86\u8471"],
          ["\u5927\u5409", "\u542C\u4EBA\u8BB2\u5B8C\u6545\u4E8B", "\u62A2\u7740\u731C\u7ED3\u5C40"],
          ["\u5C0F\u5409", "\u968F\u4E00\u9996\u6B4C\u8F7B\u8F7B\u6643", "\u677F\u7740\u8138\u8DF3\u821E"],
          ["\u5409", "\u548C\u8001\u53CB\u559D\u676F\u8336", "\u6BCF\u56DE\u90FD\u8BF4\u6539\u5929"],
          ["\u672B\u5409", "\u628A\u665A\u95F4\u6D88\u606F\u9759\u97F3", "\u6795\u8FB9\u8FD8\u5728\u53EE\u549A\u54CD"],
          ["\u4E2D\u5409", "\u542C\u957F\u8F88\u8BF4\u8BF4\u5F53\u5E74", "\u95EE\u5B8C\u53C8\u5FD9\u7740\u63D2\u8BDD"],
          ["\u5927\u5409", "\u62BD\u7A7A\u770B\u770B\u7A97\u5916", "\u9519\u8FC7\u4E00\u573A\u597D\u665A\u971E"],
          ["\u5409", "\u5403\u53E3\u70ED\u4E4E\u7684\u70B9\u5FC3", "\u4E00\u653E\u5C31\u662F\u5927\u534A\u5929"],
          ["\u5C0F\u5409", "\u7ED9\u62D6\u978B\u6392\u6392\u961F", "\u5DE6\u4E00\u53EA\u53F3\u4E00\u53EA"],
          ["\u4E2D\u5409", "\u627E\u90E8\u8001\u7535\u5F71\u91CD\u6E29", "\u7247\u5934\u5C31\u8BB2\u5B8C\u7ED3\u5C40"],
          ["\u5409", "\u6298\u4E00\u53EA\u7EB8\u98DE\u673A", "\u8D77\u98DE\u524D\u5148\u6BD4\u8FDC"],
          ["\u5927\u5409", "\u8FA8\u4E00\u8FA8\u8857\u5934\u82B1\u9999", "\u9022\u82B1\u90FD\u53EB\u5C0F\u767D\u82B1"],
          ["\u672B\u5409", "\u8F6E\u6D41\u8BB2\u4E2A\u7B11\u8BDD", "\u4E24\u4E2A\u4EBA\u62A2\u7740\u8BF4"],
          ["\u5C0F\u5409", "\u7ED9\u73A9\u5076\u6362\u4E2A\u4F4D\u7F6E", "\u8BA9\u5B83\u5929\u5929\u9762\u58C1"],
          ["\u4E2D\u5409", "\u6311\u4E2A\u516C\u56ED\u5750\u5750", "\u8D70\u904D\u516C\u56ED\u6CA1\u6B47\u811A"],
          ["\u5409", "\u5B66\u4E00\u53E5\u5BB6\u4E61\u8BDD", "\u5149\u5B66\u4E2A\u5C3E\u97F3"],
          ["\u5927\u5409", "\u548C\u90BB\u5C45\u9053\u58F0\u65E9", "\u53EA\u8DDF\u5C0F\u72D7\u6253\u62DB\u547C"],
          ["\u4E2D\u5409", "\u7B49\u4E00\u9505\u6C64\u6162\u6162\u9999", "\u4E00\u4F1A\u513F\u6380\u4E00\u6B21\u76D6"],
          ["\u5C0F\u5409", "\u7ED9\u5348\u540E\u6DFB\u70B9\u751C", "\u86CB\u7CD5\u53EA\u95FB\u4E0D\u5C1D"],
          ["\u5409", "\u5199\u4E24\u884C\u5C0F\u8BD7", "\u5F00\u5934\u5C31\u5FD9\u7740\u62BC\u97F5"],
          ["\u4E2D\u5409", "\u7559\u4E00\u70B9\u53D1\u5446\u65F6\u95F4", "\u53D1\u5446\u4E5F\u5B9A\u95F9\u949F"],
          ["\u5927\u5409", "\u8BA4\u771F\u542C\u4E00\u58F0\u9E1F\u53EB", "\u5FD9\u7740\u627E\u9E1F\u5728\u54EA\u513F"],
          ["\u5C0F\u5409", "\u7ED9\u80CC\u5305\u51CF\u51CF\u91CD", "\u628A\u534A\u4E2A\u5BB6\u80CC\u51FA\u95E8"],
          ["\u5409", "\u7ED9\u65E7\u8863\u7F1D\u9897\u6263\u5B50", "\u53EA\u628A\u9488\u7EBF\u76D2\u627E\u9F50"],
          ["\u672B\u5409", "\u7761\u524D\u8BF4\u58F0\u665A\u5B89", "\u665A\u5B89\u4EE5\u540E\u804A\u6574\u665A"],
          ["\u4E2D\u5409", "\u6311\u5F20\u597D\u770B\u7684\u660E\u4FE1\u7247", "\u5199\u5B8C\u5FD8\u4E86\u5BC4"],
          ["\u5927\u5409", "\u5728\u8DEF\u4E0A\u542C\u559C\u6B22\u7684\u6B4C", "\u4E00\u8DEF\u53EA\u54FC\u7B2C\u4E00\u53E5"],
          ["\u5409", "\u770B\u770B\u6C34\u91CC\u7684\u5012\u5F71", "\u6025\u7740\u6254\u5C0F\u77F3\u5934"],
          ["\u5C0F\u5409", "\u7ED9\u6C99\u53D1\u6362\u4E2A\u9760\u57AB", "\u9760\u57AB\u53EA\u7528\u6765\u6446"],
          ["\u4E2D\u5409", "\u7FFB\u5230\u559C\u6B22\u7684\u90A3\u4E00\u9875", "\u975E\u8981\u4E00\u53E3\u6C14\u8BFB\u5B8C"],
          ["\u5409", "\u6CE1\u4E00\u676F\u6E05\u8336", "\u6EE1\u676F\u8336\u53F6\u4E0D\u89C1\u6C34"],
          ["\u5927\u5409", "\u5B66\u4E2A\u62FF\u624B\u5C0F\u628A\u620F", "\u8FD8\u6CA1\u6F14\u5C31\u8BF4\u7834"],
          ["\u672B\u5409", "\u7B49\u98CE\u7B5D\u6162\u6162\u98DE\u9AD8", "\u6CA1\u7B49\u98CE\u6765\u5148\u6492\u624B"],
          ["\u5C0F\u5409", "\u7CFB\u4E2A\u6F02\u4EAE\u8774\u8776\u7ED3", "\u628A\u978B\u5E26\u7CFB\u6210\u6B7B\u6263"],
          ["\u4E2D\u5409", "\u4F38\u4F38\u80F3\u818A\u8E22\u8E22\u817F", "\u5149\u770B\u522B\u4EBA\u8DF3\u821E"],
          ["\u5409", "\u628A\u60E6\u8BB0\u7684\u4E8B\u5199\u4E0B", "\u4E00\u8F6C\u8EAB\u5168\u5FD8\u4E86"],
          ["\u5927\u5409", "\u6311\u4E00\u4EFD\u6C34\u679C\u5206\u4EAB", "\u751C\u6A58\u5B50\u53EA\u5206\u4E00\u74E3"],
          ["\u4E2D\u5409", "\u7ED9\u82B1\u76C6\u8F6C\u4E2A\u65B9\u5411", "\u8001\u8BA9\u4E00\u9762\u6652\u592A\u9633"],
          ["\u5C0F\u5409", "\u628A\u623F\u95F4\u901A\u901A\u98CE", "\u4E00\u6574\u5929\u5173\u7740\u7A97"],
          ["\u5409", "\u8BD5\u7740\u81EA\u5DF1\u5305\u4E2A\u997A\u5B50", "\u7B2C\u4E00\u4E2A\u5C31\u6BD4\u5356\u76F8"],
          ["\u4E2D\u5409", "\u8BF4\u4E00\u53E5\u8F9B\u82E6\u4E86", "\u628A\u5584\u610F\u90FD\u85CF\u8D77\u6765"],
          ["\u5927\u5409", "\u9047\u89C1\u597D\u98CE\u666F\u505C\u4E00\u505C", "\u53EA\u987E\u4F4E\u5934\u8D76\u8DEF"],
          ["\u5C0F\u5409", "\u7ED9\u660E\u5929\u7559\u70B9\u76FC\u5934", "\u4ECA\u665A\u62C6\u5B8C\u6240\u6709\u793C\u7269"]
        ].map((row) => Object.freeze(row));
        function fortuneLabels(now = /* @__PURE__ */ new Date()) {
          const day = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 864e5;
          const index = (day * 47 % cards.length + cards.length) % cards.length;
          const [rating, good, avoid] = cards[index];
          return { \u8FD0\u52BF: rating, \u5B9C: good, \u5FCC: avoid };
        }
        const fortune2 = Object.freeze({ cards: Object.freeze(cards), fortuneLabels });
        if (typeof module !== "undefined" && module.exports) module.exports = fortune2;
        else scope.minecodexFortune = fortune2;
      })(globalThis);
    }
  });

  // engine/minecodex/renderer-entry.mjs
  var renderer_entry_exports = {};
  __export(renderer_entry_exports, {
    createRendererEntry: () => createRendererEntry
  });

  // engine/minecodex/schema.mjs
  var SCHEMA_VERSION = 1;
  var MiB = 1024 * 1024;
  var MAX_LAYERS = 300;
  var MAX_ASSETS = 64;
  var MAX_INLINE_ASSET = 4 * MiB;
  var MAX_INLINE_WORK = 16 * MiB;
  var MAX_EXTERNAL_ASSET = 1024 * MiB;
  var MAX_WORK_JSON_BYTES = 24 * MiB;
  var fonts = ["sans", "serif", "kai", "round", "mono"];
  var scenes = ["launch", "home", "chat"];
  var hexPattern = /^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
  var idPattern = /^[a-z0-9]{1,16}$/i;
  var assetIdPattern = /^a[A-Za-z0-9]{1,16}$/;
  var blockedIds = /* @__PURE__ */ new Set(["constructor", "prototype", "__proto__"]);
  var activeText = /<\/?[a-z!][^>]*>|\b(?:https?|ftp|file|javascript|vbscript|data|blob)\s*:|\b(?:url|expression)\s*\(|@import\b|\bwww\.|(?:^|\s)(?:[a-z]:[\\/]|\\\\|\/(?:[^\s/]+\/)+)/iu;
  var variables = /* @__PURE__ */ new Set(["\u95EE\u5019", "\u79F0\u547C", "\u65F6\u95F4", "\u65E5\u671F", "\u4F5C\u54C1\u540D", "\u8FD0\u52BF", "\u5B9C", "\u5FCC"]);
  var imageMime = /* @__PURE__ */ new Set(["image/png", "image/jpeg", "image/webp", "image/gif", "image/avif"]);
  var videoMime = /* @__PURE__ */ new Set(["video/mp4", "video/webm"]);
  function record(value) {
    if (value === null || typeof value !== "object") return null;
    const prototype = Object.getPrototypeOf(value);
    return prototype === Object.prototype || prototype === null ? value : null;
  }
  function own(source, key) {
    return source == null ? void 0 : Object.getOwnPropertyDescriptor(source, key)?.value;
  }
  function boundedArray(value, limit) {
    if (!Array.isArray(value)) return [];
    const items = [];
    for (let index = 0; index < Math.min(limit, value.length); index++) items.push(own(value, index));
    return items;
  }
  var one = (fallback, ...choices) => (value) => choices.includes(value) ? value : fallback;
  var bool = (fallback) => (value) => typeof value === "boolean" ? value : fallback;
  var decimal = /^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?$/i;
  function numeric(value) {
    if (typeof value === "number") return value;
    return typeof value === "string" && value.length <= 64 && decimal.test(value) ? Number(value) : void 0;
  }
  var num = (fallback, min, max) => (value) => {
    const number = numeric(value);
    if (number === void 0) return fallback;
    return Math.min(max, Math.max(min, Number.isFinite(number) ? number : 0));
  };
  var integer = (fallback, min, max) => (value) => Math.trunc(num(fallback, min, max)(value));
  var hex = (fallback) => (value) => typeof value === "string" && hexPattern.test(value) ? value : fallback;
  var font = (fallback) => one(fallback, ...fonts);
  var color = (fallback) => (value, { palette }) => {
    if (typeof value === "string" && value.startsWith("@") && palette.has(value.slice(1))) return value;
    return hex(fallback)(value);
  };
  var id = (value, pattern = idPattern) => typeof value === "string" && pattern.test(value) && !blockedIds.has(value) ? value : null;
  function text(limit, fallback = "", interpolate = false) {
    return (value) => {
      if (typeof value !== "string") return fallback;
      let clean = value.slice(0, limit).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u202A-\u202E\u2066-\u2069]/g, "").toWellFormed();
      if (activeText.test(clean) || /[{}]/.test(clean) && !interpolate) return fallback;
      if (interpolate) {
        const token = /\{([^{}]*)\}/g;
        if (/[{}]/.test(clean.replace(token, ""))) return fallback;
        clean = clean.replace(token, (match, key) => variables.has(key) ? match : "");
      }
      return clean || fallback;
    };
  }
  function fields(input, rules, context) {
    const source = record(input);
    return Object.fromEntries(Object.entries(rules).map(([key, normalize]) => [key, normalize(own(source, key), context)]));
  }
  var attribution = { name: text(60), author: text(40) };
  function normalizeAttribution(value) {
    const entry = fields(value, attribution);
    return entry.name || entry.author ? entry : null;
  }
  var metaRules = {
    name: text(60, "\u672A\u547D\u540D\u4F5C\u54C1"),
    author: text(40),
    desc: text(140),
    tags: (value) => [...new Set(boundedArray(value, 6).map(text(12)).filter(Boolean))],
    license: one("remix", "remix", "params"),
    nick: text(20, "\u4F60"),
    remixOf: normalizeAttribution
  };
  var themeRules = {
    ink: one("dark", "dark", "light"),
    accent: hex("#7fb2ff"),
    panel: hex("#0e1a2e"),
    panelA: num(0.5, 0, 1),
    sideA: num(0.35, 0, 1),
    blur: num(18, 0, 40),
    radius: num(14, 0, 30),
    font: font("sans"),
    bubble: one("glass", "soft", "line", "glass", "none"),
    input: one("glow", "card", "line", "glow"),
    hideGreeting: bool(false),
    // Which built-in theme the editor's quick settings applied last; '' means none or hand-made.
    // Built-in themes, older built-in names kept for saved works, or a local theme read from the user's theme folder.
    look: (value) => typeof value === "string" && /^(?:night|sakura|term|fortune|plain|kawaii|macho|bit|pitch|hoop|girl|ninja|ukiyo|aurora|gallery-[a-z]{3,15}|local-[a-f0-9]{12})$/.test(value) ? value : ""
  };
  var launchRules = {
    duration: num(4.5, 1, 12),
    skip: bool(true),
    when: one("always", "always", "daily", "never"),
    // The launch animation picked in quick settings. A theme's own opening is named after the theme (its look key);
    // 'theme' is kept for older works that followed their theme.
    style: (value) => typeof value === "string" && /^(?:term|bit|gallery-[a-z]{3,15})$/.test(value) ? value : one(
      "theme",
      "theme",
      "stars",
      "petal",
      "boot",
      "video",
      "custom",
      "greet",
      "cat",
      "coffee",
      "fortune",
      "plane",
      "battery",
      "sunrise",
      "anya",
      "focus",
      "kickoff",
      "daybreak",
      "soft-rain",
      "nightfall",
      "signal",
      "switch-on",
      "mail-in",
      "sync-in",
      "check-in",
      "route-in",
      "spark-in"
    )(value)
  };
  var motionRules = {
    enter: one("fade", "none", "fade", "rise", "drop", "zoom", "grow", "blur", "left", "right"),
    ed: num(0.8, 0, 10),
    delay: num(0, 0, 10),
    loop: one("none", "none", "float", "breathe", "drift", "sway", "spin", "pulse", "flow"),
    speed: num(1, 0, 10),
    parallax: num(0, -2, 2)
  };
  var reaction = one("none", "none", "glow", "dim", "blur", "speed", "pulse", "bounce", "shake", "tint", "hide", "only");
  var reactRules = { thinking: reaction, done: reaction, error: reaction };
  var transformRules = {
    x: num(0, -1e3, 1e3),
    y: num(0, -1e3, 1e3),
    w: num(100, 0, 1e3),
    h: num(100, 0, 1e3),
    opacity: num(1, 0, 1),
    rotate: num(0, -180, 180),
    scale: num(1, 0.1, 3),
    kblur: num(0, 0, 30)
  };
  var layerRules = {
    visible: bool(true),
    locked: bool(false),
    region: one("full", "full", "side", "main", "front", "launch"),
    scenes: (value) => {
      const selected = [...new Set(boundedArray(value, scenes.length).filter((scene) => scenes.includes(scene)))];
      return selected.length ? selected : ["home"];
    },
    time: one("all", "all", "day", "night"),
    ...transformRules,
    blend: one("normal", "normal", "screen", "multiply", "overlay", "soft-light", "lighten", "color-dodge", "difference"),
    start: num(0, 0, 12),
    end: num(4, 0, 12),
    kfEase: one("smooth", "smooth", "linear", "back", "step"),
    // Who owns the layer: the applied theme, the user, or the user's own background picture.
    part: one("theme", "theme", "mine", "bg")
  };
  var resource = (value, { assets }) => assets.has(value) ? value : null;
  var spriteResource = (value, { assets }) => assets.get(value)?.kind === "image" ? value : null;
  var layerTypes = {
    gradient: ["\u6E10\u53D8\u80CC\u666F", {
      kind: one("linear", "linear", "radial", "conic"),
      c1: color("#0b1a33"),
      c2: color("#1d3b66"),
      c3: color("#3a2d5c"),
      angle: num(160, 0, 360),
      flow: num(0, 0, 1)
    }],
    media: ["\u56FE\u7247\u6216\u89C6\u9891", {
      asset: resource,
      fit: one("cover", "cover", "contain", "fill"),
      bright: num(1, 0, 2),
      sat: num(1, 0, 2),
      hue: num(0, -180, 180),
      blur: num(0, 0, 30),
      radius: num(0, 0, 50),
      mask: one("none", "none", "fadeb", "fadel", "fadee", "circle"),
      rate: num(1, 0.25, 2)
    }],
    shape: ["\u88C5\u9970", {
      kind: one(
        "blob",
        "blob",
        "ring",
        "moon",
        "sun",
        "grid",
        "wave",
        "hills",
        "beam",
        "branch",
        "heart",
        "bow",
        "bolt",
        "dumbbell",
        "dots",
        "burst",
        "cloud",
        "ball",
        "bball",
        "hoop",
        "pitch",
        "stands",
        "court",
        "shuriken",
        "roofs",
        "greatwave",
        "seigaiha",
        "seal",
        "aurora",
        "peaks",
        "pines",
        "orb",
        "cup",
        "battery",
        "plane",
        "trail",
        "birds",
        "paper",
        "speech"
      ),
      color: color("#4fb3ff"),
      color2: color("#1b4f86"),
      blur: num(30, 0, 80),
      thick: num(2, 0.5, 6)
    }],
    particles: ["\u7C92\u5B50", {
      kind: one("star", "star", "rain", "snow", "petal", "firefly", "bubble", "ember", "steam", "confetti"),
      count: integer(80, 0, 300),
      speed: num(1, 0, 3),
      size: num(1, 0.3, 3),
      wind: num(0, -1, 1),
      color: color("#ffffff")
    }],
    text: ["\u6587\u5B57", {
      text: text(2e3, "\u5199\u70B9\u4EC0\u4E48", true),
      font: font("sans"),
      size: num(32, 8, 120),
      weight: (value) => one(600, 300, 400, 500, 600, 700, 900)(numeric(value)),
      color: color("#ffffff"),
      spacing: num(0, -2, 30),
      glow: num(0, 0, 1.5),
      align: one("left", "left", "center", "right"),
      typing: bool(false)
    }],
    clock: ["\u65F6\u949F", {
      style: one("digital", "digital", "stack", "analog"),
      color: color("#ffffff"),
      size: num(22, 8, 80),
      font: font("mono"),
      date: bool(true)
    }],
    effect: ["\u6548\u679C", { kind: one("vignette", "vignette", "grain", "scan", "leak"), amount: num(0.5, 0, 1), color: color("#000000") }],
    sprite: ["\u4F19\u4F34", {
      asset: spriteResource,
      cols: integer(8, 1, 16),
      rows: integer(9, 1, 16),
      frames: integer(6, 1, 16),
      fps: integer(8, 1, 24),
      rowIdle: integer(0, 0, 15),
      rowThinking: integer(7, 0, 15),
      rowDone: integer(3, 0, 15),
      rowError: integer(5, 0, 15),
      face: bool(true),
      pixel: bool(false),
      // 灵动伙伴: the picture breathes, sways, follows the pointer and acts out Codex's state (2026-11-18).
      live: bool(false)
    }],
    sendButton: ["\u53D1\u9001\u6309\u94AE", {
      icon: one("arrow", "arrow", "ball", "plane", "bolt", "spark", "drop", "flag", "term", "image", "tide", "apex", "moth", "orbit", "blaze", "seal", "knot", "prompt", "mist", "coil", "gust", "beat", "summit"),
      color: color("#ffffff"),
      color2: color("@accent"),
      feedback: one("pulse", "pulse", "flight", "kick", "ripple", "sparks", "glitch", "none"),
      asset: (value, context) => context.assets.get(value)?.anim ? null : spriteResource(value, context)
    }],
    // A to-do list card on the Codex home page. The work keeps only its look; the tasks themselves stay on this computer.
    todo: ["\u5F85\u529E\u6E05\u5355", {
      title: text(24, "\u4ECA\u65E5\u5F85\u529E"),
      font: font("sans"),
      size: num(14, 11, 22),
      color: color("#ffffff"),
      color2: color("#ff5fa2"),
      glass: num(0.6, 0, 1)
    }]
  };
  function matchesMediaHeader(mime, payload) {
    const bytes = atob(payload.slice(0, 48));
    switch (mime) {
      case "image/png":
        return bytes.startsWith("\x89PNG\r\n\n");
      case "image/jpeg":
        return bytes.startsWith("\xFF\xD8\xFF");
      case "image/gif":
        return bytes.startsWith("GIF87a") || bytes.startsWith("GIF89a");
      case "image/webp":
        return bytes.startsWith("RIFF") && bytes.slice(8, 12) === "WEBP";
      case "image/avif":
        return bytes.slice(4, 8) === "ftyp" && /^(?:avif|avis)$/.test(bytes.slice(8, 12));
      case "video/mp4":
        return bytes.slice(4, 8) === "ftyp";
      case "video/webm":
        return bytes.startsWith("E\xDF\xA3");
      default:
        return false;
    }
  }
  function embeddedAsset(value, kind, remaining) {
    if (typeof value !== "string" || value.length > Math.ceil(Math.min(remaining, MAX_INLINE_ASSET) / 3) * 4 + 48) return null;
    const header = /^data:([a-z0-9/]+);base64,/.exec(value);
    if (!header || !(kind === "video" ? videoMime : imageMime).has(header[1])) return null;
    const payload = value.slice(header[0].length);
    if (!payload.length || payload.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(payload)) return null;
    const size = payload.length / 4 * 3 - (payload.endsWith("==") ? 2 : payload.endsWith("=") ? 1 : 0);
    return size <= remaining && size <= MAX_INLINE_ASSET && matchesMediaHeader(header[1], payload) ? { data: value, size } : null;
  }
  var builtinAssets = {
    aslime: ["slime", 512, 630],
    agirl: ["girl", 768, 640],
    afootballer: ["footballer", 768, 640],
    aballer: ["baller", 768, 640],
    aninja: ["ninja", 768, 640],
    acat: ["cat", 768, 640]
  };
  function normalizeAssets(value) {
    const assets = /* @__PURE__ */ new Map();
    const inlineSources = /* @__PURE__ */ new Map();
    for (const item of boundedArray(value, MAX_ASSETS)) {
      const source = record(item);
      const assetId = id(own(source, "id"), assetIdPattern);
      if (!assetId || assets.has(assetId)) continue;
      const asset = { id: assetId, ...fields(source, {
        name: text(80, "\u7D20\u6750"),
        kind: one("image", "image", "video"),
        anim: bool(false),
        size: integer(0, 0, MAX_EXTERNAL_ASSET),
        w: integer(0, 0, 16384),
        h: integer(0, 0, 16384)
      }) };
      const eyes = own(source, "eyes");
      if (typeof eyes === "string" && /^(?:0?\.\d{1,3},){3}0?\.\d{1,3};(?:0?\.\d{1,3},){3}0?\.\d{1,3};#[0-9a-f]{6}(?:;(?:0?\.\d{1,3},){2}0?\.\d{1,3})?$/i.test(eyes)) asset.eyes = eyes;
      const builtin = Object.hasOwn(builtinAssets, assetId) && builtinAssets[assetId][0] === own(source, "builtin") ? builtinAssets[assetId] : null;
      if (builtin) {
        Object.assign(asset, { builtin: builtin[0], kind: "image", anim: false, size: 0, w: builtin[1], h: builtin[2] });
      } else {
        inlineSources.set(assetId, own(source, "data"));
      }
      assets.set(assetId, asset);
    }
    return { assets, inlineSources };
  }
  function attachReferencedMedia(assets, inlineSources, layers) {
    const referenced = new Set([...layers.values()].map((layer) => layer.props.asset));
    let remaining = MAX_INLINE_WORK;
    for (const [assetId, source] of inlineSources) {
      if (!referenced.has(assetId)) continue;
      const asset = assets.get(assetId);
      const embedded = embeddedAsset(source, asset.kind, remaining);
      if (!embedded) continue;
      remaining -= embedded.size;
      Object.assign(asset, embedded);
    }
  }
  function normalizePalette(value) {
    const palette = /* @__PURE__ */ new Map();
    for (const item of boundedArray(value, 24)) {
      const source = record(item);
      const colorId = id(own(source, "id"));
      if (!colorId || colorId === "accent" || palette.has(colorId)) continue;
      palette.set(colorId, { id: colorId, ...fields(source, { name: text(20, "\u989C\u8272"), v: hex("#888888") }) });
    }
    return palette;
  }
  function keyframes(value) {
    const source = record(value);
    const tracks = {};
    for (const [key, normalize] of Object.entries(transformRules)) {
      const frames = /* @__PURE__ */ new Map();
      for (const item of boundedArray(own(source, key), 100)) {
        const point = record(item);
        if (!point) continue;
        const t = num(0, 0, 60)(own(point, "t"));
        const v = normalize(own(point, "v"));
        frames.set(t, { t, v });
      }
      if (frames.size) tracks[key] = [...frames.values()].sort((left, right) => left.t - right.t);
    }
    return tracks;
  }
  function normalizeLayers(value, context) {
    const layers = /* @__PURE__ */ new Map();
    let hasSendButton = false;
    for (const item of boundedArray(value, MAX_LAYERS)) {
      const source = record(item);
      const type = own(source, "type");
      const layerId = id(own(source, "id"));
      if (!layerId || layers.has(layerId) || typeof type !== "string" || !Object.hasOwn(layerTypes, type)) continue;
      if (type === "sendButton" && hasSendButton) continue;
      const [defaultName, rules] = layerTypes[type];
      const layer = {
        id: layerId,
        type,
        name: text(40, defaultName)(own(source, "name")),
        ...fields(source, layerRules),
        props: fields(own(source, "props"), rules, context),
        motion: fields(own(source, "motion"), motionRules),
        react: fields(own(source, "react"), reactRules)
      };
      layer.end = Math.max(layer.start, layer.end);
      if (type === "sprite") {
        layer.props.frames = Math.min(layer.props.frames, layer.props.cols);
        for (const key of ["rowIdle", "rowThinking", "rowDone", "rowError"]) layer.props[key] = Math.min(layer.props[key], layer.props.rows - 1);
      } else if (type === "sendButton") {
        layer.scenes = ["home", "chat"];
        layer.region = "front";
        if (layer.props.icon !== "image") layer.props.asset = null;
        if (layer.props.icon === "image" && !layer.props.asset) layer.props.icon = "arrow";
        hasSendButton = true;
      }
      const tracks = keyframes(own(source, "kf"));
      if (Object.keys(tracks).length) layer.kf = tracks;
      layers.set(layerId, layer);
    }
    return layers;
  }
  var openLayerFields = /* @__PURE__ */ new Set([...Object.keys(transformRules), "start", "end"]);
  function isOpenParameter(key, layers, palette) {
    if (key === "meta.nick") return true;
    const parts = key.split(".");
    if (parts[0] === "theme" && parts.length === 2) return Object.hasOwn(themeRules, parts[1]);
    const ref = parts[1]?.startsWith("#") ? parts[1].slice(1) : null;
    if (parts[0] === "palette") return parts.length === 3 && parts[2] === "v" && palette.has(ref);
    if (parts[0] !== "layers" || !layers.has(ref)) return false;
    const [, , group, property] = parts;
    if (parts.length === 3) return openLayerFields.has(group);
    if (parts.length !== 4) return false;
    const rules = group === "props" ? layerTypes[layers.get(ref).type][1] : group === "motion" ? motionRules : group === "react" ? reactRules : null;
    return rules !== null && property !== "asset" && Object.hasOwn(rules, property);
  }
  function normalizeParams(value, layers, palette) {
    const params = /* @__PURE__ */ new Map();
    for (const item of boundedArray(value, 40)) {
      const source = record(item);
      const key = own(source, "key");
      if (typeof key !== "string" || key.length > 80 || params.has(key) || !isOpenParameter(key, layers, palette)) continue;
      params.set(key, { key, label: text(24, "\u53C2\u6570")(own(source, "label")) });
    }
    return [...params.values()];
  }
  function migrateWork(input) {
    const root = record(input);
    if (!root) throw new TypeError("Work must be a JSON object");
    const version = own(root, "v");
    if (version !== SCHEMA_VERSION) throw new RangeError("Unsupported MineCodex work version");
    const rawLayers = own(root, "layers");
    if (!Array.isArray(rawLayers) || !record(own(root, "meta")) || !record(own(root, "theme"))) {
      throw new TypeError("Work must include layers, meta and theme");
    }
    if (rawLayers.length > MAX_LAYERS) throw new RangeError("Work exceeds 300 layers");
    if (Array.isArray(own(root, "assets")) && root.assets.length > MAX_ASSETS) throw new RangeError("Work exceeds 64 assets");
    const palette = normalizePalette(own(root, "palette"));
    const { assets, inlineSources } = normalizeAssets(own(root, "assets"));
    const layers = normalizeLayers(rawLayers, { assets, palette: /* @__PURE__ */ new Set(["accent", ...palette.keys()]) });
    attachReferencedMedia(assets, inlineSources, layers);
    const rawMeta = own(root, "meta");
    const meta = fields(rawMeta, metaRules);
    const origin = normalizeAttribution(own(rawMeta, "origin"));
    if (origin) meta.origin = origin;
    return {
      v: SCHEMA_VERSION,
      meta,
      theme: fields(own(root, "theme"), themeRules),
      launch: fields(own(root, "launch"), launchRules),
      layers: [...layers.values()],
      params: normalizeParams(own(root, "params"), layers, palette),
      assets: [...assets.values()],
      palette: [...palette.values()],
      loopLen: num(8, 1, 60)(own(root, "loopLen"))
    };
  }
  function validateWork(input) {
    try {
      return { ok: true, work: migrateWork(input), errors: [] };
    } catch (error) {
      return { ok: false, work: null, errors: [error.message] };
    }
  }

  // engine/minecodex/timeline.mjs
  var easing = {
    linear: (progress) => progress,
    smooth: (progress) => progress * progress * (3 - 2 * progress),
    back: (progress) => 1 + 2.70158 * (progress - 1) ** 3 + 1.70158 * (progress - 1) ** 2,
    step: () => 0
  };
  function sampleTrack(track, seconds, curve = "smooth") {
    if (!track?.length) return void 0;
    const time = Number.isFinite(seconds) ? seconds : 0;
    if (time <= track[0].t) return track[0].v;
    let lo = 0;
    let hi = track.length - 1;
    if (time >= track[hi].t) return track[hi].v;
    while (hi - lo > 1) {
      const middle = Math.floor((lo + hi) / 2);
      if (time < track[middle].t) hi = middle;
      else lo = middle;
    }
    const start = track[lo];
    const end = track[hi];
    const interpolate = Object.hasOwn(easing, curve) ? easing[curve] : easing.smooth;
    return start.v + (end.v - start.v) * interpolate((time - start.t) / (end.t - start.t));
  }
  function sampleMotion(motion, elapsed, speedMultiplier = 1) {
    const sinceEnter = Math.max(0, elapsed - motion.delay);
    const progress = motion.enter === "none" ? 1 : elapsed < motion.delay ? 0 : motion.ed === 0 ? 1 : easing.smooth(Math.min(1, sinceEnter / motion.ed));
    const remaining = 1 - progress;
    const loopTime = elapsed * motion.speed * speedMultiplier / 6;
    const wave = motion.speed ? 0.5 - 0.5 * Math.cos(loopTime * Math.PI) : 0.5;
    let x = 0, y = 0, scale = 1, opacity = progress, rotation = 0, blur = 0;
    if (motion.enter === "rise") y = 8 * remaining;
    else if (motion.enter === "drop") y = -8 * remaining;
    else if (motion.enter === "left") x = -10 * remaining;
    else if (motion.enter === "right") x = 10 * remaining;
    else if (motion.enter === "zoom") scale -= 0.18 * remaining;
    else if (motion.enter === "grow") scale += 0.18 * remaining;
    else if (motion.enter === "blur") {
      blur = 12 * remaining;
      scale += 0.04 * remaining;
    }
    if (motion.speed) {
      if (motion.loop === "float") y += 6 * wave - 3;
      else if (motion.loop === "drift") x += 6 * wave - 3;
      else if (motion.loop === "sway") rotation = 8 * wave - 4;
      else if (motion.loop === "spin") rotation = 360 * (loopTime % 1);
      else if (motion.loop === "pulse") opacity *= 0.45 + 0.55 * wave;
      else if (motion.loop === "breathe") {
        opacity *= 0.8 + 0.2 * wave;
        scale *= 0.96 + 0.09 * wave;
      }
    }
    return { x, y, scale, opacity, rotation, blur, flow: motion.loop === "flow" && motion.speed > 0 ? wave : null };
  }

  // engine/minecodex/particles.mjs
  var TAU = 2 * Math.PI;
  var wrap = (value) => value - Math.floor(value);
  var velocity = {
    rain: 0.85,
    snow: 0.095,
    petal: 0.075,
    bubble: -0.08,
    star: -0.015,
    firefly: 0.012,
    ember: -0.16,
    steam: -0.28,
    confetti: 0.34
  };
  function createParticles(canvas, props, count) {
    const width = canvas.width = 640;
    const height = canvas.height = 360;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Particle canvas is unavailable");
    let seed = 123456789;
    const random = () => {
      seed = Math.imul(seed, 1664525) + 1013904223 >>> 0;
      return seed / 4294967296;
    };
    const particles = Array.from({ length: count }, () => ({ x: random(), y: random(), phase: random() * TAU, scale: 0.6 + random() * 0.8 }));
    const { kind, size, wind, color: color2, speed } = props;
    const dy = velocity[kind];
    return (seconds) => {
      const time = seconds * speed;
      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = ctx.strokeStyle = color2;
      for (const p of particles) {
        const t = time * p.scale;
        const phase = t + p.phase;
        const radius = size * p.scale;
        const sway = kind === "rain" ? 0 : 0.025 * Math.sin(phase);
        const xTrack = wrap(p.x + t * wind * Math.abs(dy) * 0.5 + sway);
        const x = (kind === "steam" ? 0.32 + 0.36 * xTrack : xTrack) * width;
        const yTrack = wrap(p.y + t * dy);
        const y = yTrack * height;
        ctx.beginPath();
        ctx.globalAlpha = 0.7;
        if (kind === "rain") {
          ctx.globalAlpha = 0.55;
          ctx.lineWidth = Math.max(0.6, radius * 0.75);
          ctx.moveTo(x, y);
          ctx.lineTo(x - wind * radius * 8, y - radius * 14);
          ctx.stroke();
        } else if (kind === "bubble") {
          ctx.globalAlpha = 0.45;
          ctx.lineWidth = Math.max(0.6, radius * 0.7);
          ctx.arc(x, y, radius * 4, 0, TAU);
          ctx.stroke();
        } else if (kind === "petal") {
          ctx.ellipse(x, y, radius * 3.4, radius * (1.1 + 0.6 * Math.sin(phase)), phase, 0, TAU);
          ctx.fill();
        } else if (kind === "steam") {
          const plume = ctx.createRadialGradient(x, y, 0, x, y, radius * (18 + (1 - yTrack) * 18));
          plume.addColorStop(0, color2);
          plume.addColorStop(1, "transparent");
          ctx.globalAlpha = 0.2 * Math.sin(Math.PI * yTrack);
          ctx.fillStyle = plume;
          ctx.arc(x, y, radius * 36, 0, TAU);
          ctx.fill();
          ctx.fillStyle = color2;
        } else if (kind === "confetti") {
          ctx.save();
          ctx.translate(x, y);
          ctx.rotate(phase);
          ctx.fillRect(-radius, -2 * radius, 2 * radius, 4 * radius);
          ctx.restore();
        } else {
          if (kind === "star" || kind === "firefly" || kind === "ember") ctx.globalAlpha = 0.3 + 0.65 * Math.abs(Math.sin(phase));
          ctx.arc(x, y, radius * (kind === "snow" ? 1.8 : kind === "firefly" || kind === "ember" ? 2.4 : 0.85), 0, TAU);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
    };
  }

  // engine/minecodex/todo.mjs
  var MAX_TODO_ITEMS = 50;
  var MAX_TODO_TEXT = 200;
  var MAX_TODO_JSON = 32 * 1024;
  var itemId = /^[a-z0-9]{1,16}$/i;
  var unsafe = /[\u0000-\u001F\u007F‪-‮⁦-⁩]/g;
  function todoText(value) {
    if (typeof value !== "string") return "";
    return value.replace(unsafe, " ").trim().slice(0, MAX_TODO_TEXT).toWellFormed();
  }
  function newTodoId(taken = /* @__PURE__ */ new Set()) {
    let id2;
    do
      id2 = `t${Date.now().toString(36).slice(-5)}${Math.random().toString(36).slice(2, 8)}`;
    while (taken.has(id2));
    return id2;
  }
  function normalizeTodo(value) {
    const source = value && typeof value === "object" && !Array.isArray(value) ? value : {};
    const items = [];
    const seen = /* @__PURE__ */ new Set();
    for (const item of Array.isArray(source.items) ? source.items.slice(0, MAX_TODO_ITEMS) : []) {
      if (!item || typeof item !== "object") continue;
      const text2 = todoText(item.text);
      if (!text2) continue;
      const id2 = typeof item.id === "string" && itemId.test(item.id) && !seen.has(item.id) ? item.id : newTodoId(seen);
      seen.add(id2);
      items.push({ id: id2, text: text2, done: item.done === true });
    }
    return { v: 1, items, collapsed: source.collapsed === true };
  }

  // engine/minecodex/todo-card.mjs
  var import_todo_view = __toESM(require_todo_view(), 1);
  var import_send_marks = __toESM(require_send_marks(), 1);
  function createTodoStore({ state, save, load } = {}) {
    let current = normalizeTodo(state);
    let revision = 0;
    let saving = Promise.resolve();
    let unsaved = false;
    let failed = false;
    const listeners = /* @__PURE__ */ new Set();
    function emit() {
      for (const listener of [...listeners]) {
        try {
          listener(current);
        } catch {
        }
      }
    }
    function enqueue(value) {
      unsaved = true;
      saving = saving.then(async () => {
        try {
          await save(value);
        } catch {
          await new Promise((resolve) => setTimeout(resolve, 600));
          if (current !== value) return;
          await save(value);
        }
        if (current !== value) return;
        unsaved = false;
        if (failed) {
          failed = false;
          emit();
        }
      }).catch(() => {
        if (current === value) {
          failed = true;
          emit();
        }
      });
      return saving;
    }
    return Object.freeze({
      get state() {
        return current;
      },
      get canSave() {
        return typeof save === "function";
      },
      get saveFailed() {
        return failed;
      },
      retry() {
        if (save && failed) return enqueue(current);
      },
      update(change) {
        const draft = { ...current, items: current.items.map((item) => ({ ...item })) };
        current = normalizeTodo(change(draft) ?? draft);
        revision++;
        if (save) enqueue(current);
        emit();
      },
      // A stale disk read must not replace newer edits or a failed write.
      async refresh() {
        if (!load) return;
        await saving;
        if (unsaved) return;
        const seen = revision;
        try {
          const next = await load();
          if (seen !== revision || !next) return;
          current = normalizeTodo(next);
          emit();
        } catch {
        }
      },
      subscribe(listener) {
        listeners.add(listener);
        return () => listeners.delete(listener);
      }
    });
  }
  function restoreRemoved(items, removed) {
    const restored = items.slice();
    for (const { item, index } of removed) {
      if (restored.length >= MAX_TODO_ITEMS) break;
      if (!restored.some((row) => row.id === item.id)) restored.splice(index, 0, item);
    }
    return restored;
  }
  function createTodoCard(doc, props, store, { fonts: fonts3 = {} } = {}) {
    const view = doc.defaultView;
    const interactive = Boolean(store?.canSave);
    const ui = import_todo_view.default.create(doc, props, { fonts: fonts3, marks: import_send_marks.default.marks, maxText: MAX_TODO_TEXT });
    const { card, body, fold, more, list, input, submit, add, clear, clearAll, undo, feedback, el } = ui;
    const retry = el("button", { type: "button", class: "mct-retry" }, "\u5F85\u529E\u672A\u4FDD\u5B58\uFF0C\u70B9\u51FB\u91CD\u8BD5");
    body.append(retry);
    if (!interactive) {
      card.inert = true;
      card.style.pointerEvents = "none";
    }
    let editing, drag, armedTimer, undoTimer;
    let removed = [];
    let menu = false;
    const rows = /* @__PURE__ */ new Map();
    const update = (change) => {
      if (interactive) store.update(change);
    };
    const state = () => store?.state ?? normalizeTodo(null);
    const composing = (e) => e.isComposing || e.keyCode === 229;
    const resetArm = () => {
      view.clearTimeout(armedTimer);
      armedTimer = void 0;
    };
    function showMenu(open) {
      resetArm();
      menu = open;
      ui.sync(state(), menu, false);
    }
    function forgetUndo() {
      view.clearTimeout(undoTimer);
      removed = [];
      feedback.hidden = true;
    }
    function removeItems(matches) {
      forgetUndo();
      state().items.forEach((item, index) => {
        if (matches(item)) removed.push({ item, index });
      });
      if (!removed.length) return;
      showMenu(false);
      ui.removed.textContent = "\u5DF2\u79FB\u9664 " + removed.length + " \u9879";
      feedback.hidden = false;
      undoTimer = view.setTimeout(forgetUndo, 5e3);
      update((value) => {
        value.items = value.items.filter((item) => !matches(item));
      });
    }
    function syncInput() {
      const full = state().items.length >= MAX_TODO_ITEMS;
      input.placeholder = full ? "\u5F85\u529E\u5DF2\u6EE1" : "\u6DFB\u52A0\u4E00\u9879\u5F85\u529E";
      input.title = full ? "\u6700\u591A " + MAX_TODO_ITEMS + " \u9879\uFF0C\u8BF7\u5148\u79FB\u9664\u4E00\u4E9B\u5F85\u529E" : "\u6309\u56DE\u8F66\u6DFB\u52A0\u4EFB\u52A1";
      submit.disabled = !interactive || full || !todoText(input.value);
    }
    function finishEdit(save) {
      if (!editing) return;
      const { id: id2, field, label } = editing;
      editing = null;
      const text2 = todoText(field.value);
      field.replaceWith(label);
      if (!save || !text2 || label.textContent === text2) {
        render();
        return;
      }
      update((value) => {
        const item = value.items.find((row2) => row2.id === id2);
        if (item) item.text = text2;
      });
    }
    function startEdit(item, label) {
      if (!interactive || editing) return;
      const field = el("input", { class: "mct-edit", type: "text", maxlength: String(MAX_TODO_TEXT), "aria-label": "\u4FEE\u6539\u4EFB\u52A1" });
      field.value = item.text;
      editing = { id: item.id, field, label };
      label.replaceWith(field);
      field.focus();
      field.setSelectionRange(field.value.length, field.value.length);
      field.addEventListener("keydown", (event) => {
        if (composing(event)) return;
        if (event.key === "Enter" || event.key === "Escape") {
          event.preventDefault();
          finishEdit(event.key === "Enter");
          const target = list.querySelector('[data-id="' + item.id + '"] .mct-text');
          target?.focus({ preventScroll: true });
        }
      });
      field.addEventListener("blur", () => finishEdit(true));
    }
    function row(item) {
      const { node, check, label, del, grip } = ui.row(item);
      check.addEventListener("click", () => {
        const restoreFocus = doc.activeElement === check && check.matches(":focus-visible");
        update((value) => {
          const target = value.items.find((entry) => entry.id === item.id);
          if (target) target.done = !target.done;
        });
        if (restoreFocus) list.querySelector('[data-id="' + item.id + '"] .mct-check')?.focus({ preventScroll: true });
      });
      check.addEventListener("keydown", (event) => {
        if (!event.altKey || !["ArrowUp", "ArrowDown"].includes(event.key)) return;
        event.preventDefault();
        update((value) => {
          const from = value.items.findIndex((entry) => entry.id === item.id);
          const to = from + (event.key === "ArrowUp" ? -1 : 1);
          if (from >= 0 && to >= 0 && to < value.items.length) value.items.splice(to, 0, ...value.items.splice(from, 1));
        });
        list.querySelector('[data-id="' + item.id + '"] .mct-check')?.focus();
      });
      label.addEventListener("click", () => startEdit(item, label));
      label.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          startEdit(item, label);
        }
      });
      del.addEventListener("click", () => removeItems((entry) => entry.id === item.id));
      grip.addEventListener("pointerdown", (event) => reorder(event, node));
      return { node, check, label, del };
    }
    function reorder(event, node) {
      if (!interactive || event.button !== 0 || drag) return;
      event.preventDefault();
      finishEdit(true);
      const pointer = event.pointerId;
      const controller = new view.AbortController();
      drag = controller;
      const options = { capture: true, signal: controller.signal };
      node.classList.add("mct-drag");
      doc.addEventListener("pointermove", (move) => {
        if (move.pointerId !== pointer) return;
        const area = list.getBoundingClientRect();
        if (move.clientY < area.top + 12) list.scrollTop -= 12;
        if (move.clientY > area.bottom - 12) list.scrollTop += 12;
        const after = [...list.children].find((child) => {
          const box = child.getBoundingClientRect();
          return child !== node && move.clientY < box.top + box.height / 2;
        });
        list.insertBefore(node, after ?? null);
      }, options);
      function end(e) {
        if (e.type !== "blur" && e.pointerId !== pointer) return;
        controller.abort();
        drag = void 0;
        node.classList.remove("mct-drag");
        if (e.type !== "pointerup") {
          render();
          return;
        }
        const order = [...list.children].map((child) => child.dataset.id);
        update((value) => {
          const byId = new Map(value.items.map((item) => [item.id, item]));
          value.items = [...order.map((id2) => byId.get(id2)).filter(Boolean), ...value.items.filter((item) => !order.includes(item.id))];
        });
      }
      doc.addEventListener("pointerup", end, options);
      doc.addEventListener("pointercancel", end, options);
      view.addEventListener("blur", end, options);
    }
    function render() {
      retry.hidden = !store?.saveFailed;
      if (editing || drag) return;
      const value = state();
      if (!value.items.length || value.collapsed || armedTimer !== void 0) {
        menu = false;
        resetArm();
      }
      ui.sync(value, menu, armedTimer !== void 0);
      const ids = new Set(value.items.map((item) => item.id));
      for (const [id2, entry] of rows) {
        if (ids.has(id2)) continue;
        entry.node.remove();
        rows.delete(id2);
      }
      value.items.forEach((item, index) => {
        if (!rows.has(item.id)) rows.set(item.id, row(item));
        const { node, label, check, del } = rows.get(item.id);
        if (label.textContent !== item.text) label.textContent = item.text;
        node.toggleAttribute("data-done", item.done);
        check.setAttribute("aria-checked", String(item.done));
        check.setAttribute("aria-label", "\u5B8C\u6210 " + item.text);
        del.setAttribute("aria-label", "\u5220\u9664 " + item.text);
        if (node !== list.children[index]) list.insertBefore(node, list.children[index] ?? null);
      });
      syncInput();
    }
    function addTask() {
      const text2 = todoText(input.value);
      if (!interactive || !text2 || state().items.length >= MAX_TODO_ITEMS) return;
      showMenu(false);
      input.value = "";
      update((value) => {
        value.items.push({ id: newTodoId(new Set(value.items.map((item) => item.id))), text: text2, done: false });
      });
      list.scrollTop = list.scrollHeight;
      input.focus({ preventScroll: true });
    }
    add.addEventListener("submit", (event) => {
      event.preventDefault();
      event.stopPropagation();
      addTask();
    });
    add.addEventListener("click", (event) => {
      if (!event.target.closest("button")) input.focus();
    });
    input.addEventListener("input", syncInput);
    input.addEventListener("keydown", (event) => {
      if (composing(event)) return;
      if (event.key === "Escape") {
        input.value = "";
        syncInput();
      }
      if (event.key === "Enter") {
        event.preventDefault();
        addTask();
      }
    });
    more.addEventListener("click", () => showMenu(!menu));
    clear.addEventListener("click", () => removeItems((item) => item.done));
    clearAll.addEventListener("click", () => {
      if (!interactive) return;
      if (armedTimer !== void 0) removeItems(() => true);
      else {
        armedTimer = view.setTimeout(() => showMenu(false), 3e3);
        ui.sync(state(), true, true);
      }
    });
    undo.addEventListener("click", () => {
      const previous = removed;
      forgetUndo();
      update((value) => {
        value.items = restoreRemoved(value.items, previous);
      });
    });
    retry.addEventListener("click", () => store.retry());
    fold.addEventListener("click", () => update((value) => {
      value.collapsed = !value.collapsed;
    }));
    const keep = (event) => {
      if (event.type === "keydown" && event.key === "Escape" && menu) showMenu(false);
      event.stopPropagation();
    };
    const kept = ["keydown", "keyup", "keypress", "beforeinput", "input", "paste", "copy", "cut", "wheel", "pointerdown", "click", "dblclick"];
    for (const type of kept) card.addEventListener(type, keep);
    const unsubscribe = store?.subscribe(render) ?? (() => {
    });
    const refresh = () => {
      if (!doc.hidden) void store?.refresh();
    };
    const closeMenu = (event) => {
      if (menu && !card.contains(event.target)) showMenu(false);
    };
    if (interactive) {
      doc.addEventListener("pointerdown", closeMenu, true);
      doc.addEventListener("visibilitychange", refresh);
      view.addEventListener("focus", refresh);
    }
    render();
    return Object.freeze({
      node: card,
      dispose() {
        unsubscribe();
        editing = null;
        rows.clear();
        resetArm();
        forgetUndo();
        drag?.abort();
        doc.removeEventListener("pointerdown", closeMenu, true);
        doc.removeEventListener("visibilitychange", refresh);
        view.removeEventListener("focus", refresh);
        for (const type of kept) card.removeEventListener(type, keep);
      }
    });
  }

  // engine/minecodex/static-layers.mjs
  var import_fortune_cards = __toESM(require_fortune_cards(), 1);
  var regions = ["full", "side", "main", "front"];
  var staticTypes = /* @__PURE__ */ new Set(["gradient", "shape", "effect", "text", "clock", "media", "sprite", "todo"]);
  var colorKeys = ["c1", "c2", "c3", "color", "color2"];
  var plans = /* @__PURE__ */ new WeakSet();
  var animatedTracks = /* @__PURE__ */ new WeakMap();
  var hosts = /* @__PURE__ */ new WeakSet();
  var fonts2 = {
    sans: '"Microsoft YaHei UI", system-ui, sans-serif',
    serif: '"Noto Serif SC", SimSun, serif',
    kai: "KaiTi, STKaiti, serif",
    round: 'YouYuan, "Microsoft YaHei UI", sans-serif',
    mono: '"Cascadia Code", Consolas, monospace'
  };
  function planAnimatedLayers(input, options) {
    return planWork(input, options, true);
  }
  function clockLabels(now) {
    const hour = now.getHours();
    const date = `${now.getMonth() + 1}\u6708${now.getDate()}\u65E5 \u5468${"\u65E5\u4E00\u4E8C\u4E09\u56DB\u4E94\u516D"[now.getDay()]}`;
    return {
      ...import_fortune_cards.default.fortuneLabels(now),
      \u65E5\u671F: date,
      date,
      \u65F6\u95F4: `${String(hour).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`,
      \u95EE\u5019: hour < 11 ? "\u65E9\u4E0A\u597D" : hour < 18 ? "\u4E0B\u5348\u597D" : "\u665A\u4E0A\u597D"
    };
  }
  function planWork(input, { scene = "home", time = "day", now = /* @__PURE__ */ new Date(), nickname, hostState = "idle" } = {}, animate) {
    if (scene !== "home" && scene !== "chat" && !(animate && scene === "launch")) throw new RangeError("Unsupported scene");
    if (time !== "day" && time !== "night") throw new RangeError("Unsupported static time");
    if (!Number.isFinite(now.getTime())) throw new RangeError("Invalid static clock time");
    const result = validateWork(input);
    if (!result.ok) throw new TypeError(result.errors[0]);
    const work = result.work;
    const state = animate && ["thinking", "done", "error"].includes(hostState) ? hostState : "idle";
    const palette = new Map(work.palette.map(({ id: id2, v }) => [id2, v]));
    palette.set("accent", work.theme.accent);
    const assets = new Map(work.assets.map(({ id: id2, kind, builtin, eyes }) => [
      id2,
      Object.freeze({ id: id2, kind, ...builtin && { builtin }, ...eyes && { eyes } })
    ]));
    const replacements = {
      ...clockLabels(now),
      \u79F0\u547C: typeof nickname === "string" ? nickname.slice(0, 20).toWellFormed() : work.meta.nick,
      \u4F5C\u54C1\u540D: work.meta.name
    };
    const layers = [];
    const tracks = /* @__PURE__ */ new Map();
    const reactions = /* @__PURE__ */ new Map();
    const liveText = /* @__PURE__ */ new Map();
    for (const layer of work.layers) {
      const { id: id2, type, name, region, x, y, w, h, opacity, rotate, scale, kblur, blend } = layer;
      const regionMatches = scene === "launch" ? region === "launch" : regions.includes(region);
      if (!layer.visible || !(staticTypes.has(type) || animate && type === "particles") || !regionMatches || !layer.scenes.includes(scene) || layer.time !== "all" && layer.time !== time) continue;
      if (animate && scene !== "launch") {
        const reaction3 = layer.react[state] ?? "none";
        if (reaction3 === "hide" || reaction3 !== "only" && Object.values(layer.react).includes("only")) continue;
        reactions.set(id2, reaction3);
      }
      const props = { ...layer.props };
      for (const key of colorKeys) {
        if (props[key]?.startsWith("@")) props[key] = palette.get(props[key].slice(1));
      }
      if (type === "text") {
        const template = props.text;
        const expand = (labels2) => template.replace(/\{(问候|称呼|时间|日期|作品名|运势|宜|忌)\}/g, (_, key) => labels2[key] ?? replacements[key]);
        props.text = expand(replacements);
        if (animate && /\{(?:时间|问候|日期|运势|宜|忌)\}/.test(template)) {
          liveText.set(id2, {
            minute: /\{(?:时间|问候)\}/.test(template),
            daily: /\{(?:日期|运势|宜|忌)\}/.test(template),
            paint(node, labels2) {
              const next = expand(labels2);
              if (node.textContent !== next) node.textContent = next;
            }
          });
        }
      }
      if (type === "todo") Object.assign(props, { panel: work.theme.panel, blur: work.theme.blur, radius: work.theme.radius, look: work.theme.look });
      if (type === "clock") {
        Object.assign(props, { clock: replacements.\u65F6\u95F4, dateLabel: props.date ? replacements.date : "" });
        if (animate) liveText.set(id2, { minute: true, paint(node, labels2) {
          if (props.style === "analog") setClockHands(node.firstElementChild, labels2.\u65F6\u95F4);
          else node.firstChild.nodeValue = props.style === "stack" ? labels2.\u65F6\u95F4.replace(":", "\n") : labels2.\u65F6\u95F4;
          if (props.date) node.lastElementChild.textContent = labels2.date;
        } });
      }
      layers.push(Object.freeze({
        id: id2,
        type,
        name,
        region,
        x,
        y,
        w,
        h,
        opacity,
        rotate,
        scale,
        kblur,
        blend,
        props: Object.freeze(props),
        asset: assets.get(props.asset) ?? null
      }));
      const { motion } = layer;
      const animated = layer.kf || type === "particles" || type === "sprite" || motion.enter !== "none" || motion.loop !== "none" || motion.parallax;
      const reaction2 = reactions.get(id2);
      if (animate && (animated || scene === "launch" || ["pulse", "bounce", "shake"].includes(reaction2))) {
        tracks.set(id2, { frames: layer.kf, curve: layer.kfEase, start: layer.start, end: layer.end, motion, reaction: reaction2 });
      }
    }
    layers.sort((left, right) => regions.indexOf(left.region) - regions.indexOf(right.region));
    const plan = Object.freeze({ scene, time, layers: Object.freeze(layers) });
    plans.add(plan);
    if (animate) animatedTracks.set(plan, {
      tracks,
      reactions,
      liveText,
      state,
      accent: work.theme.accent,
      launch: scene === "launch",
      duration: scene === "launch" ? work.launch.duration : work.loopLen
    });
    return plan;
  }
  function style(element, properties) {
    for (const [key, value] of Object.entries(properties)) element.style.setProperty(key, value);
  }
  var svgNamespace = "http://www.w3.org/2000/svg";
  var moon = "M62 8a42 42 0 1 0 30 62A36 36 0 1 1 62 8z";
  var landscape = {
    wave: ["M0 30 Q50 10 100 30 T200 30 T300 30 T400 30 V100 H0z", "M0 50 Q50 32 100 50 T200 50 T300 50 T400 50 V100 H0z"],
    hills: ["M0 85 L80 55 L150 80 L220 50 L300 82 L400 60 V100 H0z", "M0 70 L60 30 L110 60 L170 15 L240 65 L300 35 L360 60 L400 20 V100 H0z"]
  };
  var bolt = "M58 4 20 56h24l-8 40 44-58H56z";
  function rays(count = 18, radius = 75) {
    let path = "";
    const point = (angle) => `${(50 + Math.cos(angle) * radius).toFixed(1)} ${(50 + Math.sin(angle) * radius).toFixed(1)}`;
    for (let index = 0; index < count; index++) {
      const angle = index / count * Math.PI * 2;
      path += `M50 50L${point(angle)}L${point(angle + Math.PI / count)}Z`;
    }
    return path;
  }
  function svgNode(parent, tag, attributes) {
    const node = parent.ownerDocument.createElementNS(svgNamespace, tag);
    for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
    parent.append(node);
    return node;
  }
  function drawShape(layer, p) {
    const color2 = p.color;
    if (p.kind === "blob") {
      style(layer, { background: `radial-gradient(ellipse, ${color2}, transparent 70%)`, filter: `blur(${p.blur / 4}px)` });
      return;
    }
    if (p.kind === "beam" || p.kind === "grid") {
      const background = p.kind === "beam" ? `conic-gradient(from 149deg at 50% 0%, transparent 0deg, ${color2} 32deg, transparent 65deg)` : `repeating-linear-gradient(0deg, ${color2} 0 1px, transparent 1px 12%), repeating-linear-gradient(90deg, ${color2} 0 1px, transparent 1px 12%)`;
      style(layer, { background });
      return;
    }
    if (p.kind === "dots") {
      const gap = 8 + p.thick * 4;
      const mask = "linear-gradient(135deg, #000 10%, transparent 80%)";
      style(layer, {
        background: `radial-gradient(circle, ${color2} 30%, transparent 33%) 0 0 / ${gap}px ${gap}px`,
        "-webkit-mask-image": mask,
        "mask-image": mask
      });
      return;
    }
    const wide = Object.hasOwn(landscape, p.kind);
    const customView = { speech: "0 0 200 100", paper: "0 0 100 140", trail: "0 0 400 100", pitch: "0 0 400 100", birds: "0 0 100 40" };
    const viewBox = customView[p.kind] ?? (wide ? "0 0 400 100" : "0 0 100 100");
    const svg = svgNode(layer, "svg", {
      width: "100%",
      height: "100%",
      viewBox,
      preserveAspectRatio: wide || Object.hasOwn(customView, p.kind) ? "none" : "xMidYMid meet"
    });
    if (wide) {
      const [front, back] = landscape[p.kind];
      svgNode(svg, "path", { d: back, fill: p.color2 });
      svgNode(svg, "path", { d: front, fill: color2 });
    } else if (p.kind === "ring") {
      svgNode(svg, "circle", { cx: 50, cy: 50, r: 46, fill: "none", stroke: color2, "stroke-width": p.thick });
      svgNode(svg, "circle", { cx: 50, cy: 50, r: 38, fill: "none", stroke: color2, "stroke-width": p.thick * 0.4, opacity: 0.45 });
    } else if (p.kind === "moon") {
      svgNode(svg, "path", { d: moon, fill: color2 });
    } else if (p.kind === "heart") {
      svgNode(svg, "path", { d: "M50 90C22 70 5 52 5 31 5 16 16 6 30 6c9 0 16 5 20 12 4-7 11-12 20-12 14 0 25 10 25 25 0 21-17 39-45 59z", fill: color2 });
    } else if (p.kind === "bow") {
      svgNode(svg, "path", { d: "M45 54 34 90l10-5 6 10V58zM55 54l11 36-10-5-6 10V58z", fill: p.color2 });
      svgNode(svg, "path", { d: "M48 46C38 30 14 18 7 31c-6 12 2 32 18 32 11 0 18-8 23-17zM52 46c10-16 34-28 41-15 6 12-2 32-18 32-11 0-18-8-23-17z", fill: color2 });
      svgNode(svg, "rect", { x: 43, y: 39, width: 14, height: 16, rx: 5, fill: p.color2 });
    } else if (p.kind === "bolt") {
      svgNode(svg, "path", { d: bolt, fill: color2, stroke: p.color2, "stroke-width": p.thick, "stroke-linejoin": "round" });
    } else if (p.kind === "dumbbell") {
      svgNode(svg, "rect", { x: 27, y: 45, width: 46, height: 10, rx: 2, fill: p.color2 });
      for (const x of [4, 90]) svgNode(svg, "rect", { x, y: 42, width: 6, height: 16, rx: 2, fill: p.color2 });
      for (const x of [10, 80]) svgNode(svg, "rect", { x, y: 20, width: 10, height: 60, rx: 4, fill: color2 });
      for (const x of [20, 73]) svgNode(svg, "rect", { x, y: 28, width: 7, height: 44, rx: 3, fill: color2 });
    } else if (p.kind === "burst") {
      svg.style.overflow = "visible";
      svgNode(svg, "path", { d: rays(), fill: color2 });
    } else if (p.kind === "sun") {
      svgNode(svg, "path", { d: "M8 55a42 42 0 1 1 84 0Z", fill: color2 });
      for (let i = 0; i < 5; i++) {
        svgNode(svg, "rect", { x: 12 + i * 6, y: 59 + i * 6, width: 76 - i * 12, height: 3, fill: p.color2 });
      }
    } else if (p.kind === "speech") {
      svgNode(svg, "path", {
        d: "M14 4H186Q196 4 196 14V70Q196 80 186 80H52L28 97L36 80H14Q4 80 4 70V14Q4 4 14 4Z",
        fill: color2,
        stroke: p.color2,
        "stroke-width": 2.5,
        "vector-effect": "non-scaling-stroke",
        "stroke-linejoin": "round"
      });
    } else if (p.kind === "paper") {
      svgNode(svg, "rect", { x: 2, y: 2, width: 96, height: 136, rx: 6, fill: color2 });
      svgNode(svg, "rect", { x: 8, y: 8, width: 84, height: 124, rx: 3, fill: "none", stroke: p.color2, "stroke-width": 1.6 });
      svgNode(svg, "rect", { x: 8, y: 8, width: 84, height: 24, fill: p.color2 });
      svgNode(svg, "circle", { cx: 50, cy: 128, r: 3, fill: p.color2 });
    } else if (p.kind === "orb") {
      svgNode(svg, "circle", { cx: 50, cy: 50, r: 44, fill: color2 });
      svgNode(svg, "circle", { cx: 46, cy: 46, r: 36, fill: p.color2, opacity: 0.8 });
    } else if (p.kind === "plane") {
      svgNode(svg, "path", { d: "M4 46L96 8L62 92L48 60Z", fill: color2 });
      svgNode(svg, "path", { d: "M48 60L96 8L36 54ZM48 60L44 78L58 66Z", fill: p.color2 });
    } else if (p.kind === "trail") {
      svgNode(svg, "path", {
        d: "M-10 80C60 80 90 20 150 30S240 90 300 60 380 20 410 24",
        fill: "none",
        stroke: color2,
        "stroke-width": 2.4,
        "vector-effect": "non-scaling-stroke",
        "stroke-linecap": "round"
      });
    } else if (p.kind === "cup") {
      svgNode(svg, "ellipse", { cx: 50, cy: 90, rx: 42, ry: 7, fill: color2 });
      svgNode(svg, "path", { d: "M78 44h6a11 11 0 0 1 0 22h-8", fill: "none", stroke: color2, "stroke-width": 6 });
      svgNode(svg, "path", { d: "M22 34H78L72 80Q70 86 64 86H36Q30 86 28 80Z", fill: color2 });
      svgNode(svg, "path", { d: "M24 45Q36 42 49 45T76 45L72 78Q70 83 64 83H36Q31 83 29 78Z", fill: p.color2 });
    } else if (p.kind === "birds") {
      svgNode(svg, "path", {
        d: "M4 20q6-8 12 0 6-8 12 0M31 11q5-8 10 0 5-8 10 0M52 28q5-8 10 0 5-8 10 0M71 16q6-8 12 0 6-8 12 0",
        fill: "none",
        stroke: color2,
        "stroke-width": 2.2,
        "stroke-linecap": "round"
      });
    } else if (p.kind === "ball") {
      svgNode(svg, "circle", { cx: 50, cy: 50, r: 46, fill: color2 });
      svgNode(svg, "path", {
        d: "M50 29L69 43L62 65H38L31 43ZM50 29V5M69 43L93 35M62 65L77 87M38 65L23 87M31 43L7 35",
        fill: p.color2,
        stroke: p.color2,
        "stroke-width": 3
      });
    } else if (p.kind === "pitch") {
      for (let y = 0; y < 100; y += 20) svgNode(svg, "rect", { x: 0, y, width: 400, height: 20, fill: y % 40 ? p.color2 : color2 });
      svgNode(svg, "path", {
        d: "M132 4H268L397 100H3ZM200 4V100M170 27C158 47 241 47 230 27C220 14 180 14 170 27Z",
        fill: "none",
        stroke: "#f2f4d4",
        "stroke-width": 1.7,
        "vector-effect": "non-scaling-stroke"
      });
    } else {
      svgNode(svg, "path", {
        d: "M100 4 C70 10 52 22 30 40 M62 18 L76 37 M40 34 L17 50 M30 40 L39 65",
        fill: "none",
        stroke: color2,
        "stroke-width": 2.5
      });
      for (const [cx, cy] of [[30, 40], [62, 18], [76, 37], [17, 50], [39, 65]]) {
        svgNode(svg, "circle", { cx, cy, r: 5, fill: p.color2 });
      }
    }
  }
  var grain = `url("data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><filter id="n"><feTurbulence baseFrequency=".9" numOctaves="2" stitchTiles="stitch"/></filter><rect width="100" height="100" filter="url(#n)"/></svg>')}")`;
  function drawEffect(layer, p) {
    const tint = `color-mix(in srgb, ${p.color} ${p.amount * 100}%, transparent)`;
    if (p.kind === "grain") style(layer, { "background-image": grain, opacity: p.amount, "mix-blend-mode": "overlay" });
    else if (p.kind === "scan") style(layer, { background: `repeating-linear-gradient(${tint} 0 1px, transparent 1px 3px)` });
    else if (p.kind === "leak") style(layer, { background: `linear-gradient(125deg, ${tint}, transparent 45%), radial-gradient(at 90% 100%, ${tint}, transparent 40%)` });
    else style(layer, { background: `radial-gradient(ellipse, transparent 40%, ${tint})` });
  }
  function drawText(layer, type, p) {
    style(layer, {
      color: p.color,
      "font-family": fonts2[p.font],
      "font-size": `${p.size}px`,
      "white-space": "pre-wrap",
      "overflow-wrap": "anywhere",
      "line-height": 1.15
    });
    if (type === "text") {
      style(layer, {
        "font-weight": p.weight,
        "letter-spacing": `${p.spacing}px`,
        "text-align": p.align,
        "text-shadow": p.glow ? `0 0 ${p.glow * 14}px ${p.color}` : "none"
      });
      layer.textContent = p.text;
      return;
    }
    if (p.style === "analog") drawClockFace(layer, p.clock);
    else layer.textContent = p.style === "stack" ? p.clock.replace(":", "\n") : p.clock;
    if (p.dateLabel) {
      const label = layer.ownerDocument.createElement("small");
      style(label, { display: "block", opacity: 0.78 });
      label.textContent = p.dateLabel;
      layer.append(label);
    }
  }
  function drawClockFace(layer, time) {
    const doc = layer.ownerDocument;
    style(layer, { display: "flex", "flex-direction": "column", "align-items": "center", "justify-content": "center" });
    const face = doc.createElement("span");
    style(face, {
      position: "relative",
      display: "block",
      flex: "none",
      width: "2.6em",
      height: "2.6em",
      "border-radius": "50%",
      border: ".09em solid currentColor",
      "box-sizing": "border-box"
    });
    for (const [length, width] of [[0.62, 0.1], [0.92, 0.065]]) {
      const hand = doc.createElement("span");
      style(hand, {
        position: "absolute",
        left: "50%",
        bottom: "50%",
        width: `${width}em`,
        height: `${length}em`,
        "margin-left": `${-width / 2}em`,
        background: "currentColor",
        "border-radius": "1em",
        "transform-origin": "50% 100%"
      });
      face.append(hand);
    }
    const pin = doc.createElement("span");
    style(pin, {
      position: "absolute",
      left: "50%",
      top: "50%",
      width: ".16em",
      height: ".16em",
      margin: "-.08em",
      "border-radius": "50%",
      background: "currentColor"
    });
    face.append(pin);
    setClockHands(face, time);
    layer.append(face);
  }
  function setClockHands(face, time) {
    const [hour, minute] = time.split(":").map(Number);
    style(face.children[0], { transform: `rotate(${hour % 12 * 30 + minute / 2}deg)` });
    style(face.children[1], { transform: `rotate(${minute * 6}deg)` });
  }
  var mediaMasks = {
    none: "none",
    fadeb: "linear-gradient(#000 55%, transparent)",
    fadel: "linear-gradient(to left, #000 55%, transparent)",
    fadee: "radial-gradient(#000 50%, transparent)",
    circle: "radial-gradient(circle closest-side, #000 99%, transparent)"
  };
  function drawMedia(layer, type, asset, p, resolveBitmap, budget, state) {
    const doc = layer.ownerDocument;
    const bitmap = asset?.kind === "image" ? resolveBitmap(asset.id) : null;
    if (bitmap == null) {
      layer.dataset.minecodexPlaceholder = asset?.kind === "video" ? "video" : "image";
      style(layer, { background: "rgb(122 136 155 / 12%)" });
      return;
    }
    const Bitmap = doc.defaultView.ImageBitmap;
    if (!Bitmap || !(bitmap instanceof Bitmap) || !bitmap.width || !bitmap.height) throw new TypeError("Expected an open ImageBitmap");
    const sprite = type === "sprite";
    const sw = bitmap.width / (sprite ? p.cols : 1);
    const sh = bitmap.height / (sprite ? p.rows : 1);
    const ratio = Math.min(1, 2048 / Math.max(sw, sh));
    const width = Math.max(1, Math.floor(sw * ratio));
    const height = Math.max(1, Math.floor(sh * ratio));
    budget.pixels -= width * height;
    if (budget.pixels < 0) throw new RangeError("Static layer bitmap budget exceeded");
    const canvas = doc.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    budget.canvases.push(canvas);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas is unavailable");
    ctx.imageSmoothingEnabled = !sprite || !p.pixel;
    const row = { thinking: p.rowThinking, done: p.rowDone, error: p.rowError }[state] ?? p.rowIdle;
    let previousFrame = -1;
    function paint(seconds, pointerX) {
      if (sprite && p.face) canvas.style.transform = pointerX < 0 ? "scaleX(-1)" : "";
      const frame = sprite ? Math.floor(seconds * p.fps) % p.frames : 0;
      if (frame === previousFrame || !bitmap.width || !bitmap.height) return;
      ctx.clearRect(0, 0, width, height);
      ctx.drawImage(bitmap, frame * sw, sprite ? sh * row : 0, sw, sh, 0, 0, width, height);
      previousFrame = frame;
    }
    paint(0, 0);
    style(canvas, {
      display: "block",
      width: "100%",
      height: "100%",
      "object-fit": sprite ? "fill" : p.fit,
      "image-rendering": sprite && p.pixel ? "pixelated" : "auto"
    });
    if (!sprite) style(canvas, {
      filter: `brightness(${p.bright}) saturate(${p.sat}) hue-rotate(${p.hue}deg) blur(${p.blur}px)`,
      "border-radius": `${p.radius}%`,
      "mask-image": mediaMasks[p.mask]
    });
    layer.append(canvas);
    if (sprite && (p.frames > 1 || p.face)) return paint;
  }
  function releaseCanvases(canvases) {
    for (const canvas of canvases) {
      canvas.width = 0;
      canvas.height = 0;
    }
  }
  function prepareVideo(layer, body, asset, props, videos, resolveVideo) {
    if (!resolveVideo || videos.length >= 3) return;
    const doc = body.ownerDocument;
    const view = doc.defaultView;
    const blob = resolveVideo(asset.id);
    if (blob == null) return;
    if (!(blob instanceof view.Blob) || blob.size < 1 || blob.size > 128 * 1024 * 1024 || !["video/mp4", "video/webm"].includes(blob.type)) throw new TypeError("Expected a bounded MP4 or WebM Blob");
    const video = doc.createElement("video");
    video.muted = true;
    video.loop = true;
    video.playsInline = true;
    video.preload = "metadata";
    video.defaultPlaybackRate = props.rate;
    style(video, {
      width: "100%",
      height: "100%",
      display: "block",
      "object-fit": props.fit,
      filter: `brightness(${props.bright}) saturate(${props.sat}) hue-rotate(${props.hue}deg) blur(${props.blur}px)`,
      "border-radius": `${props.radius}%`,
      "mask-image": mediaMasks[props.mask]
    });
    body.append(video);
    videos.push({ video, blob, assetId: asset.id, rate: props.rate, layer });
  }
  function prepareVideoPlayback(doc, videos) {
    if (!videos.length) return { sync() {
    }, stop() {
    }, urls: /* @__PURE__ */ new Map() };
    const view = doc.defaultView;
    const preference = view.matchMedia("(prefers-reduced-motion: reduce)");
    const urls = /* @__PURE__ */ new Map();
    function release(video) {
      if (!urls.has(video)) return;
      video.pause();
      video.removeAttribute("src");
      video.load();
      view.URL.revokeObjectURL(urls.get(video));
      urls.delete(video);
    }
    function sync() {
      for (const { video, blob, rate, layer } of videos) {
        if (doc.hidden || preference.matches || layer.hidden) {
          release(video);
          continue;
        }
        try {
          if (!urls.has(video)) {
            const url = view.URL.createObjectURL(blob);
            urls.set(video, url);
            video.src = url;
          }
          video.playbackRate = rate;
          video.play().catch(() => {
          });
        } catch {
          video.pause();
        }
      }
    }
    function stop() {
      doc.removeEventListener("visibilitychange", sync);
      preference.removeEventListener("change", sync);
      visibility.disconnect();
      for (const video of urls.keys()) release(video);
    }
    const visibility = new view.MutationObserver(sync);
    try {
      doc.addEventListener("visibilitychange", sync);
      preference.addEventListener("change", sync);
      for (const { layer } of videos) visibility.observe(layer, { attributeFilter: ["hidden"] });
      return { sync, stop, urls };
    } catch (error) {
      stop();
      throw error;
    }
  }
  function reactionFilter(reaction2, accent) {
    return {
      dim: "brightness(.5) saturate(.7)",
      glow: `brightness(1.3) drop-shadow(0 0 14px ${accent})`,
      blur: "blur(6px)",
      tint: "hue-rotate(150deg) saturate(1.6)"
    }[reaction2] ?? "";
  }
  function applyFrame(node, layer, animation, seconds, launch) {
    if (launch) {
      node.hidden = seconds < animation.start || seconds >= animation.end;
      if (node.hidden) return;
    }
    const { frames, curve } = animation;
    if (!frames) return;
    const sample = (key) => sampleTrack(frames[key], seconds, curve) ?? layer[key];
    if (frames.x) node.style.left = `${sample("x")}%`;
    if (frames.y) node.style.top = `${sample("y")}%`;
    if (frames.w) node.style.width = `${Math.max(0, sample("w"))}%`;
    if (frames.h) node.style.height = `${Math.max(0, sample("h"))}%`;
    if (frames.opacity) node.style.opacity = Math.min(1, Math.max(0, sample("opacity")));
    if (frames.rotate || frames.scale) node.style.transform = `rotate(${sample("rotate")}deg) scale(${Math.min(3, Math.max(0.1, sample("scale")))})`;
    if (frames.kblur) node.style.filter = `blur(${Math.min(30, Math.max(0, sample("kblur")))}px) ${animation.filter}`;
  }
  function buildLayer(doc, layer, resolveBitmap, budget, painters, animated, scene, resolveVideo, takeCard) {
    const node = doc.createElement("div");
    node.dataset.minecodexLayer = layer.id;
    style(node, {
      position: "absolute",
      left: `${layer.x}%`,
      top: `${layer.y}%`,
      width: `${layer.w}%`,
      height: `${layer.h}%`,
      opacity: layer.opacity,
      transform: `rotate(${layer.rotate}deg) scale(${layer.scale})`,
      filter: layer.kblur ? `blur(${layer.kblur}px)` : "none",
      "mix-blend-mode": layer.blend
    });
    const body = doc.createElement("div");
    style(body, { width: "100%", height: "100%" });
    const { type, props: p } = layer;
    if (type === "gradient") {
      const start = p.kind === "radial" ? "ellipse" : p.kind === "conic" ? `from ${p.angle}deg` : `${p.angle}deg`;
      style(body, { background: `${p.kind}-gradient(${start}, ${p.c1}, ${p.c2}, ${p.c3})` });
    } else if (type === "shape") drawShape(body, p);
    else if (type === "effect") drawEffect(body, p);
    else if (type === "text" || type === "clock") drawText(body, type, p);
    else if (type === "todo") body.append(takeCard ? takeCard(layer) : createTodoCard(doc, p, null, { fonts: fonts2 }).node);
    else if (type === "particles") {
      const count = Math.min(p.count, budget.particles);
      if (count && budget.particleLayers > 0) {
        budget.particles -= count;
        budget.particleLayers--;
        const canvas = doc.createElement("canvas");
        style(canvas, { display: "block", width: "100%", height: "100%" });
        budget.canvases.push(canvas);
        painters.set(layer.id, createParticles(canvas, p, count));
        body.append(canvas);
      }
    } else {
      if (scene && type === "media" && layer.asset?.kind === "video") {
        prepareVideo(node, body, layer.asset, p, budget.videos, resolveVideo);
      }
      const companion = type === "sprite" && p.live && layer.asset && budget.mountCompanion ? budget.mountCompanion(body, layer, resolveBitmap(layer.asset.id), scene, budget) : null;
      const paint = companion || (body.firstElementChild ? null : drawMedia(body, type, layer.asset, p, resolveBitmap, budget, scene?.state));
      if (animated && paint) painters.set(layer.id, paint);
    }
    const filter = reactionFilter(scene?.reactions.get(layer.id), scene?.accent);
    if (filter) style(node, { filter: layer.kblur ? `blur(${layer.kblur}px) ${filter}` : filter });
    if (animated) {
      const motionNode = doc.createElement("div");
      style(motionNode, { width: "100%", height: "100%" });
      motionNode.append(body);
      node.append(motionNode);
    } else node.append(body);
    return node;
  }
  function mount(plan, root, { resolveBitmap = () => null, resolveVideo, onLaunchEnd, readTime = () => /* @__PURE__ */ new Date(), todo, mountCompanion: mountCompanion2 } = {}) {
    if (root?.nodeType !== 1 || !root.ownerDocument.defaultView) throw new TypeError("Expected a browser overlay element");
    if (hosts.has(root)) throw new Error("Static layers are already mounted in this overlay");
    const doc = root.ownerDocument;
    const view = doc.defaultView;
    let current = [];
    const renderer = root.hasAttribute("data-minecodex-overlay");
    let currentCanvases = [];
    let currentEvents;
    let stopAnimation = () => {
    };
    let readAnimationClock = () => ({ time: 0, reactionStart: 0 });
    let playback;
    let stopClock = () => {
    };
    let currentVideos = [];
    let disposed = false;
    let updating = false;
    let todoCards = /* @__PURE__ */ new Map();
    hosts.add(root);
    function update(next, { carry = false, restartReaction = false } = {}) {
      if (disposed || updating) throw new Error("Static layer mount is unavailable");
      if (!plans.has(next)) throw new TypeError("Expected a plan from planLayers");
      updating = true;
      const budget = {
        pixels: 16 * 1024 * 1024,
        canvases: [],
        particles: 300,
        particleLayers: 4,
        videos: [],
        events: new AbortController(),
        buddies: 4,
        mountCompanion: renderer && next.scene !== "launch" ? mountCompanion2 : null
      };
      let nextStop = () => {
      };
      const clock = carry ? readAnimationClock() : { time: 0, reactionStart: 0 };
      if (restartReaction) clock.reactionStart = clock.time;
      let nextClock = () => ({ ...clock });
      let nextVideos;
      let nextStopClock = () => {
      };
      const nextCards = /* @__PURE__ */ new Map();
      const createdCards = [];
      try {
        let createContainer = function(plane, zIndex, interactive = false) {
          const container = doc.createElement("div");
          container.dataset.minecodexStatic = "";
          if (!interactive) {
            container.setAttribute("aria-hidden", "true");
            container.inert = true;
          }
          style(container, {
            position: zIndex === void 0 ? "absolute" : "fixed",
            inset: 0,
            overflow: "hidden",
            isolation: "isolate",
            "pointer-events": "none"
          });
          if (plane) container.dataset.minecodexPlane = plane;
          if (zIndex !== void 0) container.style.zIndex = zIndex;
          return container;
        };
        const split = renderer && next.scene !== "launch";
        const background = split ? createContainer("background", -1) : createContainer(renderer ? "opening" : void 0);
        const foreground = split ? createContainer("foreground", 2147483646) : null;
        const isWidget = (layer) => layer.type === "todo" && todo?.canSave || layer.type === "sprite" && layer.props.live && budget.mountCompanion;
        const atLowerEdge = (layer) => layer.type === "sprite" && isWidget(layer) && (layer.x <= 25 || layer.x >= 65) && layer.y >= 40;
        const lowerBuddies = next.layers.filter(atLowerEdge);
        const widgets = split && next.layers.some(isWidget) ? createContainer("widgets", 2147483646, true) : null;
        const containers = [background, foreground, widgets].filter(Boolean);
        const groups = /* @__PURE__ */ new Map();
        const takeCard = (layer) => {
          const key = `${layer.id}|${JSON.stringify(layer.props)}`;
          let entry = todoCards.get(key);
          if (entry) todoCards.delete(key);
          else {
            entry = createTodoCard(doc, layer.props, widgets ? todo : null, { fonts: fonts2 });
            createdCards.push(entry);
          }
          nextCards.set(key, entry);
          return entry.node;
        };
        const animation = animatedTracks.get(next);
        const actors = [];
        const painters = /* @__PURE__ */ new Map();
        const clockNodes = [];
        const upperList = (layer) => layer.type === "todo" && layer.x >= 60 && layer.y <= 20;
        const clockAboveList = widgets && next.layers.find((layer) => layer.type === "clock" && layer.props.style === "digital" && layer.x >= 60 && layer.y <= 10 && !animation?.tracks.get(layer.id)?.frames && next.layers.some((item) => upperList(item) && item.region === layer.region && item.y > layer.y));
        const clockSpace = clockAboveList ? Math.ceil(clockAboveList.props.size * (clockAboveList.props.date ? 2.2 : 1.2)) + 7 : 0;
        for (const layer of next.layers) {
          const target = widgets && isWidget(layer) ? widgets : layer.region === "front" && foreground ? foreground : background;
          const groupKey = `${target === widgets ? "widget:" : ""}${layer.region}`;
          if (!groups.has(groupKey)) {
            const group = doc.createElement("div");
            group.dataset.minecodexRegion = layer.region;
            style(group, { position: "absolute", inset: 0, overflow: "hidden" });
            if (layer.region === "side") style(group, { right: "auto", width: "var(--minecodex-sidebar-width, 24%)" });
            if (layer.region === "main") style(group, { left: "var(--minecodex-sidebar-width, 24%)" });
            groups.set(groupKey, group);
            target.append(group);
          }
          const track = animation?.tracks.get(layer.id);
          const node = buildLayer(doc, layer, resolveBitmap, budget, painters, track, animation, resolveVideo, takeCard);
          if (layer === clockAboveList) {
            style(node, {
              top: "var(--minecodex-widget-top, " + layer.y + "%)",
              height: clockSpace + "px",
              width: "max(110px, " + layer.w + "%)",
              left: "min(" + layer.x + "%, calc(100% - 120px))"
            });
          } else if (target === widgets && layer.type === "todo" && !track?.frames) {
            const width = `min(calc(100% - 20px), max(216px, ${layer.w}%))`;
            const space = upperList(layer) && layer.region === clockAboveList?.region ? clockSpace : 0;
            const top = `max(calc(var(--minecodex-widget-top, 0px) + ${space}px), ${layer.y}%)`;
            const paired = layer.y <= 20 && lowerBuddies.some((other) => other.region === layer.region && other.x < layer.x + layer.w && other.x + other.w > layer.x);
            const share = paired ? 0.52 : 1;
            style(node, {
              top,
              width,
              "z-index": 1,
              left: `clamp(10px, ${layer.x}%, calc(100% - ${width} - 10px))`,
              "max-height": `max(104px, calc((var(--minecodex-widget-bottom, 100%) - ${top}) * ${share}))`
            });
          } else if (target === widgets && atLowerEdge(layer) && !track?.frames) {
            const bottom = "var(--minecodex-widget-bottom, 100%)";
            const height = `min(${layer.h}%, calc((${bottom} - var(--minecodex-widget-top, 0px)) * .39))`;
            style(node, { height, top: `min(${layer.y}%, calc(${bottom} - ${height}))` });
          }
          groups.get(groupKey).append(node);
          const refreshText = animation?.liveText.get(layer.id);
          if (refreshText) clockNodes.push({
            ...refreshText,
            node: track ? node.firstElementChild.firstElementChild : node.firstElementChild
          });
          const paint = painters.get(layer.id);
          if (track && (layer.type !== "particles" || paint)) {
            actors.push({ node, layer, track: { ...track, filter: reactionFilter(track.reaction, animation.accent) }, paint });
          }
        }
        if (disposed) throw new Error("Static layer mount was unmounted during update");
        if (actors.length) {
          const animationRun = animateScene(doc, view, animation, actors, onLaunchEnd, clock);
          nextStop = animationRun.stop;
          nextClock = animationRun.readClock;
        }
        nextVideos = prepareVideoPlayback(doc, budget.videos);
        nextStopClock = scheduleLiveText(doc, view, clockNodes, readTime);
        root.append(...containers);
        currentEvents?.abort();
        currentEvents = budget.events;
        for (const container of current) container.remove();
        current = containers;
        if (renderer && next.scene === "launch" && typeof root.showPopover === "function") {
          root.setAttribute("popover", "manual");
          root.showPopover();
        }
        if (carry && playback) {
          for (const entry of budget.videos) {
            const previous = currentVideos.find((item) => item.layer.dataset.minecodexLayer === entry.layer.dataset.minecodexLayer && item.assetId === entry.assetId && item.blob === entry.blob);
            if (!previous) continue;
            previous.video.style.cssText = entry.video.style.cssText;
            previous.video.defaultPlaybackRate = entry.rate;
            entry.video.replaceWith(previous.video);
            entry.video = previous.video;
            if (playback.urls.has(entry.video)) {
              nextVideos.urls.set(entry.video, playback.urls.get(entry.video));
              playback.urls.delete(entry.video);
            }
          }
        }
        stopClock();
        stopClock = nextStopClock;
        stopAnimation();
        stopAnimation = nextStop;
        readAnimationClock = nextClock;
        playback?.stop();
        playback = nextVideos;
        currentVideos = budget.videos;
        nextVideos.sync();
        releaseCanvases(currentCanvases);
        currentCanvases = budget.canvases;
        for (const entry of todoCards.values()) entry.dispose();
        todoCards = nextCards;
      } catch (error) {
        budget.events.abort();
        for (const entry of createdCards) entry.dispose();
        for (const [key, entry] of nextCards) if (!createdCards.includes(entry)) todoCards.set(key, entry);
        nextStop();
        nextVideos?.stop();
        nextStopClock();
        releaseCanvases(budget.canvases);
        throw error;
      } finally {
        updating = false;
      }
    }
    function unmount() {
      if (disposed) return;
      disposed = true;
      stopAnimation();
      currentEvents?.abort();
      playback?.stop();
      stopClock();
      currentVideos = [];
      if (renderer && root.hasAttribute("popover")) {
        if (root.matches(":popover-open")) root.hidePopover();
        root.removeAttribute("popover");
      }
      for (const container of current) container.remove();
      current = [];
      releaseCanvases(currentCanvases);
      currentCanvases = [];
      for (const entry of todoCards.values()) entry.dispose();
      todoCards = /* @__PURE__ */ new Map();
      hosts.delete(root);
    }
    try {
      update(plan);
    } catch (error) {
      unmount();
      throw error;
    }
    return Object.freeze({ update, unmount });
  }
  function scheduleLiveText(doc, view, updates, readTime) {
    if (!updates.length) return () => {
    };
    const motion = view.matchMedia("(prefers-reduced-motion: reduce)");
    const hasClock = updates.some((update) => update.minute);
    const hasCalendar = updates.some((update) => update.daily);
    let timer;
    function sync() {
      if (timer !== void 0) view.clearTimeout(timer);
      timer = void 0;
      if (doc.hidden || motion.matches && !hasCalendar) return;
      const now = readTime();
      const labels2 = clockLabels(now);
      for (const { paint, node, daily } of updates) if (daily || !motion.matches) paint(node, labels2);
      const delay = hasClock && !motion.matches ? 6e4 - now.getTime() % 6e4 : new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1) - now;
      timer = view.setTimeout(sync, delay);
    }
    sync();
    doc.addEventListener("visibilitychange", sync);
    motion.addEventListener("change", sync);
    if (hasCalendar) view.addEventListener("focus", sync);
    return () => {
      if (timer !== void 0) view.clearTimeout(timer);
      doc.removeEventListener("visibilitychange", sync);
      motion.removeEventListener("change", sync);
      if (hasCalendar) view.removeEventListener("focus", sync);
    };
  }
  function animateScene(doc, view, { launch, duration }, actors, onLaunchEnd, { time: startTime, reactionStart }) {
    const motion = view.matchMedia("(prefers-reduced-motion: reduce)");
    let frame = null;
    let time = startTime;
    let last = null;
    const paintInterval = 1 / 30;
    const paintTolerance = 11e-4;
    let nextPaint = startTime + paintInterval;
    let nextPointerPaint = 0;
    let launchEnded = false;
    const pointer = { x: 0, y: 0 };
    let pendingPointer;
    const parallax = actors.some(({ track, layer, paint }) => track.motion.parallax || paint && layer.type === "sprite" && layer.props.face);
    const continuous = actors.some(({ track, layer, paint }) => track.frames || track.reaction === "pulse" || track.motion.speed > 0 && track.motion.loop !== "none" || paint && (layer.type === "sprite" ? paint.live || layer.props.frames > 1 : layer.props.speed > 0));
    const enterEnd = Math.max(0, ...actors.map(({ track }) => Math.max(
      track.reaction === "shake" || track.reaction === "bounce" ? reactionStart + 0.9 : 0,
      track.motion.enter === "none" ? 0 : track.motion.delay + track.motion.ed
    )));
    const surface = actors[0].node.parentElement.parentElement;
    function move(event) {
      if (!active()) return;
      pendingPointer = { x: event.clientX, y: event.clientY };
      if (frame === null) frame = view.requestAnimationFrame(paintPointer);
    }
    function readPointer() {
      if (!pendingPointer) return;
      const { left, top, width, height } = surface.getBoundingClientRect();
      const x = (pendingPointer.x - left) / width;
      const y = (pendingPointer.y - top) / height;
      pendingPointer = void 0;
      pointer.x = x >= 0 && x <= 1 ? (x * 2 - 1) * width * 0.024 : 0;
      pointer.y = y >= 0 && y <= 1 ? (y * 2 - 1) * width * 0.016 : 0;
    }
    function resetPointer() {
      pendingPointer = void 0;
      pointer.x = pointer.y = 0;
    }
    function leave() {
      resetPointer();
      if (active() && frame === null) frame = view.requestAnimationFrame(paintPointer);
    }
    const render = (seconds, elapsed = seconds) => {
      if (launch && seconds >= duration) {
        for (const { node } of actors) node.hidden = true;
        return;
      }
      readPointer();
      for (const { node, layer, track, paint } of actors) {
        applyFrame(node, layer, track, seconds, launch);
        if (node.hidden) continue;
        const body = node.firstElementChild;
        const speed = track.reaction === "speed" ? 2.6 : 1;
        const localTime = launch ? Math.max(0, elapsed - track.start) : elapsed;
        const reactionTime = launch ? localTime : Math.max(0, elapsed - reactionStart);
        const m = motion.matches ? null : sampleMotion(track.motion, localTime, speed);
        if (m) {
          if (track.reaction === "pulse") m.opacity *= 0.725 + 0.275 * Math.cos(reactionTime * Math.PI / 0.7);
          else if (track.reaction === "bounce" && reactionTime < 0.7) m.scale *= 1 + 0.14 * Math.sin(reactionTime * Math.PI / 0.7);
          else if (track.reaction === "shake" && reactionTime < 0.9) m.x += 2 * Math.sin(reactionTime * 8 * Math.PI / 0.9) * (1 - reactionTime / 0.9);
        }
        const strength = track.motion.parallax;
        body.style.transform = m ? `translate(${pointer.x * strength}px, ${pointer.y * strength}px) translate(${m.x}%, ${m.y}%) rotate(${m.rotation}deg) scale(${m.scale})` : "";
        body.style.opacity = m ? m.opacity : "";
        body.style.filter = m?.blur ? `blur(${m.blur}px)` : "";
        const content = body.firstElementChild;
        content.style.backgroundSize = m?.flow == null ? "" : "220% 220%";
        content.style.backgroundPosition = m?.flow == null ? "" : `${m.flow * 100}% ${30 + m.flow * 40}%`;
        paint?.(motion.matches ? 0 : elapsed * speed, pointer.x);
      }
    };
    function completeLaunch(outcome) {
      if (!launch || launchEnded) return;
      launchEnded = true;
      view.queueMicrotask(() => {
        if (launchEnded) onLaunchEnd?.(outcome);
      });
    }
    const active = () => !doc.hidden && !motion.matches && (!launch || time < duration);
    const needsTick = () => active() && (launch || continuous || time < enterEnd);
    function paintPointer(now) {
      frame = null;
      if (!active()) return;
      const seconds = now / 1e3;
      if (seconds + paintTolerance < nextPointerPaint) {
        frame = view.requestAnimationFrame(paintPointer);
        return;
      }
      if (seconds - nextPointerPaint >= paintInterval) nextPointerPaint = seconds;
      nextPointerPaint += paintInterval;
      render(launch ? time : time % duration, time);
    }
    function tick(now) {
      frame = null;
      if (!active()) return;
      if (last !== null) time += (now - last) / 1e3;
      last = now;
      if (time + paintTolerance >= nextPaint || !needsTick()) {
        nextPaint += Math.max(1, Math.floor((time + paintTolerance - nextPaint) / paintInterval) + 1) * paintInterval;
        render(launch ? Math.min(time, duration) : time % duration, time);
      }
      if (needsTick()) frame = view.requestAnimationFrame(tick);
      else if (time >= duration) completeLaunch("completed");
    }
    function sync() {
      if (frame !== null) view.cancelAnimationFrame(frame);
      frame = null;
      last = null;
      nextPaint = time + paintInterval;
      nextPointerPaint = 0;
      if (doc.hidden || motion.matches) resetPointer();
      if (motion.matches) {
        render(launch ? duration : 0);
        completeLaunch("reduced-motion");
      }
      if (active()) {
        render(launch ? time : time % duration, time);
        if (needsTick()) frame = view.requestAnimationFrame(tick);
      }
    }
    function stop() {
      launchEnded = false;
      if (frame !== null) view.cancelAnimationFrame(frame);
      doc.removeEventListener("visibilitychange", sync);
      motion.removeEventListener("change", sync);
      if (parallax) {
        doc.removeEventListener("pointermove", move);
        doc.documentElement.removeEventListener("pointerleave", leave);
      }
    }
    try {
      render(launch ? time : time % duration, time);
      doc.addEventListener("visibilitychange", sync);
      motion.addEventListener("change", sync);
      if (parallax) {
        doc.addEventListener("pointermove", move, { passive: true });
        doc.documentElement.addEventListener("pointerleave", leave);
      }
      sync();
      return { stop, readClock: () => ({ time, reactionStart }) };
    } catch (error) {
      stop();
      throw error;
    }
  }

  // engine/minecodex/launch.mjs
  function launchDay(now) {
    if (!(now instanceof Date) || !Number.isFinite(now.getTime())) throw new TypeError("Expected a valid launch date");
    return [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((value) => String(value).padStart(2, "0")).join("-");
  }
  function decideLaunch(settings, { now = /* @__PURE__ */ new Date(), lastDay, reducedMotion = false } = {}) {
    if (settings.when === "never") return "disabled";
    if (reducedMotion) return "reduced-motion";
    if (settings.when === "daily" && lastDay === launchDay(now)) return "already-played";
    return "play";
  }
  function playLaunch(input, root, { now = /* @__PURE__ */ new Date(), time = "day", lastDay, markPlayed, resolveBitmap, resolveVideo, handoff } = {}) {
    const result = validateWork(input);
    if (!result.ok) throw new TypeError(result.errors[0]);
    const view = root.ownerDocument.defaultView;
    const work = result.work;
    const motion = view.matchMedia("(prefers-reduced-motion: reduce)");
    let reason = decideLaunch(work.launch, { now, lastDay, reducedMotion: motion.matches });
    const plan = reason === "play" ? planAnimatedLayers(work, { scene: "launch", now, time }) : null;
    if (plan && !plan.layers.length) reason = "empty";
    if (reason !== "play") {
      handoff?.(reason);
      return Object.freeze({ dispose() {
      } });
    }
    let mounted;
    let button;
    let finished = false;
    const skip = () => finish("skipped");
    function finish(outcome) {
      if (finished) return;
      finished = true;
      if (button) {
        button.removeEventListener("click", skip);
        button.remove();
      }
      mounted?.unmount();
      try {
        if (work.launch.when === "daily" && (outcome === "completed" || outcome === "skipped")) markPlayed?.(launchDay(now));
      } finally {
        if (outcome !== "disposed") handoff?.(outcome);
      }
    }
    try {
      mounted = mount(plan, root, { resolveBitmap, resolveVideo, onLaunchEnd: finish });
      if (work.launch.skip) {
        button = root.ownerDocument.createElement("button");
        button.type = "button";
        button.textContent = "\u8DF3\u8FC7\u542F\u52A8\u52A8\u753B";
        Object.assign(button.style, { position: "absolute", right: "16px", bottom: "16px", pointerEvents: "auto" });
        button.addEventListener("click", skip, { once: true });
        root.append(button);
      }
    } catch (error) {
      finish("disposed");
      throw error;
    }
    return Object.freeze({ dispose: () => finish("disposed") });
  }

  // engine/minecodex/scene-session.mjs
  function startSceneSession(input, root, options = {}) {
    const result = validateWork(input);
    if (!result.ok) throw new TypeError(result.errors[0]);
    const work = result.work;
    const { resolveBitmap, resolveVideo, lastDay, markPlayed, onHandoff, now = () => /* @__PURE__ */ new Date(), todoStore } = options;
    let context = { scene: "home", time: "day", hostState: "idle" };
    let active;
    let launch;
    let disposed = false;
    let starting = true;
    function render(next, transition) {
      const plan = planAnimatedLayers(work, { ...next, now: now() });
      if (active) active.update(plan, transition);
      else active = mount(plan, root, { resolveBitmap, resolveVideo, readTime: now, todo: todoStore, mountCompanion: options.mountCompanion });
    }
    function validated(changes) {
      const next = { ...context };
      for (const key of ["scene", "time", "hostState"]) {
        if (Object.hasOwn(changes, key)) next[key] = changes[key];
      }
      if (!["home", "chat"].includes(next.scene) || !["day", "night"].includes(next.time) || !["idle", "thinking", "done", "error"].includes(next.hostState)) throw new RangeError("Invalid MineCodex host context");
      return next;
    }
    function update(changes) {
      if (disposed) return;
      const next = validated(changes);
      if (next.scene === context.scene && next.time === context.time && next.hostState === context.hostState) return;
      if (active) render(next, { carry: next.scene === context.scene, restartReaction: next.hostState !== context.hostState });
      context = next;
    }
    function dispose() {
      if (disposed) return;
      disposed = true;
      launch?.dispose();
      active?.unmount();
    }
    try {
      context = validated(options.context ?? {});
      void todoStore?.refresh();
      if (options.playOpening === false) {
        render(context);
      } else launch = playLaunch(work, root, {
        now: now(),
        time: context.time,
        lastDay,
        markPlayed,
        resolveBitmap,
        resolveVideo,
        handoff(outcome) {
          if (disposed) return;
          try {
            render(context);
          } catch (error) {
            if (starting) throw error;
            options.onError?.(error);
          }
          onHandoff?.(outcome);
        }
      });
    } catch (error) {
      dispose();
      throw error;
    }
    starting = false;
    return Object.freeze({ update, dispose });
  }

  // engine/minecodex/chat-state.mjs
  function readActiveChatKey(document2) {
    const rows = document2.querySelectorAll('aside [data-app-action-sidebar-thread-id][aria-current="page"]');
    const keys = new Set([...rows].map((row) => row.getAttribute("data-app-action-sidebar-thread-id")).filter(Boolean));
    return keys.size === 1 ? keys.values().next().value : void 0;
  }
  var quotaNoticeText = /^(?:error:\s*)?(?:you(?:['’]ve| have) (?:hit|reached) your usage limit\b|(?:你|您)?(?:已)?(?:达到|用完)(?:了)?(?:本次|当前|你的|您的)?(?:Codex\s*|Token\s*)?(?:使用)?(?:额度|上限)|(?:Codex\s*|Token\s*)?(?:使用)?额度(?:已耗尽|已用完))/iu;
  var messageBody = '[data-local-conversation-user-anchor],[data-local-conversation-final-assistant],[data-message-author-role="user"],[data-message-author-role="assistant"]';
  function readChatSignals(shell, chat, composerSelector, visible, detectQuota = false) {
    const composers = [...shell.querySelectorAll(composerSelector)].filter(visible);
    if (composers.length !== 1) return null;
    const [composer] = composers;
    const stop = [...composer.querySelectorAll('button, [role="button"]')].some((button) => visible(button) && !button.matches(':disabled,[aria-disabled="true"]') && ["data-testid", "aria-label", "title"].some((attribute) => /^(?:(?:composer[-_])?stop(?:[-_]button)?|stop (?:generating|response|generation)|停止(?:生成|响应)?)$/i.test(button.getAttribute(attribute) ?? "")));
    const finalMarkers = [...chat.querySelectorAll("[data-local-conversation-final-assistant]")].filter(visible);
    const quotaNotice = detectQuota ? [...shell.querySelectorAll('[role="alert"]')].find((alert) => visible(alert) && (chat.contains(alert) || composer.contains(alert)) && !alert.closest(messageBody) && quotaNoticeText.test(alert.textContent.trim())) ?? null : null;
    return { composer, stop, finalCount: finalMarkers.length, finalMarker: finalMarkers.at(-1) ?? null, quotaNotice };
  }
  function createChatStateObserver() {
    let generation;
    let previous;
    let state = "idle";
    return (signals) => {
      if (!signals || previous?.composer !== signals.composer) {
        generation = void 0;
        previous = signals;
        state = "idle";
        return state;
      }
      if (signals.stop) {
        if (previous && !previous.stop) generation = previous;
        if (generation) state = "thinking";
      } else if (signals.quotaNotice && (signals.quotaNotice !== (generation ?? previous).quotaNotice || state === "error")) {
        state = "error";
        generation = void 0;
      } else if (generation) {
        state = signals.finalCount > generation.finalCount && signals.finalMarker !== generation.finalMarker ? "done" : "idle";
        generation = void 0;
      } else if (state === "error") {
        state = "idle";
      }
      previous = signals;
      return state;
    };
  }

  // engine/minecodex/football-send.mjs
  var import_send_marks2 = __toESM(require_send_marks(), 1);
  var glyphs = {
    arrow: '<path d="M12 19V5M6 11l6-6 6 6"/>',
    ball: '<circle cx="12" cy="12" r="8"/><path d="m12 8 4 3-1.5 4.5h-5L8 11zM12 8V4m4 7 3.7-1m-5.2 5.5 2.5 3m-7.5-3-2.5 3M8 11 4.3 10"/>',
    plane: '<path d="M3 11L21 4l-6 17-3.5-7zM11.5 14L21 4"/>',
    bolt: '<path d="m13 3-8 11h6l-1 7 9-11h-6z"/>',
    drop: '<path d="M12 3.2c3.4 4.3 6 7.6 6 10.8a6 6 0 0 1-12 0c0-3.2 2.6-6.5 6-10.8z"/><path d="M9.2 14.6a2.9 2.9 0 0 0 2.6 2.7"/>',
    flag: '<path d="M5 21V4M5 4h14v10H5"/><path fill="currentColor" stroke="none" d="M5 4h3.5v3.33H5zM12 4h3.5v3.33H12zM8.5 7.33H12v3.34H8.5zM15.5 7.33H19v3.34h-3.5zM5 10.67h3.5V14H5zM12 10.67h3.5V14H12z"/>',
    term: '<path d="M5 7l5 5-5 5M12.5 17.5H19"/>',
    spark: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.7 1.8 1.8.7-1.8.7L19 21l-.7-1.8-1.8-.7 1.8-.7z"/>'
  };
  var FOOTBALL = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><defs><clipPath id="c"><circle cx="12" cy="12" r="9.4"/></clipPath></defs><circle cx="12" cy="12" r="9.4" fill="#fff"/><g clip-path="url(#c)"><path fill="#16202a" d="M12 8.7L15.14 10.98L13.94 14.67L10.06 14.67L8.86 10.98zM12 5.4L8.77 3.05L10 -0.75L14 -0.75L15.23 3.05zM18.28 9.96L19.51 6.16L23.51 6.16L24.74 9.96L21.51 12.31zM15.88 17.34L19.88 17.34L21.11 21.14L17.88 23.49L14.64 21.14zM8.12 17.34L9.36 21.14L6.12 23.49L2.89 21.14L4.12 17.34zM5.72 9.96L2.49 12.31L-0.74 9.96L0.49 6.16L4.49 6.16z"/><path fill="none" stroke="#16202a" d="M12 8.7L12 5.4M15.14 10.98L18.28 9.96M13.94 14.67L15.88 17.34M10.06 14.67L8.12 17.34M8.86 10.98L5.72 9.96"/></g><circle cx="12" cy="12" r="9.4" fill="none" stroke="#16202a" stroke-width="1.1"/></svg>';
  var sendLabel = /^(?:(?:composer[-_])?(?:send|submit)(?:[-_]button)?|send message|发送(?:消息)?)$/i;
  var stopLabel = /^(?:(?:composer[-_])?stop(?:[-_]button)?|stop (?:generating|response|generation)|停止(?:生成|响应)?)$/i;
  var anchors = '[data-local-conversation-user-anchor], [data-message-author-role="user"]';
  var labels = ["data-testid", "aria-label", "title"];
  var matchesLabel = (button, pattern) => labels.some((attribute) => pattern.test(button.getAttribute(attribute) ?? ""));
  var sendButtonStyles = `
  [data-minecodex-send-button]:not(:disabled,[aria-disabled="true"]) { background: var(--minecodex-send-fill) !important; border-radius:var(--minecodex-curve,50%) !important;box-shadow: inset 0 1px 0 #ffffff40,inset 0 -1px 1px #0002; }
  [data-minecodex-send-glyph] { background: center / contain no-repeat var(--minecodex-send-image); }
  [data-minecodex-send-glyph] > * { visibility: hidden; }
`;
  function imageForButton(doc, props, color2, resolveBitmap) {
    if (import_send_marks2.default.get(props.icon)) return 'url("data:image/svg+xml,' + encodeURIComponent(import_send_marks2.default.svg(props.icon, color2)) + '")';
    const bitmap = props.icon === "image" && resolveBitmap?.(props.asset);
    if (bitmap) {
      try {
        const thumb = doc.createElement("canvas");
        const scale = 64 / Math.max(bitmap.width, bitmap.height);
        thumb.width = Math.max(1, Math.round(bitmap.width * scale));
        thumb.height = Math.max(1, Math.round(bitmap.height * scale));
        thumb.getContext("2d").drawImage(bitmap, 0, 0, thumb.width, thumb.height);
        return `url("${thumb.toDataURL("image/png")}")`;
      } catch {
      }
    }
    if (props.icon === "ball") return `url("data:image/svg+xml,${encodeURIComponent(FOOTBALL)}")`;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="${props.icon === "ball" ? "#f5faff" : "none"}" stroke="${color2}" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round">${Object.hasOwn(glyphs, props.icon) ? glyphs[props.icon] : glyphs.arrow}</svg>`;
    return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
  }
  function createSendButtonEffect(doc, props, work, resolveBitmap) {
    const view = doc.defaultView;
    const color2 = (value, fallback) => {
      const v = typeof value === "string" && value.startsWith("@") ? value === "@accent" ? work.theme.accent : work.palette?.find((item) => item.id === value.slice(1))?.v : value;
      return typeof v === "string" && /^#[0-9a-f]{3,8}$/i.test(v) ? v : fallback;
    };
    const glyph = imageForButton(doc, props, color2(props.color, "#ffffff"), resolveBitmap);
    const fill = color2(props.color2, "#3564dc");
    const spinning = props.icon === "ball";
    let button, icon, pending, effect;
    const motion = view.matchMedia("(prefers-reduced-motion: reduce)");
    const clearEffect = () => {
      if (!effect) return;
      for (const animation of effect.getAnimations({ subtree: true })) animation.cancel();
      effect.remove();
      effect = void 0;
    };
    function playFeedback(rect) {
      const mode = props.feedback;
      if (mode === "none" || doc.hidden || motion.matches) return;
      clearEffect();
      const size = Math.min(rect.width, rect.height);
      if (size <= 0) return;
      const node = doc.createElement("span");
      node.setAttribute("aria-hidden", "true");
      node.setAttribute("data-minecodex-send-feedback", mode);
      if (spinning && (mode === "flight" || mode === "kick")) node.setAttribute("data-minecodex-ball-flight", "");
      Object.assign(node.style, {
        position: "fixed",
        pointerEvents: "none",
        zIndex: "2147483646",
        left: rect.left + "px",
        top: rect.top + "px",
        width: size + "px",
        height: size + "px"
      });
      doc.body.append(node);
      effect = node;
      const animations = [];
      function animate(style2, frames, duration, delay = 0, easing2 = "cubic-bezier(.2,.66,.25,1)") {
        const part = doc.createElement("span");
        Object.assign(part.style, { position: "absolute", inset: "0", pointerEvents: "none", ...style2 });
        node.append(part);
        const animation = part.animate(frames, { duration, delay, easing: easing2, fill: "both" });
        animations.push(animation.finished);
      }
      const image = { background: "center / contain no-repeat " + glyph };
      const ring = (delay) => animate({ border: "1.5px solid " + fill, borderRadius: "50%" }, [
        { transform: "scale(.85)", opacity: 0.9 },
        { transform: "scale(3.4)", opacity: 0 }
      ], 720, delay);
      if (mode === "flight" || mode === "kick") {
        const kick = mode === "kick";
        const dx = -Math.min(340, size * 11, rect.left);
        const dy = -Math.min(240, size * 8, rect.top);
        const frames = Array.from({ length: 15 }, (_, i) => {
          const p = i / 14, t = 1 - (1 - p) ** 1.7;
          return {
            transform: `translate(${dx * t}px,${dy * (2 * t - t * t)}px) rotate(${(kick ? -900 : -24) * t}deg) scale(${1 - (kick ? 0.55 : 0.45) * t})`,
            opacity: Math.min(1, (1 - p) / 0.18),
            offset: p
          };
        });
        if (kick) {
          ring(0);
          [0.45, 0.26, 0.13].forEach((alpha, i) => animate(
            { ...image, filter: "blur(1px)" },
            frames.map((f) => ({ ...f, opacity: f.opacity * alpha })),
            640,
            90 + (i + 1) * 40,
            "linear"
          ));
        }
        animate(image, frames, kick ? 640 : 620, kick ? 90 : 0, "linear");
      } else if (mode === "ripple") {
        [0, 140, 280].forEach(ring);
        animate(image, [
          { transform: "none" },
          { transform: "translateY(-80%) scale(.7)", offset: 0.5 },
          { transform: "translateY(-30%) scale(.4)", opacity: 0 }
        ], 420);
      } else if (mode === "sparks") {
        ring(0);
        for (let i = 0; i < 12; i++) {
          const x = (Math.random() - 0.5) * size * 2.6, y = -size * (1.3 + Math.random() * 1.8);
          animate(
            { inset: "45%", borderRadius: "50%", background: i % 3 ? fill : "#fff6d6", boxShadow: "0 0 6px " + fill },
            [{ transform: "none", opacity: 1 }, { transform: `translate(${x}px,${y}px)`, opacity: 0 }],
            700 + Math.random() * 300,
            Math.random() * 90
          );
        }
      } else if (mode === "glitch") {
        for (const dir of [-1, 1]) {
          animate({ background: dir < 0 ? "#ff3b6b" : "#3cf0ff", webkitMask: "center / contain no-repeat " + glyph }, [
            { transform: `translateX(${dir * 3}px)`, opacity: 0.9 },
            { transform: `translateX(${dir * -4}px) skewX(${dir * 14}deg)`, opacity: 0.8 },
            { transform: `translate(${dir * 5}px,-2px)`, opacity: 0.6 },
            { transform: `translateX(${dir * 2}px)`, opacity: 0 }
          ], 340, 0, "steps(4)");
        }
      } else {
        animate(image, [
          { transform: "scale(.9)", opacity: 1 },
          { transform: "translateY(-55%) scale(1.22)", opacity: 1, offset: 0.48 },
          { transform: "translateY(-74%) scale(1)", opacity: 0 }
        ], 320);
      }
      Promise.allSettled(animations).then(() => {
        node.remove();
        if (effect === node) effect = void 0;
      });
    }
    function observeClick(event) {
      if (props.feedback === "none" || !icon || !button || !event.isTrusted || !button.contains(event.target) || event.button !== 0 || button.matches(':disabled,[aria-disabled="true"]')) return;
      pending = { rect: icon.getBoundingClientRect(), count: lastCount, stop: lastStop, until: view.performance.now() + 1600 };
    }
    let lastCount = 0, lastStop = false;
    function restoreIcon() {
      icon?.removeAttribute("data-minecodex-send-glyph");
      icon?.removeAttribute("data-minecodex-ball-icon");
      icon?.style.removeProperty("--minecodex-send-image");
      button?.removeAttribute("data-minecodex-send-button");
      button?.style.removeProperty("--minecodex-send-fill");
      button?.style.removeProperty("--minecodex-curve");
    }
    function refresh(shell, chat, composerSelector, visible) {
      const wrappers = [...shell.querySelectorAll(composerSelector)].filter(visible);
      const controls = new Set(wrappers.flatMap((wrapper) => [...wrapper.querySelectorAll('button,[role="button"]')].filter(visible)));
      const candidates = [...controls].filter((control) => matchesLabel(control, sendLabel) && !matchesLabel(control, stopLabel));
      const next = candidates.length === 1 ? candidates[0] : void 0;
      const nativeGlyphs = next?.querySelectorAll("svg");
      const nextIcon = nativeGlyphs?.length === 1 ? nativeGlyphs[0] : void 0;
      if (icon !== nextIcon || button !== next) {
        restoreIcon();
        if (nextIcon) {
          nextIcon.setAttribute("data-minecodex-send-glyph", props.icon);
          if (spinning) nextIcon.setAttribute("data-minecodex-ball-icon", "");
          nextIcon.style.setProperty("--minecodex-send-image", glyph);
          next.setAttribute("data-minecodex-send-button", "");
          next.style.setProperty("--minecodex-send-fill", fill);
          next.style.setProperty("--minecodex-curve", (import_send_marks2.default.get(props.icon)?.radius ?? 50) + "%");
        }
        icon = nextIcon;
      }
      button = next;
      lastCount = chat ? [...chat.querySelectorAll(anchors)].filter(visible).length : 0;
      lastStop = [...controls].some((control) => matchesLabel(control, stopLabel) && !control.matches(':disabled,[aria-disabled="true"]'));
      if (pending) {
        if (view.performance.now() > pending.until) pending = void 0;
        else if (lastCount > pending.count || lastStop && !pending.stop) {
          const { rect } = pending;
          pending = void 0;
          playFeedback(rect);
        }
      }
    }
    const cancelReducedMotion = () => {
      if (motion.matches || doc.hidden) {
        pending = void 0;
        clearEffect();
      }
    };
    doc.addEventListener("visibilitychange", cancelReducedMotion);
    doc.addEventListener("click", observeClick, { capture: true, passive: true });
    motion.addEventListener("change", cancelReducedMotion);
    function reset() {
      restoreIcon();
      button = icon = pending = void 0;
      lastCount = 0;
      lastStop = false;
      clearEffect();
    }
    return { refresh, reset, dispose() {
      reset();
      doc.removeEventListener("click", observeClick, true);
      motion.removeEventListener("change", cancelReducedMotion);
      doc.removeEventListener("visibilitychange", cancelReducedMotion);
    } };
  }

  // prototypes/minecodex-host/live-buddy.js
  (function(root) {
    "use strict";
    const TAU2 = Math.PI * 2;
    const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
    const smooth = (x) => {
      x = clamp(x, 0, 1);
      return x * x * (3 - 2 * x);
    };
    const easeOut = (x) => 1 - Math.pow(1 - clamp(x, 0, 1), 3);
    const bump = (x) => Math.sin(Math.PI * clamp(x, 0, 1));
    function cleanBorder(source) {
      const w = source.width, h = source.height;
      const c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      const x = c.getContext("2d", { willReadFrequently: true });
      x.drawImage(source, 0, 0);
      let data;
      try {
        data = x.getImageData(0, 0, w, h);
      } catch {
        return c;
      }
      const d = data.data, n = w * h, band = Math.max(3, Math.round(Math.min(w, h) * 0.045));
      const dist = new Int16Array(n).fill(-1), queue = new Int32Array(n);
      let head = 0, tail = 0;
      const light = (i) => {
        const r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b);
        return mx > 196 && mx - mn < 46;
      };
      for (let i = 0; i < n; i++) if (d[i * 4 + 3] < 24) {
        dist[i] = 0;
        queue[tail++] = i;
      }
      let removed = 0;
      while (head < tail) {
        const i = queue[head++], px = i % w, py = i / w | 0, nd = dist[i] + 1;
        if (nd > band) continue;
        for (const j of [px > 0 ? i - 1 : -1, px < w - 1 ? i + 1 : -1, py > 0 ? i - w : -1, py < h - 1 ? i + w : -1]) {
          if (j < 0 || dist[j] >= 0) continue;
          if (d[j * 4 + 3] >= 24 && light(j)) {
            dist[j] = nd;
            d[j * 4 + 3] = 0;
            removed++;
            queue[tail++] = j;
          }
        }
      }
      if (removed) {
        const a = new Uint8ClampedArray(n);
        for (let i = 0; i < n; i++) a[i] = d[i * 4 + 3];
        for (let i = 0; i < n; i++) {
          if (!a[i]) continue;
          const px = i % w, py = i / w | 0;
          let open = 0;
          if (px > 0 && !a[i - 1]) open++;
          if (px < w - 1 && !a[i + 1]) open++;
          if (py > 0 && !a[i - w]) open++;
          if (py < h - 1 && !a[i + w]) open++;
          if (open) d[i * 4 + 3] = Math.round(a[i] * (open > 1 ? 0.45 : 0.7));
        }
        x.putImageData(data, 0, 0);
      }
      return c;
    }
    function cellBounds(img, cols, rows) {
      const w = img.width, h = img.height, cw = w / cols, ch = h / rows;
      const x = img.getContext("2d", { willReadFrequently: true });
      let d;
      try {
        d = x.getImageData(0, 0, w, h).data;
      } catch {
        return null;
      }
      const out = [];
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        let x0 = cw, y0 = ch, x1 = 0, y1 = 0;
        const ox = Math.floor(c * cw), oy = Math.floor(r * ch);
        for (let yy = 0; yy < ch; yy += 2) for (let xx = 0; xx < cw; xx += 2) {
          if (d[((oy + yy) * w + ox + xx) * 4 + 3] > 40) {
            if (xx < x0) x0 = xx;
            if (xx > x1) x1 = xx;
            if (yy < y0) y0 = yy;
            if (yy > y1) y1 = yy;
          }
        }
        out.push(x1 > x0 ? { x: ox + x0, y: oy + y0, w: x1 - x0 + 2, h: y1 - y0 + 2 } : { x: ox, y: oy, w: cw, h: ch });
      }
      return out;
    }
    function tri(x, img, s0, s1, s2, d0, d1, d2) {
      const den = (s1[0] - s0[0]) * (s2[1] - s0[1]) - (s2[0] - s0[0]) * (s1[1] - s0[1]);
      if (!den) return;
      const a = ((d1[0] - d0[0]) * (s2[1] - s0[1]) - (d2[0] - d0[0]) * (s1[1] - s0[1])) / den;
      const b = ((d1[1] - d0[1]) * (s2[1] - s0[1]) - (d2[1] - d0[1]) * (s1[1] - s0[1])) / den;
      const c = ((d2[0] - d0[0]) * (s1[0] - s0[0]) - (d1[0] - d0[0]) * (s2[0] - s0[0])) / den;
      const dd = ((d2[1] - d0[1]) * (s1[0] - s0[0]) - (d1[1] - d0[1]) * (s2[0] - s0[0])) / den;
      const e = d0[0] - a * s0[0] - c * s0[1], f = d0[1] - b * s0[0] - dd * s0[1];
      const cx = (d0[0] + d1[0] + d2[0]) / 3, cy = (d0[1] + d1[1] + d2[1]) / 3, g = (p) => [p[0] + Math.sign(p[0] - cx) * 0.6, p[1] + Math.sign(p[1] - cy) * 0.6];
      const [p0, p1, p2] = [g(d0), g(d1), g(d2)];
      x.save();
      x.beginPath();
      x.moveTo(p0[0], p0[1]);
      x.lineTo(p1[0], p1[1]);
      x.lineTo(p2[0], p2[1]);
      x.closePath();
      x.clip();
      x.setTransform(x._dpr * a, x._dpr * b, x._dpr * c, x._dpr * dd, x._dpr * e, x._dpr * f);
      x.drawImage(img, 0, 0);
      x.restore();
    }
    const GX = 6, GY = 10;
    const LIVE = /* @__PURE__ */ new Set();
    let listening = false, cursorSet = false;
    function setCursor(c) {
      document.documentElement.style.cursor = c;
      cursorSet = !!c;
    }
    function listen() {
      if (listening) return;
      listening = true;
      const find = (e) => {
        for (const b of LIVE) {
          if (!b.c.isConnected && !b.carry) {
            LIVE.delete(b);
            continue;
          }
          if (b.hit(e.clientX, e.clientY)) return b;
        }
        return null;
      };
      addEventListener("pointerdown", (e) => {
        if (e.button !== 0) return;
        const b = find(e);
        if (b) b.down(e);
      }, true);
      addEventListener("pointermove", (e) => {
        if ([...LIVE].some((b) => b.press)) return;
        const over = find(e);
        if (over) setCursor("grab");
        else if (cursorSet) setCursor("");
        for (const b of LIVE) b.sense(e, over === b);
      }, { capture: true, passive: true });
    }
    const IDLE_ACTIONS = [["walk", 3], ["hop", 2], ["look", 2], ["stretch", 1], ["tilt", 1], ["wiggle", 1], ["turn", 1]];
    const pickIdle = () => {
      let r = Math.random() * IDLE_ACTIONS.reduce((n, [, w]) => n + w, 0);
      for (const [k, w] of IDLE_ACTIONS) {
        if ((r -= w) < 0) return k;
      }
      return "hop";
    };
    class Buddy {
      constructor(canvas, url, opt = {}) {
        this.c = canvas;
        this.x = canvas.getContext("2d");
        this.opt = { cols: 1, rows: 1, frames: 1, fps: 8, rowIdle: 0, rowThinking: 0, rowDone: 0, rowError: 0, accent: "#9ddff1", clean: true, ...opt };
        this.ready = false;
        this.t = 0;
        this.last = 0;
        this.state = "idle";
        this.stateAt = 0;
        this.lean = 0;
        this.leanV = 0;
        this.look = 0;
        this.lookV = 0;
        this.action = null;
        this.nextAction = 2 + Math.random() * 3;
        this.idleFor = 0;
        this.asleep = false;
        this.press = null;
        this.carry = null;
        this.layout = null;
        this.home = null;
        this.eyes = (() => {
          const m = /^([^;]+);([^;]+);(#[0-9a-f]{6})(?:;([^;]+))?$/i.exec(this.opt.eyes || "");
          if (!m) return null;
          const one2 = (t) => {
            const [cx, cy, rx, ry] = t.split(",").map(Number);
            return { cx, cy, rx, ry };
          };
          const mouth = m[4] ? (([cx, cy, w]) => ({ cx, cy, w }))(m[4].split(",").map(Number)) : null;
          return { list: [one2(m[1]), one2(m[2])], skin: m[3], mouth };
        })();
        this.wx = 0;
        this.rubbed = 0;
        this.rubAt = 0;
        this.near = false;
        this.noticedAt = -99;
        this.fx = [];
        this.pointer = null;
        const prepare = (img2) => {
          this.src = this.opt.clean ? cleanBorder(img2) : img2;
          if (!this.src.getContext) {
            const c = document.createElement("canvas");
            c.width = img2.width;
            c.height = img2.height;
            c.getContext("2d").drawImage(img2, 0, 0);
            this.src = c;
          }
          this.bounds = cellBounds(this.src, this.opt.cols, this.opt.rows);
          this.ready = true;
        };
        canvas.style.pointerEvents = "none";
        this.on = false;
        if (opt.managed) {
          prepare(url);
          return;
        }
        const img = new Image();
        img.decoding = "async";
        img.onload = () => prepare(img);
        img.src = url;
        LIVE.add(this);
        listen();
      }
      // Rubbing the head pets the companion; a pointer arriving from afar gets noticed.
      sense(e, over) {
        if (!this.on || !this.layout || this.carry || !this.ready) return;
        const r = this.c.getBoundingClientRect(), L = this.layout;
        const dx = e.clientX - (r.left + L.cx), dy = e.clientY - (r.top + L.foot - L.fh * 0.5), d = Math.hypot(dx, dy);
        const near = d < Math.max(L.fw, L.fh) * 1.3;
        if (near && !this.near && this.t - this.noticedAt > 10 && this.state === "idle" && !this.asleep && !this.action) {
          this.noticedAt = this.t;
          this.action = { kind: "hop", at: this.t, dur: 0.5 };
          this.emote("!");
        }
        this.near = near;
        const head = over && e.clientY - r.top < L.foot - L.fh * 0.55;
        if (!head) return;
        if (this.t - this.rubAt > 1.2) this.rubbed = 0;
        this.rubbed += Math.abs(e.movementX || 0) + Math.abs(e.movementY || 0);
        this.rubAt = this.t;
        if (this.rubbed > 180 && this.action?.kind !== "pat") {
          this.rubbed = 0;
          if (this.asleep) this.wake();
          this.action = { kind: "pat", at: this.t, dur: 1.2 };
          this.emote("\u266A");
          for (let i = 0; i < 3; i++) this.fx.push({ kind: "heart", at: this.t + i * 0.18, x: (Math.random() - 0.5) * 0.5 });
        }
      }
      // Paints over each eye with the skin colour and draws the lid line, following the warped figure.
      closeEyes(x, pts, cell, flip, fh) {
        const at = (u, v) => {
          if (flip) u = 1 - u;
          const fx = clamp(u, 0, 1) * GX, fy = clamp(v, 0, 1) * GY, i = Math.min(GX - 1, Math.floor(fx)), j = Math.min(GY - 1, Math.floor(fy)), a = fx - i, b = fy - j;
          const p00 = pts[j * (GX + 1) + i], p10 = pts[j * (GX + 1) + i + 1], p01 = pts[(j + 1) * (GX + 1) + i], p11 = pts[(j + 1) * (GX + 1) + i + 1];
          return [(p00[0] * (1 - a) + p10[0] * a) * (1 - b) + (p01[0] * (1 - a) + p11[0] * a) * b, (p00[1] * (1 - a) + p10[1] * a) * (1 - b) + (p01[1] * (1 - a) + p11[1] * a) * b];
        };
        const SW = this.src.width, SH = this.src.height, lw = Math.max(1.6, fh * 0.016);
        x.save();
        x.lineCap = "round";
        x.lineJoin = "round";
        for (const e of this.eyes.list) {
          const u = (e.cx * SW - cell.x) / cell.w, v = (e.cy * SH - cell.y) / cell.h;
          const c = at(u, v), px = at(u + e.rx * SW / cell.w, v), py = at(u, v + e.ry * SH / cell.h);
          const ax = [px[0] - c[0], px[1] - c[1]], ay = [py[0] - c[0], py[1] - c[1]];
          const map = (a, b) => [c[0] + ax[0] * a + ay[0] * b, c[1] + ax[1] * a + ay[1] * b];
          x.fillStyle = this.eyes.skin;
          x.shadowColor = this.eyes.skin;
          x.shadowBlur = lw * 1.2;
          x.beginPath();
          for (let k = 0; k <= 28; k++) {
            const t = k / 28 * TAU2, q = map(Math.cos(t) * 1.2, 0.14 + Math.sin(t) * 1.36);
            k ? x.lineTo(q[0], q[1]) : x.moveTo(q[0], q[1]);
          }
          x.fill();
          x.shadowBlur = 0;
          x.strokeStyle = "#231c1c";
          x.lineWidth = lw;
          x.beginPath();
          const [l, m, r] = this.mood === "sleep" ? [map(-0.85, 0.05), map(0, 0.62), map(0.85, 0.05)] : [map(-0.8, 0.3), map(0, -0.5), map(0.8, 0.3)];
          x.moveTo(l[0], l[1]);
          x.quadraticCurveTo(m[0], m[1], r[0], r[1]);
          x.stroke();
        }
        const M = this.eyes.mouth;
        if (M && this.mood === "happy") {
          const u = (M.cx * SW - cell.x) / cell.w, v = (M.cy * SH - cell.y) / cell.h, len = M.w * SW;
          const c = at(u, v), px = at(u + len / cell.w, v), py = at(u, v + len / cell.h);
          const ax = [px[0] - c[0], px[1] - c[1]], ay = [py[0] - c[0], py[1] - c[1]];
          const map = (a, b) => [c[0] + ax[0] * a + ay[0] * b, c[1] + ax[1] * a + ay[1] * b];
          const ring = (rx, ry, oy) => {
            x.beginPath();
            for (let k = 0; k <= 24; k++) {
              const t = k / 24 * TAU2, q = map(Math.cos(t) * rx, oy + Math.sin(t) * ry);
              k ? x.lineTo(q[0], q[1]) : x.moveTo(q[0], q[1]);
            }
          };
          x.fillStyle = this.eyes.skin;
          x.shadowColor = this.eyes.skin;
          x.shadowBlur = lw * 1.2;
          ring(1.2, 0.55, 0.05);
          x.fill();
          x.shadowBlur = 0;
          const lip = () => {
            const a = map(-1, -0.12), b = map(1, -0.12), t = map(0, 0.12), d1 = map(-0.95, 1.25), d2 = map(0.95, 1.25);
            x.beginPath();
            x.moveTo(a[0], a[1]);
            x.quadraticCurveTo(t[0], t[1], b[0], b[1]);
            x.bezierCurveTo(d2[0], d2[1], d1[0], d1[1], a[0], a[1]);
            x.closePath();
          };
          lip();
          x.fillStyle = "#7c2a33";
          x.fill();
          x.save();
          lip();
          x.clip();
          ring(0.62, 0.34, 0.78);
          x.fillStyle = "#ef7f86";
          x.fill();
          x.restore();
          lip();
          x.strokeStyle = "#3a1a1c";
          x.lineWidth = lw * 0.85;
          x.stroke();
        }
        x.restore();
      }
      emote(text2) {
        this.fx.push({ kind: "emote", at: this.t, text: text2 });
      }
      // True when (x, y) in window pixels is on an opaque part of the figure as it stands.
      hit(x, y) {
        if (!this.on || !this.ready || !this.layout || this.carry || !this.c.isConnected) return false;
        const r = this.c.getBoundingClientRect(), L = this.layout, lx = x - r.left, ly = y - r.top;
        if (!r.width || !r.height || lx < 0 || ly < 0 || lx >= r.width || ly >= r.height) return false;
        let u = (lx - (L.cx - L.fw / 2)) / L.fw, v = (ly - (L.foot - L.fh)) / L.fh;
        if (L.pose) {
          const { a, b, c, d, ox, oy } = L.pose, det = a * d - b * c;
          if (Math.abs(det) < 0.01) return false;
          const dx = lx * this.c.clientWidth / r.width - ox, dy = ly * this.c.clientHeight / r.height - oy;
          u = (dx * d - dy * c) / det;
          v = (a * dy - b * dx) / det;
        }
        if (u < 0 || u > 1 || v < 0 || v > 1) return false;
        try {
          const c = L.cell, px = Math.floor(c.x + u * c.w), py = Math.floor(c.y + v * c.h);
          return this.src.getContext("2d", { willReadFrequently: true }).getImageData(px, py, 1, 1).data[3] > 40;
        } catch {
          return true;
        }
      }
      setState(s) {
        if (s === this.state) return;
        this.state = s;
        this.stateAt = this.t;
        this.action = null;
        if (this.asleep) this.wake();
        if (s === "done") {
          this.burst(16);
          this.emote("\u266A");
        }
      }
      wake() {
        this.asleep = false;
        this.idleFor = 0;
        this.action = { kind: "startle", at: this.t, dur: 0.55 };
        this.emote("!");
      }
      point(px, py) {
        if (this.pointer && Math.hypot(px - this.pointer[0], py - this.pointer[1]) > 2) {
          this.idleFor = 0;
          if (this.asleep) this.wake();
        }
        this.pointer = [px, py];
      }
      interactive(on) {
        this.on = on;
      }
      poke() {
        this.idleFor = 0;
        if (this.asleep) this.wake();
        this.action = { kind: "poke", at: this.t, dur: 0.7 };
        this.fx.push({ kind: "heart", at: this.t, x: (Math.random() - 0.5) * 0.3 });
      }
      // A press without moving is a poke. Moving picks the companion up by the back of its collar: the canvas moves to a
      // window-wide layer so it can be carried anywhere, the body swings under the collar and the legs kick. Letting go
      // drops it a short way; where it lands becomes its new place (opt.onMove receives the move in pixels).
      down(e) {
        if (!this.on || this.carry || !this.layout) return;
        e.preventDefault();
        e.stopPropagation();
        this.press = { x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY };
        setCursor("grabbing");
        const move = (ev) => {
          const p = this.press;
          if (!p) return;
          p.x = ev.clientX;
          p.y = ev.clientY;
          if (!this.carry && Math.hypot(p.x - p.x0, p.y - p.y0) > 5) this.pickUp();
        };
        const up = () => {
          removeEventListener("pointermove", move, true);
          removeEventListener("pointerup", up, true);
          removeEventListener("pointercancel", up, true);
          setCursor("");
          const eat = (ev) => {
            ev.stopPropagation();
            ev.preventDefault();
          };
          addEventListener("click", eat, true);
          setTimeout(() => removeEventListener("click", eat, true), 0);
          const carried = this.carry;
          this.press = null;
          if (carried) {
            carried.phase = "falling";
            carried.vy = Math.min(carried.vy * 0.55, 0);
            carried.vx = clamp(carried.vx * 0.7, -900, 900);
          } else this.poke();
          this.idleFor = 0;
          if (this.asleep) this.wake();
        };
        addEventListener("pointermove", move, true);
        addEventListener("pointerup", up, true);
        addEventListener("pointercancel", up, true);
      }
      pickUp() {
        const r = this.c.getBoundingClientRect(), L = this.layout, collar = this.opt.collar ?? 0.5;
        const region = this.c.closest(".R")?.getBoundingClientRect() ?? r;
        const px = r.left + L.cx, py = r.top + L.foot - (1 - collar) * L.fh;
        this.carry = {
          phase: "held",
          px,
          py,
          vx: 0,
          vy: 0,
          ang: 0,
          angV: 0,
          collar,
          fw: L.fw,
          fh: L.fh,
          held: 0,
          origin: { x: r.left + L.cx - this.wx, y: r.top + L.foot },
          region: { w: region.width, h: region.height }
        };
        this.action = null;
        this.asleep = false;
        this.restoreStyle = this.c.style.cssText;
        document.body.append(this.c);
        Object.assign(this.c.style, { position: "fixed", left: "0", top: "0", width: "100vw", height: "100vh", zIndex: "2147483000", pointerEvents: "none", cursor: "grabbing" });
      }
      land() {
        const k = this.carry;
        this.carry = null;
        const feetX = k.px, feetY = k.ground;
        this.c.style.cssText = this.restoreStyle || "";
        if (this.home?.isConnected) this.home.append(this.c);
        this.wx = 0;
        this.action = { kind: "poke", at: this.t, dur: 0.45 };
        for (let i = 0; i < 7; i++) this.fx.push({ kind: "dust", at: this.t, dir: i < 3.5 ? -1 : 1, v: 0.5 + Math.random() * 0.6, s: 0.6 + Math.random() * 0.6 });
        this.opt.onMove?.(feetX - k.origin.x, feetY - k.origin.y, k.region);
      }
      burst(n) {
        for (let i = 0; i < n; i++) this.fx.push({ kind: "spark", at: this.t, a: Math.random() * TAU2, v: 0.5 + Math.random() * 0.7, s: 0.6 + Math.random() * 0.8 });
      }
      // One step of the behaviour loop and one frame of drawing.
      tick(now, opts = {}) {
        if (!this.ready) return;
        const reduced = !!opts.reduced;
        const dt = this.last ? clamp((now - this.last) / 1e3, 0, 0.05) : 0;
        this.last = now;
        if (!reduced) this.t += dt;
        if (opts.state) this.setState(opts.state);
        const t = this.t, st = this.state, since = t - this.stateAt;
        this.idleFor += dt;
        if (!reduced && st === "idle" && !this.asleep && this.idleFor > 28 && !this.carry) {
          this.asleep = true;
          this.action = null;
        }
        const r = this.c.getBoundingClientRect();
        let target = 0, lookTarget = 0;
        if (this.pointer && r.width) {
          const cx = r.left + r.width / 2, cy = r.top + r.height * 0.55;
          const dx = (this.pointer[0] - cx) / Math.max(200, r.width * 3), dy = (this.pointer[1] - cy) / 600;
          target = clamp(dx, -1, 1) * 0.07;
          lookTarget = clamp(dx * 1.6, -1, 1);
        }
        if (this.asleep || st === "error") {
          target = 0;
          lookTarget = 0;
        }
        const spring = (v, vel, goal, k2 = 38, damp = 9) => {
          const a = (goal - v) * k2 - vel * damp;
          vel += a * dt;
          return [v + vel * dt, vel];
        };
        [this.lean, this.leanV] = spring(this.lean, this.leanV, target);
        [this.look, this.lookV] = spring(this.look, this.lookV, lookTarget, 30, 8);
        const P = { sx: 1, sy: 1, jump: 0, shake: 0, tilt: 0, head: this.look * 0.06, bend: this.lean, turn: 1, droop: 0, rot: 0 };
        const breathRate = this.asleep ? 0.45 : st === "thinking" ? 0.9 : 0.32;
        const breath = Math.sin(t * TAU2 * breathRate);
        P.sy += 0.018 * breath * (this.asleep ? 1.6 : 1);
        P.sx -= 8e-3 * breath;
        if (st === "idle" && !this.asleep && !this.carry && !this.action && t > this.nextAction) {
          const kind = pickIdle();
          const reach = (this.layout?.fw ?? 80) * 0.55, dir = Math.abs(this.wx) > reach * 0.4 ? -Math.sign(this.wx) : Math.random() < 0.5 ? -1 : 1;
          this.action = {
            kind,
            at: t,
            dur: { walk: 1.6, hop: 0.55, look: 1.8, stretch: 1.1, tilt: 1.4, wiggle: 0.9, turn: 1.1 }[kind],
            dir,
            from: this.wx,
            to: clamp(this.wx + dir * reach * (0.5 + Math.random() * 0.5), -reach * 1.2, reach * 1.2)
          };
        }
        const A = this.action;
        if (A) {
          const p = (t - A.at) / A.dur;
          if (p >= 1) {
            this.action = null;
            this.nextAction = t + 2.5 + Math.random() * 4.5;
          } else switch (A.kind) {
            case "hop":
            case "startle": {
              const pre = 0.22, h = A.kind === "startle" ? 0.16 : 0.11;
              if (p < pre) {
                const q = p / pre;
                P.sy *= 1 - 0.1 * bump(q);
                P.sx *= 1 + 0.07 * bump(q);
              } else {
                const q = (p - pre) / (1 - pre);
                P.jump += h * bump(q);
                P.sy *= 1 + 0.06 * bump(q * 2);
                P.sx *= 1 - 0.04 * bump(q * 2);
                if (q > 0.85) {
                  const l = (q - 0.85) / 0.15;
                  P.sy *= 1 - 0.06 * bump(l);
                  P.sx *= 1 + 0.05 * bump(l);
                }
              }
              break;
            }
            case "look":
              P.head += A.dir * 0.09 * Math.sin(p * TAU2) * smooth(p * 4) * smooth((1 - p) * 4);
              P.bend += A.dir * 0.025 * Math.sin(p * TAU2);
              break;
            case "stretch":
              P.sy *= 1 + 0.07 * bump(p * 1.4) - 0.05 * bump((p - 0.65) * 3);
              P.sx *= 1 - 0.035 * bump(p * 1.4);
              break;
            case "tilt":
              P.tilt += A.dir * 0.16 * bump(p);
              break;
            case "wiggle":
              P.bend += 0.05 * Math.sin(p * TAU2 * 2) * bump(p);
              break;
            case "walk": {
              const steps = 4, q = p * steps % 1;
              this.wx = A.from + (A.to - A.from) * smooth(p);
              P.jump += 0.035 * bump(q);
              P.sy *= 1 - 0.04 * bump((q - 0.8) * 5);
              P.bend += A.dir * 0.06 * bump(p);
              break;
            }
            case "pat": {
              P.sy *= 1 - 0.05 * bump(p * 3 % 1);
              P.sx *= 1 + 0.03 * bump(p * 3 % 1);
              P.tilt += 0.1 * Math.sin(p * TAU2 * 1.5) * bump(p);
              break;
            }
            case "turn":
              P.turn = 1 - 2 * smooth(clamp((p - 0.15) / 0.2, 0, 1)) * (1 - smooth(clamp((p - 0.65) / 0.2, 0, 1)));
              break;
            case "poke": {
              const q = p;
              P.sy *= 1 - 0.14 * bump(q * 3);
              P.sx *= 1 + 0.1 * bump(q * 3);
              if (q > 0.3) P.jump += 0.09 * bump((q - 0.3) / 0.7);
              P.tilt += 0.08 * Math.sin(q * TAU2 * 2) * (1 - q);
              break;
            }
          }
        }
        if (st === "thinking") {
          const beat = t * 1.1 % 1;
          P.jump += 0.035 * bump(beat * 1.6);
          P.sy *= 1 - 0.03 * bump((beat - 0.55) * 4);
          P.tilt += 0.07 * Math.sin(t * 2.2);
          P.head += 0.03 * Math.sin(t * 1.3);
        } else if (st === "done") {
          if (since < 1) {
            const p = since;
            P.jump += 0.26 * bump(p / 0.8);
            P.turn = Math.cos(TAU2 * smooth(p / 0.8));
            if (p < 0.12) {
              P.sy *= 0.88;
              P.sx *= 1.08;
            }
          } else {
            const q = (since - 1) * 1.6 % 1;
            P.jump += 0.06 * bump(q) * (since < 3.5 ? 1 : 0.3);
            P.tilt += 0.05 * Math.sin(since * 4);
            if (Math.random() < dt * 1.5) this.burst(2);
          }
        } else if (st === "error") {
          if (since < 0.7) P.shake = Math.sin(since * 70) * 0.045 * (1 - since / 0.7);
          P.droop = smooth(since / 0.6) * 0.05;
          P.tilt -= smooth(since / 0.6) * 0.1;
          P.sy *= 1 - 0.04 * smooth(since / 0.6);
        }
        if (this.asleep) {
          P.tilt += 0.18;
          P.droop += 0.04;
          P.bend *= 0.2;
        }
        const k = this.carry;
        if (k) {
          const step = Math.max(dt, 1 / 120);
          if (k.phase === "held" && this.press) {
            const ax = (this.press.x - k.px) * 260 - k.vx * 26, ay = (this.press.y - k.py) * 260 - k.vy * 26;
            k.vx += ax * step;
            k.vy += ay * step;
            k.px += k.vx * step;
            k.py += k.vy * step;
            k.held += step;
            const arm = k.fh * 0.4, g = 2400;
            k.angV += (-(g / arm) * Math.sin(k.ang) - k.angV * 4 - ax / arm * 0.45) * step;
            k.ang = clamp(k.ang + k.angV * step, -0.32, 0.32);
            k.ground = k.py + (1 - k.collar) * k.fh + k.fh * 0.16;
          } else {
            k.vy += 2600 * step;
            k.py += k.vy * step;
            k.px += k.vx * step;
            k.vx *= Math.pow(0.05, step);
            k.angV += (-k.ang * 90 - k.angV * 9) * step;
            k.ang += k.angV * step;
            if (k.py + (1 - k.collar) * k.fh >= k.ground) {
              k.py = k.ground - (1 - k.collar) * k.fh;
              this.land();
            }
          }
          P.tilt = this.carry ? -k.ang * 0.35 : 0;
          P.bend = 0;
          P.head = 0;
          P.jump = 0;
          P.sy = 1;
          P.sx = 1;
        }
        if (reduced) Object.assign(P, { sx: 1, sy: 1, jump: 0, shake: 0, tilt: 0, head: 0, bend: 0, turn: 1, droop: 0 });
        this.mood = this.asleep ? "sleep" : A?.kind === "pat" || st === "done" && since < 3.5 ? "happy" : null;
        this.draw(P, reduced);
      }
      draw(P, reduced) {
        const c = this.c, x = this.x;
        const W = c.clientWidth, H = c.clientHeight;
        if (!W || !H) return;
        const dpr = Math.min(window.devicePixelRatio || 1, 2, this.opt.managed ? Math.sqrt(1024 * 1024 / (W * H)) : 2);
        if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)) {
          c.width = Math.round(W * dpr);
          c.height = Math.round(H * dpr);
        }
        x._dpr = dpr;
        x.setTransform(dpr, 0, 0, dpr, 0, 0);
        x.clearRect(0, 0, W, H);
        const o = this.opt, st = this.state;
        const row = st === "thinking" ? o.rowThinking : st === "done" ? o.rowDone : st === "error" ? o.rowError : o.rowIdle;
        const frame = reduced ? 0 : Math.floor(this.t * o.fps) % Math.max(1, o.frames);
        const cell = this.bounds?.[row * o.cols + frame] || { x: 0, y: 0, w: this.src.width, h: this.src.height };
        const K = this.carry;
        let fw, fh, foot, fx0, fy0;
        if (K) {
          fw = K.fw;
          fh = K.fh;
          fx0 = K.px - fw / 2;
          fy0 = K.py - K.collar * fh;
          foot = K.ground;
        } else {
          const boxW = W * 0.72, boxH = H * 0.74, k = Math.min(boxW / cell.w, boxH / cell.h);
          const room = W * 0.2;
          this.wx = clamp(this.wx, -room, room);
          fw = cell.w * k;
          fh = cell.h * k;
          foot = H * 0.94;
          fx0 = W / 2 + this.wx - fw / 2;
          fy0 = foot - fh;
          this.layout = { cx: W / 2 + this.wx, foot, fw, fh, cell };
        }
        const lift = P.jump * H;
        const height = K ? clamp((K.ground - (K.py + (1 - K.collar) * fh)) / (fh * 0.8), 0, 1) : 0;
        const air = clamp(P.jump * 4 + height, 0, 1), sx0 = K ? K.px : W / 2 + this.wx;
        x.save();
        x.globalAlpha = 0.28 * (1 - air * 0.6);
        x.fillStyle = "#000";
        x.beginPath();
        x.ellipse(sx0, foot, fw * 0.36 * (1 - air * 0.35), fh * 0.035 * (1 - air * 0.35), 0, 0, TAU2);
        x.filter = "blur(3px)";
        x.fill();
        x.restore();
        const neck = 0.4, pts = [];
        const ox = K ? K.px : W / 2 + this.wx, oy = foot;
        const struggle = K && K.phase === "held" ? smooth((K.held - 0.25) / 0.3) * (1 - clamp(Math.abs(K.angV) / 4, 0, 1)) : 0;
        for (let j = 0; j <= GY; j++) for (let i = 0; i <= GX; i++) {
          const u = i / GX, v = j / GY;
          let px = fx0 + u * fw, py = fy0 + v * fh;
          if (K) {
            let dx = px - K.px, dy = py - K.py;
            if (v > 0.78) {
              const w = (v - 0.78) / 0.22;
              dx += Math.sin(this.t * 13 + u * 2.4) * 0.035 * fw * w * struggle;
            }
            const a = K.ang;
            pts.push([K.px + dx * Math.cos(a) - dy * Math.sin(a), K.py + dx * Math.sin(a) + dy * Math.cos(a)]);
            continue;
          }
          px = ox + (px - ox) * P.sx * P.turn;
          py = oy - (oy - py) * P.sy;
          const rock = clamp(P.bend * 0.6 + P.tilt * 0.3 + P.head * 0.5, -0.06, 0.06);
          if (rock) {
            const dx0 = px - ox, dy0 = py - oy;
            px = ox + dx0 * Math.cos(rock) - dy0 * Math.sin(rock);
            py = oy + dx0 * Math.sin(rock) + dy0 * Math.cos(rock);
          }
          py += P.droop * fh * 0.4 * (1 - v);
          px += P.shake * fw;
          py -= lift;
          pts.push([px, py]);
        }
        const src = (i, j) => [cell.x + i / GX * cell.w, cell.y + j / GY * cell.h];
        const flip = P.turn < 0;
        x.save();
        if (!K && this.opt.managed) {
          const [ox2, oy2] = pts[0], right = pts[GX], bottom = pts[GY * (GX + 1)];
          const a = right[0] - ox2, b = right[1] - oy2, c0 = bottom[0] - ox2, d = bottom[1] - oy2;
          this.layout.pose = { a, b, c: c0, d, ox: ox2, oy: oy2 };
          x.imageSmoothingEnabled = !this.opt.pixel;
          x.transform(a, b, c0, d, ox2, oy2);
          x.drawImage(this.src, cell.x, cell.y, cell.w, cell.h, 0, 0, 1, 1);
        } else for (let j = 0; j < GY; j++) for (let i = 0; i < GX; i++) {
          const a = pts[j * (GX + 1) + i], b = pts[j * (GX + 1) + i + 1], cc = pts[(j + 1) * (GX + 1) + i], d = pts[(j + 1) * (GX + 1) + i + 1];
          const si = flip ? GX - i : i, si1 = flip ? GX - i - 1 : i + 1;
          tri(x, this.src, src(si, j), src(si1, j), src(si, j + 1), a, b, cc);
          tri(x, this.src, src(si1, j), src(si1, j + 1), src(si, j + 1), b, d, cc);
        }
        x.restore();
        x.setTransform(dpr, 0, 0, dpr, 0, 0);
        if (this.eyes && this.mood) this.closeEyes(x, pts, cell, !this.opt.managed && flip, fh);
        const headX = K ? K.px : W / 2 + this.wx, headY = K ? fy0 : fy0 - lift;
        this.overlays(x, headX, headY, fw, fh, reduced);
      }
      overlays(x, hx, hy, fw, fh, reduced) {
        const t = this.t, st = this.state, acc = this.opt.accent, s = Math.max(10, fw * 0.13), side = this.opt.side ?? -1;
        x.save();
        x.textAlign = "center";
        x.textBaseline = "middle";
        if (st === "thinking" && !this.asleep) {
          const bx = hx + side * fw * 0.48, by = hy + fh * 0.02;
          x.fillStyle = "rgba(255,255,255,.94)";
          x.strokeStyle = "rgba(20,30,45,.18)";
          x.lineWidth = 1;
          x.beginPath();
          x.ellipse(bx, by, s * 1.55, s * 0.95, 0, 0, TAU2);
          x.fill();
          x.stroke();
          x.beginPath();
          x.arc(bx - side * s * 1.1, by + s * 1.05, s * 0.22, 0, TAU2);
          x.fill();
          x.beginPath();
          x.arc(bx - side * s * 1.45, by + s * 1.45, s * 0.13, 0, TAU2);
          x.fill();
          for (let i = 0; i < 3; i++) {
            const p = reduced ? 1 : 0.35 + 0.65 * bump((t * 1.4 - i * 0.18) % 1);
            x.fillStyle = `rgba(40,55,75,${p})`;
            x.beginPath();
            x.arc(bx + (i - 1) * s * 0.55, by - (reduced ? 0 : bump((t * 1.4 - i * 0.18) % 1) * s * 0.12), s * 0.16, 0, TAU2);
            x.fill();
          }
        }
        if (st === "error") {
          const p = reduced ? 0.4 : t * 0.8 % 1;
          x.globalAlpha = 1 - p * 0.7;
          x.fillStyle = "#8fd3ff";
          const dx = hx - side * fw * 0.3, dy = hy + fh * 0.1 + p * s * 1.4;
          x.beginPath();
          x.moveTo(dx, dy - s * 0.5);
          x.quadraticCurveTo(dx + s * 0.38, dy + s * 0.05, dx, dy + s * 0.3);
          x.quadraticCurveTo(dx - s * 0.38, dy + s * 0.05, dx, dy - s * 0.5);
          x.fill();
          x.globalAlpha = 1;
          x.fillStyle = "#ffffff";
          x.strokeStyle = "rgba(20,30,45,.55)";
          x.lineWidth = Math.max(2, s * 0.14);
          x.font = `900 ${Math.round(s * 1.5)}px "Microsoft YaHei UI",sans-serif`;
          const qy = hy - s * 0.3 + (reduced ? 0 : Math.sin(t * 3) * s * 0.12);
          x.strokeText("?", hx + side * fw * 0.36, qy);
          x.fillText("?", hx + side * fw * 0.36, qy);
        }
        if (this.asleep) {
          x.fillStyle = "rgba(255,255,255,.9)";
          x.strokeStyle = "rgba(20,30,45,.4)";
          x.lineWidth = 2;
          for (let i = 0; i < 3; i++) {
            const p = (t * 0.45 + i / 3) % 1;
            x.globalAlpha = bump(p);
            x.font = `800 ${Math.round(s * (0.7 + p * 0.6))}px "Microsoft YaHei UI",sans-serif`;
            const zx = hx + side * (fw * 0.3 + p * s * 1.2) + Math.sin(p * 6) * s * 0.2, zy = hy - p * s * 2.2;
            x.strokeText("Z", zx, zy);
            x.fillText("Z", zx, zy);
          }
          x.globalAlpha = 1;
        }
        this.fx = this.fx.filter((f) => t - f.at < 1.1);
        const feetY = this.layout ? this.layout.foot : hy + fh;
        for (const f of this.fx) {
          const p = (t - f.at) / 1.1;
          if (p < 0) continue;
          if (f.kind === "spark") {
            const d = easeOut(p) * fw * 0.75 * f.v, sx = hx + Math.cos(f.a) * d, sy = hy + fh * 0.35 + Math.sin(f.a) * d * 0.8 - p * s;
            x.globalAlpha = 1 - p;
            x.fillStyle = Math.round(f.a * 10) % 3 ? acc : "#fff6c8";
            const rr = s * 0.28 * f.s * (1 - p * 0.5);
            x.beginPath();
            x.moveTo(sx, sy - rr);
            x.quadraticCurveTo(sx, sy, sx + rr, sy);
            x.quadraticCurveTo(sx, sy, sx, sy + rr);
            x.quadraticCurveTo(sx, sy, sx - rr, sy);
            x.quadraticCurveTo(sx, sy, sx, sy - rr);
            x.fill();
          } else if (f.kind === "emote") {
            const pop = p < 0.15 ? easeOut(p / 0.15) * 1.15 : 1 + 0.15 * (1 - smooth((p - 0.15) / 0.2));
            x.globalAlpha = p < 0.75 ? 1 : 1 - (p - 0.75) / 0.25;
            x.font = `900 ${Math.round(s * 1.35 * pop)}px "Microsoft YaHei UI","Segoe UI Symbol",sans-serif`;
            x.lineWidth = Math.max(2, s * 0.16);
            x.strokeStyle = "rgba(20,30,45,.6)";
            x.fillStyle = f.text === "!" ? "#ffd463" : "#ffffff";
            const ex = hx + (this.opt.side ?? -1) * fw * 0.32, ey = hy - s * 0.4 - easeOut(p) * s * 0.5;
            x.strokeText(f.text, ex, ey);
            x.fillText(f.text, ex, ey);
          } else if (f.kind === "dust") {
            const d = easeOut(p) * fw * 0.45 * f.v, r2 = s * 0.32 * f.s * (0.6 + p);
            x.globalAlpha = 0.45 * (1 - p);
            x.fillStyle = "#e8e2d6";
            x.beginPath();
            x.arc(hx + f.dir * d, feetY - easeOut(p) * s * 0.5, r2, 0, TAU2);
            x.fill();
          } else if (f.kind === "heart") {
            const hx2 = hx + f.x * fw, hy2 = hy - easeOut(p) * s * 1.6, r2 = s * 0.38 * (1 + bump(p * 2) * 0.3);
            x.globalAlpha = 1 - p;
            x.fillStyle = "#ff6b8f";
            x.beginPath();
            x.moveTo(hx2, hy2 + r2 * 0.9);
            x.bezierCurveTo(hx2 - r2 * 1.6, hy2 - r2 * 0.2, hx2 - r2 * 0.6, hy2 - r2 * 1.3, hx2, hy2 - r2 * 0.45);
            x.bezierCurveTo(hx2 + r2 * 0.6, hy2 - r2 * 1.3, hx2 + r2 * 1.6, hy2 - r2 * 0.2, hx2, hy2 + r2 * 0.9);
            x.fill();
          }
        }
        x.restore();
      }
    }
    root.MineCodexBuddy = { Buddy, cleanBorder };
  })(typeof window !== "undefined" ? window : globalThis);

  // engine/minecodex/renderer-buddy.mjs
  var nativeControls = [
    "button",
    "a",
    "input",
    "select",
    "textarea",
    "[contenteditable]",
    '[role="button"]',
    '[role="menu"]',
    '[role="dialog"]',
    '[role="link"]',
    '[role="listbox"]',
    "[data-minecodex-todo]",
    "[data-app-shell-titlebar]",
    "[data-composer-surface-variant]",
    ".composer-surface-chrome",
    '[class*="_ComposerLayoutRoot_"]'
  ].join(",");
  function mountCompanion(body, layer, bitmap, scene, budget) {
    const doc = body.ownerDocument;
    const view = doc.defaultView;
    const pixels = bitmap?.width * bitmap?.height;
    if (!pixels || pixels > 2048 * 2048 || pixels > budget.pixels || !budget.buddies) return null;
    budget.pixels -= pixels;
    budget.buddies--;
    const button = doc.createElement("button");
    button.type = "button";
    button.setAttribute("data-minecodex-buddy", "");
    button.setAttribute("aria-label", "\u548C\u5C0F\u73A9\u5076\u4E92\u52A8");
    button.dataset.state = scene.state;
    const canvas = doc.createElement("canvas");
    canvas.setAttribute("aria-hidden", "true");
    button.append(canvas);
    body.append(button);
    const actor = new view.MineCodexBuddy.Buddy(canvas, bitmap, {
      ...layer.props,
      managed: true,
      accent: scene.accent,
      eyes: layer.asset.eyes
    });
    actor.interactive(true);
    budget.canvases.push(canvas, actor.src);
    const motion = view.matchMedia("(prefers-reduced-motion: reduce)");
    const { signal } = budget.events;
    let timer;
    const paint = (seconds) => actor.tick(seconds * 1e3, { state: scene.state, reduced: motion.matches });
    paint.live = true;
    function hit(event) {
      if (!button.isConnected || event.target?.closest?.(nativeControls) || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || !actor.hit(event.clientX, event.clientY)) return false;
      return !button.checkVisibility || button.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
    }
    function poke() {
      view.clearTimeout(timer);
      button.setAttribute("data-poked", "");
      if (!motion.matches) actor.poke();
      timer = view.setTimeout(() => button.removeAttribute("data-poked"), 850);
    }
    button.addEventListener("click", poke, { signal });
    doc.addEventListener("click", (event) => {
      if (event.defaultPrevented || !event.detail || event.button || !hit(event) || !doc.getSelection()?.isCollapsed) return;
      event.preventDefault();
      event.stopPropagation();
      poke();
    }, { capture: true, signal });
    doc.addEventListener("pointermove", (event) => {
      if (doc.hidden || event.buttons || !event.isPrimary) return;
      const over = hit(event);
      button.toggleAttribute("data-hover", over);
      if (motion.matches) return;
      actor.point(event.clientX, event.clientY);
      actor.sense(event, over);
    }, { passive: true, signal });
    const leave = () => button.removeAttribute("data-hover");
    doc.documentElement.addEventListener("pointerleave", leave, { signal });
    const resize = new view.ResizeObserver(() => {
      if (!doc.hidden && (motion.matches || !actor.layout)) paint(0);
    });
    resize.observe(button);
    signal.addEventListener("abort", () => {
      resize.disconnect();
      view.clearTimeout(timer);
      actor.interactive(false);
    }, { once: true });
    return paint;
  }
  var buddyStyles = `
[data-minecodex-buddy] {
  all: initial; display:block; position:relative; width:100%; height:100%;
  pointer-events:none; border-radius:30%; -webkit-app-region:no-drag;
}
[data-minecodex-buddy] canvas {
  display:block; position:absolute; left:-30%; top:-40%; width:160%; height:140%; pointer-events:none;
}
[data-minecodex-buddy]:focus-visible { outline:2px solid #88bfff; outline-offset:2px; }
[data-minecodex-buddy][data-hover] canvas { filter:drop-shadow(0 0 5px #ffffff80); }
[data-minecodex-buddy][data-poked] canvas { filter:drop-shadow(0 0 9px #fff9); }
`;

  // engine/minecodex/renderer-host.mjs
  function connectRendererHost(work, root, contract, options = {}) {
    if (root?.nodeType !== 1 || root.parentNode || !root.ownerDocument.defaultView) {
      throw new TypeError("Expected a detached browser overlay");
    }
    const doc = root.ownerDocument;
    const view = doc.defaultView;
    const selectors = new Map(contract.selectors.map(({ key, selector }) => [key, selector]));
    const shellSelector = selectors.get("shell-main");
    const homeSelector = selectors.get("home-route");
    const chatSelector = selectors.get("thread-surface");
    const settingsSelector = selectors.get("settings-panel");
    const readChatKey = options.getChatKey ?? (() => readActiveChatKey(doc));
    const observeDesktopChat = !options.onChatScope && !options.getChatKey;
    const composerSelector = selectors.get("composer-chrome");
    const sideSelector = selectors.get("left-panel") || "aside.app-shell-left-panel";
    const hasBuddy = work.layers.some((layer) => layer.visible !== false && layer.type === "sprite" && layer.props.live);
    const detectQuota = hasBuddy || work.theme?.look === "gallery-messi" || work.layers.some((layer) => layer.visible !== false && layer.react?.error && layer.react.error !== "none");
    const sendModule = work.layers.find((layer) => layer.type === "sendButton" && layer.visible !== false);
    const sendButton = composerSelector && sendModule ? createSendButtonEffect(doc, sendModule.props, work, options.resolveBitmap) : null;
    const sceneWork = sendModule ? { ...work, layers: work.layers.filter((layer) => layer.type !== "sendButton") } : work;
    root.setAttribute("data-minecodex-overlay", "");
    root.style.pointerEvents = "none";
    const overlay = "[data-minecodex-overlay]";
    const background = '[data-minecodex-plane="background"]';
    const withLayers = `:has(> ${overlay} > ${background} > [data-minecodex-region])`;
    const shellWithBackground = `:is(${shellSelector})${withLayers}`;
    const withoutWallpaper = `:root:not([data-dream-skin="active"]) ${shellWithBackground}`;
    const framed = `:is([data-app-shell-frame], body)${withLayers}`;
    const greeting = ':is([class*="Greeting-"], [class*="_Greeting_"]):has([data-testid="home-icon"])';
    const rail = Math.min(0.62, Math.max(0, (work.theme?.sideA ?? 0.7) * 0.66));
    const lightArtwork = work.theme?.ink === "light";
    const styles = doc.createElement("style");
    styles.textContent = `
    ${overlay} { display: contents; }
    ${overlay}:has(> [data-minecodex-plane="opening"]) {
      display: block; position: fixed; inset: 0; z-index: 2147483647;
      width: auto; height: auto; max-width: none; max-height: none;
      margin: 0; padding: 0; border: 0; background: transparent; color: inherit;
    }
    ${shellWithBackground} { isolation: isolate; }
    ${framed} {
      isolation: isolate;
      --mc-ink-base: 251 252 255;
      --mc-rail-tint: ${lightArtwork ? rail : Math.max(0.61, rail + 0.09)};
    }
    :is(${contract.appearanceSignal.dark}, html[data-theme="dark"], html[data-dream-shell="dark"]) ${framed} {
      --mc-ink-base: 9 12 24;
      --mc-rail-tint: ${lightArtwork ? Math.max(0.63, rail) : rail};
    }
    ${framed} :is([data-app-shell-surface-backing], ${shellSelector}, ${homeSelector}, ${chatSelector},
                 [class*="WorkspaceContent-"], [class*="_WorkspaceContent_"]) {
      background: transparent !important;
    }
    ${framed} :is(${sideSelector}, [data-ds-part="sidebar"]) {
      background: rgb(var(--mc-ink-base) / var(--mc-rail-tint)) !important;
    }
    ${framed} :is([data-app-shell-titlebar], [data-ds-part="header"]) {
      background: rgb(var(--mc-ink-base) / .32) !important;
    }
    ${framed} > [class*="--header-tint"] {
      background: rgb(var(--mc-ink-base) / .55) !important;
    }
    ${framed}:has(> ${overlay}[data-minecodex-scene="chat"]) :is(${shellSelector}) {
      background: rgb(var(--mc-ink-base) / .56) !important;
    }
    ${withoutWallpaper},
    ${withoutWallpaper} :is(${homeSelector}, ${chatSelector}),
    ${shellWithBackground} :is([class*="WorkspaceContent-"], [class*="_WorkspaceContent_"]) {
      background-color: transparent !important;
      background-image: none !important;
    }
  `;
    const welcome = `${framed}:has(> ${overlay}[data-minecodex-scene="home"]) ${greeting}`;
    const icon = '[data-testid="home-icon"]';
    if (work.theme?.hideGreeting) {
      const controls = `${welcome} div:has(> ${icon} + .heading-xl)`;
      styles.textContent += `
      ${welcome}:has(${icon} + .heading-xl):not(:has(section:not(:empty))) { padding-bottom: 24px !important; }
      ${welcome}:not(:has(section:not(:empty))) div:has(> ${icon} + .heading-xl) {
        translate: 0 clamp(24px, 5vh, 56px);
      }
      ${controls} {
        flex-direction: row; width: fit-content; max-width: 56%; gap: 6px; align-items: center;
        background: rgb(var(--mc-ink-base) / .58); border-radius: 18px; padding: 5px 11px;
        backdrop-filter: blur(12px);
      }
      ${controls} > ${icon} { width: 20px; height: 20px; opacity: .88; flex: none; }
      ${controls} > .heading-xl { font-size: 0; line-height: 0; min-width: 0; }
      ${controls} > .heading-xl:not(:has(button,a,[role="button"])) { display: none; }
      ${controls} > .heading-xl :is(button,a,[role="button"]) {
        font-size: 13px; line-height: 20px; max-width: 100%;
        white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
      }
    `;
    } else {
      styles.textContent += `
      ${welcome} :is(${icon}, ${icon} + .heading-xl) {
        color: ${lightArtwork ? "#352d26" : "#f9fbff"};
        text-shadow: 0 1px 5px ${lightArtwork ? "#fff9" : "#000d"};
      }
    `;
    }
    if (sendButton) styles.textContent += sendButtonStyles;
    if (hasBuddy) styles.textContent += buddyStyles;
    root.append(styles);
    let active;
    let chatScope;
    let hostState = "idle";
    let unsubscribe;
    let started = false;
    let frame = null;
    let hiddenRefresh = null;
    let disposed = false;
    let mountedShell;
    let resize;
    let observedComposer;
    let observedTitlebar;
    function measure() {
      if (!mountedShell || !root.isConnected) return;
      const { left, top } = mountedShell.getBoundingClientRect();
      const safeTop = Math.max(0, top, observedTitlebar?.getBoundingClientRect().bottom ?? 0) + 10;
      const input = observedComposer?.getBoundingClientRect();
      const safeBottom = (input?.height && input.top > safeTop ? input.top : view.innerHeight) - 8;
      const set = (name, n) => {
        const value = `${Math.round(n * 100) / 100}px`;
        if (root.style.getPropertyValue(name) !== value) root.style.setProperty(name, value);
      };
      set("--minecodex-sidebar-width", Math.max(0, Math.min(view.innerWidth, left)));
      set("--minecodex-widget-top", safeTop);
      set("--minecodex-widget-bottom", safeBottom);
      root.toggleAttribute("data-compact-widgets", safeBottom - safeTop < 380);
    }
    function observeBounds() {
      const titlebar = root.parentElement.querySelector("[data-app-shell-titlebar], [data-app-shell-header-edge-scroll]");
      const input = composerSelector && findVisible(mountedShell, composerSelector);
      const composer = input?.closest('[class*="ComposerChrome-"], [class*="_ComposerChrome_"]') ?? input;
      if (composer === observedComposer && titlebar === observedTitlebar && root.style.getPropertyValue("--minecodex-widget-top")) return;
      if (observedComposer) resize?.unobserve(observedComposer);
      if (observedTitlebar) resize?.unobserve(observedTitlebar);
      observedComposer = composer;
      observedTitlebar = titlebar;
      if (composer) resize?.observe(composer);
      if (titlebar) resize?.observe(titlebar);
      measure();
    }
    function clear() {
      resize?.disconnect();
      resize = void 0;
      observedComposer = observedTitlebar = void 0;
      for (const name of ["sidebar-width", "widget-top", "widget-bottom"]) root.style.removeProperty("--minecodex-" + name);
      root.removeAttribute("data-compact-widgets");
      mountedShell = void 0;
      sendButton?.reset();
      try {
        resetChat();
      } finally {
        try {
          active?.dispose();
        } finally {
          active = void 0;
          root.remove();
        }
      }
    }
    const visible = (node) => !node.closest("[hidden]") && (typeof node.checkVisibility !== "function" || node.checkVisibility({ checkVisibilityCSS: true }));
    const findVisible = (parent, selector) => [...parent.querySelectorAll(selector)].find(visible);
    function resetChat() {
      chatScope = void 0;
      hostState = "idle";
      const release = unsubscribe;
      unsubscribe = void 0;
      try {
        release?.();
      } catch (error) {
        options.onError?.(error);
      }
    }
    function refresh() {
      const shell = findVisible(doc, shellSelector);
      const route = (selector) => shell?.matches(selector) ? shell : shell && findVisible(shell, selector);
      const home = Boolean(route(homeSelector));
      const chat = route(chatSelector);
      if (!shell || home === Boolean(chat) || findVisible(doc, settingsSelector)) {
        clear();
        return;
      }
      const parent = shell.closest("[data-app-shell-frame]") ?? (doc.querySelector(sideSelector) && !shell.querySelector(sideSelector) ? doc.body : shell);
      if (root.parentNode !== parent || mountedShell !== shell) clear();
      const key = chat && readChatKey(chat);
      const changedScope = chatScope?.node !== chat || !Object.is(chatScope?.key, key);
      if (changedScope) resetChat();
      const context = {
        scene: home ? "home" : "chat",
        hostState,
        time: doc.documentElement.matches(contract.appearanceSignal.dark) ? "night" : "day"
      };
      root.dataset.minecodexScene = context.scene;
      if (active) active.update(context);
      else {
        if (options.canMount && !options.canMount()) return;
        parent.append(root);
        mountedShell = shell;
        if (parent !== shell) {
          if (view.ResizeObserver) {
            resize = new view.ResizeObserver(measure);
            resize.observe(shell);
            resize.observe(parent);
          }
        }
        try {
          active = startSceneSession(sceneWork, root, { ...options, context, mountCompanion, playOpening: !started && options.playOpening !== false });
          started = true;
        } catch (error) {
          clear();
          throw error;
        }
      }
      if (parent !== shell) observeBounds();
      if (changedScope && chat) {
        const scope = { node: chat, key, observe: observeDesktopChat && key && composerSelector ? createChatStateObserver() : null };
        chatScope = scope;
        const update = (state) => {
          try {
            if (chatScope !== scope || scope.failed || !chat.isConnected || !visible(chat) || !Object.is(readChatKey(chat), scope.key) || findVisible(doc, settingsSelector) || !["idle", "thinking", "done", "error"].includes(state)) return false;
            active.update({ hostState: state });
            hostState = state;
            return true;
          } catch (error) {
            options.onError?.(error);
            return false;
          }
        };
        try {
          const release = options.onChatScope?.(update, chat);
          if (typeof release === "function") {
            if (chatScope === scope) unsubscribe = release;
            else release();
          }
        } catch (error) {
          scope.failed = true;
          options.onError?.(error);
        }
      }
      if (chatScope?.observe) {
        const state = chatScope.observe(readChatSignals(shell, chat, composerSelector, visible, detectQuota));
        if (state !== hostState) {
          active.update({ hostState: state });
          hostState = state;
        }
      }
      if (sendButton) {
        if (sendModule.time && sendModule.time !== "all" && sendModule.time !== context.time) sendButton.reset();
        else sendButton.refresh(shell, chat, composerSelector, visible);
      }
    }
    function flushRefresh() {
      frame = hiddenRefresh = null;
      if (disposed) return;
      try {
        refresh();
      } catch (error) {
        options.onError?.(error);
      }
    }
    function cancelRefresh() {
      if (frame !== null) view.cancelAnimationFrame(frame);
      if (hiddenRefresh !== null) view.clearTimeout(hiddenRefresh);
      frame = hiddenRefresh = null;
    }
    function scheduleRefresh() {
      if (frame !== null || hiddenRefresh !== null || disposed) return;
      if (doc.hidden) hiddenRefresh = view.setTimeout(flushRefresh, 0);
      else frame = view.requestAnimationFrame(flushRefresh);
    }
    function onVisibility() {
      if (frame === null && hiddenRefresh === null) return;
      cancelRefresh();
      scheduleRefresh();
    }
    const observer = new view.MutationObserver((records) => {
      if (records.some(({ type, target }) => !root.contains(target) && (type !== "characterData" || target.parentElement?.closest('[role="alert"]')))) scheduleRefresh();
    });
    try {
      refresh();
      observer.observe(doc.documentElement, {
        childList: true,
        subtree: true,
        characterData: detectQuota,
        attributeFilter: [
          "class",
          "role",
          "hidden",
          "aria-hidden",
          "aria-current",
          "aria-label",
          "aria-disabled",
          "disabled",
          "title",
          "data-testid",
          "data-settings-panel-slug",
          "data-app-action-sidebar-thread-id",
          "data-local-conversation-final-assistant",
          "data-local-conversation-user-anchor",
          "data-message-author-role"
        ]
      });
      view.addEventListener("popstate", scheduleRefresh);
      doc.addEventListener("visibilitychange", onVisibility);
    } catch (error) {
      sendButton?.dispose();
      clear();
      throw error;
    }
    return Object.freeze({ refresh: scheduleRefresh, dispose() {
      if (disposed) return;
      disposed = true;
      observer.disconnect();
      view.removeEventListener("popstate", scheduleRefresh);
      doc.removeEventListener("visibilitychange", onVisibility);
      sendButton?.dispose();
      cancelRefresh();
      clear();
    } });
  }

  // engine/minecodex/slime-sheet.mjs
  function drawSlimeSheet(document2) {
    const canvas = document2.createElement("canvas");
    const width = 64;
    const height = 70;
    const columns = 8;
    const rows = 9;
    canvas.width = width * columns;
    canvas.height = height * rows;
    const ctx = canvas.getContext("2d");
    for (let row = 0; row < rows; row++) {
      for (let frame = 0; frame < columns; frame++) {
        const phase = frame / 6 * Math.PI * 2;
        const thinking = row === 7;
        const happy = row === 3 || row === 4;
        const failed = row === 5;
        const jump = happy ? -Math.abs(Math.sin(phase)) * 14 : 0;
        const squash = thinking ? 1 + Math.sin(phase * 2) * 0.05 : failed ? 0.7 + Math.sin(phase) * 0.02 : 1 + Math.sin(phase) * (happy ? 0.06 : 0.04);
        const rx = 23 * (2 - squash);
        const ry = 21 * squash;
        const eyeY = -ry * 0.8;
        ctx.save();
        ctx.translate(frame * width + width / 2, row * height + height - 8);
        ctx.fillStyle = "rgba(60,20,40,.16)";
        ctx.beginPath();
        ctx.ellipse(0, 2, Math.max(8, 20 + jump * 0.4), 4, 0, 0, 6.28);
        ctx.fill();
        ctx.translate(0, jump);
        const body = ctx.createRadialGradient(-7, -ry * 1.5, 2, 0, -ry * 0.8, rx * 1.3);
        body.addColorStop(0, "#ffffff");
        body.addColorStop(0.4, "#ffd9e8");
        body.addColorStop(1, "#f193b8");
        ctx.fillStyle = body;
        ctx.beginPath();
        ctx.moveTo(-rx, 0);
        ctx.bezierCurveTo(-rx, -ry * 2.05, rx, -ry * 2.05, rx, 0);
        ctx.quadraticCurveTo(0, 4, -rx, 0);
        ctx.fill();
        ctx.strokeStyle = "#b85a82";
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.fillStyle = ctx.strokeStyle = "#4a2236";
        ctx.lineWidth = 2;
        ctx.lineCap = "round";
        for (const sign of [-1, 1]) {
          const eyeX = sign * 8;
          ctx.beginPath();
          if (happy) {
            ctx.arc(eyeX, eyeY + 2, 3.5, Math.PI * 1.1, Math.PI * 1.9);
            ctx.stroke();
          } else if (failed || !thinking && frame === 4) {
            ctx.moveTo(eyeX - 3, eyeY - (failed ? 3 : 0));
            ctx.lineTo(eyeX + 3, eyeY + (failed ? 3 : 0));
            if (failed) {
              ctx.moveTo(eyeX + 3, eyeY - 3);
              ctx.lineTo(eyeX - 3, eyeY + 3);
            }
            ctx.stroke();
          } else {
            ctx.arc(eyeX + (thinking ? 2 : 0), eyeY - (thinking ? 1.5 : 0), thinking ? 2.4 : 2.6, 0, 6.28);
            ctx.fill();
          }
        }
        if (thinking) for (let dot = 0; dot < frame % 4; dot++) {
          ctx.beginPath();
          ctx.arc(10 + dot * 6, -ry * 2.05 - 6, 1.8, 0, 6.28);
          ctx.fill();
        }
        ctx.fillStyle = "rgba(255,120,160,.45)";
        for (const sign of [-1, 1]) {
          ctx.beginPath();
          ctx.ellipse(sign * 14, eyeY + 5, 3.6, 2.2, 0, 0, 6.28);
          ctx.fill();
        }
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        if (failed) ctx.arc(0, eyeY + 9, 3, Math.PI * 1.15, Math.PI * 1.85);
        else ctx.arc(0, eyeY + 4, happy ? 3.4 : 2.4, Math.PI * 0.15, Math.PI * 0.85);
        ctx.stroke();
        ctx.restore();
      }
    }
    return canvas;
  }

  // engine/minecodex/renderer-work.mjs
  function embeddedBlob(view, data) {
    const comma = data.indexOf(",");
    const type = data.slice(5, comma - ";base64".length);
    const encoded = view.atob(data.slice(comma + 1));
    const bytes = Uint8Array.from(encoded, (character) => character.charCodeAt(0));
    return new view.Blob([bytes], { type });
  }
  async function openRendererWork(input, root, contract, options = {}) {
    const result = validateWork(input);
    if (!result.ok) throw new TypeError(result.errors[0]);
    const work = result.work;
    const view = root?.ownerDocument?.defaultView;
    if (!view || root.parentNode) throw new TypeError("Expected a detached browser overlay");
    const bitmaps = /* @__PURE__ */ new Map();
    const videos = /* @__PURE__ */ new Map();
    const referenced = new Set(work.layers.filter((layer) => layer.visible).map((layer) => layer.props.asset));
    let remainingPixels = 16 * 1024 * 1024;
    let remainingBytes = 384 * 1024 * 1024;
    const { signal } = options;
    function release() {
      for (const bitmap of bitmaps.values()) bitmap.close();
      bitmaps.clear();
      videos.clear();
    }
    try {
      let dispose = function() {
        signal?.removeEventListener("abort", dispose);
        try {
          host.dispose();
        } finally {
          release();
        }
      };
      for (const asset of work.assets) {
        signal?.throwIfAborted();
        if (!referenced.has(asset.id)) continue;
        try {
          const source = asset.builtin === "slime" ? drawSlimeSheet(root.ownerDocument) : asset.data ? embeddedBlob(view, asset.data) : await options.loadAsset?.(asset.id, signal);
          signal?.throwIfAborted();
          if (source == null) continue;
          if (asset.builtin !== "slime") {
            if (!(source instanceof view.Blob) || !source.type.startsWith(`${asset.kind}/`) || source.size < 1 || source.size > Math.min(128 * 1024 * 1024, remainingBytes)) {
              throw new RangeError("Invalid runtime asset type or size");
            }
            remainingBytes -= source.size;
          }
          if (asset.kind === "video") {
            videos.set(asset.id, source);
            continue;
          }
          const bitmap = await view.createImageBitmap(source);
          const pixels = bitmap.width * bitmap.height;
          if (pixels > remainingPixels) {
            bitmap.close();
            throw new RangeError("Decoded work image budget exceeded");
          }
          remainingPixels -= pixels;
          bitmaps.set(asset.id, bitmap);
        } catch (error) {
          signal?.throwIfAborted();
          options.onError?.(error);
        } finally {
          delete asset.data;
        }
      }
      signal?.throwIfAborted();
      if (options.canMount && !options.canMount()) {
        release();
        return null;
      }
      const hasTodo = work.layers.some((layer) => layer.type === "todo" && layer.visible);
      const todoStore = hasTodo && typeof options.saveTodo === "function" ? createTodoStore({ state: options.todo, save: options.saveTodo, load: options.loadTodo }) : void 0;
      const host = connectRendererHost(work, root, contract, {
        ...options,
        todoStore,
        resolveBitmap: (id2) => bitmaps.get(id2) ?? options.resolveBitmap?.(id2),
        resolveVideo: (id2) => videos.get(id2) ?? options.resolveVideo?.(id2)
      });
      signal?.addEventListener("abort", dispose, { once: true });
      if (signal?.aborted) {
        dispose();
        signal.throwIfAborted();
      }
      return Object.freeze({ refresh: host.refresh, dispose });
    } catch (error) {
      release();
      throw error;
    }
  }

  // engine/minecodex/runtime-media.mjs
  var RUNTIME_MEDIA_CHUNK = 256 * 1024;
  var MAX_RUNTIME_MEDIA = 128 * 1024 * 1024;
  async function loadRuntimeMedia(view, reader, signal) {
    if (!reader) return null;
    const { size, type } = reader;
    let cancel;
    const aborted = signal && new Promise((_, reject) => {
      cancel = () => reject(signal.reason);
      signal.addEventListener("abort", cancel, { once: true });
    });
    try {
      if (!Number.isSafeInteger(size) || size < 1 || size > MAX_RUNTIME_MEDIA || !/^(?:image\/(?:png|jpeg|gif|webp|avif)|video\/(?:mp4|webm))$/.test(type)) {
        throw new TypeError("Invalid runtime media metadata");
      }
      const chunks = [];
      for (let offset = 0; offset < size; offset += RUNTIME_MEDIA_CHUNK) {
        signal?.throwIfAborted();
        const response = Promise.resolve().then(() => reader.next());
        const encoded = await (aborted ? Promise.race([response, aborted]) : response);
        signal?.throwIfAborted();
        const length = Math.min(RUNTIME_MEDIA_CHUNK, size - offset);
        if (typeof encoded !== "string" || encoded.length !== Math.ceil(length / 3) * 4) {
          throw new TypeError("Invalid runtime media chunk");
        }
        const bytes = typeof view.Uint8Array?.fromBase64 === "function" ? view.Uint8Array.fromBase64(encoded) : Uint8Array.from(view.atob(encoded), (character) => character.charCodeAt(0));
        if (bytes.length !== length) throw new TypeError("Incomplete runtime media chunk");
        chunks.push(bytes);
      }
      return new view.Blob(chunks, { type });
    } finally {
      if (cancel) signal.removeEventListener("abort", cancel);
      await reader.close();
    }
  }

  // engine/minecodex/renderer-entry.mjs
  function createRendererEntry(document2, contract) {
    let active;
    let pending;
    return Object.freeze({
      async apply(work, options = {}) {
        pending?.abort();
        const controller = new AbortController();
        pending = controller;
        const root = document2.createElement("div");
        try {
          const { openAsset, ...sceneOptions } = options;
          if (openAsset) sceneOptions.loadAsset = async (id2, signal) => loadRuntimeMedia(document2.defaultView, await openAsset(id2), signal);
          const live = await openRendererWork(work, root, contract, { ...sceneOptions, signal: controller.signal });
          if (!live) return false;
          if (pending !== controller || controller.signal.aborted) {
            live.dispose();
            return false;
          }
          active?.dispose();
          active = live;
          return true;
        } catch (error) {
          if (!controller.signal.aborted) throw error;
          return false;
        } finally {
          if (pending === controller) pending = void 0;
        }
      },
      refresh() {
        active?.refresh();
      },
      dispose() {
        pending?.abort();
        pending = void 0;
        active?.dispose();
        active = void 0;
      }
    });
  }
  return __toCommonJS(renderer_entry_exports);
})();
