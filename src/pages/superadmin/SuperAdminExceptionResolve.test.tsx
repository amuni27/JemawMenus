// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";

// AGF D-4 (register §107, §109, §111): the resolve dialog asks for exactly the evidence each open obligation needs, in
// separate validated fields: a Stripe refund id for a Stripe payment, a method and reference for any other, the cancelled
// subscription and time only where cancelling may be right, never where a safety check forbids it, and an allowed reason
// when nothing was done. Nothing resolves while a refund is in progress. It says these checks don't prove anything happened.

const exception = vi.fn(), exceptionHistory = vi.fn(), exceptionObligations = vi.fn(), resolveException = vi.fn();
vi.mock("../../api/adminApi", async (orig) => ({ ...(await orig<typeof import("../../api/adminApi")>()),
    adminApi: { exception, exceptionHistory, exceptionObligations, resolveException, claimException: vi.fn(), addExceptionNote: vi.fn(), escalateException: vi.fn(),
        replayException: vi.fn() } }));

const { default: SuperAdminExceptionDetail } = await import("./SuperAdminExceptionDetail.tsx");

const view = { data: { id: "ex-1", businessId: "b-1", code: "REFUND_REQUIRED_MANUAL", status: "OPEN", paymentId: "p-1", checkoutId: null, providerEventId: null,
    refundRequestId: null, amountMinor: 2500, currency: "USD", paidAt: "2026-11-22T09:00:00Z", involvesCustomerFunds: true, ownerUserId: null, claimedAt: null,
    escalatedAt: null, escalationReason: null, escalatedTo: null, resolution: null, resolutionNote: null, resolvedBy: null, resolvedAt: null, createdAt: "2026-11-22T10:00:00Z",
    rowVersion: 4, dueAt: "2026-11-23T10:00:00Z", immediate: false, overdue: false, calendarIncomplete: false, sourceJobId: null } };

const NOTE = "These checks confirm the reference's format and, when Agafari knows it, the expected subscription. They do not prove that a refund or cancellation happened: verify it in Stripe as the runbook requires.";
const obligations = (over: Record<string, unknown> = {}) => ({ data: { paymentProvider: "STRIPE", refundEvidence: "STRIPE_REFUND_ID", refund: "NONE", refundSource: null,
    refundInProgress: false, refundedByAgafari: false, allowedRefundReasons: [], expectedInvoice: null, cancellation: "NONE", cancellationReasonCode: null,
    expectedSubscription: null, historicalHandBack: false, cancellationEvidenceAllowed: false, allowedCancellationReasons: [], verificationNote: NOTE, ...over } });

function renderDetail() {
    return render(
        <MemoryRouter initialEntries={["/super-admin/exceptions/ex-1"]}>
            <Routes><Route path="/super-admin/exceptions/:id" element={<SuperAdminExceptionDetail />} /></Routes>
        </MemoryRouter>,
    );
}

async function openResolve() {
    renderDetail();
    fireEvent.click(await screen.findByRole("button", { name: "Resolve" }));
    return await screen.findByRole("dialog", { name: "Resolve this exception" });
}

const choose = (d: HTMLElement, label: string) => fireEvent.click(within(d).getByLabelText(label));
const type = (d: HTMLElement, label: string, value: string) => fireEvent.change(within(d).getByLabelText(label), { target: { value } });
const submit = (d: HTMLElement) => fireEvent.click(within(d).getByRole("button", { name: "Resolve" }));

beforeEach(() => {
    for (const f of [exception, exceptionHistory, exceptionObligations, resolveException]) f.mockReset();
    exception.mockResolvedValue(view);
    exceptionHistory.mockResolvedValue({ data: [] });
    resolveException.mockResolvedValue(view);
});
afterEach(() => cleanup());

