#!/usr/bin/env python3
"""
Moisture Master Pros static site build.

Page bodies live in src/*.body.html. This script wraps each one in the shared
head / nav / footer, generates the ten service pages from content/services.json,
and writes plain static HTML to the project root. No dependencies, no runtime:
what ships is exactly what a browser reads, which is what the local SEO work
needs it to be.

    python3 build.py
"""

import json, os, re, shutil, html, datetime

ROOT = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(ROOT, "src")
OUT = ROOT

# Where the forms post. /api/lead is our own serverless function, on our
# own domain, so there is no third-party host in the browser and no API
# token in the page source. It is the function that talks to Monday.
LEAD_ENDPOINT = "/api/lead"
LEAD_CC = "info@moisturemasterpros.com"

ASSET_V = "178"   # bump to bust the CSS/JS cache after a change

# Josh's directive of 16 December 2026, relayed by Quennie. The pixel id
# from the conversions tab of MMP's ChatGPT Ads Manager. It is public by
# nature, the same as a Google Analytics measurement id: it ships in the
# page source of every ad-funded site on the web. Empty this string and
# the pixel comes off every page on the next build.
PIXEL_OPENAI = "MNgZVdYMTkhTYwqucrnnRA"

# Vercel Web Analytics, which the Pro plan MMP is moving to includes.
# It is privacy-preserving and needs no cookie banner, and it reports
# page views, referrers and UTM campaigns, so it answers part of what
# Josh wants without being GA4: it does not record conversion events.
# The script is served by Vercel itself at that path and only exists
# once Web Analytics is switched on for the project, so this stays
# False until it is, rather than putting a 404 on every page.
VERCEL_ANALYTICS = False

# Josh also asked for Google Analytics to be confirmed. There has never
# been any on this site and no measurement id has ever been given to us.
# Put the G-XXXXXXXXXX here and GA starts receiving the same conversions
# the pixel gets, with no other change anywhere.
GA4_ID = ""

SITE = {
    "name": "Moisture Master Pros",
    "short": "MMP",
    "tagline": "When you think of moisture and mold, think of the pros",
    "tagline_alt": "Creating and restoring healthy living environments",
    "tel": "484-428-0673",
    "tel_href": "+14844280673",
    "url": "https://moisturemasterpros.com",
    "areas": "Greater Philadelphia Area and Northern Delaware",
    "email": "info@moisturemasterpros.com",
}

# Pages kept out of search results and the sitemap. Nothing is held back now
# that Lynn's twenty case studies are published; the set stays because the
# next placeholder will want it.
NOINDEX = set()

# Public profiles that describe the same business. Search engines and AI
# assistants use these to tie the website to the Google, BBB and social
# listings, so they all count as one entity.
SAME_AS = [
    "https://www.google.com/maps?cid=475303126712915291",
    "https://www.bbb.org/us/pa/bala-cynwyd/profile/mold-remediation/moisture-master-pros-llc-0241-236084500",
    "https://www.facebook.com/MoistureMasterProsOfficial/",
    "https://www.instagram.com/moisturemasterpros",
    "https://www.youtube.com/@Leaksmoldpro",
]

CREDENTIALS = [
    "Pennsylvania Home Improvement Contractor Registration (PA161264)",
    "Certified Commercial Mold Inspector (CCMI)",
    "Certified Mold Remediator (CMR)",
    "Certified Residential Mold Inspector (CCRI)",
    "Professional Mold Inspection Institute Certification (PMII)",
    "OSHA Construction Safety Training (30-Hour)",
    "Thermography Certification",
    "Water Damage Restoration Certificate",
    "Better Business Bureau Accredited Business (A+ Rating)",
]

BUILD_DATE = datetime.date.today().isoformat()

with open(os.path.join(ROOT, "content", "services.json")) as f:
    DATA = json.load(f)
with open(os.path.join(ROOT, "content", "site.json")) as f:
    SITE_CONTENT = json.load(f)
with open(os.path.join(ROOT, "content", "cases.json")) as f:
    CASES = json.load(f)
with open(os.path.join(ROOT, "content", "plans.json")) as f:
    PLANS = json.load(f)
SERVICES = DATA["services"]
CATS = DATA["categories"]
BY_SLUG = {s["slug"]: s for s in SERVICES}
CAT_LABEL = {c["id"]: c["label"] for c in CATS}


# ----------------------------------------------------------------- helpers
def rel(depth, path):
    return ("../" * depth) + path


def icon(name):
    I = {
        "drop": '<path d="M12 2.7S5.5 10 5.5 14.2a6.5 6.5 0 0 0 13 0C18.5 10 12 2.7 12 2.7Z"/>',
        "chev": '<path d="m6 9 6 6 6-6"/>',
        "arrow": '<path d="M5 12h14M13 6l6 6-6 6"/>',
        "phone": '<path d="M6.6 3.5h3l1.5 3.8-1.9 1.4a12 12 0 0 0 5.1 5.1l1.4-1.9 3.8 1.5v3a1.6 1.6 0 0 1-1.7 1.6A15.6 15.6 0 0 1 5 5.2 1.6 1.6 0 0 1 6.6 3.5Z"/>',
        "cal": '<rect x="3.5" y="5" width="17" height="15.5" rx="2.4"/><path d="M3.5 9.6h17M8 3v4M16 3v4"/>',
        "video": '<rect x="2.6" y="6" width="12.6" height="12" rx="2.4"/><path d="m15.2 11 6.2-3.4v8.8L15.2 13Z"/>',
        "wrench": '<path d="M15.6 3.6a5.4 5.4 0 0 0-5 8.8L4.2 18.8a1.8 1.8 0 0 0 2.6 2.6l6.4-6.4a5.4 5.4 0 0 0 6.7-7.3l-3 3-2.6-2.6 3-3a5.4 5.4 0 0 0-1.7-1.5Z"/>',
        "star": '<path d="m12 3.2 2.6 5.5 6 .8-4.4 4.2 1.1 6-5.3-2.9-5.3 2.9 1.1-6L3.4 9.5l6-.8Z"/>',
        "pin": '<path d="M12 21s7-6 7-11a7 7 0 1 0-14 0c0 5 7 11 7 11Z"/><circle cx="12" cy="10" r="2.6"/>',
        "shield": '<path d="M12 2.8 20 6v6c0 4.6-3.3 8.2-8 9.2-4.7-1-8-4.6-8-9.2V6Z"/><path d="m8.8 12 2.2 2.2 4.2-4.4"/>',
        "search": '<circle cx="11" cy="11" r="6.6"/><path d="m16 16 4.5 4.5"/>',
    }
    fill = "currentColor" if name in ("drop", "star", "wrench", "phone") else "none"
    return ('<svg viewBox="0 0 24 24" fill="%s" stroke="currentColor" stroke-width="1.8" '
            'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">%s</svg>' % (fill, I[name]))


# ----------------------------------------------------------------- chrome

def head_tracking():
    """Measurement tags, as high in the head as the charset allows.

    Checked before writing a line of this: the site carried no Google
    Analytics, no Tag Manager, no Meta pixel and no other tag of any
    kind, so there is nothing here that could be counted twice.

    The pixel reports nothing on its own. page_viewed and lead_created
    are called from js/mmp.js, the second only after /api/lead has
    accepted the inquiry."""
    out = []
    if PIXEL_OPENAI:
        out.append(
            '<!-- ChatGPT Ads measurement pixel -->\n'
            '<script>\n'
            '(function(w,d,s,u){if(w.oaiq)return;var q=function(){q.q.push(arguments)};\n'
            'q.q=[];w.oaiq=q;var js=d.createElement(s);js.async=true;js.src=u;\n'
            'var f=d.getElementsByTagName(s)[0];f.parentNode.insertBefore(js,f);\n'
            '}(window,document,"script","https://bzrcdn.openai.com/sdk/oaiq.min.js"));\n'
            'oaiq("init",{pixelId:"%s"});\n'
            '</script>' % PIXEL_OPENAI)
    if VERCEL_ANALYTICS:
        out.append('<!-- Vercel Web Analytics -->\n'
                   '<script defer src="/_vercel/insights/script.js"></script>')
    if GA4_ID:
        out.append(
            '<!-- Google Analytics 4 -->\n'
            '<script async src="https://www.googletagmanager.com/gtag/js?id=%s"></script>\n'
            '<script>\n'
            'window.dataLayer=window.dataLayer||[];\n'
            'function gtag(){dataLayer.push(arguments);}\n'
            'gtag("js",new Date());\n'
            'gtag("config","%s");\n'
            '</script>' % (GA4_ID, GA4_ID))
    return ("\n" + "\n".join(out)) if out else ""

def head(title, desc, depth, canonical, extra="", jsonld=None, share=None):
    # index.html is served at the site root, so canonicalise it there
    robots = ('\n<meta name="robots" content="noindex, follow">' if canonical in NOINDEX
              else '\n<meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1">')
    canonical = "" if canonical == "index.html" else canonical
    # A case study shares better as the job photograph than as the logo.
    img, img_w, img_h, img_alt = (
        (SITE["url"] + "/" + share["img"], share["w"], share["h"], share["alt"])
        if share else
        (SITE["url"] + "/assets/ui/logo-full.jpg", 1080, 1080, SITE["name"] + " logo"))
    card = "summary_large_image" if share else "summary"
    ld = ""
    for block in (jsonld or []):
        ld += '\n<script type="application/ld+json">%s</script>' % json.dumps(block, indent=0).replace("</", "<\\/")
    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">{head_tracking()}
<meta name="lead-endpoint" content="{LEAD_ENDPOINT}">
<meta name="tel" content="{SITE['tel']}">
<meta name="tel-href" content="{SITE['tel_href']}">
<meta name="lead-cc" content="{LEAD_CC}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{html.escape(title)}</title>{robots}
<meta name="description" content="{html.escape(desc)}">
<link rel="canonical" href="{SITE['url']}/{canonical}">
<meta property="og:title" content="{html.escape(title)}">
<meta property="og:description" content="{html.escape(desc)}">
<meta property="og:type" content="website">
<meta property="og:url" content="{SITE['url']}/{canonical}">
<meta name="theme-color" content="#00557F">
<link rel="icon" href="{rel(depth,'assets/ui/favicon-32.png')}" sizes="32x32">
<link rel="apple-touch-icon" href="{rel(depth,'assets/ui/favicon-180.png')}">
<meta property="og:image" content="{html.escape(img)}">
<meta property="og:image:width" content="{img_w}">
<meta property="og:image:height" content="{img_h}">
<meta property="og:image:alt" content="{html.escape(img_alt)}">
<meta property="og:site_name" content="{SITE['name']}">
<meta property="og:locale" content="en_US">
<meta name="twitter:card" content="{card}">
<meta name="twitter:title" content="{html.escape(title)}">
<meta name="twitter:description" content="{html.escape(desc)}">
<meta name="twitter:image" content="{html.escape(img)}">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Roboto:wght@300;400;500;700;900&family=Roboto+Mono:wght@400;500&display=swap" rel="stylesheet">
<link rel="stylesheet" href="{rel(depth,'css/mmp.css')}?v={ASSET_V}">{extra}{ld}
</head>
<body>
"""


def book_url():
    """Housecall Pro's own widget builds its booking link this way, so we
    derive ours from the same two values rather than storing a third thing
    that can go stale. Using it as the href means the button works as an
    ordinary link before any script has loaded, and still works if their
    script never loads at all."""
    b = SITE_CONTENT["pricing"]["book"]
    return "https://book.housecallpro.com/book/%s/%s?v2=true" % (b["org"], b["token"])


def price_card(c):
    """One vertical card. Lynn asked for vertical, and they stay vertical
    on a phone rather than becoming a carousel nobody swipes."""
    inc = "".join("<li>%s</li>" % html.escape(x) for x in c["inc"])
    pick = " is-pick" if c.get("pick") else ""
    tag = '<span class="pc-tag">Most asked for</span>' if c.get("pick") else ""
    qual = '<span class="pc-qual">%s</span>' % html.escape(c["qual"]) if c.get("qual") else ""
    if c["price"].startswith("$"):
        money = ('<span class="pc-from">Starting at</span>'
                 '<span class="pc-num">%s</span>%s' % (html.escape(c["price"]), qual))
        cta = ('<a class="b pc-go" href="%s" data-book rel="noopener">Book now</a>'
               % book_url())
    else:
        money = ('<span class="pc-from">Scope</span>'
                 '<span class="pc-talk">%s</span>' % html.escape(c["price"]))
        cta = ('<a class="b b-line pc-go" href="tel:%s">Call to discuss</a>'
               % SITE["tel_href"])
    return f"""<article class="pc{pick}" data-r>
      {tag}
      <h3 class="pc-name">{html.escape(c['name'])}</h3>
      <p class="pc-for">{html.escape(c['for'])}</p>
      <ul class="pc-inc">{inc}</ul>
      <div class="pc-foot">
        <p class="pc-price">{money}</p>
        {cta}
      </div>
    </article>"""


def price_cards():
    """The pricing page itself: residential, then commercial kept well
    apart from it, which is what Lynn asked for."""
    P = SITE_CONTENT["pricing"]
    res = "".join(price_card(c) for c in P["residential"])
    com = price_card(P["commercial"])
    return f"""<section class="panel panel-auto">
  <div class="inner">
    <div class="pr-head" data-r>
      <p class="kicker">Residential</p>
      <h2 class="d2">For a house, a condo or a rowhome.</h2>
      <p class="t1">{html.escape(P['credit'])}</p>
    </div>
    <div class="pc-grid">{res}</div>
  </div>
</section>

<section class="panel panel-auto paper" id="commercial">
  <div class="inner">
    <div class="pr-head" data-r>
      <p class="kicker">Commercial</p>
      <h2 class="d2">For a building, a portfolio or a multi-unit.</h2>
      <p class="t1">Priced on what the building actually needs, because no two of them are the same.</p>
    </div>
    <div class="pc-grid pc-one">{com}</div>
    <p class="pr-note" data-r>{html.escape(P['note'])}</p>
  </div>
</section>"""


def price_strip():
    """The home page, directly under the hero. The same cards as the pricing
    page, rendered from the same function, so the two can never fall out of
    step. Two ways through underneath, residential and commercial, because
    Lynn wanted those kept apart wherever they appear."""
    P = SITE_CONTENT["pricing"]
    cards = "".join(price_card(c) for c in P["residential"])
    return f"""<section class="panel panel-tight">
  <div class="inner">
    <div class="ps-head" data-r>
      <p class="kicker">Assessments and inspections</p>
      <h2 class="d2">Choose the right inspection.</h2>
      <p class="t1">{html.escape(P['lead'])}</p>
    </div>
    <div class="pc-grid">{cards}</div>
    <div class="ps-cta" data-r>
      <div class="row mid">
        <a class="b" href="pricing.html">Explore residential</a>
        <a class="b b-line" href="pricing.html#commercial">Explore commercial</a>
      </div>
      <p class="ps-fine">Commercial is priced on the building. {html.escape(P['credit'])}</p>
    </div>
  </div>
