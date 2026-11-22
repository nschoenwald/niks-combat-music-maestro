/**
 * Nik's Combat Music Maestro: the Combat Playlists window.
 */

import { MODULE_ID, TEMPLATE_PATH } from "./constants.js";
import { getSetting, setSetting } from "./settings.js";
import { exportMusicConfig, importMusicConfig } from "./transfer.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

export class PlaylistManager extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: `${MODULE_ID}-playlists`,
    classes: ["ncmm-app"],
    tag: "form",
    window: {
      contentClasses: ["standard-form"],
      icon: "fa-solid fa-music",
      title: "NCMM.Playlists.Title"
    },
    position: {width: 420},
    form: {
      closeOnSubmit: true,
      handler: PlaylistManager.#onSubmit
    },
    actions: {
      toggleDefault: PlaylistManager.#onToggleDefault,
      exportConfig: () => exportMusicConfig(),
      importConfig: PlaylistManager.#onImport
    }
  };

  static PARTS = {
    body: {template: `${TEMPLATE_PATH}/playlists.hbs`, scrollable: [".ncmm-list"]},
    footer: {template: "templates/generic/form-footer.hbs"}
  };

  #search = new foundry.applications.ux.SearchFilter({
    inputSelector: "input[type=search]",
    contentSelector: ".ncmm-list",
    callback: this.#onSearch.bind(this)
  });

  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const defaultPlaylist = getSetting("defaultPlaylist");
    context.defaultPlaylist = defaultPlaylist;
    context.playlists = game.playlists.contents.map(p => ({
      id: p.id,
      name: p.name,
      active: !!p.getFlag(MODULE_ID, "combat"),
      isDefault: p.id === defaultPlaylist
    }));
    context.buttons = [{type: "submit", icon: "fa-solid fa-floppy-disk", label: "SETTINGS.Save"}];
    return context;
  }

  async _onRender(context, options) {
    await super._onRender(context, options);
    this.#search.bind(this.element);
    for ( const checkbox of this.element.querySelectorAll("input[data-playlist]") ) {
      checkbox.addEventListener("change", () => {
        if ( !checkbox.checked && (this.#defaultInput.value === checkbox.dataset.playlist) ) this.#setDefault("");
      });
    }
  }

  _tearDown(options) {
    super._tearDown(options);
    this.#search.unbind();
  }

  get #defaultInput() {
    return this.element.querySelector("input[name=defaultPlaylist]");
  }

  #setDefault(id) {
    this.#defaultInput.value = id;
    for ( const button of this.element.querySelectorAll("[data-action=toggleDefault]") ) {
      const active = button.dataset.playlist === id;
      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", String(active));
      button.querySelector("i").className = `${active ? "fa-solid" : "fa-regular"} fa-star`;
    }
  }

  #onSearch(_event, query, rgx, html) {
    for ( const li of html.children ) {
      const name = li.querySelector(".ncmm-playlist-name")?.textContent.trim() ?? "";
      li.hidden = !!query && !rgx.test(foundry.applications.ux.SearchFilter.cleanQuery(name));
    }
  }

  /** @this {PlaylistManager} */
  static #onToggleDefault(_event, target) {
    const id = target.dataset.playlist;
    const next = this.#defaultInput.value === id ? "" : id;
    if ( next ) this.element.querySelector(`input[data-playlist="${id}"]`).checked = true;
    this.#setDefault(next);
  }

  /** @this {PlaylistManager} */
  static async #onImport() {
    if ( await importMusicConfig() ) this.render();
  }

  /** @this {PlaylistManager} */
  static async #onSubmit(_event, _form, submitData) {
    const data = foundry.utils.expandObject(submitData.object);
    const updates = [];
    for ( const playlist of game.playlists ) {
      if ( !(playlist.id in (data.combat ?? {})) ) continue; // Created while this window was open.
      const active = !!data.combat[playlist.id];
      if ( !!playlist.getFlag(MODULE_ID, "combat") !== active ) {
        updates.push({_id: playlist.id, flags: {[MODULE_ID]: {combat: active}}});
      }
    }
    if ( updates.length ) await foundry.documents.Playlist.updateDocuments(updates);
    await setSetting("defaultPlaylist", data.defaultPlaylist ?? "");
  }
}

export function registerPlaylistMenu() {
  game.settings.registerMenu(MODULE_ID, "combatMusicMenu", {
    name: "NCMM.Playlists.MenuName",
    label: "NCMM.Playlists.MenuLabel",
    hint: "NCMM.Playlists.MenuHint",
    icon: "fa-solid fa-music",
    type: PlaylistManager,
    restricted: true
  });
}
