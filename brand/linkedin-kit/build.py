"""Renders the LinkedIn kit graphics from HTML (site fonts, Gridline map renders in src/).
Run:  python3 build.py            → everything
      python3 build.py standard   → only the graphics that list the Good Steward Standard (post 4 + carousel)"""
import asyncio, os, sys
from playwright.async_api import async_playwright

L = '/home/claude/gsc/linkedin-kit'
FONTS = 'file:///home/claude/gsc/site/fonts'
SRC = f'file://{L}/src'

MARK = lambda ring='#f5f0e8', s=1.2, g=1.6: (
    f'<svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="14.5" fill="none" stroke="{ring}" stroke-width="{s}"/>'
    f'<path d="M4 19.5h7l2.5-7 5 13 2.5-6H28" fill="none" stroke="#daa520" stroke-width="{g}" stroke-linejoin="round" stroke-linecap="round"/></svg>')

BASE = f"""
@font-face{{font-family:'DM Sans';font-weight:400;src:url({FONTS}/dmsans-400.woff2)}}
@font-face{{font-family:'DM Sans';font-weight:500;src:url({FONTS}/dmsans-500.woff2)}}
@font-face{{font-family:'DM Sans';font-weight:700;src:url({FONTS}/dmsans-700.woff2)}}
@font-face{{font-family:'DM Mono';font-weight:400;src:url({FONTS}/dmmono-400.woff2)}}
@font-face{{font-family:'Cormorant';font-style:italic;font-weight:400;src:url({FONTS}/cormorant-400i.woff2)}}
*{{box-sizing:border-box;margin:0;padding:0}}
html,body{{background:#080f24}}
.f{{position:relative;overflow:hidden;font-family:'DM Sans',sans-serif;color:#f5f0e8;-webkit-font-smoothing:antialiased}}
.bg{{position:absolute;inset:0;background-size:cover;background-position:center}}
.dark{{background:#080f24;color:#f5f0e8}} .light{{background:#f3f1ec;color:#0f193c}}
.mono{{font-family:'DM Mono',monospace;text-transform:uppercase;letter-spacing:.22em}}
em{{font-family:'Cormorant',serif;font-style:italic;font-weight:400;color:#daa520;letter-spacing:0}}
.light em{{color:#b07d0c}} [style*='font-weight:700']{{text-wrap:balance}}
.eyebrow{{display:flex;align-items:center;gap:18px;color:#daa520}} .eyebrow::before{{content:"";width:56px;height:1px;background:currentColor}}
.light .eyebrow{{color:#a77a0e}}
.lock{{display:flex;align-items:center;gap:16px;font-weight:500;letter-spacing:-.01em}} .lock svg{{flex:none}}
.url{{color:#daa520}} .light .url{{color:#a77a0e}}
"""

def page(w, h, body, extra=''):
    return f'<!doctype html><html><head><meta charset="utf-8"><style>{BASE}{extra}</style></head><body><div class="f" style="width:{w}px;height:{h}px">{body}</div></body></html>'

def lock(size=30, ring='#f5f0e8', color='#f5f0e8', text=24):
    return f'<div class="lock" style="color:{color};font-size:{text}px"><span style="width:{size}px;height:{size}px;display:block">{MARK(ring)}</span>Good Steward Compute</div>'

# ---------------------------------------------------------------- single graphics
def banner():
    return page(1128, 191, f"""
<div class="bg" style="background-image:url({SRC}/strip.png)"></div>
<div class="bg" style="background:linear-gradient(90deg,rgba(8,15,36,.9) 0%,rgba(8,15,36,.84) 46%,rgba(8,15,36,.2) 70%,rgba(8,15,36,0) 100%)"></div>
<div style="position:absolute;left:345px;top:50%;transform:translateY(-54%)">
  <div style="font-weight:700;font-size:30px;letter-spacing:-.025em;line-height:1.05">Every grid holds capacity<em style="display:block;font-size:35px;line-height:1.1">no one is using.</em></div>
  <div style="margin-top:8px;font-size:16px;color:rgba(245,240,232,.82)">We find it. <span class="mono url" style="font-size:10.5px;margin-left:12px">goodstewardcompute.com</span></div>
</div>""")

def logo(n):
    return f'<!doctype html><html><body style="margin:0"><div style="width:{n}px;height:{n}px;background:#080f24;display:grid;place-items:center"><div style="width:{n*.7:.0f}px;height:{n*.7:.0f}px">{MARK()}</div></div></body></html>'

