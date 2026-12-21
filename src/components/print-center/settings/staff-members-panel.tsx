"use client";

import React from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Users, UserPlus, ShieldCheck, AlertCircle, RefreshCw } from "lucide-react";
import {
  shopMemberInviteSchema,
  type ShopMemberInviteInput,
} from "@/lib/validation/setu";
import {
  useInviteShopMemberMutation,
  useShopMembersQuery,
  useUpdateShopMemberMutation,
} from "@/hooks/use-shop-members";

interface StaffMembersPanelProps {
  shopId: string;
  showToast?: (msg: string) => void;
}

const ROLE_DESCRIPTIONS: Record<"OWNER" | "OPERATOR" | "ACCOUNTANT", string> = {
  OWNER: "Full shop control, staff management, financials & settings",
  OPERATOR: "Customer intake, applications, document uploads, tokens & printing",
  ACCOUNTANT: "Billing, receipts, expenses, refunds & financial reports",
};

export function StaffMembersPanel({ shopId, showToast }: StaffMembersPanelProps) {
  const { data: members = [], isLoading, error, refetch } = useShopMembersQuery(shopId);
  const inviteMutation = useInviteShopMemberMutation(shopId);
  const updateMutation = useUpdateShopMemberMutation(shopId);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<ShopMemberInviteInput>({
    resolver: zodResolver(shopMemberInviteSchema),
    defaultValues: {
      shopId,
      name: "",
      email: "",
      role: "OPERATOR",
    },
  });

  const onSubmit = async (values: ShopMemberInviteInput) => {
    try {
      await inviteMutation.mutateAsync({ ...values, shopId });
      reset({ shopId, name: "", email: "", role: "OPERATOR" });
      showToast?.(`Invited ${values.email} as ${values.role}`);
    } catch {
      // Handled by inviteMutation.error UI banner
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
      <div>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6 }}>
          <Users size={20} color="#0f172a" />
          <h2 style={{ fontSize: 18, fontWeight: 800, color: "#0f172a", margin: 0 }}>
            Staff &amp; Role Permissions
          </h2>
        </div>
        <p style={{ fontSize: 13, color: "#64748b", margin: 0 }}>
          Invite operators and accountants by their Clerk sign-in email. Permissions are enforced on every API route.
        </p>
      </div>

      {/* Invite Form (React Hook Form + Zod) */}
      <form
        onSubmit={handleSubmit(onSubmit)}
        style={{
          padding: 20,
          borderRadius: 16,
          background: "#f8fafc",
          border: "1px solid #e2e8f0",
          display: "flex",
          flexDirection: "column",
          gap: 14,
        }}
      >
        <input type="hidden" {...register("shopId")} value={shopId} />

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 12 }}>
          <div>
            <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#334155", marginBottom: 6 }}>
              Staff Name
            </label>
            <input
              type="text"
              placeholder="e.g. Ramesh Patil"
              {...register("name")}
              style={{
                width: "100%",
                padding: "10px 12px",
                borderRadius: 10,
                border: "1px solid #cbd5e1",
                background: "#ffffff",
                fontSize: 13.5,
              }}
            />
            {errors.name && (
              <p style={{ color: "#dc2626", fontSize: 11.5, margin: "4px 0 0" }}>{errors.name.message}</p>
            )}
          </div>

          <div>
            <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#334155", marginBottom: 6 }}>
              Clerk Email Address
            </label>
            <input
              type="email"
              placeholder="operator@shop.com"
              {...register("email")}
              style={{
                width: "100%",
                padding: "10px 12px",
                borderRadius: 10,
                border: "1px solid #cbd5e1",
                background: "#ffffff",
                fontSize: 13.5,
              }}
            />
            {errors.email && (
              <p style={{ color: "#dc2626", fontSize: 11.5, margin: "4px 0 0" }}>{errors.email.message}</p>
            )}
          </div>

          <div>
            <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#334155", marginBottom: 6 }}>
              Role
            </label>
            <select
              {...register("role")}
              style={{
                width: "100%",
                padding: "10px 12px",
                borderRadius: 10,
                border: "1px solid #cbd5e1",
                background: "#ffffff",
                fontSize: 13.5,
              }}
            >
              <option value="OPERATOR">Operator</option>
              <option value="ACCOUNTANT">Accountant</option>
              <option value="OWNER">Co-Owner</option>
            </select>
          </div>
        </div>

        {inviteMutation.error && (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              padding: "8px 12px",
              borderRadius: 10,
              background: "#fef2f2",
              border: "1px solid #fecaca",
              color: "#b91c1c",
              fontSize: 12.5,
              fontWeight: 600,
            }}
          >
            <AlertCircle size={15} />
            <span>{inviteMutation.error.message}</span>
          </div>
        )}

        <div style={{ display: "flex", justifyContent: "flex-end" }}>
          <button
            type="submit"
            disabled={isSubmitting || inviteMutation.isPending}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 7,
              padding: "9px 18px",
              borderRadius: 10,
              border: "none",
              background: "var(--pf-accent, #4f46e5)",
              color: "#ffffff",
              fontSize: 13,
              fontWeight: 700,
              cursor: isSubmitting ? "not-allowed" : "pointer",
            }}
          >
            <UserPlus size={15} />
            <span>{inviteMutation.isPending ? "Inviting..." : "Invite Staff Member"}</span>
          </button>
        </div>
      </form>

      {/* Member Directory */}
      <div style={{ borderRadius: 14, border: "1px solid #e2e8f0", overflow: "hidden" }}>
        <div
          style={{
            padding: "12px 16px",
            background: "#f8fafc",
            borderBottom: "1px solid #e2e8f0",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <span style={{ fontSize: 12.5, fontWeight: 700, color: "#475569" }}>
            Registered Shop Team ({members.length})
          </span>
          <button
            type="button"
            onClick={() => void refetch()}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 5,
              background: "transparent",
              border: "none",
              color: "#475569",
              fontSize: 12,
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            <RefreshCw size={13} />
            <span>Refresh</span>
          </button>
        </div>

        {isLoading ? (
          <div style={{ padding: 20, fontSize: 13, color: "#64748b" }}>Loading team members...</div>
        ) : error ? (
          <div style={{ padding: 20, fontSize: 13, color: "#64748b" }}>
            {error instanceof Error
              ? error.message
              : "Team directory is available when signed in with Clerk & Firebase Admin configured."}
          </div>
        ) : members.length === 0 ? (
          <div style={{ padding: 20, fontSize: 13, color: "#64748b" }}>
            No invited staff members yet. You currently operate as the shop owner.
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column" }}>
            {members.map((m) => (
              <div
                key={m.id}
                style={{
                  padding: "12px 16px",
                  borderBottom: "1px solid #f1f5f9",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 12,
                  flexWrap: "wrap",
                }}
              >
                <div>
                  <div style={{ fontSize: 14, fontWeight: 700, color: "#0f172a" }}>{m.name}</div>
                  <div style={{ fontSize: 12, color: "#64748b" }}>{m.email}</div>
                  <div style={{ fontSize: 11, color: "#94a3b8", marginTop: 2 }}>
                    {ROLE_DESCRIPTIONS[m.role]}
                  </div>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <select
                    value={m.role}
                    onChange={(e) => {
                      const nextRole = e.target.value as "OWNER" | "OPERATOR" | "ACCOUNTANT";
                      void updateMutation
                        .mutateAsync({ shopId, memberId: m.id, role: nextRole })
                        .then(() => showToast?.(`Updated role for ${m.name} to ${nextRole}`))
                        .catch(() => {});
                    }}
                    style={{
                      padding: "6px 10px",
                      borderRadius: 8,
                      border: "1px solid #cbd5e1",
                      fontSize: 12,
                      fontWeight: 600,
                      background: "#ffffff",
                    }}
                  >
                    <option value="OWNER">Owner</option>
                    <option value="OPERATOR">Operator</option>
                    <option value="ACCOUNTANT">Accountant</option>
                  </select>

                  <button
                    type="button"
                    onClick={() => {
                      const nextStatus = m.status === "DISABLED" ? "ACTIVE" : "DISABLED";
                      void updateMutation
                        .mutateAsync({ shopId, memberId: m.id, status: nextStatus })
                        .then(() => showToast?.(`${m.name} marked ${nextStatus}`))
                        .catch(() => {});
                    }}
                    style={{
                      padding: "6px 10px",
                      borderRadius: 8,
                      border: "1px solid #e2e8f0",
                      background: m.status === "DISABLED" ? "#fef2f2" : "#f0fdf4",
                      color: m.status === "DISABLED" ? "#b91c1c" : "#15803d",
                      fontSize: 11.5,
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    {m.status}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div
        style={{
          padding: 14,
          borderRadius: 12,
          background: "#eff6ff",
          border: "1px solid #bfdbfe",
          fontSize: 12,
          color: "#1e40af",
          display: "flex",
          alignItems: "center",
          gap: 10,
        }}
      >
        <ShieldCheck size={18} style={{ flexShrink: 0 }} />
        <span>
          Invited staff sign in with their Clerk account and automatically inherit only their shop&apos;s permissions.
        </span>
      </div>
    </div>
  );
}
