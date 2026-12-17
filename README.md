# BruinWalkChromeExtension

"UCLA BruinWalk Ratings - Easy Access" adds BruinWalk.com professor ratings to class pages in UCLA's web portal. This fork (version 0.1.0) works in Firefox, Zen and other Firefox-based browsers.

Original Chrome Store page (the store now carries a different, closed-source 1.x extension): https://chrome.google.com/webstore/detail/ucla-bruinwalk-ratings-ea/iohhcbccamefhmjnppendeffiapogjfg

## What it does

- **Public Schedule of Classes (sa.ucla.edu):** puts a colored rating button next to every instructor. Green means above 3.5, red means below 2, and grey N/A means the instructor isn't on BruinWalk.
- **Hovering the button** opens a popup with:
  - the professor's Overall rating
  - their rating for this course
  - Easiness, Workload, Clarity and Helpfulness
  - the most recent grade distribution BruinWalk has for this professor in this course
- **Clicking the button** opens the professor's BruinWalk page for that course.
- **MyUCLA (be.my.ucla.edu):** the class planner, study list and class search get the same buttons.

How professors are matched: UCLA lists instructors as "Last, F.". The extension first looks for that name in the professors BruinWalk lists for the course (`/classes/<course>/`). If the name isn't there, it searches BruinWalk by name and marks the result as a "possible match" in the popup.

Lookups go through the background script, which only fetches `https://www.bruinwalk.com/` and caches pages for 30 minutes. It makes at most 6 requests at a time, and only for rows that are on or near the screen.

## Known limitations

- **MyUCLA is untested on the live site.** It needs a UCLA login, so the be.my.ucla.edu selectors follow the 2024 page structure and were only tested against a local copy of that markup.
- **BruinWalk's own professor page sometimes fails.** For some professors, `/professors/<name>/all/` returns a server error. The popup then shows the overall rating from BruinWalk's search and the breakdown for this course.
- **Grade charts show the most recent quarter only.**
- **Chrome:** current Chrome no longer runs Manifest V2 extensions, so this build is for Firefox and Firefox-based browsers.

## Firefox / Zen

Works in Firefox and Firefox-based browsers like Zen, version 140 or newer. The extension ID is `bruinwalk-ratings@sh8ders`.

### Quick test (removed when the browser restarts)

1. Open `about:debugging#/runtime/this-firefox`, or go to `about:debugging` → **This Firefox**.
2. Click **Load Temporary Add-on…** and choose `manifest.json` in this folder.

### Permanent install

Firefox and Zen only install signed add-ons permanently. Signing an unlisted add-on is free, and the add-on doesn't appear on the public store:

1. Build the zip:
   ```bash
   npm install
   npm run build
   ```
   This writes `web-ext-artifacts/ucla_bruinwalk_ratings_-_easy_access-<version>.zip`.
2. Upload that zip at https://addons.mozilla.org/developers/addon/submit/distribution and choose **On your own** (unlisted).
3. When signing finishes, download the signed `.xpi` and drag it into a Zen window (or open it with File → Open File).

### Optional: sign from the command line

Create API credentials at https://addons.mozilla.org/developers/addon/api/key/, then:

```bash
WEB_EXT_API_KEY=... WEB_EXT_API_SECRET=... npx web-ext sign --channel=unlisted
```

Pass the keys as environment variables only. Never commit them to the repo.

### Development

```bash
npm install
npm run lint     # web-ext lint
npm run build    # writes the zip into web-ext-artifacts/
```
