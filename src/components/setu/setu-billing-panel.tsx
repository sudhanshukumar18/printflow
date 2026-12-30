"use client";

import React, { useState, useMemo } from "react";
import {
  IndianRupee,
  Plus,
  Receipt,
  Printer,
  Wallet,
  TrendingDown,
  Trash2,
} from "lucide-react";
import {
  useCreateExpenseMutation,
  useCreateReceiptMutation,
  useDeleteExpenseMutation,
  useRecordTransactionMutation,
  useSetuApplicationsQuery,
  useSetuBillingQuery,
  useSetuCustomersQuery,
  useSetuExpensesQuery,
} from "@/hooks/setu/use-setu-data";
import { calculateSetuFeeBreakdown } from "@/lib/setu-logic";
import { formatCurrency } from "@/lib/utils";
import type { SetuReceipt } from "@/lib/types/setu";
import { SetuEmptyState, SetuErrorBanner, SetuModal } from "./setu-ui-primitives";

export function SetuBillingPanel({
  shopId,
  shopName,
}: {
  shopId: string;
  shopName: string;
}) {
  const [subtab, setSubtab] = useState<"receipts" | "expenses">("receipts");
  const [actionError, setActionError] = useState("");
  const [showReceiptModal, setShowReceiptModal] = useState(false);
  const [activePayReceipt, setActivePayReceipt] = useState<SetuReceipt | null>(null);
  const [printPreviewReceipt, setPrintPreviewReceipt] = useState<SetuReceipt | null>(null);

  // Create Receipt form
  const [rcpCustomerId, setRcpCustomerId] = useState("");
  const [rcpAppId, setRcpAppId] = useState("");
  const [govFee, setGovFee] = useState(0);
  const [serviceCharge, setServiceCharge] = useState(50);
  const [printingCharge, setPrintingCharge] = useState(0);
  const [scanningCharge, setScanningCharge] = useState(0);
  const [otherCharge, setOtherCharge] = useState(0);
  const [initialPayNow, setInitialPayNow] = useState(0);
  const [initialMethod, setInitialMethod] = useState<"CASH" | "UPI" | "GATEWAY">("CASH");

  // Collect Payment / Refund form
  const [txType, setTxType] = useState<"PAYMENT" | "REFUND">("PAYMENT");
  const [txAmount, setTxAmount] = useState(0);
  const [txMethod, setTxMethod] = useState<"CASH" | "UPI" | "GATEWAY">("CASH");
  const [txRef, setTxRef] = useState("");

  // Expense form
  const [expCategory, setExpCategory] = useState<
    "ELECTRICITY" | "INTERNET" | "PAPER" | "INK_TONER" | "SALARY" | "MAINTENANCE" | "OTHER"
  >("PAPER");
  const [expAmount, setExpAmount] = useState(0);
  const [expDesc, setExpDesc] = useState("");
  const [expDate, setExpDate] = useState(new Date().toISOString().slice(0, 10));

  const { data: billingData, isLoading, error } = useSetuBillingQuery(shopId);
  const { data: expenses = [] } = useSetuExpensesQuery(shopId);
  const { data: customers = [] } = useSetuCustomersQuery(shopId);
  const { data: applications = [] } = useSetuApplicationsQuery(shopId);

  const createReceiptMutation = useCreateReceiptMutation(shopId);
  const recordTxMutation = useRecordTransactionMutation(shopId);
  const createExpenseMutation = useCreateExpenseMutation(shopId);
  const deleteExpenseMutation = useDeleteExpenseMutation(shopId);

  const receipts = useMemo(() => billingData?.receipts || [], [billingData]);
  const transactions = useMemo(() => billingData?.transactions || [], [billingData]);

  const metrics = useMemo(() => {
    let govPassThrough = 0;
    let totalBilled = 0;
    let totalCollected = 0;
    let pendingBalance = 0;
    for (const r of receipts) {
      totalBilled += r.totalAmount;
      govPassThrough += r.feeBreakdown.govFee;
      totalCollected += Math.max(0, r.paidAmount - r.refundedAmount);
      pendingBalance += r.balanceDue;
    }
    const shopNetBilled = Math.max(0, totalBilled - govPassThrough);
    const totalExpenses = expenses.reduce((acc, e) => acc + e.amount, 0);
    return { totalBilled, govPassThrough, shopNetBilled, totalCollected, pendingBalance, totalExpenses };
  }, [receipts, expenses]);

  const draftFeeSummary = useMemo(
    () =>
      calculateSetuFeeBreakdown({
        govFee,
        serviceCharge,
        printingCharge,
        scanningCharge,
        otherCharge,
      }),
    [govFee, serviceCharge, printingCharge, scanningCharge, otherCharge]
  );

  const handleSelectAppForReceipt = (appId: string) => {
    setRcpAppId(appId);
    const app = applications.find((a) => a.id === appId);
    if (app) {
      setRcpCustomerId(app.customerId);
      setGovFee(app.govFee);
      setServiceCharge(app.serviceCharge);
      setPrintingCharge(app.printingCharge);
      setScanningCharge(app.scanningCharge);
      setOtherCharge(app.otherCharge);
    }
  };

  const handleCreateReceipt = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionError("");
    if (!rcpCustomerId) {
      setActionError("Select a customer first.");
      return;
    }
    try {
      const res = await createReceiptMutation.mutateAsync({
        shopId,
        customerId: rcpCustomerId,
        applicationId: rcpAppId || undefined,
        govFee,
        serviceCharge,
        printingCharge,
        scanningCharge,
        otherCharge,
        ...(initialPayNow > 0
          ? {
              initialPayment: {
                amount: initialPayNow,
                method: initialMethod,
                idempotencyKey: `init_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`,
              },
            }
          : {}),
      });
      setShowReceiptModal(false);
      setPrintPreviewReceipt(res.receipt);
      setInitialPayNow(0);
      setRcpAppId("");
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to create receipt");
    }
  };

  const handleSubmitTx = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePayReceipt) return;
    setActionError("");
    try {
      await recordTxMutation.mutateAsync({
        shopId,
        receiptId: activePayReceipt.id,
        customerId: activePayReceipt.customerId,
        applicationId: activePayReceipt.applicationId || undefined,
        idempotencyKey: `tx_${activePayReceipt.id}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        amount: txAmount,
        method: txMethod,
        referenceId: txRef.trim() || undefined,
        type: txType,
      });
      setActivePayReceipt(null);
      setTxRef("");
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to record transaction");
    }
  };

  const handleCreateExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionError("");
    try {
      await createExpenseMutation.mutateAsync({
        shopId,
        category: expCategory,
        amount: expAmount,
        description: expDesc,
        date: expDate,
      });
      setExpAmount(0);
      setExpDesc("");
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to save expense");
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <div>
          <h2 style={{ fontSize: 20, fontWeight: 800, color: "#0f172a", margin: 0 }}>
            Setu Billing, Receipts &amp; Expenses
          </h2>
          <p style={{ fontSize: 13, color: "#64748b", margin: "4px 0 0 0" }}>
            Government fees pass-through is tracked separately from Shop Net Revenue. Transactions are append-only.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setActionError("");
            setShowReceiptModal(true);
          }}
          className="pf-btn pf-btn-primary"
        >
          <Plus size={15} /> Issue Receipt
        </button>
      </div>

      {/* KPI Strip */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: 12 }}>
        <div className="pf-card" style={{ padding: 16 }}>
          <div style={{ fontSize: 12, color: "#64748b", fontWeight: 700 }}>Collected Cash / UPI</div>
          <div style={{ fontSize: 22, fontWeight: 900, color: "#047857", marginTop: 4 }}>
            {formatCurrency(metrics.totalCollected)}
          </div>
        </div>
        <div className="pf-card" style={{ padding: 16 }}>
          <div style={{ fontSize: 12, color: "#64748b", fontWeight: 700 }}>Shop Service + Print Net</div>
          <div style={{ fontSize: 22, fontWeight: 900, color: "#0f172a", marginTop: 4 }}>
            {formatCurrency(metrics.shopNetBilled)}
          </div>
          <div style={{ fontSize: 11, color: "#64748b" }}>
            Excl. Gov Pass-Through ({formatCurrency(metrics.govPassThrough)})
          </div>
        </div>
        <div className="pf-card" style={{ padding: 16 }}>
          <div style={{ fontSize: 12, color: "#64748b", fontWeight: 700 }}>Pending Balance</div>
          <div style={{ fontSize: 22, fontWeight: 900, color: metrics.pendingBalance > 0 ? "#c2410c" : "#0f172a", marginTop: 4 }}>
            {formatCurrency(metrics.pendingBalance)}
          </div>
        </div>
        <div className="pf-card" style={{ padding: 16 }}>
          <div style={{ fontSize: 12, color: "#64748b", fontWeight: 700 }}>Shop Expenses</div>
          <div style={{ fontSize: 22, fontWeight: 900, color: "#b91c1c", marginTop: 4 }}>
            {formatCurrency(metrics.totalExpenses)}
          </div>
        </div>
      </div>

      {/* Subtabs */}
      <div style={{ display: "flex", gap: 8 }}>
        <button
          type="button"
          onClick={() => setSubtab("receipts")}
          className={`pf-btn ${subtab === "receipts" ? "pf-btn-primary" : "pf-btn-secondary"}`}
        >
          <Receipt size={15} /> Receipts &amp; Payments ({receipts.length})
        </button>
        <button
          type="button"
          onClick={() => setSubtab("expenses")}
          className={`pf-btn ${subtab === "expenses" ? "pf-btn-primary" : "pf-btn-secondary"}`}
        >
          <TrendingDown size={15} /> Daily Expenses ({expenses.length})
        </button>
      </div>

      {(actionError || error) && (
        <SetuErrorBanner
          message={actionError || (error instanceof Error ? error.message : "Failed to load billing records")}
        />
      )}

      {subtab === "receipts" ? (
        <div className="pf-card" style={{ padding: 0, overflow: "hidden" }}>
          {isLoading ? (
            <div style={{ padding: 36, textAlign: "center", color: "#64748b" }}>Loading receipts...</div>
          ) : receipts.length === 0 ? (
            <SetuEmptyState
              icon={<Wallet size={24} />}
              title="No receipts issued yet"
              description="Create itemized counter receipts separating government fees, shop service charges, and print or scan fees."
              action={
                <button type="button" onClick={() => setShowReceiptModal(true)} className="pf-btn pf-btn-primary">
                  <Plus size={15} /> Issue Receipt
                </button>
              }
            />
          ) : (
            <div>
              {receipts.map((rcp, idx) => (
                <div
                  key={rcp.id}
                  style={{
                    padding: "14px 16px",
                    borderBottom: idx < receipts.length - 1 ? "1px solid #f1f5f9" : "none",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 12,
                    flexWrap: "wrap",
                  }}
                >
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <span style={{ fontWeight: 800, color: "#4338ca", fontSize: 13 }}>{rcp.receiptNumber}</span>
                      <span style={{ fontWeight: 700, color: "#0f172a", fontSize: 14 }}>{rcp.customerName}</span>
                      <span
                        style={{
                          fontSize: 10.5,
                          fontWeight: 700,
                          padding: "2px 7px",
                          borderRadius: 999,
                          background: rcp.status === "PAID" ? "#dcfce7" : rcp.status === "REFUNDED" ? "#fee2e2" : "#fff7ed",
                          color: rcp.status === "PAID" ? "#15803d" : rcp.status === "REFUNDED" ? "#b91c1c" : "#c2410c",
                        }}
                      >
                        {rcp.status}
                      </span>
                    </div>
                    <div style={{ fontSize: 12, color: "#64748b", marginTop: 3 }}>
                      Total {formatCurrency(rcp.totalAmount)} (Gov {formatCurrency(rcp.feeBreakdown.govFee)} • Shop{" "}
                      {formatCurrency(rcp.totalAmount - rcp.feeBreakdown.govFee)}) • Paid{" "}
                      {formatCurrency(rcp.paidAmount)} • Balance {formatCurrency(rcp.balanceDue)}
                    </div>
                  </div>

                  <div style={{ display: "flex", gap: 6 }}>
                    <button
                      type="button"
                      onClick={() => setPrintPreviewReceipt(rcp)}
                      className="pf-btn pf-btn-secondary"
                      style={{ fontSize: 12, padding: "6px 10px" }}
                    >
                      <Printer size={13} /> Print
                    </button>
                    {rcp.balanceDue > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setTxType("PAYMENT");
                          setTxAmount(rcp.balanceDue);
                          setActivePayReceipt(rcp);
                        }}
                        className="pf-btn pf-btn-primary"
                        style={{ fontSize: 12, padding: "6px 10px" }}
                      >
                        <IndianRupee size={13} /> Collect
                      </button>
                    )}
                    {rcp.paidAmount - rcp.refundedAmount > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setTxType("REFUND");
                          setTxAmount(rcp.paidAmount - rcp.refundedAmount);
                          setActivePayReceipt(rcp);
                        }}
                        className="pf-btn pf-btn-secondary"
                        style={{ fontSize: 12, padding: "6px 10px", color: "#b91c1c" }}
                      >
                        Refund
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "minmax(280px, 340px) 1fr", gap: 16, alignItems: "start" }}>
          <form onSubmit={handleCreateExpense} className="pf-card" style={{ padding: 18, display: "flex", flexDirection: "column", gap: 10 }}>
            <h3 style={{ margin: 0, fontSize: 15, fontWeight: 800, color: "#0f172a" }}>Record Expense</h3>
            <select value={expCategory} onChange={(e) => setExpCategory(e.target.value as typeof expCategory)} className="pf-setu-input pf-setu-select">
              <option value="PAPER">A4 / Legal Paper</option>
              <option value="INK_TONER">Ink / Toner</option>
              <option value="ELECTRICITY">Electricity</option>
              <option value="INTERNET">Internet / Broadband</option>
              <option value="SALARY">Staff Salary</option>
              <option value="MAINTENANCE">Printer Maintenance</option>
              <option value="OTHER">Other Expense</option>
            </select>
            <input type="number" min={1} required value={expAmount || ""} onChange={(e) => setExpAmount(Number(e.target.value))} placeholder="Amount (₹)" className="pf-setu-input" />
            <input type="text" required value={expDesc} onChange={(e) => setExpDesc(e.target.value)} placeholder="Description (e.g. 5 A4 Rims)" className="pf-setu-input" />
            <input type="date" required value={expDate} onChange={(e) => setExpDate(e.target.value)} className="pf-setu-input" />
            <button type="submit" disabled={createExpenseMutation.isPending} className="pf-btn pf-btn-primary">
              {createExpenseMutation.isPending ? "Saving..." : "Save Expense"}
            </button>
          </form>

          <div className="pf-card" style={{ padding: 0, overflow: "hidden" }}>
            {expenses.length === 0 ? (
              <div style={{ padding: 28, textAlign: "center", color: "#64748b", fontSize: 13 }}>No expenses recorded yet.</div>
            ) : (
              expenses.map((exp, idx) => (
                <div
                  key={exp.id}
                  style={{
                    padding: "12px 16px",
                    borderBottom: idx < expenses.length - 1 ? "1px solid #f1f5f9" : "none",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 13.5, color: "#0f172a" }}>{exp.description}</div>
                    <div style={{ fontSize: 12, color: "#64748b" }}>
                      {exp.category} • {exp.date}
                    </div>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <span style={{ fontWeight: 800, color: "#b91c1c" }}>{formatCurrency(exp.amount)}</span>
                    <button
                      type="button"
                      onClick={() => void deleteExpenseMutation.mutateAsync(exp.id)}
                      style={{ border: "none", background: "transparent", color: "#94a3b8", cursor: "pointer" }}
                      title="Delete expense"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Create Receipt Modal */}
      {showReceiptModal && (
        <SetuModal
          title="Issue Counter Receipt"
          subtitle="Server-authoritative fee breakdown & initial payment"
          icon={<Receipt size={18} />}
          maxWidth={510}
          onClose={() => setShowReceiptModal(false)}
        >
          <form onSubmit={handleCreateReceipt}>
            <div className="pf-setu-modal-body">
              <div>
                <label className="pf-setu-label">Link Application (Optional)</label>
                <select value={rcpAppId} onChange={(e) => handleSelectAppForReceipt(e.target.value)} className="pf-setu-input pf-setu-select">
                  <option value="">-- Prefill from Application --</option>
                  {applications.map((a) => (
                    <option key={a.id} value={a.id}>{a.applicationNumber} — {a.customerName} ({a.serviceName})</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="pf-setu-label">Customer *</label>
                <select value={rcpCustomerId} onChange={(e) => setRcpCustomerId(e.target.value)} required className="pf-setu-input pf-setu-select">
                  <option value="">-- Select Customer * --</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>{c.name} ({c.phone})</option>
                  ))}
                </select>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <div>
                  <label className="pf-setu-label">Gov Fee (₹)</label>
                  <input type="number" min={0} value={govFee} onChange={(e) => setGovFee(Number(e.target.value) || 0)} className="pf-setu-input" />
                </div>
                <div>
                  <label className="pf-setu-label">Service Charge (₹)</label>
                  <input type="number" min={0} value={serviceCharge} onChange={(e) => setServiceCharge(Number(e.target.value) || 0)} className="pf-setu-input" />
                </div>
                <div>
                  <label className="pf-setu-label">Printing (₹)</label>
                  <input type="number" min={0} value={printingCharge} onChange={(e) => setPrintingCharge(Number(e.target.value) || 0)} className="pf-setu-input" />
                </div>
                <div>
                  <label className="pf-setu-label">Scanning / Other (₹)</label>
                  <input type="number" min={0} value={scanningCharge + otherCharge} onChange={(e) => { setScanningCharge(Number(e.target.value) || 0); setOtherCharge(0); }} className="pf-setu-input" />
                </div>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <div>
                  <label className="pf-setu-label">Collected Now (₹)</label>
                  <input type="number" min={0} max={draftFeeSummary.totalAmount} value={initialPayNow} onChange={(e) => setInitialPayNow(Number(e.target.value) || 0)} className="pf-setu-input" />
                </div>
                <div>
                  <label className="pf-setu-label">Method</label>
                  <select value={initialMethod} onChange={(e) => setInitialMethod(e.target.value as typeof initialMethod)} className="pf-setu-input pf-setu-select">
                    <option value="CASH">Cash</option>
                    <option value="UPI">UPI</option>
                  </select>
                </div>
              </div>

              <div
                style={{
                  padding: "12px 14px",
                  borderRadius: 12,
                  background: "linear-gradient(135deg, #eef2ff 0%, #f5f3ff 100%)",
                  border: "1px solid #c7d2fe",
                  fontSize: 13.5,
                  fontWeight: 800,
                  color: "#3730a3",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                }}
              >
                <span>Total Receipt Amount</span>
                <span style={{ fontSize: 16 }}>{formatCurrency(draftFeeSummary.totalAmount)}</span>
              </div>
            </div>

            <div className="pf-setu-modal-footer">
              <button type="button" onClick={() => setShowReceiptModal(false)} className="pf-btn pf-btn-secondary">Cancel</button>
              <button type="submit" disabled={createReceiptMutation.isPending} className="pf-btn pf-btn-primary">
                {createReceiptMutation.isPending ? "Issuing..." : "Issue Receipt"}
              </button>
            </div>
          </form>
        </SetuModal>
      )}

      {/* Collect Payment / Record Refund Modal */}
      {activePayReceipt && (
        <SetuModal
          title={`${txType === "REFUND" ? "Record Refund" : "Collect Payment"} — ${activePayReceipt.receiptNumber}`}
          subtitle={activePayReceipt.customerName}
          icon={<IndianRupee size={18} />}
          maxWidth={420}
          onClose={() => setActivePayReceipt(null)}
        >
          <form onSubmit={handleSubmitTx}>
            <div className="pf-setu-modal-body">
              <div>
                <label className="pf-setu-label">Amount (₹)</label>
                <input type="number" required min={1} value={txAmount} onChange={(e) => setTxAmount(Number(e.target.value) || 0)} className="pf-setu-input" />
              </div>
              <div>
                <label className="pf-setu-label">Method</label>
                <select value={txMethod} onChange={(e) => setTxMethod(e.target.value as typeof txMethod)} className="pf-setu-input pf-setu-select">
                  <option value="CASH">Cash</option>
                  <option value="UPI">UPI</option>
                </select>
              </div>
              <div>
                <label className="pf-setu-label">UPI / Reference ID (Opt.)</label>
                <input type="text" value={txRef} onChange={(e) => setTxRef(e.target.value)} className="pf-setu-input" />
              </div>
            </div>
            <div className="pf-setu-modal-footer">
              <button type="button" onClick={() => setActivePayReceipt(null)} className="pf-btn pf-btn-secondary">Cancel</button>
              <button type="submit" disabled={recordTxMutation.isPending} className="pf-btn pf-btn-primary">
                {recordTxMutation.isPending ? "Recording..." : txType === "REFUND" ? "Confirm Refund" : "Confirm Payment"}
              </button>
            </div>
          </form>
        </SetuModal>
      )}

      {/* Printable Receipt Modal */}
      {printPreviewReceipt && (
        <SetuModal
          title={shopName}
          subtitle={`Customer Service Receipt • ${printPreviewReceipt.receiptNumber}`}
          icon={<Printer size={18} />}
          maxWidth={460}
          onClose={() => setPrintPreviewReceipt(null)}
        >
          <div className="pf-setu-modal-body">
            <div style={{ borderTop: "1px dashed #cbd5e1", borderBottom: "1px dashed #cbd5e1", padding: "10px 0", fontSize: 13 }}>
              <div><strong>Customer:</strong> {printPreviewReceipt.customerName} ({printPreviewReceipt.customerPhone})</div>
              {printPreviewReceipt.applicationNumber && <div><strong>Application:</strong> {printPreviewReceipt.applicationNumber}</div>}
              <div><strong>Date:</strong> {new Date(printPreviewReceipt.createdAt).toLocaleString()}</div>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13 }}>
              <div style={{ display: "flex", justifyContent: "space-between" }}><span>Government Portal Fee</span><span>{formatCurrency(printPreviewReceipt.feeBreakdown.govFee)}</span></div>
              <div style={{ display: "flex", justifyContent: "space-between" }}><span>Setu Service Charge</span><span>{formatCurrency(printPreviewReceipt.feeBreakdown.serviceCharge)}</span></div>
              {printPreviewReceipt.feeBreakdown.printingCharge > 0 && <div style={{ display: "flex", justifyContent: "space-between" }}><span>Printing Charges</span><span>{formatCurrency(printPreviewReceipt.feeBreakdown.printingCharge)}</span></div>}
              {printPreviewReceipt.feeBreakdown.scanningCharge > 0 && <div style={{ display: "flex", justifyContent: "space-between" }}><span>Scanning Charges</span><span>{formatCurrency(printPreviewReceipt.feeBreakdown.scanningCharge)}</span></div>}
              {printPreviewReceipt.feeBreakdown.otherCharge > 0 && <div style={{ display: "flex", justifyContent: "space-between" }}><span>Other Charges</span><span>{formatCurrency(printPreviewReceipt.feeBreakdown.otherCharge)}</span></div>}
              <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 800, borderTop: "1px solid #e2e8f0", paddingTop: 6, marginTop: 4 }}><span>Total Amount</span><span>{formatCurrency(printPreviewReceipt.totalAmount)}</span></div>
              <div style={{ display: "flex", justifyContent: "space-between", color: "#047857" }}><span>Paid</span><span>{formatCurrency(printPreviewReceipt.paidAmount - printPreviewReceipt.refundedAmount)}</span></div>
              <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 800, color: printPreviewReceipt.balanceDue > 0 ? "#c2410c" : "#047857" }}><span>Balance Due</span><span>{formatCurrency(printPreviewReceipt.balanceDue)}</span></div>
            </div>
            {transactions.filter((t) => t.receiptId === printPreviewReceipt.id).length > 0 && (
              <div style={{ fontSize: 11.5, color: "#64748b" }}>
                <strong>Payments:</strong>{" "}
                {transactions
                  .filter((t) => t.receiptId === printPreviewReceipt.id)
                  .map((t) => `${t.type} ${formatCurrency(t.amount)} (${t.method})`)
                  .join(", ")}
              </div>
            )}
          </div>
          <div className="pf-setu-modal-footer">
            <button type="button" onClick={() => setPrintPreviewReceipt(null)} className="pf-btn pf-btn-secondary">Close</button>
            <button type="button" onClick={() => window.print()} className="pf-btn pf-btn-primary">
              <Printer size={14} /> Print Receipt
            </button>
          </div>
        </SetuModal>
      )}
    </div>
  );
}
