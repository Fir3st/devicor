const machine = /^(?:iPhone|iPad|iPod|Mac(?:Book(?:Pro|Air)?|mini|Pro|Studio)?|iMac(?:Pro)?|AppleTV|Watch|RealityDevice)\d+,\d+$/i;
const appleNumber = /^A\d{4}$/i;

export function field(value) {
  if (typeof value !== 'string' || value.length > 160 || /[\x00-\x1f\x7f]/.test(value)) return null;
  return value.trim().replace(/\s+/g, ' ') || null;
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
  const suppliedName = field(s.modelName);
  if (suppliedName && /^(?:iPhone|iPad|iPod)/i.test(suppliedName)) {
    if (machine.test(suppliedName)) {
      return { family: appleFamily(suppliedName), apple: true, code: suppliedName,
        source: s.modelNameSource ?? 'reported' };
    }
    return { family: appleFamily(suppliedName), apple: true, modelName: suppliedName,
      source: s.modelNameSource ?? 'reported' };
  }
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
  if (appName) {
    if (machine.test(appName)) return { family: appleFamily(appName), apple: true, code: appName, source: 'app-user-agent' };
    return { family: appleFamily(appName), apple: true, modelName: appName, source: 'app-user-agent' };
  }
  // A machine ID in a model field or UA system comment; never scan arbitrary page text.
  const uaCode = /(?:\(|;\s*|\bDevicor\/)([A-Za-z]+\d+,\d+)(?=[\s;)\]]|$)/i.exec(ua)?.[1];
  const bareCode = /\b(?:iPhone|iPad|iPod)\d+,\d+\b/i.exec(ua)?.[0];
  const id = fbModel && (machine.test(fbModel) || (appleNumber.test(fbModel) && /\b(?:iPhone|iPad)\b/i.test(ua)))
    ? fbModel : uaCode && machine.test(uaCode) ? uaCode : bareCode && machine.test(bareCode) ? bareCode : null;
  if (id) return { family: appleFamily(id), apple: true, code: id, source };
  const families = [[/\biPod\b/i,'iPod'], [/\biPad\b/i,'iPad'], [/\biPhone\b/i,'iPhone'],
    [/\bPlayStation\b/i,'PlayStation'], [/\bXbox\b/i,'Xbox'], [/\bNintendo Switch\b/i,'Nintendo Switch'],
    [/\b(?:GoogleTV|Android TV|SMART-TV|SmartTV|HbbTV)\b/i,'Smart TV'],
    [/\bMacintosh\b/, s.maxTouchPoints > 1 ? 'Apple' : 'Mac'], [/\bWindows NT\b/,'Windows'],
    [/\bCrOS\b/,'ChromeOS'], [/\bLinux\b/,'Linux']];
  const uaFamily = families.find(([re]) => re.test(ua))?.[1];
  const platforms = { macOS: 'Mac', iOS: 'Apple', Windows: 'Windows', 'Chrome OS': 'ChromeOS', Linux: 'Linux' };
  const family = uaFamily ?? (Object.hasOwn(platforms, s.platform) ? platforms[s.platform] : null);
  const code = androidModel(s.modelHint);
  if (code && (machine.test(code) || (appleNumber.test(code) && ['Mac', 'Apple', 'iPad', 'iPhone'].includes(family)))) {
    return { family: machine.test(code) ? appleFamily(code) : family, code, apple: true, source: 'client-hints' };
  }
  return { family, code, source: code ? 'client-hints' : uaFamily ? 'user-agent' : family ? 'client-hints' : null };
}

const appleTypes = new Map(Object.entries({ iPhone: 'phone', iPad: 'tablet', iPod: 'mobile', Mac: 'computer',
  'Apple TV': 'tv', 'Apple Watch': 'watch', 'Apple Vision': 'xr' }));
const factors = new Map(Object.entries({ Automotive: 'automotive', Watch: 'watch', XR: 'xr', EInk: 'eink',
  Tablet: 'tablet', Mobile: 'mobile', Desktop: 'computer' }));

export function deviceType(family, s) {
  if (appleTypes.has(family)) return appleTypes.get(family);
  if (Array.isArray(s.formFactors)) {
    for (const [hint, type] of factors) if (s.formFactors.includes(hint)) return type;
  }
  if (['PlayStation', 'Xbox', 'Nintendo Switch'].includes(family)) return 'console';
  if (family === 'Smart TV' || /\b(?:Android TV|GoogleTV|SMART-TV|HbbTV)\b/i.test(s.userAgent)) return 'tv';
  if (/\bTablet\b/i.test(s.userAgent)) return 'tablet';
  if (s.mobile === true || (family === 'Android' && /\bMobile\b/i.test(s.userAgent))) return 'mobile';
  if (['Windows', 'ChromeOS', 'Linux'].includes(family)) return 'computer';
  return 'unknown';
}

export async function browserSignals() {
  const nav = globalThis.navigator, hints = nav?.userAgentData;
  let high;
  try { high = await hints?.getHighEntropyValues?.(['model', 'formFactors']); } catch { /* May be denied by policy. */ }
  const appleIdentifier = nativeAppleId();
  return { userAgent: nav?.userAgent, platform: hints?.platform, modelHint: high?.model,
    mobile: hints?.mobile, formFactors: high?.formFactors, maxTouchPoints: nav?.maxTouchPoints,
    appleIdentifier, appleIdentifierSource: appleIdentifier ? 'native-bridge' : undefined,
    width: globalThis.screen?.width, height: globalThis.screen?.height, dpr: globalThis.devicePixelRatio };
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
    formFactors: list?.split(',').map(s => unquote(s.trim())).filter(Boolean),
    appleIdentifier, appleIdentifierSource: appleIdentifier ? 'native-header' : undefined,
    modelName, modelNameSource: modelName ? 'header' : undefined };
}
