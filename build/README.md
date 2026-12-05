# Windows installer artwork

`icon.png` is the app icon. The three `tray*.png` files supply the notification area icon at different display scales.

The Windows installer uses `installerHeader.bmp` and `installerSidebar.bmp`. The uninstaller uses `uninstallerSidebar.bmp`. To regenerate the installer artwork, run `powershell -NoProfile -File scripts/installer-art.ps1` from the repository root.

`installer.nsh` sets the welcome text and selects installation for the current Windows account.
