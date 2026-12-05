# Deskbase source code

| Folder | What lives here |
| --- | --- |
| `main/` | The Electron process that manages Windows desktop panels, local storage and connections. |
| `preload/` | The bridge that lets the interface call the main process. |
| `renderer/src/` | The React interface. Page screens live in `pages/` and panel controls live in `components/`. |
| `shared/` | Code used across processes, including panel layout and grid snapping. |
