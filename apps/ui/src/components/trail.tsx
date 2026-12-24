/** Satu jejak di header (N-2); di bawah 768 px hanya induk langsung dan halaman aktif (N-8). */

import { Fragment } from "react";
import { ChevronRight } from "lucide-react";
import { UnstyledButton } from "@/components/ui/unstyled";
import { cn } from "@/lib/utils";

/** Butir terakhir adalah halaman aktif dan tidak bisa diklik. */
export type Crumb = { label: string; onClick?: () => void };

export function Trail({ crumbs }: { crumbs: Crumb[] }) {
  return crumbs.map((crumb, index) => {
    const far = index < crumbs.length - 2;
    const last = index === crumbs.length - 1;
    return (
      <Fragment key={index}>
        {index > 0 ? <ChevronRight aria-hidden="true" className={cn("icon-sm shrink-0", index <= crumbs.length - 2 && "max-md:hidden")} /> : null}
        {last ? (
          <span aria-current="page" className="truncate font-medium text-foreground">
            {crumb.label}
          </span>
        ) : (
          <UnstyledButton type="button" onClick={crumb.onClick} className={cn("cursor-pointer truncate rounded-md hover:text-foreground", far && "max-md:hidden")}>
            {crumb.label}
          </UnstyledButton>
        )}
      </Fragment>
    );
  });
}
