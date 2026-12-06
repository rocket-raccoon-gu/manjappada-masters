-- Match plan metadata (kick-off slot minutes + official match numbers).
-- Final is labelled M16 (no M15) to match the published plan image.
ALTER TABLE bracket_matches ADD COLUMN match_no TEXT;
ALTER TABLE bracket_matches ADD COLUMN slot_min INTEGER;

UPDATE bracket_matches SET match_no = 'M1',  kickoff_at = COALESCE(kickoff_at, '2026-12-11 15:00:00'), slot_min = COALESCE(slot_min, 20) WHERE round = 'R16' AND position = 0;
UPDATE bracket_matches SET match_no = 'M2',  kickoff_at = COALESCE(kickoff_at, '2026-12-11 15:25:00'), slot_min = COALESCE(slot_min, 20) WHERE round = 'R16' AND position = 1;
UPDATE bracket_matches SET match_no = 'M3',  kickoff_at = COALESCE(kickoff_at, '2026-12-11 15:50:00'), slot_min = COALESCE(slot_min, 20) WHERE round = 'R16' AND position = 2;
UPDATE bracket_matches SET match_no = 'M4',  kickoff_at = COALESCE(kickoff_at, '2026-12-11 16:15:00'), slot_min = COALESCE(slot_min, 20) WHERE round = 'R16' AND position = 3;
UPDATE bracket_matches SET match_no = 'M5',  kickoff_at = COALESCE(kickoff_at, '2026-12-11 16:40:00'), slot_min = COALESCE(slot_min, 20) WHERE round = 'R16' AND position = 4;
UPDATE bracket_matches SET match_no = 'M6',  kickoff_at = COALESCE(kickoff_at, '2026-12-11 17:05:00'), slot_min = COALESCE(slot_min, 20) WHERE round = 'R16' AND position = 5;
UPDATE bracket_matches SET match_no = 'M7',  kickoff_at = COALESCE(kickoff_at, '2026-12-11 17:30:00'), slot_min = COALESCE(slot_min, 20) WHERE round = 'R16' AND position = 6;
UPDATE bracket_matches SET match_no = 'M8',  kickoff_at = COALESCE(kickoff_at, '2026-12-11 17:55:00'), slot_min = COALESCE(slot_min, 20) WHERE round = 'R16' AND position = 7;
UPDATE bracket_matches SET match_no = 'M9',  kickoff_at = COALESCE(kickoff_at, '2026-12-11 18:20:00'), slot_min = COALESCE(slot_min, 25) WHERE round = 'QF' AND position = 0;
UPDATE bracket_matches SET match_no = 'M10', kickoff_at = COALESCE(kickoff_at, '2026-12-11 18:50:00'), slot_min = COALESCE(slot_min, 25) WHERE round = 'QF' AND position = 1;
UPDATE bracket_matches SET match_no = 'M11', kickoff_at = COALESCE(kickoff_at, '2026-12-11 19:20:00'), slot_min = COALESCE(slot_min, 25) WHERE round = 'QF' AND position = 2;
UPDATE bracket_matches SET match_no = 'M12', kickoff_at = COALESCE(kickoff_at, '2026-12-11 19:50:00'), slot_min = COALESCE(slot_min, 25) WHERE round = 'QF' AND position = 3;
UPDATE bracket_matches SET match_no = 'M13', kickoff_at = COALESCE(kickoff_at, '2026-12-11 20:25:00'), slot_min = COALESCE(slot_min, 30) WHERE round = 'SF' AND position = 0;
UPDATE bracket_matches SET match_no = 'M14', kickoff_at = COALESCE(kickoff_at, '2026-12-11 21:05:00'), slot_min = COALESCE(slot_min, 30) WHERE round = 'SF' AND position = 1;
UPDATE bracket_matches SET match_no = 'M16', kickoff_at = COALESCE(kickoff_at, '2026-12-11 21:55:00'), slot_min = COALESCE(slot_min, 30) WHERE round = 'F' AND position = 0;
