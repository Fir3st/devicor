"""Generate iPad and Mac marketing-model profiles, not individual storage or network SKUs."""
import re
from collections import defaultdict

from iphone_profiles import AV1_CHIPS, BC_TEXTURE_CHIPS, IOS_RELEASES, PRE_AV1_BC_CHIP, DisplayTable, metal3_subgroups


# Wi-Fi and cellular variants combined, from TelemetryDeck's 2026-10-26 iPad survey CSV.
IPAD_ORDER = ['iPad (A16)', 'iPad (9th generation)', 'iPad (10th generation)', 'iPad (8th generation)',
              'iPad Air 11-inch (M3)', 'iPad (7th generation)', 'iPad Air (5th generation)']
# Apple compatibility lists plus https://iosref.com/ios for older releases.
IPAD_LAST_OS = {
    5: ['iPad (1st generation)'],
    9: ['iPad 2', 'iPad (3rd generation)', 'iPad mini'],
    10: ['iPad (4th generation)'],
    12: ['iPad Air', 'iPad mini 2', 'iPad mini 3'],
    15: ['iPad Air 2', 'iPad mini 4'],
    16: ['iPad (5th generation)', 'iPad Pro (9.7-inch)', 'iPad Pro (12.9-inch) (1st generation)'],
    17: ['iPad (6th generation)', 'iPad Pro (10.5-inch)', 'iPad Pro (12.9-inch) (2nd generation)'],
    18: ['iPad (7th generation)'],
    26: ['iPad (8th generation)', 'iPad Air (3rd generation)', 'iPad mini (5th generation)',
         'iPad Pro 11-inch (1st generation)', 'iPad Pro 12.9-inch (3rd generation)'],
}
# First installable firmware, rounded down to minor. Checked in IPSW's listings
# for iPad15,7 (A16), iPad15,3/15,5 (M3), and iPad16,8/16,10 (M4 Air).
IPAD_MIN_IOS_MINOR = {'iPad (A16)': 3, **{f'iPad Air {size}-inch ({chip})': 3
                                        for size in (11, 13) for chip in ('M3', 'M4')}}

# Upper bounds, not common configurations. Apple identify-your-Mac guides link the
# product specs; see also Mac mini 128108, MacBook Pro 148300–148302 and Mac Studio specs.
MAC_MAX_CPU = {
    'A18 Pro': 6,
    'M1': 8, 'M1 Pro': 10, 'M1 Max': 10, 'M1 Ultra': 20,
    'M2': 8, 'M2 Pro': 12, 'M2 Max': 12, 'M2 Ultra': 24,
    'M3': 8, 'M3 Pro': 12, 'M3 Max': 16, 'M3 Ultra': 32,
    'M4': 10, 'M4 Pro': 14, 'M4 Max': 16,
    'M5': 10, 'M5 Pro': 18, 'M5 Max': 18, 'M5 Ultra': 36,
    'M6': 12,
}

# Apple Metal Feature Set Tables and Apple tech specs for the media engine.
# Unknown future SoCs stay eligible; don't infer capabilities from their names.
MAC_GPU = {
    'M1': (7, False), 'M2': (8, False), 'M3': (9, True), 'M4': (9, True),
    'M5': (10, True), 'M6': (11, True), 'A18': (9, True),
}


def first_release(item):
    dates = item['released']
    return dates if isinstance(dates, str) else min(dates)


def ipad_name(name):
    name = re.sub(r' (?:Wi-Fi(?: \+ Cellular)?|\+ 3G)(?= |$)', '', name)
    name = re.sub(r' \((?:GSM|CDMA|MM|VZ|TD-LTE|Mid 2012|China mainland|\d ?TB|\d or \d TB)[^)]*\)', '', name)
    return 'iPad (1st generation)' if name == 'iPad' else name


def ipad_line_and_size(name):
    line = re.match(r'iPad(?: Air| mini| Pro)?\b', name, re.I)[0].lower()
    size = re.search(r'(\d+(?:\.\d+)?)(?:["”]|-inch\b)', name)
    return line, size[1] if size else None


