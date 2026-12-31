use neogrid_calculo::{calcular_rede_payload, recalcular_salvo};
use serde_json::Value;

fn iguais(a: &Value, b: &Value) -> bool {
    match (a, b) {
        (Value::Number(x), Value::Number(y)) => {
            match (x.as_f64(), y.as_f64()) {
                (Some(fx), Some(fy)) => (fx - fy).abs() < 1e-6,
                _ => x == y,
            }
        }
        (Value::Array(xa), Value::Array(xb)) => xa.len() == xb.len() && xa.iter().zip(xb.iter()).all(|(x, y)| iguais(x, y)),
        (Value::Object(xo), Value::Object(xb)) => {
            xo.len() == xb.len() && xo.iter().all(|(k, v)| xb.get(k).map(|w| iguais(v, w)).unwrap_or(false))
        }
        _ => a == b,
    }
}

#[test]
fn paridade_json_salvo_cadstyle() {
    let raw = include_str!("fixtures/salvo_trecho.json");
    let esperado: Value = serde_json::from_str(raw).unwrap();
    let obtido = recalcular_salvo(raw).expect("recalcular salvo");
    let posts = obtido["postes"].as_array().unwrap();
    for pe in esperado["postes"].as_array().unwrap() {
        let id = pe["id"].as_str().unwrap();
        let po = posts.iter().find(|p| p["id"].as_str() == Some(id)).unwrap_or_else(|| panic!("poste {} ausente", id));
        assert_eq!(pe["resultadoTipo"], po["resultadoTipo"], "resultadoTipo {}", id);
        match (pe.get("resultadoNorma"), po.get("resultadoNorma")) {
            (Some(re), Some(ro)) => {
                let reo = re.as_object().unwrap();
                let roo = ro.as_object().unwrap();
                for (k, v) in reo {
                    assert_eq!(roo.contains_key(k), true, "poste {} faltou chave {}", id, k);
                    assert!(iguais(v, &roo[k]), "poste {} chave {} esperado={} obtido={}", id, k, v, roo[k]);
                }
                assert_eq!(reo.len(), roo.len(), "poste {} chaves extras", id);
            }
            (None, None) => {}
            _ => panic!("poste {} resultadoNorma divergente", id),
        }
    }
}

#[test]
fn rede_sintetica_tramo_vr5_norma() {
    let payload: Value = serde_json::json!({
        "area": "rural",
        "postes": [
            {"id":"P1","numero":1,"x":0.0,"y":0.0,"rotacao":0.0,"altura":12.0,"esforco":"400","tipo":"DT","operacao":"Manter"},
            {"id":"P2","numero":2,"x":0.0,"y":50.0,"rotacao":0.0,"altura":12.0,"esforco":"600","tipo":"DT","operacao":"Manter"},
            {"id":"P3","numero":3,"x":0.0,"y":100.0,"rotacao":0.0,"altura":12.0,"esforco":"400","tipo":"DT","operacao":"Instalar"}
        ],
        "trechos": [
            {"rede":"MT","origem":1,"destino":2,"operacao":"Existente","descricao":"3xS04-13,8kV","metragem":50},
            {"rede":"MT","origem":2,"destino":3,"operacao":"Instalando","descricao":"3xS04-13,8kV","metragem":50}
        ]
    });
    let out = calcular_rede_payload(&payload).unwrap();
    assert_eq!(out["resumo"]["postes"], 3);
    assert_eq!(out["resumo"]["arestasMt"], 2);
    assert_eq!(out["resumo"]["tramos"], 1);
    let tramo = &out["tramos"][0];
    assert_eq!(tramo["vaos"], serde_json::json!([50.0, 50.0]));
    assert!((tramo["vr5"].as_f64().unwrap() - 50.0).abs() < 1e-9);
    let postes = out["postes"].as_array().unwrap();
    let p1 = postes.iter().find(|p| p["id"] == "P1").unwrap();
    let p2 = postes.iter().find(|p| p["id"] == "P2").unwrap();
    let p3 = postes.iter().find(|p| p["id"] == "P3").unwrap();
    assert_eq!(p1["papel"], "Fim");
    assert_eq!(p2["papel"], "Passagem");
    assert_eq!(p3["papel"], "Fim");
    assert_eq!(p1["resultadoNorma"]["ok"], true);
    assert_eq!(p1["resultadoNorma"]["fonte"], "DIS-PTC-083");
    assert_eq!(p1["resultadoNorma"]["estrutura"], "N3");
    assert_eq!(p2["calculado"], false);
    assert_eq!(p3["calculado"], true);
    // Diagrama vetorial: forcas dos cabos e campos de rotacao/aproveitamento.
    for p in [p1, p3] {
        let forcas = p["forcas"].as_array().expect("poste calculado deve ter lista forcas");
        assert!(!forcas.is_empty(), "poste {} deve ter forcas dos cabos", p["id"]);
        for f in forcas {
            assert!(f["nome"].is_string() && f["descricao"].is_string());
            assert!(f["angulo"].is_number() && f["forca"].is_number());
            assert!(f["forca"].as_f64().unwrap() > 0.0);
        }
        assert!(p.get("podeRotacionar").is_some());
        assert!(p.get("anguloSugerido").is_some());
        assert!(p.get("recDt").is_some());
        assert!(p.get("alturaUtil").is_some());
    }
}

