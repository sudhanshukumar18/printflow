"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  SetuAnalyticsReport,
  SetuApplication,
  SetuApplicationStatus,
  SetuApplicationStatusHistoryItem,
  SetuCustomer,
  SetuExpense,
  SetuGovService,
  SetuNotificationLog,
  SetuReceipt,
  SetuReportRange,
  SetuToken,
  SetuTransaction,
  SetuVaultDocument,
  VaultDocumentCategory,
} from "@/lib/types/setu";
import type {
  ApplicationCreateInput,
  ApplicationPatchInput,
  ApplicationStatusUpdateInput,
  BillingPaymentInput,
  CustomerCreateInput,
  CustomerUpdateInput,
  ExpenseCreateInput,
  GovServiceInput,
  GovServiceUpdateInput,
  NotificationLogCreateInput,
  ReceiptCreateInput,
  TokenActionInput,
  TokenIssueInput,
} from "@/lib/validation/setu";

async function parseApiJson<T>(res: Response, fallbackMsg: string): Promise<T> {
  const json = (await res.json().catch(() => ({}))) as T & {
    success?: boolean;
    error?: string;
  };
  if (!res.ok || json.success === false) {
    throw new Error(json.error || fallbackMsg);
  }
  return json;
}

export const setuKeys = {
  customers: (shopId: string) => ["setu", shopId, "customers"] as const,
  services: (shopId: string) => ["setu", shopId, "services"] as const,
  applications: (shopId: string) => ["setu", shopId, "applications"] as const,
  applicationDetail: (shopId: string, id: string) =>
    ["setu", shopId, "application", id] as const,
  vault: (shopId: string) => ["setu", shopId, "vault"] as const,
  billing: (shopId: string) => ["setu", shopId, "billing"] as const,
  expenses: (shopId: string) => ["setu", shopId, "expenses"] as const,
  tokens: (shopId: string) => ["setu", shopId, "tokens"] as const,
  notifications: (shopId: string) => ["setu", shopId, "notifications"] as const,
  reports: (shopId: string, range: SetuReportRange) => ["setu", shopId, "reports", range] as const,
};

// ── Customers ──

export function useSetuCustomersQuery(shopId: string, search?: string) {
  return useQuery({
    queryKey: [...setuKeys.customers(shopId), search || ""],
    enabled: Boolean(shopId),
    queryFn: async () => {
      const qs = new URLSearchParams({ shopId });
      if (search?.trim()) qs.set("search", search.trim());
      const res = await fetch(`/api/setu/customers?${qs.toString()}`, {
        cache: "no-store",
      });
      const data = await parseApiJson<{ customers: SetuCustomer[] }>(
        res,
        "Failed to load customers"
      );
      return data.customers || [];
    },
  });
}

export function useCreateCustomerMutation(shopId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: CustomerCreateInput) => {
      const res = await fetch("/api/setu/customers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      const data = await parseApiJson<{ customer: SetuCustomer }>(
        res,
        "Failed to create customer"
      );
      return data.customer;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: setuKeys.customers(shopId) });
    },
  });
}

export function useUpdateCustomerMutation(shopId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: CustomerUpdateInput) => {
      const res = await fetch("/api/setu/customers", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      const data = await parseApiJson<{ customer: SetuCustomer }>(
        res,
        "Failed to update customer"
      );
      return data.customer;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: setuKeys.customers(shopId) });
    },
  });
}

export function useDeleteCustomerMutation(shopId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (customerId: string) => {
      const qs = new URLSearchParams({ shopId, customerId });
      const res = await fetch(`/api/setu/customers?${qs.toString()}`, {
        method: "DELETE",
      });
      return parseApiJson<{ deletedId: string }>(res, "Failed to delete customer");
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: setuKeys.customers(shopId) });
    },
  });
}

// ── Government Services ──

export function useSetuGovServicesQuery(shopId: string) {
  return useQuery({
    queryKey: setuKeys.services(shopId),
    enabled: Boolean(shopId),
    queryFn: async () => {
      const qs = new URLSearchParams({ shopId });
      const res = await fetch(`/api/setu/services?${qs.toString()}`, {
        cache: "no-store",
      });
      const data = await parseApiJson<{ services: SetuGovService[] }>(
        res,
        "Failed to load government services"
      );
      return data.services || [];
    },
  });
}

