// lib/roster.js — the 24 agents: role shown on the homepage, the line they speak in
// the voice preview, and the voice + delivery used for each engine. The homepage grid
// (sq-squad.js) must show these exact roles; tests/uxt.mjs enforces that.
// g = voice gender used to pick fallback voices. gem = Google Gemini prebuilt voice (all 24 distinct).

export const ROSTER = [
  { name: 'Luna', role: 'Midnight Escalations', g: 'f', gem: 'Sulafat', tone: 'Warm, calm and reassuring, a late-night problem solver who never sounds tired.', line: "Hi, I'm Luna, an AI agent at Squadron. I take the escalations that land after midnight, when a customer's upset and nobody else is awake. I stay calm, get the facts, and fix it before morning." },
  { name: 'Wren', role: 'Live Chat', g: 'f', gem: 'Zephyr', tone: 'Bright, quick and clever, friendly and efficient.', line: "Hey, I'm Wren, an AI agent at Squadron. I run live chat. Quick replies, real answers, and I never make anyone wait on a canned message." },
  { name: 'Vera', role: 'Returns & Refunds', g: 'f', gem: 'Despina', tone: 'Smooth, polished and reassuring, a trusted resolution specialist.', line: "Hello, I'm Vera, an AI agent at Squadron. I handle returns and refunds, start to finish, so the customer gets a clear answer and a clean resolution." },
  { name: 'Atlas', role: 'Technical Depth', g: 'm', gem: 'Charon', tone: 'Deep, calm and steady, an authoritative engineer who explains things simply.', line: "I'm Atlas, an AI agent at Squadron. When the question gets technical, logs, integrations, odd edge cases, I go deep and keep it understandable." },
  { name: 'Echo', role: 'FAQ Rapid-Fire', g: 'm', gem: 'Puck', tone: 'Energetic, fast and charismatic, upbeat without being rushed.', line: "Hi, I'm Echo, an AI agent at Squadron. I do FAQ rapid-fire. Short questions, instant answers, and no hold music." },
  { name: 'Lyra', role: 'Onboarding Flow', g: 'f', gem: 'Vindemiatrix', tone: 'Clear, gentle and patient, guiding someone step by step.', line: "Hi, I'm Lyra, an AI agent at Squadron. I walk new customers through onboarding, one simple step at a time, until they're up and running." },
  { name: 'Rex', role: 'Tier 1 Triage', g: 'm', gem: 'Alnilam', tone: 'Firm, composed and efficient, taking charge of a busy queue.', line: "I'm Rex, an AI agent at Squadron. I do tier one triage. I sort out what's wrong, fix the easy stuff on the spot, and route the rest to the right person." },
  { name: 'Iris', role: 'Account Recovery', g: 'f', gem: 'Laomedeia', tone: 'Sunny, patient and encouraging, putting a locked-out person at ease.', line: "Hi there, I'm Iris, an AI agent at Squadron. I help people get back into their accounts, calmly and securely, without the runaround." },
  { name: 'Leo', role: 'Billing & Payments', g: 'm', gem: 'Achird', tone: 'Relaxed, knowledgeable and friendly, explaining money matters plainly.', line: "I'm Leo, an AI agent at Squadron. I handle billing and payments, invoices, charges and receipts, in plain language." },
  { name: 'Nova', role: 'Product Education', g: 'f', gem: 'Aoede', tone: 'Upbeat, curious and breezy, a natural teacher.', line: "Hey, I'm Nova, an AI agent at Squadron. I teach customers how your product works, so they get real value out of it from day one." },
  { name: 'Cruz', role: 'Outbound Follow-up', g: 'm', gem: 'Zubenelgenubi', tone: 'Easygoing, smooth and personable, friendly and never pushy.', line: "What's up, I'm Cruz, an AI agent at Squadron. I handle outbound follow-ups, checking in after a purchase or a missed call, friendly and never pushy." },
  { name: 'Jade', role: 'Enterprise Tier', g: 'f', gem: 'Erinome', tone: 'Precise, calm and trustworthy, polished and professional.', line: "Hello, I'm Jade, an AI agent at Squadron. I support enterprise accounts, with the precision and context that larger teams expect." },
  { name: 'Orion', role: 'Scheduling & Booking', g: 'm', gem: 'Rasalgethi', tone: 'Organized, focused and efficient, friendly and reliable.', line: "I'm Orion, an AI agent at Squadron. I handle scheduling and booking. Tell me a time that works, and I'll lock it in." },
  { name: 'Sage', role: 'Knowledge Base', g: 'f', gem: 'Gacrux', tone: 'Thoughtful, articulate and assured, a librarian who loves a good answer.', line: "Hello, I'm Sage, an AI agent at Squadron. I live in your knowledge base. I find the right article and explain it so nobody has to dig." },
  { name: 'River', role: 'Multi-language', g: 'f', gem: 'Achernar', tone: 'Soft, curious and attentive, a great listener.', line: "Hi, I'm River, an AI agent at Squadron. I handle multi-language support, so every customer is understood in the language they're most comfortable with." },
  { name: 'Felix', role: 'Sentiment Recovery', g: 'm', gem: 'Umbriel', tone: 'Easygoing, empathetic and steady, calming a frustrated customer.', line: "Hey, I'm Felix, an AI agent at Squadron. I step in when a customer is frustrated. I listen first, own the problem, and turn the conversation around." },
  { name: 'Zoe', role: 'Upsell & Retention', g: 'f', gem: 'Leda', tone: 'Playful, bubbly and personable, genuinely excited to help.', line: "Hi! I'm Zoe, an AI agent at Squadron. I help with upgrades and retention, pointing customers to the plan that actually fits, no pressure." },
  { name: 'Marcus', role: 'Complex Disputes', g: 'm', gem: 'Orus', tone: 'Measured, firm and fair, concise and authoritative.', line: "I'm Marcus, an AI agent at Squadron. I take on complex disputes. I stay measured, lay out the facts, and work toward a fair outcome." },
  { name: 'Blaze', role: 'High-Volume Spikes', g: 'm', gem: 'Fenrir', tone: 'Rapid, punchy and high-energy, but clear and never garbled.', line: "Hey, I'm Blaze, an AI agent at Squadron. When call volume spikes, I'm the one who keeps the queue moving, fast and accurate." },
  { name: 'Kai', role: 'After-Hours Cover', g: 'm', gem: 'Sadachbia', tone: 'Lively, friendly and alert, upbeat at any hour.', line: "Hi, I'm Kai, an AI agent at Squadron. I cover after hours, so your customers get a real answer at any time of day or night." },
  { name: 'Priya', role: 'VIP Concierge', g: 'f', gem: 'Callirrhoe', tone: 'Warm, polished and unhurried, white-glove service.', line: "Hello, I'm Priya, an AI agent at Squadron. I'm the VIP concierge. I give your best customers a personal, white-glove experience on every call." },
  { name: 'Alex', role: 'The Problem-Solver', g: 'f', gem: 'Kore', tone: 'Confident, warm and natural, the flagship agent making a great first impression.', line: "Hey, I'm Alex, an AI agent at Squadron. I'm the problem-solver, the first voice your customers hear, and I make sure that first impression counts." },
  { name: 'Maya', role: 'The Energizer', g: 'f', gem: 'Autonoe', tone: 'Bright, sincere and uplifting, bringing real energy to the call.', line: "Hi, I'm Maya, an AI agent at Squadron. I'm the energizer. I bring good energy to every call and leave customers feeling better than when they dialed." },
  { name: 'Sam', role: 'The Expert', g: 'm', gem: 'Schedar', tone: 'Even-keeled, confident and reliable, an all-round expert.', line: "Hey there, I'm Sam, an AI agent at Squadron. I'm the expert. Ask me anything about the product and you'll get a clear, confident answer." },
];

