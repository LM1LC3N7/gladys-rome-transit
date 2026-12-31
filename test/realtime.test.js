// -----------------------------------------------------------------------------
// The operator's real-time client: departures, the shared feed cache, the
// stop table mapping, the refusals.
// -----------------------------------------------------------------------------

import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeConfig } from '../src/config.js';
import {
  clearRealtimeCache,
  DEAD_FEED_SECONDS,
  FEED_GONE_MESSAGE,
  FEED_REFUSED_MESSAGE,
  FUTURE_TOLERANCE_SECONDS,
  getTripUpdates,
  looksLikeDocument,
  realtimeErrorFor,
  RealtimeApiError,
  redact,
  setPolledStops,
  STALE_FEED_MAX_MS,
  FEED_REBUILD_MS,
  feedMaxAgeMs,
} from '../src/api/realtime.js';
import { clearPollSchedule, dueForRead, readFloorMs } from '../src/devices/pollSchedule.js';
import { clearBoardMemory, fetchBoard } from '../src/api/board.js';
import { clearTransitousCache } from '../src/api/transitous.js';
import { GtfsRealtimeDecodeError } from '../src/api/gtfsRealtime.js';
import { NETWORK, onTheRightDay } from '../src/network.js';
import { stopTimesPayload } from './helpers/fixtures.js';
import { encodeFeed } from './helpers/gtfsRealtimeEncoder.js';
import { restoreFetch, stubFetch } from './helpers/stubFetch.js';

const NOW_MS = 1_760_100_000_000;
const NOW = NOW_MS / 1000;
const FEED = new URL(NETWORK.realtime.tripUpdatesUrl).pathname;

// 70042 is Argentina, served by the 40 and the 2; 30945 is Pza Venezia, served by the
// 3 (made-up routes). No key: the feeds are open.
const config = normalizeConfig({ stops: '70042, 70042@2, 30945' });

