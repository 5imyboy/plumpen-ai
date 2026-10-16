//! Desktop only: the app owns llama-server's lifetime, replacing ./run.sh.
//!
//! The UI still talks plain HTTP to :8080 exactly as in the browser; this module
//! just makes sure something is listening there, and that it goes away on quit.

use std::fs::{self, File};
use std::io::{Read, Write};
use std::net::{SocketAddr, TcpStream};
use std::os::unix::process::CommandExt;
use std::path::PathBuf;
use std::process::{Child, Command};
use std::sync::Mutex;
use std::thread::sleep;
use std::time::{Duration, Instant};

use tauri::path::BaseDirectory;
use tauri::{AppHandle, Manager};

const ADDR: &str = "127.0.0.1:8080";

/// Shell script that runs llama-server and shuts it down cleanly on quit, crash,
/// or any other kind of exit. Explained in watchdog.sh; embedded at compile
/// time, so the built app needs no separate file.
const WATCHDOG: &str = include_str!("watchdog.sh");

/// The server we spawned, if any. `None` when we reused one already running.
#[derive(Default)]
pub struct Server(Mutex<Option<Child>>);

/// Start llama-server unless one is already answering on :8080 (e.g. `./run.sh`
/// during development), in which case leave it alone and never stop it.
pub fn start(app: &AppHandle) -> Result<(), String> {
    if healthy() {
        log::info!("llama-server already running on {ADDR}; reusing it");
        return Ok(());
    }

    let bin =
        find_binary().ok_or("llama-server not found. Install it with `brew install llama.cpp`.")?;
    let preset = app
        .path()
        .resolve("models.ini", BaseDirectory::Resource)
        .map_err(|e| format!("models.ini missing from the bundle: {e}"))?;

    // A packaged app has no terminal, so keep the server's output somewhere findable.
    let log_dir = app.path().app_log_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&log_dir).map_err(|e| e.to_string())?;
    let log_path = log_dir.join("llama-server.log");
    let out = File::create(&log_path).map_err(|e| e.to_string())?;
    let err = out.try_clone().map_err(|e| e.to_string())?;

    // Keep in sync with run.sh.
    let mut child = Command::new("/bin/sh")
        .arg("-c") // -c <script> defines a subscript to run
        .arg(WATCHDOG)
        .arg("plumpen-llama-server") // $0, shown in ps
        .arg(&bin)
        .arg("--models-preset")
        .arg(&preset)
        .args(["--models-max", "1"])
        .args(["--ctx-size", "8192"])
        .args(["--sleep-idle-seconds", "300"])
        .args([
            "--reasoning-budget-message",
            "[CONTEXT USED UP, TIME TO ANSWER]",
        ])
        .stdout(out)
        .stderr(err)
        // Router mode runs each model in its own child process. A fresh process
        // group lets stop() and the watchdog reach those too, not just the router.
        .process_group(0)
        .spawn()
        .map_err(|e| format!("failed to launch {}: {e}", bin.display()))?;
    log::info!(
        "spawned {} (group {}), log at {}",
        bin.display(),
        child.id(),
        log_path.display()
    );

    // The router answers /health before any model loads, so this wait is short.
    let deadline = Instant::now() + Duration::from_secs(10);
    while !healthy() {
        if let Ok(Some(status)) = child.try_wait() {
            return Err(format!(
                "llama-server exited during startup ({status}); see {}",
                log_path.display()
            ));
        }
        if Instant::now() > deadline {
            break; // keep it anyway; the UI's own polling will notice when it comes up
        }
        sleep(Duration::from_millis(100));
    }

    *app.state::<Server>().0.lock().unwrap() = Some(child);
    Ok(())
}

/// Stop the server we spawned, along with any model processes it started.
/// The watchdog does the orderly part; the group SIGKILL is only a backstop.
pub fn stop(app: &AppHandle) {
    let Some(mut child) = app.state::<Server>().0.lock().unwrap().take() else {
        return;
    };
    unsafe { libc::kill(child.id() as i32, libc::SIGTERM) };

    let deadline = Instant::now() + Duration::from_secs(7);
    while Instant::now() < deadline {
        if let Ok(Some(_)) = child.try_wait() {
            break;
        }
        sleep(Duration::from_millis(50));
    }
    unsafe { libc::kill(-(child.id() as i32), libc::SIGKILL) };
    let _ = child.wait();
}

/// Finder-launched apps get a minimal PATH without Homebrew, so check its
/// prefixes before PATH.
fn find_binary() -> Option<PathBuf> {
    let mut dirs: Vec<PathBuf> = vec!["/opt/homebrew/bin".into(), "/usr/local/bin".into()];
    if let Some(path) = std::env::var_os("PATH") {
        dirs.extend(std::env::split_paths(&path));
    }
    dirs.into_iter()
        .map(|d| d.join("llama-server"))
        .find(|p| p.is_file())
}

/// GET /health with nothing but std, so the shell needs no HTTP client crate.
fn healthy() -> bool {
    let addr: SocketAddr = ADDR.parse().unwrap();
    let Ok(mut s) = TcpStream::connect_timeout(&addr, Duration::from_millis(300)) else {
        return false;
    };
    let _ = s.set_read_timeout(Some(Duration::from_millis(1000)));
    if s.write_all(b"GET /health HTTP/1.0\r\nHost: localhost\r\n\r\n")
        .is_err()
    {
        return false;
    }
    let mut buf = [0u8; 16];
    let n = s.read(&mut buf).unwrap_or(0);
    // "HTTP/1.1 200 OK"
    buf[..n].starts_with(b"HTTP/1.") && buf[..n].get(9..12) == Some(&b"200"[..])
}
