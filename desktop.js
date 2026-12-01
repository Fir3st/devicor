import { appleChip, boundedProbe, field, isApproximateRenderer, reportedPCChassis, webGLRenderer } from './signals.js';

function windowsName({ userAgent, platform, platformVersion }) {
  // Chromium reports the Windows Universal API Contract, not the OS version number.
  const version = (!platform || platform === 'Windows') && /^(\d+)(?:\.\d+){0,2}$/.exec(field(platformVersion));
  if (version) {
    const major = Number(version[1]);
    if (major >= 13) return 'Windows 11';
    if (major > 0) return 'Windows 10';
  }
  const nt = /\bWindows NT (\d+\.\d+)\b/i.exec(userAgent)?.[1];
  const legacy = { '6.3': '8.1', '6.2': '8', '6.1': '7', '6.0': 'Vista', '5.1': 'XP' };
  return legacy[nt] ? `Windows ${legacy[nt]}` : 'Windows';
}

function architecture(s) {
  // Use reported Client Hints only; Win64/x64 and Intel Mac in reduced UAs are frozen.
  if (s.architecture === 'x86') return s.bitness === '64' ? 'x86-64' : 'x86';
  if (s.architecture === 'arm') return s.bitness === '64' ? 'ARM64' : 'ARM';
  return null;
}

function batterySignal() {
  return boundedProbe(async () => {
    const battery = await globalThis.navigator?.getBattery?.();
    // An unavailable battery can look fully charged and plugged in. Never infer a desktop.
    return battery?.charging === false || (Number.isFinite(battery?.level) && battery.level >= 0 && battery.level < 1)
      ? true : null;
  });
}

function graphics(s, probe) {
  const renderer = field(s.gpuRenderer ?? (probe ? webGLRenderer() : null), 512);
  return renderer && !/\b(?:swiftshader|llvmpipe|softpipe|software rasterizer|basic render driver|warp|webkit webgl|mozilla)\b/i.test(renderer)
    ? renderer : null;
}

function macChassis(model) {
  if (/^MacBook/i.test(model)) return 'laptop';
  if (/^(?:iMac|Mac (?:mini|studio|pro))/i.test(model)) return 'desktop';
  return null;
}

function osName(family, s) {
  if (family === 'Windows') return windowsName(s);
  if (family === 'Mac') {
    return (!s.platform || s.platform === 'macOS') && /^\d{1,2}(?:\.\d{1,3}){0,2}$/.test(field(s.platformVersion)) &&
      parseInt(s.platformVersion, 10) > 0
      ? `macOS ${s.platformVersion}` : 'macOS';
  }
  return family;
}

function macWebGPU() {
  return boundedProbe(async () => {
    const adapter = await globalThis.navigator?.gpu?.requestAdapter?.();
    if (adapter?.info?.isFallbackAdapter !== false) return null;
    return { chip: appleChip(field(adapter.info.description)), texture2D: adapter.limits?.maxTextureDimension2D };
  });
}

function macAV1() {
  return boundedProbe(async () => {
    const video = { contentType: 'video/mp4; codecs="av01.0.12M.10"', width: 3840, height: 2160,
      bitrate: 12_000_000, framerate: 30 };
    const info = await globalThis.navigator?.mediaCapabilities?.decodingInfo({ type: 'file', video });
    return info ? info.supported === true && info.powerEfficient === true : null;
  });
}

function macDisplay(s) {
  // A desktop display can mimic a built-in panel, even if isExtended is false.
  if (s.multipleDisplays === true || ![s.width, s.height, s.dpr].every(Number.isFinite) || Math.abs(s.dpr - 2) > 0.05) return null;
  const w = Math.max(s.width, s.height), h = Math.min(s.width, s.height);
  return w >= 1000 && w <= 3200 && h >= 600 && h <= 2100 ? [w, h] : null;
}

const common = (matches, select) => {
  const value = select(matches[0][1]);
  return matches.every(([, p]) => select(p) === value) ? value : null;
};

function standardMacConfiguration(matches) {
  // Use the entry configuration only when all matches share the same enclosure and generation.
  const [[name, first]] = matches;
  if (!name.includes(first.chip)) return null;
  const enclosure = name.replace(first.chip, '');
  const generation = first.chip.split(' ')[0];
  if (!matches.every(([model, p]) => p.chip.split(' ')[0] === generation && model.includes(p.chip) &&
      model.replace(p.chip, '') === enclosure)) return null;
  const tiers = [generation, `${generation} Pro`, `${generation} Max`];
  return tiers.map(tier => matches.find(([, p]) => p.chip === tier)?.[0]).find(Boolean) ?? null;
}

