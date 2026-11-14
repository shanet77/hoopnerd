# Public NBA API (v1)

A small, read-only, versioned HTTP API over the HoopNerd NBA dataset.
The machine-readable contract is [`openapi.yaml`](../apps/api/openapi.yaml) (OpenAPI 3.1).

## Base URL

| Environment | Base URL |
| ----------- | -------- |
| Local dev   | `http://localhost:3001` |
| Production  | `https://api.hoopnerd.xyz` |

All paths below are relative to the host. Examples:
`GET https://api.hoopnerd.xyz/api/v1/teams`,
`GET http://localhost:3001/api/v1/teams`.

There is no authentication. The API is public and read-only.

## Identifiers are HoopNerd IDs, not official NBA IDs

Every `id` in a response is an internal HoopNerd database identifier. These are
**not** official NBA player or team identifiers and should not be correlated with
any external dataset. Treat them as opaque, stable-within-HoopNerd keys.

## Slugs

Players and teams also carry a human-readable `slug`.

- A player slug is the lowercased, ASCII-folded name joined by hyphens:
  `LeBron James` → `lebron-james`, `Shaquille O'Neal` → `shaquille-oneal`,
  `Nikola Jokić` → `nikola-jokic`.
- Players who share a name get `-2`, `-3`, … suffixes in Basketball-Reference
  debut order, so `patrick-ewing` is the elder and `patrick-ewing-2` his son.
  Players added from transaction feeds without a Basketball-Reference record
  sort after those with one.
- A team slug is its lowercase abbreviation (`lal`).

Slugs are recomputed on every dataset refresh. They are stable in practice,
but a newly added namesake can shift a suffix, so persist `id` when you need a
permanent key.

## Season semantics

`seasonYear` is the **ending calendar year** of the season, not the starting year.

- `2024` means the **2023-24** season.
- `2025` means the **2024-25** season.

This applies everywhere a season appears: `PublicRosterEntry.seasonYear`,
`PublicTeamRoster.seasonYear`, `/seasons` entries, and the `season` query
parameter.

Every `seasonYear` in a response is paired with a `seasonLabel` string such as
`"2023-24"` (or `"1999-00"` across a century boundary), so clients can display
seasons without applying the convention themselves.

## Response envelopes

Every response uses one of two envelopes.

Success - HTTP 2xx:

```json
{ "data": <payload> }
```

Error - HTTP 4xx/5xx:

```json
{ "error": { "code": "PLAYER_NOT_FOUND", "message": "Player not found." } }
```

### Error codes

| Code               | Status | Meaning |
| ------------------ | ------ | ------- |
| `INVALID_REQUEST`  | 400    | A path or query parameter failed validation. |
| `PLAYER_NOT_FOUND` | 404    | No player with the given id or slug. |
| `TEAM_NOT_FOUND`   | 404    | No team with the given abbreviation. |
| `RATE_LIMITED`     | 429    | Per-IP request budget exceeded. |
| `INTERNAL_ERROR`   | 500    | Unexpected server error. |

A valid team with no roster for the requested season is **not** an error: it
returns `200` with an empty `players` array.

A request to an unknown `/api/v1` path (or an unsupported method on a known
one) returns the same envelope with status `404`, code `INVALID_REQUEST`, and
the message `Unknown endpoint.`

## Caching

Successful (`200`) `/api/v1` responses carry:

```
Cache-Control: public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400
ETag: W/"<datasetVersion>-<build>"
```

The data only changes when a new dataset is deployed, so responses are
long-lived: browsers may reuse them for an hour and shared caches for a day.

