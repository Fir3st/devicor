const machine = /^(?:iPhone|iPad|iPod|Mac(?:Book(?:Pro|Air)?|mini|Pro|Studio)?|iMac(?:Pro)?|AppleTV|Watch|RealityDevice)\d+,\d+$/i;
const genericIPhoneName = /^iPhone$/i;

export function safariVersion(ua) {
  // iOS/iPadOS 15.7 shipped this specific punctuation typo. Keep the
  // original UA for diagnostics and don't normalize arbitrary commas.
  const normalized = ua.replace(' Version/15.6,2 ', ' Version/15.6.2 ');
  // A Safari compatibility token alone does not make another browser Safari.
  const version = /AppleWebKit\/[\d.]+\+? \(KHTML, like Gecko\) Version\/(\d{1,2})(?:\.(\d{1,2})(?:\.\d+)*)?(?: Mobile\/\w+)? Safari\/[\d.]+\s*$/i.exec(normalized);
  return version ? { major: +version[1], minor: version[2] === undefined ? null : +version[2] } : null;
}
const appleNumber = /^A\d{4}$/i;

export function field(value, maxLength = 160) {
  if (typeof value !== 'string' || value.length > maxLength || /[\x00-\x1f\x7f]/.test(value)) return null;
  return value.trim().replace(/\s+/g, ' ') || null;
}

export async function boundedProbe(run, timeoutResult = null) {
  let timeout;
  try {
    return await Promise.race([run(), new Promise(resolve => { timeout = setTimeout(resolve, 180, timeoutResult); })]);
  } catch { return null; }
  finally { clearTimeout(timeout); }
}

export function webGLRenderer() {
  let gl;
  try {
    const canvas = globalThis.document?.createElement('canvas');
    if (!canvas) return null;
    canvas.width = canvas.height = 1;
    gl = canvas.getContext('webgl', { antialias: false, failIfMajorPerformanceCaveat: true });
    if (!gl) return null;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return gl.getParameter(ext?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER);
  } catch { return null; }
  finally {
    try { gl?.getExtension('WEBGL_lose_context')?.loseContext(); } catch { /* Context already lost. */ }
  }
}

export function isApproximateRenderer(renderer) {
  // Firefox buckets renderers (including Apple silicon under "Apple M1") and marks the result.
  return typeof renderer === 'string' && /,\s*or\s+similar\s*$/i.test(renderer);
}

export function appleChip(renderer) {
  if (isApproximateRenderer(renderer)) return null;
  return /\bApple ([AM]\d{1,2}[XZ]?(?: (?:Pro|Max|Ultra))?)\b/i.exec(renderer)?.[1] ?? null;
}

export const isComputerFamily = family => ['Mac', 'Windows', 'ChromeOS', 'Linux'].includes(family);

// Lenovo Support machine types (see README). Opaque codes outside this table stay unresolved.
const lenovoMachineTypes = new Map([['80VR', 'Legion Y720-15IKB'], ['80SM', 'IdeaPad 310-15ISK'], ['80E5', 'G50-80']]);
const lenovoNotebookNames = new Set(lenovoMachineTypes.values());

export function reportedPCChassis(model) {
  if (/\bDetachable\b/i.test(model) || /^(?:(?:Microsoft )?Surface (?:Pro|Go)\b|(?:Lenovo )?ThinkPad (?:Helix|X1 Tablet)\b|Chromebook (?:Tablet|Duet)\b)/i.test(model)) return 'tablet';
  if (/^(?:Chromebox|Chromebase|(?:Lenovo )?Think(?:Centre|Station)|(?:Dell )?OptiPlex|(?:HP )?(?:EliteDesk|ProDesk))\b/i.test(model)) return 'desktop';
  if (lenovoNotebookNames.has(model) || /^(?:Chromebook|(?:Microsoft )?Surface Laptop|(?:Lenovo )?(?:ThinkPad|IdeaPad)|(?:Dell )?(?:Latitude|XPS \d{2})|(?:HP )?(?:EliteBook|ProBook))\b/i.test(model)) return 'laptop';
  return null;
}

function androidModel(value) {
  const code = field(value);
  if (!code || /^(?:k|mobile|tablet|android(?: [\d.]+)?|wv|u|unknown|generic|linux|arm64|[a-z]{2}[-_][a-z]{2})$/i.test(code)) return null;
  return code.replace(/^SAMSUNG (?=SM-[A-Z0-9])/i, '');
}

