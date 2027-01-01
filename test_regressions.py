"""Offline regressions: shared marks, long skip searches, reactions, video, layout and preloading."""
import json
import re
from playwright.sync_api import expect, sync_playwright
from test_quickview import SCRIPT, STUBS, tile

SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="420" height="500"/>'
STYLE = """<!doctype html><style>body{margin:0;height:2800px}main{display:flex;gap:30px}
article{width:220px;position:relative}a{display:block}</style><main class="x_queries">"""
GRID = STYLE + "".join(tile(i, "feed") for i in (1, 2, 3, 4)) + "</main>"
# Mounts only the rows near the viewport, like Civitai's virtualized feed.
VIRTUAL = """<!doctype html><style>body{margin:0}main{position:relative}
article{position:absolute;width:220px;height:240px}a{display:block}</style><main class="x_queries"></main><script>
const main=document.querySelector('main'),total=TOTAL,mounted=new Map();
main.style.height=Math.ceil(total/4)*250+'px';
function draw(){
  const a=Math.max(0,Math.floor((scrollY-1000)/250)),z=Math.ceil((scrollY+innerHeight+1000)/250);
  for(const [i,e] of mounted) if(i<a*4||i>=z*4){e.remove();mounted.delete(i)}
  for(let i=a*4;i<Math.min(total,z*4);i++) if(!mounted.has(i)){
    const e=document.createElement('article');e.dataset.imagesCard='';
    e.style.cssText=`top:${Math.floor(i/4)*250}px;left:${i%4*250}px`;
    e.innerHTML=`<a href="/images/${i+1}"><img src="https://image.civitai.com/id/${i+1}/width=450/i.jpg" width=220 height=230></a>`;
    main.append(e);mounted.set(i,e);
  }
}
addEventListener('scroll',draw);draw();
</script>"""


def load(browser, domain, markup, seed="", script=SCRIPT, path="/images"):
    p = browser.new_page(viewport={"width": 1100, "height": 730})
    p.errors = []
    p.on("pageerror", lambda e: p.errors.append(str(e)))
    p.route("**/*", lambda r: r.fulfill(content_type="text/html", body=markup)
            if r.request.resource_type == "document" else r.fulfill(content_type="image/svg+xml", body=SVG))
    p.add_init_script(STUBS + seed)
    p.goto(f"https://civitai.{domain}{path}")
    p.evaluate(script)
    p.wait_for_function("!!document.querySelector('[data-cq-tile]')")
    return p


def finish(*pages):
    for p in pages:
        assert not p.errors, p.errors
        p.close()


def marks(browser, domain):
    for key, name in (("f", "stars"), ("h", "hidden"), ("5", "dislikes")):
        for focus in (True, False):
            a, b = load(browser, domain, GRID), load(browser, domain, GRID)
            a.locator("#c1 img").hover()
            a.keyboard.press(key)
            # Violentmonkey shares values between tabs. Focus may not have fired yet.
            b.evaluate("([m,focus])=>{window.marks=m;if(focus)dispatchEvent(new Event('focus'))}",
                       [a.evaluate("marks"), focus])
            b.locator("#c2 img").hover()
            b.keyboard.press(key)
            assert b.evaluate("marks")[name] == ["1", "2"], (name, focus)
            b.keyboard.press(key)
            assert b.evaluate("marks")[name] == ["1"], (name, focus)
            finish(a, b)


def reactions(browser, domain):
    p = load(browser, domain, GRID)
    ui = p.locator("#civitai-quickview")
    p.locator("#c1 img").hover()
    p.keyboard.press("Space")
    p.keyboard.press("4")
    p.keyboard.press("j")
    expect(ui.locator("#id")).to_have_text("#2")
    expect(ui.locator("output")).to_have_text("😢 added  ·  #1")
    assert p.evaluate("events") == [["c1", "Cry reaction"]]
    # A recycled card must cancel, and say so, instead of reacting to its new image.
    p.keyboard.press("4")
    p.locator("#c2 a").evaluate("a=>a.href='/images/902'")
    expect(ui.locator("output")).to_contain_text("not sent")
    assert p.evaluate("events.length") == 1
    p.keyboard.press("Escape")
    # The same applies when the pointer leaves a thumbnail.
    p.locator("#c3 img").hover()
    p.keyboard.press("4")
    p.mouse.move(5, 600)
    p.wait_for_function("events.length===2", timeout=1800)
    assert p.evaluate("events[1]") == ["c3", "Cry reaction"]
    finish(p)


def video(browser, domain):
    img = '<img src="https://image.civitai.com/id/1/width=450/img.jpg" width="220" height="230">'
    clip = '<video src="https://image.civitai.com/id/1/width=450/a.mp4" width="220" height="230"></video>'
    assert img in GRID
    p = load(browser, domain, GRID.replace(img, clip))
    p.locator("#c1 video").click()
    expect(p.locator("#civitai-quickview section")).to_be_visible()
    assert p.url.endswith("/images")
    p.keyboard.press("Escape")
    # Native player controls on a card keep working.
    p.locator("#c1 video").evaluate("v=>{v.controls=true;v.closest('a').onclick=e=>e.preventDefault()}")
    p.locator("#c1 video").click()
    expect(p.locator("#civitai-quickview section")).to_be_hidden()
    finish(p)


def video_pages(browser, domain):
    """The videos page and a profile's video tab open Quickview like the images page."""
    def card(i):
        base = f"https://image.civitai.com/acct/uuid{i}/"
        return re.sub(r"<img[^>]*>", f'''<div onclick="window.toggled=true"><video draggable="true" preload="none" muted loop
            poster="{base}anim=false,transcode=true,width=450,optimized=true/{i}.jpeg" width="220" height="230">
            <source src="{base}transcode=true,width=450,optimized=true/{i}.webm" type="video/webm">
            <source src="{base}transcode=true,width=450,optimized=true/{i}.mp4" type="video/mp4"></video></div>''', tile(i, "feed"))
    markup = STYLE + "".join(map(card, (1, 2, 3))) + "</main>"
    follow = "window.followed=0;addEventListener('click',e=>{if(e.target.closest('a')){followed++;e.preventDefault()}});"
    for path in ("/videos", "/videos?tags=5&sort=Newest", "/user/Some_one/videos"):
        p = load(browser, domain, markup, follow, path=path)
        p.route("**/*.webm", lambda r: None)
        section = p.locator("#civitai-quickview section")
        id = p.locator("#civitai-quickview #id")
        p.locator("#c1 video").click()
        expect(section).to_be_visible()
        expect(id).to_have_text("#1")
        expect(p.locator("#civitai-quickview #stage video")).to_have_attribute(
            "src", "https://image.civitai.com/acct/uuid1/transcode=true,original=true/1.webm")
        p.keyboard.press("j")
        expect(id).to_have_text("#2")
        p.keyboard.press("Escape")
        expect(section).to_be_hidden()
        p.locator("#c3 video").hover()
        p.keyboard.press("Space")
        expect(id).to_have_text("#3")
        # Neither Civitai's link nor its play button got the click.
        assert p.evaluate("[followed,!!window.toggled]") == [0, False]
        assert p.url.endswith(path)
        p.keyboard.press("Escape")
        # Civitai changes pages without reloading. Leave other pages alone.
        p.evaluate("history.pushState({},'','/posts')")
        p.wait_for_timeout(600)
        p.locator("#c1 video").click()
        expect(section).to_be_hidden()
        assert p.evaluate("followed") == 1
        p.evaluate("u=>history.pushState({},'',u)", path)
        p.wait_for_timeout(600)
        p.locator("#c1 video").click()
        expect(section).to_be_visible()
        finish(p)


