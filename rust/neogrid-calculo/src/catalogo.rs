use serde::Deserialize;
use std::collections::HashMap;
use std::sync::OnceLock;

#[derive(Clone, Debug, Deserialize)]
pub struct CaboCatalogo {
    pub id: String,
    pub nome: String,
    pub grupo: String,
    pub categoria: String,
    pub tensoes: Vec<Option<f64>>,
    pub iluminacao: bool,
}

#[derive(Clone, Debug, Deserialize)]
pub struct AlturaCatalogo {
    pub h: f64,
    pub eng: f64,
    pub altura_util: f64,
    pub n2: f64,
    pub n3: f64,
    pub n4: f64,
    pub bt: f64,
    pub ilum: f64,
}

#[derive(Clone, Debug, Deserialize)]
pub struct PosteCatalogo {
    pub n: f64,
    pub limite: f64,
    pub h_max: Option<f64>,
}

#[derive(Clone, Debug, Deserialize)]
pub struct FatorDtCatalogo {
    pub ate: f64,
    pub fator: f64,
}

#[derive(Clone, Debug, Deserialize)]
pub struct LimiteVaoMux {
    pub cabo: String,
    pub urbano: f64,
    pub rural: f64,
}

#[derive(Clone, Debug, Deserialize)]
pub struct CatalogoData {
    pub vaos: Vec<i32>,
    pub bt_nu_max: i32,
    pub min_amarracao_dt: f64,
    pub min_amarracao_circ: f64,
    pub cabos: Vec<CaboCatalogo>,
    pub alturas: Vec<AlturaCatalogo>,
    pub postes_dt: Vec<PosteCatalogo>,
    pub postes_circ: Vec<PosteCatalogo>,
    pub postes_fibra: Vec<PosteCatalogo>,
    pub fator_dt: Vec<FatorDtCatalogo>,
    pub limites_mux: Vec<LimiteVaoMux>,
}

static CATALOGO: OnceLock<CatalogoData> = OnceLock::new();

pub fn catalogo() -> &'static CatalogoData {
    CATALOGO.get_or_init(|| {
        serde_json::from_str(include_str!("../data/catalogo_neoenergia.json"))
            .expect("catalogo_neoenergia.json valido")
    })
}

pub fn cabo_por_id(id: &str) -> Option<usize> {
    if id.is_empty() { return None; }
    catalogo().cabos.iter().position(|c| c.id.eq_ignore_ascii_case(id))
}

pub fn cabo_por_nome(nome: &str) -> Option<usize> {
    catalogo().cabos.iter().position(|c| c.nome.eq_ignore_ascii_case(nome))
}

pub fn cabo(idx: usize) -> &'static CaboCatalogo { &catalogo().cabos[idx] }

pub fn altura(h: f64) -> Option<&'static AlturaCatalogo> {
    catalogo().alturas.iter().find(|a| (a.h - h).abs() < 1e-9)
}

pub fn altura_valida(h: f64) -> bool { altura(h).is_some() }

// ------------------------------------------------ DIS-PTC-083 -----------------
#[derive(Clone, Debug, Deserialize)]
pub struct CasoPtc {
    pub estrutura: String,
    pub ang_min: f64,
    pub ang_max: f64,
    pub fim: bool,
    pub vao_max: f64,
    pub poste: String,
    pub estai_lat: String,
    pub estai_long: String,
    pub nota: String,
}

#[derive(Clone, Debug, Deserialize)]
pub struct TabelaPtc {
    pub id: String,
    pub cabos: String,
    pub tracao_reduzida: bool,
    pub casos: Vec<CasoPtc>,
}

#[derive(Clone, Debug, Deserialize)]
pub struct PtcData {
    pub aviso_uso: String,
    pub estruturas_fallback: Vec<String>,
    pub tabelas: Vec<TabelaPtc>,
}

static PTC: OnceLock<PtcData> = OnceLock::new();
pub fn ptc() -> &'static PtcData {
    PTC.get_or_init(|| {
        serde_json::from_str(include_str!("../data/dis_ptc_083.json"))
            .expect("dis_ptc_083.json valido")
    })
}

// ------------------------------------------------ DIS-NOR-018 -----------------
#[derive(Clone, Debug, Deserialize)]
pub struct CasoRural {
    pub estrutura: String,
    pub ang_min: f64,
    pub ang_max: f64,
    pub fim: bool,
    pub vao_max: f64,
    pub poste: String,
    pub estai1: String,
    pub estai2: String,
    pub nota: String,
}

#[derive(Clone, Debug, Deserialize)]
pub struct RuralData {
    pub cabos: Vec<String>,
    pub estruturas: Vec<String>,
    pub tabelas: HashMap<String, Vec<CasoRural>>,
}

static RURAL: OnceLock<RuralData> = OnceLock::new();
pub fn rural() -> &'static RuralData {
    RURAL.get_or_init(|| {
        serde_json::from_str(include_str!("../data/dis_nor_018.json"))
            .expect("dis_nor_018.json valido")
    })
}

pub fn casos_rural(nome_cabo: &str) -> Option<&'static Vec<CasoRural>> {
    let data = rural();
    data.tabelas.iter()
        .find(|(k, _)| k.eq_ignore_ascii_case(nome_cabo))
        .map(|(_, v)| v)
}
