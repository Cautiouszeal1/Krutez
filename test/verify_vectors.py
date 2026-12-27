"""Independent reference for the Krutez WebAssembly verifier (src/verify/verify.c).

Written separately in Python with hashlib, so a mistake in the C code can't hide in both.
Writes vectors/verify.json: each case has its input and the answer Python worked out.
Real mainnet data is used where it is well known (the genesis block), and random but
correctly built SegWit and legacy transactions for the rest.
Run: python3 verify_vectors.py
"""
import hashlib, json, os, random, struct

def d(b): return hashlib.sha256(hashlib.sha256(b).digest()).digest()
def vi(n):
    if n < 0xfd: return bytes([n])
    if n <= 0xffff: return b'\xfd' + struct.pack('<H', n)
    if n <= 0xffffffff: return b'\xfe' + struct.pack('<I', n)
    return b'\xff' + struct.pack('<Q', n)

rng = random.Random(21)
rb = lambda n: bytes(rng.getrandbits(8) for _ in range(n))
cases = {'sha256': [], 'header': [], 'tx': [], 'merkle': []}

# SHA-256 at lengths around block edges.
for n in [0, 1, 3, 55, 56, 63, 64, 65, 119, 120, 128, 1000, 70000]:
    b = rb(n)
    cases['sha256'].append({'hex': b.hex(), 'sha256': hashlib.sha256(b).hexdigest(), 'sha256d': d(b).hex()})

# Real genesis block header and its well-known hash.
GH = bytes.fromhex('0100000000000000000000000000000000000000000000000000000000000000000000003ba3edfd7a7b12b27ac72c3e67768f617fc81bc3888a51323a9fb8aa4b1e5e4a29ab5f49ffff001d1dac2b7c')
assert d(GH)[::-1].hex() == '000000000019d6689c085ae165831e934ff763ae46a2a6c172b3f1b60a8ce26f'

def target(bits):
    e, m = bits >> 24, bits & 0x7fffff
    return m >> (8 * (3 - e)) if e <= 3 else m << (8 * (e - 3))

def head(h):
    bits = struct.unpack('<I', h[72:76])[0]
    hv = int.from_bytes(d(h), 'little')
    return {'hex': h.hex(), 'hash': d(h)[::-1].hex(), 'target': target(bits).to_bytes(32, 'big').hex(), 'valid': hv <= target(bits)}

cases['header'].append(head(GH))
# Real mainnet block 981807 (mined by F2Pool, December 2026).
B981807 = bytes.fromhex('00601c27d8efa5d52800f3428cb1be0e6e851d58fa909141bd3c010000000000000000004e2efe948c9b2291899bc486cddc6dc73b4aadafc8ca09e599e682a85a30387b99bc306bda380217dd3887b9')
assert d(B981807)[::-1].hex() == '000000000000000000016cbc8396f7d6d8a19e10e96a839afd2d62475394b71c' and head(B981807)['valid']
cases['header'].append(head(B981807))
bad = bytearray(GH); bad[76] ^= 1  # a different nonce no longer meets the target
cases['header'].append(head(bytes(bad)))
for bits in [0x1d00ffff, 0x17053894, 0x1b0404cb, 0x207fffff, 0x03123456, 0x02008000]:
    h = rb(72) + struct.pack('<I', bits) + rb(4)
    cases['header'].append(head(h))
# An easy regtest target: search for a nonce that passes, so a valid case is not just the genesis block.
for nonce in range(100000):
    h = rb(0) + GH[:72] + struct.pack('<I', 0x207fffff) + struct.pack('<I', nonce)
    if head(h)['valid']: cases['header'].append(head(h)); break

