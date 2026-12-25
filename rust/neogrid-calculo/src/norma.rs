use crate::carta;
use crate::catalogo::{self, cabo as cat_cabo};
use crate::model::*;
use crate::ptc;
use crate::rural;
use crate::util::*;

pub fn consultar(poste: &PosteCalc, base_calc: Option<&ResultadoCalc>) -> ResultadoNorma {
    if poste.nome.is_empty() && poste.altura <= 0.0 {
        // poste valido ainda pode ter nome vazio em usos internos; so null real retorna aviso
    }
    let modo = modo(poste);
    if modo == "MANUAL" { return consultar_manual(poste, base_calc); }
    let automatico = consultar_interno(poste, base_calc, "", false);
    if automatico.ok { return automatico; }
    let forcada = poste.norma_estrutura.trim();
    if forcada.is_empty() { return automatico; }
    let mut fallback = consultar_interno(poste, base_calc, forcada, true);
    let aviso_auto = format!("Norma automatica sem solucao: {}",
        automatico.aviso.unwrap_or_else(|| "sem caso.".to_string()));
    fallback.por_estrutura = true;
    fallback.estrutura_forcada = forcada.to_string();
    if fallback.ok {
        fallback.detalhe = marcar_detalhe_fallback(&fallback, forcada);
        let aviso_estrutura = if fallback.aviso.as_deref().unwrap_or("").is_empty() { String::new() }
            else { format!("\r\n{}", fallback.aviso.clone().unwrap_or_default()) };
        let estrutura_nome = if fallback.estrutura.is_empty() { forcada } else { fallback.estrutura.as_str() };
        fallback.aviso = Some(format!("{}\r\nCalculo por estrutura confirmado ({}).{}", aviso_auto, estrutura_nome, aviso_estrutura));
        return fallback;
    }
    let aviso_f = fallback.aviso.clone().unwrap_or_else(|| "sem caso.".to_string());
    fallback.aviso = Some(format!("{}\r\nCalculo por estrutura ({}): {}", aviso_auto, forcada, aviso_f));
    fallback
}

pub fn consultar_por_estrutura(poste: &PosteCalc, base_calc: Option<&ResultadoCalc>, estrutura: &str) -> ResultadoNorma {
    if modo(poste) == "MANUAL" {
        let mut r = ResultadoNorma::default();
        r.aviso = Some("No modo manual escolha a carta antiga na opcao correspondente.".to_string());
        return r;
    }
    let forcada = estrutura.trim();
    if forcada.is_empty() {
        let mut r = ResultadoNorma::default();
        r.aviso = Some("Escolha a estrutura.".to_string());
        return r;
    }
    let mut r = consultar_interno(poste, base_calc, forcada, true);
    r.por_estrutura = r.ok;
    r.estrutura_forcada = forcada.to_string();
    if r.ok { r.detalhe = marcar_detalhe_fallback(&r, forcada); }
    r
}

