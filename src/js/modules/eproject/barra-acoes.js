/* Barra lateral de acoes rapidas (somente icones) configuravel pelo usuario.
   O usuario escolhe quais acoes aparecem e em qual ordem; o titulo e o atalho
   aparecem no tooltip de cada botao. A configuracao fica no localStorage. */

const LS_KEY = "neogrid_eproject_barra_acoes_v1";

export const ACOES_BARRA = [
  { id: "selecionar", titulo: "Selecionar", icone: "i-cursor", atalhoId: "selecionar" },
  { id: "mover", titulo: "Mover", icone: "i-move", atalhoId: "mover" },
  { id: "poste", titulo: "Criar poste", icone: "i-pole", atalhoId: "poste" },
  { id: "cabo-mt", titulo: "Criar cabo MT", icone: "i-cable-mt", atalhoId: "cabo-mt" },
  { id: "cabo-bt", titulo: "Criar cabo BT", icone: "i-cable-bt", atalhoId: "cabo-bt" },
  { id: "linha", titulo: "Desenhar linha", icone: "i-line", atalhoId: "linha" },
  { id: "polilinha", titulo: "Desenhar polilinha", icone: "i-polyline", atalhoId: "polilinha" },
  { id: "retangulo", titulo: "Desenhar retangulo", icone: "i-rect", atalhoId: "retangulo" },
  { id: "circulo", titulo: "Desenhar circulo", icone: "i-circle", atalhoId: "circulo" },
  { id: "arco", titulo: "Desenhar arco", icone: "i-arc", atalhoId: "arco" },
  { id: "texto", titulo: "Inserir/editar texto", icone: "i-file-text", atalhoId: "texto" },
  { id: "dividir", titulo: "Dividir cabo", icone: "i-scissors", atalhoId: "dividir" },
  { id: "aparar", titulo: "Aparar cabo", icone: "i-crop", atalhoId: "aparar" },
  { id: "estender", titulo: "Estender cabo", icone: "i-extend", atalhoId: "estender" },
  { id: "rotacionar", titulo: "Girar selecionado", icone: "i-refresh", atalhoId: "rotacionar" },
  { id: "desfazer", titulo: "Desfazer", icone: "i-undo", atalhoId: "desfazer" },
  { id: "refazer", titulo: "Refazer", icone: "i-redo", atalhoId: "refazer" },
  { id: "copiar", titulo: "Copiar selecao", icone: "i-copy", atalhoId: "copiar" },
  { id: "colar", titulo: "Colar", icone: "i-paste", atalhoId: "colar" },
  { id: "excluir", titulo: "Excluir selecao", icone: "i-trash", atalhoId: "excluir" },
  { id: "localizar", titulo: "Localizar e substituir", icone: "i-search", atalhoId: "localizar" },
  { id: "enquadrar", titulo: "Enquadrar desenho", icone: "i-maximize", atalhoId: "enquadrar" },
  { id: "snap", titulo: "Alternar snap", icone: "i-crosshair", atalhoId: "snap" },
  { id: "grade", titulo: "Alternar grade", icone: "i-grid", atalhoId: "grade" },
  { id: "orto", titulo: "Alternar orto", icone: "i-ruler", atalhoId: "orto" },
  { id: "anotMenos", titulo: "Diminuir anotacao", icone: "i-minus", atalhoId: "anotMenos" },
  { id: "anotMais", titulo: "Aumentar anotacao", icone: "i-plus", atalhoId: "anotMais" },
  { id: "comando", titulo: "Linha de comando", icone: "i-terminal", atalhoId: "comando" },
  { id: "sidebar", titulo: "Mostrar/ocultar painel", icone: "i-panel-right", atalhoId: "sidebar" },
  { id: "ajuda", titulo: "Guia rapido", icone: "i-help", atalhoId: "ajuda" },
  { id: "padronizar", titulo: "Padronizar projeto", icone: "i-shield", atalhoId: "" },
  { id: "georreferenciar", titulo: "Georreferenciar pelo poste", icone: "i-pin", atalhoId: "" },
  { id: "blocos", titulo: "Biblioteca de blocos", icone: "i-layers", atalhoId: "" },
  { id: "organizar", titulo: "Organizar anotacoes", icone: "i-auto", atalhoId: "" },
  { id: "perfil", titulo: "Perfil global do NeoCAD", icone: "i-settings", atalhoId: "" },
];

export const BARRA_ACOES_PADRAO = [
  "selecionar", "mover", "poste", "cabo-mt", "cabo-bt", "linha", "texto",
  "rotacionar", "desfazer", "refazer", "enquadrar",
];

function storage() {
  try { if (typeof localStorage !== "undefined" && localStorage) return localStorage; } catch (e) { /* */ }
  return null;
}

function idsValidos(lista) {
  const validos = new Set(ACOES_BARRA.map((a) => a.id));
  const out = [];
  for (const id of Array.isArray(lista) ? lista : []) {
    if (validos.has(id) && !out.includes(id)) out.push(id);
  }
  return out;
}

const LS_POS_KEY = "neogrid_eproject_barra_posicao_v1";
export const BARRA_POSICOES = [
  { id: "left", titulo: "Esquerda" },
  { id: "right", titulo: "Direita" },
  { id: "top", titulo: "Topo" },
  { id: "bottom", titulo: "Base" },
];

let _ids = BARRA_ACOES_PADRAO.slice();
let _carregado = false;
let _pos = "left";

export function carregarBarraAcoes() {
  _carregado = true;
  const st = storage();
  try {
    const bruto = st ? st.getItem(LS_KEY) : "";
    if (bruto) {
      const salvo = JSON.parse(bruto);
      if (Array.isArray(salvo)) _ids = idsValidos(salvo);
      else _ids = BARRA_ACOES_PADRAO.slice();
    } else _ids = BARRA_ACOES_PADRAO.slice();
  } catch (e) { _ids = BARRA_ACOES_PADRAO.slice(); }
  return _ids.slice();
}

function posicaoValida(pos) {
  return BARRA_POSICOES.some((p) => p.id === pos);
}

export function carregarPosicaoBarra() {
  const st = storage();
  try {
    const salva = st ? st.getItem(LS_POS_KEY) : "";
    _pos = posicaoValida(salva) ? salva : "left";
  } catch (e) { _pos = "left"; }
  return _pos;
}

export function posicaoBarraAtual() {
  return posicaoValida(_pos) ? _pos : "left";
}

export function salvarPosicaoBarra(pos) {
  _pos = posicaoValida(pos) ? pos : "left";
  const st = storage();
  try { if (st) st.setItem(LS_POS_KEY, _pos); } catch (e) { /* */ }
  return _pos;
}

export function barraAcoesIds() {
  if (!_carregado) carregarBarraAcoes();
  return _ids.slice();
}

export function salvarBarraAcoes(ids) {
  _ids = idsValidos(ids);
  _carregado = true;
  const st = storage();
  try { if (st) st.setItem(LS_KEY, JSON.stringify(_ids)); } catch (e) { /* */ }
  return _ids.slice();
}

export function restaurarBarraAcoesPadrao() {
  return salvarBarraAcoes(BARRA_ACOES_PADRAO.slice());
}

export function acaoBarraPorId(id) {
  return ACOES_BARRA.find((a) => a.id === id) || null;
}

export function _resetarBarraAcoesParaTestes() {
  _ids = BARRA_ACOES_PADRAO.slice();
  _carregado = false;
  _pos = "left";
}
