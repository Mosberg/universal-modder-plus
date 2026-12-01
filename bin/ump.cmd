@echo off
rem universal-modder-plus CLI launcher for Windows cmd and PowerShell (bin/ump is the bash one).
rem Put this bin folder on PATH, then run ump as usual: ump scan --list, ump kb search Terraria, ...
rem Uses uv when available (set UMP_NO_UV=1 to skip it); otherwise python on PATH,
rem which then needs: pip install pillow numpy pyyaml
setlocal
rem The repo root, resolved without a trailing backslash: in "C:\path\" the \" escapes the closing
rem quote for uv and python, which mangles every argument after it. No cd: relative paths stay the caller's.
for %%I in ("%~dp0..") do set "UMP_ROOT=%%~fI"
if defined UMP_NO_UV goto python
where uv >nul 2>&1 || goto python
uv run --quiet --project "%UMP_ROOT%" python -m ump %*
exit /b %ERRORLEVEL%

:python
if defined PYTHONPATH (set "PYTHONPATH=%UMP_ROOT%;%PYTHONPATH%") else set "PYTHONPATH=%UMP_ROOT%"
where python >nul 2>&1 || goto nopython
python -m ump %*
exit /b %ERRORLEVEL%

:nopython
echo ump: neither uv nor python is on PATH. Install uv: https://docs.astral.sh/uv/ 1>&2
exit /b 1
