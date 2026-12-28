//! Snapshot estruturado e display list de um desenho DXF/DWG.
//! O documento completo fica no acadrust; aqui montamos a lista enxuta para
//! renderizacao/picking (primitivas 2D + bboxes + estilos resolvidos no nivel
//! da entidade) e o indice espacial para consultas de viewport/selecao.

use std::fmt;
use std::io::Cursor;
use std::path::Path;
use std::time::Instant;

use acadrust::entities::{
    EntityType, TextHorizontalAlignment, TextVerticalAlignment,
};
use acadrust::{CadDocument, Color, DxfError, DxfReader, DxfReaderConfiguration, DwgReader, Entity};
use serde::Serialize;

use crate::spatial::{bbox_intersects, valid_bbox, SpatialIndex};

pub const MAX_PRIMS_PER_ENTITY: usize = 50_000;
pub const MAX_TOTAL_PRIMS: usize = 1_000_000;
pub const MAX_EXPLODE_DEPTH: usize = 4;
pub const MAX_ENTITIES: usize = 500_000;

#[derive(Debug)]
pub enum CadError {
    Io(std::io::Error),
    Acad(DxfError),
    Invalid(String),
}

impl fmt::Display for CadError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            CadError::Io(e) => write!(f, "io: {e}"),
            CadError::Acad(e) => write!(f, "acadrust: {e}"),
            CadError::Invalid(s) => write!(f, "{s}"),
        }
    }
}
impl std::error::Error for CadError {}
impl From<std::io::Error> for CadError {
    fn from(e: std::io::Error) -> Self { CadError::Io(e) }
}
impl From<DxfError> for CadError {
    fn from(e: DxfError) -> Self { CadError::Acad(e) }
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(tag = "t")]
pub enum CadPrim {
    #[serde(rename = "poly")]
    Poly { pts: Vec<[f64; 2]>, closed: bool },
    #[serde(rename = "circle")]
    Circle { c: [f64; 2], r: f64 },
    #[serde(rename = "point")]
    Point { p: [f64; 2] },
    #[serde(rename = "text")]
    Text {
        p: [f64; 2], text: String, h: f64, rot: f64,
        halign: String, valign: String,
    },
}

impl CadPrim {
    pub fn bbox(&self) -> Option<[f64; 4]> {
        match self {
            CadPrim::Poly { pts, .. } => {
                let mut b = [f64::INFINITY, f64::INFINITY, f64::NEG_INFINITY, f64::NEG_INFINITY];
                for p in pts {
                    if !p[0].is_finite() || !p[1].is_finite() { continue; }
                    if p[0] < b[0] { b[0] = p[0]; }
                    if p[1] < b[1] { b[1] = p[1]; }
                    if p[0] > b[2] { b[2] = p[0]; }
                    if p[1] > b[3] { b[3] = p[1]; }
                }
                valid_bbox(&b).then_some(b)
            }
            CadPrim::Circle { c, r } => {
                let r = r.abs();
                let b = [c[0] - r, c[1] - r, c[0] + r, c[1] + r];
                valid_bbox(&b).then_some(b)
            }
            CadPrim::Point { p } => {
                let b = [p[0], p[1], p[0], p[1]];
                valid_bbox(&b).then_some(b)
            }
            CadPrim::Text { p, text, h, .. } => {
                if !p[0].is_finite() || !p[1].is_finite() { return None; }
                let h = h.abs().max(0.01);
                let linhas: Vec<&str> = text.split('\n').collect();
                let max_len = linhas.iter().map(|l| l.chars().count()).max().unwrap_or(1).max(1);
                let w = (max_len as f64 * h * 0.62).max(h * 0.5);
                let ht = h * (1.0 + (linhas.len().saturating_sub(1)) as f64 * 1.35);
                let b = [p[0], p[1], p[0] + w, p[1] + ht];
                valid_bbox(&b).then_some(b)
            }
        }
    }

    pub fn hit_distance(&self, x: f64, y: f64, tol: f64) -> Option<f64> {
        match self {
            CadPrim::Poly { pts, closed } => {
                if pts.len() == 1 {
                    let d = (pts[0][0] - x).hypot(pts[0][1] - y);
                    return (d <= tol).then_some(d);
                }
                let mut best = f64::INFINITY;
                for i in 1..pts.len() {
                    let d = dist_point_segment(x, y, pts[i - 1], pts[i]);
                    if d < best { best = d; }
                }
                if *closed && pts.len() > 2 {
                    let d = dist_point_segment(x, y, *pts.last().unwrap(), pts[0]);
                    if d < best { best = d; }
                }
                (best <= tol).then_some(best)
            }
            CadPrim::Circle { c, r } => {
                let d = ((x - c[0]).hypot(y - c[1]) - r.abs()).abs();
                (d <= tol).then_some(d)
            }
            CadPrim::Point { p } => {
                let d = (p[0] - x).hypot(p[1] - y);
                (d <= tol).then_some(d)
            }
            CadPrim::Text { .. } => {
                let b = self.bbox()?;
                (x >= b[0] - tol && x <= b[2] + tol && y >= b[1] - tol && y <= b[3] + tol).then_some(0.0)
            }
        }
    }
}

