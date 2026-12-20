// -----------------------------------------------------------------------------
// The tram line status, from the Rome GTFS-Realtime service alerts.
// -----------------------------------------------------------------------------

import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyAlert,
  fetchLineStatus,
  boundMessage,
  clearLineStatusMemory,
  isActive,
  lineRouteIds,
  UNTRUSTED_HEADER_READS,
  MAX_MESSAGE,
  LINE_STATUS,
  parseAlerts,
  pickText,
} from '../src/api/lines.js';
import { clearRealtimeCache, RealtimeApiError } from '../src/api/realtime.js';
import { decodeAlerts } from '../src/api/gtfsRealtime.js';
import { normalizeConfig } from '../src/config.js';
import { foldText, NETWORK } from '../src/network.js';
import { alertsFeed, lineAlert, routeOf } from './helpers/fixtures.js';
import { restoreFetch, stubFetch } from './helpers/stubFetch.js';

const NOW_MS = 1_760_100_000_000;
const NOW = NOW_MS / 1000;
const ALERTS = new URL(NETWORK.realtime.alertsUrl).pathname;

const statuses = (status) => Object.fromEntries(status.lines.map((line) => [line.id, line.status]));
const read = (alerts, language = 'en') =>
  parseAlerts(decodeAlerts(alertsFeed(alerts)), { language, now: NOW_MS });

beforeEach(() => {
  clearRealtimeCache();
  clearLineStatusMemory();
});
afterEach(() => restoreFetch());

test('no alert: every line runs normally', () => {
  const status = read([]);
  assert.ok(status.lines.every((line) => line.status === LINE_STATUS.NORMAL && !line.message));
  assert.deepEqual(
    status.lines.map((line) => line.id),
    NETWORK.lines.map((line) => line.id),
  );
});

test('a line alert disrupts its line only, with its message', () => {
  const status = read([lineAlert('tram_14')], 'fr');
  assert.equal(statuses(status)['tram_14'], LINE_STATUS.DISRUPTED);
  assert.equal(statuses(status)['tram_5'], LINE_STATUS.NORMAL);
  // No French nor English text: the Italian one rather than nothing.
  assert.equal(
    status.lines.find((line) => line.id === 'tram_14').message,
    'Tram 14: bus sostitutivi tra Porta Maggiore e Togliatti.',
  );
});

test('station, accessibility and future alerts leave the line running', () => {
  const status = read([
    // An elevator: an accessibility issue.
    lineAlert('tram_5', 'Lift out of service at Termini (MA-MB-FS)', { effect: 11 }),
    // A platform closed at a station of the line.
    lineAlert('tram_19', 'Platform closed', {
      effect: 9,
      informedEntities: [{ routeId: routeOf('tram_19'), stopId: '80725' }],
    }),
    // Next weekend's closure, announced today.
    lineAlert('tram_14', 'Weekend closure', {
      activePeriods: [{ start: NOW + 86_400 * 5, end: NOW + 86_400 * 6 }],
    }),
  ]);
  assert.ok(status.lines.every((line) => line.status === LINE_STATUS.NORMAL));
});

test('a detour is a notice, the worst status wins, messages of that status only', () => {
  const status = read([
    lineAlert('tram_19', 'Trams run on a modified schedule.', { effect: 6 }),
    lineAlert('tram_5', 'Buses replace the trams.', { effect: 4 }),
    lineAlert('tram_5', 'No trams between Porta Maggiore and Togliatti.'),
  ]);
  assert.equal(statuses(status)['tram_19'], LINE_STATUS.NOTICE);
  const tram = status.lines.find((line) => line.id === 'tram_5');
  assert.equal(tram.status, LINE_STATUS.DISRUPTED);
  assert.equal(tram.message, 'No trams between Porta Maggiore and Togliatti.');
});

test('helpers: texts, periods, effects', () => {
  const texts = [
    { text: 'Hello', language: 'en-CA' },
    { text: 'Bonjour', language: 'fr' },
  ];
  assert.equal(pickText(texts, 'fr'), 'Bonjour');
  assert.equal(pickText(texts, 'en'), 'Hello');
  assert.equal(pickText([{ text: 'Only' }], 'fr'), 'Only');
  assert.equal(pickText(undefined, 'fr'), '');
  assert.equal(isActive({ activePeriods: [] }, NOW), true);
  assert.equal(isActive({ activePeriods: [{ start: NOW - 10 }] }, NOW), true);
  assert.equal(isActive({ activePeriods: [{ end: NOW - 10 }] }, NOW), false);
  assert.equal(classifyAlert({ effect: 3 }), LINE_STATUS.DISRUPTED);
  assert.equal(classifyAlert({ effect: 7, severity: 4 }), LINE_STATUS.DISRUPTED);
  assert.equal(classifyAlert({ effect: 7 }), LINE_STATUS.NOTICE);
});

