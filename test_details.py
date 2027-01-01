"""Firefox integration tests for the details panel. No Civitai traffic."""
import json
from urllib.parse import urlparse, parse_qs
from playwright.sync_api import sync_playwright, expect
from test_quickview import SCRIPT, STUBS, tile


def flattened(root):
    table = []

    def encode(value):
        i = len(table)
        table.append(None)
        if isinstance(value, dict):
            value = {k: encode(v) for k, v in value.items()}
        elif isinstance(value, list):
            value = [encode(v) for v in value]
        table[i] = value
        return i

    encode(root)
    return json.dumps(table)


def script(props):
    data = json.dumps({"props": {"pageProps": props}}).replace("<", "\\u003c")
    return f'<script type="application/json" id="__NEXT_DATA__">{data}</script>'


def check(browser, domain):
    p = browser.new_page(viewport={"width": 1470, "height": 1160})
    errors, requests = [], []
    p.on("pageerror", lambda e: errors.append(str(e)))
    style = "model" if domain == "red" else "feed"
    origin = "https://civitai." + domain
    url = origin + ("/models/123/examples" if style == "model" else "/images?tags=123")
    viewer = 12
    blocked = False
    failed = False
    prompt = "Watercolor, late afternoon, " * 13 + "<img src=x onerror=alert(1)>"
    metadata = {
        "meta": {"prompt": prompt, "negativePrompt": "grain, noise", "workflow": "txt2img",
                 "priority": "low", "outputFormat": "jpeg", "cfgScale": 4, "steps": 25,
                 "seed": 0, "sampler": "er_sde", "scheduler": "simple", "quantity": 1},
        "onSite": True, "process": "txt2img",
        "resources": [
            {"modelId": i, "modelVersionId": i+8, "modelName": name, "versionName": "v1.0",
             "modelType": "LoRA" if i > 1 else "Checkpoint", "strength": 0.95 if i > 1 else None}
            for i, name in enumerate(["Sunlight", "Watercolor", "Soft edges", "Fine grain"], 1)
        ]
    }

    lookups = []

    def route(r):
        u = urlparse(r.request.url)
        props = {"session": {"user": {"id": viewer}} if viewer else None,
                 "flags": {"generationDataRequiresLogin": True}}
        if r.request.resource_type == "document":
            markup = '<!doctype html>' + script(props) + '<main class="gallery_queries">'
            markup += tile(1, style) + tile(2, style) + "</main>"
            return r.fulfill(content_type="text/html", body=markup)
        if r.request.resource_type == "image":
            return r.fulfill(content_type="image/svg+xml",
                             body='<svg xmlns="http://www.w3.org/2000/svg" width="420" height="500"/>')
        if "/model-versions/" in u.path:
            version = int(u.path.split("/")[-1])
            lookups.append(version)
            return r.fulfill(json={"id": version, "modelId": 99, "name": "other", "model": {"name": "Other", "type": "LORA"},
                                   "trainedWords": [f"word {version}"]})
        requests.append(u.path)
        assert r.request.method == "GET" and u.hostname == "civitai." + domain
        if u.path.startswith("/images/"):
            image_id = int(u.path.split("/")[-1])
            if failed:
                return r.fulfill(status=429, body="Slow down")

            def entry(key, data, i=image_id):
                return {"queryKey": [["image", key], {"input": {"id": i}, "type": "query"}],
                        "state": {"data": data}}

            queries = [entry("get", {"user": {"id": 5, "username": "Example"}, "id": image_id,
                                      "nsfwLevel": 1, "publishedAt": "2026-06-01T00:00:00Z"}),
                       entry("getGenerationData", {"meta": {"prompt": "wrong image"}}, 998)]
            if viewer and image_id == 1:
                queries.append(entry("getGenerationData", metadata))
            state = {"queries": queries}
            props["trpcState"] = flattened(state) if domain == "com" else {"json": state}
            props["unrelated"] = "do not save"
            return r.fulfill(content_type="text/html", body=script(props))
        args = json.loads(parse_qs(u.query)["input"][0])["json"]
        if u.path.endswith("getCreator"):
            assert args == {"id": 5}
            data = {"username": "Example", "stats": {"followerCountAllTime": 14500,
                                                     "reactionCountAllTime": 601700}}
        elif u.path.endswith("getVotableTags"):
            assert args["type"] == "image"
            data = [{"id": i, "name": name} for i, name in enumerate(
                ["watercolor", "art", "sky", "tree", "forest", "view", "clouds", "lake"], 1)]
        else:
            assert viewer and args == {"id": 2} and u.path.endswith("getGenerationData")
            data = {"meta": {"prompt": "Deferred prompt"}}
        r.fulfill(json={"result": {"data": {"json": data}}})

    p.route("**/*", route)
    p.add_init_script(STUBS + """
        Object.defineProperty(navigator, "clipboard", {value:{writeText:async v=>window.copied=v}});
    """)
    box = p.locator("#civitai-quickview aside")
    key = p.keyboard.press

    def visit():
        saved = p.evaluate("window.marks || {}")
        p.goto(url)
        p.evaluate("v=>window.marks=v", saved)
        if blocked:
            p.evaluate("Object.defineProperty(window,'indexedDB',{get(){throw Error('blocked')}})")
        p.evaluate(SCRIPT)
        p.locator("#c1 img").hover()
        key("Enter")

    visit()
    key("Enter")
    expect(box).to_contain_text("Watercolor, late")
    expect(box).to_contain_text("seed: 0")
    expect(box).to_contain_text("14.5K followers")
    expect(box.locator(".model:visible")).to_have_count(3)
    assert not box.locator("img").count()
    assert box.locator("a.download").first.get_attribute("href") == origin+"/api/download/models/9"
    assert "wrong image" not in box.inner_text() and "do not save" not in str(p.evaluate("marks"))
    assert len(requests) == 3 and len(p.context.pages) == 1 and p.url == url
    box.locator(".card .more").first.click()
    expect(box.locator(".model:visible")).to_have_count(4)
    box.locator(".tags .more").click()
    expect(box.locator(".tag:visible")).to_have_count(8)
    box.get_by_text("Show more", exact=True).click()
    box.get_by_title("Copy prompt").click()
    assert p.evaluate("copied") == prompt
    box.get_by_title("Copy all").click()
    assert "Negative prompt: grain" in p.evaluate("copied")
    key("ArrowRight")
    expect(box).to_contain_text("Deferred prompt")
    key("ArrowLeft")
    expect(box).to_contain_text("Watercolor, late")
    assert len(requests) == 7
    visit()
    expect(box).to_contain_text("Watercolor, late")
    assert len(requests) == 7
    box.get_by_title("Refresh details").click()
    expect(box).to_contain_text("Watercolor, late")
    expect(box).to_contain_text("14.5K followers")
    assert len(requests) == 10
    viewer = 13
    visit()
    expect(box).to_contain_text("Watercolor, late")
    expect(box).to_contain_text("14.5K followers")
    assert len(requests) == 13
    # Even a year later, a cached snapshot makes zero detail requests.
    p.add_init_script("const realNow=Date.now; Date.now=()=>realNow()+365*86400000;")
    visit()
    expect(box).to_contain_text("14.5K followers")
    expect(box).to_contain_text("Snapshot")
    assert len(requests) == 13
    # A rate-limited refresh must preserve the previous good snapshot.
    failed = True
    box.get_by_title("Refresh details").click()
    expect(box).to_contain_text("rate limiting")
    failed = False
    visit()
    expect(box).to_contain_text("Watercolor, late")
    assert len(requests) == 14
    viewer = None
    visit()
    expect(box).to_contain_text("Sign in to")
    assert len(requests) == 17 and "Watercolor, late" not in box.inner_text()
    assert prompt not in str(p.evaluate("marks"))
    p.evaluate("menus.at(-1)()")
    expect(p.locator("#civitai-quickview output")).to_contain_text("cache cleared")
    viewer = 13
    visit()
    expect(box).to_contain_text("14.5K followers")
    assert len(requests) == 20
    # Migrate a 1.3 record on access, then prove it survives a reload.
    viewer = 14
    p.evaluate("""() => marks['details.v1.1'] = [{
        key:location.hostname+'/14/1',expires:Date.now()-5000,
        data:{prompt:'Legacy prompt',resources:[],params:[],tags:[]}
    }]""")
    visit()
    expect(box).to_contain_text("Legacy prompt")
    assert p.evaluate("marks['details.v1.1']") == []
    visit()
    expect(box).to_contain_text("Legacy prompt")
    assert len(requests) == 20
    # A snapshot from the public API before 1.14 lacks model names. Fetch it once more, but
    # keep showing it if that fails.
    viewer = 15
    failed = True
    p.evaluate("""() => marks['details.v1.1'] = [{
        key:location.hostname+'/15/1',expires:Date.now()+5000,
        data:{prompt:'Old public prompt',publicSource:true,params:[],tags:[],
              resources:[{version:9,name:'Version #9',type:'lora'}]}
    }]""")
    visit()
    expect(box).to_contain_text("Old public prompt")
    failed = False
    visit()
    expect(box).to_contain_text("Watercolor, late")
    expect(box.locator(".model").first).to_contain_text("Sunlight")
    expect(box).to_contain_text("14.5K followers")
    expect(box).to_contain_text("word 10")
    upgraded = len(requests), len(lookups)
    visit()
    expect(box).to_contain_text("Watercolor, late")
    expect(box).to_contain_text("word 10")
    assert (len(requests), len(lookups)) == upgraded
    # Snapshots from before 1.17 have names but no trigger words. Add them once, without a new snapshot.
    viewer = 16
    p.evaluate("""() => marks['details.v1.1'] = [{
        key:location.hostname+'/16/1',expires:Date.now()+5000,
        data:{prompt:'Saved before 1.17',author:'Example',params:[],tags:[],
              resources:[{model:5,version:42,name:'Known name',versionName:'v1',type:'LORA'}]}
    }]""")
    for _ in range(2):
        visit()
        expect(box).to_contain_text("Known name")
        expect(box).to_contain_text("word 42")
        p.wait_for_timeout(200)
    assert (len(requests), len(lookups)) == (upgraded[0], upgraded[1] + 1)
    viewer = 15
    del requests[20:]
    # Denied site storage must leave generation usable in memory.
    blocked = True
    visit()
    expect(box).to_contain_text("14.5K followers")
    key("i")
    key("Enter")
    expect(box).to_contain_text("Watercolor, late")
    assert len(requests) == 23
    assert not errors, errors
    p.close()
    print("PASS details", domain)


if __name__ == "__main__":
    with sync_playwright() as playwright:
        firefox = playwright.firefox.launch()
        for site in ["com", "red"]:
            check(firefox, site)
        firefox.close()