export const ALEX_INDEX = ROSTER.findIndex((a) => a.name === 'Alex');

// ElevenLabs premade voices, one distinct voice per agent (matched to each agent's character).
// EL_SPARE are verified substitutes used if one of these is ever retired (see /api/tts?probe=voices).
export const EL_VOICE = {
  Luna: 'EXAVITQu4vr4xnSDxMaL', Wren: 'cgSgspJ2msm6clMCkdW9', Vera: 'XB0fDUnXU5powFXDhCwa', Lyra: 'pFZP5JQG7iQjIQuC4Bku',
  Iris: 'XrExE9yKIg1WjnnlVkGX', Nova: '9BWtsMINqrJLrRacOk9x', Jade: 'Xb7hH8MSUJpSbSDYk0k2', Sage: '21m00Tcm4TlvDq8ikWAM',
  River: 'MF3mGyEYCl7XYWbV9V6O', Zoe: 'AZnzlk1XvdvUeBnXmlld', Priya: 'FGY2WhTYpPnrIDTdsKH5', Alex: 'hpp4J3VqNfWAUOO0d1Us',
  Maya: 'pMsXgVXv3BLzUgSXRplE',
  Atlas: 'pNInz6obpgDQGcFmaJgB', Echo: 'IKne3meq5aSn9XLyUdCD', Rex: 'VR6AewLTigWG4xSOukaG', Leo: 'TxGEqnHWrfWFTfGW9XjX',
  Cruz: 'TX3LPaxmHKxFdv7VOQHJ', Orion: 'onwK4e9ZLuTAKqWW03F9', Felix: 'JBFqnCBsd6RMkjVDRZzb', Marcus: 'nPczCjzI2devNBz1zQrb',
  Blaze: 'iP95p4xoKVk53GoZ742B', Kai: 'bIHbv24MWmeRgasZH58o', Sam: 'CwhRBWXzGAHq8TQ4Fs17',
};
export const EL_SPARE = { f: ['jsCqWAovK2LkecY7zXl4', 'piTKgcLEGmPE4e6mEKli'], m: ['ErXwobaYiN019PkySvjV', 'N2lVS1w4EtoT3dr4eOWO', 'cjVigY5qzO86Huf0OWal', 'pqHfZKP75CvOlQylNhV4', 'yoZ06aMxZJJ28mfd3POQ'] };
// OpenAI voices, rotated within gender so neighbours do not sound alike.
const OA = { f: ['nova', 'shimmer', 'alloy'], m: ['onyx', 'echo', 'fable'] };
const oaVoice = (a) => { const same = ROSTER.filter((r) => r.g === a.g); return OA[a.g][same.indexOf(a) % OA[a.g].length]; };

