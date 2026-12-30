/* Catalogo de cabos CadSuite, traducao dos condutores do eProject e
   sugestao de estruturas pela angulacao (porte de core/catalog.py e
   core/structures.py). */

import { padronizacaoCaboUsuario } from "./perfil.js";

export const CABOS_MT = [
  "1xS1/0-7,9kV", "1xS04-7,9kV", "1xC16-7,9kV", "1xC95-13,8kV", "(S04)",
  "3xS04-13,8kV", "3xS1/0-13,8kV", "3xS2/0-13,8kV", "3xA4/0-13,8kV", "3xS4/0-13,8kV",
  "3xS336,4-13,8kV",
  "3xC16-13,8kV", "3xC25-13,8kV", "3xC35-13,8kV", "3xC70-13,8kV", "3xC120-13,8kV",
  "3xW2,25",
  "3xA35P(7,94)-13,8kV", "3xA70P(7,94)-13,8kV", "3xA185P(7,94)-13,8kV",
  "3xA35P-13,8kV", "3xA70P-13,8kV", "3xA185P-13,8kV",
  "C 3x1x50(50)-20kV", "C 3x1x70(70)-20kV", "C 3x1x120(120)-20kV", "C 3x1x300(300)-20kV",
];

export const CABOS_BT = [
  "RAMA25", "PB35", "PB70", "PB120",
  "1xA04(04)", "2xA04(04)", "3xA04(04)",
  "1xA02(02)", "2xA02(02)", "3xA02(02)",
  "3xA1/0(1/0)", "3xA2/0(2/0)", "3xA4/0(4/0)",
  "1xC16(16)", "1xC25(25)", "1xC35(35)", "1xC70(70)", "1xC120(120)",
  "2xC16(16)", "2xC25(25)", "2xC35(35)", "2xC70(70)", "2xC120(120)",
  "3xC16(16)", "3xC25(25)", "3xC35(35)", "3xC70(70)", "3xC120(120)",
  "1xS25P(25)", "3xS25P(25)", "3xS50P(35)", "3xS95P(50)",
  "16", "(C16)", "(C25)", "(C35)", "(C70)", "(C120)", "C 3x1x95(95)",
];

/* Equivalencia com a tabela do sistema (system_tables.xlsx: abas
   "Bitola de Rede MT", "Bitola de Rede BT" e "Bitola de Ramal de Servico"):
   - ACRONIMO_MT/BT: codigos com equivalencia direta;
   - COM_FASES_MT/BT: equivalentes que dependem do numero de fases (o N e
     neutro e nao conta como fase);
   - SEM_EQUIV_*: codigos sem equivalente no catalogo CadSuite;
   - DESCRICAO_PARA_CODIGO: descricao da tabela -> codigo canonico. */
