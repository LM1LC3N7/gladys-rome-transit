// -----------------------------------------------------------------------------
// Regenerate gtfs/stops.json, gtfs/routes.json and gtfs/quiet.json from the
// operator's static GTFS (`npm run update-stops`).
//
// Why a table shipped with the image rather than a lookup at run time: the
// number riders know is the stop CODE written on the sign ("Stop #50040"),
// while every feed — the real-time one, Transitous — speaks GTFS stop_id, an
// internal number. Nothing keyless answers "which stop_id is code 50040", and
// the static GTFS is a 16 to 70 MB archive: too much to download in a 256 MB
// container to read a 2 MB file out of it. The table also makes the stop
// search and the "near my home" suggestions instant and free of any request.
//
// Run this script before a release when the operator adds stops (a code missing
// from the table is reported to the user as unknown). The key of a stop is the id
// of the devices of the users: a stop already in the table keeps it, whatever the
// operator does of its code (another network gave new ones to nearly all its stops
// in one GTFS), and stays when the GTFS has it no more. A platform added to a station
// joins it.
//
// `npm run update-stops -- <file>` reads an archive already downloaded.
//
// No dependency: the archive is read with a minimal ZIP reader (central
// directory + raw inflate, both in node:zlib's reach) and a CSV parser that
// handles the quoted fields of GTFS.
// -----------------------------------------------------------------------------

import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createInflateRaw, inflateRawSync } from 'node:zlib';
import { Readable } from 'node:stream';
import { NETWORK } from '../src/network.js';
import { request } from '../src/api/http.js';

/**
 * The files of a ZIP archive, by name, read on demand.
 * @param {Buffer} zip
 * @returns {Map<string, (() => Buffer) & { stream: () => import('node:stream').Readable }>}
 */
