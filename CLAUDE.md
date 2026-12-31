# CLAUDE.md

Guidance for Claude Code (and any other contributor) working in this repository.

## What this project is

An **external Gladys Assistant integration** for the public transport of
Rome (Italy): buses and trams in real time, the metro from its timetable. It
runs as a Docker container next to a Gladys instance, talks to Gladys through
the official SDK (`@gladysassistant/integration-sdk`, v0.16), and publishes
**read-only** devices: one per watched stop, one for the status of the six
tram lines.

Unofficial: not affiliated with nor endorsed by Roma Capitale, Roma Servizi
per la Mobilità, Atac or the Roma TPL operators. Data: the static GTFS
(shipped as a stop table in `gtfs/`), the GTFS-Realtime trip updates and
service alerts (keyless), all under **CC BY-SA 4.0** (Roma Capitale;
attribution in the docs and the status line; the shipped stop table stays
under CC BY-SA 4.0, its `terms` field says so), and Transitous (directions,
stop descriptions, the timetable). **No key anywhere. No logo, and no
brand names anything the integration shows** (store name "Rome Transit",
device prefix "Rome – ", messages say "Rome GTFS"); Atac and Roma Mobilità are
only written in the attribution and the trademark notice. A test locks it.

**Inactive shared code.** Rome has no docked bike share in the feeds
(`NETWORK.bike` is null): `src/api/bikes.js` and `src/devices/bikeStation.js`
stay, unused, to keep the code identical to the sister repositories, and so do
the `stopFeed` and `lineAlerts` paths of the TTC and the `ownAgency` and
`alertsTimestamp` hooks of Adelaide. `NETWORK.realtime.keyless` hides every
key setting, button and message.

**What differs from the sisters (Rome quirks):**

- the metro has no prediction in the TripUpdates: `gtfs.scheduleOnlyRoutes`
  (MEA, MEB, MEB1, MEC) marks the 154 stops only the metro serves, which read
  the Transitous timetable (`scheduleOnly`, every 2 minutes at most);
- route short names keep their zeros ("05" and "5", "089" and "89" are
  different lines): `NETWORK.keepRouteZeros` (route filters, scene actions)
  and `gtfs.routeLabel`;
- stop codes are the stop_ids, 3 to 5 digits, and the metro stations have
  letters ("AD12"): `stopByCode` also tries the code in capitals;
- names and headsigns are in capitals: `tidyName` (Italian small words,
  abbreviations "Staz.ne", "P.za", acronyms MA/MB/FS) and `tidyHeadsign`;
- the feeds may be withdrawn (the terms reserve action against "improper
  use"): a web page served in place of a feed (`startsWithMarkup`, an HTML
  type) fails the read, never "no departure" nor "Normal";
- `stop_times.txt` is 363 MB inflated: `scripts/update-stops.mjs` streams it;
- the site may put an anti-robot wall in front of the feeds (2026-12-31: a 302 to another
  host, then HTTP 477): `NETWORK.sameHostRedirects` never follows it, any 4xx but 404, 408
  and 410 is a refusal, tried again about once an hour. **Never work around it** (no other
  User-Agent, cookie nor browser);
- `realtime.timetableBackup`: the timetable replaces a feed refused or down;
- `realtime.wrongDelays`: the `delay` of the feed is checked against the timetable.

**Design goal: usable by somebody who is not technical.** Nothing to type to
start: the house location (`location: true`) gives the suggested stops, there
is no key, and the connection status line (`src/status.js`) says what to do
next. Keep it that way: every new setting needs a default that works, and
every failure a message that says what to do.

**Sister integrations.** `gladys-adelaide-metro` (the base of this one),
`gladys-hamilton-transit`, `gladys-mississauga-transit`, `gladys-translink`,
`gladys-octranspo`, `gladys-rtc-quebec`, `gladys-ttc`, `gladys-calgary-transit`,
`gladys-edmonton-transit`, `gladys-york-region-transit` share this code base,
derived from `gladys-stm`. Everything that names the network lives in
`src/network.js`, its data in `gtfs/`, its texts in the manifest and the docs.
Added here, for the sisters too: `NETWORK.keepRouteZeros`, the web page guard
of `readFeed`, the streamed `stop_times.txt` of `update-stops`.

## Commands