def ipad_page(devices, html):
    table = DisplayTable('iPad')
    table.feed(html)
    table.close()
    products = defaultdict(list)
    for item in devices:
        if item['type'] in ('iPad', 'iPad Air', 'iPad mini', 'iPad Pro') and item.get('released') and item.get('identifier'):
            products[ipad_name(item['name'])].append(item)

    releases = {name: min(map(first_release, variants)) for name, variants in products.items()}
    by_release = defaultdict(list)
    for name, date in releases.items():
        by_release[(*ipad_line_and_size(name), date)].append(name)
    by_name = {name.casefold(): name for name in products}
    displays = defaultdict(set)
    for title, modes in table.modes.items():
        # The display source counts Pro generations across panel sizes; Apple does not.
        options = by_release[(*ipad_line_and_size(title), table.dates[title])]
        name = options[0] if len(options) == 1 else None
        if not name:
            # Some older names agree but the source uses the announcement date rather than shipping.
            normalized = re.sub(r' (\d+(?:st|nd|rd|th)) gen$', r' (\1 generation)', title)
            normalized = re.sub(r' gen\)$', ' generation)', normalized)
            name = by_name.get(normalized.casefold())
        if name:
            displays[name].update(modes)

    # Latest Mini not yet in iOS Resolution: 1512 × 2316 at @2x (Apple tech specs 149482).
    if 'iPad mini (A20 Pro)' in products and 'iPad mini (A20 Pro)' not in displays:
        displays['iPad mini (A20 Pro)'].add((756, 1158, 2, 'standard'))

    profiles = {}
    for name, modes in displays.items():
        chips = {item.get('soc') for item in products[name]}
        chip = next(iter(chips)) if len(chips) == 1 else None
        first = releases[name]
        minimum = max((version for date, version in IOS_RELEASES if date <= first), default=3)
        last = next((n for n, names in IPAD_LAST_OS.items() if name in names), None)
        old = bool(chip and (PRE_AV1_BC_CHIP.fullmatch(chip) or chip in ('A12Z', 'M1', 'M2')))
        av1 = True if chip in AV1_CHIPS | {'M3', 'M4', 'M5'} else False if old else None
        # Apple documents BC exceptions for individual Apple7/8 GPUs on iPadOS.
        bc = (True if chip in BC_TEXTURE_CHIPS | {'M3', 'M4', 'M5'} else
              False if old and chip not in {'A14', 'A15', 'A16', 'M1', 'M2'} else None)
        fast = (name.startswith('iPad Pro') and first >= '2017-06-13') if first <= '2026-11-30' else None
        # Apple iPad Compare: base 10th-gen/A16 vs Air and Pro on shared standard/scaled modes.
        p3 = None
        if name in ('iPad (10th generation)', 'iPad (A16)'):
            p3 = False
        elif ((name.startswith('iPad Air') and chip in ('A14', 'M1', 'M2', 'M3', 'M4')) or
              (name.startswith('iPad Pro') and chip in ('A12X', 'A12Z', 'M1', 'M2', 'M4', 'M5'))):
            p3 = True
        profiles[name] = dict(displays=sorted(modes), released=first, ios=[minimum, last], chip=chip,
                              av1=av1, bc=bc, fast=fast, p3=p3, subgroups=metal3_subgroups(chip))
        if name in IPAD_MIN_IOS_MINOR:
            profiles[name]['minIOSMinor'] = IPAD_MIN_IOS_MINOR[name]

    known = {'iPad (A16)': (820, 1180), 'iPad Air 11-inch (M3)': (820, 1180),
             'iPad Pro 11-inch (M4)': (834, 1210), 'iPad mini (A17 Pro)': (744, 1133)}
    if len(profiles) < 40 or any((*size, 2, 'standard') not in profiles.get(name, {}).get('displays', [])
                                 for name, size in known.items()):
        raise ValueError('iPad profile completeness/display check failed')
    return profiles


def mac_displays(line, model, chip):
    # CSS display modes (not a browser viewport). Default sizes and scaled modes from
    # https://doesitfit.lol/devices/macbook and native panel specs from Apple Support.
    size = re.search(r'\b(13|14|15|16)-inch\b', model)
    inches = int(size[1]) if size else None
    if line == 'MacBook Air':
        if chip == 'M1':
            return [(1280, 800), (1440, 900), (1680, 1050)]
        if chip in ('M2', 'M3', 'M4', 'M5'):
            return ([(1024, 663), (1280, 828), (1440, 932), (1710, 1107), (1920, 1243)] if inches == 15
                    else [(1024, 665), (1280, 832), (1470, 956), (1710, 1112)])
    if line == 'MacBook Pro':
        if 'PROLED XDR' in model and chip in ('M5 Pro', 'M5 Max'):
            # Apple tech specs 148301 and 148302.
            return [(1512, 993)] if inches == 14 else [(1736, 1133)] if inches == 16 else []
        if inches == 13 and chip in ('M1', 'M2'):
            return [(1280, 800), (1440, 900), (1680, 1050)]
        if inches == 14 and chip == 'M6':  # Apple tech specs 148300.
            return [(1512, 982)]
        if re.fullmatch(r'M[1-5](?: Pro| Max)?', chip):
            if inches == 14:
                return [(1024, 665), (1147, 745), (1352, 878), (1512, 982), (1800, 1169)]
            if inches == 16:
                return [(1168, 755), (1312, 848), (1496, 967), (1728, 1117), (2056, 1329)]
    if line == 'MacBook Neo' and chip == 'A18 Pro':
        return [(1204, 753), (1408, 881)]
    if line == 'iMac' and '24-inch' in model and chip in ('M1', 'M3', 'M4', 'M6'):
        return [(2240, 1260)]
    return []


def mac_page(devices):
    profiles = {}
    for item in devices:
        line, chip = item['type'], item.get('soc')
        if (line not in ('MacBook', 'MacBook Air', 'MacBook Pro', 'MacBook Neo', 'Mac mini', 'Mac Pro', 'Mac Studio', 'iMac')
                or not (chip and re.fullmatch(r'[AM]\d{1,2}(?: Pro| Max| Ultra)?', chip))
                or not item.get('identifier') or not item.get('released')):
            continue
        name = re.sub(r', (?:Two|Four) Ports\)', ')', item['name'])
        name = re.sub(r'\b\d+-core (?=M\d)', '', name)
        metal, av1 = MAC_GPU.get(chip.split()[0], (None, None)) if chip in MAC_MAX_CPU else (None, None)
        profiles[name] = dict(chip=chip, line=line, chassis='laptop' if line.startswith('MacBook') else 'desktop',
                              displays=[list(mode) for mode in mac_displays(line, name, chip)],
                              cpuMax=MAC_MAX_CPU.get(chip), metal=metal, av1=av1)
    if (len(profiles) < 40 or profiles.get('Mac Studio (M1 Ultra)', {}).get('chip') != 'M1 Ultra' or
            [1470, 956] not in profiles.get('MacBook Air (13-inch, M4, 2025)', {}).get('displays', [])):
        raise ValueError('Mac profile completeness/chip check failed')
    return profiles
