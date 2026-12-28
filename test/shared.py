"""Three loopback browser origins and one additional independent session."""
from playwright.sync_api import sync_playwright
import tempfile,os,subprocess,base64,hmac,time,struct,re

def code(secret):
    digest=hmac.digest(secret,struct.pack('>Q',int(time.time()/30)),'sha1')
    i=digest[-1]&15
    return '%06d'%((int.from_bytes(digest[i:i+4],'big')&0x7fffffff)%1000000)

with tempfile.TemporaryDirectory() as d, sync_playwright() as pw:
    processes=[]
    def launch(role,port):
        p=subprocess.Popen(['node','shared.js',role],env={**os.environ,'DATA_DIR':d,'LOCAL_PORT':str(port),'INSPECTOR_CODE':'test-demo-only'},stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)
        processes.append(p)
        return p
    try:
        host=launch('host',39001)
        for line in host.stdout:
            if re.match(r'^\d+\.',line):break
        for port in (39002,39003):
            j=launch('join',port)
            j.stdin.write(line);j.stdin.flush()
            assert 'Open' in j.stdout.readline()
        browser=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
        def visit(port):
            p=browser.new_page()
            p.set_default_timeout(8000)
            p.on('pageerror',lambda e:print(e))
            p.goto('http://localhost:'+str(port))
            return p
        def login(p,user,otp):
            for k,v in [('user',user),('pass','local-password'),('code',otp)]:
                p.fill('#l_'+k,v)
            p.click('[data-act=login]')
        pages=[]
        for port,user,role,aad,pan in [(39001,'registrar','inspector','612044889014','GOVPM9087Q'),(39002,'ravi','seller','482177330953','ABCPK1234F'),(39003,'anita','buyer','397712058849','BXRPR5521L')]:
            p=visit(port);pages.append(p)
            p.click('[data-k=register]')
            p.select_option('#r_role',role)
            for k,v in [('user',user),('pass','local-password'),('name',user+' Rao'),('aad',aad),('pan',pan)]:
                p.fill('#r_'+k,v)
            if role=='inspector':p.fill('#r_code','test-demo-only')
            p.click('[data-act=register]')
            secret=base64.b32decode(p.locator('.otp').inner_text())
            with p.expect_download() as download:p.click('[data-act=backup]')
            file=download.value.path()
            p.click('[data-act=regdone]')
            otp=code(secret)
            login(p,user,otp)
            p.wait_for_selector('[data-act=logout]')
            print('Logged in',role,flush=True)
        ins,sel,buy=pages
        ins.get_by_text('Check for updates').click()
        ins.get_by_text('ravi Rao',exact=False).first.wait_for()
        sel.reload()
        sel.fill('#walletpw','local-password')
        sel.click('[data-act=unlock]')
        sel.get_by_text('Keys unlocked').wait_for()
        other=visit(39002)
        login(other,user,otp)
        other.get_by_text('Code already used',exact=False).wait_for()
        while code(secret)==otp:time.sleep(.25)
        login(other,user,code(secret))
        other.set_input_files('#walletfile',file)
        other.fill('#walletpw','local-password')
        other.click('[data-act=importwallet]')
        other.get_by_text('Keys imported').wait_for()
        other.click('[data-act=logout]')
        other.wait_for_selector('#l_user')
        buy.get_by_text('Check for updates').click()
        buy.wait_for_selector('#parcel')
        assert buy.request.get('http://localhost:39003/api/me').ok
        print('PASS shared registry, refresh, replay rejection, independent login, key import and logout')
    finally:
        for p in processes:p.terminate();p.wait()
