import { androidPart, catalogReader } from './catalog-store.js';
import { appleFamily, browserSignals, deviceType, field, headerSignals, identity } from './signals.js';

function modelLabel(brand, model) {
  if (!brand || brand === 'Apple' || model.toLowerCase().startsWith(brand.toLowerCase() + ' ')) return model;
  return model.toLowerCase() === brand.toLowerCase() ? model : `${brand} ${model}`;
}

export function createDetector(options) {
  const read = catalogReader(options);

  async function identify(signals = {}) {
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
    if (!code || (!id.apple && family !== 'Android')) return result;

    const key = code.toLowerCase();
    const { doc, status } = await read(id.apple ? 'apple' : androidPart(key));
    result.catalogStatus = status;
    result.catalogRevision = doc?.revision ?? null;
    if (!doc || !Object.hasOwn(doc.entries, key)) return result;
    let pairs = doc.entries[key];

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
      result.label = modelLabel(result.brand, code);
    }
    return result;
  }

  return {
    identify,
    fromHeaders: headers => identify(headerSignals(headers)),
    async detect({ appleIdentifier } = {}) {
      return identify({ ...await browserSignals(), appleIdentifier });
    },
  };
}

let standard;
export function detectDevice(options) {
  standard ??= createDetector();
  return standard.detect(options);
}
