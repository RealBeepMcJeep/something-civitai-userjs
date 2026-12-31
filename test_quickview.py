"""Offline integration tests. All page, image and API traffic is intercepted."""
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

SCRIPT = Path(__file__).with_name("civitai-quickview.user.js").read_text()
STUBS = """
window.marks = {};
window.menus = [];
window.GM_getValue = (k,d)=>k in marks?marks[k]:d;
window.GM_setValue = (k,v)=>marks[k]=v;
window.menuInfo=[];
window.GM_registerMenuCommand = (caption,fn,opts={})=>{
  const id=opts.id||caption;
  let i=menuInfo.findIndex(m=>m.id===id);
  if(i===-1)i=menus.length;
  menuInfo[i]={caption,id,...opts};menus[i]=fn;
  return id;
};
window.events=[];
window.addEventListener("click", e=>{
  const b=e.target.closest('button');
  if(!b) return;
  const card=b.closest('article');
  if(!card) return;
  const label=b.getAttribute('aria-label');
  if(label==='Add reaction'){
    setTimeout(()=>{b.outerHTML='<button data-variant="subtle" aria-label="Cry reaction">Cry</button>'},60);
  }else if(label==='More options'){
    const m=document.createElement('div');
    m.setAttribute('role','menu');
    m.id='menu'+card.id;
    m.innerHTML='<button role="menuitem">Save image to collection</button>';
    m.firstChild.onclick=()=>{events.push([card.id,'Collection']);m.remove()};
    document.body.append(m);
  }else if(label.endsWith(' reaction')){
    events.push([card.id,label]);
    b.dataset.variant=b.dataset.variant==='light'?'subtle':'light';
  }
});
"""
def tile(i, style):
    attr = {'feed':'data-images-card', 'model':'data-masonry-item','carousel':'class="relative w-full"'}[style]
    return f"""<article id="c{i}" {attr}>
        <a href="/images/{i}"><img src="https://image.civitai.com/id/{i}/width=450/img.jpg" width="220" height="230"></a>
        <button aria-label="More options" aria-controls="menuc{i}">…</button>
        <button aria-label="Laugh reaction">Laugh</button>
        <button aria-label="Heart reaction">Heart</button>
        <button aria-label="Like reaction">Like</button>
        <button aria-label="Add reaction">+</button></article>"""