FIGS = """<div class="mono" style="display:grid;grid-template-columns:repeat(4,auto);gap:36px;font-size:15px;letter-spacing:.14em;border-top:1px solid rgba(245,240,232,.25);padding-top:26px">
  <div><div style="color:#8a9ab5;font-size:12px;margin-bottom:10px">Identified</div>Several hundred MW</div>
  <div><div style="color:#8a9ab5;font-size:12px;margin-bottom:10px">Per position</div>&lt; 20 MW</div>
  <div><div style="color:#8a9ab5;font-size:12px;margin-bottom:10px">To onboard</div>Weeks–months</div>
  <div><div style="color:#8a9ab5;font-size:12px;margin-bottom:10px">Across</div>Several states</div></div>"""

def post_launch():
    return page(1080, 1080, f"""
<div class="bg" style="background-image:url({SRC}/sq.jpg)"></div>
<div class="bg" style="background:linear-gradient(0deg,rgba(8,15,36,.97) 0%,rgba(8,15,36,.86) 42%,rgba(8,15,36,.2) 72%,rgba(8,15,36,.35) 100%)"></div>
<div style="position:absolute;left:72px;top:64px">{lock()}</div>
<div style="position:absolute;left:72px;right:72px;bottom:80px">
  <div class="eyebrow mono" style="font-size:15px">Program · Preliminary brief</div>
  <div style="font-weight:700;font-size:176px;letter-spacing:-.045em;line-height:.9;margin:26px 0 26px;text-transform:uppercase">Gridline</div>
  <div style="font-size:30px;line-height:1.38;color:rgba(245,240,232,.85);max-width:900px;margin-bottom:46px;text-wrap:balance">Up to several hundred megawatts of latent capacity, onboarded in sub-20&nbsp;MW increments over weeks to months.</div>
  {FIGS}
</div>""")

def post_quote():
    return page(1080, 1080, f"""
<div class="bg" style="background-image:url({SRC}/sq.jpg);background-position:70% 50%"></div>
<div class="bg" style="background:linear-gradient(180deg,rgba(8,15,36,.95) 0%,rgba(8,15,36,.82) 48%,rgba(8,15,36,.25) 80%,rgba(8,15,36,.5) 100%)"></div>
<div style="position:absolute;left:80px;right:80px;top:150px">
  <div class="eyebrow mono" style="font-size:15px">Gridline</div>
  <div style="font-weight:700;font-size:92px;letter-spacing:-.035em;line-height:1.02;margin-top:40px">Every grid holds capacity <em style="font-size:104px;display:block;line-height:1.05">no one is using.</em></div>
  <div style="font-size:44px;margin-top:34px;color:#f5f0e8">We find it.</div>
</div>
<div style="position:absolute;left:80px;bottom:70px;right:80px;display:flex;justify-content:space-between;align-items:center">{lock()}<span class="mono url" style="font-size:15px">goodstewardcompute.com</span></div>""")

def post_scarce():
    return page(1200, 627, f"""
<div class="bg" style="background-image:url({SRC}/wide.jpg);background-position:60% 55%"></div>
<div class="bg" style="background:linear-gradient(90deg,rgba(8,15,36,.95) 0%,rgba(8,15,36,.85) 45%,rgba(8,15,36,.1) 80%)"></div>
<div style="position:absolute;left:70px;top:64px">{lock(26, text=21)}</div>
<div style="position:absolute;left:70px;top:190px;width:640px">
  <div style="font-family:'Cormorant',serif;font-style:italic;font-size:62px;line-height:1.08;color:#f5f0e8">In compute today, the scarcest resource <span style="color:#daa520">is a position on the grid.</span></div>
</div>
<div class="mono url" style="position:absolute;left:70px;bottom:56px;font-size:14px">goodstewardcompute.com</div>""")

# The eight commitments, as named on the website (ISO feedback, 19 Nov 2026: no "Marginal"; noise named in 05)
STANDARD = ['Ratepayer Protection', 'Firm Cost Responsibility', 'Grid-Responsive Curtailment', 'Ride-Through &amp; Power Quality',
            'Water &amp; Noise Stewardship', 'Community Partnership', 'Queue Integrity', 'End-of-Life &amp; Decommissioning']

