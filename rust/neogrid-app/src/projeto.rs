//! Projeto do CadSuite (nanoCAD) recebido pelo NeoGrid.
//!
//! Fica em `%APPDATA%\br.com.neogrid.desktop\projeto-cadsuite.json`, separado da
//! base oficial: a aba CadSuite edita apenas esta copia do projeto. As
//! associacoes ponto -> poste sao preservadas quando o CadSuite reenvia o projeto.

use std::path::PathBuf;
use std::time::{SystemTime, UNIX_EPOCH};

use serde_json::{json, Value};

fn agora() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

fn caminho() -> Option<PathBuf> {
    let appdata = std::env::var_os("APPDATA")?;
    let pasta = PathBuf::from(appdata).join("br.com.neogrid.desktop");
    std::fs::create_dir_all(&pasta).ok()?;
    Some(pasta.join("projeto-cadsuite.json"))
}

fn texto(valor: Option<&Value>) -> String {
    match valor {
        Some(Value::String(s)) => s.trim().to_string(),
        Some(Value::Number(n)) => n.to_string(),
        Some(Value::Bool(b)) => b.to_string(),
        _ => String::new(),
    }
}

fn numero_do(ponto: &Value) -> Option<i64> {
    match ponto.get("numero") {
        Some(Value::Number(n)) => n.as_i64(),
        Some(Value::String(s)) => s.trim().parse::<i64>().ok(),
        _ => None,
    }
}

fn lista(valor: &Value, chave: &str) -> Vec<Value> {
    valor
        .get(chave)
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default()
}

pub fn vazio() -> Value {
    json!({
        "versao": 1,
        "origem": "neogrid",
        "recebidoEm": 0,
        "desenho": Value::Null,
        "aplicativo": Value::Null,
        "postes": [],
        "trechos": [],
    })
}

pub fn carregar() -> Value {
    let Some(arquivo) = caminho() else {
        return vazio();
    };

    match std::fs::read_to_string(&arquivo) {
        Ok(texto) => serde_json::from_str::<Value>(&texto).unwrap_or_else(|_| vazio()),
        Err(_) => vazio(),
    }
}

fn salvar(projeto: &Value) -> Result<(), String> {
    let arquivo = caminho().ok_or_else(|| "APPDATA indisponivel.".to_string())?;
    let texto =
        serde_json::to_string_pretty(projeto).map_err(|e| format!("JSON do projeto: {e}"))?;
    std::fs::write(&arquivo, texto).map_err(|e| format!("Gravar o projeto: {e}"))?;
    Ok(())
}

/// Recebe o retrato enviado pelo CadSuite e preserva as associacoes existentes.
///
/// A associacao e mantida quando o barramento do ponto nao mudou no desenho, ou
/// quando continua igual ao barramento oficial associado. Se o projetista digitou
/// outro barramento no CadSuite, a associacao antiga deixa de valer.
pub fn receber(novo: Value) -> Result<Value, String> {
    if !novo.is_object() {
        return Err("O CadSuite nao enviou um projeto valido.".to_string());
    }

    let atual = carregar();
    let antigos = lista(&atual, "postes");
    let mut postes = lista(&novo, "postes");

    for ponto in postes.iter_mut() {
        let Some(numero) = numero_do(ponto) else {
            continue;
        };
        let Some(antigo) = antigos.iter().find(|p| numero_do(p) == Some(numero)) else {
            continue;
        };
        let Some(associacao) = antigo.get("associacao").filter(|v| v.is_object()) else {
            continue;
        };

        let barramento_novo = texto(ponto.get("barramento"));
        let barramento_antigo = texto(antigo.get("barramento"));
        let barramento_oficial = texto(associacao.get("barramento"));

        let manter = barramento_novo.is_empty()
            || barramento_novo.eq_ignore_ascii_case(&barramento_antigo)
            || barramento_novo.eq_ignore_ascii_case(&barramento_oficial);

        if manter {
            ponto["associacao"] = associacao.clone();
        }
    }

    let projeto = json!({
        "versao": 1,
        "origem": "cadsuite",
        "recebidoEm": agora(),
        "desenho": novo.get("desenho").cloned().unwrap_or(Value::Null),
        "aplicativo": novo.get("aplicativo").cloned().unwrap_or(Value::Null),
        "postes": postes,
        "trechos": novo.get("trechos").cloned().unwrap_or_else(|| json!([])),
    });

    salvar(&projeto)?;
    Ok(projeto)
}

