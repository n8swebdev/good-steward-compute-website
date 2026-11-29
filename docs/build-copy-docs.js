// Builds the website copy decks (full and lean) as Word documents.
const fs = require('fs');
const {
  Document, Packer, Paragraph, TextRun, HeadingLevel, AlignmentType, LevelFormat,
  BorderStyle, PageBreak, LineRuleType, Footer, PageNumber, TabStopType,
} = require('docx');

const NAVY = '0F193C', GOLD = 'A77A0E', SOFT = '5A6275', FONT = 'Arial';

// "Plain *emphasis* plain" → runs; emphasis renders gold italic, as on the site.
const runs = (text, base = {}) => text.split(/(\*[^*]+\*)/).filter(Boolean).map(t =>
  t.startsWith('*') ? new TextRun({ ...base, text: t.slice(1, -1), italics: true, color: GOLD })
                    : new TextRun({ ...base, text: t }));

const out = [];
const H1 = (t) => out.push(new Paragraph({ heading: HeadingLevel.HEADING_1, children: runs(t) }));
const H2 = (t) => out.push(new Paragraph({ heading: HeadingLevel.HEADING_2, children: runs(t) }));
const H3 = (t) => out.push(new Paragraph({ heading: HeadingLevel.HEADING_3, children: runs(t) }));
const P = (t, o = {}) => out.push(new Paragraph({ spacing: { after: 140 }, children: runs(t, o) }));
const NOTE = (t) => out.push(new Paragraph({ spacing: { after: 140 }, children: runs(t, { color: SOFT, size: 19, italics: true }) }));
// A labelled line: small caps label, then the copy.
const KV = (k, v, keep = false) => out.push(new Paragraph({ keepNext: keep, spacing: { after: 100 }, children: [
  new TextRun({ text: k.toUpperCase() + '   ', bold: true, size: 16, color: GOLD, characterSpacing: 20 }), ...runs(v)] }));
const BUL = (items) => items.forEach(t => out.push(new Paragraph({ numbering: { reference: 'b', level: 0 }, spacing: { after: 60 }, children: runs(t) })));
const NUM = (items, ref) => items.forEach(t => out.push(new Paragraph({ numbering: { reference: ref, level: 0 }, spacing: { after: 80 }, children: runs(t) })));
const RULE = () => out.push(new Paragraph({ spacing: { before: 120, after: 200 }, border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: 'D9D2C3', space: 1 } }, children: [] }));
const BREAK = () => out.push(new Paragraph({ children: [new PageBreak()] }));

/* ------------------------------------------------------------------ */
function cover(version) {
  out.push(new Paragraph({ spacing: { before: 2400, after: 120 }, children: [new TextRun({ text: 'GOOD STEWARD COMPUTE', bold: true, size: 18, color: GOLD, characterSpacing: 60 })] }));
  out.push(new Paragraph({ spacing: { after: 120 }, children: [new TextRun({ text: 'Website copy', bold: true, size: 64, color: NAVY })] }));
  out.push(new Paragraph({ spacing: { after: 480 }, children: [new TextRun({ text: version === 'full' ? 'Full version' : 'Lean version', italics: true, size: 40, color: GOLD })] }));
  KV('Contents', 'The Journey (journey.html) and the Gridline page (index.html)');
  KV('Build', version === 'full' ? 'v21, package good-steward-compute-tinyhost-v21-full' : 'v21, package good-steward-compute-tinyhost-v21-lean');
  KV('Date', '12 October 2026');
  RULE();
  P('This document holds every line of copy a visitor reads on the site, in the order they meet it. Headings such as “Scene” or “Section” are for orientation only and do not appear on the site.');
  P('Words in *gold italic* are shown in the gold serif italic on the site. On-screen labels and buttons are shown as they are written; some appear in capitals on the site.');
  if (version === 'lean') P('The Journey is the same in both versions. Only the Gridline page differs. A summary of what changed from the full version is at the end.');
  else P('The Journey is the same in both versions. Only the Gridline page differs.');
  BREAK();
}

