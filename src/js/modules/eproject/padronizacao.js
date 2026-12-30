/* Padronizacao em lote do projeto vindo do eProject:
   - cabos: descricoes pelo catalogo CadSuite (descricaoFinal), operacao,
     metragem minima pela distancia entre postes e textos de retirada;
   - estruturas: codigos canonicos do catalogo, B1..B4 -> B1-MT..B4-MT,
     sem duplicatas e sem espacos extras;
   - anotacoes: volta ao padrao CadSuite (gerada automaticamente, escala 1
     e posicao automatica/reorganizada). */

import { descricaoFinal } from "./catalogo.js";
import { ESTRUTURAS } from "./estruturas-catalogo.js";
import { perfilAtivo } from "./perfil.js";
import { resolverBlocoPorNome, resolverBloco } from "./blocos-usuario.js";
import { transformarPrim } from "./dxf.js";

export const OPCOES_PADRONIZACAO_PADRAO = {
  cabos: true,
  estruturas: true,
  anotacoes: true,
  blocos: true,
};

function clonar(v) { try { return JSON.parse(JSON.stringify(v)); } catch (e) { return Object.assign({}, v); } }

/* Padroniza INSERTs do desenho somente quando existe alias explicito no
   perfil (blocos desconhecidos ficam intactos). */
function padronizarBlocosDesenho(projeto, res) {
  const perfil = perfilAtivo();
  const aliases = (perfil && perfil.blocos && perfil.blocos.aliasesPadronizacao) || [];
  const mapa = new Map();
  for (const a of aliases) {
    const o = upper(a && a.origem), d = upper(a && a.destino);
    if (o && d) mapa.set(o, String(a.destino || "").trim());
  }
  for (const ent of projeto.desenho || []) {
    if (!ent || ent.tipo !== "INSERT" || !ent.bloco) continue;
    res.blocosAnalisados = (res.blocosAnalisados || 0) + 1;
    const destino = mapa.get(upper(ent.bloco));
    if (!destino) { res.blocosIgnorados = (res.blocosIgnorados || 0) + 1; continue; }
    let bl = resolverBlocoPorNome(destino);
    if (!bl) bl = resolverBloco(destino, ent.operacao || "Instalando");
    if (!bl || !bl.prims || !bl.prims.length) { res.blocosIgnorados = (res.blocosIgnorados || 0) + 1; continue; }
    if (upper(bl.nome) === upper(ent.bloco) && JSON.stringify(ent.prims || []) === JSON.stringify(bl.prims || [])) continue;
    const ins = Array.isArray(ent.insercao) ? ent.insercao : [0, 0];
    const rot = ((Number(ent.rotacao) || 0) * Math.PI) / 180;
    const escX = Number(ent.escalaX) > 0 ? Number(ent.escalaX) : 1;
    const escY = Number(ent.escalaY) > 0 ? Number(ent.escalaY) : 1;
    const cs = Math.cos(rot), sn = Math.sin(rot);
    const avg = Math.sqrt(Math.abs(escX * escY)) || 1;
    const rotDeg = (Number(ent.rotacao) || 0);
    const prims = (bl.prims || []).map((pr) => {
      const novo = clonar(pr);
      // Aplica translacao/rotacao/escala do INSERT original ao bloco alvo.
      return transformarPrim(novo, (lx, ly) => {
        const ax = lx * escX, ay = ly * escY;
        return {
          p: [Math.round((ins[0] + ax * cs - ay * sn) * 10000) / 10000,
              Math.round((ins[1] + ax * sn + ay * cs) * 10000) / 10000],
          r: Math.abs((pr.r || 0) * avg),
          s: avg,
          drot: rotDeg,
        };
      });
    });
    ent.bloco = bl.nome;
    ent.prims = prims;
    if (bl.camada) ent.camada = ent.camada || bl.camada;
    res.blocosAlterados = (res.blocosAlterados || 0) + 1;
  }
}

const normTxt = (s) => String(s == null ? "" : s).trim();
const upper = (s) => normTxt(s).toUpperCase();

const OPS_POSTE = ["Instalar", "Manter", "Remover", "Substituir"];
const OPS_CABO = ["Instalando", "Removendo", "Existente", "Realocando", "Substituindo"];

