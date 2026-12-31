// -----------------------------------------------------------------------------
// The real time refused or down. Since 2026-12-31 romamobilita.it sends some requests
// to the check page of an anti-robot service on another host, which answers HTTP 477:
// a refusal. The check is never called, the tries are spaced out, the stops go on with
// their timetable, and the user reads why, without any HTTP status.
// -----------------------------------------------------------------------------

import { test, beforeEach, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { validateWidgetContent } from '@gladysassistant/integration-sdk';
import { createFakeGladys } from './helpers/fakeGladys.js';
import { alertsFeed, stopTimesPayload } from './helpers/fixtures.js';
import { encodeFeed } from './helpers/gtfsRealtimeEncoder.js';
import { restoreFetch, stubFetch } from './helpers/stubFetch.js';
import { clearBoardMemory, fetchBoard, REALTIME_DOWN } from '../src/api/board.js';
import { clearPauses, ForeignRedirectError, request, setHttpClock } from '../src/api/http.js';
import { clearLineStatusMemory, fetchLineStatus } from '../src/api/lines.js';
import {
  clearRealtimeCache,
  FEED_GONE_MESSAGE,
  FEED_REFUSED_MESSAGE,
  getTripUpdates,
  NOT_ANSWERING_MESSAGE,
  realtimeErrorFor,
  STALE_FEED_MAX_MS,
} from '../src/api/realtime.js';
import { clearTransitousCache } from '../src/api/transitous.js';
import { normalizeConfig } from '../src/config.js';
import { pollDevice } from '../src/devices/index.js';
import {
  clearOutages,
  realtimeDownOf,
  recordRealtimeDown,
  recordReadFailure,
  setOutageListener,
} from '../src/devices/outage.js';
import { clearPollSchedule } from '../src/devices/pollSchedule.js';
import { clearReadings } from '../src/devices/readings.js';
import { clearStateCache } from '../src/devices/stateCache.js';
import { formatSummary, NO_DATA_SUMMARY } from '../src/devices/stop.js';
import { NETWORK } from '../src/network.js';
import { SCENE_ACTIONS } from '../src/scenes/actions.js';
import { clearSceneMemory } from '../src/scenes/triggers.js';
import { describeStatus } from '../src/status.js';
import { WIDGETS } from '../src/widgets/index.js';

const TRIPS = NETWORK.realtime.tripUpdatesUrl;
const ALERTS = NETWORK.realtime.alertsUrl;
const TIMETABLE = '/v5/stoptimes';
const CHECK = 'https://validate.check.example/';
const STOP_ID = 'transit-stop:70042';
const LINES_ID = 'transit-lines:network';
const config = normalizeConfig({ stops: '70042', language: 'fr', max_departures: 2 });
const stop = { id: '70042', routes: [] };

/** The server behind its wall, as it answered on 2026-12-31. */
const wall = {
  '/rome_rtgtfs_': { status: 302, body: '', headers: { location: `${CHECK}?ssa=1&ssb=2` } },
  [CHECK]: { status: 477, body: '<html>check</html>' },
};
const down = { status: 503, body: 'down' };
const planned = (minutes) => () =>
  stopTimesPayload(
    Date.now(),
    minutes.map((one) => ({ minutes: one, tripId: `P${one}` })),
  );
/** A feed read now, a bus due in `seconds`. */
const live = (seconds) => () => {
  const now = Math.floor(Date.now() / 1000);
  return encodeFeed({
    timestamp: now,
    entities: [
      {
        tripUpdate: {
          trip: { tripId: 'T', routeId: '64' },
          stopTimeUpdates: [{ stopId: '70042', departure: { time: now + seconds } }],
        },
      },
    ],
  });
};

function createdGladys(...ids) {
  const gladys = createFakeGladys();
  gladys.devices = ids.map((id) => ({
    external_id: id,
    name: id,
    params: id === STOP_ID ? [{ name: 'stop_code', value: '70042' }] : [],
  }));
  return gladys;
}
const last = (gladys, feature) =>
  gladys.published.filter((entry) => entry.featureExternalId === feature).at(-1);
/** The monotonic clock, which moves by a minute at each poll. */
let polls = 0;
const realMono = performance.now.bind(performance);
async function poll(gladys, id) {
  polls += 1;
  clearPollSchedule();
  return pollDevice(gladys, { external_id: id }, config).then(
    () => 'ok',
    (err) => err,
  );
}
const widget = async (key, settings = { stop: STOP_ID }) => {
  clearReadings();
  const content = await WIDGETS[key](createdGladys(STOP_ID), { settings, config });
  assert.deepEqual(validateWidgetContent(content), []);
  return content.components;
};
const nextDepartures = (route = '') =>
  SCENE_ACTIONS.get_next_departures(createdGladys(STOP_ID), {
    fields: { stop: STOP_ID, route },
    config,
  });

beforeEach(() => {
  clearPollSchedule();
  clearStateCache();
  clearReadings();
  clearSceneMemory();
  clearRealtimeCache();
  clearTransitousCache();
  clearBoardMemory();
  clearLineStatusMemory();
  clearOutages();
  clearPauses();
  setOutageListener(null);
  mock.method(performance, 'now', () => realMono() + polls * 60_000);
});
afterEach(() => {
  mock.restoreAll();
  restoreFetch();
  setHttpClock();
  setOutageListener(null);
});

// --- The redirect ---------------------------------------------------------------

test('a redirect to another host is a refusal, and that host is never called', async () => {
  // Whatever the check would answer: 477, a page, a feed.
  for (const check of [wall[CHECK], { status: 200, body: '<html></html>' }, live(60)]) {
    const calls = stubFetch({ ...wall, [CHECK]: check, [TIMETABLE]: planned([]) });
    await assert.rejects(request(TRIPS), (err) => {
      assert.ok(err instanceof ForeignRedirectError);
      assert.match(err.message, /validate\.check\.example/);
      assert.doesNotMatch(err.message, /ssa=/);
      return true;
    });
    for (const read of [
      () => getTripUpdates(config, { fresh: true }),
      () => fetchLineStatus(config),
    ]) {
      await assert.rejects(read(), (err) => {
        assert.equal(err.userMessage, FEED_REFUSED_MESSAGE);
        return true;
      });
    }
    assert.deepEqual(
      calls.map(({ url }) => url),
      [TRIPS, TRIPS, ALERTS],
    );
    assert.ok(calls.every(({ headers }) => !headers.Cookie));
  }
});

test('the redirects of the server to itself are followed, from http to https too', async () => {
  const seen = [];
  const { host } = new URL(TRIPS);
  const hops = [
    `http://${host}/a.pb`,
    `https://${host}/wp-content/uploads/shared/a.pb`,
    '/last.pb',
  ];
  globalThis.fetch = async (url) => {
    seen.push(String(url));
    const location = hops[seen.length - 1];
    return new Response('', location ? { status: 301, headers: { location } } : {});
  };
  assert.equal((await request(TRIPS)).status, 200);
  assert.deepEqual(seen, [TRIPS, hops[0], hops[1], `https://${host}/last.pb`]);
  // A look-alike, another port, a subdomain: other hosts.
  for (const other of [`https://${host}.example/a`, `https://${host}:8443/a`, `//www.${host}/a`]) {
    seen.length = 0;
    hops.splice(0, 3, other);
    await assert.rejects(request(TRIPS), ForeignRedirectError);
    assert.equal(seen.length, 1);
  }
});

test('every 4xx of an open feed is a refusal, except those that say something else', () => {
  const said = (status) => realtimeErrorFor(status, '', 'TripUpdates').userMessage;
  for (const status of [400, 401, 403, 406, 407, 409, 411, 451, 477, 499]) {
    assert.equal(said(status), FEED_REFUSED_MESSAGE, String(status));
  }
  for (const status of [404, 410]) assert.equal(said(status), FEED_GONE_MESSAGE);
  for (const status of [408, 500, 504]) assert.equal(said(status), NOT_ANSWERING_MESSAGE);
  assert.match(said(429).fr, /limite les requêtes/);
});

test('a day behind the wall: one attempt an hour, none to the check', async () => {
  let minute = 0;
  const start = Date.UTC(2026, 11, 31, 10);
  const now = () => start + minute * 60_000;
  setHttpClock({ monotonic: () => 1e6 + minute * 60_000, now });
  for (const answer of [wall['/rome_rtgtfs_'], { status: 477, body: '' }]) {
    clearPauses();
    const calls = stubFetch({
      ...wall,
      '/rome_rtgtfs_': answer,
      [TIMETABLE]: () => stopTimesPayload(now(), [{ minutes: 10 }, { minutes: 900 }]),
    });
    for (minute = 0; minute < 1440; minute += 1) {
      const clock = { now: now(), mono: 1e6 + minute * 60_000 };
      const board = await fetchBoard(config, stop, clock);
      assert.ok(board.departures.length > 0);
      assert.equal(board.realtimeDown.refused, true);
      if (minute % 5 === 0) await assert.rejects(fetchLineStatus(config, { now: now() }));
    }
    const to = (text) => calls.filter(({ url }) => url.includes(text)).length;
    assert.equal(to('check.example'), 0);
    assert.ok(to('romamobilita.it') <= 60, `${to('romamobilita.it')} requests`);
    assert.ok(to('romamobilita.it') >= 40, 'still tried about once an hour');
  }
});

// --- The timetable takes over -----------------------------------------------------

test('behind the wall a stop shows its timetable, and says the real time is missing', async () => {
  const gladys = createdGladys(STOP_ID, LINES_ID);
  let told = 0;
  setOutageListener(() => {
    told += 1;
  });
  stubFetch({ ...wall, [TIMETABLE]: planned([10.5, 25.5, 40.5]) });
  for (let read = 0; read < 4; read += 1) {
    assert.equal(await poll(gladys, STOP_ID), 'ok');
    assert.ok((await poll(gladys, LINES_ID)) instanceof Error);
  }
  assert.equal(
    last(gladys, `${STOP_ID}:departures`).text,
    '40 ~10 min · 40 ~25 min (temps réel indisponible)',
  );
  assert.equal(last(gladys, `${STOP_ID}:departure_1`).state, 10);
  assert.equal(last(gladys, `${LINES_ID}:line_tram_14_status`).text, 'Inconnu');
  assert.equal(last(gladys, `${LINES_ID}:line_tram_14_message`).text, FEED_REFUSED_MESSAGE.fr);
  // Once for the stop, once for the outage of the lines.
  assert.equal(told, 2);

  const { connected, message } = describeStatus(gladys, config);
  assert.equal(connected, true);
  assert.equal(
    message.fr,
    `${FEED_REFUSED_MESSAGE.fr} Temps réel indisponible : les arrêts affichent les horaires prévus (~). 1 appareil(s) affiche(nt) « Inconnu » ou 999 jusqu’à la prochaine bonne lecture.`,
  );
  assert.match(message.en, /Real time unavailable: the stops show the scheduled times \(~\)\. 1 /);
  // The stop alone.
  const alone = describeStatus(createdGladys(STOP_ID), config);
  assert.equal(alone.connected, true);
  assert.equal(
    alone.message.fr,
    `${FEED_REFUSED_MESSAGE.fr} Temps réel indisponible : les arrêts affichent les horaires prévus (~).`,
  );

  const card = await widget('departures');
  assert.deepEqual(card.at(-1).text, REALTIME_DOWN.refused);
  assert.equal(card[2].items[0].value, '~10 min');
  assert.equal(card[2].items[0].color, 'neutral');
  const [lines] = await widget('line_status', {});
  assert.deepEqual(lines.text, FEED_REFUSED_MESSAGE);

  const answer = await nextDepartures();
  assert.equal(answer.summary, '40 ~10 min · 40 ~25 min (temps réel indisponible)');
  assert.deepEqual([answer.realtime, answer.timing], [false, 'prévu, non suivi']);
  await assert.rejects(
    SCENE_ACTIONS.get_line_status(gladys, { fields: { line: 'tram_14' }, config }),
    { message: FEED_REFUSED_MESSAGE.fr },
  );

  // The feed is back.
  stubFetch({ [TRIPS]: live(245), [ALERTS]: alertsFeed([]), [TIMETABLE]: planned([]) });
  assert.equal(await poll(gladys, STOP_ID), 'ok');
  assert.equal(await poll(gladys, LINES_ID), 'ok');
  assert.equal(last(gladys, `${STOP_ID}:departures`).text, '64 4 min · 40 ~10 min');
  assert.equal(told, 4);
  assert.match(describeStatus(gladys, config).message.fr, /^Connecté|^Prêt/);
});

test('the timetable missing too: departures unknown, never "no departure"', async () => {
  const gladys = createdGladys(STOP_ID);
  // Down, or at its end while buses do leave from this stop.
  for (const timetable of [down, planned([])]) {
    clearTransitousCache();
    clearOutages();
    clearStateCache();
    stubFetch({ ...wall, [TIMETABLE]: timetable });
    const expected = `${FEED_REFUSED_MESSAGE.fr} ${REALTIME_DOWN.nothing.fr}`;
    for (let read = 0; read < 4; read += 1) {
      const err = await poll(gladys, STOP_ID);
      assert.equal(err.userMessage.fr, expected);
      assert.equal(err.userMessage.en, `${FEED_REFUSED_MESSAGE.en} ${REALTIME_DOWN.nothing.en}`);
    }
    assert.equal(last(gladys, `${STOP_ID}:departures`).text, NO_DATA_SUMMARY.fr);
    assert.equal(last(gladys, `${STOP_ID}:departure_1`).state, 999);
    const status = describeStatus(gladys, config);
    assert.equal(status.connected, false);
    assert.ok(status.message.fr.startsWith(expected));
    const [text] = await widget('departures');
    assert.equal(text.text.fr, expected);
    await assert.rejects(nextDepartures(), { message: expected });
  }
});

test('without the feed, an empty timetable that goes on says "none scheduled"', async () => {
  const landmark = NETWORK.timetableLandmark;
  stubFetch({
    ...wall,
    [TIMETABLE]: (url) =>
      stopTimesPayload(Date.now(), [
        url.includes(`_${landmark}&`) ? { minutes: 20, stopId: landmark } : { minutes: 3000 },
      ]),
  });
  const board = await fetchBoard(config, stop);
  assert.deepEqual([board.departures, board.incomplete], [[], null]);
  assert.equal((await nextDepartures()).summary, 'Aucun passage prévu (temps réel indisponible)');
  const card = await widget('departures');
  assert.deepEqual(card.at(-1).text, {
    en: 'No scheduled departure. Real time unavailable.',
    fr: 'Aucun passage prévu. Temps réel indisponible.',
  });
  assert.equal(formatSummary([], 'en', null, {}), 'No scheduled departure (real time unavailable)');
});

test('a timetable that runs low without the feed says both', async () => {
  // The board holds one departure, and routes nobody names.
  const unnamed = { minutes: 8, routeId: '99999', shortName: '' };
  stubFetch({
    ...wall,
    [TIMETABLE]: () => stopTimesPayload(Date.now(), [unnamed, { minutes: 20.5 }]),
  });
  const board = await fetchBoard(config, { id: '70042', routes: ['40'] });
  assert.deepEqual(board.realtimeDown, { refused: true, note: REALTIME_DOWN.partial });
  assert.equal(
    formatSummary(board.departures, 'fr', board.incomplete, board.realtimeDown),
    '40 ~20 min (temps réel indisponible, liste incomplète)',
  );
});

test('a feed down, frozen or unreadable hands over to the timetable too', async () => {
  const old = () => encodeFeed({ timestamp: Math.floor(Date.now() / 1000) - 3600 });
  for (const answer of [down, old, { status: 404, body: '' }, { status: 200, body: 'Down' }]) {
    clearRealtimeCache();
    stubFetch({ [TRIPS]: answer, [TIMETABLE]: planned([10.5]) });
    const board = await fetchBoard(config, stop);
    assert.deepEqual(board.realtimeDown, { refused: false, note: REALTIME_DOWN.failing });
    assert.deepEqual(
      board.departures.map(({ minutes, realtime }) => [minutes, realtime]),
      [[10, false]],
    );
  }
  const gladys = createdGladys(STOP_ID);
  assert.equal(await poll(gladys, STOP_ID), 'ok');
  assert.match(
    describeStatus(gladys, config).message.fr,
    /ne peuvent pas être lues pour l’instant\. Temps réel indisponible/,
  );
  // The timetable down as well: no HTTP status in what the user reads.
  clearRealtimeCache();
  clearTransitousCache();
  stubFetch({ [TRIPS]: { status: 200, body: 'Down' }, [TIMETABLE]: down });
  await assert.rejects(fetchBoard(config, stop), (err) => {
    assert.equal(err.userMessage.fr, `${NOT_ANSWERING_MESSAGE.fr} ${REALTIME_DOWN.nothing.fr}`);
    return true;
  });
  // The timetable of a metro station says nothing of the feed.
  stubFetch({ ...wall, [TIMETABLE]: planned([10.5]) });
  clearTransitousCache();
  assert.equal((await fetchBoard(config, stop, { source: 'schedule' })).realtimeDown, undefined);
});

test('one failed read does not turn the tracked buses into scheduled ones', async () => {
  const start = Date.now();
  const at = async (ms) => {
    const { departures, realtimeDown } = await fetchBoard(config, stop, {
      now: start + ms,
      mono: 1e9 + ms,
    });
    return [departures.map(({ realtime }) => realtime), realtimeDown?.refused];
  };
  stubFetch({ [TRIPS]: live(900), [TIMETABLE]: planned([10.5, 700]) });
  assert.deepEqual(await at(0), [[false, true, false], undefined]);
  // The bus of the last good read is still there, tracked, for five minutes.
  stubFetch({ ...wall, [TIMETABLE]: planned([10.5, 700]) });
  assert.deepEqual(await at(60_000), [[false, true, false], undefined]);
  assert.deepEqual(await at(STALE_FEED_MAX_MS - 1), [[false, true, false], undefined]);
  assert.deepEqual(await at(STALE_FEED_MAX_MS), [[false, false], true]);
  // A test of the connection asks the server, not the last read.
  stubFetch({ [TRIPS]: live(900) });
  clearRealtimeCache();
  await getTripUpdates(config, { fresh: true });
  stubFetch(wall);
  await assert.rejects(getTripUpdates(config, { fresh: true }));
});

test('no scene for a bus starts on the timetable alone, unless it asks for it', async () => {
  const gladys = createdGladys(STOP_ID);
  const passes = async (minutes) => {
    clearTransitousCache();
    stubFetch({
      ...wall,
      [TIMETABLE]: () => stopTimesPayload(Date.now(), [{ minutes, tripId: 'A' }]),
    });
    assert.equal(await poll(gladys, STOP_ID), 'ok');
  };
  // One planned time for both reads, 6 minutes then 4 minutes away.
  const time = Date.now() + 6.5 * 60_000;
  const realNow = Date.now;
  try {
    await passes(6.5);
    Date.now = () => time - 4.5 * 60_000;
    await passes(4.5);
  } finally {
    Date.now = realNow;
  }
  assert.deepEqual(
    gladys.sceneEvents.map(({ key, data }) => [key, data.tracking, data.threshold, data.realtime]),
    [['departure_approaching_tracking', 'all', '5', false]],
  );
});

test('the status line is told when the reason changes, not at every read', () => {
  let told = 0;
  setOutageListener(() => {
    told += 1;
  });
  recordRealtimeDown('a', undefined);
  assert.equal(told, 0);
  for (const refused of [false, false, true, true]) recordRealtimeDown('a', { refused });
  assert.equal(told, 2);
  recordRealtimeDown('b', { refused: false });
  assert.deepEqual(realtimeDownOf(['a', 'b']), { refused: true });
  assert.deepEqual(realtimeDownOf(['b']), { refused: false });
  assert.equal(realtimeDownOf(['c']), undefined);
  // In outage, a stop shows nothing: not its timetable.
  recordReadFailure('b', null, 0);
  recordReadFailure('b', null, 1);
  assert.deepEqual(realtimeDownOf(['b']), { refused: false });
  recordReadFailure('b', null, 1e9);
  assert.equal(realtimeDownOf(['b']), undefined);
  recordRealtimeDown('a', undefined);
  assert.equal(realtimeDownOf(['a']), undefined);
  recordRealtimeDown('a', { refused: false });
  clearOutages();
  assert.equal(realtimeDownOf(['a']), undefined);
});

test('what the user reads fits, in both languages, and names no HTTP status', () => {
  const { nothing, ...notes } = REALTIME_DOWN;
  for (const note of Object.values(notes)) {
    for (const text of Object.values(note)) assert.ok(text.length <= 80, text);
    assert.match(note.fr, /^Temps réel indisponible/);
  }
  for (const cause of [FEED_REFUSED_MESSAGE, FEED_GONE_MESSAGE, NOT_ANSWERING_MESSAGE]) {
    for (const language of ['en', 'fr']) {
      const text = `${cause[language]} ${nothing[language]}`;
      assert.doesNotMatch(text, /HTTP|477/);
      if (cause !== FEED_GONE_MESSAGE) assert.ok(text.length <= 300, `${text.length}: ${text}`);
    }
  }
  assert.match(FEED_REFUSED_MESSAGE.fr, /^Le réseau de transport refuse l’accès/);
  assert.match(FEED_REFUSED_MESSAGE.en, /^The transit network refuses access/);
});
