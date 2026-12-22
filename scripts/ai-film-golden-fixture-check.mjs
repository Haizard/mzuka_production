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

const plan = JSON.parse(fs.readFileSync(new URL("./fixtures/ai-film/episode-plan.golden.json", import.meta.url), "utf8"));
assert.equal(plan.episodeNumber, 1);
assert.ok(plan.hook && plan.cliffhanger, "plan hook/cliffhanger missing");
const scenes = asArray(plan.scenes);
assert.ok(scenes.length >= 1, "plan scenes missing");
let total = 0;
for (const scene of scenes) {
  const shots = asArray(scene.shots);
  assert.ok(shots.length >= 1, "scene missing shots");
  for (const shot of shots) {
    assert.ok(shot.durationSeconds >= 3 && shot.durationSeconds <= 15, `shot ${shot.shotNumber} duration out of range`);
    assert.ok(shot.cameraDirection, `shot ${shot.shotNumber} missing camera`);
    assert.ok(Array.isArray(shot.characterNames), `shot ${shot.shotNumber} missing characterNames`);
    total += shot.durationSeconds;
  }
}
assert.equal(total, 45, "golden plan total duration must match");

const shotState = JSON.parse(fs.readFileSync(new URL("./fixtures/ai-film/shot-state.golden.json", import.meta.url), "utf8"));
assert.equal(shotState.episodeNumber, 1);
assert.equal(shotState.shotNumber, 1);
assert.ok(asObject(shotState.continuityIn) && asObject(shotState.continuityOut), "shot state continuity missing");
assert.ok(asArray(shotState.characters).length > 0, "shot state characters missing");
assert.ok(asObject(shotState.location)?.name, "shot state location missing");
assert.ok(asArray(shotState.props).length > 0, "shot state props missing");
assert.ok(asObject(asArray(shotState.characters)[0].episodeVariant), "shot state character variant missing");

console.log(`AI film golden fixture passed (${episodes.length} episodes, ${ledger.length} ledger events, ${total}s planned, shot snapshot ok).`);