function legacyAndroid(ua) {
  const system = /\([^()]*\bAndroid\b([^()]*)\)/i.exec(ua)?.[1];
  if (!system) return null;
  const fields = system.split(';').slice(1).map(s => s.trim());
  const build = fields.find(s => /\sBuild\//i.test(s));
  if (build) return androidModel(build.replace(/\sBuild\/.*/i, ''));
  return fields.reverse().map(androidModel).find(Boolean) ?? null;
}

const picoModels = new Map([
  ['pico 4', 'PICO 4'], ['pico 4 ultra', 'PICO 4 Ultra'], ['pico 4 ultra enterprise', 'PICO 4 Ultra Enterprise'],
  ['pico 4e', 'PICO 4E'], ['pico neo3', 'PICO Neo3'], ['pico neo 3', 'PICO Neo3'],
  ['pico neo3 link', 'PICO Neo3 Link'], ['pico neo 3 link', 'PICO Neo3 Link'],
]);
const questModels = new Map([['quest 2', 'Quest 2'], ['quest 3s', 'Quest 3S'], ['quest pro', 'Quest Pro']]);

function headsetIdentity(ua) {
  if (!/\b(?:Quest|Pico|PicoBrowser|OculusBrowser)\b/i.test(ua)) return null;
  const system = /^Mozilla\/\d+(?:\.\d+)*\s+\(([^()]*)\)/i.exec(ua);
  if (!system || !/(?:^|;)\s*(?:Linux|Android)\b/i.test(system[1])) return null;
  const fields = system[1].toLowerCase().split(';').map(s => s.trim());
  const browser = ua.slice(system[0].length);
  // Pico may append both "like Quest" and an OculusBrowser compatibility product.
  const pico = fields.map(s => picoModels.get(s.replace(/\s+os\d+(?:\.\d+)*(?:\s+like quest)?$/, ''))).find(Boolean);
  const source = 'xr-user-agent';
  if (pico || /(?:^|\s)PicoBrowser\/\d/i.test(browser)) return { family: 'PICO', brand: 'PICO', modelName: pico, source };
  if (fields.includes('quest 3')) return { family: 'Meta Quest', brand: 'Meta', code: 'Quest 3', label: 'Meta Quest 3 series', source };
  const quest = fields.map(s => questModels.get(s)).find(Boolean);
  if (quest || /(?:^|\s)OculusBrowser\/\d/i.test(browser)) return { family: 'Meta Quest', brand: 'Meta', modelName: quest, source };
  return null;
}

function hbbtvIdentity(ua) {
  // ETSI TS 102 796 §7.3.2.4: keep empty fields so software version is never mistaken for a model.
  const product = /(?:^|\s)HbbTV\/\d+(?:\.\d+){1,2}(?=\s|\(|$)/i.exec(ua);
  if (!product) return null;
  const comment = /^\s*\(([^()]{0,1024})\)/.exec(ua.slice(product.index + product[0].length));
  const [, vendor, model] = comment?.[1].split(';', 4) ?? [];
  const usable = value => {
    const text = field(value);
    return text && !/[<>]/.test(text) && !/^(?:0+|\d+(?:\.\d+)+|-+|n\/?a|none|null|unknown|undefined|generic|default|vendor|model|(?:smart\s*)?tv|hbbtv|stb|set[- ]?top box)$/i.test(text)
      ? text : null;
  };
  const make = usable(vendor);
  const brand = /^LGE$/i.test(make) ? 'LG' : make;
  return { family: 'Smart TV', brand, modelName: brand ? usable(model) : null, source: 'hbbtv-user-agent' };
}

export function appleFamily(name) {
  for (const [prefix, family] of [[/^iphone/i, 'iPhone'], [/^ipad/i, 'iPad'], [/^ipod/i, 'iPod'],
    [/^(?:i?Mac)/i, 'Mac'], [/^(?:Apple ?TV)/i, 'Apple TV'], [/^(?:Apple )?Watch/i, 'Apple Watch'],
    [/^(?:RealityDevice|Apple Vision)/i, 'Apple Vision']]) if (prefix.test(name)) return family;
  return 'Apple';
}

function deviceName(ua) {
  const value = field(/\bDevice\/([A-Za-z0-9_,]+)/i.exec(ua)?.[1]);
  return value && /^(?:iPhone|iPad|iPod)/i.test(value) ? value.replace(/_/g, ' ') : null;
}

function hardwareFromApp(ua) {
  const value = field(/\bhw\/([A-Za-z]+\d+_\d+)/i.exec(ua)?.[1]);
  return value ? value.replace('_', ',') : null;
}

function nativeAppleId() {
  const doc = globalThis.document;
  const candidates = [
    globalThis.__DEVICOR_APPLE_IDENTIFIER__,
    globalThis.DevicorNative?.appleIdentifier,
    globalThis.__DEVICOR_DEVICE__?.appleIdentifier,
    doc?.documentElement?.dataset?.devicorAppleIdentifier,
    doc?.querySelector?.('meta[name="devicor:apple-identifier"]')?.content,
  ];
  for (const value of candidates) {
    const id = field(value);
    if (id && (machine.test(id) || appleNumber.test(id))) return id;
  }
  return null;
}

export function bridgePending() {
  return globalThis.document?.documentElement?.dataset?.devicorBridge === 'pending';
}

export async function waitForNativeAppleId(timeoutMs = 300) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const id = nativeAppleId();
    if (id) return id;
    await new Promise(resolve => setTimeout(resolve, 20));
  }
  return nativeAppleId();
}

