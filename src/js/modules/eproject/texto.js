/* Metadados e geometria de texto MTEXT livre: estilos, quebra por largura
   da caixa (wrap), alinhamento e cores ACI usadas na caixa de propriedades. */

import { larguraCaractereArial } from "./anotacao.js";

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

/* Quebra por largura de caixa com a mesma metrica Arial do MTEXT
   (quebrarMtextRuns), para a caixa de selecao e o editor inline acompanharem
   a largura real do texto desenhado. largura <= 0 mantem somente as quebras
   explicitas do texto. */
export function envolverTexto(texto, largura, h) {
  const base = String(texto == null ? "" : texto).replace(/\r/g, "");
  const larg = Number(largura) > 0 ? Number(largura) : 0;
  if (!larg) return base.split("\n");
  const hh = Math.max(0.01, Number(h) || 2.5);
  return quebrarMtextRuns([{ t: base, aci: null }], larg, hh)
    .map((rs) => rs.map((r) => r.t).join(""));
}

/* Caixa do texto em coordenadas locais do mundo (y para cima), relativa a
   ancora (t.x,t.y) e antes da rotacao. */
export function caixaTexto(t) {
  const h = Math.max(0.01, Number(t && t.h) || 2.5);
  const largura = Number(t && t.largura) > 0 ? Number(t.largura) : 0;
  const linhas = envolverTexto(t && t.texto, largura, h);
  const natW = Math.max(0.01, ...linhas.map((l) => larguraMtextTexto(l, h)));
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
  return { linhas, w, natW, h, lh, n, totalH, x0, x1, y0, y1, largura, ha, va };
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

/* --------------------- MTEXT importado (DXF/DWG) ------------------------- */
/* Fator cap/em da Arial: o texto e desenhado com altura de maiuscula igual a h
   do DXF (mesma referencia do nanoCAD/CadSuite). */
export const FATOR_CAP_ARIAL = 0.7163;
/* Entrelinha base do MTEXT: h * (5/3) * fator44. Em 0.81 (padrao CadSuite)
   resulta em 1.35*h, a mesma distancia usada nas anotacoes do CadSuite. */
export const FATOR_ENTRELINHA_MTEXT = 5 / 3;
export const FATOR_LINHA_PADRAO_MTEXT = 0.81;
const FATOR_LARGURA_MTEXT = 1.0244;

/* Largura Arial (em unidades de mundo) calibrada pelos ActualWidth do DXF. */
export function larguraMtextTexto(txt, h) {
  const s = String(txt == null ? "" : txt);
  if (!s) return 0;
  let soma = 0;
  for (let i = 0; i < s.length; i++) soma += larguraCaractereArial(s[i]);
  return (soma / 1000) * Math.max(0.01, Math.abs(Number(h) || 0)) * (4 / 3) * FATOR_LARGURA_MTEXT;
}

function limparRunsMtext(runs) {
  // Remove espacos antes de quebra de linha e nas pontas (como o CadSuite).
  const out = [];
  for (const r of runs) {
    if (!r || !r.t) continue;
    const t = String(r.t).replace(/[ \t]+\n/g, "\n");
    if (!t) continue;
    const last = out[out.length - 1];
    if (last && last.aci === r.aci) last.t += t;
    else out.push({ t, aci: r.aci });
  }
  while (out.length) {
    out[0].t = out[0].t.replace(/^[ \t]+/, "");
    if (out[0].t) break;
    out.shift();
  }
  while (out.length) {
    out[out.length - 1].t = out[out.length - 1].t.replace(/[ \t]+$/, "");
    if (out[out.length - 1].t) break;
    out.pop();
  }
  return out;
}

/* Repara palavras tecnicas comuns que chegaram de DXF/fontes antigas com o
   caractere de substituicao U+FFFD no lugar do acento. Dialogos e palavras
   fora do dicionario sao preservados; a auditoria apenas avisa. */
const REPAROS_TEXTO_CORROMPIDO = [
  [/caracter\uFFFDsticas?/gi, "características"],
  [/h\uFFFDktor/gi, "héktor"],
  [/ol\uFFFD+o/gi, "óleo"],
  [/l\uFFFDmina/gi, "lâmina"],
  [/fus\uFFFDvel/gi, "fusível"],
  [/tens\uFFFD+o/gi, "tensão"],
  [/instala\uFFFD\uFFFDo/gi, "instalação"],
  [/instala\uFFFD\uFFFDoes/gi, "instalações"],
  [/medi\uFFFD\uFFFDo/gi, "medição"],
  [/medi\uFFFD\uFFFDoes/gi, "medições"],
  [/gera\uFFFD\uFFFDo/gi, "geração"],
  [/gera\uFFFD\uFFFDoes/gi, "gerações"],
  [/trif\uFFFDsico/gi, "trifásico"],
  [/monof\uFFFDsico/gi, "monofásico"],
  [/autom\uFFFDtico/gi, "automático"],
  [/\uFFFDncora/gi, "âncora"],
  [/servi\uFFFDo/gi, "serviço"],
  [/servi\uFFFDos/gi, "serviços"],
  [/a\uFFFDo/gi, "aço"],
  [/a\uFFFD\uFFFDo/gi, "ação"],
  [/encabe\uFFFDamento/gi, "encabeçamento"],
  [/encabe\uFFFD\./gi, "encabeç."],
  [/tempor\uFFFDrio/gi, "temporário"],
  [/subterr\uFFFDneo/gi, "subterrâneo"],
  [/transmiss\uFFFD+o/gi, "transmissão"],
  [/transmiss\uFFFD+oes/gi, "transmissões"],
  [/n\uFFFD+o/gi, "não"],
  [/lumin\uFFFDria/gi, "luminária"],
  [/lumin\uFFFDrias/gi, "luminárias"],
  [/p\uFFFDra-raio/gi, "pára-raio"],
  [/po\uFFFDo/gi, "poço"],
  [/po\uFFFDoes/gi, "poços"],
  [/a\uFFFDreo/gi, "aéreo"],
  [/a\uFFFDrea/gi, "área"],
  [/\uFFFDrvore/gi, "árvore"],
  [/domic\uFFFDlio/gi, "domicílio"],
  [/conex\uFFFD+o/gi, "conexão"],
  [/conex\uFFFD+oes/gi, "conexões"],
  [/prote\uFFFD\uFFFDo/gi, "proteção"],
  [/se\uFFFD\uFFFDo/gi, "seção"],
  [/se\uFFFD\uFFFDoes/gi, "seções"],
  [/padr\uFFFD+o/gi, "padrão"],
  [/v\uFFFD+o/gi, "vão"],
  [/v\uFFFD+os/gi, "vãos"],
  [/revis\uFFFD+o/gi, "revisão"],
  [/dimens\uFFFD+o/gi, "dimensão"],
  [/extens\uFFFD+o/gi, "extensão"],
  [/liga\uFFFD\uFFFDo/gi, "ligação"],
  [/alimenta\uFFFD\uFFFDo/gi, "alimentação"],
  [/manuten\uFFFD\uFFFDo/gi, "manutenção"],
  [/inspe\uFFFD\uFFFDo/gi, "inspeção"],
  [/aprova\uFFFD\uFFFDo/gi, "aprovação"],
  [/localiza\uFFFD\uFFFDo/gi, "localização"],
  [/anota\uFFFD\uFFFDo/gi, "anotação"],
  [/numera\uFFFD\uFFFDo/gi, "numeração"],
  [/identifica\uFFFD\uFFFDo/gi, "identificação"],
  [/proje\uFFFD\uFFFDo/gi, "projeção"],
  [/el\uFFFDtrica/gi, "elétrica"],
  [/el\uFFFDtrico/gi, "elétrico"],
  [/m\uFFFDdia/gi, "média"],
  [/m\uFFFDdio/gi, "médio"],
  [/n\uFFFDvel/gi, "nível"],
  [/alum\uFFFDnio/gi, "alumínio"],
  [/m\uFFFDximo/gi, "máximo"],
  [/m\uFFFDnimo/gi, "mínimo"],
  [/f\uFFFDsica/gi, "física"],
  [/f\uFFFDsico/gi, "físico"],
  [/t\uFFFDcnica/gi, "técnica"],
  [/t\uFFFDcnico/gi, "técnico"],
  [/espec\uFFFDfica/gi, "específica"],
  [/espec\uFFFDfico/gi, "específico"],
];
function ajustarCaixaPalavra(original, corrigido) {
  const o = String(original || "");
  if (!o) return o;
  if (o === o.toUpperCase()) return corrigido.toUpperCase();
  if (o === o.toLowerCase()) return corrigido.toLowerCase();
  return corrigido.charAt(0).toUpperCase() + corrigido.slice(1).toLowerCase();
}
export function repararTextoCorrompido(s) {
  let out = String(s == null ? "" : s);
  if (!out.includes("\uFFFD")) return out;
  for (const [re, corrigido] of REPAROS_TEXTO_CORROMPIDO) {
    re.lastIndex = 0;
    out = out.replace(re, (m) => ajustarCaixaPalavra(m, corrigido));
  }
  return out;
}

/* Interpreta o conteudo cru de MTEXT: codigos \\P, \\~, \\C<aci>;, grupos {},
   \\U+XXXX, \\S...^...; e demais formatacoes. Retorna texto puro e runs ACI. */
export function parseMtextDxf(raw) {
  const runs = [];
  let aci = null;
  const pilha = [];
  const push = (ch) => {
    if (!ch) return;
    const last = runs[runs.length - 1];
    if (last && last.aci === aci) last.t += ch;
    else runs.push({ t: ch, aci });
  };
  const s = String(raw == null ? "" : raw);
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === "{") { pilha.push(aci); continue; }
    if (ch === "}") { aci = pilha.length ? pilha.pop() : null; continue; }
    if (ch === "\\") {
      const nx = s[i + 1];
      if (nx === undefined) { push("\\"); break; }
      if (nx === "P") { push("\n"); i++; continue; }
      if (nx === "~") { push(" "); i++; continue; }
      if (nx === "\\" || nx === "{" || nx === "}") { push(nx); i++; continue; }
      if (nx === "U" && s[i + 2] === "+") {
        const hex = s.slice(i + 3, i + 7);
        if (/^[0-9a-fA-F]{4}$/.test(hex)) { push(String.fromCharCode(parseInt(hex, 16))); i += 6; continue; }
      }
      if (nx === "L" || nx === "l" || nx === "O" || nx === "o" || nx === "K" || nx === "k") { i++; continue; }
      if (nx === "S") {
        const fimS = s.indexOf(";", i + 2);
        if (fimS > 0) {
          let dentro = s.slice(i + 2, fimS).replace(/\\([\\{}])/g, "$1");
          const sep = dentro.includes("^") ? "^" : dentro.includes("#") ? "#" : "/";
          push(dentro.split(sep).join("/"));
          i = fimS; continue;
        }
      }
      if (nx === "N") { push("\n"); i++; continue; }
      // Codigos de formatacao com parametro ate ';' (C, f, H, W, Q, T, A, p...)
      let j = i + 1, fim = -1;
      while (j < s.length && j < i + 80) {
        if (s[j] === ";") { fim = j; break; }
        if (s[j] === "\\" || s[j] === "{") break;
        j++;
      }
      if (fim > i + 1) {
        if (nx === "C") {
          const n = parseInt(s.slice(i + 2, fim), 10);
          aci = Number.isFinite(n) && n >= 1 && n <= 255 && n !== 256 ? n : null;
        }
        i = fim; continue;
      }
      // Barra invertida solta: mantem o caractere seguinte.
      push(nx); i++; continue;
    }
    push(ch);
  }
  const limpos = limparRunsMtext(runs);
  for (const r of limpos) r.t = repararTextoCorrompido(r.t);
  return { texto: limpos.map((r) => r.t).join(""), runs: limpos };
}

