-- Knockout bracket fixtures (16-team Champions League style) for MySQL/local Express.
USE manjappada_masters;

CREATE TABLE IF NOT EXISTS bracket_matches (
  id INT AUTO_INCREMENT PRIMARY KEY,
  round ENUM('R16', 'QF', 'SF', 'F') NOT NULL,
  position INT NOT NULL,
  team_a_id INT NULL,
  team_b_id INT NULL,
  score_a INT NULL,
  score_b INT NULL,
  winner_id INT NULL,
  kickoff_at DATETIME NULL,
  venue VARCHAR(120) NULL,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uniq_bracket_slot (round, position),
  FOREIGN KEY (team_a_id) REFERENCES team_registrations(id) ON DELETE SET NULL,
  FOREIGN KEY (team_b_id) REFERENCES team_registrations(id) ON DELETE SET NULL,
  FOREIGN KEY (winner_id) REFERENCES team_registrations(id) ON DELETE SET NULL
);

INSERT IGNORE INTO bracket_matches (round, position) VALUES
  ('R16', 0), ('R16', 1), ('R16', 2), ('R16', 3),
  ('R16', 4), ('R16', 5), ('R16', 6), ('R16', 7),
  ('QF', 0), ('QF', 1), ('QF', 2), ('QF', 3),
  ('SF', 0), ('SF', 1),
  ('F', 0);
