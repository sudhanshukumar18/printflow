"use client";

import React, { useState, useMemo } from "react";
import {
  Plus, Save, RotateCcw,
  Sliders, CheckCircle2, AlertCircle,
  Search, Printer, BookOpen, Scissors,
  Shield, Trash2, Tag,
  X, Check, Sparkles
} from "lucide-react";
import { DEMO_PRICING_RULES, DEMO_SERVICES } from "@/lib/mock-data";
import { useSubscription } from "@/hooks/use-subscription";
import type { PricingRule, Service, PaperSize, ColorMode, ServiceType } from "@/lib/types";
import { formatCurrency } from "@/lib/utils";

type ActiveTab = "print" | "finishing" | "simulator";
type ServiceCategoryFilter = "all" | "binding" | "finishing" | "extra";

const PAPER_DIMENSIONS: Record<string, string> = {
  A4: "210 × 297 mm",
  A3: "297 × 420 mm",
  A5: "148 × 210 mm",
  LEGAL: "216 × 356 mm",
  LETTER: "216 × 279 mm",
};

const CATEGORY_OPTIONS: { id: ServiceType; label: string; icon: typeof BookOpen; group: ServiceCategoryFilter; desc: string }[] = [
  { id: "SPIRAL_BINDING", label: "Binding", icon: BookOpen, group: "binding", desc: "Spiral, comb, or tape document binding" },
  { id: "STAPLING", label: "Finishing", icon: Scissors, group: "finishing", desc: "Corner stapling, hole punching, folding" },
  { id: "LAMINATION", label: "Lamination", icon: Shield, group: "extra", desc: "Thermal plastic protection sheets" },
  { id: "PASSPORT_PHOTO", label: "Photo / Scan", icon: Sparkles, group: "extra", desc: "Urgent photo prints or HD scanning" },
  { id: "DELIVERY", label: "Other / Extra", icon: Tag, group: "extra", desc: "Custom shop service or packaging" },
];

