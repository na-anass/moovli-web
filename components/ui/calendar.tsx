"use client";

import * as React from "react";
import { useLocale } from "next-intl";
import { DayPicker, getDefaultClassNames } from "react-day-picker";
import { enGB, fr } from "react-day-picker/locale";
import { ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon } from "lucide-react";

import { cn } from "@/lib/utils";
import { buttonVariants } from "@/components/ui/button";

/**
 * Month calendar in the app's language (FR/EN from next-intl), weeks start on
 * Monday. Unlike <input type="date">, it does not follow the browser's
 * language, so an English browser still sees French on a French page.
 */
function Calendar({
  className,
  classNames,
  showOutsideDays = true,
  captionLayout = "label",
  ...props
}: React.ComponentProps<typeof DayPicker>) {
  const appLocale = useLocale();
  const d = getDefaultClassNames();

  return (
    <DayPicker
      locale={appLocale === "en" ? enGB : fr}
      weekStartsOn={1}
      showOutsideDays={showOutsideDays}
      captionLayout={captionLayout}
      className={cn("p-3 [--cell-size:2.25rem]", className)}
      classNames={{
        root: cn("w-fit", d.root),
        months: cn("relative flex flex-col gap-4", d.months),
        month: cn("flex w-full flex-col gap-3", d.month),
        nav: cn("absolute inset-x-0 top-0 flex w-full items-center justify-between gap-1", d.nav),
        button_previous: cn(
          buttonVariants({ variant: "ghost" }),
          "size-(--cell-size) p-0 select-none aria-disabled:opacity-40",
          d.button_previous,
        ),
        button_next: cn(
          buttonVariants({ variant: "ghost" }),
          "size-(--cell-size) p-0 select-none aria-disabled:opacity-40",
          d.button_next,
        ),
        month_caption: cn("flex h-(--cell-size) w-full items-center justify-center px-(--cell-size)", d.month_caption),
        caption_label: cn(
          "select-none text-sm font-medium first-letter:uppercase",
          captionLayout !== "label" && "flex h-8 items-center gap-1 rounded-md pl-2 pr-1 [&>svg]:size-3.5 [&>svg]:text-muted-foreground",
          d.caption_label,
        ),
        dropdowns: cn("flex h-(--cell-size) w-full items-center justify-center gap-1.5 text-sm font-medium", d.dropdowns),
        dropdown_root: cn(
          "relative rounded-md border border-input shadow-xs has-focus:ring-[3px] has-focus:ring-ring/50",
          d.dropdown_root,
        ),
        dropdown: cn("absolute inset-0 opacity-0", d.dropdown),
        weekdays: cn("flex", d.weekdays),
        weekday: cn(
          "flex-1 select-none rounded-md text-[0.75rem] font-normal text-muted-foreground first-letter:uppercase",
          d.weekday,
        ),
        week: cn("mt-1 flex w-full", d.week),
        day: cn("relative aspect-square size-(--cell-size) p-0 text-center text-sm select-none", d.day),
        day_button: cn(
          "flex size-full items-center justify-center rounded-md font-normal transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
        ),
        today: cn("font-semibold text-primary", d.today),
        selected: cn(
          "[&>button]:bg-primary [&>button]:text-primary-foreground [&>button]:hover:bg-primary",
          d.selected,
        ),
        outside: cn("text-muted-foreground/60", d.outside),
        disabled: cn("pointer-events-none text-muted-foreground opacity-40", d.disabled),
        hidden: cn("invisible", d.hidden),
        ...classNames,
      }}
      components={{
        Chevron: ({ orientation, className: c, ...rest }) => {
          const Icon =
            orientation === "left" ? ChevronLeftIcon : orientation === "right" ? ChevronRightIcon : ChevronDownIcon;
          return <Icon className={cn("size-4", c)} {...rest} />;
        },
      }}
      {...props}
    />
  );
}

export { Calendar };
