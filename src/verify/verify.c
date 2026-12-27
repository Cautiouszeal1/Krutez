/* Krutez verifier: Bitcoin checks that run in the visitor's browser as WebAssembly.
 * It needs nothing from the Krutez server except public raw data, so a visitor can confirm for themselves:
 *   - a block header really has the proof of work its hash claims (hash <= target from "bits")
 *   - a raw transaction really has the txid it is listed under (and its wtxid for SegWit)
 *   - a list of txids really hashes up to the merkle root in the block header
 * Built with: clang --target=wasm32 -O2 -nostdlib (see build.sh). No libc, no allocation. */
typedef unsigned int u32; typedef unsigned char u8; typedef unsigned long long u64;

#define BUF (4u << 20)               /* 4 MiB input buffer, enough for a large transaction or ~65,000 txids */
static u8 in_buf[BUF];
static u8 out_buf[64];
u8 *input(void) { return in_buf; }
u8 *output(void) { return out_buf; }
u32 capacity(void) { return BUF; }

/* ---- SHA-256 (FIPS 180-4), streaming ---- */
static const u32 K[64] = {
 0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,
 0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
 0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,
 0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
 0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,
 0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2};
typedef struct { u32 h[8]; u8 b[64]; u32 n; u64 len; } S;
#define R(x,c) (((x) >> (c)) | ((x) << (32 - (c))))
static void blk(S *s, const u8 *p) {
  u32 w[64], a, b, c, d, e, f, g, h, i;
  for (i = 0; i < 16; i++) w[i] = (u32)p[i*4] << 24 | (u32)p[i*4+1] << 16 | (u32)p[i*4+2] << 8 | p[i*4+3];
  for (; i < 64; i++) w[i] = w[i-16] + (R(w[i-15],7) ^ R(w[i-15],18) ^ (w[i-15] >> 3)) + w[i-7] + (R(w[i-2],17) ^ R(w[i-2],19) ^ (w[i-2] >> 10));
  a=s->h[0];b=s->h[1];c=s->h[2];d=s->h[3];e=s->h[4];f=s->h[5];g=s->h[6];h=s->h[7];
  for (i = 0; i < 64; i++) {
    u32 t1 = h + (R(e,6) ^ R(e,11) ^ R(e,25)) + ((e & f) ^ (~e & g)) + K[i] + w[i];
    u32 t2 = (R(a,2) ^ R(a,13) ^ R(a,22)) + ((a & b) ^ (a & c) ^ (b & c));
    h=g;g=f;f=e;e=d+t1;d=c;c=b;b=a;a=t1+t2;
  }
  s->h[0]+=a;s->h[1]+=b;s->h[2]+=c;s->h[3]+=d;s->h[4]+=e;s->h[5]+=f;s->h[6]+=g;s->h[7]+=h;
}
static void init(S *s) { static const u32 I[8] = {0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19}; for (int i=0;i<8;i++) s->h[i]=I[i]; s->n=0; s->len=0; }
static void upd(S *s, const u8 *p, u32 n) { s->len += n; while (n) { s->b[s->n++] = *p++; n--; if (s->n == 64) { blk(s, s->b); s->n = 0; } } }
static void fin(S *s, u8 *o) {
  u64 bits = s->len * 8; u8 z = 0x80; upd(s, &z, 1); z = 0; while (s->n != 56) upd(s, &z, 1);
  for (int i = 7; i >= 0; i--) { u8 c = (u8)(bits >> (i*8)); upd(s, &c, 1); }
  for (int i = 0; i < 8; i++) { o[i*4]=(u8)(s->h[i]>>24); o[i*4+1]=(u8)(s->h[i]>>16); o[i*4+2]=(u8)(s->h[i]>>8); o[i*4+3]=(u8)s->h[i]; }
}
static void dbl(S *s, u8 *o) { u8 t[32]; fin(s, t); init(s); upd(s, t, 32); fin(s, o); }

/* sha256d of the first n input bytes, into output[0..31] (internal byte order). */
void sha256d(u32 n) { S s; init(&s); upd(&s, in_buf, n); dbl(&s, out_buf); }
/* single sha256, for the tests */
void sha256(u32 n) { S s; init(&s); upd(&s, in_buf, n); fin(&s, out_buf); }

