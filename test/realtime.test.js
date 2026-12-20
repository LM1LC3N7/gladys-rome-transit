// -----------------------------------------------------------------------------
// The operator's real-time client: departures, the shared feed cache, the
// stop table mapping, the refusals.
// -----------------------------------------------------------------------------

import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeConfig } from '../src/config.js';
import {
  clearRealtimeCache,
  departuresFromFeed,
  fetchDepartures,
  getTripUpdates,
  realtimeErrorFor,
  RealtimeApiError,
  redact,
  setPolledStops,
  STALE_FEED_MAX_MS,
  FEED_REBUILD_MS,
  DEAD_FEED_SECONDS,
  SERVICE_ANSWER_MS,
  SERVICE_WINDOW_MS,
  startsWithMarkup,
} from '../src/api/realtime.js';
import {
  clearPollSchedule,
  dueForRead,
  readFailed,
  readFloorMs,
} from '../src/devices/pollSchedule.js';
import { GtfsRealtimeDecodeError } from '../src/api/gtfsRealtime.js';
import { clearPauses } from '../src/api/http.js';
import { NETWORK } from '../src/network.js';
import { encodeFeed } from './helpers/gtfsRealtimeEncoder.js';
import { stopTimesPayload } from './helpers/fixtures.js';
import { restoreFetch, stubFetch } from './helpers/stubFetch.js';

const NOW_MS = 1_760_100_000_000;
const NOW = NOW_MS / 1000;
const FEED = new URL(NETWORK.realtime.tripUpdatesUrl).pathname;

// Code 70042 (stop_id 70042) is Argentina, served by the 40
// and the 64; code 30945 (stop_id 30945) is Pza Venezia,
// served by the 119. No key: the feeds are open.
const config = normalizeConfig({ stops: '70042, 70042@64, 30945' });

function feed(timestamp = NOW) {
  return encodeFeed({
    timestamp,
    entities: [
      {
        tripUpdate: {
          trip: { tripId: 'late', routeId: '40' },
          stopTimeUpdates: [{ stopId: '70042', departure: { time: NOW + 600, delay: 400 } }],
        },
      },
      {
        tripUpdate: {
          trip: { tripId: 'soon', routeId: '64' },
          stopTimeUpdates: [
            { stopId: '70042', arrival: { time: NOW + 125 } },
            { stopId: '99999', arrival: { time: NOW + 300 } },
          ],
        },
      },
      {
        tripUpdate: {
          trip: { tripId: 'nine', routeId: '119' },
          stopTimeUpdates: [{ stopId: '30945', arrival: { time: NOW + 60 } }],
        },
      },
      {
        tripUpdate: {
          trip: { tripId: 'cancelled', routeId: '40', scheduleRelationship: 3 },
          stopTimeUpdates: [{ stopId: '70042', arrival: { time: NOW + 200 } }],
        },
      },
      {
        tripUpdate: {
          trip: { tripId: 'skips', routeId: '40' },
          stopTimeUpdates: [
            { stopId: '70042', scheduleRelationship: 1, arrival: { time: NOW + 90 } },
          ],
        },
      },
      {
        tripUpdate: {
          trip: { tripId: 'gone', routeId: '40' },
          stopTimeUpdates: [{ stopId: '70042', arrival: { time: NOW - 120 } }],
        },
      },
    ],
  });
}

beforeEach(() => {
  clearRealtimeCache();
  // A 403 or 404 of the open feed pauses it (review r1, M3).
  clearPauses();
});
afterEach(() => restoreFetch());

test('departures are mapped from stop codes, named, sorted and filtered', async () => {
  stubFetch({ [FEED]: feed() });
  const [stop, stopRoute411, other] = config.watched.stops;

  const board = await fetchDepartures(config, stop, { now: NOW_MS, mono: NOW_MS });
  assert.deepEqual(
    board.map((departure) => [departure.tripId, departure.route, departure.minutes]),
    [
      ['soon', '64', 2],
      ['late', '40', 10],
    ],
  );
  assert.equal(board[1].delaySeconds, 400);
  assert.equal(board[0].realtime, true);

  // The route filter keeps the 2 and drops the 17 calling at the same stop.
  const filtered = await fetchDepartures(config, stopRoute411, { now: NOW_MS, mono: NOW_MS });
  assert.deepEqual(
    filtered.map((departure) => departure.tripId),
    ['soon'],
  );

  // The route label drops the zeros of the route_id.
  const nine = await fetchDepartures(config, other, { now: NOW_MS, mono: NOW_MS });
  assert.deepEqual(
    nine.map((departure) => [departure.route, departure.minutes]),
    [['119', 1]],
  );
});

