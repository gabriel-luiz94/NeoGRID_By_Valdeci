use crate::model::{PosteCalc, ResultadoCalc};
use crate::tramos;

pub const PAPEL_AMARRACAO: &str = "Amarracao";
pub const PAPEL_FIM: &str = "Fim";
pub const PAPEL_DERIVACAO: &str = "Derivacao";
pub const PAPEL_PASSAGEM: &str = "Passagem";
pub const PAPEL_BT: &str = "Bt";
pub const PAPEL_SEM_REDE: &str = "SemRede";

#[derive(Clone, Debug, Default)]
pub struct ClassificacaoPoste {
    pub id: String,
    pub papel: String,
    pub origem: String,
    pub familia: String,
    pub estrutura_declarada: String,
    pub estrutura_sugerida_codigo: String,
    pub estrutura_sugerida_nome: String,
    pub estrutura_recomendada: String,
    pub divergencia: bool,
    pub aviso_divergencia: String,
}

pub fn eh_amarracao_ou_fim(papel: &str) -> bool {
    papel.eq_ignore_ascii_case(PAPEL_AMARRACAO) || papel.eq_ignore_ascii_case(PAPEL_FIM)
}

pub fn eh_limite_tramo(papel: &str, grau_mt: i32) -> bool {
    if eh_amarracao_ou_fim(papel) { return true; }
    if papel.eq_ignore_ascii_case(PAPEL_DERIVACAO) { return true; }
    grau_mt != 2
}

fn extrair_codigo(nome: &str) -> String {
    let n = nome.trim();
    let mut out = String::new();
    for ch in n.chars() {
        if ch.is_ascii_alphanumeric() || ch == '-' || ch == '/' || ch == '.' { out.push(ch); } else { break; }
    }
    out
}

fn normalizar(texto: &str) -> String {
    let mut e = texto.trim().to_uppercase();
    while e.contains("  ") { e = e.replace("  ", " "); }
    e
}

pub fn classificar_codigo(codigo: &str) -> Option<&'static str> {
    let e = normalizar(codigo);
    if e.is_empty() { return None; }
    if e.contains('.') { return Some(PAPEL_DERIVACAO); }
    if e.starts_with("CE2-CE3") || e.starts_with("CE2-N3") || e == "CE2 DS" ||
       e == "N4-N3" || e.starts_with("M1-N3") || e.starts_with("HTE-N3") ||
       e.starts_with("HTC-N3") || e.starts_with("M-N3B") || e.contains("2XN3") {
        return Some(PAPEL_DERIVACAO);
    }
    if e.starts_with("CE4") || e.starts_with("CE3-CE3") || e.starts_with("CE3PU") ||
       e.starts_with("CE2") || e.starts_with("CEJ2") {
        return Some(PAPEL_AMARRACAO);
    }
    if e.starts_with("CE3") { return Some(PAPEL_FIM); }
    if e.starts_with("CE1") || e.starts_with("CEJ1") { return Some(PAPEL_PASSAGEM); }
    if e.starts_with("N4") || e.starts_with("N3-N3") || e.starts_with("B4") { return Some(PAPEL_AMARRACAO); }
    if e.starts_with("N3") || e.starts_with("B3") { return Some(PAPEL_FIM); }
    if e.starts_with("N1") || e.starts_with("N2") || e.starts_with("M1") ||
       e.starts_with("B1") || e.starts_with("B2") || e.starts_with("TE") || e.starts_with("HT") {
        return Some(PAPEL_PASSAGEM);
    }
    None
}

fn tokens(texto: &str) -> Vec<String> {
    if texto.is_empty() { return Vec::new(); }
    texto.split(|ch| ch == ',' || ch == ';' || ch == '\n' || ch == '\r')
        .map(normalizar).filter(|t| !t.is_empty()).collect()
}

fn papel_geometrico(poste: &PosteCalc, calc: Option<&ResultadoCalc>, codigo_sugerido: &str, grau_mt: i32) -> &'static str {
    if grau_mt <= 0 {
        if tramos::poste_tem_rede(poste, true) { return PAPEL_BT; }
        return PAPEL_SEM_REDE;
    }
    if grau_mt == 1 { return PAPEL_FIM; }
    if grau_mt > 2 { return PAPEL_DERIVACAO; }
    let Some(calc) = calc else { return PAPEL_PASSAGEM; };
    let situacao = calc.tipo_situacao_estrutura.trim();
    if situacao.eq_ignore_ascii_case("Fim de linha") { return PAPEL_FIM; }
    if situacao.eq_ignore_ascii_case("Tangencia") { return PAPEL_PASSAGEM; }
    if situacao.eq_ignore_ascii_case("Derivacao") { return PAPEL_DERIVACAO; }
    if situacao.eq_ignore_ascii_case("Angulo") {
        if let Some(p) = classificar_codigo(codigo_sugerido) {
            if eh_amarracao_ou_fim(p) { return p; }
        }
        return PAPEL_PASSAGEM;
    }
    PAPEL_PASSAGEM
}