/* Quebra os runs em linhas respeitando largura maxima (group 41) com a
   metrica Arial. Cada linha e uma lista de runs { t, aci }. */
export function quebrarMtextRuns(runs, larguraMax, h) {
  const lista = Array.isArray(runs) && runs.length ? runs : [{ t: "", aci: null }];
  const maxW = Number(larguraMax) > 0 ? Number(larguraMax) : 0;
  const hh = Math.max(0.01, Math.abs(Number(h) || 0.5));
  const peso = (ch) => larguraCaractereArial(ch);
  const limiteUn = maxW > 0 ? (maxW / (hh * (4 / 3) * FATOR_LARGURA_MTEXT)) * 1000 : 0;
  const chars = [];
  for (const r of lista) for (const ch of String(r.t || "")) chars.push({ ch, aci: r.aci });
  // Separa paragrafos em "\n".
  const paragrafos = [];
  let par = [];
  for (const c of chars) {
    if (c.ch === "\n") { paragrafos.push(par); par = []; }
    else par.push(c);
  }
  paragrafos.push(par);
  const linhasChars = [];
  for (const p of paragrafos) {
    if (!maxW) { linhasChars.push(p); continue; }
    if (!p.length) { linhasChars.push([]); continue; }
    const tokens = [];
    let i = 0;
    while (i < p.length) {
      const esp = p[i].ch === " " || p[i].ch === "\t";
      const arr = [];
      while (i < p.length && ((p[i].ch === " " || p[i].ch === "\t") === esp)) { arr.push(p[i]); i++; }
      tokens.push({ esp, chars: arr });
    }
    let linha = [];
    let pesoLinha = 0;
    let pendente = [];
    let pesoPend = 0;
    const empurrarLinha = () => { linhasChars.push(linha); linha = []; pesoLinha = 0; };
    const colocarPalavra = (pal) => {
      // Se a palavra cabe na linha atual, adiciona.
      let pesoPal = 0;
      for (const c of pal) pesoPal += peso(c.ch);
      if (linha.length && pesoLinha + pesoPend + pesoPal <= limiteUn + 1e-6) {
        for (const c of pendente) linha.push(c);
        for (const c of pal) linha.push(c);
        pesoLinha += pesoPend + pesoPal;
        pendente = []; pesoPend = 0;
        return;
      }
      if (linha.length) { empurrarLinha(); pendente = []; pesoPend = 0; }
      // Como no AutoCAD/nanoCAD, uma palavra sem espacos maior que a largura
      // da caixa nao e quebrada no meio: ela ocupa a linha inteira (transbordando
      // a largura de referencia), e a proxima palavra vai para a linha seguinte.
      linha = pal.slice();
      pesoLinha = pesoPal;
    };
    for (const tk of tokens) {
      if (tk.esp) {
        if (linha.length) { pendente = tk.chars.slice(); pesoPend = 0; for (const c of pendente) pesoPend += peso(c.ch); }
        continue;
      }
      colocarPalavra(tk.chars);
    }
    linhasChars.push(linha);
  }
  const linhas = [];
  for (const lc of linhasChars) {
    const rs = [];
    for (const c of lc) {
      const last = rs[rs.length - 1];
      if (last && last.aci === c.aci) last.t += c.ch;
      else rs.push({ t: c.ch, aci: c.aci });
    }
    linhas.push(rs);
  }
  return linhas;
}