fn consultar_interno(poste: &PosteCalc, base_calc: Option<&ResultadoCalc>, estrutura_forcada: &str,
                      forcar: bool) -> ResultadoNorma {
    let mut resultado = ResultadoNorma::default();
    let modo = modo(poste);
    let forcada = estrutura_forcada.trim();
    let tem_forcada = forcar && !forcada.is_empty();

    let cabo = cabo_dis_nor(poste);
    let estrutura = if tem_forcada { forcada.to_string() } else { estrutura_rural(base_calc) };
    let estrutura_angulo = if tem_forcada { None } else { estrutura_por_angulo(base_calc) };
    let angulo = base_calc.map(|b| b.angulo_externo).unwrap_or(0.0);

    let mut estruturas: Vec<String> = Vec::new();
    if tem_forcada {
        estruturas.push(forcada.to_string());
    } else {
        if !estrutura.is_empty() { estruturas.push(estrutura.clone()); }
        if let Some(ea) = &estrutura_angulo {
            if !ea.is_empty() && !estruturas.iter().any(|s| s.eq_ignore_ascii_case(ea)) {
                estruturas.push(ea.clone());
            }
        }
    }

    if !tem_forcada && estrutura.eq_ignore_ascii_case("M1/N1") && angulo > 0.01 {
        if !estruturas.iter().any(|s| s.eq_ignore_ascii_case("N4")) {
            estruturas.push("N4".to_string());
        }
    }

    let vao = vao_rural(poste);
    resultado.cabo = cabo.clone().unwrap_or_default();
    resultado.estrutura = estrutura.clone();
    resultado.angulo = angulo;
    resultado.vao = vao;

    let fim = base_calc.map(|b| b.tipo_situacao_estrutura.eq_ignore_ascii_case("Fim de linha")).unwrap_or(false)
        || estrutura.eq_ignore_ascii_case("N3")
        || estrutura_angulo.as_deref().map(|e| e.eq_ignore_ascii_case("N3")).unwrap_or(false);

    let tentar_ptc = modo == "AUTO" || modo == "PTC";
    let tentar_dis = modo == "AUTO" || modo == "DIS";
    let tentar_enge = modo == "AUTO" || modo == "ENGE";

    let mut aviso_ptc: Option<String> = None;
    let mut aviso_dis: Option<String> = None;
    let mut aviso_carta: Option<String> = None;

    if tentar_ptc {
        let cabo_ptc = cabo_ptc(poste);
        let tabela = cabo_ptc.as_deref().and_then(ptc::tabela_do_cabo);
        if let Some(tab) = tabela {
            if tem_forcada {
                let rf = ptc::consultar_por_estrutura(tab, forcada, angulo, vao, fim);
                if rf.ok { aplicar_ptc(&mut resultado, &rf); return resultado; }
                merge_aviso(&mut aviso_ptc, rf.aviso.as_deref());
            } else {
                let cands = ptc::estruturas_candidatas(tab, angulo, fim);
                for cand in &cands {
                    let r = ptc::consultar(tab, cand, angulo, vao, fim);
                    if r.ok { aplicar_ptc(&mut resultado, &r); return resultado; }
                    merge_aviso(&mut aviso_ptc, r.aviso.as_deref());
                }
            }
        } else {
            aviso_ptc = Some("cabo fora das Tabelas 34 a 38 da DIS-PTC-083.".to_string());
        }
        if !tentar_dis && !tentar_enge {
            resultado.aviso = Some(format!("DIS-PTC-083: {}\r\nModo: somente DIS-PTC-083.",
                aviso_ptc.unwrap_or_else(|| "sem caso.".to_string())));
            return resultado;
        }
    }

    if tentar_dis {
        if tem_forcada {
            let rf = rural::consultar_por_estrutura(cabo.as_deref().unwrap_or(""), forcada, angulo, vao, fim);
            if rf.ok { aplicar_nor(&mut resultado, &rf); return resultado; }
            merge_aviso(&mut aviso_dis, rf.aviso.as_deref());
        } else if cabo.as_deref().map(|c| !c.is_empty()).unwrap_or(false) && !estruturas.is_empty() {
            for est in &estruturas {
                let r = rural::consultar(cabo.as_deref().unwrap(), est, angulo, vao, fim);
                if r.ok { aplicar_nor(&mut resultado, &r); return resultado; }
                merge_aviso(&mut aviso_dis, r.aviso.as_deref());
            }
        } else {
            aviso_dis = Some("Cabo ou estrutura nao cobertos pela DIS-NOR-018.".to_string());
        }
        if !tentar_enge {
            resultado.aviso = Some(format!("DIS-NOR-018: {}\r\nModo: somente DIS-NOR-018.",
                aviso_dis.unwrap_or_else(|| "sem caso.".to_string())));
            return resultado;
        }
    }

    let mut carta_res: Option<ResultadoCartaAntiga> = None;
    if tentar_enge {
        let cabo_antigo = cabo_antigo(poste);
        if let Some(ca) = cabo_antigo.as_deref().filter(|s| !s.is_empty()) {
            if tem_forcada {
                for cruzeta in ["2,40 m", "1,90 m"] {
                    let c = carta::consultar_por_estrutura(ca, forcada, cruzeta, angulo, vao, Some("15"));
                    let ok = c.ok;
                    if !ok { merge_aviso(&mut aviso_carta, c.aviso.as_deref()); }
                    carta_res = Some(c);
                    if ok { break; }
                }
            } else if estruturas.is_empty() {
                let mut c = carta::consultar(ca, None, "2,40 m", angulo, vao, Some("15"));
                if !c.ok { c = carta::consultar(ca, None, "1,90 m", angulo, vao, Some("15")); }
                carta_res = Some(c);
            } else {
                for est in &estruturas {
                    let mut c = carta::consultar(ca, Some(est), "2,40 m", angulo, vao, Some("15"));
                    if !c.ok { c = carta::consultar(ca, Some(est), "1,90 m", angulo, vao, Some("15")); }
                    let ok = c.ok;
                    if !ok { merge_aviso(&mut aviso_carta, c.aviso.as_deref()); }
                    carta_res = Some(c);
                    if ok { break; }
                }
            }
        }
        if let Some(c) = &carta_res {
            if c.ok { aplicar_carta(&mut resultado, c); return resultado; }
        }
        if aviso_carta.as_deref().unwrap_or("").is_empty() {
            aviso_carta = Some(match &carta_res {
                Some(c) if !c.ok => c.aviso.clone().unwrap_or_else(|| "sem caso.".to_string()),
                _ => "cabo/estrutura nao cobertos pela carta antiga".to_string(),
            });
        }
    }

    if !tentar_dis {
        resultado.aviso = Some(format!("Carta antiga: {}\r\nModo: somente ENGE-0110.",
            aviso_carta.unwrap_or_else(|| "sem caso.".to_string())));
        return resultado;
    }

    resultado.aviso = Some(format!("DIS-PTC-083: {}\r\nDIS-NOR-018: {}\r\nCarta antiga: {}",
        aviso_ptc.unwrap_or_else(|| "sem caso.".to_string()),
        aviso_dis.unwrap_or_else(|| "sem caso.".to_string()),
        aviso_carta.unwrap_or_else(|| "sem caso.".to_string())));
    resultado
}