test('a Rome alert reads as one line, in Italian when nothing else is written', async () => {
  const description =
    'La linea dalle ore 08.00 di Venerdì 03 Ottobre\r\nProv. da P.le del Verano: normale itinerario\r\n';
  stubFetch({
    [ALERTS]: alertsFeed(
      [
        lineAlert('tram_8', '', {
          effect: 4,
          headerText: [],
          descriptionText: [{ text: description, language: 'it' }],
        }),
        lineAlert('tram_3', ' Lavori  Parco\r\ndel Celio ', {
          effect: 4,
          headerText: [{ text: ' Lavori  Parco\r\ndel Celio ', language: 'it' }],
        }),
      ],
      NOW,
    ),
  });
  const status = await fetchLineStatus(normalizeConfig({ language: 'fr' }), { now: NOW_MS });
  const message = (id) => status.lines.find((line) => line.id === id).message;
  assert.equal(
    message('tram_8'),
    'La linea dalle ore 08.00 di Venerdì 03 Ottobre Prov. da P.le del Verano: normale itinerario',
  );
  assert.equal(message('tram_3'), 'Lavori Parco del Celio');
  // A detour (the effect of most Rome alerts): a notice, never a disruption.
  assert.equal(statuses(status).tram_3, LINE_STATUS.NOTICE);
  assert.equal(foldText(undefined), '');
});

test('a bus route written with a zero is not the tram of the same number', () => {
  // "03" is a bus, "3" the tram: an alert on the bus leaves the tram running.
  const status = read([
    {
      effect: 1,
      informedEntities: [{ routeId: '03' }, { routeId: '014' }],
      headerText: [{ text: 'Linea 03 deviata', language: 'it' }],
    },
  ]);
  assert.ok(status.lines.every((line) => line.status === LINE_STATUS.NORMAL));
});

test('the real Rome route ids of each tram line, variants and replacement buses included', () => {
  // Written out, not read from NETWORK: a wrong route_id there must fail here.
  const ids = Object.fromEntries(NETWORK.lines.map((line) => [line.id, lineRouteIds(line)]));
  assert.deepEqual(ids, {
    tram_2: ['2', '2BUS'],
    tram_3: ['3', '3L', '3NAV'],
    tram_5: ['5'],
    tram_8: ['8', '8BUS'],
    tram_14: ['14', '14L', '14NAV'],
    tram_19: ['19', '19BUS', '19L', '19NAV'],
  });
  // A variant appears in the table: it counts without a code change.
  assert.deepEqual(lineRouteIds({ routeIds: ['5'] }, ['5', '5NAV', '05B', '50', '5x']), [
    '5',
    '5NAV',
  ]);
});

test('an alert on a tram variant or its replacement bus is the tram line', () => {
  // The real alerts of 2026-12-20: "19L" reduced service, "8BUS" with the
  // works of tram 3, "14NAV" a shuttle; "03" and "20L" are buses.
  const alert = (routeId, effect) => ({
    effect,
    informedEntities: [{ routeId }],
    headerText: [{ text: `Linea ${routeId}`, language: 'it' }],
  });
  const status = statuses(
    read([alert('19L', 2), alert('8BUS', 4), alert('14', 1), alert('03', 1), alert('20L', 1)]),
  );
  assert.deepEqual(status, {
    tram_2: LINE_STATUS.NORMAL,
    tram_3: LINE_STATUS.NORMAL,
    tram_5: LINE_STATUS.NORMAL,
    tram_8: LINE_STATUS.NOTICE,
    tram_14: LINE_STATUS.DISRUPTED,
    tram_19: LINE_STATUS.DISRUPTED,
  });
  assert.equal(statuses(read([alert('3NAV', 6)])).tram_3, LINE_STATUS.NOTICE);
});

test('an alerts header 20 min old is stale; 19 min is read; ahead of now is unknown', async () => {
  const lineAt = async (header) => {
    clearLineStatusMemory();
    restoreFetch();
    stubFetch({ [ALERTS]: alertsFeed([lineAlert('tram_14')], header) });
    const status = await fetchLineStatus(normalizeConfig(), { now: NOW_MS });
    return statuses(status).tram_14;
  };
  assert.equal(NETWORK.realtime.alertsStaleSeconds, 20 * 60);
  assert.equal(await lineAt(NOW - 19 * 60), LINE_STATUS.DISRUPTED);
  assert.equal(await lineAt(NOW - 20 * 60 - 30), LINE_STATUS.UNKNOWN);
  // A small drift ahead (under 5 min) is a clock, not a lie.
  assert.equal(await lineAt(NOW + 4 * 60), LINE_STATUS.DISRUPTED);
  assert.equal(await lineAt(NOW + 20 * 60), LINE_STATUS.UNKNOWN);
  // Rome writes true UTC: no hook moves the header.
  assert.equal(NETWORK.realtime.alertsTimestamp, undefined);
});

test('the status is read from the open alerts feed, without a key', async () => {
  const calls = stubFetch({ [ALERTS]: alertsFeed([lineAlert('tram_14')], NOW) });
  const status = await fetchLineStatus(normalizeConfig(), { now: NOW_MS });
  assert.equal(statuses(status)['tram_14'], LINE_STATUS.DISRUPTED);
  assert.equal(calls[0].url, NETWORK.realtime.alertsUrl);
  // Some operators refuse a strict protobuf Accept header (HTTP 406): */* is kept.
  assert.match(calls[0].headers.Accept, /\*\/\*/);
  assert.match(
    calls[0].headers['User-Agent'],
    /^gladys-rome-transit\/\d+\.\d+\.\d+ \(\+https:\/\/github\.com\/LM1LC3N7\/gladys-rome-transit\)$/,
  );
});

