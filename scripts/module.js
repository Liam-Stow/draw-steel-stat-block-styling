import { createStatBlockSheet } from "./sheets/statblock-sheet.js";
import { MODULE_ID, prepareAbility, renderAbility } from "./ability.js";

const PARTIALS = [
  "header",
  "stats-row",
  "characteristics",
  "resistances",
  "traits",
  "ability",
  "abilities",
];

// The system's compendium minions carry `flags.core.sheetClass` pointing at its minion sheet,
// which beats the world's default sheet for the `npc` type. We treat that flag as "the default"
// so minions get the stat block too, without rewriting any actor data.
const SYSTEM_MINION_SHEET = "draw-steel.DrawSteelMinionSheet";
const MINION_SETTING = "useForMinions";

Hooks.once("init", async () => {
  game.settings.register(MODULE_ID, MINION_SETTING, {
    name: "Use the stat block for minions",
    hint: "Open minions with this module's stat block instead of the Draw Steel minion sheet. "
      + "Applies to minions whose sheet is set to the system's minion sheet (the compendium default).",
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
    requiresReload: true,
  });

  // Public API: render one ability the way the stat block does, for other modules.
  //   await game.modules.get("draw-steel-stat-block-styling").api.renderAbility(item)
  game.modules.get(MODULE_ID).api = Object.freeze({ renderAbility, prepareAbility });
  const loader = foundry.applications.handlebars.loadTemplates;
  await loader(PARTIALS.map(p => `modules/${MODULE_ID}/templates/partials/${p}.hbs`));
});

Hooks.once("ready", () => {
  const ParentSheet = resolveParentSheet();
  if (!ParentSheet) {
    ui.notifications?.error(
      "Draw Steel Stat Block Styling: could not locate DrawSteelNPCSheet. Is the Draw Steel system active?"
    );
    return;
  }

  const SheetClass = createStatBlockSheet(ParentSheet);

  foundry.documents.collections.Actors.registerSheet(MODULE_ID, SheetClass, {
    types: ["npc"],
    label: "Draw Steel Stat Block",
    makeDefault: false,
  });

  if (game.settings.get(MODULE_ID, MINION_SETTING)) redirectMinionSheet(SheetClass);
});

function redirectMinionSheet(SheetClass) {
  const proto = CONFIG.Actor.documentClass.prototype;
  const original = proto._getSheetClass;
  proto._getSheetClass = function () {
    if (this.type === "npc" && this.getFlag("core", "sheetClass") === SYSTEM_MINION_SHEET) return SheetClass;
    return original.call(this);
  };
}

function resolveParentSheet() {
  const viaApi = game.system?.api?.applications?.sheets?.DrawSteelNPCSheet;
  if (viaApi) return viaApi;

  const npcEntries = CONFIG.Actor?.sheetClasses?.npc ?? {};
  const drawSteelEntry = Object.entries(npcEntries).find(
    ([key]) => key.startsWith("draw-steel.") && /NPCSheet/i.test(key)
  );
  return drawSteelEntry?.[1]?.cls ?? null;
}
