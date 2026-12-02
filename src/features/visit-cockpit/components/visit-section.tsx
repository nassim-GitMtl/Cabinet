import type { ReactNode } from "react";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

/**
 * One section of the visit screen. Specialty modules render their visit contributions with it
 * (src/specialties/server-registry.tsx) so they read exactly like the shared sections.
 */
export function VisitSection({
  id,
  icon,
  title,
  description,
  action,
  children,
  className,
}: {
  id: string;
  icon: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Card className={className}>
      <CardHeader>
        <CardTitle id={id} className="col-start-1 flex items-center gap-2">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">{icon}</span>
          {title}
        </CardTitle>
        <CardDescription className="col-start-1">{description}</CardDescription>
        {/* In a narrow card the action moves under the description instead of overflowing. */}
        {action ? <CardAction className="@max-sm/card-header:col-start-1 @max-sm/card-header:row-span-1 @max-sm/card-header:row-start-3 @max-sm/card-header:mt-2 @max-sm/card-header:justify-self-start">{action}</CardAction> : null}
      </CardHeader>
      <CardContent aria-labelledby={id}>{children}</CardContent>
    </Card>
  );
}
