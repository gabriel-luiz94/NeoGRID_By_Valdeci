/* Aba CadSuite: projeto enviado pelo plugin do nanoCAD, com associacao
   ponto -> poste do NeoGrid e devolucao dos barramentos para o desenho. */

import { bus } from '../../core/bus.js';

const CORES = {
  Instalar: '#38bdf8',
  Substituir: '#fbbf24',
  Remover: '#fb7185',
  Manter: '#94a3b8',
  Existente: '#94a3b8',
};

const CORES_REDE = {
  MT: '#fb7185',
  BT: '#2dd4bf',
};

let projeto = null;
let selecionado = null;
let filtro = '';
let els = null;
let buscando = 0;

const texto = (valor) => String(valor ?? '').trim();

const numero = (valor) => {
  const n = Number(String(valor ?? '').replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};

const mesmoNumero = (a, b) => {
  const na = numero(a);
  const nb = numero(b);
  return na != null && nb != null && Math.abs(na - nb) < 1e-6;
};

const temCoordenada = (p) => {
  const x = numero(p?.x);
  const y = numero(p?.y);
  return x != null && y != null && (Math.abs(x) > 1e-9 || Math.abs(y) > 1e-9);
};

const pareceUtm = (p) => {
  const x = numero(p?.x);
  const y = numero(p?.y);
  return x != null && y != null && Math.abs(x) > 1000 && Math.abs(y) > 1000;
};

const distancia = (p) => {
  const a = p?.associacao;
  if (!a || !pareceUtm(p)) return null;
  const x = numero(a.utmx);
  const y = numero(a.utmy);
  const px = numero(p.x);
  const py = numero(p.y);
  if (x == null || y == null || px == null || py == null) return null;
  const dx = x - px;
  const dy = y - py;
  return Math.sqrt(dx * dx + dy * dy);
};

const divergencias = (p) => {
  const lista = [];
  const a = p?.associacao;
  if (!a) return lista;

  const bar = texto(p.barramento).toUpperCase();
  const oficial = texto(a.barramento).toUpperCase();
  if (bar && oficial && bar !== oficial) lista.push('barramento');

  if (p.altura && a.altura && !mesmoNumero(p.altura, a.altura)) lista.push('altura');
  if (p.esforco && a.esforco && !mesmoNumero(p.esforco, a.esforco)) lista.push('esforço');

  const d = distancia(p);
  if (d != null && d > 30) lista.push('posição ' + Math.round(d) + ' m');

  return lista;
};

const dataCurta = (segundos) => {
  const n = Number(segundos);
  if (!Number.isFinite(n) || n <= 0) return '—';
  return new Date(n * 1000).toLocaleString('pt-BR');
};

async function api(rota, opcoes) {
  const resposta = await fetch(rota, opcoes);
  const dados = await resposta.json();
  if (!dados || dados.ok !== true) {
    throw new Error(dados?.error || 'O NeoGrid recusou a operação.');
  }
  return dados.result;
}

const postar = (rota, corpo) => api(rota, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(corpo),
});

export function initCadSuite() {
  const view = document.querySelector('.view[data-view="cadsuite"]');
  if (!view) return;

  els = {
    view,
    origem: view.querySelector('#csOrigem'),
    resumo: view.querySelector('#csResumo'),
    stats: view.querySelector('#csStats'),
    mapa: view.querySelector('#csMap'),
    mapaInfo: view.querySelector('#csMapInfo'),
    tabela: view.querySelector('#csTableBody'),
    busca: view.querySelector('#csBusca'),
    rodape: view.querySelector('#csFoot'),
    detalhe: view.querySelector('#csDetalhe'),
    atualizar: view.querySelector('#csAtualizar'),
    limpar: view.querySelector('#csLimpar'),
  };

  els.atualizar?.addEventListener('click', () => carregar());
  els.limpar?.addEventListener('click', limparProjeto);

  els.busca?.addEventListener('input', () => {
    filtro = els.busca.value.trim();
    renderTabela();
  });

  bus.on('ui:view', (v) => {
    if (v === 'cadsuite') carregar();
  });

  window.addEventListener('focus', () => {
    if (els.view.classList.contains('is-active')) carregar();
  });

  carregar();
}

