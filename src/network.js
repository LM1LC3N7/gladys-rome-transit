// -----------------------------------------------------------------------------
// The transit network this integration serves: the public transport of Rome
// (buses, trams, metro), as published in open data by Roma Capitale through
// Roma Servizi per la Mobilità under CC BY-SA 4.0.
//
// Everything that names the operator, its feeds or its lines lives here, so
// the rest of the code reads "the network", "the bike share", "the lines" —
// and the sister integrations (Adelaide, MiWay, TransLink, OC Transpo, TTC,
// Calgary Transit, HSR…) differ from this one by this file, their gtfs/ folder
// and their texts, not by their logic.
//
// The brands of the operators (Atac, the Roma TPL companies) and of Roma
// Mobilità are never a name the integration shows (store name, device prefix,
// messages): they are only written in the attribution of the data and in the
// trademark notice of the docs.
// -----------------------------------------------------------------------------

/**
 * The open data files of Roma Mobilità, as its open data page links them
 * (romamobilita.it/sistemi-e-tecnologie/open-data/). The server answers each
 * with a permanent redirect to `/wp-content/uploads/shared/…` (2026-12-20):
 * the published address is kept, the redirect followed.
 */
const FEEDS = 'https://romamobilita.it/sites/default/files';

/** Words of the stop names that stay in capitals once tidied. */
const ACRONYMS = new Set([
  'MA',
  'MB',
  'MC',
  'FS',
  'FL',
  'GRA',
  'EUR',
  'ASL',
  'INPS',
  'RAI',
  'FAO',
  'CNR',
  'ENEL',
  'ISTAT',
  'ATER',
  'ACEA',
  'CTO',
  'IFO',
  'II',
  'III',
  'IV',
  'VI',
  'VII',
  'VIII',
  'IX',
  'XI',
  'XII',
  'XIII',
  'XIV',
  'XV',
  'XX',
  'XXI',
  'XXIII',
  'XXIV',
  'XXV',
]);

/** The small words of Italian names, kept in lower case inside a name ("Re di Roma"). */
const SMALL_WORDS = new Set([
  'di',
  'del',
  'della',
  'dello',
  'delle',
  'dei',
  'degli',
  'dell',
  'da',
  'dal',
  'dalla',
  'e',
]);

/**
 * A name of the feed written in capitals ("RE DI ROMA", "TERMINI (MA-MB-FS)",
 * "STAZ.NE CIAMPINO/PAZZANO"), as riders read it: "Re di Roma", "Termini
 * (MA-MB-FS)", "Staz.ne Ciampino/Pazzano". A name already in mixed case (the
 * metro stations: "Termini", "Battistini") is kept.
 * @param {string} text
 */
export function tidyName(text) {
  // A few names carry a double space ("UNIVERSITA'  LA SAPIENZA"): one.
  const value = String(text ?? '')
    .trim()
    .replace(/\s+/g, ' ');
  if (/\p{Ll}/u.test(value)) return value;
  let first = true;
  return value.replace(/\p{L}+/gu, (word, offset) => {
    const lower = word.toLowerCase();
    const before = value[offset - 1] ?? '';
    const isFirst = first;
    first = false;
    if (ACRONYMS.has(word)) return word;
    // "STAZ.NE": the letters after an abbreviation dot stay small.
    if (before === '.' && /\p{L}/u.test(value[offset - 2] ?? '')) return lower;
    // "DELL'ARTE" → "dell'Arte": the word after the apostrophe is capitalised.
    if (!isFirst && SMALL_WORDS.has(lower) && before !== '/' && before !== '(') return lower;
    return lower.charAt(0).toUpperCase() + lower.slice(1);
  });
}

/**
 * The text of an alert, its line breaks folded (the Rome descriptions are
 * wrapped with CR LF at about 90 characters).
 * @param {unknown} text
 */
export function foldText(text) {
  return String(text ?? '')
    .replace(/\s+/g, ' ')
    .trim();
}

const DAY_SECONDS = 24 * 60 * 60;

/**
 * The TripUpdates with every time on the right day. After midnight, the first stop a
 * trip lists, and now and then others, comes a whole day too late or too early: 181 of
 * some 82,000 calls in 15 reads of the night of 2026-12-30. The feed lists the next hours
 * only, so a time more than 12 hours from its header is that error.
 * @param {{ timestamp?: number, stopTimes: object[], runs: object[] }} feed
 */