function feed() {
  return encodeFeed({
    timestamp: NOW,
    entities: [
      {
        tripUpdate: {
          trip: { tripId: 'late', routeId: '40' },
          stopTimeUpdates: [{ stopId: '70042', departure: { time: NOW + 600, delay: 400 } }],
        },
      },
      {
        tripUpdate: {
          trip: { tripId: 'soon', routeId: '2' },
          stopTimeUpdates: [
            { stopId: '70042', arrival: { time: NOW + 125 } },
            { stopId: '99999', arrival: { time: NOW + 300 } },
          ],
        },
      },
      {
        tripUpdate: {
          trip: { tripId: 'nine', routeId: '3' },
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

/** The departures of a board (the timetable does not answer: the feed alone). */
const fetchDepartures = async (...args) => (await fetchBoard(...args)).departures;

/** The requests to the operator (the others ask for the timetable). */
const feedReads = (calls) => calls.filter(({ url }) => url.includes(FEED));

beforeEach(() => {
  clearRealtimeCache();
  clearTransitousCache();
});
afterEach(() => restoreFetch());

test('departures are mapped from stop codes, named, sorted and filtered', async () => {
  stubFetch({ [FEED]: feed() });
  const [stop, stopRoute411, other] = config.watched.stops;

  const board = await fetchDepartures(config, stop, { now: NOW_MS, mono: NOW_MS });
  assert.deepEqual(
    board.map((departure) => [departure.tripId, departure.route, departure.minutes]),
    [
      ['soon', '2', 2],
      ['late', '40', 10],
    ],
  );
  assert.equal(board[1].delaySeconds, 400);
  assert.equal(board[0].realtime, true);

  // The route filter keeps the 2 and drops the 40 calling at the same stop.
  const filtered = await fetchDepartures(config, stopRoute411, { now: NOW_MS, mono: NOW_MS });
  assert.deepEqual(
    filtered.map((departure) => departure.tripId),
    ['soon'],
  );

  // Another stop, another route.
  const nine = await fetchDepartures(config, other, { now: NOW_MS, mono: NOW_MS });
  assert.deepEqual(
    nine.map((departure) => [departure.route, departure.minutes]),
    [['3', 1]],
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
  assert.equal(feedReads(calls).length, 1);
  assert.equal(feedReads(calls)[0].url, NETWORK.realtime.tripUpdatesUrl);
  assert.match(feedReads(calls)[0].headers['User-Agent'], /^gladys-rome-transit\//);

  // A new interval reads again; so does a forced fresh read.
  await fetchDepartures(config, config.watched.stops[0], {
    now: NOW_MS + 60_000,
    mono: NOW_MS + 60_000,
  });
  await getTripUpdates(config, { now: NOW_MS + 61_000, mono: NOW_MS + 61_000, fresh: true });
  assert.equal(feedReads(calls).length, 3);
});

test('a stop the configuration does not list (a suggestion) is decoded too', async () => {
  stubFetch({ [FEED]: feed() });
  const typedNothing = normalizeConfig();
  const suggested = { id: '70042', routes: [], name: null };
  setPolledStops([suggested]);
  const board = await fetchDepartures(typedNothing, suggested, { now: NOW_MS, mono: NOW_MS });
  assert.equal(board.length, 2);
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

test('an open feed refused is not about a key: access restricted, said as such', async () => {
  stubFetch({ [FEED]: { status: 403, body: 'Forbidden: key' } });
  await assert.rejects(
    fetchDepartures(config, config.watched.stops[0], { now: NOW_MS, mono: NOW_MS }),
    (err) => {
      assert.equal(err.status, 403);
      assert.deepEqual(err.userMessage, FEED_REFUSED_MESSAGE);
      assert.doesNotMatch(err.userMessage.en, /key/i);
      assert.doesNotMatch(err.userMessage.fr, /clé/i);
      return true;
    },
  );
  assert.deepEqual(realtimeErrorFor(401, '', 'x').userMessage, FEED_REFUSED_MESSAGE);
  assert.equal(realtimeErrorFor(503, 'Service Unavailable', 'x').userMessage, undefined);
});

test('a withdrawn feed (404, 410, a web page) says so, never an empty board', async () => {
  for (const answer of [
    { status: 404, body: '<html>Not found</html>', headers: { 'Content-Type': 'text/html' } },
    { status: 410, body: '' },
    {
      status: 200,
      body: '<!DOCTYPE html><html><body>Open Data Hub</body></html>',
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
    },
  ]) {
    clearRealtimeCache();
    stubFetch({ [FEED]: answer });
    await assert.rejects(
      fetchDepartures(config, config.watched.stops[0], { now: NOW_MS, mono: NOW_MS }),
      (err) => {
        assert.ok(err instanceof RealtimeApiError, String(err));
        assert.deepEqual(err.userMessage, FEED_GONE_MESSAGE);
        return true;
      },
      `HTTP ${answer.status}`,
    );
  }
  // A web page announced as such is not read at all, whatever its body.
  clearRealtimeCache();
  stubFetch({
    [FEED]: { status: 200, body: 'Service unavailable', headers: { 'Content-Type': 'text/html' } },
  });
  await assert.rejects(
    fetchDepartures(config, config.watched.stops[0], { now: NOW_MS, mono: NOW_MS }),
    (err) => err instanceof RealtimeApiError && err.userMessage === FEED_GONE_MESSAGE,
  );
  // A web page or an error document without its Content-Type (or served as
  // octet-stream) is no feed either: the feed gone, not a feed cut short.
  for (const body of [
    '<!DOCTYPE html><html></html>',
    '\n\n  <html><body>Dataset removed</body></html>',
    '<?xml version="1.0"?><Error><Code>NoSuchKey</Code></Error>',
    '<Error><Code>AccessDenied</Code></Error>',
    '{"error":{"code":404,"message":"Item does not exist"}}',
    ' { "status": "error" }',
  ]) {
    for (const headers of [{}, { 'Content-Type': 'application/octet-stream' }]) {
      clearRealtimeCache();
      stubFetch({ [FEED]: { status: 200, body, headers } });
      await assert.rejects(
        fetchDepartures(config, config.watched.stops[0], { now: NOW_MS, mono: NOW_MS }),
        (err) => {
          assert.ok(err instanceof RealtimeApiError, `${body}: ${err}`);
          assert.deepEqual(err.userMessage, FEED_GONE_MESSAGE);
          return true;
        },
      );
    }
  }
  // A real feed is never taken for a document: a header alone, a feed whose
  // header is 60 bytes long ("\n<", the tag then the length), any feed.
  assert.equal(looksLikeDocument(encodeFeed({ timestamp: NOW, entities: [] })), false);
  assert.equal(looksLikeDocument(feed()), false);
  const long = encodeFeed({ timestamp: NOW, version: 'x'.repeat(52), entities: [] });
  assert.deepEqual([...long.subarray(0, 2)], [0x0a, 0x3c]);
  assert.equal(looksLikeDocument(long), false);
  // Other bodies that are not a feed stay decode errors (the last good read
  // may stand in).
  clearRealtimeCache();
  stubFetch({ [FEED]: { status: 200, body: 'Maintenance' } });
  await assert.rejects(
    fetchDepartures(config, config.watched.stops[0], { now: NOW_MS, mono: NOW_MS }),
    GtfsRealtimeDecodeError,
  );
  assert.ok(FEED_GONE_MESSAGE.en.includes(NETWORK.realtime.portal));
  assert.match(FEED_GONE_MESSAGE.fr, /retiré ou déplacé/);
});

test('a feed that has stopped, or is not dated, fails with a message, never a stale board', async () => {
  const [stop] = config.watched.stops;
  const at = (timestamp) =>
    encodeFeed({
      timestamp,
      entities: [
        {
          tripUpdate: {
            trip: { tripId: 'late', routeId: '40' },
            stopTimeUpdates: [{ stopId: '70042', departure: { time: NOW + 300 } }],
          },
        },
      ],
    });
  const read = (timestamp) => {
    clearRealtimeCache();
    stubFetch({ [FEED]: at(timestamp) });
    return fetchDepartures(config, stop, { now: NOW_MS, mono: 0 });
  };
  assert.equal(DEAD_FEED_SECONDS, 30 * 60);
  await assert.rejects(read(NOW - 31 * 60), (err) => {
    assert.ok(err instanceof RealtimeApiError);
    assert.match(err.userMessage.en, /not been updated for 31 min/);
    assert.match(err.userMessage.fr, /depuis 31 min/);
    return true;
  });
  assert.equal((await read(NOW - DEAD_FEED_SECONDS)).length, 1);
  await assert.rejects(read(NOW - DEAD_FEED_SECONDS - 1), RealtimeApiError);
  // Undated, or dated in the future: not believed either.
  for (const timestamp of [undefined, 0, NOW + FUTURE_TOLERANCE_SECONDS + 1, NOW * 1000]) {
    await assert.rejects(
      read(timestamp),
      (err) => err instanceof RealtimeApiError && /is not dated/.test(err.userMessage.en),
      String(timestamp),
    );
  }
  // A clock a little off is not a feed from the future.
  assert.equal((await read(NOW + FUTURE_TOLERANCE_SECONDS)).length, 1);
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

test('a bot check in place of the feed is a failed read, never "no departure"', async () => {
  // 2026-12-31, 08:53 UTC: every file of the site sent to a check on another host, HTTP 477.
  for (const check of [
    { status: 477, body: '<html>check</html>' },
    { status: 200, body: '<html>check</html>' },
  ]) {
    clearRealtimeCache();
    stubFetch({
      [FEED]: { status: 302, body: '', headers: { location: 'https://check.example/?a=1' } },
      'https://check.example/': check,
      '/v5/stoptimes': stopTimesPayload(NOW_MS, []),
    });
    await assert.rejects(
      fetchBoard(config, config.watched.stops[0], { now: NOW_MS, mono: 0 }),
      RealtimeApiError,
    );
  }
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

test('a wall clock set back 4 min neither keeps the feed fresh nor reads it early', async () => {
  const calls = stubFetch({ [FEED]: feed() });
  const stop = config.watched.stops[0];
  await fetchDepartures(config, stop, { now: NOW_MS, mono: 1_000 });
  // 4 min back on the wall clock (more would date the feed in the future), a
  // minute later on the monotonic one: read.
  await fetchDepartures(config, stop, { now: NOW_MS - 240_000, mono: 61_000 });
  assert.equal(feedReads(calls).length, 2);
  // 9 min forward (an hour would make the feed look dead), 10 s later: not read
  // again.
  await fetchDepartures(config, stop, { now: NOW_MS + 540_000, mono: 71_000 });
  assert.equal(feedReads(calls).length, 2);
});

test('the feed is never read again under 54 s, the minimum interval included', async () => {
  // A 30 s interval asked for is raised to the 60 s the operator rebuilds its feed at.
  const fast = normalizeConfig({ stops: '70042', departures_poll_frequency: 30 });
  assert.equal(fast.departures_poll_frequency, 60);
  const calls = stubFetch({ [FEED]: feed() });
  await getTripUpdates(fast, { now: NOW_MS, mono: 0 });
  await getTripUpdates(fast, { now: NOW_MS + 53_900, mono: 53_900 });
  assert.equal(feedReads(calls).length, 1);
  assert.equal(FEED_REBUILD_MS, 60_000);
  assert.equal(feedMaxAgeMs(fast), 54_000);
  // Under the 55 s the poll schedule lets a 60 s device through again.
  await getTripUpdates(fast, { now: NOW_MS + 54_000, mono: 54_000 });
  assert.equal(feedReads(calls).length, 2);
});

// --- Cadence (review r1, I1) ------------------------------------------------------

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

for (const seconds of [60, 75, 90]) {
  test(`a ${seconds} s refresh reads the feed every ${seconds} s, never twice that (jitter, second trigger)`, async () => {
    const interval = seconds * 1000;
    const cfg = normalizeConfig({ stops: '70042', departures_poll_frequency: seconds });
    const calls = stubFetch({ [FEED]: feed() });
    const stop = cfg.watched.stops[0];
    const read = async (mono) => {
      const before = feedReads(calls).length;
      await fetchDepartures(cfg, stop, { now: NOW_MS, mono });
      return feedReads(calls).length > before;
    };
    const gaps = (reads) => reads.slice(1).map((at, i) => at - reads[i]);
    // The internal loop alone, ticks drifting a few ms under the interval.
    const loop = Array.from({ length: 12 }, (_, k) => k * (interval - 30));
    const alone = await readsOnTicks(loop, interval, read);
    assert.equal(alone.length, 12, `reads at ${alone}`);
    assert.ok(
      gaps(alone).every((gap) => gap < interval + 1_000),
      `gaps ${gaps(alone)}`,
    );
    // With the core ticking too, at several offsets of the loop.
    for (const shift of [1_000, interval / 2, interval - 3_000, interval - 10]) {
      clearRealtimeCache();
      const both = [...loop, ...loop.map((at) => at + shift)].sort((a, b) => a - b);
      const reads = await readsOnTicks(both, interval, read);
      assert.ok(
        gaps(reads).every((gap) => gap >= readFloorMs(interval) && gap < interval + 1_000),
        `${shift}: ${gaps(reads)}`,
      );
      assert.ok(reads.length >= 11, `${shift}: ${reads.length} reads`);
    }
  });
}

test('a 5-minute source ticked twice a minute is read every 300 s, not 270 s', async () => {
  assert.equal(readFloorMs(60_000), 55_000);
  assert.equal(readFloorMs(300_000), 295_000);
  assert.equal(readFloorMs(200), 180);
  const loop = Array.from({ length: 11 }, (_, k) => k * 60_000);
  const both = [...loop, ...loop.map((at) => at + 30_000)].sort((a, b) => a - b);
  const reads = await readsOnTicks(both, 300_000, async () => true);
  assert.deepEqual(reads, [0, 300_000, 600_000]);
});

// --- One read for devices created together (review r1, M5) --------------------

test('three stops created within a second read the feed once, each decoded', async () => {
  const calls = stubFetch({ [FEED]: feed() });
  const first = normalizeConfig({ stops: '70042' });
  const a = await getTripUpdates(first, { now: NOW_MS, mono: 0, stops: [{ id: '70042' }] });
  const b = await getTripUpdates(first, {
    now: NOW_MS,
    mono: 300,
    stops: [{ id: '70042' }, { id: '30945' }],
  });
  const c = await getTripUpdates(first, {
    now: NOW_MS,
    mono: 600,
    stops: [{ id: '70042' }, { id: '30945' }, { id: '7144' }],
  });
  assert.equal(feedReads(calls).length, 1);
  assert.ok(a.stopTimes.every((stopTime) => stopTime.stopId === '70042'));
  assert.ok(b.stopTimes.some((stopTime) => stopTime.stopId === '30945'));
  assert.ok(c.stopTimes.some((stopTime) => stopTime.stopId === '30945'));
  // Concurrent askers of different stops share one read too.
  clearRealtimeCache();
  await Promise.all([
    getTripUpdates(first, { now: NOW_MS, mono: 0, stops: [{ id: '70042' }] }),
    getTripUpdates(first, { now: NOW_MS, mono: 0, stops: [{ id: '30945' }] }),
  ]);
  assert.equal(feedReads(calls).length, 2);
});

test('a night without any trip is "no departure", never an error', async () => {
  // The real feed from about 3:00 to 4:20: its header, no entity. The
  // timetable, which answers, has the first bus of the morning.
  stubFetch({
    [FEED]: encodeFeed({ timestamp: NOW - 20, entities: [] }),
    '/v5/stoptimes': stopTimesPayload(NOW_MS, [
      { minutes: 200, stopId: '70042', routeId: '40', shortName: '40' },
    ]),
  });
  const night = await fetchBoard(config, config.watched.stops[0], { now: NOW_MS, mono: 0 });
  assert.equal(night.incomplete, null);
  assert.deepEqual(
    night.departures.map(({ route, minutes, realtime }) => [route, minutes, realtime]),
    [['40', 200, false]],
  );
});

// --- A cancelled trip and its twin (review r1, M3) ----------------------------

test('a trip cancelled in one of its twin updates is not shown, whichever comes first', async () => {
  const cancelled = {
    tripUpdate: {
      trip: { tripId: 'C1', routeId: '8', scheduleRelationship: 3 },
      stopTimeUpdates: [],
    },
  };
  const twin = {
    tripUpdate: {
      // The twin: modified_trip only, no relationship, the same stop times.
      trip: { affectedTripId: 'C1' },
      tripProperties: { tripId: 'C1', tripHeadsign: '8 SACKVILLE TERMINAL' },
      stopTimeUpdates: [{ stopId: '70042', departure: { time: NOW + 300 } }],
    },
  };
  const kept = {
    tripUpdate: {
      trip: { tripId: 'K1', routeId: '40' },
      stopTimeUpdates: [{ stopId: '70042', departure: { time: NOW + 400 } }],
    },
  };
  for (const entities of [
    [cancelled, twin, kept],
    [twin, kept, cancelled],
  ]) {
    clearRealtimeCache();
    stubFetch({ [FEED]: encodeFeed({ timestamp: NOW, entities }) });
    const board = await fetchDepartures(config, config.watched.stops[0], {
      now: NOW_MS,
      mono: 0,
    });
    assert.deepEqual(
      board.map((departure) => departure.tripId),
      ['K1'],
    );
  }
  // Cancelled by the update that names it as `affected_trip_id` only.
  clearRealtimeCache();
  const byModified = {
    tripUpdate: {
      trip: { affectedTripId: 'C1', scheduleRelationship: 3 },
      stopTimeUpdates: [],
    },
  };
  const itself = {
    tripUpdate: { ...twin.tripUpdate, trip: { tripId: 'C1', routeId: '8' } },
  };
  stubFetch({ [FEED]: encodeFeed({ timestamp: NOW, entities: [itself, byModified, kept] }) });
  const left = await fetchDepartures(config, config.watched.stops[0], { now: NOW_MS, mono: 0 });
  assert.deepEqual(
    left.map((departure) => departure.tripId),
    ['K1'],
  );
  // DELETED (7) is a trip that does not run either.
  clearRealtimeCache();
  const deleted = {
    tripUpdate: {
      trip: { tripId: 'D1', routeId: '40', scheduleRelationship: 7 },
      stopTimeUpdates: [{ stopId: '70042', departure: { time: NOW + 200 } }],
    },
  };
  stubFetch({ [FEED]: encodeFeed({ timestamp: NOW, entities: [deleted, kept] }) });
  const board = await fetchDepartures(config, config.watched.stops[0], { now: NOW_MS, mono: 0 });
  assert.deepEqual(
    board.map((departure) => departure.tripId),
    ['K1'],
  );
});

// --- A trip taken over by another bus (shared code: no such second name in Rome) ----

/** The hook of Halifax: "4697607_1" is the trip 4697607 again. */
function takenOver(t) {
  t.after(() => {
    delete NETWORK.realtime.originalTrip;
  });
  NETWORK.realtime.originalTrip = (tripId) => /^(\d+)_\d+$/.exec(tripId ?? '')?.[1];
}

test('a trip taken over by another bus is one departure, at the time of that bus', async (t) => {
  takenOver(t);
  const update = (tripId, minutes, scheduleRelationship) => ({
    tripUpdate: {
      trip: { tripId, routeId: '40', scheduleRelationship },
      stopTimeUpdates: minutes
        ? [{ stopId: '70042', departure: { time: NOW + minutes * 60 } }]
        : [],
    },
  });
  const board = async (...entities) => {
    clearRealtimeCache();
    clearTransitousCache();
    restoreFetch();
    stubFetch({
      [FEED]: encodeFeed({ timestamp: NOW, entities }),
      '/v5/stoptimes': stopTimesPayload(NOW_MS, [
        { minutes: 5, stopId: '70042', routeId: '40', shortName: '40', tripId: '4697607' },
        { minutes: 65, stopId: '70042', routeId: '40', shortName: '40', tripId: '4697608' },
      ]),
    });
    const { departures } = await fetchBoard(config, config.watched.stops[0], {
      now: NOW_MS,
      mono: 0,
    });
    return departures.map((d) => [d.tripId, d.minutes, d.realtime]);
  };
  const again = [update('4697607_1', 8, 1), update('4697607_1', 8, 6)];
  const expected = [
    ['4697607', 8, true],
    ['4697608', 65, false],
  ];
  // Its own update at the schedule, or cancelled, before or after.
  assert.deepEqual(await board(...again, update('4697607', 5)), expected);
  assert.deepEqual(await board(update('4697607', 0, 3), ...again), expected);
  // Cancelled both: no bus.
  assert.deepEqual(await board(update('4697607_1', 0, 3), update('4697607', 0, 3)), [expected[1]]);
  // The second name alone cancelled: the bus still runs under the first, whether
  // another trip is taken over or not.
  const given = update('4697608_1', 0, 3);
  assert.deepEqual(await board(given, update('4697608', 70)), [
    ['4697607', 5, false],
    ['4697608', 70, true],
  ]);
  assert.deepEqual(await board(...again, given, update('4697608', 70)), [
    expected[0],
    ['4697608', 70, true],
  ]);
  // The other trips are left alone.
  assert.deepEqual(await board(...again, update('4697608', 70)), [
    expected[0],
    ['4697608', 70, true],
  ]);
});

test('the first bus of a trip taken over further on is still shown', async (t) => {
  takenOver(t);
  // 4702631, 2026-12-30: vehicle 3378, 30 minutes late, still serves its next stops and
  // leaves out those from 7283 on, that vehicle 4044 serves as 4702631_1.
  const update = (tripId, id, scheduleRelationship, stopTimeUpdates) => ({
    tripUpdate: {
      trip: { tripId, routeId: '9B', startDate: '20261011', scheduleRelationship },
      vehicle: id && { id },
      stopTimeUpdates,
    },
  });
  const at = (stopId, stopSequence, minutes) => ({
    stopId,
    stopSequence,
    departure: { time: NOW + minutes * 60 },
  });
  const skipped = (stopId, stopSequence) => ({ stopId, stopSequence, scheduleRelationship: 1 });
  const first = (id) =>
    update('4702631', id, 0, [at('70042', 16, 6), skipped('30945', 20), skipped('70518', 21)]);
  const second = [1, 6].map((how) =>
    update('4702631_1', '4044', how, [at('70518', 2, 1), at('20389', 3, 4)]),
  );
  const board = async (stop, entities, minutes = -24) => {
    clearRealtimeCache();
    clearTransitousCache();
    clearBoardMemory();
    restoreFetch();
    stubFetch({
      [FEED]: encodeFeed({ timestamp: NOW, entities }),
      '/v5/stoptimes': stopTimesPayload(NOW_MS, [
        { minutes, stopId: stop, routeId: '9B', shortName: '9B', tripId: '4702631' },
        { minutes: 65, stopId: stop, routeId: '9B', shortName: '9B', tripId: '4702632' },
      ]),
    });
    const { departures } = await fetchBoard(
      config,
      { id: stop, routes: [] },
      { now: NOW_MS, mono: 0 },
    );
    return departures.map((d) => `${d.tripId} ${d.realtime ? '' : '~'}${d.minutes}`);
  };
  for (const entities of [
    [first('3378'), ...second],
    [...second, first('3378')],
  ]) {
    assert.deepEqual(await board('70042', entities), ['4702631 6', '4702632 ~65']);
    // Where the second bus is, it is the one.
    assert.deepEqual(await board('70518', entities), ['4702631 1', '4702632 ~65']);
    assert.deepEqual(await board('20389', entities), ['4702631 4', '4702632 ~65']);
    // Left out by the first bus, not served by the second.
    assert.deepEqual(await board('30945', entities, 3), ['4702632 ~65']);
  }
  // Without a vehicle, the first name is the schedule of nobody.
  assert.deepEqual(await board('70042', [first(undefined), ...second]), ['4702632 ~65']);
  // A first bus that says it comes sooner where the second one is.
  const both = update('4702631', '3378', 0, [at('20389', 22, 2)]);
  assert.deepEqual(await board('20389', [both, ...second]), ['4702631 4', '4702632 ~65']);
});

test('a second name cancelled does not hide the bus that runs under a third', async (t) => {
  takenOver(t);
  const update = (tripId, scheduleRelationship, minutes) => ({
    tripUpdate: {
      trip: { tripId, routeId: '40', scheduleRelationship },
      stopTimeUpdates: minutes
        ? [{ stopId: '70042', departure: { time: NOW + minutes * 60 } }]
        : [],
    },
  });
  const gone = [update('4697607_1', 3), update('4697607', 0, 5)];
  const runs = update('4697607_2', 1, 8);
  for (const entities of [
    [...gone, runs],
    [runs, ...gone],
    [update('4697607_1', 3, 6), runs],
  ]) {
    clearRealtimeCache();
    clearTransitousCache();
    clearBoardMemory();
    restoreFetch();
    stubFetch({
      [FEED]: encodeFeed({ timestamp: NOW, entities }),
      '/v5/stoptimes': stopTimesPayload(NOW_MS, [
        { minutes: 5, stopId: '70042', routeId: '40', shortName: '40', tripId: '4697607' },
      ]),
    });
    const { departures } = await fetchBoard(config, config.watched.stops[0], {
      now: NOW_MS,
      mono: 0,
    });
    assert.deepEqual(
      departures.map((d) => [d.tripId, d.minutes, d.realtime]),
      [['4697607', 8, true]],
    );
  }
});

test('a feed without any trip, right after one with trips: the last good read stands in a while', async () => {
  const [stop] = config.watched.stops;
  const empty = encodeFeed({ timestamp: NOW, entities: [] });
  const timetable = stopTimesPayload(NOW_MS, [{ minutes: 60, tripId: 'night' }]);
  let current = feed();
  stubFetch({ [FEED]: () => current, '/v5/stoptimes': timetable });
  const ids = async (mono) =>
    (await fetchDepartures(config, stop, { now: NOW_MS, mono })).map(({ tripId }) => tripId);
  assert.deepEqual(await ids(0), ['soon', 'late', 'night']);
  current = empty;
  assert.deepEqual(await ids(60_000), ['soon', 'late', 'night']);
  assert.deepEqual(await ids(STALE_FEED_MAX_MS - 1), ['soon', 'late', 'night']);
  // Trips deleted from the feed are no trips.
  const entity = { isDeleted: true, tripUpdate: { trip: { tripId: 'gone', routeId: '40' } } };
  current = encodeFeed({ timestamp: NOW, entities: [entity] });
  assert.deepEqual(await ids(120_000), ['soon', 'late', 'night']);
  current = empty;
  // Five minutes later it is believed: the timetable alone.
  clearBoardMemory();
  assert.deepEqual(await ids(STALE_FEED_MAX_MS), ['night']);
  assert.deepEqual(await ids(STALE_FEED_MAX_MS + 60_000), ['night']);
  // An empty feed after an empty one is a good read.
  const { mono } = await getTripUpdates(config, { now: NOW_MS, mono: STALE_FEED_MAX_MS + 120_000 });
  assert.equal(mono, STALE_FEED_MAX_MS + 120_000);
});

test('without any trip nor a timetable, the departures are unknown, never "no departure"', async () => {
  stubFetch({ [FEED]: encodeFeed({ timestamp: NOW, entities: [] }) });
  await assert.rejects(
    fetchBoard(config, config.watched.stops[0], { now: NOW_MS, mono: 0 }),
    (err) => /departures unknown/.test(err.userMessage.en),
  );
});

// --- Times a day off after midnight (2026-12-30) -------------------------------

test('a time a whole day too late or too early is set right, its delay too', async () => {
  const DAY = 86_400;
  const at = (minutes, days, delayDays = days) => ({
    time: NOW + minutes * 60 + days * DAY,
    delay: 120 + delayDays * DAY,
  });
  const update = (tripId, ...events) => ({
    tripUpdate: {
      trip: { tripId, routeId: '40' },
      vehicle: { id: `v-${tripId}` },
      stopTimeUpdates: [
        ...events.map((departure) => ({ stopId: '70042', stopSequence: 3, departure })),
        { stopId: '99999', stopSequence: 9, arrival: at(50, 0) },
      ],
    },
  });
  stubFetch({
    [FEED]: encodeFeed({
      timestamp: NOW,
      entities: [
        update('late', at(5, 1)),
        update('early', at(8, -1)),
        // The time alone is wrong, then the delay alone.
        update('time', at(11, 1, 0)),
        update('delay', at(14, 0, -1)),
        update('right', at(17, 0)),
        // An arrival time only.
        {
          tripUpdate: {
            trip: { tripId: 'arrival', routeId: '40' },
            vehicle: { id: 'v' },
            stopTimeUpdates: [
              { stopId: '70042', stopSequence: 3, arrival: at(20, 1) },
              { stopId: '99999', stopSequence: 9, arrival: at(50, 0) },
            ],
          },
        },
      ],
    }),
    '/v5/stoptimes': stopTimesPayload(
      NOW_MS,
      ['late', 'early', 'time', 'delay', 'right', 'arrival'].map((tripId, index) => ({
        minutes: 3 + 3 * index,
        tripId,
      })),
    ),
  });
  const { departures } = await fetchBoard(config, config.watched.stops[0], {
    now: NOW_MS,
    mono: 0,
  });
  assert.deepEqual(
    departures.map(({ tripId, minutes, delaySeconds, realtime }) => [
      tripId,
      minutes,
      delaySeconds,
      realtime,
    ]),
    [
      ['late', 5, 120, true],
      ['early', 8, 120, true],
      ['time', 11, 120, true],
      ['delay', 14, 120, true],
      ['right', 17, 120, true],
      ['arrival', 20, 120, true],
    ],
  );
});

test('the next stop of a trip is set on the right day, for the stops behind the bus', () => {
  const run = (nextScheduled) => ({ tripId: 'A', nextScheduled });
  const feedOf = (runs, timestamp = NOW) => ({ timestamp, stopTimes: [], runs });
  const next = (feed) => onTheRightDay(feed).runs.map(({ nextScheduled }) => nextScheduled);
  assert.deepEqual(next(feedOf([run(NOW + 60 + 86_400), run(NOW - 60 - 86_400), run(undefined)])), [
    NOW + 60,
    NOW - 60,
    undefined,
  ]);
  // Up to 12 hours away, as it is.
  assert.deepEqual(next(feedOf([run(NOW + 43_000), run(NOW - 43_000)])), [
    NOW + 43_000,
    NOW - 43_000,
  ]);
  // An undated feed is refused later (src/api/realtime.js): nothing to compare with.
  const undated = { ...feedOf([run(5)]), timestamp: undefined };
  assert.equal(onTheRightDay(undated), undated);
});

test('the feed is never read sooner than the network rebuilds it', () => {
  assert.equal(FEED_REBUILD_MS, NETWORK.realtime.rebuildMs);
});
