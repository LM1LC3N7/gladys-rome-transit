// -----------------------------------------------------------------------------
// Transitous client: departures of a stop code, route labels, descriptions.
// -----------------------------------------------------------------------------

import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  clearTransitousCache,
  describeStop,
  formatRoutes,
  gtfsId,
  knownStop,
  scheduledDepartures,
  stopTimes,
  tidyHeadsign,
  TransitousError,
} from '../src/api/transitous.js';
import { distanceMeters, stopByCode } from '../src/api/stops.js';
import { NETWORK } from '../src/network.js';
import { stopTimesPayload } from './helpers/fixtures.js';
import { restoreFetch, stubFetch } from './helpers/stubFetch.js';

const HOME = { lat: 43.593809, lon: -79.646228 };
const NOW = Date.UTC(2026, 9, 11, 16, 0, 0);

beforeEach(() => clearTransitousCache());
afterEach(() => restoreFetch());

test('Transitous ids give back the GTFS ids', () => {
  assert.equal(gtfsId('it-Lazio-Rome_80725'), '80725');
  assert.equal(gtfsId('20261011_08:32_it-Lazio-Rome_0#2616-2'), '0#2616-2');
  assert.equal(gtfsId(undefined), '');
});

test('a stop code is asked by its GTFS id, with a User-Agent', async () => {
  const calls = stubFetch({ '/v5/stoptimes': stopTimesPayload(NOW, [{ minutes: 3 }]) });
  await stopTimes('70042');
  assert.match(calls[0].url, /stopId=it-Lazio-Rome_70042&n=10/);
  assert.match(calls[0].headers['User-Agent'], /^gladys-rome-transit\/.*github\.com/);
  // A platform is asked for itself.
  await stopTimes('80725');
  assert.match(calls[1].url, /stopId=it-Lazio-Rome_80725&n=10/);
  await assert.rejects(stopTimes('00000'), TransitousError);
});

test('the departures: route labels from the table, other bays and termini dropped', async () => {
  stubFetch({
    '/v5/stoptimes': stopTimesPayload(NOW, [
      { minutes: 3 },
      {
        minutes: 7,
        routeId: '64',
        shortName: '64',
        headsign: 'Downtown | Macewan',
        delayMinutes: 2,
      },
      // Transitous may answer for a group of stops: the other side of the
      // street is another sign.
      { minutes: 8, stopId: '5833' },
      { minutes: 9, cancelled: true },
      { minutes: 10, pickupType: 'NOT_ALLOWED' },
      // A route the table does not know: the short name, zeros kept.
      {
        minutes: 11,
        routeId: 'new',
        shortName: '0R5',
        headsign: 'Mount Royal U',
        realTime: true,
      },
    ]),
  });
  const departures = await stopTimes('70042');
  assert.deepEqual(
    departures.map(({ route, headsign, delaySeconds, realtime }) => [
      route,
      headsign,
      delaySeconds,
      realtime,
    ]),
    [
      ['40', 'Downtown', 0, false],
      ['64', 'Downtown | Macewan', 120, false],
      ['0R5', 'Mount Royal U', 0, true],
    ],
  );
});

test('a metro board asks Transitous for 30 departures: the station answers for every platform', async () => {
  // Termini answers for its four platforms at once: 10 left 2-3 per platform.
  const calls = stubFetch({
    '/v5/stoptimes': stopTimesPayload(NOW, [
      { minutes: 3, routeId: 'MEA', shortName: 'MEA', stopId: 'AD12' },
    ]),
  });
  assert.equal(stopByCode('AD12').scheduleOnly, true);
  const board = await scheduledDepartures({ id: 'AD12', routes: [] }, { now: NOW });
  assert.equal(board.length, 1);
  assert.match(calls[0].url, /&n=30$/);
  // A bus stop keeps 10.
  await scheduledDepartures({ id: '70042', routes: [] }, { now: NOW });
  assert.match(calls[1].url, /&n=10$/);
});

test('Transitous failing says Transitous, never the Rome feed', async () => {
  stubFetch({ '/v5/stoptimes': { status: 503, body: 'down' } });
  await assert.rejects(scheduledDepartures({ id: 'AD12', routes: [] }, { now: NOW }), (err) => {
    assert.ok(err instanceof TransitousError);
    assert.match(err.userMessage.en, /^Transitous, which gives the metro timetable/);
    assert.match(err.userMessage.fr, /^Transitous, qui donne les horaires du métro/);
    assert.doesNotMatch(err.userMessage.en, /GTFS/);
    return true;
  });
});

test('a route Transitous names outside the table keeps its zeros', async () => {
  stubFetch({
    '/v5/stoptimes': stopTimesPayload(NOW, [
      { minutes: 3, routeId: 'X05B', shortName: '05B' },
      { minutes: 4, routeId: 'X089', shortName: '089' },
    ]),
  });
  const routes = (await stopTimes('70042')).map((departure) => departure.route);
  assert.deepEqual(routes, ['05B', '089']);
});

