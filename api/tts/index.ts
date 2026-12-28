import type { VercelRequest, VercelResponse } from '@vercel/node';
import OpenAI from 'openai';
import { rateLimit } from '../../lib/security.js';
import { findVoice } from '../../lib/voices.js';

/**
 * Speak one line of a session.
 * POST /api/tts
 * Body: { text: string, voice: string, previousText?: string, nextText?: string }
 *
 * Returns audio/mpeg. `voice` is an id from GET /api/voices. The neighbouring
 * lines are never spoken; ElevenLabs uses them to keep delivery consistent
 * between lines that are generated separately.
 */

export const config = { maxDuration: 30 };

// Each segment is one spoken sentence, so this is generous.
const MAX_TEXT_CHARS = 1000;
const MAX_CONTEXT_CHARS = 500;

// ElevenLabs recommends this model for the most stable long-form delivery.
const ELEVENLABS_MODEL = 'eleven_multilingual_v2';
// Steady and slow: high stability avoids mood swings between short lines.
const ELEVENLABS_VOICE_SETTINGS = {
  stability: 0.7,
  similarity_boost: 0.75,
  style: 0,
  use_speaker_boost: true,
  speed: 0.85,
};

/** A failure that is safe to show to the listener. */
class SpeechError extends Error {
  constructor(
    readonly status: number,
    message: string
  ) {
    super(message);
  }
}

type SpeechRequest = {
  text: string;
  voiceId: string;
  previousText?: string;
  nextText?: string;
};

async function speakWithElevenLabs({ text, voiceId, previousText, nextText }: SpeechRequest) {
  const response = await fetch(
    `https://api.elevenlabs.io/v1/text-to-speech/${voiceId}?output_format=mp3_44100_128`,
    {
      method: 'POST',
      headers: {
        'xi-api-key': process.env.ELEVENLABS_API_KEY as string,
        'Content-Type': 'application/json',
        Accept: 'audio/mpeg',
      },
      body: JSON.stringify({
        text,
        model_id: ELEVENLABS_MODEL,
        voice_settings: ELEVENLABS_VOICE_SETTINGS,
        previous_text: previousText,
        next_text: nextText,
      }),
    }
  );

  if (!response.ok) {
    const detail = await response.text();
    console.error('ElevenLabs TTS error:', response.status, detail.slice(0, 500));

    // An empty balance is `insufficient_credits` (402), or `quota_exceeded` when
    // the key's own credit limit is reached.
    if (/insufficient_credits|quota_exceeded/.test(detail)) {
      throw new SpeechError(503, 'The voice service is out of credits. Please try again later.');
    }
    if (response.status === 429) {
      throw new SpeechError(429, 'The voice service is busy. Please try again in a moment.');
    }
    if ([401, 402, 403, 404].includes(response.status)) {
      throw new SpeechError(503, 'This voice is unavailable right now. Please try another one.');
    }
    throw new SpeechError(502, 'The voice service had a problem. Please try again.');
  }

  return Buffer.from(await response.arrayBuffer());
}

async function speakWithOpenAI({ text, voiceId }: SpeechRequest) {
  const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
  const response = await client.audio.speech.create({
    model: 'tts-1-hd',
    voice: voiceId,
    input: text,
    response_format: 'mp3',
  });
  return Buffer.from(await response.arrayBuffer());
}

function contextLine(value: unknown, keep: 'start' | 'end') {
  if (typeof value !== 'string' || !value.trim()) return undefined;
  const line = value.trim();
  return keep === 'start' ? line.slice(0, MAX_CONTEXT_CHARS) : line.slice(-MAX_CONTEXT_CHARS);
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ message: 'Method not allowed' });
  }

  // A 20-minute session is a few hundred lines; this allows several an hour.
  if (!rateLimit(req, res, { max: 1000, windowMs: 60 * 60 * 1000, key: 'tts' })) return;

  if (!process.env.ELEVENLABS_API_KEY && !process.env.OPENAI_API_KEY) {
    return res
      .status(500)
      .json({ message: 'Server is missing ELEVENLABS_API_KEY (or OPENAI_API_KEY) configuration.' });
  }

  const body = (req.body ?? {}) as {
    text?: unknown;
    voice?: unknown;
    previousText?: unknown;
    nextText?: unknown;
  };

  const text = typeof body.text === 'string' ? body.text.trim() : '';
  if (!text) {
    return res.status(400).json({ message: 'text is required.' });
  }
  if (text.length > MAX_TEXT_CHARS) {
    return res.status(400).json({ message: `text too long (max ${MAX_TEXT_CHARS} chars).` });
  }

  const voice = findVoice(body.voice);
  if (!voice) {
    return res.status(400).json({ message: 'That voice is not available. Please pick another.' });
  }

  try {
    const speak = voice.provider === 'elevenlabs' ? speakWithElevenLabs : speakWithOpenAI;
    const audio = await speak({
      text,
      voiceId: voice.id,
      previousText: contextLine(body.previousText, 'end'),
      nextText: contextLine(body.nextText, 'start'),
    });
    res.setHeader('Content-Type', 'audio/mpeg');
    return res.status(200).send(audio);
  } catch (err) {
    if (err instanceof SpeechError) {
      return res.status(err.status).json({ message: err.message });
    }
    if (err instanceof OpenAI.APIError) {
      return res.status(502).json({ message: err.message });
    }
    console.error('TTS error:', err);
    return res.status(500).json({ message: 'Unexpected TTS error.' });
  }
}
