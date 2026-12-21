/* =========================================================
   XO ARENA — SOUND CONTROLLER (js/sound.js)
   Synthesized Web Audio API cues (no broken external audio files)
   ========================================================= */

const SoundFX = (() => {
  let enabled = true;
  let ctx = null;

  function getContext() {
    if (!enabled) return null;
    if (!ctx && (window.AudioContext || window.webkitAudioContext)) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      ctx = new AudioCtx();
    }
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function tone(freq, duration = 0.09, type = 'sine', volume = 0.08, delay = 0) {
    const audio = getContext();
    if (!audio) return;
    const now = audio.currentTime + delay;
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(audio.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  return {
    isEnabled: () => enabled,
    toggle() {
      enabled = !enabled;
      if (enabled) this.click();
      return enabled;
    },
    click() {
      tone(520, 0.06, 'sine', 0.05);
    },
    moveX() {
      tone(587.33, 0.08, 'triangle', 0.08);
      tone(880, 0.09, 'sine', 0.05, 0.04);
    },
    moveO() {
      tone(440, 0.08, 'triangle', 0.08);
      tone(659.25, 0.09, 'sine', 0.05, 0.04);
    },
    win() {
      tone(523.25, 0.14, 'triangle', 0.09, 0);
      tone(659.25, 0.14, 'triangle', 0.09, 0.1);
      tone(783.99, 0.16, 'triangle', 0.09, 0.2);
      tone(1046.5, 0.26, 'sine', 0.1, 0.3);
    },
    draw() {
      tone(392, 0.14, 'sine', 0.07, 0);
      tone(349.23, 0.2, 'sine', 0.07, 0.14);
    },
    matchFound() {
      tone(660, 0.1, 'sine', 0.07, 0);
      tone(880, 0.16, 'sine', 0.08, 0.1);
    },
  };
})();