const ACRONIMO_MT = {
  "CAA2/0": "3xS2/0-13,8kV", "CAA4/0": "3xS4/0-13,8kV", "CAA 336,4": "3xS336,4-13,8kV",
  "CAA336,4": "3xS336,4-13,8kV", "CA4/0": "3xA4/0-13,8kV",
  "P35": "3xA35P(7,94)-13,8kV", "P70": "3xA70P(7,94)-13,8kV",
  "185": "3xA185P(7,94)-13,8kV", "SP185": "3xA185P(7,94)-13,8kV",
};
const COM_FASES_MT = {
  "CAA4": ["1xS04-7,9kV", "3xS04-13,8kV"],
  "CAA1/0": ["1xS1/0-7,9kV", "3xS1/0-13,8kV"],
  "CCN16": ["1xC16-7,9kV", "3xC16-13,8kV"],
};
const SEM_EQUIV_MT = {
  "CAA2": "CABO DE ALUMINIO COM ALMA DE ACO 2 AWG",
  "CA4": "CABO DE ALUMINIO SEM ALMA DE ACO 4 AWG",
  "CA2": "CABO DE ALUMINIO SEM ALMA DE ACO 2 AWG",
  "CA1/0": "CABO DE ALUMINIO SEM ALMA DE ACO 1/0 AWG",
  "P50": "CABO PROTEGIDO 50 MILIMETROS", "P150": "CABO PROTEGIDO 150 MILIMETROS",
  "P120": "CABO PROTEGIDO 120 MILIMETROS", "CU6": "CABO DE COBRE NU 6 MILIMETROS",
  "CU8": "CABO DE COBRE NU 8 MILIMETROS", "CU4": "CABO DE COBRE NU 4 MILIMETROS",
  "M50": "CABO ISOLADO MULTIPLEX 50 MILIMETROS", "M70": "CABO ISOLADO MULTIPLEX 70 MILIMETROS",
  "M120": "CABO ISOLADO MULTIPLEX 120 MILIMETROS", "M150": "CABO ISOLADO MULTIPLEX 150 MILIMETROS",
  "FAZ3.09": "FAZ3.09", "AZ007": "AZ007", "AN004": "AN004", "AN010": "AN010", "AN266": "AN266",
  "CAC25": "CAC25", "CAC36": "CAC36", "CAC73": "CAC73", "CAC93": "CAC93",
  "SP050": "SP050",
};
const ACRONIMO_BT = {
  "M16": "RAMA25", "M25": "RAMA25", "M35": "PB35", "M70": "PB70", "M120(70)": "PB120",
  "AM025M": "RAMA25", "AM035T": "PB35",
};
const COM_FASES_BT = new Set(["CA4", "CA2", "CA1/0", "CA4/0", "AN004"]);
const SEM_EQUIV_BT = {
  "M10": "CABO ISOLADO MULTIPLEX 10 MILIMETROS",
  "M50": "CABO ISOLADO MULTIPLEX 50 MILIMETROS",
  "CU6": "CABO DE COBRE NU 6 MILIMETROS",
  "CA1/0": "CABO DE ALUMINIO SEM ALMA DE ACO 1/0 AWG",
  "CA4/0": "CABO DE ALUMINIO SEM ALMA DE ACO 4/0 AWG",
  "AM050T": "AM050T", "AM095T": "AM095T", "AM030T": "AM030T", "AM016M": "AM016M",
  "AM025T": "AM025T",
};
const DESCRICAO_PARA_CODIGO = {
  "CABO DE ALUMINIO COM ALMA DE ACO 4 AWG": "CAA4",
  "CABO DE ALUMINIO COM ALMA DE ACO 2 AWG": "CAA2",
  "CABO DE ALUMINIO COM ALMA DE ACO 1/0 AWG": "CAA1/0",
  "CABO DE ALUMINIO COM ALMA DE ACO 2/0 AWG": "CAA2/0",
  "CABO DE ALUMINIO COM ALMA DE ACO 4/0 AWG": "CAA4/0",
  "CABO DE ALUMINIO COM ALMA DE ACO 336,4 MCM": "CAA 336,4",
  "CABO DE ALUMINIO SEM ALMA DE ACO 4 AWG": "CA4",
  "CABO DE ALUMINIO SEM ALMA DE ACO 2 AWG": "CA2",
  "CABO DE ALUMINIO SEM ALMA DE ACO 1/0 AWG": "CA1/0",
  "CABO DE ALUMINIO SEM ALMA DE ACO 4/0 AWG": "CA4/0",
  "CABO PROTEGIDO 35 MILIMETROS": "P35",
  "CABO PROTEGIDO 50 MILIMETROS": "P50",
  "CABO PROTEGIDO 150 MILIMETROS": "P150",
  "CABO DE COBRE NU 6 MILIMETROS": "CU6",
  "CABO DE COBRE NU 8 MILIMETROS": "CU8",
  "CABO COMPACTO 185 MILIMETROS": "185",
  "CABO PROTEGIDO 70 MILIMETROS": "P70",
  "CABO PROTEGIDO 120 MILIMETROS": "P120",
  "CABO DE COBRE NU 4 MILIMETROS": "CU4",
  "CABO ISOLADO MULTIPLEX 10 MILIMETROS": "M10",
  "CABO ISOLADO MULTIPLEX 16 MILIMETROS": "M16",
  "CABO ISOLADO MULTIPLEX 25 MILIMETROS": "M25",
  "CABO ISOLADO MULTIPLEX 35 MILIMETROS": "M35",
  "CABO ISOLADO MULTIPLEX 50 MILIMETROS": "M50",
  "CABO ISOLADO MULTIPLEX 70 MILIMETROS": "M70",
  "CABO ISOLADO MULTIPLEX 120(70) MILIMETROS": "M120(70)",
  "CABO ISOLADO MULTIPLEX 120 MILIMETROS": "M120",
  "CABO ISOLADO MULTIPLEX 150 MILIMETROS": "M150",
};
const MODELO_PARA_LABEL = {
  "CABO 1F MT NU CAA 1/0 NAVY": "1xS1/0-7,9kV",
  "CABO 1F MT NU CAA 4 SWAM": "1xS04-7,9kV",
  "CABO 1F MT NU CAA 4 SWAN": "1xS04-7,9kV",
  "CABO 1F MT NU COBRE 16MM2": "1xC16-7,9kV",
  "CABO COBRE NU 35MM2 MT": "1xC95-13,8kV",
  "CABO NEUTRO PARCIAL CAA 4 SWAM": "(S04)",
  "CABO 3F MT NU CAA 4 SWAM": "3xS04-13,8kV",
  "CABO 3F MT NU CAA 4 SWAN": "3xS04-13,8kV",
  "CABO 3F MT NU CAA 1/0 RAVEN": "3xS1/0-13,8kV",
  "CABO 3F MT NU CAA 2/0 QUAIL": "3xS2/0-13,8kV",
  "CABO 3F MT NU CA 4/0": "3xA4/0-13,8kV",
  "CABO 3F MT NU CAA 4/0 PENGUIN": "3xS4/0-13,8kV",
  "CABO 3F MT NU CAA 336,4 LINNET": "3xS336,4-13,8kV",
  "CABO 3F MT NU COBRE 16MM2": "3xC16-13,8kV",
  "CABO 3F MT NU COBRE 25MM2": "3xC25-13,8kV",
  "CABO 3F MT NU COBRE 35MM2": "3xC35-13,8kV",
  "CABO 3F MT NU COBRE 70MM2": "3xC70-13,8kV",
  "CABO 3F MT NU CU 120MM2": "3xC120-13,8kV",
  "CABO CAZ 3FIOS 2,25MM": "3xW2,25",
  "CABO 3F COBERTO XLPE AL 15KV 35MM2": "3xA35P(7,94)-13,8kV",
  "CABO 3F COBERTO XLPE AL 15KV 70MM2": "3xA70P(7,94)-13,8kV",
  "CABO 3F COBERTO XLPE AL 15KV 185MM2": "3xA185P(7,94)-13,8kV",
  "CABO 3F POT CU 20KV 1X 50MM2 RC": "C 3x1x50(50)-20kV",
  "CABO 3F POT CU 20KV 1X 50MM2 SUBAQ": "C 3x1x50(50)-20kV",
  "CABO 3F POT CU 20KV 1X 70MM2": "C 3x1x70(70)-20kV",
  "CABO 3F POT CU 20KV 1X 120MM2 RC": "C 3x1x120(120)-20kV",
  "CABO 3F POT CU 20KV 1X 120MM2 SUBAQ": "C 3x1x120(120)-20kV",
  "CABO 3F POT CU 20KV 1X 300MM2 SUBAQ": "C 3x1x300(300)-20kV",
  "CABO MULTIPLEX AL 1KV 1X 25RC+1X 25 NI": "RAMA25",
  "CABO MULTIPLEX AL 1KV 3X1X35+35 RC NI": "PB35",
  "CABO MULTIPLEX AL 1KV 3X1X70+50 RC NI": "PB70",
  "CABO MULTIPLEX AL 1KV 3X1X70+70 RC NI": "PB70",
  "CABO MULTIPLEX AL 1KV 3X1X120+70 RC NI": "PB120",
  "CABO 1F+N BT NU COBRE 16MM2": "1xC16(16)",
  "CABO 1F+N BT NU COBRE 25MM2": "1xC25(25)",
  "CABO 1F+N BT NU COBRE 35MM2": "1xC35(35)",
  "CABO 1F+N BT NU COBRE 70MM2": "1xC70(70)",
  "CABO 1F+N BT NU CU 120MM2": "1xC120(120)",
  "CABO 2F+N BT NU COBRE 16MM2": "2xC16(16)",
  "CABO 2F+N BT NU COBRE 25MM2": "2xC25(25)",
  "CABO 2F+N BT NU COBRE 35MM2": "2xC35(35)",
  "CABO 2F+N BT NU COBRE 70MM2": "2xC70(70)",
  "CABO 2F+N BT NU CU 120MM2": "2xC120(120)",
  "CABO 3F+N BT NU COBRE 16MM2": "3xC16(16)",
  "CABO 3F+N BT NU COBRE 25MM2": "3xC25(25)",
  "CABO 3F+N BT NU COBRE 35MM2": "3xC35(35)",
  "CABO 3F+N BT NU COBRE 70MM2": "3xC70(70)",
  "CABO 3F+N BT NU CU 120MM2": "3xC120(120)",
  "CABO ARMADO 1KV 1X25+1X25MM2": "1xS25P(25)",
  "CABO ARMADO 1KV 3X25+1X25MM2": "3xS25P(25)",
  "CABO ARMADO 1KV 3X50+1X35MM2": "3xS50P(35)",
  "CABO ARMADO 1KV 3X95+1X50MM2": "3xS95P(50)",
  "CABO CONTROLE IP NU COBRE 16MM2": "16",
  "CABO NEUTRO BT NU COBRE 16MM2": "(C16)",
  "CABO NEUTRO BT NU COBRE 25MM2": "(C25)",
  "CABO NEUTRO BT NU COBRE 35MM2": "(C35)",
  "CABO NEUTRO BT NU COBRE 70MM2": "(C70)",
  "CABO NEUTRO BT NU CU 120MM2": "(C120)",
  "CABO POT 1KV 95 MM2 CU": "C 3x1x95(95)",
};

