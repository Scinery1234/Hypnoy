const CC_BY_KEVIN_MACLEOD = {
  by: 'Kevin MacLeod',
  source: 'https://incompetech.com',
  license: 'CC BY 4.0',
  licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
};

/**
 * Optional background music, built by scripts/generate-music.py. Tracks with a
 * `credit` are Creative Commons recordings, whose licence requires showing it.
 * The rest are original to this project.
 */
export const MUSIC_TRACKS = [
  {
    id: 'piano',
    label: 'Piano',
    desc: 'Slow piano & harp',
    loopSeconds: 180,
    credit: { title: 'Deep Relaxation', ...CC_BY_KEVIN_MACLEOD },
  },
  {
    id: 'kalimba',
    label: 'Kalimba',
    desc: 'Gentle plucks',
    loopSeconds: 180,
    credit: { title: 'Kalimba Relaxation Music', ...CC_BY_KEVIN_MACLEOD },
  },
  { id: 'drift', label: 'Drift', desc: 'Warm slow chords', loopSeconds: 96 },
  { id: 'ocean', label: 'Ocean', desc: 'Slow waves', loopSeconds: 96 },
  { id: 'rain', label: 'Rain', desc: 'Soft & steady', loopSeconds: 96 },
];

// Each file is one loop with 1s of the same signal on either side, so looping
// anywhere inside it is seamless.
const LOOP_START_S = 0.5;

const FADE_IN_S = 4;
const PAUSE_FADE_S = 0.6;

function ramp(ctx, param, value, seconds) {
  const now = ctx.currentTime;
  param.cancelScheduledValues(now);
  param.setValueAtTime(param.value, now);
  param.linearRampToValueAtTime(value, now + seconds);
}

/**
 * Plays one looping track at a time, crossfading between them.
 *
 * Web Audio is used rather than an <audio> element because iOS ignores
 * element volume, and because looping an MP3 element leaves an audible gap.
 */
export function createBackgroundMusic() {
  let ctx = null;
  let output = null; // listener volume
  let transport = null; // fades for pause and resume
  let currentId = null;
  const sounding = new Set(); // { source, gain }, including tracks still fading out
  let volume = 0.4;
  let requestId = 0; // the latest play/stop wins over a slow download
  let suspendTimer = null;

  // Loudness is roughly the square of amplitude, so this makes the slider feel even.
  const gainFor = (v) => v * v;

  function fadeOutAll(seconds) {
    currentId = null;
    for (const { source, gain } of sounding) {
      ramp(ctx, gain.gain, 0, seconds);
      source.stop(ctx.currentTime + seconds + 0.05);
    }
  }

  return {
    /** Call inside a click handler, or browsers keep the audio muted. */
    unlock() {
      if (!ctx) {
        ctx = new (window.AudioContext || window.webkitAudioContext)();
        transport = ctx.createGain();
        output = ctx.createGain();
        output.gain.value = gainFor(volume);
        transport.connect(output).connect(ctx.destination);
      }
      this.resume();
    },

    async play(track) {
      const request = ++requestId;
      if (!ctx || currentId === track.id) return;

      let buffer;
      try {
        const res = await fetch(`/music/${track.id}.mp3`);
        if (!res.ok) throw new Error(`Could not load the ${track.id} track`);
        buffer = await ctx.decodeAudioData(await res.arrayBuffer());
      } catch (err) {
        if (request === requestId) throw err;
      }
      if (request !== requestId) return; // changed or stopped while loading

      fadeOutAll(FADE_IN_S);
      const source = ctx.createBufferSource();
      const gain = ctx.createGain();
      source.buffer = buffer;
      source.loop = true;
      source.loopStart = LOOP_START_S;
      source.loopEnd = LOOP_START_S + track.loopSeconds;
      gain.gain.value = 0;
      source.connect(gain).connect(transport);
      source.start(0, LOOP_START_S);
      ramp(ctx, gain.gain, 1, FADE_IN_S);
      const entry = { source, gain };
      source.onended = () => sounding.delete(entry);
      sounding.add(entry);
      currentId = track.id;
    },

    pause() {
      if (!ctx) return;
      ramp(ctx, transport.gain, 0, PAUSE_FADE_S);
      clearTimeout(suspendTimer);
      suspendTimer = setTimeout(() => ctx?.suspend(), PAUSE_FADE_S * 1000 + 50);
    },

    resume() {
      if (!ctx) return;
      clearTimeout(suspendTimer);
      ctx.resume();
      ramp(ctx, transport.gain, 1, PAUSE_FADE_S);
    },

    stop(fadeSeconds) {
      requestId += 1;
      if (ctx) fadeOutAll(fadeSeconds);
    },

    setVolume(value) {
      volume = value;
      if (ctx) ramp(ctx, output.gain, gainFor(value), 0.1);
    },

    close() {
      requestId += 1;
      clearTimeout(suspendTimer);
      ctx?.close();
      ctx = null;
      currentId = null;
      sounding.clear();
    },
  };
}
