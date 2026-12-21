"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ShopMemberInviteInput, ShopMemberUpdateInput } from "@/lib/validation/setu";

export interface ShopMemberDto {
  id: string;
  shopId: string;
  userId: string | null;
  email: string;
  name: string;
  role: "OWNER" | "OPERATOR" | "ACCOUNTANT";
  status: "INVITED" | "ACTIVE" | "DISABLED";
  invitedBy: string;
  createdAt: string;
  updatedAt: string;
}

export function shopMembersQueryKey(shopId: string) {
  return ["shop", shopId, "members"] as const;
}

export function useShopMembersQuery(shopId: string | null | undefined, enabled = true) {
  return useQuery({
    queryKey: shopMembersQueryKey(shopId || ""),
    enabled: Boolean(shopId) && enabled,
    queryFn: async () => {
      const res = await fetch(`/api/setu/members?shopId=${encodeURIComponent(shopId || "")}`, {
        cache: "no-store",
      });
      const json = (await res.json()) as {
        success: boolean;
        members?: ShopMemberDto[];
        error?: string;
      };
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to load team members");
      }
      return json.members || [];
    },
  });
}

export function useInviteShopMemberMutation(shopId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: ShopMemberInviteInput) => {
      const res = await fetch("/api/setu/members", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      const json = (await res.json()) as {
        success: boolean;
        member?: ShopMemberDto;
        error?: string;
      };
      if (!res.ok || !json.success || !json.member) {
        throw new Error(json.error || "Failed to invite staff member");
      }
      return json.member;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: shopMembersQueryKey(shopId) });
    },
  });
}

export function useUpdateShopMemberMutation(shopId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: ShopMemberUpdateInput) => {
      const res = await fetch("/api/setu/members", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      const json = (await res.json()) as {
        success: boolean;
        member?: ShopMemberDto;
        error?: string;
      };
      if (!res.ok || !json.success || !json.member) {
        throw new Error(json.error || "Failed to update staff member");
      }
      return json.member;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: shopMembersQueryKey(shopId) });
    },
  });
}