async function carregar() {
  try {
    projeto = await api('/api/projeto');
  } catch (erro) {
    projeto = null;
    mostrarErro(erro);
    return;
  }

  if (!projeto || !Array.isArray(projeto.postes)) projeto = { postes: [], trechos: [] };

  if (selecionado != null && !projeto.postes.some((p) => Number(p.numero) === Number(selecionado))) {
    selecionado = null;
  }
  if (selecionado == null && projeto.postes.length) selecionado = Number(projeto.postes[0].numero);

  renderTudo();
}

function mostrarErro(erro) {
  if (els.resumo) {
    els.resumo.textContent = erro.message || 'Não foi possível falar com o NeoGrid.';
    els.resumo.classList.add('cs-erro');
  }
  if (els.origem) els.origem.textContent = 'offline';
  if (els.tabela) {
    els.tabela.replaceChildren(linhaVazia('Sem projeto', 'Abra o CadSuite e use “Enviar para o NeoGrid”.', 8));
  }
  els.stats?.replaceChildren();
  els.detalhe?.replaceChildren(blocoVazio('Nenhum ponto para editar.'));
  els.mapa?.replaceChildren(blocoVazio('Mapa indisponível.'));
}

function renderTudo() {
  renderCabecalho();
  renderStats();
  renderTabela();
  renderMapa();
  renderDetalhe();
}

function renderCabecalho() {
  if (!els.resumo) return;

  els.resumo.classList.remove('cs-erro');
  const postes = projeto?.postes || [];
  const trechos = projeto?.trechos || [];

  if (!postes.length) {
    els.origem.textContent = 'sem projeto';
    els.resumo.textContent = 'Envie o projeto pelo botão “Enviar para o NeoGrid” na aba Projeto Lote do CadSuite (nanoCAD).';
    return;
  }

  els.origem.textContent = projeto.origem === 'cadsuite' ? 'recebido do CadSuite' : 'salvo';
  els.resumo.textContent = `${texto(projeto.desenho) || 'Desenho sem nome'} · ${postes.length} ponto(s) · ` +
    `${trechos.length} trecho(s) · recebido em ${dataCurta(projeto.recebidoEm)}`;
}

function renderStats() {
  if (!els.stats) return;
  const postes = projeto?.postes || [];
  const trechos = projeto?.trechos || [];

  const associados = postes.filter((p) => p.associacao).length;
  const divergentes = postes.filter((p) => divergencias(p).length > 0).length;
  const semBarramento = postes.filter((p) => !texto(p.barramento)).length;

  const itens = [
    ['Pontos', postes.length],
    ['Associados', associados],
    ['Divergentes', divergentes],
    ['Sem barramento', semBarramento],
    ['Trechos', trechos.length],
  ];

  els.stats.replaceChildren(...itens.map(([rotulo, valor]) => {
    const item = document.createElement('div');
    item.className = 'cs-stat' + (rotulo === 'Divergentes' && valor > 0 ? ' is-warn' : '');
    const numeroEl = document.createElement('strong');
    numeroEl.textContent = String(valor);
    const rotuloEl = document.createElement('span');
    rotuloEl.textContent = rotulo;
    item.append(numeroEl, rotuloEl);
    return item;
  }));
}

function pontosFiltrados() {
  const lista = projeto?.postes || [];
  if (!filtro) return lista;
  const termo = filtro.toUpperCase();
  return lista.filter((p) => {
    const campos = [
      'P' + texto(p.numero),
      texto(p.numero),
      texto(p.operacao),
      texto(p.tipo),
      texto(p.barramento),
      texto(p.associacao?.barramento),
      texto(p.associacao?.id),
    ];
    return campos.some((c) => c.toUpperCase().includes(termo));
  });
}

function renderTabela() {
  if (!els.tabela) return;
  const postes = pontosFiltrados();
  const trechos = projeto?.trechos || [];

  if (!projeto || !projeto.postes?.length) {
    els.tabela.replaceChildren(linhaVazia('Nenhum projeto recebido', 'No CadSuite: Projeto Lote → Enviar para o NeoGrid.', 8));
    if (els.rodape) els.rodape.textContent = '—';
    return;
  }

  if (!postes.length) {
    els.tabela.replaceChildren(linhaVazia('Nada encontrado', 'Ajuste o filtro da tabela.', 8));
  } else {
    els.tabela.replaceChildren(...postes.map(linhaPonto));
  }

  if (els.rodape) {
    els.rodape.textContent = `${postes.length} de ${projeto.postes.length} ponto(s) · ${trechos.length} trecho(s)`;
  }
}