export function zipEntries(zip) {
  // The End Of Central Directory record closes the archive; a comment (up to
  // 64 KB) may follow it, hence the backward scan.
  let eocd = -1;
  for (let pos = zip.length - 22; pos >= Math.max(0, zip.length - 22 - 65_535); pos -= 1) {
    if (zip.readUInt32LE(pos) === 0x06054b50) {
      eocd = pos;
      break;
    }
  }
  if (eocd === -1) throw new Error('Not a ZIP archive (no end of central directory)');
  const count = zip.readUInt16LE(eocd + 10);
  let pos = zip.readUInt32LE(eocd + 16);
  const entries = new Map();
  for (let index = 0; index < count; index += 1) {
    if (zip.readUInt32LE(pos) !== 0x02014b50) throw new Error('Corrupt central directory');
    const method = zip.readUInt16LE(pos + 10);
    const compressedSize = zip.readUInt32LE(pos + 20);
    const nameLength = zip.readUInt16LE(pos + 28);
    const extraLength = zip.readUInt16LE(pos + 30);
    const commentLength = zip.readUInt16LE(pos + 32);
    const localOffset = zip.readUInt32LE(pos + 42);
    const name = zip.toString('utf8', pos + 46, pos + 46 + nameLength);
    const raw = () => {
      const dataStart =
        localOffset + 30 + zip.readUInt16LE(localOffset + 26) + zip.readUInt16LE(localOffset + 28);
      return zip.subarray(dataStart, dataStart + compressedSize);
    };
    const read = () => {
      if (method === 0) return raw();
      if (method === 8) return inflateRawSync(raw());
      throw new Error(`${name}: unsupported ZIP compression method ${method}`);
    };
    // The big file (stop_times.txt: 363 MB inflated in Rome) is read as a
    // stream: a string that long would not even fit in V8.
    read.stream = () => {
      if (method === 0) return Readable.from([raw()]);
      if (method === 8) return Readable.from([raw()]).pipe(createInflateRaw());
      throw new Error(`${name}: unsupported ZIP compression method ${method}`);
    };
    entries.set(name, read);
    pos += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

/**
 * Rows of a CSV file as objects keyed by the header. Handles quoted fields,
 * doubled quotes and a UTF-8 byte order mark.
 * @param {string} text
 * @returns {Record<string, string>[]}
 */
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  const source = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < source.length; i += 1) {
    const char = source[i];
    if (quoted) {
      if (char === '"' && source[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        field += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === ',') {
      row.push(field);
      field = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && source[i + 1] === '\n') i += 1;
      row.push(field);
      field = '';
      if (row.some((value) => value !== '')) rows.push(row);
      row = [];
    } else {
      field += char;
    }
  }
  row.push(field);
  if (row.some((value) => value !== '')) rows.push(row);
  const [header = [], ...data] = rows;
  const keys = header.map((key) => key.trim());
  return data.map((values) =>
    Object.fromEntries(keys.map((key, index) => [key, (values[index] ?? '').trim()])),
  );
}

/**
 * The route label riders use: the short name without its leading zeros
 * (TransLink publishes "099" for the 99), else the long name ("Canada Line").
 * @param {Record<string, string>} route
 */
export function routeLabel(route) {
  // A network may name some routes its own way (YRT: "Viva Blue").
  const own = NETWORK.gtfs.routeLabel?.(route);
  if (own) return own;
  const short = (route.route_short_name ?? '').replace(/^0+(?=.)/, '');
  return short || route.route_long_name || route.route_id;
}

/**
 * The stop_id behind the one a GTFS made of two services gives a stop whose
 * description changed in between: "1312_merged_2244237" and "1312_merged_2244243"
 * are the 1312 of the real-time feed.
 */
const ownId = (id) => id.replace(/_merged_\d+$/, '');

/** A row that is a stop or a platform, neither a station nor one of its entrances. */
const isStop = (row) => ['', '0'].includes(row.location_type ?? '');
const isStation = (row) => row.location_type === '1';

/**
 * The stop table: one entry per stop.
 *
 * A code may cover several GTFS stops: the platforms of a station share the
 * station's code at OC Transpo, and a station row (location_type 1) stands
 * for its platforms. `ids` lists every stop_id the real-time feed may use for
 * the code; `query` the ids to ask Transitous (the station when there is
 * one: Transitous answers for a station with the departures of its platforms).
 * A platform with a code of its own is a stop too, next to its station.
 *
 * Several stops of one code with no station nor common parent are not one place:
 * each gets the key `<code>-<stop_id>`, and `shared` lists the keys behind the code.
 *
 * A 7th element, 1, marks a code whose every stop_id is in `scheduleOnly`:
 * the real-time feed leaves it out, its departures are the timetable.
 *
 * @param {Record<string, string>[]} rows of stops.txt
 * @param {(row: Record<string, string>) => string} stopName
 * @param {Set<string>} [scheduleOnly] stop_ids the real-time feed leaves out
 * @param {{ stops: (string | number | string[])[][], shared?: Record<string, string[]> }}
 *   [known] the table as it is: its stops keep their key, found by their stop_ids
 * @returns {{ stops: (string | number | string[])[][], shared: Record<string, string[]> }}
 *   stops: [key, name, lat, lon, ids, query, scheduleOnly?]
 */
export function buildStops(rows, stopName, scheduleOnly = new Set(), known = { stops: [] }) {
  const children = new Map();
  for (const row of rows) {
    // A station stands for its platforms (location_type 0), not for its
    // entrances (2): only a platform has departures.
    if (!row.parent_station || !isStop(row)) continue;
    children.set(row.parent_station, [...(children.get(row.parent_station) ?? []), row.stop_id]);
  }
  /** The stop_ids of some rows, with the platforms of the stations among them. */
  const idsOf = (group) =>
    group.flatMap((row) => [
      row.stop_id,
      ...(isStation(row) ? (children.get(row.stop_id) ?? []) : []),
    ]);

  const shared = Object.fromEntries(
    Object.entries(known.shared ?? {}).map(([code, keys]) => [code, [...keys]]),
  );
  const entryOf = (key, main, ids, query) => {
    const entry = [
      key,
      stopName(main),
      Number(Number(main.stop_lat).toFixed(6)),
      Number(Number(main.stop_lon).toFixed(6)),
      ids,
      query,
    ];
    if (ids.every((id) => scheduleOnly.has(id))) entry.push(1);
    return entry;
  };

  const byOwnId = new Map();
  for (const row of rows) {
    byOwnId.set(ownId(row.stop_id), [...(byOwnId.get(ownId(row.stop_id)) ?? []), row]);
  }
  const knownKeys = new Set(known.stops.map(([key]) => key));
  /** The stop_ids that need no entry of their own. */
  const placed = new Set();
  const stops = known.stops.map((old) => {
    const [key, , , , ids, query] = old;
    const code = key.split('-')[0];
    const all = [...new Set(ids.map(ownId))].flatMap((id) => byOwnId.get(id) ?? []);
    const stations = all.filter(isStation).map((row) => row.stop_id);
    const isPlatform = (row) => isStop(row) && stations.length > 0;
    // A platform given to another station leaves this one.
    const found = all.filter((row) => !isPlatform(row) || stations.includes(row.parent_station));
    if (found.length === 0) return old;
    // A platform added under the code of its station, or of the platforms next to it.
    const parents = new Set([...stations, ...found.map((row) => row.parent_station)]);
    parents.delete('');
    const added = (parents.size > 0 ? rows : []).filter(
      (row) => isStop(row) && row.stop_code === code && parents.has(row.parent_station),
    );
    for (const row of [...found, ...added]) {
      // A platform of a station with a code of its own is a stop too.
      if (!isPlatform(row) || !row.stop_code || row.stop_code === code) placed.add(row.stop_id);
    }
    // The description the key comes from, when the GTFS has several.
    const main = found.find((row) => row.stop_code === code) ?? found[0];
    const given = idsOf([...found, ...added]);
    const kept = ids.filter((id) => id === ownId(id) && !all.some((row) => row.stop_id === id));
    // The feed says "1312", Transitous one or the other of the merged ids, whichever
    // is asked. A parent without a code of its own may be asked too.
    return entryOf(
      key,
      main,
      [...new Set([...kept, ...given])],
      query.every((id) => given.includes(id) || parents.has(id)) ? query : [main.stop_id],
    );
  });

  const byCode = new Map();
  for (const row of rows) {
    // Entrances, generic nodes and boarding areas have no departures.
    if (placed.has(row.stop_id) || !row.stop_code || !(isStop(row) || isStation(row))) continue;
    byCode.set(row.stop_code, [...(byCode.get(row.stop_code) ?? []), row]);
  }
  for (const [code, group] of byCode) {
    const station = group.find(isStation);
    const parents = new Set(group.map((row) => row.parent_station));
    const oneParent = parents.size === 1 && !parents.has('') && !parents.has(undefined);
    // A code of the table is not given to another stop.
    const taken = knownKeys.has(code) || Object.hasOwn(shared, code);
    if (!taken && (group.length === 1 || station || oneParent)) {
      const ids = [...new Set(idsOf(group))];
      const query = station ? [station.stop_id] : group.length > 1 ? [...parents] : ids;
      stops.push(entryOf(code, station ?? group[0], ids, query));
      continue;
    }
    shared[code] ??= [];
    for (const row of group) {
      const key = `${code}-${row.stop_id}`;
      shared[code].push(key);
      stops.push(entryOf(key, row, [...new Set(idsOf([row]))], [row.stop_id]));
    }
  }
  const byKey = (a, b) => a.localeCompare(b, 'en', { numeric: true });
  return {
    stops: stops.sort((a, b) => byKey(a[0], b[0])),
    shared: Object.fromEntries(Object.entries(shared).sort(([a], [b]) => byKey(a, b))),
  };
}

/**
 * The route table: route_id → label, plus the short name → label when no
 * route_id takes it. Calgary Transit versions its route_ids ("201-20786",
 * "201-20801" are the Red Line of two service periods) while its real-time
 * feeds name the route by its short name ("201").
 * A route of the table that the GTFS has no more keeps its label: a tram line leaves it
 * for the time of the works (5, 14 and 19 in the GTFS of 2026-12-30), and comes back.
 * @param {Record<string, string>[]} rows routes.txt
 * @param {Record<string, string>} [known] the table as it is
 * @returns {Record<string, string>}
 */
export function buildRoutes(rows, known = {}) {
  const routes = new Map(rows.map((route) => [route.route_id, routeLabel(route)]));
  for (const route of rows) {
    const short = route.route_short_name ?? '';
    if (short && !routes.has(short)) routes.set(short, routeLabel(route));
  }
  for (const [id, label] of Object.entries(known)) if (!routes.has(id)) routes.set(id, label);
  return Object.fromEntries(
    [...routes].sort(([a], [b]) => a.localeCompare(b, 'en', { numeric: true })),
  );
}

/**
 * The lines of a text stream, one by one, without holding the whole text.
 * @param {AsyncIterable<Buffer | string> | string} stream
 * @returns {AsyncGenerator<string>}
 */
export async function* lines(stream) {
  let rest = '';
  const decoder = new TextDecoder();
  for await (const chunk of typeof stream === 'string' ? [stream] : stream) {
    rest += typeof chunk === 'string' ? chunk : decoder.decode(chunk, { stream: true });
    let end = rest.indexOf('\n');
    let start = 0;
    while (end !== -1) {
      yield rest.slice(start, end).replace(/\r$/, '');
      start = end + 1;
      end = rest.indexOf('\n', start);
    }
    rest = rest.slice(start);
  }
  rest += decoder.decode();
  if (rest) yield rest.replace(/\r$/, '');
}

/**
 * The stop_ids served by the trips of some routes. stop_times.txt is the big
 * file of a GTFS (363 MB in Rome): it is scanned line by line from a stream
 * rather than parsed into objects, which would take gigabytes. Its fields are
 * never quoted in practice; a quoted line would only be missed, not misread.
 *
 * @param {string} trips the text of trips.txt
 * @param {AsyncIterable<Buffer | string> | string} stopTimes the stream of stop_times.txt
 * @param {string[]} routeIds
 * @returns {Promise<Set<string>>}
 */
export async function stopsServedOnlyBy(trips, stopTimes, routeIds) {
  const routes = new Set(routeIds);
  const tripRoute = new Map(parseCsv(trips).map((trip) => [trip.trip_id, trip.route_id]));
  let tripColumn = -1;
  let stopColumn = -1;
  let header = true;
  const inside = new Set();
  const outside = new Set();
  for await (const line of lines(stopTimes)) {
    if (header) {
      const keys = line
        .replace(/^\uFEFF/, '')
        .split(',')
        .map((key) => key.trim());
      tripColumn = keys.indexOf('trip_id');
      stopColumn = keys.indexOf('stop_id');
      header = false;
      continue;
    }
    if (!line) continue;
    const fields = line.split(',');
    const stop = fields[stopColumn];
    (routes.has(tripRoute.get(fields[tripColumn])) ? inside : outside).add(stop);
  }
  return new Set([...inside].filter((stop) => !outside.has(stop)));
}

/**
 * The stop_ids some trip leaves from: called at before its last stop, not to alight
 * only. Scanned as in `stopsServedOnlyBy`, the stops of a trip in order (as every GTFS
 * read here has them).
 * @param {AsyncIterable<Buffer | string> | string} stopTimes the stream of stop_times.txt
 * @returns {Promise<{ departed: Set<string>, served: Set<string> }>} `served`: called at
 */
export async function stopsWithDepartures(stopTimes) {
  let columns;
  let last = [];
  const departed = new Set();
  const served = new Set();
  for await (const line of lines(stopTimes)) {
    if (!columns) {
      const keys = line
        .replace(/^\uFEFF/, '')
        .split(',')
        .map((key) => key.trim());
      columns = ['trip_id', 'stop_id', 'pickup_type'].map((key) => keys.indexOf(key));
      continue;
    }
    if (!line) continue;
    const fields = line.split(',');
    const [trip, stop, pickup] = columns.map((column) => fields[column]);
    served.add(stop);
    if (last[0] === trip && last[2] !== '1') departed.add(last[1]);
    last = [trip, stop, pickup];
  }
  return { departed, served };
}

/**
 * The stops of the table without any departure in the GTFS: an empty timetable there is
 * no sign that it is not renewed (src/api/board.js). A stop that had one once is never
 * among them: a GTFS that comes without its line says nothing of it (the Rome metro, not
 * planned after 2026-12-31 in the GTFS of 2026-12-30).
 * @param {[string, string, number, number, string[]][]} stops
 * @param {Set<string>} departed `stopsWithDepartures`
 * @param {{ stops: [string][], noDeparture?: string[] }} [known] the table as it is
 * @returns {string[]} keys of the table
 */
export function buildNoDeparture(stops, departed, known) {
  const before = known?.noDeparture && new Set(known.noDeparture);
  const old = new Set(before ? known.stops.map(([key]) => key) : []);
  return stops
    .filter(([, , , , ids]) => !ids.some((id) => departed.has(id)))
    .map(([key]) => key)
    .filter((key) => !old.has(key) || before.has(key));
}

/**
 * The stops only the timetable knows, with those already so in the table that no trip of
 * this GTFS calls at: their line is missing from it, not come into the real time.
 * @param {Set<string>} scheduleOnly `stopsServedOnlyBy`
 * @param {Set<string>} served `stopsWithDepartures`
 * @param {{ stops: any[][] }} [known] the table as it is
 */
export function keepScheduleOnly(scheduleOnly, served, known) {
  const kept = (known?.stops ?? [])
    .filter((stop) => stop[6] === 1 && !stop[4].some((id) => served.has(id)))
    .flatMap((stop) => stop[4]);
  return new Set([...scheduleOnly, ...kept]);
}

const DAY_MS = 24 * 60 * 60_000;

/** "20261231" as the UTC noon of that day, in ms. */
const noonOf = (date) =>
  Date.UTC(Number(date.slice(0, 4)), Number(date.slice(4, 6)) - 1, Number(date.slice(6, 8)), 12);
const dateOf = (ms) => new Date(ms).toISOString().slice(0, 10).replaceAll('-', '');

/**
 * The moment the times of a day of service count from: 12 hours before its noon, as GTFS
 * says (not midnight, the days the clocks change).
 * @param {string} date "20261231"
 * @param {string} timeZone
 * @returns {number} ms
 */
function startOfService(date, timeZone) {
  const noon = noonOf(date);
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
  }).formatToParts(noon);
  const { year, month, day, hour, minute } = Object.fromEntries(
    parts.map(({ type, value }) => [type, Number(value)]),
  );
  const offset = Date.UTC(year, month - 1, day, hour, minute) - noon;
  return noon - offset - DAY_MS / 2;
}

