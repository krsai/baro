// The supported settlement domain is shared by invoice, expense and transport
// entry. Adding a currency requires its precision and ledger support together.
export const FINANCIAL_CURRENCIES = ['VND','USD','KRW'] as const;
export const financialCurrencySupported=(value:unknown)=>FINANCIAL_CURRENCIES.includes(value as any);
