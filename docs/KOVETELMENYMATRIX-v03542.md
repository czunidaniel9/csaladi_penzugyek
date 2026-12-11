# Követelménymátrix – Családi pénzügyek v0.35.42

Alap: v0.35.41-b (SHA-256 5b3d8368…, azonos a 01_FORRASKOD csomaggal). Bizonyíték: automatikus teszt (`tests/`), képernyőkép (`docs/kepernyokepek/`), nyers napló (`docs/naplok/`).

**Állapotok:**
- **KÉSZ:** megvalósítva, és automatikus teszt igazolja.
- **KÉSZ\*:** megvalósítva, képernyőkép vagy helyi mérés igazolja, automatikus teszt nincs rá.
- **KÜLSŐ KAPU:** fizikai eszköz, valódi fiók vagy tulajdonosi jóváhagyás kell hozzá. Nem PASS.
- **ELTÉRÉS:** eltér a referenciától, tulajdonosi döntést igényel.

| # | Követelmény | Állapot | Bizonyíték |
|---|---|---|---|
| 1 | Barátságos, modern arculat; mobil, asztali, világos és sötét téma | KÉSZ\* | 03, 04, 13, 14 képek; a 12 színminta × 2 téma kontrasztja ≥ 3:1 (`browser-production-csp-v03541`) |
| 1 | Egyezés a PNG-referenciákkal | KÉSZ\* | Kezdőlap: fehér háttér, élénk sárga fejléccsempe „Pénzügyek” címmel és a tér nevével, a szem, segéd és naptár gomb a csempén belül, dátumchip bal alul, sötét összegek, fogaskerék a térválasztó mellett, „Tételek” és „Keresés”, szürke napfejléc teljes napnévvel, kör alakú ikonok, eredeti alsó ikonok. Diagramok: a diagram legfelül, Diagramok cím, Kiadás/Bevétel váltó, hónaplapozó, „Múlt hónap / E hónapban” fülek, fánkdiagram oldalsó jelmagyarázattal (top 5 + További), három lapozópont, színes kör ikonos kategórialista. Képek: 03, 05, 06, 13; kontraszt mind a 12 színmintán, világos és sötét témában (`browser-production-csp-v03541`) |
| 1 | HTML-demó | KÜLSŐ KAPU | A mellékelt demó saját JavaScript-hibával nem jelenik meg („Identifier 'rows' has already been declared”), így nem összehasonlítható |
| 1 | UX-jóváhagyás | KÜLSŐ KAPU | Tulajdonosi döntés |
| 2 | Töltőképernyő arculattal és napi gondolattal; nincs üres képernyő, nincs felvillanó belépés | KÉSZ | `browser-startup-recovery-v03542` 1. lépés; 01 kép; `browser-auth-flash-v0356` |
| 2 | Napi gondolat a meglévő, jóváhagyott listából, ismétlés nélküli napi forgásban | KÉSZ | `modern-v03525` (dailyThought); a lista nem változott |
| 2 | Offline indulás | KÉSZ | `browser-legal-offline`, `offline-v03520`, `offline-v03524`, natív tárolási tesztek a QA-naplóban |
| 3 | Folyamatos nyilvántartás; napi, heti, havi, éves és egyéni szűrő; nincs havi zárás | KÉSZ | `browser-modern-v03525`, `daily-v0332`; a havi összefoglaló a kiválasztott időszakot követi (`browser-startup-recovery-v03542` 3b. lépés) |
| 3 | Gmail a fő rész alatt; a plusz nem takar | KÉSZ\* | 04 kép; az előző kör felületi bejárása |
| 4 | Egyképernyős rögzítő, számológép, deviza, dátum, ismétlődés, fotó- és mikrofongomb | KÉSZ | `browser-entry-v032`, `compact-entry-v0352`, `capture-v028`, `browser-capture-v0355`; 07 kép |
| 4 | 250.000 = 250 000 Ft; a jutalék bevétel; bizonytalan adat nem könyvelődik | KÉSZ | `money-integrity-v03541`, `voice-income-v03541`, `capture-calculator-v03520` |
| 4 | Valódi kamera, mikrofon, OCR telefonon | KÜLSŐ KAPU | Fizikai eszköz kell |
| 5 | Saját kategóriák, színek, kedvencek, sorrend, összevont csempék, Edzés-szabály, rejtett Online rendelés | KÉSZ | `category-color-v03536`, `assistant-v03528`, `modern-v03525`, `browser-touch-v0353` |
| 5 | A visszavonás csak a célrekordot érinti | KÉSZ | `browser-production-csp-v03541` |
| 5 | A rögzítő gyors 10 000 tételnél is | KÉSZ | 1,6 s → 0,18 s; `categories-perf-v03542` (egyezés az eredeti kimenettel, időkorlát) |
| 6 | Diagramok (kategória/kör, napi, vonal), százalék, heti bontás, magyar dátum, időszakhoz igazodás | KÉSZ | `browser-charts-v03532`, `browser-startup-recovery-v03542` 5. lépés; 06-diagram-1/2/3 képek |
| 6 | A diagramok húzással lapozhatók, mindkét irányba, böngészős visszalépés nélkül | KÉSZ | `browser-startup-recovery-v03542` 6. lépés (a javítás előtt jobbra húzás elnavigált az oldalról) |
| 6 | ISO hét, magyar dátum, időzóna, évváltás | KÉSZ | `daily-v0332`, `money-integrity-v03541` (Budapest időzóna, december→január) |
| 6 | Összegelrejtés minden nézetben, ugrás nélkül; az adat nem módosul | KÉSZ | `money-privacy-v03540`, `browser-production-csp-v03541`, `money-integrity-v03541`; 05 kép |
| 7 | 12 színminta, színkeverő, automatikus kontraszt, 20 WAV, 8 esemény, hangerő, némítás, rezgés, alapból néma | KÉSZ | `feedback-v03534`, `browser-feedback-v03534` |
| 7 | Hanglicencek | KÜLSŐ KAPU | A forrás a `public/sounds-v03534/manifest.json`-ban (Pixabay); a 02-ELESITES jóváhagyást kér |
| 8 | Keretek, ismétlődés, tervezett és teljesült, előrejelzés, megtakarítás, cél, átvezetés, nettó vagyon | KÉSZ | `forecast-v026`, `savings`, `insights`, `budget`, `money-integrity-v03541` (egyetlen nettó vagyon) |
| 9 | Hitel, járművek, éves kiadás, emlékeztető, .ics VALARM, garancia | KÉSZ | `organizer-v03529`, `assistant-v03528` |
| 9 | PWA shortcuts, deep link | KÉSZ\* | Megvan a manifestben és a kódban; telefonon nem teszteltem (KÜLSŐ KAPU) |
| 10 | Terek, szerepek, Lomtár, többes kijelölés, MFA QR, megbízható eszköz, offline adatvédelem | KÉSZ | `browser-spaces`, `browser-trusted-v027`, `browser-secure-profile`, `browser-offline-signout-v03541`; SQL szerepmátrix a RED TEAM-ben |
| 10 | Valódi Neon Auth, iPhone Safari süti | KÜLSŐ KAPU | Éles fiók és fizikai eszköz kell |
| 11 | Gmail: tételsorok, részfizetés, One, sztornó, visszatérítés, HUF:, rosszindulatú vagy hosszú levél | KÉSZ | 20+ `gmail-*` teszt, köztük `gmail-installments-v03541` és `gmail-parser-bounds-v03541` |
| 11 | Éles Google OAuth | KÜLSŐ KAPU | Szimuláció nem bizonyítja |
| 12 | CSV, Excel, JSON, MoneyManager, magyar formátum, duplikációvédelem | KÉSZ | `import-v03519`, `import-v03520`, `import-moneymanager-v03533`, `money-integrity-v03541` |
| 12 | Valódi Excel; éles K&H / Enable Banking | KÜLSŐ KAPU | Csak sandbox és szintetikus adat |
| 13 | Mentés, offline piszkozat, revízióütközés, eldobott változás, ismételt visszaállítás | KÉSZ | `offline-*`, `browser-production-csp-v03541`, PostgreSQL-QA (03541) |
| 13 | Kimaradt, túl nagy szervermentés jelzése a főképernyőn és a mentési ablakban | KÉSZ | `browser-startup-recovery-v03542` 3. lépés |
| 13 | Tulajdonosi helyreállítás olvashatatlan térnél (nyers JSON, szervermentés új térbe; az eredeti nem változik) | KÉSZ | `browser-startup-recovery-v03542` 4. lépés |
| 13 | iPhone és Android PWA | KÜLSŐ KAPU | Fizikai eszköz kell |
| 14 | A régi audit archiválva, nem aktuális bizonyíték | KÉSZ | `docs/archiv/AUDIT-v03540-REGI` |
| 14 | Külön alkalmazás- és adatbázis-telepítés, összehangolt visszaállítás | KÉSZ | A 03-ADATBAZIS csak akkor fut, ha az élő oldal már az új verzió; `db-patch-v03541`; PostgreSQL-QA 03541 |
| 14 | Visszaállítható éles mentés | KÜLSŐ KAPU | 01-MENTES a tulajdonos gépén (2026-12-09: PASS, 8 tér, 22 tétel) |
| 15 | Teljes helyi PostgreSQL, PDF, OCR és böngésző-QA | KÉSZ | `docs/naplok/` |
| 15 | RED TEAM | KÉSZ | `docs/RED-TEAM-v03542.md` |
| 16 | Nincs fizetős erőforrás, nincs élesítés | KÉSZ | Élesítés nem történt; csak helyi, ingyenes eszközök |
