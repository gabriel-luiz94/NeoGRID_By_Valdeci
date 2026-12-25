use crate::catalogo::cabo;
use crate::convencao;
use crate::model::{DirecaoCalc, EstruturaCandidata, NivelCabo, PosteCalc, ResultadoCalc};
use crate::util::{normalizar_angulo, starts_ci};

struct EstruturaInfo {
    codigo: &'static str,
    nome: &'static str,
    tipo_: &'static str,
    angulo_min: f64,
    angulo_max: f64,
    prioridade: i32,
    observacao: &'static str,
}

fn abertas() -> Vec<EstruturaInfo> {
    vec![
        EstruturaInfo { codigo: "N1", nome: "N1 - Tangencia trifasica", tipo_: "Angulo", angulo_min: 0.0, angulo_max: 10.0, prioridade: 1, observacao: "Tangente / pequenos angulos" },
        EstruturaInfo { codigo: "B1", nome: "B1 - Tangente em becos", tipo_: "Angulo", angulo_min: 0.0, angulo_max: 10.0, prioridade: 10, observacao: "Beco / pequenos angulos" },
        EstruturaInfo { codigo: "N4", nome: "N4 - Angulo trifasico", tipo_: "Angulo", angulo_min: 10.0, angulo_max: 60.0, prioridade: 2, observacao: "Amarracao e angulos ate 60 graus" },
        EstruturaInfo { codigo: "N4-CF", nome: "N4-CF - N4 com cruzeta de ferro", tipo_: "Angulo", angulo_min: 10.0, angulo_max: 60.0, prioridade: 11, observacao: "Variante do N4" },
        EstruturaInfo { codigo: "N3-N3", nome: "N3-N3 - Angulo trifasico", tipo_: "Angulo", angulo_min: 60.0, angulo_max: 90.0, prioridade: 3, observacao: "Angulos acima de 60 graus" },
        EstruturaInfo { codigo: "B4", nome: "B4 - Encabecamento e angulos", tipo_: "Angulo", angulo_min: 60.0, angulo_max: 90.0, prioridade: 12, observacao: "Variante para encabecamento/angulos" },
        EstruturaInfo { codigo: "N3", nome: "N3 - Fim de linha trifasico", tipo_: "Fim", angulo_min: 0.0, angulo_max: 0.0, prioridade: 1, observacao: "Fim de linha" },
        EstruturaInfo { codigo: "B3", nome: "B3 - Fim de linha", tipo_: "Fim", angulo_min: 0.0, angulo_max: 0.0, prioridade: 10, observacao: "Variante de fim de linha" },
        EstruturaInfo { codigo: "N4-N3", nome: "N4-N3 - Derivacao", tipo_: "Derivacao", angulo_min: 0.0, angulo_max: 0.0, prioridade: 1, observacao: "Derivacao sem chave fusivel" },
    ]
}

