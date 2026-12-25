#![recursion_limit = "512"]
//! Motor de calculo de esforco e norma rural (paridade CadSuite/NeoEnergia).

pub mod util;
pub mod model;
pub mod catalogo;
pub mod carta;
pub mod ptc;
pub mod rural;
pub mod convencao;
pub mod seletor;
pub mod motor;
pub mod norma;
pub mod projeto;
pub mod cabo_mapa;
pub mod classificador;
pub mod tramos;
pub mod automatico;

pub use projeto::recalcular_salvo;
pub use automatico::calcular_rede_payload;

