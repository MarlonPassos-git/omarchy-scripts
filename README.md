# Omarchy Scripts

[![SonarQube Cloud Quality Gate](https://sonarcloud.io/api/project_badges/measure?project=MarlonPassos-git_omarchy-scripts&metric=alert_status)](https://sonarcloud.io/summary/overall?id=MarlonPassos-git_omarchy-scripts)

Personal scripts and integrations for [Omarchy](https://omarchy.org/) and
[Hyprland](https://hypr.land/). Requires Omarchy **4.6** and **Node.js 26 LTS**.
Desktop shortcuts and the scheduled service use the system Node at `/usr/bin/node`.

## Commands

| Title                                                                   | Example                                                                                                                                                          | Description                                                                                                                                                                                                                                                | Shortcut                | Script                                                                   | Dependencies                                                                                                                                                                                                                                                                                                                                                                  |
| ----------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- | ------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Active window screenshot                                                | [<img src=".github/assets/omarchy-capture-active-window.gif" alt="Active window screenshot demo" width="420">](.github/assets/omarchy-capture-active-window.gif) | Captures the active Hyprland window, saves it to Pictures, copies it to the clipboard, and shows a native notification with the saved path and image preview, including during Do Not Disturb.                                                             | `Super + Shift + Print` | [omarchy-capture-active-window.ts](src/omarchy-capture-active-window.ts) | <ul><li><a href="https://wiki.hypr.land/Configuring/Using-hyprctl/">hyprctl</a></li><li><a href="https://man.archlinux.org/man/grim.1.en">grim</a></li><li><a href="https://man.archlinux.org/man/wl-copy.1.en">wl-copy</a></li><li><a href="https://omarchy.org/">Omarchy</a></li></ul>                                         |
| Main + side stack layout                                                | [<img src=".github/assets/omarchy-layout-main-two-stack.gif" alt="Main + side stack layout demo" width="420">](.github/assets/omarchy-layout-main-two-stack.gif) | Toggles the current workspace between `dwindle` and `master`, using the focused window as the main pane and stacking the other windows on the right.                                                                                                       | `Super + Alt + L`       | [omarchy-layout-main-two-stack.ts](src/omarchy-layout-main-two-stack.ts) | <ul><li><a href="https://wiki.hypr.land/Configuring/Using-hyprctl/">hyprctl</a></li><li><a href="https://man.archlinux.org/man/notify-send.1.en">notify-send</a></li></ul>                                                                                                                                                       |
| [Alacritty terminal hint](docs/alacritty.md)                            | [<img src=".github/assets/alacritty-terminal-hints.webp" alt="Select and open a link from Alacritty" width="420">](.github/assets/alacritty-terminal-hints.webp) | Opens files, directories, and links with desktop defaults, and `chrome://` links in Google Chrome.                                                                                                                                                         | `Ctrl + Shift + O`      | [omarchy-open-terminal-hint.ts](src/omarchy-open-terminal-hint.ts)       | <ul><li><a href="https://nodejs.org/en">Node.js 26 LTS</a></li><li><a href="https://alacritty.org/">Alacritty</a></li><li><a href="https://man.archlinux.org/man/xdg-open.1.en">xdg-open</a></li><li>perl-file-mimeinfo</li><li><a href="https://man.archlinux.org/man/notify-send.1.en">notify-send</a></li><li>Google Chrome, hyprctl, and wtype (for Chrome links)</li></ul> |
| [Grammar](docs/grammar.md)                                              | [<img src=".github/assets/grammar.webp" alt="Portuguese text revision with Grammar" width="420">](.github/assets/grammar.webp) | Corrects Portuguese text while preserving its voice, spacing and Markdown or HTML formatting. Uses the selection or clipboard and pastes the result into the original window. Requires [installation and API configuration](docs/grammar.md#installation). | `Super + Alt + G`       | [omarchy-grammar.ts](src/omarchy-grammar.ts)                             | Node.js 26 LTS, wl-paste, wl-copy, wtype, hyprctl, Omarchy; Wayland data control for HTML                                                                                                                                                                                                                                                                                       |

## Features

| Title                                              | Example                                                                                                                                           | Description                                                                                                               | Shortcut | Script                                                   | Dependencies                                                                                                                                                                                                                                                                                                                                                                                                          |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | -------- | -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Codex notifications](docs/codex-notifications.md) | [<img src=".github/assets/codex-notifications.webp" alt="Omarchy notification previews for Codex" width="420">](.github/assets/codex-notifications.webp) | Shows Codex response, goal, interruption, failure, and interaction notifications with buttons that return to the session. | -        | [omarchy-codex-notify.ts](src/omarchy-codex-notify.ts)   | <ul><li><a href="https://nodejs.org/en">Node.js 26 LTS</a></li><li><a href="https://learn.chatgpt.com/docs/app-server">Codex daemon</a></li><li><a href="https://github.com/websockets/ws">ws</a></li><li><a href="https://omarchy.org/">Omarchy</a></li><li><a href="https://wiki.hypr.land/Configuring/Using-hyprctl/">hyprctl</a></li><li><a href="https://github.com/tmux/tmux/wiki">tmux</a> (when used)</li></ul> |
| [Scheduled Git push](docs/scheduled-git-push.md)   | -                                                                                                                                                 | Pushes existing commits from a machine-local repository allowlist with work-branch safeguards.                            | -        | [omarchy-git-auto-push.ts](src/omarchy-git-auto-push.ts) | <ul><li><a href="https://git-scm.com/">git</a></li><li><a href="https://man.archlinux.org/man/flock.1.en">flock</a></li></ul>                                                                                                                                                                                                                                                                                         |

## Installation

Clone the repository, enter the directory, and run the installer:

```bash
git clone git@github.com:MarlonPassos-git/omarchy-scripts.git ~/projects/omarchy-scripts
cd ~/projects/omarchy-scripts
npm ci --omit=dev
./scripts/install.ts
```

The installer activates the command shortcuts and Alacritty terminal hints.
Codex notifications and scheduled Git pushes require the separate setup steps in their
documentation.

## Uninstall

```bash
cd ~/projects/omarchy-scripts
./scripts/uninstall.ts
```

The uninstaller removes project-managed keybindings and Alacritty symlinks.
Codex notifications and scheduled Git pushes remain installed.

## Project

See [Contributing](CONTRIBUTING.md) for development and validation. See the
[Changelog](CHANGELOG.md) for user-facing changes.

## License

[MIT](LICENSE)


---
- []