function matchMac(page, { chip, chipSource, display, displayAvailable, battery, appleSilicon, metalFloor, av1, logicalProcessors }) {
  if (!page?.doc) return null;
  let matches = Object.entries(page.doc.entries).filter(([, p]) => !chip || p.chip.toLowerCase() === chip.toLowerCase());
  const evidence = chip ? [chipSource] : [];
  if (!chip && appleSilicon && page.status === 'current') {
    const constraints = [
      ['webgpu-texture', p => metalFloor == null || p.metal == null || p.metal >= metalFloor],
      ['av1-decoder', p => av1 !== true || p.av1 !== false],
      ['cpu-capacity', p => logicalProcessors == null || p.cpuMax == null || p.cpuMax >= logicalProcessors],
    ];
    for (const [signal, compatible] of constraints) {
      const remaining = matches.filter(([, p]) => compatible(p));
      if (!remaining.length) return null;
      if (remaining.length < matches.length) evidence.push(signal);
      matches = remaining;
    }
  }
  if (!matches.length) return null;
  const capabilityEvidence = !chip && evidence.length > 0;
  const initialChassis = common(matches, p => p.chassis);
  // An apparent battery and a desktop-only hardware fit are contradictory without a named chip.
  if (battery && !chip && initialChassis === 'desktop') return null;
  if (battery && initialChassis == null) {
    matches = matches.filter(([, p]) => p.chassis === 'laptop');
    evidence.push('battery');
  }
  const preScreenChassis = common(matches, p => p.chassis);
  const screenCanNarrow = displayAvailable && matches.length > 1 &&
    matches.some(([, p]) => p.displays.length) &&
    !matches.some(([, p]) => (p.chassis === 'laptop' || p.line === 'iMac') && !p.displays.length);
  if (display && screenCanNarrow) {
    const [w, h] = display;
    const screen = matches.filter(([, p]) => p.displays.some(([width, height]) =>
      Math.abs(w - width) <= 1 && Math.abs(h - height) <= 1));
    const distinctive = Math.abs(w / h - 1.6) > 0.02 && Math.abs(w / h - 16 / 9) > 0.02;
    // A matching panel can help, but an unmatched screen might just be an external monitor.
    if (screen.length && screen.length < matches.length && (chip || battery || distinctive)) {
      evidence.push('screen');
      matches = screen;
    }
  }
  if (!evidence.length) return null;
  const screenUsed = evidence.includes('screen');
  const chassis = common(matches, p => p.chassis);
  const chassisSource = !chassis ? null : chassis !== preScreenChassis ? 'mac-screen'
    : evidence.includes('battery') ? 'battery'
    : chassis === 'desktop' && !chip && evidence.includes('cpu-capacity') ? 'mac-cpu-ceilings' : 'mac-profile';
  let model = null;
  if (chip || capabilityEvidence) {
    if (matches.length === 1) model = matches[0][0];
    else if (!chip && screenUsed && chassis === 'laptop') {
      model = standardMacConfiguration(matches);
      if (model) evidence.push('standard-configuration');
    }
  }
  return { model, chassis, chassisSource, evidence, line: common(matches, p => p.line),
    generation: capabilityEvidence ? common(matches, p => p.chip.split(' ')[0]) : null,
    displayCanHelp: !model && !screenUsed && screenCanNarrow,
    confidence: screenUsed ? 'low' : 'medium' };
}

