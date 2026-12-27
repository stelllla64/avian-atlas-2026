import type { IucnCode, Realm } from "./schema";

type Bi = { zh: string; en: string };

export const HABITAT_LABELS: Record<string, Bi> = {
  urban: { zh: "城市", en: "Urban" },
  farmland: { zh: "农田", en: "Farmland" },
  forest: { zh: "森林", en: "Forest" },
  mountain: { zh: "山地", en: "Mountain" },
  tundra: { zh: "苔原", en: "Tundra" },
  wetland: { zh: "湿地", en: "Wetland" },
  shrub: { zh: "灌丛", en: "Shrubland" },
  grassland: { zh: "草原", en: "Grassland" },
  desert: { zh: "荒漠", en: "Desert" },
  savanna: { zh: "稀树草原", en: "Savanna" },
  river: { zh: "河流", en: "River" },
  lake: { zh: "湖泊", en: "Lake" },
  coast: { zh: "海岸", en: "Coast" },
  ocean: { zh: "远洋", en: "Open ocean" },
};

export const DIET_LABELS: Record<string, Bi> = {
  seeds: { zh: "种子", en: "Seeds" },
  insects: { zh: "昆虫", en: "Insects" },
  omnivore: { zh: "杂食", en: "Omnivore" },
  invertebrates: { zh: "无脊椎动物", en: "Invertebrates" },
  fruit: { zh: "果实", en: "Fruit" },
  nectar: { zh: "花蜜", en: "Nectar" },
  fish: { zh: "鱼类", en: "Fish" },
  plants: { zh: "植物", en: "Plants" },
  vertebrates: { zh: "脊椎动物", en: "Vertebrates" },
};

export const REALM_LABELS: Record<Realm, Bi> = {
  PA: { zh: "古北界", en: "Palearctic" },
  NA: { zh: "新北界", en: "Nearctic" },
  NT: { zh: "新热带界", en: "Neotropical" },
  AT: { zh: "非洲热带界", en: "Afrotropical" },
  IM: { zh: "印度-马来界", en: "Indomalayan" },
  AU: { zh: "澳大拉西亚界", en: "Australasian" },
  OC: { zh: "大洋洲界", en: "Oceanian" },
  AN: { zh: "南极界", en: "Antarctic" },
};

export const IUCN_LABELS: Record<IucnCode, Bi & { color: string; ink: string }> = {
  LC: { zh: "无危", en: "Least Concern", color: "#4f8a72", ink: "#ffffff" },
  NT: { zh: "近危", en: "Near Threatened", color: "#93a05a", ink: "#1d1a14" },
  VU: { zh: "易危", en: "Vulnerable", color: "#c49a3e", ink: "#1d1a14" },
  EN: { zh: "濒危", en: "Endangered", color: "#c7744a", ink: "#ffffff" },
  CR: { zh: "极危", en: "Critically Endangered", color: "#b8432f", ink: "#ffffff" },
  EW: { zh: "野外灭绝", en: "Extinct in the Wild", color: "#6b4f78", ink: "#ffffff" },
  EX: { zh: "灭绝", en: "Extinct", color: "#3a3530", ink: "#ffffff" },
  DD: { zh: "数据缺乏", en: "Data Deficient", color: "#8c8475", ink: "#ffffff" },
  NE: { zh: "未评估", en: "Not Evaluated", color: "#b3ad9f", ink: "#1d1a14" },
};

export const THREATENED: IucnCode[] = ["VU", "EN", "CR", "EW"];

/** 地图钉配色：与保护等级色一致，已向网页色卡（青、赭、朱红、墨）收拢 */
export const IUCN_PIN = Object.fromEntries(
  Object.entries(IUCN_LABELS).map(([k, v]) => [k, v.color]),
) as Record<IucnCode, string>;
