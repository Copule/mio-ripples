from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
import sys
from playwright.sync_api import sync_playwright

ROOT=Path(__file__).resolve().parents[1]
class Handler(SimpleHTTPRequestHandler):
    def do_GET(self):
        if self.path=='/fixture':
            data=b'''<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1">
<style>body{margin:0;min-height:160vh;background:#eee}main{padding:28px}h1{margin:0 0 16px}</style>
<main><h1>My page</h1><button onclick="this.textContent='Clicked'">Click me</button>
<input aria-label="Name"><a href="#bottom">Jump</a><p id="bottom" style="margin-top:95vh">Bottom</p></main>
<script defer src="/water-background.js"></script>'''
            self.send_response(200); self.send_header('Content-Type','text/html'); self.end_headers(); self.wfile.write(data)
        else: super().do_GET()
    def log_message(self,*a): pass

with ThreadingHTTPServer(('127.0.0.1',0),partial(Handler,directory=ROOT)) as http,sync_playwright() as p:
    Thread(target=http.serve_forever,daemon=True).start()
    browser=p.chromium.launch(executable_path=sys.argv[1] if len(sys.argv)>1 else None,args=['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    url=f'http://127.0.0.1:{http.server_port}'
    for width,height,touch in [(1024,720,False),(390,844,True)]:
        page=browser.new_page(viewport=dict(width=width,height=height),has_touch=touch,is_mobile=touch)
        errors=[]; resources=[];page.on('pageerror',lambda e:errors.append(str(e)));page.on('request',lambda r:resources.append(r.url))
        page.goto(url+'/fixture')
        layer=page.locator('[data-water-renderer]')
        layer.wait_for()
        assert layer.count()==1
        assert layer.evaluate("(el)=>[getComputedStyle(el).position,getComputedStyle(el).pointerEvents,el.offsetWidth,el.offsetHeight]")==['fixed','none',width,height]
        assert layer.get_attribute('aria-hidden')=='true'
        assert page.locator('body').inner_text().split()==['My','page','Click','me','Jump','Bottom']
        page.get_by_role('button',name='Click me').click()
        assert page.get_by_role('button',name='Clicked').count()==1
        page.get_by_role('textbox').fill('test')
        assert page.get_by_role('textbox').input_value()=='test'
        page.get_by_role('link').click()
        page.wait_for_function('scrollY>0')
        assert layer.evaluate("(el)=>el.getBoundingClientRect().top")==0
        assert not errors and all(r.startswith(url) for r in resources)
        print('embedded page works',width,flush=True)
    flat=browser.new_page(reduced_motion='reduce')
    flat.goto(url+'/fixture')
    assert flat.locator('[data-water-renderer="static"]').count()==1 and flat.locator('canvas').count()==0
    preview=browser.new_page(viewport={'width':1120,'height':720})
    files=[]; preview.on('request',lambda r:files.append(r.url))
    preview.goto((ROOT/'preview.html').as_uri())
    layer=preview.locator('[data-water-renderer]')
    layer.wait_for()
    assert not preview.locator('body').inner_text().strip()
    preview.wait_for_function("document.querySelector('[data-water-renderer]').dataset.waterRenderer!=='static'")
    assert len(files)==1, files
    preview.mouse.move(560,555)
    for x in range(570,930,15):
        preview.mouse.move(x,555-(x-570)*.36)
        preview.wait_for_timeout(14)
    preview.screenshot(path=str(ROOT.parent/'月白水面-无界面预览.png'))
    print('reduced motion and offline preview work',flush=True)
