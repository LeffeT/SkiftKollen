CREATE TABLE IF NOT EXISTS leave_days (
  id TEXT PRIMARY KEY,
  day TEXT NOT NULL,
  team INTEGER NOT NULL,
  name TEXT NOT NULL,
  normalized TEXT NOT NULL,
  UNIQUE(day,team,normalized)
);