def standard_grid(dark=True):
    line = 'rgba(245,240,232,.16)' if dark else 'rgba(15,25,60,.16)'
    cell = '#0c1530' if dark else '#fbfaf7'
    num = '#daa520' if dark else '#a77a0e'
    cells = ''.join(f'<div style="background:{cell};padding:26px 26px 30px;min-height:150px;display:flex;flex-direction:column;justify-content:space-between">'
                    f'<span class="mono" style="color:{num};font-size:14px">{i+1:02d}</span><b style="font-weight:600;font-size:27px;letter-spacing:-.015em;line-height:1.15">{t}</b></div>'
                    for i, t in enumerate(STANDARD))
    return f'<div style="display:grid;grid-template-columns:1fr 1fr;gap:1px;background:{line};border:1px solid {line}">{cells}</div>'

def post_standard():
    return page(1080, 1350, f"""
<div class="bg dark"></div>
<div class="bg" style="background-image:url({SRC}/portrait.jpg);opacity:.35;-webkit-mask-image:linear-gradient(180deg,#000 0%,transparent 45%)"></div>
<div style="position:absolute;left:72px;top:64px">{lock()}</div>
<div style="position:absolute;left:72px;right:72px;top:190px">
  <div class="eyebrow mono" style="font-size:15px">Our commitments</div>
  <div style="font-weight:700;font-size:86px;letter-spacing:-.035em;line-height:1;margin:28px 0 26px">The Good Steward <em style="font-size:96px">Standard.</em></div>
  <div style="font-size:27px;line-height:1.4;color:rgba(245,240,232,.82);margin-bottom:44px">Eight commitments, written down before you commit capital.</div>
  {standard_grid()}
</div>
<div class="mono url" style="position:absolute;left:72px;bottom:56px;font-size:15px">goodstewardcompute.com</div>""")

# ---------------------------------------------------------------- carousel (1080 x 1350, one page per slide)
def slide(body, theme='dark', n=None, total=7):
    foot_c = '#8a9ab5' if theme == 'dark' else '#5d6782'
    ring = '#f5f0e8' if theme == 'dark' else '#0f193c'
    ink = '#f5f0e8' if theme == 'dark' else '#0f193c'
    count = f'<span class="mono" style="font-size:14px;color:{foot_c}">{n:02d} / {total:02d}</span>' if n else ''
    return f"""<section class="f {theme}" style="width:1080px;height:1350px;page-break-after:always">{body}
<div style="position:absolute;left:80px;right:80px;bottom:64px;display:flex;justify-content:space-between;align-items:center">{lock(28, ring, ink, 22)}{count}</div></section>"""