```bash
npm ci
npm test               # node --test --test-timeout=60000, no network access
npm run lint           # eslint
npm run format         # prettier --write .
npm run format:check   # what CI checks
npm run update-stops   # regenerate gtfs/ from the static GTFS (network, or -- <file.zip>)
node scripts/mutants.mjs   # mutants of scripts/mutants.json: each must fail the suite
npx github:GladysAssistant/integration-store .   # store admission checks
```

Run `npm test`, `npm run lint` and `npm run format:check` before every commit:
CI (`.github/workflows/ci.yml`) runs the three. The CI minutes are counted:
batch the pushes (one push a day at most, unless asked otherwise).

## Layout

```
index.js                      builds the SDK object, starts src/app.js
src/app.js                    SDK wiring: handlers, lifecycle, status (tested on a fake Gladys)
src/network.js                the network: operator, feeds, names, lines, attribution
src/config.js                 defaults, type coercion, watch-list mini-syntax, request estimate
src/configLoader.js           getConfig() on `connected`, tried again until it answers
src/api/http.js               fetch with timeout, User-Agent, pause per source (/data), bounded bodies
src/api/stops.js              the stop table (gtfs/): code → stop_ids, search, nearby, route labels
src/api/gtfsRealtime.js       minimal GTFS-Realtime decoder (watched stops only; alerts)
src/api/board.js              the board of a stop: the feed completed with the timetable
src/api/realtime.js           operator feeds (key or open): reads, caches, dead feeds, errors
src/api/quietDays.js          the days without any bus (gtfs/quiet.json), "no departure" for sure
src/api/lines.js              line status from the service alerts (GTFS-RT or translated JSON)
src/api/bikes.js              bike share GBFS client, per-cycle cache, station search
src/api/transitous.js         Transitous: timetable of a stop code (30 min cache), descriptions
src/status.js                 the connection status line: what the user must do next
src/devices/index.js          device registry (typed + suggested + created) + manifest actions
src/devices/suggestions.js    the stops and bike stations closest to the house
src/devices/stop.js           one device per watched stop
src/devices/lineStatus.js     the line status device
src/devices/bikeStation.js    one device per watched bike station
src/devices/pollSchedule.js   drops the poll ticks inside the configured interval
src/devices/stateCache.js     drops the states that did not move since the last read
src/devices/publish.js        publishes only to the features the created device has
src/devices/readings.js       last reading per device, shared with the widgets
src/devices/refreshLoop.js    the container's own ticker over the created devices
src/devices/outage.js         reads failing for 3 minutes: unknown states, status line
src/scenes/triggers.js        scene events, computed between two polls of a device
src/scenes/actions.js         scene actions: a fresh read handed to the scene
src/widgets/index.js          dashboard widgets
scripts/update-stops.mjs      generates gtfs/ from the static GTFS (ZIP + CSV, no dependency)
gtfs/                         the stop table, shipped with the image
test/                         node:test suites; helpers: fake SDK, fetch stub, GTFS-RT encoder, fixtures
docs/en.md, docs/fr.md        user documentation (re-hosted by Gladys)
gladys-assistant-integration.json   the store manifest
```

Keep the separation: `index.js` holds no transit logic, `src/api/` only reads
the sources, `src/devices/` only turns a reading into features, `src/scenes/`
and `src/widgets/` only turn a blueprint's `read` into events, outputs and
cards.

## Data sources: what is known and how

- **Static GTFS**: `romamobilita.it/sites/default/files/rome_static_gtfs.zip`
  (68.6 MB, rebuilt daily, 301 to `/wp-content/uploads/shared/`; also on
  dati.comune.roma.it, dataset `c_h501-d-9000`, CC BY-SA 4.0, organisation
  Roma Servizi per la Mobilità). 2026-12-20: 8,348 stops, `stop_code` =
  `stop_id`, no station rows (8,346 in the table on 2026-12-31, those of the former
  timetables kept); 438 routes of 5 agencies (Atac `OP1`, and the
  Roma TPL companies `OP265`, `BIS`, `SAP`, `TUS`), every one in the real time.
- **Routes**: `route_id` equals the short name, zeros included ("05", "089",
  "nMB", "C3"). Trams: 2, 3, 5, 8, 14, 19 (and RMG, the Roma-Giardinetti
  line); metro: MEA, MEB, MEB1, MEC.