test('one read of the open feed serves every stop', async () => {
  const calls = stubFetch({ [FEED]: feed() });
  for (const stop of config.watched.stops) {
    await fetchDepartures(config, stop, { now: NOW_MS, mono: NOW_MS });
  }
  await fetchDepartures(config, config.watched.stops[0], {
    now: NOW_MS + 30_000,
    mono: NOW_MS + 30_000,
  });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, NETWORK.realtime.tripUpdatesUrl);
  assert.match(calls[0].headers['User-Agent'], /^gladys-rome-transit\//);
  // Some operators refuse a strict protobuf Accept header (HTTP 406): */* is kept.
  assert.match(calls[0].headers.Accept, /\*\/\*/);

  // A new interval reads again; so does a forced fresh read.
  await fetchDepartures(config, config.watched.stops[0], {
    now: NOW_MS + 60_000,
    mono: NOW_MS + 60_000,
  });
  await getTripUpdates(config, { now: NOW_MS + 61_000, mono: NOW_MS + 61_000, fresh: true });
  assert.equal(calls.length, 3);
});

test('a stop the configuration does not list (a suggestion) is decoded too', async () => {
  stubFetch({ [FEED]: feed() });
  const typedNothing = normalizeConfig();
  const suggested = { id: '70042', routes: [], name: null };
  setPolledStops([suggested]);
  const board = await fetchDepartures(typedNothing, suggested, { now: NOW_MS, mono: NOW_MS });
  assert.equal(board.length, 2);
});

test('a departure just past its time stays on the board for a few seconds', () => {
  const board = departuresFromFeed(
    {
      stopTimes: [
        {
          stopId: '70042',
          routeId: '40',
          tripScheduleRelationship: 0,
          scheduleRelationship: 0,
          arrival: { time: NOW - 20 },
        },
      ],
    },
    { id: '70042', routes: [] },
    NOW,
  );
  assert.equal(board[0].minutes, 0);
});

test('a feed served cut short or empty: the last good read stands in a while', async () => {
  const whole = feed();
  let served = whole;
  stubFetch({ [FEED]: () => served });
  const [stop] = config.watched.stops;
  assert.equal((await fetchDepartures(config, stop, { now: NOW_MS, mono: NOW_MS })).length, 2);

  // The portal serves the file cut short, then empty, while rewriting it.
  served = { status: 200, body: whole.subarray(0, 40) };
  assert.equal(
    (await fetchDepartures(config, stop, { now: NOW_MS + 60_000, mono: NOW_MS + 60_000 })).length,
    2,
  );
  served = new Uint8Array(0);
  assert.equal(
    (await fetchDepartures(config, stop, { now: NOW_MS + 120_000, mono: NOW_MS + 120_000 })).length,
    2,
  );

  // Too old to stand in: the failure shows.
  await assert.rejects(
    fetchDepartures(config, stop, {
      now: NOW_MS + STALE_FEED_MAX_MS + 1000,
      mono: NOW_MS + STALE_FEED_MAX_MS + 1000,
    }),
    GtfsRealtimeDecodeError,
  );
  // Without a good read before, it shows at once.
  clearRealtimeCache();
  await assert.rejects(
    fetchDepartures(config, stop, { now: NOW_MS, mono: NOW_MS }),
    GtfsRealtimeDecodeError,
  );
});

const STOPTIMES = '/v5/stoptimes';
/** Transitous at the probe station: a departure in `minutes`, or none. */
const timetable = (minutes) => stopTimesPayload(NOW_MS, minutes === null ? [] : [{ minutes }]);

