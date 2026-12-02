"""Serve the Devicor demo on loopback without caching working-tree files."""
import argparse
import re
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
DEMO_FILES = {'index.html', 'devicor.js', 'catalog-store.js', 'desktop.js', 'iphone-estimate.js', 'iphone-classic.js', 'signals.js'}
CATALOG = re.compile(r'catalog/(?:apple|mac|ipad|iphone|android-[0-3][0-9a-f])\.json')


class PreviewHandler(SimpleHTTPRequestHandler):
    def send_head(self):
        path = self.path.partition('?')[0]
        name = 'index.html' if path == '/' else path[1:]
        if not path.startswith('/') or (name not in DEMO_FILES and not CATALOG.fullmatch(name)):
            self.send_error(404)
            return None
        target = ROOT / name
        if target.is_symlink() or target.parent.is_symlink() or not target.is_file():
            self.send_error(404)
            return None
        # A browser can still send a validator from an older local preview.
        del self.headers['If-Modified-Since']
        return super().send_head()

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--port', type=int, default=48832)
    handler = partial(PreviewHandler, directory=ROOT)
    with ThreadingHTTPServer(('127.0.0.1', parser.parse_args().port), handler) as server:
        print(f'Devicor preview: http://127.0.0.1:{server.server_port}/', flush=True)
        server.serve_forever()