- **Real time**: `.../rome_rtgtfs_trip_updates_feed.pb`, keyless, no
  Content-Type on the final answer, 160-280 KB, rebuilt about every 60-90 s
  (Last-Modified). Header in true UTC. 2026-12-20: 3,664 of 3,664 stop time
  updates named a stop_id and a route_id of the static GTFS; no metro trip.
  Read on 2026-12-30 and 31 (15 reads, 23:20 to 05:52 UTC): `start_date` is the day of
  service, also after midnight; 181 calls of about 82,000 were a whole day off; stops
  still ahead of the vehicle are missing from some trips and come back later, and stops
  not listed yet are mostly those already passed, so neither `skipsStops` nor
  `listsEveryStop` is set; the header was 33 s old at most; no trip at all from 03:07 to
  04:22 local time.
- **The static GTFS** built on 2026-12-30 covers 2026-11-30 to 2027-02-03, without
  `calendar.txt`; every day has departures (`gtfs/quiet.json` is empty); the latest time is
  33:20. Routes come and go (the trams 5, 14 and 19 were not in it): `update-stops` keeps
  the labels of the table.
  VehiclePositions exists, unused.
- **Line status**: `.../rome_rtgtfs_service_alerts_feed.pb`, rebuilt every
  5 minutes (stale after 20). 104 alerts on 2026-12-20, Italian only, route-only
  informed entities, mostly DETOUR (4) and MODIFIED_SERVICE (6); buses and
  trams only, no metro alert (hence no metro line, see TODO.md); texts wrapped
  with CR LF (folded by `tidyAlerts`).
- **Terms**: Roma Mobilità's open data page says the data are a travel aid
  only, not exhaustive, and that Atac and Roma Servizi per la Mobilità may act
  against improper use. Occupancy data (experimental) are not read.