def carousel():
    T = 7
    s = []
    s.append(slide(f"""<div class="bg" style="background-image:url({SRC}/portrait.jpg)"></div>
<div class="bg" style="background:linear-gradient(0deg,rgba(8,15,36,.98) 0%,rgba(8,15,36,.85) 45%,rgba(8,15,36,.15) 75%,rgba(8,15,36,.4) 100%)"></div>
<div style="position:absolute;left:80px;right:80px;bottom:200px">
  <div class="eyebrow mono" style="font-size:15px">Program · Preliminary brief</div>
  <div style="font-weight:700;font-size:180px;letter-spacing:-.045em;line-height:.9;margin:28px 0;text-transform:uppercase">Gridline</div>
  <div style="font-size:34px;line-height:1.35;color:rgba(245,240,232,.86)">Up to several hundred megawatts of latent capacity, onboarded in sub-20&nbsp;MW increments over weeks to months.</div>
</div>""", 'dark', 1, T))
    path = ''.join(f'<li style="display:flex;justify-content:space-between;padding:22px 0;border-bottom:1px solid rgba(15,25,60,.16);{"color:#a77a0e" if g else ""}"><span>{a}</span><span class="mono" style="font-size:15px;align-self:center;{"color:#a77a0e" if g else "color:#5d6782"}">{b}</span></li>'
                   for a, b, g in [('Capital', 'On your date', 0), ('Land', 'On your date', 0), ('Silicon', 'On your date', 0), ('Grid connection', 'On the grid’s date', 1)])
    s.append(slide(f"""<div style="position:absolute;left:80px;right:80px;top:150px">
  <div class="eyebrow mono" style="font-size:15px">01 · The constraint</div>
  <div style="font-weight:700;font-size:84px;letter-spacing:-.035em;line-height:1.02;margin:34px 0 34px">Every other input can be procured on a schedule. <em style="font-size:94px">The grid connection can’t.</em></div>
  <div style="font-size:30px;line-height:1.45;color:#2b3556;margin-bottom:40px">Finding a site that can take your load is a slow search: one application, one study, one answer at a time.</div>
  <ul style="list-style:none;font-size:32px;font-weight:500;border-top:1px solid rgba(15,25,60,.16)">{path}</ul>
</div>""", 'light', 2, T))
    bar = lambda items, w, gold: '<div style="display:flex;gap:4px;height:70px;width:' + w + '">' + ''.join(
        f'<i class="mono" style="font-style:normal;flex:1;display:flex;align-items:center;padding:0 14px;font-size:14px;letter-spacing:.08em;'
        + ('background:#c9971a;color:#080f24' if gold else 'background:repeating-linear-gradient(135deg,rgba(245,240,232,.12) 0 8px,rgba(245,240,232,.05) 8px 16px);color:rgba(245,240,232,.75)')
        + f'">{x}</i>' for x in items) + '</div>'
    s.append(slide(f"""<div style="position:absolute;left:80px;right:80px;top:150px">
  <div class="eyebrow mono" style="font-size:15px">We invert the problem</div>
  <div style="font-weight:700;font-size:84px;letter-spacing:-.035em;line-height:1.02;margin:34px 0 70px">Found first. <em style="font-size:94px">Then placed.</em></div>
  <div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:18px"><b style="font-size:36px;font-weight:600">The usual way</b><span class="mono" style="font-size:16px;color:#8a9ab5">Years</span></div>
  {bar(['Find a site', 'Apply', 'Queue', 'Study', 'Answer'], '100%', False)}
  <div style="display:flex;justify-content:space-between;align-items:baseline;margin:58px 0 18px"><b style="font-size:36px;font-weight:600">Gridline</b><span class="mono" style="font-size:16px;color:#daa520">Weeks to months</span></div>
  {bar(['Found first', 'Placed'], '44%', True)}
  <div style="font-size:30px;line-height:1.45;color:rgba(245,240,232,.82);margin-top:70px;padding-top:34px;border-top:1px solid rgba(245,240,232,.16)">We locate latent capacity before the application is written, and we know what an operator wants from an ideal client.</div>
</div>""", 'dark', 3, T))
    cards = ''.join(f'<div style="background:#fbfaf7;padding:28px 30px"><b style="display:block;font-size:31px;font-weight:600;letter-spacing:-.015em;margin-bottom:10px">{a}</b><span style="font-size:25px;line-height:1.4;color:#2b3556">{b}</span></div>'
                    for a, b in [('Found before you apply', 'We model the grid the way an operator does, and find capacity on infrastructure already built.'),
                                 ('Sized below the boundary', 'Under 20 MW, a load sits within local capacity, which is what lets an operator move it quickly.'),
                                 ('Shaped to fit', 'Flexible load that steps aside at the peak, so the grid runs better for having it.')])
    s.append(slide(f"""<div style="position:absolute;left:80px;right:80px;top:150px">
  <div class="eyebrow mono" style="font-size:15px">03 · What we do</div>
  <div style="font-weight:700;font-size:88px;letter-spacing:-.035em;line-height:1.02;margin:34px 0 30px">Grid positions, <em style="font-size:96px;white-space:nowrap">pre-qualified.</em></div>
  <div style="font-size:29px;line-height:1.45;color:#2b3556;margin-bottom:44px">Latent capacity across several states, held in sub-20&nbsp;MW increments within an expedited interconnection process with a major regional grid operator.</div>
  <div style="display:grid;gap:1px;background:rgba(15,25,60,.16);border:1px solid rgba(15,25,60,.16)">{cards}</div>
</div>""", 'light', 4, T))
    s.append(slide(f"""<div style="position:absolute;left:80px;right:80px;top:150px">
  <div class="eyebrow mono" style="font-size:15px">04 · Our commitments</div>
  <div style="font-weight:700;font-size:86px;letter-spacing:-.035em;line-height:1;margin:34px 0 26px">The Good Steward <em style="font-size:96px">Standard.</em></div>
  <div style="font-size:29px;line-height:1.42;color:rgba(245,240,232,.82);margin-bottom:44px">Eight commitments, written down before you commit capital. They formalise what the grid operator already asks of every large load it serves on an expedited basis.</div>
  {standard_grid()}
</div>""", 'dark', 5, T))
    steps = ''.join(f'<div style="display:grid;grid-template-columns:70px 1fr;gap:10px;padding:30px 0;border-bottom:1px solid rgba(15,25,60,.16)"><span class="mono" style="color:#a77a0e;font-size:16px;padding-top:9px">{i+1:02d}</span><div><b style="display:block;font-size:36px;font-weight:600;letter-spacing:-.015em;margin-bottom:8px">{a}</b><span style="font-size:27px;line-height:1.4;color:#2b3556">{b}</span></div></div>'
                    for i, (a, b) in enumerate([('Conversation', 'Tell us about your project: the load you want to place, and over what horizon.'),
                                                ('Mutual NDA', 'With non-circumvention, before anything substantive is exchanged.'),
                                                ('Position', 'A project outline built to what the operator asks for, submitted on the expedited track.'),
                                                ('Energize', 'Built, commissioned and run to the Good Steward Standard.')]))
    s.append(slide(f"""<div style="position:absolute;left:80px;right:80px;top:150px">
  <div class="eyebrow mono" style="font-size:15px">05 · How it works</div>
  <div style="font-weight:700;font-size:86px;letter-spacing:-.035em;line-height:1.02;margin:34px 0 40px">The path to getting <em style="font-size:96px">your project online.</em></div>
  <div style="border-top:1px solid rgba(15,25,60,.16)">{steps}</div>
</div>""", 'light', 6, T))
    s.append(slide(f"""<div class="bg" style="background-image:url({SRC}/portrait.jpg);background-position:30% 50%"></div>
<div class="bg" style="background:linear-gradient(180deg,rgba(8,15,36,.96) 0%,rgba(8,15,36,.86) 50%,rgba(8,15,36,.4) 78%,rgba(8,15,36,.85) 100%)"></div>
<div style="position:absolute;left:80px;right:80px;top:190px">
  <div class="eyebrow mono" style="font-size:15px">Start a conversation</div>
  <div style="font-weight:700;font-size:96px;letter-spacing:-.035em;line-height:1.02;margin:34px 0 50px">Tell us about your project. <em style="font-size:106px">We’ll show you where it belongs.</em></div>
  <div class="mono" style="display:inline-block;background:#daa520;color:#080f24;font-size:20px;letter-spacing:.18em;padding:26px 36px">goodstewardcompute.com</div>
</div>""", 'dark', 7, T))
    return f'<!doctype html><html><head><meta charset="utf-8"><style>{BASE}@page{{size:1080px 1350px;margin:0}} section{{position:relative;overflow:hidden}}</style></head><body>{"".join(s)}</body></html>'