fn compactas() -> Vec<EstruturaInfo> {
    vec![
        EstruturaInfo { codigo: "CE1", nome: "CE1 - Tangencia trifasica", tipo_: "Angulo", angulo_min: 0.0, angulo_max: 6.0, prioridade: 1, observacao: "Deflexao de 0 a 6 graus" },
        EstruturaInfo { codigo: "CE1-A", nome: "CE1-A - Tangencia com braco antibalancao", tipo_: "Angulo", angulo_min: 0.0, angulo_max: 6.0, prioridade: 10, observacao: "Variante da CE1" },
        EstruturaInfo { codigo: "CE1A-PU", nome: "CE1A-PU - Tangencia com perfil U", tipo_: "Angulo", angulo_min: 0.0, angulo_max: 6.0, prioridade: 11, observacao: "Variante para poste existente/circuito duplo" },
        EstruturaInfo { codigo: "CEJ1", nome: "CEJ1 - Afastamento de fachada 1.650 mm", tipo_: "Angulo", angulo_min: 0.0, angulo_max: 6.0, prioridade: 12, observacao: "Variante da CE1" },
        EstruturaInfo { codigo: "CEJ1 SAH", nome: "CEJ1 SAH - Afastamento de fachada 2.500 mm", tipo_: "Angulo", angulo_min: 0.0, angulo_max: 6.0, prioridade: 13, observacao: "Variante da CE1" },
        EstruturaInfo { codigo: "CE2", nome: "CE2 - Amarracao em angulo 6 a 60 graus", tipo_: "Angulo", angulo_min: 6.0, angulo_max: 60.0, prioridade: 2, observacao: "Deflexao de 6 a 60 graus" },
        EstruturaInfo { codigo: "CE2-PU", nome: "CE2-PU - Amarracao em angulo com perfil U", tipo_: "Angulo", angulo_min: 6.0, angulo_max: 60.0, prioridade: 10, observacao: "Variante da CE2" },
        EstruturaInfo { codigo: "CEJ2", nome: "CEJ2 - Afastamento de fachada 1.650 mm", tipo_: "Angulo", angulo_min: 6.0, angulo_max: 60.0, prioridade: 11, observacao: "Variante da CE2" },
        EstruturaInfo { codigo: "CEJ2 SAH", nome: "CEJ2 SAH - Afastamento de fachada 2.500 mm", tipo_: "Angulo", angulo_min: 6.0, angulo_max: 60.0, prioridade: 12, observacao: "Variante da CE2" },
        EstruturaInfo { codigo: "CE4", nome: "CE4 - Ancoragem dupla 60 a 90 graus", tipo_: "Angulo", angulo_min: 60.0, angulo_max: 90.0, prioridade: 3, observacao: "Deflexao de 60 a 90 graus" },
        EstruturaInfo { codigo: "CE4-PU", nome: "CE4-PU - Ancoragem dupla com perfil U", tipo_: "Angulo", angulo_min: 60.0, angulo_max: 90.0, prioridade: 10, observacao: "Variante da CE4" },
        EstruturaInfo { codigo: "CE3-CE3", nome: "CE3-CE3 - Duplo encabecamento 60 a 120 graus", tipo_: "Angulo", angulo_min: 60.0, angulo_max: 120.0, prioridade: 4, observacao: "Para deflexoes acima de 90 graus" },
        EstruturaInfo { codigo: "CE3PU-CE3PU", nome: "CE3PU-CE3PU - Duplo encabecamento com perfil U", tipo_: "Angulo", angulo_min: 60.0, angulo_max: 120.0, prioridade: 10, observacao: "Variante da CE3-CE3" },
        EstruturaInfo { codigo: "CE3", nome: "CE3 - Fim de linha", tipo_: "Fim", angulo_min: 0.0, angulo_max: 0.0, prioridade: 1, observacao: "Fim de linha" },
        EstruturaInfo { codigo: "CE3-PU", nome: "CE3-PU - Fim de linha com perfil U", tipo_: "Fim", angulo_min: 0.0, angulo_max: 0.0, prioridade: 10, observacao: "Variante de fim de linha" },
        EstruturaInfo { codigo: "CE2.3", nome: "CE2.3 - Derivacao no mesmo nivel e lado", tipo_: "Derivacao", angulo_min: 0.0, angulo_max: 0.0, prioridade: 1, observacao: "Derivacao aerea" },
        EstruturaInfo { codigo: "CE2.CE3", nome: "CE2.CE3 - Derivacao em lados opostos", tipo_: "Derivacao", angulo_min: 0.0, angulo_max: 0.0, prioridade: 10, observacao: "Derivacao aerea" },
        EstruturaInfo { codigo: "CE2-CE3", nome: "CE2-CE3 - Derivacao em niveis diferentes", tipo_: "Derivacao", angulo_min: 0.0, angulo_max: 0.0, prioridade: 11, observacao: "Derivacao aerea" },
        EstruturaInfo { codigo: "CE2-CE3 CF", nome: "CE2-CE3 CF - Derivacao com chaves fusiveis", tipo_: "Derivacao", angulo_min: 0.0, angulo_max: 0.0, prioridade: 12, observacao: "Derivacao com protecao" },
        EstruturaInfo { codigo: "CE2-CE3 CF LP", nome: "CE2-CE3 CF LP - Chaves do lado do passeio", tipo_: "Derivacao", angulo_min: 0.0, angulo_max: 0.0, prioridade: 13, observacao: "Derivacao com protecao" },
    ]
}