- **Headsigns** (Transitous): destinations in capitals ("P.ZA STAZIONE S.
  PIETRO (FL)"), tidied as the stop names.
- **The decoder** (`src/api/gtfsRealtime.js`) is the sisters' one,
  cross-checked against `gtfs-realtime-bindings` 2.2.0. Re-run such a check
  if you touch the wire-format code.
- **Transitous**: ids are `it-Lazio-Rome_<stop_id>`; trip ids carry the day of service
  and the start time before the prefix ("20261231_25:00" after midnight). On 2026-12-31 it
  had another edition of the archive for some routes (62, 85, 492, 590, n66: other trip
  ids, the same start times, minutes 3 apart), which `pairCalls` pairs by the start time;
  nothing after 2027-02-03 yet. Usage policy: open-source non-commercial, User-Agent with a
  contact, stay light — keep the caches.
- **Politeness** (`src/api/http.js`): every request names the integration;
  a 429, a 5xx or no answer pauses that source (origin + path) for 1 minute
  doubling to 6 hours (requests in flight together count once), never shorter than `Retry-After` (capped at 6 h);
  pauses run on the monotonic clock and are saved in `/data/pauses.json`
  dated on the wall clock; bodies are read up to 8 MB (errors 64 KB).

## The board of a stop (`src/api/board.js`)

What holds the two sources together:

- **One bus, one departure.** `pairCalls` pairs each call of the feed with a call of
  the timetable: trip_id and day of service, then, for a trip_id the timetable does not
  have, the start time of the trip, the planned minute (when the feed gives `delay`), the
  nearest one of the route within 10 minutes. The calls of a loop are paired in order.
  `run` is the timetable's name of the bus, whichever source shows it, `planned` which of
  its calls: the scenes follow both.
- **A scheduled departure is hidden** when its run is cancelled, skips the stop, is
  followed past it, or was given here a time that is now over (`lastSeen`).
- **A vehicle knows better than its copy** (`withoutCopies`): for the same trip, stop and
  `stop_sequence`, the update with a vehicle is the one shown.
- **The last stop a trip lists is its terminus**, unless the timetable has the trip
  leave from there.
- **The times of the feed are set on the right day first** (`onTheRightDay`,
  `src/network.js`, called by `src/api/realtime.js` through `realtime.tidyTripUpdates`):
  around midnight some calls, mostly the first one listed, are a whole day off, their
  `delay` with them or not. No call of the feed is 12 hours from its header.
- **An empty feed** right after one with trips is a failed read for 5 minutes (the last
  good read stands in), then it is believed and the timetable alone shows: the feed is
  empty for about an hour every night while the night buses run.
- **What is unknown is said** (`incomplete`, or an error with a `userMessage`), never
  "no departure": timetable down, run out, not covering today
  (`NETWORK.timetableLandmark` tells it from a quiet stop).
- **A feed refused or down** (`timetableBackup`): the last good read stands in for 5
  minutes, then the timetable alone shows and the board carries `realtimeDown`
  (`{ refused, note }`), which the summary, the widget, the action and the status line
  say. Both missing: an error, "departures unknown".
- **A timetable at its end** (`hasEnded`): Transitous gives the whole timetable, so nothing
  at all later at a stop where buses do leave means that it was not renewed: unknown.
  `gtfs/stops.json` lists the stops nothing leaves from (`noDeparture`: the arrival
  platforms of the metro, the closed stops), where "no departure" is true. Without that
  list (the sisters) only the landmark tells.
- **The metro stations** (`scheduleOnly`) read the timetable alone, every 2 minutes, from
  the same half-hour cache.
- **The sisters share this code.** What differs is in `src/network.js`.

## The scenes "departure approaching"

Gladys compares an event only with the fields **stored in the scene**
(`server/lib/scene/scene.triggers.js`): a field added to a trigger later matches every
value in the scenes made before, `required` or not. So `departure_approaching` never
gets a new field that splits its events: it stays "tracked live", and the choice is on
`departure_approaching_tracking`. The metro stations, which the feed never has, always
started the first one by their timetable: they still do (`timetableOnly`,
src/scenes/triggers.js). `test/approaching.test.js` checks both.

## Conventions

- ES modules, Node >= 22, no runtime dependency besides the SDK. Do not add
  one without a strong reason (the 256 MB sandbox is why the GTFS-RT decoder is
  hand-written).
- Prettier decides formatting; ESLint decides the rest.
- Comments explain **why**, in full sentences, in English.
- Every user-visible string in the manifest, actions and widgets is bilingual
  (`{ en, fr }`); text features follow the `language` setting.
- **External ids, feature keys, manifest keys are forever**: Gladys keys the
  devices, their history, the scenes and the dashboards on them. The line ids
  of `src/network.js` (`tram_2`, `tram_3`, `tram_5`, `tram_8`, `tram_14`,
  `tram_19`) are feature keys.
- **Features follow the core model.** Every feature has a numeric `min` and
  `max` (0/0 for text, `src/devices/featureRange.js`), `read_only` and
  `has_feedback`: Gladys answers HTTP 422 otherwise
  (`test/helpers/coreFeature.js` checks every device kind). Every device
  carries `poll_frequency` and `should_poll: true`: Gladys 5.3 polls them,
  and `src/devices/refreshLoop.js` covers the devices created before.
- **Created devices** are rebuilt from their params (`stop_code`, `routes`,
  `station_id`): never rename those params.
- **Versions belong to the Release workflow**: never edit `version` in
  `package.json` / the manifest, nor the `docker_image` tag, by hand.
- **Changelog**: every user-visible change adds a line under
  `## [Unreleased]` in `CHANGELOG.md`.
- **Never commit a personal stop**: use network landmarks in examples and
  tests (70042 Argentina, with the 40 and the 64; 30945 Pza Venezia; 20389
  Colosseo (MB); 80725 Termini (MA-MB-FS), with the trams 5 and 14; AD12, the
  metro at Termini; 81153 Flaminio, the tram 2, as the house).
- Tests never touch the network: `test/helpers/stubFetch.js` routes `fetch`.
  They do read the real `gtfs/` table: a regeneration that drops a landmark
  shows there.

## Roadmap ideas

- Vehicle positions (`rome_rtgtfs_vehicle_positions_feed.pb`), if a "where is
  my bus" feature is wanted.
- Metro lines on the lines device, once the alerts feed is seen naming them.
- Port the guards of `src/api/http.js` and `src/configLoader.js` to the
  sister repositories.
- Ask the Transitous team for an explicit OK before the integration gets many
  users (their policy asks to be contacted for heavy use).
- Screenshots in the user documentation.
