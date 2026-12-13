//! docs/plan/10 "Offline / unreachable server": a server that dies mid-session must land on the bootstrap
//! retry page, not WebView2's error page or a Funnel 502 body. The decision is pure so it is unit-tested;
//! `watch` (Windows only) feeds it from WebView2's NavigationCompleted.
use tauri::Url;

/// WebView2 `COREWEBVIEW2_WEB_ERROR_STATUS` SERVER_UNREACHABLE (6) through HOST_NAME_NOT_RESOLVED (13):
/// the connection itself failed. Everything else is not a lost server: OPERATION_CANCELED (14, our own
/// `on_navigation` refusals), `window.stop()`, certificate prompts, and HTTP 4xx error pages (status 0).
const CONNECTION_ERRORS: std::ops::RangeInclusive<i32> = 6..=13;
/// Funnel answers 502 when the app container is down, 503/504 when it is overloaded or timing out.
const GATEWAY_STATUSES: [u16; 3] = [502, 503, 504];

/// `error_status`: WebView2's web error status when the navigation failed, `None` when it succeeded.
/// `http_status`: the main document's HTTP status. Only the app's own origin counts: a failing
/// third-party page is that page's problem, and the bootstrap page itself must not loop.
pub fn is_server_loss(url: &Url, app: &Url, error_status: Option<i32>, http_status: u16) -> bool {
    if url.origin() != app.origin() {
        return false;
    }
    GATEWAY_STATUSES.contains(&http_status)
        || error_status.is_some_and(|status| CONNECTION_ERRORS.contains(&status))
}

#[cfg(windows)]
pub fn watch(window: &tauri::WebviewWindow, app: Url, bootstrap: Url) {
    use webview2_com::{
        take_pwstr, Microsoft::Web::WebView2::Win32::ICoreWebView2NavigationCompletedEventArgs2,
        NavigationCompletedEventHandler,
    };
    use windows::core::{Interface, BOOL, PWSTR};

    let target = window.clone();
    let result = window.with_webview(move |webview| {
        // SAFETY: runs on the main thread, where WebView2 objects live; the handler is only called there too.
        unsafe {
            let Ok(core) = webview.controller().CoreWebView2() else {
                return;
            };
            let handler = NavigationCompletedEventHandler::create(Box::new(move |core, args| {
                let (Some(core), Some(args)) = (core, args) else {
                    return Ok(());
                };
                let mut source = PWSTR::null();
                core.Source(&mut source)?;
                let Ok(url) = Url::parse(&take_pwstr(source)) else {
                    return Ok(());
                };
                let mut success = BOOL::default();
                args.IsSuccess(&mut success)?;
                let mut error = Default::default();
                args.WebErrorStatus(&mut error)?;
                let mut http = 0;
                if let Ok(args2) = args.cast::<ICoreWebView2NavigationCompletedEventArgs2>() {
                    args2.HttpStatusCode(&mut http)?;
                }
                let error_status = (!success.as_bool()).then_some(error.0);
                if is_server_loss(&url, &app, error_status, http as u16) {
                    let mut lost = bootstrap.clone();
                    lost.set_query(Some("lost=1"));
                    let _ = target.navigate(lost);
                }
                Ok(())
            }));
            let mut token = Default::default();
            if let Err(error) = core.add_NavigationCompleted(&handler, &mut token) {
                eprintln!("could not watch for a lost server: {error}");
            }
        }
    });
    if let Err(error) = result {
        eprintln!("could not reach the webview to watch for a lost server: {error}");
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn url(s: &str) -> Url {
        Url::parse(s).unwrap()
    }

    #[test]
    fn only_the_app_origin_counts_as_a_server_loss() {
        let app = url("https://example.ts.net:8443");
        let page = url("https://example.ts.net:8443/list");
        assert!(is_server_loss(&page, &app, Some(12), 0)); // cannot connect
        assert!(is_server_loss(&page, &app, Some(7), 0)); // timeout
        assert!(!is_server_loss(&page, &app, Some(14), 0)); // our own cancelled navigation
        assert!(!is_server_loss(&page, &app, Some(0), 404)); // a full-load 404 page is not a loss
        assert!(is_server_loss(&page, &app, Some(0), 502)); // bodyless gateway error reported as failed
        for gateway in [502, 503, 504] {
            assert!(is_server_loss(&page, &app, None, gateway), "{gateway}");
        }
        for fine in [200, 302, 404, 500] {
            assert!(!is_server_loss(&page, &app, None, fine), "{fine}");
        }
        assert!(!is_server_loss(
            &url("http://tauri.localhost/"),
            &app,
            Some(12),
            0
        ));
        assert!(!is_server_loss(
            &url("https://anilist.co/"),
            &app,
            Some(12),
            0
        ));
    }
}