def more_pages(browser, domain):
    """Tool, hub, challenge and profile folder galleries open Quickview. Their neighbouring pages do not."""
    # A folder's overview shows cards in a plain grid, outside Civitai's masonry. Winners have no controls.
    overview = (STYLE.replace(' class="x_queries"', "") + '<p><a id="winner" href="/images/9"><img src="https://image.civitai.com/id/9/i.jpg"'
                ' width="100" height="100"></a></p><div style="display:flex;gap:20px">'
                + "".join(tile(i, "feed") for i in (1, 2, 3)) + "</div></main>")
    follow = "window.followed=0;addEventListener('click',e=>{if(e.target.closest('a')){followed++;e.preventDefault()}});"
    pages = [("/tools/some-tool?tools=5", GRID), ("/hubs/xK3f9a/my-hub", GRID), ("/hubs/xK3f9a", GRID),
             ("/challenges/12/a-challenge", GRID), ("/challenges/12", overview),
             ("/user/Some_one/folders/34?type=images", GRID), ("/user/Some_one/folders/34", overview)]
    for path, markup in pages:
        p = load(browser, domain, markup, follow, path=path)
        section, id = p.locator("#civitai-quickview section"), p.locator("#civitai-quickview #id")
        p.locator("#c1 img").click()
        expect(section).to_be_visible()
        expect(id).to_have_text("#1")
        p.keyboard.press("j")
        expect(id).to_have_text("#2")
        p.keyboard.press("k")
        expect(id).to_have_text("#1")
        p.keyboard.press("Escape")
        assert p.evaluate("followed") == 0 and p.url.endswith(path)
        if markup is overview:
            p.locator("#winner img").click()
            expect(section).to_be_hidden()
            assert p.evaluate("followed--") == 1
        finish(p)
    p = load(browser, domain, GRID, follow)
    for n, path in enumerate(("/tools", "/tools/", "/hubs", "/challenges", "/challenges/winners", "/challenges/create",
                              "/challenges/events/3/x", "/challenges/12/edit", "/user/Some_one/folders", "/user/Some_one")):
        p.evaluate("u=>history.pushState({},'',u)", path)
        p.wait_for_timeout(550)
        p.locator("#c1 img").click()
        expect(p.locator("#civitai-quickview section")).to_be_hidden()
        assert p.evaluate("followed") == n + 1, path
    finish(p)


def list_files(browser, domain):
    """Favorites, dislikes and hidden images survive a trip through a file, and import only adds."""
    seed = """{const old=Element.prototype.attachShadow;
      Element.prototype.attachShadow=function(o){const s=old.call(this,o);if(this.closest?.('#preferences')||this.parentNode?.id==='preferences')window.prefs=s;return s}}"""

    def settings(p):
        p.evaluate("menus[menuInfo.findIndex(m=>m.caption.endsWith('· Settings'))]()")
        p.evaluate("prefs.host.id='prefs'")
        return lambda s: p.evaluate_handle("s=>prefs.querySelector(s)", s).as_element()

    def bring(p, get, text):
        get("#file").set_input_files({"name": "lists.json", "mimeType": "application/json", "buffer": text.encode()})
        p.wait_for_function("prefs.querySelector('#loaded').textContent")
        return get("#loaded").inner_text()

    a = load(browser, domain, GRID, seed + "Object.assign(marks,{stars:['3','1'],dislikes:['2'],hidden:['4']});")
    get = settings(a)
    get("[data-page=lists]").click()
    assert "Local favorites · 2" in get("#sizes").inner_text()
    # Another tab added one since this page loaded.
    a.evaluate("marks.stars=[...marks.stars,'77']")
    with a.expect_download(timeout=4000) as d:
        get("#save").click()
    assert re.fullmatch(r"quickview-lists-\d{4}-\d\d-\d\d\.json", d.value.suggested_filename)
    text = d.value.path().read_text()
    data = json.loads(text)
    assert (data["favorites"], data["dislikes"], data["hidden"]) == (["3", "1", "77"], ["2"], ["4"])
    # Nothing else may leak into a file someone could share.
    assert set(data) == {"app", "format", "exported", "favorites", "dislikes", "hidden"}

    b = load(browser, "red" if domain == "com" else "com", GRID, seed + "Object.assign(marks,{stars:['1','9']});")
    get = settings(b)
    get("[data-page=lists]").click()
    with b.expect_file_chooser() as chooser:
        get("#load").click()
    assert chooser.value
    before = b.evaluate("JSON.stringify(marks)")
    for bad in ("", "not json", "[]", "null", '{"app":"civitai-quickview","format":1,"favorites":["5"]}',
                json.dumps({**data, "app": "other"}), json.dumps({**data, "hidden": "4"}), json.dumps({**data, "format": 2})):
        assert "Nothing was changed" in bring(b, get, bad), bad
        assert b.evaluate("JSON.stringify(marks)") == before, bad
        get("[data-page=lists]").click()
    assert bring(b, get, text) == "Added 2 favorites, 1 dislike and 1 hidden image."
    assert b.evaluate("[marks.stars,marks.dislikes,marks.hidden]") == [["1", "9", "3", "77"], ["2"], ["4"]]
    assert "Local favorites · 4" in get("#sizes").inner_text()
    get("[data-page=lists]").click()
    assert "Nothing new" in bring(b, get, text)
    get("[data-page=lists]").click()
    odd = {**data, "favorites": ["<img>", "../1", "", None, {}, 12, "007"], "dislikes": [], "hidden": []}
    assert bring(b, get, json.dumps(odd)) == "Added 1 favorite, 0 dislikes and 0 hidden images. Skipped 6 entries without a valid image ID."
    assert b.evaluate("marks.stars") == ["1", "9", "3", "77", "12"]
    # The grid shows the imported marks straight away.
    get("#done").click()
    expect(b.locator("[data-cq-hidden]")).to_have_count(1)
    expect(b.locator("[data-cq-star]")).to_have_count(2)
    finish(a, b)


def trigger_words(browser, domain):
    """LoRAs list their trigger words, with a button to copy each one or all of them."""
    stub = """window.calls=[];window.down=0;window.GM_setClipboard=s=>window.copied=s;
    const V={71:['Checkpoint',['not shown']],72:['LORA',['Fleurdelis','  the iris, swordsoul, ','Fleurdelis','',null,'37ban,']],
      73:['LORA',[]],74:['LoCon',Array.from({length:8},(_,i)=>'Word '+i+(i===7?' very long'.repeat(60):''))],75:['TextualInversion',['<img src=x>']]};
    window.fetch=async url=>{
      const u=new URL(url),last=u.pathname.split('/').pop();
      if(u.pathname.startsWith('/images/'))return new Response('<html></html>');
      if(u.pathname.includes('/model-versions/')){
        calls.push(last);await new Promise(r=>setTimeout(r,150));
        if(down)return new Response('{}',{status:down});
        return Response.json({id:+last,modelId:7,name:'v1',baseModel:'SDXL',model:{name:'Model '+last,type:V[last][0]},trainedWords:V[last][1],files:[]});
      }
      const id=+u.searchParams.get('imageId');
      // Image 3: Civitai names its resources. Only the words are missing.
      if(last==='image.getGenerationData'){
        const named=[[71,'Checkpoint'],[72,'LORA']].map(([v,t])=>({modelId:3,modelVersionId:v,modelName:'Given '+v,versionName:'x',modelType:t}));
        return JSON.parse(u.searchParams.get('input')).json.id===3?Response.json({result:{data:{json:{meta:{prompt:'Three'},resources:named}}}}):new Response('{}',{status:403});
      }
      return Response.json({items:[{id,meta:{id,meta:{prompt:'P'+id}},modelVersionIds:{1:[71,72,73],2:[74,75]}[id]||[]}]});
    };"""
    p = load(browser, domain, VIRTUAL.replace("TOTAL", "40"), stub)
    ui = p.locator("#civitai-quickview")
    info = ui.locator("aside")
    words, chips = info.locator(".words"), info.locator(".word:visible")
    p.locator("a").first.click()
    p.keyboard.press("i")
    # None for the checkpoint. Tidied, and in the creator's own capitals.
    expect(words).to_have_count(2)
    expect(chips).to_have_text(["Fleurdelis", "the iris, swordsoul", "37ban"])
    assert chips.first.evaluate("e=>getComputedStyle(e).textTransform") == "none"
    expect(words.nth(1)).to_have_text("No trigger words listed")
    words.first.get_by_title("Copy trigger words").click()
    assert p.evaluate("copied") == "Fleurdelis, the iris, swordsoul, 37ban"
    expect(ui.locator("output")).to_have_text("Copied trigger words")
    chips.nth(2).click()
    assert p.evaluate("copied") == "37ban"
    info.get_by_title("Copy all").click()
    assert "Model 72 · v1 · LORA · Trigger words: Fleurdelis, the iris, swordsoul, 37ban" in p.evaluate("copied")
    assert "not shown" not in p.evaluate("copied")
    p.keyboard.press("j")
    expect(chips).to_have_count(6)
    assert words.nth(1).locator(".word").inner_text() == "<img src=x>" and info.locator("img").count() == 0
    words.first.get_by_text("Show 3 more").click()
    expect(chips).to_have_count(9)
    # A very long entry stays on one line inside the panel, and copies whole.
    box, panel = chips.nth(7).bounding_box(), info.bounding_box()
    assert box["height"] < 30 and box["x"] + box["width"] <= panel["x"] + panel["width"], (box, panel)
    chips.nth(7).click()
    assert len(p.evaluate("copied")) == len("Word 7") + 600
    assert info.evaluate("e=>e.scrollWidth<=e.clientWidth")
    finish(p)

    # Civitai's own names stay. A failed lookup shows no words, and the next visit tries again.
    p = load(browser, domain, VIRTUAL.replace("TOTAL", "40"), stub)
    info = p.locator("#civitai-quickview aside")
    p.evaluate("down=503")
    p.locator('a[href="/images/3"]').click()
    p.keyboard.press("i")
    expect(info).to_contain_text("Three")
    p.wait_for_function("calls.length===1")
    p.wait_for_timeout(300)
    expect(info.locator(".words")).to_have_count(0)
    p.evaluate("down=0")
    p.keyboard.press("j")
    expect(p.locator("#civitai-quickview #id")).to_have_text("#4")
    p.keyboard.press("k")
    expect(info.locator(".word")).to_have_text(["Fleurdelis", "the iris, swordsoul", "37ban"])
    assert [x.split("\n")[0] for x in info.locator(".model").all_inner_texts()] == ["Given 71", "Given 72"]
    assert p.evaluate("calls") == ["72", "72"]
    finish(p)