export function identity(s) {
  const ua = String(s.userAgent ?? '').slice(0, 8192);
  const appUa = /\b(?:Instagram|Barcelona|FBAN|FBAV|FBDV|FB_IAB|MessengerForiOS|Threads)\b/i.test(ua);
  const source = appUa ? 'app-user-agent' : 'user-agent';
  const native = field(s.appleIdentifier);
  if (native && (machine.test(native) || appleNumber.test(native))) {
    return { family: appleFamily(native), apple: true, code: native,
      source: s.appleIdentifierSource ?? 'native' };
  }
  const reportedName = field(s.modelName);
  // The catalog also calls iPhone1,1 "iPhone"; a bare name does not report that model.
  const suppliedIPhoneFamily = genericIPhoneName.test(reportedName);
  const suppliedName = suppliedIPhoneFamily ? null : reportedName;
  if (suppliedName && /^(?:iPhone|iPad|iPod|Mac(?:Book|mini|Studio|Pro|\b)|iMac)/i.test(suppliedName)) {
    if (machine.test(suppliedName)) {
      return { family: appleFamily(suppliedName), apple: true, code: suppliedName,
        source: s.modelNameSource ?? 'reported' };
    }
    return { family: appleFamily(suppliedName), apple: true, modelName: suppliedName,
      source: s.modelNameSource ?? 'reported' };
  }
  // Model-bearing platform reports outrank the Android/Linux compatibility tokens in the same UA.
  const special = headsetIdentity(ua) ?? hbbtvIdentity(ua);
  if (special) return special;
  const fbModel = field(/(?:\[|;)\s*FBDV\/([^;\]]+)/i.exec(ua)?.[1]);
  if (/\bAndroid\b/i.test(ua) || s.platform === 'Android') {
    const hint = androidModel(s.modelHint), app = androidModel(fbModel);
    const brand = field(s.brandHint) ?? field(/(?:\[|;)\s*FBBR\/([^;\]]+)/i.exec(ua)?.[1]);
    return { family: 'Android', code: hint ?? app ?? legacyAndroid(ua), brand,
      source: hint ? 'client-hints' : app ? 'app-user-agent' : 'user-agent' };
  }
  const appCode = hardwareFromApp(ua);
  if (appCode && machine.test(appCode)) {
    return { family: appleFamily(appCode), apple: true, code: appCode, source: 'app-user-agent' };
  }
  const appName = deviceName(ua);
  const appIPhoneFamily = genericIPhoneName.test(appName);
  if (appName && !appIPhoneFamily) {
    if (machine.test(appName)) return { family: appleFamily(appName), apple: true, code: appName, source: 'app-user-agent' };
    return { family: appleFamily(appName), apple: true, modelName: appName, source: 'app-user-agent' };
  }
  // A machine ID in a model field or UA system comment; never scan arbitrary page text.
  const uaCode = /(?:\(|;\s*|\bDevicor\/)([A-Za-z]+\d+,\d+)(?=[\s;)\]]|$)/i.exec(ua)?.[1];
  const bareCode = /\b(?:iPhone|iPad|iPod)\d+,\d+\b/i.exec(ua)?.[0];
  const id = fbModel && (machine.test(fbModel) || (appleNumber.test(fbModel) && /\b(?:iPhone|iPad)\b/i.test(ua)))
    ? fbModel : uaCode && machine.test(uaCode) ? uaCode : bareCode && machine.test(bareCode) ? bareCode : null;
  if (id) return { family: appleFamily(id), apple: true, code: id, source };
  // Touch does not turn a Mac into an iPad when a desktop browser identifies macOS.
  const macOS = s.platform === 'macOS' || /\) Gecko\/20100101 Firefox\//i.test(ua);
  const families = [[/\biPod\b/i,'iPod'], [/\biPad\b/i,'iPad'], [/\biPhone\b/i,'iPhone'],
    [/\bPlayStation\b/i,'PlayStation'], [/\bXbox\b/i,'Xbox'], [/\bNintendo Switch\b/i,'Nintendo Switch'],
    [/\b(?:GoogleTV|Android TV|SMART-TV|SmartTV|HbbTV)\b/i,'Smart TV'],
    [/\bMacintosh\b/, !macOS && s.maxTouchPoints > 1 ? 'Apple' : 'Mac'], [/\bWindows NT\b/,'Windows'],
    [/\bCrOS\b/,'ChromeOS'], [/\bLinux\b/,'Linux']];
  const uaFamily = families.find(([re]) => re.test(ua))?.[1];
  const platforms = { macOS: 'Mac', iOS: 'Apple', Windows: 'Windows', 'Chrome OS': 'ChromeOS', Linux: 'Linux' };
  const hintFamily = Object.prototype.hasOwnProperty.call(platforms, s.platform) ? platforms[s.platform] : null;
  // Linux in a desktop-mode UA can conceal ChromeOS. Other explicit device tokens win.
  const detectedFamily = (uaFamily === 'Linux' && hintFamily === 'ChromeOS' ? hintFamily : uaFamily) ?? hintFamily;
  const iphoneFamilySource = suppliedIPhoneFamily ? s.modelNameSource ?? 'reported' : appIPhoneFamily ? 'app-user-agent' : null;
  const useIPhoneFamily = iphoneFamilySource && (!detectedFamily || detectedFamily === 'iPhone' || detectedFamily === 'Apple' ||
    (detectedFamily === 'Mac' && !macOS));
  const family = useIPhoneFamily ? 'iPhone' : detectedFamily;
  const code = androidModel(s.modelHint);
  if (code && (machine.test(code) || (appleNumber.test(code) && ['Mac', 'Apple', 'iPad', 'iPhone'].includes(family)))) {
    return { family: machine.test(code) ? appleFamily(code) : family, code, apple: true, source: 'client-hints' };
  }
  if (suppliedName && isComputerFamily(family)) {
    return { family, modelName: suppliedName, brand: field(s.brandHint), source: s.modelNameSource ?? 'reported' };
  }
  // Facebook's Windows app may report a system name or code in FBMD. FBID/desktop is not a chassis claim.
  const fbWindows = family === 'Windows' && /\[FBAN\/FBW(;[^\[\]]*)\]/i.exec(ua)?.[1];
  if (fbWindows) {
    const model = field(/;\s*FBMD\/([^;]+)/i.exec(fbWindows)?.[1]);
    if (model && !/^(?:Windows(?:Device| PC)?|System Product Name|Default string|To be filled by O\.E\.M\.|Unknown|Generic|Desktop|PC)$/i.test(model)) {
      const brand = field(s.brandHint) ?? field(/;\s*FBBR\/([^;]+)/i.exec(fbWindows)?.[1]);
      const mapped = (!brand || /^lenovo$/i.test(brand)) && lenovoMachineTypes.get(model.toUpperCase());
      if (mapped) return { family, code: model, modelName: mapped, brand: 'Lenovo', source: 'app-user-agent' };
      const reported = reportedPCChassis(model) ? { modelName: model, brand } : { code: model };
      return { family, ...reported, source: 'app-user-agent' };
    }
  }
  return { family, code, source: code ? 'client-hints' : useIPhoneFamily ? iphoneFamilySource
    : uaFamily ? 'user-agent' : family ? 'client-hints' : null };
}

