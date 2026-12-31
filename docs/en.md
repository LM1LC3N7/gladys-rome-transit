# Rome Transit

The **next bus and tram departures** in real time, the **metro timetable**
and the **status of the tram lines** near your home in Rome (Italy), in
Gladys.

Unofficial integration: it is not affiliated with, nor endorsed by, Roma
Capitale, Roma Servizi per la Mobilità, Atac or the Roma TPL operators. It
carries no logo, and its names use no brand (devices start with **Rome –**).

It was tested against the live open feeds, never in a real home nor with a
real Gladys installation of a user: tell us on the Gladys forum how it
behaves for you.

## Get started in 3 steps

No technical knowledge is needed, and no account: there is **nothing to
create, no key**.

1. **Check the address of your house in Gladys**: _Settings → Houses_. The
   house must have a position on the map. The integration uses it to find the
   stops near you. The position stays in your Gladys.
2. **Install the integration** from the integration catalog, and accept the
   access to the house location. Open its configuration page and press
   **Save**, without filling anything in.
3. Open the **Discover** tab of the integration. The 3 stops closest to your
   home are offered there, with their name and the direction of their routes,
   as well as the **Rome – Tram lines** device. Press **Add** on each one you
   want.

That's it. You now get the **next departures** at each stop and the status of
the tram lines.

The message at the top of the configuration page tells you what to do next.
For example: "Ready: 3 stops and the lines to add. Open the Discover tab…".

Device names start with **Rome –**, so they are easy to find in the device
list of Gladys. You can rename them freely in Gladys.

### Showing the departures on the dashboard

1. Open the dashboard, then press **Edit**.
2. Add a widget and choose **Rome departures**.
3. Choose the stop, then save.

The **Tram line status** widget is added the same way.

Departures tracked in real time are green. Scheduled times carry a **~** and
are grey: "~12 min" means "scheduled in 12 minutes". When something is missing
from the list, the card says it under the departures.

## Where the departures come from

- **Buses and trams**: the real-time predictions of the open GTFS-Realtime
  feed of Roma Mobilità (no key), read once a minute for all your stops at
  once. The feed is rebuilt about every minute: the integration does not read
  it more often than that, and the shortest interval you can set is 60
  seconds.
- **Metro**: the open feed has no real time for the metro (checked in
  December 2026). A stop only the metro serves (the stations, with numbers
  such as `AD12`) shows the **timetable**, from Transitous, every 2 minutes at
  most: the times carry a **~**.
- **Buses and trams not tracked**: the feed announces a vehicle only some time before it
  passes, and leaves stops out of some trips. The timetable of the stop completes it
  (grey, with a **~**). A vehicle shows once: as soon as it is tracked, its prediction
  replaces the scheduled time. A bus late to leave its first stop goes off the list 30
  seconds after its scheduled time, and comes back once it is tracked. A cancelled trip,
  a vehicle gone by early and a vehicle ending its trip at your stop are not shown.
- **At night**: the feed is empty for a while (from about 3:00 to 4:30, seen in December 2026) while the night buses run: the timetable alone shows, with its **~**.
- **The timetable, the directions and the stop descriptions** come from
  Transitous, a free community service. Each of your stops asks it once every
  half hour (48 requests a day); a stop with a route filter at a busy terminal
  asks up to three times more, to find a rare route. The suggested stops and
  those you search are asked about once a day. A restart of the integration asks
  again.
- **If the timetable does not answer**, or does not cover today, the tracked
  vehicles still show, with "(incomplete list)" in the summary. If none is
  coming either, the stop says that the departures are unknown, never a wrong "no
  departure". The timetable is asked again a few minutes later, then ever less often
  while the failure lasts (6 hours apart at most). A stop refused while the others are
  answered is asked again after 5 minutes, then 10, 20 and 30.
- **If the real time is cut or refused**, the timetable takes over for the buses and the
  trams, with its **~** and "(real time unavailable)" in the summary; the widget, the
  scene action and the status line say it too. A late or cancelled bus cannot be told
  apart then. "Departure approaching" does not start for these buses, "Departure
  approaching (choice)" does with "Also scheduled, not tracked". If the timetable is
  missing too, the departures are unknown, never "no departure".
- **If the timetable has come to its end** at a stop (the metro's published on December
  30, 2026 stops on December 31, on January 1 for line C), the stop says that the
  departures are unknown, until a new timetable is published. Two limits: with a route
  filter, a route at its end still reads "no departure" while other routes of the stop
  go on; and a stop whose timetable has a gap of some days, then goes on, reads "no
  departure" during the gap (124 stops from January 1 to 5, 2027).
- **Tram line status**: the open service alerts, read every 5 minutes (they
  are rebuilt every 5 minutes; 300 seconds is the shortest interval).

**Data volume**: the trip updates file holds the whole network and the server does not
compress it: from 150 KB at 5:22 to 780 KB at 6:52 on December 31, 2026. Read once a
minute, it costs about 1 GB a day at most per Gladys. Raise the departures interval to
read less.

