import { A } from "@solidjs/router";
import { createMemo, createSignal, For, Show, type Component } from "solid-js";
import {
  api,
  ApiError,
  type EntityListWidgetConfig,
  type EntityRecord,
} from "../../lib/api";
import { useXiaohe } from "../../lib/store";
import {
  filterEntitiesForList,
  formatEntityStateSummary,
  formatRelativeTime,
} from "../../lib/widgets";

const DomainIcon: Component<{ domain: EntityRecord["state"]["domain"] }> = (
  props,
) => {
  const cls = "h-5 w-5 text-[#44739e] shrink-0";
  switch (props.domain) {
    case "lock":
      return (
        <svg class={cls} viewBox="0 0 24 24" fill="currentColor">
          <path d="M12 2 4 5v6.1c0 5 3.4 9.7 8 10.9 4.6-1.2 8-5.9 8-10.9V5l-8-3Z" />
        </svg>
      );
    case "binary_sensor":
      return (
        <svg class={cls} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9">
          <path stroke-linecap="round" stroke-linejoin="round" d="M5 20h14M7 20V5a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v15M14 12h.01" />
        </svg>
      );
    case "climate":
      return (
        <svg class={cls} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <circle cx="12" cy="12" r="8.5" />
          <path stroke-linecap="round" d="M12 12 8.5 8.5" />
          <circle cx="12" cy="12" r="2" fill="currentColor" />
        </svg>
      );
    case "light":
      return (
        <svg class={cls} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9">
          <path stroke-linecap="round" stroke-linejoin="round" d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.4 1 1.1 1 1.8V16h5v-.3c0-.7.4-1.4 1-1.8A6 6 0 0 0 12 3Z" />
        </svg>
      );
    case "switch":
      return (
        <svg class={cls} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9">
          <path stroke-linecap="round" d="M12 3v9m5.2-6.2a8 8 0 1 1-10.4 0" />
        </svg>
      );
    case "sensor":
      return (
        <svg class={cls} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9">
          <path stroke-linecap="round" stroke-linejoin="round" d="M14 14.8V5a2 2 0 1 0-4 0v9.8a4 4 0 1 0 4 0Z" />
        </svg>
      );
    default:
      return (
        <svg class={cls} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9">
          <circle cx="12" cy="12" r="7.5" />
          <circle cx="12" cy="12" r="2.5" fill="currentColor" />
        </svg>
      );
  }
};

export const EntityListWidget: Component<{ config: EntityListWidgetConfig }> = (
  props,
) => {
  const store = useXiaohe();
  const [busyId, setBusyId] = createSignal<string | null>(null);

  const items = createMemo(() =>
    filterEntitiesForList(Object.values(store.entities), {
      area_id: props.config.area_id,
      domain: props.config.domain,
      entity_ids: props.config.entity_ids,
    }),
  );

  const toggleEntity = async (entityId: string, currentlyOn: boolean) => {
    setBusyId(entityId);
    try {
      await api.commandEntity(entityId, currentlyOn ? "turn_off" : "turn_on");
    } catch (err) {
      store.notify(
        "error",
        err instanceof ApiError ? err.message : "Command failed",
      );
    } finally {
      setBusyId(null);
    }
  };

  const hasHeader = () => Boolean(props.config.title);

  return (
    <div class="h-full rounded-2xl border border-slate-200/90 bg-white px-5 py-4 shadow-xs text-slate-900 flex flex-col gap-3">
      <Show when={hasHeader()}>
        <div class="flex items-center justify-between gap-2 pb-1 border-b border-slate-100">
          <div class="truncate text-sm font-semibold text-slate-900">
            {props.config.title}
          </div>
          <span class="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-500">
            {items().length}
          </span>
        </div>
      </Show>

      <Show
        when={items().length > 0}
        fallback={
          <div class="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-400">
            No entities match this filter.
          </div>
        }
      >
        <div class="space-y-3.5">
          <For each={items()}>
            {(entity) => {
              const isToggleable = () =>
                entity.state.domain === "switch" ||
                entity.state.domain === "light";
              const isOn = () =>
                (entity.state.domain === "switch" ||
                  entity.state.domain === "light") &&
                entity.state.on;

              return (
                <div class="flex items-center justify-between gap-3">
                  <div class="flex items-center gap-3.5 min-w-0">
                    <DomainIcon domain={entity.state.domain} />
                    <div class="min-w-0">
                      <A
                        href={`/history?entity=${encodeURIComponent(entity.entity_id)}`}
                        class="block truncate text-sm font-normal text-slate-900 hover:text-[#44739e]"
                      >
                        {entity.name}
                      </A>
                      <div class="truncate text-xs text-slate-500">
                        {formatRelativeTime(entity.last_changed_at)}
                      </div>
                    </div>
                  </div>

                  <div class="text-right shrink-0">
                    <Show
                      when={isToggleable()}
                      fallback={
                        <Show
                          when={entity.state.domain === "climate"}
                          fallback={
                            <div class="text-sm font-normal text-slate-900 tabular-nums">
                              {formatEntityStateSummary(entity)}
                            </div>
                          }
                        >
                          {(() => {
                            const st = () =>
                              entity.state as Extract<
                                EntityRecord["state"],
                                { domain: "climate" }
                              >;
                            return (
                              <div>
                                <div class="text-sm font-semibold text-slate-900 tabular-nums">
                                  {st().mode === "off"
                                    ? "Off"
                                    : `${st().mode} ${st().target_temp_c !== undefined ? `${st().target_temp_c}°C` : ""}`}
                                </div>
                                <Show when={st().current_temp_c !== undefined}>
                                  <div class="text-xs text-slate-500 tabular-nums">
                                    Currently: {st().current_temp_c?.toFixed(1)} °C
                                  </div>
                                </Show>
                              </div>
                            );
                          })()}
                        </Show>
                      }
                    >
                      <button
                        type="button"
                        disabled={
                          busyId() === entity.entity_id ||
                          entity.availability !== "online"
                        }
                        onClick={() =>
                          void toggleEntity(entity.entity_id, isOn())
                        }
                        class={`rounded-full px-3 py-0.5 text-xs font-medium transition ${
                          isOn()
                            ? "bg-sky-100 text-[#2b5b84] hover:bg-sky-200"
                            : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                        } disabled:opacity-50`}
                      >
                        {isOn() ? "On" : "Off"}
                      </button>
                    </Show>
                  </div>
                </div>
              );
            }}
          </For>
        </div>
      </Show>
    </div>
  );
};
