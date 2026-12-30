# Civitai Quickview

Review images in a Civitai feed without opening a detail page for every image. The same script runs on `civitai.com` and `civitai.red`.

**[Install Civitai Quickview](https://raw.githubusercontent.com/RealBeepMcJeep/something-civitai-userjs/main/civitai-quickview.user.js)** · [Read the source](./civitai-quickview.user.js) · [Report a problem](https://github.com/RealBeepMcJeep/something-civitai-userjs/issues)

## Firefox setup

1. Install [Violentmonkey for Firefox](https://addons.mozilla.org/firefox/addon/violentmonkey/).
2. Open the install link above and confirm installation in Violentmonkey. Leave updates enabled.
3. Reload any Civitai tabs. Pick a model gallery or set your filters on `/images`. Hover an image and press **Space**, or click it. Use **J** and **K** to move through the gallery.

The key bindings are the same on macOS and Windows. Sign in to Civitai on the domain you are using for Civitai reactions or collections. Local dislikes work signed out. No API key is required. Disable other scripts that replace the lightbox or intercept the same keys while using Quickview.

## Controls

| Key | Action |
| --- | --- |
| Space | Open the hovered image or close the viewer |
| J, →, ↓ | Next image |
| K, ←, ↑ | Previous image |
| 1 | Toggle 👍 Like |
| 2 | Toggle ❤️ Heart |
| 3 | Toggle 😂 Laugh |
| 4 | Toggle 😢 Cry |
| 5 | Toggle 👎 Dislike locally on the hovered image or the image in the viewer |
| I | Toggle generation data when available |
| C | Open Civitai’s collection chooser. Select a collection and confirm there |
| F | Toggle a local favorite |
| H | Hide locally and skip in navigation. Hover the hidden tile and press H again to restore it |
| Enter | Open the image page in a new tab |
| Esc | Close the viewer and return to the original scroll position |

Click a still image inside the viewer to switch between fit and zoom. Modified clicks remain available for the browser. The script ignores modified hotkeys, typing fields and held reaction keys. Use the Violentmonkey popup to list local favorites, review dislikes or restore hidden images.

## Local dislikes

Hover an image and click **👎** or press **5**. You can do the same in the viewer. The highlighted thumb stays visible on the gallery tile. Press **5** again to undo. To review or remove old ratings, open the Violentmonkey popup and choose **Quickview · Local dislikes**.

The script stores the image ID in Violentmonkey. It sends no dislike request to Civitai. Dislikes leave your native reactions, favorites and feed order alone. Use **H** separately if you want to hide the image. Both domains share the list in one Firefox profile, including when you switch Civitai accounts. Quickview does not sync it between computers.

## How it works

- Quickview reads the image links mounted by Civitai. It follows the current filters and orders the masonry grid by screen position, top to bottom and left to right. The model showcase and the community gallery have separate navigation. Model carousels can expose just a few slides at a time.
- The viewer displays the existing preview while loading a larger rendition. It warms up to two images ahead and one behind, with a six-entry in-memory cache. Preloading skips video and respects the browser’s data saver signal. Blurred and unavailable media stay with Civitai.
- Each native reaction key (1–4) targets the hovered card or the exact card in the viewer. Quickview looks up the named native reaction and expands the row when necessary. It never chooses by position or sends its own reaction request. If the card changes during expansion it cancels the action.
- Button colors and messages reflect Civitai’s displayed state. Civitai can roll back a change if the server rejects it. Wait for a pending reaction to finish before toggling it again.
- C closes the viewer at the selected card and opens the native menu. If the menu text changes, select the collection action manually. No destination is chosen automatically.
- Local favorites, dislikes and hidden IDs are saved in this script’s Violentmonkey storage. They are shared by both domains in the same browser profile. They are independent of your Civitai account. No analytics, external runtime libraries or background uploads.
- Generation data is requested on demand from the current Civitai domain. Changes to the site’s internal endpoint or permissions can make some metadata unavailable.
- On long feeds, Quickview scrolls the original page behind the viewer to bring more cards into view. If the site stops loading, close the viewer and scroll normally. On heavily changing feeds, returning to the same scroll offset may show different items.

## Updates and development

Violentmonkey checks the raw userscript on the main branch. To distribute an update, bump `@version` in the header, run the tests and commit the file to main. The next automatic or manual update check can then pick it up. Changes to a local installed copy may be overwritten.

Run the isolated Firefox tests from this directory with Python and Playwright installed.

```sh
python -m pip install playwright
python -m playwright install firefox
python test_quickview.py
```

The tests use simulated pages, a local storage stub, intercepted media and mock reaction controls. They do not access a real account. For a live smoke test, try both a filtered feed and a model gallery. Check that the highlighted reaction matches the native card after closing. If a shortcut fails, include your Firefox and Violentmonkey versions, page type, key and what happened. Keep account details, cookies, private URLs and full page dumps out of public issues.

