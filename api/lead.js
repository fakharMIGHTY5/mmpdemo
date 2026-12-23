/* Lead intake.
 *
 * The browser posts here, on our own domain, and this talks to Monday.
 * It is deliberately not the browser talking to Monday directly: that
 * would put the API token in the page source for anyone to read and
 * write to the board with, and it would put a third-party domain back
 * in the request path, which is what got the site flagged as malware
 * the last time a form service was wired in.
 *
 * Configure in the Vercel project's environment variables:
 *   MONDAY_TOKEN      an API token from Monday, Admin > API
 *   MONDAY_BOARD_ID   the number in the board's URL
 *   MONDAY_GROUP_ID   optional, the group to drop items into
 *   LEAD_WEBHOOK_URL  optional, also posts the raw lead here
 *   LEAD_SOURCE_IS_PLATFORM  optional, "0" stops the Lead Source column
 *                     naming the advertising platform and makes it always
 *                     say "Form Submission". See the note by sourceLabel.
 *
 * Column ids are read off the board by title at run time, so the address,
 * urgency and attribution columns fill themselves. Set MONDAY_COL_ADDRESS,
 * MONDAY_COL_URGENCY, MONDAY_COL_CAMPAIGN, MONDAY_COL_LEADSOURCE,
 * MONDAY_COL_PLATFORM, MONDAY_COL_AD, MONDAY_COL_LANDING or
 * MONDAY_COL_INQUIRY only to override that, for a column whose title the
 * matcher below does not recognise.
 *
 * Where the lead came from, after Josh's directive of 16 December 2026:
 * the campaign, the advert, the landing page and the click reference ride
 * in on the lead and are written into the item's update. They are not put
 * in the Details line, which is what somebody triages on and should stay
 * about the building and the problem.
 *
 * Spam, after Quennie reported six telemarketing submissions out of seven
 * in the week to 10 December:
 *   LEAD_BLOCK_WORDS    optional, comma separated. Anything here is treated
 *                       as spam on sight. Add to it in Vercel, no deploy.
 *   MONDAY_SPAM_GROUP_ID optional, the group flagged leads land in. Without
 *                       it they go to the normal group, prefixed.
 *   LEAD_SPAM_MODE      optional, "drop" to discard flagged leads instead of
 *                       filing them. Default is to file them, because a
 *                       wrongly flagged customer must never vanish.
 *
 * With nothing configured it answers 503 and says so, which is what
 * lets the page tell the visitor to call instead of pretending.
 */

const spam = require('./_spam.js');

const ORDER = [
  'name', 'phone', 'email', 'zip', 'address', 'area', 'path', 'service',
  'property', 'own', 'urgency', 'when', 'describe', 'message', 'source', 'page',
  /* Where the inquiry came from, in the order Josh asked for it on
     16 December 2026. Last, so the person picking the lead up reads who
     and what before they read which advert paid for it. */
  'leadsource', 'platform', 'campaign', 'adgroup', 'ad', 'campaignid',
  'clickref', 'referrer', 'landing', 'firstseen'
];

/* label() title-cases a key, which is right for most of them and wrong
   for every compound one. These are the exceptions. */
const LABELS = {
  leadsource: 'Lead source',
  platform:   'Advertising platform',
  campaign:   'Campaign name',
  adgroup:    'Ad group',
  ad:         'Advertisement',
  campaignid: 'Campaign ID',
  clickref:   'Click reference',
  landing:    'Original landing page',
  firstseen:  'First visit',
  referrer:   'Came from',
  zip:        'ZIP',
  page:       'Page they sent it from'
};

function clean(body) {
  const out = {};
  for (const k of Object.keys(body || {})) {
    // _elapsed is read by the spam scorer before this point and is not a
    // field of the lead, so it goes with the rest of the underscore keys.
    if (k === 'honey' || k.charAt(0) === '_') continue;
    const v = String(body[k] == null ? '' : body[k]).slice(0, 2000).trim();
    if (v) out[k] = v;
  }
  return out;
}