function linhaPonto(p) {
  const tr = document.createElement('tr');
  tr.classList.toggle('is-selected', Number(p.numero) === Number(selecionado));
  tr.addEventListener('click', () => {
    selecionado = Number(p.numero);
    renderTabela();
    renderMapa();
    renderDetalhe();
  });

  tr.append(
    celula('P' + texto(p.numero), 'is-p'),
    celula(texto(p.operacao) || '—', 'is-op'),
    celula(texto(p.tipo) || '—'),
    celula(texto(p.altura) || '—'),
    celula(texto(p.esforco) || '—'),
    celula(texto(p.barramento) || '—', 'is-bar'),
    celulaPoste(p),
    celulaDivergencia(p),
  );

  return tr;
}

function celula(valor, classe = '') {
  const td = document.createElement('td');
  if (classe) td.className = classe;
  td.textContent = valor;
  return td;
}

function celulaPoste(p) {
  const td = document.createElement('td');
  const a = p.associacao;
  if (!a) {
    td.textContent = '—';
    td.className = 'is-faint';
    return td;
  }

  const bar = document.createElement('span');
  bar.textContent = texto(a.barramento) || texto(a.id) || 'associado';
  td.append(bar);

  if (texto(a.id) && texto(a.id) !== texto(a.barramento)) {
    const id = document.createElement('small');
    id.textContent = ' · ' + texto(a.id);
    td.append(id);
  }

  return td;
}

function celulaDivergencia(p) {
  const td = document.createElement('td');
  const lista = divergencias(p);
  if (!p.associacao) {
    td.textContent = '—';
    td.className = 'is-faint';
    return td;
  }
  if (!lista.length) {
    td.textContent = 'ok';
    td.className = 'is-ok';
    return td;
  }
  td.textContent = lista.join(', ');
  td.className = 'is-warn';
  return td;
}

function linhaVazia(titulo, dica, colunas) {
  const tr = document.createElement('tr');
  const td = document.createElement('td');
  td.colSpan = colunas;
  const box = document.createElement('div');
  box.className = 'cs-empty';
  const h = document.createElement('strong');
  h.textContent = titulo;
  const p = document.createElement('span');
  p.textContent = dica;
  box.append(h, p);
  td.append(box);
  tr.append(td);
  return tr;
}

function blocoVazio(textoBloco) {
  const div = document.createElement('div');
  div.className = 'cs-empty';
  const p = document.createElement('span');
  p.textContent = textoBloco;
  div.append(p);
  return div;
}

