"use client";

import React, { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { Clock, Megaphone, RefreshCw, Tv } from "lucide-react";
import type { PublicQueueBoardData } from "@/lib/types/setu";

export default function PublicShopQueueBoardPage() {
  const params = useParams<{ slug: string }>();
  const shopSlug = params?.slug || "";

  const [board, setBoard] = useState<PublicQueueBoardData | null>(null);
  const [errorMsg, setErrorMsg] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!shopSlug) return;
    let active = true;

    const loadBoard = async () => {
      try {
        const res = await fetch(
          `/api/setu/tokens/public?shop=${encodeURIComponent(shopSlug)}`,
          { cache: "no-store" }
        );
        const json = (await res.json().catch(() => ({}))) as {
          success?: boolean;
          board?: PublicQueueBoardData;
          error?: string;
        };
        if (!active) return;
        if (!res.ok || !json.success || !json.board) {
          setErrorMsg(json.error || "Queue display not found");
        } else {
          setBoard(json.board);
          setErrorMsg("");
        }
      } catch {
        if (active) setErrorMsg("Unable to connect to live queue display");
      } finally {
        if (active) setLoading(false);
      }
    };

    void loadBoard();
    const timer = setInterval(() => void loadBoard(), 6000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [shopSlug]);

  return (
    <div
      style={{
        minHeight: "100vh",
        background: "#0f172a",
        color: "#f8fafc",
        padding: "28px 32px",
        fontFamily: "Inter, system-ui, sans-serif",
      }}
    >
      <div style={{ maxWidth: 1200, margin: "0 auto", display: "flex", flexDirection: "column", gap: 28 }}>
        {/* Header Bar */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 16,
            borderBottom: "1px solid rgba(255,255,255,0.1)",
            paddingBottom: 18,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <div
              style={{
                width: 48,
                height: 48,
                borderRadius: 14,
                background: "linear-gradient(135deg, #6366f1, #7c3aed)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Tv size={24} color="#ffffff" />
            </div>
            <div>
              <h1 style={{ margin: 0, fontSize: 28, fontWeight: 900, letterSpacing: "-0.02em" }}>
                {board?.shopName || "PrintFlow Setu Kendra"}
              </h1>
              <div style={{ fontSize: 14, color: "#94a3b8" }}>
                Live Counter Token Board • {board?.dateKey || "Today"}
              </div>
            </div>
          </div>

          {board && (
            <div style={{ display: "flex", gap: 16 }}>
              <div style={{ padding: "10px 18px", borderRadius: 12, background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.1)", textAlign: "center" }}>
                <div style={{ fontSize: 11, color: "#94a3b8", fontWeight: 700 }}>WAITING</div>
                <div style={{ fontSize: 24, fontWeight: 900, color: "#f8fafc" }}>{board.stats.waitingCount}</div>
              </div>
              <div style={{ padding: "10px 18px", borderRadius: 12, background: "rgba(16, 185, 129, 0.14)", border: "1px solid rgba(16, 185, 129, 0.3)", textAlign: "center" }}>
                <div style={{ fontSize: 11, color: "#6ee7b7", fontWeight: 700 }}>COMPLETED</div>
                <div style={{ fontSize: 24, fontWeight: 900, color: "#34d399" }}>{board.stats.completedToday}</div>
              </div>
            </div>
          )}
        </div>

        {loading ? (
          <div style={{ padding: 60, textAlign: "center", color: "#94a3b8", fontSize: 18 }}>
            <RefreshCw size={26} style={{ marginBottom: 10 }} />
            <div>Loading live queue status...</div>
          </div>
        ) : errorMsg ? (
          <div style={{ padding: 36, borderRadius: 16, background: "rgba(239, 68, 68, 0.12)", border: "1px solid rgba(239, 68, 68, 0.3)", textAlign: "center", fontSize: 16 }}>
            {errorMsg}
          </div>
        ) : board ? (
          <div style={{ display: "grid", gridTemplateColumns: "1.2fr 1fr", gap: 24, alignItems: "start" }}>
            {/* Now Serving */}
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 15, fontWeight: 800, color: "#a5b4fc", letterSpacing: "0.06em" }}>
                <Megaphone size={18} /> NOW SERVING / CALLING
              </div>
              {board.countersServing.length === 0 ? (
                <div style={{ padding: 36, borderRadius: 20, background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)", fontSize: 16, color: "#94a3b8", textAlign: "center" }}>
                  No counters currently calling a token.
                </div>
              ) : (
                board.countersServing.map((item) => (
                  <div
                    key={`${item.counterNumber}_${item.displayCode}`}
                    style={{
                      padding: "24px 28px",
                      borderRadius: 20,
                      background:
                        item.status === "CALLING"
                          ? "linear-gradient(135deg, rgba(245, 158, 11, 0.22), rgba(217, 119, 6, 0.18))"
                          : "linear-gradient(135deg, rgba(99, 102, 241, 0.22), rgba(79, 70, 229, 0.18))",
                      border:
                        item.status === "CALLING"
                          ? "2px solid rgba(251, 191, 36, 0.65)"
                          : "2px solid rgba(129, 140, 248, 0.45)",
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: 16,
                    }}
                  >
                    <div>
                      <div style={{ fontSize: 14, fontWeight: 800, color: "#cbd5e1", textTransform: "uppercase" }}>
                        Counter {item.counterNumber} • {item.status}
                      </div>
                      <div style={{ fontSize: 17, fontWeight: 600, color: "#f1f5f9", marginTop: 4 }}>
                        {item.serviceName}
                      </div>
                    </div>
                    <div style={{ fontSize: 48, fontWeight: 900, letterSpacing: "-0.02em", color: "#ffffff" }}>
                      {item.displayCode}
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Upcoming Waiting Queue */}
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 15, fontWeight: 800, color: "#94a3b8", letterSpacing: "0.06em" }}>
                <Clock size={18} /> NEXT IN QUEUE ({board.waitingList.length})
              </div>
              <div style={{ borderRadius: 20, background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)", overflow: "hidden" }}>
                {board.waitingList.length === 0 ? (
                  <div style={{ padding: 36, textAlign: "center", color: "#64748b", fontSize: 15 }}>
                    No citizens waiting in queue.
                  </div>
                ) : (
                  board.waitingList.map((w, idx) => (
                    <div
                      key={`${w.displayCode}_${idx}`}
                      style={{
                        padding: "14px 20px",
                        borderBottom: idx < board.waitingList.length - 1 ? "1px solid rgba(255,255,255,0.07)" : "none",
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                        <span style={{ fontSize: 22, fontWeight: 900, color: w.priority ? "#fbbf24" : "#e2e8f0" }}>
                          {w.displayCode}
                        </span>
                        <span style={{ fontSize: 15, color: "#cbd5e1" }}>{w.serviceName}</span>
                      </div>
                      <span style={{ fontSize: 13, color: "#94a3b8", fontWeight: 600 }}>
                        ~{w.estimatedWaitMins} min
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
