import { CATEGORY_DEFS } from "./catalog.js";
import { createBuildDocument, normalizeBuildDocument } from "./buildDocument.js";
import { CURRENT_PATCH_SNAPSHOT, normalizePatchSnapshot } from "./calculation/patchSnapshot.js";
import { TLIDB_SS13_FLAT_CHANGES } from "./data/tlidbSs13FlatChanges.generated.js";

// Both editors use the same document migration and normalization. Keeping it
// separate lets SS14 start without constructing the historical calculators.
const VERIFIED_SS13_DELETION_KEYS = new Set(
  (TLIDB_SS13_FLAT_CHANGES.verifiedDeletions ?? []).map(
    ({ category, itemId }) => `${category}:${itemId}`,
  ),
);

function normalizeGearCrafts(input) {
  if (!input || typeof input !== "object") return {};

  return Object.fromEntries(
    Object.entries(input)
      .filter(([itemId, affixes]) => typeof itemId === "string" && affixes && typeof affixes === "object")
      .map(([itemId, affixes]) => [
        itemId,
        Object.fromEntries(
          Object.entries(affixes)
            .filter(([affixId, config]) => typeof affixId === "string" && config && typeof config === "object")
            .map(([affixId, config]) => [
              affixId,
              {
                tierId: typeof config.tierId === "string" ? config.tierId : "",
                rolls:
                  config.rolls && typeof config.rolls === "object"
                    ? Object.fromEntries(
                        Object.entries(config.rolls)
                          .map(([rollKey, value]) => [rollKey, Number(value)])
                          .filter(([, value]) => Number.isFinite(value)),
                      )
                    : {},
              },
            ])
            .filter(([, config]) => config.tierId),
        ),
      ])
      .filter(([, affixes]) => Object.keys(affixes).length),
  );
}

function normalizeBooleanMap(input) {
  if (!input || typeof input !== "object") return {};

  return Object.fromEntries(
    Object.entries(input)
      .filter(([itemId]) => typeof itemId === "string")
      .map(([itemId, value]) => [itemId, Boolean(value)]),
  );
}

function normalizeLegendaryDraftMap(input) {
  if (!input || typeof input !== "object") return {};
  return Object.fromEntries(
    Object.entries(input)
      .filter(([itemId, draft]) => typeof itemId === "string" && draft && typeof draft === "object")
      .map(([itemId, draft]) => [itemId, {
        ...draft,
        corrodedSlotIds: Array.isArray(draft.corrodedSlotIds)
          ? [...new Set(draft.corrodedSlotIds.filter((slotId) => typeof slotId === "string" && slotId))]
          : [],
      }]),
  );
}

export function createDefaultBuild(locale = "ko") {
  const document = createBuildDocument(locale);
  return {
    ...document,
    patchSnapshot: { ...CURRENT_PATCH_SNAPSHOT },
    selections: Object.fromEntries(
      CATEGORY_DEFS.filter((category) => category.id !== "lobby").map((category) => [
        category.id,
        [],
      ]),
    ),
  };
}

const GEAR_COMPATIBILITY_PROJECTIONS = [
  ["gearAffixes", "affixText"],
  ["gearRolls", "rolls"],
  ["gearCrafts", "crafts"],
  ["gearCorruptions", "corrupted"],
];

function sameSerializableValue(left, right) {
  if (Object.is(left, right)) return true;
  if (Array.isArray(left) || Array.isArray(right)) {
    return Array.isArray(left)
      && Array.isArray(right)
      && left.length === right.length
      && left.every((value, index) => sameSerializableValue(value, right[index]));
  }
  if (!left || !right || typeof left !== "object" || typeof right !== "object") return false;
  const leftKeys = Object.keys(left).sort();
  const rightKeys = Object.keys(right).sort();
  return leftKeys.length === rightKeys.length
    && leftKeys.every((key, index) => (
      key === rightKeys[index]
      && sameSerializableValue(left[key], right[key])
    ));
}

function prepareGearSelectionCompatibility(input) {
  const priorSelection = input?.selectionProjection?.gear;
  const nextSelection = input?.selections?.gear;
  const sourceSlots = input?.gear?.slots;
  if (
    !Array.isArray(priorSelection)
    || !Array.isArray(nextSelection)
    || !Array.isArray(sourceSlots)
    || sameSerializableValue(priorSelection, nextSelection)
  ) return input;

  let prepared = input;
  for (const [mapField, slotField] of GEAR_COMPATIBILITY_PROJECTIONS) {
    const incoming = input?.[mapField];
    if (!incoming || typeof incoming !== "object" || Array.isArray(incoming)) continue;
    const sourceProjection = {};
    for (const slot of sourceSlots) {
      if (slot?.itemId && Object.hasOwn(slot, slotField)) {
        sourceProjection[slot.itemId] = slot[slotField];
      }
    }
    const staleKeys = Object.keys(sourceProjection).filter((itemId) => (
      nextSelection.includes(itemId)
      && Object.hasOwn(incoming, itemId)
      && sameSerializableValue(incoming[itemId], sourceProjection[itemId])
    ));
    if (!staleKeys.length) continue;
    const nextMap = { ...incoming };
    for (const itemId of staleKeys) delete nextMap[itemId];
    if (prepared === input) prepared = { ...input };
    prepared[mapField] = nextMap;
  }
  return prepared;
}

