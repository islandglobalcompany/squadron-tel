// /api/gather.js — one conversational turn of a phone call.
// Twilio transcribes the caller (SpeechResult); Claude writes the reply; Amazon Polly
// Generative voices speak it. If the gateway is down the offline knowledge base answers.
import { claude } from '../lib/gateway.js';
import { systemPrompt, parseReply } from '../lib/persona.js';
import { classify, kbReply } from '../lib/kb.js';
import { falseClaims } from '../lib/facts.js';
import { limited } from '../lib/rate.js';
import { decodeHistory, encodeHistory, handoff, hangup, listen, validSignature } from '../lib/twilio.js';

const XML = 'text/xml; charset=utf-8';
const MAX_SILENCE = 2;
const MAX_TURNS = 40;

export default async function handler(req, res) {
  res.setHeader('Content-Type', XML);
  res.setHeader('Cache-Control', 'no-store');
  if (!validSignature(req)) return res.status(403).send('<?xml version="1.0" encoding="UTF-8"?><Response><Reject/></Response>');

  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const q = req.query || {};
  const n = Math.max(0, Math.min(99, parseInt(q.n, 10) || 0));
  const h = String(q.h || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 2000);
  const history = decodeHistory(h);
  const callSid = String(body.CallSid || '').slice(0, 40);

  // Runaway-call guard (best effort).
  if (callSid && limited('call:' + callSid, MAX_TURNS, 30 * 60000)) {
    return res.status(200).send(hangup("We've been chatting a while. For anything else, please email info at squadron dot tel. Goodbye."));
  }

  const speech = String(body.SpeechResult || '').replace(/\s+/g, ' ').trim().slice(0, 400);
  const confidence = parseFloat(body.Confidence || '1');

  // No speech heard (silence): reprompt twice, then hand off cleanly.
  if (!speech || String(q.silence) === '1') {
    if (!speech) {
      if (n > MAX_SILENCE) return res.status(200).send(handoff("I'm not hearing anything on my end."));
      const line = n <= 1 ? "Sorry, I didn't catch that. What can I help you with?" : "I'm still here whenever you're ready. You can ask about pricing, setup, or our agents.";
      return res.status(200).send(listen(line, { h, n }));
    }
  }

  // Very low confidence on a short phrase: ask again instead of guessing or escalating.
  if (confidence < 0.35 && speech.length < 14) {
    if (n > MAX_SILENCE) return res.status(200).send(handoff("I'm having trouble hearing you."));
    return res.status(200).send(listen('Sorry, the line broke up for a second. Could you say that again?', { h, n: n + 1 }));
  }

  const messages = [];
  for (const [u, a] of history) {
    messages.push({ role: 'user', content: u }, { role: 'assistant', content: a });
  }
  messages.push({ role: 'user', content: speech });

  // Safety-critical intents never depend on the model: emergencies get the 911 line and
  // requests for a person always go to handoff, and "are you a person?" always gets the truthful answer.
  const early = classify(speech);
  let reply;
  if (early === 'emergency' || early === 'human' || early === 'are_you_ai') {
    const k = kbReply(speech, 'phone');
    reply = { text: k.text, action: k.action };
  } else try {
    const raw = await claude({ req, system: systemPrompt('phone'), messages, maxTokens: 110, temperature: 0.5, timeoutMs: 4800, retryEmpty: false });
    reply = parseReply(raw, 'phone');
    if (!reply.text) throw new Error('empty reply');
    const bad = falseClaims(reply.text);
    if (bad.length) throw new Error('reply made unsupported claims: ' + bad.join(', '));
  } catch (e) {
    console.error('[gather] gateway failed, using knowledge base:', e && e.message);
    const k = kbReply(speech, 'phone');
    reply = { text: k.text, action: k.action };
  }

  if (reply.action === 'escalate') return res.status(200).send(handoff(reply.text));
  if (reply.action === 'end') return res.status(200).send(hangup(reply.text));

  const nextH = encodeHistory([...history, [speech, reply.text]]);
  return res.status(200).send(listen(reply.text, { h: nextH, n: 0 }));
}
