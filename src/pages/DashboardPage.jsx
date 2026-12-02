import React, { useState, useMemo } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import {
  FileEdit, Clock3, XCircle, CheckCircle2, FilePlus2, BadgeCheck,
  CircleDollarSign, Wallet, Building2, ShieldCheck, ArrowRight, BarChart3, Activity
} from "lucide-react";
import StatCard4 from "../components/ui/StatCard4";
import DashboardClaimRow from "../components/claims/DashboardClaimRow";
import ClaimDetailsModal from "../components/claims/ClaimDetailsModal";
import { useApp } from "../context/AppContext";
import { ROLES, VIEW_TO_PATH } from "../constants/menu";
import { STATUS, fmtN } from "../constants/theme";

export default function DashboardPage() {
  const { role, isGhost, claims, claimStats, currentUser, handleTransition, handleDeleteClaim, claimsLoading } = useApp();
  const navigate = useNavigate();

  const [selectedClaimForDetails, setSelectedClaimForDetails] = useState(null);
  const [feedbackClaim, setFeedbackClaim] = useState(null);
  const [feedbackText, setFeedbackText] = useState("");

  const counts = useMemo(() => {
    const c = {};
    Object.keys(STATUS).forEach((k) => (c[k] = claims.filter((x) => x.status === k).length));
    c.total = claimStats?.totalClaims || claims.length;

    // Instant stats from server aggregation pipeline
    if (claimStats) {
      Object.keys(STATUS).forEach((st) => {
        if (claimStats[st] !== undefined) {
          c[st] = claimStats[st];
        } else if (claimStats.countsByStatus && claimStats.countsByStatus[st] !== undefined) {
          c[st] = claimStats.countsByStatus[st];
        }
      });
    }

    c.mine = claims.filter((x) => x.claimant === currentUser || x.claimantName === currentUser).length;
    return c;
  }, [claims, currentUser, claimStats]);

  let cards = [];
  if (role === "user") {
    cards = [
      { label: "My Claims", value: counts.mine, icon: FileEdit, accent: "#007A87", targetView: "all-claims-list" },
      { label: "Pending Feedback", value: claims.filter((c) => (c.claimant === currentUser || c.claimantName === currentUser) && c.status === "pending").length, icon: Clock3, accent: "#B45309", targetView: "pending-claim-list" },
      { label: "Rejected", value: claims.filter((c) => (c.claimant === currentUser || c.claimantName === currentUser) && c.status === "rejected").length, icon: XCircle, accent: "#B91C1C", targetView: "rejected-claim-list" },
      { label: "Paid To Date", value: claims.filter((c) => (c.claimant === currentUser || c.claimantName === currentUser) && c.status === "paid").length, icon: CheckCircle2, accent: "#15803D", targetView: "all-claims-list" },
    ];
  } else if (role === "financial_officer") {
    cards = [
      { label: "New Claims", value: counts.new, icon: FilePlus2, accent: "#007A87", targetView: "new-claim-list" },
      { label: "Awaiting User Response", value: counts.pending, icon: Clock3, accent: "#B45309", targetView: "pending-claim-list" },
      { label: "Verified", value: counts.verified, icon: BadgeCheck, accent: "#4338CA", targetView: "all-claims-list" },
      { label: "Rejected", value: counts.rejected, icon: XCircle, accent: "#B91C1C", targetView: "rejected-claim-list" },
    ];
  } else if (role === "ceo") {
    const awaitingCeoReview = (counts.verified || 0) + (counts.further_approval_approved || 0) + (counts.further_approval_rejected || 0);
    const furtherApprovalTotal = (counts.further_approval || 0) + (counts.further_approval_approved || 0) + (counts.further_approval_rejected || 0);
    cards = [
      { label: "Verified — Awaiting You", value: awaitingCeoReview, icon: BadgeCheck, accent: "#4338CA", targetView: "verified-list" },
      { label: "Further Approval (Board)", value: furtherApprovalTotal, icon: Building2, accent: "#7C3AED", targetView: "further-approval" },
      { label: "Approved For Payment", value: counts.approved_for_payment || 0, icon: CircleDollarSign, accent: "#0E7490", targetView: "all-claims-list" },
      { label: "Total Claims", value: counts.total || claims.length, icon: FileEdit, accent: "#007A87", targetView: "all-claims-list" },
    ];
  } else if (role === "accountant") {
    cards = [
      { label: "Approved For Payment", value: counts.approved_for_payment, icon: CircleDollarSign, accent: "#0E7490", targetView: "approved-for-payment" },
      { label: "Paid This Period", value: counts.paid, icon: CheckCircle2, accent: "#15803D", targetView: "paid-list" },
      { label: "Total Paid Value", value: fmtN(claims.filter((c) => c.status === "paid").reduce((s, c) => s + c.amount, 0)), icon: Wallet, accent: "#051D3B", targetView: "paid-list" },
      { label: "Pending Processing", value: counts.pending, icon: Clock3, accent: "#B45309", targetView: "all-claims-list" },
    ];
  } else if (role === "chairman") {
    const furtherApprovalTotal = (counts.further_approval || 0) + (counts.further_approval_approved || 0) + (counts.further_approval_rejected || 0);
    cards = [
      { label: "Awaiting Board Review", value: counts.further_approval || 0, icon: Building2, accent: "#7C3AED", targetView: "further-approval" },
      { label: "Further Approval Total", value: furtherApprovalTotal, icon: BadgeCheck, accent: "#059669", targetView: "further-approval" },
      { label: "Combined Value", value: fmtN(claims.filter((c) => c.status === "further_approval" || c.status === "further_approval_approved" || c.status === "further_approval_rejected").reduce((s, c) => s + c.amount, 0)), icon: CircleDollarSign, accent: "#007A87", targetView: "further-approval" },
    ];
  } else if (role === "admin" || role === "super_admin") {
    cards = [
      { label: "Total Claims", value: counts.total, icon: FileEdit, accent: "#007A87", targetView: "all-claims-list" },
      { label: "New Claims", value: counts.new, icon: FilePlus2, accent: "#0D857B", targetView: "new-claim-list" },
      { label: "Pending Claims", value: counts.pending, icon: Clock3, accent: "#B45309", targetView: "pending-claim-list" },
      {
        label: role === "super_admin" ? "Financial Reports" : "Paid Claims",
        value: role === "super_admin" ? "Analytics" : counts.paid,
        icon: role === "super_admin" ? BarChart3 : CheckCircle2,
        accent: "#15803D",
        targetView: role === "super_admin" ? "reports" : "paid-list"
      
      },
    ];
  }

  const recent = (
    role === "user"
      ? claims.filter((c) => c.claimant === currentUser || c.claimantName === currentUser)
      : role === "ceo"
      ? claims.filter((c) => c.status === "verified" || c.status === "further_approval" || c.status === "further_approval_approved" || c.status === "further_approval_rejected" || c.status === "approved_for_payment" || c.status === "paid")
      : role === "chairman"
      ? claims.filter((c) => c.status === "further_approval" || c.status === "further_approval_approved" || c.status === "further_approval_rejected")
      : claims
  ).slice(0, 8);

  const handleNavigateView = (viewKey) => {
    const path = VIEW_TO_PATH[viewKey] || "/claims";
    navigate(path);
  };

  const handleTrackClaim = (claim) => {
    navigate("/claims/track", { state: { claim } });
  };

  const submitFeedback = () => {
    const trimmed = (feedbackText || "").trim();
    if (!trimmed) {
      alert("Please provide a note/reason explaining why this claim requires correction before sending it to pending.");
      return;
    }
    if (feedbackClaim) {
      handleTransition(feedbackClaim.id, "pending", trimmed, "user");
      setFeedbackClaim(null);
      setFeedbackText("");
    }
  };

  return (
    <div className="space-y-8 animate-fade-in">
      {/* Welcome Banner */}
      <div
        className="relative overflow-hidden rounded-3xl shadow-lg"
        style={{ background: "linear-gradient(135deg, #007A87 0%, #054D66 50%, #031B38 100%)" }}
      >
        <div
          className="absolute inset-0 opacity-10 pointer-events-none"
          style={{ backgroundImage: "radial-gradient(circle at 20% 50%, #14B8A6 0%, transparent 50%), radial-gradient(circle at 80% 20%, #0891B2 0%, transparent 50%)" }}
        />
        <div className="relative z-10 p-5 sm:p-7 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div>
            <p className="text-teal-200 text-xs font-semibold uppercase tracking-widest mb-1">Internal Financial Record System</p>
            <h2 className="text-xl sm:text-2xl font-bold text-white tracking-tight">Welcome back, {currentUser}!</h2>
            <p className="text-xs sm:text-sm text-teal-100/80 mt-1 font-normal">
              Tap any card below to jump to its management page.
            </p>
            <div className="mt-3 flex items-center gap-2.5 flex-wrap">
              {role === "super_admin" && (
                <button
                  onClick={() => navigate("/reports")}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-bold border border-white/20 backdrop-blur-sm transition-all shadow-sm cursor-pointer"
                >
                  <BarChart3 size={15} className="text-teal-200" />
                  <span>View Reports & Charts</span>
                  <ArrowRight size={13} />
                </button>
              )}
              {isGhost && (
                <button
                  onClick={() => navigate("/live-monitoring")}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-500/25 hover:bg-emerald-500/35 text-emerald-50 text-xs font-bold border border-emerald-300/35 backdrop-blur-sm transition-all shadow-sm cursor-pointer"
                >
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                  <Activity size={15} className="text-emerald-200" />
                  <span>Live Monitoring</span>
                  <ArrowRight size={13} />
                </button>
              )}
            </div>
          </div>
          <div className="flex items-center gap-3 px-4 py-3 rounded-2xl border border-white/20 bg-white/10 backdrop-blur-sm self-start">
            <div className="w-9 h-9 rounded-xl bg-white/20 flex items-center justify-center">
              <ShieldCheck size={16} className="text-teal-200" />
            </div>
            <div>
              <p className="text-[10px] text-teal-100 uppercase tracking-widest font-semibold">Active Role</p>
              <p className="text-xs font-bold text-white uppercase">{isGhost ? "Super Super Admin" : (ROLES.find((r) => r.id === role)?.label || role)}</p>
            </div>
          </div>
        </div>
      </div>

      {/* 4 Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        {cards.map((c) => (
          <StatCard4
            key={c.label}
            {...c}
            onClick={() => handleNavigateView(c.targetView)}
          />
        ))}
      </div>

      {/* Recent Activity Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm">
        <div
          className="px-4 sm:px-6 py-4 rounded-t-2xl border-b border-slate-200 flex items-center justify-between"
          style={{ background: "linear-gradient(90deg, #007A87 0%, #054D66 100%)" }}
        >
          <h3 className="font-semibold text-sm text-white">Recent Claim Activity</h3>
          <button
            onClick={() => navigate("/claims")}
            className="text-xs font-semibold text-teal-100 hover:text-white flex items-center gap-1 cursor-pointer"
          >
            <span>View All</span>
            <ArrowRight size={13} />
          </button>
        </div>

        {recent.length === 0 ? (
          claimsLoading ? (
            <div className="py-12 flex flex-col items-center justify-center gap-2.5">
              <div className="w-6 h-6 border-2 border-teal-600 border-t-transparent rounded-full animate-spin" />
              <p className="text-xs text-slate-400 font-medium">Loading recent claims…</p>
            </div>
          ) : (
            <p className="text-xs text-slate-400 text-center py-10 font-medium">No recent activity.</p>
          )
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs whitespace-nowrap">
              {/* Desktop-only header */}
              <thead className="hidden sm:table-header-group">
                <tr className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
                  <th className="text-left px-5 py-3.5 whitespace-nowrap w-24">Claim ID</th>
                  <th className="text-left px-5 py-3.5 whitespace-nowrap">Company Name</th>
                  <th className="text-left px-5 py-3.5 whitespace-nowrap">Claimant</th>
                  <th className="text-left px-5 py-3.5 whitespace-nowrap">Department</th>
                  <th className="text-left px-5 py-3.5 whitespace-nowrap">Amount</th>
                  <th className="text-left px-5 py-3.5 whitespace-nowrap">Date</th>
                  <th className="text-left px-3 py-3.5 w-32 whitespace-nowrap">Status</th>
                  <th className="text-center px-3 py-3.5 w-16 whitespace-nowrap">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {recent.map((c) => (
                  <DashboardClaimRow
                    key={c.id}
                    claim={c}
                    role={role}
                    onNavigate={handleNavigateView}
                    onTrack={() => handleTrackClaim(c)}
                    onTransition={handleTransition}
                    onOpenFeedback={(claim) => { setFeedbackClaim(claim); setFeedbackText(""); }}
                    onDelete={handleDeleteClaim}
                    onViewDetails={(claim) => setSelectedClaimForDetails(claim)}
                  />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Claim Details Modal */}
      {selectedClaimForDetails && (
        <ClaimDetailsModal
          claim={selectedClaimForDetails}
          onClose={() => setSelectedClaimForDetails(null)}
        />
      )}

      {/* Feedback Modal */}
      {feedbackClaim && createPortal(
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white rounded-3xl w-full max-w-md p-6 shadow-2xl border border-slate-200 animate-scale-in my-auto">
            <h3 className="font-extrabold text-base text-slate-900 mb-1 flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-500"></span>
              Send to Pending (Correction Needed)
            </h3>
            <p className="text-xs text-slate-500 font-medium mb-3">
              To {feedbackClaim.claimant || feedbackClaim.claimantName} regarding {feedbackClaim.id || feedbackClaim.claimRefNo}. The claimant will see this reason note and have an Edit button to correct and resubmit the claim.
            </p>
            <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1.5">
              Reason / Instructions for Claimant <span className="text-rose-500 font-bold">*</span>
            </label>
            <textarea
              value={feedbackText}
              onChange={(e) => setFeedbackText(e.target.value)}
              rows={4}
              placeholder="e.g. Please correct VAT calculation on receipt #2 and attach valid documentation, then send back to submitted claims..."
              className="w-full bg-slate-50 border border-slate-200 rounded-2xl p-3 text-xs font-medium text-slate-800 outline-none mb-4 focus:border-amber-500 focus:bg-white transition-all resize-none"
            />
            <div className="flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setFeedbackClaim(null);
                  setFeedbackText("");
                }}
                className="px-4 py-2 text-xs font-semibold rounded-xl border border-slate-200 text-slate-600 bg-slate-100 hover:bg-slate-200 transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={submitFeedback}
                className="px-5 py-2 text-xs font-bold rounded-xl text-white bg-amber-600 hover:bg-amber-700 shadow-md transition-colors cursor-pointer"
              >
                Send to Pending
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
