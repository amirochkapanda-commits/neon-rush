import test from "node:test";
import assert from "node:assert/strict";
import { createAudioFeedback } from "../audio-feedback.mjs";

function memoryStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { values.set(key, String(value)); },
    values
  };
}

function fakeAudioContext(initialState = "running") {
  let instance;
  class FakeAudioContext {
    constructor() {
      this.state = initialState;
      this.currentTime = 12;
      this.destination = {};
      this.oscillators = [];
      this.gains = [];
      this.resumeCalls = 0;
      instance = this;
    }
    createOscillator() {
      const oscillator = {
        type: "",
        frequency: { events: [], setValueAtTime(value, time) { this.events.push({ value, time }); } },
        connections: [],
        startTime: null,
        stopTime: null,
        connect(node) { this.connections.push(node); },
        start(time) { this.startTime = time; },
        stop(time) { this.stopTime = time; }
      };
      this.oscillators.push(oscillator);
      return oscillator;
    }
    createGain() {
      const gain = {
        gain: {
          events: [],
          setValueAtTime(value, time) { this.events.push({ type: "set", value, time }); },
          linearRampToValueAtTime(value, time) { this.events.push({ type: "ramp", value, time }); }
        },
        connections: [],
        connect(node) { this.connections.push(node); }
      };
      this.gains.push(gain);
      return gain;
    }
    resume() {
      this.resumeCalls += 1;
      this.state = "running";
      return Promise.resolve();
    }
  }
  return { AudioContextImpl: FakeAudioContext, get instance() { return instance; } };
}

test("game sounds default to enabled at a restrained volume", () => {
  const audio = createAudioFeedback({ AudioContextImpl: null });
  assert.equal(audio.enabled, true);
  assert.equal(audio.volume, 0.35);
});

test("saved sound preferences are restored and changes persist", () => {
  const storage = memoryStorage({
    "test-audio.enabled": "0",
    "test-audio.volume": "0.62"
  });
  const audio = createAudioFeedback({ storage, storageKey: "test-audio", AudioContextImpl: null });
  assert.equal(audio.enabled, false);
  assert.equal(audio.volume, 0.62);
  audio.setEnabled(true);
  audio.setVolume(0.4);
  assert.equal(storage.values.get("test-audio.enabled"), "1");
  assert.equal(storage.values.get("test-audio.volume"), "0.4");
});

test("tap, purchase and achievement effects schedule short low-volume tones", () => {
  const fake = fakeAudioContext();
  const audio = createAudioFeedback({ AudioContextImpl: fake.AudioContextImpl, defaultVolume: 0.5 });
  assert.equal(audio.play("tap"), true);
  assert.equal(fake.instance.oscillators.length, 1);
  assert.equal(fake.instance.oscillators[0].frequency.events[0].value, 620);
  assert.ok(fake.instance.oscillators[0].stopTime - fake.instance.oscillators[0].startTime < 0.1);

  assert.equal(audio.play("purchase"), true);
  assert.equal(fake.instance.oscillators.length, 3);
  assert.ok(fake.instance.gains.every(node => node.gain.events.some(event => event.value <= 0.11)));
  assert.equal(audio.play("achievement"), true);
  assert.equal(fake.instance.oscillators.length, 6);
});

test("disabled or zero-volume audio never creates audible nodes", () => {
  const fake = fakeAudioContext();
  const audio = createAudioFeedback({ AudioContextImpl: fake.AudioContextImpl });
  audio.setEnabled(false);
  assert.equal(audio.play("tap"), false);
  assert.equal(fake.instance, undefined);
  audio.setEnabled(true);
  audio.setVolume(0);
  assert.equal(audio.play("purchase"), false);
  assert.equal(fake.instance, undefined);
});

test("volume is clamped and unavailable Web Audio is a safe no-op", async () => {
  const audio = createAudioFeedback({ AudioContextImpl: null });
  assert.equal(audio.setVolume(5), 1);
  assert.equal(audio.setVolume(-1), 0);
  assert.equal(await audio.unlock(), false);
  assert.equal(audio.play("tap"), false);
  assert.equal(audio.play("unknown"), false);
});

test("the first user gesture can resume a suspended audio context", async () => {
  const fake = fakeAudioContext("suspended");
  const audio = createAudioFeedback({ AudioContextImpl: fake.AudioContextImpl });
  assert.equal(await audio.unlock(), true);
  assert.equal(fake.instance.resumeCalls, 1);
  assert.equal(audio.play("tap"), true);
  assert.equal(fake.instance.oscillators.length, 1);
});
