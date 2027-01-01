"""Firefox integration tests with synthetic images and an offline GM transport."""
from hashlib import sha256
from playwright.sync_api import sync_playwright, expect
from test_quickview import SCRIPT, STUBS, tile

TRANSPORT = r"""
window.log = [];
window.problems = [];
window.mode = "ready";
window.polls = 0;
window.uploaded = false;
window.lookups = [];
window.conflict = true;
window.attempt = 0;

Object.defineProperty(navigator,'clipboard',{value:{writeText:async v=>window.copied=v}});
window.GM_xmlhttpRequest = opts => {
  const {url,data,method,headers}=opts;
  const image=url.startsWith('https://image.civitai.com/');
  const path=image ? new URL(url).pathname : url.slice(expectedBase.length);
  const timer=setTimeout(()=>{
    try {
      const check=(b,msg)=>{if(!b)throw Error(msg)};
      check(opts.anonymous && opts.responseType==='arraybuffer','request options');
      check(!headers.Authorization && !/[a-f0-9]{64}/.test(url),'unexpected secret');
      log.push(path);
      const reply=(object,status=200)=>opts.onload({
        status,response:object instanceof ArrayBuffer?object:new TextEncoder().encode(JSON.stringify(object)).buffer
      });
      if(image){
        check(method==='GET' && path.includes('/original=true/'),'original');
        const bytes=new Uint8Array(mode==='chunk'?1048580:32);
        bytes.set([255,216,255,Number(path.split('/')[2])]);
        reply(bytes.buffer);return;
      }
      check(url.startsWith(expectedBase+'/v1/'),'wrong API endpoint');
      if(path==='/v1/features/lookup'){
        const q=JSON.parse(data);
        check(method==='POST' && headers['Content-Type']==='application/json','lookup');
        check(q.tags.limit===50 && q.tags.minScore===0.35 && !q.vectors,'tag options');
        const sha=q.sha256[0];
        check(sha.length===64,'digest');
        window.lastHash=sha;lookups.push(sha);
        if(mode==='retry' && !attempt++)return reply({error:{retryAfterMs:50}},503);
        const ready={status:'ready',kind:'tagger',tags:[{tag:'forest',score:.7564},{tag:'moon',score:.9999}]};
        let model=ready;
        if(mode==='invalid')model={status:'failed',reason:'decode_error'};
        if(mode==='pending' && polls++<1)model={status:'pending'};
        if(['miss','chunk'].includes(mode)){
          model=uploaded!==sha?(mode==='chunk'?{status:'failed',reason:'resubmit'}:{status:'missing'}):
                (polls++<1?{status:'pending'}:ready);
        }
        return reply({results:[{sha256:sha,models:{'pixai-v1':model,'wd-eva02-v3':model}}]});
      }
      check(method==='POST' || method==='PUT' || method==='GET','method');
      if(path==='/v1/extractions'){
        check(headers['Content-Type']==='application/vnd.parallax.extract','single type');
        const raw=new Uint8Array(data), nl=raw.indexOf(10);
        const meta=JSON.parse(new TextDecoder().decode(raw.slice(0,nl)));
        check(meta.sha256===lastHash && meta.byteLength===32 && meta.mediaKind==='image','single meta');
        check(raw.length===nl+33 && raw[nl+1]===255 && raw[nl+4]===1,'binary payload');
        uploaded=lastHash;
        return reply({state:'queued'},202);
      }
      if(path==='/v1/extract-sessions'){
        const q=JSON.parse(data);
        check(q.byteLength===1048580 && q.sha256===lastHash,'chunk meta');
        return reply({partSize:1048576,token:'example',sessionId:'mock-session'},201);
      }
      check(headers['x-session-token']==='example','session token');
      if(path==='/v1/extract-sessions/mock-session/content'){
        check(method==='PUT' && headers['Content-Type']==='application/octet-stream','part');
        if(conflict){
          conflict=false;
          check(headers['Content-Range']==='bytes 0-1048575/1048580' && data.byteLength===1048576,'first range');
          return reply({error:{code:'conflict'}},409);
        }
        check(headers['Content-Range']==='bytes 1048576-1048579/1048580' && data.byteLength===4,'last range');
        return reply({state:'open',receivedBytes:1048580});
      }
      if(path==='/v1/extract-sessions/mock-session' && method==='GET')return reply({state:'open',receivedBytes:1048576});
      check(path==='/v1/extract-sessions/mock-session/finalize' && method==='POST','finalize');
      uploaded=lastHash;
      return reply({state:'queued'},202);
    }catch(e){problems.push(String(e));opts.onerror()}
  },10);
  return {abort(){clearTimeout(timer);opts.onabort()}};
};
"""