def play_pause(browser, domain):
    """V plays and pauses the video in the viewer, and does nothing elsewhere."""
    base = "https://image.civitai.com/acct/uuid1/"
    img = '<img src="https://image.civitai.com/id/1/width=450/img.jpg" width="220" height="230">'
    assert img in GRID
    markup = GRID.replace(img, f'<video preload="none" muted loop width="220" height="230"><source src="{base}transcode=true,width=450/1.webm"></video>')
    # Stand in for a real clip, which these pages do not have.
    fake = """window.state='paused';window.leaked=[];addEventListener('keydown',e=>leaked.push(e.key));
      const M=HTMLMediaElement.prototype;Object.defineProperty(M,'paused',{get(){return state==='paused'}});
      Object.defineProperty(M,'error',{get(){return window.broken||null}});
      M.play=async function(){state='playing'};M.pause=function(){state='paused'};"""
    p = load(browser, domain, markup, fake)
    ui = p.locator("#civitai-quickview")
    out, hint = ui.locator("output"), ui.locator("#hints")
    p.locator("#c1 video").hover()
    p.keyboard.press("v")
    assert p.evaluate("[state,leaked]") == ["paused", ["v"]]
    p.locator("#c1 video").click()
    p.wait_for_function("state==='playing'")
    expect(hint).to_contain_text("Space Play · Hold 2×")
    for state, text in (("paused", "⏸ Paused"), ("playing", "▶ Playing"), ("paused", "⏸ Paused")):
        p.keyboard.press("v")
        expect(out).to_have_text(text)
        assert p.evaluate("state") == state
    # Clicking the player's own controls moves focus there. The key still works.
    ui.locator("#stage video").evaluate("v=>v.focus()")
    p.keyboard.press("v")
    assert p.evaluate("state") == "playing"
    p.evaluate("broken={code:4}")
    p.keyboard.press("v")
    expect(out).to_contain_text("Video unavailable")
    p.evaluate("broken=null")
    # Images leave the key to the page.
    p.keyboard.press("j")
    expect(ui.locator("#id")).to_have_text("#2")
    expect(hint).to_contain_text("Space Next")
    p.keyboard.press("v")
    expect(out).to_be_hidden()
    assert p.evaluate("leaked") == ["v", "v"]
    finish(p)


def space_key(browser, domain):
    """Space goes to the next image. On a video it plays and pauses, and doubles the speed while held."""
    fake = """window.state='paused';const M=HTMLMediaElement.prototype;
      Object.defineProperty(M,'paused',{get(){return state==='paused'}});Object.defineProperty(M,'error',{get(){return null}});
      M.play=async function(){state='playing'};M.pause=function(){state='paused'};"""
    clips = """for(const i of [4,5])document.querySelector(`a[href="/images/${i}"]`).innerHTML=
      `<video preload="none" width="220" height="230"><source src="https://image.civitai.com/acct/uuid${i}/transcode=true,width=450/${i}.webm"></video>`;"""
    p = load(browser, domain, VIRTUAL.replace("TOTAL", "60").replace("draw();\n</script>", "draw();" + clips + "</script>"), fake)
    ui = p.locator("#civitai-quickview")
    section, id, out, video = ui.locator("section"), ui.locator("#id"), ui.locator("output"), ui.locator("#stage video")
    down, up, tap = p.keyboard.down, p.keyboard.up, p.keyboard.press
    now = lambda: [p.evaluate("state"), video.evaluate("v=>v.playbackRate")]

    def held(times):
        for _ in range(times):
            down("Space")  # the keyboard's own repeat
            p.wait_for_timeout(30)

    # The press that opens an image is over once it has, however long it is held.
    p.locator('a[href="/images/1"]').hover()
    down("Space")
    expect(section).to_be_visible()
    held(5)
    expect(id).to_have_text("#1")
    up("Space")
    expect(id).to_have_text("#1")
    tap("Space")
    expect(id).to_have_text("#2")
    # Also after clicking a button, which must not be pressed again.
    ui.locator("[data-k=f]").click()
    tap("Space")
    expect(id).to_have_text("#3")
    assert p.evaluate("marks.stars") == ["2"]
    # Holding runs through the images, but not through a video.
    tap("k")
    tap("k")
    expect(id).to_have_text("#1")
    down("Space")
    held(12)
    p.wait_for_timeout(400)
    expect(id).to_have_text("#4")
    up("Space")
    p.wait_for_timeout(50)
    assert now() == ["playing", 1]
    # Tap.
    for state, text in (("paused", "⏸ Paused"), ("playing", "▶ Playing")):
        tap("Space")
        expect(out).to_have_text(text)
        assert now() == [state, 1]
    # Hold. The video carries on as it was, also when it was paused or at another speed.
    for state, rate in (("playing", 1), ("paused", 1.5)):
        if state == "paused":
            tap("Space")
        video.evaluate("(v,r)=>{v.playbackRate=r}", rate)
        down("Space")
        assert now() == [state, rate]
        held(3)
        p.wait_for_timeout(300)
        assert now() == ["playing", 2]
        expect(out).to_have_text("⏩ 2× speed")
        up("Space")
        assert now() == [state, rate]
        expect(out).to_be_hidden()
    # Leaving mid-hold never leaves a video fast, and its release does nothing.
    video.evaluate("v=>{v.playbackRate=1;window.first=v}")
    down("Space")
    p.wait_for_timeout(350)
    tap("j")
    expect(id).to_have_text("#5")
    held(3)
    p.wait_for_timeout(350)
    assert p.evaluate("first.playbackRate") == 1 and now() == ["playing", 1]
    up("Space")
    assert now() == ["playing", 1]
    down("Space")
    p.wait_for_timeout(350)
    p.evaluate("dispatchEvent(new Event('blur'))")
    assert now() == ["playing", 1]
    up("Space")
    assert now() == ["playing", 1]
    # Clicking the video keeps the keyboard in the viewer. Esc closes it, even mid-hold.
    video.evaluate("v=>v.focus()")
    assert p.evaluate("document.querySelector('#civitai-quickview').shadowRoot.activeElement.tagName") == "SECTION"
    down("Space")
    tap("Escape")
    expect(section).to_be_hidden()
    held(3)
    up("Space")
    p.wait_for_timeout(350)
    expect(section).to_be_hidden()
    finish(p)


