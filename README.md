# Longtail

A daily word game in the browser. Seven prompts a day, the same for everyone, 25 seconds each. Name one thing. The less predictable the answer, the deeper you sink: 1 point is 10 km, and the bottom is at 7,000 km.

It is a static site with no server and no runtime dependencies: TypeScript, a small hand-written WebGL2 kit and synthesised sound. Answers are checked in the browser. Tiers are an AI model's judgement of how predictable an answer is, not player statistics.

- [goal.md](goal.md): rules, design and decisions. Read it before changing anything.
- [docs/research.md](docs/research.md): what we learned from Krillion and Slopwater.
- [docs/sources.md](docs/sources.md): sources for the facts shown during a dive.

## Commands

Needs Node 22.18 or later.

```sh
npm install
npm run dev      # compile the prompt bank, then start the Vite dev server
npm run build    # compile the bank, type-check, write dist/
npm run preview  # serve dist/ locally
npm test         # compile the bank, then run Vitest
npm run check    # compile the bank and type-check only
npm run content  # compile the bank only
```

All of these except `preview` stop if the prompt bank has errors.

With the dev server running, `/lab.html` shows a single scene for visual work; the parameters are at the top of `src/lab.ts`. `scripts/shot.mjs` (screenshots) and `scripts/images.mjs` (share image and PNG icons) need Playwright, which is not in `package.json`.

## Layout

```
content/prompts  prompt bank, one text file per slot
docs             research and fact sources
faq              FAQ page
public           font, icons, share image, manifest, _headers
scripts          bank compiler, screenshots, image generation
src/audio        synthesised music, ambience and effects
src/content      story, interface text, FAQ; bank.json is generated and not committed
src/game         daily selection, matcher, state machine, storage, sharing
src/gl           WebGL2 device, drawing primitives, post-processing
src/ui           screens and styles
src/world        camera, zones, creatures, scenery, the fall
tests            matcher, daily selection, dive and content compiler
```

`vite.config.ts` adds the head tags and JSON-LD and generates `robots.txt`, `llms.txt` and `sitemap.xml`.

## Editing the prompt bank

Edit `content/prompts/slot-1.txt` to `slot-7.txt`. The format and tier sizes are in [content/README.md](content/README.md). Then run `npm run content`. It reports duplicates, thin tiers and bad characters by file and line.

## Deploying

Run `npm run build` and serve `dist/` from any static host, at the root of a domain.

Set `SITE_URL` at build time, for example `SITE_URL=https://example.com npm run build`. It is needed for the canonical link, `og:url`, `og:image` and the sitemap, which are left out without it. On Vercel, the project's production URL is used if `SITE_URL` is not set.

Security and cache headers are in `vercel.json` for Vercel and `public/_headers` for hosts that read that file, such as Netlify and Cloudflare Pages. Change both together. Other hosts need the same headers set by hand.

## Credits

- Logo paths: [lobe-icons](https://github.com/lobehub/lobe-icons), MIT.
- Typeface: [Familjen Grotesk](https://github.com/Familjen-Sthlm/Familjen-Grotesk), SIL Open Font License. The licence is in [public/fonts/LICENSE.txt](public/fonts/LICENSE.txt).
- Inspired by [Krillion](https://krillion.io) and [Slopwater](https://games.tslop.org).

Longtail is an unofficial fan project, not affiliated with Krillion, Slopwater or any AI company. Logos belong to their owners.
