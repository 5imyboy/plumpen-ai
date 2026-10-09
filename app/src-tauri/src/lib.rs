#[cfg(desktop)]
mod server;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default().setup(|app| {
        if cfg!(debug_assertions) {
            app.handle().plugin(
                tauri_plugin_log::Builder::default()
                    .level(log::LevelFilter::Info)
                    .build(),
            )?;
        }
        #[cfg(desktop)]
        if let Err(e) = server::start(app.handle()) {
            // Not fatal: the UI shows its own "can't reach llama-server" state.
            log::error!("{e}");
        }
        Ok(())
    });

    #[cfg(desktop)]
    let builder = builder.manage(server::Server::default());

    builder
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|_app, _event| {
            #[cfg(desktop)]
            if let tauri::RunEvent::Exit = _event {
                server::stop(_app);
            }
        });
}