test('a web page instead of the feed (moved or withdrawn) is an error, never "Normal"', async () => {
  for (const route of [
    { status: 200, body: '\n<!DOCTYPE html><html><body>Pagina non trovata</body></html>' },
    { status: 200, body: ' \r\n\t<html></html>', headers: { 'Content-Type': 'text/html' } },
  ]) {
    clearLineStatusMemory();
    restoreFetch();
    stubFetch({ [ALERTS]: route });
    await assert.rejects(fetchLineStatus(normalizeConfig(), { now: NOW_MS }), (err) => {
      assert.ok(err instanceof RealtimeApiError);
      assert.match(err.userMessage.fr, /page web au lieu du flux Alerts/);
      return true;
    });
  }
  // A 404 (file withdrawn): an error too.
  restoreFetch();
  stubFetch({ [ALERTS]: { status: 404, body: '<html>Not Found</html>' } });
  await assert.rejects(fetchLineStatus(normalizeConfig(), { now: NOW_MS }), RealtimeApiError);
});

test('a feed served base64-encoded (the JSON answer of the gateway) is an error, never "Normal"', async () => {
  const body = Buffer.from(alertsFeed([], NOW)).toString('base64');
  stubFetch({ [ALERTS]: { status: 200, body, headers: { 'Content-Type': 'application/json' } } });
  await assert.rejects(fetchLineStatus(normalizeConfig(), { now: NOW_MS }), (err) => {
    assert.ok(err instanceof RealtimeApiError);
    assert.match(err.userMessage.fr, /JSON au lieu de GTFS-Realtime/);
    return true;
  });
  // The same bytes without the JSON type still never read as "Normal".
  restoreFetch();
  stubFetch({ [ALERTS]: { status: 200, body } });
  await assert.rejects(fetchLineStatus(normalizeConfig(), { now: NOW_MS }), /Malformed|wire type/);
});

// --- Untrusted headers, entities, bounds ---------------------------------------

test('an untrusted header says why on every line, then fails after 3 reads in a row', async () => {
  const config = normalizeConfig({ language: 'fr' });
  const read = (header) => {
    restoreFetch();
    stubFetch({ [ALERTS]: alertsFeed([lineAlert('tram_14')], header) });
    return fetchLineStatus(config, { now: NOW_MS });
  };
  assert.equal(UNTRUSTED_HEADER_READS, 3);
  const stale = await read(NOW - 40 * 60);
  for (const line of stale.lines) {
    assert.equal(line.status, LINE_STATUS.UNKNOWN);
    assert.match(line.message, /n’est plus mis à jour depuis 40 min/);
  }
  const ahead = await read(NOW + 20 * 60);
  assert.match(ahead.lines[0].message, /daté de 20 min dans le futur/);
  await assert.rejects(read(NOW - 40 * 60), (err) => {
    assert.ok(err instanceof RealtimeApiError);
    assert.match(err.userMessage.en, /not been updated for 40 min/);
    assert.match(err.userMessage.fr, /état des lignes inconnu/);
    return true;
  });
  // A good header resets the count.
  assert.equal(statuses(await read(NOW - 60)).tram_14, LINE_STATUS.DISRUPTED);
  assert.equal((await read(NOW - 40 * 60)).lines[0].status, LINE_STATUS.UNKNOWN);
  // English when the user reads English.
  clearLineStatusMemory();
  restoreFetch();
  stubFetch({ [ALERTS]: alertsFeed([], NOW - 40 * 60) });
  const english = await fetchLineStatus(normalizeConfig(), { now: NOW_MS });
  assert.match(english.lines[0].message, /^The Rome GTFS alerts feed has not been updated/);
});

test('an alert with NO_EFFECT leaves its line running', () => {
  const status = read([lineAlert('tram_14', 'Informational only', { effect: 10, severity: 4 })]);
  assert.equal(statuses(status).tram_14, LINE_STATUS.NORMAL);
  assert.equal(status.lines.find((line) => line.id === 'tram_14').message, '');
});

test('the message of a line is bounded, cut at a word', () => {
  const long = Array.from({ length: 4000 }, (_, index) => `word${index}`).join(' ');
  const status = read([lineAlert('tram_14', long)]);
  const message = status.lines.find((line) => line.id === 'tram_14').message;
  assert.ok(message.length <= MAX_MESSAGE, `length ${message.length}`);
  assert.ok(message.length > MAX_MESSAGE - 20);
  assert.ok(message.endsWith('…'));
  assert.match(message.slice(0, -1), /word\d+$/);
  assert.equal(boundMessage('short'), 'short');
  assert.equal(boundMessage('x'.repeat(MAX_MESSAGE)), 'x'.repeat(MAX_MESSAGE));
  assert.equal(boundMessage('x'.repeat(MAX_MESSAGE + 1)).length, MAX_MESSAGE);
});
