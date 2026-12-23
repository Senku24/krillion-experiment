# Research: Krillion.io and Slopwater

What we learned from the two references, and what Longtail did with it. Snapshot: 23 December 2026. Longtail's own rules are in [goal.md](../goal.md).

## How to read this

- **[code]** Observed in shipped client code. Read statically: Slopwater was never run or heard, so nothing here says how fast it is.
- **[source]** Reported by the linked page. Not independently checked. Links were recorded during research and not reopened for this document.
- **[inferred]** Our conclusion.
- **[repo]** Checked against Longtail's own source.

Limits: Krillion's server grading, party page and pack renderers were not available. All Slopwater code claims are about the Opus 5.6 edition, and most of its scene modules were missing, so "not found" does not mean "absent". Do not reuse either game's code, art, names or copy.

## Krillion

A daily word game: seven shared prompts, 25 seconds each, rarer answers sink you deeper.

### Rendering

- React and Next own the state. A small imperative engine draws the sea on two viewport-sized 2D canvases, and one tall DOM layer holds the text. No WebGL. [code]
- One scale for everything: 1 m is 2 CSS px. One `translate3d` moves all DOM content from the camera value the canvas uses, so the two cannot drift apart. [code]
- Water is a three-stop gradient sampled from seven depth colours. Vignette strength also follows depth. [code]

### Animation, camera and reveal

- The camera has two stages: an eased tween moves the target, then the view follows it exponentially at 6/s. No spring. [code]
- An answer falls 10 to 910 m in 3.0 to 4.6 s. Distance grows about 90 times, time about 1.5 times. [code] A better answer is therefore faster, not longer, and you feel the result before you read it. [inferred]
- Dashed tier lines appear below you and light, chirp and burst as you cross them. [code] They turn one hidden number into a race past visible thresholds. [inferred]
- Every tier has its own opening and landing. The top tier freezes the depth counter, holds for 1 s, then pays out in separate beats. [code]
- Two wrapping dust layers, at 0.35-0.85 and 1.15-1.6 parallax, are the only parallax. [code] They carry the sense of speed. [inferred]

### Game loop

