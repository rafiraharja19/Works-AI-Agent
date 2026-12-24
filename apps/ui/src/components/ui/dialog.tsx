"use client";

import * as React from "react";
import { useDimLayer } from "@/lib/title-bar-dim";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { ArrowLeft, X } from "lucide-react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  dialogDescriptionClass,
  dialogFooterClass,
  dialogHeaderClass,
  dialogOverlayClass,
  dialogSizeClasses,
  dialogSurfaceClass,
  dialogTitleClass,
  type DialogSize,
} from "@/components/ui/dialog-styles";

const Dialog = DialogPrimitive.Root;

const DialogTrigger = DialogPrimitive.Trigger;

const DialogPortal = DialogPrimitive.Portal;

const DialogClose = DialogPrimitive.Close;

const DialogOverlay = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Overlay>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Overlay>
>(({ className, ...props }, ref) => {
  useDimLayer();
  return <DialogPrimitive.Overlay ref={ref} className={cn(dialogOverlayClass, className)} {...props} />;
});
DialogOverlay.displayName = DialogPrimitive.Overlay.displayName;

type DialogContentProps = React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content> & { size?: DialogSize };

const DialogContent = React.forwardRef<React.ElementRef<typeof DialogPrimitive.Content>, DialogContentProps>(
  ({ className, children, size = "md", ...props }, ref) => (
    <DialogPortal>
      <DialogOverlay />
      <DialogPrimitive.Content
        ref={ref}
        aria-modal="true"
        data-size={size}
        className={cn(dialogSurfaceClass, dialogSizeClasses[size], className)}
        {...props}
      >
        {children}
        <DialogPrimitive.Close asChild>
          <Button variant="plain" size={28} square aria-label="Close" className="absolute right-3 top-3 text-muted-foreground">
            <X aria-hidden="true" />
          </Button>
        </DialogPrimitive.Close>
      </DialogPrimitive.Content>
    </DialogPortal>
  ),
);
DialogContent.displayName = DialogPrimitive.Content.displayName;

type DialogHeaderProps = React.HTMLAttributes<HTMLDivElement> & { onBack?: () => void; backDisabled?: boolean };

/** `onBack` menaruh tombol Back di kepala jendela untuk langkah lanjutan (T5). */
const DialogHeader = ({ className, onBack, backDisabled, children, ...props }: DialogHeaderProps) => (
  <div className={cn(dialogHeaderClass, onBack && "flex-row items-start gap-2 pr-8", className)} {...props}>
    {onBack ? (
      <>
        <Button type="button" variant="plain" size={28} square aria-label="Back" disabled={backDisabled} onClick={onBack} className="-ml-1.5 -mt-1.5 text-muted-foreground">
          <ArrowLeft aria-hidden="true" />
        </Button>
        <div className="flex min-w-0 flex-col gap-1.5">{children}</div>
      </>
    ) : (
      children
    )}
  </div>
);
DialogHeader.displayName = "DialogHeader";

const DialogFooter = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn(dialogFooterClass, className)} {...props} />
);
DialogFooter.displayName = "DialogFooter";

const DialogTitle = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Title>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Title>
>(({ className, ...props }, ref) => <DialogPrimitive.Title ref={ref} className={cn(dialogTitleClass, className)} {...props} />);
DialogTitle.displayName = DialogPrimitive.Title.displayName;

const DialogDescription = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Description>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Description>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Description ref={ref} className={cn(dialogDescriptionClass, className)} {...props} />
));
DialogDescription.displayName = DialogPrimitive.Description.displayName;

export {
  Dialog,
  DialogPortal,
  DialogOverlay,
  DialogTrigger,
  DialogClose,
  DialogContent,
  DialogHeader,
  DialogFooter,
  DialogTitle,
  DialogDescription,
};
