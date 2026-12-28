const euro = new Intl.NumberFormat("hr-HR", {
  style: "currency",
  currency: "EUR",
  minimumFractionDigits: 0,
});

export function priceInCents(price: string | number) {
  return Math.round(Number(price) * 100);
}

export function formatEuro(amount: number) {
  return euro.format(amount);
}