#[derive(Debug, Clone, Serialize)]
pub struct CadEntity {
    pub id: usize,
    pub handle: String,
    pub kind: String,
    pub layer: String,
    pub color_aci: i16,
    pub color_rgb: Option<String>,
    pub linetype: String,
    pub lt_scale: f64,
    pub bbox: [f64; 4],
    pub prims: Vec<CadPrim>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub block: Option<String>,
}

impl CadEntity {
    pub fn prim_count(&self) -> usize { self.prims.len() }
}

#[derive(Debug, Clone, Serialize)]
pub struct PickResult {
    pub index: usize,
    pub handle: String,
    pub kind: String,
    pub layer: String,
    pub distance: f64,
}

#[derive(Debug, Clone, Serialize)]
pub struct CadSummary {
    pub format: String,
    pub version: String,
    pub source_entities: usize,
    pub entities: usize,
    pub prims: usize,
    pub layers: usize,
    pub layer_names: Vec<String>,
    pub blocks: usize,
    pub bbox: Option<[f64; 4]>,
    pub index_cells: usize,
    pub index_large: usize,
    pub index_cell_size: f64,
    pub warnings: usize,
    pub read_ms: u64,
}

#[derive(Debug, Clone, Serialize)]
pub struct CadSnapshot {
    pub format: String,
    pub version: String,
    pub source_entities: usize,
    pub layers: Vec<String>,
    pub blocks: usize,
    pub entities: Vec<CadEntity>,
    pub warnings: Vec<String>,
    #[serde(skip)]
    pub index: SpatialIndex,
    #[serde(skip)]
    bboxes: Vec<[f64; 4]>,
    #[serde(skip)]
    pub read_ms: u64,
}

struct ExtractStats {
    total_prims: usize,
    truncated: usize,
    depth_limited: usize,
}

impl Default for ExtractStats {
    fn default() -> Self {
        Self { total_prims: 0, truncated: 0, depth_limited: 0 }
    }
}

impl CadSnapshot {
    pub fn read_file(path: impl AsRef<Path>) -> Result<Self, CadError> {
        let path = path.as_ref();
        let ext = path.extension().and_then(|s| s.to_str()).unwrap_or("").to_ascii_lowercase();
        let t0 = Instant::now();
        let outcome = if ext == "dwg" {
            let mut reader = DwgReader::from_file(path)?;
            reader.read_with_stats()?
        } else {
            let cfg = DxfReaderConfiguration { failsafe: true, default_encoding: None };
            DxfReader::from_file(path)?.with_configuration(cfg).read_with_stats()?
        };
        let mut snap = Self::from_outcome(outcome, if ext == "dwg" { "DWG" } else { "DXF" })?;
        snap.read_ms = t0.elapsed().as_millis() as u64;
        Ok(snap)
    }

    pub fn read_dxf_bytes(bytes: &[u8]) -> Result<Self, CadError> {
        let t0 = Instant::now();
        let cursor = Cursor::new(bytes.to_vec());
        let cfg = DxfReaderConfiguration { failsafe: true, default_encoding: None };
        let outcome = DxfReader::from_reader(cursor)?.with_configuration(cfg).read_with_stats()?;
        let mut snap = Self::from_outcome(outcome, "DXF")?;
        snap.read_ms = t0.elapsed().as_millis() as u64;
        Ok(snap)
    }

    pub fn from_document(doc: &CadDocument, format: &str, source_entities: usize) -> Self {
        let mut warnings = Vec::new();
        let mut stats = ExtractStats::default();
        let layers: Vec<String> = doc.layers.iter().map(|l| l.name.clone()).collect();
        let blocks = doc.block_records.iter().count();
        let mut entities = Vec::new();
        let mut source_count = 0usize;

        let model_entities: Vec<&EntityType> = doc.model_space_entities().collect();
        let fallback = model_entities.is_empty();
        let iter: Vec<&EntityType> = if fallback { doc.entities().collect() } else { model_entities };
        for ent in iter {
            source_count += 1;
            if entities.len() >= MAX_ENTITIES {
                warnings.push(format!("Limite de {MAX_ENTITIES} entidades atingido; restante ignorado."));
                break;
            }
            if ent.common().invisible { continue; }
            let mut prims = Vec::new();
            extrair_prims(ent, doc, 0, &mut prims, &mut stats);
            let bbox = bbox_da_entidade(ent, &prims);
            let bbox = match bbox {
                Some(b) => b,
                None => continue,
            };
            let (color_aci, color_rgb) = descrever_cor(ent.common().color);
            let linetype = {
                let lt = ent.common().linetype.trim();
                if lt.is_empty() { "BYLAYER".to_string() } else { lt.to_string() }
            };
            let block = match ent {
                EntityType::Insert(i) => Some(i.block_name.clone()),
                _ => None,
            };
            let id = entities.len();
            entities.push(CadEntity {
                id,
                handle: format!("{:X}", ent.common().handle.value()),
                kind: ent.entity_type().to_string(),
                layer: ent.common().layer.clone(),
                color_aci,
                color_rgb,
                linetype,
                lt_scale: if ent.common().linetype_scale.is_finite() && ent.common().linetype_scale > 0.0 {
                    ent.common().linetype_scale
                } else { 1.0 },
                bbox,
                prims,
                block,
            });
        }
        if fallback && !entities.is_empty() {
            warnings.push("Block *Model_Space sem entidades referenciadas; usado doc.entities() como fallback.".to_string());
        }
        if stats.truncated > 0 {
            warnings.push(format!("{} primitiva(s)/ramo(s) limitado(s) por seguranca (max {} por entidade / {} total).",
                stats.truncated, MAX_PRIMS_PER_ENTITY, MAX_TOTAL_PRIMS));
        }
        if stats.depth_limited > 0 {
            warnings.push(format!("{} referencia(s) de bloco limitada(s) na profundidade {}.", stats.depth_limited, MAX_EXPLODE_DEPTH));
        }
        let bboxes: Vec<[f64; 4]> = entities.iter().map(|e| e.bbox).collect();
        let index = SpatialIndex::build(&bboxes);
        Self {
            format: format.to_string(),
            version: format!("{:?}", doc.version),
            source_entities: if source_entities > 0 { source_entities } else { source_count },
            layers,
            blocks,
            entities,
            warnings,
            index,
            bboxes,
            read_ms: 0,
        }
    }

