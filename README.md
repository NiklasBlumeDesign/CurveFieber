# CurveFieber

## Play on several phones

Everyone uses their own phone. One player taps **Create room**, the others scan the QR code or enter the four letters.
The match runs on the phone that created the room, so that phone has to stay on and in the foreground.

**Same Wi-Fi:** install [Node.js](https://nodejs.org/), then start `start_multiplayer.bat` (or `npm install && npm start`)
on a computer and allow access in the firewall prompt. The window shows the address for the phones.

**Online:** run the same server on any host that offers Node.js and WebSockets. `render.yaml` contains the settings for
[Render](https://render.com/); a free service there takes up to a minute to wake up after a break.

## Play on one device

**Share one screen** is the original mode with keyboard and controllers. On a touchscreen, two to four players get
their own pair of buttons. This mode also works with `start_server.bat`, without Node.js.

## Code

| File | Purpose |
| --- | --- |
| `game.js`, `player.js`, `collision.js`, `powerups.js` | the game itself |
| `teams.js` | 2 vs 2 |
| `special.js` | special rounds such as the blackout or ice, and power-ups that move the whole arena |
| `blackhole.js` | the black hole power-up |
| `winner.js` | the end of a match: winner, how well they did, confetti |
| `glow.js` | the glow around magnetic lines |
| `bot.js` | route planning of the bots |
| `flood.js` | the special round with rising water and islands |
| `snow.js` | snowflakes for the round on ice |
| `kraken.js` | the special round with the sea monster |
| `ice.js` | lines that slide on ice |
| `spawn.js` | where everyone starts |
| `fullscreen.js` | full screen on phones |
| `touch.js` | on-screen steering |
| `online.js` | home screen and room lobby |
| `session.js` | host and guest side of a match |
| `trail-sync.js` | sends trails from the host to the guests |
| `transport.js`, `server.js` | connection between the phones: direct (WebRTC) where the networks allow it, otherwise over the server |
| `music.js` | background music, in step on all phones of a room |
| `songs.js`, `*.mp3` | the songs to choose from and how to add one ("Apex Point" was made with Google's generative AI, the house songs were computed from scratch) |
