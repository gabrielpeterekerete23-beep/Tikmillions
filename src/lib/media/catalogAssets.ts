import heroBanner from '../../assets/images/hero_marketplace_banner_1796822276582.jpg';
import wirelessHeadphones from '../../assets/images/product_wireless_headphones_1796822277090.jpg';
import smartphonePro from '../../assets/images/product_smartphone_pro_1796822277529.jpg';
import smartwatchSport from '../../assets/images/product_smartwatch_sport_1796822277847.jpg';
import leatherTote from '../../assets/images/product_leather_tote_1796822277546.jpg';
import espressoMachine from '../../assets/images/product_espresso_machine_1796822278152.jpg';
import castIronPot from '../../assets/images/product_cast_iron_pot_1791156133998.jpg';
import ceramicPourover from '../../assets/images/product_ceramic_pourover_1791156124138.jpg';
import linenTextile from '../../assets/images/product_linen_textile_1791156152269.jpg';
import walnutOrganizer from '../../assets/images/product_walnut_organizer_1791156143048.jpg';
import storeHeroCurated from '../../assets/images/store_hero_curated_1791156113926.jpg';

const ASSET_MAP: Record<string, string> = {
  '/src/assets/images/hero_marketplace_banner_1796822276582.jpg': heroBanner,
  '/src/assets/images/product_wireless_headphones_1796822277090.jpg': wirelessHeadphones,
  '/src/assets/images/product_smartphone_pro_1796822277529.jpg': smartphonePro,
  '/src/assets/images/product_smartwatch_sport_1796822277847.jpg': smartwatchSport,
  '/src/assets/images/product_leather_tote_1796822277546.jpg': leatherTote,
  '/src/assets/images/product_espresso_machine_1796822278152.jpg': espressoMachine,
  '/src/assets/images/product_cast_iron_pot_1791156133998.jpg': castIronPot,
  '/src/assets/images/product_ceramic_pourover_1791156124138.jpg': ceramicPourover,
  '/src/assets/images/product_linen_textile_1791156152269.jpg': linenTextile,
  '/src/assets/images/product_walnut_organizer_1791156143048.jpg': walnutOrganizer,
  '/src/assets/images/store_hero_curated_1791156113926.jpg': storeHeroCurated
};

export const HERO_BANNER_SRC = heroBanner;
export const STORE_BANNER_SRC = storeHeroCurated;

export const CATALOG_ASSET_PRESETS = [
  { label: 'Wireless Headphones', path: '/src/assets/images/product_wireless_headphones_1796822277090.jpg', src: wirelessHeadphones },
  { label: 'Titanium Smartphone', path: '/src/assets/images/product_smartphone_pro_1796822277529.jpg', src: smartphonePro },
  { label: 'Sport Smartwatch', path: '/src/assets/images/product_smartwatch_sport_1796822277847.jpg', src: smartwatchSport },
  { label: 'Leather Work Tote', path: '/src/assets/images/product_leather_tote_1796822277546.jpg', src: leatherTote },
  { label: 'Espresso Machine', path: '/src/assets/images/product_espresso_machine_1796822278152.jpg', src: espressoMachine },
  { label: 'Cast Iron Cocotte', path: '/src/assets/images/product_cast_iron_pot_1791156133998.jpg', src: castIronPot },
  { label: 'Ceramic Pour-Over', path: '/src/assets/images/product_ceramic_pourover_1791156124138.jpg', src: ceramicPourover },
  { label: 'Linen Textile', path: '/src/assets/images/product_linen_textile_1791156152269.jpg', src: linenTextile },
  { label: 'Walnut Organizer', path: '/src/assets/images/product_walnut_organizer_1791156143048.jpg', src: walnutOrganizer }
];

export function resolveCatalogImageUrl(url?: string): string {
  if (!url) return wirelessHeadphones;
  return ASSET_MAP[url] || url;
}