    fn from_outcome(outcome: acadrust::ReadOutcome, format_hint: &str) -> Result<Self, CadError> {
        let doc = outcome.document;
        let stats = outcome.stats;
        let src_count = stats.output_entities;
        let mut snap = Self::from_document(&doc, format_hint, src_count);
        snap.version = if stats.source_version.is_empty() {
            format!("{:?}", doc.version)
        } else {
            stats.source_version
        };
        if stats.recovered_errors > 0 {
            snap.warnings.push(format!("{} erro(s) recuperado(s) na leitura failsafe.", stats.recovered_errors));
        }
        Ok(snap)
    }

    pub fn rebuild_index(&mut self, cell_size: Option<f64>) {
        self.bboxes = self.entities.iter().map(|e| e.bbox).collect();
        self.index = match cell_size {
            Some(c) => SpatialIndex::build_with_cell(&self.bboxes, c),
            None => SpatialIndex::build(&self.bboxes),
        };
    }

    /// Entidades cujo bbox intersecta o retangulo (viewports/culling).
    pub fn query_rect(&self, minx: f64, miny: f64, maxx: f64, maxy: f64) -> Vec<usize> {
        self.index.query_rect(&self.bboxes, minx, miny, maxx, maxy)
    }

    pub fn pick_point(&self, x: f64, y: f64, tol: f64) -> Option<PickResult> {
        let tol = tol.abs().max(1e-9);
        let cands = self.query_rect(x - tol, y - tol, x + tol, y + tol);
        let mut best: Option<(f64, usize)> = None;
        for idx in cands {
            let ent = &self.entities[idx];
            let mut dist = f64::INFINITY;
            if ent.prims.is_empty() {
                let b = ent.bbox;
                if x >= b[0] - tol && x <= b[2] + tol && y >= b[1] - tol && y <= b[3] + tol {
                    dist = 0.0;
                }
            } else {
                for pr in &ent.prims {
                    if let Some(d) = pr.hit_distance(x, y, tol) {
                        if d < dist { dist = d; }
                    }
                }
            }
            if dist <= tol {
                match best {
                    Some((bd, bi)) if (bd, bi) > (dist, idx) => {}
                    _ => best = Some((dist, idx)),
                }
            }
        }
        best.map(|(distance, index)| {
            let e = &self.entities[index];
            PickResult {
                index,
                handle: e.handle.clone(),
                kind: e.kind.clone(),
                layer: e.layer.clone(),
                distance,
            }
        })
    }

    /// Selecao por caixa: `crossing=true` pega quem cruza; `false` exige contencao total.
    pub fn pick_window(&self, minx: f64, miny: f64, maxx: f64, maxy: f64, crossing: bool) -> Vec<usize> {
        let (x1, x2) = if minx <= maxx { (minx, maxx) } else { (maxx, minx) };
        let (y1, y2) = if miny <= maxy { (miny, maxy) } else { (maxy, miny) };
        let mut out = Vec::new();
        for idx in self.query_rect(x1, y1, x2, y2) {
            let ent = &self.entities[idx];
            let hit = if ent.prims.is_empty() {
                if crossing {
                    bbox_intersects(&ent.bbox, x1, y1, x2, y2)
                } else {
                    bbox_intersects(&ent.bbox, x1, y1, x2, y2)
                        && ent.bbox[0] >= x1 && ent.bbox[1] >= y1
                        && ent.bbox[2] <= x2 && ent.bbox[3] <= y2
                }
            } else if crossing {
                ent.prims.iter().any(|p| prim_crosses_rect(p, x1, y1, x2, y2))
            } else {
                ent.prims.iter().all(|p| prim_inside_rect(p, x1, y1, x2, y2))
            };
            if hit { out.push(idx); }
        }
        out
    }

    pub fn total_prims(&self) -> usize {
        self.entities.iter().map(|e| e.prims.len()).sum()
    }

