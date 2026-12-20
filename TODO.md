# TODO

## Decisions

- **Version 0.1.0** set by hand in package.json, the lock, the manifest and
  `docker_image` (first release; the Release workflow takes over after).
  SDK `^0.16.1` (latest on npm, checked 2026-12-19 for the lot). No version
  is written in `src/` nor in a test: the User-Agent reads package.json.
- **Base**: gladys-adelaide-metro (lot 31, published, reviewed APPROVED r3),
  copied whole: it is the newest sister and already carries the lessons of
  gladys-hamilton-transit and gladys-mississauga-transit (outage after 3
  failed reads or 5 minutes, empty / headerless / stale alerts never
  "Normal", growing pause per source after 429/5xx with `Retry-After`, bounded
  bodies, monotonic clock, category `transport`, the brand kept out of the
  shown names) and of the lot 31 (every stop_id of the real time matched to
  the table, an error, empty or JSON answer never "no departure"). The
  neighbour named by the lot, gladys-hamilton-transit, reads its route table
  at run time because the HSR renumbers its route_ids; Rome does not (route_id
  = short name, stop_id = stop code) and its archive is 68.6 MB (too much for
  the 256 MB container): no run-time archive here. The template's dead code
  (camera, light, plug, motionSensor, switchDevice, weatherStation, the
  template scenes, widgets and weather, and their tests) is gone.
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
  reads or 5 minutes (outage path), never old values nor "no departure" /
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
- **Stop codes = stop_ids** (8,348, 3 to 5 digits; the metro stations have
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

## Open questions for Louis

- Metro on the lines device: left out (no metro alert seen in the feed on
  2026-12-20). To add once a metro alert is seen in the feed (route_id MEA…),
  as new line ids `metro_a`, `metro_b`, `metro_b1`, `metro_c`.

## Next

- Mutants: `scripts/mutants.json` (the shared ones and the Rome additions).
  Run them again after a change of a guard.
- Not verified: a full day of polling against the live feeds (rush hour,
  night buses, the metro at midday: re-check that no metro trip ever comes in
  the TripUpdates); an alert naming a tram with a real disruption effect.
- Vehicle positions (`rome_rtgtfs_vehicle_positions_feed.pb`) if a "where is
  my bus" feature is wanted.
