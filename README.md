# SteamGameStatus

A [Vencord](https://github.com/Vendicated/Vencord) user plugin that adds what you are doing in a Steam game to your Discord activity.

Discord already shows **Playing Forza Horizon 6** when it detects the game. Steam knows more: the game's Rich Presence, the line your Steam friends see, like **Exploring Japan** or **Racing in a Seasonal Championship**. This plugin puts that line under the game name in Discord:

> **Forza Horizon 6**
> Exploring the Minamino Region
> On Steam Deck

It works with any Steam game that sends Rich Presence to Steam, and it reads the text Steam already shows in your friends list. Nothing touches the game.

## What it shows

- **A game running on this computer.** Discord detects it as usual; the plugin adds the status line. Its activity uses the id of the game Discord detected, so it takes the place of Discord's own entry instead of appearing next to it. When the game sends no status, Discord's own **Playing ...** entry is left as it is.
- **A Steam game on another device** (a Steam Deck, another PC), with **Also show games on other devices** on. Steam reports the game your account is playing anywhere, and Discord's list of games links most of them to their Steam app id, so the activity gets the official name and icon.
  - It is skipped while another of your Discord sessions already shows that game, for example a Steam Deck running [Steamcord Plus](https://github.com/K1tsune12/kitsune-steamcord-plus). Discord would otherwise list the game twice. When that device stops showing it, this one takes over.
- **The device line.** "On Steam Deck" when Steam says the game runs on a Steam Deck (**Show the device**).
- **The language.** The status and the device line follow Steam's language, or one picked in the plugin settings (English, Português, Français, Deutsch, Español, Italiano, Nederlands, Polski, Русский). Steam keeps its own language and English; other languages come from Steam's public Web API (`ICommunityService/GetAppRichPresenceLocalization`) and are translated with Steam's own localizer, so values filled in by the game (a region, a car) still come out right.

Steam is asked every 15 seconds by default (10 to 60 in the settings). The activity is only sent again when something changes.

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

- `native.ts` runs in Discord's main process. It finds Steam's `SharedJSContext` page on `http://127.0.0.1:8080/json/list` and evaluates a read-only expression on Steam's friends store: the signed-in user's game, `GetCurrentGameStatus()`, the device type (`m_eGamingDeviceType`, 544 is a Steam Deck) and, for another language, the Rich Presence localized with Steam's localizer and that language's token list.
- `index.ts` runs in Discord. It matches the game against the games Discord detects on this computer (`match.ts`: letters and digits only, so `HELLDIVERS™ 2` matches `HELLDIVERS 2`), or, for another device, against Discord's list of detectable games by Steam app id. Before showing a game from another device it checks Discord's `SessionsStore` for another session already showing it.

## Test

```
node test/match.test.cjs
```

(needs the `typescript` package, for example `NODE_PATH` pointing at a project's `node_modules`).

## License

GPL-3.0-or-later, like Vencord.