    pub fn bbox_geral(&self) -> Option<[f64; 4]> {
        let mut acc: Option<[f64; 4]> = None;
        for e in &self.entities {
            acc = Some(match acc {
                None => e.bbox,
                Some(b) => [
                    b[0].min(e.bbox[0]), b[1].min(e.bbox[1]),
                    b[2].max(e.bbox[2]), b[3].max(e.bbox[3]),
                ],
            });
        }
        acc
    }

    pub fn summary(&self) -> CadSummary {
        CadSummary {
            format: self.format.clone(),
            version: self.version.clone(),
            source_entities: self.source_entities,
            entities: self.entities.len(),
            prims: self.total_prims(),
            layers: self.layers.len(),
            layer_names: self.layers.clone(),
            blocks: self.blocks,
            bbox: self.bbox_geral(),
            index_cells: self.index.cell_count(),
            index_large: self.index.large_count(),
            index_cell_size: self.index.cell_size(),
            warnings: self.warnings.len(),
            read_ms: self.read_ms,
        }
    }
}

fn descrever_cor(c: Color) -> (i16, Option<String>) {
    match c {
        Color::ByLayer => (256, None),
        Color::ByBlock => (0, None),
        Color::None => (257, None),
        Color::Index(i) => (i as i16, None),
        Color::Rgb { r, g, b } => (7, Some(format!("#{r:02x}{g:02x}{b:02x}"))),
    }
}

fn bbox_da_entidade(ent: &EntityType, prims: &[CadPrim]) -> Option<[f64; 4]> {
    let mut acc: Option<[f64; 4]> = None;
    for pr in prims {
        if let Some(b) = pr.bbox() {
            acc = Some(match acc {
                None => b,
                Some(a) => [a[0].min(b[0]), a[1].min(b[1]), a[2].max(b[2]), a[3].max(b[3])],
            });
        }
    }
    if acc.is_some() { return acc; }
    // Fallback para entidades sem primitivas extraidas (HATCH, DIMENSION, etc.)
    // ou INSERT sem bloco resolvido.
    if let EntityType::Insert(i) = ent {
        let p = [i.insert_point.x, i.insert_point.y];
        return Some([p[0], p[1], p[0], p[1]]);
    }
    let bb = ent.bounding_box();
    let b = [bb.min.x, bb.min.y, bb.max.x, bb.max.y];
    if valid_bbox(&b) { Some(b) } else { None }
}

fn push_prim(prims: &mut Vec<CadPrim>, pr: CadPrim, stats: &mut ExtractStats) {
    if prims.len() >= MAX_PRIMS_PER_ENTITY || stats.total_prims >= MAX_TOTAL_PRIMS {
        stats.truncated += 1;
        return;
    }
    prims.push(pr);
    stats.total_prims += 1;
}

fn extrair_prims(ent: &EntityType, doc: &CadDocument, depth: usize, out: &mut Vec<CadPrim>, stats: &mut ExtractStats) {
    if out.len() >= MAX_PRIMS_PER_ENTITY || stats.total_prims >= MAX_TOTAL_PRIMS {
        stats.truncated += 1;
        return;
    }
    match ent {
        EntityType::Line(l) => push_prim(out, CadPrim::Poly {
            pts: vec![[l.start.x, l.start.y], [l.end.x, l.end.y]], closed: false,
        }, stats),
        EntityType::Point(p) => push_prim(out, CadPrim::Point { p: [p.location.x, p.location.y] }, stats),
        EntityType::Circle(c) => push_prim(out, CadPrim::Circle {
            c: [c.center.x, c.center.y], r: c.radius.abs(),
        }, stats),
        EntityType::Arc(a) => {
            if let Some(pts) = pontos_arco(a.center.x, a.center.y, a.radius.abs(), a.start_angle, a.end_angle) {
                push_prim(out, CadPrim::Poly { pts, closed: false }, stats);
            }
        }
        EntityType::Ellipse(e) => {
            if let Some(pts) = pontos_elipse(e.center.x, e.center.y, e.major_axis.x, e.major_axis.y, e.minor_axis_ratio, e.start_parameter, e.end_parameter) {
                push_prim(out, CadPrim::Poly { pts, closed: false }, stats);
            }
        }
        EntityType::LwPolyline(p) => {
            let verts: Vec<([f64; 2], f64)> = p.vertices.iter().map(|v| ([v.location.x, v.location.y], v.bulge)).collect();
            if let Some(pts) = pontos_polilinha_com_bulge(&verts, p.is_closed) {
                push_prim(out, CadPrim::Poly { pts, closed: p.is_closed }, stats);
            }
        }
        EntityType::Polyline2D(p) => {
            let verts: Vec<([f64; 2], f64)> = p.vertices.iter().map(|v| ([v.location.x, v.location.y], v.bulge)).collect();
            if let Some(pts) = pontos_polilinha_com_bulge(&verts, p.is_closed()) {
                push_prim(out, CadPrim::Poly { pts, closed: p.is_closed() }, stats);
            }
        }
        EntityType::Polyline(p) => {
            let verts: Vec<([f64; 2], f64)> = p.vertices.iter().map(|v| ([v.location.x, v.location.y], 0.0)).collect();
            let closed = p.is_closed();
            if let Some(pts) = pontos_polilinha_com_bulge(&verts, closed) {
                push_prim(out, CadPrim::Poly { pts, closed }, stats);
            }
        }
        EntityType::Spline(s) => {
            let source = if !s.fit_points.is_empty() { &s.fit_points } else { &s.control_points };
            if source.len() >= 2 {
                let pts: Vec<[f64; 2]> = source.iter().map(|v| [v.x, v.y]).collect();
                push_prim(out, CadPrim::Poly { pts, closed: s.flags.closed }, stats);
            }
        }
        EntityType::Text(t) => push_prim(out, CadPrim::Text {
            p: [t.insertion_point.x, t.insertion_point.y],
            text: t.value.clone(),
            h: t.height.abs(),
            rot: t.rotation.to_degrees(),
            halign: alinhamento_h_texto(t.horizontal_alignment).to_string(),
            valign: alinhamento_v_texto(t.vertical_alignment).to_string(),
        }, stats),
        EntityType::MText(m) => push_prim(out, CadPrim::Text {
            p: [m.insertion_point.x, m.insertion_point.y],
            text: m.value.clone(),
            h: m.height.abs(),
            rot: m.rotation.to_degrees(),
            halign: "left".to_string(),
            valign: "top".to_string(),
        }, stats),
        EntityType::Solid(s) => {
            let pts: Vec<[f64; 2]> = s.corners().iter().map(|v| [v.x, v.y]).collect();
            if pts.len() >= 3 {
                push_prim(out, CadPrim::Poly { pts, closed: true }, stats);
            }
        }
        EntityType::Insert(ins) => {
            if depth >= MAX_EXPLODE_DEPTH {
                stats.depth_limited += 1;
                push_prim(out, CadPrim::Point { p: [ins.insert_point.x, ins.insert_point.y] }, stats);
                return;
            }
            let children = if ins.instance_count() > 64 {
                stats.truncated += 1;
                Vec::new()
            } else {
                expandir_insert(ins, doc)
            };
            if children.is_empty() {
                push_prim(out, CadPrim::Point { p: [ins.insert_point.x, ins.insert_point.y] }, stats);
            } else {
                for child in &children {
                    extrair_prims(child, doc, depth + 1, out, stats);
                    if out.len() >= MAX_PRIMS_PER_ENTITY || stats.total_prims >= MAX_TOTAL_PRIMS { break; }
                }
            }
        }
        _ => {}
    }
}

