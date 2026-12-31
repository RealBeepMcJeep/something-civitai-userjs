"""Offline regressions: shared marks, long skip searches, quick reactions and video clicks."""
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


def load(browser, domain, markup, seed="", script=SCRIPT):
    p = browser.new_page(viewport={"width": 1100, "height": 730})
    p.errors = []
    p.on("pageerror", lambda e: p.errors.append(str(e)))
    p.route("**/*", lambda r: r.fulfill(content_type="text/html", body=markup)
            if r.request.resource_type == "document" else r.fulfill(content_type="image/svg+xml", body=SVG))
    p.add_init_script(STUBS + seed)
    p.goto(f"https://civitai.{domain}/images")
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
    # Native player controls keep working.
    p.locator("#c1 video").evaluate("v=>{v.controls=true;v.closest('a').onclick=e=>e.preventDefault()}")
    p.locator("#c1 video").click()
    expect(p.locator("#civitai-quickview section")).to_be_hidden()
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
    for _ in range(3):
        p.keyboard.press("j")
        p.wait_for_timeout(300)
    expect(ui.locator("#id")).to_have_text("#1201", timeout=20000)
    expect(ui.locator("#position")).to_have_text("Image 1,201")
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
    p.keyboard.press("j")
    p.wait_for_function("scrollY>20000", timeout=250)
    expect(ui.locator("#id")).to_have_text("#1201", timeout=20000)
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
    search(browser, domain)
    capped(browser, domain)
    print("PASS regressions", domain, flush=True)


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.firefox.launch()
        for domain in ("com", "red"):
            run(browser, domain)
        browser.close()