describe("Super Admin exception resolution evidence (D-4)", () => {
    it("asks a Stripe payment's due refund for the Stripe refund id and refuses a subscription id", async () => {
        exceptionObligations.mockResolvedValue(obligations({ refund: "DUE", refundSource: "REFUND_REQUIRED_MANUAL" }));
        const d = await openResolve();
        expect(d.textContent).toContain("do not prove");
        choose(d, "Funds handled outside Agafari");
        type(d, "Note", "Refunded in Stripe");
        submit(d);
        expect(within(d).getByRole("alert").textContent).toContain("Stripe refund id");
        type(d, "Stripe refund id", "sub_SyntheticSubscr0001");
        submit(d);
        expect(within(d).getByRole("alert").textContent).toContain("re_");
        expect(resolveException).not.toHaveBeenCalled();
        type(d, "Stripe refund id", "re_3SyntheticRefund0001");
        submit(d);
        await waitFor(() => expect(resolveException).toHaveBeenCalledWith("ex-1", 4, "FUNDS_HANDLED_EXTERNALLY", "Refunded in Stripe", { stripeRefundRef: "re_3SyntheticRefund0001" }));
        expect(within(d).queryByLabelText("Refund method")).toBeNull();
    });

    it("asks a non-Stripe payment's refund for a method and a reference that isn't a Stripe id", async () => {
        exceptionObligations.mockResolvedValue(obligations({ paymentProvider: "CHAPA", refundEvidence: "EXTERNAL_METHOD_AND_REFERENCE", refund: "DUE" }));
        const d = await openResolve();
        expect(within(d).queryByLabelText("Stripe refund id")).toBeNull();
        choose(d, "Funds handled outside Agafari");
        type(d, "Note", "Refunded at the bank");
        fireEvent.change(within(d).getByLabelText("Refund method"), { target: { value: "BANK_TRANSFER" } });
        type(d, "Refund reference", "re_3SyntheticRefund0001");
        submit(d);
        expect(within(d).getByRole("alert").textContent).toContain("not a Stripe id");
        type(d, "Refund reference", "CBE-TRF-0042");
        submit(d);
        await waitFor(() => expect(resolveException).toHaveBeenCalledWith("ex-1", 4, "FUNDS_HANDLED_EXTERNALLY", "Refunded at the bank",
            { externalRefundMethod: "BANK_TRANSFER", externalRefundReference: "CBE-TRF-0042" }));
    });

    it("never offers no action for a refund that is due", async () => {
        exceptionObligations.mockResolvedValue(obligations({ refund: "DUE", allowedRefundReasons: [] }));
        const d = await openResolve();
        choose(d, "No action required");
        type(d, "Note", "Nothing to do");
        expect(d.textContent).toContain("The refund is due");
        submit(d);
        expect(within(d).getByRole("alert").textContent).toContain("refund is due");
        expect(resolveException).not.toHaveBeenCalled();
    });

    it("lets a P-R4 hold be confirmed valid with its invoice", async () => {
        exceptionObligations.mockResolvedValue(obligations({ refund: "HOLD", allowedRefundReasons: ["CHARGE_CONFIRMED_VALID"], expectedInvoice: "in_SyntheticHoldInvoice1" }));
        const d = await openResolve();
        choose(d, "No action required");
        type(d, "Note", "Charge confirmed with the owner");
        fireEvent.change(within(d).getByLabelText("Why no refund"), { target: { value: "CHARGE_CONFIRMED_VALID" } });
        submit(d);
        expect(within(d).getByRole("alert").textContent).toContain("invoice");
        type(d, "Stripe invoice id", "in_SyntheticHoldInvoice1");
        submit(d);
        await waitFor(() => expect(resolveException).toHaveBeenCalledWith("ex-1", 4, "NO_ACTION_REQUIRED", "Charge confirmed with the owner",
            { refundReason: "CHARGE_CONFIRMED_VALID", stripeInvoiceRef: "in_SyntheticHoldInvoice1" }));
    });

    it("never asks for cancellation evidence where a safety check forbids cancelling", async () => {
        exceptionObligations.mockResolvedValue(obligations({ cancellation: "FORBIDDEN", cancellationReasonCode: "C4_SUBSCRIPTION_IS_ACTIVATED", expectedSubscription: "sub_SyntheticSubscr0001",
            allowedCancellationReasons: ["CANCELLATION_NOT_PERMITTED"], cancellationEvidenceAllowed: false }));
        const d = await openResolve();
        expect(d.textContent).toContain("Do not cancel");
        expect(d.textContent).toContain("C4_SUBSCRIPTION_IS_ACTIVATED");
        expect(within(d).queryByLabelText("Cancelled at")).toBeNull();
        choose(d, "Funds handled outside Agafari");
        expect(within(d).queryByLabelText("Cancelled at")).toBeNull(); // not even when handling funds outside Agafari
        choose(d, "No action required");
        type(d, "Note", "Active plan; kept");
        fireEvent.change(within(d).getByLabelText("Why no cancellation"), { target: { value: "CANCELLATION_NOT_PERMITTED" } });
        type(d, "Stripe subscription id", "sub_SyntheticSubscr0001");
        submit(d);
        await waitFor(() => expect(resolveException).toHaveBeenCalledWith("ex-1", 4, "NO_ACTION_REQUIRED", "Active plan; kept",
            { cancellationReason: "CANCELLATION_NOT_PERMITTED", stripeSubscriptionRef: "sub_SyntheticSubscr0001" }));
    });

    it("treats a cancellation review as an investigation and checks the expected subscription", async () => {
        exceptionObligations.mockResolvedValue(obligations({ cancellation: "REVIEW", cancellationReasonCode: "CAPABILITY_NOT_CONFIRMED", expectedSubscription: "sub_SyntheticSubscr0001",
            allowedCancellationReasons: ["SUBSCRIPTION_ALREADY_ENDED", "CANCELLATION_NOT_PERMITTED"], cancellationEvidenceAllowed: true }));
        const d = await openResolve();
        expect(d.textContent).toContain("does not authorise cancelling");
        choose(d, "Funds handled outside Agafari");
        type(d, "Note", "Cancelled after checking");
        type(d, "Stripe subscription id", "sub_SyntheticSomeOther01");
        type(d, "Cancelled at", "2026-11-28T09:00:00Z");
        submit(d);
        expect(within(d).getByRole("alert").textContent).toContain("sub_SyntheticSubscr0001");
        type(d, "Stripe subscription id", "sub_SyntheticSubscr0001");
        submit(d);
        await waitFor(() => expect(resolveException).toHaveBeenCalledWith("ex-1", 4, "FUNDS_HANDLED_EXTERNALLY", "Cancelled after checking",
            { stripeSubscriptionRef: "sub_SyntheticSubscr0001", cancelledAt: "2026-11-28T09:00:00Z" }));
    });

    it("does not resolve while a refund is in progress", async () => {
        exceptionObligations.mockResolvedValue(obligations({ refund: "DUE", refundInProgress: true }));
        const d = await openResolve();
        expect(d.textContent).toContain("refund is still in progress");
        expect((within(d).getByRole("button", { name: "Resolve" }) as HTMLButtonElement).disabled).toBe(true);
    });

    it("flags a historical hand-back for manual review", async () => {
        exceptionObligations.mockResolvedValue(obligations({ cancellation: "UNCLASSIFIED", historicalHandBack: true, cancellationEvidenceAllowed: true,
            allowedCancellationReasons: ["SUBSCRIPTION_ALREADY_ENDED", "SUBSCRIPTION_NOT_FOUND", "CANCELLATION_NOT_PERMITTED"] }));
        const d = await openResolve();
        expect(d.textContent).toContain("recorded before structured hand-backs");
    });
});