#[test]
fn calculo_por_poste_vao_regulador_manual() {
    let mut payload: Value = serde_json::json!({
        "area": "urbana",
        "postes": [
            {"id":"P1","numero":1,"x":0.0,"y":0.0,"rotacao":0.0,"altura":12.0,"esforco":"600","tipo":"DT","operacao":"Manter"},
            {"id":"P2","numero":2,"x":0.0,"y":30.0,"rotacao":0.0,"altura":12.0,"esforco":"600","tipo":"DT","operacao":"Manter"},
            {"id":"P3","numero":3,"x":0.0,"y":90.0,"rotacao":0.0,"altura":12.0,"esforco":"600","tipo":"DT","operacao":"Manter"}
        ],
        "trechos": [
            {"rede":"MT","origem":1,"destino":2,"operacao":"Existente","descricao":"3xS04-13,8kV","metragem":30},
            {"rede":"MT","origem":2,"destino":3,"operacao":"Existente","descricao":"3xS04-13,8kV","metragem":60}
        ]
    });
    // Rede completa: um tramo P1-P2-P3 com vaos [30, 60].
    let auto = calcular_rede_payload(&payload).unwrap();
    assert_eq!(auto["resumo"]["postes"], 3);
    assert_eq!(auto["tramos"][0]["vaos"], serde_json::json!([30.0, 60.0]));
    assert!((auto["tramos"][0]["vr5"].as_f64().unwrap() - 50.0).abs() < 1e-9);

    // Vao regulador por poste: alvo P1 + P2 forma so o trecho P1-P2 (30 m).
    payload["porPoste"] = serde_json::json!({"alvo":"P1","postes":["P2"]});
    let so = calcular_rede_payload(&payload).unwrap();
    assert_eq!(so["resumo"]["postes"], 1);
    assert_eq!(so["resumo"]["tramos"], 1);
    assert_eq!(so["resumo"]["calculados"], 1);
    assert_eq!(so["postes"][0]["id"], "P1");
    assert_eq!(so["postes"][0]["calculado"], true);
    assert_eq!(so["postes"][0]["vr5s"], serde_json::json!([30.0]));
    assert_eq!(so["postes"][0]["dirs"][0]["vao"], 30.0);
    assert_eq!(so["tramos"][0]["vaos"], serde_json::json!([30.0]));
    assert_eq!(so["tramos"][0]["vr5"], 30.0);
    assert_eq!(so["tramos"][0]["tipo"], "PorPoste");
    assert_eq!(so["tramos"][0]["postes"], serde_json::json!(["P1", "P2"]));

    // Alvo P1 + P2 + P3 forma o caminho completo (vaos [30, 60], VR5 50).
    payload["porPoste"] = serde_json::json!({"alvo":"P1","postes":["P2","P3"]});
    let completo = calcular_rede_payload(&payload).unwrap();
    assert_eq!(completo["resumo"]["postes"], 1);
    assert_eq!(completo["tramos"][0]["vaos"], serde_json::json!([30.0, 60.0]));
    assert_eq!(completo["tramos"][0]["vr5"], 50.0);
    assert_eq!(completo["tramos"][0]["postes"], serde_json::json!(["P1", "P2", "P3"]));

    // Sem outro poste do vao regulador -> erro tratado.
    payload["porPoste"] = serde_json::json!({"alvo":"P1","postes":[]});
    let erro = calcular_rede_payload(&payload).unwrap();
    assert_eq!(erro["ok"], false);
    assert!(erro["error"].as_str().unwrap_or("").contains("vao regulador"));
}