</section>"""


def nav(depth, active=""):
    items = []
    for s in SERVICES:
        items.append(
            '<a href="%s"><b>%s</b><span>%s</span></a>'
            % (rel(depth, "services/%s.html" % s["slug"]), html.escape(s["short"]), html.escape(CAT_LABEL[s["cat"]]))
        )
    cur = lambda k: ' aria-current="page"' if active == k else ""
    return f"""<header class="nav" data-on="white">
  <div class="nav-in">
    <a class="brand" href="{rel(depth,'index.html')}" aria-label="{SITE['name']} home">
      <img class="mark" src="{rel(depth,'assets/ui/mark.png')}" alt="" width="519" height="741">
      <img class="mark-inv" src="{rel(depth,'assets/ui/mark-white.png')}" alt="" width="1095" height="1616">
      <span><b>Moisture Master Pros</b><span>Greater Philadelphia Area</span></span>
    </a>
    <button class="burger" aria-expanded="false" aria-label="Menu"><i></i><i></i><i></i></button>
    <nav class="links">
      <div class="drop" data-open="false">
        <a href="{rel(depth,'services.html')}" aria-haspopup="true"{cur('services')}>Services {icon('chev')}</a>
        <div class="drop-menu">{''.join(items)}
          <a href="{rel(depth,'services.html')}"><b>All services</b><span>See everything we fix</span></a>
        </div>
      </div>
      <a href="{rel(depth,'pricing.html')}"{cur('pricing')}>Pricing</a>
      <a href="{rel(depth,'plans.html')}"{cur('plans')}>Plans</a>
      <a href="{rel(depth,'case-studies.html')}"{cur('case-studies')}>Case Studies</a>
      <a href="{rel(depth,'about.html')}"{cur('about')}>About</a>
      <a href="{rel(depth,'resources.html')}"{cur('resources')}>Resources</a>
      <a href="{rel(depth,'contact-us.html')}"{cur('contact')}>Contact</a>
      <a class="nav-tel" href="tel:{SITE['tel_href']}">{SITE['tel']}</a>
      <a class="b b-line" href="{rel(depth,'contact-us.html')}">Email An Expert</a>
      <a class="b" href="tel:{SITE['tel_href']}">Talk To An Expert</a>
    </nav>
  </div>
</header>

<a class="fab" href="tel:{SITE['tel_href']}" aria-label="Call {SITE['tel']}, talk to an expert">
  {icon('phone')} Talk To An Expert
</a>

<div class="callbar">
  <a class="c1" href="tel:{SITE['tel_href']}">{icon('phone')} Call now</a>
  <a class="c2" href="{rel(depth,'contact-us.html')}">Email An Expert</a>
</div>
"""


def foot(depth):
    """Two even service columns, then one company column. Grouping the footer
    by category left one column with a single link in it."""
    half = (len(SERVICES) + 1) // 2
    def col(items):
        return "".join(
            '<a href="%s">%s</a>' % (rel(depth, "services/%s.html" % x["slug"]), html.escape(x["short"]))
            for x in items
        )
    svc_html = ('<div><p class="foot-h">Services</p>%s</div><div><p class="foot-h">More services</p>%s<a href="%s">All services</a></div>'
                % (col(SERVICES[:half]), col(SERVICES[half:]), rel(depth, "services.html")))
    rest = ""

    return f"""<footer class="foot">
  <div class="foot-in">
    <div class="foot-grid">
      <div>
        <a class="brand on-dark" href="{rel(depth,'index.html')}" style="color:#fff;margin-bottom:18px">
          <img class="mark-inv" src="{rel(depth,'assets/ui/mark-white.png')}" alt="" width="1095" height="1616">
          <span><b>Moisture Master Pros</b><span style="color:rgba(255,255,255,.5)">Greater Philadelphia Area</span></span>
        </a>
        <p class="foot-tag">{SITE['tagline']}.</p>
        <p>Leak detection, mold remediation, water damage restoration and major moisture repair across the {SITE['areas']}.</p>
        <a class="b b-sm" href="tel:{SITE['tel_href']}" style="background:#fff;color:var(--navy)">{icon('phone')} {SITE['tel']}</a>
      </div>
      {svc_html}
      <div>
        <p class="foot-h">Company</p>
        {rest}<a href="{rel(depth,'pricing.html')}">Pricing</a>
        <a href="{rel(depth,'plans.html')}">Service plans</a>
        <a href="{rel(depth,'case-studies.html')}">Case studies</a>
        <a href="{rel(depth,'work.html')}">Photo reports</a>
        <a href="{rel(depth,'commercial.html')}">Commercial</a>
        <a href="{rel(depth,'about.html')}">About</a>
        <a href="{rel(depth,'resources.html')}">Resources</a>
        <a href="{rel(depth,'contact-us.html')}">Get started</a>
        <a href="{rel(depth,'contact-us.html')}">Contact us</a>
        <a href="{rel(depth,'contact-us.html')}#faq">Questions</a>
        <a href="{rel(depth,'leave-a-review.html')}">Leave a review</a>
        <a href="{rel(depth,'privacy-policy.html')}">Privacy Policy</a>
      </div>
    </div>
    <div class="foot-base">
      <span>&copy; <span data-year>2026</span> {SITE['name']}. All rights reserved.</span>
      <span>Serving the {SITE['areas']}</span>
      <div class="socials">
        <a href="https://www.facebook.com/MoistureMasterProsOfficial/" aria-label="Facebook"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M13.5 21v-8h2.7l.4-3.1h-3.1V7.9c0-.9.25-1.5 1.55-1.5h1.65V3.6A22 22 0 0 0 14.3 3.5c-2.4 0-4 1.45-4 4.1V9.9H7.6V13h2.7v8Z"/></svg></a>
        <a href="https://www.instagram.com/moisturemasterpros" aria-label="Instagram"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><rect x="3.2" y="3.2" width="17.6" height="17.6" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.2" cy="6.8" r="1.1" fill="currentColor" stroke="none"/></svg></a>
        <a href="https://www.youtube.com/@Leaksmoldpro" aria-label="YouTube"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M21.6 7.2a2.5 2.5 0 0 0-1.8-1.8C18.2 5 12 5 12 5s-6.2 0-7.8.4A2.5 2.5 0 0 0 2.4 7.2 26 26 0 0 0 2 12a26 26 0 0 0 .4 4.8 2.5 2.5 0 0 0 1.8 1.8C5.8 19 12 19 12 19s6.2 0 7.8-.4a2.5 2.5 0 0 0 1.8-1.8A26 26 0 0 0 22 12a26 26 0 0 0-.4-4.8ZM10 15V9l5.2 3Z"/></svg></a>
        <a href="mailto:info@moisturemasterpros.com" aria-label="Email"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><rect x="2.8" y="4.8" width="18.4" height="14.4" rx="2.4"/><path d="m3.4 6.6 8.6 6 8.6-6"/></svg></a>
      </div>
    </div>
  </div>
</footer>

