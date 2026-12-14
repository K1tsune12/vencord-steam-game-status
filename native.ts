/*
 * SteamGameStatus, a Vencord user plugin
 * Copyright (c) 2026 K1tsune12
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { IpcMainInvokeEvent } from "electron";

import { STEAM_LANGUAGES } from "./labels";

// Steam's client UI exposes the Chrome DevTools protocol on this port when the
// file ".cef-enable-remote-debugging" exists in the Steam folder.
const DEBUG_PORT = 8080;
const TIMEOUT_MS = 3000;
const MAX_STATUS = 128;
const TOKENS_TTL_MS = 6 * 60 * 60 * 1000;
const TOKENS_RETRY_MS = 10 * 60 * 1000;

export interface SteamGameStatus {
    appId: number;
    name: string;
    /** Rich Presence text, in the requested language when it could be translated. */
    status: string;
    /** Steam's EGamingDeviceType of the device the game runs on (544 = Steam Deck). */
    device: number;
    /** Steam client language, e.g. "brazilian". */
    steamLanguage: string;
}

type TokenList = [string, string][];

// A read-only expression, built from fixed code plus two JSON values. It reads
// the signed-in user's game and Rich Presence from Steam's friends store, and
// translates the Rich Presence with Steam's own localizer, given the token
// list of another language (Steam only keeps its own language and English).
function buildExpression(language: string, tokens: TokenList | null) {
    return `(() => {
    const app = globalThis.g_FriendsUIApp;
    const p = app?.FriendStore?.self?.m_persona;
    if (!p) return null;
    const out = {
        appId: Number(p.m_unGamePlayedAppID) || 0,
        name: String(p.GetCurrentGameName?.() ?? ""),
        status: String(p.GetCurrentGameStatus?.() ?? ""),
        device: Number(p.m_eGamingDeviceType) || 0,
        steamLanguage: "",
        missing: false
    };
    try {
        const loc = out.appId ? app.m_AppInfoStore?.GetRichPresenceLoc?.(out.appId) : null;
        const langs = loc?.m_mapLanguages ? [...loc.m_mapLanguages.keys()] : [];
        const steamLang = langs.find(l => l !== "english") || "english";
        out.steamLanguage = steamLang;
        const target = ${JSON.stringify(language)};
        const display = p.m_mapRichPresence?.get?.("steam_display");
        if (!loc || !display || !target || target === steamLang) return out;
        let list = loc.GetTokenList(target);
        const given = ${JSON.stringify(tokens)};
        if (!list && given) list = new Map(given);
        if (!list) { out.missing = true; return out; }
        const view = Object.create(loc);
        view.GetTokenList = l => l === steamLang ? list : loc.GetTokenList(l);
        const text = String(view.Localize(display, p.m_mapRichPresence) ?? "").trim();
        if (text && !text.startsWith("#")) out.status = text;
    } catch { }
    return out;
})()`;
}

interface DebugTarget {
    title?: string;
    webSocketDebuggerUrl?: string;
}

function evaluate(url: string, expression: string): Promise<unknown> {
    return new Promise((resolve, reject) => {
        const ws = new WebSocket(url);
        const timer = setTimeout(() => { ws.close(); reject(new Error("Steam did not answer in time")); }, TIMEOUT_MS);
        const done = (fn: () => void) => { clearTimeout(timer); try { ws.close(); } catch { } fn(); };
        ws.onopen = () => ws.send(JSON.stringify({
            id: 1,
            method: "Runtime.evaluate",
            params: { expression, returnByValue: true }
        }));
        ws.onmessage = event => {
            let msg: any;
            try { msg = JSON.parse(String(event.data)); } catch { return; }
            if (msg?.id !== 1) return;
            if (msg.result?.exceptionDetails) done(() => reject(new Error("Steam could not read the status")));
            else done(() => resolve(msg.result?.result?.value ?? null));
        };
        ws.onerror = () => done(() => reject(new Error("Could not connect to Steam")));
    });
}

// Rich Presence translations from Steam's public Web API, per game and language.
const tokenCache = new Map<string, { at: number; tokens: TokenList | null; }>();

async function getTokens(appId: number, language: string): Promise<TokenList | null> {
    const key = `${appId}|${language}`;
    const hit = tokenCache.get(key);
    if (hit && Date.now() - hit.at < (hit.tokens ? TOKENS_TTL_MS : TOKENS_RETRY_MS)) return hit.tokens;
    let tokens: TokenList | null = null;
    try {
        const url = `https://api.steampowered.com/ICommunityService/GetAppRichPresenceLocalization/v1/?appid=${appId}&language=${language}`;
        const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
        if (res.ok) {
            const body: any = await res.json();
            const list = body?.response?.token_lists?.find((l: any) => l?.language === language)?.tokens;
            if (Array.isArray(list) && list.length) {
                tokens = list
                    .filter((t: any) => typeof t?.name === "string" && typeof t?.value === "string")
                    .map((t: any) => [t.name.toLowerCase(), t.value] as [string, string]);
            }
        }
    } catch { }
    tokenCache.set(key, { at: Date.now(), tokens });
    if (tokenCache.size > 64) tokenCache.delete(tokenCache.keys().next().value!);
    return tokens;
}

function clean(value: any): SteamGameStatus | null {
    if (!value || typeof value !== "object") return null;
    return {
        appId: Number.isInteger(value.appId) && value.appId > 0 ? value.appId : 0,
        name: typeof value.name === "string" ? value.name.trim() : "",
        status: typeof value.status === "string" ? value.status.replace(/\s+/g, " ").trim().slice(0, MAX_STATUS) : "",
        device: Number.isInteger(value.device) ? value.device : 0,
        steamLanguage: typeof value.steamLanguage === "string" ? value.steamLanguage : ""
    };
}

/** language: a Steam language name ("english", "brazilian", ...) or "" for Steam's own. */
export async function getSteamGameStatus(_: IpcMainInvokeEvent, language: string): Promise<SteamGameStatus | null> {
    const lang = STEAM_LANGUAGES.includes(language) ? language : "";
    let targets: DebugTarget[];
    try {
        const res = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
        if (!res.ok) return null;
        targets = await res.json();
    } catch {
        return null; // Steam closed, or started without the debugging port
    }
    const target = Array.isArray(targets)
        ? targets.find(t => t.title === "SharedJSContext" && t.webSocketDebuggerUrl?.startsWith("ws://127.0.0.1:"))
        : undefined;
    if (!target?.webSocketDebuggerUrl) return null;
    const url = target.webSocketDebuggerUrl;

    let value: any = await evaluate(url, buildExpression(lang, null)).catch(() => null);
    if (value?.missing && value.appId) {
        const tokens = await getTokens(value.appId, lang);
        if (tokens) value = await evaluate(url, buildExpression(lang, tokens)).catch(() => value);
    }
    return clean(value);
}
