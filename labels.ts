/*
 * SteamGameStatus, a Vencord user plugin
 * Copyright (c) 2026 K1tsune12
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Steam's language names, as its API and client use them.
export const STEAM_LANGUAGES = [
    "english", "brazilian", "portuguese", "french", "german", "spanish", "latam",
    "italian", "dutch", "polish", "russian"
];

export const LANGUAGE_OPTIONS = [
    { label: "Same as Steam", value: "", default: true },
    { label: "English", value: "english" },
    { label: "Português (Brasil)", value: "brazilian" },
    { label: "Português (Portugal)", value: "portuguese" },
    { label: "Français", value: "french" },
    { label: "Deutsch", value: "german" },
    { label: "Español (España)", value: "spanish" },
    { label: "Español (Latinoamérica)", value: "latam" },
    { label: "Italiano", value: "italian" },
    { label: "Nederlands", value: "dutch" },
    { label: "Polski", value: "polish" },
    { label: "Русский", value: "russian" }
];

// Steam's EGamingDeviceType.
export const DEVICE_STEAM_DECK = 544;

const ON_STEAM_DECK: Record<string, string> = {
    english: "On Steam Deck",
    brazilian: "No Steam Deck",
    portuguese: "No Steam Deck",
    french: "Sur Steam Deck",
    german: "Auf dem Steam Deck",
    spanish: "En Steam Deck",
    latam: "En Steam Deck",
    italian: "Su Steam Deck",
    dutch: "Op Steam Deck",
    polish: "Na Steam Deck",
    russian: "На Steam Deck"
};

/** The device line in the given Steam language, or "" when there is none. */
export function deviceLabel(device: number, language: string): string {
    if (device !== DEVICE_STEAM_DECK) return "";
    return ON_STEAM_DECK[language] ?? ON_STEAM_DECK.english;
}