function label(k) {
  return LABELS[k] || (k.charAt(0).toUpperCase() + k.slice(1).replace(/[-_]/g, ' '));
}

function ordered(d) {
  return Object.keys(d).sort(function (a, b) {
    const ia = ORDER.indexOf(a), ib = ORDER.indexOf(b);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.localeCompare(b);
  });
}

/* A token pasted through a browser can pick up a newline, a non-breaking
   space or a zero-width character, and fetch then refuses the header with
   "cannot convert argument to a ByteString" rather than anything about
   the token. A JWT is only ever base64url and dots, so strip the rest. */
function headerSafe(v) {
  return String(v == null ? '' : v).replace(/[^\x21-\x7E]/g, '');
}

async function monday(token, query, variables) {
  const r = await fetch('https://api.monday.com/v2', {
    method: 'POST',
    headers: {
      Authorization: headerSafe(token),
      'Content-Type': 'application/json',
      'API-Version': '2024-10'
    },
    body: JSON.stringify({ query, variables })
  });
  const text = await r.text();
  let body;
  try { body = JSON.parse(text); } catch (e) { body = null; }
  // Monday answers 200 with an errors array when a mutation fails, so the
  // status code on its own means nothing.
  if (!r.ok || !body || body.errors || body.error_message) {
    const why = body && (body.error_message ||
      (body.errors && body.errors.map(function (e) { return e.message; }).join('; ')));
    throw new Error(why || ('Monday answered ' + r.status + ' ' + text.slice(0, 200)));
  }
  return body.data;
}

/* Column ids on MMP's Inquiries board, the one Quennie actually works
   from. She encodes every inquiry here by hand whatever the source, so
   the website is just another entry in "Source of Inquiry" rather than a
   parallel system. A board with different columns only needs these
   changed, and anything the board refuses is dropped rather than losing
   the lead, see the fallback below. */
const COL = {
  email:   process.env.MONDAY_COL_EMAIL   || 'email__1',
  phone:   process.env.MONDAY_COL_PHONE   || 'phone__1',
  zip:     process.env.MONDAY_COL_ZIP     || 'text3__1',
  city:    process.env.MONDAY_COL_CITY    || 'text1__1',
  state:   process.env.MONDAY_COL_STATE   || 'text2__1',
  date:    process.env.MONDAY_COL_DATE    || 'date4',
  source:  process.env.MONDAY_COL_SOURCE  || 'status',
  client:  process.env.MONDAY_COL_CLIENT  || 'status4__1',
  details: process.env.MONDAY_COL_DETAILS || 'text26__1'
};

/* Two columns Quennie asked for that we cannot name from here. Neither has
   a default: a guessed id is refused, and these are written AFTER the item
   exists precisely so that a wrong one costs nothing but itself. Set either
   in Vercel and it starts filling on the next lead, with no deploy.

   They go through change_simple_column_value rather than into create_item
   because it takes a plain string and Monday matches it to a label itself.
   That means the same code works whether "How soon do you want someone?"
   turns out to be a text column or the status column it looks like on the
   board, which is the one thing we could not check from outside. */
const EXTRA = ['urgency', 'address', 'campaign', 'leadsource', 'platform',
               'ad', 'landing', 'inquiry'];

const ENV_COL = {
  urgency:    process.env.MONDAY_COL_URGENCY    || '',
  address:    process.env.MONDAY_COL_ADDRESS    || '',
  campaign:   process.env.MONDAY_COL_CAMPAIGN   || '',
  /* The five Quennie added to the Inquiries board on 22 December 2026, so
     that her notification automation has somewhere to read them from. */
  leadsource: process.env.MONDAY_COL_LEADSOURCE || '',
  platform:   process.env.MONDAY_COL_PLATFORM   || '',
  ad:         process.env.MONDAY_COL_AD         || '',
  landing:    process.env.MONDAY_COL_LANDING    || '',
  inquiry:    process.env.MONDAY_COL_INQUIRY    || ''
};

