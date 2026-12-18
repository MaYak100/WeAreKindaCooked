-- Balance statistics. Every record is one JSON body as the game sent it (src/sim/record.ts, src/net/stats.ts);
-- the views below flatten it, so a new field never needs a migration of old rows.

CREATE TABLE records (
  id INTEGER PRIMARY KEY,
  at TEXT NOT NULL DEFAULT (datetime('now')),
  kind TEXT NOT NULL,   -- 'fight' | 'netfail'
  build TEXT,
  mode TEXT,            -- 'online' | 'solo' | 'local'
  body TEXT NOT NULL
);
CREATE INDEX records_kind_at ON records(kind, at);

-- One row per boss fight.
CREATE VIEW fights AS
SELECT id AS rec, at, build, mode,
  json_extract(body, '$.v') AS v, json_extract(body, '$.run') AS run, json_extract(body, '$.fight') AS fight,
  json_extract(body, '$.boss') AS boss, json_extract(body, '$.tier') AS tier, json_extract(body, '$.players') AS players,
  json_extract(body, '$.test') AS test, json_extract(body, '$.result') AS result, json_extract(body, '$.time') AS time
FROM records WHERE kind = 'fight';

-- One row per appearance of an attack. Budget is held in [t0, tFree), the attack is on the screen until tEnd.
-- flags: 1 reversed, 2 mirrored, 4 the boss's own (unique), 8 persistent (never holds budget).
CREATE VIEW casts AS
SELECT r.id AS rec,
  json_extract(c.value, '$[0]') AS id, json_extract(c.value, '$[1]') AS mod, json_extract(c.value, '$[2]') AS size,
  json_extract(c.value, '$[3]') AS phase, json_extract(c.value, '$[4]') AS t0, json_extract(c.value, '$[5]') AS tFree,
  json_extract(c.value, '$[6]') AS tEnd, json_extract(c.value, '$[7]') AS alive, json_extract(c.value, '$[8]') AS flags,
  json_extract(c.value, '$[9]') AS name
FROM records r, json_each(r.body, '$.casts') c WHERE r.kind = 'fight';

-- One row per HP loss. src: attack id, -1 the window edge. kind 'block': a shield took it, no HP was lost.
CREATE VIEW dmg AS
SELECT r.id AS rec,
  json_extract(d.value, '$[0]') AS t, json_extract(d.value, '$[1]') AS slot, json_extract(d.value, '$[2]') AS src,
  json_extract(d.value, '$[3]') AS amt, json_extract(d.value, '$[4]') AS kind
FROM records r, json_each(r.body, '$.dmg') d WHERE r.kind = 'fight';

CREATE VIEW boss_hp AS
SELECT r.id AS rec, json_extract(h.value, '$[0]') AS t, json_extract(h.value, '$[1]') AS hp
FROM records r, json_each(r.body, '$.hp') h WHERE r.kind = 'fight';

-- How every guest reached the host: 'direct', 'relay' (TURN), 'local'; ms to get connected.
CREATE VIEW net AS
SELECT r.id AS rec, r.at, r.build, json_extract(n.value, '$[0]') AS slot, json_extract(n.value, '$[1]') AS path, json_extract(n.value, '$[2]') AS ms
FROM records r, json_each(r.body, '$.net') n WHERE r.kind = 'fight';

CREATE VIEW netfails AS
SELECT id AS rec, at, build, mode, json_extract(body, '$.why') AS why FROM records WHERE kind = 'netfail';

-- Per appearance: direct = HP this attack took itself; during = HP lost to anything while it held budget;
-- dealt = boss HP the team took in that time (from the samples, accurate to about a second).
CREATE VIEW cast_stats AS
SELECT c.*, f.boss, f.tier, f.players, f.test, f.mode, f.build,
  ROUND(c.tFree - c.t0, 2) AS held,
  COALESCE((SELECT SUM(d.amt) FROM dmg d WHERE d.rec = c.rec AND d.src = c.id AND d.kind <> 'block'), 0) AS direct,
  COALESCE((SELECT SUM(d.amt) FROM dmg d WHERE d.rec = c.rec AND d.src = c.id AND d.kind = 'block'), 0) AS blocked,
  COALESCE((SELECT SUM(d.amt) FROM dmg d WHERE d.rec = c.rec AND d.kind <> 'block' AND d.t >= c.t0 AND d.t < c.tFree), 0) AS during,
  COALESCE((SELECT h.hp FROM boss_hp h WHERE h.rec = c.rec AND h.t <= c.t0 ORDER BY h.t DESC LIMIT 1), 0)
    - COALESCE((SELECT h.hp FROM boss_hp h WHERE h.rec = c.rec AND h.t <= c.tFree ORDER BY h.t DESC LIMIT 1), 0) AS dealt
FROM casts c JOIN fights f ON f.rec = c.rec;

-- Real players only (no bots, god mode, forced boss or tier; no tabs of one browser), attacks that hold budget.
CREATE VIEW real_casts AS
SELECT * FROM cast_stats WHERE test = 0 AND mode <> 'local' AND (flags & 8) = 0;

-- The summary by size, per appearance. per_player divides by the players alive when it appeared.
CREATE VIEW by_size AS
SELECT size, COUNT(*) AS casts,
  ROUND(SUM(direct) * 1.0 / COUNT(*), 1) AS direct_per_cast,
  ROUND(SUM(during) * 1.0 / COUNT(*), 1) AS during_per_cast,
  ROUND(SUM(dealt) * 1.0 / COUNT(*), 0) AS dealt_per_cast,
  ROUND(SUM(direct) * 1.0 / MAX(1, SUM(alive)), 1) AS direct_per_player,
  ROUND(SUM(held) * 1.0 / COUNT(*), 1) AS held_s
FROM real_casts GROUP BY size
ORDER BY CASE size WHEN 'back' THEN 0 WHEN 'normal' THEN 1 ELSE 2 END;

-- The same per attack and size.
CREATE VIEW by_attack AS
SELECT mod, size, COUNT(*) AS casts,
  ROUND(SUM(direct) * 1.0 / COUNT(*), 1) AS direct_per_cast,
  ROUND(SUM(during) * 1.0 / COUNT(*), 1) AS during_per_cast,
  ROUND(SUM(dealt) * 1.0 / COUNT(*), 0) AS dealt_per_cast,
  ROUND(SUM(direct) * 1.0 / MAX(1, SUM(alive)), 1) AS direct_per_player,
  ROUND(SUM(held) * 1.0 / COUNT(*), 1) AS held_s
FROM real_casts GROUP BY mod, size
ORDER BY direct_per_player DESC;