def playback(browser, domain):
    def clip(i):
        base = f"https://image.civitai.com/acct/uuid{i}/"
        return (f'<video preload="none" muted loop poster="{base}anim=false,transcode=true,width=450,optimized=true/{i}.jpeg"'
                f' width="220" height="230"><source src="{base}transcode=true,width=450,skip=4,optimized=true/{i}.webm"></video>')
    markup = GRID
    for i in (1, 2, 3):
        img = f'<img src="https://image.civitai.com/id/{i}/width=450/img.jpg" width="220" height="230">'
        assert img in markup
        markup = markup.replace(img, clip(i))
    p = load(browser, domain, markup)
    asked = []
    p.on("request", lambda r: asked.append(r.url) if r.url.endswith(".webm") else None)
    view = p.locator("#civitai-quickview #stage video")
    full = "https://image.civitai.com/acct/uuid{0}/transcode=true,original=true/{0}.webm"
    p.locator("#c1 video").click()
    # The original is requested first. These SVG replies can't play, so the preview is next.
    expect(view).to_have_attribute("src", "https://image.civitai.com/acct/uuid1/transcode=true,width=450,skip=4,optimized=true/1.webm")
    assert full.format(1) in asked
    expect(view).to_have_attribute("poster", "https://image.civitai.com/acct/uuid1/anim=false,transcode=true,width=450,optimized=true/1.jpeg")
    expect(p.locator("#civitai-quickview output")).to_contain_text("Video unavailable")
    # The next video is buffered ahead, but not the one after it.
    p.wait_for_timeout(300)
    assert full.format(2) in asked and full.format(3) not in asked
    # Sound is off until chosen, then stays as chosen.
    assert view.evaluate("v=>v.muted")
    view.evaluate("v=>{v.muted=false;v.volume=.25}")
    p.wait_for_function("marks['video.sound']?.volume===.25")
    p.keyboard.press("j")
    expect(p.locator("#civitai-quickview #id")).to_have_text("#2")
    assert view.evaluate("v=>[v.muted,v.volume]") == [False, 0.25]
    p.keyboard.press("Escape")
    expect(view).to_have_count(0)
    finish(p)


def bar(browser, domain):
    """Browsing, marking and rating must never move a button in either bar."""
    p = load(browser, domain, VIRTUAL.replace("TOTAL", "400"))
    ui = p.locator("#civitai-quickview")
    places = """()=>[...document.querySelector('#civitai-quickview').shadowRoot.querySelectorAll('section button')]
        .filter(b=>b.offsetWidth).map(b=>{const r=b.getBoundingClientRect();return [b.dataset.k||b.dataset.skip,r.x,r.y,r.width,r.height]})"""
    p.locator("a").first.click()
    for width in (1920, 1440, 1100, 900, 700):
        p.set_viewport_size({"width": width, "height": 800})
        before = p.evaluate(places)
        assert len({row[2] for row in before if row[2] < 400}) <= 2, before
        for key in "jjjjjjjjjjjfhj5j":
            p.keyboard.press(key)
            assert p.evaluate(places) == before, (width, key)
        if width > 820:
            for name in ("opened", "gallery", "reacted"):
                for _ in range(2):
                    ui.locator(f"[data-skip={name}]").click()
                    assert p.evaluate(places) == before, (width, name)
        image, header = ui.locator("#stage").bounding_box(), ui.locator("header").bounding_box()
        assert header["height"] <= (44 if width > 1020 else 62) and image["y"] == header["height"]
    finish(p)


def sizes(browser, domain):
    """Show the CDN's ready-made size first, and ask for more only when it can be seen."""
    markup = VIRTUAL.replace("TOTAL", "400").replace("id/${i+1}/width=450/", "acct/uuid${i+1}/anim=false,width=450,optimized=true/")
    art = '<svg xmlns="http://www.w3.org/2000/svg" width="{0}" height="{1}"/>'
    url = lambda i, size: f"https://image.civitai.com/acct/uuid{i}/" + (
        "original=true" if size == "original" else f"anim=false,width={size},optimized=true") + "/i.jpg"
    portrait, square, wide = (400, 600), (500, 500), (600, 400)
    cases = [((2500, 1280), 1, portrait, "auto", 800), ((2500, 1280), 1, square, "auto", 1200),
             ((2500, 1280), 1, wide, "auto", 1600), ((1800, 920), 2, portrait, "auto", 1200),
             ((1800, 920), 2, square, "auto", 1600), ((1800, 920), 2, portrait, "800", 800),
             ((1100, 730), 1, portrait, "1600", 1600), ((1100, 730), 1, portrait, "original", "original"),
             ((1100, 730), 1, portrait, "nonsense", 800)]
    for (width, height), dpr, shape, setting, want in cases:
        name = (width, dpr, shape, setting)
        p = browser.new_page(viewport={"width": width, "height": height}, device_scale_factor=dpr)
        p.errors, asked = [], []
        p.on("pageerror", lambda e: p.errors.append(str(e)))
        p.on("request", lambda r: asked.append(r.url) if "image.civitai.com" in r.url else None)
        p.route("**/*", lambda r: r.fulfill(content_type="text/html", body=markup)
                if r.request.resource_type == "document" else r.fulfill(content_type="image/svg+xml", body=art.format(*shape)))
        p.add_init_script(STUBS + f"marks['image.size']='{setting}';")
        p.goto(f"https://civitai.{domain}/images")
        p.evaluate(SCRIPT)
        p.wait_for_function("!!document.querySelector('[data-cq-tile]')")
        shown = p.locator("#civitai-quickview #stage img")
        p.locator("a").first.click()
        expect(shown).to_have_attribute("src", url(1, want))
        p.wait_for_timeout(120)
        ahead = 2 if want == "original" else 4
        assert {url(i, 800) for i in range(1, 6)} | {url(i, want) for i in range(1, ahead)} <= set(asked), (name, asked)
        larger = {u for u in asked if "width=450" not in u and "width=800" not in u}
        assert larger <= {url(i, want) for i in range(1, ahead + 1)}, (name, larger)
        p.keyboard.press("j")
        # No thumbnail in between once the image is ready.
        assert shown.get_attribute("src") == url(2, want), name
        shown.click()
        expect(shown).to_have_attribute("src", url(2, "original"))
        p.keyboard.press("j")
        expect(shown).to_have_attribute("src", url(3, want))
        expect(p.locator("#civitai-quickview #stage.expanded")).to_have_count(0)
        finish(p)
    # A slow large image must not hold back the ready-made one.
    p = browser.new_page(viewport={"width": 1800, "height": 920}, device_scale_factor=2)
    p.errors = []
    p.route("**/*", lambda r: r.fulfill(content_type="text/html", body=markup) if r.request.resource_type == "document"
            else None if "width=1200" in r.request.url else r.fulfill(content_type="image/svg+xml", body=art.format(*portrait)))
    p.add_init_script(STUBS)
    p.goto(f"https://civitai.{domain}/images")
    p.evaluate(SCRIPT)
    p.wait_for_function("!!document.querySelector('[data-cq-tile]')")
    p.locator("a").first.click()
    expect(p.locator("#civitai-quickview #stage img")).to_have_attribute("src", url(1, 800))
    p.close()


def size_setting(browser, domain):
    """Changing the size improves the open image at once, and the choice is kept."""
    markup = VIRTUAL.replace("TOTAL", "400")
    p = load(browser, domain, markup, script=SCRIPT.replace("mode: 'closed'", "mode: 'open'"))
    ui = p.locator("#civitai-quickview")
    shown, size, note = ui.locator("#stage img"), ui.locator("#size"), ui.locator("#sizeNote")
    p.locator("a").first.click()
    expect(shown).to_have_attribute("src", "https://image.civitai.com/id/1/width=800/i.jpg")
    p.keyboard.press(",")
    expect(size).to_have_value("auto")
    expect(note).to_contain_text("Auto loads 800 px for tall images")
    size.focus()
    p.keyboard.press("ArrowDown")
    p.keyboard.press("ArrowDown")
    p.keyboard.press("ArrowDown")
    p.keyboard.press("Enter")
    expect(size).to_have_value("1600")
    assert p.evaluate("marks['image.size']") == "1600"
    expect(shown).to_have_attribute("src", "https://image.civitai.com/id/1/width=1600/i.jpg")
    ui.locator("#preferences #done").click()
    p.keyboard.press("j")
    expect(shown).to_have_attribute("src", "https://image.civitai.com/id/2/width=1600/i.jpg")
    # Another tab picks up the change when it gets focus.
    p.evaluate("marks['image.size']='800';dispatchEvent(new Event('focus'))")
    for _ in range(6):
        p.keyboard.press("j")
    expect(shown).to_have_attribute("src", "https://image.civitai.com/id/8/width=800/i.jpg")
    finish(p)


