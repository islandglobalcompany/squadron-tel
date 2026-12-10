// /api/voice.js — Twilio inbound voice webhook. Opens the call (AI + recording notice,
// required by our Terms) and starts listening. Replies come from /api/gather, which asks Claude.
import { listen } from '../lib/twilio.js';
import { validSignature } from '../lib/twilio.js';

export default function handler(req, res) {
  res.setHeader('Content-Type', 'text/xml; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  if (!validSignature(req)) return res.status(403).send('<?xml version="1.0" encoding="UTF-8"?><Response><Reject/></Response>');
  const greeting =
    "Hi, you've reached Squadron support. This call is answered by an AI and may be recorded. I'm Alex. What can I help you with today?";
  res.status(200).send(listen(greeting, { n: 0 }));
}
