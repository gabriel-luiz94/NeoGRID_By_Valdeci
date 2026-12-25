use crate::model::{DirecaoCalc, PosteCalc};
use crate::util::normalizar_angulo;

pub fn tem_convencao(poste: &PosteCalc) -> bool {
    !poste.sentido_site.is_empty() || poste.angulo_relativo_site
}

pub fn aplicar(poste: &mut PosteCalc) {
    if !tem_convencao(poste) {
        poste.dt_ori_calculo = None;
        for d in &mut poste.direcoes { d.angulo_calculo = None; }
        return;
    }
    let sentido = if poste.sentido_site.eq_ignore_ascii_case("h") { 1.0 } else { -1.0 };
    let ori = poste.dt_ori;
    poste.dt_ori_calculo = Some(normalizar_angulo(90.0 + sentido * ori));
    for d in &mut poste.direcoes {
        let absoluto = if poste.angulo_relativo_site { d.angulo + ori } else { d.angulo };
        d.angulo_calculo = Some(normalizar_angulo(90.0 + sentido * absoluto));
    }
}

pub fn angulo_de_calculo(dir: &DirecaoCalc) -> f64 {
    dir.angulo_calculo.unwrap_or(dir.angulo)
}

pub fn dt_ori_de_calculo(poste: &PosteCalc) -> f64 {
    poste.dt_ori_calculo.unwrap_or(poste.dt_ori)
}