/// Associa um ponto do desenho ao poste do NeoGrid.
pub fn associar(numero: i64, poste: &Value) -> Result<Value, String> {
    let mut projeto = carregar();

    let associacao = json!({
        "id": poste.get("id").cloned().unwrap_or(Value::Null),
        "barramento": poste.get("barramento").cloned().unwrap_or(Value::Null),
        "tipo": poste.get("tipo_pg").cloned().unwrap_or(Value::Null),
        "altura": poste.get("altura").cloned().unwrap_or(Value::Null),
        "esforco": poste.get("esforco").cloned().unwrap_or(Value::Null),
        "regional": poste.get("regional").cloned().unwrap_or(Value::Null),
        "utmx": poste.get("utmx").cloned().unwrap_or(Value::Null),
        "utmy": poste.get("utmy").cloned().unwrap_or(Value::Null),
        "em": agora(),
    });

    let mut achou = false;

    if let Some(pontos) = projeto.get_mut("postes").and_then(Value::as_array_mut) {
        for ponto in pontos.iter_mut() {
            if numero_do(ponto) != Some(numero) {
                continue;
            }

            ponto["associacao"] = associacao.clone();

            // ponto sem barramento: aproveita o oficial da associacao
            let oficial = texto(associacao.get("barramento"));
            if texto(ponto.get("barramento")).is_empty() && !oficial.is_empty() {
                ponto["barramento"] = Value::String(oficial);
            }

            achou = true;
            break;
        }
    }

    if !achou {
        return Err(format!("P{numero} nao esta no projeto recebido."));
    }

    salvar(&projeto)?;
    Ok(projeto)
}

pub fn desassociar(numero: i64) -> Result<Value, String> {
    let mut projeto = carregar();
    let mut achou = false;

    if let Some(pontos) = projeto.get_mut("postes").and_then(Value::as_array_mut) {
        for ponto in pontos.iter_mut() {
            if numero_do(ponto) != Some(numero) {
                continue;
            }

            if let Some(obj) = ponto.as_object_mut() {
                obj.remove("associacao");
            }
            achou = true;
            break;
        }
    }

    if !achou {
        return Err(format!("P{numero} nao esta no projeto recebido."));
    }

    salvar(&projeto)?;
    Ok(projeto)
}

/// Edita os campos do ponto que pertencem ao projeto (nao toca na base oficial).
pub fn editar_ponto(numero: i64, campos: &Value) -> Result<Value, String> {
    let mut projeto = carregar();
    let mut achou = false;

    if let Some(pontos) = projeto.get_mut("postes").and_then(Value::as_array_mut) {
        for ponto in pontos.iter_mut() {
            if numero_do(ponto) != Some(numero) {
                continue;
            }

            for chave in ["barramento", "altura", "esforco", "observacao"] {
                let Some(valor) = campos.get(chave) else {
                    continue;
                };

                let mut texto = texto(Some(valor));
                if chave == "barramento" {
                    texto = texto.to_uppercase();
                }
                ponto[chave] = Value::String(texto);
            }

            achou = true;
            break;
        }
    }

    if !achou {
        return Err(format!("P{numero} nao esta no projeto recebido."));
    }

    salvar(&projeto)?;
    Ok(projeto)
}

pub fn limpar() -> Result<Value, String> {
    let projeto = vazio();
    salvar(&projeto)?;
    Ok(projeto)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ponto(numero: i64, barramento: &str, associado: Option<&str>) -> Value {
        let mut ponto = json!({
            "numero": numero,
            "barramento": barramento,
            "x": 1.0,
            "y": 2.0,
        });
        if let Some(oficial) = associado {
            ponto["associacao"] = json!({ "barramento": oficial, "id": "1" });
        }
        ponto
    }

    #[test]
    fn associacao_permanece_quando_o_ponto_nao_mudou() {
        let antigo = ponto(1, "H1", Some("H1"));
        let novo = ponto(1, "H1", None);
        assert!(novo.get("associacao").is_none());

        // mesma regra usada em `receber`, sem tocar no disco
        let barramento_novo = texto(novo.get("barramento"));
        let barramento_antigo = texto(antigo.get("barramento"));
        let barramento_oficial = texto(antigo["associacao"].get("barramento"));
        let manter = barramento_novo.is_empty()
            || barramento_novo.eq_ignore_ascii_case(&barramento_antigo)
            || barramento_novo.eq_ignore_ascii_case(&barramento_oficial);
        assert!(manter);
    }

    #[test]
    fn associacao_cai_quando_o_barramento_muda() {
        let antigo = ponto(1, "H1", Some("H1"));
        let novo = ponto(1, "H9", None);

        let barramento_novo = texto(novo.get("barramento"));
        let barramento_antigo = texto(antigo.get("barramento"));
        let barramento_oficial = texto(antigo["associacao"].get("barramento"));
        let manter = barramento_novo.is_empty()
            || barramento_novo.eq_ignore_ascii_case(&barramento_antigo)
            || barramento_novo.eq_ignore_ascii_case(&barramento_oficial);
        assert!(!manter);
    }
}