export function chave(texto) {
  let s = String(texto ?? "").trim().toUpperCase();
  s = s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
  s = s.replace(/[–—]/g, "-");
  return s.replace(/\s+/g, " ").trim();
}

// Mapas normalizados: modelos/labels Valem para qualquer rede; os acronimos
// sao resolvidos por rede para nao confundir, por exemplo, CA4/0 MT com BT.
const POR_CHAVE = new Map();
const ACRONIMO_MT_CHAVE = new Map();
const ACRONIMO_BT_CHAVE = new Map();
const DESCRICAO_CHAVE = new Map();
let iniciado = false;
function inicializar() {
  if (iniciado) return;
  iniciado = true;
  for (const [k, v] of Object.entries(MODELO_PARA_LABEL)) POR_CHAVE.set(chave(k), v);
  for (const [k, v] of Object.entries(ACRONIMO_MT)) ACRONIMO_MT_CHAVE.set(chave(k), v);
  for (const [k, v] of Object.entries(ACRONIMO_BT)) ACRONIMO_BT_CHAVE.set(chave(k), v);
  for (const [k, v] of Object.entries(DESCRICAO_PARA_CODIGO)) DESCRICAO_CHAVE.set(chave(k), chave(v));
  for (const lb of CABOS_MT.concat(CABOS_BT)) POR_CHAVE.set(chave(lb), lb);
  POR_CHAVE.set(chave("CABO 3F MT NU CAA 4/0"), "3xS4/0-13,8kV");
  POR_CHAVE.set(chave("CABO 3F MT NU CAA 1/0"), "3xS1/0-13,8kV");
  POR_CHAVE.set(chave("CABO 3F MT NU CAA 2/0"), "3xS2/0-13,8kV");
  POR_CHAVE.set(chave("CABO 3F MT NU COBRE 120MM2"), "3xC120-13,8kV");
  POR_CHAVE.set(chave("CABO 3F MT NU CU 120MM2"), "3xC120-13,8kV");
  POR_CHAVE.set(chave("CABO 3F MT XLPE 35MM2"), "3xA35P(7,94)-13,8kV");
  POR_CHAVE.set(chave("CABO 3F MT XLPE 70MM2"), "3xA70P(7,94)-13,8kV");
  POR_CHAVE.set(chave("CABO 3F MT XLPE 185MM2"), "3xA185P(7,94)-13,8kV");
}

