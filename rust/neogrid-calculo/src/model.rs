use serde::Serialize;

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum NivelCabo { Bt, Ilum, N1, N2, N3, N4, Custom }

impl NivelCabo {
    pub fn id(self) -> &'static str {
        match self {
            NivelCabo::Bt => "bt",
            NivelCabo::Ilum => "ilum",
            NivelCabo::N1 => "n1",
            NivelCabo::N2 => "n2",
            NivelCabo::N3 => "n3",
            NivelCabo::N4 => "n4",
            NivelCabo::Custom => "custom",
        }
    }
    pub fn curto(self) -> &'static str {
        match self {
            NivelCabo::Bt => "BT",
            NivelCabo::Ilum => "IP",
            NivelCabo::N1 => "N1",
            NivelCabo::N2 => "N2",
            NivelCabo::N3 => "N3",
            NivelCabo::N4 => "N4",
            NivelCabo::Custom => "H",
        }
    }
    pub fn grupo(self) -> &'static str {
        match self {
            NivelCabo::Bt | NivelCabo::Ilum => "BT",
            NivelCabo::Custom => "*",
            _ => "MT",
        }
    }
    pub fn de_id(id: &str) -> NivelCabo {
        let s = id.trim().to_lowercase();
        match s.as_str() {
            "bt" => NivelCabo::Bt,
            "ilum" => NivelCabo::Ilum,
            "n2" => NivelCabo::N2,
            "n3" => NivelCabo::N3,
            "n4" => NivelCabo::N4,
            "custom" | "h" => NivelCabo::Custom,
            _ => NivelCabo::N1,
        }
    }
}

#[derive(Clone, Debug)]
pub struct CaboLinhaCalc {
    pub nivel: NivelCabo,
    pub cabo: Option<usize>,
    pub manual: bool,
    pub manual_tensao: Option<f64>,
    pub vao: Option<f64>,
    pub altura_custom: Option<f64>,
}

#[derive(Clone, Debug)]
pub struct DirecaoCalc {
    pub angulo: f64,
    pub angulo_calculo: Option<f64>,
    pub vao: Option<f64>,
    pub vao_original: Option<f64>,
    pub vizinho_id: String,
    pub tramo_id: String,
    pub tramo_bt_id: String,
    pub cabos: Vec<CaboLinhaCalc>,
}

impl Default for DirecaoCalc {
    fn default() -> Self {
        Self { angulo: 0.0, angulo_calculo: None, vao: None, vao_original: None,
               vizinho_id: String::new(), tramo_id: String::new(), tramo_bt_id: String::new(), cabos: Vec::new() }
    }
}

#[derive(Clone, Debug, Default)]
pub struct TramoCalc {
    pub id: String,
    pub nome: String,
    pub rede: String,
    pub vaos: Vec<f64>,
    pub vr: f64,
    pub vr5: f64,
}

#[derive(Clone, Debug)]
pub struct PosteCalc {
    pub nome: String,
    pub altura: f64,
    pub dt_ori: f64,
    pub sentido_site: String,
    pub angulo_relativo_site: bool,
    pub dt_ori_calculo: Option<f64>,
    pub amarracao: bool,
    pub area: String,
    pub modo_vao: String,
    pub modo_angulo: String,
    pub referencia_indice: i32,
    pub referencia_angulo: f64,
    pub tipo_poste: String,
    pub esforco: Option<f64>,
    pub usar_norma: bool,
    pub norma: String,
    pub norma_classe_kv: String,
    pub norma_modo: String,
    pub norma_manual_cabo: String,
    pub norma_manual_estruturas: String,
    pub norma_manual_cruzeta: String,
    pub norma_manual_carta: String,
    pub norma_manual_estrutura: String,
    pub norma_manual_vao_max: Option<f64>,
    pub norma_estrutura: String,
    pub direcoes: Vec<DirecaoCalc>,
}

