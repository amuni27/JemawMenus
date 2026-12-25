// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { ToastProvider } from "../../components/ui/ToastContext";

// AGF-S2-58: `refresh` tells its caller whether the latest data arrived. When the session ends, or not, is unchanged.

const me = vi.hoisted(() => vi.fn());
vi.mock("../../services/authService", async (original) => ({ ...(await original<object>()), me }));
const { AuthProvider, useAuth } = await import("./AuthContext");

let hook: { current: ReturnType<typeof useAuth> };
const session = { token: "t1", user: { id: "u1", fullName: "Known" }, business: { id: "b1", name: "Known Cafe" } };

beforeEach(async () => {
    localStorage.setItem("token", "t1");
    localStorage.setItem("session", JSON.stringify(session));
    me.mockReset().mockResolvedValue(session);
    hook = renderHook(useAuth, { wrapper: ({ children }) => <ToastProvider><AuthProvider>{children}</AuthProvider></ToastProvider> }).result;
    await waitFor(() => expect(hook.current.ready).toBe(true));
});
afterEach(() => { cleanup(); localStorage.clear(); });

const refresh = async () => { let result: unknown; await act(async () => { result = await hook.current.refresh(); }); return result; };

it("is true with fresh data", async () => {
    me.mockResolvedValue({ ...session, business: { id: "b1", name: "New Cafe" } });
    expect(await refresh()).toBe(true);
    expect(hook.current.business?.name).toBe("New Cafe");
});

it.each([["no connection", { code: "ERR_NETWORK" }], ["a server error", { response: { status: 500 } }]])("is false after %s, and the owner stays signed in", async (_, error) => {
    me.mockRejectedValue(error);
    expect(await refresh()).toBe(false);
    expect(hook.current.isAuthenticated).toBe(true);
    expect(hook.current.business?.name).toBe("Known Cafe");
});

it("still ends the session on 401", async () => {
    me.mockRejectedValue({ response: { status: 401 } });
    await refresh();
    expect(hook.current.isAuthenticated).toBe(false);
    expect(localStorage.getItem("token")).toBeNull();
});
