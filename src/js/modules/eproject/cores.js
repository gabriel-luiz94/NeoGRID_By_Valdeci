/* Cores ACI / RGB / TrueColor e seletor de cor (paleta + preview). */

function clamp255(v) {
  const n = Math.round(Number(v));
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(255, n));
}
export function hexParaRgb(hex) {
  let s = String(hex || "").trim().replace(/^#/, "");
  if (s.length === 3) s = s.split("").map((c) => c + c).join("");
  if (!/^[0-9a-fA-F]{6}$/.test(s)) return null;
  return [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)];
}
export function rgbParaHex(rgb) {
  const a = Array.isArray(rgb) ? rgb : [0, 0, 0];
  return "#" + [clamp255(a[0]), clamp255(a[1]), clamp255(a[2])]
    .map((v) => v.toString(16).padStart(2, "0")).join("");
}
export function rgbParaTrueColor(rgb) {
  const a = Array.isArray(rgb) ? rgb : [0, 0, 0];
  return clamp255(a[0]) * 65536 + clamp255(a[1]) * 256 + clamp255(a[2]);
}
export function trueColorParaRgb(value) {
  const n = Math.max(0, Math.min(16777215, Math.round(Number(value) || 0)));
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
export function trueColorParaHex(value) { return rgbParaHex(trueColorParaRgb(value)); }

function hsvParaRgb(h, s, v) {
  const c = v * s;
  const hp = ((h % 360) + 360) % 360 / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  let r = 0, g = 0, b = 0;
  if (hp < 1) { r = c; g = x; }
  else if (hp < 2) { r = x; g = c; }
  else if (hp < 3) { g = c; b = x; }
  else if (hp < 4) { g = x; b = c; }
  else if (hp < 5) { r = x; b = c; }
  else { r = c; b = x; }
  const m = v - c;
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
}

/* Aproximacao da tabela ACI do AutoCAD (1-9 basicas, 10-249 = 24 matizes x
   10 tons, 250-255 cinzas). */
export function aciParaRgb(aci) {
  const n = Math.max(1, Math.min(255, Math.round(Number(aci) || 7)));
  const basicas = {
    1: [255, 0, 0], 2: [255, 255, 0], 3: [0, 255, 0], 4: [0, 255, 255],
    5: [0, 0, 255], 6: [255, 0, 255], 7: [248, 250, 252], 8: [128, 128, 128], 9: [192, 192, 192],
  };
  if (basicas[n]) return basicas[n];
  if (n >= 250) {
    const idx = n - 250;
    const cinzas = [51, 91, 132, 173, 214, 255];
    const v = cinzas[idx] != null ? cinzas[idx] : 255;
    return [v, v, v];
  }
  const k = n - 10;
  const matiz = Math.floor(k / 10);
  const tom = k % 10;
  const h = matiz * 15;
  const vals = [255, 255, 204, 204, 153, 153, 127, 127, 76, 76];
  const sats = [1, 0.5, 1, 0.5, 1, 0.5, 1, 0.5, 1, 0.5];
  return hsvParaRgb(h, sats[tom], vals[tom] / 255);
}
export function aciParaHex(aci) { return rgbParaHex(aciParaRgb(aci)); }

export function rgbParaAci(rgb) {
  const a = Array.isArray(rgb) ? rgb.map(clamp255) : [0, 0, 0];
  let melhor = 7, melhorD = Infinity;
  for (let i = 1; i <= 255; i++) {
    const b = aciParaRgb(i);
    const d = (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
    if (d < melhorD) { melhorD = d; melhor = i; }
  }
  return melhor;
}

export function normalizarCor(cor) {
  if (cor == null) return { aci: 7, rgb: null, trueColor: null };
  if (typeof cor === "number") return { aci: clampAci(cor), rgb: null, trueColor: null };
  if (typeof cor === "string") {
    const rgb = hexParaRgb(cor);
    if (rgb) return { aci: rgbParaAci(rgb), rgb: rgbParaHex(rgb), trueColor: rgbParaTrueColor(rgb) };
    return { aci: 7, rgb: null, trueColor: null };
  }
  const aci = clampAci(cor.aci != null ? cor.aci : (cor.cor != null ? cor.cor : 7));
  let tc = cor.trueColor != null ? Number(cor.trueColor) : null;
  if (tc == null && cor.truecolor != null) tc = Number(cor.truecolor);
  if (tc == null && cor.rgb) { const rg = hexParaRgb(cor.rgb); if (rg) tc = rgbParaTrueColor(rg); }
  if (tc != null && Number.isFinite(tc)) {
    const rgb = trueColorParaHex(tc);
    return { aci, rgb, trueColor: Math.max(0, Math.min(16777215, Math.round(tc))) };
  }
  return { aci, rgb: null, trueColor: null };
}
function clampAci(v) {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n >= 1 && n <= 255 ? n : 7;
}
export function parametrosCor(cor) {
  const c = normalizarCor(cor);
  if (c.trueColor != null && c.rgb) return { aci: c.aci, rgb: c.rgb, trueColor: c.trueColor };
  return { aci: c.aci };
}
export function cssDaCor(cor, fundoClaro = false) {
  const c = normalizarCor(cor);
  if (c.rgb) return c.rgb;
  if (c.aci === 7) return fundoClaro ? "#0b0d12" : "#f8fafc";
  return aciParaHex(c.aci);
}
export function rotuloCor(cor) {
  const c = normalizarCor(cor);
  if (c.trueColor != null && c.rgb) return `RGB ${c.rgb.toUpperCase()} · TC ${c.trueColor}`;
  if (c.aci === 7) return "Branco/Preto (7)";
  return `ACI ${c.aci} · ${aciParaHex(c.aci).toUpperCase()}`;
}
export function htmlBotaoCor(opts = {}) {
  const cor = normalizarCor(opts.cor);
  const id = opts.id ? ` id="${escapeAttr(opts.id)}"` : "";
  const attrs = opts.attrs ? " " + opts.attrs : "";
  const ctx = opts.ctx ? ` data-cor-ctx="${escapeAttr(opts.ctx)}"` : "";
  return `<button type="button" class="ep-color-trigger"${id}${ctx}${attrs} title="${escapeAttr(rotuloCor(cor))}">` +
    `<span class="ep-color-swatch" style="background:${cssDaCor(cor)}"></span>` +
    `<span class="ep-color-trigger-label">${escapeHtmlTxt(rotuloCor(cor))}</span></button>`;
}
function escapeAttr(s) { return String(s ?? "").replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;"); }
function escapeHtmlTxt(s) { return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); }
export function atualizarBotaoCor(btn, cor) {
  if (!btn) return;
  const c = normalizarCor(cor);
  const sw = btn.querySelector(".ep-color-swatch");
  if (sw) sw.style.background = cssDaCor(c);
  const lb = btn.querySelector(".ep-color-trigger-label");
  if (lb) lb.textContent = rotuloCor(c);
  btn.title = rotuloCor(c);
}

let popAberto = null;
function fecharPopCor() {
  if (!popAberto) return;
  const { el, cleanup } = popAberto;
  popAberto = null;
  try { if (cleanup) cleanup(); } catch (e) { /* */ }
  if (el && el.parentNode) el.parentNode.removeChild(el);
}
/* Abre o seletor de cores flutuante ancorado no botao. onApply recebe
   { aci, rgb?, trueColor? } (ACI 7 puro = adaptativo branco/preto). */
export function abrirColorPicker(anchor, corAtual, onApply) {
  fecharPopCor();
  const inicial = normalizarCor(corAtual);
  let rgb = inicial.rgb ? hexParaRgb(inicial.rgb) : aciParaRgb(inicial.aci);
  let aci = inicial.aci;
  let modoAci7 = inicial.aci === 7 && !inicial.rgb;
  let usarTrueColor = !!(inicial.rgb && inicial.trueColor != null);
  const pop = document.createElement("div");
  pop.className = "ep-color-pop";
  pop.innerHTML = `
    <div class="ep-cp-head"><span>Selecionar cor</span><button type="button" class="ep-cp-x" aria-label="Fechar">×</button></div>
    <div class="ep-cp-top">
      <span class="ep-cp-preview" id="epCpPreview"></span>
      <div class="ep-cp-info"><b id="epCpHex">—</b><small id="epCpTc">—</small></div>
    </div>
    <div class="ep-cp-fields">
      <label><span>ACI (1–255)</span><input type="number" id="epCpAci" min="1" max="255" step="1"></label>
      <label><span>R</span><input type="number" id="epCpR" min="0" max="255" step="1"></label>
      <label><span>G</span><input type="number" id="epCpG" min="0" max="255" step="1"></label>
      <label><span>B</span><input type="number" id="epCpB" min="0" max="255" step="1"></label>
      <label><span>Hex</span><input type="text" id="epCpHexIn" maxlength="7" spellcheck="false"></label>
      <label><span>True Color</span><input type="number" id="epCpTcIn" min="0" max="16777215" step="1"></label>
    </div>
    <div class="ep-cp-sec"><div class="ep-cp-title">Cores básicas</div><div class="ep-cp-basic" id="epCpBasic"></div></div>
    <div class="ep-cp-sec"><div class="ep-cp-title">Tabela ACI — 255 cores pré-definidas</div><div class="ep-cp-grid" id="epCpGrid"></div></div>
    <div class="ep-cp-actions">
      <button type="button" class="ep-btn small" id="epCpCancelar">Cancelar</button>
      <button type="button" class="ep-btn small primary" id="epCpAplicar">Aplicar</button>
    </div>`;
  document.body.appendChild(pop);
  const $p = (id) => pop.querySelector("#" + id);
  const inpAci = $p("epCpAci"), inpR = $p("epCpR"), inpG = $p("epCpG"), inpB = $p("epCpB");
  const inpHex = $p("epCpHexIn"), inpTd = $p("epCpTcIn"), prev = $p("epCpPreview");
  const txtHex = $p("epCpHex"), txtTc = $p("epCpTc");
  let sincronizando = false;
  const atualizarTela = (origem) => {
    const hex = rgbParaHex(rgb);
    const tc = rgbParaTrueColor(rgb);
    if (origem !== "aci") inpAci.value = String(aci);
    if (origem !== "rgb") { inpR.value = String(rgb[0]); inpG.value = String(rgb[1]); inpB.value = String(rgb[2]); }
    if (origem !== "hex") inpHex.value = hex.toUpperCase();
    if (origem !== "tc") inpTd.value = String(tc);
    const css = modoAci7 ? "#f8fafc" : hex;
    prev.style.background = css;
    prev.classList.toggle("aci7", modoAci7);
    txtHex.textContent = modoAci7 ? "Branco/Preto adaptativo (ACI 7)" : hex.toUpperCase();
    txtTc.textContent = modoAci7 ? "ACI 7 adaptativo"
      : (usarTrueColor ? `TrueColor ${tc} · RGB ${rgb.join(",")} · ACI ${aci}` : `Cor ACI ${aci} (índice do CAD)`);
  };
  const definirRgb = (rg, origem) => {
    if (sincronizando) return;
    sincronizando = true;
    rgb = [clamp255(rg[0]), clamp255(rg[1]), clamp255(rg[2])];
    if (origem !== "aci") { modoAci7 = false; usarTrueColor = true; }
    if (origem !== "aci") aci = rgbParaAci(rgb);
    atualizarTela(origem);
    sincronizando = false;
  };
  const definirAci = (n) => {
    aci = Math.max(1, Math.min(255, Math.round(Number(n) || 7)));
    usarTrueColor = false;
    modoAci7 = aci === 7;
    if (modoAci7) rgb = [248, 250, 252];
    else rgb = aciParaRgb(aci);
    sincronizando = true;
    atualizarTela("aci");
    sincronizando = false;
  };
  const aplicar = (obj) => {
    let c = obj;
    if (!c) {
      c = usarTrueColor
        ? { aci, rgb: rgbParaHex(rgb), trueColor: rgbParaTrueColor(rgb) }
        : { aci };
    }
    try { if (typeof onApply === "function") onApply(c); } finally { fecharPopCor(); }
  };
  // paleta basica + tabela ACI
  const basic = $p("epCpBasic"), grid = $p("epCpGrid");
  const addSwi = (parent, n, grande) => {
    const b = document.createElement("button");
    b.type = "button"; b.className = "ep-cp-sw" + (grande ? " big" : "") + (n === 7 ? " aci7" : "") + (n === aci && !modoAci7 ? " sel" : "");
    const hex = aciParaHex(n);
    b.style.background = n === 7 ? "linear-gradient(135deg,#fff 0 48%,#111 52% 100%)" : hex;
    b.title = `ACI ${n} · ${hex.toUpperCase()}`;
    b.dataset.aci = String(n);
    b.addEventListener("click", () => aplicar({ aci: n }));
    parent.appendChild(b);
  };
  [1, 2, 3, 4, 5, 6, 7, 8, 9, 250, 251, 252, 253, 254, 255].forEach((n) => addSwi(basic, n, true));
  for (let n = 1; n <= 255; n++) addSwi(grid, n, false);
  inpAci.addEventListener("change", () => definirAci(inpAci.value));
  inpR.addEventListener("change", () => definirRgb([inpR.value, rgb[1], rgb[2]]));
  inpG.addEventListener("change", () => definirRgb([rgb[0], inpG.value, rgb[2]]));
  inpB.addEventListener("change", () => definirRgb([rgb[0], rgb[1], inpB.value]));
  inpHex.addEventListener("change", () => { const rg = hexParaRgb(inpHex.value); if (rg) definirRgb(rg, "hex"); else atualizarTela("hex"); });
  inpTd.addEventListener("change", () => { const n = Math.max(0, Math.min(16777215, Math.round(Number(inpTd.value) || 0))); definirRgb(trueColorParaRgb(n), "tc"); });
  $p("epCpAplicar").addEventListener("click", () => aplicar());
  $p("epCpCancelar").addEventListener("click", fecharPopCor);
  pop.querySelector(".ep-cp-x")?.addEventListener("click", fecharPopCor);
  // estado inicial
  sincronizando = true; atualizarTela(); sincronizando = false;
  // posicao
  const r = anchor && anchor.getBoundingClientRect ? anchor.getBoundingClientRect() : { left: 20, bottom: 20, top: 20 };
  const pr = pop.getBoundingClientRect();
  let left = Math.min(window.innerWidth - pr.width - 8, Math.max(8, r.left));
  let top = r.bottom + 6;
  if (top + pr.height > window.innerHeight - 8) top = Math.max(8, r.top - pr.height - 6);
  pop.style.left = left + "px";
  pop.style.top = top + "px";
  // fecha ao clicar fora / Esc
  const onDown = (ev) => { if (!pop.contains(ev.target) && ev.target !== anchor && !(anchor && anchor.contains && anchor.contains(ev.target))) fecharPopCor(); };
  const onKey = (ev) => { if (ev.key === "Escape") { ev.preventDefault(); ev.stopPropagation(); fecharPopCor(); } };
  document.addEventListener("mousedown", onDown, true);
  document.addEventListener("keydown", onKey, true);
  popAberto = {
    el: pop,
    cleanup: () => {
      document.removeEventListener("mousedown", onDown, true);
      document.removeEventListener("keydown", onKey, true);
    },
  };
  return pop;
}
