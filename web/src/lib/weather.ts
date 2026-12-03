import type { Availability, EntityRecord } from "./api.ts";

export type WeatherIconKind =
  | "sun"
  | "cloud-sun"
  | "cloud"
  | "fog"
  | "rain"
  | "snow"
  | "storm";

export interface DailyForecastPoint {
  day: string;
  date: string;
  tempMax: number;
  tempMin: number;
  precipitationMm: number;
  icon: WeatherIconKind;
  windSpeedKmh: number;
  windDirectionDeg: number;
}

export interface WeatherWidgetData {
  temperature: number | null;
  temperatureUnit: string;
  apparentTemp: number | null;
  humidity: number | null;
  pressureHpa: number | null;
  uvIndex: number | null;
  sunrise: string | null;
  sunset: string | null;
  windSpeed: number | null;
  windUnit: string;
  windDirection: string | null;
  windDirectionDeg: number | null;
  condition: string;
  icon: WeatherIconKind;
  location: string;
  provider: string | null;
  availability: Availability;
  lastUpdatedAt: number;
  refreshEntityId: string;
  forecast: DailyForecastPoint[];
}

const VALID_ICONS: ReadonlySet<string> = new Set([
  "sun",
  "cloud-sun",
  "cloud",
  "fog",
  "rain",
  "snow",
  "storm",
]);

function normalizeIcon(raw: unknown): WeatherIconKind {
  return typeof raw === "string" && VALID_ICONS.has(raw)
    ? (raw as WeatherIconKind)
    : "cloud";
}

function readOptionalNumber(raw: unknown): number | null {
  if (typeof raw === "number" && Number.isFinite(raw)) return raw;
  if (typeof raw === "string" && raw.trim() !== "") {
    const n = Number(raw);
    if (Number.isFinite(n)) return n;
  }
  return null;
}

function readNumericSensor(ent: EntityRecord | undefined): {
  value: number | null;
  unit?: string;
} {
  if (!ent || ent.state.domain !== "sensor") {
    return { value: null };
  }
  const v = ent.state.value;
  if (typeof v === "number" && Number.isFinite(v)) {
    return { value: v, unit: ent.state.unit };
  }
  if (typeof v === "string") {
    const parsed = Number(v);
    if (Number.isFinite(parsed)) {
      return { value: parsed, unit: ent.state.unit };
    }
  }
  return { value: null, unit: ent.state.unit };
}

function parseForecast(raw: unknown): DailyForecastPoint[] {
  if (!Array.isArray(raw)) return [];
  const out: DailyForecastPoint[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const tempMax = readOptionalNumber(obj.temp_max);
    const tempMin = readOptionalNumber(obj.temp_min);
    if (tempMax === null || tempMin === null) continue;
    out.push({
      day: typeof obj.day === "string" ? obj.day : "DAY",
      date: typeof obj.date === "string" ? obj.date : "",
      tempMax,
      tempMin,
      precipitationMm: readOptionalNumber(obj.precipitation_mm) ?? 0,
      icon: normalizeIcon(obj.icon),
      windSpeedKmh: readOptionalNumber(obj.wind_speed_kmh) ?? 0,
      windDirectionDeg: readOptionalNumber(obj.wind_direction_deg) ?? 0,
    });
  }
  return out;
}

/**
 * Extract structured Weather Widget data from Xiaohe's live `StateStore` sensor entities.
 * Returns `null` when no weather sensor entities are registered or visible to the user.
 */
