// src/services/authService.ts
import apiAuth from './apiAuth.ts';
import { postRequest } from './apiService';
import type { ApiDayHours } from '../utils/businessHours';

export type Role = 'OWNER' | 'ADMIN' | 'STAFF';

export interface UserDTO {
    id: string;
    businessId: string;
    email: string;
    role: string;
    phoneNumber: string;
    status: string;
    fullName?: string;
    updatedAt: Date
    createdAt: Date
    /** AGF-S2-22: available = links can be delivered; publishGateEnabled = publishing needs a verified email */
    emailVerification?: { verified: boolean; available: boolean; publishGateEnabled: boolean };
}

export interface BusinessDTO {
    id: string;
    name: string;
    businessPhone?: string;
    customSubdomain?: string;
    streetAddress?: string;
    city?: string;
    state?: string;
    zipcode?: string;
    ownerUserId?: string;
    /** AGF-S2-02 */
    currency?: string;
    open24_7?: boolean;
    /** AGF-S2-58: the week as in `utils/businessHours`; missing in sessions saved before it was read */
    businessHours?: ApiDayHours[] | null;
    logoUrl?: string;
    /** AGF-S2-12 */
    locationUrl?: string | null;
    /** AGF-S2-12 CR1: "ET" or "US"; missing means Ethiopia */
    country?: string | null;
    /** AGF-S2-26: IANA time zone; Ethiopia is Africa/Addis_Ababa */
    timeZone?: string | null;
    updatedAt: Date
    createdAt: Date
}

export interface AuthSession {
    token: string;
    user: UserDTO;
    business?: BusinessDTO;
}

function extractSession(data: any): AuthSession | null {
    const token = data?.token ?? data?.accessToken;
    const user = data?.user;
    const business = data?.business ?? data?.vendor; // backward compatibility

    if (!token || !user) return null;
    return { token, user, business };
}

function saveToken(token: string) {
    localStorage.setItem('token', token);
}

export async function login(email: string, password: string): Promise<AuthSession> {
    const res = await postRequest('/auth/login', { email, password });
    const session = extractSession(res.data);
    if (!session) throw new Error(res.data?.message ?? 'Login failed');

    saveToken(session.token);
    return session;
}

export async function register(payload: any): Promise<void> {
    await apiAuth.post("/auth/register", payload);
}

export async function me(): Promise<{ token?: string; user: UserDTO; business?: BusinessDTO }> {
    const res = await apiAuth.get('/auth/me');
    const data = res.data?.data ?? res.data;
    if (!data?.user) throw new Error('Invalid /me response');

    return {
        token: data.token, // /me issues a fresh token (AGF-S1-11)
        user: data.user,
        business: data.business ?? data.vendor,
    };
}

export async function logout(): Promise<void> {
    localStorage.removeItem('token');
    localStorage.removeItem('session')
}
