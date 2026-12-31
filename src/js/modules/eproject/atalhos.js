/* Atalhos de teclado configuraveis do Pre-processador. */

import { S } from "./estado.js";

export const ACOES_ATALHO = [
  { id: "selecionar", label: "Ferramenta Selecionar", padrao: "V" },
  { id: "mover", label: "Ferramenta Mover (arrastar elementos/anotacoes)", padrao: "Ctrl+D" },
  { id: "poste", label: "Criar poste", padrao: "P" },
  { id: "cabo-mt", label: "Criar cabo MT", padrao: "C" },
  { id: "cabo-bt", label: "Criar cabo BT", padrao: "B" },
  { id: "dividir", label: "Dividir cabo", padrao: "D" },
  { id: "aparar", label: "Aparar cabo", padrao: "A" },
  { id: "estender", label: "Estender cabo", padrao: "E" },
  { id: "texto", label: "Inserir/editar texto (MTEXT)", padrao: "T" },
  { id: "linha", label: "Desenhar linha", padrao: "L" },
  { id: "polilinha", label: "Desenhar polilinha", padrao: "Shift+L" },
  { id: "retangulo", label: "Desenhar retangulo", padrao: "Ctrl+Shift+R" },
  { id: "circulo", label: "Desenhar circulo", padrao: "Ctrl+Shift+C" },
  { id: "arco", label: "Desenhar arco", padrao: "Ctrl+Shift+A" },
  { id: "ajuda", label: "Abrir guia rapido", padrao: "F1" },
  { id: "salvar", label: "Salvar projeto (autosave)", padrao: "Ctrl+S" },
  { id: "desfazer", label: "Desfazer", padrao: "Ctrl+Z" },
  { id: "refazer", label: "Refazer", padrao: "Ctrl+Y" },
  { id: "copiar", label: "Copiar selecao", padrao: "Ctrl+C" },
  { id: "colar", label: "Colar", padrao: "Ctrl+V" },
  { id: "selecionarTudo", label: "Selecionar tudo", padrao: "Ctrl+A" },
  { id: "excluir", label: "Excluir selecao", padrao: "Delete" },
  { id: "rotacionar", label: "Girar poste/elemento/texto selecionado", padrao: "Ctrl+E" },
  { id: "anotMenos", label: "Diminuir escala da anotacao selecionada", padrao: "Ctrl+[" },
  { id: "anotMais", label: "Aumentar escala da anotacao selecionada", padrao: "Ctrl+]" },
  { id: "localizar", label: "Localizar e substituir", padrao: "Ctrl+F" },
  { id: "comando", label: "Focar linha de comando", padrao: "Ctrl+Shift+L" },
  { id: "sidebar", label: "Mostrar/ocultar painel lateral", padrao: "Ctrl+B" },
  { id: "enquadrar", label: "Enquadrar desenho (fit)", padrao: "F" },
  { id: "snap", label: "Alternar snap em postes/cabos", padrao: "F3" },
  { id: "grade", label: "Alternar snap na grade", padrao: "F7" },
  { id: "orto", label: "Alternar orto", padrao: "F8" },
];

const LS_KEY = "neogrid_eproject_atalhos";

export function atalhosPadrao() {
  const o = {};
  for (const a of ACOES_ATALHO) o[a.id] = a.padrao;
  return o;
}
export function carregarAtalhos() {
  const base = atalhosPadrao();
  try {
    const salvo = JSON.parse(localStorage.getItem(LS_KEY) || "null");
    if (salvo && typeof salvo === "object") {
      for (const a of ACOES_ATALHO) {
        if (typeof salvo[a.id] === "string" && salvo[a.id].trim()) base[a.id] = normalizarCombo(salvo[a.id]);
      }
      // Migracao: o padrao antigo do Mover era "M"; agora vale Ctrl+D.
      if (base.mover === "M") base.mover = "Ctrl+D";
    }
  } catch (e) { /* */ }
  S.editor.atalhos = base;
  return base;
}
export function salvarAtalhos() {
  try { localStorage.setItem(LS_KEY, JSON.stringify(S.editor.atalhos || {})); } catch (e) { /* */ }
}
export function atalhoDe(acao) {
  S.editor.atalhos = S.editor.atalhos || atalhosPadrao();
  return S.editor.atalhos[acao] || "";
}
export function normalizarCombo(combo) {
  const partes = String(combo || "").split("+").map((p) => p.trim()).filter(Boolean);
  if (!partes.length) return "";
  const mods = [];
  let tecla = "";
  for (const p of partes) {
    const low = p.toLowerCase();
    if (low === "ctrl" || low === "control" || low === "meta" || low === "cmd") { if (!mods.includes("Ctrl")) mods.push("Ctrl"); }
    else if (low === "alt") { if (!mods.includes("Alt")) mods.push("Alt"); }
    else if (low === "shift") { if (!mods.includes("Shift")) mods.push("Shift"); }
    else tecla = p.length === 1 ? p.toUpperCase() : p;
  }
  const ordem = ["Ctrl", "Alt", "Shift"];
  const final = ordem.filter((m) => mods.includes(m));
  if (tecla) final.push(tecla);
  return final.join("+");
}
export function comboDoEvento(ev) {
  const k = ev.key;
  if (["Control", "Shift", "Alt", "Meta", "CapsLock", "Tab", "Escape", "Enter"].includes(k)) return null;
  const mods = [];
  if (ev.ctrlKey || ev.metaKey) mods.push("Ctrl");
  if (ev.altKey) mods.push("Alt");
  if (ev.shiftKey) mods.push("Shift");
  let tecla = k === " " ? "Space" : (k === "Backspace" ? "Delete" : k);
  if (tecla.length === 1) tecla = tecla.toUpperCase();
  return mods.concat([tecla]).join("+");
}
export function definirAtalho(acao, combo, trocarConflito) {
  const norm = normalizarCombo(combo);
  if (!norm) return { ok: false, erro: "Atalho invalido." };
  const atuais = S.editor.atalhos || atalhosPadrao();
  const conflito = ACOES_ATALHO.find((a) => a.id !== acao && atuais[a.id] === norm);
  if (conflito && !trocarConflito) return { ok: false, conflito: conflito.id, erro: `Já usado por "${conflito.label}".` };
  if (conflito && trocarConflito) atuais[conflito.id] = atuais[acao] || "";
  atuais[acao] = norm;
  S.editor.atalhos = atuais;
  salvarAtalhos();
  return { ok: true };
}
export function restaurarAtalhosPadrao() {
  S.editor.atalhos = atalhosPadrao();
  salvarAtalhos();
}
export function acaoDoEvento(ev) {
  const combo = comboDoEvento(ev);
  if (!combo) return null;
  const atuais = S.editor.atalhos || atalhosPadrao();
  for (const a of ACOES_ATALHO) if (atuais[a.id] === combo) return a.id;
  return null;
}
