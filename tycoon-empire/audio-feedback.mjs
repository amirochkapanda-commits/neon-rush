const SOUND_PATTERNS = Object.freeze({
  tap: Object.freeze([{ frequency: 620, duration: 0.055, gain: 0.2 }]),
  purchase: Object.freeze([
    { frequency: 520, duration: 0.075, gain: 0.19 },
    { frequency: 780, duration: 0.095, gain: 0.2, delay: 0.065 }
  ]),
  upgrade: Object.freeze([
    { frequency: 440, duration: 0.07, gain: 0.16 },
    { frequency: 660, duration: 0.08, gain: 0.18, delay: 0.06 }
  ]),
  reward: Object.freeze([
    { frequency: 587.33, duration: 0.09, gain: 0.17 },
    { frequency: 783.99, duration: 0.12, gain: 0.2, delay: 0.075 }
  ]),
  task: Object.freeze([
    { frequency: 523.25, duration: 0.07, gain: 0.15 },
    { frequency: 659.25, duration: 0.09, gain: 0.17, delay: 0.055 }
  ]),
  achievement: Object.freeze([
    { frequency: 523.25, duration: 0.08, gain: 0.16 },
    { frequency: 659.25, duration: 0.08, gain: 0.18, delay: 0.06 },
    { frequency: 783.99, duration: 0.14, gain: 0.2, delay: 0.12 }
  ]),
  unlock: Object.freeze([
    { frequency: 392, duration: 0.08, gain: 0.16 },
    { frequency: 587.33, duration: 0.1, gain: 0.18, delay: 0.07 }
  ])
});

function clampVolume(value, fallback = 0.35) {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? Math.min(1, Math.max(0, numeric)) : fallback;
}

export function createAudioFeedback({
  storage,
  storageKey = "tycoon_empire_audio_v1",
  AudioContextImpl = globalThis.AudioContext ?? globalThis.webkitAudioContext,
  defaultEnabled = true,
  defaultVolume = 0.35
} = {}) {
  let enabled = defaultEnabled === true;
  let volume = clampVolume(defaultVolume);
  let context = null;

  try {
    const savedEnabled = storage?.getItem?.(storageKey + ".enabled");
    if (savedEnabled === "0" || savedEnabled === "false") enabled = false;
    else if (savedEnabled === "1" || savedEnabled === "true") enabled = true;
    const savedVolume = storage?.getItem?.(storageKey + ".volume");
    if (savedVolume !== null && savedVolume !== undefined && savedVolume !== "") {
      volume = clampVolume(savedVolume, volume);
    }
  } catch {
    // Sound settings are optional and must never block game startup.
  }

  function persist(name, value) {
    try { storage?.setItem?.(storageKey + "." + name, String(value)); } catch {
      // The current session can still use the selected setting.
    }
  }

  function getContext() {
    if (!enabled || typeof AudioContextImpl !== "function") return null;
    if (context) return context;
    try {
      context = new AudioContextImpl();
      return context;
    } catch {
      return null;
    }
  }

  function unlock() {
    const audio = getContext();
    if (!audio) return Promise.resolve(false);
    if (audio.state !== "suspended" || typeof audio.resume !== "function") return Promise.resolve(true);
    try {
      return Promise.resolve(audio.resume()).then(() => true, () => false);
    } catch {
      return Promise.resolve(false);
    }
  }

  function schedulePattern(audio, pattern) {
    if (!enabled || volume <= 0 || !audio) return;
    const now = Number.isFinite(audio.currentTime) ? audio.currentTime : 0;
    for (const note of pattern) {
      try {
        const oscillator = audio.createOscillator();
        const amplifier = audio.createGain();
        const startAt = now + (Number(note.delay) || 0);
        const endAt = startAt + note.duration;
        const peak = Math.min(0.22, Math.max(0.0001, volume * note.gain));
        oscillator.type = "sine";
        oscillator.frequency.setValueAtTime(note.frequency, startAt);
        amplifier.gain.setValueAtTime(0.0001, startAt);
        amplifier.gain.linearRampToValueAtTime(peak, startAt + 0.008);
        amplifier.gain.linearRampToValueAtTime(0.0001, endAt);
        oscillator.connect(amplifier);
        amplifier.connect(audio.destination);
        oscillator.start(startAt);
        oscillator.stop(endAt + 0.012);
      } catch {
        // A missing or restricted audio feature must not affect gameplay.
      }
    }
  }

  return Object.freeze({
    get enabled() { return enabled; },
    get volume() { return volume; },
    setEnabled(value) {
      enabled = value === true;
      persist("enabled", enabled ? "1" : "0");
      return enabled;
    },
    setVolume(value) {
      volume = clampVolume(value);
      persist("volume", volume);
      return volume;
    },
    unlock,
    play(name) {
      const pattern = SOUND_PATTERNS[name];
      if (!enabled || volume <= 0 || !pattern) return false;
      const audio = getContext();
      if (!audio) return false;
      if (audio.state === "suspended" && typeof audio.resume === "function") {
        try {
          Promise.resolve(audio.resume()).then(() => schedulePattern(audio, pattern), () => {});
          return true;
        } catch {
          return false;
        }
      }
      schedulePattern(audio, pattern);
      return true;
    }
  });
}