fn info_aplicavel(info: &EstruturaInfo, angulo: f64) -> bool {
    if info.tipo_ == "Fim" || info.tipo_ == "Derivacao" { return true; }
    angulo >= info.angulo_min - 0.001 && angulo <= info.angulo_max + 0.001
}

fn eh_estrutura_reforcada(codigo: &str, compacta: bool) -> bool {
    if compacta { codigo.eq_ignore_ascii_case("CE4") || codigo.eq_ignore_ascii_case("CE4-PU") }
    else { codigo.eq_ignore_ascii_case("N3-N3") || codigo.eq_ignore_ascii_case("B4") }
}

fn diferenca_angulo(a: f64, b: f64) -> f64 {
    let mut d = (normalizar_angulo(a) - normalizar_angulo(b)).abs();
    if d > 180.0 { d = 360.0 - d; }
    d
}

fn direcao_mt(dir: &DirecaoCalc) -> bool {
    for linha in &dir.cabos {
        let mt = if let Some(idx) = linha.cabo {
            cabo(idx).grupo.eq_ignore_ascii_case("MT")
        } else {
            linha.manual && matches!(linha.nivel, NivelCabo::N1 | NivelCabo::N2 | NivelCabo::N3 | NivelCabo::N4)
        };
        if mt { return true; }
    }
    false
}

