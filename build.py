"""Build the dependency-free classic JS embed and the offline preview."""
from pathlib import Path
import re
root = Path(__file__).resolve().parent
source = root / 'source'
parts = ['/*! mio-ripples · 澪的涟漪\n * Required Notice: Copyright 2026 YUMEC\n * License: https://polyformproject.org/licenses/noncommercial/1.0.0\n */\n(() => {\n"use strict";\n']
for file, names in [
    ('field', 'WaterField'),
    ('blooms', 'createBloom, floatBloom, paintBlooms'),
    ('optics', 'createPainter'),
    ('water', 'mount'),
]:
    code = (source / f'{file}.mjs').read_text(encoding='utf-8')
    code = re.sub(r'^import [^\n]+;\n', '', code, flags=re.M)
    code = re.sub(r'^export ', '', code, flags=re.M)
    lhs = '{' + names + '}'
    parts.append(f'\nconst {lhs} = (() => {{\n{code}\nreturn {lhs};\n}})();\n')
parts.extend([(source / 'embed.js').read_text(encoding='utf-8'), '})();\n'])
bundle = ''.join(parts)
(root / 'water-background.js').write_text(bundle, encoding='utf-8')
preview = """<!doctype html>
<html lang="zh-CN">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>澪的涟漪 · mio-ripples</title>
<style>html{background:#f5f8fc}body{margin:0;min-height:100vh}</style>
<body><script>""" + bundle.replace('</script', r'<\/script') + """</script></body>
</html>
"""
(root / 'preview.html').write_text(preview, encoding='utf-8')
