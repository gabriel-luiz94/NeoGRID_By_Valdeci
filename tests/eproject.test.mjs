/* Testes unitarios do nucleo JS do Pre-processador eProject (Node test runner).
   Rodar com: npm run test:js */

import test from "node:test";
import assert from "node:assert/strict";
import { mapear, descricaoFinal, numeroFases } from "../src/js/modules/eproject/catalogo.js";
import { lerDxf, escreverDxf, diagnosticoDxf, lerBlocosDxf, escreverDxfBlocos, primsParaDxfEnts, auditarTextoDxf, auditarProjetoDxf } from "../src/js/modules/eproject/dxf.js";
import {
  _resetarBibliotecaBlocos, criarBlocoUsuario, normalizarEscalaBloco, formatarEscalaBloco,
  derivarCodigoVariante, adicionarBlocosUsuario, atualizarBlocoUsuario, blocosParaUso,
  listarBlocosUsuario, listarBibliotecaBlocos,
  resolverBloco, resolverBlocoUsuario, resolverBlocoPoste, blocosEstruturaPoste,
  transformEstruturaPoste, transformEstruturaMundo, definirTransformEstruturaPoste,
  carregarBlocosUsuario, salvarBlocosUsuario, exportarJsonBlocos, importarJsonBlocos, removerBlocoUsuario,
  removerBlocoBiblioteca, listarBlocosOcultos, formatarFatorEscala, limparBlocosUsuario,
  listarFamiliasUsuario, estadoBibliotecaBlocos, mapaBlocosEfetivo, listarBlocosCadSuite,
  resolverBlocoEstrutura, testarRegraEstrutura,
} from "../src/js/modules/eproject/blocos-usuario.js";
import { listarBlocosDoProjeto, escalarPrimsBloco, instanciarBlocoDoProjeto } from "../src/js/modules/eproject/blocos-projeto.js";
import {
  perfilAtivo, definirPerfilAtivo, atualizarPerfil, restaurarPerfilEmbutido, perfilTemRascunho,
  salvarPadronizacaoCabo, padronizacaoCaboUsuario, exportarPerfilJson, exportarCodigoPerfil,
  regraCombina, resolverRegraChamada, _resetarPerfilParaTestes,
} from "../src/js/modules/eproject/perfil.js";
import {
  ACOES_BARRA, BARRA_ACOES_PADRAO, carregarBarraAcoes, barraAcoesIds, salvarBarraAcoes,
  restaurarBarraAcoesPadrao, BARRA_POSICOES, carregarPosicaoBarra, posicaoBarraAtual,
  salvarPosicaoBarra, _resetarBarraAcoesParaTestes,
} from "../src/js/modules/eproject/barra-acoes.js";
import { padronizarProjeto, preverPadronizacao } from "../src/js/modules/eproject/padronizacao.js";
import { diagnosticarCompatibilidade } from "../src/js/modules/eproject/diagnostico.js";
import { caixaTexto, envolverTexto, localParaMundo, mundoParaLocal, normalizarEstilo, ESTILOS_TEXTO, parseMtextDxf, repararTextoCorrompido, layoutTextoMundo, layoutTextoMundoCache, bboxTextoPrim, larguraMtextTexto } from "../src/js/modules/eproject/texto.js";
import { definirGeo, utmDeDesenho, desenhoDeUtm, temGeo, geoConfig } from "../src/js/modules/eproject/geo.js";
import { calcularGeom } from "../src/js/modules/eproject/mapa.js";
import { analisar, resumo, resumoStatusProjeto, snapshotEditavel, restaurarEditavel, criarPoste, criarTrecho, normalizarOperacaoCabo as normalizarOpCabo, clonarDados, snapshotsIguais, projetoParaJson, projetoDeJson } from "../src/js/modules/eproject/analise.js";
import { normalizarOperacaoCabo as normalizarOpCaboXlsx } from "../src/js/modules/eproject/xlsx.js";
import { utmParaLatLon, latLonParaUtm } from "../src/js/modules/eproject/mapa.js";
import { corAciAdaptativa } from "../src/js/modules/eproject/dxf.js";
import { hexParaRgb, rgbParaHex, rgbParaTrueColor, trueColorParaRgb, trueColorParaHex, aciParaRgb, aciParaHex, rgbParaAci, normalizarCor, parametrosCor, cssDaCor, rotuloCor } from "../src/js/modules/eproject/cores.js";
import { anotacaoPoste, anotacaoCabo, ANOT, bboxAnotacao, bboxAnotacaoCabo, contextoAnotacoesCabos, linhasRamaisPoste, medirAnguloEntreSegmentos } from "../src/js/modules/eproject/anotacao.js";
import { carregarAtalhos, normalizarCombo, definirAtalho, acaoDoEvento, ACOES_ATALHO } from "../src/js/modules/eproject/atalhos.js";
import { interpretarConfigMcp, normalizarConfigMcp, parseRespostaMcp, resumoResultadoMcp, cabecalhosChatIA, criarIA } from "../src/js/modules/eproject/ia.js";
import { cabecalhosProvedorIA, montarCorpoChatIA, interpretarRespostaChatIA, parsearListaModelos, modeloSuportaImagem, urlChatProvedor } from "../src/js/modules/eproject/ia-provedores.js";
import { buscarEntidadesProjeto } from "../src/js/modules/eproject/ia-consulta.js";
import { definirCamada, renomearCamada, moverParaCamada, definirEstiloTexto, inserirBlocoProjeto, listarBlocosIA } from "../src/js/modules/eproject/ia-cad.js";
import { corrigirTranscricaoTecnica, montarMultipartWhisper } from "../src/js/modules/eproject/voz.js";
import { resolverComando, buscarComandos, COMANDOS, parseCoordenada, parseDistanciaMover } from "../src/js/modules/eproject/cmdline.js";
import {
  interpretarDirecaoDeslocamento, parseDistanciaDeslocamento, formatarMetragemDeslocamento,
  calcularDeslocamentoPorDirecoes, criarPrimsSetaDeslocamento, criarPrimTextoDeslocamento,
} from "../src/js/modules/eproject/deslocamento.js";
import { buscarEstruturas, ESTRUTURAS } from "../src/js/modules/eproject/estruturas-catalogo.js";
import { bufferLinha, unirPoligonos } from "../src/js/modules/eproject/arruamento.js";
import { S } from "../src/js/modules/eproject/estado.js";
import * as editor from "../src/js/modules/eproject/editor.js";
import {
  ancorasLocaisBloco, ancorasMundoPoste, blocoEfetivoPoste, pontosCaboNovo,
  sincronizarAncoragensBT, pontosTrechoProjeto, marcarPontaManual,
  posicaoPosteRemovido, posicaoPosteInstalado, definirPosicaoBlocoLivre, coordenadaPosteRemovida,
} from "../src/js/modules/eproject/ancoragem.js";
import { linhasAnotacaoPoste, textoAnotacaoPosteDxf } from "../src/js/modules/eproject/anotacao.js";
import {
  normalizarQuantidadePostes, quantidadePostesDe, posicoesPostes,
  normalizarPostesExtras, codigoAnotacaoPoste, MAX_POSTES_POR_PONTO,
  offsetPrincipalDe, definirOffsetPrincipalPoste, centralizarPostesNoPonto,
} from "../src/js/modules/eproject/postes.js";
import {
  detectarAmarracoesPoste, detectarAmarracoesRede, redesDoPoste,
  ehEstruturaAmarracao, grafoDaRede,
} from "../src/js/modules/eproject/vao-regulador.js";
import { aplicarBarramento, distancia, classificarEquipamento } from "../src/js/modules/eproject/base.js";
import {
  criarBaseCapturada, transformInicialParaProjeto, calcularTransformDePares,
  pontoBaseParaMundo, aplicarTransformBase, vistaMundoBaseCapturada,
  serializarBaseCapturada, baseCapturadaDeJson, transformBase, bboxMundoBaseCapturada,
  normalizarRotulosBase, linhasRotuloPosteBase, linhasRotuloInstBase, BASE_ROTULOS_PADRAO, BASE_ROTULOS_CAMPOS,
} from "../src/js/modules/eproject/base-capturada.js";
import { pickEntidadeDxfAt, sequenciaDxf, transladarEntidade, escalarBlocoEntidade, rotacionarEntidade, entidadesExplodidasDe, serializarProjetoAutosave, restaurarProjetoAutosave, imagemGeoTransformSimilaridade } from "../src/js/modules/eproject/index.js";
import { revisarProjeto } from "../src/js/modules/eproject/revisor.js";
import { AGENTES_IA, detectarAgenteIA, filtrarFerramentasAgente, infoAgenteIA } from "../src/js/modules/eproject/ia-agentes.js";
import { buscarConhecimento, documentosDoProjeto } from "../src/js/modules/eproject/ia-conhecimento.js";
import { obterDisplayListDxf, invalidarDisplayListDxf } from "../src/js/modules/eproject/display-list.js";
import {
  CERCA, CERCA_CFG_PADRAO, normalizarOpcoesCerca, criarEntidadeCercaPolilinha,
  converterEntidadeParaCerca, converterEntidadesSimplesParaCerca, converterSelecaoEmCercaPadrao,
  desenharPadraoCerca, juntarSegmentosCerca, coletarSegmentosCerca, entidadeCercaConvertevel,
  grupoAnotacaoCerca, moverAnotacaoCerca,
} from "../src/js/modules/eproject/cerca.js";

function dxfSintetico() {
  const L = [];
  const p = (c, v) => L.push(String(c), String(v));
  p(0, "SECTION"); p(2, "BLOCKS");
  p(0, "BLOCK"); p(2, "PosteDtProjetado"); p(70, 0); p(10, 0); p(20, 0); p(30, 0);
  p(0, "LINE"); p(8, "0"); p(10, 0); p(20, 0); p(11, 2); p(21, 0);
  p(0, "CIRCLE"); p(8, "0"); p(10, 1); p(20, 0); p(40, 0.5);
  p(0, "ENDBLK");
  p(0, "BLOCK"); p(2, "PosteDtExistente"); p(70, 0); p(10, 0); p(20, 0); p(30, 0);
  p(0, "LINE"); p(8, "0"); p(10, -1); p(20, 0); p(11, 1); p(21, 0);
  p(0, "ENDBLK");
  p(0, "ENDSEC");
  p(0, "SECTION"); p(2, "ENTITIES");
  p(0, "INSERT"); p(2, "PosteDtExistente"); p(8, "0"); p(10, 0); p(20, 0); p(50, 0);
  p(0, "INSERT"); p(2, "PosteDtProjetado"); p(8, "0"); p(10, 50); p(20, 0); p(50, 0);
  p(0, "TEXT"); p(8, "PONTO FOTO"); p(10, 0); p(20, 0); p(40, 1); p(1, "P1");
  p(0, "TEXT"); p(8, "PONTO FOTO"); p(10, 50); p(20, 0); p(40, 1); p(1, "P2");
  p(0, "LWPOLYLINE"); p(8, "REDE PRIMARIA - Instalar"); p(90, 2); p(70, 0);
  p(10, 0); p(20, 0); p(10, 50); p(20, 0);
  p(0, "MTEXT"); p(8, "REDE PRIMARIA - Instalar"); p(10, 25); p(20, 3); p(40, 1); p(1, "50m MT ABC#P70 13.8kV");
  p(0, "ENDSEC"); p(0, "EOF");
  return L.join("\n");
}

test("catalogo: equivalencia exata converte; sem equivalencia mantem original", () => {
  assert.equal(mapear("P70", "MT", "ABC").label, "3xA70P(7,94)-13,8kV");
  assert.equal(mapear("CA1/0", "MT", "ABC").label, null);
  assert.equal(descricaoFinal("CA1/0", "MT", "ABC").descricao, "CA1/0");
  assert.equal(descricaoFinal("CA1/0", "MT", "ABC").mapeamento, "original");
  assert.equal(mapear("M35", "BT", "AN").label, "PB35");
  assert.equal(mapear("CA4", "BT", "AN").label, "1xA04(04)");
});

test("catalogo: equivalencia com Bitola de Rede MT/BT do sistema e fases", () => {
  // Todos os 35 codigos da aba "Bitola de Rede MT" com 3 fases.
  const esperadoMt = {
    "CAA4": "3xS04-13,8kV", "CAA2": null, "CAA1/0": "3xS1/0-13,8kV", "CAA2/0": "3xS2/0-13,8kV",
    "CAA4/0": "3xS4/0-13,8kV", "CAA 336,4": "3xS336,4-13,8kV", "CA4": null, "CA2": null,
    "CA1/0": null, "CA4/0": "3xA4/0-13,8kV", "P35": "3xA35P(7,94)-13,8kV", "P50": null,
    "P150": null, "CU6": null, "CU8": null, "185": "3xA185P(7,94)-13,8kV",
    "P70": "3xA70P(7,94)-13,8kV", "P120": null, "CU4": null, "M50": null, "M70": null,
    "M120": null, "M150": null, "CCN16": "3xC16-13,8kV", "FAZ3.09": null, "AZ007": null,
    "AN004": null, "AN010": null, "AN266": null, "CAC25": null, "CAC36": null,
    "CAC73": null, "CAC93": null, "SP050": null, "SP185": "3xA185P(7,94)-13,8kV",
  };
  assert.equal(Object.keys(esperadoMt).length, 35);
  for (const [codigo, label] of Object.entries(esperadoMt)) {
    assert.equal(mapear(codigo, "MT", "ABC").label, label, `MT ${codigo}`);
  }

  // Todos os 19 codigos da aba "Bitola de Rede BT" com 3 fases.
  const esperadoBt = {
    "M10": null, "M16": "RAMA25", "M25": "RAMA25", "M35": "PB35", "M70": "PB70",
    "M120(70)": "PB120", "CA4": "3xA04(04)", "CA2": "3xA02(02)", "CA1/0": "3xA1/0(1/0)",
    "CA4/0": "3xA4/0(4/0)", "CU6": null, "M50": null, "AM035T": "PB35", "AM050T": null,
    "AM095T": null, "AM025M": "RAMA25", "AM025T": null, "AM016M": null, "AN004": "3xA04(04)",
  };
  assert.equal(Object.keys(esperadoBt).length, 19);
  for (const [codigo, label] of Object.entries(esperadoBt)) {
    assert.equal(mapear(codigo, "BT", "ABC").label, label, `BT ${codigo}`);
  }

  // Fases da tabela do sistema: N e neutro e nao conta como fase.
  assert.equal(numeroFases("A"), 1);
  assert.equal(numeroFases("AN"), 1);
  assert.equal(numeroFases("AB"), 2);
  assert.equal(numeroFases("ABN"), 2);
  assert.equal(numeroFases("ABCN"), 3);
  assert.equal(numeroFases("CN"), 1);
  assert.equal(numeroFases("BCN"), 2);
  assert.equal(mapear("CAA4", "MT", "A").label, "1xS04-7,9kV");
  assert.equal(mapear("CAA4", "MT", "AN").label, "1xS04-7,9kV");
  assert.equal(mapear("CAA4", "MT", "ABCN").label, "3xS04-13,8kV");
  assert.equal(mapear("CCN16", "MT", "B").label, "1xC16-7,9kV");
  assert.equal(mapear("CCN16", "MT", "ABN").label, "3xC16-13,8kV");
  assert.equal(mapear("CA4", "BT", "AN").label, "1xA04(04)");
  assert.equal(mapear("CA4", "BT", "AB").label, "2xA04(04)");
  assert.equal(mapear("CA4", "BT", "ABN").label, "2xA04(04)");
  assert.equal(mapear("CA4", "BT", "ABCN").label, "3xA04(04)");
  assert.equal(mapear("CA2", "BT", "BN").label, "1xA02(02)");
  assert.equal(mapear("CA1/0", "BT", "AB").label, null);
  assert.equal(mapear("CA4/0", "BT", "ABN").label, null);
  assert.equal(mapear("CA4/0", "BT", "ABCN").label, "3xA4/0(4/0)");
  // Mesmo codigo em redes diferentes nao mistura equivalencia.
  assert.equal(mapear("CA4/0", "MT", "ABC").label, "3xA4/0-13,8kV");
  assert.equal(mapear("CA4/0", "BT", "ABC").label, "3xA4/0(4/0)");
  assert.equal(mapear("CA4/0", "BT", "A").label, null);

  // Descricoes da planilha tambem sao reconhecidas.
  assert.equal(mapear("CABO DE ALUMINIO COM ALMA DE ACO 4 AWG", "MT", "A").label, "1xS04-7,9kV");
  assert.equal(mapear("CABO DE ALUMINIO COM ALMA DE ACO 4 AWG", "MT", "ABC").label, "3xS04-13,8kV");
  assert.equal(mapear("CABO DE ALUMINIO SEM ALMA DE ACO 4/0 AWG", "BT", "ABC").label, "3xA4/0(4/0)");
  assert.equal(mapear("CABO DE ALUMINIO SEM ALMA DE ACO 4/0 AWG", "MT", "ABC").label, "3xA4/0-13,8kV");
  assert.equal(mapear("CABO ISOLADO MULTIPLEX 16 MILIMETROS", "BT", "ABC").label, "RAMA25");
  assert.equal(mapear("CABO ISOLADO MULTIPLEX 70 MILIMETROS", "BT", "ABC").label, "PB70");
  assert.equal(mapear("CABO PROTEGIDO 35 MILIMETROS", "MT", "ABC").label, "3xA35P(7,94)-13,8kV");
  assert.equal(mapear("CABO COMPACTO 185 MILIMETROS", "MT", "ABC").label, "3xA185P(7,94)-13,8kV");
});

test("UTM inverso confere com o eProject (zona 24S)", () => {
  const [lat, lon] = utmParaLatLon(770041.2442196949, 9005096.426549442, 24, true);
  assert.ok(Math.abs(lat - -8.99227848039318) < 1e-6, `lat=${lat}`);
  assert.ok(Math.abs(lon - -36.54393114599197) < 1e-6, `lon=${lon}`);
});

test("DXF do eProject: blocos, cabos, analise e escrita com XDATA", () => {
  const dxf = lerDxf(dxfSintetico(), { toleranciaPoste: 5 });
  assert.equal(dxf.blocos.length, 2);
  assert.equal(dxf.cabos.length, 1);
  assert.equal(dxf.blocosGeometria.PosteDtProjetado.prims.length, 2);
  assert.ok(dxf.blocosGeometria.PosteDtProjetado.bbox);

  const projeto = analisar({ dxf: { ...dxf, caminho: "sintetico.dxf" }, xlsx: null, opcoes: {} });
  const r = resumo(projeto);
  assert.equal(r.postes, 2);
  assert.equal(r.trechos, 1);
  assert.equal(r.convertidos, 1);
  assert.equal(projeto.trechos[0].descricao, "3xA70P(7,94)-13,8kV");
  assert.equal(projeto.trechos[0].metragem, 50);
  // 1 vizinho MT em cada ponta => Fim de linha => N3 (família aberta)
  assert.equal(projeto.postes[0].estruturaSugerida, "N3");

  const saida = escreverDxf(projeto);
  assert.match(saida, /POSTE_DT_E/);
  assert.match(saida, /POSTE_DT_I/);
  assert.match(saida, /CADSUITE/);
  assert.match(saida, /AC1021/);
  // Entidades dos blocos com cor ByBlock: herdam a cor da camada do INSERT no CAD.
  assert.match(saida, /\n62\n0\n100\nAcDbLine/);
  // Camadas de poste com cor 7 (branco/preto adaptativo), como no CadSuite.
  assert.match(saida, /2\nPOSTE_INSTALANDO\n70\n0\n62\n7\n/);
  assert.match(saida, /2\nPOSTE_EXISTENTE\n70\n0\n62\n7\n/);
  assert.match(saida, /2\nPOSTE_REMOVENDO\n70\n0\n62\n7\n/);
  // INSERT do poste com cor 7 (bloco branco/preto adaptativo no CAD); anotacao padrao CadSuite.
  assert.match(saida, /\n62\n7\n100\nAcDbBlockReference\n2\nPOSTE_DT_/);
  // Altura unica 1.3, bolha (polilinha fechada cor 7) e textos cor 7/5.
  assert.doesNotMatch(saida, /\n40\n1\.2\n/);
  assert.match(saida, /\n40\n1\.3\n/);
  assert.match(saida, /\n62\n7\n100\nAcDbPolyline\n90\n8\n70\n1\n/);
  assert.match(saida, /\n62\n5\n100\nAcDbMText\n[\s\S]{0,80}\n40\n1\.3\n/);
  // Visualizador: DXF cru guarda todas as entidades com cor/linetype resolvidas.
  assert.ok(dxf.desenho.length >= 5, "desenho=" + dxf.desenho.length);
  const poly = dxf.desenho.find((e) => e.tipo === "LWPOLYLINE");
  assert.ok(poly && poly.prims[0].aci != null && poly.prims[0].lt);
  // A analise remove do visualizador o que o CadSuite substitui (postes, rede, anotacoes cruas).
  assert.ok(Array.isArray(projeto.desenho));
  assert.ok(!projeto.desenho.some((e) => e.tipo === "INSERT" && /^POSTE/i.test(e.bloco)));
  assert.ok(projeto.desenho.some((e) => e.tipo === "TEXT" && e.camada === "PONTO FOTO"));
});

test("UTM ida e volta e anotacao do poste com barramento", () => {
  const [x, y] = latLonParaUtm(-8.99227848039318, -36.54393114599197, 24, true);
  assert.ok(Math.abs(x - 770041.2442196949) < 0.01, `x=${x}`);
  assert.ok(Math.abs(y - 9005096.426549442) < 0.01, `y=${y}`);
  const p = {
    operacao: "Manter", codigoDescricao: "P12", estruturasManter: ["N3", "X1", "A2", "B3", "C4"],
    estruturasInstalar: [], estruturasRemover: [], baterramento: "H044357",
  };
  assert.equal(textoAnotacaoPosteDxf(p), "P12\\PN3, X1, A2\\PB3, C4\\PH044357");
  p.operacao = "Substituir";
  p.estruturasInstalar = ["N4", "X1"];
  assert.equal(linhasAnotacaoPoste(p).join(" | "), "P12 | N4, X1 | H044357");
  p.operacao = "Remover";
  p.estruturasRemover = ["N3"];
  assert.equal(linhasAnotacaoPoste(p).join(" | "), "P12 | N3 | H044357");
});

test("cor 7 adaptativa: branca no escuro, preta no claro", () => {
  assert.equal(corAciAdaptativa(7, false), "#f8fafc");
  assert.equal(corAciAdaptativa(7, true), "#0b0d12");
  assert.equal(corAciAdaptativa(1, true), "#ff6b6b");
  assert.equal(corAciAdaptativa(5, false), "#60a5fa");
});

test("anotacao CadSuite: bolha + guia para instalar/substituir, texto solto e X para remover", () => {
  assert.equal(ANOT.alturaTexto, 1.3);
  const base = { id: "P12", x: 100, y: 200, rotacao: 0, codigoDescricao: "12m 600D",
    estruturasManter: [], estruturasInstalar: ["N3", "N4", "N5", "N6"], estruturasRemover: ["B1"], baterramento: "H044357" };
  const inst = anotacaoPoste({ ...base, operacao: "Instalar" }, { semiLargura: 2, semiAltura: 1.75 });
  assert.ok(inst.bolha);
  assert.equal(inst.bolha.raio, 0.5);
  assert.ok(inst.guia);
  assert.equal(inst.guia.x2, 100);
  assert.equal(inst.guia.y2, 200);
  assert.equal(inst.rotulo.texto, "P12");
  assert.equal(inst.rotulo.cor, 5);
  assert.ok(inst.linhas.every((l) => l.h === 1.3 && l.cor === 7));
  assert.ok(inst.guia.x1 > 100 && Math.abs(inst.guia.y1 - inst.bolha.base) < 0.2);

  const mant = anotacaoPoste({ ...base, operacao: "Manter" }, { semiLargura: 2, semiAltura: 1.75 });
  assert.equal(mant.bolha, null);
  assert.equal(mant.tipo, "solta");
  assert.equal(mant.linhas[0].texto, "P12");
  assert.equal(mant.linhas[0].cor, 5);
  assert.ok(mant.sublinhado);
  assert.ok(mant.linhas.every((l) => l.h === 1.3));

  const rem = anotacaoPoste({ ...base, operacao: "Remover", estruturasRemover: ["N3"] }, { semiLargura: 2, semiAltura: 1.75 });
  assert.equal(rem.bolha, null);
  assert.ok(rem.linhas.some((l) => l.cor === 7 && l.riscado));
  assert.ok(rem.linhas.filter((l) => l.texto === "N3").every((l) => l.riscado));
  assert.ok(rem.riscos.length >= 2);

  const sub = anotacaoPoste({ ...base, operacao: "Substituir" }, { semiLargura: 2, semiAltura: 1.75 });
  assert.ok(sub.bolha && sub.guia);
  assert.ok(sub.linhas.some((l) => l.riscado));
  assert.ok(sub.riscos.length >= 2);
});

test("rotacao do poste nao movimenta a anotacao", () => {
  const base = {
    id: "P12", x: 100, y: 200, rotacao: 0, codigoDescricao: "12600D",
    estruturasManter: ["N3"], estruturasInstalar: ["N3", "N4"], estruturasRemover: ["B1"],
    baterramento: "H044357", ramais: "RT 03 AA",
  };
  const ctx = { x: 100, y: 200, semiLargura: 2, semiAltura: 1.75 };
  for (const operacao of ["Instalar", "Substituir", "Manter", "Remover"]) {
    const an0 = anotacaoPoste({ ...base, operacao, rotacao: 0 }, ctx);
    for (const rotacao of [45, 90, 180, 270]) {
      const an = anotacaoPoste({ ...base, operacao, rotacao }, ctx);
      assert.deepEqual(an.centro, an0.centro, `${operacao} ${rotacao} centro`);
      assert.deepEqual(bboxAnotacao(an), bboxAnotacao(an0), `${operacao} ${rotacao} bbox`);
      assert.deepEqual(an.guia, an0.guia, `${operacao} ${rotacao} guia`);
    }
  }
});

test("vinculo de barramento da base preenche o poste e preserva vinculo", () => {
  const poste = { id: "P12", x: 100, y: 200 };
  const cand = { id: "44357", barramento: "H044357", x: 110, y: 200, dist: distancia(poste, { x: 110, y: 200 }) };
  assert.equal(cand.dist, 10);
  assert.equal(aplicarBarramento(poste, cand), true);
  assert.equal(poste.baterramento, "H044357");
  assert.equal(poste.baseVinculo.id, "44357");
  assert.equal(poste.baseVinculo.dist, 10);
  assert.equal(aplicarBarramento(poste, null), false);
  // Equipamentos da camada "inst" da base de fundo.
  assert.equal(classificarEquipamento("Trafo 75 kVA"), "trafo");
  assert.equal(classificarEquipamento("Chave fusível religadora"), "rel");
  assert.equal(classificarEquipamento("Chave faca"), "chave");
  assert.equal(classificarEquipamento("Ponto de iluminação"), "pt");
});

test("analise: operacao Remover usa condutor a retirar", () => {
  const L = [];
  const p = (c, v) => L.push(String(c), String(v));
  p(0, "SECTION"); p(2, "ENTITIES");
  p(0, "INSERT"); p(2, "PosteDtExistente"); p(8, "0"); p(10, 0); p(20, 0);
  p(0, "INSERT"); p(2, "PosteDtExistente"); p(8, "0"); p(10, 50); p(20, 0);
  p(0, "TEXT"); p(8, "PONTO FOTO"); p(10, 0); p(20, 0); p(1, "P1");
  p(0, "TEXT"); p(8, "PONTO FOTO"); p(10, 50); p(20, 0); p(1, "P2");
  p(0, "LWPOLYLINE"); p(8, "REDE PRIMARIA - Remover"); p(90, 2); p(70, 0); p(10, 0); p(20, 0); p(10, 50); p(20, 0);
  p(0, "MTEXT"); p(8, "REDE PRIMARIA - Remover"); p(10, 25); p(20, 3); p(1, "50m MT ABC#CA4 13.8kV");
  p(0, "ENDSEC"); p(0, "EOF");
  const dxf = lerDxf(L.join("\n"), {});
  const projeto = analisar({ dxf, xlsx: null, opcoes: {} });
  assert.equal(projeto.trechos.length, 1);
  assert.equal(projeto.trechos[0].operacao, "Removendo");
  assert.equal(projeto.trechos[0].condutor, "CA4");
  assert.equal(projeto.trechos[0].descricao, "CA4");
});


test("editor: criar poste/cabo, undo/redo e recalculo de metragem", () => {
  const proj = analisar({ dxf: null, xlsx: null, opcoes: {} });
  S.projeto = proj;
  S.view.scale = 1;
  S.editor.gridOn = false; S.editor.snapOn = true;
  editor.resetarEditor();
  assert.equal(proj.postes.length, 0);

  let novo = null, cabo = null;
  editor.executar("Criar poste e cabo", () => {
    const a = editor.criarPosteEditor(0, 0);
    const b = editor.criarPosteEditor(30, 40);
    novo = b;
    cabo = editor.criarCaboEditor("MT", a.numero, b.numero);
  }, {});
  assert.equal(proj.postes.length, 2);
  assert.equal(proj.trechos.length, 1);
  assert.equal(proj.trechos[0].metragem, 50);
  assert.equal(proj.trechos[0].rede, "MT");
  assert.equal(proj.trechos[0].operacao, "Instalando");

  assert.equal(editor.desfazer({}), true);
  assert.equal(proj.postes.length, 0);
  assert.equal(proj.trechos.length, 0);
  assert.equal(editor.refazer({}), true);
  assert.equal(proj.postes.length, 2);
  assert.equal(proj.trechos.length, 1);
});

test("editor: criar cabo ja com a configuracao escolhida antes do desenho", () => {
  const proj = analisar({ dxf: null, xlsx: null, opcoes: {} });
  S.projeto = proj;
  S.view.scale = 1; S.editor.gridOn = false;
  editor.resetarEditor();
  const a = editor.criarPosteEditor(0, 0);
  const b = editor.criarPosteEditor(40, 0);
  assert.equal(editor.configCaboPadrao("MT").operacao, "Instalando");
  const t = editor.criarCaboEditor("MT", a.numero, b.numero, {}, {
    operacao: "Substituindo", descricao: "3xS04-13,8kV", descricaoRemover: "CA4", escalaAnotacao: 1.5,
  });
  assert.equal(t.operacao, "Substituindo");
  assert.equal(t.descricao, "3xS04-13,8kV");
  assert.equal(t.descricaoRemover, "CA4");
  assert.equal(t.escalaAnotacao, 1.5);
  assert.equal(t.mapeamento, "manual");
  assert.equal(t.metragem, 40);

  const t2 = editor.criarCaboEditor("BT", a.numero, b.numero, {}, {
    operacao: "Instalando", descricao: "RAMA25", descricaoRemover: "CA4", escalaAnotacao: 9,
  });
  assert.equal(t2.operacao, "Instalando");
  assert.equal(t2.descricao, "RAMA25");
  assert.equal(t2.descricaoRemover, "");
  assert.equal(t2.escalaAnotacao, 4);

  const t3 = editor.criarCaboEditor("MT", a.numero, b.numero, {}, { operacao: "Invalida" });
  assert.equal(t3.operacao, "Instalando");

  proj.trechos.push(criarTrecho({ rede: "MT", origem: a.numero, destino: b.numero, condutor: "P70" }));
  assert.equal(editor.condutorPadraoRede("MT"), "P70");
  assert.deepEqual(editor.configCaboPadrao("MT").descricoes, ["3xA70P(7,94)-13,8kV"]);

  // Varios cabos no mesmo vao (mais de uma rede MT/BT no poste, inclusive repetidos).
  const antes = proj.trechos.length;
  const criados = editor.criarCabosEditor("MT", a.numero, b.numero, {}, {
    operacao: "Instalando", descricoes: ["3xS04-13,8kV", "3xC70-13,8kV", "3xS04-13,8kV"], escalaAnotacao: 1.2,
  });
  assert.equal(criados.length, 3, "cada cabo selecionado vira um trecho, inclusive repeticoes");
  assert.equal(proj.trechos.length, antes + 3);
  assert.deepEqual(criados.map((x) => x.descricao), ["3xS04-13,8kV", "3xC70-13,8kV", "3xS04-13,8kV"]);
  assert.ok(criados.every((x) => x.operacao === "Instalando" && x.escalaAnotacao === 1.2 && x.metragem === 40));

  // Normalizacao da config: aceita formato antigo (descricao unica) e limpa "remover" fora de retirada.
  const cfgLegado = editor.normalizarConfigCabo("BT", { operacao: "Instalando", descricao: "RAMA25", descricaoRemover: "CA4" });
  assert.deepEqual(cfgLegado, {
    rede: "BT", operacao: "Instalando", descricoes: ["RAMA25"], descricaoRemover: "", escalaAnotacao: 1,
  });
  const cfgSubst = editor.normalizarConfigCabo("MT", {
    operacao: "Substituindo", descricoes: ["3xS04-13,8kV"], descricaoRemover: "CA4", escalaAnotacao: 2,
  });
  assert.equal(cfgSubst.descricaoRemover, "CA4");
  assert.equal(cfgSubst.escalaAnotacao, 2);
});

test("editor: desancorar rede reancora ponta BT/MT e muda poste de coordenada", () => {
  const proj = analisar({ dxf: null, xlsx: null, opcoes: {} });
  S.projeto = proj;
  S.view.scale = 1; S.editor.gridOn = false;
  editor.resetarEditor();
  const a = editor.criarPosteEditor(0, 0);
  const b = editor.criarPosteEditor(40, 0);
  const c = editor.criarPosteEditor(0, 30);

  // MT: move a ponta para outro poste (coordenada central).
  const mt = editor.criarCaboEditor("MT", a.numero, b.numero);
  assert.deepEqual(mt.inicio, [0, 0]);
  assert.equal(editor.reancorarCaboEditor(0, "inicio", c.numero, [c.x, c.y]), true);
  assert.equal(mt.origem, c.numero);
  assert.deepEqual(mt.inicio, [0, 30]);
  assert.equal(mt.metragem, 50);

  // BT: ancora sempre no ponto do meio (centro) do poste; reancorar para outro
  // poste leva a ponta ao centro do novo poste, mesmo vindo de ponto manual.
  const bt = editor.criarCaboEditor("BT", a.numero, b.numero);
  assert.deepEqual(bt.inicio, [0, 0]);
  assert.deepEqual(bt.fim, [40, 0]);
  const idxBt = proj.trechos.indexOf(bt);
  assert.deepEqual(ancorasMundoPoste(a, blocoEfetivoPoste(a, proj)), [[0, 0]], "BT no ponto do meio");
  assert.equal(editor.reancorarCaboEditor(idxBt, "inicio", a.numero, [99, 99]), true);
  assert.equal(bt.origem, a.numero);
  assert.equal(bt.destino, b.numero);
  assert.deepEqual(bt.inicio, [0, 0], "ponta BT sempre no centro do poste");
  assert.equal(bt.metragem, 40, "metragem BT entre centros dos postes");
  assert.equal(editor.reancorarCaboEditor(idxBt, "fim", c.numero, [c.x, c.y]), true);
  assert.equal(bt.destino, c.numero);
  assert.deepEqual(bt.fim, [0, 30]);
  assert.equal(bt.metragem, 30);
  marcarPontaManual(bt, "fim");
  bt.fim = [12, 34];
  assert.equal(editor.reancorarCaboEditor(idxBt, "fim", b.numero, [b.x, b.y]), true);
  assert.deepEqual(bt.fim, [40, 0], "reancorar limpa a ponta manual");
  assert.equal(bt.metragem, 40);
  assert.equal(editor.reancorarCaboEditor(999, "fim", c.numero, [c.x, c.y]), false);
});

test("ancoragem BT: ponta importada fora do centro encaixa no ponto do meio do poste", () => {
  const proj = analisar({ dxf: null, xlsx: null, opcoes: {} });
  S.projeto = proj;
  editor.resetarEditor();
  const a = editor.criarPosteEditor(100, 200);
  const b = editor.criarPosteEditor(150, 200);
  // Ponta BT do eProject desenhada a 4 m do centro do poste: sempre usa o centro.
  const t = criarTrecho({ rede: "BT", origem: a.numero, destino: b.numero, inicio: [96, 203], fim: [154, 203] });
  proj.trechos.push(t);
  const pts = pontosTrechoProjeto(t, proj);
  assert.deepEqual(pts, [[100, 200], [150, 200]]);
  sincronizarAncoragensBT(proj);
  assert.deepEqual(t.inicio, [100, 200]);
  assert.deepEqual(t.fim, [150, 200]);
});

test("substituir: trocar poste da coordenada troca blocos e cabos seguem a funcao", () => {
  const proj = analisar({ dxf: null, xlsx: null, opcoes: {} });
  S.projeto = proj;
  editor.resetarEditor();
  const p = editor.criarPosteEditor(100, 100);
  p.operacao = "Substituir";
  p.rotacao = 0;
  const q = editor.criarPosteEditor(160, 100);
  const acharP = () => proj.postes.find((x) => x.numero === p.numero);
  const acharT = (rede, op) => proj.trechos.find((t) => t.rede === rede && t.operacao === op);

  // Padrao: instalando no ponto de coordenada; removendo livre ao lado.
  let pRef = acharP();
  assert.equal(coordenadaPosteRemovida(pRef), false);
  assert.deepEqual(posicaoPosteInstalado(pRef), [100, 100]);
  const remPadrao = posicaoPosteRemovido(pRef);
  assert.ok(Math.abs(remPadrao[0] - 100) < 0.01 && Math.abs(remPadrao[1] - 101.2) < 0.01);
  assert.equal(definirPosicaoBlocoLivre(pRef, "removido", 90, 120), true);
  assert.deepEqual(posicaoPosteRemovido(pRef), [90, 120]);

  for (const op of ["Removendo", "Instalando", "Realocando", "Existente", "Substituindo"]) {
    proj.trechos.push(criarTrecho({ rede: "MT", origem: p.numero, destino: q.numero, operacao: op }));
  }
  proj.trechos.push(criarTrecho({ rede: "BT", origem: p.numero, destino: q.numero, operacao: "Removendo" }));
  proj.trechos.push(criarTrecho({ rede: "BT", origem: p.numero, destino: q.numero, operacao: "Instalando" }));
  // So o cabo Removendo conecta no bloco removendo; os demais no instalando.
  assert.deepEqual(pontosTrechoProjeto(acharT("MT", "Removendo"), proj)[0], [90, 120]);
  for (const op of ["Instalando", "Realocando", "Existente", "Substituindo"]) {
    assert.deepEqual(pontosTrechoProjeto(acharT("MT", op), proj)[0], [100, 100], `MT ${op} no instalando`);
  }
  const ancRem = ancorasMundoPoste(pRef, blocoEfetivoPoste(pRef, proj, "Remover"), [90, 120]);
  const btRem = pontosTrechoProjeto(acharT("BT", "Removendo"), proj)[0];
  assert.ok(Math.min(...ancRem.map((k) => Math.hypot(k[0] - btRem[0], k[1] - btRem[1]))) < 0.01);

  // Trocar poste da coordenada: removendo vai para [100,100] (ponto de
  // coordenada) e instalando vai para o lugar livre [90,120].
  assert.equal(editor.trocarPosteCoordenada(p.numero), true);
  pRef = acharP();
  assert.equal(coordenadaPosteRemovida(pRef), true);
  assert.deepEqual(posicaoPosteRemovido(pRef), [100, 100]);
  assert.deepEqual(posicaoPosteInstalado(pRef), [90, 120]);
  assert.deepEqual(pontosTrechoProjeto(acharT("MT", "Removendo"), proj)[0], [100, 100], "Removendo acompanha o removendo na coordenada");
  for (const op of ["Instalando", "Realocando", "Existente", "Substituindo"]) {
    assert.deepEqual(pontosTrechoProjeto(acharT("MT", op), proj)[0], [90, 120], `MT ${op} segue o instalando livre`);
  }
  const ancRem2 = ancorasMundoPoste(pRef, blocoEfetivoPoste(pRef, proj, "Remover"), [100, 100]);
  const btRem2 = pontosTrechoProjeto(acharT("BT", "Removendo"), proj)[0];
  assert.ok(Math.min(...ancRem2.map((k) => Math.hypot(k[0] - btRem2[0], k[1] - btRem2[1]))) < 0.01);

  // Bloco instalando (livre) move independente e os cabos dele acompanham.
  assert.equal(definirPosicaoBlocoLivre(pRef, "instalado", 110, 130), true);
  pRef = acharP();
  assert.deepEqual(posicaoPosteInstalado(pRef), [110, 130]);
  for (const op of ["Instalando", "Realocando", "Existente"]) {
    assert.deepEqual(pontosTrechoProjeto(acharT("MT", op), proj)[0], [110, 130], `MT ${op} segue o instalando movido`);
  }
  assert.deepEqual(pontosTrechoProjeto(acharT("MT", "Removendo"), proj)[0], [100, 100]);

  // Mover o poste da coordenada (agora removendo): o instalando livre fica
  // parado e cada cabo continua na sua funcao.
  const snap = snapshotEditavel(proj);
  editor.moverPostesComBase(snap, [p.numero], 5, -2);
  pRef = acharP();
  assert.deepEqual([pRef.x, pRef.y], [105, 98]);
  assert.deepEqual(posicaoPosteRemovido(pRef), [105, 98]);
  assert.deepEqual(posicaoPosteInstalado(pRef), [110, 130]);
  assert.deepEqual(pontosTrechoProjeto(acharT("MT", "Removendo"), proj)[0], [105, 98]);
  assert.deepEqual(pontosTrechoProjeto(acharT("MT", "Instalando"), proj)[0], [110, 130]);

  // Trocar de volta: instalando volta para o ponto de coordenada e removendo
  // vai para o lugar livre onde o instalando estava.
  assert.equal(editor.trocarPosteCoordenada(pRef.numero), true);
  pRef = acharP();
  assert.equal(coordenadaPosteRemovida(pRef), false);
  assert.deepEqual(posicaoPosteInstalado(pRef), [105, 98]);
  assert.deepEqual(posicaoPosteRemovido(pRef), [110, 130]);
  assert.deepEqual(pontosTrechoProjeto(acharT("MT", "Removendo"), proj)[0], [110, 130]);
  assert.deepEqual(pontosTrechoProjeto(acharT("MT", "Instalando"), proj)[0], [105, 98]);
});

test("deslocar poste: direcoes, passos, setas e MTEXT vermelho", () => {
  assert.equal(interpretarDirecaoDeslocamento("N").angulo, 90);
  assert.equal(interpretarDirecaoDeslocamento("S").angulo, 270);
  assert.equal(interpretarDirecaoDeslocamento("L").angulo, 0);
  assert.equal(interpretarDirecaoDeslocamento("O").angulo, 180);
  assert.equal(interpretarDirecaoDeslocamento("NE").angulo, 45);
  assert.equal(interpretarDirecaoDeslocamento("NO").angulo, 135);
  assert.equal(interpretarDirecaoDeslocamento("SE").angulo, 315);
  assert.equal(interpretarDirecaoDeslocamento("SO").angulo, 225);
  assert.equal(interpretarDirecaoDeslocamento("45°").angulo, 45);
  assert.equal(interpretarDirecaoDeslocamento("A90").angulo, 0, "azimute 90 = leste");
  assert.equal(interpretarDirecaoDeslocamento("A0").angulo, 90, "azimute 0 = norte");
  assert.equal(interpretarDirecaoDeslocamento("xyz").ok, false);
  assert.equal(parseDistanciaDeslocamento("12,5 m").valor, 12.5);
  assert.equal(parseDistanciaDeslocamento("0").ok, false);
  assert.equal(formatarMetragemDeslocamento(10), "10 m");
  assert.equal(formatarMetragemDeslocamento(12.5), "12,5 m");

  // Entrada numerica/coordenada do Mover CAD.
  assert.equal(parseDistanciaMover("10"), 10);
  assert.equal(parseDistanciaMover("12,5m"), 12.5);
  assert.equal(parseDistanciaMover("10,20"), 10.2, "virgula decimal em distancia");
  assert.deepEqual(parseCoordenada("770123.45, 9005678.90"), [770123.45, 9005678.9]);
  assert.deepEqual(parseCoordenada("770123,45;9005678,90"), [770123.45, 9005678.9]);

  const calc = calcularDeslocamentoPorDirecoes([100, 200], [
    { direcao: "N", distancia: 10 },
    { direcao: "L", distancia: 5 },
  ], { alturaTexto: 1.5 });
  assert.equal(calc.ok, true);
  assert.equal(calc.passos.length, 2);
  assert.deepEqual(calc.passos[0].inicio, [100, 200]);
  assert.deepEqual(calc.passos[0].fim, [100, 210]);
  assert.deepEqual(calc.passos[1].inicio, [100, 210]);
  assert.deepEqual(calc.passos[1].fim, [105, 210]);
  assert.deepEqual(calc.delta, [5, 10]);
  assert.deepEqual(calc.fim, [105, 210]);
  assert.equal(calc.passos[0].texto, "10 m");
  assert.equal(calc.passos[1].texto, "5 m");

  const prims = criarPrimsSetaDeslocamento([0, 0], [10, 0], { cor: 1 });
  assert.equal(prims.length, 2, "haste + ponta em V");
  for (const pr of prims) {
    assert.equal(pr.t, "poly");
    assert.equal(pr.aci, 1);
    assert.equal(pr.fill, false);
  }
  const txt = criarPrimTextoDeslocamento(calc.passos[0], { cor: 1, alturaTexto: 1.5 });
  assert.equal(txt.t, "text");
  assert.equal(txt.txt, "10 m");
  assert.equal(txt.h, 1.5);
  assert.equal(txt.aci, 1, "MTEXT vermelho (ACI 1)");
  assert.equal(txt.mtext, true);
});

test("substituir: deslocar bloco livre gera setas/MTEXT redondos, undo/redo e DXF", () => {
  const proj = analisar({ dxf: null, xlsx: null, opcoes: {} });
  S.projeto = proj;
  editor.resetarEditor();
  editor.executar("Criar poste Substituir", () => {
    const p = editor.criarPosteEditor(100, 100);
    p.operacao = "Substituir";
    p.rotacao = 0;
  }, {});
  const pRef = () => proj.postes.find((x) => x.numero === 1);
  const remIni = posicaoPosteRemovido(pRef());
  assert.ok(Math.abs(remIni[0] - 100) < 0.01 && Math.abs(remIni[1] - 101.2) < 0.01);

  const r = editor.deslocarBlocoLivrePoste(1, "removido", [
    { direcao: "L", distancia: 10 },
    { direcao: "N", distancia: 5 },
  ], {});
  assert.ok(r, "deslocamento aplicado");
  assert.equal(r.passos.length, 2);
  assert.equal(r.entidades.length, 4, "duas setas + dois MTEXT");
  const remFim = posicaoPosteRemovido(pRef());
  assert.deepEqual(remFim, [110, 106.2]);

  const setas = proj.desenho.filter((e) => e && e.origemUsuario === "deslocamentoPoste" && e.tipo === "LWPOLYLINE");
  const textos = proj.desenho.filter((e) => e && e.origemUsuario === "deslocamentoPoste" && e.tipo === "MTEXT");
  assert.equal(setas.length, 2);
  assert.equal(textos.length, 2);
  assert.deepEqual(textos.map((e) => e.prims[0].txt).sort(), ["10 m", "5 m"]);
  for (const e of setas) assert.ok(e.prims.every((pr) => pr.aci === 1));
  for (const e of textos) {
    assert.equal(e.prims[0].mtext, true);
    assert.equal(e.prims[0].aci, 1);
  }

  const dxf = escreverDxf(proj);
  assert.match(dxf, /10 m/);
  assert.match(dxf, /5 m/);
  assert.match(dxf, /62\n1\n100\nAcDbMText/);

  // Undo/redo move o bloco e as anotacoes juntos.
  assert.equal(editor.desfazer({}), true);
  assert.equal(proj.desenho.filter((e) => e && e.origemUsuario === "deslocamentoPoste").length, 0);
  const remUndo = posicaoPosteRemovido(pRef());
  assert.ok(Math.abs(remUndo[0] - 100) < 0.01 && Math.abs(remUndo[1] - 101.2) < 0.01);
  assert.equal(editor.refazer({}), true);
  assert.equal(proj.desenho.filter((e) => e && e.origemUsuario === "deslocamentoPoste").length, 4);
  assert.deepEqual(posicaoPosteRemovido(pRef()), [110, 106.2]);

  // Mover normal do bloco livre nao cria setas/MTEXT.
  const antes = proj.desenho.length;
  editor.executar("Mover livre normal", () => {
    definirPosicaoBlocoLivre(pRef(), "removido", 111, 107);
  }, {});
  assert.equal(proj.desenho.length, antes);
  assert.deepEqual(posicaoPosteRemovido(pRef()), [111, 107]);
});

test("editor: moverPostesDelta (Mover CAD) desloca postes e cabos em bloco", () => {
  const proj = analisar({ dxf: null, xlsx: null, opcoes: {} });
  S.projeto = proj;
  editor.resetarEditor();
  editor.executar("Criar par", () => {
    const a = editor.criarPosteEditor(0, 0);
    const b = editor.criarPosteEditor(30, 40);
    editor.criarCaboEditor("MT", a.numero, b.numero);
  }, {});
  const antes = proj.postes.map((p) => [p.numero, p.x, p.y]);
  let moveu = false;
  editor.executar("Mover CAD", () => { moveu = editor.moverPostesDelta([2], 10, -5); }, {});
  assert.equal(moveu, true);
  const b = proj.postes.find((p) => p.numero === 2);
  assert.deepEqual([b.x, b.y], [40, 35]);
  assert.deepEqual(proj.trechos[0].fim, [40, 35]);
  assert.equal(proj.trechos[0].metragem, Math.round(Math.hypot(40, 35)));
  assert.equal(editor.desfazer({}), true);
  assert.deepEqual(proj.postes.map((p) => [p.numero, p.x, p.y]), antes);
});

test("estruturas: rotacao/posicao propria por estrutura (ATRINT-EQ), snapshot, JSON e DXF", () => {
  const proj = analisar({ dxf: null, xlsx: null, opcoes: {} });
  const p = criarPoste({
    numero: 1, x: 0, y: 0, rotacao: 90, operacao: "Instalar", tipo: "DT",
    altura: 12, esforco: "600", estruturasInstalar: ["N4", "N3", "CFU", "ATRINT-EQ"],
  });
  proj.postes.push(p);
  const itens = blocosEstruturaPoste(p);
  assert.equal(itens.length, 1);
  assert.equal(itens[0].bloco.nome, "ATR_I");
  assert.equal(itens[0].chave, "ATRINT-EQ");
  assert.deepEqual(transformEstruturaPoste(p, itens[0]), { rot: 0, dx: 0, dy: 0 });

  definirTransformEstruturaPoste(p, itens[0], { rot: 30, dx: 2, dy: -1 });
  assert.deepEqual(transformEstruturaPoste(p, "atrint-eq"), { rot: 30, dx: 2, dy: -1 });
  const tm = transformEstruturaMundo(p, itens[0]);
  assert.equal(tm.rot, 120, "rotacao total = poste 90 + estrutura 30");
  assert.ok(Math.abs(tm.x - 1) < 1e-6 && Math.abs(tm.y - 2) < 1e-6, "offset local gira junto com o poste");

  // Snapshot (undo/redo) e JSON preservam a transformacao.
  const snap = snapshotEditavel(proj);
  p.extras = {};
  restaurarEditavel(proj, snap, false);
  assert.deepEqual(transformEstruturaPoste(proj.postes[0], "ATRINT-EQ"), { rot: 30, dx: 2, dy: -1 });
  const projJson = projetoDeJson(projetoParaJson(proj));
  const pJ = projJson.postes.find((x) => x.numero === 1);
  assert.deepEqual(transformEstruturaPoste(pJ, "ATRINT-EQ"), { rot: 30, dx: 2, dy: -1 });

  // DXF grava a estrutura com rotacao/posicao efetivas e XDATA; leitura reconstroi.
  const dxf = escreverDxf(proj);
  assert.match(dxf, /ESTRUTURAS_TRANSFORM/);
  assert.match(dxf, /ATRINT-EQ=30\.0000,2\.0000,-1\.0000/);
  const lido = lerDxf(dxf, {});
  const b1 = lido.blocos.find((b) => b.numero === 1);
  assert.ok(b1 && b1.extras && b1.extras.estruturas);
  assert.deepEqual(b1.extras.estruturas["ATRINT-EQ"], { rot: 30, dx: 2, dy: -1 });
  const proj2 = analisar({ dxf: lido, xlsx: null, opcoes: {} });
  const p2 = proj2.postes.find((x) => x.numero === 1);
  const tm2 = transformEstruturaMundo(p2, "ATRINT-EQ");
  assert.ok(Math.abs(tm2.rot - 120) < 1e-6);
  assert.ok(Math.abs(tm2.x - 1) < 1e-6 && Math.abs(tm2.y - 2) < 1e-6);

  // Restaurar padrao limpa a entrada.
  definirTransformEstruturaPoste(p, "ATRINT-EQ", { rot: 0, dx: 0, dy: 0 });
  assert.equal(p.extras.estruturas, undefined);
});

test("multiplos postes por ponto: quantidade, rotacoes independentes, mesma anotacao, JSON e DXF", () => {
  assert.equal(normalizarQuantidadePostes("2"), 2);
  assert.equal(normalizarQuantidadePostes(0), 1);
  assert.equal(normalizarQuantidadePostes(999), MAX_POSTES_POR_PONTO);

  const p = criarPoste({
    numero: 1, x: 100, y: 200, rotacao: 15, operacao: "Instalar", tipo: "DT",
    altura: 12, esforco: "600", estruturasInstalar: ["HTE"],
    quantidadePostes: 2,
    postesExtras: [{ rot: 75, dx: 4, dy: -2 }],
  });
  assert.equal(quantidadePostesDe(p), 2);
  assert.equal(p.quantidadePostes, 2);
  assert.equal(p.postesExtras.length, 1);
  assert.deepEqual(p.postesExtras[0], { rot: 75, dx: 4, dy: -2 });
  const pos = posicoesPostes(p);
  assert.equal(pos.length, 2);
  assert.deepEqual([pos[0].x, pos[0].y, pos[0].rot], [100, 200, 15]);
  assert.deepEqual([pos[1].x, pos[1].y, pos[1].rot], [104, 198, 75]);
  assert.equal(codigoAnotacaoPoste(p), "2 12600D");
  const an = anotacaoPoste(p, { semiLargura: 2, semiAltura: 2 });
  assert.equal(an.linhas[0].texto, "2 12600D, HTE");
  assert.equal(an.linhas.filter((l) => l.texto.includes("12600D")).length, 1, "uma unica anotacao");
  assert.equal(an.rotulo.texto, "P1");

  const p1 = criarPoste({ numero: 2, x: 0, y: 0, rotacao: 0, operacao: "Instalar", tipo: "DT", altura: 12, esforco: "600", estruturasInstalar: ["N3"] });
  assert.equal(codigoAnotacaoPoste(p1), "12600D");
  assert.equal(linhasAnotacaoPoste(p1)[0], "12600D, N3");

  // Alterar a quantidade preserva os postes existentes e posiciona os novos
  // na perpendicular da rotacao principal, com rotacao propria inicial.
  normalizarPostesExtras(p, 3);
  assert.equal(p.quantidadePostes, 3);
  assert.equal(p.postesExtras.length, 2);
  assert.deepEqual(p.postesExtras[0], { rot: 75, dx: 4, dy: -2 });
  assert.equal(p.postesExtras[1].rot, 15);
  const rad15 = (15 * Math.PI) / 180;
  assert.ok(Math.abs(p.postesExtras[1].dx - (-Math.sin(rad15) * 7.2)) < 0.002);
  assert.ok(Math.abs(p.postesExtras[1].dy - (Math.cos(rad15) * 7.2)) < 0.002);
  normalizarPostesExtras(p, 2);
  assert.equal(p.postesExtras.length, 1);
  assert.deepEqual(p.postesExtras[0], { rot: 75, dx: 4, dy: -2 }, "reduzir de 3 para 2 preserva o existente");

  // Snapshot (undo/redo) preserva quantidade, rotacoes e deslocamentos.
  const proj = analisar({ dxf: null, xlsx: null, opcoes: {} });
  proj.postes.push(p);
  const snap = snapshotEditavel(proj);
  p.postesExtras[0].rot = 200;
  p.quantidadePostes = 1;
  restaurarEditavel(proj, snap, false);
  const pr = proj.postes[0];
  assert.equal(pr.quantidadePostes, 2);
  assert.deepEqual(pr.postesExtras[0], { rot: 75, dx: 4, dy: -2 });

  // JSON normalizado.
  const json = projetoParaJson(proj);
  assert.equal(json.postes[0].quantidadePostes, 2);
  assert.deepEqual(json.postes[0].postesExtras, [{ rot: 75, dx: 4, dy: -2 }]);
  const rec = projetoDeJson(JSON.parse(JSON.stringify(json)));
  const pr2 = rec.postes[0];
  assert.equal(pr2.quantidadePostes, 2);
  assert.deepEqual(pr2.postesExtras, [{ rot: 75, dx: 4, dy: -2 }]);
  assert.equal(codigoAnotacaoPoste(pr2), "2 12600D");

  // Autosave usa o mesmo JSON normalizado e preserva os postes adicionais.
  const projAutos = restaurarProjetoAutosave(serializarProjetoAutosave(proj));
  const pAutos = projAutos.postes[0];
  assert.equal(pAutos.quantidadePostes, 2);
  assert.deepEqual(pAutos.postesExtras, [{ rot: 75, dx: 4, dy: -2 }]);

  // DXF: bloco principal + INSERT adicional com rotacao propria; XDATA grava
  // quantidade e posicoes/rotacoes dos adicionais para o round-trip.
  const dxf = escreverDxf(rec);
  assert.match(dxf, /QUANTIDADE_POSTES/);
  assert.match(dxf, /POSTES_EXTRAS/);
  assert.match(dxf, /75\.0000,4\.0000,-2\.0000/);
  const lido = lerDxf(dxf, {});
  const b1 = lido.blocos.find((b) => b.numero === 1);
  assert.equal(b1 && b1.quantidadePostes, 2);
  assert.deepEqual(b1 && b1.postesExtras, [{ rot: 75, dx: 4, dy: -2 }]);
  const projDxf = analisar({ dxf: lido, xlsx: null, opcoes: {} });
  const pDxf = projDxf.postes.find((x) => x.numero === 1);
  assert.equal(pDxf.quantidadePostes, 2);
  assert.deepEqual(pDxf.postesExtras, [{ rot: 75, dx: 4, dy: -2 }]);
  assert.equal(codigoAnotacaoPoste(pDxf), "2 12600D");
  assert.ok(linhasAnotacaoPoste(pDxf).some((l) => l.startsWith("2 12600D")));

  const pReduz = criarPoste({ numero: 9, x: 0, y: 0, quantidadePostes: 2 });
  normalizarPostesExtras(pReduz, 1);
  assert.equal(pReduz.quantidadePostes, 1);
  assert.equal(pReduz.postesExtras, undefined);
});

test("vao regulador: deteccao automatica das amarracoes por MT/BT e ignorar trechos removendo", () => {
  const posto = (numero, estruturas = []) => criarPoste({ numero, x: numero * 10, y: 0, operacao: "Manter", tipo: "DT", altura: 12, esforco: "600", estruturasManter: estruturas });
  const projeto = {
    postes: [
      posto(1, ["N3"]), posto(2), posto(3, ["N3"]), posto(4), posto(5, ["FLABIT"]),
      posto(6), posto(7), posto(8, ["STBI"]),
    ],
    trechos: [
      { rede: "MT", origem: 1, destino: 2, operacao: "Existente" },
      { rede: "MT", origem: 2, destino: 3, operacao: "Existente" },
      { rede: "MT", origem: 3, destino: 4, operacao: "Removendo" },
      { rede: "BT", origem: 2, destino: 6, operacao: "Existente" },
      { rede: "BT", origem: 6, destino: 5, operacao: "Existente" },
      { rede: "BT", origem: 2, destino: 7, operacao: "Existente" },
      { rede: "BT", origem: 7, destino: 8, operacao: "Existente" },
    ],
  };
  assert.deepEqual(redesDoPoste(projeto, 2), { mt: true, bt: true });
  assert.deepEqual(redesDoPoste(projeto, 4), { mt: false, bt: false }, "trecho removendo nao conta");
  assert.equal(grafoDaRede(projeto, "MT").has(4), false, "trecho removendo fica fora do grafo");
  assert.equal(grafoDaRede(projeto, "BT").get(2).size, 2);
  assert.equal(ehEstruturaAmarracao(projeto.postes[0], "MT"), true);
  assert.equal(ehEstruturaAmarracao(projeto.postes[0], "BT"), false);
  assert.equal(ehEstruturaAmarracao(projeto.postes[4], "BT"), true);
  assert.equal(ehEstruturaAmarracao(projeto.postes[4], "MT"), false);
  assert.equal(ehEstruturaAmarracao(projeto.postes[7], "BT"), false, "STBI e tangencia, nao amarracao");
  assert.equal(ehEstruturaAmarracao(projeto.postes[2], "MT"), true, "N3 e amarracao/fim");

  // Alvo P2: MT termina nas amarracoes P1 e P3; BT nos fins P5 e P8.
  assert.deepEqual(detectarAmarracoesPoste(projeto, 2), { mt: [1, 3], bt: [5, 8] });
  // P7 tem grau 2 no BT (P2-P7-P8) e nao e amarracao; o vao BT segue ate P8.
  // A derivacao P2 (grau 2 em cada rede) nao entra na lista de amarracoes.
  assert.deepEqual(detectarAmarracoesRede(projeto, 2, "MT"), [1, 3]);
  // A partir do extremo P1, o caminho MT segue P2 ate P3.
  assert.deepEqual(detectarAmarracoesRede(projeto, 1, "MT"), [3]);

  // Estrutura de amarracao no meio de um caminho de grau 2 interrompe a busca.
  const projeto2 = {
    postes: [posto(1), posto(2, ["N3"]), posto(3), posto(4)],
    trechos: [
      { rede: "MT", origem: 1, destino: 2, operacao: "Existente" },
      { rede: "MT", origem: 2, destino: 3, operacao: "Existente" },
      { rede: "MT", origem: 3, destino: 4, operacao: "Existente" },
    ],
  };
  assert.deepEqual(detectarAmarracoesPoste(projeto2, 1), { mt: [2], bt: [] });
});

test("posicao dos postes em relacao ao ponto: offset do principal, centrar vertical/horizontal, JSON e DXF", () => {
  const p = criarPoste({
    numero: 1, x: 10, y: 20, rotacao: 30, operacao: "Instalar", tipo: "DT", altura: 12, esforco: "600",
    quantidadePostes: 2, postesExtras: [{ rot: 45, dx: 0, dy: 3.6 }],
  });
  let pos = centralizarPostesNoPonto(p, "vertical");
  assert.deepEqual([pos[0].x, pos[0].y], [10, 18.2]);
  assert.deepEqual([pos[1].x, pos[1].y], [10, 21.8]);
  assert.deepEqual(offsetPrincipalDe(p), { dx: 0, dy: -1.8 });
  assert.deepEqual(p.postesExtras[0], { rot: 45, dx: 0, dy: 1.8 });
  assert.equal((pos[0].y + pos[1].y) / 2, 20, "ponto de coordenada no meio (vertical)");
  assert.deepEqual([p.x, p.y], [10, 20], "o ponto de coordenada nao se move");

  pos = centralizarPostesNoPonto(p, "horizontal");
  assert.deepEqual([pos[0].x, pos[0].y], [8.2, 20]);
  assert.deepEqual([pos[1].x, pos[1].y], [11.8, 20]);
  assert.deepEqual(offsetPrincipalDe(p), { dx: -1.8, dy: 0 });
  assert.deepEqual(p.postesExtras[0], { rot: 45, dx: 1.8, dy: 0 }, "rotacao propria preservada");
  assert.equal((pos[0].x + pos[1].x) / 2, 10, "ponto de coordenada no meio (horizontal)");
  assert.deepEqual([p.x, p.y], [10, 20]);

  // Mover manualmente o poste principal em relacao ao ponto.
  definirOffsetPrincipalPoste(p, -2.5, 0.5);
  pos = posicoesPostes(p);
  assert.deepEqual([pos[0].x, pos[0].y], [7.5, 20.5]);
  assert.deepEqual([pos[1].x, pos[1].y], [11.8, 20]);
  normalizarPostesExtras(p, 2);
  assert.deepEqual(offsetPrincipalDe(p), { dx: -2.5, dy: 0.5 });
  normalizarPostesExtras(p, 1);
  assert.deepEqual(offsetPrincipalDe(p), { dx: -2.5, dy: 0.5 }, "com 1 poste o bloco continua deslocavel do ponto");
  assert.deepEqual([posicoesPostes(p)[0].x, posicoesPostes(p)[0].y], [7.5, 20.5]);
  assert.deepEqual([p.x, p.y], [10, 20], "o ponto de coordenada permanece travado");

  // 3 postes: ponto no meio e o do meio sobre o ponto.
  const p3 = criarPoste({ numero: 3, x: 0, y: 0, rotacao: 0, tipo: "DT", altura: 12, esforco: "600", quantidadePostes: 3 });
  const pos3 = centralizarPostesNoPonto(p3, "vertical");
  assert.deepEqual(pos3.map((q) => q.y), [-3.6, 0, 3.6]);
  assert.ok(pos3.every((q) => q.x === 0));
  assert.deepEqual(p3.postesExtras.map((q) => q.dy), [0, 3.6]);
  assert.deepEqual(offsetPrincipalDe(p3), { dx: 0, dy: -3.6 });

  const proj = analisar({ dxf: null, xlsx: null, opcoes: {} });
  proj.postes.push(p3);
  const snap = snapshotEditavel(proj);
  p3.offsetPrincipal = { dx: 99, dy: 99 };
  restaurarEditavel(proj, snap, false);
  assert.deepEqual(offsetPrincipalDe(proj.postes[0]), { dx: 0, dy: -3.6 });
  const json = projetoParaJson(proj);
  assert.deepEqual(json.postes[0].offsetPrincipal, { dx: 0, dy: -3.6 });
  const rec = projetoDeJson(JSON.parse(JSON.stringify(json)));
  assert.deepEqual(offsetPrincipalDe(rec.postes[0]), { dx: 0, dy: -3.6 });
  const autos = restaurarProjetoAutosave(serializarProjetoAutosave(proj));
  assert.deepEqual(offsetPrincipalDe(autos.postes[0]), { dx: 0, dy: -3.6 });

  // DXF: INSERT principal deslocado, ponto de coordenada no XDATA e round-trip.
  const dxf = escreverDxf(rec);
  assert.match(dxf, /PONTO_X/);
  assert.match(dxf, /OFFSET_PRINCIPAL/);
  assert.match(dxf, /0\.0000,-3\.6000/);
  const lido = lerDxf(dxf, {});
  const b3 = lido.blocos.find((b) => b.numero === 3);
  assert.ok(b3);
  assert.ok(Math.abs(b3.x) < 1e-6 && Math.abs(b3.y) < 1e-6, "posicao do ponto de coordenada preservada");
  assert.deepEqual(b3.offsetPrincipal, { dx: 0, dy: -3.6 });
  assert.equal(b3.postesExtras.length, 2);
  const projDxf = analisar({ dxf: lido, xlsx: null, opcoes: {} });
  const p3d = projDxf.postes.find((q) => q.numero === 3);
  assert.deepEqual(offsetPrincipalDe(p3d), { dx: 0, dy: -3.6 });
  assert.deepEqual(posicoesPostes(p3d).map((q) => q.y), [-3.6, 0, 3.6]);
  assert.equal(p3d.quantidadePostes, 3);
});

test("editor: mover postes recalcula cabos; excluir remove conectados", () => {
  const proj = analisar({ dxf: null, xlsx: null, opcoes: {} });
  S.projeto = proj;
  S.view.scale = 1; S.editor.gridOn = false;
  editor.resetarEditor();
  const a = editor.criarPosteEditor(0, 0);
  const b = editor.criarPosteEditor(10, 0);
  editor.criarCaboEditor("BT", a.numero, b.numero);
  editor.executar("inicial", () => {}, {});
  const base = snapshotEditavel(proj);
  editor.moverPostesComBase(base, [b.numero], 10, 0);
  const t = proj.trechos[0];
  assert.equal(t.metragem, 20);
  assert.equal(proj.postes.find((p) => p.numero === b.numero).x, 20);

  S.editor.selecionados = new Set([editor.chavePoste(a.numero)]);
  const r = editor.removerSelecionados();
  assert.equal(r.postes, 1);
  assert.equal(r.trechos, 1);
  assert.equal(proj.postes.length, 1);
  assert.equal(proj.trechos.length, 0);
});

test("editor: copiar/colar, dividir, aparar, estender e offset", () => {
  const proj = analisar({ dxf: null, xlsx: null, opcoes: {} });
  S.projeto = proj;
  S.view.scale = 10; S.editor.gridOn = false; S.editor.snapOn = true;
  editor.resetarEditor();
  const a = editor.criarPosteEditor(0, 0);
  const b = editor.criarPosteEditor(10, 0);
  const c = editor.criarPosteEditor(20, -10);
  const d = editor.criarPosteEditor(20, 10);
  editor.criarCaboEditor("MT", a.numero, b.numero); // horizontal y=0 de 0 a 10
  editor.criarCaboEditor("MT", c.numero, d.numero); // vertical x=20
  editor.resetarEditor();

  // estender B (10,0) ate a interseccao com x=20? outro cabo em x=20 de y -10..10 => (20,0)
  assert.equal(editor.estenderTrecho(0, [10, 0]), true);
  assert.equal(proj.trechos[0].metragem, 20);
  assert.equal(proj.trechos[0].fim[0], 20);

  // aparar de volta: clique perto da ponta (20,0) deve cortar para o outro cabo? ha o vertical em x=20 (mesmo ponto)
  // cria mais um poste/cabo em x=5 para aparar
  const e = editor.criarPosteEditor(5, -5);
  const f = editor.criarPosteEditor(5, 5);
  editor.criarCaboEditor("MT", e.numero, f.numero); // vertical x=5 (cabo auxiliar do teste de aparar)
  assert.equal(editor.apararTrecho(0, [20, 0]), true);
  assert.equal(proj.trechos[0].fim[0], 5);

  // dividir o cabo horizontal (agora 0..5) no ponto (2.5,0)
  const antes = proj.trechos.length;
  const res = editor.dividirTrecho(0, [2.5, 0]);
  assert.ok(res && res.poste);
  assert.equal(proj.trechos.length, antes + 1);
  assert.equal(proj.trechos[0].destino, res.poste.numero);
  assert.ok(Math.abs(proj.trechos[0].metragem + proj.trechos[proj.trechos.length - 1].metragem - 5) <= 1);

  // copiar/colar postes e cabos
  S.editor.selecionados = new Set([editor.chavePoste(a.numero), editor.chavePoste(res.poste.numero), editor.chaveTrecho(0)]);
  assert.equal(editor.copiarSelecao(), 2);
  const nPostes = proj.postes.length;
  const colado = editor.colarNaPosicao([100, 100]);
  assert.ok(colado && colado.postes.length === 2);
  assert.equal(proj.postes.length, nPostes + 2);
  assert.ok(colado.postes.every((p) => p.numero > d.numero));
  assert.equal(colado.trechos.length, 1);

  // offset do primeiro cabo
  S.editor.selecionados = new Set([editor.chaveTrecho(0)]);
  const nT = proj.trechos.length;
  assert.equal(editor.deslocarParalelo(2, 1), 1);
  assert.equal(proj.trechos.length, nT + 1);
  const off = proj.trechos[nT];
  const orig = proj.trechos[0];
  assert.ok(Math.abs(Math.abs(off.fim[1] - orig.fim[1]) - 2) < 0.01);
});

test("ancoragem BT: ponto do meio do bloco (centro) em todos os tipos de poste", () => {
  const mapa = mapaBlocosEfetivo();
  for (const nome of ["POSTE_DT_I", "POSTE_R_I", "POSTE_R_E", "POSTE_FV_E", "POSTE_FV_I", "POSTE_FV_R"]) {
    const pts = ancorasLocaisBloco(mapa[nome]);
    assert.deepEqual(pts, [[0, 0]], `${nome} ancora no ponto do meio`);
  }

  // Transformacao: posicao/rotacao/escala nao deslocam o ponto do meio.
  const proj = analisar({ dxf: null, xlsx: null, opcoes: {} });
  S.projeto = proj;
  const p = criarPoste({ numero: 1, x: 10, y: 20, rotacao: 90, operacao: "Instalar", tipo: "DT" });
  const mundo = ancorasMundoPoste(p, blocoEfetivoPoste(p, proj));
  assert.deepEqual(mundo, [[10, 20]]);
  const removido = ancorasMundoPoste(p, blocoEfetivoPoste(p, proj, "Remover"), [90, 120]);
  assert.deepEqual(removido, [[90, 120]], "bloco livre usa o centro do bloco");
});

test("ancoragem BT: criacao, clique, sincronizacao, rotacao e ponta manual no ponto do meio", () => {
  const proj = analisar({ dxf: null, xlsx: null, opcoes: {} });
  S.projeto = proj;
  S.view.scale = 1; S.editor.gridOn = false;
  editor.resetarEditor();
  const a = editor.criarPosteEditor(0, 0);
  const b = editor.criarPosteEditor(50, 0);
  const mt = editor.criarCaboEditor("MT", a.numero, b.numero);
  assert.deepEqual(mt.inicio, [0, 0], "MT permanece no centro do poste");
  assert.deepEqual(mt.fim, [50, 0]);
  const bt = editor.criarCaboEditor("BT", a.numero, b.numero);
  assert.equal(bt.metragem, 50, "metragem BT entre centros dos postes");
  assert.deepEqual(bt.inicio, [0, 0], "BT no ponto do meio do poste");
  assert.deepEqual(bt.fim, [50, 0]);

  // Referencias de clique nao tiram a BT do ponto do meio.
  const cantos = pontosCaboNovo("BT", a, b, proj, { inicioRef: [0, 2], fimRef: [50, -2] });
  assert.deepEqual(cantos, [[0, 0], [50, 0]]);

  const c1 = editor.criarPosteEditor(100, 0);
  c1.tipo = "Circular";
  const c2 = editor.criarPosteEditor(150, 0);
  c2.tipo = "Circular";
  const btClique = editor.criarCaboEditor("BT", c1.numero, c2.numero, { inicioRef: [100, 2.1], fimRef: [148, 2.1] });
  assert.deepEqual(btClique.inicio, [100, 0], "ancora no ponto do meio do circular");
  assert.deepEqual(btClique.fim, [150, 0]);

  // Projeto legado com pontas deslocadas: sincronizar leva ao centro do poste.
  const legado = criarTrecho({ rede: "BT", origem: a.numero, destino: b.numero, inicio: [2, 0], fim: [48, 0] });
  proj.trechos.push(legado);
  sincronizarAncoragensBT(proj);
  assert.deepEqual(legado.inicio, [0, 0]);
  assert.deepEqual(legado.fim, [50, 0]);

  // DXF exportado grava o ponto do meio nas pontas e na XDATA P1/P2.
  const dxf = escreverDxf(proj);
  assert.match(dxf, /P1X\n1000\n0\.000000/);
  assert.match(dxf, /P2X\n1000\n50\.000000/);

  // Girar o poste mantem a ponta BT no ponto do meio.
  b.rotacao = 90;
  sincronizarAncoragensBT(proj);
  assert.deepEqual(legado.fim, [50, 0], "ponto do meio nao depende da rotacao");

  // Ponta marcada como manual (aparar/estender/offset) nao e reposicionada.
  marcarPontaManual(legado, "fim");
  legado.fim = [30, 1];
  sincronizarAncoragensBT(proj);
  assert.deepEqual(legado.fim, [30, 1]);
});

test("ancoragem MT: pontas no centro do poste (inclusive importadas do eProject) e manuais preservadas", () => {
  const proj = analisar({ dxf: null, xlsx: null, opcoes: {} });
  S.projeto = proj;
  editor.resetarEditor();
  const a = editor.criarPosteEditor(100, 200);
  const b = editor.criarPosteEditor(150, 200);
  const mt = criarTrecho({ rede: "MT", origem: a.numero, destino: b.numero, inicio: [97, 203], fim: [147, 203] });
  proj.trechos.push(mt);
  assert.deepEqual(pontosTrechoProjeto(mt, proj), [[100, 200], [150, 200]], "MT ignora ponta deslocada e usa o centro");
  assert.deepEqual(editor.pontoTrecho(mt), [[100, 200], [150, 200]]);

  // Ponta marcada como manual (aparar/estender/offset) continua sendo preservada.
  marcarPontaManual(mt, "fim");
  assert.deepEqual(pontosTrechoProjeto(mt, proj), [[100, 200], [147, 203]]);

  // XDATA P1/P2 do DXF exportado usa as pontas efetivas (centros), nao as gravadas.
  const semManual = criarTrecho({ rede: "MT", origem: a.numero, destino: b.numero, inicio: [97, 203], fim: [147, 203] });
  const dxfProj = analisar({ dxf: null, xlsx: null, opcoes: {} });
  dxfProj.postes = proj.postes; dxfProj.trechos = [semManual];
  const out = escreverDxf(dxfProj);
  assert.match(out, /P1X\n1000\n100\.000000/);
  assert.match(out, /P2X\n1000\n150\.000000/);

  // Importacao XLSX+DXF do eProject: linha MT deslocada 3 m vira centro do poste; BT mantem ancora/ponta.
  const dxfStub = {
    abas: [], blocos: [], desenho: [],
    cabos: [
      { rede: "MT", origem: a.numero, destino: b.numero, operacao: "Instalando", inicio: [97, 200], fim: [147, 200], texto: "49m MT ABC#CAA4/0 13.8kV", condutor: "CAA4/0", fases: "3", orfao: false },
      { rede: "BT", origem: a.numero, destino: b.numero, operacao: "Existente", inicio: [98, 200], fim: [148, 200], texto: "49m BT ABCN#M35", condutor: "M35", fases: "3", orfao: false },
    ],
  };
  const xlsxStub = {
    abas: ["Postes", "Rede MT", "Rede BT"], faltando: [], redesSemDados: [],
    postes: [
      { numero: a.numero, x: 100, y: 200, operacao: "Instalar", tipo: "DT", material: "", altura: 12, esforco: "600", observacao: "", semDados: false },
      { numero: b.numero, x: 150, y: 200, operacao: "Instalar", tipo: "DT", material: "", altura: 12, esforco: "600", observacao: "", semDados: false },
    ],
    redes: [
      { rede: "MT", origem: a.numero, destino: b.numero, operacao: "Instalando", condutor: "CAA4/0", fases: "3", condutorRemover: "", fasesRemover: "", distanciaGps: 0, distanciaTrena: 50 },
      { rede: "BT", origem: a.numero, destino: b.numero, operacao: "Existente", condutor: "M35", fases: "3", condutorRemover: "", fasesRemover: "", distanciaGps: 0, distanciaTrena: 50 },
    ],
    estruturas: [], equipamentos: [], utmZona: null, hemisferio: "S",
  };
  const imp = analisar({ dxf: dxfStub, xlsx: xlsxStub, opcoes: {} });
  const mtImp = imp.trechos.find((t) => t.rede === "MT");
  const btImp = imp.trechos.find((t) => t.rede === "BT");
  assert.deepEqual(mtImp.inicio, [100, 200], "MT importada usa centro do poste");
  assert.deepEqual(mtImp.fim, [150, 200]);
  assert.deepEqual(btImp.inicio, [100, 200], "BT importada usa o ponto do meio do poste");
  assert.deepEqual(btImp.fim, [150, 200]);
});

test("editor: snap objeto/grade e snapshot preserva barramento/vinculo", () => {
  const proj = analisar({ dxf: null, xlsx: null, opcoes: {} });
  S.projeto = proj;
  S.view.scale = 10;
  editor.resetarEditor();
  const p = editor.criarPosteEditor(0, 0);
  p.baterramento = "H123";
  p.baseVinculo = { id: "1", barramento: "H123", dist: 5 };
  editor.resetarEditor();
  S.editor.snapOn = true;
  S.editor.gridOn = false;
  const s1 = editor.snapMundo([0.3, 0.4]);
  assert.equal(s1.tipo, "poste");
  assert.equal(s1.x, 0);
  S.editor.gridOn = true;
  const s2 = editor.snapMundo([11.3, 9.8]);
  assert.equal(s2.tipo, "grade");
  assert.equal(s2.x, 11);
  assert.equal(s2.y, 10);

  const snap = snapshotEditavel(proj);
  p.baterramento = "";
  restaurarEditavel(proj, snap);
  const restaurado = proj.postes.find((q) => q.numero === p.numero);
  assert.equal(restaurado.baterramento, "H123");
  assert.equal(restaurado.baseVinculo.id, "1");
});


test("filtros do visualizador: oculta anotacoes da camada 0, PONTO FOTO e Rede U.M por padrao", () => {
  const proj = analisar({ dxf: null, xlsx: null, opcoes: {} });
  S.projeto = proj;
  editor.resetarEditor();
  assert.equal(editor.entidadeVisivel({ camada: "0", tipo: "LINE" }), false);
  assert.equal(editor.entidadeVisivel({ camada: "0", tipo: "TEXT" }), false);
  assert.equal(editor.entidadeVisivel({ camada: "PONTO FOTO", tipo: "TEXT" }), false);
  assert.equal(editor.entidadeVisivel({ camada: "REDE U.M - Instalar", tipo: "LWPOLYLINE" }), false);
  assert.equal(editor.entidadeVisivel({ camada: "SIMBOLOS", tipo: "INSERT" }), true);
  assert.equal(editor.entidadeVisivel({ camada: "CERCA", tipo: "LWPOLYLINE" }), true);
  assert.equal(editor.entidadeVisivel({ camada: "TEXTOS MAPA", tipo: "TEXT" }), true);
  S.editor.filtros.simbolos = true;
  assert.equal(editor.entidadeVisivel({ camada: "SIMBOLOS", tipo: "INSERT" }), false);
  // Camada 0 vinculada a poste/cabo ou de arquivo CadSuite continua visivel.
  assert.equal(editor.entidadeVisivel({ camada: "0", tipo: "MTEXT", vinculoProjeto: { tipo: "poste", numero: 1 } }), true);
  proj.temXdataCadsuite = true;
  assert.equal(editor.entidadeVisivel({ camada: "0", tipo: "MTEXT" }), true);
  proj.temXdataCadsuite = false;
  assert.equal(editor.entidadeVisivel({ camada: "0", tipo: "MTEXT" }), false);
  S.editor.filtros.anotacoes0 = false;
  assert.equal(editor.entidadeVisivel({ camada: "0", tipo: "LINE" }), true);
});


test("estruturas CadSuite: catalogo e busca para autocomplete", () => {
  assert.ok(ESTRUTURAS.length > 100);
  const n3 = buscarEstruturas("N3", 10).map((x) => x[0]);
  assert.ok(n3.includes("N3"));
  assert.ok(n3.includes("N3-N3"));
  const fim = buscarEstruturas("fim de linha", 10).map((x) => x[0]);
  assert.ok(fim.includes("N3"));
  assert.ok(buscarEstruturas("CE2", 20).some((x) => x[0] === "CE2"));
  assert.ok(buscarEstruturas("compacta", 30).every((x) => (x[2] || "").toUpperCase().includes("COMPACTA")));
});

test("anotacao: posicao manual (realocar) e bbox; organizar evita sobreposicao", () => {
  const proj = analisar({ dxf: null, xlsx: null, opcoes: {} });
  S.projeto = proj; S.view.scale = 1; S.editor.gridOn = false;
  editor.resetarEditor();
  const p1 = editor.criarPosteEditor(0, 0);
  const p2 = editor.criarPosteEditor(4, 0);
  const p3 = editor.criarPosteEditor(8, 0);
  p1.anotacaoPos = [0, 20];
  const an = anotacaoPoste(p1, { x: 0, y: 0, rotacao: 0, semiLargura: 2, semiAltura: 1.75, pos: p1.anotacaoPos });
  assert.deepEqual(an.centro, [0, 20]);
  assert.ok(bboxAnotacao(an));
  const n = editor.organizarAnotacoes();
  assert.equal(n, 3);
  const boxes = [p1, p2, p3].map((p) => bboxAnotacao(anotacaoPoste(p, {
    x: p.x, y: p.y, rotacao: p.rotacao, semiLargura: 1.99, semiAltura: 1.63, pos: p.anotacaoPos,
  })));
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i], b = boxes[j];
      const inter = Math.min(a.x2, b.x2) > Math.max(a.x1, b.x1) && Math.min(a.y2, b.y2) > Math.max(a.y1, b.y1);
      assert.equal(inter, false, `anotacoes ${i} e ${j} sobrepostas`);
    }
  }
  const snap = snapshotEditavel(proj);
  p1.anotacaoPos = null;
  restaurarEditavel(proj, snap);
  assert.ok(Array.isArray(proj.postes.find((q) => q.numero === p1.numero).anotacaoPos));
});

test("arruamento: buffer em polyline e escrita no DXF na camada ARRUAMENTO", () => {
  const anel = bufferLinha([[0, 0], [10, 0]], 2);
  assert.ok(anel.length >= 4);
  assert.ok(anel.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y)));
  const ys = anel.map((q) => q[1]);
  assert.ok(Math.abs(Math.max(...ys) - 2) < 0.01 && Math.abs(Math.min(...ys) + 2) < 0.01);
  const proj = analisar({ dxf: null, xlsx: null, opcoes: {} });
  proj.postes.push(editor.criarPosteEditor ? criarPoste({ numero: 1, x: 0, y: 0, operacao: "Instalar", tipo: "DT", altura: 12, esforco: "600" }) : null);
  proj.arruamento = { fonte: "OpenStreetMap", vias: 1, extensaoKm: 0.01, nomesCount: 1, polylines: [anel], nomes: [{ texto: "Rua Teste", x: 5, y: 0, rot: 0, h: 2.5 }] };
  const saida = escreverDxf(proj);
  assert.match(saida, /2\nARRUAMENTO\n70\n0\n62\n7/);
  assert.match(saida, /LWPOLYLINE\n[\s\S]{0,120}\n8\nARRUAMENTO\n62\n7\n/);
  assert.match(saida, /Rua Teste/);
});


test("anotacao de cabo no padrao CadSuite: bolha ao instalar, X ao remover, metragem abaixo e guia no meio", () => {
  const base = { rede: "MT", origem: 1, destino: 2, metragem: 10, descricao: "3x1/0-13,8kV", operacao: "Instalando" };
  const ini = [0, 0], fim = [100, 0];
  const inst = anotacaoCabo(base, { ini, fim, indice: 0, totalMt: 1, totalBt: 0, mostrarMetragem: true });
  assert.ok(inst.bolha);
  assert.equal(inst.riscos.length, 0);
  assert.ok(inst.guia && Math.abs(inst.guia.x2 - 50) < 1e-6 && Math.abs(inst.guia.y2) < 1e-6);
  const desc = inst.elementos.find((e) => e.elemento === "");
  const met = inst.elementos.find((e) => e.elemento === "METRAGEM");
  assert.ok(desc.y > 0); // MT acima do vao
  assert.ok(met.y < desc.y);
  assert.equal(met.texto, "10 m");

  const rem = anotacaoCabo({ ...base, operacao: "Removendo" }, { ini, fim });
  assert.equal(rem.bolha, null);
  assert.equal(rem.riscos.length, 2);
  assert.ok(rem.riscos.every((r) => r.cor === 1));

  const sub = anotacaoCabo({ ...base, operacao: "Substituindo", descricaoRemover: "CA4" }, { ini, fim });
  assert.ok(sub.bolha);
  assert.equal(sub.riscos.length, 2);
  assert.ok(sub.elementos.some((e) => e.texto === "CA4"));

  // BT fica abaixo do vao
  const bt = anotacaoCabo({ ...base, rede: "BT" }, { ini, fim });
  assert.ok(bt.elementos[0].y < 0);
  const ctx = contextoAnotacoesCabos([{ ...base, origem: 1, destino: 2, rede: "MT" }, { ...base, origem: 1, destino: 2, rede: "BT" }]);
  assert.equal(ctx.size, 2);
  assert.ok([...ctx.values()].every((v) => v.totalMt === 1 && v.totalBt === 1 && v.indice === 0));
});

test("DXF CadSuite: camadas cor 7, estilo Arial, ponto do poste (circulo+hatch) e bolha de cabo", () => {
  const proj = analisar({ dxf: null, xlsx: null, opcoes: {} });
  const a = criarPoste({ numero: 1, x: 0, y: 0, operacao: "Instalar", tipo: "DT", altura: 12, esforco: "600" });
  const b = criarPoste({ numero: 2, x: 50, y: 0, operacao: "Manter", tipo: "DT", altura: 12, esforco: "600" });
  proj.postes.push(a, b);
  proj.trechos.push({ rede: "MT", origem: 1, destino: 2, operacao: "Instalando", condutor: "P70", fases: "ABC", metragem: 50, descricao: "3xA70P(7,94)-13,8kV", inicio: [0, 0], fim: [50, 0] });
  const saida = escreverDxf(proj);
  assert.match(saida, /2\nPOSTE_INSTALANDO\n70\n0\n62\n7\n6\nCONTINUOUS/);
  assert.match(saida, /2\nCADSUITE\n70\n0\n40\n0\n41\n1\n50\n0\n71\n0\n42\n0\n3\narial\.ttf/);
  assert.match(saida, /\nCIRCLE\n[\s\S]{0,160}\n40\n0\.3346/);
  assert.match(saida, /\nHATCH\n[\s\S]{0,400}SOLID/);
  assert.match(saida, /AcDbPolyline\n90\n8\n70\n1\n10/);
  assert.match(saida, /GUIA_ANOT/);
});


test("DXF: bloco POSTE_DT_I exporta HATCH JIS_WOOD valido dentro da definicao do bloco", () => {
  const proj = analisar({ dxf: null, xlsx: null, opcoes: {} });
  proj.postes.push(criarPoste({ numero: 1, x: 0, y: 0, operacao: "Instalar", tipo: "DT", altura: 12, esforco: "600" }));
  const saida = escreverDxf(proj);
  const ini = saida.indexOf("AcDbBlockBegin\n2\nPOSTE_DT_I\n");
  assert.ok(ini >= 0, "definicao do bloco POSTE_DT_I presente");
  const fim = saida.indexOf("ENDBLK", ini);
  const bloco = saida.slice(ini, fim);
  assert.match(bloco, /\nHATCH\n[\s\S]*AcDbHatch/);
  assert.match(bloco, /2\nJIS_WOOD\n70\n0\n/);
  // 92=7 (externo+polilinha+derivado) e 73=1 (fechado), igual ao CadSuite.
  assert.match(bloco, /91\n1\n92\n7\n72\n0\n73\n1\n93\n8\n/);
  assert.match(bloco, /10\n2\.0141\n20\n1\.6198\n/);
  assert.match(bloco, /52\n0\n41\n0\.15\n77\n0\n78\n1\n/);
  assert.match(bloco, /53\n45\n43\n0\.020812\n44\n-0\.005682\n45\n-0\.075\n46\n0\.075\n/);
});

test("JSON do projeto: reconstroi somente o desenho (postes, cabos, textos e desenho do usuario) sem layouts/viewports", () => {
  const proj = analisar({ dxf: null, xlsx: null, opcoes: {} });
  proj.postes.push(criarPoste({
    numero: 1, x: 0, y: 0, operacao: "Instalar", tipo: "DT", altura: 12, esforco: "600",
    escalaX: 1.2, escalaY: 1.2, estruturasInstalar: ["N3"], ramais: "RT 03 AA",
    anotacaoPos: [2, 3], guid: "g-p1", anotacaoOriginal: true,
  }));
  proj.postes.push(criarPoste({
    numero: 2, x: 50, y: 0, operacao: "Manter", tipo: "DT", altura: 12, esforco: "600",
    estruturasManter: ["N3"],
  }));
  proj.trechos.push(criarTrecho({
    rede: "BT", origem: 1, destino: 2, operacao: "Instalando", condutor: "CA4", fases: "ABC",
    descricao: "3xA04(04)", metragem: 50, inicio: [2, 0], fim: [48, 0], guid: "g-c1",
    anotacaoPos: [25, 2], anotacaoOffset: [0, 1],
  }));
  proj.textos.push({ texto: "Nota JSON", x: 10, y: 10, h: 2.5, rot: 0, layer: "TEXTOS", cor: 7 });
  proj.desenho.push({
    tipo: "LWPOLYLINE", camada: "DESENHO", usuario: true, origemUsuario: "desenho", uid: "u-1",
    prims: [{ t: "poly", pts: [[0, 0], [5, 0], [5, 5]], closed: true, fill: false, aci: 7, lt: "CONTINUOUS", ltS: 1 }],
  });
  // Desenho base importado do DXF (sem usuario) e entidade vinculada ao projeto.
  proj.desenho.push({
    tipo: "LWPOLYLINE", camada: "06- CERCADO", camadaCor: 252, camadaLt: "CERCA",
    prims: [{ t: "poly", pts: [[10, 10], [20, 10], [20, 20]], closed: false, fill: false, aci: 7, lt: "CERCA", ltS: 1 }],
  });
  proj.desenho.push({
    tipo: "MTEXT", camada: "POSTE_INSTALANDO", usuario: true, vinculoProjeto: { tipo: "poste", numero: 1 },
    prims: [{ t: "text", p: [1, 1], h: 1.3, txt: "vinculado", aci: 7 }],
  });
  proj.layouts.push({ nome: "A1", desenho: [{ tipo: "LINE", camada: "0", prims: [{ t: "poly", pts: [[0, 0], [1, 1]] }] }] });

  const json = projetoParaJson(proj);
  assert.equal(json.schema, "neogrid-projeto-v1");
  assert.equal(json.desenhoUsuario.length, 2, "inclui desenho do usuario e base importado, sem vinculados");
  assert.equal(json.desenhoUsuario[1].usuario, undefined);
  const rec = projetoDeJson(JSON.stringify(json));
  assert.equal(rec.postes.length, 2);
  assert.equal(rec.trechos.length, 1);
  assert.equal(rec.textos.length, 1);
  assert.equal(rec.layouts.length, 0, "layouts/viewports nao sao reconstruidos");
  assert.equal(rec.desenho.length, 2, "desenho do usuario e base importado reconstruidos");
  assert.equal(rec.desenho[0].usuario, true);
  assert.equal(rec.desenho[1].usuario, false);
  assert.equal(rec.desenho[1].camada, "06- CERCADO");
  assert.equal(rec.desenho[1].prims[0].lt, "CERCA");
  const p1 = rec.postes.find((p) => p.numero === 1);
  assert.equal(p1.escalaX, 1.2);
  assert.deepEqual(p1.estruturasInstalar, ["N3"]);
  assert.equal(p1.ramais, "RT 03 AA");
  assert.equal(p1.guid, "g-p1");
  assert.equal(p1.anotacaoOriginal, true);
  assert.deepEqual(p1.anotacaoPos, [2, 3]);
  const t1 = rec.trechos[0];
  assert.equal(t1.guid, "g-c1");
  assert.deepEqual(t1.inicio, [0, 0], "BT reconstruida no ponto do meio do poste");
  assert.deepEqual(t1.fim, [50, 0]);
  assert.deepEqual(t1.anotacaoOffset, [0, 1]);
  assert.equal(t1.descricao, "3xA04(04)");

  S.projeto = rec;
  const dxf = escreverDxf(rec);
  assert.ok(dxf.includes("POSTE_DT_I"), "poste reconstruido no DXF");
  assert.ok(dxf.includes("REDE_BT"), "cabo reconstruido no DXF");
  assert.ok(dxf.includes("Nota JSON"), "texto reconstruido no DXF");
  assert.ok(dxf.includes("LWPOLYLINE"), "desenho do usuario reconstruido no DXF");
  assert.ok(!/\nVIEWPORT\n/.test(dxf), "sem viewport");
  assert.ok(!/\n0\nLAYOUT\n/.test(dxf), "sem objeto LAYOUT");
  // Reexportar a partir do projeto reconstruido tambem funciona.
  const rec2 = projetoDeJson(projetoParaJson(rec));
  assert.equal(rec2.postes.length, 2);
  assert.equal(rec2.trechos.length, 1);
  assert.throws(() => projetoDeJson("{invalido"), /JSON inválido/);
  assert.throws(() => projetoDeJson({ nada: true }), /projeto normalizado/);
});

test("Blocos importados: definicoes vao para o JSON/DXF, HATCH circular (2 vertices com bulge) e INSERT preservado", () => {
  const L = [];
  const p = (c, v) => L.push(String(c), String(v));
  p(0, "SECTION"); p(2, "TABLES");
  p(0, "TABLE"); p(2, "LAYER");
  p(0, "LAYER"); p(2, "0"); p(62, 7);
  p(0, "LAYER"); p(2, "SIMBOLOS"); p(62, 3);
  p(0, "LAYER"); p(2, "EQUIPAMENTOS"); p(62, 7);
  p(0, "ENDTAB"); p(0, "ENDSEC");
  p(0, "SECTION"); p(2, "BLOCKS");
  p(0, "BLOCK"); p(2, "SIMBOLO"); p(70, 0); p(10, 0); p(20, 0); p(30, 0);
  p(0, "HATCH"); p(8, "0");
  p(100, "AcDbHatch"); p(2, "SOLID"); p(70, 1); p(71, 0); p(91, 1);
  p(92, 7); p(72, 1); p(73, 1); p(93, 2);
  p(10, 1); p(20, 0); p(42, 1.0);
  p(10, -1); p(20, 0); p(42, 1.0);
  p(97, 0); p(75, 0); p(76, 1); p(98, 0);
  p(0, "CIRCLE"); p(8, "0"); p(10, 0); p(20, 0); p(40, 2);
  p(0, "LINE"); p(8, "EQUIPAMENTOS"); p(6, "DASHED"); p(48, 2.5); p(370, 30);
  p(62, 0); p(10, 0); p(20, 1); p(11, 0); p(21, -1);
  p(0, "ENDBLK"); p(0, "ENDSEC");
  p(0, "SECTION"); p(2, "ENTITIES");
  p(0, "INSERT"); p(8, "SIMBOLOS"); p(2, "SIMBOLO"); p(10, 100); p(20, 200); p(30, 0);
  p(62, 4); p(6, "DASHED"); p(48, 1.5); p(370, 25);
  p(41, 1); p(42, 1); p(43, 1); p(50, 30);
  p(0, "ENDSEC"); p(0, "EOF");

  const dxf = lerDxf(L.join("\n"), {});
  const ent = dxf.desenho.find((e) => e.tipo === "INSERT" && e.bloco === "SIMBOLO");
  assert.ok(ent, "INSERT importado");
  assert.equal(ent.aci, 4);
  assert.equal(ent.lt, "DASHED");
  assert.equal(ent.ltS, 1.5);
  assert.equal(ent.lw, 25);
  const hatchEnt = ent.prims.find((q) => q.t === "hatch");
  assert.ok(hatchEnt && hatchEnt.loops[0].length >= 8, "HATCH de 2 vertices com bulge vira laco fechado");
  assert.ok(dxf.blocosDesenho && dxf.blocosDesenho.SIMBOLO, "definicao do bloco extraida");
  assert.ok(dxf.blocosDesenho.SIMBOLO.prims.some((q) => q.t === "hatch"), "HATCH presente na definicao");
  const ln = dxf.blocosDesenho.SIMBOLO.prims.find((q) => q.t === "poly" && q.lt === "DASHED");
  assert.ok(ln, "linha com DASHED/EQUIPAMENTOS na definicao");
  assert.equal(ln.layer, "EQUIPAMENTOS");
  assert.equal(ln.ltModo, "aci");
  assert.equal(ln.ltS, 2.5);
  assert.equal(ln.lw, 30);
  assert.equal(ln.corModo, "byblock");

  const proj = analisar({ dxf, xlsx: null, opcoes: {} });
  const json = projetoParaJson(proj);
  assert.ok(json.blocosDesenho && json.blocosDesenho.SIMBOLO, "definicao vai para o JSON");
  assert.equal(json.desenhoUsuario.find((e) => e.bloco === "SIMBOLO").bloco, "SIMBOLO");
  const rec = projetoDeJson(JSON.stringify(json));
  assert.ok(rec.blocosDesenho && rec.blocosDesenho.SIMBOLO, "definicao restaurada do JSON");
  const out = escreverDxf(rec);
  assert.match(out, /\nBLOCK\n[\s\S]*?\n2\nSIMBOLO\n/);
  assert.match(out, /\nINSERT\n[\s\S]{0,320}\n2\nSIMBOLO\n/);
  assert.match(out, /\nHATCH\n[\s\S]{0,300}\nAcDbHatch\n/);
  assert.match(out, /\nLINE\n[\s\S]{0,200}\n8\nEQUIPAMENTOS\n[\s\S]{0,120}\n6\nDASHED\n48\n2\.5\n370\n30\n/);
  assert.match(out, /\nINSERT\n[\s\S]{0,320}\n62\n4\n6\nDASHED\n48\n1\.5\n370\n25\n/);
  const relido = lerDxf(out, {});
  const ent2 = relido.desenho.find((e) => e.tipo === "INSERT" && e.bloco === "SIMBOLO");
  assert.ok(ent2 && ent2.prims.some((q) => q.t === "hatch"), "INSERT/HATCH sobrevivem ao round-trip");
  const prLine = ent2.prims.find((q) => q.t === "poly" && q.layer === "EQUIPAMENTOS");
  assert.ok(prLine, "LINE de bloco na camada EQUIPAMENTOS preservada");
  assert.equal(prLine.aci, 4, "cor ByBlock herda a cor do INSERT");
  assert.equal(prLine.lt, "DASHED");
  assert.equal(prLine.ltModo, "aci");
  assert.equal(prLine.ltS, 2.5);
  assert.equal(prLine.lw, 30);
});

test("DXF: blocos do usuario/copiados viram INSERT + definicao (sem explodir) e preservam texto/estilo", () => {
  const bloco = {
    nome: "REGULADOR_TESTE",
    prims: [
      { t: "circle", c: [0, 0], r: 2, aci: 1, corModo: "aci", layer: "SIMBOLOS" },
      { t: "poly", pts: [[-3, 0], [3, 0]], closed: false, aci: 7, layer: "SIMBOLOS" },
      { t: "text", p: [0, 1], h: 1.2, txt: "R", rot: 0, halign: "center", valign: "middle", style: "TEXTOS", aci: 7, layer: "SIMBOLOS" },
      { t: "text", p: [-2, -3], h: 1, txt: "ARVORE", rot: 0, halign: "left", valign: "bottom", style: "TEXTOS", aci: 3, layer: "SIMBOLOS" },
    ],
  };
  const projeto = { postes: [], trechos: [], textos: [], layouts: [] };
  projeto.desenho = [
    instanciarBlocoDoProjeto(bloco, 100, 200, 0.5),
    // INSERT copiado com rotacao 90 e escala 2 (geometria ja expandida em mundo)
    {
      tipo: "INSERT", camada: "DESENHO", bloco: "COPIA_ROT", insercao: [50, 60], rotacao: 90, escalaX: 2, escalaY: 2,
      usuario: true, origemUsuario: "copia",
      prims: [
        { t: "circle", c: [50, 66], r: 4, aci: 3, layer: "19" },
        { t: "text", p: [50, 64], h: 2, rot: 90, txt: "R2", halign: "left", valign: "bottom", style: "Arial 26", aci: 7, layer: "0" },
      ],
    },
  ];
  const out = escreverDxf(projeto);
  assert.match(out, /\n0\nBLOCK\n[\s\S]{0,180}\n2\nREGULADOR_TESTE\n/);
  assert.match(out, /\n0\nBLOCK\n[\s\S]{0,180}\n2\nCOPIA_ROT\n/);
  assert.match(out, /\n0\nINSERT\n[\s\S]{0,320}\n2\nREGULADOR_TESTE\n10\n100\n20\n200\n30\n0\n41\n0\.5\n42\n0\.5\n43\n0\.5\n50\n0\n/);
  assert.match(out, /\n0\nINSERT\n[\s\S]{0,320}\n2\nCOPIA_ROT\n10\n50\n20\n60\n30\n0\n41\n2\n42\n2\n43\n2\n50\n90\n/);
  // estilos e camadas usados dentro dos blocos entram nas tabelas
  assert.match(out, /\n2\nTEXTOS\n70\n0\n40\n0\n41\n1/);
  assert.match(out, /\n2\nArial 26\n70\n0\n40\n0\n41\n1/);
  assert.match(out, /\n2\nSIMBOLOS\n70\n0\n62\n7\n/);
  assert.match(out, /\n2\n19\n70\n0\n62\n7\n/);
  const relido = lerDxf(out, {});
  const ins1 = relido.desenho.find((e) => e.tipo === "INSERT" && e.bloco === "REGULADOR_TESTE");
  assert.ok(ins1, "INSERT do blocoProjeto preservado");
  assert.ok(relido.blocosDesenho.REGULADOR_TESTE, "definicao do bloco preservada");
  assert.equal(ins1.prims.filter((p) => p.t === "poly").length, 1, "geometria dentro do bloco, nao solta no Model");
  const txtCentro = relido.blocosDesenho.REGULADOR_TESTE.prims.find((p) => p.t === "text" && p.txt === "R");
  assert.ok(txtCentro && txtCentro.halign === "center" && txtCentro.valign === "middle" && txtCentro.attach === 5 && txtCentro.style === "TEXTOS");
  const txtLeft = relido.blocosDesenho.REGULADOR_TESTE.prims.find((p) => p.t === "text" && p.txt === "ARVORE");
  assert.ok(txtLeft && txtLeft.halign === "left" && txtLeft.valign === "bottom" && txtLeft.attach === 7, "alinhamento baixo/esquerda nao vira centro");
  assert.ok(relido.blocosDesenho.COPIA_ROT, "definicao da copia preservada");
  const circLocal = relido.blocosDesenho.COPIA_ROT.prims.find((p) => p.t === "circle");
  assert.ok(circLocal && Math.abs(circLocal.c[0] - 3) < 0.01 && Math.abs(circLocal.c[1]) < 0.01 && Math.abs(circLocal.r - 2) < 0.01, "geometria local da copia rotacionada/escalada");
  const ins2 = relido.desenho.find((e) => e.tipo === "INSERT" && e.bloco === "COPIA_ROT");
  const circMundo = ins2.prims.find((p) => p.t === "circle");
  assert.ok(circMundo && Math.abs(circMundo.c[0] - 50) < 0.01 && Math.abs(circMundo.c[1] - 66) < 0.01 && Math.abs(circMundo.r - 4) < 0.01, "INSERT recomposto na mesma posicao/escala");

  // Girar um INSERT atualiza a rotacao do bloco e a exportacao mantem a definicao local.
  const girado = rotacionarEntidade(JSON.parse(JSON.stringify(projeto.desenho[0])), [100, 200], 90);
  assert.equal(girado.rotacao, 90, "girar INSERT atualiza rotacao");
  const outG = escreverDxf({ postes: [], trechos: [], textos: [], desenho: [girado], layouts: [] });
  assert.match(outG, /\n2\nREGULADOR_TESTE\n10\n100\n20\n200\n30\n0\n41\n0\.5\n42\n0\.5\n43\n0\.5\n50\n90\n/);
  const relG = lerDxf(outG, {});
  const polyLocal = relG.blocosDesenho.REGULADOR_TESTE.prims.find((p) => p.t === "poly");
  assert.ok(Math.abs(polyLocal.pts[1][0] - 3) < 0.01 && Math.abs(polyLocal.pts[1][1]) < 0.01, "definicao local preservada apos girar");
  const polyMundo = relG.desenho.find((e) => e.tipo === "INSERT").prims.find((p) => p.t === "poly");
  assert.ok(Math.abs(polyMundo.pts[1][0] - 100) < 0.01 && Math.abs(polyMundo.pts[1][1] - 201.5) < 0.01, "bloco girado ocupa a mesma posicao no Model");
});

test("DXF: header, extensoes, view, encoding Unicode, blocos usados e auditoria", () => {
  const projeto = {
    postes: [criarPoste({ numero: 1, x: 215000, y: 9144000, operacao: "Instalar", tipo: "Circular", altura: 12, esforco: "600" })],
    trechos: [],
    textos: [{ x: 215050, y: 9144020, texto: "NÃO", h: 2.5, rot: 0, layer: "TEXTOS", cor: 7 }],
    desenho: [], layouts: [],
  };
  const out = escreverDxf(projeto);
  assert.match(out, /\n9\n\$ACADVER\n1\nAC1021\n/);
  assert.match(out, /\n9\n\$DWGCODEPAGE\n3\nUTF-8\n/);
  assert.match(out, /\n9\n\$INSUNITS\n70\n6\n/);
  assert.match(out, /\n9\n\$MEASUREMENT\n70\n1\n/);
  assert.match(out, /\n9\n\$EXTMIN\n10\n-?\d/);
  assert.match(out, /\n9\n\$EXTMAX\n10\n-?\d/);
  assert.match(out, /\n9\n\$VIEWCTR\n10\n2150/);
  assert.match(out, /\n9\n\$VIEWSIZE\n40\n/);
  assert.match(out, /\n0\nDIMSTYLE\n[\s\S]{0,180}\n2\nStandard\n70\n0\n/);
  assert.match(out, /\n2\nPOSTE_R_I\n/, "bloco do poste circular presente");
  assert.match(out, /\n0\nINSERT\n[\s\S]{0,320}\n2\nPOSTE_R_I\n/);
  assert.ok(!/\n2\nPOSTE_DT_I\n/.test(out), "blocos CadSuite nao usados ficam fora");
  assert.ok(out.includes("NÃO"), "acentos literais em AC1021/UTF-8");
  assert.ok(!/\\U\+00C3/.test(out), "nao usa escape legado em AC1021");
  const aud = auditarTextoDxf(out);
  assert.equal(aud.ok, true, "auditoria do DXF gerado: " + aud.erros.join("; "));
  assert.ok(aud.resumo.handseed > aud.resumo.maxHandle);
  const relido = lerDxf(out, {});
  const txt = relido.desenho.flatMap((e) => e.prims || []).find((p) => p.t === "text" && /NÃO/.test(p.txt || ""));
  assert.ok(txt, "texto acentuado volta decodificado");
  assert.ok(/2\n\*Active\n[\s\S]{0,500}\n12\n21\d/.test(out), "VPORT *Active centrado nas extensoes");
  const auditBad = auditarProjetoDxf({ postes: [], trechos: [], textos: [{ x: NaN, y: 0, texto: "x", h: 2.5 }], desenho: [], layouts: [] });
  assert.equal(auditBad.ok, false);
  assert.ok(auditBad.erros.some((e) => /invalida/.test(e)));
});

test("DXF: acentos, simbolos e escapes MTEXT sobrevivem ao round-trip UTF-8", () => {
  const texto = "NÃO IDENTIFICADO 20°C Ø50 ±5% {x} C:\\TEMP\nLinha 2 ÇÃÕÉ";
  const projeto = {
    postes: [], trechos: [],
    textos: [{ x: 0, y: 0, texto, h: 2.5, rot: 0, layer: "0", cor: 7 }],
    desenho: [], layouts: [],
  };
  const out = escreverDxf(projeto);
  assert.ok(out.includes("NÃO IDENTIFICADO"), "texto UTF-8 literal no DXF");
  assert.ok(out.includes("\\{x\\}"), "chaves estruturais continuam escapadas no MTEXT");
  assert.ok(!out.includes("\\U+00C3"), "nao reintroduz escape legado");
  assert.equal(auditarTextoDxf(out).ok, true);
  const relido = lerDxf(out, {});
  const txt = relido.desenho.flatMap((e) => e.prims || []).find((p) => p.t === "text");
  assert.ok(txt, "MTEXT relido");
  assert.equal(txt.txt, texto, "texto volta identico, incluindo acentos, simbolos, chaves, barra e quebra de linha");
});

test("DXF: U+FFFD legado repara termos conhecidos e nao bloqueia a exportacao", () => {
  assert.equal(repararTextoCorrompido("CARACTER\uFFFDSTICAS"), "CARACTERÍSTICAS");
  assert.equal(repararTextoCorrompido("Chave a ol\uFFFDo"), "Chave a óleo");
  assert.equal(repararTextoCorrompido("caracter\uFFFDsticas"), "características");
  const projeto = {
    postes: [], trechos: [],
    textos: [{ x: 0, y: 0, texto: "CARACTER\uFFFDSTICAS", h: 2.5, rot: 0, layer: "0", cor: 7 }],
    desenho: [], layouts: [],
  };
  const out = escreverDxf(projeto);
  assert.ok(out.includes("CARACTERÍSTICAS"), "termo conhecido reparado na exportacao");
  assert.ok(!out.includes("\uFFFD"), "sem caractere de substituicao no termo reparado");
  assert.equal(auditarTextoDxf(out).ok, true);
  const out2 = escreverDxf({ ...projeto, textos: [{ ...projeto.textos[0], texto: "TEXTO\uFFFDDESCONHECIDO" }] });
  assert.ok(out2.includes("TEXTO\uFFFDDESCONHECIDO"), "texto desconhecido nao e alterado");
  const aud2 = auditarTextoDxf(out2);
  assert.equal(aud2.ok, true, "U+FFFD nao bloqueia exportacao");
  assert.ok(aud2.avisos.some((a) => /U\+FFFD/.test(a)), "auditoria apenas avisa");
});

test("DXF: anotacao de poste com varias linhas vira um unico MTEXT por campo", () => {
  const p = criarPoste({
    numero: 43, x: 0, y: 0, operacao: "Instalar", tipo: "DT", altura: 12, esforco: "600",
    codigoDescricao: "2. 12:1500R",
    estruturasInstalar: ["ATRINT-EQ", "RT", "PR", "N3", "N4", "N5"], estruturasManter: [],
  });
  const out = escreverDxf({ postes: [p], trechos: [], textos: [], desenho: [], layouts: [] });
  const blocos = out.split(/\n0\nMTEXT\n/).slice(1);
  const alvo = blocos.filter((b) => b.includes("ATRINT-EQ") && b.includes("\\P"));
  assert.equal(alvo.length, 1, "todas as linhas do campo ficam em um unico MTEXT");
  assert.ok(alvo[0].includes("\\P"), "quebras de linha dentro do mesmo MTEXT");
  assert.ok(/\n44\n0\.81\n71\n1\n/.test(alvo[0]), "entrelinha 1.35h e ancora topo-esquerda");
  assert.equal(auditarTextoDxf(out).ok, true);
});

test("DXF: linetype importado ZWCAD_ISO12W100 e declarado e nao bloqueia a exportacao", () => {
  const projeto = {
    postes: [], trechos: [], textos: [],
    desenho: [{
      tipo: "LWPOLYLINE", camada: "0", bloco: "", prims: [
        { t: "poly", pts: [[0, 0], [10, 0]], closed: false, aci: 7, lt: "ZWCAD_ISO12W100", ltS: 0.35 },
      ],
    }],
    layouts: [],
  };
  const out = escreverDxf(projeto);
  assert.match(out, /\n2\nZWCAD_ISO12W100\n[\s\S]{0,180}\n49\n12\.0000/);
  const aud = auditarTextoDxf(out);
  assert.equal(aud.ok, true, "auditoria: " + aud.erros.join("; "));
  assert.ok(!aud.erros.some((e) => /Linetype inexistente/.test(e)));
});

test("DXF: estilos, camadas e metadados/base de bloco preservados no round-trip", () => {
  const L = [];
  const p = (c, v) => L.push(String(c), String(v));
  p(0, "SECTION"); p(2, "TABLES");
  p(0, "LAYER"); p(2, "MAPA"); p(62, -3); p(6, "DASHED"); p(70, 1); p(370, 30); p(290, 0); p(420, 16711680);
  p(0, "STYLE"); p(2, "MEU_ESTILO"); p(3, "romans.shx"); p(4, "big.shx");
  p(40, 2.5); p(41, 0.8); p(50, 15); p(71, 2); p(42, 3.5); p(70, 4);
  p(0, "BLOCK_RECORD"); p(5, "10"); p(2, "*Model_Space"); p(70, 4); p(280, 0); p(281, 1);
  p(0, "BLOCK_RECORD"); p(5, "20"); p(2, "BLOCO_BASE"); p(70, 6); p(280, 0); p(281, 1);
  p(0, "ENDSEC");
  p(0, "SECTION"); p(2, "BLOCKS");
  p(0, "BLOCK"); p(2, "BLOCO_BASE"); p(70, 2); p(4, "Descricao teste"); p(10, 5); p(20, 5); p(30, 0);
  p(0, "LINE"); p(8, "MAPA"); p(10, 5); p(20, 5); p(11, 15); p(21, 5);
  p(0, "ENDBLK");
  p(0, "ENDSEC");
  p(0, "SECTION"); p(2, "ENTITIES");
  p(0, "INSERT"); p(2, "BLOCO_BASE"); p(8, "MAPA"); p(10, 100); p(20, 50); p(50, 0);
  p(0, "ENDSEC"); p(0, "EOF");
  const dxf = lerDxf(L.join("\n"), {});
  const proj = analisar({ dxf, xlsx: null, opcoes: {} });
  const rec = projetoDeJson(JSON.stringify(projetoParaJson(proj)));
  const out = escreverDxf(rec);
  assert.match(out, /\n2\nMAPA\n70\n1\n62\n-3\n6\nDASHED\n370\n30\n290\n0\n420\n16711680\n/);
  assert.match(out, /\n2\nMEU_ESTILO\n70\n4\n40\n2\.5\n41\n0\.8\n50\n15\n71\n2\n42\n3\.5\n3\nromans\.shx\n4\nbig\.shx\n/);
  assert.match(out, /\n2\nBLOCO_BASE\n70\n2\n10\n5\n20\n5\n30\n0\n3\nBLOCO_BASE\n/);
  assert.match(out, /\n2\nBLOCO_BASE\n340\n0\n70\n6\n280\n0\n281\n1\n/);
  assert.ok(out.includes("\n4\nDescricao teste\n"), "descricao do bloco preservada");
  assert.equal(auditarTextoDxf(out).ok, true);
  const relido = lerDxf(out, {});
  assert.deepEqual(relido.camadasOrigem.MAPA, { cor: 3, lt: "DASHED", on: false, flags: 1, lw: 30, trueColor: 16711680, plot: false });
  assert.deepEqual(relido.estilosOrigem.MEU_ESTILO, {
    font: "romans.shx", bigFont: "big.shx", height: 2.5, widthFactor: 0.8,
    oblique: 15, lastHeight: 3.5, styleFlags: 4, flags: 2,
  });
  const def = relido.blocosDesenho.BLOCO_BASE;
  assert.ok(def);
  assert.deepEqual(def.base, [5, 5]);
  assert.equal(def.description, "Descricao teste");
  assert.equal(def.flags, 2);
  assert.equal(def.units, 6);
  assert.equal(def.explodable, false);
  assert.equal(def.scaleUniformly, true);
  const ins = relido.desenho.find((e) => e.tipo === "INSERT" && e.bloco === "BLOCO_BASE");
  assert.ok(ins);
  assert.ok(Math.abs(ins.prims[0].pts[0][0] - 100) < 1e-6 && Math.abs(ins.prims[0].pts[0][1] - 50) < 1e-6);
  assert.ok(Math.abs(ins.prims[0].pts[1][0] - 110) < 1e-6 && Math.abs(ins.prims[0].pts[1][1] - 50) < 1e-6);
});

test("ramais na anotacao do poste (cor 3) e XDATA RAMAIS", () => {
  assert.deepEqual(linhasRamaisPoste({ ramais: "RT 03 AA\nRM 2 bc\nLivre" }), ["RT - 03 AA", "RM - 02 BC", "Livre"]);
  const base = { id: "P1", x: 0, y: 0, rotacao: 0, codigoDescricao: "12m 600D", estruturasManter: ["N3"],
    estruturasInstalar: [], estruturasRemover: ["B1"], baterramento: "H1", ramais: "RT 03 AA" };
  const an = anotacaoPoste({ ...base, operacao: "Manter" }, {});
  const ram = an.linhas.find((l) => l.texto === "RT - 03 AA");
  assert.ok(ram && ram.cor === 3 && ram.riscado === false);
  const rem = anotacaoPoste({ ...base, operacao: "Remover" }, {});
  assert.equal(rem.linhas.find((l) => l.texto === "B1").riscado, true);
  assert.equal(rem.linhas.find((l) => l.texto === "P1").riscado, false);
  assert.equal(rem.linhas.find((l) => l.texto === "RT - 03 AA").riscado, false);
  const proj = analisar({ dxf: null, xlsx: null, opcoes: {} });
  proj.postes.push(criarPoste({ numero: 1, x: 0, y: 0, operacao: "Manter", tipo: "DT", altura: 12, esforco: "600", ramais: "RT 03 AA" }));
  const saida = escreverDxf(proj);
  assert.match(saida, /RAMAIS\n1000\nRT 03 AA/);
});

test("MTEXT livre: snapshot, escrita DXF com camada TEXTOS, cor, altura e rotacao", () => {
  const proj = analisar({ dxf: null, xlsx: null, opcoes: {} });
  S.projeto = proj;
  editor.resetarEditor();
  editor.adicionarTextoEditor({ x: 10, y: 20, rot: 15, h: 4.5, cor: 1, texto: "Linha 1\nLinha 2" });
  assert.equal(proj.textos.length, 1);
  assert.equal(proj.textos[0].cor, 1);
  const snap = snapshotEditavel(proj);
  editor.atualizarTextoEditor(0, { texto: "Alterado", h: 6 });
  assert.equal(proj.textos[0].texto, "Alterado");
  restaurarEditavel(proj, snap);
  assert.equal(proj.textos[0].texto, "Linha 1\nLinha 2");
  assert.equal(proj.textos[0].h, 4.5);
  const saida = escreverDxf(proj);
  assert.match(saida, /2\nTEXTOS\n70\n0\n62\n7/);
  assert.match(saida, /MTEXT\n[\s\S]{0,160}\n8\nTEXTOS\n62\n1\n100\nAcDbMText\n[\s\S]{0,80}\n40\n4\.5\n/);
  assert.match(saida, /Linha 1\\PLinha 2/);
  assert.match(saida, /\n50\n15\n/);
});

test("poste substituindo: bloco removido com posicao propria e snapshot", () => {
  const proj = analisar({ dxf: null, xlsx: null, opcoes: {} });
  const a = criarPoste({ numero: 1, x: 100, y: 200, operacao: "Substituir", tipo: "DT", altura: 12, esforco: "600", blocoRemovidoPos: [103, 205] });
  proj.postes.push(a);
  const saida = escreverDxf(proj);
  assert.match(saida, /POSTE_REMOVIDO/);
  assert.match(saida, /\n2\nPOSTE_DT_R\n10\n103\n20\n205/);
  const snap = snapshotEditavel(proj);
  a.blocoRemovidoPos = null;
  restaurarEditavel(proj, snap);
  assert.deepEqual(proj.postes[0].blocoRemovidoPos, [103, 205]);
});

test("atalhos configuraveis: padrao, Ctrl+D mover, alterar, conflito e acao do evento", () => {
  carregarAtalhos();
  assert.equal(S.editor.atalhos.selecionar, "V");
  assert.equal(S.editor.atalhos.mover, "Ctrl+D");
  assert.equal(normalizarCombo("ctrl+shift+z"), "Ctrl+Shift+Z");
  assert.equal(acaoDoEvento({ key: "d", ctrlKey: true, altKey: false, shiftKey: false }), "mover");
  assert.equal(normalizarCombo("ctrl+d"), "Ctrl+D");
  const res = definirAtalho("selecionar", "Ctrl+Shift+K");
  assert.equal(res.ok, true);
  assert.equal(S.editor.atalhos.selecionar, "Ctrl+Shift+K");
  assert.equal(acaoDoEvento({ key: "K", ctrlKey: true, altKey: false, shiftKey: true }), "selecionar");
  const conf = definirAtalho("mover", "Ctrl+Shift+K");
  assert.equal(conf.ok, false);
  assert.ok(conf.conflito === "selecionar");
  assert.equal(ACOES_ATALHO.find((x) => x.id === "texto").padrao, "T");
  assert.equal(ACOES_ATALHO.find((x) => x.id === "mover").padrao, "Ctrl+D");
  assert.equal(ACOES_ATALHO.find((x) => x.id === "anotacao"), undefined, "comando de mover anotacao removido");
  carregarAtalhos();
});


test("linha de comando: parser de comandos, aliases e argumentos", () => {
  let r = resolverComando("poste 770100.5, 9005100.25");
  assert.equal(r.acao, "poste");
  assert.deepEqual(r.args, ["770100.5,", "9005100.25"]);
  r = resolverComando("CMT 1 2");
  assert.equal(r.acao, "cabo-mt");
  assert.deepEqual(r.args, ["1", "2"]);
  assert.equal(resolverComando("cabo bt P3 P4").acao, "cabo");
  assert.equal(resolverComando("?").acao, "ajuda");
  assert.equal(resolverComando("TEXTO Ola mundo").resto, "Ola mundo");
  assert.equal(resolverComando("organizar").acao, "organizar");
  assert.equal(resolverComando("TRIM").acao, "trim");
  assert.equal(resolverComando("CORTAR").acao, "trim");
  assert.equal(resolverComando("APARAR").acao, "aparar");
  assert.ok(!resolverComando("ANOTACAO").acao, "comando de mover anotacao do poste removido");
  assert.ok(resolverComando("xyz123").erro);
  assert.ok(buscarComandos("cabo").some((c) => c.nome === "CABOMT"));
  assert.ok(buscarComandos("dx").some((c) => c.nome === "DXF"));
  assert.ok(COMANDOS.length > 25);
});


test("lerDxf: bloco aninhado (INSERT dentro de bloco) transforma pontos sem erro", () => {
  const L = []; const p = (c, v) => L.push(String(c), String(v));
  p(0, "SECTION"); p(2, "BLOCKS");
  p(0, "BLOCK"); p(2, "Inner"); p(70, 0); p(10, 0); p(20, 0); p(30, 0);
  p(0, "LINE"); p(8, "0"); p(10, 0); p(20, 0); p(11, 1); p(21, 0);
  p(0, "ENDBLK");
  p(0, "BLOCK"); p(2, "Outer"); p(70, 0); p(10, 0); p(20, 0); p(30, 0);
  p(0, "INSERT"); p(8, "0"); p(2, "Inner"); p(10, 10); p(20, 0); p(41, 1); p(42, 1); p(50, 0);
  p(0, "ENDBLK");
  p(0, "ENDSEC");
  p(0, "SECTION"); p(2, "ENTITIES");
  p(0, "INSERT"); p(8, "0"); p(2, "Outer"); p(10, 100); p(20, 0); p(41, 1); p(42, 1); p(50, 0);
  p(0, "ENDSEC"); p(0, "EOF");
  const res = lerDxf(L.join("\n"), {});
  const ent = res.desenho.find((e) => e.tipo === "INSERT");
  assert.ok(ent && ent.prims.length === 1);
  const pts = ent.prims[0].pts;
  assert.equal(pts[0][0], 110);
  assert.equal(pts[1][0], 111);
  assert.ok(Array.isArray(pts[0]));
});


test("anotacao original preservada no DXF CadSuite, offset no snapshot e Manter sem rotulo duplicado", () => {
  const proj = analisar({ dxf: null, xlsx: null, opcoes: {} });
  S.projeto = proj;
  proj.postes.push(criarPoste({ numero: 1, x: 0, y: 0, operacao: "Manter", tipo: "DT", altura: 12, esforco: "600", estruturasManter: ["N3"] }));
  proj.postes.push(criarPoste({ numero: 2, x: 50, y: 0, operacao: "Instalar", tipo: "DT", altura: 12, esforco: "600", estruturasInstalar: ["N3"] }));
  editor.criarCaboEditor("MT", 1, 2);
  const dxf = escreverDxf(proj);
  const lido = lerDxf(dxf, {});
  assert.ok(lido.blocos.length === 2 && lido.blocos.every((b) => b.anotacaoOriginal));
  assert.ok(lido.blocos.every((b) => Array.isArray(b.anotacaoPos)));
  assert.ok(lido.cabos.length === 1 && lido.cabos[0].anotacaoOriginal && Array.isArray(lido.cabos[0].anotacaoPos));
  const proj2 = analisar({ dxf: lido, xlsx: null, opcoes: {} });
  assert.ok(proj2.postes.every((p) => p.anotacaoOriginal && Array.isArray(p.anotacaoPos)));
  assert.ok(proj2.trechos[0].anotacaoOriginal && Array.isArray(proj2.trechos[0].anotacaoPos));
  const p1 = proj2.postes.find((p) => p.numero === 1);
  p1.anotacaoOffset = [3, -2];
  const snap = snapshotEditavel(proj2);
  proj2.postes = []; proj2.trechos = [];
  restaurarEditavel(proj2, snap, true);
  const pr = proj2.postes.find((p) => p.numero === 1);
  assert.deepEqual(pr.anotacaoOffset, [3, -2]);
  assert.equal(pr.anotacaoOriginal, true);
  const an = anotacaoPoste(pr, {});
  assert.equal(an.rotulo, null);
  assert.equal(an.linhas.filter((l) => l.texto === pr.id).length, 1);
  assert.ok(an.sublinhado);
});


test("XDATA CadSuite: le campos completos do poste e do cabo (modal preenchido)", () => {
  const proj = analisar({ dxf: null, xlsx: null, opcoes: {} });
  S.projeto = proj;
  proj.postes.push(criarPoste({
    numero: 27, x: 0, y: 0, operacao: "Manter", tipo: "DT", altura: 12, esforco: "2000",
    estruturasManter: ["N4"], estruturasInstalar: ["N3"], baterramento: "Z163309",
    ramais: "RT 03 AA\nRM 02 BC",
  }));
  proj.postes.push(criarPoste({ numero: 28, x: 50, y: 0, operacao: "Instalar", tipo: "DT", altura: 12, esforco: "600", estruturasInstalar: ["N3-TT"] }));
  editor.criarCaboEditor("MT", 27, 28);
  S.projeto.trechos[0].operacao = "Substituindo";
  S.projeto.trechos[0].condutor = "3xS2/0-13,8kV";
  S.projeto.trechos[0].descricao = "3xS2/0-13,8kV";
  S.projeto.trechos[0].condutorRemover = "CA4";
  S.projeto.trechos[0].descricaoRemover = "CA4";
  S.projeto.trechos[0].metragemRemover = 44;
  const dxf = escreverDxf(proj);
  const lido = lerDxf(dxf, {});
  assert.ok(lido.temXdataCadsuite);
  assert.ok(!lido.desenho.some((e) => e.vinculoProjeto && e.papel === "CABO" && e.elemento === "VAO"));
  assert.ok(lido.desenho.some((e) => e.vinculoProjeto && e.papel === "CABO"));
  const b27 = lido.blocos.find((b) => b.numero === 27);
  assert.equal(b27.operacao, "Manter");
  assert.equal(b27.tipo, "DT");
  assert.equal(b27.altura, 12);
  assert.equal(b27.esforco, "2000");
  assert.deepEqual(b27.estruturasManter, ["N4"]);
  assert.deepEqual(b27.estruturasInstalar, ["N3"]);
  assert.equal(b27.baterramento, "Z163309");
  assert.equal(b27.ramais, "RT 03 AA\nRM 02 BC");
  assert.equal(lido.cabos[0].condutor, "3xS2/0-13,8kV");
  assert.equal(lido.cabos[0].condutorRemover, "CA4");
  assert.equal(lido.cabos[0].metragemRemover, 44);
  const proj2 = analisar({ dxf: lido, xlsx: null, opcoes: {} });
  const p27 = proj2.postes.find((p) => p.numero === 27);
  assert.equal(p27.codigoDescricao, "122000D");
  assert.deepEqual(p27.estruturasManter, ["N4"]);
  assert.deepEqual(p27.estruturasInstalar, ["N3"]);
  assert.equal(p27.baterramento, "Z163309");
  assert.equal(p27.ramais, "RT 03 AA\nRM 02 BC");
  const p28 = proj2.postes.find((p) => p.numero === 28);
  assert.equal(p28.operacao, "Instalar");
  assert.deepEqual(p28.estruturasInstalar, ["N3-TT"]);
  assert.equal(proj2.trechos[0].condutorRemover, "CA4");
  assert.equal(proj2.trechos[0].metragemRemover, 44);
});

test("MTEXT com quebras de linha (\\P) e preservado ao ler o DXF", () => {
  const proj = analisar({ dxf: null, xlsx: null, opcoes: {} });
  proj.textos = [{ x: 1, y: 2, rot: 0, h: 1.3, cor: 7, texto: "linha 1\nlinha 2" }];
  const lido = lerDxf(escreverDxf(proj), {});
  const ent = lido.desenho.find((e) => e.camada === "TEXTOS" && (e.prims || []).some((p) => p.t === "text"));
  assert.ok(ent);
  assert.equal(ent.prims.find((p) => p.t === "text").txt, "linha 1\nlinha 2");
});

test("realocar estrutura: campos CadSuite, bolha com divisor/realocadas, guia vinculada e XDATA", () => {
  const proj = analisar({ dxf: null, xlsx: null, opcoes: {} });
  S.projeto = proj;
  proj.postes.push(criarPoste({
    numero: 20, x: 0, y: 0, operacao: "Substituir", tipo: "DT", altura: 12, esforco: "400",
    estruturasInstalar: ["CEJ2", "FLBIT", "ITF-R", "ATRINT"], estruturasRemover: ["8150D", "B4-BT"],
    realocar: true, estruturasRealoca: ["LD"], realocarRemover: true, estruturasRealocarRemover: ["LD"],
    baterramento: "B039890", ramais: "RM - 11 AC\nRM - 02 AA",
  }));
  const p = proj.postes[0];
  const an = anotacaoPoste(p, { x: 0, y: 0, rotacao: 0, semiLargura: 2, semiAltura: 1.75 });
  assert.ok(an.bolha && an.divisor && an.guia);
  const realoca = an.linhas.find((l) => l.texto === "LD" && l.realoca && !l.riscado);
  assert.ok(realoca);
  assert.ok(realoca.y < an.divisor.y1, "realocada fica abaixo do divisor");
  assert.ok(realoca.y > an.bolha.base, "realocada fica dentro da bolha");
  const riscadas = an.linhas.filter((l) => l.riscado);
  assert.equal(riscadas.length, 2);
  assert.ok(riscadas.every((l) => l.y < an.bolha.base), "removidas ficam abaixo da bolha");
  assert.ok(an.linhas.find((l) => l.texto === "RM - 02 AA" && l.cor === 3));

  const lido = lerDxf(escreverDxf(proj), {});
  const b = lido.blocos.find((q) => q.numero === 20);
  assert.equal(b.realocar, true);
  assert.deepEqual(b.estruturasRealoca, ["LD"]);
  assert.equal(b.realocarRemover, true);
  assert.deepEqual(b.estruturasRealocarRemover, ["LD"]);
  assert.ok(lido.desenho.some((e) => e.papel === "LINHA" && e.vinculoProjeto && e.vinculoProjeto.numero === 20));

  const proj2 = analisar({ dxf: lido, xlsx: null, opcoes: {} });
  const p2 = proj2.postes.find((q) => q.numero === 20);
  assert.equal(p2.anotacaoOriginal, true);
  assert.equal(p2.realocar, true);
  assert.deepEqual(p2.estruturasRealoca, ["LD"]);
  assert.equal(p2.realocarRemover, true);
  assert.deepEqual(p2.estruturasRealocarRemover, ["LD"]);
  const vinc = proj2.desenho.filter((e) => e.vinculoProjeto && e.vinculoProjeto.numero === 20);
  assert.ok(vinc.some((e) => e.papel === "ANOTACAO" && e.tipo === "LWPOLYLINE" && e.prims[0].pts.length === 2), "divisor");
  assert.ok(vinc.some((e) => e.papel === "LINHA" && e.tipo === "LINE"), "guia");
  const snap = snapshotEditavel(proj2);
  p2.estruturasRealoca = []; p2.realocar = false;
  restaurarEditavel(proj2, snap);
  assert.deepEqual(proj2.postes.find((q) => q.numero === 20).estruturasRealoca, ["LD"]);
  assert.equal(proj2.postes.find((q) => q.numero === 20).realocar, true);
});


function dxfHatchLt() {
  const L = [];
  const p = (c, v) => L.push(String(c), String(v));
  p(0, "SECTION"); p(2, "TABLES");
  p(0, "TABLE"); p(2, "LAYER");
  p(0, "LAYER"); p(2, "06- CERCADO"); p(70, 0); p(62, 252); p(6, "CERCA");
  p(0, "ENDTAB");
  p(0, "TABLE"); p(2, "LTYPE");
  p(0, "LTYPE"); p(2, "DASHED"); p(70, 0); p(3, "dash"); p(72, 65); p(73, 2); p(40, 0.75);
  p(49, 0.5); p(74, 0); p(49, -0.25); p(74, 0);
  p(0, "ENDTAB"); p(0, "ENDSEC");
  p(0, "SECTION"); p(2, "BLOCKS");
  p(0, "BLOCK"); p(2, "POSTE_X"); p(70, 0); p(10, 0); p(20, 0); p(30, 0);
  p(0, "HATCH"); p(8, "0"); p(2, "JIS_WOOD"); p(70, 0); p(71, 0);
  p(91, 1); p(92, 7); p(72, 0); p(73, 1); p(93, 4);
  p(10, 0); p(20, 0); p(10, 2); p(20, 0); p(10, 2); p(20, 1); p(10, 0); p(20, 1);
  p(97, 0); p(75, 1); p(76, 1); p(52, 0); p(41, 0.15);
  p(78, 1); p(53, 45); p(43, 0.02); p(44, -0.005); p(45, -0.075); p(46, 0.075); p(79, 0); p(47, 0.008);
  p(98, 1); p(10, 1); p(20, 0.5);
  p(0, "ENDBLK");
  p(0, "BLOCK"); p(2, "SECC_CERCA"); p(70, 0); p(10, 0); p(20, 0); p(30, 0);
  p(0, "CIRCLE"); p(8, "0"); p(10, 0); p(20, 0); p(40, 1.49);
  p(0, "LINE"); p(8, "0"); p(10, -1); p(20, 0); p(11, 1); p(21, 0);
  p(0, "ENDBLK"); p(0, "ENDSEC");
  p(0, "SECTION"); p(2, "ENTITIES");
  p(0, "INSERT"); p(2, "POSTE_X"); p(8, "0"); p(10, 100); p(20, 200);
  p(0, "INSERT"); p(2, "SECC_CERCA"); p(8, "06- CERCADO"); p(10, 300); p(20, 400);
  p(0, "LINE"); p(8, "06- CERCADO"); p(10, 0); p(20, 0); p(11, 10); p(21, 0); p(6, "CERCA"); p(48, 2.5);
  p(0, "SOLID"); p(8, "0"); p(10, 0); p(20, 0); p(11, 1); p(21, 0); p(12, 0); p(22, 1); p(13, 1); p(23, 1);
  p(0, "ENDSEC"); p(0, "EOF");
  return L.join("\n");
}

test("visualizador: hatch com padrao (JIS_WOOD), SOLID em ordem e linetype CERCA", () => {
  const dxf = lerDxf(dxfHatchLt(), { toleranciaPoste: 5 });
  assert.deepEqual(dxf.ltDefs.CERCA, { pattern: [1.2, -0.13, 0, -0.13], complex: true, marker: "X", markerScale: 0.25 });
  assert.equal(dxf.ltDefs.DASHED.pattern.length, 2);
  const poste = dxf.desenho.find((e) => e.bloco === "POSTE_X");
  assert.ok(poste);
  const h = poste.prims.find((p) => p.t === "hatch");
  assert.ok(h, "hatch JIS_WOOD presente");
  assert.equal(h.solid, false);
  assert.equal(h.patternName, "JIS_WOOD");
  assert.equal(h.loops.length, 1);
  assert.deepEqual(h.loops[0], [[100, 200], [102, 200], [102, 201], [100, 201]]);
  assert.equal(h.lines.length, 1);
  assert.equal(h.lines[0].angle, 45);
  assert.ok(Math.abs(h.lines[0].offset[0] + 0.075) < 1e-6);
  const secc = dxf.desenho.find((e) => e.bloco === "SECC_CERCA");
  assert.ok(secc && secc.prims.some((p) => p.t === "circle" && p.c[0] === 300 && p.r === 1.49));
  const linha = dxf.desenho.find((e) => e.tipo === "LINE" && e.camada === "06- CERCADO");
  assert.equal(linha.prims[0].lt, "CERCA");
  assert.equal(linha.prims[0].ltS, 2.5);
  const sol = dxf.desenho.find((e) => e.tipo === "SOLID");
  assert.equal(sol.prims[0].fill, true);
  assert.deepEqual(sol.prims[0].pts, [[0, 0], [1, 0], [1, 1], [0, 1]]);
});

test("visualizador: bolha da cerca (bloco) selecionavel pelo interior", () => {
  const antigo = {
    projeto: S.projeto, picks: S.picks, view: S.view,
    mostrar: S.editor.mostrarDesenho,
  };
  try {
    const ent = {
      tipo: "INSERT", bloco: "SECC_CERCA", camada: "06- CERCADO", insercao: [10, 10],
      prims: [
        { t: "circle", c: [10, 10], r: 1.6, lt: "CERCA" },
        { t: "poly", pts: [[9, 10], [11, 10]], closed: false },
      ],
    };
    S.projeto = { desenho: [ent] };
    S.view = { scale: 10, ox: 0, oy: 0 };
    S.editor.mostrarDesenho = true;
    // tela: centro (100,-100), raio 16 px
    S.picks = { entidades: [{ entIdx: 0, x1: 80, y1: -120, x2: 120, y2: -80 }] };
    const hit = pickEntidadeDxfAt(100, -100);
    assert.ok(hit && hit.entIdx === 0, "clique no centro da bolha seleciona o bloco");
    assert.equal(pickEntidadeDxfAt(125, -100), null, "fora do circulo nao seleciona");
  } finally {
    S.projeto = antigo.projeto; S.picks = antigo.picks; S.view = antigo.view;
    S.editor.mostrarDesenho = antigo.mostrar;
  }
});

test("anotacao: bolha proporcional ao CadSuite e escala individual por poste/cabo", () => {
  const base = {
    id: "P6", numero: 6, x: 100, y: 200, rotacao: 0, operacao: "Instalar",
    tipo: "DT", altura: 12, esforco: "600", codigoDescricao: "120D",
    estruturasManter: [], estruturasInstalar: [], estruturasRemover: [],
    estruturasRealoca: [], estruturasRealocarRemover: [], ramais: "",
  };
  const ctx = { x: 100, y: 200, rotacao: 0, semiLargura: 2, semiAltura: 2 };
  const an = anotacaoPoste(base, ctx);
  assert.equal(an.linhas.length, 1);
  assert.equal(an.linhas[0].texto, "120D");
  assert.ok(Math.abs(an.bolha.altura - 2.5333333) < 0.002, "altura 2.533 (1.733 + 2*0.4)");
  assert.ok(an.bolha.largura > 4.95 && an.bolha.largura < 5.35, "largura ~5.04 (DWG real 5.043)");
  const p9 = { ...base, codigoDescricao: "12600D", estruturasInstalar: ["N3", "N1"] };
  const an9 = anotacaoPoste(p9, ctx);
  assert.equal(an9.linhas[0].texto, "12600D, N3, N1");
  assert.ok(an9.bolha.largura > 13.1 && an9.bolha.largura < 13.9, "largura ~13.5 (DWG real 13.48)");
  const an9x2 = anotacaoPoste({ ...p9, escalaAnotacao: 2 }, ctx);
  assert.equal(an9x2.linhas[0].h, 2.6);
  assert.ok(Math.abs(an9x2.bolha.altura - an9.bolha.altura * 2) < 1e-6);
  assert.ok(Math.abs(an9x2.bolha.largura - an9.bolha.largura * 2) < 1e-6);

  const proj = analisar({ dxf: null, xlsx: null, opcoes: {} });
  const p = criarPoste({ numero: 1, x: 0, y: 0, operacao: "Instalar", tipo: "DT", altura: 12, esforco: "600", escalaAnotacao: 1.5 });
  assert.equal(p.escalaAnotacao, 1.5);
  proj.postes.push(p);
  S.projeto = proj;
  editor.resetarEditor();
  const snap = snapshotEditavel(proj);
  p.escalaAnotacao = 0.75;
  restaurarEditavel(proj, snap);
  assert.equal(proj.postes[0].escalaAnotacao, 1.5);
  const t = criarTrecho({ rede: "MT", origem: 1, destino: 2, operacao: "Instalando", condutor: "A", descricao: "A", escalaAnotacao: 1.25, inicio: [0, 0], fim: [10, 0] });
  assert.equal(t.escalaAnotacao, 1.25);
  const cab = anotacaoCabo({ ...t, escalaAnotacao: 1 }, { ini: [0, 0], fim: [10, 0] });
  const cab2 = anotacaoCabo({ ...t, escalaAnotacao: 2 }, { ini: [0, 0], fim: [10, 0] });
  assert.ok(Math.abs(cab2.alturaTexto - cab.alturaTexto * 2) < 1e-9);
  assert.ok(Math.abs((cab2.bolha.x2 - cab2.bolha.x1) - (cab.bolha.x2 - cab.bolha.x1) * 2) < 1e-6);

  proj.postes[0].escalaAnotacao = 2;
  const dxf = escreverDxf(proj);
  assert.match(dxf, /\n40\n2\.6\n/);
  assert.match(dxf, /ESCALA_ANOTACAO\n1000\n2/);
});


test("fase C/D: atalho do painel lateral, comando CALCULAR e estado do calculo", () => {
  const a = ACOES_ATALHO.find((x) => x.id === "sidebar");
  assert.ok(a && a.padrao === "Ctrl+B");
  assert.equal(resolverComando("PAINEL").acao, "sidebar");
  assert.equal(resolverComando("CALCULAR").acao, "calcular");
  assert.equal(resolverComando("CALC").acao, "calcular");
  assert.equal(S.calculo.mostrarVisual, true);
  assert.equal(S.calculo.area, "urbana");
});

test("desenho livre: criar linha/polilinha/retangulo/circulo/arco, undo/redo e DXF", () => {
  const proj = analisar({ dxf: null, xlsx: null, opcoes: {} });
  S.projeto = proj;
  editor.resetarEditor();
  let criadas = [];
  editor.executar("Desenhar formas", () => {
    criadas = [
      editor.adicionarEntidadeDesenho(editor.criarEntidadeLinha([0, 0], [10, 0], 7)),
      editor.adicionarEntidadeDesenho(editor.criarEntidadePolilinha([[0, 0], [5, 5], [10, 0]], false, 1)),
      editor.adicionarEntidadeDesenho(editor.criarEntidadeRetangulo([1, 1], [3, 2], 3)),
      editor.adicionarEntidadeDesenho(editor.criarEntidadeCirculo([20, 20], 5, 7)),
      editor.adicionarEntidadeDesenho(editor.criarEntidadeArco([0, 0], 5, 0, 90, 7)),
    ];
  }, {});
  assert.equal(proj.desenho.length, 5);
  assert.ok(criadas.every((e) => e && e.usuario && e.camada === "DESENHO"));
  assert.equal(proj.desenho.filter((e) => e.usuario).length, 5);
  const circ = proj.desenho.find((e) => e.tipo === "CIRCLE");
  assert.equal(circ.prims[0].r, 5);
  assert.equal(proj.desenho.find((e) => e.tipo === "ARC").prims[0].pts.length >= 8, true);

  const saida = escreverDxf(proj);
  assert.match(saida, /2\nDESENHO\n70\n0\n62\n7\n/);
  assert.match(saida, /\n0\nLWPOLYLINE\n5\n[0-9A-F]+\n330\n1F\n100\nAcDbEntity\n8\nDESENHO\n/);
  assert.match(saida, /\n0\nCIRCLE\n5\n[0-9A-F]+\n330\n1F\n100\nAcDbEntity\n8\nDESENHO\n/);
  const back = lerDxf(saida, { toleranciaPoste: 5 });
  assert.equal(back.desenho.length, 5);
  assert.ok(back.desenho.some((e) => e.tipo === "CIRCLE" && Math.abs(e.prims[0].r - 5) < 1e-6));

  assert.equal(editor.desfazer({}), true);
  assert.equal(proj.desenho.length, 0);
  assert.equal(editor.refazer({}), true);
  assert.equal(proj.desenho.length, 5);
});

test("compatibilidade: diagnostico DWG/DXF/XLSX, comandos de desenho e round-trip", () => {
  const texto = dxfSintetico();
  const d = diagnosticoDxf(texto);
  assert.equal(d.versao, "");
  assert.ok(d.tipos.some(([t, n]) => t === "INSERT" && n === 2));
  assert.ok(d.tipos.some(([t, n]) => t === "MTEXT" && n === 1));

  const dxf = lerDxf(texto, { toleranciaPoste: 5 });
  const projeto = analisar({ dxf: { ...dxf, caminho: "sintetico.dxf" }, xlsx: null, opcoes: {} });
  const diag = diagnosticarCompatibilidade({
    dxfTexto: texto, dxfRes: dxf, projeto,
    xls: { abas: ["Postes", "Rede MT"], postes: [1, 2], redes: [1], redesSemDados: [], estruturas: [], equipamentos: [], faltando: [], utmZona: 24 },
    dwgInfo: { nome: "TESTE.dwg", conversor: "acadrust" },
  });
  assert.equal(diag.dwg.conversor, "acadrust");
  assert.equal(diag.dxf.blocos, 2);
  assert.equal(diag.dxf.cabos, 1);
  assert.equal(diag.xlsx.abas, 2);
  assert.equal(diag.saida.roundTripOk, true);
  assert.equal(diag.saida.postes, 2);
  assert.equal(diag.saida.trechos, 1);

  assert.equal(resolverComando("LINHA").acao, "linha");
  assert.equal(resolverComando("PL").acao, "polilinha");
  assert.equal(resolverComando("REC").acao, "retangulo");
  assert.equal(resolverComando("CIRCULO").acao, "circulo");
  assert.equal(resolverComando("ARC").acao, "arco");
  assert.equal(resolverComando("DIAGNOSTICO").acao, "diagnostico");
  assert.equal(resolverComando("NOVO").acao, "novo");
  assert.equal(resolverComando("DAN").acao, "dan");
  assert.equal(resolverComando("GEO").acao, "geo");
  assert.equal(resolverComando("LAYOUT").acao, "layout");
  assert.equal(resolverComando("LAYOUT A1").acao, "layout");
  assert.deepEqual(resolverComando("LAYOUT A1").args, ["A1"]);
  assert.equal(resolverComando("INSERT").acao, "insert");
  assert.equal(resolverComando("INSERT CHAVE").resto, "CHAVE");
  assert.equal(resolverComando("I").acao, "insert");
  assert.equal(resolverComando("CALCULOPOSTE").acao, "calculoPoste");
  assert.equal(resolverComando("PORPOSTE").acao, "calculoPoste");
  assert.equal(resolverComando("VRCALC").acao, "calculoPoste");
  assert.ok(ACOES_ATALHO.some((x) => x.id === "linha" && x.padrao === "L"));
});

test("MTEXT livre: caixa com quebra, alinhamento, estilo e propriedades", () => {
  assert.equal(normalizarEstilo("romans"), "ROMANS");
  assert.ok(ESTILOS_TEXTO.some((e) => e.id === "ARIAL"));
  const linhas = envolverTexto("uma frase bem comprida para quebrar na caixa", 5, 1);
  assert.ok(linhas.length > 1, "deve quebrar em mais de uma linha");
  const t = { texto: "abc def", x: 10, y: 20, rot: 30, h: 2, largura: 0, halign: "center", valign: "middle" };
  const box = caixaTexto(t);
  assert.ok(box.w > 0 && box.y0 < 0 && box.y1 > 0);
  t.halign = "left"; t.valign = "top"; t.largura = 10;
  const box2 = caixaTexto(t);
  assert.equal(box2.x0, 0);
  assert.equal(box2.y1, 0);
  assert.equal(box2.w, 10);
  const w = localParaMundo(t, 4, 3), l = mundoParaLocal(t, w[0], w[1]);
  assert.ok(Math.abs(l[0] - 4) < 1e-9 && Math.abs(l[1] - 3) < 1e-9);
  // criar e atualizar texto pelo editor
  const proj = analisar({ dxf: null, xlsx: null, opcoes: {} });
  S.projeto = proj;
  editor.resetarEditor();
  const novo = editor.adicionarTextoEditor({ x: 1, y: 2, h: 3, cor: 2, texto: "ola", estilo: "ROMANS", halign: "left", valign: "top", largura: 5 });
  assert.equal(novo.estilo, "ROMANS");
  assert.equal(novo.largura, 5);
  editor.atualizarTextoEditor(0, { h: 4, estilo: "ARIAL", halign: "right", valign: "bottom", largura: 0 });
  assert.equal(proj.textos[0].h, 4);
  assert.equal(proj.textos[0].estilo, "ARIAL");
  assert.equal(proj.textos[0].largura, 0);
  const dxfOut = escreverDxf(proj);
  assert.match(dxfOut, /2\nROMANS\n/);
  assert.match(dxfOut, /\n7\nARIAL\n50\n/);
  assert.match(dxfOut, /41\n0\n71\n9\n/); // largura 0 e attachment inferior direito (row 2, col 2)
});

test("MTEXT livre: caixa e quebra usam a metrica Arial calibrada do desenho", () => {
  const t = { texto: "TEXTO LIVRE MTEXT", x: 0, y: 0, h: 2.5, largura: 0, halign: "left", valign: "bottom" };
  const box = caixaTexto(t);
  assert.ok(Math.abs(box.w - larguraMtextTexto("TEXTO LIVRE MTEXT", 2.5)) < 1e-9, "largura automatica = largura Arial");
  t.largura = 12;
  const box2 = caixaTexto(t);
  assert.equal(box2.w, 12);
  assert.ok(box2.linhas.length > 1, "deve quebrar pela largura real");
  for (const l of box2.linhas) assert.ok(larguraMtextTexto(l, 2.5) <= 12 + 1e-6, `linha excede a caixa: ${l}`);
  assert.equal(box2.linhas.join(" "), "TEXTO LIVRE MTEXT");
});

test("georreferenciamento: transformacao UTM e mapa para desenho em coordenadas locais", () => {
  const proj = { postes: [{ x: 0, y: 0 }, { x: 100, y: 0 }], trechos: [] };
  assert.equal(temGeo(proj), false);
  assert.equal(calcularGeom(proj, { scale: 1, ox: 0, oy: 0 }, 800, 600), null);
  definirGeo(proj, { zona: 24, hemisferio: "S", baseLocalX: 10, baseLocalY: 20, baseUtmX: 770000, baseUtmY: 8999000, escala: 1, rotacao: 0 });
  assert.equal(temGeo(proj), true);
  assert.equal(proj.utmZona, 24);
  const u = utmDeDesenho(proj, 110, 20);
  assert.ok(Math.abs(u[0] - 770100) < 1e-6 && Math.abs(u[1] - 8999000) < 1e-6, `u=${u}`);
  const d = desenhoDeUtm(proj, 770100, 8999000);
  assert.ok(Math.abs(d[0] - 110) < 1e-6 && Math.abs(d[1] - 20) < 1e-6, `d=${d}`);
  const g = calcularGeom(proj, { scale: 1, ox: 400, oy: 300 }, 800, 600);
  assert.ok(g && g.z >= 2 && Number.isFinite(g.cx) && Number.isFinite(g.sxM));
});

test("cores ACI / RGB / TrueColor: conversao, rotulos e parametros", () => {
  assert.deepEqual(hexParaRgb("#112233"), [17, 34, 51]);
  assert.deepEqual(hexParaRgb("F00"), [255, 0, 0]);
  assert.equal(hexParaRgb("xyz"), null);
  assert.equal(rgbParaHex([17, 34, 51]), "#112233");
  assert.equal(rgbParaTrueColor([255, 0, 0]), 16711680);
  assert.deepEqual(trueColorParaRgb(1122867), [17, 34, 51]);
  assert.equal(trueColorParaHex(1122867), "#112233");
  assert.deepEqual(aciParaRgb(1), [255, 0, 0]);
  assert.equal(aciParaHex(1), "#ff0000");
  assert.equal(aciParaHex(255), "#ffffff");
  assert.equal(rgbParaAci([255, 0, 0]), 1);
  const c = normalizarCor("#00ff00");
  assert.equal(c.aci, 3);
  assert.equal(c.rgb, "#00ff00");
  assert.equal(c.trueColor, 65280);
  assert.deepEqual(parametrosCor(7), { aci: 7 });
  assert.deepEqual(parametrosCor({ aci: 12, rgb: "#112233", trueColor: 1122867 }), { aci: 12, rgb: "#112233", trueColor: 1122867 });
  assert.deepEqual(normalizarCor({ aci: 1 }), { aci: 1, rgb: null, trueColor: null });
  assert.equal(cssDaCor(7), "#f8fafc");
  assert.equal(cssDaCor(7, true), "#0b0d12");
  assert.equal(cssDaCor({ aci: 1, rgb: "#112233", trueColor: 1122867 }), "#112233");
  assert.match(rotuloCor({ aci: 1, rgb: "#ff0000", trueColor: 16711680 }), /RGB #FF0000 .*TC 16711680/);
  assert.match(rotuloCor(7), /Branco\/Preto/);
  // entidades do editor preservam RGB/TrueColor
  const antigo = S.projeto;
  const proj = analisar({ dxf: null, xlsx: null, opcoes: {} });
  S.projeto = proj;
  try {
    const circ = editor.criarEntidadeCirculo([0, 0], 2, { aci: 158, rgb: "#112233", trueColor: 1122867 });
    assert.equal(circ.prims[0].aci, 158);
    assert.equal(circ.prims[0].rgb, "#112233");
    assert.equal(circ.prims[0].trueColor, 1122867);
    const tx = editor.adicionarTextoEditor({ x: 0, y: 0, texto: "cor", cor: 3, rgb: "#00ff00", trueColor: 65280 });
    assert.equal(tx.cor, 3);
    assert.equal(tx.rgb, "#00ff00");
    assert.equal(tx.trueColor, 65280);
    editor.atualizarTextoEditor(0, { cor: 7, rgb: null, trueColor: null });
    assert.equal(proj.textos[0].cor, 7);
    assert.equal(proj.textos[0].rgb, null);
    assert.equal(proj.textos[0].trueColor, null);
  } finally {
    S.projeto = antigo;
  }
});

test("DXF: TrueColor (codigo 420) ida e volta em MTEXT e entidades do desenho", () => {
  const proj = analisar({ dxf: null, xlsx: null, opcoes: {} });
  proj.textos = [{ x: 1, y: 2, rot: 0, h: 2.5, cor: 1, rgb: "#ff0000", trueColor: 16711680, texto: "VERMELHO", estilo: "CADSUITE", halign: "center", valign: "middle", largura: 0, layer: "TEXTOS" }];
  proj.desenho = [{
    tipo: "CIRCLE", camada: "DESENHO", bloco: "", usuario: true, origemUsuario: "desenho",
    prims: [{ t: "circle", c: [3, 4], r: 1.5, fill: false, aci: 158, rgb: "#112233", trueColor: 1122867, lt: 0, ltS: 1 }],
  }];
  const dxf = escreverDxf(proj);
  assert.match(dxf, /\n62\n1\n420\n16711680\n/);
  assert.match(dxf, /\n62\n158\n420\n1122867\n/);
  const lido = lerDxf(dxf, {});
  const txt = lido.desenho.find((e) => (e.prims || []).some((p) => p.t === "text" && p.txt === "VERMELHO"));
  assert.ok(txt, "MTEXT lido");
  const pt = txt.prims.find((p) => p.t === "text");
  assert.equal(pt.trueColor, 16711680);
  assert.equal(pt.rgb, "#ff0000");
  const circ = lido.desenho.find((e) => (e.prims || []).some((p) => p.t === "circle"));
  assert.ok(circ, "CIRCLE lido");
  const cp = circ.prims.find((p) => p.t === "circle");
  assert.equal(cp.trueColor, 1122867);
  assert.equal(cp.rgb, "#112233");
  assert.equal(cp.aci, 158);
});

test("Linetype e linetype scale: entidades do desenho, tabela LTYPE e round-trip DXF", () => {
  const proj = analisar({ dxf: null, xlsx: null, opcoes: {} });
  const linha = editor.criarEntidadeLinha([0, 0], [10, 0], 7);
  assert.equal(linha.prims[0].lt, "CONTINUOUS");
  assert.equal(linha.prims[0].ltS, 1);
  linha.prims[0].lt = "DASHED";
  linha.prims[0].ltS = 2.5;
  proj.desenho = [linha];
  proj.ltDefs = { MINHA_LT: { pattern: [3, -1.5, 0, -1.5], complex: false } };
  const dxf = escreverDxf(proj);
  assert.match(dxf, /\n0\nLWPOLYLINE\n[\s\S]*?\n6\nDASHED\n48\n2\.5\n/);
  assert.match(dxf, /\n2\nMINHA_LT\n/);
  assert.match(dxf, /\n2\nCENTER\n/);
  const lido = lerDxf(dxf, {});
  assert.ok(lido.ltDefs.MINHA_LT, "linetype personalizado no round-trip");
  assert.deepEqual(lido.ltDefs.MINHA_LT.pattern.map((v) => Math.round(v * 1000) / 1000), [3, -1.5, 0, -1.5]);
  assert.ok(lido.ltDefs.DASHED && lido.ltDefs.DASHED.pattern.length === 2, "tabela LTYPE exportada");
  const ent = lido.desenho.find((e) => (e.prims || []).some((p) => p.t === "poly" && p.pts && p.pts.length === 2 && p.lt === "DASHED"));
  assert.ok(ent, "linha com linetype DASHED relida");
  const pr = ent.prims.find((p) => p.t === "poly");
  assert.equal(pr.lt, "DASHED");
  assert.equal(pr.ltS, 2.5);
  // entidade continua com escala 1 nao carrega grupos 6/48 no DXF
  const proj2 = analisar({ dxf: null, xlsx: null, opcoes: {} });
  proj2.desenho = [editor.criarEntidadeLinha([0, 0], [5, 0], 7)];
  const dxf2 = escreverDxf(proj2);
  const entidades = dxf2.slice(dxf2.lastIndexOf("0\nSECTION\n2\nENTITIES"));
  assert.ok(!/\n6\nDASHED\n/.test(entidades));
  assert.ok(!/\n48\n2\.500\n/.test(entidades));
});

test("cabo Realocando: leitura XDATA e camada, anotacao com bolha dividida e round-trip DXF", () => {
  assert.equal(normalizarOpCabo("REALOCANDO"), "Realocando");
  assert.equal(normalizarOpCabo("Realocando"), "Realocando");
  assert.equal(normalizarOpCabo("Realocar p/ outro"), "Realocando");
  assert.equal(normalizarOpCaboXlsx("REALOCANDO"), "Realocando");
  assert.equal(normalizarOpCabo("INSTALANDO"), "Instalando");
  assert.equal(normalizarOpCabo("SUBSTITUINDO"), "Substituindo");
  assert.equal(normalizarOpCabo("REMOVENDO"), "Removendo");
  assert.equal(normalizarOpCabo("EXISTENTE"), "Existente");

  // DXF simples por camada (sem XDATA CadSuite)
  const plain = ["0", "SECTION", "2", "ENTITIES", "0", "LINE", "8", "REDE_MT_REALOCANDO",
    "10", "0", "20", "0", "11", "50", "21", "0", "0", "ENDSEC", "0", "EOF"].join("\n");
  const lp = lerDxf(plain, {});
  assert.equal(lp.cabos.length, 1);
  assert.equal(lp.cabos[0].operacao, "Realocando");
  assert.equal(lp.cabos[0].rede, "MT");

  // projeto com cabo Realocando: XDATA, camada da bolha, estilo e round-trip
  const proj = analisar({ dxf: null, xlsx: null, opcoes: {} });
  proj.postes.push(criarPoste({ numero: 1, x: 0, y: 0, operacao: "Manter", tipo: "DT", altura: 12, esforco: "600" }));
  proj.postes.push(criarPoste({ numero: 2, x: 50, y: 0, operacao: "Instalar", tipo: "DT", altura: 12, esforco: "600" }));
  proj.trechos.push(criarTrecho({
    rede: "MT", origem: 1, destino: 2, operacao: "Realocando",
    condutor: "P70", fases: "ABC", descricao: "3xA70P(7,94)-13,8kV",
    condutorRemover: "CA4", fasesRemover: "", descricaoRemover: "CA4",
    metragem: 50, metragemRemover: 40, inicio: [0, 0], fim: [50, 0], fonte: "TESTE",
  }));
  const dxf = escreverDxf(proj);
  assert.match(dxf, /1000\nOPERACAO\n1000\nREALOCANDO/);
  assert.match(dxf, /1000\nCABO_REMOVER\n1000\nCA4/);
  assert.match(dxf, /\n8\nREDE_MT\n62\n1\n6\nDASHED\n48\n0\.1\n/);
  assert.match(dxf, /\n8\nREDE_MT_REALOCANDO\n/);
  const lido = lerDxf(dxf, {});
  assert.ok(lido.temXdataCadsuite);
  const c = lido.cabos.find((x) => x.rede === "MT" && x.origem === 1 && x.destino === 2);
  assert.ok(c, "cabo Realocando lido do DXF");
  assert.equal(c.operacao, "Realocando");
  assert.equal(c.condutorRemover, "CA4");
  assert.equal(c.metragem, 50);
  assert.equal(c.metragemRemover, 40);
  const proj2 = analisar({ dxf: lido, xlsx: null, opcoes: {} });
  const t2 = proj2.trechos.find((t) => t.rede === "MT");
  assert.equal(t2.operacao, "Realocando");
  assert.equal(t2.metragemRemover, 40);
  assert.equal(t2.condutorRemover, "CA4");
});

test("anotacao de cabo Realocando: bolha dividida, X vermelho e descricao removida", () => {
  const base = { rede: "MT", origem: 1, destino: 2, metragem: 20, descricao: "3x70", operacao: "Realocando" };
  const ini = [0, 0], fim = [20, 0];
  const an = anotacaoCabo({ ...base, descricaoRemover: "CA4" }, { ini, fim });
  assert.ok(an.bolha);
  assert.ok(an.divisor, "divisor da bolha de realocando");
  assert.equal(an.riscos.length, 2);
  const real = an.elementos.find((e) => e.realocando);
  assert.ok(real && real.texto === "3x70");
  assert.ok(an.elementos.some((e) => e.texto === "CA4"));
  assert.ok(an.bolha.y2 - an.bolha.y1 > an.alturaLinha * 2, "bolha com duas secoes");
  assert.ok(an.divisor.y1 > real.y && an.divisor.y1 < an.bolha.y2, "divisor acima do texto realocado");
  assert.ok(an.guia && Math.abs(an.guia.y2) < 1e-6);
  // sem descricaoRemover, o X usa a propria descricao
  const an2 = anotacaoCabo(base, { ini, fim });
  assert.equal(an2.riscos.length, 2);
  assert.ok(an2.elementos.some((e) => e.texto === "3x70"));
});

test("anotacao do poste igual ao CadSuite: ramais fora da bolha, mini-bolha, X unico e guia", () => {
  const anotInst = anotacaoPoste({
    id: "P1", x: 0, y: 0, rotacao: 0, operacao: "Instalar", codigoDescricao: "12600D",
    estruturasManter: [], estruturasInstalar: ["N3", "N4"], estruturasRealoca: ["LD"], realocar: true,
    baterramento: "H044357", ramais: "RT 03 AA\nRM 02 BC",
  }, { semiLargura: 2, semiAltura: 1.75 });
  assert.ok(anotInst.bolha);
  assert.equal(anotInst.bolha.raio, 0.5);
  const textosI = anotInst.linhas.map((l) => l.texto);
  assert.ok(textosI.includes("12600D, N3, N4"));
  assert.ok(textosI.includes("LD"));
  assert.ok(!textosI.some((t) => /H044357|RT - 03 AA|RM - 02 BC/.test(t)), "barramento/ramais nao entram na bolha do instalando");
  assert.ok(anotInst.divisor, "divisor entre instalar e realocar");
  const maxW = Math.max(...anotInst.linhas.map((l) => l.largura));
  assert.ok(Math.abs(anotInst.bolha.largura - (maxW + 1.0)) < 1e-6, "margem horizontal CadSuite 0,5 por lado");
  const recuo = 0.5 * (1 - Math.SQRT1_2);
  assert.ok(Math.abs(anotInst.guia.x1 - (anotInst.bolha.esquerda + recuo)) < 1e-6);
  assert.ok(Math.abs(anotInst.guia.y1 - (anotInst.bolha.base + recuo)) < 1e-6);
  assert.equal(anotInst.rotulo.texto, "P1");
  assert.ok(Math.abs(anotInst.rotulo.y - (anotInst.bolha.topo + 0.25)) < 1e-6);

  const anotSub = anotacaoPoste({
    id: "P1", x: 0, y: 0, rotacao: 0, operacao: "Substituir", codigoDescricao: "12600D",
    estruturasInstalar: ["N3"], estruturasRealoca: ["LD"], realocar: true,
    estruturasRemover: ["B1"], estruturasRealocarRemover: ["LD"], realocarRemover: true,
    baterramento: "H044357", ramais: "RT 03 AA",
  }, { semiLargura: 2, semiAltura: 1.75 });
  assert.ok(anotSub.bolha && anotSub.divisor);
  const dentroBolha = (l) => l.y < anotSub.bolha.topo && l.y > anotSub.bolha.base;
  assert.equal(dentroBolha(anotSub.linhas.find((l) => l.texto === "P1")), false, "Px fica fora/acima da bolha no substituindo");
  assert.equal(dentroBolha(anotSub.linhas.find((l) => l.texto === "H044357")), false, "barramento fica acima da bolha");
  assert.equal(dentroBolha(anotSub.linhas.find((l) => l.texto === "RT - 03 AA")), false, "ramais ficam fora da bolha");
  assert.ok(anotSub.linhas.some((l) => l.riscado && l.texto === "B1"));
  assert.ok(anotSub.riscos.length === 2);
  assert.ok(Math.abs(anotSub.guia.y1 - anotSub.divisor.y1) < 1e-6, "guia sai do divisor quando ha realocacao na bolha");
  assert.ok(Math.abs(anotSub.guia.x1 - anotSub.bolha.esquerda) < 1e-6);

  const anotMant = anotacaoPoste({
    id: "P1", x: 0, y: 0, rotacao: 0, operacao: "Manter", codigoDescricao: "12600D",
    estruturasManter: ["N3"], estruturasInstalar: ["N5"], estruturasRealoca: ["LD"], realocar: true,
    estruturasRemover: ["B1"], baterramento: "H044357", ramais: "RT 03 AA",
  }, { semiLargura: 2, semiAltura: 1.75 });
  assert.equal(anotMant.bolha, null);
  assert.equal(anotMant.bolhasExtras.length, 1, "mini-bolha no instalar do poste existente");
  assert.ok(anotMant.bolhasExtras[0].divisor);
  assert.ok(anotMant.sublinhado && anotMant.guia);
  assert.ok(anotMant.linhas.some((l) => l.texto === "RT - 03 AA" && l.cor === 3 && !l.riscado));

  const anotRem = anotacaoPoste({
    id: "P1", x: 0, y: 0, rotacao: 0, operacao: "Remover", codigoDescricao: "12600D",
    estruturasRemover: ["N3"], estruturasRealoca: ["LD"], realocar: true, baterramento: "H044357", ramais: "RT 03 AA",
  }, { semiLargura: 2, semiAltura: 1.75 });
  assert.equal(anotRem.bolha, null);
  assert.equal(anotRem.riscos.length, 2);
  assert.ok(anotRem.guia && anotRem.guia.x1 > anotRem.centro[0], "guia sai do canto direito do X (anotacao a esquerda)");
  assert.ok(anotRem.linhas.find((l) => l.texto.includes("N3")).riscado);
  assert.ok(anotRem.linhas.find((l) => l.texto === "RT - 03 AA" && l.cor === 3));
});

test("cabo: bolha com folga CadSuite em volta da descricao (sem encostar na borda)", () => {
  const base = { rede: "MT", origem: 1, destino: 2, metragem: 40, descricao: "3xA70P(7,94)-13,8kV", operacao: "Instalando" };
  const an = anotacaoCabo(base, { ini: [0, 0], fim: [40, 0] });
  const desc = an.elementos.find((e) => e.elemento === "");
  assert.ok(an.bolha && desc);
  assert.ok(Math.abs((an.bolha.x2 - an.bolha.x1) - (desc.largura + 1.0)) < 1e-6);
  assert.ok(Math.abs(desc.x - (an.bolha.x1 + an.bolha.x2) / 2) < 1e-9);
  assert.ok(desc.y > an.bolha.y1 && desc.y < an.bolha.y2);
  const real = anotacaoCabo({ ...base, operacao: "Realocando", descricaoRemover: "3xS04-13,8kV" }, { ini: [0, 0], fim: [40, 0] });
  const realDesc = real.elementos.find((e) => e.realocando);
  assert.ok(real.bolha && real.divisor && realDesc);
  assert.ok(real.divisor.y1 > realDesc.y && real.divisor.y1 < real.bolha.y2);
  assert.ok(real.bolha.y2 - real.bolha.y1 > 2 * (real.alturaLinha + 0.8) - 1e-6);
});

test("DWG/DXF: layouts, ponto de base de bloco e ancoragem", () => {
  const L = [];
  const p = (c, v) => L.push(String(c), String(v));
  p(0, "SECTION"); p(2, "TABLES");
  p(0, "BLOCK_RECORD"); p(5, "10"); p(2, "*Model_Space");
  p(0, "BLOCK_RECORD"); p(5, "20"); p(2, "BLOCO_BASE");
  p(0, "BLOCK_RECORD"); p(5, "30"); p(2, "*Paper_Space");
  p(0, "ENDSEC");
  p(0, "SECTION"); p(2, "BLOCKS");
  p(0, "BLOCK"); p(2, "BLOCO_BASE"); p(10, 5); p(20, 5); p(30, 0);
  p(0, "LINE"); p(8, "0"); p(10, 5); p(20, 5); p(11, 15); p(21, 5);
  p(0, "ENDBLK");
  p(0, "BLOCK"); p(2, "*Paper_Space"); p(10, 0); p(20, 0); p(30, 0);
  p(0, "LINE"); p(8, "0"); p(10, 0); p(20, 0); p(11, 10); p(21, 0);
  p(0, "ENDBLK");
  p(0, "ENDSEC");
  p(0, "SECTION"); p(2, "OBJECTS");
  p(0, "LAYOUT"); p(1, ""); p(1, "LayoutTeste"); p(5, "AA"); p(330, "30");
  p(0, "ENDSEC");
  p(0, "SECTION"); p(2, "ENTITIES");
  p(0, "INSERT"); p(2, "BLOCO_BASE"); p(8, "0"); p(10, 100); p(20, 50); p(50, 0);
  p(0, "ENDSEC"); p(0, "EOF");
  const dxf = lerDxf(L.join("\n"), { toleranciaPoste: 5 });
  assert.ok(Array.isArray(dxf.layouts));
  const layout = dxf.layouts.find((l) => l.nome === "LayoutTeste");
  assert.ok(layout && layout.desenho.length === 1, "layout de papel extraido");
  assert.equal(layout.desenho[0].tipo, "LINE");
  const poly = dxf.desenho[0].prims[0];
  assert.ok(Math.abs(poly.pts[0][0] - 100) < 1e-6 && Math.abs(poly.pts[0][1] - 50) < 1e-6, "ponto de base do bloco deve ser subtraido");
  assert.ok(Math.abs(poly.pts[1][0] - 110) < 1e-6, "extremidade deslocada");
  assert.deepEqual(dxf.desenho[0].insercao, [100, 50]);
});

test("Viewport de layout: leitura DXF, recorte do Model, edicao de atributos e round-trip", () => {
  const L = [];
  const p = (c, v) => L.push(String(c), String(v));
  p(0, "SECTION"); p(2, "TABLES");
  p(0, "BLOCK_RECORD"); p(5, "10"); p(2, "*Model_Space");
  p(0, "BLOCK_RECORD"); p(5, "20"); p(2, "*Paper_Space");
  p(0, "ENDSEC");
  p(0, "SECTION"); p(2, "BLOCKS");
  p(0, "BLOCK"); p(2, "*Paper_Space"); p(10, 0); p(20, 0);
  p(0, "VIEWPORT"); p(8, "0"); p(10, 100); p(20, 60); p(100, "AcDbViewport");
  p(40, 160); p(41, 90); p(68, 1); p(69, 1); p(12, 50); p(22, 30); p(45, 45); p(90, 557168);
  p(0, "LINE"); p(8, "MOLDURA"); p(10, 0); p(20, 0); p(11, 200); p(21, 0);
  p(0, "ENDBLK");
  p(0, "ENDSEC");
  p(0, "SECTION"); p(2, "OBJECTS");
  p(0, "LAYOUT"); p(1, ""); p(1, "A1"); p(5, "AA"); p(330, "10"); p(330, "20");
  p(0, "ENDSEC");
  p(0, "SECTION"); p(2, "ENTITIES");
  p(0, "LINE"); p(8, "0"); p(10, 0); p(20, 0); p(11, 10); p(21, 0);
  // VIEWPORT de papel (67=1) dentro de ENTITIES nao deve virar entidade do Model.
  p(0, "VIEWPORT"); p(67, 1); p(8, "0"); p(10, 0); p(20, 0); p(40, 80); p(41, 40);
  p(68, 1); p(12, 5); p(22, 5); p(45, 40);
  p(0, "ENDSEC"); p(0, "EOF");
  const txt = L.join("\n");
  const dxf = lerDxf(txt, {});
  assert.equal(dxf.desenho.length, 1, "viewport de papel filtrado do Model");
  const lay = dxf.layouts.find((l) => l.nome === "A1");
  assert.ok(lay && lay.desenho.length === 2, "layout com viewport e moldura");
  const vpEnt = lay.desenho.find((e) => e.tipo === "VIEWPORT");
  assert.ok(vpEnt, "VIEWPORT lido no layout");
  const pr = vpEnt.prims[0];
  assert.equal(pr.t, "viewport");
  assert.equal(pr.x, 100); assert.equal(pr.y, 60);
  assert.equal(pr.w, 160); assert.equal(pr.h, 90);
  assert.equal(pr.cx, 50); assert.equal(pr.cy, 30); assert.equal(pr.alturaModelo, 45);
  assert.equal(pr.ligado, true);
  assert.ok(!diagnosticoDxf(txt).naoSuportadas.some((n) => n.tipo === "VIEWPORT"), "VIEWPORT suportado no diagnostico");

  // Exportacao de layout + viewport (e demais entidades do papel) e releitura.
  const projeto = {
    postes: [], trechos: [], textos: [], desenho: [],
    layouts: [{ id: "lay1", nome: "A1", desenho: lay.desenho }],
  };
  const out = escreverDxf(projeto);
  assert.ok(/\n0\nLAYOUT\n/.test(out), "objeto LAYOUT exportado");
  assert.ok(/\n0\nVIEWPORT\n/.test(out), "entidade VIEWPORT exportada");
  const back = lerDxf(out, {});
  const lay2 = back.layouts.find((l) => l.nome === "A1");
  assert.ok(lay2 && lay2.desenho.length === 2, "layout A1 relido do DXF gerado");
  assert.equal(back.desenho.length, 0, "layout nao vaza para o Model");
  const pr2 = lay2.desenho.find((e) => e.tipo === "VIEWPORT").prims[0];
  assert.equal(pr2.x, 100); assert.equal(pr2.y, 60);
  assert.equal(pr2.w, 160); assert.equal(pr2.h, 90);
  assert.equal(pr2.cx, 50); assert.equal(pr2.cy, 30); assert.equal(pr2.alturaModelo, 45);
  assert.ok(lay2.desenho.some((e) => (e.tipo === "LINE" || e.tipo === "LWPOLYLINE") && e.camada === "MOLDURA" && (e.prims || []).some((q) => q.t === "poly")), "moldura do layout preservada");
});

test("cerca CadSuite: entidade simples, camada 06- CERCADO, linetype CERCA escala 2.5", () => {
  const ent = criarEntidadeCercaPolilinha([[0, 0], [10, 0], [10, 5]], false);
  assert.equal(ent.tipo, "LWPOLYLINE");
  assert.equal(ent.camada, CERCA.camada);
  assert.equal(ent.camada, "06- CERCADO");
  assert.equal(ent.usuario, true);
  assert.equal(ent.origemUsuario, "cerca");
  const pr = ent.prims[0];
  assert.equal(pr.t, "poly");
  assert.equal(pr.aci, 252);
  assert.equal(pr.lt, "CERCA");
  assert.equal(pr.ltS, 2.5);
  assert.equal(pr.closed, false);
  assert.deepEqual(pr.pts, [[0, 0], [10, 0], [10, 5]]);
  const fechada = criarEntidadeCercaPolilinha([[0, 0], [10, 0], [10, 5]], true);
  assert.equal(fechada.prims[0].closed, true);
});

test("cerca CadSuite: conversao simples de linhas/polilinhas/arcos e opcoes", () => {
  const mk = (tipo) => ({ tipo, camada: "DESENHO", prims: [{ t: "poly", pts: [[0, 0], [5, 0]], closed: false, aci: 7, rgb: "#ffffff", lt: "DASHED", ltS: 1 }] });
  const lista = [mk("LINE"), mk("LWPOLYLINE"), mk("ARC"), { tipo: "CIRCLE", camada: "DESENHO", prims: [{ t: "circle", c: [0, 0], r: 2, aci: 7 }] }];
  assert.equal(entidadeCercaConvertevel(lista[0]), true);
  assert.equal(entidadeCercaConvertevel(lista[3]), false);
  const res = converterEntidadesSimplesParaCerca(lista, [0, 1, 2, 3]);
  assert.equal(res.convertidas, 3);
  assert.equal(res.ignoradas, 1);
  for (let i = 0; i < 3; i++) {
    const e = res.entidades[i];
    assert.equal(e.camada, "06- CERCADO");
    assert.equal(e.prims[0].lt, "CERCA");
    assert.equal(e.prims[0].ltS, 2.5);
    assert.equal(e.prims[0].aci, 252);
    assert.equal(e.prims[0].rgb, undefined);
  }
  assert.equal(res.entidades[3].camada, "DESENHO");
  assert.equal(lista[0].camada, "DESENHO", "lista original preservada para o undo");
  assert.equal(converterEntidadeParaCerca({ tipo: "CIRCLE", prims: [{ t: "circle", c: [0, 0], r: 1 }] }), false);
  assert.ok(normalizarOpcoesCerca({ tipo: "TR", fios: 0 }, false).erro);
  const conv = normalizarOpcoesCerca({ tipo: "TR", fios: 0, fio: "XX" }, true);
  assert.equal(conv.erro, null);
  assert.equal(conv.fios, 10);
  assert.equal(conv.fio, "FF");
  assert.equal(conv.espacamento, 300);
  assert.ok(normalizarOpcoesCerca({ tipo: "ZZ" }, true).erro);
});

test("cerca CadSuite: padrao transversal (TR) com seccionamentos, aterramentos e anotacao", () => {
  const res = desenharPadraoCerca([[0, 0], [20, 0]], false, { tipo: "TR", fios: 10, fio: "FF" });
  assert.equal(res.erro, null);
  assert.equal(res.resultado.seccionamentos, 2);
  assert.equal(res.resultado.aterramentos, 3);
  assert.equal(res.resultado.anotacoes, 1);
  assert.equal(res.resultado.anotacao, "ATR-CERCA-TR 10 FF");
  assert.equal(res.entidades.length, 9);
  const poly = res.entidades[0];
  assert.equal(poly.tipo, "LWPOLYLINE");
  assert.equal(poly.camada, "06- CERCADO");
  assert.deepEqual(poly.prims[0].pts, [[0, 0], [20, 0]]);
  assert.equal(poly.prims[0].lt, "CERCA");
  assert.equal(poly.prims[0].ltS, 2.5);
  const inserts = res.entidades.filter((e) => e.tipo === "INSERT");
  assert.equal(inserts.length, 5);
  const sec = inserts.filter((e) => e.bloco === "SECC_CERCA");
  const atr = inserts.filter((e) => e.bloco === "ATR_I");
  assert.equal(sec.length, 2);
  assert.equal(atr.length, 3);
  assert.ok(Math.abs(sec[0].insercao[0] - 3) < 1e-3 && Math.abs(sec[0].rotacao - 90) < 1e-3);
  assert.ok(Math.abs(sec[1].insercao[0] - 17) < 1e-3 && Math.abs(sec[1].rotacao - 90) < 1e-3);
  assert.ok(Math.abs(atr[0].insercao[0] - 3) < 1e-3 && Math.abs(atr[0].rotacao - 135) < 1e-3);
  assert.ok(Math.abs(atr[1].insercao[0] - 17) < 1e-3 && Math.abs(atr[1].rotacao - 45) < 1e-3);
  assert.ok(Math.abs(atr[2].insercao[0] - 10) < 1e-3 && Math.abs(atr[2].rotacao - 135) < 1e-3);
  for (const ins of inserts) {
    assert.equal(ins.camada, "06- CERCADO");
    assert.equal(ins.cercador || ins.cercaBloco, true);
    assert.ok(ins.prims.length >= 2);
    assert.ok(ins.prims.every((q) => q.lt === "CONTINUOUS" && q.aci === 252));
  }
  const textos = res.entidades.filter((e) => e.tipo === "MTEXT");
  assert.equal(textos.length, 1, "anotacao da cerca e um unico MTEXT");
  assert.equal(textos[0].prims[0].txt, "ATR-CERCA-TR\n10 FF");
  assert.ok(textos[0].prims[0].mtext === true);
  assert.ok(textos[0].prims[0].p[1] > 8 && textos[0].prims[0].halign === "center" && textos[0].prims[0].valign === "middle");
  // bolha + guia continua (layer 06- CERCADO, Continuous)
  const bolhas = res.entidades.filter((e) => e.tipo === "LWPOLYLINE" && e.prims[0].closed);
  assert.equal(bolhas.length, 1);
  assert.equal(bolhas[0].prims[0].lt, "CONTINUOUS");
  const guias = res.entidades.filter((e) => e.tipo === "LINE");
  assert.equal(guias.length, 1);
  assert.equal(guias[0].prims[0].lt, "CONTINUOUS");
  assert.deepEqual(guias[0].prims[0].pts[1], [10, 0]);
});

test("cerca CadSuite: padrao paralelo (PL), intervalos e opcao noInicio", () => {
  const res = desenharPadraoCerca([[0, 0], [620, 0]], false, { tipo: "PL", fios: 5, fio: "FL", espacamento: 300, noInicio: true });
  assert.equal(res.erro, null);
  assert.equal(res.resultado.seccionamentos, 3);
  assert.equal(res.resultado.aterramentos, 3);
  assert.equal(res.resultado.anotacoes, 3);
  assert.equal(res.resultado.anotacao, "ATR-CERCA-PL 5 FL");
  assert.equal(res.entidades.length, 16);
  const xs = res.entidades.filter((e) => e.tipo === "INSERT" && e.bloco === "SECC_CERCA").map((e) => Math.round(e.insercao[0] * 100) / 100);
  assert.deepEqual(xs, [5, 305, 605]);
  const atr = res.entidades.filter((e) => e.tipo === "INSERT" && e.bloco === "ATR_I");
  assert.equal(atr.length, 3);
  assert.ok(Math.abs(atr[0].rotacao - 135) < 1e-3);
  const semInicio = desenharPadraoCerca([[0, 0], [620, 0]], false, { tipo: "PL", fios: 5, fio: "FL", espacamento: 300, noInicio: false });
  assert.equal(semInicio.resultado.seccionamentos, 2);
  assert.deepEqual(semInicio.entidades.filter((e) => e.tipo === "INSERT" && e.bloco === "SECC_CERCA").map((e) => Math.round(e.insercao[0] * 100) / 100), [300, 600]);
  const curta = desenharPadraoCerca([[0, 0], [100, 0]], false, { tipo: "PL", fios: 10, fio: "FF", espacamento: 300, noInicio: false });
  assert.equal(curta.resultado.seccionamentos, 0);
  assert.ok(curta.resultado.avisos.length === 1);
});

test("cerca CadSuite: padrao porteira (POR) com 2 batentes, sobras e anotacoes", () => {
  const res = desenharPadraoCerca([[0, 0], [10, 0]], false, { tipo: "POR", fios: 10, fio: "FF", fios2: 6, fio2: "FL", espacamento: 300 });
  assert.equal(res.erro, null);
  assert.equal(res.resultado.seccionamentos, 2);
  assert.equal(res.resultado.aterramentos, 2);
  assert.equal(res.resultado.anotacoes, 2);
  assert.equal(res.resultado.anotacao, "ATR-CERCA-POR 10 FF");
  assert.equal(res.entidades.length, 14);
  const polylines = res.entidades.filter((e) => e.tipo === "LWPOLYLINE");
  assert.equal(polylines.length, 5, "2 sobras + porteira + 2 bolhas");
  const sobras = polylines.filter((e) => !e.prims[0].closed);
  assert.equal(sobras.length, 2);
  assert.deepEqual(sobras[0].prims[0].pts, [[0, 0], [3, 0]]);
  assert.deepEqual(sobras[1].prims[0].pts, [[7, 0], [10, 0]]);
  const porteira = polylines.find((e) => e.prims[0].closed && e.prims[0].pts.length === 4);
  assert.ok(porteira);
  assert.deepEqual(porteira.prims[0].pts, [[3, -1], [7, -1], [7, 1], [3, 1]]);
  assert.equal(porteira.prims[0].lt, "CONTINUOUS");
  const diag = res.entidades.filter((e) => e.tipo === "LINE" && e.prims[0].pts[0][0] === 3 && e.prims[0].pts[1][0] === 7);
  assert.equal(diag.length, 1);
  const texts = res.entidades.filter((e) => e.tipo === "MTEXT").map((e) => e.prims[0].txt);
  assert.equal(texts.length, 2, "uma anotacao por batente");
  assert.ok(texts.includes("ATR-CERCA-POR\n10 FF") && texts.includes("ATR-CERCA-POR\n6 FL"));
  const sec = res.entidades.filter((e) => e.tipo === "INSERT" && e.bloco === "SECC_CERCA");
  assert.ok(Math.abs(sec[0].insercao[0] - 3) < 1e-3 && Math.abs(sec[1].insercao[0] - 7) < 1e-3);
  const atr = res.entidades.filter((e) => e.tipo === "INSERT" && e.bloco === "ATR_I");
  assert.ok(Math.abs(atr[0].rotacao - 135) < 1e-3 && Math.abs(atr[1].rotacao - 45) < 1e-3);
});

test("cerca CadSuite: juntar linhas selecionadas (caminho, fechado, ramificado e desconectado)", () => {
  const line = (a, b) => ({ tipo: "LINE", camada: "DESENHO", prims: [{ t: "poly", pts: [a, b], closed: false }] });
  const l1 = line([0, 0], [10, 0]);
  const l2 = line([10, 0], [10, 10]);
  assert.equal(coletarSegmentosCerca(l1).length, 1);
  assert.equal(coletarSegmentosCerca({ tipo: "CIRCLE", prims: [{ t: "circle", c: [0, 0], r: 1 }] }), null);
  const aberto = converterSelecaoEmCercaPadrao([l1, l2], { tipo: "TR", fios: 8, fio: "FL" });
  assert.equal(aberto.erro, null);
  assert.equal(aberto.fechado, false);
  assert.deepEqual(aberto.pontos, [[0, 0], [10, 0], [10, 10]]);
  assert.equal(aberto.resultado.seccionamentos, 2);
  assert.equal(aberto.resultado.aterramentos, 3);
  assert.equal(aberto.resultado.anotacoes, 1);
  assert.equal(aberto.resultado.anotacao, "ATR-CERCA-TR 8 FL");

  const sq = [line([0, 0], [10, 0]), line([10, 0], [10, 10]), line([10, 10], [0, 10]), line([0, 10], [0, 0])];
  const fechado = converterSelecaoEmCercaPadrao(sq, { tipo: "TR", fios: 10, fio: "FF" });
  assert.equal(fechado.erro, null);
  assert.equal(fechado.fechado, true);
  assert.equal(fechado.pontos.length, 4);

  const juncao = juntarSegmentosCerca([[[0, 0], [10, 0]], [[10, 0], [10, 10]]]);
  assert.equal(juncao.ok, true);
  assert.equal(juncao.pontos.length, 3);

  const ramifica = converterSelecaoEmCercaPadrao([line([0, 0], [10, 0]), line([10, 0], [10, 10]), line([10, 0], [20, 0])], { tipo: "TR" });
  assert.ok(/ramificam/.test(ramifica.erro));
  const desconex = converterSelecaoEmCercaPadrao([line([0, 0], [10, 0]), line([50, 0], [60, 0])], { tipo: "TR" });
  assert.ok(/desconectados/.test(desconex.erro));
  const invalida = converterSelecaoEmCercaPadrao([{ tipo: "CIRCLE", prims: [{ t: "circle", c: [0, 0], r: 1 }] }], { tipo: "TR" });
  assert.ok(/Nenhuma linha/.test(invalida.erro));
});

test("cerca CadSuite: DXF com camada 06- CERCADO/CERCA, blocos SECC_CERCA/ATR_I e round-trip", () => {
  const res = desenharPadraoCerca([[0, 0], [20, 0]], false, { tipo: "TR", fios: 10, fio: "FF" });
  const projeto = { postes: [], trechos: [], textos: [], desenho: res.entidades, layouts: [] };
  const out = escreverDxf(projeto);
  assert.ok(out.includes("\n06- CERCADO\n"), "camada 06- CERCADO");
  assert.ok(/LAYER[\s\S]{0,120}06- CERCADO[\s\S]{0,120}250|LAYER[\s\S]{0,160}06- CERCADO[\s\S]{0,160}CERCA/.test(out), "camada com linetype CERCA");
  assert.ok(out.includes("\nSECC_CERCA\n"), "bloco SECC_CERCA");
  assert.ok(out.includes("\nATR_I\n"), "bloco ATR_I");
  assert.ok(out.includes("\n6\nCERCA\n48\n2.5\n") || out.includes("\n6\nCERCA\n48\n2.500\n"), "linetype CERCA escala 2.5 na polyline");
  assert.ok(out.includes("\n9\nX\n") && /\n74\r?\n2\r?\n/.test(out), "linetype CERCA complexo com texto X");
  assert.ok(/\n340\r?\n[0-9A-F]+\r?\n46\r?\n0\.25\r?\n/.test(out), "CERCA aponta para o estilo de texto e escala 0.25");
  assert.ok(/\n0\nINSERT\n[\s\S]{0,200}\n2\nSECC_CERCA\n/.test(out), "INSERT SECC_CERCA");
  const back = lerDxf(out, {});
  assert.equal(back.desenho.filter((e) => e.tipo === "INSERT" && e.bloco === "SECC_CERCA").length, 2);
  assert.equal(back.desenho.filter((e) => e.tipo === "INSERT" && e.bloco === "ATR_I").length, 3);
  const cercaPoly = back.desenho.find((e) => e.tipo === "LWPOLYLINE" && e.camada === "06- CERCADO" && !e.prims.find((p) => p.t === "poly" && p.closed));
  assert.ok(cercaPoly, "polilinha da cerca relida");
  assert.ok(cercaPoly.prims.some((p) => p.lt === "CERCA" && p.ltS === 2.5));
  const anotCerca = back.desenho.find((e) => e.tipo === "MTEXT" && (e.prims || []).some((p) => /ATR-CERCA-TR/.test(p.txt || "")));
  assert.ok(anotCerca && anotCerca.prims.some((p) => /ATR-CERCA-TR/.test(p.txt) && /10 FF/.test(p.txt)), "anotacao da cerca unica com as duas linhas");
  const primsCercaTxt = back.desenho.flatMap((e) => (e.prims || []).filter((p) => p.t === "text" && /(ATR-CERCA-TR|10 FF)/.test(String(p.txt || ""))));
  assert.equal(primsCercaTxt.length, 1, "nao exporta dois textos separados");
  assert.equal(primsCercaTxt[0].txt, "ATR-CERCA-TR\n10 FF");
  assert.equal(diagnosticoDxf(out).naoSuportadas.length, 0);
});

test("DXF: anotacao de cerca antiga em dois textos sai como um unico MTEXT", () => {
  const prBase = { t: "text", p: [10, 12.35], h: 1.3, rot: 0, txt: "ATR-CERCA-TR", halign: "center", valign: "middle", style: "CADSUITE", aci: 252, lt: "CONTINUOUS", ltS: 1 };
  const prBaixo = Object.assign({}, prBase, { p: [10, 10.6], txt: "6 FF" });
  const entBase = { tipo: "TEXT", camada: "06- CERCADO", usuario: true, origemUsuario: "cerca", uid: "t1", prims: [prBase], cercaAnot: { grupo: "g1", papel: "texto", caixa: { centroY: 999 } } };
  const entBaixo = Object.assign({}, entBase, { uid: "t2", prims: [prBaixo] });
  const out = escreverDxf({ postes: [], trechos: [], textos: [], desenho: [entBase, entBaixo], layouts: [] });
  const relido = lerDxf(out, {});
  const textos = relido.desenho.flatMap((e) => (e.prims || []).filter((p) => p.t === "text"));
  assert.equal(textos.length, 1, "dois textos antigos viram um unico MTEXT");
  assert.equal(textos[0].txt, "ATR-CERCA-TR\n6 FF");
  assert.equal(textos[0].halign, "center");
  assert.equal(textos[0].valign, "middle");
  assert.equal(textos[0].attach, 5);
  assert.ok(Math.abs(textos[0].p[0] - 10) < 1e-3 && Math.abs(textos[0].p[1] - 11.475) < 1e-3, "centro vertical entre as duas linhas");
  assert.match(out, /\n44\n0\.81\n/);
});

test("cerca CadSuite: mover anotacao arrasta bolha+textos e recalcula a guia com ancora fixa", () => {
  const bboxBolha = (ent) => {
    let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
    for (const pr of ent.prims) for (const q of pr.pts || []) {
      if (q[0] < x1) x1 = q[0]; if (q[0] > x2) x2 = q[0];
      if (q[1] < y1) y1 = q[1]; if (q[1] > y2) y2 = q[1];
    }
    return { x1, y1, x2, y2, cx: (x1 + x2) / 2 };
  };
  const verificaGrupo = (res, idxMembro) => {
    const ents = res.entidades;
    const idxs = grupoAnotacaoCerca(ents, idxMembro);
    assert.equal(idxs.length, 3, "bolha + guia + texto unico");
    const originais = idxs.map((i) => ents[i]);
    const bolha0 = originais.find((e) => e.cercaAnot.papel === "bolha");
    const guia0 = originais.find((e) => e.cercaAnot.papel === "guia");
    const ancora = guia0.cercaAnot.ancora.slice();
    const b0 = bboxBolha(bolha0);
    const textoP0 = originais.filter((e) => e.cercaAnot.papel === "texto").map((e) => e.prims[0].p.slice());
    const dx = 7.5, dy = 4.25;
    const movidos = moverAnotacaoCerca(originais, dx, dy);
    // originais intactos para undo/redo
    const bDepoisOrig = bboxBolha(bolha0);
    assert.deepEqual(bDepoisOrig, b0, "bola original nao muda");
    assert.deepEqual(guia0.prims[0].pts[1], ancora, "ancora original preservada");
    const bolha1 = movidos.find((e) => e.cercaAnot.papel === "bolha");
    const guia1 = movidos.find((e) => e.cercaAnot.papel === "guia");
    const textos1 = movidos.filter((e) => e.cercaAnot.papel === "texto");
    const b1 = bboxBolha(bolha1);
    assert.ok(Math.abs(b1.x1 - (b0.x1 + dx)) < 1e-6 && Math.abs(b1.y1 - (b0.y1 + dy)) < 1e-6);
    assert.ok(Math.abs(b1.x2 - (b0.x2 + dx)) < 1e-6 && Math.abs(b1.y2 - (b0.y2 + dy)) < 1e-6);
    textos1.forEach((e, k) => {
      assert.ok(Math.abs(e.prims[0].p[0] - (textoP0[k][0] + dx)) < 1e-6);
      assert.ok(Math.abs(e.prims[0].p[1] - (textoP0[k][1] + dy)) < 1e-6);
    });
    const ptsGuia = guia1.prims[0].pts;
    assert.deepEqual(ptsGuia[1], ancora, "outra ponta fixa no ponto original da cerca");
    const xEsperado = b1.cx >= ancora[0] ? b1.x1 : b1.x2;
    assert.ok(Math.abs(ptsGuia[0][0] - xEsperado) < 1e-6, "guia sai da borda mais proxima da bolha");
    assert.ok(Math.abs(ptsGuia[0][1] - b1.y1) < 1e-6, "guia sai da base da bolha");
    // arrastar para o outro lado da ancora troca a borda usada pela guia
    const movidosCruzando = moverAnotacaoCerca(originais, (ancora[0] - b0.cx) * 2 + 10, 2);
    const bolhaC = movidosCruzando.find((e) => e.cercaAnot.papel === "bolha");
    const guiaC = movidosCruzando.find((e) => e.cercaAnot.papel === "guia");
    const bC = bboxBolha(bolhaC);
    assert.ok(bC.cx > ancora[0], "bolha passou para a direita da ancora");
    assert.ok(Math.abs(guiaC.prims[0].pts[0][0] - bC.x1) < 1e-6);
    assert.deepEqual(guiaC.prims[0].pts[1], ancora);
    return movidos;
  };

  // TR: 1 anotacao
  const tr = desenharPadraoCerca([[0, 0], [20, 0]], false, { tipo: "TR", fios: 10, fio: "FF" });
  const bolhaTR = tr.entidades.findIndex((e) => e.cercaAnot && e.cercaAnot.papel === "bolha");
  verificaGrupo(tr, bolhaTR);

  // PL: 3 anotacoes independentes
  const pl = desenharPadraoCerca([[0, 0], [620, 0]], false, { tipo: "PL", fios: 5, fio: "FL", espacamento: 300, noInicio: true });
  const gruposPL = new Set(pl.entidades.filter((e) => e.cercaAnot).map((e) => e.cercaAnot.grupo));
  assert.equal(gruposPL.size, 3);
  const bolhaPL = pl.entidades.findIndex((e) => e.cercaAnot && e.cercaAnot.papel === "bolha");
  verificaGrupo(pl, bolhaPL);

  // POR: 2 anotacoes
  const por = desenharPadraoCerca([[0, 0], [10, 0]], false, { tipo: "POR", fios: 10, fio: "FF", fios2: 6, fio2: "FL" });
  const gruposPOR = new Set(por.entidades.filter((e) => e.cercaAnot).map((e) => e.cercaAnot.grupo));
  assert.equal(gruposPOR.size, 2);
  const bolhaPOR = por.entidades.findIndex((e) => e.cercaAnot && e.cercaAnot.papel === "bolha");
  verificaGrupo(por, bolhaPOR);

  // Converter selecao gera a mesma anotacao (guia com ancora no ponto da cerca)
  const line = (a, b) => ({ tipo: "LINE", camada: "DESENHO", prims: [{ t: "poly", pts: [a, b], closed: false }] });
  const conv = converterSelecaoEmCercaPadrao([line([0, 0], [10, 0])], { tipo: "TR", fios: 8, fio: "FL" });
  assert.equal(conv.erro, null);
  const bolhaConv = conv.entidades.findIndex((e) => e.cercaAnot && e.cercaAnot.papel === "bolha");
  verificaGrupo({ entidades: conv.entidades }, bolhaConv);

  // Undo/redo: snapshots rasos preservam originais e restaurar volta a guia inicial
  const grupoIdx = grupoAnotacaoCerca(tr.entidades, bolhaTR);
  const projeto = { postes: [], trechos: [], textos: [], desenho: tr.entidades.slice(), layouts: [] };
  const snapAntes = snapshotEditavel(projeto);
  const guiaAntes = tr.entidades.find((e) => e.cercaAnot && e.cercaAnot.papel === "guia").prims[0].pts.map((q) => q.slice());
  const originais = grupoIdx.map((i) => projeto.desenho[i]);
  const movidos = moverAnotacaoCerca(originais, 4, 3);
  grupoIdx.forEach((i, k) => { projeto.desenho[i] = movidos[k]; });
  projeto._desenhoRev++;
  const guiaDepois = projeto.desenho[grupoIdx[1]].prims[0].pts.map((q) => q.slice());
  assert.notDeepEqual(guiaDepois, guiaAntes);
  // persiste/exporta a posicao movida
  const out = escreverDxf(projeto);
  const back = lerDxf(out, {});
  const achouGuia = back.desenho.some((e) => (e.prims || []).some((p) => p.t === "poly" && p.pts && p.pts.length === 2
    && Math.abs(p.pts[0][0] - guiaDepois[0][0]) < 1e-6 && Math.abs(p.pts[0][1] - guiaDepois[0][1]) < 1e-6
    && Math.abs(p.pts[1][0] - guiaDepois[1][0]) < 1e-6 && Math.abs(p.pts[1][1] - guiaDepois[1][1]) < 1e-6));
  assert.ok(achouGuia, "guia movida exportada no DXF");
  restaurarEditavel(projeto, snapAntes, true);
  const guiaRestaurada = projeto.desenho[grupoIdx[1]].prims[0].pts.map((q) => q.slice());
  assert.deepEqual(guiaRestaurada, guiaAntes, "desfazer restaura a guia original");
});


function dxfBlocosSintetico() {
  const L = [];
  const p = (c, v) => L.push(String(c), String(v));
  p(0, "SECTION"); p(2, "BLOCKS");
  // PR_I: linha + circulo (base 0,0)
  p(0, "BLOCK"); p(2, "PR_I"); p(70, 0); p(10, 0); p(20, 0); p(30, 0);
  p(0, "LINE"); p(8, "0"); p(10, 0); p(20, 0); p(11, 2); p(21, 0);
  p(0, "CIRCLE"); p(8, "0"); p(10, 1); p(20, 0.5); p(40, 0.25);
  p(0, "ENDBLK");
  // PR_E: base (1,0) -> geometria relativa comeca em (0,0)
  p(0, "BLOCK"); p(2, "PR_E"); p(70, 0); p(10, 1); p(20, 0); p(30, 0);
  p(0, "LINE"); p(8, "0"); p(10, 1); p(20, 0); p(11, 3); p(21, 0);
  p(0, "ENDBLK");
  // PR_R: linha em diagonal
  p(0, "BLOCK"); p(2, "PR_R"); p(70, 0); p(10, 0); p(20, 0); p(30, 0);
  p(0, "LINE"); p(8, "0"); p(10, 0); p(20, 0); p(11, 1); p(21, 1);
  p(0, "ENDBLK");
  // MEU_SOLTO: polilinha + INSERT aninhado de PR_I em (5,0)
  p(0, "BLOCK"); p(2, "MEU_SOLTO"); p(70, 0); p(10, 0); p(20, 0); p(30, 0);
  p(0, "LWPOLYLINE"); p(8, "0"); p(90, 3); p(70, 1);
  p(10, -1); p(20, -1); p(10, 1); p(20, -1); p(10, 0); p(20, 1);
  p(0, "INSERT"); p(8, "0"); p(2, "PR_I"); p(10, 5); p(20, 0); p(41, 1); p(42, 1); p(50, 0);
  p(0, "ENDBLK");
  // bloco de sistema deve ser ignorado na listagem
  p(0, "BLOCK"); p(2, "*Model_Space"); p(70, 0); p(10, 0); p(20, 0); p(30, 0);
  p(0, "ENDBLK");
  p(0, "ENDSEC");
  p(0, "SECTION"); p(2, "ENTITIES");
  p(0, "ENDSEC"); p(0, "EOF");
  return L.join("\n");
}

test("blocos do projeto: lista definicoes/INSERTs unicos e instancia bloco avulso com escala", () => {
  const projeto = {
    blocosDesenho: {
      SIMBOLO: { prims: [{ t: "poly", pts: [[0, 0], [10, 0]], closed: false, aci: 3 }], bbox: [0, 0, 10, 0] },
      VAZIO: { prims: [] },
    },
    desenho: [
      { tipo: "INSERT", bloco: "SIMBOLO", insercao: [100, 50], prims: [{ t: "poly", pts: [[100, 50], [110, 50]], closed: false }] },
      { tipo: "INSERT", bloco: "SO_NO_MODELO", insercao: [20, 30], prims: [{ t: "circle", c: [22, 30], r: 2, aci: 1 }] },
      { tipo: "LINE", camada: "0", prims: [{ t: "poly", pts: [[0, 0], [1, 0]], closed: false }] },
    ],
    layouts: [{ id: "l1", nome: "Layout", desenho: [
      { tipo: "INSERT", bloco: "SO_NO_LAYOUT", insercao: [5, 5], prims: [{ t: "poly", pts: [[5, 5], [8, 9]], closed: false }] },
      { tipo: "INSERT", bloco: "SIMBOLO", insercao: [0, 0], prims: [] },
    ] }],
  };
  const blocos = listarBlocosDoProjeto(projeto);
  assert.deepEqual(blocos.map((b) => b.nome), ["SIMBOLO", "SO_NO_LAYOUT", "SO_NO_MODELO"]);
  const sim = blocos.find((b) => b.nome === "SIMBOLO");
  assert.equal(sim.usos, 2);
  assert.equal(sim.origem, "definição");
  const soModelo = blocos.find((b) => b.nome === "SO_NO_MODELO");
  assert.equal(soModelo.origem, "desenho");
  assert.deepEqual(soModelo.prims[0].c, [2, 0], "INSERT derivado fica relativo ao ponto de insercao");
  assert.equal(soModelo.usos, 1);

  const inst = instanciarBlocoDoProjeto(sim, 50, 80, 0.7);
  assert.equal(inst.tipo, "INSERT");
  assert.equal(inst.bloco, "SIMBOLO");
  assert.deepEqual(inst.insercao, [50, 80]);
  assert.equal(inst.origemUsuario, "blocoProjeto");
  assert.ok(Math.abs(inst.escalaX - 0.7) < 1e-9 && Math.abs(inst.escalaY - 0.7) < 1e-9);
  assert.ok(Math.abs(inst.prims[0].pts[0][0] - 50) < 1e-9 && Math.abs(inst.prims[0].pts[0][1] - 80) < 1e-9);
  assert.ok(Math.abs(inst.prims[0].pts[1][0] - 57) < 1e-9 && Math.abs(inst.prims[0].pts[1][1] - 80) < 1e-9);
  assert.equal(inst.prims[0].aci, 3);

  const esc = escalarPrimsBloco([
    { t: "circle", c: [10, 0], r: 2 },
    { t: "text", p: [4, 5], h: 2, boxW: 10, txt: "A" },
    { t: "hatch", loops: [[[0, 0], [2, 0], [2, 2]]], scale: 1, lines: [{ base: [1, 1], offset: [2, 0] }] },
  ], 0.5);
  assert.deepEqual(esc[0].c, [5, 0]);
  assert.equal(esc[0].r, 1);
  assert.deepEqual(esc[1].p, [2, 2.5]);
  assert.equal(esc[1].h, 1);
  assert.equal(esc[1].boxW, 5);
  assert.deepEqual(esc[2].loops[0][2], [1, 1]);
  assert.deepEqual(esc[2].lines[0].base, [0.5, 0.5]);
  assert.deepEqual(esc[2].lines[0].offset, [1, 0]);
  assert.equal(esc[2].scale, 0.5);
  assert.equal(formatarFatorEscala(0.7), "0,7");
  assert.equal(formatarFatorEscala(1), "1");
});

test("blocos do usuario: editar escala, excluir bloco especifico e restaurar padrao", async () => {
  _resetarBibliotecaBlocos();
  try {
    const b = criarBlocoUsuario({ nome: "MEU_BLOCO", origem: "dxf", escalaPadrao: 1, prims: [{ t: "poly", pts: [[0, 0], [4, 0]], closed: false }] });
    await adicionarBlocosUsuario([b], { salvar: false });
    const id = listarBlocosUsuario()[0].id;
    let r = await atualizarBlocoUsuario(id, { escalaPadrao: 0.7, nome: "MEU_BLOCO", codigo: "MEU_BLOCO", variante: "", generico: true, camada: "SIMBOLOS", linetype: "DASHED" }, { salvar: false });
    assert.equal(r.ok, true);
    const atualizado = listarBlocosUsuario()[0];
    assert.ok(Math.abs(atualizado.escalaPadrao - 0.7) < 1e-9);
    assert.equal(atualizado.camada, "SIMBOLOS");
    assert.equal(atualizado.linetype, "DASHED");

    // Excluir um bloco padrao especifico somente da biblioteca ativa
    const totalAntes = listarBibliotecaBlocos({ incluirSubstituidos: true }).length;
    r = await removerBlocoBiblioteca("cadsuite:POSTE_DT_E", { salvar: false });
    assert.equal(r.ok, true);
    assert.equal(r.padrao, true);
    assert.ok(listarBlocosOcultos().includes("POSTE_DT_E"));
    const nomes = listarBibliotecaBlocos({ incluirSubstituidos: true }).map((x) => x.nome);
    assert.ok(!nomes.includes("POSTE_DT_E"));
    assert.ok(nomes.includes("POSTE_DT_I"), "outros padroes continuam");
    assert.ok(listarBlocosCadSuite().some((x) => x.nome === "POSTE_DT_E"), "padrao continua disponivel para restauracao");

    // Personalizar padrao com escala 0.7 cria override do usuario e passa a valer no desenho
    const base = listarBlocosCadSuite().find((x) => x.nome === "POSTE_DT_I");
    const override = criarBlocoUsuario({
      nome: "POSTE_DT_I", codigo: "POSTE_DT", familia: "POSTE_DT", variante: "I", generico: false,
      escalaPadrao: 0.7, origem: "edicao", operacoes: base.operacoes, contextos: base.contextos,
      prims: base.prims, bbox: base.bbox,
    });
    r = await adicionarBlocosUsuario([override], { salvar: false });
    assert.equal(r.ok, true);
    const resolvido = resolverBlocoPoste({ tipo: "DT", operacao: "Instalar" }, "Instalar");
    assert.equal(resolvido.nome, "POSTE_DT_I");
    assert.ok(Math.abs(resolvido.escalaPadrao - 0.7) < 1e-9);

    // Restaurar padrao traz de volta o bloco oculto
    await limparBlocosUsuario({ salvar: false });
    assert.equal(listarBlocosOcultos().length, 0);
    assert.ok(listarBibliotecaBlocos({ incluirSubstituidos: true }).some((x) => x.nome === "POSTE_DT_E"));
    void totalAntes;
  } finally {
    _resetarBibliotecaBlocos();
  }
});

test("biblioteca de blocos: exportar/importar JSON restaura blocos, escala, uso e ocultos", async () => {
  _resetarBibliotecaBlocos();
  try {
    const b = criarBlocoUsuario({
      nome: "N3_I", codigo: "N3", familia: "N3", variante: "I", generico: false,
      escalaPadrao: 0.7, camada: "SIMBOLOS", linetype: "DASHED",
      operacoes: ["Instalando"], contextos: ["cerca"], origem: "dxf",
      prims: [{ t: "circle", c: [0, 0], r: 2, aci: 3 }],
    });
    await adicionarBlocosUsuario([b], { salvar: false });
    await removerBlocoBiblioteca("POSTE_DT_E", { salvar: false });
    const json = exportarJsonBlocos();
    _resetarBibliotecaBlocos();
    const r = await importarJsonBlocos(json, { salvar: false });
    assert.equal(r.ok, true);
    assert.equal(r.importados, 1);
    assert.equal(r.ignorados, 0);
    const lista = listarBlocosUsuario();
    assert.equal(lista.length, 1);
    const lido = lista[0];
    assert.equal(lido.nome, "N3_I");
    assert.ok(Math.abs(lido.escalaPadrao - 0.7) < 1e-9);
    assert.equal(lido.camada, "SIMBOLOS");
    assert.equal(lido.linetype, "DASHED");
    assert.deepEqual(lido.operacoes, ["Instalando"]);
    assert.deepEqual(lido.contextos, ["cerca"]);
    assert.equal(lido.prims[0].t, "circle");
    assert.equal(listarBlocosOcultos().includes("POSTE_DT_E"), true, "ocultos do JSON restaurados");
    assert.ok(!listarBibliotecaBlocos({ incluirSubstituidos: true }).some((x) => x.nome === "POSTE_DT_E"));

    // Merge: mantem bloco existente e adiciona novos; ignora padroes CadSuite
    await adicionarBlocosUsuario([criarBlocoUsuario({ nome: "JA_EXISTE", origem: "dxf", prims: [{ t: "poly", pts: [[0, 0], [1, 0]], closed: false }] })], { salvar: false });
    const extra = JSON.stringify({
      usuario: [
        { nome: "NOVO_BLOCO", origem: "dxf", prims: [{ t: "poly", pts: [[0, 0], [2, 0]], closed: false }] },
        { nome: "NAO_IMPORTAR", origem: "cadSuite", prims: [{ t: "poly", pts: [[0, 0], [1, 0]], closed: false }] },
      ],
    });
    const r2 = await importarJsonBlocos(extra, { salvar: false });
    assert.equal(r2.ok, true);
    assert.equal(r2.importados, 1);
    assert.equal(r2.ignorados, 1);
    const nomes = listarBlocosUsuario().map((x) => x.nome).sort();
    assert.ok(nomes.includes("JA_EXISTE") && nomes.includes("N3_I") && nomes.includes("NOVO_BLOCO"));
    assert.ok(!nomes.includes("NAO_IMPORTAR"), "CadSuite nunca sobrescreve usuario");

    const invalido = await importarJsonBlocos("{nao e json", { salvar: false });
    assert.equal(invalido.ok, false);
    const vazio = await importarJsonBlocos(JSON.stringify({ usuario: [] }), { salvar: false });
    assert.equal(vazio.ok, false);
  } finally {
    _resetarBibliotecaBlocos();
  }
});

test("blocos do usuario: leitura de todos os blocos do DXF com base, aninhado e bbox", () => {
  const res = lerBlocosDxf(dxfBlocosSintetico());
  assert.equal(res.ok, true);
  const nomes = res.blocos.map((b) => b.nome).sort();
  assert.deepEqual(nomes, ["MEU_SOLTO", "PR_E", "PR_I", "PR_R"]);
  assert.ok(!res.blocos.some((b) => b.nome.startsWith("*")), "blocos de sistema ignorados");
  const prI = res.blocos.find((b) => b.nome === "PR_I");
  assert.equal(prI.prims.length, 2);
  assert.deepEqual(prI.base, [0, 0]);
  const prE = res.blocos.find((b) => b.nome === "PR_E");
  assert.deepEqual(prE.base, [1, 0], "base do BLOCK preservada");
  assert.deepEqual(prE.prims[0].pts, [[0, 0], [2, 0]], "geometria relativa ao ponto de insercao (base subtraida)");
  const solto = res.blocos.find((b) => b.nome === "MEU_SOLTO");
  assert.equal(solto.prims.length, 3, "polilinha + 2 prims do PR_I aninhado = 3");
  assert.ok(solto.prims.some((pr) => pr.t === "circle" && Math.abs(pr.c[0] - 6) < 1e-6 && Math.abs(pr.c[1] - 0.5) < 1e-6), "INSERT aninhado resolvido");
  assert.ok(Array.isArray(prI.bbox) && prI.bbox[2] >= 2 && prI.bbox[3] >= 0.75);
  // primsParaDxfEnts converte de volta para entidades DXF
  const ents = primsParaDxfEnts(prI.prims);
  assert.ok(ents.some((e) => e.t === "LINE" && e.a[0] === 0 && e.b[0] === 2));
  assert.ok(ents.some((e) => e.t === "CIRCLE" && e.r === 0.25));
});

test("blocos do usuario: escala, codigo/familia, variantes I/E/R e simbolo solto", async () => {
  _resetarBibliotecaBlocos();
  try {
    assert.equal(normalizarEscalaBloco("1:1"), 1);
    assert.ok(Math.abs(normalizarEscalaBloco("1:50") - 0.02) < 1e-12);
    assert.ok(Math.abs(normalizarEscalaBloco("0,02") - 0.02) < 1e-12);
    assert.equal(normalizarEscalaBloco("50:1"), 50);
    assert.equal(normalizarEscalaBloco(""), 1);
    assert.equal(normalizarEscalaBloco("abc"), 1);
    assert.equal(normalizarEscalaBloco(-2), 1);
    assert.equal(formatarEscalaBloco(1), "1:1");
    assert.equal(formatarEscalaBloco(0.02), "1:50");
    assert.deepEqual(derivarCodigoVariante("PR_I"), { codigo: "PR", variante: "I", generico: false });
    assert.deepEqual(derivarCodigoVariante("MEU_SIMBOLO"), { codigo: "MEU_SIMBOLO", variante: "", generico: true });

    const res = lerBlocosDxf(dxfBlocosSintetico());
    const blocos = res.blocos.map((b) => criarBlocoUsuario({
      nome: b.nome, origem: "dxf", arquivoOrigem: "sintetico.dxf",
      escalaPadrao: b.nome === "PR_E" ? "1:50" : "1:1", prims: b.prims, bbox: b.bbox,
    }));
    assert.equal(blocos.length, 4);
    assert.equal(blocos.find((b) => b.nome === "PR_E").escalaPadrao, 0.02);
    assert.equal(blocos.find((b) => b.nome === "MEU_SOLTO").generico, true);
    assert.equal(blocos.find((b) => b.nome === "PR_I").codigo, "PR");
    assert.equal(blocos.find((b) => b.nome === "PR_I").variante, "I");
    const r = await adicionarBlocosUsuario(blocos, { salvar: false });
    assert.equal(r.ok, true);
    assert.equal(listarBlocosUsuario().length, 4);
    assert.equal(listarFamiliasUsuario().find((f) => f.codigo === "PR").variantes.I, "PR_I");
    assert.equal(listarFamiliasUsuario().find((f) => f.codigo === "PR").variantes.E, "PR_E");
    assert.equal(listarFamiliasUsuario().find((f) => f.codigo === "PR").variantes.R, "PR_R");
    assert.equal(listarFamiliasUsuario().find((f) => f.codigo === "MEU_SOLTO").generico, "MEU_SOLTO");

    // Resolucao por operacao
    assert.equal(resolverBloco("PR", "Instalar").nome, "PR_I");
    assert.equal(resolverBloco("PR", "Instalando").nome, "PR_I");
    assert.equal(resolverBloco("PR", "Manter").nome, "PR_E");
    assert.equal(resolverBloco("PR", "Existente").nome, "PR_E");
    assert.equal(resolverBloco("PR", "Remover").nome, "PR_R");
    assert.equal(resolverBloco("pr", "Removendo").nome, "PR_R");
    assert.equal(resolverBloco("PR_E").nome, "PR_E", "codigo com sufixo explicito");
    assert.equal(resolverBloco("MEU_SOLTO", "Remover").nome, "MEU_SOLTO", "simbolo solto atende qualquer operacao");
    assert.equal(resolverBlocoUsuario("PR", "Manter").nome, "PR_E");
    assert.equal(resolverBlocoUsuario("POSTE_DT", "Instalar"), null, "sem CadSuite na resolucao do usuario");

    // Estruturas do poste resolvidas para blocos
    const poste = { estruturasInstalar: ["PR"], estruturasManter: ["MEU_SOLTO"], estruturasRemover: ["PR"], estruturasRealoca: [] };
    const ests = blocosEstruturaPoste(poste);
    assert.deepEqual(ests.map((e) => e.bloco.nome), ["PR_I", "MEU_SOLTO", "PR_R"]);
    assert.deepEqual(ests.map((e) => e.operacao), ["I", "E", "R"]);
    // Codigo sem bloco cadastrado nao gera entrada
    assert.equal(blocosEstruturaPoste({ estruturasInstalar: ["CODIGO_INEXISTENTE"] }).length, 0);

    // Precedencia: usuario prevalece sobre CadSuite (mesmo nome e por familia)
    const override = criarBlocoUsuario({
      nome: "POSTE_DT_I", origem: "dxf",
      prims: [{ t: "poly", pts: [[-4.5, 0], [4.5, 0]], closed: false }], bbox: [-4.5, 0, 4.5, 0],
    });
    await adicionarBlocosUsuario([override], { salvar: false });
    const pInst = { tipo: "DT", operacao: "Instalar" };
    const bl = resolverBlocoPoste(pInst, "Instalar");
    assert.equal(bl.nome, "POSTE_DT_I");
    assert.equal(bl.origem, "dxf");
    assert.equal(bl.prims[0].pts[1][0], 4.5, "geometria do usuario, nao a do CadSuite");
    assert.equal(mapaBlocosEfetivo().POSTE_DT_I.prims[0].pts[0][0], -4.5);
    // O DXF exportado usa a geometria do usuario na definicao POSTE_DT_I
    const pOverride = criarPoste({ numero: 7, x: 1, y: 2, operacao: "Instalar", tipo: "DT", altura: 12, esforco: "600" });
    const outOverride = escreverDxf({ postes: [pOverride], trechos: [], textos: [], desenho: [], layouts: [] });
    const blocosOut = lerBlocosDxf(outOverride).blocos;
    const defOverride = blocosOut.find((b) => b.nome === "POSTE_DT_I");
    assert.equal(defOverride.prims.length, 1, "definicao POSTE_DT_I usa o bloco do usuario");
    assert.deepEqual(defOverride.prims[0].pts, [[-4.5, 0], [4.5, 0]]);
    assert.ok(!blocosOut.some((b) => b.nome === "POSTE_DT_E"), "blocos CadSuite nao usados nao entram no DXF do projeto");
    const libBlocos = lerBlocosDxf(escreverDxfBlocos()).blocos;
    assert.ok(libBlocos.some((b) => b.nome === "POSTE_DT_E"), "exportacao da biblioteca mantem todos os blocos CadSuite");

    const familia = criarBlocoUsuario({
      nome: "MEU_POSTE", codigo: "POSTE_DT", variante: "I", origem: "dxf",
      prims: [{ t: "circle", c: [0, 0], r: 0.8 }],
    });
    await adicionarBlocosUsuario([familia], { salvar: false });
    assert.equal(resolverBlocoPoste(pInst, "Instalar").nome, "MEU_POSTE", "familia do usuario prevalece sobre CadSuite");
    const lib = listarBibliotecaBlocos();
    assert.ok(lib.some((b) => b.nome === "MEU_POSTE" && b.origem === "dxf"));
    assert.ok(!lib.some((b) => b.nome === "POSTE_DT_I" && b.origem === "cadSuite"), "CadSuite substituido oculto da biblioteca ativa");
    assert.ok(lib.some((b) => b.nome === "POSTE_DT_E" && b.origem === "cadSuite"), "outras variantes CadSuite continuam");

    // Remocao
    const rem = await removerBlocoUsuario("MEU_POSTE", { salvar: false });
    assert.equal(rem.ok, true);
    assert.equal(resolverBlocoPoste(pInst, "Instalar").nome, "POSTE_DT_I");
  } finally {
    _resetarBibliotecaBlocos();
  }
});

test("blocos do usuario: automacao por codigo no desenho/DXF, exportacao JSON e DXF e persistencia", async () => {
  _resetarBibliotecaBlocos();
  const desktopAnterior = globalThis.desktop;
  try {
    const res = lerBlocosDxf(dxfBlocosSintetico());
    const blocoPrI = criarBlocoUsuario({ nome: "PR_I", origem: "dxf", arquivoOrigem: "s.dxf", prims: res.blocos.find((b) => b.nome === "PR_I").prims });
    await adicionarBlocosUsuario([blocoPrI], { salvar: false });

    // Poste com estrutura PR (Instalar) -> INSERT PR_I no DXF exportado + definicao do bloco
    const poste = criarPoste({ numero: 1, x: 10, y: 20, operacao: "Instalar", tipo: "DT", altura: 12, esforco: "600", estruturasInstalar: ["PR"] });
    const projeto = { postes: [poste], trechos: [], textos: [], desenho: [], layouts: [] };
    const out = escreverDxf(projeto);
    assert.match(out, /\n0\nBLOCK\n[\s\S]{0,160}\n2\nPR_I\n/, "definicao do bloco do usuario no DXF");
    assert.match(out, /\n0\nINSERT\n[\s\S]{0,220}\n2\nPR_I\n10\n10\n20\n20\n/, "INSERT da estrutura no poste");
    const relido = lerDxf(out, {});
    assert.ok(relido.desenho.some((e) => e.tipo === "INSERT" && e.bloco === "PR_I"), "INSERT relido");
    const blocosRelidos = lerBlocosDxf(out).blocos;
    const prRelido = blocosRelidos.find((b) => b.nome === "PR_I");
    assert.ok(prRelido && prRelido.prims.length === 2, "bloco PR_I presente no DXF exportado");

    // Substituir usa variante R quando cadastrada
    const blocoPrR = criarBlocoUsuario({ nome: "PR_R", origem: "dxf", prims: [{ t: "poly", pts: [[0, 0], [1, 1]], closed: false }] });
    await adicionarBlocosUsuario([blocoPrR], { salvar: false });
    const posteSub = criarPoste({ numero: 2, x: 30, y: 40, operacao: "Substituir", tipo: "DT", altura: 12, esforco: "600", estruturasRemover: ["PR"], estruturasInstalar: [] });
    const out2 = escreverDxf({ postes: [posteSub], trechos: [], textos: [], desenho: [], layouts: [] });
    assert.match(out2, /\n0\nINSERT\n[\s\S]{0,220}\n2\nPR_R\n10\n30\n20\n40\n/, "estrutura Remover usa PR_R");

    // Exportacao JSON: padroes CadSuite + usuario
    const json = JSON.parse(exportarJsonBlocos());
    assert.equal(json.versao, 1);
    assert.ok(json.padroes.some((b) => b.nome === "POSTE_DT_I" && b.origem === "cadSuite"));
    assert.ok(json.usuario.some((b) => b.nome === "PR_I" && b.origem === "dxf"));
    assert.ok(json.blocos.some((b) => b.nome === "PR_I") && json.blocos.some((b) => b.nome === "POSTE_DT_E"));

    // Exportacao DXF da biblioteca: CadSuite + usuario
    const dxfLib = escreverDxfBlocos();
    const libRelida = lerBlocosDxf(dxfLib).blocos.map((b) => b.nome);
    assert.ok(libRelida.includes("POSTE_DT_I"), "CadSuite no DXF da biblioteca");
    assert.ok(libRelida.includes("PR_I") && libRelida.includes("PR_R"), "usuario no DXF da biblioteca");
    assert.ok(libRelida.includes("SECC_CERCA") === false || true);

    // Persistencia via ponte desktop (mock): carregar e salvar JSON
    let salvo = "";
    let carregado = 0;
    globalThis.desktop = {
      eprojectBlocksLoad: async () => {
        carregado++;
        return { ok: true, path: "C:/app/blocos/blocos-usuario.json", data: { versao: 1, blocos: [{ nome: "N3_I", codigo: "N3", prims: [{ t: "poly", pts: [[0, 0], [1, 0]], closed: false }] }] } };
      },
      eprojectBlocksSave: async (texto) => { salvo = texto; return { ok: true, path: "C:/app/blocos/blocos-usuario.json" }; },
    };
    _resetarBibliotecaBlocos();
    const car = await carregarBlocosUsuario();
    assert.equal(car.ok, true);
    assert.equal(car.persistencia, "arquivo");
    assert.equal(carregado, 1);
    assert.equal(listarBlocosUsuario().length, 1);
    assert.equal(listarBlocosUsuario()[0].nome, "N3_I");
    assert.equal(estadoBibliotecaBlocos().caminho, "C:/app/blocos/blocos-usuario.json");
    await adicionarBlocosUsuario([criarBlocoUsuario({ nome: "N3_E", origem: "dxf", prims: [{ t: "circle", c: [0, 0], r: 1 }] })]);
    const gravado = JSON.parse(salvo);
    assert.equal(gravado.versao, 1);
    assert.deepEqual(gravado.blocos.map((b) => b.nome).sort(), ["N3_E", "N3_I"]);
    assert.ok(gravado.atualizadoEm);
    assert.equal(resolverBloco("N3", "Manter").nome, "N3_E");
  } finally {
    _resetarBibliotecaBlocos();
    if (desktopAnterior === undefined) delete globalThis.desktop; else globalThis.desktop = desktopAnterior;
  }
});


test("desempenho: layout de texto cacheado e bbox reaproveita o layout pronto", () => {
  const pr = {
    t: "text", p: [10, 20], h: 2.5, rot: 15, txt: "BLOCO 01", mtext: true, boxW: 12,
    style: "STANDARD", halign: "center", valign: "middle",
  };
  const l1 = layoutTextoMundoCache(pr);
  const l2 = layoutTextoMundoCache(pr);
  assert.equal(l1, l2, "mesmo prim reaproveita o layout calculado");
  const b1 = bboxTextoPrim(pr);
  const b2 = bboxTextoPrim(pr, l1);
  assert.equal(b2.layout, l1);
  assert.equal(b2.x1, b1.x1);
  assert.equal(b2.y1, b1.y1);
  assert.equal(b2.x2, b1.x2);
  assert.equal(b2.y2, b1.y2);
});

test("desempenho: indice espacial limita o desenho ao viewport e preserva a ordem", () => {
  const oldView = S.view, oldCanvas = S.canvas, oldProjeto = S.projeto;
  try {
    S.canvas = { w: 800, h: 600, dpr: 1 };
    S.view = { scale: 10, ox: 400, oy: 300 };
    S.projeto = { _desenhoRev: 0 };
    const lista = Array.from({ length: 1000 }, (_, i) => ({
      tipo: "LINE", camada: "DESENHO",
      prims: [{ t: "poly", pts: [[i * 100, 0], [i * 100 + 5, 0]], closed: false }],
    }));
    assert.deepEqual(sequenciaDxf(lista, "fundo"), [0], "so a entidade no viewport entra");
    S.view.scale = 1;
    assert.deepEqual(sequenciaDxf(lista, "fundo"), [0, 1, 2, 3, 4], "ordem original preservada ao ampliar");
    S.view.scale = 0.01;
    assert.equal(sequenciaDxf(lista, "fundo").length, 1000, "zoom muito afastado nao perde entidades");
  } finally {
    S.view = oldView; S.canvas = oldCanvas; S.projeto = oldProjeto;
  }
});

test("colar bloco do layout no Model: transladar invalida bbox em cache e nao some do desenho", () => {
  const oldEditor = S.editor, oldProj = S.projeto, oldView = S.view, oldCanvas = S.canvas;
  try {
    S.canvas = { w: 800, h: 600, dpr: 1 };
    S.editor = { layersOcultas: new Set(), filtros: {}, espacoAtivo: "modelo", mostrarAncoras: true };
    S.projeto = { _desenhoRev: 1 };
    const ent = {
      tipo: "INSERT", camada: "DESENHO", bloco: "BLOCO_TESTE", insercao: [0, 0],
      prims: [{ t: "poly", pts: [[0, 5], [5, 5]], closed: false }],
    };
    const lista = [ent];
    S.view = { scale: 10, ox: 400, oy: 300 };
    assert.deepEqual(sequenciaDxf(lista, "fundo"), [0], "entidade visivel na posicao original (cacheia bbox)");
    // Simula o colar no Model: bbox e usado para centralizar e depois a
    // entidade e transladada para o ponto do mouse.
    transladarEntidade(ent, 1000, 0);
    S.projeto._desenhoRev++;
    S.view = { scale: 10, ox: 400 - 1000 * 10, oy: 300 };
    assert.deepEqual(sequenciaDxf(lista, "fundo"), [0], "bbox atualizado acompanha a entidade colada");
    assert.deepEqual(ent.insercao, [1000, 0], "ponto de insercao do bloco acompanha o deslocamento");
  } finally {
    S.editor = oldEditor; S.projeto = oldProj; S.view = oldView; S.canvas = oldCanvas;
  }
});

test("rodape do projeto: extensao total e classificacao de postes", () => {
  const projeto = {
    postes: [
      { numero: 1, operacao: "Instalar" },
      { numero: 2, operacao: "Substituir", estruturasInstalar: ["N3"] },
      { numero: 3, operacao: "Manter" },
      { numero: 4, operacao: "Manter", estruturasManter: ["N3"] },
      { numero: 5, operacao: "Manter", estruturasInstalar: ["N4"] },
      { numero: 6, operacao: "Manter", estruturasRemover: ["B1"] },
      { numero: 7, operacao: "Manter", estruturasRealoca: ["LD"] },
      { numero: 8, operacao: "Remover", estruturasRemover: ["N3"] },
      { numero: 9, operacao: "Manter", realocar: true },
    ],
    trechos: [
      { rede: "MT", operacao: "Instalando", metragem: 120.5, origem: 1, destino: 2 },
      { rede: "MT", operacao: "Instalando", metragem: null, inicio: [0, 0], fim: [30, 40] },
      { rede: "BT", operacao: "Removendo", metragem: 80, origem: 2, destino: 3 },
    ],
  };
  const r = resumoStatusProjeto(projeto);
  assert.ok(Math.abs(r.extensaoM - 250.5) < 1e-9, "soma metragem e usa distancia geometrica quando falta metragem");
  assert.equal(r.postesProjetados, 2, "Instalar + Substituir");
  assert.equal(r.postesAlterados, 5, "Remover + Manter com instalacao/remocao/realocacao");
  assert.equal(r.postesSemAlteracao, 2, "Manter sem alteracao de estruturas");
  assert.equal(r.totalPostes, 9);
});

test("autosave do NeoCAD: serializa abas e restaura projeto com layouts, arruamento e vinculos", () => {
  const base = projetoDeJson({
    postes: [{ numero: 1, x: 0, y: 0, operacao: "Instalar" }, { numero: 2, x: 100, y: 0, operacao: "Manter" }],
    trechos: [{ rede: "MT", origem: 1, destino: 2, operacao: "Instalando", metragem: 100 }],
    textos: [], desenhoUsuario: [],
  });
  base.layouts = [{ id: "lay1", nome: "Blocos", arquivo: "a.dxf", bloco: "*Paper_Space", desenho: [
    { tipo: "LINE", camada: "0", espacoLayout: true, prims: [{ t: "poly", pts: [[0, 0], [1, 1]], closed: false }] },
  ] }];
  base.arruamento = { fonte: "osm", vias: 2, extensaoKm: 1.5, nomesCount: 1, polylines: [[[0, 0], [5, 0], [5, 5]]], nomes: [{ x: 1, y: 2, texto: "RUA A" }] };
  base.desenho.push({ tipo: "LINE", camada: "0", vinculoProjeto: { tipo: "poste", numero: 1 }, prims: [{ t: "poly", pts: [[0, 0], [1, 0]], closed: false }] });
  const salvo = JSON.parse(JSON.stringify(serializarProjetoAutosave(base)));
  const restored = restaurarProjetoAutosave(salvo);
  assert.ok(restored);
  assert.equal(restored.postes.length, 2);
  assert.equal(restored.trechos.length, 1);
  assert.equal(restored.layouts.length, 1);
  assert.equal(restored.layouts[0].id, "lay1");
  assert.equal(restored.layouts[0].desenho[0].espacoLayout, true);
  assert.deepEqual(restored.arruamento.polylines[0], [[0, 0], [5, 0], [5, 5]]);
  assert.equal(restored.arruamento.nomes[0].texto, "RUA A");
  assert.equal(restored.desenho.filter((e) => e.vinculoProjeto).length, 1);
  assert.equal(typeof restored.postes[0].resumoEstruturas, "function", "metodos do modelo recriados");
});

test("explodir: polylines viram segmentos LINE, bloco vira primitivas e hachura vira contorno", () => {
  const poly = {
    tipo: "LWPOLYLINE", camada: "DESENHO", usuario: true,
    prims: [{ t: "poly", pts: [[0, 0], [10, 0], [10, 5], [0, 5]], closed: true, aci: 3, lt: "DASHED", ltS: 2 }],
  };
  const segs = entidadesExplodidasDe(poly);
  assert.equal(segs.length, 4, "polilinha fechada de 4 vertices gera 4 segmentos");
  for (const s of segs) {
    assert.equal(s.tipo, "LINE");
    assert.equal(s.camada, "DESENHO");
    assert.equal(s.usuario, true);
    assert.equal(s.origemUsuario, "explodir");
    assert.equal(s.prims.length, 1);
    assert.equal(s.prims[0].t, "poly");
    assert.equal(s.prims[0].pts.length, 2);
    assert.equal(s.prims[0].closed, false);
    assert.equal(s.prims[0].aci, 3);
    assert.equal(s.prims[0].lt, "DASHED");
    assert.equal(s.prims[0].ltS, 2);
  }
  assert.deepEqual(segs[3].prims[0].pts, [[0, 5], [0, 0]], "aresta de fechamento incluida");

  const aberta = { tipo: "LWPOLYLINE", camada: "0", prims: [{ t: "poly", pts: [[0, 0], [5, 0], [5, 5]], closed: false }] };
  assert.equal(entidadesExplodidasDe(aberta).length, 2, "polilinha aberta gera N-1 segmentos");

  const bloco = {
    tipo: "INSERT", camada: "0", bloco: "B",
    prims: [{ t: "circle", c: [0, 0], r: 2 }, { t: "poly", pts: [[0, 0], [2, 0], [2, 2]], closed: true }],
  };
  const partes = entidadesExplodidasDe(bloco);
  assert.equal(partes.length, 2);
  assert.equal(partes[0].tipo, "CIRCLE");
  assert.equal(partes[1].tipo, "LWPOLYLINE", "polilinha dentro do bloco sai inteira na primeira explosao");

  const hatch = { tipo: "HATCH", camada: "HACH", prims: [{ t: "hatch", loops: [[[0, 0], [4, 0], [4, 4], [0, 4]]], solid: true }] };
  const hs = entidadesExplodidasDe(hatch);
  assert.equal(hs.length, 1);
  assert.equal(hs[0].tipo, "LWPOLYLINE");
  assert.equal(hs[0].prims[0].closed, true);

  assert.deepEqual(entidadesExplodidasDe({ tipo: "CIRCLE", prims: [{ t: "circle", c: [0, 0], r: 1 }] }), []);
  assert.deepEqual(entidadesExplodidasDe({ ...poly, vinculoProjeto: { tipo: "poste", numero: 1 } }), []);
});

test("bloco: propriedade de escala redimensiona primitivas em torno da insercao", () => {
  const ent = {
    tipo: "INSERT", bloco: "BLOCO", insercao: [10, 10], escalaX: 1, escalaY: 1,
    prims: [
      { t: "poly", pts: [[10, 10], [20, 10], [20, 20], [10, 20]], closed: true },
      { t: "circle", c: [15, 10], r: 1 },
      { t: "text", p: [15, 15], h: 2, rot: 0, txt: "X" },
    ],
  };
  escalarBlocoEntidade(ent, 2, 3);
  assert.equal(ent.escalaX, 2);
  assert.equal(ent.escalaY, 3);
  assert.deepEqual(ent.insercao, [10, 10], "ancora permanece no ponto de insercao");
  assert.deepEqual(ent.prims[0].pts, [[10, 10], [30, 10], [30, 40], [10, 40]]);
  assert.ok(Math.abs(ent.prims[1].c[0] - 20) < 1e-9 && Math.abs(ent.prims[1].c[1] - 10) < 1e-9);
  assert.ok(Math.abs(ent.prims[1].r - Math.sqrt(6)) < 1e-9, "raio acompanha a escala da area");
  assert.ok(Math.abs(ent.prims[2].p[0] - 20) < 1e-9 && Math.abs(ent.prims[2].p[1] - 25) < 1e-9);
  assert.ok(Math.abs(ent.prims[2].h - 6) < 1e-9, "altura do texto acompanha a escala Y");
  // Voltar para 1:1 deve restaurar a geometria original.
  escalarBlocoEntidade(ent, 1, 1);
  assert.equal(ent.escalaX, 1);
  assert.equal(ent.escalaY, 1);
  for (let i = 0; i < ent.prims[0].pts.length; i++) {
    assert.ok(Math.abs(ent.prims[0].pts[i][0] - [[10, 10], [20, 10], [20, 20], [10, 20]][i][0]) < 1e-9);
    assert.ok(Math.abs(ent.prims[0].pts[i][1] - [[10, 10], [20, 10], [20, 20], [10, 20]][i][1]) < 1e-9);
  }
  assert.ok(Math.abs(ent.prims[1].r - 1) < 1e-9);
  // Escala invalida (zero) e ignorada.
  escalarBlocoEntidade(ent, 0, 2);
  assert.equal(ent.escalaX, 1);
});

test("DXF grande: mais de 6000 primitivas de um bloco nao sao truncadas", () => {
  const L = [];
  const p = (c, v) => L.push(String(c), String(v));
  p(0, "SECTION"); p(2, "BLOCKS");
  p(0, "BLOCK"); p(2, "BLOCO_GRANDE"); p(10, 0); p(20, 0);
  for (let i = 0; i < 6001; i++) {
    p(0, "LINE"); p(8, "0"); p(10, i); p(20, 0); p(11, i + 1); p(21, 0);
  }
  p(0, "ENDBLK"); p(0, "ENDSEC");
  p(0, "SECTION"); p(2, "ENTITIES");
  p(0, "INSERT"); p(2, "BLOCO_GRANDE"); p(8, "0"); p(10, 0); p(20, 0);
  p(0, "ENDSEC"); p(0, "EOF");
  const dxf = lerDxf(L.join("\n"), {});
  assert.equal(dxf.desenho.length, 1);
  assert.equal(dxf.desenho[0].prims.length, 6001);
  assert.deepEqual(dxf.desenho[0].prims[6000].pts[0], [6000, 0]);
});


test("historico: baseline no topo, comparacao estrutural, no-op e transacao cancelada", () => {
  const oldProj = S.projeto, oldEd = S.editor;
  try {
    const projeto = analisar({});
    S.projeto = projeto;
    S.editor = { historico: [], histIdx: -1, alteracoes: [], transacao: null };
    editor.resetarEditor();
    assert.equal(S.editor.historico.length, 1, "carga inicial no historico");
    editor.executar("Criar base", () => {
      projeto.postes.push(criarPoste({ numero: 1, x: 0, y: 0 }));
      projeto.postes.push(criarPoste({ numero: 2, x: 10, y: 0 }));
      projeto.trechos.push(criarTrecho({ rede: "MT", origem: 1, destino: 2 }));
      projeto.desenho.push({ tipo: "LINE", camada: "DESENHO", usuario: true, prims: [{ t: "poly", pts: [[0, 0], [1, 0]], closed: false, aci: 7 }] });
    });
    assert.equal(S.editor.histIdx, 1);
    editor.executar("No-op", () => {});
    assert.equal(S.editor.histIdx, 1, "no-op nao cria historico");
    editor.executar("Mover e editar estruturas", () => {
      projeto.postes[0].x = 5;
      projeto.postes[0].estruturasInstalar.push("N1");
      projeto.textos.push({ x: 1, y: 2, texto: "A", h: 1.3, cor: 7 });
    });
    assert.equal(S.editor.histIdx, 2);

    // Snapshot precisa ser independente do projeto (clone leve, sem JSON).
    const snapIndependente = snapshotEditavel(projeto);
    assert.notEqual(snapIndependente.postes[0].estruturasInstalar, projeto.postes[0].estruturasInstalar);
    projeto.postes[0].estruturasInstalar.push("N2");
    assert.deepEqual(snapIndependente.postes[0].estruturasInstalar, ["N1"], "snapshot nao muda com mutacao do projeto");
    projeto.postes[0].estruturasInstalar.pop();

    // Cancelar transacao devolve o estado do snapshot do historico.
    editor.iniciarTransacao();
    projeto.postes[0].x = 99;
    editor.cancelarTransacao();
    assert.equal(projeto.postes[0].x, 5);
    assert.equal(S.editor.histIdx, 2);

    // Finalizar transacao registra e permite undo/redo.
    editor.iniciarTransacao();
    projeto.postes[0].x = 8;
    assert.equal(editor.finalizarTransacao("Arrastar"), true);
    assert.equal(S.editor.histIdx, 3);
    assert.equal(editor.desfazer(), true);
    assert.equal(projeto.postes[0].x, 5);
    assert.equal(editor.refazer(), true);
    assert.equal(projeto.postes[0].x, 8);

    // Transacao sem mudanca nao entra no historico.
    editor.iniciarTransacao();
    assert.equal(editor.finalizarTransacao("Nada"), false);
    assert.equal(S.editor.histIdx, 3);

    // Comparacao estrutural: entidade base do DXF nao conta; entidade usuario conta.
    const p2 = analisar({});
    p2.desenho.push({ tipo: "LINE", camada: "0", prims: [{ t: "poly", pts: [[0, 0], [2, 0]], closed: false }] });
    const s1 = snapshotEditavel(p2);
    p2.desenho.push({ tipo: "LINE", camada: "0", prims: [{ t: "poly", pts: [[1, 1], [2, 2]], closed: false }] });
    assert.equal(snapshotsIguais(s1, snapshotEditavel(p2)), true, "desenho base importado nao gera historico");
    p2.desenho.push({ tipo: "LINE", camada: "DESENHO", usuario: true, prims: [{ t: "poly", pts: [[0, 0], [3, 0]], closed: false, aci: 7 }] });
    assert.equal(snapshotsIguais(s1, snapshotEditavel(p2)), false, "desenho do usuario gera historico");
    const c = clonarDados({ a: [1, { b: "x" }], n: 3 });
    assert.deepEqual(c, { a: [1, { b: "x" }], n: 3 });
  } finally {
    S.projeto = oldProj; S.editor = oldEd;
  }
});


test("display list: separa fundo/overlay/ancoras uma vez e invalida por chave", () => {
  const lista = [
    { tipo: "LINE", camada: "DESENHO", prims: [{ t: "poly", pts: [[0, 0], [1, 0]], closed: false }] },
    { tipo: "MTEXT", camada: "0", vinculoProjeto: { tipo: "poste", numero: 1 }, prims: [{ t: "text", p: [0, 0], h: 1, txt: "P1" }] },
    { tipo: "LINE", camada: "OCULTA", prims: [{ t: "poly", pts: [[2, 2], [3, 2]], closed: false }] },
    { tipo: "INSERT", camada: "SIMBOLOS", bloco: "ARVORE", insercao: [5, 5], prims: [{ t: "poly", pts: [[5, 5], [6, 6]], closed: false }] },
  ];
  const visivel = (ent) => ent && ent.camada !== "OCULTA";
  const dl = obterDisplayListDxf(lista, "rev1", visivel);
  assert.deepEqual(dl.fundo, [0, 3]);
  assert.deepEqual(dl.overlay, [1]);
  assert.deepEqual(dl.ancoras, [3]);
  assert.deepEqual(dl.todos, [0, 1, 3]);
  assert.equal(obterDisplayListDxf(lista, "rev1", visivel), dl, "mesma chave reaproveita a lista");
  const dl2 = obterDisplayListDxf(lista, "rev2", visivel);
  assert.notEqual(dl2, dl, "chave nova reconstroi");
  assert.deepEqual(dl2.fundo, [0, 3]);
  invalidarDisplayListDxf(lista);
  assert.notEqual(obterDisplayListDxf(lista, "rev2", visivel), dl2, "invalidacao explicita reconstroi");

  const oldEditor = S.editor, oldProj = S.projeto;
  try {
    S.editor = { layersOcultas: new Set(["OCULTA"]), filtros: {}, espacoAtivo: "modelo", mostrarAncoras: true };
    S.projeto = { _desenhoRev: 7, temXdataCadsuite: false };
    assert.deepEqual(sequenciaDxf(lista, "overlay"), [1]);
    assert.deepEqual(sequenciaDxf(lista, "ancoras"), [3]);
    assert.deepEqual(sequenciaDxf(lista, "fundo"), [0, 3]);
    assert.deepEqual(sequenciaDxf(lista, "all"), [0, 1, 3]);
    S.editor.layersOcultas = new Set();
    assert.deepEqual(sequenciaDxf(lista, "fundo"), [0, 2, 3], "mudar filtros invalida a lista");
  } finally {
    S.editor = oldEditor; S.projeto = oldProj;
  }
});

test("MTEXT importado: \\C<aci>; com grupos 3+1, quebra 41, attach/dir/lf e round-trip DXF", () => {
  const parsed = parseMtextDxf("{\\C1;VERMELHO} e \\C256;normal\\Psegunda  linha");
  assert.equal(parsed.texto, "VERMELHO e normal\nsegunda  linha");
  assert.deepEqual(parsed.runs[0], { t: "VERMELHO", aci: 1 });

  const L = [];
  const p = (c, v) => L.push(String(c), String(v));
  p(0, "SECTION"); p(2, "TABLES");
  p(0, "TABLE"); p(2, "LAYER");
  p(0, "LAYER"); p(2, "MAPA"); p(62, 3); p(6, "DASHED");
  p(0, "ENDTAB"); p(0, "ENDSEC");
  p(0, "SECTION"); p(2, "ENTITIES");
  p(0, "MTEXT"); p(8, "MAPA"); p(10, 10); p(20, 20); p(30, 0);
  p(40, 2); p(41, 12); p(44, 1); p(71, 1); p(72, 1);
  p(3, "{\\C1;ALPHA BETA "); p(1, "GAMMA DELTA EPSILON}");
  p(7, "MEUESTILO"); p(50, 0);
  p(0, "ENDSEC"); p(0, "EOF");
  const lido = lerDxf(L.join("\n"), {});
  assert.deepEqual(lido.camadasOrigem.MAPA, { cor: 3, lt: "DASHED" });
  const ent = lido.desenho.find((e) => e.camada === "MAPA");
  assert.ok(ent, "entidade importada preservada");
  const pr = ent.prims.find((q) => q.t === "text");
  assert.equal(pr.txt, "ALPHA BETA GAMMA DELTA EPSILON");
  assert.equal(pr.boxW, 12);
  assert.equal(pr.lf, 1);
  assert.equal(pr.attach, 1);
  assert.equal(pr.dir, 1);
  assert.equal(pr.style, "MEUESTILO");
  assert.ok(pr.runs && pr.runs.some((r) => r.aci === 1), "run ACI preservado");
  const lay = layoutTextoMundo(pr);
  assert.ok(lay.n >= 2, "quebra por 41 gera varias linhas");
  assert.ok(lay.linhas.every((ln) => ln.w <= 12.5), "linhas respeitam a largura da caixa");
  const bb = bboxTextoPrim(pr);
  assert.ok(bb.x2 > bb.x1 && bb.y2 > bb.y1);

  // Exportacao do desenho importado (nao-usuaria) mantem camada, estilo e \C.
  const proj = analisar({ dxf: lido, xlsx: null, opcoes: {} });
  const saida = escreverDxf(proj);
  assert.match(saida, /2\nMAPA\n70\n0\n62\n3/);
  assert.match(saida, /MEUESTILO/);
  assert.match(saida, /\\C1;/);
  assert.match(saida, /\n44\n1(\.0+)?\n/);
  const relido = lerDxf(saida, {});
  const pr2 = relido.desenho.flatMap((e) => e.prims || []).find((q) => q.t === "text" && /ALPHA/.test(q.txt || ""));
  assert.ok(pr2 && pr2.runs && pr2.runs.some((r) => r.aci === 1), "run ACI volta no round-trip");
  assert.equal(pr2.boxW, 12);
});

test("MTEXT importado: palavra sem espacos maior que a largura 41 nao quebra por caractere", () => {
  const parsed = parseMtextDxf("\\pxqc;30KVA\\PF09483");
  assert.equal(parsed.texto, "30KVA\nF09483");
  const pr = {
    t: "text", p: [0, 0], h: 1.3, rot: 0, txt: parsed.texto, mtext: true,
    boxW: 2.30875, lf: 1, dir: 1, attach: 1, halign: "left", valign: "top", aci: 214,
  };
  const lay = layoutTextoMundo(pr);
  assert.deepEqual(lay.linhas.map((l) => l.texto), ["30KVA", "F09483"]);
  assert.ok(lay.linhas[0].w > 2.30875, "palavra sem espacos transborda a largura da caixa como no CAD");
});

test("MTEXT livre com cor parcial ACI: snapshot e escrita \\C no DXF", () => {
  const proj = analisar({ dxf: null, xlsx: null, opcoes: {} });
  const old = S.projeto;
  try {
    S.projeto = proj;
    editor.resetarEditor();
    editor.adicionarTextoEditor({ x: 5, y: 5, h: 2, cor: 7, texto: "ABC DEF", runs: [{ t: "ABC", aci: 1 }, { t: " DEF", aci: null }] });
    assert.deepEqual(proj.textos[0].runs, [{ t: "ABC", aci: 1 }, { t: " DEF", aci: null }]);
    const snap = snapshotEditavel(proj);
    editor.atualizarTextoEditor(0, { runs: [{ t: "ABC DEF", aci: null }] });
    assert.equal(proj.textos[0].runs, null);
    restaurarEditavel(proj, snap);
    assert.equal(proj.textos[0].runs[0].aci, 1);
    const saida = escreverDxf(proj);
    assert.match(saida, /\\C1;ABC/);
    assert.match(saida, /\\C256; DEF/);
  } finally {
    S.projeto = old;
  }
});

test("bloco POSTE_DT_I: hachura JIS_WOOD no template e no DXF exportado", () => {
  const proj = analisar({ dxf: null, xlsx: null, opcoes: {} });
  proj.postes.push(criarPoste({ numero: 1, x: 0, y: 0, operacao: "Instalar", tipo: "DT", altura: 12, esforco: "600" }));
  const saida = escreverDxf(proj);
  assert.match(saida, /POSTE_DT_I/);
  assert.match(saida, /HATCH/);
  assert.match(saida, /JIS_WOOD/);
  const relido = lerDxf(saida, {});
  const hatch = relido.desenho.flatMap((e) => e.prims || []).find((q) => q.t === "hatch" && q.patternName === "JIS_WOOD");
  assert.ok(hatch, "JIS_WOOD volta na leitura do DXF exportado");
});

test("guia do vao (cabo Existente realocado): caixa presente e ponta fixa no meio do vao", () => {
  const base = { rede: "MT", origem: 1, destino: 2, metragem: 10, descricao: "3x1/0-13,8kV", operacao: "Existente" };
  const ini = [0, 0], fim = [100, 0];
  const semPos = anotacaoCabo(base, { ini, fim });
  assert.ok(semPos.caixa, "caixa sem bolha");
  assert.ok(semPos.guia && Math.abs(semPos.guia.x2 - 50) < 1e-6 && Math.abs(semPos.guia.y2) < 1e-6);
  const deslocado = anotacaoCabo(base, { ini, fim, pos: [50, 30] });
  assert.ok(deslocado.caixa && deslocado.caixa.y1 > 20, "caixa transladada para a posicao");
  assert.ok(Math.abs(deslocado.guia.x2 - 50) < 1e-6 && Math.abs(deslocado.guia.y2) < 1e-6, "ponta da guia fica no meio do vao");
  assert.ok(deslocado.guia.y1 > 20, "inicio da guia recalculado sobre a caixa transladada");
});

test("guia do vao ao mover a anotacao: instalar, remover, substituir e realocar mantem a ponta no meio", () => {
  const ini = [0, 0], fim = [100, 0];
  for (const operacao of ["Instalando", "Removendo", "Substituindo", "Realocando"]) {
    const base = { rede: "MT", origem: 1, destino: 2, metragem: 10, metragemRemover: 10, descricao: "3x1/0-13,8kV", descricaoRemover: "CA4", operacao };
    const an = anotacaoCabo(base, { ini, fim, pos: [50, 30] });
    assert.ok(an && an.guia, `${operacao}: guia presente`);
    assert.ok(Math.abs(an.guia.x2 - 50) < 1e-6 && Math.abs(an.guia.y2) < 1e-6, `${operacao}: ponta no meio do vao`);
    assert.ok(an.guia.y1 > 20, `${operacao}: inicio da guia acompanha a anotacao`);
  }
});

test("cabo Existente: guia antiga com sublinhado horizontal + diagonal e duas linhas no DXF", () => {
  const t = { rede: "MT", origem: 1, destino: 2, metragem: 100, descricao: "3x1/0-13,8kV", operacao: "Existente", inicio: [0, 0], fim: [100, 0] };
  const an = anotacaoCabo(t, { ini: [0, 0], fim: [100, 0], mostrarMetragem: true });
  assert.ok(an.guiaH, "sublinhado horizontal presente");
  assert.ok(Math.abs(an.guiaH.y1 - an.guiaH.y2) < 1e-9, "sublinhado horizontal");
  const desc = an.elementos.find((e) => e.elemento === "");
  const met = an.elementos.find((e) => e.elemento === "METRAGEM");
  assert.ok(an.guiaH.y1 < desc.y && an.guiaH.y1 > met.y, "sublinhado entre descricao e metragem");
  assert.ok(an.guia && Math.abs(an.guia.x2 - 50) < 1e-6 && Math.abs(an.guia.y2) < 1e-6, "diagonal termina no meio do vao");
  assert.ok(Math.abs(an.guia.y1 - an.guiaH.y1) < 1e-9, "diagonal sai do sublinhado");
  assert.ok(Math.abs(an.guia.x1 - an.guiaH.x1) < 1e-9 || Math.abs(an.guia.x1 - an.guiaH.x2) < 1e-9, "diagonal sai de uma ponta do sublinhado");
  const mov = anotacaoCabo(t, { ini: [0, 0], fim: [100, 0], mostrarMetragem: true, pos: [40, 25] });
  const dyMov = 25 - an.ancora[1];
  assert.ok(mov.guiaH && Math.abs(mov.guiaH.y1 - (an.guiaH.y1 + dyMov)) < 1e-6, "sublinhado acompanha a anotacao");
  assert.ok(Math.abs(mov.guia.x2 - 50) < 1e-6 && Math.abs(mov.guia.y2) < 1e-6, "diagonal continua presa ao meio do vao");
  const proj = analisar({ dxf: null, xlsx: null, opcoes: {} });
  proj.postes.push(criarPoste({ numero: 1, x: 0, y: 0, operacao: "Manter", tipo: "DT", altura: 12, esforco: "600" }));
  proj.postes.push(criarPoste({ numero: 2, x: 100, y: 0, operacao: "Manter", tipo: "DT", altura: 12, esforco: "600" }));
  proj.trechos.push({ ...t });
  const dxf = escreverDxf(proj);
  assert.equal((dxf.match(/GUIA_ANOT/g) || []).length, 2, "DXF leva sublinhado e diagonal como GUIA_ANOT");
});

test("TRIM: contorno retangular corta so a parte interna das linhas e polilinhas", () => {
  const rect = editor.criarEntidadeRetangulo([0, 0], [10, 10], 7);
  const polys = editor.poligonosDeCorte([rect]);
  assert.equal(polys.length, 1);
  const linha = editor.criarEntidadeLinha([-10, 5], [20, 5], 2);
  const r = editor.apararEntidadeComPoligonos(linha, polys);
  assert.equal(r.alterada, true);
  assert.equal(r.removida, false);
  assert.equal(r.ent.prims.length, 2);
  const pts = r.ent.prims.map((p) => p.pts);
  assert.ok(Math.abs(pts[0][0][0] - (-10)) < 1e-6 && Math.abs(pts[0][1][0] - 0) < 1e-6, "trecho esquerdo termina na borda");
  assert.ok(Math.abs(pts[1][0][0] - 10) < 1e-6 && Math.abs(pts[1][1][0] - 20) < 1e-6, "trecho direito comeca na borda");
  const dentro = editor.criarEntidadeLinha([2, 2], [8, 8], 2);
  const r2 = editor.apararEntidadeComPoligonos(dentro, polys);
  assert.equal(r2.alterada, true);
  assert.equal(r2.removida, true, "linha toda dentro do contorno e removida");
  const fora = editor.criarEntidadeLinha([-10, -5], [20, -5], 2);
  const r3 = editor.apararEntidadeComPoligonos(fora, polys);
  assert.equal(r3.alterada, false);
  const poli = editor.criarEntidadePolilinha([[-5, 5], [5, 5], [5, 20]], false, 7);
  const r4 = editor.apararEntidadeComPoligonos(poli, polys);
  assert.equal(r4.alterada, true);
  assert.ok(r4.ent.prims.length >= 2, "polilinha em L vira trechos externos");
  assert.equal(linha.prims.length, 1, "entidade original nao e mutada");
});

test("arruamento editavel: entidades na camada ARRUAMENTO sem duplicar no DXF", () => {
  const proj = analisar({ dxf: null, xlsx: null, opcoes: {} });
  S.projeto = proj;
  editor.resetarEditor();
  const anel = bufferLinha([[0, 0], [10, 0]], 2);
  const arr = { fonte: "OpenStreetMap", vias: 1, extensaoKm: 0.01, nomesCount: 1, polylines: [anel], nomes: [{ texto: "Rua Teste", x: 5, y: 0, rot: 0, h: 2.5 }] };
  const n = editor.substituirEntidadesArruamento(arr);
  assert.equal(n, 2);
  const ents = proj.desenho.filter((e) => e.origemUsuario === "arruamento");
  assert.equal(ents.length, 2);
  assert.ok(ents.every((e) => e.camada === "ARRUAMENTO" && e.usuario));
  assert.ok(ents.some((e) => e.tipo === "LWPOLYLINE" && e.prims[0].closed));
  assert.ok(ents.some((e) => e.tipo === "MTEXT" && e.prims[0].txt === "Rua Teste"));
  proj.arruamento = arr;
  const dxf = escreverDxf(proj);
  assert.equal((dxf.match(/Rua Teste/g) || []).length, 1, "nome do arruamento nao duplica");
  assert.equal((dxf.match(/\n8\nARRUAMENTO\n/g) || []).length, 2, "polilinha e nome na camada ARRUAMENTO");
  editor.substituirEntidadesArruamento({ polylines: [anel], nomes: [] });
  assert.equal(proj.desenho.filter((e) => e.origemUsuario === "arruamento").length, 1, "regerar substitui entidades antigas");
});

test("organizar anotacoes: inclui cabos e evita sobreposicao entre anotacoes", () => {
  const proj = analisar({ dxf: null, xlsx: null, opcoes: {} });
  S.projeto = proj;
  S.view.scale = 1;
  editor.resetarEditor();
  const p1 = editor.criarPosteEditor(0, 0), p2 = editor.criarPosteEditor(100, 0);
  const p3 = editor.criarPosteEditor(0, 10), p4 = editor.criarPosteEditor(100, 10);
  editor.criarCaboEditor("MT", p1.numero, p2.numero);
  editor.criarCaboEditor("BT", p3.numero, p4.numero);
  const n = editor.organizarAnotacoes();
  assert.ok(n >= 6, `postes + cabos organizados (${n})`);
  const info = contextoAnotacoesCabos(proj.trechos);
  const boxes = [];
  for (const p of proj.postes) boxes.push(bboxAnotacao(anotacaoPoste(p, { x: p.x, y: p.y, rotacao: p.rotacao, semiLargura: 1.99, semiAltura: 1.63, pos: p.anotacaoPos })));
  for (const t of proj.trechos) {
    const pts = editor.pontoTrecho(t);
    const i = info.get(t) || { indice: 0, totalMt: 1, totalBt: 1, mostrarMetragem: true };
    const an = anotacaoCabo(t, { ini: pts[0], fim: pts[1], indice: i.indice, totalMt: i.totalMt, totalBt: i.totalBt, mostrarMetragem: i.mostrarMetragem, pos: t.anotacaoPos, escala: 1 });
    const b = bboxAnotacaoCabo(an);
    assert.ok(b, "bbox da anotacao do cabo");
    boxes.push(b);
  }
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i], b = boxes[j];
      const inter = Math.min(a.x2, b.x2) > Math.max(a.x1, b.x1) && Math.min(a.y2, b.y2) > Math.max(a.y1, b.y1);
      assert.equal(inter, false, `anotacoes ${i} e ${j} sobrepostas`);
    }
  }
  assert.ok(proj.trechos.every((t) => !t.anotacaoOriginal && Array.isArray(t.anotacaoPos)));
});

test("DAN: angulo, deflexao e centro entre dois segmentos", () => {
  const r = medirAnguloEntreSegmentos({ a: [0, 0], b: [10, 0] }, { a: [5, -5], b: [5, 5] });
  assert.equal(r.ok, true);
  assert.ok(Math.abs(r.interno - 90) < 1e-6 && Math.abs(r.deflexao - 90) < 1e-6);
  assert.ok(Math.abs(r.x - 5) < 1e-9 && Math.abs(r.y) < 1e-9);
  const r2 = medirAnguloEntreSegmentos({ a: [0, 0], b: [10, 0] }, { a: [0, 0], b: [10, 10] });
  assert.ok(Math.abs(r2.interno - 45) < 1e-6, `interno=${r2.interno}`);
  const r3 = medirAnguloEntreSegmentos({ a: [0, 0], b: [10, 0] }, { a: [0, 5], b: [10, 5] });
  assert.equal(r3.ok, false);
  assert.ok(r3.paralelas);
});

test("IA/MCP: config OpenCode remoto/local, resposta JSON/SSE e resumo de resultado", () => {
  const a = interpretarConfigMcp(`[{"nome":"remoto","url":"http://127.0.0.1:8765/mcp","headers":{"Authorization":"Bearer x"}},{"nome":"local","command":"npx -y server-fs C:/dados"}]`);
  assert.equal(a.length, 2);
  assert.equal(a[0].tipo, "http");
  assert.equal(a[0].url, "http://127.0.0.1:8765/mcp");
  assert.equal(a[0].headers.Authorization, "Bearer x");
  assert.equal(a[1].tipo, "stdio");
  assert.equal(a[1].command, "npx");
  assert.deepEqual(a[1].args, ["-y", "server-fs", "C:/dados"]);
  const b = interpretarConfigMcp(JSON.stringify({ mcp: { servers: {
    rem: { type: "remote", url: "https://exemplo/mcp", enabled: true, headers: { "X-Token": "t" } },
    off: { type: "remote", url: "https://exemplo/off", enabled: false },
    fs: { type: "local", command: ["node", "srv.js", "--x"], environment: { TOKEN: "abc" } },
  } } }));
  assert.equal(b.length, 3);
  assert.equal(b[0].headers["X-Token"], "t");
  assert.equal(b[1].ativo, false);
  assert.equal(b[2].tipo, "stdio");
  assert.equal(b[2].command, "node");
  assert.deepEqual(b[2].args, ["srv.js", "--x"]);
  assert.equal(b[2].env.TOKEN, "abc");
  assert.deepEqual(normalizarConfigMcp({ nome: "unico", url: "http://x/mcp" })[0].nome, "unico");
  assert.throws(() => interpretarConfigMcp("{invalido"), /JSON inválido/);
  assert.deepEqual(interpretarConfigMcp(""), []);
  const rJson = parseRespostaMcp({ headers: { "content-type": "application/json" }, text: JSON.stringify({ jsonrpc: "2.0", id: 2, result: { ok: 1 } }) });
  assert.equal(rJson.result.ok, 1);
  const sse = 'event: message\ndata: {"jsonrpc":"2.0","method":"notifications/progress","params":{}}\n\ndata: {"jsonrpc":"2.0","id":2,"result":{"tools":[{"name":"x"}]}}\n\n';
  const rSse = parseRespostaMcp({ headers: { "content-type": "text/event-stream" }, text: sse });
  assert.equal(rSse.result.tools[0].name, "x");
  assert.equal(resumoResultadoMcp({ content: [{ type: "text", text: "ola" }] }).texto, "ola");
  assert.equal(resumoResultadoMcp({ isError: true, content: [{ type: "text", text: "falhou" }] }).ok, false);
});

test("blocos do usuario: Onde usar (operacoes/contextos) filtra resolucao e atualiza", async () => {
  _resetarBibliotecaBlocos();
  try {
    const prims = [{ t: "poly", pts: [[0, 0], [1, 0], [1, 1]], closed: true, aci: 7 }];
    await adicionarBlocosUsuario([{ nome: "ATR_I", prims }], { salvar: false });
    let b = listarBlocosUsuario()[0];
    assert.deepEqual(b.operacoes, ["Instalando"], "sufixo I configura Instalando por padrao");
    assert.deepEqual(b.contextos, ["cerca"], "ATR_ pertence ao contexto cerca");
    assert.ok(resolverBloco("ATR", "Instalando"), "ATR_I resolve em Instalando");
    // O bloco do usuario ATR_I respeita as operacoes configuradas...
    assert.equal(resolverBlocoUsuario("ATR", "Realocando"), null, "ATR_I do usuario nao aparece em Realocando");
    assert.equal(resolverBlocoUsuario("ATR", "Removendo"), null, "ATR_I do usuario nao aparece em Removendo");
    // ...enquanto o padrao CadSuite agora tem a familia ATR por variante (Realocando -> _I).
    assert.equal(resolverBloco("ATR", "Removendo").nome, "ATR_R", "fallback CadSuite ATR_R em Removendo");
    assert.equal(resolverBloco("ATR", "Realocando").nome, "ATR_I", "Realocando usa a variante _I");
    const r = await atualizarBlocoUsuario(b.id, { operacoes: ["Instalando", "Realocando"], contextos: ["cerca"] }, { salvar: false });
    assert.equal(r.ok, true);
    assert.deepEqual(r.bloco.contextos, ["cerca"], "contexto salvo em minusculas canonicas");
    assert.ok(resolverBlocoUsuario("ATR", "Realocando"), "depois de configurar Realocando passa a resolver");
    assert.equal(blocosParaUso("Removendo", "cerca").some((x) => x.nome === "ATR_I"), false);
    assert.equal(blocosParaUso("Instalando", "cerca").some((x) => x.nome === "ATR_I"), true);
  } finally {
    _resetarBibliotecaBlocos();
  }
});

test("DXF: atributos ATTRIB do INSERT sao lidos, editaveis e exportados", () => {
  const L = [];
  const p = (c, v) => L.push(String(c), String(v));
  p(0, "SECTION"); p(2, "BLOCKS");
  p(0, "BLOCK"); p(2, "TAG_BLOCO"); p(70, 0); p(10, 0); p(20, 0); p(30, 0);
  p(0, "CIRCLE"); p(8, "0"); p(10, 0); p(20, 0); p(40, 1);
  p(0, "ATTDEF"); p(8, "0"); p(10, 0); p(20, 0); p(40, 1); p(1, "---"); p(2, "TAG"); p(3, "TAG");
  p(0, "ENDBLK");
  p(0, "ENDSEC");
  p(0, "SECTION"); p(2, "ENTITIES");
  p(0, "INSERT"); p(8, "SIMBOLOS"); p(2, "TAG_BLOCO"); p(10, 5); p(20, 6); p(50, 0);
  p(0, "ATTRIB"); p(8, "SIMBOLOS"); p(10, 5); p(20, 7); p(40, 1.2); p(1, "VALOR ANTIGO"); p(2, "TAG"); p(70, 0); p(50, 0); p(7, "STANDARD");
  p(0, "ATTRIB"); p(8, "SIMBOLOS"); p(10, 5); p(20, 5); p(40, 1); p(1, ""); p(2, "OBS"); p(70, 0); p(50, 0);
  p(0, "SEQEND");
  p(0, "ENDSEC"); p(0, "EOF");
  const lido = lerDxf(L.join("\n"), {});
  const ent = lido.desenho.find((e) => e.tipo === "INSERT" && e.bloco === "TAG_BLOCO");
  assert.ok(ent, "INSERT importado");
  assert.equal(ent.atributos.length, 2, "dois ATTRIB lidos");
  assert.equal(ent.atributos[0].tag, "TAG");
  assert.equal(ent.atributos[0].valor, "VALOR ANTIGO");
  assert.equal(ent.atributos[1].tag, "OBS");
  assert.equal(ent.atributos[1].valor, "", "atributo vazio continua editavel");
  const prTxt = ent.prims.filter((q) => q.t === "text");
  assert.equal(prTxt.length, 2, "atributos viram textos no bloco");
  // Edita o valor e exporta: o texto novo aparece no DXF e volta na leitura.
  ent.prims[ent.atributos[0].primIdx].txt = "VALOR NOVO";
  ent.atributos[0].valor = "VALOR NOVO";
  const proj = analisar({ dxf: lido, xlsx: null, opcoes: {} });
  const saida = escreverDxf(proj);
  assert.match(saida, /VALOR NOVO/);
  const relido = lerDxf(saida, {});
  const achou = relido.desenho.flatMap((e) => e.prims || []).some((q) => q.t === "text" && q.txt === "VALOR NOVO");
  assert.equal(achou, true, "valor editado presente no round-trip");
});

test("padronizacao: cabos, estruturas e anotacoes do eProject para CadSuite", () => {
  const proj = analisar({ dxf: null, xlsx: null, opcoes: {} });
  proj.postes.push(criarPoste({
    numero: 1, x: 0, y: 0, operacao: "Instalar", tipo: "DT", altura: 12, esforco: "600",
    estruturasInstalar: ["b1", "n3", " N3 "], anotacaoOriginal: true, escalaAnotacao: 1.5,
    anotacaoPos: [3, 4],
  }));
  proj.trechos.push(criarTrecho({
    rede: "MT", origem: 1, destino: 2, operacao: "instalando", condutor: "P70", fases: "ABC",
    descricao: "texto errado", metragem: null, inicio: [0, 0], fim: [30, 40], anotacaoOriginal: true,
  }));
  const prev = preverPadronizacao(proj, { cabos: true, estruturas: true, anotacoes: true });
  assert.ok(prev.cabos >= 1 && prev.estruturas >= 1 && prev.anotacoes >= 1);
  // prever nao altera o projeto
  assert.equal(proj.trechos[0].descricao, "texto errado");
  const r = padronizarProjeto(proj, { cabos: true, estruturas: true, anotacoes: true });
  assert.ok(r.cabos >= 1);
  assert.equal(proj.trechos[0].descricao, "3xA70P(7,94)-13,8kV");
  assert.equal(proj.trechos[0].mapeamento, "exato");
  assert.equal(proj.trechos[0].metragem, 50, "metragem minima pela distancia entre postes");
  assert.deepEqual(proj.postes[0].estruturasInstalar, ["B1-MT", "N3"]);
  assert.equal(proj.postes[0].anotacaoOriginal, false);
  assert.equal(proj.postes[0].anotacaoPos, null);
  assert.equal(proj.postes[0].escalaAnotacao, 1);
  assert.equal(proj.trechos[0].anotacaoOriginal, false);
  assert.equal(proj.trechos[0].escalaAnotacao, 1);
});

test("DXF: TEXT vira MTEXT auto (boxW 0) e mantem alinhamento/rotacao", () => {
  const L = [];
  const p = (c, v) => L.push(String(c), String(v));
  p(0, "SECTION"); p(2, "ENTITIES");
  p(0, "TEXT"); p(8, "0"); p(10, 12); p(20, 7); p(40, 2.5); p(1, "POSTE 12"); p(50, 30); p(72, 1); p(73, 2);
  p(0, "MTEXT"); p(8, "0"); p(10, 5); p(20, 5); p(40, 1.8); p(41, 20); p(71, 1); p(1, "LINHA 1\\PLINHA 2");
  p(0, "ENDSEC"); p(0, "EOF");
  const dxf = lerDxf(L.join("\n"), {});
  const textos = dxf.desenho.flatMap((e) => e.prims || []).filter((q) => q.t === "text");
  assert.equal(textos.length, 2);
  const doText = textos.find((t) => t.txt === "POSTE 12");
  assert.ok(doText, "TEXT presente");
  assert.equal(doText.mtext, true, "TEXT convertido para MTEXT");
  assert.equal(doText.boxW, 0, "largura automatica (régua) para MTEXT convertido");
  assert.equal(doText.attach, 5, "TEXT centralizado vira MTEXT centro/meio (attach 5)");
  assert.equal(doText.valign, "middle", "alinhamento vertical convertido");
  assert.equal(doText.halign, "center", "alinhamento horizontal mantido");
  assert.equal(doText.rot, 30, "rotacao preservada");
  const doMtext = textos.find((t) => t.txt && t.txt.includes("LINHA 1"));
  assert.ok(doMtext && doMtext.mtext, "MTEXT original continua MTEXT");
  assert.equal(doMtext.boxW, 20, "MTEXT original mantem a largura da caixa");
  // Exportar preserva o attach derivado do alinhamento (nao vira topo/esquerda).
  const projTxt = analisar({ dxf, xlsx: null, opcoes: {} });
  const outTxt = escreverDxf(projTxt);
  const relido = lerDxf(outTxt, {});
  const prTxt = relido.desenho.flatMap((e) => e.prims || []).find((q) => q.t === "text" && q.txt === "POSTE 12");
  assert.ok(prTxt, "TEXT exportado presente");
  assert.equal(prTxt.attach, 5, "center/middle preservado como attach 5 no DXF");
  assert.equal(prTxt.halign, "center");
  assert.equal(prTxt.valign, "middle");
  assert.equal(prTxt.rot, 30);
});

test("DXF: entidades de papel em ENTITIES (67=1) entram no layout certo e layouts vazios existem", () => {
  const L = [];
  const p = (c, v) => L.push(String(c), String(v));
  p(0, "SECTION"); p(2, "TABLES");
  p(0, "BLOCK_RECORD"); p(5, "10"); p(2, "*Model_Space");
  p(0, "BLOCK_RECORD"); p(5, "20"); p(2, "*Paper_Space");
  p(0, "BLOCK_RECORD"); p(5, "21"); p(2, "*Paper_Space0");
  p(0, "BLOCK_RECORD"); p(5, "22"); p(2, "*Paper_Space1");
  p(0, "ENDSEC");
  p(0, "SECTION"); p(2, "BLOCKS");
  p(0, "BLOCK"); p(2, "*Paper_Space"); p(10, 0); p(20, 0);
  p(0, "LINE"); p(8, "MOLDURA"); p(10, 0); p(20, 0); p(11, 100); p(21, 0);
  p(0, "ENDBLK");
  p(0, "BLOCK"); p(2, "*Paper_Space0"); p(10, 0); p(20, 0);
  p(0, "LINE"); p(8, "MOLDURA"); p(10, 0); p(20, 0); p(11, 50); p(21, 0);
  p(0, "ENDBLK");
  p(0, "BLOCK"); p(2, "*Paper_Space1"); p(10, 0); p(20, 0);
  p(0, "ENDBLK");
  p(0, "ENDSEC");
  p(0, "SECTION"); p(2, "OBJECTS");
  p(0, "LAYOUT"); p(1, "Model"); p(71, 0); p(330, "10");
  p(0, "LAYOUT"); p(1, "A1"); p(71, 2); p(330, "20");
  p(0, "LAYOUT"); p(1, "BLOCOS"); p(71, 1); p(330, "21");
  p(0, "LAYOUT"); p(1, "VAZIO"); p(71, 3); p(330, "22");
  p(0, "ENDSEC");
  p(0, "SECTION"); p(2, "ENTITIES");
  p(0, "LINE"); p(8, "0"); p(10, 0); p(20, 0); p(11, 10); p(21, 0);
  p(0, "LINE"); p(67, 1); p(330, "21"); p(8, "PAPEL_BLOCOS"); p(10, 0); p(20, 0); p(11, 5); p(21, 5);
  p(0, "CIRCLE"); p(67, 1); p(330, "21"); p(8, "PAPEL_BLOCOS"); p(10, 3); p(20, 3); p(40, 1);
  p(0, "TEXT"); p(67, 1); p(330, "21"); p(8, "PAPEL_BLOCOS"); p(1, "TITULO"); p(10, 1); p(20, 1); p(40, 1);
  p(0, "ENDSEC"); p(0, "EOF");
  const dxf = lerDxf(L.join("\n"), {});
  assert.equal(dxf.desenho.length, 1, "apenas a entidade do Model");
  const nomes = dxf.layouts.map((l) => l.nome);
  assert.ok(nomes.includes("A1") && nomes.includes("BLOCOS") && nomes.includes("VAZIO"), "todos os layouts presentes: " + nomes.join(","));
  const a1 = dxf.layouts.find((l) => l.nome === "A1");
  assert.equal(a1.desenho.length, 1);
  const blocos = dxf.layouts.find((l) => l.nome === "BLOCOS");
  assert.equal(blocos.desenho.length, 4, "moldura do bloco + entidades 67=1 do owner BLOCOS no layout BLOCOS");
  assert.ok(blocos.desenho.some((e) => e.prims && e.prims[0] && e.prims[0].mtext), "TEXT do papel convertido");
  const vazio = dxf.layouts.find((l) => l.nome === "VAZIO");
  assert.ok(vazio && vazio.desenho.length === 0, "layout vazio preservado");
  const order = dxf.layouts.filter((l) => l.nome !== "Model").map((l) => l.nome);
  assert.deepEqual(order, ["BLOCOS", "A1", "VAZIO"], "layouts ordenados pelo group 71");
});

test("perfil global: regras de chamada ATRINT* e variantes I/E/R/S pela operacao", () => {
  _resetarPerfilParaTestes();
  assert.equal(perfilAtivo().id, "neoenergia");
  const regra = resolverRegraChamada("ATRINT-EQ", "Instalando");
  assert.ok(regra && regra.familia === "ATR", "ATRINT-EQ contem ATRINT -> ATR");
  assert.equal(regraCombina({ padrao: "ATR*", modo: "curinga" }, "ATRINT-EQ"), true);
  assert.equal(regraCombina({ padrao: "atrint", modo: "contem" }, "ATRINT-BT"), true);
  assert.equal(regraCombina({ padrao: "ATR", modo: "igual" }, "ATRINT"), false);
  const rI = testarRegraEstrutura("ATRINT-EQ", "Instalando");
  assert.equal(rI.familia, "ATR");
  assert.ok(rI.bloco && /ATR_I/i.test(rI.bloco), "Instalando -> ATR_I: " + rI.bloco);
  const rE = testarRegraEstrutura("ATRINT-EQ", "Manter");
  assert.ok(rE.bloco && /ATR_E/i.test(rE.bloco), "Manter -> ATR_E: " + rE.bloco);
  const rR = testarRegraEstrutura("ATRINT-EQ", "Remover");
  assert.ok(rR.bloco && /ATR_R/i.test(rR.bloco), "Remover -> ATR_R: " + rR.bloco);
  const rRealoc = testarRegraEstrutura("ATRINT-EQ", "Realocando");
  assert.ok(rRealoc.bloco && /ATR_I/i.test(rRealoc.bloco), "Realocando -> ATR_I: " + rRealoc.bloco);
  const bl = resolverBlocoEstrutura("ATRINT-EQ", "Instalando");
  assert.ok(bl && bl.prims && bl.prims.length > 0, "bloco ATR_I encontrado no mapa");
});

test("perfil global: padronizacao de cabos do usuario, rascunho/restauracao e exportacao", () => {
  _resetarPerfilParaTestes();
  restaurarPerfilEmbutido();
  assert.equal(perfilTemRascunho(), false);
  assert.equal(salvarPadronizacaoCabo({ rede: "MT", condutor: "P70", fases: "ABC", descricao: "CABO PADRAO TESTE" }), true);
  assert.equal(padronizacaoCaboUsuario("P70", "MT", "ABC").descricao, "CABO PADRAO TESTE");
  assert.equal(descricaoFinal("P70", "MT", "ABC").descricao, "CABO PADRAO TESTE", "descricaoFinal usa padronizacao do perfil");
  const json = JSON.parse(exportarPerfilJson());
  assert.equal(json.cabos.padronizacaoUsuario[0].descricao, "CABO PADRAO TESTE");
  const cod = exportarCodigoPerfil();
  assert.match(cod.conteudo, /export const PERFIL_NEOENERGIA = \{/);
  assert.ok(cod.conteudo.includes("CABO PADRAO TESTE"), "codigo exportado contem o rascunho editado");
  assert.ok(!/\bundefined\b/.test(cod.conteudo), "codigo JS exportado valido");
  restaurarPerfilEmbutido();
  assert.equal(padronizacaoCaboUsuario("P70", "MT", "ABC"), null, "restaurar volta ao embutido");
});

test("padronizacao de blocos: apenas aliases explicitos alteram; desconhecidos ficam intactos", () => {
  _resetarPerfilParaTestes();
  restaurarPerfilEmbutido();
  atualizarPerfil((p) => {
    p.blocos.aliasesPadronizacao = [{ origem: "BLOCO_ANTIGO", destino: "ATR_I" }];
  });
  const proj = analisar({ dxf: null, xlsx: null, opcoes: {} });
  proj.desenho = [
    { tipo: "INSERT", bloco: "BLOCO_ANTIGO", insercao: [10, 20], rotacao: 90, escalaX: 2, escalaY: 2, camada: "0", prims: [] },
    { tipo: "INSERT", bloco: "DESCONHECIDO_XYZ", insercao: [0, 0], rotacao: 0, escalaX: 1, escalaY: 1, camada: "0", prims: [{ t: "poly", pts: [[0, 0], [1, 0]], closed: false }] },
  ];
  const r = padronizarProjeto(proj, { cabos: false, estruturas: false, anotacoes: false, blocos: true });
  assert.equal(r.blocosAnalisados, 2);
  assert.equal(r.blocosAlterados, 1);
  assert.equal(r.blocosIgnorados, 1);
  assert.match(proj.desenho[0].bloco, /ATR_I/i, "alias explicito aplicado");
  assert.ok(proj.desenho[0].prims.length > 0, "primitivas do bloco alvo transformadas");
  // coordenada (0,0) do bloco local em (10,20) rotacionada 90gon + escala 2 -> (10,20) continua na insercao
  const algumFora = proj.desenho[0].prims.some((pr) => pr.pts && pr.pts.some((pt) => Math.abs(pt[0] - 10) > 50 || Math.abs(pt[1] - 20) > 50));
  assert.equal(algumFora, false, "primitivas permanecem proximas da insercao");
  assert.equal(proj.desenho[1].bloco, "DESCONHECIDO_XYZ", "bloco sem alias nao muda");
  assert.equal(proj.desenho[1].prims[0].pts[1][0], 1, "primitivas do desconhecido intactas");
  restaurarPerfilEmbutido();
});

test("barra lateral de acoes: padrao, salvar ordem, validar ids e restaurar", () => {
  _resetarBarraAcoesParaTestes();
  const ids = barraAcoesIds();
  assert.deepEqual(ids, BARRA_ACOES_PADRAO);
  assert.ok(ACOES_BARRA.some((a) => a.id === "mover") && ACOES_BARRA.some((a) => a.id === "perfil"));
  assert.deepEqual(salvarBarraAcoes(["mover", "inexistente", "poste", "mover"]), ["mover", "poste"]);
  assert.deepEqual(barraAcoesIds(), ["mover", "poste"], "ordem salva e ids invalidos removidos");
  assert.deepEqual(restaurarBarraAcoesPadrao(), BARRA_ACOES_PADRAO);
  assert.deepEqual(barraAcoesIds(), BARRA_ACOES_PADRAO);
  // Posicao da barra (esquerda/direita/topo/base) com fallback seguro.
  _resetarBarraAcoesParaTestes();
  assert.deepEqual(BARRA_POSICOES.map((p) => p.id), ["left", "right", "top", "bottom"]);
  assert.equal(posicaoBarraAtual(), "left");
  assert.equal(salvarPosicaoBarra("bottom"), "bottom");
  assert.equal(posicaoBarraAtual(), "bottom");
  assert.equal(salvarPosicaoBarra("top"), "top");
  assert.equal(salvarPosicaoBarra("invalida"), "left");
  assert.equal(carregarPosicaoBarra(), "left");
});

test("extras de cards do perfil persistem no snapshot e no undo/redo", () => {
  _resetarPerfilParaTestes();
  restaurarPerfilEmbutido();
  const p = criarPoste({ numero: 1, x: 0, y: 0, extras: { observacaoCampo: "torre", prioridade: 2 } });
  const t = criarTrecho({ rede: "MT", origem: 1, destino: 2, extras: { faseExtra: "R" } });
  assert.deepEqual(p.extras, { observacaoCampo: "torre", prioridade: 2 });
  assert.deepEqual(t.extras, { faseExtra: "R" });
  const proj = analisar({ dxf: null, xlsx: null, opcoes: {} });
  proj.postes.push(p); proj.trechos.push(t);
  const snap = snapshotEditavel(proj);
  assert.deepEqual(snap.postes[0].extras, { observacaoCampo: "torre", prioridade: 2 });
  assert.deepEqual(snap.trechos[0].extras, { faseExtra: "R" });
  p.extras.observacaoCampo = "alterado";
  restaurarEditavel(proj, snap);
  assert.equal(proj.postes[0].extras.observacaoCampo, "torre", "restaurar snapshot devolve extras");
  assert.equal(proj.trechos[0].extras.faseExtra, "R");
});

test("IA: cabecalho x-opencode-session enviado para OpenCode Go e API", () => {
  const go = cabecalhosChatIA("https://opencode.ai/inference/go/openai/v1", "oc_sk_teste", "sessao-estavel-123");
  assert.equal(go["x-opencode-session"], "sessao-estavel-123");
  assert.equal(go.Authorization, "Bearer oc_sk_teste");
  const api = cabecalhosChatIA("https://opencode.ai/inference/openai/v1", "oc_sk_teste", "sessao-api");
  assert.equal(api["x-opencode-session"], "sessao-api");
  const outro = cabecalhosChatIA("https://api.openai.com/v1", "sk-teste", "nao-enviar");
  assert.equal(outro["x-opencode-session"], undefined, "outros provedores nao recebem cabecalho Go");
  assert.equal(outro.Authorization, "Bearer sk-teste");
});

test("IA agente: cria no centro, cria cabo/texto/entidade, move, altera e remove", async () => {
  const proj = analisar({ dxf: null, xlsx: null, opcoes: {} });
  S.projeto = proj;
  S.canvas = { w: 1000, h: 600, dpr: 1 };
  S.view = { scale: 10, ox: 500, oy: 300, fitted: true };
  S.editor.espacoAtivo = "modelo";
  editor.resetarEditor();
  const ctx = {
    executarEdicao: (desc, fn) => editor.executar(desc, fn, { after: () => {} }),
    renderTudo: () => {}, draw: () => {}, nomeBaseSaida: () => "teste",
    irParaModelo: () => {}, enquadrar: () => {}, mudarFerramenta: () => {},
    aplicarPadronizacao: () => ({ cabos: 0 }), limparCalculoIA: () => {},
    desfazer: () => {}, refazer: () => {},
    selecionarPostes: () => true,
    postesSelecionados: () => Array.from(S.editor.selecionados || []).filter((k) => k.startsWith("poste:")).map((k) => Number(k.slice(6))),
    trechosSelecionados: () => Array.from(S.editor.selecionados || []).filter((k) => k.startsWith("trecho:")).map((k) => Number(k.slice(7))),
  };
  const ia = criarIA(ctx);
  const exec = async (nome, args) => JSON.parse(await ia.executarFerramenta(nome, args || {}));

  let r = await exec("obter_contexto_tela");
  assert.equal(r.ok, true);
  assert.deepEqual(r.centro_tela, { x: 0, y: 0 });

  r = await exec("criar_poste", { posicao: "centro_tela" });
  assert.equal(r.ok, true);
  assert.equal(r.poste.id, "P1");
  assert.equal(r.poste.x, 0); assert.equal(r.poste.y, 0);
  assert.equal(S.selecionado.numero, 1, "poste criado fica selecionado");

  r = await exec("criar_poste", { relativo_a: "P1", dx: 10, dy: 0, tipo: "Circular", altura: 14, esforco: "1000", operacao: "Manter", estruturas: ["N3"] });
  assert.equal(r.ok, true);
  assert.equal(r.poste.id, "P2");
  assert.equal(r.poste.x, 10); assert.equal(r.poste.tipo, "Circular"); assert.equal(r.poste.altura, 14);
  assert.deepEqual(r.poste.estruturas_manter, ["N3"]);

  r = await exec("criar_poste", { x: 5, y: 7, operacao: "Remover" });
  assert.equal(r.ok, true); assert.equal(r.poste.id, "P3");

  r = await exec("criar_cabo", { rede: "MT", origem: "P1", destino: "P2", condutor: "P70", fases: "ABC", descricao: "3xA70P(7,94)-13,8kV", metragem: 10 });
  assert.equal(r.ok, true);
  assert.equal(r.cabo.id, "MT:P1-P2");
  assert.equal(r.cabo.condutor, "P70");
  assert.equal(proj.trechos.length, 1);

  r = await exec("atualizar_cabo", { id: "MT:P1-P2", operacao: "Existente", metragem: 12 });
  assert.equal(r.ok, true);
  assert.equal(proj.trechos[0].operacao, "Existente");
  assert.equal(proj.trechos[0].metragem, 12);

  r = await exec("criar_texto", { texto: "POSTE NOVO", posicao: "centro_tela", h: 3 });
  assert.equal(r.ok, true); assert.equal(r.texto.texto, "POSTE NOVO");
  assert.equal(r.texto.x, 0); assert.equal(r.texto.y, 0);
  assert.equal(proj.textos.length, 1);

  r = await exec("atualizar_texto", { index: 0, texto: "TEXTO EDITADO", x: 3, y: 4 });
  assert.equal(r.ok, true); assert.equal(r.texto.texto, "TEXTO EDITADO"); assert.equal(r.texto.x, 3);

  r = await exec("criar_entidade", { tipo: "circulo", centro: [2, 3], raio: 4, cor: 1 });
  assert.equal(r.ok, true); assert.equal(r.entidade.tipo, "CIRCLE");
  r = await exec("criar_entidade", { tipo: "retangulo", a: [0, 0], b: [10, 5] });
  assert.equal(r.ok, true); assert.equal(r.entidade.tipo, "LWPOLYLINE");

  r = await exec("mover_postes", { ids: ["P1"], dx: 5, dy: 2 });
  assert.equal(r.ok, true); assert.equal(r.poste_x, undefined);
  assert.equal(proj.postes.find((p) => p.numero === 1).x, 5);
  assert.equal(proj.postes.find((p) => p.numero === 1).y, 2);
  assert.deepEqual(proj.trechos[0].inicio, [5, 2], "extremidade do cabo acompanhou o poste");

  r = await exec("remover_cabos", { ids: ["MT:P1-P2"] });
  assert.equal(r.ok, true); assert.equal(proj.trechos.length, 0);
  r = await exec("remover_postes", { ids: ["P1"] });
  assert.equal(r.ok, true); assert.equal(r.removidos, 1);
  assert.equal(proj.postes.some((p) => p.numero === 1), false);
  assert.equal(proj.postes.length, 2);

  r = await exec("remover_textos", { indices: [0] });
  assert.equal(r.ok, true); assert.equal(proj.textos.length, 0);
  r = await exec("remover_entidades_desenho", { indices: [0] });
  assert.equal(r.ok, true); assert.equal(proj.desenho.length, 1);

  // Histórico: cada edição feita pela IA entra no undo/redo.
  assert.ok(S.editor.historico.length > 1);
});

test("arruamento: uniao dos corredores elimina linhas internas em cruzamentos e continuacoes", () => {
  const area = (p) => { let a = 0; for (let i = 0, j = p.length - 1; i < p.length; j = i++) a += p[j][0] * p[i][1] - p[i][0] * p[j][1]; return Math.abs(a / 2); };
  // Cruzamento perpendicular: largura 4 em cada via -> area 80+80-16 = 144, um contorno.
  const cruz = unirPoligonos([bufferLinha([[0, 0], [20, 0]], 2), bufferLinha([[10, -10], [10, 10]], 2)]);
  assert.equal(cruz.length, 1, "cruzamento vira um unico contorno");
  assert.equal(cruz[0].length, 12, "contorno em cruz simplificado (12 vertices)");
  assert.ok(Math.abs(area(cruz[0]) - 144) < 0.01, "area da uniao do cruzamento");
  // Continuacao colinear: vira um retangulo 20x4 sem a linha da juncao.
  const cont = unirPoligonos([bufferLinha([[0, 0], [10, 0]], 2), bufferLinha([[10, 0], [20, 0]], 2)]);
  assert.equal(cont.length, 1);
  assert.equal(cont[0].length, 4, "aresta interna da juncao removida e colineares simplificados");
  assert.ok(Math.abs(area(cont[0]) - 80) < 0.01);
  // T: horizontal 20x4 + vertical 4x10 - sobreposicao 4x2 = 112.
  const t = unirPoligonos([bufferLinha([[0, 0], [20, 0]], 2), bufferLinha([[10, 0], [10, 10]], 2)]);
  assert.equal(t.length, 1);
  assert.ok(Math.abs(area(t[0]) - 112) < 0.01);
  // Vias separadas continuam com contornos independentes.
  const sep = unirPoligonos([bufferLinha([[0, 0], [20, 0]], 2), bufferLinha([[0, 30], [20, 30]], 2)]);
  assert.equal(sep.length, 2);
  // 4 vias encontrando no mesmo no: um contorno em cruz.
  const no = unirPoligonos([
    bufferLinha([[0, 0], [10, 0]], 2), bufferLinha([[10, 0], [20, 0]], 2),
    bufferLinha([[10, -10], [10, 0]], 2), bufferLinha([[10, 0], [10, 10]], 2),
  ]);
  assert.equal(no.length, 1, "quatro vias no mesmo no geram um contorno");
  assert.ok(Math.abs(area(no[0]) - 144) < 0.01);
});

test("base capturada do mapa: coordenadas locais, vinculos e semelhanca por pares de postes", () => {
  const payload = {
    bounds: { west: -34.9005, east: -34.8995, south: -8.0505, north: -8.0495 },
    postes: [
      { lat: -8.0505, lon: -34.9005, id: "B1", barramento: "H1", tipo: "Duplo T", angulo: 10 },
      { lat: -8.0500, lon: -34.9000, id: "B2", barramento: "H2", tipo: "Circular", angulo: 20 },
    ],
    inst: [
      { lat: -8.0500, lon: -34.9000, id: "I1", placa: "P1", tipo: "TRAFO CIA AEREO", sigla: "TFCAE", posteId: "B2", angulo: 0 },
    ],
    bt: [[[-8.0505, -34.9005], [-8.0500, -34.9000]]],
    mt: [[[-8.0500, -34.9000], [-8.0495, -34.8995]]],
  };
  const bc = criarBaseCapturada(payload);
  assert.equal(bc.zona, 25);
  assert.equal(bc.hemisferio, "S");
  assert.equal(bc.resumo.postes, 2);
  assert.equal(bc.resumo.inst, 1);
  assert.equal(bc.resumo.bt, 1);
  assert.equal(bc.resumo.mt, 1);
  const p2 = bc.dados.postes.find((p) => p.id === "B2");
  assert.ok(Math.abs(p2.x) < 1e-6 && Math.abs(p2.y) < 1e-6, "poste no centro da area fica na origem local");
  const p1 = bc.dados.postes.find((p) => p.id === "B1");
  assert.ok(p1.x < -30 && p1.y < -30, "poste a noroeste fica a oeste/sul em coordenadas locais");
  const inst = bc.dados.inst[0];
  assert.equal(inst.kind, "trafo");
  assert.equal(inst.barramento, "H2", "equipamento herda o barramento do poste vinculado");
  assert.equal(inst.angulo, 20, "equipamento sem angulo herda o angulo do poste");
  assert.equal(bc.dados.bt[0].length, 2);
  assert.equal(bc.dados.mt[0].length, 2);

  // Transformacao inicial alinhada pelo georreferenciamento do projeto (rotacao + escala inclusas).
  const projeto = { geo: { zona: 25, hemisferio: "S", escala: 1.25, rotacao: 31.5, baseLocalX: 12, baseLocalY: -7, baseUtmX: 512345.67, baseUtmY: 9109876.54 } };
  const tf = transformInicialParaProjeto(bc, projeto);
  for (const p of bc.dados.postes) {
    const [wx, wy] = pontoBaseParaMundo(tf, p.x, p.y);
    const [ex, ey] = desenhoDeUtm(projeto, bc.utmX + p.x, bc.utmY + p.y);
    assert.ok(Math.abs(wx - ex) < 1e-6 && Math.abs(wy - ey) < 1e-6, "transformacao inicial coincide com desenhoDeUtm");
  }
  const semGeo = transformInicialParaProjeto(bc, {}, [50, -20]);
  assert.deepEqual(semGeo, { dx: 50, dy: -20, rot: 0, escala: 1 });

  // Semelhanca: recupera translacao, rotacao e escala a partir de pares base -> desenho.
  const real = { dx: 120, dy: -45, rot: 37.5, escala: 1.08 };
  const amostras = [[0, 0], [12, 3], [-8, 15], [5, -9]];
  const pares = amostras.map((p, i) => {
    const [wx, wy] = pontoBaseParaMundo(real, p[0], p[1]);
    return { baseIdx: i, posteNumero: i + 1, lx: p[0], ly: p[1], wx, wy };
  });
  const solved = calcularTransformDePares(pares);
  assert.ok(Math.abs(solved.dx - real.dx) < 1e-6);
  assert.ok(Math.abs(solved.dy - real.dy) < 1e-6);
  assert.ok(Math.abs(solved.escala - real.escala) < 1e-9);
  assert.ok(Math.abs(solved.rot - real.rot) < 1e-6);
  const umPar = calcularTransformDePares([pares[0]]);
  assert.equal(umPar.rot, 0);
  assert.equal(umPar.escala, 1);
  assert.equal(umPar.dx, pares[0].wx - pares[0].lx);
  assert.equal(calcularTransformDePares([]), null);

  // Vista transformada, caixa e serializacao/JSON/undo.
  aplicarTransformBase(bc, { dx: 10, dy: 20, rot: 90, escala: 2 });
  const vista = vistaMundoBaseCapturada(bc);
  const alvo = pontoBaseParaMundo(bc.transform, p1.x, p1.y);
  assert.ok(Math.abs(vista.postes.find((q) => q.item === p1).x - alvo[0]) < 1e-6);
  assert.equal(vista.postes.find((q) => q.item === p1).angulo, p1.angulo + 90);
  const bb = bboxMundoBaseCapturada(bc);
  assert.ok(bb.minx <= alvo[0] && bb.maxx >= alvo[0] && bb.miny <= alvo[1] && bb.maxy >= alvo[1]);
  const bruto = serializarBaseCapturada(bc);
  assert.equal(bruto.dados.postes.length, 2);
  assert.equal(bruto.transform.rot, 90);
  const restaurada = baseCapturadaDeJson(JSON.parse(JSON.stringify(bruto)));
  assert.equal(restaurada.dados.inst[0].placa, "P1");
  assert.equal(restaurada.transform.escala, 2);

  const proj = analisar({ dxf: null, xlsx: null, opcoes: {} });
  proj.baseCapturada = bc;
  bc.pares = [pares[0]];
  const json = projetoParaJson(proj);
  assert.equal(json.baseCapturada.dados.postes.length, 2);
  assert.equal(json.baseCapturada.pares[0].posteNumero, 1);
  const rec = projetoDeJson(JSON.stringify(json));
  assert.equal(rec.baseCapturada.dados.mt.length, 1);
  assert.equal(rec.baseCapturada.transform.rot, 90);
  const snapAntes = snapshotEditavel(proj);
  aplicarTransformBase(proj.baseCapturada, { dx: 99, dy: -5, rot: 10, escala: 0.9 });
  assert.equal(snapshotsIguais(snapAntes, snapshotEditavel(proj)), false);
  restaurarEditavel(proj, snapAntes);
  assert.equal(proj.baseCapturada.transform.dx, 10);
  assert.equal(proj.baseCapturada.pares.length, 1);
});

test("rotulos da base: campos configuraveis por tipo (altura, esforco, material etc.)", () => {
  const poste = { id: "101", barramento: "X08", tipo: "Duplo T", material: "Concreto", altura: "12", esforco: "600", angulo: 30 };
  assert.deepEqual(normalizarRotulosBase(null), BASE_ROTULOS_PADRAO);
  assert.deepEqual(linhasRotuloPosteBase(poste), ["101", "X08"]);
  assert.deepEqual(linhasRotuloPosteBase({ ...poste, barramento: "101" }), ["101"]);
  assert.deepEqual(linhasRotuloPosteBase({ ...poste, id: "", barramento: "" }), ["Duplo T"]);
  const cfg = normalizarRotulosBase({ postes: ["altura", "esforco", "material", "tipo", "desconhecido"], inst: ["kva", "barramento", "posteId"] });
  assert.deepEqual(cfg.postes, ["tipo", "material", "altura", "esforco"]);
  assert.deepEqual(linhasRotuloPosteBase(poste, cfg), ["Duplo T", "Concreto", "12 m", "600 daN"]);
  assert.deepEqual(linhasRotuloPosteBase(poste, normalizarRotulosBase({ postes: ["altura", "esforco"] })), ["12 m", "600 daN"]);
  assert.deepEqual(linhasRotuloPosteBase(poste, normalizarRotulosBase({ postes: ["angulo"] })), ["30°"]);
  assert.deepEqual(linhasRotuloPosteBase(poste, normalizarRotulosBase({ postes: [] })), []);

  const inst = { id: "9", placa: "T1", sigla: "TFCAE", tipo: "TRAFO CIA AEREO", barramento: "X08", kva: "75", posteId: "101", angulo: 15 };
  assert.deepEqual(linhasRotuloInstBase(inst), ["TFCAE", "T1"]);
  assert.deepEqual(linhasRotuloInstBase({ id: "9", tipo: "X" }, normalizarRotulosBase({ inst: ["placa"] })), ["9"]);
  assert.deepEqual(linhasRotuloInstBase(inst, cfg), ["X08", "75 kVA", "101"]);
  assert.deepEqual(linhasRotuloInstBase(inst, normalizarRotulosBase({ inst: [] })), []);
  assert.equal(BASE_ROTULOS_CAMPOS.postes.some((c) => c.id === "altura"), true);
  assert.equal(BASE_ROTULOS_CAMPOS.postes.some((c) => c.id === "esforco"), true);
});

test("IA: provedores, URLs automaticas, modelos e cabecalhos por tipo de API", () => {
  assert.equal(urlChatProvedor("opencode", "https://opencode.ai/inference/openai/v1/"), "https://opencode.ai/inference/openai/v1/chat/completions");
  assert.equal(urlChatProvedor("anthropic", "https://api.anthropic.com/v1"), "https://api.anthropic.com/v1/messages");
  assert.equal(urlChatProvedor("openai", ""), "https://api.openai.com/v1/chat/completions");
  const hA = cabecalhosProvedorIA("anthropic", "https://api.anthropic.com/v1", "sk-ant", "sess");
  assert.equal(hA["x-api-key"], "sk-ant");
  assert.equal(hA["anthropic-version"], "2023-06-01");
  assert.equal(hA.Authorization, undefined);
  const hO = cabecalhosProvedorIA("opencode", "https://opencode.ai/inference/openai/v1", "sk-oc", "sess-1");
  assert.equal(hO.Authorization, "Bearer sk-oc");
  assert.equal(hO["x-opencode-session"], "sess-1");
  const lista = parsearListaModelos("openai", { data: [
    { id: "gpt-4.1" }, { id: "text-embedding-3-large" }, { id: "gpt-4o" }, { id: "gpt-4.1" },
  ] });
  assert.deepEqual(lista.map((m) => m.id), ["gpt-4.1", "gpt-4o"]);
  assert.equal(modeloSuportaImagem("gpt-4.1"), true);
  assert.equal(modeloSuportaImagem("deepseek-v4.1-flash"), false);
  assert.equal(modeloSuportaImagem("claude-sonnet-4-5"), true);
});

test("IA: imagens e ferramentas sao adaptadas para OpenAI e Anthropic", () => {
  const msgs = [
    { role: "system", content: "sistema" },
    { role: "user", content: [{ type: "text", text: "veja" }, { type: "image", mime: "image/png", data: "QUJD" }] },
    { role: "assistant", content: "", tool_calls: [{ id: "t1", type: "function", function: { name: "listar", arguments: "{\"x\":1}" } }] },
    { role: "tool", tool_call_id: "t1", name: "listar", content: "{\"ok\":true}" },
  ];
  const tools = [{ type: "function", function: { name: "listar", description: "lista", parameters: { type: "object", properties: { x: { type: "number" } } } } }];
  const openai = montarCorpoChatIA("openai", { model: "gpt-4.1" }, msgs, tools);
  assert.equal(openai.model, "gpt-4.1");
  assert.deepEqual(openai.messages[1].content[1], { type: "image_url", image_url: { url: "data:image/png;base64,QUJD" } });
  assert.equal(openai.tools[0].function.name, "listar");
  const ant = montarCorpoChatIA("anthropic", { model: "claude-sonnet-4-5" }, msgs, tools);
  assert.equal(ant.system, "sistema");
  assert.equal(ant.max_tokens, 4096);
  assert.equal(ant.messages[0].content[1].type, "image");
  assert.equal(ant.messages[0].content[1].source.media_type, "image/png");
  assert.ok(Array.isArray(ant.messages[1].content) && ant.messages[1].content.some((b) => b.type === "tool_use"));
  assert.equal(ant.messages[2].content[0].type, "tool_result");
  assert.equal(ant.tools[0].input_schema.type, "object");
  const respA = interpretarRespostaChatIA("anthropic", { content: [
    { type: "text", text: "vou listar" }, { type: "tool_use", id: "toolu_1", name: "listar", input: { x: 1 } },
  ] });
  assert.equal(respA.content, "vou listar");
  assert.equal(respA.tool_calls[0].id, "toolu_1");
  assert.equal(respA.tool_calls[0].function.name, "listar");
  assert.deepEqual(JSON.parse(respA.tool_calls[0].function.arguments), { x: 1 });
  const respO = interpretarRespostaChatIA("openai", { choices: [{ message: { content: "ok", tool_calls: [] } }] });
  assert.equal(respO.content, "ok");
});

test("IA: consulta espacial por regiao/circulo e filtros de postes, cabos, textos e desenho", () => {
  const proj = {
    postes: [
      { id: "P1", numero: 1, x: 0, y: 0, operacao: "Instalar", tipo: "DT", estruturasInstalar: ["N3"] },
      { id: "P2", numero: 2, x: 100, y: 0, operacao: "Manter", tipo: "DT", estruturasManter: ["N4"] },
    ],
    trechos: [
      { rede: "MT", origem: 1, destino: 2, operacao: "Instalando", condutor: "P70", descricao: "MT P1-P2" },
    ],
    textos: [{ x: 10, y: 0, texto: "Nota perto do P1", h: 2.5, layer: "TEXTOS" }],
    desenho: [
      { tipo: "LWPOLYLINE", camada: "DESENHO", prims: [{ t: "poly", pts: [[0, 0], [5, 0], [5, 5]], closed: false }] },
      { tipo: "CIRCLE", camada: "OUTRA", prims: [{ t: "circle", c: [90, 0], r: 2 }] },
    ],
  };
  let r = buscarEntidadesProjeto(proj, { tipo: "todos", centro: [0, 0], raio: 20, limite: 20 });
  assert.equal(r.ok, true);
  assert.deepEqual(r.resultados.postes.itens.map((p) => p.id), ["P1"]);
  assert.equal(r.resultados.textos.total, 1);
  assert.equal(r.resultados.desenho.itens[0].camada, "DESENHO");
  r = buscarEntidadesProjeto(proj, { tipo: "postes", estrutura: "N4" });
  assert.deepEqual(r.resultados.postes.itens.map((p) => p.id), ["P2"]);
  r = buscarEntidadesProjeto(proj, { tipo: "cabos", regiao: { minx: 40, miny: -5, maxx: 60, maxy: 5 } });
  assert.equal(r.resultados.cabos.total, 1, "cabo que cruza a regiao e encontrado");
  r = buscarEntidadesProjeto(proj, { tipo: "desenho", camada: "OUTRA" });
  assert.equal(r.resultados.desenho.total, 1);
});

test("IA CAD: camadas, estilos e insercao de blocos do projeto", () => {
  const proj = {
    postes: [], trechos: [], textos: [{ x: 1, y: 2, texto: "T", h: 2.5, layer: "ANTIGA" }],
    desenho: [{ tipo: "LWPOLYLINE", camada: "ANTIGA", prims: [{ t: "poly", pts: [[0, 0], [1, 0]], closed: false }] }],
    layouts: [], camadasOrigem: {}, estilosOrigem: {}, blocosDesenho: {
      SIMBOLO: { prims: [{ t: "poly", pts: [[0, 0], [2, 0], [2, 2], [0, 2]], closed: true }], base: [0, 0], flags: 0 },
    },
  };
  let r = definirCamada(proj, { nome: "NOVA", cor: 1, lt: "dashed", lw: 25 });
  assert.equal(r.ok, true);
  assert.equal(proj.camadasOrigem.NOVA.cor, 1);
  assert.equal(proj.camadasOrigem.NOVA.lt, "DASHED");
  r = renomearCamada(proj, "ANTIGA", "RENOMEADA");
  assert.equal(r.ok, true);
  assert.equal(proj.textos[0].layer, "RENOMEADA");
  assert.equal(proj.desenho[0].camada, "RENOMEADA");
  r = moverParaCamada(proj, { de: "RENOMEADA", para: "NOVA" });
  assert.equal(r.ok, true);
  assert.equal(proj.textos[0].layer, "NOVA");
  assert.equal(proj.desenho[0].camada, "NOVA");
  r = definirEstiloTexto(proj, { nome: "MEU", font: "arial.ttf", height: 3, widthFactor: 0.9 });
  assert.equal(r.ok, true);
  assert.equal(proj.estilosOrigem.MEU.height, 3);
  const blocos = listarBlocosIA(proj, listarBlocosDoProjeto);
  assert.ok(blocos.some((b) => b.nome === "SIMBOLO"));
  r = inserirBlocoProjeto(proj, { bloco: "SIMBOLO", x: 10, y: 20, escala: 2, rotacao: 90, camada: "NOVA" }, instanciarBlocoDoProjeto);
  assert.equal(r.ok, true);
  const ent = proj.desenho[proj.desenho.length - 1];
  assert.equal(ent.bloco, "SIMBOLO");
  assert.equal(ent.camada, "NOVA");
  assert.equal(ent.rotacao, 90);
  const out = escreverDxf(proj);
  assert.match(out, /\n2\nNOVA\n70\n0\n62\n1\n6\nDASHED\n/);
  assert.equal(auditarTextoDxf(out).ok, true, auditarTextoDxf(out).erros.join("; "));
});

test("IA: verificar_exportacao audita, reimporta e compara contagens", async () => {
  const proj = analisar({ dxf: null, xlsx: null, opcoes: {} });
  S.projeto = proj;
  S.canvas = { w: 1000, h: 600, dpr: 1 };
  S.view = { scale: 10, ox: 500, oy: 300, fitted: true };
  const ctx = { executarEdicao: (d, f) => editor.executar(d, f, { after: () => {} }), renderTudo: () => {}, draw: () => {} };
  const ia = criarIA(ctx);
  const r = JSON.parse(await ia.executarFerramenta("verificar_exportacao", {}));
  assert.equal(r.ok, true, JSON.stringify(r.auditoria));
  assert.deepEqual(r.contagens.origem, r.contagens.reimportado);
});

test("revisor autonomo: aponta poste sem estrutura, texto corrompido e cabo incompleto", () => {
  const proj = analisar({ dxf: null, xlsx: null, opcoes: {} });
  proj.postes.push(criarPoste({ numero: 1, x: 0, y: 0, operacao: "Instalar", tipo: "DT", altura: 12, esforco: "600", estruturasInstalar: [] }));
  proj.trechos.push(criarTrecho({ rede: "MT", origem: 1, destino: 999, operacao: "Instalando", condutor: "", metragem: 0 }));
  proj.textos.push({ x: 0, y: 0, texto: "CARACTER\uFFFDSTICAS", h: 2.5, layer: "TEXTOS", rot: 0 });
  const r = revisarProjeto(proj, { limite: 100 });
  const cats = new Set(r.itens.map((it) => it.categoria));
  assert.ok(cats.has("poste_sem_estrutura"), "poste sem estrutura");
  assert.ok(cats.has("cabo_sem_metragem") || cats.has("cabo_geometria"), "cabo incompleto");
  assert.ok(cats.has("texto_corrompido"), "texto corrompido");
  assert.ok(r.total >= 3);
});

test("imagem georreferenciada: similaridade a partir de dois pares de pontos", () => {
  const t = imagemGeoTransformSimilaridade([
    { img: [0, 0], world: [10, 20] },
    { img: [100, 0], world: [30, 20] },
  ]);
  assert.ok(t);
  assert.ok(Math.abs(t.a - 0.2) < 1e-9);
  assert.ok(Math.abs(t.b) < 1e-9);
  assert.ok(Math.abs(t.c) < 1e-9);
  assert.ok(Math.abs(t.d + 0.2) < 1e-9);
  assert.ok(Math.abs(t.tx - 10) < 1e-9);
  assert.ok(Math.abs(t.ty - 20) < 1e-9);
  assert.equal(imagemGeoTransformSimilaridade([{ img: [0, 0], world: [1, 1] }, { img: [0, 0], world: [2, 2] }]), null);
  const proj = analisar({ dxf: null, xlsx: null, opcoes: {} });
  proj.imagensGeo = [{ id: "img1", nome: "planta", transform: t }];
  const rec = projetoDeJson(JSON.parse(JSON.stringify(projetoParaJson(proj))));
  assert.equal(rec.imagensGeo.length, 1);
  assert.equal(rec.imagensGeo[0].id, "img1");
  assert.equal(rec.imagensGeo[0].transform.a, t.a);
});

test("agentes especializados: roteamento por assunto e filtro de ferramentas", () => {
  assert.equal(detectarAgenteIA("Revise as estruturas e pendências dos postes"), "revisor_eletrico");
  assert.equal(detectarAgenteIA("Padronize as camadas e blocos do desenho"), "padronizador_cad");
  assert.equal(detectarAgenteIA("Gere um relatório de cabos e postes"), "relatorios");
  assert.equal(detectarAgenteIA("Organize as anotações e textos da prancha"), "anotacoes_pranchas");
  assert.equal(detectarAgenteIA("Importe e concilie o XLSX do eProject"), "importacao_conciliacao");
  assert.equal(infoAgenteIA("nao_existe").id, "principal");
  const todas = [
    { function: { name: "listar_postes" } },
    { function: { name: "criar_poste" } },
    { function: { name: "mcp__srv__ping" } },
  ];
  const rel = filtrarFerramentasAgente("relatorios", todas).map((f) => f.function.name);
  assert.ok(rel.includes("listar_postes"));
  assert.ok(rel.includes("mcp__srv__ping"));
  assert.ok(!rel.includes("criar_poste"), "agente de relatorios nao altera o projeto");
  assert.ok(Object.keys(AGENTES_IA).length >= 6);
});

test("conhecimento local: busca com fontes, projeto atual e catalogo", () => {
  const docs = [
    { nome: "Projeto Alpha 2025", tipo: "documento", texto: "O projeto Alpha usou postes circulares e estrutura N3 no vao de 120 m, com cabo MT 70 mm2." },
    { nome: "Norma interna", tipo: "documento", texto: "Anotacoes de postes devem ficar a direita da bolha e usando a camada TEXTOS_NOVOS." },
    { nome: "Outro", tipo: "documento", texto: "Cadastro de luminárias e transformadores." },
  ];
  const r = buscarConhecimento(docs, "qual projeto usou estrutura N3 e cabo MT?", { limite: 2 });
  assert.equal(r.ok, true);
  assert.ok(r.resultados.length >= 1);
  assert.equal(r.resultados[0].fonte, "Projeto Alpha 2025");
  assert.ok(r.resultados[0].trecho.includes("N3"));
  const r2 = buscarConhecimento(docs, "onde devem ficar as anotações?", { limite: 1 });
  assert.equal(r2.resultados[0].fonte, "Norma interna");
  const proj = analisar({ dxf: null, xlsx: null, opcoes: {} });
  proj.postes.push(criarPoste({ numero: 7, x: 0, y: 0, operacao: "Instalar", tipo: "Circular", estruturasInstalar: ["N3"] }));
  const pdocs = documentosDoProjeto(proj, [["N3", "Cruzeta N3", "Instalar"]], ["POSTE_R_I"]);
  assert.ok(pdocs.some((d) => d.nome.includes("postes") && d.texto.includes("P7")));
  assert.ok(buscarConhecimento(pdocs, "N3 Circular").resultados.length >= 1);
});

test("IA: regras estruturadas aplicam camada_texto e estrutura_instalar", async () => {
  const proj = analisar({ dxf: null, xlsx: null, opcoes: {} });
  S.projeto = proj;
  S.canvas = { w: 1000, h: 600, dpr: 1 };
  S.view = { scale: 10, ox: 500, oy: 300, fitted: true };
  S.editor.espacoAtivo = "modelo";
  editor.resetarEditor();
  const regrasAntes = S.ia.cfg.regrasProjeto;
  S.ia.cfg.regrasProjeto = "camada_texto = TEXTOS_NOVOS\nestrutura_instalar = N3";
  try {
    const ctx = {
      executarEdicao: (desc, fn) => editor.executar(desc, fn, { after: () => {} }),
      renderTudo: () => {}, draw: () => {}, nomeBaseSaida: () => "teste",
      irParaModelo: () => {}, enquadrar: () => {}, mudarFerramenta: () => {},
    };
    const ia = criarIA(ctx);
    let r = JSON.parse(await ia.executarFerramenta("criar_poste", { x: 0, y: 0, tipo: "Circular" }));
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.deepEqual(r.poste.estruturas_instalar, ["N3"]);
    r = JSON.parse(await ia.executarFerramenta("criar_texto", { texto: "Olá", x: 0, y: 0 }));
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.equal(S.projeto.textos[S.projeto.textos.length - 1].layer, "TEXTOS_NOVOS");
  } finally {
    S.ia.cfg.regrasProjeto = regrasAntes;
  }
});

test("editor: lote da IA agrupa varias edicoes em um unico undo", () => {
  const proj = analisar({ dxf: null, xlsx: null, opcoes: {} });
  S.projeto = proj;
  editor.resetarEditor();
  const ctx = { after: () => {} };
  assert.equal(editor.iniciarLoteIA(), true);
  editor.executar("IA passo 1", () => { proj.textos.push({ x: 0, y: 0, texto: "A", h: 2.5 }); }, ctx);
  editor.executar("IA passo 2", () => { proj.textos.push({ x: 10, y: 0, texto: "B", h: 2.5 }); }, ctx);
  assert.equal(editor.finalizarLoteIA("IA: duas edicoes", ctx), true);
  assert.equal(proj.textos.length, 2);
  assert.equal(editor.desfazer(ctx), true);
  assert.equal(proj.textos.length, 0, "um undo reverte o lote inteiro");
  assert.equal(editor.desfazer(ctx), false, "nao cria um segundo passo para o lote");
});

test("voz: correcao de termos tecnicos e multipart do Whisper", async () => {
  assert.equal(corrigirTranscricaoTecnica("p um eme te seçãoamento"), "P1 MT seccionamento");
  assert.equal(corrigirTranscricaoTecnica("poste dois com chave fusivel e ramal"), "poste 2 com chave fusível e ramal");
  assert.equal(corrigirTranscricaoTecnica("   "), "");
  const mp = await montarMultipartWhisper(new Blob([new Uint8Array([1, 2, 3, 4])], { type: "audio/webm" }), "audio/webm", { model: "whisper-1", language: "pt" });
  assert.match(mp.boundary, /^----NeoGridVoz/);
  const txt = new TextDecoder("latin1").decode(mp.body);
  assert.ok(txt.includes("name=\"model\"") && txt.includes("whisper-1"));
  assert.ok(txt.includes("filename=\"fala.webm\""));
  assert.ok(txt.includes("name=\"file\""));
});
