import json, threading, pathlib, http.server, hashlib, sys, shutil
from urllib.parse import urlsplit,parse_qs
from playwright.sync_api import sync_playwright
from functools import partial
base = pathlib.Path(__file__).resolve().parents[1]
output = base / "review-screenshots"
output.mkdir(exist_ok=True)
class Handler(http.server.SimpleHTTPRequestHandler):
    def do_GET(self):
        if self.path.split('?')[0] in ['/', '/movies','/tv','/anime','/sports','/live-tv','/following'] or self.path.startswith('/watch/'):
            self.path='/index.html'
        return super().do_GET()
    def log_message(self,*args): pass
def serve(port):
    s=http.server.ThreadingHTTPServer(('127.0.0.1',port),partial(Handler,directory=str(base/'public')))
    threading.Thread(target=s.serve_forever,daemon=True).start()
    return s
print('ISOLATED REVIEW: no production network or accounts; fixture titles / art only.',flush=True)
fixtures=[
    ('10378','Big Buck Bunny','movie','2008',7.3,'A gentle giant rabbit has had enough of three woodland troublemakers.',16),
    ('45745','Sintel','movie','2010',8.0,'A young traveler searches for a dragon she once rescued.',12),
    ('654321','The Midnight Express','tv','2026',8.5,'A late night journey through a city that never sleeps.',18),
    ('654322','The Last Signal','movie','2026',8.3,'A mysterious broadcast pulls a determined crew into an extraordinary discovery.',878),
    ('654323','Under the Northern Lights','tv','2026',7.9,'Two travelers try to make sense of a world changing around them.',18),
    ('654324','Into Tomorrow','movie','2026',7.8,'An adventure beyond the horizon.',12),
    ('654325','The Secret Garden','movie','2026',8.1,'A hidden world is waiting to be found.',14),
    ('654326','A Quiet Winter','tv','2026',7.7,'A small town faces a new season.',18),
]
def make(entries):
    return [dict(id=id,tmdb=id,title=title,type=typ,year=year,score=score,overview=desc,genres=[genre],episode=[],poster=f'/fixture-{id}-poster.jpg',backdrop=f'/fixture-{id}-backdrop.jpg',releaseDate=f'{year}-01-01',feature='Fixture feature',runtime=95 if typ=='movie' else None,seasons=2 if typ=='tv' else None) for id,title,typ,year,score,desc,genre in entries]
items=make(fixtures)
def artwork_svg(path):
    idx=int(hashlib.sha256(path.encode()).hexdigest()[:8],16)%5
    colors=[('#215769','#071d34','#f8a156'),('#594247','#221a43','#f2bf87'),('#52676d','#152234','#ecbb83'),('#233954','#172238','#8bd8d3'),('#443a5a','#241c2f','#eaa0a1')]
    a,b,c=colors[idx]
    return f'''<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720" viewBox="0 0 1280 720"><defs><linearGradient id="s" x2="1" y2="1"><stop stop-color="{a}"/><stop offset="1" stop-color="{b}"/></linearGradient><radialGradient id="m"><stop stop-color="{c}" stop-opacity=".8"/><stop offset="1" stop-color="{c}" stop-opacity="0"/></radialGradient></defs><rect width="1280" height="720" fill="url(#s)"/><ellipse cx="890" cy="267" rx="390" ry="290" fill="url(#m)"/><path d="M0 465 215 350 390 425 640 283 845 463 1015 326 1280 460V720H0Z" fill="{b}" opacity=".8"/><path d="M0 565 290 487 520 538 695 466 920 550 1280 480V720H0Z" fill="#080d19"/><circle cx="950" cy="303" r="46" fill="#121d2d"/><path d="M907 354 Q950 331 993 354L1021 610H879Z" fill="#121d2d"/><path d="M0 695Q380 597 641 667T1280 623" stroke="{c}" stroke-opacity=".3" fill="none" stroke-width="3"/></svg>'''
def interceptor(route):
    url=urlsplit(route.request.url);path=url.path;query=parse_qs(url.query)
    if url.hostname=='image.tmdb.org':
        return route.fulfill(status=200,content_type='image/svg+xml',body=artwork_svg(path))
    if url.hostname not in ['127.0.0.1','localhost']:
        return route.abort()
    if not path.startswith('/api/'):
        return route.continue_()
    if path=='/api/oauth/providers':data=[]
    elif path=='/api/auth/session':data={'user':None}
    elif path=='/api/media/spotlight':data={'items':items}
    elif path=='/api/playback/sources':data={'sources':[],'degraded':True}
    elif path=='/api/titles':
        q=query.get('q',[''])[0].lower();feed=query.get('feed',['movies'])[0]
        data={'items':[i for i in items if (q in i['title'].lower() if q else i['type']==('movie' if feed=='movies' else 'tv'))],'more':False,'source':'tmdb'}
    elif '/detail/' in path:
        id=path.split('/')[-1];data={'cast':[],'crew':[],'providers':[],'recommendations':[],'similar':[],**next((i for i in items if i['id']==id),items[0])}
    elif path.startswith('/api/media/'):
        data={'items':items,'more':False}
    else:data={}
    return route.fulfill(status=200,content_type='application/json',body=json.dumps(data))

