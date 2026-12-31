/* ============================================================
   Moisture Master Pros — site behavior
   One file, no dependencies. Every block guards its own markup,
   so any page can carry any subset of these features.
   ============================================================ */
(function () {
  'use strict';

  var $  = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var clamp = function (v, a, b) { return Math.min(b, Math.max(a, v)); };
  var lerp  = function (a, b, t) { return a + (b - a) * t; };
  var reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* The booking funnel lives on contact-us.html. Service pages sit a folder
     down, so the prefix has to be worked out rather than written into each
     call. Any gate on the page already carries the right relative path, so
     use that when there is one and fall back to reading the location. */
  /* Leads go to /api/lead, which hands them to whatever the Vercel
     project has configured. It resolves to a reason rather than throwing,
     because the caller's job is to tell the visitor the truth either way:
     never "message sent" when nothing was sent. */
  var PAGE_OPENED = Date.now();

  /* =========================================================
     ATTRIBUTION AND MEASUREMENT
     Josh's directive of 16 December 2026, relayed by Quennie: he is
     spending money on ChatGPT ads and cannot tell which inquiries came
     from them.

     Two halves. The first remembers what brought somebody here, because
     the click carries the campaign in the address bar and the address
     bar is gone by the time they reach a form two pages later. The
     second reports the conversion to the pixel, once, and only on a send
     the server actually accepted.

     Nothing here fires on a page view of a form, a button press or a
     refused submission, which is the distinction Josh drew and the one
     that quietly inflates every conversion report that gets it wrong.
     ========================================================= */
  var ATTR_KEY = 'mmp:attr';

  /* oppref is OpenAI's click reference. gclid, msclkid and fbclid are
     the same idea at Google, Microsoft and Meta, kept here so the next
     platform needs no code. */
  var ATTR_Q = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content',
                'utm_term', 'utm_id', 'oppref', 'gclid', 'msclkid', 'fbclid'];

  /* Ninety days, the window every ad platform settles on. A click from
     last spring should not be credited with a job booked this winter. */
  var ATTR_TTL = 90 * 24 * 60 * 60 * 1000;

  function attrRead() {
    try {
      var a = JSON.parse(localStorage.getItem(ATTR_KEY) || 'null');
      if (!a) return null;
      if (a.first && Date.now() - Date.parse(a.first) > ATTR_TTL) {
        localStorage.removeItem(ATTR_KEY);
        return null;
      }
      return a;
    } catch (e) { return null; }
  }

  function attrSave(a) {
    try { localStorage.setItem(ATTR_KEY, JSON.stringify(a)); } catch (e) {}
  }

  function hostOf(u) {
    try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return ''; }
  }

  /* Runs on every page. A click carrying campaign parameters starts a new
     record, because that click is a new answer to "what brought them" and
     its landing page is the one Josh asked to see. Pages they walk to
     afterwards carry nothing and must not overwrite it. A visit that
     arrives with no campaign at all is still recorded, so that every lead
     can say where it came in, including the ones that came in from
     nowhere we paid for. That is half of the comparison Josh wants. */
  function attrCapture() {
    var q = new URLSearchParams(location.search);
    var found = {}, any = false;
    ATTR_Q.forEach(function (k) {
      var v = q.get(k);
      if (v) { found[k] = String(v).slice(0, 200); any = true; }
    });

    var have = attrRead();
    /* Nothing new, and we already know how they got here. */
    if (!any && have) return have;

    found.landing = location.origin + location.pathname + location.search;
    found.referrer = document.referrer || '';
    found.first = new Date().toISOString();
    attrSave(found);
    return found;
  }

  /* The lead payload's share of the above, named the way Josh listed them
     rather than the way a query string spells them. */
  function attrFields() {
    var a = attrRead();
    if (!a) return {};
    var from = hostOf(a.referrer);
    var paid = /cpc|ppc|paid/i.test(a.utm_medium || '');
    var out = {};

    out.leadsource = a.utm_source || from || 'Direct';
    out.platform =
      (a.utm_source === 'chatgpt' || a.oppref) ? 'ChatGPT Ads' :
      a.gclid    ? 'Google Ads' :
      a.msclkid  ? 'Microsoft Ads' :
      a.fbclid   ? 'Meta Ads' :
      paid       ? (a.utm_source || 'Paid') :
      from       ? 'Referral' : 'Direct';

    if (a.utm_campaign) out.campaign = a.utm_campaign;
    if (a.utm_content)  out.ad = a.utm_content;
    if (a.utm_term)     out.adgroup = a.utm_term;
    if (a.utm_id)       out.campaignid = a.utm_id;
    if (a.oppref)       out.clickref = a.oppref;
    if (a.landing)      out.landing = a.landing;
    if (a.first)        out.firstseen = a.first;
    if (a.referrer && !a.utm_source) out.referrer = a.referrer;
    return out;
  }

  /* One call for both platforms, each in the shape it expects. The pixel
     wants lead_created with a customer_action payload; GA4's own name for
     the same thing is generate_lead. Neither is loaded on a page where it
     was not configured, and a missing one is silence rather than an error. */
  function measure(name, props, opts) {
    try { if (window.oaiq) window.oaiq('measure', name, props || {}, opts || {}); }
    catch (e) {}
  }

  function ga(name, params) {
    try { if (window.gtag) window.gtag('event', name, params || {}); } catch (e) {}
  }

  function eventId() {
    return 'mmp-' + Date.now().toString(36) + '-' +
           Math.random().toString(36).slice(2, 10);
  }

  /* A lead is reported once per page, after the server has accepted it.
     Two taps on a slow Send button are one inquiry, not two. */
  var leadReported = false;

  function reportLead(data) {
    if (leadReported) return;
    leadReported = true;
    var id = eventId();
    measure('lead_created', { type: 'customer_action' }, { event_id: id });
    ga('generate_lead', {
      event_id: id,
      lead_source: data.leadsource || '',
      campaign: data.campaign || '',
      ad: data.ad || '',
      service: data.service || '',
      zip: data.zip || ''
    });
  }

  attrCapture();
  /* The pixel reports page views on an explicit call rather than on load. */
  measure('page_viewed', { type: 'contents' });

  /* Telephone clicks, the half of item 5 of Josh's directive of
     16 December 2026 that the website can answer by itself.

     A click on the number is not a call. It is somebody opening their
     dialler, and on a desktop with no dialler it is nothing at all. Whether
     the call connected, was missed, or lasted nine seconds is known only to
     the phone network, which is what a call tracking service is for.

     So this is its own event and deliberately NOT a conversion, and it is
     deliberately not sent to the advert pixel: Josh asked that clicking a
     button must never count as a lead, and the cleanest way to honour that
     is for the advert platform never to hear about it. It goes to GA4,
     where it can sit beside the real conversions without being one, and it
     carries the campaign so a call-intent can still be credited. */
  var lastTel = 0;
  document.addEventListener('click', function (e) {
    var t = e.target;
    var a = t && t.closest ? t.closest('a[href^="tel:"]') : null;
    if (!a) return;

    /* A double tap on one button is one intention. */
    var now = Date.now();
    if (now - lastTel < 2000) return;
    lastTel = now;

    var credit = attrFields();
    ga('phone_click', {
      number: a.getAttribute('href').replace(/^tel:/i, ''),
      /* nav-tel, fab, c1 and so on, so we can see which one they reach for. */
      placement: a.className || 'link',
      page: location.pathname,
      lead_source: credit.leadsource || '',
      platform: credit.platform || '',
      campaign: credit.campaign || '',
      ad: credit.ad || ''
    });
  }, true);

  function sendLead(data) {
    /* The endpoint is a meta tag rather than a constant so it can be
       changed without a rebuild, and so the site stays a pile of static
       files with no server to go wrong. Any service that accepts a JSON
       or form POST works: Formspree, Getform, Web3Forms, a Zapier catch
       hook, or a CRM's own intake URL. */
    var tag = document.querySelector('meta[name="lead-endpoint"]');
    var url = tag && tag.getAttribute('content');
    if (!url) {
      return Promise.resolve({ ok: false, reason: 'none' });
    }
    var ccTag = document.querySelector('meta[name="lead-cc"]');
    var cc = ccTag && ccTag.getAttribute('content');
    /* Every form on the site goes through here, so the campaign that
       brought them rides along without each form knowing about it. */
    var credit = attrFields();
    Object.keys(credit).forEach(function (k) {
      if (!data[k]) data[k] = credit[k];
    });

    var payload = {};
    Object.keys(data).forEach(function (k) { payload[k] = data[k]; });
    if (cc) payload._cc = cc;
    /* How long this visitor had the page open before sending. A person
       reads, types and thinks; a script posts straight at the endpoint and
       sends nothing at all. The server only scores this, it never refuses
       on it alone, so a fast typist on a one line box is safe. */
    payload._elapsed = Date.now() - PAGE_OPENED;
    payload._subject = 'Website lead: ' + (data.name || data.email || data.phone || 'no name') +
      (data.zip ? ' (' + data.zip + ')' : '');
    payload._template = 'table';

    return fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(payload)
    }).then(function (r) {
      /* Form services routinely answer 200 while refusing to send, and put
         the real answer in the body. So read the body, and treat anything
         that does not clearly say it worked as a failure. */
      return r.json().catch(function () { return null; }).then(function (b) {
        if (b && String(b.success) === 'false') {
          return { ok: false, error: b.message || 'The form service rejected it.' };
        }
        if (r.ok) reportLead(data);
        return { ok: r.ok, error: r.ok ? '' : 'The form service answered ' + r.status + '.' };
      });
    }).catch(function () {
      return { ok: false, error: 'No connection.' };
    });
  }

  /* Used by the funnel's final pane when the send did not land. */
  var LINK = 'color:var(--blue);font-weight:600';

  /* Two different failures, and the visitor should not be told the same
     thing for both. A send that broke is an apology. No endpoint at all is
     simply a different way to get hold of us, so it says that instead. */
  function failBody(reason) {
    if (reason === 'none') {
      return 'The quickest way to reach us is straight on the phone. Call ' +
        '<a href="tel:' + tel(1) + '" style="' + LINK + '">' + tel() + '</a> ' +
        'or email <a href="mailto:info@moisturemasterpros.com" style="' + LINK + '">' +
        'info@moisturemasterpros.com</a> and we will get back to you promptly during business hours.';
    }
    return 'Nothing reached the team, so please do not wait on us. Call ' +
      '<a href="tel:' + tel(1) + '" style="' + LINK + '">' + tel() + '</a> ' +
      'or email <a href="mailto:info@moisturemasterpros.com" style="' + LINK + '">' +
      'info@moisturemasterpros.com</a> and we will get back to you promptly during business hours.';
  }

  function failCopy(root, reason) {
    var h = root.querySelector('[data-done-head]') || root.querySelector('h2');
    var p = root.querySelector('[data-done-body]');
    if (h) h.textContent = reason === 'none' ? 'Give us a call instead.' : 'That did not go through.';
    if (p) p.innerHTML = failBody(reason);
    var pill = root.querySelector('.pill');
    if (pill) {
      pill.textContent = reason === 'none' ? 'Call us' : 'Not sent';
      pill.style.background = '#FDECEC'; pill.style.color = '#A32020';
    }
  }

  function busy(form, on) {
    var b = form.querySelector('[type=submit]');
    if (!b) return;
    if (on) { b.dataset.was = b.textContent; b.textContent = 'Sending\u2026'; b.disabled = true; }
    else { if (b.dataset.was) b.textContent = b.dataset.was; b.disabled = false; }
  }

  /* One number, read from the head, so changing it in build.py changes it
     everywhere including the strings this file builds at runtime. */
  function tel(href) {
    var m = document.querySelector('meta[name="tel' + (href ? '-href' : '') + '"]');
    return (m && m.getAttribute('content')) || (href ? '+14844280673' : '484-428-0673');
  }

  function bookUrl(q) {
    var hint = document.querySelector('[data-ask-next]');
    var base = hint && hint.getAttribute('data-ask-next')
      ? hint.getAttribute('data-ask-next')
      : (/\/services\//.test(location.pathname) ? '../contact-us.html' : 'contact-us.html');
    return base + (q || '');
  }

  /* =========================================================
     SERVICE AREA
     Prefix ranges, not a ZIP list — the real coverage map goes
     in here once MMP confirms it. Everything downstream (hero
     gate, booking funnel, contact form) reads this one source.
     ========================================================= */
  /* Exactly the 128 ZIP codes MMP confirmed, not prefix ranges. A ZIP is
     either on this list or it is not covered; there is no guessing at the
     edges of a county. Add or remove codes here and every gate on the site
     follows, because they all read this one table.

     Widened on 16 November 2026 at Josh's request, from 49 to 126, after
     inspection bookings fell by about two a day. His list did not include
     the northern Delaware codes, so those are kept rather than dropped:
     the site says Northern Delaware in the footer, the hero and the
     schema, and removing them is a copy change nobody asked for.

     19134 added on 31 December 2026 at Quennie's request. It is a
     Philadelphia code, Kensington and Port Richmond, and it was simply
     missing from Josh's November list. Note that the list already held 127
     rather than the 126 that paragraph records, so the count above is the
     one to trust. */
  var AREA = [
    { name: 'Philadelphia', zips:
      '19102 19103 19104 19106 19107 19114 19118 19119 19122 19123 19125 ' +
      '19127 19128 19129 19130 19131 19134 19137 19144 19145 19146 19147 ' +
      '19148 19151 19154 ' },
    { name: 'the Philadelphia suburbs', zips:
      '18041 18054 18070 18073 18074 18076 18901 18902 18914 18915 18925 ' +
      '19007 ' +
      '18929 18936 18964 18969 18974 18976 19001 19002 19003 19004 19006 ' +
      '19008 19010 19012 19014 19015 19025 19026 19027 19031 19033 19034 ' +
      '19035 19036 19038 19040 19041 19043 19044 19046 19060 19061 19063 ' +
      '19064 19066 19070 19072 19073 19074 19075 19078 19081 19083 19085 ' +
      '19086 19087 19090 19095 19096 19301 19312 19317 19333 19342 19348 ' +
      '19355 19373 19380 19382 19401 19403 19405 19406 19422 19426 19428 ' +
      '19435 19436 19438 19440 19444 19446 19453 19454 19460 19462 19464 ' +
      '19468 19473 19477 19492 19504 19512 19525 ' },
    { name: 'northern Delaware', zips:
      '19701 19702 19707 19801 19803 19806 19807 ' },
  ];

  /* Florida is sold but not yet staffed. It gets its own answer rather than
     being lumped in with "we do not cover you". */
  function isSoon(z) { var n = parseInt(z.slice(0, 3), 10); return n >= 320 && n <= 349; }

  function lookupZip(z) {
    if (!/^\d{5}$/.test(z)) return { state: 'bad' };
    for (var i = 0; i < AREA.length; i++) {
      if (AREA[i].zips.indexOf(z + ' ') > -1) return { state: 'in', name: AREA[i].name };
    }
    if (isSoon(z)) return { state: 'soon', name: 'Florida' };
    return { state: 'out' };
  }

  function saveZip(z, res) {
    try {
      sessionStorage.setItem('mmp-zip', z);
      sessionStorage.setItem('mmp-zip-state', res.state);
      if (res.name) sessionStorage.setItem('mmp-zip-name', res.name);
    } catch (e) {}
  }
  function readZip() {
    try {
      return {
        zip: sessionStorage.getItem('mmp-zip') || '',
        state: sessionStorage.getItem('mmp-zip-state') || '',
        name: sessionStorage.getItem('mmp-zip-name') || ''
      };
    } catch (e) { return { zip: '', state: '', name: '' }; }
  }

  var ICON_OK  = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>';
  var ICON_SOON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7.4V12l3 1.8"/></svg>';
  var ICON_NO  = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 8v5M12 16.2v.2"/></svg>';

  /* ---------------------------------------------------------------
     THE ONE LINE THAT STARTS A LEAD
     The ZIP gate used to stand here and ask a question nobody came to
     answer. This asks the only thing we actually need to hear first,
     then hands it to the real form with that line already filled in,
     so nothing anyone types has to be typed twice.
     --------------------------------------------------------------- */
  $$('[data-ask]').forEach(function (box) {
    var form = $('form', box);
    var input = $('input', box);
    if (!form || !input) return;
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var next = box.getAttribute('data-ask-next') || 'contact-us.html';
      var said = input.value.trim().slice(0, 160);
      location.href = next + (said ? '?say=' + encodeURIComponent(said) : '');
    });
  });

  /* =========================================================
     NAV
     ========================================================= */
  var nav = $('.nav');
  if (nav) {
    var burger = $('.burger', nav);
    var links = $('.links', nav);
    if (burger && links) {
      burger.addEventListener('click', function () {
        var open = burger.getAttribute('aria-expanded') === 'true';
        burger.setAttribute('aria-expanded', String(!open));
        links.classList.toggle('open', !open);
      });
      links.addEventListener('click', function (e) {
        if (e.target.closest('a')) {
          burger.setAttribute('aria-expanded', 'false');
          links.classList.remove('open');
        }
      });
    }

    // Services dropdown: hover on a pointer device, click everywhere.
    $$('.drop', nav).forEach(function (drop) {
      var btn = $('a[aria-haspopup], button', drop);
      if (!btn) return;
      var fine = matchMedia('(hover:hover) and (min-width:1001px)').matches;
      btn.addEventListener('click', function (e) {
        e.stopPropagation();
        // With a pointer the menu is already open on hover, so the click
        // should do what the link says and go to the services page. Without
        // one there is no hover, so the first tap has to open the menu.
        if (fine) return;
        e.preventDefault();
        drop.setAttribute('data-open', drop.getAttribute('data-open') === 'true' ? 'false' : 'true');
      });
      if (fine) {
        // A short grace period on the way out, so clipping a corner of the
        // menu on the way to an item does not slam it shut.
        var shut = null;
        drop.addEventListener('mouseenter', function () {
          clearTimeout(shut);
          drop.setAttribute('data-open', 'true');
        });
        drop.addEventListener('mouseleave', function () {
          clearTimeout(shut);
          shut = setTimeout(function () { drop.setAttribute('data-open', 'false'); }, 180);
        });
      }
      document.addEventListener('click', function (e) {
        if (!drop.contains(e.target)) drop.setAttribute('data-open', 'false');
      });
    });

    addEventListener('scroll', function () {
      nav.classList.toggle('scrolled', scrollY > 10);
    }, { passive: true });

    /* The nav sits on whatever section is under it. Sections opt in with
       data-nav="navy" and the bar inverts as they pass beneath. */
    var zones = $$('[data-nav]');
    if (zones.length) {
      var paint = function () {
        var y = nav.offsetHeight * 0.5;
        var on = 'white';
        for (var i = 0; i < zones.length; i++) {
          var r = zones[i].getBoundingClientRect();
          if (r.top <= y && r.bottom > y) { on = zones[i].getAttribute('data-nav'); }
        }
        nav.setAttribute('data-on', on);
      };
      addEventListener('scroll', paint, { passive: true });
      addEventListener('resize', paint);
      paint();
    }
  }

  /* =========================================================
     REVEAL
     ========================================================= */
  var rise = $$('[data-r]');
  if (rise.length) {
    if (reduced || !('IntersectionObserver' in window)) {
      rise.forEach(function (el) { el.classList.add('in'); });
    } else {
      var io = new IntersectionObserver(function (es) {
        es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
      }, { rootMargin: '0px 0px -12% 0px', threshold: 0.08 });
      rise.forEach(function (el) { io.observe(el); });
    }
  }

  /* =========================================================
     THE MOLD TEST
     Round one: scrub the growth off, which is satisfying and
     completely pointless. Round two: find the water that grew
     it. The game is the argument the company actually makes.
     ========================================================= */
  var gameRoot = $('[data-game]');
  if (gameRoot) initGame(gameRoot);

  function initGame(root) {
    var stage = $('.game-stage', root);
    var cv = $('canvas', stage);
    if (!cv) return;
    var ctx = cv.getContext('2d', { willReadFrequently: true });
    var brush = $('.game-brush', stage);
    var cut = $('.game-cut', stage);
    var say = $('.game-say', stage);
    var bar = $('[data-bar]', root);
    var pctEl = $('[data-pct]', root);
    var roundEl = $('[data-round]', root);
    var hint = $('[data-hint]', root);

    var W = 0, H = 0, dpr = 1, ink0 = 0, round = 1, finished = false, touched = false;

    /* Deterministic, so a resize repaints the same growth rather than
       dealing you a fresh wall halfway through cleaning it. */
    var seed = 20260915;
    function rnd() { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; }

    /* A colony is three things, and the old version only drew the first:
       soft mass, a ragged perimeter of lobes, and the filaments that
       actually make it read as growth rather than as a stain. */
    var COL = [];
    for (var i = 0; i < 6; i++) {
      var blobs = [], n = 20 + Math.floor(rnd() * 14);
      for (var j = 0; j < n; j++) {
        var a = rnd() * 6.283, d = Math.pow(rnd(), 0.65);
        blobs.push({ x: Math.cos(a) * d, y: Math.sin(a) * d * 0.78, r: 0.22 + rnd() * 0.8, o: 0.3 + rnd() * 0.55 });
      }
      /* Fuzz, not spokes. These start out at the rim of the mass and run a
         short way past it, so the colony gets a ragged edge. Long threads
         from the center read as a spider, which is what the first pass did. */
      var fil = [], fn = 60 + Math.floor(rnd() * 40);
      for (var f = 0; f < fn; f++) {
        var fa = rnd() * 6.283;
        var from = 0.45 + rnd() * 0.55;          // start somewhere in the mass
        fil.push({
          a: fa,
          from: from,
          len: 0.12 + rnd() * 0.34,
          bend: (rnd() - 0.5) * 0.5,
          w: 0.35 + rnd() * 0.5,
          o: 0.12 + rnd() * 0.3
        });
      }
      COL.push({
        cx: 0.14 + rnd() * 0.72, cy: 0.18 + rnd() * 0.58,
        R: 0.05 + rnd() * 0.075, blobs: blobs, fil: fil,
        damp: 0.5 + rnd() * 0.9
      });
    }
    var SPECK = [];
    for (var k = 0; k < 260; k++) {
      SPECK.push({ x: 0.06 + rnd() * 0.88, y: 0.08 + rnd() * 0.84,
                   r: rnd(), o: rnd(), rust: rnd() < 0.12 });
    }

    // A small offscreen copy is all the coverage maths needs, and reading
    // 80x50 pixels is cheap enough to do while the pointer is moving.
    /* 160x100, not 80x50: at the coarser grid the soft growth averaged below
       the visibility threshold, so the baseline came out at ~100 cells and the
       meter barely moved. Still only 16k pixels to read. */
    var MW = 160, MH = 100;
    var mini = document.createElement('canvas');
    mini.width = MW; mini.height = MH;
    var mctx = mini.getContext('2d', { willReadFrequently: true });

    function paintMold(alpha) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalCompositeOperation = 'source-over';
      ctx.clearRect(0, 0, W, H);
      ctx.globalAlpha = alpha == null ? 1 : alpha;
      var S = Math.min(W, H);

      // The damp the growth is living on. Drawn first and wide, so the
      // colonies sit in a stain rather than floating on clean plaster.
      COL.forEach(function (c) {
        var x = c.cx * W, y = c.cy * H, R = c.R * S * 3.4 * c.damp;
        var dg = ctx.createRadialGradient(x, y, 0, x, y, R);
        dg.addColorStop(0, 'rgba(104,96,70,.34)');
        dg.addColorStop(0.55, 'rgba(120,112,84,.16)');
        dg.addColorStop(1, 'rgba(132,124,96,0)');
        ctx.fillStyle = dg;
        ctx.beginPath(); ctx.ellipse(x, y, R, R * 0.82, 0, 0, 6.283); ctx.fill();
      });

      COL.forEach(function (c) {
        var R = c.R * S;

        // edge fuzz, drawn under the mass so the roots vanish into it
        ctx.lineCap = 'round';
        c.fil.forEach(function (fl) {
          var x0 = c.cx * W + Math.cos(fl.a) * fl.from * R * 1.9;
          var y0 = c.cy * H + Math.sin(fl.a) * fl.from * R * 1.5;
          var x1 = c.cx * W + Math.cos(fl.a + fl.bend) * (fl.from + fl.len) * R * 1.9;
          var y1 = c.cy * H + Math.sin(fl.a + fl.bend) * (fl.from + fl.len) * R * 1.5;
          ctx.strokeStyle = 'rgba(40,46,28,' + fl.o + ')';
          ctx.lineWidth = fl.w;
          ctx.beginPath();
          ctx.moveTo(x0, y0);
          ctx.quadraticCurveTo((x0 + x1) / 2 + fl.bend * 6, (y0 + y1) / 2, x1, y1);
          ctx.stroke();
        });

        c.blobs.forEach(function (b) {
          var x = c.cx * W + b.x * R * 1.9;
          var y = c.cy * H + b.y * R * 1.9;
          var r = Math.max(2, b.r * R * 0.6);
          var g = ctx.createRadialGradient(x, y, 0, x, y, r);
          g.addColorStop(0, 'rgba(22,28,18,' + (b.o * 0.96) + ')');
          g.addColorStop(0.36, 'rgba(58,66,40,' + (b.o * 0.66) + ')');
          g.addColorStop(0.8, 'rgba(96,98,64,' + (b.o * 0.2) + ')');
          g.addColorStop(1, 'rgba(120,118,82,0)');
          ctx.fillStyle = g;
          ctx.beginPath(); ctx.arc(x, y, r, 0, 6.283); ctx.fill();

          // A harder core on the denser blobs, so the colony has edges
          // instead of reading as one soft smudge.
          if (b.o > 0.55) {
            ctx.fillStyle = 'rgba(16,23,13,' + (b.o * 0.5) + ')';
            ctx.beginPath(); ctx.arc(x, y, r * 0.3, 0, 6.283); ctx.fill();
          }
        });
      });

      SPECK.forEach(function (p) {
        ctx.fillStyle = p.rust
          ? 'rgba(96,58,30,' + (0.2 + p.o * 0.4) + ')'
          : 'rgba(30,34,20,' + (0.14 + p.o * 0.38) + ')';
        ctx.beginPath();
        ctx.arc(p.x * W, p.y * H, 0.6 + p.r * 1.8, 0, 6.283);
        ctx.fill();
      });
      ctx.globalAlpha = 1;
    }

    function ink() {
      mctx.clearRect(0, 0, MW, MH);
      mctx.drawImage(cv, 0, 0, MW, MH);
      var d = mctx.getImageData(0, 0, MW, MH).data, n = 0;
      for (var i = 3; i < d.length; i += 4) if (d[i] > 40) n++;
      return n;
    }

    function size() {
      var r = stage.getBoundingClientRect();
      // Bail until the stage has a real box. Measuring the baseline against a
      // half-laid-out canvas was giving an ink0 five times too small, which
      // pinned the meter near zero however much the player scrubbed.
      if (r.width < 80 || r.height < 60) return;
      // Once scrubbing starts, a resize must not repaint the wall underneath
      // the player or re-baseline their progress.
      if (touched) return;

      W = r.width; H = r.height;
      dpr = Math.min(devicePixelRatio || 1, 2);
      cv.width = W * dpr; cv.height = H * dpr;
      cv.style.width = W + 'px'; cv.style.height = H + 'px';
      if (round === 1 && !finished) { paintMold(); ink0 = ink(); report(0); }
      if (brush) brush.style.setProperty('--r', Math.max(52, Math.min(W, H) * 0.17) + 'px');
    }

    function report(p) {
      if (bar) bar.style.width = (p * 100) + '%';
      if (pctEl) pctEl.textContent = Math.round(p * 100) + '%';
    }

    /* ---------- round one: scrubbing ---------- */
    var down = false, lastX = null, lastY = null, checkAt = 0;

    function at(e) {
      var r = stage.getBoundingClientRect();
      return [e.clientX - r.left, e.clientY - r.top];
    }
    function wipe(x, y) {
      var rad = Math.max(26, Math.min(W, H) * 0.085);
      ctx.globalCompositeOperation = 'destination-out';
      var g = ctx.createRadialGradient(x, y, rad * 0.2, x, y, rad);
      g.addColorStop(0, 'rgba(0,0,0,1)');
      g.addColorStop(0.86, 'rgba(0,0,0,1)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(x, y, rad, 0, 6.283); ctx.fill();
    }
    function stroke(x, y) {
      touched = true;
      // Interpolate, or a fast drag leaves untouched gaps between samples.
      if (lastX != null) {
        var dx = x - lastX, dy = y - lastY;
        var steps = Math.ceil(Math.sqrt(dx * dx + dy * dy) / 12);
        for (var i = 1; i < steps; i++) wipe(lastX + dx * i / steps, lastY + dy * i / steps);
      }
      wipe(x, y);
      lastX = x; lastY = y;

      var now = performance.now();
      if (now - checkAt > 110) {
        checkAt = now;
        var p = ink0 ? clamp(1 - ink() / ink0, 0, 1) : 0;
        report(p);
        if (p >= 0.74 && !finished) { finished = true; endRoundOne(); }
      }
    }

    stage.addEventListener('pointerdown', function (e) {
      if (round !== 1 || finished) return;
      down = true; lastX = lastY = null;
      try { stage.setPointerCapture(e.pointerId); } catch (err) {}
      var c = at(e); stroke(c[0], c[1]);
    });
    stage.addEventListener('pointermove', function (e) {
      var c = at(e);
      if (brush) { brush.style.left = c[0] + 'px'; brush.style.top = c[1] + 'px'; }
      stage.classList.toggle('live', round === 1 && !finished);
      if (!down || round !== 1 || finished) return;
      e.preventDefault();
      stroke(c[0], c[1]);
    });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (ev) {
      stage.addEventListener(ev, function () {
        if (down && round === 1 && !finished && ink0) {
          var p = clamp(1 - ink() / ink0, 0, 1);
          report(p);
          if (p >= 0.74) { finished = true; endRoundOne(); }
        }
        down = false; lastX = lastY = null;
      });
    });
    stage.addEventListener('pointerleave', function () { stage.classList.remove('live'); });

    function endRoundOne() {
      stage.classList.remove('live');
      report(1);
      if (roundEl) roundEl.textContent = 'Step 1 complete';

      // It grows back. That is the whole point of the exercise.
      var t0 = performance.now();
      (function grow(now) {
        var p = clamp((now - t0) / 1400, 0, 1);
        paintMold(p * 0.95);
        if (p < 1) requestAnimationFrame(grow);
        else {
          tell('It came back.',
            'Nothing you did touched the water feeding it. That is why people pay for remediation twice.',
            'Find the source', startRoundTwo);
        }
      })(t0);
    }

    /* ---------- round two: hunt the source with a moisture meter ----------
       A hidden point, a reading that climbs as the pointer closes on it, and
       a click to log the finding. The player has to search rather than pick
       one of four, which is what leak detection actually is. */
    var area = $('[data-probe-area]', root);
    var probe = $('[data-probe]', root);
    var heat = $('[data-heat]', root);
    var readEl = $('[data-read]', root);
    var cueEl = $('[data-cue]', root);

    // In the cutaway's own coordinates: the parapet, top left.
    var SRC = { x: 0.163, y: 0.085 };
    var HIT = 76;              // reading needed to log a find
    var lastRead = 0, tries = 0, solved = false;

    function readingAt(u, v) {
      var ar = area ? area.clientWidth / Math.max(1, area.clientHeight) : 1.6;
      var dx = (u - SRC.x) * ar, dy = v - SRC.y;
      var d = Math.sqrt(dx * dx + dy * dy);
      var r = 100 * Math.exp(-(d / 0.46) * (d / 0.46) * 1.45);
      return clamp(Math.round(r + 4), 4, 99);
    }

    function moveProbe(e) {
      if (round !== 2 || solved || !area) return;
      var r = area.getBoundingClientRect();
      var u = (e.clientX - r.left) / r.width;
      var v = (e.clientY - r.top) / r.height;
      if (u < 0 || u > 1 || v < 0 || v > 1) { area.classList.remove('live'); return; }
      area.classList.add('live');

      var val = readingAt(u, v);
      probe.style.left = u * 100 + '%';
      probe.style.top = v * 100 + '%';
      probe.style.setProperty('--w', (val / 100).toFixed(2));
      probe.setAttribute('data-hot', val >= HIT ? '1' : '0');
      if (readEl) readEl.textContent = val;

      heat.style.left = SRC.x * 100 + '%';
      heat.style.top = SRC.y * 100 + '%';
      heat.style.setProperty('--o', (Math.max(0, val - 12) / 110).toFixed(2));

      if (cueEl) {
        cueEl.textContent = val >= HIT ? 'Click to log it'
          : val > lastRead + 1 ? 'Warmer'
          : val < lastRead - 1 ? 'Colder'
          : 'Sweep the wall';
      }
      lastRead = val;
    }

    function logFinding(e) {
      if (round !== 2 || solved || !area) return;
      var r = area.getBoundingClientRect();
      var val = readingAt((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);
      if (val >= HIT) {
        solved = true;
        cut.classList.add('won');
        if (cueEl) cueEl.textContent = 'Source located';
        if (bar) bar.style.width = '100%';
        setTimeout(function () {
          tell('Found it.',
            (tries === 0 ? 'First sweep. ' : '') +
            'A failed parapet, tracking down the party wall and surfacing a floor below. Close that and the ceiling stays clean.',
            'Book a real assessment', null, bookUrl('?path=inspection'));
        }, 950);
      } else {
        tries++;
        if (hint) {
          hint.innerHTML = '<b>' + val + '% there.</b> ' + (val < 30
            ? 'Barely damp. The water is nowhere near here.'
            : 'Getting closer, but this is run-off, not the entry point.');
        }
      }
    }

    function startRoundTwo() {
      round = 2;
      solved = false; tries = 0; lastRead = 0;
      say.classList.remove('on');
      cut.classList.add('on');
      stage.classList.remove('live');
      if (roundEl) roundEl.textContent = 'Step 2 \u00B7 find the source';
      if (bar) bar.style.width = '0%';
      if (pctEl) pctEl.textContent = '';
      if (hint) hint.innerHTML = hint.getAttribute('data-two') || hint.innerHTML;
    }

    if (area) {
      area.addEventListener('pointermove', moveProbe);
      area.addEventListener('pointerdown', moveProbe);
      area.addEventListener('pointerup', logFinding);
      area.addEventListener('pointerleave', function () { area.classList.remove('live'); });
    }

    /* ---------- the message card ---------- */
    function tell(title, body, cta, fn, href) {
      say.innerHTML = '';
      var box = document.createElement('div');
      var h = document.createElement('h3'); h.textContent = title;
      var p = document.createElement('p'); p.textContent = body;
      var row = document.createElement('div'); row.className = 'row';
      box.appendChild(h); box.appendChild(p); box.appendChild(row);

      if (href) {
        var a = document.createElement('a');
        a.className = 'b'; a.href = href; a.textContent = cta;
        row.appendChild(a);
        var again = document.createElement('button');
        again.type = 'button'; again.className = 'b b-ghost'; again.textContent = 'Play again';
        again.addEventListener('click', reset);
        row.appendChild(again);
      } else {
        var b = document.createElement('button');
        b.type = 'button'; b.className = 'b'; b.textContent = cta;
        b.addEventListener('click', fn);
        row.appendChild(b);
      }
      say.appendChild(box);
      say.classList.add('on');
    }

    function reset() {
      round = 1; finished = false; tries = 0; solved = false; lastRead = 0;
      touched = false;
      say.classList.remove('on');
      cut.classList.remove('on', 'won');
      if (area) area.classList.remove('live');
      if (roundEl) roundEl.textContent = 'Step 1 · clean the wall';
      if (hint) hint.innerHTML = hint.getAttribute('data-one') || '';
      paintMold(); ink0 = ink(); report(0);
    }

    // Stash the two hint texts so reset and round two can swap between them.
    if (hint && !hint.getAttribute('data-one')) hint.setAttribute('data-one', hint.innerHTML);

    size();
    requestAnimationFrame(size);
    addEventListener('load', size);
    var gt;
    addEventListener('resize', function () { clearTimeout(gt); gt = setTimeout(size, 200); });
    if ('ResizeObserver' in window) new ResizeObserver(function () { size(); }).observe(stage);
  }

  /* =========================================================
     SERVICES — category filter
     ========================================================= */
  var cats = $('[data-cats]');
  if (cats) {
    var cards = $$('[data-cat]');
    var count = $('[data-cat-count]');
    cats.addEventListener('click', function (e) {
      var btn = e.target.closest('button');
      if (!btn) return;
      var want = btn.getAttribute('data-go');
      $$('button', cats).forEach(function (b) { b.setAttribute('aria-current', String(b === btn)); });
      var n = 0;
      cards.forEach(function (c) {
        var show = want === 'all' || c.getAttribute('data-cat') === want;
        c.classList.toggle('svc-hide', !show);
        if (show) n++;
      });
      if (count) count.textContent = n;
    });
  }

  /* =========================================================
     PLANS — residential / commercial switch
     Both sectors are in the markup. Six plans on one page is more
     than anyone reads, and nobody picking a plan for a house wants
     to scroll past the hotel tiers to find it.
     ========================================================= */
  var pswitch = $('[data-plan-switch]');
  if (pswitch) {
    var sectors = $$('[data-sector]');
    var jumps = $$('[data-sector-link]');
    pswitch.addEventListener('click', function (e) {
      var btn = e.target.closest('button');
      if (!btn) return;
      var want = btn.getAttribute('data-plan-go');
      $$('button', pswitch).forEach(function (b) { b.setAttribute('aria-current', String(b === btn)); });
      sectors.forEach(function (sec) { sec.hidden = sec.getAttribute('data-sector') !== want; });
      jumps.forEach(function (j) { j.hidden = j.getAttribute('data-sector-link') !== want; });
    });
  }

  /* =========================================================
     EMAIL LINKS — the dead click
     Lynn clicked info@moisturemasterpros.com on 15 December and
     nothing happened. The markup was never wrong: a mailto: link
     does nothing at all on a machine with no mail app registered,
     and the visitor is left holding a click that went nowhere.

     Telling them so was not enough, and Lynn was right to say so on
     17 December. Someone who meant to write to us still has not
     written to us, so the button still has not worked. Quennie's
     answer is the one we took: when no mail app opens, carry them
     to the contact form, which lands in the same inbox. The lead
     rides in marked path=email, so the board shows which button
     they pressed.

     So watch the click. If a mail app opens, the page loses focus
     or is hidden within a moment and we stay out of the way. If
     neither happens, nothing opened, and we step in.
     ========================================================= */

  /* The notice that explains why they are looking at a form rather than
     their mail app. Used on whichever page holds the form, whether they
     were carried to it or were standing on it already. */
  function mailRescue(form, addr, move) {
    var n = $('.mailnote', form.parentNode);
    if (!n) {
      n = document.createElement('div');
      n.className = 'mailnote';
      n.setAttribute('role', 'status');
      n.innerHTML = 'There is no email app set up on this device, so that button ' +
        'had nothing to open. Send it from here instead. It reaches the same ' +
        'inbox, <b>' + addr + '</b>, and someone will come back to you.';
      form.parentNode.insertBefore(n, form);
    }
    /* Pages that carry their own form keep the visitor where they are, so
       mark the lead here the way the redirect marks it on the contact page.
       Either way the board shows the email button sent them. */
    var pf = $('[name=path]', form);
    if (pf && !pf.value) pf.value = 'email';

    void n.offsetWidth;
    n.classList.add('on');

    /* Only when they are already on this page and the form is somewhere
       above them. Arriving fresh, the top of the page reads in order:
       the heading, this notice, the form. Nothing to jump to. */
    if (!move) return;
    try { n.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
    catch (e) { n.scrollIntoView(); }
    var first = $('input[name=name]', form);
    if (first) {
      setTimeout(function () {
        try { first.focus({ preventScroll: true }); } catch (e) { first.focus(); }
      }, 700);
    }
  }

  (function () {
    var form = $('form[data-lead]:not([data-quiz])');
    var mails = $$('a[href^="mailto:"]');

    /* Carried here from an email button on another page. */
    if (form && new URLSearchParams(location.search).get('path') === 'email') {
      var m = $('a[href^="mailto:"]');
      mailRescue(form, m
        ? m.getAttribute('href').replace(/^mailto:/i, '').split('?')[0]
        : 'info@moisturemasterpros.com');
    }

    if (!mails.length) return;

    /* Every page carries a contact link in the footer, so this is the
       honest relative path from wherever we are standing. */
    var link = $('a[href*="contact-us.html"]');
    if (!form && !link) return;

    var timer = null, armed = false, hadFocus = false;

    /* Only a page that had focus when it was clicked can tell us anything by
       losing it. Anything else, an automated tab or a window that was never
       in front, would read as a mail app opening and silence a click that
       really did go nowhere. */
    var stand = function () {
      if (!hadFocus) return;
      armed = false;
      clearTimeout(timer);
    };
    window.addEventListener('blur', stand);
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) stand();
    });

    mails.forEach(function (a) {
      a.addEventListener('click', function () {
        var addr = a.getAttribute('href').replace(/^mailto:/i, '').split('?')[0];
        hadFocus = document.hasFocus();
        armed = true;
        clearTimeout(timer);
        timer = setTimeout(function () {
          if (!armed) return;
          armed = false;
          if (form) { mailRescue(form, addr, true); return; }
          location.href = link.href.split('#')[0].split('?')[0] + '?path=email';
        }, 1200);
      });
    });
  }());

  /* =========================================================
     BEFORE / AFTER
     ========================================================= */
  $$('[data-ba]').forEach(function (ba) {
    var set = function (clientX) {
      var r = ba.getBoundingClientRect();
      ba.style.setProperty('--p', clamp((clientX - r.left) / r.width, 0, 1) * 100 + '%');
    };
    var down = false;
    ba.addEventListener('pointerdown', function (e) { down = true; ba.setPointerCapture(e.pointerId); set(e.clientX); });
    ba.addEventListener('pointermove', function (e) { if (down) set(e.clientX); });
    ba.addEventListener('pointerup',   function () { down = false; });
    ba.addEventListener('pointercancel', function () { down = false; });
    // hovering alone should also work — it is the most obvious gesture
    ba.addEventListener('mousemove', function (e) { if (!down) set(e.clientX); });
  });

  /* =========================================================
     COUNTERS
     ========================================================= */
  var nums = $$('[data-count]');
  if (nums.length && !reduced && 'IntersectionObserver' in window) {
    var nio = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        if (!e.isIntersecting) return;
        nio.unobserve(e.target);
        var el = e.target;
        var to = parseFloat(el.getAttribute('data-count'));
        var dec = parseInt(el.getAttribute('data-dec') || '0', 10);
        var pre = el.getAttribute('data-pre') || '';
        var suf = el.getAttribute('data-suf') || '';
        var t0 = performance.now(), dur = 1500;
        var step = function (now) {
          var p = clamp((now - t0) / dur, 0, 1);
          var e2 = 1 - Math.pow(1 - p, 3);
          el.textContent = pre + (to * e2).toFixed(dec).replace(/\B(?=(\d{3})+(?!\d))/g, ',') + suf;
          if (p < 1) requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      });
    }, { threshold: 0.4 });
    nums.forEach(function (n) { nio.observe(n); });
  }

  /* =========================================================
     ASSESSMENT
     The same question set MMP already runs, scored into a risk
     band. One question per screen, answers advance automatically,
     and nothing is asked of the visitor before they see a result.
     ========================================================= */
  var qApp = $('[data-quiz-app]');
  if (qApp) initAssessment(qApp);

  function initAssessment(root) {
    var cfg = {};
    try { cfg = JSON.parse(root.getAttribute('data-quiz-config') || '{}'); } catch (e) {}
    var qs = $$('[data-q]', root);
    var rail = $('[data-q-rail]', root);
    var nowEl = $('[data-q-now]', root);
    var totEl = $('[data-q-total]', root);
    var back = $('[data-q-back]', root);
    var result = $('[data-q-result]', root);
    var i = 0, score = 0, answers = {};

    if (totEl) totEl.textContent = qs.length;

    function paint() {
      qs.forEach(function (q, n) { q.classList.toggle('on', n === i); });
      if (rail) rail.style.width = ((i + 1) / qs.length) * 100 + '%';
      if (nowEl) nowEl.textContent = i + 1;
      if (back) back.style.visibility = i === 0 ? 'hidden' : 'visible';
    }

    function finish() {
      score = 0;
      Object.keys(answers).forEach(function (k) { score += answers[k].w; });
      var pct = Math.round((score / (cfg.max || 27)) * 100);
      var band = (cfg.bands || []).find(function (b) { return pct <= b.max; }) ||
                 (cfg.bands || [])[(cfg.bands || []).length - 1];

      var tag = $('[data-band-tag]', root);
      if (tag && band) {
        tag.textContent = band.name;
        tag.className = 'kicker ' + band.name.split(' ')[0].toLowerCase();
      }
      var head = $('[data-band-head]', root); if (head && band) head.textContent = band.head;
      var body = $('[data-band-body]', root); if (body && band) body.textContent = band.body;
      var sc = $('[data-score]', root); if (sc) sc.textContent = pct;

      var cta = $('[data-band-cta]', root);
      var alt = $('[data-band-alt]', root);
      if (cta && band && /low/i.test(band.name)) {
        cta.textContent = 'Book a video consultation';
        cta.setAttribute('href', bookUrl('?path=video'));
        if (alt) {
          alt.textContent = 'Discuss a repair project';
          alt.setAttribute('href', bookUrl('?path=project'));
        }
      }

      root.classList.add('done');
      result.classList.add('on');
      setTimeout(function () {
        var g = $('[data-gauge]', root);
        if (g) g.style.left = clamp(pct, 2, 98) + '%';
      }, 120);

      console.log('[MMP] assessment completed (not sent anywhere):', { score: score, pct: pct, answers: answers });
      root.scrollIntoView({ block: 'start', behavior: reduced ? 'auto' : 'smooth' });
    }

    qs.forEach(function (q) {
      var key = q.getAttribute('data-key');
      q.addEventListener('click', function (e) {
        var opt = e.target.closest('.q-opt');
        if (!opt) return;
        $$('.q-opt', q).forEach(function (o) { o.setAttribute('aria-pressed', String(o === opt)); });
        answers[key] = { label: opt.textContent.trim(), w: parseInt(opt.getAttribute('data-w') || '0', 10) };
        setTimeout(function () {
          if (i >= qs.length - 1) finish();
          else { i++; paint(); }
        }, 190);
      });
    });

    if (back) back.addEventListener('click', function () { i = clamp(i - 1, 0, qs.length - 1); paint(); });
    var again = $('[data-q-restart]', root);
    if (again) again.addEventListener('click', function () {
      i = 0; score = 0; answers = {};
      $$('.q-opt', root).forEach(function (o) { o.removeAttribute('aria-pressed'); });
      root.classList.remove('done');
      result.classList.remove('on');
      paint();
    });

    paint();
  }

  /* =========================================================
     SERVICE INDEX  home page
     Hover or keyboard focus picks the scene. On touch, whichever
     row is nearest the middle of the viewport wins, so the stage
     keeps pace with the scroll without anyone tapping.
     ========================================================= */
  (function initSvcIndex() {
    var root = $('[data-svcx]');
    if (!root) return;

    var rows = $$('.sx-row', root);
    var scenes = $$('.sx-scene', root);
    if (!rows.length || rows.length !== scenes.length) return;

    var cur = 0;
    var pointing = false;

    function show(i) {
      if (i === cur || i < 0 || i >= rows.length) return;
      rows[cur].classList.remove('on');
      scenes[cur].classList.remove('on');
      cur = i;
      rows[cur].classList.add('on');
      scenes[cur].classList.add('on');
    }

    rows.forEach(function (r, i) {
      r.addEventListener('mouseenter', function () { pointing = true; show(i); });
      r.addEventListener('focus', function () { show(i); });
    });
    root.addEventListener('mouseleave', function () { pointing = false; });

    // Scroll driven on narrow screens, where there is no hover to read.
    var mq = window.matchMedia('(max-width:980px)');
    var ticking = false;

    function pick() {
      ticking = false;
      if (pointing || !mq.matches) return;
      var mid = window.innerHeight * 0.55;
      var best = cur, dist = Infinity;
      rows.forEach(function (r, i) {
        var b = r.getBoundingClientRect();
        var d = Math.abs((b.top + b.height / 2) - mid);
        if (d < dist) { dist = d; best = i; }
      });
      show(best);
    }

    window.addEventListener('scroll', function () {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(pick);
    }, { passive: true });

    pick();
  })();


  /* =========================================================
     FROZEN HERO
     A frame of pipework around the edge of an otherwise empty
     page. Frost spreads along it, icicles grow down, a split
     opens and drips. Canvas, because a few hundred crystals
     as DOM nodes is a jank machine.
     ========================================================= */
  (function initFrost() {
    var cv = $('[data-frost]');
    if (!cv) return;

    var ctx = cv.getContext('2d');
    var W = 0, H = 0, dpr = 1, t = 0, raf = null, running = false;
    var P = 0;                               // side runs, inset from the edge
    var TOP = 0;                             // top run, clear of the fixed nav
    var R = 14;                              // pipe radius
    var icicles = [], drips = [], frost = [], snow = [];

    var INK = '#1d2b3e', LINE = '#33465f', ICE = '#9fd4f7', DEEP = '#0a5fd0', SNOW = '#6FB4E8';

    function rand(a, b) { return a + Math.random() * (b - a); }

    function resize() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = cv.clientWidth; H = cv.clientHeight;
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      P = Math.max(30, Math.min(W, H) * 0.055);
      var nav = document.querySelector('.nav');
      TOP = (nav ? nav.offsetHeight : 76) + Math.max(26, H * 0.045);
      build();
    }

    function build() {
      // Icicles hang off the top run and off the two horizontal returns.
      icicles = [];
      for (var i = 0; i < 54; i++) {
        icicles.push({
          x: rand(P - R, W - P + R),
          len: rand(18, 86),
          w: rand(4, 11),
          born: rand(0, 0.7),
          ph: rand(0, 6.28)
        });
      }

      frost = [];
      for (var f = 0; f < 130; f++) {
        var onTop = Math.random() < 0.42;
        var out = Math.random() < 0.5 ? -1 : 1;
        if (onTop) {
          frost.push({ x: rand(P, W - P), y: TOP + out * R,
                       ang: out > 0 ? 0 : Math.PI, len: rand(8, 26), born: rand(0, 1) });
        } else {
          var left = Math.random() < 0.5;
          var px = left ? P : W - P;
          frost.push({ x: px + out * R, y: rand(TOP + 40, H),
                       ang: out > 0 ? Math.PI / 2 : -Math.PI / 2,
                       len: rand(8, 26), born: rand(0, 1) });
        }
      }

      drips = [];
      for (var d = 0; d < 3; d++) {
        drips.push({ off: rand(0, 1), sp: rand(0.2, 0.36), dx: rand(-6, 6) });
      }

      /* Snow, in two depths. The far ones are small and slow and sit
         behind the pipework; a handful of near ones drift in front, which
         is what stops it reading as a flat curtain. Pale blue rather than
         white, because white on a white page is nothing. */
      snow = [];
      var flakes = Math.round((W * H) / 14000);
      for (var n = 0; n < flakes; n++) {
        var near = Math.random() < 0.22;
        snow.push({
          x: rand(0, W),
          y: rand(0, H),
          r: near ? rand(2.6, 4.4) : rand(1, 2.3),
          vy: near ? rand(26, 40) : rand(9, 20),
          sway: rand(7, 20),
          ph: rand(0, 6.28),
          a: near ? rand(0.5, 0.78) : rand(0.26, 0.46),
          near: near,
          star: near && Math.random() < 0.5,
          spin: rand(-0.6, 0.6)
        });
      }
    }

    function drawSnow(near) {
      snow.forEach(function (f) {
        if (f.near !== near) return;
        var y = (f.y + t * f.vy) % (H + 24) - 12;
        var x = f.x + Math.sin(t * 0.5 + f.ph) * f.sway;
        x = ((x % (W + 30)) + W + 30) % (W + 30) - 15;
        ctx.globalAlpha = f.a;
        if (f.star) {
          // a few of the near ones get arms, enough to read as snow
          ctx.save();
          ctx.translate(x, y);
          ctx.rotate(t * f.spin + f.ph);
          ctx.strokeStyle = SNOW;
          ctx.lineWidth = 1.3;
          ctx.lineCap = 'round';
          ctx.beginPath();
          for (var k = 0; k < 3; k++) {
            var a2 = k * Math.PI / 3;
            ctx.moveTo(-Math.cos(a2) * f.r, -Math.sin(a2) * f.r);
            ctx.lineTo(Math.cos(a2) * f.r, Math.sin(a2) * f.r);
          }
          ctx.stroke();
          ctx.restore();
        } else {
          ctx.fillStyle = SNOW;
          ctx.beginPath();
          ctx.arc(x, y, f.r, 0, 6.283);
          ctx.fill();
        }
      });
      ctx.globalAlpha = 1;
    }

    function drawPipeFrame() {
      ctx.lineCap = 'butt';

      // body
      var grad = ctx.createLinearGradient(0, TOP - R, 0, TOP + R);
      grad.addColorStop(0, '#5a6b80');
      grad.addColorStop(.38, '#aebccd');
      grad.addColorStop(.62, '#415162');
      grad.addColorStop(1, '#2b3847');

      ctx.save();
      ctx.strokeStyle = grad;
      ctx.lineWidth = R * 2;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(P, H + R);
      ctx.lineTo(P, TOP);
      ctx.lineTo(W - P, TOP);
      ctx.lineTo(W - P, H + R);
      ctx.stroke();
      ctx.restore();

      // a highlight along the top of each run sells the cylinder
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,.5)';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(P - R + 4, H);
      ctx.lineTo(P - R + 4, TOP - R + 5);
      ctx.moveTo(P, TOP - R + 4);
      ctx.lineTo(W - P, TOP - R + 4);
      ctx.moveTo(W - P - R + 4, TOP);
      ctx.lineTo(W - P - R + 4, H);
      ctx.stroke();
      ctx.restore();

      // couplings
      function coupling(x, y, vertical) {
        ctx.save();
        ctx.translate(x, y);
        if (vertical) ctx.rotate(Math.PI / 2);
        var g = ctx.createLinearGradient(0, -R - 4, 0, R + 4);
        g.addColorStop(0, '#7b8ca0'); g.addColorStop(.5, '#aebccd'); g.addColorStop(1, '#3b4a5c');
        ctx.fillStyle = g;
        ctx.fillRect(-10, -R - 4, 20, R * 2 + 8);
        ctx.restore();
      }
      coupling(W * 0.3, TOP, false);
      coupling(W * 0.72, TOP, false);
      coupling(P, TOP + (H - TOP) * 0.55, true);
      coupling(W - P, TOP + (H - TOP) * 0.4, true);
    }

    /* The thing that makes it read as frozen rather than as plumbing:
       a lumpy sheath of ice over the metal, thicker where the frost has
       had longer to build. */
    function drawIceCrust(reach) {
      var bulge = function (i) { return Math.sin(i * 1.7) * 3 + Math.sin(i * 0.6) * 4; };

      ctx.save();
      ctx.fillStyle = 'rgba(214,240,255,.88)';
      ctx.strokeStyle = 'rgba(255,255,255,.95)';
      ctx.lineWidth = 1;

      // top run
      var span = (W - P * 2) * reach;
      ctx.beginPath();
      ctx.moveTo(P, TOP - R);
      for (var x = P; x <= P + span; x += 10) {
        ctx.lineTo(x, TOP - R - 3 - Math.abs(bulge(x * 0.05)));
      }
      for (var x2 = P + span; x2 >= P; x2 -= 10) {
        ctx.lineTo(x2, TOP + R + 3 + Math.abs(bulge(x2 * 0.045 + 2)));
      }
      ctx.closePath(); ctx.fill(); ctx.stroke();

      // the two side runs, freezing downward from the corner
      [P, W - P].forEach(function (px, n) {
        var drop = (H - TOP) * reach;
        ctx.beginPath();
        ctx.moveTo(px - R, TOP);
        for (var y = TOP; y <= TOP + drop; y += 10) {
          ctx.lineTo(px - R - 3 - Math.abs(bulge(y * 0.05 + n * 3)), y);
        }
        for (var y2 = TOP + drop; y2 >= TOP; y2 -= 10) {
          ctx.lineTo(px + R + 3 + Math.abs(bulge(y2 * 0.042 + n)), y2);
        }
        ctx.closePath(); ctx.fill(); ctx.stroke();
      });
      ctx.restore();

      // a cold haze sitting around the frozen runs
      ctx.save();
      ctx.globalAlpha = 0.5;
      var hz = ctx.createLinearGradient(0, TOP - 40, 0, TOP + 40);
      hz.addColorStop(0, 'rgba(168,214,250,0)');
      hz.addColorStop(.5, 'rgba(168,214,250,.4)');
      hz.addColorStop(1, 'rgba(168,214,250,0)');
      ctx.fillStyle = hz;
      ctx.fillRect(P - 40, TOP - 40, span + 80, 80);
      ctx.restore();
    }

    function draw() {
      ctx.clearRect(0, 0, W, H);

      var reach = 0.8 + Math.sin(t * 0.18) * 0.2;      // stays frozen, breathes

      drawSnow(false);
      drawPipeFrame();
      drawIceCrust(reach);

      // ---- frost crusting along the runs
      ctx.strokeStyle = 'rgba(132,196,240,.95)';
      ctx.lineWidth = 2; ctx.lineCap = 'round';
      frost.forEach(function (fr) {
        if (reach < fr.born * 0.9) return;
        var g = Math.min(1, (reach - fr.born * 0.9) * 2.4);
        ctx.save();
        ctx.translate(fr.x, fr.y);
        ctx.rotate(fr.ang);
        ctx.globalAlpha = g * 0.9;
        ctx.beginPath();
        ctx.moveTo(0, 0); ctx.lineTo(0, fr.len * g);
        ctx.moveTo(0, fr.len * g * 0.5);
        ctx.lineTo(-fr.len * g * 0.32, fr.len * g * 0.72);
        ctx.moveTo(0, fr.len * g * 0.5);
        ctx.lineTo(fr.len * g * 0.32, fr.len * g * 0.72);
        ctx.stroke();
        ctx.restore();
      });
      ctx.globalAlpha = 1;

      // ---- icicles off the top run
      icicles.forEach(function (ic) {
        var g = Math.max(0, Math.min(1, (reach - ic.born) * 1.8));
        if (g <= 0) return;
        var len = ic.len * g;
        var w = ic.w * (0.6 + g * 0.4);
        var sway = Math.sin(t * 0.7 + ic.ph) * 0.9;
        var grd = ctx.createLinearGradient(0, TOP + R, 0, TOP + R + len);
        grd.addColorStop(0, 'rgba(150,208,245,.98)');
        grd.addColorStop(.6, 'rgba(196,230,252,.85)');
        grd.addColorStop(1, 'rgba(236,249,255,.5)');
        ctx.fillStyle = grd;
        ctx.beginPath();
        ctx.moveTo(ic.x - w, TOP + R - 2);
        ctx.lineTo(ic.x + w, TOP + R - 2);
        ctx.lineTo(ic.x + sway, TOP + R + len);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,.8)';
        ctx.lineWidth = 1; ctx.stroke();
      });

      // ---- the split, and what comes out of it
      var sx = W * 0.5;
      var open = Math.max(0, reach - 0.52) * 2.4;
      if (open > 0.02) {
        ctx.strokeStyle = 'rgba(16,28,44,' + Math.min(open, .9) + ')';
        ctx.lineWidth = 1.4 + open * 2.4; ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(sx - 28, TOP - 7);
        ctx.lineTo(sx - 9, TOP + 2);
        ctx.lineTo(sx + 11, TOP - 6);
        ctx.lineTo(sx + 31, TOP + 3);
        ctx.stroke();

        drips.forEach(function (d) {
          var p = (t * d.sp + d.off) % 1;
          var y = TOP + R + p * (H - TOP) * 0.7;
          var a = (1 - p) * open;
          if (a <= 0.02) return;
          ctx.fillStyle = 'rgba(10,95,208,' + a * 0.85 + ')';
          ctx.beginPath();
          ctx.ellipse(sx + d.dx, y, 2.4, 3.8 + p * 3, 0, 0, 6.3);
          ctx.fill();
        });
      }

      drawSnow(true);

    }

    var last = 0;
    function loop(now) {
      if (!running) return;
      if (!last) last = now;
      t += Math.min((now - last) / 1000, 0.05);
      last = now;
      draw();
      raf = requestAnimationFrame(loop);
    }
    function start() { if (running || reduced) return; running = true; last = 0; raf = requestAnimationFrame(loop); }
    function stop() { running = false; last = 0; if (raf) cancelAnimationFrame(raf); }

    resize();
    draw();

    var ro = window.ResizeObserver ? new ResizeObserver(function () { resize(); draw(); }) : null;
    if (ro) ro.observe(cv); else window.addEventListener('resize', function () { resize(); draw(); });

    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (es) { es[0].isIntersecting ? start() : stop(); },
        { threshold: 0.02 }).observe(cv);
    } else { start(); }

    document.addEventListener('visibilitychange', function () { document.hidden ? stop() : start(); });
  })();

  /* =========================================================
     SERVICE DRAW-IN
     Each drawing builds itself stroke by stroke as the row comes
     into view, staggered across the grid. Path lengths are
     measured rather than guessed, because a fixed dasharray
     makes the short strokes crawl and the long ones snap.
     ========================================================= */
  (function initDrawIn() {
    var grid = $('[data-fl-grid]') || $('.fl-grid');
    if (!grid) return;

    var cards = $$('.fl', grid);
    if (!cards.length) return;

    // Measure once, up front, while everything is still hidden.
    cards.forEach(function (card) {
      var svg = $('svg', card);
      if (!svg) return;
      $$('path, line, polyline, rect, circle, ellipse', svg).forEach(function (el) {
        var filled = el.getAttribute('class') &&
                     /\bzf\b|\bzhot\b|\bzlvl\b|\bzpool\b|\bzseal\b|\bzpan\b|\bzslot\b/.test(el.getAttribute('class'));
        if (filled) { el.classList.add('is-fill'); return; }
        var len = 0;
        try { len = el.getTotalLength(); } catch (e) { len = 0; }
        if (!len || !isFinite(len)) { el.classList.add('is-fill'); return; }
        el.style.strokeDasharray = len;
        el.style.strokeDashoffset = len;
        el.dataset.len = len;
      });
    });

    grid.classList.add('ready');

    function run(card, i) {
      var svg = $('svg', card);
      card.classList.add('in');
      if (!svg) return;
      var strokes = $$('[data-len]', svg);
      var base = i * 90;
      strokes.forEach(function (el, k) {
        el.style.transition = 'stroke-dashoffset .72s cubic-bezier(.22,.9,.3,1) ' +
                              (base + k * 55) + 'ms';
        el.style.strokeDashoffset = '0';
      });
      $$('.is-fill', svg).forEach(function (el, k) {
        el.style.transition = 'opacity .5s ease ' + (base + 260 + k * 70) + 'ms';
        el.style.opacity = '';
      });
    }

    if (reduced || !('IntersectionObserver' in window)) {
      cards.forEach(function (c, i) { run(c, 0); });
      return;
    }

    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        var i = cards.indexOf(en.target);
        run(en.target, i % 5);
        io.unobserve(en.target);
      });
    }, { threshold: 0.3, rootMargin: '0px 0px -8% 0px' });

    cards.forEach(function (c) { io.observe(c); });
  })();

  /* =========================================================
     SIXTEEN GALLONS
     1.6 gallons per improperly sealed opening, per storm. The
     jugs are the point: the number on its own means nothing.
     ========================================================= */
  (function initGallons() {
    var root = $('[data-gallons]');
    if (!root) return;

    var PER_OPENING = 1.6;
    var SEAL_EACH = 34;      // roughly what one opening costs to put right
    var FIX_COST = 6000;     // the job Josh quoted: 2,600 remediation + 2,900 restoration
    var LIMITS = { windows: [4, 20], storms: [1, 20] };
    var MAX_JUGS = 64;       // past this the floor is full and the point is made
    var state = { windows: 10, storms: 1 };

    var jugs = $('[data-jugs]', root);
    var sealBar = $('[data-seg="seal"]', root);
    var fixBar = $('[data-seg="fix"]', root);

    function out(name, value) {
      var el = $('[data-out="' + name + '"]', root);
      if (el) el.textContent = value;
    }
    function money(n) { return '$' + Math.round(n).toLocaleString('en-US'); }

    function jug(delay, part) {
      var j = document.createElement('span');
      j.className = 'jug' + (part ? ' part' : '');
      j.style.animationDelay = delay + 'ms';
      j.innerHTML =
        '<span class="jug-neck"></span>' +
        '<span class="jug-body"><span class="jug-fill" style="animation-delay:' +
        (delay + 160) + 'ms"></span></span>' +
        '<span class="jug-gloss"></span>';
      return j;
    }

    function paint() {
      var gallons = state.windows * PER_OPENING * state.storms;
      var sealCost = state.windows * SEAL_EACH;
      var multiple = Math.round(FIX_COST / sealCost);

      out('windows', state.windows);
      out('storms', state.storms);
      out('gallons', gallons.toFixed(1));
      out('sealCost', money(sealCost));
      out('multiple', multiple + 'x');

      var whole = Math.floor(gallons);
      var part = gallons - whole > 0.08;
      var capped = Math.min(whole, MAX_JUGS);

      jugs.textContent = '';
      for (var i = 0; i < capped; i++) {
        jugs.appendChild(jug(Math.min(i * 26, 1100), false));
      }
      if (part && capped === whole) {
        jugs.appendChild(jug(Math.min(capped * 26, 1100), true));
      }

      // the bars are the argument: sealing against what not sealing costs
      if (sealBar && fixBar) {
        sealBar.style.width = Math.max(100 / multiple, 3) + '%';
        fixBar.style.width = '100%';
      }

      $$('[data-step]', root).forEach(function (b) {
        var key = b.getAttribute('data-step');
        var next = state[key] + Number(b.getAttribute('data-d'));
        b.disabled = next < LIMITS[key][0] || next > LIMITS[key][1];
      });
    }

    root.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-step]');
      if (!btn) return;
      var key = btn.getAttribute('data-step');
      var next = state[key] + Number(btn.getAttribute('data-d'));
      if (next < LIMITS[key][0] || next > LIMITS[key][1]) return;
      state[key] = next;
      paint();
    });

    paint();
  })();

  /* =========================================================
     THE DAMAGE CHAIN
     Reveals one step at a time so it reads as a sequence
     rather than five boxes that all arrive together.
     ========================================================= */
  (function initChain() {
    var chain = $('[data-chain]');
    if (!chain) return;
    var steps = $$('[data-ch]', chain);
    if (!steps.length) return;

    if (reduced || !('IntersectionObserver' in window)) {
      steps.forEach(function (s) { s.classList.add('on'); });
      return;
    }

    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        steps.forEach(function (s, i) {
          setTimeout(function () { s.classList.add('on'); }, i * 140);
        });
        io.disconnect();
      });
    }, { threshold: 0.25 });
    io.observe(chain);
  })();

  /* =========================================================
     CASE STUDY FILTER
     ========================================================= */
  (function initCases() {
    var bar = $('[data-cases-filter]');
    var list = $('[data-cases]');
    if (!bar || !list) return;

    var cards = $$('.cs', list);
    var count = $('[data-cs-count]');
    var empty = $('[data-cs-empty]');

    bar.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-cgo]');
      if (!btn) return;
      var want = btn.getAttribute('data-cgo');
      $$('[data-cgo]', bar).forEach(function (b) {
        b.setAttribute('aria-current', String(b === btn));
      });
      var shown = 0;
      cards.forEach(function (c) {
        var hit = want === 'all' || c.getAttribute('data-sector') === want;
        c.classList.toggle('hide', !hit);
        if (hit) shown++;
      });
      if (count) count.textContent = shown;
      if (empty) empty.classList.toggle('on', shown === 0);
    });
  })();

  /* =========================================================
     BUILDING DIAGRAM  commercial
     The list and the hotspots drive each other, so it reads
     the same whether you start from the drawing or the text.
     ========================================================= */
  (function initBuilding() {
    var root = $('[data-bld]');
    if (!root) return;

    var rows = $$('.bld-row', root);
    var pts = $$('.bld-pt', root);
    if (!rows.length || rows.length !== pts.length) return;

    var cur = 0;
    pts[0].classList.add('on');

    function show(i) {
      if (i === cur || i < 0 || i >= rows.length) return;
      rows[cur].classList.remove('on');
      pts[cur].classList.remove('on');
      cur = i;
      rows[cur].classList.add('on');
      pts[cur].classList.add('on');
    }

    rows.forEach(function (r, i) {
      r.addEventListener('mouseenter', function () { show(i); });
      r.addEventListener('focus', function () { show(i); });
      r.addEventListener('click', function () { show(i); });
    });
    pts.forEach(function (p, i) {
      p.addEventListener('mouseenter', function () { show(i); });
      p.addEventListener('click', function () {
        show(i);
        rows[i].focus();
      });
    });
  })();

  /* =========================================================
     SERVICE PAGE VIDEO
     preload is none, so the file is only fetched once somebody
     actually asks for it.
     ========================================================= */
  $$('[data-svid]').forEach(function (box) {
    var v = $('video', box);
    if (!v) return;
    box.setAttribute('tabindex', '0');
    function play() {
      if (box.classList.contains('on')) return;
      box.classList.add('on');
      v.setAttribute('controls', '');
      v.play().catch(function () {});
    }
    box.addEventListener('click', play);
    box.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); play(); }
    });
  });

  /* =========================================================
     ACCORDION
     ========================================================= */
  $$('.acc-btn').forEach(function (btn) {
    var panel = btn.nextElementSibling;
    btn.addEventListener('click', function () {
      var open = btn.getAttribute('aria-expanded') === 'true';
      var group = btn.closest('.acc');
      if (group) {
        $$('.acc-btn', group).forEach(function (b) {
          if (b !== btn) { b.setAttribute('aria-expanded', 'false'); b.nextElementSibling.style.maxHeight = null; }
        });
      }
      btn.setAttribute('aria-expanded', String(!open));
      panel.style.maxHeight = open ? null : panel.scrollHeight + 'px';
    });
  });

  /* =========================================================
     BOOKING FUNNEL
     ZIP first, then the details. Visitors used to pick between a
     project, an inspection and a video call here, which asked them to
     price a job they had not described yet, so it is gone. A path
     arriving in the url is still recorded, because the buttons across
     the site that carry one are worth telling apart.
     ========================================================= */
  var funnel = $('[data-funnel]');
  if (funnel) initFunnel(funnel);

  function initFunnel(root) {
    var panes = $$('.pane', root);
    var bar = $('[data-steps]', root);
    var chosen = null;

    function go(n) {
      panes.forEach(function (p, i) { p.classList.toggle('on', i === n); });
      if (bar) {
        $$('div', bar).forEach(function (d, i) {
          d.classList.toggle('on', i === n);
          d.classList.toggle('done', i < n);
        });
      }
      var top = root.getBoundingClientRect().top + scrollY - 110;
      scrollTo({ top: top, behavior: reduced ? 'auto' : 'smooth' });
    }
    root.addEventListener('click', function (e) {
      var s = e.target.closest('[data-step]');
      if (s) { e.preventDefault(); go(parseInt(s.getAttribute('data-step'), 10)); }
    });

    /* The ZIP answer gates the paths: outside the coverage map, an on-site
       repair project is not something we can promise, so it is disabled
       rather than quietly failing after the form is filled in. */
    function applyZip(state) {
      // 'soon' is Florida, which is announced but not staffed. It blocks the
      // on-site paths exactly like 'out' does.
      $$('[data-needs-area]', root).forEach(function (el) {
        var blocked = state === 'out' || state === 'soon';
        el.toggleAttribute('disabled', blocked);
        el.style.opacity = blocked ? '.45' : '';
        el.style.pointerEvents = blocked ? 'none' : '';
        var note = $('[data-area-note]', el);
        if (note) {
          note.textContent = !blocked ? (note.getAttribute('data-original') || note.textContent)
            : state === 'soon' ? 'Not available in Florida yet'
            : 'Outside our service area';
        }
      });
      var warn = $('[data-area-warn]', root);
      if (warn) {
        warn.classList.toggle('hide', state !== 'out' && state !== 'soon');
        var t = $('[data-warn-text]', warn);
        if (t) {
          t.textContent = state === 'soon'
            ? 'We are opening in Florida but crews are not working there yet.'
            : 'On-site options are switched off for that address.';
        }
        var h = $('[data-warn-head]', warn);
        if (h) h.textContent = state === 'soon' ? 'Florida is coming soon' : 'That ZIP is outside our service area';
      }
    }
    document.addEventListener('mmp:zip', function (e) {
      var st = e.detail.res.state;
      applyZip(st);
      // Outside the map there is nothing to ask. The answer offers to take
      // an email instead, and moving the page on would hide it.
      if (st !== 'in') return;
      setTimeout(function () { go(1); }, 700);
    });
    var stored = readZip();
    if (stored.state) {
      applyZip(stored.state);
    }

    /* A path handed over in the url, from the hero, a service page or the
       mold game. Nobody is asked to choose any more, but which button they
       pressed still says something about what they want, so it rides along
       on the lead and names the thing in the heading. */
    var LABEL = {
      project: 'a repair project',
      inspection: 'a paid inspection',
      video: 'a video consultation'
    };

    function applyWanted() {
      var wanted = new URLSearchParams(location.search).get('path');
      if (!wanted || !LABEL[wanted]) return;
      chosen = wanted;
      var f = $('[name=path]', root);
      if (f) f.value = chosen;
      var title = $('[data-path-title]', root);
      if (title) title.textContent = LABEL[chosen];
    }
    applyWanted();

    /* ---------- the questionnaire ----------
       One question per screen. Picking an answer advances automatically, so
       the only thing anybody has to type is their contact details at the end. */
    var quiz = $('[data-quiz]', root);
    if (quiz) {
      var qs = $$('[data-q]', quiz);
      var rail = $('[data-q-rail]', quiz);
      var nowEl = $('[data-q-now]', quiz);
      var totEl = $('[data-q-total]', quiz);
      var backBtn = $('[data-q-back]', quiz);
      var qi = 0;
      var answers = {};
      if (totEl) totEl.textContent = qs.length;

      function paintQ() {
        qs.forEach(function (q, i) { q.classList.toggle('on', i === qi); });
        if (rail) rail.style.width = ((qi + 1) / qs.length) * 100 + '%';
        if (nowEl) nowEl.textContent = qi + 1;
        if (backBtn) backBtn.style.visibility = qi === 0 ? 'hidden' : 'visible';
        var focus = qs[qi].querySelector('input, button');
        if (focus && qi > 0) setTimeout(function () { focus.focus({ preventScroll: true }); }, 60);
      }
      function goQ(n) { qi = clamp(n, 0, qs.length - 1); paintQ(); }

      $$('[data-q-opts]', quiz).forEach(function (group) {
        var key = group.getAttribute('data-q-opts');
        group.addEventListener('click', function (e) {
          var opt = e.target.closest('.q-opt');
          if (!opt) return;
          $$('.q-opt', group).forEach(function (o) { o.setAttribute('aria-pressed', String(o === opt)); });
          answers[key] = opt.textContent.trim();
          setTimeout(function () { goQ(qi + 1); }, 180);
        });
      });

      if (backBtn) backBtn.addEventListener('click', function () { goQ(qi - 1); });
      quiz.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' && e.target.classList.contains('q-opt')) e.preventDefault();
      });

      quiz.addEventListener('submit', function (e) {
        e.preventDefault();
        if (!quiz.reportValidity()) return;
        var data = Object.fromEntries(new FormData(quiz).entries());
        Object.keys(answers).forEach(function (k) { data[k] = answers[k]; });
        data.zip = data.zip || readZip().zip;
        data.path = chosen || 'unspecified';
        busy(quiz, true);
        sendLead(data).then(function (r) {
          busy(quiz, false);
          go(2);
          var done = $$('.pane', root)[2] || root;
          var echo = $('[data-echo]', root);
          if (echo) echo.textContent = (data.name || 'You') + ' \u00B7 ' + (data.zip || '');
          if (!r.ok) failCopy(done, r.reason);
        });
      });

      paintQ();
    }

    /* Any lead form in the funnel that is NOT the questionnaire. The
       questionnaire carries data-lead too, and without :not() this picked
       the same form the quiz handler is already on, so every inquiry was
       sent twice and arrived on the board as two identical items. */
    var form = $('form[data-lead]:not([data-quiz])', root);
    if (form) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        var data = Object.fromEntries(new FormData(form).entries());
        data.zip = data.zip || readZip().zip;
        data.path = chosen || 'unspecified';
        busy(form, true);
        sendLead(data).then(function (r) {
          busy(form, false);
          go(2);
          var done = $$('.pane', root)[2] || root;
          var echo = $('[data-echo]', root);
          if (echo) {
            echo.textContent = (data.name || 'You') + ' · ' + (data.zip || '') +
              (data.email ? ' · ' + data.email : '');
          }
          if (!r.ok) failCopy(done, r.reason);
        });
      });
    }
  }

  /* =========================================================
     VIDEO
     ========================================================= */
  /* =========================================================
     REVIEWS
     Each row is duplicated once so the 50% translate loops with
     no seam. The clones are copies of visible text, so they are
     hidden from assistive tech and from crawlers.
     ========================================================= */
  $$('[data-marquee]').forEach(function (track) {
    var cards = $$('.rvx-card', track);
    if (!cards.length) return;
    cards.forEach(function (c) {
      var clone = c.cloneNode(true);
      clone.setAttribute('aria-hidden', 'true');
      track.appendChild(clone);
    });
  });

  /* =========================================================
     STANDALONE LEAD FORMS
     The funnel owns its own form. Any other data-lead form on the
     site (the contact page) is handled here, so it never falls
     through to a native submit and blanks the page.
     ========================================================= */
  $$('form[data-lead]').forEach(function (form) {
    if (form.closest('[data-funnel]')) return;

    /* The answer box is white on dark by default, which is right inside a
       navy band and wrong on a white panel. Pick by what the form sits on
       rather than leaving every light page with a dark green card. */
    var onDark = !!form.closest('.navy, .blue, [data-nav="navy"]');

    /* Which button on the site sent them here. Nobody is asked to choose a
       path any more, but the one they pressed still says what they came
       for, so it rides along on the lead. */
    var pathField = $('[name=path]', form);
    if (pathField && !pathField.value) {
      var wanted = new URLSearchParams(location.search).get('path') || '';
      if (/^[a-z-]{1,24}$/.test(wanted)) pathField.value = wanted;
    }

    /* Whatever they typed into the one-line box on another page is the
       hardest field on this form, so it arrives already written. */
    var sayField = $('[name=message]', form);
    if (sayField && !sayField.value) {
      var said = new URLSearchParams(location.search).get('say') || '';
      if (said) sayField.value = said.slice(0, 500);
    }

    /* A ZIP typed into a gate elsewhere on the site is already known, so
       carry it over rather than asking for it twice. */
    var zipField = $('[name=zip]', form);
    var areaNote = $('[data-area-note]', form);
    if (zipField && !zipField.value) {
      var fromUrl = new URLSearchParams(location.search).get('zip') || '';
      var pre = /^\d{5}$/.test(fromUrl) ? fromUrl : readZip().zip;
      if (pre) zipField.value = pre;
    }

    /* Outside the coverage map is worth saying out loud, but it must not
       stop the send. They still get a reply, and the board gets told. */
    function areaOf() {
      if (!zipField) return null;
      var z = String(zipField.value || '').trim();
      if (!/^\d{5}$/.test(z)) return null;
      return lookupZip(z);
    }
    /* The address is required, because one typed into the description box
       instead ends up in Details rather than its own column on the board.
       Outside the coverage map it is not: someone asking to be told when we
       reach them should not be made to hand over an address first. */
    var addrField = $('[name=address]', form);

    function paintArea() {
      var res = areaOf();
      var off = res && (res.state === 'out' || res.state === 'soon');
      if (addrField) addrField.required = !off;
      /* The service page forms carry an address but no area note, so the
         requirement above has to be settled before this returns. */
      if (!areaNote) return;
      areaNote.classList.toggle('show', !!off);
      if (!off) { areaNote.innerHTML = ''; return; }
      areaNote.innerHTML = '<b>' + ICON_SOON +
        (res.state === 'soon' ? 'Florida is coming soon' : 'That ZIP is outside our service area') +
        '</b><p>' + (res.state === 'soon'
          ? 'We are opening in Florida but crews are not working there yet. Send this anyway and we will tell you the moment we are on the ground.'
          : 'Crews do not cover that address yet. Send this anyway, we will tell you what we can do from here and let you know when we reach you.') +
        '</p>';
    }
    if (zipField && (areaNote || addrField)) {
      zipField.addEventListener('input', paintArea);
      zipField.addEventListener('blur', paintArea);
      paintArea();
    }

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (!form.reportValidity()) return;
      var data = Object.fromEntries(new FormData(form).entries());
      /* So whoever picks it up off the board sees it before they dial. */
      var res = areaOf();
      if (res && res.state === 'out') data.area = 'OUTSIDE SERVICE AREA';
      if (res && res.state === 'soon') data.area = 'FLORIDA, not staffed yet';
      busy(form, true);
      sendLead(data).then(function (r) {
        busy(form, false);
        var first = data.name ? String(data.name).split(' ')[0].replace(/[<>&]/g, '') : '';
        var done = document.createElement('div');
        done.className = 'lead-out ' + (onDark ? '' : 'light ') + (r.ok ? 'ok' : 'no') + ' show';
        done.style.marginTop = '0';
        done.innerHTML = r.ok
          ? '<b>' + ICON_OK + 'Message sent</b>' +
            '<p>Thanks ' + first + ', we will get back to you promptly during business hours.</p>'
          : '<b>' + ICON_NO + (r.reason === 'none' ? 'Give us a call instead' : 'That did not go through') + '</b>' +
            '<p>' + failBody(r.reason).replace(/var\(--blue\)/g, 'var(--sky)') + '</p>';
        form.replaceWith(done);
        done.scrollIntoView({ block: 'center', behavior: reduced ? 'auto' : 'smooth' });
      });
    });
  });

  /* =========================================================
     MONTH
     The hero kicker names the current month. Stamped into the
     HTML at build time so it is right for a crawler, and
     corrected here so it stays right between rebuilds.
     ========================================================= */
  $$('[data-month]').forEach(function (el) {
    el.textContent = new Date().toLocaleString('en-US', { month: 'long' });
  });

  /* =========================================================
     HOUSECALL PRO BOOKING

     Every [data-book] is already an ordinary link to the booking page,
     so booking works with no script at all, with the script blocked, or
     if Housecall Pro is having a bad day.

     Their widget is loaded on the first click and never on a page view.
     That keeps a third party script we do not control off every visit,
     which matters here: a form service in the request path is what got
     this site flagged as malware once before, and the pages have just
     been tuned for speed. If the script loads, the booking form opens
     over the page. If it does not, the click falls through to the link.
     ========================================================= */
  (function () {
    var links = $$('[data-book]');
    if (!links.length) return;

    // The href IS book.housecallpro.com/book/<org>/<token>?v2=true, which
    // is exactly what their script builds, so the two cannot drift apart.
    var m = (links[0].getAttribute('href') || '').match(/\/book\/([^\/]+)\/([^\/?#]+)/);
    if (!m) return;

    var state = 'idle';
    var waiting = [];

    function ready() { return !!(window.HCPWidget && window.HCPWidget.openModal); }

    function load(cb) {
      if (state === 'ready') return cb(true);
      if (state === 'failed') return cb(false);
      waiting.push(cb);
      if (state === 'loading') return;
      state = 'loading';

      var done = false;
      function finish(ok) {
        if (done) return;
        done = true;
        state = ok ? 'ready' : 'failed';
        waiting.splice(0).forEach(function (f) { f(ok); });
      }

      var s = document.createElement('script');
      s.async = true;
      s.src = 'https://online-booking.housecallpro.com/script.js?token=' +
              encodeURIComponent(m[2]) + '&orgName=' + encodeURIComponent(m[1]);
      s.onload = function () { finish(ready()); };
      s.onerror = function () { finish(false); };
      // Their script can answer and still not define the widget, so do not
      // leave somebody looking at a dead button either way.
      setTimeout(function () { finish(ready()); }, 4000);
      document.head.appendChild(s);
    }

    links.forEach(function (a) {
      a.addEventListener('click', function (e) {
        if (state === 'failed') return;              // let the link do its job
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
        e.preventDefault();
        a.setAttribute('aria-busy', 'true');
        load(function (ok) {
          a.removeAttribute('aria-busy');
          if (ok) window.HCPWidget.openModal();
          else window.location.href = a.getAttribute('href');
        });
      });
    });
  })();

  /* =========================================================
     YEAR
     ========================================================= */
  $$('[data-year]').forEach(function (el) { el.textContent = new Date().getFullYear(); });
})();
