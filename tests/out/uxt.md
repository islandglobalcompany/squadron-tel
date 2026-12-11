# UX test results

182 checks, 181 passed, 0 failed, 1 known issues.

| area | check | result |
|---|---|---|
| static | index.html: no unsupported or contradicting claims (free trial, no card, SOC 2, dashboard, API, SMS, integrations, five-minute setup, fake hosts, testimonials) | pass |
| static | index.html: no placeholder links (href="#", empty, javascript:) | pass |
| static | index.html: every in-page anchor has a target | pass |
| static | index.html: every <img> has alt text | pass |
| static | index.html: every button has an accessible name | pass |
| static | index.html: one support address (info@squadron.tel) everywhere | pass |
| static | deploy.html: no unsupported or contradicting claims (free trial, no card, SOC 2, dashboard, API, SMS, integrations, five-minute setup, fake hosts, testimonials) | pass |
| static | deploy.html: no placeholder links (href="#", empty, javascript:) | pass |
| static | deploy.html: every in-page anchor has a target | pass |
| static | deploy.html: every <img> has alt text | pass |
| static | deploy.html: every button has an accessible name | pass |
| static | deploy.html: one support address (info@squadron.tel) everywhere | pass |
| static | terms.html: no unsupported or contradicting claims (free trial, no card, SOC 2, dashboard, API, SMS, integrations, five-minute setup, fake hosts, testimonials) | pass |
| static | terms.html: promises no feature Squadron lacks (judged against the code, legal mode) | pass |
| static | terms.html: none of the statements it used to make about accounts, providers, recording or texts is back | pass |
| static | terms.html: "Last updated" is on or after the 2026-12-10 rewrite | pass |
| static | terms.html: no placeholder links (href="#", empty, javascript:) | pass |
| static | terms.html: every in-page anchor has a target | pass |
| static | terms.html: every <img> has alt text | pass |
| static | terms.html: every button has an accessible name | pass |
| static | terms.html: one support address (info@squadron.tel) everywhere | pass |
| static | privacy.html: no unsupported or contradicting claims (free trial, no card, SOC 2, dashboard, API, SMS, integrations, five-minute setup, fake hosts, testimonials) | pass |
| static | privacy.html: promises no feature Squadron lacks (judged against the code, legal mode) | pass |
| static | privacy.html: none of the statements it used to make about accounts, providers, recording or texts is back | pass |
| static | privacy.html: "Last updated" is on or after the 2026-12-10 rewrite | pass |
| static | privacy.html: no placeholder links (href="#", empty, javascript:) | pass |
| static | privacy.html: every in-page anchor has a target | pass |
| static | privacy.html: every <img> has alt text | pass |
| static | privacy.html: every button has an accessible name | pass |
| static | privacy.html: one support address (info@squadron.tel) everywhere | pass |
| static | support.html: no unsupported or contradicting claims (free trial, no card, SOC 2, dashboard, API, SMS, integrations, five-minute setup, fake hosts, testimonials) | pass |
| static | support.html: no placeholder links (href="#", empty, javascript:) | pass |
| static | support.html: every in-page anchor has a target | pass |
| static | support.html: every <img> has alt text | pass |
| static | support.html: every button has an accessible name | pass |
| static | support.html: one support address (info@squadron.tel) everywhere | pass |
| static | 404.html: no unsupported or contradicting claims (free trial, no card, SOC 2, dashboard, API, SMS, integrations, five-minute setup, fake hosts, testimonials) | pass |
| static | 404.html: no placeholder links (href="#", empty, javascript:) | pass |
| static | 404.html: every in-page anchor has a target | pass |
| static | 404.html: every <img> has alt text | pass |
| static | 404.html: every button has an accessible name | pass |
| static | 404.html: one support address (info@squadron.tel) everywhere | pass |
| static | index.html: all 5 inline scripts parse | pass |
| static | index.html: every inline event handler calls a defined function | pass |
| static | deploy.html: all 2 inline scripts parse | pass |
| static | deploy.html: every inline event handler calls a defined function | pass |
| static | support.html: all 3 inline scripts parse | pass |
| static | support.html: every inline event handler calls a defined function | pass |
| static | homepage shows 24 agent cards | pass |
| static | homepage names + roles match the voice roster (what each agent says matches its card) | pass |
| static | all 24 agents open their intro with "I'm <name>, an AI agent at Squadron" | pass |
| static | live demo greeting says "an AI agent" | pass |
| static | chat widget greeting says "an AI agent" | pass |
| static | browser-voice fallback line says "an AI agent" | pass |
| static | phone call opens with "an AI agent" intro and a recording notice | pass |
| static | /api/chat greeting says "an AI agent" | pass |
| static | all 24 agents map to distinct voices on the primary engine | pass |
| static | all 24 agents have a pre-rendered /voices/<name>.mp3 (valid mp3, 40 KB to 400 KB) | pass |
| static | vercel.json routes set a long Cache-Control on /voices/* (legacy routes mode ignores top-level headers) | pass |
| static | .vercelignore does not exclude the voices folder | pass |
| static | ALEX_INDEX points at Alex | pass |
| static | every agent has its own portrait image | KNOWN ISSUE: 3 agents reuse another agent's portrait (needs new images) |
| static | every file in /api has a route | pass |
| static | every API function has a maxDuration | pass |
| static | phone turn finishes inside Twilio's 15 s webhook limit (model timeout 4.8 s + fallback) | pass |
| static | customer widget chat (publishable key + allowed origin) still answers from its own knowledge base | pass |
| static | customer widget chat refuses an origin that is not on its list | pass |
| static | customer widget chat refuses an unknown key | pass |
| static | widget.js is present for embedding | pass |
| static | no API keys or tokens committed in source | pass |
| homepage | desktop: no console or page errors on load | pass |
| homepage | desktop 1440: no horizontal scroll | pass |
| homepage | 24 agent cards, each with a labelled voice button and a picture | pass |
| homepage | hero buttons have real hrefs | pass |
| homepage | hero terminal finishes typing its command within 10 s | pass |
| homepage | terminal shows its success box | pass |
| homepage | ROI calculator matches the published plans for 4 slider settings | pass |
| homepage | FAQ renders | pass |
| homepage | 390px wide: no horizontal scroll | pass |
| homepage | 390px wide: no console errors | pass |
| homepage | 360px wide: no horizontal scroll | pass |
| homepage | 360px wide: no console errors | pass |
| homepage | 768px wide: no horizontal scroll | pass |
| homepage | 768px wide: no console errors | pass |
| homepage | with reduced motion the terminal text appears without the typing animation | pass |
| voices | clicking each of the 24 voice buttons requests that agent's pre-rendered file | pass |
| voices | each button asks for its own file (24 distinct) | pass |
| voices | previews do not touch the live voice service when the file plays | pass |
| voices | /voices/alex.mp3 returns real audio bytes with an audio content-type | pass |
| voices | Chrome decodes all 24 preview files and reports a 4 to 30 second duration | pass |
| voices | no page errors during previews | pass |
| voices | if the pre-rendered file is missing the preview asks the live voice service for that agent | pass |
| voices | when the file and the server voice are both down, the preview speaks with the browser voice (name + role) | pass |
| voices | the button returns to idle after the fallback voice finishes | pass |
| live demo | "Speak with a live agent" opens the demo modal | pass |
| live demo | Alex's greeting is requested from the voice endpoint | pass |
| live demo | demo checks /api/health once and goes straight to the Claude cascade (no OpenAI key needed) | pass |
| live demo | recognised speech appears in the transcript | pass |
| live demo | the question is sent to /api/chat in voice mode | pass |
| live demo | Alex's answer appears in the transcript | pass |
| live demo | the answer is sent to the voice endpoint with agent=Alex | pass |
| live demo | after Alex finishes speaking the mic listens again (multi-turn) | pass |
| live demo | second question carries the conversation history | pass |
| live demo | typing a question works and goes to Claude | pass |
| live demo | mic button toggles between live and muted | pass |
| live demo | Escape closes the demo and nothing keeps calling the server | pass |
| live demo | no page errors during the demo | pass |
| live demo | server voice down: Alex still greets (browser voice) | pass |
| live demo | server voice down: the conversation continues out loud | pass |
| live demo | the demo is honest about which voice is speaking | pass |
| live demo | without browser speech recognition the demo records audio and sends it to /api/stt | pass |
| live demo | transcribed audio is answered by Claude | pass |
| chat widget | chat opens and Alex greets | pass |
| chat widget | a question gets an answer from the API | pass |
| chat widget | the second message carries history so Alex keeps context | pass |
| chat widget | HTML in a reply is shown as text, never executed | pass |
| chat widget | on a server error the widget points to the support email (no fake "team will follow up") | pass |
| chat widget | no page errors in the chat widget | pass |
| deploy page | deploy page at 1440px: no horizontal scroll | pass |
| deploy page | deploy page at 1440px: no console errors | pass |
| deploy page | form labels, checkbox text, inputs and button meet 4.5:1 contrast | pass |
| deploy page | deploy page makes no free-trial / no-card claims | pass |
| deploy page | submit is disabled until the legal boxes are ticked | pass |
| deploy page | while the button is disabled the page says why | pass |
| deploy page | the anti-spam field exists, is off screen, hidden from assistive tech, skipped by Tab and empty | pass |
| deploy page | ticking both boxes enables submit | pass |
| deploy page | a server rejection is shown and the form stays usable | pass |
| deploy page | with no notification sink configured the page says so and offers a one-click email with the details, instead of promising a reply | pass |
| deploy page | form posts name, email, company, plan and the acceptance flags | pass |
| deploy page | success card does not promise a dashboard, credentials or a ready phone number | pass |
| deploy page | deploy page at 390px: no horizontal scroll | pass |
| deploy page | deploy page at 390px: no console errors | pass |
| other pages | /terms: loads (200), no errors, no horizontal scroll at 390px | pass |
| other pages | /privacy: loads (200), no errors, no horizontal scroll at 390px | pass |
| other pages | /does-not-exist: loads (404 status), no errors, no horizontal scroll at 390px | pass |
| deploy page | /deploy?plan=commander opens with Commander selected (the pricing buttons promise that) | pass |
| deploy page | with a sink configured: one-name signup (no last name) succeeds, promises the reply and the invoice, shows no fallback button | pass |
| deploy page | the sink received the request with plan, company and email | pass |
| deploy page | typing an email in the home-page box opens /deploy with it pre-filled and NOT in the web address, and the stored copy is cleared once read | pass |
| deploy page | an old /deploy?email= link still pre-fills, then the address is removed from the address bar (plan kept) | pass |
| support | the support page embeds the widget with a Squadron key | pass |
| support | the chat opens by itself on /support and Alex says it is an AI agent | pass |
| support | a topic button asks Alex (a real /api/chat call with the Squadron key) and the answer is the sound fix, not a sales line | pass |
| support | "Talk to a person" opens an email to info@squadron.tel that already contains my question and Alex's answer, and not the greeting | pass |
| support | a question Alex has no verified answer to is not guessed at: it points to the email and the person button | pass |
| support | dashboard, missing-reply, cancel, emergency and privacy questions each get the right true answer | pass |
| support | Escape closes the chat on the support page | pass |
| support | on a phone the chat does not cover /support on load; a topic tap opens it with the answer | pass |
| support | with the widget blocked, every topic is still a mailto link to info@squadron.tel and no chat call is made | pass |
| support | the tenant chat endpoint stops a flood (429 after 60 a minute) and answers normally before that | pass |
| sharing and search | home, deploy, terms, privacy and support each have a canonical URL, matching Open Graph/Twitter tags, favicon link and theme colour | pass |
| sharing and search | favicon.svg exists, is a valid SVG with the brand S glyph from the footer logo | pass |
| sharing and search | robots.txt allows the site, keeps crawlers out of /api/, and points to the sitemap | pass |
| sharing and search | sitemap.xml lists exactly the five public pages by their canonical URLs | pass |
| sharing and search | vercel.json serves static files (favicon, robots, sitemap) before the 404 route | pass |
| sharing and search | the 404 page is marked noindex | pass |
| layout | no page scrolls sideways at 320, 390, 768 or 1280 px wide | pass |
| layout | no readable text under 10.5px on any page at any size | pass |
| layout | standalone links and buttons are at least 24px in both directions | pass |
| page weight | no video starts by itself on load: every <video> has preload="none" and no autoplay attribute | pass |
| page weight | agent pictures load as ~640 px WebP, never as the full-size PNG (kept only as an error fallback) | pass |
| page weight | every agent picture declares width and height (no layout shift) and loads lazily | pass |
| page weight | desktop: no video is requested on page load; scrolling an animated card into view starts it | pass |
| page weight | desktop: scrolling the whole page requests only the small WebP pictures, no full-size PNG | pass |
| page weight | phone: no video is ever requested (still pictures only) and the "Animated" badge is not shown | pass |
| page weight | reduced-motion setting: no video is requested | pass |
| accessibility | home page at desktop: no axe-core violations (contrast, labels, landmarks, names, roles) | pass |
| accessibility | deploy page at desktop: no axe-core violations (contrast, labels, landmarks, names, roles) | pass |
| accessibility | terms page at desktop: no axe-core violations (contrast, labels, landmarks, names, roles) | pass |
| accessibility | privacy page at desktop: no axe-core violations (contrast, labels, landmarks, names, roles) | pass |
| accessibility | support (chat open) page at desktop: no axe-core violations (contrast, labels, landmarks, names, roles) | pass |
| accessibility | 404 page at desktop: no axe-core violations (contrast, labels, landmarks, names, roles) | pass |
| accessibility | home page at 320px: no axe-core violations (contrast, labels, landmarks, names, roles) | pass |
| accessibility | deploy page at 320px: no axe-core violations (contrast, labels, landmarks, names, roles) | pass |
| accessibility | terms page at 320px: no axe-core violations (contrast, labels, landmarks, names, roles) | pass |
| accessibility | privacy page at 320px: no axe-core violations (contrast, labels, landmarks, names, roles) | pass |
| accessibility | support (chat open) page at 320px: no axe-core violations (contrast, labels, landmarks, names, roles) | pass |
| accessibility | 404 page at 320px: no axe-core violations (contrast, labels, landmarks, names, roles) | pass |
| accessibility | keyboard: with the chat closed, Tab never lands inside the hidden chat window | pass |
| accessibility | keyboard: opening the chat from the button marks it expanded and moves focus to the message box | pass |
| accessibility | home page with the chat dialog open: no axe-core violations | pass |
| accessibility | keyboard: Escape closes the chat and returns focus to the chat button | pass |
