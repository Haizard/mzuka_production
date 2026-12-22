import assert from "node:assert/strict";
import { buildAiFilmShotStateSnapshot, compileAiFilmShotCanonPrompt, validateAiFilmShotForApproval, validateAiFilmStoryBibleReferences } from "../src/lib/ai-film-quality";

function testStoryBibleValidation() {
  const good = {
    logline: "A hero protects a broken city.",
    characters: [{ name: "Ari", visualDescription: "Tall warrior" }],
    locations: [{ name: "Citadel", visualDescription: "Stone fortress" }],
    props: [{ name: "Relic Blade", visualDescription: "Glowing sword" }],
    continuityLedger: [
      { id: "evt-plant", type: "PLANT", title: "Blade planted", description: "Blade hidden", episodeNumber: 1, characterNames: ["Ari"], locationNames: ["Citadel"] },
      { id: "evt-payoff", type: "PAYOFF", title: "Blade returns", description: "Blade used", episodeNumber: 2, paysOffEventId: "evt-plant", characterNames: ["Ari"], locationNames: ["Citadel"] },
    ],
    episodes: [
      { episodeNumber: 1, title: "Ep1", hook: "Ari finds danger", cliffhanger: "The relic awakens", callbackEventIds: [], plantsEventIds: ["evt-plant"], characterNames: ["Ari"], locationNames: ["Citadel"] },
      { episodeNumber: 2, title: "Ep2", hook: "Ari returns", cliffhanger: "The city falls silent", callbackEventIds: ["evt-payoff"], plantsEventIds: [], characterNames: ["Ari"], locationNames: ["Citadel"] },
    ],
  };
  const ok = validateAiFilmStoryBibleReferences(good);
  assert.equal(ok.pass, true, `expected pass, got errors: ${ok.errors.join("; ")}`);
  assert.equal(ok.stats.payoffs, 1);

  const bad = {
    ...good,
    episodes: [
      { ...good.episodes[0], plantsEventIds: ["missing-id"], hook: "", cliffhanger: "" },
      good.episodes[1],
    ],
    continuityLedger: [
      { id: "evt-payoff", type: "PAYOFF", title: "Broken payoff", description: "Missing plant", episodeNumber: 2, paysOffEventId: "nope" },
    ],
  };
  const badResult = validateAiFilmStoryBibleReferences(bad);
  assert.equal(badResult.pass, false);
  assert.ok(badResult.errors.some((e) => e.includes("missing ledger event")));
  assert.ok(badResult.warnings.some((w) => w.category === "SCRIPT"));
}

function testShotStateSnapshot() {
  const snapshot = buildAiFilmShotStateSnapshot({
    shot: {
      shotNumber: 3,
      locationName: "Citadel",
      characterNames: ["Ari"],
      propNames: ["Relic Blade"],
      continuityIn: { summary: "Ari enters wounded", locationName: "Citadel" },
      continuityOut: { summary: "Ari raises blade", locationName: "Citadel" },
    },
    characters: [{ name: "Ari", visualDescription: "Tall warrior", continuityState: { wardrobe: "armor" } }],
    locations: [{ name: "Citadel", visualDescription: "Stone fortress", continuityState: { time: "night" } }],
    props: [{ name: "Relic Blade", visualDescription: "Glowing sword", continuityState: { condition: "lit" } }],
    episodeNumber: 2,
  });
  assert.equal(snapshot.shotNumber, 3);
  assert.equal(snapshot.episodeNumber, 2);
  assert.equal((snapshot.characters[0] as { name: string }).name, "Ari");
  assert.equal((snapshot.location as { name: string }).name, "Citadel");
  assert.equal((snapshot.props[0] as { name: string }).name, "Relic Blade");
}