export async function computerResult(result, signals, probe, readMac) {
  const { family, deviceType } = result;
  const gpu = graphics(signals, probe);
  const gpuApproximate = gpu ? isApproximateRenderer(gpu) : null;
  const mac = family === 'Mac';
  const namedChip = mac ? field(signals.chip) ?? appleChip(gpu) : null;
  const maskedApple = mac && gpuApproximate && /\bApple M1\b/i.test(gpu);
  const appleSilicon = maskedApple || (mac && signals.platform === 'macOS' && signals.architecture === 'arm');
  const logicalProcessors = Number.isSafeInteger(signals.logicalProcessors) && signals.logicalProcessors > 0
    ? signals.logicalProcessors : null;
  const os = osName(family, signals);
  const display = readMac ? macDisplay(signals) : null;
  const givenChassis = result.model ? (mac ? macChassis(result.model) : reportedPCChassis(result.model)) : null;
  const laptopGPU = !gpuApproximate && /\bLaptop GPU\b/i.test(gpu);
  const probeMac = probe && !!readMac && !namedChip;
  const webgpu = probeMac && globalThis.navigator?.gpu;
  const firefoxVersion = Number(/\) Gecko\/20100101 Firefox\/(\d+)/i.exec(signals.userAgent)?.[1]);
  const probeAV1 = probeMac && appleSilicon && firefoxVersion >= 160 && signals.av1PowerEfficient == null;
  const canMatch = namedChip || display || webgpu || probeAV1 ||
    (appleSilicon && (logicalProcessors || signals.webgpuTexture2D || signals.av1PowerEfficient === true));
  const [page, battery, adapter, probedAV1] = await Promise.all([
    readMac && canMatch ? readMac() : null,
    signals.hasBattery === true ? true : probe && deviceType === 'computer' && !givenChassis && !laptopGPU ? batterySignal() : null,
    webgpu ? macWebGPU() : null,
    probeAV1 ? macAV1() : null,
  ]);
  const textureLimit = signals.webgpuTexture2D ?? adapter?.texture2D;
  const webgpuTexture2D = Number.isSafeInteger(textureLimit) && textureLimit > 0 ? textureLimit : null;
  // Firefox 160's Metal backend exposes 32K only for Apple10+. Privacy caps can lower the report.
  const metalFloor = firefoxVersion >= 160 && webgpuTexture2D >= 32767 ? 10 : null;
  const av1 = typeof signals.av1PowerEfficient === 'boolean' ? signals.av1PowerEfficient : probedAV1;
  const chip = namedChip ?? adapter?.chip ?? null;
  const candidate = matchMac(page, { chip, chipSource: namedChip ? 'gpu' : 'webgpu-adapter', display,
    displayAvailable: signals.multipleDisplays !== true, battery, appleSilicon, logicalProcessors, av1, metalFloor });
  let chassis = null, chassisSource = null;
  if (deviceType === 'tablet') {
    chassis = 'tablet';
    chassisSource = givenChassis === 'tablet' ? 'reported-model' : 'form-factor';
  } else if (givenChassis) {
    chassis = givenChassis;
    chassisSource = 'reported-model';
  } else if (candidate?.chassis) {
    chassis = candidate.chassis;
    chassisSource = candidate.chassisSource;
  } else if (laptopGPU) {
    chassis = 'laptop';
    chassisSource = 'laptop-gpu';
  } else if (battery && deviceType === 'computer') {
    chassis = family === 'Mac' ? 'laptop' : 'portable';
    chassisSource = 'battery';
  }
  const hardware = { os, architecture: architecture(signals), gpu, gpuApproximate, chip,
    logicalProcessors,
    memoryGiB: Number.isFinite(signals.memoryGiB) && signals.memoryGiB > 0 ? signals.memoryGiB : null,
    touch: Number.isInteger(signals.maxTouchPoints) && signals.maxTouchPoints >= 0 ? signals.maxTouchPoints > 0 : null,
    battery, multipleDisplays: typeof signals.multipleDisplays === 'boolean' ? signals.multipleDisplays : null,
    chassis, chassisSource };
  if (mac) hardware.macProfile = { generation: candidate?.generation ?? null, evidence: candidate?.evidence ?? [],
    displayCanHelp: candidate?.displayCanHelp ?? false, webgpuTexture2D, av1PowerEfficient: av1 };
  const enriched = { ...result, hardware };
  if (page) {
    enriched.catalogStatus = page.status;
    enriched.catalogRevision = page.doc?.revision ?? null;
  }
  if (candidate?.model) {
    const { model, confidence, evidence } = candidate;
    return { ...enriched, label: model, model, match: 'estimated', source: 'mac-profile',
      estimate: { confidence, evidence, observed: { chip, battery, multipleDisplays: hardware.multipleDisplays,
        webgpuTexture2D, av1PowerEfficient: av1 } } };
  }
  if (result.match !== 'family') return enriched;
  if (family === 'Mac') {
    const label = candidate?.line ?? (chassis === 'laptop' ? 'Mac laptop' : 'Mac');
    const processor = chip ?? (candidate?.generation ? `${candidate.generation} series` : appleSilicon ? 'Apple silicon' : null);
    return { ...enriched, label: processor ? `${label} (${processor})` : label,
      source: candidate?.line || candidate?.generation ? 'mac-profile' : result.source };
  }
  const kind = chassis === 'portable' ? (family === 'Windows' ? 'portable PC' : 'portable computer')
    : chassis ?? (family === 'Windows' ? 'PC' : 'computer');
  return { ...enriched, label: `${os} ${kind}` };
}
