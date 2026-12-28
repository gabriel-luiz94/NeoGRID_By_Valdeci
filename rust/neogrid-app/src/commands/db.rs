//! Submodulo de commands (ver `commands/mod.rs`).

use super::*;


// ---- banco: open/info/close ----

fn open_database(app: &tauri::AppHandle, path: &str) -> serde_json::Value {
    let state = app.state::<DbState>();
    match Manager::open(&PathBuf::from(path)) {
        Ok(mgr) => {
            let info = mgr.info().clone();
            *state.0.lock().unwrap() = Some(mgr);
            preparar_indice_busca(app.clone(), PathBuf::from(path));
            serde_json::json!({"opened": true, "info": info})
        }
        Err(error) => serde_json::json!({"opened": false, "error": error}),
    }
}

// O índice de busca fica em arquivo próprio nos dados do app: a base continua só leitura.
// É gerado na primeira abertura de cada base, em segundo plano, sem segurar o banco.
fn preparar_indice_busca(app: tauri::AppHandle, base: PathBuf) {
    std::thread::spawn(move || {
        let resultado = (|| -> Result<PathBuf, String> {
            let pasta = app.path().app_data_dir().map_err(|e| e.to_string())?.join("indice-busca");
            std::fs::create_dir_all(&pasta).map_err(|e| format!("criar pasta do índice: {e}"))?;
            let nome = neogrid_query::nome_indice_busca(&base)?;
            let arquivo = pasta.join(&nome);
            // Só o índice da base atual fica guardado.
            if let Ok(itens) = std::fs::read_dir(&pasta) {
                for item in itens.flatten() {
                    if item.file_name().to_string_lossy() != nome {
                        let _ = std::fs::remove_file(item.path());
                    }
                }
            }
            if !arquivo.exists() {
                neogrid_query::gerar_indice_busca(&base, &arquivo)?;
            }
            Ok(arquivo)
        })();
        let state = app.state::<DbState>();
        let Ok(guard) = state.0.lock() else { return };
        // A base pode ter sido trocada enquanto o índice era gerado.
        let Some(mgr) = guard.as_ref().filter(|m| m.path() == base.as_path()) else { return };
        match resultado.and_then(|arquivo| {
            mgr.usar_indice_busca(&arquivo).map_err(|erro| {
                let _ = std::fs::remove_file(&arquivo); // arquivo danificado: a próxima abertura refaz
                erro
            })
        }) {
            Ok(()) => {}
            Err(erro) => mgr.definir_estado_busca(neogrid_query::EstadoBusca::Erro(erro)),
        }
    });
}

#[tauri::command(rename_all = "camelCase")]
pub async fn db_open(app: tauri::AppHandle, path: String) -> serde_json::Value {
    fora_da_janela(
        move || open_database(&app, &path),
        |error| serde_json::json!({"opened": false, "error": error}),
    )
    .await
}

#[tauri::command(rename_all = "camelCase")]
pub fn db_open_dialog(app: tauri::AppHandle) -> serde_json::Value {
    let picked = rfd::FileDialog::new()
        .set_title("Abrir base NeoGrid (SQLite)")
        .add_filter("Base NeoGrid", &["sqlite", "sqlite3", "db"])
        .add_filter("Todos os arquivos", &["*"])
        .pick_file();
    match picked {
        None => serde_json::json!({"opened": false, "cancelled": true}),
        Some(path) => open_database(&app, &path.to_string_lossy()),
    }
}

#[tauri::command(rename_all = "camelCase")]
pub fn db_info(state: tauri::State<DbState>) -> serde_json::Value {
    match state.0.lock().unwrap().as_ref() {
        Some(mgr) => serde_json::json!({"opened": true, "info": mgr.info()}),
        None => serde_json::json!({"opened": false}),
    }
}

#[tauri::command(rename_all = "camelCase")]
pub fn db_close(state: tauri::State<DbState>) -> serde_json::Value {
    *state.0.lock().unwrap() = None;
    serde_json::json!({"closed": true})
}

// ---- banco: consultas genéricas (database-client.js passa o channel) ----


#[tauri::command(rename_all = "camelCase")]
pub async fn db_query(
    app: tauri::AppHandle,
    channel: String,
    payload: serde_json::Value,
) -> serde_json::Value {
    fora_da_janela(
        move || db_query_sync(&app, &channel, &payload),
        |error| serde_json::json!({"ok": false, "error": error}),
    )
    .await
}

