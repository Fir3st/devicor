import { androidPart, catalogReader } from './catalog-store.js';
import { computerResult } from './desktop.js';
import { estimateAppleMobile, phoneDisplay } from './iphone-estimate.js';
import { appleFamily, boundedProbe, bridgePending, browserSignals, deviceType, field, headerSignals, identity,
  isComputerFamily, reportedPCChassis, safariVersion, waitForNativeAppleId } from './signals.js';

function modelLabel(brand, model) {
  if (!brand || brand === 'Apple' || model.toLowerCase().startsWith(brand.toLowerCase() + ' ')) return model;
  return model.toLowerCase() === brand.toLowerCase() ? model : `${brand} ${model}`;
}

const normalizedName = value => value.toLowerCase().replace(/[^a-z0-9]/g, '');
const nameIndexes = new WeakMap();

function appleNameIndex(doc) {
  let index = nameIndexes.get(doc);
  if (!index) {
    index = new Map();
    for (const pairs of Object.values(doc.entries)) {
      for (const pair of pairs) {
        const key = normalizedName(pair[1]);
        if (!key) continue;
        if (!index.has(key)) index.set(key, new Map());
        index.get(key).set(pair[0] + '\0' + pair[1], pair);
      }
    }
    nameIndexes.set(doc, index);
  }
  return index;
}

function ipadDisplay({ width, height, dpr, multipleDisplays }) {
  if (multipleDisplays === true || ![width, height, dpr].every(n => Number.isFinite(n) && n > 0)) return null;
  const short = Math.min(width, height), long = Math.max(width, height);
  return short >= 700 && long <= 2000 && dpr >= 1 && dpr <= 3 ? [short, long, dpr] : null;
}

const androidTablet = /^(?:Galaxy Tab\b|Pixel Tablet\b|(?:Xiaomi |Redmi |POCO |OnePlus |OPPO |vivo |HONOR )?Pad\b|(?:HUAWEI )?MatePad\b|(?:Lenovo )?Tab [MPK]\d|Lenovo Yoga Tab\b|(?:Amazon )?Fire (?:HD|Max|7)\b)/i;

// Ordinal market defaults, not observations about the visitor. See README for the sources.
const laptopPriors = new Map([['Mac', 'mac-laptop-prior'], ['Windows', 'pc-laptop-prior'], ['ChromeOS', 'chromeos-laptop-prior']]);

function classifyFormFactor(device, signals) {
  const { deviceType: type, family, source, hardware } = device;
  if (device.formFactor) return device.formFactor;
  if (type === 'computer') {
    const chassis = hardware?.chassis;
    const basis = hardware?.chassisSource;
    if (chassis === 'portable') return { type: 'laptop', source: basis, confidence: 'low' };
    if (chassis) {
      const confidence = basis === 'reported-model' ? 'high' : basis === 'mac-screen' ? 'low' : 'medium';
      return { type: chassis, source: basis, confidence };
    }
    const prior = laptopPriors.get(family);
    if (prior) return { type: 'laptop', source: prior, confidence: 'low' };
    return { type, source: null, confidence: null };
  }
  if (type === 'unknown') return { type, source: null, confidence: null };
  if (type === 'tablet' && Array.isArray(signals.formFactors) && signals.formFactors.includes('Tablet')) {
    return { type, source: 'client-hints', confidence: 'high' };
  }
  if (type === 'tablet' && hardware?.chassisSource === 'reported-model') {
    return { type, source: 'reported-model', confidence: 'high' };
  }
  if (source === 'desktop-ua+touch' ||
      ((source === 'iphone-profile' || source === 'ipad-profile') && /\bMacintosh\b/.test(signals.userAgent))) {
    return { type, source: 'desktop-ua+touch', confidence: 'medium' };
  }
  if (type === 'tablet' && family === 'Android' && !/\bTablet\b/i.test(signals.userAgent) && device.match !== 'reported') {
    return { type, source: 'android-tablet-ua', confidence: 'medium' };
  }
  return { type, source, confidence: 'high' };
}

