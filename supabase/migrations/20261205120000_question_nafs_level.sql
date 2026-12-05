-- A Nafs practice question remembers which official performance level it
-- belongs to (very_low | low | mid | high), so a game that mixes all four levels
-- can place each student on a level at the end (src/lib/nafs.ts). Null for
-- every other question.
ALTER TABLE public.questions ADD COLUMN IF NOT EXISTS nafs_level text
  CHECK (nafs_level IS NULL OR nafs_level IN ('very_low', 'low', 'mid', 'high'));
