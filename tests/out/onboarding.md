# Onboarding simulation

Simulated customers (3,000 journeys per configuration) through the real `api/chat.js` and `api/signup.js` handlers, with page behaviour measured in real Chrome. BEFORE = commit 359f40f (the site before the true-copy rewrite), AFTER = this tree. Seed 20261210.

**Read this first.** Handler behaviour, page behaviour and the text a visitor reads are measured. How many people give up, click a fallback or believe a claim are assumptions (table at the end), identical for BEFORE and AFTER. Numbers are for comparing the two sites, not forecasts of real traffic.

## Headline (live configuration: nothing configured for signup notifications, Claude off, as in production)

| per 3,000 simulated visitors | BEFORE | AFTER |
|---|---|---|
| visitors with buying intent (excl. browsers and bots) | 2,681 | 2,680 |
| saw a promise of something that does not exist, for a thing they need | 1,598 | 0 |
| left informed (site said honestly it is not offered) | 129 | 1,299 |
| left because a need was neither promised nor denied | 187 | 170 |
| abandoned because of the form or page | 194 | 17 |
| submitted, saw a success screen, nobody was ever notified (BEFORE: logged to Vercel only) | 894 | 349 |
| request reached a person, buyer had been misled | 64 | 0 |
| request reached a person, wrong plan | 0 | 0 |
| request reached a person, clean | 48 | 332 |
| total requests that reach a person | 112 | 332 |

A request "reaches a person" only if a notification sink delivered it, or the visitor used the "email my request" fallback (assumed click rate 0.45), or (BEFORE only) used the Command HQ mailto link (assumed send rate 0.55). Both assume info@squadron.tel is a mailbox that exists and is read; that is unverified.

## AFTER under the three signup configurations

| | live (no sink) | sink configured | sink flaky (15% fail) |
|---|---|---|---|
| reach a person | 332 | 645 | 590 |
| clean leads | 332 | 645 | 590 |
| ghosted (nobody ever sees it) | 349 | 0 | 44 |
| abandoned by UX | 17 | 27 | 25 |
| informed bounces | 1,299 | 1,304 | 1,307 |
| spam (bot) requests that reached the sink | 0 of 440 | 109 of 439 | 80 of 472 |
| bot requests stopped by the honeypot | 286 | 330 | 392 |

Sensitivity of "reach a person" to the fallback click rate (AFTER, live): click 0.2 → 162; click 0.45 → 332; click 0.8 → 570.

## What the pages and replies promise (independent ledger)

| surface | BEFORE broken / promises | AFTER broken / promises |
|---|---|---|
| index.html | 46 / 46 | 0 / 0 |
| deploy.html | 4 / 4 | 0 / 0 |
| terms+privacy (legal boilerplate) | 20 | 20 |
| Alex chat replies (3,000 visitor questions, real handler) | 788 broken | 0 broken |
| Alex asked about a feature it lacks: said so | 14.18% | 78.59% |
| Alex asked about a feature it lacks: did not say either way | 71.24% | 21.41% |
| phone replies (3,000 calls, real handler) | 501 broken | 0 broken |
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
| sms | 80.62% / 0% / 19.38% | 0% / 86.73% / 13.27% |
| instant_setup | 88.24% / 0% / 11.76% | 0% / 26.29% / 73.71% |
| sla | 88% / 0% / 12% | 0% / 84.57% / 15.43% |
| soc2 | 0% / 51.64% / 48.36% | 0% / 88.55% / 11.45% |
| csm | 90.7% / 0% / 9.3% | 0% / 82.56% / 17.44% |
| dashboard | 82.86% / 0% / 17.14% | 0% / 84.69% / 15.31% |
| transcripts | 86.14% / 0% / 13.86% | 0% / 67.74% / 32.26% |
| crm | 96.85% / 0% / 3.15% | 0% / 92.11% / 7.89% |
| social_proof | 87.43% / 0% / 12.57% | 0% / 67.2% / 32.8% |
| free_trial | 0% / 42.96% / 57.04% | 0% / 84.41% / 15.59% |
| white_label | 85.96% / 0% / 14.04% | 0% / 84.62% / 15.38% |
| public_api | 87.74% / 0% / 12.26% | 0% / 78.63% / 21.37% |
| webhooks | 90.09% / 0% / 9.91% | 0% / 85.48% / 14.52% |
| human_transfer | 84.09% / 0% / 15.91% | 0% / 45.19% / 54.81% |

Submitted on a plan other than the one the visitor wanted: BEFORE 315, AFTER 0. Visitors who opened the form on the wrong plan: BEFORE 548, AFTER 0.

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
| ready_buyer | 705 | 6.01% / 48.09% / 7.92% / 0% | 29.93% / 33.76% / 1.56% / 0% |
| comparer | 418 | 2.03% / 35.81% / 8.11% / 0% | 2.87% / 2.15% / 0.24% / 89.71% |
| developer | 248 | 4.25% / 26.89% / 9.43% / 0% | 2.82% / 1.21% / 0% / 91.94% |
| enterprise | 175 | 8% / 6.29% / 8.57% / 31.43% | 1.71% / 0% / 0% / 96% |
| speed_seeker | 251 | 3.36% / 33.61% / 7.98% / 0% | 11.55% / 13.15% / 1.2% / 13.94% |
| trial_seeker | 263 | 1.06% / 17.25% / 4.23% / 26.06% | 10.65% / 8.37% / 0% / 49.43% |
| skeptic | 186 | 1.64% / 28.42% / 8.2% / 0% | 10.75% / 11.29% / 0% / 33.87% |
| analytics_buyer | 186 | 5.94% / 31.19% / 6.44% / 0% | 2.15% / 1.61% / 0% / 88.17% |
| sms_buyer | 113 | 5.43% / 34.88% / 5.43% / 0% | 5.31% / 3.54% / 0.88% / 80.53% |
| handoff_buyer | 135 | 4.55% / 37.88% / 2.27% / 0% | 8.89% / 11.85% / 0.74% / 33.33% |

UX abandonment reasons (AFTER live): disabled_submit_not_understood 9, browser_email_rejected 8.

UX abandonment reasons (BEFORE): mailto_not_sent 84, disabled_submit_not_understood 81, last_name_required 11, browser_email_rejected 7, server_false_reject 5, plan_unreachable_by_keyboard 4, network 1, server_error_not_fixed 1.

Valid entries rejected by the server (false rejects): BEFORE 9, AFTER 0. Duplicate submissions absorbed: AFTER 0.

## Real-browser cross-check

- before: not run.
- after: not run.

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
