# LONGTAIL: goal for v1

Read this first. It is the single source of truth for what v1 is. If code and this file disagree, fix one of them in the same commit.

## 1. What it is

A daily word game played as a fall through a dead planet made of everything ever written.
Seven prompts a day, the same for everyone. Name one thing. The less predictable the answer, the deeper you sink.

- **Name**: the long tail of a probability distribution. It is also the thing at the bottom.
- **Tagline**: "Say something unlikely."
- **Premise (fiction, shown once)**: "They asked every machine the same question. Every machine gave the same answer. The other answers had to go somewhere."
- **You**: a small warm light, Claude's spark. It is the only warm light in the world.
- **Benchmarks**: Krillion.io for loop and feel, Slopwater for light, atmosphere and sound.
- **Status**: unofficial fan project. AI logos belong to their owners. Say so in the footer and FAQ.

Success for a first-time player: understands the rule within 10 seconds, never has a sensible answer refused without a clear retry, wants to share the result, comes back tomorrow.

## 2. Rules

1. 7 prompts per local calendar day, chosen by a seed from the date. No backend.
2. Each prompt is previewed for 2 s, then 25 s to answer.
3. Answers are graded locally into a tier. 1 point = 10 km. 700 points = 7,000 km = the core.
4. Not recognised: "I don't know that one", keep typing, no point loss. The clock pauses for 1.5 s.
5. Close misspelling: accepted as the intended answer and shown as "counted as X".
6. Same answer twice in one dive: refused, clock pauses as in rule 4.
7. Time out with text typed: the text is submitted. Unrecognised or empty: 0 points.
8. One daily dive. Past days can be played from the Archive. Archive dives never touch the streak.
9. Timers are absolute timestamps and state is saved on every transition. A reload cannot buy time or replay a fall.

| Tier | Points | Meaning |
|---|---|---|
| OBVIOUS | 10 | the first thing anyone says |
| OVERFIT | 15 | the trap: feels clever, everybody has the same clever idea |
| LIKELY | 30 | ordinary |
| UNCOMMON | 50 | you had to think |
| RARE | 70 | few get here |
| STRANGE | 85 | true, and nobody says it |
| LONGTAIL | 100 | one to three answers per prompt |

Points are flat per tier on purpose. Finer numbers would claim precision we do not have.

**Honesty rule.** Tiers are an AI model's judgement of predictability, reviewed by a second pass. Never claim player percentages, crowd data, "only you said this", complete lists, or that real machines were polled. Never attribute invented quotes to a real model or company.

## 3. The dive, beat by beat

1. **Title**: black sea under an eclipse, logotype whose last letter trails a line down out of frame. One button.
2. **Fall**: camera goes under and follows the spark. Motes stream up. Strata facts pass by.
3. **Prompt**: the world slows and a resident may drift in. Eyes open in the dark as time runs out and turn towards the text caret. One 0-1 tension value drives eyes, heartbeat, music, vignette and light, across all 25 s rather than the last 5.
4. **Release**: the typed word breaks into glowing particles and falls with the spark.
5. **Reveal**: lights drop. Tier lines rise past, each one higher in pitch. The word takes the colour of each line it crosses, so the result is never given away early. It slows near a line, then breaks through or does not. Travel time 2.6 to 5 s; deeper means faster, not just longer. Tap or any key skips it.
6. **Landing**: shock ring, chord, tier name, points, one dry line. OVERFIT and LONGTAIL each get their own performance. LONGTAIL: withhold, hold in silence, then pay out.
7. **What you could have said**: two obvious answers and two deep ones for that prompt.
8. **End**: what found you, by final depth. Score, seven marks, streak, share, answer sheet, time to next dive.

### Zones

| Depth (km) | Zone | Look | Resident |
|---|---|---|---|
| 0-1,200 | Small Talk | eclipse, black water, cold teal | **Blossom**, a jellyfish whose bell is the OpenAI knot |
| 1,200-3,000 | The Corpus | drowned stacks, grey-green, dead windows | **The Whale**, DeepSeek, huge and slow |
| 3,000-5,000 | Drift | meaning as stars, indigo and violet | **The Twins**, Gemini's four-point stars. **The Ring**, Grok, which bends light |
| 5,000-7,000 | Weights | red-black iron threads | **The Longtail**: seen in pieces all the way down, wearing a smiling mask |

### Story

Told in three thin layers, none of them blocking play: strata facts (real AI history, sourced in `docs/sources.md`), one recovered log per dive from an earlier diver (12 logs, one arc), and the creature that finds you.

