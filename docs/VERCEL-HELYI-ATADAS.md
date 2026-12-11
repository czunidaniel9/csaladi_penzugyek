# Helyi javítás – Vercel előkészítés

Nem éles kiadás. A régi Netlify adapterek megmaradtak, Vercel API burkoló és útvonalak hozzáadva. FINANCE_APP_ORIGIN pontos HTTPS origin szükséges; Gmail és bank visszahívási URL regisztráció, Neon Auth trusted origin és CORS ellenőrzés szükséges. A meglévő titkokat biztonságos környezeti változóként kell átvinni, nem ZIP-ben. Nincs adatbázis-módosítás. Git automatikus deploy tiltva.

621 Node teszt sikeres, két helyi Chromium program sikeres (szimulált API). A régi kategóriaválasztó tesztek egy része a plusz gomb régi működését várja; teljes böngészős regresszió nincs igazolva. Hanglicencek, pontos vizuális egyezés és éles szolgáltatások ellenőrzése nyitott. A külön kategória/fotó/hang gomb elhelyezése jóváhagyandó.
