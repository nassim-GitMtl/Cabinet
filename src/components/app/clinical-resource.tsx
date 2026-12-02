"use client";

import { createContext, useContext, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import type { ClinicalResourceKind } from "@/specialties/types";

const ClinicalResourceContext = createContext<ClinicalResourceKind>("mixed");

export function ClinicalResourceProvider({ kind, children }: { kind: ClinicalResourceKind; children: ReactNode }) {
  return <ClinicalResourceContext.Provider value={kind}>{children}</ClinicalResourceContext.Provider>;
}

export function useClinicalResourceLabels() {
  const kind = useContext(ClinicalResourceContext);
  const t = useTranslations(`clinicalResources.${kind}`);
  return {
    kind,
    singular: t("singular"),
    plural: t("plural"),
    none: t("none"),
    newLabel: t("new"),
    placeholder: t("placeholder"),
    unassigned: t("unassigned"),
  };
}
