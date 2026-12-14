// Run: node test/match.test.cjs (needs the "typescript" package reachable, or NODE_PATH pointing at it)
const fs = require("fs"), path = require("path"), vm = require("vm"), assert = require("node:assert/strict");
const ts = require("typescript");
const src = fs.readFileSync(path.join(__dirname, "..", "match.ts"), "utf8");
const out = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const ctx = { exports: {} }; vm.runInNewContext(out, ctx);
const { pickGame, normalizeTitle } = ctx.exports;

const fh6 = { id: "1", name: "Forza Horizon 6" }, hd = { id: "2", name: "HELLDIVERS 2" }, ms = { id: "3", name: "Marvel's Spider-Man Remastered" };
assert.equal(pickGame([fh6, hd], "Forza Horizon 6"), fh6);
assert.equal(pickGame([fh6, hd], "HELLDIVERS™ 2"), hd, "trademark signs are ignored");
assert.equal(pickGame([ms], "Marvel’s Spider-Man Remastered"), ms, "typographic apostrophe");
const celeste = { id: "4", name: "Celeste" };
assert.equal(pickGame([celeste], "Celeste: Farewell Edition"), celeste, "one title contains the other");
assert.equal(pickGame([fh6], "Portal 2"), undefined, "another game is never matched");
assert.equal(pickGame([{ id: "5", name: "Forza Horizon 6" }, { id: "6", name: "Forza Horizon 6 Demo" }], "Forza Horizon"), undefined, "ambiguous loose match");
assert.equal(pickGame([fh6], ""), undefined);
assert.equal(normalizeTitle("Ōkami HD"), "okamihd");
console.log("match.ts: OK");

const { shownElsewhere } = ctx.exports;
const fh = "1445163122284429375";
const deck = { activities: [{ type: 4 }, { type: 0, application_id: fh }] };
const pc = { activities: [{ type: 4 }] };
assert.equal(shownElsewhere({ all: deck, deck1: deck, pc1: pc }, "pc1", fh), true, "the Deck already shows the game");
assert.equal(shownElsewhere({ all: deck, pc1: deck }, "pc1", fh), false, "only this client and the merged view show it");
assert.equal(shownElsewhere({ all: pc, deck1: pc, pc1: pc }, "pc1", fh), false, "nobody shows it");
assert.equal(shownElsewhere({ deck1: { activities: [{ type: 2, application_id: fh }] } }, "pc1", fh), false, "only Playing counts");
assert.equal(shownElsewhere({ deck1: { activities: [{ type: 0, application_id: "1" }] } }, "pc1", fh), false, "another game");
assert.equal(shownElsewhere(undefined, "pc1", fh), false);
console.log("shownElsewhere: OK");
