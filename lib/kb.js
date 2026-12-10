// lib/kb.js — offline intent matcher and canned answers. This is the safety net
// when the AI Gateway is unreachable, so the chat widget and the phone line still
// answer correctly. Rules are ordered; the first match wins. Everything here
// agrees with lib/facts.js (prepaid, no free trial, no "no credit card" claim).

import { CONTACT_EMAIL } from './facts.js';

export const INTENTS = [
  { id: 'emergency', re: /\b(911|988|nine[\s-]*(one|1)[\s-]*(one|1)|nine[\s-]*eight[\s-]*eight|emergenc\w*|ambulanc\w*|suicid\w*|kill (myself|himself|herself)|hurt (myself|himself|herself)|end (my|his|her) life|overdos\w*|hear(t)? attack|stroke|can'?t breathe|chest pain|bleeding|on fire|fire department|police)\b/i },
  { id: 'human', re: /\b(human|real person|live (agent|person)|representative|operator|manager|supervisor|transfer me|(speak|talk)(ing)? (to|with) (a |an |some ?one|any ?one|your|the))\b/i },
  { id: 'cancel', re: /\b(cancel\w*|unsubscribe|close (my |the )?account|delete (my |the )?account|terminate)\b/i },
  { id: 'refund', re: /\b(refunds?|money back|chargeback|dispute (a |the )?charge)\b/i },
  { id: 'billing', re: /\b(invoices?|receipts?|charged|double charge|billing|payment (failed|issue|problem|declined)|card (was )?declined)\b/i },
  { id: 'trial', re: /\b(free trial|free minutes|try (it )?(for )?free|trial|is it free|any free|free plan|demo)\b/i },
  { id: 'pricing', re: /\b(price|prices|pricing|costs?|how much|plans?|tiers?|scout|commander|command hq|hq plan|per month|monthly|overage|per minute|subscription|\$\s?\d+)/i },
  { id: 'setup', re: /\b(set ?up|install\w*|get(ting)? started|deploy\w*|onboard\w*|sign ?(ing)? ?up|launch|configure|go live|how (do|can) i (start|begin|use))\b/i },
  { id: 'phone', re: /\b(phone|number|twilio|inbound|outbound|forward\w*|sip|call (routing|forwarding)|sms|text messages?)\b/i },
  { id: 'integrations', re: /\b(integrat\w*|crm|salesforce|hubspot|zendesk|intercom|zapier|webhooks?|api|helpdesk)\b/i },
  { id: 'whatis', re: /\b(what (is|are|does) squadron|what do you (do|sell)|what is this|tell me (more )?about (squadron|your (product|company|service)))\b/i },
  { id: 'agents', re: /\b(agents?|voices?|personalit\w*|roster|alex|luna|wren|vera|atlas|echo|lyra|rex|iris|leo|nova|cruz|jade|orion|sage|river|felix|zoe|marcus|blaze|kai|priya|maya|sam)\b/i },
  { id: 'security', re: /\b(secur\w*|gdpr|soc ?2|complian\w*|privacy|encrypt\w*|hipaa|record\w*|data)\b/i },
  { id: 'latency', re: /\b(latency|fast|slow|lag|delay|response time|how quick\w*)\b/i },
  { id: 'hours', re: /\b(hours|open|available|24\/7|24-7|business hours|holiday)\b/i },
  { id: 'bye', re: /\b(bye|goodbye|that('?s| is) (all|it)|nothing else|i'?m (good|done)|no thanks|have a good (day|one))\b/i },
  { id: 'thanks', re: /\b(thanks|thank you|thank|appreciate\w*|cheers)\b/i },
  { id: 'greeting', re: /^\s*(?:(?:um+|uh+|so|yeah|okay(?: so)?|like|well)\s+)*(hi|hello|hey|howdy|yo|sup|good (morning|afternoon|evening))\b[\s\S]{0,16}$/i },
];

export function classify(text) {
  const t = String(text || '').slice(0, 500);
  for (const it of INTENTS) if (it.re.test(t)) return it.id;
  return 'unknown';
}

// action: 'continue' | 'escalate' | 'end'
const A = {
  emergency: {
    action: 'continue',
    chat: `If this is an emergency, please stop here and call **911** now (or **988** for a crisis line). Squadron is not an emergency service. If I misread you, tell me what you need.`,
    phone: `If this is an emergency, please hang up and dial nine one one right now, or nine eight eight for a crisis line. Squadron is not an emergency service. If I misheard you, tell me what you need.`,
  },
  human: {
    action: 'escalate',
    chat: `Of course. Email **${CONTACT_EMAIL}** and a person will pick it up. Anything I can note for them first?`,
    phone: `Of course. Let me get a person for you.`,
  },
  cancel: {
    action: 'escalate',
    chat: `Sorry to hear that. Plans are prepaid and never renew by themselves, so there's nothing to cancel on a schedule. If you want your account closed, email **${CONTACT_EMAIL}** and the team will handle it.`,
    phone: `I'm sorry to hear that. Plans are prepaid and don't renew on their own, so nothing is charged automatically. To close an account, I'll connect you with the team.`,
  },
  refund: {
    action: 'escalate',
    chat: `Per our Terms of Use, payments are final and non-refundable, including unused minutes. If something went wrong with your account, email **${CONTACT_EMAIL}** and the team will review it.`,
    phone: `Under our terms, payments are final and non-refundable. If something went wrong on your account, I'll connect you with the team to review it.`,
  },
  billing: {
    action: 'escalate',
    chat: `I can't see account or payment records from here. Email **${CONTACT_EMAIL}** with the invoice or charge and the team will sort it out. Plans are prepaid and invoiced per 30-day period.`,
    phone: `I can't see account or payment records on this line. I'll connect you with the team, who can look at the invoice or charge.`,
  },
  trial: {
    action: 'continue',
    chat: `There's no free trial or free minutes, and plans are prepaid. What is free: you can talk to me and preview all 24 agent voices right here on squadron.tel, no signup. Plans start at **$99/month**.`,
    phone: `There's no free trial, and plans are prepaid. But you can try our agents free on squadron dot tel, no signup. Plans start at ninety-nine dollars a month.`,
  },
  pricing: {
    action: 'continue',
    chat: `**Scout** is $99/month (250 voice minutes, up to 3 agents). **Commander** is $299/month (1,000 minutes, up to 12 agents, API access). **Command HQ** is $799/month (unlimited minutes, all 24 agents, white-label). Extra voice minutes are $0.04 each. Plans are prepaid for 30 days and never renew automatically.`,
    phone: `Scout is ninety-nine dollars a month with two hundred fifty voice minutes and three agents. Commander is two ninety-nine with a thousand minutes and API access. Command HQ is seven ninety-nine, unlimited. Which volume are you expecting?`,
  },
  setup: {
    action: 'continue',
    chat: `Setup takes about five minutes:\n1. Sign up at squadron.tel/deploy\n2. Upload FAQs, PDFs or URLs\n3. Pick agent voices and escalation rules\n4. Deploy, and your phone number goes live\n\nWant help with any step?`,
    phone: `Setup takes about five minutes. You sign up at squadron dot tel slash deploy, upload your FAQs, pick your agent voices, and deploy. Want me to walk through a step?`,
  },
  phone: {
    action: 'continue',
    chat: `Phone support runs on **Twilio**. You get a provisioned number, or you can forward your existing line, and outbound calling is available through the API. Every call starts with a notice that it's answered by an AI and recorded.`,
    phone: `Phone support runs on Twilio. You get a number from us or forward your own line. Every call opens with a notice that it's answered by an AI and recorded.`,
  },
  integrations: {
    action: 'continue',
    chat: `Squadron connects to **Salesforce, HubSpot, Zendesk, Intercom** and **Zapier**. The REST API and webhooks come with Commander and above.`,
    phone: `Squadron connects to Salesforce, HubSpot, Zendesk, Intercom and Zapier. The API and webhooks come with Commander and above.`,
  },
  whatis: {
    action: 'continue',
    chat: `Squadron deploys AI voice and chat agents that answer your customers, each with its own voice and personality, and hands off to your team when needed. Want pricing, setup, or a voice preview?`,
    phone: `Squadron runs AI voice and chat agents that answer your customers, and hand off to your team when needed. Want to hear about pricing or setup?`,
  },
  agents: {
    action: 'continue',
    chat: `There are **24 agents**, each with its own voice and specialty, like triage, billing, scheduling and after-hours cover. You can preview any of them on the homepage, and you can mix them across your stack.`,
    phone: `There are twenty-four agents, each with their own voice and specialty. You can preview them all on squadron dot tel.`,
  },
  security: {
    action: 'continue',
    chat: `Traffic is encrypted in transit and calls begin with an AI and recording notice. We haven't completed a SOC 2 audit. Details are in the Privacy Policy at squadron.tel/privacy.`,
    phone: `Traffic is encrypted in transit, and every call opens with an AI and recording notice. We haven't completed a SOC 2 audit yet. Details are in the privacy policy on our site.`,
  },
  latency: {
    action: 'continue',
    chat: `Agents are built to respond quickly, but we don't guarantee a specific latency. The best test is to talk to me, or any agent voice, on squadron.tel.`,
    phone: `Agents are built to answer quickly, but we don't promise a specific response time. You're hearing it live right now.`,
  },
  hours: {
    action: 'continue',
    chat: `The AI agents answer around the clock. For a human on our team, email **${CONTACT_EMAIL}**.`,
    phone: `The AI agents answer around the clock. For a person on our team, I can take your details.`,
  },
  greeting: {
    action: 'continue',
    chat: `Hey! I'm **Alex**, an AI agent at Squadron. Ask me about pricing, setup, agent voices or integrations.`,
    phone: `Hi there! I'm Alex, an AI agent at Squadron. What can I help you with?`,
  },
  thanks: { action: 'continue', chat: `Anytime! Anything else I can help with?`, phone: `Anytime. Anything else I can help with?` },
  bye: { action: 'end', chat: `Thanks for stopping by. I'm here whenever you need me.`, phone: `Thanks for calling Squadron. Take care.` },
  unknown: {
    action: 'continue',
    chat: `I want to get that right. Is your question about pricing, setup, the agent voices, integrations or something else? You can also email **${CONTACT_EMAIL}**.`,
    phone: `I want to get that right. Is this about pricing, setup, the agents, or something else?`,
  },
};

export function kbReply(text, mode = 'chat') {
  const id = classify(text);
  const a = A[id] || A.unknown;
  return { intent: id, text: mode === 'chat' ? a.chat : a.phone, action: a.action };
}
