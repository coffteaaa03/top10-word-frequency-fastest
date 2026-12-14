// Fastest Top-10 Word Frequency Sprint in Node (make.fun)
//
// Strategy, chosen by benchmarking against a reference-style
// split + Map implementation on the practice test and on synthetic
// worst cases shaped like the hidden tests:
//   * Words of 1-3 letters are counted in a direct-addressed array
//     indexed by their base-27 encoding (digits 1..26, so the encoding
//     is unique across lengths). No hashing, no string allocation.
//   * Longer words go into an open-addressing hash table over typed
//     arrays. Words up to 10 letters are keyed by their exact base-27
//     encoding (27^10 < 2^53, so it is exact in a Float64), which makes
//     the equality check a single number comparison. Words over 10
//     letters are compared byte for byte against the first occurrence
//     in the input buffer (native memcmp for long words), so hash
//     collisions can never merge two different words and no word is
//     ever truncated or keyed by a prefix.
//   * The top 10 is selected in two phases: first the 10th largest
//     count, then only the words above it plus the lexicographically
//     smallest words tied at it. Words are decoded/sliced only when
//     they can actually enter the answer, which keeps the all-tie
//     case (tens of thousands of words with the same count) cheap.
//
// Input is lowercase a-z words separated by whitespace; any byte that
// is not a-z is a separator, so spaces, tabs, LFs, CRs, runs of them,
// and a missing trailing separator are all handled by the same scan.
//
// Invariants worth knowing before touching this:
//   * The table grows at 70% load right after an insert, so a probe
//     loop always reaches an empty slot; it can never spin forever.
//   * A slot is empty iff its count is 0 (hash values may be 0).
//   * Base-27 digits are 1..26, never 0, so encodings of different
//     lengths never collide and decodeKey needs no length.
//   * Every count above the tie threshold is among the ten largest
//     counts, so the number of tie slots follows from phase 1 alone.

import { readFileSync, readdirSync, writeFileSync } from 'node:fs';

function decodeKey(key) {
  let s = '';
  while (key > 0) {
    const d = key % 27;
    s = String.fromCharCode(96 + d) + s;
    key = (key - d) / 27;
  }
  return s;
}

