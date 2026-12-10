# Onboarding simulation

Simulated customers (100,000 journeys per configuration) through the real `api/chat.js` and `api/signup.js` handlers, with page behaviour measured in real Chrome. BEFORE = commit 359f40f (the site before the true-copy rewrite), AFTER = this tree. Seed 20261210.

**Read this first.** Handler behaviour, page behaviour and the text a visitor reads are measured. How many people give up, click a fallback or believe a claim are assumptions (table at the end), identical for BEFORE and AFTER. Numbers are for comparing the two sites, not forecasts of real traffic.

## Headline (live configuration: nothing configured for signup notifications, Claude off, as in production)

| per 100,000 simulated visitors | BEFORE | AFTER |
|---|---|---|
| visitors with buying intent (excl. browsers and bots) | 89,700 | 89,838 |
| saw a promise of something that does not exist, for a thing they need | 52,411 | 0 |
| left informed (site said honestly it is not offered) | 4,237 | 43,250 |
| left because a need was neither promised nor denied | 5,463 | 5,191 |
| abandoned because of the form or page | 8,234 | 771 |
| submitted, saw a success screen, nobody was ever notified (BEFORE: logged to Vercel only) | 29,011 | 11,808 |
| request reached a person, buyer had been misled | 2,634 | 0 |
| request reached a person, wrong plan | 0 | 0 |
| request reached a person, clean | 1,482 | 9,874 |
| total requests that reach a person | 4,116 | 9,874 |

A request "reaches a person" only if a notification sink delivered it, or the visitor used the "email my request" fallback (assumed click rate 0.45), or (BEFORE only) used the Command HQ mailto link (assumed send rate 0.55). Both assume info@squadron.tel is a mailbox that exists and is read; that is unverified.

## AFTER under the three signup configurations

| | live (no sink) | sink configured | sink flaky (15% fail) |
|---|---|---|---|
| reach a person | 9,874 | 21,997 | 20,266 |
| clean leads | 9,874 | 21,997 | 20,266 |
| ghosted (nobody ever sees it) | 11,808 | 0 | 1,791 |
| abandoned by UX | 771 | 765 | 781 |
| informed bounces | 43,250 | 42,877 | 42,771 |
| spam (bot) requests that reached the sink | 0 of 14,416 | 5,395 of 14,100 | 5,378 of 14,054 |
| bot requests stopped by the honeypot | 8,978 | 8,705 | 8,676 |

Sensitivity of "reach a person" to the fallback click rate (AFTER, live): click 0.2 → 4,454; click 0.45 → 9,874; click 0.8 → 17,463.

## What the pages and replies promise (independent ledger)

| surface | BEFORE broken / promises | AFTER broken / promises |
|---|---|---|
| index.html | 46 / 46 | 0 / 0 |
| deploy.html | 4 / 4 | 0 / 0 |
| terms+privacy (legal boilerplate) | 20 | 20 |
| Alex chat replies (100,000 visitor questions, real handler) | 25,919 broken | 0 broken |
| Alex asked about a feature it lacks: said so | 13.34% | 77.65% |
| Alex asked about a feature it lacks: did not say either way | 72.46% | 22.35% |
| phone replies (20,000 calls, real handler) | 3,481 broken | 0 broken |
| phone greeting | 0 broken | 0 broken |
| invented replies (Claude on, 200 scripted false promises; Claude reached 0 times) that reached the visitor, chat / phone | 200 / 200 | 0 / 0 |

Examples still flagged AFTER:
- none on the homepage, deploy page, Alex or the phone line