def run(browser, domain, style):
    p=browser.new_page(viewport={'width':1100,'height':730})
    errors=[]
    p.on("pageerror",lambda e:errors.append(str(e)))
    page='/images?sort=Newest&tags=12' if style=='feed' else '/models/999/test?modelVersionId=8'
    url='https://civitai.'+domain+page
    markup="""<!doctype html><style>body{margin:0;height:2800px}main{display:flex;gap:30px}
    article{width:220px;position:relative}a{display:block}button{padding:3px}</style><input><main class="x_queries">"""
    # DOM order differs from the visible order, as on a column-based grid.
    markup+='<div>'+tile(1,style)+tile(3,style)+'</div><div>'+tile(2,style)+tile(4,style)+'</div></main>'
    markup+='<div class="x_queries">'+tile(5,'feed')+'</div>'
    def route(r):
        if r.request.resource_type=='document':
            r.fulfill(content_type='text/html',body=markup)
        elif 'image.getGenerationData' in r.request.url:
            r.fulfill(json={'result':{'data':{'json':{'meta':{'prompt':'sample prompt','seed':12345}}}}})
        else:
            r.fulfill(content_type='image/svg+xml',body='<svg xmlns="http://www.w3.org/2000/svg" width="420" height="500"/>')
    p.route('**/*',route)
    p.add_init_script(STUBS)
    p.goto(url)
    p.evaluate(SCRIPT)
    ui=p.locator('#civitai-quickview')
    view=ui.locator('section')
    key=p.keyboard.press
    first=p.locator('#c1 img')
    first.hover()
    p.locator('input').focus()
    key('1')
    assert p.locator('input').input_value()=='1'
    p.locator('input').evaluate("e=>e.blur()")
    key('Control+1')
    key('Meta+2')
    assert not p.evaluate('events')
    # A private rating works from either surface and never dispatches a site action.
    thumb=p.locator('#c1 [data-cq-down]')
    down=ui.locator('button[data-k="5"]')
    key('Control+5')
    key('Meta+5')
    expect(thumb).to_have_attribute('aria-pressed','false')
    p.keyboard.down('5')
    p.keyboard.down('5')
    p.keyboard.up('5')
    expect(thumb).to_have_attribute('aria-pressed','true')
    assert p.evaluate('marks.dislikes')==['1']
    key('Space')
    expect(down).to_have_attribute('aria-pressed','true')
    key('j')
    expect(down).to_have_attribute('aria-pressed','false')
    key('5')
    assert p.evaluate('marks.dislikes')==['1','2']
    expect(ui.locator('#id')).to_have_text('#2')
    down.click()
    assert p.evaluate('marks.dislikes')==['1']
    key('Escape')
    first.hover()
    thumb.click()
    assert p.evaluate('marks.dislikes')==[]
    expect(view).to_be_hidden()
    first.hover()
    key('5')
    # Simulate another domain reading this script's shared GM storage.
    saved=p.evaluate('marks')
    p.goto(url.replace('civitai.'+domain,'civitai.'+('com' if domain=='red' else 'red')))
    p.evaluate('state=>window.marks=state',saved)
    p.evaluate(SCRIPT)
    expect(thumb).to_have_attribute('aria-pressed','true')
    p.evaluate('menus[2]()')
    ui.locator('dialog button',has_text='Remove').click()
    ui.locator('dialog button',has_text='Close').click()
    expect(thumb).to_have_attribute('aria-pressed','false')
    assert p.evaluate('marks.dislikes')==[]
    assert not p.evaluate('events')
    p.goto(url)
    p.evaluate(SCRIPT)
    first.hover()
    for i,name in enumerate(['Like','Heart','Laugh','Cry'],1):
        key(str(i))
        p.wait_for_function("n=>events.length===n",arg=2*i-1,timeout=1800)
        assert p.evaluate('events.at(-1)')==['c1',name+' reaction']
        p.wait_for_timeout(90)
        key(str(i))
        p.wait_for_timeout(90)
        assert p.evaluate('events.length')==i*2
    p.keyboard.down('1')
    p.keyboard.down('1')
    p.keyboard.up('1')
    assert p.evaluate('events.length')==9
    key('Space')
    expect(view).to_be_visible()
    expect(ui.locator('#id')).to_have_text('#1')
    key('ArrowRight')
    expect(ui.locator('#id')).to_have_text('#2')
    # Deliberately leave the mouse over tile one.
    for i,name in enumerate(['Like','Heart','Laugh','Cry'],1):
        key(str(i))
        button=ui.locator(f'button[data-k="{i}"]')
        # The viewer lights up at once and Civitai's button is clicked a frame later.
        expect(button).to_have_attribute('aria-pressed','true',timeout=1800)
        p.wait_for_function("name=>events.at(-1)?.join()==='c2,'+name+' reaction'",arg=name,timeout=1800)
        p.wait_for_timeout(100)
        key(str(i))
        expect(button).to_have_attribute('aria-pressed','false',timeout=1800)
    key('i')
    expect(ui.locator('aside')).to_contain_text('sample prompt')
    key('i')
    key('j')
    expect(ui.locator('#id')).to_have_text('#3')
    key('ArrowUp')
    key('k')
    expect(ui.locator('#id')).to_have_text('#1')
    key('f')
    assert p.evaluate('marks.stars')==['1']
    key('5')
    assert p.evaluate('marks.stars')==['1'] and p.evaluate('marks.dislikes')==['1']
    key('5')
    assert p.evaluate('marks.stars')==['1']
    key('h')
    expect(ui.locator('#id')).to_have_text('#2')
    key('Escape')
    expect(view).to_be_hidden()
    assert p.url==url and p.evaluate('scrollY')==0
    p.locator('#c1').hover()
    key('h')
    assert p.evaluate('marks.hidden')==[]
    first.click()
    expect(view).to_be_visible()
    key('c')
    p.wait_for_function("events.at(-1)[1]==='Collection'",timeout=1800)
    assert p.evaluate('events.at(-1)')==['c1','Collection']
    expect(view).to_be_hidden()
    p.locator('#c3 img').hover()
    key('Space')
    before=p.evaluate('events.length')
    # Moving on while the row expands must not lose the reaction or retarget it.
    key('4')
    key('ArrowRight')
    p.wait_for_function('n=>events.length>n',arg=before,timeout=1800)
    p.wait_for_timeout(180)
    assert p.evaluate('n=>events.slice(n)',before)==[['c3','Cry reaction']]
    before+=1
    p.locator('#c4 a').evaluate("a=>a.href='/images/901'")
    key('1')
    assert p.evaluate('events.length')==before
    key('Escape')
    first.evaluate("e=>e.style.filter='blur(10px)'")
    first.hover()
    key('2')
    assert p.evaluate('events.length')==before
    first.evaluate("e=>e.style.filter=''")
    first.hover()
    key('Space')
    p.evaluate("history.pushState({},'', '/models/999?new=1')")
    expect(view).to_be_hidden(timeout=2000)
    assert not errors,errors
    p.close()
    print('PASS',domain,style,flush=True)

if __name__=='__main__':
    with sync_playwright() as pw:
        firefox=pw.firefox.launch()
        for domain in ('com','red'):
            for style in ('feed','model','carousel'):
                run(firefox,domain,style)
        firefox.close()
