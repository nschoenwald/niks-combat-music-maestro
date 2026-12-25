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

Ties are drawn at random. Music that is already playing stays when it's tied for first place, so the music doesn't jump around between turns. Music that can't play is skipped and the next best option plays: deleted music, empty playlists, and whole playlists in soundboard mode.

If nothing applies, for example between the turns of a boss with turn-only music, the ambience comes back until something applies again.

When the combat ends, the combat music stops and the paused ambience continues. Both changes crossfade over **Combat Fade** seconds (2 by default).

You can stop the music or pick another track in the sidebar during a fight. The module leaves that alone until different music wins or the combat ends.

With several combats running, the active one decides the music. When it ends, the next one takes over, and the ambience returns after the last one. If you activate another scene during a fight, its playlist waits and plays after the fight instead of the old scene's.

With **Shuffle Combat Playlists** on (the default), whole playlists start on a random track and keep a random order during the fight. Their playback mode doesn't change. A single track chosen for a token or encounter repeats until the music changes. Simultaneous playlists play all their tracks at once. Turn the setting off to have each playlist follow its own order, so a sequential playlist starts on its first track.

## 🎵 Combat Playlists

Open **Game Settings > Configure Settings > Nik's Combat Music Maestro > Combat Playlists**. Tick the playlists that can play in combat, and click a star to make one the default. **Export** and **Import** move this setup between worlds as a JSON file. The import asks before it changes existing playlists or trait rules.

## 🎚️ Combining Playlists

A mix plays the tracks of several playlists as one pool. There are two ways to use one:

- **All combat playlists:** in the **Combat Playlists** window, set **When Several Playlists Apply** to **Combine them**. All ticked playlists then play together, and the default star doesn't apply.
- **Encounter, token and trait music:** select several playlists in the playlist field. A single track can only be chosen when exactly one playlist is selected.

How a mix plays:

- A mix competes as one piece of music, with one priority.
- With **Shuffle Combat Playlists** on, every track plays once before the order is reshuffled, and no track plays twice in a row. Every track has the same chance, so a larger playlist plays more often. With shuffle off, the playlists play one after another.
- Each track keeps the volume, fade and audio channel of its own playlist. Nothing is copied, and your playlists keep their playback mode.
- The sidebar's skip buttons follow the mix.
- If the music switches away and back, it continues at the same track. With **Pause Tracks** on, it also continues at the same position.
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
- The **play** button previews a row. Only you hear it, and it stops when you close the window.
- **Which Music Plays Now?** checks the rules in the window, even before saving.
- **Apply to Selected Tokens** copies the rules to the other selected tokens.

## 🐉 Pathfinder 2e Trait Rules

In Pathfinder 2e worlds, **Trait Rules** in the module settings link creature traits such as `undead` to music. A rule applies when a non-friendly combatant has the trait. Defeated combatants don't count, and hidden ones only do while **Ignore Hidden Combatants** is off.

## 🔍 Combat Music Inspector

Turn on **Enable Combat Music Inspector** to get **Inspect Combat Music** in the Combat Tracker's menu. It lists all competing music with its source and priority, and marks what's playing.

## ⚙️ Settings

| Setting | What it does |
|---|---|
| **Enable Combat Music** | Turns the automation on or off, without a reload. There's also an unbound keybinding for it. |
| **Allow All Playlists** | Token, encounter and trait music can use every playlist. |
| **Pause Ambience** | Pauses what's playing when the combat music starts and resumes it afterwards. |
| **Pause Tracks** | Music that gets replaced continues where it left off when it comes back. |
| **Shuffle Combat Playlists** | Whole playlists start on a random track and stay in random order during the fight. On by default. |
| **Ignore Defeated Combatants** | Token music and trait rules of defeated combatants no longer compete. On by default. |
| **Ignore Hidden Combatants** | Token music and trait rules of hidden combatants only compete once they're revealed. Off by default. |
| **Combat Fade (Seconds)** | Crossfades ambience and combat music when a combat starts and ends. 0 turns it off. A fade is never longer than half the track. |
| **Enable Combat Music Inspector** | Adds the inspector to the Combat Tracker's menu. |
| **Debug Logging** | Writes details to the browser console. |

The music is controlled by the active GM's client. Players only hear it.

## 🧩 For Module Developers

`game.modules.get("niks-combat-music-maestro").api` offers `isEnabled()`, `setEnabled(enabled)`, `toggleEnabled()`, `combineMusic(playlists)`, `setCombatMusic(sound, combat, source)` and `setTokenConfig(token, resource, sounds, priority, turnOnly, active)`. `combineMusic` returns a mix reference that `setCombatMusic` and `setTokenConfig` accept as music. `setCombatMusic` plays its music over everything else until the combat ends, or until you call it with `null`.

Hooks: `niks-combat-music-maestro.priorityList` (`list`, `combat`) to add candidates to the `Map`, `niks-combat-music-maestro.musicChanged` (`music`, `source`, `combat`) and `niks-combat-music-maestro.enabledChanged` (`enabled`). The last two run on every client.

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

All modules by Nik, with what they do: **[nschoenwald.github.io](https://nschoenwald.github.io/)**
