//! Indice espacial em grade para o spike CAD (sem egui e sem deps extras).
//! Aceita bboxes [minx,miny,maxx,maxy] e responde consultas de retangulo em
//! ordem original das entidades. Entidades que ocupariam muitas celulas vao
//! para a lista `large`, consultada em toda busca.

use std::collections::HashMap;

const MAX_CELLS_PER_ENTITY: i64 = 512;
const MAX_QUERY_CELLS: i64 = 100_000;

#[derive(Debug, Clone)]
pub struct SpatialIndex {
    cell_size: f64,
    cells: HashMap<(i64, i64), Vec<usize>>,
    large: Vec<usize>,
    built: bool,
}

impl Default for SpatialIndex {
    fn default() -> Self {
        Self {
            cell_size: 0.0,
            cells: HashMap::new(),
            large: Vec::new(),
            built: false,
        }
    }
}

impl SpatialIndex {
    /// Constroi o indice com tamanho de celula heuristico (~4x espacamento medio).
    pub fn build(bboxes: &[[f64; 4]]) -> Self {
        if bboxes.is_empty() {
            return Self::default();
        }
        let mut minx = f64::INFINITY;
        let mut miny = f64::INFINITY;
        let mut maxx = f64::NEG_INFINITY;
        let mut maxy = f64::NEG_INFINITY;
        let mut valid = 0usize;
        for b in bboxes {
            if !valid_bbox(b) { continue; }
            if b[0] < minx { minx = b[0]; }
            if b[1] < miny { miny = b[1]; }
            if b[2] > maxx { maxx = b[2]; }
            if b[3] > maxy { maxy = b[3]; }
            valid += 1;
        }
        if valid == 0 {
            return Self::default();
        }
        let area = (maxx - minx).max(1e-6) * (maxy - miny).max(1e-6);
        let avg_cell = (area / valid as f64).sqrt();
        let cell = (avg_cell * 4.0).max(1e-6);
        Self::build_with_cell(bboxes, cell)
    }

    pub fn build_with_cell(bboxes: &[[f64; 4]], cell_size: f64) -> Self {
        let cell = if cell_size.is_finite() && cell_size > 1e-9 { cell_size } else { 1.0 };
        let mut cells: HashMap<(i64, i64), Vec<usize>> = HashMap::new();
        let mut large = Vec::new();
        for (i, b) in bboxes.iter().enumerate() {
            if !valid_bbox(b) {
                large.push(i);
                continue;
            }
            let x0f = (b[0] / cell).floor();
            let y0f = (b[1] / cell).floor();
            let x1f = (b[2] / cell).floor();
            let y1f = (b[3] / cell).floor();
            if !x0f.is_finite() || !y0f.is_finite() || !x1f.is_finite() || !y1f.is_finite()
                || x0f.abs() > 1.0e12 || x1f.abs() > 1.0e12 || y0f.abs() > 1.0e12 || y1f.abs() > 1.0e12
            {
                large.push(i);
                continue;
            }
            let x0 = x0f as i64;
            let x1 = x1f as i64;
            let y0 = y0f as i64;
            let y1 = y1f as i64;
            let span_x = (x1 - x0 + 1).max(0);
            let span_y = (y1 - y0 + 1).max(0);
            if span_x.saturating_mul(span_y) > MAX_CELLS_PER_ENTITY {
                large.push(i);
                continue;
            }
            for cx in x0..=x1 {
                for cy in y0..=y1 {
                    cells.entry((cx, cy)).or_default().push(i);
                }
            }
        }
        Self { cell_size: cell, cells, large, built: true }
    }

    pub fn is_built(&self) -> bool { self.built }
    pub fn cell_size(&self) -> f64 { self.cell_size }
    pub fn cell_count(&self) -> usize { self.cells.len() }
    pub fn large_count(&self) -> usize { self.large.len() }

