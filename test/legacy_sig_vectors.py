# Makes legacy (BIP-137) signed-message vectors with a small, independent secp256k1 implementation,
# so the browser verifier (built on @noble/curves) is checked against different code.
import hashlib, base64, json, random
P = 2**256 - 2**32 - 977; N = 0xFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFEBAAEDCE6AF48A03BBFD25E8CD0364141
G = (0x79BE667EF9DCBBAC55A06295CE870B07029BFCDB2DCE28D959F2815B16F81798, 0x483ADA7726A3C4655DA4FBFC0E1108A8FD17B448A68554199C47D08FFB10D4B8)
def add(a, b):
    if a is None: return b
    if b is None: return a
    if a[0] == b[0] and (a[1] + b[1]) % P == 0: return None
    l = (3 * a[0] * a[0] * pow(2 * a[1], -1, P)) % P if a == b else ((b[1] - a[1]) * pow(b[0] - a[0], -1, P)) % P
    x = (l * l - a[0] - b[0]) % P; return (x, (l * (a[0] - x) - a[1]) % P)
def mul(k, p=G):
    r = None
    while k:
        if k & 1: r = add(r, p)
        p = add(p, p); k >>= 1
    return r
sha = lambda b: hashlib.sha256(b).digest()
def h160(b): return hashlib.new('ripemd160', sha(b)).digest()
def pub(p, comp): return (bytes([2 + (p[1] & 1)]) + p[0].to_bytes(32, 'big')) if comp else b'\x04' + p[0].to_bytes(32, 'big') + p[1].to_bytes(32, 'big')
B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'
def b58c(b):
    b = b + sha(sha(b))[:4]; n = int.from_bytes(b, 'big'); s = ''
    while n: n, r = divmod(n, 58); s = B58[r] + s
    return '1' * (len(b) - len(b.lstrip(b'\0'))) + s
CH = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l'
def pm(v):
    c = 1
    for x in v:
        t = c >> 25; c = ((c & 0x1ffffff) << 5) ^ x
        for i, g in enumerate([0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3]):
            if (t >> i) & 1: c ^= g
    return c
def bech(prog):
    d = [0]; acc = bits = 0
    for x in prog:
        acc = (acc << 8) | x; bits += 8
        while bits >= 5: bits -= 5; d.append((acc >> bits) & 31)
    if bits: d.append((acc << (5 - bits)) & 31)
    hx = [ord(c) >> 5 for c in 'bc'] + [0] + [ord(c) & 31 for c in 'bc']
    m = pm(hx + d + [0] * 6) ^ 1
    return 'bc1' + ''.join(CH[x] for x in d + [(m >> 5 * (5 - i)) & 31 for i in range(6)])
def vs(b): return bytes([len(b)]) + b if len(b) < 253 else b'\xfd' + len(b).to_bytes(2, 'little') + b
def mhash(m): return sha(sha(vs(b'\x18Bitcoin Signed Message:\n') + vs(m.encode())))
def sign(d, m, header_base, comp):
    z = int.from_bytes(mhash(m), 'big'); Q = mul(d)
    while True:
        k = random.randrange(1, N); R = mul(k); r = R[0] % N; s = pow(k, -1, N) * (z + r * d) % N
        if r == 0 or s == 0: continue
        rec = (R[1] & 1) | (2 if R[0] >= N else 0)
        if s > N // 2: s = N - s; rec ^= 1
        return base64.b64encode(bytes([header_base + rec + (4 if comp and header_base == 27 else 0)]) + r.to_bytes(32, 'big') + s.to_bytes(32, 'big')).decode(), Q
random.seed(322)
out = []
for i in range(6):
    d = random.randrange(1, N); msg = ['Krutez', '', 'I own this address', 'héllo ✓ 日本', 'x' * 300, 'Line one\nLine two'][i]
    s, Q = sign(d, msg, 27, False); out.append({'kind': 'p2pkh-uncompressed', 'address': b58c(b'\0' + h160(pub(Q, False))), 'message': msg, 'signature': s})
    s, Q = sign(d, msg, 27, True); out.append({'kind': 'p2pkh', 'address': b58c(b'\0' + h160(pub(Q, True))), 'message': msg, 'signature': s})
    s, Q = sign(d, msg, 35, True); out.append({'kind': 'p2sh-p2wpkh', 'address': b58c(b'\5' + h160(b'\0\x14' + h160(pub(Q, True)))), 'message': msg, 'signature': s})
    s, Q = sign(d, msg, 39, True); out.append({'kind': 'p2wpkh', 'address': bech(h160(pub(Q, True))), 'message': msg, 'signature': s})
json.dump(out, open('test/vectors/legacy-signed.json', 'w'), indent=1, ensure_ascii=False)
print(len(out), 'legacy vectors')
