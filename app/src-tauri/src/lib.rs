#[cfg(feature = "engine")]
mod engine;
#[cfg(desktop)]
mod server;

// Phones have no llama-server to fall back on; an engine-less mobile build
// would install fine and then fail on the first message.
#[cfg(all(mobile, not(feature = "engine")))]
compile_error!("mobile builds need the on-device engine: pass `--features engine`");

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
        #[cfg(feature = "engine")]
        {
            use tauri::Manager;
            let dir = app.path().app_data_dir()?.join("models");
            std::fs::create_dir_all(&dir)?;
            log::info!("on-device models directory: {}", dir.display());
            let engine = std::sync::Arc::new(engine::Engine::new(dir));
            std::sync::Arc::clone(&engine).spawn_idle_unload();
            app.manage(engine);
        }
        #[cfg(desktop)]
        if let Err(e) = server::start(app.handle()) {
            // Not fatal: the UI shows its own "can't reach llama-server" state.
            log::error!("{e}");
        }
        Ok(())
    });

    #[cfg(feature = "engine")]
    let builder = builder.invoke_handler(tauri::generate_handler![
        engine::list_models,
        engine::chat,
        engine::cancel,
        engine::models::model_catalog,
        engine::models::download_model,
        engine::models::cancel_download,
        engine::models::delete_model,
    ]);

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