/* Layout completo de um prim t:"text" (TEXT/MTEXT/ATTRIB): linhas com runs,
   largura, entrelinha, altura de caixa e posicoes de baseline no sistema
   local (x para direita, y para cima) relativos ao ponto de insercao. */
export function layoutTextoMundo(pr) {
  const h = Math.max(0.01, Math.abs(Number(pr && pr.h) || 0.5));
  const mtext = !!pr.mtext;
  const txt = String(pr && pr.txt != null ? pr.txt : "");
  const temRuns = Array.isArray(pr && pr.runs) && pr.runs.some((r) => r && r.aci != null);
  let linhasRuns;
  if (temRuns) {
    linhasRuns = mtext && Number(pr.boxW) > 0
      ? quebrarMtextRuns(pr.runs, Number(pr.boxW), h)
      : quebrarMtextRuns(pr.runs, 0, h);
  } else if (mtext && Number(pr.boxW) > 0) {
    linhasRuns = quebrarMtextRuns([{ t: txt, aci: null }], Number(pr.boxW), h);
  } else {
    linhasRuns = txt.split("\n").map((l) => (l ? [{ t: l, aci: null }] : []));
  }
  if (!linhasRuns.length) linhasRuns = [[]];
  const lf = mtext && Number(pr.lf) > 0 ? Number(pr.lf) : FATOR_LINHA_PADRAO_MTEXT;
  const lh = h * FATOR_ENTRELINHA_MTEXT * lf;
  const n = linhasRuns.length;
  const ha = String(pr.halign || "left").toLowerCase();
  const vaRaw = String(pr.valign || (mtext ? "top" : "alphabetic")).toLowerCase();
  const va = vaRaw === "alphabetic" || vaRaw === "baseline" ? "alphabetic" :
    vaRaw === "bottom" ? "bottom" : vaRaw === "middle" || vaRaw === "center" ? "middle" : "top";
  const altBloco = (n - 1) * lh + h;
  const linhas = [];
  let wMax = 0;
  for (let i = 0; i < n; i++) {
    const runs = linhasRuns[i];
    const texto = runs.map((r) => r.t).join("");
    const w = larguraMtextTexto(texto, h);
    if (w > wMax) wMax = w;
    const startX = ha === "center" || ha === "middle" ? -w / 2 : ha === "right" ? -w : 0;
    let baselineY = 0;
    if (va === "top") baselineY = -h - i * lh;
    else if (va === "middle") baselineY = altBloco / 2 - h - i * lh;
    else if (va === "bottom") baselineY = -(n - 1 - i) * lh;
    else baselineY = -i * lh; // alphabetic: primeira linha na ancora
    linhas.push({ texto, runs, w, startX, baselineY });
  }
  return { n, linhas, lh, capH: h, altBloco, wMax, halign: ha, valign: va };
}