def card_thumb(browser, domain):
    """The local dislike is one more button in the site's own reaction row."""
    names = ("Like", "Heart", "Laugh", "Cry")
    badge = lambda n, extra="": f'<button class="{extra}" aria-label="{n} reaction">{n} 2</button>'
    row = '<div class="row"><button aria-label="Add reaction">+</button>' + "".join(
        badge(n, "invisible" if n == "Cry" else "") for n in names) + '<div class="tip">250</div></div>'
    summary = '<div class="row"><button aria-label="5 reactions: 3 Like, 2 Heart">5</button></div>'
    card = lambda i, end: (f'<article id="c{i}" data-images-card="true"><a href="/images/{i}">'
        f'<img src="https://image.civitai.com/id/{i}/width=450/i.jpg" width="300" height="300"></a>{end}</article>')
    markup = ("<!doctype html><style>main{display:flex;gap:9px}article{position:relative;width:300px}a{display:block}"
        ".row{display:flex;gap:4px}.invisible{visibility:hidden}</style><main class='x_queries'>"
        + card(1, row) + card(2, summary) + card(3, "") + "</main>")
    p = load(browser, domain, markup)
    thumb = p.locator("#c1 .row > [data-cq-down]")
    box = lambda s: p.locator(s).bounding_box()
    right = lambda b: b["x"] + b["width"]
    expect(thumb).to_be_visible()
    expect(p.locator("[data-cq-down]")).to_have_count(2)
    expect(p.locator("#c2 .row > [data-cq-down]")).to_be_visible()

    def in_place(last):
        b = thumb.bounding_box()
        assert right(box(f'#c1 [aria-label="{last} reaction"]')) <= b["x"], b
        assert right(b) <= box("#c1 .tip")["x"], b
        assert b["y"] >= box("#c1 img")["y"] + 300, b  # never over the picture

    in_place("Laugh")
    # The site shows another reaction without replacing the row.
    p.evaluate("document.querySelector('#c1 .invisible').classList.remove('invisible')")
    in_place("Cry")
    thumb.click()
    expect(thumb).to_have_attribute("aria-pressed", "true")
    assert p.evaluate("marks.dislikes") == ["1"]
    expect(p.locator("#civitai-quickview section")).to_be_hidden()
    # A row that is drawn again, or for the first time, gets the button with its state.
    p.evaluate("r=>{document.querySelector('#c1 .row').remove();for(const c of ['#c1','#c3'])document.querySelector(c).insertAdjacentHTML('beforeend',r)}", row)
    expect(thumb).to_have_attribute("aria-pressed", "true")
    expect(p.locator("#c3 .row > [data-cq-down]")).to_have_attribute("aria-pressed", "false")
    expect(p.locator("[data-cq-down]")).to_have_count(3)
    # No row, no button. The key still works.
    p.evaluate("document.querySelector('#c3 .row').remove()")
    p.locator("#c3 img").hover()
    p.keyboard.press("5")
    assert p.evaluate("marks.dislikes") == ["1", "3"]
    expect(p.locator("[data-cq-down]")).to_have_count(2)
    finish(p)


def public_rating(browser, domain):
    """Details load from the public API when the image page says nothing about the image."""
    stub = """window.calls=[];window.fetch=async url=>{
      const u=new URL(url);
      if(u.pathname.startsWith('/images/'))return new Response('<html></html>');
      calls.push(u.pathname.split('/').pop());
      if(u.pathname.endsWith('getGenerationData'))return new Response('{}',{status:401});
      // Like the real API: no level means PG only, and this image is PG-13.
      const id=+u.searchParams.get('imageId'),shown=u.searchParams.get('browsingLevel')==='31';
      return Response.json({items:shown?[{id,meta:{id,meta:{prompt:'Knight '+id}}}]:[]});
    };"""
    p = load(browser, domain, VIRTUAL.replace("TOTAL", "40"), stub)
    info = p.locator("#civitai-quickview aside")
    p.locator("a").first.click()
    expect(info).to_be_hidden()
    p.keyboard.press("i")
    expect(info).to_contain_text("Knight 1")
    p.keyboard.press("j")
    expect(info).to_contain_text("Knight 2")
    # After one refusal, only the public API is asked.
    assert p.evaluate("calls") == ["image.getGenerationData", "images", "images"]
    finish(p)


def resource_names(browser, domain):
    """The panel names each model and links to it, as the site does, instead of listing numbers."""
    stub = """window.calls=[];window.down=0;window.GM_setClipboard=s=>window.copied=s;
    const NAMES={71:[7,'Big Checkpoint','v2.0','Checkpoint'],72:[8,'Fancy Style','v1','LORA'],74:[9,'Soft Light','v3','LoCon']};
    window.fetch=async url=>{
      const u=new URL(url),last=u.pathname.split('/').pop();
      if(u.pathname.startsWith('/images/'))return new Response('<html></html>');
      calls.push(last);
      if(last==='image.getGenerationData')return new Response('{}',{status:401});
      if(u.pathname.includes('/model-versions/')){
        await new Promise(r=>setTimeout(r,200));
        if(down)return new Response('{}',{status:down});
        const v=NAMES[last];
        if(!v)return new Response('{"error":"Model not found"}',{status:404});
        return Response.json({id:+last,modelId:v[0],name:v[2],baseModel:'Illustrious',model:{name:v[1],type:v[3]},
          files:last==='72'?[{name:'fancy.safetensors',hashes:{AutoV3:'ABCDEF123456'}}]:[]});
      }
      const id=+u.searchParams.get('imageId');
      const made={prompt:'Knight one,\\nsilver armor,\\n'+'long detail, '.repeat(60),seed:5,steps:29,width:1024,height:1536,cfgScale:7,
        workflow:'txt2img',baseModel:'Illustrious',ecosystem:'Illustrious','Created Date':'2026-12-26T0546:14Z',enhancedCompatibility:false,
        civitaiResources:[{type:'lora',weight:.25,modelVersionId:72},{type:'checkpoint',weight:1,modelVersionId:71},{type:'lora',weight:1,modelVersionId:73}]};
      const files=[{hash:'ABCDEF123456',weight:.8,name:'renamed',type:'lora'},{hash:'x',name:'big',type:'model'}];
      const item={1:{meta:{id,meta:made},modelVersionIds:[71,72,73]},
        2:{meta:{id,meta:{prompt:'Made elsewhere',Model:'big.safetensors',seed:9,resources:files}},username:'Someone',createdAt:'2026-12-30T15:51:22Z',browsingLevel:2,modelVersionIds:[72,71]},
        3:{meta:null,modelVersionIds:[74]},4:{meta:{id,meta:{prompt:'Unknown',Model:'mystery.safetensors'}},modelVersionIds:[]}}[id];
      return Response.json({items:[{id,...item}]});
    };"""
    p = load(browser, domain, VIRTUAL.replace("TOTAL", "40"), stub)
    info = p.locator("#civitai-quickview aside")
    rows = info.locator(".model")
    p.locator("a").first.click()
    p.keyboard.press("i")
    # The prompt is readable at once, and stays open when the names arrive.
    expect(rows.first).to_contain_text("Loading name")
    info.get_by_text("Show more", exact=True).click()
    expect(rows.nth(0)).to_contain_text("Big Checkpoint")
    expect(info.get_by_text("Show less")).to_be_visible()
    text = [re.sub(r"\s+", " ", x) for x in rows.all_inner_texts()]
    assert "v2.0 · Illustrious" in text[0] and "CHECKPOINT" in text[0].upper() and " 1" not in text[0], text
    assert "Fancy Style" in text[1] and "0.25" in text[1], text
    assert "Removed or private model" in text[2] and "Version 73" in text[2], text
    links = rows.locator("a.name").evaluate_all("a=>a.map(x=>x.href)")
    assert links == [f"https://civitai.{domain}/models/7?modelVersionId=71",
                     f"https://civitai.{domain}/models/8?modelVersionId=72"], links
    assert rows.nth(2).locator("a").count() == 0
    expect(info).to_contain_text("Civitai Generator")
    # Settings in the site's order. The rest are one click away, and always in Copy all.
    chips = info.locator(".group").last.locator(".badge:visible")
    assert chips.all_text_contents() == ["workflow: txt2img", "baseModel: Illustrious", "cfgScale: 7",
                                         "steps: 29", "seed: 5", "size: 1024 × 1536"], chips.all_text_contents()
    info.get_by_text("Show 5 more").click()
    assert "Created Date: 2026-12-26T0546:14Z" in chips.all_text_contents()
    info.get_by_title("Copy all").click()
    copied = p.evaluate("copied")
    assert "Fancy Style · v1 · LORA · 0.25" in copied and "enhancedCompatibility: false" in copied, copied
    # Made elsewhere: the site still recognizes the models. Known names are not asked for again.
    p.keyboard.press("j")
    expect(info).to_contain_text("Made elsewhere")
    expect(rows).to_have_count(2)
    assert [r.split("\n")[0] for r in rows.all_inner_texts()] == ["Big Checkpoint", "Fancy Style"]
    # Its strength comes from the file it names, and the creator from the same public record.
    assert re.sub(r"\s+", " ", rows.nth(1).inner_text()).endswith("LORA 0.8"), rows.nth(1).inner_text()
    for text in ("External Generator", "Someone", "PG-13", "Uploaded"):
        expect(info).to_contain_text(text)
    asked = p.evaluate("calls.filter(c=>/^\\d+$/.test(c)).sort()")
    assert asked == ["71", "72", "73"], asked
    # No answer for a name: a working link, then the name on the next visit.
    p.evaluate("down=503")
    p.keyboard.press("j")
    expect(info).to_contain_text("No prompt or settings shared")
    expect(rows).to_contain_text("Name unavailable · version 74")
    assert rows.locator("a.name").get_attribute("href") == f"https://civitai.{domain}/model-versions/74"
    p.keyboard.press("j")
    expect(info).to_contain_text("Model: mystery.safetensors")
    p.evaluate("down=0")
    p.keyboard.press("k")
    expect(rows).to_contain_text("Soft Light")
    expect(rows).to_contain_text("LyCORIS")
    finish(p)


