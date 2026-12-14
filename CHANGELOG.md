# Changelog

User-facing script changes are grouped by day. Each date is the release
identifier; commits and internal maintenance are intentionally omitted.

## 2026-12-14

### Added

- Grammar notifications for invalid settings and HTTP 401, 403 or 404 now
  offer to open the active configuration with `xdg-open`. If the file is
  missing, the notification offers to start setup in a terminal.
- Grammar's `--configure` now includes OpenAI key permissions in the settings
  file when using the OpenAI API.

## 2026-12-06

### Changed

- Desktop scripts, Git auto-push, and the installers skip relative command paths
  and executables that other users can modify.

## 2026-12-05

### Added

- Alacritty link hints open `chrome://` URLs in a new Google Chrome tab
  by clicking or pressing `Ctrl+Shift+O`.

### Changed

- Grammar validates configuration files and lists models in alphabetical order.
- Codex notifications validate observer status and use an updated WebSocket dependency.
- Scripts and installers now use TypeScript on Node.js 26 LTS and target Omarchy
  4.6. Grammar offers HTML and plain text through Wayland data control.

### Removed

- Removed the Alacritty Code Hint and its `Ctrl+Shift+Y` shortcut.

## 2026-12-01

### Changed

- Grammar now reads its settings exclusively from its configuration file.
  Users who configured it through environment variables can run `--configure`
  to save their settings.
- Grammar accepts rich-text revisions returned as JSON in a Markdown code block
  and retries once when the JSON cannot be read.

## 2026-11-14

### Changed

- Codex notification clicks return to existing terminals and Herdr panes across
  workspaces, recognize truncated thread IDs in narrow Herdr panes, and find
  standalone daemon sessions by their unique task title. Unidentified or closed
  origins no longer open another terminal or duplicate the Codex session.

## 2026-11-12

### Changed

- Terminal hints now open all files through `xdg-open`, respecting desktop default
  applications instead of forcing images into imv and other files into Neovim.
  Neovim and imv are no longer required by the hint command. Added path hints for
  PDFs, Word documents, PowerPoint presentations, EPUBs, common audio formats,
  and archives. MIME detection on Hyprland
  requires `perl-file-mimeinfo`.

## 2026-11-09

### Added

- Added beta command-copy hints on `Ctrl + Shift + Y` for recognizable one-line
  Codex commands, both in standalone Alacritty and Herdr. Native letter labels
  copy plain text without opening or changing panes; this requires `wl-copy`.
  Multiline blocks and distinguishing prose remain outside the heuristic's scope.

- Added Grammar on `Super + Alt + G` to revise Portuguese selections or clipboard
  text with a configurable OpenAI-compatible endpoint, model and private API key.
  Corrections preserve the author's voice and are copied and pasted only while
  the original window remains focused. Formatting checks protect line breaks,
  indentation, lists, links and code before replacing the text. Rich clipboard
  copies retain the original HTML and offer plain text alongside it, using
  Python/PySide6; Teams blank-line spacing is retained in plain text.

- Codex notifications now distinguish questions, approvals, goal completion,
  paused or blocked goals, token and usage limits, interruptions, and failures.
- Added native previews for every notification type and session-specific buttons.

### Changed

- Scheduled Git pushes reject remotes with multiple push URLs, preventing sends
  to destinations outside the allowlist.
- Installation accepts missing or empty personal bindings and empty Alacritty
  import arrays; uninstall tolerates bindings and managed symlinks already absent.

- Every Codex notification uses the Codex app icon; titles distinguish each state.
- Notification clicks find named Herdr windows even when the Codex process belongs
  to a detached server, and reattach Herdr when its window is closed.
- Codex goal continuation turns stay quiet; ready responses no longer imply
  that the full goal is complete. Known focused sessions suppress popups.
- The opt-in installer starts a shared observer immediately and at login,
  preserves unrelated configuration, and disables duplicate terminal alerts.
  The integration now requires Codex's local daemon and the `ws` package.

## 2026-10-29

### Changed

- Active-window screenshots now use Omarchy's native notification with an image
  preview, keeping capture confirmations visible during Do Not Disturb.
- Alacritty terminal hints now recognize video paths, including local Jam
  recordings, and open them in the desktop's default video player.
- Directory paths ending in `/` can now be clicked or selected with Alacritty
  hints to open them in the default file manager.

## 2026-09-28

### Fixed

- Codex notifications from Herdr now focus the originating pane and Hyprland
  window when clicked, using the Codex thread ID to locate the correct agent.

## 2026-09-14

### Changed

- Alacritty terminal hints now recognize common image paths and open them in
  Omarchy's native `imv` viewer instead of Neovim.

## 2026-09-10

### Added

- Added symlinked personal Alacritty configuration with terminal hints that route
  files to Neovim, directories and links to the desktop, and missing paths to
  notifications.
- Added a managed Hyprland rule that prevents Alacritty activation requests from
  stealing focus through the existing generated Lua block.

### Changed

- Migrated the Codex notification handler and Alacritty hint command to native
  TypeScript on Node.js 24; the typed Python TOML installer now uses a `.py` suffix.
- Renamed Bash executables with an explicit `.sh` suffix and updated installed
  bindings to use the new paths.

### Removed

- Removed the Spotify TUI commands, media controls, installer, desktop entry,
  player configurations, and user service.

## 2026-09-09

### Added

- Added Codex completion notifications with the project name, a short response
  preview, and the Codex desktop icon through Omarchy's notification service.
- Added an opt-in installer that backs up Codex configuration and keeps approval
  alerts in the terminal without duplicate completion alerts.
- Suppressed Codex's internal title-generation notifications and preserved the
  installed Codex icon in Omarchy notification history using the native sender.
- Clicking a new Codex notification focuses its originating terminal and restores
  the tmux pane when applicable, without changing focus on delivery.

## 2026-09-02

### Added

- Added scheduled push for existing commits from an explicit local repository
  allowlist, with exact remote validation and protected work branches.

## 2026-08-20

### Changed

- Installer now manages screenshot and layout bindings through Hyprland Lua on
  Omarchy Quattro.

## 2026-07-10

### Added

- Installer now configures `master { new_status = slave }`, keeping newly opened
  windows in the side stack on `master` workspaces.

### Changed

- Active-window screenshots no longer open a preview; they still save the image,
  copy it to the clipboard, and notify the saved path.

## 2026-07-02

### Added

- Added active-window screenshot capture with file saving, clipboard copying,
  notification, and automatic preview.
- Added current-workspace toggle between `dwindle` and a focused main pane with a
  right-side stack.
- Added managed installation and removal of project Hyprland shortcuts.