/// Expande um INSERT usando a definicao do bloco e o transform do proprio
/// INSERT. Nao usamos `Insert::explode_from_document` porque o leitor DXF do
/// acadrust 0.6.9 preenche `xref_path` com o nome do bloco, fazendo a checagem
/// de xref descartar blocos internos validos. Aqui checamos apenas as flags de
/// xref/external/unloaded.
fn expandir_insert(ins: &acadrust::entities::Insert, doc: &CadDocument) -> Vec<EntityType> {
    let Some(br) = doc.block_records.get(&ins.block_name) else { return Vec::new(); };
    if !br.explodable || br.flags.is_xref || br.flags.is_external || br.flags.is_xref_unloaded {
        return Vec::new();
    }
    let base = doc.get_entity(br.block_entity_handle)
        .and_then(|e| match e {
            EntityType::Block(b) => Some(b.base_point),
            _ => None,
        })
        .unwrap_or(br.base_point);
    let to_base = acadrust::types::Transform::from_translation(base * -1.0);
    let mut children = Vec::new();
    for h in &br.entity_handles {
        if let Some(child) = doc.get_entity(*h) {
            let mut c = child.clone();
            c.as_entity_mut().apply_transform(&to_base);
            children.push(c);
        }
    }
    if children.is_empty() { return Vec::new(); }
    ins.explode(&children)
}

fn alinhamento_h_texto(a: TextHorizontalAlignment) -> &'static str {
    match a {
        TextHorizontalAlignment::Center => "center",
        TextHorizontalAlignment::Right => "right",
        _ => "left",
    }
}
fn alinhamento_v_texto(a: TextVerticalAlignment) -> &'static str {
    match a {
        TextVerticalAlignment::Top => "top",
        TextVerticalAlignment::Middle => "middle",
        TextVerticalAlignment::Bottom => "bottom",
        _ => "alphabetic",
    }
}

fn pontos_arco(cx: f64, cy: f64, r: f64, a0: f64, a1: f64) -> Option<Vec<[f64; 2]>> {
    if !cx.is_finite() || !cy.is_finite() || !r.is_finite() || r <= 0.0 { return None; }
    let ini = a0;
    let mut fim = a1;
    while fim <= ini { fim += std::f64::consts::TAU; }
    let sweep = (fim - ini).abs().min(std::f64::consts::TAU);
    let steps = ((sweep / (std::f64::consts::PI / 18.0)).ceil() as usize).clamp(4, 64);
    let mut pts = Vec::with_capacity(steps + 1);
    for i in 0..=steps {
        let a = ini + (fim - ini) * (i as f64 / steps as f64);
        pts.push([cx + a.cos() * r, cy + a.sin() * r]);
    }
    Some(pts)
}

