/*
 * SteamGameStatus, a Vencord user plugin
 * Copyright (c) 2026 K1tsune12
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { definePluginSettings } from "@api/Settings";
import { Logger } from "@utils/Logger";
import definePlugin, { OptionType, PluginNative } from "@utils/types";
import { findStoreLazy } from "@webpack";
import { AuthenticationStore, FluxDispatcher, RestAPI, RunningGameStore } from "@webpack/common";

import { deviceLabel, LANGUAGE_OPTIONS } from "./labels";
import { normalizeTitle, pickGame, shownElsewhere } from "./match";

const Native = VencordNative.pluginHelpers.SteamGameStatus as PluginNative<typeof import("./native")>;
const SessionsStore = findStoreLazy("SessionsStore");
const logger = new Logger("SteamGameStatus");

// Our activity uses the application id of the game Discord knows, so Discord
// shows it in place of its own "Playing ..." entry instead of next to it.
const SOCKET_ID = "SteamGameStatus";
const CATALOG_TTL_MS = 24 * 60 * 60 * 1000;
const CATALOG_RETRY_MS = 10 * 60 * 1000;

const settings = definePluginSettings({
    otherDevices: {
        type: OptionType.BOOLEAN,
        description: "Also show a Steam game you are playing on another device (a Steam Deck, another PC), unless that device already shows it on Discord.",
        default: true,
        onChange: () => void update()
    },
    showDevice: {
        type: OptionType.BOOLEAN,
        description: "Add the device to the activity (\"On Steam Deck\") when the game runs on a Steam Deck.",
        default: true,
        onChange: () => void update()
    },
    language: {
        type: OptionType.SELECT,
        description: "Language of the game status and the device line.",
        options: LANGUAGE_OPTIONS,
        onChange: () => void update()
    },
    refreshSeconds: {
        type: OptionType.SLIDER,
        description: "How often Steam is asked, in seconds. Discord limits how often an activity can change.",
        markers: [10, 15, 20, 30, 60],
        default: 15,
        stickToMarkers: true,
        onChange: () => restartTimer()
    }
});

interface DiscordGame { id: string; name: string; }

// Discord's list of detectable games, indexed by Steam app id and by title.
let catalog: { at: number; bySteam: Map<string, DiscordGame>; byTitle: Map<string, DiscordGame>; } | null = null;
let catalogLoading: Promise<void> | null = null;

function loadCatalog(): Promise<void> {
    if (catalog && Date.now() - catalog.at < (catalog.bySteam.size ? CATALOG_TTL_MS : CATALOG_RETRY_MS)) return Promise.resolve();
    catalogLoading ??= (async () => {
        const bySteam = new Map<string, DiscordGame>(), byTitle = new Map<string, DiscordGame>();
        try {
            const res = await RestAPI.get({ url: "/applications/detectable" });
            for (const e of (res?.ok && Array.isArray(res.body) ? res.body : [])) {
                if (!e?.id || !e.name) continue;
                const game = { id: String(e.id), name: String(e.name) };
                for (const sku of e.third_party_skus ?? []) {
                    if (sku?.distributor === "steam" && sku.id && !bySteam.has(String(sku.id))) bySteam.set(String(sku.id), game);
                }
                const key = normalizeTitle(game.name);
                if (key.length >= 3 && !byTitle.has(key)) byTitle.set(key, game);
            }
        } catch (e) {
            logger.warn("Could not load Discord's game list", e);
        }
        catalog = { at: Date.now(), bySteam, byTitle };
    })().finally(() => { catalogLoading = null; });
    return catalogLoading;
}

async function discordGameFor(appId: number, name: string): Promise<DiscordGame | undefined> {
    await loadCatalog();
    return catalog?.bySteam.get(String(appId)) ?? catalog?.byTitle.get(normalizeTitle(name));
}

function otherSessionsShow(applicationId: string): boolean {
    try {
        const mine = AuthenticationStore.getSessionId?.();
        return shownElsewhere(SessionsStore.getSessions?.() ?? {}, mine, applicationId);
    } catch {
        return false;
    }
}

let timer: ReturnType<typeof setInterval> | undefined;
let lastSignature = "";
let busy = false;
let again = false;
let remoteSince: { appId: number; at: number; } | null = null;

function setActivity(activity: object | null) {
    FluxDispatcher.dispatch({ type: "LOCAL_ACTIVITY_UPDATE", socketId: SOCKET_ID, activity });
}

function clear() {
    if (!lastSignature) return;
    lastSignature = "";
    setActivity(null);
}

function publish(game: DiscordGame, details: string, state: string, start: number | undefined) {
    // Discord rejects texts shorter than 2 characters.
    const d = details.length >= 2 ? details : undefined;
    const s = state.length >= 2 ? state : undefined;
    const signature = [game.id, d, s, start].join("|");
    if (signature === lastSignature) return;
    lastSignature = signature;
    setActivity({
        application_id: game.id,
        name: game.name,
        type: 0, // Playing
        details: d,
        state: s,
        flags: 1, // INSTANCE
        timestamps: start ? { start } : undefined
    });
}

async function update() {
    if (busy) { again = true; return; }
    busy = true;
    try {
        const language = settings.store.language ?? "";
        const steam = await Native.getSteamGameStatus(language).catch(() => null);
        const label = steam && settings.store.showDevice
            ? deviceLabel(steam.device, language || steam.steamLanguage)
            : "";

        // 1. A game running on this computer, detected by Discord.
        const local = (RunningGameStore.getRunningGames?.() ?? []).filter(g => g.id && !g.hidden && !g.isLauncher);
        if (local.length) {
            remoteSince = null;
            const game = steam?.appId ? pickGame(local, steam.name) : undefined;
            // No status, or another game: Discord's own entry stays as it is.
            if (!game?.id || !steam || steam.status.length < 2) return clear();
            return publish({ id: game.id, name: game.name }, steam.status, label, game.lastLaunched || undefined);
        }

        // 2. A Steam game on another device, when that device does not show it.
        if (!settings.store.otherDevices || !steam?.appId) { remoteSince = null; return clear(); }
        const game = await discordGameFor(steam.appId, steam.name);
        if (!game) return clear();
        if (otherSessionsShow(game.id)) return clear();
        if (remoteSince?.appId !== steam.appId) remoteSince = { appId: steam.appId, at: Date.now() };
        publish(game, steam.status, label, remoteSince.at);
    } catch (e) {
        logger.error("Could not update the game status", e);
    } finally {
        busy = false;
        if (again) { again = false; void update(); }
    }
}

function restartTimer() {
    if (timer) clearInterval(timer);
    timer = setInterval(() => void update(), Math.max(10, settings.store.refreshSeconds ?? 15) * 1000);
}

export default definePlugin({
    name: "SteamGameStatus",
    description: "Adds what you are doing in a Steam game (its Steam Rich Presence, like \"Exploring Japan\") to your Discord activity, also for games played on a Steam Deck.",
    authors: [{ name: "K1tsune12", id: 0n }],
    settings,

    flux: {
        RUNNING_GAMES_CHANGE() { void update(); },
        SESSIONS_REPLACE() { void update(); }
    },

    start() {
        restartTimer();
        void update();
    },

    stop() {
        if (timer) clearInterval(timer);
        timer = undefined;
        remoteSince = null;
        clear();
    }
});
