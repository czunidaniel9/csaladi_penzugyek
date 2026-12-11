@echo off
setlocal
cd /d "%~dp0"
set "STEP=Node.js"
node --version || goto fail
call npm --version || goto fail
set "STEP=Vercel CLI"
where vercel >nul 2>&1 || call npm install -g vercel
call vercel --version || goto fail
set "STEP=Vercel login"
call vercel whoami || call vercel login
call vercel whoami || goto fail
set "STEP=Teljes helyi QA"
call 00-INDITAS.cmd || goto fail
node kiadas/qa-gate.cjs || goto fail
set "STEP=Adatbazis mentes es visszaallitas"
call 01-MENTES.cmd || goto fail
node -e "const p=require('./kiadas/release.cjs').backupProblem();if(p){console.error(p);process.exit(1)}" || goto fail
set "STEP=Vercel projekt"
call vercel link || goto fail
echo Ellenorizd: Hobby keret, megfelelo projekt, Neon trusted origins, Gmail redirect es env, korabbi deploy visszaallitasi pont.
choice /C IN /M "Minden ellenorizve, helyi vizualis QA elfogadva, egyetlen production deploy engedelyezve"
if errorlevel 2 goto fail
node kiadas/qa-gate.cjs || goto fail
set "STEP=Vercel production deploy"
call vercel --prod || goto fail
echo Deploy parancs sikeres. Ellenorizd az eles URL-t, belepest, MFA-t es mentest. Hiba eseten rollback a Dashboardon.
exit /b 0
:fail
echo STOP: %STEP% - ellenorizd a fenti hibat. Nincs tovabbi deploy.
exit /b 1
