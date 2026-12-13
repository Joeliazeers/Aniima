# Provider fixtures

Real payloads, fetched by hand on 2026-10-13 (a handful, no crawling). Only whitespace was changed (prettier).

| Dir | Source | How |
|---|---|---|
| `anilist/` | `POST https://graphql.anilist.co` with `query.graphql` | `page-ids.json`: `{"ids":[1,5,154587,30013,105398,30002]}`. `page-novel.json`: `{"type":"MANGA","format":"NOVEL","perPage":1}`. `page-upcoming.json`: `{"type":"ANIME","status":"NOT_YET_RELEASED","perPage":1}`. `page-invalid-date.json` (2026-10-14): `{"ids":[81583]}`, a manga whose `endDate` is the calendar-invalid 2016-06-31 (it failed the prod seed) |
| `mal/` | `GET https://api.myanimelist.net/v2/{anime,manga}/{id}` with `X-MAL-CLIENT-ID` (use `curl -g`: the field list has braces) | anime `fields=id,title,main_picture,alternative_titles,start_date,end_date,synopsis,mean,num_scoring_users,num_list_users,nsfw,genres,media_type,status,num_episodes,start_season,average_episode_duration,studios,related_anime,related_manga,videos` (`videos`: detail fetch, anime only). manga: the same minus the anime-only fields, plus `num_volumes,num_chapters,authors{first_name,last_name},serialization{name}` |
| `mal/userlist-*.json` | 2026-10-14: `GET https://api.myanimelist.net/v2/users/Xinil/{anime,manga}list?nsfw=true&limit=5` with the client ID and the `list_status{…}` field list in `src/server/providers/mal/user-list.ts` | One page each of a public list (MAL's founder), `paging.next` kept to test that pages are followed. `userlist.xml` is hand-written in MAL's export format (no export of a real account is committed) |
| `offline-db/` | `anime-offline-database.jsonl.zst` from release `2026-27` | The licence header line plus 5 records: Cowboy Bebop, its movie, Frieren, one MAL-only entry, one upcoming entry with an undefined season |