export function OwnerServices() {
  const { isReadOnly, checkCanMutate } = useSubscription();
  const [pricingRules, setPricingRules] = useState<PricingRule[]>(DEMO_PRICING_RULES);
  const [services, setServices] = useState<Service[]>(DEMO_SERVICES);
  const [hasChanges, setHasChanges] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);

  // Active navigation tab (strict separation)
  const [activeTab, setActiveTab] = useState<ActiveTab>("print");
  const [serviceCategory, setServiceCategory] = useState<ServiceCategoryFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");

  // Slide-over drawer state
  const [showAddDrawer, setShowAddDrawer] = useState(false);
  const [newServiceName, setNewServiceName] = useState("");
  const [newServicePrice, setNewServicePrice] = useState("");
  const [newServiceDesc, setNewServiceDesc] = useState("");
  const [newServiceType, setNewServiceType] = useState<ServiceType>("SPIRAL_BINDING");

  // Live calculator test state
  const [testPages, setTestPages] = useState(25);
  const [testCopies, setTestCopies] = useState(1);
  const [testColor, setTestColor] = useState<ColorMode>("BW");
  const [testPaper, setTestPaper] = useState<PaperSize>("A4");
  const [testServiceId, setTestServiceId] = useState<string>("svc_1");

  React.useEffect(() => {
    try {
      const savedRules = localStorage.getItem("printflow_pricing_rules");
      if (savedRules) setPricingRules(JSON.parse(savedRules));
      const savedSvcs = localStorage.getItem("printflow_services");
      if (savedSvcs) setServices(JSON.parse(savedSvcs));
    } catch {}
  }, []);

  const handlePriceRuleChange = (id: string, newPrice: number) => {
    if (!checkCanMutate("Modifying pricing rules")) return;
    setPricingRules((prev) =>
      prev.map((r) => (r.id === id ? { ...r, price: Math.max(0, newPrice) } : r))
    );
    setHasChanges(true);
  };

  const handlePriceRuleToggle = (id: string) => {
    if (!checkCanMutate("Toggling pricing rules")) return;
    setPricingRules((prev) =>
      prev.map((r) => (r.id === id ? { ...r, active: !r.active } : r))
    );
    setHasChanges(true);
  };

  const handleServicePriceChange = (id: string, newPrice: number) => {
    if (!checkCanMutate("Modifying service rates")) return;
    setServices((prev) =>
      prev.map((s) => (s.id === id ? { ...s, price: Math.max(0, newPrice) } : s))
    );
    setHasChanges(true);
  };

  const handleServiceToggle = (id: string) => {
    if (!checkCanMutate("Toggling services")) return;
    setServices((prev) =>
      prev.map((s) => (s.id === id ? { ...s, active: !s.active } : s))
    );
    setHasChanges(true);
  };

  const handleDeleteService = (id: string) => {
    if (!checkCanMutate("Deleting custom service")) return;
    if (confirm("Are you sure you want to remove this service?")) {
      setServices((prev) => prev.filter((s) => s.id !== id));
      setHasChanges(true);
    }
  };

  const handleSaveAll = () => {
    if (!checkCanMutate("Saving pricing configuration")) return;
    try {
      localStorage.setItem("printflow_pricing_rules", JSON.stringify(pricingRules));
      localStorage.setItem("printflow_services", JSON.stringify(services));
    } catch {}
    setHasChanges(false);
    setSaveSuccess(true);
    setTimeout(() => setSaveSuccess(false), 2500);
  };

  const handleResetDefaults = () => {
    if (!checkCanMutate("Resetting pricing defaults")) return;
    if (confirm("Reset all rates and finishing services to standard defaults?")) {
      setPricingRules(DEMO_PRICING_RULES);
      setServices(DEMO_SERVICES);
      setHasChanges(true);
    }
  };

  const handleAddService = (e: React.FormEvent) => {
    e.preventDefault();
    if (!checkCanMutate("Adding a new service")) return;
    if (!newServiceName.trim() || !newServicePrice) return;

    const newSvc: Service = {
      id: `svc_${Date.now()}`,
      printCenterId: "center_001",
      name: newServiceName.trim(),
      serviceType: newServiceType,
      description: newServiceDesc.trim() || "Custom finishing option",
      price: parseFloat(newServicePrice) || 0,
      active: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    setServices((prev) => [...prev, newSvc]);
    setNewServiceName("");
    setNewServicePrice("");
    setNewServiceDesc("");
    setShowAddDrawer(false);
    setHasChanges(true);
  };

  // Group specialty paper sizes for matrix (excluding A4 which has hero cards above)
  const specialtyPaperSizes: PaperSize[] = ["A3", "LEGAL", "LETTER", "A5"];

  // Filtered Services List
  const filteredServices = useMemo(() => {
    return services.filter((svc) => {
      const matchesSearch =
        svc.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (svc.description && svc.description.toLowerCase().includes(searchQuery.toLowerCase()));

      if (!matchesSearch) return false;

      if (serviceCategory === "binding") {
        return ["SPIRAL_BINDING", "COMB_BINDING", "TAPE_BINDING"].includes(svc.serviceType);
      }
      if (serviceCategory === "finishing") {
        return ["STAPLING", "HOLE_PUNCHING", "FOLDING"].includes(svc.serviceType);
      }
      if (serviceCategory === "extra") {
        return ["LAMINATION", "SCANNING", "PASSPORT_PHOTO", "DELIVERY"].includes(svc.serviceType);
      }
      return true;
    });
  }, [services, serviceCategory, searchQuery]);

  // Calculate live test preview
  const matchedRule = pricingRules.find(
    (r) => r.paperSize === testPaper && r.colorMode === testColor && r.active
  );
  const testPageRate = matchedRule?.price || (testColor === "COLOR" ? 5 : 1);
  const testPrintTotal = testPages * testCopies * testPageRate;
  const selectedTestService = services.find((s) => s.id === testServiceId && s.active);
  const testServiceTotal = selectedTestService ? selectedTestService.price * testCopies : 0;
  const grandTotal = testPrintTotal + testServiceTotal;

  // Apply Quick Preset in Simulator
  const applySimulatorPreset = (pages: number, copies: number, paper: PaperSize, color: ColorMode, svcId?: string) => {
    setTestPages(pages);
    setTestCopies(copies);
    setTestPaper(paper);
    setTestColor(color);
    if (svcId !== undefined) setTestServiceId(svcId);
  };

  return (
    <div className="pf-animate-in" style={{ paddingBottom: 40 }}>
      {/* ── SEAMLESS PAGE HEADER WITH UNIFIED SAVE BUTTON ── */}
      <div
        style={{
          display: "flex",
          alignItems: "flex-start",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: 16,
          marginBottom: 24,
        }}
      >
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <h1 style={{ fontSize: 24, fontWeight: 900, color: "var(--pf-text-primary)", letterSpacing: "-0.02em", margin: 0 }}>
              Services & Rates
            </h1>
            <span className="pf-badge pf-badge-blue" style={{ fontSize: 11, fontWeight: 700 }}>
              QuickPrint Hub
            </span>

            {/* Unsaved changes badge in header */}
            {hasChanges && (
              <span
                className="pf-animate-in"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "4px 10px",
                  borderRadius: 999,
                  background: "#fef3c7",
                  color: "#b45309",
                  fontSize: 11,
                  fontWeight: 800,
                  border: "1px solid #fde68a",
                }}
              >
                <span style={{ width: 6, height: 6, borderRadius: "50%", background: "#f59e0b" }} />
                Unsaved Changes
              </span>
            )}

            {/* Save success badge */}
            {saveSuccess && (
              <span
                className="pf-animate-in"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "4px 10px",
                  borderRadius: 999,
                  background: "#dcfce7",
                  color: "#15803d",
                  fontSize: 11,
                  fontWeight: 800,
                  border: "1px solid #bbf7d0",
                }}
              >
                <CheckCircle2 size={13} color="#16a34a" />
                Rates Saved!
              </span>
            )}
          </div>
          <p style={{ fontSize: 13, color: "var(--pf-text-secondary)", margin: "2px 0 0" }}>
            Configure per-page printing costs, paper formats, and finishing add-ons.
          </p>
        </div>

        {/* Action Controls */}
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          {isReadOnly && (
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                padding: "6px 12px",
                borderRadius: "8px",
                background: "#fee2e2",
                color: "#991b1b",
                fontSize: 12,
                fontWeight: 700,
              }}
            >
              <AlertCircle size={14} /> Read-Only Mode
            </span>
          )}

          {hasChanges && (
            <button
              onClick={() => {
                try {
                  const savedRules = localStorage.getItem("printflow_pricing_rules");
                  if (savedRules) setPricingRules(JSON.parse(savedRules));
                  const savedSvcs = localStorage.getItem("printflow_services");
                  if (savedSvcs) setServices(JSON.parse(savedSvcs));
                } catch {}
                setHasChanges(false);
              }}
              className="pf-btn pf-btn-ghost pf-btn-sm"
              style={{ fontSize: 12, color: "#64748b" }}
            >
              Discard
            </button>
          )}

          <button
            onClick={handleResetDefaults}
            className="pf-btn pf-btn-ghost pf-btn-sm"
            title="Reset to default rate card"
          >
            <RotateCcw size={14} /> Defaults
          </button>

          {/* Primary Save Button in Sticky Header */}
          <button
            onClick={handleSaveAll}
            disabled={!hasChanges}
            className={`pf-btn pf-btn-sm ${hasChanges ? "pf-btn-primary" : "pf-btn-secondary"}`}
            style={{
              padding: "8px 18px",
              fontWeight: 800,
              fontSize: 13,
              boxShadow: hasChanges ? "0 4px 14px rgba(37, 99, 235, 0.35)" : "none",
              opacity: hasChanges ? 1 : 0.65,
              transition: "all 0.2s ease",
            }}
          >
            <Save size={15} /> Save Rates
          </button>
        </div>
      </div>

      {/* ── STRICT TAB SEPARATION (PRINTING RATES / FINISHING / SIMULATOR) ── */}
      <div
        style={{
          display: "flex",
          gap: 6,
          padding: 4,
          background: "#f1f5f9",
          borderRadius: "var(--pf-radius-lg)",
          width: "fit-content",
          marginBottom: 24,
          border: "1px solid #e2e8f0",
        }}
      >
        <button
          onClick={() => setActiveTab("print")}
          style={{
            padding: "8px 16px",
            borderRadius: "var(--pf-radius-md)",
            border: "none",
            background: activeTab === "print" ? "#ffffff" : "transparent",
            color: activeTab === "print" ? "var(--pf-blue-600)" : "var(--pf-text-secondary)",
            fontSize: 13,
            fontWeight: activeTab === "print" ? 700 : 600,
            boxShadow: activeTab === "print" ? "0 1px 3px rgba(0,0,0,0.06)" : "none",
            cursor: "pointer",
            transition: "all 0.15s ease",
            display: "flex",
            alignItems: "center",
            gap: 8,
          }}
        >
          <Printer size={15} /> Printing Rates
          <span
            style={{
              fontSize: 11,
              padding: "1px 6px",
              borderRadius: 99,
              background: activeTab === "print" ? "rgba(37,99,235,0.12)" : "#e2e8f0",
              color: activeTab === "print" ? "var(--pf-blue-600)" : "#64748b",
              fontWeight: 700,
            }}
          >
            {pricingRules.filter((r) => r.active).length} active
          </span>
        </button>

        <button
          onClick={() => setActiveTab("finishing")}
          style={{
            padding: "8px 16px",
            borderRadius: "var(--pf-radius-md)",
            border: "none",
            background: activeTab === "finishing" ? "#ffffff" : "transparent",
            color: activeTab === "finishing" ? "var(--pf-blue-600)" : "var(--pf-text-secondary)",
            fontSize: 13,
            fontWeight: activeTab === "finishing" ? 700 : 600,
            boxShadow: activeTab === "finishing" ? "0 1px 3px rgba(0,0,0,0.06)" : "none",
            cursor: "pointer",
            transition: "all 0.15s ease",
            display: "flex",
            alignItems: "center",
            gap: 8,
          }}
        >
          <Scissors size={15} /> Finishing & Binding
          <span
            style={{
              fontSize: 11,
              padding: "1px 6px",
              borderRadius: 99,
              background: activeTab === "finishing" ? "rgba(37,99,235,0.12)" : "#e2e8f0",
              color: activeTab === "finishing" ? "var(--pf-blue-600)" : "#64748b",
              fontWeight: 700,
            }}
          >
            {services.filter((s) => s.active).length} services
          </span>
        </button>

        <button
          onClick={() => setActiveTab("simulator")}
          style={{
            padding: "8px 16px",
            borderRadius: "var(--pf-radius-md)",
            border: "none",
            background: activeTab === "simulator" ? "#ffffff" : "transparent",
            color: activeTab === "simulator" ? "var(--pf-blue-600)" : "var(--pf-text-secondary)",
            fontSize: 13,
            fontWeight: activeTab === "simulator" ? 700 : 600,
            boxShadow: activeTab === "simulator" ? "0 1px 3px rgba(0,0,0,0.06)" : "none",
            cursor: "pointer",
            transition: "all 0.15s ease",
            display: "flex",
            alignItems: "center",
            gap: 8,
          }}
        >
          <Sliders size={15} /> Rate Simulator
          <span
            style={{
              fontSize: 10,
              padding: "1px 6px",
              borderRadius: 99,
              background: "#dcfce7",
              color: "#15803d",
              fontWeight: 800,
            }}
          >
            LIVE
          </span>
        </button>
      </div>

      {/* ══════════════════════════════════════════════════════════════
          TAB 1: PRINTING RATES (A4 HERO CARDS + SPECIALTY MATRIX)
         ══════════════════════════════════════════════════════════════ */}
      {activeTab === "print" && (
        <div className="pf-animate-in">
          {/* Core A4 Hero Cards */}
          <div style={{ marginBottom: 28 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
              <div>
                <h2 style={{ fontSize: 16, fontWeight: 800, margin: 0, color: "var(--pf-text-primary)" }}>
                  Core Print Volume (A4)
                </h2>
                <p style={{ fontSize: 12, color: "var(--pf-text-tertiary)", margin: "2px 0 0" }}>
                  Represents over 85% of customer printing volume. Keep rates competitive.
                </p>
              </div>
              <span style={{ fontSize: 12, fontWeight: 700, color: "var(--pf-blue-600)" }}>
                210 × 297 mm
              </span>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: 16 }}>
              {/* A4 B&W Card */}
              {(() => {
                const rule = pricingRules.find((r) => r.paperSize === "A4" && r.colorMode === "BW");
                if (!rule) return null;
                return (
                  <div
                    className="pf-config-card"
                    style={{
                      padding: 20,
                      margin: 0,
                      background: rule.active ? "#ffffff" : "#f8fafc",
                      border: rule.active ? "2px solid #e2e8f0" : "1.5px dashed #cbd5e1",
                      opacity: rule.active ? 1 : 0.75,
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                        <span
                          style={{
                            width: 32,
                            height: 32,
                            borderRadius: "10px",
                            background: "#0f172a",
                            color: "white",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            fontSize: 14,
                            fontWeight: 800,
                          }}
                        >
                          ●
                        </span>
                        <div>
                          <h3 style={{ fontSize: 16, fontWeight: 800, margin: 0, color: "var(--pf-text-primary)" }}>
                            A4 Black & White
                          </h3>
                          <p style={{ fontSize: 12, color: "var(--pf-text-tertiary)", margin: 0 }}>
                            Standard 75 GSM monochrome document
                          </p>
                        </div>
                      </div>

                      {/* Toggle Switch */}
                      <label className="pf-switch" title={rule.active ? "Active" : "Inactive"}>
                        <input
                          type="checkbox"
                          checked={rule.active}
                          onChange={() => handlePriceRuleToggle(rule.id)}
                        />
                        <span className="pf-switch-slider" />
                      </label>
                    </div>

                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 14, paddingTop: 14, borderTop: "1px solid #f1f5f9" }}>
                      <span style={{ fontSize: 13, fontWeight: 600, color: "var(--pf-text-secondary)" }}>
                        Rate per page (Single-sided)
                      </span>
                      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                        <span style={{ fontSize: 16, fontWeight: 800, color: "var(--pf-text-primary)" }}>₹</span>
                        <input
                          type="number"
                          step="0.5"
                          min="0"
                          value={rule.price}
                          onChange={(e) => handlePriceRuleChange(rule.id, parseFloat(e.target.value) || 0)}
                          disabled={!rule.active}
                          className="pf-input"
                          style={{
                            width: 88,
                            height: 40,
                            textAlign: "center",
                            fontSize: 16,
                            fontWeight: 800,
                            color: "var(--pf-blue-600)",
                            borderRadius: 8,
                          }}
                        />
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* A4 Color Card */}
              {(() => {
                const rule = pricingRules.find((r) => r.paperSize === "A4" && r.colorMode === "COLOR");
                if (!rule) return null;
                return (
                  <div
                    className="pf-config-card"
                    style={{
                      padding: 20,
                      margin: 0,
                      background: rule.active ? "#ffffff" : "#f8fafc",
                      border: rule.active ? "2px solid rgba(59, 130, 246, 0.3)" : "1.5px dashed #cbd5e1",
                      boxShadow: rule.active ? "0 4px 16px rgba(59, 130, 246, 0.06)" : "none",
                      opacity: rule.active ? 1 : 0.75,
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                        <span
                          style={{
                            width: 32,
                            height: 32,
                            borderRadius: "10px",
                            background: "linear-gradient(135deg, #f59e0b, #ef4444, #3b82f6)",
                            color: "white",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            fontSize: 14,
                            fontWeight: 800,
                            boxShadow: "0 2px 8px rgba(239, 68, 68, 0.2)",
                          }}
                        >
                          🎨
                        </span>
                        <div>
                          <h3 style={{ fontSize: 16, fontWeight: 800, margin: 0, color: "var(--pf-text-primary)" }}>
                            A4 Full Color
                          </h3>
                          <p style={{ fontSize: 12, color: "var(--pf-text-tertiary)", margin: 0 }}>
                            High-resolution color presentations & charts
                          </p>
                        </div>
                      </div>

                      {/* Toggle Switch */}
                      <label className="pf-switch" title={rule.active ? "Active" : "Inactive"}>
                        <input
                          type="checkbox"
                          checked={rule.active}
                          onChange={() => handlePriceRuleToggle(rule.id)}
                        />
                        <span className="pf-switch-slider" />
                      </label>
                    </div>

                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 14, paddingTop: 14, borderTop: "1px solid #f1f5f9" }}>
                      <span style={{ fontSize: 13, fontWeight: 600, color: "var(--pf-text-secondary)" }}>
                        Rate per page (Single-sided)
                      </span>
                      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                        <span style={{ fontSize: 16, fontWeight: 800, color: "var(--pf-text-primary)" }}>₹</span>
                        <input
                          type="number"
                          step="0.5"
                          min="0"
                          value={rule.price}
                          onChange={(e) => handlePriceRuleChange(rule.id, parseFloat(e.target.value) || 0)}
                          disabled={!rule.active}
                          className="pf-input"
                          style={{
                            width: 88,
                            height: 40,
                            textAlign: "center",
                            fontSize: 16,
                            fontWeight: 800,
                            color: "var(--pf-blue-600)",
                            borderRadius: 8,
                          }}
                        />
                      </div>
                    </div>
                  </div>
                );
              })()}
            </div>
          </div>

          {/* Specialty Paper Matrix */}
          <div>
            <div style={{ marginBottom: 12 }}>
              <h2 style={{ fontSize: 16, fontWeight: 800, margin: 0, color: "var(--pf-text-primary)" }}>
                Specialty Paper Formats
              </h2>
              <p style={{ fontSize: 12, color: "var(--pf-text-tertiary)", margin: "2px 0 0" }}>
                Configure specialized paper stock for posters, legal agreements, court stamps, and booklets.
              </p>
            </div>

            <div
              style={{
                background: "#ffffff",
                borderRadius: "var(--pf-radius-xl)",
                border: "1px solid rgba(226, 232, 240, 0.9)",
                boxShadow: "0 2px 10px rgba(0,0,0,0.02)",
                overflow: "hidden",
              }}
            >
              <div style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left" }}>
                  <thead>
                    <tr style={{ background: "#f8fafc", borderBottom: "1px solid #e2e8f0" }}>
                      <th style={{ padding: "12px 18px", fontSize: 12, fontWeight: 700, color: "var(--pf-text-tertiary)", textTransform: "uppercase" }}>
                        Format & Dimensions
                      </th>
                      <th style={{ padding: "12px 18px", fontSize: 12, fontWeight: 700, color: "var(--pf-text-tertiary)", textTransform: "uppercase" }}>
                        B&W Rate / Page
                      </th>
                      <th style={{ padding: "12px 18px", fontSize: 12, fontWeight: 700, color: "var(--pf-text-tertiary)", textTransform: "uppercase" }}>
                        Color Rate / Page
                      </th>
                      <th style={{ padding: "12px 18px", fontSize: 12, fontWeight: 700, color: "var(--pf-text-tertiary)", textTransform: "uppercase", textAlign: "right" }}>
                        Status
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {specialtyPaperSizes.map((size) => {
                      const bwRule = pricingRules.find((r) => r.paperSize === size && r.colorMode === "BW");
                      const colorRule = pricingRules.find((r) => r.paperSize === size && r.colorMode === "COLOR");
                      if (!bwRule || !colorRule) return null;

                      const isAnyActive = bwRule.active || colorRule.active;

                      return (
                        <tr
                          key={size}
                          style={{
                            borderBottom: "1px solid #f1f5f9",
                            background: isAnyActive ? "#ffffff" : "#fbfcfd",
                            transition: "background 0.15s ease",
                          }}
                        >
                          <td style={{ padding: "14px 18px" }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                              <span
                                style={{
                                  padding: "4px 10px",
                                  borderRadius: "8px",
                                  background: "#f1f5f9",
                                  color: "var(--pf-text-primary)",
                                  fontSize: 13,
                                  fontWeight: 800,
                                }}
                              >
                                {size}
                              </span>
                              <div>
                                <div style={{ fontSize: 13, fontWeight: 700, color: "var(--pf-text-primary)" }}>
                                  {size === "A3" ? "A3 Poster / CAD" : size === "LEGAL" ? "Legal / Court Stamp" : size === "LETTER" ? "US Letter" : size === "A5" ? "A5 Booklet" : size}
                                </div>
                                <div style={{ fontSize: 11, color: "var(--pf-text-tertiary)" }}>
                                  {PAPER_DIMENSIONS[size] || "Standard"}
                                </div>
                              </div>
                            </div>
                          </td>

                          {/* B&W Price Input */}
                          <td style={{ padding: "14px 18px" }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                              <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                                <span style={{ fontSize: 13, fontWeight: 600, color: "var(--pf-text-secondary)" }}>₹</span>
                                <input
                                  type="number"
                                  step="0.5"
                                  min="0"
                                  value={bwRule.price}
                                  onChange={(e) => handlePriceRuleChange(bwRule.id, parseFloat(e.target.value) || 0)}
                                  disabled={!bwRule.active}
                                  className="pf-input"
                                  style={{
                                    width: 72,
                                    height: 36,
                                    textAlign: "center",
                                    fontWeight: 700,
                                    fontSize: 14,
                                    opacity: bwRule.active ? 1 : 0.5,
                                  }}
                                />
                              </div>
                              <label className="pf-switch pf-switch-sm" title={bwRule.active ? "Enabled" : "Disabled"}>
                                <input
                                  type="checkbox"
                                  checked={bwRule.active}
                                  onChange={() => handlePriceRuleToggle(bwRule.id)}
                                />
                                <span className="pf-switch-slider" />
                              </label>
                            </div>
                          </td>

                          {/* Color Price Input */}
                          <td style={{ padding: "14px 18px" }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                              <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                                <span style={{ fontSize: 13, fontWeight: 600, color: "var(--pf-text-secondary)" }}>₹</span>
                                <input
                                  type="number"
                                  step="0.5"
                                  min="0"
                                  value={colorRule.price}
                                  onChange={(e) => handlePriceRuleChange(colorRule.id, parseFloat(e.target.value) || 0)}
                                  disabled={!colorRule.active}
                                  className="pf-input"
                                  style={{
                                    width: 72,
                                    height: 36,
                                    textAlign: "center",
                                    fontWeight: 700,
                                    fontSize: 14,
                                    opacity: colorRule.active ? 1 : 0.5,
                                  }}
                                />
                              </div>
                              <label className="pf-switch pf-switch-sm" title={colorRule.active ? "Enabled" : "Disabled"}>
                                <input
                                  type="checkbox"
                                  checked={colorRule.active}
                                  onChange={() => handlePriceRuleToggle(colorRule.id)}
                                />
                                <span className="pf-switch-slider" />
                              </label>
                            </div>
                          </td>

                          <td style={{ padding: "14px 18px", textAlign: "right" }}>
                            <span
                              className="pf-badge"
                              style={{
                                background: isAnyActive ? "#dcfce7" : "#f1f5f9",
                                color: isAnyActive ? "#15803d" : "#64748b",
                                fontSize: 11,
                                fontWeight: 700,
                              }}
                            >
                              {isAnyActive ? "Enabled" : "Disabled"}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════
          TAB 2: FINISHING & BINDING (CATALOG + DRAWER TRIGGER)
         ══════════════════════════════════════════════════════════════ */}
      {activeTab === "finishing" && (
        <div className="pf-animate-in">
          {/* Section Toolbar: Categories + Search + Add Button */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              flexWrap: "wrap",
              gap: 12,
              marginBottom: 18,
            }}
          >
            {/* Category Filter Pills */}
            <div style={{ display: "flex", gap: 4, background: "#f1f5f9", padding: 3, borderRadius: "var(--pf-radius-md)" }}>
              <button
                onClick={() => setServiceCategory("all")}
                style={{
                  padding: "6px 12px",
                  borderRadius: 6,
                  border: "none",
                  background: serviceCategory === "all" ? "#ffffff" : "transparent",
                  color: serviceCategory === "all" ? "var(--pf-blue-600)" : "var(--pf-text-secondary)",
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: "pointer",
                  boxShadow: serviceCategory === "all" ? "0 1px 3px rgba(0,0,0,0.06)" : "none",
                }}
              >
                All
              </button>
              <button
                onClick={() => setServiceCategory("binding")}
                style={{
                  padding: "6px 12px",
                  borderRadius: 6,
                  border: "none",
                  background: serviceCategory === "binding" ? "#ffffff" : "transparent",
                  color: serviceCategory === "binding" ? "var(--pf-blue-600)" : "var(--pf-text-secondary)",
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: "pointer",
                  boxShadow: serviceCategory === "binding" ? "0 1px 3px rgba(0,0,0,0.06)" : "none",
                }}
              >
                Binding
              </button>
              <button
                onClick={() => setServiceCategory("finishing")}
                style={{
                  padding: "6px 12px",
                  borderRadius: 6,
                  border: "none",
                  background: serviceCategory === "finishing" ? "#ffffff" : "transparent",
                  color: serviceCategory === "finishing" ? "var(--pf-blue-600)" : "var(--pf-text-secondary)",
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: "pointer",
                  boxShadow: serviceCategory === "finishing" ? "0 1px 3px rgba(0,0,0,0.06)" : "none",
                }}
              >
                Finishing
              </button>
              <button
                onClick={() => setServiceCategory("extra")}
                style={{
                  padding: "6px 12px",
                  borderRadius: 6,
                  border: "none",
                  background: serviceCategory === "extra" ? "#ffffff" : "transparent",
                  color: serviceCategory === "extra" ? "var(--pf-blue-600)" : "var(--pf-text-secondary)",
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: "pointer",
                  boxShadow: serviceCategory === "extra" ? "0 1px 3px rgba(0,0,0,0.06)" : "none",
                }}
              >
                Extra
              </button>
            </div>

            {/* Search + Add Custom Service Drawer Trigger */}
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <div style={{ position: "relative" }}>
                <Search size={14} style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", color: "var(--pf-text-tertiary)" }} />
                <input
                  type="text"
                  placeholder="Search services..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pf-input"
                  style={{ height: 36, paddingLeft: 30, paddingRight: 10, fontSize: 12, width: 170 }}
                />
              </div>

              <button
                onClick={() => setShowAddDrawer(true)}
                className="pf-btn pf-btn-primary pf-btn-sm"
                style={{ gap: 6, fontWeight: 700 }}
              >
                <Plus size={15} /> Add Custom Service
              </button>
            </div>
          </div>

          {/* Service Cards Grid */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(290px, 1fr))", gap: 14 }}>
            {filteredServices.map((svc) => (
              <div
                key={svc.id}
                className="pf-config-card"
                style={{
                  padding: 16,
                  margin: 0,
                  background: svc.active ? "#ffffff" : "#f8fafc",
                  border: svc.active ? "1.5px solid #e2e8f0" : "1.5px dashed #cbd5e1",
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                  gap: 12,
                }}
              >
                <div>
                  <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 8, marginBottom: 6 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <span
                        style={{
                          width: 30,
                          height: 30,
                          borderRadius: 8,
                          background: svc.serviceType.includes("BINDING") ? "#eff6ff" : svc.serviceType.includes("LAMINATION") ? "#fef3c7" : "#f1f5f9",
                          color: svc.serviceType.includes("BINDING") ? "var(--pf-blue-600)" : svc.serviceType.includes("LAMINATION") ? "#d97706" : "var(--pf-text-primary)",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                        }}
                      >
                        {svc.serviceType.includes("BINDING") ? (
                          <BookOpen size={15} />
                        ) : svc.serviceType.includes("LAMINATION") ? (
                          <Shield size={15} />
                        ) : (
                          <Scissors size={15} />
                        )}
                      </span>
                      <h3 style={{ fontSize: 14, fontWeight: 700, margin: 0, color: "var(--pf-text-primary)" }}>
                        {svc.name}
                      </h3>
                    </div>

                    {/* Toggle Switch */}
                    <label className="pf-switch" title={svc.active ? "Active" : "Inactive"}>
                      <input
                        type="checkbox"
                        checked={svc.active}
                        onChange={() => handleServiceToggle(svc.id)}
                      />
                      <span className="pf-switch-slider" />
                    </label>
                  </div>

                  {svc.description && (
                    <p style={{ fontSize: 12, color: "var(--pf-text-tertiary)", margin: "0 0 10px 0", lineHeight: 1.4 }}>
                      {svc.description}
                    </p>
                  )}
                </div>

                {/* Price editor & delete */}
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", paddingTop: 10, borderTop: "1px solid #f1f5f9" }}>
                  <span style={{ fontSize: 11, fontWeight: 700, color: "var(--pf-text-tertiary)", textTransform: "uppercase" }}>
                    Price to Customer
                  </span>

                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <span style={{ fontSize: 14, fontWeight: 700, color: "var(--pf-text-secondary)" }}>₹</span>
                    <input
                      type="number"
                      step="1"
                      min="0"
                      value={svc.price}
                      onChange={(e) => handleServicePriceChange(svc.id, parseFloat(e.target.value) || 0)}
                      disabled={!svc.active}
                      className="pf-input"
                      style={{
                        width: 75,
                        height: 34,
                        textAlign: "center",
                        fontWeight: 700,
                        fontSize: 14,
                        padding: "2px 6px",
                        opacity: svc.active ? 1 : 0.5,
                      }}
                    />
                    {svc.id.startsWith("svc_") && parseInt(svc.id.replace("svc_", "")) > 1000 && (
                      <button
                        onClick={() => handleDeleteService(svc.id)}
                        title="Delete custom service"
                        style={{ background: "none", border: "none", cursor: "pointer", color: "#ef4444", padding: 4 }}
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}

            {filteredServices.length === 0 && (
              <div
                style={{
                  gridColumn: "1 / -1",
                  padding: "40px 24px",
                  textAlign: "center",
                  background: "#f8fafc",
                  borderRadius: "var(--pf-radius-xl)",
                  border: "1.5px dashed #cbd5e1",
                }}
              >
                <Scissors size={28} style={{ color: "#94a3b8", margin: "0 auto 10px" }} />
                <h4 style={{ fontSize: 14, fontWeight: 700, color: "var(--pf-text-secondary)", margin: 0 }}>
                  No finishing services match your filter
                </h4>
                <p style={{ fontSize: 12, color: "var(--pf-text-tertiary)", margin: "4px 0 14px" }}>
                  {searchQuery ? `No results found for "${searchQuery}".` : "No services found in this category."}
                </p>
                <button
                  onClick={() => { setSearchQuery(""); setServiceCategory("all"); }}
                  className="pf-btn pf-btn-secondary pf-btn-sm"
                  style={{ fontSize: 12 }}
                >
                  Clear Filters
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════
          TAB 3: LIVE PRICE SIMULATOR (DEDICATED FULL SCREEN VIEW)
         ══════════════════════════════════════════════════════════════ */}
      {activeTab === "simulator" && (
        <div className="pf-animate-in">
          <div style={{ marginBottom: 16 }}>
            <h2 style={{ fontSize: 16, fontWeight: 800, margin: 0, color: "var(--pf-text-primary)" }}>
              Interactive Customer Price Simulator
            </h2>
            <p style={{ fontSize: 12, color: "var(--pf-text-tertiary)", margin: "2px 0 0" }}>
              Verify quote accuracy and effective rates in real-time before customer placement.
            </p>
          </div>

          <div
            className="pf-config-card"
            style={{
              padding: 24,
              margin: 0,
              background: "linear-gradient(135deg, #ffffff 0%, #f8fafc 100%)",
              border: "1.5px solid #dbeafe",
              boxShadow: "0 6px 24px rgba(37, 99, 235, 0.05)",
            }}
          >
            {/* Quick Test Presets */}
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 20 }}>
              <span style={{ fontSize: 12, fontWeight: 700, color: "var(--pf-text-tertiary)", textTransform: "uppercase" }}>
                Test Scenarios:
              </span>
              <button
                type="button"
                className="pf-btn pf-btn-secondary pf-btn-sm"
                onClick={() => applySimulatorPreset(15, 1, "A4", "BW", "svc_4")}
                style={{ fontSize: 11, padding: "4px 10px", height: "auto" }}
              >
                📝 College Notes (15 pgs B&W + Staple)
              </button>
              <button
                type="button"
                className="pf-btn pf-btn-secondary pf-btn-sm"
                onClick={() => applySimulatorPreset(50, 2, "A4", "BW", "svc_1")}
                style={{ fontSize: 11, padding: "4px 10px", height: "auto" }}
              >
                📚 Project Thesis (50 pgs × 2 copies + Spiral)
              </button>
              <button
                type="button"
                className="pf-btn pf-btn-secondary pf-btn-sm"
                onClick={() => applySimulatorPreset(20, 1, "A4", "COLOR")}
                style={{ fontSize: 11, padding: "4px 10px", height: "auto" }}
              >
                🎨 Color Pitch Deck (20 pgs Color)
              </button>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: 24, alignItems: "start" }}>
              {/* Left Side: Controls */}
              <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                {/* Format & Mode */}
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                  <div>
                    <label style={{ fontSize: 12, fontWeight: 700, color: "var(--pf-text-secondary)", display: "block", marginBottom: 6 }}>
                      Paper Format
                    </label>
                    <select
                      className="pf-input pf-select"
                      value={testPaper}
                      onChange={(e) => setTestPaper(e.target.value as PaperSize)}
                    >
                      <option value="A4">A4 (Standard)</option>
                      <option value="A3">A3 (Poster)</option>
                      <option value="LEGAL">Legal (Court)</option>
                      <option value="LETTER">Letter</option>
                      <option value="A5">A5 (Booklet)</option>
                    </select>
                  </div>

                  <div>
                    <label style={{ fontSize: 12, fontWeight: 700, color: "var(--pf-text-secondary)", display: "block", marginBottom: 6 }}>
                      Color Mode
                    </label>
                    <select
                      className="pf-input pf-select"
                      value={testColor}
                      onChange={(e) => setTestColor(e.target.value as ColorMode)}
                    >
                      <option value="BW">Black & White</option>
                      <option value="COLOR">Full Color</option>
                    </select>
                  </div>
                </div>

                {/* Pages Slider */}
                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, fontWeight: 700, marginBottom: 4 }}>
                    <span style={{ color: "var(--pf-text-secondary)" }}>Page Count</span>
                    <span style={{ color: "var(--pf-blue-600)" }}>{testPages} pages</span>
                  </div>
                  <input
                    type="range"
                    min="1"
                    max="150"
                    value={testPages}
                    onChange={(e) => setTestPages(parseInt(e.target.value))}
                    style={{ width: "100%", accentColor: "var(--pf-blue-600)" }}
                  />
                </div>

                {/* Copies Slider */}
                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, fontWeight: 700, marginBottom: 4 }}>
                    <span style={{ color: "var(--pf-text-secondary)" }}>Number of Copies</span>
                    <span style={{ color: "var(--pf-blue-600)" }}>{testCopies} {testCopies === 1 ? "copy" : "copies"}</span>
                  </div>
                  <input
                    type="range"
                    min="1"
                    max="10"
                    value={testCopies}
                    onChange={(e) => setTestCopies(parseInt(e.target.value))}
                    style={{ width: "100%", accentColor: "var(--pf-blue-600)" }}
                  />
                </div>

                {/* Add-on Finishing */}
                <div>
                  <label style={{ fontSize: 12, fontWeight: 700, color: "var(--pf-text-secondary)", display: "block", marginBottom: 6 }}>
                    Finishing Add-on
                  </label>
                  <select
                    className="pf-input pf-select"
                    value={testServiceId}
                    onChange={(e) => setTestServiceId(e.target.value)}
                  >
                    <option value="">None (Standard Loose Sheets)</option>
                    {services
                      .filter((s) => s.active)
                      .map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} (+₹{s.price})
                        </option>
                      ))}
                  </select>
                </div>
              </div>

              {/* Right Side: Instant Customer Quote Receipt */}
              <div
                style={{
                  background: "#ffffff",
                  borderRadius: "var(--pf-radius-lg)",
                  border: "1px solid #e2e8f0",
                  padding: 20,
                  boxShadow: "0 4px 12px rgba(0,0,0,0.03)",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14 }}>
                  <span style={{ fontSize: 11, fontWeight: 800, color: "var(--pf-blue-600)", textTransform: "uppercase" }}>
                    Customer Order Receipt
                  </span>
                  <span className="pf-badge" style={{ background: "#dcfce7", color: "#15803d", fontSize: 11, fontWeight: 700 }}>
                    Live Calculated
                  </span>
                </div>

                <div style={{ display: "flex", flexDirection: "column", gap: 10, fontSize: 13, marginBottom: 14 }}>
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <span style={{ color: "var(--pf-text-secondary)" }}>
                      Printing ({testPages} pgs × {testCopies} {testCopies === 1 ? "copy" : "copies"} @ ₹{testPageRate}/p):
                    </span>
                    <span style={{ fontWeight: 700 }}>{formatCurrency(testPrintTotal)}</span>
                  </div>

                  {selectedTestService && (
                    <div style={{ display: "flex", justifyContent: "space-between" }}>
                      <span style={{ color: "var(--pf-text-secondary)" }}>
                        {selectedTestService.name} ({testCopies} × ₹{selectedTestService.price}):
                      </span>
                      <span style={{ fontWeight: 700 }}>{formatCurrency(testServiceTotal)}</span>
                    </div>
                  )}

                  <div style={{ display: "flex", justifyContent: "space-between", color: "var(--pf-text-tertiary)", fontSize: 12 }}>
                    <span>Store Counter Pickup:</span>
                    <span style={{ color: "#16a34a", fontWeight: 700 }}>FREE</span>
                  </div>
                </div>

                <div className="pf-divider" style={{ margin: "12px 0" }} />

                <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between" }}>
                  <div>
                    <span style={{ fontSize: 12, fontWeight: 700, color: "var(--pf-text-tertiary)", textTransform: "uppercase" }}>
                      Customer Pays:
                    </span>
                    <div style={{ fontSize: 11, color: "var(--pf-text-tertiary)" }}>
                      Effective per page: ₹{(grandTotal / (testPages * testCopies)).toFixed(2)}
                    </div>
                  </div>
                  <span style={{ fontSize: 26, fontWeight: 900, color: "var(--pf-blue-600)", letterSpacing: "-0.02em" }}>
                    {formatCurrency(grandTotal)}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════
          CENTERED MODERN MODAL FOR "ADD CUSTOM SERVICE"
         ══════════════════════════════════════════════════════════════ */}
      {showAddDrawer && (
        <div
          className="pf-modal-backdrop"
          onClick={() => setShowAddDrawer(false)}
        >
          <div
            className="pf-modal-card"
            style={{
              maxWidth: 480,
              padding: "24px 26px",
              boxShadow: "0 25px 60px -15px rgba(15, 23, 42, 0.3), 0 0 0 1px rgba(226, 232, 240, 0.9)",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                marginBottom: 20,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <span
                  style={{
                    width: 38,
                    height: 38,
                    borderRadius: "10px",
                    background: "rgba(37, 99, 235, 0.08)",
                    color: "var(--pf-blue-600)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Plus size={20} />
                </span>
                <div>
                  <h3 style={{ fontSize: 17, fontWeight: 800, margin: 0, color: "var(--pf-text-primary)" }}>
                    Add Custom Service
                  </h3>
                  <p style={{ fontSize: 12, color: "var(--pf-text-tertiary)", margin: "2px 0 0" }}>
                    Configure a new binding or finishing add-on
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowAddDrawer(false)}
                style={{
                  background: "#f1f5f9",
                  border: "none",
                  cursor: "pointer",
                  color: "var(--pf-text-secondary)",
                  width: 30,
                  height: 30,
                  borderRadius: "50%",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  transition: "background 0.15s ease",
                }}
              >
                <X size={16} />
              </button>
            </div>

            {/* Modal Form */}
            <form onSubmit={handleAddService} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              {/* Category Pills Selector */}
              <div>
                <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "var(--pf-text-secondary)", marginBottom: 8 }}>
                  Service Category *
                </label>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 6 }}>
                  {CATEGORY_OPTIONS.map((cat) => {
                    const Icon = cat.icon;
                    const isSelected = newServiceType === cat.id;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setNewServiceType(cat.id)}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          gap: 6,
                          padding: "8px 10px",
                          borderRadius: "var(--pf-radius-md)",
                          border: isSelected ? "2px solid var(--pf-blue-600)" : "1.5px solid #e2e8f0",
                          background: isSelected ? "rgba(37, 99, 235, 0.08)" : "#ffffff",
                          cursor: "pointer",
                          transition: "all 0.15s ease",
                        }}
                      >
                        <Icon size={13} color={isSelected ? "var(--pf-blue-600)" : "#64748b"} />
                        <span style={{ fontSize: 12, fontWeight: isSelected ? 800 : 600, color: isSelected ? "var(--pf-blue-600)" : "var(--pf-text-primary)" }}>
                          {cat.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Service Name */}
              <div>
                <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "var(--pf-text-secondary)", marginBottom: 6 }}>
                  Service Name *
                </label>
                <input
                  type="text"
                  className="pf-input"
                  placeholder="e.g. Hardcover Book Binding, Gold Foil Stamp"
                  value={newServiceName}
                  onChange={(e) => setNewServiceName(e.target.value)}
                  required
                  style={{ height: 40 }}
                />
              </div>

              {/* Price to Customer */}
              <div>
                <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "var(--pf-text-secondary)", marginBottom: 6 }}>
                  Price to Customer (₹) *
                </label>
                <div style={{ position: "relative" }}>
                  <span style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", fontWeight: 800, color: "var(--pf-text-secondary)" }}>
                    ₹
                  </span>
                  <input
                    type="number"
                    step="1"
                    min="0"
                    className="pf-input"
                    placeholder="35"
                    value={newServicePrice}
                    onChange={(e) => setNewServicePrice(e.target.value)}
                    required
                    style={{ paddingLeft: 28, height: 40, fontSize: 15, fontWeight: 700 }}
                  />
                </div>
              </div>

              {/* Description */}
              <div>
                <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "var(--pf-text-secondary)", marginBottom: 6 }}>
                  Description (Optional)
                </label>
                <input
                  type="text"
                  className="pf-input"
                  placeholder="e.g. Premium hardcover with embossed lettering"
                  value={newServiceDesc}
                  onChange={(e) => setNewServiceDesc(e.target.value)}
                  style={{ height: 40 }}
                />
              </div>

              {/* Live Card Preview */}
              <div
                style={{
                  padding: 12,
                  borderRadius: "var(--pf-radius-lg)",
                  background: "#f8fafc",
                  border: "1.5px dashed #cbd5e1",
                }}
              >
                <div style={{ fontSize: 10, fontWeight: 800, color: "var(--pf-text-tertiary)", textTransform: "uppercase", marginBottom: 6 }}>
                  Live Catalog Preview
                </div>
                <div
                  style={{
                    background: "#ffffff",
                    borderRadius: "var(--pf-radius-md)",
                    border: "1px solid #e2e8f0",
                    padding: 12,
                    boxShadow: "0 2px 6px rgba(0,0,0,0.03)",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <span
                        style={{
                          width: 24,
                          height: 24,
                          borderRadius: 6,
                          background: "#eff6ff",
                          color: "var(--pf-blue-600)",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                        }}
                      >
                        <Tag size={12} />
                      </span>
                      <span style={{ fontSize: 13, fontWeight: 700, color: "var(--pf-text-primary)" }}>
                        {newServiceName.trim() || "Your Service Name"}
                      </span>
                    </div>
                    <span className="pf-badge pf-badge-blue" style={{ fontSize: 10, fontWeight: 800 }}>
                      ACTIVE
                    </span>
                  </div>
                  <p style={{ fontSize: 11, color: "var(--pf-text-tertiary)", margin: "0 0 6px 0" }}>
                    {newServiceDesc.trim() || "Service description preview"}
                  </p>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderTop: "1px solid #f1f5f9", paddingTop: 6 }}>
                    <span style={{ fontSize: 11, color: "var(--pf-text-secondary)", fontWeight: 600 }}>Price</span>
                    <span style={{ fontSize: 14, fontWeight: 800, color: "var(--pf-blue-600)" }}>
                      ₹{newServicePrice ? parseFloat(newServicePrice) : "0"}
                    </span>
                  </div>
                </div>
              </div>

              {/* Modal Footer Actions */}
              <div
                style={{
                  marginTop: 6,
                  paddingTop: 14,
                  borderTop: "1px solid #e2e8f0",
                  display: "flex",
                  gap: 10,
                  justifyContent: "flex-end",
                }}
              >
                <button
                  type="button"
                  onClick={() => setShowAddDrawer(false)}
                  className="pf-btn pf-btn-secondary pf-btn-sm"
                  style={{ padding: "8px 16px" }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="pf-btn pf-btn-primary pf-btn-sm"
                  style={{ padding: "8px 20px", fontWeight: 800 }}
                >
                  <Check size={14} /> Add Service
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
