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
      if (interpolate && /\b(?:https?|ftp):|\bwww\./iu.test(clean)) clean = clean.replace(/\b(?:(?:https?|ftp):\/\/|www\.)[^\s<>{}，。！？；、（）【】“”]+/giu, "").replace(/[ \t]+(?=[，。！？；、])/g, "").trim();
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
    let hasTodo = false;
    for (const item of boundedArray(value, MAX_LAYERS)) {
      const source = record(item);
      const type = own(source, "type");
      const layerId = id(own(source, "id"));
      if (!layerId || layers.has(layerId) || typeof type !== "string" || !Object.hasOwn(layerTypes, type)) continue;
      if (type === "sendButton" && hasSendButton) continue;
      if (type === "todo" && hasTodo) {
        context.repairs.todo = true;
        continue;
      }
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
      const named = own(source, "named");
      if (named === "file" || named === "user") layer.named = named;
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
      if (type === "todo") {
        hasTodo = true;
        if (layer.opacity < 0.65 || layer.scale > 1 || layer.rotate || layer.kblur || own(source, "kf")) context.repairs.todo = true;
        layer.opacity = Math.max(0.65, layer.opacity);
        layer.scale = Math.min(1, layer.scale);
        layer.rotate = layer.kblur = 0;
      }
      const tracks = type === "todo" ? {} : keyframes(own(source, "kf"));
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
  function migrateWork(input, repairs = {}) {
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
    const layers = normalizeLayers(rawLayers, { assets, repairs, palette: /* @__PURE__ */ new Set(["accent", ...palette.keys()]) });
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
      const repairs = {};
      const work = migrateWork(input, repairs);
      return { ok: true, work, errors: [], ...repairs.todo && { todoAdjusted: true } };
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
    let lastTime;
    return (seconds) => {
      const time = seconds * speed;
      if (time === lastTime) return;
      lastTime = time;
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
  function drawnSize(type, p, bitmap) {
    const sw = bitmap.width / (type === "sprite" ? p.cols : 1);
    const sh = bitmap.height / (type === "sprite" ? p.rows : 1);
    const ratio = Math.min(1, 2048 / Math.max(sw, sh));
    return { sw, sh, width: Math.max(1, Math.floor(sw * ratio)), height: Math.max(1, Math.floor(sh * ratio)) };
  }
  function shareCanvases(layers, resolveBitmap, budget) {
    const areas = /* @__PURE__ */ new Map();
    let room = 16 * 1024 * 1024, total = 0;
    const quarter = room / 4;
    for (const layer of layers) {
      const bitmap = (layer.type === "media" || layer.type === "sprite") && layer.asset?.kind === "image" ? resolveBitmap(layer.asset.id) : null;
      if (!bitmap) continue;
      const { width, height } = drawnSize(layer.type, layer.props, bitmap);
      areas.set(layer, width * height);
      total += width * height;
    }
    for (const [layer, area] of areas) {
      if (!budget.mountCompanion || layer.type !== "sprite" || !layer.props.live || budget.companions.size === 4) continue;
      const { width, height } = resolveBitmap(layer.asset.id);
      if (width * height > Math.min(2048 * 2048, room - Math.min(quarter, total - area))) continue;
      budget.companions.add(layer);
      room -= width * height;
      total -= area;
    }
    budget.scale = total > room ? Math.sqrt(room / total) : 1;
  }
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
    const { sw, sh, ...full } = drawnSize(type, p, bitmap);
    const width = Math.max(1, Math.floor(full.width * budget.scale));
    const height = Math.max(1, Math.floor(full.height * budget.scale));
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
      filter: mediaFilter(p),
      "border-radius": `${p.radius}%`,
      "mask-image": mediaMasks[p.mask]
    });
    layer.append(canvas);
    if (sprite && (p.frames > 1 || p.face)) return paint;
  }
  function mediaFilter({ bright, sat, hue, blur }) {
    return [
      bright !== 1 && `brightness(${bright})`,
      sat !== 1 && `saturate(${sat})`,
      hue !== 0 && `hue-rotate(${hue}deg)`,
      blur !== 0 && `blur(${blur}px)`
    ].filter(Boolean).join(" ") || "none";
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
      filter: mediaFilter(props),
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
  function solidFrom({ opacity, rotate, kblur, blend, props }, track, reaction2) {
    const { frames, motion } = track ?? {};
    if (opacity < 1 || rotate || kblur || blend !== "normal" || props.fit === "contain" || props.mask !== "none" || props.radius || props.blur || ["pulse", "bounce", "shake", "blur"].includes(reaction2) || frames || motion && (motion.parallax || !["none", "flow"].includes(motion.loop))) return Infinity;
    return !motion || motion.enter === "none" ? 0 : motion.delay + motion.ed;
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
      const hidden = seconds < animation.start || seconds >= animation.end;
      if (node.hidden !== hidden) node.hidden = hidden;
      if (hidden) return;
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
      const companion = budget.companions.has(layer) ? budget.mountCompanion(body, layer, resolveBitmap(layer.asset.id), scene, budget) : null;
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
  function mount(plan, root, { resolveBitmap = () => null, resolveVideo, onLaunchEnd, readTime = () => /* @__PURE__ */ new Date(), todo, mountCompanion: mountCompanion2, quality } = {}) {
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
    let wallpaperHidden = false;
    let disposed = false;
    let updating = false;
    let todoCards = /* @__PURE__ */ new Map();
    hosts.add(root);
    function markWalls() {
      const { time } = readAnimationClock();
      for (const { video, layer, solid } of currentVideos) {
        const marked = video.hasAttribute("data-minecodex-wall");
        const fills = [video, layer.parentElement].every((node) => {
          const { left, top, right, bottom } = node.getBoundingClientRect();
          return left < 1 && top < 1 && right > view.innerWidth - 1 && bottom > view.innerHeight - 1;
        });
        video.toggleAttribute("data-minecodex-wall", fills && time >= solid && !video.error && video.videoWidth > 0 && video.readyState > (marked ? 0 : 1));
      }
      const hidden = currentVideos.some(({ video }) => video.hasAttribute("data-minecodex-wall"));
      if (hidden === wallpaperHidden) return;
      wallpaperHidden = hidden;
      doc.dispatchEvent(new view.Event("minecodex-wall"));
    }
    const parts = view.ResizeObserver && new view.ResizeObserver(markWalls);
    function update(next, { carry = false, restartReaction = false } = {}) {
      if (disposed || updating) throw new Error("Static layer mount is unavailable");
      if (!plans.has(next)) throw new TypeError("Expected a plan from planLayers");
      updating = true;
      const budget = {
        canvases: [],
        particles: 300,
        particleLayers: 4,
        videos: [],
        companions: /* @__PURE__ */ new Set(),
        events: new AbortController(),
        mountCompanion: renderer && next.scene !== "launch" ? mountCompanion2 : null
      };
      shareCanvases(next.layers, resolveBitmap, budget);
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
      const cardMoves = [];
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
          if (entry) {
            const marker = doc.createComment("todo");
            cardMoves.push({ marker, node: entry.node });
            nextCards.set(key, entry);
            return marker;
          }
          entry = createTodoCard(doc, layer.props, widgets ? todo : null, { fonts: fonts2 });
          createdCards.push(entry);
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
          const track = target === widgets && layer.type === "todo" ? null : animation?.tracks.get(layer.id);
          const node = buildLayer(doc, layer, resolveBitmap, budget, painters, track, animation, resolveVideo, takeCard);
          if (layer === clockAboveList) {
            style(node, {
              top: "var(--minecodex-widget-top, " + layer.y + "%)",
              height: clockSpace + "px",
              width: "max(110px, " + layer.w + "%)",
              left: "min(" + layer.x + "%, calc(100% - 120px))"
            });
          } else if (target === widgets && layer.type === "todo") {
            const width = `min(420px, calc(100% - 20px), max(216px, ${layer.w}%))`;
            const space = upperList(layer) && layer.region === clockAboveList?.region ? clockSpace : 0;
            const top = `max(calc(var(--minecodex-widget-top, 0px) + ${space}px), ${layer.y}%)`;
            const paired = layer.y <= 20 && lowerBuddies.some((other) => other.region === layer.region && other.x < layer.x + layer.w && other.x + other.w > layer.x);
            const share = paired ? 0.52 : 1;
            node.style.container = "mcTodo / size";
            style(node, {
              top,
              width,
              "z-index": 1,
              left: `clamp(10px, ${layer.x}%, calc(100% - ${width} - 10px))`,
              overflow: "clip",
              "max-height": `max(0px, calc((var(--minecodex-widget-bottom, 100%) - ${top}) * ${share}))`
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
        for (const entry of budget.videos) {
          entry.previous = currentVideos.find((item) => item.layer.dataset.minecodexLayer === entry.layer.dataset.minecodexLayer && item.assetId === entry.assetId && item.blob === entry.blob);
          entry.entered = Boolean(entry.previous && (!carry || entry.previous.entered));
          const actor = actors.find(({ node }) => node === entry.layer);
          if (actor && entry.entered) actor.track.motion = { ...actor.track.motion, enter: "none" };
          const layer = next.layers.find(({ id: id2 }) => id2 === entry.layer.dataset.minecodexLayer);
          entry.solid = entry.blob.type === "video/mp4" ? (animation?.launch ? actor.track.start : 0) + solidFrom(layer, actor?.track, animation?.reactions.get(layer.id)) : Infinity;
          for (const type of ["timeupdate", "emptied", "error"]) entry.video.addEventListener(type, markWalls);
        }
        if (actors.length) {
          const animationRun = animateScene(doc, view, animation, actors, onLaunchEnd, clock, quality);
          nextStop = animationRun.stop;
          nextClock = animationRun.readClock;
        }
        nextVideos = prepareVideoPlayback(doc, budget.videos);
        nextStopClock = scheduleLiveText(doc, view, clockNodes, readTime);
        root.append(...containers);
        for (const { marker, node } of cardMoves) {
          if (marker.parentNode.moveBefore && node.isConnected && marker.isConnected) {
            marker.parentNode.moveBefore(node, marker);
            marker.remove();
          } else marker.replaceWith(node);
        }
        currentEvents?.abort();
        currentEvents = budget.events;
        for (const container of current) container.remove();
        current = containers;
        if (renderer && next.scene === "launch" && typeof root.showPopover === "function") {
          root.setAttribute("popover", "manual");
          root.showPopover();
        }
        if (playback) {
          for (const entry of budget.videos) {
            const { previous } = entry;
            delete entry.previous;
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
        parts?.disconnect();
        for (const { layer } of currentVideos) parts?.observe(layer.parentElement);
        nextVideos.sync();
        markWalls();
        releaseCanvases(currentCanvases);
        currentCanvases = budget.canvases;
        for (const [key, entry] of todoCards) if (!nextCards.has(key)) entry.dispose();
        todoCards = nextCards;
      } catch (error) {
        budget.events.abort();
        for (const entry of createdCards) entry.dispose();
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
      parts?.disconnect();
      currentVideos = [];
      if (renderer && root.hasAttribute("popover")) {
        if (root.matches(":popover-open")) root.hidePopover();
        root.removeAttribute("popover");
      }
      for (const container of current) container.remove();
      current = [];
      markWalls();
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
    const hasClock = updates.some((update) => update.minute);
    const hasCalendar = updates.some((update) => update.daily);
    let timer;
    function sync() {
      if (timer !== void 0) view.clearTimeout(timer);
      timer = void 0;
      if (doc.hidden) return;
      const now = readTime();
      const labels2 = clockLabels(now);
      for (const { paint, node } of updates) paint(node, labels2);
      const delay = hasClock ? 6e4 - now.getTime() % 6e4 : new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1) - now;
      timer = view.setTimeout(sync, delay);
    }
    sync();
    doc.addEventListener("visibilitychange", sync);
    if (hasCalendar) view.addEventListener("focus", sync);
    return () => {
      if (timer !== void 0) view.clearTimeout(timer);
      doc.removeEventListener("visibilitychange", sync);
      if (hasCalendar) view.removeEventListener("focus", sync);
    };
  }
  function animateScene(doc, view, { launch, duration }, actors, onLaunchEnd, { time: startTime, reactionStart }, quality) {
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
    for (const actor of actors) {
      const { motion: motion2, reaction: reaction2 } = actor.track;
      actor.motionEnd = reaction2 === "pulse" || motion2.speed > 0 && motion2.loop !== "none" ? Infinity : Math.max(
        reaction2 === "shake" || reaction2 === "bounce" ? reactionStart + 0.9 : 0,
        motion2.enter === "none" ? 0 : motion2.delay + motion2.ed
      );
    }
    const continuous = actors.some(({ track, layer, paint }) => track.frames || paint && (layer.type === "sprite" ? paint.live || layer.props.frames > 1 : layer.props.speed > 0));
    const motionEnd = Math.max(0, ...actors.map((actor) => actor.motionEnd));
    const particles = actors.filter(({ layer, paint }) => layer.type === "particles" && layer.props.speed > 0 && paint);
    const shareFrames = actors.some(({ layer, paint, track, motionEnd: motionEnd2 }) => track.frames || motionEnd2 === Infinity || layer.type === "sprite" && paint && (paint.live || layer.props.frames > 1));
    let level, nextParticle, nextBuddy;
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
    const render = (seconds, elapsed = seconds, drawParticles = true, drawBuddy = true) => {
      if (launch && seconds >= duration) {
        for (const { node } of actors) node.hidden = true;
        return;
      }
      readPointer();
      for (const actor of actors) {
        const { node, layer, track } = actor;
        if (launch || track.frames) applyFrame(node, layer, track, seconds, launch);
        if (node.hidden) continue;
        let paint = actor.paint;
        if (paint && (!drawParticles && layer.type === "particles" && layer.props.speed > 0 || !drawBuddy && paint.live && !paint.interacting?.())) paint = null;
        const speed = track.reaction === "speed" ? 2.6 : 1;
        if (actor.settled && !motion.matches) {
          paint?.(elapsed * speed, pointer.x);
          continue;
        }
        const body = node.firstElementChild;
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
        const dots = layer.type === "shape" && layer.props.kind === "dots";
        if (!dots) content.style.backgroundSize = m?.flow == null ? "" : "220% 220%";
        content.style.backgroundPosition = m?.flow == null ? dots ? "0 0" : "" : `${m.flow * 100}% ${30 + m.flow * 40}%`;
        actor.settled = !motion.matches && !strength && localTime >= actor.motionEnd;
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
    const needsTick = () => active() && (launch || continuous || time < motionEnd);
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
      quality?.sample(now);
      const nextLevel = quality?.level ?? "fine";
      if (level !== nextLevel) {
        level = nextLevel;
        const origin = nextPaint - paintInterval;
        nextParticle = origin + (level === "balanced" ? 1 / 20 : 1 / 15);
        nextBuddy = origin + 1 / 15;
      }
      const paintScene = time + paintTolerance >= nextPaint || !needsTick();
      const drawParticles = level === "fine" || (!shareFrames || paintScene) && time + paintTolerance >= nextParticle;
      const drawBuddy = level !== "eco" || time + paintTolerance >= nextBuddy;
      if (level !== "fine" && drawParticles) {
        const fps = level === "balanced" ? 20 : 15;
        nextParticle += (1 + Math.floor((time + paintTolerance - nextParticle) * fps)) / fps;
      }
      if (paintScene) {
        nextPaint += Math.max(1, Math.floor((time + paintTolerance - nextPaint) / paintInterval) + 1) * paintInterval;
        if (level === "eco" && drawBuddy) nextBuddy += (1 + Math.floor((time + paintTolerance - nextBuddy) * 15)) / 15;
        render(launch ? Math.min(time, duration) : time % duration, time, drawParticles, drawBuddy);
      } else if (level !== "fine" && drawParticles) {
        for (const { paint, track } of particles) paint(time * (track.reaction === "speed" ? 2.6 : 1));
      }
      if (needsTick()) frame = view.requestAnimationFrame(tick);
      else if (time >= duration) completeLaunch("completed");
    }
    function sync() {
      if (frame !== null) view.cancelAnimationFrame(frame);
      frame = null;
      last = null;
      level = void 0;
      quality?.interrupt();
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
      if (doc.hidden && !motion.matches) render(launch ? time : time % duration, time);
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
    let work = result.work;
    const { resolveBitmap, resolveVideo, lastDay, markPlayed, onHandoff, now = () => /* @__PURE__ */ new Date(), todoStore } = options;
    let context = { scene: "home", time: "day", hostState: "idle" };
    let failed;
    const same = (a, b) => a && a.scene === b.scene && a.time === b.time && a.hostState === b.hostState;
    let active;
    let launch;
    let disposed = false;
    let starting = true;
    let handedOff = false;
    function render(next, transition) {
      const plan = planAnimatedLayers(work, { ...next, now: now() });
      if (active) active.update(plan, transition);
      else active = mount(plan, root, {
        resolveBitmap,
        resolveVideo,
        readTime: now,
        todo: todoStore,
        mountCompanion: options.mountCompanion,
        quality: options.quality
      });
    }
    function validated(changes) {
      const next = { ...failed ?? context };
      for (const key of ["scene", "time", "hostState"]) {
        if (Object.hasOwn(changes, key)) next[key] = changes[key];
      }
      if (!["home", "chat"].includes(next.scene) || !["day", "night"].includes(next.time) || !["idle", "thinking", "done", "error"].includes(next.hostState)) throw new RangeError("Invalid MineCodex host context");
      return next;
    }
    function update(changes, { retry = false } = {}) {
      if (disposed) return;
      const next = validated(changes);
      if (!retry && same(failed, next)) return false;
      failed = void 0;
      if (same(context, next)) return true;
      try {
        if (active || handedOff) render(next, { carry: next.scene === context.scene, restartReaction: next.hostState !== context.hostState });
        context = next;
        return true;
      } catch (error) {
        failed = next;
        throw error;
      }
    }
    function replaceWork(nextWork) {
      if (disposed) return false;
      const previous = work;
      const next = failed ?? context;
      work = nextWork;
      try {
        if (active || handedOff) render(next, { carry: next.scene === context.scene });
        context = next;
        failed = void 0;
        return true;
      } catch (error) {
        work = previous;
        throw error;
      }
    }
    function dispose() {
      if (disposed) return;
      disposed = true;
      launch?.dispose();
      active?.unmount();
      if (!starting && !active) options.releaseOpening?.();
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
          handedOff = true;
          try {
            render(context);
          } catch (error) {
            if (starting) throw error;
            failed = context;
            options.onError?.(error);
          }
          options.releaseOpening?.();
          onHandoff?.(outcome);
        }
      });
    } catch (error) {
      dispose();
      throw error;
    }
    starting = false;
    return Object.freeze({ update, replaceWork, dispose });
  }

  // engine/minecodex/chat-state.mjs
  function readActiveChatKey(document2) {
    const rows = document2.querySelectorAll('aside [data-app-action-sidebar-thread-id][aria-current="page"]');
    const keys = new Set([...rows].map((row) => row.getAttribute("data-app-action-sidebar-thread-id")).filter(Boolean));
    return keys.size === 1 ? keys.values().next().value : void 0;
  }
  var quotaNoticeText = /^(?:error:\s*)?(?:you(?:['’]ve| have) (?:hit|reached) your usage limit\b|(?:你|您)?(?:已)?(?:达到|用完)(?:了)?(?:本次|当前|你的|您的)?(?:Codex\s*|Token\s*)?(?:使用)?(?:额度|上限)|(?:Codex\s*|Token\s*)?(?:使用)?额度(?:已耗尽|已用完))/iu;
  var userMessage = '[data-local-conversation-user-anchor], [data-message-author-role="user"]';
  var messageBody = '[data-local-conversation-user-anchor],[data-local-conversation-final-assistant],[data-message-author-role="user"],[data-message-author-role="assistant"]';
  var followUpLabel = /^(?:queue|steer|排队|引导|加入佇列|引導)$/i;
  var isFollowUpButton = (button) => followUpLabel.test(button.getAttribute("aria-label") ?? "") && !button.textContent.trim();
  function readChatSignals(shell, chat, composerSelector, visible, detectQuota = false) {
    const composers = [...shell.querySelectorAll(composerSelector)].filter(visible);
    if (composers.length !== 1) return null;
    const [composer] = composers;
    const buttons = [...composer.querySelectorAll('button, [role="button"]')].filter(visible);
    const stop = buttons.some((button) => !button.matches(':disabled,[aria-disabled="true"]') && ["data-testid", "aria-label", "title"].some((attribute) => /^(?:(?:composer[-_])?stop(?:[-_]button)?|stop (?:generating|response|generation)|停止(?:生成|响应)?)$/i.test(button.getAttribute(attribute) ?? "")));
    const finalMarkers = [...chat.querySelectorAll("[data-local-conversation-final-assistant]")].filter(visible);
    const quotaNotice = detectQuota ? [...shell.querySelectorAll('[role="alert"]')].find((alert) => visible(alert) && (chat.contains(alert) || composer.contains(alert)) && !alert.closest(messageBody) && quotaNoticeText.test(alert.textContent.trim())) ?? null : null;
    return {
      composer,
      stop,
      followUp: !stop && buttons.some(isFollowUpButton),
      userCount: [...chat.querySelectorAll(userMessage)].filter(visible).length,
      finalCount: finalMarkers.length,
      finalMarker: finalMarkers.at(-1) ?? null,
      quotaNotice
    };
  }
  function createChatStateObserver() {
    let generation;
    let previous;
    let state = "idle";
    return (signals) => {
      if (!signals || previous?.composer !== signals.composer) {
        generation = previous = void 0;
        state = "idle";
        if (!signals) return state;
      }
      if (generation?.first && signals.userCount > 1) generation = void 0;
      if (signals.stop) {
        if (!generation) {
          if (previous && !previous.stop && !previous.followUp) generation = previous;
          else if (signals.userCount === 1 && !signals.finalCount) generation = { ...signals, first: true };
        }
        state = "thinking";
      } else if (signals.followUp && state === "thinking") {
      } else if (previous && signals.quotaNotice && (signals.quotaNotice !== (generation ?? previous).quotaNotice || state === "error")) {
        state = "error";
        generation = void 0;
      } else if (generation) {
        state = signals.finalCount > generation.finalCount && signals.finalMarker !== generation.finalMarker && !(generation.first && signals.finalCount > 1) ? "done" : "idle";
        generation = void 0;
      } else if (state !== "done") {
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
  var sendLabel = /^(?:(?:composer[-_])?(?:send|submit)(?:[-_]button)?|send message|发送(?:消息)?|傳送(?:訊息)?)$/i;
  var stopLabel = /^(?:(?:composer[-_])?stop(?:[-_]button)?|stop (?:generating|response|generation)|停止(?:生成|响应)?)$/i;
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
    let button, icon, composer, pending, effect;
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
      if (button?.contains(event.target) && event.button === 0) expectSend(event);
    }
    function observeKey(event) {
      if (event.key !== "Enter" || event.repeat || event.isComposing || event.shiftKey || event.altKey) return;
      if (composer?.contains(event.target.closest?.('textarea, [contenteditable="true"]') ?? null)) expectSend(event);
    }
    function expectSend(event) {
      if (props.feedback === "none" || !icon || !button || !event.isTrusted || button.matches(':disabled,[aria-disabled="true"]')) return;
      pending = {
        rect: icon.getBoundingClientRect(),
        count: lastCount,
        stop: lastStop || isFollowUpButton(button),
        until: view.performance.now() + 1600
      };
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
      const candidates = [...controls].filter((control) => (matchesLabel(control, sendLabel) || isFollowUpButton(control)) && !matchesLabel(control, stopLabel));
      const next = candidates.length === 1 ? candidates[0] : void 0;
      const nativeGlyphs = next?.querySelectorAll("svg");
      const nextIcon = nativeGlyphs?.length === 1 ? nativeGlyphs[0] : void 0;
      if (icon !== nextIcon || button !== next || nextIcon && !nextIcon.hasAttribute("data-minecodex-send-glyph")) {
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
      composer = next && wrappers.find((wrapper) => wrapper.contains(next));
      lastCount = chat ? [...chat.querySelectorAll(userMessage)].filter(visible).length : 0;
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
    doc.addEventListener("keydown", observeKey, { capture: true, passive: true });
    motion.addEventListener("change", cancelReducedMotion);
    function reset() {
      restoreIcon();
      button = icon = composer = pending = void 0;
      lastCount = 0;
      lastStop = false;
      clearEffect();
    }
    return { refresh, reset, dispose() {
      reset();
      doc.removeEventListener("click", observeClick, true);
      doc.removeEventListener("keydown", observeKey, true);
      motion.removeEventListener("change", cancelReducedMotion);
      doc.removeEventListener("visibilitychange", cancelReducedMotion);
    } };
  }

  // prototypes/minecodex-host/buddy-art.js
  (function(root) {
    "use strict";
    const models = [
      {
        key: "shinobu",
        size: [366, 440],
        anchor: ".420,.580,.070,.060;.690,.580,.065,.060",
        skin: "#fff8e9",
        seam: "M0 336L99 333L120 328L134 321L115 299C156 325 238 323 288 282L306 326H366",
        join: "M111 304L117 290L162 292L245 290L289 267L300 312L277 316L220 320L158 320L132 325Z",
        neck: [201, 309, 47, "#373242"],
        feet: [140, 189, 236, 394],
        eyes: [[154, 255, 26, 27], [252, 251, 23, 27]],
        mask: "M106 245L113 241L155 217L185 217L186 255Q183 300 134 282L123 261L110 256Z M225 220L253 210L274 218L284 233L295 235L293 243L281 257L274 278Q234 292 225 267Z",
        iris: ["#282242", "#67528f", "#c6a4df"],
        ink: "#271c35",
        lash: 2,
        mouth: [208, 291, 13, 12],
        blush: [[145, 283], [263, 280]],
        tempo: 1.03,
        motif: "wings",
        jaw: "M115 299C156 325 238 323 288 282"
      },
      {
        key: "rengoku",
        size: [436, 440],
        anchor: ".415,.540,.060,.055;.670,.540,.055,.055",
        skin: "#f7eee2",
        seam: "M0 373L90 370L104 340L120 317L148 317L139 303L163 297L142 278C186 312 282 315 326 276L304 295L334 316L348 330L361 368L436 382",
        join: "M104 336L127 280L153 260L300 257L323 280L340 315L306 304L263 311L188 309L130 322Z",
        neck: [239, 300, 77, "#462e2b"],
        feet: [150, 227, 300, 401],
        eyes: [[185, 237, 26, 29], [294, 234, 25, 29]],
        mask: "M125 196L192 195L217 209Q227 282 173 268L157 259L164 256L142 229L128 219Z M258 207L323 192L349 200L344 214L331 231Q323 273 291 266L263 256Z",
        brows: "M131 191L158 150Q199 156 218 203L208 206L163 199Z M259 201L308 150L342 165L343 193L282 204Z",
        iris: ["#673126", "#c14f29", "#ffe191"],
        ink: "#211216",
        rings: true,
        mouth: [245, 285, 17, 14],
        dot: true,
        blush: [[176, 271], [307, 268]],
        tempo: 1.14,
        motif: "embers",
        jaw: "M142 278C186 312 282 315 326 276"
      },
      {
        key: "giyu",
        size: [440, 437],
        anchor: ".400,.550,.065,.052;.660,.550,.065,.052",
        skin: "#fbf6eb",
        seam: "M0 388L108 371L129 352L163 323L182 301L149 288C192 322 278 318 332 283L265 307L305 332L368 370H440",
        join: "M123 353Q123 309 168 287L292 283L303 315L296 328L260 318L183 319L150 341Q138 350 123 353Z",
        neck: [222, 306, 73, "#27303c"],
        feet: [157, 224, 295, 397],
        eyes: [[177, 243, 29, 29], [290, 243, 28, 29]],
        mask: "M132 219L151 204L189 209L209 211L221 241L206 275L160 276L149 262L144 252Z M258 223L277 215L311 209L328 215L340 222L329 252L309 277L267 277Z",
        iris: ["#172044", "#334f92", "#84aeef"],
        ink: "#171621",
        calm: true,
        mouth: [236, 285, 14, 13],
        dot: true,
        blush: [[175, 276], [299, 276]],
        tempo: 0.86,
        motif: "water",
        jaw: "M150 288C192 322 278 318 332 283"
      },
      {
        key: "mitsuri",
        size: [411, 440],
        anchor: ".485,.452,.066,.060;.735,.452,.064,.060",
        skin: "#fff7e9",
        seam: "M0 379L65 377L84 366L116 341L128 339Q151 311 198 274L149 250C194 284 275 292 335 243L354 240L359 258L349 276L340 281L343 340L360 365L366 386H411",
        join: "M122 341Q121 302 185 251L210 249L327 221Q367 210 363 250L359 296L350 332L330 317L313 277L193 287L146 328Q130 341 122 341Z",
        neck: [250, 274, 68, "#50302f"],
        feet: [175, 240, 297, 378],
        eyes: [[198, 205, 24, 26], [295, 204, 21, 25]],
        mask: "M157 187L163 173L176 174L181 158L219 153L222 175L233 184L224 229L179 237L163 216Z M271 181L283 154L308 153L319 163L320 175L329 181L331 196L321 225L282 235L270 214Z",
        iris: ["#577333", "#a0bf72", "#f2fbc2"],
        ink: "#281820",
        lash: 2,
        mouth: [251, 248, 16, 18],
        grin: "M231 237L273 238L269 256Q255 278 236 270Q228 256 231 237Z",
        blush: [[188, 233], [310, 229]],
        tempo: 1.08,
        motif: "hearts",
        jaw: "M151 250C194 284 275 292 335 243"
      },
      {
        key: "muichiro",
        size: [403, 440],
        anchor: ".430,.485,.070,.060;.695,.485,.060,.060",
        skin: "#fff9eb",
        seam: "M0 404L104 390L112 378L106 360Q103 346 122 347L143 338L151 344Q166 318 156 306L177 295L148 279Q226 323 315 269L278 290L300 311L306 349L300 382L403 402",
        join: "M104 367L103 322L143 284L294 258L310 299L314 326L281 315L184 311L164 346L134 361Z",
        neck: [222, 296, 70, "#342c32"],
        feet: [151, 216, 278, 392],
        eyes: [[174, 223, 28, 28], [281, 224, 25, 28]],
        mask: "M126 203L136 202L152 183L183 180L204 187L210 207L198 248L171 256L142 243L132 223L127 224Z M252 195L268 187L288 183L303 191L326 211L317 228L301 251L272 256L252 236Z",
        iris: ["#284553", "#68a5b7", "#baf3ea"],
        ink: "#2a1a19",
        mouth: [236, 273, 13, 11],
        dot: true,
        blush: [[164, 255], [291, 255]],
        tempo: 0.78,
        motif: "mist",
        jaw: "M149 279Q226 323 315 269"
      },
      {
        key: "obanai",
        size: [395, 440],
        anchor: ".400,.522,.068,.062;.670,.522,.064,.062",
        skin: "#fffdf2",
        seam: "M0 354L119 349L135 339L131 322L129 305L137 297L118 287Q206 345 298 286L279 298L284 320L272 340L305 355H395",
        join: "M116 340L124 285L290 276L297 342L275 356L139 356Z",
        neck: [213, 313, 88, "#f9f7f5"],
        feet: [148, 206, 270, 398],
        eyes: [[161, 240, 23, 22], [263, 240, 23, 22]],
        mask: "M123 207L156 198L181 202L190 214L191 258L141 269L128 243Z M242 210L269 200L296 204L298 243L282 268L245 261L235 240Z",
        iris: ["#08433e", "#109c95", "#76eee2"],
        other: ["#99532a", "#e8a839", "#fff09e"],
        ink: "#1b1920",
        calm: true,
        blush: [[151, 256], [274, 256]],
        tempo: 0.93,
        motif: "orbit",
        jaw: "M133 295Q206 334 285 294"
      },
      {
        key: "tengen",
        size: [323, 440],
        anchor: ".330,.460,.068,.049;.650,.460,.070,.049",
        skin: "#ffeedd",
        seam: "M0 248H51L62 245C102 283 218 280 253 243L268 249H323",
        join: "M113 267Q158 234 202 267C201 281 114 281 113 267Z",
        neck: [158, 266, 85, "#202434"],
        feet: [88, 160, 230, 390],
        eyes: [[111, 208, 22, 21], [207, 208, 22, 21]],
        mask: "M69 182L89 176L111 179L123 190L137 203L130 230L97 233L78 216Z M179 204L190 187L210 180L239 177L242 189L227 217L214 229L188 227Z",
        iris: ["#592542", "#9d366c", "#ff95b5"],
        ink: "#321425",
        collar: "#272735",
        mouth: [158, 246, 14, 12],
        grin: "M140 237L176 236Q173 267 151 260Q141 254 140 237Z",
        blush: [[96, 229], [218, 228]],
        tempo: 1.12,
        motif: "gems",
        jaw: "M66 245C102 283 218 280 251 243"
      },
      {
        key: "sanemi",
        size: [382, 440],
        anchor: ".300,.520,.072,.062;.580,.520,.078,.062",
        skin: "#f8eee3",
        seam: "M0 308L98 298L118 293Q187 321 244 284L261 303L275 309H382",
        join: "M128 306L140 276L236 266L255 284L253 301L232 301L210 306L174 312L135 309Z",
        neck: [195, 294, 45, "#bd8372"],
        feet: [122, 188, 249, 399],
        eyes: [[127, 238, 22, 22], [220, 238, 23, 22]],
        mask: "M87 215L108 211L133 213L152 228L148 245L135 265L105 260L94 250Z M185 228L200 214L244 207L263 213L256 235L241 261L205 267L184 247Z",
        iris: ["#392f48", "#786594", "#ccb5ec"],
        ink: "#201822",
        stern: true,
        fineBrows: "M95 194Q120 192 149 211L146 220Q121 203 95 199Z M188 214Q219 194 251 190L253 196Q225 201 190 220Z",
        mouth: [167, 285, 12, 9],
        dot: true,
        blush: [[130, 256], [225, 258]],
        tempo: 1.02,
        motif: "gust",
        jaw: "M118 293Q187 321 244 284"
      },
      {
        key: "gyomei",
        size: [330, 440],
        anchor: ".305,.465,.075,.042;.640,.465,.080,.042",
        skin: "#ffe5d1",
        seam: "M0 262L62 258L76 242C98 276 234 282 258 244L265 257L330 264",
        join: "M69 255Q76 219 168 222Q246 222 263 254C216 278 122 283 69 255Z",
        neck: [165, 267, 88, "#74383c"],
        feet: [91, 165, 238, 396],
        eyes: [[111, 209, 29, 18], [217, 209, 29, 18]],
        mask: "M72 190L108 181L155 203L153 239L131 230L120 254L107 257L101 230L85 217Z M180 215L207 186L253 180L262 193L249 216L229 231L225 257L211 257L206 232L182 225Z",
        brows: "M70 170L84 151L108 150L159 155L160 193L104 186L81 181Z M171 155L219 149L249 151L264 177L220 185L174 193Z",
        ink: "#291d1a",
        collar: "#542830",
        stern: true,
        mouth: [166, 246, 13, 11],
        dot: true,
        blush: [[108, 229], [223, 229]],
        tempo: 0.79,
        motif: "stone",
        jaw: "M76 242C98 276 234 282 258 244"
      }
    ];
    const sleeves = {
      shinobu: [{
        box: [213, 287, 312, 416],
        joint: [225, 322],
        grip: [280, 310],
        side: 1,
        arc: 0.158,
        mask: "M215 314L247 306L267 291L298 288L310 323L305 376L282 414L239 412L230 396L229 359Z",
        back: "M209 315L225 314Q237 367 234 394L220 401L207 373Z"
      }],
      rengoku: [{
        box: [94, 283, 204, 397],
        joint: [190, 307],
        grip: [131, 362],
        side: -1,
        arc: 0.125,
        mask: "M171 291L196 295Q189 340 163 395Q136 390 124 380L102 377L94 362L106 332L119 317L149 321L149 307Z",
        back: "M125 323L178 295L203 295L178 387L153 397L101 378L100 357Z",
        lining: "#87423c"
      }, {
        box: [272, 289, 353, 395],
        joint: [282, 309],
        grip: [330, 361],
        side: 1,
        arc: -0.14,
        mask: "M272 297L304 295L320 305L349 329L353 359L341 371L316 380L302 394L287 356Z",
        back: "M266 296L309 298L347 343L337 372L295 398L284 372Z",
        lining: "#87423c"
      }],
      giyu: [{
        box: [106, 299, 201, 413],
        joint: [192, 322],
        grip: [133, 376],
        side: -1,
        arc: 0.114,
        mask: "M189 303L199 309L194 406L131 412L112 391L108 355L145 320L176 305Z",
        back: "M155 329L202 302L207 387L200 404L155 402L151 378Z"
      }, {
        box: [248, 302, 339, 413],
        joint: [259, 324],
        grip: [309, 373],
        side: 1,
        arc: -0.12,
        mask: "M250 310L268 303L309 319L336 354L324 390L298 412L265 405Z",
        back: "M245 309L281 316Q291 364 291 403L258 404Z"
      }],
      mitsuri: [{
        box: [268, 249, 355, 354],
        joint: [279, 283],
        grip: [326, 310],
        side: 1,
        arc: -0.095,
        mask: "M270 278L316 257L332 252L353 266L353 349L311 352L294 339L288 300Z",
        back: "M266 282L311 263L338 306L316 341L294 353L276 333Z"
      }],
      muichiro: [{
        box: [237, 287, 310, 387],
        joint: [246, 341],
        grip: [271, 311],
        side: 1,
        arc: 0.195,
        mask: "M239 302L258 291L278 293L293 303L306 330L305 378L293 384L272 375L255 357Z",
        back: "M235 298L295 303L312 345L309 375Q297 389 277 382L241 360Z",
        lining: "#26393f"
      }],
      obanai: [{
        box: [91, 325, 166, 401],
        joint: [156, 326],
        grip: [119, 373],
        side: -1,
        arc: 0.2,
        mask: "M137 327L163 334L150 399L108 397L92 379L101 340Z",
        back: "M136 326L169 332L156 389Q138 392 128 384Z"
      }, {
        box: [240, 326, 316, 401],
        joint: [250, 329],
        grip: [287, 374],
        side: 1,
        arc: -0.2,
        mask: "M242 337L271 327L307 338L315 374L297 396L258 399Z",
        back: "M236 334L271 327L282 384Q271 393 251 391Z"
      }],
      tengen: [{
        box: [42, 270, 132, 370],
        joint: [118, 283],
        grip: [69, 345],
        side: -1,
        arc: 0.135,
        mask: "M118 271L130 271L106 345L87 369L54 360L44 335L50 316L73 299L87 281Z",
        back: "M81 295L128 275L114 350L80 377L75 374L65 338Z",
        lining: "#e4dfe5"
      }, {
        box: [187, 269, 274, 372],
        joint: [195, 283],
        grip: [245, 344],
        side: 1,
        arc: -0.135,
        mask: "M187 271L202 271L229 279L253 299L271 334L251 362L231 371L205 347Z",
        back: "M189 275L236 289L248 345L244 372L205 348Z",
        lining: "#e4dfe5"
      }],
      sanemi: [{
        box: [91, 296, 164, 380],
        joint: [149, 337],
        grip: [119, 325],
        side: -1,
        arc: -0.19,
        mask: "M99 314L109 301L134 297L162 301L141 360L126 374L98 376L93 348Z",
        back: "M114 311L162 306L146 363L122 384L109 380Z"
      }],
      gyomei: [{
        box: [111, 271, 222, 345],
        joint: [166, 304],
        grip: [166, 311],
        side: 0,
        arc: 0,
        mask: "M115 294L138 286L151 273L180 273L190 285L222 296L220 330L204 344L178 336L154 336L124 344L112 329Z",
        back: "M109 290L155 268L187 268L225 289L221 346L112 346Z"
      }]
    };
    const mix = (a, b, t) => a + (b - a) * t;
    const PI = Math.PI;
    function disc(x, u, v, rx, ry, fill) {
      x.fillStyle = fill;
      x.beginPath();
      x.ellipse(u, v, rx, ry, 0, 0, 2 * PI);
      x.fill();
    }
    function gradient(x, top, bottom, colors) {
      const g = x.createLinearGradient(0, top, 0, bottom);
      colors.forEach((c, i) => g.addColorStop(i / (colors.length - 1), c));
      return g;
    }
    function cut(doc, left, top, right, bottom, draw2) {
      const canvas = doc.createElement("canvas");
      canvas.width = right - left;
      canvas.height = bottom - top;
      const x = canvas.getContext("2d", { willReadFrequently: true });
      x.translate(-left, -top);
      draw2(x);
      const data = x.getImageData(0, 0, canvas.width, canvas.height).data;
      const alpha = new Uint8Array(data.length / 4);
      for (let k = 0; k < alpha.length; k++) alpha[k] = data[k * 4 + 3];
      return { canvas, left, top, alpha };
    }
    function beadStrand(doc, u) {
      return cut(doc, u - 15, 240, u + 15, 294, (x) => {
        for (const v of [257, 279]) {
          disc(x, u, v, 13, 13.6, "#0e0d10");
          disc(x, u, v, 9.4, 9.6, "#cde2ed");
          x.beginPath();
          x.ellipse(u - 3, v - 4, 6.2, 3.8, -0.83, 0, 2 * PI);
          x.fillStyle = "#fffffff2";
          x.fill();
        }
      });
    }
    function lineBehindBeads(x) {
      x.globalCompositeOperation = "destination-out";
      for (const u of [63, 251]) {
        for (const v of [257, 279]) disc(x, u, v, 14.3, 14.6, "#000");
      }
      x.globalCompositeOperation = "destination-over";
      for (const [path, fill, outline] of [
        ["M27 274L48 251L85 288L59 308Z M230 288L266 252L286 275L254 315Z", "#953948", true],
        ["M45 253L128 255L80 295Z M270 253L190 255L235 295Z", "#f8f7f7", false]
      ]) {
        const patch = new Path2D(path);
        x.fillStyle = fill;
        x.fill(patch);
        x.strokeStyle = "#14131b";
        x.lineWidth = 6;
        x.lineJoin = "round";
        if (outline) x.stroke(patch);
      }
    }
    function identify(width, height, eyes) {
      if (typeof eyes !== "string") return null;
      const points = eyes.split(";").slice(0, 2).map((pair) => pair.split(",").map(Number));
      if (points.length !== 2 || points.some((p) => p.length !== 4 || p.some((v) => !(v > 0 && v < 1)))) return null;
      const anchor = points.map((p) => p.map((v) => v.toFixed(3).slice(1)).join(",")).join(";");
      return models.find((m) => m.size[0] === width && m.size[1] === height && m.anchor === anchor);
    }
    function prepare(src, model) {
      if (!model) return null;
      const [w, h] = model.size;
      const [nx, ny, width, color2] = model.neck;
      const [a, b, c, y] = model.feet;
      const seam = new Path2D(model.seam + "V0H0Z");
      function piece(left, top, right, bottom, decorate) {
        return cut(src.ownerDocument, left, top, right, bottom, (x) => {
          x.drawImage(src, 0, 0);
          decorate?.(x);
        });
      }
      const head = piece(0, 0, w, h, (x) => {
        x.globalCompositeOperation = "destination-in";
        x.fill(seam);
        x.globalCompositeOperation = "source-atop";
        x.fillStyle = model.skin;
        x.shadowBlur = 4;
        x.shadowColor = model.skin;
        x.fill(new Path2D(model.mask));
        if (model.brows) x.fill(new Path2D(model.brows));
        if (model.grin) x.fill(new Path2D(model.grin));
        if (model.fineBrows) x.fill(new Path2D(model.fineBrows));
        x.shadowBlur = 0;
        for (const [cx, cy] of model.blush) {
          const tint = x.createRadialGradient(cx, cy, 4, cx, cy, 33);
          tint.addColorStop(0, "#ffab9460");
          tint.addColorStop(1, "#ffb69d00");
          disc(x, cx, cy, 33, 33, tint);
        }
        x.strokeStyle = model.key === "rengoku" ? "#6e4234" : "#19161d";
        x.lineCap = "round";
        x.lineWidth = 9;
        x.stroke(new Path2D(model.jaw));
        if (model.mouth && !model.grin) {
          const [x0, y0, r] = model.mouth;
          disc(x, x0, y0, r + 2, 7, model.skin);
        }
      });
      const beads = model.key === "tengen" ? [63, 251].map((u) => beadStrand(src.ownerDocument, u)) : [];
      const arms = [];
      const body = piece(0, ny - 44, w, h, (x) => {
        x.globalCompositeOperation = "destination-out";
        x.fill(seam);
        x.lineCap = "round";
        x.lineWidth = beads.length ? 12 : 6;
        x.stroke(new Path2D(model.jaw));
        x.clearRect(a, y + 5, c - a, h - y);
        if (beads.length) lineBehindBeads(x);
        x.globalCompositeOperation = "destination-over";
        const bridge = new Path2D(model.join);
        x.fillStyle = model.collar || model.ink;
        x.fill(bridge);
        disc(x, nx, ny + 2, width * 0.5, 18, color2);
        x.lineWidth = 5;
        x.strokeStyle = "#201b24";
        x.stroke();
        for (const spec of sleeves[model.key] || []) {
          const path = new Path2D(spec.mask);
          const part = cut(src.ownerDocument, ...spec.box, (ctx) => {
            ctx.clip(path);
            ctx.drawImage(x.canvas, 0, ny - 44);
          });
          arms.push({ spec, part });
          x.globalCompositeOperation = "destination-out";
          x.fill(path);
          x.globalCompositeOperation = "destination-over";
          const lining = new Path2D(spec.back);
          x.fillStyle = spec.lining || "#2d2935";
          x.fill(lining);
          x.strokeStyle = "#19151e";
          x.lineWidth = 5;
          x.lineJoin = "round";
          x.stroke(lining);
        }
        x.fillStyle = model.collar || model.ink;
        x.fill(bridge);
      });
      const feet = [piece(a, y - 1, b, h), piece(b, y - 1, c, h)];
      return { model, head, body, feet, arms, beads, parts: [head, body, ...feet, ...beads, ...arms.map((a2) => a2.part)] };
    }
    function eye(x, m, index, f) {
      const [cx, cy, rx, ry] = m.eyes[index];
      const side = index ? 1 : -1;
      const smile = f.smile, sleep = f.sleep;
      const lift = m.stern && f.wink < 0.01 ? Math.min(1, Math.max(0, (smile - 0.4) / 0.32)) : 0;
      const close = Math.max(f.shut, index === f.winkSide ? f.wink : 0, lift * lift * (3 - 2 * lift));
      const open = 1 - close;
      const color2 = m.ink || "#231d27";
      x.save();
      x.translate(cx, cy);
      x.scale(side * rx, ry);
      const inner = mix((m.stern ? -0.24 : -0.68) + f.concern * 0.18, 0.28, close);
      const outer = mix(-0.8 - f.surprise * 0.13, 0.21, close);
      const high = mix((m.calm ? -1.02 : -1.36) - f.surprise * 0.15, 0.68 - Math.max(smile, index === f.winkSide ? f.wink : 0) * (m.stern ? 1.61 : 1.35) + sleep * 0.07, close);
      const w = mix(1.15, 0.99, close);
      const dx = mix(w, w / 3, close);
      const bottomIn = mix(1.56, (inner + 2 * high) / 3, close);
      const bottomOut = mix(1.56, (outer + 2 * high) / 3, close);
      const lid = () => {
        x.beginPath();
        x.moveTo(-w, inner);
        x.quadraticCurveTo(0, high, w, outer);
      };
      if (open > 0.01) {
        x.save();
        lid();
        x.bezierCurveTo(dx, bottomOut, -dx, bottomIn, -w, inner);
        x.clip();
        x.fillStyle = "#fffdfa";
        x.fillRect(-1.5, -1.7, 3, 3.2);
        if (m.iris) {
          const ink = index && m.other || m.iris;
          const ix = side * f.lookX * 0.18, iy = f.lookY * 0.105;
          x.save();
          x.translate(ix, iy);
          if (m.rings) {
            disc(x, 0, 0, 1, 1, ink[0]);
            disc(x, 0, 0, 0.8, 0.78, ink[2]);
            disc(x, 0, 0, 0.55, 0.54, ink[1]);
            disc(x, 0, 0, 0.33, 0.32, ink[2]);
            disc(x, 0, 0, 0.22, 0.22, ink[1]);
          } else {
            disc(x, 0, 0, 1, 1, ink[0]);
            disc(x, 0, 0.025, 0.93, 0.92, gradient(x, -0.7, 1, ink));
            disc(x, 0, -0.17, 0.65, 0.7, ink[0] + "9c");
            disc(x, 0, 0.53, 0.65, 0.31, ink[2] + "bb");
          }
          disc(x, -0.21 * side, -0.35, m.rings ? 0.16 : 0.34, m.rings ? 0.18 : 0.36, "#fffefd");
          disc(x, 0.46 * side, 0.38, 0.115, 0.12, "#fffdf1d9");
          x.restore();
        } else {
          x.fillStyle = gradient(x, -1, 0.6, ["#b7b3c3", "#fffdf7"]);
          x.fillRect(-1.5, -1.5, 3, 3);
        }
        x.restore();
      }
      const weight = mix(0.36, 0.25, close);
      lid();
      x.lineTo(w + (m.lash ? 0.38 : 0.16), outer - 0.19);
      x.quadraticCurveTo(w + 0.12, outer + 0.13, w - 0.06, outer + weight * 0.53);
      x.quadraticCurveTo(0.02, high + weight * 1.54, -w + 0.09, inner + weight * 0.52);
      x.quadraticCurveTo(-w - 0.08, inner + weight * 0.32, -w, inner);
      x.fillStyle = color2;
      x.fill();
      if (m.lash) {
        const y = 0.04 * inner + 0.32 * high + 0.64 * outer;
        x.beginPath();
        x.moveTo(w * 0.44, y + 0.07);
        x.quadraticCurveTo(w * 0.7, y, w * 0.9, y - 0.28);
        x.quadraticCurveTo(w * 0.88, y + 0.02, w * 0.75, y + 0.17);
        x.fill();
      }
      x.restore();
    }
    function face(x, m, f) {
      const happy = f.smile, surprise = f.surprise;
      if (happy + f.wink + surprise > 0.01) {
        for (const [cx, cy] of m.blush) {
          x.save();
          x.translate(cx, cy);
          x.scale(1, 0.54);
          x.globalAlpha = Math.min(0.6, happy * 0.52 + f.wink * 0.24 + surprise * 0.2);
          const g = x.createRadialGradient(0, 0, 0, 0, 0, 31);
          g.addColorStop(0, "#fa7374");
          g.addColorStop(1, "#ff887700");
          disc(x, 0, 0, 31, 31, g);
          x.restore();
        }
      }
      if (m.fineBrows) {
        const soften = Math.max(f.smile, f.sleep) + f.concern * 0.5;
        x.fillStyle = m.ink;
        for (const side of [-1, 1]) {
          x.save();
          x.translate(side < 0 ? 146 : 191, 215 - 7 * soften);
          x.scale(side < 0 ? -1 : 1.15, 1);
          x.rotate(0.19 * soften);
          x.beginPath();
          x.moveTo(0, 0);
          x.quadraticCurveTo(20, -15, 51, -20);
          x.quadraticCurveTo(24, -13, 3, 4);
          x.quadraticCurveTo(-1, 5, 0, 0);
          x.fill();
          x.restore();
        }
      }
      if (m.brows) {
        for (const s of [-1, 1]) {
          const strong = m.key === "rengoku";
          x.save();
          x.translate(...strong ? [243, 182] : [166, 167]);
          x.scale(s, 1);
          x.translate(20, 12 - 7 * (happy + surprise));
          x.rotate((strong ? -0.1 : 0) + 0.22 * happy + 0.32 * f.concern);
          x.beginPath();
          x.moveTo(0, 0);
          x.quadraticCurveTo(27, -26, 48, -27);
          if (strong) {
            x.lineTo(60, -36);
            x.lineTo(59, -24);
            x.quadraticCurveTo(72, -21, 76, -14);
            x.quadraticCurveTo(48, -20, 0, 6);
          } else {
            x.quadraticCurveTo(68, -24, 74, -7);
            x.lineTo(49, -14);
            x.lineTo(14, 6);
            x.quadraticCurveTo(6, 9, 0, 0);
          }
          x.fillStyle = m.ink;
          x.fill();
          x.restore();
        }
      }
      eye(x, m, 0, f);
      eye(x, m, 1, f);
      if (m.key === "gyomei") {
        x.save();
        x.globalAlpha = (1 - Math.max(happy, f.shut, f.wink)) * 0.9;
        for (const cx of [114, 218]) {
          x.save();
          x.translate(cx, 224 + f.concern * 2);
          x.scale(1, 0.88 + f.concern * 0.22);
          x.beginPath();
          x.moveTo(-9, 0);
          x.bezierCurveTo(-10, 7, -2, 7, -5, 17);
          x.bezierCurveTo(-14, 38, 14, 38, 5, 17);
          x.bezierCurveTo(0, 7, 10, 8, 9, 0);
          x.fillStyle = gradient(x, 0, 30, ["#fdfefb", "#c8e1f5", "#faffff"]);
          x.fill();
          x.lineWidth = 1.65;
          x.strokeStyle = "#8ba4b783";
          x.stroke();
          disc(x, -2, 21, 2, 4, "#fff");
          x.restore();
        }
        x.restore();
      }
      if (!m.mouth) return;
      const [u, v, w, h] = m.mouth;
      const smile = Math.max(0, happy - 0.38 * f.concern);
      const surpriseWeight = surprise * (1 - smile);
      const base = m.grin ? 0.56 * (1 - f.sleep) * (1 - f.concern) : 0;
      const amount = mix(base + (1 - base) * smile, 0.94, surpriseWeight);
      const resting = m.dot ? 1.25 : 0.78 * w;
      const width = mix(mix(resting, 1.09 * w, Math.sqrt(amount)), w * 0.42, surpriseWeight);
      const opening = h * amount;
      const curve = mix(m.dot ? 0 : 6, 2, amount) - f.concern * 7 - surpriseWeight * h;
      const lift = smile * 4 + 2 * surpriseWeight;
      x.save();
      x.translate(u, v - lift);
      x.lineWidth = m.dot ? mix(4.5, 3.3, amount) : 3.3;
      x.strokeStyle = "#773e3b";
      x.lineJoin = x.lineCap = "round";
      x.beginPath();
      x.moveTo(-width, 0);
      x.quadraticCurveTo(0, curve, width, 0);
      if (opening > 0.1) {
        const height = curve * 0.67 + opening * 1.4;
        x.bezierCurveTo(width * 0.85, height, -width * 0.84, height, -width, 0);
        x.closePath();
        x.fillStyle = "#8d3a46";
        x.fill();
        x.stroke();
        x.save();
        x.clip();
        disc(x, 0, opening * 1.08 + curve * 0.53, width * 0.79, opening * 0.58, "#ff9a8e");
        if (m.grin) disc(x, 0, curve * 0.3, width * 0.93, opening * 0.31, "#fffaf2");
        x.restore();
      } else x.stroke();
      x.restore();
    }
    function dango(doc, o) {
      if (o.builtin !== "slime" || o.pixel || o.cols !== 8 || o.rows !== 9 || o.frames !== 6 || o.rowIdle !== 0 || o.rowThinking !== 7 || o.rowDone !== 3 || o.rowError !== 5) return null;
      const model = { key: "slime", tempo: 1.1, motif: "petal", size: [360, 354] };
      const rim = "#893c58";
      function shape(x, path, fill, stroke = rim, width = 6) {
        const p = new Path2D(path);
        x.fillStyle = fill;
        x.fill(p);
        if (stroke) {
          x.lineWidth = width;
          x.strokeStyle = stroke;
          x.lineJoin = x.lineCap = "round";
          x.stroke(p);
        }
      }
      const head = cut(doc, 20, 70, 340, 338, (x) => {
        const outline = "M180 78 C247 78 302 116 323 196 C346 283 313 328 181 329 C48 330 13 286 37 198 C58 118 112 78 180 78Z";
        const tint = x.createRadialGradient(132, 111, 12, 174, 173, 170);
        for (const [p, c] of [[0, "#fffdf6"], [0.34, "#ffe9ec"], [0.68, "#ffc4d8"], [0.9, "#fa91b0"], [1, "#e7749a"]]) tint.addColorStop(p, c);
        shape(x, outline, tint);
        shape(
          x,
          "M39 226Q164 149 321 228Q332 326 181 325Q24 327 39 226Z",
          gradient(x, 256, 326, ["#ffceac00", "#ffc09c5e", "#fff5dbdb"]),
          null
        );
        shape(x, "M53 190C62 141 121 83 179 87C126 92 75 138 53 190Z", "#fffdf3ba", null);
        shape(x, "M84 155C72 151 91 120 113 119C135 118 101 160 84 155Z", "#fffef7e8", null);
        disc(x, 73, 171, 7, 8, "#fffef8c0");
        disc(x, 266, 144, 6, 5, "#ffffefc4");
        for (const [u, v, r] of [[66, 259, 4], [83, 267, 3], [265, 265, 4], [277, 256, 3], [295, 250, 4]]) {
          disc(x, u, v, r, r * 0.93, "#fff0e8a0");
        }
      });
      const sprout = cut(doc, 92, 0, 287, 110, (x) => {
        x.lineCap = "round";
        for (const [c, w] of [["#46604b", 15], ["#a4d872", 7]]) {
          x.beginPath();
          x.moveTo(180, 84);
          x.quadraticCurveTo(181, 58, 196, 36);
          x.lineWidth = w;
          x.strokeStyle = c;
          x.stroke();
        }
        shape(
          x,
          "M185 61C155 78 123 68 99 26C140 12 179 20 185 61Z",
          gradient(x, 20, 68, ["#edffa6", "#97d574", "#54bb82"]),
          "#396153",
          5.6
        );
        shape(x, "M181 61Q157 38 123 34Q149 40 172 64Z", "#539260", null);
        shape(
          x,
          "M185 53Q197 -10 275 11Q264 67 185 53Z",
          gradient(x, 8, 54, ["#dfffa2", "#94de86", "#53c39b"]),
          "#396153",
          5.6
        );
        shape(x, "M188 53Q208 28 251 22Q221 30 201 54Z", "#4b9b70", null);
        disc(x, 233, 17, 9, 3.5, "#ffffd9d7");
        disc(x, 139, 28, 6, 3, "#fffde9e0");
        disc(x, 248, 40, 10, 10, "#4baa96");
        disc(x, 248, 39, 8.2, 8.2, gradient(x, 32, 48, ["#6db9bb", "#b8fff4"]));
        disc(x, 245, 35, 3.7, 3.7, "#fff");
      });
      const flower = cut(doc, 234, 72, 314, 154, (x) => {
        x.translate(275, 112);
        for (const stroke of [true, false]) {
          for (let i = 0; i < 5; i++) {
            x.rotate(2 * PI / 5);
            disc(x, 0, -17, 13.6, 17, gradient(x, -34, -4, ["#fffef9", "#fff0cc"]));
            if (stroke) {
              x.lineWidth = 8;
              x.strokeStyle = "#91524b";
              x.stroke();
            }
          }
        }
        disc(x, 0, 0, 12, 12, "#f39a33");
        disc(x, 0, -2, 10, 9, "#ffda5e");
        disc(x, -3, -5, 4, 3, "#fff6ba");
      });
      const paw = cut(doc, 2, 205, 80, 283, (x) => {
        shape(
          x,
          "M70 218C44 208 8 226 11 253C14 280 49 271 68 249",
          gradient(x, 216, 271, ["#fff5ec", "#ffcbd8", "#f08bad"])
        );
        shape(x, "M70 220Q47 212 35 222L61 251Q73 248 73 245Z", "#ffd0d566", null);
        disc(x, 27, 237, 5, 4, "#fffef7c7");
      });
      const foot = cut(doc, 52, 282, 156, 355, (x) => {
        shape(
          x,
          "M142 311C145 343 85 365 63 336C46 310 90 277 125 294Z",
          gradient(x, 298, 349, ["#ca6289", "#ff9dae", "#ffd6d6"])
        );
        disc(x, 83, 335, 8, 4, "#ffe6d8a6");
      });
      return { model, head, sprout, flower, paw, foot, parts: [head, sprout, flower, paw, foot] };
    }
    function dumplingEyes(x, side, f) {
      const wink = (f.winkSide ? 1 : -1) === side ? f.wink : 0;
      const shut = Math.max(f.shut, wink), open = 1 - shut;
      const joy = Math.max(f.smile, wink);
      const iris = "#4a2338";
      x.save();
      x.translate(side * 61 + f.lookX * 5, f.lookY * 3.2);
      x.save();
      x.translate(side * 25, 29 - joy * 3);
      x.scale(1, 0.62);
      const g = x.createRadialGradient(0, 0, 0, 0, 0, 35);
      g.addColorStop(0, "#fa4f70");
      g.addColorStop(0.55, "#fb6887");
      g.addColorStop(1, "#ff688200");
      x.globalAlpha = 0.42 + joy * 0.41;
      disc(x, 0, 0, 35, 35, g);
      x.lineWidth = 3.8;
      x.strokeStyle = "#dc506a";
      x.lineCap = "round";
      for (let i = -1; i <= 1; i++) {
        x.beginPath();
        x.moveTo(i * 10 + 2, -7);
        x.lineTo(i * 10 - 3, 5);
        x.stroke();
      }
      x.restore();
      const y = shut * (3 + f.sleep * 3);
      const arch = shut * (13 - joy * 33);
      const r = 18 + 2 * f.surprise;
      const h = (24 + 3 * f.surprise - 4 * f.concern) * open;
      x.lineWidth = 6 + 1.2 * shut;
      x.lineCap = x.lineJoin = "round";
      x.strokeStyle = iris;
      x.fillStyle = iris;
      const span = r * (1 - 0.63 * shut);
      x.beginPath();
      x.moveTo(-r, y);
      x.bezierCurveTo(-span, y + arch - h * 1.3, span, y + arch - h * 1.3, r, y);
      x.bezierCurveTo(span, y + arch + h * 1.3, -span, y + arch + h * 1.3, -r, y);
      x.stroke();
      x.fill();
      x.clip();
      if (open > 0.08) {
        x.translate(f.lookX * 6 + side * -0.78, y + f.lookY * 4);
        x.scale(1, open);
        disc(x, 0, 3, 16, 20, gradient(x, -10, 24, ["#341d36", "#793952", "#f78780"]));
        disc(x, 0, -1, 10.4, 12, "#3b2136");
        disc(x, -6, -9, 7.2, 7.6, "#fffdf5");
        disc(x, 8, 7, 3.6, 3.7, "#fff1de");
        disc(x, -4, 14, 4, 2.4, "#ffb295");
      }
      x.restore();
    }
    function dumplingFace(x, f) {
      dumplingEyes(x, -1, f);
      dumplingEyes(x, 1, f);
      const happy = f.smile, o = f.surprise, worried = f.concern, open = Math.max(happy, o);
      x.save();
      x.translate(0, 15 - happy * 3);
      const r = 17 + 4 * happy - 7 * o, curve = 18 - happy * 14 - 32 * o - 32 * worried;
      x.beginPath();
      x.moveTo(-r, 0);
      x.quadraticCurveTo(0, curve, r, 0);
      x.lineCap = x.lineJoin = "round";
      x.strokeStyle = "#58293d";
      x.lineWidth = 6;
      if (open > 0.025) {
        const h = 31 * happy + 19 * o;
        x.bezierCurveTo(r * 0.86, h + curve * 0.62, -r * 0.86, h + curve * 0.62, -r, 0);
        x.fillStyle = "#89364d";
        x.fill();
        x.stroke();
        x.clip();
        disc(x, 0, h * 0.83 + curve * 0.5, r * 0.86, h * 0.49, "#ff888c");
      } else x.stroke();
      x.restore();
    }
    function drawDango(x, rig, f, paint) {
      const { head, paw, sprout, foot, flower } = rig;
      for (const side of [-1, 1]) {
        x.save();
        x.translate(180, -Math.max(0, side * f.step) * 24 - f.kick * 5);
        x.scale(-side, 1);
        x.translate(-68, 306);
        x.rotate(f.kick * 0.34 + side * f.step * 0.24);
        x.translate(-112, -306);
        paint(foot, "foot");
        x.restore();
      }
      x.save();
      x.translate(180, 273 + f.nod * 0.49);
      x.rotate(f.tilt * 0.75);
      x.translate(-180, -273);
      paint(head, "head");
      x.save();
      x.translate(180, 81);
      x.rotate(-f.tilt * 1.4 - f.rock * 0.67 + f.sway * 0.86 + f.nod * 0.029 + f.step * 0.13);
      x.translate(-180, -81);
      paint(sprout, "head");
      x.restore();
      x.save();
      x.translate(275, 112 + f.nod * 0.34);
      x.rotate(0.35 * f.smile + f.step * 0.09);
      x.translate(-275, -112);
      paint(flower, "head");
      x.restore();
      x.save();
      x.translate(180 + f.lookX * 12, 202 + f.lookY * 6 + f.nod);
      x.rotate(f.tilt * 0.6);
      dumplingFace(x, f);
      x.restore();
      x.restore();
      for (const side of [-1, 1]) {
        x.save();
        x.translate(180, 0);
        x.scale(-side, 1);
        x.translate(-117, 232 + f.nod * 0.82);
        const swing = 0.83 * f.smile + f.surprise * 1.13 + f.kick * 0.6 + side * f.step * 0.52 - f.sleep * 0.62;
        x.rotate(side === f.waveSide ? mix(swing + f.wave, 0.51 + side * f.step * 0.09, f.grasp || 0) : swing);
        x.translate(-63, -232);
        paint(paw, "hand", side, 26, 246);
        x.restore();
      }
    }
    function draw(x, rig, pose, paint) {
      if (rig.model.key === "slime") return drawDango(x, rig, pose, paint);
      const { model: m, head, body, feet } = rig;
      const [nx, ny] = m.neck;
      const [left, split, right, y] = m.feet;
      feet.forEach((part, i) => {
        const pivot = (i ? right + split : left + split) / 2, side = i ? 1 : -1;
        x.save();
        x.translate(pivot, y - Math.max(0, side * pose.step) * 8);
        x.rotate(pose.step * 0.12 - pose.kick * side * 0.19);
        x.translate(-pivot, -y);
        paint(part, "foot");
        x.restore();
      });
      paint(body, "body");
      for (const { part, spec } of rig.arms) {
        const [u, v] = spec.joint;
        const wave = pose.wave * (rig.arms.length === 1 || pose.waveSide === spec.side ? 1 : 0.12);
        const move = Math.min(1.6, wave * 0.87 + pose.kick * 0.71 + pose.smile * 0.32 + spec.side * pose.step * 0.57);
        const dy = spec.side === 0 ? -Math.min(8, move * 5) + pose.nod * 0.45 : -Math.min(4, wave * 1.8);
        x.save();
        x.translate(u, v + dy);
        x.rotate(spec.arc * move);
        x.translate(-u, -v);
        paint(part, "hand", spec.side, spec.grip[0], spec.grip[1]);
        x.restore();
      }
      x.save();
      x.translate(nx, ny + pose.nod);
      const limit = ["giyu", "mitsuri", "rengoku", "muichiro", "tengen", "sanemi"].includes(m.key) ? 0.062 : 0.087;
      const tilt = Math.max(-limit, Math.min(limit, pose.tilt));
      x.rotate(tilt);
      x.translate(-nx, -ny);
      paint(head, "head");
      face(x, m, pose);
      for (const part of rig.beads) {
        const u = part.left + 15;
        x.save();
        x.translate(u, 245);
        x.rotate(-tilt * 1.46 - pose.rock * 0.75 + pose.sway * 0.64 + pose.step * 0.081);
        x.translate(-u, -245);
        paint(part, "bead");
        x.restore();
      }
      x.restore();
    }
    function hints(src, specification) {
      if (typeof specification !== "string") return null;
      const fields2 = specification.split(";");
      if (fields2.length < 3 || !/^#[0-9a-f]{6}$/i.test(fields2[2])) return null;
      const parse = (value) => value?.split(",").map(Number);
      const eyes = fields2.slice(0, 2).map(parse), mouth = parse(fields2[3]);
      const valid = (a, n) => a.length === n && a.every((v) => v > 0 && v < 1);
      if (eyes.some((values) => !valid(values, 4)) || mouth && !valid(mouth, 3)) return null;
      const w = src.width, h = src.height;
      return {
        eyes: eyes.map(([u, v, a, b]) => [u * w, v * h, a * w, b * h]),
        skin: fields2[2],
        mouth: mouth && [mouth[0] * w, mouth[1] * h, mouth[2] * w]
      };
    }
    function expression(x, src, hints2, f) {
      hints2.eyes.forEach(([u2, v2, w2, h], i) => {
        const close = Math.max(f.shut, f.winkSide === i ? f.wink : 0);
        if (close < 0.015) return;
        x.save();
        x.translate(u2, v2);
        disc(x, 0, 0, w2 * 1.06, h * 1.08, hints2.skin);
        x.clip();
        const height = h * (1 - close);
        if (height > 0.01) x.drawImage(src, u2 - w2, v2 - h, 2 * w2, 2 * h, -w2, -height, 2 * w2, 2 * height);
        x.globalAlpha = close;
        x.beginPath();
        x.moveTo(-w2 * 0.73, 0);
        x.quadraticCurveTo(0, (0.51 - Math.max(f.smile, f.wink) * 1.48) * h, w2 * 0.73, 0);
        x.lineWidth = Math.max(1, Math.min(w2, h) * 0.22);
        x.strokeStyle = "#352336";
        x.lineCap = "round";
        x.stroke();
        x.restore();
      });
      if (!hints2.mouth || f.smile < 0.02) return;
      const [u, v, w] = hints2.mouth;
      x.save();
      x.globalAlpha = f.smile;
      disc(x, u, v, w * 1.25, w * 0.82, hints2.skin);
      x.beginPath();
      x.moveTo(u - w * 0.75, v - w * 0.17);
      x.quadraticCurveTo(u, v + w * 0.91, u + w * 0.75, v - w * 0.17);
      x.lineCap = "round";
      x.strokeStyle = "#743c42";
      x.lineWidth = Math.max(1, w * 0.22);
      x.stroke();
      x.restore();
    }
    root.MineCodexArt = { identify, prepare, dango, draw, hints, expression };
  })(typeof window !== "undefined" ? window : globalThis);

  // prototypes/minecodex-host/buddy-play.js
  (function(root) {
    "use strict";
    const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(Math.max(a, b), v));
    const mix = (a, b, t) => a + (b - a) * t;
    function smooth(t) {
      t = clamp(t);
      return t * t * (3 - 2 * t);
    }
    const actions = {
      fetch: ["\u629B\u5C0F\u7403", "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM4 15Q14 15 14 3M10 21Q10 12 20 9"],
      follow: ["\u8DDF\u6211\u8D70", "M5 3l15 10-7 1-4 7L5 3Zm10 13 4 4M14 3l1 2M18 7l3-1"],
      pat: ["\u6478\u6478\u5934", "M12 20 4 12C-2 4 8 1 12 7c4-6 14-3 8 5Z"],
      wink: ["\u7728\u7728\u773C", "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM8 10v1m5 0q2-3 4 0M9 15q3 3 6 0"],
      sleep: ["\u6253\u4E2A\u76F9", "M21 14A9 9 0 0 1 10 3a9 9 0 1 0 11 11ZM17 3v5m-2.5-2.5h5"],
      wake: ["\u53EB\u9192\u5B83", "M16.5 12a4.5 4.5 0 1 1-9 0 4.5 4.5 0 0 1 9 0ZM12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"],
      home: ["\u56DE\u539F\u4F4D", "M3 10 12 3l9 7m-2-1v11H5V9m5 11v-6h4v6"]
    };
    function position(ctl, bar) {
      const b = ctl.box, p = ctl.current;
      const r = bar.getBoundingClientRect(), host = bar.parentElement.getBoundingClientRect();
      const gap = 9, cx = p.x + (b.width - r.width) * 0.5, cy = p.y + (b.height - r.height) * 0.5;
      const places = [
        [cx, p.y - r.height - gap],
        [cx, p.y + b.height + gap],
        [p.x - r.width - gap, cy],
        [p.x + b.width + gap, cy]
      ];
      let best, score = Infinity;
      const overlap = (x, y, left, top, width, height) => Math.max(0, Math.min(x + r.width, left + width) - Math.max(x, left)) * Math.max(0, Math.min(y + r.height, top + height) - Math.max(y, top));
      for (const [u, v] of places) {
        const x = clamp(u, b.left, b.right + b.width - r.width);
        const y = clamp(v, b.top + 4, b.bottom + b.height - r.height - 4);
        const cover = overlap(x, y, p.x, p.y, b.width, b.height) * 2 + b.areas.reduce((sum, r2) => sum + overlap(x, y, r2.left, r2.top, r2.width, r2.height), 0);
        if (cover < score) {
          best = { x, y };
          score = cover;
        }
      }
      bar.style.left = (best.x - host.left) / b.sx + "px";
      bar.style.top = (best.y - host.top) / b.sy + "px";
    }
    function open(ctl, keyboard) {
      const anchor = ctl.anchor, doc = anchor.ownerDocument;
      const actor = ctl.buddy;
      const bar = doc.createElement("div");
      bar.setAttribute("data-minecodex-pet-tools", "");
      bar.setAttribute("role", "menu");
      bar.setAttribute("aria-label", "\u548C\u5C0F\u73A9\u5076\u73A9");
      bar.setAttribute("aria-orientation", "horizontal");
      const canRun = !actor.reduced && !ctl.fixed;
      const items = [
        ...canRun ? ["fetch", "follow"] : ["pat", "wink"],
        actor.asleep ? "wake" : "sleep",
        ...!ctl.fixed ? ["home"] : []
      ];
      const dark = doc.documentElement.matches('[data-host-night],[data-theme="dark"],.electron-dark');
      const style2 = doc.createElement("style");
      style2.textContent = `
      [data-minecodex-pet-tools] {
        all:initial; box-sizing:border-box; position:absolute; z-index:2147483647;
        display:flex; align-items:center; padding:5px; gap:1px; pointer-events:auto;
        border:1px solid ${dark ? "#ffffff24" : "#162f5620"}; border-radius:16px;
        background:${dark ? "#172133" : "#fcfdff"};
        color:${dark ? "#edf2fe" : "#18253c"};
        box-shadow:0 5px 20px #06132c24,0 1px 4px #06132c1a;
        font:500 12px/1.4 "Segoe UI","Microsoft YaHei UI","PingFang SC",sans-serif;
        user-select:none; -webkit-app-region:no-drag;
      }
      [data-minecodex-pet-tools] button {
        all:unset; cursor:pointer; display:grid; justify-items:center; gap:4px;
        padding:7px 8px; font:inherit; color:inherit; white-space:nowrap; border-radius:11px;
      }
      [data-minecodex-pet-tools] svg {
        display:block; width:19px; height:19px; stroke:currentColor; fill:none;
        stroke-width:1.8; stroke-linecap:round; stroke-linejoin:round;
      }
      [data-minecodex-pet-tools] button:hover, [data-minecodex-pet-tools] button:focus-visible {
        background:${dark ? "#304365" : "#e6efff"}; color:${dark ? "#b6d2ff" : "#2157c9"};
      }
      [data-minecodex-pet-tools] button:focus-visible {outline:2px solid currentColor;outline-offset:-2px}
      [data-minecodex-pet-tools] button:active { background:${dark ? "#435577" : "#cedeff"} }
      @media (forced-colors: active) { [data-minecodex-pet-tools] button {outline:1px solid ButtonText} }
    `;
      bar.append(style2);
      const buttons = items.map((kind) => {
        const [name, path] = actions[kind];
        const b = doc.createElement("button");
        b.type = "button";
        b.tabIndex = -1;
        b.setAttribute("role", "menuitem");
        b.dataset.petAction = kind;
        const svg = doc.createElementNS("http://www.w3.org/2000/svg", "svg");
        svg.setAttribute("viewBox", "0 0 24 24");
        svg.setAttribute("aria-hidden", "true");
        const icon = doc.createElementNS(svg.namespaceURI, "path");
        icon.setAttribute("d", path);
        svg.append(icon);
        b.append(svg, name);
        b.addEventListener("click", (e) => {
          e.stopPropagation();
          ctl.dismiss(e.detail === 0);
          if (kind === "home") ctl.resetHome();
          else ctl.respond(kind);
        });
        bar.append(b);
        return b;
      });
      function focus(i) {
        for (const b of buttons) b.tabIndex = -1;
        const button = buttons[(i + buttons.length) % buttons.length];
        button.tabIndex = 0;
        button.focus({ preventScroll: true });
      }
      bar.addEventListener("keydown", (e) => {
        const current = buttons.indexOf(doc.activeElement);
        if (e.key === "Tab") {
          ctl.dismiss(true);
          return;
        }
        const next = {
          ArrowLeft: current - 1,
          ArrowRight: current + 1,
          ArrowUp: current - 1,
          ArrowDown: current + 1,
          Home: 0,
          End: buttons.length - 1
        }[e.key];
        if (typeof next === "number") {
          e.preventDefault();
          e.stopPropagation();
          focus(next);
        }
      });
      const parent = anchor.closest(".stage,[data-minecodex-plane]") || ctl.layer.parentElement;
      parent.append(bar);
      if (bar.offsetWidth > ctl.box.region.w - 16) {
        bar.style.display = "grid";
        bar.style.gridTemplateColumns = "repeat(2,1fr)";
      }
      position(ctl, bar);
      buttons[0].tabIndex = 0;
      if (keyboard) focus(0);
      return bar;
    }
    function ball(ctl, diameter) {
      const doc = ctl.anchor.ownerDocument, box = ctl.box;
      const wrap2 = doc.createElement("div"), orb = doc.createElement("canvas"), shadow = doc.createElement("div");
      wrap2.setAttribute("data-minecodex-ball", "");
      wrap2.setAttribute("aria-hidden", "true");
      wrap2.style.cssText = "position:absolute;inset:0;pointer-events:none;z-index:1;overflow:hidden";
      orb.width = orb.height = 120;
      const x = orb.getContext("2d");
      x.translate(60, 60);
      const fill = x.createRadialGradient(-18, -25, 2, 0, 0, 53);
      for (const [t, c] of [[0, "#ffe6af"], [0.32, "#ffac67"], [0.68, "#ff6f62"], [0.92, "#c94164"], [1, "#d55570"]]) fill.addColorStop(t, c);
      x.fillStyle = fill;
      x.beginPath();
      x.arc(0, 0, 51, 0, Math.PI * 2);
      x.fill();
      x.strokeStyle = "#fff6dc";
      x.lineWidth = 6;
      x.stroke();
      x.clip();
      x.rotate(-0.4);
      x.fillStyle = "#ffe692";
      x.fill(new Path2D("M-62 3Q0 34 62 3V17Q0 47 -62 17Z"));
      x.fillStyle = "#fffbd8";
      x.fill(new Path2D("M1 -28L8 -13L26 -11L12 1L15 18L0 9L-17 18L-13 0L-26 -12L-8 -13Z"));
      x.fillStyle = "#ffffffed";
      x.beginPath();
      x.ellipse(-23, -31, 12, 6, -0.38, 0, Math.PI * 2);
      x.fill();
      const size = diameter / box.sx;
      orb.style.cssText = "position:absolute;top:0;left:0;width:" + size + "px;height:" + size + "px;pointer-events:none";
      shadow.style.cssText = "position:absolute;top:0;left:0;pointer-events:none;width:" + size + "px;height:" + size * 0.25 + "px;background:radial-gradient(ellipse,#24203882,transparent 70%)";
      wrap2.append(shadow, orb);
      ctl.layer.parentElement.append(wrap2);
      return {
        show(u, v, floor, angle, scale) {
          const left = (u - box.originX - diameter / 2) / box.sx;
          const top = (v - box.originY - diameter / 2) / box.sy;
          orb.style.transform = "translate(" + left + "px," + top + "px) rotate(" + angle + "rad) scale(" + scale + ")";
          shadow.style.transform = "translate(" + left + "px," + ((floor - box.originY) / box.sy - size * 0.125) + "px) scale(" + scale + ")";
          shadow.style.opacity = clamp(1.12 - (floor - v) / box.height, 0.14, 0.96);
        },
        remove() {
          wrap2.remove();
        }
      };
    }
    function routeHeight(b, from, to) {
      if (!b.areas.length) return 0;
      let best = 0, score = Infinity;
      for (const h of [0, -0.36, 0.36, -0.7, 0.7, -1, 1, -1.45, -1.9]) {
        let cost = 0;
        for (let i = 1; i < 16; i++) {
          const u = i / 16;
          const x = mix(from.x, to.x, u);
          const y = clamp(mix(from.y, to.y, u) + b.height * h * 4 * u * (1 - u), b.top, b.bottom);
          for (const r of b.areas) {
            cost += Math.max(0, Math.min(x + b.width, r.right + 4) - Math.max(x, r.left - 4)) * Math.max(0, Math.min(y + b.height, r.bottom + 4) - Math.max(y, r.top - 4));
          }
        }
        if (cost < score) {
          score = cost;
          best = h * b.height;
        }
        if (!score) break;
      }
      return best;
    }
    function start(ctl) {
      const b = ctl.box, a = ctl.buddy, from = ctl.current;
      const dir = a.side;
      const distance = Math.max(b.width * 2.8, b.region.w * 0.37);
      const to = ctl.constrain(from.x + dir * distance, from.y, true);
      const diameter = clamp(Math.min(b.width, b.height) * 0.238, 18, 44);
      if (Math.abs(to.x - from.x) < diameter * 1.1) return false;
      const toy = ball(ctl, diameter);
      const home = ctl.home();
      const height = routeHeight(b, from, to);
      const w = Math.min(b.width, a.layout?.fw || b.width);
      const h = Math.min(b.height, a.layout?.fh || b.height);
      const sx = from.x + b.width * 0.5 + dir * w * 0.435;
      const side = a.rig?.arms?.length === 1 ? a.rig.arms[0].spec.side : dir;
      const tx = to.x + b.width * 0.5 + side * w * 0.35;
      const floor = Math.min(from.y, to.y) + b.height * 0.91;
      const sy = from.y + b.height * 0.91 - h * 0.42;
      const ty = to.y + b.height * 0.91 - h * 0.44;
      const room = Math.max(0, Math.min(sy, ty) - b.top - diameter * 0.55);
      const arc = Math.min(b.height * 0.87, room + 0.14 * h);
      const ground = floor - diameter * 0.45;
      const start2 = a.t, catchAt = 1.79, releaseAt = 3.72, finish = 4.69;
      let jumped = false, release;
      const game = { toy, start: start2, dir, grasp: 0, caught: false, advance, afterDraw };
      const landing = home.y + b.height * 0.91;
      const radius = diameter * 0.5;
      const rollX = clamp(home.x + b.width * 0.5 + dir * (w * 0.49 + radius), b.left + radius, b.right + b.width - radius);
      function advance() {
        const t = a.t - start2;
        if (t >= finish) {
          ctl.stopFollowing(true);
          return;
        }
        const out = smooth((t - 0.47) / 1.31), back = smooth((t - 2.18) / 1.56);
        const progress = out - back;
        const y = mix(mix(from.y, to.y, out), home.y, back) + height * 4 * progress * (1 - progress);
        ctl.place(mix(mix(from.x, to.x, out), home.x, back), y, false);
        a.side = back > 0 ? -dir : dir;
        a.travel = Math.max(Math.sin(Math.PI * out), Math.sin(Math.PI * back));
        game.grasp = smooth((t - catchAt + 0.44) / 0.35) * smooth((releaseAt + 0.22 - t) / 0.22);
        if (!jumped && t >= catchAt - 0.41 / a.tempo) {
          jumped = true;
          a.play("hop", dir);
        }
        if (!game.caught && t >= catchAt) {
          game.caught = true;
          a.target = null;
          a.emit("touch", 3);
          a.emit("heart", 2);
        }
        if (game.caught) return;
        const p = clamp((t - 0.09) / (catchAt - 0.09));
        const u = clamp((t - 0.09) / 0.95), v = clamp((t - 1.04) / 0.75);
        game.x = mix(sx, tx, p * (1.46 - 0.46 * p));
        game.y = Math.max(b.top + diameter * 0.52, t < 1.04 ? mix(sy, ground, u) - 4 * arc * u * (1 - u) : mix(ground, ty, v) - 4 * arc * 0.45 * v * (1 - v));
        a.target = [game.x, game.y];
      }
      function afterDraw() {
        const t = a.t - start2, contact = smooth((t - catchAt + 0.26) / 0.26);
        let x = game.x, y = game.y, level = floor;
        let angle = dir * Math.PI * 2 * clamp((t - 0.09) / (catchAt - 0.09));
        if (contact) {
          if (!release) {
            const hand = a.handPoint(dir);
            const px = hand ? hand.x + hand.side * diameter * 0.22 : ctl.current.x + b.width * 0.5;
            const py = hand ? hand.y - diameter * 0.09 : ctl.current.y + b.height * 0.61;
            x = mix(x, px, contact);
            y = mix(y, py, contact);
            level = mix(floor, ctl.current.y + b.height * 0.91, contact);
            angle += 0.13 * Math.sin((t - catchAt) * 9) * contact;
            if (t >= releaseAt) {
              release = { x, y, angle };
              a.play("land", dir);
            }
          }
          if (release) {
            const u = clamp((t - releaseAt) / 0.36), v = clamp((t - releaseAt - 0.36) / 0.29);
            x = mix(release.x, rollX, smooth((t - releaseAt) / 0.7));
            level = landing;
            y = mix(release.y, landing - diameter * 0.45, u * u) - diameter * (0.27 * u * (1 - u) + 1.68 * v * (1 - v));
            angle = release.angle + dir * 1.86 * smooth((t - releaseAt) / 0.72);
          }
        }
        const scale = smooth(t / 0.14) * smooth((finish - t) / 0.24);
        toy.show(x, y, level, angle, scale);
      }
      ctl.follow = game;
      advance();
      afterDraw();
      return true;
    }
    root.MineCodexPlay = { open, start };
  })(typeof window !== "undefined" ? window : globalThis);

  // prototypes/minecodex-host/buddy-controls.js
  (function(root) {
    "use strict";
    const routes = /* @__PURE__ */ new WeakMap();
    const clamp = (v, a, b) => Math.max(a, Math.min(Math.max(a, b), v));
    const interactive = [
      "button",
      "a",
      "input",
      "select",
      "textarea",
      "summary",
      "[contenteditable]",
      '[role="button"]',
      '[draggable="true"]',
      '[role="menu"]',
      '[role="menuitem"]',
      '[role="dialog"]',
      '[role="link"]',
      '[role="listbox"]',
      '[role="textbox"]',
      '[role="checkbox"]',
      '[role="slider"]',
      '[role="option"]',
      "[data-minecodex-todo]",
      ".tdc",
      "[data-app-shell-titlebar]",
      "[data-app-shell-header-edge-scroll]",
      "[data-composer-surface-variant]",
      ".composer-surface-chrome",
      '[class*="_ComposerLayoutRoot_"]',
      ".stage .comp"
    ].join(",");
    const modified = (e) => e.altKey || e.ctrlKey || e.shiftKey || e.metaKey;
    function claim(e) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
    function route(doc) {
      const view = doc.defaultView;
      const abort = new view.AbortController();
      const { signal } = abort;
      const actors = /* @__PURE__ */ new Set();
      let press, hover, cancelled, pendingClick, doubleClick, oldCursor, cursor;
      function setCursor(value) {
        if (cursor === value) return;
        const style2 = doc.documentElement.style;
        if (value && !cursor) oldCursor = style2.cursor;
        if (value || style2.cursor === cursor) style2.cursor = value || oldCursor || "";
        cursor = value;
      }
      function pick(e) {
        if (doc.hidden || modified(e) || e.defaultPrevented || e.target?.closest?.(interactive)) return;
        let front;
        for (const ctl of actors) {
          const part = ctl.buddy.partAt(e.clientX, e.clientY);
          if (!part || ctl.anchor.checkVisibility?.({ checkOpacity: true, checkVisibilityCSS: true }) === false) continue;
          if (!front || front.ctl.anchor.compareDocumentPosition(ctl.anchor) & 4) front = { ctl, part };
        }
        return front;
      }
      function over(ctl) {
        if (hover === ctl) return;
        hover?.anchor.removeAttribute("data-hover");
        hover = ctl;
        hover?.anchor.setAttribute("data-hover", "");
        setCursor(ctl ? ctl.fixed ? "pointer" : "grab" : "");
      }
      function clearHover() {
        over(null);
        for (const ctl of actors) ctl.buddy.point(null);
      }
      function dismissOutside(e) {
        for (const ctl of actors) if (ctl.menu && !ctl.menu.contains(e.target)) ctl.dismiss(false);
      }
      function touchPan(e) {
        if (press?.touch && e.touches.length === 1 && e.cancelable) e.preventDefault();
      }
      function down(e) {
        dismissOutside(e);
        if (!press && e.isPrimary) cancelled = null;
        if (press || e.button !== 0 || !e.isPrimary || doc.getSelection()?.isCollapsed === false) return;
        pendingClick = null;
        const hit = pick(e);
        if (!hit || !hit.ctl.measure()) return;
        const { ctl, part } = hit;
        claim(e);
        over(ctl);
        press = {
          ctl,
          part,
          id: e.pointerId,
          x: e.clientX,
          y: e.clientY,
          lastX: e.clientX,
          lastTime: e.timeStamp,
          origin: ctl.current,
          following: !!ctl.follow,
          dragged: false,
          hugged: false
        };
        if (e.pointerType === "touch" && !ctl.fixed) {
          press.touch = e.target;
          press.touch.addEventListener("touchmove", touchPan, { capture: true, passive: false, signal });
        }
        ctl.stopFollowing(false);
        ctl.buddy.point(e.clientX, e.clientY);
        ctl.buddy.pressing = true;
        try {
          ctl.anchor.setPointerCapture(e.pointerId);
        } catch {
        }
        press.timer = view.setTimeout(() => {
          if (press?.ctl !== ctl || press.dragged) return;
          press.hugged = true;
          ctl.tap = null;
          ctl.respond("pat");
        }, 480);
      }
      function drag(e) {
        const p = press, ctl = p.ctl;
        const dx = e.clientX - p.x, dy = e.clientY - p.y;
        if (ctl.fixed || !p.dragged && Math.hypot(dx, dy) < 5) return;
        if (!p.dragged) {
          view.clearTimeout(p.timer);
          p.dragged = true;
          ctl.anchor.setAttribute("data-carry", "");
          setCursor("grabbing");
          ctl.buddy.hold(true);
        }
        const elapsed = Math.max(8, e.timeStamp - p.lastTime);
        const speed = (e.clientX - p.lastX) / elapsed;
        if (e.clientX !== p.lastX) ctl.buddy.push = clamp(speed / 1.4, -1, 1);
        p.lastTime = e.timeStamp;
        p.lastX = e.clientX;
        ctl.place(p.origin.x + dx, p.origin.y + dy, false);
      }
      function move(e) {
        if (!e.isPrimary || doc.hidden) return;
        if (press) {
          if (e.pointerId !== press.id) return;
          if (!e.buttons && e.pointerType === "mouse") {
            end(null);
            return;
          }
          claim(e);
          drag(e);
          return;
        }
        if (e.buttons) {
          clearHover();
          return;
        }
        const hit = pick(e);
        over(hit?.ctl);
        for (const ctl of actors) {
          ctl.buddy.sense(e, hit?.part, !!hit && ctl !== hit.ctl);
        }
      }
      function end(e) {
        const p = press;
        if (!p && e?.type === "pointerup" && e.pointerId === cancelled) {
          claim(e);
          pendingClick = { id: cancelled, x: e.clientX, y: e.clientY, at: e.timeStamp };
          cancelled = null;
          return;
        }
        if (!p || e && e.pointerId !== p.id) return;
        const { ctl, id: id2 } = p;
        const commit = e?.type === "pointerup";
        if (commit) {
          claim(e);
          drag(e);
          pendingClick = { id: id2, x: e.clientX, y: e.clientY, at: e.timeStamp };
        }
        if (!commit && e?.type !== "pointercancel") cancelled = id2;
        p.touch?.removeEventListener("touchmove", touchPan, true);
        press = null;
        view.clearTimeout(p.timer);
        ctl.buddy.pressing = false;
        ctl.anchor.removeAttribute("data-carry");
        if (ctl.anchor.hasPointerCapture?.(id2)) ctl.anchor.releasePointerCapture(id2);
        over(null);
        setCursor("");
        if (p.dragged) ctl.buddy.hold(false);
        if (!commit) {
          ctl.tap = null;
          ctl.restore();
          return;
        }
        if (!p.dragged && p.following) ctl.restore();
        if (p.dragged) {
          ctl.tap = null;
          ctl.settle();
        } else if (!p.hugged) {
          const prev = ctl.tap;
          if (prev && e.timeStamp - prev.time < 380 && Math.hypot(p.x - prev.x, p.y - prev.y) < 28) {
            ctl.tap = null;
            ctl.respond("follow");
          } else {
            ctl.tap = { time: e.timeStamp, x: p.x, y: p.y };
            ctl.respond("poke", p.part);
          }
        }
      }
      function click(e) {
        const p = e.type === "dblclick" ? doubleClick : pendingClick;
        pendingClick = doubleClick = null;
        if (p && e.detail && e.timeStamp - p.at < 650 && (e.pointerId == null || e.pointerId === p.id) && Math.hypot(e.clientX - p.x, e.clientY - p.y) < 3) {
          if (e.type === "click" && e.detail === 2) doubleClick = p;
          claim(e);
        }
      }
      function reset() {
        end(null);
        clearHover();
        pendingClick = null;
        for (const ctl of actors) {
          ctl.tap = null;
          ctl.dismiss(false);
          ctl.stopFollowing(true);
        }
      }
      const capture = { capture: true, signal };
      doc.addEventListener("focusin", dismissOutside, capture);
      doc.addEventListener("contextmenu", (e) => {
        if (press?.touch) {
          claim(e);
          return;
        }
        if (press || doc.getSelection()?.isCollapsed === false) return;
        const ctl = pick(e)?.ctl;
        if (!ctl || !ctl.measure()) return;
        claim(e);
        over(null);
        ctl.showMenu(false);
      }, capture);
      doc.addEventListener("pointerdown", down, capture);
      doc.addEventListener("pointermove", move, capture);
      for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) doc.addEventListener(type, end, capture);
      doc.addEventListener("click", click, capture);
      doc.addEventListener("dblclick", click, capture);
      doc.addEventListener("keydown", (e) => {
        if (e.key !== "Escape" || e.isComposing || e.defaultPrevented) return;
        for (const ctl of actors) if (ctl.menu) {
          claim(e);
          ctl.dismiss(ctl.menu.contains(doc.activeElement));
          return;
        }
        if (press) {
          claim(e);
          end(null);
        } else if (doc.activeElement?.matches?.("[data-minecodex-buddy],.buddy-touch")) {
          for (const ctl of actors) if (ctl.follow) {
            claim(e);
            ctl.stopFollowing(true);
          }
        }
      }, capture);
      doc.documentElement.addEventListener("pointerleave", () => {
        if (!press) clearHover();
      }, { signal });
      doc.addEventListener("visibilitychange", reset, { signal });
      view.addEventListener("blur", reset, { signal });
      const router = {
        add(ctl) {
          actors.add(ctl);
        },
        dismissAll() {
          for (const ctl of actors) ctl.dismiss(false);
        },
        remove(ctl) {
          if (press?.ctl === ctl) end(null);
          if (hover === ctl) over(null);
          actors.delete(ctl);
          if (actors.size) return;
          const release = () => {
            if (actors.size || routes.get(doc) !== router) return;
            abort.abort();
            routes.delete(doc);
          };
          if (pendingClick) view.setTimeout(release, 0);
          else release();
        }
      };
      routes.set(doc, router);
      return router;
    }
    function clearAreas(host, list) {
      const areas = [];
      const add = (rect) => {
        if (rect?.width && rect.height) areas.push(rect);
      };
      add(list?.getBoundingClientRect());
      if (host?.matches(".stage")) {
        const range = host.ownerDocument.createRange();
        if (!host.classList.contains("hidegreet")) {
          for (const label of host.querySelectorAll(".greet h1,.greet p")) {
            range.selectNodeContents(label);
            add(range.getBoundingClientRect());
          }
        }
        const chips = host.querySelector(".chips");
        if (chips) {
          range.selectNodeContents(chips);
          add(range.getBoundingClientRect());
        }
      } else if (host?.dataset.minecodexScene === "home") {
        const heading = host.parentElement?.querySelector(
          ':is([class*="Greeting-"],[class*="_Greeting_"]) [data-testid="home-icon"] + .heading-xl'
        );
        if (heading) {
          const range = host.ownerDocument.createRange();
          range.selectNodeContents(heading);
          add(range.getBoundingClientRect());
          add(heading.previousElementSibling?.getBoundingClientRect());
        }
      }
      return areas;
    }
    class Controls {
      constructor(buddy, anchor, { memory, commit, reset, fixed = false } = {}) {
        this.buddy = buddy;
        this.anchor = anchor;
        this.fixed = fixed;
        this.memory = memory || {};
        this.commit = commit;
        this.reset = reset;
        this.dx = this.dy = 0;
        const doc = anchor.ownerDocument;
        const view = this.view = doc.defaultView;
        this.abort = new view.AbortController();
        const { signal } = this.abort;
        this.router = routes.get(doc) || route(doc);
        this.router.add(this);
        this.resize = new view.ResizeObserver(() => this.reflow());
        this.resize.observe(anchor);
        this.styles = new view.MutationObserver(() => this.reflow());
        anchor.setAttribute("aria-haspopup", "menu");
        anchor.setAttribute("aria-expanded", "false");
        anchor.addEventListener("click", (e) => {
          if (!e.detail) {
            e.stopPropagation();
            this.respond("poke");
          }
        }, { signal });
        anchor.addEventListener("keydown", (e) => {
          if (e.isComposing || e.defaultPrevented || buddy.pressing) return;
          if (e.key === "ContextMenu" || e.key === "F10" && e.shiftKey) {
            claim(e);
            this.showMenu(true);
            return;
          }
          if (modified(e) || this.fixed) return;
          const step = { ArrowLeft: [-12, 0], ArrowRight: [12, 0], ArrowUp: [0, -12], ArrowDown: [0, 12] }[e.key];
          if (!step && e.key !== "Home") return;
          if (!this.measure()) return;
          claim(e);
          this.stopFollowing(true);
          if (step) {
            this.place(this.current.x + step[0], this.current.y + step[1]);
            this.settle();
          } else this.resetHome();
          if (!anchor.isConnected && doc.activeElement === doc.body) {
            buddy.controls?.anchor.focus({ preventScroll: true });
          }
        }, { signal });
        buddy.controls = this;
        buddy.interactive(true);
      }
      measure() {
        const { anchor } = this;
        if (!anchor.isConnected) return false;
        const layer = anchor.closest("[data-minecodex-layer], .ly");
        if (!layer) return false;
        const region = layer.parentElement;
        const bounds = region.getBoundingClientRect(), r = layer.getBoundingClientRect();
        if (!bounds.width || !bounds.height || !r.width || !r.height) return false;
        const host = layer.closest("[data-minecodex-overlay], .stage");
        const list = host?.querySelector("[data-minecodex-todo],.tdc");
        const input = host?.querySelector(".comp");
        if (this.layer !== layer) {
          this.layer = layer;
          this.resize.observe(region);
          if (list) this.resize.observe(list);
          if (input) this.resize.observe(input);
          if (host) this.styles.observe(host, { attributes: true, attributeFilter: ["style"] });
        }
        const sx = bounds.width / (region.offsetWidth || bounds.width);
        const sy = bounds.height / (region.offsetHeight || bounds.height);
        const value = (name) => parseFloat(host?.style.getPropertyValue("--minecodex-widget-" + name)) * sy;
        const top = Math.max(bounds.top, value("top") || 0);
        const bottom = Math.min(bounds.bottom, value("bottom") || input?.getBoundingClientRect().top || bounds.bottom);
        const mx = Math.min(10, r.width * 0.06);
        this.box = {
          left: bounds.left + mx,
          top,
          right: bounds.right - mx - r.width,
          bottom: bottom - r.height,
          width: r.width,
          height: r.height,
          region: { w: bounds.width, h: bounds.height },
          originX: bounds.left,
          originY: bounds.top,
          homeX: r.left - this.dx * sx,
          homeY: r.top - this.dy * sy,
          sx,
          sy,
          areas: clearAreas(host, list)
        };
        this.current = { x: r.left, y: r.top };
        this.buddy.side = r.left + r.width / 2 > bounds.left + bounds.width / 2 ? -1 : 1;
        return true;
      }
      reflow() {
        const old = this.box;
        if (this.disposed || !this.measure()) return;
        if (old && (old.region.w !== this.box.region.w || old.region.h !== this.box.region.h || old.top !== this.box.top || old.bottom !== this.box.bottom)) {
          this.dismiss(false);
          this.stopFollowing(true);
        }
        if (!this.buddy.pressing && !this.follow) this.restore();
        if (this.buddy.reduced || !this.buddy.layout) this.repaint();
      }
      // Try nearby free edges, including a corner shared by two obstacles.
      // Only settle on release. Crossing a task card mid-drag is uninterrupted.
      constrain(x, y, avoid) {
        const b = this.box;
        x = clamp(x, b.left, b.right);
        y = clamp(y, b.top, b.bottom);
        const blocked = (u, v) => b.areas.some((r) => u < r.right + 5 && u + b.width > r.left - 5 && v < r.bottom + 5 && v + b.height > r.top - 5);
        if (!avoid || !b.areas.length || !blocked(x, y)) return { x, y };
        const xs = [x], ys = [y];
        for (const r of b.areas) {
          xs.push(r.left - b.width - 6, r.right + 6);
          ys.push(r.top - b.height - 6, r.bottom + 6);
        }
        let dist = Infinity, best = { x, y };
        for (const u of xs) for (const v of ys) {
          if (u < b.left || u > b.right || v < b.top || v > b.bottom || blocked(u, v)) continue;
          const d = Math.hypot(u - x, v - y);
          if (d < dist) {
            best = { x: u, y: v };
            dist = d;
          }
        }
        return best;
      }
      place(x, y, avoid = true, authored = false) {
        const b = this.box;
        if (!b) return;
        if (!authored) ({ x, y } = this.constrain(x, y, avoid));
        const dx = (x - b.homeX) / b.sx, dy = (y - b.homeY) / b.sy;
        if (Math.abs(this.dx - dx) > 0.01 || Math.abs(this.dy - dy) > 0.01) {
          this.dx = dx;
          this.dy = dy;
          this.layer.style.translate = dx.toFixed(2) + "px " + dy.toFixed(2) + "px";
        }
        this.current = { x, y };
        const buddy = this.buddy;
        buddy.headroom = Math.max(0, (y - b.top) / b.height + 0.035);
        buddy.roomLeft = Math.max(0, (x - b.left) / b.width);
        buddy.roomRight = Math.max(0, (b.right - x) / b.width);
        buddy.side = buddy.roomLeft > buddy.roomRight ? -1 : 1;
      }
      home() {
        const b = this.box, saved = this.memory.place;
        return saved ? { x: b.left + saved.x * (b.right - b.left), y: b.top + saved.y * (b.bottom - b.top) } : { x: b.homeX, y: b.homeY };
      }
      restore() {
        if (!this.box) return;
        const { x, y } = this.home();
        this.place(x, y, true, !!this.commit);
      }
      settle() {
        const b = this.box;
        this.place(this.current.x, this.current.y);
        const { x, y } = this.current;
        if (this.commit) {
          this.commit(x - b.homeX, y - b.homeY, b.region);
        } else {
          this.memory.place = { x: (x - b.left) / Math.max(1, b.right - b.left), y: (y - b.top) / Math.max(1, b.bottom - b.top) };
        }
      }
      resetHome() {
        this.stopFollowing(false);
        this.memory.place = null;
        if (this.reset) this.reset();
        else this.restore();
        if (!this.buddy.reduced && !this.buddy.asleep) this.buddy.play("greet");
      }
      showMenu(keyboard) {
        if (!this.measure()) return;
        this.router.dismissAll();
        this.tap = null;
        this.stopFollowing(true);
        this.buddy.action = null;
        this.buddy.choosing = true;
        this.anchor.setAttribute("aria-expanded", "true");
        this.menu = root.MineCodexPlay.open(this, keyboard);
      }
      dismiss(focus) {
        if (!this.menu) return;
        this.menu.remove();
        this.menu = null;
        this.buddy.choosing = false;
        this.anchor.setAttribute("aria-expanded", "false");
        if (focus && this.anchor.isConnected) this.anchor.focus({ preventScroll: true });
      }
      respond(kind, part) {
        const buddy = this.buddy;
        this.anchor.setAttribute("data-poked", "");
        this.view.clearTimeout(this.feedback);
        if ((kind === "follow" || kind === "fetch") && !buddy.reduced && !this.fixed && this.measure()) {
          this.stopFollowing(true);
          buddy.asleep = false;
          buddy.action = null;
          buddy.idleFor = 0;
          if (kind === "fetch") {
            if (root.MineCodexPlay.start(this)) this.anchor.setAttribute("data-catching", "");
            else buddy.play("hop");
          } else {
            this.follow = { start: buddy.t, pointer: buddy.pointer, dir: buddy.side };
            buddy.emit("motif", 4);
            this.anchor.setAttribute("data-following", "");
          }
        } else if (kind === "poke") buddy.poke(part);
        else buddy.play(kind === "follow" || kind === "fetch" ? "joy" : kind);
        this.feedback = this.view.setTimeout(() => {
          this.anchor.removeAttribute("data-poked");
          if (buddy.reduced) this.repaint();
        }, 850);
        if (buddy.reduced) this.repaint();
      }
      repaint() {
        const b = this.buddy;
        b.tick(b.last ?? 0, { state: b.state, reduced: b.reduced });
      }
      // Double tap: a short game of tag. Stay to one side of the pointer so
      // the next click still reaches its target, then go back to the last drop.
      advance(dt) {
        if (!this.follow) return;
        const b = this.buddy, a = this.follow, box = this.box;
        const t = b.t - a.start;
        if (t >= 6.2 || b.reduced) {
          this.stopFollowing(true);
          return;
        }
        if (a.advance) {
          a.advance();
          return;
        }
        const home = this.home();
        let tx = home.x, ty = home.y;
        if (t < 4.7) {
          if (b.pointer && b.pointer !== a.pointer) {
            const [px, py] = b.pointer;
            if (px < box.left + box.width) a.dir = -1;
            if (px > box.right) a.dir = 1;
            tx = px - box.width * (0.5 + 0.77 * a.dir);
            ty = py - box.height * 0.37;
          } else {
            tx += a.dir * box.width * (0.55 + 0.52 * Math.sin(t * 3.1));
            ty -= box.height * (0.16 + 0.12 * Math.sin(t * 4.2));
          }
        }
        const goal = this.constrain(tx, ty, true);
        const dx = goal.x - this.current.x, dy = goal.y - this.current.y;
        const dist = Math.max(1, Math.hypot(dx, dy));
        const speed = t < 4.7 ? box.width * 4.1 : Math.max(box.region.w, box.region.h) * 1.35;
        const factor = Math.min(1 - Math.exp(-7 * dt), dt * speed / dist);
        b.travel = Math.min(1, t * 5, (6.2 - t) * 3);
        this.place(this.current.x + dx * factor, this.current.y + dy * factor, false);
        b.side = t < 4.7 ? a.dir : dx < 0 ? -1 : 1;
      }
      stopFollowing(restore) {
        if (!this.follow) return;
        this.follow.toy?.remove();
        this.follow = null;
        this.buddy.target = null;
        this.buddy.travel = 0;
        this.anchor.removeAttribute("data-catching");
        this.anchor.removeAttribute("data-following");
        if (restore) this.restore();
      }
      dispose() {
        if (this.disposed) return;
        this.disposed = true;
        this.dismiss(false);
        this.resize.disconnect();
        this.styles.disconnect();
        this.router.remove(this);
        this.abort.abort();
        this.view.clearTimeout(this.feedback);
        this.stopFollowing(false);
        this.anchor.removeAttribute("data-poked");
        this.anchor.removeAttribute("data-carry");
        this.buddy.interactive(false);
        this.buddy.controls = null;
      }
    }
    root.MineCodexControls = { bind(buddy, anchor, options) {
      buddy.controls?.dispose();
      return new Controls(buddy, anchor, options);
    } };
  })(typeof window !== "undefined" ? window : globalThis);

  // prototypes/minecodex-host/live-buddy.js
  (function(root) {
    "use strict";
    const TAU2 = Math.PI * 2;
    const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
    const unit = (x) => clamp(x, 0, 1);
    const smooth = (x) => {
      x = unit(x);
      return x * x * (3 - 2 * x);
    };
    const easeOut = (x) => 1 - (1 - unit(x)) ** 3;
    const bump = (x) => Math.sin(Math.PI * unit(x));
    const windowed = (p, start, end, fade) => smooth((p - start) / fade) * smooth((end - p) / fade);
    const rand = (a, b) => a + Math.random() * (b - a);
    class Spring {
      value = 0;
      velocity = 0;
      to(goal, speed, dt) {
        const offset = this.value - goal;
        const u = this.velocity + speed * offset;
        const decay = Math.exp(-speed * dt);
        this.value = goal + (offset + u * dt) * decay;
        this.velocity = (this.velocity - speed * u * dt) * decay;
        return this.value;
      }
      reset() {
        this.value = this.velocity = 0;
      }
    }
    function cleanBorder(source) {
      const w = source.naturalWidth || source.width, h = source.naturalHeight || source.height;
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
    function measure(src, cols, rows) {
      const w = src.width, h = src.height, cw = w / cols, ch = h / rows;
      const pixels = src.getContext("2d").getImageData(0, 0, w, h).data;
      let left = w, top = h, right = 0, bottom = 0;
      const alpha = new Uint8Array(w * h);
      for (let i = 0; i < alpha.length; i++) {
        const a = alpha[i] = pixels[i * 4 + 3];
        if (a < 40) continue;
        const x = i % w, y = Math.floor(i / w);
        const u = x - Math.floor(x / cw) * cw, v = y - Math.floor(y / ch) * ch;
        left = Math.min(left, u);
        right = Math.max(right, u + 1);
        top = Math.min(top, v);
        bottom = Math.max(bottom, v + 1);
      }
      if (right <= left || bottom <= top) return null;
      const cell = { x: left, y: top, w: Math.min(cw, right) - left, h: Math.min(ch, bottom) - top };
      return { alpha, cell, cw, ch };
    }
    const duration = {
      greet: 1.05,
      highfive: 1.21,
      poke: 0.74,
      hop: 0.84,
      pat: 1.42,
      wink: 1.07,
      listen: 1.75,
      watch: 2.7,
      stretch: 1.93,
      step: 2.55,
      wake: 0.83,
      land: 0.62,
      joy: 1.86
    };
    const idle = {
      gentle: ["listen", "watch", "stretch", "wink", "step", "watch", "listen", "step"],
      quiet: ["listen", "step", "watch", "stretch", "listen", "watch", "step", "stretch"],
      lively: ["watch", "hop", "wink", "step", "greet", "stretch", "hop", "step"]
    };
    const blankFace = () => ({ smile: 0, shut: 0, wink: 0, winkSide: 1, concern: 0, surprise: 0, sleep: 0 });
    function jump(pose, t, height) {
      const takeOff = bump(t / 0.22);
      const air = unit((t - 0.2) / 0.57);
      const rise = 4 * air * (1 - air);
      const land = bump((t - 0.77) / 0.23);
      pose.lift += height * rise;
      pose.squash += 0.063 * takeOff + 0.072 * land - 0.036 * bump(air * 1.65);
      pose.nod += (takeOff - rise + land) * 3;
      pose.kick += rise * 0.56;
    }
    class Buddy {
      constructor(canvas, source, opt = {}) {
        this.c = canvas;
        this.x = canvas.getContext("2d");
        this.opt = {
          cols: 1,
          rows: 1,
          frames: 1,
          fps: 8,
          rowIdle: 0,
          rowThinking: 0,
          rowDone: 0,
          rowError: 0,
          accent: "#84cbf5",
          ...opt
        };
        this.t = 0;
        this.last = null;
        this.idleFor = 0;
        this.napUntil = null;
        this.state = "idle";
        this.stateAt = 0;
        this.breathPhase = 0;
        this.lastInterest = -10;
        this.reduced = false;
        this.gazeX = new Spring();
        this.gazeY = new Spring();
        this.neck = new Spring();
        this.swing = new Spring();
        this.snooze = new Spring();
        this.pickup = new Spring();
        this.pressure = new Spring();
        this.fx = [];
        this.pieces = [];
        this.nextBlink = rand(1.1, 3.1);
        this.nextIdle = rand(2.9, 5.1);
        this.noticed = -20;
        this.lastRub = -10;
        this.rub = 0;
        this.on = false;
        this.side = -1;
        this.roomLeft = this.roomRight = 0.2;
        this.headroom = 0.2;
        this.c.style.pointerEvents = "none";
        if (this.opt.managed) this.prepare(source);
        else {
          const img = this.loader = new Image();
          img.decoding = "async";
          img.onload = () => {
            if (this.disposed) return;
            try {
              this.prepare(img);
            } catch {
              this.failed("\u65E0\u6CD5\u8BFB\u53D6\u56FE\u7247");
            }
            this.loader = null;
          };
          img.onerror = () => this.failed("\u56FE\u7247\u52A0\u8F7D\u5931\u8D25");
          img.src = source;
        }
      }
      failed(reason) {
        if (this.disposed) return;
        this.error = reason;
        this.ready = false;
        this.opt.onError?.(reason);
      }
      prepare(img) {
        const { cols, rows, eyes } = this.opt;
        const width = img.naturalWidth || img.width, height = img.naturalHeight || img.height;
        if (!width || !height) return this.failed("\u56FE\u7247\u5C3A\u5BF8\u65E0\u6548");
        if (width * height > 2048 * 2048) return this.failed("\u56FE\u7247\u8FC7\u5927\uFF0C\u8BF7\u7F29\u5C0F\u540E\u518D\u8BD5");
        this.rig = root.MineCodexArt?.dango(this.c.ownerDocument, this.opt);
        if (this.rig) {
          const [w, h] = this.rig.model.size;
          this.sheet = { cw: 0, ch: 0, cell: { x: 0, y: 0, w, h } };
          this.tempo = this.rig.model.tempo;
          this.ready = true;
          return;
        }
        const single = cols === 1 && rows === 1;
        const model = single && root.MineCodexArt?.identify(width, height, eyes);
        if (single && (this.opt.clean ?? !!model)) this.src = cleanBorder(img);
        else {
          const c = this.src = this.c.ownerDocument.createElement("canvas");
          c.width = width;
          c.height = height;
          c.getContext("2d", { willReadFrequently: true }).drawImage(img, 0, 0);
        }
        this.sheet = measure(this.src, cols, rows);
        if (!this.sheet) return this.failed("\u56FE\u7247\u6CA1\u6709\u53EF\u89C1\u5185\u5BB9");
        if (model) this.rig = root.MineCodexArt.prepare(this.src, model);
        if (this.rig) {
          this.src.width = this.src.height = 0;
          this.src = null;
          this.sheet.alpha = null;
        } else if (eyes && cols === 1 && rows === 1) {
          this.hints = root.MineCodexArt?.hints(this.src, eyes);
        }
        this.tempo = this.rig?.model.tempo || 1;
        this.ready = true;
      }
      interactive(on) {
        this.on = on;
      }
      dispose() {
        this.disposed = true;
        this.on = this.ready = false;
        this.controls?.dispose();
        root.clearTimeout(this.relax);
        if (this.loader) this.loader.onload = this.loader.onerror = null;
        this.opt.onError = null;
        for (const part of this.rig?.parts || []) {
          part.canvas.width = part.canvas.height = 0;
        }
        this.rig = this.sheet = this.layout = null;
        this.fx.length = this.pieces.length = 0;
        if (this.src) this.src.width = this.src.height = 0;
        this.c.width = this.c.height = 0;
      }
      // Canvas corners move with the author’s animated layer. Reconstruct the
      // two transformed axes around the rect's centre (translation and transform
      // origins cancel). Only do style reads when a pointer is inside the rect.
      canvasAxes() {
        const canvas = this.c, w = canvas.clientWidth, h = canvas.clientHeight;
        let a = 1, b = 0, c = 0, d = 1;
        for (let n = canvas.parentElement; n; n = n.parentElement) {
          const transform = root.getComputedStyle(n).transform;
          if (transform !== "none") {
            const m = new DOMMatrixReadOnly(transform);
            [a, b, c, d] = [m.a * a + m.c * b, m.b * a + m.d * b, m.a * c + m.c * d, m.b * c + m.d * d];
          }
          if (n.matches(".ly,[data-minecodex-layer]")) break;
        }
        const det = a * d - b * c;
        if (!det || !w || !h) return null;
        return { a, b, c, d, det, w, h, spanX: Math.abs(a) * w + Math.abs(c) * h, spanY: Math.abs(b) * w + Math.abs(d) * h };
      }
      canvasPoint(px, py, r) {
        const axes = this.canvasAxes();
        if (!axes) return null;
        const { a, b, c, d, det, w, h, spanX, spanY } = axes;
        const u = ((px - r.left) / r.width - 0.5) * spanX;
        const v = ((py - r.top) / r.height - 0.5) * spanY;
        return [(0.5 + (u * d - v * c) / det / w) * this.c.width, (0.5 + (v * a - u * b) / det / h) * this.c.height];
      }
      // Project a moving wrist back through the same layer rotation and scale.
      // Called only when a ball is in reach. Unknown sprite sheets use the
      // outside of the visible frame as a soft contact point.
      handPoint(side) {
        const r = this.c.getBoundingClientRect();
        const axes = this.canvasAxes();
        if (!axes || !r.width || !r.height) return null;
        const { a, b, c, d, w, h, spanX, spanY } = axes;
        const { fw, fh, cx, top } = this.layout;
        const hand = this.grip || { x: cx + side * fw * 0.36, y: top + fh * 0.68, side };
        const x = hand.x - w * 0.5, y = hand.y - h * 0.5;
        return {
          x: r.left + r.width * (0.5 + (a * x + c * y) / spanX),
          y: r.top + r.height * (0.5 + (b * x + d * y) / spanY),
          side: hand.side
        };
      }
      // Invert the actual transform for each painted part. A shadow, spark,
      // transparent corner or gap inside a drawing can never consume a click.
      partAt(px, py, editing = false) {
        if (!this.on && !editing || !this.ready || !this.c.isConnected || !this.layout) return null;
        const r = this.c.getBoundingClientRect();
        if (!r.width || !r.height || px < r.left || px >= r.right || py < r.top || py >= r.bottom) return null;
        const point = this.canvasPoint(px, py, r);
        if (!point) return null;
        const [x, y] = point;
        for (let i = this.pieces.length - 1; i >= 0; i--) {
          const { a, b, c, d, e, f, alpha, width, left, top, right, bottom, name } = this.pieces[i];
          const det = a * d - b * c;
          if (!det) continue;
          const u = ((x - e) * d - (y - f) * c) / det;
          const v = ((y - f) * a - (x - e) * b) / det;
          if (u < left || v < top || u >= right || v >= bottom || alpha[Math.floor(v) * width + Math.floor(u)] < 40) continue;
          if (name === "sprite") {
            const height = (v - top) / (bottom - top);
            return height < 0.58 ? "head" : height > 0.87 ? "foot" : "body";
          }
          if (name === "head" && this.rig?.model.key === "slime" && v > (bottom - top) * 0.72) return "body";
          return name;
        }
        return null;
      }
      hit(x, y) {
        return !!this.partAt(x, y);
      }
      point(x, y) {
        if (x == null) {
          this.pointer = null;
          this.near = false;
          return;
        }
        if (!this.pointer || this.pointer[0] !== x || this.pointer[1] !== y) this.lastInterest = this.t;
        this.pointer = [x, y];
      }
      sense(e, part, covered = false) {
        if (!this.on || !this.layout || this.reduced || this.held || this.choosing) return;
        const { clientX: x, clientY: y } = e, prev = this.pointer;
        this.point(x, y);
        const { fw, fh, cx, foot } = this.layout;
        const r = this.c.getBoundingClientRect();
        const near = Math.hypot(x - r.left - cx, y - r.top - foot + fh * 0.56) < Math.max(fw, fh) * 1.14;
        if (covered || this.controls?.follow) {
          this.rub = 0;
          return;
        }
        if (near && !this.near && this.asleep && this.napUntil !== null && this.t - this.napAt > 1) {
          this.play("wake", x < r.left + cx ? -1 : 1);
          this.noticed = this.t;
        }
        if (near && !this.asleep) {
          this.idleFor = 0;
          if (!part && !this.near && this.t - this.noticed > 13 && this.state === "idle" && !this.action) {
            this.noticed = this.t;
            this.play("greet", x < r.left + cx ? -1 : 1);
          }
        }
        this.near = near;
        if (part !== "head" || !prev) {
          this.rub = 0;
          return;
        }
        if (this.t - this.lastRub > 0.53) this.rub = 0;
        this.lastRub = this.t;
        this.rub += Math.min(0.22, Math.hypot(x - prev[0], (y - prev[1]) * 0.55) / Math.max(32, fw));
        if (this.rub > 0.74 && this.action?.kind !== "pat") {
          this.rub = 0;
          this.play("pat");
        }
      }
      setState(next) {
        if (next === this.state) return;
        this.state = next;
        this.stateAt = this.t;
        this.napUntil = null;
        this.asleep = false;
        this.idleFor = 0;
        this.action = null;
        this.fx.length = 0;
        if (next === "done" && !this.reduced) this.play("joy");
      }
      play(kind, dir = this.pointer && this.pointer[0] < this.c.getBoundingClientRect().left + this.c.clientWidth / 2 ? -1 : 1) {
        if (!this.ready || this.disposed) return;
        root.clearTimeout(this.relax);
        this.idleFor = 0;
        this.napUntil = null;
        if (kind === "sleep") {
          this.asleep = true;
          this.action = null;
          this.fx.length = 0;
          return;
        }
        if (this.asleep && kind !== "joy" && kind !== "pat") kind = "wake";
        this.asleep = false;
        if (!Object.hasOwn(duration, kind)) return;
        this.action = { kind, at: this.t, duration: duration[kind] / this.tempo, dir };
        this.nextIdle = this.t + this.action.duration + rand(4.4, 8.5);
        if (this.reduced) {
          this.relax = root.setTimeout(() => {
            this.action = null;
            this.controls?.repaint();
          }, 850);
          return;
        }
        if (kind === "pat") this.emit("heart", 3);
        if (kind === "wink" || kind === "poke") this.emit("heart", 1);
        if (kind === "joy") this.emit("motif", 10);
        if (kind === "hop") this.emit("motif", 4);
        if (kind === "highfive") this.emit("touch", 3);
        if (kind === "wake") this.emit("spark", 2);
        if (kind === "land") this.emit("dust", 6);
      }
      poke(part) {
        this.play({ head: "wink", foot: "hop", hand: "highfive" }[part] || "poke");
      }
      hold(active) {
        this.action = null;
        this.held = active;
        this.napUntil = null;
        this.idleFor = 0;
        this.asleep = false;
        this.push = 0;
        if (active) this.heldAt = this.t;
        this.fx.length = 0;
        if (!active && !this.reduced) this.play("land");
      }
      emit(kind, n) {
        const phase = rand(-0.22, 0.22);
        for (let i = 0; i < n; i++) {
          const side = i % 2 ? 1 : -1;
          this.fx.push({
            kind,
            at: this.t + (kind === "heart" ? i * 0.18 : i * 0.02),
            dir: this.action?.dir || this.side,
            a: phase + TAU2 * i / n,
            s: rand(0.78, 1.19),
            side,
            drift: rand(0.3, 0.9)
          });
        }
        if (this.fx.length > 22) this.fx.splice(0, this.fx.length - 22);
      }
      blink(t) {
        const u = t - this.nextBlink;
        if (u < 0) return 0;
        if (u > 0.255) {
          this.nextBlink = t + (this.doubleBlink ? 0.105 : rand(2.35, 5.35));
          this.doubleBlink = !this.doubleBlink && Math.random() < 0.13;
          return 0;
        }
        return smooth(u / 0.077) * smooth((0.255 - u) / 0.128);
      }
      tick(now, { state = "idle", reduced = false } = {}) {
        if (!this.ready) return;
        const dt = this.last === null || reduced || this.reduced ? 0 : clamp((now - this.last) / 1e3, 0, 0.075);
        this.last = now;
        if (this.reduced !== reduced) {
          this.reduced = reduced;
          this.napUntil = null;
          this.controls?.dismiss(false);
          this.action = null;
          this.asleep = false;
          this.fx.length = 0;
          this.idleFor = 0;
          for (const spring of [this.gazeX, this.gazeY, this.neck, this.snooze, this.swing, this.pickup, this.pressure]) spring.reset();
        }
        this.t += dt;
        this.setState(state);
        this.controls?.advance(dt);
        if (reduced) {
          const key = [state, this.action?.kind, this.asleep, this.c.clientWidth, this.c.clientHeight, root.devicePixelRatio].join("/");
          if (this.lastStill === key) return;
          this.lastStill = key;
        } else this.lastStill = null;
        const t = this.t;
        if (this.action && t - this.action.at >= this.action.duration) this.action = null;
        const free = state === "idle" && !this.held && !this.pressing && !this.controls?.follow && !this.choosing && !this.action;
        if (free && !reduced && this.asleep && this.napUntil !== null && t >= this.napUntil) {
          this.asleep = false;
          this.play("stretch", this.side);
        } else if (free && !reduced && !this.asleep) {
          this.idleFor += dt;
          if (this.idleFor > 35) {
            this.play("sleep");
            this.napAt = t;
            this.napUntil = t + rand(25, 42) / this.tempo;
          } else if (t > this.nextIdle) {
            const list = this.tempo > 1.07 ? idle.lively : this.tempo < 0.95 ? idle.quiet : idle.gentle;
            let i = Math.floor(Math.random() * list.length);
            if (list[i] === this.idleKind) i = (i + 1) % list.length;
            this.idleKind = list[i];
            const quiet = this.idleFor;
            const dir = this.roomRight < 0.2 || this.roomLeft < 0.2 ? this.side : Math.random() < 0.5 ? -1 : 1;
            this.play(this.idleKind, dir);
            this.idleFor = quiet;
          }
        }
        const pose = this.pose(dt);
        this.draw(pose);
        this.controls?.follow?.afterDraw?.();
      }
      pose(dt) {
        const t = this.t, state = this.state, since = t - this.stateAt;
        const P = {
          ...blankFace(),
          lookX: 0,
          lookY: 0,
          tilt: 0,
          nod: 0,
          rock: 0,
          lift: 0,
          squash: 0,
          step: 0,
          kick: 0,
          stride: 0,
          sway: 0,
          wave: 0,
          waveSide: 1
        };
        if (this.reduced) {
          if (state === "done" || this.action) P.smile = P.shut = 1;
          if (state === "error") P.concern = 1;
          if (this.asleep) P.sleep = P.shut = 1;
          return P;
        }
        const time = t * this.tempo;
        const sleep = P.sleep = this.snooze.to(this.asleep ? 1 : 0, 7.5, dt);
        const picked = this.pickup.to(this.held ? 1 : 0, 21, dt);
        this.breathPhase = (this.breathPhase + dt * this.tempo * (2.08 - sleep * 0.87)) % TAU2;
        const breath = Math.sin(this.breathPhase) * 0.011;
        P.squash = -breath + sleep * 0.045;
        P.nod = -breath * 165 + sleep * 6;
        P.rock = Math.sin(time * 1.29) * 9e-3;
        P.shut = Math.max(sleep, this.blink(t));
        let tx = Math.sin(time * 0.61) * 0.18, ty = 0.02;
        const target = this.target || (t - this.lastInterest < 4.5 || this.near ? this.pointer : null);
        if (target && !this.asleep) {
          const r = this.c.getBoundingClientRect();
          tx = clamp((target[0] - r.left - r.width / 2) / Math.max(45, r.width * 0.66), -1, 1);
          ty = clamp((target[1] - r.top - r.height * 0.59) / Math.max(60, r.height * 0.75), -1, 1);
        }
        if (state === "thinking") {
          const glance = smooth(Math.sin(time * 2.45) * 1.6 + 0.5);
          tx = this.side * (0.28 + 0.42 * glance);
          ty = -0.48 + 0.64 * glance;
          P.nod += 3 * Math.sin(time * 4.2);
          P.tilt += 0.045 * Math.sin(time * 2.15);
        } else if (state === "error") {
          P.concern = smooth(since / 0.32);
          P.rock += Math.sin(since * 29) * 0.045 * (1 - smooth(since / 0.64));
          P.nod += P.concern * 5;
          P.squash += P.concern * 0.034;
          P.tilt -= P.concern * 0.052;
          ty = 0.76;
          tx *= 0.24;
        } else if (state === "done") {
          P.smile = 0.38 * smooth(since / 0.35);
        }
        const A = this.action;
        if (A) {
          const p = unit((t - A.at) / A.duration), dir = A.dir;
          const env = windowed(p, 0, 1, 0.21);
          switch (A.kind) {
            case "poke":
            case "hop":
            case "wake":
              jump(P, p, A.kind === "hop" ? 0.143 : 0.092);
              P.rock += dir * 0.055 * Math.sin(p * TAU2) * env;
              if (A.kind === "wake") P.surprise = env;
              else {
                P.smile = env;
                P.shut = Math.max(P.shut, windowed(p, 0.16, 0.79, 0.13));
              }
              break;
            case "joy":
              jump(P, p / 0.53, 0.15);
              jump(P, (p - 0.53) / 0.34, 0.068);
              P.tilt += Math.sin(p * TAU2) * env * 0.076;
              P.smile = Math.max(P.smile, env);
              P.shut = Math.max(P.shut, windowed(p, 0.1, 0.91, 0.13));
              break;
            case "wink":
              P.wink = windowed(p, 0.04, 0.79, 0.17);
              P.winkSide = dir > 0 ? 1 : 0;
              P.tilt += dir * env * 0.085;
              P.rock += dir * bump(p) * 0.037;
              P.smile = 0.85 * env;
              P.squash += 0.047 * bump(p * 3) - 0.032 * bump((p - 0.29) * 2);
              break;
            case "pat":
              P.smile = env;
              P.shut = Math.max(P.shut, env);
              P.tilt += dir * 0.073 * Math.sin(p * TAU2 * 1.1) * env;
              P.nod += 4 * Math.sin(p * TAU2 * 2.5) * env;
              P.squash += env * (0.021 + 0.036 * Math.sin(p * TAU2 * 2.5));
              break;
            case "step":
              P.stride = dir * 0.198 * bump(p) ** 2;
              P.step = Math.sin(TAU2 * p * 3) * env;
              P.lift += 0.036 * Math.abs(P.step);
              P.rock += 0.05 * P.step;
              tx = dir * Math.cos(p * Math.PI);
              break;
            case "stretch":
              P.squash -= 0.042 * bump(p * 1.24) - 0.04 * bump((p - 0.7) * 3.33);
              P.nod -= 4 * bump(p);
              P.shut = Math.max(P.shut, windowed(p, 0.16, 0.78, 0.23));
              P.surprise = windowed(p, 0.22, 0.77, 0.24) * 0.87;
              break;
            case "watch": {
              const angle = p * TAU2 * 1.14;
              P.visitor = { dx: dir * (0.45 - 0.22 * Math.sin(angle)), dy: 0.08 + 0.105 * Math.cos(angle), alpha: env };
              tx = dir * env * (0.77 - 0.27 * Math.sin(angle));
              ty = -env * (0.71 - 0.17 * Math.cos(angle));
              P.tilt += dir * 0.038 * env * Math.cos(angle - 0.55);
              P.smile = 0.47 * windowed(p, 0.41, 1, 0.24);
              P.waveSide = dir;
              P.wave = 0.62 * windowed(p, 0.45, 0.91, 0.17);
              break;
            }
            case "highfive":
              P.waveSide = dir;
              P.wave = env * (1.3 + 0.44 * Math.sin(p * TAU2 * 2.6));
              P.smile = env;
              P.shut = Math.max(P.shut, windowed(p, 0.23, 0.67, 0.14));
              P.tilt += dir * 0.073 * env;
              P.rock -= dir * 0.058 * bump(p);
              P.lift += 0.045 * bump((p - 0.1) * 1.42);
              break;
            case "greet":
            case "listen":
              P.waveSide = dir;
              P.tilt += dir * 0.067 * bump(p);
              P.nod -= 3 * bump(p);
              if (A.kind === "listen") tx = dir * Math.sin(p * TAU2);
              else P.wave = env * (1.34 + 0.36 * Math.sin(p * TAU2 * 2));
              break;
            case "land":
              P.squash += 0.093 * bump(p * 2.85) - 0.028 * bump((p - 0.33) * 2.3);
              P.shut = Math.max(P.shut, windowed(p, 0, 0.49, 0.12));
              P.smile = 0.64 * env;
              break;
          }
        }
        const pressure = this.pressure.to(this.pressing && !this.held ? 1 : 0, 33, dt);
        P.squash += 0.048 * pressure;
        P.nod += 4 * pressure;
        if (this.travel) {
          const beat = Math.sin(t * 15);
          P.step = beat * this.travel;
          P.lift += 0.073 * Math.abs(P.step);
          P.rock += 0.074 * P.step;
          P.smile = Math.max(P.smile, this.travel * 0.84);
          if (!this.target) ty = -0.7;
        }
        const game = this.controls?.follow;
        if (game?.toy) {
          const grasp = P.grasp = game.grasp;
          P.waveSide = game.dir;
          P.wave = 0.77 * grasp;
          P.smile = Math.max(P.smile, grasp * 0.72);
          if (!game.caught) P.shut *= 0.1;
          else {
            tx = this.side * 0.51;
            ty = 0.07;
          }
        }
        if (picked > 1e-3) {
          this.push *= Math.exp(-dt * 7);
          const sway = this.swing.to(this.push, 18, dt);
          P.sway = sway * 0.25 * picked;
          P.kick = picked * (0.7 + Math.sin((t - this.heldAt) * 16) * 0.43);
          P.step = Math.sin(t * 13) * picked;
          P.surprise = picked * (1 - smooth((t - this.heldAt - 0.46) / 0.33));
          P.smile = picked * 0.61 * smooth((t - this.heldAt - 0.64) / 0.25);
          P.tilt -= sway * 0.078;
          P.lift += 0.06 * picked;
          P.squash -= 0.042 * picked;
        }
        P.lookX = this.gazeX.to(tx, 15, dt);
        P.lookY = this.gazeY.to(ty, 14, dt);
        P.tilt += this.neck.to(0.045 * P.lookX + 0.079 * sleep, 7.5, dt);
        P.rock += (0.031 * P.lookX + 0.048 * sleep) * (1 - picked);
        P.nod += P.lookY * 4;
        if (!this.rig) P.rock += P.tilt * 0.73;
        return P;
      }
      draw(P) {
        const x = this.x, canvas = this.c;
        const w = canvas.clientWidth, h = canvas.clientHeight;
        if (!w || !h) return;
        const dpr = Math.min(
          this.opt.pixel ? 1 : Math.max(1.5, root.devicePixelRatio || 1),
          2,
          Math.sqrt(1024 * 1024 / (w * h))
        );
        const pw = Math.max(1, Math.round(w * dpr)), ph = Math.max(1, Math.round(h * dpr));
        if (canvas.width !== pw || canvas.height !== ph) {
          canvas.width = pw;
          canvas.height = ph;
        }
        x.setTransform(pw / w, 0, 0, ph / h, 0, 0);
        x.clearRect(0, 0, w, h);
        x.imageSmoothingEnabled = !this.opt.pixel;
        x.imageSmoothingQuality = "medium";
        const o = this.opt, { cell, cw, ch } = this.sheet;
        const row = this.state === "thinking" ? o.rowThinking : this.state === "done" ? o.rowDone : this.state === "error" ? o.rowError : o.rowIdle;
        const frame = this.reduced ? 0 : Math.floor(this.t * o.fps) % o.frames;
        const ax = frame * cw + cell.x, ay = row * ch + cell.y;
        const k = Math.min(0.637 * w / cell.w, 0.689 * h / cell.h);
        const fw = cell.w * k, fh = cell.h * k;
        const foot = h * 0.936;
        const cx = w * 0.5 + fw * clamp(P.stride, -this.roomLeft, this.roomRight);
        const lift = Math.min(P.lift, this.headroom) * fh;
        const top = foot - lift - fh * (1 - P.squash);
        this.layout = { fw, fh, cx, foot, top };
        this.pieces.length = 0;
        this.grip = null;
        const air = unit(P.lift * 6);
        x.save();
        x.translate(cx, foot);
        x.scale(fw * (0.52 - 0.16 * air), fh * (0.066 - 0.022 * air));
        const shadow = x.createRadialGradient(0, 0, 0, 0, 0, 1);
        shadow.addColorStop(0, "#13132282");
        shadow.addColorStop(0.56, "#17132746");
        shadow.addColorStop(1, "#18152500");
        x.globalAlpha = 0.85 - 0.54 * air;
        x.fillStyle = shadow;
        x.fillRect(-1, -1, 2, 2);
        x.restore();
        const savePart = (name, alpha, width, left, top2, right, bottom) => {
          const { a, b, c, d, e, f } = x.getTransform();
          this.pieces.push({ a, b, c, d, e, f, alpha, width, left, top: top2, right, bottom, name });
        };
        x.save();
        x.translate(cx, foot - lift);
        x.rotate(P.rock);
        x.translate(0, -fh * 0.58);
        x.rotate(P.sway);
        x.translate(0, fh * 0.58);
        x.scale(1 + P.squash * 0.62, 1 - P.squash);
        if (o.face && !this.rig && !this.reduced) {
          if (Math.abs(P.lookX) > 0.19) this.facingLeft = P.lookX < 0;
          if (this.facingLeft) x.scale(-1, 1);
        }
        x.scale(k, k);
        x.translate(-ax - cell.w * 0.5, -ay - cell.h);
        if (this.rig) {
          root.MineCodexArt.draw(x, this.rig, P, (part, name, side, u, v) => {
            const { canvas: canvas2, left, top: top2, alpha } = part;
            x.drawImage(canvas2, left, top2);
            x.save();
            x.translate(left, top2);
            savePart(name, alpha, canvas2.width, 0, 0, canvas2.width, canvas2.height);
            if (name === "hand" && (!this.grip || side === P.waveSide)) {
              const m = this.pieces[this.pieces.length - 1];
              this.grip = {
                x: (m.a * (u - left) + m.c * (v - top2) + m.e) * w / pw,
                y: (m.b * (u - left) + m.d * (v - top2) + m.f) * h / ph,
                side
              };
            }
            x.restore();
          });
        } else {
          x.drawImage(this.src, ax, ay, cell.w, cell.h, ax, ay, cell.w, cell.h);
          if (this.hints) root.MineCodexArt.expression(x, this.src, this.hints, P);
          savePart("sprite", this.sheet.alpha, this.src.width, ax, ay, ax + cell.w, ay + cell.h);
        }
        x.restore();
        this.effects(x, cx + fh * (P.rock + P.tilt * 0.57), top, fw, fh, foot, P.visitor);
      }
      effects(x, hx, hy, fw, fh, foot, visitor) {
        const t = this.t, s = Math.max(6, Math.min(fw, fh) * 0.127);
        const side = this.side, red = this.reduced, mood = this.state;
        const accent = this.opt.accent;
        const motif = this.rig?.model.motif || "spark";
        if (!this.held && (mood === "thinking" || mood === "error")) {
          x.save();
          const error = mood === "error";
          x.translate(hx + side * fw * 0.445, Math.max(s * 1.18, hy + s * 0.06) + (red ? 0 : Math.sin(t * 3) * s * 0.09));
          x.scale(s, s);
          x.fillStyle = "#fffffff5";
          x.strokeStyle = "#26223748";
          x.lineWidth = 0.065;
          x.beginPath();
          x.roundRect(error ? -0.91 : -1.41, -0.84, error ? 1.82 : 2.82, 1.68, 0.8);
          x.fill();
          x.stroke();
          x.fillStyle = "#fffcf7";
          dot(x, -side * 0.69, 1, 0.19);
          dot(x, -side * 1.08, 1.31, 0.105);
          if (error) {
            x.fillStyle = "#b6443b";
            x.beginPath();
            x.roundRect(-0.098, -0.53, 0.196, 0.68, 0.09);
            x.fill();
            dot(x, 0, 0.406, 0.118);
          } else {
            x.fillStyle = "#423d56";
            for (let i = 0; i < 3; i++) {
              const q = red ? 0.6 : (Math.sin(t * 6 - i * 1.28) + 1) * 0.5;
              x.globalAlpha = 0.45 + q * 0.55;
              dot(x, (i - 1) * 0.59, 0.13 - 0.25 * q, 0.144 + 0.034 * q);
            }
          }
          x.restore();
        }
        if (red) return;
        if (this.asleep) {
          x.save();
          x.strokeStyle = "#fff";
          x.lineJoin = x.lineCap = "round";
          x.shadowColor = "#31283c88";
          x.shadowBlur = 2;
          for (let i = 0; i < 2; i++) {
            const p = (t * 0.46 + i * 0.5) % 1;
            x.save();
            x.translate(hx + side * (fw * 0.29 + s * p * 1.63), hy + s * (0.43 - p * 1.83));
            x.scale(s * (0.53 + p * 0.52), s * (0.53 + p * 0.52));
            x.rotate(0.19 * side);
            x.lineWidth = 0.21;
            x.globalAlpha = bump(p);
            x.beginPath();
            x.moveTo(-0.38, -0.4);
            x.lineTo(0.38, -0.4);
            x.lineTo(-0.38, 0.4);
            x.lineTo(0.38, 0.4);
            x.stroke();
            x.restore();
          }
          x.restore();
        }
        if (visitor) {
          x.save();
          x.globalAlpha = visitor.alpha;
          ornament(x, hx + visitor.dx * fw, hy + visitor.dy * fh, s * 0.73, motif, accent, t * 5);
          x.restore();
        }
        if (this.travel && !this.controls?.follow?.toy) {
          const tx = hx + this.side * fw * (0.48 + 0.07 * Math.sin(t * 5));
          const ty = hy + fh * (0.19 + 0.1 * Math.sin(t * 4));
          x.save();
          x.globalAlpha = Math.min(1, this.travel * 2);
          ornament(x, tx, ty, s * 0.79, motif, accent, t * 6.5);
          x.restore();
        }
        if (!this.fx.length) return;
        this.fx = this.fx.filter((f) => t - f.at < (f.kind === "dust" ? 0.49 : 1.07));
        for (const f of this.fx) {
          const p = (t - f.at) / (f.kind === "dust" ? 0.49 : 1.07);
          if (p < 0) continue;
          x.save();
          x.globalAlpha = windowed(p, 0, 1, 0.18) * (1 - 0.64 * p);
          if (f.kind === "dust") {
            x.fillStyle = "#fff5de";
            dot(x, hx + f.side * fw * (0.17 + easeOut(p) * 0.44 * f.drift), foot - s * (0.26 + 0.24 * bump(p)), s * 0.125 * f.s);
          } else if (f.kind === "touch") {
            const r = easeOut(p * 1.54) * s * 1.21;
            x.globalAlpha *= 1 - smooth((p - 0.43) / 0.27);
            const gx = this.grip?.x ?? hx + f.dir * fw * 0.43;
            const gy = this.grip?.y ?? hy + fh * 0.656;
            ornament(x, gx + Math.cos(f.a) * r, gy + Math.sin(f.a) * r - p * s, s * 0.42 * f.s, "spark", "#ffda65", f.a + p);
          } else if (f.kind === "heart") {
            ornament(
              x,
              hx + f.side * fw * (0.24 + 0.14 * f.drift) + Math.sin(p * 6) * s * 0.31,
              hy + s * (0.57 - easeOut(p) * 1.62),
              s * 0.56 * f.s * (0.57 + 0.47 * bump(p * 1.4)),
              "hearts",
              "#ff6d91",
              p
            );
          } else {
            const a = f.a + p * 0.56;
            const radius = 0.43 + easeOut(p) * 0.214;
            const tx = hx + Math.cos(a) * fw * radius;
            const ty = hy + (0.39 - p * 0.1 + Math.sin(a) * radius * 0.89) * fh;
            if (Math.abs(tx - hx) < fw * 0.35 && ty > hy + fh * 0.3 && ty < hy + fh * 0.73) {
              x.globalAlpha *= smooth((Math.abs(tx - hx) / fw - 0.18) / 0.17);
            }
            ornament(x, tx, ty, s * 0.37 * f.s, f.kind === "motif" ? motif : "spark", accent, t * 5 + f.a);
          }
          x.restore();
        }
      }
    }
    function dot(x, cx, cy, r) {
      x.beginPath();
      x.arc(cx, cy, r, 0, TAU2);
      x.fill();
    }
    function ornament(x, px, py, r, kind, accent, phase) {
      x.save();
      x.translate(px, py);
      x.scale(r, r);
      x.rotate(0.27 * Math.sin(phase));
      x.strokeStyle = "#fffdf5";
      x.fillStyle = accent;
      x.lineWidth = 0.13;
      x.lineJoin = x.lineCap = "round";
      switch (kind) {
        case "petal":
          x.rotate(phase * 0.4);
          x.fillStyle = "#fff0e4";
          x.strokeStyle = "#dc6788";
          x.lineWidth = 0.1;
          for (let i = 0; i < 5; i++) {
            x.rotate(TAU2 / 5);
            dot(x, 0, -0.65, 0.44);
            x.stroke();
          }
          x.fillStyle = "#ffbf40";
          dot(x, 0, 0, 0.45);
          break;
        case "wings":
          x.scale(0.68 + 0.32 * Math.sin(phase * 2), 1);
          for (const dir of [-1, 1]) {
            x.save();
            x.scale(dir, 1);
            x.beginPath();
            x.moveTo(0, 0.15);
            x.bezierCurveTo(0.09, -1.23, 1.56, -1.52, 1.04, -0.34);
            x.quadraticCurveTo(0.95, -0.02, 0.43, 0.14);
            x.bezierCurveTo(1.19, 0.26, 0.6, 1.27, 0, 0.39);
            x.fillStyle = "#c7adff";
            x.fill();
            x.stroke();
            x.restore();
          }
          x.fillStyle = "#fffaf4";
          dot(x, 0, 0, 0.22);
          break;
        case "hearts":
          x.beginPath();
          x.moveTo(0, 0.94);
          x.bezierCurveTo(-1.92, -0.36, -0.68, -1.5, 0, -0.55);
          x.bezierCurveTo(0.68, -1.5, 1.92, -0.36, 0, 0.94);
          x.fillStyle = "#ff7194";
          x.fill();
          x.stroke();
          x.fillStyle = "#fff8ec";
          dot(x, -0.48, -0.43, 0.14);
          break;
        case "water":
        case "mist":
        case "orbit":
          x.fillStyle = kind === "water" ? "#86c8fbaa" : "#92e7d896";
          dot(x, 0, 0, 0.81);
          x.stroke();
          x.fillStyle = "#fff";
          dot(x, -0.32, -0.31, 0.18);
          if (kind === "orbit") {
            x.beginPath();
            x.ellipse(0, 0, 1.36, 0.36, -0.57, 0, TAU2);
            x.stroke();
          }
          break;
        case "gust":
          x.rotate(phase);
          x.beginPath();
          x.moveTo(-0.58, 0.86);
          x.quadraticCurveTo(-0.9, -0.6, 0.7, -0.99);
          x.quadraticCurveTo(0.98, 0.71, -0.58, 0.86);
          x.fillStyle = "#aee8b8";
          x.fill();
          x.stroke();
          break;
        case "embers":
          x.beginPath();
          x.moveTo(-0.1, -1.35);
          x.bezierCurveTo(0.04, -0.2, -1.32, 0.07, -0.4, 0.74);
          x.bezierCurveTo(0.34, 1.26, 1.51, 0.16, -0.1, -1.35);
          x.fillStyle = "#ff9941";
          x.fill();
          x.stroke();
          x.fillStyle = "#fffbc2";
          dot(x, 0, 0.39, 0.34);
          break;
        case "gems":
        case "stone":
          x.beginPath();
          x.moveTo(0, -1.15);
          x.lineTo(0.84, -0.18);
          x.lineTo(0, 1.07);
          x.lineTo(-0.84, -0.18);
          x.closePath();
          x.fill();
          x.stroke();
          x.beginPath();
          x.moveTo(-0.76, -0.18);
          x.lineTo(0.76, -0.18);
          x.stroke();
          break;
        default:
          x.beginPath();
          x.moveTo(0, -1.15);
          x.quadraticCurveTo(0.09, -0.18, 1, 0);
          x.quadraticCurveTo(0.08, 0.13, 0, 1.15);
          x.quadraticCurveTo(-0.09, 0.17, -1, 0);
          x.quadraticCurveTo(-0.1, -0.19, 0, -1.15);
          x.fill();
          x.stroke();
      }
      x.restore();
    }
    root.MineCodexBuddy = { Buddy, cleanBorder };
  })(typeof window !== "undefined" ? window : globalThis);

  // engine/minecodex/renderer-buddy.mjs
  function mountCompanion(body, layer, bitmap, scene, budget, positions = /* @__PURE__ */ new Map()) {
    const doc = body.ownerDocument;
    const view = doc.defaultView;
    const button = doc.createElement("button");
    button.type = "button";
    button.setAttribute("data-minecodex-buddy", "");
    button.setAttribute("aria-label", "\u548C\u5C0F\u73A9\u5076\u4E92\u52A8");
    button.setAttribute("aria-description", "\u6309\u56DE\u8F66\u6216\u7A7A\u683C\u9017\u73A9\uFF0C\u65B9\u5411\u952E\u79FB\u52A8\uFF0CHome \u952E\u56DE\u5230\u539F\u4F4D\uFF0CShift \u52A0 F10 \u6253\u5F00\u4E92\u52A8\u83DC\u5355\u3002");
    button.setAttribute("aria-keyshortcuts", "ArrowUp ArrowDown ArrowLeft ArrowRight Home Shift+F10");
    button.dataset.state = scene.state;
    const canvas = doc.createElement("canvas");
    canvas.setAttribute("aria-hidden", "true");
    button.append(canvas);
    body.append(button);
    const actor = new view.MineCodexBuddy.Buddy(canvas, bitmap, {
      ...layer.props,
      managed: true,
      builtin: layer.asset.builtin,
      accent: scene.accent,
      eyes: layer.asset.eyes
    });
    if (!actor.ready) {
      actor.dispose();
      button.remove();
      return null;
    }
    if (!positions.has(layer.id)) positions.set(layer.id, {});
    const memory = positions.get(layer.id);
    view.MineCodexControls.bind(actor, button, { memory });
    const motion = view.matchMedia("(prefers-reduced-motion: reduce)");
    const paint = (seconds) => actor.tick(seconds * 1e3, { state: scene.state, reduced: motion.matches });
    paint.live = true;
    paint.interacting = () => scene.state !== "idle" || actor.held || actor.pressing || actor.choosing || actor.controls?.follow || actor.action || actor.fx.length || actor.t - actor.lastInterest < 0.6;
    budget.events.signal.addEventListener("abort", () => actor.dispose(), { once: true });
    return paint;
  }
  var buddyStyles = `
[data-minecodex-buddy] {
  all:initial; display:block; position:relative; width:100%; height:100%;
  pointer-events:none; border-radius:32%; -webkit-app-region:no-drag;
}
[data-minecodex-buddy] canvas {
  display:block; position:absolute; left:-30%; top:-40%; width:160%; height:140%; pointer-events:none;
}
[data-minecodex-buddy]:focus-visible { outline:2px solid #88bfff; outline-offset:2px; box-shadow:0 0 0 4px #16234288; }
[data-minecodex-buddy][data-hover] canvas { filter:drop-shadow(0 1px 3px #fff6); }
[data-minecodex-buddy][data-carry] canvas { filter:drop-shadow(0 4px 6px #14223640); }
@media (prefers-reduced-motion:reduce) {
  [data-minecodex-buddy][data-poked] canvas { filter:drop-shadow(0 0 6px #ffcfdb); }
}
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
    const homeElement = selectors.get("home-route-css") || homeSelector;
    const chatSelector = selectors.get("thread-surface");
    const settingsSelector = selectors.get("settings-panel");
    const readChatKey = options.getChatKey ?? (() => readActiveChatKey(doc));
    const observeDesktopChat = !options.onChatScope && !options.getChatKey;
    const composerSelector = selectors.get("composer-chrome");
    const sideSelector = selectors.get("left-panel") || "aside.app-shell-left-panel";
    const hasBuddy = work.layers.some((layer) => layer.visible !== false && layer.type === "sprite" && layer.props.live);
    const positions = /* @__PURE__ */ new Map();
    const attachBuddy = (...args) => mountCompanion(...args, positions);
    const detectQuota = hasBuddy || work.theme?.look === "gallery-messi" || work.layers.some((layer) => layer.visible !== false && layer.react?.error && layer.react.error !== "none");
    const sendModule = work.layers.find((layer) => layer.type === "sendButton" && layer.visible !== false);
    const sendButton = composerSelector && sendModule ? createSendButtonEffect(doc, sendModule.props, work, options.resolveBitmap) : null;
    let sceneWork = sendModule ? { ...work, layers: work.layers.filter((layer) => layer.type !== "sendButton") } : work;
    root.setAttribute("data-minecodex-overlay", "");
    root.style.pointerEvents = "none";
    const overlay = "[data-minecodex-overlay]";
    const layered = "[data-minecodex-host][data-minecodex-layered]";
    const shellWithBackground = `:is(${shellSelector})${layered}`;
    const withoutWallpaper = `:root:not([data-dream-skin="active"]) ${shellWithBackground}`;
    const framed = `:is([data-app-shell-frame], body)${layered}`;
    const framedIn = (scene) => `${framed}[data-minecodex-host="${scene}"]`;
    const greeting = "[data-minecodex-greeting]";
    const rail = Math.min(0.62, Math.max(0, (work.theme?.sideA ?? 0.7) * 0.66));
    const lightArtwork = work.theme?.ink === "light";
    const styles = doc.createElement("style");
    styles.textContent = `
    ${overlay} { display: contents; }
    @container mcTodo (height < 94px) {
      ${overlay} [data-minecodex-todo] { visibility: hidden; }
    }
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
    :is(${contract.appearanceSignal.dark}, html[data-dream-shell="dark"]) ${framed} {
      --mc-ink-base: 9 12 24;
      --mc-rail-tint: ${lightArtwork ? Math.max(0.63, rail) : rail};
    }
    ${framed} [data-app-shell-surface-backing]::before,
    ${framed} :is([data-app-shell-surface-backing], ${shellSelector}, ${homeElement}, ${chatSelector},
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
    ${framedIn("chat")} :is(${shellSelector}) {
      background: rgb(var(--mc-ink-base) / .56) !important;
    }
    ${withoutWallpaper},
    ${withoutWallpaper} :is(${homeElement}, ${chatSelector}),
    ${shellWithBackground} :is([class*="WorkspaceContent-"], [class*="_WorkspaceContent_"]) {
      background-color: transparent !important;
      background-image: none !important;
    }
  `;
    const welcome = `${framedIn("home")} ${greeting}`;
    const icon = selectors.get("home-icon") || '[data-testid="home-icon"]';
    const onArtwork = `color: ${lightArtwork ? "#352d26" : "#f9fbff"}; text-shadow: 0 1px 5px ${lightArtwork ? "#fff9" : "#000d"};`;
    const suggestions = selectors.get("home-suggestions") || ".home-suggestions";
    styles.textContent += `
    ${framedIn("home")} [data-minecodex-plain-home] :is(.heading-xl, .heading-xl ~ p, ${suggestions}) {
      ${onArtwork}
      --color-text: ${lightArtwork ? "#352d26" : "#f9fbff"};
      --color-text-secondary: var(--color-text);
      --color-text-tertiary: var(--color-text);
      --color-codex-description: var(--color-text);
    }
    ${framedIn("home")} [data-minecodex-plain-home] ${suggestions} button {
      background-color: rgb(${lightArtwork ? "255 255 255" : "8 15 26"} / .58) !important;
    }
  `;
    if (work.theme?.hideGreeting) {
      const parent = `:is([data-app-shell-frame], body, ${shellSelector})[data-minecodex-host="home"]`;
      const route = `:is(${parent} ${homeElement}, ${parent}:is(${homeElement}))`;
      const action = ':is(button, a, input, select, textarea, summary, [role="button"], [role="link"], [aria-haspopup], [onclick], [contenteditable="true"])';
      const decorative = `${icon}:not(${action}, [tabindex], ${action} *, :has(${action}, [tabindex]))`;
      const controls = `${welcome} [data-minecodex-greeting-row]`;
      const project = `${controls}:has(> .heading-xl ${action})`;
      styles.textContent += `
      ${route} ${decorative}:not(:is(aside, dialog, [role="dialog"], [role="menu"], ${composerSelector}) *) { display: none !important; }
      ${welcome}[data-minecodex-greeting="bare-row"] { padding-bottom: 24px !important; }
      ${welcome}[data-minecodex-greeting^="bare"] [data-minecodex-greeting-row] {
        translate: 0 clamp(24px, 5vh, 56px);
      }
      ${project} {
        flex-direction: row; width: fit-content; max-width: min(56vw, 100%); gap: 6px; align-items: center;
        background: rgb(var(--mc-ink-base) / .58); border-radius: 18px; padding: 5px 11px;
        backdrop-filter: blur(12px);
      }
      ${controls} > .heading-xl:not(${action}) { font-size: 0; line-height: 0; min-width: 0; }
      ${controls} > .heading-xl:not(${action}):not(:has(${action})) { display: none; }
      ${controls} > .heading-xl ${action} {
        font-size: 13px !important; line-height: 20px !important; min-height: 24px; max-width: 100%;
        white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
      }
    `;
    } else {
      styles.textContent += `
      ${welcome} :is(${icon}, ${icon} + .heading-xl) { ${onArtwork} }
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
    let failedStart;
    let frame = null;
    let hiddenRefresh = null;
    let disposed = false;
    let mountedShell;
    let homeArea;
    let resize;
    let observedComposer;
    let observedTitlebar;
    const marks = /* @__PURE__ */ new Map();
    function mark(name, element, value = "") {
      const previous = marks.get(name);
      if (previous && previous !== element) previous.removeAttribute(name);
      if (!element) {
        marks.delete(name);
        return;
      }
      marks.set(name, element);
      if (element.getAttribute(name) !== value) element.setAttribute(name, value);
    }
    function markHost(scene) {
      const parent = root.parentElement;
      mark("data-minecodex-host", parent, scene);
      mark("data-minecodex-layered", [...root.children].some((plane) => plane.dataset.minecodexPlane === "background" && plane.querySelector(":scope > [data-minecodex-region]")) ? parent : null);
      const start = scene === "home" && homeArea?.isConnected ? homeArea : null;
      const nativeIcon = start?.querySelector(icon) ?? null;
      const area = nativeIcon?.closest('[class*="Greeting-"], [class*="_Greeting_"]') ?? null;
      const row = area && nativeIcon.nextElementSibling?.matches(".heading-xl") && nativeIcon.parentElement.matches("div") && nativeIcon.parentElement !== area ? nativeIcon.parentElement : null;
      const bare = area && ![...area.querySelectorAll("section")].some((section) => [...section.childNodes].some((node) => node.nodeType !== 8));
      const heading = area && nativeIcon.nextElementSibling?.matches(".heading-xl");
      mark("data-minecodex-greeting", area, bare ? heading ? "bare-row" : "bare" : "full");
      mark("data-minecodex-greeting-row", row);
      mark("data-minecodex-plain-home", nativeIcon ? null : start);
    }
    function measure() {
      if (!mountedShell || !root.isConnected) return;
      const zoom = root.parentElement.currentCSSZoom || 1;
      const { left, top } = mountedShell.getBoundingClientRect();
      const safeTop = Math.max(0, top, observedTitlebar?.getBoundingClientRect().bottom ?? 0) / zoom + 10;
      const input = observedComposer?.getBoundingClientRect();
      const safeBottom = (input?.height ? Math.min(input.top, view.innerHeight) : view.innerHeight) / zoom - 8;
      const set = (name, n) => {
        const value = `${Math.round(n * 100) / 100}px`;
        if (root.style.getPropertyValue(name) !== value) root.style.setProperty(name, value);
      };
      set("--minecodex-sidebar-width", Math.max(0, Math.min(view.innerWidth, left)) / zoom);
      set("--minecodex-widget-top", safeTop);
      set("--minecodex-widget-bottom", safeBottom);
      root.toggleAttribute("data-compact-widgets", safeBottom - safeTop < 380);
    }
    function observeBounds() {
      const titlebar = findVisible(root.parentElement, "[data-app-shell-titlebar], [data-app-shell-header-edge-scroll]");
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
      for (const name of [...marks.keys()]) mark(name, null);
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
      const chat = route(chatSelector);
      homeArea = route(homeSelector) || !chat && route(homeElement) || void 0;
      const home = Boolean(homeArea);
      if (!shell || home === Boolean(chat) || findVisible(doc, settingsSelector)) {
        clear();
        failedStart = void 0;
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
      let drawn = true;
      if (active) {
        drawn = active.update(context);
      } else {
        if (failedStart?.shell === shell && failedStart.scene === context.scene && failedStart.time === context.time) return;
        failedStart = void 0;
        if (options.canMount && !options.canMount()) return;
        parent.append(root);
        mountedShell = shell;
        if (view.ResizeObserver) {
          resize = new view.ResizeObserver(measure);
          resize.observe(shell);
          if (parent !== shell) resize.observe(parent);
        }
        try {
          active = startSceneSession(sceneWork, root, { ...options, context, mountCompanion: attachBuddy, playOpening: !started && options.playOpening !== false });
          started = true;
        } catch (error) {
          failedStart = { shell, ...context };
          clear();
          throw error;
        }
      }
      if (drawn && root.dataset.minecodexScene !== context.scene) root.dataset.minecodexScene = context.scene;
      markHost(root.dataset.minecodexScene);
      observeBounds();
      if (changedScope && chat) {
        const scope = { node: chat, key, observe: observeDesktopChat && key && composerSelector ? createChatStateObserver() : null };
        chatScope = scope;
        const update = (state) => {
          try {
            if (chatScope !== scope || scope.failed || !chat.isConnected || !visible(chat) || !Object.is(readChatKey(chat), scope.key) || findVisible(doc, settingsSelector) || !["idle", "thinking", "done", "error"].includes(state)) return false;
            hostState = state;
            return active.update({ hostState: state }, { retry: true });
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
          hostState = state;
          active.update({ hostState: state });
        }
      }
      if (sendButton) {
        if (sendModule.time && sendModule.time !== "all" && sendModule.time !== context.time) sendButton.reset();
        else sendButton.refresh(shell, chat, composerSelector, visible);
      }
    }
    const signals = [
      shellSelector,
      homeElement,
      chatSelector,
      settingsSelector,
      composerSelector,
      sideSelector,
      "[data-app-shell-frame]",
      "[data-app-shell-titlebar]",
      "[data-app-shell-header-edge-scroll]",
      icon,
      "[data-app-action-sidebar-thread-id]",
      "[data-local-conversation-final-assistant]",
      "[data-local-conversation-user-anchor]",
      "[data-message-author-role]",
      '[role="alert"]'
    ].filter(Boolean).join(", ");
    const carries = (node) => node.nodeType === 1 && (node.matches(signals) || node.querySelector(signals) !== null);
    function affectsHost({ type, target, attributeName, addedNodes, removedNodes }) {
      if (root.contains(target) || !target.isConnected) return false;
      if (type === "characterData") return Boolean(target.parentElement?.closest('[role="alert"]'));
      const typing = target.closest('[contenteditable="true"], textarea');
      const chat = chatScope?.node;
      const answer = chat && target !== chat && target.parentElement !== chat && chat.contains(target) && !target.closest('[role="alert"]') && !(composerSelector && target.closest(composerSelector));
      if (!typing && !answer) return true;
      if (type === "attributes") return attributeName.startsWith("data-") || !typing && carries(target);
      return [...addedNodes, ...removedNodes].some(carries);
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
    function scheduleRefresh(hiddenDelay) {
      if (frame !== null || hiddenRefresh !== null || disposed) return;
      if (doc.hidden) hiddenRefresh = view.setTimeout(flushRefresh, hiddenDelay === 0 ? 0 : 200);
      else frame = view.requestAnimationFrame(flushRefresh);
    }
    function onVisibility() {
      if (frame === null && hiddenRefresh === null) return;
      cancelRefresh();
      scheduleRefresh(0);
    }
    const observer = new view.MutationObserver((records) => {
      if (mountedShell && records.some(({ type, target }) => type === "childList" && (target === root || target.parentElement === root))) {
        markHost(root.dataset.minecodexScene);
      }
      if (records.some(affectsHost)) scheduleRefresh();
    });
    try {
      refresh();
      observer.observe(doc.documentElement, {
        childList: true,
        subtree: true,
        characterData: detectQuota,
        attributeFilter: [
          "class",
          "data-theme",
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
    function updateLayers(next) {
      if (disposed) return false;
      const nextScene = sendModule ? { ...next, layers: next.layers.filter((layer) => layer.type !== "sendButton") } : next;
      if (active && !active.replaceWork(nextScene)) return false;
      sceneWork = nextScene;
      failedStart = void 0;
      scheduleRefresh();
      return true;
    }
    return Object.freeze({ refresh: scheduleRefresh, updateLayers, get started() {
      return started;
    }, dispose() {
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

  // engine/minecodex/animation-quality.mjs
  var levels = ["eco", "balanced", "fine"];
  var windowMs = 5e3;
  function createAnimationQuality(view, work, preference) {
    const background = work.layers.some((l) => l.visible && l.region !== "launch" && l.type === "particles" && l.props.speed > 0);
    const companion = work.layers.some((l) => l.visible && l.region !== "launch" && l.type === "sprite" && l.props.live);
    const choices = background ? levels : companion ? ["eco", "fine"] : ["fine"];
    let mode, revision, level, reason, display, settleUntil;
    let previous, elapsed, missed, total, slow, fast, cooldown, trial;
    let period = 1e3 / 60;
    const backoff = { up: 0, down: 0 };
    const attempts = { up: 0, down: 0 };
    const intervals = [];
    function clearSamples() {
      elapsed = missed = total = 0;
      intervals.length = 0;
    }
    function interrupt() {
      previous = void 0;
      slow = fast = 0;
      clearSamples();
    }
    function restart() {
      level = mode === "auto" ? "fine" : mode;
      reason = mode !== "auto" ? "manual" : choices.length === 1 ? "static" : "sampling";
      trial = null;
      cooldown = 0;
      backoff.up = backoff.down = attempts.up = attempts.down = 0;
      period = 1e3 / 60;
      interrupt();
    }
    function configure(next) {
      const value = next?.mode === "auto" || levels.includes(next?.mode) ? next.mode : "fine";
      if (value === mode && revision === next?.revision) return;
      mode = value;
      revision = next?.revision;
      restart();
    }
    function evaluate(loss, highLoad) {
      const threshold = highLoad ? 0.16 : 0.2;
      if (trial) {
        trial.samples.push(loss);
        if (trial.samples.length < 2) return;
        const after = (trial.samples[0] + loss) / 2;
        const improved = trial.down ? after < trial.before - 0.04 : after < threshold / 2;
        const direction = trial.down ? "down" : "up";
        if (!improved) {
          level = trial.original;
          backoff[direction] = [60, 180, 360][Math.min(2, attempts[direction]++)];
        } else {
          attempts[direction] = backoff[direction] = 0;
        }
        reason = improved ? trial.down ? "relief" : "stable" : "retained";
        trial = null;
        cooldown = improved ? 3 : 12;
        return;
      }
      if (backoff.up > 0) backoff.up--;
      if (backoff.down > 0) backoff.down--;
      if (cooldown > 0) {
        cooldown--;
        return;
      }
      slow = loss > threshold ? slow + 1 : 0;
      fast = loss < 0.025 ? fast + 1 : 0;
      const down = slow >= 3;
      const index = choices.indexOf(level);
      if (down && !backoff.down && index > 0 || !backoff.up && fast >= 6 && index < choices.length - 1) {
        trial = { original: level, down, before: loss, samples: [] };
        level = choices[index + (down ? -1 : 1)];
        reason = down ? "testing" : "recovering";
        slow = fast = 0;
      } else if (loss <= threshold && level === "fine") reason = "stable";
    }
    function sample(now) {
      if (mode !== "auto" || choices.length === 1) return;
      const w = view.innerWidth, h = view.innerHeight, scale = view.devicePixelRatio || 1;
      if (!display || w !== display.w || h !== display.h || scale !== display.scale) {
        if (!display || display.scale !== scale) restart();
        else {
          if (trial) {
            level = trial.original;
            trial = null;
            reason = "retained";
          }
          interrupt();
        }
        display = { w, h, scale };
        settleUntil = now + 1200;
      }
      if (now < settleUntil) return;
      const dt = now - previous;
      previous = now;
      if (!(dt > 0) || dt > 250) {
        interrupt();
        previous = now;
        return;
      }
      if (intervals.length < 120) intervals.push(dt);
      elapsed += dt;
      const slots = Math.max(1, Math.round(dt / period));
      missed += slots - 1;
      total += slots;
      if (elapsed < windowMs) return;
      intervals.sort((a, b) => a - b);
      const estimate = Math.max(1e3 / 240, Math.min(1e3 / 60, intervals[Math.floor(intervals.length / 10)]));
      if (Math.abs(period - estimate) > 1.5) {
        period = estimate;
        interrupt();
        return;
      }
      evaluate(missed / total, w * h * scale * scale >= 4e6 && background && companion);
      clearSamples();
    }
    configure(preference);
    return {
      get level() {
        return level;
      },
      configure,
      sample,
      interrupt,
      status() {
        return { mode, revision, level, reason: view.document.hidden ? "hidden" : view.matchMedia("(prefers-reduced-motion: reduce)").matches ? "reduced" : reason };
      }
    };
  }

  // engine/minecodex/renderer-work.mjs
  var MAX_PIXELS = 16 * 1024 * 1024;
  var MAX_EDGE = 2048;
  async function shrink(view, bitmap, ratio, [cols, rows] = [1, 1]) {
    const cells = (edge, count) => count * Math.floor(edge / count) || Math.max(1, Math.floor(edge));
    const width = cells(bitmap.width * ratio, cols), height = cells(bitmap.height * ratio, rows);
    while (ratio < 1) {
      const last = ratio >= 0.5, larger = bitmap;
      try {
        bitmap = await view.createImageBitmap(larger, {
          resizeWidth: last ? width : cells(larger.width / 2, cols),
          resizeHeight: last ? height : cells(larger.height / 2, rows),
          resizeQuality: ratio > 0.5 ? "high" : "medium"
        });
      } finally {
        larger.close();
      }
      ratio = last ? 1 : ratio * 2;
    }
    return bitmap;
  }
  function embeddedBlob(view, data) {
    const comma = data.indexOf(",");
    const type = data.slice(5, comma - ";base64".length);
    const encoded = view.atob(data.slice(comma + 1));
    const bytes = Uint8Array.from(encoded, (character) => character.charCodeAt(0));
    return new view.Blob([bytes], { type });
  }
  function hostKey(work) {
    const visible = work.layers.filter((l) => l.visible);
    return JSON.stringify([
      work.theme,
      visible.find((l) => l.type === "sendButton"),
      visible.some((l) => l.type === "todo"),
      visible.some((l) => l.type === "sprite" && l.props.live && l.region !== "launch"),
      visible.some((l) => l.type === "particles" && l.props.speed && l.region !== "launch"),
      visible.some((l) => l.react.error !== "none")
    ]);
  }
  async function openRendererWork(input, root, contract, options = {}) {
    const result = validateWork(input);
    if (!result.ok) throw new TypeError(result.errors[0]);
    const work = result.work;
    const view = root?.ownerDocument?.defaultView;
    if (!view || root.parentNode) throw new TypeError("Expected a detached browser overlay");
    const bitmaps = /* @__PURE__ */ new Map();
    const videos = /* @__PURE__ */ new Map();
    const referenced = /* @__PURE__ */ new Set();
    const openingOnly = /* @__PURE__ */ new Set();
    for (const layer of work.layers) {
      if (!layer.visible || !layer.props.asset) continue;
      (layer.region === "launch" ? openingOnly : referenced).add(layer.props.asset);
    }
    for (const id2 of referenced) openingOnly.delete(id2);
    if (options.playOpening !== false && work.launch.when !== "never") {
      for (const id2 of openingOnly) referenced.add(id2);
    }
    function gridOf(layers) {
      const multiple = (a, b) => {
        let n = a;
        while (n % b) n += a;
        return n;
      };
      const cuts = /* @__PURE__ */ new Map();
      for (const layer of layers) {
        if (!layer.visible || layer.type !== "sprite") continue;
        const { asset, cols, rows, live } = layer.props;
        const single = cols * rows === 1;
        if (!asset || single && !live) continue;
        const [x, y, whole] = cuts.get(asset) ?? [1, 1, false];
        cuts.set(asset, [multiple(x, cols), multiple(y, rows), whole || single]);
      }
      return cuts;
    }
    const grids = gridOf(work.layers);
    const smaller = /* @__PURE__ */ new Map();
    const pictures = /* @__PURE__ */ new Map();
    let remainingBytes = 384 * 1024 * 1024;
    const { signal } = options;
    function release() {
      for (const bitmap of bitmaps.values()) bitmap.close();
      bitmaps.clear();
      videos.clear();
    }
    function releaseOpening() {
      for (const id2 of openingOnly) {
        bitmaps.get(id2)?.close();
        bitmaps.delete(id2);
        videos.delete(id2);
      }
      openingOnly.clear();
    }
    function share() {
      const need = { fixed: 0, sheet: 0, other: 0 };
      for (const { kind, pixels } of pictures.values()) need[kind] += pixels;
      const room = MAX_PIXELS - need.fixed, kept = Math.min(room / 4, need.other);
      const part = (kind, pixels) => Math.min(1, Math.sqrt(pixels / need[kind]));
      return { fixed: 1, sheet: part("sheet", room - kept), other: part("other", Math.max(kept, room - need.sheet)) };
    }
    async function keep({ id: id2, eyes }, source) {
      const bitmap = await view.createImageBitmap(source), { width, height } = bitmap;
      const grid = grids.get(id2), kind = grid?.[2] && view.MineCodexArt?.identify(width, height, eyes) ? "fixed" : grid && grid[0] * grid[1] > 1 ? "sheet" : "other";
      const ratio = kind === "other" ? Math.min(1, MAX_EDGE / Math.max(width, height)) : 1;
      pictures.set(id2, { source, kind, grid, ratio, pixels: width * height * ratio ** 2 });
      const parts = share();
      for (const [key, picture] of pictures) {
        if (parts[picture.kind] === 1) continue;
        bitmaps.get(key)?.close();
        bitmaps.delete(key);
      }
      if (parts[kind] === 1) {
        if (ratio < 1) smaller.set(id2, String(grid));
        bitmaps.set(id2, await shrink(view, bitmap, ratio));
      } else bitmap.close();
    }
    async function keepWaiting() {
      const parts = share();
      for (const [id2, { source, kind, grid, ratio }] of pictures) {
        if (parts[kind] === 1) continue;
        signal?.throwIfAborted();
        try {
          smaller.set(id2, String(grid));
          bitmaps.set(id2, await shrink(view, await view.createImageBitmap(source), ratio * parts[kind], grid));
        } catch (error) {
          options.onError?.(error);
        }
      }
      pictures.clear();
    }
    try {
      let attach = function(next, target, opening, animation) {
        if (next.layers.some((l) => l.type === "todo" && l.visible) && typeof options.saveTodo === "function") {
          todoStore ??= createTodoStore({ state: options.todo, save: options.saveTodo, load: options.loadTodo });
        }
        return connectRendererHost(next, target, contract, {
          ...options,
          quality: animation,
          todoStore,
          releaseOpening,
          playOpening: opening,
          resolveBitmap: (id2) => bitmaps.get(id2) ?? options.resolveBitmap?.(id2),
          resolveVideo: (id2) => videos.get(id2) ?? options.resolveVideo?.(id2)
        });
      }, update = function(input2) {
        const { ok, work: next } = validateWork(input2);
        if (!ok || signal?.aborted || options.canMount && !options.canMount()) return false;
        for (const [id2, grid] of gridOf(next.layers)) if (smaller.has(id2) && smaller.get(id2) !== String(grid)) return false;
        const key = hostKey(next);
        if (signature === key) return host.updateLayers(next);
        const animation = createAnimationQuality(view, next, quality.status());
        const replacement = attach(next, root.ownerDocument.createElement("div"), false, animation);
        host.dispose();
        host = replacement;
        quality = animation;
        signature = key;
        return true;
      }, dispose = function() {
        signal?.removeEventListener("abort", dispose);
        try {
          host.dispose();
        } finally {
          release();
        }
      };
      for (const asset of work.assets) {
        signal?.throwIfAborted();
        if (!referenced.has(asset.id)) {
          delete asset.data;
          continue;
        }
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
          await keep(asset, source);
        } catch (error) {
          signal?.throwIfAborted();
          options.onError?.(error);
        } finally {
          delete asset.data;
        }
      }
      await keepWaiting();
      signal?.throwIfAborted();
      if (options.canMount && !options.canMount()) {
        release();
        return null;
      }
      let todoStore;
      let signature = hostKey(work);
      let quality = createAnimationQuality(view, work, options.quality);
      let host = attach(work, root, options.playOpening, quality);
      signal?.addEventListener("abort", dispose, { once: true });
      if (signal?.aborted) {
        dispose();
        signal.throwIfAborted();
      }
      return Object.freeze({
        refresh: () => host.refresh(),
        update,
        dispose,
        get quality() {
          return quality;
        },
        get started() {
          return host.started;
        }
      });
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
      update(work) {
        return active?.update(work) ?? false;
      },
      refresh() {
        active?.refresh();
      },
      // Whether the work was drawn, and with it its opening. Before that it only waits for the page.
      get started() {
        return active?.started ?? false;
      },
      setQuality(preference) {
        if (!active) return null;
        active.quality.configure(preference);
        return active.quality.status();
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