export function useSeedGovServicesMutation(shopId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/setu/services", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "SEED_DEFAULTS", shopId }),
      });
      return parseApiJson<{ createdCount: number; services: SetuGovService[] }>(
        res,
        "Failed to seed standard Setu catalog"
      );
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: setuKeys.services(shopId) });
    },
  });
}

export function useCreateGovServiceMutation(shopId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: GovServiceInput) => {
      const res = await fetch("/api/setu/services", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      const data = await parseApiJson<{ service: SetuGovService }>(
        res,
        "Failed to create government service"
      );
      return data.service;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: setuKeys.services(shopId) });
    },
  });
}

export function useUpdateGovServiceMutation(shopId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: GovServiceUpdateInput) => {
      const res = await fetch("/api/setu/services", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      const data = await parseApiJson<{ service: SetuGovService }>(
        res,
        "Failed to update government service"
      );
      return data.service;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: setuKeys.services(shopId) });
    },
  });
}

// ── Applications ──

export function useSetuApplicationsQuery(
  shopId: string,
  filters?: { status?: SetuApplicationStatus | "ALL"; customerId?: string }
) {
  return useQuery({
    queryKey: [
      ...setuKeys.applications(shopId),
      filters?.status || "ALL",
      filters?.customerId || "",
    ],
    enabled: Boolean(shopId),
    queryFn: async () => {
      const qs = new URLSearchParams({ shopId });
      if (filters?.status && filters.status !== "ALL") qs.set("status", filters.status);
      if (filters?.customerId) qs.set("customerId", filters.customerId);
      const res = await fetch(`/api/setu/applications?${qs.toString()}`, {
        cache: "no-store",
      });
      const data = await parseApiJson<{ applications: SetuApplication[] }>(
        res,
        "Failed to load applications"
      );
      return data.applications || [];
    },
  });
}

export function useSetuApplicationDetailQuery(
  shopId: string,
  applicationId: string | null
) {
  return useQuery({
    queryKey: setuKeys.applicationDetail(shopId, applicationId || ""),
    enabled: Boolean(shopId && applicationId),
    queryFn: async () => {
      const qs = new URLSearchParams({ shopId, applicationId: applicationId || "" });
      const res = await fetch(`/api/setu/applications?${qs.toString()}`, {
        cache: "no-store",
      });
      return parseApiJson<{
        application: SetuApplication;
        history: SetuApplicationStatusHistoryItem[];
      }>(res, "Failed to load application details");
    },
  });
}

export function useCreateApplicationMutation(shopId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: ApplicationCreateInput) => {
      const res = await fetch("/api/setu/applications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      return parseApiJson<{
        application: SetuApplication;
        historyItem: SetuApplicationStatusHistoryItem;
      }>(res, "Failed to create application");
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: setuKeys.applications(shopId) });
    },
  });
}

export function usePatchApplicationMutation(shopId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: ApplicationPatchInput) => {
      const res = await fetch("/api/setu/applications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      return parseApiJson<{ application: SetuApplication }>(
        res,
        "Failed to update application"
      );
    },
    onSuccess: (res) => {
      void qc.invalidateQueries({ queryKey: setuKeys.applications(shopId) });
      void qc.invalidateQueries({
        queryKey: setuKeys.applicationDetail(shopId, res.application.id),
      });
    },
  });
}

export function useTransitionApplicationStatusMutation(shopId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: ApplicationStatusUpdateInput) => {
      const res = await fetch("/api/setu/applications/status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      return parseApiJson<{
        application: SetuApplication;
        historyItem: SetuApplicationStatusHistoryItem;
      }>(res, "Failed to update application status");
    },
    onSuccess: (res) => {
      void qc.invalidateQueries({ queryKey: setuKeys.applications(shopId) });
      void qc.invalidateQueries({
        queryKey: setuKeys.applicationDetail(shopId, res.application.id),
      });
    },
  });
}

