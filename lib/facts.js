// lib/facts.js — single source of truth for what Squadron's agents may say.
// Chat, phone and the live voice demo all build their prompts from this file, and
// tests/uxt.mjs and tests/onboarding.mjs check the website copy and every agent
// reply against it. Everything here must be true TODAY, in the repo and in practice:
// if a feature is not built, it is listed under NOT_OFFERED, never under "what you get".

export const CONTACT_EMAIL = 'info@squadron.tel';

// Plan quotas are Squadron's commercial terms. Feature claims live in FACTS below.
export const PLANS = [
  { id: 'scout', name: 'Scout', price: 99, minutes: '250', agents: '3 agents', chat: '1,000 chat conversations', numbers: '1 phone number' },
  { id: 'commander', name: 'Commander', price: 299, minutes: '1,000', agents: '12 agents', chat: 'unlimited chat conversations', numbers: '3 phone numbers' },
  { id: 'hq', name: 'Command HQ', price: 799, minutes: 'unlimited', agents: 'all 24 agents', chat: 'unlimited chat conversations', numbers: 'unlimited phone numbers' },
];
export const OVERAGE_PER_MIN = 0.04;

// Features that do not exist. Agents say so plainly instead of implying them.
export const NOT_OFFERED = ['customer dashboard', 'analytics', 'public API', 'webhooks', 'SMS', 'prebuilt Salesforce, HubSpot, Zendesk, Intercom or Zapier integrations', 'white-label', 'an SLA', 'a dedicated account manager', 'call transcripts or CSAT reports', 'booking into calendars or taking payments on a call'];

// Plain-text fact sheet injected into every prompt.
export const FACTS = `SQUADRON FACT SHEET (the only facts you may state)
- Squadron builds AI chat and voice support agents. The roster has 24 named agents, each with its own voice and personality. Anyone can hear any of the 24 voices and talk to Alex on squadron.tel with no signup and no card.
- Agents are AI and say so: each introduces itself as an AI agent and answers plainly if asked. They never claim to be human.
- What a customer gets today: (1) a chat widget, one script tag plus a key that Squadron issues, which answers only from the content the customer provides (FAQs, PDFs or help-page links, loaded by the Squadron team by hand), says it is an automated assistant and, when it cannot answer, points the visitor to a person by email; (2) voice agents on a phone line, built on Twilio and set up with the customer on request (a new number, or forwarding an existing line). Calls open with a notice that the caller is talking to an AI and that the call may be recorded.
- Setup is done by hand with the Squadron team, not self-serve. The customer requests a plan at squadron.tel/deploy; Squadron replies by email with next steps and an invoice for the first 30-day period. Squadron gives no setup time promise: the team confirms the timeline by email after the request.
- Plans: Scout $99 per 30 days (250 voice minutes, 1,000 chat conversations, up to 3 agents, 1 phone number). Commander $299 per 30 days (1,000 voice minutes, unlimited chat conversations, up to 12 agents, 3 phone numbers). Command HQ $799 per 30 days (unlimited voice minutes, unlimited chat conversations, all 24 agents, unlimited phone numbers). Voice minutes beyond a plan's allowance are $0.04 per minute. All plans include email support.
- Payment: plans are prepaid. Each plan buys a 30-day service period. Squadron emails the invoice; pay by card or bank wire. Nothing renews or charges automatically. Payments are final and non-refundable, per the Terms of Use (squadron.tel/terms). Submitting the form charges nothing.
- There is no free trial and no free minutes. What is free: talking to Alex and previewing the 24 voices on squadron.tel. Never say "no credit card required" about buying a plan.
- NOT offered today: ${NOT_OFFERED.join('; ')}. If asked about any of these, say plainly that Squadron does not offer it and point to ${CONTACT_EMAIL} for anything else. Never promise it is coming.
- Languages: Squadron publishes no list of supported languages. Never say a customer's agent or any voice supports a specific language, or that agents are multilingual; say no list is published and point to ${CONTACT_EMAIL}. (You may reply in the visitor's own language in this chat, but that is not a promise about a customer's agent.)
- Squadron does not show a response-time, uptime or accuracy number: there is no guarantee of any. Not an emergency service: never for 911, 988 or medical, fire or police emergencies.
- Squadron has not completed a SOC 2 audit and gives no SLA. Traffic is encrypted in transit. See squadron.tel/privacy.
- Contact: ${CONTACT_EMAIL}. A person reads it.`;

