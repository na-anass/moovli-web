"use client";

import * as React from "react";
import { useLocale, useTranslations } from "next-intl";
import { CalendarIcon, XIcon } from "lucide-react";

import { cn } from "@/lib/utils";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { formatDateCustom, localDateStr } from "@/lib/datetime";

/** "YYYY-MM-DD" → local Date (no timezone shift), or undefined. */
const parseDay = (v?: string | null): Date | undefined => {
  const m = v?.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : undefined;
};

export interface DatePickerProps {
  /** "YYYY-MM-DD" or "" (same contract as <input type="date">). */
  value: string;
  onChange: (value: string) => void;
  /** Earliest / latest selectable day, "YYYY-MM-DD". */
  min?: string;
  max?: string;
  disabled?: boolean;
  placeholder?: string;
  /** Show a small × to empty the field. */
  clearable?: boolean;
  /** Month/year dropdowns (e.g. date of birth). */
  yearDropdown?: { from: number; to: number };
  /** default = h-9 like <Input>; sm = h-8; xs = h-7 small text. */
  size?: "default" | "sm" | "xs";
  className?: string;
  id?: string;
  "aria-label"?: string;
  "aria-invalid"?: boolean;
}

/**
 * Date field + calendar in the app's language. Replaces <input type="date">,
 * whose calendar and "dd/mm/yyyy" follow the browser's language instead.
 */
export function DatePicker({
  value,
  onChange,
  min,
  max,
  disabled,
  placeholder,
  clearable,
  yearDropdown,
  size = "default",
  className,
  id,
  "aria-label": ariaLabel,
  "aria-invalid": ariaInvalid,
}: DatePickerProps) {
  const locale = useLocale();
  const t = useTranslations("common.datePicker");
  const [open, setOpen] = React.useState(false);
  const selected = parseDay(value);
  const minDate = parseDay(min);
  const maxDate = parseDay(max);
  const label = selected
    ? formatDateCustom(selected, { day: "numeric", month: "short", year: "numeric" }, locale)
    : placeholder ?? t("placeholder");

  const disabledDays = [
    ...(minDate ? [{ before: minDate }] : []),
    ...(maxDate ? [{ after: maxDate }] : []),
  ];

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <div className={cn("relative inline-flex", className)}>
        <PopoverTrigger asChild>
          <button
            type="button"
            id={id}
            disabled={disabled}
            aria-label={ariaLabel ? `${ariaLabel}: ${selected ? label : t("placeholder")}` : undefined}
            data-invalid={ariaInvalid || undefined}
            className={cn(
              "flex h-9 w-full min-w-0 items-center gap-2 rounded-md border border-input bg-transparent px-3 text-left text-sm shadow-xs transition-[color,box-shadow] outline-none",
              "focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50",
              "data-[invalid]:border-destructive data-[invalid]:ring-destructive/20",
              "disabled:cursor-not-allowed disabled:opacity-50 dark:bg-input/30",
              size === "sm" && "h-8 text-xs",
              size === "xs" && "h-7 px-2 text-xs",
              clearable && selected && "pr-8",
            )}
          >
            <CalendarIcon className="size-4 shrink-0 text-muted-foreground" />
            <span className={cn("truncate", !selected && "text-muted-foreground")}>{label}</span>
          </button>
        </PopoverTrigger>
        {clearable && selected && !disabled && (
          <button
            type="button"
            onClick={() => onChange("")}
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
            aria-label={t("clear")}
          >
            <XIcon className="size-3.5" />
          </button>
        )}
      </div>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          mode="single"
          selected={selected}
          defaultMonth={selected ?? minDate}
          disabled={disabledDays}
          captionLayout={yearDropdown ? "dropdown" : "label"}
          startMonth={yearDropdown ? new Date(yearDropdown.from, 0) : undefined}
          endMonth={yearDropdown ? new Date(yearDropdown.to, 11) : undefined}
          onSelect={(d) => {
            if (!d) return;
            onChange(localDateStr(d));
            setOpen(false);
          }}
          autoFocus
        />
        <div className="flex justify-between border-t px-3 py-2">
          <button
            type="button"
            className="text-xs font-medium text-primary hover:underline disabled:opacity-40"
            disabled={
              (!!minDate && localDateStr(new Date()) < localDateStr(minDate)) ||
              (!!maxDate && localDateStr(new Date()) > localDateStr(maxDate))
            }
            onClick={() => {
              onChange(localDateStr(new Date()));
              setOpen(false);
            }}
          >
            {t("today")}
          </button>
          {clearable && selected && (
            <button
              type="button"
              className="text-xs text-muted-foreground hover:text-foreground"
              onClick={() => {
                onChange("");
                setOpen(false);
              }}
            >
              {t("clear")}
            </button>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
