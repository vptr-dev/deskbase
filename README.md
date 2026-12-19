# Deskbase

Keep notes, task lists and dashboards in one Windows app. Put the parts you check often on your desktop, where you can use them without opening the whole workspace.

**[Download for Windows x64](https://github.com/vptr-dev/deskbase/releases/latest)** · [What's changed](CHANGELOG.md) · [Report a bug](https://github.com/vptr-dev/deskbase/issues)

Run `Deskbase-Setup-1.19.0.exe` from the release. Already installed? Open **Settings → Updates**.

<img src="docs/notes.png" width="49%" alt="A dark page with a cycling route and packing checklist"> <img src="docs/studio.png" width="49%" alt="A light dashboard with a calendar and ring clock">

## Start with a page

- Type `/` on a new line to add a checklist, heading, table or section. Drag a tab onto another tab to read two pages side by side.
- On a dashboard, choose **Add panel**. Pick a calendar, clock or a view of an existing list. Use **Layout** to adjust the grid.
- In a database, choose **Link Excel workbook** to follow saved changes to an `.xlsx` file. Give each row a unique first column. Deskbase reads the first sheet while the database is open. It keeps rows you remove from Excel.

<img align="right" src="docs/calendar.png" width="165" alt="A separate dark calendar panel with today highlighted">

## Put a panel on your desktop

Open **Desktop → Add panel**. In **Edit**, drag a panel to move it or drag an edge to resize it. Switch to **View** to use it. Right-click for settings. You can give a panel its own appearance and reset it to the desktop theme later.

Pages and layouts live in `%APPDATA%\Deskbase\data`. Back up that folder with Deskbase closed. Connected services, weather, embeds and updates use the network.

<br clear="right">

## Run from source

Use Windows, Node.js 22 and npm. From the repository root, run `npm ci` and then `npm run dev`.

| Task | Command |
| --- | --- |
| Check types and build | `npm run typecheck` then `npm run build` |
| Test service adapters | `npm run test:connections` |
| Test native panels after building | `npm run test:widgets` |
| Build a local installer in `dist/` | `npm run dist` |

The Electron process lives in [src/main](src/main), the window API in [src/preload](src/preload), and the React UI in [src/renderer/src](src/renderer/src). Start with [shared code](src/shared) for data used on both sides.
