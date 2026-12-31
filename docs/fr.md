# Transports de Rome

Les **prochains passages des bus et des trams** en temps réel, les **horaires
du métro** et l’**état des lignes de tram** près de chez vous à Rome (Italie),
dans Gladys.

Intégration non officielle : elle n’est ni affiliée à Roma Capitale, Roma
Servizi per la Mobilità, Atac ou aux exploitants Roma TPL, ni approuvée par
eux. Elle ne porte aucun logo, et ses noms n’utilisent aucune marque (les
appareils commencent par **Rome –**).

Elle a été testée sur les vrais flux ouverts, jamais dans une vraie maison ni
avec une vraie installation Gladys d’un utilisateur : dites-nous sur le forum
Gladys comment elle se comporte chez vous.

## Démarrer en 3 étapes

Aucune connaissance technique n’est nécessaire, et aucun compte : il n’y a
**rien à créer, aucune clé**.

1. **Vérifiez l’adresse de votre maison dans Gladys** : _Paramètres →
   Maisons_. La maison doit avoir une position sur la carte. L’intégration
   s’en sert pour trouver les arrêts près de chez vous. La position reste
   dans votre Gladys.
2. **Installez l’intégration** depuis le catalogue des intégrations, et
   acceptez l’accès à la position de la maison. Ouvrez sa page de
   configuration et cliquez sur **Enregistrer**, sans rien remplir.
3. Ouvrez l’onglet **Découverte** de l’intégration. Les 3 arrêts les plus
   proches de chez vous y sont proposés, avec leur nom et la direction de
   leurs lignes, ainsi que l’appareil **Rome – Lignes de tram**. Cliquez sur
   **Ajouter** pour chacun de ceux que vous voulez.

C’est tout. Vous avez maintenant les **prochains passages** à chaque arrêt et
l’état des lignes de tram.

Le message en haut de la page de configuration dit quoi faire ensuite. Par
exemple : « Prêt : 3 arrêts et les lignes à ajouter. Ouvrez l’onglet
Découverte… ».

Les noms des appareils commencent par **Rome –** : ils se retrouvent
facilement dans la liste des appareils de Gladys. Vous pouvez les renommer
librement dans Gladys.

### Afficher les passages sur le tableau de bord

1. Ouvrez le tableau de bord, puis cliquez sur **Modifier**.
2. Ajoutez un widget et choisissez **Passages à Rome**.
3. Choisissez l’arrêt, puis enregistrez.

Le widget **État des lignes de tram** s’ajoute de la même façon.

Les passages suivis en temps réel sont en vert. Les horaires prévus portent
un **~** et sont en gris : « ~12 min » veut dire « prévu dans 12 minutes ».
Quand il manque quelque chose à la liste, la carte le dit sous les passages.

## D’où viennent les passages

- **Bus et trams** : les prévisions en temps réel du flux GTFS-Realtime
  ouvert de Roma Mobilità (sans clé), lu une fois par minute pour tous vos
  arrêts à la fois. Le flux est reconstruit environ chaque minute :
  l’intégration ne le lit pas plus souvent, et l’intervalle le plus court
  possible est de 60 secondes.
- **Métro** : le flux ouvert n’a pas de temps réel pour le métro (vérifié en
  décembre 2026). Un arrêt desservi seulement par le métro (les stations, aux
  numéros comme `AD12`) affiche les **horaires prévus**, d’après Transitous,
  toutes les 2 minutes au plus : les temps portent un **~**.
- **Bus et trams non suivis** : le flux n’annonce un véhicule que quelque temps avant son
  passage, et oublie des arrêts de certains trajets. Les horaires prévus de l’arrêt le
  complètent (en gris, avec un **~**). Un véhicule n’apparaît qu’une fois : dès qu’il est
  suivi, sa prévision remplace l’heure prévue. Un bus en retard au départ de son premier
  arrêt quitte la liste 30 secondes après son heure prévue, et revient quand il est
  suivi. Un trajet annulé, un véhicule passé en avance et un véhicule qui termine son
  trajet à votre arrêt ne sont pas affichés.
