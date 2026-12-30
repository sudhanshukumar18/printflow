"use client";

import React, { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  Landmark,
  Plus,
  Sparkles,
  Clock,
  CheckCircle2,
  Edit3,
} from "lucide-react";
import { z } from "zod";
import { SETU_SERVICE_CATEGORIES } from "@/lib/validation/setu";
import {
  useCreateGovServiceMutation,
  useSeedGovServicesMutation,
  useSetuGovServicesQuery,
  useUpdateGovServiceMutation,
} from "@/hooks/setu/use-setu-data";
import { SETU_SERVICE_CATEGORY_LABELS } from "@/lib/setu-logic";
import { formatCurrency } from "@/lib/utils";
import type { SetuGovService } from "@/lib/types/setu";
import { SetuEmptyState, SetuErrorBanner, SetuModal } from "./setu-ui-primitives";

const serviceFormSchema = z.object({
  name: z.string().trim().min(2, "Service name is required").max(120),
  category: z.enum(SETU_SERVICE_CATEGORIES),
  description: z.string().trim().max(500).optional(),
  requiredDocumentsText: z.string().trim().min(2, "Add at least one required document"),
  optionalDocumentsText: z.string().trim().optional(),
  govFee: z.number().min(0).max(500000),
  serviceCharge: z.number().min(0).max(100000),
  estimatedDays: z.number().int().min(0).max(365),
});

type ServiceFormValues = z.infer<typeof serviceFormSchema>;

