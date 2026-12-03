import { A } from "@solidjs/router";
import { createMemo, createSignal, For, Show, type Component } from "solid-js";
import { api, ApiError } from "../lib/api";
import { useXiaohe } from "../lib/store";
import {
  buildForecastChartGeometry,
  extractWeatherData,
  type WeatherIconKind,
} from "../lib/weather";

const MonoWeatherIcon: Component<{ kind: WeatherIconKind; class?: string }> = (
  props,
) => {
  const cls = () => props.class ?? "h-12 w-12 text-slate-900";
  switch (props.kind) {
    case "sun":
      return (
        <svg class={cls()} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
          <circle cx="12" cy="12" r="4.2" />
          <path stroke-linecap="round" d="M12 2.5v2.2M12 19.3v2.2M4.8 4.8l1.6 1.6M17.6 17.6l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.8 19.2l1.6-1.6M17.6 6.4l1.6-1.6" />
        </svg>
      );
    case "cloud-sun":
      return (
        <svg class={cls()} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
          <circle cx="9.5" cy="9" r="2.8" />
          <path stroke-linecap="round" d="M9.5 3.8v1.2M4.8 9h1.2M6.2 5.7l.8.8" />
          <path stroke-linejoin="round" fill="white" d="M8.5 18.5h8.2a3.3 3.3 0 0 0 .4-6.58A4.8 4.8 0 0 0 7.9 10.6a3.5 3.5 0 0 0 .6 7.9Z" />
        </svg>
      );
    case "rain":
      return (
        <svg class={cls()} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
          <path stroke-linejoin="round" d="M7 15h10a3.5 3.5 0 0 0 .4-6.98A5 5 0 0 0 7.6 6.8 3.8 3.8 0 0 0 7 15Z" />
          <path stroke-linecap="round" stroke-linejoin="round" d="M12 14.5c0 0-2.5 3.1-2.5 4.7a2.5 2.5 0 0 0 5 0c0-1.6-2.5-4.7-2.5-4.7Z" fill="white" />
        </svg>
      );
    case "snow":
      return (
        <svg class={cls()} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
          <path stroke-linejoin="round" d="M7 15h10a3.5 3.5 0 0 0 .4-6.98A5 5 0 0 0 7.6 6.8 3.8 3.8 0 0 0 7 15Z" />
          <circle cx="9" cy="19" r="1" fill="currentColor" />
          <circle cx="12.5" cy="20" r="1" fill="currentColor" />
          <circle cx="16" cy="19" r="1" fill="currentColor" />
        </svg>
      );
    case "storm":
      return (
        <svg class={cls()} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
          <path stroke-linejoin="round" d="M7 14.5h10a3.5 3.5 0 0 0 .4-6.98A5 5 0 0 0 7.6 6.3 3.8 3.8 0 0 0 7 14.5Z" />
          <path stroke-linecap="round" stroke-linejoin="round" d="M12.5 14.5l-2 4h3l-1.5 3.5" />
        </svg>
      );
    case "fog":
      return (
        <svg class={cls()} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
          <path stroke-linecap="round" d="M4 9.5h16M6 13.5h12M4 17.5h14" />
        </svg>
      );
    default:
      return (
        <svg class={cls()} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
          <path stroke-linejoin="round" d="M7 17h10a3.8 3.8 0 0 0 .5-7.57A5.2 5.2 0 0 0 7.3 8.1 4 4 0 0 0 7 17Z" />
        </svg>
      );
  }
};

const WindArrow: Component<{ deg: number; class?: string }> = (props) => (
  <svg
    class={props.class ?? "h-3.5 w-3.5 text-slate-700 shrink-0"}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="2.2"
    style={{ transform: `rotate(${props.deg}deg)` }}
  >
    <path stroke-linecap="round" stroke-linejoin="round" d="M12 19V5m0 0-5 5m5-5 5 5" />
  </svg>
);

