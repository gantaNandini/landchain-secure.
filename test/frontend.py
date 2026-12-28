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
            for k,v in [('user',user),('pass','local-password'),('name',{'registrar':'Meera Rao','ravi':'Ravi Kumar','anita':'Anita Rao'}[user]),('aad',aad),('pan',pan)]:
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
        ins.get_by_text('Ravi Kumar',exact=False).first.wait_for()
        for page,title in [(ins,'Inspector'),(sel,'Seller'),(buy,'Marketplace')]:
            page.set_viewport_size({'width':1440,'height':930})
            page.set_viewport_size({'width':390,'height':844})
            assert page.evaluate("document.body.scrollWidth")<=390
            page.set_viewport_size({'width':1440,'height':930})
        def ready(page):
            page.wait_for_selector('body:not(.busy)')
        for i in range(2):
            ins.locator('[data-act=kyc]').first.click()
            ins.click('[data-act=approve]')
            ready(ins)
        sel.get_by_text('Check for updates').click()
        ready(sel)
        for i,city in enumerate(['Visakhapatnam','Vijayawada','Guntur']):
            sel.fill('#f_city',city)
            sel.fill('#f_area',str([2.4,1.5,3.2][i]))
            sel.fill('#f_price',str([4800000,3250000,6750000][i]))
            sel.fill('#f_survey',str(112+i)+'/3A')
            sel.set_input_files('#f_files',{'name':'sample.txt','mimeType':'text/plain','buffer':b'Demonstration parcel'})
            sel.click('[data-act=list]')
            ready(sel)
        ins.get_by_text('Check for updates').click()
        ready(ins)
        ins.locator('[data-act=verifyland]').first.click()
        ins.get_by_text('Cancel',exact=True).click()
        assert ins.locator('[data-act=verifyland]').count()==3
        for i in range(3):
            ins.locator('[data-act=verifyland]').first.click()
            ins.click('[data-act=confirmParcel]')
            ready(ins)
        buy.get_by_text('Check for updates').click()
        ready(buy)
        assert buy.locator('#parcels .card').count()==3
        buy.fill('#parcel','Guntur')
        assert buy.locator('#parcels .card').count()==1
        buy.click('[data-act=clearSearch]')
        assert buy.locator('#parcels .card').count()==3
        print('PASS parcel review, cancellation, approval and search',flush=True)
        def update(page):
            page.get_by_text('Check for updates').click()
            ready(page)
        def action(page,act):
            page.locator('[data-act='+act+']').first.click()
            ready(page)
        action(buy,'buy')
        update(sel)
        action(sel,'grant')
        update(buy)
        action(buy,'open')
        buy.get_by_text('Demonstration parcel').wait_for()
        action(buy,'checkout')
        assert buy.locator('[data-act=pay]').is_disabled()
        buy.locator('[value=UPI]').check()
        buy.locator('#agree').check()
        if os.environ.get('PAY_CAPTURE'):
            buy.screenshot(path='/workspace/Payment.png')
        buy.set_viewport_size({'width':390,'height':844})
        assert buy.evaluate('document.body.scrollWidth')<=390
        buy.set_viewport_size({'width':1440,'height':930})
        action(buy,'pay')
        buy.get_by_text('Payment recorded',exact=True).wait_for()
        assert 'UPI' in buy.locator('.paymentForm').inner_text()
        action(buy,'receipt')
        buy.wait_for_selector('[data-act=printRecord]')
        action(buy,'close')
        buy.click('[data-k=dash]')
        ready(buy)
        for signer in [sel,buy,ins]:
            update(signer)
            action(signer,'open')
            action(signer,'sign')
        assert ins.locator('.yes').count()==3
        action(ins,'open')
        action(ins,'final')
        update(buy)
        action(buy,'open')
        buy.wait_for_selector('[data-act=printRecord]')
        assert buy.locator('.record pre').count()==6
        assert buy.locator('[data-act=dl]').count()==1
        if os.environ.get('CAPTURE'):
            buy.pdf(path='/workspace/Example-Registration.pdf',format='A4',margin=dict(top='20mm',left='18mm',right='18mm'))
            buy.screenshot(path='/workspace/Transfer.png')
        action(buy,'close')
        print('PASS three signatures, registration and buyer document access',flush=True)
        ins.click('[data-k=ledger]')
        ins.click('[data-act=audit]')
        ins.get_by_text('Audit passed',exact=False).wait_for()
    finally:
        for p in processes:p.terminate();p.wait()
