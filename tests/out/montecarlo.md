# Monte Carlo results

Seed 20261210, 1500 randomized runs per harness. Gateway is a scripted mock (random errors, hangs, garbage, hostile text); this tests Squadron's code around the model.

| harness | runs | checks | violations |
|---|---:|---:|---:|
| phone-after | 1500 | 145021 | 0 |
| phone-before | 1500 | 107629 | 14271 |
| chat-after | 1500 | 36756 | 0 |
| chat-before | 1500 | 32883 | 647 |
| signup-after | 1500 | 4268 | 0 |
| signup-before | 1500 | 3000 | 0 |
| tts-after | 1500 | 5402 | 0 |
| tts-before | 1500 | 1500 | 1500 |
| stt | 1500 | 3519 | 0 |
| intent-accuracy | 1500 | 1165 | 0 |
| call-state-encoding | 1500 | 8664 | 0 |
| roi-calculator | 1500 | 6004 | 0 |
| link-graph-random-walks | 1500 | 3 | 0 |
| gateway-credential-missing | 1500 | 4500 | 0 |
| credit-blocked-gateway | 1500 | 19269 | 0 |

## Violations by code

### phone-before
- `phone-before:open:neither_listen_nor_end_or_both`: 1500 — e.g. "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<Response>\n  <Say voice=\"Polly.Joanna-Generative\">\n    Hey there, you've reached Squadron support. I'm Alex — an AI support agent.\n    I can help you right now with billing, setup, agent voices, integrations, or anything else on your mind.\n    Go ahead and tell"
- `phone-before:open:dial_to_wrong_number`: 1500 — e.g. "\n    \n  "
- `phone-before:open:gather_structure`: 1500 — e.g. "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<Response>\n  <Say voice=\"Polly.Joanna-Generative\">\n    Hey there, you've reached Squadron support. I'm Alex — an AI support agent.\n    I can help you right now with billing, setup, agent voices, integrations, or anything else on your mind.\n    Go ahead and tell"
- `phone-before:open:bad_gather_action`: 1500 — e.g. "/api/gather"
- `phone-before:open:bad_redirect`: 1500 — e.g. "null"
- `phone-before:open:bad_turn_counter`: 1500 — e.g. "/api/gather"
- `phone-before:turn:unexpected_verbs`: 1448 — e.g. "Play"
- `phone-before:turn:dial_to_wrong_number`: 1448 — e.g. ""
- `phone-before:turn:neither_listen_nor_end_or_both`: 452 — e.g. "<?xml version=\"1.0\" encoding=\"UTF-8\"?><Response><Say voice=\"Polly.Joanna-Generative\">The Scout plan includes 250 free voice minutes — enough to run real calls. No credit card required. You can deploy at squadron dot tel slash deploy and be live in minutes.</Say><Gather input=\"speech\" action=\"/api/ga"
- `phone-before:turn:bad_gather_action`: 452 — e.g. "/api/gather"
- `phone-before:turn:bad_redirect`: 452 — e.g. "null"
- `phone-before:turn:bad_turn_counter`: 452 — e.g. "/api/gather"
- `phone-before:turn:false_claim_in_speech`: 265 — e.g. "The Scout plan includes 250 free voice minutes — enough to run real calls. No credit card required. You can deploy at squadron dot tel slash deploy and be live in minutes. | Thanks for calling Squadron. Have a great day! | Anything else I can help with?"
- `phone-before:turn:unsupported_claim_in_speech`: 235 — e.g. "For billing questions, your current plan details are in your Squadron dashboard at app dot squadron dot tel. Refunds process within 5 business days. Is there a specific charge you want to look into? | Thanks for calling Squadron. Have a great day! | Anything else I can help with?"
- `phone-before:turn:emergency_without_911_line`: 67 — e.g. "Got it. Let me connect you with a specialist who can go deeper on this. | Please hold for just a moment."

### chat-before
- `chat-before:false_claim_in_reply`: 327 — e.g. "Our average response latency is **0.4 seconds** end-to-end. We run on Vercel Edge close to your callers."
- `chat-before:emergency_without_911`: 166 — e.g. "Phone support is powered by **Twilio** under the hood. You get a real phone number with your plan — calls route instantly when you deploy."
- `chat-before:http_500`: 77 — e.g. "{\"error\":\"FUNCTION_INVOCATION_FAILED\",\"detail\":\"message.trim is not a function\"}"
- `chat-before:valid_message_rejected_500`: 77 — e.g. "{\"x\":1} -> {\"error\":\"FUNCTION_INVOCATION_FAILED\",\"detail\":\"message.trim is not a function\"}"

### tts-before
- `tts-before:http_500`: 1500 — e.g. "{\"error\":\"OPENAI_API_KEY not configured\"}"
