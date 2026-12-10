// lib/facts.js — single source of truth for what Squadron's agents may say.
// Chat, phone and the live voice demo all build their prompts from this file,
// and tests/uxt.mjs checks the website copy against it.

export const CONTACT_EMAIL = 'info@squadron.tel';

export const PLANS = [
  { id: 'scout', name: 'Scout', price: 99, minutes: '250', agents: '3 agents', extra: 'voice and chat' },
  { id: 'commander', name: 'Commander', price: 299, minutes: '1,000', agents: '12 agents', extra: 'API access, REST API and webhooks' },
  { id: 'hq', name: 'Command HQ', price: 799, minutes: 'unlimited', agents: 'all 24 agents', extra: 'white-label' },
];
export const OVERAGE_PER_MIN = 0.04;

// Plain-text fact sheet injected into every prompt.
export const FACTS = `SQUADRON FACT SHEET (the only facts you may state)
- Squadron sells AI voice, chat and phone support agents, each with a distinct voice and personality. 24 agents in the roster.
- Plans: Scout $99/month (250 voice minutes, up to 3 agents). Commander $299/month (1,000 voice minutes, up to 12 agents, API access). Command HQ $799/month (unlimited minutes, all 24 agents, white-label). Voice minutes beyond a plan's allowance are $0.04 per minute.
- Payment: plans are prepaid. Each plan buys a 30-day service period. Pay by card (Stripe) or bank wire. Nothing renews or charges automatically; an invoice is sent before a period ends. Payments are final and non-refundable, per the Terms of Use (squadron.tel/terms).
- There is no free trial and no free minutes. What is free: talking to Alex on squadron.tel and previewing any of the 24 agent voices needs no signup and no card. Never say "no credit card required" about buying a plan.
- Setup takes about five minutes: sign up at squadron.tel/deploy, upload FAQs, PDFs or URLs (or connect a helpdesk), pick agent voices, set escalation rules, deploy. A phone number is provisioned, or you forward your own line.
- Channels: phone calls, web chat widget (one script tag and a key), SMS. Phone runs on Twilio.
- Escalation: agents hand off to a human on request, on frustration or when out of scope, with a transcript handoff note.
- Every call begins with a notice that it is answered by an AI and is recorded. Customers are responsible for call-recording and consent laws (TCPA etc.).
- Integrations: Salesforce, HubSpot, Zendesk, Intercom, Zapier. REST API and webhooks on Commander and above.
- Not an emergency service: never for 911, 988 or medical, fire or police emergencies.
- Squadron has not completed a SOC 2 audit and gives no uptime, latency or accuracy guarantee (no SLA unless signed in writing). Traffic is encrypted in transit. See squadron.tel/privacy.
- Contact: ${CONTACT_EMAIL}.`;

// Claims that must never appear in site copy or agent replies.
export const FORBIDDEN_CLAIMS = [
  /no credit card/i,
  /no card (needed|required)/i,
  /first 250 (voice )?minutes (are )?free/i,
  /250 free (voice )?minutes/i,
  /\bDeploy Free\b/i,
  /SOC ?2[- ]?(certified|compliant|type)/i,
  /guarantee[sd]? (uptime|latency|accuracy)/i,
  /\b(0\.4 seconds|400 ?ms)\b/i,
  /retention team/i,
  /\bapp\.squadron\.tel\b|\bapp dot squadron\b/i,
];

// "free trial" is fine inside a denial or a question ("There is no free trial", "Is there a free
// trial?") and false anywhere else, so it is judged per sentence.
const NEGATION = /\b(no|not|never|without|isn'?t|aren'?t|don'?t|doesn'?t|won'?t|is there|are there|any)\b|\?/i;

// Returns the list of forbidden claims found in `text` (empty when clean).
export function falseClaims(text) {
  const t = String(text || '');
  const hits = [];
  for (const re of FORBIDDEN_CLAIMS) {
    const m = t.match(re);
    if (m) hits.push(m[0]);
  }
  for (const sentence of t.split(/(?<=[.!?\n])\s+/)) {
    if (/free trial/i.test(sentence) && !NEGATION.test(sentence)) hits.push('free trial');
  }
  return hits;
}