- **La nuit** : le flux est vide un moment (d’environ 3 h à 4 h 30, vu en décembre 2026)
  alors que les bus de nuit roulent : seuls les horaires prévus s’affichent, avec leur
  **~**.
- **Les horaires, les directions et les descriptions des arrêts** viennent de
  Transitous, un service communautaire gratuit. Chacun de vos arrêts l’interroge une fois
  par demi-heure (48 requêtes par jour) ; un arrêt avec un filtre de lignes dans une
  grande gare l’interroge jusqu’à trois fois plus, pour trouver une ligne rare. Les
  arrêts proposés et ceux que vous cherchez sont demandés environ une fois par jour. Un
  redémarrage de l’intégration redemande.
- **Si les horaires ne répondent pas**, ou ne couvrent pas ce jour, les véhicules suivis
  s’affichent toujours, avec « (liste incomplète) » dans le résumé. Si aucun n’arrive non
  plus, l’arrêt dit que les passages sont inconnus, jamais un faux « aucun passage ». Les
  horaires sont redemandés quelques minutes plus tard, puis de moins en moins souvent
  tant que la panne dure (toutes les 6 heures au plus long). Un arrêt refusé alors que
  les autres répondent est redemandé après 5 minutes, puis 10, 20 et 30.
- **Si le temps réel est coupé ou refusé**, les horaires prévus prennent le relais pour les
  bus et les trams, avec leur **~** et « (temps réel indisponible) » dans le résumé ; le
  widget, l’action de scène et la ligne d’état le disent aussi. Un bus en retard ou
  annulé ne se voit alors pas. « Passage imminent » ne part pas pour ces bus, « Passage
  imminent (au choix) » part avec « Aussi les passages prévus, non suivis ». Si les
  horaires manquent aussi, les passages sont inconnus, jamais « aucun passage ».
- **Si les horaires sont arrivés à leur fin** à un arrêt (ceux du métro publiés le
  30 décembre 2026 s’arrêtent le 31 décembre, le 1er janvier pour la ligne C), l’arrêt dit
  que les passages sont inconnus, jusqu’à la publication de nouveaux horaires. Deux
  limites : avec un filtre de lignes, une ligne arrivée à sa fin affiche encore « aucun
  passage » tant que d’autres lignes de l’arrêt continuent ; et un arrêt dont les horaires
  ont un trou de quelques jours, puis reprennent, affiche « aucun passage » pendant ce
  trou (124 arrêts du 1er au 5 janvier 2027).
- **État des lignes de tram** : les alertes de service ouvertes, lues toutes
  les 5 minutes (elles sont reconstruites toutes les 5 minutes ; 300 secondes
  est l’intervalle le plus court).

**Volume de données** : le fichier des passages couvre tout le réseau et le serveur ne le
compresse pas : de 150 Ko à 5 h 22 à 780 Ko à 6 h 52 le 31 décembre 2026. Lu une fois par
minute, il coûte au plus environ 1 Go par jour et par Gladys. Augmentez l’intervalle des
passages pour lire moins.

Quand un serveur répond par une erreur, est surchargé (HTTP 429, 5xx) ou ne répond
pas, l’intégration le laisse tranquille une minute, puis 2, 4… jusqu’à 6 heures, ou
plus longtemps s’il le demande (`Retry-After`, plafonné à 6 heures). Cette pause
survit à un redémarrage de l’intégration. Une lecture ratée ne change rien aux
appareils ; après environ 5 minutes sans temps réel, les arrêts passent aux horaires
prévus, et les appareils restés sans aucune donnée affichent, après environ 3
minutes (3 lectures ratées de suite au moins), 999 et une ligne vide (arrêts),
`Inconnu` (lignes) et « Pas de données pour l’instant » dans le résumé, et la ligne
d’état de l’intégration dit quand aura lieu le prochain essai, jusqu’à la prochaine
bonne lecture. Une ligne perturbée ou rétablie entre-temps lance ses scènes à cette
lecture. Au-delà de 5 minutes, le déclencheur de passage n’annonce pas en retard les
seuils franchis entre-temps. Les widgets et les actions de scène le disent aussi.

