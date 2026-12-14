@echo off
rem Compila el instalador de Orbit con el entorno de MSVC y el toolchain de Rust.
call "C:\Program Files\Microsoft Visual Studio\18\Community\VC\Auxiliary\Build\vcvars64.bat" >nul
if errorlevel 1 (
  echo No se encontro vcvars64.bat. Abre el instalador de Visual Studio y anade
  echo "Desarrollo para escritorio con C++" y el Windows SDK.
  exit /b 1
)
set "PATH=%USERPROFILE%\.cargo\bin;%PATH%"
cd /d "%~dp0.."
call npm run app:build
