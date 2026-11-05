-- No user id or IP address, on purpose: a report is about what the model did.
CREATE TABLE IF NOT EXISTS reports (
  id INTEGER PRIMARY KEY,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  category TEXT NOT NULL,
  description TEXT NOT NULL,
  reply TEXT,
  model TEXT NOT NULL,
  app_version TEXT NOT NULL,
  platform TEXT NOT NULL
);