# Real genesis coinbase transaction; its txid is the genesis merkle root.
GT = bytes.fromhex('01000000010000000000000000000000000000000000000000000000000000000000000000ffffffff4d04ffff001d0104455468652054696d65732030332f4a616e2f32303039204368616e63656c6c6f72206f6e206272696e6b206f66207365636f6e64206261696c6f757420666f722062616e6b73ffffffff0100f2052a01000000434104678afdb0fe5548271967f1a67130b7105cd6a828e03909a67962e0ea1f61deb649f6bc3f4cef38c4f35504e51ec112de5c384df7ba0b8d578a4c702b6bf11d5fac00000000')
assert d(GT)[::-1].hex() == '4a5e1e4baab89f3a32518a88c31bc87f618f76673e2cc77ab2127b7afdeda33b'
cases['tx'].append({'hex': GT.hex(), 'txid': d(GT)[::-1].hex(), 'wtxid': d(GT)[::-1].hex(), 'segwit': False})
# A real mainnet SegWit transaction from December 2026.
RT = bytes.fromhex('0200000000010134bb41ede327f68bf5960c1ef749f6e0297553c826264798be6f690730f54fdc8b06000000fdffffff0244030000000000001600148970faa5d43e609939fbfb45f874a4634ee03a120000000000000000076a5d041401140002483045022100ca999175905b462830403373ad5b374ee4c08921e2745515873e0a922ff6c6e4022007b904f7264f0a3d01dc91c037391b480274abf1211496b78d1f957f4e8cc203012103561dc39e5bef05d6b5ac50e94ba3aec85405e30818d699a7b1cacd8c32466efa00000000')
RL = RT[:4] + RT[6:-4-(1+1+72+1+33)] + RT[-4:]   # without the marker, flag and the one witness (2 items: 72 and 33 bytes)
assert d(RL)[::-1].hex() == 'b79bf5f2be7df32c78d1eea6f983c070a641e19c7f5011e502d3386f9745d9d9'
cases['tx'].append({'hex': RT.hex(), 'txid': d(RL)[::-1].hex(), 'wtxid': d(RT)[::-1].hex(), 'segwit': True})

def build(segwit, nin, nout, big=False):
    ver = struct.pack('<I', rng.choice([1, 2]))
    ins = b''.join(rb(32) + struct.pack('<I', rng.randrange(5)) + vi(k) + rb(k) + rb(4) for k in [rng.choice([0, 23, 107, 300 if big else 1]) for _ in range(nin)])
    outs = b''.join(struct.pack('<Q', rng.randrange(2**40)) + vi(k) + rb(k) for k in [rng.choice([22, 25, 34, 300 if big else 23]) for _ in range(nout)])
    body = vi(nin) + ins + vi(nout) + outs
    lock = rb(4)
    legacy = ver + body + lock
    if not segwit: return legacy, legacy
    wit = b''
    for _ in range(nin):
        items = [rb(rng.choice([0, 33, 72, 300 if big else 64])) for _ in range(rng.choice([0, 1, 2, 4]))]
        wit += vi(len(items)) + b''.join(vi(len(x)) + x for x in items)
    return ver + b'\x00\x01' + body + wit + lock, legacy

for segwit, nin, nout, big in [(True, 1, 2, False), (True, 3, 1, False), (False, 2, 3, False), (True, 300, 260, True), (False, 1, 1, False)]:
    raw, legacy = build(segwit, nin, nout, big)
    cases['tx'].append({'hex': raw.hex(), 'txid': d(legacy)[::-1].hex(), 'wtxid': d(raw)[::-1].hex(), 'segwit': segwit})
cases['tx'].append({'hex': raw.hex()[:-2], 'error': True})          # cut short
cases['tx'].append({'hex': raw.hex() + '00', 'error': True})        # extra byte

def merkle(ids):
    level = [bytes.fromhex(x)[::-1] for x in ids]
    while len(level) > 1:
        if len(level) % 2: level.append(level[-1])
        level = [d(level[i] + level[i + 1]) for i in range(0, len(level), 2)]
    return level[0][::-1].hex()

assert merkle(['4a5e1e4baab89f3a32518a88c31bc87f618f76673e2cc77ab2127b7afdeda33b']) == '4a5e1e4baab89f3a32518a88c31bc87f618f76673e2cc77ab2127b7afdeda33b'
for n in [1, 2, 3, 5, 7, 8, 13, 100, 2501]:
    ids = [rb(32).hex() for _ in range(n)]
    cases['merkle'].append({'txids': ids, 'root': merkle(ids)})

out = os.path.join(os.path.dirname(__file__), 'vectors', 'verify.json')
json.dump(cases, open(out, 'w'))
print('wrote', out, {k: len(v) for k, v in cases.items()})
