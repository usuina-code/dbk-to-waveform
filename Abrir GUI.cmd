@echo off
setlocal
set "compiler=%WINDIR%\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
if not exist "%compiler%" set "compiler=%WINDIR%\Microsoft.NET\Framework\v4.0.30319\csc.exe"
if not exist "%compiler%" (
    echo Se requiere .NET Framework 4.8 para abrir la interfaz.
    pause
    exit /b 1
)
"%compiler%" /nologo /target:winexe /reference:System.Windows.Forms.dll /reference:System.Drawing.dll /reference:System.Web.Extensions.dll /out:"%~dp0dbk-to-waveform-gui.exe" "%~dp0gui.cs"
if errorlevel 1 (
    pause
    exit /b 1
)
start "" "%~dp0dbk-to-waveform-gui.exe"