/* ------------------------------------------------------------------ */
function journey() {
  H1('Part 1 · The Journey');
  NOTE('A 92-second film that plays on its own. Visitors can pause, scroll to move through it at their own pace, or let it run; at the end it hands over to the Gridline page.');

  H2('Loading screen');
  KV('Eyebrow', 'Good Steward Compute');
  KV('Counter', '00 to 99%, then 100 as the film begins');
  KV('Status lines', 'Shown in turn while it loads:');
  BUL(['Modelling the watershed', 'Spinning up the runner', 'Surveying the corridor', 'Checking thermal headroom', 'Following the current', 'Walking the site']);

  H2('Interface');
  KV('Navigation', 'Good Steward Compute · Gridline · Start a conversation (Contact on phones)');
  KV('Sound button', 'A round icon with a gently moving waveform that pings gold a few times after the film starts; on desktop the word Sound sits beside it');
  KV('Player', 'Play / Pause');
  KV('Hint', 'Click anywhere to pause · scroll to explore');

  H2('Scenes');
  NOTE('Times are for the film playing on its own. The headline types in first; the second line follows after a short pause.');
  const scenes = [
    ['01 · Source', '0–10 s', 'River, water molecule', 'We start where *the power starts.*', 'Long before anyone breaks ground.', ['H₂O']],
    ['02 · Head', '10–19 s', 'Reservoir and dam', 'Generations built this system. *We treat it that way.*', null, []],
    ['03 · Generation', '19–31 s', 'Inside the turbine', 'We learned the grid *from the inside.*', 'First as the load. Now as its stewards.', ['Runner · rpm (live counter)']],
    ['04 · Transmission', '31–45 s', 'Power lines across the state', 'Power crosses a state *in an instant.*', 'Connecting to it shouldn’t take years.', ['Mile 000 (live counter)']],
    ['05 · Latent capacity', '45–57 s', 'The grid map, nodes lighting up', 'Every grid holds capacity *no one is using.*', 'We find it.', ['Node 07 · 18.4 MW headroom']],
    ['06 · Substation', '57–65 s', 'Substation', 'We fit the load to the grid, *not the grid to the load.*', null, ['345 → 34.5 kV']],
    ['Interstitial', '65–68 s', 'Travelling inside the current', null, null, []],
    ['07 · Site', '68–80 s', 'Open field and data center', 'Your project, *where it belongs.*', null, ['Site 01 · Proposed · 18 MW']],
    ['Finale', '80–92 s', 'Rising back up to the grid map', null, null, ['Site 01 · Node 07 · 18 MW']],
  ];
  for (const [name, t, what, h, say, labels] of scenes) {
    H3(`${name}   ·   ${t}`);
    const lines = [['On screen', what], ['Headline', h || '(no text)']];
    if (say) lines.push(['Second line', say]);
    if (labels.length) lines.push(['Label in scene', labels.join(' · ')]);
    lines.forEach(([k, v], i) => KV(k, v, i < lines.length - 1));
  }
  KV('Closing quote', 'We spent a decade learning how to make a large load *one that a grid can welcome.*');

  H2('Final frame');
  NOTE('The last frame of the film matches the top of the Gridline page exactly, so the hand-over is seamless.');
  KV('Eyebrow', 'Program · Preliminary brief');
  KV('Title', 'Gridline');
  KV('Lede', 'Up to several hundred megawatts of latent capacity, onboarded in sub-20 MW increments over weeks to months.');
  KV('Figures', 'Identified: Several hundred MW · Per position: < 20 MW · To onboard: Weeks–months · Across: Several states');
  KV('Buttons', 'Explore Gridline (The program in detail) · Start a conversation');
  KV('Link', '↺ Replay the journey');
  KV('Hand-over', 'A gold ring counts down, the sound fades, and the Gridline page takes over.');
  BREAK();
}

/* ------------------------------------------------------------------ */
function heroAndNav() {
  H2('Navigation');
  KV('Links', 'Good Steward Compute · The Journey · Gridline · Start a conversation (Contact on phones)');
  H2('Hero');
  NOTE('Over the live grid map. Identical to the last frame of the Journey.');
  KV('Eyebrow', 'Program · Preliminary brief');
  KV('Title', 'Gridline');
  KV('Lede', 'Up to several hundred megawatts of latent capacity, onboarded in sub-20 MW increments over weeks to months.');
  KV('Figures', 'Identified: Several hundred MW · Per position: < 20 MW · To onboard: Weeks–months · Across: Several states');
  KV('Buttons', 'Watch the journey (92 s · river to rack) · Start a conversation');
  KV('Cue', 'Scroll');
}