fn db_query_sync(app: &tauri::AppHandle, channel: &str, payload: &serde_json::Value) -> serde_json::Value {
    let state = app.state::<DbState>();
    let result: Result<serde_json::Value, String> = (|| {
        let guard = state.0.lock().map_err(|e| format!("lock: {e}"))?;
        let mgr = guard.as_ref().ok_or("Nenhum banco aberto.".to_string())?;
        let f64_field = |key: &str| payload.get(key).and_then(|v| v.as_f64()).unwrap_or(0.0);
        let i64_field = |key: &str, default: i64| {
            payload.get(key).and_then(|v| v.as_i64()).unwrap_or(default)
        };
        let str_field = |key: &str| payload.get(key).and_then(|v| v.as_str()).unwrap_or("");
        match channel {
            "db:viewport" => Ok(serde_json::to_value(mgr.viewport(
                str_field("type"),
                f64_field("west"),
                f64_field("east"),
                f64_field("south"),
                f64_field("north"),
                i64_field("limit", 5000),
            )?).map_err(|e| e.to_string())?),
            "db:rows" => {
                let ids: Vec<i64> = payload.get("ids")
                    .and_then(|v| v.as_array())
                    .map(|a| a.iter().filter_map(|v| v.as_i64()).collect())
                    .unwrap_or_default();
                Ok(serde_json::to_value(mgr.rows(str_field("type"), &ids)?).map_err(|e| e.to_string())?)
            }
            "db:row" => Ok(serde_json::to_value(mgr.row(str_field("type"), i64_field("id", -1))?).map_err(|e| e.to_string())?),
            "db:bounds" => Ok(mgr.index_bounds(str_field("type"))?),
            "db:hotspots" => Ok(mgr.hotspots(str_field("type"), i64_field("limit", 1))?),
            "db:ids-in-bounds" => Ok(serde_json::to_value(mgr.ids_in_bounds(
                str_field("type"),
                f64_field("west"),
                f64_field("east"),
                f64_field("south"),
                f64_field("north"),
                i64_field("limit", 200000),
            )?).map_err(|e| e.to_string())?),
            "db:search" => Ok(serde_json::to_value(mgr.search(str_field("type"), str_field("term"), i64_field("limit", 30))?).map_err(|e| e.to_string())?),
            "db:search-fields" => mgr.search_fields(str_field("term"), i64_field("limit", 30)),
            "db:find-by-id" => Ok(serde_json::to_value(mgr.find_by_id(str_field("type"), str_field("id"))?).map_err(|e| e.to_string())?),
            "db:page" => {
                let sort = payload.get("sort").and_then(|v| v.as_str());
                Ok(mgr.page(
                    str_field("type"),
                    i64_field("offset", 0),
                    i64_field("limit", 200),
                    str_field("search"),
                    sort,
                    i64_field("dir", 1),
                )?)
            }
            "db:distinct" => Ok(serde_json::to_value(mgr.distinct(str_field("type"), str_field("field"), i64_field("limit", 200))?).map_err(|e| e.to_string())?),
            "db:links" => Ok(mgr.links_for_pole(str_field("pole"))?),
            "db:regions" => Ok(serde_json::json!({"all": mgr.regions(), "selected": mgr.selected_regions()})),
            "db:set-regions" => {
                let list: Vec<String> = payload.get("regions")
                    .and_then(|v| v.as_array())
                    .map(|a| a.iter().filter_map(|v| v.as_str().map(str::to_string)).collect())
                    .unwrap_or_default();
                mgr.set_regions(list);
                Ok(serde_json::json!(true))
            }
            _ => Err(format!("Canal inválido: {channel}")),
        }
    })();
    match result {
        Ok(result) => serde_json::json!({"ok": true, "result": result}),
        Err(error) => serde_json::json!({"ok": false, "error": error}),
    }
}

// ---- build ----

