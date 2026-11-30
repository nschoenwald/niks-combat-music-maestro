# Nik's Combat Music Maestro

[![Foundry VTT](https://img.shields.io/badge/Foundry%20VTT-V14-orange.svg)](https://foundryvtt.com)
[![License](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
[![Latest Release](https://img.shields.io/github/v/release/nschoenwald/niks-combat-music-maestro?color=purple)](https://github.com/nschoenwald/niks-combat-music-maestro/releases/latest)
[![Latest Downloads](https://img.shields.io/github/downloads/nschoenwald/niks-combat-music-maestro/latest/module.zip?label=latest%20downloads)](https://github.com/nschoenwald/niks-combat-music-maestro/releases/latest)
[![Total Downloads](https://img.shields.io/github/downloads/nschoenwald/niks-combat-music-maestro/module.zip?label=total%20downloads)](https://github.com/nschoenwald/niks-combat-music-maestro/releases)

Plays the right music in combat, for **Foundry VTT (v14)** and any game system. Choose your combat playlists, give encounters and tokens their own music, change the track when a boss gets low on HP, and pause the ambience until the fight is over.

> A fork of [Combat Music Master](https://github.com/Elder-Labs-HQ/fvtt-module-combat-music-master) by **Mad Wizard**, maintained for Foundry VTT V14.

---

> [!NOTE]
> **Switching from Combat Music Master?** This module has its own module ID, so it doesn't see the old module's settings. Export your configuration in the old module, disable it, enable this one and import the file under **Combat Playlists**. That brings over your combat playlists, the default playlist and PF2e trait rules. Encounter and token music have to be set again.

---

## ⚡ Quick Navigation

- [🎼 How the Music Is Chosen](#-how-the-music-is-chosen)
- [🎵 Combat Playlists](#-combat-playlists)
- [🎚️ Combining Playlists](#️-combining-playlists)
- [⚔️ Encounter Music](#️-encounter-music)
- [🧙 Token Music](#-token-music)
- [🐉 Pathfinder 2e Trait Rules](#-pathfinder-2e-trait-rules)
- [🔍 Combat Music Inspector](#-combat-music-inspector)
- [⚙️ Settings](#️-settings)
- [🧩 For Module Developers](#-for-module-developers)
- [📦 Installation](#-installation)
- [🙏 Credits](#-credits)
- [❤️ Modules by Nik](#️-modules-by-nik)

---

## 🎼 How the Music Is Chosen

On every turn, all music that applies competes, and the **highest priority wins**:

| Source | Default priority |
|---|---|
| Combat playlist | 0 |
| Default combat playlist (⭐) | 1 |
| Encounter music | 5 |
| Token music | 10 |
| PF2e trait rule | 15 |

Ties are drawn at random. Music that is already playing stays when it's tied for first place, so the music doesn't jump around between turns. Music that no longer exists is skipped and the next best option plays.

When the combat ends, the combat music stops and the paused ambience continues. Both changes crossfade over **Combat Fade** seconds (2 by default).

With **Shuffle Combat Playlists** on (the default), whole playlists start on a random track and keep a random order during the fight. Their playback mode doesn't change. A single track chosen for a token or encounter is unaffected, and so are soundboard and simultaneous playlists. Turn the setting off to have each playlist follow its own playback mode, so a sequential playlist starts on its first track.

## 🎵 Combat Playlists

Open **Game Settings > Configure Settings > Nik's Combat Music Maestro > Combat Playlists**. Tick the playlists that can play in combat, and click a star to make one the default. **Export** and **Import** move this setup between worlds as a JSON file.

## 🎚️ Combining Playlists

A mix plays the tracks of several playlists as one pool. There are two ways to use one:

- **All combat playlists:** in the **Combat Playlists** window, set **When Several Playlists Apply** to **Combine them**. All ticked playlists then play together, and the default star doesn't apply.
- **Encounter, token and trait music:** select several playlists in the playlist field. A single track can only be chosen when exactly one playlist is selected.

How a mix plays:

- A mix competes as one piece of music, with one priority.
- With **Shuffle Combat Playlists** on, every track plays once before the order is reshuffled, and no track plays twice in a row. Every track has the same chance, so a larger playlist plays more often. With shuffle off, the playlists play one after another.
- Each track keeps the volume, fade and audio channel of its own playlist. Nothing is copied, and your playlists keep their playback mode.
- The sidebar's skip buttons follow the mix.
- If the music switches away and back, the mix continues at the same track. With **Pause Tracks** on, it also continues at the same position.
- Deleted tracks are skipped, and new ones join at the next pass.

Tracks set to **Repeat** loop forever and never hand over to the next track. The window warns you about them and offers a **Turn Off Repeat** button.

## ⚔️ Encounter Music

Open the menu in the Combat Tracker's header and choose **Set Encounter Music**. Pick one or more playlists, optionally a single track, and a priority.

## 🧙 Token Music

Open it with the **Combat Music** row in the token configuration, or from the window's header menu. This works for placed tokens and prototype tokens.

- **Use Token Music** turns the token's rules on.
- **Only on This Token's Turn** limits the music to the token's turn.
- **Priority** decides how it competes with other music.
- **Tracked Resource** and the rows below change the music with a value such as HP. A row plays while the value is at or below its percentage: for example the normal theme at 100% and a desperate one at 25%. An empty row stands for any combat playlist.
- **Which Music Plays Now?** checks the rules in the window, even before saving.
- **Apply to Selected Tokens** copies the rules to the other selected tokens.

## 🐉 Pathfinder 2e Trait Rules

In Pathfinder 2e worlds, **Trait Rules** in the module settings link creature traits such as `undead` to music. A rule applies when a non-friendly combatant has the trait.

## 🔍 Combat Music Inspector

Turn on **Enable Combat Music Inspector** to get **Inspect Combat Music** in the Combat Tracker's menu. It lists all competing music with its source and priority, and marks what's playing.

## ⚙️ Settings

| Setting | What it does |
|---|---|
| **Enable Combat Music** | Turns the automation on or off, without a reload. There's also an unbound keybinding for it. |
| **Allow All Playlists** | Token, encounter and trait music can use every playlist. |
| **Pause Ambience** | Pauses what's playing when the combat music starts and resumes it afterwards. |
| **Pause Tracks** | A single track that gets replaced continues where it left off when it comes back. |
| **Shuffle Combat Playlists** | Whole playlists start on a random track and stay in random order during the fight. On by default. |
| **Combat Fade (Seconds)** | Crossfades ambience and combat music when a combat starts and ends. 0 turns it off. A fade is never longer than half the track. |
| **Enable Combat Music Inspector** | Adds the inspector to the Combat Tracker's menu. |
| **Debug Logging** | Writes details to the browser console. |

The music is controlled by the active GM's client. Players only hear it.

## 🧩 For Module Developers

`game.modules.get("niks-combat-music-maestro").api` offers `isEnabled()`, `setEnabled(enabled)`, `toggleEnabled()`, `combineMusic(playlists)`, `setCombatMusic(sound, combat, source)` and `setTokenConfig(token, resource, sounds, priority, turnOnly, active)`. `combineMusic` returns a mix reference that `setTokenConfig` accepts as music.

Hooks: `niks-combat-music-maestro.priorityList` (`list`, `combat`) to add candidates to the `Map`, `niks-combat-music-maestro.musicChanged` (`music`, `source`, `combat`) and `niks-combat-music-maestro.enabledChanged` (`enabled`).

## 📦 Installation

### Via Manifest URL
Paste the following manifest URL into Foundry's **Manifest URL** field:
```
https://github.com/nschoenwald/niks-combat-music-maestro/releases/latest/download/module.json
```

## 🙏 Credits

Based on [Combat Music Master](https://github.com/Elder-Labs-HQ/fvtt-module-combat-music-master) by **Mad Wizard**, licensed under MIT. Thank you for the original module!

---

## ❤️ Modules by Nik

### 🧩 Nik's Tweaks
* **[Nik's Foundry Tweaks](https://github.com/nschoenwald/niks-foundry-tweaks)** – System-independent quality-of-life tweaks and the shared settings dashboard of Nik's Tweaks modules.

### 🎲 D&D 5e Specific
* **[Nik's DnD5e Tweaks](https://github.com/nschoenwald/niks-dnd5e-tweaks)** – Consolidated collection of quality-of-life enhancements and combat automation tweaks for DnD5e.
* **[Nik's Give & Take](https://github.com/nschoenwald/niks-give-and-take)** – Players hand items and money to other characters and the party, and take them from the party's stash.

### ⚔️ Combat & Token Tools
* **[Nik's Action HUD](https://github.com/nschoenwald/niks-action-hud)** – Sleek, modern canvas-docked Action HUD for quick access to attacks, spells, inventory, and utility rolls.
* **[Nik's Combat Music Maestro](https://github.com/nschoenwald/niks-combat-music-maestro)** – Plays the right music in combat, by priority, per encounter and per token, and pauses the ambience until the fight is over.
* **[Nik's Effects Panel](https://github.com/nschoenwald/niks-effects-panel)** – Floating panel next to the sidebar that shows the selected token's active effects, to check, disable or remove them without opening the character sheet.
* **[Nik's Token Tags](https://github.com/nschoenwald/niks-token-tags)** – Automatically numbers duplicate combatant NPCs (A, B, C…) with color-coded letter overlays.
* **[Nik's Shared NPC Initiative](https://github.com/nschoenwald/niks-shared-npc-initiative)** – Groups NPCs of the same type in combat so they share a single initiative roll.
* **[Nik's Movement Control](https://github.com/nschoenwald/niks-movement-control)** – GM controls to toggle player movement and automatically restrict/allow movement on combat start and end.
* **[Nik's Token Motion](https://github.com/nschoenwald/niks-token-motion)** – Tokens hop square by square like miniatures, lift and set down like chess pieces, or glide smoothly, and long moves no longer crawl across the map.
* **[Nik's Tiny Change Logs](https://github.com/nschoenwald/niks-tiny-changelogs)** – Compact, single-line chat messages logging token HP and Temp HP changes.

### 🎨 Visuals & Display
* **[Nik's Dynamic Roll Area](https://github.com/nschoenwald/niks-dynamic-roll-area)** – Dynamically restricts Dice So Nice 3D dice rolling area to exclude the sidebar / chat log across all screen resolutions and window sizes.

### ⚙️ Utilities & System Management
* **[Nik's Settings Locks](https://github.com/nschoenwald/niks-settings-locks)** – Soft-lock and hard-lock client settings and keybindings across all connected players.
* **[Nik's Compendium Search Tweaks](https://github.com/nschoenwald/niks-compendium-search-tweaks)** – Configure which compendium packs are included or excluded from native sidebar search.
* **[Nik's Copy Environment](https://github.com/nschoenwald/niks-copy-environment)** – Copy the list of systems, modules, and versions, and export/import game and player settings.
* **[Nik's Show & Tell](https://github.com/nschoenwald/niks-show-and-tell)** – Share popout images to chat and paste image files directly into chat messages.
* **[Nik's Zoom / Pan Options](https://github.com/nschoenwald/niks-zoom-pan-options)** – Touchpad and scroll wheel pan/zoom controls and canvas navigation enhancements.
* **[Nik's Scene Transformations](https://github.com/nschoenwald/niks-scene-transformations)** – Rotate scenes or add playable space around them, with tokens, walls, lights, tiles and regions moved along so everything stays in place.
* **[Nik's Wall Height](https://github.com/nschoenwald/niks-wall-height)** – Give walls a bottom and top elevation, so tokens, lights and sounds above or below a wall ignore it.
* **[Nik's Scene Defaults](https://github.com/nschoenwald/niks-scene-defaults)** – Set your own defaults for new scenes (grid, vision, fog, lighting, background and more), so you don't have to change them on every scene.
