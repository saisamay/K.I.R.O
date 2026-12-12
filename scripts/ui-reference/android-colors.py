"""Sync Android chrome colors with the measured primitives in the WebView stylesheet."""
import argparse
from pathlib import Path
import re

root = Path(__file__).resolve().parents[2] / 'Android-App/app/src/main'
source = (root / 'assets/kiro-ui.css').read_text()
tokens = ('auth-canvas', 'auth-outline', 'chrome-edge', 'chrome-header', 'chrome-ink', 'chrome-bar', 'settings-field')
lines = ['<!-- Generated from kiro-ui.css by scripts/ui-reference/android-colors.py -->', '<resources>']
for token in tokens:
    value = re.search(r'--' + token + r':(#[\da-fA-F]{6});', source).group(1)
    lines.append(f'    <color name="kiro_{token.replace("-", "_")}">{value}</color>')
lines.append('</resources>')
result = '\n'.join(lines) + '\n'
destination = root / 'res/values/kiro_colors.xml'
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--check', action='store_true')
if parser.parse_args().check:
    if destination.read_text() != result:
        raise SystemExit('Android chrome colors differ from the measured primitives')
else:
    destination.write_text(result)