fn pontos_elipse(cx: f64, cy: f64, mx: f64, my: f64, ratio: f64, start: f64, end: f64) -> Option<Vec<[f64; 2]>> {
    if !cx.is_finite() || !cy.is_finite() || !mx.is_finite() || !my.is_finite() || !ratio.is_finite() { return None; }
    let ini = start;
    let mut fim = end;
    while fim <= ini { fim += std::f64::consts::TAU; }
    let sweep = (fim - ini).abs().min(std::f64::consts::TAU);
    let full = (sweep - std::f64::consts::TAU).abs() < 1e-6;
    let steps = ((sweep / (std::f64::consts::PI / 18.0)).ceil() as usize).clamp(8, 96);
    let nx = -my * ratio;
    let ny = mx * ratio;
    let mut pts = Vec::with_capacity(steps + 1);
    for i in 0..=steps {
        let t = ini + (fim - ini) * (i as f64 / steps as f64);
        pts.push([cx + mx * t.cos() + nx * t.sin(), cy + my * t.cos() + ny * t.sin()]);
    }
    if full && pts.len() > 2 { /* mantem o ponto final para fechar visualmente como polyline */ }
    Some(pts)
}

fn pontos_polilinha_com_bulge(verts: &[([f64; 2], f64)], closed: bool) -> Option<Vec<[f64; 2]>> {
    if verts.is_empty() { return None; }
    let n = verts.len();
    let mut pts = Vec::new();
    let segs = if closed { n } else { n.saturating_sub(1) };
    if segs == 0 { return Some(vec![verts[0].0]); }
    for i in 0..segs {
        let (p1, b) = verts[i];
        let (p2, _) = verts[(i + 1) % n];
        if !p1[0].is_finite() || !p1[1].is_finite() || !p2[0].is_finite() || !p2[1].is_finite() { continue; }
        if pts.is_empty() { pts.push(p1); }
        let dx = p2[0] - p1[0];
        let dy = p2[1] - p1[1];
        let len = dx.hypot(dy);
        if len < 1e-9 || b.abs() < 1e-9 {
            pts.push(p2);
            continue;
        }
        let theta = 4.0 * b.atan();
        let half = theta / 2.0;
        let sin_half = half.sin();
        if sin_half.abs() < 1e-12 {
            pts.push(p2);
            continue;
        }
        let radius = len / (2.0 * sin_half.abs());
        let d = len / (2.0 * (half).tan());
        let mx = (p1[0] + p2[0]) / 2.0;
        let my = (p1[1] + p2[1]) / 2.0;
        let ux = -dy / len;
        let uy = dx / len;
        let cx = mx + ux * d;
        let cy = my + uy * d;
        let a0 = (p1[1] - cy).atan2(p1[0] - cx);
        let steps = ((theta.abs() / (std::f64::consts::PI / 18.0)).ceil() as usize).clamp(2, 32);
        for k in 1..=steps {
            let a = a0 + theta * (k as f64 / steps as f64);
            pts.push([cx + a.cos() * radius, cy + a.sin() * radius]);
        }
    }
    if pts.len() < 2 { Some(verts.iter().map(|(p, _)| *p).collect()) } else { Some(pts) }
}

fn dist_point_segment(px: f64, py: f64, a: [f64; 2], b: [f64; 2]) -> f64 {
    let dx = b[0] - a[0];
    let dy = b[1] - a[1];
    let l2 = dx * dx + dy * dy;
    if l2 < 1e-18 { return (px - a[0]).hypot(py - a[1]); }
    let t = (((px - a[0]) * dx + (py - a[1]) * dy) / l2).clamp(0.0, 1.0);
    (px - (a[0] + t * dx)).hypot(py - (a[1] + t * dy))
}

fn seg_intersects_rect(ax: f64, ay: f64, bx: f64, by: f64, x1: f64, y1: f64, x2: f64, y2: f64) -> bool {
    if (ax >= x1 && ax <= x2 && ay >= y1 && ay <= y2) || (bx >= x1 && bx <= x2 && by >= y1 && by <= y2) { return true; }
    let edges = [
        (x1, y1, x2, y1), (x2, y1, x2, y2), (x2, y2, x1, y2), (x1, y2, x1, y1),
    ];
    let ccw = |ax: f64, ay: f64, bx: f64, by: f64, cx: f64, cy: f64| (by - ay) * (cx - ax) - (bx - ax) * (cy - ay);
    for (ex1, ey1, ex2, ey2) in edges {
        let d1 = ccw(ax, ay, bx, by, ex1, ey1);
        let d2 = ccw(ax, ay, bx, by, ex2, ey2);
        let d3 = ccw(ex1, ey1, ex2, ey2, ax, ay);
        let d4 = ccw(ex1, ey1, ex2, ey2, bx, by);
        if ((d1 > 0.0 && d2 < 0.0) || (d1 < 0.0 && d2 > 0.0))
            && ((d3 > 0.0 && d4 < 0.0) || (d3 < 0.0 && d4 > 0.0))
        {
            return true;
        }
    }
    false
}

fn prim_inside_rect(p: &CadPrim, x1: f64, y1: f64, x2: f64, y2: f64) -> bool {
    match p.bbox() {
        Some(b) => b[0] >= x1 && b[1] >= y1 && b[2] <= x2 && b[3] <= y2,
        None => false,
    }
}