fn merge_aviso(dst: &mut Option<String>, novo: Option<&str>) {
    let Some(texto) = novo else { return; };
    if texto.is_empty() { return; }
    match dst {
        None => *dst = Some(texto.to_string()),
        Some(atual) => {
            if atual.is_empty() { *dst = Some(texto.to_string()); }
            else { atual.push_str(" / "); atual.push_str(texto); }
        }
    }
}

fn aplicar_ptc(resultado: &mut ResultadoNorma, r: &ResultadoPtc083) {
    resultado.ok = true;
    resultado.fonte = "DIS-PTC-083".to_string();
    resultado.fonte_descricao = format!("DIS-PTC-083 Rev. 04 (11/06/2025) - {}", r.tabela);
    resultado.cabo = r.cabos.clone();
    resultado.estrutura = r.estrutura.clone();
    resultado.poste = r.poste.clone();
    resultado.estai1 = r.estai_lateral.clone();
    resultado.estai2 = r.estai_longitudinal.clone();
    resultado.estai_lateral = r.estai_lateral.clone();
    resultado.estai_longitudinal = r.estai_longitudinal.clone();
    resultado.vao_max = r.vao_max;
    resultado.nota = r.nota.clone();
    resultado.tabela = r.tabela.clone();
    resultado.tracao_reduzida = r.tracao_reduzida;
    resultado.estrutura_tipo2 = eh_tipo2(&r.estrutura);
    resultado.aviso_uso = catalogo::ptc().aviso_uso.clone();
    resultado.alternativas = r.alternativas.clone();
    resultado.angulo_fora_faixa = r.angulo_fora_faixa;
    resultado.angulo_consulta = r.angulo_consulta;
    resultado.aviso = r.aviso.clone();
    resultado.detalhe = format!("ESTRUTURA: {} - POSTE: {} - ESTAI LATERAL: {} - ESTAI LONGITUDINAL: {} - VAO MAX: {} m - {}{}{}",
        valor(&r.estrutura), valor(&r.poste), valor(&r.estai_lateral), valor(&r.estai_longitudinal),
        fmt_0(r.vao_max), r.tabela,
        if r.tracao_reduzida { " - TRACAO REDUZIDA" } else { "" },
        if resultado.estrutura_tipo2 { " - TIPO 2: alinhar uso com a Normalizacao" } else { "" });
}

fn aplicar_nor(resultado: &mut ResultadoNorma, r: &ResultadoRural) {
    resultado.ok = true;
    resultado.fonte = "DIS-NOR-018".to_string();
    resultado.fonte_descricao = r.fonte.clone();
    resultado.cabo = r.cabo.clone();
    resultado.estrutura = r.estrutura.clone();
    resultado.poste = r.poste.clone();
    resultado.estai1 = r.estai1.clone();
    resultado.estai2 = r.estai2.clone();
    resultado.vao_max = r.vao_max;
    resultado.nota = r.nota.clone();
    resultado.angulo_fora_faixa = r.angulo_fora_faixa;
    resultado.angulo_consulta = r.angulo_consulta;
    resultado.aviso = r.aviso.clone();
    resultado.detalhe = format!("POSTE: {} - ESTAI 1: {} - ESTAI 2: {} - VAO MAX: {} m",
        valor(&r.poste), valor(&r.estai1), valor(&r.estai2), fmt_0(r.vao_max));
}