**Les données peuvent être retirées.** Roma Mobilità peut déplacer ou retirer
ses flux. Un fichier absent, une page web servie à la place d’un flux ou une
réponse vide n’est jamais affiché comme « aucun passage » ni comme une ligne
qui roule normalement : c’est une lecture ratée, comme ci-dessus, et un flux daté de plus
de 30 minutes aussi. Un fichier retiré (HTTP 404, 410) ou refusé est annoncé comme
tel, et relu après 5 minutes, 10, 30, puis une fois par heure, jusqu’à son retour.

**Le réseau peut refuser l’intégration.** Le 31 décembre 2026, son site renvoyait les
requêtes automatiques vers une page de contrôle anti-robot. L’intégration n’y va pas et ne
cherche pas à la contourner : elle compte un refus, affiche les horaires prévus et
réessaie environ une fois par heure (environ 120 requêtes par jour en tout). Rien à
régler chez vous.

Roma Mobilità fournit aussi ces données comme une aide au voyage seulement :
elles peuvent être incomplètes et ne pas montrer l’état réel du service.

## Surveiller d’autres arrêts (travail, école…)

Pour un arrêt loin de chez vous :

1. En bas de la page de configuration, cliquez sur **Chercher un arrêt**.
   Tapez une rue, une place ou le numéro de l’arrêt, par ex. « Termini » ou
   « Argentina ».
2. La réponse liste les arrêts avec leur numéro et la direction de leurs
   lignes, par ex. `70042 — Argentina (40 → …)`.
3. Copiez le numéro (`70042`) dans **Arrêts**, enregistrez, puis ajoutez
   l’arrêt dans l’onglet **Découverte**.

Le numéro est celui inscrit sur le panneau de l’arrêt (3 à 5 caractères) ou,
pour une station de métro, son code (`AD12` est Termini sur la ligne A ; les
minuscules marchent aussi). Une grande gare a beaucoup d’arrêts : Termini en
a une vingtaine de bus et de tram, chacun avec son numéro (`80725` pour les
trams 5 et 14, `70240`…).

### Pour aller plus loin

Le champ **Arrêts** accepte plusieurs numéros séparés par des virgules, un
filtre de lignes après `@` et un nom après `:`.

| Saisie                    | Signification                            |
| ------------------------- | ---------------------------------------- |
| `70042`                   | toutes les lignes qui passent à l’arrêt  |
| `70042@40`                | la ligne 40 seulement                    |
| `70042@40\|64`            | les lignes 40 et 64                      |
| `70042@40:Bus du travail` | la ligne 40, affichée « Bus du travail » |
| `80725@14`                | le tram 14 à Termini                     |
| `AD12`                    | les horaires du métro à Termini (MA)     |

Les lignes portent leur numéro court, comme sur les panneaux : `40`, `64`,
`H`, `C3`, `nMB` (bus de nuit). **Les zéros comptent** : `05` et `5` sont
deux lignes différentes (le bus 05 et le tram 5), donc `@5` ne garde que le
tram. Les lignes de métro sont `MEA`, `MEB`, `MEB1` et `MEC`.

## Ce que contient chaque appareil

**Arrêt :**

- **Prochain passage**, **Passage 2**… : les minutes d’attente. 999 veut dire
  qu’aucun passage n’arrive, ni suivi ni prévu, ou qu’il n’y a pas de données pour
  l’instant (le résumé le précise).
- **Ligne du prochain passage**… : la ligne (« 40 », « 14 »).
- **Prochains passages** : un résumé, par ex. `40 3 min · 64 ~25 min` (« ~ » : prévu, non
  suivi).

**Lignes de tram :** pour chaque ligne de tram (2, 3, 5, 8, 14, 19), un
**état** (`Normal`, `Perturbé`, `Avis` ou `Inconnu`) et le **message** de
l’alerte, tel que Roma Mobilità l’écrit : **en italien** (le flux n’a pas
d’autre langue). Une ligne couvre ses variantes et ses bus de remplacement,
tels que les alertes les nomment : le tram 19 est aussi `19L`, `19NAV` et
`19BUS`, le tram 3 `3L` et `3NAV`, le tram 14 `14L` et `14NAV`, le tram 8
`8BUS`, le tram 2 `2BUS`.

