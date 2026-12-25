import { $, $$, openDialog } from './core/dom.js';
import { bus } from './core/bus.js';
import { fmtInt, fmtKm } from './core/format.js';
import { applyAppearance, settings } from './core/settings.js';
import { initAuth } from './core/auth.js';
import { startUpdater } from './core/updater.js';
import { library } from './data/library.js';
import { LAYER_META } from './data/schema.js';
import { featureTitle } from './data/labels.js';
import { importController } from './data/import-controller.js';
import { persistence } from './data/persistence.js';
import { exportLayerCsv } from './data/csv-export.js';
import { MapView } from './modules/map/map-view.js';
import { search } from './modules/search.js';
import { initExports } from './modules/views/exports.js';
import { initCadSuite } from './modules/views/cadsuite.js';
import { initEProject } from './modules/eproject/index.js';
import { initKml } from './modules/kml.js';
import { initPrint } from './modules/print.js';
import { initProjeto } from './modules/projeto/index.js';
import { initSettings } from './modules/views/settings.js';
import { initMapNotes } from './modules/map-notes.js';
import { initMapMarkup } from './modules/map-markup.js';
import { initFieldDialogs } from './ui/field-dialogs.js';
import { initDbBuildDialog } from './data/db-build-ui.js';
import { initRowDialog, openRowDialog } from './ui/row-dialog.js';
import { toast } from './ui/toast.js';

const VIEW_CONFIG = {
  map: {
    eyebrow: 'Operação',
    title: 'Mapa operacional',
    subtitle: 'Explore postes, instalações e redes elétricas em um só lugar.',
  },
  exports: {
    eyebrow: 'Entregáveis',
    title: 'Exportações',
    subtitle: 'Leve a operação para o CAD, para a planilha ou para o papel.',
  },
  cadsuite: {
    eyebrow: 'Integração',
    title: 'Projeto do CadSuite',
    subtitle: 'Associe os pontos do nanoCAD aos postes do NeoGrid e devolva os barramentos.',
  },
  eproject: {
    eyebrow: 'Entrada CAD',
    title: 'Pré-processador eProject',
    subtitle: 'Converta DXF + XLSX do eProject em desenho pronto para o CadSuite/nanoCAD.',
  },
  kml: {
    eyebrow: 'Mapa',
    title: 'KML e KMZ',
    subtitle: 'Importe, exiba e ajuste arquivos do Google Earth no mapa.',
  },
  settings: {
    eyebrow: 'Sistema',
    title: 'Configurações',
    subtitle: 'Aparência, preferências do mapa e desempenho do aplicativo.',
  },
};

let mapView = null;
let kmlApi = null;
let printApi = null;
let projectApi = null;
let projectModule = null;
let currentView = 'map';
let statusTimer = 0;

/** Um único item ativo no menu: a vista atual ou o painel aberto sobre o mapa. */
function syncNavActive() {
  const sp = $('#sp');
  const cons = $('#cons');
  const prj = $('#prj');
  const kml = $('#kmlPanel');
  const painel = currentView === 'map'
    ? (sp && !sp.hidden ? 'estilos' : kml && !kml.hidden ? 'kml' : cons && !cons.hidden ? 'consulta' : prj && !prj.hidden ? 'projeto' : null)
    : null;
  $$('.sidebar-nav .nav-item').forEach((item) => {
    const key = item.dataset.view || item.dataset.nav;
    const active = painel ? key === painel : Boolean(item.dataset.view) && item.dataset.view === currentView;
    item.classList.toggle('is-active', active);
  });
}

/** Fecha um painel aberto sobre o mapa. */
function closeMapPanel(name) {
  if (name === 'estilos') {
    if (typeof window.fecharSP === 'function') window.fecharSP();
    else {
      const sp = $('#sp');
      if (sp) sp.hidden = true;
      document.body.classList.remove('sp-open');
    }
    return;
  }
  if (name === 'kml') {
    if (kmlApi?.close) kmlApi.close();
    else {
      const kml = $('#kmlPanel');
      if (kml) kml.hidden = true;
    }
    return;
  }
  const alvo = name === 'consulta' ? $('#cons') : name === 'projeto' ? $('#prj') : null;
  if (alvo) alvo.hidden = true;
}

