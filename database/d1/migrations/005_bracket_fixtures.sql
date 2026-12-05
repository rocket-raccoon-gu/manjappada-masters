-- Knockout bracket fixtures (16-team Champions League style).
CREATE TABLE IF NOT EXISTS bracket_matches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  round TEXT NOT NULL CHECK (round IN ('R16', 'QF', 'SF', 'F')),
  position INTEGER NOT NULL,
  team_a_id INTEGER NULL,
  team_b_id INTEGER NULL,
  score_a INTEGER NULL,
  score_b INTEGER NULL,
  winner_id INTEGER NULL,
  kickoff_at TEXT NULL,
  venue TEXT NULL,
  updated_at TEXT DEFAULT (datetime('now')),
  UNIQUE (round, position),
  FOREIGN KEY (team_a_id) REFERENCES team_registrations(id) ON DELETE SET NULL,
  FOREIGN KEY (team_b_id) REFERENCES team_registrations(id) ON DELETE SET NULL,
  FOREIGN KEY (winner_id) REFERENCES team_registrations(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_bracket_matches_round
  ON bracket_matches(round, position);

-- Seed empty bracket slots (8 R16 + 4 QF + 2 SF + 1 Final).
INSERT OR IGNORE INTO bracket_matches (round, position) VALUES
  ('R16', 0), ('R16', 1), ('R16', 2), ('R16', 3),
  ('R16', 4), ('R16', 5), ('R16', 6), ('R16', 7),
  ('QF', 0), ('QF', 1), ('QF', 2), ('QF', 3),
  ('SF', 0), ('SF', 1),
  ('F', 0);