test('a fresh feed without any trip, while the timetable expects departures, is a failed read', async () => {
  // The header alone, dated now (15 bytes): what the server would publish if
  // the vehicle tracking stopped. A deleted trip is no trip either.
  const empty = encodeFeed({ timestamp: NOW });
  const deleted = encodeFeed({
    timestamp: NOW,
    entities: [{ isDeleted: true, tripUpdate: { trip: { tripId: 'x', routeId: '40' } } }],
  });
  const [stop] = config.watched.stops;
  for (const body of [empty, deleted, encodeFeed({})]) {
    clearRealtimeCache();
    restoreFetch();
    const calls = stubFetch({ [FEED]: body, [STOPTIMES]: timetable(5) });
    await assert.rejects(fetchDepartures(config, stop, { now: NOW_MS, mono: NOW_MS }), (err) => {
      assert.ok(err instanceof GtfsRealtimeDecodeError);
      assert.match(err.message, /feed without any trip/);
      assert.match(err.userMessage.en, /lists no vehicle at all/);
      assert.match(err.userMessage.fr, /ne contient aucun véhicule/);
      return true;
    });
    // The timetable of the probe station (Termini) was asked.
    assert.match(calls[1].url, /stopId=it-Lazio-Rome_05000&n=5/);
  }
  // One trip, for another stop: the feed is good, this stop has no departure.
  clearRealtimeCache();
  restoreFetch();
  const oneTrip = stubFetch({
    [FEED]: encodeFeed({
      timestamp: NOW,
      entities: [
        {
          tripUpdate: {
            trip: { tripId: 'far', routeId: '119' },
            stopTimeUpdates: [{ stopId: '30945', arrival: { time: NOW + 60 } }],
          },
        },
      ],
    }),
  });
  assert.deepEqual(await fetchDepartures(config, stop, { now: NOW_MS, mono: NOW_MS }), []);
  // A feed with trips never asks the timetable.
  assert.equal(oneTrip.length, 1);
  // After a good read, the empty feed is a broken one: the last good read
  // stands in for 5 minutes, then the failure shows.
  clearRealtimeCache();
  restoreFetch();
  let served = feed();
  stubFetch({ [FEED]: () => served, [STOPTIMES]: timetable(5) });
  assert.equal((await fetchDepartures(config, stop, { now: NOW_MS, mono: NOW_MS })).length, 2);
  served = empty;
  const later = NOW_MS + 60_000;
  assert.equal((await fetchDepartures(config, stop, { now: later, mono: later })).length, 2);
  const late = NOW_MS + STALE_FEED_MAX_MS + 1000;
  await assert.rejects(
    fetchDepartures(config, stop, { now: late, mono: late }),
    GtfsRealtimeDecodeError,
  );
});

test('a feed without any trip when the timetable expects nothing within the hour: "no departure"', async () => {
  const empty = encodeFeed({ timestamp: NOW });
  const [stop] = config.watched.stops;
  // Nothing scheduled in the next hour (a departure 90 min away is not now).
  for (const answer of [timetable(null), timetable(90)]) {
    clearRealtimeCache();
    restoreFetch();
    stubFetch({ [FEED]: empty, [STOPTIMES]: answer });
    assert.deepEqual(await fetchDepartures(config, stop, { now: NOW_MS, mono: NOW_MS }), []);
  }
  // The answer stands 10 minutes, then the timetable is asked again.
  clearRealtimeCache();
  restoreFetch();
  let answer = timetable(null);
  const calls = stubFetch({ [FEED]: empty, [STOPTIMES]: () => answer });
  await fetchDepartures(config, stop, { now: NOW_MS, mono: 0 });
  answer = stopTimesPayload(NOW_MS + SERVICE_ANSWER_MS + 60_000, [{ minutes: 5 }]);
  const at = (ms) => fetchDepartures(config, stop, { now: NOW_MS + ms, mono: ms });
  assert.deepEqual(await at(SERVICE_ANSWER_MS - 60_000), []);
  assert.equal(calls.filter((call) => call.url.includes(STOPTIMES)).length, 1);
  // Asked again: now the feed is doubtful; the last good (empty) read stands
  // in for 5 minutes, then the failure shows.
  assert.deepEqual(await at(SERVICE_ANSWER_MS + 60_000), []);
  assert.equal(calls.filter((call) => call.url.includes(STOPTIMES)).length, 2);
  await assert.rejects(at(SERVICE_ANSWER_MS + 60_000 + STALE_FEED_MAX_MS), GtfsRealtimeDecodeError);
  assert.equal(SERVICE_WINDOW_MS, 60 * 60_000);
  // Transitous unable to tell: the empty feed stays doubtful.
  clearRealtimeCache();
  restoreFetch();
  stubFetch({ [FEED]: empty, [STOPTIMES]: { status: 503, body: 'down' } });
  await assert.rejects(
    fetchDepartures(config, stop, { now: NOW_MS, mono: NOW_MS }),
    GtfsRealtimeDecodeError,
  );
});

