//! CLI de inspecao do spike `neogrid-cad`.
//! Uso:
//!   neogrid-cad info <arquivo.dxf|.dwg>
//!   neogrid-cad query <arquivo> <minx> <miny> <maxx> <maxy>
//!   neogrid-cad pick <arquivo> <x> <y> [tol]

use std::process::ExitCode;

use neogrid_cad::CadSnapshot;

fn numero(s: &str, nome: &str) -> Result<f64, String> {
    s.parse::<f64>().map_err(|_| format!("{nome} invalido: {s}"))
}

fn main() -> ExitCode {
    let args: Vec<String> = std::env::args().collect();
    if args.len() < 3 {
        eprintln!("uso: neogrid-cad info <arquivo> | query <arquivo> <minx> <miny> <maxx> <maxy> | pick <arquivo> <x> <y> [tol]");
        return ExitCode::from(2);
    }
    let cmd = args[1].as_str();
    let path = &args[2];
    let snap = match CadSnapshot::read_file(path) {
        Ok(s) => s,
        Err(e) => {
            eprintln!("erro ao ler {path}: {e}");
            return ExitCode::from(1);
        }
    };
    let resultado: Result<serde_json::Value, String> = match cmd {
        "info" => serde_json::to_value(snap.summary()).map_err(|e| e.to_string()),
        "query" => {
            if args.len() < 7 {
                eprintln!("query requer minx miny maxx maxy");
                return ExitCode::from(2);
            }
            let vals: Result<Vec<f64>, String> = args[3..7]
                .iter()
                .enumerate()
                .map(|(i, s)| numero(s, ["minx", "miny", "maxx", "maxy"][i]))
                .collect();
            match vals {
                Ok(v) => {
                    let ids = snap.query_rect(v[0], v[1], v[2], v[3]);
                    Ok(serde_json::json!({
                        "count": ids.len(),
                        "indices": ids,
                        "kinds": ids.iter().take(20).map(|i| snap.entities[*i].kind.clone()).collect::<Vec<_>>(),
                    }))
                }
                Err(e) => Err(e),
            }
        }
        "pick" => {
            if args.len() < 5 {
                eprintln!("pick requer x y [tol]");
                return ExitCode::from(2);
            }
            let x = numero(&args[3], "x").unwrap_or(f64::NAN);
            let y = numero(&args[4], "y").unwrap_or(f64::NAN);
            let tol = if args.len() > 5 { numero(&args[5], "tol").unwrap_or(1.0) } else { 1.0 };
            Ok(serde_json::json!({ "pick": snap.pick_point(x, y, tol) }))
        }
        _ => Err(format!("comando desconhecido: {cmd}")),
    };
    match resultado {
        Ok(v) => {
            println!("{}", serde_json::to_string_pretty(&v).unwrap_or_else(|_| "{}".into()));
            ExitCode::SUCCESS
        }
        Err(e) => {
            eprintln!("{e}");
            ExitCode::from(2)
        }
    }
}
