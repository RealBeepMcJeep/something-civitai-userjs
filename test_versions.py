"""Offline Firefox coverage for model version comparison and navigation."""
from datetime import datetime, timezone
from urllib.parse import urlparse
from test_details import flattened, script
from test_quickview import SCRIPT, STUBS
from playwright.sync_api import sync_playwright, expect


NOW = datetime(2026, 12, 30, 12, tzinfo=timezone.utc).timestamp()


def version(i, name, days, downloads, hidden=False):
    date = datetime.fromtimestamp(NOW - days * 86400, timezone.utc).isoformat()
    return dict(id=i, name=name, publishedAt=date, createdAt="2019-01-01T00:00:00Z",
                rank={"downloadCountAllTime": downloads}, hiddenMetrics={"downloads": hidden})


def fixture(model_id, rows):
    query = {"queryKey": [["model", "getById"], {"input": {"id": model_id}}],
             "state": {"data": {"id": model_id, "modelVersions": rows}}}
    props = {"id": model_id, "trpcState": flattened({"queries": [query]})}
    pills = ''.join(
        f'<div><button class="test_filled{"Blue" if i == 0 else "Gray"}" '
        f'data-civitai-ui="button" value="{row["id"]}"><span>{row["name"]}</span></button></div>'
        for i, row in enumerate(rows)
    )
    return f"""<!doctype html>{script(props)}
    <style>.mantine-ScrollArea-viewport>div{{display:table;min-width:100%}}
    #versions{{display:flex;white-space:nowrap;flex-wrap:nowrap}}
    .mantine-ScrollArea-root{{overflow:hidden}}</style>
    <main data-tour="model:start">
      <div class="mantine-ScrollArea-root"><div class="mantine-ScrollArea-viewport">
      <div><div class="test_leftArrow"><button aria-label="Scroll versions left"></button></div>
      <div id="versions">{pills}</div></div></div></div>
      <div class="test_detailsPanel"><div class="test_detailRow"><span>Stats</span>
      <div><div><svg class="tabler-icon-download"></svg><p>1,075</p></div></div></div></div>
      <div class="mantine-ScrollArea-viewport"><div><div><div><button>Other</button></div></div></div></div>
    </main>"""


def run(browser, site):
    p = browser.new_page(viewport={"width": 640, "height": 700})
    rows = [version(1, "First", 10.75, 1075), version(2, "Older", 100, 15050),
            version(3, "New", 0.25, 30), version(4, "Private", 40, 10000000, True),
            version(5, "No downloads", 90, 0)]
    rows += [version(i, f"Edition {i}", 46, 32) for i in range(6, 34)]
    errors, calls = [], []
    p.on("pageerror", lambda e: errors.append(str(e)))

    def route(r):
        if r.request.resource_type == "document":
            return r.fulfill(content_type="text/html", body=fixture(1, rows))
        calls.append(urlparse(r.request.url).path)
        r.fulfill(content_type="text/html", body=fixture(2, [version(1, "First", 15, 525)]))

    p.route("**/*", route)
    p.goto(f"https://civitai.{site}/models/1/demo?modelVersionId=1")
    p.evaluate(STUBS + f"Date.now=()=>{NOW * 1000};")
    p.evaluate("""() => {
      const list=document.getElementById("versions");
      list.onclick=e=>{
        const b=e.target.closest('button');
        for(const x of list.querySelectorAll('button'))x.className=x===b?'test_filledBlue':'test_filledGray';
        history.replaceState(null,'','?modelVersionId='+b.value);
      };
    }""")
    p.evaluate(SCRIPT)
    pills = p.locator("[data-cq-version-label]")
    daily = p.locator("[data-cq-daily]")
    tools = p.locator("[data-cq-tools] button")
    expect(pills).to_have_count(33)
    expect(pills.first).to_have_attribute("data-cq-version-label", "10d · ↓ 100/day")
    expect(pills.nth(2)).to_have_attribute("data-cq-version-label", "6h · ↓ 30/day*")
    expect(pills.nth(3)).to_have_attribute("data-cq-version-label", "40d · —/day")
    expect(pills.nth(4)).to_have_attribute("data-cq-version-label", "90d · ↓ 0/day")
    expect(daily).to_have_attribute("data-cq-daily", "100 downloads/day")
    expect(p.locator("[data-cq-version-list]")).to_have_count(1)
    assert p.locator("#versions").evaluate("l=>l.scrollWidth<=l.clientWidth && l.offsetHeight>100")
    first_visual_name = """l=>[...l.children].sort((a,b)=>a.offsetTop-b.offsetTop||a.offsetLeft-b.offsetLeft)[0].innerText"""
    tools.click()
    assert p.locator("#versions").evaluate(first_visual_name) == "Older"
    pills.nth(1).click()
    expect(daily).to_have_attribute("data-cq-daily", "150.5 downloads/day")
    assert p.url.endswith("modelVersionId=2")
    tools.click()
    assert p.locator("#versions").evaluate(first_visual_name) == "First"
    pills.nth(3).click()
    expect(daily).to_have_count(0)
    assert not calls
    p.evaluate("""() => {
        const l=document.querySelector('#versions');
        l.replaceChildren(l.firstElementChild);
        l.querySelector('button').className='test_filledBlue';
        history.pushState(null,'','/models/2/test');
    }""")
    expect(daily).to_have_attribute("data-cq-daily", "35 downloads/day")
    expect(tools).to_have_count(0)
    assert calls == ["/models/2/test"]
    p.evaluate("history.pushState(null,'','/images')")
    expect(pills).to_have_count(0)
    assert not errors, errors
    p.close()
    print("PASS version comparison", site, flush=True)


if __name__ == "__main__":
    with sync_playwright() as playwright:
        firefox = playwright.firefox.launch()
        for site in ["com", "red"]:
            run(firefox, site)
        firefox.close()
