const RETRY_DELAYS_MS = [800, 2000];
// Busy or briefly failing upstream. 503 means "won't work until something changes".
const RETRYABLE = new Set([429, 500, 502, 504]);

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Voices this deployment can speak, best default first.
 * @returns {Promise<{ id: string, label: string, desc: string }[]>}
 */
export async function fetchVoices() {
  const res = await fetch('/api/voices');
  if (!res.ok) throw new Error('Could not load voices.');
  const { voices } = await res.json();
  return voices;
}

/**
 * Speak one line. Rejects with a message that can be shown to the listener.
 *
 * @param {{ text: string, voice: string, previousText?: string, nextText?: string }} params
 * @returns {Promise<Blob>}
 */
export async function requestSpeech(params) {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch('/api/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    }).catch(() => null);

    if (res?.ok) return res.blob();

    const canRetry = !res || RETRYABLE.has(res.status);
    if (canRetry && attempt < RETRY_DELAYS_MS.length) {
      await wait(RETRY_DELAYS_MS[attempt]);
      continue;
    }

    const data = await res?.json().catch(() => null);
    throw new Error(
      data?.message || 'Could not load audio. Check your connection and try again.'
    );
  }
}