<script src="{rel(depth,'js/mmp.js')}?v={ASSET_V}"></script>
</body>
</html>
"""


# ----------------------------------------------------------------- schema
LOCAL_BUSINESS = {
    "@context": "https://schema.org",
    "@type": "HomeAndConstructionBusiness",
    "@id": SITE["url"] + "/#business",
    "name": SITE["name"],
    "description": "Leak detection, mold remediation, water damage restoration, drainage, foundation and stucco remediation across Greater Philadelphia Area and Northern Delaware.",
    "url": SITE["url"],
    "logo": SITE["url"] + "/assets/ui/logo-full.jpg",
    "image": [SITE["url"] + "/assets/img/hero-door-welcome.jpg",
              SITE["url"] + "/assets/img/hero-van-rowhouse.jpg"],
    "telephone": SITE["tel_href"],
    "email": SITE["email"],
    "slogan": SITE["tagline"],
    "founder": {"@type": "Person", "name": "Joshua Kent", "jobTitle": "Founder"},
    "knowsAbout": [s["title"] for s in SERVICES],
    "hasCredential": [{"@type": "EducationalOccupationalCredential", "name": c} for c in CREDENTIALS],
    "memberOf": {"@type": "Organization", "name": "Indoor Air Quality Association (IAQA)"},
    "hasOfferCatalog": {
        "@type": "OfferCatalog",
        "name": "Moisture, mold and water damage services",
        "itemListElement": [
            {"@type": "Offer", "itemOffered": {"@type": "Service", "name": s["title"],
             "url": "%s/services/%s.html" % (SITE["url"], s["slug"])}}
            for s in SERVICES],
    },
    # Only what the confirmed ZIP list actually covers. Florida is announced
    # but not staffed, so it is deliberately absent from structured data.
    "areaServed": [
        {"@type": "City", "name": "Philadelphia",
         "containedInPlace": {"@type": "State", "name": "Pennsylvania"}},
        {"@type": "State", "name": "Pennsylvania"},
        {"@type": "State", "name": "Delaware"},
    ],
    # Address confirmed against the company's own privacy policy, the Google
    # Business profile, the Preservation Alliance partner directory and Birdeye.
    "address": {
        "@type": "PostalAddress",
        "streetAddress": "150 Monument Road, Suite 207, Office 209",
        "addressLocality": "Bala Cynwyd",
        "addressRegion": "PA",
        "postalCode": "19004",
        "addressCountry": "US",
    },
    # Hours taken from the Birdeye listing. CONFIRM WITH JOSH before launch:
    # if these are wrong, remove the block rather than guessing.
    "openingHoursSpecification": [
        {"@type": "OpeningHoursSpecification",
         "dayOfWeek": ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"],
         "opens": "06:00", "closes": "19:00"},
    ],
    "priceRange": "$$-$$$",
    "aggregateRating": {"@type": "AggregateRating", "ratingValue": "4.8", "reviewCount": "200"},
    "sameAs": SAME_AS,
}

WEBSITE = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": SITE["url"] + "/#website",
    "name": SITE["name"],
    "url": SITE["url"] + "/",
    "inLanguage": "en-US",
    "publisher": {"@id": SITE["url"] + "/#business"},
}


def service_schema(s):
    return {
        "@context": "https://schema.org",
        "@type": "Service",
        "@id": "%s/services/%s.html#service" % (SITE["url"], s["slug"]),
        "name": s["title"],
        "serviceType": s["title"],
        "description": s.get("meta", s["blurb"]),
        "category": CAT_LABEL[s["cat"]],
        "provider": {"@id": SITE["url"] + "/#business"},
        "areaServed": LOCAL_BUSINESS["areaServed"],
        "url": "%s/services/%s.html" % (SITE["url"], s["slug"]),
    }


def faq_schema(faqs):
    return {
        "@context": "https://schema.org",
        "@type": "FAQPage",
        "mainEntity": [
            {"@type": "Question", "name": f["q"],
             "acceptedAnswer": {"@type": "Answer", "text": f["a"]}}
            for f in faqs
        ],
    }


def price_schema():
    """The prices are on the page for people; this puts the same numbers
    where Google and the AI crawlers read them, from the same one source
    in site.json, so the two can never drift apart."""
    P = SITE_CONTENT["pricing"]
    items = []
    for c in P["residential"] + [P["commercial"]]:
        offer = {
            "@type": "Offer",
            "name": c["name"],
            "description": c["for"],
            "availableAtOrFrom": {"@type": "Place", "name": "Greater Philadelphia Area"},
            "itemOffered": {"@type": "Service", "name": c["name"],
                            "serviceType": "Moisture and mold inspection",
                            "provider": {"@type": "HomeAndConstructionBusiness", "name": SITE["name"]}},
        }
        if c["price"].startswith("$"):
            offer["priceCurrency"] = "USD"
            offer["priceSpecification"] = {
                "@type": "PriceSpecification",
                "priceCurrency": "USD",
                "minPrice": c["price"].replace("$", "").replace(",", ""),
                "valueAddedTaxIncluded": False,
            }
        else:
            offer["priceSpecification"] = {"@type": "PriceSpecification",
                                           "priceCurrency": "USD",
                                           "description": c["price"]}
        items.append(offer)
    return {
        "@context": "https://schema.org",
        "@type": "OfferCatalog",
        "name": "Inspection pricing",
        "url": SITE["url"] + "/pricing.html",
        "itemListElement": items,
        "disambiguatingDescription": P["note"],
    }


def crumb_schema(items):
    return {
        "@context": "https://schema.org",
        "@type": "BreadcrumbList",
        "itemListElement": [
            {"@type": "ListItem", "position": i + 1, "name": n, "item": SITE["url"] + "/" + ("" if u == "index.html" else u)}
            for i, (n, u) in enumerate(items)
        ],
    }


# ----------------------------------------------------------------- writer
PAGES = []


def write(path, title, desc, body, depth=0, active="", jsonld=None, extra="", share=None):
    full = head(title, desc, depth, path, extra, jsonld, share) + nav(depth, active) + body + foot(depth)
    dest = os.path.join(OUT, path)
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    with open(dest, "w") as f:
        f.write(full)
    PAGES.append(path)


SVC_SCENE = {
"leak-detection": """
<rect class="zk" x="58" y="46" width="284" height="208" rx="12"/>
<path class="zk zq" d="M58 104h96a26 26 0 0 1 26 26v124"/>
<path class="zk zq" d="M342 104h-70"/>
<circle class="zhot" cx="180" cy="130" r="8"/>
<circle class="zhot zd1" cx="272" cy="104" r="6"/>
<g class="zsweep"><circle class="zk" cx="132" cy="160" r="36"/><path class="zk" d="m157 185 24 24"/><path class="zk zt" d="M120 160h24M132 148v24"/></g>
""",
"french-drains": """
<path class="zk" d="M40 96h92v158H40z"/>
<path class="zk zt" d="M62 124h48M62 152h48"/>
<path class="zk" d="M132 186c48-14 104-14 168 4"/>
<path class="zk zflow" d="M148 206c46-12 98-12 156 6"/>
<g class="zk zt"><path d="M170 196v10M198 193v10M226 193v10M254 196v10M282 200v10"/></g>
<path class="zk" d="M300 212c26 10 40 24 48 42"/>
<g class="zdrip"><path class="zk" d="M164 108c0 0-9 11-9 17a9 9 0 0 0 18 0c0-6-9-17-9-17Z"/></g>
<g class="zdrip zd2"><path class="zk" d="M222 96c0 0-9 11-9 17a9 9 0 0 0 18 0c0-6-9-17-9-17Z"/></g>
<g class="zdrip zd1"><path class="zk" d="M278 114c0 0-9 11-9 17a9 9 0 0 0 18 0c0-6-9-17-9-17Z"/></g>
""",
"sump-pumps": """
<path class="zk" d="M74 74h252"/>
<path class="zk" d="M128 74v96a20 20 0 0 0 20 20h104a20 20 0 0 0 20-20V74"/>
<rect class="zlvl" x="136" y="118" width="128" height="64" rx="6"/>
<rect class="zk" x="170" y="120" width="60" height="58" rx="8"/>
<path class="zk zq" d="M200 120V88h86v-30"/>
<path class="zk zpump" d="M184 150h32M200 134v32"/>
<path class="zk zarr" d="M286 62v-18m-9 9 9-9 9 9"/>
<path class="zk zt" d="M74 226h252M74 250h252"/>
""",
"water-damage": """
<path class="zk" d="M52 210h296"/>
<rect class="zpool" x="120" y="176" width="160" height="34" rx="8"/>
<g class="zfan"><circle class="zk" cx="104" cy="176" r="30"/><path class="zk" d="M104 152c14 6 14 18 0 24-14-6-14-18 0-24Z"/></g>
<g class="zfan zd2"><circle class="zk" cx="296" cy="176" r="30"/><path class="zk" d="M296 152c14 6 14 18 0 24-14-6-14-18 0-24Z"/></g>
<path class="zk" d="M104 206h-16v22h32v-22Z"/>
<path class="zk" d="M296 206h-16v22h32v-22Z"/>
<path class="zk zt zvap" d="M162 148c0-14 16-14 16-28M200 140c0-14 16-14 16-28M238 148c0-14 16-14 16-28"/>
""",
"foundation-repair": """
<path class="zk" d="M84 54h232v186H84z"/>
<path class="zk zt" d="M84 110h232M84 166h232M148 54v56M252 54v56M116 110v56M200 110v56M284 110v56M148 166v74M252 166v74"/>
<path class="zk zcrack" d="M200 54c-8 28 12 34 4 60-8 26 14 34 6 60-6 20 6 30 2 66"/>
<rect class="zseal" x="176" y="54" width="48" height="186" rx="10"/>
<path class="zk" d="M60 240h280v22H60z"/>
""",
"mold-remediation": """
<rect class="zk" x="70" y="52" width="260" height="200" rx="14"/>
<path class="zk zq" d="M70 96h260"/>
<g class="zspore"><circle class="zf" cx="146" cy="160" r="22"/><circle class="zf zd1" cx="196" cy="140" r="15"/><circle class="zf zd2" cx="188" cy="192" r="18"/><circle class="zf zd3" cx="240" cy="172" r="13"/><circle class="zf zd1" cx="238" cy="126" r="9"/></g>
<path class="zk zwipe" d="M70 52v200"/>
<path class="zk zt" d="M100 74h32M148 74h16"/>
""",
"air-sealing": """
<path class="zk" d="M200 46 62 132v126h276V132Z"/>
<path class="zk zt" d="M152 258v-72h96v72"/>
<g class="zleak"><path class="zk" d="M104 150h-42m32-11-12 11 12 11"/></g>
<g class="zleak zd2"><path class="zk" d="M296 150h42m-32-11 12 11-12 11"/></g>
<g class="zleak zd1"><path class="zk" d="M200 108V70m-11 28 11-11 11 11"/></g>
<path class="zband" d="M200 46 62 132v126h276V132Z"/>
""",
"stucco-remediation": """
<path class="zk" d="M96 44h56v220H96z"/>
<path class="zk" d="M164 44h56v220h-56z"/>
<path class="zk zq" d="M232 44h72v220h-72z"/>
<path class="zk zt" d="M232 88h72M232 132h72M232 176h72M232 220h72"/>
<g class="ztrace"><path class="zk zq" d="M124 52v208"/></g>
<g class="zdrip"><path class="zk" d="M124 76c0 0-10 12-10 19a10 10 0 0 0 20 0c0-7-10-19-10-19Z"/></g>
<path class="zk zarr" d="M124 274v18m-9-9 9 9 9-9"/>
""",
"exterior-repairs": """
<path class="zk" d="M52 128 200 48l148 80"/>
<path class="zk" d="M84 128v132h232V128"/>
<path class="zk zt" d="M84 168h232M84 208h232"/>
<path class="zk zt" d="M144 128v132M200 128v132M256 128v132"/>
<rect class="zslot" x="200" y="168" width="56" height="40"/>
<rect class="zpan" x="200" y="168" width="56" height="40" rx="3"/>
""",
"fiberglass-deck-repair": """
<path class="zk" d="M70 150h260v16H70z"/>
<path class="zk zt" d="M70 166v96h260v-96"/>
<path class="zk" d="M70 150V96M330 150V96M70 96h260"/>
<path class="zk zt" d="M118 150V96M166 150V96M214 150V96M262 150V96M310 150V96"/>
<path class="zk zcrack" d="M196 150c-6 4 4 8 0 12"/>
<g class="zdrip"><path class="zk" d="M198 176c0 0-9 11-9 17a9 9 0 0 0 18 0c0-6-9-17-9-17Z"/></g>
<g class="zdrip zd2"><path class="zk" d="M232 182c0 0-8 10-8 16a8 8 0 0 0 16 0c0-6-8-16-8-16Z"/></g>
<path class="zk zt" d="M96 262v-40h52v40"/>
""",
"basement-waterproofing": """
<path class="zk" d="M96 54 200 22l104 32"/>
<path class="zk" d="M118 54v70h164V54"/>
<path class="zk" d="M96 124h208v134H96z"/>
<path class="zk zt" d="M60 124h36M304 124h36"/>
<rect class="zlvl" x="104" y="196" width="192" height="54" rx="4"/>
<path class="zk zq zflow" d="M96 240h208"/>
<g class="zdrip"><path class="zk" d="M142 142c0 0-9 11-9 17a9 9 0 0 0 18 0c0-6-9-17-9-17Z"/></g>
<g class="zdrip zd1"><path class="zk" d="M258 150c0 0-9 11-9 17a9 9 0 0 0 18 0c0-6-9-17-9-17Z"/></g>
<path class="zk zarr" d="M200 272v18m-9-9 9 9 9-9"/>
""",
"winterization": """
<path class="zk" d="M48 150h304"/>
<path class="zk" d="M48 134h304M48 166h304"/>
<path class="zk" d="M132 128v44M268 128v44"/>
<g class="zk zt"><path d="M176 150v-34M176 124l-10-10M176 124l10-10M224 150v34M224 176l-10 10M224 176l10 10"/></g>
<path class="zk zcrack" d="M194 134c-7 6 5 10-2 16 7 6-4 10 3 16"/>
<g class="zdrip"><path class="zk" d="M200 176c0 0-9 11-9 17a9 9 0 0 0 18 0c0-6-9-17-9-17Z"/></g>
<path class="zk" d="M312 84v-26M300 70l12-12 12 12"/>
<circle class="zk" cx="312" cy="222" r="18"/>
<path class="zk" d="M312 204v-74"/>
<circle class="zf zhot" cx="312" cy="222" r="9"/>
""",
}


CAT_SCENE = {              # fallback drawing when a service has no scene of its own
    "water": "french-drains",
    "structure": "foundation-repair",
    "air": "mold-remediation",
    "envelope": "stucco-remediation",
    "interior": "water-damage",
}


def svc_index(depth=0, limit=None, order=None):
    """Home page service index: an editorial list paired with a sticky stage of
    animated line drawings. One scene per service, only the active one runs."""
    items = SERVICES
    if order:
        rank = {slug: i for i, slug in enumerate(order)}
        items = sorted(items, key=lambda x: rank.get(x["slug"], len(rank)))
    if limit:
        items = items[:limit]
    rows, stages = [], []
    for i, s in enumerate(items):
        n = "%02d" % (i + 1)
        stages.append(
            '<div class="sx-scene%s" data-scene="%d">'
            '<svg viewBox="0 0 400 300" fill="none" stroke="currentColor" '
            'stroke-width="2" stroke-linecap="round" stroke-linejoin="round" '
            'role="img" aria-label="%s">%s</svg></div>'
            % (" on" if i == 0 else "", i, html.escape(s["title"]),
               SVC_SCENE.get(s["slug"], SVC_SCENE[CAT_SCENE[s["cat"]]])))
        rows.append(f"""
      <li>
        <a class="sx-row{' on' if i == 0 else ''}" data-row="{i}" href="{rel(depth,'services/%s.html' % s['slug'])}">
          <span class="sx-n">{n}</span>
          <span class="sx-main">
            <span class="sx-t">{html.escape(s['title'])}</span>
            <span class="sx-d">{html.escape(s['blurb'])}</span>
          </span>
          <span class="sx-scale">{html.escape(s['scale'])}</span>
          <span class="sx-ar">{icon('arrow')}</span>
        </a>
      </li>""")
    return ('<div class="sx" data-svcx>'
            '<div class="sx-stage" aria-hidden="true">%s</div>'
            '<ol class="sx-list">%s</ol></div>' % ("".join(stages), "".join(rows)))


def svc_float(depth=0, limit=10, order=None):
    """Home page services: each one floats above its own shadow, the way the
    reference deck does it. The drawings are the same scenes the index uses,
    so there is one set of artwork to maintain."""
    items = SERVICES
    if order:
        rank = {slug: i for i, slug in enumerate(order)}
        items = sorted(items, key=lambda x: rank.get(x["slug"], len(rank)))
    items = items[:limit]

    out = []
    for i, s in enumerate(items):
        scene = SVC_SCENE.get(s["slug"], SVC_SCENE[CAT_SCENE[s["cat"]]])
        out.append(f"""
      <a class="fl" href="{rel(depth,'services/%s.html' % s['slug'])}" style="--i:{i}">
        <span class="fl-art" aria-hidden="true">
          <span class="fl-scene"><svg viewBox="0 0 400 300" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">{scene}</svg></span>
          <span class="fl-shadow"></span>
        </span>
        <h3>{html.escape(s['short'])}</h3>
        <p>{html.escape(s['blurb'])}</p>
        <span class="fl-go">Explore</span>
      </a>""")
    return '<div class="fl-grid">%s</div>' % "".join(out)


def body_of(name):
    """Read a page body fragment and expand the {{tokens}} it may use."""
    with open(os.path.join(SRC, name)) as f:
        t = f.read()
    t = t.replace("{{TEL}}", SITE["tel"]).replace("{{TEL_HREF}}", SITE["tel_href"])
    t = t.replace("{{SVC_FLOAT}}", svc_float(limit=10, order=[
        "mold-remediation", "fiberglass-deck-repair", "foundation-repair",
        "leak-detection", "air-sealing", "stucco-remediation",
        "basement-waterproofing", "water-damage", "french-drains", "winterization"]))
    t = t.replace("{{SVC_INDEX}}", svc_index(limit=8, order=[
        "mold-remediation", "fiberglass-deck-repair", "foundation-repair",
        "leak-detection", "air-sealing", "stucco-remediation",
        "basement-waterproofing", "water-damage"]))
    t = t.replace("{{SVC_CARDS}}", svc_cards())
    t = t.replace("{{SVC_CARDS_6}}", svc_cards(limit=6))
    t = t.replace("{{SVC_CATS}}", svc_cat_buttons())
    t = t.replace("{{PRICING}}", price_cards())
    t = t.replace("{{PRICE_STRIP}}", price_strip())
    t = t.replace("{{BOOK_URL}}", book_url())
    t = t.replace("{{QUIZ}}", quiz_block())
    t = t.replace("{{QUIZ_DATA}}", quiz_data())
    t = t.replace("{{QUIZ_INTRO}}", html.escape(SITE_CONTENT["quiz"]["intro"]))
    t = t.replace("{{GUIDES_HOME}}", guides_home())
    t = t.replace("{{FAQ_SHORT}}", faq_block(limit=5))
    t = t.replace("{{FAQ_ALL}}", faq_block())
    t = t.replace("{{TEAM}}", team_block())
    t = t.replace("{{PLANS}}", plans_block())
    t = t.replace("{{SECTORS}}", "".join(
        "<li>%s</li>" % html.escape(x) for x in SITE_CONTENT["commercial"]["sectors"]))
    t = t.replace("{{CASES}}", cases_index())
    t = t.replace("{{CASES_HOME}}", cases_home())
    t = t.replace("{{CASES_N}}", str(len(CASES["cases"])))
    t = t.replace("{{CASES_INTRO}}", html.escape(CASES["intro"]))
    t = t.replace("{{PLAN_BLOCKS}}", plans_body())
    t = t.replace("{{PLAN_SWITCH}}", plans_switch())
    t = t.replace("{{PLAN_JUMP}}", plans_jump())
    t = t.replace("{{PLAN_INTRO}}", html.escape(PLANS["intro"]))
    t = t.replace("{{PLAN_LEAD}}", html.escape(PLANS["lead"]))
    t = t.replace("{{PLAN_CUMULATIVE}}", html.escape(PLANS["cumulative"]))
    t = t.replace("{{PLAN_RATES}}", html.escape(PLANS["rates"]))
    t = t.replace("{{PLAN_PRICING_NOTE}}", html.escape(PLANS["pricing_note"]))
    return t


def case_slug_by_service():
    """Which services have a written case study behind them. Used to put a
    link on the service page, so a reader who is already convinced of the
    problem can go and read how one of these actually ran."""
    out = {}
    for c in CASES["cases"]:
        out.setdefault(c["svc"], []).append(c)
    return out


def case_card(c, depth=0):
    """The card used on the index and on the home page. One crop, one tag,
    one title, so a row of them lines up whatever the photographs do."""
    lead = c["photos"][0]
    return f"""
      <a class="cs-mini" href="{rel(depth, 'case-studies/%s.html' % c['slug'])}" data-r>
        <div class="fig"><img src="{rel(depth, lead['img'])}" alt="{html.escape(c['title'])}: {html.escape(lead['label'].lower())}" loading="lazy" width="{lead['w']}" height="{lead['h']}"></div>
        <span class="cs-mini-tag">{html.escape(c['sector'])} &middot; {html.escape(c['service'])}</span>
        <h3>{html.escape(c['title'])}</h3>
        <span class="lnk">Read the case study {icon('arrow')}</span>
      </a>"""


def cases_index():
    """Every case, alphabetically by name, which is how Lynn asked for them."""
    return '<div class="cs-minis cs-all">%s</div>' % "".join(
        case_card(c) for c in CASES["cases"])


def cases_home(limit=3):
    """A short row on the home page. The newest work is not necessarily the
    most useful, so these are simply the first three alphabetically, the same
    order the index uses, and the button carries people to the rest."""
    return '<div class="cs-minis">%s</div>' % "".join(
        case_card(c) for c in CASES["cases"][:limit])


def plan_tier(ti, i, n):
    """One tier. The brochures express these cumulatively, so Gold reads as
    'Silver plus these', and the card has to say so or the lists look like
    Gold has fewer services than Silver rather than four more."""
    sub = (f'<span class="pt-sub">{html.escape(ti["sub"])}</span>'
           if ti["sub"] else '<span class="pt-sub">Where it starts</span>')
    inc = "".join("<li>%s</li>" % html.escape(x) for x in ti["includes"])
    exc = (f'<p class="pt-not"><b>Not covered</b> {html.escape(ti["excludes"])}</p>'
           if ti.get("excludes") else "")
    return f"""
        <div class="pt" data-r>
          <div class="pt-head">
            <span class="pt-n">{i} of {n}</span>
            <h4>{html.escape(ti["name"])}</h4>
            {sub}
          </div>
          <ul class="pt-list">{inc}</ul>
          {exc}
        </div>"""


def plan_block(pl):
    """One plan: the pitch, what it is for, then its five tiers."""
    tiers = "".join(plan_tier(t, i + 1, len(pl["tiers"]))
                    for i, t in enumerate(pl["tiers"]))
    helps = "".join(
        f'<li><strong>{html.escape(h)}</strong> {html.escape(b)}</li>'
        for h, b in pl["helps"])
    return f"""
      <article class="plan-block" id="{pl['slug']}" data-r>
        <div class="plan-top">
          <div>
            <p class="kicker">{html.escape(pl["name"])}</p>
            <h3 class="d3">{html.escape(pl["head"])}</h3>
            <p class="t1">{html.escape(pl["lead"])}</p>
            <p class="plan-about">{html.escape(pl["about"])}</p>
          </div>
          <ul class="signs plan-helps">{helps}</ul>
        </div>
        <div class="pt-grid">{tiers}</div>
      </article>"""


def plans_for(key):
    return [p for p in PLANS["plans"] if p["sector"] == key]


def plans_body():
    """Both sectors in the markup, one shown at a time. Six plans is a lot of
    page, and nobody reads the commercial tiers to pick a plan for a house."""
    out = []
    for i, sec in enumerate(PLANS["sectors"]):
        blocks = "".join(plan_block(p) for p in plans_for(sec["key"]))
        out.append(
            '<div class="plan-sector" data-sector="%s"%s>'
            '<p class="plan-sector-lede">%s</p>%s</div>'
            % (sec["key"], "" if i == 0 else ' hidden', html.escape(sec["blurb"]), blocks))
    return "".join(out)


def plans_switch():
    return "".join(
        '<button data-plan-go="%s"%s>%s</button>'
        % (sec["key"], ' aria-current="true"' if i == 0 else "", html.escape(sec["label"]))
        for i, sec in enumerate(PLANS["sectors"]))


def plans_jump():
    """A short contents list, because the page is long and somebody arriving
    from a phone call wants one of the three, not all three."""
    rows = []
    for i, sec in enumerate(PLANS["sectors"]):
        for p in plans_for(sec["key"]):
            rows.append('<a class="pj" href="#%s" data-sector-link="%s"%s>%s</a>'
                        % (p["slug"], sec["key"], "" if i == 0 else " hidden",
                           html.escape(p["name"])))
    return "".join(rows)


def case_photo(ph, depth=1, wide=False):
    cap = ph["cap"].strip()
    note = (f'<figcaption><b>{html.escape(ph["label"])}</b>'
            + (f' {html.escape(cap)}' if cap else '') + '</figcaption>')
    cls = "cg-fig wide" if wide else "cg-fig"
    return (f'<figure class="{cls}">'
            f'<img src="{rel(depth, ph["img"])}" alt="{html.escape(ph["label"])}"'
            f' loading="lazy" width="{ph["w"]}" height="{ph["h"]}">{note}</figure>')


def case_schema(c):
    """An Article per case, so the write-ups can be read by search engines and
    by the assistants people now ask instead of searching."""
    url = "%s/case-studies/%s.html" % (SITE["url"], c["slug"])
    return {
        "@context": "https://schema.org",
        "@type": "Article",
        "@id": url + "#article",
        "headline": "%s: %s" % (c["title"], c["dek"]),
        "description": c["dek"],
        "articleSection": "Case study",
        "about": {"@type": "Service", "name": c["service"],
                  "url": "%s/services/%s.html" % (SITE["url"], c["svc"])},
        "author": {"@type": "Organization", "name": SITE["name"], "url": SITE["url"]},
        "publisher": {"@id": SITE["url"] + "/#business"},
        "mainEntityOfPage": url,
        "image": ["%s/%s" % (SITE["url"], ph["img"]) for ph in c["photos"][:6]],
        "isPartOf": {"@type": "CollectionPage",
                     "name": "Case Studies",
                     "url": SITE["url"] + "/case-studies.html"},
    }


def build_case(c, others):
    d = 1
    lead = c["photos"][0]
    # The gallery carries every photograph, the lead one included. It is the
    # record of the job, and leaving the opening shot out of it breaks the
    # before-and-after pairs on the shorter cases.
    rest = c["photos"]
    steps = "".join(
        f'''<li><span class="n">{i + 1:02d}</span><div><h3>{html.escape(h)}</h3>
          <p>{html.escape(b)}</p></div></li>'''
        for i, (h, b) in enumerate(c["solution"]["steps"]))
    gallery = "".join(
        case_photo(ph, d, wide=(len(rest) % 2 == 1 and i == len(rest) - 1))
        for i, ph in enumerate(rest))
    more = "".join(case_card(o, d) for o in others)

    body = f"""
