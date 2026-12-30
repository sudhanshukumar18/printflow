"use client";

import React, { useState, useEffect, useMemo } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  Users,
  UserPlus,
  Search,
  Phone,
  MapPin,
  ShieldCheck,
  Trash2,
  X,
  FileCheck2,
  Printer,
  IndianRupee,
  FolderLock,
  Edit3,
} from "lucide-react";
import { z } from "zod";
import {
  indianPhoneSchema,
} from "@/lib/validation/setu";

const customerFormSchema = z.object({
  shopId: z.string().trim().min(2).max(120),
  name: z.string().trim().min(2, "Customer name is required").max(120),
  phone: indianPhoneSchema,
  address: z.string().trim().max(300).optional(),
  notes: z.string().trim().max(1000).optional(),
  aadhaarLast4: z
    .string()
    .trim()
    .regex(/^\d{4}$/, "Store only last 4 digits of Aadhaar (never full 12 digits)")
    .optional()
    .or(z.literal("")),
  consentAccepted: z.boolean(),
});

type CustomerFormValues = z.infer<typeof customerFormSchema>;
import {
  useCreateCustomerMutation,
  useDeleteCustomerMutation,
  useSetuApplicationsQuery,
  useSetuBillingQuery,
  useSetuCustomersQuery,
  useSetuVaultQuery,
  useUpdateCustomerMutation,
} from "@/hooks/setu/use-setu-data";
import { useOrderStore } from "@/contexts/order-store-context";
import { useSetuUiStore } from "@/stores/setu-ui-store";
import {
  clearNonSensitiveDraft,
  loadNonSensitiveDraft,
  saveNonSensitiveDraft,
} from "@/lib/offline-drafts";
import { APPLICATION_STATUS_META, formatAadhaarLast4 } from "@/lib/setu-logic";
import { formatCurrency } from "@/lib/utils";
import type { SetuCustomer } from "@/lib/types/setu";
import { SetuEmptyState, SetuErrorBanner, SetuModal } from "./setu-ui-primitives";

interface SetuCustomersPanelProps {
  shopId: string;
  onStartApplication?: (customerId: string) => void;
  onOpenVaultForCustomer?: (customerId: string) => void;
}