#[test]
fn calculo_por_poste_amarracoes_mt_e_bt() {
    let mut payload: Value = serde_json::json!({
        "area": "urbana",
        "postes": [
            {"id":"P1","numero":1,"x":0.0,"y":0.0,"rotacao":0.0,"altura":12.0,"esforco":"600","tipo":"DT","operacao":"Manter"},
            {"id":"P2","numero":2,"x":0.0,"y":30.0,"rotacao":0.0,"altura":12.0,"esforco":"600","tipo":"DT","operacao":"Manter"},
            {"id":"P3","numero":3,"x":0.0,"y":90.0,"rotacao":0.0,"altura":12.0,"esforco":"600","tipo":"DT","operacao":"Manter"},
            {"id":"P4","numero":4,"x":20.0,"y":30.0,"rotacao":0.0,"altura":12.0,"esforco":"600","tipo":"DT","operacao":"Manter"},
            {"id":"P5","numero":5,"x":80.0,"y":30.0,"rotacao":0.0,"altura":12.0,"esforco":"600","tipo":"DT","operacao":"Manter"}
        ],
        "trechos": [
            {"rede":"MT","origem":1,"destino":2,"operacao":"Existente","descricao":"3xS04-13,8kV","metragem":30},
            {"rede":"MT","origem":2,"destino":3,"operacao":"Existente","descricao":"3xS04-13,8kV","metragem":60},
            {"rede":"BT","origem":2,"destino":4,"operacao":"Existente","descricao":"RAMA25","metragem":20},
            {"rede":"BT","origem":4,"destino":5,"operacao":"Existente","descricao":"RAMA25","metragem":60}
        ]
    });
    payload["porPoste"] = serde_json::json!({
        "alvo": "P2",
        "amarracoesMt": ["P1", "P3"],
        "amarracoesBt": ["P5"]
    });
    let r = calcular_rede_payload(&payload).unwrap();
    assert_eq!(r["ok"], true, "erro: {}", r["error"]);
    assert_eq!(r["postes"].as_array().unwrap().len(), 1);
    let p2 = &r["postes"][0];
    assert_eq!(p2["id"], "P2");

    let tramos = r["tramos"].as_array().unwrap();
    let mt = tramos.iter().find(|t| t["rede"] == "MT").expect("tramo MT");
    let bt = tramos.iter().find(|t| t["rede"] == "BT").expect("tramo BT");
    assert_eq!(mt["tipo"], "PorPoste");
    assert_eq!(bt["tipo"], "PorPoste");
    assert_eq!(mt["vaos"], serde_json::json!([30.0, 60.0]));
    assert_eq!(bt["vaos"], serde_json::json!([20.0, 60.0]));
    assert!((mt["vr5"].as_f64().unwrap() - 50.0).abs() < 1e-9);
    assert!((bt["vr5"].as_f64().unwrap() - 55.0).abs() < 1e-9);

    let vr5s: Vec<f64> = p2["vr5s"].as_array().unwrap().iter().filter_map(|v| v.as_f64()).collect();
    assert!(vr5s.iter().any(|v| (*v - 50.0).abs() < 1e-9), "VR5 MT no poste alvo");
    assert!(vr5s.iter().any(|v| (*v - 55.0).abs() < 1e-9), "VR5 BT no poste alvo");

    let dirs = p2["dirs"].as_array().unwrap();
    let dir_mt = dirs.iter().find(|d| d["vizinho"] == "P3").expect("direcao MT P2-P3");
    assert_eq!(dir_mt["vao"], 50.0);
    let dir_bt = dirs.iter().find(|d| d["vizinho"] == "P4").expect("direcao BT P2-P4");
    assert_eq!(dir_bt["vao"], 20.0, "o vao base da direcao BT permanece");
    let cabo_bt = &dir_bt["cabos"][0];
    assert_eq!(cabo_bt["nivel"], "bt");
    assert_eq!(cabo_bt["vao"], 55.0, "o cabo BT usa o VR5 do vao regulador BT");
}

#[test]
fn rural_e_carta_antiga_consulta() {
    let r = neogrid_calculo::rural::consultar("4 CAA Swan", "N3", 0.0, 100.0, true);
    assert!(r.ok);
    assert_eq!(r.vao_max, 140.0);
    let c = neogrid_calculo::carta::consultar("4 CAA", Some("N1 e N2"), "2,40 m", 0.0, 80.0, Some("15"));
    assert!(c.ok, "carta: {:?}", c.aviso);
    assert_eq!(c.carta, "1");
}
