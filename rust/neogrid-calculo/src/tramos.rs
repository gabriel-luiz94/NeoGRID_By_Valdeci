use crate::model::*;
use crate::motor;
use crate::norma;
use crate::ptc;

pub fn vao_da_direcao(dir: &DirecaoCalc) -> f64 {
    if let Some(v) = dir.vao_original { if v > 0.0 { return v; } }
    dir.vao.unwrap_or(0.0)
}

pub fn tem_mt(dir: &DirecaoCalc) -> bool {
    dir.cabos.iter().any(|l| !matches!(l.nivel, NivelCabo::Bt | NivelCabo::Ilum))
}

pub fn tem_bt(dir: &DirecaoCalc) -> bool {
    dir.cabos.iter().any(|l| l.nivel == NivelCabo::Bt)
}

pub fn poste_tem_rede(poste: &PosteCalc, bt: bool) -> bool {
    poste.direcoes.iter().any(|d| if bt { tem_bt(d) } else { tem_mt(d) })
}

pub fn eh_estrutura_amarracao(estrutura: &str) -> bool {
    let e = estrutura.trim().to_uppercase();
    if e.is_empty() { return false; }
    if e.starts_with("N4") { return true; }
    e == "N3" || e == "N3-N3"
}

pub fn estrutura_do_poste(poste: &PosteCalc) -> Option<String> {
    let r = motor::calcular(poste);
    estrutura_do_poste_calc(poste, &r)
}

pub fn estrutura_do_poste_calc(poste: &PosteCalc, r: &ResultadoCalc) -> Option<String> {
    if r.tipo_rede_estrutura.is_empty() { return None; }
    let fim = r.tipo_situacao_estrutura.eq_ignore_ascii_case("Fim de linha");
    let angulo = r.angulo_externo;
    if let Some(cabo) = norma::cabo_ptc(poste) {
        if let Some(tabela) = ptc::tabela_do_cabo(&cabo) {
            if let Some(est) = ptc::estrutura_do_angulo(tabela, angulo, fim) {
                return Some(est);
            }
        }
    }
    if fim { return Some("N3".to_string()); }
    if angulo > 60.0 { return Some("N3-N3".to_string()); }
    if angulo > 10.0 { return Some("N4".to_string()); }
    Some("N1/M1".to_string())
}

pub fn eh_amarracao(poste: &PosteCalc) -> bool {
    estrutura_do_poste(poste).map(|e| eh_estrutura_amarracao(&e)).unwrap_or(false)
}
