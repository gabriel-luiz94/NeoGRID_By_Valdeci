//! Submodulo de commands (ver `commands/mod.rs`).

use super::*;


// ---- Pre-processador eProject (modulo da sidebar) ----

#[tauri::command(rename_all = "camelCase")]
pub fn eproject_open_file(kind: Option<String>) -> serde_json::Value {
    let k = kind.unwrap_or_default().to_lowercase();
    let (titulo, nome_filtro, exts): (&str, &str, Vec<&str>) = if k == "xlsx" {
        ("Escolha o XLSX do eProject", "Planilha Excel", vec!["xlsx"])
    } else {
        ("Escolha o DXF/DWG do eProject", "Desenho DXF/DWG", vec!["dxf", "dwg"])
    };
    let picked = rfd::FileDialog::new()
        .set_title(titulo)
        .add_filter(nome_filtro, &exts)
        .add_filter("Todos os arquivos", &["*"])
        .pick_file();
    match picked {
        None => serde_json::json!({"canceled": true}),
        Some(path) => (|| -> Result<serde_json::Value, String> {
            let bytes = std::fs::read(&path).map_err(|e| format!("read: {e}"))?;
            Ok(serde_json::json!({
                "canceled": false,
                "base64": b64_encode(&bytes),
                "path": path.to_string_lossy(),
                "name": path.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default(),
                "bytes": bytes.len(),
            }))
        })()
        .unwrap_or_else(|error| serde_json::json!({"canceled": false, "error": error})),
    }
}

#[tauri::command(rename_all = "camelCase")]
pub fn eproject_save_text(path: String, content: String) -> serde_json::Value {
    if path.trim().is_empty() {
        return serde_json::json!({"ok": false, "error": "Caminho vazio."});
    }
    match std::fs::write(&path, content.as_bytes()) {
        Ok(_) => serde_json::json!({"ok": true, "path": path}),
        Err(e) => serde_json::json!({"ok": false, "error": format!("write: {e}")}),
    }
}


#[tauri::command(rename_all = "camelCase")]
pub fn eproject_read_path(path: String) -> serde_json::Value {
    use std::time::UNIX_EPOCH;
    let p = std::path::Path::new(path.trim());
    if path.trim().is_empty() {
        return serde_json::json!({"ok": false, "error": "Caminho vazio."});
    }
    let meta = match std::fs::metadata(p) {
        Ok(m) => m,
        Err(e) => return serde_json::json!({"ok": false, "error": format!("metadata: {e}")}),
    };
    let mtime = meta.modified().ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0);
    match std::fs::read(p) {
        Ok(bytes) => serde_json::json!({
            "ok": true,
            "base64": b64_encode(&bytes),
            "mtime": mtime,
            "size": bytes.len(),
        }),
        Err(e) => serde_json::json!({"ok": false, "error": format!("read: {e}")}),
    }
}


fn achar_conversor_dwg() -> Option<(String, &'static str)> {
    let nomes = ["ODAFileConverter.exe", "TeighaFileConverter.exe", "dwg2dxf.exe"];
    if let Ok(pathvar) = std::env::var("PATH") {
        for dir in std::env::split_paths(&pathvar) {
            for n in nomes {
                let cand = dir.join(n);
                if cand.is_file() {
                    let kind = if n == "dwg2dxf.exe" { "dwg2dxf" } else { "oda" };
                    return Some((cand.to_string_lossy().to_string(), kind));
                }
            }
        }
    }
    let roots = [
        "C:\\Program Files\\ODA",
        "C:\\Program Files (x86)\\ODA",
        "C:\\Program Files\\Open Design Alliance",
        "C:\\Program Files (x86)\\Open Design Alliance",
    ];
    for root in roots {
        let Ok(rd) = std::fs::read_dir(root) else { continue };
        for ent in rd.flatten() {
            let p = ent.path();
            for n in ["ODAFileConverter.exe", "TeighaFileConverter.exe"] {
                let cand = p.join(n);
                if cand.is_file() {
                    return Some((cand.to_string_lossy().to_string(), "oda"));
                }
            }
            if let Ok(rd2) = std::fs::read_dir(&p) {
                for e2 in rd2.flatten() {
                    for n in ["ODAFileConverter.exe", "TeighaFileConverter.exe"] {
                        let cand = e2.path().join(n);
                        if cand.is_file() {
                            return Some((cand.to_string_lossy().to_string(), "oda"));
                        }
                    }
                }
            }
        }
    }
    None
}

fn esperar_processo(child: &mut std::process::Child, max_ms: u64) -> Result<std::process::ExitStatus, String> {
    let inicio = std::time::Instant::now();
    loop {
        match child.try_wait() {
            Ok(Some(st)) => return Ok(st),
            Ok(None) => {
                if inicio.elapsed().as_millis() as u64 > max_ms {
                    let _ = child.kill();
                    return Err("tempo esgotado na conversao DWG".to_string());
                }
                std::thread::sleep(std::time::Duration::from_millis(120));
            }
            Err(e) => return Err(format!("wait: {e}")),
        }
    }
}