function normalizarOpPoste(txt) {
  const t = upper(txt);
  if (t.includes("SUBSTITU")) return "Substituir";
  if (t.includes("REMOV")) return "Remover";
  if (t.includes("MANTER") || t.includes("EXIST")) return "Manter";
  return "Instalar";
}
function normalizarOpCabo(txt) {
  const t = upper(txt);
  if (t.includes("REALOC")) return "Realocando";
  if (t.includes("SUBSTITU")) return "Substituindo";
  if (t.includes("REMOV")) return "Removendo";
  if (t.includes("MANTER") || t.includes("EXIST")) return "Existente";
  return "Instalando";
}

let _mapaEstruturas = null;
function mapaEstruturas() {
  if (_mapaEstruturas) return _mapaEstruturas;
  _mapaEstruturas = new Map();
  for (const item of ESTRUTURAS || []) {
    if (item && item[0]) _mapaEstruturas.set(upper(item[0]), item[0]);
  }
  return _mapaEstruturas;
}

export function normalizarCodigoEstruturaCanonico(valor) {
  let t = upper(valor).replace(/\s+/g, " ");
  if (!t) return "";
  if (/^B[1-4]$/.test(t)) t = t + "-MT";
  const mapa = mapaEstruturas();
  return mapa.get(t) || t;
}

function normalizarListaEstruturas(lista) {
  const out = [];
  const vistos = new Set();
  for (const item of Array.isArray(lista) ? lista : []) {
    for (const parte of String(item || "").split(/[,;\n]+/)) {
      const cod = normalizarCodigoEstruturaCanonico(parte);
      if (!cod) continue;
      const k = upper(cod);
      if (vistos.has(k)) continue;
      vistos.add(k);
      out.push(cod);
    }
  }
  return out;
}

function distanciaPostes(projeto, t) {
  const a = (projeto.postes || []).find((p) => p.numero === t.origem);
  const b = (projeto.postes || []).find((p) => p.numero === t.destino);
  const ini = Array.isArray(t.inicio) ? t.inicio : (a ? [a.x, a.y] : null);
  const fim = Array.isArray(t.fim) ? t.fim : (b ? [b.x, b.y] : null);
  if (!ini || !fim) return 0;
  return Math.hypot((Number(fim[0]) || 0) - (Number(ini[0]) || 0), (Number(fim[1]) || 0) - (Number(ini[1]) || 0));
}