function section(n, label, headline) {
  H2(`${n} · ${label}`);
  KV('Headline', headline);
}

function contactForm() {
  H3('Contact form');
  KV('Eyebrow', 'Start a conversation');
  KV('Heading', 'Tell us about your project. *We’ll show you where it belongs.*');
  KV('Fields', 'Name, Organisation and Work email (required) · Role (optional)');
  KV('Which best describes you (required)', 'Developer or operator · Hyperscaler or enterprise · Capital partner · Utility or grid operator · Community or public official · Something else');
  KV('Load you’re planning', 'Under 5 MW · 5–20 MW (tagged Gridline) · 20–100 MW · 100 MW + · Not sure yet');
  KV('Hint', 'Fast-track positions are sub-20 MW; larger loads call for a longer implementation strategy.');
  KV('Timeline to energize', 'Within 6 months · 6–12 months · 12 months + · Exploring');
  KV('More fields', 'States or regions (optional, e.g. Pennsylvania, Ohio, flexible) · Phone (optional)');
  KV('Message', 'Optional. Placeholder: Sites you’re weighing, constraints you’ve hit, questions about the Standard…');
  KV('Consent (required)', 'Good Steward Compute may contact me about Gridline. Commercial detail is shared only under mutual NDA.');
  KV('Button', 'Send to our team →');
  KV('Beside button', 'Used only to respond to you. No mailing lists.');
  H3('After sending');
  KV('Label', 'Received');
  KV('Heading', 'Thank you, [first name]. *We’ll be in touch soon.*');
  KV('Body', 'Our team is reviewing your message now. Have a great day!');
    H3('Thank-you email to the visitor');
  KV('From', 'Good Steward Compute <noreply@goodstewardcompute.com>');
  KV('Subject', 'Thank you for your submission');
  KV('Heading', '[First name], thank you for your submission.');
  KV('Gold line', '*Our team is reviewing your message now and will be in touch soon.*');
  KV('Body', 'Have a great day!');
  KV('Button', 'Watch the journey →');
  KV('Footer', 'You are receiving this because this address was used on the contact form at goodstewardcompute.com. If that wasn’t you, you can ignore this email. © 2026 Good Steward Compute');
H3('Messages');
  KV('While sending', 'Sending…');
  KV('Field prompts', 'Please tell us your name. · Please tell us your organisation. · Please enter a valid email address. · Please choose the closest fit. · Please confirm we may contact you.');
  KV('Form errors', 'A few details need another look. · We couldn’t send your message just now. Please try again in a few minutes. · We couldn’t reach our server just now. Please check your connection and try again.');
}

const FINE = 'This describes a program. It is not a contract or an offer, nothing binds either party until both have signed an agreement that says it does, and none of it is legal, regulatory or financial advice. Every position remains subject to the grid operator’s tariff, study process and approval, and to the requirements of the host utility and the relevant state and local authorities. Capacity, terms and timelines are set out under the mutual NDA and will change as the program develops.';

function footer(links) {
  H2('Footer');
  KV('Tagline', 'Finding latent capacity on the grid, and placing load where the grid has room for it.');
  KV('Gridline links', links);
  KV('Explore links', 'The journey (with a play arrow) · Contact · LinkedIn ↗ (opens linkedin.com/company/good-steward-compute) · Back to top ↑');
  KV('Legal text', FINE);
  KV('Base line', '© 2026 Good Steward Compute · Preliminary brief · v1.0');
  H2('Page details (search and sharing)');
  KV('Page title', 'Good Steward Compute — Gridline');
  KV('Search description', 'Gridline: up to several hundred megawatts of latent capacity across several states, onboarded in sub-20 MW increments over weeks to months, for inference developers who intend to be good stewards.');
  KV('Share preview', 'Good Steward Compute — Gridline. Identified latent capacity, in sub-20 MW positions, held to the Good Steward Standard.');
}

