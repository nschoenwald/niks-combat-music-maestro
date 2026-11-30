# Changelog

All notable changes to this project will be documented in this file.

## [14.3.1] - 2026-11-30

### Changed
- **Foundry 14.371**: Verified with Foundry 14.371. Nothing else changes.

## [14.3.0] - 2026-11-22

### Added
- **Combat Fade**: The music now crossfades when a combat starts and ends, instead of cutting off. A new setting controls the length, from 0 to 10 seconds. The default is 2 seconds, and 0 turns it off.

## [14.2.0] - 2026-11-22

### Added
- **Combine Playlists**: Play the tracks of several playlists as one pool. In the Combat Playlists window, choose to combine all ticked playlists, or select several playlists for an encounter, a token or a trait rule. Each track keeps its own volume and fade, and the sidebar's skip buttons follow the mix.
- **Repeat Warning**: Tracks set to Repeat would never hand over to the next track in a mix. The window now warns about them and can turn Repeat off.

### Changed
- **Shuffle**: Every track now plays once before the order is reshuffled, and no track plays twice in a row. Playlists no longer switch to Shuffle mode in the sidebar during a fight.

## [14.1.0] - 2026-11-22

### Added
- **Shuffle Combat Playlists**: A new setting makes whole playlists start on a random track and play in random order during the fight. Afterwards, each playlist goes back to its own playback mode. It's on by default, and you can turn it off in the module settings.

## [14.0.0] - 2026-11-22

First release of Nik's Combat Music Maestro, a fork of Combat Music Master 2.3.4 by Mad Wizard. It has its own module ID. Export your setup in the old module and import it here to bring over combat playlists, the default playlist and PF2e trait rules. Encounter and token music have to be set again.

### Changed
- **New Look**: All windows follow Foundry's light and dark themes, and the module no longer changes the look of other windows.
- **Translations**: The module can now be translated and ships in English and German.
- **Export and Import**: Moved into the Combat Playlists window.
- **Settings**: Pause Tracks and the Inspector no longer need a reload.

### Fixed
- **Music Jumping Between Turns**: With several combat playlists and no default, the music could change on every turn. Music that's playing now stays when it's tied for first place.
- **HP-Based Music**: Now works for linked actors, such as player characters, and also when a token that isn't currently playing drops below its threshold.
- **Tokens Without a Bar**: A token without a tracked value no longer stops the combat music from working.
- **Prototype Tokens**: The Combat Music window now opens for prototype tokens.
- **Token Sheet Toggle**: Use Token Music now saves reliably from an open token sheet.
- **Tracked Resource in Other Languages**: The resource list is no longer empty when Foundry isn't in English.
- **Ambience**: No longer stops or resumes when you edit a combat that hasn't started, or delete a combat that wasn't playing music. Music also starts reliably when the chosen playlist was already playing as ambience.
- **After Combat**: Combat playlists are stopped properly, and tracks start from the beginning in the next fight.
- **Several GMs**: Only one GM's client controls the music, so changes no longer run twice.
- **Player Errors**: Players no longer get permission errors when the GM changes trait rules.
- **Encounter and Token Music Without Combat Playlists**: With Allow All Playlists, this music now plays even if no combat playlist is ticked.
- **Deleted Music**: A deleted playlist or track no longer blocks the music. The next best option plays.
- **Priorities and Thresholds**: A priority of 0 and decimal values are kept, and rows work in any order.
- **Combat Playlists Window**: Saving can no longer mix up playlists when one was added while the window was open.
- **PF2e Trait Rules**: The rules now load reliably, and imports keep rules that use non-combat playlists.
- **Import**: Incomplete files no longer abort halfway, and new playlists no longer default to soundboard mode.
