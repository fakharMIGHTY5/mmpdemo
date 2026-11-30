# SEO and GEO changes, 27 November 2026

All changes were made in the build sources (build.py, content/services.json,
src/work.html, css/mmp.css) and the site was rebuilt with `python3 build.py`.
No page copy, layout or design was changed.

## SEO
- New meta descriptions on all 22 service pages (were 70 to 146 characters, now 140 to 160) with Philadelphia / Delaware keywords. Stored in a new "meta" field in content/services.json.
- Home description trimmed from 181 to 155 characters so it is not cut off. Thin descriptions on About, Work, Case Studies and Leave a Review rewritten.
- Sharper titles for Home, Services, Work, About and Contact (all now 60 characters or less, with location or service keywords).
- Heading order fixed on all 31 pages: footer headings were h4 tags jumping straight from h2. Now styled paragraphs, so the page looks identical.
- Twitter/X card tags, og:site_name, og:locale and image size tags added to every page.
- Explicit robots meta tag on every page, allowing large image previews.
- Width and height added to 15 images on the Work page, plus lazy loading on the 8 before/after images, to stop layout shift.
- Sitemap now has lastmod dates.
- Case Studies ("coming soon") set to noindex, follow and removed from the sitemap until it has content. Flip it back in the NOINDEX set in build.py.
- CSS cache version bumped to 144.

## Structured data
- Business schema now includes logo, photos, email, founder (Joshua Kent), slogan, the 9 credentials, IAQA membership, a catalogue of all 22 services, and links to the Google, BBB, Facebook, Instagram and YouTube profiles.
- WebSite schema added to the home page. Breadcrumbs added to every top-level page (service pages already had them).
- Service schema gained an id, category and the same structured service area as the business.
- All 107 JSON-LD blocks parse cleanly.

## GEO (AI search: ChatGPT, Claude, Perplexity, Gemini)
- New llms.txt at the site root: a plain summary of the business, area, pricing, credentials, the four promises, all 22 services with links, and the FAQ.
- robots.txt names the AI crawlers as allowed, so nobody blocks them by mistake later.
- The richer business schema and profile links help AI tools treat the website, Google profile and BBB listing as one business.

## Not changed, needs a decision
1. Rating schema says 4.8 from 200 reviews. Google shows about 80. Left as is, per your note. Correct it or remove it.
2. No street address or opening hours in the schema. Google wants an address for local rich results. The BBB listing says Bala Cynwyd, PA. Send the address and hours to add them.
3. Guarantee length conflicts: the FAQ says 3 years, the README says the site says 5. It also feeds llms.txt, so settle it.
4. Video schema not added to the 22 service videos because upload dates are unknown.
5. Off-site GEO work: reviews, BBB and Yelp profiles kept current, mentions in local "best of" lists and Reddit threads. These drive AI recommendations more than the website does.