/* Quennie's QA on 15 December found the address sitting in Details rather
   than in its own column. That was never a mapping bug: these two columns
   have no id we can guess from outside the board, so they waited on an
   environment variable nobody had set.

   Rather than keep waiting for an id, ask the board what its columns are
   called and match them by title. An explicit MONDAY_COL_* still wins, a
   title we do not recognise leaves the field in Details exactly as it is
   today, and the lookup runs once per cold start.

   Only titles are matched, never positions: a column someone drags
   somewhere else on the board keeps working. */
const TITLE_MATCH = {
  address: /^(street |property |service |job |site )?address\b|^address of/i,
  urgency: /how soon|urgen|priorit/i,
  /* Anchored on purpose. A loose /source|campaign/ would also match the
     board's "Source of Inquiry" status column, and writing a utm value
     into that would invent labels in Quennie's own taxonomy. This fills
     only a column she deliberately titles Campaign. */
  campaign: /^(ad |advert |advertising )?campaign( name)?$/i,

  /* Quennie's five, anchored for the same reason the campaign one is.
     "Lead source" must not swallow the existing "Source of Inquiry"
     status column, and "Ad" must not reach "Address". A title we do not
     recognise simply leaves that field in the update, as before. */
  leadsource: /^lead source$/i,
  platform:   /^(advertising |ad )?platform$/i,
  ad:         /^(individual )?(advertisement|advert|ad)( name)?$/i,
  landing:    /^(original |first )?landing page( url)?$/i,
  inquiry:    /^(date (and|&|and the) )?time of inquiry$|^inquiry (date|time)$/i
};

let discovered = null;

/* A status or dropdown column only accepts labels it already has, unless we
   ask Monday to invent one. Inventing one is how a board ends up with
   "ChatGPT Ads" sitting next to Quennie's own "chatGPT ads" and a report
   that counts them separately. So read the labels off the board and reuse
   hers whenever ours differs only in case or spacing. */
function labelsOf(col) {
  const out = {};
  let cfg;
  try { cfg = JSON.parse(col.settings_str || '{}'); } catch (e) { return out; }
  const labels = cfg && cfg.labels;
  if (!labels) return out;
  const list = Array.isArray(labels)
    ? labels.map(function (l) { return l && (l.name != null ? l.name : l); })
    : Object.keys(labels).map(function (k) { return labels[k]; });
  for (const name of list) {
    const t = String(name == null ? '' : name).trim();
    if (t) out[t.toLowerCase().replace(/\s+/g, ' ')] = t;
  }
  return out;
}

async function discover(token, board) {
  if (discovered) return discovered;
  let found, labels, kinds;
  try {
    const d = await monday(token,
      'query ($board: [ID!]) { boards (ids: $board) ' +
      '{ columns { id title type settings_str } } }',
      { board: [String(board)] });
    const cols = (d && d.boards && d.boards[0] && d.boards[0].columns) || [];
    found = {};
    labels = {};
    kinds = {};
    for (const key of Object.keys(TITLE_MATCH)) {
      const hit = cols.find(function (c) {
        return TITLE_MATCH[key].test(String(c.title || '').trim());
      });
      if (!hit) continue;
      found[key] = hit.id;
      kinds[hit.id] = String(hit.type || '');
      const known = labelsOf(hit);
      if (Object.keys(known).length) labels[hit.id] = known;
    }
    console.log('[lead] matched board columns by title:', JSON.stringify(found));
  } catch (e) {
    // Leave it unset so the next invocation tries again rather than
    // caching a failure for the life of the instance.
    console.warn('[lead] could not read the board columns:', e.message);
    return { col: {}, labels: {}, type: {} };
  }
  discovered = { col: found, labels: labels, type: kinds };
  return discovered;
}

/* "Form Submission" is one of her existing options. Nothing here invents a
   label: a new one would quietly widen a dropdown she reports on. */
const SOURCE = process.env.MONDAY_SOURCE_LABEL || 'Form Submission';
const CLIENT = process.env.MONDAY_CLIENT_LABEL || 'New';

