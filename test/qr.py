"""Checks the Krutez QR maker (qr.js) with an independent reader (OpenCV's QR decoder).
Each text is turned into a QR code by qr.js, drawn as an image, read back by OpenCV and compared.
Run: python3 qr.py  (needs Node and opencv-python)."""
import json, subprocess, os, sys
import numpy as np, cv2
here = os.path.dirname(os.path.abspath(__file__))
texts = [
  'bitcoin:bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq',
  'bitcoin:bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq?amount=0.0015',
  'bitcoin:1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa?amount=12.5&label=Krutez%20invoice%2042',
  'bitcoin:bc1p5d7rjq7g6rdk2yhzks9smlaqtedr4dekq08ge8ztwac72sfr9rusxg3297?amount=0.00021&label=Coffee&message=Thanks%20for%20your%20order%20number%2012345',
  'https://krutez.com/explorer#/pay/bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq/0.0015',
  'A', 'Krutez', 'x' * 200, 'é ü ñ ₿',
]
js = "const Q=require(process.argv[1]);const t=JSON.parse(process.argv[2]);console.log(JSON.stringify(t.map(s=>{const q=Q.matrix(s);return{v:q.version,m:q.mask,rows:q.rows.map(r=>r.map(c=>c?1:0).join(''))}})))"
out = json.loads(subprocess.check_output(['node', '-e', js, os.path.join(here, '..', 'qr.js'), json.dumps(texts)]))
det = cv2.QRCodeDetector()
ok = bad = 0
versions = set()
for text, q in zip(texts, out):
    rows = q['rows']; n = len(rows); scale = 8; quiet = 4
    img = np.full(((n + quiet * 2) * scale,) * 2, 255, np.uint8)
    for y, r in enumerate(rows):
        for x, c in enumerate(r):
            if c == '1': img[(y + quiet) * scale:(y + quiet + 1) * scale, (x + quiet) * scale:(x + quiet + 1) * scale] = 0
    got, pts, _ = det.detectAndDecode(img)
    versions.add(q['v'])
    if got == text: ok += 1
    else: bad += 1; print('FAIL', repr(text[:60]), 'version', q['v'], 'mask', q['m'], 'read', repr(got[:60]))
try:
    subprocess.check_output(['node', '-e', "require(process.argv[1]).matrix('x'.repeat(500))", os.path.join(here, '..', 'qr.js')], stderr=subprocess.STDOUT); bad += 1; print('FAIL too long text was accepted')
except subprocess.CalledProcessError: ok += 1
print(f'qr: {ok} passed, {bad} failed (versions {sorted(versions)})')
sys.exit(1 if bad else 0)
