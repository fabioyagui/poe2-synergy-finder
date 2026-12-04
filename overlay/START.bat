@echo off
cd /d "%~dp0"
if not exist node_modules\.bin\electron.cmd (
  echo Instalando dependencias...
  call npm install --no-audit --no-fund
)
start "" /min cmd /c "node_modules\.bin\electron.cmd ."
