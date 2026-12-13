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
