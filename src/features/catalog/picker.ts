/**
 * Which service categories a practitioner's picker lists: their specialties' categories and the shared ones first,
 * every other category on request. A practitioner whose specialties have no category yet sees the whole catalogue
 * rather than an empty list.
 */
export function pickerCategories<C extends { specialty: string | null; services: readonly unknown[] }>(
  categories: readonly C[],
  specialties: readonly string[] | undefined,
  showAll: boolean,
): { categories: C[]; hidden: number } {
  const withServices = categories.filter((category) => category.services.length > 0);
  if (!specialties) return { categories: withServices, hidden: 0 };
  const own = withServices.filter((category) => category.specialty === null || specialties.includes(category.specialty));
  if (!own.length || own.length === withServices.length) return { categories: withServices, hidden: 0 };
  const hidden = withServices.length - own.length;
  return { categories: showAll ? withServices : own, hidden };
}