// Claims that must never appear in site copy or agent replies, anywhere.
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
  // Hosts that do not exist (no DNS): only squadron.tel itself is real.
  /\b(cdn|api|docs|status|dashboard)\.squadron\.tel\b/i,
  // Invented social proof.
  /trusted by\b[^.]{0,40}\b(teams|companies|brands|customers|businesses|organi[sz]ations)/i,
  /\bfortune\s?\d{2,4}\b/i,
  /\b(hundreds|thousands) of (teams|companies|customers|businesses)\b/i,
  /what teams are saying/i,
];

// Claims about features that are not built. A denial is fine ("we don't have a dashboard",
// "is there an API?"); an assertion is not, so these are judged per sentence like "free trial".
const NEGATION = /\b(no|not|never|without|isn'?t|aren'?t|don'?t|doesn'?t|won'?t|can'?t|cannot|is there|are there|do you|does it|can you|any)\b|\?/i;
export const UNSUPPORTED = [
  /\bdashboard\b/i,
  /\banalytics\b/i,
  /\bwebhooks?\b/i,
  /\b(rest(ful)? )?api\b(?! reference)/i,
  /\bsms\b|\btext messages?\b/i,
  /\b(salesforce|hubspot|zendesk|intercom|zapier)\b/i,
  /\bwhite[- ]?label/i,
  /\b(five|5|few|couple of) minutes\b|\bin minutes\b|\binstantly\b|\bwithin minutes\b/i,
  /\bSLA\b|\bdedicated (csm|account manager)\b|\bCSAT\b/i,
  /\btranscripts?\b|\btranscribed\b/i,
  /\b24\/7\b|\baround the clock\b/i,
  /\bhelpdesk\b/i,
  /\bunlimited (simultaneous|concurrent)\b/i,
  /\bescalation rules\b/i,
  // Language support is not published, so an agent may not promise it for customers' agents or voices.
  /\b(agents?|voices?|squadron|widget|phone line|callers?)\b[^.?!]*\b(speak|answer|respond|handle|support|serve|understand|talk)\w*\b[^.?!]*\b(spanish|french|german|portuguese|italian|chinese|mandarin|japanese|korean|arabic|hindi|multiple languages|many languages|other languages|any language|multilingual|bilingual)\b/i,
  /\bmulti-?lingual\b|\b\d+\+? languages\b/i,
  // Calendars and card payments on calls are not built.
  /\b(books?|booking|schedules?|scheduling)\b[^.?!]*\b(into|in|on|onto|to)\b[^.?!]*\bcalendars?\b/i,
  /\b(takes?|taking|accepts?|accepting|processe?s?|processing|collects?|collecting)\b[^.?!]*\bpayments?\b[^.?!]*\b(on|over|by|via|during)\b[^.?!]*\b(phone|calls?)\b/i,
];

// Returns the list of forbidden or unsupported claims found in `text` (empty when clean).
export function falseClaims(text, { legal = false } = {}) {
  const t = String(text || '');
  const hits = [];
  for (const re of FORBIDDEN_CLAIMS) {
    const m = t.match(re);
    if (m) hits.push(m[0]);
  }
  for (const sentence of t.split(/(?<=[.!?\n])\s+/)) {
    if (/free trial/i.test(sentence) && !NEGATION.test(sentence)) hits.push('free trial');
    if (legal || NEGATION.test(sentence)) continue; // contract text may name channels and records without promising a feature
    for (const re of UNSUPPORTED) {
      const m = sentence.match(re);
      if (m) hits.push(m[0]);
    }
  }
  return hits;
}
