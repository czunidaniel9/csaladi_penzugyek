from pathlib import Path
from playwright.sync_api import sync_playwright
import re,os
P=Path(__file__).resolve().parents[1]/'public'
html=(P/'index.html').read_text(); section=re.search(r'<section id="sessionLoading".*?</section>',html,re.S).group()
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':390,'height':844});page.route('**/*',lambda r:r.abort())
    page.set_content('<style>'+''.join(re.findall(r'<style>(.*?)</style>',html,re.S))+'</style>'+section)
    for css in re.findall(r'<link[^>]*href="/([^"/]+\.css)"',html):page.add_style_tag(content=(P/css).read_text())
    assert page.locator('.startup-coin').evaluate('(e)=>getComputedStyle(e).animationName')=='startupCoinDrop'
    assert page.locator('.startup-pig').evaluate('(e)=>getComputedStyle(e).animationName')=='startupPigBounce'
    for w in (320,390,1280):
        page.set_viewport_size({'width':w,'height':844});assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
    page.set_viewport_size({'width':390,'height':844});page.wait_for_timeout(350)
    if os.environ.get('FINANCE_PREVIEW_DIR'):page.screenshot(path=str(Path(os.environ['FINANCE_PREVIEW_DIR'])/'startup.png'))
    page.emulate_media(reduced_motion='reduce');assert page.locator('.startup-coin').evaluate('(e)=>getComputedStyle(e).animationName')=='none'
    page.emulate_media(reduced_motion='no-preference');page.locator('#sessionLoading').evaluate("e=>e.classList.add('startup-failed')");assert page.locator('.startup-dots').is_hidden();assert page.locator('.startup-pig').evaluate('(e)=>getComputedStyle(e).animationName')=='none'
    browser.close();print('PASS: isolated startup animation, responsive width, reduced motion, failure state')
