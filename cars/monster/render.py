# SPDX-License-Identifier: GPL-3.0-only
"""Render OpenBeam menu photographs locally with Chromium."""
import base64
import subprocess
import tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[2]
with tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw:
    page_path = Path(tmp) / 'preview.html'
    subprocess.run(['node', 'bundle.js', 'cars/monster/preview.js', str(page_path)],
                   cwd=root, check=True)
    browser = pw.chromium.launch(args=['--use-gl=angle', '--use-angle=swiftshader',
                                       '--enable-unsafe-swiftshader', '--enable-webgl'])
    page = browser.new_page(viewport={'width': 1200, 'height': 706})
    page.goto(page_path.as_uri())
    page.locator('#mapin').set_input_files(root / 'example/Slate_Pass.zip')

    def render(name, **options):
        url = page.evaluate('opts => window.captureCar(opts)', options)
        assert url.startswith('data:image/jpeg;base64,')
        (root / 'art' / (name + '.jpg')).write_bytes(base64.b64decode(url.split(',')[1]))

    for name, colour in [('hero', 0xc41729), ('blue', 0x1258d4),
                         ('white', 0xe6eaee), ('orange', 0xff7009)]:
        render(name, w=1440, h=810, az=.81, el=.16, zoom=1.06, lift=.23,
               offset=.15, paint=colour, lights=False)
    render('mountain', w=1728, h=975, az=3.37, el=-.081, lift=1.96, offset=-.399,
           slate=True, zoom=1.13, paint=0xf65304, lights=True)
    browser.close()
