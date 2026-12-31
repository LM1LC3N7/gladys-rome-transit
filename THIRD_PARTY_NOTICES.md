# Third-party notices

Rome Transit for Gladys (gladys-rome-transit)
Copyright 2026 the gladys-rome-transit contributors, Apache License 2.0
(see LICENSE).

## Code

This product includes software adapted from:

- gladys-transport-commun-lyonnais
  (https://github.com/prohand/gladys-transport-commun-lyonnais), licensed
  under the Apache License 2.0: src/devices/pollSchedule.js, stateCache.js,
  readings.js, featureRange.js, publish.js, refreshLoop.js, and the
  structure of index.js, src/devices/index.js, src/scenes/ and src/widgets/.
- integration-template-js
  (https://github.com/GladysAssistant/integration-template-js), licensed
  under the Apache License 2.0: the GitHub workflows, the release script, the
  Dockerfile and the lint configuration.
- gladys-adelaide-metro (https://github.com/LM1LC3N7/gladys-adelaide-metro),
  gladys-hamilton-transit, gladys-mississauga-transit, gladys-stm and their
  sister integrations, licensed under the Apache License 2.0: the rest of the
  code.

The only runtime dependency, @gladysassistant/integration-sdk, is licensed
under the Apache License 2.0.

## Data

This product includes data derived from the static GTFS of the public
transport of Rome (gtfs/stops.json, gtfs/routes.json, gtfs/quiet.json).

Source: Roma Capitale – Roma Servizi per la Mobilità, "Dati del Trasporto
Pubblico (GTFS) del Comune di Roma", published on dati.comune.roma.it
(https://dati.comune.roma.it/catalog/dataset/c_h501-d-9000) and on the Roma
Mobilità open data page
(https://romamobilita.it/sistemi-e-tecnologie/open-data/).

Licence: Creative Commons Attribution-ShareAlike 4.0 International
(CC BY-SA 4.0), https://creativecommons.org/licenses/by-sa/4.0/

Changes made: the stop table keeps the stop code, name (written in mixed
case), position and GTFS stop_id of each stop, marks the stops only the metro
serves, keeps the short name of each route, and lists the days without any
departure. The stop table (gtfs/stops.json, gtfs/routes.json, gtfs/quiet.json) is an adaptation of the data and is
licensed under the same licence, CC BY-SA 4.0; the "terms" field of each file
says so. At run time, alert texts are folded on one line. The data are
provided "as is", without warranty: Roma Mobilità gives them as a travel aid
only, they may be incomplete and may not show the real state of the service.
Their use here does not imply that Roma Capitale, Roma Servizi per la
Mobilità or Atac participates in, sponsors, approves or endorses this
software.

Data sources read at run time (not distributed with this software):

- GTFS-Realtime trip updates and service alerts
  (https://romamobilita.it/sites/default/files/rome_rtgtfs_trip_updates_feed.pb,
  https://romamobilita.it/sites/default/files/rome_rtgtfs_service_alerts_feed.pb),
  under the same licence;
- Transitous (https://transitous.org/sources/), community routing service
  built on the same timetables and OpenStreetMap (© OpenStreetMap
  contributors, ODbL).

## Trademarks

Atac, Roma Mobilità and their logos are or may be trademarks of their owners
(Atac S.p.A., Roma Servizi per la Mobilità S.r.l., Roma Capitale); this
integration is unofficial, not affiliated with nor endorsed by them. No logo
is used, and no brand names anything the integration shows.