Une interruption, un service réduit, de gros retards ou une alerte grave sont
une perturbation ; toute autre annonce (une déviation, le cas habituel à Rome,
des travaux, un service modifié) est un avis. Les alertes sur un seul arrêt ne
changent pas l’état d’une ligne, et une alerte sur un bus dont le numéro
ressemble à un tram (`03`, `014`) ne touche pas le tram. `Inconnu` : le flux
des alertes a plus de 20 minutes (il est reconstruit toutes les 5 minutes),
est daté dans le futur, ou n’a pas pu être lu depuis un moment ; le message de
chaque ligne dit alors pourquoi, et après trois lectures de ce genre de suite
l’état de l’intégration le dit aussi.

Le métro n’a pas de ligne ici : en décembre 2026, les alertes ouvertes ne
nommaient que des bus et des trams, et une ligne qu’aucune alerte ne peut
nommer serait toujours `Normal`. L’absence de ligne de métro ne veut pas dire
que le métro roule normalement.

## Scènes

**Déclencheurs :**

- **Passage imminent** : un bus ou un tram **suivi en direct** descend sous 1, 2, 3, 5, 10
  ou 15 minutes. Exemple : « quand le 64 est à 5 minutes, allumer la lumière de
  l’entrée ». Vos scènes existantes continuent de fonctionner, sans rien changer.
- **Passage imminent (au choix)** : le même, avec un choix de plus, **Passages
  pris en compte**. « Suivis en direct seulement », le réglage de départ, est le
  déclencheur ci-dessus. « Aussi les passages prévus, non suivis » compte aussi les
  heures marquées **~** : la scène peut alors partir pour un bus qui passera bien
  plus tard, ou déjà passé en avance.
- **Métro** : ses stations n’ont que des horaires. **Passage imminent** y part à l’heure
  prévue, comme avant ; l’autre déclencheur demande « Aussi les passages prévus, non
  suivis ».
- Pour les deux :
  - À chaque passage, un véhicule ne lance qu’une fois la scène pour un même nombre de
    minutes, même si son heure oscille, ou s’il est d’abord prévu puis suivi (redémarrer
    l’intégration l’oublie). Si Gladys refuse l’événement, il est renvoyé une seule
    fois, à la lecture suivante, s’il est encore vrai.
  - Un véhicule déjà sous ce nombre de minutes quand il arrive dans la liste ne lance
    pas la scène, ni un véhicule déjà parti.
  - Quand le flux cesse de suivre un bus en approche, son heure prévue compte de
    nouveau pour « Aussi les passages prévus, non suivis », si le bus en était à
    2 minutes au plus.
  - **Ligne** : écrivez-la exactement comme sur le tableau, zéros et majuscules compris
    (`64`, `05`, `nMB`). « NMB » ne lance jamais la scène.
  - La scène reçoit l’arrêt, la ligne, les minutes, **Suivi en direct** (oui/non) et
    **Suivi ou prévu** (en toutes lettres).
- **État d’une ligne modifié** : une ligne est perturbée, revient à la
  normale ou reçoit un avis. Exemple : « si le tram 8 a un avis,
  m’envoyer un message ».

**Actions :**

- **Lire les prochains passages** : par ex. un message chaque matin « Votre
  64 passe dans {{minutes}} minutes ({{timing}}) ». Elle donne le premier passage même
  quand il est seulement prévu : **Suivi en direct** et **Suivi ou prévu** le disent,
  **Suivant suivi en direct** le dit pour le suivant. L’action échoue, plutôt que de
  répondre « 0 passage », quand la ligne demandée peut manquer à la liste.
- **Lire l’état d’une ligne** : renvoie l’état, le message de l’alerte et
  `normal` (vrai ou faux).

## Dépannage