impl PosteCalc {
    pub fn novo() -> Self {
        Self {
            nome: String::new(), altura: 12.0, dt_ori: 0.0, sentido_site: String::new(),
            angulo_relativo_site: false, dt_ori_calculo: None, amarracao: false,
            area: "urbana".to_string(), modo_vao: "proximo".to_string(),
            modo_angulo: "ABSOLUTO".to_string(), referencia_indice: 0, referencia_angulo: 0.0,
            tipo_poste: "DT".to_string(), esforco: None, usar_norma: false,
            norma: String::new(), norma_classe_kv: "15".to_string(), norma_modo: "AUTO".to_string(),
            norma_manual_cabo: String::new(), norma_manual_estruturas: String::new(),
            norma_manual_cruzeta: String::new(), norma_manual_carta: String::new(),
            norma_manual_estrutura: String::new(), norma_manual_vao_max: None,
            norma_estrutura: String::new(), direcoes: Vec::new(),
        }
    }
}

#[derive(Clone, Debug, Default)]
pub struct CalculoProjeto {
    pub titulo: String,
    pub nota: String,
    pub sap: String,
    pub utd: String,
    pub municipio: String,
    pub cidade: String,
    pub projetista: String,
    pub data_relatorio: String,
    pub folha: String,
    pub rodape: String,
    pub area: String,
    pub posts: Vec<PosteCalc>,
    pub tramos: Vec<TramoCalc>,
    pub selecionado: String,
}

impl CalculoProjeto {
    pub fn novo() -> Self {
        Self { titulo: String::new(), nota: String::new(), sap: String::new(), utd: String::new(),
               municipio: String::new(), cidade: String::new(), projetista: String::new(),
               data_relatorio: String::new(), folha: "01/01".to_string(), rodape: "Internal Use".to_string(),
               area: "urbana".to_string(), posts: Vec::new(), tramos: Vec::new(), selecionado: String::new() }
    }
    pub fn encontrar_poste(&self, id: &str) -> Option<&PosteCalc> {
        self.posts.iter().find(|p| p.nome.eq_ignore_ascii_case(id))
    }
    pub fn encontrar_poste_mut(&mut self, id: &str) -> Option<&mut PosteCalc> {
        self.posts.iter_mut().find(|p| p.nome.eq_ignore_ascii_case(id))
    }
    pub fn encontrar_tramo(&self, id: &str) -> Option<&TramoCalc> {
        if id.is_empty() { return None; }
        self.tramos.iter().find(|t| t.id.eq_ignore_ascii_case(id))
    }
}

#[derive(Clone, Debug, Default)]
pub struct ForcaCabo {
    pub nome: String,
    pub angulo: f64,
    pub forca: f64,
    pub descricao: String,
}

#[derive(Clone, Debug, Default, Serialize)]
pub struct EstruturaCandidata {
    pub codigo: String,
    pub nome: String,
    pub situacao: String,
    pub angulo_min: f64,
    pub angulo_max: f64,
    pub observacao: String,
    pub reforcada: bool,
}

#[derive(Clone, Debug, Default)]
pub struct ResultadoCalc {
    pub erros: Vec<String>,
    pub avisos: Vec<String>,
    pub forcas: Vec<ForcaCabo>,
    pub altura_util: f64,
    pub fx: f64,
    pub fy: f64,
    pub r: f64,
    pub rumo: f64,
    pub phi: f64,
    pub fator_dt: f64,
    pub deq: f64,
    pub tem_xlpe: bool,
    pub eixo_maior_esforco: f64,
    pub eixo_menor_esforco: f64,
    pub zona_esforco: String,
    pub rec_dt: Option<f64>,
    pub rec_circ: Option<f64>,
    pub rec_fibra: Option<f64>,
    pub rec_tipo: String,
    pub rec_valor: Option<f64>,
    pub esforco_atual: Option<f64>,
    pub pode_rotacionar: bool,
    pub delta_rotacao: f64,
    pub angulo_sugerido: f64,
    pub rotacao_aproveita: bool,
    pub precisa_rotacionar: bool,
    pub angulo_interno: f64,
    pub angulo_externo: f64,
    pub tipo_rede_estrutura: String,
    pub tipo_situacao_estrutura: String,
    pub estrutura_recomendada: String,
    pub estrutura_reforcada: bool,
    pub estruturas: Vec<EstruturaCandidata>,
    pub modo_angulo: String,
    pub referencia_angulo: f64,
    pub referencia_nome: String,
}