# Cards like the site's post cards: one image mounted at a time, and a dot for each.
POSTS = """<!doctype html><style>body{margin:0}main{display:flex;gap:9px}main>div{width:200px}a{display:block}
.blurred{filter:blur(9px)}</style><main class="x_queries"></main><script>
const SETS=[[11],[21,22,23],[31],[41,-42,43,44],[51]],LATE={44:1},on={};window.sent=[];window.pageTurns=0;
const main=document.querySelector('main');let late=false;
function card(ids){
  const el=document.createElement('div');el.dataset.masonryItem='true';let at=0;
  const draw=()=>{
    const raw=ids[at],id=Math.abs(raw),dots=ids.map((_,i)=>'<button aria-hidden="true" '+(i===at?'data-active="true"':'')+'></button>').join('');
    const loading=LATE[id]&&!late;
    if(loading)setTimeout(()=>{late=true;if(ids[at]===raw)draw()},300);
    el.innerHTML=(loading?'<span class="mantine-Loader-root"></span>':
      `<div class="${raw<0?'blurred':''}"><a href="/images/${id}"><img width="200" height="200" src="https://image.civitai.com/id/${id}/width=450/i.jpg"></a></div>
      <p><button aria-label="Like reaction" data-variant="${on[id]?'light':'subtle'}">Like</button></p>`)+(ids.length>1?`<div>${dots}</div>`:'');
    [...el.querySelectorAll('[aria-hidden]')].forEach((b,i)=>b.onclick=()=>queueMicrotask(()=>{at=i;pageTurns++;draw()}));
    const like=el.querySelector('p button');
    if(like)like.onclick=()=>{on[id]=!on[id];sent.push(id);setTimeout(draw,60)};
  };
  draw();return el;
}
const mount=()=>main.replaceChildren(...SETS.map(card));mount();
const covers=()=>[...main.querySelectorAll('a')].map(a=>+a.pathname.split('/')[2]);
</script>"""


def post_images(browser, domain):
    """Left and right go through every image of a multi-image post."""
    seq = ["11", "21", "22", "23", "31", "41", "43", "44", "51"]  # 42 is blurred
    key = lambda p, *keys: [p.keyboard.press(k) for k in keys]

    def begin(cover="11", seed=""):
        p = load(browser, domain, POSTS, seed, path="/models/7")
        ui = p.locator("#civitai-quickview")

        def at(id, n=None):
            expect(ui.locator("#id")).to_have_text("#" + id)
            if n:
                expect(ui.locator("#position")).to_have_text(f"Image {n}")

        p.locator(f'a[href="/images/{cover}"]').click()
        at(cover)
        return p, at

    p, at = begin()
    for n, id in enumerate(seq[1:], 2):
        key(p, "j")
        at(id, n)
    # A rating reaches its own image, even when the viewer moves on at once.
    for n in range(8, 0, -1):
        key(p, "k")
        at(seq[n - 1], n)
        key(p, "1")
    p.wait_for_function("sent.length===8")
    sent = p.evaluate("sent.map(String)")
    assert sorted(sent) == seq[:8], sent
    for post in (["23", "22", "21"], ["44", "43", "41"]):  # one card at a time, in order
        assert [i for i in sent if i in post] == post, sent
    key(p, "j", "j")
    at("22")
    expect(p.locator('#civitai-quickview [data-k="1"]')).to_have_attribute("aria-pressed", "true")
    # The site draws the grid again, with every post back at its first image.
    p.evaluate("mount()")
    p.wait_for_function("covers()[1]===22")
    key(p, "1")
    p.wait_for_function("sent.length===9&&sent[8]===22")
    # Posts left behind show their first image again. The last one viewed stays.
    p.keyboard.press("Escape")
    assert p.evaluate("covers()") == [11, 22, 31, 41, 51]
    finish(p)

    # The page itself was turned to the middle of a post.
    p = load(browser, domain, POSTS, path="/models/7")
    p.evaluate("document.querySelectorAll('main>div')[1].querySelectorAll('[aria-hidden]')[1].click()")
    p.locator('a[href="/images/22"]').click()
    id = p.locator("#civitai-quickview #id")
    expect(p.locator("#civitai-quickview #position")).to_have_text("Image 3")
    for k, want in (("k", "21"), ("k", "11"), ("j", "21"), ("j", "22"), ("j", "23"), ("j", "31")):
        key(p, k)
        expect(id).to_have_text("#" + want)
    finish(p)

    # Filters judge each image, not the post by its first one.
    p, at = begin(seed="marks.skip={opened:true,reacted:true};marks.dislikes=['23','43'];"
                       "for(const i of [21,31,41])(marks['views.'+i%256]||={})[i]=[0,5];")
    for id in ("22", "44", "51"):
        key(p, "j")
        at(id)
    finish(p)

    # H hides one image and moves on inside the post, then to the next card.
    p, at = begin("21")
    key(p, "j")
    at("22")
    key(p, "h")
    at("23")
    key(p, "h")
    at("31")
    assert p.evaluate("marks.hidden") == ["22", "23"]
    key(p, "k")
    at("21")
    finish(p)


