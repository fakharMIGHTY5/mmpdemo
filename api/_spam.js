/* Spam scoring for the lead form.
 *
 * Quennie reported six telemarketing submissions out of seven in one week
 * (10 December) and asked whether we could block keywords: traffic,
 * partner, taxes, remove negative, reviews.
 *
 * A flat keyword block on that list would throw away real work. "I found
 * you through your reviews" is how a homeowner opens, and the form sits on
 * a site about water: "the basement takes on water when there is heavy
 * traffic on the street" is a sentence someone will write. A false negative
 * costs Quennie thirty seconds. A false positive costs MMP a job. So this
 * scores rather than matches, and weighs the pitch against the plumbing.
 *
 * Nothing is ever deleted. Over the threshold the lead still reaches the
 * board, prefixed and dropped in a separate group if one is configured, with
 * the rules that fired written onto it so the list can be tuned from real
 * traffic rather than guesses.
 *
 * A file under /api whose name starts with an underscore is not routed by
 * Vercel, so this is a module and not an endpoint.
 */

/* The free-text a human fills in. Checked together: a pitch that keeps the
   message clean but puts the URL in the name field is still a pitch. */
const TEXT_FIELDS = ['name', 'message', 'describe', 'say', 'service', 'address', 'area'];

/* Unambiguous. Nobody with a damp basement writes any of these. */
const STRONG = [
  // search and web touting
  'seo', 'search engine optimi', 'backlink', 'back link', 'link building',
  'guest post', 'guest article', 'rank your', 'ranking on google',
  'first page of google', 'top of google', 'increase your traffic',
  'boost your traffic', 'website traffic', 'organic traffic', 'web traffic',
  'drive traffic', 'more traffic to your', 'domain authority', 'da pa',
  'google my business ranking', 'gmb ranking',
  // review manipulation
  'remove negative', 'remove bad review', 'delete negative', 'delete bad review',
  'review removal', 'buy reviews', 'purchase reviews', 'positive reviews for',
  'reputation management', '5 star reviews', 'five star reviews',
  // web and app touting
  'web design services', 'website redesign', 'redesign your website',
  'mobile app development', 'app development services', 'wordpress development',
  'hire developers', 'dedicated developers', 'offshore team', 'offshore developers',
  'white label', 'digital marketing services', 'social media marketing',
  // money
  'tax credit', 'tax refund', 'employee retention credit', 'erc refund',
  'merchant cash advance', 'business loan', 'working capital', 'business funding',
  'business grant', 'cryptocurrency', 'bitcoin', 'forex', 'investment opportunity',
  'guaranteed returns',
  // b2b touting
  'business partnership', 'partnership opportunity', 'partner with us',
  'collaboration opportunity', 'b2b leads', 'lead generation service',
  'cold calling service', 'virtual assistant service', 'outsourcing service',
  'data entry service', 'bpo service',
  // mail shape
  'unsubscribe', 'opt out of these', 'dear sir or madam', 'dear sir/madam',
  'to whom it may concern', 'limited time offer', 'act now', 'risk free trial',
  'no obligation quote for your website'
];

/* Suggestive but survivable on their own. Two of these together, or one of
   these with no sign of an actual building, is what tips a submission over. */
const WEAK = [
  'marketing', 'advertis', 'campaign', 'leads for your', 'grow your business',
  'increase sales', 'boost your sales', 'our agency', 'our company provides',
  'we specialize in', 'we specialise in', 'i came across your website',
  'i was browsing your', 'noticed your website', 'your website is',
  'free consultation for your', 'proposal', 'portfolio', 'case studies we',
  'affordable price', 'competitive rate', 'interested in your services as a'
];

/* The job. A message carrying these is about a building, and a building is
   not a sales pitch, so each one pulls the score back down. This is what
   lets "reviews" and "traffic" stay out of the block list without cost. */
