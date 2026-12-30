// api/_tenants.js — Squadron customers (tenants) for the embeddable chat widget.
//
// Each tenant has a PUBLISHABLE key (it ships in the customer's page, like a Stripe
// publishable key), the origins allowed to use it, and a fixed knowledge base.
// Squadron answers ONLY from that knowledge base and never invents facts: anything
// it cannot match goes to the fallback, which hands the visitor to a person.
//
// To add a customer: add an entry here, keep every fact traceable to the customer's own
// published pages, and add a test in tests/chat.test.mjs.

import { classify, kbReply } from '../lib/kb.js';
import { CONTACT_EMAIL } from '../lib/facts.js';

const station = {
  id: 'station',
  name: 'Station',
  origins: ['https://station.tel', 'https://www.station.tel'],
  bugs: true,
  theme: 'island90s', // same look and bug-report tools as the support chat on every other Island site
  ai: true, // when no entry below matches, Claude may answer, but only from the replies below (lib/tenantai.js)
  agent: { name: 'Alex', title: 'AI agent for Station' },
  greeting:
    "Hi, I'm Alex, an AI agent for Station, powered by Squadron. I can answer questions about how Station works, pricing, security and getting started, using what Station publishes on this site. For anything else, a person reads every email.",
  suggestions: ['How much does Station cost?', 'How does Station work?', 'Is my data secure?', 'Try the demo'],
  handoff: { label: 'Talk to a person', email: 'info@island.contact', subject: 'Station support' },
  fallback:
    "I don't have a verified answer to that, and I'd rather not guess. A person reads every email at [info@island.contact](mailto:info@island.contact), or use the Talk to a person button below.",
  kb: [
    {
      id: 'bot',
      patterns: [/\bare you (a |an )?(bot|ai|human|real|robot|person|alex)\b/, /\bwho am i (talking|speaking|chatting)\b/, /\b(chatgpt|gpt|llm)\b/],
      reply:
        "I'm Alex, an AI agent from Squadron, not a person. I answer from what Station publishes on this site and I don't make things up. When I can't answer, a person reads email at [info@island.contact](mailto:info@island.contact).",
    },
    // What Station's own pages list under "Coming, not live yet". Asked about plainly, these get a plain "not yet".
    {
      id: 'freight_booking',
      patterns: [/\bfreight\b[^.?!]*\b(book|booking|carrier|carriers|api|apis|tender|dispatch)\b/, /\b(book|booking|tender|dispatch)\b[^.?!]*\b(freight|carrier|carriers|shipments?|loads?|trucks?)\b/, /\bcarrier (api|apis|integration|integrations)\b/],
      reply:
        "**Not yet.** Booking freight through carrier APIs is on Station's roadmap and isn't live. Today Station compares quotes on total landed cost, which includes freight, and flags loads that can ship together, but it doesn't book carriers. [How it works](/how-it-works)",
    },
    {
      id: 'erp_writeback',
      patterns: [/\bwrite.?backs?\b/, /\b(write|writes|writing|push|pushes|pushing|sync|syncs|post|posts|posting)\b[^.?!]*\b(back|into)\b[^.?!]*\b(erp|netsuite|quickbooks|sap|xero|accounting)\b/, /\b(orders?|receipts?)\b[^.?!]*\bback to\b[^.?!]*\b(erp|system|systems)\b/],
      reply:
        "**Not yet.** Station reads your ERP and accounting data but doesn't write back to it. Writing orders and receipts back to your ERP is on the roadmap and isn't live. You can start today with a CSV or Excel export. [How it works](/how-it-works)",
    },
    {
      id: 'new_suppliers',
      patterns: [/\b(find|finding|discover|discovery|source|sourcing|search)\b[^.?!]*\b(new|other|more|different)\b[^.?!]*\b(suppliers?|vendors?)\b/, /\b(supplier|vendor) (discovery|marketplace|network)\b/, /\bmarketplace\b/],
      reply:
        "**Not yet.** Finding new suppliers beyond your own network is on the roadmap and isn't live. Today quotes come only from suppliers you add, and there is no marketplace. [How it works](/how-it-works)",
    },
    {
      id: 'roadmap',
      patterns: [/\b(roadmap|coming soon|not live|not yet|planned|upcoming|phase 2)\b/, /\b(isn'?t|aren'?t|is not|are not|not) (live|available|ready|built|supported) yet\b/, /\bwhat('s| is| does)[^.?!]*\b(missing|not (live|available|supported)|doesn'?t (do|have|support))\b/, /\bwhat (can'?t|doesn'?t|won'?t)\b/],
      reply:
        "Three things are on the roadmap and not live yet: freight booking through carrier APIs, writing orders and receipts back to your ERP, and finding new suppliers beyond your own network. Station never moves money, in any phase. [How it works](/how-it-works)",
    },
    {
      id: 'pricing',
      patterns: [/\b(price|prices|pricing|cost|costs|fee|fees|charge|charges|how much|rates?)\b/, /\b20\s?(%|percent)\b/, /\b(subscription|per month|monthly|per seat|seats?|set.?up fee|minimum|platform fee)\b/],
      reply:
        "Station charges **20% of confirmed savings** and nothing else: no platform fee, no seat fees, no setup fee, no per-order fee, and no minimum or minimum term. A saving is confirmed only once it shows up in an invoice, credit memo or payment, and a month with no confirmed savings costs nothing. [Pricing](/pricing)",
    },
    {
      id: 'billing',
      patterns: [/\b(invoice|invoices|statement|statements|dispute|disputes|disputed|billed|billing|bill|wire|reversed|reverse|credit memo|refund)\b/, /\bhow (do|will) (i|you) pay\b/, /\bpay (you|station)\b/],
      reply:
        "Once a month you get one statement listing every billed saving with its evidence. It opens for a **3-day review**: dispute any line and it is removed and never billed. If a billed saving is later reversed, the fee for it is credited on your next invoice. You pay by bank wire, and Station does not store payment details. [Pricing FAQ](/pricing)",
    },
    {
      id: 'confirmed',
      patterns: [/\b(confirmed|potential|projected|avoided|verified|verify|ledger)\b/, /\bsavings? (count|counted|calculated|measured)\b/, /\bhow do you (measure|count|verify)\b/],
      reply:
        "Only **confirmed** savings are billed: verified against an invoice, credit memo or payment. Potential savings (found but not acted on), projected savings (committed but not yet on an invoice), avoided cost and automation estimates are shown to you but never billed. [Pricing](/pricing)",
    },
    {
      id: 'cancel',
      patterns: [/\b(cancel|cancellation|terminate|quit|stop using|leave|contract|lock.?in|term)\b/],
      reply:
        "You can cancel at any time. Fees already earned on confirmed savings up to the cancellation date are billed on the final invoice, and nothing more. There is no minimum term. [Pricing FAQ](/pricing)",
    },
    {
      id: 'money',
      patterns: [/\b(move|moves|moving) money\b/, /\bpay (my )?suppliers?\b/, /\bpayments?\b/, /\bbank details\b/, /\b(spend|spending) (my|our) money\b/, /\b(transfer|wire) (money|funds)\b/],
      reply:
        "Station never moves money. It prepares orders and sends approved purchase orders to your suppliers, but you pay suppliers in your own systems. Payment execution is denied by Station's policy engine in every phase, and any change to a supplier's bank details always needs a person to verify it. [Security](/security)",
    },
    {
      id: 'demo',
      patterns: [/\b(demo|sandbox|sample|example|preview|look around|see it|test it|screenshots?)\b/],
      reply:
        "The demo needs no sign-up: [open the demo](/demo). It runs on Northstar Industries, a made-up manufacturer with a year of fictional orders, invoices and shipments, so you can see the dashboard, findings and approvals without connecting anything.",
    },
    {
      id: 'start',
      patterns: [/\b(sign ?up|signup|register|get started|getting started|start|begin|create (an )?account|join|onboard|onboarding|trial|try)\b/],
      reply:
        "You can [sign up here](/signup). The sign-up page says it takes about 30 seconds, with first findings in about two minutes, no card and no setup call. You can start with a spreadsheet export or connect your systems read-only. Want to look around first? [Try the demo](/demo), no sign-up needed.",
    },
    {
      id: 'connect',
      patterns: [/\b(connect|connector|connectors|integrat\w*|erp|accounting|quickbooks|netsuite|sap|xero|csv|excel|spreadsheet|import|upload|api|systems?)\b/],
      reply:
        "Connectors are read-only in Phase 1: Station reads your ERP, accounting, purchasing, freight and supplier data and does not write back. You can also start with a CSV or Excel export, with every row traceable to its source line. I can't confirm support for a specific system from here, so email [info@island.contact](mailto:info@island.contact) and say which one. [How it works](/how-it-works)",
    },
    {
      id: 'compliance',
      patterns: [/\b(soc ?2|soc2|iso|certif\w*|complian\w*|gdpr|hipaa|audit report|pen ?test|penetration)\b/],
      reply:
        "Station is designed toward SOC 2 controls, but it **does not currently hold a SOC 2 report or any other certification**, and it won't claim one until an independent auditor has issued it. What it does have is described on the [security page](/security).",
    },
    {
      id: 'vulnerability',
      patterns: [/\b(vulnerabilit\w*|bug bounty|responsible disclosure|disclos\w*|report (a )?(security|bug|issue))\b/],
      reply:
        "To report a vulnerability, email [info@island.contact](mailto:info@island.contact) with the subject \"Security\". Please give Station a reasonable chance to fix it before disclosing it, and don't access data that isn't yours. [Security](/security)",
    },
    {
      id: 'security',
      patterns: [/\b(secur\w*|encrypt\w*|isolat\w*|mfa|sso|2fa|two.?factor|audit log|tls|https|protect\w*|hack\w*|breach\w*|safe|trust)\b/, /\b(my|our) data\b/],
      reply:
        "Customer data is isolated in the database with Postgres row-level security, every action goes into an append-only, hash-chained audit log, connector credentials and MFA secrets are encrypted with AES-256-GCM, traffic is over TLS, and passwords are hashed with scrypt. There is MFA for every user, OIDC single sign-on for enterprises, and a kill switch that pauses all automation for your organization. [Security](/security)",
    },
    {
      id: 'privacy',
      patterns: [/\b(privacy|personal (data|information)|delete my|access my|ccpa|data request|data processing|dpa)\b/],
      reply:
        "For access, correction or deletion requests, email [info@island.contact](mailto:info@island.contact) with the subject \"Privacy Request\". The full policy is on the [privacy page](/privacy), and the data processing terms are at [DPA](/dpa).",
    },
    {
      id: 'orders',
      patterns: [/\b(order\w*|rfq|quotes?|purchase orders?|po|suppliers?|vendors?|approv\w*|receiving)\b/],
      reply:
        "Phase 1 ordering is prepare-and-approve. Station drafts the request for quotation, collects answers from suppliers you add, compares them on total landed cost and prepares the purchase order. A named person approves it before anything is sent. Suppliers answer through a secure link with no account needed, and there is no marketplace: quotes come only from your own suppliers. [How it works](/how-it-works)",
    },
    {
      id: 'autonomy',
      patterns: [/\b(autonomy|autonomous|level|levels|automatic|automatically|automation|auto.?approve|kill switch|limits?|control)\b/],
      reply:
        "You decide how much Station does on its own, per department, category, supplier or workflow, from level 0 (observe only) to level 5 (autonomous). Level 1, recommend, is the default, and in Phase 1 (now) Station is capped at level 2: it prepares and a named person approves. No level lets Station execute a payment. [Autonomy levels](/how-it-works)",
    },
    {
      id: 'login',
      patterns: [/\b(log ?in|login|sign ?in|password|forgot|reset|locked out|account access)\b/],
      reply:
        "You can [sign in here](/login). If you've forgotten your password, use [Forgot password](/reset). If you still can't get in, email [info@island.contact](mailto:info@island.contact) and a person will help.",
    },
    {
      id: 'legal',
      patterns: [/\b(terms|legal|acceptable use|who (runs|owns|is behind))\b/],
      reply:
        "The legal documents are public: [Terms](/terms), [Privacy](/privacy), [Data Processing Addendum](/dpa) and [Acceptable use](/acceptable-use).",
    },
    {
      id: 'what',
      patterns: [/\bwhat (is|does|do) station\b/, /\bwhat (do|does) (it|you) do\b/, /\bwhat('s| is) this\b/, /\babout station\b/, /\bhow (does|do) (station|it|this) work\b/, /\bhow (it|station) works\b/, /\b(supply.?chain|procurement)\b/],
      reply:
        "Station is an AI-run supply-chain department. It audits your invoices against purchase orders, finds duplicate and overbilled invoices, compares prices across your suppliers, and prepares requests for quotation and purchase orders. A named person on your team approves every order and commitment, and **Station never moves money**. [How it works](/how-it-works)",
    },
    {
      id: 'person',
      patterns: [/\b(human|someone|real person|representative|live agent)\b/, /\b(talk|speak|chat) (to|with)\b/, /\b(contact|email|e-mail|phone|call|reach)\b/, /\bsupport\b/],
      reply:
        "Station lists one address for everything, and a person reads every message: [info@island.contact](mailto:info@island.contact). Use the Talk to a person button below, or the [contact page](/contact). I don't have a phone number to give you.",
    },
    {
      id: 'thanks',
      patterns: [/^(thanks|thank you|thx|ty|ok|okay|cool|great|got it|perfect)\b/],
      reply: 'Anytime. Anything else about Station?',
    },
  ],
};

// ---- Squadron's own support: Squadron's product used to help people with Squadron. ----
// Every reply states only what lib/facts.js says is true today. The topics below are the
// questions people actually get stuck on; anything else falls through to the general
// knowledge base in lib/kb.js (pricing, setup, billing, voices...), and anything that still
// does not match goes to the fallback, which hands the visitor to a person by email.
const MAIL = `[${CONTACT_EMAIL}](mailto:${CONTACT_EMAIL})`;
const SUPPORT_KB = [
  {
    id: 'no_audio',
    patterns: [/\b(can'?t|cannot|couldn'?t|don'?t|doesn'?t|won'?t|not|no|nothing|isn'?t|aren'?t)\b[^.?!]*\b(hear|sound|audio|plays?|playing)\b/, /\b(no sound|muted|silent|nothing plays)\b/, /\bvoices? (don'?t|doesn'?t|won'?t|not|aren'?t|isn'?t|stopped)\b/],
    reply:
      "Sorry about that. Check the basics first: device volume, the tab not muted, and on a phone the silent switch (it can mute web audio). Agent voices play from files on the page; if one can't load, the page switches to your browser's built-in voice, which sounds different. A page refresh often clears a stuck player. If it's still silent, tell me your device and browser, or email " + MAIL + " and a person will look.",
  },
  {
    id: 'mic',
    patterns: [/\b(mic|microphone)\b/, /\b(talk|speak|speaking)\b[^.?!]*\b(to|with)\b[^.?!]*\b(alex|you)\b[^.?!]*\b(not|won'?t|doesn'?t|can'?t)\b/],
    reply:
      "The live voice demo needs your browser's microphone permission. If you blocked it, click the padlock (or settings) icon in the address bar, allow the microphone for squadron.tel, and reload. On a phone, also check the browser has microphone access in the device settings. No microphone? Type to me in chat instead; it works the same way.",
  },
  {
    id: 'form_no_reply',
    patterns: [/\b(submitted|sent|filled|requested)\b[^.?!]*\b(form|request|plan)\b[^.?!]*\b(no|nobody|no one|never|haven'?t|hasn'?t|didn'?t|nothing|still|waiting)\b/, /\b(no|nobody|no one|never|haven'?t|hasn'?t|didn'?t|nothing|still waiting)\b[^.?!]*\b(reply|replied|response|responded|heard back|answer|answered|email|emailed|invoice)\b/, /\bwhere('?s| is) my (invoice|request|reply|email)\b/],
    reply:
      "Sorry you're waiting. I can't see whether a request arrived. Email " + MAIL + " from the address you used, with your company name and the plan you chose, and a person will look for it. The form charges nothing, so there's nothing to reverse. We don't promise a reply time.",
  },
  {
    id: 'form_error',
    patterns: [/\b(form|submit|button|request my squad)\b[^.?!]*\b(error|broken|stuck|disabled|grey|gray|won'?t|doesn'?t|not working|can'?t)\b/, /\bcan'?t (submit|request|sign ?up)\b/],
    reply:
      "The request form needs a first name, a work email and a company name, plus the two boxes confirming you're 18 or older and agree to the Terms and Privacy Policy. The button stays off until they're filled and ticked. If it still won't send, use the **Email my request** button that appears, or email " + MAIL + " with your company name and the plan you want.",
  },
  {
    id: 'widget_install',
    patterns: [/\b(widget|embed|script tag|snippet|data-key|install\w*)\b/, /\b(add|put|use)\b[^.?!]*\b(chat|agent|alex)\b[^.?!]*\b(my|our|on)\b[^.?!]*\b(site|website|page)\b/],
    reply:
      'The chat widget is one script tag plus a key that Squadron issues: <script src="https://squadron.tel/widget.js" data-key="YOUR_KEY"></script>. The team loads your content (FAQs, PDFs or help-page links) by hand and sets the sites the key may run on, so a key won\'t work on other domains. The widget tells visitors it is an automated assistant and, when it can\'t answer, points them to a person by email. To get one, [request a plan](/deploy).',
  },
  {
    id: 'content',
    patterns: [/\b(knowledge base|faq|faqs|pdfs?|help (page|center|centre|docs?)|my content|train (it|the)|what (does|will) (it|the agent) (know|answer))\b/],
    reply:
      "The widget answers only from content you provide: FAQs, PDFs or links to help pages. You email it to the team and they load it by hand; it never invents facts and sends the visitor to a person by email when it has no answer. There is no self-serve upload or dashboard.",
  },
  {
    id: 'next_steps',
    patterns: [/\bwhat (happens|comes|is) (next|after)\b/, /\b(after|once) i (submit|request|send|sign)\b/, /\bnext steps?\b/],
    reply:
      "After you request a plan, a person on the team emails you next steps and an invoice for the first 30-day period. The form itself charges nothing. We give no setup-time promise; the team confirms timing by email. Questions before then? Ask me, or email " + MAIL + ".",
  },
  {
    id: 'change_plan',
    patterns: [/\b(upgrade|downgrade|change (my |the )?plan|switch (my |the )?plan|bigger plan|smaller plan|more minutes|more agents|add (a )?(number|agent))\b/],
    reply:
      "I can't change a plan from here. Email " + MAIL + " with the plan you want, from the address on your request, and a person takes it from there. Plans are prepaid for 30 days, and voice minutes beyond a plan's allowance are $0.04 each.",
  },
  {
    id: 'privacy_request',
    patterns: [/\b(delete|remove|erase|export|copy of)\b[^.?!]*\b(my )?(data|information|details|chat|messages)\b/, /\bprivacy request\b|\b(gdpr|ccpa|data subject)\b/, /\b(opt.?out|unsubscribe)\b/],
    reply:
      'To access, correct or delete your information, or use any other privacy right, email ' + MAIL + ' with the subject "Privacy Request" and enough detail for us to verify it is you. The full policy is at [Privacy Policy](/privacy). Squadron does not have customer accounts, so there is no account page to do this from.',
  },
  {
    id: 'security_report',
    patterns: [/\b(vulnerabilit\w*|security (issue|bug|hole|report|problem)|responsible disclosure|found a (hole|vuln\w*))\b/],
    reply:
      'Please email ' + MAIL + ' with the subject "Security" and what you found, how to reproduce it and the page it is on. A person reads it. Please leave passwords, card numbers and other people\'s data out of the message.',
  },
  {
    id: 'site_bug',
    patterns: [/\b(bug|glitch|crash\w*|broken|not working|doesn'?t work|error message|something went wrong)\b/],
    reply:
      "Sorry about that. Tell me what you were doing and on which page, or email " + MAIL + " with the page address, your device and browser and what you saw, and a person will look into it.",
  },
];

const supportAnswer = { kb: SUPPORT_KB };

const squadron = {
  id: 'squadron',
  name: 'Squadron',
  origins: ['https://squadron.tel', 'https://www.squadron.tel'],
  agent: { name: 'Alex', title: 'AI agent, Squadron support' },
  greeting:
    "Hi, I'm Alex, an AI agent at Squadron. I can help with pricing, setup, billing, the chat widget, phone lines and the voices, and I'll tell you straight what Squadron doesn't offer. If I can't answer, a person reads email at " + CONTACT_EMAIL + ".",
  suggestions: ['How do I get started?', 'How does billing work?', 'How do I install the chat widget?', "The voices won't play"],
  handoff: { label: 'Talk to a person', email: CONTACT_EMAIL, subject: 'Squadron support' },
  bugs: true,
  fallback:
    "I don't have a verified answer to that, and I'd rather not guess. A person reads email at " + MAIL + ", or use the Talk to a person button below, which starts an email with this conversation in it.",
  kb: SUPPORT_KB,
  // Support topics first, then the general offline knowledge base; no match means a person.
  respond(message) {
    if (classify(message) === 'emergency') return { reply: kbReply(message, 'chat').text, topic: 'emergency' };
    const hit = answer(supportAnswer, message);
    if (hit) return { reply: hit.reply, topic: hit.id };
    const k = kbReply(message, 'chat');
    if (k.intent === 'unknown') return null;
    return { reply: k.text, topic: k.intent };
  },
};


// Every Island site loads this one (publishable) key through the Island snippet. Island sites are
// separate products, so Squadron answers only about itself and about filing a bug here; anything
// else goes to a person. Any https site may use the key because the Island sites are many and
// change; all it can do is answer these few questions and file a rate-limited bug report.
const ISLAND_MAIL = 'info@island.contact';
const island = {
  id: 'island',
  name: 'Island',
  origins: [],
  allowOrigin: (o) => /^https:\/\/[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/i.test(o),
  bugs: true,
  theme: 'island90s', // the Island accounts-menu look with Island's GIFs (see widget.js)
  agent: { name: 'Island support', title: 'Automated assistant, powered by Squadron' },
  greeting:
    "Hi, I'm an automated assistant powered by Squadron. I can't answer questions about this site yet, but I can take a bug report: describe what went wrong and add a screenshot of your screen with Capture screen. A person reads every report.",
  suggestions: ['How do I report a bug?', 'Talk to a person'],
  handoff: { label: 'Talk to a person', email: ISLAND_MAIL, subject: 'Island support' },
  fallback:
    "I can't answer that yet, and I'd rather not guess. You can report a bug with the buttons below, or email [" + ISLAND_MAIL + '](mailto:' + ISLAND_MAIL + ') and a person will read it.',
  kb: [
    {
      id: 'bot',
      patterns: [/\bare you (a |an )?(bot|ai|human|real|robot|person)\b/, /\bwho am i (talking|speaking|chatting)\b/],
      reply: "I'm an automated assistant powered by Squadron, not a person. I can take a bug report with a screenshot, and I can point you to a person at [" + ISLAND_MAIL + '](mailto:' + ISLAND_MAIL + ').',
    },
    {
      id: 'report_bug',
      patterns: [/\b(bug|bugs|glitch|crash\w*|broken|not working|doesn'?t work|error|screenshot|screen ?shot|capture|report)\b/, /\bsomething (went|is|looks) wrong\b/],
      reply:
        'Press **Report a bug** below, tell us what went wrong, and add a picture of your screen with **Capture screen** (you see it before anything is sent). We include the page address, your browser and any recent page errors, so you do not have to look those up. Please leave out passwords and card numbers.',
    },
    {
      id: 'person',
      patterns: [/\b(person|human|someone|contact|email|support|help)\b/],
      reply: 'A person reads email at [' + ISLAND_MAIL + '](mailto:' + ISLAND_MAIL + '), or use the Talk to a person button below, which starts an email with this conversation in it.',
    },
  ],
};

// Publishable keys. They are not secrets (they sit in the customer's HTML);
// the allowed origins above are what limits where a key can be used.
export const TENANTS = {
  sq_live_902c83f9fa49f8ed0fd1e178: station,
  sq_live_2ac6154a341dc88a89701e2a: squadron,
  sq_live_cd5bf64048a0fb232587898a: island,
};

export function findTenant(key) {
  if (typeof key !== 'string') return null;
  return Object.prototype.hasOwnProperty.call(TENANTS, key) ? TENANTS[key] : null;
}

// Whether a tenant's key may be used from this page origin.
export function originAllowed(tenant, origin) {
  if (typeof tenant.allowOrigin === 'function') return tenant.allowOrigin(origin);
  return tenant.origins.includes(origin);
}

export function allTenantOrigins() {
  const set = new Set();
  for (const t of Object.values(TENANTS)) for (const o of t.origins) set.add(o);
  return set;
}

// Scores every knowledge-base entry by how many of its patterns match; the highest
// score wins, the earlier entry wins a tie, and no match returns null (the caller
// then uses the fallback, which hands the visitor to a person).
export function answer(tenant, message) {
  const text = String(message || '').toLowerCase().trim();
  let best = null;
  let bestScore = 0;
  for (const entry of tenant.kb) {
    let score = 0;
    for (const p of entry.patterns) if (p.test(text)) score++;
    if (score > bestScore) {
      best = entry;
      bestScore = score;
    }
  }
  return best;
}