test('headsigns lose the route they repeat', () => {
  assert.equal(tidyHeadsign('3 Main/To Marine Dr Station', '3'), 'Main/To Marine Dr Station');
  assert.equal(tidyHeadsign('Canada Line To YVR-Airport', 'Canada Line'), 'YVR-Airport');
  assert.equal(tidyHeadsign('Mount Royal U', '40'), 'Mount Royal U');
  assert.equal(tidyHeadsign('40', '40'), '40');
  assert.equal(tidyHeadsign('Hospital ~ Hôpital', '45'), 'Hospital / Hôpital');
  assert.equal(tidyHeadsign('East - 114 Queens Quay East towards Carlaw', '114'), 'Carlaw');
  // ETS repeats the route: "9 Southgate". Rome writes its headsigns in
  // capitals: read in mixed case, its acronyms kept.
  assert.equal(tidyHeadsign('9 Southgate', '9'), 'Southgate');
  assert.equal(tidyHeadsign('360 Lewis Farms Super Express', '360'), 'Lewis Farms Super Express');
  assert.equal(tidyHeadsign('TERMINI', '40'), 'Termini');
  assert.equal(tidyHeadsign('ANAGNINA (MA)', 'MEA'), 'Anagnina (MA)');
  // Rome headsigns are the destination alone, kept as written.
  assert.equal(
    tidyHeadsign('Marion (continues to Glenelg)', 'G10'),
    'Marion (continues to Glenelg)',
  );
  assert.equal(
    tidyHeadsign('Rostrevor (continues as 530 to City)', 'H30'),
    'Rostrevor (continues as 530 to City)',
  );
  assert.equal(tidyHeadsign('City', '14'), 'City');
  assert.equal(tidyHeadsign('Downtown', '40'), 'Downtown');
});

test('scheduled departures have the shape of the real-time board', async () => {
  stubFetch({
    '/v5/stoptimes': stopTimesPayload(NOW, [
      { minutes: -5 },
      { minutes: 4, routeId: '64', shortName: '64', headsign: 'Downtown | Macewan' },
      { minutes: 2 },
    ]),
  });
  const board = await scheduledDepartures({ id: '70042', routes: [] }, { now: NOW });
  assert.deepEqual(
    board.map(({ route, minutes, realtime, headsign }) => [route, minutes, realtime, headsign]),
    [
      ['40', 2, false, 'Downtown'],
      ['64', 4, false, 'Downtown | Macewan'],
    ],
  );
  const filtered = await scheduledDepartures({ id: '70042', routes: ['64'] }, { now: NOW });
  assert.deepEqual(
    filtered.map((departure) => departure.route),
    ['64'],
  );
});

test('a stop description is cached for a day, and survives a failed refresh', async () => {
  const calls = stubFetch({
    '/v5/stoptimes': stopTimesPayload(NOW, [
      { minutes: 1, routeId: '64', shortName: '64', headsign: 'Downtown | Macewan' },
      { minutes: 2 },
      { minutes: 3 },
    ]),
  });
  const description = await describeStop('70042', { mono: 1000 });
  assert.equal(formatRoutes(description), '40 → Downtown, 64 → Downtown | Macewan');
  assert.equal(description.name, 'Argentina');
  // The trips seen at the stop name the route of a bare real-time prediction.
  assert.deepEqual(description.trips.get('T0'), { route: '64', headsign: 'Downtown | Macewan' });
  await describeStop('70042', { mono: 1000 + 3_600_000 });
  assert.equal(calls.length, 1);
  assert.equal(knownStop('70042'), description);

  restoreFetch();
  stubFetch({ '/v5/stoptimes': { status: 503, body: 'down' } });
  const stale = await describeStop('70042', { mono: 1000 + 2 * 86_400_000 });
  assert.equal(stale, description);
  assert.equal(await describeStop('00000', { mono: 1000 }), null);
});

test('a route serving both directions lists both', async () => {
  stubFetch({
    '/v5/stoptimes': stopTimesPayload(NOW, [
      { minutes: 1, headsign: 'West' },
      { minutes: 2, headsign: 'East' },
      { minutes: 3, headsign: 'West' },
    ]),
  });
  assert.equal(formatRoutes(await describeStop('70042', { mono: 1000 })), '40 → West/East');
});

test('distances', () => {
  assert.equal(distanceMeters(HOME, HOME), 0);
  const oneKmNorth = { lat: HOME.lat + 1 / 111.2, lon: HOME.lon };
  assert.ok(Math.abs(distanceMeters(HOME, oneKmNorth) - 1000) < 5);
});

test('a headsign in capitals is read as the stop names are', () => {
  // Rome reads its headsigns in capitals as its stop names; a direction-like
  // first letter stays.
  assert.equal(typeof NETWORK.tidyHeadsign, 'function');
  assert.equal(tidyHeadsign('P.ZA STAZIONE S. PIETRO (FL)', '64'), 'P.za Stazione S. Pietro (FL)');
  assert.equal(tidyHeadsign('STAZ.NE METRO CIPRO (MA)', '492'), 'Staz.ne Metro Cipro (MA)');
  assert.equal(tidyHeadsign('W Mall', ''), 'W Mall');
  assert.equal(tidyHeadsign('10 North Service Rd', '10'), 'North Service Rd');
  assert.equal(tidyHeadsign('', '10'), '');
});

test('a hostile headsign is cut and read in linear time', () => {
  const hostile = `a${' '.repeat(80_000)}b`;
  const started = performance.now();
  const value = tidyHeadsign(hostile, '10');
  assert.ok(performance.now() - started < 300, 'quadratic regex');
  assert.ok(value.length <= 200);
  assert.equal(tidyHeadsign(`x${' '.repeat(1000)}~ y`, '').length <= 200, true);
});

test('the stop description ages on the monotonic clock, never on the wall clock', async (t) => {
  const calls = stubFetch({ '/v5/stoptimes': stopTimesPayload(NOW, [{ minutes: 1 }]) });
  await describeStop('70042', { mono: 5_000_000 });
  // A wall clock jumping a day ahead ages nothing.
  t.mock.method(Date, 'now', () => NOW + 86_400_000 * 3);
  await describeStop('70042', { mono: 5_000_000 + 1000 });
  assert.equal(calls.length, 1);
  // A time before the recorded one is stale, never fresh.
  await describeStop('70042', { mono: 4_000_000 });
  assert.equal(calls.length, 2);
  await describeStop('70042', { mono: 4_000_000 + 2000 });
  assert.equal(calls.length, 2);
});