fn prim_crosses_rect(p: &CadPrim, x1: f64, y1: f64, x2: f64, y2: f64) -> bool {
    let Some(b) = p.bbox() else { return false; };
    if !bbox_intersects(&b, x1, y1, x2, y2) { return false; }
    match p {
        CadPrim::Poly { pts, closed } => {
            if pts.is_empty() { return false; }
            let n = pts.len();
            for i in 1..n {
                if seg_intersects_rect(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1], x1, y1, x2, y2) { return true; }
            }
            if *closed && n > 2 {
                if seg_intersects_rect(pts[n - 1][0], pts[n - 1][1], pts[0][0], pts[0][1], x1, y1, x2, y2) { return true; }
            }
            // poligono totalmente dentro (sem tocar borda) tambem e crossing
            if *closed && n > 2 && pts.iter().all(|q| q[0] >= x1 && q[0] <= x2 && q[1] >= y1 && q[1] <= y2) { return true; }
            false
        }
        _ => true,
    }
}

/// Leitura por caminho de arquivo (DXF ou DWG).
pub fn read_file(path: impl AsRef<Path>) -> Result<CadSnapshot, CadError> {
    CadSnapshot::read_file(path)
}

#[cfg(test)]
mod tests {
    use super::*;
    use acadrust::entities::{LwPolyline, LwVertex};
    use acadrust::{CadDocument, Circle, DxfWriter, Line, Text, Vector3};

    fn doc_com_formas() -> CadDocument {
        let mut doc = CadDocument::new();
        let mut layer = acadrust::Layer::new("REDE_TESTE");
        layer.handle = doc.allocate_handle();
        layer.color = Color::Index(1);
        doc.layers.add(layer).unwrap();
        let mut l1 = Line::from_coords(0.0, 0.0, 0.0, 10.0, 0.0, 0.0);
        l1.common.layer = "REDE_TESTE".into();
        l1.common.color = Color::Index(1);
        l1.common.linetype = "DASHED".into();
        l1.common.linetype_scale = 2.5;
        doc.add_entity(EntityType::Line(l1)).unwrap();
        let mut c = Circle::from_coords(20.0, 5.0, 0.0, 4.0);
        c.common.layer = "REDE_TESTE".into();
        c.common.color = Color::Rgb { r: 0x12, g: 0x34, b: 0x56 };
        doc.add_entity(EntityType::Circle(c)).unwrap();
        let mut lp = LwPolyline::new();
        lp.vertices.push(LwVertex::from_coords(30.0, 0.0));
        lp.vertices.push(LwVertex::from_coords(35.0, 5.0));
        lp.vertices.push(LwVertex::from_coords(40.0, 0.0));
        lp.common.layer = "REDE_TESTE".into();
        doc.add_entity(EntityType::LwPolyline(lp)).unwrap();
        let mut t = Text::with_value("ATR-CERCA-TR", Vector3::new(2.0, 8.0, 0.0));
        t.height = 1.3;
        t.common.layer = "REDE_TESTE".into();
        doc.add_entity(EntityType::Text(t)).unwrap();
        let mut pt = acadrust::Point::at(Vector3::new(5.0, 5.0, 0.0));
        pt.common.layer = "REDE_TESTE".into();
        doc.add_entity(EntityType::Point(pt)).unwrap();
        doc
    }

    #[test]
    fn le_dxf_estruturado_com_bbox_e_estilos() {
        let snap = CadSnapshot::from_document(&doc_com_formas(), "DXF", 0);
        assert_eq!(snap.entities.len(), 5);
        assert_eq!(snap.total_prims(), 5);
        let line = &snap.entities[0];
        assert_eq!(line.kind, "LINE");
        assert_eq!(line.layer, "REDE_TESTE");
        assert_eq!(line.color_aci, 1);
        assert_eq!(line.linetype, "DASHED");
        assert_eq!(line.lt_scale, 2.5);
        assert_eq!(line.bbox, [0.0, 0.0, 10.0, 0.0]);
        let circle = &snap.entities[1];
        assert_eq!(circle.kind, "CIRCLE");
        assert_eq!(circle.color_rgb.as_deref(), Some("#123456"));
        assert_eq!(circle.bbox, [16.0, 1.0, 24.0, 9.0]);
        let poly = &snap.entities[2];
        assert_eq!(poly.kind, "LWPOLYLINE");
        assert!(matches!(poly.prims[0], CadPrim::Poly { .. }));
        let text = &snap.entities[3];
        assert!(matches!(text.prims[0], CadPrim::Text { .. }));
        assert_eq!(snap.summary().layers, snap.layers.len());
        assert!(snap.summary().bbox.is_some());
    }

