# Fastest Top-10 Word Frequency Sprint in Node

[![make.fun bounty](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)

Entry for the [make.fun](https://make.fun) bounty "Fastest Top-10 Word Frequency Sprint in Node": read the only file in `/input`, write the ten most frequent lowercase ASCII words to `/output` as `<word> <count>`, highest count first, ties in ascending byte order. Least CPU time among entries that pass every hidden test wins.

## Approach

Benchmarked against a reference-style split + `Map` implementation on the practice test and on synthetic worst cases shaped like the hidden tests (many distinct words, an all-tie field, few distinct words with counts past 65,535, and families of very long words sharing long prefixes):

- **1–3 letter words** are counted in a direct-addressed `Uint32Array` indexed by their base-27 encoding — no hashing, no string allocation.
- **Longer words** go into an open-addressing hash table over typed arrays. Words up to 10 letters are keyed by their exact base-27 encoding (27^10 < 2^53), so equality is one number comparison. Words over 10 letters are compared byte for byte against their first occurrence in the input buffer (native memcmp for long words), so hash collisions never merge different words and nothing is truncated or keyed by a prefix. The word `constructor` is just another key.
- **Top-10 selection is two-phase**: find the 10th largest count first, then take the words above it plus the lexicographically smallest words tied at it, decoding/slicing a word only when it can actually enter the answer. That keeps the all-tie case (tens of thousands of equal counts) cheap and breaks ties by byte order, never by first-seen order.
- Any byte that is not `a`–`z` is a separator, so spaces, tabs, LFs, CRs, runs of whitespace, and a last word with no trailing whitespace are all handled by the same scan. Counts are 32-bit, well past the 131,074 maximum.

`main.ts` is plain JavaScript (Node 22 runs it as `node main.ts`), standard library only, no network.
