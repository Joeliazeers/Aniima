// APP_URL comes from the remote capability's first URL ("https://host[:port]/*"), so the origin the
// window loads and the origin allowed to call IPC can never drift apart.
fn main() {
    const CAPABILITY: &str = "capabilities/remote.json";
    println!("cargo:rerun-if-changed={CAPABILITY}");
    let json: serde_json::Value =
        serde_json::from_str(&std::fs::read_to_string(CAPABILITY).expect("read remote.json"))
            .expect("remote.json is valid JSON");
    let pattern = json["remote"]["urls"][0]
        .as_str()
        .expect("remote.json needs remote.urls[0]");
    let app_url = pattern
        .strip_suffix("/*")
        .filter(|origin| origin.starts_with("https://"))
        .expect("remote.urls[0] must look like https://host[:port]/*");
    println!("cargo:rustc-env=APP_URL={app_url}");
    // The updater must fetch from the same origin the window loads and IPC trusts (plan 10: one origin).
    println!("cargo:rerun-if-changed=tauri.conf.json");
    let conf: serde_json::Value = serde_json::from_str(
        &std::fs::read_to_string("tauri.conf.json").expect("read tauri.conf.json"),
    )
    .expect("tauri.conf.json is valid JSON");
    let csp = conf["app"]["security"]["csp"].as_str().unwrap_or_default();
    assert!(
        csp.contains(&format!("connect-src {app_url} ")),
        "the bootstrap CSP connect-src must name the app origin {app_url} (and no wildcard)"
    );
    let endpoint = conf["plugins"]["updater"]["endpoints"][0]
        .as_str()
        .unwrap_or_default();
    assert!(
        endpoint.starts_with(&format!("{app_url}/")),
        "updater endpoint {endpoint:?} must be on the app origin {app_url}"
    );
    tauri_build::build();
}