/** Fecha os painéis abertos sobre o mapa e volta ao mapa operacional. */
function closeMapPanels() {
  closeMapPanel('estilos');
  closeMapPanel('kml');
  closeMapPanel('consulta');
  closeMapPanel('projeto');
  const algum = ['#prj', '#sp', '#cons', '#kmlPanel'].some((sel) => {
    const el = $(sel);
    return el && !el.hidden;
  });
  if (!algum) document.querySelector('.map-layout')?.classList.remove('is-prj');
  mapView?.invalidate?.();
}

function setPage(view) {
  const config = VIEW_CONFIG[view] || VIEW_CONFIG.map;
  $('#pageEyebrow').textContent = config.eyebrow;
  $('#pageTitle').textContent = config.title;
  $('#pageSubtitle').textContent = config.subtitle;
  currentView = view;
  syncNavActive();
  $$('.view').forEach((section) => {
    section.classList.toggle('is-active', section.dataset.view === view);
  });
  document.body.classList.toggle('is-view-map', view === 'map');
  document.body.dataset.view = view;
  bus.emit('ui:view', view);
  if (view !== 'map' && $('#statusText')?.textContent.startsWith('Selecionado:')) {
    setStatus('Pronto');
  }
  if (view === 'map') {
    setTimeout(() => mapView?.invalidate(), 90);
  }
}

const router = { setView: setPage, get current() { return currentView; } };

function updateShell() {
  const summary = library.summary();
  const hasData = summary.totalRows > 0;
  const lastImport = library.importHistory[0];

  if ($('#sidebarDatasetName')) {
    $('#sidebarDatasetName').textContent = hasData
      ? summary.fileCount > 1
        ? `${summary.fileCount} arquivos`
        : lastImport?.fileName || 'Conjunto carregado'
      : 'Nenhum arquivo';
  }
  if ($('#sidebarRows')) $('#sidebarRows').textContent = `${fmtInt(summary.totalRows)} registros`;
  if ($('#sidebarLayers')) $('#sidebarLayers').textContent = `${summary.stores} camada${summary.stores === 1 ? '' : 's'}`;
  if ($('#sidebarProgressBar')) $('#sidebarProgressBar').style.width = hasData ? '100%' : '0%';

  const badge = $('#pageBadge');
  if (badge) {
    badge.hidden = !hasData;
    badge.textContent = hasData ? `${fmtInt(summary.totalRows)} registros` : '';
  }

  if ($('#statusData')) {
    $('#statusData').textContent = hasData
      ? `${fmtInt(summary.totalRows)} registros · ${summary.stores} camadas · ${fmtKm(summary.totalLength)} de rede`
      : 'Nenhum dado carregado';
  }
  if ($('#titlebarStatus')) {
    $('#titlebarStatus').textContent = hasData
      ? `${fmtInt(summary.totalRows)} registros · ${summary.stores} camadas`
      : 'Ambiente local pronto';
  }
}

function setStatus(text, type = 'ready') {
  const label = $('#statusText');
  const dot = $('#statusDot');
  const titleDot = $('#titlebarDot');
  if (label) label.textContent = text;
  [dot, titleDot].forEach((element) => {
    if (!element) return;
    element.classList.remove('is-busy', 'is-error');
    if (type === 'busy') element.classList.add('is-busy');
    if (type === 'error') element.classList.add('is-error');
  });
  clearTimeout(statusTimer);
  if (type !== 'busy') {
    statusTimer = setTimeout(() => {
      dot?.classList.remove('is-busy', 'is-error');
      titleDot?.classList.remove('is-busy', 'is-error');
    }, 4000);
  }
}