function usPhone(raw) {
  const d = String(raw).replace(/[^0-9]/g, '');
  if (d.length === 10) return '+1' + d;
  if (d.length === 11 && d.charAt(0) === '1') return '+' + d;
  return String(raw);
}

function isWaitlist(d) {
  return String(d.path || '').toLowerCase() === 'waitlist';
}

/* One line for the Details column. The whole inquiry always goes on as an
   update underneath, so nothing here is ever the only copy.

   The cap is an argument because we cannot see the column's type from
   here: a Monday text column takes far less than a long text one, and
   guessing high and losing the whole item is worse than a short line.
   createItem tries LIMITS in order and keeps the first that is accepted.

   Order matters. Urgency and area go first so that a long description is
   what gets cut, never the thing someone triages on. */
const LIMITS = [1800, 500, 240];

function summary(d, cap, hasAddressCol) {
  if (isWaitlist(d)) {
    return ('OUTSIDE SERVICE AREA. Asked to be told when we cover ' +
            (d.zip || 'their area') + '.').slice(0, cap);
  }
  const bits = [];
  if (d.area) bits.push(d.area);
  if (d.urgency) bits.push(d.urgency);
  if (d.service) bits.push(d.service);
  // Once the address has a column of its own it is not repeated here, which
  // is what Quennie asked for. Without one it stays, because a lead with no
  // address anywhere on the item is worse than a duplicated line.
  if (d.address && !hasAddressCol) bits.push(d.address);
  if (d.message) bits.push(d.message);
  return (bits.join('. ') || 'Website inquiry').slice(0, cap);
}

/* Monday wants "2026-12-23 17:31:00" in UTC, not an ISO string with its
   T and its Z, and a text column reads better without them either. */
function stamp(iso) {
  const d = iso ? new Date(iso) : new Date();
  if (isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 19).replace('T', ' ');
}

/* "Need to change lead source to chatgpt ads where applicable", Quennie,
   23 December 2026. Where applicable is the whole instruction: a lead that
   arrived off an advert says which advert network, and a lead that did not
   still says "Form Submission", because that is the only field on the board
   that tells a web form from a phone call or a walk-in. Set
   LEAD_SOURCE_IS_PLATFORM=0 in Vercel to go back to the old behaviour. */
const AD_PLATFORM = /ads$|^paid$/i;

function sourceLabel(d, known) {
  if (String(process.env.LEAD_SOURCE_IS_PLATFORM || '') === '0') return SOURCE;
  const p = String(d.platform || '');
  if (!p || !AD_PLATFORM.test(p)) return SOURCE;

  /* Her board already carries a "chatGPT" label in this column. Reuse her
     spelling rather than adding a "ChatGPT Ads" beside it and splitting the
     reports, trying the name with and without the trailing "Ads". */
  if (known) {
    for (const t of [p, p.replace(/\s*ads$/i, '')]) {
      const hit = known[t.toLowerCase().replace(/\s+/g, ' ')];
      if (hit) return hit;
    }
  }
  return p;
}

/* An hour column holds {hour, minute} and no timezone, so unlike the date
   column, which Monday stores in UTC and renders to whoever is looking, we
   have to pick the clock ourselves. MMP is in Philadelphia and the board
   reads in Eastern, so this does too, DST and all. */
function easternHM(iso) {
  const d = iso ? new Date(iso) : new Date();
  if (isNaN(d.getTime())) return null;
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/New_York', hour12: false,
      hour: '2-digit', minute: '2-digit'
    }).formatToParts(d);
    const get = function (k) {
      const f = parts.find(function (x) { return x.type === k; });
      return f ? Number(f.value) : NaN;
    };
    let h = get('hour');
    const m = get('minute');
    if (h === 24) h = 0;
    if (isNaN(h) || isNaN(m)) return null;
    return { hour: h, minute: m };
  } catch (e) { return null; }
}

function extraValue(key, d) {
  if (key === 'inquiry') return stamp(d.received);
  return d[key] == null ? '' : String(d[key]);
}

