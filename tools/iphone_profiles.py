"""Join iPhone display modes to AppleDB products for the browser estimator."""
import re
from collections import defaultdict
from html.parser import HTMLParser


DISPLAYS = 'https://www.ios-resolution.com/'
# Major-version launch boundaries, cross-checked against https://iosref.com/ios.
IOS_RELEASES = [
    ('2007-06-29', 1), ('2008-07-11', 2), ('2009-06-17', 3), ('2010-06-21', 4),
    ('2011-10-12', 5), ('2012-09-19', 6), ('2013-09-18', 7), ('2014-09-17', 8),
    ('2015-09-16', 9), ('2016-09-13', 10), ('2017-09-19', 11), ('2018-09-17', 12),
    ('2019-09-19', 13), ('2020-09-16', 14), ('2021-09-20', 15), ('2022-09-12', 16),
    ('2023-09-18', 17), ('2024-09-16', 18), ('2025-09-15', 26), ('2026-09-14', 27),
]
LAST_IOS = {
    3: ['iPhone (1st generation)'], 4: ['iPhone 3G'], 6: ['iPhone 3GS'], 7: ['iPhone 4'],
    9: ['iPhone 4S'], 10: ['iPhone 5', 'iPhone 5c'], 12: ['iPhone 5s', 'iPhone 6', 'iPhone 6 Plus'],
    15: ['iPhone 6s', 'iPhone 6s Plus', 'iPhone SE (1st generation)', 'iPhone 7', 'iPhone 7 Plus'],
    16: ['iPhone 8', 'iPhone 8 Plus', 'iPhone X'], 18: ['iPhone XS', 'iPhone XS Max', 'iPhone XR'],
}
# Launch firmware (IPSW), rounded down to the minor version Safari can report.
# https://api.ipsw.me/v4/device/iPhone17,5?type=ipsw (see also iPhone18,5, iPhone14,6 and iPhone19,4).
IPHONE_MIN_IOS_MINOR = {'iPhone SE (3rd generation)': 4, 'iPhone 16e': 3, 'iPhone 17e': 3, 'iPhone Duo': 1}
# Use only published hardware characteristics; do not infer future models from their names.
FAST_DISPLAY = {'iPhone 17', 'iPhone Air', 'iPhone Duo'} | {
    f'iPhone {n} Pro{size}' for n in range(13, 19) for size in ('', ' Max')
}
AV1_CHIPS = {'A17 Pro', 'A18', 'A18 Pro', 'A19', 'A19 Pro', 'A20 Pro'}
# Metal Feature Set Tables: BC textures on iOS require Apple9 or later.
BC_TEXTURE_CHIPS = {'A17 Pro', 'A18', 'A18 Pro', 'A19', 'A19 Pro'}
PRE_AV1_BC_CHIP = re.compile(r'A(?:[4-9]|1[0-6])X?|Samsung S5L\d+')
# WebKit gates WebGPU subgroups on Metal 3; Apple's Metal Feature Set Tables
# identify these chips. Unlisted silicon stays eligible.
METAL3_CHIPS = {'A14', 'A15', 'A16', 'A17 Pro', 'A18', 'A18 Pro', 'A19', 'A19 Pro',
                'M1', 'M2', 'M3', 'M4', 'M5'}
PRE_METAL3_CHIP = re.compile(r'A(?:[4-9]|1[0-3])[XZ]?|Samsung S5L\d+')
# Ordinal proxy from the 2026-10-26 week of TelemetryDeck's public iPhone survey CSV.
# Models outside its top ten aren't assigned a market share.
MODEL_ORDER = ['iPhone 13', 'iPhone 17 Pro', 'iPhone 17', 'iPhone 17 Pro Max', 'iPhone 15',
                'iPhone 16 Pro', 'iPhone 16', 'iPhone 16 Pro Max', 'iPhone 14', 'iPhone 15 Pro']


def metal3_subgroups(chip):
    if chip in METAL3_CHIPS:
        return True
    return False if chip and PRE_METAL3_CHIP.fullmatch(chip) else None