function bindShell() {
  document.addEventListener('click', (event) => {
    const target = event.target.closest('[data-goto]');
    if (target) {
      event.preventDefault();
      setPage(target.dataset.goto);
    }
  });

  const shell = $('#appShell');
  const collapsedKey = 'neogrid.ui.sidebar-collapsed';
  const setCollapsed = (collapsed) => {
    shell.classList.toggle('is-collapsed', collapsed);
    try {
      localStorage.setItem(collapsedKey, collapsed ? '1' : '0');
    } catch {
      /* sem armazenamento */
    }
    // O painel de camadas acompanha o menu: menu recolhido, mapa mais largo.
    mapView?.setPanelHidden(collapsed);
    setTimeout(() => mapView?.invalidate(), 320);
  };
  let iniciarRecolhido = false;
  try {
    iniciarRecolhido = localStorage.getItem(collapsedKey) === '1';
  } catch {
    /* sem armazenamento */
  }
  setCollapsed(iniciarRecolhido);

  $$('.sidebar-nav .nav-item').forEach((button) => {
    button.addEventListener('click', () => {
      const recolhido = shell.classList.contains('is-collapsed');
      const ativo = button.classList.contains('is-active');
      const navPanel = button.dataset.nav;

      // Itens que abrem painéis sobre o mapa (Projeto, Consultar, KML, Estilos).
      if (navPanel) {
        const alvo = navPanel === 'projeto' ? $('#prj')
          : navPanel === 'consulta' ? $('#cons')
            : navPanel === 'kml' ? $('#kmlPanel')
              : $('#sp');
        const aberto = currentView === 'map' && Boolean(alvo && !alvo.hidden);
        if (recolhido) {
          setCollapsed(false);
          if (aberto) return;
        }
        if (aberto) {
          closeMapPanel(navPanel);
          return;
        }
        if (navPanel === 'projeto') projectModule?.abrir();
        else if (navPanel === 'consulta') projectModule?.consulta();
        else if (navPanel === 'kml') kmlApi?.open();
        else bus.emit('labels:open');
        return;
      }

      if (recolhido) setCollapsed(false);
      else if (ativo) {
        setCollapsed(true);
        return;
      }
      if (button.dataset.view === 'map') closeMapPanels();
      setPage(button.dataset.view);
    });
  });

  // Os painéis sobre o mapa (Projeto, Consultar, Estilos) também acendem no menu.
  const paineis = $('#ngPaineis');
  if (paineis) {
    new MutationObserver(() => syncNavActive())
      .observe(paineis, { subtree: true, attributes: true, attributeFilter: ['hidden'] });
  }

  $('#sidebarCollapse')?.addEventListener('click', () => setCollapsed(true));
  $('#sidebarExpand')?.addEventListener('click', () => setCollapsed(false));

  const help = () => openDialog($('#helpDialog'));
  $('#sidebarHelp')?.addEventListener('click', help);
  $('#dashHelp')?.addEventListener('click', help);

  document.addEventListener('keydown', (event) => {
    const typing = ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)
      || document.activeElement?.isContentEditable;
    const dialogOpen = Boolean(document.querySelector('dialog[open]'));
    // Com o painel do Projeto aberto, o teclado pertence às ferramentas dele.
    if (document.body.classList.contains('is-projeto')) return;

    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'o') {
      event.preventDefault();
      importController.open();
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'p') {
      event.preventDefault();
      printApi?.open();
      return;
    }
    if (event.key === 'Escape') {
      if (dialogOpen) return;
      printApi?.close();
      kmlApi?.cancel();
      mapView?.clearSelection();
      search.hide();
      return;
    }
    if (typing || dialogOpen) return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;

    if (['1', '2', '3'].includes(event.key)) {
      const view = ['map', 'exports', 'settings'][Number(event.key) - 1];
      setPage(view);
      return;
    }
    if (event.key === '+') {
      if (currentView === 'map') mapView.map.zoomIn(1);
      return;
    }
    if (event.key === '-') {
      if (currentView === 'map') mapView.map.zoomOut(1);
      return;
    }
    const key = event.key.toLowerCase();
    if (key === 'f') {
      setPage('map');
      mapView.fitData();
    } else if (key === 's') {
      setPage('map');
      setTimeout(() => mapView.goToScale(settings.scale), 120);
    }
  });

  bus.on('data:changed', () => {
    updateShell();
    if (!library.hasData()) {
      setStatus('Pronto');
      $('#statusDot')?.classList.remove('is-error');
      $('#titlebarDot')?.classList.remove('is-error');
    }
  });

  bus.on('import:start', ({ files }) => {
    setStatus(`Importando ${files} arquivo${files === 1 ? '' : 's'}…`, 'busy');
    if ($('#sidebarProgressBar')) $('#sidebarProgressBar').style.width = '0%';
  });
  bus.on('import:progress', ({ file, percent, rows }) => {
    const safePercent = Math.max(0, Math.min(100, percent || 0));
    if ($('#sidebarProgressBar')) $('#sidebarProgressBar').style.width = `${safePercent}%`;
    setStatus(`Lendo ${file} · ${fmtInt(rows || 0)} linhas · ${Math.round(safePercent)}%`, 'busy');
  });
  bus.on('import:finish', ({ cancelled, added, summary, errors }) => {
    if (cancelled) {
      setStatus('Importação cancelada');
    } else if (added) {
      setStatus(`${fmtInt(added)} registros importados${errors ? ` · ${errors} arquivo(s) com erro` : ''}`);
    } else {
      setStatus('Importação sem novos registros', errors ? 'error' : 'ready');
    }
    updateShell();
    if (summary?.totalRows && $('#sidebarProgressBar')) $('#sidebarProgressBar').style.width = '100%';
  });

  bus.on('feature:selected', (feature) => {
    if (!feature) {
      if (currentView === 'map') setStatus('Pronto');
      return;
    }
    const store = library.get(feature.type);
    if (!store) return;
    setStatus(`Selecionado: ${LAYER_META[feature.type].singular} ${featureTitle(store, feature.index)}`);
  });

  bus.on('map:utm-warning', () => {
    setStatus('Coordenadas em UTM detectadas — o mapa espera WGS 84', 'error');
  });
}

