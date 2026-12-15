/** Deals store money as Prisma Decimal (serialises to a string). The API returns plain numbers. */
export function withNumericValue<T extends { value: unknown }>(deal: T): Omit<T, 'value'> & { value: number } {
  return { ...deal, value: Number(deal.value) };
}
