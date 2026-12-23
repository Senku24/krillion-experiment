import { defineConfig, type Plugin } from 'vite';
import { faq } from './src/content/faq';

/** Public address, without a trailing slash. Without one, absolute-URL tags are left out rather than guessed. */
const host = process.env.SITE_URL ?? (process.env.VERCEL_PROJECT_PRODUCTION_URL && `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`);
const site = host?.replace(/\/+$/, '');
const PAGES = ['/', '/faq/'];

const escape = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const jsonLd = (data: object) => `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', ...data }).replace(/</g, '\\u003c')}</script>`;

/** Everything search engines and link previews read, made from the same copy the player sees. */
function pages(): Plugin {
  return {
    name: 'longtail-pages',
    transformIndexHtml: {
      order: 'pre',
      handler(html, { path }) {
        if (path.includes('lab')) return html;
        const isFaq = path.includes('faq'), url = isFaq ? '/faq/' : '/';
        const title = /<title>(.*?)<\/title>/.exec(html)![1]!, description = /name="description" content="(.*?)"/.exec(html)![1]!;
        const head = [
          '<link rel="icon" href="/icon.svg" type="image/svg+xml">',
          '<link rel="apple-touch-icon" href="/icon-180.png">',
          '<link rel="manifest" href="/manifest.webmanifest">',
          `<meta property="og:title" content="${title}">`,
          `<meta property="og:description" content="${description}">`,
          '<meta property="og:type" content="website">',
          '<meta property="og:site_name" content="Longtail">',
          '<meta name="twitter:card" content="summary_large_image">',
          ...(site ? [
            `<link rel="canonical" href="${site}${url}">`,
            `<meta property="og:url" content="${site}${url}">`,
            `<meta property="og:image" content="${site}/og.jpg">`,
            '<meta property="og:image:width" content="1200">',
            '<meta property="og:image:height" content="630">',
            '<meta property="og:image:alt" content="A small warm light on a black sea under an eclipse. The word Longtail.">',
          ] : []),
          isFaq
            ? jsonLd({ '@type': 'FAQPage', mainEntity: faq.map((f) => ({ '@type': 'Question', name: f.question, acceptedAnswer: { '@type': 'Answer', text: f.answer } })) })
            : jsonLd({
              '@type': 'VideoGame', name: 'Longtail', description, genre: ['Word game', 'Trivia'], gamePlatform: 'Web browser', applicationCategory: 'GameApplication',
              operatingSystem: 'Any', playMode: 'SinglePlayer', inLanguage: 'en', isAccessibleForFree: true, offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
              ...(site ? { url: `${site}/`, image: `${site}/og.jpg` } : {}),
            }),
        ].join('\n');
        return html
          .replace('<!--head-->', head)
          .replace('<!--faq-->', faq.map((f) => `<h2>${escape(f.question)}</h2>\n  <p>${escape(f.answer)}</p>`).join('\n  '));
      },
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'robots.txt', source: `User-agent: *\nAllow: /\n${site ? `\nSitemap: ${site}/sitemap.xml\n` : ''}` });
      this.emitFile({
        type: 'asset', fileName: 'llms.txt',
        source: `# Longtail\n\n> A free daily word game in the browser. Seven prompts, 25 seconds each. The less predictable the answer, the deeper you sink.\n\n${faq.map((f) => `## ${f.question}\n\n${f.answer}\n`).join('\n')}`,
      });
      if (site) {
        this.emitFile({
          type: 'asset', fileName: 'sitemap.xml',
          source: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${PAGES.map((p) => `  <url><loc>${site}${p}</loc></url>`).join('\n')}\n</urlset>\n`,
        });
      }
    },
  };
}

export default defineConfig({
  plugins: [pages()],
  build: { target: 'es2022', rollupOptions: { input: ['index.html', 'faq/index.html'] } },
});
