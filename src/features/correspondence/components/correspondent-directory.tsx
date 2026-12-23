"use client";

import { useCallback, useMemo, useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import { PlusIcon, SearchIcon } from "lucide-react";
import { FormError } from "@/components/form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { wilayaName } from "@/lib/wilayas";
import { setCorrespondentActiveAction } from "../actions";
import { CORRESPONDENT_KINDS, type CorrespondentKind } from "../model";
import { CorrespondentForm, type CorrespondentView } from "./correspondent-form";

/** The clinic's address book of correspondents, grouped by kind, with search, edit and archive. */
export function CorrespondentDirectory({ correspondents, canEdit }: { correspondents: CorrespondentView[]; canEdit: boolean }) {
  const t = useTranslations("correspondence");
  const locale = useLocale();
  const [editing, setEditing] = useState<{ correspondent: CorrespondentView | null } | null>(null);
  const [query, setQuery] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();
  const close = useCallback(() => setEditing(null), []);

  const visible = useMemo(() => {
    const q = query.trim().toLocaleLowerCase();
    return correspondents.filter((c) => (showArchived || c.isActive) && (!q || [c.name, c.specialty, c.phone, c.address].some((v) => v?.toLocaleLowerCase().includes(q))));
  }, [correspondents, query, showArchived]);
  const archivedCount = correspondents.filter((c) => !c.isActive).length;
  const groups = CORRESPONDENT_KINDS.map((kind) => ({ kind, rows: visible.filter((c) => c.kind === kind) })).filter((g) => g.rows.length);

  const toggle = (c: CorrespondentView) =>
    startTransition(async () => {
      const result = await setCorrespondentActiveAction(c.id, !c.isActive);
      setError(result.error);
    });

  return (
    <section className="overflow-hidden rounded-xl border bg-card">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b px-4 py-4 sm:px-5">
        <div>
          <h2 className="font-semibold">{t("directory.listTitle")}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{t("directory.listDescription")}</p>
        </div>
        {canEdit ? <Button size="sm" onClick={() => setEditing({ correspondent: null })}><PlusIcon aria-hidden />{t("directory.new")}</Button> : null}
      </header>
      {correspondents.length ? (
        <div className="flex flex-wrap items-center gap-3 border-b px-4 py-3 sm:px-5">
          <div className="relative min-w-0 flex-1 sm:max-w-xs">
            <SearchIcon className="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("directory.search")} aria-label={t("directory.search")} className="ps-8" />
          </div>
          {archivedCount ? (
            <Button variant="ghost" size="sm" onClick={() => setShowArchived((v) => !v)}>
              {showArchived ? t("directory.hideArchived") : t("directory.showArchived", { count: archivedCount })}
            </Button>
          ) : null}
        </div>
      ) : null}
      <div className="px-4 sm:px-5"><FormError error={error} /></div>
      {groups.length ? (
        groups.map((group) => (
          <div key={group.kind}>
            <h3 className="bg-muted/40 px-4 py-2 text-xs font-medium text-muted-foreground sm:px-5">{t(`kindsPlural.${group.kind}`)}</h3>
            <ul className="divide-y">
              {group.rows.map((c) => (
                <li key={c.id} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-start sm:justify-between sm:px-5">
                  <div className="min-w-0">
                    <p className="font-medium"><bdi>{c.name}</bdi>{c.specialty ? <span className="text-muted-foreground"> · <bdi>{c.specialty}</bdi></span> : null}</p>
                    <p className="mt-0.5 text-sm text-muted-foreground">
                      {[c.wilayaCode ? wilayaName(c.wilayaCode, locale) : null, c.address].filter(Boolean).map((part, i) => (
                        <span key={i}>{i ? " · " : ""}<bdi>{part}</bdi></span>
                      ))}
                    </p>
                    {c.phone || c.email ? (
                      <p className="mt-0.5 text-sm text-muted-foreground">
                        {c.phone ? <a href={`tel:${c.phone.replace(/\s+/g, "")}`} className="hover:text-foreground hover:underline" dir="ltr">{c.phone}</a> : null}
                        {c.phone && c.email ? " · " : null}
                        {c.email ? <a href={`mailto:${c.email}`} className="hover:text-foreground hover:underline" dir="ltr">{c.email}</a> : null}
                      </p>
                    ) : null}
                    {c.referrals ? <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">{t("directory.referrals", { count: c.referrals })}</p> : null}
                  </div>
                  <div className="-ms-2.5 flex shrink-0 items-center gap-1 sm:ms-0">
                    {!c.isActive ? <Badge variant="outline">{t("directory.archived")}</Badge> : null}
                    {canEdit ? (
                      <>
                        {c.isActive ? <Button size="sm" variant="ghost" onClick={() => setEditing({ correspondent: c })}>{t("edit")}</Button> : null}
                        <Button size="sm" variant="ghost" disabled={pending} onClick={() => toggle(c)}>{c.isActive ? t("directory.archive") : t("directory.restore")}</Button>
                      </>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        ))
      ) : (
        <p className="px-4 py-6 text-sm text-muted-foreground sm:px-5">{correspondents.length ? t("directory.noMatch") : t("directory.empty")}</p>
      )}
      <Dialog open={editing !== null} onOpenChange={(open) => !open && close()}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{editing?.correspondent ? t("directory.editTitle") : t("directory.newTitle")}</DialogTitle>
            <DialogDescription>{t("directory.dialogDescription")}</DialogDescription>
          </DialogHeader>
          {editing ? <CorrespondentForm correspondent={editing.correspondent} onSaved={close} onCancel={close} /> : null}
        </DialogContent>
      </Dialog>
    </section>
  );
}

export type { CorrespondentKind };
