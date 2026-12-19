@echo off
cd /d "%~dp0"
if not exist node_modules\pdfjs-dist\build\pdf.mjs goto install
if exist node_modules\papaparse\papaparse.min.js goto run
:install
call npm.cmd ci --omit=optional --ignore-scripts
if errorlevel 1 goto failed
:run
node server.js --open
:failed
pause