/* ---- proof of work ----
 * input[0..79] = block header. output[0..31] = header hash (internal order), output[32..63] = target (internal order).
 * Returns 1 if hash <= target, 0 if not, -1 if bits are invalid. */
int header(void) {
  S s; init(&s); upd(&s, in_buf, 80); dbl(&s, out_buf);
  u32 bits = (u32)in_buf[72] | (u32)in_buf[73] << 8 | (u32)in_buf[74] << 16 | (u32)in_buf[75] << 24;
  u32 exp = bits >> 24, man = bits & 0x007fffff;
  for (int i = 0; i < 32; i++) out_buf[32+i] = 0;
  if ((bits & 0x00800000) || man == 0 || exp > 32) return -1;
  /* target = man * 256^(exp-3), little-endian into out_buf[32..] */
  for (int k = 0; k < 3; k++) { int pos = (int)exp - 3 + k; u8 v = (u8)(man >> (8*k)); if (pos >= 0 && pos < 32) out_buf[32+pos] = v; else if (pos < 0) { /* shifted out */ } }
  if (exp < 3) { u32 m = man >> (8*(3-exp)); for (int i=0;i<32;i++) out_buf[32+i]=0; out_buf[32]=(u8)m; out_buf[33]=(u8)(m>>8); out_buf[34]=(u8)(m>>16); }
  for (int i = 31; i >= 0; i--) { if (out_buf[i] < out_buf[32+i]) return 1; if (out_buf[i] > out_buf[32+i]) return 0; }
  return 1;
}

/* ---- transactions ---- */
static u32 pos, end; static int bad;
static u64 varint(void) {
  if (pos >= end) { bad = 1; return 0; }
  u8 c = in_buf[pos++]; u32 k = c < 0xfd ? 0 : c == 0xfd ? 2 : c == 0xfe ? 4 : 8;
  if (!k) return c;
  if (pos + k > end) { bad = 1; return 0; }
  u64 v = 0; for (u32 i = 0; i < k; i++) v |= (u64)in_buf[pos+i] << (8*i); pos += k; return v;
}
static void skip(u64 n) { if (n > end - pos) { bad = 1; pos = end; } else pos += (u32)n; }
/* input[0..n-1] = raw transaction. output[0..31] = txid, output[32..63] = wtxid (internal order).
 * Returns 1 SegWit, 0 legacy, -1 if the bytes are not a whole transaction. */
int tx(u32 n) {
  if (n < 10 || n > BUF) return -1;
  pos = 4; end = n; bad = 0;
  int sw = in_buf[4] == 0 && in_buf[5] == 1;
  if (sw) pos = 6;
  u32 body = pos;
  u64 ins = varint(); if (bad || ins == 0 || ins > 100000) return -1;
  for (u64 i = 0; i < ins && !bad; i++) { skip(36); skip(varint()); skip(4); }
  u64 outs = varint(); if (bad || outs > 100000) return -1;
  for (u64 i = 0; i < outs && !bad; i++) { skip(8); skip(varint()); }
  u32 bodyEnd = pos;
  if (sw) for (u64 i = 0; i < ins && !bad; i++) { u64 items = varint(); if (items > 10000) return -1; for (u64 j = 0; j < items && !bad; j++) skip(varint()); }
  skip(4);
  if (bad || pos != end) return -1;
  S s; init(&s); upd(&s, in_buf, 4); upd(&s, in_buf + body, bodyEnd - body); upd(&s, in_buf + end - 4, 4); dbl(&s, out_buf);
  init(&s); upd(&s, in_buf, n); dbl(&s, out_buf + 32);
  return sw;
}

/* ---- merkle root ----
 * input = count txids, 32 bytes each, internal order. Builds the tree in place (odd levels repeat the last hash).
 * output[0..31] = root. Returns count, or -1. */
int merkle(u32 count) {
  if (count == 0 || count * 32 > BUF - 32) return -1;
  u32 n = count;
  while (n > 1) {
    if (n & 1) { for (int i = 0; i < 32; i++) in_buf[n*32+i] = in_buf[(n-1)*32+i]; n++; }
    for (u32 i = 0; i < n / 2; i++) { S s; init(&s); upd(&s, in_buf + i*64, 64); dbl(&s, in_buf + i*32); }
    n /= 2;
  }
  for (int i = 0; i < 32; i++) out_buf[i] = in_buf[i];
  return (int)count;
}
