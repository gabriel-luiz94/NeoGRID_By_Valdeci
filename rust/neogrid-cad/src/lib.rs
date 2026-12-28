//! `neogrid-cad` — spike do motor CAD do NeoGrid.
//!
//! Objetivo desta etapa: provar que o backend Rust consegue ler DXF **e** DWG
//! (via `acadrust`, ja usado no app), produzir um documento estruturado com
//! display list de primitivas 2D, bounds por entidade e indice espacial para
//! consultas de viewport/selecao — sem depender de `egui` e sem mudar a UI
//! atual do NeoGrid.
//!
//! Limites deliberados do spike:
//! - somente espaco Model e primitivas 2D (Line, LwPolyline/Polyline, Circle,
//!   Arc, Ellipse, Spline aproximada por pontos, Text/MText, Solid e INSERT
//!   explodido em primitivas);
//! - XDATA/CadSuite continua no parser JS atual; este crate ainda nao o porta;
//! - entidades sem primitiva 2D extraida (HATCH, DIMENSION, etc.) entram com
//!   bounds do `acadrust` e sem primitivas (servem para contagem/viewport).

pub mod snapshot;
pub mod spatial;

pub use snapshot::{
    read_file, CadEntity, CadError, CadPrim, CadSnapshot, CadSummary, PickResult,
};
pub use spatial::SpatialIndex;
