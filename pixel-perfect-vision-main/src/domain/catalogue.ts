import type { TrackingType } from "./types";

export interface AttributeField {
  key: string;
  label: string;
  type: "text" | "select" | "date";
  options?: string[];
  required?: boolean;
  /** When true, a requirement may demand an exact value for this attribute. */
  matchable?: boolean;
}

export interface CategoryDef {
  id: string;
  name: string;
  short: string;
  attributes: AttributeField[];
  expiryTracked: boolean;
  batchTracked: boolean;
  acceptance: string;
  storage: string;
  winterRelevant: boolean;
}

export interface CatalogueResource {
  resourceId: string;
  category: string;
  subcategory: string;
  name: string;
  description: string;
  unit: string;
  trackingType: TrackingType;
  reusable: boolean;
}

const SIZES = ["XS", "S", "M", "L", "XL", "XXL", "Kids"];

export const CATEGORIES: CategoryDef[] = [
  {
    id: "bedding",
    name: "Bedding and sleeping",
    short: "Bedding",
    attributes: [
      { key: "dimensions", label: "Dimensions", type: "text" },
      { key: "material", label: "Material", type: "text" },
      { key: "thermal", label: "Declared thermal suitability", type: "select", options: ["Not declared", "Light", "Medium", "Heavy"], matchable: true },
    ],
    expiryTracked: false,
    batchTracked: false,
    acceptance: "Clean, dry and free of infestation. Mattresses must meet the destination's condition rule.",
    storage: "Dry, raised off the floor.",
    winterRelevant: true,
  },
  {
    id: "clothing",
    name: "Clothing and footwear",
    short: "Clothing",
    attributes: [
      { key: "size", label: "Size", type: "select", options: SIZES, required: true, matchable: true },
      { key: "ageRange", label: "Intended age range", type: "select", options: ["Child", "Teen", "Adult"], matchable: true },
      { key: "fit", label: "Fitting description", type: "text" },
      { key: "season", label: "Season suitability", type: "select", options: ["Winter", "All-season", "Summer"], matchable: true },
    ],
    expiryTracked: false,
    batchTracked: false,
    acceptance: "Washed, wearable, sorted by size. Undergarments accepted new only.",
    storage: "Dry storage, sorted by size.",
    winterRelevant: true,
  },
  {
    id: "winter",
    name: "Winter essentials",
    short: "Winter",
    attributes: [
      { key: "size", label: "Size", type: "select", options: ["One size", "S", "M", "L", "XL", "Kids"], matchable: true },
      { key: "material", label: "Material", type: "text" },
    ],
    expiryTracked: false,
    batchTracked: false,
    acceptance: "Clean and wearable. Socks and thermal wear accepted new only.",
    storage: "Dry storage.",
    winterRelevant: true,
  },
  {
    id: "food",
    name: "Food and drinking water",
    short: "Food & water",
    attributes: [
      { key: "netContent", label: "Weight or volume per unit", type: "text", required: true },
      { key: "ingredients", label: "Ingredient declaration", type: "text" },
      { key: "allergens", label: "Allergen declaration", type: "text", required: true },
      { key: "storage", label: "Storage requirement", type: "select", options: ["Ambient", "Cool and dry", "Refrigerated"] },
      { key: "packaging", label: "Packaging condition", type: "select", options: ["Sealed", "Damaged"], required: true },
    ],
    expiryTracked: true,
    batchTracked: true,
    acceptance: "Sealed packaging, unexpired, with ingredient and allergen declaration.",
    storage: "According to the declared storage requirement.",
    winterRelevant: true,
  },
  {
    id: "hygiene",
    name: "Hygiene and personal care",
    short: "Hygiene",
    attributes: [{ key: "packSize", label: "Pack size", type: "text" }],
    expiryTracked: false,
    batchTracked: false,
    acceptance: "Unopened and sealed.",
    storage: "Dry storage.",
    winterRelevant: false,
  },
  {
    id: "kitchen",
    name: "Kitchen and household essentials",
    short: "Kitchen",
    attributes: [
      { key: "material", label: "Material", type: "text" },
      { key: "capacity", label: "Capacity or size", type: "text" },
    ],
    expiryTracked: false,
    batchTracked: false,
    acceptance: "Clean, undamaged and safe for food contact where relevant.",
    storage: "Dry storage.",
    winterRelevant: false,
  },
  {
    id: "cleaning",
    name: "Cleaning and sanitation",
    short: "Cleaning",
    attributes: [
      { key: "packSize", label: "Pack size", type: "text" },
      { key: "hazard", label: "Hazard class", type: "select", options: ["None", "Irritant", "Flammable"] },
    ],
    expiryTracked: false,
    batchTracked: false,
    acceptance: "Original labelled containers only.",
    storage: "Away from food and sleeping areas.",
    winterRelevant: false,
  },
  {
    id: "firstaid",
    name: "First aid and health essentials",
    short: "First aid",
    attributes: [{ key: "contents", label: "Contents", type: "text" }],
    expiryTracked: true,
    batchTracked: true,
    acceptance: "Basic first-aid supplies only. Clinical medicines, controlled substances and professional medical equipment are not accepted as unrestricted donations.",
    storage: "Sealed, in the first-aid point.",
    winterRelevant: false,
  },
  {
    id: "accessibility",
    name: "Accessibility equipment",
    short: "Accessibility",
    attributes: [
      { key: "model", label: "Asset type or model", type: "text", required: true },
      { key: "lastInspection", label: "Last inspection date", type: "date" },
    ],
    expiryTracked: false,
    batchTracked: false,
    acceptance: "Must pass inspection before it can be allocated.",
    storage: "Indoor, inspected on a schedule.",
    winterRelevant: false,
  },
  {
    id: "lighting",
    name: "Lighting and electrical essentials",
    short: "Lighting",
    attributes: [
      { key: "power", label: "Power source", type: "select", options: ["Battery", "Rechargeable", "Mains", "Solar"], matchable: true },
      { key: "rating", label: "Rating", type: "text" },
    ],
    expiryTracked: false,
    batchTracked: false,
    acceptance: "Tested and working; approved charging equipment only.",
    storage: "Dry storage; batteries stored separately.",
    winterRelevant: true,
  },
  {
    id: "maintenance",
    name: "Maintenance and emergency supplies",
    short: "Maintenance",
    attributes: [{ key: "specification", label: "Specification", type: "text" }],
    expiryTracked: false,
    batchTracked: false,
    acceptance: "Approved components only; fire-safety equipment must be in date.",
    storage: "Locked store.",
    winterRelevant: false,
  },
];

