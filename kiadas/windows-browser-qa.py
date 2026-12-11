"""Run bundled mock-browser regression fixtures using the installed browser, without public network access."""
import os, sys, runpy
from pathlib import Path
from playwright.sync_api import BrowserType
file=Path(sys.argv[1]).resolve()
browser=Path(os.environ['QA_BROWSER']).resolve()
assert file.parent == Path(__file__).resolve().parents[1]/'tests'
assert file.name.startswith('browser-') and file.name.endswith('-test.py')
assert browser.is_file()
original=BrowserType.launch
def launch(self, *args, **kwargs):
    kwargs['executable_path']=str(browser)
    opts=[a for a in kwargs.get('args',[]) if a!='--no-sandbox']
    opts += ['--disable-background-networking','--disable-component-update','--disable-sync','--no-first-run','--proxy-server=http://127.0.0.1:1']
    kwargs['args']=opts
    return original(self,*args,**kwargs)
BrowserType.launch=launch
sys.path.insert(0,str(file.parent))
runpy.run_path(str(file),run_name='__main__')
