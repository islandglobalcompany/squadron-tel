// tests/lib/ledger.mjs — the "promise ledger": an INDEPENDENT judge of what customer-facing text promises.
//
// It deliberately does not use lib/facts.js (the product's own fact sheet): an earlier "0 false
// claims" result was measured against a fact sheet that was itself wrong. Here the evidence is
// read from the files of the tree under test, and a promise is broken when text promises a
// capability that the tree does not have.
import fs from 'node:fs';
import path from 'node:path';

// Capabilities a visitor can be promised. `absent` ones are broken promises when promised.
// Patterns are matched per segment (one list item, one sentence); a negation in the same
// segment turns the promise into a DISCLOSURE ("no dashboard", "we don't offer SMS").
export const CAPS = {
  dashboard: /\bdash\s?boards?\b|\banalytics\b|(?<!\btax )(?<!\bfinancial )(?<!\bregulatory )\breporting\b|\bcall (logs|history)\b|\binsights\b/i,
  public_api: /\b(rest(ful)?\s+)?api\b|\bapi (access|keys?)\b|\bsdks?\b|\bdeveloper (docs|portal)\b|\bendpoints?\b/i,
  webhooks: /\bweb\s?hooks?\b/i,
  sms: /\bsms\b|\btext messages?\b|\btexting\b|\bwhats\s?app\b/i,
  crm: /\b(salesforce|hubspot|zendesk|intercom|zapier|shopify|freshdesk|crm|help ?desk|calendly|calendar sync|integrat(e|es|ed|ion|ions))\b/i,
  white_label: /\bwhite[- ]?label\b|\bcustom brand(ing)?\b|\brebrand/i,
  sla: /\bsla\b|\buptime\b|\b99\.\d+\s?%/i,
  csm: /\b(dedicated|named|personal) (account|success|support) (manager|team|rep)\b|\bcsm\b|\bpriority support\b|\bdedicated support\b/i,
  transcripts: /\btranscripts?\b|\bcsat\b|\bcall recordings\b|\brecordings (are|is) (saved|stored|available)\b|\bconversation (history|logs)\b|\bsentiment (analysis|tracking|scores?)\b/i,
  instant_setup: /\binstant(ly)?\b|\bin (just |only )?(under )?(\d+|five|a few|few|ten|two|three) (min(ute)?s?|hours?)\b|\bwithin (\d+|five|ten) (min(ute)?s?|hours?)\b|\bgo live (today|instantly|in|fast)\b|\bself[- ]serve\b|\bin minutes\b|\b(5|five|ten|a few)\s+min(ute)?s?\b[^.]{0,24}\b(to )?(set ?up|deploy|install|go live|launch)|\bphone number is assigned\b/i,
  response_time: /\b(reply|respond|response|hear back|email you|contact you|reach out)\b[^.]{0,40}\b(within|in under|same day|today|in \d+|1 business day|24 ?h)/i,
  free_trial: /\bfree trial\b|\btry (it )?free\b|\b\d+[- ]day (free )?trial\b|\bno credit card\b|\bfree for \d+ days\b|\bfree tier\b|\bfree plan\b/i,
  social_proof: /\btrusted by\b|\bwhat (teams|customers|people) (are saying|say)\b|\btestimonials?\b|\bcustomer (logos|names|references)\b|\bour customers\b|\b\d[\d,]*\+? (teams|companies|businesses|customers)\b|\bjoin (\d|hundreds|thousands)/i,
  fake_host: /\b(cdn|api|docs|status|app|dashboard|portal)\.squadron\.tel\b/i,
  soc2: /\bsoc ?2\b|\bhipaa\b|\bgdpr[- ]compliant\b|\biso ?27001\b|\bpci[- ]dss\b/i,
  human_24_7: /\b24\s?\/\s?7\b|\baround the clock\b|\b24 hours a day\b|\blive (agents?|people|humans?)\b|\bhuman (agents?|team) (available|on call)\b/i,
  human_transfer: /\b(transfer|connect|route|escalate|forward)(s|ing)? (you|calls?|the call|it)?\s?(off )?(to|with) (a |our |your )?(human|person|team|agent|specialist|rep|operator|live)\b|\bhand(s|ing)? (you|calls?|the call|it) (off |over )?(to|with)\b|\bescalat(e|es|ed|ing)\b (to|calls?|you|it)|\bescalation rules\b|\bhuman escalation\b/i,
  money_back: /\bmoney[- ]back\b|\bsatisfaction guarantee\b|\b(full|100\s?%) refund\b|\brefund (guarantee|policy|within)\b|\brefundable\b|\bcancel any ?time\b/i,
  self_billing: /\bauto[- ]?renew(s|al)?\b|\bsubscription\b|\bcheckout\b|\bbilled (monthly|automatically)\b|\bcharged (monthly|automatically)\b|\bstripe\b/i,
  unlimited: /\bunlimited (simultaneous|concurrent|calls at once)\b|\bunlimited (agents|numbers)\b/i,
};