<section class="phead phead-case">
  <div class="phead-in">
    <div class="phead-txt">
      <p class="crumb"><a href="{rel(d,'index.html')}">Home</a> &nbsp;/&nbsp; <a href="{rel(d,'case-studies.html')}">Case studies</a> &nbsp;/&nbsp; {html.escape(c['title'])}</p>
      <span class="pill warm">{html.escape(c['sector'])} &middot; {html.escape(c['service'])}</span>
      <h1 class="d2" style="margin:20px 0 22px;max-width:18ch">{html.escape(c['title'])}</h1>
      <p class="t1" style="max-width:54ch">{html.escape(c['dek'])}</p>
      <div class="row" style="margin-top:32px">
        <a class="b" href="{rel(d,'contact-us.html')}">Tell us what you are seeing</a>
        <a class="b b-ghost" href="tel:{SITE['tel_href']}">{icon('phone')} {SITE['tel']}</a>
      </div>
    </div>
    <figure class="phead-fig phead-shot">
      <img src="{rel(d, lead['img'])}" alt="{html.escape(c['title'])}: {html.escape(lead['label'].lower())}" width="{lead['w']}" height="{lead['h']}">
      <figcaption>{html.escape(lead['label'])}{(' &middot; ' + html.escape(lead['cap'])) if lead['cap'] else ''}</figcaption>
    </figure>
  </div>
</section>

<section class="panel panel-auto">
  <div class="inner">
    <div class="two wide-l">
      <div data-r>
        <p class="kicker">01 The problem</p>
        <p class="t1">{html.escape(c['problem'])}</p>
      </div>
      <div data-r data-d="1">
        <p class="kicker">02 The investigation</p>
        <p class="t1">{html.escape(c['investigation'])}</p>
      </div>
    </div>
  </div>
</section>

<section class="panel panel-tight navy" data-nav="navy">
  <div class="inner" style="max-width:760px">
    <div data-r>
      <p class="kicker">The homeowner takeaway</p>
      <h2 class="d3" style="margin:0 0 18px">{html.escape(c['takeaway']['head'])}</h2>
      <p class="t1">{html.escape(c['takeaway']['body'])}</p>
    </div>
  </div>
</section>

<section class="panel panel-auto">
  <div class="inner">
    <div style="max-width:56ch" data-r>
      <p class="kicker">03 The solution</p>
      <h2 class="d3">{html.escape(c['solution']['head'])}</h2>
      <p class="t1" style="margin-top:16px">{html.escape(c['solution']['lead'])}</p>
    </div>
    <ol class="cs-steps" data-r data-d="1">{steps}</ol>
  </div>
</section>

<section class="panel panel-auto paper">
  <div class="inner">
    <div data-r style="margin-bottom:clamp(26px,4vh,40px)">
      <p class="kicker">From the job</p>
      <h2 class="d3">What it looked like.</h2>
    </div>
    <div class="cg" data-r data-d="1">{gallery}</div>
  </div>
</section>

<section class="panel panel-auto">
  <div class="inner" style="max-width:860px">
    <div data-r>
      <p class="kicker">04 The result</p>
      <p class="d3" style="margin:0 0 clamp(26px,4vh,36px)">{html.escape(c['result'])}</p>
      <a class="lnk" href="{rel(d,'services/%s.html' % c['svc'])}">More on {html.escape(c['service'].lower())} {icon('arrow')}</a>
    </div>
  </div>
</section>

<section class="panel panel-auto paper">
  <div class="inner">
    <div class="mid" data-r style="margin-bottom:clamp(30px,5vh,50px)">
      <p class="kicker">More case studies</p>
      <h2 class="d3">Other jobs, written up the same way.</h2>
    </div>
    <div class="cs-minis">{more}</div>
    <div class="row mid" style="margin-top:clamp(34px,5vh,52px)">
      <a class="b b-ghost" href="{rel(d,'case-studies.html')}">All {len(CASES['cases'])} case studies</a>
    </div>
  </div>
</section>

<section class="panel panel-auto navy" data-nav="navy">
  <div class="inner mid" style="max-width:760px">
    <div data-r>
      <p class="kicker">Next step</p>
      <h2 class="d2" style="margin-bottom:20px">Seeing something like this?</h2>
      <p class="t1" style="margin-bottom:clamp(28px,4vh,40px)">One line is enough. We will tell you whether this is the thing you are dealing with and what it takes to find out for certain.</p>
    </div>
    <div class="ask" data-ask data-ask-next="{rel(d,'contact-us.html')}" data-r data-d="1">
      <form class="ask-form">
        <input type="text" name="say" placeholder="Where it is, and how long it has been going on" aria-label="Tell us what you are seeing" maxlength="160" autocomplete="off">
        <button class="b" type="submit">Get started</button>
      </form>
      <p class="ask-note">Or call <a href="tel:{SITE['tel_href']}">{SITE['tel']}</a> and talk to a person</p>
    </div>
  </div>