#[tauri::command(rename_all = "camelCase")]
pub async fn eproject_convert_dwg(path: String) -> serde_json::Value {
    fora_da_janela(
        move || {
            let orig = std::path::Path::new(path.trim());
            if path.trim().is_empty() || !orig.is_file() {
                return serde_json::json!({"ok": false, "error": "Arquivo DWG nao encontrado."});
            }
            let stamp = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis()).unwrap_or(0);
            let base_tmp = std::env::temp_dir().join(format!("neogrid_dwg_{}_{}", std::process::id(), stamp));
            let in_dir = base_tmp.join("in");
            let out_dir = base_tmp.join("out");
            if let Err(e) = std::fs::create_dir_all(&in_dir).and_then(|_| std::fs::create_dir_all(&out_dir)) {
                return serde_json::json!({"ok": false, "error": format!("temp: {e}")});
            }
            let stem = orig.file_stem().map(|s| s.to_string_lossy().to_string()).unwrap_or_else(|| "desenho".to_string());
            let in_file = in_dir.join(format!("{stem}.dwg"));
            if let Err(e) = std::fs::copy(orig, &in_file) {
                return serde_json::json!({"ok": false, "error": format!("copy: {e}")});
            }
            let dxf_out = out_dir.join(format!("{stem}.dxf"));

            // 1) Conversao nativa em Rust (acadrust) — nao exige nada instalado.
            let erro_acadrust = match acadrust::DwgReader::from_file(&in_file) {
                Ok(mut reader) => match reader.read() {
                    Ok(doc) => match acadrust::DxfWriter::new(&doc).write_to_file(&dxf_out) {
                        Ok(_) => String::new(),
                        Err(e) => format!("acadrust write: {e}"),
                    },
                    Err(e) => format!("acadrust read: {e}"),
                },
                Err(e) => format!("acadrust open: {e}"),
            };
            let mut conversor = "acadrust".to_string();
            if !dxf_out.is_file() {
                // 2) fallback: ODA File Converter / Teigha / LibreDWG, se instalados.
                let Some((prog, kind)) = achar_conversor_dwg() else {
                    let _ = std::fs::remove_dir_all(&base_tmp);
                    return serde_json::json!({
                        "ok": false,
                        "error": format!("Falha ao ler o DWG com acadrust ({erro_acadrust}).")
                    });
                };
                conversor = prog.clone();
                if kind == "dwg2dxf" {
                    let _ = std::process::Command::new(&prog)
                        .arg("-o").arg(&dxf_out).arg(&in_file)
                        .status();
                } else {
                    for ver in ["ACAD2018", "ACAD2013"] {
                        if let Ok(mut child) = std::process::Command::new(&prog)
                            .arg(&in_dir).arg(&out_dir).arg(ver).arg("DXF").arg("0").arg("1")
                            .spawn()
                        {
                            let _ = esperar_processo(&mut child, 90000);
                            if dxf_out.is_file() { break; }
                        }
                    }
                }
            }
            if !dxf_out.is_file() {
                let _ = std::fs::remove_dir_all(&base_tmp);
                return serde_json::json!({"ok": false, "error": format!("Nao foi possivel converter o DWG ({erro_acadrust}).")});
            }
            match std::fs::read(&dxf_out) {
                Ok(bytes) => {
                    let _ = std::fs::remove_dir_all(&base_tmp);
                    serde_json::json!({"ok": true, "base64": b64_encode(&bytes), "conversor": conversor, "name": format!("{stem}.dxf")})
                }
                Err(e) => {
                    let _ = std::fs::remove_dir_all(&base_tmp);
                    serde_json::json!({"ok": false, "error": format!("read: {e}")})
                }
            }
        },
        |error| serde_json::json!({"ok": false, "error": error}),
    )
    .await
}

#[tauri::command(rename_all = "camelCase")]
pub async fn eproject_http_post(
    url: String,
    headers: Option<std::collections::HashMap<String, String>>,
    body: String,
    timeout_ms: Option<u64>,
) -> serde_json::Value {
    fora_da_janela(
        move || {
            if !(url.starts_with("http://") || url.starts_with("https://")) {
                return serde_json::json!({"ok": false, "status": 0, "error": "URL invalida"});
            }
            let timeout = std::time::Duration::from_millis(timeout_ms.unwrap_or(120000).clamp(5000, 300000));
            (|| -> Result<serde_json::Value, String> {
                let agent = http_agent(timeout);
                let mut req = agent.post(&url);
                req = req.header("User-Agent", "NeoGrid/3.2 (Pre-processador eProject)");
                if let Some(map) = headers.as_ref() {
                    for (k, v) in map {
                        if !k.eq_ignore_ascii_case("user-agent") {
                            req = req.header(k.as_str(), v.as_str());
                        }
                    }
                }
                let resp = req.send(body.as_str()).map_err(|e| e.to_string())?;
                let status = resp.status().as_u16() as i64;
                let text = resp.into_body().read_to_string().map_err(|e| e.to_string())?;
                Ok(serde_json::json!({"ok": (200..300).contains(&status), "status": status, "text": text}))
            })()
            .unwrap_or_else(|error| serde_json::json!({"ok": false, "status": 0, "error": error}))
        },
        |error| serde_json::json!({"ok": false, "status": 0, "error": error}),
    )
    .await
}

#[tauri::command(rename_all = "camelCase")]
pub fn eproject_calcular(payload: String) -> serde_json::Value {
    let valor: serde_json::Value = match serde_json::from_str(&payload) {
        Ok(v) => v,
        Err(e) => return serde_json::json!({"ok": false, "error": format!("JSON invalido: {e}")}),
    };
    let modo = valor.get("modo").and_then(|v| v.as_str()).unwrap_or("rede").to_lowercase();
    let resultado = if modo == "salvo" {
        let conteudo = valor.get("conteudo").and_then(|v| v.as_str()).unwrap_or("").to_string();
        neogrid_calculo::recalcular_salvo(&conteudo)
    } else {
        neogrid_calculo::calcular_rede_payload(&valor)
    };
    match resultado {
        Ok(r) => r,
        Err(e) => serde_json::json!({"ok": false, "error": e}),
    }
}