pub fn classificar(poste: &PosteCalc, calc: Option<&ResultadoCalc>, estruturas_xdata: &str,
                   grau_mt: i32) -> ClassificacaoPoste {
    let mut c = ClassificacaoPoste::default();
    c.id = poste.nome.clone();
    let familia = calc.map(|r| r.tipo_rede_estrutura.clone()).unwrap_or_default();
    c.familia = familia.clone();
    if let Some(r) = calc {
        if let Some(e) = r.estruturas.first() {
            c.estrutura_sugerida_codigo = e.codigo.clone();
            c.estrutura_sugerida_nome = e.nome.clone();
        }
        if c.estrutura_sugerida_codigo.is_empty() {
            c.estrutura_sugerida_codigo = extrair_codigo(&r.estrutura_recomendada);
        }
        if c.estrutura_sugerida_nome.is_empty() {
            c.estrutura_sugerida_nome = r.estrutura_recomendada.clone();
        }
        c.estrutura_recomendada = r.estrutura_recomendada.clone();
    }
    let mut papel_declarado: Option<&'static str> = None;
    let mut token_declarado: Option<String> = None;
    let mut papel_derivacao: Option<&'static str> = None;
    let mut token_derivacao: Option<String> = None;
    let mut papel_passagem: Option<&'static str> = None;
    let mut token_passagem: Option<String> = None;
    let toks = tokens(estruturas_xdata);
    for token in &toks {
        let papel_token = match classificar_codigo(token) { Some(p) => p, None => continue };
        if eh_amarracao_ou_fim(papel_token) {
            if papel_declarado.is_none() { papel_declarado = Some(papel_token); token_declarado = Some(token.clone()); }
        } else if papel_token.eq_ignore_ascii_case(PAPEL_DERIVACAO) {
            if papel_derivacao.is_none() { papel_derivacao = Some(papel_token); token_derivacao = Some(token.clone()); }
        } else if papel_passagem.is_none() {
            papel_passagem = Some(papel_token); token_passagem = Some(token.clone());
        }
    }
    if papel_declarado.is_none() && papel_derivacao.is_some() {
        papel_declarado = papel_derivacao; token_declarado = token_derivacao;
    }
    if papel_declarado.is_none() && papel_passagem.is_some() {
        papel_declarado = papel_passagem; token_declarado = token_passagem;
    }
    c.estrutura_declarada = token_declarado.clone().unwrap_or_default();
    let papel_geom = papel_geometrico(poste, calc, &c.estrutura_sugerida_codigo, grau_mt);
    if let Some(pd) = papel_declarado {
        c.papel = pd.to_string();
        c.origem = "Desenho".to_string();
        let mut diverge = !papel_geom.eq_ignore_ascii_case(pd) &&
            !papel_geom.eq_ignore_ascii_case(PAPEL_BT) && !papel_geom.eq_ignore_ascii_case(PAPEL_SEM_REDE);
        let up = token_declarado.clone().unwrap_or_default().to_uppercase();
        let declarado_compacta = up.starts_with("CE") || up.starts_with("CEJ");
        let declarado_aberta = up.starts_with('N') || up.starts_with('B') || up.starts_with('M') ||
            up.starts_with("HT") || up.starts_with("TE");
        let familia_diverge = (declarado_compacta && familia.contains("Aberta")) ||
            (declarado_aberta && familia.contains("Compacta"));
        if diverge || familia_diverge {
            let mut motivo = format!("Estrutura declarada {} ({}) diverge da geometria ({}",
                token_declarado.clone().unwrap_or_default(), pd, papel_geom);
            if !c.estrutura_sugerida_codigo.is_empty() { motivo.push_str(&format!(", sugerida {}", c.estrutura_sugerida_codigo)); }
            motivo.push_str(").");
            if familia_diverge { motivo.push_str(&format!(" Familia da rede: {}.", familia)); }
            c.divergencia = true;
            c.aviso_divergencia = motivo;
            diverge = true;
        }
        let _ = diverge;
    } else {
        c.papel = papel_geom.to_string();
        c.origem = "Geometrico".to_string();
    }
    if c.papel.is_empty() { c.papel = PAPEL_PASSAGEM.to_string(); }
    c
}