export function SetuGovServicesPanel({ shopId }: { shopId: string }) {
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<SetuGovService | null>(null);
  const [actionError, setActionError] = useState("");
  const [toast, setToast] = useState("");

  const { data: services = [], isLoading, error } = useSetuGovServicesQuery(shopId);
  const seedMutation = useSeedGovServicesMutation(shopId);
  const createMutation = useCreateGovServiceMutation(shopId);
  const updateMutation = useUpdateGovServiceMutation(shopId);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<ServiceFormValues>({
    resolver: zodResolver(serviceFormSchema),
    defaultValues: {
      name: "",
      category: "OTHER",
      description: "",
      requiredDocumentsText: "Aadhaar Card, Passport Photo",
      optionalDocumentsText: "",
      govFee: 0,
      serviceCharge: 50,
      estimatedDays: 7,
    },
  });

  const handleSeedDefaults = async () => {
    setActionError("");
    try {
      const res = await seedMutation.mutateAsync();
      setToast(
        res.createdCount > 0
          ? `Added ${res.createdCount} standard Setu services to your catalog.`
          : "All 11 standard Setu services are already in your catalog."
      );
      setTimeout(() => setToast(""), 4000);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to seed services");
    }
  };

  const openNew = () => {
    setEditing(null);
    setActionError("");
    reset({
      name: "",
      category: "OTHER",
      description: "",
      requiredDocumentsText: "Aadhaar Card, Passport Photo",
      optionalDocumentsText: "",
      govFee: 0,
      serviceCharge: 50,
      estimatedDays: 7,
    });
    setShowModal(true);
  };

  const openEdit = (svc: SetuGovService) => {
    setEditing(svc);
    setActionError("");
    reset({
      name: svc.name,
      category: svc.category,
      description: svc.description || "",
      requiredDocumentsText: svc.requiredDocuments.join(", "),
      optionalDocumentsText: svc.optionalDocuments.join(", "),
      govFee: svc.govFee,
      serviceCharge: svc.serviceCharge,
      estimatedDays: svc.estimatedDays,
    });
    setShowModal(true);
  };

  const onSubmit = async (vals: ServiceFormValues) => {
    setActionError("");
    const requiredDocuments = vals.requiredDocumentsText
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const optionalDocuments = (vals.optionalDocumentsText || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    try {
      if (editing) {
        await updateMutation.mutateAsync({
          shopId,
          serviceId: editing.id,
          name: vals.name,
          category: vals.category,
          description: vals.description,
          requiredDocuments,
          optionalDocuments,
          govFee: vals.govFee,
          serviceCharge: vals.serviceCharge,
          estimatedDays: vals.estimatedDays,
        });
      } else {
        await createMutation.mutateAsync({
          shopId,
          name: vals.name,
          category: vals.category,
          description: vals.description,
          requiredDocuments,
          optionalDocuments,
          govFee: vals.govFee,
          serviceCharge: vals.serviceCharge,
          estimatedDays: vals.estimatedDays,
          active: true,
        });
      }
      setShowModal(false);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to save service");
    }
  };

  const toggleActive = async (svc: SetuGovService) => {
    try {
      await updateMutation.mutateAsync({
        shopId,
        serviceId: svc.id,
        active: !svc.active,
      });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to toggle service");
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 12,
          flexWrap: "wrap",
        }}
      >
        <div>
          <h2 style={{ fontSize: 20, fontWeight: 800, color: "#0f172a", margin: 0 }}>
            Government Service Catalog
          </h2>
          <p style={{ fontSize: 13, color: "#64748b", margin: "4px 0 0 0" }}>
            Configure document checklists, government fees, and shop service charges per certificate or scheme.
          </p>
        </div>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button
            type="button"
            onClick={handleSeedDefaults}
            disabled={seedMutation.isPending}
            className="pf-btn pf-btn-secondary"
          >
            <Sparkles size={15} />
            <span>{seedMutation.isPending ? "Seeding..." : "Load Standard Setu Catalog"}</span>
          </button>
          <button type="button" onClick={openNew} className="pf-btn pf-btn-primary">
            <Plus size={15} />
            <span>Add Custom Service</span>
          </button>
        </div>
      </div>

      {toast && (
        <div
          style={{
            padding: "10px 14px",
            borderRadius: 10,
            background: "#ecfdf5",
            border: "1px solid #a7f3d0",
            color: "#047857",
            fontSize: 13,
            display: "flex",
            alignItems: "center",
            gap: 8,
          }}
        >
          <CheckCircle2 size={16} />
          <span>{toast}</span>
        </div>
      )}

      {(actionError || error) && (
        <SetuErrorBanner
          message={actionError || (error instanceof Error ? error.message : "Failed to load catalog")}
        />
      )}

      {isLoading ? (
        <div className="pf-card" style={{ padding: 36, textAlign: "center", color: "#64748b" }}>
          Loading government services...
        </div>
      ) : services.length === 0 ? (
        <div className="pf-card" style={{ padding: 0 }}>
          <SetuEmptyState
            icon={<Landmark size={26} />}
            title="Your Setu service catalog is empty"
            description="Load our ready-to-use catalog (Income, Caste, Domicile, PAN, Scholarship, Ration Card & more) or add your own custom services."
            action={
              <button
                type="button"
                onClick={handleSeedDefaults}
                disabled={seedMutation.isPending}
                className="pf-btn pf-btn-primary"
              >
                <Sparkles size={15} /> Load 11 Standard Setu Services
              </button>
            }
          />
        </div>
      ) : (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(310px, 1fr))",
            gap: 14,
          }}
        >
          {services.map((svc) => (
            <div
              key={svc.id}
              className="pf-card"
              style={{
                padding: 18,
                opacity: svc.active ? 1 : 0.65,
                display: "flex",
                flexDirection: "column",
                gap: 10,
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
                <div>
                  <span
                    style={{
                      fontSize: 10.5,
                      fontWeight: 700,
                      padding: "2px 8px",
                      borderRadius: 999,
                      background: "#eef2ff",
                      color: "#4338ca",
                    }}
                  >
                    {SETU_SERVICE_CATEGORY_LABELS[svc.category]}
                  </span>
                  <h3 style={{ margin: "6px 0 2px 0", fontSize: 15.5, fontWeight: 800, color: "#0f172a" }}>
                    {svc.name}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => openEdit(svc)}
                  style={{
                    padding: 6,
                    borderRadius: 8,
                    border: "1px solid #e2e8f0",
                    background: "#ffffff",
                    cursor: "pointer",
                    color: "#475569",
                  }}
                  title="Edit service"
                >
                  <Edit3 size={14} />
                </button>
              </div>

              {svc.description && (
                <p style={{ margin: 0, fontSize: 12.5, color: "#64748b" }}>{svc.description}</p>
              )}

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "1fr 1fr 1fr",
                  gap: 8,
                  padding: "10px",
                  borderRadius: 10,
                  background: "#f8fafc",
                  border: "1px solid #e2e8f0",
                  fontSize: 12,
                }}
              >
                <div>
                  <div style={{ color: "#64748b" }}>Gov Fee</div>
                  <div style={{ fontWeight: 800, color: "#0f172a" }}>{formatCurrency(svc.govFee)}</div>
                </div>
                <div>
                  <div style={{ color: "#64748b" }}>Shop Charge</div>
                  <div style={{ fontWeight: 800, color: "#047857" }}>{formatCurrency(svc.serviceCharge)}</div>
                </div>
                <div>
                  <div style={{ color: "#64748b" }}>ETA</div>
                  <div style={{ fontWeight: 700, color: "#334155", display: "flex", alignItems: "center", gap: 3 }}>
                    <Clock size={11} /> {svc.estimatedDays}d
                  </div>
                </div>
              </div>

              <div>
                <div style={{ fontSize: 11.5, fontWeight: 700, color: "#475569", marginBottom: 4 }}>
                  Required Documents ({svc.requiredDocuments.length})
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                  {svc.requiredDocuments.map((doc) => (
                    <span
                      key={doc}
                      style={{
                        fontSize: 11,
                        padding: "2px 7px",
                        borderRadius: 6,
                        background: "#f1f5f9",
                        color: "#334155",
                      }}
                    >
                      {doc}
                    </span>
                  ))}
                </div>
              </div>

              <div style={{ marginTop: "auto", paddingTop: 6, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: "#0f172a" }}>
                  Total Quote: {formatCurrency(svc.govFee + svc.serviceCharge)}
                </span>
                <button
                  type="button"
                  onClick={() => void toggleActive(svc)}
                  style={{
                    fontSize: 11.5,
                    fontWeight: 700,
                    padding: "4px 10px",
                    borderRadius: 999,
                    border: "1px solid #cbd5e1",
                    background: svc.active ? "#ecfdf5" : "#f8fafc",
                    color: svc.active ? "#047857" : "#64748b",
                    cursor: "pointer",
                  }}
                >
                  {svc.active ? "Active" : "Paused"}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {showModal && (
        <SetuModal
          title={editing ? "Edit Government Service" : "Create Government Service"}
          subtitle="Configure required docs, government fee & shop service charge"
          icon={<Landmark size={18} />}
          maxWidth={510}
          onClose={() => setShowModal(false)}
        >
          <form onSubmit={handleSubmit(onSubmit)}>
            <div className="pf-setu-modal-body">
              <div>
                <label className="pf-setu-label">Service Name *</label>
                <input
                  type="text"
                  placeholder="e.g. Senior Citizen Card"
                  {...register("name")}
                  className="pf-setu-input"
                />
                {errors.name && <p style={{ color: "#dc2626", fontSize: 11.5, margin: "4px 0 0 0" }}>{errors.name.message}</p>}
              </div>

              <div>
                <label className="pf-setu-label">Category</label>
                <select
                  {...register("category")}
                  className="pf-setu-input pf-setu-select"
                >
                  {SETU_SERVICE_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {SETU_SERVICE_CATEGORY_LABELS[cat]}
                    </option>
                  ))}
                </select>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>
                <div>
                  <label className="pf-setu-label">Gov Fee (₹)</label>
                  <input type="number" step="1" {...register("govFee", { valueAsNumber: true })} className="pf-setu-input" />
                </div>
                <div>
                  <label className="pf-setu-label">Shop Charge (₹)</label>
                  <input type="number" step="1" {...register("serviceCharge", { valueAsNumber: true })} className="pf-setu-input" />
                </div>
                <div>
                  <label className="pf-setu-label">Est. Days</label>
                  <input type="number" {...register("estimatedDays", { valueAsNumber: true })} className="pf-setu-input" />
                </div>
              </div>

              <div>
                <label className="pf-setu-label">Required Documents (comma-separated) *</label>
                <input
                  type="text"
                  {...register("requiredDocumentsText")}
                  className="pf-setu-input"
                />
                {errors.requiredDocumentsText && <p style={{ color: "#dc2626", fontSize: 11.5, margin: "4px 0 0 0" }}>{errors.requiredDocumentsText.message}</p>}
              </div>

              <div>
                <label className="pf-setu-label">Optional Documents (comma-separated)</label>
                <input
                  type="text"
                  {...register("optionalDocumentsText")}
                  className="pf-setu-input"
                />
              </div>

              <div>
                <label className="pf-setu-label">Description</label>
                <textarea rows={2} {...register("description")} className="pf-setu-input" style={{ minHeight: 68, resize: "vertical" }} />
              </div>
            </div>

            <div className="pf-setu-modal-footer">
              <button type="button" onClick={() => setShowModal(false)} className="pf-btn pf-btn-secondary">
                Cancel
              </button>
              <button type="submit" disabled={isSubmitting} className="pf-btn pf-btn-primary">
                {isSubmitting ? "Saving..." : editing ? "Update Service" : "Save Service"}
              </button>
            </div>
          </form>
        </SetuModal>
      )}
    </div>
  );
}
