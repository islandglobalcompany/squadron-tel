# Onboarding simulation

Simulated customers (4,000 journeys per configuration) through the real `api/chat.js` and `api/signup.js` handlers, with page behaviour measured in real Chrome. BEFORE = commit 359f40f (the site before the true-copy rewrite), AFTER = this tree. Seed 20261210.

**Read this first.** Handler behaviour, page behaviour and the text a visitor reads are measured. How many people give up, click a fallback or believe a claim are assumptions (table at the end), identical for BEFORE and AFTER. Numbers are for comparing the two sites, not forecasts of real traffic.

## Headline (live configuration: nothing configured for signup notifications, Claude off, as in production)

| per 4,000 simulated visitors | BEFORE | AFTER |
|---|---|---|
| visitors with buying intent (excl. browsers and bots) | 3,593 | 3,578 |
| saw a promise of something that does not exist, for a thing they need | 2,114 | 0 |
| left informed (site said honestly it is not offered) | 165 | 1,718 |
| left because a need was neither promised nor denied | 223 | 221 |
| abandoned because of the form or page | 328 | 19 |
| submitted, saw a success screen, nobody was ever notified (BEFORE: logged to Vercel only) | 1,176 | 478 |
| request reached a person, buyer had been misled | 109 | 0 |
| request reached a person, wrong plan | 0 | 0 |
| request reached a person, clean | 52 | 450 |
| total requests that reach a person | 161 | 450 |

A request "reaches a person" only if a notification sink delivered it, or the visitor used the "email my request" fallback (assumed click rate 0.45), or (BEFORE only) used the Command HQ mailto link (assumed send rate 0.55). Both assume info@squadron.tel is a mailbox that exists and is read; that is unverified.

## AFTER under the three signup configurations

| | live (no sink) | sink configured | sink flaky (15% fail) |
|---|---|---|---|
| reach a person | 450 | 826 | 774 |
| clean leads | 450 | 826 | 774 |
| ghosted (nobody ever sees it) | 478 | 0 | 63 |
| abandoned by UX | 19 | 30 | 34 |
| informed bounces | 1,718 | 1,767 | 1,780 |
| spam (bot) requests that reached the sink | 0 of 582 | 165 of 577 | 143 of 568 |
| bot requests stopped by the honeypot | 366 | 412 | 425 |

Sensitivity of "reach a person" to the fallback click rate (AFTER, live): click 0.2 → 218; click 0.45 → 450; click 0.8 → 775.

## What the pages and replies promise (independent ledger)

| surface | BEFORE broken / promises | AFTER broken / promises |
|---|---|---|
| index.html | 45 / 45 | 0 / 0 |
| deploy.html | 4 / 4 | 0 / 0 |
| terms+privacy (legal boilerplate) | 16 | 16 |
| Alex chat replies (4,000 visitor questions, real handler) | 1,105 broken | 0 broken |
| Alex asked about a feature it lacks: said so | 14.18% | 79.15% |
| Alex asked about a feature it lacks: did not say either way | 71.56% | 20.85% |
| phone replies (4,000 calls, real handler) | 765 broken | 142 broken |
| phone greeting | 0 broken | 0 broken |
| invented replies (Claude on, 200 scripted false promises) that reached the visitor, chat / phone | 200 / 200 | 0 / 0 |

Examples still flagged AFTER:
- Q: is setup instant → human_transfer: It's done by hand with our team.
- Q: how do I get started → human_transfer: It's done by hand with our team.
- Q: can I go live today → human_transfer: It's done by hand with our team.
- Q: is setup instant → human_transfer: It's done by hand with our team.
- Q: is setup instant → human_transfer: It's done by hand with our team.
- Q: How long does setup take? → human_transfer: It's done by hand with our team.

