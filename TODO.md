# TODO

## Decisions

- **Version 0.1.0** set by hand in package.json, the lock, the manifest and
  `docker_image` (first release; the Release workflow takes over after).
  SDK `^0.16.1` (latest on npm, checked 2026-12-19 for the lot). No version
  is written in `src/` nor in a test: the User-Agent reads package.json.
- **Base**: gladys-adelaide-metro (lot 31, published, reviewed APPROVED r3),
  copied whole: it is the newest sister and already carries the lessons of
  gladys-hamilton-transit and gladys-mississauga-transit (outage after 3 failed
  reads and 3 minutes, empty / headerless / stale alerts never "Normal", growing
  pause per source after 429/5xx with `Retry-After`, bounded bodies, monotonic
  clock, category `transport`, the brand kept out of the shown names) and of the
  lot 31 (every stop_id of the real time matched to the table, an error, empty
  or JSON answer never "no departure"). The neighbour named by the lot,
  gladys-hamilton-transit, reads its route table at run time because the HSR
  renumbers its route_ids; Rome does not (route_id = short name, stop_id = stop
  code) and its archive is 68.6 MB (too much for the 256 MB container): no
  run-time archive here. The template's dead code (camera, light, plug,
  motionSensor, switchDevice, weatherStation, the template scenes, widgets and
  weather, and their tests) is gone.
- **Access re-checked 2026-12-20** (04:30-04:45 UTC): the four files of the
  Roma Mobilità open data page (`romamobilita.it/sites/default/files/…`:
  trip updates 161 KB, service alerts 53 KB, vehicle positions 38 KB, static
  GTFS 68.6 MB) answer 301 then 200 from `/wp-content/uploads/shared/`, no
  key, account nor form. The published address is kept (the page links it);
  `fetch` follows the redirect. The final answer carries no Content-Type.
- **Licence**: CKAN of dati.comune.roma.it, dataset `c_h501-d-9000` "Dati del
  Trasporto Pubblico (GTFS) del Comune di Roma" (organisation Roma Servizi per
  la Mobilità, modified 2026-12-20): `cc-by-sa`, CC BY-SA 4.0 per the lot
  proposal. The dataset lists the static GTFS, trip updates and vehicle
  positions; the service alerts are published on the same open data page of
  Roma Mobilità next to them, read under the same terms. Attribution "Data:
  Roma Capitale – Roma Servizi per la Mobilità, CC BY-SA 4.0." in README.md,
  docs/en.md, docs/fr.md, THIRD_PARTY_NOTICES.md (locked by a test), the
  manifest link and the "Connected" status line (`NETWORK.attribution`).
  **ShareAlike**: the shipped stop table (`gtfs/*.json`) is an adaptation and
  stays under CC BY-SA 4.0 (`terms` field, notices); the code stays
  Apache-2.0 (it is not an adaptation of the data).
- **Terms of the open data page**: data given as a travel aid only, not
  exhaustive, may not show the real state of the service; occupancy
  experimental (not read); "Atac e Roma Servizi per la Mobilità si riservano
  di intraprendere qualsiasi azione … in caso di utilizzo improprio dei dati".
  Said in the docs. The integration is a light, non-commercial reader (one
  read per minute and per Gladys, User-Agent with the repository).
- **Revocable feeds**: a withdrawn file (404), an error, an empty answer or a
  web page served in place of the feed (HTML type, or a body starting with
  "<" — the server sends no type) fails the read: unknown values after 3
  reads and 3 minutes (outage path), never old values nor "no departure" /
  "Normal". Tested on both feeds, locked by mutants.
- **No logo, no brand as a shown name** (lot 32 brief): no licence nor terms
  page grants the logos of Atac, Roma Mobilità or Roma Capitale, and CC BY-SA
  grants no trademark. Store name "Rome Transit" (12 characters), device
  prefix "Rome – ", lines device "Rome – Tram lines", `NETWORK.operator` "Rome
  GTFS" (the source named in messages), widgets "Rome departures" / "Tram line
  status". Atac, Roma Mobilità, Roma TPL appear only in the attribution and
  the trademark notice; a test (`test/manifest.test.js`) forbids them (and
  Metrebus, Muoversi a Roma) in the manifest texts and the network names.
  Cover: the generated card of the sisters, without logo nor text. The
  repository name stays `gladys-rome-transit`.
