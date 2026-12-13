/*
 * SteamGameStatus, a Vencord user plugin
 * Copyright (c) 2026 K1tsune12
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { definePluginSettings } from "@api/Settings";
import { Logger } from "@utils/Logger";
import definePlugin, { OptionType, PluginNative } from "@utils/types";
import { FluxDispatcher, RunningGameStore } from "@webpack/common";

import { pickGame } from "./match";

const Native = VencordNative.pluginHelpers.SteamGameStatus as PluginNative<typeof import("./native")>;
const logger = new Logger("SteamGameStatus");

// Our activity uses the application id of the game Discord already detected,
// so Discord shows it in place of its own "Playing ..." entry (the same way a
// game with built-in Rich Presence shows up once), never next to it.
const SOCKET_ID = "SteamGameStatus";

const settings = definePluginSettings({
    refreshSeconds: {
        type: OptionType.SLIDER,
        description: "How often the status is read from Steam while a game is running, in seconds. Discord limits how often an activity can change.",
        markers: [10, 15, 20, 30, 60],
        default: 15,
        stickToMarkers: true,
        onChange: () => restartTimer()
    }
});

let timer: ReturnType<typeof setInterval> | undefined;
let lastSignature = "";
let busy = false;

function setActivity(activity: object | null) {
    FluxDispatcher.dispatch({ type: "LOCAL_ACTIVITY_UPDATE", socketId: SOCKET_ID, activity });
}

function clear() {
    if (!lastSignature) return;
    lastSignature = "";
    setActivity(null);
}

async function update() {
    if (busy) return;
    busy = true;
    try {
        const games = (RunningGameStore.getRunningGames?.() ?? [])
            .filter(g => g.id && !g.hidden && !g.isLauncher);
        // Nothing detected by Discord: no need to ask Steam at all.
        if (!games.length) return clear();

        const steam = await Native.getSteamGameStatus().catch(() => null);
        // Discord rejects details shorter than 2 characters; without a status
        // Discord's own "Playing ..." entry is left as it is.
        if (!steam?.appId || steam.status.length < 2) return clear();

        const game = pickGame(games, steam.name);
        if (!game?.id) return clear();

        const signature = `${game.id}|${steam.status}`;
        if (signature === lastSignature) return;
        lastSignature = signature;
        setActivity({
            application_id: game.id,
            name: game.name,
            type: 0, // Playing
            details: steam.status,
            flags: 1, // INSTANCE
            timestamps: game.lastLaunched ? { start: game.lastLaunched } : undefined
        });
    } catch (e) {
        logger.error("Could not update the game status", e);
    } finally {
        busy = false;
    }
}

function restartTimer() {
    if (timer) clearInterval(timer);
    timer = setInterval(update, Math.max(10, settings.store.refreshSeconds ?? 15) * 1000);
}

export default definePlugin({
    name: "SteamGameStatus",
    description: "Adds what you are doing in a Steam game (its Steam Rich Presence, like \"Exploring Japan\") under the game in your Discord activity.",
    authors: [{ name: "K1tsune12", id: 0n }],
    settings,

    flux: {
        RUNNING_GAMES_CHANGE() { void update(); }
    },

    start() {
        restartTimer();
        void update();
    },

    stop() {
        if (timer) clearInterval(timer);
        timer = undefined;
        clear();
    }
});
