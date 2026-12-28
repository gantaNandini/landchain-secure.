"""Optional smoke test. Requires Playwright for Python and Chromium."""
from playwright.sync_api import sync_playwright
import tempfile,os,subprocess,base64,hmac,time,struct
with tempfile.TemporaryDirectory() as temp, sync_playwright() as pw:
    server=subprocess.Popen(['node','server.js'],env={**os.environ,'PORT':'39871','DATA_DIR':temp,'NODE_ENV':'test','INSPECTOR_CODE':'local-test-only'},stdout=subprocess.PIPE)
    try:
        assert server.stdout.readline()
        browser=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
        page=browser.new_page()
        page.set_default_timeout(20000)
        page.on('pageerror',lambda e: print(e))
        page.goto('http://localhost:39871',wait_until='networkidle')
        page.click('[data-k=register]')
        page.select_option('#r_role','inspector')
        for field,value in dict(user='registrar',name='Registrar Mehta',aad='612044889014',pan='GOVPM9087Q',code='local-test-only',**{'pass':'local-password'}).items():
            page.fill('#r_'+field,value)
        page.click('[data-act=register]')
        secret=base64.b32decode(page.locator('.otp').inner_text())
        assert page.locator('img').first.get_attribute('src').startswith('data:image/')
        page.click('[data-act=regdone]')
        page.fill('#l_user','registrar')
        page.fill('#l_pass','local-password')
        digest=hmac.digest(secret,struct.pack('>Q',int(time.time()/30)),'sha1')
        i=digest[-1]&15
        page.fill('#l_code','%06d'%((int.from_bytes(digest[i:i+4],'big')&0x7fffffff)%1000000))
        page.click('[data-act=login]')
        page.get_by_text('My Dashboard',exact=True).wait_for()
        print('PASS • Chromium registration, local QR and independent TOTP login')
        browser.close()
    finally:
        server.terminate()
        server.wait()
