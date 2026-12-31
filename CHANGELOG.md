# Changelog

All notable changes to this integration are documented in this file. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project
uses [semantic versioning](https://semver.org/).

Describe each change under `## [Unreleased]` as you make it. The Release
workflow moves that section under the version it ships, and the section becomes
the notes of the version's GitHub Release.

## [Unreleased]

## [0.1.3] - 2026-12-31

### Fixed

- The lines left without any data show "Unknown" after about 3 minutes, three failed reads in a row
  at least; it was after three failed reads, two minutes when the refresh interval is 60 seconds. A
  stop without its timetable either shows 999 after about 7 minutes (6 before).
- "Line status changed" starts, once, for a line that went down or came back while the network was
  not answering, or while its alerts were too old, at the first good read. Such an event was lost
  after three failed reads, or as soon as the alerts were too old.
- Values Gladys refuses (it is restarting) are no longer taken for a failure of the network.

## [0.1.2] - 2026-12-31

### Security

- `ws` 8.23.4 in the lock (GHSA-rx28-c24h-x234, memory exhaustion through retained buffers;
  dependency of the integration SDK).

### Added

- The timetable (Transitous) completes the real time: the buses and trams the feed does
  not announce are listed too, marked "~". A stop no longer says "no departure" (999)
  when one is due: 999 now means no departure, neither tracked nor scheduled. Each stop
  asks Transitous once every half hour.
- Scene trigger "Departure approaching (choice)": the choice of the departures that
  count, tracked live only or also scheduled. The scenes made with "Departure
  approaching" keep working unchanged: the buses and trams tracked live, the metro by its
  timetable.
- Scene variables "Tracked live (yes/no)" and "Tracked or scheduled", for both
  triggers and for "Read the next departures", which also gets "Following one tracked
  live".
- When the real time is refused or down, the timetable takes over for the buses and the trams,
  marked "~", with "real time unavailable" in the summary, the widget, the scene action
  and the status line. "Departure approaching" stays "tracked live only"; "Departure
  approaching (choice)" accepts these departures with "Also scheduled, not tracked".

### Changed

- Stop list of December 30: 14 stops added, 5 renamed, none removed.
- "Read the next departures", the widget and the devices give a scheduled departure
  when no tracked vehicle comes before it. The action fails when the list may miss the
  route asked for, instead of answering "0 departure".
- "Departure approaching" starts once per passage of a vehicle and number of minutes, even
  when the estimate swings (a loop that comes back starts it again); never for a vehicle
  already gone. An event Gladys refuses is sent once more.
- The feed is empty for about an hour every night, while the night buses run: after 5
  minutes the timetable alone shows, instead of "no data".
- The answers of the scene actions that fail are in the language of the integration, and never a
  bare HTTP status.

### Fixed

- "No departure" (999) at a stop where a bus was due within the hour.
- Around midnight, the feed gives some times a whole day off: these buses were missing
  from the list. They are set on the right day.
- A vehicle ending its trip at the stop was listed as a departure.
- A timetable that does not answer or does not cover today is said: "(incomplete
  list)", or "departures unknown".
- The logs hold neither the name of the house nor those of the stops.
- Requests failing together no longer double the pause of a source each time.
- An anti-robot page in front of the feeds (a redirect to another host, HTTP 477) counts as
  a refusal: it is never followed, the integration says that the network refuses the
  access, and tries again about once an hour instead of once a minute.
- A stop whose timetable has come to its end (the metro from January 1, 2027) says that the
  departures are unknown, instead of "no departure".
- A delay that contradicts the timetable (wrong in the feed) is no longer shown.

## [0.1.1] - 2026-12-20

### Added

- First version, derived from gladys-adelaide-metro (the code base shared with
  gladys-hamilton-transit, gladys-mississauga-transit, gladys-stm and the other
  networks).
- Next departures of every Rome bus and tram stop, in real time, without any
  key or account (open GTFS-Realtime trip updates of Roma Mobilità), read at
  most once a minute (the feed is rebuilt about every minute). The metro
  stations, which have no real time, show the timetable (Transitous).
- Status of the six tram lines (2, 3, 5, 8, 14, 19), from the open service
  alerts, read at most every 5 minutes; a header older than 20 minutes or in
  the future makes every line unknown.
- The closest stops suggested from the house location; stop search by name
  or number, in the stop list shipped with the image (route names keep their
  zeros: "05" and "5" are two lines).
- A web page served in place of a feed (moved or withdrawn) is an error,
  never "no departure" nor "Normal".
- Attribution of the CC BY-SA 4.0 data in the status line and the docs.
- A tram line also covers its variants and replacement buses of the route
  table (`19L`, `19NAV`, `19BUS`, `3L`, `3NAV`, `8BUS`…): an alert naming
  them no longer leaves the tram "Normal".
- A trip updates file without any trip, while the timetable expects
  departures within the hour, is a failed read (last good read for 5 minutes,
  then the outage), never "no departure" at every stop.
- A withdrawn feed (HTTP 404, 410) says so and is asked again after 10
  minutes, growing to an hour; a refused one (403) pauses like a 429.
- The feeds are read with `If-Modified-Since` (304: the copy kept); the data
  volume (~0.4-0.5 GB a day) is said in the docs.
- Metro boards ask Transitous for 30 departures (a station answers for all its
  platforms); a Transitous failure names Transitous.
- A web page with a byte order mark is told from a feed; a feed whose header
  is 60 bytes long is no longer at risk of reading as a page.
- The 16 stops marked out of service in the archive ("Non Attiva",
  "Temporaneamente Soppressa") are left out of the stop list; double spaces
  in names folded.
- A route Transitous names outside the stop list keeps its leading zeros.
- Dashboard widgets, scene triggers and scene actions.
- A pause per source after a 429, a 5xx or no answer (1 minute doubling up to
  6 hours, `Retry-After` kept), saved in `/data`; bounded response bodies; the
  configuration read again on `connected` until Gladys answers.

[Unreleased]: https://github.com/LM1LC3N7/gladys-rome-transit/compare/v0.1.3...HEAD
[0.1.3]: https://github.com/LM1LC3N7/gladys-rome-transit/compare/v0.1.2...v0.1.3
[0.1.2]: https://github.com/LM1LC3N7/gladys-rome-transit/compare/v0.1.1...v0.1.2
[0.1.1]: https://github.com/LM1LC3N7/gladys-rome-transit/releases/tag/v0.1.1