serve(8892)
with sync_playwright() as pw:
    browser_path=shutil.which('google-chrome') or shutil.which('google-chrome-stable')
    browser=pw.chromium.launch(executable_path=browser_path,headless=True,args=['--no-sandbox','--disable-dev-shm-usage'])
    for project,port,width,height in [('review',8892,1440,900),('review',8892,1280,800),('review',8892,1024,768),('review',8892,768,1024),('review',8892,390,844),('review',8892,320,780)]:
        ctx=browser.new_context(viewport={'width':width,'height':height},device_scale_factor=1,reduced_motion='reduce',service_workers='block')
        ctx.route('**/*',interceptor)
        p=ctx.new_page();p.set_default_timeout(8000);errors=[];p.on('pageerror',lambda err:errors.append(str(err)))
        console_errors=[]
        p.on('console',lambda message: console_errors.append(message.text) if message.type=='error' else None)
        p.goto(f'http://127.0.0.1:{port}/')
        p.locator('#hero-select button').first.wait_for(timeout=10000)
        p.wait_for_timeout(400)
        p.screenshot(path=str(output/f'{project}-{width}.png'), animations='disabled')
        overflow=p.evaluate('document.documentElement.scrollWidth > innerWidth + 1')
        print(project,width,'overflow',overflow,'errors',errors,'header',p.locator('.mast-inner').bounding_box(),'hero',p.locator('.spotlight').bounding_box(),flush=True)
        if project=='review':
            assert not overflow
            assert p.locator('.mast-inner').evaluate('(e) => e.scrollWidth <= e.clientWidth + 1')
            if width <= 760:
                assert p.locator('.spotlight').bounding_box()['height'] < 390
            assert not errors
            assert p.locator('.primary-nav [data-page=home]').get_attribute('aria-current')=='page'
            assert p.locator('#hero-title').inner_text()=='Big Buck Bunny'
            assert p.locator('#hero-select button').count()==8
            # switch to another credited open film; no external players invoked
            p.locator('#hero-select button').nth(1).click()
            assert p.locator('#hero-title').inner_text()=='Sintel'
            assert p.locator('#hero-play').is_visible()
            p.locator('#site-menu summary').click()
            p.locator('#program-refresh').click()
            p.locator('#site-menu summary').click()
            p.wait_for_function("!document.querySelector('#program-refresh').disabled")
            p.locator('#hero-select button').nth(1).wait_for()
            assert p.locator('#hero-title').inner_text()=='Sintel'
            p.locator('[data-page=shows]').click()
            assert p.url.endswith('/tv')
            assert p.locator('#hero-title').inner_text()=='The Midnight Express'
            p.locator('[data-page=home]').click()
            assert p.url.endswith('/')
            assert p.locator('#hero-title').inner_text()=='The Midnight Express'
            assert p.locator('#hero-select button').count()==8
            assert p.locator('#genre-shelf').is_visible()
            assert p.locator('#genre-shelf .genre').count()>10
            assert p.locator('#quick-library').is_visible()
            assert p.locator('#party-nav').is_visible()
            assert p.locator('.media-tile>.tile-caption').first.is_visible()
            if width in (1440,390):
                p.locator('#hero-select button').first.click()
                assert p.locator('#hero-title').inner_text()=='Big Buck Bunny'
                assert p.locator('#hero-play').is_visible()
                p.locator('#hero-details').click()
                p.locator('#title-dialog').wait_for(state='visible')
                p.wait_for_timeout(100)
                p.screenshot(path=str(output/f'detail-{width}.png'),animations='disabled')
                p.locator('[data-close=title-dialog]').click()
                assert not p.locator('#title-dialog').is_visible()
                p.locator('#hero-play').click()
                p.locator('#watch-page').wait_for(state='visible')
                p.wait_for_timeout(200)
                assert '/watch/movie/' in p.url
                assert not p.locator("#browse-shell").is_visible()
                p.locator("#watch-settings summary").click()
                assert p.locator('#next-source').is_visible()
                assert p.url.startswith('http://127.0.0.1:')
                assert not [error for error in console_errors if 'favicon' not in error.lower()]
                prev=p.locator('#server').input_value()
                p.locator('#next-source').click()
                assert p.locator('#server').input_value()!=prev
                p.screenshot(path=str(output/f'watch-{width}.png'),animations='disabled')
                p.locator('#watch-back').click()
                p.locator('#watch-page').wait_for(state='hidden')
                print('  details, watch route, source switching, back: passed',flush=True)
        ctx.close()
    browser.close()
