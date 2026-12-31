// -----------------------------------------------------------------------------
// The stop table (gtfs/) and the script that generates it.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { deflateRawSync } from 'node:zlib';
import {
  fold,
  normalizeRoute,
  routeLabel,
  searchStops,
  stopByCode,
  stopsNear,
} from '../src/api/stops.js';
import {
  buildRoutes,
  buildStops,
  lines,
  parseCsv,
  routeLabel as gtfsRouteLabel,
  stopsServedOnlyBy,
  zipEntries,
  buildNoDeparture,
  keepScheduleOnly,
  stopsWithDepartures,
  buildQuiet,
} from '../scripts/update-stops.mjs';
import { NETWORK, tidyName } from '../src/network.js';

test('a stop code gives its name, its position and its GTFS stop_ids', () => {
  // In Rome the code of the sign is the stop_id of the feeds.
  const stop = stopByCode('70042');
  assert.equal(stop.name, 'Argentina');
  assert.deepEqual(stop.ids, ['70042']);
  assert.deepEqual(stop.query, ['70042']);
  assert.equal(stop.scheduleOnly, false);
  assert.equal(stopByCode('80725').name, 'Termini (MA-MB-FS)');
  assert.deepEqual(stopByCode('80725').ids, ['80725']);
  assert.equal(stopByCode(' 80725 '), stopByCode('80725'));
  // No padding: "5000" is not "05000".
  assert.equal(stopByCode('05000').name, 'Termini (MA-MB-FS)');
  assert.equal(stopByCode('5000'), null);
  assert.equal(stopByCode('99999'), null);
  // A metro station: letters in its code, and no prediction in the real
  // time: its departures are the timetable.
  assert.equal(stopByCode('AD12').name, 'Termini');
  assert.equal(stopByCode('AD12').scheduleOnly, true);
  assert.deepEqual(NETWORK.gtfs.scheduleOnlyRoutes, ['MEA', 'MEB', 'MEB1', 'MEC']);
});

test('every agency of the archive is kept: Atac and the Roma TPL companies', () => {
  const routes = JSON.parse(readFileSync(new URL('../gtfs/routes.json', import.meta.url), 'utf8'));
  assert.equal(NETWORK.gtfs.ownAgency, null);
  assert.equal(routes.routes['40'], '40');
  assert.equal(routes.routes.MEB1, 'MEB1');
  assert.ok(Object.keys(routes.routes).length > 400);
  assert.equal(routes.terms, 'https://creativecommons.org/licenses/by-sa/4.0/');
});

test('stop_times.txt is read line by line from a stream, chunks cut anywhere', async () => {
  const text = 'trip_id,stop_id\r\nm1,AD1\nm1,AD2\nb1,AD2\nb1,70042\n';
  const chunks = [];
  for (let i = 0; i < text.length; i += 3) chunks.push(Buffer.from(text.slice(i, i + 3)));
  const only = await stopsServedOnlyBy('route_id,trip_id\nMEA,m1\n40,b1\n', chunks, ['MEA']);
  assert.deepEqual([...only], ['AD1']);
  const seen = [];
  for await (const line of lines(['a\r\nb', 'c\n', 'd'])) seen.push(line);
  assert.deepEqual(seen, ['a', 'bc', 'd']);
});

test('route ids become the labels riders use, zeros kept', () => {
  assert.equal(routeLabel('40'), '40');
  assert.equal(routeLabel('MEB1'), 'MEB1');
  assert.equal(routeLabel('nope'), null);
  // "05" and "5" are two lines in Rome: a filter keeps the zeros.
  assert.equal(routeLabel('05'), '05');
  assert.equal(routeLabel('5'), '5');
  assert.equal(normalizeRoute(' 040 '), '040');
  assert.equal(normalizeRoute('0'), '0');
  assert.equal(normalizeRoute('nmb'), 'NMB');
  assert.equal(
    gtfsRouteLabel({ route_id: '089', route_short_name: '089', route_long_name: '' }),
    '089',
  );
  assert.equal(gtfsRouteLabel({ route_id: 'X', route_short_name: '', route_long_name: 'Y' }), 'Y');
});

test('a route id of the feed is looked up in the table only', () => {
  assert.equal(routeLabel('constructor'), null);
  assert.equal(routeLabel('toString'), null);
});