export function onTheRightDay(feed) {
  const { timestamp } = feed;
  if (!timestamp) return feed;
  const near = (time) =>
    time ? time - Math.round((time - timestamp) / DAY_SECONDS) * DAY_SECONDS : time;
  const event = (value) => value && { ...value, time: near(value.time) };
  return {
    ...feed,
    stopTimes: feed.stopTimes.map((entry) => ({
      ...entry,
      arrival: event(entry.arrival),
      departure: event(entry.departure),
    })),
    runs: feed.runs.map((run) => ({ ...run, nextScheduled: near(run.nextScheduled) })),
  };
}

export const NETWORK = {
  /**
   * How the messages name the source of the data: the open feed, not an
   * operator's brand ("Rome GTFS did not answer well lately…").
   */
  operator: 'Rome GTFS',
  /** The device names start with it: "Rome – Termini (MA-MB-FS)". */
  stopPrefix: 'Rome – ',
  /**
   * No redirect to another host is followed, for any source (src/api/http.js). The feeds
   * redirect within romamobilita.it; since 2026-12-31 the server sends some automatic
   * requests to the check page of an anti-robot service instead: a refusal, taken as one,
   * never got round.
   */
  sameHostRedirects: true,
  /** The language of the texts when the user did not choose one. */
  defaultLanguage: 'en',
  /** Rome stop codes have 3 to 5 characters, some with letters ("AD12"): no padding. */
  stopCodeDigits: null,
  /**
   * Rome writes distinct routes with and without a leading zero: "05" and
   * "5", "089" and "89" are different lines. A route filter keeps the zeros.
   */
  keepRouteZeros: true,

  /**
   * The static GTFS the stop table (gtfs/stops.json, gtfs/routes.json) is
   * generated from, by `npm run update-stops`, published under CC BY-SA 4.0
   * (dati.comune.roma.it, dataset "Dati del Trasporto Pubblico (GTFS) del
   * Comune di Roma"). The redistributed table stays under the same licence.
   */
  gtfs: {
    url: `${FEEDS}/rome_static_gtfs.zip`,
    // The licence the redistributed stop table stays under; written into gtfs/*.json.
    termsUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
    // The bus and tram stop names are in capitals, the metro ones in mixed case.
    stopName: (row) => tidyName(row.stop_name),
    /**
     * A stop the archive marks out of service in its name ("CASSIA/PARETO/NON
     * ATTIVA", "… - TEMPORANEAMENTE SOPPRESSA", cut to "… SOPPR"): 16 on
     * 2026-12-20, left out of the table so Discovery never proposes them.
     * @param {{ stop_name?: string }} row
     */
    keepStop: (row) => !/\bnon attiva\b|\btemporaneamente soppr/i.test(String(row.stop_name ?? '')),
    // Every agency of the archive (Atac and the Roma TPL companies) is in the
    // real time: none is left out.
    ownAgency: null,
    /**
     * The metro has no prediction in the TripUpdates (none for MEA, MEB,
     * MEB1, MEC on 2026-12-20, while the buses and trams had theirs): a stop
     * only the metro serves shows the timetable (Transitous), never "no
     * departure".
     */
    scheduleOnlyRoutes: ['MEA', 'MEB', 'MEB1', 'MEC'],
    // The short names are what riders read, zeros included ("05", "089", "MEB1").
    routeLabel: (route) => route.route_short_name || null,
  },

  /**
   * The headsigns of Transitous come from the same archive, in capitals
   * ("P.ZA STAZIONE S. PIETRO (FL)"): read as the stop names are.
   * @param {string} headsign
   */
  tidyHeadsign: (headsign) => tidyName(headsign),

  /** Transitous ids are the GTFS ids behind this prefix: `it-Lazio-Rome_05000`. */
  transitousPrefix: 'it-Lazio-Rome_',

  /**
   * The stop whose timetable tells that Transitous covers today, when a quieter one says
   * nothing (src/api/transitous.js): Colombo/Agricoltura, buses day and night, never more
   * than 30 minutes without one in the whole GTFS (2026-11-30 to 2027-02-03).
   */
  timetableLandmark: '70656',

  /**
   * The Rome real time, open: no key, no account. The TripUpdates cover the
   * buses and trams of every agency with the stop_ids, trip_ids and route_ids
   * of the static GTFS, rebuilt about every 60 s; the service alerts are
   * rebuilt every 5 minutes (Last-Modified 04:30:11, 04:35:11 on 2026-12-20).
   */
  realtime: {
    keyless: true,
    keyLabel: null,
    portal: 'https://romamobilita.it/sistemi-e-tecnologie/open-data/',
    tripUpdatesUrl: `${FEEDS}/rome_rtgtfs_trip_updates_feed.pb`,
    alertsUrl: `${FEEDS}/rome_rtgtfs_service_alerts_feed.pb`,
    /**
     * What a trip leaves out (15 reads, night of 2026-12-30 to 31): the stops before the
     * first one it lists are behind the vehicle (59,522 of 59,736), and those after may be
     * missing for a while from a trip that serves them (a few stops, then the terminus).
     * So neither `skipsStops` nor `listsEveryStop` is set: the timetable shows the latter.
     */
    tidyTripUpdates: onTheRightDay,
    /**
     * Without the TripUpdates (refused, down, frozen), the timetable alone gives the
     * departures, all "~", and says so (src/api/board.js).
     */
    timetableBackup: true,
    /** The `delay` of 208 calls of 36,613 is wrong, their time right (same reads). */
    wrongDelays: true,
    /** The TripUpdates are rebuilt about every 60 s: never read faster. */
    rebuildMs: 60_000,
    /** A TripUpdates header older than this says nothing about now (33 s old at most, 2026-12-31). */
    deadFeedSeconds: 30 * 60,
    /** The service alerts are rebuilt every 5 minutes: never read faster. */
    alertsRebuildMs: 5 * 60_000,
    /** An alerts header older than this (four missed rebuilds) says nothing about now. */
    alertsStaleSeconds: 20 * 60,
    /**
     * The request of one feed: nothing to add.
     * @param {string} url
     */
    authorize: (url) => ({ url, headers: {} }),
    /**
     * The Rome alerts are plain text wrapped with line breaks: folded, so a
     * message reads as one line on a dashboard.
     * @param {{ timestamp: number, alerts: object[] }} feed
     */
    tidyAlerts: (feed) => ({
      ...feed,
      alerts: feed.alerts.map((alert) => ({
        ...alert,
        headerText: (alert.headerText ?? []).map((entry) => ({
          ...entry,
          text: foldText(entry?.text),
        })),
        descriptionText: (alert.descriptionText ?? []).map((entry) => ({
          ...entry,
          text: foldText(entry?.text),
        })),
      })),
    }),
  },

  /**
   * The tram lines whose alerts make the "lines" device. `routeIds` are the
   * GTFS route_id values. The metro is not a line here: on 2026-12-20 the
   * alerts feed named buses and trams only, and a line no alert can name
   * would always read "Normal" (TODO.md). The `id` keys are forever: Gladys
   * keys the features, the history and the scenes on them. A line also
   * covers its variants of the route table (`lineRouteVariant`).
   */
  lines: [
    { id: 'tram_2', routeIds: ['2'], name: { en: 'Tram 2', fr: 'Tram 2' } },
    { id: 'tram_3', routeIds: ['3'], name: { en: 'Tram 3', fr: 'Tram 3' } },
    { id: 'tram_5', routeIds: ['5'], name: { en: 'Tram 5', fr: 'Tram 5' } },
    { id: 'tram_8', routeIds: ['8'], name: { en: 'Tram 8', fr: 'Tram 8' } },
    { id: 'tram_14', routeIds: ['14'], name: { en: 'Tram 14', fr: 'Tram 14' } },
    { id: 'tram_19', routeIds: ['19'], name: { en: 'Tram 19', fr: 'Tram 19' } },
  ],
  /**
   * Whether a route_id of the table is a variant of a line's route: the
   * line's number followed by letters only. Rome runs its trams under works
   * as such routes ("3L", "3NAV", "14L", "14NAV", "19L", "19NAV") and their
   * replacement buses as "2BUS", "8BUS", "19BUS" (gtfs/routes.json,
   * 2026-12-20); the alerts name them, not the tram. The variants are read
   * from the table, not listed here: a new "5NAV" counts once the table has
   * it. "20L" (the bus 20) is not tram 2, "03" (a bus) is not tram 3.
   * @param {string} base a route_id of `lines[].routeIds`
   * @param {string} routeId a route_id of the table
   */
  lineRouteVariant: (base, routeId) =>
    routeId.startsWith(base) && /^[A-Z]+$/.test(routeId.slice(base.length)),
  /** "Tram lines" in the device and widget names. */
  linesName: { en: 'Tram lines', fr: 'Lignes de tram' },

  /**
   * The attribution the CC BY-SA 4.0 licence asks for, said in the status
   * line once the devices publish (the docs carry the full notice).
   */
  attribution: {
    en: 'Data: Roma Capitale – Roma Servizi per la Mobilità, CC BY-SA 4.0.',
    fr: 'Données : Roma Capitale – Roma Servizi per la Mobilità, CC BY-SA 4.0.',
  },

  /** No docked bike share in the feeds. */
  bike: null,

  /** The search example of the "Find a stop" answers: a network landmark. */
  examples: { search: 'Termini' },
};