</section>
"""
    title = "%s Case Study | %s" % (c["title"], SITE["name"])
    if len(title) > 62:
        title = "%s | %s Case Study" % (c["service"], SITE["name"])
    # The standfirst alone is about fifty characters, which Google pads out
    # with whatever it finds. Giving it the problem as well fills the snippet
    # with the sentence a worried homeowner would recognise.
    desc = "%s %s" % (c["dek"], c["problem"])
    if len(desc) > 185:
        desc = desc[:182].rsplit(" ", 1)[0] + "..."
    write(
        "case-studies/%s.html" % c["slug"],
        title, desc,
        body, depth=1, active="case-studies",
        share={"img": lead["img"], "w": lead["w"], "h": lead["h"],
               "alt": "%s: %s" % (c["title"], lead["label"].lower())},
        jsonld=[LOCAL_BUSINESS, case_schema(c),
                crumb_schema([("Home", "index.html"),
                              ("Case Studies", "case-studies.html"),
                              (c["title"], "case-studies/%s.html" % c["slug"])])],
    )


def quiz_block():
    """The assessment questionnaire, rendered from content/site.json so the
    questions stay in one place and match the set MMP already runs."""
    q = SITE_CONTENT["quiz"]
    out = ""
    for i, item in enumerate(q["questions"]):
        opts = "".join(
            '<button type="button" class="q-opt" data-w="%d">%s</button>' % (w, html.escape(label))
            for label, w in item["opts"]
        )
        out += (f'<div class="q{" on" if i == 0 else ""}" data-q data-key="{item["key"]}">'
                f'<h3 class="q-ask">{html.escape(item["ask"])}</h3>'
                f'<div class="q-opts">{opts}</div></div>')
    return out


def quiz_data():
    q = SITE_CONTENT["quiz"]
    return json.dumps({"max": sum(max(o[1] for o in i["opts"]) for i in q["questions"]),
                       "bands": q["bands"]})


def faq_block(limit=None, depth=0):
    items = SITE_CONTENT["faq"][:limit] if limit else SITE_CONTENT["faq"]
    out = ""
    for f in items:
        out += ('<div class="acc-item">'
                '<button class="acc-btn" aria-expanded="false">%s<i></i></button>'
                '<div class="acc-panel"><p>%s</p></div></div>'
                % (html.escape(f["q"]), html.escape(f["a"])))
    return out


def team_block():
    """A real face where the initial used to be. The initial stays as the
    fallback so a missing file degrades to the old card rather than a hole,
    and the note is optional because most of the crew only have a job title."""
    out = ""
    for m in SITE_CONTENT["team"]:
        name, role = html.escape(m["name"]), html.escape(m["role"])
        if m.get("photo"):
            av = (f'<img class="tm-av" src="assets/team/{html.escape(m["photo"])}"'
                  f' alt="{name}, {role} at {html.escape(SITE["name"])}"'
                  f' width="640" height="800" loading="lazy" decoding="async">')
        else:
            av = f'<span class="tm-av tm-ini">{html.escape(m["name"][0])}</span>'
        note = f'<p>{html.escape(m["note"])}</p>' if m.get("note") else ""
        out += (f'<div class="tm" data-r>{av}'
                f'<b>{name}</b>'
                f'<span class="tm-role">{role}</span>'
                f'{note}</div>')
    return out


def plans_block():
    out = ""
    for pl in SITE_CONTENT["commercial"]["plans"]:
        pts = "".join("<li>%s</li>" % html.escape(x) for x in pl["points"])
        out += (f'<div class="plan" data-r>'
                f'<span class="plan-tag">{html.escape(pl["tag"])}</span>'
                f'<h3>{html.escape(pl["name"])}</h3>'
                f'<p>{html.escape(pl["blurb"])}</p>'
                f'<ul class="signs">{pts}</ul>'
                f'</div>')
    return out


def svc_cat_buttons():
    out = ['<button data-go="all" aria-current="true">Everything</button>']
    for c in CATS:
        out.append('<button data-go="%s">%s</button>' % (c["id"], html.escape(c["label"])))
    return "".join(out)


SVC_ICON = {
    "leak-detection":     '<circle cx="11" cy="11" r="6.4"/><path d="m15.8 15.8 4.6 4.6"/><path d="M11 8.2v5.6M8.4 11h5.2"/>',
    "french-drains":      '<path d="M3 15h18M6 15v-4a6 6 0 0 1 12 0v4"/><path d="M9 19.5h6M7 21.5h10"/>',
    "sump-pumps":         '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M12 11V5M12 5h5a2 2 0 0 1 2 2"/><path d="M9.5 15.5h5"/>',
    "water-damage":       '<path d="M12 3.2S6 9.4 6 13.4a6 6 0 0 0 12 0C18 9.4 12 3.2 12 3.2Z"/><path d="M9.6 13.8a2.4 2.4 0 0 0 2.4 2.4"/>',
    "foundation-repair":  '<path d="M3 20h18M5 20V9l7-5 7 5v11"/><path d="M9 20v-5h6v5"/>',
    "mold-remediation":   '<circle cx="8.5" cy="9.5" r="3"/><circle cx="15" cy="13" r="3.6"/><path d="M4 20h16"/>',
    "air-sealing":        '<path d="M3 8h13a3 3 0 1 0-3-3"/><path d="M3 13h16a3 3 0 1 1-3 3"/><path d="M3 18h9"/>',
    "stucco-remediation": '<path d="M4 4h16v16H4z"/><path d="M4 10h16M4 15h16M10 4v6M15 10v5M8 15v5"/>',
    "exterior-repairs":   '<path d="M3 11 12 4l9 7"/><path d="M5.5 9.6V20h13V9.6"/><path d="M10 20v-5h4v5"/>',
    "fiberglass-deck-repair":   '<path d="M3 9h18v3H3z"/><path d="M5 12v8M19 12v8"/><path d="M8 5.5 12 3l4 2.5"/><path d="M10 15.5h4"/>',
    "fiberglass-deck-replacement": '<path d="M3 8h18v3H3z"/><path d="M5 11v9M19 11v9"/><path d="M12 2.5v4M10 4.5l2-2 2 2"/><path d="M8 15h8"/>',
    "basement-waterproofing":   '<path d="M3 9.5 12 4l9 5.5"/><path d="M5.5 9v11h13V9"/><path d="M8 20v-5h8v5"/><path d="M8 12.5h8"/>',
    "masonry-pointing":         '<path d="M3 5h18v14H3z"/><path d="M3 9.7h18M3 14.3h18"/><path d="M9 5v4.7M15 9.7v4.6M9 14.3V19"/>',
    "stucco-repair":            '<path d="M4 4h16v16H4z"/><path d="M8 4v16M16 4v16"/><path d="M4 12h16"/><path d="m18 16 2 2-2 2"/>',
    "concrete-repair":          '<path d="M3 13h18v7H3z"/><path d="M8 13v7M16 13v7"/><path d="M6 10.5 12 7l6 3.5"/>',
    "historic-preservation":    '<path d="M4 20h16M6 20V9m12 11V9"/><path d="M3 9h18L12 3.5Z"/><path d="M10 20v-7h4v7"/>',
    "winterization":            '<path d="M12 3v18M4.5 7.5l15 9M19.5 7.5l-15 9"/><path d="M9.5 5 12 3l2.5 2M9.5 19 12 21l2.5-2"/>',
    "efflorescence":            '<path d="M4 4h16v16H4z"/><path d="M4 11h16"/><circle cx="8.5" cy="15.5" r="1.3"/><circle cx="13" cy="17.5" r="1"/><circle cx="16" cy="14.5" r="1.2"/>',
    "odor-investigation":       '<path d="M7 20c0-5 4-5 4-9a3 3 0 1 0-6 0"/><path d="M14 20c0-5 4-5 4-9a3 3 0 0 0-3-3"/>',
    "interior-repairs":         '<path d="M3 10.5 12 4l9 6.5"/><path d="M5.5 10v10h13V10"/><path d="m13.5 13-4 4M11 12.5l1.5 1.5"/>',
    "flooring":                 '<path d="M3 6h18v12H3z"/><path d="M3 10h18M3 14h18"/><path d="M9 6v4M15 10v4M9 14v4"/>',
    "emergency-cleanup":        '<path d="M12 3.2S6.5 9 6.5 13a5.5 5.5 0 0 0 11 0C17.5 9 12 3.2 12 3.2Z"/><path d="M12 9v4M12 15.5h.01"/>',
}


def svc_cards(depth=0, limit=None, exclude=None):
    out = []
    for s in SERVICES:
        if exclude and s["slug"] in exclude:
            continue
        if limit and len(out) >= limit:
            break
        glyph = SVC_ICON.get(s["slug"], SVC_ICON["leak-detection"])
        out.append(f"""
      <a class="svc" data-cat="{s['cat']}" href="{rel(depth,'services/%s.html' % s['slug'])}" data-r>
        <span class="svc-ic" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">{glyph}</svg></span>
        <span class="svc-tag">{html.escape(s['scale'])}</span>
        <h3>{html.escape(s['title'])}</h3>
        <p>{html.escape(s['blurb'])}</p>
        <span class="lnk">What we fix {icon('arrow')}</span>
      </a>""")
    return "".join(out)


# ----------------------------------------------------------------- service pages
def svc_video(s, depth=1):
    """The mascot film for this service, if one exists. First frame is the
    character card, so it doubles as the poster and nothing extra loads
    until somebody presses play."""
    v = s.get("video")
    if not v:
        return ""
    return f"""
<section class="panel panel-auto" id="watch">
  <div class="inner">
    <div class="mid" data-r style="margin-bottom:clamp(28px,4vh,44px)">
      <p class="kicker">Watch</p>
      <h2 class="d3">A quick look at {html.escape(s['short'].lower())}.</h2>
    </div>
    <div class="svid" data-svid data-r data-d="1">
      <video preload="none" playsinline
             poster="{rel(depth,'assets/video/poster/%s.jpg' % v)}"
             src="{rel(depth,'assets/video/%s.m4v' % v)}"></video>
      <button type="button" class="svid-play" aria-label="Play video">
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.6v12.8c0 .8.9 1.3 1.5.8l9.2-6.4c.6-.4.6-1.2 0-1.6L9.5 4.8c-.7-.5-1.5 0-1.5.8Z"/></svg>
      </button>
    </div>
    <p class="svid-meta">{html.escape(s.get('video_len','') )} &middot; sound on</p>
  </div>
</section>
"""


def svc_form(s, depth=1):
    """A short lead form on every service page, tagged with the service so
    whoever picks it up already knows what it is about."""
    return f"""
<section class="panel panel-auto paper" id="ask">
  <div class="inner" style="max-width:720px">
    <div class="mid" data-r style="margin-bottom:clamp(26px,3.5vh,38px)">
      <p class="kicker">Ask about this</p>
      <h2 class="d3">Tell us what you are seeing.</h2>
      <p class="t1" style="margin:16px auto 0;max-width:46ch">Someone who knows {html.escape(s['short'].lower())} will come back to you.</p>
    </div>
    <form class="form svc-form" data-lead data-r data-d="1" novalidate>
      <input type="hidden" name="service" value="{html.escape(s['title'])}">
      <div class="two-f">
        <div>
          <label for="sf-name">Name</label>
          <input id="sf-name" name="name" type="text" placeholder="Your name" autocomplete="name" required>
        </div>
        <div>
          <label for="sf-phone">Phone</label>
          <input id="sf-phone" name="phone" type="tel" placeholder="(555) 000 0000" autocomplete="tel" required>
        </div>
      </div>
      <div class="two-f">
        <div>
          <label for="sf-email">Email</label>
          <input id="sf-email" name="email" type="email" placeholder="you@email.com" autocomplete="email" required>
        </div>
        <div>
          <label for="sf-zip">Property ZIP</label>
          <input id="sf-zip" name="zip" type="text" inputmode="numeric" maxlength="5" placeholder="19103" autocomplete="postal-code" required>
        </div>
      </div>
      <div>
        <!-- Required since 21 December 2026, same as the contact form. An
             address typed into the box below instead lands in Details
             rather than its own column on the board. The script lifts the
             requirement when the ZIP is outside the coverage map. -->
        <label for="sf-address">Property address</label>
        <input id="sf-address" name="address" type="text" placeholder="123 Main St, Philadelphia" autocomplete="street-address" required>
      </div>
      <div>
        <label for="sf-msg">What are you seeing? <span class="opt">optional</span></label>
        <textarea id="sf-msg" name="message" placeholder="Where it is, how long it has been going on, anything you have already tried."></textarea>
      </div>
      <button class="b" type="submit">Send</button>
      <p class="form-note">If water is moving right now, call {SITE['tel']} rather than waiting on a reply.</p>
    </form>
  </div>
</section>
"""


def title_for(s):
    """Search results cut off around sixty characters, so the page title uses
    the short service name and drops Greater. A handful are still long enough
    that the city has to go too."""
    base = "%s, Philadelphia | %s" % (s["short"], SITE["name"])
    if len(base) <= 60:
        return base
    return "%s | %s" % (s["short"], SITE["name"])


# Which guides belong on which service page. Deliberately short: a link
# earns its place by being the thing that person would read next, and the
# brief is explicit that contextual links are what make a page perform,
# not a link on every page. The cost guide is absent until it carries real
# numbers.
SVC_GUIDES = {
    "water-damage":            ["water-damage-first-24-hours.html",
                                "does-insurance-cover-mold.html"],
    "emergency-cleanup":       ["water-damage-first-24-hours.html",
                                "does-insurance-cover-mold.html"],
    "mold-remediation":        ["does-insurance-cover-mold.html",
                                "water-damage-first-24-hours.html"],
    "leak-detection":          ["water-damage-first-24-hours.html"],
    "basement-waterproofing":  ["water-damage-first-24-hours.html"],
    "odor-investigation":      ["does-insurance-cover-mold.html"],
}


def svc_guides(s, d=1):
    slugs = SVC_GUIDES.get(s["slug"])
    if not slugs:
        return ""
    by = {g["slug"]: g for g in GUIDES}
    cards = "".join(
        '<a class="gmore-i" href="%s"><b>%s</b><span>%s</span></a>'
        % (rel(d, sl), html.escape(by[sl]["h1"]), html.escape(by[sl]["desc"]))
        for sl in slugs if sl in by and not by[sl].get("noindex"))
    if not cards:
        return ""
    return f"""
<section class="panel panel-auto">
  <div class="inner" style="max-width:760px">
    <p class="kicker">Read first</p>
    <h2 class="d3" style="margin-bottom:clamp(20px,3vh,30px)">Before you call, or while you wait.</h2>
    <div class="gmore">{cards}</div>
  </div>
</section>
"""


def build_service(s):
    d = 1
    signs = "".join("<li>%s</li>" % html.escape(x) for x in s["signs"])
    what = "".join('<p class="t1">%s</p>' % html.escape(p) for p in s["what"])
    steps = "".join(
        '<li><span class="n">%02d</span><div><h3>%s</h3><p>%s</p></div></li>'
        % (i + 1, html.escape(st["h"]), html.escape(st["p"]))
        for i, st in enumerate(s["steps"])
    )
    inc = "".join("<li>%s</li>" % html.escape(x) for x in s["includes"])
    faq = "".join(
        f"""<div class="acc-item">
          <button class="acc-btn" aria-expanded="false">{html.escape(f['q'])}<i></i></button>
          <div class="acc-panel"><p>{html.escape(f['a'])}</p></div>
        </div>"""
        for f in s["faq"]
    )
    # Related work uses the same icon card as the services page, so no
    # service page carries a photograph from a different job.
    rel_cards = "".join(
        f"""<a class="svc" data-cat="{BY_SLUG[r]['cat']}" href="{BY_SLUG[r]['slug']}.html" data-r>
          <span class="svc-ic" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">{SVC_ICON.get(BY_SLUG[r]['slug'], SVC_ICON['leak-detection'])}</svg></span>
          <span class="svc-tag">{html.escape(BY_SLUG[r]['scale'])}</span>
          <h3>{html.escape(BY_SLUG[r]['title'])}</h3>
          <p>{html.escape(BY_SLUG[r]['blurb'])}</p>
          <span class="lnk">What we fix {icon('arrow')}</span>
        </a>"""
        for r in s["related"] if r in BY_SLUG
    )

    # If Lynn has written up a job in this category, put it here. A reader who
    # has got this far is already convinced of the problem; what they want next
    # is to see one of these actually run.
    mine = case_slug_by_service().get(s["slug"], [])
    svc_cases = ""
    if mine:
        svc_cases = f"""
<section class="panel panel-auto" id="case-studies">
  <div class="inner">
    <div class="mid" data-r style="margin-bottom:clamp(30px,5vh,50px)">
      <p class="kicker">{'Case studies' if len(mine) > 1 else 'Case study'}</p>
      <h2 class="d3">{'Jobs' if len(mine) > 1 else 'A job'} we wrote up in full.</h2>
    </div>
    <div class="cs-minis{' two-up' if len(mine) == 2 else ''}">{''.join(case_card(c, 1) for c in mine)}</div>
  </div>
</section>"""

    start_label = {
        "inspection": "Book a paid inspection",
        "project": "Discuss this project",
        "video": "Book a video consultation",
    }[s["start"]]

    body = f"""
<section class="phead">
  <div class="phead-in">
    <div class="phead-txt">
      <p class="crumb"><a href="{rel(d,'index.html')}">Home</a> &nbsp;/&nbsp; <a href="{rel(d,'services.html')}">Services</a> &nbsp;/&nbsp; {html.escape(s['title'])}</p>
      <span class="pill warm">{html.escape(s['scale'])} &middot; {html.escape(CAT_LABEL[s['cat']])}</span>
      <h1 class="d2" style="margin:20px 0 22px;max-width:16ch">{html.escape(s['title'])}</h1>
      <p class="t1" style="max-width:52ch">{html.escape(s['lead'])}</p>
      <div class="row" style="margin-top:32px">
        <a class="b" href="{rel(d,'contact-us.html')}?path={s['start']}">{start_label}</a>
        <a class="b b-ghost" href="tel:{SITE['tel_href']}">{icon('phone')} {SITE['tel']}</a>
      </div>
    </div>
    <figure class="phead-fig phead-art">
      <span class="phead-scene"><svg viewBox="0 0 400 300" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" role="img" aria-label="{html.escape(s['title'])}">{SVC_SCENE.get(s['slug'], SVC_SCENE[CAT_SCENE[s['cat']]])}</svg></span>
    </figure>
  </div>