/* ------------------------------------------------------------------ */
function gridlineFull() {
  H1('Part 2 · Gridline page (full version)');
  heroAndNav();

  section('01', 'The constraint', 'Every other input can be procured on a schedule. *The grid connection can’t.*');
  P('Capital closes when you decide it closes. Land transfers on a date certain. Silicon arrives when the purchase order says it arrives. The grid connection answers to neither your calendar nor your capital, and finding a site that can take your load is its own slow search: one application, one study, one answer at a time.');
  KV('Critical path', 'Capital: On your date · Land: On your date · Silicon: On your date · Grid connection: On the grid’s date');
  H3('Panel: We invert the problem');
  KV('The usual way', 'Years: Find a site → Apply → Queue → Study → Answer');
  KV('Gridline', 'Weeks to months: Found first → Placed');
  P('A decade of modelling grid behaviour lets us locate latent capacity before the application is written, and we know what an operator wants from an ideal client. We work both sides of the table toward the outcome that is best for both.');

  section('02', 'Who we are', 'The accused, *and the engineer.*');
  KV('Quote above', '“We have been the load everyone complains about.”');
  P('For more than a decade we were public enemy number one: Bitcoin miners, the load blamed first when a rate case is filed, a community objects or a hearing is called. For that same decade we were engineering the opposite: net-positive systems that let a large load genuinely complement the grid it draws from.');
  P('We are system engineers. We started with the load, learned the grid from the inside, and spent years of operating discipline becoming its stewards. Grid-side advisory is slow to parse; developer-side advisors tell you what you want to hear. We have sat on both sides of the table, and we know what works for each.');
  KV('Graphic', 'The load → The grid → The steward');

  section('03', 'What we hold', 'A position, *not a promise.*');
  P('Latent capacity distributed strategically across several states. Each increment is a pre-qualified place in an expedited interconnection process with a major regional grid operator: identified, prepared, submitted and shepherded to energization.');
  KV('Built for', 'Inference developers who intend to be good stewards of the communities their sites sit in.');
  H3('Graphic: Where a load lands, by size');
  BUL(['Gridline positions: Under 20 MW', 'Local headroom', 'System-level: Multi-year studies · large-load tariffs', 'Marker: The boundary varies by node', 'Axis: 0 · 20 MW · Load size →']);
  H3('Cards');
  KV('i · Why sub-20 MW', 'Absorbed by local capacity. The ceiling sits deliberately beneath the boundary at which a load becomes a system-level problem.');
  KV('ii', 'Served by a single substation upgrade. Infrastructure already built and paid for does most of the work.');
  KV('iii', 'Curtailed in extreme events. Without becoming a reliability event, which is what makes an operator willing to move it quickly.');
  KV('Note', 'Positions across several states give you speed a single campus cannot.');

  section('04', 'How positions are found', 'We model the grid *the way an operator does.*');
  P('Our strength is reading a grid closely enough to find the capacity inside it, then placing load so the system runs better for having it. How a node behaves across a day, a season and a storm. Which constraints bind and which are soft. Where fifteen megawatts is absorbed, and what lets that load strengthen the system as a whole.');
  KV('Where latent capacity lives', '');
  BUL(['Substations with thermal headroom', 'Circuits that can carry more than they deliver today', 'Nodes where the right load improves local conditions']);
  KV('Pull quote', '*Get the place, the shape and the behaviour right, and a load becomes something an operator wants.*');
  H3('What makes a load complement a grid');
  NUM(['Sits where capacity already exists. On infrastructure already built and paid for.', 'Flexes when it matters. Absorbs surplus, and steps aside in the most extreme conditions.', 'Has the right shape. High utilisation without a coincident peak.', 'Improves local conditions. Rather than straining them.', 'Exports no costs. To the people who were there first.'], 'props');
  H3('Chart: The right shape · a summer peak day');
  KV('Chart title', 'Running flat out, *stepping aside at the peak.*');
  KV('Legend', 'System demand · Flexible load · Inflexible');
  KV('Curtailed', '4 h, on the system’s peak day, only while demand is within 2% of peak');
  KV('Drawn at the peak', '10%, of capacity, against 95% for the same load run inflexibly');
  KV('Energy kept', '84%, of a normal day’s output, on the hardest day of the year');
  KV('Across a year', '~44 h, at 0.5% curtailment, the rate at which US grids could absorb ~98 GW of new load (footnote 1)');
  KV('Source note', 'System shape: mean of the 20 highest summer-weekday peak days in PJM East hourly load, 2012–2018, each normalised to its own peak. Flexible load modelled at a 95% baseline, curtailed to 10% while the system is within 2% of its daily peak. (1) Norris et al., Rethinking Load Growth, Duke Nicholas Institute, 2025. Indicative, pending site-specific engineering.');

  section('05', 'Our commitments', 'The Good Steward *Standard.*');
  P('Eight commitments, written down before you commit capital. The Standard formalises what the grid operator already requires of every large load it serves on an expedited basis, and makes each requirement testable and enforceable, so you know exactly what is expected before capital is committed rather than discovering it during a rate case.', {});
  KV('Quote', '“Insulate existing customers from incremental costs and adverse impacts, while equitably sharing the positive impacts of the load.” — The operator’s stated core principle');
  H3('The eight commitments');
  NUM([
    'Marginal Ratepayer Protection. Existing customers insulated from incremental cost and adverse impact.',
    'Firm Cost Responsibility. Study funding and full cost responsibility. No aggregation to sidestep large-load tariffs.',
    'Grid-Responsive Curtailment. Verified, agreed flexibility with utility visibility for demand response.',
    'Ride-Through & Power Quality. A validated load model and predictable behaviour on the system.',
    'Water Stewardship. Low-water facilities, with the water plan completed in diligence.',
    'Community Partnership. Low-noise, community-compatible sites with genuine local engagement.',
    'Queue Integrity. Every position distinct and intended to be built. Minimum load and tenure commitments.',
    'End-of-Life & Decommissioning. A defined end to the facility’s life on the site.'], 'eight');
  KV('Checkmarks', 'Verified by an independent party · Reported on a public register · Enforced through a graduated remedy ladder');
  H3('Table: What the operator expects → the commitment that answers it');
  BUL([
    'Portfolio accountability: positions you intend to build, other requests disclosed, every position distinct → 07',
    'Minimum load and tenure commitments appropriate to site size → 07',
    'Verified, agreed flexibility, with utility visibility and coordination for demand response → 03',
    'No aggregation intended to avoid large-load tariff requirements → 02',
    'Study funding and full cost responsibility under existing tariffs → 02',
    'Existing customers insulated from incremental cost and adverse impact → 01',
    'Low-noise, low-water, community-compatible facilities with genuine local engagement → 05 · 06',
    'A validated load model and predictable behaviour on the system → 04',
    'A defined end to the facility’s life on the site → 08']);
  KV('Note', 'Every item is something you would have to address eventually. Accepting it up front turns an unpredictable political risk into a known operating cost. The full Standard is issued separately.');

  section('06', 'How it works', 'The path to getting *your project online.*');
  P('Eight steps, from first conversation to load on the grid.');
  KV('You commit to', 'The Good Steward Standard, in full, without carve-out.');
  KV('We commit to', 'A fast-tracked position, shepherded through a shorter process with less regulatory friction and more independent review, through the Good Steward Partnership Program.');
  KV('Success is measured by', 'Total load energized, and speed to market.');
  H3('The eight steps');
  NUM([
    'NDA & non-circumvention. Signed before anything substantive is exchanged. Protects your sites and strategy, and the positions we hold.',
    'Load outline. You decide how much load to place, and over what horizon. That sets the positions we reserve.',
    'Project outline. Your team drafts it for the operator: candidate sites, MW, interconnection points, load characteristics, timeline.',
    'Our review. Corrected against what the operator will actually accept. The step most applications fail at, and the one we exist to get right.',
    'Submission. We submit and hold the project in the expedited track, ahead of speculative requests.',
    'Acceptance. The operator accepts. You hold a fast-tracked position with a study path and a date.',
    'Load delivered. Built, live, commissioned, with curtailment verified against the Standard.',
    'Stewardship. The eight commitments run. We verify, report and publish.'], 'steps');

  section('07', 'Next step', 'The scarce resource is no longer capital. *It is a position on the grid.*');
  NOTE('The headline here is the closing quote, set in the serif italic.');
  P('This page is deliberately high-level. The commercial detail (position sizes, timelines, terms and the specific capacity we hold) sits behind a mutual NDA and non-circumvention agreement. Positions are limited, and the earliest partners secure the best terms.');
  H3('What happens next');
  KV('Today', 'This form. It goes straight to our team.');
  KV('Then', 'Mutual NDA. Non-circumvention included, protecting your sites and the positions we hold.');
  KV('Next', 'A working session. With your development team, on the capacity we hold and where it sits.');
  contactForm();

  footer('The constraint · What we hold · How we find it · Our commitments · How it works');
}

