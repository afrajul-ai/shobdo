# SHOBDO Bengali Style Decisions Log

* **Status:** Proposed initial log (`D5_style_guide_approved: false`). Precedents become binding upon `D5` reviewer co-sign-off.

| ID | Topic | Decision | Verification / Status |
| :--- | :--- | :--- | :--- |
| SD-01 | Primary Bengali spelling reference | Paschimbanga Bangla Akademi's *Akademi Banan Abhidhan* (*আকাদেমি বানান অভিধান*, 1997 edition) for orthographic rules only (never copy text). | Proposed (`1997 edition` — pending `D7` reviewer confirmation of exact revised/reprint edition). |
| SD-02 | Regional variants (`wb` / `bd` / `general`) | Retain established Bangladesh-standard variants (`bd`) alongside West Bengal headline forms (`wb`); use `general` only when shared usage is established; never label a regional variant "wrong". | Proposed (`D5` pending) |
| SD-03 | Transliteration (`transliteration_bn`) | Deferred until after `EP-100`; no sound-mapping rules are binding yet. | Proposed (`D5` pending) |
| SD-04 | Verb citation form | Verbs translating English infinitives use dictionary citation / verb headword forms (e.g., `করা`, `যাওয়া`). | Proposed (`D5` pending) |
| SD-05 | Bengali punctuation | Use `।` (`U+0964`) for complete Bengali sentences only; do not force it on headwords, labels, or fragments. | Proposed (`D5` pending) |
| SD-06 | Spelling variants | Store only documented, accepted alternatives in `variants` (search-only), distinct from the preferred headline form. | Proposed (`D5` pending) |
| SD-07 | Word-limit targets | Definition (`<= 25` words), explanation (`<= 2` sentences), and example (`~15` words) limits are editorial targets with documented reviewer-approved exceptions. | Proposed (`D5` pending) |
| SD-08 | `ZWJ` / `ZWNJ` allowlist | Arbitrary or unlisted `ZWJ` (`U+200D`) and `ZWNJ` (`U+200C`) are disallowed. Permitted only for documented cases: `ZWJ` (`U+200D`) for `র‍্য` in Bengali transliterations of English loanwords (e.g., `র‍্যাকেট`, `র‍্যাঙ্ক`); `ZWNJ` (`U+200C`) only where an explicit হসন্ত (`্`) must stay visible instead of merging into a conjunct (`SG-7`). | Proposed (`D5` pending — allowlist & examples subject to `D7` reviewer confirmation) |