</section>

<section class="panel panel-auto">
  <div class="inner">
    <div class="two wide-l">
      <div data-r>
        <p class="kicker">What this actually is</p>
        <div class="stack">{what}</div>
      </div>
      <div data-r data-d="1">
        <p class="kicker">Signs you have this problem</p>
        <ul class="signs">{signs}</ul>
      </div>
    </div>
  </div>
</section>

<section class="panel panel-auto navy" data-nav="navy">
  <div class="inner">
    <div style="max-width:52ch" data-r>
      <p class="kicker">How the work runs</p>
      <h2 class="d3">Every job in this category follows the same order.</h2>
    </div>
    <div class="two" style="margin-top:clamp(34px,5vh,58px);align-items:start">
      <ul class="pr-steps" data-r data-d="1" style="gap:0">{steps}</ul>
      <div data-r data-d="2">
        <p class="kicker">What is included</p>
        <ul class="signs">{inc}</ul>
      </div>
    </div>
  </div>
</section>

{svc_video(s, d)}
<section class="panel panel-auto paper">
  <div class="inner" style="max-width:860px">
    <div data-r>
      <p class="kicker">Questions people ask</p>
      <h2 class="d3" style="margin-bottom:clamp(26px,4vh,40px)">{html.escape(s['short'])}, answered plainly.</h2>
    </div>
    <div class="acc" data-r data-d="1">{faq}</div>
  </div>
</section>
{svc_form(s, d)}

{svc_cases}
{svc_guides(s, d)}
<section class="panel panel-auto paper">
  <div class="inner">
    <div class="mid" data-r style="margin-bottom:clamp(30px,5vh,50px)">
      <p class="kicker">Related work</p>
      <h2 class="d3">Problems that usually travel with this one.</h2>
    </div>
    <div class="svc-grid">{rel_cards}</div>
  </div>
</section>

<section class="panel panel-auto navy" data-nav="navy">
  <div class="inner mid" style="max-width:760px">
    <div data-r>
      <p class="kicker">Next step</p>
      <h2 class="d2" style="margin-bottom:20px">Tell us what you are seeing.</h2>
      <p class="t1" style="margin-bottom:clamp(28px,4vh,40px)">One line is enough. We will tell you whether this is the thing you are dealing with and what it takes to find out for certain.</p>
    </div>
    <div class="ask" data-ask data-ask-next="{rel(d,'contact-us.html')}" data-r data-d="1">
      <form class="ask-form">
        <input type="text" name="say" placeholder="Where it is, and how long it has been going on" aria-label="Tell us what you are seeing" maxlength="160" autocomplete="off">
        <button class="b" type="submit">Get started</button>
      </form>
      <p class="ask-note">Or call <a href="tel:{SITE['tel_href']}">{SITE['tel']}</a> and talk to a person</p>
    </div>
  </div>
</section>
"""
    write(
        "services/%s.html" % s["slug"],
        title_for(s),
        s.get("meta", s["blurb"]),
        body, depth=1, active="services",
        jsonld=[
            LOCAL_BUSINESS,
            service_schema(s),
            faq_schema(s["faq"]),
            crumb_schema([("Home", "index.html"), ("Services", "services.html"),
                          (s["title"], "services/%s.html" % s["slug"])]),
        ],
    )


# ----------------------------------------------------------------- crawlers
# Everyone is allowed. The AI crawlers are named explicitly so nobody later
# mistakes a blanket rule for an oversight: being readable by ChatGPT,
# Claude, Perplexity and Gemini is how the business gets recommended in them.
ROBOTS = """User-agent: *
Allow: /

# AI search and assistant crawlers, allowed on purpose
User-agent: GPTBot
User-agent: OAI-SearchBot
User-agent: ChatGPT-User
User-agent: ClaudeBot
User-agent: Claude-SearchBot
User-agent: Claude-User
User-agent: PerplexityBot
User-agent: Perplexity-User
User-agent: Google-Extended
User-agent: Applebot-Extended
User-agent: Bingbot
Allow: /

Sitemap: %s/sitemap.xml
"""


def llms_txt():
    """A plain-text summary of the business for AI assistants (llmstxt.org).
    Built from the same content as the pages, so it never drifts from them."""
    u = SITE["url"]
    lines = [
        "# %s" % SITE["name"], "",
        "> Leak detection, mold remediation, water damage restoration and moisture "
        "repair for homes and commercial buildings across the %s. "
        "We find the source of the water before quoting the repair." % SITE["areas"], "",
        "- Phone: %s" % SITE["tel"],
        "- Email: %s" % SITE["email"],
        "- Service area: %s" % SITE["areas"],
        "- Founder: Joshua Kent",
        "- Paid assessments: partial (up to two areas) from $500, full property from $750, "
        "credited against the repair if you go ahead",
        "- Credentials: " + "; ".join(CREDENTIALS) + "; Indoor Air Quality Association corporate member",
        "", "## How we work", "",
        "- We will not remediate mold without finding and fixing the source of the water.",
        "- We will not restore an interior while the building envelope is still open.",
        "- We will not test for mold and then sell the remediation. Testing belongs with an independent company.",
        "- We will not quote a repair we have not diagnosed.",
        "", "## Services", "",
    ]
    for s in SERVICES:
        lines.append("- [%s](%s/services/%s.html): %s" % (s["title"], u, s["slug"], s["blurb"]))
    lines += ["", "## Case studies", "",
              "Real Moisture Master Pros jobs: the problem, the investigation, "
              "the repair and the result, with job photographs.", ""]
    for c in CASES["cases"]:
        lines.append("- [%s](%s/case-studies/%s.html): %s"
                     % (c["title"], u, c["slug"], c["dek"]))
    lines += ["", "## Service plans", "",
              "Ongoing plans for homes and commercial buildings, in three kinds "
              "(Service, Preventive Maintenance, Emergency Readiness) and five "
              "tiers each (Silver, Gold, Platinum, Triple Platinum, Elite). "
              "Each tier includes everything in the tier below it. Plans are "
              "priced on the property, so no list price is published.", ""]
    for pl in PLANS["plans"]:
        lines.append("- [%s %s](%s/plans.html#%s): %s"
                     % (pl["sector"].capitalize(), pl["name"], u, pl["slug"], pl["lead"]))
    lines += ["", "## Key pages", "",
              "- [Home](%s/)" % u,
              "- [All services](%s/services.html)" % u,
              "- [Case studies](%s/case-studies.html)" % u,
              "- [Residential and commercial service plans](%s/plans.html)" % u,
              "- [Commercial property services](%s/commercial.html): %s" % (u, SITE_CONTENT["commercial"]["lead"]),
              "- [Our work, photo reports](%s/work.html)" % u,
              "- [About and credentials](%s/about.html)" % u,
              "- [Contact and FAQ](%s/contact-us.html)" % u,
              "", "## Frequently asked questions", ""]
    for f in SITE_CONTENT["faq"]:
        lines.append("- %s %s" % (f["q"], f["a"]))
    return "\n".join(lines) + "\n"


# ----------------------------------------------------------------- run
# British spellings have now been reported twice by the client. Rather than
# rely on remembering, every build checks the pages it just wrote. It only
# warns: a spelling should never stop a deploy. Add to the list as needed.
BRITISH = (
    "enquir|labour|neighbour|travelled|travelling|cancelled|modelling|labelled|"
    "fibre|centre|centred|metre|litre|theatre|calibre|colour|favour|favourite|"
    "behaviour|harbour|honour|humour|odour|rumour|vapour|armour|flavour|"
    "catalogue|dialogue|analogue|defence|offence|licence|pretence|practise|"
    "organis|recognis|realis|specialis|minimis|maximis|prioritis|summaris|"
    "analyse|apologis|authoris|utilis|aluminium|mould|plough|storey|kerb|tyre|"
    "draught|sceptical|cheque|ageing|judgement|programme|whilst|amongst|"
    "speciality|manoeuvre|fulfil|instalment|enrolment|skilful|marvellous"
)


def check_spelling():
    """Warn about British spellings in the text a visitor actually reads."""
    import html as _html
    found = []
    for name in sorted(PAGES):
        path = os.path.join(OUT, name)
        if not os.path.exists(path):
            continue
        with open(path) as f:
            raw = f.read()
        body = re.sub(r"<!--.*?-->", " ", raw, flags=re.S)
        body = re.sub(r"<(script|style)\b.*?</\1>", " ", body, flags=re.S | re.I)
        body = _html.unescape(re.sub(r"<[^>]+>", " ", body))
        for m in re.finditer(r"\b(" + BRITISH + r")[a-z]*\b", body, re.I):
            found.append((name, m.group(0)))
    if found:
        print("\n  !! British spellings in the built pages:")
        for name, word in sorted(set(found)):
            print("     %-38s %s" % (name, word))
    return found


# ------------------------------------------------------------------ guides
# Informational pages, not services, so they sit at the root rather than in
# services/ and are listed under Resources. Written here rather than in
# src/ because every one of them carries its own schema, and because a file
# dropped into the output folder by hand is deleted on the next build.
#
# House rules these follow, from the build brief of December 2026:
#   the opening paragraph answers the question before anything else,
#   every factual claim carries a source link or a number,
#   the FAQ is plain visible markup, so it reads with JavaScript off and
#   the schema wording can match the page exactly.

GUIDE_UPDATED = "December 28, 2026"

EPA_DRY = "https://www.epa.gov/mold/mold-course-chapter-4"
EPA_GUIDE = "https://www.epa.gov/sites/default/files/2016-10/documents/moldguide12.pdf"
EPA_MILDEW = "https://www.epa.gov/mold/what-difference-between-mold-and-mildew"
CDC_MOLD = "https://www.cdc.gov/niosh/mold/about/index.html"
CDC_FIX = "https://www.cdc.gov/niosh/mold/testing-remediation/index.html"
FEMA_CLEAN = "https://www.fema.gov/fact-sheet/dont-wait-clean-or-make-repairs-1"
FEMA_MOLD = ("https://www.fema.gov/press-release/20250121/"
             "proper-cleanup-following-hurricanes-can-reduce-mold-and-minimize-health")
PA_INS = ("https://www.pa.gov/agencies/insurance/consumer-help-center/"
          "learn-about-insurance/homeowners/natural-disaster-insurance-guide")
PA_FLOOD = ("https://www.pa.gov/agencies/insurance/consumer-help-center/"
            "learn-about-insurance/flood-insurance")
PA_HEALTH = ("https://www.pa.gov/content/dam/copapwp-pagov/en/health/documents/topics/"
             "documents/environmental-health/Mold%20Factsheet%20-%20Basic.pdf")
NAIC_HOME = "https://content.naic.org/consumer/homeowners-insurance.htm"
TDI_MOLD = "https://www.tdi.texas.gov/tips/mold-coverage.html"


GUIDES = [
    {
        "slug": "water-damage-first-24-hours.html",
        "h1": "Water Damage: The First 24 Hours",
        "title": "Water Damage: The First 24 Hours | What To Do First",
        "desc": "Safety, then stopping the source, then drying. What to do in the first "
                "24 hours after water damage, and why mold can start within 24 to 48 hours.",
        "crumb": "Water Damage: The First 24 Hours",
        "lede": "After water damage the order is safety, then stopping the source, then "
                "drying. Keep away from electrics in standing water, shut off the supply "
                "if a pipe has failed, and start removing water and drying the space as "
                "soon as it is safe. Drying is on a clock: mold can begin growing on wet "
                "material within 24 to 48 hours.",
        "howto": {
            "name": "What to do in the first 24 hours after water damage",
            "steps": [
                ("Make the area safe",
                 "Stay out of standing water near electrics, cut the power if the panel "
                 "is safe to reach, and wear boots, gloves, goggles and an N-95 mask."),
                ("Stop the source",
                 "Close the main shutoff for a failed line or appliance, or cover the "
                 "opening if the water is coming from outside."),
                ("Photograph it before you move it",
                 "A wide shot of each room, then close shots of the damage and of the "
                 "component that failed."),
                ("Remove the water and start drying",
                 "Wet vacuum first, then fans and dehumidifiers. Wet material needs to "
                 "be dry within 24 to 48 hours."),
                ("Check what you cannot see",
                 "Cavities, subfloors and insulation hold water long after the surface "
                 "feels dry. Read them with a meter or a camera."),
            ],
        },
        "faqs": [
            {"q": "How long do I have before mold starts after water damage?",
             "a": "The working figure is 24 to 48 hours. The EPA's guidance is that if "
                  "wet material is dried inside that window, in most cases mold will not "
                  "grow. It calls that a guideline rather than a guarantee, and warns that "
                  "growth may already have started even where drying was done in time."},
            {"q": "Is it safe to run fans after a leak?",
             "a": "Only if mold has not already started. Both FEMA and the EPA say not "
                  "to run fans where mold is growing, because the airflow spreads spores "
                  "into rooms that were not affected. If you can see or smell growth, "
                  "leave the fans off."},
            {"q": "Does a dry surface mean the wall is dry?",
             "a": "No. Plaster and drywall dry first while the cavity behind them stays "
                  "wet for days. That is why drying is confirmed with a moisture meter or a "
                  "thermal camera rather than by touch."},
            {"q": "What should I throw out after water damage?",
             "a": "FEMA's guidance is to discard anything wet with flood water that "
                  "cannot be cleaned and dried within 24 to 48 hours. Porous items such as "
                  "mattresses and carpet padding usually qualify. Photograph them "
                  "first."},
        ],
        "body": """
<h2>Safety first</h2>
<p>Water and electricity are the part of this that actually hurts people. FEMA's
cleanup guidance is blunt about it: do not touch electrical equipment while it is
wet or while you are standing in water, and turn the power off at the panel if
you can reach it safely. Standing water can be charged from underground or downed
lines.</p>
<p>Treat the water itself as dirty unless you know otherwise.
<a href="%(FEMA_MOLD)s" rel="nofollow">FEMA recommends</a> boots, rubber gloves,
goggles and an N-95 respirator at a minimum. Anyone with asthma or a weakened
immune system should stay out, which is also
<a href="%(CDC_MOLD)s" rel="nofollow">the CDC's position</a> on who is most at
risk around damp buildings.</p>