def parallax_offline(browser, domain):
    """A server that does not answer gets another chance. Only a wrong address turns lookups off."""
    seed = """marks['parallax.origin']='http://px.test:1';window.down='none';window.asked=0;window.uploads=0;
      window.GM_xmlhttpRequest=o=>{
        const image=o.url.includes('image.civitai.com');let stopped=false;
        Promise.resolve().then(()=>{
          if(stopped)return;
          if(image)return o.onload({status:200,response:Uint8Array.from([255,216,255,+/id\\/(\\d+)/.exec(o.url)[1]]).buffer});
          if(!o.url.endsWith('/features/lookup')){uploads++;return o.onerror()}
          asked++;
          const how=down==='once'?(down='none','timeout'):down;
          if(how==='timeout')return o.ontimeout();
          if(how!=='none')return o.onload({status:+how,response:new ArrayBuffer(0)});
          const sha=JSON.parse(o.data).sha256[0],m={status:sending?'missing':'ready',tags:[{tag:'moon',score:.9}]};
          o.onload({status:200,response:new TextEncoder().encode(JSON.stringify({results:[{sha256:sha,models:{'pixai-v1':m}}]})).buffer});
        });
        return {abort(){stopped=true;o.onabort()}};
      };window.sending=false;"""
    p = browser.new_page(viewport={"width": 1100, "height": 730})
    p.errors = []
    p.on("pageerror", lambda e: p.errors.append(str(e)))
    p.clock.install()
    p.route("**/*", lambda r: r.fulfill(content_type="text/html", body=VIRTUAL.replace("TOTAL", "60"))
            if r.request.resource_type == "document" else r.fulfill(content_type="image/svg+xml", body=SVG))
    p.add_init_script(STUBS + seed)
    p.goto(f"https://civitai.{domain}/images")
    p.evaluate(SCRIPT)
    p.wait_for_function("!!document.querySelector('[data-cq-tile]')")
    button = p.locator('#civitai-quickview [data-k="p"]')
    asked = lambda: p.evaluate("asked")

    def step(text, key="j"):
        p.keyboard.press(key)
        for _ in range(8):  # the lookup, a second's wait, the retry
            p.clock.run_for(300)
            p.wait_for_timeout(15)
        expect(button).to_have_text(text)

    # One missed answer goes unnoticed.
    p.evaluate("down='once'")
    p.locator("a").first.hover()
    step("P · Tags", "Space")
    assert asked() == 2
    # Three images in a row: two say so, then lookups rest instead of asking for each image.
    for how in ("timeout", "502"):
        p.evaluate("h=>down=h", how)
        step("P · Retry")
    step("P · Offline")
    before = asked()
    assert before == 8
    step("P · Offline")
    step("P · Offline")
    assert asked() == before
    assert p.evaluate("marks['parallax.enabled']!==false && !marks['parallax.paused']")
    # Still down after a minute, then back two minutes later, with no key pressed.
    p.clock.run_for(61000)
    p.wait_for_timeout(50)
    p.clock.run_for(1500)
    p.wait_for_function("n=>asked===n", arg=before + 2)
    expect(button).to_have_text("P · Offline")
    p.evaluate("down='none'")
    p.clock.run_for(121000)
    p.wait_for_timeout(50)
    expect(button).to_have_text("P · Tags")
    step("P · Tags")
    # P while offline looks again at once, and does not agree to send the image.
    p.evaluate("down='500'")
    for text in ("P · Retry", "P · Retry", "P · Offline"):
        step(text)
    p.evaluate("down='none';sending=true")
    step("P · Analyze", "p")
    assert p.evaluate("uploads") == 0
    p.evaluate("sending=false")
    # So does a new network connection.
    p.evaluate("down='timeout'")
    for text in ("P · Retry", "P · Retry", "P · Offline"):
        step(text)
    p.evaluate("down='none';dispatchEvent(new Event('online'))")
    p.clock.run_for(400)
    expect(button).to_have_text("P · Tags")
    # A wrong address still turns lookups off at once.
    p.evaluate("down='404'")
    step("P · Paused")
    assert p.evaluate("marks['parallax.enabled']===false && marks['parallax.paused']")
    finish(p)


def odd_names(browser, domain):
    """A creator's file name can contain slashes. Only the kind of media decides what is tagged."""
    base = "https://image.civitai.com/acct/uuid{0}/{1}/{2}"
    pics = {1: base.format(1, "width=450,optimized=true", "/5405e96b-0.jpeg"),
            2: base.format(2, "fit=cover,width=450,metadata=none", "my/folder/art, v2.jpeg"),
            3: base.format(3, "anim=false,transcode=true,width=450,skip=4", "clip.jpeg")}
    cards = "".join(tile(i, "feed").replace(f"https://image.civitai.com/id/{i}/width=450/img.jpg", src)
                    for i, src in pics.items())
    clip = base.format(4, "transcode=true,width=450,optimized=true", "/film.webm")
    cards += re.sub(r"<img[^>]*>", f'<video src="{clip}" width="220" height="230"></video>', tile(4, "feed"))
    seed = """marks['parallax.origin']='http://px.test:1';window.asked=[];
      window.GM_xmlhttpRequest=o=>{asked.push(o.url);Promise.resolve().then(()=>{
        if(o.url.includes('image.civitai'))return o.onload({status:200,response:Uint8Array.from([255,216,255,asked.length]).buffer});
        const sha=JSON.parse(o.data).sha256[0];
        o.onload({status:200,response:new TextEncoder().encode(JSON.stringify({results:[{sha256:sha,models:{'pixai-v1':{status:'ready',tags:[{tag:'moon',score:.9}]}}}]})).buffer});
      });return {abort(){o.onabort()}}};"""
    p = load(browser, domain, STYLE + cards + "</main>", seed)
    p.route("**/*.webm", lambda r: None)  # still loading
    button = p.locator('#civitai-quickview [data-k="p"]')
    said = p.locator("#civitai-quickview output")
    p.locator("a").first.click()
    expect(button).to_have_text("P · Tags")
    p.wait_for_function("asked.length===2")
    p.keyboard.press("j")
    p.wait_for_function("asked.length===4")
    files = p.evaluate("asked.filter(u=>u.includes('image.civitai'))")
    assert files == ["https://image.civitai.com/acct/uuid1/original=true/5405e96b-0.jpeg",
                     "https://image.civitai.com/acct/uuid2/original=true/art,%20v2.jpeg"], files
    for why in ("frame from a video", "This is a video"):
        p.keyboard.press("j")
        p.keyboard.press("p")
        expect(said).to_contain_text(why)
    assert len(p.evaluate("asked")) == 4
    # The full-size video, not the card's preview.
    expect(p.locator("#civitai-quickview #stage video")).to_have_attribute(
        "src", "https://image.civitai.com/acct/uuid4/transcode=true,original=true/film.webm")
    finish(p)


def parallax_switch(browser, domain):
    """P opens and closes the tag panel, and only the user does. The button is lit while it is open."""
    seed = """marks['parallax.origin']='http://px.test:1';
      window.GM_xmlhttpRequest=o=>{Promise.resolve().then(()=>{
        const id=/id\\/(\\d+)/.exec(o.url)?.[1];
        if(id)return o.onload({status:200,response:Uint8Array.from([255,216,255,+id]).buffer});
        const sha=JSON.parse(o.data).sha256[0];
        o.onload({status:200,response:new TextEncoder().encode(JSON.stringify({results:[{sha256:sha,models:{'pixai-v1':{status:'ready',tags:[{tag:'moon',score:.9}]}}}]})).buffer});
      });return {abort(){o.onabort()}}};"""
    p = load(browser, domain, VIRTUAL.replace("TOTAL", "60"), seed)
    ui = p.locator("#civitai-quickview")
    panel, button = ui.locator("#parallax"), ui.locator('[data-k="p"]')

    def browse(opened, keys="jjjkj"):
        """Wait for tags on each image. The panel must stay as the user left it, at every moment."""
        p.evaluate("""()=>{const px=document.querySelector('#civitai-quickview').shadowRoot.querySelector('#parallax');
            window.states=new Set();clearInterval(window.timer);window.timer=setInterval(()=>states.add(!px.hidden),5)}""")
        for k in keys:
            p.keyboard.press(k)
            p.wait_for_timeout(260)
            expect(button).to_have_text("P · Tags")
            expect(button).to_have_attribute("aria-pressed", "true" if opened else "false")
            if opened:
                expect(panel.locator(".px-bar")).to_have_count(1)
        assert p.evaluate("[...states]") == [opened], p.evaluate("[...states]")

    p.locator("a").first.click()
    browse(False)
    button.click()
    expect(panel).to_be_visible()
    browse(True)
    button.click()
    expect(panel).to_be_hidden()
    browse(False)
    p.keyboard.press("p")
    browse(True)
    panel.get_by_title("Hide Parallax tags").click()
    expect(panel).to_be_hidden()
    browse(False)
    # The choice also outlives the viewer.
    p.keyboard.press("p")
    assert p.evaluate("marks['parallax.open']") is True
    p.keyboard.press("Escape")
    p.locator("a").first.click()
    browse(True, "j")
    finish(p)