fn aplicar_carta(resultado: &mut ResultadoNorma, c: &ResultadoCartaAntiga) {
    resultado.ok = true;
    resultado.fonte = "ENGE-0110".to_string();
    resultado.fonte_descricao = format!("NOR.DISTRIBU-ENGE-0110 - carta {}", c.carta);
    resultado.cabo = c.cabo.clone();
    resultado.estrutura = c.estrutura.clone();
    resultado.estruturas = if c.estruturas.is_empty() { None } else { Some(c.estruturas.clone()) };
    resultado.cruzeta = c.cruzeta.clone();
    resultado.classe_kv = c.classe_kv.clone();
    resultado.carta = c.carta.clone();
    resultado.vao_max = c.vao_max;
    resultado.angulo_fora_faixa = c.angulo_fora_faixa;
    resultado.angulo_consulta = c.angulo_consulta;
    resultado.aviso = c.aviso.clone();
    resultado.detalhe = format!("ESTRUTURA: {} - CRUZETA: {} - CLASSE: {} kV - CARTA: {} - VAO MAX: {} m",
        valor(&c.estrutura), valor(&c.cruzeta), valor(&c.classe_kv), valor(&c.carta), fmt_0(c.vao_max));
}

fn marcar_detalhe_fallback(resultado: &ResultadoNorma, forcada: &str) -> String {
    let detalhe = resultado.detalhe.clone();
    let codigo = if !resultado.estrutura.is_empty() { resultado.estrutura.as_str() } else { forcada };
    let mut marca = format!("CALCULO POR ESTRUTURA ({})", codigo);
    if resultado.angulo_fora_faixa {
        marca.push_str(&format!(" - ANGULO FORA DA FAIXA (limite {} graus)", fmt_0_1(resultado.angulo_consulta)));
    }
    if detalhe.is_empty() { marca } else { format!("{} - {}", detalhe, marca) }
}

fn modo(poste: &PosteCalc) -> String {
    if poste.norma_modo.trim().is_empty() { "AUTO".to_string() } else { poste.norma_modo.trim().to_uppercase() }
}

fn consultar_manual(poste: &PosteCalc, base_calc: Option<&ResultadoCalc>) -> ResultadoNorma {
    let mut resultado = ResultadoNorma::default();
    resultado.fonte = "ENGE-0110".to_string();
    resultado.angulo = base_calc.map(|b| b.angulo_externo).unwrap_or(0.0);
    resultado.vao = vao_rural(poste);
    if poste.norma_manual_cabo.is_empty() || poste.norma_manual_estruturas.is_empty() {
        resultado.aviso = Some("Carta antiga manual nao selecionada. Escolha a carta na opcao \"Carta antiga manual...\".".to_string());
        return resultado;
    }
    let carta_res = carta::consultar(&poste.norma_manual_cabo, Some(&poste.norma_manual_estruturas),
        &poste.norma_manual_cruzeta, resultado.angulo, resultado.vao, Some("15"));
    if !carta_res.ok {
        resultado.aviso = Some(format!("Carta antiga manual: {}",
            carta_res.aviso.unwrap_or_else(|| "sem resultado.".to_string())));
        return resultado;
    }
    resultado.ok = true;
    resultado.fonte_descricao = format!("NOR.DISTRIBU-ENGE-0110 - carta {} (manual)", carta_res.carta);
    resultado.cabo = carta_res.cabo.clone();
    resultado.estrutura = carta_res.estrutura.clone();
    resultado.estruturas = if carta_res.estruturas.is_empty() { None } else { Some(carta_res.estruturas.clone()) };
    resultado.cruzeta = carta_res.cruzeta.clone();
    resultado.classe_kv = carta_res.classe_kv.clone();
    resultado.carta = carta_res.carta.clone();
    resultado.vao_max = carta_res.vao_max;
    resultado.detalhe = format!("ESTRUTURA: {} - CRUZETA: {} - CLASSE: {} kV - CARTA: {} - VAO MAX: {} m",
        valor(&carta_res.estrutura), valor(&carta_res.cruzeta), valor(&carta_res.classe_kv),
        valor(&carta_res.carta), fmt_0(carta_res.vao_max));
    resultado
}

