-- Losers Final / 3rd Place (M15) uses F position 1 alongside Final M16 at F position 0.
-- Runtime ensureBracketSlots also INSERT OR IGNORE this row; migration documents the slot.
INSERT OR IGNORE INTO bracket_matches (round, position) VALUES ('F', 1);
