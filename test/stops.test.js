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
  ownNetwork,
  parseCsv,
  routeLabel as gtfsRouteLabel,
  stopsServedOnlyBy,
  zipEntries,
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

test('the routes and stops of other agencies are dropped, a shared stop kept', async () => {
  const { routeRows, foreignOnly } = await ownNetwork(
    parseCsv('agency_id,agency_name\n5,Own\n10,Foreign\n'),
    parseCsv('route_id,agency_id\n100,5\n1000,10\n'),
    'route_id,trip_id\n100,a\n1000,b\n',
    ['trip_id,stop_id\na,S1\na,', 'S2\nb,S2\r\nb,S3'],
    (agency) => agency.agency_name === 'Own',
  );
  assert.deepEqual(
    routeRows.map((route) => route.route_id),
    ['100'],
  );
  assert.deepEqual([...foreignOnly], ['S3']);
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
  assert.equal(stopByCode('70213'), null);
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
  const stops = buildStops(rows, (row) => row.stop_name);
  assert.deepEqual(stops, [
    ['0513', 'WOODROFFE / STRANDHERD', 45.27, -75.75, ['X', 'Y'], ['X', 'Y']],
    ['3009', 'RIDEAU', 45.4262, -75.6917, ['S', 'A', 'B'], ['S']],
  ]);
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
  for (const path of ['gtfs/stops.json', 'gtfs/routes.json']) {
    assert.equal(JSON.parse(read(path)).terms, url, `${path} lacks the terms field`);
  }
  assert.ok(read('scripts/update-stops.mjs').includes('NETWORK.gtfs.termsUrl'));
});
