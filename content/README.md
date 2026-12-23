# Prompt bank format

One file per slot, `content/prompts/slot-1.txt` to `slot-7.txt`. Every dive takes one prompt from each slot, in order.
Slot 1 is everyday, slot 7 is dark, cosmic or odd.

    # fruit | Name a fruit.
    obvious: apple; banana; orange
    overfit: dragon fruit|pitaya|pitahaya; durian
    likely: grape; strawberry; pear
    uncommon: ...
    rare: ...
    strange: ...
    longtail: ...

- `# id | text`: id is lower-case kebab and unique across all files. Text starts with "Name" and ends with a full stop.
- Answers are separated by `;`. Aliases, synonyms and alternate spellings follow with `|`. The first one is what the player sees.
- Write answers in singular, lower case except proper nouns, no leading article. Plurals, articles, accents, hyphens, punctuation, case and small typos are handled by the matcher, so do not list those as aliases.
- After launch, never reorder, remove or insert prompts: today's dive and the archive would change. Add new ones at the end of every slot, then add a line to `ROTATION` in `src/game/daily.ts`.
- An answer or alias appears once per prompt, in one tier only.

Tiers are how predictable the answer is if you ask a crowd or a language model:

| Tier | How many | What |
|---|---|---|
| obvious | 3-6 | the first thing anyone says |
| overfit | 3-6 | the famous "obscure" pick. People feel clever and all pick it |
| likely | 12-25 | ordinary |
| uncommon | 20-40 | takes thought |
| rare | 20-40 | few get here |
| strange | 12-25 | true, and almost nobody says it |
| longtail | 1-3 | the gem. Must be real, checkable and delightful |
