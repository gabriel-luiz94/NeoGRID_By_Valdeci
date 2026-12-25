use std::env;
use std::fs;

fn main() {
    let args: Vec<String> = env::args().collect();
    if args.len() < 2 {
        eprintln!("uso: calcula_cli <salvo|rede> <arquivo.json>");
        std::process::exit(2);
    }
    let path = if args.len() >= 3 { args[2].clone() } else { String::new() };
    let text = if path.is_empty() { String::new() } else { fs::read_to_string(&path).unwrap_or_default() };
    let result = match args[1].as_str() {
        "salvo" => neogrid_calculo::recalcular_salvo(&text),
        "rede" => {
            match serde_json::from_str::<serde_json::Value>(&text) {
                Ok(v) => neogrid_calculo::calcular_rede_payload(&v),
                Err(e) => Err(format!("JSON invalido: {}", e)),
            }
        }
        _ => Err("modo desconhecido".to_string()),
    };
    match result {
        Ok(v) => println!("{}", serde_json::to_string(&v).unwrap()),
        Err(e) => { eprintln!("erro: {}", e); std::process::exit(1); }
    }
}
