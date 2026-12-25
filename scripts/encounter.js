/**
 * Nik's Combat Music Maestro: encounter music and the Combat Music Inspector.
 */

import { DEFAULT_ENCOUNTER_PRIORITY, HOOKS, MODULE_ID, TEMPLATE_PATH, t, tf } from "./constants.js";
import { bindPickers, pickerState, playlistChoices, readPicker, trackChoices } from "./form-helpers.js";
import { createPriorityList, musicLabel, parseMusic, parsePlayable, stringifyMusic } from "./music.js";
import { getPlayback } from "./playback.js";
import { getSetting, isModuleEnabled } from "./settings.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/**
 * API: play this music in a combat, whatever else competes, until the combat ends. Without music, the normal choice
 * returns.
 * @param {Playlist|PlaylistSound|string|null} sound  A document or a reference, see `combineMusic`.
 * @param {Combat} [combat]
 * @param {string} [source]                           Shown in the inspector.
 */
export function setCombatMusic(sound, combat = game.combat, source = null) {
  const music = typeof sound === "string" ? sound : stringifyMusic(sound);
  return combat?.update({flags: {[MODULE_ID]: {override: music ? {music, source} : null}}});
}

class EncounterMusicConfig extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    classes: ["ncmm-app"],
    tag: "form",
    window: {
      contentClasses: ["standard-form"],
      icon: "fa-solid fa-music",
      title: "NCMM.Encounter.Title"
    },
    position: {width: 420},
    form: {
      closeOnSubmit: true,
      handler: EncounterMusicConfig.#onSubmit
    }
  };

  static PARTS = {
    body: {template: `${TEMPLATE_PATH}/encounter.hbs`},
    footer: {template: "templates/generic/form-footer.hbs"}
  };

  constructor(combat, options = {}) {
    super({id: `${MODULE_ID}-encounter-${combat.id}`, ...options});
    this.combat = combat;
  }

  static open(combat) {
    const existing = foundry.applications.instances.get(`${MODULE_ID}-encounter-${combat.id}`);
    if ( existing ) return existing.render({force: true});
    return new this(combat).render({force: true});
  }

  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const {playlistIds, trackId} = pickerState(this.combat.getFlag(MODULE_ID, "music"));
    context.rootId = this.id;
    context.playlists = playlistChoices(playlistIds);
    context.tracks = trackChoices(playlistIds);
    context.selectedPlaylists = playlistIds;
    context.selectedTrack = trackId;
    context.priority = this.combat.getFlag(MODULE_ID, "priority") ?? DEFAULT_ENCOUNTER_PRIORITY;
    context.buttons = [{type: "submit", icon: "fa-solid fa-floppy-disk", label: "SETTINGS.Save"}];
    return context;
  }

  async _onRender(context, options) {
    await super._onRender(context, options);
    bindPickers(this.element);
  }

  /** @this {EncounterMusicConfig} */
  static async #onSubmit(_event, _form, submitData) {
    await this.combat.update({flags: {[MODULE_ID]: {
      music: readPicker(this.element.querySelector(".ncmm-picker")),
      priority: submitData.object.priority ?? DEFAULT_ENCOUNTER_PRIORITY
    }}});
  }
}

class CombatMusicInspector extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: `${MODULE_ID}-inspector`,
    classes: ["ncmm-app"],
    tag: "section",
    window: {
      icon: "fa-solid fa-waveform-lines",
      title: "NCMM.Inspector.Title"
    },
    position: {width: 520, height: "auto"}
  };

  static PARTS = {
    body: {template: `${TEMPLATE_PATH}/inspector.hbs`, scrollable: [""]}
  };

  #sourceLabel(combat, source) {
    if ( source === "settings" ) return t("Inspector.SourceSettings");
    if ( source === "encounter" ) return t("Inspector.SourceEncounter");
    if ( source?.startsWith("trait:") ) return tf("Inspector.SourceTrait", {trait: source.slice(6)});
    if ( source === "api" ) return t("Inspector.SourceApi");
    const token = combat?.combatants.find(c => c.tokenId === source)?.token;
    return token ? tf("Inspector.SourceToken", {name: token.name}) : (source ?? "");
  }

  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const combat = game.combat;
    context.candidates = [];
    if ( !isModuleEnabled() ) context.reason = tf("Inspector.Disabled", {title: t("Title")});
    else if ( !combat?.started ) context.reason = t("Inspector.NotStarted");
    if ( context.reason ) return context;

    const playback = getPlayback();
    const isOwner = playback.combatId === combat.id;
    const entries = [...createPriorityList(combat, playback.music).entries()];
    context.candidates = entries.sort((a, b) => b[1] - a[1]).map(([choice, priority]) => {
      const parsed = parsePlayable(choice.music);
      return {
        label: parsed.data ? musicLabel(parsed.data) : `${choice.music} (${parsed.message ?? ""})`,
        source: this.#sourceLabel(combat, choice.source),
        priority,
        isWinner: isOwner && (choice.music === playback.music) && (choice.source === playback.source)
      };
    });
    const winner = parseMusic(playback.music).data;
    context.reason = winner
      ? tf("Inspector.Playing", {
        music: musicLabel(winner),
        source: this.#sourceLabel(game.combats.get(playback.combatId), playback.source)
      })
      : t("Inspector.NothingPlaying");
    return context;
  }
}

function addContextOptions(_tracker, options) {
  const viewed = () => ui.combat?.viewed ?? game.combat;
  options.unshift({
    label: "NCMM.Encounter.Menu",
    icon: "fa-solid fa-music",
    visible: () => game.user.isGM && !!viewed(),
    onClick: () => EncounterMusicConfig.open(viewed())
  });
  options.unshift({
    label: "NCMM.Inspector.Menu",
    icon: "fa-solid fa-waveform-lines",
    visible: () => game.user.isGM && getSetting("enableInspector"),
    onClick: () => {
      const app = foundry.applications.instances.get(CombatMusicInspector.DEFAULT_OPTIONS.id)
        ?? new CombatMusicInspector();
      app.render({force: true});
    }
  });
}

function refreshInspector() {
  const app = foundry.applications.instances.get(CombatMusicInspector.DEFAULT_OPTIONS.id);
  if ( app?.rendered ) app.render();
}

export function registerEncounterHooks() {
  Hooks.on("getCombatContextOptions", addContextOptions);
  Hooks.on(HOOKS.musicChanged, refreshInspector);
  Hooks.on(HOOKS.enabledChanged, refreshInspector);
  Hooks.on("combatTurnChange", refreshInspector);
}
