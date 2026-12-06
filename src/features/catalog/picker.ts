/**
 * Which service categories a practitioner may use. This is a clinical scope, not a preference: unrelated services
 * are not exposed behind a "show all" escape hatch.
 */
import { isServiceSpecialtyCompatible } from "@/lib/practice-specialties";

export function pickerCategories<C extends { specialty: string | null; services: readonly unknown[] }>(
  categories: readonly C[],
  specialties: readonly string[] | undefined,
): { categories: C[]; hidden: number } {
  const withServices = categories.filter((category) => category.services.length > 0);
  if (!specialties) return { categories: withServices, hidden: 0 };
  const compatible = withServices.filter((category) => isServiceSpecialtyCompatible(category.specialty, specialties));
  return { categories: compatible, hidden: withServices.length - compatible.length };
}
