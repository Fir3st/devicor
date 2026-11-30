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

export function identity(s) {
  const ua = String(s.userAgent ?? '').slice(0, 8192);
  const native = field(s.appleIdentifier);
  if (native && (machine.test(native) || appleNumber.test(native))) {
    return { family: appleFamily(native), apple: true, code: native, source: 'native' };
  }
  const fbModel = field(/(?:\[|;)\s*FBDV\/([^;\]]+)/i.exec(ua)?.[1]);
  if (/\bAndroid\b/i.test(ua) || s.platform === 'Android') {
    const hint = androidModel(s.modelHint), app = androidModel(fbModel);
    const brand = field(s.brandHint) ?? field(/(?:\[|;)\s*FBBR\/([^;\]]+)/i.exec(ua)?.[1]);
    return { family: 'Android', code: hint ?? app ?? legacyAndroid(ua), brand,
      source: hint ? 'client-hints' : app ? 'app-user-agent' : 'user-agent' };
  }
  // A machine ID in a model field or UA system comment; never scan arbitrary page text.
  const uaCode = /(?:\(|;\s*|\bDevicor\/)([A-Za-z]+\d+,\d+)(?=[\s;)\]]|$)/i.exec(ua)?.[1];
  const id = fbModel && (machine.test(fbModel) || (appleNumber.test(fbModel) && /\b(?:iPhone|iPad)\b/i.test(ua)))
    ? fbModel : uaCode && machine.test(uaCode) ? uaCode : null;
  if (id) return { family: appleFamily(id), apple: true, code: id, source: 'user-agent' };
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
  return { userAgent: nav?.userAgent, platform: hints?.platform, modelHint: high?.model,
    mobile: hints?.mobile, formFactors: high?.formFactors, maxTouchPoints: nav?.maxTouchPoints };
}

// UA Client Hints use HTTP Structured Field strings, not raw UA tokens.
const unquote = s => /^"((?:[^"\\]|\\["\\])*)"$/.exec(s ?? '')?.[1].replace(/\\(["\\])/g, '$1');
export function headerSignals(headers) {
  const get = name => headers.get(name);
  const list = get('sec-ch-ua-form-factors');
  return { userAgent: get('user-agent'), platform: unquote(get('sec-ch-ua-platform')),
    modelHint: unquote(get('sec-ch-ua-model')), mobile: get('sec-ch-ua-mobile') === '?1',
    formFactors: list?.split(',').map(s => unquote(s.trim())).filter(Boolean) };
}