/* Aplica a padronizacao no proprio projeto e devolve contagens do que mudou. */
export function padronizarProjeto(projeto, opcoes = {}) {
  const op = Object.assign({}, OPCOES_PADRONIZACAO_PADRAO, opcoes || {});
  const res = {
    cabos: 0, cabosDescricao: 0, cabosOperacao: 0, cabosMetragem: 0,
    estruturas: 0, estruturasCampos: 0,
    anotacoes: 0, anotacoesPostes: 0, anotacoesCabos: 0,
    blocosAnalisados: 0, blocosAlterados: 0, blocosIgnorados: 0,
  };
  if (!projeto) return res;

  if (op.cabos) {
    for (const t of projeto.trechos || []) {
      if (!t) continue;
      let mudou = false;
      const opNorm = normalizarOpCabo(t.operacao);
      if (opNorm !== t.operacao) { t.operacao = opNorm; res.cabosOperacao++; mudou = true; }
      const cond = normTxt(t.condutor);
      if (cond) {
        const auto = descricaoFinal(cond, t.rede, t.fases || "");
        if (auto.descricao !== t.descricao || auto.mapeamento !== t.mapeamento) {
          t.descricao = auto.descricao;
          t.mapeamento = auto.mapeamento;
          res.cabosDescricao++;
          mudou = true;
        }
        const aviso = auto.aviso || "";
        if (aviso !== (t.avisoCondutor || "")) { t.avisoCondutor = aviso; mudou = true; }
      }
      if (normTxt(t.condutorRemover)) {
        const autoRem = descricaoFinal(t.condutorRemover, t.rede, t.fasesRemover || "");
        if (autoRem.descricao !== (t.descricaoRemover || "") || autoRem.mapeamento !== (t.mapeamentoRemover || "")) {
          t.descricaoRemover = autoRem.descricao;
          t.mapeamentoRemover = autoRem.mapeamento;
          res.cabosDescricao++;
          mudou = true;
        }
      }
      const atualMet = Number(t.metragem);
      if (!Number.isFinite(atualMet) || atualMet <= 0) {
        const d = Math.max(1, Math.round(distanciaPostes(projeto, t)));
        if (d > 1 || !Number.isFinite(atualMet)) { t.metragem = d; res.cabosMetragem++; mudou = true; }
      }
      const esc = Number(t.escalaAnotacao);
      if (!Number.isFinite(esc) || Math.abs(esc - 1) > 1e-9) {
        if (op.anotacoes) { t.escalaAnotacao = 1; mudou = true; }
      }
      if (mudou) res.cabos++;
    }
  }

  if (op.estruturas) {
    const campos = ["estruturasManter", "estruturasInstalar", "estruturasRemover", "estruturasRealoca", "estruturasRealocarRemover"];
    for (const p of projeto.postes || []) {
      if (!p) continue;
      let mudouPoste = false;
      const opPoste = normalizarOpPoste(p.operacao);
      if (opPoste !== p.operacao) { p.operacao = opPoste; mudouPoste = true; }
      const tp = upper(p.tipo);
      const tipoNorm = (tp.includes("FIBRA") || tp === "FV") ? "Fibra" : (tp.includes("CIRC") || tp === "R") ? "Circular" : "DT";
      if (tipoNorm !== p.tipo) { p.tipo = tipoNorm; mudouPoste = true; }
      for (const campo of campos) {
        const antes = Array.isArray(p[campo]) ? p[campo] : [];
        const depois = normalizarListaEstruturas(antes);
        if (JSON.stringify(antes) !== JSON.stringify(depois)) {
          p[campo] = depois;
          res.estruturasCampos++;
          mudouPoste = true;
        }
      }
      if (p.realocar && !(p.estruturasRealoca || []).length) { p.realocar = false; mudouPoste = true; }
      if (!p.realocar && (p.estruturasRealoca || []).length) { p.realocar = true; mudouPoste = true; }
      if (p.realocarRemover && !(p.estruturasRealocarRemover || []).length) { p.realocarRemover = false; mudouPoste = true; }
      if (!p.realocarRemover && (p.estruturasRealocarRemover || []).length) { p.realocarRemover = true; mudouPoste = true; }
      if (mudouPoste) res.estruturas++;
    }
  }

  if (op.anotacoes) {
    for (const p of projeto.postes || []) {
      if (!p) continue;
      let mudou = false;
      if (p.anotacaoOriginal) { p.anotacaoOriginal = false; mudou = true; }
      if (Array.isArray(p.anotacaoOffset) && (Number(p.anotacaoOffset[0]) || Number(p.anotacaoOffset[1]))) { p.anotacaoOffset = null; mudou = true; }
      if (p.anotacaoPos) { p.anotacaoPos = null; mudou = true; }
      if (Math.abs((Number(p.escalaAnotacao) || 1) - 1) > 1e-9) { p.escalaAnotacao = 1; mudou = true; }
      if (mudou) { res.anotacoesPostes++; res.anotacoes++; }
    }
    for (const t of projeto.trechos || []) {
      if (!t) continue;
      let mudou = false;
      if (t.anotacaoOriginal) { t.anotacaoOriginal = false; mudou = true; }
      if (Array.isArray(t.anotacaoOffset) && (Number(t.anotacaoOffset[0]) || Number(t.anotacaoOffset[1]))) { t.anotacaoOffset = null; mudou = true; }
      if (t.anotacaoPos) { t.anotacaoPos = null; mudou = true; }
      if (Math.abs((Number(t.escalaAnotacao) || 1) - 1) > 1e-9) { t.escalaAnotacao = 1; mudou = true; }
      if (mudou) { res.anotacoesCabos++; res.anotacoes++; }
    }
  }
  if (op.blocos) padronizarBlocosDesenho(projeto, res);
  return res;
}

/* Contagem previa (sem alterar o projeto) para o modal de padronizacao. */
export function preverPadronizacao(projeto, opcoes = {}) {
  const copia = projeto ? {
    postes: (projeto.postes || []).map((p) => Object.assign({}, p, {
      estruturasManter: (p.estruturasManter || []).slice(),
      estruturasInstalar: (p.estruturasInstalar || []).slice(),
      estruturasRemover: (p.estruturasRemover || []).slice(),
      estruturasRealoca: (p.estruturasRealoca || []).slice(),
      estruturasRealocarRemover: (p.estruturasRealocarRemover || []).slice(),
    })),
    trechos: (projeto.trechos || []).map((t) => Object.assign({}, t)),
    desenho: (projeto.desenho || []).map((e) => Object.assign({}, e)),
  } : null;
  return padronizarProjeto(copia, opcoes);
}

export { OPS_POSTE, OPS_CABO };