function renderMapa() {
  if (!els.mapa) return;
  const postes = (projeto?.postes || []).filter(temCoordenada);
  const trechos = projeto?.trechos || [];

  if (!postes.length) {
    els.mapa.replaceChildren(blocoVazio('O projeto não trouxe coordenadas. Use o desenho do CadSuite para ver o mapa.'));
    if (els.mapaInfo) els.mapaInfo.textContent = 'sem coordenadas';
    return;
  }

  const xs = postes.map((p) => numero(p.x));
  const ys = postes.map((p) => numero(p.y));
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);

  const largura = 820;
  const altura = 420;
  const margem = 28;
  const spanX = Math.max(maxX - minX, 1e-6);
  const spanY = Math.max(maxY - minY, 1e-6);
  const escala = Math.min((largura - margem * 2) / spanX, (altura - margem * 2) / spanY);
  const offX = (largura - spanX * escala) / 2;
  const offY = (altura - spanY * escala) / 2;

  const px = (x) => offX + (x - minX) * escala;
  const py = (y) => altura - offY - (y - minY) * escala;

  const porNumero = new Map(postes.map((p) => [Number(p.numero), p]));

  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', `0 0 ${largura} ${altura}`);
  svg.setAttribute('class', 'cs-svg');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'Pontos e trechos do projeto');

  const linha = (x1, y1, x2, y2, cor, larguraLinha) => {
    const l = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    l.setAttribute('x1', x1);
    l.setAttribute('y1', y1);
    l.setAttribute('x2', x2);
    l.setAttribute('y2', y2);
    l.setAttribute('stroke', cor);
    l.setAttribute('stroke-width', larguraLinha);
    l.setAttribute('stroke-linecap', 'round');
    l.setAttribute('opacity', '0.85');
    return l;
  };

  for (const trecho of trechos) {
    const a = porNumero.get(Number(trecho.origem));
    const b = porNumero.get(Number(trecho.destino));
    if (!a || !b) continue;
    svg.append(linha(
      px(numero(a.x)), py(numero(a.y)),
      px(numero(b.x)), py(numero(b.y)),
      CORES_REDE[texto(trecho.rede).toUpperCase()] || '#64748b',
      texto(trecho.rede).toUpperCase() === 'MT' ? 4 : 2.5,
    ));
  }

  for (const p of postes) {
    const selecionadoAgora = Number(p.numero) === Number(selecionado);
    const grupo = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    grupo.setAttribute('class', 'cs-ponto-mapa' + (selecionadoAgora ? ' is-selected' : ''));
    grupo.setAttribute('tabindex', '0');

    const circulo = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    circulo.setAttribute('cx', px(numero(p.x)));
    circulo.setAttribute('cy', py(numero(p.y)));
    circulo.setAttribute('r', selecionadoAgora ? 8 : 6);
    circulo.setAttribute('fill', CORES[texto(p.operacao)] || '#94a3b8');
    circulo.setAttribute('stroke', selecionadoAgora ? '#ffffff' : '#0b0b0d');
    circulo.setAttribute('stroke-width', selecionadoAgora ? 3 : 1.5);

    const rotulo = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    rotulo.setAttribute('x', px(numero(p.x)) + 9);
    rotulo.setAttribute('y', py(numero(p.y)) - 8);
    rotulo.setAttribute('class', 'cs-mapa-rotulo');
    rotulo.textContent = 'P' + texto(p.numero);

    const titulo = document.createElementNS('http://www.w3.org/2000/svg', 'title');
    titulo.textContent = `P${texto(p.numero)} · ${texto(p.operacao) || '—'} · ${texto(p.barramento) || 'sem barramento'}`;

    grupo.append(titulo, circulo, rotulo);
    grupo.addEventListener('click', () => selecionar(Number(p.numero)));
    grupo.addEventListener('keydown', (evento) => {
      if (evento.key === 'Enter' || evento.key === ' ') {
        evento.preventDefault();
        selecionar(Number(p.numero));
      }
    });

    svg.append(grupo);
  }

  els.mapa.replaceChildren(svg);

  if (els.mapaInfo) {
    const escalaTexto = escala > 0 ? `1 px ≈ ${(1 / escala).toFixed(1)} m` : '';
    els.mapaInfo.textContent = `${postes.length} ponto(s) · ${trechos.length} trecho(s) · ${escalaTexto}`;
  }
}

function selecionar(numeroPonto) {
  selecionado = Number(numeroPonto);
  renderTabela();
  renderMapa();
  renderDetalhe();
  const linha = els.tabela?.querySelector('tr.is-selected');
  linha?.scrollIntoView({ block: 'nearest' });
}

function pontoSelecionado() {
  return (projeto?.postes || []).find((p) => Number(p.numero) === Number(selecionado)) || null;
}

