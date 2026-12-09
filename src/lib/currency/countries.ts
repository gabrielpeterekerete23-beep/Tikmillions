import { CountryConfig } from '../../types/marketplace';

export const DEFAULT_COUNTRIES: CountryConfig[] = [
  {
    code: 'NG',
    name: 'Nigeria',
    currency: 'NGN',
    symbol: '₦',
    locale: 'en-NG',
    exchangeRateFromNgn: 1,
    baseShippingKobo: 250000, // 2,500 NGN
    taxRateBps: 750, // 7.5% VAT
    isActive: true
  },
  {
    code: 'GH',
    name: 'Ghana',
    currency: 'GHS',
    symbol: '₵',
    locale: 'en-GH',
    exchangeRateFromNgn: 0.0098,
    baseShippingKobo: 1200000,
    taxRateBps: 1250,
    isActive: true
  },
  {
    code: 'KE',
    name: 'Kenya',
    currency: 'KES',
    symbol: 'KSh',
    locale: 'en-KE',
    exchangeRateFromNgn: 0.082,
    baseShippingKobo: 1500000,
    taxRateBps: 1600,
    isActive: true
  },
  {
    code: 'ZA',
    name: 'South Africa',
    currency: 'ZAR',
    symbol: 'R',
    locale: 'en-ZA',
    exchangeRateFromNgn: 0.0115,
    baseShippingKobo: 1800000,
    taxRateBps: 1500,
    isActive: true
  },
  {
    code: 'US',
    name: 'United States',
    currency: 'USD',
    symbol: '$',
    locale: 'en-US',
    exchangeRateFromNgn: 0.00063,
    baseShippingKobo: 2400000,
    taxRateBps: 0,
    isActive: true
  },
  {
    code: 'GB',
    name: 'United Kingdom',
    currency: 'GBP',
    symbol: '£',
    locale: 'en-GB',
    exchangeRateFromNgn: 0.00049,
    baseShippingKobo: 2200000,
    taxRateBps: 2000,
    isActive: true
  }
];

export const NIGERIAN_STATES = [
  'Abia', 'Adamawa', 'Akwa Ibom', 'Anambra', 'Bauchi', 'Bayelsa', 'Benue', 'Borno',
  'Cross River', 'Delta', 'Ebonyi', 'Edo', 'Ekiti', 'Enugu', 'FCT - Abuja', 'Gombe',
  'Imo', 'Jigawa', 'Kaduna', 'Kano', 'Katsina', 'Kebbi', 'Kogi', 'Kwara', 'Lagos',
  'Nasarawa', 'Niger', 'Ogun', 'Ondo', 'Osun', 'Oyo', 'Plateau', 'Rivers', 'Sokoto',
  'Taraba', 'Yobe', 'Zamfara'
];

export function formatMoneyFromKobo(
  amountKobo: number,
  country: CountryConfig = DEFAULT_COUNTRIES[0]
): string {
  const baseMajor = amountKobo / 100;
  const converted = baseMajor * country.exchangeRateFromNgn;
  try {
    return new Intl.NumberFormat(country.locale, {
      style: 'currency',
      currency: country.currency,
      minimumFractionDigits: country.currency === 'NGN' ? 0 : 2,
      maximumFractionDigits: country.currency === 'NGN' ? 0 : 2
    }).format(converted);
  } catch {
    return `${country.symbol}${converted.toLocaleString()}`;
  }
}

export function getDiscountPercent(priceKobo: number, compareAtKobo?: number): number | null {
  if (!compareAtKobo || compareAtKobo <= priceKobo) return null;
  return Math.round(((compareAtKobo - priceKobo) / compareAtKobo) * 100);
}
