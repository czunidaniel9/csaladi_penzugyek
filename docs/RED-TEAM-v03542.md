# RED TEAM – összefoglaló (v0.35.41–42)

Négy független ellenőrzés futott: biztonság, pénzügyi adat, felület, adatbázis-migráció. Minden megállapítást futtatott kód igazolt.

## Talált és javított hibák

| Súlyosság | Hiba | Teszt |
|---|---|---|
| P1 | Egy hosszú e-mail lefagyasztotta az appot (ReDoS) | `security-v03541`, `gmail-parser-bounds-v03541` |
| P1 | Egy hibás tér blokkolta a belépést és a mentést | `security-v03541`, `browser-startup-recovery-v03542` |
| P1 | A „250.000” 250 Ft-ként könyvelődött | `money-integrity-v03541` |
| P1 | A visszavonás rossz tételt törölt | `browser-production-csp-v03541` |
| P1 | Az eldobott változás később mégis felment | `browser-production-csp-v03541` |
| P2 | Egy mentés csak egyszer volt visszaállítható (SQL 03541) | PostgreSQL-QA |
| P2 | 5 MB felett eltűntek az automatikus mentések (SQL 03541) | PostgreSQL-QA |
| P2 | Idegen adat megakasztotta az admin mentését (SQL 03541) | PostgreSQL-QA |
| P2 | Olvasó jogú felhasználó helyben szerkeszthetett | `browser-production-csp-v03541` |
| P2 | Az MFA ablak bezárható volt | `browser-production-csp-v03541` |
| P2 | A CSV tizedes formátuma rossz volt | `money-integrity-v03541` |
| P2 | Sztornó és visszatérítés kiadásként jelent meg | `money-integrity-v03541` |

A migráció a 6 szerverfüggvényt horgony-ellenőrzéssel módosítja, egy tranzakcióban. A független ellenőr adatvesztési utat nem talált; a 8 kisebb megállapítását (köztük a bejelentkezési jelző utólagos ellenőrzését) javítottam.

## Ami kitartott

- **XSS:** 57 rosszindulatú bemenet 7 nézetben, 0 befecskendezés.
- **SQL injection, IDOR, közvetlen RPC-megkerülés, szerepkör-eszkaláció:** egyik sem sikerült.
- **OAuth:** a state- és PKCE-ellenőrzés működik.
- **CSP:** sértés nélkül fut az éles fejlécekkel.
- **Kijelentkezés:** a token és a megbízható eszköz törlődik.
- **Párhuzamos mentés, megszakadt kapcsolat, zártúllépés:** semmi nem változik részlegesen.

## 10 000 szintetikus tétel (helyi Chrome, mobilnézet)

- **Belépés:** 0,9 s.
- **Nézetek renderelése:** mind 70 ms alatt.
- **Rögzítő megnyitása:** 1,6 s-ról 0,18 s-ra javítva.

## Nyitott (külső kapu)

Valódi Windows CMD, PostgreSQL 17, éles séma, iPhone Safari és PWA, Google OAuth, Neon Auth, valódi Excel, éles bank, hanglicencek.
