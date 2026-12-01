"""Build the static Devicor catalog. Python 3 standard library only."""
import argparse
import csv
import io
import json
import re
import tempfile
import time
from collections import defaultdict
from pathlib import Path
from urllib.request import Request, urlopen
from computer_profiles import IPAD_ORDER, ipad_page, mac_page
from iphone_profiles import DISPLAYS, MODEL_ORDER, iphone_page


GOOGLE = 'https://storage.googleapis.com/play_public/supported_devices.csv'
APPLEDB = 'https://api.appledb.dev/device/main.json'
DEFAULT_DIR = Path(__file__).resolve().parents[1] / 'catalog'

# Brand-qualified tablet lines verified against manufacturer product/support pages (see README).
# Google Play itself lists model names, not form factors. Never infer a type for the rest of the feed.
ANDROID_TABLETS = {
    'samsung': re.compile(r'(?:samsung )?galaxy tab\b'),
    'huawei': re.compile(r'(?:huawei )?(?:mediapad|matepad)\b'),
    'asus': re.compile(r'(?:asus )?memo pad\b'),
    'google': re.compile(r'pixel (?:tablet|c)$'),
    'walton': re.compile(r'walpad 8g(?: pro)?$'),
}


def download(url, limit):
    with urlopen(Request(url, headers={'User-Agent': 'Devicor-Catalog/1'}), timeout=30) as res:
        data = res.read(limit + 1)
    if len(data) > limit:
        raise ValueError(f'Source exceeds size limit: {url}')
    return data


def android_part(key):
    # FNV-1a over UTF-8; the browser uses the same 64-way partition.
    h = 2166136261
    for b in key.encode('utf-8'):
        h = ((h ^ b) * 16777619) & 0xffffffff
    return f'android-{h % 64:02x}'


def android_pages(raw):
    rows = csv.reader(io.StringIO(raw.decode('utf-16le').lstrip('\ufeff'), newline=''))
    if next(rows) != ['Retail Branding', 'Marketing Name', 'Device', 'Model']:
        raise ValueError('Unexpected Google Play CSV format')
    pages = {f'android-{n:02x}': defaultdict(set) for n in range(64)}
    by_device = defaultdict(lambda: defaultdict(set))
    for brand, name, device, model in rows:
        key = ' '.join(model.split()).lower()
        if key and name.strip() and brand.strip():
            pair = (brand.strip(), name.strip())
            pages[android_part(key)][key].add(pair)
            by_device[key][' '.join(device.split()).lower()].add(pair)
    # Keep compound keys in the model's page, and only when Device adds information.
    for key, groups in by_device.items():
        page = pages[android_part(key)]
        for device, subset in groups.items():
            if device and subset != page[key]:
                page[key + '\0' + device] = subset
    return pages


def android_model_types(entries):
    # Key by the selected brand/model pair, not by an OEM code that several devices can share.
    types = {}
    for brand, model in {tuple(pair) for pairs in entries.values() for pair in pairs}:
        tablet = ANDROID_TABLETS.get(brand.lower())
        if tablet and tablet.match(' '.join(model.lower().split())):
            types[brand + '\0' + model] = 'tablet'
    return types


def apple_page(devices):
    entries = defaultdict(set)
    for item in devices:
        ids = [s.lower() for s in item['identifier'] if re.fullmatch(
            r'(?:iPhone|iPad|iPod|Mac(?:Book(?:Pro|Air)?|mini|Pro|Studio)?|iMac(?:Pro)?|AppleTV|Watch|RealityDevice)\d+,\d+', s)]
        if not ids or not item.get('released'):
            continue
        keys = ids + [s.lower() for s in item['model'] if re.fullmatch(r'A\d{4}', s)]
        for key in keys:
            entries[key].add(('Apple', item['name']))
    return entries


def build():
    pages = android_pages(download(GOOGLE, 24_000_000))
    devices = json.loads(download(APPLEDB, 16_000_000))
    apple = apple_page(devices)

    # Catch empty/truncated feeds and upstream column/unit changes before publication.
    if (sum(map(len, pages.values())) < 30_000 or
            ('Samsung', 'Galaxy S23 Ultra') not in pages[android_part('sm-s918b')]['sm-s918b'] or
            ('Huawei', 'Huawei MediaPad T5') not in pages[android_part('ags2-l09')]['ags2-l09'] or
            ('Walton', 'WALPAD 8G') not in pages[android_part('walpad_8g')]['walpad_8g'] or
            ('Apple', 'iPhone 14 Pro') not in apple['iphone15,2'] or
            ('Apple', 'iPhone 14 Pro') not in apple['a2890'] or
            ('AOC', 'M10c') not in pages[android_part('m10')]['m10\0m10c'] or len(apple) < 700):
        raise ValueError('Source completeness/known-device check failed')
    pages['apple'] = apple
    display_html = download(DISPLAYS, 4_000_000).decode('utf-8')
    pages['iphone'] = iphone_page(devices, display_html)
    pages['ipad'] = ipad_page(devices, display_html)
    pages['mac'] = mac_page(devices)
    return pages


def publish(pages, directory):
    directory.mkdir(parents=True, exist_ok=True)
    changed = 0
    # Only publish after all sources and all pages pass. Each lookup uses one file.
    with tempfile.TemporaryDirectory(dir=directory) as work:
        for part, entries in pages.items():
            target = directory / (part + '.json')
            if part in ('iphone', 'ipad'):
                # Normalize tuples for comparison against the previous JSON revision.
                entries = {name: {**profile, 'displays': [list(mode) for mode in profile['displays']]}
                           for name, profile in entries.items()}
            elif part != 'mac':
                entries = {k: [list(pair) for pair in sorted(v)] for k, v in entries.items()}
            prev = json.loads(target.read_text('utf-8')) if target.exists() else None
            doc = dict(schema=1, part=part, entries=entries)
            if part in ('iphone', 'ipad'):
                order = MODEL_ORDER if part == 'iphone' else IPAD_ORDER
                doc['salesOrder'] = [name for name in order if name in entries]
            elif part.startswith('android-'):
                # Keep the original pairs readable by older detector versions.
                doc['modelTypes'] = android_model_types(entries)
            if prev and all(prev.get(k) == v for k, v in doc.items()):
                continue
            if prev:
                old_keys = prev['entries'].keys()
                if part == 'apple':  # v1 screen signatures deliberately retired in v2
                    old_keys = {k for k in old_keys if not k.startswith(('iphone:', 'ipad:'))}
                if (part == 'iphone' and old_keys - entries.keys()) or len(old_keys - entries.keys()) > len(old_keys) * 0.05:
                    raise ValueError(f'Unexpected loss of entries from {part}; inspect feeds')
            doc['revision'] = max(int(time.time()), prev['revision'] + 1 if prev else 1)
            text = json.dumps(doc, ensure_ascii=False, separators=(',', ':'), sort_keys=True) + '\n'
            if len(text.encode('utf-8')) > 512 * 1024:
                raise ValueError(f'Page too large: {part}')
            (Path(work) / target.name).write_text(text, 'utf-8')
            changed += 1
        for page in Path(work).iterdir():
            page.replace(directory / page.name)
    print(f'{len(pages)} pages, {sum(map(len, pages.values()))} lookup keys, {changed} pages updated')


if __name__ == '__main__':
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('--out', type=Path, default=DEFAULT_DIR)
    publish(build(), cli.parse_args().out)