The `ETag` is derived from the dataset version and the API build, not from the
response body, so every endpoint shares it until the next deploy. A request
with a matching `If-None-Match` gets `304 Not Modified` before any query runs.
The header is exposed to browser clients through CORS. To detect new data
without revalidating each URL, poll [`/meta`](#dataset-meta) and compare
`datasetVersion`.

Errors (4xx/5xx, including `429`) are never cached and do not carry the
dataset `ETag`.

## CORS

The public API allows **any origin** for `GET`, `HEAD`, and `OPTIONS`, with
`credentials: false`. Browser clients can call it directly. The legacy API keeps
its own origin allowlist.

## Rate limits

Requests under `/api` are limited to **60 requests per minute per client IP**
by default. The exact budget may change.

- Standard `RateLimit-*` headers (IETF draft-8) are returned on limited routes.
- On exhaustion the API returns `429` with a `Retry-After` header and the
  `RATE_LIMITED` error envelope.
- Exempt from the budget: `GET /health`, `GET /api/version`, and all `OPTIONS`
  preflight requests.
- Invalid requests and 404s **do** count against the budget.
- Clients sharing one public IP address — an office network, carrier-grade NAT,
  or a shared container host — share a single budget. Cache responses and
  honour `Retry-After` instead of retrying immediately.

---

## Endpoints

### Search players

```
GET /api/v1/players/search?q=<query>&limit=<n>&team=<abbr>&season=<year>&active=<bool>
```

Accent-insensitive, typo-tolerant name search. `jokic` finds `Nikola Jokić`,
`steph cury` finds `Stephen Curry`, and `oneal` finds `Shaquille O'Neal`. Each
word of `q` must match a word of the name exactly, as a prefix, as a substring,
or within a small number of typos: none for words of up to three letters, one
for four to seven letters, two for eight or more.

| Param                   | Required | Rules |
| ----------------------- | -------- | ----- |
| `q`                     | no*      | Search string (trimmed). |
| `limit`                 | no       | Integer `1`–`50`. Default `20`. |
| `team`                  | no       | Three-letter team code, case-insensitive. Includes former franchise identities (`OKC` also matches SuperSonics players). |
| `season`                | no       | Four-digit season ending year. Cannot be combined with `seasonMin` / `seasonMax`. |
| `seasonMin` / `seasonMax` | no     | Four-digit season years, given together, with `seasonMin` not later than `seasonMax`. |
| `active`                | no       | `true` keeps only players rostered in the dataset's latest season; `false` keeps only everyone else. |

\* `q` may be omitted when at least one filter is given, for example
`?team=SAS&active=true` lists the current Spurs roster. When both a team and
seasons are given, the player must have played for that team during those
seasons.

Results are ordered by match quality, then most recent season played (latest
first), then name, then id.

```bash
curl "http://localhost:3001/api/v1/players/search?q=jokic&limit=2"
curl "http://localhost:3001/api/v1/players/search?q=kevin&team=OKC&seasonMin=2010&seasonMax=2016"
```

```json
{
  "data": [
    { "id": 1201, "slug": "nikola-jokic", "name": "Nikola Jokić", "position": "C" },
    { "id": 1388, "slug": "nikola-jovic", "name": "Nikola Jović", "position": "F" }
  ]
}
```

Errors: `400 INVALID_REQUEST` for a missing/empty `q` with no filters, an
out-of-range or non-integer `limit`, a malformed `team`, `season` or
`seasonMin` / `seasonMax`, `season` combined with a range, or an `active`
value other than `true` / `false`. `404 TEAM_NOT_FOUND` when `team` matches no
team.

### Player detail

```
GET /api/v1/players/:idOrSlug
```

Accepts either a numeric id or a player slug (case-insensitive). A purely
numeric value is always treated as an id.

Returns the player plus complete team-season history. A player traded mid-season
appears once per team for that season, so `rosters` may contain multiple entries
with the same `seasonYear`.

Each roster entry carries the player's `age`, `experience` (NBA seasons), and
listed `position` for that season. Any of them may be `null` when the source
dataset has no value, notably for some players added after the dataset
snapshot.

```bash
curl "http://localhost:3001/api/v1/players/42"
curl "http://localhost:3001/api/v1/players/lebron-james"
```

```json
{
  "data": {
    "id": 42,
    "slug": "lebron-james",
    "name": "LeBron James",
    "position": "F",
    "rosters": [
      {
        "seasonYear": 2024,
        "seasonLabel": "2023-24",
        "team": { "id": 13, "abbreviation": "LAL", "name": "Lakers", "city": "Los Angeles", "slug": "lal" },
        "age": 39,
        "experience": 21,
        "position": "PF"
      }
    ]
  }
}
```

Errors: `400 INVALID_REQUEST` for a non-positive or out-of-range numeric id, or
a value that is neither an id nor a well-formed slug (lowercase letters, digits,
and single inner hyphens, at most 160 characters); `404 PLAYER_NOT_FOUND` for an
unknown id or slug.

### Player teammates

```
GET /api/v1/players/:idOrSlug/teammates
```

Returns the player and everyone they shared a team-season with. Accepts the
same numeric id or player slug as player detail.

Optional `seasonMin` / `seasonMax` restrict the seasons considered. They must
be four-digit season years, given together, with `seasonMin` not later than
`seasonMax`.

Teammates are ordered by number of shared team-seasons (most first), then name,
then id. Each teammate carries the team-seasons they shared with the player,
newest first. A mid-season trade can produce two entries with the same
`seasonYear` for different teams.

```bash
curl "http://localhost:3001/api/v1/players/42/teammates"
curl "http://localhost:3001/api/v1/players/lebron-james/teammates?seasonMin=2010&seasonMax=2014"
```

```json
{
  "data": {
    "player": { "id": 42, "slug": "lebron-james", "name": "LeBron James", "position": "F" },
    "teammates": [
      {
        "player": { "id": 7, "slug": "anthony-davis", "name": "Anthony Davis", "position": "F" },
        "shared": [
          {
            "seasonYear": 2020,
            "seasonLabel": "2019-20",
            "team": { "id": 13, "abbreviation": "LAL", "name": "Lakers", "city": "Los Angeles", "slug": "lal" }
          }
        ]
      }
    ]
  }
}
```

Errors: the same id/slug and range rules as above produce `400
INVALID_REQUEST`; `404 PLAYER_NOT_FOUND` for an unknown id or slug.

### Connection path

```
GET /api/v1/players/:idOrSlug/path/:targetIdOrSlug
```

Returns the shortest chain of teammates linking one player to another: the
"degrees of separation" between them. Both path parameters accept a numeric id
or a player slug, and `seasonMin` / `seasonMax` work the same as for player
teammates. With a range, every link in the chain must be a team-season inside
it.

Each step after the first carries `sharedWithPrevious`, the team-seasons it
shared with the step before it, newest first. The first step's list is empty.
When several shortest paths exist, the one through the lowest player ids is
returned, so the same request always gives the same answer.

```bash
curl "http://localhost:3001/api/v1/players/42/path/7"
curl "http://localhost:3001/api/v1/players/lebron-james/path/bill-russell"
```

```json
{
  "data": {
    "from": { "id": 42, "slug": "lebron-james", "name": "LeBron James", "position": "F" },
    "to": { "id": 9, "slug": "isaiah-thomas", "name": "Isaiah Thomas", "position": "G" },
    "degrees": 1,
    "path": [
      {
        "player": { "id": 42, "slug": "lebron-james", "name": "LeBron James", "position": "F" },
        "sharedWithPrevious": []
      },
      {
        "player": { "id": 9, "slug": "isaiah-thomas", "name": "Isaiah Thomas", "position": "G" },
        "sharedWithPrevious": [
          {
            "seasonYear": 2018,
            "seasonLabel": "2017-18",
            "team": { "id": 6, "abbreviation": "CLE", "name": "Cavaliers", "city": "Cleveland", "slug": "cle" }
          }
        ]
      }
    ],
    "truncated": false
  }
}
```

Players with no connection are **not** an error: the response is `200` with
`degrees` and `path` set to `null`. The search has a size limit; if it runs
out before finding a path, `truncated` is `true`, meaning the path was not
found rather than that none exists. A player asked for a path to themself gets
`degrees: 0` and a single-step path.

Errors: the id/slug and range rules above produce `400 INVALID_REQUEST`;
`404 PLAYER_NOT_FOUND` when either player is unknown.

### Common teammates

```
GET /api/v1/players/:idOrSlug/common-teammates/:otherIdOrSlug
```

Returns everyone who was a teammate of both players, not counting the two
players themselves. The two players don't need to have played together. Both
path parameters accept a numeric id or a player slug, and `seasonMin` /
`seasonMax` restrict the seasons considered on both sides.

Each common teammate carries `sharedWithPlayer` and `sharedWithOther`, the
team-seasons they shared with each player, newest first. Results are ordered by
total shared team-seasons across both players (most first), then name, then id.

```bash
curl "http://localhost:3001/api/v1/players/42/common-teammates/7"
curl "http://localhost:3001/api/v1/players/lebron-james/common-teammates/kobe-bryant?seasonMin=2004&seasonMax=2012"
```

```json
{
  "data": {
    "player": { "id": 42, "slug": "lebron-james", "name": "LeBron James", "position": "F" },
    "other": { "id": 7, "slug": "anthony-davis", "name": "Anthony Davis", "position": "F" },
    "teammates": [
      {
        "player": { "id": 31, "slug": "rajon-rondo", "name": "Rajon Rondo", "position": "G" },
        "sharedWithPlayer": [
          {
            "seasonYear": 2020,
            "seasonLabel": "2019-20",
            "team": { "id": 13, "abbreviation": "LAL", "name": "Lakers", "city": "Los Angeles", "slug": "lal" }
          }
        ],
        "sharedWithOther": [
          {
            "seasonYear": 2020,
            "seasonLabel": "2019-20",
            "team": { "id": 13, "abbreviation": "LAL", "name": "Lakers", "city": "Los Angeles", "slug": "lal" }
          },
          {
            "seasonYear": 2018,
            "seasonLabel": "2017-18",
            "team": { "id": 19, "abbreviation": "NOP", "name": "Pelicans", "city": "New Orleans", "slug": "nop" }
          }
        ]
      }
    ]
  }
}
```

Errors: the id/slug and range rules above, or both refs naming the same player,
produce `400 INVALID_REQUEST`; `404 PLAYER_NOT_FOUND` when either player is
unknown.

### List teams

```
GET /api/v1/teams
```

Returns all teams ordered by name, then id.

```bash
curl "http://localhost:3001/api/v1/teams"
```

```json
{
  "data": [
    { "id": 13, "abbreviation": "LAL", "name": "Lakers", "city": "Los Angeles", "slug": "lal" }
  ]
}
```

### Team roster

```
GET /api/v1/teams/:abbreviation/roster?season=<year>
```

| Param          | Required | Rules |
| -------------- | -------- | ----- |
| `abbreviation` | yes      | Three letters, case-insensitive. |
| `season`       | yes      | Four-digit season ending year, e.g. `2024` for 2023-24. |

Players are ordered by name, then id. A valid team with no roster for that
season returns `200` with an empty `players` array.

Each player includes `age`, `experience`, and `seasonPosition` for the requested
season, alongside their career `position`. The season attributes may be `null`
when unknown.

```bash
curl "http://localhost:3001/api/v1/teams/LAL/roster?season=2024"
```

```json
{
  "data": {
    "seasonYear": 2024,
    "seasonLabel": "2023-24",
    "team": { "id": 13, "abbreviation": "LAL", "name": "Lakers", "city": "Los Angeles", "slug": "lal" },
    "players": [
      {
        "id": 42,
        "slug": "lebron-james",
        "name": "LeBron James",
        "position": "F",
        "age": 39,
        "experience": 21,
        "seasonPosition": "PF"
      }
    ]
  }
}
```

Errors: `400 INVALID_REQUEST` for a non-three-letter abbreviation or a
non-four-digit season; `404 TEAM_NOT_FOUND` for an unknown abbreviation.

### Team roster changes

```
GET /api/v1/teams/:abbreviation/roster/changes?season=<year>
```

| Param          | Required | Rules |
| -------------- | -------- | ----- |
| `abbreviation` | yes      | Three letters, case-insensitive. Current or former code. |
| `season`       | yes      | Four-digit season ending year, e.g. `2025` for 2024-25. |

Compares a franchise's roster in `season` with the season before it:

- `arrivals`: on the roster this season but not last season. `from` lists the
  other teams the player was rostered on last season; it is empty for rookies
  and players returning after time away.
- `departures`: on the roster last season but not this season. `to` lists the
  teams the player is rostered on this season; it is empty for players who
  retired or left the league.
- `retained`: on the roster in both seasons.

Rosters are compared by franchise, the same way as
[franchise players](#franchise-players), so the first season after a relocation
compares against the old city: `OKC` in `2009` compares against the 2007-08
`SEA` roster.

Changes are based on who was rostered at any point in each season, not on
dates. A player traded away mid-season still counts as on the roster for that
season, so a player who stays through one season and is traded during the next
appears in `retained`.

Arrivals and retained players carry this season's `age`, `experience`, and
`seasonPosition`; departures carry last season's. Every list is ordered by
name, then id; `from` and `to` by team name, then id. A season with no rosters
is not an error: it returns `200` with empty lists.

```bash
curl "http://localhost:3001/api/v1/teams/MIA/roster/changes?season=2011"
```

```json
{
  "data": {
    "team": { "id": 15, "abbreviation": "MIA", "name": "Heat", "city": "Miami", "slug": "mia" },
    "seasonYear": 2011,
    "seasonLabel": "2010-11",
    "previousSeasonYear": 2010,
    "previousSeasonLabel": "2009-10",
    "arrivals": [
      {
        "player": {
          "id": 102,
          "slug": "chris-bosh",
          "name": "Chris Bosh",
          "position": "F",
          "age": 26,
          "experience": 8,
          "seasonPosition": "PF"
        },
        "from": [
          { "id": 28, "abbreviation": "TOR", "name": "Raptors", "city": "Toronto", "slug": "tor" }
        ]
      }
    ],
    "departures": [
      {
        "player": {
          "id": 140,
          "slug": "michael-beasley",
          "name": "Michael Beasley",
          "position": "F",
          "age": 21,
          "experience": 2,
          "seasonPosition": "PF"
        },
        "to": [
          { "id": 18, "abbreviation": "MIN", "name": "Timberwolves", "city": "Minnesota", "slug": "min" }
        ]
      }
    ],
    "retained": [
      {
        "id": 61,
        "slug": "dwyane-wade",
        "name": "Dwyane Wade",
        "position": "G",
        "age": 29,
        "experience": 8,
        "seasonPosition": "SG"
      }
    ]
  }
}
```

Errors: `400 INVALID_REQUEST` for a non-three-letter abbreviation or a missing
or non-four-digit `season`; `404 TEAM_NOT_FOUND` for an unknown abbreviation.

### Franchise players

```
GET /api/v1/teams/:abbreviation/players
```

| Param          | Required | Rules |
| -------------- | -------- | ----- |
| `abbreviation` | yes      | Three letters, case-insensitive. Current or former code. |
| `seasonMin`    | no       | Four-digit season year; must be given with `seasonMax`. |
| `seasonMax`    | no       | Four-digit season year; not earlier than `seasonMin`. |

Returns everyone who ever played for a franchise, with their tenure. A
franchise spans every abbreviation it has used after relocations and renames,
so `OKC` and `SEA` return the same players, as do `BRK` and `NJN`.
`franchiseTeams` lists those abbreviations, oldest first, and `team` echoes the
one you asked for. A team with no known lineage is its own franchise.

The lineage follows the NBA's official franchise histories. In particular,
Charlotte (`CHO`) owns the 1988–2002 Hornets (`CHH`) and the Bobcats (`CHA`),
and New Orleans (`NOP`) owns the 2002–13 Hornets (`NOH`, `NOK`).

Each player carries `seasonCount` (distinct seasons with the franchise),
`firstSeason`, `lastSeason`, and every team-season with the franchise, newest
first. Players are ordered by `seasonCount` (most first), then name, then id.
With `seasonMin` / `seasonMax`, only team-seasons inside the range count.

```bash
curl "http://localhost:3001/api/v1/teams/OKC/players"
curl "http://localhost:3001/api/v1/teams/sea/players?seasonMin=2005&seasonMax=2010"
```

```json
{
  "data": {
    "team": { "id": 21, "abbreviation": "OKC", "name": "Thunder", "city": "Oklahoma City", "slug": "okc" },
    "franchiseTeams": [
      { "id": 27, "abbreviation": "SEA", "name": "SuperSonics", "city": "Seattle", "slug": "sea" },
      { "id": 21, "abbreviation": "OKC", "name": "Thunder", "city": "Oklahoma City", "slug": "okc" }
    ],
    "players": [
      {
        "player": { "id": 88, "slug": "nick-collison", "name": "Nick Collison", "position": "F" },
        "seasonCount": 14,
        "firstSeason": { "seasonYear": 2005, "seasonLabel": "2004-05" },
        "lastSeason": { "seasonYear": 2018, "seasonLabel": "2017-18" },
        "seasons": [
          {
            "seasonYear": 2018,
            "seasonLabel": "2017-18",
            "team": { "id": 21, "abbreviation": "OKC", "name": "Thunder", "city": "Oklahoma City", "slug": "okc" }
          }
        ]
      }
    ]
  }
}
```

Errors: `400 INVALID_REQUEST` for a non-three-letter abbreviation or an
invalid season range; `404 TEAM_NOT_FOUND` for an unknown abbreviation.

### Dataset meta

```
GET /api/v1/meta
```

Describes the dataset the API is serving: a `datasetVersion` fingerprint that
changes whenever the data changes, when that version was published, the
season coverage, and row counts. Poll it to decide when to refresh a local
cache: if `datasetVersion` is unchanged, nothing else has changed either.

```bash
curl "http://localhost:3001/api/v1/meta"
```

```json
{
  "data": {
    "datasetVersion": "10dc0a782e9e130c",
    "updatedAt": "2026-11-01T12:00:00.000Z",
    "coverage": {
      "firstSeason": { "seasonYear": 1947, "seasonLabel": "1946-47" },
      "lastSeason": { "seasonYear": 2027, "seasonLabel": "2026-27" }
    },
    "counts": { "players": 5012, "teams": 30, "seasons": 81, "rosterEntries": 32150 }
  }
}
```

`updatedAt` is `null` when the version was never recorded by a seed run, and
`coverage` is `null` for an empty dataset.

### List seasons

```
GET /api/v1/seasons
```

Returns the distinct seasons present in the dataset, newest first, each with
its ending year and display label. Useful for building season pickers, and
for iterating [season rosters](#season-rosters).

```bash
curl "http://localhost:3001/api/v1/seasons"
```

```json
{
  "data": [
    { "seasonYear": 2025, "seasonLabel": "2024-25" },
    { "seasonYear": 2024, "seasonLabel": "2023-24" }
  ]
}
```

### Season rosters

```
GET /api/v1/seasons/:year/rosters
```

| Param  | Required | Rules |
| ------ | -------- | ----- |
| `year` | yes      | Four-digit season ending year, e.g. `2024` for 2023-24. |

Returns every team's roster for one season in a single response, so a client
can load a whole league snapshot without one request per team. Teams are
ordered by name, then id; players within each team by name, then id. Only
teams with at least one rostered player appear. A season with no rosters is
**not** an error: it returns `200` with an empty `teams` array.

A player traded mid-season appears on the roster of every team they played
for that season. Each player carries the same `age`, `experience`, and
`seasonPosition` as the single-team roster endpoint.

```bash
curl "http://localhost:3001/api/v1/seasons/2024/rosters"
```

```json
{
  "data": {
    "seasonYear": 2024,
    "seasonLabel": "2023-24",
    "teams": [
      {
        "team": { "id": 13, "abbreviation": "LAL", "name": "Lakers", "city": "Los Angeles", "slug": "lal" },
        "players": [
          {
            "id": 42,
            "slug": "lebron-james",
            "name": "LeBron James",
            "position": "F",
            "age": 39,
            "experience": 21,
            "seasonPosition": "PF"
          }
        ]
      }
    ]
  }
}
```

Errors: `400 INVALID_REQUEST` for a `year` that is not four digits.

---

## Not provided

This API is deliberately small. It does not offer: live or real-time data,
official NBA identifiers, statistics, biographies, bulk exports, write
operations, or authentication. There is no unfiltered "all players" endpoint;
use player search with a query.