test('what a sister network says of its routes', (t) => {
  const own = { routeLabel: NETWORK.routeLabel, keepRouteZeros: NETWORK.keepRouteZeros };
  t.after(() => Object.assign(NETWORK, own));
  // Hamilton, Guelph: the table of the day first, then the one shipped.
  NETWORK.routeLabel = (id) => (id === '5829' ? '10' : null);
  assert.deepEqual(['5829', '40', 'nope'].map(routeLabel), ['10', '40', null]);
  // Rome: "05" and "5" are two lines.
  NETWORK.keepRouteZeros = true;
  assert.equal(normalizeRoute(' 05b '), '05B');
});

test('the stops near a point come closest first, within the radius', () => {
  // The Flaminio tram stop.
  const near = stopsNear({ lat: 41.912152, lon: 12.47568 }, 150);
  assert.ok(near.length > 1);
  assert.ok(near.every((stop) => stop.distance <= 150));
  assert.deepEqual(
    near.map((stop) => stop.distance),
    [...near.map((stop) => stop.distance)].sort((a, b) => a - b),
  );
  assert.equal(near[0].code, '81153');
});

test('the search matches every word of the query, or the code itself', () => {
  // Many stops share the name of the station, not a code.
  const codes = searchStops('termini ma mb fs', { limit: 30 }).map((stop) => stop.code);
  assert.ok(codes.includes('80725') && codes.includes('05000'), codes.join());
  assert.equal(searchStops('70042')[0].code, '70042');
  assert.equal(searchStops('ad12')[0].code, 'AD12');
  assert.deepEqual(searchStops('   '), []);
  assert.equal(fold('Côte-des-Neiges'), 'cote des neiges');
});

test('the feed names, in capitals, read in mixed case; acronyms and small words stay', () => {
  assert.equal(tidyName('TERMINI (MA-MB-FS)'), 'Termini (MA-MB-FS)');
  assert.equal(tidyName('RE DI ROMA'), 'Re di Roma');
  assert.equal(tidyName('DI VITTORIO/PORTUENSE'), 'Di Vittorio/Portuense');
  assert.equal(tidyName('VIA DEL CORSO/DI PIETRA'), 'Via del Corso/Di Pietra');
  assert.equal(tidyName('STAZ.NE CIAMPINO/PAZZANO'), 'Staz.ne Ciampino/Pazzano');
  assert.equal(tidyName("POERIO/DALL'ONGARO"), "Poerio/Dall'Ongaro");
  assert.equal(tidyName('PAOLO VI/GREGORIO XIV'), 'Paolo VI/Gregorio XIV');
  assert.equal(tidyName('S. PAOLO (MB)'), 'S. Paolo (MB)');
  // A name already in mixed case is the operator's choice (the metro's are).
  assert.equal(tidyName('Baldo Degli Ubaldi'), 'Baldo Degli Ubaldi');
  assert.equal(stopByCode('30945').name, 'Pza Venezia');
});

test('stops out of service are left out of the table; double spaces are one', () => {
  const keep = (name) => NETWORK.gtfs.keepStop({ stop_name: name });
  assert.equal(keep('CASSIA/PARETO/NON ATTIVA'), false);
  assert.equal(keep('OTTAVIANO (MA) - TEMPORANEAMENTE SOPPRESSA'), false);
  assert.equal(keep('GIUSTINIANA/VALLE MURICANA - TEMPORANEAMENTE SOPPR'), false);
  assert.equal(keep('VIGNE/CHIUSDINO'), true);
  assert.equal(keep('ATTIVA'), true);
  // The shipped table, as update-stops writes it now.
  const names = JSON.parse(
    readFileSync(new URL('../gtfs/stops.json', import.meta.url), 'utf8'),
  ).stops.map((stop) => stop[1]);
  assert.ok(names.length > 8000);
  assert.deepEqual(
    names.filter((name) => /non attiva|temporaneamente soppr|\s{2}/i.test(name)),
    [],
  );
  // Out of service on 2026-12-20, back since.
  assert.equal(stopByCode('70213').name, 'Cassia/Pareto');
  assert.equal(tidyName("UNIVERSITA'  LA SAPIENZA"), "Universita' La Sapienza");
  assert.equal(tidyName('Acqua  Acetosa'), 'Acqua Acetosa');
});

