# SteamGameStatus

A [Vencord](https://github.com/Vendicated/Vencord) user plugin that adds what you are doing in a Steam game to your Discord activity.

Discord already shows **Playing Forza Horizon 6** when it detects the game. Steam knows more: the game's Rich Presence, the line your Steam friends see, like **Exploring Japan** or **Racing in a Seasonal Championship**. This plugin puts that line under the game name in Discord:

> **Forza Horizon 6**
> Exploring Japan

- It reads the text Steam already shows in your friends list, in Steam's language. Nothing touches the game.
- Discord shows a single activity: the plugin's activity uses the id of the game Discord detected, so it takes the place of Discord's own entry instead of appearing next to it.
- When the game sends no status, or Steam is closed, Discord's own **Playing ...** entry is left as it is.
- Steam reports the game your account is playing on any device, so the plugin only acts when Discord detects that game running on this computer. Playing on a Steam Deck while the PC is idle adds nothing on the PC.
- It only asks Steam while Discord detects a running game, every 15 seconds by default (10 to 60 in the plugin settings).

It works on Windows and Linux, with the Discord desktop app or Vesktop running on the same computer as Steam.

## Requirements

Steam has to expose its client UI to local tools through the Chrome DevTools port (8080). Create an empty file named `.cef-enable-remote-debugging` in the Steam folder and restart Steam:

- Windows: `C:\Program Files (x86)\Steam\.cef-enable-remote-debugging`
- Linux: `~/.steam/steam/.cef-enable-remote-debugging`

The port only listens on `127.0.0.1`. The plugin connects to it from Discord's main process and runs one fixed, read-only expression that returns the current game's name and status.

## Install

This is a user plugin, so Vencord has to be built from source:

1. Clone Vencord and follow its [installation guide](https://docs.vencord.dev/installing/).
2. Clone this repository into `src/userplugins/steamGameStatus`:
   ```
   git clone https://github.com/K1tsune12/vencord-steam-game-status src/userplugins/steamGameStatus
   ```
3. Build and inject (`pnpm build`, then `pnpm inject`), restart Discord and enable **SteamGameStatus** in Vencord's plugin list.

To update, run `git pull` in that folder and build again.

## How it works

- `native.ts` runs in Discord's main process. It finds Steam's `SharedJSContext` page on `http://127.0.0.1:8080/json/list` and evaluates a read-only expression on Steam's friends store (`GetCurrentGameName()` and `GetCurrentGameStatus()` of the signed-in user).
- `index.ts` runs in Discord. When Discord detects a running game whose title matches the one Steam reports (`match.ts`: letters and digits only, so `HELLDIVERS™ 2` matches `HELLDIVERS 2`), it publishes a local activity with that game's application id, its name, the status as the details line and the game's start time. The activity is only sent again when the status changes.

## Test

```
node test/match.test.cjs
```

(needs the `typescript` package, for example `NODE_PATH` pointing at a project's `node_modules`).

## License

GPL-3.0-or-later, like Vencord.