<h2>Stop the source</h2>
<p>Drying a room while water is still arriving achieves nothing. If a supply
line, water heater or appliance has failed, close the main shutoff rather than
hunting for an isolating valve you may not find in time. In most Philadelphia row
homes the main sits in the basement near the street-facing wall, within a few
feet of the meter.</p>
<p>If the water is coming in from outside, the supply does not stop until the
opening is covered, and a tarp buys you the drying window. If it is a sewer
backup, stop using every fixture upstream of it.</p>

<h2>Document before moving anything</h2>
<p>Insurers assess both the cause and the extent, and both are easier to
establish before cleanup starts. Take a wide shot of each affected room, then
close shots of the damage, the component that failed, and the depth the water
reached against a door frame. Keep damaged items until they have been seen. What
a policy pays depends heavily on whether the damage reads as sudden or gradual,
covered in <a href="%(INSURANCE)s">does homeowners insurance cover mold</a>.</p>

<h2>Start drying</h2>
<p>This is the part that is on a clock. The EPA's guidance is that
<a href="%(EPA_DRY)s" rel="nofollow">if wet material is dried within 24 to 48
hours, in most cases mold will not grow</a>. Lift standing water with a wet
vacuum, then bring in air movement and dehumidification once the electrics have
been confirmed safe.</p>
<p>Three specifics from the same guidance are where people lose the drying race.
Carpet backing and padding have to be dried as well as the carpet, or mold is the
likely result. Drywall can sometimes be dried in place if there is no obvious
swelling and the seams are intact. Keep indoor humidity below 60 percent while
you are drying, and ideally between 30 and 50 percent.</p>
<p>Anything wet with flood water that cannot be dried within 24 to 48 hours
should go. Mattresses, carpet padding and cavity insulation are the usual
casualties.</p>

<h2>What not to do</h2>
<ul>
<li><strong>Do not run fans if mold is already growing.</strong> The EPA and FEMA
both warn that the airflow spreads spores into rooms that were fine.</li>
<li><strong>Do not mix bleach and ammonia.</strong> The combination produces toxic
vapor, which FEMA flags specifically in post-flood cleanup advice.</li>
<li><strong>Do not paint or caulk over mold.</strong> It hides growth.</li>
<li><strong>Do not trust a dry surface.</strong> Plaster dries long before the
cavity behind it does.</li>
<li><strong>Do not clear anything out before photographing it.</strong></li>
</ul>

<h2>When to call someone</h2>
<p>Handle a clean, contained spill yourself and call for the rest. The triggers
are water that has sat for more than 48 hours, water from a sewer line or a
flood, water that has reached a wall cavity, ceiling or subfloor, and any
affected area larger than about ten square feet, which is where
<a href="%(EPA_GUIDE)s" rel="nofollow">the EPA's homeowner guide</a> stops
treating it as a do-it-yourself job. Call sooner if anyone in the building has
asthma or a weakened immune system.</p>
<p>What we do on arrival is find the water you cannot see, which usually decides
whether this becomes a mold job a month later. See our
<a href="%(WATERDAMAGE)s">water damage restoration work</a>, or
<a href="%(CONTACT)s">tell us what you are looking at</a>.</p>
""",
    },

    {
        "slug": "mold-remediation-cost-philadelphia.html",
        "h1": "Mold Remediation Cost in the Philadelphia Area",
        "title": "Mold Remediation Cost, Philadelphia | What Drives the Price",
        "desc": "What drives the cost of mold remediation in Philadelphia: the size of "
                "the growth, what it grows on, containment, and the rebuild after.",
        "crumb": "Mold Remediation Cost",
        # Held back from the index and the sitemap until Josh supplies real
        # ranges from job data. A cost page without costs is a page that
        # ranks for a question it does not answer, and the complaints land
        # on whoever picks up the phone.
        "noindex": True,
        "lede": "The cost of mold remediation is set by four things: how much growth there "
                "is, what it is growing on, how much of the building has to be sealed off "
                "to work safely, and how much has to be rebuilt afterwards. The same "
                "square footage of mold can differ several times over in price depending "
                "on those four, which is why a figure quoted before anyone has looked is "
                "rarely the figure you end up paying.",
        "faqs": [
            {"q": "Why will nobody quote mold remediation over the phone?",
             "a": "Because the two things that move the price most are invisible from the "
                  "outside: how far the growth extends inside the wall or floor, and what "
                  "is still feeding it with water. A quote given before either is known is "
                  "a guess, and it gets revised once work starts."},
            {"q": "Does the inspection cost come off the remediation?",
             "a": "Ask when you book, because it varies by the kind of inspection. Our "
                  "inspection pricing is published in full on the pricing page rather than "
                  "quoted case by case."},
            {"q": "Is a bigger area always more expensive?",
             "a": "Not proportionally. A large patch of surface growth on a non-porous wall "
                  "can cost less to resolve than a small one that has gone into the "
                  "framing, because the second needs material removed and rebuilt."},
            {"q": "Will my insurance pay for it?",
             "a": "It depends on what caused the water. Policies tend to respond to sudden "
                  "and accidental damage and tend to exclude damage that built up "
                  "gradually, and many cap what they pay toward mold specifically. The "
                  "cause matters more than the mold itself."},
        ],
        "body": """
<h2>What drives the cost</h2>
<p>Four things, in roughly this order of impact.</p>
<p><strong>What the mold is growing on.</strong> Growth on a painted masonry wall
is a cleaning job. The same growth on drywall, insulation or framing is a removal
and rebuild job, because
<a href="%(EPA_GUIDE)s" rel="nofollow">the EPA's guidance</a> is that mold
infiltrates porous material and fills the spaces inside it, so removing it
completely from a porous surface is difficult and often impossible. Porous
material comes out rather than being cleaned.</p>
<p><strong>How far it extends.</strong> What is visible on the surface is rarely
the full extent. The cost is set by what is behind it, which is why the extent is
established with a meter and a camera before a price is given rather than after.</p>
<p><strong>Containment.</strong> Working on mold without sealing the area spreads
it. The larger the area and the more occupied the building, the more containment,
negative air and controlled access the job needs, and that is labor and equipment
rather than materials.</p>
<p><strong>The rebuild.</strong> Remediation ends with a clean, dry cavity. Making
the room a room again, drywall, plaster, paint, trim, flooring, is a separate
cost and frequently the larger half of the total.</p>

<h2>Ranges by job size</h2>
<p class="pr-note"><strong>Figures pending.</strong> We publish ranges only from
our own completed job data, not from national averages, because a national
average for mold remediation is assembled from markets that price nothing like
Philadelphia and sets an expectation we would then have to walk back. This
section will carry real ranges by job size once that data is compiled. In the
meantime, inspection pricing is published in full on our
<a href="%(PRICING)s">pricing page</a>, and a scope and price for remediation
follows the inspection.</p>

<h2>What a quote includes</h2>
<p>A remediation quote worth comparing should separate, as line items, the
containment and setup, the removal of affected material, the cleaning and
treatment of what stays, the drying and the equipment time, the disposal, and the
rebuild. It should also say what the completion standard is: what will be
measured at the end, and what reading counts as finished.</p>
<p>If a quote is a single number with no scope attached, there is nothing to hold
anyone to, and nothing to compare against the next quote.</p>

<h2>Why inspection comes first</h2>
<p>Mold is the symptom. Water is the cause, and the
<a href="%(PA_HEALTH)s" rel="nofollow">Pennsylvania Department of Health's mold
fact sheet</a> makes the same point: the growth comes back unless the moisture
problem behind it is fixed. Remediating without finding the source buys you a
clean wall and the same job again next year, at full price.</p>
<p>That is the reason the inspection is a separate, priced piece of work rather
than a free sales call. Finding water inside a wall takes equipment and time.
What it produces is a scope: where the water is coming from, how far the damage
runs, and what it will take to fix both. See our
<a href="%(LEAKDETECTION)s">leak detection work</a> for how that is done.</p>

<h2>What makes a job cost more</h2>
<ul>
<li><strong>Delay.</strong> Mold can begin growing on wet material within 24 to 48
hours, so the window between a leak and a remediation job is short. What to do
inside it is covered in our guide to
<a href="%(FIRST24)s">the first 24 hours after water damage</a>.</li>
<li><strong>An occupied building</strong> that has to stay occupied, which means
more containment and more out-of-hours work.</li>
<li><strong>Difficult access</strong>, such as a crawl space, a finished basement
or a third-floor cavity reached through a ceiling.</li>
<li><strong>A source that is still running.</strong> Nothing dries while water is
still arriving, and the repair to stop it is its own cost.</li>
<li><strong>Documentation requirements</strong>, where a sale, a landlord dispute
or an insurance claim needs the work evidenced to a standard that will hold up.</li>
</ul>
<p>If you want this priced properly, the honest first step is a look at the
property. <a href="%(CONTACT)s">Tell us what you are seeing</a> and we will tell
you what kind of inspection it needs.</p>
""",
    },

    {
        "slug": "does-insurance-cover-mold.html",
        "h1": "Does Homeowners Insurance Cover Mold?",
        "title": "Does Homeowners Insurance Cover Mold? | Philadelphia",
        "desc": "Policies tend to cover sudden water damage and exclude gradual leaks. "
                "Where mold sits in that, where the caps are, and what to document.",
        "crumb": "Does Homeowners Insurance Cover Mold?",
        "lede": "In general, homeowners policies tend to cover water damage that is sudden "
                "and accidental, such as a pipe bursting, and tend not to cover damage that "
                "built up gradually, such as a slow leak left unrepaired. Mold is often "
                "covered only when it results from something the policy already covers, and "
                "many policies cap how much they pay toward mold. Coverage varies between "
                "policies, so the reliable answer is in your own policy documents.",
        "faqs": [
            {"q": "Is mold damage covered by homeowners insurance?",
             "a": "Generally only when the mold results from a cause the policy already "
                  "covers, such as a sudden burst pipe, and often up to a capped amount. "
                  "Mold that follows a long-running leak, condensation or deferred "
                  "maintenance is commonly excluded. Your own policy wording decides it."},
            {"q": "What is the difference between sudden and gradual damage?",
             "a": "Sudden damage happens at an identifiable moment, such as a supply line "
                  "failing. Gradual damage develops over weeks or months, such as a slow "
                  "leak behind a wall. Insurers generally treat the gradual kind as a "
                  "maintenance issue rather than an insured event."},
            {"q": "Does homeowners insurance cover mold after a flood?",
             "a": "Standard homeowners and renters policies in Pennsylvania do not cover "
                  "flood damage at all, so mold that follows a flood is generally not "
                  "covered either. That requires separate flood insurance."},
            {"q": "Is there usually a limit on mold coverage?",
             "a": "Very often, yes. Where mold coverage exists it is commonly subject to a "
                  "separate cap that is much lower than the policy's overall limit, and "
                  "some insurers offer an endorsement to raise it. Check the figure on your "
                  "declarations page rather than assuming."},
            {"q": "What should I photograph for a mold or water claim?",
             "a": "The component that failed, the water at its greatest extent, each "
                  "affected room wide and close, and any visible growth, all before cleanup "
                  "begins. Keep receipts for emergency drying, because policies generally "
                  "expect you to limit further damage."},
        ],
        "body": """
<p class="pr-note"><strong>This is general information, not insurance advice.</strong>
Policies differ, and nothing here tells you what your policy covers. Your
declarations page and policy wording are the authority, and your insurer or the
Pennsylvania Insurance Department can confirm how yours reads.</p>

<h2>Sudden and accidental versus gradual</h2>
<p>Almost every argument about a water or mold claim comes down to this
distinction, and it is worth understanding before you make the call.</p>
<p>A sudden and accidental event has a moment attached to it. A supply line lets
go, a water heater fails, a washing machine hose splits. Gradual damage has no
moment, only a duration: a slow leak behind a wall, a failed seal that has been
weeping for a season, condensation in a cavity that has never been ventilated
properly.</p>
<p>Insurers generally treat the second category as maintenance rather than an
insured loss. State regulators describe the line the same way:
<a href="%(TDI_MOLD)s" rel="nofollow">the Texas Department of Insurance</a> notes
that most home policies do not cover water damage from gradual leaks or seepage,
and that this extends to the resulting mold. The
<a href="%(NAIC_HOME)s" rel="nofollow">NAIC's consumer guidance</a> draws the
same distinction, with damage from a home's plumbing typically covered and
ground water, runoff and snow melt typically not.</p>
<p>The practical consequence is that how quickly you noticed and acted matters.
A leak reported and dried in a day reads very differently from the same leak
found when the ceiling stains.</p>

<h2>Where mold sits in a policy</h2>
<p>Mold is rarely a covered peril in its own right. It is usually treated as a
consequence, which means the question an adjuster asks is not whether mold is
covered but what caused the water that caused the mold. If that cause is covered,
the mold may follow it into the claim. If the cause is excluded, the mold is
excluded with it.</p>
<p>Pennsylvania's own homeowners guidance reflects this: the Pennsylvania
Insurance Department's homeowners material lists mold, fungus and wet rot among
the perils excluded under the standard comprehensive form, alongside wear and
tear. Its
<a href="%(PA_INS)s" rel="nofollow">natural disaster insurance guide</a> is worth
reading before you need it rather than after.</p>
<p>Flood is its own category and a common surprise. The
<a href="%(PA_FLOOD)s" rel="nofollow">Pennsylvania Insurance Department</a> is
explicit that standard homeowners and renters policies do not cover damage
resulting from a flood, and that seepage and sewer backup are not covered unless
directly caused by flood. Mold that follows a flood sits behind the same wall.</p>

<h2>Mold limits and caps</h2>
<p>Where mold coverage does exist, it is frequently capped separately and well
below the policy's overall dwelling limit. Industry and regulator sources
describe caps commonly in the low thousands per occurrence, varying considerably
by carrier and by state. Many insurers also sell an endorsement that raises the
cap or broadens what it covers, including testing and removal, and the
<a href="%(NAIC_HOME)s" rel="nofollow">NAIC</a> notes that such endorsements are
generally available to buy.</p>
<p>Two numbers decide whether a claim is worth making: your deductible and your
mold cap. If the likely cost of the work sits between them, a claim may cost you
more in future premium than it returns. That is an arithmetic question you can
answer before you call, and your declarations page carries both figures.</p>

