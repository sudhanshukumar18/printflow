"use client";

import React, { useState } from "react";
import {
  FileText, Plus, Check, Save, RotateCcw,
  Sparkles, Sliders, ToggleLeft, ToggleRight, CheckCircle2, AlertCircle
} from "lucide-react";
import { DEMO_PRICING_RULES, DEMO_SERVICES } from "@/lib/mock-data";
import { useSubscription } from "@/hooks/use-subscription";
import type { PricingRule, Service } from "@/lib/types";
import { formatCurrency } from "@/lib/utils";

export function OwnerServices() {
  const { isReadOnly, checkCanMutate } = useSubscription();
  const [pricingRules, setPricingRules] = useState<PricingRule[]>(DEMO_PRICING_RULES);
  const [services, setServices] = useState<Service[]>(DEMO_SERVICES);
  const [hasChanges, setHasChanges] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);

  React.useEffect(() => {
    try {
      const savedRules = localStorage.getItem("printflow_pricing_rules");
      if (savedRules) setPricingRules(JSON.parse(savedRules));
      const savedSvcs = localStorage.getItem("printflow_services");
      if (savedSvcs) setServices(JSON.parse(savedSvcs));
    } catch {}
  }, []);


  // New service modal state
  const [showAddModal, setShowAddModal] = useState(false);
  const [newServiceName, setNewServiceName] = useState("");
  const [newServicePrice, setNewServicePrice] = useState("");
  const [newServiceDesc, setNewServiceDesc] = useState("");

  // Live calculator test state
  const [testPages, setTestPages] = useState(25);
  const [testCopies, setTestCopies] = useState(1);
  const [testColor, setTestColor] = useState<"BW" | "COLOR">("BW");
  const [testPaper, setTestPaper] = useState("A4");
  const [testServiceId, setTestServiceId] = useState<string>("svc_1"); // Spiral binding

  const handlePriceRuleChange = (id: string, newPrice: number) => {
    if (!checkCanMutate("Modifying pricing rules")) return;
    setPricingRules((prev) =>
      prev.map((r) => (r.id === id ? { ...r, price: newPrice } : r))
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
      prev.map((s) => (s.id === id ? { ...s, price: newPrice } : s))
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
    setPricingRules(DEMO_PRICING_RULES);
    setServices(DEMO_SERVICES);
    setHasChanges(false);
  };

  const handleAddService = (e: React.FormEvent) => {
    e.preventDefault();
    if (!checkCanMutate("Adding a new service")) return;
    if (!newServiceName.trim() || !newServicePrice) return;

    const newSvc: Service = {
      id: `svc_${Date.now()}`,
      printCenterId: "center_001",
      name: newServiceName.trim(),
      serviceType: "DELIVERY",
      description: newServiceDesc.trim() || "Custom print finishing service",
      price: parseFloat(newServicePrice) || 0,
      active: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    setServices((prev) => [...prev, newSvc]);
    setNewServiceName("");
    setNewServicePrice("");
    setNewServiceDesc("");
    setShowAddModal(false);
    setHasChanges(true);
  };

  // Calculate live test preview
  const matchedRule = pricingRules.find(
    (r) => r.paperSize === testPaper && r.colorMode === testColor && r.active
  );
  const testPageRate = matchedRule?.price || (testColor === "COLOR" ? 5 : 1);
  const testPrintTotal = testPages * testCopies * testPageRate;
  const selectedTestService = services.find((s) => s.id === testServiceId && s.active);
  const testServiceTotal = selectedTestService ? selectedTestService.price * testCopies : 0;
  const grandTotal = testPrintTotal + testServiceTotal;

  return (
    <div className="pf-animate-in" style={{ paddingBottom: 40 }}>
      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 20 }}>
        <div>
          <h1 style={{ fontSize: 32, fontWeight: 900, color: "var(--pf-text-primary)", letterSpacing: "-0.02em", margin: "0 0 6px 0" }}>
            Pricing & Services
          </h1>
          <p style={{ fontSize: 15, color: "var(--pf-text-tertiary)", margin: 0 }}>
            Configure standard printing rates and finishing options for customers
          </p>
        </div>

        <div style={{ display: "flex", gap: 8 }}>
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
              onClick={handleResetDefaults}
              className="pf-btn pf-btn-secondary pf-btn-sm"
              title="Reset to demo defaults"
            >
              <RotateCcw size={15} /> Reset
            </button>
          )}

          <button
            onClick={handleSaveAll}
            disabled={!hasChanges}
            className={`pf-btn pf-btn-sm ${hasChanges ? "pf-btn-primary" : "pf-btn-secondary"}`}
            style={{ opacity: hasChanges ? 1 : 0.6 }}
          >
            <Save size={15} /> Save Rates
          </button>
        </div>
      </div>

      {saveSuccess && (
        <div
          className="pf-animate-in"
          style={{
            padding: "12px 16px",
            background: "rgba(16, 185, 129, 0.1)",
            color: "var(--pf-success)",
            borderRadius: "var(--pf-radius-md)",
            display: "flex",
            alignItems: "center",
            gap: 8,
            marginBottom: 20,
            fontSize: 13,
            fontWeight: 600,
          }}
        >
          <CheckCircle2 size={16} /> Pricing rules and services saved successfully!
        </div>
      )}

      {/* Grid: Left Column (Per-page rates & Services) - Right Column (Live Rate Test & Add) */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: 24 }}>
        {/* Per-Page Printing Rates */}
        <div>
          <div className="pf-section-title">Per-Page Printing Rates</div>
          <div className="pf-glass" style={{ padding: 18, marginBottom: 24 }}>
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {pricingRules.map((rule) => (
                <div
                  key={rule.id}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    padding: "10px 14px",
                    background: rule.active ? "white" : "#f8fafc",
                    borderRadius: "var(--pf-radius-md)",
                    border: "1px solid var(--pf-border-subtle)",
                    opacity: rule.active ? 1 : 0.6,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                    <button
                      onClick={() => handlePriceRuleToggle(rule.id)}
                      style={{
                        background: "none",
                        border: "none",
                        cursor: "pointer",
                        color: rule.active ? "var(--pf-blue-600)" : "var(--pf-text-tertiary)",
                        padding: 0,
                      }}
                      title={rule.active ? "Disable rate" : "Enable rate"}
                    >
                      {rule.active ? <ToggleRight size={26} /> : <ToggleLeft size={26} />}
                    </button>

                    <div>
                      <div style={{ fontSize: 14, fontWeight: 700, color: "var(--pf-text-primary)" }}>
                        {rule.paperSize} — {rule.colorMode === "BW" ? "Black & White" : "Color"}
                      </div>
                      <div style={{ fontSize: 11, color: "var(--pf-text-tertiary)" }}>
                        Rate per single side page
                      </div>
                    </div>
                  </div>

                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <span style={{ fontSize: 14, fontWeight: 600, color: "var(--pf-text-secondary)" }}>₹</span>
                    <input
                      type="number"
                      step="0.25"
                      min="0"
                      value={rule.price}
                      onChange={(e) => handlePriceRuleChange(rule.id, parseFloat(e.target.value) || 0)}
                      disabled={!rule.active}
                      className="pf-input"
                      style={{ width: 75, height: 36, padding: "4px 8px", textAlign: "right", fontWeight: 700 }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Add-on Finishing Services */}
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
            <div className="pf-section-title" style={{ margin: 0 }}>
              Finishing & Binding Services
            </div>
            <button
              onClick={() => setShowAddModal(true)}
              className="pf-btn pf-btn-ghost pf-btn-sm"
              style={{ fontSize: 12 }}
            >
              <Plus size={14} /> Add Service
            </button>
          </div>

          <div className="pf-glass" style={{ padding: 18 }}>
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {services.map((svc) => (
                <div
                  key={svc.id}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    padding: "10px 14px",
                    background: svc.active ? "white" : "#f8fafc",
                    borderRadius: "var(--pf-radius-md)",
                    border: "1px solid var(--pf-border-subtle)",
                    opacity: svc.active ? 1 : 0.6,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                    <button
                      onClick={() => handleServiceToggle(svc.id)}
                      style={{
                        background: "none",
                        border: "none",
                        cursor: "pointer",
                        color: svc.active ? "var(--pf-blue-600)" : "var(--pf-text-tertiary)",
                        padding: 0,
                      }}
                      title={svc.active ? "Disable service" : "Enable service"}
                    >
                      {svc.active ? <ToggleRight size={26} /> : <ToggleLeft size={26} />}
                    </button>

                    <div>
                      <div style={{ fontSize: 14, fontWeight: 700, color: "var(--pf-text-primary)" }}>
                        {svc.name}
                      </div>
                      {svc.description && (
                        <div style={{ fontSize: 11, color: "var(--pf-text-tertiary)" }}>
                          {svc.description}
                        </div>
                      )}
                    </div>
                  </div>

                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <span style={{ fontSize: 14, fontWeight: 600, color: "var(--pf-text-secondary)" }}>₹</span>
                    <input
                      type="number"
                      step="1"
                      min="0"
                      value={svc.price}
                      onChange={(e) => handleServicePriceChange(svc.id, parseFloat(e.target.value) || 0)}
                      disabled={!svc.active}
                      className="pf-input"
                      style={{ width: 75, height: 36, padding: "4px 8px", textAlign: "right", fontWeight: 700 }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right Column: Live Price Simulator & Testing Tool */}
        <div>
          <div className="pf-section-title">Live Rate Simulator</div>
          <div
            className="pf-glass"
            style={{
              padding: 22,
              background: "linear-gradient(135deg, rgba(255, 255, 255, 0.8), rgba(239, 246, 255, 0.8))",
              border: "1.5px solid var(--pf-blue-200)",
              marginBottom: 24,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 16 }}>
              <Sliders size={18} color="var(--pf-blue-600)" />
              <div style={{ fontSize: 14, fontWeight: 700, color: "var(--pf-text-primary)" }}>
                Test Your Pricing Formula
              </div>
            </div>

            <p style={{ fontSize: 12, color: "var(--pf-text-secondary)", marginBottom: 16 }}>
              Test how a customer order will be charged based on your current configuration:
            </p>

            {/* Config Sliders & Selects */}
            <div style={{ display: "flex", flexDirection: "column", gap: 14, marginBottom: 20 }}>
              {/* Paper & Mode */}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 600, color: "var(--pf-text-secondary)", display: "block", marginBottom: 4 }}>
                    Paper
                  </label>
                  <select
                    className="pf-input pf-select"
                    value={testPaper}
                    onChange={(e) => setTestPaper(e.target.value)}
                  >
                    <option value="A4">A4</option>
                    <option value="A3">A3</option>
                    <option value="A5">A5</option>
                    <option value="LEGAL">Legal</option>
                    <option value="LETTER">Letter</option>
                  </select>
                </div>

                <div>
                  <label style={{ fontSize: 12, fontWeight: 600, color: "var(--pf-text-secondary)", display: "block", marginBottom: 4 }}>
                    Mode
                  </label>
                  <select
                    className="pf-input pf-select"
                    value={testColor}
                    onChange={(e) => setTestColor(e.target.value as "BW" | "COLOR")}
                  >
                    <option value="BW">Black & White</option>
                    <option value="COLOR">Full Color</option>
                  </select>
                </div>
              </div>

              {/* Pages & Copies */}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 600, color: "var(--pf-text-secondary)", display: "block", marginBottom: 4 }}>
                    Pages: {testPages}
                  </label>
                  <input
                    type="range"
                    min="1"
                    max="200"
                    value={testPages}
                    onChange={(e) => setTestPages(parseInt(e.target.value))}
                    style={{ width: "100%", accentColor: "var(--pf-blue-600)" }}
                  />
                </div>

                <div>
                  <label style={{ fontSize: 12, fontWeight: 600, color: "var(--pf-text-secondary)", display: "block", marginBottom: 4 }}>
                    Copies: {testCopies}
                  </label>
                  <input
                    type="range"
                    min="1"
                    max="10"
                    value={testCopies}
                    onChange={(e) => setTestCopies(parseInt(e.target.value))}
                    style={{ width: "100%", accentColor: "var(--pf-blue-600)" }}
                  />
                </div>
              </div>

              {/* Service Select */}
              <div>
                <label style={{ fontSize: 12, fontWeight: 600, color: "var(--pf-text-secondary)", display: "block", marginBottom: 4 }}>
                  Add-on Finishing
                </label>
                <select
                  className="pf-input pf-select"
                  value={testServiceId}
                  onChange={(e) => setTestServiceId(e.target.value)}
                >
                  <option value="">None</option>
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

            {/* Price Output Breakdown */}
            <div
              style={{
                padding: 16,
                background: "white",
                borderRadius: "var(--pf-radius-md)",
                border: "1px solid var(--pf-border-subtle)",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, marginBottom: 6 }}>
                <span style={{ color: "var(--pf-text-secondary)" }}>
                  Printing ({testPages} pgs × {testCopies} copy @ ₹{testPageRate}/pg):
                </span>
                <span style={{ fontWeight: 600 }}>{formatCurrency(testPrintTotal)}</span>
              </div>

              {selectedTestService && (
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, marginBottom: 6 }}>
                  <span style={{ color: "var(--pf-text-secondary)" }}>
                    {selectedTestService.name} ({testCopies} × ₹{selectedTestService.price}):
                  </span>
                  <span style={{ fontWeight: 600 }}>{formatCurrency(testServiceTotal)}</span>
                </div>
              )}

              <div className="pf-divider" style={{ margin: "10px 0" }} />

              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ fontWeight: 700, fontSize: 15, color: "var(--pf-text-primary)" }}>
                  Total Customer Charge:
                </span>
                <span className="pf-price-total" style={{ fontSize: 22 }}>
                  {formatCurrency(grandTotal)}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Add Custom Service Modal */}
      {showAddModal && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 100,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: "rgba(15, 23, 42, 0.4)",
            backdropFilter: "blur(4px)",
            padding: 16,
          }}
          onClick={() => setShowAddModal(false)}
        >
          <div
            className="pf-animate-in"
            style={{
              width: "100%",
              maxWidth: 420,
              backgroundColor: "white",
              borderRadius: "var(--pf-radius-xl)",
              padding: 24,
              boxShadow: "var(--pf-shadow-xl)",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 style={{ fontSize: 18, fontWeight: 700, marginBottom: 16 }}>
              Add New Service
            </h3>

            <form onSubmit={handleAddService}>
              <div style={{ marginBottom: 14 }}>
                <label style={{ display: "block", fontSize: 13, fontWeight: 600, color: "var(--pf-text-secondary)", marginBottom: 6 }}>
                  Service Name
                </label>
                <input
                  type="text"
                  className="pf-input"
                  placeholder="e.g. Hardcover Binding, Golden Foil..."
                  value={newServiceName}
                  onChange={(e) => setNewServiceName(e.target.value)}
                  required
                />
              </div>

              <div style={{ marginBottom: 14 }}>
                <label style={{ display: "block", fontSize: 13, fontWeight: 600, color: "var(--pf-text-secondary)", marginBottom: 6 }}>
                  Price (₹)
                </label>
                <input
                  type="number"
                  step="1"
                  min="0"
                  className="pf-input"
                  placeholder="e.g. 50"
                  value={newServicePrice}
                  onChange={(e) => setNewServicePrice(e.target.value)}
                  required
                />
              </div>

              <div style={{ marginBottom: 20 }}>
                <label style={{ display: "block", fontSize: 13, fontWeight: 600, color: "var(--pf-text-secondary)", marginBottom: 6 }}>
                  Description (optional)
                </label>
                <input
                  type="text"
                  className="pf-input"
                  placeholder="Brief note for customers"
                  value={newServiceDesc}
                  onChange={(e) => setNewServiceDesc(e.target.value)}
                />
              </div>

              <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="pf-btn pf-btn-secondary"
                >
                  Cancel
                </button>
                <button type="submit" className="pf-btn pf-btn-primary">
                  Add Service
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