pub fn texto_poste_definido(norma: &ResultadoNorma) -> String {
    if !norma.ok { return String::new(); }
    let mut texto = format!("POSTE DEFINIDO CONFORME {}", if norma.fonte.is_empty() { "NORMA" } else { &norma.fonte });
    if norma.fonte.eq_ignore_ascii_case("DIS-NOR-018") { texto = "POSTE DEFINIDO CONFORME NORMA DIS-NOR-018".to_string(); }
    else if norma.fonte.eq_ignore_ascii_case("DIS-PTC-083") { texto = "POSTE DEFINIDO CONFORME DIS-PTC-083 (R04)".to_string(); }
    else if norma.fonte.eq_ignore_ascii_case("ENGE-0110") { texto = "POSTE DEFINIDO CONFORME CARTA ANTIGA NOR.DISTRIBU-ENGE-0110".to_string(); }
    if norma.por_estrutura { texto.push_str(" - CALCULO POR ESTRUTURA"); }
    texto
}

pub fn cabo_ptc(poste: &PosteCalc) -> Option<String> {
    for dir in &poste.direcoes {
        for linha in &dir.cabos {
            if matches!(linha.nivel, NivelCabo::Bt | NivelCabo::Ilum) { continue; }
            if let Some(idx) = linha.cabo {
                let c = cat_cabo(idx);
                if !c.nome.is_empty() && c.grupo.eq_ignore_ascii_case("MT") {
                    return Some(c.nome.clone());
                }
            }
        }
    }
    None
}

pub fn eh_tipo2(estrutura: &str) -> bool {
    let e = estrutura.trim().to_uppercase();
    e.starts_with("N2") || e.starts_with("M2")
}

pub fn cabo_dis_nor(poste: &PosteCalc) -> Option<String> {
    for dir in &poste.direcoes {
        for linha in &dir.cabos {
            if let Some(idx) = linha.cabo {
                let c = cat_cabo(idx);
                if c.nome.is_empty() { continue; }
                let nome = c.nome.to_uppercase();
                if nome.contains("SWAN") { return Some("4 CAA Swan".to_string()); }
                if nome.contains("RAVEN") { return Some("1/0 CAA Raven".to_string()); }
                if nome.contains("PENGUIN") { return Some("4/0 CAA Penguin".to_string()); }
                if nome.contains("LINNET") { return Some("336,4 MCM CAA Linnet".to_string()); }
                if nome.contains("AMES") { return Some("77,47 MCM CAL Ames".to_string()); }
                if nome.contains("ANAHEIM") { return Some("155,4 MCM CAL Anaheim".to_string()); }
            }
        }
    }
    None
}

pub fn cabo_antigo(poste: &PosteCalc) -> Option<String> {
    for dir in &poste.direcoes {
        for linha in &dir.cabos {
            if matches!(linha.nivel, NivelCabo::Bt | NivelCabo::Ilum) { continue; }
            if let Some(idx) = linha.cabo {
                let c = cat_cabo(idx);
                if !c.nome.is_empty() { return Some(c.nome.clone()); }
            }
        }
    }
    None
}

pub fn estrutura_rural(resultado: Option<&ResultadoCalc>) -> String {
    resultado.map(|r| estrutura_rural_do_nome(&r.estrutura_recomendada).unwrap_or_default()).unwrap_or_default()
}

pub fn estrutura_por_angulo(resultado: Option<&ResultadoCalc>) -> Option<String> {
    let r = resultado?;
    if !r.tipo_situacao_estrutura.eq_ignore_ascii_case("Angulo") { return None; }
    let angulo = r.angulo_externo;
    for cand in &r.estruturas {
        if cand.reforcada { continue; }
        if angulo < cand.angulo_min - 0.01 || angulo > cand.angulo_max + 0.01 { continue; }
        if let Some(codigo) = estrutura_rural_do_nome(&cand.codigo) { return Some(codigo); }
    }
    None
}

fn estrutura_rural_do_nome(nome: &str) -> Option<String> {
    let n = nome.trim().to_uppercase();
    if n.starts_with("N3-N3") { return Some("N3-N3".to_string()); }
    if n.starts_with("N4") { return Some("N4".to_string()); }
    if n.starts_with("N3") { return Some("N3".to_string()); }
    if n.starts_with("N1") { return Some("M1/N1".to_string()); }
    if n.starts_with("HTE") { return Some("HTE".to_string()); }
    if n.starts_with("HT") { return Some("HT".to_string()); }
    if n.starts_with("TE") { return Some("TE".to_string()); }
    None
}

pub fn vao_rural(poste: &PosteCalc) -> f64 {
    let mut maior = 0.0;
    for dir in &poste.direcoes {
        if let Some(v) = dir.vao { if v > maior { maior = v; } }
        for linha in &dir.cabos {
            if let Some(v) = linha.vao { if v > maior { maior = v; } }
        }
    }
    maior
}

fn valor(texto: &str) -> &str { if texto.is_empty() { "-" } else { texto } }
