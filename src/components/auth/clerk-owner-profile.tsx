"use client";

import React, { useState, useRef, useEffect } from "react";
import { UserButton, useUser, useClerk } from "@clerk/nextjs";
import { Settings, LogOut, ChevronUp } from "lucide-react";
import { useAuth } from "@/contexts/auth-context";

interface ClerkOwnerSidebarFooterProps {
  onNavigateTab?: (tab: "dashboard" | "queue" | "services" | "analytics" | "settings") => void;
  onOpenProfile?: () => void;
}

export function ClerkOwnerTopNav({ onOpenProfile }: { onOpenProfile?: () => void }) {
  const publishableKey = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;
  const isConfigured = Boolean(publishableKey) && !publishableKey?.includes("placeholder");

  if (!isConfigured) return null;

  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
      {onOpenProfile && (
        <button
          type="button"
          onClick={onOpenProfile}
          className="pf-btn pf-btn-ghost pf-btn-sm"
          style={{
            fontSize: 12,
            fontWeight: 600,
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            padding: "6px 12px",
            borderRadius: "var(--pf-radius-md)",
            border: "1px solid var(--pf-border-subtle)",
            background: "rgba(255, 255, 255, 0.8)",
            boxShadow: "0 1px 2px rgba(0,0,0,0.04)",
          }}
          title="Open Settings"
        >
          <Settings size={14} color="#6366f1" />
          <span>Settings</span>
        </button>
      )}
      <UserButton
        appearance={{
          elements: {
            userButtonAvatarBox: {
              width: 32,
              height: 32,
              borderRadius: "50%",
              boxShadow: "0 1px 3px rgba(0,0,0,0.1)",
            },
          },
        }}
      />
    </div>
  );
}

export function ClerkOwnerSidebarFooter({ onNavigateTab, onOpenProfile }: ClerkOwnerSidebarFooterProps) {
  const publishableKey = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;
  const isConfigured = Boolean(publishableKey) && !publishableKey?.includes("placeholder");

  if (!isConfigured) {
    return <FallbackOwnerFooter onNavigateTab={onNavigateTab} onOpenProfile={onOpenProfile} />;
  }

  return <ClerkOwnerSidebarFooterInternal onNavigateTab={onNavigateTab} onOpenProfile={onOpenProfile} />;
}

