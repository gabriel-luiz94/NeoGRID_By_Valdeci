//! Submodulo de commands (ver `commands/mod.rs`).

use super::*;


// ---- pacote de ruas offline ----

const RUAS_FONTE: &str = "https://download.geofabrik.de/south-america/brazil/nordeste-latest.osm.pbf";
const RUAS_ARQUIVO: &str = "ruas.neogrid-ruas";

#[derive(Default)]
pub struct PackState {
    conn: Mutex<Option<rusqlite::Connection>>,
    busy: AtomicBool,
    cancel: Mutex<Option<Arc<AtomicBool>>>,
}

fn pack_path(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join(RUAS_ARQUIVO))
}

fn pack_open(path: &std::path::Path) -> Result<rusqlite::Connection, String> {
    rusqlite::Connection::open_with_flags(path, rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY)
        .map_err(|e| format!("abrir pacote: {e}"))
}

fn with_pack<T>(
    app: &tauri::AppHandle,
    action: impl FnOnce(&rusqlite::Connection) -> Result<T, String>,
) -> Result<Option<T>, String> {
    let state = app.state::<PackState>();
    let mut guard = state.conn.lock().map_err(|e| format!("lock: {e}"))?;
    if guard.is_none() {
        let path = pack_path(app)?;
        if !path.exists() {
            return Ok(None);
        }
        *guard = Some(pack_open(&path)?);
    }
    action(guard.as_ref().expect("conexão aberta acima")).map(Some)
}

fn pack_status_value(app: &tauri::AppHandle) -> Result<serde_json::Value, String> {
    let bytes = pack_path(app).ok().and_then(|p| std::fs::metadata(p).ok()).map(|m| m.len()).unwrap_or(0);
    let busy = app.state::<PackState>().busy.load(Ordering::Relaxed);
    Ok(match with_pack(app, neogrid_build::ruas::read_info)? {
        Some(info) => serde_json::json!({"instalado": true, "info": info, "bytes": bytes, "busy": busy}),
        None => serde_json::json!({"instalado": false, "busy": busy}),
    })
}

#[tauri::command(rename_all = "camelCase")]
pub async fn ruas_pack_status(app: tauri::AppHandle) -> Result<serde_json::Value, String> {
    fora_da_janela(move || pack_status_value(&app), Err).await
}

#[tauri::command(rename_all = "camelCase")]
pub async fn ruas_pack_tile(app: tauri::AppHandle, key: String) -> Result<Option<String>, String> {
    fora_da_janela(
        move || with_pack(&app, |conn| neogrid_build::ruas::read_tile(conn, &key)).map(Option::flatten),
        Err,
    )
    .await
}

/// Substitui o pacote em uso por um arquivo já validado.
fn pack_install(app: &tauri::AppHandle, source: &std::path::Path, mover: bool) -> Result<(), String> {
    let target = pack_path(app)?;
    let state = app.state::<PackState>();
    let mut guard = state.conn.lock().map_err(|e| format!("lock: {e}"))?;
    *guard = None;
    let resultado = if mover {
        std::fs::rename(source, &target).map_err(|e| format!("instalar pacote: {e}"))
    } else {
        let temp = target.with_extension("copia");
        std::fs::copy(source, &temp)
            .and_then(|_| std::fs::rename(&temp, &target))
            .map_err(|e| {
                let _ = std::fs::remove_file(&temp);
                format!("copiar pacote: {e}")
            })
    };
    resultado
}

#[tauri::command(rename_all = "camelCase")]
pub async fn ruas_pack_import(app: tauri::AppHandle) -> Result<serde_json::Value, String> {
    let Some(path) = rfd::AsyncFileDialog::new()
        .set_title("Importar pacote de ruas ou extrato do OpenStreetMap")
        .add_filter("Pacote de ruas ou extrato OSM", &["neogrid-ruas", "pbf"])
        .pick_file()
        .await
    else {
        return Ok(serde_json::json!({"cancelled": true}));
    };
    let source = path.path().to_path_buf();
    let is_pbf = source.extension().map(|e| e.eq_ignore_ascii_case("pbf")).unwrap_or(false);
    fora_da_janela(
        move || {
            if is_pbf {
                build_from_pbf(&app, &source, source.file_name().unwrap_or_default().to_string_lossy().as_ref())?;
            } else {
                neogrid_build::ruas::read_info(&pack_open(&source)?)?;
                pack_install(&app, &source, false)?;
            }
            pack_status_value(&app)
        },
        Err,
    )
    .await
}