/* ------------------------------------------------------------------ */
function gridlineLean() {
  H1('Part 2 · Gridline page (lean version)');
  heroAndNav();

  section('01', 'The constraint', 'Every other input can be procured on a schedule. *The grid connection can’t.*');
  P('Finding a site that can take your load is a slow search: one application, one study, one answer at a time.');
  KV('Critical path', 'Capital: On your date · Land: On your date · Silicon: On your date · Grid connection: On the grid’s date');
  H3('Panel: We invert the problem');
  KV('The usual way', 'Years: Find a site → Apply → Queue → Study → Answer');
  KV('Gridline', 'Weeks to months: Found first → Placed');
  P('We locate latent capacity before the application is written, and we know what an operator wants from an ideal client.');

  section('02', 'Who we are', 'The accused, *and the engineer.*');
  KV('Quote above', '“We have been the load everyone complains about.”');
  P('For more than a decade we were the load blamed first. For that same decade we were engineering the opposite: large loads that complement the grid they draw from. We have sat on both sides of the table, and we know what works for each.');
  KV('Graphic', 'The load → The grid → The steward');

  section('03', 'What we do', 'Grid positions, *pre-qualified.*');
  P('Latent capacity across several states, held in sub-20 MW increments within an expedited interconnection process with a major regional grid operator.');
  KV('Built for', 'Inference developers who intend to be good stewards.');
  H3('Graphic: Where a load lands, by size');
  BUL(['Gridline positions: Under 20 MW', 'Local headroom', 'System-level: Multi-year studies · large-load tariffs', 'Marker: The boundary varies by node', 'Axis: 0 · 20 MW · Load size →']);
  H3('Cards');
  KV('i', 'Found before you apply. We model the grid the way an operator does, and find capacity on infrastructure already built.');
  KV('ii', 'Sized below the boundary. Under 20 MW, a load sits within local capacity, which is what lets an operator move it quickly.');
  KV('iii', 'Shaped to fit. Flexible load that steps aside at the peak, so the grid runs better for having it.');

  section('04', 'Our commitments', 'The Good Steward *Standard.*');
  P('Eight commitments, written down before you commit capital. They formalise what the grid operator already asks of every large load it serves on an expedited basis, so you know what is expected from the start.');
  H3('The eight commitments (titles only)');
  NUM(['Ratepayer Protection', 'Firm Cost Responsibility', 'Grid-Responsive Curtailment', 'Ride-Through & Power Quality', 'Water & Noise Stewardship', 'Community Partnership', 'Queue Integrity', 'End-of-Life & Decommissioning'], 'eight');
  KV('Note', 'The full Standard is shared with the program brief.');

  section('05', 'How it works', 'The path to getting *your project online.*');
  NUM([
    'Conversation. Tell us about your project: the load you want to place, and over what horizon.',
    'Mutual NDA. With non-circumvention, before anything substantive is exchanged.',
    'Position. A project outline built to what the operator asks for, submitted on the expedited track.',
    'Energize. Built, commissioned and run to the Good Steward Standard.'], 'steps');

  section('06', 'Next step', 'In compute today, the scarcest resource *is a position on the grid.*');
  NOTE('The headline here is the closing quote, set in the serif italic.');
  P('This page is deliberately high-level. Position sizes, timelines, terms and the specific capacity we hold are in the program brief, shared under mutual NDA. Positions are limited.');
  KV('Line', 'Goes straight to our team');
  contactForm();

  footer('The constraint · Who we are · What we do · Our commitments · How it works');

  BREAK();
  H1('What changed from the full version');
  NOTE('About 490 words instead of 1,330. On a desktop the page is 8 screens long instead of 12; on a phone, 11 instead of 19.');
  BUL([
    'The constraint: shorter paragraphs. The critical path and “We invert the problem” stay.',
    'Who we are: one paragraph instead of two.',
    'What we do: “What we hold” and “How positions are found” merged into one section. The size graphic stays; the five-point list, the latent-capacity list and the load-shape chart (with its figures) are removed.',
    'Our commitments: the eight commitments as titles only. Removed: the operator quote, the one-line descriptions, the verification / public register / remedy ladder checkmarks, and the operator-expects table.',
    'How it works: four plain steps instead of eight. The You commit / We commit / Success block is removed.',
    'Next step: “the earliest partners secure the best terms” removed; the Today / Then / Next list replaced by one line.',
    'Section numbers change because sections were removed: Our commitments is 04 and How it works is 05.',
    'Unchanged: hero, contact form, fine print, footer tagline, the Journey.']);
}

