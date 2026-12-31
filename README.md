# Rome Transit for Gladys

External integration for [Gladys Assistant](https://gladysassistant.com) that
brings the public transport of Rome (Italy) into your smart home, from the
open data of Roma Capitale:

- **next bus and tram departures** for every stop, in real time, completed with
  the timetable, and the **timetable of the metro** stations (the metro has no
  real time in the open feed);
- **status of the six tram lines** (2, 3, 5, 8, 14, 19), from the open
  service alerts (written in Italian).

**Nothing to configure, no key, no account:** the integration reads the
location of the house from Gladys and offers the closest stops in the
Discover tab, named the way people know them: "Rome – Argentina", with
the routes that call there and their direction.

**Unofficial**: not affiliated with, nor endorsed by, Roma Capitale, Roma
Servizi per la Mobilità, Atac S.p.A. or the Roma TPL operators. Atac, Roma
Mobilità and their logos are or may be trademarks of their owners; no logo is
used, and no brand names anything the integration shows (store entry,
devices, widgets, messages): they only name the source of the data.

**Data**: Roma Capitale – Roma Servizi per la Mobilità, licensed under
[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)
([dati.comune.roma.it](https://dati.comune.roma.it/catalog/dataset/c_h501-d-9000),
[romamobilita.it open data](https://romamobilita.it/sistemi-e-tecnologie/open-data/)).
Roma Mobilità gives these data as a travel aid only: they may be incomplete
and may not show the real state of the service.

User documentation: [français](docs/fr.md) · [English](docs/en.md).

## What you get in Gladys

| Kind                  | Content                                                                                              |
| --------------------- | ---------------------------------------------------------------------------------------------------- |
| Devices               | one per stop (minutes to wait, route, summary), one for the tram lines (status + message)            |
| Dashboard widgets     | departures board, tram line status                                                                   |
| Scene triggers        | departure approaching (1–15 min), tracked live or also scheduled, line disrupted / restored / notice |
| Scene actions         | read the next departures of a stop, read the status of a line                                        |
| Configuration buttons | find a stop by name                                                                                  |

Requires Gladys **5.3.0** or later.

## How it works

- **The stop table** (`gtfs/stops.json`, `gtfs/routes.json`) is generated
  from the static GTFS (`romamobilita.it/sites/default/files/rome_static_gtfs.zip`)
  by `npm run update-stops` and ships with the image. It answers the stop
  search and the "near my home" suggestions without any request. A stop is
  known by the number of its sign (`stop_code`, the same as the `stop_id` of
  the feeds; the metro stations have codes such as `AD12`). Every agency of
  the archive (Atac and the Roma TPL companies) is kept. Route names keep
  their zeros: "05" and "5" are two lines.
- **Departures**: the GTFS-Realtime trip updates
  (`rome_rtgtfs_trip_updates_feed.pb`, open, no key), read once a minute for
  every watched stop at once (never under 60 s: the feed is rebuilt about
  every minute), completed with the timetable of each stop from
  [Transitous](https://transitous.org/sources/), asked once every half hour. A stop
  only the metro serves shows the timetable alone.
- **Tram line status**: the GTFS-Realtime service alerts
  (`rome_rtgtfs_service_alerts_feed.pb`), every 5 minutes (rebuilt every 5
  minutes). A header older than 20 minutes, or ahead of now, makes every line
  unknown.
- **A feed withdrawn**: the data may be withdrawn by its publisher. A missing
  file, an error or a web page in place of a feed is never "no departure" nor
  "Normal": after 3 failed reads or 5 minutes, the devices show unknown values
  and the status line says it. When the timetable is missing, the board says that it is
  incomplete.
- **Directions and stop descriptions**: [Transitous](https://transitous.org/sources/).
- **Politeness**: a User-Agent naming the integration, one read of each feed
  per interval whatever the number of stops, bodies bounded (8 MB), and a
  pause per source after a 429, a 5xx or no answer (1 minute doubling up to
  6 hours, `Retry-After` kept), saved in `/data/pauses.json`.

## Development

```bash
npm install
npm test               # node --test, no network access
npm run lint           # ESLint
npm run format:check   # Prettier, as the CI runs it
npm run update-stops   # regenerate gtfs/ from the static GTFS
node scripts/mutants.mjs   # the mutants of scripts/mutants.json, each must fail a test
npx github:GladysAssistant/integration-store .   # store admission checks
```

The project follows the official
[integration template](https://github.com/GladysAssistant/integration-template-js):
Node 22+, ES modules, the Gladys SDK as the only runtime dependency, a Docker
image published to GHCR by the Release workflow. It shares its code with
[gladys-adelaide-metro](https://github.com/LM1LC3N7/gladys-adelaide-metro),
[gladys-hamilton-transit](https://github.com/LM1LC3N7/gladys-hamilton-transit),
[gladys-mississauga-transit](https://github.com/LM1LC3N7/gladys-mississauga-transit),
[gladys-stm](https://github.com/LM1LC3N7/gladys-stm) and the other networks of
the family: the network lives in `src/network.js`. See [CLAUDE.md](CLAUDE.md)
for the architecture and the conventions.

### Publishing a version

1. In GitHub: **Actions → Release → Run workflow**. It bumps the version
   everywhere, rolls the changelog, tags, builds the multi-arch image
   (`linux/amd64`, `linux/arm64`) and creates the GitHub Release.
2. The first time only: make the GHCR package **public**
   (`github.com/LM1LC3N7/gladys-rome-transit/pkgs/container/gladys-rome-transit`
   → Package settings → Change visibility). The store refuses an image it
   cannot pull.
3. Add the topic `gladys-assistant-integration` to the repository: the store
   indexer picks the integration up within the hour.

## Data and licences

- Stop list, real time and alerts: Roma Capitale – Roma Servizi per la
  Mobilità, published on
  [dati.comune.roma.it](https://dati.comune.roma.it/catalog/dataset/c_h501-d-9000)
  ("Dati del Trasporto Pubblico (GTFS) del Comune di Roma") and on the
  [Roma Mobilità open data page](https://romamobilita.it/sistemi-e-tecnologie/open-data/),
  under the Creative Commons Attribution-ShareAlike 4.0 licence, CC BY-SA 4.0
  (https://creativecommons.org/licenses/by-sa/4.0/). Changes made: the stop
  list keeps the codes, names (written in mixed case), positions and stop_ids
  of the stops and the short names of the routes, and marks the stops only the
  metro serves; alert texts are folded on one line. The stop list
  (`gtfs/stops.json`, `gtfs/routes.json`, `gtfs/quiet.json`) is shared under the same licence,
  CC BY-SA 4.0. Provided "as is", without warranty; no endorsement implied.
- Atac, Roma Mobilità and their logos are or may be trademarks of their
  owners; this integration is unofficial, not affiliated with nor endorsed by
  them.
- Timetable, directions and stop descriptions: [Transitous](https://transitous.org/sources/)
  (free community service; the integration sends a User-Agent naming it, asks
  for the timetable of a stop every half hour, and caches every description for
  a day).
- Code: Apache License 2.0. Parts of `src/devices/` are adapted from
  [prohand/gladys-transport-commun-lyonnais](https://github.com/prohand/gladys-transport-commun-lyonnais)
  (Apache-2.0), see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