// ── Document Vault ──

export function useSetuVaultQuery(
  shopId: string,
  filters?: { customerId?: string; category?: VaultDocumentCategory | "ALL" }
) {
  return useQuery({
    queryKey: [
      ...setuKeys.vault(shopId),
      filters?.customerId || "",
      filters?.category || "ALL",
    ],
    enabled: Boolean(shopId),
    queryFn: async () => {
      const qs = new URLSearchParams({ shopId });
      if (filters?.customerId) qs.set("customerId", filters.customerId);
      if (filters?.category && filters.category !== "ALL") qs.set("category", filters.category);
      const res = await fetch(`/api/setu/vault?${qs.toString()}`, {
        cache: "no-store",
      });
      const data = await parseApiJson<{ documents: SetuVaultDocument[] }>(
        res,
        "Failed to load document vault"
      );
      return data.documents || [];
    },
  });
}

export function useUploadVaultDocumentMutation(shopId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (formData: FormData) => {
      const res = await fetch("/api/setu/vault", {
        method: "POST",
        body: formData,
      });
      const data = await parseApiJson<{ document: SetuVaultDocument }>(
        res,
        "Failed to upload document to vault"
      );
      return data.document;
    },
    onSuccess: (doc) => {
      void qc.invalidateQueries({ queryKey: setuKeys.vault(shopId) });
      for (const appId of doc.applicationIds || []) {
        void qc.invalidateQueries({
          queryKey: setuKeys.applicationDetail(shopId, appId),
        });
      }
      void qc.invalidateQueries({ queryKey: setuKeys.applications(shopId) });
    },
  });
}

export function useDeleteVaultDocumentMutation(shopId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (docId: string) => {
      const qs = new URLSearchParams({ shopId, docId });
      const res = await fetch(`/api/setu/vault?${qs.toString()}`, {
        method: "DELETE",
      });
      return parseApiJson<{ deletedId: string }>(res, "Failed to delete document");
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: setuKeys.vault(shopId) });
    },
  });
}

// ── Billing & Expenses ──

export function useSetuBillingQuery(shopId: string, customerId?: string) {
  return useQuery({
    queryKey: [...setuKeys.billing(shopId), customerId || ""],
    enabled: Boolean(shopId),
    queryFn: async () => {
      const qs = new URLSearchParams({ shopId });
      if (customerId) qs.set("customerId", customerId);
      const res = await fetch(`/api/setu/billing?${qs.toString()}`, {
        cache: "no-store",
      });
      return parseApiJson<{
        receipts: SetuReceipt[];
        transactions: SetuTransaction[];
      }>(res, "Failed to load billing records");
    },
  });
}

export function useCreateReceiptMutation(shopId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: ReceiptCreateInput) => {
      const res = await fetch("/api/setu/billing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      return parseApiJson<{
        receipt: SetuReceipt;
        initialTransaction: SetuTransaction | null;
      }>(res, "Failed to create receipt");
    },
    onSuccess: (res) => {
      void qc.invalidateQueries({ queryKey: setuKeys.billing(shopId) });
      void qc.invalidateQueries({ queryKey: setuKeys.applications(shopId) });
      if (res.receipt.applicationId) {
        void qc.invalidateQueries({
          queryKey: setuKeys.applicationDetail(shopId, res.receipt.applicationId),
        });
      }
    },
  });
}

export function useRecordTransactionMutation(shopId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: BillingPaymentInput) => {
      const res = await fetch("/api/setu/billing/transactions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      return parseApiJson<{
        receipt: SetuReceipt;
        transaction: SetuTransaction;
        duplicate: boolean;
      }>(res, "Failed to record transaction");
    },
    onSuccess: (res) => {
      void qc.invalidateQueries({ queryKey: setuKeys.billing(shopId) });
      void qc.invalidateQueries({ queryKey: setuKeys.applications(shopId) });
      if (res.receipt.applicationId) {
        void qc.invalidateQueries({
          queryKey: setuKeys.applicationDetail(shopId, res.receipt.applicationId),
        });
      }
    },
  });
}