/* ------------------------------------------------------------------ */
function build(version) {
  out.length = 0;
  cover(version);
  journey();
  version === 'full' ? gridlineFull() : gridlineLean();

  const numbered = ['props', 'eight', 'steps'];
  const doc = new Document({
    creator: 'Good Steward Compute',
    title: `Good Steward Compute — Website copy (${version})`,
    styles: {
      default: { document: { run: { font: FONT, size: 21, color: '1F2633' }, paragraph: { spacing: { line: 300, lineRule: LineRuleType.AUTO } } } },
      paragraphStyles: [
        { id: 'Heading1', name: 'Heading 1', basedOn: 'Normal', next: 'Normal', quickFormat: true,
          run: { size: 40, bold: true, color: NAVY, font: FONT }, paragraph: { spacing: { before: 0, after: 240 }, outlineLevel: 0 } },
        { id: 'Heading2', name: 'Heading 2', basedOn: 'Normal', next: 'Normal', quickFormat: true,
          run: { size: 28, bold: true, color: NAVY, font: FONT },
          paragraph: { keepNext: true, keepLines: true, spacing: { before: 420, after: 140 }, outlineLevel: 1, border: { top: { style: BorderStyle.SINGLE, size: 4, color: 'D9D2C3', space: 10 } } } },
        { id: 'Heading3', name: 'Heading 3', basedOn: 'Normal', next: 'Normal', quickFormat: true,
          run: { size: 22, bold: true, color: NAVY, font: FONT }, paragraph: { keepNext: true, keepLines: true, spacing: { before: 240, after: 100 }, outlineLevel: 2 } },
      ],
    },
    numbering: { config: [
      { reference: 'b', levels: [{ level: 0, format: LevelFormat.BULLET, text: '•', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 540, hanging: 270 } } } }] },
      ...numbered.map(r => ({ reference: r, levels: [{ level: 0, format: LevelFormat.DECIMAL_ZERO, text: '%1', alignment: AlignmentType.LEFT, style: { run: { color: GOLD, bold: true }, paragraph: { indent: { left: 540, hanging: 540 } } } }] })),
    ] },
    sections: [{
      properties: { page: { size: { width: 12240, height: 15840 }, margin: { top: 1300, bottom: 1300, left: 1400, right: 1400 } } },
      footers: { default: new Footer({ children: [new Paragraph({ tabStops: [{ type: TabStopType.RIGHT, position: 9440 }], children: [
        new TextRun({ text: `Good Steward Compute · Website copy · ${version === 'full' ? 'Full' : 'Lean'} version`, size: 16, color: SOFT }),
        new TextRun({ children: ['\t', PageNumber.CURRENT], size: 16, color: SOFT })] })] }) },
      children: out.slice(),
    }],
  });
  return Packer.toBuffer(doc).then(b => fs.writeFileSync(`Good Steward Compute - Website copy - ${version === 'full' ? 'Full' : 'Lean'}.docx`, b));
}

build('full').then(() => build('lean')).then(() => console.log('done'));
