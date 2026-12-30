"""Firefox tests for history, filters, metadata requests and clear-all. Fully offline."""
from test_quickview import SCRIPT, STUBS, tile
from playwright.sync_api import sync_playwright, expect

def review(browser,domain):
    p=browser.new_page(viewport={'width':1000,'height':700},accept_downloads=True)
    errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    url='https://civitai.'+domain+('/images?tags=42' if domain=='red' else '/models/1/gallery')
    style='feed' if domain=='red' else 'model'
    markup="""<!doctype html><style>body{margin:0}main{display:grid;grid-template-columns:230px 230px}
    article{width:220px;position:relative;height:365px}a{display:block}
    button{padding:3px}</style><input><main class="gallery_queries">"""
    markup+=''.join(tile(i,style) for i in range(1,11))+'</main>'
    def route(r):
        if r.request.resource_type=='document':
            r.fulfill(content_type='text/html',body=markup)
        else:
            r.fulfill(content_type='image/svg+xml',body='<svg xmlns="http://www.w3.org/2000/svg" width="400" height="500"/>')
    p.route('**/*',route)
    p.add_init_script(STUBS+"""
        window.requests=[];
        window.fetch=async function(url) {
          const id=JSON.parse(new URL(url).searchParams.get('input')).json.id;
          requests.push(id);
          if(id===1) await new Promise(resolve=>setTimeout(resolve,500));
          if(id===2 && requests.filter(i=>i===2).length===1) return {ok:false};
          return {ok:true,json:async()=>({result:{data:{json:{meta:{prompt:'prompt '+id}}}}})};
        };
    """)
    p.goto(url)
    p.evaluate(SCRIPT)
    ui=p.locator('#civitai-quickview')
    key=p.keyboard.press
    def at(i):
        expect(ui.locator('#id')).to_have_text(f'#{i}',timeout=3000)
        expect(ui.locator("#position")).to_have_text(f"Image {i}")
    def skip(name):
        ui.locator(f'[data-skip="{name}"]').click()
    def state(i):
        return p.evaluate('i=>marks["views."+(i%256)]?.[i]||[0,0]',i)
    def press(i,name,disabled=False):
        p.locator(f'#c{i} button[aria-label="{name} reaction"]').evaluate(
          "(b,disabled)=>{b.dataset.variant='light';b.disabled=disabled}",disabled)
    first=p.locator('#c1 img')
    first.hover()
    p.wait_for_function("!!marks['views.1']",timeout=6000)
    assert state(1)[0] and not state(1)[1] and state(5)==[0,0]
    key('Space')
    at(1)
    # The gallery filter skips the first two rows and ignores preloaded items.
    skip('gallery')
    key('ArrowRight')
    at(5)
    p.wait_for_timeout(1300)
    assert state(5)[1] and not state(5)[0]
    assert state(6)==[0,0] and not p.evaluate('requests')
    skip('gallery')
    key('k')
    at(1)
    skip('opened')
    key('j')
    at(5)  # forward replays the path, even with skip opened on
    key('j')
    at(6)
    key('k')
    at(5)
    skip('opened')
    skip('reacted')
    press(6,'Heart')
    key('j')
    at(6)  # existing path wins over the new reaction
    key('j')
    at(7)
    key('5')
    key('k')
    at(6)
    key('j')
    at(7)
    key('j')
    at(8)
    # Local thumbs down and all active native buttons clear without adding any.
    key('5')
    key('f')
    press(8,'Heart')
    press(8,'Laugh')
    key('0')
    p.wait_for_timeout(150)
    assert p.evaluate('events')==[['c8','Heart reaction'],['c8','Laugh reaction']]
    assert p.evaluate('marks.dislikes')==['7'] and p.evaluate('marks.stars')==['8']
    key('0')
    assert p.evaluate('events.length')==2
    key('Escape')
    assert state(8)[1] and not state(8)[0]
    first.hover()
    press(1,'Like')
    press(1,'Heart',True)
    key('5')
    p.locator('input').focus()
    key('0')
    assert p.evaluate('events.length')==2
    p.locator('input').evaluate('e=>e.blur()')
    key('Control+0')
    assert p.evaluate('events.length')==2
    key('0')
    assert p.evaluate('events.slice(2)')==[['c1','Like reaction']]
    assert p.evaluate('marks.dislikes')==['7']
    # Reopen without issuing duplicates. Check late responses, errors and retry.
    key('Space')
    at(1)
    skip('reacted')
    key('i')
    key('i')
    key('i')
    key('j')
    at(2)
    expect(ui.locator('aside')).to_contain_text('unavailable')
    key('i')
    key('i')
    expect(ui.locator('aside')).to_contain_text('prompt 2')
    p.wait_for_timeout(560)
    expect(ui.locator('aside')).to_contain_text('prompt 2')
    key('k')
    at(1)
    expect(ui.locator('aside')).to_contain_text('prompt 1')
    key('Escape')
    first.hover()
    key('i')
    expect(ui.locator('aside')).to_contain_text('prompt 1')
    assert p.evaluate('requests')==[1,2,2]
    key('Escape')
    assert 'prompt ' not in str(p.evaluate('marks'))
    assert state(1)[1]>=state(1)[0]>0
    p.evaluate("menus[3]()")
    expect(ui.locator('#history')).to_be_visible()
    ui.locator('#history input').fill('8')
    expect(ui.locator('#history tbody tr')).to_have_count(1)
    with p.expect_download(timeout=4000) as d:
        ui.locator('#export').click()
    csv=d.value.path().read_text()
    assert 'last_gallery_utc,last_quickview_utc' in csv and '8,,' in csv
    ui.locator('#done').click()
    # Restore the same userscript storage on the other origin.
    p.evaluate("menus[menuInfo.findIndex(m=>m.id==='cq-skip-opened')]()")
    saved=p.evaluate('marks')
    p.goto(url.replace('civitai.'+domain,'civitai.'+('com' if domain=='red' else 'red')))
    p.evaluate('data=>window.marks=data',saved)
    p.evaluate(SCRIPT)
    first.hover()
    key('Space')
    at(1)
    expect(ui.locator('[data-skip=opened]')).to_have_attribute('aria-pressed','true')
    key('j')
    at(3)
    key('Escape')
    assert not errors, errors
    p.close()
    print('PASS review',domain,flush=True)

if __name__=='__main__':
    with sync_playwright() as pw:
        browser=pw.firefox.launch()
        for domain in ['com','red']:
            review(browser,domain)
        browser.close()