export function useSetuExpensesQuery(shopId: string) {
  return useQuery({
    queryKey: setuKeys.expenses(shopId),
    enabled: Boolean(shopId),
    queryFn: async () => {
      const qs = new URLSearchParams({ shopId });
      const res = await fetch(`/api/setu/expenses?${qs.toString()}`, {
        cache: "no-store",
      });
      const data = await parseApiJson<{ expenses: SetuExpense[] }>(
        res,
        "Failed to load expenses"
      );
      return data.expenses || [];
    },
  });
}

export function useCreateExpenseMutation(shopId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: ExpenseCreateInput) => {
      const res = await fetch("/api/setu/expenses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      const data = await parseApiJson<{ expense: SetuExpense }>(
        res,
        "Failed to record expense"
      );
      return data.expense;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: setuKeys.expenses(shopId) });
    },
  });
}

export function useDeleteExpenseMutation(shopId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (expenseId: string) => {
      const qs = new URLSearchParams({ shopId, expenseId });
      const res = await fetch(`/api/setu/expenses?${qs.toString()}`, {
        method: "DELETE",
      });
      return parseApiJson<{ deletedId: string }>(res, "Failed to delete expense");
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: setuKeys.expenses(shopId) });
    },
  });
}

// ── Tokens & Queue ──

export function useSetuTokensQuery(shopId: string) {
  return useQuery({
    queryKey: setuKeys.tokens(shopId),
    enabled: Boolean(shopId),
    refetchInterval: 10000,
    queryFn: async () => {
      const qs = new URLSearchParams({ shopId });
      const res = await fetch(`/api/setu/tokens?${qs.toString()}`, {
        cache: "no-store",
      });
      const data = await parseApiJson<{ dateKey: string; tokens: SetuToken[] }>(
        res,
        "Failed to load token queue"
      );
      return data;
    },
  });
}

export function useIssueTokenMutation(shopId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: TokenIssueInput) => {
      const res = await fetch("/api/setu/tokens", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      const data = await parseApiJson<{ token: SetuToken }>(res, "Failed to issue token");
      return data.token;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: setuKeys.tokens(shopId) });
    },
  });
}

export function useTokenActionMutation(shopId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: TokenActionInput) => {
      const res = await fetch("/api/setu/tokens", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      return parseApiJson<{
        token?: SetuToken;
        calledToken?: SetuToken | null;
      }>(res, "Failed to update token");
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: setuKeys.tokens(shopId) });
    },
  });
}

// ── Notifications Log ──

export function useSetuNotificationLogsQuery(shopId: string, applicationId?: string) {
  return useQuery({
    queryKey: [...setuKeys.notifications(shopId), applicationId || ""],
    enabled: Boolean(shopId),
    queryFn: async () => {
      const qs = new URLSearchParams({ shopId });
      if (applicationId) qs.set("applicationId", applicationId);
      const res = await fetch(`/api/setu/notifications?${qs.toString()}`, {
        cache: "no-store",
      });
      const data = await parseApiJson<{ logs: SetuNotificationLog[] }>(
        res,
        "Failed to load notification history"
      );
      return data.logs || [];
    },
  });
}

export function useLogNotificationMutation(shopId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: NotificationLogCreateInput) => {
      const res = await fetch("/api/setu/notifications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      const data = await parseApiJson<{ log: SetuNotificationLog }>(
        res,
        "Failed to save notification log"
      );
      return data.log;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: setuKeys.notifications(shopId) });
    },
  });
}

// ── Reports & Analytics ──

export function useSetuReportQuery(shopId: string, range: SetuReportRange) {
  return useQuery({
    queryKey: setuKeys.reports(shopId, range),
    enabled: Boolean(shopId),
    queryFn: async () => {
      const qs = new URLSearchParams({ shopId, range });
      const res = await fetch(`/api/setu/reports?${qs.toString()}`, {
        cache: "no-store",
      });
      return parseApiJson<{
        report: SetuAnalyticsReport;
        exportRows: {
          applications: SetuApplication[];
          receipts: SetuReceipt[];
          expenses: SetuExpense[];
        };
      }>(res, "Failed to load Setu reports");
    },
  });
}