/** CSV export from the Exports view: one complete file per loaded layer. */
function wireCsvExport() {
  document.querySelector('#exportCsvGo')?.addEventListener('click', async () => {
    if (!library.hasData()) {
      toast.info('Nenhum dado para exportar', 'Importe o banco de dados primeiro.');
      return;
    }
    const stores = library.storesWithData();
    if (library.isDatabase()) {
      toast.info(
        'Use o DXF por área',
        'No modo banco, o CSV exporta apenas a página exibida. Para áreas maiores, use a exportação DXF por área.',
        { duration: 7000 },
      );
      return;
    }
    for (const store of stores) {
      const date = new Date().toISOString().slice(0, 10);
      await exportLayerCsv({
        type: store.type,
        defaultName: `neogrid_${store.type}_completo_${date}.csv`,
      });
    }
  });
}

const ULTIMA_BASE = 'neogrid.ultimaBase';
const ULTIMA_VISTA = 'neogrid.ultimaVista';

/** Como no CTWeb: abre direto na última base e na última posição do mapa. */
async function reabrirUltimaBase() {
  const caminho = localStorage.getItem(ULTIMA_BASE);
  if (!caminho || !window.desktop?.dbOpen) return false;
  const aberta = await window.desktop.dbOpen(caminho);
  if (!aberta?.opened) {
    localStorage.removeItem(ULTIMA_BASE);
    toast.info('Última base não encontrada', 'Abra a base novamente em Importar.', { duration: 6000 });
    return false;
  }
  const { openDatabaseInfo } = await import('./data/import-controller.js');
  await openDatabaseInfo(aberta.info);
  try {
    const vista = JSON.parse(localStorage.getItem(ULTIMA_VISTA) || 'null');
    if (vista) setTimeout(() => mapView.map.setView([vista.lat, vista.lng], vista.zoom, { animate: false }), 50);
  } catch { /* sem vista salva */ }
  return true;
}

function lembrarSessao() {
  bus.on('data:changed', () => {
    if (library.dbInfo?.path) localStorage.setItem(ULTIMA_BASE, library.dbInfo.path);
  });
  mapView.map.on('moveend', () => {
    const centro = mapView.map.getCenter();
    localStorage.setItem(ULTIMA_VISTA, JSON.stringify({ lat: centro.lat, lng: centro.lng, zoom: mapView.map.getZoom() }));
  });
}