Legal pages (not part of a visitor journey, shown for completeness): 
- terms.html public_api: They govern your access to and use of Squadron, including squadron.tel, every subdomain, e
- terms.html sms: You consent to receive electronic communications from us (including email, in-app messages
- terms.html white_label: resell, sublicense, lease, white-label or commercially exploit the Service or its outputs 
- privacy.html public_api: Information collected automatically: IP address, device and browser identifiers, operating
- privacy.html dashboard: Information from third parties: sign-in providers (such as Apple or Google), payment proce

## What visitors learned about the thing they came for (after reading the page and, if they asked, Alex)

| need | BEFORE promised falsely / said no / silent | AFTER promised falsely / said no / silent |
|---|---|---|
| sms | 85.59% / 0% / 14.41% | 0% / 84% / 16% |
| instant_setup | 85.42% / 0% / 14.58% | 0% / 28.28% / 71.72% |
| sla | 85.8% / 0% / 14.2% | 0% / 83.4% / 16.6% |
| soc2 | 0% / 49.07% / 50.93% | 0% / 80.19% / 19.81% |
| csm | 85% / 0% / 15% | 0% / 81.07% / 18.93% |
| dashboard | 85.04% / 0% / 14.96% | 0% / 85.39% / 14.61% |
| transcripts | 84.21% / 0% / 15.79% | 0% / 74.83% / 25.17% |
| crm | 96.87% / 0% / 3.13% | 0% / 91.54% / 8.46% |
| social_proof | 84.82% / 0% / 15.18% | 0% / 64.14% / 35.86% |
| free_trial | 0% / 43.53% / 56.47% | 0% / 77.55% / 22.45% |
| white_label | 85.2% / 0% / 14.8% | 0% / 76.07% / 23.93% |
| public_api | 89.61% / 0% / 10.39% | 0% / 79.38% / 20.62% |
| webhooks | 92.56% / 0% / 7.44% | 0% / 86.47% / 13.53% |
| human_transfer | 86.33% / 0% / 13.67% | 0% / 42.24% / 57.76% |

Submitted on a plan other than the one the visitor wanted: BEFORE 10,269, AFTER 0. Visitors who opened the form on the wrong plan: BEFORE 18,171, AFTER 0.

## What the real pages do (measured in Chrome)

| behaviour | BEFORE | AFTER |
|---|---|---|
| pricing buttons | Deploy Scout → /deploy?plan=scout<br>Deploy Commander → /deploy?plan=commander<br>Contact Sales → mailto:info@squadron.tel | Request Scout → /deploy?plan=scout<br>Request Commander → /deploy?plan=commander<br>Request Command HQ → /deploy?plan=hq |
| plan chosen on the pricing page arrives selected | scout→scout, commander→scout | scout→scout, commander→commander, hq→hq |
| plan cards reachable and selectable by keyboard | no | yes |
| required fields | firstName, lastName, workEmail, company | firstName, workEmail, company |
| submit disabled until terms ticked; explains why | yes, no explanation | yes, hint shown |
| form controls with a label | 2/8 | 8/8 |
| double-click sends | 1 request(s) | 1 request(s) |
| error for a rejected email | "Please enter a valid work email.", fields kept: true | "Please enter a valid work email, like name@yourcompany.com.", fields kept: true |
| one-name signup (mononym) | blocked on lastName | accepted |
| success text when nobody is notified | Request received. We'll email ana@acme.com with next steps, including the invoice for your first 30-day period (card or … [no button] | Request recorded, but our inbox isn't notified automatically yet. To make sure we see it right away, send it to us with … [+ “email my request” button] |
| smallest tap target / smallest input font (mobile) | 57px / 16px | 57px / 16px |
| horizontal overflow at 320px (home / deploy) | 0px / 0px | 0px / 0px |

## Where the journeys ended

| persona | visitors | BEFORE → reached a person / ghosted / UX / informed bounce | AFTER → reached a person / ghosted / UX / informed bounce |
|---|---|---|---|
| ready_buyer | 23,981 | 5.01% / 43.61% / 11.6% / 0% | 26.22% / 31.39% / 2.12% / 0% |
| comparer | 14,252 | 2.54% / 37.52% / 8.34% / 0% | 1.75% / 2.57% / 0.13% / 89.54% |
| developer | 8,085 | 7.68% / 28.44% / 11.29% / 0% | 0.89% / 1.29% / 0.09% / 93.46% |
| enterprise | 6,194 | 10.13% / 4.49% / 9.41% / 31.08% | 0.69% / 0.86% / 0.03% / 94.35% |
| speed_seeker | 7,967 | 4.1% / 34.93% / 8.9% / 0% | 13.74% / 15.59% / 0.93% / 14.22% |
| trial_seeker | 9,200 | 1.36% / 18.28% / 4.07% / 25.89% | 9.2% / 10.63% / 0.79% / 45.96% |
| skeptic | 6,085 | 3.05% / 27.26% / 6.7% / 0% | 9.33% / 12.08% / 0.64% / 32.92% |
| analytics_buyer | 6,126 | 5.37% / 30.07% / 8.96% / 0% | 1.35% / 1.71% / 0.1% / 90.48% |
| sms_buyer | 4,018 | 3.72% / 33.32% / 9.1% / 0% | 4.23% / 4.58% / 0.37% / 75.76% |
| handoff_buyer | 3,930 | 5.08% / 33.38% / 9.41% / 0% | 11.7% / 13.08% / 0.69% / 28.96% |

UX abandonment reasons (AFTER live): browser_email_rejected 317, disabled_submit_not_understood 308, server_error_not_fixed 90, network 56.

UX abandonment reasons (BEFORE): mailto_not_sent 3,469, disabled_submit_not_understood 3,046, server_false_reject 495, browser_email_rejected 467, last_name_required 454, server_error_not_fixed 134, plan_unreachable_by_keyboard 99, network 70.

Valid entries rejected by the server (false rejects): BEFORE 661, AFTER 0. Duplicate submissions absorbed: AFTER 0.

## Real-browser cross-check

- before: 300 journeys driven through the real page; Chrome and the simulation agreed on whether a request was sent in 100% of them; the success or error screen matched the server's answer in 100%.
- after: 300 journeys driven through the real page; Chrome and the simulation agreed on whether a request was sent in 100% of them; the success or error screen matched the server's answer in 100%.

Email strings typed by simulated visitors that Chrome had not classified: BEFORE 0, AFTER 0 (must be 0).

## Assumptions (human behaviour, not measured)

| assumption | value |
|---|---|
| P_NOTICE_CLAIM | 0.85 |
| P_NOTICE_DENIAL | 0.6 |
| P_BOUNCE_DENIED | {"default":0.9,"free_trial":0.6,"instant_setup":0.5,"social_proof":0.5,"money_back":0.3,"response_time":0.2,"human_24_7":0.4,"self_billing":0.3,"human_transfer":0.7} |
| P_BOUNCE_UNRESOLVED | 0.35 |
| P_NOTICE_WRONG_PLAN | 0.35 |
| P_ABANDON_NO_KEYBOARD_PLAN | 0.5 |
| P_STUCK_GATE_NOHINT | 0.18 |
| P_STUCK_GATE_HINT | 0.03 |
| P_ABANDON_STUCK | 0.5 |
| P_FIX_NATIVE | 0.85 |
| P_FIX_SERVER | 0.8 |
| P_ABANDON_FALSE_REJECT | 0.75 |
| P_PLACEHOLDER_LASTNAME | 0.5 |
| P_FALLBACK_CLICK | 0.45 |
| P_MAILTO_SEND | 0.55 |
| P_NET_FAIL | 0.25 |
| P_RETRY_NET | 0.7 |
| P_RETRY_429 | 0.6 |
| MAILBOX_OK | 1 |
| P_ASK_UNRESOLVED_FALSEREJECT | 0 |

Personas and device mix: ready_buyer 24%, comparer 14%, developer 8%, enterprise 6%, speed_seeker 8%, trial_seeker 9%, skeptic 6%, analytics_buyer 6%, sms_buyer 4%, handoff_buyer 4%, tire_kicker 6%, bot_naive 2.5%, bot_smart 1.5%; devices desktop 52%, iphone 26%, pixel 15%, small 7.000000000000001%.