When a server answers with an error, is overloaded (HTTP 429, 5xx) or does not
answer, the integration leaves it alone for a minute, then 2, 4… up to 6 hours,
or longer if the server asks for it (`Retry-After`, capped at 6 hours). This
pause survives a restart of the integration. One failed read changes nothing on
the devices; after about 5 minutes without real time, the stops turn to the
timetable, and the devices left without any data show, 999 and an empty
route (stops, after about 7 minutes), `Unknown` (lines, after about 3 minutes and
3 failed reads in a row) and “No data right now” in the summary, and the status line of the
integration says when the next try is, until the next good read. A line that
went down or came back meanwhile starts its scenes at that read. After more than
5 minutes, “Departure approaching” does not announce late the thresholds crossed
meanwhile. The widgets and the scene actions say it too.

**The data may be withdrawn.** Roma Mobilità may move or withdraw its feeds.
A missing file, a web page served in place of a feed, or an empty answer is
never shown as "no departure" nor as a line running normally: it is a failed
read, as above, and so is a feed dated more than 30 minutes ago. A file withdrawn
(HTTP 404, 410) or refused is said as such, and read again after 5 minutes, 10, 30, then
once an hour, until it comes back.

**The network may refuse the integration.** On December 31, 2026 its site sent automatic
requests to an anti-robot check page. The integration does not go there and does not try
to get around it: it counts a refusal, shows the timetable, and tries again about once an
hour (about 120 requests a day in all). Nothing to change on your side.

Roma Mobilità also gives these
data as a travel aid only: they may be incomplete, and may not show the real state of
the service.

## Watching other stops (work, school…)

For a stop far from home:

1. At the bottom of the configuration page, press **Find a stop**. Type a
   street, a square or the stop number, e.g. "Termini" or "Argentina".
2. The answer lists the stops with their number and the direction of their
   routes, e.g. `70042 — Argentina (40 → …)`.
3. Copy the number (`70042`) in **Stops**, save, then add the stop in the
   **Discover** tab.

The number is the one written on the stop sign (3 to 5 digits) or, for a
metro station, its code (`AD12` is Termini on line A; lower case works too).
A large station has many stops: Termini has about twenty bus and tram stops,
each with its own number (`80725` for the trams 5 and 14, `70240`…).

### Going further

The **Stops** field accepts several numbers separated by commas, a route
filter after `@` and a name after `:`.

| Entry                  | Meaning                              |
| ---------------------- | ------------------------------------ |
| `70042`                | every route calling at stop 70042    |
| `70042@40`             | route 40 only                        |
| `70042@40\|64`         | routes 40 and 64                     |
| `70042@40:Bus to work` | route 40, displayed as "Bus to work" |
| `80725@14`             | tram 14 at Termini                   |
| `AD12`                 | the metro timetable at Termini (MA)  |

Routes are named by their short name, as signed: `40`, `64`, `H`, `C3`,
`nMB` (night bus). **Zeros count**: `05` and `5` are two different lines
(the bus 05 and the tram 5), so `@5` keeps the tram only. The metro lines
are `MEA`, `MEB`, `MEB1` and `MEC`.

## What each device holds

**Stop:**

- **Next departure**, **Departure 2**…: the minutes to wait. 999 means no
  departure is coming, neither tracked nor scheduled, or no data right now (the summary
  says which).
- **Next departure route**…: the route ("40", "14").
- **Next departures**: a summary, e.g. `40 3 min · 64 ~25 min` ("~": scheduled, not
  tracked).

**Tram lines:** for each tram line (2, 3, 5, 8, 14, 19), a **status**
(`Normal`, `Disrupted`, `Notice` or `Unknown`) and the **message** of the
alert, as Roma Mobilità writes it: **in Italian** (the feed has no other
language). A line covers its variants and its replacement buses, as the
alerts name them: tram 19 is also `19L`, `19NAV` and `19BUS`, tram 3 `3L`
and `3NAV`, tram 14 `14L` and `14NAV`, tram 8 `8BUS`, tram 2 `2BUS`.

No service, reduced service, major delays or a severe alert are a
disruption; any other announcement (a detour, the usual case in Rome, works,
a modified service) is a notice. Alerts about a single stop do not change the
status of a line, and an alert about a bus whose number looks like a tram
(`03`, `014`) does not touch the tram. `Unknown`: the alerts feed is more than
20 minutes old (it is rebuilt every 5 minutes), dated in the future, or has
not been read for a while; the message of each line then says why, and after
three such reads in a row the integration status says it too.

The metro has no line here: in December 2026 the open alerts named buses and
trams only, and a line no alert can name would always read `Normal`. No metro
line does not mean that the metro runs normally.

## Scenes

**Triggers:**

- **Departure approaching**: a bus or tram **tracked live** gets under 1, 2, 3, 5, 10 or
  15 minutes. Example: "when the 64 is 5 minutes away, turn the hall light on".
  The scenes you already have keep working, without any change.