function bindGlobalErrors() {
  let count = 0;
  const report = (message) => {
    if (count >= 3) return;
    count += 1;
    toast.error('Ocorreu um erro inesperado', message || 'Consulte o console para mais detalhes.');
  };
  window.addEventListener('unhandledrejection', (event) => {
    console.error(event.reason);
    report(event.reason?.message);
  });
  window.addEventListener('error', (event) => {
    if (!event.message || event.message === 'Script error.') return;
    console.error(event.error || event.message);
    report(event.message);
  });
}

async function init() {
  applyAppearance({ notify: false });
  document.documentElement.dataset.platform = window.desktop?.platform || 'web';

  // Login (Supabase) antes de qualquer dado entrar em memória. Em `?test=1`
  // o auth devolve uma sessão fictícia para os testes automatizados.
  let auth = null;
  try {
    auth = await initAuth();
  } catch (error) {
    console.error('[auth]', error);
  }
  if (!auth && document.querySelector('#authGate')) return;

  mapView = new MapView({
    navigate: (view) => setPage(view),
    openRow: (type, index) => openRowDialog(type, index),
  }).init();
  initMapNotes({ mapView, navigate: (view) => setPage(view) });
  const markupApi = initMapMarkup({ mapView, navigate: (view) => setPage(view) });
  bus.on('ui:view', (view) => { if (view !== 'map') markupApi?.concluir(); });

  initRowDialog({
    onLocate: (type, index) => {
      setPage('map');
      setTimeout(() => mapView.focusFeature(type, index), 120);
    },
  });

  importController.init({ navigate: (view) => setPage(view), mapView });
  projectApi = persistence.init({
    navigate: (view) => setPage(view),
    fitData: (options) => mapView.fitData(options),
  });
  kmlApi = initKml({ mapView, navigate: (view) => setPage(view) });
  printApi = initPrint({ mapView, navigate: (view) => setPage(view), markup: markupApi });
  projectModule = initProjeto({ mapView, navigate: (view) => setPage(view) });
  initExports();
  initCadSuite();
  initEProject();
  wireCsvExport();
  initSettings();
  startUpdater();
  initFieldDialogs();
  initDbBuildDialog();
  search.init({ mapView });

  bindShell();
  bindGlobalErrors();
  lembrarSessao();
  $$('dialog.modal form').forEach((form) => {
    form.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && !event.target.closest('button')) event.preventDefault();
    });
  });
  setPage('map');
  updateShell();

  const splash = $('#splash');
  requestAnimationFrame(() => {
    splash?.classList.add('is-hidden');
  });

  const isTest = new URLSearchParams(location.search).get('test') === '1';
  if (!isTest) {
    reabrirUltimaBase().then((abriu) => {
      if (abriu) return null;
      return persistence.refreshStatus().then(() => persistence.autoload()).then((result) => {
        if (result?.loaded) setTimeout(() => mapView.fitData({ animate: false }), 350);
      });
    }).catch((error) => console.error('[projeto] autoload', error));
  }
  if (isTest) {
    window.__neo = {
      library,
      settings,
      mapView,
      bus,
      persistence,
      kml: kmlApi,
      setView: setPage,
      openRowDialog,
      getSummary: () => library.summary(),
      async importCsv(name, content) {
        const file = new File([content], name, { type: 'text/csv' });
        await importController.importDirect([file]);
      },
      async importFiles(files) {
        await importController.importDirect(files);
      },
      async openDatabase(filePath) {
        const { openDatabaseInfo } = await import('./data/import-controller.js');
        let info;
        if (typeof filePath === 'string') {
          const opened = await window.desktop.dbOpen(filePath);
          if (!opened?.opened) throw new Error(opened?.error || 'Falha ao abrir o banco.');
          info = opened.info;
        } else {
          info = filePath;
        }
        return openDatabaseInfo(info);
      },
    };
    window.__neo.ready = true;
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init, { once: true });
} else {
  init();
}
