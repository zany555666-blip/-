@echo off
setlocal
set "COURSE=https://www.cqooc.com/course/detail/courseStudy?id=fd1018d5a681b87f"
set "EDGE=%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
if not exist "%EDGE%" set "EDGE=%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"
if not exist "%EDGE%" (
  echo Microsoft Edge not found.
  pause
  exit /b 1
)
start "" "%EDGE%" --user-data-dir="%USERPROFILE%\cqooc-edge-profile" --load-extension="%~dp0script" --no-first-run --no-default-browser-check "%COURSE%"
