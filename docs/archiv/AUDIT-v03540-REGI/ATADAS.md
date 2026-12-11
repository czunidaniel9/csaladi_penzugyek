# Családi pénzügyek – független audit, 2026. december 6.

## Mi van a csomagban?
A v0.35.23 forrásból és a sikeresen alkalmazott v0.35.24 javításból rekonstruált teljes fejlesztői forrás, tesztek, SQL-jelöltek, dokumentáció. Az élesítő 74/74 forráshash-e egyezik. A public/release.json eredeti database-qa-only jelölését megtartottuk a helyi tesztelhetőséghez; az élesítő által előállított production manifest külön, AUDIT/production-release.json néven található. Az élesítő csak az élesítési csomagban változtatta ezt a fájlt. A felhasználó gépén telepített PDF.js/Tesseract futtatócsomagok nem teljes egészükben részei ennek a ZIP-nek. Nem az élő szerverről letöltött byte-for-byte deploy-archívum.

## Éles állapot (a korábbi munkamenet ellenőrzései alapján)
- URL: https://comfy-speculoos-eea1ac.netlify.app/
- Felhasználó által visszaadott release.json: 0.35.24, production, automaticMail=true, gmailMode=opt-in, productionBank=false.
- Neon PostgreSQL 17, main; az utolsó ellenőrzéskor finance_release_status() = 0.35.22-minor. Az aktiváláskor 8 pénzügyi tér, 10 tranzakció; öt Gmail-tábla létrejött; a közvetlen finance_secure hívás tiltott, a kötött finance_bound elérhető. A fillér-validátorokat szintetikus JSON-nal ellenőriztük, nem valós tételek írásával.
- Helyi pg_dump elkészült és pg_restore listázás/SQL-kiolvasás sikeres; éles mentés tényleges visszatöltése nem történt. Mesterséges adatbázison migráció, dump/restore, rollback, elszigetelés és tizedes Gmail-bontás sikeres.
- A database/pending SQL-fájlok helyi QA-jelöltek, nem az éles adatbázis aktuális teljes sémájának exportja. Éles migráció több SQL-utasítással, tranzakciósan történt; pontos jelenlegi definíciókat csak külön, olvasási jogosultsággal ellenőrizz, ne futtasd újra a jelölteket.

## Tesztbizonyíték és fennmaradó kockázat
- v0.35.23: 415/415 Node, 36/36 külön böngészős teszt, PostgreSQL, PDF és OCR felismerés sikeres. Összesített 39/40, az offline cold-start név nélküli tétel tesztje időtúllépett.
- v0.35.24 célzott javítás után 416/416 Node, 15/15 natív napi/offline próba sikeres a felhasználó visszajelzése alapján. A teljes 36-os böngészős és PG/PDF/OCR tesztkört a célzott javítás után nem ismételték meg.
- Valódi Gmail OAuth + tételes számlafelismerés, fizikai iPhone Safari/PWA, valamint a valódi fillérpontos próbatétel eredménye nincs dokumentálva. Éles banki integráció tiltott; ne tekintsd működőnek.
- Az éles webhely nyilvános, de az éles felhasználói fiókhoz, bankhoz és adatbázishoz ne csatlakozz önállóan.

## Üzleti és funkcionális elvárások
Egyetlen folyamatos bevétel/kiadás/megtakarítás nézet, gyors tételrögzítés, egyszeri opcionális névmegadás, kereshető és tanuló kategóriák, kedvencek, ismétlődő tételek, keretek, célok, előrejelzés, több pénzügyi tér és szerepkör, titkosított offline piszkozatok, új eszköznél MFA, normál újranyitáskor ne legyen bejelentkezési felvillanás. Nyugtafotó és hang nagy, mobilbarát gombokkal, CSV/Excel import/export. Gmail: feladó/számlaazonosító, minden elérhető tételsor, dátumok, mennyiség, ár, végösszeg, fizetési státusz, részfizetés, kategóriabontás; ne találjon ki adatot, bizonytalanságnál kérjen megerősítést, ne kerekítsen csendben. Fehérje/edzéshez kapcsolódó termék Edzés kategória; One esetén külön saját rész, eredeti teljes számla megőrzése. Duplikációk és többeszközös mentési ütközések kezelése. Bank: K&H elsődleges, csak sandbox igazolt a korábbi tesztekben.

## Költség és biztonság
Csak audit, olvasás és izolált helyi szintetikus tesztek; nincs deploy, új cloud-erőforrás, automatikus CI/build, fizetős API vagy production írás. Ne kérj jelszót, tokeneket, éles dumpot, tényleges számlákat. Bármilyen javítás előbb diffként és célzott tesztként. A csomagban található futtató- és migrációs fájlokat olvasd el, ne indítsd vakon.