/* create_item takes typed JSON per column, where change_simple_column_value
   took a plain string and let Monday work the type out. That convenience is
   why these columns were filled after the item was made, and why Quennie's
   notification arrived with them blank on 23 December 2026: an automation
   that fires on item creation reads the item as it was created, so anything
   written a moment later is not in the email no matter how right it looks
   on the board afterwards. So we have to say the types ourselves now. */
function typed(kind, v) {
  switch (kind) {
    case 'text':      return v;
    case 'color':
    case 'status':    return { label: v };
    case 'dropdown':  return { labels: [v] };
    case 'long_text': return { text: v };
    case 'link':      return { url: v, text: v };
    case 'email':     return { email: v, text: v };
    case 'date': {
      const part = v.split(' ');
      return part[1] ? { date: part[0], time: part[1] } : { date: part[0] };
    }
    /* Anything else, a type Monday adds next year, we do not know the
       shape of. Returning undefined keeps it out of create_item
       and hands it to the slower path instead, because one column we cannot
       spell must not cost the whole call. That is what it did cost on
       23 December 2026: "Time of Inquiry" is an hour column, which wants
       {hour, minute} and not a timestamp, and it took the address and all
       four advert fields down with it. */
    default:          return undefined;
  }
}

/* The attribution columns, ready to go into create_item alongside the rest.
   Returns {} when the board has none of them, which is the old behaviour. */
function extraColumnValues(d, colFor, byTitle) {
  const now = {}, later = {};
  const taken = {};
  /* Never reach a column create_item already fills. The board's "Lead
     Source" IS the status column holding "Form Submission", and overwriting
     that with a utm value would rewrite a field Quennie reports on. */
  for (const cid of Object.values(COL)) taken[cid] = true;

  for (const key of EXTRA) {
    const col = colFor(key);
    let val = extraValue(key, d);
    if (!col || !val || taken[col]) continue;
    taken[col] = true;

    const known = byTitle.labels && byTitle.labels[col];
    if (known) {
      const match = known[val.toLowerCase().replace(/\s+/g, ' ')];
      if (match) val = match;
    }
    const kind = (byTitle.type && byTitle.type[col]) || '';

    /* Time of Inquiry. Dropping this on 23 December 2026 left it empty,
       so it is spelled properly rather than skipped. */
    if (kind === 'hour') {
      const hm = easternHM(d.received);
      if (hm) now[col] = hm; else later[col] = val;
      continue;
    }

    const shaped = typed(kind, val);
    if (shaped === undefined) later[col] = val; else now[col] = shaped;
  }
  return { now: now, later: later };
}

