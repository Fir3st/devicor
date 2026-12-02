// Invoke as a Playwright browser-run-code snippet with a live TestMu Safari session.
async page => {
  const session = new URL(page.url());
  if (session.origin !== 'https://applive.lambdatest.com' || session.pathname !== '/live') throw Error('Open a TestMu browser session first');
  const keep = page.getByText('Keep Waiting', { exact: true });
  if (await keep.isVisible()) await keep.click();
  const selector = 'iframe[src*="/safari-v2."]';
  if (!await page.locator(selector).count()) await page.getByRole('button', { name: 'Safari Web Inspector' }).click({ timeout: 8000 });
  const frame = page.frameLocator(selector);
  const tab = frame.getByRole('tab', { name: 'Console', exact: true });
  await tab.waitFor({ timeout: 10000 });
  if (await tab.getAttribute('aria-selected') !== 'true') await tab.click();
  const prior = await frame.getByText(/^DEVICOR_CAPS:/).last().textContent({ timeout: 1000 }).catch(() => null);
  const result = output => ({ device: session.searchParams.get('device'), output: output && JSON.parse(output.slice('DEVICOR_CAPS:'.length)) });

  const observe = async (names, sources, html, digest, lab) => {
    const label = () => document.querySelector('#label')?.textContent;
    const panel = () => document.querySelector('section details');
    const area = () => {
      const box = document.createElement('span');
      box.style.position = 'absolute'; box.style.visibility = 'hidden';
      const original = document.querySelector('meta[name=viewport]')?.content;
      const meta = document.querySelector('meta[name=viewport]');
      document.body.append(box);
      const read = () => ['top', 'bottom', 'left', 'right'].map(side => {
        box.style.paddingTop = `env(safe-area-inset-${side}, 0px)`;
        return getComputedStyle(box).paddingTop;
      });
      try {
        const auto = read();
        if (meta && !original.includes('viewport-fit')) meta.content += ', viewport-fit=cover';
        return { auto, cover: read() };
      } finally { if (meta) meta.content = original; box.remove(); }
    };
    // Lab only: use a canvas track, never a camera or microphone. Compare the
    // first coded picture, not blob size (which includes muxer timing/metadata).
    const avcTrial = async () => {
      const canvas = document.createElement('canvas');
      if (!window.MediaRecorder || !canvas.captureStream) return null;
      canvas.width = 128; canvas.height = 96;
      const ctx = canvas.getContext('2d');
      const frame = ctx.createImageData(128, 96);
      for (let y = 0; y < 96; y++) for (let x = 0; x < 128; x++) {
        const i = (y * 128 + x) * 4;
        frame.data[i] = frame.data[i + 1] = frame.data[i + 2] = 16 + ((x ^ y) * 13) % 220;
        frame.data[i + 3] = 255;
      }
      ctx.putImageData(frame, 0, 0);
      const stream = canvas.captureStream(30);
      let pulse, end;
      try {
        const rec = new MediaRecorder(stream, { mimeType: 'video/mp4', videoBitsPerSecond: 350000 });
        const parts = [];
        const blob = await new Promise(resolve => {
          rec.ondataavailable = ({ data }) => { if (data.size) parts.push(data); };
          rec.onerror = () => resolve(null);
          rec.onstop = () => resolve(new Blob(parts));
          end = setTimeout(() => { if (rec.state !== 'inactive') rec.stop(); resolve(null); }, 1400);
          rec.start();
          const started = performance.now();
          pulse = setInterval(() => {
            if (rec.state === 'inactive') return;
            if (performance.now() - started >= 300) rec.stop();
            else ctx.putImageData(frame, 0, 0);
          }, 34);
        });
        if (!blob?.size || blob.size > 2000000) return { mime: rec.mimeType, bytes: blob?.size ?? 0 };
        const bytes = new Uint8Array(await blob.arrayBuffer());
        const view = new DataView(bytes.buffer);
        const kind = i => String.fromCharCode(...bytes.subarray(i + 4, i + 8));
        // Safari's fragmented MP4 stores AVC samples in top-level mdat boxes.
        // A plausible avcC must contain a configuration record for 4-byte NAL lengths.
        let config;
        for (let i = 0; i + 15 < bytes.length; i++) {
          if (bytes[i + 4] === 97 && kind(i) === 'avcC' && view.getUint32(i) >= 15 &&
              i + view.getUint32(i) <= bytes.length && bytes[i + 8] === 1 && (bytes[i + 12] & 3) === 3) {
            config = [...bytes.slice(i + 9, i + 12)]; break;
          }
        }
        let idr;
        for (let i = 0; config && i + 8 <= bytes.length;) {
          const size = view.getUint32(i);
          if (size < 8 || i + size > bytes.length) break;
          if (kind(i) === 'mdat') for (let j = i + 8; j + 4 < i + size;) {
            const length = view.getUint32(j);
            if (!length || j + 4 + length > i + size) break;
            if ((bytes[j + 4] & 31) === 5 && idr == null) idr = length;
            j += 4 + length;
          }
          i += size;
        }
        return { mime: rec.mimeType, config, idr };
      } catch (error) { return { error: error.name }; }
      finally { clearInterval(pulse); clearTimeout(end); for (const track of stream.getTracks()) track.stop(); }
    };
    if (location.origin !== 'https://fir3st.github.io' || location.pathname !== '/devicor/' || !panel()) {
      console.log('DEVICOR_PAGE_NOT_READY'); return;
    }
    panel().open = true;
    // On repeated calls this page may already contain an Inspector-loaded demo.
    const before = { label: label(), signals: panel().innerText };
    const urls = new Map(), make = source => URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
    try {
      let local;
      if (html) {
        for (const [i, name] of names.entries()) urls.set(name, make(sources[i].replace(/'\.\/([\w-]+\.js)'/g,
          (m, dep) => urls.has(dep) ? JSON.stringify(urls.get(dep)) : m)));
        document.querySelector('main').innerHTML = html.split('<main>')[1].split('</main>')[0];
        const script = html.split('<script type="module">')[1].split('</script>')[0];
        urls.set('demo', make(script.replace("import('./devicor.js')", 'import(' + JSON.stringify(urls.get('devicor.js')) + ')')
          .replace('detector = createDetector();', "detector=createDetector({catalogURL:new URL('./catalog/',location.href).href,storage:null});")
          .replace('    run();', '    await run();').replace('if (!window.devicorShowClassic) start().catch(error', 'export default start().catch(error')));
        await (await import(urls.get('demo'))).default;
        panel().open = true;
        local = { digest, label: label(), signals: panel().innerText };
      }
      const video = document.createElement('video');
      const type = (c, container) => `video/${container}; codecs="${c}"`;
      const codecs = [['avc1.42001e','mp4',640,480], ['hvc1.2.4.L153.B0','mp4',3840,2160], ['dvh1.05.06','mp4',3840,2160],
        ['ap4x','mp4',1920,1080], ['ap4x','quicktime',1920,1080], ['vp09.00.41.08','webm',1920,1080],
        ['vp09.02.51.10','webm',3840,2160]];
      const media = await Promise.all(codecs.map(async ([codec, container, width, height]) => {
        const contentType = type(codec, container);
        const cap = await Promise.race([navigator.mediaCapabilities?.decodingInfo({ type: 'file',
          video: { contentType, width, height, bitrate: 3000000, framerate: 30 } }).catch(() => null),
          new Promise(resolve => setTimeout(resolve, null, 1500))]);
        return [codec, container, video.canPlayType(contentType), cap?.supported ?? null, cap?.powerEfficient ?? null];
      }));
      const gl = document.createElement('canvas').getContext('webgl2');
      const debug = gl?.getExtension('WEBGL_debug_renderer_info');
      const graphics = { astc: gl?.getExtension('WEBGL_compressed_texture_astc')?.getSupportedProfiles(),
        renderer: debug && gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) };
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
      let work;
      if (lab) {
        urls.set('lab', make(lab));
        const { graphicsWork, encoderWork } = await import(urls.get('lab'));
        const render = await graphicsWork();
        work = { formats: render.formats ?? render, coded: await encoderWork() };
      }
      const avc = new URLSearchParams(location.search).get('cap') === 'avc-challenge' ? [await avcTrial(), await avcTrial()] : undefined;
      console.log('DEVICOR_CAPS:' + JSON.stringify({ before, local, ua: navigator.userAgent, media, graphics,
        display: [screen.width, screen.height, devicePixelRatio], viewport: [innerWidth, innerHeight],
        safeArea: area(), hdr: matchMedia('(dynamic-range: high)').matches, avc, work }));
    } catch (e) { console.log('DEVICOR_CAPS:' + JSON.stringify({ before, ua: navigator.userAgent, error: String(e) })); }
    finally { for (const u of urls.values()) URL.revokeObjectURL(u); }
  };
  const files = ['signals.js', 'catalog-store.js', 'desktop.js', 'iphone-estimate.js', 'devicor.js', 'index.html'];
  const sources = await Promise.all(files.map(async name => {
    const response = await page.request.get('http://127.0.0.1:48832/' + name, { timeout: 5000 });
    if (!response.ok()) throw Error(name + ' not served by preview.py');
    return response.text();
  }));
  const sha256 = await page.evaluate(async contents => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',
    new TextEncoder().encode(JSON.stringify(contents)))), b => b.toString(16).padStart(2, '0')).join(''), sources);
  const trial = new URL(session.searchParams.get('url') ?? 'https://example.invalid').searchParams.get('trial');
  const retained = prior ? result(prior) : null;
  if (retained?.output.local?.digest === sha256 && (trial !== '375-graphics' || retained.output.work)) return retained;
  let lab;
  if (trial === '375-graphics') {
    const response = await page.request.get('http://127.0.0.1:48834/iphone-lab.html', { timeout: 5000 });
    if (!response.ok()) throw Error('Start the research lab on loopback port 48834');
    const markup = await response.text();
    const first = markup.indexOf('  function bounded('), last = markup.indexOf('  async function codecInfo(');
    if (first < 0 || last <= first) throw Error('Missing lab operations');
    lab = markup.slice(first, last) + '\nexport { graphicsWork, encoderWork };';
  }
  const match = new RegExp('^DEVICOR_CAPS:.*' + sha256 + (lab ? '.*"work":' : ''));
  const html = sources.pop(); files.pop();
  const command = '(' + observe.toString() + ')(' + [files, sources, html, sha256, lab ?? null].map(JSON.stringify).join(',') + ')';
  const prompt = frame.getByRole('textbox', { name: 'Console prompt' });
  await prompt.focus();
  await page.keyboard.press('Meta+a');
  await page.keyboard.insertText('eval(' + JSON.stringify(command) + ')');
  await page.keyboard.press('Enter');
  return result(await frame.getByText(match).last().textContent({ timeout: 16000 }).catch(() => null));
}