export const WeatherWidget: Component<{ showEmptyState?: boolean }> = (
  props,
) => {
  const store = useXiaohe();
  const [refreshing, setRefreshing] = createSignal(false);

  const weather = createMemo(() => extractWeatherData(store.entities));
  const chart = createMemo(() => {
    const w = weather();
    if (!w || w.forecast.length === 0) return null;
    return buildForecastChartGeometry(w.forecast, 420, 148);
  });

  const handleRefresh = async () => {
    const w = weather();
    if (!w) return;
    setRefreshing(true);
    try {
      await api.commandEntity(w.refreshEntityId, "refresh", {});
      store.notify("success", "Weather updated");
    } catch (err) {
      store.notify(
        "error",
        err instanceof ApiError ? err.message : "Weather refresh failed",
      );
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <Show
      when={weather()}
      fallback={
        <Show when={props.showEmptyState}>
          <div class="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-xs text-slate-500">
            Weather card is waiting for{" "}
            <span class="font-mono text-sky-700">open-meteo-weather</span>{" "}
            sensors. Enable it in{" "}
            <A href="/skills" class="text-sky-700 underline">
              Skills
            </A>
            .
          </div>
        </Show>
      }
    >
      {(w) => (
        <section class="h-full rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs text-slate-900 flex flex-col justify-between gap-4">
          {/* Top Current Weather Header */}
          <div class="flex items-start justify-between gap-3">
            <div class="flex items-center gap-4">
              <MonoWeatherIcon
                kind={w().icon}
                class="h-14 w-14 text-slate-900 shrink-0"
              />
              <div>
                <div class="flex items-baseline gap-1">
                  <span class="text-4xl font-normal tracking-tight text-slate-900 tabular-nums">
                    {w().temperature !== null
                      ? w().temperature!.toFixed(1)
                      : "—"}
                  </span>
                  <span class="text-lg font-normal text-slate-500">
                    {w().temperatureUnit}
                  </span>
                </div>
                <div class="mt-0.5 flex items-center gap-2 text-sm text-slate-500">
                  <span>{w().condition}</span>
                  <span class="text-slate-300">·</span>
                  <span>{w().location}</span>
                </div>
              </div>
            </div>

            <div class="flex items-center gap-1.5">
              <button
                type="button"
                disabled={refreshing() || w().availability !== "online"}
                onClick={() => void handleRefresh()}
                title="Refresh weather"
                class="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 disabled:opacity-45"
              >
                {refreshing() ? "…" : "Refresh"}
              </button>
              <A
                href={`/history?entity=${encodeURIComponent(w().refreshEntityId)}`}
                class="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
              >
                History
              </A>
            </div>
          </div>

          {/* 3-Column Metrics Strip (Humidity/Pressure | UV/Sunrise/Sunset | Wind) */}
          <div class="grid grid-cols-3 gap-3 text-xs text-slate-600">
            {/* Col 1: Humidity + Pressure */}
            <div class="space-y-2">
              <div class="flex items-center gap-2">
                <svg class="h-4 w-4 text-slate-800 shrink-0" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M12 2.5C12 2.5 5.5 10.2 5.5 14.5a6.5 6.5 0 0 0 13 0C18.5 10.2 12 2.5 12 2.5Zm-1.8 13.8a1.2 1.2 0 1 1 0-2.4 1.2 1.2 0 0 1 0 2.4Zm3.6 0-4.2-4.2 1-1 4.2 4.2-1 1Z" />
                </svg>
                <span class="tabular-nums">
                  {w().humidity !== null ? `${Math.round(w().humidity!)} %` : "—"}
                </span>
              </div>
              <div class="flex items-center gap-2">
                <svg class="h-4 w-4 text-slate-800 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9">
                  <circle cx="12" cy="12" r="8.5" />
                  <path stroke-linecap="round" d="M12 12l3.5-3.5M8 15.5h8" />
                </svg>
                <span class="tabular-nums">
                  {w().pressureHpa !== null
                    ? `${Math.round(w().pressureHpa!)} hPa`
                    : w().apparentTemp !== null
                      ? `Feels ${w().apparentTemp!.toFixed(1)}${w().temperatureUnit}`
                      : "—"}
                </span>
              </div>
            </div>

            {/* Col 2: UV + Sunrise + Sunset */}
            <div class="space-y-1.5">
              <div class="flex items-center gap-2">
                <svg class="h-4 w-4 text-slate-800 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
                  <circle cx="12" cy="12" r="3.5" fill="currentColor" />
                  <path stroke-linecap="round" d="M12 3v2M12 19v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M3 12h2M19 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
                </svg>
                <span class="tabular-nums">
                  UV: {w().uvIndex !== null ? w().uvIndex : "0"}
                </span>
              </div>
              <Show when={w().sunrise}>
                <div class="flex items-center gap-2">
                  <svg class="h-4 w-4 text-slate-800 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
                    <path stroke-linecap="round" d="M4 17h16M12 5v4m-2-2 2-2 2 2M7 17a5 5 0 0 1 10 0" />
                  </svg>
                  <span class="tabular-nums">{w().sunrise}</span>
                </div>
              </Show>
              <Show when={w().sunset}>
                <div class="flex items-center gap-2">
                  <svg class="h-4 w-4 text-slate-800 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
                    <path stroke-linecap="round" d="M4 17h16M12 5v4m-2-2 2 2 2-2M7 17a5 5 0 0 1 10 0" />
                  </svg>
                  <span class="tabular-nums">{w().sunset}</span>
                </div>
              </Show>
            </div>

            {/* Col 3: Wind Direction + Speed */}
            <div class="space-y-2 justify-self-end">
              <div class="flex items-center gap-2">
                <WindArrow deg={w().windDirectionDeg ?? 45} class="h-4 w-4 text-slate-800 shrink-0" />
                <span>{w().windDirection ?? "—"}</span>
              </div>
              <div class="flex items-center gap-2">
                <svg class="h-4 w-4 text-slate-800 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
                  <path stroke-linecap="round" d="M3 9h11a2.5 2.5 0 1 0-2.5-2.5M3 13h15a2.5 2.5 0 1 1-2.5 2.5M3 17h8" />
                </svg>
                <span class="tabular-nums">
                  {w().windSpeed !== null
                    ? `${Math.round(w().windSpeed!)} ${w().windUnit}`
                    : "—"}
                </span>
              </div>
            </div>
          </div>

          {/* 6-Day Forecast Dual-Line Chart + Precipitation Bars */}
          <Show when={chart()}>
            {(c) => (
              <div class="pt-1">
                {/* Weekday headers */}
                <div
                  class="grid text-center text-[11px] font-medium tracking-wide text-slate-600 mb-1"
                  style={{
                    "grid-template-columns": `repeat(${c().nodes.length}, minmax(0, 1fr))`,
                  }}
                >
                  <For each={c().nodes}>
                    {(node) => <div>{node.day.day}</div>}
                  </For>
                </div>

                {/* SVG Dual-Line High/Low Temp + Precipitation */}
                <svg
                  viewBox="0 0 420 148"
                  class="w-full h-36 overflow-visible"
                >
                  {/* Subtle vertical column dividers */}
                  <For each={c().nodes}>
                    {(_node, i) => (
                      <line
                        x1={i() * c().colWidth}
                        y1={0}
                        x2={i() * c().colWidth}
                        y2={148}
                        stroke="#e2e8f0"
                        stroke-width="1"
                      />
                    )}
                  </For>
                  <line x1={420} y1={0} x2={420} y2={148} stroke="#e2e8f0" stroke-width="1" />
                  <line x1={0} y1={148} x2={420} y2={148} stroke="#e2e8f0" stroke-width="1" />

                  {/* Precipitation bars */}
                  <For each={c().nodes}>
                    {(node) => (
                      <Show when={node.precipH > 0}>
                        <g>
                          <rect
                            x={node.x - c().colWidth * 0.4}
                            y={node.precipY}
                            width={c().colWidth * 0.8}
                            height={node.precipH}
                            fill="#7dd3fc"
                            fill-opacity="0.85"
                          />
                          <rect
                            x={node.x - 24}
                            y={131}
                            width={48}
                            height={16}
                            rx={2}
                            fill="white"
                            stroke="#7dd3fc"
                            stroke-width="1"
                          />
                          <text
                            x={node.x}
                            y={142}
                            text-anchor="middle"
                            font-size="9.5"
                            fill="#475569"
                          >
                            {node.day.precipitationMm.toFixed(1)} mm
                          </text>
                        </g>
                      </Show>
                    )}
                  </For>

                  {/* Low temp polyline (steel blue) */}
                  <path
                    d={c().minLinePath}
                    fill="none"
                    stroke="#5b84b1"
                    stroke-width="1.8"
                  />
                  {/* High temp polyline (amber/orange) */}
                  <path
                    d={c().maxLinePath}
                    fill="none"
                    stroke="#f59e0b"
                    stroke-width="1.8"
                  />

                  {/* Low temp pill labels */}
                  <For each={c().nodes}>
                    {(node) => (
                      <g>
                        <rect
                          x={node.x - 19}
                          y={node.minY - 9}
                          width={38}
                          height={18}
                          rx={2}
                          fill="white"
                          stroke="#5b84b1"
                          stroke-width="1.3"
                        />
                        <text
                          x={node.x}
                          y={node.minY + 3.5}
                          text-anchor="middle"
                          font-size="10.5"
                          fill="#334155"
                        >
                          {node.day.tempMin.toFixed(1)}°
                        </text>
                      </g>
                    )}
                  </For>

                  {/* High temp pill labels */}
                  <For each={c().nodes}>
                    {(node) => (
                      <g>
                        <rect
                          x={node.x - 19}
                          y={node.maxY - 9}
                          width={38}
                          height={18}
                          rx={2}
                          fill="white"
                          stroke="#f59e0b"
                          stroke-width="1.3"
                        />
                        <text
                          x={node.x}
                          y={node.maxY + 3.5}
                          text-anchor="middle"
                          font-size="10.5"
                          fill="#334155"
                        >
                          {node.day.tempMax.toFixed(1)}°
                        </text>
                      </g>
                    )}
                  </For>
                </svg>

                {/* Bottom daily icons + wind speed */}
                <div
                  class="mt-2 grid text-center gap-1"
                  style={{
                    "grid-template-columns": `repeat(${c().nodes.length}, minmax(0, 1fr))`,
                  }}
                >
                  <For each={c().nodes}>
                    {(node) => (
                      <div class="flex flex-col items-center gap-1">
                        <MonoWeatherIcon
                          kind={node.day.icon}
                          class="h-6 w-6 text-slate-900"
                        />
                        <div class="flex items-center justify-center gap-0.5 text-[10px] text-slate-500 tabular-nums">
                          <WindArrow
                            deg={node.day.windDirectionDeg}
                            class="h-2.5 w-2.5 text-slate-700"
                          />
                          <span>{Math.round(node.day.windSpeedKmh)} km/h</span>
                        </div>
                      </div>
                    )}
                  </For>
                </div>
              </div>
            )}
          </Show>
        </section>
      )}
    </Show>
  );
};