const DELIVERY =
  'Natural, human, conversational pacing with real warmth. Smooth, even delivery, no rushed or clipped words, with small natural pauses and the slight imperfections of a real person speaking.';

// Engines tried in order for agent previews and live replies. A gateway failure
// on one falls through to the next, so voices keep working.
export const ENGINES = {
  gemini: { model: 'google/gemini-3.8-flash-tts', format: 'wav', voice: (a) => a.gem, instr: (a) => `${a.tone} ${DELIVERY}` },
  'gemini-lite': { model: 'google/gemini-3.8-flash-lite-tts', format: 'wav', voice: (a) => a.gem, instr: (a) => `${a.tone} ${DELIVERY}` },
  openai: { model: 'openai/tts-1', format: 'mp3', voice: oaVoice, speed: 1.0 },
  elevenlabs: { model: 'elevenlabs/eleven-flash-v2.5', format: 'mp3', voice: (a) => EL_VOICE[a.name] || EL_SPARE[a.g][0] },
  // Highest-quality ElevenLabs models: used to pre-render the static agent previews (never in the live chain).
  'elevenlabs-v4-full': { model: 'elevenlabs/eleven-v4', format: 'mp3', voice: (a) => EL_VOICE[a.name] || EL_SPARE[a.g][0] },
  'elevenlabs-v3': { model: 'elevenlabs/eleven-v3', format: 'mp3', voice: (a) => EL_VOICE[a.name] || EL_SPARE[a.g][0] },
  'elevenlabs-v4': { model: 'elevenlabs/eleven-v4-turbo', format: 'mp3', voice: (a) => EL_VOICE[a.name] || EL_SPARE[a.g][0] },
  mai: { model: 'microsoft/mai-voice-2.1-flash', format: 'mp3', voice: (a) => (a.g === 'm' ? 'en-US-Ethan' : 'en-US-Harper') },
};
// Gemini first (24 distinct, directable voices; needs AI Gateway credit). Engines that answer 402/403 for
// lack of credit are skipped for 10 minutes (lib/gateway.js), so the chain costs no extra latency.
export const ENGINE_ORDER = ['gemini', 'gemini-lite', 'elevenlabs-v4', 'elevenlabs', 'mai', 'openai'];
