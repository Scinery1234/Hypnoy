# Hypnoy — Hypnotic Voice

A standalone AI tool that **generates** a fully timed hypnosis script from a prompt
and **speaks** it aloud with deliberate timing, tone, and pause.

- **Generate** — `POST /api/hypnosis` calls Claude (`claude-opus-4-8`) with structured
  output and returns a four-phase, timed script (induction → deepener → therapeutic →
  emergence). Each line carries an explicit `pauseAfterMs`.
- **Speak** — `POST /api/tts` speaks each line with **ElevenLabs** (or OpenAI when no
  ElevenLabs key is set), with per-line highlighting, play/pause/resume, a progress
  bar, and a voice picker. A slow-pulsing amber orb breathes faster during playback.
- **Background music** — optional looping ambience with its own volume. Off by default.

## Stack

- Vite + React 19 (single page, no router)
- Tailwind CSS v4
- Vercel serverless functions: `api/hypnosis` (script), `api/tts` (speech) and
  `api/voices` (voice list)

## Local development

```bash
npm install
cp .env.example .env        # then put your API keys in .env
npm run dev:vercel          # runs Vite + the /api functions together (needs `vercel` CLI)
```

> Plain `npm run dev` serves the UI but NOT the `/api` functions — voices and generation
> will fail until you run under `vercel dev` (or deploy). Install the CLI with
> `npm i -g vercel` if you don't have it.

## Deploy

### Option A — one-shot script

With the `gh` and `vercel` CLIs installed and logged in:

```bash
./deploy-hypnoy.sh
```

It creates a private GitHub repo `Hypnoy`, links/creates a Vercel project, prompts
for your Anthropic key (hidden), sets it for Production + Preview, and deploys to prod.

> ⚠️ The script runs `rm -rf .git && git init` in this folder — run it only on this
> standalone copy, not inside another repo you want to keep.

### Option B — Vercel dashboard

1. Push this folder to a new GitHub repo.
2. Import it in Vercel (framework auto-detects as Vite).
3. Set `ANTHROPIC_API_KEY` and `ELEVENLABS_API_KEY` in **Settings → Environment
   Variables** (Production + Preview).
4. Deploy. Environment variable changes only apply to new deployments.

## Voices

With `ELEVENLABS_API_KEY` set, the picker offers the ElevenLabs voices in
`lib/voices.js`. Without it, the app uses the OpenAI voices (`OPENAI_API_KEY`).

- **Plan:** the built-in voices come from ElevenLabs' Voice Library, which the API only
  allows on a paid plan. A free key gets "This voice is unavailable right now".
- **Key permissions:** the key only needs *Text to Speech* access. Set a credit limit on
  it, because `/api/tts` is public and only lightly rate limited.
- **Choosing your own voices:** set `ELEVENLABS_VOICES` to a comma-separated list of
  `voiceId:Name:Description`. It replaces the built-in list, and the first voice is the
  default. Anyone using the site can speak with a listed voice, so think before listing a
  clone of a real person.
- **Avoid ElevenLabs "Default" voices** (George, Sarah, Lily, Brian…). ElevenLabs retires
  those IDs on 31 December 2026. The built-in list uses their permanent "Infinity" voices.

## Background music

Built into `public/music/` by `scripts/generate-music.py` (needs Python with numpy, and
ffmpeg) and listed in `src/lib/backgroundMusic.js`.

- **Piano, Kalimba** — loops cut from "Deep Relaxation" and "Kalimba Relaxation Music" by
  Kevin MacLeod ([incompetech.com](https://incompetech.com)), licensed under
  [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Free for commercial use, but
  the credit shown under the picker is required, so keep it.
- **Drift, Ocean, Rain** — original to this project, synthesised with no samples.

## API contract

**Request** `POST /api/hypnosis`

```json
{ "prompt": "string (3–600 chars)", "durationMinutes": 5, "tone": "gentle" }
```

`durationMinutes` ∈ {5, 10, 20} (default 10). `tone` ∈ {gentle, authoritative, warm} (default gentle).

**Response** `200`

```json
{ "script": {
  "title": "string", "intention": "string", "durationMinutes": 10,
  "phases": [ { "name": "induction", "label": "Induction",
    "segments": [ { "text": "string", "pauseAfterMs": 2000 } ] } ]
} }
```

Errors: `400` invalid input · `422` model declined · `500` missing key / unexpected · `502` model/output failure.

**Request** `GET /api/voices` → `{ "voices": [ { "id": "string", "label": "string", "desc": "string" } ] }`

**Request** `POST /api/tts` → `200 audio/mpeg`

```json
{ "text": "string (1–1000 chars)", "voice": "id from /api/voices",
  "previousText": "optional", "nextText": "optional" }
```

Errors: `400` invalid input or unlisted voice · `429` busy or rate limited · `500` missing key / unexpected · `502` provider failure · `503` out of credits or voice unavailable.
