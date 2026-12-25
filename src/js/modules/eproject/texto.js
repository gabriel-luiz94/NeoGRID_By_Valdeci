/* Metadados e geometria de texto MTEXT livre: estilos, quebra por largura
   da caixa (wrap), alinhamento e cores ACI usadas na caixa de propriedades. */

export const ESTILOS_TEXTO = [
  { id: "CADSUITE", nome: "CadSuite (Arial)", css: '"Arial", "Inter", sans-serif', ttf: "arial.ttf" },
  { id: "STANDARD", nome: "Standard (Arial)", css: '"Arial", "Inter", sans-serif', ttf: "arial.ttf" },
  { id: "ARIAL", nome: "Arial", css: '"Arial", sans-serif', ttf: "arial.ttf" },
  { id: "ROMANS", nome: "RomanS (serifada)", css: 'Georgia, "Times New Roman", serif', ttf: "romans.shx" },
  { id: "MONO", nome: "Tecnica (mono)", css: '"Consolas", "Courier New", monospace', ttf: "txt.shx" },
];

export const CORES_TEXTO = [
  [7, "Branco/Preto"], [1, "Vermelho"], [2, "Amarelo"], [3, "Verde"], [4, "Ciano"],
  [5, "Azul"], [6, "Magenta"], [8, "Cinza"], [9, "Cinza claro"], [30, "Laranja"],
  [250, "Cinza escuro"], [251, "Cinza medio"], [252, "Cinza"], [253, "Cinza claro"],
  [254, "Cinza muito claro"], [255, "Branco"],
];

export function estiloTexto(id) {
  const k = String(id || "CADSUITE").trim().toUpperCase();
  return ESTILOS_TEXTO.find((e) => e.id === k) || ESTILOS_TEXTO[0];
}
export function normalizarEstilo(v) { return estiloTexto(v).id; }
export function normalizarHalign(v) {
  const s = String(v || "center").toLowerCase();
  if (s === "left" || s === "center" || s === "middle" || s === "right") return s === "middle" ? "center" : s;
  return "center";
}
export function normalizarValign(v) {
  const s = String(v || "middle").toLowerCase();
  if (s === "top" || s === "middle" || s === "bottom") return s;
  if (s === "baseline" || s === "alphabetic") return "bottom";
  return "middle";
}

/* Quebra por largura de caixa aproximando a largura de caractere do MTEXT.
   largura <= 0 mantem somente as quebras explicitas do texto. */
export function envolverTexto(texto, largura, h) {
  const base = String(texto == null ? "" : texto).replace(/\r/g, "").split("\n");
  const hh = Math.max(0.01, Number(h) || 2.5);
  const larg = Number(largura) > 0 ? Number(largura) : 0;
  if (!larg) return base;
  const charW = hh * 0.62;
  const maxChars = Math.max(1, Math.floor((larg + 1e-9) / charW));
  const out = [];
  for (const par of base) {
    if (!par) { out.push(""); continue; }
    const palavras = par.split(/\s+/).filter(Boolean);
    let linha = "";
    const fechar = () => { if (linha !== "") { out.push(linha); linha = ""; } };
    for (const pal of palavras) {
      if (pal.length > maxChars) {
        if (linha) fechar();
        let resto = pal;
        while (resto.length > maxChars) { out.push(resto.slice(0, maxChars)); resto = resto.slice(maxChars); }
        linha = resto;
        continue;
      }
      if (!linha) linha = pal;
      else if ((linha.length + 1 + pal.length) <= maxChars) linha += " " + pal;
      else { fechar(); linha = pal; }
    }
    fechar();
  }
  return out.length ? out : [""];
}

/* Caixa do texto em coordenadas locais do mundo (y para cima), relativa a
   ancora (t.x,t.y) e antes da rotacao. */
export function caixaTexto(t) {
  const h = Math.max(0.01, Number(t && t.h) || 2.5);
  const largura = Number(t && t.largura) > 0 ? Number(t.largura) : 0;
  const linhas = envolverTexto(t && t.texto, largura, h);
  const charW = h * 0.62;
  const natW = Math.max(0.01, ...linhas.map((l) => l.length)) * charW;
  const w = largura > 0 ? largura : natW;
  const lh = h * 1.35;
  const n = linhas.length;
  const totalH = Math.max(h, (n - 1) * lh + h);
  const ha = normalizarHalign(t && t.halign);
  const va = normalizarValign(t && t.valign);
  let x0 = 0, x1 = w;
  if (ha === "center") { x0 = -w / 2; x1 = w / 2; }
  else if (ha === "right") { x0 = -w; x1 = 0; }
  let y0 = 0, y1 = totalH;
  if (va === "middle") { y0 = -totalH / 2; y1 = totalH / 2; }
  else if (va === "top") { y0 = -totalH; y1 = 0; }
  return { linhas, w, natW, h, lh, n, totalH, x0, x1, y0, y1, largura, charW, ha, va };
}

/* Converte ponto local (x a direita, y para cima) em mundo com rotacao e ancora. */
export function localParaMundo(t, lx, ly) {
  const r = ((Number(t && t.rot) || 0) * Math.PI) / 180;
  const c = Math.cos(r), s = Math.sin(r);
  const x = Number(t && t.x) || 0, y = Number(t && t.y) || 0;
  return [x + lx * c - ly * s, y + lx * s + ly * c];
}
export function mundoParaLocal(t, wx, wy) {
  const r = ((Number(t && t.rot) || 0) * Math.PI) / 180;
  const c = Math.cos(r), s = Math.sin(r);
  const dx = wx - (Number(t && t.x) || 0), dy = wy - (Number(t && t.y) || 0);
  return [dx * c + dy * s, -dx * s + dy * c];
}
