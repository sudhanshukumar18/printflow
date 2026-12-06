/* =============================================
   PrintFlow — Pricing Engine
   Reusable pricing calculation module
   ============================================= */

import type {
  PaperSize,
  ColorMode,
  Sides,
  PricingRule,
  Service,
  PriceBreakdown,
  ServiceType,
} from "./types";

// ── Default Pricing (fallback when no pricing rules configured) ──
const DEFAULT_PRICES: Record<string, number> = {
  "A4_BW": 1,
  "A4_COLOR": 5,
  "A3_BW": 3,
  "A3_COLOR": 10,
  "A5_BW": 0.75,
  "A5_COLOR": 4,
  "LEGAL_BW": 1.5,
  "LEGAL_COLOR": 6,
  "LETTER_BW": 1.5,
  "LETTER_COLOR": 6,
};

// ── Default Service Prices ──
const DEFAULT_SERVICE_PRICES: Record<ServiceType, number> = {
  SPIRAL_BINDING: 20,
  COMB_BINDING: 25,
  TAPE_BINDING: 15,
  STAPLING: 2,
  HOLE_PUNCHING: 3,
  FOLDING: 5,
  LAMINATION: 10,
  SCANNING: 5,
  PASSPORT_PHOTO: 30,
  DELIVERY: 30,
};

export function getPageRate(
  paperSize: PaperSize,
  colorMode: ColorMode,
  pricingRules?: PricingRule[]
): number {
  // Try to find a matching active pricing rule with a valid positive price
  if (pricingRules && pricingRules.length > 0) {
    const rule = pricingRules.find(
      (r) =>
        r.paperSize === paperSize &&
        r.colorMode === colorMode &&
        r.active
    );
    const parsedPrice = rule ? Number(rule.price) : NaN;
    if (Number.isFinite(parsedPrice) && parsedPrice > 0) {
      return parsedPrice;
    }
  }

  // Fallback to defaults
  const key = `${paperSize}_${colorMode}`;
  return DEFAULT_PRICES[key] ?? 1;
}

export function getServicePrice(
  serviceType: ServiceType,
  services?: Service[]
): number {
  if (services && services.length > 0) {
    const service = services.find(
      (s) => s.serviceType === serviceType && s.active
    );
    if (service) return service.price;
  }

  return DEFAULT_SERVICE_PRICES[serviceType] ?? 0;
}

export function calculatePrice(params: {
  pages: number;
  copies: number;
  paperSize: PaperSize;
  colorMode: ColorMode;
  sides: Sides;
  selectedServices: { name: string; serviceType: ServiceType; price: number }[];
  deliveryFee?: number;
  pricingRules?: PricingRule[];
}): PriceBreakdown {
  const {
    pages,
    copies,
    paperSize,
    colorMode,
    sides,
    selectedServices,
    deliveryFee = 0,
    pricingRules,
  } = params;

  const pageRate = getPageRate(paperSize, colorMode, pricingRules);

  // Double-sided halves the effective page count (rounded up)
  const effectivePages =
    sides === "DOUBLE" ? Math.ceil(pages / 2) : pages;

  const printingSubtotal = effectivePages * copies * pageRate;

  const serviceTotal = selectedServices.reduce(
    (sum, s) => sum + s.price,
    0
  );

  const total = printingSubtotal + serviceTotal + deliveryFee;

  return {
    pages,
    copies,
    pageRate,
    printingSubtotal: Math.round(printingSubtotal * 100) / 100,
    services: selectedServices.map((s) => ({
      name: s.name,
      price: s.price,
    })),
    serviceTotal,
    deliveryFee,
    total: Math.round(total * 100) / 100,
  };
}

// ── Service Display Names ──
export const SERVICE_DISPLAY_NAMES: Record<ServiceType, string> = {
  SPIRAL_BINDING: "Spiral Binding",
  COMB_BINDING: "Comb Binding",
  TAPE_BINDING: "Tape Binding",
  STAPLING: "Stapling",
  HOLE_PUNCHING: "Hole Punching",
  FOLDING: "Folding",
  LAMINATION: "Lamination",
  SCANNING: "Scanning",
  PASSPORT_PHOTO: "Passport Photo",
  DELIVERY: "Delivery",
};

export const SERVICE_CATEGORIES = {
  binding: {
    label: "Binding",
    services: ["SPIRAL_BINDING", "COMB_BINDING", "TAPE_BINDING"] as ServiceType[],
  },
  finishing: {
    label: "Finishing",
    services: ["STAPLING", "HOLE_PUNCHING", "FOLDING"] as ServiceType[],
  },
  other: {
    label: "Other Services",
    services: ["LAMINATION", "SCANNING", "PASSPORT_PHOTO"] as ServiceType[],
  },
};