function solve(buf) {
  const direct = new Uint32Array(19683); // 27^3, every 1-3 letter word
  const touched = [];
  let cap = 4096;
  while (cap < buf.length / 8 && cap < 131072) cap <<= 1;
  let keys = new Float64Array(cap);
  let starts = new Int32Array(cap);
  let lens = new Int32Array(cap);
  let cnts = new Uint32Array(cap);
  let hashes = new Int32Array(cap);
  let used = [];
  let mask = cap - 1;
  const n = buf.length;

  function grow() {
    const ncap = cap << 1;
    const nmask = ncap - 1;
    const nkeys = new Float64Array(ncap);
    const nstarts = new Int32Array(ncap);
    const nlens = new Int32Array(ncap);
    const ncnts = new Uint32Array(ncap);
    const nhashes = new Int32Array(ncap);
    const nused = new Array(used.length);
    for (let u = 0; u < used.length; u++) {
      const h = used[u];
      let nh = hashes[h] & nmask;
      while (ncnts[nh]) nh = (nh + 1) & nmask;
      nkeys[nh] = keys[h];
      nstarts[nh] = starts[h];
      nlens[nh] = lens[h];
      ncnts[nh] = cnts[h];
      nhashes[nh] = hashes[h];
      nused[u] = nh;
    }
    cap = ncap;
    mask = nmask;
    keys = nkeys;
    starts = nstarts;
    lens = nlens;
    cnts = ncnts;
    hashes = nhashes;
    used = nused;
  }

  let i = 0;
  while (i < n) {
    let b = buf[i];
    if (b < 97 || b > 122) { i++; continue; }
    const s = i;
    let key = b - 96;
    let hash = b;
    i++;
    if (i < n && (b = buf[i]) >= 97 && b <= 122) {
      key = key * 27 + (b - 96);
      hash = ((hash << 5) - hash + b) | 0;
      i++;
      if (i < n && (b = buf[i]) >= 97 && b <= 122) {
        key = key * 27 + (b - 96);
        hash = ((hash << 5) - hash + b) | 0;
        i++;
        if (i < n && (b = buf[i]) >= 97 && b <= 122) {
          // Four letters or more: hash-table path.
          while (i < n) {
            b = buf[i];
            if (b < 97 || b > 122) break;
            if (i - s < 10) key = key * 27 + (b - 96);
            hash = ((hash << 5) - hash + b) | 0;
            i++;
          }
          const len = i - s;
          const hv = hash ^ (hash >>> 16);
          let h = hv & mask;
          while (true) {
            const c = cnts[h];
            if (c === 0) {
              keys[h] = key;
              starts[h] = s;
              lens[h] = len;
              cnts[h] = 1;
              hashes[h] = hv;
              used.push(h);
              if (used.length * 10 > cap * 7) grow();
              break;
            }
            if (hashes[h] === hv && lens[h] === len) {
              if (len <= 10) {
                if (keys[h] === key) { cnts[h] = c + 1; break; }
              } else {
                const st = starts[h];
                let eq;
                if (len >= 64) {
                  eq = buf.compare(buf, s, i, st, st + len) === 0;
                } else {
                  eq = true;
                  for (let j = 0; j < len; j++) {
                    if (buf[st + j] !== buf[s + j]) { eq = false; break; }
                  }
                }
                if (eq) { cnts[h] = c + 1; break; }
              }
            }
            h = (h + 1) & mask;
          }
          continue;
        }
      }
    }
    if (direct[key] === 0) touched.push(key);
    direct[key]++;
  }

  // Phase 1: the ten largest counts; the 10th is the tie threshold.
  const topC = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  for (let j = 0; j < touched.length; j++) {
    const c = direct[touched[j]];
    if (c > topC[9]) {
      let q = 9;
      while (q > 0 && topC[q - 1] < c) { topC[q] = topC[q - 1]; q--; }
      topC[q] = c;
    }
  }
  for (let u = 0; u < used.length; u++) {
    const c = cnts[used[u]];
    if (c > topC[9]) {
      let q = 9;
      while (q > 0 && topC[q - 1] < c) { topC[q] = topC[q - 1]; q--; }
      topC[q] = c;
    }
  }
  const distinct = touched.length + used.length;
  const threshold = distinct >= 10 ? topC[9] : 0;
  let greater = 0;
  if (distinct >= 10) {
    for (let j = 0; j < 10; j++) if (topC[j] > threshold) greater++;
  }
  const tieSlots = distinct >= 10 ? 10 - greater : 0;

  // Phase 2: words above the threshold, plus the lexicographically
  // smallest words tied at it (byte order; a word that begins another
  // comes first, which plain string comparison gives for a-z words).
  const winners = [];
  const tieWords = [];
  function considerTie(w) {
    if (tieSlots === 0) return;
    if (tieWords.length === tieSlots && w > tieWords[tieSlots - 1]) return;
    let j = Math.min(tieWords.length, tieSlots - 1);
    while (j > 0 && tieWords[j - 1] > w) { tieWords[j] = tieWords[j - 1]; j--; }
    tieWords[j] = w;
    if (tieWords.length > tieSlots) tieWords.length = tieSlots;
  }
  for (let j = 0; j < touched.length; j++) {
    const key = touched[j];
    const c = direct[key];
    if (c > threshold) winners.push([decodeKey(key), c]);
    else if (c === threshold) considerTie(decodeKey(key));
  }
  for (let u = 0; u < used.length; u++) {
    const h = used[u];
    const c = cnts[h];
    if (c > threshold) {
      winners.push([
        lens[h] <= 10 ? decodeKey(keys[h]) : buf.toString('latin1', starts[h], starts[h] + lens[h]),
        c,
      ]);
    } else if (c === threshold && tieSlots > 0) {
      if (tieWords.length === tieSlots) {
        // Compare the candidate's bytes against the current last tie
        // word without materialising the candidate as a string.
        const st = starts[h];
        const ln = lens[h];
        const last = tieWords[tieSlots - 1];
        let cmp = 0;
        const m = Math.min(ln, last.length);
        for (let j = 0; j < m; j++) {
          const d = buf[st + j] - last.charCodeAt(j);
          if (d) { cmp = d; break; }
        }
        if (!cmp) cmp = ln - last.length;
        if (cmp > 0) continue;
      }
      considerTie(
        lens[h] <= 10 ? decodeKey(keys[h]) : buf.toString('latin1', starts[h], starts[h] + lens[h])
      );
    }
  }
  for (const w of tieWords) winners.push([w, threshold]);
  winners.sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
  let out = '';
  for (const [w, c] of winners) out += w + ' ' + c + '\n';
  return out;
}

const inputDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outputDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
const name = readdirSync(inputDir)[0];
const buf = readFileSync(inputDir + '/' + name);
writeFileSync(outputDir + '/' + name.slice(0, -3) + '.out', solve(buf));