test('the CSV parser handles quotes, commas in fields and a byte order mark', () => {
  const rows = parseCsv('﻿stop_id,stop_name\r\n1,"Main St, ""North"""\n2,Plain\n');
  assert.deepEqual(rows, [
    { stop_id: '1', stop_name: 'Main St, "North"' },
    { stop_id: '2', stop_name: 'Plain' },
  ]);
});

test('the stop table groups the platforms of a station under its code', () => {
  const rows = parseCsv(
    [
      'stop_id,stop_code,stop_name,stop_lat,stop_lon,location_type,parent_station',
      'S,3009,RIDEAU,45.4262,-75.6917,1,',
      'A,3009,RIDEAU A,45.4261,-75.6916,0,S',
      'B,3009,RIDEAU B,45.4263,-75.6918,0,S',
      'E,,RIDEAU ENTRANCE,45.4263,-75.6918,2,S',
      'X,0513,WOODROFFE / STRANDHERD,45.27,-75.75,0,',
      'Y,0513,STRANDHERD / WOODROFFE,45.27,-75.75,0,',
      'Z,,NO CODE,45,-75,0,',
    ].join('\n'),
  );
  const { stops, shared } = buildStops(rows, (row) => row.stop_name);
  assert.deepEqual(stops, [
    // No common parent: two places, two stops.
    ['0513-X', 'WOODROFFE / STRANDHERD', 45.27, -75.75, ['X'], ['X']],
    ['0513-Y', 'STRANDHERD / WOODROFFE', 45.27, -75.75, ['Y'], ['Y']],
    ['3009', 'RIDEAU', 45.4262, -75.6917, ['S', 'A', 'B'], ['S']],
  ]);
  assert.deepEqual(shared, { '0513': ['0513-X', '0513-Y'] });
  // Rome keeps the zeros of its short names ("099" is not the 99).
  assert.equal(gtfsRouteLabel({ route_id: '1', route_short_name: '099' }), '099');
  // A network versioning its route_ids (ETS): the short name maps too.
  assert.deepEqual(
    buildRoutes([
      { route_id: '201-20786', route_short_name: '201' },
      { route_id: '201-20801', route_short_name: '201' },
      { route_id: '7', route_short_name: '7' },
    ]),
    { 7: '7', 201: '201', '201-20786': '201', '201-20801': '201' },
  );
  assert.equal(
    gtfsRouteLabel({ route_id: '2', route_short_name: '', route_long_name: 'Expo Line' }),
    'Expo Line',
  );
});

test('a route out of the GTFS for a while keeps its label, the others take the new one', () => {
  // The trams 5, 14 and 19 were not in the GTFS of 2026-12-30 (works).
  const known = { 14: '14', '05': '05', 7: 'old' };
  assert.deepEqual(buildRoutes([{ route_id: '7', route_short_name: '7' }], known), {
    14: '14',
    '05': '05',
    7: '7',
  });
});

test('a new GTFS changes no key of the table and drops no stop', () => {
  const header = 'stop_id,stop_code,stop_name,stop_lat,stop_lon,parent_station';
  const first = buildStops(
    parseCsv(
      [
        header,
        '7,100,Alone,45.1,-75.1,',
        '8,200,East,45.2,-75.2,',
        '9,200,West,45.3,-75.3,',
        '10,300,Closed,45.4,-75.4,',
      ].join('\n'),
    ),
    (row) => row.stop_name,
  );
  const rows = parseCsv(
    [
      header,
      // A new code; a new name.
      '7,71000,Alone renamed,45.1,-75.1,',
      // Two descriptions of one stop, the new one first.
      '8_merged_22,72000,East new,45.2,-75.2,',
      '8_merged_11,200,East,45.2,-75.2,',
      // New stops: two with a code of the table, one with its own.
      '11,100,Other,45.5,-75.5,',
      '12,200,Third,45.6,-75.6,',
      '13,73000,New,45.7,-75.7,',
    ].join('\n'),
  );
  const second = buildStops(rows, (row) => row.stop_name, new Set(), first);
  assert.deepEqual(second.stops, [
    ['100', 'Alone renamed', 45.1, -75.1, ['7'], ['7']],
    ['100-11', 'Other', 45.5, -75.5, ['11'], ['11']],
    ['200-8', 'East', 45.2, -75.2, ['8', '8_merged_22', '8_merged_11'], ['8_merged_11']],
    // Not in the GTFS any more: as they were.
    ['200-9', 'West', 45.3, -75.3, ['9'], ['9']],
    ['200-12', 'Third', 45.6, -75.6, ['12'], ['12']],
    ['300', 'Closed', 45.4, -75.4, ['10'], ['10']],
    ['73000', 'New', 45.7, -75.7, ['13'], ['13']],
  ]);
  assert.deepEqual(second.shared, { 100: ['100-11'], 200: ['200-8', '200-9', '200-12'] });
  // The table it starts from is left alone.
  assert.deepEqual(first.shared, { 200: ['200-8', '200-9'] });
  // Run again, nothing moves; with other merged ids, the former ones go.
  const again = (next) => buildStops(next, (row) => row.stop_name, new Set(), second).stops;
  assert.deepEqual(again(rows), second.stops);
  const later = again(parseCsv(`${header}\n8_merged_33,72000,East,45.2,-75.2,`));
  assert.deepEqual(later[2], ['200-8', 'East', 45.2, -75.2, ['8', '8_merged_33'], ['8_merged_33']]);
});