def last_image(browser, domain):
    """Closing leaves the gallery at the last image viewed, unless it was in view to begin with."""
    grid = VIRTUAL.replace("TOTAL", "800")
    # Civitai scrolls a box inside the page, not the page itself.
    boxed = (grid.replace("<main", '<div id="box" style="position:fixed;top:60px;bottom:0;left:0;right:0;overflow:auto"><main')
             .replace("</main>", "</main></div>").replace("scrollY", "box.scrollTop").replace("addEventListener('scroll'", "box.addEventListener('scroll'"))
    for markup, el, top in ((grid, "document.scrollingElement", 0), (boxed, "box", 60)):
        p = load(browser, domain, markup)
        ui = p.locator("#civitai-quickview")
        section, id = ui.locator("section"), ui.locator("#id")
        height = p.evaluate(el + ".clientHeight")

        def begin(at=2000, card=33):
            p.evaluate(f"y=>{el}.scrollTop=y", at)
            p.wait_for_timeout(250)
            p.locator(f'a[href="/images/{card}"]').click()
            expect(id).to_have_text(f"#{card}")

        def walk(key, n):
            at = int(id.inner_text()[1:])
            for i in range(1, n + 1):
                p.keyboard.press(key)
                p.wait_for_function("s=>document.querySelector('#civitai-quickview').shadowRoot.querySelector('#id').textContent===s",
                                    arg=f"#{at + (i if key == 'j' else -i)}")

        def closed(image):
            """The card is well inside the window and outlined."""
            expect(section).to_be_hidden()
            card = p.locator(f'article:has(a[href="/images/{image}"])')
            expect(card).to_have_count(1)
            p.wait_for_function("i=>document.querySelector(`article:has(a[href='/images/${i}'])`).getAnimations().length===1", arg=image)
            y = card.bounding_box()["y"] - top
            assert height * .24 - 125 <= y <= height * .76 - 115, (image, y)

        # Its neighbour was in view already. The page does not move.
        begin()
        walk("j", 2)
        expect(id).to_have_text("#35")
        p.wait_for_timeout(300)
        p.keyboard.press("Escape")
        expect(section).to_be_hidden()
        p.wait_for_timeout(300)
        assert p.evaluate(el + ".scrollTop") == 2000
        # Far ahead, closing at once, in each of the ways to close.
        for close in (lambda: p.keyboard.press("Escape"), lambda: ui.locator('[data-k="escape"]').click()):
            begin()
            walk("j", 30)
            expect(id).to_have_text("#63")
            close()
            closed(63)
        # Back past cards the feed has already dropped, without letting the page catch up.
        begin()
        for _ in range(8):
            walk("j", 10)
            p.wait_for_timeout(260)
        expect(id).to_have_text("#113")
        walk("k", 50)
        expect(id).to_have_text("#63")
        p.keyboard.press("Escape")
        closed(63)
        # All the way back to the first one: exactly where it began.
        begin()
        walk("j", 30)
        p.wait_for_timeout(300)
        walk("k", 30)
        expect(id).to_have_text("#33")
        p.keyboard.press("Escape")
        p.wait_for_timeout(300)
        assert p.evaluate(el + ".scrollTop") == 2000
        # Browsing carries on from there.
        begin()
        walk("j", 30)
        p.keyboard.press("Escape")
        closed(63)
        p.locator('a[href="/images/63"]').click()
        expect(id).to_have_text("#63")
        p.keyboard.press("j")
        expect(id).to_have_text("#64")
        finish(p)


def front(browser, domain):
    """The front page is one gallery, across blocks that hold no images."""
    block = lambda ids: '<section class="x_queries" style="display:flex;gap:30px">' + "".join(tile(i, "feed") for i in ids) + "</section>"
    markup = STYLE.split("<main")[0].replace("main{display:flex;gap:30px}", "main{display:block}") + (
        "<main>" + block((1, 2)) + '<section style="height:1500px">Models</section>' + block((3, 4)) + "</main>")
    p = load(browser, domain, markup, path="/")
    ui = p.locator("#civitai-quickview")
    p.locator("#c1 img").click()
    for i in (1, 2, 3, 4):
        expect(ui.locator("#id")).to_have_text(f"#{i}")
        expect(ui.locator("#position")).to_have_text(f"Image {i}")
        p.keyboard.press("j")
    expect(ui.locator("output")).to_contain_text("No next image", timeout=8000)
    p.keyboard.press("Escape")
    expect(ui.locator("section")).to_be_hidden()
    finish(p)


def feed(browser, domain, total, opened, script=SCRIPT):
    seed = f"marks.skip={{opened:true}};for(let i=2;i<={opened};i++)(marks['views.'+i%256]??={{}})[i]=[0,1.7e12];"
    p = load(browser, domain, VIRTUAL.replace("TOTAL", str(total)), seed, script)
    p.locator('a[href="/images/1"] img').hover()
    p.keyboard.press("Space")
    return p, p.locator("#civitai-quickview")


def search(browser, domain):
    # Far beyond the old limit in one press. Impatient presses don't restart it.
    p, ui = feed(browser, domain, 1400, 1200)
    badge, status = ui.locator("#position"), ui.locator("output")
    seen = []
    for _ in range(3):
        p.keyboard.press("j")
        p.wait_for_timeout(300)
        text = badge.inner_text()
        assert text.startswith("⏩ Image ") and "Fast-forwarding" in status.inner_text(), text
        seen.append(int(text.split()[-1].replace(",", "")))
    assert seen == sorted(set(seen)) and seen[0] > 1, seen
    expect(ui.locator("#id")).to_have_text("#1201", timeout=20000)
    expect(badge).to_have_text("Image 1,201")
    expect(status).to_have_text("⏩ Skipped 1,199 images")
    p.keyboard.press("k")
    expect(ui.locator("#id")).to_have_text("#1")
    finish(p)

    # Another command stops the search, returns home, and the next press resumes.
    p, ui = feed(browser, domain, 1400, 1200)
    p.keyboard.press("j")
    p.wait_for_function("scrollY>20000", timeout=20000)
    p.keyboard.press("f")
    p.wait_for_function("scrollY===0", timeout=2000)
    expect(ui.locator("#id")).to_have_text("#1")
    expect(ui.locator("#position")).to_have_text("Image 1")
    expect(ui.locator("output")).to_contain_text("Saved locally")
    p.keyboard.press("j")
    p.wait_for_function("scrollY>20000", timeout=250)
    expect(ui.locator("#id")).to_have_text("#1201", timeout=20000)
    finish(p)

    # Esc stops a search and leaves the viewer open. A second Esc closes it.
    p, ui = feed(browser, domain, 1400, 1200)
    p.keyboard.press("j")
    p.wait_for_function("scrollY>3000", timeout=8000)
    p.keyboard.press("Escape")
    expect(ui.locator("output")).to_contain_text("Stopped")
    expect(ui.locator("#position")).to_have_text("Image 1")
    expect(ui.locator("section")).to_be_visible()
    p.keyboard.press("Escape")
    expect(ui.locator("section")).to_be_hidden()
    finish(p)

    # A feed with nothing left ends with a message at the original image.
    p, ui = feed(browser, domain, 120, 120)
    p.keyboard.press("j")
    expect(ui.locator("output")).to_contain_text("No matching image", timeout=8000)
    assert p.evaluate("scrollY") == 0
    expect(ui.locator("#id")).to_have_text("#1")
    finish(p)

    # From a thumbnail, Esc gives the page back.
    p, ui = feed(browser, domain, 1400, 1200)
    p.keyboard.press("Escape")
    p.locator('a[href="/images/1"] img').hover()
    p.keyboard.press("j")
    p.wait_for_function("scrollY>3000", timeout=8000)
    p.keyboard.press("Escape")
    p.wait_for_timeout(250)
    y = p.evaluate("scrollY")
    p.wait_for_timeout(400)
    assert p.evaluate("scrollY") == y
    expect(ui.locator("section")).to_be_hidden()
    finish(p)


def capped(browser, domain):
    # The distance cap also resumes. Lower it so the test stays quick.
    assert "searchSteps = 250" in SCRIPT
    p, ui = feed(browser, domain, 1400, 300, SCRIPT.replace("searchSteps = 250", "searchSteps = 5"))
    p.keyboard.press("j")
    expect(ui.locator("output")).to_contain_text("to keep looking", timeout=8000)
    for _ in range(6):
        p.keyboard.press("j")
        p.wait_for_timeout(1000)
        if ui.locator("#id").inner_text() != "#1":
            break
    expect(ui.locator("#id")).to_have_text("#301")
    finish(p)


def run(browser, domain):
    marks(browser, domain)
    reactions(browser, domain)
    video(browser, domain)
    video_pages(browser, domain)
    playback(browser, domain)
    search(browser, domain)
    capped(browser, domain)
    bar(browser, domain)
    sizes(browser, domain)
    size_setting(browser, domain)
    card_thumb(browser, domain)
    public_rating(browser, domain)
    resource_names(browser, domain)
    post_images(browser, domain)
    parallax_offline(browser, domain)
    odd_names(browser, domain)
    parallax_switch(browser, domain)
    more_pages(browser, domain)
    list_files(browser, domain)
    last_image(browser, domain)
    trigger_words(browser, domain)
    play_pause(browser, domain)
    space_key(browser, domain)
    front(browser, domain)
    print("PASS regressions", domain, flush=True)


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.firefox.launch()
        for domain in ("com", "red"):
            run(browser, domain)
        browser.close()