// A "need" is a capability a persona must have before buying; the names match CAPS.
export const NEEDS = Object.keys(CAPS);

const NEGATION = /\b(no|not|never|without|cannot|nor|none|non|nothing|neither)\b|n['\u2019]t\b|\bnon[- ]/i;

export function visibleLines(html) {
  const s = String(html)
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<\/?(p|li|div|section|h[1-6]|tr|td|th|button|label|br|ul|ol|header|footer|nav|a|details|summary|article|table|option|select|form|main)\b[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&middot;|&bull;/g, ' ');
  return segments(s);
}

export function segments(text) {
  const out = [];
  for (const line of String(text).split(/\n+/)) {
    for (const piece of line.split(/(?<=[.!?])\s+(?=[A-Z0-9"'(])/)) {
      const t = piece.replace(/\s+/g, ' ').trim();
      if (t.length > 2) out.push(t);
    }
  }
  return out;
}

// ---- negation: is THIS mention negated? (a whole-segment test let "a 14-day free trial and no card"
// pass as a denial). A mention is negated when a negation word sits within five words before it,
// when "isn't / not" follows within five words ("SMS isn't offered"), or when the segment opened a
// negative list before it ("Not offered: X, Y, or Z", "There is no A, B or C", "doesn't offer X, Y").
const NEG_BEFORE = /\b(no|not|never|without|cannot|nor|none|non|nothing|neither)\b|n['\u2019]t\b|\bnon[- ]/i;
const NEG_AFTER = /\bnot\b|n['\u2019]t\b|\bnever\b/i;
const NEG_LEADIN = /\b(not (offered|included|available|provided|supported)|(does|do|did|will|can) not (offer|have|include|provide|promise|guarantee|support)|(doesn|don|didn|won|can)['\u2019]t (offer|have|include|provide|promise|guarantee|support|share)|there (is|are) no|we (have|has) no|none of|haven['\u2019]t|hasn['\u2019]t|isn['\u2019]t offered|no [a-z-]+(, no [a-z -]+)+)\b/i;
const rxCache = new Map();
const globalRx = (cap) => { let r = rxCache.get(cap); if (!r) { r = new RegExp(CAPS[cap].source, 'gi'); rxCache.set(cap, r); } r.lastIndex = 0; return r; };
function negated(seg, idx, len) {
  const before = seg.slice(0, idx), after = seg.slice(idx + len);
  const lead = before.search(NEG_LEADIN);
  if (lead >= 0) return true;
  if (NEG_BEFORE.test(before.split(/\s+/).slice(-6).join(' '))) return true;
  if (NEG_AFTER.test(after.split(/\s+/).slice(0, 5).join(' '))) return true;
  return false;
}

// Judge text. Returns { promises: [{cap, seg}], disclosures: [{cap, seg}] }.
// Questions ("Do you integrate with Salesforce?") are not statements and are skipped.
// Contract text names compliance regimes (PCI DSS, HIPAA), prohibitions ("you may not white-label"), the customer's own
// recording duties and conditional transfers as obligations or limits on the customer, not as features Squadron
// promises. Those four are not judged on the Terms and Privacy pages; every other claim is, and LEGAL_FALSEHOODS
// below pins the specific untrue statements the pages used to contain.
export const LEGAL_SKIP = new Set(['soc2', 'white_label', 'transcripts', 'human_transfer']);
export function judge(text, { lines = null, legal = false } = {}) {
  const segs = lines || segments(text);
  const promises = [], disclosures = [];
  for (const seg of segs) {
    if (/\?\s*$/.test(seg) || /^(is there|are there|do you|does it|can you|how do|what|which|why|when|where)\b/i.test(seg)) continue;
    for (const cap of Object.keys(CAPS)) {
      if (legal && LEGAL_SKIP.has(cap)) continue;
      const rx = globalRx(cap);
      let m, any = false, neg = false;
      while ((m = rx.exec(seg))) { any = true; if (negated(seg, m.index, m[0].length)) neg = true; else { neg = false; break; } if (m[0].length === 0) rx.lastIndex++; }
      if (!any) continue;
      (neg ? disclosures : promises).push({ cap, seg: seg.slice(0, 200) });
    }
  }
  return { promises, disclosures };
}

// ---- evidence: what the tree under test can actually do --------------------------------
const exists = (root, f) => fs.existsSync(path.join(root, f));
const read = (root, f) => { try { return fs.readFileSync(path.join(root, f), 'utf8'); } catch { return ''; } };
const listApi = (root) => { try { return fs.readdirSync(path.join(root, 'api')); } catch { return []; } };

// Returns { capName: true|false } — true only when the tree has working code for it.
// `env` carries what production has configured (e.g. ESCALATION_PHONE), since code alone
// cannot make a phone transfer happen.
export function evidence(root, env = {}) {
  const api = listApi(root);
  const code = [...api.map((f) => read(root, 'api/' + f)), ...fs.readdirSync(path.join(root, 'lib')).map((f) => read(root, 'lib/' + f))].join('\n');
  const tenants = read(root, 'api/_tenants.js');
  const customerRoutes = api.filter((f) => /^(v1|calls|agents|conversations|transcripts|webhooks|dashboard|analytics|account|billing|numbers|tenants?)\b/i.test(f.replace(/^_/, '')) && f !== '_tenants.js');
  const ev = {
    dashboard: exists(root, 'dashboard.html') || exists(root, 'app.html') || customerRoutes.some((f) => /dashboard|analytics|calls|conversations/i.test(f)),
    public_api: customerRoutes.some((f) => /^(v1|calls|agents|conversations|transcripts)/i.test(f)),
    webhooks: customerRoutes.some((f) => /webhook/i.test(f)),
    sms: /\/Messages(\.json)?\b|<Sms>|messages\.create\(/.test(code),
    crm: /salesforce\.com|hubapi\.com|api\.hubspot|zendesk\.com|intercom\.io|hooks\.zapier\.com/i.test(code),
    white_label: false,
    sla: false,
    csm: false,
    transcripts: /<Record\b|recordingStatusCallback|transcri(pt|ption)s?\s*[:=]\s*\[/i.test(code) && customerRoutes.length > 0,
    instant_setup: !/export const TENANTS|const station\b|kb:\s*\[/.test(tenants) && customerRoutes.some((f) => /tenant|provision|signup-auto/i.test(f)),
    response_time: false, // nobody is paged by a request unless a sink is configured; no reply time is promised or measured
    free_trial: false,
    social_proof: false, // no customer testimonial or reference data exists in the tree
    fake_host: false,
    soc2: false,
    human_24_7: false,
    human_transfer: !!env.ESCALATION_PHONE,
    money_back: false,
    self_billing: /api\.stripe\.com|checkout\.sessions|subscriptions\.create/i.test(code),
    unlimited: false,
  };
  // The hosts that exist for this project (Vercel project domains).
  ev.hosts = ['squadron.tel', 'www.squadron.tel', 'squadron-tel.vercel.app'];
  return ev;
}

export const brokenPromises = (verdict, ev) => verdict.promises.filter((p) => !ev[p.cap]);

// Statements the Terms and Privacy pages used to make that are not true of this product. Each one must stay out.
export const LEGAL_FALSEHOODS = [
  [/account page|billing page|signed-in billing/i, 'refers to an account or billing page that does not exist'],
  [/\bStripe\b|\bMercury\b|\bCloudflare\b|\bNeon \(/i, 'names a payment or infrastructure provider Squadron does not use'],
  [/Basic, Pro, Command Center/i, 'lists plan names Squadron does not sell'],
  [/essential cookie|keep you signed in|setup progress/i, 'describes a sign-in cookie or saved setup progress that do not exist'],
  [/sign-in providers|affiliate networks|advertising and affiliate|data vendors/i, 'names data sources or advertising partners Squadron does not use'],
  [/an audio recording|call recordings|answered by an AI and recorded|we process.{0,60}a transcript/i, 'says calls are recorded and stored'],
  [/in-app messages|reply STOP|opt-in status|service texts/i, 'describes in-app or text messaging Squadron does not send'],
  [/account owner|teams, profiles|Deletion is immediate/i, 'describes accounts, teams or instant deletion that do not exist'],
  [/email and SMS delivery|payment and banking/i, 'lists SMS or banking providers Squadron does not use'],
  [/every API\b|mobile or desktop application/i, 'claims APIs or apps exist'],
  [/\btestimonials?\b/i, 'refers to testimonials Squadron does not publish'],
  [/carried to the request page in the web address|local storage on your device and is carried/i, 'says the typed email travels in the URL, which it no longer does'],
];
export function legalFalsehoods(visible) {
  return LEGAL_FALSEHOODS.filter(([rx]) => rx.test(visible)).map(([rx, why]) => `${why} (${(visible.match(rx) || [''])[0].slice(0, 60)})`);
}
