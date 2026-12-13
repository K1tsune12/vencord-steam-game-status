/*
 * SteamGameStatus, a Vencord user plugin
 * Copyright (c) 2026 K1tsune12
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { IpcMainInvokeEvent } from "electron";

// Steam's client UI exposes the Chrome DevTools protocol on this port when the
// file ".cef-enable-remote-debugging" exists in the Steam folder.
const DEBUG_PORT = 8080;
const TIMEOUT_MS = 3000;
const MAX_STATUS = 128;

// A fixed, read-only expression: the game the signed-in user is playing and
// the Rich Presence text Steam shows for it in the friends list, already
// localized by Steam (games often send tokens such as "#RP_FREEROAM").
const EXPRESSION = `(() => {
    const p = globalThis.g_FriendsUIApp?.FriendStore?.self?.m_persona;
    if (!p) return null;
    return {
        appId: Number(p.m_unGamePlayedAppID) || 0,
        name: String(p.GetCurrentGameName?.() ?? ""),
        status: String(p.GetCurrentGameStatus?.() ?? "")
    };
})()`;

export interface SteamGameStatus {
    appId: number;
    name: string;
    status: string;
}

interface DebugTarget {
    title?: string;
    type?: string;
    webSocketDebuggerUrl?: string;
}

function evaluate(url: string): Promise<unknown> {
    return new Promise((resolve, reject) => {
        const ws = new WebSocket(url);
        const timer = setTimeout(() => { ws.close(); reject(new Error("Steam did not answer in time")); }, TIMEOUT_MS);
        const done = (fn: () => void) => { clearTimeout(timer); try { ws.close(); } catch { } fn(); };
        ws.onopen = () => ws.send(JSON.stringify({
            id: 1,
            method: "Runtime.evaluate",
            params: { expression: EXPRESSION, returnByValue: true }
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

export async function getSteamGameStatus(_: IpcMainInvokeEvent): Promise<SteamGameStatus | null> {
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

    const value = await evaluate(target.webSocketDebuggerUrl).catch(() => null) as any;
    if (!value || typeof value !== "object") return null;
    return {
        appId: Number.isInteger(value.appId) && value.appId > 0 ? value.appId : 0,
        name: typeof value.name === "string" ? value.name.trim() : "",
        status: typeof value.status === "string" ? value.status.replace(/\s+/g, " ").trim().slice(0, MAX_STATUS) : ""
    };
}
