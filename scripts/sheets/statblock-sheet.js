import {
  prepareAbility, prepareSpecialEffects, prepareRollBonus, normalizeAbilityType, formatSigned,
} from "../ability.js";

export const ABILITY_TYPES = [
  { key: "main",          groupLabel: "Main Actions",           shortLabel: "Main"          },
  { key: "maneuver",      groupLabel: "Maneuvers",              shortLabel: "Maneuver"       },
  { key: "triggered",     groupLabel: "Triggered Actions",      shortLabel: "Triggered"      },
  { key: "freeTriggered", groupLabel: "Triggered Free Actions", shortLabel: "Triggered Free" },
  { key: "free",          groupLabel: "Free Actions",           shortLabel: "Free"           },
  { key: "none",          groupLabel: "No Action",              shortLabel: ""               },
  { key: "malice",        groupLabel: "Malice Actions",         shortLabel: "Malice"         },
  { key: "villain",       groupLabel: "Villain Actions",        shortLabel: "Villain"        },
];

const ABILITY_TYPE_MAP = new Map(ABILITY_TYPES.map(t => [t.key, t]));

/**
 * Factory that returns a sheet class extending the Draw Steel system's NPC sheet.
 * We build it lazily inside the `ready` hook so `game.system.api` is populated.
 */
