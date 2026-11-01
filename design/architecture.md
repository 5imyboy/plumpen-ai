# Plumpen architecture

A map of the project's parts and how they connect. For the reasoning behind them
and the details that are easy to trip over, see [CLAUDE.md](../CLAUDE.md). For where
the project is going, see [design-plan.md](../design-plan.md).

Last checked against the code: 2026-10-30.

## The big picture

```mermaid
flowchart TB
    subgraph device["User's device"]
        subgraph app["Plumpen app, built by Tauri (app/src-tauri)"]
            ui["<b>Frontend UI</b><br/>app/src<br/>screens, buttons, chat display"]
            engine["<b>On-device engine</b><br/>src-tauri/src/engine<br/>runs llama.cpp inside the app"]
            server["<b>Server launcher</b><br/>src-tauri/src/server<br/>starts and stops llama-server"]
        end

        llama["<b>llama-server</b><br/>Homebrew program, not in this repo<br/>localhost:8080"]
        chats[("Saved chats<br/>localStorage")]
        files[("Downloaded models<br/>.gguf files")]
    end

    subgraph cloudflare["Cloudflare"]
        web["<b>Website</b><br/>web/<br/>plumpen.app"]
        worker["<b>Report Worker</b><br/>worker/<br/>reports.plumpen.app"]
        d1[("<b>D1 database</b><br/>reports table")]
    end

    hf["Hugging Face<br/>hosts model files"]
    play["Google Play"]

    ui -->|"Android or engine test mode:<br/>Tauri commands"| engine
    ui -->|"Desktop or browser:<br/>HTTP"| llama
    ui -->|"saves and loads"| chats
    ui -.->|"only when the user sends a report:<br/>HTTPS POST"| worker
    server -->|"starts and stops"| llama
    engine -->|"loads"| files
    engine -->|"downloads, when the user asks"| hf
    llama -->|"downloads, as named in models.ini"| hf
    worker -.->|"saves report"| d1
    web -->|"download link"| play
    play -->|"installs Android app"| app

    classDef current fill:#dcfce7,stroke:#15803d,color:#14532d
    classDef retiring fill:#ffedd5,stroke:#c2410c,color:#7c2d12
    classDef notLive fill:#e5e7eb,stroke:#6b7280,color:#374151,stroke-dasharray:5 5
    classDef outside fill:#dbeafe,stroke:#1d4ed8,color:#1e3a8a

    class ui,engine,chats,files,web current
    class server,llama retiring
    class worker,d1 notLive
    class hf,play outside
```

| Colour | Meaning |
| --- | --- |
| Green | In use, and staying |
| Orange | In use, but planned for removal |
| Grey with dashed border | Written, but not set up on Cloudflare yet |
| Blue | Another company's service |

A dashed arrow is a connection that can't work until the Worker is set up.

## The parts

| Part | Folder | What it does | Status |
| --- | --- | --- | --- |
| Frontend UI | `app/src` | Everything the user sees. Also holds the code that talks to the model, saves chats and sends reports. | Live |
| Tauri app | `app/src-tauri` | Wraps the UI into a real app and builds it. `lib.rs` is the starting point and decides which Rust parts are included. | Live |
| On-device engine | `app/src-tauri/src/engine` | Runs llama.cpp inside the app, and downloads and deletes models. Used on Android. | Live, becoming the main backend |
| Server launcher | `app/src-tauri/src/server` | Desktop only. Starts `llama-server` when the app opens and stops it on quit. It does not answer chats itself. | To be removed |
| llama-server | Not in this repo | The separate Homebrew program that answers chats on desktop and in the browser. | To be removed |
| Website | `web/` | The home page, with the Google Play link, and the privacy policy. Shares no code with the app. `www.plumpen.app` redirects to `plumpen.app`. | Live |
| Report Worker | `worker/` | Small online program that checks each report and saves it to the database. Limited to 10 reports a minute per Cloudflare location. | Not set up |
| D1 database | `worker/schema.sql` | Cloudflare's database. One `reports` table, with no user id or IP address. | Not set up |

## Which backend runs when

A backend is the part that actually produces the model's replies. The choice is
made when the app is built, in `app/src/lib/inference.ts`.

| How you run it | Command | Backend | Where its models come from |
| --- | --- | --- | --- |
| Browser | `./run.sh`, then `cd app && npm run dev` | llama-server | `models.ini` |
| Desktop app | `cd app && npm run tauri:dev` or `tauri:build` | llama-server, started by the server launcher | `models.ini` |
| Desktop, testing the engine | `cd app && npm run tauri:dev:engine` | On-device engine | Models screen |
| Android | `cd app && npm run tauri:android` | On-device engine | Models screen |
| iOS | No project yet (`gen/` only has `android`) | On-device engine, once built | Models screen |

In desktop engine test mode, the server launcher still starts `llama-server`,
even though nothing uses it. `lib.rs` starts it on every desktop build.

## Inside the app

This shows the route a chat message or report takes through the code.

```mermaid
flowchart TB
    subgraph frontend["Frontend (app/src)"]
        app["App.tsx<br/>the main screen"]

        subgraph components["components/"]
            screens["Sidebar, Composer,<br/>MessageList, Message, Markdown"]
            manager["ModelManager<br/>the Models screen"]
            reportForm["ReportForm<br/>the Report link's form"]
        end

        subgraph hooks["hooks/"]
            useChat["useChat<br/>chats, sending, stopping"]
            useModelStore["useModelStore<br/>downloads, deletes"]
        end

        subgraph lib["lib/"]
            inference["<b>inference.ts</b><br/>picks the backend;<br/>the UI's only way to reach one"]
            llmEngine["llmEngine.ts<br/>calls Tauri commands"]
            http["http.ts<br/>all network calls"]
            sse["sse.ts<br/>reads streamed replies"]
            storage["storage.ts<br/>saves chats"]
            report["report.ts<br/>builds the report"]
        end
    end

    subgraph rust["Rust (app/src-tauri/src)"]
        entry["lib.rs<br/>app startup"]

        subgraph engineDir["engine/ (only with --features engine)"]
            mod["mod.rs<br/>loads the model, generates replies"]
            models["models.rs<br/>model list, downloads"]
            helpers["prompt.rs, think.rs, utf8.rs<br/>formats prompts, cleans up output"]
        end

        subgraph serverDir["server/ (desktop only)"]
            launcher["mod.rs + watchdog.sh<br/>runs llama-server, cleans up after it"]
        end
    end

    llama["llama-server"]
    worker["Report Worker"]

    app --> screens
    app --> manager
    app --> useChat
    app --> useModelStore
    screens --> reportForm
    reportForm --> report
    reportForm --> inference
    useChat --> inference
    useChat --> storage
    useModelStore --> inference

    inference -->|"Android, iOS, engine test mode"| llmEngine
    inference -->|"desktop, browser"| http
    inference -->|"reports, on every platform"| http
    http --> sse
    http --> llama
    http --> worker

    llmEngine -->|"chat, cancel, list_models"| mod
    llmEngine -->|"model_catalog, download_model,<br/>cancel_download, delete_model"| models
    mod --> helpers
    entry --> mod
    entry --> launcher
    launcher --> llama
```

Reports always go through `http.ts`, even when the on-device engine is running
the model.

## Keeping this file up to date

Update this file and the "Last checked" date when any of these change:

- A part is added, removed or moved to another folder.
- A status changes. Setting up the Worker turns it and D1 green and makes their
  arrows solid. Removing `llama-server` deletes the orange boxes and the
  browser and desktop rows above.
- The app starts talking to a new online service.
- The app gains a new way to be installed, such as the App Store.
