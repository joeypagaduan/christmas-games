# Christmas Games

A scoreboard for Christmas party games: set up players and games, enter results from any scorekeeper's phone, and show a festive, animated leaderboard on the TV.

- **Scorekeeper screens** (phones): Now (the game being played: who's in, teams, heats, results), Games (the lineup), Players, Board (bonuses, penalties, history, undo) and TV & share.
- **TV screen** (`#/tv/CODE`): the leaderboard and the sleigh race between games, the game being played, a present that unwraps to show each game's results, bonus banners, and a finale that reveals 3rd, 2nd and the winner. A 1920 × 1080 stage that scales to any screen.
- **Sync**: Firebase (anonymous sign-in and Firestore, with an offline copy on each device). A phone that loses wifi keeps working and sends its changes when it's back.
- **Demo mode**: open the app with `?demo` to try it with sample data. Nothing leaves the device.

## Files

- `index.html`, `css/app.css` (home and scorekeeper screens), `css/tv.css` (the TV, scoped to `.stage`)
- `js/main.js` routes: home, `#/p/CODE` scorekeeper, `#/join/CODE/KEY` scorekeeper link, `#/tv/CODE` TV
- `js/control.js` scorekeeper screens, `js/tv.js` TV screen, `js/fx.js` snow, confetti, fireworks and sounds
- `js/score.js` scoring (pure functions), tested in `tests/score.test.mjs`: `node --test tests/`
- `js/fb.js` Firebase, `js/mockfb.js` the same functions for demo mode, `js/config.js` Firebase settings (not secret)
- `firestore.rules` database rules: paste into Firebase console > Firestore Database > Rules, then Publish

## Data

- `parties/{code}`: title, players, games, what's live, what the TV shows, options. Changed by dotted paths, so scorekeepers editing different things at once don't overwrite each other.
- `parties/{code}/entries/{id}`: results (`r_` + game id, one per game) and bonuses, each with the points it gives each player. Totals are worked out from these.
- `parties/{code}/keepers/{uid}`: scorekeepers, who joined with the key in the scorekeeper link (`parties/{code}/secret/key`, readable only by scorekeepers). Anyone signed in can read a party, so the TV needs no key.
