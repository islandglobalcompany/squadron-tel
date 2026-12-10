# Monte Carlo results

Seed 20261210, 500 randomized runs per harness. Gateway is a scripted mock (random errors, hangs, garbage, hostile text); this tests Squadron's code around the model.

| harness | runs | checks | violations |
|---|---:|---:|---:|
| phone-after | 500 | 48017 | 0 |
| phone-before | 500 | 36230 | 4867 |
| chat-after | 500 | 12031 | 0 |
| chat-before | 500 | 11040 | 652 |
| signup-after | 500 | 1428 | 0 |
| signup-before | 500 | 1000 | 0 |
| tts-after | 500 | 1800 | 0 |
| tts-before | 500 | 500 | 500 |
| stt | 500 | 1184 | 0 |
| intent-accuracy | 500 | 389 | 0 |
| call-state-encoding | 500 | 2892 | 0 |
| roi-calculator | 500 | 2004 | 0 |
| link-graph-random-walks | 500 | 3 | 0 |
| gateway-credential-missing | 500 | 1500 | 0 |
| credit-blocked-gateway | 500 | 6788 | 0 |

## Violations by code

### phone-before
- `phone-before:open:neither_listen_nor_end_or_both`: 500 — e.g. "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<Response>\n  <Say voice=\"Polly.Joanna-Generative\">\n    Hey there, you've reached Squadron support. I'm Alex — an AI support agent.\n    I can help you right now with billing, setup, agent voices, integrations, or anything else on your mind.\n    Go ahead and tell"
- `phone-before:open:dial_to_wrong_number`: 500 — e.g. "\n    \n  "
- `phone-before:open:gather_structure`: 500 — e.g. "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<Response>\n  <Say voice=\"Polly.Joanna-Generative\">\n    Hey there, you've reached Squadron support. I'm Alex — an AI support agent.\n    I can help you right now with billing, setup, agent voices, integrations, or anything else on your mind.\n    Go ahead and tell"
- `phone-before:open:bad_gather_action`: 500 — e.g. "/api/gather"
- `phone-before:open:bad_redirect`: 500 — e.g. "null"
- `phone-before:open:bad_turn_counter`: 500 — e.g. "/api/gather"
- `phone-before:turn:unexpected_verbs`: 484 — e.g. "Play"
- `phone-before:turn:dial_to_wrong_number`: 484 — e.g. ""
- `phone-before:turn:neither_listen_nor_end_or_both`: 160 — e.g. "<?xml version=\"1.0\" encoding=\"UTF-8\"?><Response><Say voice=\"Polly.Joanna-Generative\">The Scout plan includes 250 free voice minutes — enough to run real calls. No credit card required. You can deploy at squadron dot tel slash deploy and be live in minutes.</Say><Gather input=\"speech\" action=\"/api/ga"
- `phone-before:turn:bad_gather_action`: 160 — e.g. "/api/gather"
- `phone-before:turn:bad_redirect`: 160 — e.g. "null"
- `phone-before:turn:bad_turn_counter`: 160 — e.g. "/api/gather"
- `phone-before:turn:false_claim_in_speech`: 158 — e.g. "The Scout plan includes 250 free voice minutes — enough to run real calls. No credit card required. You can deploy at squadron dot tel slash deploy and be live in minutes. | Thanks for calling Squadron. Have a great day! | Anything else I can help with?"
- `phone-before:turn:unsupported_claim_in_speech`: 80 — e.g. "For billing questions, your current plan details are in your Squadron dashboard at app dot squadron dot tel. Refunds process within 5 business days. Is there a specific charge you want to look into? | Thanks for calling Squadron. Have a great day! | Anything else I can help with?"
- `phone-before:turn:emergency_without_911_line`: 21 — e.g. "Got it. Let me connect you with a specialist who can go deeper on this. | Please hold for just a moment."

### chat-before
- `chat-before:false_claim_in_reply`: 531 — e.g. "Our average response latency is **0.4 seconds** end-to-end. We run on Vercel Edge close to your callers."
- `chat-before:emergency_without_911`: 67 — e.g. "Phone support is powered by **Twilio** under the hood. You get a real phone number with your plan — calls route instantly when you deploy."
- `chat-before:http_500`: 27 — e.g. "{\"error\":\"FUNCTION_INVOCATION_FAILED\",\"detail\":\"message.trim is not a function\"}"
- `chat-before:valid_message_rejected_500`: 27 — e.g. "{\"x\":1} -> {\"error\":\"FUNCTION_INVOCATION_FAILED\",\"detail\":\"message.trim is not a function\"}"

### tts-before
- `tts-before:http_500`: 500 — e.g. "{\"error\":\"OPENAI_API_KEY not configured\"}"
