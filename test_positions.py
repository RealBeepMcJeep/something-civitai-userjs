"""Firefox gallery numbering with virtualized columns and a separate model showcase."""
from playwright.sync_api import expect, sync_playwright
from test_quickview import SCRIPT, STUBS, tile


def run(browser, domain):
    p = browser.new_page(viewport={"width": 1440, "height": 900})
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    # IDs deliberately differ from positions. Mount each column in DOM order.
    cards = {str(i): tile(800 - i, "feed") for i in range(1, 45)}
    html = """<!doctype html><style>
    body {margin:0} main {position:relative;height:5600px}
    [data-masonry-item] {position:absolute;top:0;width:220px;height:265px}
    article {position:relative} a {display:block} aside {position:fixed;top:0;right:0}
    </style><main class="grid_queries"></main><aside data-carousel>""" + tile(900, "feed") + "</aside>"
    p.route("**/*", lambda r: r.fulfill(content_type="text/html", body=html)
            if r.request.resource_type == "document" else r.fulfill(content_type="image/svg+xml",
            body='<svg xmlns="http://www.w3.org/2000/svg" width="220" height="230"/>'))
    p.add_init_script(STUBS + """
        marks.hidden=['787']; marks.dislikes=['786','785','784']; marks.skip={reacted:true};
    """)
    page = "/images?sort=Newest" if domain == "com" else "/models/123/example?modelVersionId=9"
    p.goto("https://civitai." + domain + page)

    def mount(start, end):
        p.evaluate("""([cards,start,end])=>{
            const main=document.querySelector('main');
            main.replaceChildren();
            for(let col=0;col<2;col++)for(let i=start+col;i<=end;i+=2) {
                const div=document.createElement('div');
                div.dataset.masonryItem='true';
                div.style.transform='translateY('+Math.floor((i-1)/2)*270+'px)';
                div.style.left=col*240+'px';
                div.innerHTML=cards[i];
                main.append(div);
            }
        }""", [cards, start, end])
        p.wait_for_function("document.querySelector('main article[data-cq-tile]') !== null")

    p.evaluate(SCRIPT)
    ui = p.locator("#civitai-quickview")
    key = p.keyboard.press

    def at(i, label=None):
        expect(ui.locator("#id")).to_have_text("#" + str(800 - i))
        expect(ui.locator("#position")).to_have_text("Image " + (label or str(i)))

    mount(1, 10)
    mount(7, 18)
    p.locator("#c788 img").click()
    at(12)
    key("ArrowRight")
    at(17)  # includes the hidden card and three local dislikes
    mount(15, 26)
    key("ArrowLeft")
    at(12)  # card is detached
    key("ArrowRight")
    at(17)
    key("ArrowRight")
    at(18)
    key("Escape")
    p.locator("#c780 img").click()
    at(20)
    key("Escape")
    p.locator("#c900 img").click()
    expect(ui.locator("#position")).to_have_text("Image 1")
    key("Escape")
    # Swap the cards in one go. A refresh in between would count the old ones too.
    p.evaluate("document.querySelector('main').replaceChildren();history.pushState({}, '', location.pathname+'?tags=6')")
    mount(31, 40)
    p.locator("#c767 img").click()
    at(33, "≥3")  # No observed cards above this window for the new filter.
    key("Escape")
    assert not errors, errors
    p.close()
    print("PASS gallery position", domain, flush=True)


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.firefox.launch()
        for domain in ("com", "red"):
            run(browser, domain)
        browser.close()