- **Stop codes = stop_ids** (8,332 after review r1, M7; 3 to 5 digits; the metro stations have
  letters: `AD12` = Termini on line A). No padding (`stopCodeDigits: null`):
  "05000" and "5000" are not merged. A code typed in lower case is the code
  in capitals. Live check 2026-12-20: 3,664 of 3,664 stop time updates named
  a stop_id of the table, every route_id was in routes.txt, the 5 agencies
  of the archive all appear in the real time (none left out).
- **Route zeros kept** (`NETWORK.keepRouteZeros`, `gtfs.routeLabel`): 69 short
  names start with 0, and 28 of them collide with a route without the zero
  ("05" bus vs "5" tram, "089" vs "89"). The sisters drop the zeros ("099" is
  the 99 at TransLink); Rome may not.
- **Metro = timetable**: the TripUpdates carried no metro trip at 05:33, 05:35 and
  05:47 local on 2026-12-20 (metro open, buses and trams 2, 3, 8 present);
  Transitous answered the metro at AD12 with `realTime: false`. The stops only
  the metro serves (154, computed from stop_times.txt by `update-stops`,
  `scheduleOnlyRoutes` MEA, MEB, MEB1, MEC) read the Transitous timetable,
  never "no departure" from the real-time feed.
- **Lines device = the six tram lines** (`tram_2`, `tram_3`, `tram_5`,
  `tram_8`, `tram_14`, `tram_19`, ids forever). The 104 alerts of 2026-12-20
  named buses and trams only (tram 3: "Lavori Parco del Celio"), no metro
  route: a metro line device would always read "Normal" without evidence. The
  metro is left out until the feed is seen naming it (open question below).
  A bus written with a zero ("03") never marks the tram ("3").
- **Alerts**: Italian only (no en/fr text: the Italian one is shown, said in
  the docs), mostly DETOUR (4) and MODIFIED_SERVICE (6): notices. Texts
  wrapped with CR LF: folded on one line (`tidyAlerts`, `foldText`). Header
  true UTC, rebuilt every 5 minutes (Last-Modified 04:30:11, 04:35:11):
  stale after 20 minutes (`alertsStaleSeconds`, four missed rebuilds), more
  than 5 minutes ahead = unknown.
- **Intervals never faster than the source**: departures default and minimum
  60 s (the TripUpdates moved every 60-90 s: 04:33:52, 04:35:24, 04:36:24);
  lines default and minimum 300 s; metro timetable 120 s minimum (Transitous).
  The lot asked "Rome ~60 s".
- **Names and headsigns**: in capitals in the archive and in Transitous,
  tidied by `tidyName` (Italian small words di/del/della…, "Staz.ne", "P.za",
  "Dall'Ongaro", acronyms MA/MB/MC/FS/GRA/EUR…, Roman numerals); metro names
  already in mixed case kept.
- **Transitous** prefix `it-Lazio-Rome_` (checked live 2026-12-20: bus real
  time included, metro as timetable).
- **update-stops**: `stop_times.txt` is 363 MB inflated (a string that long
  does not fit in V8): streamed line by line (`lines`, `stopsServedOnlyBy`).