    #[test]
    fn dxf_escrito_e_relido_pelo_acadrust() {
        let doc = doc_com_formas();
        let bytes = DxfWriter::new(&doc).write_to_vec().expect("escrever DXF");
        let snap = CadSnapshot::read_dxf_bytes(&bytes).expect("ler DXF");
        assert_eq!(snap.format, "DXF");
        assert!(snap.entities.len() >= 5);
        assert!(snap.total_prims() >= 5);
        let kinds: Vec<&str> = snap.entities.iter().map(|e| e.kind.as_str()).collect();
        assert!(kinds.contains(&"LINE"));
        assert!(kinds.contains(&"CIRCLE"));
        assert!(kinds.contains(&"LWPOLYLINE"));
        assert!(kinds.contains(&"TEXT"));
        assert!(snap.index.is_built());
        assert!(snap.query_rect(-1.0, -1.0, 5.0, 1.0).contains(&0));
        let pick = snap.pick_point(5.0, 0.1, 0.5).expect("pick na linha");
        assert_eq!(pick.kind, "LINE");
        let win = snap.pick_window(15.0, 0.0, 25.0, 10.0, false);
        assert_eq!(win.len(), 1);
        assert_eq!(snap.entities[win[0]].kind, "CIRCLE");
    }

    #[test]
    fn polilinha_com_bulge_gera_arco_e_pick_respeita_tolerancia() {
        let pts = pontos_polilinha_com_bulge(
            &[([0.0, 0.0], 1.0), ([10.0, 0.0], 0.0)], false
        ).unwrap();
        assert!(pts.len() > 4, "bulge semicircular deve gerar pontos intermediarios");
        assert!((pts[0][0] - 0.0).abs() < 1e-9 && (pts[0][1] - 0.0).abs() < 1e-9);
        assert!((pts[pts.len() - 1][0] - 10.0).abs() < 1e-6);
        let pr = CadPrim::Circle { c: [0.0, 0.0], r: 5.0 };
        assert!(pr.hit_distance(5.1, 0.0, 0.2).is_some());
        assert!(pr.hit_distance(0.0, 0.0, 0.2).is_none());
    }

    #[test]
    fn insert_sem_bloco_cai_no_ponto_de_insercao() {
        // INSERT com bloco inexistente nao explode; mantem ponto de insercao.
        let mut doc = CadDocument::new();
        let ins = acadrust::entities::Insert::new("BLOCO_INEXISTENTE", Vector3::new(7.0, 8.0, 0.0));
        doc.add_entity(EntityType::Insert(ins)).unwrap();
        let snap = CadSnapshot::from_document(&doc, "DXF", 0);
        assert_eq!(snap.entities.len(), 1);
        assert_eq!(snap.entities[0].kind, "INSERT");
        assert_eq!(snap.entities[0].bbox, [7.0, 8.0, 7.0, 8.0]);
        assert!(matches!(snap.entities[0].prims[0], CadPrim::Point { .. }));
    }

    #[test]
    fn insert_de_bloco_interno_explode_com_base_e_transform() {
        let mut doc = CadDocument::new();
        let br_handle = doc.allocate_handle();
        let block_handle = doc.allocate_handle();
        let block_end_handle = doc.allocate_handle();
        let mut br = acadrust::BlockRecord::new("BLOCO_TESTE");
        br.handle = br_handle;
        br.block_entity_handle = block_handle;
        br.block_end_handle = block_end_handle;
        // Simula o leitor DXF: xref_path recebe o nome do bloco (bug contornado
        // por expandir_insert).
        br.xref_path = "BLOCO_TESTE".to_string();
        doc.block_records.add(br).unwrap();
        let mut block = acadrust::entities::Block::new("BLOCO_TESTE", Vector3::new(1.0, 1.0, 0.0));
        block.common.handle = block_handle;
        block.common.owner_handle = br_handle;
        doc.add_entity(EntityType::Block(block)).unwrap();
        let mut line = Line::from_coords(0.0, 0.0, 0.0, 10.0, 0.0, 0.0);
        line.common.owner_handle = br_handle;
        doc.add_entity(EntityType::Line(line)).unwrap();
        let ins = acadrust::entities::Insert::new("BLOCO_TESTE", Vector3::new(20.0, 30.0, 0.0));
        doc.add_entity(EntityType::Insert(ins)).unwrap();
        let snap = CadSnapshot::from_document(&doc, "DXF", 0);
        assert_eq!(snap.entities.len(), 1);
        assert_eq!(snap.entities[0].kind, "INSERT");
        // base (1,1) -> linha (0,0)-(10,0) vira (-1,-1)-(9,-1); insercao (20,30) -> (19,29)-(29,29)
        assert_eq!(snap.entities[0].bbox, [19.0, 29.0, 29.0, 29.0]);
        assert!(matches!(snap.entities[0].prims[0], CadPrim::Poly { .. }));
    }

    #[test]
    fn dwg_gerado_e_relido_pelo_caminho_de_arquivo() {
        let doc = doc_com_formas();
        let bytes = acadrust::DwgWriter::write_to_vec(&doc).expect("escrever DWG");
        let path = std::env::temp_dir().join(format!("neogrid-cad-teste-{}.dwg", std::process::id()));
        std::fs::write(&path, &bytes).unwrap();
        let res = CadSnapshot::read_file(&path);
        let _ = std::fs::remove_file(&path);
        let snap = res.expect("ler DWG");
        assert_eq!(snap.format, "DWG");
        assert!(snap.entities.len() >= 5, "entidades: {}", snap.entities.len());
        assert!(snap.total_prims() >= 5);
        assert!(snap.index.is_built());
    }
}