Legal pages (not part of a visitor journey, shown for completeness): 
- terms.html public_api: They govern your access to and use of Squadron, including squadron.tel, every subdomain, e
- terms.html sms: You consent to receive electronic communications from us (including email, in-app messages
- terms.html white_label: resell, sublicense, lease, white-label or commercially exploit the Service or its outputs 
- privacy.html public_api: Information collected automatically: IP address, device and browser identifiers, operating
- privacy.html dashboard: Information from third parties: sign-in providers (such as Apple or Google), payment proce

## What visitors learned about the thing they came for (after reading the page and, if they asked, Alex)

| need | BEFORE promised falsely / said no / silent | AFTER promised falsely / said no / silent |
|---|---|---|
| sms | 86.59% / 0% / 13.41% | 0% / 85.33% / 14.67% |
| instant_setup | 87.17% / 8.22% / 4.61% | 0% / 27.83% / 72.17% |
| sla | 88.54% / 0% / 11.46% | 0% / 86.07% / 13.93% |
| soc2 | 0% / 47.54% / 52.46% | 0% / 84.92% / 15.08% |
| csm | 88.71% / 0% / 11.29% | 0% / 81.45% / 18.55% |
| dashboard | 82.1% / 0% / 17.9% | 0% / 84.87% / 15.13% |
| transcripts | 84.96% / 0% / 15.04% | 0% / 70.23% / 29.77% |
| crm | 97.26% / 0% / 2.74% | 0% / 92.55% / 7.45% |
| social_proof | 88.32% / 0% / 11.68% | 0% / 64.38% / 35.62% |
| free_trial | 0% / 38.78% / 61.22% | 0% / 82.06% / 17.94% |
| white_label | 81.94% / 0% / 18.06% | 0% / 82.89% / 17.11% |
| public_api | 90.09% / 0% / 9.91% | 0% / 79.4% / 20.6% |
| webhooks | 91.59% / 0% / 8.41% | 0% / 85.37% / 14.63% |
| human_transfer | 84.8% / 0% / 15.2% | 0% / 46.55% / 53.45% |

Submitted on a plan other than the one the visitor wanted: BEFORE 394, AFTER 0. Visitors who opened the form on the wrong plan: BEFORE 711, AFTER 0.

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
| ready_buyer | 978 | 4.46% / 43.51% / 11.66% / 0% | 30.67% / 33.03% / 1.33% / 0% |
| comparer | 564 | 2.23% / 38.7% / 8.22% / 0% | 2.48% / 1.95% / 0.18% / 90.6% |
| developer | 335 | 8.11% / 29.43% / 11.41% / 0% | 2.69% / 0.9% / 0% / 92.24% |
| enterprise | 244 | 11.46% / 3.95% / 6.72% / 30.83% | 0.82% / 0.82% / 0% / 95.9% |
| speed_seeker | 345 | 3.95% / 34.87% / 11.18% / 4.28% | 11.01% / 15.94% / 0.58% / 15.65% |
| trial_seeker | 340 | 0.87% / 17.78% / 4.96% / 21.57% | 8.53% / 7.94% / 0% / 48.82% |
| skeptic | 233 | 3.27% / 23.36% / 7.01% / 0% | 11.59% / 10.3% / 0% / 33.48% |
| analytics_buyer | 215 | 7.08% / 27.43% / 7.52% / 0% | 2.33% / 1.4% / 0.47% / 88.84% |
| sms_buyer | 150 | 3.35% / 37.43% / 7.82% / 0% | 4.67% / 4.67% / 0.67% / 78% |
| handoff_buyer | 174 | 2.34% / 39.18% / 7.6% / 0% | 10.92% / 13.22% / 0.57% / 33.33% |

UX abandonment reasons (AFTER live): disabled_submit_not_understood 12, browser_email_rejected 6, server_error_not_fixed 1.

UX abandonment reasons (BEFORE): mailto_not_sent 142, disabled_submit_not_understood 127, server_false_reject 21, last_name_required 14, server_error_not_fixed 10, browser_email_rejected 9, plan_unreachable_by_keyboard 4, network 1.

Valid entries rejected by the server (false rejects): BEFORE 30, AFTER 0. Duplicate submissions absorbed: AFTER 0.

## Real-browser cross-check

- before: 24 journeys driven through the real page; Chrome and the simulation agreed on whether a request was sent in 100% of them; the success or error screen matched the server's answer in 100%.
- after: 24 journeys driven through the real page; Chrome and the simulation agreed on whether a request was sent in 100% of them; the success or error screen matched the server's answer in 100%.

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