pub(crate) fn progress_json(event: &ProgressEvent) -> serde_json::Value {
    match event {
        ProgressEvent::Log(message) => serde_json::json!({"type": "log", "message": message}),
        ProgressEvent::Phase { phase, layer, file, file_number, file_count } => serde_json::json!({
            "type": "phase", "phase": phase, "layer": layer, "file": file,
            "fileNumber": file_number, "fileCount": file_count,
        }),
        ProgressEvent::Progress { scan, layer, file, bytes, total_bytes } => serde_json::json!({
            "type": if *scan { "scan-progress" } else { "load-progress" },
            "layer": layer, "file": file, "bytes": bytes, "totalBytes": total_bytes,
        }),
    }
}

#[tauri::command(rename_all = "camelCase")]
pub async fn db_build_start(
    app: tauri::AppHandle,
    state: tauri::State<'_, BuildState>,
    payload: serde_json::Value,
) -> Result<serde_json::Value, String> {
    {
        let mut running = state.running.lock().map_err(|e| format!("lock: {e}"))?;
        if *running {
            return Ok(serde_json::json!({"started": false, "error": "Já existe uma conversão em andamento."}));
        }
        *running = true;
    }
    let get = |key: &str| payload.get(key);
        let source = get("source").and_then(|v| v.as_str()).unwrap_or("").to_string();
        let output = get("output").and_then(|v| v.as_str()).unwrap_or("").to_string();
        if source.is_empty() || output.is_empty() {
            *state.running.lock().map_err(|e| format!("lock: {e}"))? = false;
            return Ok(serde_json::json!({"started": false, "error": "Origem e destino são obrigatórios."}));
        }
        let manifesto_out = get("manifestoOut").and_then(|v| v.as_str()).map(|s| {
            if s.is_empty() { format!("{output}.manifesto.json") } else { s.to_string() }
        }).unwrap_or_else(|| format!("{output}.manifesto.json"));
        let manifesto_base = get("manifestoBase").and_then(|v| v.as_str()).filter(|s| !s.is_empty()).map(PathBuf::from);
        let reject_limit = get("rejectLimit").and_then(|v| v.as_f64()).filter(|v| *v > 0.0).unwrap_or(0.005);

        let cancel = Arc::new(AtomicBool::new(false));
        *state.cancel.lock().map_err(|e| format!("lock: {e}"))? = Some(cancel.clone());
        let app_emit = app.clone();
        let on_progress: neogrid_build::ProgressCallback = Arc::new(move |event| {
            let _ = app_emit.emit("db:build-progress", progress_json(&event));
        });
        let opts = Options {
            source: PathBuf::from(source),
            output: PathBuf::from(&output),
            manifesto_base,
            manifesto_out: Some(PathBuf::from(&manifesto_out)),
            reject_limit,
            cancel: Some(cancel),
            on_progress: Some(on_progress),
        };
        let result = tauri::async_runtime::spawn_blocking(move || build_database(&opts)).await
            .map_err(|e| format!("join: {e}"))?;

        *state.running.lock().map_err(|e| format!("lock: {e}"))? = false;
        *state.cancel.lock().map_err(|e| format!("lock: {e}"))? = None;

        match result {
            Ok(r) => {
                let done = serde_json::json!({
                    "type": "done",
                    "manifest": r.manifest,
                    "output": r.output.to_string_lossy(),
                });
                let _ = app.emit("db:build-progress", &done);
                Ok(serde_json::json!({
                    "started": true, "finished": true,
                    "manifest": done.get("manifest").cloned().unwrap_or(serde_json::Value::Null),
                    "output": r.output.to_string_lossy(),
                }))
            }
            Err(BuildError::Cancelled) => {
                let _ = app.emit("db:build-progress", serde_json::json!({"type": "cancelled"}));
                Ok(serde_json::json!({"started": true, "finished": false, "cancelled": true}))
            }
            Err(BuildError::Failed(error)) => {
                let _ = app.emit("db:build-progress", serde_json::json!({"type": "error", "error": error}));
                Ok(serde_json::json!({"started": true, "finished": false, "error": error}))
            }
        }
}

#[tauri::command(rename_all = "camelCase")]
pub fn db_build_cancel(state: tauri::State<BuildState>) -> serde_json::Value {
    let guard = state.cancel.lock().unwrap();
    let cancelling = guard.is_some();
    if let Some(cancel) = guard.as_ref() {
        cancel.store(true, Ordering::SeqCst);
    }
    serde_json::json!({"cancelling": cancelling})
}

