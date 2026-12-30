"use client";
// The pop-up in the middle of the screen once the free runs are used up.
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Mascot } from "@/components/ui/mascot";
import { FREE_ENDED } from "./consume-use";

export function FreeEndedDialog() {
  const [open, setOpen] = React.useState(false);
  React.useEffect(() => {
    const show = () => setOpen(true);
    window.addEventListener(FREE_ENDED, show);
    return () => window.removeEventListener(FREE_ENDED, show);
  }, []);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="flex max-w-md flex-col items-center gap-3 text-center">
        <Mascot mood="info" className="h-32 w-32" />
        <DialogTitle className="text-xl">Your free runs have ended</DialogTitle>
        <DialogDescription>Subscribe to keep optimizing your nests. If you have a discount coupon, enter it on the subscription page.</DialogDescription>
        <div className="flex w-full flex-col gap-2">
          {/* a new tab, so an unsaved nest stays where it is */}
          <Button onClick={() => { window.open("/billing", "_blank"); setOpen(false); }}>Subscribe or use a coupon</Button>
          <Button variant="outline" onClick={() => setOpen(false)}>Later</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
