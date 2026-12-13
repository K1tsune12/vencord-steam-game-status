/*
 * SteamGameStatus, a Vencord user plugin
 * Copyright (c) 2026 K1tsune12
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

export interface DetectedGame {
    id?: string;
    name: string;
}

// Steam and Discord do not always write titles the same way ("HELLDIVERS™ 2"
// vs "HELLDIVERS 2", "Marvel’s" vs "Marvel's"), so titles are compared with
// letters and digits only.
export function normalizeTitle(name: string): string {
    // Legal signs go first: NFKD would turn "™" into the letters "TM".
    return String(name ?? "").replace(/[\u2122\u00ae\u00a9]/g, "").normalize("NFKD").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
}

// The detected game that matches the one Steam reports, or undefined. An exact
// title wins; otherwise one title must contain the other (for example a
// subtitle on one side only), and only when exactly one game qualifies.
export function pickGame<T extends DetectedGame>(games: T[], steamName: string): T | undefined {
    const key = normalizeTitle(steamName);
    if (key.length < 3) return undefined;
    const exact = games.find(g => normalizeTitle(g.name) === key);
    if (exact) return exact;
    const loose = games.filter(g => {
        const n = normalizeTitle(g.name);
        return n.length >= 3 && (n.includes(key) || key.includes(n));
    });
    return loose.length === 1 ? loose[0] : undefined;
}
