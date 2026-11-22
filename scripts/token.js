/**
 * Nik's Combat Music Maestro: per-token music rules.
 */

import { DEFAULT_TOKEN_PRIORITY, MODULE_ID, TEMPLATE_PATH, t, tf } from "./constants.js";
import { fillTrackSelect, playlistChoices, trackChoices } from "./form-helpers.js";
import { getTrackedAttribute, musicLabel, parseMusic, resolveTokenMusic, stringifyMusic } from "./music.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

const appId = token => `${MODULE_ID}-token-${token.id ?? `prototype-${token.actor?.id}`}`;

class TokenMusicConfig extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    classes: ["ncmm-app"],
    tag: "form",
    window: {
      contentClasses: ["standard-form"],
      icon: "fa-solid fa-music"
    },
    position: {width: 620, height: "auto"},
    form: {
      closeOnSubmit: true,
      handler: TokenMusicConfig.#onSubmit
    },
    actions: {
      addTrack: TokenMusicConfig.#onAddTrack,
      removeTrack: TokenMusicConfig.#onRemoveTrack,
      previewRow: TokenMusicConfig.#onPreviewRow,
      stopRow: TokenMusicConfig.#onStopRow,
      previewRule: TokenMusicConfig.#onPreviewRule,
      applyToControlled: TokenMusicConfig.#onApplyToControlled
    }
  };

  static PARTS = {
    body: {template: `${TEMPLATE_PATH}/token-music.hbs`},
    footer: {template: "templates/generic/form-footer.hbs"}
  };

  constructor(token, options = {}) {
    super({id: appId(token), ...options});
    this.token = token;
    const get = key => token.getFlag(MODULE_ID, key);
    this.#state = {
      musicList: foundry.utils.deepClone(get("musicList")) ?? [["", 100]],
      resource: get("resource") ?? "",
      priority: get("priority") ?? DEFAULT_TOKEN_PRIORITY,
      active: get("active") ?? false,
      turnOnly: get("turnOnly") ?? false
    };
  }

  static open(token) {
    const existing = foundry.applications.instances.get(appId(token));
    if ( existing ) return existing.render({force: true});
    return new this(token).render({force: true});
  }

  #state;

  get title() {
    return tf("Token.Title", {name: this.token.name});
  }

  #attributeChoices() {
    const token = this.token;
    const TokenDocument = foundry.utils.getDocumentClass("Token");
    const usesTrackable = !foundry.utils.isEmpty(CONFIG.Actor.trackableAttributes);
    const source = (token.actor?.system instanceof foundry.abstract.DataModel) && usesTrackable
      ? token.actor?.type : token.actor?.system;
    const choices = TokenDocument.getTrackedAttributeChoices(TokenDocument.getTrackedAttributes(source));
    const barGroup = game.i18n.localize("TOKEN.BarAttributes");
    return choices.filter(choice => choice.group === barGroup);
  }

  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const state = this.#state;
    const attribute = getTrackedAttribute(this.token, state.resource);
    context.attributes = this.#attributeChoices();
    context.resource = state.resource || attribute?.attribute || "";
    context.resourceValue = attribute?.value ?? "";
    context.resourceMax = attribute?.max ?? "";
    context.active = state.active;
    context.turnOnly = state.turnOnly;
    context.priority = state.priority;
    context.rows = state.musicList.map(([music, threshold], index) => {
      const parsed = parseMusic(music);
      const playlistId = parsed.data?.playlist.id ?? "";
      return {
        index,
        threshold,
        isFirst: index === 0,
        playlistId,
        trackId: parsed.data?.track?.id ?? "",
        playlists: playlistChoices(playlistId),
        tracks: trackChoices(playlistId),
        error: parsed.error ? parsed.message : ""
      };
    });
    context.hasErrors = context.rows.some(row => row.error);
    context.buttons = [{type: "submit", icon: "fa-solid fa-floppy-disk", label: "SETTINGS.Save"}];
    return context;
  }

  async _onRender(context, options) {
    await super._onRender(context, options);
    for ( const select of this.element.querySelectorAll("select[data-field=playlist]") ) {
      select.addEventListener("change", () => {
        fillTrackSelect(select.closest(".ncmm-rule").querySelector("select[data-field=track]"), select.value);
      });
    }
    this.element.querySelector("select[name=resource]")?.addEventListener("change", event => {
      const attribute = getTrackedAttribute(this.token, event.currentTarget.value);
      this.element.querySelector("[data-resource-value]").value = attribute?.value ?? "";
      this.element.querySelector("[data-resource-max]").value = attribute?.max ?? "";
    });
  }

  #readRows() {
    return [...this.element.querySelectorAll(".ncmm-rule[data-index]")].map(row => {
      const playlist = game.playlists.get(row.querySelector("[data-field=playlist]").value);
      const track = playlist?.sounds.get(row.querySelector("[data-field=track]").value);
      const threshold = Number.parseFloat(row.querySelector("[data-field=threshold]").value);
      return [stringifyMusic(track ?? playlist), Number.isFinite(threshold) ? Math.clamp(threshold, 0, 100) : 0];
    });
  }

  #readForm() {
    const el = this.element;
    const priority = Number.parseFloat(el.querySelector("input[name=priority]").value);
    return {
      musicList: this.#readRows(),
      resource: el.querySelector("select[name=resource]").value,
      active: el.querySelector("input[name=active]").checked,
      priority: Number.isFinite(priority) ? priority : DEFAULT_TOKEN_PRIORITY,
      turnOnly: el.querySelector("input[name=turnOnly]").checked
    };
  }

  /** The form's data as it gets stored: highest threshold first. */
  #readSubmitData() {
    const data = this.#readForm();
    data.musicList.sort((a, b) => b[1] - a[1]);
    return data;
  }

  #rowMusic(target) {
    const index = Number(target.closest(".ncmm-rule").dataset.index);
    return parseMusic(this.#readRows()[index]?.[0]);
  }

  /** @this {TokenMusicConfig} */
  static #onAddTrack() {
    this.#state = this.#readForm();
    const last = this.#state.musicList.at(-1)?.[1] ?? 100;
    this.#state.musicList.push(["", Math.floor(last / 2)]);
    this.render();
  }

  /** @this {TokenMusicConfig} */
  static #onRemoveTrack(_event, target) {
    const index = Number(target.closest(".ncmm-rule").dataset.index);
    this.#state = this.#readForm();
    this.#state.musicList.splice(index, 1);
    this.render();
  }

  /** @this {TokenMusicConfig} */
  static #onPreviewRow(_event, target) {
    const {data} = this.#rowMusic(target);
    if ( !data ) return ui.notifications.warn("NCMM.Token.NoRowMusic", {localize: true});
    ui.notifications.info(tf("Token.Previewing", {music: musicLabel(data)}));
    if ( data.track ) data.playlist.playSound(data.track);
    else data.playlist.playAll();
  }

  /** @this {TokenMusicConfig} */
  static #onStopRow(_event, target) {
    const {data} = this.#rowMusic(target);
    if ( !data ) return;
    if ( data.track ) data.playlist.stopSound(data.track);
    else data.playlist.stopAll();
  }

  /** @this {TokenMusicConfig} */
  static #onPreviewRule() {
    const form = this.#readForm();
    const music = resolveTokenMusic(this.token, {...form, active: true});
    const {data} = parseMusic(music);
    if ( !data ) return ui.notifications.warn(tf("Token.NoMusic", {name: this.token.name}));
    ui.notifications.info(tf("Token.WouldPlay", {name: this.token.name, music: musicLabel(data)}));
  }

  /** @this {TokenMusicConfig} */
  static async #onApplyToControlled() {
    const targets = (canvas?.tokens?.controlled ?? []).map(c => c.document).filter(d => d.id !== this.token.id);
    if ( !targets.length ) return ui.notifications.warn("NCMM.Token.NoControlled", {localize: true});
    const data = this.#readSubmitData();
    await canvas.scene.updateEmbeddedDocuments("Token",
      targets.map(token => ({_id: token.id, flags: {[MODULE_ID]: data}})));
    ui.notifications.info(tf("Token.Applied", {count: targets.length}));
  }

  /** @this {TokenMusicConfig} */
  static async #onSubmit() {
    await this.token.update({flags: {[MODULE_ID]: this.#readSubmitData()}});
  }
}

/** The stored token behind a token sheet, not the sheet's unsaved preview. */
function getConfigToken(app) {
  return app.isPrototype ? (app.actor?.prototypeToken ?? null) : (app.document ?? null);
}

function addHeaderControl(app, controls) {
  if ( !game.user.isGM || !getConfigToken(app) ) return;
  controls.unshift({
    action: "ncmmCombatMusic",
    label: "NCMM.Token.Header",
    icon: "fa-solid fa-music",
    onClick: () => TokenMusicConfig.open(getConfigToken(app))
  });
}

function injectConfigRow(app, html) {
  if ( !game.user.isGM || html.querySelector(".ncmm-token-row") ) return;
  const token = getConfigToken(app);
  const anchor = html.querySelector("[name=name]")?.closest(".form-group");
  if ( !token || !anchor ) return;

  const row = document.createElement("div");
  row.className = "form-group ncmm-token-row";
  const label = document.createElement("label");
  label.textContent = t("Token.Header");
  const fields = document.createElement("div");
  fields.className = "form-fields";

  const toggle = document.createElement("input");
  toggle.type = "checkbox";
  toggle.checked = !!token.getFlag(MODULE_ID, "active");
  toggle.setAttribute("aria-label", t("Token.Active"));
  toggle.dataset.tooltip = "NCMM.Token.Active";
  toggle.addEventListener("change", event => {
    event.stopPropagation();
    token.update({flags: {[MODULE_ID]: {active: toggle.checked}}});
  });

  const button = document.createElement("button");
  button.type = "button";
  button.innerHTML = `<i class="fa-solid fa-music" inert></i> ${foundry.utils.escapeHTML(t("Token.Open"))}`;
  button.addEventListener("click", event => {
    event.preventDefault();
    event.stopPropagation();
    TokenMusicConfig.open(token);
  });

  fields.append(toggle, button);
  row.append(label, fields);
  anchor.after(row);
}

export function registerTokenHooks() {
  Hooks.on("getHeaderControlsTokenApplication", addHeaderControl);
  Hooks.on("renderTokenConfig", injectConfigRow);
  Hooks.on("renderPrototypeTokenConfig", injectConfigRow);
}
