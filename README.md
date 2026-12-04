<p align="center"><img src="build/icon.png" width="80" alt=""></p>

<h1 align="center">Deskbase</h1>

<p align="center">A workspace for your pages, tasks and Windows desktop panels.</p>

<p align="center"><strong><a href="https://github.com/vptr-dev/deskbase/releases/latest">Download for Windows</a></strong> · <a href="CHANGELOG.md">Changelog</a></p>

## Install

Download **`Deskbase-Setup-1.12.0.exe`** from the [latest release](https://github.com/vptr-dev/deskbase/releases/latest) and run it on 64-bit Windows. If you already use Deskbase, open **Settings → Updates** and choose **Restart to install** when the update is ready.

## What you can do

- **Build pages.** Type `/` for text, lists and layout blocks. Right-click empty page space to add a planner, database or mood board. Use tabs to keep two pages open side by side.
- **Put a page on your desktop.** Add a named page block as a panel. Changes to the original show up on the desktop, and you can open the source from the panel.
- **Set up your desktop.** Add a photo slideshow, Now playing, screen time or a launcher. Keep a database visible, collapse it, or open it with a click.

Pages and desktop layouts are saved locally in `%APPDATA%\Deskbase\data`. Connected services and embeds use the network when enabled.

<details>
<summary>Run from source</summary>

With Node.js 22 installed, run these commands from the repository folder.

```sh
npm ci
npm run dev
```

</details>
