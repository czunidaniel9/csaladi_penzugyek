@echo off
setlocal
cd /d "%~dp0..\.."
echo CSALADI PENZUGYEK - INGYENES HELYI ELLENORZES
echo NINCS DEPLOY, NINCS ELES ADATBAZIS HOZZAFERES.
where node >nul 2>nul || (echo STOP: Node.js hianyzik. & pause & exit /b 1)
where npm.cmd >nul 2>nul || (echo STOP: npm hianyzik. & pause & exit /b 1)
node kiadas\local-check.cjs --reuse
if errorlevel 1 (echo STOP: Ellenorzes sikertelen. Nincs deploy. & pause & exit /b 1)
echo HELYI ELLENORZES OK - NINCS DEPLOY.
echo Az eredmeny a HELYI-ELLENORZES.json fajlban talalhato.
pause
exit /b 0