export function numeroFases(fases) {
  const f = chave(fases);
  if (!f) return 0;
  if (f.includes("MONO")) return 1;
  if (f.includes("BIF")) return 2;
  if (f.includes("TRI")) return 3;
  // O N e neutro: conta somente A/B/C (ABCN=3, ABN=2, AN=1).
  let letras = 0;
  for (const c of ["A", "B", "C"]) if (f.includes(c)) letras++;
  if (letras) return letras;
  if (f.includes("1")) return 1;
  if (f.includes("2")) return 2;
  if (f.includes("3")) return 3;
  return 0;
}

function mapearComFases(k, ehBt, fases) {
  const n = numeroFases(fases);
  if (!ehBt) {
    const par = COM_FASES_MT[k];
    // MT nao tem cabos 2x no catalogo: 1 fase -> 1x; 2/3 fases -> 3x.
    if (par) return n === 1 ? par[0] : par[1];
    return null;
  }
  const prefixo = n === 1 ? "1x" : (n === 2 ? "2x" : "3x");
  if (k === "CA4" || k === "AN004") return prefixo + "A04(04)";
  if (k === "CA2") return prefixo + "A02(02)";
  // CA1/0 e CA4/0 BT so existem em 3 fases no catalogo; 1F/2F sem equivalente.
  if (k === "CA1/0") return (n === 1 || n === 2) ? null : "3xA1/0(1/0)";
  if (k === "CA4/0") return (n === 1 || n === 2) ? null : "3xA4/0(4/0)";
  return null;
}