<h2>Documentation that helps a claim</h2>
<p>Adjusters are deciding cause, extent and timing. Give them all three.</p>
<ul>
<li><strong>The failed component</strong>, photographed in place before it is
removed or replaced.</li>
<li><strong>The water at its worst</strong>, with something in frame that shows
depth, such as a door frame or a baseboard.</li>
<li><strong>Every affected room</strong>, wide and then close, before cleanup
begins.</li>
<li><strong>Dated evidence.</strong> Phone photographs carry timestamps, which is
precisely what establishes that you acted promptly.</li>
<li><strong>Receipts for emergency drying</strong>, because policies generally
expect you to take reasonable steps to prevent further damage, and that spending
is often recoverable.</li>
<li><strong>An independent assessment</strong> where the cause is contested. A
written moisture survey saying where the water came from is a different kind of
evidence from an opinion offered on the phone.</li>
</ul>

<h2>Questions to ask your insurer</h2>
<ul>
<li>Does my policy cover mold remediation, and under what circumstances?</li>
<li>What is the mold limit per occurrence, and is it separate from the dwelling
limit?</li>
<li>Is an endorsement available to raise it, and what does it cost?</li>
<li>Does the policy cover the cost of finding the leak, or only repairing the
damage it caused?</li>
<li>Is there a time limit for reporting water damage after I discover it?</li>
<li>Will making this claim affect my renewal or my premium?</li>
</ul>
<p>Ask those before there is a claim open, not during one, and write down who
answered.</p>

<h2>What we can and cannot do</h2>
<p>We are not an insurance company and we do not handle claims. What we produce
is the evidence a claim turns on: where the water came in, how long it has
plausibly been there, how far it has traveled, and what the building needs. If
you are inside the first day of a water event, the sequence that protects both
the property and the claim is in our guide to
<a href="%(FIRST24)s">the first 24 hours after water damage</a>.</p>
<p>If mold is already showing, read about
<a href="%(MOLDREM)s">how we handle mold remediation</a>, or
<a href="%(CONTACT)s">send us what you are looking at</a>.</p>
""",
    },
]


def guide_links(depth=0):
    """Every link a guide body can use, so the paths stay in one place."""
    return {
        "EPA_DRY": EPA_DRY, "EPA_GUIDE": EPA_GUIDE, "EPA_MILDEW": EPA_MILDEW,
        "CDC_MOLD": CDC_MOLD, "CDC_FIX": CDC_FIX,
        "FEMA_CLEAN": FEMA_CLEAN, "FEMA_MOLD": FEMA_MOLD,
        "PA_INS": PA_INS, "PA_FLOOD": PA_FLOOD, "PA_HEALTH": PA_HEALTH,
        "NAIC_HOME": NAIC_HOME, "TDI_MOLD": TDI_MOLD,
        "CONTACT": rel(depth, "contact-us.html"),
        "PRICING": rel(depth, "pricing.html"),
        "RESOURCES": rel(depth, "resources.html"),
        "FIRST24": rel(depth, "water-damage-first-24-hours.html"),
        "INSURANCE": rel(depth, "does-insurance-cover-mold.html"),
        "COST": rel(depth, "mold-remediation-cost-philadelphia.html"),
        "WATERDAMAGE": rel(depth, "services/water-damage.html"),
        "MOLDREM": rel(depth, "services/mold-remediation.html"),
        "LEAKDETECTION": rel(depth, "services/leak-detection.html"),
    }


def article_schema(g):
    return {
        "@context": "https://schema.org",
        "@type": "Article",
        "@id": "%s/%s#article" % (SITE["url"], g["slug"]),
        "headline": g["h1"],
        "description": g["desc"],
        "inLanguage": "en-US",
        "datePublished": "2026-12-28",
        "dateModified": BUILD_DATE,
        "mainEntityOfPage": "%s/%s" % (SITE["url"], g["slug"]),
        "author": {"@type": "Organization", "name": SITE["name"], "url": SITE["url"]},
        "publisher": {"@id": SITE["url"] + "/#business"},
    }


def howto_schema(g):
    h = g["howto"]
    return {
        "@context": "https://schema.org",
        "@type": "HowTo",
        "name": h["name"],
        "description": g["lede"],
        "totalTime": "PT24H",
        "step": [
            {"@type": "HowToStep", "position": i + 1, "name": n, "text": t,
             "url": "%s/%s#step-%d" % (SITE["url"], g["slug"], i + 1)}
            for i, (n, t) in enumerate(h["steps"])
        ],
    }


def guide_faq_html(g):
    """Plain visible markup. The accordion needs JavaScript to open, and these
    pages have to read with it switched off, which is also what keeps the FAQ
    schema and the visible wording identical."""
    out = ""
    for f in g["faqs"]:
        out += ('<div class="gq">\n<h3>%s</h3>\n<p>%s</p>\n</div>\n'
                % (html.escape(f["q"]), html.escape(f["a"])))
    return out


def guide_steps_html(g):
    if not g.get("howto"):
        return ""
    rows = ""
    for i, (n, t) in enumerate(g["howto"]["steps"]):
        rows += ('<li id="step-%d"><strong>%s.</strong> %s</li>\n'
                 % (i + 1, html.escape(n), html.escape(t)))
    return ('<div class="gsteps">\n<p class="gsteps-h">%s, in order</p>\n<ol>\n%s</ol>\n</div>\n'
            % (html.escape(g["h1"]), rows))


def build_guide(g):
    L = guide_links(0)
    body_html = g["body"] % L

    others = [o for o in GUIDES if o["slug"] != g["slug"] and not o.get("noindex")]
    more = "".join(
        '<a class="gmore-i" href="%s"><b>%s</b><span>%s</span></a>'
        % (rel(0, o["slug"]), html.escape(o["h1"]), html.escape(o["desc"]))
        for o in others)

    body = f"""<section class="panel panel-auto paper">
  <div class="inner" style="max-width:760px">
    <nav class="crumb" aria-label="Breadcrumb">
      <a href="{L['RESOURCES']}">Resources</a> &rsaquo; <span>{html.escape(g['crumb'])}</span>
    </nav>
    <p class="kicker">Guide</p>
    <h1 class="d2" style="margin-bottom:16px">{html.escape(g['h1'])}</h1>
    <p class="t1">{html.escape(g['lede'])}</p>
    <p class="legal-dates">Last updated {GUIDE_UPDATED} &middot; Written by the
      {html.escape(SITE['name'])} team</p>
    <div class="row" style="margin-top:22px">
      <a class="b" href="tel:{SITE['tel_href']}">{icon('phone')} {SITE['tel']}</a>
      <a class="b b-line" href="{L['CONTACT']}">Email An Expert</a>
    </div>
  </div>
</section>

<section class="panel panel-auto">
  <div class="inner legal" style="max-width:760px">
{guide_steps_html(g)}{body_html}
    <h2>Questions people ask</h2>
{guide_faq_html(g)}
  </div>
</section>

<section class="panel panel-auto paper">
  <div class="inner" style="max-width:760px">
    <p class="kicker">Keep reading</p>
    <div class="gmore">{more}</div>
  </div>
</section>
"""

    ld = [LOCAL_BUSINESS,
          article_schema(g),
          faq_schema(g["faqs"]),
          crumb_schema([("Home", ""), ("Resources", "resources.html"),
                        (g["crumb"], g["slug"])])]
    if g.get("howto"):
        ld.insert(2, howto_schema(g))

    if g.get("noindex"):
        NOINDEX.add(g["slug"])

    write(g["slug"], g["title"], g["desc"], body, depth=0, active="resources", jsonld=ld)


def guides_home():
    """The homepage link into Resources. The QA checklist wants every new
    page reachable by clicking from the homepage, and a nav link alone is
    weaker than a link in context."""
    live = [g for g in GUIDES if not g.get("noindex")]
    cards = "".join(
        '<a class="gmore-i" href="%s"><b>%s</b><span>%s</span></a>'
        % (rel(0, g["slug"]), html.escape(g["h1"]), html.escape(g["desc"]))
        for g in live)
    return cards


def build_resources():
    L = guide_links(0)
    live = [g for g in GUIDES if not g.get("noindex")]
    items = "".join(
        '<a class="gmore-i" href="%s"><b>%s</b><span>%s</span></a>'
        % (rel(0, g["slug"]), html.escape(g["h1"]), html.escape(g["desc"]))
        for g in live)

    body = f"""<section class="panel panel-auto paper">
  <div class="inner" style="max-width:760px">
    <p class="kicker">Resources</p>
    <h1 class="d2" style="margin-bottom:16px">Guides to water, damp and mold</h1>
    <p class="t1">Plain answers to the questions we get asked most, written from the
      work rather than from a keyword list. Every factual claim on these pages carries
      a link to the EPA, the CDC, FEMA or a state regulator so you can check it
      yourself.</p>
  </div>
</section>

<section class="panel panel-auto">
  <div class="inner" style="max-width:760px">
    <div class="gmore">{items}</div>
    <p class="legal" style="margin-top:34px">Looking for what something costs? Our
      inspection pricing is published in full on the
      <a href="{L['PRICING']}">pricing page</a>. If you would rather just describe
      what you are seeing, <a href="{L['CONTACT']}">send it over</a> and someone who
      does this work will come back to you.</p>
  </div>
</section>
"""
    write("resources.html", "Guides & Resources | Moisture Master Pros",
          "Plain, sourced guides on water damage, mold and insurance from the "
          "Moisture Master Pros team, serving Greater Philadelphia and Northern Delaware.",
          body, depth=0, active="resources",
          jsonld=[LOCAL_BUSINESS,
                  crumb_schema([("Home", ""), ("Resources", "resources.html")]),
                  {"@context": "https://schema.org", "@type": "CollectionPage",
                   "name": "Guides & Resources",
                   "url": SITE["url"] + "/resources.html",
                   "mainEntity": {
                       "@type": "ItemList",
                       "itemListElement": [
                           {"@type": "ListItem", "position": i + 1, "name": g["h1"],
                            "url": "%s/%s" % (SITE["url"], g["slug"])}
                           for i, g in enumerate(live)]}}])



def main():
    PAGE_META = {
        "index.html": ("Leak Detection & Mold Remediation, Philadelphia | MMP",
                       "We find the water, fix the damage and prove it is dry. Leak detection, mold remediation and water damage repair across Philadelphia and Northern Delaware.", ""),
        "services.html": ("Mold, Leak & Water Damage Services | Moisture Master Pros",
                          "Leak detection, mold remediation, water damage, French drains, sump pumps, foundation repair, air sealing, stucco and exterior repair, explained plainly.", "services"),
        "pricing.html": ("Inspection Pricing | Moisture Master Pros",
                         "What a leak and mold inspection costs in Philadelphia. Partial from $500, full from $750, litigation-level from $1,250, commercial priced on the building.", "pricing"),
        "plans.html": ("Residential & Commercial Service Plans | Moisture Master Pros",
                       "Service, preventive maintenance and emergency readiness plans for homes and commercial buildings. Five tiers, from one inspection a year to unlimited emergency visits.", "plans"),
        "commercial.html": ("Commercial Property Services | Moisture Master Pros",
                            "Service plans, preventive maintenance and emergency readiness for property managers, facilities teams and building owners across Greater Philadelphia Area.", "commercial"),
        "work.html": ("Our Work: Leak & Mold Photo Reports | Moisture Master Pros",
                      "Real leak detection reports, mold containment and rebuild work from Philadelphia properties. See what our findings and repairs actually look like.", "work"),
        "about.html": ("About Moisture Master Pros | Philadelphia Mold Experts",
                       "Founded by Joshua Kent. Certified mold inspectors and remediators, IAQA member, BBB A+ accredited. Over 2,000 properties across Greater Philadelphia.", "about"),
        "case-studies.html": ("Case Studies | Moisture Master Pros",
                              "Real Moisture Master Pros jobs written up in full: the call, what we found, the repair and what it came to. Philadelphia case studies coming soon.", "case-studies"),
        "leave-a-review.html": ("Leave Us a Review | Moisture Master Pros",
                                "Had work done by Moisture Master Pros? Leave us a review on Google, the Better Business Bureau, Facebook or Yelp. Scan the QR code or tap the button.", ""),
        "privacy-policy.html": ("Privacy Policy | Moisture Master Pros",
                                "How Moisture Master Pros collects, uses, shares and protects personal information from our website, forms and advertising.", ""),
        "contact-us.html": ("Contact Moisture Master Pros | Philadelphia & Delaware",
                            "One short form, or call " + SITE['tel'] + ". Tell us what you are seeing and someone who knows the work will come back to you. Philadelphia and Delaware.", "contact"),
    }

    for fn, (title, desc, active) in PAGE_META.items():
        src = os.path.join(SRC, fn)
        if not os.path.exists(src):
            print("  ! missing src/%s, skipped" % fn)
            continue
        ld = [LOCAL_BUSINESS]
        if fn == "index.html":
            ld.append(WEBSITE)
        else:
            ld.append(crumb_schema([("Home", ""), (title.split(" | ")[0], fn)]))
        if fn == "contact-us.html":
            ld.append(faq_schema(SITE_CONTENT["faq"]))
        if fn == "pricing.html":
            ld.append(price_schema())
        write(fn, title, desc, body_of(fn), depth=0, active=active, jsonld=ld)

    for s in SERVICES:
        build_service(s)

    # Informational guides and the Resources index that lists them.
    build_resources()
    for g in GUIDES:
        build_guide(g)

    # Each case gets its own page. "others" is the three that follow it
    # alphabetically, wrapping round, so every case points at three more and
    # none of them is a dead end.
    all_cases = CASES["cases"]
    for i, c in enumerate(all_cases):
        others = [all_cases[(i + k) % len(all_cases)] for k in (1, 2, 3)]
        build_case(c, others)

    # sitemap + robots, so the SEO work has something to crawl
    urls = "".join(
        '  <url><loc>%s/%s</loc><lastmod>%s</lastmod></url>\n'
        % (SITE["url"], "" if p == "index.html" else p, BUILD_DATE)
        for p in sorted(PAGES) if p not in NOINDEX)
    with open(os.path.join(OUT, "sitemap.xml"), "w") as f:
        f.write('<?xml version="1.0" encoding="UTF-8"?>\n'
                '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n%s</urlset>\n' % urls)
    with open(os.path.join(OUT, "robots.txt"), "w") as f:
        f.write(ROBOTS % SITE["url"])
    with open(os.path.join(OUT, "llms.txt"), "w") as f:
        f.write(llms_txt())

    print("built %d pages" % len(PAGES))
    for p in sorted(PAGES):
        print("  ", p)
    check_spelling()


if __name__ == "__main__":
    main()