test('a withdrawn feed (404, 410) says so and is read again after 10 min, then up to an hour', async () => {
  const calls = stubFetch({ [FEED]: { status: 404, body: 'Not Found' } });
  await assert.rejects(getTripUpdates(config, { fresh: true }), (err) => {
    assert.equal(err.status, 404);
    assert.match(err.userMessage.en, /no longer published at its address/);
    assert.match(err.userMessage.fr, /n’est plus publié à son adresse/);
    return true;
  });
  // Paused: nothing sent, the same cause, and when the next try is.
  await assert.rejects(getTripUpdates(config, { fresh: true }), (err) => {
    assert.match(err.userMessage.en, /no longer published.*Next try in 10 min\./);
    assert.match(err.userMessage.fr, /Prochain essai dans 10 min\./);
    return true;
  });
  assert.equal(calls.length, 1);
  assert.match(realtimeErrorFor(410, '', 'Alerts').userMessage.en, /Alerts file is no longer/);
});

test('a trip Transitous has not listed gets the only direction of its route', () => {
  const board = departuresFromFeed(
    {
      stopTimes: [
        {
          stopId: '30945',
          routeId: '001',
          tripId: 'unlisted',
          tripScheduleRelationship: 0,
          scheduleRelationship: 0,
          arrival: { time: NOW + 120 },
        },
      ],
    },
    { id: '30945', routes: [] },
    NOW,
  );
  // Nothing described yet: no direction rather than a wrong one.
  assert.equal(board[0].headsign, '');
});

test('an open feed failing is not about a key', async () => {
  stubFetch({ [FEED]: { status: 403, body: 'Forbidden: key' } });
  await assert.rejects(
    fetchDepartures(config, config.watched.stops[0], { now: NOW_MS, mono: NOW_MS }),
    (err) => {
      assert.equal(err.status, 403);
      assert.match(err.userMessage.en, /refuses to serve the TripUpdates feed/);
      assert.doesNotMatch(`${err.userMessage.en} ${err.userMessage.fr}`, /key|clé/i);
      return true;
    },
  );
  assert.equal(realtimeErrorFor(503, 'Service Unavailable', 'x').userMessage, undefined);
});

test('a network error is reported, and a key would be redacted', async () => {
  globalThis.fetch = async (url, options) => {
    throw new Error(`connect ECONNREFUSED ${url} ${JSON.stringify(options.headers)}`);
  };
  await assert.rejects(
    fetchDepartures(config, config.watched.stops[0], { now: NOW_MS, mono: NOW_MS }),
    (err) => err instanceof RealtimeApiError && /unreachable/.test(err.message),
  );
  assert.equal(redact('a k3y b k3y', 'k3y'), 'a *** b ***');
  assert.equal(redact('text', ''), 'text');
});

test('a trip on a detour, listed twice, is one departure with its route', async () => {
  stubFetch({
    [FEED]: encodeFeed({
      timestamp: NOW,
      entities: [
        {
          // The detour first: named by the trip it modifies, without a route.
          tripUpdate: {
            trip: { affectedTripId: 'T9' },
            stopTimeUpdates: [{ stopId: '70042', arrival: { time: NOW + 300 } }],
          },
        },
        {
          tripUpdate: {
            trip: { tripId: 'T9', routeId: '40' },
            stopTimeUpdates: [{ stopId: '70042', arrival: { time: NOW + 300 } }],
          },
        },
      ],
    }),
  });
  const board = await fetchDepartures(config, config.watched.stops[0], {
    now: NOW_MS,
    mono: NOW_MS,
  });
  assert.deepEqual(
    board.map((departure) => [departure.tripId, departure.route]),
    [['T9', '40']],
  );
});

