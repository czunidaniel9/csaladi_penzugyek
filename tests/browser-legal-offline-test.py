"""Render legal pages without HTTP server or external requests."""
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]/'public'
css=(root/'legal.css').read_text(encoding='utf-8')
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox'])
    for width in (360,1280):
        page=browser.new_page(viewport={'width':width,'height':900});page.route('**/*',lambda r:r.abort())
        for name,title,other in [('privacy.html','Adatkezelési tájékoztató','terms.html'),('terms.html','Felhasználási feltételek','privacy.html')]:
            html=(root/name).read_text(encoding='utf-8').replace('<link rel="stylesheet" href="legal.css">','<style>'+css+'</style>')
            page.set_content(html)
            assert page.locator('h1').inner_text()==title
            assert page.locator('article[lang="hu"]').count()==1
            assert page.locator('article[lang="en"]').count()==1
            assert page.locator('header a[href="#en"]').count()==1
            assert page.locator(f'header a[href="{other}"]').count()==1
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
            assert page.locator('script').count()==0
            assert 'Felülvizsgálati változat' in page.locator('.note').inner_text()
            print(f'PASS {width}px {name}: both languages, draft label, cross-link, no overflow')
        page.close()
    browser.close()
assert (root/'index.html').read_text().count('data-legal-links="1"')==2
print('PASS: legal links at sign-in and footer')