/* Cache do layout de texto para o canvas. As entidades editadas sao sempre
   substituidas por clones, entao a identidade do prim identifica sua versao. */
const LAYOUT_TEXTO_CACHE = new WeakMap();
export function layoutTextoMundoCache(pr) {
  if (!pr || typeof pr !== "object") return layoutTextoMundo(pr);
  let lay = LAYOUT_TEXTO_CACHE.get(pr);
  if (!lay) {
    lay = layoutTextoMundo(pr);
    LAYOUT_TEXTO_CACHE.set(pr, lay);
  }
  return lay;
}

/* Bbox em mundo (com rotacao e insercao) do prim de texto, para selecao,
   indice espacial e exportacao. Aceita o layout ja calculado/cacheado. */
export function bboxTextoPrim(pr, layPre) {
  const lay = layPre || layoutTextoMundo(pr);
  const rot = ((Number(pr && pr.rot) || 0) * Math.PI) / 180;
  const cr = Math.cos(rot), sr = Math.sin(rot);
  const px = Number(pr && pr.p && pr.p[0]) || 0, py = Number(pr && pr.p && pr.p[1]) || 0;
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
  for (const ln of lay.linhas) {
    const topo = ln.baselineY + lay.capH;
    const base = ln.baselineY;
    for (const [lx, ly] of [[ln.startX, base], [ln.startX + ln.w, base], [ln.startX + ln.w, topo], [ln.startX, topo]]) {
      const wx = px + lx * cr - ly * sr;
      const wy = py + lx * sr + ly * cr;
      if (wx < x1) x1 = wx; if (wx > x2) x2 = wx;
      if (wy < y1) y1 = wy; if (wy > y2) y2 = wy;
    }
  }
  if (!Number.isFinite(x1)) return { x1: px, y1: py, x2: px, y2: py, layout: lay };
  return { x1, y1, x2, y2, layout: lay };
}
