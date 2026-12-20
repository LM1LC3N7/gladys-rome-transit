# Changelog

All notable changes to this integration are documented in this file. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project
uses [semantic versioning](https://semver.org/).

Describe each change under `## [Unreleased]` as you make it. The Release
workflow moves that section under the version it ships, and the section becomes
the notes of the version's GitHub Release.

## [Unreleased]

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

[Unreleased]: https://github.com/LM1LC3N7/gladys-rome-transit/compare/v0.1.1...HEAD
[0.1.1]: https://github.com/LM1LC3N7/gladys-rome-transit/releases/tag/v0.1.1
