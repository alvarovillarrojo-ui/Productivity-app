# MyLife Focus (Chrome / Edge extension)

Blocks or delays the sites you choose in MyLife → Options → "Blocking during
Focus" while a focus round runs. In breaks, paused or with no timer, nothing
is blocked. Nothing is sent anywhere: the lists and the timer stay in this browser.

## Install (once)
1. Open `chrome://extensions` (Edge: `edge://extensions`).
2. Turn on "Developer mode".
3. "Load unpacked" → choose this `extension` folder.
4. Reload the MyLife tab. Options → "Blocking during Focus" says "Extension connected".

After updating the project, click the reload arrow of "MyLife Focus" in that page.

## Files
- `content.js`: runs only in the MyLife pages; passes the focus round and the lists.
- `background.js` + `rules.js`: redirect rules (declarativeNetRequest).
- `blocked.html` / `wait.html`: the pages shown instead of a stopped site.