- **Tests**: no real response is committed; fixtures are synthetic. The live
  feeds were read from the VM (decoded with the module's decoder) to check
  ids, alert shapes and clocks.
- **Workflows**: the template's `.github/` is kept, nothing changed by hand.
- **Dockerfile**: copies `gtfs/`, `LICENSE` and `THIRD_PARTY_NOTICES.md`.
- **No `keywords`** in the manifest; category `transport`; `countries: ["IT"]`
  with `gladys_version: ">=5.3.0"`.

- **Review r1 (2026-12-20)**, each fix locked by a test and a mutant
  (`scripts/mutants.json`, names "r1 …"):
  - **I1, tram variants**: a line's route_ids are its own plus the variants
    of `gtfs/routes.json` (`NETWORK.lineRouteVariant`: the line number then
    letters only), read from the table, not listed: tram 2 = 2, 2BUS; 3 = 3,
    3L, 3NAV; 8 = 8, 8BUS; 14 = 14, 14L, 14NAV; 19 = 19, 19BUS, 19L, 19NAV;
    5 alone. "20L" (bus 20) and "03" (bus) stay out. A test lists these real
    ids literally (kills M5: `routeIds ['41']`). Docs say what a line covers.
  - **I2, a fresh feed without any trip** (replaced on 2026-12-31, see below): `decodeTripUpdates` counts every
    trip update of the feed (deleted ones out); zero is a doubtful read
    (`GtfsRealtimeDecodeError` with a user message: last good read 5 min,
    then the outage) **only when the timetable expects departures within the
    hour** (coordinator's rule: a network at rest at night is "no
    departure"). The timetable asked: Transitous at Termini 05000
    (`NETWORK.realtime.serviceProbe`), any platform and route of the group,
    one request only when the feed comes empty, answer kept 10 minutes;
    Transitous unable to tell = expected (doubtful). Checked live
    2026-12-20: Termini lists night buses at 02:30 and 04:00 Rome time
    (n5, n11, n46, nMB, nMB1, n543), so in Rome an empty feed is doubtful at
    any hour. Tested both ways (expected: failed read; nothing within the hour
    or only in 90 min: `[]`).
  - **M1**: a schedule-only stop (metro) asks Transitous `n=30` (the
    station answers for its platforms: 10 gave 2-3 per platform); others 10.
    The labels stay the GTFS short names (MEA, MEB1): cosmetic, not changed.
  - **M2**: `TransitousError` carries a bilingual message naming Transitous
    (metro timetable), shown by the outage status instead of "Rome GTFS".
  - **M3** (now the sisters' `recordGone`: 5, 10, 30 min, then every hour): the open feeds (`withdrawnPauses`, realtime only, never
    Transitous where a 404 is one unknown stop) pause on 403 like a 429, and
    on 404/410 for 10 min doubling to 1 h; the cause (status) is kept with the
    pause (also in /data) so the paused reads still say "withdrawn" or
    "refused". Troubleshooting rows added.
  - **M4**: `startsWithMarkup` skips a byte order mark and asks for "<" then a
    letter, "!", "?" or "/": a FeedMessage header 60 bytes long (`0a 3c` then a
    header field) is not a page; a page after blanks still is.
  - **M6, volume** (dropped on 2026-12-31, see below): 267-347 KB a read, no gzip nor ETag, ~0.4-0.5 GB a day.
    Reduced where the server allows: `If-Modified-Since` with the last
    `Last-Modified` (validated as an HTTP date), 304 serves the copy kept
    (one per feed). Little saved at a 60 s interval (the file moves every
    60-90 s), more on the alerts and with longer intervals. No slower night
    cadence: it would delay real departures (night buses), and the interval
    is the user's. The volume is said in the docs.
  - **M7**: `keepStop` drops the names "Non Attiva" / "Temporaneamente
    Soppr(essa)" (16 stops); `tidyName` folds double spaces. The shipped
    table was filtered in place with the same functions (the 68.6 MB archive
    not downloaded again): same rows, 8,348 → 8,332.
  - **M8**: the Transitous fallback label keeps the zeros.
  - **M9, alerts at night**: not measured (session from 05:17 UTC). The
    threshold stays 20 min; if the file is not rebuilt at night, the lines
    read "Unknown" with the cause, then the outage: honest, never "Normal".
    To measure one night (Last-Modified between 01:00 and 04:00 UTC) before
    the release.

## Open questions for Louis

- Metro on the lines device: left out (no metro alert seen in the feed on
  2026-12-20). To add once a metro alert is seen in the feed (route_id MEA…),
  as new line ids `metro_a`, `metro_b`, `metro_b1`, `metro_c`.

## Next

- Mutants: `scripts/mutants.json` (the shared ones and the Rome additions).
  Run them again after a change of a guard.
- Before the release: read the alerts Last-Modified once between 01:00 and
  04:00 UTC (review r1, M9); raise `alertsStaleSeconds` if not rebuilt.
- Not verified: a full day of polling against the live feeds (rush hour,
  night buses, the metro at midday: re-check that no metro trip ever comes in
  the TripUpdates); an alert naming a tram with a real disruption effect.
- Vehicle positions (`rome_rtgtfs_vehicle_positions_feed.pb`) if a "where is
  my bus" feature is wanted.

## Real time completed with the timetable (2026-12-31)

- **Neither `skipsStops` nor `listsEveryStop`**: 15 reads (2026-12-30 23:20 to 12-31 05:52
  UTC). Before the first listed stop, 59,522 calls were already passed and 214 still ahead;
  between two listed stops 9,861, after the last one 1,280, came back at times half an
  hour later. A stop the feed does not list stays on the board with its scheduled time.
- **Times a whole day off** (181 calls of about 82,000, mostly the first listed one):
  brought within 12 hours of the header, for their `delay` too, in `onTheRightDay`.
- **An empty feed is believed after 5 minutes** (from 03:07 to 04:22 local time in the
  reads): the timetable shows the night buses. Review r1's I2 (a feed without any trip =
  outage while the timetable expects departures) is replaced: a wrong "no departure" is
  not possible any more, the timetable completes the feed or the board is unknown.
- **`If-Modified-Since` dropped** (review r1's M6, r2's 502 on the conditional read): the
  feed moves about every minute, it saved next to nothing. `src/api/http.js` is the
  sisters' one again, with the pauses that count failures in flight once.
- **`src/scenes/triggers.js`**: `departure_approaching` keeps starting by the timetable at
  the metro stations, as it did in 0.1.1; the new trigger needs the choice "also scheduled".
- **Known limits**: a scheduled departure may be a bus that does not run (nothing in the
  feed says so); a stop served by a detour the feed does not describe keeps its scheduled
  times.

## Next patch

- **The site answers a bot check** (2026-12-31): HTTP 504 from 06:07 UTC, then, at 08:53, a
  302 of the feeds to `validate.perfdrive.com` (HTTP 477), and 504 again at 10:19, for a
  plain client of the development machine. Not bypassed: a refusal, the timetable takes
  over. To check from a home. If it lasts, ask Roma Mobilità for an access.
- **The timetable of the metro ends on 2026-12-31** (2027-01-01 for the C) in the archive of
  2026-12-30, with 29 other lines: 455 stops read "unknown" on January 1 until the archive is
  renewed. Run `update-stops` once it is.
- **Not told apart**: a route filter on a line at its end, at a stop where others go on, reads
  "no departure"; so do the 124 stops whose timetable has a gap from January 1 to 5 (a
  later departure exists: nothing says whether the gap is real).
- **A bus gone early under another trip_id** than the timetable's (review, minor 1) may come
  back as "~" until its planned time, and **a late bus at a stop its trip does not list**
  (minor 3) leaves the list at its planned time: no simple rule without hiding real buses.
- A trip cancelled before the feed went down comes back as "~" while it is down.

- Measure the rebuild of the alerts at night (M9, 01:00-04:00 UTC): the reads of
  2026-12-31 held the trip updates only.

Next patch: a bus known 28 min late goes back to its scheduled time while the feed is refused (src/api/board.js boardOf); when the metro timetable has ended and the feed is refused, the status gives the refusal as the cause for every device (src/status.js:153); status disconnected when every device is unknown (src/status.js:160)

Next patch: say in the docs (EN, FR) that after an outage a threshold may start late, and advise {{minutes}} in the message

## Outage after 3 minutes (2026-12-31)

- When the real time comes back after a while on the timetable alone, the thresholds crossed
  meanwhile start together for one bus ("15", "10" and "5" for a bus 4 minutes away):
  `departureCrossings` (src/scenes/triggers.js) keeps the marks a "~" crossed for the tracked bus,
  on purpose. Forgetting them after 5 minutes without real time would also lose crossings of the
  scenes that take the "~" (`tracking: all`, same memory). To decide for the whole family: only
  the lowest mark still true, as for an event Gladys refused.