#[tauri::command(rename_all = "camelCase")]
pub fn db_build_busy(state: tauri::State<BuildState>) -> serde_json::Value {
    serde_json::json!({"busy": *state.running.lock().unwrap()})
}

#[tauri::command(rename_all = "camelCase")]
pub fn db_pick_folder() -> serde_json::Value {
    match rfd::FileDialog::new().set_title("Pasta com os CSVs da extração").pick_folder() {
        None => serde_json::json!({"cancelled": true}),
        Some(path) => serde_json::json!({"cancelled": false, "path": path.to_string_lossy()}),
    }
}

#[tauri::command(rename_all = "camelCase")]
pub fn db_pick_output(suggested_name: Option<String>) -> serde_json::Value {
    let safe = sanitize_name(suggested_name.as_deref().unwrap_or("neogrid_base.sqlite"), "neogrid_base.sqlite");
    let mut documents = document_dir();
    documents.push(safe);
    match rfd::FileDialog::new()
        .set_title("Salvar base SQLite")
        .set_file_name(documents.to_string_lossy().as_ref())
        .add_filter("Base NeoGrid", &["sqlite"])
        .add_filter("Todos os arquivos", &["*"])
        .save_file()
    {
        None => serde_json::json!({"cancelled": true}),
        Some(path) => serde_json::json!({"cancelled": false, "path": path.to_string_lossy()}),
    }
}

#[tauri::command(rename_all = "camelCase")]
pub fn db_pick_zip() -> serde_json::Value {
    match rfd::FileDialog::new()
        .set_title("Arquivo .zip com os CSVs da extração")
        .add_filter("Arquivo ZIP", &["zip"])
        .pick_file()
    {
        None => serde_json::json!({"cancelled": true}),
        Some(path) => serde_json::json!({"cancelled": false, "path": path.to_string_lossy()}),
    }
}

// ---- módulo Projeto: leitura em lote e SQL fora da thread principal ----

#[tauri::command(rename_all = "camelCase")]
pub async fn db_area(app: tauri::AppHandle, payload: serde_json::Value) -> serde_json::Value {
    let result = tauri::async_runtime::spawn_blocking(move || -> Result<serde_json::Value, String> {
        let state = app.state::<DbState>();
        let guard = state.0.lock().map_err(|e| format!("lock: {e}"))?;
        let mgr = guard.as_ref().ok_or("Nenhum banco aberto.".to_string())?;
        let num = |key: &str, default: f64| payload.get(key).and_then(|v| v.as_f64()).unwrap_or(default);
        let regions: Option<Vec<String>> = payload.get("regions").and_then(|v| v.as_array()).map(|a| {
            a.iter().filter_map(|v| v.as_str().map(str::to_string)).collect()
        });
        mgr.area(
            payload.get("type").and_then(|v| v.as_str()).unwrap_or(""),
            num("west", -180.0),
            num("east", 180.0),
            num("south", -90.0),
            num("north", 90.0),
            payload.get("limit").and_then(|v| v.as_i64()).unwrap_or(6_000_000),
            regions.as_deref(),
        )
    })
    .await;
    match result {
        Ok(Ok(value)) => serde_json::json!({"ok": true, "result": value}),
        Ok(Err(error)) => serde_json::json!({"ok": false, "error": error}),
        Err(error) => serde_json::json!({"ok": false, "error": error.to_string()}),
    }
}

#[tauri::command(rename_all = "camelCase")]
pub async fn db_sql(app: tauri::AppHandle, query: String, max: Option<usize>) -> serde_json::Value {
    let context = {
        let state = app.state::<DbState>();
        let guard = match state.0.lock() {
            Ok(guard) => guard,
            Err(error) => return serde_json::json!({"ok": false, "error": format!("lock: {error}")}),
        };
        match guard.as_ref() {
            Some(mgr) => mgr.sql_context(),
            None => return serde_json::json!({"ok": false, "error": "Nenhum banco aberto."}),
        }
    };
    let result = tauri::async_runtime::spawn_blocking(move || context.run(&query, max.unwrap_or(5000))).await;
    match result {
        Ok(Ok(value)) => serde_json::json!({"ok": true, "result": value}),
        Ok(Err(error)) => serde_json::json!({"ok": false, "error": error}),
        Err(error) => serde_json::json!({"ok": false, "error": error.to_string()}),
    }
}