impl ResultadoCalc {
    pub fn ok(&self) -> bool { self.erros.is_empty() && self.r > 0.0 }
}

#[derive(Clone, Debug, Default, Serialize)]
pub struct AlternativaPtc083 {
    pub estrutura: String,
    pub angulo_min: f64,
    pub angulo_max: f64,
    pub vao_max: f64,
    pub poste: String,
    pub estai_lateral: String,
    pub estai_longitudinal: String,
    pub atende_vao: bool,
    pub selecionada: bool,
    pub observacao: String,
}

#[derive(Clone, Debug, Default, Serialize)]
pub struct ResultadoNorma {
    pub ok: bool,
    pub fonte: String,
    pub fonte_descricao: String,
    pub cabo: String,
    pub estrutura: String,
    pub estruturas: Option<String>,
    pub poste: String,
    pub estai1: String,
    pub estai2: String,
    pub cruzeta: String,
    pub classe_kv: String,
    pub carta: String,
    pub angulo: f64,
    pub vao: f64,
    pub vao_max: f64,
    pub nota: String,
    pub aviso: Option<String>,
    pub tabela: String,
    pub estai_lateral: String,
    pub estai_longitudinal: String,
    pub tracao_reduzida: bool,
    pub estrutura_tipo2: bool,
    pub aviso_uso: String,
    pub alternativas: Vec<AlternativaPtc083>,
    pub por_estrutura: bool,
    pub estrutura_forcada: String,
    pub angulo_fora_faixa: bool,
    pub angulo_consulta: f64,
    pub detalhe: String,
}

#[derive(Clone, Debug, Default)]
pub struct ResultadoPtc083 {
    pub ok: bool,
    pub tabela: String,
    pub cabos: String,
    pub estrutura: String,
    pub angulo: f64,
    pub vao: f64,
    pub fim: bool,
    pub vao_max: f64,
    pub poste: String,
    pub estai_lateral: String,
    pub estai_longitudinal: String,
    pub nota: String,
    pub fonte: String,
    pub aviso: Option<String>,
    pub tracao_reduzida: bool,
    pub alternativas: Vec<AlternativaPtc083>,
    pub angulo_fora_faixa: bool,
    pub angulo_consulta: f64,
}

#[derive(Clone, Debug, Default)]
pub struct ResultadoRural {
    pub ok: bool,
    pub cabo: String,
    pub estrutura: String,
    pub angulo: f64,
    pub vao: f64,
    pub fim: bool,
    pub vao_max: f64,
    pub poste: String,
    pub estai1: String,
    pub estai2: String,
    pub nota: String,
    pub fonte: String,
    pub aviso: Option<String>,
    pub angulo_fora_faixa: bool,
    pub angulo_consulta: f64,
}

#[derive(Clone, Debug, Default)]
pub struct ResultadoCartaAntiga {
    pub ok: bool,
    pub estrutura: String,
    pub carta: String,
    pub cabo: String,
    pub estruturas: String,
    pub cruzeta: String,
    pub classe_kv: String,
    pub vao_max: f64,
    pub aviso: Option<String>,
    pub angulo_fora_faixa: bool,
    pub angulo_consulta: f64,
}

#[derive(Clone, Debug, Default)]
pub struct VaoReguladorResultado {
    pub vr: f64,
    pub vr5: f64,
    pub quantidade: usize,
    pub total: f64,
    pub maximo: f64,
    pub minimo: f64,
}