test('a wall clock set back an hour neither keeps the feed fresh nor reads it early', async () => {
  const calls = stubFetch({ [FEED]: feed() });
  const stop = config.watched.stops[0];
  await fetchDepartures(config, stop, { now: NOW_MS, mono: 1_000 });
  // An hour back on the wall clock, a minute later on the monotonic one: read.
  await fetchDepartures(config, stop, { now: NOW_MS - 3_600_000, mono: 61_000 });
  assert.equal(calls.length, 2);
  // 20 min forward on the wall clock (an hour would make the feed look dead),
  // 10 s later: not read again.
  await fetchDepartures(config, stop, { now: NOW_MS + 1_200_000, mono: 71_000 });
  assert.equal(calls.length, 2);
});

test('the feed is never read again under 54 s, the minimum interval included', async () => {
  // A 30 s interval asked for is raised to the 60 s the operator rebuilds its feed at.
  const fast = normalizeConfig({ stops: '70042', departures_poll_frequency: 30 });
  assert.equal(fast.departures_poll_frequency, 60);
  const calls = stubFetch({ [FEED]: feed() });
  await getTripUpdates(fast, { now: NOW_MS, mono: 0 });
  await getTripUpdates(fast, { now: NOW_MS + 53_900, mono: 53_900 });
  assert.equal(calls.length, 1);
  assert.equal(FEED_REBUILD_MS, 60_000);
  // Under the 55 s the poll schedule lets a 60 s device through again.
  await getTripUpdates(fast, { now: NOW_MS + 54_000, mono: 54_000 });
  assert.equal(calls.length, 2);
});

// --- Cadence (review r1, I2 and M6) -------------------------------------------

/**
 * Ticks of a device on a controlled monotonic clock, as pollDevice runs them:
 * the schedule decides, and a due stop reads the departures (a few ms later).
 * Returns the instants of the network reads.
 */
async function readsOnTicks(ticks, intervalMs, read) {
  clearPollSchedule();
  const reads = [];
  for (const at of ticks) {
    if (!dueForRead('transit-stop:70042', intervalMs, at)) continue;
    const before = reads.length;
    if (await read(at + 5)) reads.push(at);
    assert.ok(reads.length - before <= 1);
  }
  clearPollSchedule();
  return reads;
}

test('a 60 s refresh reads the feed every 60 s, never 120 s (tick jitter, second trigger)', async () => {
  const calls = stubFetch({ [FEED]: feed() });
  const stop = config.watched.stops[0];
  const read = async (mono) => {
    const before = calls.length;
    await fetchDepartures(config, stop, { now: NOW_MS, mono });
    return calls.length > before;
  };
  const gaps = (reads) => reads.slice(1).map((at, i) => at - reads[i]);
  // The internal loop alone: the first read at start, then ticks that drift a
  // few ms under the minute (59.97 s, as measured in the review).
  const loop = Array.from({ length: 10 }, (_, k) => k * 59_970);
  const alone = await readsOnTicks(loop, 60_000, read);
  assert.equal(alone.length, 10, `reads at ${alone}`);
  assert.ok(
    gaps(alone).every((gap) => gap < 61_000),
    `gaps ${gaps(alone)}`,
  );
  // With the core ticking too, 30 s or 57 s after the loop.
  for (const shift of [30_000, 57_000]) {
    clearRealtimeCache();
    const both = [...loop, ...loop.map((at) => at + shift)].sort((a, b) => a - b);
    const reads = await readsOnTicks(both, 60_000, read);
    assert.ok(
      gaps(reads).every((gap) => gap >= 54_000 && gap < 61_000),
      `${shift}: ${gaps(reads)}`,
    );
    assert.ok(reads.length >= 9, `${shift}: ${reads.length} reads`);
  }
});

test('a 5-minute source ticked twice a minute is read every 300 s, not 270 s', async () => {
  assert.equal(readFloorMs(60_000), 55_000);
  assert.equal(readFloorMs(300_000), 295_000);
  assert.equal(readFloorMs(200), 180);
  const loop = Array.from({ length: 11 }, (_, k) => k * 60_000);
  const both = [...loop, ...loop.map((at) => at + 30_000)].sort((a, b) => a - b);
  const reads = await readsOnTicks(both, 300_000, async () => true);
  assert.deepEqual(reads, [0, 300_000, 600_000]);
});