- Preview 3 s, answer 25 s, fall, next. Timers are absolute timestamps saved on every transition, so a reload buys no time. [code]
- React calls the engine through 12 verbs. A small cursor records what has been played, so a re-render or reload never replays a fall. [code]
- Tiers are assigned in advance, from a familiarity database or with LLM help and a manual pass. They are not the share of players who gave an answer. [source: [FAQ](https://krillion.io/faq)]
- "Too Clever" scores 15 for the famous obscure pick. [code] It makes players think two levels deep, and is the best rule in the game. [inferred]

### Performance

- Canvas resolution is a pixel budget, 8.3M normally and 1.5M in low-power mode, with device pixel ratio capped at 2. [code]
- The loop runs uncapped while something moves, at 30 fps when idle, and stops when hidden. [code]
- The engine is about 18.5 KB gzipped; all JavaScript we captured is about 240 KB. [code]

### Audio

- Every sound is synthesised, with no files. There is no music, ambience or reverb, and depth changes nothing. [code]
- Falling pitch with a closing filter means down; the reverse means up. [code]
- A stuck audio context is thrown away and rebuilt, and late sounds are dropped. [code]

### Weaknesses found in the code

- The falling answer has its tier colour from the first frame, so the reveal gives itself away. [code]
- A continuous urgency value is computed, but the visible tension arrives only in the last 5 s. [code]
- Reduced motion still runs the full camera fall. [code]
- No skip was found for the preview or the fall. The result is not announced to screen readers. [code]
- No landmark sits between 980 and 3,800 m, only roaming fish and fact text. [code]

### Reception

- The maker reports 6 million daily players. We found no independent audit. [source: [Fast Company, via Yahoo](https://tech.yahoo.com/puzzles/connections/articles/krillion-hooking-gen-z-gen-100000942.html)]
- Praised for score sharing [source: [TechRadar](https://www.techradar.com/phones/krillion-has-taken-the-internet-by-storm-i-spoke-to-gamers-and-publishers-about-what-the-browser-based-trivia-phenomenon-could-mean-for-the-future-of-mobile-gaming-i-play-it-every-day-when-i-wake-up)], for rewarding being different [source: [NYT, republished](https://dnyuz.com/2026/12/05/with-the-trivia-game-krillion-gen-z-gets-niche/)], and for sound and animation [source: [Fortune](https://fortune.com/2026/12/06/krillion-wordle-daily-brain-games/)].
- Autocorrect was first too loose, turning junk into high scores [source: [Dexerto](https://www.dexerto.com/twitch/krillion-creator-considers-scrapping-autocorrect-as-ludwig-gets-best-score-blindfolded-3431914/)], then blamed for refusing correct answers [source: [Reddit](https://www.reddit.com/r/Krillion/comments/1yee0bu/)].
- Players also complain about valid niche answers being refused [source: [Reddit](https://www.reddit.com/r/Krillion/comments/1yp760m/)], a US bias [source: [Reddit](https://www.reddit.com/r/Krillion/comments/1xf13n1/)] and long animations [source: [Hacker News](https://news.ycombinator.com/item?id=50127851)].
- Some players object to art they believe is AI-made. [source: [Reddit](https://www.reddit.com/r/PixelArt/comments/1yef0qs/)]

## Slopwater

An underwater exploration game with no fail state that we could find. [code] There is one edition per AI model: Astra made the first, Opus 5.6 the second. [source: [Neon Game Wall](https://neongamewall.com/game/slopwater-opus)]

### Rendering

- WebGL2 in linear half-float colour, with WebGPU by default only on Apple Silicon Chromium. No MSAA; an edge pass, an upscaler and a sharpener finish the frame. [code]
- One analytic water function ends every material and the background. Absorption is nearly neutral and the hue sits in the scattered light. [code] That is why warm lamps stay warm at a distance. [inferred]
- About 20 biomes each set fog, exposure, saturation, contrast and particles, and blend into each other. [code]
- Bloom is weak and wide, about 3%. Grain doubles as dither and fades out in true black, so dark gradients do not band. [code]
- Lamp halos are a closed-form integral. The lamp beam is ray-marched at half or third resolution and filtered over time. [code]
- Marine snow is 11,000 points in a box that wraps around the camera, lit by the scene's lights. Specks smaller than a pixel dim instead of shrinking. [code]

### Animation, camera and pacing

- Field of view widens by up to 8 degrees with speed. The aim trails the velocity slightly, and shake is trauma squared. One motion setting scales these effects down, to zero if wanted. [code]
- Guidance needs no text: one warm window in the dark, a sonar ping that the target answers, and lights that lead you. [code]

### Performance

- Four quality tiers. A phone gets 0.8M to 4M pixels, and lower tiers cut volume steps, shadows and particles. [code]
- A governor judges short windows of frames, drops resolution quickly and raises it cautiously. It changes the viewport, not the textures, so a step allocates nothing. [code]
- It loads about 5.5 MB before the title. [source: [Neon Game Wall](https://neongamewall.com/game/slopwater-opus)]
- The first build ran at 3 fps, because the model could not measure that in the cloud. [source: [maker's video](https://www.youtube.com/watch?v=ezKv7ToxU60)]

### Audio

- Sound comes from pre-rendered MP3 reels. The score is assembled at run time from about 36 short motifs. [code]
- Each place sets key, mode, tempo (32 to 46 bpm in the places we listed), instruments and long rests. Discovering something plays a chord. The theme reaches its tonic only at the ending. [code]
- Separate filters for water, air and brine change what you hear with where you are. Two giants are heard before they can be seen. [code]

### Reception

- Replies to the [announcement](https://x.com/theo/status/2135100311656366451) praised the music, the ambience and the eclipse. They criticised some sound effects, glitches, disconnected scenes and dead time, and asked for real mechanics. [source]

## What Longtail did with it

All "Longtail" cells are [repo]. The reasons are ours.

### Took

| From | Idea | Where |
|---|---|---|
| Krillion | Seven shared prompts, 25 s, flat points per tier, the clever-answer trap (Overfit) | `src/game` |
| Krillion | Saved absolute timestamps; the picture takes commands and reports events | `src/game/dive.ts`, `src/world/world.ts` |
| Krillion | Faster fall for a better answer; tier lines; withheld jackpot | `src/world/stage.ts` |
| Krillion | Pixel budget; self-healing audio context; synthesised effects | `src/world/stage.ts`, `src/audio` |
| Slopwater | One mood vector per zone, always interpolated | `src/world/zones.ts` |
| Slopwater | One fog function for lit materials; closed-form glow; wrapping, scene-lit snow; dithered darks | `src/gl/chunks.ts`, `src/world/snow.ts`, `src/gl/post.ts` |
| Slopwater | One warm light; per-zone keys; long rests; a theme that resolves only on big moments | `src/world/hero.ts`, `src/audio/score.ts` |

### Changed

| Reference | Longtail | Why |
|---|---|---|
| Krillion shows the tier colour at once | The word starts neutral and takes the colour of each line it crosses. Overfit sinks well, hangs, then floats back | Keeps the result open |
| Krillion's tension is mostly the last 5 s | One 0-1 value drives eyes, light, pulse, heartbeat and vignette over the whole window | Tension should build |
| The line chirp never changes | Each line sounds one step higher | You can hear depth |
| Krillion fixes the spelling and asks for a second submit | A close typo is accepted and shown as "Counted as X". Words under five letters get no typo matching; ambiguous matches are refused | Quick, without rewarding junk |
| A wrong guess costs time | The clock is extended by 1.5 s, up to six times a round | A refusal is often the list's fault |
| No skip; full fall under reduced motion | Tap or key skips the fall. Reduced motion shortens it and removes camera movement and shake | Comfort |
| Krillion's share link is off by default | The link is always in the share text | People can find the game |
| Slopwater marches its beam, casts shadows and refracts | 18-sample radial shafts at quarter resolution, 6-level bloom, MSAA. No shadow maps, temporal filter or refraction | Phone cost and code size |
| Slopwater plays recorded reels | All sound is synthesised, reverb included | No downloads |

### Refused

- A server, accounts, leaderboards and "better than X%". Answers are checked in the browser, so results can be faked and the bank can be read. We accept both.
- Any claim about crowd rarity. Tiers are an AI model's judgement, and the FAQ says so.
- Ads, purchases, analytics and third-party requests.
- React, a 3D engine, and model or audio files.
- Portentous copy. The voice rules are in `goal.md`.

## Known gaps

- Changing resolution reallocates render targets, unlike Slopwater's viewport method. [repo]
- The game code is about 63 KB gzipped, but the prompt bank adds about 134 KB. Together they exceed the 150 KB JavaScript budget in `goal.md`. [repo]
- No frame rates from real devices are recorded. Slopwater's 3 fps episode is the warning: software-GPU screenshots say nothing about speed. [repo]
- Volume is stored but has no control. There is no pause and no haptics. [repo]
- Refusing valid answers is the main risk, as it was for Krillion. [inferred]
