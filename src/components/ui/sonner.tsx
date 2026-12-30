"use client";
import { Toaster as Sonner } from "sonner";
import { Mascot } from "./mascot";

type ToasterProps = React.ComponentProps<typeof Sonner>;

const Toaster = ({ ...props }: ToasterProps) => {
  return (
    <Sonner
      theme="light"
      // the robot takes the place of the small icon in every message of that kind
      icons={{
        success: <Mascot mood="success" />,
        error: <Mascot mood="error" />,
        warning: <Mascot mood="warning" />,
        info: <Mascot mood="info" />,
        loading: <Mascot mood="waiting" />,
      }}
      className="toaster group"
      toastOptions={{
        classNames: {
          toast:
            "group toast group-[.toaster]:!bg-sidebar group-[.toaster]:!text-sidebar-active-foreground group-[.toaster]:!border-sidebar-border group-[.toaster]:shadow-lg group-[.toaster]:rounded-lg",
          icon: "!h-12 !w-12 !shrink-0",
          loader: "!static !transform-none",
          description: "group-[.toast]:!text-sidebar-foreground",
          actionButton: "group-[.toast]:bg-primary group-[.toast]:text-primary-foreground",
          cancelButton: "group-[.toast]:bg-muted group-[.toast]:text-muted-foreground",
        },
      }}
      {...props}
    />
  );
};

export { Toaster };