// --- Stale feed and JSON answer (review r1, M1 and M4) ------------------------

test('a TripUpdates feed stopped for over 30 min fails with a message, never a stale board', async () => {
  const stop = config.watched.stops[0];
  stubFetch({ [FEED]: feed(NOW - DEAD_FEED_SECONDS - 60) });
  await assert.rejects(fetchDepartures(config, stop, { now: NOW_MS, mono: 0 }), (err) => {
    assert.ok(err instanceof RealtimeApiError);
    assert.match(err.userMessage.en, /not been updated for 31 min/);
    assert.match(err.userMessage.fr, /31 min/);
    return true;
  });
  clearRealtimeCache();
  restoreFetch();
  stubFetch({ [FEED]: feed(NOW - DEAD_FEED_SECONDS + 60) });
  assert.ok((await fetchDepartures(config, stop, { now: NOW_MS, mono: 0 })).length > 0);
});

test('a JSON answer of the gateway is told as such, never decoded', async () => {
  const body = Buffer.from(feed()).toString('base64');
  stubFetch({ [FEED]: { status: 200, body, headers: { 'Content-Type': 'application/json' } } });
  await assert.rejects(getTripUpdates(config, { fresh: true }), (err) => {
    assert.ok(err instanceof RealtimeApiError);
    assert.match(err.userMessage.en, /JSON instead of GTFS-Realtime/);
    return true;
  });
});

test('a web page in place of the feed (moved or withdrawn) is an error, never "no departure"', async () => {
  const page = (text) => new Uint8Array([0xef, 0xbb, 0xbf, ...new TextEncoder().encode(text)]);
  for (const route of [
    { status: 200, body: '<!DOCTYPE html><html><body>Pagina non trovata</body></html>' },
    { status: 200, body: '\n\n  <html>', headers: { 'Content-Type': 'text/html' } },
    { status: 200, body: page('<!DOCTYPE html><html>Pagina non trovata</html>') },
  ]) {
    clearRealtimeCache();
    restoreFetch();
    stubFetch({ [FEED]: route });
    await assert.rejects(getTripUpdates(config, { fresh: true }), (err) => {
      assert.ok(err instanceof RealtimeApiError);
      assert.match(err.userMessage.en, /answered a web page instead of the TripUpdates feed/);
      return true;
    });
  }
  // A real feed served with a wrong type is still read: the body decides.
  clearRealtimeCache();
  restoreFetch();
  stubFetch({ [FEED]: { status: 200, body: feed(), headers: { 'Content-Type': 'text/html' } } });
  const read = await getTripUpdates(config, { fresh: true });
  assert.ok(read.stopTimes.length > 0);
  assert.equal(startsWithMarkup(new Uint8Array([0x20, 0x0a])), false);
  // Every FeedMessage starts with 0x0a: a header 60 bytes long reads "\n<",
  // then a header field, never a letter.
  const header60 = new Uint8Array([0x0a, 0x3c, 0x0a, 0x03, 0x32, 0x2e, 0x30, 0x18, 0x01]);
  assert.equal(startsWithMarkup(header60), false);
  assert.equal(startsWithMarkup(new Uint8Array([0x0a, 0x3c, 0x10, 0x00])), false);
  // A page saved with a byte order mark, or opening on a comment or a close tag.
  assert.equal(startsWithMarkup(page('<!DOCTYPE html>')), true);
  assert.equal(startsWithMarkup(page('\r\n <html>')), true);
  assert.equal(startsWithMarkup(new TextEncoder().encode('<?xml version="1.0"?>')), true);
  assert.equal(startsWithMarkup(new TextEncoder().encode('\n</p>')), true);
  assert.equal(startsWithMarkup(new Uint8Array(0)), false);
});

// --- Devices added within an interval (review r1, M5) -------------------------

