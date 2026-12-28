-- One row per page viewed or header tab clicked. No address, no browser name: visitor is a hash
-- made with the day's salt, and says nothing once that salt is deleted.
CREATE TABLE hits (
  id      INTEGER PRIMARY KEY,
  day     TEXT NOT NULL,             -- YYYY-MM-DD, UTC
  kind    TEXT NOT NULL,             -- 'view' or 'tab'
  visitor TEXT NOT NULL,
  what    TEXT NOT NULL,             -- a view's path, or the name of the tab
  source  TEXT,                      -- a view's origin; NULL when it came from this site
  country TEXT NOT NULL,             -- two letters, or ''
  state   TEXT NOT NULL              -- a US state's name, or ''
);
CREATE INDEX hits_day_visitor ON hits (day, visitor);

CREATE TABLE salts (day TEXT PRIMARY KEY, salt TEXT NOT NULL);

-- wrong keys, to slow a guesser down; who is hashed as a visitor is
CREATE TABLE tries (who TEXT NOT NULL, at INTEGER NOT NULL);
