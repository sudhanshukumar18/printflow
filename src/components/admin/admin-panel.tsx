"use client";

import React, { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import {
  ShieldCheck, Users, Store, IndianRupee, Printer,
  Search, Trash2, Shield, UserPlus, ExternalLink,
  CheckCircle2, XCircle, ArrowLeft, RefreshCw, AlertTriangle,
  HardDrive, Filter, MoreVertical, Eye, Lock, Globe
} from "lucide-react";
import { useAuth } from "@/contexts/auth-context";
import { useOrderStore } from "@/contexts/order-store-context";
import type { User, UserRole, PrintCenter, PrintOrder } from "@/lib/types";
import {
  getAllShops, saveShop, deleteShop, toggleShopStatus,
  getAllUsers, saveUser, deleteUser, updateUserRole,
  getPlatformMetrics, slugify
} from "@/lib/multi-shop";
import {
  getAllUsersFromDB, saveUserToDB, deleteUserFromDB, updateUserRoleInDB,
  getAllShopsFromDB, saveShopToDB, deleteShopFromDB, updateShopStatusInDB,
  purgeLegacyDemoData,
} from "@/lib/db-service";
import { formatCurrency, formatRelativeTime } from "@/lib/utils";

type AdminTab = "users" | "shops" | "orders";

export function AdminPanel() {
  const { user, isAdmin, switchRole } = useAuth();
  const { orders, purgeCompletedDocuments, getStorageMetrics } = useOrderStore();

  const [activeTab, setActiveTab] = useState<AdminTab>("users");
  const [usersList, setUsersList] = useState<User[]>([]);
  const [shopsList, setShopsList] = useState<PrintCenter[]>([]);

  // Search & Filter States
  const [userSearch, setUserSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<"ALL" | UserRole>("ALL");
  const [shopSearch, setShopSearch] = useState("");

  // Modals & Confirmation
  const [userToDelete, setUserToDelete] = useState<User | null>(null);
  const [shopToDelete, setShopToDelete] = useState<PrintCenter | null>(null);
  const [showAddUserModal, setShowAddUserModal] = useState(false);
  const [toastMessage, setToastMessage] = useState("");

  // Add User Form State
  const [newUserName, setNewUserName] = useState("");
  const [newUserEmail, setNewUserEmail] = useState("");
  const [newUserPhone, setNewUserPhone] = useState("");
  const [newUserRole, setNewUserRole] = useState<UserRole>("PRINT_CENTER_OWNER");
  const [newUserShopName, setNewUserShopName] = useState("");

  // Reload data from Firestore cloud database
  const reloadData = async () => {
    purgeLegacyDemoData();
    try {
      const [dbUsers, dbShops] = await Promise.all([
        getAllUsersFromDB(),
        getAllShopsFromDB(),
      ]);
      setUsersList(dbUsers.length > 0 ? dbUsers : getAllUsers());
      setShopsList(dbShops.length > 0 ? dbShops : getAllShops());
    } catch {
      setUsersList(getAllUsers());
      setShopsList(getAllShops());
    }
  };

  useEffect(() => {
    reloadData();
    const handleUsersUpdate = () => reloadData();
    const handleShopsUpdate = () => reloadData();

    window.addEventListener("printflow:users-updated", handleUsersUpdate);
    window.addEventListener("printflow:shops-updated", handleShopsUpdate);
    return () => {
      window.removeEventListener("printflow:users-updated", handleUsersUpdate);
      window.removeEventListener("printflow:shops-updated", handleShopsUpdate);
    };
  }, []);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(""), 3000);
  };

  // Metrics computation
  const metrics = useMemo(() => {
    return getPlatformMetrics(orders);
  }, [orders, shopsList, usersList]);

  const storage = useMemo(() => {
    return getStorageMetrics();
  }, [getStorageMetrics, orders]);

  // Filtered Users
  const filteredUsers = useMemo(() => {
    return usersList.filter((u) => {
      const matchesSearch =
        u.fullName.toLowerCase().includes(userSearch.toLowerCase()) ||
        u.email.toLowerCase().includes(userSearch.toLowerCase()) ||
        (u.phone && u.phone.includes(userSearch));
      const matchesRole = roleFilter === "ALL" || u.role === roleFilter;
      return matchesSearch && matchesRole;
    });
  }, [usersList, userSearch, roleFilter]);

  // Filtered Shops
  const filteredShops = useMemo(() => {
    return shopsList.filter((s) => {
      return (
        s.name.toLowerCase().includes(shopSearch.toLowerCase()) ||
        (s.slug && s.slug.toLowerCase().includes(shopSearch.toLowerCase())) ||
        (s.phone && s.phone.includes(shopSearch))
      );
    });
  }, [shopsList, shopSearch]);

  // Handle User Deletion (Firestore + local)
  const confirmDeleteUser = async () => {
    if (!userToDelete) return;
    await deleteUserFromDB(userToDelete.id);
    deleteUser(userToDelete.id);
    showToast(`Deleted user account: ${userToDelete.fullName}`);
    setUserToDelete(null);
    reloadData();
  };

  // Handle Shop Deletion (Firestore + local)
  const confirmDeleteShop = async () => {
    if (!shopToDelete) return;
    await deleteShopFromDB(shopToDelete.id);
    deleteShop(shopToDelete.id);
    showToast(`Deleted Xerox center: ${shopToDelete.name}`);
    setShopToDelete(null);
    reloadData();
  };

  // Handle Role Change (Firestore + local)
  const handleChangeRole = async (userId: string, newRole: UserRole) => {
    await updateUserRoleInDB(userId, newRole);
    updateUserRole(userId, newRole);
    showToast(`Updated user role to ${newRole}`);
    reloadData();
  };

  // Handle Shop Status Toggle (Firestore + local)
  const handleToggleShopStatus = async (shopId: string) => {
    const newStatus = toggleShopStatus(shopId);
    if (newStatus) {
      await updateShopStatusInDB(shopId, newStatus);
    }
    showToast(`Shop status updated to ${newStatus}`);
    reloadData();
  };

  // Handle Create User (Firestore + local)
  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newUserName.trim() || !newUserEmail.trim()) return;

    let assignedShopId: string | null = null;

    // If new user is a print center owner, optionally create their shop
    if (newUserRole === "PRINT_CENTER_OWNER" && newUserShopName.trim()) {
      const newShop: PrintCenter = {
        id: `center_${Date.now()}`,
        ownerId: `user_${Date.now()}`,
        name: newUserShopName.trim(),
        slug: slugify(newUserShopName.trim()),
        address: "Main Counter",
        phone: newUserPhone.trim() || "+91 98765 00000",
        upiId: `${slugify(newUserShopName.trim())}@upi`,
        status: "ACTIVE",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      await saveShopToDB(newShop);
      saveShop(newShop);
      assignedShopId = newShop.id;
    }

    const newUser: User = {
      id: `user_${Date.now()}`,
      fullName: newUserName.trim(),
      email: newUserEmail.trim(),
      phone: newUserPhone.trim(),
      role: newUserRole,
      printCenterId: assignedShopId,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    await saveUserToDB(newUser);
    saveUser(newUser);
    showToast(`Created new user: ${newUser.fullName} (${newUser.role})`);
    setNewUserName("");
    setNewUserEmail("");
    setNewUserPhone("");
    setNewUserShopName("");
    setShowAddUserModal(false);
    reloadData();
  };

  return (
    <div style={{ minHeight: "100vh", background: "#f8fafc", paddingBottom: 60 }}>
      {/* Top Banner & Header */}
      <header
        style={{
          background: "linear-gradient(135deg, #0f172a 0%, #1e1b4b 100%)",
          color: "white",
          padding: "24px 32px",
          boxShadow: "0 10px 25px -5px rgba(0, 0, 0, 0.15)",
        }}
      >
        <div style={{ maxWidth: 1280, margin: "0 auto" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 16 }}>
            {/* Left: Branding & Back link */}
            <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
              <Link
                href="/"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 8,
                  padding: "8px 14px",
                  borderRadius: "10px",
                  background: "rgba(255, 255, 255, 0.12)",
                  color: "white",
                  fontSize: 13,
                  fontWeight: 700,
                  textDecoration: "none",
                  transition: "background 0.15s ease",
                }}
              >
                <ArrowLeft size={16} />
                <span>Owner Dashboard</span>
              </Link>

              <div>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <div
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: 10,
                      background: "linear-gradient(135deg, #6366f1, #a855f7)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      color: "white",
                    }}
                  >
                    <ShieldCheck size={22} />
                  </div>
                  <h1 style={{ fontSize: 22, fontWeight: 900, margin: 0, letterSpacing: "-0.02em" }}>
                    PrintFlow SuperAdmin
                  </h1>
                  <span
                    style={{
                      padding: "3px 10px",
                      borderRadius: "100px",
                      background: "rgba(168, 85, 247, 0.25)",
                      border: "1px solid rgba(168, 85, 247, 0.4)",
                      color: "#e9d5ff",
                      fontSize: 11,
                      fontWeight: 800,
                      letterSpacing: "0.06em",
                      textTransform: "uppercase",
                    }}
                  >
                    MASTER PORTAL
                  </span>
                </div>
                <div style={{ fontSize: 13, color: "#94a3b8", marginTop: 4 }}>
                  Multi-shop directory, tenant management & platform administration
                </div>
              </div>
            </div>

            {/* Right: Current Admin Info & Actions */}
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <button
                onClick={() => {
                  reloadData();
                  showToast("Data refreshed from registry!");
                }}
                className="pf-btn pf-btn-ghost"
                style={{
                  background: "rgba(255, 255, 255, 0.08)",
                  color: "#e2e8f0",
                  padding: "8px 14px",
                  borderRadius: "10px",
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: "pointer",
                  border: "none",
                }}
              >
                <RefreshCw size={15} /> Refresh
              </button>

              <button
                onClick={() => setShowAddUserModal(true)}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 8,
                  padding: "9px 18px",
                  borderRadius: "10px",
                  background: "linear-gradient(135deg, #6366f1, #8b5cf6)",
                  color: "white",
                  fontSize: 13,
                  fontWeight: 700,
                  border: "none",
                  cursor: "pointer",
                  boxShadow: "0 4px 14px rgba(99, 102, 241, 0.4)",
                }}
              >
                <UserPlus size={16} /> Add User / Shop
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Main Container */}
      <div style={{ maxWidth: 1280, margin: "0 auto", padding: "28px 24px" }}>
        {/* Toast Alert */}
        {toastMessage && (
          <div
            className="pf-animate-in"
            style={{
              padding: "12px 18px",
              background: "#ecfdf5",
              border: "1px solid #a7f3d0",
              borderRadius: "12px",
              color: "#065f46",
              fontSize: 13,
              fontWeight: 700,
              display: "flex",
              alignItems: "center",
              gap: 10,
              marginBottom: 24,
              boxShadow: "0 4px 12px rgba(16, 185, 129, 0.1)",
            }}
          >
            <CheckCircle2 size={18} color="#10b981" />
            {toastMessage}
          </div>
        )}

        {/* 4 KPI Metric Cards */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
            gap: 20,
            marginBottom: 28,
          }}
        >
          {/* Card 1: Total Shops */}
          <div
            style={{
              background: "white",
              borderRadius: "18px",
              padding: "22px 24px",
              boxShadow: "0 4px 16px rgba(0, 0, 0, 0.04)",
              border: "1px solid #e2e8f0",
              display: "flex",
              alignItems: "center",
              gap: 16,
            }}
          >
            <div
              style={{
                width: 52,
                height: 52,
                borderRadius: "14px",
                background: "linear-gradient(135deg, #eff6ff, #dbeafe)",
                color: "#2563eb",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <Store size={26} />
            </div>
            <div>
              <div style={{ fontSize: 12, fontWeight: 700, color: "#64748b", textTransform: "uppercase", letterSpacing: "0.05em" }}>
                Total Xerox Centers
              </div>
              <div style={{ fontSize: 26, fontWeight: 900, color: "#0f172a", lineHeight: 1.2, marginTop: 4 }}>
                {metrics.totalShops}
              </div>
              <div style={{ fontSize: 12, color: "#10b981", fontWeight: 600, marginTop: 4 }}>
                {metrics.activeShops} active • {metrics.suspendedShops} suspended
              </div>
            </div>
          </div>

          {/* Card 2: Total Users */}
          <div
            style={{
              background: "white",
              borderRadius: "18px",
              padding: "22px 24px",
              boxShadow: "0 4px 16px rgba(0, 0, 0, 0.04)",
              border: "1px solid #e2e8f0",
              display: "flex",
              alignItems: "center",
              gap: 16,
            }}
          >
            <div
              style={{
                width: 52,
                height: 52,
                borderRadius: "14px",
                background: "linear-gradient(135deg, #faf5ff, #f3e8ff)",
                color: "#7e22ce",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <Users size={26} />
            </div>
            <div>
              <div style={{ fontSize: 12, fontWeight: 700, color: "#64748b", textTransform: "uppercase", letterSpacing: "0.05em" }}>
                Registered Users
              </div>
              <div style={{ fontSize: 26, fontWeight: 900, color: "#0f172a", lineHeight: 1.2, marginTop: 4 }}>
                {metrics.totalUsers}
              </div>
              <div style={{ fontSize: 12, color: "#64748b", fontWeight: 600, marginTop: 4 }}>
                {metrics.ownersCount} owners • {metrics.customersCount} customers
              </div>
            </div>
          </div>

          {/* Card 3: Platform Orders */}
          <div
            style={{
              background: "white",
              borderRadius: "18px",
              padding: "22px 24px",
              boxShadow: "0 4px 16px rgba(0, 0, 0, 0.04)",
              border: "1px solid #e2e8f0",
              display: "flex",
              alignItems: "center",
              gap: 16,
            }}
          >
            <div
              style={{
                width: 52,
                height: 52,
                borderRadius: "14px",
                background: "linear-gradient(135deg, #fef2f2, #fee2e2)",
                color: "#dc2626",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <Printer size={26} />
            </div>
            <div>
              <div style={{ fontSize: 12, fontWeight: 700, color: "#64748b", textTransform: "uppercase", letterSpacing: "0.05em" }}>
                Platform Orders
              </div>
              <div style={{ fontSize: 26, fontWeight: 900, color: "#0f172a", lineHeight: 1.2, marginTop: 4 }}>
                {metrics.totalOrders}
              </div>
              <div style={{ fontSize: 12, color: "#059669", fontWeight: 600, marginTop: 4 }}>
                {metrics.completedOrders} completed • {metrics.activeOrders} active
              </div>
            </div>
          </div>

          {/* Card 4: Platform Gross Revenue */}
          <div
            style={{
              background: "white",
              borderRadius: "18px",
              padding: "22px 24px",
              boxShadow: "0 4px 16px rgba(0, 0, 0, 0.04)",
              border: "1px solid #e2e8f0",
              display: "flex",
              alignItems: "center",
              gap: 16,
            }}
          >
            <div
              style={{
                width: 52,
                height: 52,
                borderRadius: "14px",
                background: "linear-gradient(135deg, #ecfdf5, #d1fae5)",
                color: "#059669",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <IndianRupee size={26} />
            </div>
            <div>
              <div style={{ fontSize: 12, fontWeight: 700, color: "#64748b", textTransform: "uppercase", letterSpacing: "0.05em" }}>
                Total Revenue
              </div>
              <div style={{ fontSize: 26, fontWeight: 900, color: "#0f172a", lineHeight: 1.2, marginTop: 4 }}>
                {formatCurrency(metrics.totalRevenue)}
              </div>
              <div style={{ fontSize: 12, color: "#64748b", fontWeight: 600, marginTop: 4 }}>
                Direct UPI + Counter cash
              </div>
            </div>
          </div>
        </div>

        {/* Tab Navigation Pill Bar */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 12,
            marginBottom: 24,
            borderBottom: "1px solid #e2e8f0",
            paddingBottom: 12,
          }}
        >
          <button
            type="button"
            onClick={() => setActiveTab("users")}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 8,
              padding: "10px 20px",
              borderRadius: "12px",
              background: activeTab === "users" ? "#0f172a" : "white",
              color: activeTab === "users" ? "white" : "#64748b",
              fontWeight: 700,
              fontSize: 14,
              border: "1px solid",
              borderColor: activeTab === "users" ? "#0f172a" : "#e2e8f0",
              cursor: "pointer",
              boxShadow: activeTab === "users" ? "0 4px 12px rgba(15, 23, 42, 0.15)" : "none",
              transition: "all 0.15s ease",
            }}
          >
            <Users size={17} />
            <span>User Management ({usersList.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("shops")}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 8,
              padding: "10px 20px",
              borderRadius: "12px",
              background: activeTab === "shops" ? "#0f172a" : "white",
              color: activeTab === "shops" ? "white" : "#64748b",
              fontWeight: 700,
              fontSize: 14,
              border: "1px solid",
              borderColor: activeTab === "shops" ? "#0f172a" : "#e2e8f0",
              cursor: "pointer",
              boxShadow: activeTab === "shops" ? "0 4px 12px rgba(15, 23, 42, 0.15)" : "none",
              transition: "all 0.15s ease",
            }}
          >
            <Store size={17} />
            <span>Xerox Shops ({shopsList.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("orders")}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 8,
              padding: "10px 20px",
              borderRadius: "12px",
              background: activeTab === "orders" ? "#0f172a" : "white",
              color: activeTab === "orders" ? "white" : "#64748b",
              fontWeight: 700,
              fontSize: 14,
              border: "1px solid",
              borderColor: activeTab === "orders" ? "#0f172a" : "#e2e8f0",
              cursor: "pointer",
              boxShadow: activeTab === "orders" ? "0 4px 12px rgba(15, 23, 42, 0.15)" : "none",
              transition: "all 0.15s ease",
            }}
          >
            <Printer size={17} />
            <span>All Platform Orders ({orders.length})</span>
          </button>
        </div>

        {/* TAB 1: USER MANAGEMENT */}
        {activeTab === "users" && (
          <div
            style={{
              background: "white",
              borderRadius: "20px",
              boxShadow: "0 4px 20px rgba(0, 0, 0, 0.04)",
              border: "1px solid #e2e8f0",
              overflow: "hidden",
            }}
          >
            {/* Search & Filter Header */}
            <div
              style={{
                padding: "20px 24px",
                borderBottom: "1px solid #f1f5f9",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                flexWrap: "wrap",
                gap: 16,
              }}
            >
              {/* Search Bar */}
              <div style={{ position: "relative", minWidth: 280, flex: 1 }}>
                <Search
                  size={18}
                  color="#94a3b8"
                  style={{ position: "absolute", left: 14, top: "50%", transform: "translateY(-50%)" }}
                />
                <input
                  type="text"
                  placeholder="Search users by name, email, or phone..."
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  style={{
                    width: "100%",
                    padding: "10px 14px 10px 42px",
                    borderRadius: "12px",
                    border: "1px solid #e2e8f0",
                    fontSize: 14,
                    outline: "none",
                  }}
                />
              </div>

              {/* Role Filter Buttons */}
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                {(["ALL", "ADMIN", "PRINT_CENTER_OWNER", "CUSTOMER"] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setRoleFilter(r)}
                    style={{
                      padding: "7px 14px",
                      borderRadius: "8px",
                      border: "none",
                      background: roleFilter === r ? "#f1f5f9" : "transparent",
                      color: roleFilter === r ? "#0f172a" : "#64748b",
                      fontWeight: roleFilter === r ? 700 : 500,
                      fontSize: 13,
                      cursor: "pointer",
                    }}
                  >
                    {r === "ALL" ? "All Users" : r === "PRINT_CENTER_OWNER" ? "Owners" : r === "ADMIN" ? "Admins" : "Customers"}
                  </button>
                ))}
              </div>
            </div>

            {/* Users Table */}
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left" }}>
                <thead>
                  <tr style={{ background: "#f8fafc", borderBottom: "1px solid #e2e8f0" }}>
                    <th style={{ padding: "14px 24px", fontSize: 12, fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>
                      User
                    </th>
                    <th style={{ padding: "14px 24px", fontSize: 12, fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>
                      Email / Contact
                    </th>
                    <th style={{ padding: "14px 24px", fontSize: 12, fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>
                      Role
                    </th>
                    <th style={{ padding: "14px 24px", fontSize: 12, fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>
                      Associated Xerox Center
                    </th>
                    <th style={{ padding: "14px 24px", fontSize: 12, fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>
                      Joined
                    </th>
                    <th style={{ padding: "14px 24px", fontSize: 12, fontWeight: 700, color: "#64748b", textTransform: "uppercase", textAlign: "right" }}>
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {filteredUsers.length === 0 ? (
                    <tr>
                      <td colSpan={6} style={{ padding: "48px 24px", textAlign: "center", color: "#64748b" }}>
                        No users found matching your search.
                      </td>
                    </tr>
                  ) : (
                    filteredUsers.map((u) => {
                      const initial = (u.fullName?.charAt(0) || "U").toUpperCase();
                      const associatedShop = shopsList.find(
                        (s) => s.ownerId === u.id || s.id === u.printCenterId
                      );

                      return (
                        <tr
                          key={u.id}
                          style={{
                            borderBottom: "1px solid #f1f5f9",
                            transition: "background 0.15s ease",
                          }}
                        >
                          {/* User Name & Avatar */}
                          <td style={{ padding: "16px 24px" }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                              <div
                                style={{
                                  width: 38,
                                  height: 38,
                                  borderRadius: "10px",
                                  background: u.role === "ADMIN" ? "linear-gradient(135deg, #8b5cf6, #d946ef)" : "linear-gradient(135deg, #6366f1, #3b82f6)",
                                  color: "white",
                                  display: "flex",
                                  alignItems: "center",
                                  justifyContent: "center",
                                  fontWeight: 800,
                                  fontSize: 15,
                                  flexShrink: 0,
                                }}
                              >
                                {initial}
                              </div>
                              <div>
                                <div style={{ fontSize: 14, fontWeight: 700, color: "#0f172a" }}>
                                  {u.fullName}
                                </div>
                                <div style={{ fontSize: 11, color: "#94a3b8" }}>
                                  ID: {u.id.slice(0, 14)}...
                                </div>
                              </div>
                            </div>
                          </td>

                          {/* Email & Phone */}
                          <td style={{ padding: "16px 24px" }}>
                            <div style={{ fontSize: 13, fontWeight: 600, color: "#334155" }}>
                              {u.email}
                            </div>
                            <div style={{ fontSize: 12, color: "#64748b" }}>
                              {u.phone || "No phone listed"}
                            </div>
                          </td>

                          {/* Role Badge & Dropdown */}
                          <td style={{ padding: "16px 24px" }}>
                            <select
                              value={u.role}
                              onChange={(e) => handleChangeRole(u.id, e.target.value as UserRole)}
                              style={{
                                padding: "4px 10px",
                                borderRadius: "8px",
                                border: "1px solid",
                                borderColor:
                                  u.role === "ADMIN"
                                    ? "#c084fc"
                                    : u.role === "PRINT_CENTER_OWNER"
                                    ? "#93c5fd"
                                    : "#cbd5e1",
                                background:
                                  u.role === "ADMIN"
                                    ? "#faf5ff"
                                    : u.role === "PRINT_CENTER_OWNER"
                                    ? "#eff6ff"
                                    : "#f8fafc",
                                color:
                                  u.role === "ADMIN"
                                    ? "#7e22ce"
                                    : u.role === "PRINT_CENTER_OWNER"
                                    ? "#1d4ed8"
                                    : "#475569",
                                fontSize: 12,
                                fontWeight: 700,
                                cursor: "pointer",
                                outline: "none",
                              }}
                            >
                              <option value="ADMIN">ADMIN</option>
                              <option value="PRINT_CENTER_OWNER">PRINT_CENTER_OWNER</option>
                              <option value="CUSTOMER">CUSTOMER</option>
                            </select>
                          </td>

                          {/* Associated Shop */}
                          <td style={{ padding: "16px 24px" }}>
                            {associatedShop ? (
                              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                                <Store size={15} color="#6366f1" />
                                <span style={{ fontSize: 13, fontWeight: 600, color: "#0f172a" }}>
                                  {associatedShop.name}
                                </span>
                              </div>
                            ) : (
                              <span style={{ fontSize: 12, color: "#94a3b8" }}>None assigned</span>
                            )}
                          </td>

                          {/* Created */}
                          <td style={{ padding: "16px 24px", fontSize: 12, color: "#64748b" }}>
                            {formatRelativeTime(u.createdAt)}
                          </td>

                          {/* Actions */}
                          <td style={{ padding: "16px 24px", textAlign: "right" }}>
                            <button
                              type="button"
                              onClick={() => setUserToDelete(u)}
                              title="Delete User Account"
                              style={{
                                padding: "6px 10px",
                                borderRadius: "8px",
                                background: "#fee2e2",
                                color: "#b91c1c",
                                border: "none",
                                cursor: "pointer",
                                fontSize: 12,
                                fontWeight: 700,
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 4,
                              }}
                            >
                              <Trash2 size={14} /> Delete
                            </button>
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

        {/* TAB 2: XEROX SHOPS MANAGEMENT */}
        {activeTab === "shops" && (
          <div
            style={{
              background: "white",
              borderRadius: "20px",
              boxShadow: "0 4px 20px rgba(0, 0, 0, 0.04)",
              border: "1px solid #e2e8f0",
              overflow: "hidden",
            }}
          >
            {/* Search Header */}
            <div
              style={{
                padding: "20px 24px",
                borderBottom: "1px solid #f1f5f9",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 16,
              }}
            >
              <div style={{ position: "relative", minWidth: 280, flex: 1 }}>
                <Search
                  size={18}
                  color="#94a3b8"
                  style={{ position: "absolute", left: 14, top: "50%", transform: "translateY(-50%)" }}
                />
                <input
                  type="text"
                  placeholder="Search Xerox shops by name or slug..."
                  value={shopSearch}
                  onChange={(e) => setShopSearch(e.target.value)}
                  style={{
                    width: "100%",
                    padding: "10px 14px 10px 42px",
                    borderRadius: "12px",
                    border: "1px solid #e2e8f0",
                    fontSize: 14,
                    outline: "none",
                  }}
                />
              </div>

              <div style={{ fontSize: 13, color: "#64748b", fontWeight: 600 }}>
                {filteredShops.length} Xerox Centers registered
              </div>
            </div>

            {/* Shops Table */}
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left" }}>
                <thead>
                  <tr style={{ background: "#f8fafc", borderBottom: "1px solid #e2e8f0" }}>
                    <th style={{ padding: "14px 24px", fontSize: 12, fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>
                      Xerox Center
                    </th>
                    <th style={{ padding: "14px 24px", fontSize: 12, fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>
                      Store Link / Slug
                    </th>
                    <th style={{ padding: "14px 24px", fontSize: 12, fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>
                      Status
                    </th>
                    <th style={{ padding: "14px 24px", fontSize: 12, fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>
                      Orders / Revenue
                    </th>
                    <th style={{ padding: "14px 24px", fontSize: 12, fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>
                      Phone & UPI
                    </th>
                    <th style={{ padding: "14px 24px", fontSize: 12, fontWeight: 700, color: "#64748b", textTransform: "uppercase", textAlign: "right" }}>
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {filteredShops.length === 0 ? (
                    <tr>
                      <td colSpan={6} style={{ padding: "48px 24px", textAlign: "center", color: "#64748b" }}>
                        No Xerox shops found.
                      </td>
                    </tr>
                  ) : (
                    filteredShops.map((s) => {
                      const shopOrders = orders.filter((o) => o.printCenterId === s.id);
                      const shopRevenue = shopOrders.reduce((sum, o) => sum + (o.totalAmount || 0), 0);
                      const isSuspended = s.status === "SUSPENDED";

                      return (
                        <tr key={s.id} style={{ borderBottom: "1px solid #f1f5f9" }}>
                          {/* Name & Address */}
                          <td style={{ padding: "16px 24px" }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                              <div
                                style={{
                                  width: 40,
                                  height: 40,
                                  borderRadius: "10px",
                                  background: isSuspended ? "#fee2e2" : "linear-gradient(135deg, #e0e7ff, #c7d2fe)",
                                  color: isSuspended ? "#ef4444" : "#4338ca",
                                  display: "flex",
                                  alignItems: "center",
                                  justifyContent: "center",
                                  fontWeight: 800,
                                  fontSize: 16,
                                  flexShrink: 0,
                                }}
                              >
                                {s.name.charAt(0)}
                              </div>
                              <div>
                                <div style={{ fontSize: 15, fontWeight: 700, color: "#0f172a" }}>
                                  {s.name}
                                </div>
                                <div style={{ fontSize: 12, color: "#64748b", marginTop: 2 }}>
                                  {s.address}
                                </div>
                              </div>
                            </div>
                          </td>

                          {/* Slug & Customer Link */}
                          <td style={{ padding: "16px 24px" }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                              <code
                                style={{
                                  padding: "3px 8px",
                                  borderRadius: "6px",
                                  background: "#f1f5f9",
                                  color: "#0f172a",
                                  fontSize: 12,
                                  fontWeight: 700,
                                }}
                              >
                                ?store={s.slug || slugify(s.name)}
                              </code>
                              <a
                                href={`/?store=${s.slug || slugify(s.name)}`}
                                target="_blank"
                                rel="noreferrer"
                                title="Open customer portal in new tab"
                                style={{ color: "#6366f1", display: "inline-flex" }}
                              >
                                <ExternalLink size={14} />
                              </a>
                            </div>
                          </td>

                          {/* Status */}
                          <td style={{ padding: "16px 24px" }}>
                            <button
                              type="button"
                              onClick={() => handleToggleShopStatus(s.id)}
                              style={{
                                padding: "4px 12px",
                                borderRadius: "100px",
                                border: "none",
                                background: isSuspended ? "#fee2e2" : "#dcfce7",
                                color: isSuspended ? "#b91c1c" : "#15803d",
                                fontSize: 12,
                                fontWeight: 800,
                                cursor: "pointer",
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 6,
                              }}
                            >
                              {isSuspended ? (
                                <>
                                  <XCircle size={14} /> SUSPENDED
                                </>
                              ) : (
                                <>
                                  <CheckCircle2 size={14} /> ACTIVE
                                </>
                              )}
                            </button>
                          </td>

                          {/* Orders & Revenue */}
                          <td style={{ padding: "16px 24px" }}>
                            <div style={{ fontSize: 14, fontWeight: 700, color: "#0f172a" }}>
                              {formatCurrency(shopRevenue)}
                            </div>
                            <div style={{ fontSize: 12, color: "#64748b" }}>
                              {shopOrders.length} orders
                            </div>
                          </td>

                          {/* Phone & UPI */}
                          <td style={{ padding: "16px 24px" }}>
                            <div style={{ fontSize: 13, color: "#334155", fontWeight: 600 }}>
                              {s.phone}
                            </div>
                            <div style={{ fontSize: 12, color: "#94a3b8" }}>
                              UPI: {s.upiId || "None"}
                            </div>
                          </td>

                          {/* Actions */}
                          <td style={{ padding: "16px 24px", textAlign: "right" }}>
                            <button
                              type="button"
                              onClick={() => setShopToDelete(s)}
                              title="Delete Xerox Center"
                              style={{
                                padding: "6px 10px",
                                borderRadius: "8px",
                                background: "#fee2e2",
                                color: "#b91c1c",
                                border: "none",
                                cursor: "pointer",
                                fontSize: 12,
                                fontWeight: 700,
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 4,
                              }}
                            >
                              <Trash2 size={14} /> Delete
                            </button>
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

        {/* TAB 3: ALL PLATFORM ORDERS */}
        {activeTab === "orders" && (
          <div
            style={{
              background: "white",
              borderRadius: "20px",
              boxShadow: "0 4px 20px rgba(0, 0, 0, 0.04)",
              border: "1px solid #e2e8f0",
              overflow: "hidden",
            }}
          >
            <div
              style={{
                padding: "20px 24px",
                borderBottom: "1px solid #f1f5f9",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
              }}
            >
              <div>
                <h3 style={{ fontSize: 16, fontWeight: 800, color: "#0f172a", margin: 0 }}>
                  Global Platform Orders Audit
                </h3>
                <div style={{ fontSize: 12, color: "#64748b", marginTop: 2 }}>
                  Live print queue across all registered Xerox centers
                </div>
              </div>

              <div style={{ fontSize: 13, fontWeight: 700, color: "#0f172a" }}>
                Total: {orders.length} orders
              </div>
            </div>

            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left" }}>
                <thead>
                  <tr style={{ background: "#f8fafc", borderBottom: "1px solid #e2e8f0" }}>
                    <th style={{ padding: "14px 24px", fontSize: 12, fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>
                      Order #
                    </th>
                    <th style={{ padding: "14px 24px", fontSize: 12, fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>
                      Customer
                    </th>
                    <th style={{ padding: "14px 24px", fontSize: 12, fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>
                      Target Xerox Center
                    </th>
                    <th style={{ padding: "14px 24px", fontSize: 12, fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>
                      Amount
                    </th>
                    <th style={{ padding: "14px 24px", fontSize: 12, fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>
                      Status
                    </th>
                    <th style={{ padding: "14px 24px", fontSize: 12, fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>
                      Date & Time
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {orders.length === 0 ? (
                    <tr>
                      <td colSpan={6} style={{ padding: "48px 24px", textAlign: "center", color: "#64748b" }}>
                        No platform orders placed yet.
                      </td>
                    </tr>
                  ) : (
                    orders.map((o) => {
                      const shop = shopsList.find((s) => s.id === o.printCenterId);
                      return (
                        <tr key={o.id} style={{ borderBottom: "1px solid #f1f5f9" }}>
                          <td style={{ padding: "16px 24px", fontWeight: 800, color: "#0f172a" }}>
                            #{o.orderNumber}
                          </td>
                          <td style={{ padding: "16px 24px" }}>
                            <div style={{ fontWeight: 700, color: "#334155" }}>
                              {o.customerName || "Walk-in Customer"}
                            </div>
                            <div style={{ fontSize: 11, color: "#94a3b8" }}>
                              ID: {o.customerId.slice(0, 10)}
                            </div>
                          </td>
                          <td style={{ padding: "16px 24px" }}>
                            <span
                              style={{
                                padding: "4px 10px",
                                borderRadius: "6px",
                                background: "#f1f5f9",
                                fontSize: 13,
                                fontWeight: 700,
                                color: "#475569",
                              }}
                            >
                              {shop ? shop.name : o.printCenterId}
                            </span>
                          </td>
                          <td style={{ padding: "16px 24px", fontWeight: 800, color: "#059669" }}>
                            {formatCurrency(o.totalAmount)}
                          </td>
                          <td style={{ padding: "16px 24px" }}>
                            <span
                              style={{
                                padding: "4px 10px",
                                borderRadius: "100px",
                                fontSize: 11,
                                fontWeight: 800,
                                textTransform: "uppercase",
                                background:
                                  o.status === "COMPLETED"
                                    ? "#dcfce7"
                                    : o.status === "PRINTING"
                                    ? "#dbeafe"
                                    : "#fef3c7",
                                color:
                                  o.status === "COMPLETED"
                                    ? "#166534"
                                    : o.status === "PRINTING"
                                    ? "#1e40af"
                                    : "#92400e",
                              }}
                            >
                              {o.status.replace("_", " ")}
                            </span>
                          </td>
                          <td style={{ padding: "16px 24px", fontSize: 12, color: "#64748b" }}>
                            {formatRelativeTime(o.createdAt)}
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
      </div>

      {/* Delete User Confirmation Modal */}
      {userToDelete && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            backgroundColor: "rgba(15, 23, 42, 0.65)",
            backdropFilter: "blur(6px)",
            zIndex: 9999,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 20,
          }}
        >
          <div
            className="pf-animate-in"
            style={{
              background: "white",
              borderRadius: "20px",
              padding: "28px",
              maxWidth: 440,
              width: "100%",
              boxShadow: "0 20px 40px rgba(0,0,0,0.2)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 12, color: "#dc2626", marginBottom: 16 }}>
              <AlertTriangle size={24} />
              <h3 style={{ fontSize: 18, fontWeight: 800, margin: 0 }}>Delete User Account?</h3>
            </div>
            <p style={{ fontSize: 14, color: "#475569", lineHeight: 1.5, marginBottom: 24 }}>
              Are you sure you want to permanently delete <strong>{userToDelete.fullName}</strong> ({userToDelete.email})?
              This action cannot be undone.
            </p>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 12 }}>
              <button
                type="button"
                onClick={() => setUserToDelete(null)}
                style={{
                  padding: "10px 18px",
                  borderRadius: "10px",
                  background: "#f1f5f9",
                  border: "none",
                  fontWeight: 600,
                  fontSize: 14,
                  cursor: "pointer",
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmDeleteUser}
                style={{
                  padding: "10px 20px",
                  borderRadius: "10px",
                  background: "#dc2626",
                  color: "white",
                  border: "none",
                  fontWeight: 700,
                  fontSize: 14,
                  cursor: "pointer",
                }}
              >
                Yes, Delete Account
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Shop Confirmation Modal */}
      {shopToDelete && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            backgroundColor: "rgba(15, 23, 42, 0.65)",
            backdropFilter: "blur(6px)",
            zIndex: 9999,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 20,
          }}
        >
          <div
            className="pf-animate-in"
            style={{
              background: "white",
              borderRadius: "20px",
              padding: "28px",
              maxWidth: 440,
              width: "100%",
              boxShadow: "0 20px 40px rgba(0,0,0,0.2)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 12, color: "#dc2626", marginBottom: 16 }}>
              <AlertTriangle size={24} />
              <h3 style={{ fontSize: 18, fontWeight: 800, margin: 0 }}>Delete Xerox Center?</h3>
            </div>
            <p style={{ fontSize: 14, color: "#475569", lineHeight: 1.5, marginBottom: 24 }}>
              Are you sure you want to permanently delete the print center <strong>{shopToDelete.name}</strong>?
              Customers visiting its store link will no longer be able to place orders.
            </p>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 12 }}>
              <button
                type="button"
                onClick={() => setShopToDelete(null)}
                style={{
                  padding: "10px 18px",
                  borderRadius: "10px",
                  background: "#f1f5f9",
                  border: "none",
                  fontWeight: 600,
                  fontSize: 14,
                  cursor: "pointer",
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmDeleteShop}
                style={{
                  padding: "10px 20px",
                  borderRadius: "10px",
                  background: "#dc2626",
                  color: "white",
                  border: "none",
                  fontWeight: 700,
                  fontSize: 14,
                  cursor: "pointer",
                }}
              >
                Yes, Delete Shop
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add User / Shop Modal */}
      {showAddUserModal && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            backgroundColor: "rgba(15, 23, 42, 0.65)",
            backdropFilter: "blur(6px)",
            zIndex: 9999,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 20,
          }}
        >
          <div
            className="pf-animate-in"
            style={{
              background: "white",
              borderRadius: "24px",
              padding: "32px",
              maxWidth: 500,
              width: "100%",
              boxShadow: "0 25px 50px -12px rgba(0,0,0,0.25)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 20 }}>
              <h3 style={{ fontSize: 20, fontWeight: 900, color: "#0f172a", margin: 0 }}>
                Register New User / Shop
              </h3>
              <button
                type="button"
                onClick={() => setShowAddUserModal(false)}
                style={{ background: "none", border: "none", color: "#64748b", cursor: "pointer", fontSize: 18 }}
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateUser}>
              <div style={{ marginBottom: 16 }}>
                <label style={{ display: "block", fontSize: 13, fontWeight: 700, color: "#1e293b", marginBottom: 6 }}>
                  Full Name *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Anand Xerox Manager"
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
                  placeholder="e.g. anand@xeroxhub.in"
                  value={newUserEmail}
                  onChange={(e) => setNewUserEmail(e.target.value)}
                  style={{ width: "100%", padding: "10px 14px", borderRadius: "10px", border: "1.5px solid #cbd5e1", fontSize: 14 }}
                />
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14, marginBottom: 16 }}>
                <div>
                  <label style={{ display: "block", fontSize: 13, fontWeight: 700, color: "#1e293b", marginBottom: 6 }}>
                    Phone
                  </label>
                  <input
                    type="tel"
                    placeholder="+91 98765 00000"
                    value={newUserPhone}
                    onChange={(e) => setNewUserPhone(e.target.value)}
                    style={{ width: "100%", padding: "10px 14px", borderRadius: "10px", border: "1.5px solid #cbd5e1", fontSize: 14 }}
                  />
                </div>

                <div>
                  <label style={{ display: "block", fontSize: 13, fontWeight: 700, color: "#1e293b", marginBottom: 6 }}>
                    Role
                  </label>
                  <select
                    value={newUserRole}
                    onChange={(e) => setNewUserRole(e.target.value as UserRole)}
                    style={{ width: "100%", padding: "10px 14px", borderRadius: "10px", border: "1.5px solid #cbd5e1", fontSize: 14 }}
                  >
                    <option value="PRINT_CENTER_OWNER">PRINT_CENTER_OWNER</option>
                    <option value="ADMIN">ADMIN</option>
                    <option value="CUSTOMER">CUSTOMER</option>
                  </select>
                </div>
              </div>

              {newUserRole === "PRINT_CENTER_OWNER" && (
                <div style={{ marginBottom: 20 }}>
                  <label style={{ display: "block", fontSize: 13, fontWeight: 700, color: "#1e293b", marginBottom: 6 }}>
                    Xerox Center Name (Optional)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Anand Digital Xerox"
                    value={newUserShopName}
                    onChange={(e) => setNewUserShopName(e.target.value)}
                    style={{ width: "100%", padding: "10px 14px", borderRadius: "10px", border: "1.5px solid #cbd5e1", fontSize: 14 }}
                  />
                </div>
              )}

              <div style={{ display: "flex", justifyContent: "flex-end", gap: 12, marginTop: 24 }}>
                <button
                  type="button"
                  onClick={() => setShowAddUserModal(false)}
                  style={{
                    padding: "10px 18px",
                    borderRadius: "10px",
                    background: "#f1f5f9",
                    border: "none",
                    fontWeight: 600,
                    fontSize: 14,
                    cursor: "pointer",
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  style={{
                    padding: "10px 22px",
                    borderRadius: "10px",
                    background: "linear-gradient(135deg, #6366f1, #8b5cf6)",
                    color: "white",
                    border: "none",
                    fontWeight: 700,
                    fontSize: 14,
                    cursor: "pointer",
                  }}
                >
                  Create User
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
