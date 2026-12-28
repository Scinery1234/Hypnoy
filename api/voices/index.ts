import type { VercelRequest, VercelResponse } from '@vercel/node';
import { listVoices } from '../../lib/voices.js';

/** GET /api/voices — the voices this deployment can speak, best default first. */
export default function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET') {
    return res.status(405).json({ message: 'Method not allowed' });
  }
  const voices = listVoices().map(({ id, label, desc }) => ({ id, label, desc }));
  return res.status(200).json({ voices });
}