function normalizeEngineBuildDocument(input) {
  const preparedInput = prepareGearSelectionCompatibility(input);
  const migrated = normalizeBuildDocument(preparedInput);
  if (Number.isFinite(Number(input?.schemaVersion))) return migrated;

  const nestedKeys = ["hero", "skills", "gear", "talents", "divinity", "pact", "conditions", "calculation"];
  const nestedOverrides = Object.fromEntries(
    nestedKeys.filter((key) => Object.hasOwn(input ?? {}, key)).map((key) => [key, input[key]]),
  );
  return Object.keys(nestedOverrides).length
    ? normalizeBuildDocument({ ...migrated, ...nestedOverrides })
    : migrated;
}

function quarantineUnavailableSelections(selections, calculation) {
  const unavailableByKey = new Map();
  const existing = Array.isArray(calculation?.unavailableSelections)
    ? calculation.unavailableSelections
    : [];

  for (const entry of existing) {
    const categoryId = typeof entry?.categoryId === "string" ? entry.categoryId : "";
    const itemId = typeof entry?.itemId === "string" ? entry.itemId : "";
    const slotIndex = Math.max(0, Math.round(Number(entry?.slotIndex) || 0));
    if (!categoryId || !itemId) continue;
    unavailableByKey.set(`${categoryId}:${slotIndex}:${itemId}`, {
      categoryId,
      slotIndex,
      itemId,
      reason: "removed-from-active-ss13-catalog",
    });
  }

  const activeSelections = Object.fromEntries(
    Object.entries(selections).map(([categoryId, itemIds]) => [
      categoryId,
      itemIds.map((itemId, slotIndex) => {
        if (!itemId) return null;
        if (!VERIFIED_SS13_DELETION_KEYS.has(`${categoryId}:${itemId}`)) return itemId;
        unavailableByKey.set(`${categoryId}:${slotIndex}:${itemId}`, {
          categoryId,
          slotIndex,
          itemId,
          reason: "removed-from-active-ss13-catalog",
        });
        return null;
      }),
    ]),
  );

  const unavailableSelections = [...unavailableByKey.values()];
  const nextCalculation = { ...(calculation ?? {}) };
  if (unavailableSelections.length) nextCalculation.unavailableSelections = unavailableSelections;
  else delete nextCalculation.unavailableSelections;
  return { selections: activeSelections, calculation: nextCalculation };
}

export function normalizeBuild(input) {
  const document = normalizeEngineBuildDocument(input);
  const fallback = createDefaultBuild();
  const selections = { ...fallback.selections };
  const nestedSelectionCategories = new Set(["gear", "heroMemory", "talents", "slates", "spirits", "destiny"]);
  const heroLevel = Math.max(1, Math.min(100, Math.round(Number(input?.heroLevel) || document.hero.level || 90)));

  for (const category of CATEGORY_DEFS) {
    if (category.id === "lobby") continue;
    const incoming = nestedSelectionCategories.has(category.id)
      ? document.selections?.[category.id]
      : Array.isArray(input?.selections?.[category.id])
      ? input.selections[category.id]
      : document.selections?.[category.id];
    const boundedIncoming = nestedSelectionCategories.has(category.id)
      ? incoming
      : incoming?.slice(0, category.maxSelections);
    selections[category.id] = Array.isArray(boundedIncoming)
      ? boundedIncoming
          .map((itemId) => (typeof itemId === "string" && itemId ? itemId : null))
      : [];
  }

  const activeSelectionState = quarantineUnavailableSelections(selections, document.calculation);

  return {
    ...document,
    hero: {
      ...document.hero,
      level: heroLevel,
    },
    patchSnapshot: normalizePatchSnapshot(document.patchSnapshot),
    research: {
      season: typeof document.research?.season === "string" ? document.research.season.trim().slice(0, 20) : "",
      sources: Array.isArray(document.research?.sources)
        ? document.research.sources
            .filter((source) => typeof source === "string" && source.trim())
            .map((source) => source.trim())
            .slice(0, 20)
        : [],
      notes: typeof document.research?.notes === "string" ? document.research.notes : "",
    },
    heroLevel,
    skillLevels: Array.isArray(document.skillLevels)
      ? document.skillLevels
          .slice(0, 9)
          .map((level) => Math.max(0, Math.min(100, Math.round(Number(level) || 0))))
      : [],
    skillSeals: {
      life: Math.max(0, Math.round(Number(document.skillSeals?.life) || 0)),
      mana: Math.max(0, Math.round(Number(document.skillSeals?.mana) || 0)),
    },
    gearAffixes:
      document.gearAffixes && typeof document.gearAffixes === "object"
        ? Object.fromEntries(
            Object.entries(document.gearAffixes)
              .filter(([itemId, value]) => typeof itemId === "string" && typeof value === "string")
              .map(([itemId, value]) => [itemId, value]),
          )
        : {},
    gearRolls:
      document.gearRolls && typeof document.gearRolls === "object"
        ? Object.fromEntries(
            Object.entries(document.gearRolls)
              .filter(([, values]) => values && typeof values === "object")
              .map(([itemId, values]) => [
                itemId,
                Object.fromEntries(
                  Object.entries(values)
                    .map(([rollId, value]) => [rollId, Number(value)])
                    .filter(([, value]) => Number.isFinite(value)),
                ),
              ]),
          )
        : {},
    gearCrafts: normalizeGearCrafts(document.gearCrafts),
    gearCorruptions: normalizeBooleanMap(document.gearCorruptions),
    gearLegendaryDrafts: normalizeLegendaryDraftMap(document.gearLegendaryDrafts),
    calculation: activeSelectionState.calculation,
    selections: activeSelectionState.selections,
    selectionProjection: activeSelectionState.selections,
  };
}
