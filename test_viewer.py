"""Offline viewer geometry, prompt copying and public API fallback in Firefox."""
from playwright.sync_api import sync_playwright, expect
from test_quickview import SCRIPT, STUBS, tile
from test_parallax import TRANSPORT


def run(browser, domain):
    page = browser.new_page(viewport={"width": 1440, "height": 900})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    html = """<!doctype html><script id="__NEXT_DATA__" type="application/json">
    {"props":{"pageProps":{"session":{"user":{"id":17}}}}}</script>
    <style>main{display:flex}article{position:relative;width:225px}a{display:block}</style>
    <main class="test_queries">""" + ''.join(tile(i, "feed") for i in range(1, 7)) + "</main>"
    art = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 880" width="640" height="880">
    <rect width="640" height="880" fill="#22455e"/><circle cx="320" cy="345" r="150" fill="#ffb363"/>
    <path fill="#0f262f" d="M0 520L180 350 360 530 480 450 640 580V880H0Z"/></svg>"""
    page.route("**/*", lambda r: r.fulfill(content_type="text/html", body=html)
               if r.request.resource_type == "document" else r.fulfill(content_type="image/svg+xml", body=art))
    tags = "sunset sky mountains tree forest landscape water outdoors reflection lake dark_sky snow mountain_peak grass river rocks clouds orange_sky scenery long_example_tag_for_testing distant_hills stars clouds_at_dusk pine_trees".split()
    page.add_init_script(STUBS + TRANSPORT.replace("let model=ready;", """
        ready.tags=window.tags.map((tag,i)=>({tag,score:0.998-i*0.019}));
        let model=ready;
    """) + """
    marks['parallax.open']=true;
    window.expectedBase=marks['parallax.origin']='https://parallax.example.org/api/feature';
    window.calls=[];
    window.GM_setClipboard=s=>window.copied=s;
    window.fetch=async (url, opts)=>{
      const u=new URL(url), path=u.pathname;
      if(u.origin!==location.origin || opts.credentials!=='same-origin') throw Error('Unexpected request');
      calls.push(path);
      if(path.startsWith('/images/')){
        const id=Number(path.split('/').pop());
        if(id===3)return new Response('',{status:403});
        const props={session:{user:{id:17}},trpcState:{queries:[
          {queryKey:[['image','get'],{input:{id}}],state:{data:{id,nsfwLevel:1,hideMeta:id===4}}}
        ]}};
        return new Response('<script id="__NEXT_DATA__">'+JSON.stringify({props:{pageProps:props}})+'</script>');
      }
      if(path.endsWith('getVotableTags'))return Response.json({result:{data:{json:[]}}});
      if(path.endsWith('getGenerationData')) return new Response('',{status:401});
      if(path==='/api/v1/images'){
        const id=Number(u.searchParams.get('imageId'));
        if(u.searchParams.get('withMeta')!=='true'||u.searchParams.get('limit')!=='1')throw Error();
        if(id===2)await new Promise(resolve=>setTimeout(resolve,650));
        const meta={prompt:'Sunset over the mountains '+id,negativePrompt:'noise',steps:20,seed:35};
        if(id===3)return Response.json({items:[{id:888,meta}]});
        if(id===6)return Response.json({items:[{id,meta:{id:999,meta}}]});
        return Response.json({items:[{id,meta:id===1?{id,meta}:meta}]});
      }
      throw Error('Unexpected path '+path);
    };
    """)
    page.goto("https://civitai." + domain + "/images?tags=123")
    page.evaluate("v=>window.tags=v", tags)
    page.evaluate(SCRIPT)
    ui = page.locator("#civitai-quickview")
    key = page.keyboard.press
    button = ui.locator('[data-k=prompt]')
    panel = ui.locator('#parallax')
    info = ui.locator("aside")
    img = ui.locator('#stage img')

    def check_layout():
        box = img.bounding_box()
        assert abs(box["x"] + box["width"]/2 - page.viewport_size["width"]/2) < 1, box
        assert abs(box["y"] + box["height"]/2 - page.viewport_size["height"]/2) < 1, box
        if panel.is_visible():
            assert panel.bounding_box()["width"] <= box["x"] + 1
        if info.is_visible():
            assert info.bounding_box()["x"] >= box["x"] + box["width"] - 1
        for element in [ui.locator(".prev"),ui.locator(".next"),button,ui.locator('output')]:
            rect = element.bounding_box()
            if rect:
                assert rect["y"] >= box["y"] + box["height"] - 1
        return box

    page.locator("#c1 img").click()
    expect(panel.locator(".px-bar:visible")).to_have_count(40)
    a,b = [node.bounding_box() for node in panel.locator(".px-model").all()]
    assert a["x"] + a["width"] <= b["x"] and a["y"] == b["y"]
    assert panel.locator(".px-bar").first.bounding_box()["height"] < 25
    assert not page.evaluate("calls")
    original = check_layout()
    panel.get_by_title("Hide Parallax tags").click()
    assert check_layout() == original
    button.click()
    page.wait_for_function("window.copied==='Sunset over the mountains 1'")
    expect(info).to_be_hidden()
    calls = page.evaluate("calls")
    assert calls.count('/api/v1/images') == 1
    key("Enter")
    expect(info).to_contain_text("Sunset over the mountains 1")
    expect(info).to_contain_text("public API")
    assert check_layout() == original
    key("p")
    expect(panel).to_be_visible()
    key("1")
    expect(ui.locator("footer output:visible")).to_contain_text("added")
    assert check_layout() == original
    assert calls == page.evaluate("calls")
    for width in [1920, 1280, 1024, 800, 1440]:
        page.set_viewport_size({"width":width,"height":900})
        check_layout()
        if width >= 1024:
            first, second = [el.bounding_box() for el in panel.locator(".px-model").all()]
            assert first["y"] == second["y"]
    key("i")
    key("ArrowRight")
    button.click()
    page.wait_for_function("calls.filter(p=>p==='/api/v1/images').length===2")
    key("ArrowRight")
    page.wait_for_timeout(800)
    assert page.evaluate("copied") == "Sunset over the mountains 1"
    key("Enter")
    expect(info).to_contain_text("HTTP 403")
    expect(info).to_contain_text("signed-in account")
    expect(info).not_to_contain_text("Sunset")
    key("ArrowRight")
    expect(info).to_contain_text("hidden the prompts")
    assert page.evaluate("calls.filter(p=>p==='/api/v1/images').length") == 3
    key("ArrowRight")
    expect(info).to_contain_text("Sunset over the mountains 5")
    key("ArrowRight")
    expect(info).to_contain_text("HTTP 401")
    expect(info).not_to_contain_text("Sunset")
    assert not errors, errors
    page.close()
    print("PASS viewer",domain,flush=True)


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.firefox.launch()
        for domain in ("com","red"):
            run(browser,domain)
        browser.close()
