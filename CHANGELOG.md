# Changelog

All notable changes to this integration are documented in this file. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project
uses [semantic versioning](https://semver.org/).

Describe each change under `## [Unreleased]` as you make it. The Release
workflow moves that section under the version it ships, and the section becomes
the notes of the version's GitHub Release.

## [Unreleased]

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
- Dashboard widgets, scene triggers and scene actions.
- A pause per source after a 429, a 5xx or no answer (1 minute doubling up to
  6 hours, `Retry-After` kept), saved in `/data`; bounded response bodies; the
  configuration read again on `connected` until Gladys answers.

[Unreleased]: https://github.com/LM1LC3N7/gladys-rome-transit/commits/main