async def main(only=None):
    os.makedirs(f'{L}/tmp', exist_ok=True); os.makedirs(f'{L}/out', exist_ok=True); os.makedirs(f'{L}/carousel', exist_ok=True)
    async with async_playwright() as p:
        b = await p.chromium.launch()
        async def shot(html, w, h, out, scale=1):
            pg = await b.new_page(viewport={'width': w, 'height': h}, device_scale_factor=scale)
            f = f'{L}/tmp/{os.path.basename(out)}.html'; open(f, 'w').write(html)
            await pg.goto('file://' + f, wait_until='load'); await pg.evaluate('document.fonts.ready'); await pg.wait_for_timeout(300)
            await pg.screenshot(path=out, clip={'x': 0, 'y': 0, 'width': w, 'height': h}); await pg.close()
        if only != 'standard':
            await shot(banner(), 1128, 191, f'{L}/out/linkedin-cover-1128x191.png')
            await shot(banner(), 1128, 191, f'{L}/out/linkedin-cover-2256x382@2x.png', 2)
            await shot(logo(1200), 1200, 1200, f'{L}/out/linkedin-logo-1200x1200.png')
            await shot(logo(400), 400, 400, f'{L}/out/linkedin-logo-400x400.png')
            await shot(post_launch(), 1080, 1080, f'{L}/out/post-1-gridline-launch-1080x1080.png')
            await shot(post_quote(), 1080, 1080, f'{L}/out/post-2-capacity-no-one-is-using-1080x1080.png')
            await shot(post_scarce(), 1200, 627, f'{L}/out/post-3-scarcest-resource-1200x627.png')
        await shot(post_standard(), 1080, 1350, f'{L}/out/post-4-good-steward-standard-1080x1350.png')
        # carousel: PDF for LinkedIn's document post + PNG previews
        pg = await b.new_page(viewport={'width': 1080, 'height': 1350})
        f = f'{L}/tmp/carousel.html'; open(f, 'w').write(carousel())
        await pg.goto('file://' + f, wait_until='load'); await pg.evaluate('document.fonts.ready'); await pg.wait_for_timeout(500)
        await pg.pdf(path=f'{L}/out/carousel-gridline-7-slides.pdf', width='1080px', height='1350px', print_background=True)
        n = await pg.evaluate('document.querySelectorAll("section").length')
        for i in range(n):
            await pg.locator('section').nth(i).screenshot(path=f'{L}/carousel/slide-{i+1}.png')
        await pg.close(); await b.close()

asyncio.run(main(sys.argv[1] if len(sys.argv) > 1 else None))