    /// Retorna indices das bboxes que intersectam o retangulo, em ordem crescente.
    pub fn query_rect(&self, bboxes: &[[f64; 4]], minx: f64, miny: f64, maxx: f64, maxy: f64) -> Vec<usize> {
        let (qminx, qmaxx) = if minx <= maxx { (minx, maxx) } else { (maxx, minx) };
        let (qminy, qmaxy) = if miny <= maxy { (miny, maxy) } else { (maxy, miny) };
        if !qminx.is_finite() || !qminy.is_finite() || !qmaxx.is_finite() || !qmaxy.is_finite() {
            return Vec::new();
        }
        if !self.built || bboxes.is_empty() {
            let mut out = Vec::new();
            for (i, b) in bboxes.iter().enumerate() {
                if bbox_intersects(b, qminx, qminy, qmaxx, qmaxy) { out.push(i); }
            }
            return out;
        }
        let cell = self.cell_size;
        let x0f = (qminx / cell).floor();
        let x1f = (qmaxx / cell).floor();
        let y0f = (qminy / cell).floor();
        let y1f = (qmaxy / cell).floor();
        if !x0f.is_finite() || !y0f.is_finite() || !x1f.is_finite() || !y1f.is_finite()
            || x0f.abs() > 1.0e12 || x1f.abs() > 1.0e12 || y0f.abs() > 1.0e12 || y1f.abs() > 1.0e12
        {
            let mut out = Vec::new();
            for (i, b) in bboxes.iter().enumerate() {
                if bbox_intersects(b, qminx, qminy, qmaxx, qmaxy) { out.push(i); }
            }
            return out;
        }
        let x0 = x0f as i64;
        let x1 = x1f as i64;
        let y0 = y0f as i64;
        let y1 = y1f as i64;
        let cells_needed = (x1 - x0 + 1).max(0).saturating_mul((y1 - y0 + 1).max(0));
        let mut out = Vec::new();
        if cells_needed > MAX_QUERY_CELLS {
            for (i, b) in bboxes.iter().enumerate() {
                if bbox_intersects(b, qminx, qminy, qmaxx, qmaxy) { out.push(i); }
            }
            return out;
        }
        for i in &self.large {
            if let Some(b) = bboxes.get(*i) {
                if bbox_intersects(b, qminx, qminy, qmaxx, qmaxy) { out.push(*i); }
            }
        }
        for cx in x0..=x1 {
            for cy in y0..=y1 {
                if let Some(arr) = self.cells.get(&(cx, cy)) {
                    for i in arr {
                        if let Some(b) = bboxes.get(*i) {
                            if bbox_intersects(b, qminx, qminy, qmaxx, qmaxy) { out.push(*i); }
                        }
                    }
                }
            }
        }
        out.sort_unstable();
        out.dedup();
        out
    }
}

pub fn valid_bbox(b: &[f64; 4]) -> bool {
    b.iter().all(|v| v.is_finite()) && b[0] <= b[2] && b[1] <= b[3]
}

pub fn bbox_intersects(b: &[f64; 4], minx: f64, miny: f64, maxx: f64, maxy: f64) -> bool {
    valid_bbox(b) && !(b[2] < minx || b[0] > maxx || b[3] < miny || b[1] > maxy)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn consulta_respeita_ordem_e_limites() {
        let bboxes = vec![
            [0.0, 0.0, 10.0, 10.0],
            [100.0, 0.0, 110.0, 10.0],
            [5.0, 5.0, 15.0, 15.0],
            [200.0, 200.0, 210.0, 210.0],
            [-500.0, -500.0, 500.0, 500.0], // grande: vai para large
        ];
        let idx = SpatialIndex::build_with_cell(&bboxes, 32.0);
        assert!(idx.is_built());
        assert!(idx.large_count() >= 1);
        assert_eq!(idx.query_rect(&bboxes, 4.0, 4.0, 6.0, 12.0), vec![0, 2, 4]);
        assert_eq!(idx.query_rect(&bboxes, 300.0, 300.0, 400.0, 400.0), vec![4]);
        assert_eq!(idx.query_rect(&bboxes, 600.0, 600.0, 700.0, 700.0), vec![]);
        assert_eq!(idx.query_rect(&bboxes, 105.0, 5.0, 100.0, 8.0), vec![1, 4], "retangulo invertido e normalizado");
    }

    #[test]
    fn indice_vazio_ou_consulta_enorme_nao_quebra() {
        let vazio = SpatialIndex::build(&[]);
        assert!(!vazio.is_built());
        assert_eq!(vazio.query_rect(&[], 0.0, 0.0, 1.0, 1.0), Vec::<usize>::new());
        let bboxes = vec![[0.0, 0.0, 1.0, 1.0], [2.0, 2.0, 3.0, 3.0]];
        let idx = SpatialIndex::build(&bboxes);
        assert_eq!(idx.query_rect(&bboxes, -1e9, -1e9, 1e9, 1e9), vec![0, 1]);
    }
}
