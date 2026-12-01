const DAY = 86_400_000;
const MAX_BYTES = 512 * 1024;
const PROFILE_VERSIONS = { iphone: 3, ipad: 2, mac: 2, android: 2 };

export function androidPart(key) {
  let h = 2166136261;
  for (const byte of new TextEncoder().encode(key)) h = Math.imul(h ^ byte, 16777619);
  return `android-${(h & 63).toString(16).padStart(2, '0')}`;
}

function defaultStorage() {
  if (!globalThis.document) return null;
  try { return globalThis.localStorage; } catch { return null; }
}

function validPage(doc, part) {
  if (doc?.schema !== 1 || doc.part !== part || !Number.isSafeInteger(doc.revision) || doc.revision < 1 ||
      !doc.entries || typeof doc.entries !== 'object' || Array.isArray(doc.entries)) return false;
  const rows = Object.values(doc.entries);
  if (part === 'iphone' || part === 'ipad') {
    return rows.length > 0 && rows.length <= 300 && Array.isArray(doc.salesOrder) &&
      doc.salesOrder.length <= rows.length && doc.salesOrder.every(name => typeof name === 'string' && Object.prototype.hasOwnProperty.call(doc.entries, name)) &&
      rows.every(p => p && Array.isArray(p.displays) && p.displays.length > 0 && p.displays.length <= 12 &&
        p.displays.every(m => Array.isArray(m) && m.length === 4 && m.slice(0, 3).every(n => Number.isFinite(n) && n > 0) &&
          m[0] <= m[1] && (m[3] === 'standard' || m[3] === 'scaled')) &&
        typeof p.released === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(p.released) &&
        Array.isArray(p.ios) && p.ios.length === 2 && Number.isInteger(p.ios[0]) && p.ios[0] > 0 &&
        (p.ios[1] === null || (Number.isInteger(p.ios[1]) && p.ios[1] >= p.ios[0])) &&
        (p.chip === null || typeof p.chip === 'string') &&
        (p.minIOSMinor == null || (Number.isInteger(p.minIOSMinor) && p.minIOSMinor > 0 && p.minIOSMinor <= 99)) &&
        [p.av1, p.fast, p.bc ?? null, p.p3 ?? null, p.subgroups ?? null].every(v => v === null || typeof v === 'boolean'));
  }
  if (part === 'mac') {
    const optionalInt = (n, max) => n == null || (Number.isSafeInteger(n) && n > 0 && n <= max);
    return rows.length > 0 && rows.length <= 300 && rows.every(p => p && typeof p.chip === 'string' &&
      /^[AM]\d{1,2}(?: Pro| Max| Ultra)?$/.test(p.chip) && typeof p.line === 'string' && p.line.length > 0 &&
      optionalInt(p.cpuMax, 256) && optionalInt(p.metal, 99) && (p.av1 == null || typeof p.av1 === 'boolean') &&
      ['laptop', 'desktop'].includes(p.chassis) && Array.isArray(p.displays) && p.displays.length <= 12 &&
      p.displays.every(m => Array.isArray(m) && m.length === 2 && m.every(n => Number.isInteger(n) && n > 0) && m[0] >= m[1]));
  }
  if (part.startsWith('android-') && Object.prototype.hasOwnProperty.call(doc, 'modelTypes')) {
    const types = doc.modelTypes;
    if (!types || typeof types !== 'object' || Array.isArray(types) || !Object.values(types).every(type => type === 'tablet')) return false;
  }
  return rows.length > 0 && rows.every(pairs => Array.isArray(pairs) && pairs.length > 0 &&
    pairs.every(p => Array.isArray(p) && p.length === 2 && p.every(s => typeof s === 'string' && s.trim())));
}

async function download(url, part) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3000);
  try {
    const res = await fetch(url, {
      cache: 'no-cache', credentials: 'omit', referrerPolicy: 'no-referrer', signal: controller.signal,
    });
    if (!res.ok || Number(res.headers.get('content-length')) > MAX_BYTES) throw Error('Catalog response rejected');
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let text = '', bytes = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > MAX_BYTES) throw Error('Catalog page too large');
      text += decoder.decode(value, { stream: true });
    }
    const doc = JSON.parse(text + decoder.decode());
    if (!validPage(doc, part)) throw Error('Invalid catalog page');
    return doc;
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
}

export function catalogReader({ catalogURL = new URL('./catalog/', import.meta.url),
  storage = defaultStorage(), refreshAfterMs = DAY } = {}) {
  if (!Number.isFinite(refreshAfterMs) || refreshAfterMs < 0) throw RangeError('Invalid refreshAfterMs');
  const base = new URL(catalogURL, globalThis.document?.baseURI ?? import.meta.url);
  if (!base.pathname.endsWith('/')) base.pathname += '/';
  const memory = new Map(), pending = new Map(), retryAt = new Map();

  function cached(url, part) {
    if (memory.has(url)) return memory.get(url);
    try {
      const raw = storage?.getItem('devicor:1:' + url);
      if (!raw || raw.length > MAX_BYTES + 256) return null;
      const saved = JSON.parse(raw);
      if (Number.isFinite(saved.checkedAt) && validPage(saved.doc, part)) {
        memory.set(url, saved);
        return saved;
      }
    } catch { /* Damaged or unavailable browser storage: try HTTP. */ }
    return null;
  }

  async function load(url, part) {
    const last = cached(url, part);
    const now = Date.now();
    const age = now - (last?.checkedAt ?? 0);
    // Revalidate older profile formats after upgrades; a stale copy can still resolve model IDs.
    const profileVersion = PROFILE_VERSIONS[part.startsWith('android-') ? 'android' : part];
    const currentFormat = !profileVersion || last?.profileVersion === profileVersion;
    if (last && currentFormat && age >= 0 && age < refreshAfterMs) return { doc: last.doc, status: 'current' };
    if (now >= (retryAt.get(url) ?? 0)) {
      try {
        const doc = await download(url, part);
        if (last && doc.revision < last.doc.revision) throw Error('Older revision');
        const record = { checkedAt: Date.now(), doc };
        if (profileVersion) record.profileVersion = profileVersion;
        memory.set(url, record);
        try { storage?.setItem('devicor:1:' + url, JSON.stringify(record)); } catch { /* memory still works */ }
        retryAt.delete(url);
        return { doc, status: 'current' };
      } catch {
        retryAt.set(url, Date.now() + 60_000);
      }
    }
    return { doc: last?.doc ?? null, status: last ? 'stale' : 'unavailable' };
  }

  return function read(part) {
    const url = new URL(part + '.json', base).href;
    if (!pending.has(url)) pending.set(url, load(url, part).finally(() => pending.delete(url)));
    return pending.get(url);
  };
}