def check(browser, domain, base):
    p = browser.new_page(viewport={"width": 1440, "height": 880})
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    style = "feed" if domain == "com" else "model"
    url = "https://civitai." + domain + ("/images?tags=56" if style == "feed" else "/models/999/test")
    markup = """<!doctype html><style>main{display:flex;gap:30px}article{position:relative;width:220px}
    a{display:block}</style><script id="__NEXT_DATA__" type="application/json">
    {"props":{"pageProps":{"session":{"user":{"id":23}}}}}</script>
    <input><main class="gallery_queries">""" + tile(1, style) + tile(2, style) + "</main>"
    p.route("**/*", lambda r: r.fulfill(content_type="text/html", body=markup)
            if r.request.resource_type == "document" else r.fulfill(content_type="image/svg+xml",
              body='<svg xmlns="http://www.w3.org/2000/svg" width="400" height="500"/>'))
    p.add_init_script(STUBS + TRANSPORT)
    key = p.keyboard.press
    box = p.locator("#civitai-quickview #parallax")
    button = p.locator('#civitai-quickview button[data-k="p"]')
    def init(mode, enabled=True, saved=None):
        p.goto(url)
        p.evaluate("v=>{mode=v[0];marks=v[1]}", [mode, saved or {}])
        p.evaluate("v=>window.expectedBase=v", base)
        if enabled and saved is None:
            p.evaluate("marks['parallax.origin']=expectedBase")
        p.evaluate(SCRIPT.replace("mode: 'closed'", "mode: 'open'"))
        p.locator("#c1 img").hover()

    def ready():
        expect(box.locator(".px-bar")).to_have_count(4, timeout=8000)
        assert box.locator(".px-bar b").all_text_contents() == ["1.000","0.756"]*2
        assert not p.evaluate("problems") and not errors, (p.evaluate("problems"), errors)

    init("ready", False)
    key("Space")
    p.wait_for_timeout(300)
    assert p.evaluate("log.length") == 0
    key("p")  # open settings without sending anything
    p.locator("#preferences #endpoint").fill(base + "///")
    p.locator("#preferences #apply").click()
    assert p.evaluate("marks['parallax.origin']") == base
    p.locator("#preferences #done").click()
    # Tags never open the panel by themselves.
    expect(button).to_have_text("P · Tags")
    p.wait_for_function("lookups.length===1")
    p.wait_for_timeout(200)
    expect(box).to_be_hidden()
    expect(button).to_have_attribute("aria-pressed", "false")
    key("p")
    ready()
    expect(button).to_have_attribute("aria-pressed", "true")
    assert p.evaluate("lastHash") == sha256(bytes([255,216,255,1])+bytes(28)).hexdigest()
    assert p.evaluate("log") == ["/id/1/original=true/img.jpg", "/v1/features/lookup"]
    box.get_by_title("Copy PixAI tags").click()
    assert p.evaluate("copied") == "moon, forest"
    button.click()
    expect(box).to_be_hidden()
    expect(button).to_have_attribute("aria-pressed", "false")
    button.click()
    ready()
    assert not p.evaluate("uploaded")
    saved = p.evaluate("marks")
    init("pending", saved=saved)
    key("Space")
    ready()
    assert p.evaluate("log") == ["/v1/features/lookup"]*2
    init("miss", saved=saved)
    key("Space")
    expect(button).to_have_text("P · Analyze")
    assert p.evaluate("log") == ["/v1/features/lookup"]
    key("p")
    p.wait_for_function("uploaded")
    # Closing the panel leaves the job running.
    key("p")
    expect(box).to_be_hidden()
    key("p")
    ready()
    assert p.evaluate("log.filter(x=>x.endsWith('/extractions')).length") == 1
    init("chunk")
    key("p")  # explicit submission from hover, including session resume
    ready()
    assert p.evaluate("uploaded && !conflict")
    init("invalid")
    key("p")
    expect(box).to_contain_text("decode_error")
    assert p.evaluate("log.length") == 2
    init("retry")
    key("Space")
    key("p")
    ready()
    assert p.evaluate("attempt") == 2
    init("miss")
    key("p")
    p.wait_for_function("uploaded")
    key("ArrowRight")
    expect(p.locator("#civitai-quickview #id")).to_have_text("#2")
    expect(button).to_have_text("P · Analyze")
    p.wait_for_function("lookups.filter(h=>h===uploaded).length >= 3")
    assert sha256(bytes([255,216,255,2])+bytes(28)).hexdigest() in p.evaluate("lookups")
    # An open panel stays open and says what this image needs. Closed stays closed.
    expect(box).to_contain_text("No tags yet")
    box.get_by_title("Hide Parallax tags").click()
    expect(box).to_be_hidden()
    expect(button).to_have_attribute("aria-pressed", "false")
    key("ArrowLeft")
    expect(button).to_have_text("P · Tags")
    p.wait_for_timeout(300)
    expect(box).to_be_hidden()
    key("p")
    ready()
    key("Escape")
    p.locator("#c1 img").hover()
    key("Space")
    ready()
    assert p.evaluate("log.filter(x=>x.endsWith('/extractions')).length") == 1
    assert not errors and not p.evaluate("problems")
    p.close()
    print("PASS Parallax", domain, base, flush=True)


if __name__ == "__main__":
    with sync_playwright() as playwright:
        firefox = playwright.firefox.launch()
        for site in ["com", "red"]:
            check(firefox, site, "http://127.0.0.1:22911")
            check(firefox, site, "https://parallax.example.org/api/feature")
        firefox.close()