test('devices added one after the other, or at once, cost one read of the feed', async () => {
  const calls = stubFetch({ [FEED]: feed() });
  const [first, , other] = config.watched.stops;
  // One stop, then another one added 300 ms later: decoded again, not read.
  const one = await getTripUpdates(config, { now: NOW_MS, mono: 0, stops: [first] });
  const two = await getTripUpdates(config, { now: NOW_MS, mono: 300, stops: [first, other] });
  assert.equal(calls.length, 1);
  assert.ok(!one.stopTimes.some((entry) => entry.stopId === '30945'));
  assert.ok(two.stopTimes.some((entry) => entry.stopId === '30945'));
  // Three sets asked together: one read.
  clearRealtimeCache();
  await Promise.all([
    getTripUpdates(config, { now: NOW_MS, mono: 0, stops: [first] }),
    getTripUpdates(config, { now: NOW_MS, mono: 0, stops: [other] }),
    getTripUpdates(config, { now: NOW_MS, mono: 0, stops: [first, other] }),
  ]);
  assert.equal(calls.length, 2);
});

// --- Review r2: M-b, M-c, M-d --------------------------------------------------

test('a failed read is tried again after a minute, never at the full interval', () => {
  for (const intervalMs of [60_000, 300_000]) {
    clearPollSchedule();
    assert.equal(dueForRead('k', intervalMs, 0), true);
    readFailed('k', intervalMs, 0);
    assert.equal(dueForRead('k', intervalMs, 54_999), false, `${intervalMs}: too soon`);
    assert.equal(dueForRead('k', intervalMs, 55_000), true, `${intervalMs}: a minute later`);
  }
  clearPollSchedule();
});

test('the cached feed is not served to another API key', async () => {
  const calls = stubFetch({ [FEED]: feed() });
  await getTripUpdates({ ...config, api_key: 'one' }, { now: NOW_MS, mono: 0 });
  await getTripUpdates({ ...config, api_key: 'one' }, { now: NOW_MS + 1000, mono: 1000 });
  assert.equal(calls.length, 1);
  await getTripUpdates({ ...config, api_key: 'two' }, { now: NOW_MS + 2000, mono: 2000 });
  assert.equal(calls.length, 2);
  // Nor does it stand in for a broken feed read under another key.
  restoreFetch();
  stubFetch({ [FEED]: new Uint8Array(0) });
  await assert.rejects(
    getTripUpdates({ ...config, api_key: 'three' }, { now: NOW_MS + 90_000, mono: 90_000 }),
    GtfsRealtimeDecodeError,
  );
});

test('the last good read stands in for a broken feed for 5 minutes, not longer', async () => {
  let served = feed();
  stubFetch({ [FEED]: () => served });
  const [stop] = config.watched.stops;
  await fetchDepartures(config, stop, { now: NOW_MS, mono: 0 });
  served = new Uint8Array(0);
  const at = (ms) => fetchDepartures(config, stop, { now: NOW_MS, mono: ms });
  assert.equal((await at(299_000)).length, 2);
  await assert.rejects(at(301_000), GtfsRealtimeDecodeError);
});

// --- Conditional reads (review r1, M6) ------------------------------------------

test('a feed not rebuilt since the last read is asked with If-Modified-Since: 304 serves the copy', async () => {
  const lastModified = 'Sun, 20 Dec 2026 05:30:11 GMT';
  const whole = feed();
  let answer = { status: 200, body: whole, headers: { 'Last-Modified': lastModified } };
  const calls = stubFetch({ [FEED]: () => answer });
  const [stop] = config.watched.stops;
  assert.equal((await fetchDepartures(config, stop, { now: NOW_MS, mono: 0 })).length, 2);
  assert.equal(calls[0].headers['If-Modified-Since'], undefined);

  answer = { status: 304, body: '' };
  const next = NOW_MS + 60_000;
  assert.equal((await fetchDepartures(config, stop, { now: next, mono: 60_000 })).length, 2);
  assert.equal(calls[1].headers['If-Modified-Since'], lastModified);

  // A header that is not an HTTP date is never sent back.
  answer = { status: 200, body: whole, headers: { 'Last-Modified': 'yesterday' } };
  const third = NOW_MS + 120_000;
  await fetchDepartures(config, stop, { now: third, mono: 120_000 });
  answer = { status: 200, body: whole };
  await fetchDepartures(config, stop, { now: third + 60_000, mono: 180_000 });
  assert.equal(calls[3].headers['If-Modified-Since'], undefined);
  // A 304 never asked for is not a feed.
  clearRealtimeCache();
  answer = { status: 304, body: '' };
  await assert.rejects(getTripUpdates(config, { fresh: true }), RealtimeApiError);
});
