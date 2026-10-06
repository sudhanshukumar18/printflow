"use client";

import React, { useEffect, useState } from "react";
import { WifiOff, RefreshCw, Printer } from "lucide-react";

export function ServiceWorkerCleanup() {
  const [isOffline, setIsOffline] = useState(false);
  const [isReconnecting, setIsReconnecting] = useState(false);

  useEffect(() => {
    // 1. Automatically unregister any legacy or rogue Service Workers (e.g., SmileSync on localhost)
    if (typeof window !== "undefined" && "serviceWorker" in navigator) {
      navigator.serviceWorker.getRegistrations().then((registrations) => {
        for (const registration of registrations) {
          registration.unregister().then((success) => {
            if (success) {
              console.log("PrintFlow: Unregistered legacy service worker on localhost");
            }
          });
        }
      });

      // Clear old Cache Storage entries
      if ("caches" in window) {
        caches.keys().then((cacheNames) => {
          for (const name of cacheNames) {
            caches.delete(name);
            console.log(`PrintFlow: Purged legacy cache "${name}"`);
          }
        });
      }
    }

    // 2. Track real-time online / offline status
    const updateOnlineStatus = () => {
      setIsOffline(!navigator.onLine);
    };

    updateOnlineStatus();
    window.addEventListener("online", updateOnlineStatus);
    window.addEventListener("offline", updateOnlineStatus);

    return () => {
      window.removeEventListener("online", updateOnlineStatus);
      window.removeEventListener("offline", updateOnlineStatus);
    };
  }, []);

  const handleReconnect = () => {
    setIsReconnecting(true);
    setTimeout(() => {
      if (navigator.onLine) {
        setIsOffline(false);
        window.location.reload();
      } else {
        setIsReconnecting(false);
      }
    }, 800);
  };

  if (!isOffline) {
    return null;
  }

  // Branded PrintFlow Offline Screen (replacing SmileSync)
  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        backgroundColor: "rgba(248, 250, 252, 0.95)",
        backdropFilter: "blur(12px)",
        zIndex: 99999,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        padding: "24px",
      }}
    >
      <div
        className="pf-animate-in"
        style={{
          background: "#ffffff",
          borderRadius: "28px",
          padding: "48px 40px",
          maxWidth: "480px",
          width: "100%",
          textAlign: "center",
          boxShadow: "0 20px 40px -15px rgba(2, 132, 199, 0.12), 0 0 0 1px rgba(226, 232, 240, 0.8)",
        }}
      >
        {/* Badge */}
        <div
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 8,
            padding: "5px 14px",
            borderRadius: "100px",
            background: "#eff6ff",
            color: "#0284c7",
            fontSize: 11,
            fontWeight: 800,
            letterSpacing: "0.08em",
            textTransform: "uppercase",
            marginBottom: 24,
          }}
        >
          CONNECTION ALERT
        </div>

        {/* Icon */}
        <div
          style={{
            width: 72,
            height: 72,
            borderRadius: "22px",
            background: "linear-gradient(135deg, #e0f2fe 0%, #dbeafe 100%)",
            color: "#0284c7",
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            marginBottom: 24,
            boxShadow: "0 8px 16px rgba(2, 132, 199, 0.15)",
          }}
        >
          <WifiOff size={32} strokeWidth={2.2} />
        </div>

        {/* Heading */}
        <h2
          style={{
            fontSize: 26,
            fontWeight: 900,
            color: "#0f172a",
            margin: "0 0 10px 0",
            letterSpacing: "-0.02em",
          }}
        >
          You're Offline
        </h2>

        {/* Description */}
        <p
          style={{
            fontSize: 14,
            color: "#64748b",
            lineHeight: 1.6,
            margin: "0 0 28px 0",
          }}
        >
          <strong>PrintFlow</strong> requires an active internet connection to synchronize customer print orders, document queues, and UPI payments across your counter.
        </p>

        {/* Reconnect Button */}
        <button
          type="button"
          onClick={handleReconnect}
          disabled={isReconnecting}
          style={{
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 10,
            width: "100%",
            padding: "14px 24px",
            borderRadius: "14px",
            background: "linear-gradient(135deg, #0284c7 0%, #2563eb 100%)",
            color: "#ffffff",
            fontSize: 15,
            fontWeight: 800,
            border: "none",
            cursor: isReconnecting ? "wait" : "pointer",
            boxShadow: "0 8px 20px rgba(37, 99, 235, 0.3)",
            transition: "transform 0.15s ease",
          }}
        >
          <RefreshCw
            size={18}
            className={isReconnecting ? "pf-animate-spin" : ""}
          />
          <span>{isReconnecting ? "Checking Connection..." : "Reconnect Now"}</span>
        </button>

        {/* Brand Footer */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 6,
            marginTop: 32,
            fontSize: 11,
            fontWeight: 800,
            color: "#94a3b8",
            letterSpacing: "0.08em",
            textTransform: "uppercase",
          }}
        >
          <Printer size={13} />
          <span>PrintFlow Operating System</span>
        </div>
      </div>
    </div>
  );
}
