//! Shell Tauri do NeoGrid: janela + commands finos sobre `neogrid-query` e
//! `neogrid-build`, com a mesma superficie do `preload.js` do Electron.
//!
//! - `--smoke <banco>`: exercita o core SEM abrir janela.
//! - `--window-smoke <marker>`: abre a janela, grava o marker e sai sozinho.

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod api;
mod commands;
mod projeto;
mod serve;
mod updater;

use std::path::PathBuf;
use std::sync::{Arc, Mutex};

use commands::pack::PackState;
use commands::workspace::WsState;
use commands::{BuildState, DbState};

fn smoke(db: &str) -> Result<(), String> {
    let mgr = neogrid_query::Manager::open(&PathBuf::from(db))?;
    let info = mgr.info();
    let rows = info.get("rows").and_then(|v| v.as_u64()).unwrap_or(0);
    let viewport = mgr.viewport("poste", -35.0, -34.8, -8.2, -8.0, 10)?;
    println!("SMOKE rows={rows} viewport={}", viewport.len());
    println!("SMOKE build-lib={}", std::mem::size_of::<neogrid_build::Options>());
    Ok(())
}

fn main() {
    // Frontend servido em localhost:<porta efÃªmera> (mesma origem em dev e
    // produÃ§Ã£o; sem porta fixa, sem conflito com outras ferramentas). No dev,
    // com `NEOGRID_SRC_DIR`, serve do disco (edits aparecem no reload).
    let db: Arc<Mutex<Option<neogrid_query::Manager>>> = Arc::new(Mutex::new(None));
    let port = serve::spawn_server(db.clone()).expect("servidor do frontend");
    if std::env::var("NEOGRID_VERBOSE").is_ok() {
        eprintln!("[neogrid] frontend em http://localhost:{port}");
    }
    let args: Vec<String> = std::env::args().collect();
    if args.len() >= 3 && args[1] == "--smoke" {        match smoke(&args[2]) {
            Ok(()) => return,
            Err(e) => {
                eprintln!("SMOKE falhou: {e}");
                std::process::exit(1);
            }
        }
    }
    let window_smoke = args.len() >= 3 && args[1] == "--window-smoke";
    let marker = if window_smoke { args[2].clone() } else { String::new() };
    let mut builder = tauri::Builder::default();
    builder = builder
        .manage(DbState(db.clone()))
        .manage(BuildState::default())
        .manage(WsState::default())
        .manage(PackState::default())
        // Segunda instÃ¢ncia apenas foca a janela existente (como o
        // `requestSingleInstanceLock` do Electron).
        .plugin(tauri_plugin_single_instance::init(|app, _argv, _cwd| {
            use tauri::Manager as _;
            if let Some(win) = app.get_webview_window("main") {
                let _ = win.unminimize();
                let _ = win.set_focus();
            }
        }))
        // Restaura posiÃ§Ã£o/tamanho da janela entre execuÃ§Ãµes
        // (equivalente ao `window-state.json` do Electron).
        .plugin(tauri_plugin_window_state::Builder::default().build());
    builder = builder.invoke_handler(tauri::generate_handler![
        commands::db::db_open,
        commands::db::db_open_dialog,
        commands::db::db_info,
        commands::db::db_close,
        commands::db::db_query,
        commands::db::db_pick_folder,
        commands::db::db_pick_output,
        commands::db::db_build_start,
        commands::db::db_build_cancel,
        commands::db::db_build_busy,
        commands::projects::project_status,
        commands::projects::project_write_autosave,
        commands::projects::project_read_autosave,
        commands::projects::project_clear_autosave,
        commands::projects::project_save_as,
        commands::projects::project_open_file,
        commands::files::file_save,
        commands::files::file_reveal,
        commands::files::app_open_external,
        commands::files::app_info,
        commands::auth::auth_request,
        commands::files::update_check,
        commands::files::update_install,
        commands::files::window_overlay_theme,
        commands::net::net_fetch_text,
        commands::db::db_area,
        commands::db::db_sql,
        commands::db::db_pick_zip,
        commands::workspace::ws_get,
        commands::workspace::ws_put,
        commands::workspace::ws_delete_prefix,
        commands::workspace::ws_stats,
        commands::pack::pack_pick,
        commands::pack::pack_write,
        commands::pack::ruas_pack_status,
        commands::pack::ruas_pack_tile,
        commands::pack::ruas_pack_import,
        commands::pack::ruas_pack_export,
        commands::pack::ruas_pack_download,
        commands::pack::ruas_pack_cancel,
        commands::eproject::eproject_open_file,
        commands::eproject::eproject_save_text,
        commands::eproject::eproject_read_path,
        commands::eproject::eproject_convert_dwg,
        commands::eproject::eproject_export_dwg,
        commands::eproject::eproject_cad_probe,
        commands::eproject::eproject_verificar_export,
        commands::eproject::eproject_http_post,
        commands::eproject::eproject_http_get,
        commands::eproject::eproject_http_post_raw,
        commands::eproject::eproject_mcp_stdio,
        commands::eproject::eproject_calcular,
        commands::eproject::eproject_blocks_load,
        commands::eproject::eproject_blocks_save,
        commands::eproject::eproject_autosave_write,
        commands::eproject::eproject_autosave_read,
        commands::eproject::eproject_autosave_clear,
    ]);
    // Janela criada em cÃ³digo (URL explÃ­cita no servidor embutido), em vez
    // de `tauri.conf.json > app > windows`: a URL inicial seria `file://`
    // quando o embed do Tauri nÃ£o se aplica â€” aqui o destino Ã© determinÃ­stico.
    builder = builder.setup(move |app| {
        // Primeira execuÃ§Ã£o apÃ³s o corte: traz o snapshot do app Electron.
        commands::projects::migrate_legacy_projects(app.handle());
        tauri::WebviewWindowBuilder::new(
            app,
            "main",
            tauri::WebviewUrl::External(
                format!("http://localhost:{port}/")
                    .parse()
                    .expect("URL do frontend vÃ¡lida"),
            ),
        )
        .title("NeoGrid")
        .inner_size(1560.0, 960.0)
        .min_inner_size(1180.0, 720.0)
        .build()?;
        let handle = app.handle().clone();
        if window_smoke {
            std::thread::spawn(move || {
                std::thread::sleep(std::time::Duration::from_secs(8));
                let _ = std::fs::write(&marker, "window-alive");
                handle.exit(0);
            });
        }
        Ok(())
    });
    builder
        .run(tauri::generate_context!("tauri.conf.json"))
        .expect("tauri run");
}
