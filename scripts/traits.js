/**
 * Nik's Combat Music Maestro: Pathfinder 2e trait rules. Everything here is inactive in other systems.
 */

import { DEFAULT_TRAIT_PRIORITY, HOOKS, MODULE_ID, TEMPLATE_PATH, debugLog } from "./constants.js";
import { bindPickers, pickerState, playlistChoices, readPicker, trackChoices } from "./form-helpers.js";
import { combineMusic, isCompeting, parseMusic, stringifyMusic } from "./music.js";
import { getSetting, setSetting } from "./settings.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

const isPf2e = () => game.system.id === "pf2e";

class TraitMusicManager extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: `${MODULE_ID}-traits`,
    classes: ["ncmm-app"],
    tag: "form",
    window: {
      contentClasses: ["standard-form"],
      icon: "fa-solid fa-skull",
      title: "NCMM.Traits.Title"
    },
    position: {width: 680, height: "auto"},
    form: {
      closeOnSubmit: true,
      handler: TraitMusicManager.#onSubmit
    },
    actions: {
      addRule: TraitMusicManager.#onAddRule,
      removeRule: TraitMusicManager.#onRemoveRule
    }
  };

  static PARTS = {
    body: {template: `${TEMPLATE_PATH}/trait-rules.hbs`, scrollable: [""]},
    footer: {template: "templates/generic/form-footer.hbs"}
  };

  #rules = null;

  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    this.#rules ??= foundry.utils.deepClone(getSetting("traitRules") ?? []);
    context.rules = this.#rules.map(rule => {
      const {playlistIds, trackId} = pickerState(rule.music);
      return {
        ...rule,
        playlistIds,
        trackId,
        playlists: playlistChoices(playlistIds),
        tracks: trackChoices(playlistIds)
      };
    });
    context.buttons = [{type: "submit", icon: "fa-solid fa-floppy-disk", label: "SETTINGS.Save"}];
    return context;
  }

  async _onRender(context, options) {
    await super._onRender(context, options);
    bindPickers(this.element);
  }

  #readRules() {
    return [...this.element.querySelectorAll(".ncmm-rule[data-index]")].map(row => {
      const value = field => row.querySelector(`[data-field=${field}]`).value;
      const priority = Number.parseFloat(value("priority"));
      return {
        trait: value("trait").trim().toLowerCase(),
        music: readPicker(row),
        priority: Number.isFinite(priority) ? priority : DEFAULT_TRAIT_PRIORITY
      };
    });
  }

  /** @this {TraitMusicManager} */
  static #onAddRule() {
    this.#rules = this.#readRules();
    this.#rules.push({trait: "", music: "", priority: DEFAULT_TRAIT_PRIORITY});
    this.render();
  }

  /** @this {TraitMusicManager} */
  static #onRemoveRule(_event, target) {
    const index = Number(target.closest(".ncmm-rule").dataset.index);
    this.#rules = this.#readRules();
    this.#rules.splice(index, 1);
    this.render();
  }

  /** @this {TraitMusicManager} */
  static async #onSubmit() {
    await setSetting("traitRules", this.#readRules());
  }
}

function addTraitCandidates(list, combat) {
  const rules = getSetting("traitRules") ?? [];
  if ( !rules.length ) return;
  const traits = new Set();
  for ( const combatant of combat.combatants ) {
    const token = combatant.token;
    if ( !isCompeting(combatant) || !token.actor || (token.disposition === CONST.TOKEN_DISPOSITIONS.FRIENDLY) ) continue;
    for ( const trait of token.actor.system?.traits?.value ?? [] ) traits.add(String(trait).toLowerCase());
  }
  for ( const rule of rules ) {
    if ( !rule.music || !traits.has(rule.trait?.toLowerCase()) ) continue;
    debugLog("Trait rule matched", rule);
    list.set({source: `trait:${rule.trait}`, music: rule.music}, rule.priority);
  }
}

export function registerTraits() {
  if ( !isPf2e() ) return;
  game.settings.register(MODULE_ID, "traitRules", {
    scope: "world",
    config: false,
    type: Array,
    default: [],
    onChange: () => Hooks.callAll(HOOKS.configChanged)
  });
  game.settings.registerMenu(MODULE_ID, "traitMusicMenu", {
    name: "NCMM.Traits.MenuName",
    label: "NCMM.Traits.MenuLabel",
    hint: "NCMM.Traits.MenuHint",
    icon: "fa-solid fa-skull",
    type: TraitMusicManager,
    restricted: true
  });
  Hooks.on(HOOKS.priorityList, addTraitCandidates);
}

export function exportTraitRules() {
  if ( !isPf2e() ) return null;
  return (getSetting("traitRules") ?? []).flatMap(rule => {
    const data = parseMusic(rule.music).data;
    if ( !data ) return [];
    if ( data.mix ) {
      return [{trait: rule.trait, priority: rule.priority, playlistNames: data.playlists.map(p => p.name)}];
    }
    return [{
      trait: rule.trait,
      priority: rule.priority,
      playlistName: data.playlist.name,
      trackName: data.track?.name ?? ""
    }];
  });
}

export async function importTraitRules(rules, playlists) {
  if ( !isPf2e() || !Array.isArray(rules) ) return;
  const find = name => playlists.get(name) ?? game.playlists.getName(name);
  const resolved = rules.flatMap(rule => {
    if ( Array.isArray(rule.playlistNames) ) {
      const music = combineMusic(rule.playlistNames.map(find).filter(Boolean));
      return music ? [{trait: rule.trait, priority: rule.priority, music}] : [];
    }
    const playlist = find(rule.playlistName);
    if ( !playlist ) return [];
    const track = rule.trackName ? playlist.sounds.getName(rule.trackName) : null;
    return [{trait: rule.trait, priority: rule.priority, music: stringifyMusic(track ?? playlist)}];
  });
  await setSetting("traitRules", resolved);
}