test('a platform added to a station of the table joins it, whatever its code', () => {
  const station = [
    'stop_id,stop_code,stop_name,stop_lat,stop_lon,location_type,parent_station',
    'S,10001,Terminal,44.1,-63.1,1,',
    'A,7601,Bay 1,44.11,-63.1,0,S',
    'B,,Bay 2,44.12,-63.1,0,S',
    'T,10002,Other terminal,44.5,-63.5,1,',
    'C,7701,Other bay,44.51,-63.5,0,T',
    // Two platforms of a parent that has no code.
    'P,4000,Platform 1,45.1,-75.1,0,U',
    'Q,4000,Platform 2,45.1,-75.1,0,U',
  ];
  const build = (lines, known) =>
    buildStops(parseCsv(lines.join('\n')), (row) => row.stop_name, new Set(), known);
  const of = (table) => Object.fromEntries(table.stops.map(([key, , , , ...ids]) => [key, ids]));
  const first = build(station);
  assert.deepEqual(of(first), {
    4000: [['P', 'Q'], ['U']],
    7601: [['A'], ['A']],
    7701: [['C'], ['C']],
    10001: [['S', 'A', 'B'], ['S']],
    10002: [['T', 'C'], ['T']],
  });
  assert.deepEqual(build(station, first), first);

  const second = build(
    [
      ...station,
      // Without a code, with the code of its station, with its own.
      'D,,Bay 3,44.13,-63.1,0,S',
      'E,10001,Bay 4,44.14,-63.1,0,S',
      'F,7605,Bay 5,44.15,-63.1,0,S',
      // The code of the platforms next to it.
      'R,4000,Platform 3,45.1,-75.1,0,U',
      // An entrance is no platform; the code alone does not make a stop a platform.
      'G,,Entrance,44.16,-63.1,2,S',
      'H,10001,Far away,46,-60,0,',
    ],
    first,
  );
  assert.deepEqual(of(second), {
    4000: [['P', 'Q', 'R'], ['U']],
    7601: [['A'], ['A']],
    7605: [['F'], ['F']],
    7701: [['C'], ['C']],
    10001: [['S', 'A', 'B', 'D', 'E', 'F'], ['S']],
    '10001-H': [['H'], ['H']],
    10002: [['T', 'C'], ['T']],
  });
  assert.deepEqual(second.shared, { 10001: ['10001-H'] });
  assert.equal(second.stops.find(([key]) => key === '10001')[1], 'Terminal');

  // A bay given a code later is a stop too; one moved to the other station leaves the
  // first; one closed stays, the feed may still name it.
  const third = of(
    build(
      station
        .filter((line) => !line.startsWith('C,'))
        .map((line) => line.replace('B,,Bay 2', 'B,7602,Bay 2').replace('0,S', '0,T')),
      first,
    ),
  );
  assert.deepEqual(third, {
    4000: [['P', 'Q'], ['U']],
    7601: [['A'], ['A']],
    7602: [['B'], ['B']],
    7701: [['C'], ['C']],
    10001: [['S'], ['S']],
    10002: [['C', 'T', 'A', 'B'], ['T']],
  });
});