| Message ou symptôme                                                                                  | Que faire                                                                                                                                                                                                           |
| ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| « indiquez l’adresse de votre maison »                                                               | _Paramètres → Maisons_ : placez la maison sur la carte, puis enregistrez à nouveau la configuration de l’intégration.                                                                                               |
| « Gladys n’a pas partagé la position de votre maison »                                               | Réinstallez l’intégration et acceptez l’accès à la position, ou tapez des numéros d’arrêt.                                                                                                                          |
| Rien dans l’onglet Découverte                                                                        | Lisez le message de la page de configuration : il dit ce qui manque.                                                                                                                                                |
| « L’arrêt … n’est pas dans la liste des arrêts Rome GTFS »                                           | Vérifiez le numéro sur le panneau. Un arrêt tout neuf arrive avec la version suivante de l’intégration.                                                                                                             |
| « Rome GTFS a mal répondu ces derniers temps : prochain … »                                          | Rien à faire : l’intégration réessaie d’elle-même à ce moment-là ; les appareils affichent 999 / `Inconnu`.                                                                                                         |
| « (liste incomplète) », « Le service d’horaires (Transitous) ne répond pas »                         | Rien à faire : les véhicules suivis restent affichés. Les horaires sont redemandés, de moins en moins souvent tant que la panne dure (toutes les 6 heures au plus long).                                            |
| « … n’est plus mis à jour depuis … min »                                                             | Le flux s’est arrêté : rien à faire, les appareils reviennent avec lui.                                                                                                                                             |
| « Le réseau de transport refuse l’accès à ses données en temps réel », « (temps réel indisponible) » | Rien à faire : les arrêts affichent les horaires prévus (**~**), les lignes de tram `Inconnu`, et l’intégration réessaie environ une fois par heure.                                                                |
| « Le flux de données ouvertes de Rome GTFS a disparu »                                               | Le flux a été déplacé ou retiré : voir la page open data de Roma Mobilità, et suivez les mises à jour de cette intégration.                                                                                         |
| Un arrêt reste à 999                                                                                 | Aucun passage dans les 16 prochaines heures, ou un filtre de lignes qui ne correspond à aucune ligne de l’arrêt (attention aux zéros : `05` ≠ `5`).                                                                 |
| La scène « Passage imminent » ne part pas                                                            | Le bus n’était pas suivi en direct (**~**) : prenez « Passage imminent (au choix) » et choisissez « Aussi les passages prévus, non suivis ». Ou la **Ligne** n’est pas écrite comme sur le tableau (`05`, pas `5`). |
| Une station de métro affiche des temps « ~ »                                                         | Normal : le flux ouvert n’a pas de temps réel pour le métro, les horaires prévus sont affichés.                                                                                                                     |

## Vie privée, données et licences

- La position de la maison sert seulement à chercher les arrêts proches, dans
  la liste des arrêts livrée avec l’intégration : elle n’est envoyée nulle
  part.
- Données : Roma Capitale – Roma Servizi per la Mobilità — le GTFS statique
  (la liste des arrêts, mise à jour à chaque version), les mises à jour de
  trajets et les alertes de service GTFS-Realtime, publiés sur
  [dati.comune.roma.it](https://dati.comune.roma.it/catalog/dataset/c_h501-d-9000)
  et sur la [page open data de Roma Mobilità](https://romamobilita.it/sistemi-e-tecnologie/open-data/)
  sous la licence Creative Commons Attribution - Partage dans les mêmes
  conditions 4.0 ([CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)).
  Modifications : la liste des arrêts garde les numéros, noms (remis en
  minuscules) et positions des arrêts, et marque les arrêts desservis
  seulement par le métro ; les textes des alertes sont repliés sur une ligne.
  La liste des arrêts livrée avec l’intégration est partagée sous la même
  licence, CC BY-SA 4.0. Les données sont fournies « telles quelles », sans
  aucune garantie.
- Atac, Roma Mobilità et leurs logos sont ou peuvent être des marques de
  leurs propriétaires ; cette intégration est non officielle, ni affiliée à
  eux ni approuvée par eux, et n’utilise aucun logo.
- Horaires, directions et descriptions des arrêts :
  [Transitous](https://transitous.org/sources/), un service communautaire
  gratuit, à partir des mêmes données.
- Code de l’intégration : licence Apache 2.0.