export function createStatBlockSheet(ParentSheet) {
  return class DrawSteelStatBlockSheet extends ParentSheet {
    static DEFAULT_OPTIONS = {
      classes: ["draw-steel", "statblock-sheet"],
      position: { width: 760, height: 600 },
      window: { resizable: true, icon: "fa-solid fa-scroll" },
      actions: {
        // AppV2 merges DEFAULT_OPTIONS up the prototype chain, so the parent's `roll`
        // and `freeStrike` actions are inherited automatically — no need to redeclare them.
        // We only override `useAbility` and `edit` because the parent's private handlers
        // resolve items via `data-document-id`; our templates use `data-item-id` instead.
        useAbility: this.prototype._onUseAbility,
        edit: this.prototype._onEditItem,
        editStamina: this.prototype._onEditStamina,
        viewEffect: this.prototype._onViewEffect,
        toggleEffect: this.prototype._onToggleEffect,
        deleteEffect: this.prototype._onDeleteEffect,
      },
    };

    static PARTS = {
      statblock: {
        template: "modules/draw-steel-stat-block-styling/templates/statblock.hbs",
        scrollable: [""],
      },
    };

    async _prepareContext(options) {
      const ctx = await super._prepareContext(options);
      const system = this.actor.system;

      // Explicitly set these so our templates always have them regardless of parent context shape.
      ctx.actor = this.actor;
      ctx.system = system;

      // Single pass: partition items, keeping raw item refs for enrichment.
      const abilityItems = [];
      const featureItems = [];
      for (const item of this.actor.items) {
        if (item.type === "ability") abilityItems.push(item);
        else if (item.type === "feature") featureItems.push(item);
      }

      const allAbilities = await Promise.all(abilityItems.map(item => this._prepareAbility(item)));

      ctx.abilities = allAbilities;

      // Effects can live on the actor or be transferred from its items (e.g. a feature's
      // passive effect, or an effect granted by an ability). Foundry only puts the former in
      // `actor.effects`, so walk `allApplicableEffects()` to catch both.
      const effectContext = async effect => ({
        id: effect.id,
        uuid: effect.uuid,
        name: effect.name,
        disabled: effect.disabled,
        active: effect.active,
        sourceName: effect.parent === this.actor ? null : effect.parent?.name,
        canDelete: effect.parent === this.actor,
        enrichedDescription: effect.description
          ? await TextEditor.enrichHTML(effect.description, { relativeTo: effect, secrets: effect.isOwner })
          : "",
      });

      // Effects transferred from a feature are toggled on the feature's own row, so they
      // aren't listed twice; everything else goes in the effects list.
      const featureIds = new Set(featureItems.map(i => i.id));
      const featureEffects = new Map();
      const otherEffects = [];
      for (const effect of this.actor.allApplicableEffects()) {
        const parent = effect.parent;
        if (parent !== this.actor && featureIds.has(parent?.id)) {
          if (!featureEffects.has(parent.id)) featureEffects.set(parent.id, []);
          featureEffects.get(parent.id).push(effect);
        } else {
          otherEffects.push(effect);
        }
      }

      // Convert features to plain objects with enriched ProseMirror descriptions.
      ctx.features = await Promise.all(featureItems.map(async item => {
        const effects = await Promise.all((featureEffects.get(item.id) ?? []).map(effectContext));
        return {
          id: item.id,
          name: item.name,
          effects,
          allDisabled: effects.length > 0 && effects.every(e => !e.active),
          enrichedDescription: item.system.description?.value
            ? await TextEditor.enrichHTML(item.system.description.value, { relativeTo: item, secrets: item.isOwner })
            : "",
        };
      }));

      ctx.effects = await Promise.all(otherEffects.map(effectContext));

      // Group abilities by type in a single pass via a bucket Map.
      const buckets = new Map();
      for (const ability of allAbilities) {
        let bucket = buckets.get(ability.type);
        if (!bucket) { bucket = []; buckets.set(ability.type, bucket); }
        bucket.push(ability);
      }

      const typeKeys = ABILITY_TYPES.map(t => t.key);
      const typeKeySet = new Set(typeKeys);
      const knownTypes = typeKeys.filter(t => buckets.has(t));
      const unknownTypes = [...buckets.keys()].filter(t => !typeKeySet.has(t)).sort();

      ctx.abilityGroups = [...knownTypes, ...unknownTypes].map(type => ({
        type,
        label: ABILITY_TYPE_MAP.get(type)?.groupLabel ?? (type.charAt(0).toUpperCase() + type.slice(1)),
        abilities: buckets.get(type),
      }));

      ctx.immunities = this._formatResistances(system.damage?.immunities);
      ctx.weaknesses = this._formatResistances(system.damage?.weaknesses);

      ctx.characteristics = ["might", "agility", "reason", "intuition", "presence"].map(key => {
        const v = system.characteristics?.[key]?.value ?? 0;
        return {
          key,
          rollKey: key.charAt(0).toUpperCase(),
          label: key.charAt(0).toUpperCase() + key.slice(1),
          value: v,
          formatted: this._formatSigned(v),
        };
      });

      ctx.movementTypes = Array.from(system.movement?.types ?? []);
      ctx.keywordLabels = system.monster?.keywords?.labels ?? "";

      return ctx;
    }

    // The ability's display data lives in ../ability.js, shared with the module's API.
    _prepareAbility(item) {
      return prepareAbility(item);
    }

    _prepareSpecialEffects(item) {
      return prepareSpecialEffects(item);
    }

    _prepareRollBonus(item) {
      return prepareRollBonus(item);
    }

    _normalizeAbilityType(type) {
      return normalizeAbilityType(type);
    }

    _formatResistances(map) {
      if (!map) return [];
      const pairs = map instanceof Map
        ? Array.from(map, ([type, value]) => ({ type, value }))
        : Object.entries(map).map(([type, value]) => ({ type, value }));
      return pairs.filter(r => Number(r.value) !== 0);
    }

    _formatSigned(v) {
      return formatSigned(v);
    }

    _getItemFromTarget(target) {
      const id = target.dataset.itemId ?? target.closest("[data-item-id]")?.dataset.itemId;
      return this.actor.items.get(id) ?? null;
    }

    async _onUseAbility(event, target) {
      const item = this._getItemFromTarget(target);
      if (!item) return;
      if (typeof item.roll === "function") await item.roll();
      else if (typeof item.use === "function") await item.use();
    }

    async _onEditItem(event, target) {
      const item = this._getItemFromTarget(target);
      item?.sheet.render(true);
    }

    _getEffectFromTarget(target) {
      const uuid = target.dataset.effectUuid ?? target.closest("[data-effect-uuid]")?.dataset.effectUuid;
      if (!uuid) return null;
      // Only resolve effects that actually apply to this actor (its own or transferred from its items).
      for (const effect of this.actor.allApplicableEffects()) {
        if (effect.uuid === uuid) return effect;
      }
      return null;
    }

    async _onViewEffect(event, target) {
      const effect = this._getEffectFromTarget(target);
      effect?.sheet.render(true);
    }

    async _onToggleEffect(event, target) {
      const effect = this._getEffectFromTarget(target);
      if (!effect) return;
      event.stopPropagation();
      if (effect.disabled) {
        const ActiveEffectCls = effect.constructor;
        const start = typeof ActiveEffectCls.getEffectStart === "function"
          ? ActiveEffectCls.getEffectStart()
          : undefined;
        await effect.update({
          disabled: false,
          ...(start !== undefined ? { start } : {}),
          "duration.expired": false,
        });
      } else {
        await effect.update({ disabled: true });
      }
    }

    async _onDeleteEffect(event, target) {
      const effect = this._getEffectFromTarget(target);
      if (!effect) return;
      await effect.delete();
    }

    async _onEditStamina(event, target) {
      const current = this.actor.system.stamina?.value ?? 0;
      const max = this.actor.system.stamina?.max ?? 0;
      const result = await foundry.applications.api.DialogV2.prompt({
        window: { title: `Edit Stamina — ${this.actor.name}` },
        content: `
          <div class="form-group">
            <label>Current (max ${max})</label>
            <input type="number" name="value" value="${current}" autofocus />
          </div>`,
        ok: {
          label: "Save",
          callback: (_event, button) => Number(button.form.elements.value.value),
        },
        rejectClose: false,
      });
      if (Number.isFinite(result)) {
        await this.actor.update({ "system.stamina.value": result });
      }
    }
  };
}
