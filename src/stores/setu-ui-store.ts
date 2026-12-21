"use client";

import { create } from "zustand";

export type WorkspaceMode = "ALL" | "PRINT" | "SETU";

export interface BillingDraftItem {
  id: string;
  label: string;
  category: "GOV_FEE" | "SERVICE_CHARGE" | "PRINTING" | "SCANNING" | "OTHER";
  amount: number;
}

interface SetuUiState {
  sidebarCollapsed: boolean;
  workspaceMode: WorkspaceMode;
  selectedCustomerId: string | null;
  activeModal: string | null;
  billingDraftItems: BillingDraftItem[];
  setSidebarCollapsed: (collapsed: boolean) => void;
  toggleSidebar: () => void;
  setWorkspaceMode: (mode: WorkspaceMode) => void;
  setSelectedCustomerId: (customerId: string | null) => void;
  openModal: (modalId: string) => void;
  closeModal: () => void;
  addBillingDraftItem: (item: BillingDraftItem) => void;
  removeBillingDraftItem: (id: string) => void;
  clearBillingDraft: () => void;
}

/**
 * Ephemeral UI & multi-step workflow state only.
 * Never store Firestore entity lists, Aadhaar numbers, tokens, or private files here.
 */
export const useSetuUiStore = create<SetuUiState>((set) => ({
  sidebarCollapsed: false,
  workspaceMode: "ALL",
  selectedCustomerId: null,
  activeModal: null,
  billingDraftItems: [],
  setSidebarCollapsed: (collapsed) => set({ sidebarCollapsed: collapsed }),
  toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
  setWorkspaceMode: (workspaceMode) => set({ workspaceMode }),
  setSelectedCustomerId: (selectedCustomerId) => set({ selectedCustomerId }),
  openModal: (activeModal) => set({ activeModal }),
  closeModal: () => set({ activeModal: null }),
  addBillingDraftItem: (item) =>
    set((s) => ({ billingDraftItems: [...s.billingDraftItems, item] })),
  removeBillingDraftItem: (id) =>
    set((s) => ({
      billingDraftItems: s.billingDraftItems.filter((i) => i.id !== id),
    })),
  clearBillingDraft: () => set({ billingDraftItems: [] }),
}));