/**
 * The periods without any departure on the whole network: from the last time of the day of
 * service before a day without service (it may be long after midnight) to the first one of
 * the day after. A day without service at either end of the GTFS is not one: nothing says
 * what comes before, or next.
 *
 * @param {{ calendar: Record<string, string>[], exceptions: Record<string, string>[],
 *   trips: string, stopTimes: AsyncIterable<Buffer | string> | string, timeZone: string }} gtfs the rows of calendar.txt and
 *   calendar_dates.txt, the texts of trips.txt and stop_times.txt (scanned line by line,
 *   see `stopsServedOnlyBy`)
 * @returns {{ until: string, periods: { days: string[], from: string, to: string }[] }}
 *   `until`: the last day of the GTFS
 */
export async function buildQuiet({ calendar, exceptions, trips, stopTimes, timeZone }) {
  const serviceOf = new Map(parseCsv(trips).map((trip) => [trip.trip_id, trip.service_id]));
  /** The first and last times of each service, in seconds. */
  const spans = new Map();
  let tripColumn;
  let timeColumns;
  for await (const line of lines(stopTimes)) {
    if (timeColumns === undefined) {
      const columns = line
        .replace(/^\uFEFF/, '')
        .split(',')
        .map((key) => key.trim());
      tripColumn = columns.indexOf('trip_id');
      timeColumns = ['arrival_time', 'departure_time'].map((key) => columns.indexOf(key));
      continue;
    }
    if (!line) continue;
    const fields = line.split(',');
    const service = serviceOf.get(fields[tripColumn].trim());
    for (const column of timeColumns) {
      // Only the stops between two timed ones come without a time.
      const [, hours, minutes, seconds] = /^\s*(\d+):(\d\d):(\d\d)\s*$/.exec(fields[column]) ?? [];
      if (service === undefined || hours === undefined) continue;
      const at = Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds);
      const [first, last] = spans.get(service) ?? [at, at];
      spans.set(service, [Math.min(first, at), Math.max(last, at)]);
    }
  }

  const added = exceptions.filter((row) => row.exception_type === '1').map((row) => row.date);
  const bounds = [...calendar.flatMap((row) => [row.start_date, row.end_date]), ...added].sort();
  const week = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  const days = [];
  for (let noon = noonOf(bounds[0]); noon <= noonOf(bounds.at(-1)); noon += DAY_MS) {
    const date = dateOf(noon);
    const services = new Set(
      calendar
        .filter(
          (row) =>
            row[week[new Date(noon).getUTCDay()]] === '1' &&
            row.start_date <= date &&
            date <= row.end_date,
        )
        .map((row) => row.service_id),
    );
    for (const row of exceptions) {
      if (row.date !== date) continue;
      if (row.exception_type === '1') services.add(row.service_id);
      else services.delete(row.service_id);
    }
    const times = [...services].flatMap((service) => spans.get(service) ?? []);
    const start = startOfService(date, timeZone);
    days.push({
      date,
      first: start + Math.min(...times) * 1000,
      last: start + Math.max(...times) * 1000,
      served: times.length > 0,
    });
  }

  const periods = [];
  for (const [index, { date, served }] of days.entries()) {
    if (served) continue;
    const before = days.slice(0, index).filter((day) => day.served);
    const after = days.slice(index).filter((day) => day.served);
    if (before.length === 0 || after.length === 0) continue;
    if (periods.at(-1)?.days.at(-1) === days[index - 1].date) {
      periods.at(-1).days.push(date);
      continue;
    }
    periods.push({
      days: [date],
      from: new Date(Math.max(...before.map(({ last }) => last))).toISOString(),
      to: new Date(Math.min(...after.map(({ first }) => first))).toISOString(),
    });
  }
  return { until: bounds.at(-1), periods };
}

