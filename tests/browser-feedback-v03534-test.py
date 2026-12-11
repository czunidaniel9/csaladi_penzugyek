'''Real Chromium AudioContext, local fixture and all twenty actual sound assets. No cloud.''' 
from pathlib import Path
import base64,json
from playwright.sync_api import sync_playwright
P=Path(__file__).resolve().parents[1]/'public'
html='''<!doctype html><meta charset="utf-8"><style>body{font:15px system-ui} [hidden]{display:none!important}</style><section id="prefs"><label><input id="v033Sound" type="checkbox">Hangok</label></section><script>window.__played=[];const start=AudioBufferSourceNode.prototype.start;AudioBufferSourceNode.prototype.start=function(...args){window.__played.push(this.buffer.duration);return start.apply(this,args);};</script><script src="/feedback-v03534.js"></script><script>financeFeedback.mount(document.getElementById('prefs'));</script>'''
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':390,'height':844});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    assets={f.name:base64.b64encode(f.read_bytes()).decode() for f in (P/'sounds-v03534').glob('*.wav')}
    def fixture(saved=None):
        init='<script>const store=new Map('+json.dumps(list((saved or {}).items()))+');Object.defineProperty(window,"localStorage",{value:{getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,String(v))}});const audioFiles='+json.dumps(assets)+';window.fetch=async u=>{const key=String(u).split("/").pop();if(!audioFiles[key])throw Error("Unexpected fetch");return new Response(Uint8Array.from(atob(audioFiles[key]),c=>c.charCodeAt(0)),{status:200});};</script>'
        return html.replace('<script src="/feedback-v03534.js"></script>',init+'<script>'+(P/'feedback-v03534.js').read_text()+'</script>')
    page.route('**/*',lambda r:r.abort());page.set_content(fixture());page.set_default_timeout(5000)
    assert not page.locator('#v033Sound').is_checked()
    assert page.locator('#feedbackPresets button').count()==12
    page.locator('[data-color="#404040"]').click()
    assert page.evaluate("document.documentElement.style.getPropertyValue('--user-accent-ink')")=='#FFFFFF'
    page.locator('#feedbackColor').fill('#123456');assert page.evaluate("document.documentElement.style.getPropertyValue('--user-accent')")=='#123456'
    page.locator('summary').click();buttons=page.locator('#feedbackLibrary button');assert buttons.count()==20
    for i in range(20):
        buttons.nth(i).click();page.wait_for_function('(n)=>window.__played.length===n',arg=i+1)
    assert page.evaluate('__played.every(x=>x>0&&x<=2)')
    page.locator('#feedbackVolume').fill('0');buttons.first.click();page.wait_for_timeout(150);assert page.evaluate('__played.length')==20
    page.locator('#feedbackVolume').fill('60');page.locator('#v033Sound').check();page.locator('#feedback-event-key').select_option('click');page.evaluate("financeFeedback.emit('key')");page.wait_for_function('__played.length===21')
    page.locator('#feedback-event-key').select_option('off');page.evaluate("financeFeedback.emit('key')");page.wait_for_timeout(150);assert page.evaluate('__played.length')==21
    page.locator('#v033Sound').uncheck();page.evaluate("financeFeedback.emit('expense')");page.wait_for_timeout(150);assert page.evaluate('__played.length')==21
    saved=page.evaluate('Object.fromEntries(store)');page=browser.new_page();page.route('**/*',lambda r:r.abort());page.set_content(fixture(saved));assert page.locator('#feedbackColor').input_value()=='#123456';assert not page.locator('#v033Sound').is_checked();assert page.locator('#feedback-event-key').input_value()=='off';assert not errors,errors
    browser.close();print('PASS: 20 real WAV clips decoded and started in Chromium; presets, custom color, volume, mute, per-event mute and persistence.')