export function createDetector({ estimateIPhone = true, estimateIPad = true, estimateMac = true, iphoneOrder = [], ...options } = {}) {
  const read = catalogReader(options);
  const order = Array.isArray(iphoneOrder) ? iphoneOrder.filter(name => typeof name === 'string') : [];

  async function resolve(signals, probe) {
    const id = identity(signals);
    const code = id.code ?? null;
    if (probe && !code && !id.modelName && (id.family === 'Mac' || id.family === 'Apple') && signals.platform !== 'macOS') {
      const xr = globalThis.navigator?.xr;
      const safari = xr?.isSessionSupported && safariVersion(signals.userAgent);
      // In stock Safari 18–27, immersive VR on a desktop-style UA is a visionOS capability.
      // A permissions-policy rejection or missing device is unknown. Never request a session.
      if (safari?.major >= 18 && safari.major <= 27 &&
          await boundedProbe(() => xr.isSessionSupported('immersive-vr')) === true) {
        return { label: 'Apple Vision', family: 'Apple Vision', brand: 'Apple', deviceType: 'xr',
          model: null, modelCode: null, match: 'family', source: 'safari-immersive-vr',
          formFactor: { type: 'xr', source: 'safari-immersive-vr', confidence: 'medium' },
          catalogStatus: 'unused', catalogRevision: null };
      }
    }
    const desktopModeApple = !code && !id.modelName && id.family === 'Apple' && signals.maxTouchPoints > 1 &&
      /\bMacintosh\b/.test(signals.userAgent);
    const phoneSize = id.family === 'iPhone' || desktopModeApple ? phoneDisplay(signals) : null;
    const tabletHint = Array.isArray(signals.formFactors) && signals.formFactors.includes('Tablet');
    const couldBePhone = desktopModeApple && phoneSize && phoneSize[0] < 700 && !tabletHint;
    const family = desktopModeApple && !couldBePhone ? 'iPad' : id.family;
    const type = deviceType(family, signals);
    const isApple = id.apple || ['Apple', 'iPhone', 'iPad', 'Mac', 'iPod'].includes(family);
    const familyLabel = family === 'Android' && type !== 'unknown' ? `Android ${type === 'tv' ? 'TV' : type}` : family;
    const result = { label: id.label ?? code ?? familyLabel ?? (type === 'unknown' ? 'Unknown' : type), deviceType: type,
      family, brand: isApple ? 'Apple' : family === 'Android' ? null : id.brand ?? null,
      model: null, modelCode: code,
      match: code ? 'code' : family ? 'family' : type !== 'unknown' ? 'type' : 'unknown',
      source: desktopModeApple && !couldBePhone ? 'desktop-ua+touch'
        : id.source ?? (type !== 'unknown' ? 'form-factor' : null), catalogStatus: 'unused', catalogRevision: null };
    if (!code && !id.modelName) {
      if (isComputerFamily(family)) {
        return computerResult(result, signals, probe, family === 'Mac' && estimateMac ? () => read('mac') : null);
      }
      const useIPad = family === 'iPad' && estimateIPad;
      const useIPhone = (family === 'iPhone' || couldBePhone) && estimateIPhone;
      const display = useIPad ? ipadDisplay(signals) : useIPhone ? phoneSize : null;
      if (!display) return result;
      const part = useIPad ? 'ipad' : 'iphone';
      const estimatedFamily = useIPad ? 'iPad' : 'iPhone';
      const { doc, status } = await read(part);
      result.catalogStatus = status;
      result.catalogRevision = doc?.revision ?? null;
      const estimate = doc && await estimateAppleMobile(doc, display, signals, probe, useIPad ? [] : order, estimatedFamily);
      if (!estimate) return result;
      const { model, ...basis } = estimate;
      if (!model) {
        // Matching phone profiles can still distinguish the form factor for a desktop UA.
        if (couldBePhone && (basis.reason !== 'screen-bucket' || basis.candidates)) Object.assign(result, { family: estimatedFamily, label: estimatedFamily,
          deviceType: 'phone', match: 'family', source: 'iphone-profile' });
        return { ...result, label: basis.candidates?.join(' / ') ?? result.label, modelDiagnostics: basis };
      }
      return { ...result, label: model, model, family: estimatedFamily, brand: 'Apple', deviceType: useIPad ? 'tablet' : 'phone',
        match: 'estimated', source: `${part}-profile`, estimate: basis };
    }
    if (!id.apple && family !== 'Android') {
      if (id.modelName) {
        Object.assign(result, { label: modelLabel(id.brand, id.modelName), model: id.modelName,
          brand: id.brand ?? result.brand, match: 'reported' });
        if (type === 'computer' && reportedPCChassis(id.modelName) === 'tablet') result.deviceType = 'tablet';
      }
      return isComputerFamily(family) ? computerResult(result, signals, probe, null) : result;
    }

    const key = code?.toLowerCase() ?? null;
    const { doc, status } = await read(id.apple ? 'apple' : androidPart(key));
    result.catalogStatus = status;
    result.catalogRevision = doc?.revision ?? null;
    let pairs = key && doc && Object.prototype.hasOwnProperty.call(doc.entries, key) ? doc.entries[key] : null;
    if (!pairs && id.apple && id.modelName && doc) {
      const named = appleNameIndex(doc).get(normalizedName(id.modelName));
      if (named?.size === 1) pairs = [...named.values()];
    }
    if (!pairs) return family === 'Mac' ? computerResult(result, signals, probe, null) : result;

    if (family === 'Android') {
      const device = field(signals.androidDevice)?.toLowerCase();
      const compound = key + '\0' + device;
      if (device && Object.prototype.hasOwnProperty.call(doc.entries, compound)) {
        pairs = doc.entries[compound];
        result.source += '+device';
      }
      if (id.brand) {
        const filtered = pairs.filter(([brand]) => brand.toLowerCase() === id.brand.toLowerCase());
        if (filtered.length < pairs.length) result.source += '+brand';
        pairs = filtered;
      }
      const canRefineType = ['computer', 'mobile', 'tablet', 'unknown'].includes(type);
      const types = doc.modelTypes;
      // The exact model may remain unresolved even when every compatible entry is a tablet.
      if (canRefineType && types && pairs.length && pairs.every(([brand, model]) => types[brand + '\0' + model] === 'tablet')) {
        result.deviceType = 'tablet';
        result.formFactor = { type: 'tablet', source: 'android-model-catalog', confidence: 'high' };
      }
    }
    if (pairs.length === 1) {
      [result.brand, result.model] = pairs[0];
      result.label = modelLabel(result.brand, result.model);
      result.match = 'reported';
      if (family === 'Android' && ['computer', 'mobile', 'unknown'].includes(type) && androidTablet.test(result.model)) {
        result.deviceType = 'tablet';
      }
      if (id.apple && family === 'Apple') {
        result.family = appleFamily(result.model);
        result.deviceType = deviceType(result.family, signals);
      }
    } else if (pairs.length && pairs.every(([brand]) => brand === pairs[0][0])) {
      result.brand = pairs[0][0];
      result.label = modelLabel(result.brand, code ?? id.modelName);
    }
    return result.family === 'Mac' ? computerResult(result, signals, probe, null) : result;
  }

  async function classify(signals, probe = false) {
    const device = await resolve(signals, probe);
    return { ...device, formFactor: classifyFormFactor(device, signals) };
  }

  return {
    identify: (signals = {}) => classify(signals),
    fromHeaders: headers => classify(headerSignals(headers)),
    async detect({ appleIdentifier } = {}) {
      const signals = await browserSignals();
      if (appleIdentifier) {
        signals.appleIdentifier = appleIdentifier;
        signals.appleIdentifierSource = 'native';
      } else if (!signals.appleIdentifier && bridgePending()) {
        const id = await waitForNativeAppleId(300);
        if (id) {
          signals.appleIdentifier = id;
          signals.appleIdentifierSource = 'safari-extension';
        }
      }
      return classify(signals, true);
    },
  };
}

let standard;
export function detectDevice(options) {
  standard ??= createDetector();
  return standard.detect(options);
}