**Voice**: terse, dry, human. Short sentences. No portent, no "whispers", no "echoes of", no explaining the joke. If a line sounds like a trailer, cut it.

## 4. Look and sound

- Near-black graded world, thin line filaments, translucent rim-lit creatures, one warm light. Colour comes from the zone's mood vector, always interpolated.
- UI is type and hairlines over the world. No cards, no gradients, no emoji. Body text at least 16 px, small labels at least 12 px, contrast at least 4.5:1.
- Logos are signed distance fields made at runtime from SVG paths.
- Audio is synthesised: per-zone drone and sparse generative melody with long rests, underwater filtering that closes with depth, a rising scale on the tier lines, a call for each creature, generated reverb, limiter. No audio files.
- Reduced motion: no camera plunge, no shake, no tear; cross-fades instead.

## 5. Tech

- Vite, TypeScript (strict), vanilla DOM, hand-written WebGL2 kit in `src/gl`. Zero runtime dependencies.
- **Gate**: if the kit does not produce a good bloomed frame quickly, switch to three.js.
- Creatures are GLSL functions drawn by three primitives: `surface`, `strands`, `motes`.
- Budgets: code under 100 KB gzipped, the prompt bank under 200 KB (data, fetched after first paint, so a dive never waits on the network), first load under 400 KB in all, 60 fps on a mid-range laptop, 30+ fps on a mid-range phone via adaptive resolution. Pause when hidden.
- WebGL2 missing or context lost: a readable static backdrop, and the game still plays.
- Security: static site, strict CSP, no inline script, no third-party requests, user text only ever enters the DOM through `textContent`.

```
src/gl       device, kit, post, maths
src/world    camera, zones, hero, word, eyes, creatures
src/audio    engine, music, effects
src/game     daily, matcher, scoring, state machine, storage
src/ui       screens and styles
content      prompt bank (text), facts, logs
scripts      content compiler and linter
```

### Prompt bank

- Closed categories only ("Name a fruit"), so validity can be judged. 84 prompts, 12 days before any repeat. Everyday early in the dive, darker late.
- At least 60 accepted answers per prompt plus aliases, plurals and common misspellings. Breadth beats cleverness: refusing a valid answer is the worst failure in the game.
- Every OVERFIT and LONGTAIL entry is checked by a second pass.
- One text file per prompt set. `scripts/build-content.mjs` rejects duplicates, collisions, thin tiers and bad characters.

## 6. SEO and AEO

Crawlable HTML on `/` and `/faq`, VideoGame and FAQPage JSON-LD, canonical and Open Graph tags from the configured site URL, OG image, sitemap, robots, `llms.txt`, web manifest. FAQ answers are direct and match the visible text.

## 7. Not in v1

Accounts, server, leaderboards, real crowd rarity, multiplayer, endless mode, bestiary page, wager mechanic, ads, purchases, analytics.

## 8. Decisions

| Decision | Why |
|---|---|
| No wager mechanic | Council split 2-2. It broke the 7,000 km maximum and asked for a bet on a ranking players cannot read yet |
| OVERFIT stays | Unanimous. It makes players think two levels deep |
| Unknown answers score nothing but cost little | Points for unknowns would reward gibberish |
| 4 zones, 5 creatures, Daily and Archive | Unanimous on the cut; savings go to answer lists and sound |
| Own WebGL2 kit, gated | Smaller and fully controlled, but must prove itself on screen first |

## 9. Working agreement

- Commit and push after every milestone. `main` always holds the last stable build.
- Tests only for the matcher, daily selection and scoring, and content lint.
- Look at a real screenshot before calling any visual work done, desktop and phone.
- Research: `docs/research.md`.

## 10. Milestones

- [x] Research, council, plan
- [x] M1 First frame: kit, post chain, spark, Blossom
- [x] M2 Playable dive: rules, matcher, UI, reveal
- [x] M3 Four zones, five creatures, eyes, word particles
- [x] M4 Prompt bank, facts, logs
- [x] M5 Music and effects
- [x] M6 Accessibility, performance, SEO, tests, review, merge to `main`

## 11. Known gaps after v1

- Checked only in headless Chromium with a software GPU. Frame rate, a real phone keyboard, Safari and Firefox are untested.
- The sound was measured (peak -3.6 dBFS over a simulated dive, no clipping), but nobody has listened to it yet.
- Most rare and strange answers rest on model knowledge. The doubtful longtails were looked up. Expect players to report valid answers that are refused.
- Twelve prompts per slot means prompts start repeating, in new combinations, after 12 days. Adding more is the first content job; see `content/README.md`.
