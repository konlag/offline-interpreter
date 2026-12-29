# Offline lexical verification data

The binary membership filters are derived (expanded with nspell, normalized, and Bloom-filtered) by `scripts/vendor-lexicon.mjs` from these exact free-software Hunspell dictionaries:
- Russian: `dictionary-ru@3.0.0`, BSD-3-Clause; Alexander I. Lebedev (1997–2008); modified by packaging/expansion/filtering. [Source](https://github.com/wooorm/dictionaries/tree/main/dictionaries/ru)
- Spanish: `dictionary-es@4.0.0`, choose GPL-3.0-or-later from the upstream triple license; Santiago Bosio and contributors. [Source](https://github.com/wooorm/dictionaries/tree/main/dictionaries/es)
- English: `dictionary-en@4.0.0`, MIT and BSD; SCOWL word lists and their credited authors. [Source](https://github.com/wooorm/dictionaries/tree/main/dictionaries/en)
- Build-time expansion: `nspell@2.1.5`, MIT, Titus Wormer and contributors. [Source](https://github.com/wooorm/nspell)

The complete original notices are copied alongside the generated filters at build time. Exact package versions and integrity hashes are in package-lock.json; originals are available from the npm registry. Code and modifications are published with the project. No dictionary is used to replace recognized words or send text to a remote service.
