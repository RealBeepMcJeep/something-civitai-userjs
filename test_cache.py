"""Exercise the userscript's storage path with Firefox IndexedDB and synthetic data."""
from playwright.sync_api import sync_playwright
from test_quickview import SCRIPT, STUBS


def check(browser):
    p = browser.new_page()
    p.route("**/*", lambda r: r.fulfill(
        content_type="text/html",
        body='''<!doctype html><script id="__NEXT_DATA__" type="application/json">
          {"props":{"pageProps":{"session":{"user":{"id":9}}}}}</script><body></body>'''))
    p.goto("https://civitai.com/images")
    p.evaluate(STUBS)
    # Expose the closure in this test only. Mock the page read, leaving the
    # real async lookup, serialization, eviction and storage code intact.
    harness = """
      window.testCache = async function() {
        let requests = 0;
        const large = 'a'.repeat(75000);
        retrieve = async id => {
          requests++;
          const prompt = id === 1 ? large : 'Example ' + id;
          return {data: {...selectGeneration({meta: {prompt}}),tags:[]},owner:9};
        };
        const load = id => generationData(String(id),false,()=>{});
        for(let i=1;i<=160;i++)await load(i);
        const size = await transact('readonly',store=>store.count());
        const ram = metadata.size;
        const firstEvicted = !metadata.has(cacheKey('1'));
        const first = await load(1);
        resetMetadata();
        const last = await load(160);
        const sample = await transact('readonly',store=>store.getAll(undefined,1));
        return {requests,size,ram,firstEvicted,largeOK:first.data.prompt===large,
          lastOK:last.data.prompt==='Example 160',
          fields:Object.keys(sample[0]).sort()};
      };
    """
    index = SCRIPT.rindex("})();")
    p.evaluate(SCRIPT[:index] + harness + SCRIPT[index:])
    result = p.evaluate("testCache()")
    assert result == dict(requests=160, size=160, ram=128, firstEvicted=True,
                          largeOK=True, lastOK=True, fields=["bytes", "iv"]), result
    p.close()
    print("PASS persistent cache", result)


if __name__ == "__main__":
    with sync_playwright() as playwright:
        firefox = playwright.firefox.launch()
        check(firefox)
        firefox.close()
