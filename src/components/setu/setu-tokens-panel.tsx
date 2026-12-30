"use client";

import React, { useState, useMemo } from "react";
import {
  Ticket,
  Plus,
  Megaphone,
  CheckCircle2,
  XCircle,
  Play,
  Tv,
  Copy,
  RefreshCw,
  Star,
} from "lucide-react";
import {
  useIssueTokenMutation,
  useSetuGovServicesQuery,
  useSetuTokensQuery,
  useTokenActionMutation,
} from "@/hooks/setu/use-setu-data";
import { SetuEmptyState, SetuErrorBanner, SetuModal } from "./setu-ui-primitives";
import type { SetuToken } from "@/lib/types/setu";

const COUNTERS = [1, 2, 3];

export function SetuTokensPanel({
  shopId,
  shopSlug,
}: {
  shopId: string;
  shopSlug: string;
}) {
  const [showIssueModal, setShowIssueModal] = useState(false);
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [serviceName, setServiceName] = useState("Setu Counter Desk");
  const [counterNumber, setCounterNumber] = useState(1);
  const [priority, setPriority] = useState(false);
  const [copiedBoardLink, setCopiedBoardLink] = useState(false);
  const [actionError, setActionError] = useState("");

  const { data, isLoading, error, refetch } = useSetuTokensQuery(shopId);
  const { data: govServices = [] } = useSetuGovServicesQuery(shopId);
  const issueMutation = useIssueTokenMutation(shopId);
  const actionMutation = useTokenActionMutation(shopId);

  const tokens = useMemo(() => data?.tokens || [], [data]);
  const waitingTokens = useMemo(
    () => tokens.filter((t) => t.status === "WAITING"),
    [tokens]
  );

  const counterActiveMap = useMemo(() => {
    const map = new Map<number, SetuToken>();
    for (const c of COUNTERS) {
      const tok = tokens.find(
        (t) => t.counterNumber === c && (t.status === "CALLING" || t.status === "SERVING")
      );
      if (tok) map.set(c, tok);
    }
    return map;
  }, [tokens]);

  const publicQueuePath = `/queue/${encodeURIComponent(shopSlug || shopId)}`;

  const handleCopyDisplayUrl = () => {
    if (typeof window === "undefined") return;
    const url = `${window.location.origin}${publicQueuePath}`;
    void navigator.clipboard?.writeText(url);
    setCopiedBoardLink(true);
    setTimeout(() => setCopiedBoardLink(false), 2000);
  };

  const handleIssueToken = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionError("");
    try {
      await issueMutation.mutateAsync({
        shopId,
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim() || undefined,
        serviceName: serviceName.trim(),
        counterNumber,
        priority,
      });
      setShowIssueModal(false);
      setCustomerName("");
      setCustomerPhone("");
      setPriority(false);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to issue token");
    }
  };

  const handleCallNext = async (cnt: number) => {
    setActionError("");
    try {
      await actionMutation.mutateAsync({
        action: "CALL_NEXT",
        shopId,
        counterNumber: cnt,
      });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to call next token");
    }
  };

  const handleStatusUpdate = async (
    tokenId: string,
    status: SetuToken["status"]
  ) => {
    setActionError("");
    try {
      await actionMutation.mutateAsync({
        shopId,
        tokenId,
        status,
      });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to update token");
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <div>
          <h2 style={{ fontSize: 20, fontWeight: 800, color: "#0f172a", margin: 0 }}>
            Walk-In Token &amp; Counter Queue
          </h2>
          <p style={{ fontSize: 13, color: "#64748b", margin: "4px 0 0 0" }}>
            Issue counter tokens, call next waiting citizens per desk, and display live status on lobby screens.
          </p>
        </div>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button
            type="button"
            onClick={() => void refetch()}
            className="pf-btn pf-btn-secondary"
            title="Refresh queue"
          >
            <RefreshCw size={14} /> Refresh
          </button>
          <button
            type="button"
            onClick={handleCopyDisplayUrl}
            className="pf-btn pf-btn-secondary"
          >
            <Copy size={14} /> {copiedBoardLink ? "Copied TV URL!" : "Copy TV Link"}
          </button>
          <a
            href={publicQueuePath}
            target="_blank"
            rel="noreferrer"
            className="pf-btn pf-btn-secondary"
            style={{ textDecoration: "none" }}
          >
            <Tv size={15} /> Open Live TV Display
          </a>
          <button
            type="button"
            onClick={() => {
              setActionError("");
              setShowIssueModal(true);
            }}
            className="pf-btn pf-btn-primary"
          >
            <Plus size={15} /> Issue Token
          </button>
        </div>
      </div>

      {(actionError || error) && (
        <SetuErrorBanner
          message={actionError || (error instanceof Error ? error.message : "Failed to load queue")}
        />
      )}

      {/* Multi-Counter Calling Desk */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 14 }}>
        {COUNTERS.map((cnt) => {
          const activeTok = counterActiveMap.get(cnt);
          return (
            <div key={cnt} className="pf-card" style={{ padding: 18, display: "flex", flexDirection: "column", gap: 12 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ fontSize: 12, fontWeight: 800, color: "#64748b", textTransform: "uppercase" }}>
                  Counter {cnt}
                </span>
                {activeTok && (
                  <span
                    style={{
                      fontSize: 10.5,
                      fontWeight: 800,
                      padding: "2px 8px",
                      borderRadius: 999,
                      background: activeTok.status === "CALLING" ? "#fef3c7" : "#dcfce7",
                      color: activeTok.status === "CALLING" ? "#b45309" : "#15803d",
                    }}
                  >
                    {activeTok.status}
                  </span>
                )}
              </div>

              {activeTok ? (
                <div>
                  <div style={{ fontSize: 28, fontWeight: 900, color: "#4338ca", lineHeight: 1.1 }}>
                    {activeTok.displayCode}
                  </div>
                  <div style={{ fontSize: 14, fontWeight: 700, color: "#0f172a", marginTop: 4 }}>
                    {activeTok.customerName}
                  </div>
                  <div style={{ fontSize: 12, color: "#64748b" }}>{activeTok.serviceName}</div>
                </div>
              ) : (
                <div style={{ padding: "10px 0", fontSize: 13, color: "#94a3b8" }}>
                  Counter idle — ready for next citizen
                </div>
              )}

              <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: "auto" }}>
                {activeTok && activeTok.status === "CALLING" && (
                  <button
                    type="button"
                    disabled={actionMutation.isPending}
                    onClick={() => void handleStatusUpdate(activeTok.id, "SERVING")}
                    className="pf-btn pf-btn-secondary pf-btn-sm"
                  >
                    <Play size={12} /> Serving
                  </button>
                )}
                {activeTok && (
                  <button
                    type="button"
                    disabled={actionMutation.isPending}
                    onClick={() => void handleStatusUpdate(activeTok.id, "COMPLETED")}
                    className="pf-btn pf-btn-success pf-btn-sm"
                  >
                    <CheckCircle2 size={12} /> Done
                  </button>
                )}
                <button
                  type="button"
                  disabled={actionMutation.isPending || waitingTokens.length === 0}
                  onClick={() => void handleCallNext(cnt)}
                  className="pf-btn pf-btn-primary pf-btn-sm"
                  style={{ flex: 1 }}
                >
                  <Megaphone size={13} /> Call Next
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Today's Full Queue List */}
      <div className="pf-card" style={{ padding: 0, overflow: "hidden" }}>
        <div style={{ padding: "14px 18px", borderBottom: "1px solid #f1f5f9", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <strong style={{ fontSize: 14, color: "#0f172a" }}>
            Today&apos;s Token Queue ({tokens.length} total • {waitingTokens.length} waiting)
          </strong>
          <span style={{ fontSize: 12, color: "#64748b" }}>Date: {data?.dateKey || "Today"}</span>
        </div>

        {isLoading ? (
          <div style={{ padding: 32, textAlign: "center", color: "#64748b", fontSize: 13 }}>
            Loading token queue...
          </div>
        ) : tokens.length === 0 ? (
          <SetuEmptyState
            icon={<Ticket size={24} />}
            title="No walk-in tokens issued today"
            description="Issue tokens for walk-in citizens to organize queues across printing & Setu application desks."
            action={
              <button type="button" onClick={() => setShowIssueModal(true)} className="pf-btn pf-btn-primary">
                <Plus size={15} /> Issue First Token
              </button>
            }
          />
        ) : (
          <div>
            {tokens.map((tok, idx) => (
              <div
                key={tok.id}
                className="pf-setu-row"
                style={{
                  padding: "12px 18px",
                  borderBottom: idx < tokens.length - 1 ? "1px solid #f1f5f9" : "none",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 12,
                  flexWrap: "wrap",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <div
                    style={{
                      minWidth: 58,
                      padding: "6px 10px",
                      borderRadius: 10,
                      textAlign: "center",
                      fontWeight: 900,
                      fontSize: 14,
                      background: tok.priority ? "#fef3c7" : "#eef2ff",
                      color: tok.priority ? "#b45309" : "#4338ca",
                    }}
                  >
                    {tok.displayCode}
                  </div>
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 700, fontSize: 14, color: "#0f172a" }}>
                      <span>{tok.customerName}</span>
                      {tok.priority && (
                        <span style={{ fontSize: 10.5, fontWeight: 800, color: "#b45309", display: "inline-flex", alignItems: "center", gap: 2 }}>
                          <Star size={11} /> PRIORITY
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: 12, color: "#64748b" }}>
                      {tok.serviceName} • Counter {tok.counterNumber} • Est. {tok.estimatedWaitMins}m wait
                    </div>
                  </div>
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 700,
                      padding: "3px 9px",
                      borderRadius: 999,
                      background:
                        tok.status === "COMPLETED"
                          ? "#dcfce7"
                          : tok.status === "SERVING"
                            ? "#e0f2fe"
                            : tok.status === "CALLING"
                              ? "#fef3c7"
                              : tok.status === "CANCELLED"
                                ? "#f1f5f9"
                                : "#eef2ff",
                      color:
                        tok.status === "COMPLETED"
                          ? "#15803d"
                          : tok.status === "SERVING"
                            ? "#0369a1"
                            : tok.status === "CALLING"
                              ? "#b45309"
                              : tok.status === "CANCELLED"
                                ? "#64748b"
                                : "#4338ca",
                    }}
                  >
                    {tok.status}
                  </span>

                  {(tok.status === "WAITING" || tok.status === "CALLING") && (
                    <button
                      type="button"
                      onClick={() => void handleStatusUpdate(tok.id, "SERVING")}
                      className="pf-btn pf-btn-secondary pf-btn-sm"
                    >
                      Serve
                    </button>
                  )}
                  {(tok.status === "WAITING" || tok.status === "CALLING" || tok.status === "SERVING") && (
                    <>
                      <button
                        type="button"
                        onClick={() => void handleStatusUpdate(tok.id, "COMPLETED")}
                        className="pf-btn pf-btn-success pf-btn-sm"
                      >
                        <CheckCircle2 size={12} /> Complete
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleStatusUpdate(tok.id, "CANCELLED")}
                        className="pf-btn pf-btn-danger pf-btn-sm"
                        title="Cancel token"
                      >
                        <XCircle size={12} />
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Issue Token Modal */}
      {showIssueModal && (
        <SetuModal
          title="Issue Walk-In Token"
          subtitle="Daily auto-numbered token assigned per desk"
          icon={<Ticket size={18} />}
          maxWidth={460}
          onClose={() => setShowIssueModal(false)}
        >
          <form onSubmit={handleIssueToken}>
            <div className="pf-setu-modal-body">
              <div>
                <label className="pf-setu-label">Citizen / Customer Name *</label>
                <input
                  type="text"
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="e.g. Anita Deshmukh"
                  className="pf-setu-input"
                />
              </div>

              <div>
                <label className="pf-setu-label">Mobile Number (Optional)</label>
                <input
                  type="tel"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="Optional counter contact"
                  className="pf-setu-input"
                />
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 110px", gap: 10 }}>
                <div>
                  <label className="pf-setu-label">Service / Desk</label>
                  <select
                    value={serviceName}
                    onChange={(e) => setServiceName(e.target.value)}
                    className="pf-setu-input pf-setu-select"
                  >
                    <option value="Setu Counter Desk">General Setu Inquiry</option>
                    <option value="Document Printing / Xerox">Document Printing / Xerox</option>
                    <option value="Passport Photo Studio">Passport Photo Studio</option>
                    {govServices.map((s) => (
                      <option key={s.id} value={s.name}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="pf-setu-label">Counter #</label>
                  <select
                    value={counterNumber}
                    onChange={(e) => setCounterNumber(Number(e.target.value))}
                    className="pf-setu-input pf-setu-select"
                  >
                    {COUNTERS.map((c) => (
                      <option key={c} value={c}>
                        Counter {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, color: "#334155", cursor: "pointer" }}>
                <input type="checkbox" checked={priority} onChange={(e) => setPriority(e.target.checked)} />
                <span>Priority Token (Senior Citizen / PwD / Urgent Submission — issues P-prefix)</span>
              </label>
            </div>

            <div className="pf-setu-modal-footer">
              <button type="button" onClick={() => setShowIssueModal(false)} className="pf-btn pf-btn-secondary">
                Cancel
              </button>
              <button type="submit" disabled={issueMutation.isPending} className="pf-btn pf-btn-primary">
                {issueMutation.isPending ? "Issuing..." : "Generate Token"}
              </button>
            </div>
          </form>
        </SetuModal>
      )}
    </div>
  );
}