test('the ZIP reader finds a deflated file in an archive', () => {
  const name = Buffer.from('stops.txt');
  const content = Buffer.from('stop_id\n1\n');
  const data = deflateRawSync(content);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(8, 8);
  local.writeUInt32LE(data.length, 18);
  local.writeUInt32LE(content.length, 22);
  local.writeUInt16LE(name.length, 26);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(8, 10);
  central.writeUInt32LE(data.length, 20);
  central.writeUInt32LE(content.length, 24);
  central.writeUInt16LE(name.length, 28);
  central.writeUInt32LE(0, 42);
  const centralOffset = local.length + name.length + data.length;
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(central.length + name.length, 12);
  end.writeUInt32LE(centralOffset, 16);
  const zip = Buffer.concat([local, name, data, central, name, end]);
  const entries = zipEntries(zip);
  assert.equal(entries.get('stops.txt')().toString(), 'stop_id\n1\n');
  assert.throws(() => zipEntries(Buffer.alloc(40)), /Not a ZIP/);
});

test('the CC BY-SA 4.0 licence and its attribution travel with the data and every text', () => {
  const url = NETWORK.gtfs.termsUrl;
  assert.equal(url, 'https://creativecommons.org/licenses/by-sa/4.0/');
  const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
  for (const path of ['README.md', 'docs/en.md', 'docs/fr.md', 'THIRD_PARTY_NOTICES.md']) {
    const text = read(path);
    assert.ok(text.includes(url), `${path} lacks the licence URL`);
    assert.ok(text.includes('Roma Capitale'), `${path} lacks the source`);
    assert.ok(text.includes('CC BY-SA 4.0'), `${path} lacks the licence name`);
  }
  for (const path of ['gtfs/stops.json', 'gtfs/routes.json', 'gtfs/quiet.json']) {
    assert.equal(JSON.parse(read(path)).terms, url, `${path} lacks the terms field`);
  }
  assert.ok(read('scripts/update-stops.mjs').includes('NETWORK.gtfs.termsUrl'));
});

test('the stops nothing leaves from, a stop that had departures never among them', async () => {
  const stopTimes = [
    '\uFEFFtrip_id,stop_id,pickup_type',
    'A,first,0',
    'A,alight,1',
    'A,middle,',
    'A,end,0',
    // The next trip starts where the one before ends.
    'B,middle,0',
    'B,other end,',
    '',
  ].join('\r\n');
  const { departed, served } = await stopsWithDepartures(stopTimes);
  assert.deepEqual([...departed].sort(), ['first', 'middle']);
  assert.deepEqual([...served].sort(), ['alight', 'end', 'first', 'middle', 'other end']);

  const entry = (key, ids = [key], flag) => [key, '', 0, 0, ids, ids, ...(flag ? [1] : [])];
  const stops = [entry('S', ['none', 'middle']), entry('first'), entry('end'), entry('closed')];
  assert.deepEqual(buildNoDeparture(stops, departed), ['end', 'closed']);
  // A table that did not say it yet.
  assert.deepEqual(buildNoDeparture(stops, departed, { stops }), ['end', 'closed']);
  // "closed" had some in the GTFS before; "end" is still one; "new" comes in.
  const known = { stops: [entry('closed'), entry('end')], noDeparture: ['end'] };
  assert.deepEqual(buildNoDeparture([...stops, entry('new')], departed, known), ['end', 'new']);

  // A metro line missing from a GTFS stays on its timetable; one the buses now serve not.
  const table = { stops: [entry('metro', ['metro'], 1), entry('first', ['first'], 1), entry('x')] };
  assert.deepEqual([...keepScheduleOnly(new Set(['new']), served, table)], ['new', 'metro']);
  assert.deepEqual([...keepScheduleOnly(new Set(['new']), served)], ['new']);
});

test('the table says where nothing leaves: seven metro platforms, and some bus stops', () => {
  const table = JSON.parse(readFileSync(new URL('../gtfs/stops.json', import.meta.url), 'utf8'));
  const metro = table.stops.filter((stop) => stop[6] === 1).map(([key]) => key);
  const still = metro.filter((key) => !stopByCode(key).departs);
  assert.deepEqual(still, ['AD27', 'AP27', 'BD22', 'BP22', 'BP26', 'CD01', 'CP24']);
  assert.ok(table.noDeparture.length < 100);
  for (const key of table.noDeparture) assert.ok(stopByCode(key), key);
  assert.equal(stopByCode(NETWORK.timetableLandmark).departs, true);
});