export function mapear(condutor, rede, fases = "") {
  inicializar();
  const texto = String(condutor ?? "").trim();
  if (!texto) return { label: null, aviso: "Condutor vazio." };
  const original = chave(texto);
  const ehBt = String(rede ?? "").toUpperCase().includes("BT");
  // Descricoes da tabela do sistema (Bitola de Rede MT/BT) viram o codigo
  // canonico antes de resolver a equivalencia por rede/fases.
  const k = !POR_CHAVE.has(original) && DESCRICAO_CHAVE.has(original)
    ? DESCRICAO_CHAVE.get(original) : original;
  const acr = ehBt ? ACRONIMO_BT_CHAVE : ACRONIMO_MT_CHAVE;
  if (acr.has(k)) return { label: acr.get(k), aviso: "Equivalência exata no catálogo CadSuite." };
  if (POR_CHAVE.has(k)) return { label: POR_CHAVE.get(k), aviso: "Equivalência exata no catálogo CadSuite." };
  if (COM_FASES_MT[k] || COM_FASES_BT.has(k)) {
    const lb = mapearComFases(k, ehBt, fases);
    if (lb) return { label: lb, aviso: "Equivalência exata no catálogo CadSuite (por fases)." };
  }
  const sem = ehBt ? SEM_EQUIV_BT : SEM_EQUIV_MT;
  if (sem[k]) {
    return { label: null, aviso: `Condutor "${texto}" (${sem[k]}) sem equivalente exato no catálogo; mantendo anotação original.` };
  }
  return { label: null, aviso: `Condutor "${texto}" sem equivalente exato no catálogo; mantendo anotação original.` };
}

export function descricaoFinal(condutor, rede, fases = "") {
  const custom = padronizacaoCaboUsuario(condutor, rede, fases);
  if (custom) return { descricao: custom.descricao, mapeamento: custom.mapeamento, aviso: "Padronização do perfil/usuário." };
  const r = mapear(condutor, rede, fases);
  const texto = String(condutor ?? "").trim();
  if (r.label) return { descricao: r.label, mapeamento: "exato", aviso: r.aviso };
  return { descricao: texto, mapeamento: "original", aviso: r.aviso };
}