#[tauri::command(rename_all = "camelCase")]
pub async fn ruas_pack_export(app: tauri::AppHandle) -> Result<serde_json::Value, String> {
    let source = pack_path(&app)?;
    if !source.exists() {
        return Err("Ainda não há pacote de ruas neste computador.".to_string());
    }
    let Some(target) = rfd::AsyncFileDialog::new()
        .set_title("Exportar pacote de ruas")
        .set_directory(document_dir())
        .set_file_name("ruas_pernambuco.neogrid-ruas")
        .add_filter("Pacote de ruas", &["neogrid-ruas"])
        .save_file()
        .await
    else {
        return Ok(serde_json::json!({"cancelled": true}));
    };
    let destino = target.path().to_path_buf();
    fora_da_janela(
        move || {
            std::fs::copy(&source, &destino).map_err(|e| format!("copiar pacote: {e}"))?;
            Ok(serde_json::json!({"saved": true, "path": destino.to_string_lossy()}))
        },
        Err,
    )
    .await
}

fn pack_emit(app: &tauri::AppHandle, etapa: &str, fracao: Option<f64>) {
    let _ = app.emit("ruas:progress", serde_json::json!({"etapa": etapa, "fracao": fracao}));
}

fn build_from_pbf(app: &tauri::AppHandle, pbf: &std::path::Path, origem: &str) -> Result<(), String> {
    let state = app.state::<PackState>();
    if state.busy.swap(true, Ordering::SeqCst) {
        return Err("O pacote de ruas já está sendo gerado.".to_string());
    }
    let cancel = Arc::new(AtomicBool::new(false));
    if let Ok(mut slot) = state.cancel.lock() {
        *slot = Some(cancel.clone());
    }
    let resultado = (|| -> Result<(), String> {
        let target = pack_path(app)?;
        let novo = target.with_extension("novo");
        let emissor = app.clone();
        let on_event: neogrid_build::ruas::PackCallback = Arc::new(move |e| match e {
            neogrid_build::ruas::PackEvent::Etapa(nome, f) => pack_emit(&emissor, nome, f),
            neogrid_build::ruas::PackEvent::Log(texto) => pack_emit(&emissor, &texto, None),
        });
        let data = data_de_hoje();
        neogrid_build::ruas::build_pack(pbf, &novo, origem, &data, Some(cancel), Some(on_event))?;
        pack_install(app, &novo, true)
    })();
    state.busy.store(false, Ordering::SeqCst);
    resultado
}

fn data_de_hoje() -> String {
    let dias = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs() / 86_400)
        .unwrap_or(0) as i64;
    // Algoritmo de Howard Hinnant: dias desde 1970 -> data civil.
    let z = dias + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z.rem_euclid(146_097);
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = yoe + era * 400 + i64::from(m <= 2);
    format!("{y:04}-{m:02}-{d:02}")
}

#[tauri::command(rename_all = "camelCase")]
pub async fn ruas_pack_download(app: tauri::AppHandle) -> Result<serde_json::Value, String> {
    fora_da_janela(
        move || {
            let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
            std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
            let pbf = dir.join("extrato.osm.pbf");
            let cancel = Arc::new(AtomicBool::new(false));
            if let Ok(mut slot) = app.state::<PackState>().cancel.lock() {
                *slot = Some(cancel.clone());
            }
            let baixado = (|| -> Result<(), String> {
                pack_emit(&app, "Conectando ao servidor do OpenStreetMap", None);
                let resp = http_agent(std::time::Duration::from_secs(3600))
                    .get(RUAS_FONTE)
                    .header("User-Agent", "NeoGrid/3.0 (pacote de ruas)")
                    .call()
                    .map_err(|e| format!("baixar extrato: {e}"))?;
                if !resp.status().is_success() {
                    return Err(format!("baixar extrato: HTTP {}", resp.status().as_u16()));
                }
                let total: u64 = resp
                    .headers()
                    .get("content-length")
                    .and_then(|v| v.to_str().ok())
                    .and_then(|v| v.parse().ok())
                    .unwrap_or(0);
                let mut leitor = resp.into_body().into_reader();
                let mut saida = std::fs::File::create(&pbf).map_err(|e| format!("criar extrato: {e}"))?;
                let mut buf = vec![0u8; 1 << 20];
                let mut feitos: u64 = 0;
                loop {
                    if cancel.load(Ordering::Relaxed) {
                        return Err("Download cancelado.".to_string());
                    }
                    let n = std::io::Read::read(&mut leitor, &mut buf).map_err(|e| format!("baixar extrato: {e}"))?;
                    if n == 0 {
                        break;
                    }
                    std::io::Write::write_all(&mut saida, &buf[..n]).map_err(|e| format!("gravar extrato: {e}"))?;
                    feitos += n as u64;
                    let texto = format!("Baixando o extrato: {} de {} MB", feitos / 1_048_576, total / 1_048_576);
                    pack_emit(&app, &texto, if total > 0 { Some(feitos as f64 / total as f64) } else { None });
                }
                Ok(())
            })();
            let gerado = baixado.and_then(|()| build_from_pbf(&app, &pbf, "Geofabrik: nordeste-latest.osm.pbf"));
            let _ = std::fs::remove_file(&pbf);
            gerado?;
            pack_status_value(&app)
        },
        Err,
    )
    .await
}

