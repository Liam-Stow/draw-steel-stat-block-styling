/**
 * One ability's display data and HTML, shared by the stat block sheet and the public API
 * (`game.modules.get("draw-steel-stat-block-styling").api`).
 */
export const MODULE_ID = "draw-steel-stat-block-styling";
export const ABILITY_PARTIAL = `modules/${MODULE_ID}/templates/partials/ability.hbs`;

/** The display data the `ability` partial renders. */
export async function prepareAbility(item) {
  const sys = item.system;
  const baseType = normalizeAbilityType(sys.type);
  const normalizedType = (sys.resource > 0 && baseType === "none") ? "malice" : baseType;

  const rollText = typeof sys.powerRollText === "function"
    ? tier => sys.powerRollText(tier)
    : () => Promise.resolve("");
  const [tier1Text, tier2Text, tier3Text] = await Promise.all([1, 2, 3].map(rollText));

  return {
    id: item.id,
    name: item.name,
    img: item.img,
    type: normalizedType,
    resource: sys.resource ?? null,
    isSignature: sys.category === "signature",
    keywords: item.system.formattedLabels?.keywords ?? "",
    distance: item.system.formattedLabels?.distance ?? "",
    target: item.system.formattedLabels?.target ?? "",
    trigger: sys.trigger,
    rollEnabled: !!sys.power?.roll?.enabled,
    hasTiers: !!(tier1Text || tier2Text || tier3Text),
    ...prepareRollBonus(item),
    ...(await prepareSpecialEffects(item)),
    tier1Text,
    tier2Text,
    tier3Text,
  };
}

/**
 * Build the display data for an ability's special effects (Effect, Spend, Persistent, ...).
 * Draw Steel 1.1 replaced `system.effect.before` / `.after` and `system.spend` with a
 * `system.effects` collection of SpecialEffect pseudo-documents, each carrying its own
 * label and a `before` flag saying which side of the power roll it renders on.
 * Descriptions are enriched so inline roll links and @UUID refs stay functional.
 */
export async function prepareSpecialEffects(item) {
  const sys = item.system;
  // Secret blocks are stripped unless asked for; show them to owners (GMs included) only.
  const opts = { relativeTo: item, secrets: item.isOwner };
  const beforeEffects = [];
  const afterEffects = [];
  const enrich = text => (text ? TextEditor.enrichHTML(text, opts) : Promise.resolve(""));

  const specialEffects = sys.effects?.sortedContents;
  if (specialEffects) {
    for (const effect of specialEffects) {
      const entry = { label: effect.label, text: await enrich(effect.description) };
      if (entry.label || entry.text) (effect.before ? beforeEffects : afterEffects).push(entry);
    }
    return { beforeEffects, afterEffects };
  }

  // Pre-1.1 systems, where effects were flat fields on the ability.
  if (sys.effect?.before) beforeEffects.push({ label: "", text: await enrich(sys.effect.before) });
  if (sys.effect?.after) afterEffects.push({ label: "", text: await enrich(sys.effect.after) });
  if (sys.spend?.text) {
    afterEffects.push({
      label: `Spend ${sys.spend.value ?? ""}`.trim(),
      text: await enrich(sys.spend.text),
    });
  }
  return { beforeEffects, afterEffects };
}

/**
 * Resolve the power roll bonus shown next to an ability name.
 * The bonus comes from `power.roll.formula`, not `power.characteristic.value` — the
 * latter is a sentinel (-5) whenever the ability's roll isn't characteristic-based.
 */
export function prepareRollBonus(item) {
  const power = item.system.power;
  const formula = power?.roll?.formula ?? "";
  const usesCharacteristic = formula.includes("@chr");

  let bonus;
  try {
    bonus = Roll.safeEval(Roll.replaceFormulaData(formula, item.getRollData(), { missing: "0" }));
  } catch {
    bonus = 0;
  }

  return {
    characteristicValue: formatSigned(bonus),
    characteristicKey: usesCharacteristic ? power?.characteristic?.key : null,
  };
}

export function normalizeAbilityType(type) {
  return type === "action" ? "main" : (type ?? "main");
}

export function formatSigned(v) {
  const n = Number(v) || 0;
  return n >= 0 ? `+${n}` : `${n}`;
}

/**
 * The HTML of one ability as the stat block shows it, for use outside the sheet (a tooltip,
 * a chat card, another module's panel). It is wrapped in `.ds-statblock.ds-ability-standalone`,
 * which carries the stat block's colours and fonts, and has no sheet buttons (use, edit).
 * @param {Item} item  An ability item.
 * @returns {Promise<string>}
 */
export async function renderAbility(item) {
  if (item?.type !== "ability") throw new Error(`${MODULE_ID} | renderAbility needs an ability item`);
  const data = await prepareAbility(item);
  const html = await foundry.applications.handlebars.renderTemplate(ABILITY_PARTIAL, { ...data, standalone: true });
  return `<div class="ds-statblock ds-ability-standalone">${html}</div>`;
}