test('the periods without any service, out of the calendar of the GTFS', async () => {
  const week = (days) =>
    Object.fromEntries(
      ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'].map(
        (day, index) => [day, days[index]],
      ),
    );
  const service = (service_id, days, start_date, end_date) => ({
    service_id,
    ...week(days),
    start_date,
    end_date,
  });
  const change = (date, service_id, exception_type) => ({ date, service_id, exception_type });
  const calendar = [
    service('week', '1111100', '20261221', '20270115'),
    service('weekend', '0000011', '20261221', '20270115'),
    // On the calendar, without any trip: no bus.
    service('empty', '1111111', '20261201', '20270131'),
  ];
  const trips = 'route_id,service_id,trip_id\n1,week,A\n1,weekend,B\n1,eve,C\n';
  const stopTimes = [
    '\uFEFFtrip_id,arrival_time,departure_time,stop_id',
    'A,06:10:00,06:11:00,1',
    'A,,,2',
    'A,25:20:00,25:20:00,3',
    'B, 7:00:00,07:00:30,1',
    'B,23:00:00,23:00:00,3',
    'C,05:00:00,05:00:00,1',
    'C,27:26:00,27:25:00,3',
    'UNKNOWN,01:00:00,47:00:00,3',
    '',
  ].join('\r\n');
  const build = (exceptions, more = {}) =>
    buildQuiet({ calendar, exceptions, trips, stopTimes, timeZone: 'America/Toronto', ...more });
  const quiet = await build([
    change('20261225', 'week', '2'),
    // The evening before runs late: until 03:26 on January 1.
    change('20261231', 'week', '2'),
    change('20261231', 'eve', '1'),
    change('20270101', 'week', '2'),
    // Two days in a row, and the day before them runs late too.
    change('20270108', 'eve', '1'),
    change('20270109', 'weekend', '2'),
    change('20270110', 'weekend', '2'),
  ]);
  assert.deepEqual(quiet, {
    // What comes after January 15 is not said: no day of it is quiet.
    until: '20270131',
    periods: [
      { days: ['20261225'], from: '2026-12-25T06:20:00.000Z', to: '2026-12-26T12:00:00.000Z' },
      { days: ['20270101'], from: '2027-01-01T08:26:00.000Z', to: '2027-01-02T12:00:00.000Z' },
      {
        days: ['20270109', '20270110'],
        from: '2027-01-09T08:26:00.000Z',
        to: '2027-01-11T11:10:00.000Z',
      },
    ],
  });
  // A GTFS of calendar_dates.txt only, across the night the clocks go forward (March 14).
  const dates = ['20270313', '20270315'].map((date) => change(date, 'week', '1'));
  assert.deepEqual(await build(dates, { calendar: [] }), {
    until: '20270315',
    periods: [
      { days: ['20270314'], from: '2027-03-14T06:20:00.000Z', to: '2027-03-15T10:10:00.000Z' },
    ],
  });
  // The times of March 14 count from 12 hours before its noon, 23:00 the day before.
  const spring = await build(
    ['20270313', '20270314', '20270316'].map((date) => change(date, 'week', '1')),
    { calendar: [], stopTimes: 'trip_id,arrival_time,departure_time\nA,01:00:00,02:00:00' },
  );
  assert.equal(spring.periods[0].from, '2027-03-14T06:00:00.000Z');
  // Two timetables, a day apart.
  const apart = [
    service('week', '1111111', '20270101', '20270103'),
    service('weekend', '1111111', '20270105', '20270107'),
  ];
  assert.deepEqual((await build([], { calendar: apart })).periods, [
    { days: ['20270104'], from: '2027-01-04T06:20:00.000Z', to: '2027-01-05T12:00:00.000Z' },
  ]);
  assert.deepEqual(
    await build([], { calendar: [service('week', '1111111', '20270101', '20270107')] }),
    {
      until: '20270107',
      periods: [],
    },
  );
  // Read from a stream too, cut anywhere.
  const chunks = [];
  for (let at = 0; at < stopTimes.length; at += 7) chunks.push(stopTimes.slice(at, at + 7));
  assert.deepEqual(await build(dates, { calendar: [], stopTimes: chunks }), {
    until: '20270315',
    periods: [
      { days: ['20270314'], from: '2027-03-14T06:20:00.000Z', to: '2027-03-15T10:10:00.000Z' },
    ],
  });
});
