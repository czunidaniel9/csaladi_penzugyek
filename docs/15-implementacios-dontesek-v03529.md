# v0.35.29 – elfogadott további funkciók

Bázis: változatlan v0.35.28 QA csomag, SHA256 a korábbi csomagban/naplóban.
Nem része a kiadásnak: havi zárás, automatikus fizetés, új fizetős API vagy push backend.

1. Hitelek/részletfizetések: eredeti és fennálló összeg, havi törlesztő, ellenőrzés dátuma, következő esedékesség, várható lejárat. Kézi adatmódosítás; nem következtetünk tőketörlesztésre a havi összegből.
2. Autó/motor: járművek, éves kifizetett költségek kategóriánként, szerviz/biztosítás/műszaki lejárat. Opcionális hozzárendelés a meglévő részletekben; nem kötelező új alkategória. A bizonytalan történeti tételek külön összegben maradnak. Másik családtag járművéhez rendelés külön jóváhagyható.
3. Éves/rendkívüli kiadás: célösszeg, már félretett összeg, határidő, fillérpontos szükséges havi félretétel. Nem könyvel pénzmozgást.
4. Emlékeztetők: helyi, eszköz/fiók/tér szerinti beállítás. Nyilvántartott határidők, fennálló tervezett tételek, keretjelzés. Naptárexport .ics, alapból generikus eseménycímmel, összegek nélkül, egy nappal korábbi VALARM. Külső push nincs; tényleges riasztás a naptáralkalmazás beállításaitól függ.
5. Gyorselérés: manifest shortcuts + hitelesítést tiszteletben tartó deep link. Nyugtához megnyitja a gyorsrögzítést és kiemeli a fotógombot; eszközengedély és felhasználói érintés szükséges. iOS támogatás fizikai teszt nélkül nem igazolt.

A nyilvántartás az existing workspace JSON meta organizerV1 mezőjében mentődik a meglévő revízió- és jogosultságkapun át. Nincs új SQL migration. A teljes éles kiszolgálói szerződés forrása nem elérhető, így írás/újranyitás tényleges szerveren még nem igazolt. Szimulált API böngészőteszt forrása elkészült, de futása blokkolt: Chromium bináris hiányzik. Sérült opcionális meta nem blokkolja a naplót; a kiegészítő funkció hibaüzenettel tiltott, eredeti meta nem törlődik.

Független célzott forrásreview: két MAJOR észrevétel (opcionális meta blokkolása, jármű scope/számlaváltás), javítva. Teljes browser, PostgreSQL/PDF/OCR, valódi Gmail, iPhone nem igazolt. Node suite és forrásszintaxis PASS. Nincs deploy.
