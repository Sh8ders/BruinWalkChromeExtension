# BruinWalkChromeExtension

This is Google Chrome extension called "UCLA BruinWalk Ratings - Easy Access"
It adds BruinWalk.com professor ratings to class registration pages in the student UCLA web portal.

Chrome Store page: https://chrome.google.com/webstore/detail/ucla-bruinwalk-ratings-ea/iohhcbccamefhmjnppendeffiapogjfg

Current Version in this Branch: 0.0.8 in progress

Work that needs to be done:
- Improve search result matching (use coursename to make it more accurate)
- Check dictionary for class abbreviations


## Firefox / Zen

This fork (version 0.0.9) adds Firefox support. It also runs in Zen and other Firefox-based browsers, version 140 or newer. The extension ID is `bruinwalk-ratings@sh8ders`.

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
