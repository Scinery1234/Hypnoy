/**
 * The voices Hypnoy offers, and which provider speaks each one.
 *
 * ElevenLabs voices are used when ELEVENLABS_API_KEY is set; otherwise the app
 * falls back to the OpenAI voices.
 *
 * These are ElevenLabs "Infinity" voices, which have no expiry date. Avoid the
 * older "Default" voices (George, Sarah, Lily, Brian…): ElevenLabs retires
 * those IDs on 31 December 2026. Infinity voices live in the Voice Library, which
 * the API only allows on a paid ElevenLabs plan.
 *
 * @typedef {{ id: string, label: string, desc: string, provider: 'elevenlabs' | 'openai' }} Voice
 */

/** @type {Voice[]} */
const ELEVENLABS_VOICES = [
  { id: 'OZ0L6eISlOejga3XjDFt', label: 'Talia', desc: 'Warm, soft guide', provider: 'elevenlabs' },
  { id: '22N9cF8z0o7y23njdyaY', label: 'Florence', desc: 'Atmospheric', provider: 'elevenlabs' },
  { id: 'gOupLcAkjEnguROwi4oS', label: 'Darian', desc: 'Warm & grounded', provider: 'elevenlabs' },
  { id: '8dEUmyPMdDdK91vboYih', label: 'Sawyer', desc: 'Midnight storyteller', provider: 'elevenlabs' },
  { id: '6WwXjDDEMyNmFG95zycZ', label: 'Eldrin', desc: 'British baritone', provider: 'elevenlabs' },
  { id: 'jSuBIjxMKhqIfb0wCK1F', label: 'Baxter', desc: 'Calm Australian', provider: 'elevenlabs' },
];

/** @type {Voice[]} */
const OPENAI_VOICES = [
  { id: 'nova', label: 'Nova', desc: 'Warm & clear', provider: 'openai' },
  { id: 'shimmer', label: 'Shimmer', desc: 'Soft & soothing', provider: 'openai' },
  { id: 'alloy', label: 'Alloy', desc: 'Neutral & calm', provider: 'openai' },
  { id: 'echo', label: 'Echo', desc: 'Deep & smooth', provider: 'openai' },
  { id: 'fable', label: 'Fable', desc: 'Expressive', provider: 'openai' },
  { id: 'onyx', label: 'Onyx', desc: 'Rich & grounded', provider: 'openai' },
];

/**
 * Parse ELEVENLABS_VOICES, e.g. "abc123:Maya:Soft & slow, def456:Theo".
 * Malformed entries are ignored.
 *
 * @param {string | undefined} raw
 * @returns {Voice[]}
 */
function parseCustomVoices(raw) {
  return (raw || '')
    .split(',')
    .map((entry) => entry.split(':').map((part) => part.trim()))
    .filter(([id, label]) => /^[A-Za-z0-9]{10,64}$/.test(id) && label)
    .map(([id, label, desc = '']) => ({ id, label, desc, provider: 'elevenlabs' }));
}

/** Voices shown in the picker, best default first. @returns {Voice[]} */
export function listVoices() {
  if (process.env.ELEVENLABS_API_KEY) {
    const custom = parseCustomVoices(process.env.ELEVENLABS_VOICES);
    return custom.length ? custom : ELEVENLABS_VOICES;
  }
  return process.env.OPENAI_API_KEY ? OPENAI_VOICES : [];
}

/**
 * Only listed voices can be spoken, so the public endpoint can't be used to
 * run arbitrary voices (or a private clone) on this account.
 *
 * @param {unknown} id
 * @returns {Voice | undefined}
 */
export function findVoice(id) {
  return listVoices().find((voice) => voice.id === id);
}
