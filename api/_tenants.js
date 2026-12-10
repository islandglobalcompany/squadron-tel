// api/_tenants.js — Squadron customers (tenants) for the embeddable chat widget.
//
// Each tenant has a PUBLISHABLE key (it ships in the customer's page, like a Stripe
// publishable key), the origins allowed to use it, and a fixed knowledge base.
// Squadron answers ONLY from that knowledge base and never invents facts: anything
// it cannot match goes to the fallback, which hands the visitor to a person.
//
// To add a customer: add an entry here, keep every fact traceable to the customer's own
// published pages, and add a test in tests/chat.test.mjs.

const station = {
  id: 'station',
  name: 'Station',
  origins: ['https://station.tel', 'https://www.station.tel'],
  agent: { name: 'Alex', title: 'Automated assistant for Station' },
  greeting:
    "Hi, I'm Alex, an automated assistant for Station. I can answer questions about how Station works, pricing, security and getting started, using what Station publishes on this site. For anything else, a person reads every email.",
  suggestions: ['How much does Station cost?', 'How does Station work?', 'Is my data secure?', 'Try the demo'],
  handoff: { label: 'Talk to a person', email: 'info@island.contact', subject: 'Station support' },
  fallback:
    "I don't have a verified answer to that, and I'd rather not guess. A person reads every email at [info@island.contact](mailto:info@island.contact), or use the Talk to a person button below.",
  kb: [
    {
      id: 'bot',
      patterns: [/\bare you (a |an )?(bot|ai|human|real|robot|person|alex)\b/, /\bwho am i (talking|speaking|chatting)\b/, /\b(chatgpt|gpt|llm)\b/],
      reply:
        "I'm Alex, an automated assistant from Squadron, not a person. I answer from what Station publishes on this site and I don't make things up. When I can't answer, a person reads email at [info@island.contact](mailto:info@island.contact).",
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
        "The demo needs no sign-up: [open the demo](/demo). It runs on a sample company with fictional data, so you can see the dashboard, findings and approvals without connecting anything.",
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

// Publishable keys. They are not secrets (they sit in the customer's HTML);
// the allowed origins above are what limits where a key can be used.
export const TENANTS = {
  sq_live_902c83f9fa49f8ed0fd1e178: station,
};

export function findTenant(key) {
  if (typeof key !== 'string') return null;
  return Object.prototype.hasOwnProperty.call(TENANTS, key) ? TENANTS[key] : null;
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
