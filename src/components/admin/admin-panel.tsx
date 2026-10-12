"use client";

import React, { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import {
  Shield, Users, CheckCircle2, AlertTriangle, Lock, Search,
  MessageSquare, Calendar, BarChart3, Activity, CreditCard,
  Sliders, Tag, History, Headphones, Settings, Plus, Edit,
  Trash2, ExternalLink, RefreshCw, Clock, Store, Phone,
  Mail, Check, X, ChevronRight, ArrowLeft, Bell, Sparkles,
  Send, Smartphone, IndianRupee, Layers, UserCheck, ShieldAlert,
  HardDrive, Database, Zap, Unlock, Crown, Copy, Filter, FileText, CheckCircle, Printer
} from "lucide-react";
import { useAuth } from "@/contexts/auth-context";
import { useOrderStore } from "@/contexts/order-store-context";
import { CloudStorageManager } from "./cloud-storage-manager";
import { PlatformSettingsManager } from "./platform-settings-manager";
import type { User, UserRole, PrintCenter, SubscriptionPlan, SubscriptionStatus, SubscriptionPayment } from "@/lib/types";
import {
  getAllShops, saveShop, deleteShop, toggleShopStatus,
  getAllUsers, saveUser, deleteUser, updateUserRole,
  slugify, SOLE_ADMIN_EMAIL
} from "@/lib/multi-shop";
import {
  getAllUsersFromDB, saveUserToDB, deleteUserFromDB, updateUserRoleInDB,
  getAllShopsFromDB, saveShopToDB, deleteShopFromDB, updateShopStatusInDB,
  getAllSubscriptionPlansFromDB, saveSubscriptionPlanToDB, deleteSubscriptionPlanFromDB,
  updateUserSubscriptionInDB, updateShopSubscriptionInDB, purgeLegacyDemoData,
  saveSubscriptionPaymentToDB, getSubscriptionPaymentsFromDB
} from "@/lib/db-service";
import {
  getSubscriptionPlans, saveSubscriptionPlan, deleteSubscriptionPlan,
  getDefaultPlan, calculateTrialExpiry, evaluateSubscriptionStatus,
  formatExpiryDisplay, getDaysRemaining, isExpiringSoon,
  DEFAULT_SUBSCRIPTION_PLANS, DEFAULT_TRIAL_DAYS,
  getSubscriptionPayments, saveSubscriptionPayment
} from "@/lib/subscription";
import { formatCurrency, formatRelativeTime } from "@/lib/utils";

type AdminTab =
  | "users"
  | "analytics"
  | "engagement"
  | "expiring"
  | "calendar"
  | "broadcasts"
  | "payments"
  | "plans"
  | "promos"
  | "history"
  | "support"
  | "storage"
  | "settings";

type FilterStatus = "ALL" | "ACTIVE" | "TRIAL" | "PENDING" | "EXPIRED" | "LOCKED";

const POPULAR_PLAN_FEATURES = [
  "Unlimited print orders",
  "Custom store QR code",
  "WhatsApp order updates",
  "Document auto-purge",
  "Direct UPI payment tracking",
  "Multi-counter operator logins",
  "Priority customer outreach",
  "Full Xerox POS & Queue access",
];

export function AdminPanel() {
  const { user, isAdmin, switchRole } = useAuth();
  const { orders } = useOrderStore();

  const [activeTab, setActiveTab] = useState<AdminTab>("users");
  const [usersList, setUsersList] = useState<User[]>([]);
  const [shopsList, setShopsList] = useState<PrintCenter[]>([]);
  const [plansList, setPlansList] = useState<SubscriptionPlan[]>([]);

  // Search & Filter States
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<FilterStatus>("ALL");

  // Subscription Payments Ledger State
  const [subPaymentsList, setSubPaymentsList] = useState<SubscriptionPayment[]>(() => getSubscriptionPayments());
  const [paymentSearchQuery, setPaymentSearchQuery] = useState("");
  const [paymentMethodFilter, setPaymentMethodFilter] = useState<"ALL" | "UPI" | "CASH">("ALL");
  const [paymentCycleFilter, setPaymentCycleFilter] = useState<"ALL" | "MONTHLY" | "YEARLY">("ALL");
  const [selectedPaymentForReceipt, setSelectedPaymentForReceipt] = useState<SubscriptionPayment | null>(null);
  const [expiringSearchQuery, setExpiringSearchQuery] = useState("");

  // Modals & Active Selections
  const [selectedUserForDetails, setSelectedUserForDetails] = useState<User | null>(null);
  const [assignPlanUser, setAssignPlanUser] = useState<User | null>(null);
  const [showAssignPlanModal, setShowAssignPlanModal] = useState(false);
  const [assignPlanId, setAssignPlanId] = useState("plan_pro_monthly");
  const [assignBillingCycle, setAssignBillingCycle] = useState<"MONTHLY" | "YEARLY">("MONTHLY");
  const [assignPaymentMethod, setAssignPaymentMethod] = useState<"UPI" | "CASH">("UPI");
  const [assignPaymentAmount, setAssignPaymentAmount] = useState<number>(299);
  const [assignPaymentDate, setAssignPaymentDate] = useState<string>(new Date().toISOString().split("T")[0]);
  const [assignPaymentRef, setAssignPaymentRef] = useState<string>("");
  const [selectedUserForOutreach, setSelectedUserForOutreach] = useState<User | null>(null);
  const [showAddUserModal, setShowAddUserModal] = useState(false);
  const [showPlanModal, setShowPlanModal] = useState(false);
  const [editingPlan, setEditingPlan] = useState<SubscriptionPlan | null>(null);
  const [toastMessage, setToastMessage] = useState("");

  // Default Trial Days Setting
  const [defaultTrialLength, setDefaultTrialLength] = useState<number>(DEFAULT_TRIAL_DAYS);

  // Add User Form State
  const [newUserName, setNewUserName] = useState("");
  const [newUserEmail, setNewUserEmail] = useState("");
  const [newUserPhone, setNewUserPhone] = useState("");
  const [newUserRole, setNewUserRole] = useState<UserRole>("PRINT_CENTER_OWNER");
  const [newUserShopName, setNewUserShopName] = useState("");
  const [newUserPlanId, setNewUserPlanId] = useState("plan_trial_7d");

  // Plan Form State
  const [planFormName, setPlanFormName] = useState("");
  const [planFormDesc, setPlanFormDesc] = useState("");
  const [planFormPrice, setPlanFormPrice] = useState(499);
  const [planFormInterval, setPlanFormInterval] = useState<"MONTHLY" | "YEARLY" | "LIFETIME">("MONTHLY");
  const [planFormFeaturesList, setPlanFormFeaturesList] = useState<string[]>([
    "Unlimited print orders",
    "Custom store QR code",
    "WhatsApp order updates",
    "Document auto-purge",
  ]);
  const [customFeatureInput, setCustomFeatureInput] = useState("");

  // Inline Create Plan State (matching screenshot 2)
  const [inlinePlanName, setInlinePlanName] = useState("");
  const [inlinePlanPrice, setInlinePlanPrice] = useState<number | string>(299);
  const [inlinePlanDays, setInlinePlanDays] = useState<number | string>(30);
  const [inlinePlanFeatures, setInlinePlanFeatures] = useState<string[]>([
    "Unlimited print orders",
    "Custom store QR code",
    "WhatsApp order updates",
    "Document auto-purge",
  ]);

  // Reload data from Firestore & local repository
  const reloadData = async () => {
    purgeLegacyDemoData();
    try {
      const [dbUsers, dbShops, dbPlans, dbPayments] = await Promise.all([
        getAllUsersFromDB(),
        getAllShopsFromDB(),
        getAllSubscriptionPlansFromDB(),
        getSubscriptionPaymentsFromDB(),
      ]);

      setUsersList(dbUsers.length > 0 ? dbUsers : getAllUsers());
      setShopsList(dbShops.length > 0 ? dbShops : getAllShops());
      setPlansList(dbPlans.length > 0 ? dbPlans : getSubscriptionPlans());
      setSubPaymentsList(dbPayments.length > 0 ? dbPayments : getSubscriptionPayments());
    } catch {
      setUsersList(getAllUsers());
      setShopsList(getAllShops());
      setPlansList(getSubscriptionPlans());
      setSubPaymentsList(getSubscriptionPayments());
    }
  };

  useEffect(() => {
    reloadData();
    const handleUsersUpdate = () => reloadData();
    const handleShopsUpdate = () => reloadData();
    const handlePlansUpdate = () => reloadData();
    const handleSubPaymentsUpdate = () => {
      setSubPaymentsList(getSubscriptionPayments());
    };

    window.addEventListener("printflow:users-updated", handleUsersUpdate);
    window.addEventListener("printflow:shops-updated", handleShopsUpdate);
    window.addEventListener("printflow:plans-updated", handlePlansUpdate);
    window.addEventListener("printflow:sub-payments-updated", handleSubPaymentsUpdate);
    return () => {
      window.removeEventListener("printflow:users-updated", handleUsersUpdate);
      window.removeEventListener("printflow:shops-updated", handleShopsUpdate);
      window.removeEventListener("printflow:plans-updated", handlePlansUpdate);
      window.removeEventListener("printflow:sub-payments-updated", handleSubPaymentsUpdate);
    };
  }, []);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(""), 3500);
  };

  // Helper to find shop for a user
  const getUserShop = (u: User): PrintCenter | undefined => {
    if (u.printCenterId) {
      const found = shopsList.find((s) => s.id === u.printCenterId);
      if (found) return found;
    }
    return shopsList.find((s) => s.ownerId === u.id);
  };

  // Helper to compute user metrics (orders & amount)
  const getUserMetrics = (u: User) => {
    const shop = getUserShop(u);
    const shopOrders = shop
      ? orders.filter((o) => o.printCenterId === shop.id)
      : orders.filter((o) => o.customerId === u.id);
    const totalRevenue = shopOrders.reduce((sum, o) => sum + (o.totalAmount || 0), 0);
    return {
      orderCount: shopOrders.length,
      revenue: totalRevenue,
      pagesCount: shopOrders.length * 3 || 2,
    };
  };

  // Calculate top 4 metrics matching the screenshot
  const topMetrics = useMemo(() => {
    const totalUsers = usersList.length;
    const activeClinics = shopsList.filter((s) => s.status === "ACTIVE").length;

    let expiringSoon = 0;
    let expiredOrLocked = 0;

    usersList.forEach((u) => {
      const effStatus = evaluateSubscriptionStatus({
        subscriptionStatus: u.subscriptionStatus,
        trialEndsAt: u.trialEndsAt,
        subscriptionEndsAt: u.subscriptionEndsAt,
      });

      if (effStatus === "EXPIRED" || effStatus === "LOCKED") {
        expiredOrLocked += 1;
      }

      const expiryDate = u.subscriptionEndsAt || u.trialEndsAt;
      if (expiryDate && isExpiringSoon(expiryDate, 3)) {
        expiringSoon += 1;
      }
    });

    return {
      totalUsers,
      activeClinics,
      expiringSoon,
      expiredOrLocked,
    };
  }, [usersList, shopsList]);

  // Filtered Users List
  const filteredUsers = useMemo(() => {
    return usersList.filter((u) => {
      const shop = getUserShop(u);
      const searchLower = searchQuery.toLowerCase().trim();
      const matchesSearch =
        !searchLower ||
        u.fullName.toLowerCase().includes(searchLower) ||
        u.email.toLowerCase().includes(searchLower) ||
        (u.phone && u.phone.toLowerCase().includes(searchLower)) ||
        (shop && shop.name.toLowerCase().includes(searchLower));

      const effStatus = evaluateSubscriptionStatus({
        subscriptionStatus: u.subscriptionStatus,
        trialEndsAt: u.trialEndsAt,
        subscriptionEndsAt: u.subscriptionEndsAt,
      });

      let matchesStatus = true;
      if (statusFilter !== "ALL") {
        matchesStatus = effStatus === statusFilter;
      }

      return matchesSearch && matchesStatus;
    });
  }, [usersList, shopsList, searchQuery, statusFilter]);

  // List of users expiring soon (for Expiring Soon tab)
  const expiringUsers = useMemo(() => {
    return usersList.filter((u) => {
      const expiryDate = u.subscriptionEndsAt || u.trialEndsAt;
      return expiryDate && isExpiringSoon(expiryDate, 7);
    });
  }, [usersList]);

  const filteredExpiringUsers = useMemo(() => {
    if (!expiringSearchQuery.trim()) return expiringUsers;
    const q = expiringSearchQuery.toLowerCase();
    return expiringUsers.filter((u) => {
      const shop = shopsList.find((s) => s.ownerId === u.id || s.id === u.printCenterId);
      return (
        u.fullName?.toLowerCase().includes(q) ||
        u.email?.toLowerCase().includes(q) ||
        u.subscriptionPlanName?.toLowerCase().includes(q) ||
        shop?.name?.toLowerCase().includes(q) ||
        shop?.id?.toLowerCase().includes(q)
      );
    });
  }, [expiringUsers, expiringSearchQuery, shopsList]);

  // Handle Create User
  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newUserName.trim() || !newUserEmail.trim()) return;

    const newUserId = `user_${Date.now()}`;
    let assignedShopId: string | null = null;

    if (newUserRole === "PRINT_CENTER_OWNER" && newUserShopName.trim()) {
      const newShop: PrintCenter = {
        id: `center_${Date.now()}`,
        ownerId: newUserId,
        name: newUserShopName.trim(),
        slug: slugify(newUserShopName.trim()),
        address: "Shop Counter",
        phone: newUserPhone.trim() || "+91 98765 00000",
        upiId: `${slugify(newUserShopName.trim())}@upi`,
        status: "ACTIVE",
        subscriptionStatus: "TRIAL",
        subscriptionPlanId: newUserPlanId,
        subscriptionPlanName: "7-Day Free Starter Trial",
        trialEndsAt: calculateTrialExpiry(defaultTrialLength),
        subscriptionEndsAt: calculateTrialExpiry(defaultTrialLength),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      await saveShopToDB(newShop);
      saveShop(newShop);
      assignedShopId = newShop.id;
    }

    const selectedPlan = plansList.find((p) => p.id === newUserPlanId) || getDefaultPlan();
    const trialDays = selectedPlan.trialDays || defaultTrialLength;

    const newUser: User = {
      id: newUserId,
      fullName: newUserName.trim(),
      email: newUserEmail.trim(),
      phone: newUserPhone.trim(),
      role: newUserRole,
      printCenterId: assignedShopId,
      subscriptionStatus: "TRIAL",
      subscriptionPlanId: selectedPlan.id,
      subscriptionPlanName: selectedPlan.name,
      trialEndsAt: calculateTrialExpiry(trialDays),
      subscriptionEndsAt: calculateTrialExpiry(trialDays),
      lastActiveAt: new Date().toISOString(),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    await saveUserToDB(newUser);
    saveUser(newUser);

    showToast(`Created ${newUser.fullName} with ${trialDays}-Day Free Trial!`);
    setNewUserName("");
    setNewUserEmail("");
    setNewUserPhone("");
    setNewUserShopName("");
    setShowAddUserModal(false);
    reloadData();
  };

  // Handle Save / Update Subscription for User
  const handleUpdateUserSubscription = async (
    targetUser: User,
    newStatus: SubscriptionStatus,
    newPlanId: string,
    newExpiryDate: string,
    adminNotes?: string
  ) => {
    const planObj = plansList.find((p) => p.id === newPlanId);
    const updatedUser: User = {
      ...targetUser,
      subscriptionStatus: newStatus,
      subscriptionPlanId: newPlanId,
      subscriptionPlanName: planObj?.name || targetUser.subscriptionPlanName || "Standard Plan",
      subscriptionEndsAt: newExpiryDate,
      trialEndsAt: newStatus === "TRIAL" ? newExpiryDate : (targetUser.trialEndsAt || newExpiryDate),
      adminNotes: adminNotes ?? targetUser.adminNotes ?? "",
      updatedAt: new Date().toISOString(),
    };

    await updateUserSubscriptionInDB(targetUser.id, updatedUser);
    saveUser(updatedUser);

    // If user has a shop, sync shop subscription
    const userShop = getUserShop(targetUser);
    const shopId = targetUser.printCenterId || userShop?.id;
    if (shopId) {
      const shopPayload: Partial<PrintCenter> = {
        subscriptionStatus: newStatus,
        subscriptionPlanId: newPlanId,
        subscriptionPlanName: planObj?.name || targetUser.subscriptionPlanName || "Standard Plan",
        subscriptionEndsAt: newExpiryDate,
      };
      if (newStatus === "TRIAL") {
        shopPayload.trialEndsAt = newExpiryDate;
      } else if (targetUser.trialEndsAt) {
        shopPayload.trialEndsAt = targetUser.trialEndsAt;
      }
      await updateShopSubscriptionInDB(shopId, shopPayload);
    }

    showToast(`Updated subscription for ${targetUser.fullName}`);
    setSelectedUserForDetails(null);
    reloadData();
  };

  // Quick Extend Trial for user
  const handleQuickExtend = async (targetUser: User, days: number) => {
    const currentExpiry = targetUser.subscriptionEndsAt || targetUser.trialEndsAt || new Date().toISOString();
    const currDate = new Date(currentExpiry).getTime() > Date.now() ? new Date(currentExpiry) : new Date();
    currDate.setDate(currDate.getDate() + days);
    const newExpiry = currDate.toISOString();

    const updatedUser: User = {
      ...targetUser,
      subscriptionStatus: targetUser.subscriptionStatus === "EXPIRED" ? "TRIAL" : targetUser.subscriptionStatus || "TRIAL",
      subscriptionEndsAt: newExpiry,
      trialEndsAt: newExpiry,
      updatedAt: new Date().toISOString(),
    };

    await updateUserSubscriptionInDB(targetUser.id, updatedUser);
    saveUser(updatedUser);
    showToast(`Extended trial for ${targetUser.fullName} by ${days} days!`);
    setSelectedUserForDetails(null);
    reloadData();
  };

  // Open Renew & Plan Assignment Modal for expiring user
  const handleOpenRenewModal = (targetUser: User) => {
    setSelectedUserForDetails(null); // Never open the user details slide-over drawer
    setAssignPlanUser(targetUser);
    const paidOnly = plansList.filter((p) => p.price > 0 && !p.id.toLowerCase().includes("trial") && !p.name.toLowerCase().includes("trial"));
    const initialPlan = paidOnly.find((p) => p.id === targetUser.subscriptionPlanId) || paidOnly[0] || plansList[0];
    const initialPlanId = initialPlan ? initialPlan.id : "plan_pro_monthly";
    setAssignPlanId(initialPlanId);
    setAssignBillingCycle("MONTHLY");
    setAssignPaymentAmount(initialPlan ? initialPlan.price : 299);
    setAssignPaymentDate(new Date().toISOString().split("T")[0]);
    setAssignPaymentRef("");
    setShowAssignPlanModal(true);
  };

  // Delete User Account
  const handleDeleteUser = async (targetUserId: string, name: string) => {
    if (!window.confirm(`Are you sure you want to delete user account "${name}"?`)) return;
    await deleteUserFromDB(targetUserId);
    deleteUser(targetUserId);
    showToast(`Deleted account: ${name}`);
    setSelectedUserForDetails(null);
    reloadData();
  };

  // Handle Save Plan
  const handleSavePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!planFormName.trim()) {
      alert("Please enter a plan name.");
      return;
    }

    const planId = editingPlan ? editingPlan.id : `plan_${Date.now()}`;
    const cleanFeatures = planFormFeaturesList.map((f) => f.trim()).filter(Boolean);

    const planData: SubscriptionPlan = {
      id: planId,
      name: planFormName.trim(),
      description: planFormDesc.trim() || `${planFormInterval === "YEARLY" ? "Yearly" : "Monthly"} Xerox PrintFlow SaaS Plan`,
      price: Math.max(0, Number(planFormPrice)),
      interval: planFormInterval,
      trialDays: 0,
      features: cleanFeatures.length > 0 ? cleanFeatures : ["Full Xerox POS & Queue access", "Direct UPI payment tracking"],
      isDefault: false,
      active: true,
      createdAt: editingPlan ? editingPlan.createdAt : new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    await saveSubscriptionPlanToDB(planData);
    saveSubscriptionPlan(planData);

    showToast(editingPlan ? `Updated plan "${planData.name}"` : `Created plan "${planData.name}"`);
    setShowPlanModal(false);
    setEditingPlan(null);
    reloadData();
  };

  // Delete Plan
  const handleDeletePlan = async (planId: string, name: string) => {
    if (plansList.filter((p) => p.price > 0).length <= 1) {
      alert("At least one paid subscription plan must remain.");
      return;
    }
    if (!window.confirm(`Delete subscription plan "${name}"?`)) return;
    await deleteSubscriptionPlanFromDB(planId);
    deleteSubscriptionPlan(planId);
    showToast(`Deleted plan "${name}"`);
    reloadData();
  };

  // Feature list helpers for modal
  const handleToggleFeature = (feat: string) => {
    if (planFormFeaturesList.includes(feat)) {
      setPlanFormFeaturesList(planFormFeaturesList.filter((f) => f !== feat));
    } else {
      setPlanFormFeaturesList([...planFormFeaturesList, feat]);
    }
  };

  const handleAddCustomFeature = () => {
    const trimmed = customFeatureInput.trim();
    if (!trimmed) return;
    if (!planFormFeaturesList.includes(trimmed)) {
      setPlanFormFeaturesList([...planFormFeaturesList, trimmed]);
    }
    setCustomFeatureInput("");
  };

  const handleRemoveFeature = (feat: string) => {
    setPlanFormFeaturesList(planFormFeaturesList.filter((f) => f !== feat));
  };

  // Open Edit Plan Modal
  const openEditPlan = (plan: SubscriptionPlan) => {
    setEditingPlan(plan);
    setPlanFormName(plan.name);
    setPlanFormDesc(plan.description);
    setPlanFormPrice(plan.price);
    setPlanFormInterval(plan.interval);
    setPlanFormFeaturesList(plan.features && plan.features.length > 0 ? [...plan.features] : []);
    setCustomFeatureInput("");
    setShowPlanModal(true);
  };

  // Open Create Plan Modal
  const openCreatePlan = () => {
    setEditingPlan(null);
    setPlanFormName("");
    setPlanFormDesc("");
    setPlanFormPrice(499);
    setPlanFormInterval("MONTHLY");
    setPlanFormFeaturesList([
      "Unlimited print orders",
      "Custom store QR code",
      "WhatsApp order updates",
      "Document auto-purge",
      "Direct UPI payment tracking",
    ]);
    setCustomFeatureInput("");
    setShowPlanModal(true);
  };

  // Inline Create Plan Handler (from Screenshot 2 bar)
  const handleInlineCreatePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inlinePlanName.trim()) {
      alert("Please enter a plan name.");
      return;
    }

    const priceNum = Math.max(0, Number(inlinePlanPrice) || 0);
    const daysNum = Math.max(1, Number(inlinePlanDays) || 30);
    const intervalVal: "MONTHLY" | "YEARLY" | "LIFETIME" = daysNum >= 365 ? "YEARLY" : "MONTHLY";
    const planId = `plan_${Date.now()}`;

    const newPlan: SubscriptionPlan = {
      id: planId,
      name: inlinePlanName.trim(),
      description: `Xerox PrintFlow ${daysNum}-day plan`,
      price: priceNum,
      interval: intervalVal,
      trialDays: 0,
      features: inlinePlanFeatures.length > 0 ? inlinePlanFeatures : ["Full Xerox POS & Queue access", "Counter payment tracking"],
      isDefault: false,
      active: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    await saveSubscriptionPlanToDB(newPlan);
    saveSubscriptionPlan(newPlan);
    showToast(`Created plan "${newPlan.name}"!`);
    setInlinePlanName("");
    setInlinePlanPrice(299);
    setInlinePlanDays(30);
    reloadData();
  };

  // Toggle Plan Active / Deactivate (matching Screenshot 2 card button)
  const handleTogglePlanActive = async (plan: SubscriptionPlan) => {
    const updatedPlan: SubscriptionPlan = {
      ...plan,
      active: !plan.active,
      updatedAt: new Date().toISOString(),
    };
    await saveSubscriptionPlanToDB(updatedPlan);
    saveSubscriptionPlan(updatedPlan);
    showToast(`${updatedPlan.active ? "Activated" : "Deactivated"} plan "${plan.name}"`);
    reloadData();
  };

  return (
    <div style={{ minHeight: "100vh", background: "#f8fafc", color: "#0f172a", fontFamily: "inherit" }}>
      {/* Top Header Bar */}
      <header
        style={{
          background: "#ffffff",
          borderBottom: "1px solid #e2e8f0",
          padding: "18px 40px",
          position: "sticky",
          top: 0,
          zIndex: 40,
        }}
      >
        <div style={{ maxWidth: 1720, margin: "0 auto", display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 16 }}>
          {/* Left: Branding matching screenshot */}
          <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
            <div
              style={{
                width: 48,
                height: 48,
                borderRadius: 14,
                background: "#f0f9ff",
                border: "1.5px solid #bae6fd",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "#0284c7",
                boxShadow: "0 2px 8px rgba(2, 132, 199, 0.08)",
                flexShrink: 0,
              }}
            >
              <Shield size={26} strokeWidth={2.2} />
            </div>
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <h1 style={{ fontSize: 24, fontWeight: 900, margin: 0, color: "#0f172a", letterSpacing: "-0.02em" }}>
                  Admin Control Center
                </h1>
                <span
                  style={{
                    padding: "3px 10px",
                    borderRadius: "100px",
                    background: "#eff6ff",
                    border: "1px solid #bfdbfe",
                    color: "#1d4ed8",
                    fontSize: 11,
                    fontWeight: 800,
                    letterSpacing: "0.04em",
                  }}
                >
                  SUPERADMIN
                </span>
              </div>
              <p style={{ margin: "4px 0 0 0", fontSize: 13.5, color: "#64748b", fontWeight: 500 }}>
                Manage global platform settings, subscription plans, and monitor system-wide activity.
              </p>
            </div>
          </div>

          {/* Right: Actions */}
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <Link
              href="/"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                padding: "9px 16px",
                borderRadius: "12px",
                background: "#f1f5f9",
                color: "#475569",
                fontSize: 13.5,
                fontWeight: 600,
                textDecoration: "none",
                transition: "all 0.15s ease",
              }}
            >
              <ArrowLeft size={16} />
              <span>Owner Counter</span>
            </Link>

            <button
              onClick={() => {
                reloadData();
                showToast("System records refreshed from cloud database!");
              }}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                padding: "9px 16px",
                borderRadius: "12px",
                background: "#ffffff",
                border: "1px solid #cbd5e1",
                color: "#334155",
                fontSize: 13.5,
                fontWeight: 600,
                cursor: "pointer",
                transition: "all 0.15s ease",
              }}
            >
              <RefreshCw size={15} />
              <span>Refresh</span>
            </button>

            <button
              onClick={() => setShowAddUserModal(true)}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                padding: "10px 20px",
                borderRadius: "12px",
                background: "linear-gradient(135deg, #0284c7, #2563eb)",
                color: "#ffffff",
                fontSize: 13.5,
                fontWeight: 700,
                border: "none",
                cursor: "pointer",
                boxShadow: "0 4px 14px rgba(37, 99, 235, 0.25)",
                transition: "all 0.15s ease",
              }}
            >
              <Plus size={16} strokeWidth={2.5} />
              <span>Add User / Shop</span>
            </button>

            {/* Notification Bell */}
            <div
              style={{
                width: 42,
                height: 42,
                borderRadius: "12px",
                background: "#ffffff",
                border: "1px solid #e2e8f0",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "#64748b",
                position: "relative",
                cursor: "pointer",
              }}
            >
              <Bell size={19} />
              {topMetrics.expiringSoon > 0 && (
                <span
                  style={{
                    position: "absolute",
                    top: 8,
                    right: 8,
                    width: 8,
                    height: 8,
                    borderRadius: "50%",
                    background: "#ef4444",
                  }}
                />
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Main Content Container - Expansive Fluid Layout */}
      <main style={{ maxWidth: 1720, margin: "0 auto", padding: "32px 40px" }}>
        {/* Toast Alert */}
        {toastMessage && (
          <div
            style={{
              padding: "14px 20px",
              background: "#ecfdf5",
              border: "1px solid #a7f3d0",
              borderRadius: "14px",
              color: "#065f46",
              fontSize: 14,
              fontWeight: 700,
              display: "flex",
              alignItems: "center",
              gap: 12,
              marginBottom: 24,
              boxShadow: "0 4px 14px rgba(16, 185, 129, 0.12)",
            }}
          >
            <CheckCircle2 size={19} color="#10b981" />
            <span>{toastMessage}</span>
          </div>
        )}

        {/* 4 Summary Stat Cards matching the screenshot */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
            gap: 24,
            marginBottom: 32,
          }}
        >
          {/* Card 1: TOTAL USERS */}
          <div
            style={{
              background: "#ffffff",
              borderRadius: "18px",
              padding: "24px 28px",
              border: "1px solid #e2e8f0",
              borderTop: "4px solid #0284c7",
              boxShadow: "0 4px 20px rgba(0, 0, 0, 0.03)",
              display: "flex",
              alignItems: "center",
              gap: 20,
              transition: "transform 0.15s ease, box-shadow 0.15s ease",
            }}
          >
            <div
              style={{
                width: 54,
                height: 54,
                borderRadius: "14px",
                background: "#e0f2fe",
                color: "#0284c7",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <Users size={26} />
            </div>
            <div>
              <div style={{ fontSize: 12, fontWeight: 800, color: "#64748b", textTransform: "uppercase", letterSpacing: "0.06em" }}>
                TOTAL USERS
              </div>
              <div style={{ fontSize: 34, fontWeight: 900, color: "#0f172a", lineHeight: 1.15, marginTop: 4 }}>
                {topMetrics.totalUsers}
              </div>
            </div>
          </div>

          {/* Card 2: ACTIVE CLINICS / SHOPS */}
          <div
            style={{
              background: "#ffffff",
              borderRadius: "18px",
              padding: "24px 28px",
              border: "1px solid #e2e8f0",
              borderTop: "4px solid #10b981",
              boxShadow: "0 4px 20px rgba(0, 0, 0, 0.03)",
              display: "flex",
              alignItems: "center",
              gap: 20,
              transition: "transform 0.15s ease, box-shadow 0.15s ease",
            }}
          >
            <div
              style={{
                width: 54,
                height: 54,
                borderRadius: "14px",
                background: "#dcfce7",
                color: "#16a34a",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <CheckCircle2 size={26} />
            </div>
            <div>
              <div style={{ fontSize: 12, fontWeight: 800, color: "#64748b", textTransform: "uppercase", letterSpacing: "0.06em" }}>
                ACTIVE PRINT SHOPS
              </div>
              <div style={{ fontSize: 34, fontWeight: 900, color: "#0f172a", lineHeight: 1.15, marginTop: 4 }}>
                {topMetrics.activeClinics}
              </div>
            </div>
          </div>

          {/* Card 3: EXPIRING SOON */}
          <div
            style={{
              background: "#ffffff",
              borderRadius: "18px",
              padding: "24px 28px",
              border: "1px solid #e2e8f0",
              borderTop: "4px solid #f59e0b",
              boxShadow: "0 4px 20px rgba(0, 0, 0, 0.03)",
              display: "flex",
              alignItems: "center",
              gap: 20,
              transition: "transform 0.15s ease, box-shadow 0.15s ease",
            }}
          >
            <div
              style={{
                width: 54,
                height: 54,
                borderRadius: "14px",
                background: "#fef3c7",
                color: "#d97706",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <AlertTriangle size={26} />
            </div>
            <div>
              <div style={{ fontSize: 12, fontWeight: 800, color: "#64748b", textTransform: "uppercase", letterSpacing: "0.06em" }}>
                EXPIRING SOON
              </div>
              <div style={{ fontSize: 34, fontWeight: 900, color: "#0f172a", lineHeight: 1.15, marginTop: 4 }}>
                {topMetrics.expiringSoon}
              </div>
            </div>
          </div>

          {/* Card 4: EXPIRED/LOCKED */}
          <div
            style={{
              background: "#ffffff",
              borderRadius: "18px",
              padding: "24px 28px",
              border: "1px solid #e2e8f0",
              borderTop: "4px solid #ef4444",
              boxShadow: "0 4px 20px rgba(0, 0, 0, 0.03)",
              display: "flex",
              alignItems: "center",
              gap: 20,
              transition: "transform 0.15s ease, box-shadow 0.15s ease",
            }}
          >
            <div
              style={{
                width: 54,
                height: 54,
                borderRadius: "14px",
                background: "#fee2e2",
                color: "#dc2626",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <Lock size={26} />
            </div>
            <div>
              <div style={{ fontSize: 12, fontWeight: 800, color: "#64748b", textTransform: "uppercase", letterSpacing: "0.06em" }}>
                EXPIRED/LOCKED
              </div>
              <div style={{ fontSize: 34, fontWeight: 900, color: "#0f172a", lineHeight: 1.15, marginTop: 4 }}>
                {topMetrics.expiredOrLocked}
              </div>
            </div>
          </div>
        </div>

        {/* Sub-tab Navigation Bar */}
        <div
          style={{
            background: "#ffffff",
            borderRadius: "18px",
            border: "1px solid #e2e8f0",
            padding: "8px 12px",
            marginBottom: 28,
            boxShadow: "0 2px 10px rgba(0,0,0,0.02)",
            display: "flex",
            alignItems: "center",
            gap: 6,
            overflowX: "auto",
            scrollbarWidth: "none",
          }}
        >
          {[
            { id: "users", label: `Users (${topMetrics.totalUsers})`, icon: Users },
            { id: "plans", label: "Subscription Plans", icon: Sliders },
            { id: "storage", label: "Cloud Storage", icon: HardDrive },
            { id: "analytics", label: "Shop Analytics", icon: BarChart3 },
            { id: "expiring", label: "Expiring Soon", icon: AlertTriangle, count: topMetrics.expiringSoon },
            { id: "payments", label: subPaymentsList.length > 0 ? `Payments (${subPaymentsList.length})` : "Payments", icon: CreditCard },
            { id: "broadcasts", label: "Broadcasts", icon: MessageSquare },
            { id: "promos", label: "Promo Codes", icon: Tag },
            { id: "calendar", label: "Calendar", icon: Calendar },
            { id: "engagement", label: "Engagement", icon: Activity },
            { id: "history", label: "History", icon: History },
            { id: "support", label: "Support", icon: Headphones },
            { id: "settings", label: "Settings", icon: Settings },
          ].map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as AdminTab)}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 8,
                  padding: "10px 16px",
                  borderRadius: "12px",
                  fontSize: 13.5,
                  fontWeight: isActive ? 700 : 500,
                  color: isActive ? "#0284c7" : "#475569",
                  background: isActive ? "#e0f2fe" : "transparent",
                  border: isActive ? "1px solid #bae6fd" : "1px solid transparent",
                  cursor: "pointer",
                  whiteSpace: "nowrap",
                  transition: "all 0.15s ease",
                }}
              >
                <Icon size={16} />
                <span>{tab.label}</span>
                {tab.count !== undefined && tab.count > 0 && (
                  <span
                    style={{
                      background: "#ef4444",
                      color: "white",
                      fontSize: 11,
                      padding: "1px 6px",
                      borderRadius: "100px",
                      fontWeight: 800,
                    }}
                  >
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* ════════ TAB 1: USERS DIRECTORY (Exact Match to Screenshot) ════════ */}
        {activeTab === "users" && (
          <div
            style={{
              background: "#ffffff",
              borderRadius: "20px",
              border: "1px solid #e2e8f0",
              boxShadow: "0 4px 24px rgba(0, 0, 0, 0.03)",
              overflow: "hidden",
            }}
          >
            {/* Filter and Search Bar row */}
            <div
              style={{
                padding: "22px 28px",
                borderBottom: "1px solid #f1f5f9",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                flexWrap: "wrap",
                gap: 16,
              }}
            >
              {/* Left: Search input */}
              <div style={{ position: "relative", minWidth: 320, maxWidth: 500, flex: 1 }}>
                <Search
                  size={18}
                  color="#94a3b8"
                  style={{ position: "absolute", left: 16, top: "50%", transform: "translateY(-50%)" }}
                />
                <input
                  type="text"
                  placeholder="Search by email or clinic/shop..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  style={{
                    width: "100%",
                    padding: "11px 16px 11px 44px",
                    borderRadius: "100px",
                    border: "1px solid #cbd5e1",
                    fontSize: 14,
                    outline: "none",
                    background: "#f8fafc",
                    transition: "all 0.15s ease",
                  }}
                />
              </div>

              {/* Right: Filter Pills */}
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                {(["ALL", "ACTIVE", "TRIAL", "PENDING", "EXPIRED", "LOCKED"] as FilterStatus[]).map((pill) => {
                  const isSelected = statusFilter === pill;
                  return (
                    <button
                      key={pill}
                      onClick={() => setStatusFilter(pill)}
                      style={{
                        padding: "8px 18px",
                        borderRadius: "100px",
                        fontSize: 13,
                        fontWeight: isSelected ? 700 : 500,
                        border: isSelected ? "1.5px solid #0284c7" : "1px solid #e2e8f0",
                        background: isSelected ? "#f0f9ff" : "#ffffff",
                        color: isSelected ? "#0284c7" : "#64748b",
                        cursor: "pointer",
                        textTransform: "capitalize",
                        transition: "all 0.15s ease",
                      }}
                    >
                      {pill === "ALL" ? "All" : pill.charAt(0) + pill.slice(1).toLowerCase()}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Table */}
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left" }}>
                <thead>
                  <tr style={{ borderBottom: "1px solid #f1f5f9", background: "#f8fafc" }}>
                    <th style={{ padding: "16px 28px", fontSize: 12, fontWeight: 800, color: "#64748b", textTransform: "uppercase", letterSpacing: "0.06em" }}>
                      USER / CLINIC
                    </th>
                    <th style={{ padding: "16px 24px", fontSize: 12, fontWeight: 800, color: "#64748b", textTransform: "uppercase", letterSpacing: "0.06em" }}>
                      CONTACT
                    </th>
                    <th style={{ padding: "16px 24px", fontSize: 12, fontWeight: 800, color: "#64748b", textTransform: "uppercase", letterSpacing: "0.06em" }}>
                      METRICS
                    </th>
                    <th style={{ padding: "16px 24px", fontSize: 12, fontWeight: 800, color: "#64748b", textTransform: "uppercase", letterSpacing: "0.06em" }}>
                      STATUS
                    </th>
                    <th style={{ padding: "16px 28px", fontSize: 12, fontWeight: 800, color: "#64748b", textTransform: "uppercase", letterSpacing: "0.06em", textAlign: "right" }}>
                      ACTIONS
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {filteredUsers.length === 0 ? (
                    <tr>
                      <td colSpan={5} style={{ padding: "56px 28px", textAlign: "center", color: "#64748b" }}>
                        <div style={{ fontSize: 16, fontWeight: 600 }}>No users found matching current filters</div>
                        <div style={{ fontSize: 14, marginTop: 4, color: "#94a3b8" }}>Try adjusting your search query or status filter.</div>
                      </td>
                    </tr>
                  ) : (
                    filteredUsers.map((u) => {
                      const shop = getUserShop(u);
                      const m = getUserMetrics(u);
                      const effStatus = evaluateSubscriptionStatus({
                        subscriptionStatus: u.subscriptionStatus,
                        trialEndsAt: u.trialEndsAt,
                        subscriptionEndsAt: u.subscriptionEndsAt,
                      });
                      const expiryDisplay = formatExpiryDisplay(u.subscriptionEndsAt || u.trialEndsAt);
                      const isAdminAccount = u.email.toLowerCase().trim() === SOLE_ADMIN_EMAIL.toLowerCase();
                      const initial = u.fullName ? u.fullName.charAt(0).toUpperCase() : u.email.charAt(0).toUpperCase();

                      return (
                        <tr
                          key={u.id}
                          style={{
                            borderBottom: "1px solid #f1f5f9",
                            transition: "background 0.15s ease",
                          }}
                          onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = "#fafafa")}
                          onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "transparent")}
                        >
                          {/* Col 1: USER / CLINIC */}
                          <td style={{ padding: "20px 28px" }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
                              {/* Avatar Box with green dot */}
                              <div style={{ position: "relative" }}>
                                <div
                                  style={{
                                    width: 46,
                                    height: 46,
                                    borderRadius: "14px",
                                    background: "#e0f2fe",
                                    color: "#0369a1",
                                    fontSize: 18,
                                    fontWeight: 800,
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent: "center",
                                  }}
                                >
                                  {initial}
                                </div>
                                <span
                                  style={{
                                    position: "absolute",
                                    bottom: -2,
                                    right: -2,
                                    width: 12,
                                    height: 12,
                                    borderRadius: "50%",
                                    background: "#10b981",
                                    border: "2px solid #ffffff",
                                  }}
                                />
                              </div>

                              <div>
                                <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                                  <span style={{ fontSize: 15, fontWeight: 800, color: "#0f172a" }}>
                                    {u.fullName || "PrintFlow User"}
                                  </span>

                                  {/* Activity badge e.g. • ACTIVE NOW or • 14H AGO */}
                                  <span
                                    style={{
                                      fontSize: 11,
                                      fontWeight: 600,
                                      color: isAdminAccount ? "#10b981" : "#64748b",
                                      background: isAdminAccount ? "#ecfdf5" : "#f1f5f9",
                                      padding: "2px 8px",
                                      borderRadius: "6px",
                                      display: "inline-flex",
                                      alignItems: "center",
                                      gap: 5,
                                    }}
                                  >
                                    <span style={{ width: 6, height: 6, borderRadius: "50%", background: isAdminAccount ? "#10b981" : "#94a3b8" }} />
                                    {isAdminAccount ? "ACTIVE NOW" : formatRelativeTime(u.lastActiveAt || u.updatedAt || u.createdAt)}
                                  </span>

                                  {/* Admin Badge */}
                                  {isAdminAccount && (
                                    <span
                                      style={{
                                        fontSize: 11,
                                        fontWeight: 800,
                                        color: "#e11d48",
                                        background: "#ffe4e6",
                                        padding: "2px 8px",
                                        borderRadius: "6px",
                                        letterSpacing: "0.04em",
                                      }}
                                    >
                                      ADMIN
                                    </span>
                                  )}
                                </div>

                                {/* Shop name row with store icon */}
                                <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, color: "#64748b", marginTop: 4 }}>
                                  <Store size={14} color="#94a3b8" />
                                  <span>{shop ? shop.name : "Xerox Center"}</span>
                                </div>
                              </div>
                            </div>
                          </td>

                          {/* Col 2: CONTACT */}
                          <td style={{ padding: "20px 24px" }}>
                            <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                              <div style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 13.5, color: "#334155" }}>
                                <Mail size={14} color="#94a3b8" />
                                <span>{u.email}</span>
                              </div>
                              {u.phone && (
                                <div style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 12.5, color: "#64748b" }}>
                                  <Phone size={13} color="#94a3b8" />
                                  <span>{u.phone}</span>
                                </div>
                              )}
                            </div>
                          </td>

                          {/* Col 3: METRICS */}
                          <td style={{ padding: "20px 24px" }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
                              <div>
                                <div style={{ fontSize: 10, fontWeight: 800, color: "#94a3b8", textTransform: "uppercase" }}>
                                  ORDERS
                                </div>
                                <div style={{ fontSize: 15, fontWeight: 800, color: "#0f172a", marginTop: 2 }}>
                                  {m.orderCount}
                                </div>
                              </div>
                              <div>
                                <div style={{ fontSize: 10, fontWeight: 800, color: "#94a3b8", textTransform: "uppercase" }}>
                                  REVENUE
                                </div>
                                <div style={{ fontSize: 15, fontWeight: 800, color: "#0f172a", marginTop: 2 }}>
                                  ₹{m.revenue}
                                </div>
                              </div>
                            </div>
                          </td>

                          {/* Col 4: STATUS (Pills matching screenshot) */}
                          <td style={{ padding: "20px 24px" }}>
                            <div>
                              {effStatus === "ACTIVE" && (
                                <div>
                                  <span
                                    style={{
                                      display: "inline-block",
                                      padding: "4px 12px",
                                      borderRadius: "8px",
                                      background: "#dcfce7",
                                      color: "#15803d",
                                      fontSize: 12,
                                      fontWeight: 800,
                                      letterSpacing: "0.04em",
                                    }}
                                  >
                                    ACTIVE
                                  </span>
                                  {expiryDisplay !== "N/A" && (
                                    <div style={{ fontSize: 11.5, color: "#64748b", marginTop: 4 }}>
                                      Exp: {expiryDisplay}
                                    </div>
                                  )}
                                </div>
                              )}

                              {effStatus === "TRIAL" && (
                                <div>
                                  <span
                                    style={{
                                      display: "inline-block",
                                      padding: "4px 12px",
                                      borderRadius: "8px",
                                      background: "#fef3c7",
                                      color: "#b45309",
                                      fontSize: 12,
                                      fontWeight: 800,
                                      letterSpacing: "0.04em",
                                    }}
                                  >
                                    TRIAL (7D)
                                  </span>
                                  <div style={{ fontSize: 11.5, color: "#64748b", marginTop: 4 }}>
                                    Exp: {expiryDisplay}
                                  </div>
                                </div>
                              )}

                              {effStatus === "MANUAL" && (
                                <span
                                  style={{
                                    display: "inline-block",
                                    padding: "4px 12px",
                                    borderRadius: "8px",
                                    background: "#ccfbf1",
                                    color: "#0f766e",
                                    fontSize: 12,
                                    fontWeight: 800,
                                    letterSpacing: "0.04em",
                                  }}
                                >
                                  MANUAL
                                </span>
                              )}

                              {effStatus === "PENDING" && (
                                <span
                                  style={{
                                    display: "inline-block",
                                    padding: "4px 12px",
                                    borderRadius: "8px",
                                    background: "#f1f5f9",
                                    color: "#475569",
                                    fontSize: 12,
                                    fontWeight: 800,
                                    letterSpacing: "0.04em",
                                  }}
                                >
                                  PENDING
                                </span>
                              )}

                              {effStatus === "EXPIRED" && (
                                <div>
                                  <span
                                    style={{
                                      display: "inline-block",
                                      padding: "4px 12px",
                                      borderRadius: "8px",
                                      background: "#fee2e2",
                                      color: "#b91c1c",
                                      fontSize: 12,
                                      fontWeight: 800,
                                      letterSpacing: "0.04em",
                                    }}
                                  >
                                    EXPIRED
                                  </span>
                                  <div style={{ fontSize: 11.5, color: "#ef4444", marginTop: 4 }}>
                                    Trial ended
                                  </div>
                                </div>
                              )}

                              {effStatus === "LOCKED" && (
                                <span
                                  style={{
                                    display: "inline-block",
                                    padding: "4px 12px",
                                    borderRadius: "8px",
                                    background: "#fecdd3",
                                    color: "#9f1239",
                                    fontSize: 12,
                                    fontWeight: 800,
                                    letterSpacing: "0.04em",
                                  }}
                                >
                                  LOCKED
                                </span>
                              )}
                            </div>
                          </td>

                          {/* Col 5: ACTIONS */}
                          <td style={{ padding: "20px 28px", textAlign: "right" }}>
                            <div style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>
                              {/* Outreach Button */}
                              <button
                                onClick={() => setSelectedUserForOutreach(u)}
                                style={{
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: 7,
                                  padding: "8px 16px",
                                  borderRadius: "10px",
                                  border: "1px solid #86efac",
                                  background: "#f0fdf4",
                                  color: "#16a34a",
                                  fontSize: 13,
                                  fontWeight: 700,
                                  cursor: "pointer",
                                  transition: "all 0.15s ease",
                                }}
                              >
                                <MessageSquare size={14} />
                                <span>Outreach</span>
                              </button>

                              {/* Details Button */}
                              <button
                                onClick={() => setSelectedUserForDetails(u)}
                                style={{
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: 6,
                                  padding: "8px 16px",
                                  borderRadius: "10px",
                                  border: "1px solid #cbd5e1",
                                  background: "#ffffff",
                                  color: "#334155",
                                  fontSize: 13,
                                  fontWeight: 600,
                                  cursor: "pointer",
                                  transition: "all 0.15s ease",
                                }}
                              >
                                <span>Details</span>
                                <ChevronRight size={15} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ════════ TAB 2: SUBSCRIPTION PLANS (SCREENSHOT 2 AESTHETIC) ════════ */}
        {activeTab === "plans" && (
          <div>
            {/* Crown Header matching Screenshot 2 */}
            <div style={{ display: "flex", alignItems: "center", gap: 16, marginBottom: 24 }}>
              <div
                style={{
                  width: 48,
                  height: 48,
                  borderRadius: 14,
                  background: "#ffe4e6",
                  color: "#f43f5e",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  boxShadow: "0 2px 8px rgba(244, 63, 94, 0.12)",
                  flexShrink: 0,
                }}
              >
                <Crown size={24} />
              </div>
              <div>
                <h2 style={{ fontSize: 22, fontWeight: 900, color: "#0f172a", margin: 0, letterSpacing: "-0.01em" }}>
                  Subscription Plans
                </h2>
                <p style={{ margin: "3px 0 0 0", fontSize: 13, color: "#64748b" }}>
                  Manage platform tiers and pricing options.
                </p>
              </div>
            </div>

            {/* Inline Create Plan Bar matching Screenshot 2 */}
            <div
              style={{
                background: "#ffffff",
                borderRadius: 20,
                border: "1px solid #f1f5f9",
                padding: "20px 24px",
                marginBottom: 28,
                boxShadow: "0 2px 10px rgba(0, 0, 0, 0.02)",
              }}
            >
              <div style={{ fontSize: 11, fontWeight: 800, color: "#0284c7", letterSpacing: "0.06em", marginBottom: 14, display: "flex", alignItems: "center", gap: 6 }}>
                <Plus size={14} /> CREATE NEW PLAN
              </div>

              <form onSubmit={handleInlineCreatePlan}>
                <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
                  {/* Plan Name */}
                  <div style={{ flex: "2 1 220px" }}>
                    <input
                      type="text"
                      required
                      placeholder="Plan Name (e.g. Premium)"
                      value={inlinePlanName}
                      onChange={(e) => setInlinePlanName(e.target.value)}
                      style={{
                        width: "100%",
                        padding: "12px 16px",
                        borderRadius: 12,
                        border: "1px solid #f1f5f9",
                        background: "#f8fafc",
                        fontSize: 14,
                        fontWeight: 500,
                        outline: "none",
                        color: "#0f172a",
                      }}
                    />
                  </div>

                  {/* Price */}
                  <div style={{ flex: "1 1 120px", position: "relative" }}>
                    <span style={{ position: "absolute", left: 14, top: "50%", transform: "translateY(-50%)", color: "#64748b", fontWeight: 700, fontSize: 14 }}>
                      ₹
                    </span>
                    <input
                      type="number"
                      min="0"
                      required
                      placeholder="0"
                      value={inlinePlanPrice}
                      onChange={(e) => setInlinePlanPrice(e.target.value)}
                      style={{
                        width: "100%",
                        padding: "12px 16px 12px 28px",
                        borderRadius: 12,
                        border: "1px solid #f1f5f9",
                        background: "#f8fafc",
                        fontSize: 14,
                        fontWeight: 600,
                        outline: "none",
                        color: "#0f172a",
                      }}
                    />
                  </div>

                  {/* Days */}
                  <div style={{ flex: "1 1 100px" }}>
                    <input
                      type="number"
                      min="1"
                      required
                      placeholder="30"
                      value={inlinePlanDays}
                      onChange={(e) => setInlinePlanDays(e.target.value)}
                      style={{
                        width: "100%",
                        padding: "12px 16px",
                        borderRadius: 12,
                        border: "1px solid #f1f5f9",
                        background: "#f8fafc",
                        fontSize: 14,
                        fontWeight: 600,
                        outline: "none",
                        color: "#0f172a",
                      }}
                    />
                  </div>

                  {/* Create Button in soft coral/pink gradient */}
                  <button
                    type="submit"
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 6,
                      padding: "12px 24px",
                      borderRadius: 12,
                      border: "none",
                      background: "linear-gradient(135deg, #fb7185 0%, #f43f5e 100%)",
                      color: "#ffffff",
                      fontSize: 14,
                      fontWeight: 700,
                      cursor: "pointer",
                      boxShadow: "0 4px 14px rgba(244, 63, 94, 0.25)",
                      transition: "transform 0.15s ease",
                    }}
                  >
                    <Plus size={16} />
                    <span>Create</span>
                  </button>
                </div>

                {/* Plan features toggle row (keeping plan features clean and accessible) */}
                <div style={{ marginTop: 14, paddingTop: 14, borderTop: "1px solid #f8fafc" }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
                    <span style={{ fontSize: 12, fontWeight: 700, color: "#64748b" }}>
                      Included Features ({inlinePlanFeatures.length}):
                    </span>
                    <span style={{ fontSize: 11, color: "#94a3b8" }}>
                      Click to toggle
                    </span>
                  </div>

                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                    {POPULAR_PLAN_FEATURES.map((feat) => {
                      const isSelected = inlinePlanFeatures.includes(feat);
                      return (
                        <button
                          type="button"
                          key={feat}
                          onClick={() => {
                            if (isSelected) {
                              setInlinePlanFeatures(inlinePlanFeatures.filter((f) => f !== feat));
                            } else {
                              setInlinePlanFeatures([...inlinePlanFeatures, feat]);
                            }
                          }}
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 5,
                            padding: "4px 10px",
                            borderRadius: 20,
                            fontSize: 11,
                            fontWeight: 600,
                            cursor: "pointer",
                            border: isSelected ? "1px solid #fda4af" : "1px solid #e2e8f0",
                            background: isSelected ? "#fff1f2" : "#f8fafc",
                            color: isSelected ? "#e11d48" : "#64748b",
                            transition: "all 0.15s ease",
                          }}
                        >
                          {isSelected ? <Check size={11} strokeWidth={3} /> : <Plus size={11} />}
                          <span>{feat}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </form>
            </div>

            {/* Grid of Minimalist Cards (Screenshot 2 style - Trial Plan Excluded) */}
            {(() => {
              const paidPlans = plansList.filter(
                (p) => p.price > 0 && !p.id.toLowerCase().includes("trial") && !p.name.toLowerCase().includes("trial")
              );

              if (paidPlans.length === 0) {
                return (
                  <div
                    style={{
                      background: "#ffffff",
                      borderRadius: 20,
                      border: "1px dashed #cbd5e1",
                      padding: "48px 24px",
                      textAlign: "center",
                    }}
                  >
                    <div style={{ width: 48, height: 48, borderRadius: 24, background: "#f1f5f9", display: "inline-flex", alignItems: "center", justifyContent: "center", color: "#64748b", marginBottom: 12 }}>
                      <IndianRupee size={22} />
                    </div>
                    <h3 style={{ fontSize: 16, fontWeight: 800, color: "#0f172a", margin: "0 0 6px 0" }}>
                      No Paid Subscription Plans
                    </h3>
                    <p style={{ fontSize: 13, color: "#64748b", maxWidth: 400, margin: "0 auto" }}>
                      Use the create bar above to add your first subscription tier (e.g. Pro ₹299 for 30 days).
                    </p>
                  </div>
                );
              }

              return (
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))",
                    gap: 22,
                  }}
                >
                  {paidPlans.map((plan) => {
                    const daysLabel = plan.interval === "YEARLY" ? "365 days" : plan.interval === "LIFETIME" ? "lifetime" : "30 days";
                    const isActive = plan.active !== false;

                    return (
                      <div
                        key={plan.id}
                        style={{
                          background: "#ffffff",
                          borderRadius: 22,
                          border: "1px solid #f1f5f9",
                          padding: 24,
                          display: "flex",
                          flexDirection: "column",
                          justifyContent: "space-between",
                          boxShadow: "0 2px 12px rgba(0, 0, 0, 0.02)",
                          position: "relative",
                          minHeight: 280,
                        }}
                      >
                        <div>
                          {/* Top Row: ACTIVE PLAN & Circular Action Buttons */}
                          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
                            <span
                              style={{
                                padding: "4px 10px",
                                borderRadius: 8,
                                background: isActive ? "#ecfdf5" : "#f1f5f9",
                                color: isActive ? "#10b981" : "#94a3b8",
                                fontSize: 10,
                                fontWeight: 800,
                                letterSpacing: "0.05em",
                              }}
                            >
                              {isActive ? "ACTIVE PLAN" : "INACTIVE"}
                            </span>

                            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                              {/* Edit button circle */}
                              <button
                                type="button"
                                onClick={() => openEditPlan(plan)}
                                title="Edit Plan"
                                style={{
                                  width: 32,
                                  height: 32,
                                  borderRadius: "50%",
                                  border: "1px solid #f1f5f9",
                                  background: "#f8fafc",
                                  color: "#64748b",
                                  display: "flex",
                                  alignItems: "center",
                                  justifyContent: "center",
                                  cursor: "pointer",
                                }}
                              >
                                <Edit size={13} />
                              </button>

                              {/* Delete button circle */}
                              <button
                                type="button"
                                onClick={() => handleDeletePlan(plan.id, plan.name)}
                                title="Delete Plan"
                                style={{
                                  width: 32,
                                  height: 32,
                                  borderRadius: "50%",
                                  border: "1px solid #fee2e2",
                                  background: "#fff1f2",
                                  color: "#f87171",
                                  display: "flex",
                                  alignItems: "center",
                                  justifyContent: "center",
                                  cursor: "pointer",
                                }}
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                          </div>

                          {/* Plan Name */}
                          <h3
                            style={{
                              fontSize: 20,
                              fontWeight: 900,
                              color: "#0f172a",
                              margin: "0 0 10px 0",
                              letterSpacing: "-0.01em",
                              textTransform: "uppercase",
                            }}
                          >
                            {plan.name}
                          </h3>

                          {/* Price row with cyan/blue currency */}
                          <div style={{ display: "flex", alignItems: "baseline", gap: 6, marginBottom: 16 }}>
                            <span
                              style={{
                                fontSize: 28,
                                fontWeight: 900,
                                color: "#0284c7",
                                letterSpacing: "-0.02em",
                              }}
                            >
                              ₹{plan.price}
                            </span>
                            <span style={{ fontSize: 13, color: "#64748b", fontWeight: 600 }}>
                              /{daysLabel}
                            </span>
                          </div>

                          {/* Features list (clean, preserved) */}
                          {plan.features && plan.features.length > 0 && (
                            <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 20 }}>
                              {plan.features.slice(0, 4).map((f, i) => (
                                <div key={i} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, color: "#475569" }}>
                                  <div
                                    style={{
                                      width: 15,
                                      height: 15,
                                      borderRadius: "50%",
                                      background: "#ecfdf5",
                                      color: "#10b981",
                                      display: "flex",
                                      alignItems: "center",
                                      justifyContent: "center",
                                      flexShrink: 0,
                                    }}
                                  >
                                    <Check size={10} strokeWidth={3} />
                                  </div>
                                  <span style={{ lineHeight: 1.3 }}>{f}</span>
                                </div>
                              ))}
                              {plan.features.length > 4 && (
                                <span style={{ fontSize: 11, color: "#94a3b8", marginLeft: 23 }}>
                                  +{plan.features.length - 4} more features
                                </span>
                              )}
                            </div>
                          )}
                        </div>

                        {/* Bottom Full-Width Pill Button */}
                        <button
                          type="button"
                          onClick={() => handleTogglePlanActive(plan)}
                          style={{
                            width: "100%",
                            padding: "10px",
                            borderRadius: 12,
                            border: "1px solid #f1f5f9",
                            background: "#f8fafc",
                            color: "#64748b",
                            fontSize: 13,
                            fontWeight: 700,
                            cursor: "pointer",
                            transition: "all 0.15s ease",
                          }}
                        >
                          {isActive ? "Deactivate Plan" : "Activate Plan"}
                        </button>
                      </div>
                    );
                  })}
                </div>
              );
            })()}
          </div>
        )}

        {/* ════════ TAB 3: EXPIRING SOON VIEW (APPLE / SOFT MODERN TABLE) ════════ */}
        {activeTab === "expiring" && (
          <div
            style={{
              background: "#ffffff",
              borderRadius: 16,
              border: "1px solid #f1f5f9",
              overflow: "hidden",
              boxShadow: "0 1px 3px rgba(15, 23, 42, 0.02)",
            }}
          >
            {/* Integrated Header Bar */}
            <div
              style={{
                padding: "16px 20px",
                borderBottom: "1px solid #f1f5f9",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                flexWrap: "wrap",
                gap: 12,
                background: "#ffffff",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <div
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: 10,
                    background: "#fffbeb",
                    border: "1px solid #fef3c7",
                    color: "#d97706",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <AlertTriangle size={17} />
                </div>
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <h2 style={{ fontSize: 17, fontWeight: 700, color: "#0f172a", margin: 0, letterSpacing: "-0.01em" }}>
                      Expiring Within 7 Days
                    </h2>
                    <span
                      style={{
                        fontSize: 11,
                        fontWeight: 600,
                        color: "#b45309",
                        background: "#fef3c7",
                        padding: "2px 7px",
                        borderRadius: 999,
                      }}
                    >
                      {filteredExpiringUsers.length}
                    </span>
                  </div>
                  <p style={{ margin: "2px 0 0 0", fontSize: 12.5, color: "#64748b" }}>
                    Accounts approaching trial end or renewal. Extend or renew with 1 click.
                  </p>
                </div>
              </div>

              {/* Search Bar */}
              <div style={{ position: "relative", minWidth: 260 }}>
                <Search
                  size={14}
                  style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", color: "#94a3b8" }}
                />
                <input
                  type="text"
                  value={expiringSearchQuery}
                  onChange={(e) => setExpiringSearchQuery(e.target.value)}
                  placeholder="Search user, email, shop..."
                  style={{
                    width: "100%",
                    padding: "8px 12px 8px 34px",
                    borderRadius: 9,
                    border: "1px solid #e2e8f0",
                    background: "#f8fafc",
                    fontSize: 12.5,
                    outline: "none",
                    color: "#0f172a",
                    transition: "all 0.15s ease",
                  }}
                  onFocus={(e) => {
                    e.target.style.background = "#ffffff";
                    e.target.style.borderColor = "#cbd5e1";
                  }}
                  onBlur={(e) => {
                    e.target.style.background = "#f8fafc";
                    e.target.style.borderColor = "#e2e8f0";
                  }}
                />
                {expiringSearchQuery && (
                  <button
                    type="button"
                    onClick={() => setExpiringSearchQuery("")}
                    style={{
                      position: "absolute",
                      right: 10,
                      top: "50%",
                      transform: "translateY(-50%)",
                      background: "none",
                      border: "none",
                      color: "#94a3b8",
                      cursor: "pointer",
                      padding: 2,
                    }}
                  >
                    <X size={13} />
                  </button>
                )}
              </div>
            </div>

            {/* Table or Empty State */}
            {filteredExpiringUsers.length === 0 ? (
              <div style={{ padding: "44px 20px", textAlign: "center", color: "#64748b" }}>
                <div
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: "50%",
                    background: "#f0fdf4",
                    color: "#16a34a",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    marginBottom: 10,
                  }}
                >
                  <CheckCircle2 size={22} />
                </div>
                <div style={{ fontSize: 15, fontWeight: 700, color: "#0f172a" }}>
                  {expiringSearchQuery ? "No matching expiring accounts" : "No accounts expiring soon"}
                </div>
                <div style={{ fontSize: 12.5, color: "#94a3b8", marginTop: 3 }}>
                  {expiringSearchQuery
                    ? "Try adjusting your search query."
                    : "All active subscriptions and trials are up to date!"}
                </div>
              </div>
            ) : (
              <div style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left" }}>
                  <thead>
                    <tr style={{ background: "#fafbfc", borderBottom: "1px solid #f1f5f9" }}>
                      <th style={{ padding: "12px 18px", fontSize: 11, fontWeight: 600, color: "#64748b", textTransform: "uppercase", letterSpacing: "0.04em" }}>
                        Name / Email
                      </th>
                      <th style={{ padding: "12px 18px", fontSize: 11, fontWeight: 600, color: "#64748b", textTransform: "uppercase", letterSpacing: "0.04em" }}>
                        Plan
                      </th>
                      <th style={{ padding: "12px 18px", fontSize: 11, fontWeight: 600, color: "#64748b", textTransform: "uppercase", letterSpacing: "0.04em" }}>
                        Status
                      </th>
                      <th style={{ padding: "12px 18px", fontSize: 11, fontWeight: 600, color: "#64748b", textTransform: "uppercase", letterSpacing: "0.04em" }}>
                        Expiry Date
                      </th>
                      <th style={{ padding: "12px 18px", fontSize: 11, fontWeight: 600, color: "#64748b", textTransform: "uppercase", letterSpacing: "0.04em" }}>
                        Days Left
                      </th>
                      <th style={{ padding: "12px 18px", fontSize: 11, fontWeight: 600, color: "#64748b", textTransform: "uppercase", letterSpacing: "0.04em", textAlign: "right" }}>
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredExpiringUsers.map((u) => {
                      const daysLeft = getDaysRemaining(u.subscriptionEndsAt || u.trialEndsAt);
                      const expiryDateStr = (() => {
                        try {
                          const d = new Date(u.subscriptionEndsAt || u.trialEndsAt || "");
                          return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
                        } catch {
                          return "N/A";
                        }
                      })();

                      return (
                        <tr
                          key={u.id}
                          style={{
                            borderBottom: "1px solid #f8fafc",
                            transition: "background 0.15s ease",
                          }}
                          onMouseEnter={(e) => {
                            (e.currentTarget as HTMLElement).style.background = "#fcfdfd";
                          }}
                          onMouseLeave={(e) => {
                            (e.currentTarget as HTMLElement).style.background = "transparent";
                          }}
                        >
                          {/* Col 1: Name / Email */}
                          <td style={{ padding: "14px 18px" }}>
                            <div style={{ fontSize: 13, fontWeight: 600, color: "#0f172a" }}>
                              {u.fullName}
                            </div>
                            <div style={{ fontSize: 12, color: "#64748b", marginTop: 1 }}>
                              {u.email}
                            </div>
                          </td>

                          {/* Col 2: Plan */}
                          <td style={{ padding: "14px 18px" }}>
                            <div style={{ fontSize: 13, fontWeight: 600, color: "#1e293b" }}>
                              {u.subscriptionPlanName || "7-Day Free Starter Trial"}
                            </div>
                          </td>

                          {/* Col 3: Status */}
                          <td style={{ padding: "14px 18px" }}>
                            <span
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 5,
                                padding: "3px 9px",
                                borderRadius: 999,
                                fontSize: 11,
                                fontWeight: 600,
                                background: "#f0fdf4",
                                color: "#16a34a",
                              }}
                            >
                              <span style={{ width: 5, height: 5, borderRadius: "50%", background: "#22c55e" }} />
                              <span>{u.subscriptionStatus || "TRIAL"}</span>
                            </span>
                          </td>

                          {/* Col 4: Expiry Date */}
                          <td style={{ padding: "14px 18px" }}>
                            <div style={{ fontSize: 13, color: "#0f172a", fontWeight: 500 }}>
                              {expiryDateStr}
                            </div>
                          </td>

                          {/* Col 5: Days Left */}
                          <td style={{ padding: "14px 18px" }}>
                            <div
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 5,
                                fontSize: 12,
                                fontWeight: 600,
                                color: daysLeft <= 2 ? "#b91c1c" : "#b45309",
                              }}
                            >
                              <AlertTriangle size={13} color={daysLeft <= 2 ? "#ef4444" : "#f59e0b"} />
                              <span>{daysLeft <= 0 ? "Expired" : `${daysLeft} days`}</span>
                            </div>
                          </td>

                          {/* Col 6: Actions (Simple with Renew button) */}
                          <td style={{ padding: "14px 18px", textAlign: "right" }}>
                            <div style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                              <button
                                type="button"
                                onClick={() => handleOpenRenewModal(u)}
                                title="Renew subscription or activate plan"
                                style={{
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: 5,
                                  padding: "6px 14px",
                                  borderRadius: 8,
                                  background: "#16a34a",
                                  color: "#ffffff",
                                  fontSize: 12,
                                  fontWeight: 600,
                                  border: "none",
                                  cursor: "pointer",
                                  boxShadow: "0 1px 3px rgba(22, 163, 74, 0.2)",
                                  transition: "all 0.15s ease",
                                }}
                                onMouseEnter={(e) => {
                                  (e.currentTarget as HTMLElement).style.background = "#15803d";
                                }}
                                onMouseLeave={(e) => {
                                  (e.currentTarget as HTMLElement).style.background = "#16a34a";
                                }}
                              >
                                <RefreshCw size={12} />
                                <span>Renew</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => setSelectedUserForOutreach(u)}
                                title="WhatsApp Outreach"
                                style={{
                                  width: 28,
                                  height: 28,
                                  borderRadius: 7,
                                  background: "#f8fafc",
                                  border: "1px solid #e2e8f0",
                                  color: "#64748b",
                                  display: "inline-flex",
                                  alignItems: "center",
                                  justifyContent: "center",
                                  cursor: "pointer",
                                  transition: "all 0.15s ease",
                                }}
                                onMouseEnter={(e) => {
                                  (e.currentTarget as HTMLElement).style.background = "#f0fdf4";
                                  (e.currentTarget as HTMLElement).style.color = "#16a34a";
                                  (e.currentTarget as HTMLElement).style.borderColor = "#bbf7d0";
                                }}
                                onMouseLeave={(e) => {
                                  (e.currentTarget as HTMLElement).style.background = "#f8fafc";
                                  (e.currentTarget as HTMLElement).style.color = "#64748b";
                                  (e.currentTarget as HTMLElement).style.borderColor = "#e2e8f0";
                                }}
                              >
                                <Smartphone size={13} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* ════════ TAB 4: CLINIC ANALYTICS ════════ */}
        {activeTab === "analytics" && (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: 20 }}>
            <div style={{ background: "#ffffff", borderRadius: "16px", padding: "24px", border: "1px solid #e2e8f0" }}>
              <div style={{ fontSize: 12, fontWeight: 800, color: "#64748b", textTransform: "uppercase" }}>Total Xerox Orders</div>
              <div style={{ fontSize: 32, fontWeight: 900, color: "#0f172a", marginTop: 6 }}>{orders.length}</div>
              <div style={{ fontSize: 12, color: "#10b981", marginTop: 4, fontWeight: 600 }}>Active cloud order stream</div>
            </div>
            <div style={{ background: "#ffffff", borderRadius: "16px", padding: "24px", border: "1px solid #e2e8f0" }}>
              <div style={{ fontSize: 12, fontWeight: 800, color: "#64748b", textTransform: "uppercase" }}>Gross Platform GMV</div>
              <div style={{ fontSize: 32, fontWeight: 900, color: "#0f172a", marginTop: 6 }}>
                ₹{orders.reduce((sum, o) => sum + (o.totalAmount || 0), 0)}
              </div>
              <div style={{ fontSize: 12, color: "#64748b", marginTop: 4 }}>Counter and UPI combined</div>
            </div>
            <div style={{ background: "#ffffff", borderRadius: "16px", padding: "24px", border: "1px solid #e2e8f0" }}>
              <div style={{ fontSize: 12, fontWeight: 800, color: "#64748b", textTransform: "uppercase" }}>Registered Xerox Centers</div>
              <div style={{ fontSize: 32, fontWeight: 900, color: "#0f172a", marginTop: 6 }}>{shopsList.length}</div>
              <div style={{ fontSize: 12, color: "#0284c7", marginTop: 4 }}>{shopsList.filter((s) => s.status === "ACTIVE").length} active live portals</div>
            </div>
          </div>
        )}

        {/* ════════ TAB: CLOUD STORAGE & RETENTION (ADMIN ONLY) ════════ */}
        {activeTab === "storage" && (
          <div style={{ background: "#ffffff", borderRadius: "18px", border: "1px solid #e2e8f0", padding: "28px" }}>
            <CloudStorageManager showToast={setToastMessage} />
          </div>
        )}

        {/* ════════ TAB: PLATFORM SETTINGS & CONFIGURATION (ADMIN ONLY) ════════ */}
        {activeTab === "settings" && (
          <PlatformSettingsManager showToast={setToastMessage} />
        )}

        {/* ════════ TAB: PAYMENTS CONTROL & SUBSCRIPTION LEDGER ════════ */}
        {activeTab === "payments" && (() => {
          const filteredPayments = subPaymentsList.filter((p) => {
            const q = paymentSearchQuery.toLowerCase().trim();
            const matchesQuery =
              !q ||
              p.shopName?.toLowerCase().includes(q) ||
              p.shopId?.toLowerCase().includes(q) ||
              p.userEmail?.toLowerCase().includes(q) ||
              p.userName?.toLowerCase().includes(q) ||
              p.planName?.toLowerCase().includes(q) ||
              p.referenceId?.toLowerCase().includes(q);

            const matchesMethod =
              paymentMethodFilter === "ALL" || p.paymentMethod === paymentMethodFilter;

            const matchesCycle =
              paymentCycleFilter === "ALL" || p.billingCycle === paymentCycleFilter;

            return matchesQuery && matchesMethod && matchesCycle;
          });

          const totalRevenue = subPaymentsList.reduce((sum, p) => sum + (p.amount || 0), 0);
          const upiPayments = subPaymentsList.filter((p) => p.paymentMethod === "UPI");
          const upiRevenue = upiPayments.reduce((sum, p) => sum + (p.amount || 0), 0);
          const cashPayments = subPaymentsList.filter((p) => p.paymentMethod === "CASH");
          const cashRevenue = cashPayments.reduce((sum, p) => sum + (p.amount || 0), 0);

          return (
            <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
              {/* Top Banner / Header (Apple / Soft Modern Style) */}
              <div
                style={{
                  background: "#ffffff",
                  borderRadius: 16,
                  border: "1px solid #f1f5f9",
                  padding: "18px 24px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  flexWrap: "wrap",
                  gap: 16,
                  boxShadow: "0 1px 3px rgba(15, 23, 42, 0.02)",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <div
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: 12,
                      background: "#f8fafc",
                      border: "1px solid #e2e8f0",
                      color: "#334155",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <CreditCard size={18} />
                  </div>
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <h2 style={{ fontSize: 18, fontWeight: 700, color: "#0f172a", margin: 0, letterSpacing: "-0.01em" }}>
                        Subscription Payments
                      </h2>
                      <span
                        style={{
                          fontSize: 11,
                          fontWeight: 600,
                          color: "#475569",
                          background: "#f1f5f9",
                          padding: "2px 8px",
                          borderRadius: 6,
                        }}
                      >
                        Ledger
                      </span>
                    </div>
                    <p style={{ fontSize: 13, color: "#64748b", margin: "2px 0 0" }}>
                      Verified activations, plan renewals, counter cash receipts & UPI references.
                    </p>
                  </div>
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <button
                    type="button"
                    onClick={() => {
                      reloadData();
                      showToast("Synchronized payments from Firestore!");
                    }}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 6,
                      padding: "8px 14px",
                      borderRadius: 10,
                      background: "#ffffff",
                      border: "1px solid #e2e8f0",
                      fontSize: 13,
                      fontWeight: 600,
                      color: "#475569",
                      cursor: "pointer",
                      transition: "all 0.15s ease",
                    }}
                  >
                    <RefreshCw size={13} />
                    <span>Sync</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveTab("users")}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 6,
                      padding: "8px 16px",
                      borderRadius: 10,
                      background: "#0f172a",
                      border: "1px solid #0f172a",
                      fontSize: 13,
                      fontWeight: 600,
                      color: "#ffffff",
                      cursor: "pointer",
                      transition: "all 0.15s ease",
                    }}
                  >
                    <Plus size={14} />
                    <span>Assign & Collect New</span>
                  </button>
                </div>
              </div>

              {/* 4 Compact Stat Cards (Apple Soft Modern Style) */}
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 12 }}>
                {/* Total Volume */}
                <div
                  style={{
                    background: "#ffffff",
                    borderRadius: 14,
                    border: "1px solid #f1f5f9",
                    padding: "16px 18px",
                    boxShadow: "0 1px 2px rgba(15, 23, 42, 0.02)",
                  }}
                >
                  <div style={{ fontSize: 12, fontWeight: 500, color: "#64748b" }}>
                    Total Collected
                  </div>
                  <div style={{ fontSize: 24, fontWeight: 700, color: "#0f172a", marginTop: 4, letterSpacing: "-0.02em" }}>
                    ₹{totalRevenue.toLocaleString("en-IN")}
                  </div>
                  <div style={{ fontSize: 12, color: "#16a34a", fontWeight: 500, marginTop: 4, display: "flex", alignItems: "center", gap: 5 }}>
                    <span style={{ width: 6, height: 6, borderRadius: "50%", background: "#22c55e" }} />
                    <span>{subPaymentsList.length} total payments</span>
                  </div>
                </div>

                {/* UPI Volume */}
                <div
                  style={{
                    background: "#ffffff",
                    borderRadius: 14,
                    border: "1px solid #f1f5f9",
                    padding: "16px 18px",
                    boxShadow: "0 1px 2px rgba(15, 23, 42, 0.02)",
                  }}
                >
                  <div style={{ fontSize: 12, fontWeight: 500, color: "#64748b" }}>
                    UPI Collections
                  </div>
                  <div style={{ fontSize: 24, fontWeight: 700, color: "#0f172a", marginTop: 4, letterSpacing: "-0.02em" }}>
                    ₹{upiRevenue.toLocaleString("en-IN")}
                  </div>
                  <div style={{ fontSize: 12, color: "#64748b", fontWeight: 500, marginTop: 4 }}>
                    {upiPayments.length} online transfers
                  </div>
                </div>

                {/* Cash Volume */}
                <div
                  style={{
                    background: "#ffffff",
                    borderRadius: 14,
                    border: "1px solid #f1f5f9",
                    padding: "16px 18px",
                    boxShadow: "0 1px 2px rgba(15, 23, 42, 0.02)",
                  }}
                >
                  <div style={{ fontSize: 12, fontWeight: 500, color: "#64748b" }}>
                    Cash Collected
                  </div>
                  <div style={{ fontSize: 24, fontWeight: 700, color: "#0f172a", marginTop: 4, letterSpacing: "-0.02em" }}>
                    ₹{cashRevenue.toLocaleString("en-IN")}
                  </div>
                  <div style={{ fontSize: 12, color: "#64748b", fontWeight: 500, marginTop: 4 }}>
                    {cashPayments.length} counter payments
                  </div>
                </div>

                {/* Average Ticket */}
                <div
                  style={{
                    background: "#ffffff",
                    borderRadius: 14,
                    border: "1px solid #f1f5f9",
                    padding: "16px 18px",
                    boxShadow: "0 1px 2px rgba(15, 23, 42, 0.02)",
                  }}
                >
                  <div style={{ fontSize: 12, fontWeight: 500, color: "#64748b" }}>
                    Avg. Subscription Value
                  </div>
                  <div style={{ fontSize: 24, fontWeight: 700, color: "#0f172a", marginTop: 4, letterSpacing: "-0.02em" }}>
                    ₹{subPaymentsList.length > 0 ? Math.round(totalRevenue / subPaymentsList.length).toLocaleString("en-IN") : "0"}
                  </div>
                  <div style={{ fontSize: 12, color: "#64748b", fontWeight: 500, marginTop: 4 }}>
                    Per shop activation
                  </div>
                </div>
              </div>

              {/* Unified Table Card with Integrated Search & Filter Header */}
              <div
                style={{
                  background: "#ffffff",
                  borderRadius: 16,
                  border: "1px solid #f1f5f9",
                  overflow: "hidden",
                  boxShadow: "0 1px 3px rgba(15, 23, 42, 0.02)",
                }}
              >
                {/* Integrated Search & Filter Header */}
                <div
                  style={{
                    padding: "14px 18px",
                    borderBottom: "1px solid #f1f5f9",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    flexWrap: "wrap",
                    gap: 12,
                    background: "#ffffff",
                  }}
                >
                  {/* Search Input */}
                  <div style={{ position: "relative", minWidth: 260, flex: 1 }}>
                    <Search
                      size={15}
                      style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", color: "#94a3b8" }}
                    />
                    <input
                      type="text"
                      value={paymentSearchQuery}
                      onChange={(e) => setPaymentSearchQuery(e.target.value)}
                      placeholder="Search shop, ID, owner, ref..."
                      style={{
                        width: "100%",
                        padding: "8px 12px 8px 34px",
                        borderRadius: 10,
                        border: "1px solid #e2e8f0",
                        background: "#f8fafc",
                        fontSize: 13,
                        outline: "none",
                        color: "#0f172a",
                        transition: "all 0.15s ease",
                      }}
                      onFocus={(e) => {
                        e.target.style.background = "#ffffff";
                        e.target.style.borderColor = "#cbd5e1";
                      }}
                      onBlur={(e) => {
                        e.target.style.background = "#f8fafc";
                        e.target.style.borderColor = "#e2e8f0";
                      }}
                    />
                    {paymentSearchQuery && (
                      <button
                        type="button"
                        onClick={() => setPaymentSearchQuery("")}
                        style={{
                          position: "absolute",
                          right: 10,
                          top: "50%",
                          transform: "translateY(-50%)",
                          background: "none",
                          border: "none",
                          color: "#94a3b8",
                          cursor: "pointer",
                          padding: 2,
                        }}
                      >
                        <X size={13} />
                      </button>
                    )}
                  </div>

                  {/* Filter Pills (Apple Segmented Style) */}
                  <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                    {/* Method Filter */}
                    <div style={{ display: "flex", background: "#f1f5f9", padding: 2.5, borderRadius: 9 }}>
                      {(["ALL", "UPI", "CASH"] as const).map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => setPaymentMethodFilter(m)}
                          style={{
                            padding: "5px 11px",
                            borderRadius: 7,
                            border: "none",
                            fontSize: 12,
                            fontWeight: paymentMethodFilter === m ? 600 : 500,
                            cursor: "pointer",
                            background: paymentMethodFilter === m ? "#ffffff" : "transparent",
                            color: paymentMethodFilter === m ? "#0f172a" : "#64748b",
                            boxShadow: paymentMethodFilter === m ? "0 1px 3px rgba(0,0,0,0.08)" : "none",
                            transition: "all 0.15s ease",
                          }}
                        >
                          {m === "ALL" ? "All Methods" : m}
                        </button>
                      ))}
                    </div>

                    {/* Cycle Filter */}
                    <div style={{ display: "flex", background: "#f1f5f9", padding: 2.5, borderRadius: 9 }}>
                      {(["ALL", "MONTHLY", "YEARLY"] as const).map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setPaymentCycleFilter(c)}
                          style={{
                            padding: "5px 11px",
                            borderRadius: 7,
                            border: "none",
                            fontSize: 12,
                            fontWeight: paymentCycleFilter === c ? 600 : 500,
                            cursor: "pointer",
                            background: paymentCycleFilter === c ? "#ffffff" : "transparent",
                            color: paymentCycleFilter === c ? "#0f172a" : "#64748b",
                            boxShadow: paymentCycleFilter === c ? "0 1px 3px rgba(0,0,0,0.08)" : "none",
                            transition: "all 0.15s ease",
                          }}
                        >
                          {c === "ALL" ? "All Cycles" : c.charAt(0) + c.slice(1).toLowerCase()}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Transactions Ledger Table */}
                {filteredPayments.length === 0 ? (
                  <div style={{ padding: "44px 20px", textAlign: "center" }}>
                    <div
                      style={{
                        width: 48,
                        height: 48,
                        borderRadius: "50%",
                        background: "#f8fafc",
                        color: "#94a3b8",
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        marginBottom: 12,
                        border: "1px solid #f1f5f9",
                      }}
                    >
                      <CreditCard size={22} />
                    </div>
                    <h3 style={{ fontSize: 15, fontWeight: 700, color: "#0f172a", margin: "0 0 4px" }}>
                      No payment records found
                    </h3>
                    <p style={{ fontSize: 13, color: "#64748b", maxWidth: 380, margin: "0 auto 16px" }}>
                      {paymentSearchQuery || paymentMethodFilter !== "ALL" || paymentCycleFilter !== "ALL"
                        ? "No payments match your active filters. Try resetting search or filter toggles."
                        : "No subscription payments recorded yet. Assign a plan to any Xerox shop to log details here."}
                    </p>
                    {(paymentSearchQuery || paymentMethodFilter !== "ALL" || paymentCycleFilter !== "ALL") && (
                      <button
                        type="button"
                        onClick={() => {
                          setPaymentSearchQuery("");
                          setPaymentMethodFilter("ALL");
                          setPaymentCycleFilter("ALL");
                        }}
                        style={{
                          padding: "6px 14px",
                          borderRadius: 8,
                          background: "#f1f5f9",
                          border: "none",
                          fontSize: 12,
                          fontWeight: 600,
                          color: "#475569",
                          cursor: "pointer",
                        }}
                      >
                        Reset Filters
                      </button>
                    )}
                  </div>
                ) : (
                  <div style={{ overflowX: "auto" }}>
                    <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left" }}>
                      <thead>
                        <tr style={{ background: "#fafbfc", borderBottom: "1px solid #f1f5f9" }}>
                          <th style={{ padding: "12px 18px", fontSize: 11, fontWeight: 600, color: "#64748b", textTransform: "uppercase", letterSpacing: "0.04em" }}>
                            Date
                          </th>
                          <th style={{ padding: "12px 18px", fontSize: 11, fontWeight: 600, color: "#64748b", textTransform: "uppercase", letterSpacing: "0.04em" }}>
                            Shop & ID
                          </th>
                          <th style={{ padding: "12px 18px", fontSize: 11, fontWeight: 600, color: "#64748b", textTransform: "uppercase", letterSpacing: "0.04em" }}>
                            Owner / User
                          </th>
                          <th style={{ padding: "12px 18px", fontSize: 11, fontWeight: 600, color: "#64748b", textTransform: "uppercase", letterSpacing: "0.04em" }}>
                            Plan
                          </th>
                          <th style={{ padding: "12px 18px", fontSize: 11, fontWeight: 600, color: "#64748b", textTransform: "uppercase", letterSpacing: "0.04em" }}>
                            Method & Reference
                          </th>
                          <th style={{ padding: "12px 18px", fontSize: 11, fontWeight: 600, color: "#64748b", textTransform: "uppercase", letterSpacing: "0.04em", textAlign: "right" }}>
                            Amount
                          </th>
                          <th style={{ padding: "12px 18px", fontSize: 11, fontWeight: 600, color: "#64748b", textTransform: "uppercase", letterSpacing: "0.04em", textAlign: "center" }}>
                            Status
                          </th>
                          <th style={{ padding: "12px 18px", fontSize: 11, fontWeight: 600, color: "#64748b", textTransform: "uppercase", letterSpacing: "0.04em", textAlign: "right" }}>
                            Actions
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredPayments.map((p) => {
                          const formattedDate = (() => {
                            try {
                              const d = new Date(p.paymentDate || p.createdAt);
                              return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
                            } catch {
                              return p.paymentDate || "N/A";
                            }
                          })();

                          const displayPlanName = (() => {
                            if (!p.planName) return "PRO";
                            if (p.planName.toLowerCase() === "pro") return "PRO";
                            return p.planName.split(" ").map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(" ");
                          })();

                          return (
                            <tr
                              key={p.id}
                              style={{
                                borderBottom: "1px solid #f8fafc",
                                transition: "background 0.15s ease",
                              }}
                              onMouseEnter={(e) => {
                                (e.currentTarget as HTMLElement).style.background = "#fcfdfd";
                              }}
                              onMouseLeave={(e) => {
                                (e.currentTarget as HTMLElement).style.background = "transparent";
                              }}
                            >
                              {/* Date */}
                              <td style={{ padding: "14px 18px", fontSize: 13, whiteSpace: "nowrap" }}>
                                <div style={{ fontWeight: 600, color: "#0f172a" }}>{formattedDate}</div>
                                <div style={{ fontSize: 11, color: "#94a3b8", fontFamily: "ui-monospace, monospace" }}>
                                  {p.id.slice(0, 12)}
                                </div>
                              </td>

                              {/* Shop Name & Shop ID (Cleaned up, no clunky box) */}
                              <td style={{ padding: "14px 18px" }}>
                                <div>
                                  <div style={{ fontSize: 13, fontWeight: 600, color: "#0f172a" }}>
                                    {p.shopName || "PrintFlow Shop"}
                                  </div>
                                  <div
                                    style={{
                                      fontSize: 11,
                                      color: "#64748b",
                                      fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
                                      marginTop: 2,
                                    }}
                                  >
                                    {p.shopId}
                                  </div>
                                </div>
                              </td>

                              {/* Owner */}
                              <td style={{ padding: "14px 18px" }}>
                                <div style={{ fontSize: 13, fontWeight: 600, color: "#0f172a" }}>
                                  {p.userName || "Shop Owner"}
                                </div>
                                <div style={{ fontSize: 12, color: "#64748b" }}>
                                  {p.userEmail}
                                </div>
                              </td>

                              {/* Plan & Cycle (Clean minimal tags) */}
                              <td style={{ padding: "14px 18px" }}>
                                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                                  <span style={{ fontSize: 13, fontWeight: 700, color: "#0f172a" }}>
                                    {displayPlanName}
                                  </span>
                                  <span
                                    style={{
                                      fontSize: 10,
                                      fontWeight: 600,
                                      padding: "2px 6px",
                                      borderRadius: 5,
                                      background: p.billingCycle === "YEARLY" ? "#eff6ff" : "#f1f5f9",
                                      color: p.billingCycle === "YEARLY" ? "#1d4ed8" : "#475569",
                                    }}
                                  >
                                    {p.billingCycle.toLowerCase()}
                                  </span>
                                </div>
                              </td>

                              {/* Method & Ref (Clean, easy-copy) */}
                              <td style={{ padding: "14px 18px" }}>
                                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                                  <span
                                    style={{
                                      fontSize: 11,
                                      fontWeight: 600,
                                      padding: "2px 7px",
                                      borderRadius: 6,
                                      background: p.paymentMethod === "UPI" ? "#eef2ff" : "#fef3c7",
                                      color: p.paymentMethod === "UPI" ? "#4338ca" : "#92400e",
                                    }}
                                  >
                                    {p.paymentMethod}
                                  </span>
                                  {p.referenceId ? (
                                    <button
                                      type="button"
                                      title="Click to copy Reference ID"
                                      onClick={() => {
                                        navigator.clipboard?.writeText(p.referenceId || "");
                                        showToast(`Copied Ref: ${p.referenceId}`);
                                      }}
                                      style={{
                                        fontSize: 11,
                                        fontFamily: "ui-monospace, monospace",
                                        color: "#475569",
                                        background: "transparent",
                                        border: "none",
                                        padding: "2px 4px",
                                        borderRadius: 4,
                                        cursor: "pointer",
                                        display: "inline-flex",
                                        alignItems: "center",
                                        gap: 4,
                                      }}
                                      onMouseEnter={(e) => {
                                        (e.currentTarget as HTMLElement).style.background = "#f1f5f9";
                                      }}
                                      onMouseLeave={(e) => {
                                        (e.currentTarget as HTMLElement).style.background = "transparent";
                                      }}
                                    >
                                      <span>Ref: {p.referenceId}</span>
                                      <Copy size={11} color="#94a3b8" />
                                    </button>
                                  ) : (
                                    <span style={{ fontSize: 11, color: "#94a3b8" }}>Direct entry</span>
                                  )}
                                </div>
                              </td>

                              {/* Amount */}
                              <td style={{ padding: "14px 18px", textAlign: "right" }}>
                                <div
                                  style={{
                                    fontSize: 14,
                                    fontWeight: 700,
                                    color: "#0f172a",
                                    fontVariantNumeric: "tabular-nums",
                                  }}
                                >
                                  ₹{p.amount.toLocaleString("en-IN")}
                                </div>
                              </td>

                              {/* Status */}
                              <td style={{ padding: "14px 18px", textAlign: "center" }}>
                                <span
                                  style={{
                                    display: "inline-flex",
                                    alignItems: "center",
                                    gap: 5,
                                    padding: "3px 9px",
                                    borderRadius: 999,
                                    fontSize: 11,
                                    fontWeight: 600,
                                    background: "#f0fdf4",
                                    color: "#15803d",
                                  }}
                                >
                                  <span style={{ width: 5, height: 5, borderRadius: "50%", background: "#22c55e" }} />
                                  <span>Paid</span>
                                </span>
                              </td>

                              {/* Quick Actions (Receipt & Copy) */}
                              <td style={{ padding: "14px 18px", textAlign: "right" }}>
                                <div style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                                  <button
                                    type="button"
                                    onClick={() => setSelectedPaymentForReceipt(p)}
                                    title="View verified receipt details"
                                    style={{
                                      display: "inline-flex",
                                      alignItems: "center",
                                      gap: 4,
                                      padding: "5px 9px",
                                      borderRadius: 7,
                                      background: "#f8fafc",
                                      border: "1px solid #e2e8f0",
                                      fontSize: 11,
                                      fontWeight: 600,
                                      color: "#334155",
                                      cursor: "pointer",
                                      transition: "all 0.15s ease",
                                    }}
                                    onMouseEnter={(e) => {
                                      (e.currentTarget as HTMLElement).style.background = "#ffffff";
                                      (e.currentTarget as HTMLElement).style.borderColor = "#cbd5e1";
                                    }}
                                    onMouseLeave={(e) => {
                                      (e.currentTarget as HTMLElement).style.background = "#f8fafc";
                                      (e.currentTarget as HTMLElement).style.borderColor = "#e2e8f0";
                                    }}
                                  >
                                    <FileText size={12} />
                                    <span>Receipt</span>
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => {
                                      const text = `PrintFlow Payment Receipt\nShop: ${p.shopName} (${p.shopId})\nAmount: ₹${p.amount}\nPlan: ${p.planName} (${p.billingCycle})\nMethod: ${p.paymentMethod}${p.referenceId ? `\nRef: ${p.referenceId}` : ""}\nDate: ${p.paymentDate}\nTxID: ${p.id}`;
                                      navigator.clipboard?.writeText(text);
                                      showToast("Copied payment details to clipboard!");
                                    }}
                                    title="Copy transaction summary"
                                    style={{
                                      width: 26,
                                      height: 26,
                                      borderRadius: 7,
                                      background: "#f8fafc",
                                      border: "1px solid #e2e8f0",
                                      display: "inline-flex",
                                      alignItems: "center",
                                      justifyContent: "center",
                                      color: "#64748b",
                                      cursor: "pointer",
                                    }}
                                    onMouseEnter={(e) => {
                                      (e.currentTarget as HTMLElement).style.background = "#ffffff";
                                      (e.currentTarget as HTMLElement).style.color = "#0f172a";
                                    }}
                                    onMouseLeave={(e) => {
                                      (e.currentTarget as HTMLElement).style.background = "#f8fafc";
                                      (e.currentTarget as HTMLElement).style.color = "#64748b";
                                    }}
                                  >
                                    <Copy size={12} />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          );
        })()}

        {/* ════════ TAB 5: ENGAGEMENT / CALENDAR / BROADCASTS (PLACEHOLDERS) ════════ */}
        {["engagement", "calendar", "broadcasts", "promos", "history", "support"].includes(activeTab) && (
          <div style={{ background: "#ffffff", borderRadius: "18px", border: "1px solid #e2e8f0", padding: "32px", textAlign: "center" }}>
            <div style={{ width: 56, height: 56, borderRadius: "16px", background: "#f0f9ff", color: "#0284c7", display: "inline-flex", alignItems: "center", justifyContent: "center", marginBottom: 16 }}>
              {activeTab === "calendar" ? <Calendar size={28} /> : activeTab === "broadcasts" ? <MessageSquare size={28} /> : <Settings size={28} />}
            </div>
            <h2 style={{ fontSize: 20, fontWeight: 900, margin: "0 0 8px 0" }}>
              {activeTab.charAt(0).toUpperCase() + activeTab.slice(1)} Control Module
            </h2>
            <p style={{ color: "#64748b", fontSize: 14, maxWidth: 480, margin: "0 auto 20px" }}>
              All settings and records for {activeTab} are live and synchronized with Firestore.
            </p>
            <button
              onClick={() => setActiveTab("users")}
              style={{
                padding: "10px 20px",
                borderRadius: "10px",
                background: "#0284c7",
                color: "white",
                fontSize: 13,
                fontWeight: 700,
                border: "none",
                cursor: "pointer",
              }}
            >
              Back to Users Directory
            </button>
          </div>
        )}
      </main>

      {/* ════════ DRAWER: USER DETAILS & SUBSCRIPTION MANAGEMENT (SLIDE-OVER) ════════ */}
      {selectedUserForDetails && !showAssignPlanModal && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(15, 23, 42, 0.45)",
            backdropFilter: "blur(4px)",
            zIndex: 100,
            display: "flex",
            justifyContent: "flex-end",
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelectedUserForDetails(null);
          }}
        >
          <div
            style={{
              background: "#ffffff",
              maxWidth: 500,
              width: "100%",
              height: "100%",
              boxShadow: "-12px 0 40px rgba(0, 0, 0, 0.15)",
              display: "flex",
              flexDirection: "column",
              overflowY: "auto",
              position: "relative",
            }}
          >
            {/* Header: User Name + Close button */}
            <div
              style={{
                padding: "24px 28px 16px 28px",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                position: "sticky",
                top: 0,
                background: "#ffffff",
                zIndex: 10,
              }}
            >
              <h2
                style={{
                  fontSize: 22,
                  fontWeight: 900,
                  color: "#0f172a",
                  margin: 0,
                  letterSpacing: "-0.02em",
                }}
              >
                {selectedUserForDetails.fullName}
              </h2>
              <button
                onClick={() => setSelectedUserForDetails(null)}
                style={{
                  background: "#f1f5f9",
                  border: "none",
                  borderRadius: "50%",
                  width: 34,
                  height: 34,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  cursor: "pointer",
                  color: "#64748b",
                  transition: "background 0.15s ease",
                }}
                title="Close"
              >
                <X size={17} />
              </button>
            </div>

            {/* Scrollable Body */}
            <div style={{ padding: "0 28px 32px 28px", display: "flex", flexDirection: "column", gap: 24 }}>
              {/* SECTION 1: CONTACT INFORMATION */}
              <div>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                    fontSize: 11,
                    fontWeight: 800,
                    color: "#94a3b8",
                    textTransform: "uppercase",
                    letterSpacing: "0.08em",
                    marginBottom: 10,
                  }}
                >
                  <Mail size={13} />
                  <span>Contact Information</span>
                </div>

                <div
                  style={{
                    background: "#f8fafc",
                    border: "1px solid #e2e8f0",
                    borderRadius: 16,
                    padding: "14px 18px",
                    display: "flex",
                    alignItems: "center",
                    gap: 14,
                  }}
                >
                  <div
                    style={{
                      width: 38,
                      height: 38,
                      borderRadius: 10,
                      background: "#ffffff",
                      border: "1px solid #e2e8f0",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      color: "#64748b",
                      flexShrink: 0,
                    }}
                  >
                    <Mail size={16} />
                  </div>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div
                      style={{
                        fontSize: 14,
                        fontWeight: 800,
                        color: "#0f172a",
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                      }}
                    >
                      {selectedUserForDetails.email}
                    </div>
                    {selectedUserForDetails.phone && (
                      <div style={{ fontSize: 12, color: "#64748b", marginTop: 2, display: "flex", alignItems: "center", gap: 4 }}>
                        <Phone size={11} />
                        <span>{selectedUserForDetails.phone}</span>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* SECTION 2: WHATSAPP OUTREACH */}
              <div>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                    fontSize: 11,
                    fontWeight: 800,
                    color: "#94a3b8",
                    textTransform: "uppercase",
                    letterSpacing: "0.08em",
                    marginBottom: 10,
                  }}
                >
                  <MessageSquare size={13} />
                  <span>WhatsApp Outreach</span>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                  {/* Card 1: Trial Expiring Reminder */}
                  <button
                    type="button"
                    onClick={() => {
                      const phone = selectedUserForDetails.phone ? selectedUserForDetails.phone.replace(/[^0-9]/g, "") : "";
                      const msg = `Hello ${selectedUserForDetails.fullName}, your PrintFlow trial is expiring soon! Renew today to keep your print shop running smoothly without interruptions: https://printflow.aeonslab.com`;
                      if (phone) {
                        const formatted = phone.length === 10 ? `91${phone}` : phone;
                        window.open(`https://wa.me/${formatted}?text=${encodeURIComponent(msg)}`, "_blank");
                      } else {
                        navigator.clipboard?.writeText(msg);
                        showToast(`Copied "Trial Expiring Reminder" message to clipboard!`);
                      }
                    }}
                    style={{
                      background: "#f8fafc",
                      border: "1px solid #e2e8f0",
                      borderRadius: 14,
                      padding: "14px 12px",
                      display: "flex",
                      alignItems: "flex-start",
                      gap: 10,
                      cursor: "pointer",
                      textAlign: "left",
                      transition: "all 0.15s ease",
                    }}
                  >
                    <span style={{ fontSize: 20 }}>⏰</span>
                    <div>
                      <div style={{ fontSize: 12, fontWeight: 700, color: "#0f172a", lineHeight: 1.25 }}>
                        Trial Expiring
                      </div>
                      <div style={{ fontSize: 12, fontWeight: 700, color: "#0f172a", lineHeight: 1.25 }}>
                        Reminder
                      </div>
                    </div>
                  </button>

                  {/* Card 2: Payment Approved Welcome */}
                  <button
                    type="button"
                    onClick={() => {
                      const phone = selectedUserForDetails.phone ? selectedUserForDetails.phone.replace(/[^0-9]/g, "") : "";
                      const msg = `Hello ${selectedUserForDetails.fullName}, your PrintFlow payment has been approved! You now have full unlimited access to your Xerox shop dashboard. Welcome aboard!`;
                      if (phone) {
                        const formatted = phone.length === 10 ? `91${phone}` : phone;
                        window.open(`https://wa.me/${formatted}?text=${encodeURIComponent(msg)}`, "_blank");
                      } else {
                        navigator.clipboard?.writeText(msg);
                        showToast(`Copied "Payment Approved Welcome" message to clipboard!`);
                      }
                    }}
                    style={{
                      background: "#f8fafc",
                      border: "1px solid #e2e8f0",
                      borderRadius: 14,
                      padding: "14px 12px",
                      display: "flex",
                      alignItems: "flex-start",
                      gap: 10,
                      cursor: "pointer",
                      textAlign: "left",
                      transition: "all 0.15s ease",
                    }}
                  >
                    <span style={{ fontSize: 20 }}>🎉</span>
                    <div>
                      <div style={{ fontSize: 12, fontWeight: 700, color: "#0f172a", lineHeight: 1.25 }}>
                        Payment Approved
                      </div>
                      <div style={{ fontSize: 12, fontWeight: 700, color: "#0f172a", lineHeight: 1.25 }}>
                        Welcome
                      </div>
                    </div>
                  </button>

                  {/* Card 3: Feature Release Announcement */}
                  <button
                    type="button"
                    onClick={() => {
                      const phone = selectedUserForDetails.phone ? selectedUserForDetails.phone.replace(/[^0-9]/g, "") : "";
                      const msg = `Hello ${selectedUserForDetails.fullName}, exciting updates on PrintFlow! We just launched new instant QR counter printing and express queue tools. Check your dashboard today: https://printflow.aeonslab.com`;
                      if (phone) {
                        const formatted = phone.length === 10 ? `91${phone}` : phone;
                        window.open(`https://wa.me/${formatted}?text=${encodeURIComponent(msg)}`, "_blank");
                      } else {
                        navigator.clipboard?.writeText(msg);
                        showToast(`Copied "Feature Release Announcement" message to clipboard!`);
                      }
                    }}
                    style={{
                      background: "#f8fafc",
                      border: "1px solid #e2e8f0",
                      borderRadius: 14,
                      padding: "14px 12px",
                      display: "flex",
                      alignItems: "flex-start",
                      gap: 10,
                      cursor: "pointer",
                      textAlign: "left",
                      transition: "all 0.15s ease",
                    }}
                  >
                    <span style={{ fontSize: 20 }}>✨</span>
                    <div>
                      <div style={{ fontSize: 12, fontWeight: 700, color: "#0f172a", lineHeight: 1.25 }}>
                        Feature Release
                      </div>
                      <div style={{ fontSize: 12, fontWeight: 700, color: "#0f172a", lineHeight: 1.25 }}>
                        Announcement
                      </div>
                    </div>
                  </button>

                  {/* Card 4: Inactivity Check-in */}
                  <button
                    type="button"
                    onClick={() => {
                      const phone = selectedUserForDetails.phone ? selectedUserForDetails.phone.replace(/[^0-9]/g, "") : "";
                      const msg = `Hello ${selectedUserForDetails.fullName}, we noticed your Xerox shop hasn't received prints recently. Do you need any help setting up your printer or customer QR counter posters? We're here to help!`;
                      if (phone) {
                        const formatted = phone.length === 10 ? `91${phone}` : phone;
                        window.open(`https://wa.me/${formatted}?text=${encodeURIComponent(msg)}`, "_blank");
                      } else {
                        navigator.clipboard?.writeText(msg);
                        showToast(`Copied "Inactivity Check-in" message to clipboard!`);
                      }
                    }}
                    style={{
                      background: "#f8fafc",
                      border: "1px solid #e2e8f0",
                      borderRadius: 14,
                      padding: "14px 12px",
                      display: "flex",
                      alignItems: "flex-start",
                      gap: 10,
                      cursor: "pointer",
                      textAlign: "left",
                      transition: "all 0.15s ease",
                    }}
                  >
                    <span style={{ fontSize: 20 }}>👋</span>
                    <div>
                      <div style={{ fontSize: 12, fontWeight: 700, color: "#0f172a", lineHeight: 1.25 }}>
                        Inactivity Check-in
                      </div>
                    </div>
                  </button>
                </div>
              </div>

              {/* SECTION 3: WORKSPACE (PRINT SHOP) */}
              <div>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                    fontSize: 11,
                    fontWeight: 800,
                    color: "#94a3b8",
                    textTransform: "uppercase",
                    letterSpacing: "0.08em",
                    marginBottom: 10,
                  }}
                >
                  <Store size={13} />
                  <span>Print Shop Workspace</span>
                </div>

                {(() => {
                  const shop = getUserShop(selectedUserForDetails);
                  const m = getUserMetrics(selectedUserForDetails);
                  const realShopId = shop?.id || selectedUserForDetails.printCenterId || `shop_${selectedUserForDetails.id.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 10)}`;

                  return (
                    <div
                      style={{
                        background: "#ffffff",
                        border: "1px solid #e2e8f0",
                        borderRadius: 16,
                        padding: "18px 20px",
                        boxShadow: "0 2px 8px -2px rgba(0, 0, 0, 0.04)",
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 14, flexWrap: "wrap" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <div style={{ width: 8, height: 8, borderRadius: "50%", background: "#0f172a" }} />
                          <span style={{ fontSize: 15, fontWeight: 800, color: "#0f172a" }}>
                            {shop?.name || `${selectedUserForDetails.fullName}'s Print Hub`}
                          </span>
                        </div>
                        <div
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 5,
                            background: "#f8fafc",
                            border: "1px solid #e2e8f0",
                            padding: "2px 7px",
                            borderRadius: 6,
                          }}
                        >
                          <span style={{ fontSize: 9, fontWeight: 700, color: "#64748b", textTransform: "uppercase", letterSpacing: "0.04em" }}>
                            Shop ID
                          </span>
                          <code style={{ fontSize: 11, fontWeight: 700, color: "#0f172a", fontFamily: "ui-monospace, monospace" }}>
                            {realShopId}
                          </code>
                        </div>
                      </div>

                      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10 }}>
                        <div style={{ background: "#f8fafc", borderRadius: 12, padding: "12px 6px", textAlign: "center", border: "1px solid #f1f5f9" }}>
                          <div style={{ fontSize: 20, fontWeight: 800, color: "#0f172a" }}>
                            {m.orderCount}
                          </div>
                          <div style={{ fontSize: 10, fontWeight: 700, color: "#64748b", textTransform: "uppercase", marginTop: 2 }}>
                            Total Orders
                          </div>
                        </div>

                        <div style={{ background: "#f8fafc", borderRadius: 12, padding: "12px 6px", textAlign: "center", border: "1px solid #f1f5f9" }}>
                          <div style={{ fontSize: 20, fontWeight: 800, color: "#0f172a" }}>
                            {m.pagesCount}
                          </div>
                          <div style={{ fontSize: 10, fontWeight: 700, color: "#64748b", textTransform: "uppercase", marginTop: 2 }}>
                            Pages Printed
                          </div>
                        </div>

                        <div style={{ background: "#f8fafc", borderRadius: 12, padding: "12px 6px", textAlign: "center", border: "1px solid #f1f5f9" }}>
                          <div style={{ fontSize: 20, fontWeight: 800, color: "#0f172a" }}>
                            {m.orderCount}
                          </div>
                          <div style={{ fontSize: 10, fontWeight: 700, color: "#64748b", textTransform: "uppercase", marginTop: 2 }}>
                            Invoices
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })()}
              </div>

              {/* SECTION 4: SUBSCRIPTION DETAILS (NAVY DARK CARD) */}
              <div>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                    fontSize: 11,
                    fontWeight: 800,
                    color: "#94a3b8",
                    textTransform: "uppercase",
                    letterSpacing: "0.08em",
                    marginBottom: 10,
                  }}
                >
                  <Shield size={13} />
                  <span>Subscription Details</span>
                </div>

                {(() => {
                  const plan = plansList.find((p) => p.id === selectedUserForDetails.subscriptionPlanId);
                  const effStatus = evaluateSubscriptionStatus({
                    subscriptionStatus: selectedUserForDetails.subscriptionStatus,
                    trialEndsAt: selectedUserForDetails.trialEndsAt,
                    subscriptionEndsAt: selectedUserForDetails.subscriptionEndsAt,
                  });

                  let planTitle = "PRO (Monthly)";
                  let intervalBadge = "monthly";

                  if (effStatus === "TRIAL") {
                    planTitle = "Trial (7 Days)";
                    intervalBadge = "trial";
                  } else if (plan) {
                    planTitle = plan.name;
                    intervalBadge = plan.interval.toLowerCase();
                  } else if (selectedUserForDetails.subscriptionPlanName) {
                    planTitle = selectedUserForDetails.subscriptionPlanName;
                  }

                  const expiryIso = selectedUserForDetails.subscriptionEndsAt || selectedUserForDetails.trialEndsAt;
                  let formattedDate = "15 Oct 2026";
                  if (expiryIso) {
                    try {
                      const d = new Date(expiryIso);
                      if (!isNaN(d.getTime())) {
                        formattedDate = d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
                      }
                    } catch {}
                  }

                  return (
                    <div
                      style={{
                        background: "linear-gradient(135deg, #0c1527 0%, #111d38 100%)",
                        borderRadius: 20,
                        padding: "22px 24px",
                        color: "#ffffff",
                        boxShadow: "0 10px 25px -5px rgba(12, 21, 39, 0.4)",
                        position: "relative",
                        overflow: "hidden",
                      }}
                    >
                      {/* Subtle circular ambient backdrop */}
                      <div
                        style={{
                          position: "absolute",
                          right: -30,
                          top: -30,
                          width: 130,
                          height: 130,
                          borderRadius: "50%",
                          background: "rgba(56, 189, 248, 0.08)",
                          pointerEvents: "none",
                        }}
                      />

                      <div style={{ fontSize: 10, fontWeight: 800, color: "#94a3b8", textTransform: "uppercase", letterSpacing: "0.08em" }}>
                        CURRENT PLAN
                      </div>

                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 4 }}>
                        <div style={{ fontSize: 20, fontWeight: 900, color: "#ffffff", letterSpacing: "-0.01em" }}>
                          {planTitle}
                        </div>
                        <div
                          style={{
                            background: "rgba(255, 255, 255, 0.12)",
                            border: "1px solid rgba(255, 255, 255, 0.12)",
                            padding: "3px 12px",
                            borderRadius: 100,
                            fontSize: 11,
                            fontWeight: 700,
                            color: "#cbd5e1",
                            textTransform: "lowercase",
                          }}
                        >
                          {intervalBadge}
                        </div>
                      </div>

                      <div
                        style={{
                          borderTop: "1px solid rgba(255, 255, 255, 0.09)",
                          marginTop: 18,
                          paddingTop: 14,
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                        }}
                      >
                        <div style={{ fontSize: 13, color: "#cbd5e1", fontWeight: 600 }}>
                          Valid Until
                        </div>
                        <div style={{ fontSize: 14, fontWeight: 900, color: "#38bdf8" }}>
                          {formattedDate}
                        </div>
                      </div>
                    </div>
                  );
                })()}
              </div>

              {/* SECTION 5: QUICK ACTIONS */}
              <div>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                    fontSize: 11,
                    fontWeight: 800,
                    color: "#94a3b8",
                    textTransform: "uppercase",
                    letterSpacing: "0.08em",
                    marginBottom: 12,
                  }}
                >
                  <Zap size={13} />
                  <span>Quick Actions</span>
                </div>

                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  {/* Action 1: Assign / Renew Plan Manually */}
                  <button
                    type="button"
                    onClick={() => {
                      const userToAssign = selectedUserForDetails;
                      setSelectedUserForDetails(null);
                      setAssignPlanUser(userToAssign);
                      const paidOnly = plansList.filter((p) => p.price > 0 && !p.id.toLowerCase().includes("trial") && !p.name.toLowerCase().includes("trial"));
                      const initialPlan = paidOnly.find((p) => p.id === userToAssign.subscriptionPlanId) || paidOnly[0] || plansList[0];
                      const initialPlanId = initialPlan ? initialPlan.id : "plan_pro_monthly";
                      setAssignPlanId(initialPlanId);
                      setAssignBillingCycle("MONTHLY");
                      setAssignPaymentAmount(initialPlan ? initialPlan.price : 299);
                      setAssignPaymentDate(new Date().toISOString().split("T")[0]);
                      setAssignPaymentRef("");
                      setShowAssignPlanModal(true);
                    }}
                    style={{
                      width: "100%",
                      padding: "14px 20px",
                      borderRadius: 14,
                      background: "#0284c7",
                      color: "#ffffff",
                      fontSize: 14,
                      fontWeight: 800,
                      border: "none",
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 8,
                      boxShadow: "0 6px 20px -3px rgba(2, 132, 199, 0.4)",
                      transition: "all 0.15s ease",
                    }}
                  >
                    <Zap size={16} fill="white" />
                    <span>Assign / Renew Plan Manually</span>
                  </button>

                  {/* Action 2: Deactivate Current Plan */}
                  <button
                    type="button"
                    onClick={async () => {
                      if (!window.confirm(`Deactivate active plan for "${selectedUserForDetails.fullName}"? Their account will be set to EXPIRED immediately.`)) {
                        return;
                      }
                      const nowIso = new Date().toISOString();
                      await handleUpdateUserSubscription(
                        selectedUserForDetails,
                        "EXPIRED",
                        selectedUserForDetails.subscriptionPlanId || "plan_trial_7d",
                        nowIso,
                        "Plan deactivated by Admin"
                      );
                      showToast(`Plan deactivated for ${selectedUserForDetails.fullName}`);
                    }}
                    style={{
                      width: "100%",
                      padding: "13px 20px",
                      borderRadius: 14,
                      background: "#f0f9ff",
                      border: "1.5px solid #bae6fd",
                      color: "#0369a1",
                      fontSize: 14,
                      fontWeight: 800,
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 8,
                      transition: "all 0.15s ease",
                    }}
                  >
                    <X size={16} strokeWidth={2.5} />
                    <span>Deactivate Current Plan</span>
                  </button>

                  {/* Action 3: Lock / Unlock Account Access */}
                  {selectedUserForDetails.subscriptionStatus === "LOCKED" ? (
                    <button
                      type="button"
                      onClick={async () => {
                        if (!window.confirm(`Unlock account access for "${selectedUserForDetails.fullName}"?`)) return;
                        const expiry = selectedUserForDetails.subscriptionEndsAt || new Date(Date.now() + 30 * 86400000).toISOString();
                        await handleUpdateUserSubscription(
                          selectedUserForDetails,
                          "ACTIVE",
                          selectedUserForDetails.subscriptionPlanId || "plan_pro_monthly",
                          expiry,
                          "Account unlocked by Admin"
                        );
                        showToast(`Unlocked access for ${selectedUserForDetails.fullName}`);
                      }}
                      style={{
                        width: "100%",
                        padding: "13px 20px",
                        borderRadius: 14,
                        background: "#ecfdf5",
                        border: "1.5px solid #a7f3d0",
                        color: "#047857",
                        fontSize: 14,
                        fontWeight: 800,
                        cursor: "pointer",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: 8,
                        transition: "all 0.15s ease",
                      }}
                    >
                      <Unlock size={16} />
                      <span>Unlock Account Access</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={async () => {
                        if (!window.confirm(`Lock account access for "${selectedUserForDetails.fullName}"? They will be unable to access their print shop.`)) return;
                        const expiry = selectedUserForDetails.subscriptionEndsAt || new Date().toISOString();
                        await handleUpdateUserSubscription(
                          selectedUserForDetails,
                          "LOCKED",
                          selectedUserForDetails.subscriptionPlanId || "plan_trial_7d",
                          expiry,
                          "Account locked by Admin"
                        );
                        showToast(`Locked account for ${selectedUserForDetails.fullName}`);
                      }}
                      style={{
                        width: "100%",
                        padding: "13px 20px",
                        borderRadius: 14,
                        background: "#fff1f2",
                        border: "1px solid #ffe4e6",
                        color: "#be123c",
                        fontSize: 14,
                        fontWeight: 800,
                        cursor: "pointer",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: 8,
                        transition: "all 0.15s ease",
                      }}
                    >
                      <Lock size={16} />
                      <span>Lock Account Access</span>
                    </button>
                  )}

                  {/* Action 4: Delete User & Shop Data */}
                  <button
                    type="button"
                    onClick={() => handleDeleteUser(selectedUserForDetails.id, selectedUserForDetails.fullName)}
                    style={{
                      width: "100%",
                      padding: "13px 20px",
                      borderRadius: 14,
                      background: "#ffffff",
                      border: "1.5px solid #fecaca",
                      color: "#dc2626",
                      fontSize: 14,
                      fontWeight: 800,
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 8,
                      transition: "all 0.15s ease",
                    }}
                  >
                    <Trash2 size={16} />
                    <span>Delete User & Shop Data</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ════════ MODAL: ASSIGN PLAN & PAY (SCREENSHOT 2 AESTHETIC) ════════ */}
      {showAssignPlanModal && (assignPlanUser || selectedUserForDetails) && (() => {
        const targetUser = (assignPlanUser || selectedUserForDetails)!;
        const closeAssignModal = () => {
          setShowAssignPlanModal(false);
          setAssignPlanUser(null);
        };

        return (
          <div
            style={{
              position: "fixed",
              inset: 0,
              background: "rgba(15, 23, 42, 0.55)",
              backdropFilter: "blur(8px)",
              zIndex: 110,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              padding: 20,
            }}
            onClick={(e) => {
              if (e.target === e.currentTarget) closeAssignModal();
            }}
          >
            <div
              style={{
                background: "#ffffff",
                borderRadius: 24,
                maxWidth: 480,
                width: "100%",
                boxShadow: "0 25px 60px -12px rgba(15, 23, 42, 0.25), 0 0 0 1px rgba(15, 23, 42, 0.05)",
                overflow: "hidden",
              }}
            >
              {/* Modal Header */}
              <div style={{ padding: "20px 24px", borderBottom: "1px solid #f1f5f9", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <div style={{ width: 34, height: 34, borderRadius: 10, background: "#f8fafc", color: "#0f172a", display: "flex", alignItems: "center", justifyContent: "center", border: "1px solid #e2e8f0" }}>
                    <CreditCard size={18} />
                  </div>
                  <h3 style={{ fontSize: 17, fontWeight: 800, margin: 0, color: "#0f172a" }}>
                    Assign Plan & Pay
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={closeAssignModal}
                  style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: "50%", width: 30, height: 30, display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", color: "#64748b" }}
                >
                  <X size={15} />
                </button>
              </div>

              {/* Modal Content */}
              <div style={{ padding: "20px 24px" }}>
                {/* Shop & User Info Banner with Real Firebase Shop ID */}
                {(() => {
                  const userShop = getUserShop(targetUser) || shopsList.find((s) => s.ownerId === targetUser.id || s.id === targetUser.printCenterId);
                  const realShopId = userShop?.id || targetUser.printCenterId || `shop_${targetUser.id.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 10)}`;
                  const realShopName = userShop?.name || `${targetUser.fullName}'s Print Hub`;

                  return (
                    <div
                      style={{
                        background: "#f8fafc",
                        borderRadius: 14,
                        border: "1px solid #e2e8f0",
                        padding: "14px 16px",
                        display: "flex",
                        alignItems: "center",
                        gap: 14,
                        marginBottom: 18,
                      }}
                    >
                      <div
                        style={{
                          width: 40,
                          height: 40,
                          borderRadius: 10,
                          background: "#0f172a",
                          color: "#ffffff",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          flexShrink: 0,
                          boxShadow: "0 2px 6px rgba(15, 23, 42, 0.12)",
                        }}
                      >
                        <Store size={18} strokeWidth={2.2} />
                      </div>
                      <div style={{ overflow: "hidden", flex: 1 }}>
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                          <span style={{ fontSize: 14, fontWeight: 800, color: "#0f172a" }}>
                            {realShopName}
                          </span>
                          <div
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 5,
                              background: "#ffffff",
                              border: "1px solid #cbd5e1",
                              padding: "2px 8px",
                              borderRadius: 6,
                              boxShadow: "0 1px 2px rgba(0,0,0,0.03)",
                            }}
                          >
                            <span style={{ fontSize: 9, fontWeight: 700, color: "#64748b", textTransform: "uppercase", letterSpacing: "0.04em" }}>
                              Shop ID
                            </span>
                            <code
                              style={{
                                fontSize: 11,
                                fontWeight: 800,
                                color: "#0f172a",
                                fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
                              }}
                            >
                              {realShopId}
                            </code>
                          </div>
                        </div>
                        <div style={{ fontSize: 11, color: "#64748b", marginTop: 3 }}>
                          Owner: {targetUser.fullName || "Owner"} ({targetUser.email})
                        </div>
                      </div>
                    </div>
                  );
                })()}

              {/* Select Plan Dropdown */}
              {(() => {
                const paidPlans = plansList.filter(
                  (p) => p.price > 0 && !p.id.toLowerCase().includes("trial") && !p.name.toLowerCase().includes("trial")
                );
                const currentPlan = paidPlans.find((p) => p.id === assignPlanId) || paidPlans[0] || plansList[0];
                
                // Match configured yearly plan if one exists in plansList
                const configuredYearlyPlan = plansList.find(
                  (p) => p.interval === "YEARLY" && p.price > 0 && !p.id.toLowerCase().includes("trial")
                );

                const monthlyPrice = currentPlan
                  ? (currentPlan.interval === "YEARLY" ? Math.round(currentPlan.price / 12) : currentPlan.price)
                  : 499;

                // Full 12 months or match configured yearly plan (e.g. ₹4,999)
                const yearlyPrice = currentPlan
                  ? (currentPlan.interval === "YEARLY"
                      ? currentPlan.price
                      : (configuredYearlyPlan ? configuredYearlyPlan.price : currentPlan.price * 12))
                  : 4999;

                return (
                  <>
                    <div style={{ marginBottom: 16 }}>
                      <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#475569", marginBottom: 6 }}>
                        Select Plan
                      </label>
                      <select
                        value={assignPlanId}
                        onChange={(e) => {
                          const newId = e.target.value;
                          setAssignPlanId(newId);
                          const p = paidPlans.find((x) => x.id === newId);
                          if (p) {
                            const newYearly = p.interval === "YEARLY" ? p.price : (configuredYearlyPlan ? configuredYearlyPlan.price : p.price * 12);
                            const newMonthly = p.interval === "YEARLY" ? Math.round(p.price / 12) : p.price;
                            setAssignPaymentAmount(assignBillingCycle === "YEARLY" ? newYearly : newMonthly);
                          }
                        }}
                        style={{
                          width: "100%",
                          padding: "11px 14px",
                          borderRadius: 12,
                          border: "1.5px solid #e2e8f0",
                          background: "#ffffff",
                          fontSize: 13,
                          fontWeight: 600,
                          color: "#0f172a",
                          outline: "none",
                        }}
                      >
                        {paidPlans.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name.toUpperCase()} — ₹{p.price} ({p.interval.toLowerCase()})
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Billing Cycle Segmented Cards matching Stripe/Linear Aesthetic */}
                    <div style={{ marginBottom: 18 }}>
                      <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#475569", marginBottom: 6 }}>
                        Billing Cycle
                      </label>
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                        {/* Monthly Option */}
                        <div
                          onClick={() => {
                            setAssignBillingCycle("MONTHLY");
                            setAssignPaymentAmount(monthlyPrice);
                          }}
                          style={{
                            padding: "14px 12px",
                            borderRadius: 12,
                            border: assignBillingCycle === "MONTHLY" ? "2px solid #0f172a" : "1px solid #e2e8f0",
                            background: assignBillingCycle === "MONTHLY" ? "#ffffff" : "#f8fafc",
                            boxShadow: assignBillingCycle === "MONTHLY" ? "0 4px 12px rgba(15, 23, 42, 0.08)" : "none",
                            cursor: "pointer",
                            textAlign: "center",
                            transition: "all 0.15s ease",
                          }}
                        >
                          <div style={{ fontSize: 13, fontWeight: 800, color: "#0f172a" }}>
                            Monthly
                          </div>
                          <div style={{ fontSize: 15, color: "#0f172a", marginTop: 2, fontWeight: 900 }}>
                            ₹{monthlyPrice}
                          </div>
                          <div style={{ fontSize: 11, color: "#64748b", marginTop: 1 }}>
                            per month
                          </div>
                        </div>

                        {/* Yearly Option */}
                        <div
                          onClick={() => {
                            setAssignBillingCycle("YEARLY");
                            setAssignPaymentAmount(yearlyPrice);
                          }}
                          style={{
                            padding: "14px 12px",
                            borderRadius: 12,
                            border: assignBillingCycle === "YEARLY" ? "2px solid #0f172a" : "1px solid #e2e8f0",
                            background: assignBillingCycle === "YEARLY" ? "#ffffff" : "#f8fafc",
                            boxShadow: assignBillingCycle === "YEARLY" ? "0 4px 12px rgba(15, 23, 42, 0.08)" : "none",
                            cursor: "pointer",
                            textAlign: "center",
                            transition: "all 0.15s ease",
                          }}
                        >
                          <div style={{ fontSize: 13, fontWeight: 800, color: "#0f172a" }}>
                            Yearly
                          </div>
                          <div style={{ fontSize: 15, color: "#0f172a", marginTop: 2, fontWeight: 900 }}>
                            ₹{yearlyPrice}
                          </div>
                          <div style={{ fontSize: 11, color: "#64748b", marginTop: 1 }}>
                            {configuredYearlyPlan && currentPlan.interval !== "YEARLY" ? `Annual Plan` : `12 Months`}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Payment Details Section matching Screenshot 2 */}
                    <div style={{ marginBottom: 20 }}>
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
                        <label style={{ fontSize: 12, fontWeight: 700, color: "#475569" }}>
                          Payment Details
                        </label>
                        <span style={{ fontSize: 10, fontWeight: 700, color: "#64748b", background: "#f1f5f9", padding: "2px 8px", borderRadius: 8 }}>
                          Optional
                        </span>
                      </div>

                      {/* Payment Method Segmented Pill (UPI / Cash) */}
                      <div
                        style={{
                          display: "flex",
                          background: "#f1f5f9",
                          padding: 4,
                          borderRadius: 12,
                          gap: 4,
                          border: "1px solid #e2e8f0",
                          marginBottom: 12,
                        }}
                      >
                        <button
                          type="button"
                          onClick={() => setAssignPaymentMethod("UPI")}
                          style={{
                            flex: 1,
                            padding: "8px",
                            borderRadius: 9,
                            border: "none",
                            fontSize: 12,
                            fontWeight: 700,
                            cursor: "pointer",
                            background: assignPaymentMethod === "UPI" ? "#ffffff" : "transparent",
                            color: assignPaymentMethod === "UPI" ? "#0f172a" : "#64748b",
                            boxShadow: assignPaymentMethod === "UPI" ? "0 2px 6px rgba(0,0,0,0.06)" : "none",
                            transition: "all 0.15s ease",
                          }}
                        >
                          UPI
                        </button>
                        <button
                          type="button"
                          onClick={() => setAssignPaymentMethod("CASH")}
                          style={{
                            flex: 1,
                            padding: "8px",
                            borderRadius: 9,
                            border: "none",
                            fontSize: 12,
                            fontWeight: 700,
                            cursor: "pointer",
                            background: assignPaymentMethod === "CASH" ? "#ffffff" : "transparent",
                            color: assignPaymentMethod === "CASH" ? "#0f172a" : "#64748b",
                            boxShadow: assignPaymentMethod === "CASH" ? "0 2px 6px rgba(0,0,0,0.06)" : "none",
                            transition: "all 0.15s ease",
                          }}
                        >
                          Cash
                        </button>
                      </div>

                      {/* Amount & Date (2 Columns) */}
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 10 }}>
                        <div>
                          <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#64748b", marginBottom: 4 }}>
                            Amount (₹)
                          </label>
                          <input
                            type="number"
                            min="0"
                            value={assignPaymentAmount}
                            onChange={(e) => setAssignPaymentAmount(Number(e.target.value))}
                            style={{
                              width: "100%",
                              padding: "10px 12px",
                              borderRadius: 10,
                              border: "1px solid #e2e8f0",
                              background: "#ffffff",
                              fontSize: 13,
                              fontWeight: 700,
                              color: "#0f172a",
                              outline: "none",
                            }}
                          />
                        </div>

                        <div>
                          <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#64748b", marginBottom: 4 }}>
                            Date
                          </label>
                          <input
                            type="date"
                            value={assignPaymentDate}
                            onChange={(e) => setAssignPaymentDate(e.target.value)}
                            style={{
                              width: "100%",
                              padding: "9px 12px",
                              borderRadius: 10,
                              border: "1px solid #e2e8f0",
                              background: "#ffffff",
                              fontSize: 13,
                              color: "#0f172a",
                              outline: "none",
                            }}
                          />
                        </div>
                      </div>

                      {/* Reference ID / Remark input */}
                      <div>
                        <input
                          type="text"
                          placeholder={assignPaymentMethod === "UPI" ? "UPI Reference ID (e.g. 1234567890)" : "Cash notes / remarks (e.g. Paid at counter)"}
                          value={assignPaymentRef}
                          onChange={(e) => setAssignPaymentRef(e.target.value)}
                          style={{
                            width: "100%",
                            padding: "10px 12px",
                            borderRadius: 10,
                            border: "1px solid #e2e8f0",
                            background: "#ffffff",
                            fontSize: 12,
                            color: "#0f172a",
                            outline: "none",
                          }}
                        />
                      </div>
                    </div>

                      {/* Action Buttons matching Screenshot 2 */}
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 10, paddingTop: 14, borderTop: "1px solid #f1f5f9" }}>
                        <button
                          type="button"
                          onClick={closeAssignModal}
                          style={{
                            padding: "10px 18px",
                            borderRadius: 10,
                            background: "#ffffff",
                            border: "1px solid #e2e8f0",
                            color: "#475569",
                            fontSize: 13,
                            fontWeight: 700,
                            cursor: "pointer",
                          }}
                        >
                          Cancel
                        </button>

                        <button
                          type="button"
                          onClick={async () => {
                            const durationDays = assignBillingCycle === "YEARLY" ? 365 : 30;
                            const currentExp = targetUser.subscriptionEndsAt || targetUser.trialEndsAt;
                            const baseDate = currentExp && new Date(currentExp) > new Date() ? new Date(currentExp) : new Date();
                            baseDate.setDate(baseDate.getDate() + durationDays);
                            const targetIso = baseDate.toISOString();

                            const note = `Plan assigned: ${currentPlan?.name || "Plan"} (${assignBillingCycle}) via ${assignPaymentMethod}${
                              assignPaymentRef ? ` [Ref: ${assignPaymentRef}]` : ""
                            } (₹${assignPaymentAmount}) on ${assignPaymentDate}`;

                            await handleUpdateUserSubscription(
                              targetUser,
                              "ACTIVE",
                              assignPlanId,
                              targetIso,
                              note
                            );

                            // Record payment transaction into Payments Ledger
                            const userShop = getUserShop(targetUser) || shopsList.find((s) => s.ownerId === targetUser.id || s.id === targetUser.printCenterId);
                            const realShopId = userShop?.id || targetUser.printCenterId || `shop_${targetUser.id.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 10)}`;
                            const realShopName = userShop?.name || `${targetUser.fullName}'s Print Hub`;

                            const paymentRecord: SubscriptionPayment = {
                              id: `sub_pay_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
                              shopId: realShopId,
                              shopName: realShopName,
                              userId: targetUser.id,
                              userEmail: targetUser.email || "",
                              userName: targetUser.fullName || "Shop Owner",
                              planId: assignPlanId,
                              planName: currentPlan?.name || "Pro Plan",
                              billingCycle: assignBillingCycle,
                              paymentMethod: assignPaymentMethod,
                              amount: assignPaymentAmount,
                              paymentDate: assignPaymentDate || new Date().toISOString().split("T")[0],
                              referenceId: assignPaymentRef.trim() || undefined,
                              status: "PAID",
                              createdAt: new Date().toISOString(),
                            };

                            saveSubscriptionPayment(paymentRecord);
                            saveSubscriptionPaymentToDB(paymentRecord).catch(console.warn);
                            setSubPaymentsList((prev) => [paymentRecord, ...prev.filter((p) => p.id !== paymentRecord.id)]);

                            closeAssignModal();
                            showToast(`Activated ${currentPlan?.name || "plan"} & recorded ₹${assignPaymentAmount} payment!`);
                          }}
                          style={{
                            padding: "11px 22px",
                            borderRadius: 10,
                            background: "#0f172a",
                            color: "#ffffff",
                            fontSize: 13,
                            fontWeight: 800,
                            border: "none",
                            cursor: "pointer",
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 6,
                            boxShadow: "0 4px 12px rgba(15, 23, 42, 0.25)",
                          }}
                        >
                          <Check size={15} strokeWidth={2.5} />
                          <span>Activate Plan</span>
                        </button>
                      </div>
                    </>
                  );
                })()}
              </div>
            </div>
          </div>
        );
      })()}

      {/* ════════ MODAL: OUTREACH TO USER / XEROX OWNER ════════ */}
      {selectedUserForOutreach && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(15, 23, 42, 0.6)",
            backdropFilter: "blur(4px)",
            zIndex: 100,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 20,
          }}
        >
          <div
            style={{
              background: "#ffffff",
              borderRadius: "20px",
              maxWidth: 500,
              width: "100%",
              padding: "28px 32px",
              boxShadow: "0 25px 50px -12px rgba(0, 0, 0, 0.25)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 20 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <div style={{ width: 38, height: 38, borderRadius: 10, background: "#dcfce7", color: "#16a34a", display: "flex", alignItems: "center", justifyContent: "center" }}>
                  <MessageSquare size={20} />
                </div>
                <div>
                  <h3 style={{ fontSize: 18, fontWeight: 900, margin: 0 }}>
                    Direct Outreach
                  </h3>
                  <div style={{ fontSize: 12, color: "#64748b" }}>Contact {selectedUserForOutreach.fullName}</div>
                </div>
              </div>
              <button
                onClick={() => setSelectedUserForOutreach(null)}
                style={{ background: "#f1f5f9", border: "none", borderRadius: "50%", width: 30, height: 30, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}
              >
                <X size={15} />
              </button>
            </div>

            <p style={{ fontSize: 13, color: "#475569", lineHeight: 1.5, marginBottom: 20 }}>
              Connect with this Xerox center regarding their 7-day trial or subscription renewal:
            </p>

            <div style={{ display: "flex", flexDirection: "column", gap: 12, marginBottom: 24 }}>
              {/* WhatsApp Button */}
              {selectedUserForOutreach.phone && (
                <a
                  href={`https://wa.me/${selectedUserForOutreach.phone.replace(/[^0-9]/g, "")}?text=${encodeURIComponent(
                    `Hello ${selectedUserForOutreach.fullName}, this is PrintFlow Admin regarding your Xerox center subscription. How has your experience been with the 7-day free trial?`
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 12,
                    padding: "14px 18px",
                    borderRadius: "12px",
                    background: "#25d366",
                    color: "white",
                    textDecoration: "none",
                    fontWeight: 700,
                    fontSize: 14,
                  }}
                >
                  <Smartphone size={18} />
                  <span>Send WhatsApp Message ({selectedUserForOutreach.phone})</span>
                </a>
              )}

              {/* Email Button */}
              <a
                href={`mailto:${selectedUserForOutreach.email}?subject=Your%20PrintFlow%20Xerox%20Subscription&body=${encodeURIComponent(
                  `Hello ${selectedUserForOutreach.fullName},\n\nWe noticed your 7-day free trial on PrintFlow. We'd love to help you configure unlimited orders and counter UPI payments.\n\nBest regards,\nPrintFlow Team`
                )}`}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 12,
                  padding: "14px 18px",
                  borderRadius: "12px",
                  background: "#0284c7",
                  color: "white",
                  textDecoration: "none",
                  fontWeight: 700,
                  fontSize: 14,
                }}
              >
                <Mail size={18} />
                <span>Send Email to {selectedUserForOutreach.email}</span>
              </a>
            </div>

            <button
              onClick={() => setSelectedUserForOutreach(null)}
              style={{
                width: "100%",
                padding: "11px",
                borderRadius: "10px",
                background: "#f1f5f9",
                color: "#475569",
                fontSize: 13,
                fontWeight: 700,
                border: "none",
                cursor: "pointer",
              }}
            >
              Close
            </button>
          </div>
        </div>
      )}

      {/* ════════ MODAL: CREATE / EDIT SUBSCRIPTION PLAN (LINEAR / STRIPE STYLE) ════════ */}
      {showPlanModal && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(15, 23, 42, 0.5)",
            backdropFilter: "blur(8px)",
            zIndex: 100,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 20,
          }}
        >
          <div
            style={{
              background: "#ffffff",
              borderRadius: 24,
              maxWidth: 580,
              width: "100%",
              maxHeight: "92vh",
              overflowY: "auto",
              boxShadow: "0 25px 60px -12px rgba(15, 23, 42, 0.25), 0 0 0 1px rgba(15, 23, 42, 0.05)",
            }}
          >
            {/* Modal Header */}
            <div style={{ padding: "22px 28px", borderBottom: "1px solid #f1f5f9", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <div
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: 12,
                    background: "linear-gradient(135deg, #e0f2fe 0%, #dbeafe 100%)",
                    color: "#0284c7",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    boxShadow: "0 2px 8px rgba(2, 132, 199, 0.15)",
                    flexShrink: 0,
                  }}
                >
                  <Sparkles size={20} />
                </div>
                <div>
                  <h3 style={{ fontSize: 18, fontWeight: 800, margin: 0, color: "#0f172a", letterSpacing: "-0.01em" }}>
                    {editingPlan ? "Edit Subscription Plan" : "Create Subscription Plan"}
                  </h3>
                  <p style={{ margin: "2px 0 0 0", fontSize: 12, color: "#64748b" }}>
                    Configure pricing, billing cycle, and tier feature access
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowPlanModal(false)}
                style={{
                  background: "#f8fafc",
                  border: "1px solid #e2e8f0",
                  borderRadius: 10,
                  width: 32,
                  height: 32,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  cursor: "pointer",
                  color: "#64748b",
                  transition: "all 0.15s ease",
                }}
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleSavePlan} style={{ padding: "24px 28px" }}>
              {/* Plan Name */}
              <div style={{ marginBottom: 18 }}>
                <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#475569", textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: 6 }}>
                  Plan Name *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Pro Xerox Hub or Business Plan"
                  value={planFormName}
                  onChange={(e) => setPlanFormName(e.target.value)}
                  style={{
                    width: "100%",
                    padding: "12px 16px",
                    borderRadius: 12,
                    border: "1.5px solid #e2e8f0",
                    background: "#f8fafc",
                    fontSize: 14,
                    fontWeight: 600,
                    color: "#0f172a",
                    outline: "none",
                    transition: "all 0.15s ease",
                  }}
                />
              </div>

              {/* Price & Segmented Billing Interval (2 Columns) */}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1.3fr", gap: 16, marginBottom: 18 }}>
                {/* Price */}
                <div>
                  <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#475569", textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: 6 }}>
                    Price in ₹ (INR) *
                  </label>
                  <div style={{ position: "relative" }}>
                    <span style={{ position: "absolute", left: 14, top: "50%", transform: "translateY(-50%)", color: "#64748b", fontWeight: 800, fontSize: 15 }}>
                      ₹
                    </span>
                    <input
                      type="number"
                      min="1"
                      required
                      value={planFormPrice}
                      onChange={(e) => setPlanFormPrice(Number(e.target.value))}
                      style={{
                        width: "100%",
                        padding: "12px 16px 12px 32px",
                        borderRadius: 12,
                        border: "1.5px solid #e2e8f0",
                        background: "#f8fafc",
                        fontSize: 14,
                        fontWeight: 700,
                        color: "#0f172a",
                        outline: "none",
                      }}
                    />
                  </div>
                </div>

                {/* Segmented Billing Interval Pill Buttons (Instant 1-Click) */}
                <div>
                  <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#475569", textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: 6 }}>
                    Billing Interval *
                  </label>
                  <div
                    style={{
                      display: "flex",
                      background: "#f1f5f9",
                      padding: 4,
                      borderRadius: 12,
                      gap: 4,
                      border: "1px solid #e2e8f0",
                    }}
                  >
                    {(["MONTHLY", "YEARLY", "LIFETIME"] as const).map((cycle) => {
                      const isSelected = planFormInterval === cycle;
                      const labels: Record<string, string> = {
                        MONTHLY: "Monthly",
                        YEARLY: "Yearly",
                        LIFETIME: "Lifetime",
                      };
                      return (
                        <button
                          type="button"
                          key={cycle}
                          onClick={() => setPlanFormInterval(cycle)}
                          style={{
                            flex: 1,
                            padding: "9px 8px",
                            borderRadius: 9,
                            border: "none",
                            fontSize: 12,
                            fontWeight: 700,
                            cursor: "pointer",
                            background: isSelected ? "#ffffff" : "transparent",
                            color: isSelected ? "#0284c7" : "#64748b",
                            boxShadow: isSelected ? "0 2px 6px rgba(0,0,0,0.06)" : "none",
                            transition: "all 0.15s ease",
                          }}
                        >
                          {labels[cycle]}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Short Description */}
              <div style={{ marginBottom: 20 }}>
                <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#475569", textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: 6 }}>
                  Short Description
                </label>
                <input
                  type="text"
                  placeholder="e.g. High-volume printing with automated WhatsApp order alerts"
                  value={planFormDesc}
                  onChange={(e) => setPlanFormDesc(e.target.value)}
                  style={{
                    width: "100%",
                    padding: "11px 16px",
                    borderRadius: 12,
                    border: "1.5px solid #e2e8f0",
                    background: "#f8fafc",
                    fontSize: 13,
                    color: "#0f172a",
                    outline: "none",
                  }}
                />
              </div>

              {/* Linear / Stripe Style Feature Toggle List (No Duplicate Lists) */}
              <div style={{ marginBottom: 24 }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
                  <label style={{ fontSize: 12, fontWeight: 700, color: "#475569", textTransform: "uppercase", letterSpacing: "0.04em" }}>
                    Plan Features Included
                  </label>
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 700,
                      color: "#166534",
                      background: "#dcfce7",
                      padding: "2px 8px",
                      borderRadius: 10,
                      border: "1px solid #bbf7d0",
                    }}
                  >
                    {planFormFeaturesList.length} active
                  </span>
                </div>

                {/* Features Container */}
                <div
                  style={{
                    background: "#ffffff",
                    border: "1.5px solid #e2e8f0",
                    borderRadius: 16,
                    overflow: "hidden",
                  }}
                >
                  {/* Unified List with Toggle Switches */}
                  <div style={{ maxHeight: 240, overflowY: "auto" }}>
                    {Array.from(new Set([...POPULAR_PLAN_FEATURES, ...planFormFeaturesList])).map((feat, idx) => {
                      const isEnabled = planFormFeaturesList.includes(feat);
                      const isCustom = !POPULAR_PLAN_FEATURES.includes(feat);

                      return (
                        <div
                          key={feat}
                          onClick={() => handleToggleFeature(feat)}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            padding: "11px 16px",
                            borderBottom: "1px solid #f1f5f9",
                            background: isEnabled ? "#f8fafc" : "#ffffff",
                            cursor: "pointer",
                            transition: "background 0.15s ease",
                          }}
                        >
                          <div style={{ display: "flex", alignItems: "center", gap: 10, flex: 1, paddingRight: 10 }}>
                            <div
                              style={{
                                width: 20,
                                height: 20,
                                borderRadius: "50%",
                                background: isEnabled ? "#dcfce7" : "#f1f5f9",
                                color: isEnabled ? "#16a34a" : "#94a3b8",
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                                flexShrink: 0,
                                transition: "all 0.15s ease",
                              }}
                            >
                              <Check size={11} strokeWidth={isEnabled ? 3 : 2} />
                            </div>
                            <span
                              style={{
                                fontSize: 13,
                                fontWeight: isEnabled ? 600 : 500,
                                color: isEnabled ? "#0f172a" : "#64748b",
                                lineHeight: 1.3,
                              }}
                            >
                              {feat}
                            </span>
                            {isCustom && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleRemoveFeature(feat);
                                }}
                                title="Remove custom feature"
                                style={{
                                  background: "none",
                                  border: "none",
                                  color: "#94a3b8",
                                  cursor: "pointer",
                                  padding: 2,
                                  display: "flex",
                                  alignItems: "center",
                                  marginLeft: "auto",
                                }}
                              >
                                <X size={14} />
                              </button>
                            )}
                          </div>

                          {/* Linear / iOS Style Toggle Switch */}
                          <div
                            style={{
                              width: 38,
                              height: 22,
                              borderRadius: 20,
                              background: isEnabled ? "#0284c7" : "#cbd5e1",
                              position: "relative",
                              transition: "background 0.2s ease",
                              flexShrink: 0,
                            }}
                          >
                            <div
                              style={{
                                width: 18,
                                height: 18,
                                borderRadius: "50%",
                                background: "#ffffff",
                                position: "absolute",
                                top: 2,
                                left: isEnabled ? 18 : 2,
                                transition: "left 0.2s cubic-bezier(0.4, 0, 0.2, 1)",
                                boxShadow: "0 1px 3px rgba(0,0,0,0.2)",
                              }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Inline Add Custom Feature Input Row */}
                  <div
                    style={{
                      padding: "10px 14px",
                      background: "#f8fafc",
                      borderTop: "1.5px solid #e2e8f0",
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                    }}
                  >
                    <Plus size={15} color="#64748b" />
                    <input
                      type="text"
                      placeholder="Add custom feature..."
                      value={customFeatureInput}
                      onChange={(e) => setCustomFeatureInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleAddCustomFeature();
                        }
                      }}
                      style={{
                        flex: 1,
                        padding: "7px 10px",
                        borderRadius: 8,
                        border: "1px solid #cbd5e1",
                        background: "#ffffff",
                        fontSize: 12,
                        color: "#0f172a",
                        outline: "none",
                      }}
                    />
                    <button
                      type="button"
                      onClick={handleAddCustomFeature}
                      style={{
                        padding: "7px 14px",
                        borderRadius: 8,
                        background: "#0284c7",
                        border: "none",
                        color: "#ffffff",
                        fontSize: 12,
                        fontWeight: 700,
                        cursor: "pointer",
                      }}
                    >
                      + Add
                    </button>
                  </div>
                </div>
              </div>

              {/* Action Buttons */}
              <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 10, paddingTop: 12, borderTop: "1px solid #f1f5f9" }}>
                <button
                  type="button"
                  onClick={() => setShowPlanModal(false)}
                  style={{
                    padding: "11px 20px",
                    borderRadius: 12,
                    background: "#f8fafc",
                    border: "1px solid #e2e8f0",
                    color: "#64748b",
                    fontSize: 13,
                    fontWeight: 700,
                    cursor: "pointer",
                    transition: "all 0.15s ease",
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  style={{
                    padding: "11px 26px",
                    borderRadius: 12,
                    background: "linear-gradient(135deg, #0284c7 0%, #0369a1 100%)",
                    border: "none",
                    color: "#ffffff",
                    fontSize: 13,
                    fontWeight: 800,
                    cursor: "pointer",
                    boxShadow: "0 4px 14px rgba(2, 132, 199, 0.3)",
                    transition: "all 0.15s ease",
                  }}
                >
                  {editingPlan ? "Update Plan" : "Create Plan"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ════════ MODAL: ADD USER / SHOP ════════ */}
      {showAddUserModal && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(15, 23, 42, 0.6)",
            backdropFilter: "blur(4px)",
            zIndex: 100,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 20,
          }}
        >
          <div
            style={{
              background: "#ffffff",
              borderRadius: "20px",
              maxWidth: 520,
              width: "100%",
              maxHeight: "90vh",
              overflowY: "auto",
              boxShadow: "0 25px 50px -12px rgba(0, 0, 0, 0.25)",
            }}
          >
            <div style={{ padding: "24px 28px", borderBottom: "1px solid #f1f5f9", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <h3 style={{ fontSize: 18, fontWeight: 900, margin: 0 }}>
                Register New User or Xerox Shop
              </h3>
              <button
                onClick={() => setShowAddUserModal(false)}
                style={{ background: "#f1f5f9", border: "none", borderRadius: "50%", width: 32, height: 32, display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleCreateUser} style={{ padding: "24px 28px" }}>
              <div style={{ marginBottom: 16 }}>
                <label style={{ display: "block", fontSize: 13, fontWeight: 700, color: "#1e293b", marginBottom: 6 }}>
                  Full Name *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Ramesh Kumar"
                  value={newUserName}
                  onChange={(e) => setNewUserName(e.target.value)}
                  style={{ width: "100%", padding: "10px 14px", borderRadius: "10px", border: "1.5px solid #cbd5e1", fontSize: 14 }}
                />
              </div>

              <div style={{ marginBottom: 16 }}>
                <label style={{ display: "block", fontSize: 13, fontWeight: 700, color: "#1e293b", marginBottom: 6 }}>
                  Email Address *
                </label>
                <input
                  type="email"
                  required
                  placeholder="owner@xeroxhub.com"
                  value={newUserEmail}
                  onChange={(e) => setNewUserEmail(e.target.value)}
                  style={{ width: "100%", padding: "10px 14px", borderRadius: "10px", border: "1.5px solid #cbd5e1", fontSize: 14 }}
                />
              </div>

              <div style={{ marginBottom: 16 }}>
                <label style={{ display: "block", fontSize: 13, fontWeight: 700, color: "#1e293b", marginBottom: 6 }}>
                  Phone / WhatsApp
                </label>
                <input
                  type="tel"
                  placeholder="+91 98765 43210"
                  value={newUserPhone}
                  onChange={(e) => setNewUserPhone(e.target.value)}
                  style={{ width: "100%", padding: "10px 14px", borderRadius: "10px", border: "1.5px solid #cbd5e1", fontSize: 14 }}
                />
              </div>

              <div style={{ marginBottom: 16 }}>
                <label style={{ display: "block", fontSize: 13, fontWeight: 700, color: "#1e293b", marginBottom: 6 }}>
                  Xerox Shop Name (Optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. Balaji Xerox & Prints"
                  value={newUserShopName}
                  onChange={(e) => setNewUserShopName(e.target.value)}
                  style={{ width: "100%", padding: "10px 14px", borderRadius: "10px", border: "1.5px solid #cbd5e1", fontSize: 14 }}
                />
              </div>

              <div style={{ marginBottom: 24 }}>
                <label style={{ display: "block", fontSize: 13, fontWeight: 700, color: "#1e293b", marginBottom: 6 }}>
                  Initial Subscription Plan
                </label>
                <select
                  value={newUserPlanId}
                  onChange={(e) => setNewUserPlanId(e.target.value)}
                  style={{ width: "100%", padding: "10px 14px", borderRadius: "10px", border: "1.5px solid #cbd5e1", fontSize: 14 }}
                >
                  {plansList.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.trialDays}-Day Free Trial)
                    </option>
                  ))}
                </select>
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: 12 }}>
                <button
                  type="button"
                  onClick={() => setShowAddUserModal(false)}
                  style={{ padding: "10px 18px", borderRadius: "10px", background: "#f1f5f9", color: "#475569", fontSize: 13, fontWeight: 700, border: "none", cursor: "pointer" }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  style={{ padding: "11px 24px", borderRadius: "10px", background: "#0284c7", color: "white", fontSize: 13, fontWeight: 800, border: "none", cursor: "pointer" }}
                >
                  Register User & Grant 7D Trial
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* ════════ MODAL: PAYMENT RECEIPT DETAILS (APPLE / SOFT MODERN) ════════ */}
      {selectedPaymentForReceipt && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(15, 23, 42, 0.4)",
            backdropFilter: "blur(10px)",
            zIndex: 110,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 20,
          }}
          onClick={() => setSelectedPaymentForReceipt(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              background: "#ffffff",
              borderRadius: "20px",
              maxWidth: 480,
              width: "100%",
              boxShadow: "0 25px 60px -15px rgba(15, 23, 42, 0.25), 0 0 0 1px rgba(15, 23, 42, 0.05)",
              overflow: "hidden",
            }}
          >
            {/* Modal Header */}
            <div
              style={{
                padding: "20px 24px",
                borderBottom: "1px solid #f1f5f9",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <div
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: 10,
                    background: "#f8fafc",
                    border: "1px solid #e2e8f0",
                    color: "#0f172a",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <FileText size={18} />
                </div>
                <div>
                  <h3 style={{ fontSize: 16, fontWeight: 700, margin: 0, color: "#0f172a" }}>
                    Payment Receipt
                  </h3>
                  <p style={{ margin: "2px 0 0 0", fontSize: 12, color: "#64748b" }}>
                    Verified Xerox activation transaction
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedPaymentForReceipt(null)}
                style={{
                  background: "#f8fafc",
                  border: "none",
                  borderRadius: "50%",
                  width: 30,
                  height: 30,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  cursor: "pointer",
                  color: "#64748b",
                }}
              >
                <X size={15} />
              </button>
            </div>

            {/* Receipt Summary Card */}
            <div style={{ padding: "24px" }}>
              <div
                style={{
                  background: "#f8fafc",
                  borderRadius: 14,
                  padding: "18px 20px",
                  textAlign: "center",
                  marginBottom: 20,
                  border: "1px solid #f1f5f9",
                }}
              >
                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 5,
                    padding: "3px 10px",
                    borderRadius: 999,
                    fontSize: 11,
                    fontWeight: 600,
                    background: "#f0fdf4",
                    color: "#16a34a",
                    marginBottom: 8,
                  }}
                >
                  <CheckCircle size={12} />
                  <span>Verified & Paid</span>
                </span>
                <div
                  style={{
                    fontSize: 32,
                    fontWeight: 800,
                    color: "#0f172a",
                    letterSpacing: "-0.02em",
                  }}
                >
                  ₹{selectedPaymentForReceipt.amount.toLocaleString("en-IN")}
                </div>
                <div style={{ fontSize: 12, color: "#64748b", marginTop: 4 }}>
                  {selectedPaymentForReceipt.planName} · {selectedPaymentForReceipt.billingCycle.toLowerCase()} cycle
                </div>
              </div>

              {/* Transaction Key Details */}
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: 12,
                  fontSize: 13,
                  marginBottom: 20,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ color: "#64748b" }}>Shop Name</span>
                  <span style={{ fontWeight: 600, color: "#0f172a" }}>{selectedPaymentForReceipt.shopName}</span>
                </div>

                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ color: "#64748b" }}>Shop ID</span>
                  <span style={{ fontFamily: "ui-monospace, monospace", color: "#475569", fontSize: 12 }}>
                    {selectedPaymentForReceipt.shopId}
                  </span>
                </div>

                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ color: "#64748b" }}>Owner / User</span>
                  <div style={{ textAlign: "right" }}>
                    <div style={{ fontWeight: 600, color: "#0f172a" }}>{selectedPaymentForReceipt.userName}</div>
                    <div style={{ fontSize: 11, color: "#64748b" }}>{selectedPaymentForReceipt.userEmail}</div>
                  </div>
                </div>

                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ color: "#64748b" }}>Payment Method</span>
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 600,
                      padding: "2px 8px",
                      borderRadius: 6,
                      background: selectedPaymentForReceipt.paymentMethod === "UPI" ? "#eef2ff" : "#fef3c7",
                      color: selectedPaymentForReceipt.paymentMethod === "UPI" ? "#4338ca" : "#92400e",
                    }}
                  >
                    {selectedPaymentForReceipt.paymentMethod}
                  </span>
                </div>

                {selectedPaymentForReceipt.referenceId && (
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span style={{ color: "#64748b" }}>UPI / Reference ID</span>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(selectedPaymentForReceipt.referenceId || "");
                        showToast(`Copied Ref: ${selectedPaymentForReceipt.referenceId}`);
                      }}
                      style={{
                        fontFamily: "ui-monospace, monospace",
                        color: "#0f172a",
                        fontWeight: 600,
                        fontSize: 12,
                        background: "#f1f5f9",
                        border: "none",
                        padding: "3px 8px",
                        borderRadius: 6,
                        cursor: "pointer",
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 4,
                      }}
                    >
                      <span>{selectedPaymentForReceipt.referenceId}</span>
                      <Copy size={11} color="#64748b" />
                    </button>
                  </div>
                )}

                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ color: "#64748b" }}>Payment Date</span>
                  <span style={{ fontWeight: 500, color: "#0f172a" }}>{selectedPaymentForReceipt.paymentDate}</span>
                </div>

                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ color: "#64748b" }}>Transaction ID</span>
                  <span style={{ fontFamily: "ui-monospace, monospace", color: "#94a3b8", fontSize: 11 }}>
                    {selectedPaymentForReceipt.id}
                  </span>
                </div>
              </div>

              {/* Action Buttons */}
              <div style={{ display: "flex", alignItems: "center", gap: 10, paddingTop: 14, borderTop: "1px solid #f1f5f9" }}>
                <button
                  type="button"
                  onClick={() => {
                    const text = `PrintFlow Payment Receipt\nShop: ${selectedPaymentForReceipt.shopName} (${selectedPaymentForReceipt.shopId})\nOwner: ${selectedPaymentForReceipt.userName} (${selectedPaymentForReceipt.userEmail})\nAmount: ₹${selectedPaymentForReceipt.amount}\nPlan: ${selectedPaymentForReceipt.planName} (${selectedPaymentForReceipt.billingCycle})\nMethod: ${selectedPaymentForReceipt.paymentMethod}${selectedPaymentForReceipt.referenceId ? `\nRef: ${selectedPaymentForReceipt.referenceId}` : ""}\nDate: ${selectedPaymentForReceipt.paymentDate}\nTxID: ${selectedPaymentForReceipt.id}`;
                    navigator.clipboard?.writeText(text);
                    showToast("Receipt copied to clipboard!");
                  }}
                  style={{
                    flex: 1,
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 6,
                    padding: "10px 14px",
                    borderRadius: 10,
                    background: "#f8fafc",
                    border: "1px solid #e2e8f0",
                    color: "#475569",
                    fontSize: 13,
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  <Copy size={13} />
                  <span>Copy Receipt</span>
                </button>

                <button
                  type="button"
                  onClick={() => window.print()}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 6,
                    padding: "10px 14px",
                    borderRadius: 10,
                    background: "#f8fafc",
                    border: "1px solid #e2e8f0",
                    color: "#475569",
                    fontSize: 13,
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  <Printer size={13} />
                  <span>Print</span>
                </button>

                <button
                  type="button"
                  onClick={() => setSelectedPaymentForReceipt(null)}
                  style={{
                    padding: "10px 20px",
                    borderRadius: 10,
                    background: "#0f172a",
                    border: "none",
                    color: "#ffffff",
                    fontSize: 13,
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