def product_name(name):
    if name in ('iPhone', 'iPhone 1st gen'):
        return 'iPhone (1st generation)'
    if name.startswith('iPhone Duo ('):
        return 'iPhone Duo'
    name = re.sub(r' (\d(?:st|nd|rd)) gen$', r' (\1 generation)', name)
    return re.sub(r' \((?:GSM|CDMA|China mainland|US|Global)[^)]*\)$', '', name)


class DisplayTable(HTMLParser):
    def __init__(self, family='iPhone'):
        super().__init__()
        self.family = family
        self.cells = self.cell = None
        self.modes = defaultdict(set)
        self.dates = {}

    def handle_starttag(self, tag, attrs):
        if tag == 'tr':
            self.cells = [] if dict(attrs).get('data-family') == self.family else None
        elif tag == 'td' and self.cells is not None:
            self.cell = []

    def handle_data(self, text):
        if self.cell is not None:
            self.cell.append(text)

    def handle_endtag(self, tag):
        if tag == 'td' and self.cell is not None:
            self.cells.append(''.join(self.cell).strip())
            self.cell = None
        elif tag == 'tr' and self.cells is not None:
            name, *cells = self.cells
            fields = dict(cell.split(':', 1) for cell in cells if ':' in cell)
            dpr = float(fields['Scale Factor'])
            key = product_name(name).casefold() if self.family == 'iPhone' else name
            modes = self.modes[key]
            self.dates[key] = fields.get('Release Date')
            modes.add((int(fields['Logical Width']), int(fields['Logical Height']), dpr, 'standard'))
            for field in ('Display Zoom', 'More Space'):
                if value := fields.get(field, '').strip():
                    size = re.fullmatch(r'(\d+)\s*[×x]\s*(\d+)', value)
                    if not size:
                        raise ValueError(f'Invalid display mode for {name}: {value}')
                    modes.add((*map(int, size.groups()), dpr, 'scaled'))
            self.cells = None


def iphone_page(devices, html):
    table = DisplayTable()
    table.feed(html)
    table.close()
    released = defaultdict(list)
    for item in devices:
        if item['type'] == 'iPhone' and item.get('released') and item.get('identifier'):
            released[product_name(item['name']).casefold()].append(item)

    profiles = {}
    for key, modes in table.modes.items():
        if key not in released:
            continue  # A display may be documented before the product is released.
        products = released[key]
        name = product_name(products[0]['name'])
        dates = [date for item in products for date in
                 ([item['released']] if isinstance(item['released'], str) else item['released'])]
        first = min(dates)
        chips = {item.get('soc') for item in products}
        chip = chips.pop() if len(chips) == 1 else None
        fallback_support = False if chip and PRE_AV1_BC_CHIP.fullmatch(chip) else None
        av1 = True if chip in AV1_CHIPS else fallback_support
        bc = True if chip in BC_TEXTURE_CHIPS else fallback_support
        # The release calendar gives a lower bound, even for models shipped after its last entry.
        minimum = max((version for date, version in IOS_RELEASES if date <= first), default=1)
        last = next((n for n, names in LAST_IOS.items() if name in names), None)
        fast = name in FAST_DISPLAY if first <= '2026-11-30' else None  # Specs reviewed through this date.
        profiles[name] = dict(displays=sorted(modes), released=first, ios=[minimum, last], chip=chip,
                              av1=av1, bc=bc, fast=fast, subgroups=metal3_subgroups(chip))
        if name in IPHONE_MIN_IOS_MINOR:
            profiles[name]['minIOSMinor'] = IPHONE_MIN_IOS_MINOR[name]

    if (len(profiles) < 50 or any((393, 852, 3, 'standard') not in profiles.get(name, {}).get('displays', [])
            for name in ('iPhone 14 Pro', 'iPhone 15', 'iPhone 15 Pro', 'iPhone 16'))):
        raise ValueError('iPhone profile completeness/display check failed')
    return profiles
