mod server_loss;

use tauri::{webview::NewWindowResponse, Manager, Url, WebviewWindowBuilder};

/// Prod origin, taken by build.rs from capabilities/remote.json so the shell has one source for it.
const APP_URL: &str = env!("APP_URL");

/// docs/plan/10 "Navigation policy": the app origin, MAL (OAuth link flow) and the local bootstrap page
/// stay in the window; everything else goes to the default browser.
fn stays_in_window(url: &Url, app: &Url) -> bool {
    url.origin() == app.origin()
        || (url.scheme() == "https" && url.host_str() == Some("myanimelist.net"))
        || url.scheme() == "tauri"
        || url.host_str() == Some("tauri.localhost")
}

/// Hands a link to the OS. Only web and mail links: other schemes (ms-*, file:, custom handlers) are dropped.
fn open_external(url: &Url) {
    if matches!(url.scheme(), "http" | "https" | "mailto") {
        if let Err(error) = tauri_plugin_opener::open_url(url.as_str(), None::<&str>) {
            eprintln!("could not open {url} in the default browser: {error}");
        }
    }
}

/// Looks for a signed update on the app origin (latest.json), downloads it in the background, then asks before
/// installing and restarting. "Later" drops the download; the next launch offers it again.
/// A failure (server down, no release published) only goes to the log: the shell works without updates.
fn update_in_background(app: tauri::AppHandle) {
    use tauri_plugin_dialog::{DialogExt, MessageDialogButtons};
    use tauri_plugin_updater::UpdaterExt;
    tauri::async_runtime::spawn(async move {
        let result: Result<_, tauri_plugin_updater::Error> = async {
            let Some(update) = app.updater()?.check().await? else {
                return Ok(None);
            };
            let bytes = update.download(|_, _| {}, || {}).await?;
            Ok(Some((update, bytes)))
        }
        .await;
        let (update, bytes) = match result {
            Ok(Some(ready)) => ready,
            Ok(None) => return,
            Err(error) => return eprintln!("update check failed: {error}"),
        };
        let handle = app.clone();
        app.dialog()
            .message(format!("aniima {} is ready. Install it and restart now?", update.version))
            .title("Update ready")
            .buttons(MessageDialogButtons::OkCancelCustom("Restart now".into(), "Later".into()))
            .show(move |install| {
                if !install {
                    return;
                }
                match update.install(bytes) {
                    Ok(()) => handle.restart(),
                    Err(error) => eprintln!("update install failed: {error}"),
                }
            });
    });
}

pub fn run() {
    tauri::Builder::default()
        // Must be registered first: a second launch focuses the running window instead.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            // `cargo tauri dev` loads devUrl directly, so that is the app origin there.
            let app_origin = match &app.config().build.dev_url {
                Some(dev_url) if cfg!(dev) => dev_url.clone(),
                _ => Url::parse(APP_URL)?,
            };
            let window_config = app
                .config()
                .app
                .windows
                .first()
                .ok_or("tauri.conf.json defines no window")?
                .clone();
            let watched_origin = app_origin.clone();
            let window = WebviewWindowBuilder::from_config(app.handle(), &window_config)?
                // Read by bootstrap/index.html; the value is the public prod URL.
                .initialization_script(format!("window.__APP_URL__ = {APP_URL:?};"))
                .on_navigation(move |url| {
                    let stay = stays_in_window(url, &app_origin);
                    if !stay {
                        open_external(url);
                    }
                    stay
                })
                // target=_blank and window.open never get an in-app window.
                .on_new_window(|url, _features| {
                    open_external(&url);
                    NewWindowResponse::Deny
                })
                .build()?;
            // The window starts on the bootstrap page: that is where a lost server sends it back.
            #[cfg(windows)]
            server_loss::watch(&window, watched_origin, window.url()?);
            #[cfg(not(windows))]
            let _ = (window, watched_origin); // shortcut: WebView2 only; WebKit has no equivalent hook wired yet.
                                              // `cargo tauri dev` runs against localhost: no update check there.
            if !cfg!(dev) {
                update_in_background(app.handle().clone());
            }
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running the aniima shell");
}

#[cfg(test)]
mod tests {
    use super::*;

    fn url(s: &str) -> Url {
        Url::parse(s).unwrap()
    }

    #[test]
    fn navigation_policy() {
        let app = url("https://example.ts.net:8443");
        for inside in [
            "https://example.ts.net:8443/list?x=1",
            "https://myanimelist.net/v1/oauth2/authorize",
            "tauri://localhost/index.html",
            "http://tauri.localhost/",
        ] {
            assert!(stays_in_window(&url(inside), &app), "{inside}");
        }
        for outside in [
            "https://example.ts.net/",     // other port = other origin
            "http://example.ts.net:8443/", // other scheme
            "http://myanimelist.net/",     // MAL only over https
            "https://evil.myanimelist.net.example/",
            "https://www.youtube.com/watch?v=x",
            "https://anilist.co/anime/1",
        ] {
            assert!(!stays_in_window(&url(outside), &app), "{outside}");
        }
    }
}