const REAL = [
  'mold', 'mould', 'leak', 'water', 'damp', 'wet', 'moisture', 'humid',
  'basement', 'crawl space', 'crawlspace', 'foundation', 'stucco', 'masonry',
  'brick', 'pointing', 'drain', 'sump', 'gutter', 'downspout', 'roof',
  'ceiling', 'wall', 'floor', 'window', 'door', 'chimney', 'deck', 'patio',
  'crack', 'stain', 'bubbl', 'peel', 'flake', 'efflorescence', 'musty',
  'smell', 'odor', 'odour', 'flood', 'burst', 'pipe', 'drip', 'seep',
  'inspect', 'estimate', 'quote for', 'assessment', 'remediation',
  'restoration', 'insurance claim', 'adjuster', 'realtor', 'settlement',
  'rental', 'tenant', 'landlord', 'condo', 'row home', 'rowhome', 'twin',
  'bathroom', 'kitchen', 'laundry', 'attic', 'garage', 'porch', 'shower',
  'rain', 'storm', 'snow', 'ice', 'freeze', 'froze',
  /* Commercial inquiries read closest to a pitch: a property manager
     writing about a portfolio uses the same register a tout does. These
     are the words that tell the two apart. */
  'property', 'properties', 'building', 'buildings', 'portfolio', 'units',
  'apartment', 'hotel', 'office', 'retail', 'warehouse', 'hoa', 'board',
  'facilities', 'maintenance plan', 'service plan', 'preventive',
  'square feet', 'sq ft', 'address is', 'built in 19', 'built in 20'
];

const URL_RE = /(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|net|org|io|co|ru|cn|info|biz|xyz|top|online|site)\b)/i;
const TAG_RE = /<\/?[a-z][\s\S]*>|\[url[=\]]|\[\/?link\]/i;
const NONLATIN_RE = /[Ѐ-ӿ؀-ۿ一-鿿぀-ヿ가-힯]/;

function has(hay, needles) {
  const out = [];
  for (const n of needles) if (hay.indexOf(n) !== -1) out.push(n);
  return out;
}

/* Words Quennie can add herself in Vercel, no deploy. Comma separated.
   These are treated as strong, because somebody added them on purpose
   after reading an actual submission. */
function extraWords() {
  return String(process.env.LEAD_BLOCK_WORDS || '')
    .split(',')
    .map(function (w) { return w.trim().toLowerCase(); })
    .filter(function (w) { return w.length > 2; });
}

function fakePhone(raw) {
  const d = String(raw || '').replace(/[^0-9]/g, '');
  if (!d) return false;
  if (/^(\d)\1+$/.test(d)) return true;                 // 0000000000
  if (d.indexOf('1234567') !== -1) return true;          // keyboard walk
  if (d.length >= 10 && /^(555)/.test(d.slice(-10))) return true;
  return false;
}

/* THRESHOLD is the line. Weights are set so that one unambiguous pitch
   phrase crosses it alone, and nothing else does without help. */
const THRESHOLD = 100;

function score(data) {
  const d = data || {};
  const parts = [];
  for (const f of TEXT_FIELDS) if (d[f]) parts.push(String(d[f]));
  const text = parts.join(' \n ').toLowerCase();
  const all = (text + ' ' + String(d.email || '') + ' ' + String(d.phone || '')).toLowerCase();

  let n = 0;
  const why = [];
  const hit = function (points, reason) { n += points; why.push(reason); };

  const strong = has(text, STRONG);
  if (strong.length) hit(100 + 20 * (strong.length - 1), 'pitch phrase: ' + strong.slice(0, 4).join(', '));

  const extra = has(all, extraWords());
  if (extra.length) hit(100, 'blocked word: ' + extra.join(', '));

  const weak = has(text, WEAK);
  if (weak.length) hit(35 * Math.min(weak.length, 3), 'sales wording: ' + weak.slice(0, 3).join(', '));

  // A homeowner describing a leak does not paste a link.
  if (URL_RE.test(text)) hit(85, 'a link in the message');
  if (TAG_RE.test(text)) hit(90, 'markup in the message');
  if (NONLATIN_RE.test(text)) hit(90, 'non-Latin script');

  if (fakePhone(d.phone)) hit(60, 'placeholder phone number');

  /* Filled impossibly fast, or posted with no page behind it at all. _t is
     stamped when the page loads; a direct POST to the endpoint has neither
     that nor the consent box the form requires. */
  const ms = Number(d._elapsed || 0);
  if (ms > 0 && ms < 2500) hit(55, 'submitted in ' + ms + 'ms');
  if (!d._elapsed && !d.consent && !d.say) hit(70, 'posted without loading the form');

  // Everything above describes a pitch. This describes a building.
  const real = has(text, REAL);
  if (real.length) {
    const back = Math.min(90, 30 * real.length);
    n -= back;
    why.push('mentions the actual work (' + real.slice(0, 4).join(', ') + '), -' + back);
  }

  if (n < 0) n = 0;
  return { score: n, spam: n >= THRESHOLD, reasons: why };
}

module.exports = { score: score, THRESHOLD: THRESHOLD };
