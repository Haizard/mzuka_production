import assert from "node:assert/strict";
import fs from "node:fs";

const fixture = JSON.parse(fs.readFileSync(new URL("./fixtures/ai-film/story-bible.golden.json", import.meta.url), "utf8"));

function asArray(value) { return Array.isArray(value) ? value : []; }
function asObject(value) { return value && typeof value === "object" && !Array.isArray(value) ? value : null; }

const episodes = asArray(fixture.episodes);
const ledger = asArray(fixture.continuityLedger);
const characterNames = new Set(asArray(fixture.characters).map((c) => c?.name).filter(Boolean));
const locationNames = new Set(asArray(fixture.locations).map((l) => l?.name).filter(Boolean));
const episodeNumbers = new Set(episodes.map((e) => e?.episodeNumber));

assert.ok(fixture.logline, "logline missing");
assert.equal(episodes.length, 3, "expected 3 episodes");
assert.deepEqual(episodes.map((e) => e.episodeNumber), [1, 2, 3]);

const ids = new Set();
for (const raw of ledger) {
  const event = asObject(raw);
  assert.ok(event, "ledger event must be object");
  assert.ok(typeof event.id === "string" && event.id, "ledger event id missing");
  assert.ok(!ids.has(event.id), `duplicate event id ${event.id}`);
  ids.add(event.id);
  assert.ok(episodeNumbers.has(event.episodeNumber), `event ${event.id} has invalid episode`);
  for (const name of asArray(event.characterNames)) assert.ok(characterNames.has(name), `event ${event.id} unknown character ${name}`);
  for (const name of asArray(event.locationNames)) assert.ok(locationNames.has(name), `event ${event.id} unknown location ${name}`);
  if (event.type === "PAYOFF") assert.ok(typeof event.paysOffEventId === "string" && ids.has(event.paysOffEventId), `payoff ${event.id} missing planted ref`);
}

for (const raw of episodes) {
  const ep = asObject(raw);
  assert.ok(ep?.hook, `episode ${ep?.episodeNumber} missing hook`);
  assert.ok(ep?.cliffhanger, `episode ${ep?.episodeNumber} missing cliffhanger`);
  for (const id of asArray(ep.callbackEventIds)) assert.ok(ids.has(id), `episode ${ep.episodeNumber} missing callback ${id}`);
  for (const id of asArray(ep.plantsEventIds)) assert.ok(ids.has(id), `episode ${ep.episodeNumber} missing plant ${id}`);
  for (const name of asArray(ep.characterNames)) assert.ok(characterNames.has(name), `episode ${ep.episodeNumber} unknown character ${name}`);
  for (const name of asArray(ep.locationNames)) assert.ok(locationNames.has(name), `episode ${ep.episodeNumber} unknown location ${name}`);
}

const plants = ledger.filter((e) => e?.type === "PLANT").length;
const payoffs = ledger.filter((e) => e?.type === "PAYOFF").length;
assert.ok(plants >= 1 && payoffs >= 1, "fixture must include plant and payoff");

console.log(`AI film golden fixture passed (${episodes.length} episodes, ${ledger.length} ledger events).`);
