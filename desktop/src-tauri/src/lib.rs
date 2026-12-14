use tauri::{LogicalSize, Manager};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.set_title("Orbit");
                if let Ok(Some(monitor)) = window.current_monitor() {
                    // Ajusta la ventana al monitor para que quepa también con
                    // escalado de Windows al 125 % o en portátiles pequeños.
                    let scale = monitor.scale_factor();
                    let screen = monitor.size().to_logical::<f64>(scale);
                    let width = (screen.width * 0.9).clamp(880.0, 1320.0);
                    let height = (screen.height * 0.8).clamp(600.0, 840.0);
                    let _ = window.set_size(LogicalSize::new(width, height));
                    let _ = window.center();
                }
            }
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("No se pudo iniciar Orbit");
}
