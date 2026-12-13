/** Where the sidebar's collapsed state lives, per machine (docs/plan/10 Layout). */
export const SIDEBAR_KEY = "shell-sidebar";

/**
 * Runs in <head> before first paint (same mechanism as next-themes): marks the Tauri window so CSS swaps
 * the web chrome for the shell's, and restores the collapsed sidebar width without a jump. Not
 * headers()/User-Agent: reading them would make the root layout dynamic (docs/plan/10 Shell detection).
 */
export const SHELL_SCRIPT = `if(window.__TAURI_INTERNALS__){var d=document.documentElement;d.dataset.shell="desktop";try{if(localStorage.getItem("${SIDEBAR_KEY}")==="collapsed")d.dataset.sidebar="collapsed"}catch(e){/* storage blocked: start expanded */}}`;
