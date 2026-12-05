const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * "Dr" + "Samira Haddad" → "Dr Samira Haddad", without doubling a title the person already typed in their name
 * ("Dr Samira Haddad", "dr. Samira Haddad"). The title must be a whole word: "Drici Amel" still becomes "Dr Drici Amel".
 */
export function withTitle(title: string | null | undefined, name: string): string {
  const cleanTitle = title?.trim();
  if (!cleanTitle) return name;
  const bare = cleanTitle.replace(/\.$/, "");
  const alreadyTitled = new RegExp(`^${escapeRegExp(bare)}\\.?(?:\\s|$)`, "iu").test(name.trim());
  return alreadyTitled ? name : `${cleanTitle} ${name}`;
}