#[tauri::command(rename_all = "camelCase")]
pub fn ruas_pack_cancel(state: tauri::State<PackState>) -> bool {
    if let Ok(slot) = state.cancel.lock() {
        if let Some(flag) = slot.as_ref() {
            flag.store(true, Ordering::Relaxed);
            return true;
        }
    }
    false
}


// ---- Pacote de Projeto: grava vários arquivos em uma pasta ou em um .zip ----

/// Caminho relativo seguro: sem `..`, sem raiz e com nomes válidos no Windows.
fn safe_relative(name: &str) -> Option<PathBuf> {
    let mut out = PathBuf::new();
    for part in name.split(['/', '\\']) {
        if part.is_empty() || part == "." || part == ".." {
            return None;
        }
        out.push(sanitize_name(part, "arquivo"));
    }
    if out.as_os_str().is_empty() { None } else { Some(out) }
}

fn pack_file_bytes(file: &serde_json::Value) -> Result<(String, Vec<u8>), String> {
    let name = file.get("name").and_then(|v| v.as_str()).unwrap_or("");
    let bytes = if let Some(text) = file.get("text").and_then(|v| v.as_str()) {
        text.as_bytes().to_vec()
    } else {
        b64_decode(file.get("base64").and_then(|v| v.as_str()).unwrap_or(""))?
    };
    Ok((name.to_string(), bytes))
}

#[tauri::command(rename_all = "camelCase")]
pub fn pack_pick(mode: String, suggested_name: Option<String>) -> serde_json::Value {
    let name = sanitize_name(suggested_name.as_deref().unwrap_or("projeto"), "projeto");
    let picked = if mode == "pasta" {
        rfd::FileDialog::new()
            .set_title("Pasta onde criar o pacote do projeto")
            .set_directory(document_dir())
            .pick_folder()
            .map(|p| p.join(&name))
    } else {
        rfd::FileDialog::new()
            .set_title("Salvar pacote do projeto")
            .set_directory(document_dir())
            .set_file_name(format!("{name}.zip"))
            .add_filter("Arquivo ZIP", &["zip"])
            .save_file()
    };
    match picked {
        None => serde_json::json!({"cancelled": true}),
        Some(path) => serde_json::json!({"cancelled": false, "path": path.to_string_lossy()}),
    }
}

/// Grava em arquivo temporário e renomeia: uma falha nunca deixa pacote pela metade.
#[tauri::command(rename_all = "camelCase")]
pub async fn pack_write(path: String, mode: String, files: Vec<serde_json::Value>) -> serde_json::Value {
    let target = PathBuf::from(&path);
    let result = tauri::async_runtime::spawn_blocking(move || -> Result<(), String> {
        if mode == "pasta" {
            for file in &files {
                let (name, bytes) = pack_file_bytes(file)?;
                let rel = safe_relative(&name).ok_or_else(|| format!("Nome inválido: {name}"))?;
                let dest = target.join(rel);
                if let Some(parent) = dest.parent() {
                    std::fs::create_dir_all(parent).map_err(|e| format!("criar pasta: {e}"))?;
                }
                std::fs::write(&dest, bytes).map_err(|e| format!("gravar {name}: {e}"))?;
            }
            return Ok(());
        }
        let temp = target.with_extension("zip.tmp");
        let written = (|| -> Result<(), String> {
            let out = std::fs::File::create(&temp).map_err(|e| format!("criar arquivo: {e}"))?;
            let mut archive = zip::ZipWriter::new(out);
            let options = zip::write::SimpleFileOptions::default()
                .compression_method(zip::CompressionMethod::Deflated)
                .large_file(true);
            for file in &files {
                let (name, bytes) = pack_file_bytes(file)?;
                let rel = safe_relative(&name).ok_or_else(|| format!("Nome inválido: {name}"))?;
                archive
                    .start_file(rel.to_string_lossy().replace('\\', "/"), options)
                    .map_err(|e| e.to_string())?;
                std::io::Write::write_all(&mut archive, &bytes).map_err(|e| e.to_string())?;
            }
            archive.finish().map_err(|e| e.to_string())?;
            Ok(())
        })();
        if let Err(error) = written {
            let _ = std::fs::remove_file(&temp);
            return Err(error);
        }
        std::fs::rename(&temp, &target).map_err(|e| {
            let _ = std::fs::remove_file(&temp);
            format!("finalizar arquivo: {e}")
        })
    })
    .await;
    match result {
        Ok(Ok(())) => serde_json::json!({"saved": true, "path": path}),
        Ok(Err(error)) => serde_json::json!({"saved": false, "error": error}),
        Err(error) => serde_json::json!({"saved": false, "error": error.to_string()}),
    }
}

