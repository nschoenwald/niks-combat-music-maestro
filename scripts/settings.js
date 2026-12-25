/**
 * Nik's Combat Music Maestro: settings and keybinding.
 */

import { HOOKS, MODULE_ID, t, tf } from "./constants.js";

export const getSetting = name => game.settings.get(MODULE_ID, name);
export const setSetting = (name, value) => game.settings.set(MODULE_ID, name, value);
export const isModuleEnabled = () => getSetting("enabled") !== false;

/** Flip the module's automation on or off. */
export async function toggleEnabled() {
  const enabled = !isModuleEnabled();
  await setSetting("enabled", enabled);
  ui.notifications.info(tf(enabled ? "Notify.Enabled" : "Notify.Disabled", {title: t("Title")}));
  return enabled;
}

export function registerSettings() {
  const visible = (key, type, defaultValue, extra = {}) => game.settings.register(MODULE_ID, key, {
    name: `NCMM.Settings.${key}.Name`,
    hint: `NCMM.Settings.${key}.Hint`,
    scope: "world",
    config: true,
    type,
    default: defaultValue,
    ...extra
  });
  const hidden = (key, type, defaultValue, extra = {}) => game.settings.register(MODULE_ID, key, {
    scope: "world",
    config: false,
    type,
    default: defaultValue,
    ...extra
  });
  const refresh = {onChange: () => Hooks.callAll(HOOKS.configChanged)};

  visible("enabled", Boolean, true, {onChange: enabled => Hooks.callAll(HOOKS.enabledChanged, enabled)});
  visible("allowAllPlaylists", Boolean, false);
  visible("pauseAmbience", Boolean, true);
  visible("pauseTrack", Boolean, true);
  visible("shufflePlaylists", Boolean, true);
  visible("ignoreDefeated", Boolean, true, refresh);
  visible("ignoreHidden", Boolean, false, refresh);
  visible("combatFade", Number, 2, {range: {min: 0, max: 10, step: 0.5}});
  visible("enableInspector", Boolean, false);
  visible("debugLogging", Boolean, false);
  hidden("combatPlaylistMode", String, "pick", refresh);
  hidden("defaultPlaylist", String, "", refresh);

  // What the module is playing, see `playback.js`.
  hidden("playback", Object, {}, {onChange: () => Hooks.callAll(HOOKS.playbackChanged)});

  // Used until 14.3, see `migration.js`.
  hidden("pausedAmbienceSounds", Array, []);

  game.keybindings.register(MODULE_ID, "toggleEnabled", {
    name: "NCMM.Keybinding.Name",
    hint: "NCMM.Keybinding.Hint",
    editable: [],
    restricted: true,
    onDown: () => {
      toggleEnabled();
      return true;
    }
  });
}