function renderDetalhe() {
  if (!els.detalhe) return;
  const p = pontoSelecionado();

  if (!p) {
    els.detalhe.replaceChildren(blocoVazio('Selecione um ponto na tabela ou no mapa.'));
    return;
  }

  const cabecalho = document.createElement('div');
  cabecalho.className = 'cs-detalhe-head';
  const titulo = document.createElement('strong');
  titulo.textContent = 'P' + texto(p.numero);
  const op = document.createElement('span');
  op.className = 'cs-chip';
  op.textContent = texto(p.operacao) || '—';
  op.style.setProperty('--c', CORES[texto(p.operacao)] || '#94a3b8');
  const extra = document.createElement('span');
  extra.className = 'cs-detalhe-extra';
  extra.textContent = [texto(p.tipo), texto(p.altura) && texto(p.altura) + ' m', texto(p.esforco) && texto(p.esforco) + ' daN']
    .filter(Boolean).join(' · ');
  cabecalho.append(titulo, op, extra);

  const campos = document.createElement('div');
  campos.className = 'cs-campos';

  const campo = (rotulo, chave, valor, dica) => {
    const label = document.createElement('label');
    const span = document.createElement('span');
    span.textContent = rotulo;
    const input = document.createElement('input');
    input.value = valor ?? '';
    input.dataset.chave = chave;
    if (dica) input.title = dica;
    input.addEventListener('change', () => salvarCampo(p, campos));
    label.append(span, input);
    return label;
  };

  campos.append(
    campo('Barramento', 'barramento', texto(p.barramento)),
    campo('Altura (m)', 'altura', texto(p.altura)),
    campo('Esforço (daN)', 'esforco', texto(p.esforco)),
  );

  const assoc = document.createElement('div');
  assoc.className = 'cs-assoc';
  const assocTitulo = document.createElement('div');
  assocTitulo.className = 'cs-assoc-title';
  assocTitulo.textContent = 'Poste no NeoGrid';

  if (p.associacao) {
    assoc.append(assocTitulo, blocoAssociado(p));
  } else {
    assoc.append(assocTitulo, blocoAssociar(p));
  }

  const divergentes = divergencias(p);
  const aviso = document.createElement('div');
  aviso.className = divergentes.length ? 'cs-aviso is-warn' : 'cs-aviso is-ok';
  aviso.textContent = divergentes.length
    ? 'Divergência: ' + divergentes.join(', ')
    : (p.associacao ? 'Ponto alinhado com o poste associado.' : 'Sem associação. Digite o barramento para buscar no NeoGrid.');

  els.detalhe.replaceChildren(cabecalho, campos, assoc, aviso);
}

function blocoAssociado(p) {
  const a = p.associacao;
  const box = document.createElement('div');
  box.className = 'cs-assoc-box';

  const info = document.createElement('div');
  info.className = 'cs-assoc-info';
  info.textContent = [texto(a.barramento) || texto(a.id), texto(a.id) !== texto(a.barramento) ? 'ID ' + texto(a.id) : '',
    texto(a.tipo), texto(a.regional)].filter(Boolean).join(' · ');

  const dados = document.createElement('div');
  dados.className = 'cs-assoc-dados';
  dados.textContent = [
    texto(a.altura) && 'altura ' + texto(a.altura) + ' m',
    texto(a.esforco) && 'esforço ' + texto(a.esforco),
    texto(a.utmx) && texto(a.utmy) && `UTM ${texto(a.utmx)}, ${texto(a.utmy)}`,
    'associado em ' + dataCurta(a.em),
  ].filter(Boolean).join(' · ');

  const acoes = document.createElement('div');
  acoes.className = 'cs-assoc-acoes';

  const usar = document.createElement('button');
  usar.type = 'button';
  usar.className = 'btn btn-primary btn-sm';
  usar.textContent = 'Usar dados do NeoGrid';
  usar.addEventListener('click', () => usarDados(p));

  const desassociar = document.createElement('button');
  desassociar.type = 'button';
  desassociar.className = 'btn btn-ghost btn-sm';
  desassociar.textContent = 'Desassociar';
  desassociar.addEventListener('click', async () => {
    try {
      await postar('/api/projeto/desassociar', { numero: Number(p.numero) });
      await carregar();
    } catch (erro) {
      window.NG?.avisar?.(erro.message) || console.warn(erro);
    }
  });

  acoes.append(usar, desassociar);
  box.append(info, dados, acoes);
  return box;
}

