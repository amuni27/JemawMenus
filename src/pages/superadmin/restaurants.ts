import { adminApi, type AdminBusiness } from '../../api/adminApi';

const PAGE = 100; // the largest page the API allows

/** Every registered restaurant (AGF-S2-51): the API has no totals by plan, so the figures are counted from the whole list. */
export async function allRestaurants(): Promise<AdminBusiness[]> {
  const first = (await adminApi.businesses('', 0, PAGE)).data;
  const rest = await Promise.all(Array.from({ length: Math.max(0, Math.ceil(first.total / PAGE) - 1) }, (_, k) => adminApi.businesses('', k + 1, PAGE)));
  return [...new Map([first, ...rest.map((r) => r.data)].flatMap((p) => p.items).map((b) => [b.id, b])).values()];
}
