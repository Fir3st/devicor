# Devicor

Devicor translates a device identifier into a model name, such as `SM-S918B` → **Samsung Galaxy S23 Ultra**. When the browser withholds the model, it returns one supported label instead of guessing from screen dimensions.

**[Try it on your device](https://fir3st.github.io/devicor/)**

## Browser usage

Copy `devicor.js`, `signals.js`, `catalog-store.js`, and the `catalog/` directory to the same directory on your HTTPS site. No build step, API key, or runtime dependencies are required.

```html
<script type="module">
  import { detectDevice } from './devicor.js';

  const device = await detectDevice();
  console.log(device.label, device.deviceType, device.match);
</script>
```

| Reported information | `label` | `match` |
| --- | --- | --- |
| Native Apple identifier `iPhone15,2` or model number `A2890` | `iPhone 14 Pro` | `reported` |
| Standard iPhone Safari user agent | `iPhone` | `family` |
| Android model `SM-S918B` | `Samsung Galaxy S23 Ultra` | `reported` |
| Android model `M10` and brand `AOC` | `AOC M10c` | `reported` |
| Android model `M10` alone | `M10` | `code` |

Use `label` for display. For **model-level analytics**, count only `match === 'reported'`: it means the reported identifier maps to one catalog entry, not that the physical device was authenticated. Other match levels are `code`, `family`, `type`, and `unknown`. A standard Safari visit cannot reliably distinguish an iPhone 14 Pro from an iPhone 15. A native app can pass its actual hardware identifier with `detectDevice({ appleIdentifier })` or include `Devicor/<identifier>` in its WebView user agent.

## Other inputs

```js
import { createDetector } from './devicor.js';

const detector = createDetector({ catalogURL: '/assets/devicor/catalog/' });
const device = await detector.identify({
  platform: 'Android', modelHint: 'M10',
  brandHint: 'Pritom', androidDevice: 'M10_A06_EEA',
});
console.log(device.label); // Pritom M10_A06_EEA
```

`identify()` only uses the signals you supply. `androidDevice` is Android's `Build.DEVICE`, not the build number. The detector also accepts `appleIdentifier`, `userAgent`, `formFactors`, `mobile`, and `maxTouchPoints`.

On a server, configure an absolute catalog URL and call `await detector.fromHeaders(request.headers)` with a Fetch API `Headers` object. Send `Accept-CH: Sec-CH-UA-Model, Sec-CH-UA-Form-Factors` on HTTPS responses to request optional hints on subsequent requests. Clients can omit them.

Results include `label`, `deviceType`, `family`, `brand`, `model`, `modelCode`, `match`, `source`, `catalogStatus`, and `catalogRevision`. When migrating from v1, read `label` instead of `candidates`, and deploy the new modules and catalog together.

## Catalog updates

Every **Monday at 04:17 UTC**, [Update device catalog](https://github.com/Fir3st/devicor/actions/workflows/catalog.yml) reads [Google Play's device list](https://support.google.com/googleplay/answer/1727131) and [AppleDB](https://github.com/littlebyteorg/appledb/blob/main/API.md), validates the generated files, and runs the detector tests. If the data changed, it opens or updates one pull request. **Review and merge the PR** to publish the new catalog and demo. No changes means no new PR. Use **Run workflow** for an on-demand refresh.

For a fork, set **Settings → Pages → Source** to **GitHub Actions**, and enable **Allow GitHub Actions to create and approve pull requests** under **Settings → Actions → General**. The workflow only creates or updates a PR; it does not approve it. The deployment workflow targets `main`. If you host your own copy, deploy the updated `catalog/` directory to your site after merging.

Each detection fetches at most one catalog file. By default the detector rechecks it after 24 hours of use and falls back to the last valid copy if a refresh fails. `refreshAfterMs` sets the interval; `storage: null` keeps the cache in memory only. The library sends no analytics events and does not assign visitor IDs.

## Local development

```sh
node --test                      # Node 22.13+
python3 -m http.server 8000       # open http://localhost:8000/
python3 tools/update_catalog.py   # regenerate the catalog (Python 3.8+)
```
