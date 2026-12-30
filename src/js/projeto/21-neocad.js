/* Envia a área marcada no mapa operacional para o NeoCAD (eProject) como base
   de fundo capturada, com postes, equipamentos, BT e MT em latitude/longitude. */

(function () {
  const LIMITE_POR_CAMADA = 20000;

  const textoCampo = (d, row, nomes) => {
    if (!d || !row) return '';
    for (const nome of nomes) {
      let j = d.hi && d.hi.get ? d.hi.get(nome) : undefined;
      if (j === undefined && Array.isArray(d.h)) {
        j = d.h.findIndex((h) => String(h || '').toUpperCase() === nome);
      }
      if (j === undefined || j < 0) continue;
      const v = row[j];
      if (v !== undefined && v !== null && String(v).trim() !== '') return String(v).trim();
    }
    return '';
  };

  const numeroCampo = (d, row, nomes) => {
    const txt = textoCampo(d, row, nomes).replace(',', '.');
    const n = Number(txt);
    return Number.isFinite(n) ? n : 0;
  };

  function indicesDaCamada(tipo, d, ids) {
    if (Array.isArray(ids)) return ids;
    if (ids && Array.isArray(ids[tipo])) return ids[tipo];
    const out = [];
    for (let i = 0; i < d.rows.length; i++) {
      if (SEL.poly) {
        if (tipo === 'poste' || tipo === 'inst') {
          const lat = d.Y[i], lon = d.X[i];
          if (!Number.isFinite(lat) || !Number.isFinite(lon) || !emPoli(lat, lon, SEL.poly)) continue;
        } else if (!linhaEmPoli(d, i, SEL.poly)) {
          continue;
        }
      }
      out.push(i);
    }
    return out;
  }

  async function neocadPayloadDaArea() {
    if (!SEL || SEL.dados === undefined) {
      if (window.NG && typeof window.NG.avisar === 'function') window.NG.avisar('Marque uma área no mapa primeiro.');
      return null;
    }
    const b = SEL.b;
    const ids = SEL.ids || {};
    const dados = {
      versao: 1,
      origem: 'mapa-operacional',
      nome: 'Área do mapa',
      capturadoEm: new Date().toISOString(),
      bounds: {
        west: b.getWest(), east: b.getEast(),
        south: b.getSouth(), north: b.getNorth(),
      },
      postes: [], inst: [], bt: [], mt: [],
      truncado: false,
    };
    const camadas = ['poste', 'inst', 'bt', 'mt'];
    for (const tipo of camadas) {
      let d = SEL.dados[tipo];
      let indices = d ? indicesDaCamada(tipo, d, ids) : null;
      if (!d) {
        try {
          d = await window.NG.lerCamadaDS(tipo, b);
          indices = d ? indicesDaCamada(tipo, d, null) : [];
        } catch (e) {
          console.warn('[neocad] não foi possível ler a camada', tipo, e);
          continue;
        }
      }
      if (!d || !Array.isArray(d.rows)) continue;
      indices = indices || [];
      if (indices.length > LIMITE_POR_CAMADA) {
        indices = indices.slice(0, LIMITE_POR_CAMADA);
        dados.truncado = true;
      }
      for (const i of indices) {
        const row = d.rows[i];
        if (!row) continue;
        if (tipo === 'poste') {
          const lat = Number(d.Y[i]), lon = Number(d.X[i]);
          if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
          dados.postes.push({
            lat, lon,
            id: textoCampo(d, row, ['NU_PG_ID', 'NU_POSTE', 'ID']),
            barramento: textoCampo(d, row, ['DE_BARRAMEN', 'DE_BARRAMENTO', 'BARRAMENTO']),
            tipo: textoCampo(d, row, ['TIPO_PG', 'CD_TIPO_PG_DESC']),
            altura: textoCampo(d, row, ['NU_ALTURA']),
            esforco: textoCampo(d, row, ['NU_ESFORCO']),
            material: textoCampo(d, row, ['MATERIAL', 'CD_INDD_MATERIAL_PG_DESC']),
            angulo: numeroCampo(d, row, ['NU_ANGULO']),
          });
        } else if (tipo === 'inst') {
          const lat = Number(d.Y[i]), lon = Number(d.X[i]);
          if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
          const tipoInst = textoCampo(d, row, ['TIPO_INSTA', 'NU_TIPO_INSTALACAO_MT_ID_DESC', 'TIPO_SIGLA']);
          const sigla = textoCampo(d, row, ['TIPO_SIGLA']);
          dados.inst.push({
            lat, lon,
            id: textoCampo(d, row, ['NU_INSTALA', 'NU_INSTALACAO_MT_ID', 'NU_INSTALACAO_BT_ID', 'ID']),
            placa: textoCampo(d, row, ['DE_PLACA', 'PLACA']),
            tipo: tipoInst,
            sigla,
            kva: textoCampo(d, row, ['KVA_TOTAL', 'POTENCIA']),
            posteId: textoCampo(d, row, ['NU_PG_ID', 'NU_POSTE']),
            angulo: numeroCampo(d, row, ['NU_ANGULO']),
          });
        } else {
          let rings = [];
          try { rings = geo(d, i) || []; } catch (e) { rings = []; }
          for (const ring of rings) {
            const pts = [];
            for (const q of ring || []) {
              if (!Array.isArray(q) || q.length < 2) continue;
              const lat = Number(q[0]), lon = Number(q[1]);
              if (Number.isFinite(lat) && Number.isFinite(lon)) pts.push([lat, lon]);
            }
            if (pts.length >= 2) dados[tipo].push(pts);
          }
        }
      }
    }
    return dados;
  }

  async function neocadEnviarArea() {
    const btn = document.getElementById('pjneocad');
    if (!SEL || SEL.dados === undefined) {
      const st = document.getElementById('st');
      if (st) st.textContent = 'Marque uma área no mapa (Retângulo ou Polígono) antes de enviar ao NeoCAD.';
      return;
    }
    if (btn) btn.disabled = true;
    try {
      if (typeof progIni === 'function') progIni('Preparando área para o NeoCAD...');
      const st = document.getElementById('st');
      if (st) st.textContent = 'Preparando área para o NeoCAD...';
      const dados = await neocadPayloadDaArea();
      if (typeof progFim === 'function') progFim();
      if (!dados) return;
      const total = dados.postes.length + dados.inst.length + dados.bt.length + dados.mt.length;
      if (!total) {
        if (st) st.textContent = 'A área selecionada não tem postes, equipamentos ou redes para enviar.';
        return;
      }
      const resumo = `${dados.postes.length} poste(s), ${dados.inst.length} equipamento(s), ${dados.bt.length} trecho(s) BT e ${dados.mt.length} MT`;
      if (st) st.textContent = `Enviando ao NeoCAD: ${resumo}${dados.truncado ? ' (limite por camada aplicado)' : ''}.`;
      window.NG.enviarNeoCAD(dados);
    } catch (e) {
      if (typeof progFim === 'function') progFim();
      const st = document.getElementById('st');
      if (st) st.textContent = 'Falha ao enviar ao NeoCAD: ' + (e && e.message ? e.message : e);
    } finally {
      if (btn) btn.disabled = false;
      if (typeof prjUI === 'function') prjUI();
    }
  }

  const btnNeo = document.getElementById('pjneocad');
  if (btnNeo) btnNeo.onclick = neocadEnviarArea;
})();