function testShotQaGate() {
  const qa = validateAiFilmShotForApproval({
    shot: {
      durationSeconds: 5,
      prompt: "Ari lifts the glowing relic blade in the citadel as lightning strikes.",
      cameraDirection: "Slow push-in, 35mm",
      characterIds: ["c1"],
      propIds: ["p1"],
      continuityIn: { locationName: "Citadel" },
      continuityOut: { locationName: "Citadel" },
      keyframeAssetId: null,
    },
    characters: [{ id: "c1", name: "Ari", referenceAssetIds: [], lockedReferenceAssetId: null }],
    locations: [{ id: "l1", name: "Citadel", referenceAssetIds: ["loc-ref"], lockedReferenceAssetId: null }],
    props: [{ id: "p1", name: "Relic Blade", referenceAssetIds: ["prop-ref"], lockedReferenceAssetId: "prop-ref" }],
  });
  assert.equal(qa.pass, false);
  assert.ok(qa.issues.some((issue) => issue.category === "IDENTITY" && issue.message.includes("keyframe")));
  assert.ok(qa.issues.some((issue) => issue.category === "IDENTITY" && issue.message.includes("Ari")));

  const qaLocked = validateAiFilmShotForApproval({
    shot: {
      durationSeconds: 6,
      prompt: "Ari lifts the glowing relic blade in the citadel as lightning strikes.",
      cameraDirection: "Slow push-in, 35mm",
      characterIds: ["c1"],
      propIds: ["p1"],
      continuityIn: { locationName: "Citadel" },
      continuityOut: { locationName: "Citadel" },
      keyframeAssetId: "kf-1",
    },
    characters: [{ id: "c1", name: "Ari", referenceAssetIds: [], lockedReferenceAssetId: "char-ref" }],
    locations: [{ id: "l1", name: "Citadel", referenceAssetIds: [], lockedReferenceAssetId: "loc-ref" }],
    props: [{ id: "p1", name: "Relic Blade", referenceAssetIds: [], lockedReferenceAssetId: "prop-ref" }],
  });
  assert.equal(qaLocked.pass, true, qaLocked.issues.map((i) => i.message).join("; "));
}

function testCanonPrompt() {
  const prompt = compileAiFilmShotCanonPrompt({
    basePrompt: "Ari raises the blade.",
    storyStyle: "Donghua epic",
    projectStylePreset: "DONGHUA",
    projectCameraGrammar: "DONGHUA_DYNAMIC",
    cameraDirection: "Orbit then push in",
    continuityIn: { summary: "Ari enters wounded" },
    continuityOut: { summary: "Ari claims the blade" },
    previousShot: { shotNumber: 2, continuityOut: { summary: "Villain retreats" }, cameraDirection: "Wide establishing" },
    episodeLedgerDigest: {
      dueEvents: [{ id: "evt-plant", type: "PLANT", episodeNumber: 1, title: "Blade planted", description: "Hidden in citadel" }],
      openPlants: [],
      reminders: [],
    },
    characters: [{ name: "Ari", role: "Hero", visualDescription: "Tall warrior", voiceDescription: "Calm", continuityState: { wardrobe: "armor" }, referenceAssetIds: ["ref-ari"] }],
    location: { name: "Citadel", description: "Old fortress", visualDescription: "Stone walls", continuityState: { time: "night" }, referenceAssetIds: ["ref-loc"] },
    props: [{ name: "Relic Blade", visualDescription: "Glowing sword", continuityState: { condition: "lit" }, referenceAssetIds: ["ref-prop"] }],
  });
  assert.match(prompt, /Ari raises the blade/);
  assert.match(prompt, /Identity lock/i);
  assert.match(prompt, /Tall warrior/);
  assert.match(prompt, /Citadel/);
  assert.match(prompt, /Relic Blade/);
  assert.match(prompt, /Previous shot ended/);
  assert.match(prompt, /Blade planted/);
  assert.match(prompt, /Donghua/i);
}

function main() {
  testStoryBibleValidation();
  testShotStateSnapshot();
  testShotQaGate();
  testCanonPrompt();
  console.log("AI film golden checks passed.");
}

main();