export function SetuCustomersPanel({
  shopId,
  onStartApplication,
  onOpenVaultForCustomer,
}: SetuCustomersPanelProps) {
  const [search, setSearch] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<SetuCustomer | null>(null);
  const [actionError, setActionError] = useState("");

  const { selectedCustomerId, setSelectedCustomerId } = useSetuUiStore();
  const { orders } = useOrderStore();

  const { data: customers = [], isLoading, error } = useSetuCustomersQuery(shopId, search);
  const createMutation = useCreateCustomerMutation(shopId);
  const updateMutation = useUpdateCustomerMutation(shopId);
  const deleteMutation = useDeleteCustomerMutation(shopId);

  const selectedCustomer = useMemo(
    () => customers.find((c) => c.id === selectedCustomerId) || null,
    [customers, selectedCustomerId]
  );

  // Customer 360 sub-queries when a customer is selected
  const { data: customerApps = [] } = useSetuApplicationsQuery(shopId, {
    customerId: selectedCustomer?.id || undefined,
  });
  const { data: customerBilling } = useSetuBillingQuery(
    shopId,
    selectedCustomer?.id || undefined
  );
  const { data: customerDocs = [] } = useSetuVaultQuery(shopId, {
    customerId: selectedCustomer?.id || undefined,
  });

  const matchingPrintOrders = useMemo(() => {
    if (!selectedCustomer) return [];
    const norm = selectedCustomer.phoneNormalized;
    return orders.filter((o) => {
      const oPhone = (o.customerPhone || "").replace(/\D/g, "").slice(-10);
      return (o.customerId === selectedCustomer.id) || (norm && oPhone === norm);
    });
  }, [orders, selectedCustomer]);

  const draftKey = `setu_customer_${shopId}`;

  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<CustomerFormValues>({
    resolver: zodResolver(customerFormSchema),
    defaultValues: {
      shopId,
      name: "",
      phone: "",
      address: "",
      notes: "",
      aadhaarLast4: "",
      consentAccepted: false,
    },
  });

  // Save draft changes safely via subscription (stripping any forbidden sensitive keys)
  useEffect(() => {
    if (!showForm || editingCustomer) return;
    const subscription = watch((vals) => {
      if (!vals.name && !vals.phone && !vals.address) return;
      saveNonSensitiveDraft(draftKey, {
        name: vals.name,
        phone: vals.phone,
        address: vals.address,
        notes: vals.notes,
        consentAccepted: vals.consentAccepted,
      });
    });
    return () => subscription.unsubscribe();
  }, [watch, showForm, editingCustomer, draftKey]);

  const openCreateModal = () => {
    setActionError("");
    setEditingCustomer(null);
    const saved = loadNonSensitiveDraft<Partial<CustomerFormValues>>(draftKey);
    reset({
      shopId,
      name: saved?.name || "",
      phone: saved?.phone || "",
      address: saved?.address || "",
      notes: saved?.notes || "",
      aadhaarLast4: "",
      consentAccepted: Boolean(saved?.consentAccepted),
    });
    setShowForm(true);
  };

  const openEditModal = (cust: SetuCustomer) => {
    setActionError("");
    setEditingCustomer(cust);
    reset({
      shopId,
      name: cust.name,
      phone: cust.phone,
      address: cust.address || "",
      notes: cust.notes || "",
      aadhaarLast4: cust.aadhaarLast4 || "",
      consentAccepted: cust.consentAccepted,
    });
    setShowForm(true);
  };

  const onSubmit = async (values: CustomerFormValues) => {
    setActionError("");
    try {
      if (editingCustomer) {
        await updateMutation.mutateAsync({
          shopId,
          customerId: editingCustomer.id,
          name: values.name,
          phone: values.phone,
          address: values.address,
          notes: values.notes,
          aadhaarLast4: values.aadhaarLast4,
          consentAccepted: values.consentAccepted,
        });
      } else {
        const created = await createMutation.mutateAsync({ ...values, shopId });
        clearNonSensitiveDraft(draftKey);
        setSelectedCustomerId(created.id);
      }
      setShowForm(false);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to save customer");
    }
  };

  const handleDeleteCustomer = async (cust: SetuCustomer) => {
    setActionError("");
    if (!window.confirm(`Archive customer "${cust.name}"? Open applications will block deletion.`)) {
      return;
    }
    try {
      await deleteMutation.mutateAsync(cust.id);
      if (selectedCustomerId === cust.id) setSelectedCustomerId(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to delete customer");
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      {/* Header */}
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
            Citizen &amp; Customer Directory
          </h2>
          <p style={{ fontSize: 13, color: "#64748b", margin: "4px 0 0 0" }}>
            Search walk-in customers, link Vault documents, and review application or print history.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="pf-btn pf-btn-primary"
          style={{ display: "inline-flex", alignItems: "center", gap: 8 }}
        >
          <UserPlus size={16} />
          <span>Add Customer</span>
        </button>
      </div>

      {/* Search Bar */}
      <div style={{ position: "relative", maxWidth: 420 }}>
        <Search
          size={16}
          color="#64748b"
          style={{ position: "absolute", left: 13, top: "50%", transform: "translateY(-50%)" }}
        />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by name, mobile, village/address, or last 4 Aadhaar..."
          className="pf-setu-input"
          style={{ paddingLeft: 38 }}
        />
      </div>

      {(actionError || error) && (
        <SetuErrorBanner
          message={actionError || (error instanceof Error ? error.message : "Error loading customers")}
        />
      )}

      {/* Split Layout: Customer List + Selected Customer 360 View */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: selectedCustomer ? "minmax(300px, 1fr) minmax(340px, 1.1fr)" : "1fr",
          gap: 18,
          alignItems: "start",
        }}
      >
        {/* Customer Table Card */}
        <div className="pf-card" style={{ padding: 0, overflow: "hidden" }}>
          {isLoading ? (
            <div style={{ padding: 36, textAlign: "center", color: "#64748b", fontSize: 13 }}>
              Loading customers...
            </div>
          ) : customers.length === 0 ? (
            <SetuEmptyState
              icon={<Users size={24} />}
              title="No customers found"
              description="Add your first Setu customer to track government applications, private Vault docs, and itemized receipts."
              action={
                <button type="button" onClick={openCreateModal} className="pf-btn pf-btn-primary">
                  <UserPlus size={15} /> Add Customer
                </button>
              }
            />
          ) : (
            <div style={{ display: "flex", flexDirection: "column" }}>
              {customers.map((c, idx) => {
                const isSelected = c.id === selectedCustomerId;
                return (
                  <div
                    key={c.id}
                    className="pf-setu-row"
                    onClick={() => setSelectedCustomerId(c.id)}
                    style={{
                      padding: "14px 18px",
                      borderBottom: idx < customers.length - 1 ? "1px solid #f1f5f9" : "none",
                      borderLeft: isSelected ? "3px solid #6366f1" : "3px solid transparent",
                      background: isSelected ? "#f5f3ff" : "#ffffff",
                      cursor: "pointer",
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: 12,
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        <span style={{ fontWeight: 700, fontSize: 14, color: "#0f172a" }}>
                          {c.name}
                        </span>
                        {c.consentAccepted && (
                          <span
                            style={{
                              fontSize: 10.5,
                              fontWeight: 700,
                              padding: "2px 7px",
                              borderRadius: 999,
                              background: "#ecfdf5",
                              color: "#047857",
                              border: "1px solid #a7f3d0",
                            }}
                          >
                            Consent OK
                          </span>
                        )}
                      </div>
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 12,
                          marginTop: 4,
                          fontSize: 12.5,
                          color: "#64748b",
                          flexWrap: "wrap",
                        }}
                      >
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                          <Phone size={12} /> {c.phone}
                        </span>
                        {c.aadhaarLast4 && (
                          <span>Aadhaar: {formatAadhaarLast4(c.aadhaarLast4)}</span>
                        )}
                        {c.address && (
                          <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                            <MapPin size={12} /> {c.address}
                          </span>
                        )}
                      </div>
                    </div>

                    <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openEditModal(c);
                        }}
                        title="Edit customer"
                        style={{
                          padding: "6px 8px",
                          borderRadius: 8,
                          border: "1px solid #e2e8f0",
                          background: "#ffffff",
                          color: "#475569",
                          cursor: "pointer",
                        }}
                      >
                        <Edit3 size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleDeleteCustomer(c);
                        }}
                        title="Delete customer"
                        style={{
                          padding: "6px 8px",
                          borderRadius: 8,
                          border: "1px solid #fee2e2",
                          background: "#ffffff",
                          color: "#dc2626",
                          cursor: "pointer",
                        }}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Selected Customer 360 Panel */}
        {selectedCustomer && (
          <div className="pf-card" style={{ padding: 20, display: "flex", flexDirection: "column", gap: 16 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
              <div>
                <h3 style={{ margin: 0, fontSize: 17, fontWeight: 800, color: "#0f172a" }}>
                  {selectedCustomer.name}
                </h3>
                <div style={{ fontSize: 13, color: "#475569", marginTop: 4 }}>
                  {selectedCustomer.phone} • Aadhaar {formatAadhaarLast4(selectedCustomer.aadhaarLast4)}
                </div>
                {selectedCustomer.address && (
                  <div style={{ fontSize: 12.5, color: "#64748b", marginTop: 2 }}>
                    {selectedCustomer.address}
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => setSelectedCustomerId(null)}
                style={{
                  border: "none",
                  background: "#f1f5f9",
                  borderRadius: 8,
                  padding: 6,
                  cursor: "pointer",
                  color: "#64748b",
                }}
              >
                <X size={16} />
              </button>
            </div>

            {selectedCustomer.notes && (
              <div
                style={{
                  padding: "10px 12px",
                  borderRadius: 10,
                  background: "#f8fafc",
                  border: "1px solid #e2e8f0",
                  fontSize: 12.5,
                  color: "#334155",
                }}
              >
                <strong>Notes:</strong> {selectedCustomer.notes}
              </div>
            )}

            {/* Quick Action Buttons */}
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {onStartApplication && (
                <button
                  type="button"
                  onClick={() => onStartApplication(selectedCustomer.id)}
                  className="pf-btn pf-btn-primary"
                  style={{ fontSize: 12.5, padding: "8px 12px" }}
                >
                  <FileCheck2 size={14} /> New Application
                </button>
              )}
              {onOpenVaultForCustomer && (
                <button
                  type="button"
                  onClick={() => onOpenVaultForCustomer(selectedCustomer.id)}
                  className="pf-btn pf-btn-secondary"
                  style={{ fontSize: 12.5, padding: "8px 12px" }}
                >
                  <FolderLock size={14} /> View Vault Docs ({customerDocs.length})
                </button>
              )}
            </div>

            {/* Applications History */}
            <div>
              <div style={{ fontSize: 12, fontWeight: 800, color: "#475569", marginBottom: 8, textTransform: "uppercase" }}>
                Applications ({customerApps.length})
              </div>
              {customerApps.length === 0 ? (
                <div style={{ fontSize: 12.5, color: "#94a3b8" }}>No government applications yet.</div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  {customerApps.slice(0, 5).map((app) => {
                    const st = APPLICATION_STATUS_META[app.status];
                    return (
                      <div
                        key={app.id}
                        style={{
                          padding: "8px 10px",
                          borderRadius: 8,
                          border: "1px solid #e2e8f0",
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          fontSize: 12.5,
                        }}
                      >
                        <div>
                          <div style={{ fontWeight: 700, color: "#0f172a" }}>
                            {app.serviceName}
                          </div>
                          <div style={{ fontSize: 11.5, color: "#64748b" }}>
                            {app.applicationNumber} • Due {formatCurrency(app.balanceDue)}
                          </div>
                        </div>
                        <span
                          style={{
                            fontSize: 11,
                            fontWeight: 700,
                            padding: "2px 8px",
                            borderRadius: 999,
                            background: st.bg,
                            color: st.color,
                            border: `1px solid ${st.border}`,
                          }}
                        >
                          {st.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Print Orders + Billing History */}
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <div
                style={{
                  padding: 10,
                  borderRadius: 10,
                  background: "#f8fafc",
                  border: "1px solid #e2e8f0",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 700, color: "#334155" }}>
                  <Printer size={13} /> Print Orders
                </div>
                <div style={{ fontSize: 18, fontWeight: 800, color: "#0f172a", marginTop: 4 }}>
                  {matchingPrintOrders.length}
                </div>
              </div>
              <div
                style={{
                  padding: 10,
                  borderRadius: 10,
                  background: "#f8fafc",
                  border: "1px solid #e2e8f0",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 700, color: "#334155" }}>
                  <IndianRupee size={13} /> Receipts Issued
                </div>
                <div style={{ fontSize: 18, fontWeight: 800, color: "#0f172a", marginTop: 4 }}>
                  {customerBilling?.receipts.length ?? 0}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Add / Edit Customer Modal */}
      {showForm && (
        <SetuModal
          title={editingCustomer ? "Edit Customer Profile" : "Add Setu Customer"}
          subtitle="Saved securely under your shop tenant directory"
          icon={<UserPlus size={18} />}
          maxWidth={490}
          onClose={() => setShowForm(false)}
        >
          <form onSubmit={handleSubmit(onSubmit)}>
            <div className="pf-setu-modal-body">
              <input type="hidden" {...register("shopId")} value={shopId} />

              <div>
                <label className="pf-setu-label">Full Name *</label>
                <input
                  type="text"
                  placeholder="e.g. Suresh Kulkarni"
                  {...register("name")}
                  className="pf-setu-input"
                />
                {errors.name && (
                  <p style={{ color: "#dc2626", fontSize: 11.5, margin: "4px 0 0 0" }}>{errors.name.message}</p>
                )}
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <div>
                  <label className="pf-setu-label">Mobile Number *</label>
                  <input
                    type="tel"
                    placeholder="9876543210"
                    {...register("phone")}
                    className="pf-setu-input"
                  />
                  {errors.phone && (
                    <p style={{ color: "#dc2626", fontSize: 11.5, margin: "4px 0 0 0" }}>{errors.phone.message}</p>
                  )}
                </div>

                <div>
                  <label className="pf-setu-label">Aadhaar Last 4 Digits Only</label>
                  <input
                    type="text"
                    maxLength={4}
                    placeholder="e.g. 4821"
                    {...register("aadhaarLast4")}
                    className="pf-setu-input"
                  />
                  {errors.aadhaarLast4 && (
                    <p style={{ color: "#dc2626", fontSize: 11.5, margin: "4px 0 0 0" }}>{errors.aadhaarLast4.message}</p>
                  )}
                </div>
              </div>

              <div>
                <label className="pf-setu-label">Village / City Address</label>
                <input
                  type="text"
                  placeholder="Ward, Taluka, District"
                  {...register("address")}
                  className="pf-setu-input"
                />
              </div>

              <div>
                <label className="pf-setu-label">Operator Notes</label>
                <textarea
                  rows={2}
                  placeholder="Family / follow-up notes..."
                  {...register("notes")}
                  className="pf-setu-input"
                  style={{ minHeight: 72, resize: "vertical" }}
                />
              </div>

              <label
                style={{
                  display: "flex",
                  alignItems: "flex-start",
                  gap: 9,
                  padding: "11px 13px",
                  borderRadius: 12,
                  background: "#f8fafc",
                  border: "1px solid #e2e8f0",
                  fontSize: 12.5,
                  color: "#334155",
                  cursor: "pointer",
                  lineHeight: 1.45,
                }}
              >
                <input type="checkbox" {...register("consentAccepted")} style={{ marginTop: 3 }} />
                <span>
                  <ShieldCheck size={14} style={{ display: "inline", marginRight: 5, verticalAlign: "text-bottom", color: "#059669" }} />
                  Customer consented to storing contact &amp; KYC documents privately for Setu service processing.
                </span>
              </label>
            </div>

            <div className="pf-setu-modal-footer">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="pf-btn pf-btn-secondary"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="pf-btn pf-btn-primary"
              >
                {isSubmitting ? "Saving..." : editingCustomer ? "Update Customer" : "Save Customer"}
              </button>
            </div>
          </form>
        </SetuModal>
      )}
    </div>
  );
}
