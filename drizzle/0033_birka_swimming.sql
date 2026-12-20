-- Birka swims on Tuesday evenings, 18–19: added to her Tuesday unless she already has it.
UPDATE "family_members"
SET "schedule" = jsonb_set("schedule", '{1}', coalesce("schedule"->1, '[]'::jsonb) || '[{"start":"18:00","end":"19:00","kind":"swimming","subject":null}]'::jsonb)
WHERE "name" = 'Birka'
  AND jsonb_array_length("schedule") = 7
  AND NOT jsonb_path_exists("schedule", '$[1][*] ? (@.kind == "swimming")');
