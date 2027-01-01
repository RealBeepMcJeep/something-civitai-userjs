# Civitai Quickview

Review images in a Civitai feed without opening a detail page for every image. The same script runs on `civitai.com` and `civitai.red`.

**[Install Civitai Quickview](https://raw.githubusercontent.com/RealBeepMcJeep/something-civitai-userjs/main/civitai-quickview.user.js)** · [Read the source](./civitai-quickview.user.js) · [Report a problem](https://github.com/RealBeepMcJeep/something-civitai-userjs/issues)

## Firefox setup

1. Install [Violentmonkey for Firefox](https://addons.mozilla.org/firefox/addon/violentmonkey/).
2. Open the install link above and confirm installation in Violentmonkey. Leave updates enabled.
3. Reload any Civitai tabs. Use the front page, pick a model gallery or set your filters on `/images` or `/videos`. The image and video tabs of a profile, image search, collections, tool pages, hubs, challenge entries and profile folders work too. Hover an image or video and press **Space**, or click it. Use **J** and **K** to move through the gallery.

The key bindings are the same on macOS and Windows. Sign in to Civitai on the domain you are using for generation data, Civitai reactions or collections. Local dislikes work signed out. No API key is required. Disable other scripts that replace the lightbox or intercept the same keys while using Quickview.

## Compare model versions

On model pages the native version buttons wrap onto new lines. Each pill shows the age since that version was published and its lifetime average downloads per day. Hover for the exact publication time and total downloads. The selected version’s rate also appears under **Details → Stats**. Use **Sort by downloads/day ↓** to bring higher averages to the front and **Restore Civitai order** to undo the sort. Sorting preserves your selection.

- A pill reading **108d · ↓ 99.2/day** is 108 full days old and averages 99.2 downloads per day. Quickview divides the version’s lifetime downloads by the exact time since publication, including fractional days. This is a lifetime average, so it cannot tell you how many people downloaded the version yesterday.
- An asterisk marks a release less than 24 hours old. Its rate uses the number downloaded so far to avoid projecting a whole day from a few minutes. Missing or hidden counts show a dash and sort last.
- Quickview reads Civitai’s embedded model data when available. If you navigate from another page, it can fetch the model page and, if needed, request its version list. No per-version requests or simulated clicks are required.

## Controls

| Key | Action |
| --- | --- |
| Space | In the gallery, open the hovered image or video. On an image, go to the next one. On a video, tap to play or pause and hold for 2× speed |
| J, →, ↓ | Next image |
| K, ←, ↑ | Previous image |
| 0 | Clear active Civitai image reactions and the local dislike |
| 1 | Toggle 👍 Like |
| 2 | Toggle ❤️ Heart |
| 3 | Toggle 😂 Laugh |
| 4 | Toggle 😢 Cry |
| 5 | Toggle 👎 Dislike locally on the hovered image or the image in the viewer |
| V | Play or pause the video, like a tap on Space |
| I | Toggle generation data when available |
| , | Open Quickview settings in the viewer |
| P | Open Parallax settings when off or paused. When on, open or close the tag panel, or send a missing original for tagging |
| C | Open Civitai’s collection chooser. Select a collection and confirm there |
| F | Toggle a local favorite |
| H | Hide locally and skip in navigation. Hover the hidden tile and press H again to restore it |
| Enter | Show generation data in Quickview, or retry a failed lookup |
| Esc | Close the viewer and return to the gallery at the last image you viewed |

The viewer reserves equal space for Parallax and Info, so either can open or close without shifting, resizing or covering the image. This leaves less room for wide images even when both panels are closed. Previous, Next, **Copy prompt** and reaction feedback are in the footer. On narrow windows, skip switches are available from Settings.

Click a still image inside the viewer to switch between fit and zoom. Zooming loads the original file. Modified clicks remain available for the browser. The script ignores modified hotkeys, typing fields and held reaction keys. Use the Violentmonkey popup to list local favorites, review dislikes or restore hidden images.

## Parallax image tags (optional)

**Setup** — Open **Quickview settings → Parallax**. Enter the trusted **Feature API base URL**. Use `http://127.0.0.1:22911` for a local server, or include the full proxy prefix as in `https://parallax.example.org/api/feature`. Quickview strips trailing slashes. Leave out `/v1`, credentials, query strings and fragments.

**Test connection** appends `/health` without sending an image or hash. A proxy at `/api/feature` receives `GET /api/feature/health` for this check and `POST /api/feature/v1/features/lookup` for a lookup. Uploads and resumable sessions use the same prefix. Choose **Save & enable** to apply the URL and start lookups. Configure each browser profile separately. Existing server settings remain valid.

**Recovery** — If the server does not answer or reports a server error, Quickview retries the lookup once. After three images in a row fail, the button shows **P · Offline** and Quickview waits a minute before trying again by itself, then up to five minutes. It also tries again when your computer reconnects to a network. Press **P** to try at once. This never sends an image. Lookups stay on, so a restart or a trip away from your network needs no action.

Quickview pauses lookups only when the address itself looks wrong, for example HTTP 401, 403 or 404, or an answer that is not from Parallax. It keeps the address for editing. Press **P** when paused to reopen settings. Correct the address, test it and choose **Save & enable**. You can also switch **Parallax lookups** off to cancel pending requests in this tab and keep the address, or choose **Forget server** to remove it. Reload other open tabs to apply the change everywhere.

**Browsing** — Open a still image with Space or a click. Quickview requests the original file from Civitai, computes SHA-256 locally, and asks Parallax for existing results. Resizing and recompression change the hash, so a previously indexed preview may differ from the original. The first check can download a larger file than the preview. Signed-in viewers can reuse encrypted file hashes in IndexedDB. The script skips videos, blurred cards, unsupported CDN URLs and thumbnails you simply scroll past.

- **Panel** — **P** opens and closes the panel, and the button is lit while it is open. Quickview remembers the choice for the next image and the next visit. It never opens by itself.
- **Ready** — PixAI and WD appear side by side in a compact panel on the left. The columns stack when the panel is too narrow to read both. Each bar shows a model score, with the highest scores first. Copy a list or expand the first 20 to see up to 50 tags per model at a minimum score of 0.35. Use **Enter** to view generation details alongside them.
- **P · Analyze** — Press **P** or click the button to send a missing original. Pressing **P** directly over a gallery card opens it and authorizes submission if needed. The script checks the hash before uploading and follows existing jobs without resending the image.
- **Processing** — You can keep browsing. Submitted jobs can finish in the background while this tab stays open. The results appear on the corresponding image. Closing the panel does not stop a job. After a timeout, use **↻** to look up the hash again.
- **↻** checks the server without authorizing a new upload. **×** closes the panel, like **P**. Recent tag results are reused in the tab. The generation cache clear command also clears stored file hashes on this domain.

**Network and privacy** — Parallax starts disabled. The cross-origin request grant and wildcard connection declaration support user-configured server names. The script requests original files from the Civitai image CDN and uses your configured base URL for Parallax requests. These requests are anonymous, so a proxy that requires browser login cookies will block them. Use a trusted network or HTTPS. Plain HTTP exposes traffic to network observers. Automatic lookups send the digest and tag options in the JSON body. Only an explicit **P** or button action can send image bytes. No embeddings are requested. JPEG, PNG, GIF and WebP are supported up to 100 MiB. Uploads over 1 MiB use resumable parts. The script does not persist the original image.

## Generation data

Hover a thumbnail and press **Enter**, or press **Enter** in the lightbox. The details appear alongside the image. **I** toggles the sidebar. Leave it open to inspect each image as you browse. **Open ↗** still opens the native image page in a separate tab when you choose it.

- **Copy prompt** in the footer copies the entire positive prompt even with Info closed. Quickview checks its cache and fetches missing details in the background. Moving to another image cancels a pending copy. Only a copy action writes to the clipboard.
- Expand long prompts and resource lists. **Copy** copies the full prompt even when collapsed. **Copy all** includes both prompts, the displayed generation settings and a resource list.
- Model names link to their versions. The download arrow opens the version’s Civitai download URL, subject to the usual access rules. Checkpoint, LoRA, strength, sampler, seed and other fields depend on what Civitai supplies.
- Quickview also shows the creator, upload age, creator stats, content rating and linked tags when available. Follow, tip, message and vote on Civitai itself.
- **↻** requests fresh details. If you see a sign-in notice, sign in on the current domain and reload the gallery. Private or missing generation settings may remain unavailable.

Quickview reads the same-origin image page in the background with your existing session. It parses only the embedded page data and never mounts the fetched HTML. If the page defers generation details, Quickview requests them separately. If the image page or generation request returns HTTP 401 or 403, Quickview can ask the same domain’s [public images API](https://github.com/civitai/civitai-developer-docs/blob/main/site/reference/images.md) for metadata matching the exact image ID. It asks for every rating, because the API otherwise returns only PG images and this image is already in your gallery. After Civitai refuses a generation request with HTTP 401, Quickview uses only the page and the public API until you reload the tab. This source can omit prompts, tags and creator stats. It lists models and LoRAs only by version number, so Quickview looks up each one in the same domain’s public model API to show its name, version and link. Each tab asks once per version. The same lookup supplies trigger words. The panel notes public results at the bottom, and reports access failures separately from sign-in notices. It skips the fallback when the image page marks the metadata hidden or the image restricted. It can also request creator stats and image tags. A prompt can appear before those finish. Rapid navigation briefly delays new lookups, and concurrent lookups for the same image share a request.

**Trigger words** appear under each LoRA, LyCORIS and embedding, as its creator listed them on Civitai. Click one to copy it, or **Copy** for all of them. They may not all be in this image’s prompt.

**Other metadata** shows the settings Civitai’s own panel lists, in the same order. Width and height share one label. **Show more** reveals the rest, such as hashes and technical switches, and **Copy all** always includes everything.

### Generation cache

Starting with 1.4.0, successful lookups are saved in IndexedDB **without an expiration date or a record limit**. The 128-entry limit applies only to the tab’s memory. Opening an older image reads its snapshot from disk. A cache hit makes no new metadata requests. There are three exceptions. Snapshots saved from the public API before 1.14 are fetched once more, because they lack model names. A name that could not be loaded is tried again. Trigger words are added to snapshots saved before 1.17. The browser may still download images and avatars as usual.

Each snapshot includes the displayed prompts, parameters, resources, creator details, stats, rating and tags. Quickview stores no image files, page HTML or session cookies in this database. Check the snapshot date at the bottom of the panel. Counts, tags, resource names and prompt visibility can change. Use **↻** for a fresh lookup. If a refresh fails, the previous snapshot remains available on reopening. Failed and empty lookups do not create cache entries.

- Records are scoped to this browser profile, domain and signed-in account. Existing 1.3 entries migrate when opened. If the account cannot be matched or storage is unavailable, the script can still keep a copy in this tab.
- Site scripts share access to IndexedDB, so Quickview encrypts each record with Web Crypto and keeps the key material in Violentmonkey. As with any details you display on the site, the visible panel can be read by page scripts. Clearing browser site data, storage pressure or losing the userscript’s key can make entries unavailable.
- **Violentmonkey → Quickview · Clear generation cache on [domain]** clears that domain’s stored snapshots across accounts and this tab’s memory. Run it on both sites to clear both databases. Reload any other open tabs to discard their memory copies. History, reactions and local ratings are separate. Prompts are excluded from the history CSV.

## Settings and navigation

Use the sliders icon near **Create** in the site header, **Settings** or the comma key in the viewer, or **Violentmonkey → Quickview · Settings**. The **Browsing** switches save immediately. In the viewer, the **Skip** buttons **Opened**, **Seen** and **Reacted** are the same three switches and light up when on. Violentmonkey commands show **On** or **Off**.

**Image size** sets how large an image the viewer loads. **Auto** picks the smallest size that fills your window, taking the image’s shape and your display’s scaling into account, and the note beside it shows what that means for the current window. Choose **800 px** for speed or **Original file** for the exact upload. Original files are large, so only one is loaded ahead. The choice applies to every tab in this browser.

**Image 17** beside the Civitai ID means the 17th image in this gallery, counting from 1 in the grid’s visual order. It includes images skipped by Quickview. If you open Image 12 and skip four cards, the next stop reads Image 17. Back and Forward restore the numbers along with the images. The model showcase and the community gallery count separately. The front page counts as one gallery, and Next scrolls past blocks that hold no images.

Quickview remembers card positions for the current page as you scroll. It counts each distinct image card once, including locally hidden cards, and ignores non-image slots such as ads. If Civitai loads a section without the earlier rows, **Image ≥17** means Quickview can account for at least 17 positions. No extra network requests or persistent history entries are needed to count cards.

**Left retraces your path. Right replays it.** If you visited A → C → F, two Left presses take you back to A. Two Right presses return you to F via C, even if you have since reacted to C or changed a skip setting. Only the next Right press searches for a new image using the current filters. At the start of your path, Left can add earlier images without filtering. Hidden images stay hidden. Closing the viewer starts a fresh path next time.

| Switch | When searching forward, skip images that… |
| --- | --- |
| Skip opened images | You opened in Quickview, including on previous visits |
| Skip seen thumbnails | Were at least half visible in the grid for 750 ms, even if never opened |
| Skip images I reacted to | Show your Like, Heart, Laugh or Cry on the card, or have your local 👎 |

Next keeps searching while the feed supplies new cards. During a long skip the position turns amber and counts up (**⏩ Image 640**), the footer says whether it is fast-forwarding or waiting for Civitai, and the total skipped appears on arrival. If it stops without a match, it returns to the current image, and the next press continues from where the search ended. **Esc** stops a search and keeps the viewer open.

Any enabled rule can skip an image. All start off. To review images you have never opened, leave **Skip seen thumbnails** off. Otherwise even the grid you just viewed can count. The switches leave the grid intact and you can still click individual tiles. Native reactions depend on what the signed-in site shows on each card.

## Reset viewing history

In **Quickview settings → History**, check the counts and clear **Seen thumbnails**, **Opened in Quickview**, or both. Confirm deletion to reset the selected timestamps on both sites for this browser profile. You can export a CSV first through **Violentmonkey → Quickview · Viewing history**. Clearing history preserves your current path, dislikes, favorites, hidden images, native reactions and cached data. Recording resumes when you return to browsing.

## What carries across domains

With the same Quickview installation in one browser profile, both domains use the same Violentmonkey storage for gallery sightings, Quickview opening times, local dislikes, favorites, hidden images, skip switches and the Parallax server setting. Review records are keyed by image ID even when you switch accounts. Refocus or reload another open tab to pick up changes.

Generation snapshots and saved Parallax hashes are separate by site and account. Native reactions come from the Civitai card in the current session. Quickview does not synchronize between computers by itself. To move your lists, see below.

## Back up or move your lists

Open **Quickview settings → Lists** and choose **Export to file** to save your favorites, local dislikes and hidden images as one JSON file. On another computer, choose **Import from file** in the same place. Import adds to the lists already there and never removes anything, so importing a file twice is harmless. A file Quickview does not recognize changes nothing. The file holds Civitai image IDs and the export date, and it stays on your computer. It does not include viewing history, settings or the Parallax address.

## Viewing history

Open **Violentmonkey → Quickview · Viewing history** to find an image by ID, open its native page or export the full history as CSV. Each image has two separate timestamps. The display uses your browser’s local time and the CSV uses UTC. The viewer shows the last gallery sighting and the previous Quickview opening.

- A gallery sighting requires at least half of the thumbnail in view for 750 ms. The script ignores background tabs, preloads and grid scrolling behind Quickview. Visibility is an estimate of what you saw.
- Opening an image or stepping to it in Quickview records a viewer visit. Opening the native Civitai detail page separately does not.
- History starts with version 1.2.0. It keeps the latest time for each surface. Only image IDs and timestamps are stored in the history. They persist in Violentmonkey across both Civitai domains within that browser profile, including if you change accounts.

## Clearing reactions

Press **0** while hovering a tile or viewing an image to remove the local dislike and click each active, enabled native reaction on that one image. This changes your signed-in Civitai reactions immediately. Favorites, hidden status, collections and history are preserved. If an update is still pending, wait for it to settle. Check the native card if Civitai reports a failure.

## Local dislikes

Click **👎** at the end of a card’s own reaction row, or hover the image and press **5**. You can do the same in the viewer. The thumb is highlighted while the dislike is on. Cards without a reaction row have no button, but **5** still works. Press **5** again to undo. To review or remove old ratings, open the Violentmonkey popup and choose **Quickview · Local dislikes**.

The script stores the image ID in Violentmonkey. It sends no dislike request to Civitai. Dislikes leave your native reactions, favorites and feed order alone. Use **H** separately if you want to hide the image. Both domains share the list in one Firefox profile, including when you switch Civitai accounts. Quickview does not sync it between computers.

## How it works

- Quickview reads the image links mounted by Civitai. It follows the current filters and orders the masonry grid by screen position, top to bottom and left to right. The model showcase and the community gallery have separate navigation. Model carousels can expose just a few slides at a time.
- On model pages, a post with several images is one card. Left and right go through every image in it before moving to the next card, and each image counts in the position number. Filters, ratings, **H** and preloading work on each image. Quickview turns the card’s own carousel to read the images and to rate them, then puts the card back on its first image when you move on. When you close the viewer, the card stays on the image you were viewing. Long posts can pause briefly while Civitai loads their later images. Blurred images and songs are left out.
- The viewer starts with the card’s thumbnail, then shows an 800-pixel version, which Civitai’s own cards use and its CDN nearly always has ready. If your window can show more, it then loads 1200 or 1600 pixels. Civitai usually has to prepare those on the first request, and it enlarges images that were smaller to begin with. Quickview loads up to four images ahead and one behind, with a fourteen-entry in-memory cache. Originals can exceed 30 MB, so they load only when you zoom or choose them under **Image size**. Preloading respects the browser’s data saver signal. Blurred and unavailable media stay with Civitai.
- Videos play the original file, the same one Civitai’s image page uses, with the card’s poster shown while it loads and the card’s small preview as a fallback. The next video is buffered ahead, one at a time. Videos start muted. Unmute or change the volume once and later videos keep that setting. Zoom and Parallax tags work on still images only.
- Each native reaction key (1–4) targets the hovered card or the exact card in the viewer. Quickview looks up the named native reaction and expands the row when necessary. It never chooses by position or sends its own reaction request. You can move to the next image straight away and the reaction still goes to the one you pressed it on. If that card is unloaded or reused during expansion, Quickview cancels the action and says so.
- Button colors and messages reflect Civitai’s displayed state. Civitai can roll back a change if the server rejects it. Wait for a pending reaction to finish before toggling it again.
- C closes the viewer at the selected card and opens the native menu. If the menu text changes, select the collection action manually. No destination is chosen automatically.
- Local favorites, dislikes and hidden IDs are saved in this script’s Violentmonkey storage. They are shared by both domains in the same browser profile. They are independent of your Civitai account. No analytics, external runtime libraries or background uploads.
- On long feeds, Quickview scrolls the original page behind the viewer to bring more cards into view. It shows the next image first and scrolls a moment later. If the site stops loading, close the viewer and scroll normally. On heavily changing feeds, returning to the same scroll offset may show different items.
- Closing the viewer leaves the gallery at the last image you viewed and outlines its card for a moment. If that card was already in view when you opened the viewer, the page stays exactly where it was.

## Updates and development

The bottom of every Quickview settings tab shows the userscript version running in that browser tab. After updating in Violentmonkey, reload your open Civitai tabs to run the new version.

Violentmonkey checks the raw userscript on the main branch. To distribute an update, bump `@version` in the header, run the tests and commit the file to main. The next automatic or manual update check can then pick it up. Changes to a local installed copy may be overwritten.

Run the isolated Firefox tests from this directory with Python and Playwright installed.

```sh
python -m pip install playwright
python -m playwright install firefox
python test_quickview.py
python test_review.py
python test_details.py
python test_cache.py
python test_parallax.py
python test_versions.py
python test_settings.py
python test_positions.py
python test_viewer.py
python test_regressions.py
```

The tests use simulated pages, real IndexedDB, simulated Violentmonkey storage and Parallax requests, intercepted media and mock reaction controls. They do not access a real account. For a live smoke test, try both a filtered feed and a model gallery. Check that the highlighted reaction matches the native card after closing. If a shortcut fails, include your Firefox and Violentmonkey versions, page type, key and what happened. Keep account details, cookies, private URLs and full page dumps out of public issues.

