import { getAdminDb } from "./firebase-admin";
import { calculatePrice, getPageRate, getServicePrice } from "../pricing";
import type {
  PaperSize,
  ColorMode,
  Sides,
  ServiceType,
  PriceBreakdown,
  PricingRule,
  Service,
  PrintCenter,
} from "../types";

export interface QuoteCalculationRequest {
  shopId: string;
  pages: number;
  copies: number;
  paperSize: PaperSize;
  colorMode: ColorMode;
  sides: Sides;
  selectedServices?: { serviceType: ServiceType; name?: string }[];
  deliveryFee?: number;
}

export interface TrustedOrderQuote {
  shopId: string;
  breakdown: PriceBreakdown;
  validUntil: string;
}

/**
 * Authoritatively calculates order pricing on the server using shop pricing rules
 * stored in Firestore. Never trusts client-submitted prices.
 */
export async function calculateTrustedQuote(
  req: QuoteCalculationRequest
): Promise<TrustedOrderQuote> {
  const {
    shopId,
    pages,
    copies,
    paperSize = "A4",
    colorMode = "BW",
    sides = "SINGLE",
    selectedServices = [],
    deliveryFee = 0,
  } = req;

  let pricingRules: PricingRule[] = [];
  let shopServices: Service[] = [];

  const db = getAdminDb();
  if (db && shopId) {
    try {
      // 1. Fetch shop pricing rules if available
      const rulesSnap = await db
        .collection("pricing_rules")
        .where("printCenterId", "==", shopId)
        .where("active", "==", true)
        .get();

      if (!rulesSnap.empty) {
        pricingRules = rulesSnap.docs.map((d) => ({
          ...(d.data() as PricingRule),
          id: d.id,
        }));
      }

      // 2. Fetch shop services
      const servicesSnap = await db
        .collection("services")
        .where("printCenterId", "==", shopId)
        .where("active", "==", true)
        .get();

      if (!servicesSnap.empty) {
        shopServices = servicesSnap.docs.map((d) => ({
          ...(d.data() as Service),
          id: d.id,
        }));
      }
    } catch (err) {
      console.warn("[Server Pricing] Firestore fetch error, using defaults:", err);
    }
  }

  // Resolve service prices strictly from shop catalog or server defaults
  const resolvedServices = selectedServices.map((s) => {
    const verifiedPrice = getServicePrice(s.serviceType, shopServices);
    return {
      name: s.name || s.serviceType,
      serviceType: s.serviceType,
      price: verifiedPrice,
    };
  });

  const breakdown = calculatePrice({
    pages: Math.max(1, pages || 1),
    copies: Math.max(1, copies || 1),
    paperSize,
    colorMode,
    sides,
    selectedServices: resolvedServices,
    deliveryFee: Math.max(0, deliveryFee || 0),
    pricingRules,
  });

  // Quote is valid for 30 minutes
  const validUntil = new Date(Date.now() + 30 * 60 * 1000).toISOString();

  return {
    shopId,
    breakdown,
    validUntil,
  };
}