function columnValues(d, cap, hasAddressCol, srcLabel) {
  const v = {};
  if (d.email) v[COL.email] = { email: d.email, text: d.email };
  if (d.phone) v[COL.phone] = { phone: usPhone(d.phone), countryShortName: 'US' };
  if (d.zip) v[COL.zip] = String(d.zip);
  if (d.city) v[COL.city] = String(d.city);
  if (d.state) v[COL.state] = String(d.state);
  /* Date AND time. Quennie's notification reads this column, and with no
     time set it renders "22 December 2026 at" and then stops, which is
     what her 22 December screenshot shows. Monday keeps the value in UTC
     and shows it in the reader's own timezone. */
  v[COL.date] = {
    date: new Date().toISOString().slice(0, 10),
    time: new Date().toISOString().slice(11, 19)
  };
  v[COL.source] = { label: srcLabel || SOURCE };
  v[COL.client] = { label: CLIENT };
  v[COL.details] = summary(d, cap, hasAddressCol);
  return v;
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, error: 'Use POST' });
  }

  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = {}; } }

  // A bot that fills every field it finds trips the hidden one. Answer
  // normally so it learns nothing.
  if (body && body.honey) return res.status(200).json({ ok: true });

  const data = clean(body);
  if (!data.phone && !data.email) {
    return res.status(400).json({ ok: false, error: 'A phone number or email is needed.' });
  }
  data.page = (req.headers && req.headers.referer) || '';
  data.received = new Date().toISOString();

  /* Scored on the submitted values plus the timing, which clean() strips.
     Nothing here answers differently to the sender: a tout that is told it
     was blocked rewrites the message and sends it again. */
  const verdict = spam.score(Object.assign({}, data, {
    _elapsed: body && body._elapsed,
    consent: body && body.consent
  }));
  if (verdict.spam) {
    console.warn('[lead] flagged as spam (' + verdict.score + '):',
      verdict.reasons.join(' | '), '| lead:', JSON.stringify(data));
    if (String(process.env.LEAD_SPAM_MODE || '').toLowerCase() === 'drop') {
      return res.status(200).json({ ok: true });
    }
  }

  /* Two diagnostics on the response. The board cannot tell us which path a
     lead took, because a column filled a second after the item was made
     looks identical to one filled with it, and that difference is the whole
     reason Quennie's notification arrived empty. Headers, so nothing the
     page reads changes: x-lead-build says which commit answered, and
     x-lead-columns says whether the attribution went in with create_item
     ("create") or had to be written afterwards ("after"). */
  const build = String(process.env.VERCEL_GIT_COMMIT_SHA || 'local').slice(0, 7);
  res.setHeader('x-lead-build', build);
  let columnPath = 'none';
  let whyRefused = '';

  const token = process.env.MONDAY_TOKEN;
  const board = process.env.MONDAY_BOARD_ID;
  const group = process.env.MONDAY_GROUP_ID;
  const hook = process.env.LEAD_WEBHOOK_URL;

  if (!token || !board) {
    if (!hook) {
      console.warn('[lead] nothing configured, lead not stored:', JSON.stringify(data));
      return res.status(503).json({ ok: false, error: 'Lead delivery is not configured yet.' });
    }
  }

  try {
    if (token && board) {
      // Her board is named by person, with the ZIP in its own column, so
      // the title is just the name rather than name plus bracket.
      const title = (verdict.spam ? '[SPAM?] ' : '') +
        (data.name || data.email || data.phone);

      /* A flagged lead is filed, not dropped. If a spam group is configured
         it goes there and Quennie's real list stays clean; if it is not, it
         still reaches the board carrying its prefix, because the one thing
         that must not happen is a real customer disappearing on a rule we
         wrote on a Monday afternoon. */
      const into = (verdict.spam && process.env.MONDAY_SPAM_GROUP_ID)
        || group || null;

      /* Ask the board for its column ids before the item is made, so the
         Details line knows whether the address is about to get a column
         of its own. A failure here returns {} and changes nothing. */
      const byTitle = await discover(token, board);
      const colFor = function (key) {
        return ENV_COL[key] || (byTitle.col && byTitle.col[key]) || '';
      };
      const addressCol = colFor('address');
      const WITH_COLS =
        'mutation ($board: ID!, $group: String, $name: String!, $cols: JSON) {' +
        '  create_item (board_id: $board, group_id: $group, item_name: $name,' +
        '               column_values: $cols, create_labels_if_missing: true) { id }' +
        '}';

      /* Everything in one call, so the item is complete the moment it
         exists and an automation watching for new items sees a whole lead.

         Longest Details line first, then shorter ones. A column that will
         not take 1800 characters takes 500, and the lead keeps its email,
         phone, ZIP and date either way. If the attribution columns are what
         the board objects to, we drop those and keep the lead, filling them
         immediately afterwards the old way: the notification loses them but
         the board does not. Only when every one of those is refused does it
         fall back to a bare item, because a renamed column should cost us
         the tidy fields and never the lead itself. */
      /* The Lead Source column is the one create_item fills, and colFor
         finds it under the title Quennie gave it, so its labels are known. */
      const srcLabel = sourceLabel(
        data, byTitle.labels && byTitle.labels[colFor('leadsource')]);

      const split = extraColumnValues(data, colFor, byTitle);
      const extras = split.now;

      let made = null, lastErr = null, extrasLanded = false;
      const attempts = [];
      if (Object.keys(extras).length) {
        for (const cap of LIMITS) attempts.push({ cap: cap, extras: true });
      }
      for (const cap of LIMITS) attempts.push({ cap: cap, extras: false });

      for (const a of attempts) {
        try {
          const cols = Object.assign(
            columnValues(data, a.cap, !!addressCol, srcLabel),
            a.extras ? extras : {});
          made = await monday(token, WITH_COLS, {
            board: String(board), group: into, name: title,
            cols: JSON.stringify(cols)
          });
          extrasLanded = a.extras;
          columnPath = a.extras ? 'create' : 'after';
          break;
        } catch (e) {
          lastErr = e;
          if (!whyRefused) whyRefused = String(e.message || '').replace(/[^\x20-\x7E]/g, ' ');
          console.warn('[lead] create refused at ' + a.cap + ' chars' +
            (a.extras ? ' with attribution' : '') + ':', e.message);
        }
      }
      if (!made) {
        console.warn('[lead] column mapping refused, falling back to name only:',
          lastErr && lastErr.message);
        made = await monday(token,
          'mutation ($board: ID!, $group: String, $name: String!) {' +
          '  create_item (board_id: $board, group_id: $group, item_name: $name) { id }' +
          '}',
          { board: String(board), group: into, name: title });
      }

      const id = made && made.create_item && made.create_item.id;
      if (!id) throw new Error('Monday did not return an item id.');

      /* Only reached when the board refused the attribution columns above.
         change_simple_column_value takes a plain string and lets Monday work
         the type out, so it still fills them whatever they turn out to be.
         Each in its own try: a column id that is wrong or renamed loses that
         one field and nothing else. The item and the update are already safe. */
      /* Always the deferred ones; the rest only if create_item refused them. */
      const rescue = Object.assign({}, split.later, extrasLanded ? {} : extras);
      for (const col of Object.keys(rescue)) {
        const v = rescue[col];
        const val = typeof v === 'string' ? v
          : (v.label || v.text || v.url || (v.labels && v.labels[0]) ||
             (v.date ? (v.date + (v.time ? ' ' + v.time : '')) : ''));
        if (!val) continue;
        try {
          await monday(token,
            'mutation ($board: ID!, $item: ID!, $col: String!, $val: String!) {' +
            '  change_simple_column_value (board_id: $board, item_id: $item,' +
            '      column_id: $col, value: $val, create_labels_if_missing: true) { id }' +
            '}',
            { board: String(board), item: String(id), col: col, val: val });
        } catch (e) {
          console.warn('[lead] could not write ' + col + ':', e.message);
        }
      }

      const lines = ordered(data).map(function (k) {
        return '*' + label(k) + ':* ' + data[k];
      }).join('\n');

      const head = verdict.spam
        ? ('FLAGGED AS SPAM, score ' + verdict.score + '. Nothing was deleted, ' +
           'check it before you bin it.\n\nWhy: ' + verdict.reasons.join('; ') + '\n')
        : 'New inquiry from the website.';

      await monday(token,
        'mutation ($item: ID!, $body: String!) {' +
        '  create_update (item_id: $item, body: $body) { id }' +
        '}',
        { item: String(id), body: head + '\n\n' + lines });
    }

    if (hook) {
      const r = await fetch(hook, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      });
      if (!r.ok && !(token && board)) throw new Error('Webhook answered ' + r.status);
    }

    res.setHeader('x-lead-columns', columnPath);
    if (whyRefused) res.setHeader('x-lead-why', whyRefused.slice(0, 180));
    return res.status(200).json({ ok: true });
  } catch (err) {
    // Log the whole lead, so a delivery failure is recoverable from the
    // Vercel logs rather than simply lost.
    console.error('[lead] could not deliver:', err && err.message,
      '| lead:', JSON.stringify(data));
    return res.status(502).json({ ok: false, error: 'Could not deliver the message.' });
  }
};