/* ------------------------------------------------------------ estruturas -- */
function anguloDiferenca(a, b) {
  const d = Math.abs(a - b) % 360;
  return d <= 180 ? d : 360 - d;
}
function familiaEstrutura(p) {
  for (const est of p.estruturasTodas()) {
    const up = String(est || "").trim().toUpperCase();
    if (up.startsWith("CE")) return "Compacta";
    if (up.startsWith("N") || up.startsWith("B")) return "Aberta";
  }
  return "Aberta";
}
function sugerirCodigo(familia, situacao, externo) {
  if (familia === "Compacta") {
    if (situacao === "Fim") return "CE3";
    if (situacao === "Derivacao") return "CE2-CE3";
    if (situacao === "Tangencia") return "CE1";
    if (externo <= 60) return "CE2";
    if (externo <= 90) return "CE4";
    return "CE3-CE3";
  }
  if (situacao === "Fim") return "N3";
  if (situacao === "Derivacao") return "N4-N3";
  if (situacao === "Tangencia") return "N1";
  if (externo <= 60) return "N4";
  return "N3-N3";
}

export function sugerirEstruturas(projeto) {
  const pos = new Map(projeto.postes.map((p) => [p.numero, p]));
  for (const p of projeto.postes) {
    p.anguloExterno = null;
    p.situacaoEstrutura = "";
    p.familiaEstrutura = "";
    p.estruturaSugerida = "";
    p.estruturaDeclarada = p.estruturasTodas().join(", ");
  }
  const vizinhos = new Map();
  for (const t of projeto.trechos) {
    if (t.rede !== "MT" || t.operacao === "Removendo") continue;
    if (pos.has(t.origem) && pos.has(t.destino)) {
      if (!vizinhos.has(t.origem)) vizinhos.set(t.origem, []);
      if (!vizinhos.has(t.destino)) vizinhos.set(t.destino, []);
      vizinhos.get(t.origem).push(t.destino);
      vizinhos.get(t.destino).push(t.origem);
    }
  }
  for (const [numero, lista] of vizinhos) {
    const p = pos.get(numero);
    if (!p || !lista.length) continue;
    const direcoes = [];
    for (const v of lista) {
      const q = pos.get(v);
      if (!q) continue;
      const ang = ((Math.atan2(q.y - p.y, q.x - p.x) * 180) / Math.PI + 360) % 360;
      if (!direcoes.some((d) => anguloDiferenca(ang, d) <= 1)) direcoes.push(ang);
    }
    let situacao, externo;
    if (direcoes.length <= 1) { situacao = "Fim"; externo = 0; }
    else if (direcoes.length === 2) {
      const dif = anguloDiferenca(direcoes[0], direcoes[1]);
      externo = 180 - dif;
      if (externo < -0.001) externo = Math.abs(externo);
      situacao = externo <= 10 ? "Tangencia" : "Angulo";
    } else { situacao = "Derivacao"; externo = 0; }
    const familia = familiaEstrutura(p);
    p.anguloExterno = Math.round(externo * 10) / 10;
    p.situacaoEstrutura = situacao;
    p.familiaEstrutura = familia;
    p.estruturaSugerida = sugerirCodigo(familia, situacao, externo);
  }
}

export function apontarDivergencias(projeto) {
  for (const p of projeto.postes) {
    if (!p.estruturaSugerida) continue;
    const declaradas = p.estruturasTodas().map((e) => e.toUpperCase());
    if (!declaradas.length) continue;
    if (!declaradas.includes(p.estruturaSugerida.toUpperCase())) {
      projeto.adicionarProblema("estrutura_divergente", "aviso", p.id,
        `Poste ${p.id}: estrutura sugerida pela angulação (${p.estruturaSugerida}, ${p.situacaoEstrutura}, deflexão ${p.anguloExterno ?? "-"}°) difere da informada (${p.estruturaDeclarada || "-"}).`);
    }
  }
}
