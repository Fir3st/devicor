import { androidPart, catalogReader } from './catalog-store.js';
import { estimatePhone, phoneDisplay } from './iphone-estimate.js';
import { appleFamily, bridgePending, browserSignals, deviceType, field, headerSignals, identity,
  waitForNativeAppleId } from './signals.js';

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

export function createDetector({ estimateIPhone = true, iphoneOrder = [], ...options } = {}) {
  const read = catalogReader(options);
  const order = Array.isArray(iphoneOrder) ? iphoneOrder.filter(name => typeof name === 'string') : [];

  async function resolve(signals, probe) {
    const id = identity(signals);
    const code = id.code ?? null;
    const family = id.family;
    const type = deviceType(family, signals);
    const isApple = id.apple || ['Apple', 'iPhone', 'iPad', 'Mac', 'iPod'].includes(family);
    const familyLabel = family === 'Android' && type !== 'unknown' ? `Android ${type === 'tv' ? 'TV' : type}` : family;
    const result = { label: code ?? familyLabel ?? (type === 'unknown' ? 'Unknown' : type), deviceType: type,
      family, brand: isApple ? 'Apple' : null, model: null, modelCode: code,
      match: code ? 'code' : family ? 'family' : type !== 'unknown' ? 'type' : 'unknown',
      source: id.source ?? (type !== 'unknown' ? 'form-factor' : null), catalogStatus: 'unused', catalogRevision: null };
    if (!code && !id.modelName) {
      if (!estimateIPhone || (family !== 'iPhone' && !(family === 'Apple' && signals.maxTouchPoints > 1 &&
          /\bMacintosh\b/.test(signals.userAgent)))) return result;
      const display = phoneDisplay(signals);
      if (!display) return result;
      const { doc, status } = await read('iphone');
      result.catalogStatus = status;
      result.catalogRevision = doc?.revision ?? null;
      const estimate = doc && await estimatePhone(doc, display, signals, probe, order);
      if (!estimate) return result;
      const { model, ...basis } = estimate;
      return { ...result, label: model, model, family: 'iPhone', brand: 'Apple', deviceType: 'phone',
        match: 'estimated', source: 'iphone-profile', estimate: basis };
    }
    if (!id.apple && family !== 'Android') return result;

    const key = code?.toLowerCase() ?? null;
    const { doc, status } = await read(id.apple ? 'apple' : androidPart(key));
    result.catalogStatus = status;
    result.catalogRevision = doc?.revision ?? null;
    let pairs = key && doc && Object.hasOwn(doc.entries, key) ? doc.entries[key] : null;
    if (!pairs && id.apple && id.modelName && doc) {
      const named = appleNameIndex(doc).get(normalizedName(id.modelName));
      if (named?.size === 1) pairs = [...named.values()];
    }
    if (!pairs) return result;

    if (family === 'Android') {
      const device = field(signals.androidDevice)?.toLowerCase();
      const compound = key + '\0' + device;
      if (device && Object.hasOwn(doc.entries, compound)) {
        pairs = doc.entries[compound];
        result.source += '+device';
      }
      if (id.brand) {
        const filtered = pairs.filter(([brand]) => brand.toLowerCase() === id.brand.toLowerCase());
        if (filtered.length < pairs.length) result.source += '+brand';
        pairs = filtered;
      }
    }
    if (pairs.length === 1) {
      [result.brand, result.model] = pairs[0];
      result.label = modelLabel(result.brand, result.model);
      result.match = 'reported';
      if (id.apple && family === 'Apple') {
        result.family = appleFamily(result.model);
        result.deviceType = deviceType(result.family, signals);
      }
    } else if (pairs.length && pairs.every(([brand]) => brand === pairs[0][0])) {
      result.brand = pairs[0][0];
      result.label = modelLabel(result.brand, code ?? id.modelName);
    }
    return result;
  }

  return {
    identify: (signals = {}) => resolve(signals, false),
    fromHeaders: headers => resolve(headerSignals(headers), false),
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
      return resolve(signals, true);
    },
  };
}

let standard;
export function detectDevice(options) {
  standard ??= createDetector();
  return standard.detect(options);
}
