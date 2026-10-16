# Runs llama-server and takes its whole process group down once the Plumpen
# app is gone, however it went: a normal quit, Ctrl+C in `tauri dev`, a dev
# rebuild, or a crash. Embedded into the app by mod.rs (include_str!) and run as
#   /bin/sh -c <this script> plumpen-llama-server <llama-server> <args...>
# so "$@" is the llama-server command line and $PPID is the app.
#
# While the server and its parent (the Plumpen app) are both alive, do nothing.
# - If either is gone (^C, crash, etc.), run shutdown().
# - If SIGTERM arrives (normal quit, sent by stop() in mod.rs), also run shutdown().
#
# shutdown():
# - sends the router one SIGTERM (a second makes it skip its cleanup)
# - gives it 5 s to stop its model processes and exit
# - if it takes longer, logs that, then force-quits the whole group, itself included

"$@" &
server=$!
shutdown() {
  kill -TERM "$server" 2>/dev/null
  for _ in 1 2 3 4 5 6 7 8 9 10; do kill -0 "$server" 2>/dev/null || break; sleep 0.5; done
  kill -0 "$server" 2>/dev/null && echo "watchdog: llama-server still running 5s after SIGTERM; killing" >&2
  kill -KILL -- -$$
}
trap shutdown TERM
while kill -0 "$PPID" 2>/dev/null && kill -0 "$server" 2>/dev/null; do sleep 1; done
shutdown
