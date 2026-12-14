-- Spices now get 🧂: ask again for the pantry items that were given no emoji.
UPDATE "grocery_categories" SET "emoji" = NULL WHERE "section" = 'pantry' AND "emoji" = '';