async function main() {
  const { url, stopName } = NETWORK.gtfs;
  const file = process.argv[2];
  const download = async () => {
    console.log(`Downloading ${url}…`);
    const response = await request(url, { timeoutMs: 10 * 60_000 });
    if (!response.ok) throw new Error(`${url} answered HTTP ${response.status}`);
    return Buffer.from(await response.arrayBuffer());
  };
  const entries = zipEntries(file ? readFileSync(file) : await download());
  const textOf = (name) => {
    const entry = entries.get(name);
    if (!entry) throw new Error(`${name} missing from the archive`);
    return entry().toString('utf8');
  };
  const read = (name) => parseCsv(textOf(name));
  // stop_times.txt is the big file: streamed, once per use.
  const stopTimes = () => {
    const entry = entries.get('stop_times.txt');
    if (!entry) throw new Error('stop_times.txt missing from the archive');
    return entry.stream();
  };

  const generated = new Date().toISOString().slice(0, 10);
  const { departed, served } = await stopsWithDepartures(stopTimes());
  // A network may leave some stops out (Rome: those marked out of service).
  const keepStop = NETWORK.gtfs.keepStop ?? (() => true);
  const table = 'gtfs/stops.json';
  const known = existsSync(table) ? JSON.parse(readFileSync(table, 'utf8')) : undefined;
  const scheduleOnly = NETWORK.gtfs.scheduleOnlyRoutes?.length
    ? keepScheduleOnly(
        await stopsServedOnlyBy(textOf('trips.txt'), stopTimes(), NETWORK.gtfs.scheduleOnlyRoutes),
        served,
        known,
      )
    : new Set();
  const rows = read('stops.txt').filter(keepStop);
  const { stops, shared } = buildStops(rows, stopName, scheduleOnly, known);
  const noDeparture = buildNoDeparture(stops, departed, known);
  const routeTable = 'gtfs/routes.json';
  const routes = buildRoutes(
    read('routes.txt'),
    existsSync(routeTable) ? JSON.parse(readFileSync(routeTable, 'utf8')).routes : {},
  );

  mkdirSync('gtfs', { recursive: true });
  // One stop per line: the diff of a regeneration then reads stop by stop.
  writeFileSync(
    table,
    `{"generated":"${generated}","source":${JSON.stringify(url)},"terms":${JSON.stringify(NETWORK.gtfs.termsUrl)},"stops":[\n` +
      stops.map((stop) => JSON.stringify(stop)).join(',\n') +
      `\n],"noDeparture":${JSON.stringify(noDeparture)}${Object.keys(shared).length > 0 ? `,"shared":${JSON.stringify(shared)}` : ''}}\n`,
  );
  writeFileSync(
    routeTable,
    `${JSON.stringify({ generated, source: url, terms: NETWORK.gtfs.termsUrl, routes }, null, 1)}\n`,
  );
  const quiet = await buildQuiet({
    // A GTFS has one of the two at least.
    calendar: entries.has('calendar.txt') ? read('calendar.txt') : [],
    exceptions: entries.has('calendar_dates.txt') ? read('calendar_dates.txt') : [],
    trips: textOf('trips.txt'),
    stopTimes: stopTimes(),
    timeZone: read('agency.txt')[0].agency_timezone,
  });
  writeFileSync(
    'gtfs/quiet.json',
    `${JSON.stringify({ generated, source: url, terms: NETWORK.gtfs.termsUrl, ...quiet }, null, 1)}\n`,
  );
  const inGtfs = new Set(rows.map((row) => row.stop_id));
  const gone = stops.filter(([, , , , ids]) => !ids.some((id) => inGtfs.has(id)));
  if (gone.length > 0) {
    console.log(`Kept, though not in the GTFS any more: ${gone.map(([key]) => key).join(', ')}`);
  }
  console.log(
    `${stops.length} stops (${Object.keys(shared).length} codes shared by several stops, ${stops.filter((stop) => stop[6]).length} timetable only, ${noDeparture.length} without departure), ` +
      `${Object.keys(routes).length} routes, ${quiet.periods.length} periods without service ` +
      `until ${quiet.until} written to gtfs/`,
  );
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}