export function extractWeatherData(
  entities: Record<string, EntityRecord>,
): WeatherWidgetData | null {
  const tempEnt = entities["sensor.weather_temperature"];
  const condEnt = entities["sensor.weather_condition"];
  const appEnt = entities["sensor.weather_apparent_temp"];
  const humEnt = entities["sensor.weather_humidity"];
  const windEnt = entities["sensor.weather_wind_speed"];

  const primary = tempEnt ?? condEnt;
  if (!primary) {
    return null;
  }

  const temp = readNumericSensor(tempEnt);
  const app = readNumericSensor(appEnt);
  const hum = readNumericSensor(humEnt);
  const wind = readNumericSensor(windEnt);

  const extra = (tempEnt?.extra ?? condEnt?.extra ?? {}) as Record<
    string,
    unknown
  >;

  const rawCondition =
    condEnt?.state.domain === "sensor"
      ? String(condEnt.state.value)
      : typeof extra.condition === "string"
        ? extra.condition
        : "Weather";

  const icon = normalizeIcon(extra.icon);

  const location =
    typeof extra.location === "string" && extra.location.trim().length > 0
      ? extra.location.trim()
      : primary.area_id ?? "Outdoor";

  const provider =
    typeof extra.provider === "string" ? extra.provider : null;

  const timestamps = [tempEnt, condEnt, appEnt, humEnt, windEnt]
    .filter((e): e is EntityRecord => e !== undefined)
    .map((e) => e.last_updated_at);

  return {
    temperature: temp.value,
    temperatureUnit: temp.unit ?? "°C",
    apparentTemp: app.value,
    humidity: hum.value,
    pressureHpa: readOptionalNumber(extra.pressure_hpa),
    uvIndex: readOptionalNumber(extra.uv_index),
    sunrise: typeof extra.sunrise === "string" ? extra.sunrise : null,
    sunset: typeof extra.sunset === "string" ? extra.sunset : null,
    windSpeed: wind.value,
    windUnit: wind.unit ?? "km/h",
    windDirection:
      typeof extra.wind_direction === "string" ? extra.wind_direction : null,
    windDirectionDeg: readOptionalNumber(extra.wind_direction_deg),
    condition: rawCondition,
    icon,
    location,
    provider,
    availability: primary.availability,
    lastUpdatedAt: timestamps.length > 0 ? Math.max(...timestamps) : 0,
    refreshEntityId: tempEnt ? tempEnt.entity_id : primary.entity_id,
    forecast: parseForecast(extra.forecast),
  };
}

export interface ForecastChartNode {
  x: number;
  maxY: number;
  minY: number;
  precipH: number;
  precipY: number;
  day: DailyForecastPoint;
}

export interface ForecastChartGeometry {
  nodes: ForecastChartNode[];
  maxLinePath: string;
  minLinePath: string;
  colWidth: number;
}

export function buildForecastChartGeometry(
  forecast: DailyForecastPoint[],
  width: number,
  height: number,
): ForecastChartGeometry | null {
  if (forecast.length === 0) return null;
  const colWidth = width / forecast.length;
  const allTemps = forecast.flatMap((d) => [d.tempMax, d.tempMin]);
  const minT = Math.min(...allTemps);
  const maxT = Math.max(...allTemps);
  const spanT = maxT - minT || 1;

  const maxPrecip = Math.max(...forecast.map((d) => d.precipitationMm), 1);
  const padTop = 22;
  const padBottom = 34;
  const tempAreaH = Math.max(20, height - padTop - padBottom);
  const maxBarH = height * 0.44;

  const nodes: ForecastChartNode[] = forecast.map((day, idx) => {
    const x = Number(((idx + 0.5) * colWidth).toFixed(2));
    const maxY = Number(
      (padTop + (1 - (day.tempMax - minT) / spanT) * tempAreaH).toFixed(2),
    );
    const minY = Number(
      (padTop + (1 - (day.tempMin - minT) / spanT) * tempAreaH).toFixed(2),
    );
    const precipH =
      day.precipitationMm > 0
        ? Number(Math.max(8, (day.precipitationMm / maxPrecip) * maxBarH).toFixed(2))
        : 0;
    const precipY = Number((height - precipH).toFixed(2));
    return { x, maxY, minY, precipH, precipY, day };
  });

  const maxLinePath = nodes
    .map((n, i) => `${i === 0 ? "M" : "L"} ${n.x} ${n.maxY}`)
    .join(" ");
  const minLinePath = nodes
    .map((n, i) => `${i === 0 ? "M" : "L"} ${n.x} ${n.minY}`)
    .join(" ");

  return { nodes, maxLinePath, minLinePath, colWidth };
}