function ClerkOwnerSidebarFooterInternal({ onNavigateTab }: ClerkOwnerSidebarFooterProps) {
  const { user: clerkUser } = useUser();
  const clerk = useClerk();
  const { logout } = useAuth();

  const [menuOpen, setMenuOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const [customName, setCustomName] = useState<string>(() => {
    try {
      const saved = localStorage.getItem("printflow_shop_info");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.ownerName && parsed.ownerName.trim()) {
          return parsed.ownerName.trim();
        }
      }
    } catch {}
    return "";
  });

  useEffect(() => {
    const handleUpdate = (e: Event) => {
      const customEvent = e as CustomEvent<{ ownerName?: string }>;
      if (customEvent.detail?.ownerName) {
        setCustomName(customEvent.detail.ownerName.trim());
      } else {
        try {
          const saved = localStorage.getItem("printflow_shop_info");
          if (saved) {
            const parsed = JSON.parse(saved);
            if (parsed.ownerName) setCustomName(parsed.ownerName.trim());
          }
        } catch {}
      }
    };
    window.addEventListener("printflow:profile-update", handleUpdate);
    window.addEventListener("storage", handleUpdate);
    return () => {
      window.removeEventListener("printflow:profile-update", handleUpdate);
      window.removeEventListener("storage", handleUpdate);
    };
  }, []);

  const displayName = customName || clerkUser?.fullName || clerkUser?.firstName || clerkUser?.username || "sudhanshu kumar";
  const displayEmail = clerkUser?.primaryEmailAddress?.emailAddress || "sudhanshukumar0430@gmail.com";

  // Compute initials (e.g. "sudhanshu kumar" -> "SK", "Aeonlab" -> "A")
  const parts = displayName.trim().split(" ");
  const avatarInitials = parts.length > 1
    ? (parts[0][0] + parts[1][0]).toUpperCase()
    : displayName.slice(0, 2).toUpperCase();

  // Truncate email e.g. "sudhanshukumar043..."
  const displayEmailTruncated = displayEmail.length > 18
    ? displayEmail.slice(0, 18) + "..."
    : displayEmail;

  // Close popup menu on click outside
  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };

    if (menuOpen) {
      document.addEventListener("mousedown", handleOutsideClick);
    }
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
    };
  }, [menuOpen]);

  const handleSignOut = async () => {
    setMenuOpen(false);
    try {
      await clerk.signOut();
    } catch {}
    logout();
  };

  const handleOpenSettings = () => {
    setMenuOpen(false);
    if (onNavigateTab) {
      onNavigateTab("settings");
    }
  };

  return (
    <div ref={containerRef} style={{ position: "relative", width: "100%" }}>
      {/* Popover Menu (Matching Screenshot 2) */}
      {menuOpen && (
        <div
          className="pf-animate-in"
          style={{
            position: "absolute",
            bottom: "calc(100% + 10px)",
            left: 0,
            right: 0,
            zIndex: 60,
            background: "white",
            borderRadius: "16px",
            boxShadow: "0 12px 30px -5px rgba(0, 0, 0, 0.12), 0 0 0 1px rgba(0, 0, 0, 0.05)",
            padding: "8px",
            overflow: "hidden",
          }}
        >
          {/* Settings option */}
          <button
            type="button"
            onClick={handleOpenSettings}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 12,
              padding: "10px 14px",
              width: "100%",
              background: "none",
              border: "none",
              borderRadius: "10px",
              cursor: "pointer",
              textAlign: "left",
              color: "#0f172a",
              fontWeight: 700,
              fontSize: 14,
              transition: "background 0.15s ease",
            }}
            onMouseEnter={(e) => (e.currentTarget.style.background = "#f8fafc")}
            onMouseLeave={(e) => (e.currentTarget.style.background = "none")}
          >
            <Settings size={18} color="#0f172a" />
            <span>Settings</span>
          </button>

          {/* Divider */}
          <div style={{ height: 1, background: "#f1f5f9", margin: "4px 8px" }} />

          {/* Sign Out option */}
          <button
            type="button"
            onClick={handleSignOut}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 12,
              padding: "10px 14px",
              width: "100%",
              background: "none",
              border: "none",
              borderRadius: "10px",
              cursor: "pointer",
              textAlign: "left",
              color: "#ef4444",
              fontWeight: 700,
              fontSize: 14,
              transition: "background 0.15s ease",
            }}
            onMouseEnter={(e) => (e.currentTarget.style.background = "rgba(239, 68, 68, 0.06)")}
            onMouseLeave={(e) => (e.currentTarget.style.background = "none")}
          >
            <LogOut size={18} color="#ef4444" />
            <span>Sign Out</span>
          </button>
        </div>
      )}

      {/* Main Bottom User Card (Matching Screenshot 1 & 2) */}
      <div
        onClick={() => setMenuOpen(!menuOpen)}
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "10px 12px",
          width: "100%",
          borderRadius: "16px",
          border: "1px solid #e2e8f0",
          backgroundColor: "#f8fafc",
          cursor: "pointer",
          transition: "all 0.15s ease",
          userSelect: "none",
          boxShadow: menuOpen ? "0 4px 14px rgba(0,0,0,0.06)" : "none",
        }}
        onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = "#f1f5f9")}
        onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "#f8fafc")}
        title="Settings & Account"
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10, overflow: "hidden", minWidth: 0, flex: 1 }}>
          {/* Rounded Square Purple Avatar (Screenshot 1 & 2) */}
          <div
            style={{
              width: 36,
              height: 36,
              borderRadius: "10px",
              background: "var(--pf-accent-gradient, linear-gradient(135deg, #6366f1, #7c3aed))",
              color: "white",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontWeight: 800,
              fontSize: 13,
              letterSpacing: "0.02em",
              flexShrink: 0,
              boxShadow: "0 2px 8px var(--pf-accent-shadow, rgba(99, 102, 241, 0.3))",
              overflow: "hidden",
            }}
          >
            {clerkUser?.imageUrl ? (
              <img src={clerkUser.imageUrl} alt="Avatar" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
            ) : (
              avatarInitials
            )}
          </div>

          <div style={{ overflow: "hidden", minWidth: 0, flex: 1 }}>
            <div
              style={{
                fontSize: 13,
                fontWeight: 700,
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
                color: "#0f172a",
              }}
              title={displayName}
            >
              {displayName}
            </div>
            <div
              style={{
                fontSize: 11,
                color: "#64748b",
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
              }}
              title={displayEmail}
            >
              {displayEmailTruncated}
            </div>
          </div>
        </div>

        <div
          style={{
            color: "#64748b",
            transform: menuOpen ? "rotate(180deg)" : "rotate(0deg)",
            transition: "transform 0.2s ease",
            padding: 2,
            display: "flex",
            alignItems: "center",
          }}
        >
          <ChevronUp size={15} />
        </div>
      </div>

      {/* Powered by Aeons Lab text (Screenshot 1 & 2) */}
      <div
        style={{
          textAlign: "center",
          marginTop: 10,
          fontSize: 10,
          fontWeight: 700,
          color: "#94a3b8",
          letterSpacing: "0.08em",
          textTransform: "uppercase",
        }}
      >
        POWERED BY AEONS LAB
      </div>
    </div>
  );
}