const appleTypes = new Map(Object.entries({ iPhone: 'phone', iPad: 'tablet', iPod: 'mobile', Mac: 'computer',
  'Apple TV': 'tv', 'Apple Watch': 'watch', 'Apple Vision': 'xr' }));
const factors = new Map(Object.entries({ Automotive: 'automotive', Watch: 'watch', XR: 'xr', EInk: 'eink',
  Tablet: 'tablet', Mobile: 'mobile', Desktop: 'computer' }));

export function deviceType(family, s) {
  if (appleTypes.has(family)) return appleTypes.get(family);
  if (family === 'Meta Quest' || family === 'PICO') return 'xr';
  if (family === 'Smart TV') return 'tv';
  if (Array.isArray(s.formFactors)) {
    for (const [hint, type] of factors) if (s.formFactors.includes(hint)) return type;
  }
  if (['PlayStation', 'Xbox', 'Nintendo Switch'].includes(family)) return 'console';
  if (/\b(?:Android TV|GoogleTV|SMART-TV|HbbTV)\b/i.test(s.userAgent)) return 'tv';
  if (/\bTablet\b/i.test(s.userAgent)) return 'tablet';
  if (s.mobile === true || (family === 'Android' && /\bMobile\b/i.test(s.userAgent))) return 'mobile';
  // Standard Chromium/Firefox Android tablet UAs omit Mobile. Don't apply this to a desktop-mode Linux UA.
  if (family === 'Android' && /\bAndroid\b/i.test(s.userAgent) &&
      /\b(?:Chrome|Firefox|SamsungBrowser|Silk)\//i.test(s.userAgent)) return 'tablet';
  if (isComputerFamily(family)) return 'computer';
  return 'unknown';
}

export async function browserSignals() {
  const nav = globalThis.navigator, hints = nav?.userAgentData;
  const keys = ['model', 'formFactors'];
  if (['macOS', 'Windows', 'Chrome OS', 'Linux'].includes(hints?.platform) ||
      (hints && !hints.platform && /\b(?:Windows NT|Macintosh|CrOS|X11)\b/.test(nav?.userAgent))) {
    keys.push('platformVersion', 'architecture', 'bitness');
  }
  const high = hints && await boundedProbe(() => hints.getHighEntropyValues?.(keys));
  const appleIdentifier = nativeAppleId();
  const screen = globalThis.screen;
  const portrait = screen?.orientation?.type?.startsWith('portrait') ??
    (globalThis.orientation === 0 || Math.abs(globalThis.orientation) === 180);
  const doc = globalThis.document;
  const viewport = globalThis.top === globalThis && portrait ? doc?.querySelectorAll?.('meta[name="viewport"]') : null;
  const directives = viewport?.length === 1 ? viewport[0].content.toLowerCase().split(',').map(part => part.replace(/\s/g, '')) : [];
  // Compare only a top-level device-width layout in portrait: browser chrome
  // affects height, landscape can have side insets, and pinch zoom affects visualViewport.
  const deviceWidth = directives.filter(part => part.startsWith('width=')).join() === 'width=device-width';
  const unitScale = directives.filter(part => part.startsWith('initial-scale=')).join() === 'initial-scale=1';
  const layoutViewport = deviceWidth && unitScale ? [globalThis.innerWidth, globalThis.innerHeight] : undefined;
  const visual = globalThis.visualViewport;
  const layoutAtUnitScale = !!layoutViewport && Math.abs(visual?.scale - 1) <= 0.001 &&
    Math.abs(visual.width - layoutViewport[0]) <= 1 && doc?.documentElement?.clientWidth === layoutViewport[0];
  return { userAgent: nav?.userAgent, platform: hints?.platform ?? high?.platform, modelHint: high?.model,
    mobile: hints?.mobile, formFactors: high?.formFactors, maxTouchPoints: nav?.maxTouchPoints,
    platformVersion: high?.platformVersion, architecture: high?.architecture, bitness: high?.bitness,
    logicalProcessors: nav?.hardwareConcurrency, memoryGiB: nav?.deviceMemory,
    multipleDisplays: screen?.isExtended,
    appleIdentifier, appleIdentifierSource: appleIdentifier ? 'native-bridge' : undefined,
    width: screen?.width, height: screen?.height, dpr: globalThis.devicePixelRatio, layoutViewport, layoutAtUnitScale };
}

// UA Client Hints use HTTP Structured Field strings, not raw UA tokens.
const unquote = s => /^"((?:[^"\\]|\\["\\])*)"$/.exec(s ?? '')?.[1].replace(/\\(["\\])/g, '$1');
export function headerSignals(headers) {
  const get = name => headers.get(name);
  const list = get('sec-ch-ua-form-factors');
  const appleIdentifier = field(get('x-devicor-apple-identifier'));
  const modelName = field(get('x-devicor-model'));
  return { userAgent: get('user-agent'), platform: unquote(get('sec-ch-ua-platform')),
    modelHint: unquote(get('sec-ch-ua-model')), mobile: get('sec-ch-ua-mobile') === '?1',
    platformVersion: unquote(get('sec-ch-ua-platform-version')), architecture: unquote(get('sec-ch-ua-arch')),
    bitness: unquote(get('sec-ch-ua-bitness')), brandHint: field(get('x-devicor-brand')),
    formFactors: list?.split(',').map(s => unquote(s.trim())).filter(Boolean),
    appleIdentifier, appleIdentifierSource: appleIdentifier ? 'native-header' : undefined,
    modelName, modelNameSource: modelName ? 'header' : undefined };
}
