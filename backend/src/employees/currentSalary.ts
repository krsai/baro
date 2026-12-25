import { editRevision } from '../utils/editRevision';

export const currentSalaryInclude = {
  salaryItems: { where: { isActive: true }, orderBy: [{ sortOrder: 'asc' as const }, { id: 'asc' as const }] },
  salaryItemRates: { orderBy: { id: 'asc' as const } },
};

export function currentSalary(factory: any) {
  const items: any[] = factory.salaryItems ?? [];
  const codes = new Map(items.map(item => [item.id, item.code]));
  const rates: any[] = (factory.salaryItemRates ?? []).filter((rate: any) => codes.has(rate.salaryItemId))
    .map((rate: any) => ({ ...rate, salaryItemCode: codes.get(rate.salaryItemId) }));
  return { items, rates, revision: editRevision({items, rates}) };
}
