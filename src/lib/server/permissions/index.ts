import { ForbiddenError } from "../errors/app-error";

export type ShopMemberRole = "OWNER" | "OPERATOR" | "ACCOUNTANT" | "CUSTOMER";

export const PERMISSIONS = {
  SHOP_SETTINGS_MANAGE: "shop:settings:manage",
  STAFF_MANAGE: "shop:staff:manage",
  CUSTOMER_READ: "customers:read",
  CUSTOMER_WRITE: "customers:write",
  CUSTOMER_DELETE: "customers:delete",
  SERVICE_CATALOG_READ: "services:read",
  SERVICE_CATALOG_MANAGE: "services:manage",
  APPLICATION_READ: "applications:read",
  APPLICATION_WRITE: "applications:write",
  APPLICATION_STATUS_UPDATE: "applications:status:update",
  VAULT_READ: "vault:read",
  VAULT_UPLOAD: "vault:upload",
  VAULT_DELETE: "vault:delete",
  VAULT_SENSITIVE_UNMASKED: "vault:sensitive:unmasked",
  ORDER_READ: "orders:read",
  ORDER_MANAGE: "orders:manage",
  ORDER_PRINT: "orders:print",
  BILLING_READ: "billing:read",
  BILLING_COLLECT: "billing:collect",
  BILLING_REFUND: "billing:refund",
  EXPENSE_READ: "expenses:read",
  EXPENSE_WRITE: "expenses:write",
  EXPENSE_DELETE: "expenses:delete",
  REPORT_VIEW: "reports:view",
  REPORT_EXPORT: "reports:export",
  TOKEN_MANAGE: "tokens:manage",
} as const;

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

const ALL_PERMISSIONS: readonly Permission[] = Object.values(PERMISSIONS);

export const ROLE_PERMISSIONS: Record<ShopMemberRole, readonly Permission[]> = {
  OWNER: ALL_PERMISSIONS,
  OPERATOR: [
    PERMISSIONS.CUSTOMER_READ,
    PERMISSIONS.CUSTOMER_WRITE,
    PERMISSIONS.SERVICE_CATALOG_READ,
    PERMISSIONS.APPLICATION_READ,
    PERMISSIONS.APPLICATION_WRITE,
    PERMISSIONS.APPLICATION_STATUS_UPDATE,
    PERMISSIONS.VAULT_READ,
    PERMISSIONS.VAULT_UPLOAD,
    PERMISSIONS.ORDER_READ,
    PERMISSIONS.ORDER_MANAGE,
    PERMISSIONS.ORDER_PRINT,
    PERMISSIONS.BILLING_READ,
    PERMISSIONS.BILLING_COLLECT,
    PERMISSIONS.TOKEN_MANAGE,
  ],
  ACCOUNTANT: [
    PERMISSIONS.CUSTOMER_READ,
    PERMISSIONS.SERVICE_CATALOG_READ,
    PERMISSIONS.APPLICATION_READ,
    PERMISSIONS.ORDER_READ,
    PERMISSIONS.BILLING_READ,
    PERMISSIONS.BILLING_COLLECT,
    PERMISSIONS.BILLING_REFUND,
    PERMISSIONS.EXPENSE_READ,
    PERMISSIONS.EXPENSE_WRITE,
    PERMISSIONS.REPORT_VIEW,
    PERMISSIONS.REPORT_EXPORT,
  ],
  CUSTOMER: [],
};

export interface PermissionOverrides {
  grant?: Permission[];
  revoke?: Permission[];
}

export function resolveEffectivePermissions(
  role: ShopMemberRole,
  overrides?: PermissionOverrides
): Set<Permission> {
  const effective = new Set<Permission>(ROLE_PERMISSIONS[role] || []);
  if (overrides?.grant) {
    for (const perm of overrides.grant) effective.add(perm);
  }
  if (overrides?.revoke) {
    for (const perm of overrides.revoke) effective.delete(perm);
  }
  return effective;
}

export function hasPermission(
  role: ShopMemberRole,
  permission: Permission,
  overrides?: PermissionOverrides
): boolean {
  return resolveEffectivePermissions(role, overrides).has(permission);
}

export function assertPermission(
  role: ShopMemberRole,
  permission: Permission,
  overrides?: PermissionOverrides
): void {
  if (!hasPermission(role, permission, overrides)) {
    throw new ForbiddenError(
      `Role ${role} does not permit ${permission}`,
      "INSUFFICIENT_PERMISSION"
    );
  }
}

export function maskAadhaarDisplay(raw?: string | null): string {
  if (!raw) return "";
  const digits = raw.replace(/\D/g, "");
  if (digits.length < 4) return "XXXX-XXXX-XXXX";
  return `XXXX-XXXX-${digits.slice(-4)}`;
}
