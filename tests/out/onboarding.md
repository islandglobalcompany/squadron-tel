# Onboarding simulation

Simulated customers (100,000 journeys per configuration) through the real `api/chat.js` and `api/signup.js` handlers, with page behaviour measured in real Chrome. BEFORE = commit 359f40f (the site before the true-copy rewrite), AFTER = this tree. Seed 20261210.

**Read this first.** Handler behaviour, page behaviour and the text a visitor reads are measured. How many people give up, click a fallback or believe a claim are assumptions (table at the end), identical for BEFORE and AFTER. Numbers are for comparing the two sites, not forecasts of real traffic.

## Headline (live configuration: nothing configured for signup notifications, Claude off, as in production)

| per 100,000 simulated visitors | BEFORE | AFTER |
|---|---|---|
| visitors with buying intent (excl. browsers and bots) | 89,718 | 89,850 |
| saw a promise of something that does not exist, for a thing they need | 52,399 | 0 |
| left informed (site said honestly it is not offered) | 4,263 | 43,167 |
| left because a need was neither promised nor denied | 5,475 | 5,194 |
| abandoned because of the form or page | 8,237 | 812 |
| submitted, saw a success screen, nobody was ever notified (BEFORE: logged to Vercel only) | 28,983 | 11,815 |
| request reached a person, buyer had been misled | 2,649 | 0 |
| request reached a person, wrong plan | 0 | 0 |
| request reached a person, clean | 1,489 | 9,904 |
| total requests that reach a person | 4,138 | 9,904 |

A request "reaches a person" only if a notification sink delivered it, or the visitor used the "email my request" fallback (assumed click rate 0.45), or (BEFORE only) used the Command HQ mailto link (assumed send rate 0.55). Both assume info@squadron.tel is a mailbox that exists and is read; that is unverified.

## AFTER under the three signup configurations

| | live (no sink) | sink configured | sink flaky (15% fail) |
|---|---|---|---|
| reach a person | 9,904 | 21,898 | 20,296 |
| clean leads | 9,904 | 21,898 | 20,296 |
| ghosted (nobody ever sees it) | 11,815 | 0 | 1,788 |
| abandoned by UX | 812 | 794 | 833 |
| informed bounces | 43,167 | 42,951 | 42,725 |
| spam (bot) requests that reached the sink | 0 of 14,451 | 5,357 of 14,116 | 5,336 of 14,416 |
| bot requests stopped by the honeypot | 8,924 | 8,759 | 9,080 |

Sensitivity of "reach a person" to the fallback click rate (AFTER, live): click 0.2 → 4,474; click 0.45 → 9,904; click 0.8 → 17,506.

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
| sms | 85.54% / 0% / 14.46% | 0% / 84.12% / 15.88% |
| instant_setup | 85.43% / 0% / 14.57% | 0% / 28.2% / 71.8% |
| sla | 85.96% / 0% / 14.04% | 0% / 83.31% / 16.69% |
| soc2 | 0% / 49.3% / 50.7% | 0% / 80.19% / 19.81% |
| csm | 84.83% / 0% / 15.17% | 0% / 81.27% / 18.73% |
| dashboard | 84.91% / 0% / 15.09% | 0% / 85.34% / 14.66% |
| transcripts | 84.44% / 0% / 15.56% | 0% / 74.73% / 25.27% |
| crm | 96.92% / 0% / 3.08% | 0% / 91.59% / 8.41% |
| social_proof | 84.65% / 0% / 15.35% | 0% / 64.27% / 35.73% |
| free_trial | 0% / 43.66% / 56.34% | 0% / 77.74% / 22.26% |
| white_label | 85.47% / 0% / 14.53% | 0% / 76.31% / 23.69% |
| public_api | 89.97% / 0% / 10.03% | 0% / 79.22% / 20.78% |
| webhooks | 92.41% / 0% / 7.59% | 0% / 86.58% / 13.42% |
| human_transfer | 86.16% / 0% / 13.84% | 0% / 42.12% / 57.88% |

Submitted on a plan other than the one the visitor wanted: BEFORE 10,258, AFTER 0. Visitors who opened the form on the wrong plan: BEFORE 18,133, AFTER 0.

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
| ready_buyer | 24,083 | 5.03% / 43.57% / 11.53% / 0% | 26.21% / 31.38% / 2.23% / 0% |
| comparer | 14,227 | 2.58% / 37.62% / 8.35% / 0% | 1.79% / 2.52% / 0.14% / 89.6% |
| developer | 8,083 | 7.88% / 28.2% / 11.45% / 0% | 0.89% / 1.27% / 0.1% / 93.5% |
| enterprise | 6,179 | 10% / 4.56% / 9.23% / 31.15% | 0.7% / 0.83% / 0.06% / 94.32% |
| speed_seeker | 7,989 | 4.23% / 34.73% / 8.86% / 0% | 13.82% / 15.38% / 0.98% / 14.16% |
| trial_seeker | 9,156 | 1.37% / 18.21% / 4.16% / 25.99% | 9.17% / 10.74% / 0.83% / 45.98% |
| skeptic | 6,060 | 2.91% / 27.64% / 6.8% / 0% | 9.34% / 12.08% / 0.68% / 32.74% |
| analytics_buyer | 6,111 | 5.33% / 29.82% / 9.22% / 0% | 1.36% / 1.73% / 0.1% / 90.35% |
| sms_buyer | 4,042 | 3.75% / 33.3% / 9.11% / 0% | 4.26% / 4.53% / 0.37% / 75.78% |
| handoff_buyer | 3,920 | 5.18% / 33.34% / 9.18% / 0% | 11.68% / 13.09% / 0.69% / 28.67% |

UX abandonment reasons (AFTER live): browser_email_rejected 358, disabled_submit_not_understood 306, server_error_not_fixed 91, network 57.

UX abandonment reasons (BEFORE): mailto_not_sent 3,419, disabled_submit_not_understood 3,032, browser_email_rejected 515, server_false_reject 487, last_name_required 470, server_error_not_fixed 137, plan_unreachable_by_keyboard 101, network 76.

Valid entries rejected by the server (false rejects): BEFORE 650, AFTER 0. Duplicate submissions absorbed: AFTER 0.

## Real-browser cross-check

- before: 300 journeys driven through the real page; Chrome and the simulation agreed on whether a request was sent in 98.33% of them; the success or error screen matched the server's answer in 100%; first mismatches: [{"cat":"idn_domain","email":"olga@münchen-northwind.io","predicted":"block:workEmail","observed":"request","prof":"iphone"},{"cat":"idn_domain","email":"tom@münchen-mail.acme.co.uk","predicted":"block:workEmail","observed":"request","prof":"desktop"},{"cat":"idn_domain","email":"sam@münchen-northwind.io","predicted":"block:workEmail","observed":"request","prof":"small"}].
- after: 300 journeys driven through the real page; Chrome and the simulation agreed on whether a request was sent in 98% of them; the success or error screen matched the server's answer in 100%; first mismatches: [{"cat":"idn_domain","email":"olga@münchen-northwind.io","predicted":"block:workEmail","observed":"request","prof":"iphone"},{"cat":"idn_domain","email":"tom@münchen-mail.acme.co.uk","predicted":"block:workEmail","observed":"request","prof":"desktop"},{"cat":"idn_domain","email":"sam@münchen-northwind.io","predicted":"block:workEmail","observed":"request","prof":"small"}].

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
