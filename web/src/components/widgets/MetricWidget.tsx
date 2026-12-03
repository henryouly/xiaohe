import { A } from "@solidjs/router";
import { createMemo, Show, type Component } from "solid-js";
import type { MetricWidgetConfig, WidgetAccent } from "../../lib/api";
import { useXiaohe } from "../../lib/store";
import {
  formatEntityStateSummary,
  formatRelativeTime,
} from "../../lib/widgets";

const ACCENT_BORDER: Record<WidgetAccent, string> = {
  emerald: "border-emerald-200",
  sky: "border-sky-200",
  amber: "border-amber-300",
  rose: "border-rose-300",
  violet: "border-violet-200",
};

const ACCENT_VALUE: Record<WidgetAccent, string> = {
  emerald: "text-slate-900",
  sky: "text-slate-900",
  amber: "text-amber-700",
  rose: "text-rose-600",
  violet: "text-slate-900",
};

export const MetricWidget: Component<{ config: MetricWidgetConfig }> = (
  props,
) => {
  const store = useXiaohe();
  const entity = createMemo(() => store.entities[props.config.entity_id]);

  const numericValue = createMemo<number | null>(() => {
    const e = entity();
    if (!e) return null;
    if (e.state.domain === "sensor" && typeof e.state.value === "number") {
      return e.state.value;
    }
    if (
      e.state.domain === "climate" &&
      typeof e.state.current_temp_c === "number"
    ) {
      return e.state.current_temp_c;
    }
    return null;
  });

  const severity = createMemo<"normal" | "warn" | "crit">(() => {
    const v = numericValue();
    if (v === null) return "normal";
    if (
      props.config.crit_above !== undefined &&
      v >= props.config.crit_above
    ) {
      return "crit";
    }
    if (
      props.config.warn_above !== undefined &&
      v >= props.config.warn_above
    ) {
      return "warn";
    }
    return "normal";
  });

  const accent = (): WidgetAccent => {
    if (severity() === "crit") return "rose";
    if (severity() === "warn") return "amber";
    return props.config.accent ?? "sky";
  };

  const displayParts = createMemo(() => {
    const e = entity();
    if (!e) return { value: "—", unit: "" };
    if (e.state.domain === "sensor") {
      const val =
        typeof e.state.value === "number"
          ? Number.isInteger(e.state.value)
            ? String(e.state.value)
            : e.state.value.toFixed(1)
          : String(e.state.value);
      return { value: val, unit: e.state.unit ?? "" };
    }
    return { value: formatEntityStateSummary(e), unit: "" };
  });

  return (
    <div
      class={`h-full rounded-2xl border bg-white p-5 shadow-xs text-slate-900 flex flex-col justify-between ${
        severity() !== "normal" ? ACCENT_BORDER[accent()] : "border-slate-200/90"
      }`}
    >
      <div class="flex items-start justify-between gap-3">
        <div class="min-w-0">
          <div class="truncate text-sm font-medium text-slate-900">
            {props.config.title || entity()?.name || props.config.entity_id}
          </div>
          <div class="truncate text-xs text-slate-500">
            {entity()
              ? formatRelativeTime(entity()!.last_changed_at)
              : props.config.entity_id}
          </div>
        </div>
        <div class="flex items-center gap-2 shrink-0">
          <Show when={severity() !== "normal"}>
            <span
              class={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                severity() === "crit"
                  ? "bg-rose-100 text-rose-700"
                  : "bg-amber-100 text-amber-800"
              }`}
            >
              {severity() === "crit" ? "High" : "Elevated"}
            </span>
          </Show>
          <span
            class={`inline-block h-2 w-2 rounded-full ${
              entity()?.availability === "online"
                ? "bg-emerald-500"
                : "bg-slate-300"
            }`}
          />
        </div>
      </div>

      <div class="mt-4 flex items-baseline justify-between gap-3">
        <Show
          when={entity()}
          fallback={
            <span class="text-sm text-slate-400">Entity unavailable</span>
          }
        >
          <div class="flex items-baseline gap-1.5">
            <span
              class={`text-3xl font-normal tracking-tight tabular-nums ${ACCENT_VALUE[accent()]}`}
            >
              {displayParts().value}
            </span>
            <Show when={displayParts().unit}>
              <span class="text-sm font-normal text-slate-500">
                {displayParts().unit}
              </span>
            </Show>
          </div>
        </Show>

        <A
          href={`/history?entity=${encodeURIComponent(props.config.entity_id)}`}
          class="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900"
        >
          History
        </A>
      </div>
    </div>
  );
};
