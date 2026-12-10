// /api/health.js — what is live on this deployment (no secrets, no spend).
import { gwToken } from '../lib/gateway.js';
import { escalationNumber } from '../lib/twilio.js';
import { sinksConfigured } from './signup.js';

export default function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    ok: true,
    gatewayCredential: Boolean(gwToken(req)),
    brain: process.env.SQ_MODEL || 'anthropic/claude-haiku-5.5',
    anthropicDirectKey: Boolean(process.env.ANTHROPIC_API_KEY),
    realtimeSpeechToSpeech: Boolean(process.env.OPENAI_API_KEY),
    twilioSignatureCheck: Boolean(process.env.TWILIO_AUTH_TOKEN),
    escalationNumberConfigured: Boolean(escalationNumber()),
    // true when a plan request can notify a person (email or webhook); false means requests only reach the logs
    signupNotifications: Object.values(sinksConfigured()).some(Boolean),
  });
}