- **Departure approaching (choice)**: the same, with one more choice, **Departures
  that count**. "Tracked live only", the initial setting, is the trigger above.
  "Also scheduled, not tracked" counts the times marked **~** too: the scene may
  then start for a bus that comes much later, or that has gone by early.
- **Metro**: its stations only have a timetable. **Departure approaching** starts there at
  the scheduled time, as before; the other trigger needs "Also scheduled, not tracked".
- For both:
  - A vehicle starts the scene once per passage for a given number of minutes, even
    when its time swings, or when it is first scheduled, then tracked (restarting the
    integration forgets it). If Gladys refuses the event, it is sent once more, at
    the next read, if it still holds.
  - A vehicle already under that number of minutes when it comes on the list does not
    start the scene, nor does one that has already left.
  - When the feed stops tracking a bus on its approach, its scheduled time counts
    again for "Also scheduled, not tracked", if the bus was within 2 minutes of it.
  - **Route**: write it exactly as the board shows it, zeros and capitals included
    (`64`, `05`, `nMB`). "NMB" never starts the scene.
  - The scene gets the stop, the route, the minutes, **Tracked live** (yes/no) and
    **Tracked or scheduled** (in words).
- **Line status changed**: a line is disrupted, gets back to normal, or
  receives a notice. Example: "if tram 8 has a notice, send me a message".

**Actions:**

- **Read the next departures**: e.g. a message every morning "Your 64 comes
  in {{minutes}} minutes ({{timing}})". It gives the first departure even when it is
  only scheduled: **Tracked live** and **Tracked or scheduled** say so, **Following
  one tracked live** says it for the one after. The action fails, rather than answer
  "0 departure", when the list may miss the route asked for.
- **Read a line status**: returns the status, the alert message and `normal`
  (true or false).

## Troubleshooting

| Message or symptom                                                                    | What to do                                                                                                                                                                            |
| ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| "set the address of your house"                                                       | _Settings → Houses_: place the house on the map, then save the configuration of the integration again.                                                                                |
| "Gladys did not share the location of your house"                                     | Reinstall the integration and accept the location access, or type stop numbers.                                                                                                       |
| Nothing in the Discover tab                                                           | Read the message of the configuration page: it says what is missing.                                                                                                                  |
| "Stop … is not in the Rome GTFS stop list"                                            | Check the number on the sign. A brand new stop comes with the next version of the integration.                                                                                        |
| "Rome GTFS did not answer well lately: next try in …"                                 | Nothing to do: the integration tries again by itself at that time; the devices show 999 / `Unknown`.                                                                                  |
| "(incomplete list)", "The timetable service (Transitous) is not answering"            | Nothing to do: the tracked vehicles still show. The timetable is asked again, ever less often while the failure lasts (6 hours apart at most).                                        |
| "…has not been updated for … min"                                                     | The feed has stopped: nothing to do, the devices come back with it.                                                                                                                   |
| "The transit network refuses access to its real-time data", "(real time unavailable)" | Nothing to do: the stops show the timetable (**~**), the tram lines read `Unknown`, and the integration tries again about once an hour.                                               |
| "The Rome GTFS open data feed is gone"                                                | The feed was moved or withdrawn: see the Roma Mobilità open data page, and watch the updates of this integration.                                                                     |
| A stop stays at 999                                                                   | No departure in the next 16 hours, or a route filter matching no route of the stop (mind the zeros: `05` ≠ `5`).                                                                      |
| The "Departure approaching" scene does not start                                      | The bus was not tracked live (**~**): use "Departure approaching (choice)" and choose "Also scheduled, not tracked". Or the **Route** is not written as on the board (`05`, not `5`). |
| A metro station shows "~" times                                                       | Normal: the open feed has no real time for the metro, the timetable is shown.                                                                                                         |

## Privacy, data and licences

- The house location is only used to look the nearby stops up, in the stop
  list shipped with the integration: it is sent nowhere.
- Data: Roma Capitale – Roma Servizi per la Mobilità — the static GTFS (the
  stop list, updated with every version), the GTFS-Realtime trip updates and
  service alerts, published on
  [dati.comune.roma.it](https://dati.comune.roma.it/catalog/dataset/c_h501-d-9000)
  and on the [Roma Mobilità open data page](https://romamobilita.it/sistemi-e-tecnologie/open-data/)
  under the Creative Commons Attribution-ShareAlike 4.0 licence
  ([CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)). Changes:
  the stop list keeps the stop numbers, names (in mixed case) and positions,
  and marks the stops only the metro serves; the alert texts are folded on one
  line. The stop list shipped with the integration is shared under the same
  licence, CC BY-SA 4.0. The data comes "as is", without any guarantee.
- Atac, Roma Mobilità and their logos are or may be trademarks of their
  owners; this integration is unofficial, not affiliated with nor endorsed by
  them, and uses no logo.
- Timetable, directions and stop descriptions:
  [Transitous](https://transitous.org/sources/), a free community service,
  from the same data.
- Integration code: Apache 2.0 licence.