function blocoAssociar(p) {
  const box = document.createElement('div');
  box.className = 'cs-assoc-box';

  const linha = document.createElement('div');
  linha.className = 'cs-busca-linha';

  const input = document.createElement('input');
  input.type = 'search';
  input.placeholder = 'Barramento ou ID do poste (ex.: H044354)';
  input.value = texto(p.barramento);
  input.setAttribute('autocomplete', 'off');

  const botao = document.createElement('button');
  botao.type = 'button';
  botao.className = 'btn btn-primary btn-sm';
  botao.textContent = 'Associar';

  const resultados = document.createElement('div');
  resultados.className = 'cs-resultados';

  const associar = async (corpo) => {
    try {
      botao.disabled = true;
      await postar('/api/projeto/associar', corpo);
      await carregar();
    } catch (erro) {
      window.NG?.avisar?.(erro.message) || console.warn(erro);
    } finally {
      botao.disabled = false;
    }
  };

  const buscar = async () => {
    const termo = input.value.trim();
    if (termo.length < 3) {
      resultados.replaceChildren();
      return;
    }

    const marca = ++buscando;
    try {
      const dados = await api('/api/search?limit=12&term=' + encodeURIComponent(termo));
      if (marca !== buscando) return;

      const hits = (dados?.hits || []).filter((h) => h.type === 'poste');
      resultados.replaceChildren();

      if (!hits.length) {
        const vazio = document.createElement('div');
        vazio.className = 'cs-resultado-vazio';
        vazio.textContent = dados?.estado === 'preparando'
          ? 'O índice de busca do NeoGrid ainda está sendo preparado. Tente de novo em instantes.'
          : 'Nenhum poste encontrado.';
        resultados.append(vazio);
        return;
      }

      for (const hit of hits.slice(0, 12)) {
        const item = document.createElement('button');
        item.type = 'button';
        item.className = 'cs-resultado';
        const bar = document.createElement('strong');
        bar.textContent = texto(hit.valor);
        const meta = document.createElement('span');
        meta.textContent = texto(hit.id) ? 'ID ' + texto(hit.id) : '';
        item.append(bar, meta);
        item.addEventListener('click', () => associar({
          numero: Number(p.numero),
          id: texto(hit.id),
          barramento: texto(hit.valor),
        }));
        resultados.append(item);
      }
    } catch (erro) {
      if (marca !== buscando) return;
      resultados.replaceChildren();
      const falha = document.createElement('div');
      falha.className = 'cs-resultado-vazio';
      falha.textContent = erro.message;
      resultados.append(falha);
    }
  };

  let timer = 0;
  input.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(buscar, 420);
  });

  input.addEventListener('keydown', (evento) => {
    if (evento.key !== 'Enter') return;
    evento.preventDefault();
    const termo = input.value.trim();
    if (!termo) return;
    const primeiro = resultados.querySelector('.cs-resultado');
    if (primeiro) {
      primeiro.click();
      return;
    }
    associar({ numero: Number(p.numero), barramento: termo });
  });

  botao.addEventListener('click', () => {
    const termo = input.value.trim();
    if (!termo) {
      input.focus();
      return;
    }
    const primeiro = resultados.querySelector('.cs-resultado');
    if (primeiro) primeiro.click();
    else associar({ numero: Number(p.numero), barramento: termo });
  });

  linha.append(input, botao);
  box.append(linha, resultados);
  setTimeout(() => input.focus(), 0);
  return box;
}

async function salvarCampo(p, container) {
  const corpo = { numero: Number(p.numero) };
  for (const input of container.querySelectorAll('input[data-chave]')) {
    corpo[input.dataset.chave] = input.value.trim();
  }

  try {
    donoDoCampo(container)?.classList.add('is-saving');
    await postar('/api/projeto/ponto', corpo);
    await carregar();
  } catch (erro) {
    window.NG?.avisar?.(erro.message) || console.warn(erro);
  } finally {
    donoDoCampo(container)?.classList.remove('is-saving');
  }
}

function donoDoCampo(container) {
  return container?.closest('.cs-detalhe') || null;
}

async function usarDados(p) {
  const a = p.associacao;
  if (!a) return;

  const corpo = {
    numero: Number(p.numero),
    barramento: texto(a.barramento) || texto(p.barramento),
  };
  if (texto(a.altura)) corpo.altura = texto(a.altura);
  if (texto(a.esforco)) corpo.esforco = texto(a.esforco);

  try {
    await postar('/api/projeto/ponto', corpo);
    await carregar();
  } catch (erro) {
    window.NG?.avisar?.(erro.message) || console.warn(erro);
  }
}

async function limparProjeto() {
  const postes = projeto?.postes?.length || 0;
  if (!postes) return;
  if (!window.confirm(`Limpar o projeto do CadSuite com ${postes} ponto(s)? O CadSuite pode enviar de novo.`)) return;

  try {
    await postar('/api/projeto/limpar', {});
    selecionado = null;
    await carregar();
  } catch (erro) {
    window.NG?.avisar?.(erro.message) || console.warn(erro);
  }
}
