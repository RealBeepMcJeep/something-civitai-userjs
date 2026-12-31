"""Offline Firefox tests for the settings dialog, session path and server failures."""
import re
from playwright.sync_api import sync_playwright, expect
from test_quickview import SCRIPT, STUBS, tile


def run(browser, domain):
    p = browser.new_page(viewport={"width": 1260, "height": 790})
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    markup = """<!doctype html><style>
    body{background:#16191d;color:white}main{display:grid;grid-template-columns:repeat(4,230px)}
    header,header div{display:flex}article{position:relative;width:220px;height:300px}
    a{display:block}</style>
    <header><div><div><button>Create</button><button aria-label="More create options">+</button></div></div></header>
    <main class="gallery_queries">""" + ''.join(tile(i, "feed") for i in range(1, 9)) + '</main>'
    p.route("**/*", lambda r: r.fulfill(content_type="text/html", body=markup)
            if r.request.resource_type == "document" else r.fulfill(content_type="image/svg+xml",
            body='<svg xmlns="http://www.w3.org/2000/svg" width="220" height="230"/>'))
    p.add_init_script(STUBS + """
      marks.skip={opened:true,gallery:false,reacted:true};
      marks.dislikes=['2'];marks.stars=['4'];marks.hidden=['8'];
      marks['views.4']={'4':[123,456]};
      marks['parallax.origin']='http://127.0.0.1:22222';
      window.sent=[];
      window.GM_xmlhttpRequest=o=>{
        sent.push(o.url);
        const timer=setTimeout(()=>{
          if(o.url.includes('image.civitai.com'))o.onload({status:200,response:Uint8Array.from([255,216,255,42]).buffer});
          else if(o.url.startsWith('http://127.0.0.1:22222/v1/'))o.onload({status:404});
          else if(o.url==='http://127.0.0.1:22222/health')o.onload({status:503});
          else if(o.url==='https://parallax.example.org/health')o.onload({status:200,response:new TextEncoder().encode('<html>').buffer});
          else if(o.url==='https://parallax.example.org/api/feature/health')o.onload({status:200,response:new TextEncoder().encode(
              JSON.stringify({status:'ok',service:'feature-api'})).buffer});
          else o.onerror();
        },10);
        return {abort(){clearTimeout(timer);o.onabort()}};
      };
    """)
    p.goto('https://civitai.'+domain+'/images?tags=42')
    version = re.search(r"^// @version\s+(\S+)", SCRIPT, re.M).group(1)
    p.evaluate("version => window.GM_info = {script: {version}}", version)
    # Only open the nested settings shadow tree to the automated test.
    p.evaluate(SCRIPT.replace("mode: 'closed'", "mode: 'open'"))
    ui = p.locator("#civitai-quickview")
    dlg = ui.locator("#preferences")
    key = p.keyboard.press

    def at(i):
        expect(ui.locator("#id")).to_have_text(f"#{i}")
        expect(ui.locator("#position")).to_have_text(f"Image {i}")
        expect(ui.locator("#stage img")).to_have_attribute("alt", f"Image {i}")

    p.locator("[data-cq-settings]").click()
    expect(dlg).to_be_visible()
    footer_version = dlg.locator(".bottom #version")
    expect(footer_version).to_be_visible()
    expect(footer_version).to_have_text("Quickview v" + version)
    expect(dlg.locator('[role=switch]:visible')).to_have_count(3)
    gallery = dlg.get_by_role("switch", name="Skip seen thumbnails")
    expect(gallery).to_have_attribute("aria-checked", "false")
    gallery.click()
    assert p.evaluate("menuInfo.find(m=>m.id==='cq-skip-gallery').caption.includes('· On ·')")
    gallery.click()
    assert p.evaluate("menuInfo.filter(m=>m.id==='cq-skip-gallery').length")==1
    dlg.locator("#done").click()
    p.locator("#c1 img").click()
    at(1)
    expect(ui.locator('[data-k="p"]')).to_have_text("P · Paused")
    assert p.evaluate("sent.length===2 && marks['parallax.enabled']===false")
    key("ArrowRight")
    at(3)
    key("ArrowRight")
    at(5)
    p.wait_for_timeout(300)
    assert p.evaluate("sent.length")==2
    # Remove a virtualized card. Back can still display it but cannot react on another card.
    p.locator("#c3").evaluate("el=>el.remove()")
    key("ArrowLeft")
    at(3)
    key("1")
    assert not p.evaluate("events")
    key("p")
    expect(dlg.locator("#serverStatus")).to_contain_text("Paused")
    dlg.locator("#done").click()
    key("k")
    at(1)
    key("j")
    at(3)
    key("ArrowRight")
    at(5)
    key("ArrowRight")
    at(6)
    key("ArrowLeft")
    at(5)
    key("p")
    expect(dlg.locator("#serverStatus")).to_contain_text("Paused")
    expect(footer_version).to_be_visible()
    field=dlg.locator("#endpoint")
    expect(field).to_have_value("http://127.0.0.1:22222")
    for invalid in ["https://user:secret@localhost/path", "https://localhost/path?q=1",
                    "https://localhost/path#fragment", "ftp://localhost/path"]:
        field.fill(invalid)
        dlg.locator("#test").click()
        expect(dlg.locator("#serverStatus")).to_contain_text("Leave out")
    assert p.evaluate("sent.length")==2
    for url, message in [("http://127.0.0.1:22222", "HTTP 503"),
                         ("https://parallax.example.org", "HTTP 200")]:
        field.fill(url)
        dlg.locator("#test").click()
        expect(dlg.locator("#serverStatus")).to_contain_text(message)
    base="https://parallax.example.org/api/feature"
    field.fill(base + "/")
    dlg.locator("#test").click()
    expect(dlg.locator("#serverStatus")).to_contain_text("reachable")
    assert p.evaluate("sent.at(-1)") == base + "/health"
    dlg.locator("#apply").click()
    expect(dlg.locator("#control [role=switch]")).to_have_attribute("aria-checked","true")
    dlg.locator("#control [role=switch]").click()
    assert not p.evaluate("marks['parallax.enabled']")
    assert p.evaluate("marks['parallax.origin']") == base
    dlg.locator("#forget").click()
    assert p.evaluate("marks['parallax.origin']===''")
    dlg.locator('[data-page=history]').click()
    expect(footer_version).to_be_visible()
    dlg.get_by_role("button", name="Clear opened in Quickview").click()
    dlg.locator("#cancel").click()
    assert p.evaluate("marks['views.4'][4][1]")==456
    sighting=p.evaluate("marks['views.4'][4][0]")
    assert sighting > 0
    dlg.get_by_role("button", name="Clear opened in Quickview").click()
    dlg.locator("#confirm").click()
    assert p.evaluate("marks['views.4'][4]")==[sighting,0]
    dlg.get_by_role("button", name="Clear seen thumbnails").click()
    dlg.locator("#confirm").click()
    assert p.evaluate("!marks['views.4'][4]")
    dlg.locator("#done").click()
    key("ArrowLeft")
    at(3)
    key("ArrowRight")
    at(5)
    key(",")
    dlg.locator('[data-page=history]').click()
    dlg.get_by_role("button", name="Clear all viewed images").click()
    dlg.locator("#confirm").click()
    assert p.evaluate("Object.keys(marks).filter(k=>k.startsWith('views.')).every(k=>!Object.keys(marks[k]).length)")
    assert p.evaluate("marks.dislikes[0]==='2' && marks.stars[0]==='4' && marks.hidden[0]==='8'")
    key("Escape")
    expect(dlg).to_have_count(0)
    key("ArrowRight")
    at(6)
    key(",")
    expect(dlg).to_be_visible()
    dlg.locator("#done").click()
    key("Escape")
    p.evaluate("menus[menuInfo.findIndex(m=>m.caption==='Quickview · Settings')]()")
    expect(dlg).to_be_visible()
    assert not errors, errors
    p.close()
    print("PASS settings and navigation",domain,flush=True)


if __name__=="__main__":
    with sync_playwright() as playwright:
        firefox=playwright.firefox.launch()
        for domain in ["com","red"]:
            run(firefox, domain)
        firefox.close()