function FallbackOwnerFooter({ onNavigateTab }: ClerkOwnerSidebarFooterProps) {
  const { user: localUser, logout } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const [customName, setCustomName] = useState<string>(() => {
    try {
      const saved = localStorage.getItem("printflow_shop_info");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.ownerName && parsed.ownerName.trim()) {
          return parsed.ownerName.trim();
        }
      }
    } catch {}
    return "";
  });

  useEffect(() => {
    const handleUpdate = (e: Event) => {
      const customEvent = e as CustomEvent<{ ownerName?: string }>;
      if (customEvent.detail?.ownerName) {
        setCustomName(customEvent.detail.ownerName.trim());
      } else {
        try {
          const saved = localStorage.getItem("printflow_shop_info");
          if (saved) {
            const parsed = JSON.parse(saved);
            if (parsed.ownerName) setCustomName(parsed.ownerName.trim());
          }
        } catch {}
      }
    };
    window.addEventListener("printflow:profile-update", handleUpdate);
    window.addEventListener("storage", handleUpdate);
    return () => {
      window.removeEventListener("printflow:profile-update", handleUpdate);
      window.removeEventListener("storage", handleUpdate);
    };
  }, []);

  const displayName = customName || localUser?.fullName || "sudhanshu kumar";
  const displayEmail = localUser?.email || "sudhanshukumar0430@gmail.com";
  const parts = displayName.trim().split(" ");
  const avatarInitials = parts.length > 1
    ? (parts[0][0] + parts[1][0]).toUpperCase()
    : displayName.slice(0, 2).toUpperCase();

  const displayEmailTruncated = displayEmail.length > 18
    ? displayEmail.slice(0, 18) + "..."
    : displayEmail;

  return (
    <div ref={containerRef} style={{ position: "relative", width: "100%" }}>
      {menuOpen && (
        <div
          className="pf-animate-in"
          style={{
            position: "absolute",
            bottom: "calc(100% + 10px)",
            left: 0,
            right: 0,
            zIndex: 60,
            background: "white",
            borderRadius: "16px",
            boxShadow: "0 12px 30px -5px rgba(0, 0, 0, 0.12)",
            padding: "8px",
          }}
        >
          <button
            type="button"
            onClick={() => {
              setMenuOpen(false);
              if (onNavigateTab) onNavigateTab("settings");
            }}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 12,
              padding: "10px 14px",
              width: "100%",
              background: "none",
              border: "none",
              borderRadius: "10px",
              cursor: "pointer",
              textAlign: "left",
              color: "#0f172a",
              fontWeight: 700,
              fontSize: 14,
            }}
          >
            <Settings size={18} color="#0f172a" />
            <span>Settings</span>
          </button>
          <div style={{ height: 1, background: "#f1f5f9", margin: "4px 8px" }} />
          <button
            type="button"
            onClick={logout}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 12,
              padding: "10px 14px",
              width: "100%",
              background: "none",
              border: "none",
              borderRadius: "10px",
              cursor: "pointer",
              textAlign: "left",
              color: "#ef4444",
              fontWeight: 700,
              fontSize: 14,
            }}
          >
            <LogOut size={18} color="#ef4444" />
            <span>Sign Out</span>
          </button>
        </div>
      )}

      <div
        onClick={() => setMenuOpen(!menuOpen)}
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "10px 12px",
          width: "100%",
          borderRadius: "16px",
          border: "1px solid #e2e8f0",
          backgroundColor: "#f8fafc",
          cursor: "pointer",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10, overflow: "hidden" }}>
          <div
            style={{
              width: 36,
              height: 36,
              borderRadius: "10px",
              background: "var(--pf-accent-gradient, linear-gradient(135deg, #6366f1, #7c3aed))",
              color: "white",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontWeight: 800,
              fontSize: 13,
              boxShadow: "0 2px 8px var(--pf-accent-shadow, rgba(99, 102, 241, 0.3))",
            }}
          >
            {avatarInitials}
          </div>
          <div style={{ overflow: "hidden" }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: "#0f172a", whiteSpace: "nowrap" }}>
              {displayName}
            </div>
            <div style={{ fontSize: 11, color: "#64748b", whiteSpace: "nowrap" }}>
              {displayEmailTruncated}
            </div>
          </div>
        </div>
        <ChevronUp size={15} color="#64748b" />
      </div>

      <div
        style={{
          textAlign: "center",
          marginTop: 10,
          fontSize: 10,
          fontWeight: 700,
          color: "#94a3b8",
          letterSpacing: "0.08em",
          textTransform: "uppercase",
        }}
      >
        POWERED BY AEONS LAB
      </div>
    </div>
  );
}