pub fn selecionar(poste: &PosteCalc, resultado: &mut ResultadoCalc) {
    resultado.estruturas.clear();
    resultado.estrutura_recomendada.clear();
    resultado.tipo_rede_estrutura.clear();
    resultado.tipo_situacao_estrutura.clear();
    resultado.angulo_interno = 0.0;
    resultado.angulo_externo = 0.0;
    resultado.estrutura_reforcada = false;

    let mut ativas: Vec<&DirecaoCalc> = Vec::new();
    let mut compacta = false;
    let mut aberta = false;
    for dir in &poste.direcoes {
        let mut tem_mt = false;
        for linha in &dir.cabos {
            let mt = if let Some(idx) = linha.cabo {
                cabo(idx).grupo.eq_ignore_ascii_case("MT")
            } else {
                linha.manual && matches!(linha.nivel, NivelCabo::N1 | NivelCabo::N2 | NivelCabo::N3 | NivelCabo::N4)
            };
            if !mt { continue; }
            tem_mt = true;
            let cat = linha.cabo.map(|i| cabo(i).categoria.as_str()).unwrap_or("");
            if starts_ci(cat, "mt_compacta") || starts_ci(cat, "mt_rur_") { compacta = true; }
            else if starts_ci(cat, "mt_caa") || starts_ci(cat, "mt_cal") || starts_ci(cat, "mt_cu") { aberta = true; }
        }
        if tem_mt { ativas.push(dir); }
    }
    if compacta { resultado.tipo_rede_estrutura = "Compacta MT".to_string(); }
    else if aberta { resultado.tipo_rede_estrutura = "Aberta MT".to_string(); }
    else { return; }

    if ativas.is_empty() { return; }
    let mut grupos: Vec<f64> = Vec::new();
    for dir in &ativas {
        let angulo = normalizar_angulo(convencao::angulo_de_calculo(dir));
        let existe = grupos.iter().any(|g| diferenca_angulo(angulo, *g) <= 1.0);
        if !existe { grupos.push(angulo); }
    }
    let tipo_: &str;
    let mut angulo_externo = 0.0;
    if grupos.len() <= 1 {
        tipo_ = "Fim";
        resultado.tipo_situacao_estrutura = "Fim de linha".to_string();
    } else if grupos.len() == 2 {
        let dif = diferenca_angulo(grupos[0], grupos[1]);
        resultado.angulo_interno = dif;
        angulo_externo = 180.0 - dif;
        resultado.angulo_externo = angulo_externo;
        tipo_ = "Angulo";
        resultado.tipo_situacao_estrutura = if angulo_externo <= 10.0 { "Tangencia" } else { "Angulo" }.to_string();
    } else {
        tipo_ = "Derivacao";
        resultado.tipo_situacao_estrutura = "Derivacao".to_string();
    }

    let catalogo = if compacta { compactas() } else { abertas() };
    let mut candidatos: Vec<EstruturaCandidata> = Vec::new();
    let esforco_alto = resultado.deq > 600.0 ||
        (resultado.rec_tipo.eq_ignore_ascii_case("CIRC") &&
         resultado.rec_valor.map(|v| v >= 1000.0).unwrap_or(false));
    let sem_poste = resultado.r > 0.0 && resultado.rec_valor.is_none();
    resultado.estrutura_reforcada = esforco_alto || sem_poste;

    for info in &catalogo {
        if tipo_ == "Fim" && info.tipo_ != "Fim" { continue; }
        if tipo_ == "Derivacao" && info.tipo_ != "Derivacao" { continue; }
        let aplicavel = info_aplicavel(info, angulo_externo);
        let reforcada = eh_estrutura_reforcada(info.codigo, compacta);
        let pode_promover = if compacta { angulo_externo > 6.0 } else { angulo_externo > 10.0 };
        let promovida = tipo_ == "Angulo" && esforco_alto && pode_promover && reforcada && !aplicavel;
        if tipo_ == "Angulo" {
            if info.tipo_ != "Angulo" { continue; }
            if !aplicavel && !promovida { continue; }
        }
        let mut c = EstruturaCandidata {
            codigo: info.codigo.to_string(),
            nome: info.nome.to_string(),
            situacao: "Alternativa".to_string(),
            angulo_min: info.angulo_min,
            angulo_max: info.angulo_max,
            observacao: info.observacao.to_string(),
            reforcada: promovida,
        };
        if promovida { c.observacao = format!("{} - ancoragem dupla por esforco", c.observacao).trim().to_string(); }
        candidatos.push(c);
    }
    candidatos.sort_by(|a, b| {
        let ra = if a.reforcada { 0 } else { 1 };
        let rb = if b.reforcada { 0 } else { 1 };
        if ra != rb { return ra.cmp(&rb); }
        let pa = catalogo.iter().find(|i| i.codigo.eq_ignore_ascii_case(&a.codigo)).map(|i| i.prioridade).unwrap_or(1000);
        let pb = catalogo.iter().find(|i| i.codigo.eq_ignore_ascii_case(&b.codigo)).map(|i| i.prioridade).unwrap_or(1000);
        pa.cmp(&pb)
    });
    for (i, c) in candidatos.iter_mut().enumerate() {
        if i == 0 {
            c.situacao = if c.reforcada { "Recomendada (reforcada por esforco)" }
                else if sem_poste { "Recomendada (verificar estai/fundacao)" }
                else if esforco_alto && tipo_ == "Angulo" { "Recomendada (verificar ancoragem)" }
                else if esforco_alto { "Recomendada (verificar estai)" }
                else { "Recomendada" }.to_string();
            resultado.estrutura_recomendada = c.nome.clone();
        } else {
            c.situacao = if c.reforcada { "Alternativa reforcada" }
                else if sem_poste { "Verificar estai/fundacao" }
                else if esforco_alto && tipo_ == "Angulo" && !eh_estrutura_reforcada(&c.codigo, compacta) { "Verificar ancoragem" }
                else { "Alternativa" }.to_string();
        }
    }
    resultado.estruturas = candidatos;
}
