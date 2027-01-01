/* Agentes especializados: prompts, conjuntos de ferramentas e roteamento
   automatico por palavras-chave. O agente principal coordena a conversa. */

const LEITURA = [
  "analisar_projeto", "resumo_projeto", "listar_pendencias", "listar_postes", "listar_cabos",
  "listar_estruturas", "listar_camadas", "listar_blocos", "listar_desenho", "listar_textos",
  "buscar_entidades", "obter_contexto_tela", "obter_selecao", "revisar_projeto",
  "buscar_conhecimento", "listar_correcoes_aprovadas", "verificar_exportacao",
]; /* base: ferramentas de leitura/consulta disponiveis a todos os especialistas */

export const AGENTES_IA = {
  principal: {
    id: "principal", nome: "Principal (coordenador)", ferramentas: null,
    prompt: "Você é o agente principal. Entenda o pedido, use as ferramentas adequadas e coordene os agentes especializados quando necessário.",
  },
  revisor_eletrico: {
    id: "revisor_eletrico", nome: "Revisor elétrico",
    ferramentas: Array.from(new Set(LEITURA.concat([
      "selecionar_postes", "selecionar_cabos", "selecionar_por_criterio", "limpar_selecao",
      "aplicar_estruturas_sugeridas", "atualizar_poste", "atualizar_postes", "atualizar_cabo",
      "calcular_esforco", "organizar_anotacoes",
    ]))),
    prompt: "Você é o revisor elétrico. Priorize segurança, coerência de operação, estruturas, vãos, esforço, continuidade de rede e pendências. Sempre comece por revisar_projeto e buscar_entidades; proponha correções com IDs e deixe o usuário aprovar. Use a prévia.",
  },
  padronizador_cad: {
    id: "padronizador_cad", nome: "Padronizador CAD",
    ferramentas: Array.from(new Set(LEITURA.concat([
      "definir_camada", "renomear_camada", "mover_para_camada", "definir_estilo_texto",
      "inserir_bloco", "padronizar_projeto", "organizar_anotacoes", "mover_postes",
      "selecionar_postes", "selecionar_cabos", "selecionar_por_criterio", "limpar_selecao",
      "criar_texto", "atualizar_texto", "remover_textos",
    ]))),
    prompt: "Você é o padronizador CAD. Priorize camadas, estilos, blocos, padronização e organização de anotações. Consulte listar_camadas/listar_blocos antes de alterar e proponha mudanças em lote. Respeite as regras do projeto.",
  },
  conferente_materiais: {
    id: "conferente_materiais", nome: "Conferente de materiais e metragens",
    ferramentas: Array.from(new Set(LEITURA.concat(["selecionar_por_criterio", "limpar_selecao", "calcular_esforco"]))),
    prompt: "Você é o conferente de materiais e metragens. Seja quantitativo e objetivo: conte postes, cabos, estruturas, metragens e pendências; destaque divergências e valores ausentes. Não altere o projeto sem pedido explícito.",
  },
  anotacoes_pranchas: {
    id: "anotacoes_pranchas", nome: "Anotações e pranchas",
    ferramentas: Array.from(new Set(LEITURA.concat([
      "criar_texto", "atualizar_texto", "remover_textos", "organizar_anotacoes",
      "selecionar_por_criterio", "limpar_selecao", "verificar_exportacao", "exportar_dxf",
    ]))),
    prompt: "Você é o especialista em anotações e pranchas. Verifique sobreposição, textos fora da bolha, estilos, camadas de texto e exportação DXF/DWG. Proponha ajustes de layout antes de aplicar.",
  },
  relatorios: {
    id: "relatorios", nome: "Relatórios",
    ferramentas: Array.from(new Set(LEITURA)),
    prompt: "Você é o agente de relatórios. Produza resumos claros, tabelas em texto e conclusões objetivas. Não altere o projeto; apenas consulte os dados.",
  },
  importacao_conciliacao: {
    id: "importacao_conciliacao", nome: "Importação e conciliação",
    ferramentas: Array.from(new Set(LEITURA.concat(["exportar_dxf", "salvar_json", "enquadrar_desenho"]))),
    prompt: "Você é o agente de importação e conciliação XLSX/DXF/DWG. Verifique o que foi importado, liste divergências, pendências e dados ausentes, e oriente a correção. Não altere o projeto.",
  },
};

export function infoAgenteIA(id) {
  return AGENTES_IA[String(id || "").trim()] || AGENTES_IA.principal;
}

export function detectarAgenteIA(texto) {
  const s = String(texto || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  if (!s) return "principal";
  if (/(importa|concil|concili|xlsx|planilha|e ?project)/.test(s)) return "importacao_conciliacao";
  if (/(relatorio|resumo|quantidade|quanto|total|inventario|extensao total)/.test(s)) return "relatorios";
  if (/(camada|layer|bloco|estilo|padroniz|norma|simbolo|library|biblioteca)/.test(s)) return "padronizador_cad";
  if (/(anotac|texto|rotulo|prancha|bolha|sobrepos|organizar)/.test(s)) return "anotacoes_pranchas";
  if (/(revis|pendencia|erro|problema|auditoria|confer|valida|estrutura|esforco|vao|cabo|poste|rede)/.test(s)) return "revisor_eletrico";
  return "principal";
}

export function filtrarFerramentasAgente(agenteId, ferramentas) {
  const info = infoAgenteIA(agenteId);
  if (!info.ferramentas) return ferramentas;
  const permitidas = new Set(info.ferramentas);
  return (ferramentas || []).filter((f) => {
    const nome = f && f.function && f.function.name;
    if (!nome) return false;
    if (String(nome).startsWith("mcp__")) return true;
    return permitidas.has(nome);
  });
}