/** [name, unit, tracking] per category. Reusable assets are counted and inspected individually. */
const ITEMS: Record<string, [string, string, TrackingType][]> = {
  bedding: [
    ["Blankets", "pieces", "REUSABLE_ASSET"],
    ["Mattresses", "pieces", "REUSABLE_ASSET"],
    ["Pillows", "pieces", "REUSABLE_ASSET"],
    ["Bedsheets", "pieces", "REUSABLE_ASSET"],
    ["Sleeping bags", "pieces", "REUSABLE_ASSET"],
    ["Bedrolls", "pieces", "REUSABLE_ASSET"],
    ["Sleeping mats", "pieces", "REUSABLE_ASSET"],
    ["Protective bedding", "pieces", "CONSUMABLE"],
  ],
  clothing: [
    ["Jackets", "pieces", "CONSUMABLE"],
    ["Sweaters", "pieces", "CONSUMABLE"],
    ["Coats", "pieces", "CONSUMABLE"],
    ["Shawls", "pieces", "CONSUMABLE"],
    ["Trousers", "pieces", "CONSUMABLE"],
    ["Shirts", "pieces", "CONSUMABLE"],
    ["Undergarments", "pieces", "CONSUMABLE"],
    ["Shoes", "pairs", "CONSUMABLE"],
    ["Sandals", "pairs", "CONSUMABLE"],
    ["Slippers", "pairs", "CONSUMABLE"],
  ],
  winter: [
    ["Socks", "pairs", "CONSUMABLE"],
    ["Gloves", "pairs", "CONSUMABLE"],
    ["Scarves", "pieces", "CONSUMABLE"],
    ["Woollen caps", "pieces", "CONSUMABLE"],
    ["Thermal wear", "sets", "CONSUMABLE"],
    ["Raincoats", "pieces", "CONSUMABLE"],
    ["Umbrellas", "pieces", "REUSABLE_ASSET"],
  ],
  food: [
    ["Rice", "kg", "CONSUMABLE"],
    ["Pulses", "kg", "CONSUMABLE"],
    ["Flour", "kg", "CONSUMABLE"],
    ["Packaged foods", "packs", "CONSUMABLE"],
    ["Cooking oil", "litres", "CONSUMABLE"],
    ["Dry ration kits", "kits", "CONSUMABLE"],
    ["Approved food kits", "kits", "CONSUMABLE"],
    ["Bottled water", "litres", "CONSUMABLE"],
    ["Drinking-water containers", "pieces", "REUSABLE_ASSET"],
  ],
  hygiene: [
    ["Soap", "bars", "CONSUMABLE"],
    ["Shampoo", "bottles", "CONSUMABLE"],
    ["Toothpaste", "tubes", "CONSUMABLE"],
    ["Toothbrushes", "pieces", "CONSUMABLE"],
    ["Towels", "pieces", "REUSABLE_ASSET"],
    ["Sanitary products", "packs", "CONSUMABLE"],
    ["Diapers", "packs", "CONSUMABLE"],
    ["Handwash", "bottles", "CONSUMABLE"],
    ["Toilet paper", "rolls", "CONSUMABLE"],
    ["Hygiene kits", "kits", "CONSUMABLE"],
  ],
  kitchen: [
    ["Cooking pots", "pieces", "REUSABLE_ASSET"],
    ["Pans", "pieces", "REUSABLE_ASSET"],
    ["Plates", "pieces", "REUSABLE_ASSET"],
    ["Spoons", "pieces", "REUSABLE_ASSET"],
    ["Cups", "pieces", "REUSABLE_ASSET"],
    ["Storage containers", "pieces", "REUSABLE_ASSET"],
    ["Buckets", "pieces", "REUSABLE_ASSET"],
    ["Water-storage vessels", "pieces", "REUSABLE_ASSET"],
    ["Kitchen utensils", "sets", "REUSABLE_ASSET"],
  ],
  cleaning: [
    ["Detergent", "kg", "CONSUMABLE"],
    ["Disinfectant", "litres", "CONSUMABLE"],
    ["Mops", "pieces", "REUSABLE_ASSET"],
    ["Brooms", "pieces", "REUSABLE_ASSET"],
    ["Garbage bags", "rolls", "CONSUMABLE"],
    ["Cleaning equipment", "pieces", "REUSABLE_ASSET"],
    ["Pest-control supplies", "packs", "CONSUMABLE"],
    ["Sanitation materials", "packs", "CONSUMABLE"],
  ],
  firstaid: [
    ["First-aid kits", "kits", "CONSUMABLE"],
    ["Bandages", "rolls", "CONSUMABLE"],
    ["Gauze", "packs", "CONSUMABLE"],
    ["Basic first-aid supplies", "packs", "CONSUMABLE"],
    ["Emergency-care equipment", "pieces", "REUSABLE_ASSET"],
  ],
  accessibility: [
    ["Wheelchairs", "units", "REUSABLE_ASSET"],
    ["Walking aids", "units", "REUSABLE_ASSET"],
    ["Accessibility beds", "units", "REUSABLE_ASSET"],
    ["Mobility assistance equipment", "units", "REUSABLE_ASSET"],
    ["Assistive devices", "units", "REUSABLE_ASSET"],
  ],
  lighting: [
    ["Emergency lights", "units", "REUSABLE_ASSET"],
    ["Lanterns", "units", "REUSABLE_ASSET"],
    ["Batteries", "pieces", "CONSUMABLE"],
    ["Charging equipment", "units", "REUSABLE_ASSET"],
    ["Fans", "units", "REUSABLE_ASSET"],
    ["Basic electrical equipment", "units", "REUSABLE_ASSET"],
  ],
  maintenance: [
    ["Plumbing materials", "packs", "CONSUMABLE"],
    ["Repair tools", "sets", "REUSABLE_ASSET"],
    ["Electrical components", "packs", "CONSUMABLE"],
    ["Fire-safety equipment", "units", "REUSABLE_ASSET"],
    ["Emergency preparedness supplies", "kits", "CONSUMABLE"],
  ],
};

const slug = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]+/g, "-").replace(/(^-|-$)/g, "");

export const CATALOGUE: CatalogueResource[] = CATEGORIES.flatMap((cat) =>
  (ITEMS[cat.id] ?? []).map(([name, unit, trackingType]) => ({
    resourceId: `RES-${slug(cat.short).slice(0, 4)}-${slug(name)}`,
    category: cat.id,
    subcategory: name,
    name,
    description: `${name} — ${cat.name.toLowerCase()}.`,
    unit,
    trackingType,
    reusable: trackingType === "REUSABLE_ASSET",
  })),
);

const byId = new Map(CATALOGUE.map((r) => [r.resourceId, r]));
const catById = new Map(CATEGORIES.map((c) => [c.id, c]));
export const getResource = (id: string) => byId.get(id);
export const getCategory = (id: string) => catById.get(id);
export const categoryName = (id: string) => catById.get(id)?.short ?? id;
/** Lookup by display name; used by the seed and tests. Throws on a typo. */
export function resourceByName(name: string): CatalogueResource {
  const r = CATALOGUE.find((x) => x.name === name);
  if (!r) throw new Error(`Unknown catalogue resource: ${name}`);
  return r;
}
