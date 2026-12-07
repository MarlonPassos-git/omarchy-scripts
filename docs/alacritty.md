# Alacritty terminal hints

[![Selecting and opening a terminal link](../.github/assets/alacritty-terminal-hints.webp)](../.github/assets/alacritty-terminal-hints.webp)

The [general installer](../README.md#installation) adds these features without
replacing Omarchy's main Alacritty configuration:

- `Ctrl+Shift+O` highlights URLs and local file paths printed in the terminal.
- Click a directory path ending in `/`, such as `~/Pictures/screenshots/`, to
  open it in the default file manager. Directory paths also support keyboard hints.
- Files, directories, and other links open through `xdg-open`, using the desktop's
  default application for each MIME type or URL protocol. This includes images,
  videos, Markdown, PDFs, Word (`.doc`, `.docx`), PowerPoint (`.ppt`, `.pptx`),
  audio, archives, and `obsidian://` links.
- Click an internal Chrome link such as `chrome://inspect/#remote-debugging`
  or select it with `Ctrl+Shift+O` to open it in a new Google Chrome tab.
  Chrome links require `google-chrome-stable`, `hyprctl`, and `wtype`.
- To open a saved recording, press `Ctrl+Shift+O` and type the hint label shown
  beside its path (for example, a Jam `recording.mp4`).
- `file://` URLs, surrounding delimiters, and trailing sentence punctuation are
  normalized before a path is opened.
- Missing paths produce a desktop notification instead of opening an empty editor.
- Alacritty activation requests are prevented from stealing focus in Hyprland.

## Configuration

The installer links the
[Alacritty fragment](../config/alacritty/omarchy-scripts.toml) at
`~/.config/alacritty/omarchy-scripts.toml` and the
[hint command](../src/omarchy-open-terminal-hint.ts) at
`~/.local/bin/omarchy-open-terminal-hint`. It adds the fragment to
`general.import` once and backs up files before replacing them with links. Edits
in the repository are therefore picked up directly by Alacritty.

## Default applications

The hint command uses desktop associations for files, directories, and standard
links. Change them in the file manager's **Open With** settings or with
`xdg-mime`. For example, to open Markdown in Omawrite:

```bash
xdg-mime default omawrite.desktop text/markdown
xdg-mime default omawrite.desktop text/x-markdown
xdg-mime query default text/markdown
```

On Hyprland, install `perl-file-mimeinfo` so `xdg-open` detects registered MIME
types such as Markdown instead of treating them as plain text.

These are personal desktop settings; the installer does not change them. The
chosen application must be installed. Text paths must match a recognized hint
extension or directory; terminal hyperlinks are also supported. Obsidian links
use the registered `obsidian://` handler and are passed through unchanged.

## Removal

The general uninstaller removes the project-managed Alacritty symlinks. The
now-missing Alacritty import remains harmless and is reused by the next install.
